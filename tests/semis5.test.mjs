/**
 * The semiconductors of 3.278.0, each in a small circuit against its datasheet: high-voltage and
 * low-noise BJTs, 600–1000 V MOSFETs and the IXCP10M45S current regulator, the HFA08TB60 and
 * BYV26E, P6KE / 1.5KE TVS diodes, current-regulator diodes (J505, E-102), the LM334, the
 * TL783 / LR8 / LM1084 / LT1085 / LT3080 / LT3045 regulators, the PC817 and H11F1 couplers; their
 * board footprints put every pin on a pad (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

const near = (actual, expected, relTol, msg) =>
  assert.ok(Math.abs(actual - expected) <= relTol * Math.abs(expected), `${msg}: got ${actual}, expected ${expected} ±${relTol * 100}%`);
function circuit(parts) {
  let n = 0;
  parts.forEach(p => Object.values(p.pins).forEach(v => { n = Math.max(n, v); }));
  const els = [];
  parts.forEach((p, i) => {
    const c = { id: p.id || "p" + i, type: p.type, label: p.label || "", params: Object.assign({}, L.LIB[p.type].defaults, p.params) };
    L.LIB[p.type].build(c, pin => (p.pins[pin] !== undefined ? p.pins[pin] : ++n), () => ++n, els);
  });
  return { nodeCount: n + 1, elements: els };
}
const R = (r, a, b) => ({ type: "resistor", params: { r }, pins: { 1: a, 2: b } });
const V = (v, a) => ({ type: "vdc", params: { v }, pins: { "+": a, "-": 0 } });
const run = (parts, msg, opts) => { const r = E.simulate(circuit(parts), Object.assign({ budgetMs: 20000 }, opts)); assert.ok(r.ok, `${msg}: ${r.error}`); return r; };

test("new BJTs: hFE at the datasheet's test current sits in its grade's range", () => {
  // [model, hFE min, max] at IC 10 mA (2SC2240/2SA970, BC550C/BC560C at 2 mA)
  for (const [model, lo, hi, ic] of [["2N5551", 80, 250, 10e-3], ["2N5401", 60, 240, 10e-3], ["KSC3503", 60, 120, 10e-3], ["KSA1381", 100, 200, 10e-3],
    ["BC550C", 420, 800, 2e-3], ["BC560C", 420, 800, 2e-3], ["2SC2240", 200, 400, 2e-3], ["2SA970", 200, 400, 2e-3], ["DMMT5401", 60, 240, 10e-3]]) {
    const m = L.BJTS[model], p = m.pol, rc = 5 / ic;
    // collector at about VCE 5–10 V; the base fed from a current source set for IC through a big resistor
    const ib = ic / Math.sqrt(lo * hi);
    const r = run([V(10 * p, 1), R(rc / 2, 1, 2), { type: p > 0 ? "npn" : "pnp", params: { model }, pins: { C: 2, B: 3, E: 0 } },
      { type: "isrc", params: { i: ib * p }, pins: { "+": 3, "-": 0 } }], model);
    const icm = Math.abs(r.dc.nodes[1] - r.dc.nodes[2]) / (rc / 2), h = icm / ib;
    assert.ok(h >= lo * 0.9 && h <= hi * 1.1, `${model} hFE ${h.toFixed(0)} (range ${lo}–${hi})`);
  }
});

test("new MOSFETs: 2SK3767 |Yfs| 1.6 S at 1 A; IXTP01N100D ID(on) ≥ 250 mA; IXCP10M45S 7–15 mA with 300 Ω", () => {
  const nm = (model, pins) => ({ type: "nmos", params: { model }, pins });
  // 2SK3767 with 10 V on the drain: the gate voltage for 1 A, and the slope there
  const id = vg => { const r = run([V(20, 1), R(1, 1, 2), nm("2SK3767", { D: 2, G: 3, S: 0 }), V(vg, 3)], "2SK3767"); return r.dc.nodes[1] - r.dc.nodes[2]; };
  let lo = 3.7, hi = 8; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (id(m) < 1) lo = m; else hi = m; }
  const g = (id(lo + 0.02) - id(lo - 0.02)) / 0.04;
  near(g, 1.6, 0.15, "2SK3767 |Yfs| at 1 A");
  assert.ok(lo > 4 && lo < 6, `2SK3767 conducts 1 A at ${lo.toFixed(2)} V (datasheet curve: about 5 V)`);
  // IXTP01N100D at VGS 0, VDS 50 V
  let r = run([V(50, 1), R(1, 1, 2), nm("IXTP01N100D", { D: 2, G: 0, S: 0 })], "IXTP01N100D");
  assert.ok(r.dc.nodes[1] - r.dc.nodes[2] >= 0.25, "IXTP01N100D ID(on)");
  // IXCP10M45S as the datasheet's Fig. 1: RK 300 Ω in the K lead, G to the bottom of RK, 10 V across
  r = run([V(10, 1), nm("IXCP10M45S", { D: 1, G: 0, S: 2 }), R(300, 2, 0)], "IXCP10M45S");
  const i = r.dc.nodes[2] / 300;
  assert.ok(i > 7e-3 && i < 15e-3, `IXCP10M45S plateau ${i * 1e3} mA`);
  // IRFBG30 conducts in its VGS(th) 2–4 V window (1 mA at VDS 25 V)
  r = run([V(25, 1), R(10, 1, 2), nm("IRFBG30", { D: 2, G: 3, S: 0 }), V(4, 3)], "IRFBG30");
  assert.ok((r.dc.nodes[1] - r.dc.nodes[2]) / 10 > 1e-3, "IRFBG30 on at 4 V");
  r = run([V(25, 1), R(10, 1, 2), nm("IRFBG30", { D: 2, G: 3, S: 0 }), V(2, 3)], "IRFBG30");
  assert.ok((r.dc.nodes[1] - r.dc.nodes[2]) / 10 < 1e-3, "IRFBG30 off at 2 V");
});

test("HFA08TB60 drops about 1.4 V at 8 A, BYV26E under 2.5 V at 1 A", () => {
  for (const [model, i, vmax, vmin] of [["HFA08TB60", 8, 1.7, 1.2], ["BYV26E", 1, 2.5, 1.0]]) {
    const r = run([{ type: "isrc", params: { i }, pins: { "+": 1, "-": 0 } }, { type: "diode", params: { model }, pins: { A: 1, K: 0 } }], model);
    assert.ok(r.dc.nodes[1] > vmin && r.dc.nodes[1] < vmax, `${model} VF ${r.dc.nodes[1]}`);
  }
});

test("TVS diodes: below VWM they leak almost nothing, at IPP they clamp at VC", () => {
  for (const [model, z] of Object.entries(L.ZENERS).filter(([, z]) => z.tvs)) {
    const at = i => run([{ type: "isrc", params: { i }, pins: { "+": 1, "-": 0 } }, { type: "zener", params: { model }, pins: { A: 0, K: 1 } }], model).dc.nodes[1];
    near(at(z.izt), z.bv, 0.03, `${model} VBR at IT`);
    near(at(z.ipp), z.vc, 0.05, `${model} VC at IPP`);
    const r = run([V(z.vwm, 1), R(1e3, 1, 2), { type: "zener", params: { model }, pins: { A: 0, K: 2 } }], model);
    assert.ok((r.dc.nodes[1] - r.dc.nodes[2]) / 1e3 < 1e-5, `${model} leaks at VWM`);
  }
});

test("current-regulator diodes: the rated current at the test voltage, 80 % at the knee, a diode reversed", () => {
  for (const [model, m] of Object.entries(L.CRDS)) {
    const at = v => { const r = run([V(v, 1), R(10, 1, 2), { type: "crd", params: { model }, pins: { A: 2, K: 0 } }], model); return (r.dc.nodes[1] - r.dc.nodes[2]) / 10; };
    near(at(m.vt + 0.01), m.i, 0.02, `${model} current at ${m.vt} V`);
    near(at(m.vk + 0.008), 0.8 * m.i, 0.05, `${model} at the knee`);
    near(at(m.pov) / at(m.vt), 1 + (m.pov - m.vt) / (m.zd * m.i), 0.02, `${model} dynamic impedance`);
    const rev = run([V(-5, 1), R(4.2e3, 1, 2), { type: "crd", params: { model }, pins: { A: 2, K: 0 } }], model).dc.nodes[2];
    assert.ok(rev < -0.4 && rev > -0.9, `${model} reversed: ${rev} V`);
  }
});

test("LM334: I = 67.7 mV / Rset, held from 1.5 V to 40 V, +0.336 %/°C", () => {
  for (const rset of [68, 680, 6.8e3]) {
    for (const v of [2, 12, 40]) {
      const r = run([V(v, 1), R(10, 1, 2), { type: "ccsic", params: {}, pins: { P: 2, R: 3, M: 4 } }, R(rset, 3, 4), R(1, 4, 0)], "LM334");
      near((r.dc.nodes[1] - r.dc.nodes[2]) / 10, 0.0677 / rset, 0.01, `LM334 ${rset} Ω at ${v} V`);
    }
  }
  const r = run([V(12, 1), R(10, 1, 2), { type: "ccsic", params: { temp: 75 }, pins: { P: 2, R: 3, M: 0 } }, R(68, 3, 0)], "LM334 hot");
  near((r.dc.nodes[1] - r.dc.nodes[2]) / 10, 0.0677 * 1.168 / 68, 0.01, "LM334 at 75 °C");
});

test("regulators: Vout = Vref·(1 + R2/R1) + Iadj·R2, SET-pin LDOs Vout = Iset·Rset; dropout where the datasheet has it", () => {
  for (const [model, r1, r2, vin, iload] of [["TL783", 120, 9.4e3, 125, 0.05], ["LR8", 1.2e3, 300e3, 400, 2e-3], ["LM1084", 120, 360, 8, 4], ["LT1085", 120, 360, 8, 2.5]]) {
    const m = L.REGS[model], vo = m.vref * (1 + r2 / r1) + m.iadj * r2;
    const r = run([V(vin, 1), { type: "reg", params: { model }, pins: { I: 1, O: 2, A: 3 } }, R(r1, 2, 3), R(r2, 3, 0), R(vo / iload, 2, 0)], model);
    near(r.dc.nodes[2], vo, 0.02, `${model} output`);
  }
  for (const [model, rset, vin, iload] of [["LT3080", 330e3, 5, 0.8], ["LT3045", 33.2e3, 5, 0.3]]) {
    const m = L.REGS[model], vo = m.iadj * rset;
    const r = run([V(vin, 1), { type: "reg", params: { model }, pins: { I: 1, O: 2, A: 3 } }, R(rset, 3, 0), R(vo / iload, 2, 0)], model);
    near(r.dc.nodes[2], vo, 0.01, `${model} output`);
  }
  // LM1084 at 5 A: about 1.3 V dropout (in 5 V, out set for 5 V sags to about 3.7 V); TL783 at 700 mA needs about 12 V
  let r = run([V(5, 1), { type: "reg", params: { model: "LM1084" }, pins: { I: 1, O: 2, A: 3 } }, R(120, 2, 3), R(360, 3, 0), R(0.74, 2, 0)], "LM1084 dropout");
  const d = 5 - r.dc.nodes[2]; assert.ok(d > 1.1 && d < 1.5, `LM1084 dropout ${d} V at ${r.dc.nodes[2] / 0.74} A`);
  // TL783 drawing 500 mA from 30 V, set for 26.9 V: its MOS pass device needs about 10 V (Fig. 10)
  r = run([V(30, 1), { type: "reg", params: { model: "TL783" }, pins: { I: 1, O: 2, A: 3 } }, R(120, 2, 3), R(2.4e3, 3, 0), { type: "isrc", params: { i: 0.5 }, pins: { "+": 0, "-": 2 } }], "TL783 dropout");
  assert.ok(30 - r.dc.nodes[2] > 9.3 && 30 - r.dc.nodes[2] < 11, `TL783 dropout ${30 - r.dc.nodes[2]} V at 500 mA`);
});

test("PC817: IC = CTR·IF until it saturates; a 1 kHz square wave comes through with microseconds of edges", () => {
  for (const [model, m] of Object.entries(L.OPTOS)) {
    const ctr = L.optoCtr(m);
    // 5 mA in the LED, 5 V on the collector through 10 Ω
    let r = run([V(5, 1), R(10, 1, 2), { type: "optocoupler", params: { model }, pins: { A: 3, K: 0, C: 2, E: 0 } }, { type: "isrc", params: { i: 5e-3 }, pins: { "+": 3, "-": 0 } }], model);
    near((r.dc.nodes[1] - r.dc.nodes[2]) / 10, ctr * 5e-3, 0.08, `${model} CTR`);
    assert.ok(r.dc.nodes[3] > 1.05 && r.dc.nodes[3] < 1.25, `${model} LED ${r.dc.nodes[3]} V`);
    // saturated: 10 mA in, 1 mA load
    r = run([V(5, 1), R(5e3, 1, 2), { type: "optocoupler", params: { model }, pins: { A: 3, K: 0, C: 2, E: 0 } }, { type: "isrc", params: { i: 10e-3 }, pins: { "+": 3, "-": 0 } }], model);
    assert.ok(r.dc.nodes[2] < 0.25, `${model} VCE(sat) ${r.dc.nodes[2]}`);
  }
  // the datasheet's switching test: VCE 2 V, IC 2 mA, RL 100 Ω: rise 4 µs, fall 3 µs (typical)
  const ckt = circuit([{ type: "siggen", params: { wave: "pulse", vlo: 0, vhi: 5, td: 20e-6, tr: 1e-8, tf: 1e-8, pw: 100e-6, per: 0, rs: 0.01 }, pins: { "+": 1, "-": 0 } }, R(3000, 1, 2),
    { type: "optocoupler", params: { model: "PC817B" }, pins: { A: 2, K: 0, C: 3, E: 0 } }, V(2.2, 4), R(100, 4, 3)]);
  const r = E.transient(ckt, { tStop: 200e-6, maxStep: 2e-7 });
  assert.ok(r.ok, r.error);
  const v = r.nodes[3], t = r.t, lo = Math.min(...v), at = (lv, from, up) => { for (let i = 1; i < t.length; i++) if (t[i] > from && (up ? v[i - 1] < lv && v[i] >= lv : v[i - 1] > lv && v[i] <= lv)) return t[i]; };
  near((2.2 - lo) / 100, 2e-3, 0.05, "PC817B IC in the test");
  const a10 = lo + 0.1 * (2.2 - lo), a90 = lo + 0.9 * (2.2 - lo);
  near(at(a10, 20e-6, false) - at(a90, 20e-6, false), 4e-6, 0.2, "PC817 rise time (IC 10 → 90 %)");
  near(at(a90, 120e-6, true) - at(a10, 120e-6, true), 3e-6, 0.2, "PC817 fall time");
});

test("PC817 driven into saturation stays on for tens of microseconds after its LED goes dark (the storage time)", () => {
  // a serial line's usual circuit: the LED from a 5 V pulse through 470 Ω (8 mA), the collector on 4.7 kΩ to 5 V (1 mA)
  const off = rl => {
    const ckt = circuit([{ type: "siggen", params: { wave: "pulse", vlo: 0, vhi: 5, td: 50e-6, tr: 1e-8, tf: 1e-8, pw: 1500e-6, per: 0, rs: 0.01 }, pins: { "+": 1, "-": 0 } }, R(470, 1, 2),
      { type: "optocoupler", params: { model: "PC817B" }, pins: { A: 2, K: 0, C: 3, E: 0 } }, V(5, 4), R(rl, 4, 3)]);
    const r = E.transient(ckt, { tStop: 2500e-6, maxStep: 5e-7 }); assert.ok(r.ok, r.error);
    const v = r.nodes[3], t = r.t, lo = Math.min(...v); assert.ok(lo < 0.2, `saturated: ${lo} V`);
    for (let i = 1; i < t.length; i++) if (t[i] > 1550e-6 && v[i] >= 2.5) return t[i] - 1550e-6;
    return Infinity;
  };
  const t47 = off(4700), t1k = off(1000);
  assert.ok(t47 > 35e-6 && t47 < 70e-6, `4.7 kΩ: the collector is back at half the supply after ${t47 * 1e6} µs`);
  assert.ok(t1k > 12e-6 && t1k < 35e-6 && t1k < t47, `1 kΩ (less deep in saturation): ${t1k * 1e6} µs`);
});

test("H11F1 photo-FET: ≤ 200 Ω at 16 mA, dark above 100 MΩ", () => {
  const at = i => { const r = run([V(0.1, 1), R(100, 1, 2), { type: "vactrol", params: { model: "H11F1" }, pins: { A: 3, K: 0, 1: 2, 2: 0 } }, { type: "isrc", params: { i }, pins: { "+": 3, "-": 0 } }], "H11F1"); return r.dc.nodes[2] / ((r.dc.nodes[1] - r.dc.nodes[2]) / 100); };
  assert.ok(at(16e-3) <= 200, `H11F1 ${at(16e-3)} Ω at 16 mA`);
  assert.ok(at(1e-9) > 1e8, "H11F1 dark");
});

test("footprints: every new part's pins land on pads of each footprint offered", () => {
  const cases = [["npn", "KSC3503"], ["pnp", "KSA1381"], ["npn", "2N5551"], ["pnp", "2N5401"], ["npn", "2SC2240"], ["pnp", "2SA970"], ["npn", "BC550C"], ["pnp", "BC560C"], ["npn", "THAT340 NPN"], ["pnp", "DMMT5401"],
    ["nmos", "2SK3767"], ["nmos", "IRFBG30"], ["nmos", "IXTP01N100D"], ["nmos", "IXCP10M45S"], ["diode", "HFA08TB60"], ["diode", "BYV26E"], ["zener", "1.5KE200A"],
    ["crd", "J505"], ["crd", "E-102"], ["ccsic", "LM334"], ["optocoupler", "PC817B"], ["vactrol", "H11F1"],
    ["reg", "TL783"], ["reg", "LR8"], ["reg", "LM1084"], ["reg", "LT1085"], ["reg", "LT3080"], ["reg", "LT3045"]];
  for (const [type, model] of cases) {
    const params = Object.assign({}, L.LIB[type].defaults, { model }), pins = L.LIB[type].pins({ params });
    const g = B.physicalParts({ parts: [{ id: "x", type, label: "X1", params, pins: pins.map((p, i) => ({ id: p.id, net: i + 1 })) }] })[0];
    assert.ok(g.options.length, `${model}: no footprint`);
    for (const name of g.options) {
      const map = B.padMap(g, B.footprint(name, ["a", "b", "c", "d"])), on = new Set([...map.values()].flat().map(q => q.pin));
      pins.forEach(p => assert.ok(on.has(p.id), `${model} ${name}: pin ${p.id} has no pad`));
    }
  }
  // the makers' pin 1: a PC817's anode, a J505's cathode band, an LM334's V+, a KSC3503's emitter, a TL783's ADJ
  const pad1 = (type, model) => { const params = Object.assign({}, L.LIB[type].defaults, { model }), pins = L.LIB[type].pins({ params });
    const g = B.physicalParts({ parts: [{ id: "x", type, label: "X1", params, pins: pins.map((p, i) => ({ id: p.id, net: i + 1 })) }] })[0];
    return B.padMap(g, B.footprint(g.defaultFp)).get("1")[0].pin; };
  assert.equal(pad1("optocoupler", "PC817B"), "A");
  assert.equal(pad1("crd", "J505"), "K");
  assert.equal(pad1("ccsic", "LM334"), "P");
  assert.equal(pad1("npn", "KSC3503"), "E");
  assert.equal(pad1("reg", "TL783"), "A");
  assert.equal(pad1("nmos", "IXCP10M45S"), "G");
});
