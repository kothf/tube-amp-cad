/**
 * Motion boards (3.371.0): the PCA9685 servo driver (Adafruit_PWMServoDriver), linear actuators, DC pumps and
 * big servos (node --test).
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
function run(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop }, o));
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error); assert.deepEqual(m.errors, [], "the sketch builds"); });
  const mc = Object.values(r.mcu || {})[0];
  r.lines = mc ? mc.serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()) : [];
  r.wave = name => r.nodes[nl.map.get(name)];
  r.end = name => { const y = r.wave(name); return y[y.length - 1]; };
  return r;
}

test("PCA9685 with Adafruit_PWMServoDriver: 50 Hz, a 1.5 ms servo pulse, half duty, an output off; asleep until begin()", () => {
  const code = `#include <Wire.h>
#include <Adafruit_PWMServoDriver.h>
Adafruit_PWMServoDriver pwm = Adafruit_PWMServoDriver();
void setup() { Serial.begin(115200); Serial.println(pwm.begin()); pwm.setPWMFreq(50); Serial.println(pwm.readPrescale()); pwm.writeMicroseconds(0, 1500); pwm.setPWM(1, 0, 4096); pwm.setPin(2, 2048); Serial.println(pwm.getPWM(0, true)); }
void loop() { Serial.println(pulseIn(2, HIGH)); Serial.println(pulseIn(3, HIGH)); delay(100); }`;
  const r = run({ U: ["mcu", { board: "uno", code }], P: ["chip", { model: "PCA9685" }], S: ["servo", { model: "SG90", angle: 0 }], V: ["vdc", { v: 5 }] },
    { "0": ["U.GND", "P.GND", "S.GND", "V.-"], VC: ["U.5V", "P.VCC"], VP: ["V.+", "P.V+", "S.V+"], SDA: ["U.A4", "P.SDA"], SCL: ["U.A5", "P.SCL"], W0: ["P.PWM0", "S.SIG", "U.D2"], W1: ["P.PWM1", "U.D4"], W2: ["P.PWM2", "U.D3"] }, 0.35);
  const l = r.lines;
  assert.equal(l[0], "1", "begin"); assert.equal(l[1], "121", "PRE_SCALE for 50 Hz"); assert.equal(l[2], "307", "1500 µs in 4.88 µs steps");
  near(+l[3], 1498, 8, "servo pulse µs"); near(+l[4], 9994, 50, "half of 20 ms");
  const f = r.disp.P.final;
  near(f.hz, 50.03, 0.02, "frequency"); assert.equal(f.ch[1].none, true, "output 1 off");
  assert.ok(r.wave("W1").every(v => v < 0.5), "output 1 stays low");
  // without begin() it stays asleep: no pulses
  const q = run({ U: ["mcu", { board: "uno", code: "void setup() {} void loop() {}" }], P: ["chip", { model: "PCA9685" }] }, { "0": ["U.GND", "P.GND"], VC: ["U.5V", "P.VCC"], SDA: ["U.A4", "P.SDA"], SCL: ["U.A5", "P.SCL"], W0: ["P.PWM0", "U.D2"] }, 0.05);
  assert.equal(q.disp.P.final.sleep, true); assert.ok(q.wave("W0").every(v => v < 0.5));
});

test("linear actuators: out at its speed, stopped by the limit switch, back when the supply turns round; the feedback pot", () => {
  const nets = { "0": ["V.-", "A.M-"], P: ["V.+", "A.M+"] };
  const out = run({ V: ["vdc", { v: 12 }], A: ["linact", { model: "LA-12V-50", pos: 0 }] }, nets, 2);
  const f = out.disp.A.final;
  near(f.pos * 50, 2 * 10 * (1 - 0.35 * 2.4 / 12), 1.5, "mm after 2 s at about 10 mm/s");
  const end = run({ V: ["vdc", { v: 12 }], A: ["linact", { model: "LA-12V-50", pos: 0.9 }] }, nets, 1);
  assert.equal(end.disp.A.final.endE, true, "fully out"); near(end.disp.A.final.pos, 1, 1e-6, "at the end");
  near(Math.abs(end.disp.A.final.i), 0, 0.01, "its switch cut the current");
  const back = run({ V: ["vdc", { v: 12 }], A: ["linact", { model: "LA-12V-50", pos: 1 }] }, { "0": ["V.-", "A.M+"], P: ["V.+", "A.M-"] }, 1);
  assert.ok(back.disp.A.final.pos < 0.85, `runs back through the diode: ${back.disp.A.final.pos}`);
  const fb = run({ V: ["vdc", { v: 12 }], R: ["vdc", { v: 5 }], A: ["linact", { model: "L16-50-63-12-P", pos: 0.5 }] }, { "0": ["V.-", "A.M-", "R.-", "A.1"], P: ["V.+", "A.M+"], F: ["R.+", "A.2"], WP: ["A.W"] }, 0.5);
  const p = fb.disp.A.final.pos; assert.ok(p > 0.6, `moved out: ${p}`);
  near(fb.end("WP"), 5 * p, 0.03, "the wiper gives the position");
});

test("pumps: a centrifugal pump's current grows with its speed, a diaphragm pump's stays; both slower on less", () => {
  const run1 = (model, v) => run({ V: ["vdc", { v }], P: ["pump", { model }] }, { "0": ["V.-", "P.M-"], A: ["V.+", "P.M+"] }, 1).disp.P.final;
  const c5 = run1("PUMP-5V", 5), c3 = run1("PUMP-5V", 3);
  near(c5.i, 0.05 * 0.7 + 0.12, 0.04, "5 V pump current"); assert.ok(c3.i < c5.i * 0.75, `less at 3 V: ${c3.i} vs ${c5.i}`); assert.ok(c3.rpm < c5.rpm * 0.7, "slower");
  const d12 = run1("R385-12V", 12), d8 = run1("R385-12V", 8);
  assert.ok(Math.abs(d12.i - d8.i) < 0.08, `diaphragm: steady load ${d12.i} vs ${d8.i}`);
});

test("new motion parts: pins on the grid, data, big servos", () => {
  for (const [t, tab] of [["linact", L.LINACTS], ["pump", L.PUMPS]]) for (const k of Object.keys(tab)) {
    const c = { id: "X", type: t, params: Object.assign({}, L.LIB[t].defaults, { model: k }) };
    const bb = L.LIB[t].bbox, [x0, y0, x1, y1] = typeof bb === "function" ? bb(c) : bb;
    L.LIB[t].pins(c).forEach(p => { assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${k} ${p.id} on the grid`); assert.ok(p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1, `${k} ${p.id} in the box`); });
  }
  ["DS3235", "MG958", "HS-805BB"].forEach(k => assert.ok(L.servoModel(k).stall > 2, k));
});
