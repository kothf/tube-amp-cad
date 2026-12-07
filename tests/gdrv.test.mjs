/**
 * Gate driver ICs (cad-components.js "gdrv", GATE_DRIVERS): TC4427, UCC27524, IR2104, IR2110 driving a gate's
 * capacitance from logic: levels, the datasheets' delays, enables and shutdowns, the undervoltage lockouts, the
 * IR2104's dead time, the IR2110's logic thresholds as shares of VDD, pins on their footprints (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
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
function tran(parts, nets, tStop, maxStep = 2e-9) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop, maxStep });
  assert.ok(r.ok, r.error);
  r.v = (k, x = tStop) => { const y = r.nodes[nl.map.get(k)]; let j = 1; while (j < r.t.length - 1 && r.t[j] < x) j++; return y[j]; };
  // the first time after t0 that k crosses level (rising when up)
  r.cross = (k, level, up, t0 = 0) => { const y = r.nodes[nl.map.get(k)]; for (let j = 1; j < r.t.length; j++) if (r.t[j] > t0 && (up ? y[j - 1] < level && y[j] >= level : y[j - 1] > level && y[j] <= level)) return r.t[j]; return null; };
  return r;
}
const vdc = v => ["vdc", { v }], R = r => ["resistor", { r }], C = c => ["capacitor", { c }];
const pulse = (vhi, td, pw, per) => ["siggen", { wave: "pulse", vlo: 0, vhi, td, tr: 1e-9, tf: 1e-9, pw, per, rs: 1 }];
const NS = 1e-9;

test("every gate driver: pins on the grid, each with a number that is a pad of its footprints", () => {
  Object.entries(L.GATE_DRIVERS).forEach(([k, m]) => {
    const c = { type: "gdrv", params: { model: k }, label: "DA1" }, pins = L.LIB.gdrv.pins(c), nums = L.LIB.gdrv.pinNumbers(c);
    pins.forEach(p => { assert.equal(Math.abs(p.x % 10), 0, `${k} ${p.id} x`); assert.equal(Math.abs(p.y % 10), 0, `${k} ${p.id} y`); assert.ok(nums[p.id], `${k} ${p.id} number`); });
    [m.pkg, m.smd].filter(Boolean).forEach(name => { const pads = new Set(B.footprint(name).pads.map(q => q.num)); Object.values(nums).flatMap(u => String(u).split(",")).forEach(u => assert.ok(pads.has(u), `${k}: ${u} on ${name}`)); });
  });
});

// a low-side driver at 12 V: INA from a 3.3 V pulse (on at 100 ns for 400 ns), OUTA into 2 Ω and a 2.2 nF gate
function lowSide(model, vdd, en) {
  const parts = { V: vdc(vdd), G: pulse(3.3, 100 * NS, 400 * NS, 2e-6), D: ["gdrv", { model }], RG: R(2), CG: C(2.2e-9) };
  const nets = { "0": ["V.-", "G.-", "D.GND", "CG.2"], P: ["V.+", "D.VDD"], I: ["G.+", "D.INA"], O: ["D.OUTA", "RG.1"], GT: ["RG.2", "CG.1"] };
  if (en !== undefined) (en ? nets.P : nets["0"]).push("D.ENA");
  return tran(parts, nets, 900 * NS);
}

test("UCC27524: OUTA follows a 3.3 V input to 12 V on a 2.2 nF gate, 17 ns each way; ENA low holds it low; under the 4.1 V lockout it stays low", () => {
  const r = lowSide("UCC27524", 12);
  near(r.v("GT", 400 * NS), 12, 0.1, "gate high");
  near(r.cross("O", 6, true) - 100.5 * NS, 17 * NS, 6 * NS, "turn-on delay to the output's half swing");
  near(r.cross("O", 6, false, 300 * NS) - 500.5 * NS, 17 * NS, 6 * NS, "turn-off delay");
  assert.ok(r.v("GT", 850 * NS) < 0.1, "low again");
  assert.ok(lowSide("UCC27524", 12, 0).v("GT", 400 * NS) < 0.1, "ENA low");
  assert.ok(lowSide("UCC27524", 12, 1).v("GT", 400 * NS) > 11.9, "ENA high");
  assert.ok(lowSide("UCC27524", 3.6).v("GT", 400 * NS) < 0.1, "VDD 3.6 V: locked out");
});

test("TC4427: on 20 ns, off 40 ns (datasheet typical, 18 V); its 7 Ω charges the gate", () => {
  const r = lowSide("TC4427", 18);
  // (the datasheet times the output from its 10 % and 90 % points)
  near(r.cross("O", 1.8, true) - 100.5 * NS, 20 * NS, 6 * NS, "tD1");
  near(r.cross("O", 16.2, false, 300 * NS) - 500.5 * NS, 40 * NS, 6 * NS, "tD2");
  near(r.v("GT", 400 * NS), 18, 0.1, "gate high");
});

test("IR2104: IN high turns HO on (to VB), low turns LO on, with about 0.5 µs dead time between them; SD low turns both off", () => {
  const parts = sd => ({ V: vdc(12), VB: vdc(12), G: pulse(5, 1e-6, 3e-6, 10e-6), VSD: vdc(sd), D: ["gdrv", { model: "IR2104" }], RH: R(10), CH: C(1e-9), RL: R(10), CL: C(1e-9) });
  const nets = { "0": ["V.-", "VB.-", "G.-", "VSD.-", "D.COM", "D.VS", "CH.2", "CL.2"], P: ["V.+", "D.VCC"], B: ["VB.+", "D.VB"], I: ["G.+", "D.IN"], S: ["VSD.+", "D.SD"], HO: ["D.HO", "RH.1"], H: ["RH.2", "CH.1"], LO: ["D.LO", "RL.1"], Lg: ["RL.2", "CL.1"] };
  const r = tran(parts(5), nets, 6e-6, 10 * NS);
  assert.ok(r.v("H", 0.9e-6) < 0.1 && r.v("Lg", 0.9e-6) > 11.9, "IN low: LO on, HO off");
  assert.ok(r.v("H", 3.5e-6) > 11.9 && r.v("Lg", 3.5e-6) < 0.1, "IN high: HO on, LO off");
  // (timed at the outputs' 90 % and 10 % points, as the datasheet does)
  const loOff = r.cross("LO", 10.8, false, 0.5e-6), hoOn = r.cross("HO", 1.2, true, 0.5e-6);
  near(hoOn - loOff, 520 * NS, 60 * NS, "dead time LO off → HO on");
  near(hoOn - 1e-6, 680 * NS, 40 * NS, "ton");
  const off = tran(parts(0), nets, 6e-6, 10 * NS);
  assert.ok(off.v("H", 3.5e-6) < 0.1 && off.v("Lg", 0.9e-6) < 0.1, "SD low: both off");
});

test("IR2110: 3.3 V logic on VDD switches HIN/LIN (thresholds 0.63 / 0.4 of VDD); SD high turns both off; VCC under 8.2 V locks LO out, VB–VS under 8.2 V locks HO out", () => {
  const run = (vcc, vbs, sd) => tran({ V: vdc(vcc), VB: vdc(vbs), VL: vdc(3.3), VH: vdc(3.3), VSD: vdc(sd), D: ["gdrv", { model: "IR2110" }], CH: C(1e-9), CL: C(1e-9) },
    { "0": ["V.-", "VB.-", "VL.-", "VH.-", "VSD.-", "D.COM", "D.VSS", "D.VS", "CH.2", "CL.2"], P: ["V.+", "D.VCC"], B: ["VB.+", "D.VB"], L3: ["VL.+", "D.VDD", "D.LIN"], H3: ["VH.+", "D.HIN"], S: ["VSD.+", "D.SD"], HO: ["D.HO", "CH.1"], LO: ["D.LO", "CL.1"] }, 1e-6, 10 * NS);
  let r = run(15, 15, 0); assert.ok(r.v("HO") > 14.9 && r.v("LO") > 14.9, `both on: ${r.v("HO")}, ${r.v("LO")}`);
  r = run(15, 15, 3.3); assert.ok(r.v("HO") < 0.1 && r.v("LO") < 0.1, "SD high: both off");
  r = run(7.5, 15, 0); assert.ok(r.v("LO") < 0.1 && r.v("HO") < 0.1, "VCC 7.5 V: locked out");
  r = run(15, 7.5, 0); assert.ok(r.v("HO") < 0.1 && r.v("LO") > 14.9, "VBS 7.5 V: HO locked out only");
});
