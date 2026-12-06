/**
 * Motors and encoders added in December 2026 (cad-components.js "fan", "encmotor", "optenc", "bldc", "acmotor",
 * "solenoid", the AS5600 bus chip and the continuous-rotation servo; their models in sim-chips.js and
 * sim-digital.js): speeds and currents from the makers' figures, tach and encoder pulses, Hall sensors,
 * the AC motor's start and hum, the solenoid's pull-in, and the logic source's clock on long runs (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// parts { key: [type, params] }, nets { name: ["key.pin", …] } ("0" is ground)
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
  Object.values(r.mcu || {}).forEach(m => assert.ok(!m.error, m.error));
  r.nl = nl; r.wave = name => r.nodes[nl.map.get(name)];
  r.end = name => { const y = r.wave(name); return y[y.length - 1]; };
  r.falls = (name, after = 0, th = 2.5) => { const w = r.wave(name); let e = 0; for (let i = 1; i < w.length; i++) if (r.t[i] > after && w[i - 1] > th && w[i] < th) e++; return e; };
  return r;
}

test("a fan: free on 12 V near its rated speed, two tach pulses a turn; a 25 kHz PWM at half duty halves its speed", () => {
  const free = run({ V: ["vdc", { v: 12 }], F: ["fan", { model: "NF-A12x25-PWM" }] }, { "0": ["V.-", "F.GND"], P: ["V.+", "F.V+"] }, 3);
  const f = free.disp.F.final;
  assert.ok(f.rpm > 1900 && f.rpm <= 2000, `NF-A12x25 PWM free: ${f.rpm.toFixed(0)} turns a minute`);
  near(f.hz, 2 * f.rpm / 60, 3, "tach: two pulses a turn");
  assert.deepEqual(free.disp.F.warnings, []);
  const pwm = run({ V: ["vdc", { v: 12 }], F: ["fan", { model: "NF-A12x25-PWM" }], G: ["logicsrc", { freq: 25000, duty: 50, rs: 50 }] },
    { "0": ["V.-", "F.GND", "G.-"], P: ["V.+", "F.V+"], W: ["G.+", "F.PWM"] }, 1, { maxStep: 2e-6 });
  const g = pwm.disp.F.final;
  near(g.duty, 0.5, 0.01, "the duty the fan reads");
  assert.ok(g.target > 950 && g.target < 1100, `half duty: aims at ${g.target.toFixed(0)} turns a minute`);
});

test("the logic source's clock keeps every pulse on a long run (it used to drop some past 0.5 s at 25 kHz)", () => {
  const r = run({ G: ["logicsrc", { freq: 25000, duty: 50, rs: 50 }], R: ["resistor", { r: 10e3 }] }, { "0": ["G.-", "R.2"], W: ["G.+", "R.1"] }, 0.6, { maxStep: 2e-6 });
  near(r.falls("W", 0.5), 2500, 1, "falls in the last 0.1 s");
});

test("a gear motor with a Hall encoder: its free speed at the gearbox, A and B in quadrature at ppr × ratio a turn", () => {
  const r = run({ V: ["vdc", { v: 12 }], V5: ["vdc", { v: 5 }], M: ["encmotor", {}] },
    { "0": ["V.-", "M.M-", "V5.-", "M.GND"], P: ["V.+", "M.M+"], F: ["V5.+", "M.VCC"], A: ["M.A"], B: ["M.B"] }, 0.3);
  const f = r.disp.M.final;
  near(f.rpm, 280, 3, "JGA25 12 V at its output shaft");
  const want = f.rpm / 60 * f.enc.ratio * f.enc.ppr * 0.1;
  near(r.falls("A", 0.2), want, 3, "A's pulses in the last 0.1 s");
  near(r.falls("B", 0.2), want, 3, "B's pulses the same");
  assert.ok(f.enc.count > 0, "counted forward");
  // no encoder supply: no pulses, and it says so
  const off = run({ V: ["vdc", { v: 12 }], M: ["encmotor", {}] }, { "0": ["V.-", "M.M-", "M.GND"], P: ["V.+", "M.M+"], A: ["M.A"], B: ["M.B"] }, 0.1);
  assert.equal(off.disp.M.final.enc.on, false);
});

test("an optical encoder: A, B and an index pulse Z once a turn", () => {
  const r = run({ V: ["vdc", { v: 5 }], E: ["optenc", { ppr: 100, motion: "cw", turns: 2, rate: 10, start: 0.01 }], RA: ["resistor", { r: 4700 }], RB: ["resistor", { r: 4700 }], RZ: ["resistor", { r: 4700 }] },
    { "0": ["V.-", "E.GND"], P: ["V.+", "E.V+", "RA.2", "RB.2", "RZ.2"], A: ["E.A", "RA.1"], B: ["E.B", "RB.1"], Z: ["E.Z", "RZ.1"] }, 0.25);
  assert.equal(r.falls("A"), 200); assert.equal(r.falls("B"), 200); assert.equal(r.falls("Z"), 2);
  assert.equal(r.parts.E.index, 2); assert.equal(r.parts.E.pos, 200);
});

test("AS5600 over I²C: STATUS says the magnet is in place, RAW ANGLE follows a turning magnet, OUT is the angle as a voltage", () => {
  const code = `#include <Wire.h>
int rd(byte reg) { Wire.beginTransmission(0x36); Wire.write(reg); Wire.endTransmission(); Wire.requestFrom(0x36, 2); int h = Wire.read(); int l = Wire.read(); return (h << 8) | l; }
void setup() { Serial.begin(9600); Wire.begin(); Wire.beginTransmission(0x36); Wire.write(0x0B); Wire.endTransmission(); Wire.requestFrom(0x36, 1); Serial.println(Wire.read(), HEX);
 Serial.println(rd(0x0C)); delay(100); Serial.println(rd(0x0C)); }
void loop() {}`;
  const mk = magnet => run({ U: ["mcu", { board: "uno", code }], D: ["chip", { model: "AS5600", angle: 90, spin: 1, magnet }] },
    { "0": ["U.GND", "D.GND"], V: ["U.5V", "D.VCC"], C: ["U.A5", "D.SCL"], A: ["U.A4", "D.SDA"], O: ["D.OUT"] }, 0.15);
  const r = mk(undefined), said = Object.values(r.mcu)[0].serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim());
  assert.equal(said[0], "20", "STATUS: MD (magnet detected)");
  near(+said[1], 1024, 8, "90° is 1024 of 4096");
  near(+said[2] - +said[1], 410, 12, "a turn a second for 0.1 s: 36° more");
  near(r.end("O"), 5 * r.disp.D.final.raw / 4096, 0.05, "OUT: the angle as a part of VCC");
  const none = mk("none"), s2 = Object.values(none.mcu)[0].serial.map(x => x.s).join("").trim().split(/\r?\n/)[0].trim();
  assert.equal(s2, "0", "no magnet: STATUS 0");
});

test("a BLDC motor turns only when a driver follows its Hall sensors, six steps an electrical turn", () => {
  const BX = L.BX;
  const parts = { V: ["vdc", { v: 5 }], M: ["bldc", { model: "42BLF01", load: "0" }], R1: ["resistor", { r: 10e3 }], R2: ["resistor", { r: 10e3 }], R3: ["resistor", { r: 10e3 }] };
  const nets = { "0": ["V.-", "M.H-"], P5: ["V.+", "M.H+", "R1.2", "R2.2", "R3.2"], HU: ["M.HU", "R1.1"], HV: ["M.HV", "R2.1"], HW: ["M.HW", "R3.1"], U: ["M.U"], VV: ["M.V"], W: ["M.W"] };
  const nl = netlist(parts, nets), n = k => nl.map.get(k), H = ["HU", "HV", "HW"].map(n), P = ["U", "VV", "W"].map(n);
  let nn = nl.nodeCount;
  P.forEach((p, k) => {
    const x = nn++, h = j => BX.sub(BX.n(1), BX.div(BX.v(2 + j, 1), BX.n(5)));
    nl.elements.push({ id: "D" + k, kind: "B", nodes: [x, 0, H[0], H[1], H[2]], out: "v", ast: BX.mul(BX.n(12), BX.add(BX.n(1), BX.sub(h(k), h((k + 1) % 3)))) },
      { id: "RD" + k, kind: "R", nodes: [x, p], r: 0.05 });
  });
  nl.nodeCount = nn;
  const r = E.transient(nl, { tStop: 0.4 });
  assert.ok(r.ok, r.error);
  const f = r.disp.M.final, m = L.BLDCS["42BLF01"];
  assert.ok(f.rpm > 4000 && f.rpm < 24 / m.kt * 60 / (2 * Math.PI), `free on 24 V: ${f.rpm.toFixed(0)} turns a minute`);
  near(f.eHz, f.rpm / 60 * m.pp, 15, "electrical turns: pole pairs × mechanical");
  // a fixed voltage on the phases: it does not run
  const still = run({ V: ["vdc", { v: 24 }], V5: ["vdc", { v: 5 }], M: ["bldc", {}] }, { "0": ["V.-", "V5.-", "M.H-", "M.W"], P: ["V.+", "M.U"], H5: ["V5.+", "M.H+"], HU: ["M.HU"], HV: ["M.HV"], HW: ["M.HW"], VV: ["M.V"] }, 0.2);
  assert.ok(Math.abs(still.disp.M.final.turns) < 3, `DC on two phases: it only rolls to a pole and swings there, ${still.disp.M.final.turns.toFixed(2)} turns`);
  assert.ok(f.turns > 20, `driven: ${f.turns.toFixed(1)} turns`);
});

const ac = (model, load, cap) => {
  const m = L.ACMOTORS[model], three = /^(psc|sync)$/.test(m.kind);
  const parts = { G: ["mains", { vrms: m.v, freq: String(m.f) }], M: ["acmotor", { model, load }] };
  const nets = three ? { "0": ["G.N", "M.C"], L: ["G.L", "M.M", "CR.1"], A: ["M.A", "CR.2"] } : { "0": ["G.N", "M.2"], L: ["G.L", "M.1"] };
  if (three) parts.CR = ["capacitor", { c: m.cap }];
  if (three && cap === 0) { delete parts.CR; nets.L = ["G.L", "M.M"]; nets.A = ["M.A"]; }
  const r = run(parts, nets, 3);
  return { f: r.disp.M.final, w: r.disp.M.warnings };
};

test("AC motors: a shaded-pole fan motor and a PSC motor near their rated speeds; without its capacitor the PSC hums", () => {
  let r = ac("A2123-HBT", "1");
  assert.ok(r.f.rpm > 2600 && r.f.rpm < 2900, `shaded-pole at its rated load: ${r.f.rpm.toFixed(0)}`); assert.deepEqual(r.w, []);
  r = ac("PSC-230V-25W", "1");
  assert.ok(r.f.rpm > 1400 && r.f.rpm < 1480, `PSC at its rated torque: ${r.f.rpm.toFixed(0)}`); near(r.f.pin, 25, 5, "its input power");
  r = ac("PSC-230V-25W", "0", 0);
  assert.equal(r.f.rpm, 0); assert.ok(r.w.some(w => /hums/.test(w)), r.w.join(" // "));
});

test("a synchronous motor locks to the mains: 24 poles on 50 Hz turn 250 times a minute", () => {
  const r = ac("9904-111-31813", "0");
  assert.equal(r.f.locked, true); near(r.f.rpm, 250, 0.5, "locked speed");
  const g = ac("49TYJ-220V", "0");
  assert.equal(g.f.locked, true); near(g.f.rpm, 5, 0.1, "49TYJ through its gearbox");
});

test("a solenoid pulls in on each 12 V pulse and lets go between them", () => {
  const r = run({ G: ["logicsrc", { freq: 5, duty: 50, vhi: 12, rs: 0.1 }], S: ["solenoid", {}], D: ["diode", {}] }, { "0": ["G.-", "S.2", "D.1"], P: ["G.+", "S.1", "D.2"] }, 0.5);
  const f = r.disp.S.final, m = L.SOLENOIDS["JF-0530B-12V"];
  assert.equal(f.pulls, 3); near(f.i, 12 / m.r, 0.02, "held: 12 V over the coil");
});

test("a continuous-rotation servo (FS90R): a full pulse turns it at its top speed, 1.5 ms stops it", () => {
  const code = "#include <Servo.h>\nServo s;\nvoid setup(){ s.attach(9); s.write(180); delay(300); s.write(90); }\nvoid loop(){}";
  const r = run({ U: ["mcu", { board: "uno", code }], S: ["servo", { model: "FS90R" }] }, { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.V+"], P: ["U.D9", "S.SIG"] }, 0.5);
  const q = r.parts.S, tr = q.track;
  assert.ok(q.angle > 250 && q.angle < 330, `turned about 0.3 s at ~110 turns a minute: ${q.angle.toFixed(0)}°`);
  assert.equal(q.moving, false); near(tr[tr.length - 1][1], tr[tr.length - 2][1], 1e-6, "stopped after write(90)");
});
