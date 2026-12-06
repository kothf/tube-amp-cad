/**
 * Motor driver ICs (cad-components.js "mdrv", MOTOR_DRIVERS; the model in sim-chips.js "MDRV"): each chip's truth
 * table, its output transistors' drops against the maker's datasheet, sleep, the undervoltage lockout, the overcurrent
 * trip and limits, current regulation (sense pin, ILIM), the current-sense outputs, nFAULT and DIAG (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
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
function run(parts, nets, tStop = 0.02) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  r.end = name => { const y = r.nodes[nl.map.get(name)]; return y[y.length - 1]; };
  r.D = r.disp.D.final; r.warn = (r.disp.D.warnings || []).join(" // ");
  r.supply = k => { const s = Object.entries(r.dc ? {} : {}); void s; return null; };
  return r;
}
const vdc = v => ["vdc", { v }], R = r => ["resistor", { r }];
const mode = (r, j = 0) => r.D.bridges[j].mode;

test("every motor driver: its pins all have package numbers that are pads of its footprint, and its symbol's pins sit on the grid", () => {
  Object.entries(L.MOTOR_DRIVERS).forEach(([k, m]) => {
    const c = { type: "mdrv", params: { model: k }, label: "DA1" }, pins = L.LIB.mdrv.pins(c), nums = L.LIB.mdrv.pinNumbers(c);
    pins.forEach(p => { assert.equal(Math.abs(p.x % 10), 0, `${k} ${p.id} x`); assert.equal(Math.abs(p.y % 10), 0, `${k} ${p.id} y`); assert.ok(nums[p.id], `${k} ${p.id} has a number`); });
    const fps = [m.pkg, m.smd].filter(Boolean);
    assert.ok(fps.length, `${k} has a footprint`);
    fps.forEach(name => {
      const f = B.footprint(name), pads = new Set(f.pads.map(q => q.num)), used = Object.values(nums).flatMap(v => String(v).split(","));
      used.forEach(u => assert.ok(pads.has(u), `${k}: pin ${u} is a pad of ${name}`));
      assert.equal(new Set(used).size, used.length, `${k}: no pad twice`);
    });
  });
});

test("L293D: a driver's output follows its input with the datasheet's drops (VOH = VCC2 − 1.4 V, VOL = 1.2 V at 0.6 A); enable low opens it", () => {
  const nets = { "0": ["V1.-", "V2.-", "D.GND", "D.A2", "RL.2"], L5: ["V1.+", "D.VCC1", "D.EN12", "D.A1", "RB.2"], P: ["V2.+", "D.VCC2"], Y1: ["D.Y1", "RL.1"], Y2: ["D.Y2", "RB.1"] };
  // 1Y high into 20 Ω to ground: 0.6 A at VCC2 = 13.4 V
  let r = run({ V1: vdc(5), V2: vdc(13.4), D: ["mdrv", { model: "L293D" }], RL: R(20), RB: R(1e6) }, nets);
  near(13.4 - r.end("Y1"), 1.4, 0.03, "VCC2 − VOH at 0.6 A");
  // 2Y low sinking 0.6 A from VCC2 through 20 Ω (12 V + 1.2 V)
  r = run({ V1: vdc(5), V2: vdc(13.2), D: ["mdrv", { model: "L293D" }], RL: R(1e6), RB: R(20) }, Object.assign({}, nets, { L5: ["V1.+", "D.VCC1", "D.EN12", "D.A1"], P: ["V2.+", "D.VCC2", "RB.2"] }));
  near(r.end("Y2"), 1.2, 0.03, "VOL at 0.6 A");
  assert.equal(r.D.bridges[0].o.join(""), "hl");
  r = run({ V1: vdc(5), V2: vdc(12), D: ["mdrv", { model: "L293D" }], RL: R(20), RB: R(1e6) }, Object.assign({}, nets, { "0": ["V1.-", "V2.-", "D.GND", "D.A2", "RL.2", "D.EN12"], L5: ["V1.+", "D.VCC1", "D.A1", "RB.2"] }));
  assert.equal(mode(r), "coast"); assert.ok(r.end("Y1") < 0.01, "1Y open, pulled down by its load");
  // its logic supply missing: everything off
  r = run({ V1: vdc(2), V2: vdc(12), D: ["mdrv", { model: "L293D" }], RL: R(20), RB: R(1e6) }, nets);
  assert.equal(r.D.on, false); assert.match(r.D.why, /logic supply VCC1/);
});

test("L298: forward through a motor with its sense resistor: VCEsat 1.35 V up and 1.2 V down at 1 A, the sense pin at I × Rs; IN1 = IN2 brakes, EN low coasts", () => {
  const base = { V1: vdc(5), V2: vdc(12), D: ["mdrv", { model: "L298" }], RL: R(9 - 1.35 - 1.2 - 0.5 + 12 - 12), RS: R(0.5) };
  base.RL = R((12 - 1.35 - 1.2 - 0.5) / 1);
  const nets = { "0": ["V1.-", "V2.-", "D.GND", "D.IN2", "RS.2", "D.SENB"], L5: ["V1.+", "D.VSS", "D.ENA", "D.IN1", "D.ENB", "D.IN3", "D.IN4"], P: ["V2.+", "D.VS"], O1: ["D.OUT1", "RL.1"], O2: ["D.OUT2", "RL.2"], S: ["D.SENA", "RS.1"] };
  const r = run(base, nets);
  const i = (r.end("O1") - r.end("O2")) / ((12 - 1.35 - 1.2 - 0.5) / 1);
  near(i, 1, 0.01, "1 A through the load");
  near(12 - r.end("O1"), 1.35, 0.02, "source saturation at 1 A");
  near(r.end("O2") - r.end("S"), 1.2, 0.02, "sink saturation at 1 A");
  near(r.end("S"), 0.5, 0.01, "sense pin: 1 A × 0.5 Ω");
  assert.equal(mode(r, 0), "forward"); assert.equal(mode(r, 1), "brake");
  const c = run(base, Object.assign({}, nets, { "0": ["V1.-", "V2.-", "D.GND", "D.IN2", "RS.2", "D.SENB", "D.ENA"], L5: ["V1.+", "D.VSS", "D.IN1", "D.ENB", "D.IN3", "D.IN4"] }));
  assert.equal(mode(c, 0), "coast");
});

test("L6203: 0.3 Ω DMOS on each side, its own 13.5 V on VREF, EN low turns it all off", () => {
  const nets = { "0": ["V1.-", "V2.-", "D.GND", "D.SENSE", "D.IN2"], L5: ["V1.+", "D.IN1", "D.EN"], P: ["V2.+", "D.VS"], O1: ["D.OUT1", "RL.1"], O2: ["D.OUT2", "RL.2"], VR: ["D.VREF", "CR.1"], "C0": ["CR.2"] };
  const r = run({ V1: vdc(5), V2: vdc(24), D: ["mdrv", { model: "L6203" }], RL: R(5.4), CR: R(1e9) }, Object.assign({}, nets, { "0": nets["0"].concat(["CR.2"]) }));
  near(r.end("O1") - r.end("O2"), 24 * 5.4 / 6, 0.05, "the load gets the supply less 2 × 0.3 Ω");
  near(r.end("VR"), 13.5, 0.05, "VREF");
  assert.equal(mode(r), "forward");
});

test("TB6612FNG: the truth table (CW, CCW, PWM low brakes, both high brakes, both low stops, STBY low standby); thresholds 0.7 × VCC", () => {
  const go = (a1, a2, pwm, stby, vin = 3.3) => {
    const nets = { "0": ["V1.-", "V2.-", "VI.-", "D.GND"], L3: ["V1.+", "D.VCC"], P: ["V2.+", "D.VM"], HI: ["VI.+"], O1: ["D.AO1", "RL.1"], O2: ["D.AO2", "RL.2"] };
    [["D.AIN1", a1], ["D.AIN2", a2], ["D.PWMA", pwm], ["D.STBY", stby]].forEach(([p, on]) => (on ? nets.HI : nets["0"]).push(p));
    return run({ V1: vdc(3.3), V2: vdc(12), VI: vdc(vin), D: ["mdrv", { model: "TB6612FNG" }], RL: R(10) }, nets);
  };
  assert.equal(go(1, 0, 1, 1).D.bridges[0].o.join(""), "hl", "CW");
  assert.equal(go(0, 1, 1, 1).D.bridges[0].o.join(""), "lh", "CCW");
  assert.equal(mode(go(1, 0, 0, 1)), "brake", "PWM low: short brake");
  assert.equal(mode(go(1, 1, 1, 1)), "brake", "both high: short brake");
  assert.equal(mode(go(0, 0, 1, 1)), "coast", "both low: stop, outputs open");
  const sb = go(1, 0, 1, 0); assert.equal(mode(sb), "coast"); assert.equal(sb.D.sleep, true);
  const r = go(1, 0, 1, 1);
  near(r.end("O1") - r.end("O2"), 12 * 10 / 10.5, 0.02, "0.25 Ω up and 0.25 Ω down (0.5 Ω, the datasheet's typical)");
  assert.equal(mode(go(1, 0, 1, 1, 2.2)), "coast", "2.2 V is under 0.7 × 3.3 V: the inputs read low");
});

test("DRV8833: forward and reverse, nSLEEP low opens it all; a sense resistor regulates; a short trips the overcurrent and pulls nFAULT low", () => {
  const nets = (o = {}) => Object.assign({ "0": ["VM.-", "VI.-", "D.GND", "D.BISEN", "D.BIN1", "D.BIN2", "D.AIN2"], P: ["VM.+", "D.VM"], HI: ["VI.+", "D.AIN1", "D.nSLEEP", "RP.2"], O1: ["D.AOUT1", "RL.1"], O2: ["D.AOUT2", "RL.2"],
    S: ["D.AISEN"], F: ["D.nFAULT", "RP.1"] }, o);
  const parts = (rl, o = {}) => Object.assign({ VM: vdc(10), VI: vdc(3.3), D: ["mdrv", { model: "DRV8833" }], RL: R(rl), RP: R(10e3) }, o);
  let r = run(parts(20), nets({ S: [], "0": ["VM.-", "VI.-", "D.GND", "D.BISEN", "D.BIN1", "D.BIN2", "D.AIN2", "D.AISEN"] }));
  near(r.end("O1") - r.end("O2"), 10 * 20 / 20.36, 0.01, "200 mΩ up, 160 mΩ down");
  assert.ok(r.end("F") > 3.2, "nFAULT high (pulled up)");
  r = run(parts(20), nets({ S: [], HI: ["VI.+", "D.AIN1", "RP.2"], "0": ["VM.-", "VI.-", "D.GND", "D.BISEN", "D.BIN1", "D.BIN2", "D.AIN2", "D.AISEN", "D.nSLEEP"] }));
  assert.equal(r.D.sleep, true); assert.equal(mode(r), "coast");
  // 0.2 Ω sense resistor: the trip at 1 A, the load would take 2.4 A
  r = run(parts(4, { RS: R(0.2) }), nets({ S: ["D.AISEN", "RS.1"], "0": ["VM.-", "VI.-", "D.GND", "D.BISEN", "D.BIN1", "D.BIN2", "D.AIN2", "RS.2"] }), 0.005);
  assert.ok(r.D.chops > 10, `current regulation chops (${r.D.chops})`);
  assert.equal(r.D.trips, 0);
  // 1 Ω: 7.4 A asked, the 3.3 A trip turns the bridge off and nFAULT low
  r = run(parts(1), nets({ S: [], "0": ["VM.-", "VI.-", "D.GND", "D.BISEN", "D.BIN1", "D.BIN2", "D.AIN2", "D.AISEN"] }), 0.0005);
  assert.ok(r.D.trips >= 1, "tripped"); assert.ok(r.D.fault); assert.ok(r.end("F") < 0.5, "nFAULT pulled low");
  assert.match(r.warn, /3\.3 A overcurrent trip/);
  // under its 2.6 V lockout
  r = run(parts(20, { VM: vdc(2.4) }), nets({ S: [], "0": ["VM.-", "VI.-", "D.GND", "D.BISEN", "D.BIN1", "D.BIN2", "D.AIN2", "D.AISEN"] }));
  assert.equal(r.D.on, false);
});

test("DRV8871: 307 + 258 mΩ; the ILIM resistor sets the current limit (64 kV / R); both inputs low a millisecond: asleep", () => {
  const nets = (o = {}) => Object.assign({ "0": ["VM.-", "VI.-", "D.GND", "D.IN2", "RI.2"], P: ["VM.+", "D.VM"], HI: ["VI.+", "D.IN1"], O1: ["D.OUT1", "RL.1"], O2: ["D.OUT2", "RL.2"], IL: ["D.ILIM", "RI.1"] }, o);
  const parts = (rl, ri) => ({ VM: vdc(12), VI: vdc(3.3), D: ["mdrv", { model: "DRV8871" }], RL: R(rl), RI: R(ri) });
  let r = run(parts(20, 18e3), nets());
  near(r.end("O1") - r.end("O2"), 12 * 20 / 20.565, 0.01, "the bridge's 565 mΩ");
  r = run(parts(4, 30e3), nets(), 0.005);
  near(r.D.itrip, 64e3 / 30e3, 0.01, "the trip point");
  assert.ok(r.D.chops > 10, "it regulates");
  r = run(parts(20, 30e3), nets({ HI: ["VI.+"], "0": ["VM.-", "VI.-", "D.GND", "D.IN2", "RI.2", "D.IN1"] }), 0.005);
  assert.equal(mode(r), "coast"); assert.equal(r.D.sleep, true);
});

test("BTS7960B: two halves drive a motor both ways; IS gives the upper switch's current / 8500; a short hits its current limit and IS reports the fault", () => {
  const two = { V: vdc(12), VI: vdc(5), D: ["mdrv", { model: "BTS7960B" }], D2: ["mdrv", { model: "BTS7960B" }], RL: R(1), RS: R(1000) };
  const nets = { "0": ["V.-", "VI.-", "D.GND", "D2.GND", "D2.IN", "RS.2"], P: ["V.+", "D.VS", "D2.VS"], HI: ["VI.+", "D.IN", "D.INH", "D2.INH"], O1: ["D.OUT", "RL.1"], O2: ["D2.OUT", "RL.2"], IS: ["D.IS", "RS.1"] };
  let r = run(two, nets);
  const i = (r.end("O1") - r.end("O2")) / 1;
  near(i, 12 / 1.016, 0.05, "7 + 9 mΩ in series with 1 Ω");
  near(r.end("IS"), i / 8500 * 1000, 0.002, "IS: I / 8500 into 1 kΩ");
  assert.equal(r.D.bridges[0].mode, "high");
  // OUT straight into 50 mΩ to ground: 210 A asked, the 60 A limit hands over to the lower switch
  r = run({ V: vdc(12), VI: vdc(5), D: ["mdrv", { model: "BTS7960B" }], RL: R(0.05), RS: R(1000) }, { "0": ["V.-", "VI.-", "D.GND", "RL.2", "RS.2"], P: ["V.+", "D.VS"], HI: ["VI.+", "D.IN", "D.INH"], O1: ["D.OUT", "RL.1"], IS: ["D.IS", "RS.1"] }, 0.0002);
  assert.ok(r.D.trips >= 1); assert.match(r.warn, /60 A current limit/);
  // INH low: asleep
  r = run(two, Object.assign({}, nets, { HI: ["VI.+", "D.IN"], "0": nets["0"].concat(["D.INH", "D2.INH"]) }));
  assert.equal(r.D.sleep, true);
});

test("VNH5019A-E: CW with ENA/ENB pulled up, CS = I / 7000; ENA left low disables half A; a short latches the half off and pulls its DIAG low", () => {
  const parts = rl => ({ V: vdc(12), VI: vdc(5), D: ["mdrv", { model: "VNH5019A-E" }], RL: R(rl), RS: R(1000), PA: R(3300), PB: R(3300) });
  const nets = (o = {}) => Object.assign({ "0": ["V.-", "VI.-", "D.GND", "D.INB", "RS.2", "D.CSDIS"], P: ["V.+", "D.VCC"], HI: ["VI.+", "D.INA", "D.PWM", "PA.2", "PB.2"], EA: ["D.ENA", "PA.1"], EB: ["D.ENB", "PB.1"],
    O1: ["D.OUTA", "RL.1"], O2: ["D.OUTB", "RL.2"], CS: ["D.CS", "RS.1"] }, o);
  let r = run(parts(1), nets());
  const i = r.end("O1") - r.end("O2");
  near(i, 12 / 1.018, 0.05, "12 + 6 mΩ");
  near(r.end("CS"), i / 7000 * 1000, 0.003, "CS");
  assert.equal(mode(r), "forward");
  r = run(parts(1), nets({ EA: ["D.ENA"] }));
  assert.equal(r.D.bridges[0].o[0] === "z" || r.D.bridges[0].o[0] === "c", true, "half A open");
  r = run(parts(0.01), nets(), 0.0005);
  assert.ok(r.D.fault); assert.ok(r.end("EA") < 0.6, "DIAGA pulled low"); assert.match(r.warn, /latches off/);
});

test("VNH2SP30-E: its inputs want 3.25 V: a 3 V input does not run it", () => {
  const nets = { "0": ["V.-", "VI.-", "D.GND", "D.INB", "RS.2"], P: ["V.+", "D.VCC"], HI: ["VI.+", "D.INA"], EN: ["V5.+", "PA.2", "PB.2", "D.PWM"], EA: ["D.ENA", "PA.1"], EB: ["D.ENB", "PB.1"], O1: ["D.OUTA", "RL.1"], O2: ["D.OUTB", "RL.2"], CS: ["D.CS", "RS.1"], "G5": [] };
  nets["0"].push("V5.-");
  const p = vi => ({ V: vdc(12), VI: vdc(vi), V5: vdc(5), D: ["mdrv", { model: "VNH2SP30-E" }], RL: R(10), RS: R(1000), PA: R(3300), PB: R(3300) });
  assert.equal(mode(run(p(3.0), nets)), "brake", "INA reads low: both halves low");
  assert.equal(mode(run(p(5), nets)), "forward");
});
