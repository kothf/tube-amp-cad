/**
 * The integrated circuits of 3.279.0, each in a small circuit against its datasheet: the ICL7660
 * and LM2662 charge-pump inverters (output resistance, the supply carrying the load), the new
 * op-amps' output swing; their board footprints put every pin on a pad (node --test).
 * The chip amplifiers (LM1875, TDA7293, TPA6120A2) are in indicators.test.mjs.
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
