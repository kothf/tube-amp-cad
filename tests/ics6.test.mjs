/**
 * The integrated circuits of 3.279.0 and 3.280.0, each in a small circuit against its datasheet: the
 * ICL7660 and LM2662 charge-pump inverters (output resistance, the supply carrying the load), the
 * new op-amps' output swing, the LM13700 OTA, THAT 2180 VCA, THAT1240-series receivers and THAT1646
 * driver, the LM3915 / LM3916 bar graphs; their board footprints put every pin on a pad (node --test).
 * The chip amplifiers (LM1875, TDA7293, TPA6120A2) are in indicators.test.mjs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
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
const supplyI = (r, id, node) => { const c = r.dc.currents; let s = 0; for (let k = 0; k < c.length; k += 3) if (String(c[k]) === id && c[k + 1] === node) s += c[k + 2]; return s; };

test("charge pumps: −V+ with no load, the datasheet's output resistance at 20 mA / 200 mA, the load's current drawn from V+", () => {
  for (const [model, il] of [["ICL7660", 20e-3], ["LM2662", 0.2]]) {
    const m = L.CHARGE_PUMPS[model];
    const pump = rl => run([{ id: "V1", ...V(5, 1) }, { id: "U", type: "chargepump", params: { model }, pins: { "V+": 1, GND: 0, OUT: 2, CP: 3, CM: 4 } },
      { type: "capacitor", params: { c: m.cap }, pins: { 1: 3, 2: 4 } }, { type: "electrolytic", params: { c: m.cap }, pins: { "+": 0, "-": 2 } }, R(rl, 0, 2)], model);
    near(pump(1e6).dc.nodes[2], -5, 0.002, `${model}: no load`);
    const rl = (5 - m.rout * il) / il, r = pump(rl), v = r.dc.nodes[2];
    near((5 + v) / (-v / rl), m.rout, 0.01, `${model}: output resistance`);
    near(-supplyI(r, "V1", 1), -v / rl + 5 / (5 / m.iq), 0.01, `${model}: supply current = load + own`);
  }
});

test("new op-amps: a follower's swing into 2 kΩ from ±15 V, as the datasheets (their gain, bandwidth and slew rate: opamp.test.mjs)", () => {
  for (const model of ["NE5534", "LM833", "RC4558", "OPA1612", "OPA1656"]) {
    const m = L.OPAMPS[model];
    const amp = (wave, amp, freq, rf, rg) => run([V(15, 1), V(-15, 2), { type: "siggen", params: { wave, amp, freq, rs: 1 }, pins: { "+": 3, "-": 0 } },
      { id: "U", label: m.units > 1 ? "DA1.1" : "DA1", type: "opamp", params: { model }, pins: { "+": 3, "-": 5, OUT: 4, "V+": 1, "V-": 2 } }, R(rf, 4, 5), R(rg, 5, 0), R(2e3, 4, 0)], model);
    // driven past the rails at 100 Hz: the output stops near the datasheet's swing
    const w = amp("sine", 16, 100, 1, 1e9).tran.nodes[4], hi = Math.max(...w), lo = Math.min(...w);
    assert.ok(hi > 15 - m.dhi - 0.6 && hi < 15 - m.dhi + 0.1, `${model}: swings to ${hi} V (V+ less ${m.dhi})`);
    assert.ok(lo < -15 + m.dlo + 0.6 && lo > -15 + m.dlo - 0.1, `${model}: swings to ${lo} V (V− plus ${m.dlo})`);
  }
});

test("footprints: the charge pumps' DIP-8 pins as the datasheets (V+ 8, OUT 5, GND 3, CAP+ 2, CAP− 4)", () => {
  const p = Object.assign({}, L.LIB.chargepump.defaults), pins = L.LIB.chargepump.pins({ params: p });
  const g = B.physicalParts({ parts: [{ id: "x", type: "chargepump", label: "DA1", params: p, pins: pins.map((q, i) => ({ id: q.id, net: i + 1 })) }] })[0];
  assert.equal(g.options[0], "DIP-8");
  const map = B.padMap(g, B.footprint("DIP-8"));
  assert.deepEqual(["8", "5", "3", "2", "4"].map(k => map.get(k)[0].pin), ["V+", "OUT", "GND", "CP", "CM"]);
});

const sine = (amp, a) => ({ type: "siggen", params: { amp, freq: 1000, rs: 0.01 }, pins: { "+": a, "-": 0 } });
const pk = w => (Math.max(...w) - Math.min(...w)) / 2;

test("LM13700: gm = 19.2 × IABC, the IABC pin 1.2 V over V−, the Darlington buffer 1.2–1.4 V down", () => {
  // IABC 1 mA from +15 V through 28.8 kΩ; 5 mV in, 1 kΩ load: 96.7 mV out
  const r = run([V(15, 1), V(-15, 2), R(28.8e3, 1, 3), { id: "U", type: "ota", pins: { "+": 4, "-": 0, OUT: 5, IABC: 3, DB: 6, BIN: 5, BOUT: 8, "V+": 1, "V-": 2 } }, V(0.005, 4), R(1e3, 5, 0), R(5e3, 8, 2)], "LM13700");
  const iabc = (15 - r.dc.nodes[3]) / 28.8e3;
  near(r.dc.nodes[5], 0.005 * iabc / (2 * 0.025852) * 1e3, 0.02, "output into 1 kΩ");
  assert.ok(r.dc.nodes[3] + 15 > 1.0 && r.dc.nodes[3] + 15 < 1.4, `IABC pin ${r.dc.nodes[3] + 15} V over V−`);
  const drop = r.dc.nodes[5] - r.dc.nodes[8];
  assert.ok(drop > 1.0 && drop < 1.5, `buffer drop ${drop} V`);
  // driven hard: the output current saturates at IABC
  const s = run([V(15, 1), V(-15, 2), R(28.8e3, 1, 3), { id: "U", type: "ota", pins: { "+": 4, "-": 0, OUT: 5, IABC: 3, "V+": 1, "V-": 2 } }, V(0.5, 4), R(1e3, 5, 0)], "LM13700 saturated");
  near(s.dc.nodes[5] / 1e3, iabc, 0.02, "peak output current = IABC");
});

test("THAT1240 / 1243 / 1246: 0, −3, −6 dB balanced in; THAT1646: +6 dB out, 5.3 dB into 600 Ω, floating", () => {
  for (const [model, db] of [["THAT1240", 0], ["THAT1243", -3], ["THAT1246", -6]]) {
    const r = run([V(15, 1), V(-15, 2), sine(1, 3), { id: "U", type: "diffrx", params: { model }, pins: { "IN+": 3, "IN-": 0, OUT: 4, SNS: 4, REF: 0, "V+": 1, "V-": 2 } }, R(10e3, 4, 0)], model);
    const g = 20 * Math.log10(pk(r.tran.nodes[4])); assert.ok(Math.abs(g - db) < 0.05, `${model} gain ${g} dB, expected ${db}`);
    // common mode rejected: both inputs together give nothing
    const c = run([V(15, 1), V(-15, 2), sine(1, 3), { id: "U", type: "diffrx", params: { model }, pins: { "IN+": 3, "IN-": 3, OUT: 4, SNS: 4, REF: 0, "V+": 1, "V-": 2 } }, R(10e3, 4, 0)], model);
    assert.ok(pk(c.tran.nodes[4]) < 1e-3, `${model} common mode ${pk(c.tran.nodes[4])}`);
  }
  const drv = (load) => run([V(15, 1), V(-15, 2), sine(1, 3), { id: "U", type: "balout", pins: { IN: 3, GND: 0, "OUT+": 4, "OUT-": 5, "SNS+": 4, "SNS-": 5, "V+": 1, "V-": 2 } }, ...load], "THAT1646");
  const d = r => pk(r.tran.nodes[4].map((x, i) => x - r.tran.nodes[5][i]));
  near(20 * Math.log10(d(drv([R(1e5, 4, 0), R(1e5, 5, 0)]))), 6.0, 0.02, "balanced, 100 kΩ per output");
  near(20 * Math.log10(d(drv([R(600, 4, 5), R(1e5, 4, 0), R(1e5, 5, 0)]))), 5.3, 0.03, "balanced into 600 Ω");
  const se = drv([R(1e-3, 5, 0), R(1e5, 4, 0)]);
  near(20 * Math.log10(pk(se.tran.nodes[4])), 5.96, 0.03, "Out− grounded: Out+ carries it all");
});

test("THAT 2180: 0 dB at EC 0, −10 dB at EC+ = −61 mV, +6 dB at EC− = −36.6 mV, in phase through the I-V op-amp", () => {
  for (const [ecp, ecm, db] of [[0, 0, 0], [-0.061, 0, -10], [0, -0.0366, 6]]) {
    const r = run([V(15, 1), V(-15, 2), sine(1, 3), R(20e3, 3, 4), { id: "U", type: "vca", pins: { IN: 4, OUT: 5, ECP: 6, ECM: 9, GND: 0, "V+": 1, "V-": 7 } }, R(5.1e3, 7, 2), V(ecp, 6), V(ecm, 9),
      { id: "A", type: "opamp", params: { model: "NE5534" }, pins: { "+": 0, "-": 5, OUT: 8, "V+": 1, "V-": 2 } }, R(20e3, 8, 5), R(10e3, 8, 0)], "2180");
    const w = r.tran.nodes[8], x = r.tran.nodes[3], i = w.indexOf(Math.max(...w));
    assert.ok(Math.abs(20 * Math.log10(pk(w)) - db) < 0.05, `gain ${20 * Math.log10(pk(w))} dB, expected ${db}`);
    assert.ok(x[i] > 0, "in phase");
  }
});

test("LM3915 / LM3916: the LEDs light at their steps under RHI, a bar or a dot, 10 × the reference's load", () => {
  const meter = (model, vs, bar) => {
    const u = { id: "U", type: "bargraph", params: { model }, pins: { SIG: 2, RHI: 3, RLO: 0, REFOUT: 3, REFADJ: 0, "V+": 1, "V-": 0, MODE: bar ? 1 : 30 } };
    const parts = [V(12, 1), V(vs, 2), u, R(1.2e3, 3, 0)];
    for (let k = 1; k <= 10; k++) { parts.push(R(100, 1, 10 + k)); u.pins["L" + k] = 10 + k; }
    const r = run(parts, model);
    return Array.from({ length: 10 }, (_, k) => (12 - r.dc.nodes[11 + k]) / 100);
  };
  for (const model of ["LM3915", "LM3916"]) {
    const m = L.BARGRAPHS[model], top = 1.25, iled = 10 * (1.25 / 1.2e3 + 1.25 / m.rdiv);
    for (let k = 0; k < 10; k++) {
      // half a dB over step k (a comparator steps within about a millivolt): LEDs 1 … k+1 lit as a bar, only k+1 as a dot
      const v = top * Math.pow(10, m.db[k] / 20) * 1.06, b = meter(model, v, true), d = meter(model, v, false);
      b.forEach((i, j) => assert.ok(j <= k ? Math.abs(i - iled) < 0.05 * iled : i < 1e-4, `${model} bar at step ${k + 1}: LED ${j + 1} ${i}`));
      d.forEach((i, j) => assert.ok(j === k ? Math.abs(i - iled) < 0.05 * iled : i < 1e-4, `${model} dot at step ${k + 1}: LED ${j + 1} ${i}`));
    }
  }
});

test("footprints: LM13700 DIP-16 (DA1.2 on pins 9–16), THAT parts DIP-8 / SIP-8, LM3915 DIP-18; all with 3D bodies", () => {
  const D3 = globalThis.Board3D;
  assert.ok(D3, "board-3d.js loaded");
  const phys = (type, params, labels) => B.physicalParts({ parts: labels.map((label, n) => { const p = Object.assign({}, L.LIB[type].defaults, params); return { id: "x" + n, type, label, params: p, pins: L.LIB[type].pins({ params: p, label }).map((q, i) => ({ id: q.id, net: 100 * n + i + 1 })) }; }) })[0];
  for (const [type, params, labels, fp] of [["ota", {}, ["DA1.1", "DA1.2"], "DIP-16"], ["diffrx", {}, ["DA1"], "DIP-8"], ["balout", {}, ["DA1"], "DIP-8"], ["vca", {}, ["DA1"], "SIP-8"], ["bargraph", {}, ["DA1"], "DIP-18"], ["chargepump", {}, ["DA1"], "DIP-8"]]) {
    const g = phys(type, params, labels);
    assert.equal(g.options[0], fp, type);
    for (const name of g.options) {
      const f = B.footprint(name, g.members[0].pins.map(p => p.id));
      assert.ok(f, `${type}: ${name}`);
      const map = B.padMap(g, f), got = new Set([...map.values()].flat().map(x => x.comp + ":" + x.pin));
      g.members.forEach(m => m.pins.forEach(p => assert.ok(got.has(m.id + ":" + p.id), `${type} on ${name}: ${m.label} pin ${p.id}`)));
      if (D3) { const b = D3.partBodies({ ...g, fp: f, place: { x: 50, y: 40, rot: 0, side: "F" } }, 1.6, {}); assert.ok(b.length && b.every(s => s.verts.every(v => v.every(Number.isFinite))), `${type} on ${name}: 3D`); }
    }
  }
  const g = phys("ota", {}, ["DA1.1", "DA1.2"]), map = B.padMap(g, B.footprint("DIP-16"));
  assert.deepEqual(["1", "3", "5", "16", "14", "12", "11", "6"].map(k => map.get(k).map(x => x.pin).join()), ["IABC", "+", "OUT", "IABC", "+", "OUT", "V+,V+", "V-,V-"]);
  const b = B.padMap(phys("bargraph", {}, ["DA1"]), B.footprint("DIP-18"));
  assert.deepEqual(["1", "18", "10", "5", "9"].map(k => b.get(k)[0].pin), ["L1", "L2", "L10", "SIG", "MODE"]);
});
