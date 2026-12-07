/**
 * Protection ICs (cad-components.js "protic"): pins on their footprints' pads, the TPS2595 eFuse (on-state drop, current
 * limit set by RILM, ILM monitor, soft-start slope, output clamp, enable and undervoltage, thermal shutdown with auto-retry or
 * latch) and the uPC1237 speaker protector (shunt, power-on delay, DC offset, latch) against their sheets (node --test).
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
function tran(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop, timeLimit: 60 }, o));
  assert.ok(r.t, r.error); r.v = k => r.nodes[nl.map.get(k)]; return r;
}
const R = r => ["resistor", { r }];
function dc(parts, nets) { const nl = netlist(parts, nets), r = E.simulate(nl, {}); assert.ok(r.ok, r.error); r.v = k => r.dc.nodes[nl.map.get(k)]; return r; }
const step = (vhi, td, tr = 1e-4) => ["siggen", { wave: "pulse", vlo: 0, vhi, td, tr, tf: tr, pw: 1e6, per: 2e6, rs: 0.001 }];

const efuse = (model, extra = {}) => ["protic", Object.assign({ model }, extra)];
// an eFuse fed from V (vdc or a step), EN tied to IN, RILM on ILM, a load and optionally a capacitor on OUT
function efc(model, src, rilm, rl, o = {}) {
  const parts = { V: src, U: efuse(model), RI: R(rilm), RL: R(rl), VP: ["vdc", { v: 3.3 }], RP: R(10e3) };
  const nets = { "0": ["V.-", "U.GND", "RI.2", "RL.2", "VP.-"], IN: ["V.+", "U.IN", "U.EN"], OUT: ["U.OUT", "RL.1"], ILM: ["U.ILM", "RI.1"], P: ["VP.+", "RP.1"], F: ["RP.2", "U.FLT"] };
  if (o.cout) { parts.CO = ["capacitor", { c: o.cout }]; nets.OUT.push("CO.1"); nets["0"].push("CO.2"); }
  if (o.cdv) { parts.CD = ["capacitor", { c: o.cdv }]; nets.DV = ["U.DVDT", "CD.1"]; nets["0"].push("CD.2"); }
  return [parts, nets];
}

test("every protection IC: pins on the grid, each pad of the footprint used once", () => {
  for (const model of Object.keys(L.PROT_ICS)) {
    const def = L.LIB.protic, c = { type: "protic", params: { model }, label: "U1" }, pins = def.pins(c);
    pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${model} pin ${p.id} on the grid`));
    const name = B.fpOptions({ type: "protic", members: [{ params: c.params, pins }] })[0], f = name && B.footprint(name);
    assert.ok(f, `${model}: footprint ${name}`);
    const used = pins.flatMap(p => String(def.pinNumbers(c)[p.id]).split(","));
    assert.deepEqual(used.slice().sort(), f.pads.map(q => String(q.num)).sort(), `${model}: pads ${name}`);
  }
});

test("TPS2595: 34 mΩ on, the current limit 2000 / RILM + 0.04 A, ILM 276 µA/A", () => {
  let r = dc(...efc("TPS259571", ["vdc", { v: 5 }], 1780, 10));
  near(5 - r.v("OUT"), 0.5 * 0.034, 0.003, "drop at 0.5 A");
  near(r.v("F"), 3.3, 0.01, "FLT high");
  near(r.v("ILM"), 276e-6 * (r.v("OUT") / 10) * 1780, 0.003, "ILM voltage");
  for (const rilm of [4420, 1780]) {
    const ilim = 2000 / rilm + 0.04, rl = 1 / ilim;
    r = dc(...efc("TPS259571", ["vdc", { v: rilm > 2000 ? 5 : 3 }], rilm, rl));
    near(r.v("OUT") / rl, ilim, 0.03 * ilim, `limit with RILM ${rilm}`);
  }
});

test("TPS2595: the output clamp, enable and undervoltage", () => {
  near(dc(...efc("TPS259531", ["vdc", { v: 8 }], 1780, 100)).v("OUT"), 5.45, 0.06, "TPS259531 clamps 8 V");
  near(dc(...efc("TPS259521", ["vdc", { v: 5 }], 1780, 100)).v("OUT"), 3.6, 0.06, "TPS259521 clamps 5 V");
  near(dc(...efc("TPS259571", ["vdc", { v: 2.3 }], 1780, 100)).v("OUT"), 0, 0.01, "off under 2.43 V");
  near(dc(...efc("TPS259571", ["vdc", { v: 2.7 }], 1780, 100)).v("OUT"), 2.7, 0.01, "on at 2.7 V");
  const [p, n] = efc("TPS259531", ["vdc", { v: 5 }], 1780, 100);
  n.IN = ["V.+", "U.IN"]; p.VE = ["vdc", { v: 1.0 }]; n.E = ["VE.+", "U.EN"]; n["0"].push("VE.-");
  near(dc(p, n).v("OUT"), 0, 0.01, "EN at 1.0 V off");
  p.VE = ["vdc", { v: 1.3 }];
  near(dc(p, n).v("OUT"), 5, 0.01, "EN at 1.3 V on");
});

test("TPS2595: the soft start, 21.9 V/ms with dVdt open and 11.6 V/ms with 3300 pF (5 V)", () => {
  for (const [cdv, slope] of [[0, 21.9e3], [3300e-12, 11.6e3]]) {
    const r = tran(...efc("TPS259531", step(5, 0.1e-3, 1e-6), 1780, 100, { cout: 10e-6, cdv }), 1.2e-3, { dt: 2e-6 });
    const at = lv => { const o = r.v("OUT"); for (let k = 1; k < o.length; k++) if (o[k] >= lv) return r.t[k]; return NaN; };
    near(4 / (at(4.5) - at(0.5)), slope, 0.08 * slope, `slope with ${cdv} F (V/s)`);
  }
});

test("TPS2595: a short trips it hot, FLT low; the x1 retries every ~93 ms, the x0 stays off", () => {
  for (const [model, auto] of [["TPS259541", true], ["TPS259540", false]]) {
    const r = tran(...efc(model, step(12, 1e-3, 1e-5), 487, 0.05), 0.35, { dt: 50e-6 });
    const o = r.v("OUT"), f = r.v("F"), on = Array.from(o, v => v / 0.05 > 1);
    const ups = []; for (let k = 1; k < on.length; k++) if (on[k] && !on[k - 1]) ups.push(r.t[k]);
    const starts = ups.length;
    const firstOff = r.t.findIndex((t, k) => t > 1.2e-3 && f[k] < 0.5);
    assert.ok(firstOff > 0 && r.t[firstOff] < 0.02, `${model} shuts down within 20 ms (at ${r.t[firstOff]})`);
    const peak = Math.max(...o.slice(0, firstOff)) / 0.05;
    near(peak, 2000 / 487 + 0.04, 0.5, `${model} limits the short (A)`);
    if (auto) {
      assert.ok(starts >= 3 && starts <= 5, `${model} retries (${starts} starts in 350 ms)`);
      for (let k = 2; k < ups.length; k++) near(ups[k] - ups[k - 1], 0.093 + 2.5e-3, 0.01, `${model} retry interval (s)`);
    }
    else assert.equal(starts, 1, `${model} stays off`);
  }
});

// the uPC1237 in its application circuit: 15 kΩ from 45 V to pin 8, 56 kΩ / 33 µF delay, a 650 Ω relay with 560 Ω from 24 V
function spk(src, ofs, o = {}) {
  const parts = { V: src, RV: R(15e3), U: ["protic", { model: "UPC1237" }], RD: R(56e3), CD: ["capacitor", { c: 33e-6 }], VR: ["vdc", { v: 24 }], RS: R(560), RC: R(650), VO: ofs, RO: R(56e3) };
  const nets = { "0": ["V.-", "U.GND", "CD.2", "VR.-", "VO.-"], S: ["V.+", "RV.1"], V8: ["RV.2", "U.VCC", "RD.1"], D: ["RD.2", "CD.1", "U.DLY"], VRL: ["VR.+", "RS.1"], X: ["RS.2", "RC.1"], RLY: ["RC.2", "U.RLY"], A: ["VO.+", "RO.1"], O: ["RO.2", "U.OFS"] };
  if (o.latch) { parts.CL = ["capacitor", { c: 22e-9 }]; nets.LT = ["U.LT", "CL.1"]; nets["0"].push("CL.2"); } else nets["0"].push("U.LT");
  return [parts, nets];
}

test("uPC1237: 3.4 V on pin 8, the relay on without offset and off with DC on the output", () => {
  let r = dc(...spk(["vdc", { v: 45 }], ["vdc", { v: 0 }]));
  near(r.v("V8"), 3.4, 0.05, "pin 8");
  assert.ok((24 - r.v("RLY")) / 1210 > 0.017, `relay on (pin 6 at ${r.v("RLY")})`);
  for (const v of [2, -1]) {
    r = dc(...spk(["vdc", { v: 45 }], ["vdc", { v }]));
    assert.ok(r.v("RLY") > 23.5, `relay off at ${v} V offset (pin 6 at ${r.v("RLY")})`);
  }
  r = dc(...spk(["vdc", { v: 45 }], ["vdc", { v: 0.5 }]));
  assert.ok(r.v("RLY") < 2, "0.5 V offset passes (0.47 V on pin 2)");
});

test("uPC1237: the power-on delay, then a DC fault drops the relay; auto-reset comes back, the latch does not", () => {
  const ofsPulse = ["siggen", { wave: "pulse", vlo: 0, vhi: 3, td: 2.5, tr: 1e-4, tf: 1e-4, pw: 0.05, per: 100, rs: 0.001 }];
  for (const latch of [false, true]) {
    const r = tran(...spk(step(45, 0.01, 1e-3), ofsPulse, { latch }), 5, { dt: 2e-3 });
    const rl = r.v("RLY"), on = Array.from(rl, v => v < 5), tOn = r.t[on.findIndex(x => x)];
    near(tOn, 0.01 + 56e3 * 33e-6 * Math.log(3.4 / 1.4), 0.15, "power-on delay (s)");
    const k = r.t.findIndex(t => t > 2.52);
    assert.ok(!on[k], "off during the offset");
    assert.equal(on[on.length - 1], !latch, latch ? "latched off" : "back on after the delay");
  }
});

test("uPC1237: the overload input (0.67 V) and the AC-off input (0.74 V) drop the relay", () => {
  const run = (pin, v) => { const [p, n] = spk(["vdc", { v: 45 }], ["vdc", { v: 0 }]); p.VX = ["vdc", { v }]; n.XX = ["VX.+", "U." + pin]; n["0"].push("VX.-"); return dc(p, n).v("RLY"); };
  assert.ok(run("OL", 0.6) < 2, "0.6 V on pin 1: on");
  assert.ok(run("OL", 0.75) > 23.5, "0.75 V on pin 1: off");
  assert.ok(run("AC", 1.0) < 2, "1 V on pin 4: on");
  assert.ok(run("AC", 0.6) > 23.5, "0.6 V on pin 4: off");
});
