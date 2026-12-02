/**
 * Stepper motors (cad-components.js "stepper", "uln2003", "stepdrv"; their models in sim-chips.js): the rotor
 * follows the field its coils make, counts steps, loses them when stepped too fast and only buzzes with its
 * coils in the wrong order; the ULN2003 board's switches; the A4988 and DRV8825 modules' translator, current
 * limit and wiring mistakes; the Stepper and AccelStepper libraries, pin for pin as the real ones (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f })
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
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
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error); assert.deepEqual(m.errors, []); });
  r.end = name => { const y = r.nodes[nl.map.get(name)]; return y[y.length - 1]; };
  r.lines = Object.values(r.mcu || {}).map(m => m.serial.map(x => x.s).join("").trim().split(/\r?\n/))[0] || [];
  r.M = r.disp && r.disp.M ? r.disp.M.final : null; r.D = r.disp && r.disp.D ? r.disp.D.final : null;
  r.warn = k => r.disp[k].warnings.join(" // ");
  return r;
}
// an UNO, a ULN2003 board on a 5 V supply and a 28BYJ-48; pins: the UNO's for IN1 … IN4
const uni = (code, t, more) => run(Object.assign({ U: ["mcu", { board: "uno", code }], VS: ["vdc", { v: 5 }], B: ["uln2003", {}], M: ["stepper", {}] }, more),
  { "0": ["VS.-", "B.-", "U.GND"], P: ["VS.+", "B.+"], I1: ["U.D8", "B.IN1"], I2: ["U.D9", "B.IN2"], I3: ["U.D10", "B.IN3"], I4: ["U.D11", "B.IN4"],
    A: ["B.A", "M.A"], Bn: ["B.B", "M.B"], C: ["B.C", "M.C"], Dn: ["B.D", "M.D"], CM: ["B.COM", "M.COM"] }, t);
const lib = (ctor, body) => `#include <Stepper.h>\nStepper motor(${ctor});\nvoid setup() { Serial.begin(9600); ${body} Serial.println(millis()); }\nvoid loop() {}`;
// a board, a driver module on 12 V (or vs) and a two-coil motor
const drv = (code, t, o = {}) => run({ U: ["mcu", { board: o.board || "uno", code }], VS: ["vdc", { v: o.vs || 12 }], D: ["stepdrv", Object.assign({ model: "A4988", ilim: 1 }, o.drv)], M: ["stepper", { model: o.motor || "17HS4401" }] },
  Object.assign({ "0": ["VS.-", "D.GNDM", "D.GND", "U.GND"], VM: ["VS.+", "D.VMOT"], V5: ["U.5V", "D.VDD"], RS: ["D.RST", "D.SLP"], ST: ["U.D3", "D.STEP"], DI: ["U.D2", "D.DIR"],
    A1: ["D.1A", "M.A+"], A2: ["D.1B", "M.A-"], B1: ["D.2A", "M.B+"], B2: ["D.2B", "M.B-"] }, o.nets), t);
const pulses = (n, us, dir = "HIGH") => `void setup() { pinMode(3, OUTPUT); pinMode(2, OUTPUT); digitalWrite(2, ${dir}); for (int i = 0; i < ${n}; i++) { digitalWrite(3, HIGH); delayMicroseconds(${us}); digitalWrite(3, LOW); delayMicroseconds(${us}); } }\nvoid loop() {}`;

test("Stepper: 200 steps at 10 turns a minute, counted, with the library's own timing", () => {
  const r = uni(lib("2048, 8, 10, 9, 11", "motor.setSpeed(10); motor.step(200);"), 0.75);
  near(r.M.steps, 200, 1e-6, "steps"); near(r.M.angle, 200 / 2048 * 360, 1e-6, "angle"); assert.equal(r.M.lost, 0); assert.equal(r.warn("M"), "");
  // 60 s / 2048 / 10 = 2929 µs a step, 199 waits
  near(+r.lines[0], 199 * 2.929, 8, "millis() after step(200)");
  assert.ok(r.M.holding && !r.M.moving, "held at the end");
  // two coils on: 5 V less the switch's 0.9 V over 50 Ω
  near(r.M.cur, 0.082, 0.004, "coil current");
});

test("Stepper: there and back, turning round at once", () => {
  const r = uni(lib("2048, 8, 10, 9, 11", "motor.setSpeed(12); motor.step(100); motor.step(-150);"), 0.75);
  near(r.M.steps, -50, 1e-6, "steps"); assert.equal(r.M.lost, 0);
});

test("the coils in the wrong order: it buzzes and says how to write the pins", () => {
  const r = uni(lib("2048, 8, 9, 10, 11", "motor.setSpeed(10); motor.step(100);"), 0.4);
  assert.ok(Math.abs(r.M.steps) < 3, "it does not turn: " + r.M.steps);
  assert.match(r.warn("M"), /wrong order.*Stepper\(steps, IN1, IN3, IN2, IN4\)/);
  assert.doesNotMatch(r.warn("M"), /lost steps/);
});

test("stepped too fast it loses steps; without setSpeed() it does not start", () => {
  const fast = uni(lib("2048, 8, 10, 9, 11", "motor.setSpeed(25); motor.step(400);"), 0.6);
  assert.ok(fast.M.lost > 100 && fast.M.steps < 200, `lost ${fast.M.lost}, at ${fast.M.steps}`);
  assert.match(fast.warn("M"), /lost steps: it turns at about 550 full steps a second at most \(16\.1 turns a minute\)/);
  const none = uni(lib("2048, 8, 10, 9, 11", "motor.step(400);"), 0.2);
  assert.ok(none.M.lost > 300 && Math.abs(none.M.steps) < 8);
  // 15 turns a minute (512 steps a second) is what it manages
  const top = uni(lib("2048, 8, 10, 9, 11", "motor.setSpeed(15); motor.step(300);"), 0.7);
  near(top.M.steps, 300, 1e-6, "at 15 turns a minute"); assert.equal(top.M.lost, 0);
});

test("AccelStepper in half steps with a ramp: 800 half steps are 400 full ones", () => {
  const r = uni(`#include <AccelStepper.h>
AccelStepper stepper(AccelStepper::HALF4WIRE, 8, 10, 9, 11);
void setup() { Serial.begin(9600); stepper.setMaxSpeed(1000); stepper.setAcceleration(2000); stepper.moveTo(800); }
bool said = false;
void loop() { stepper.run(); if (!said && stepper.distanceToGo() == 0) { said = true; Serial.println(millis()); Serial.println(stepper.currentPosition()); } }`, 1.4);
  near(r.M.steps, 400, 1e-6, "full steps"); assert.equal(r.M.lost, 0);
  // a ramp to 1000 steps/s at 2000 steps/s²: 0.5 s up, 0.5 s down (250 steps each), 300 steps at speed
  near(+r.lines[0], 1300, 40, "the move's time"); assert.equal(r.lines[1], "800");
});

test("AccelStepper's scoped names; a wrong one is said with the ones there are", () => {
  const nl = netlist({ U: ["mcu", { board: "uno", code: "#include <AccelStepper.h>\nAccelStepper s(AccelStepper::SERVO, 3, 2);\nvoid setup() {}\nvoid loop() {}" }], V: ["vdc", { v: 5 }], R: ["resistor", { r: 1000 }] }, { "0": ["V.-", "U.GND", "R.2"], A: ["V.+", "R.1"] });
  const r = E.transient(nl, { tStop: 0.01 });
  assert.match(r.mcu.U.errors[0].msg, /AccelStepper::SERVO: AccelStepper has no such name \(it has FUNCTION, DRIVER, FULL2WIRE/);
  assert.equal(r.mcu.U.errors[0].line, 2);
  const later = E.transient(netlist({ U: ["mcu", { board: "uno", code: "#include <MultiStepper.h>\nvoid setup() {}\nvoid loop() {}" }], V: ["vdc", { v: 5 }], R: ["resistor", { r: 1000 }] }, { "0": ["V.-", "U.GND", "R.2"], A: ["V.+", "R.1"] }), { tStop: 0.01 });
  assert.match(later.mcu.U.errors[0].msg, /MultiStepper is not in the simulation yet/);
});

test("A4988: every STEP pulse a full step, both coils at 71 % of the limit", () => {
  const r = drv(pulses(100, 2000), 0.5);
  near(r.M.steps, 100, 1e-6, "motor"); assert.equal(r.D.pulses, 100); assert.equal(r.D.mode, 1); assert.equal(r.M.lost, 0);
  near(r.D.ia, 0.7071, 2e-3, "coil 1"); near(r.D.ib, 0.7071, 2e-3, "coil 2"); near(r.M.cur, 0.7071, 2e-3, "seen by the motor");
  near(r.D.r[0], 1.5, 0.01, "the coil it found");
  // the motor supply gives the coils' power (a chopper), not the coils' current: 2 × 0.5 A² × (1.5 + 0.64) Ω at 12 V
  assert.equal(r.warn("M") + r.warn("D"), "");
  const back = drv(pulses(40, 2000, "LOW"), 0.3);
  near(back.M.steps, -40, 1e-6, "DIR low turns it the other way");
});

test("microsteps: sixteenth steps on the A4988, 1/32 on a DRV8825 from a 3.3 V board", () => {
  const a = drv(pulses(1600, 100), 0.45, { nets: { V5: ["U.5V", "D.VDD", "D.MS1", "D.MS2", "D.MS3"] } });
  assert.equal(a.D.mode, 16); near(a.M.steps, 100, 1e-6, "1600 sixteenths"); near(a.M.peak, 1, 5e-3, "one coil at the whole limit on the way");
  const d = run({ U: ["mcu", { board: "esp32", code: pulses(1600, 60).replace(/\(3,/g, "(26,").replace(/\(2,/g, "(25,") }], VS: ["vdc", { v: 24 }], D: ["stepdrv", { model: "DRV8825", ilim: 1.2 }], M: ["stepper", { model: "17HS4401" }] },
    { "0": ["VS.-", "D.GNDM", "D.GND", "U.GND"], VM: ["VS.+", "D.VMOT"], V3: ["U.3V3", "D.RST", "D.SLP", "D.MS1", "D.MS2", "D.MS3"], ST: ["U.IO26", "D.STEP"], DI: ["U.IO25", "D.DIR"],
      A1: ["D.1A", "M.A+"], A2: ["D.1B", "M.A-"], B1: ["D.2A", "M.B+"], B2: ["D.2B", "M.B-"] }, 0.3);
  assert.equal(d.D.mode, 32); near(d.M.steps, 50, 1e-6, "1600 thirty-seconds"); near(d.M.peak, 1.2, 6e-3, "its limit");
});

test("a NEMA 17 stepped at 2000 a second from rest stalls; with AccelStepper's ramp it does not", () => {
  const raw = drv(pulses(300, 246), 0.3);
  // (at 1 A in a 1.7 A motor it has 59 % of its torque: about 1150 steps a second from rest, 1500 at its rated current)
  assert.ok(raw.M.lost > 150 && Math.abs(raw.M.steps) < 8, "lost " + raw.M.lost); assert.match(raw.warn("M"), /from rest it follows about 1150 full steps a second at most with this current in its coils/);
  const slow = drv(pulses(200, 500), 0.45);
  near(slow.M.steps, 200, 1e-6, "1000 a second from rest"); assert.equal(slow.M.lost, 0);
  const acc = drv(`#include <AccelStepper.h>
AccelStepper stepper(AccelStepper::DRIVER, 3, 2);
void setup() { stepper.setMaxSpeed(2500); stepper.setAcceleration(5000); stepper.moveTo(1500); }
void loop() { stepper.run(); }`, 1.2);
  near(acc.M.steps, 1500, 1e-6, "1500 steps with a ramp to 2500 a second"); assert.equal(acc.M.lost, 0); assert.equal(acc.D.pulses, 1500);
});

test("the driver's wiring mistakes are said", () => {
  const rst = run({ U: ["mcu", { board: "uno", code: pulses(50, 2000) }], VS: ["vdc", { v: 12 }], D: ["stepdrv", {}], M: ["stepper", { model: "17HS4401" }] },
    { "0": ["VS.-", "D.GNDM", "D.GND", "U.GND"], VM: ["VS.+", "D.VMOT"], V5: ["U.5V", "D.VDD"], ST: ["U.D3", "D.STEP"], DI: ["U.D2", "D.DIR"], A1: ["D.1A", "M.A+"], A2: ["D.1B", "M.A-"], B1: ["D.2A", "M.B+"], B2: ["D.2B", "M.B-"] }, 0.3);
  assert.equal(rst.D.pulses, 0); assert.equal(rst.D.ignored, 50); assert.match(rst.D.why, /RST is left open: join it to SLP/); assert.ok(!rst.M.driven);
  const en = drv(pulses(50, 2000), 0.3, { nets: { V5: ["U.5V", "D.VDD", "D.EN"] } });
  assert.match(en.D.why, /EN is high/); assert.ok(!en.D.active && !en.M.driven); assert.equal(en.D.pulses, 50, "the translator still counts");
  const low = drv(pulses(50, 2000), 0.3, { vs: 5 });
  assert.match(low.D.why, /VMOT is 5\.0 V: under 8 V/);
  const sleep = drv(pulses(50, 2000), 0.3, { drv: { model: "DRV8825" }, nets: { V5: ["U.5V"], RS: ["D.RST"] } });
  assert.match(sleep.D.why, /RST and SLP are low: it sleeps\. Wire both to the logic supply/);
  const gap = drv(pulses(50, 2000), 0.3, { nets: { A1: ["D.1A"], A2: ["D.1B"], X: ["M.A+"], Y: ["M.A-"] } });
  assert.deepEqual(gap.D.open, [true, false]);
});

test("a 12 V motor on the driver gets what its resistance lets through; too high a limit is said", () => {
  const r = drv(pulses(100, 2000), 0.5, { motor: "42BYGHW208" });
  near(r.M.steps, 100, 1e-6, "steps"); assert.ok(r.D.sat, "under the limit"); near(r.M.cur, 12 / (30 + 0.64), 5e-3, "12 V over the coil and the bridge");
  const hot = drv(pulses(1600, 100), 0.45, { drv: { model: "DRV8825", ilim: 2.5 }, nets: { V5: ["U.5V", "D.RST", "D.SLP", "D.MS3"], RS: ["D.MS1"] } });
  assert.match(hot.warn("M"), /a coil carries 2\.50 A, over the 1\.7 A it is rated for/);
});

test("the ULN2003 board: an output goes to 0.9 V under its load, an open input leaves it off", () => {
  const r = run({ V: ["vdc", { v: 5 }], S: ["vdc", { v: 3.3 }], B: ["uln2003", {}], R1: ["resistor", { r: 50 }], R2: ["resistor", { r: 50 }] },
    { "0": ["V.-", "S.-", "B.-"], P: ["V.+", "B.+", "R1.1", "R2.1"], I: ["S.+", "B.IN1"], A: ["B.A", "R1.2"], Bq: ["B.B", "R2.2"] }, 1e-3);
  near(r.end("A"), 0.9, 0.06, "switched by 3.3 V: the Darlington's voltage at 82 mA"); near(r.end("Bq"), 5, 0.01, "an open input: off");
});

test("the operating point: a driver holds its motor; footprints and the bill of materials", () => {
  const nl = netlist({ U: ["mcu", { board: "uno", code: "void setup() {}\nvoid loop() {}" }], VS: ["vdc", { v: 12 }], D: ["stepdrv", {}], M: ["stepper", { model: "17HS4401" }] },
    { "0": ["VS.-", "D.GNDM", "D.GND", "U.GND"], VM: ["VS.+", "D.VMOT"], V5: ["U.5V", "D.VDD"], RS: ["D.RST", "D.SLP"], A1: ["D.1A", "M.A+"], A2: ["D.1B", "M.A-"], B1: ["D.2A", "M.B+"], B2: ["D.2B", "M.B-"] });
  const s = E.simulate(nl, {}); assert.ok(s.ok, s.error);
  assert.ok(s.disp.D.final.active); near(s.disp.M.final.cur, 0.7071, 2e-3, "held at 71 % of 1 A"); assert.ok(s.disp.M.final.holding);
  const fp = B.footprint("STEPDRV-16"); assert.ok(fp && fp.pads.length === 16 && fp.pads.some(p => p.name === "VMOT"), "the module's footprint");
  assert.deepEqual(L.LIB.stepper.pins({ params: { model: "28BYJ-48" } }).map(p => p.id), ["A", "B", "C", "D", "COM"]);
  assert.deepEqual(L.LIB.stepper.pins({ params: { model: "17HS4401" } }).map(p => p.id), ["A+", "A-", "B+", "B-"]);
  assert.equal(L.LIB.stepdrv.pins({ params: { model: "DRV8825" } }).find(p => p.id === "MS1").t, "M0");
});
