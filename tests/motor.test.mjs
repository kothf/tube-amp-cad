/**
 * DC motors, the L298N bridge module and the motorised potentiometer (cad-components.js "dcmotor", "l298n",
 * "motorpot"; their models in sim-chips.js): a motor's speed, current and start; the bridge's forward, reverse,
 * brake and coast, PWM on its enable pin, its regulator and jumpers, its limits; a two-coil stepper on its two
 * bridges; the pot's wipers moving with its motor, its end stops; the L298N library (node --test).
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
const UNO = (code, parts, nets) => [Object.assign({ U: ["mcu", { board: "uno", code }], VS: ["vdc", { v: 9 }], D: ["l298n", {}] }, parts),
  Object.assign({ "0": ["VS.-", "D.GND", "U.GND"], S: ["VS.+", "D.VS"], EN: ["U.D9", "D.ENA"], I1: ["U.D8", "D.IN1"], I2: ["U.D7", "D.IN2"] }, nets)];
const MOT = { parts: { M: ["dcmotor", {}] }, nets: { O1: ["D.OUT1", "M.M+"], O2: ["D.OUT2", "M.M-"] } };
const sketch = body => `const int EN = 9, IN1 = 8, IN2 = 7;
void setup() { pinMode(EN, OUTPUT); pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT); Serial.begin(9600); }
void loop() { ${body} delay(100000); }`;
const drive = (body, t, o = {}) => { const [p, n] = UNO(sketch(body), Object.assign({}, MOT.parts, o.parts), Object.assign({}, MOT.nets, o.nets)); if (o.v) p.VS = ["vdc", { v: o.v }]; if (o.motor) p.M = ["dcmotor", o.motor]; if (o.drv) p.D = ["l298n", o.drv]; if (o.drop) o.drop.forEach(k => delete n[k]); return run(p, n, t); };
const FWD = "digitalWrite(IN1, HIGH); digitalWrite(IN2, LOW); digitalWrite(EN, HIGH);";

test("a DC motor on its rated voltage: its free speed and current; with a load it slows and takes more", () => {
  const free = run({ VS: ["vdc", { v: 6 }], M: ["dcmotor", {}] }, { "0": ["VS.-", "M.M-"], P: ["VS.+", "M.M+"] }, 0.2);
  near(free.M.rpm, 200, 1, "TT motor on 6 V, turns a minute");
  near(free.M.i, 0.16, 0.003, "its current with a free shaft");
  const back = run({ VS: ["vdc", { v: 6 }], M: ["dcmotor", {}] }, { "0": ["VS.-", "M.M+"], P: ["VS.+", "M.M-"] }, 0.2);
  near(back.M.rpm, -200, 1, "wires swapped: the other way");
  const load = run({ VS: ["vdc", { v: 6 }], M: ["dcmotor", { load: "0.4" }] }, { "0": ["VS.-", "M.M-"], P: ["VS.+", "M.M+"] }, 0.2);
  assert.ok(load.M.rpm < 150 && load.M.rpm > 60 && load.M.i > 0.6, `heavy load: ${load.M.rpm.toFixed(0)} turns a minute, ${load.M.i.toFixed(2)} A`);
  const big = run({ VS: ["vdc", { v: 12 }], M: ["dcmotor", { model: "JGA25-12V" }] }, { "0": ["VS.-", "M.M-"], P: ["VS.+", "M.M+"] }, 0.2);
  near(big.M.rpm, 280, 2, "JGA25 on 12 V");
});

test("L298N: forward from rest, the start's current, about 1.3 V lost in the bridge with a small motor", () => {
  const r = drive(FWD, 0.4);
  near(r.end("O1"), 9 - 1.2 - 0.3 * r.M.i, 0.02, "OUT1: the supply less 1.2 V and 0.3 Ω");
  near(r.end("O2"), 0.6 * r.M.i, 0.02, "OUT2: 0.6 Ω to ground");
  near(r.M.peak, (9 - 1.2) / (4 + 0.9), 0.05, "the start: the supply across the winding and the bridge");
  assert.ok(r.M.rpm > 240 && r.M.rpm < 275, `a 6 V motor on 9 V less the bridge: ${r.M.rpm.toFixed(0)} turns a minute`);
  assert.equal(r.D.A.mode, "forward"); assert.equal(r.D.B.mode, "brake");
  near(r.D.v5, 5, 0.1, "the module's own 5 V");
  assert.equal(r.warn("D"), ""); assert.equal(r.warn("M"), "");
});

test("L298N: reverse, brake and coast", () => {
  const rev = drive("digitalWrite(IN1, LOW); digitalWrite(IN2, HIGH); digitalWrite(EN, HIGH);", 0.4);
  assert.ok(rev.M.rpm < -240, `backward: ${rev.M.rpm.toFixed(0)}`); assert.equal(rev.D.A.mode, "backward");
  const brake = drive(FWD + " delay(300); digitalWrite(IN1, LOW);", 0.4), coast = drive(FWD + " delay(300); digitalWrite(EN, LOW);", 0.4);
  assert.equal(brake.D.A.mode, "brake"); assert.equal(coast.D.A.mode, "coast");
  assert.ok(Math.abs(brake.M.rpm) < 60, `braked 100 ms: ${brake.M.rpm.toFixed(0)} turns a minute`);
  assert.ok(coast.M.rpm > 2 * Math.abs(brake.M.rpm) && coast.M.rpm < 240, `coasting 100 ms: ${coast.M.rpm.toFixed(0)}`);
  near(coast.M.i, 0, 1e-3, "no current while it coasts");
  // both inputs high brakes too
  const hh = drive(FWD + " delay(300); digitalWrite(IN2, HIGH);", 0.4);
  assert.equal(hh.D.A.mode, "brake"); assert.ok(Math.abs(hh.M.rpm) < 60);
});

test("L298N: PWM on the enable pin sets the speed; short pulses do not start the motor", () => {
  const at = v => drive(`digitalWrite(IN1, HIGH); digitalWrite(IN2, LOW); analogWrite(EN, ${v});`, 0.8);
  const a = at(255), b = at(128), c = at(64), d = at(12);
  assert.ok(a.M.rpm > b.M.rpm + 10 && b.M.rpm > c.M.rpm + 20, `255, 128, 64: ${[a, b, c].map(r => r.M.rpm.toFixed(0)).join(", ")} turns a minute`);
  assert.ok(Math.abs(d.M.rpm) < 5, `analogWrite 12: ${d.M.rpm.toFixed(1)} turns a minute`);
  near(b.D.A.duty, 128 / 255, 0.02, "the inspector's share of the time enabled"); assert.ok(b.D.A.pwm);
});

test("L298N: the enable jumpers, the regulator, the supply's limits", () => {
  const jump = drive("digitalWrite(IN1, HIGH); digitalWrite(IN2, LOW);", 0.3, { drop: ["EN"] });
  assert.ok(jump.M.rpm > 240 && jump.D.A.jumper, "ENA left open: its jumper enables the bridge");
  const low = drive(FWD, 0.2, { v: 5 });
  assert.match(low.D.why, /motor supply is 5\.0 V: the module's 5 V regulator wants 7 V/); near(low.M.rpm, 0, 1, "nothing turns");
  const off = drive(FWD, 0.2, { drv: { reg: "off" } });
  assert.match(off.D.why, /with the regulator's jumper off, feed the 5V pin from the board's 5 V pin/);
  const fed = drive(FWD, 0.3, { drv: { reg: "off" }, nets: { V5: ["U.5V", "D.5V"] } });
  assert.ok(fed.M.rpm > 240 && !fed.D.why, "jumper off and 5 V from the board: it runs");
  const hot = drive(FWD, 0.2, { v: 15, motor: { model: "JGA25-12V" } });
  assert.match(hot.warn("D"), /15\.0 V with the 5 V regulator's jumper on: over 12 V take the jumper off/);
  const heavy = drive(FWD, 0.2, { v: 12, motor: { model: "RS385-12V" } });
  assert.match(heavy.warn("D"), /bridge A carried 3\.\d A for \d+ ms: over the 2\.5 A a bridge of the L298N stands/);
  const fast = drive(FWD, 0.3, { v: 12 });
  assert.match(fast.warn("M"), /it has \d+\.\d V across it: it is a 6 V motor/);
});

test("a two-coil stepper on the L298N's two bridges with the Stepper library", () => {
  const code = `#include <Stepper.h>
Stepper motor(200, 8, 9, 10, 11);
void setup() { Serial.begin(9600); motor.setSpeed(60); motor.step(100); Serial.println("there"); }
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], VS: ["vdc", { v: 12 }], D: ["l298n", {}], M: ["stepper", { model: "42BYGHW208" }] },
    { "0": ["VS.-", "D.GND", "U.GND"], S: ["VS.+", "D.VS"], I1: ["U.D8", "D.IN1"], I2: ["U.D9", "D.IN2"], I3: ["U.D10", "D.IN3"], I4: ["U.D11", "D.IN4"],
      A1: ["D.OUT1", "M.A+"], A2: ["D.OUT2", "M.A-"], B1: ["D.OUT3", "M.B+"], B2: ["D.OUT4", "M.B-"] }, 0.6);
  near(r.M.steps, 100, 0.01, "steps"); assert.equal(r.M.lost, 0);
  near(r.M.cur, (12 - 1.2) / (30 + 0.9), 0.01, "a coil's current: the supply less the bridge over 30 Ω");
  assert.equal(r.lines[0], "there"); assert.equal(r.warn("M"), ""); assert.equal(r.warn("D"), "");
});

test("motorised pot: the wipers move with the motor, at the speed its voltage gives, and stop at the ends", () => {
  const P = (o, v, t, flip) => run({ VS: ["vdc", { v }], P: ["motorpot", o], R1: ["resistor", { r: 1e9 }], R2: ["resistor", { r: 1e9 }] },
    { "0": ["VS.-", flip ? "P.M+" : "P.M-", "P.1", "P.1b", "R1.2", "R2.2"], S: ["VS.+", flip ? "P.M-" : "P.M+"], T: ["P.2"], W: ["P.W", "R1.1"], Wb: ["P.Wb", "R2.1"] }, t);
  const up = P({ taper: "lin", pos: 0.3, travel: 10 }, 4.5, 2);
  near(up.disp.P.final.pos, 0.5, 0.01, "2 s at 4.5 V of a 10 s travel: 30 % to 50 %");
  near(up.disp.P.final.i, 0.1, 0.005, "the motor's current");
  const down = P({ taper: "lin", pos: 0.3, travel: 10 }, 4.5, 2, true);
  near(down.disp.P.final.pos, 0.1, 0.01, "the other way");
  const slow = P({ taper: "lin", pos: 0.3, travel: 10 }, 3, 2);
  assert.ok(slow.disp.P.final.pos > 0.33 && slow.disp.P.final.pos < 0.45, `on 3 V it is slower: ${slow.disp.P.final.pos.toFixed(3)}`);
  const end = P({ taper: "lin", pos: 0.9, travel: 10 }, 4.5, 2);
  assert.equal(end.disp.P.final.pos, 1); assert.ok(end.disp.P.final.slip, "at the end stop the clutch slips");
  near(end.disp.P.final.i, 0.1, 0.005, "the motor turns on");
  const over = P({ taper: "lin", pos: 0.3, travel: 10 }, 9, 0.5);
  assert.match(over.warn("P"), /its motor has 9\.0 V across it: it is made for 4\.5 V/);
});

test("motorised pot: both tracks follow, linear and audio taper, in DC and in a run", () => {
  const nets = { "0": ["VS.-", "P.1", "P.1b", "VM.-", "P.M-"], S: ["VS.+", "P.2", "P.2b"], W: ["P.W", "R1.1"], Wb: ["P.Wb", "R2.1"], M: ["VM.+", "P.M+"] };
  const parts = o => ({ VS: ["vdc", { v: 10 }], VM: ["vdc", { v: 0 }], P: ["motorpot", o], R1: ["resistor", { r: 1e9 }], R2: ["resistor", { r: 1e9 }] });
  nets["0"].push("R1.2", "R2.2");
  const lin = run(parts({ taper: "lin", pos: 0.3, r: 10e3 }), nets, 0.01);
  near(lin.end("W"), 3, 0.01, "linear, 30 %: 3 V of 10"); near(lin.end("Wb"), 3, 0.01, "the second track");
  const log = run(parts({ taper: "log", pos: 0.5, r: 100e3 }), nets, 0.01);
  near(log.end("W"), 10 * 9 / 99, 0.01, "audio taper at half travel: 9 %");
  const one = L.LIB.motorpot.pins({ params: { gangs: 1 } }).map(p => p.id);
  assert.deepEqual(one, ["1", "2", "W", "M+", "M-"]);
});

test("the example sketches: the motor both ways, and the pot's knob to a set place", () => {
  const ex = id => { const src = readFileSync(new URL("../cad-mcu.js", import.meta.url), "utf8"), i = src.indexOf(`{ id: "${id}"`), a = src.indexOf("code: `", i) + 7; return src.slice(a, src.indexOf("` }", a)); };
  const [p, n] = UNO(ex("l298n"), MOT.parts, MOT.nets);
  const at = t => run(p, n, t);
  const a = at(0.55), b = at(1.15), d = at(1.75), c = at(2.35);
  assert.ok(a.M.rpm > 240, `forward: ${a.M.rpm.toFixed(0)}`); assert.ok(b.M.rpm > 100 && b.M.rpm < a.M.rpm - 15, `slower: ${b.M.rpm.toFixed(0)}`);
  assert.ok(c.M.rpm < -240, `back: ${c.M.rpm.toFixed(0)}`); assert.ok(Math.abs(d.M.rpm) < 3, `stop: ${d.M.rpm.toFixed(1)}`);
  assert.deepEqual(c.lines, ["forward", "slower", "stop", "back"]); assert.equal(c.warn("D"), "", "the stop before the turn-round keeps the bridge under its 2.5 A");
  const [pp, pn] = UNO(ex("motorpot"), { P: ["motorpot", { taper: "lin", pos: 0.2 }], R1: ["resistor", { r: 1e9 }] },
    { O1: ["D.OUT1", "P.M+"], O2: ["D.OUT2", "P.M-"], V5: ["U.5V", "P.2b"], FB: ["P.Wb", "U.A0"], T: ["P.2"], W: ["P.W", "R1.1"], I1: ["U.D9", "D.IN1"], I2: ["U.D10", "D.IN2"] });
  delete pn.EN;                                             // (the enable jumper left on)
  pn["0"].push("P.1", "P.1b", "R1.2");
  const r = run(pp, pn, 5.2);
  assert.ok(Math.abs(+r.lines[0] - 700) <= 8, `it stops within 8 of 700: ${r.lines[0]}`);
  near(r.disp.P.final.pos, 0.685, 0.03, "the knob at about 68 % (700 of 1023, the board's 5 V a little low)");
  assert.equal(r.warn("P"), ""); assert.equal(r.warn("D"), "");
});

test("the L298N library: forward, backward, stop, its speed and its names", () => {
  const code = `#include <L298N.h>
L298N motor(9, 8, 7);
void setup() {
  Serial.begin(9600);
  motor.setSpeed(200);
  motor.forward(); delay(300);
  Serial.println(motor.getDirection() == L298N::FORWARD ? "F" : "?"); Serial.println(motor.isMoving());
  motor.backward(); delay(300);
  Serial.println(motor.getDirection() == L298N::BACKWARD ? "B" : "?");
  motor.run(L298N::STOP);
  Serial.println(motor.isMoving()); Serial.println(motor.getSpeed());
}
void loop() {}`;
  const [p, n] = UNO(code, MOT.parts, MOT.nets);
  const a = run(p, n, 0.29), b = run(p, n, 0.59), c = run(p, n, 0.8);
  assert.ok(a.M.rpm > 200 && a.D.A.pwm, `forward at 200 of 255: ${a.M.rpm.toFixed(0)}`); assert.ok(b.M.rpm < -200, `backward: ${b.M.rpm.toFixed(0)}`);
  assert.equal(c.D.A.mode, "brake"); assert.ok(Math.abs(c.M.rpm) < 5);
  assert.deepEqual(c.lines, ["F", "1", "B", "0", "200"]);
  // two pins: the enable jumper stays on the module
  const two = `#include <L298N.h>\nL298N motor(8, 7);\nvoid setup() { motor.forward(); }\nvoid loop() {}`;
  const [p2, n2] = UNO(two, MOT.parts, MOT.nets); delete n2.EN;
  assert.ok(run(p2, n2, 0.3).M.rpm > 240);
});

test("bill of materials, footprints and checks' names", () => {
  const nl = { parts: [["M1", "dcmotor", {}], ["DA1", "l298n", {}], ["R1", "motorpot", {}]].map(([label, type, params], k) => { const c = { params: Object.assign({}, L.LIB[type].defaults, params) }; return { id: "c" + k, type, label, params: c.params, pins: L.LIB[type].pins(c).map((q, i) => ({ id: q.id, net: k * 20 + i + 1 })) }; }) };
  const fp = B.physicalParts(nl).map(g => `${g.ref} ${g.defaultFp}`);
  assert.deepEqual(fp.sort(), ["DA1 WIRE-13", "M1 TERM-5.08-2", "R1 WIRE-8"]);
  assert.ok(L.DCMOTORS["TT-6V"] && L.dcMotor({ params: { model: "nope" } }) === L.DCMOTORS["TT-6V"]);
});
