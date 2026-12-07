/**
 * TF-Luna lidar (3.376.0): its 9-byte frames at 115200 baud, 100 a second; the Amp threshold; commands (frame rate,
 * version, mm); the TFMPlus library with its reference arguments (getData(dist, flux, temp)).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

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
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error && (m.error.msg || m.error)); assert.deepEqual(m.errors, [], "the sketch builds"); });
  const mc = Object.values(r.mcu || {})[0];
  r.lines = mc ? mc.serial.filter(x => !x.port).map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()) : [];
  return r;
}
// a Mega: Serial1 is RX1 (19) and TX1 (18)
const wire = { "0": ["U.GND", "L.GND"], V: ["U.5V", "L.VCC"], A: ["U.D19", "L.TXD"], B: ["U.D18", "L.RXD"] };

test("TF-Luna + TFMPlus: distance, strength and temperature from the frames; the frame rate set by a command", () => {
  const code = `#include <TFMPlus.h>
TFMPlus tfmP;
int16_t dist = 0, flux = 0, temp = 0;
void setup() {
  Serial.begin(115200); Serial1.begin(115200);
  Serial.println(tfmP.begin(&Serial1));
  Serial.println(tfmP.sendCommand(SET_FRAME_RATE, FRAME_20));
}
void loop() {
  if (tfmP.getData(dist, flux, temp)) { Serial.print(dist); Serial.print(" "); Serial.print(flux); Serial.print(" "); Serial.println(temp); }
  else tfmP.printFrame();
  delay(40);
}`;
  const r = run({ U: ["mcu", { board: "mega", code }], L: ["chip", { model: "TFLUNA", dist: 1500 }] }, wire, 0.3);
  assert.equal(r.lines[0], "1", "begin() saw bytes: " + r.lines.join(" | "));
  assert.equal(r.lines[1], "1", "the frame rate command was answered");
  const data = r.lines.slice(2).filter(l => /^\d+ \d+ -?\d+$/.test(l)).map(l => l.split(" ").map(Number));
  assert.ok(data.length >= 3, r.lines.join(" | "));
  assert.deepEqual(data[data.length - 1], [150, Math.round(100 * (800 / 150) ** 2), 25], "the chip at the 25 °C set for it");
  const f = r.disp.L.final;
  assert.equal(f.fps, 20); assert.ok(f.cmds.some(c => c.id === 3));
  assert.ok(f.frames >= 4 && f.frames <= 8, "about 20 frames a second after the command: " + f.frames);
});

test("TF-Luna: a black target past 2.5 m reads 0 (Amp under 100); mm format", () => {
  const code = `#include <TFMPlus.h>
TFMPlus tfmP;
int16_t dist = 0, flux = 0, temp = 0;
void setup() { Serial.begin(115200); Serial1.begin(115200); tfmP.begin(&Serial1); }
void loop() { if (tfmP.getData(dist, flux, temp)) { Serial.print(dist); Serial.print(" "); Serial.println(flux); } delay(30); }`;
  const far = run({ U: ["mcu", { board: "mega", code }], L: ["chip", { model: "TFLUNA", dist: 3000, refl: "10" }] }, wire, 0.08);
  const v = far.lines.filter(l => /^\d+ \d+$/.test(l)).map(l => l.split(" ").map(Number));
  assert.ok(v.length >= 1 && v.every(([d, a]) => d === 0 && a < 100), far.lines.join(" | "));
  const mmCode = code.replace("tfmP.begin(&Serial1); }", "tfmP.begin(&Serial1); tfmP.sendCommand(STANDARD_FORMAT_MM, 0); }");
  const mm = run({ U: ["mcu", { board: "mega", code: mmCode }], L: ["chip", { model: "TFLUNA", dist: 1234 }] }, wire, 0.1);
  const w = mm.lines.filter(l => /^\d+ \d+$/.test(l)).map(l => l.split(" ").map(Number));
  assert.equal(w[w.length - 1][0], 1234);
});
