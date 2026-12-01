/**
 * Catalogue electrolytics (cad-components.js ECAPS, CANCAPS): JJ's TC / TE sheet, the ESR from its
 * tan δ, the ripple current Checks reads off the simulated voltage, and the board's pattern and body
 * (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "cad-components.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

const near = (actual, expected, relTol, msg) => assert.ok(Math.abs(actual - expected) <= relTol * Math.abs(expected), `${msg}: got ${actual}, expected ${expected} ±${relTol * 100}%`);
function circuit(parts) {
  let n = 0;
  parts.forEach(p => Object.values(p.pins).forEach(v => { n = Math.max(n, v); }));
  const els = [];
  parts.forEach((p, i) => {
    const c = { id: p.id || "p" + i, type: p.type, label: "", params: Object.assign({}, L.LIB[p.type].defaults, p.params) };
    L.LIB[p.type].build(c, pin => (p.pins[pin] !== undefined ? p.pins[pin] : ++n), () => ++n, els);
  });
  return { nodeCount: n + 1, elements: els };
}

test("JJ TC / TE electrolytics: the sheet's table, ESR from tan δ", () => {
  assert.equal(Object.keys(L.ECAPS).length, 17);
  assert.equal(Object.keys(L.CANCAPS).length, 5);
  const te = L.ECAPS["JJ TE 050 100µF 500V"];
  assert.deepEqual([te.cs[0], te.v, te.d, te.l, te.tand, te.iac[0], te.mount], [100e-6, 500, 25, 42, 0.18, 0.3, "snapin"]);
  near(te.esr[0], 0.18 / (2 * Math.PI * 100 * 100e-6), 1e-9, "ESR");
  assert.equal(L.ECAPS["JJ TC 309 800µF 385V"].mount, "clamp");
  assert.deepEqual(Object.keys(L.ECAPS).filter(k => k.startsWith("JJ TC 509 250")), ["JJ TC 509 250µF 500V 35x68", "JJ TC 509 250µF 500V 35x88", "JJ TC 509 250µF 500V 35x114"]);
  const can = L.CANCAPS["JJ TC 549 40+20+20+20µF 500V"];
  assert.deepEqual([can.cs.map(c => Math.round(c * 1e6)), can.iac.map(i => Math.round(i * 1000)), can.d, can.l], [[40, 20, 20, 20], [160, 80, 80, 80], 40, 50]);
  for (const m of Object.values(L.ECAPS).concat(Object.values(L.CANCAPS))) assert.ok([385, 500].includes(m.v) && m.tand >= 0.15 && m.tand <= 0.25);
  // picking a model fills the part
  const c = { type: "electrolytic", params: { ...L.LIB.electrolytic.defaults } };
  L.LIB.electrolytic.fields[0].apply(c, "JJ TE 050 100µF 500V");
  assert.deepEqual([c.params.c, c.params.v, c.params.esr, c.params.irip, c.params.temp, c.params.life], [100e-6, "500", 2.86, 0.3, 70, 1000]);
  assert.equal(L.LIB.electrolytic.partNo(c), "JJ TE 050 100µF 500V");
});

test("electrolytics: the ESR in series, and the ripple current read off the voltage across the capacitor", () => {
  // 1 V peak at 100 Hz from 1 mΩ across 100 µF with its 2.86 Ω ESR: |Z| = √(15.9² + 2.86²) Ω
  const r = E.simulate(circuit([{ type: "siggen", params: { amp: 1, freq: 100, rs: 0.001 }, pins: { "+": 1, "-": 0 } },
    { type: "electrolytic", params: { c: 100e-6, esr: 2.86 }, pins: { "+": 1, "-": 0 } }]), { budgetMs: 20000 });
  assert.ok(r.ok, r.error);
  const z = r.tran.nodes[1].map(() => 0), xc = 1 / (2 * Math.PI * 100 * 100e-6);
  // the reading takes the pin voltage as the capacitor's: C·dv/dt of 1 V at 100 Hz
  near(L.capRipple(r.tran.nodes[1], z, 100e-6, r.tran.dt), 1 / Math.SQRT2 / xc, 0.02, "ripple current read");
  assert.ok(circuit([{ type: "electrolytic", params: { c: 1e-6, esr: 1 }, pins: { "+": 1, "-": 0 } }]).elements.some(e => e.kind === "R" && e.r === 1));
  assert.ok(!circuit([{ type: "electrolytic", params: { c: 1e-6 }, pins: { "+": 1, "-": 0 } }]).elements.some(e => e.kind === "R"));
  // a reservoir after a bridge: 50+50 µF can, 100 mA load on section 1, 230 V 50 Hz through a 1:1 isolating source
  const s = E.simulate(circuit([{ type: "mains", params: { vrms: 230, freq: "50", rs: 5 }, pins: { L: 1, N: 2 } },
    { type: "bridge", params: { model: "KBU8K" }, pins: { AC1: 1, AC2: 2, "+": 3, "-": 0 } },
    { type: "capcan", params: { model: "JJ TC 529 50+50µF 500V" }, pins: { "+1": 3, "+2": 3, "-": 0 } },
    { type: "resistor", params: { r: 3200 }, pins: { 1: 3, 2: 0 } }]), { budgetMs: 30000 });
  assert.ok(s.ok, s.error);
  const z0 = s.tran.nodes[3].map(() => 0), ir = L.capRipple(s.tran.nodes[3], z0, 100e-6, s.tran.dt);
  // a capacitor-input supply's reservoir ripple current is a few times its DC load (here 0.1 A): 1.5–4×
  assert.ok(ir > 0.15 && ir < 0.4, `ripple ${ir} A`);
});

test("electrolytics on the board: a snap-in on its pattern with the can's size, a clamp can and a multi-section can wired", () => {
  const part = (type, params, pins) => B.physicalParts({ parts: [{ id: "c", type, label: "C1", params, pins: pins.map(p => ({ id: p, net: "n" + p })) }] })[0];
  const te = part("electrolytic", { c: 100e-6, model: "JJ TE 050 100µF 500V" }, ["+", "-"]);
  assert.equal(te.options[0], "SNAPIN-D25");
  assert.deepEqual(te.body, { d: 25, h: 42 });
  assert.equal(part("electrolytic", { c: 800e-6, model: "JJ TC 309 800µF 385V" }, ["+", "-"]).options[0], "WIRE-2");
  assert.deepEqual(part("capcan", { model: "JJ TC 549 40+20+20+20µF 500V" }, ["-", "+1", "+2", "+3", "+4"]).options, ["WIRE-5"]);
  assert.deepEqual(L.LIB.capcan.pins({ params: { model: "JJ TC 549 40+20+20+20µF 500V" } }).map(p => p.id), ["-", "+1", "+2", "+3", "+4"]);
});

test("X2, Y2 and paper-in-oil capacitors: the makers' tables, the AC rating, the pattern and body on the board", () => {
  const F = L.FILMCAPS, keys = Object.keys(F);
  assert.equal(keys.filter(k => F[k].kind === "x2").length, 9);
  assert.equal(keys.filter(k => F[k].kind === "y2").length, 5);
  assert.equal(keys.filter(k => F[k].kind === "oil").length, 12);
  assert.deepEqual(F["KEMET R46 X2 0.47µF S15"], { kind: "x2", c: 0.47e-6, vac: 310, vdc: 630, w: 10, h: 16, l: 18, pitch: 15, tand: 0.001 });
  assert.equal(F["Vishay VY2 Y2 4.7nF"].d, 12.5);
  assert.deepEqual([F["Jensen PIO 0.1µF 630V"].d, F["Jensen PIO 0.1µF 630V"].l, F["Jensen PIO 0.47µF 1000V"].l], [16, 33, 71]);
  const c = { type: "capacitor", params: { ...L.LIB.capacitor.defaults } };
  L.LIB.capacitor.fields[0].apply(c, "KEMET R46 X2 0.1µF S15");
  assert.deepEqual([c.params.c, c.params.v, c.params.vac], [0.1e-6, "630", 310]);
  assert.match(L.LIB.capacitor.info(c), /class X2/);
  L.LIB.capacitor.fields[0].apply(c, "");
  assert.equal(c.params.vac, "");
  const part = params => B.physicalParts({ parts: [{ id: "c", type: "capacitor", label: "C1", params, pins: [{ id: "1", net: "a" }, { id: "2", net: "b" }] }] })[0];
  const x2 = part({ c: 0.1e-6, model: "KEMET R46 X2 0.1µF S15" });
  assert.equal(x2.options[0], "BOX-15"); assert.deepEqual(x2.body, { l: 18, w: 5, h: 11 });
  assert.equal(part({ c: 2.2e-9, model: "Vishay VY2 Y2 2.2nF" }).options[0], "DISC-7.62");
  assert.equal(part({ c: 0.1e-6, model: "Jensen PIO 0.1µF 630V" }).options[0], "AXIAL-40.64");
  assert.deepEqual(part({ c: 1e-6, model: "Jensen PIO 1µF 630V" }).options, ["WIRE-2"]);
});

test("power resistors: Yageo SQP cement and Vishay Dale RH aluminium-housed bodies set the rating, the pattern and the BOM", () => {
  const R = L.RES_BODIES;
  assert.deepEqual([R.SQP500.w, R.SQP500.vmax, R.SQP500.l, R.SQP500.d], [5, 350, 22, 9.5]);
  assert.deepEqual([R.SQP10A.w, R.SQP10A.l], [10, 48]);
  assert.deepEqual([R["RH-25"].w, R["RH-25"].wAir, R["RH-25"].vmax], [25, 12.5, 550]);
  assert.deepEqual([R["RH-50"].w, R["RH-50"].wAir, R["RH-50"].vmax], [50, 20, 1250]);
  const c = { type: "resistor", params: { ...L.LIB.resistor.defaults } }, f = k => L.LIB.resistor.fields.find(x => x.key === k);
  f("body").apply(c, "RH-25"); assert.equal(c.params.w, "25");
  assert.ok(f("mount").when(c));
  f("mount").apply(c, "air"); assert.equal(c.params.w, "12.5");
  f("body").apply(c, "SQP500"); assert.equal(c.params.w, "5"); assert.ok(!f("mount").when(c));
  for (const b of Object.values(R)) assert.ok(f("w").options.some(([v]) => +v === b.w) && (!b.wAir || f("w").options.some(([v]) => +v === b.wAir)), JSON.stringify(b));
  const part = params => B.physicalParts({ parts: [{ id: "r", type: "resistor", label: "R1", params, pins: [{ id: "1", net: "a" }, { id: "2", net: "b" }] }] })[0];
  const sq = part({ r: 100, w: "5", body: "SQP500" });
  assert.equal(sq.options[0], "AXIAL-30.48"); assert.deepEqual(sq.body, { l: 22, d: 9.5 });
  assert.deepEqual(part({ r: 100, w: "25", body: "RH-25" }).options, ["WIRE-2"]);
});

test("Bourns 3296W trimmer and the 24-step attenuator (Allo's ladder table)", () => {
  const c = { type: "pot", params: { ...L.LIB.pot.defaults, r: 10e3 } };
  L.LIB.pot.fields.find(f => f.key === "body").apply(c, "3296W");
  assert.equal(L.LIB.pot.partNo(c), "3296W-1-103LF");
  c.params.r = 250e3; assert.equal(L.LIB.pot.partNo(c), "3296W-1-254LF");
  c.params.r = 47e3; assert.equal(L.LIB.pot.partNo(c), "");
  c.params.r = 10; assert.equal(L.LIB.pot.partNo(c), "3296W-1-100LF");
  assert.equal(B.physicalParts({ parts: [{ id: "p", type: "pot", label: "RP1", params: { ...c.params }, pins: ["1", "2", "W"].map(id => ({ id, net: "n" + id })) }] })[0].options[0], "TRIM-3296W");
  assert.equal(L.ATTN_STEPS.length, 24);
  // each step's Rx + Ry stays near the 10 kΩ total, so the source sees about the same load
  L.ATTN_STEPS.forEach(([rx, ry]) => assert.ok(Math.abs(rx + ry - 10000) < 260, `${rx} + ${ry}`));
  // the table's own decibels: 20·log(Ry / (Rx + Ry)) into an open load, within 0.6 dB of Allo's measured values
  L.ATTN_STEPS.forEach(([rx, ry], k) => { if (k) assert.ok(Math.abs(20 * Math.log10(ry / (rx + ry)) - L.ATTN_DB[k]) < 0.6, `step ${k + 1}`); });
  // in the simulator: step 15 (−20 dB) of a 1 V source into 1 MΩ
  const els = [], net = { IN: 1, OUT: 2, GND: 0 };
  L.LIB.attn.build({ id: "a", params: { r: 10000, step: 15 } }, p => net[p], () => 9, els);
  els.push({ id: "v", kind: "V", nodes: [1, 0], v: 1 }, { id: "rl", kind: "R", nodes: [2, 0], r: 1e6 });
  const r = E.simulate({ nodeCount: 3, elements: els }, { budgetMs: 5000 });
  assert.ok(r.ok, r.error);
  const v2 = r.dc.nodes ? r.dc.nodes[2] : r.dc.v[2];
  near(20 * Math.log10(v2), -20, 0.02, "step 15");
});
