/**
 * Angle and touch controllers (3.365.0): the AS5048B 14-bit magnetic angle sensor (registers, zero, PWM) with
 * the AMS_AS5048B library and the MPR121 touch controller (filtered data, baseline, thresholds, IRQ) with
 * Adafruit_MPR121 (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; map.set(name, id); pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  const comps = Object.entries(parts).map(([key, [type, params]]) => ({ id: key, type, label: key, params: Object.assign({}, L.LIB[type].defaults, params), x: 0, y: 0, rot: 0 }));
  comps.forEach(c => {
    const def = L.LIB[c.type], own = new Map();
    def.pins(c).forEach(p => { if (!map.has(c.id + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(c.id + "." + pid) ? map.get(c.id + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(c.id + "." + pid), comps });
  });
  return { nodeCount: n, elements: els, map };
}
function runParts(parts, nets, code, tStop = 0.2) {
  const nl = netlist(Object.assign({ U: ["mcu", { board: "uno", code }] }, parts), nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  const mc = Object.values(r.mcu || {})[0]; assert.ok(!mc.error, mc.error); assert.deepEqual(mc.errors, [], "the sketch builds");
  return { lines: mc.serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()), r };
}
const ENC = { "0": ["U.GND", "A.GND"], V: ["U.5V", "A.VDD5V"], SDA: ["U.A4", "A.SDA"], SCL: ["U.A5", "A.SCL"] };
const CAP = { "0": ["U.GND", "M.GND"], V: ["U.5V", "M.VIN"], SDA: ["U.A4", "M.SDA"], SCL: ["U.A5", "M.SCL"], IRQ: ["U.D2", "M.IRQ"] };

test("AS5048B with AMS_AS5048B: angle in degrees, raw, clockwise flip, zero, diagnostics", () => {
  const code = `#include <Wire.h>
#include <ams_as5048b.h>
AMS_AS5048B enc;
void setup() { Serial.begin(115200); enc.begin(); Serial.println(enc.angleR(U_DEG, true), 2); Serial.println(enc.angleR(U_RAW, true), 0);
  enc.setClockWise(true); Serial.println(enc.angleR(U_RAW, true), 0); enc.setClockWise(false);
  enc.setZeroReg(); Serial.println(enc.angleR(U_DEG, true), 2); Serial.println(enc.zeroRegR()); Serial.println(enc.getDiagReg()); Serial.println(enc.getAutoGain()); }
void loop() {}`;
  const { lines } = runParts({ A: ["chip", { model: "AS5048B", angle: 90 }] }, ENC, code, 0.1);
  near(+lines[0], 90, 0.03, "90°"); assert.equal(+lines[1], 4096); assert.equal(+lines[2], 16383 - 4096);
  near(+lines[3], 0, 0.03, "zeroed"); assert.equal(+lines[4], 4096); assert.equal(+lines[5], 1, "OCF only"); assert.equal(+lines[6], 128);
  const w = runParts({ A: ["chip", { model: "AS5048B", angle: 10, magnet: "weak" }] }, ENC, code, 0.1);
  assert.equal(+w.lines[5], 9, "COMP high: too weak");
});

test("AS5048B: A1 high moves it to 0x41; the PWM output's duty follows the angle", () => {
  const code = `#include <Wire.h>
#include <ams_as5048b.h>
AMS_AS5048B enc(0x41);
void setup() { Serial.begin(115200); enc.begin(); Serial.println(enc.angleR(U_DEG, true), 1); }
void loop() { unsigned long h = pulseIn(3, HIGH), l = pulseIn(3, LOW); Serial.println(h); Serial.println(l); delay(1000); }`;
  const { lines } = runParts({ A: ["chip", { model: "AS5048B", angle: 180 }] }, Object.assign({}, ENC, { V: ["U.5V", "A.VDD5V", "A.A1"], P: ["U.D3", "A.PWM"] }), code, 0.05);
  near(+lines[0], 180, 0.1, "at 0x41");
  near(+lines[1], (16 + 2048) / 4119 * 1000, 3, "high µs"); near(+lines[2], (4119 - 16 - 2048) / 4119 * 1000, 3, "low µs");
});

test("MPR121 with Adafruit_MPR121: begin, untouched and touched readings, touched() bits, IRQ", () => {
  const code = `#include <Wire.h>
#include <Adafruit_MPR121.h>
Adafruit_MPR121 cap;
void setup() { Serial.begin(115200); Serial.println(cap.begin(0x5A)); delay(150); Serial.println(cap.touched()); Serial.println(cap.filteredData(0)); Serial.println(cap.filteredData(5)); Serial.println(cap.baselineData(5)); Serial.println(digitalRead(2)); }
void loop() {}`;
  const { lines } = runParts({ M: ["chip", { model: "MPR121", finger: "5" }] }, CAP, code, 0.45);
  assert.equal(lines[0], "1", "begin finds it");
  assert.equal(+lines[1], 1 << 5, "electrode 5 touched");
  near(+lines[2], 207, 2, "an untouched pad"); near(+lines[3], 138, 2, "the touched one");
  assert.ok(+lines[4] > 180, "the baseline stays up while touched: " + lines[4]);
  assert.equal(lines[5], "1", "IRQ let go after the status was read");
  const n = runParts({ M: ["chip", { model: "MPR121" }] }, CAP, code, 0.45);
  assert.equal(+n.lines[1], 0, "no finger");
  const early = runParts({ M: ["chip", { model: "MPR121", finger: "5", touchAt: 0 }] }, CAP, code, 0.45);
  assert.equal(+early.lines[1], 0, "a finger already there when it starts sets the baseline: no touch");
  const a = runParts({ M: ["chip", { model: "MPR121" }] }, Object.assign({}, CAP, { V: ["U.5V", "M.VIN"], A3: ["M.3VO", "M.ADDR"] }), code, 0.45);
  assert.equal(a.lines[0], "0", "ADDR on 3.3 V moves it to 0x5B");
});

test("the new chips: symbols, pin numbers and footprints agree", () => {
  for (const model of ["AS5048B", "MPR121"]) {
    const c = { id: "X", type: "chip", params: Object.assign({}, L.LIB.chip.defaults, { model }), x: 0, y: 0, rot: 0 };
    const pins = L.LIB.chip.pins(c), nums = L.LIB.chip.pinNumbers(c);
    assert.equal(pins.length, Object.keys(nums).length, model);
    assert.equal(new Set(Object.values(nums)).size, pins.length, model + " pin numbers unique");
  }
});
