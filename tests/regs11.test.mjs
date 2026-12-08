/**
 * The regulators of the third parts list (batch 11a), each in a small circuit against its datasheet:
 * AMS1117 (fixed and ADJ), LP5907, TPS7A4700, LM2990, LT3042; their footprints put every pin on a pad
 * and pin 1 where the maker has it (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

const near = (actual, expected, tol, msg) => assert.ok(Math.abs(actual - expected) <= tol, `${msg}: got ${actual}, expected ${expected} ±${tol}`);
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
const run = (parts, msg) => { const r = E.simulate(circuit(parts), { budgetMs: 20000 }); assert.ok(r.ok, `${msg}: ${r.error}`); return r; };
const fixed = (model, vin, rl) => run([V(vin, 1), { type: "reg", params: { model }, pins: { I: 1, O: 2, G: 0 } }, R(rl, 2, 0)], model).dc.nodes;

test("fixed regulators hold their output under load, and drop out where the datasheets have it", () => {
  // [model, Vin, Vout, load (A), tolerance (V)]
  for (const [model, vin, vo, i, tol] of [["AMS1117-3.3", 5, 3.3, 0.5, 0.02], ["AMS1117-5.0", 7, 5, 0.8, 0.03], ["LP5907-3.3", 5, 3.3, 0.25, 0.015],
    ["TPS7A4700-5V", 12, 5, 1, 0.02], ["TPS7A4700-12V", 24, 12, 1, 0.06], ["TPS7A4700-15V", 24, 15, 1, 0.075],
    ["LM2990-5", -10, -5, 1, 0.01], ["LM2990-12", -15, -12, 1, 0.01], ["LM2990-15", -20, -15, 1, 0.02]]) {
    const n = fixed(model, vin, Math.abs(vo) / i);
    near(n[2], vo, tol, `${model} at ${i} A`);
  }
  // dropouts: AMS1117 1.1 V at 0.8 A, LP5907 0.12 V at 250 mA, TPS7A4700 0.31 V at 1 A, LM2990 0.6 V at 1 A (0.1 V at 0.1 A)
  for (const [model, vin, rl, lo, hi] of [["AMS1117-3.3", 4.0, 3.3 / 0.8, 0.95, 1.25], ["LP5907-3.3", 3.3, 3.3 / 0.25, 0.08, 0.2], ["TPS7A4700-5V", 5.1, 5, 0.22, 0.4],
    ["LM2990-5", -5.3, 5, 0.45, 0.75], ["LM2990-5", -5.05, 50, 0.05, 0.16]]) {
    const n = fixed(model, vin, rl), d = Math.abs(vin - n[2]);
    assert.ok(d > lo && d < hi, `${model} dropout ${d} V at ${Math.abs(n[2] / rl)} A`);
  }
  // current limits: AMS1117 1.1 A, LP5907 250–500 mA, TPS7A4700 1.26 A, LM2990 1.8 A
  for (const [model, vin, ilim] of [["AMS1117-3.3", 5, 1.1], ["LP5907-3.3", 5, 0.375], ["TPS7A4700-15V", 20, 1.26], ["LM2990-12", -15, 1.8]]) {
    const n = fixed(model, vin, 0.1);
    near(Math.abs(n[2]) / 0.1, ilim, ilim * 0.1, `${model} short circuit`);
  }
  // LP5907: 14 µA drawn without load
  const r = run([V(5, 1), R(1, 1, 3), { type: "reg", params: { model: "LP5907-3.3" }, pins: { I: 3, O: 2, G: 0 } }, R(1e9, 2, 0)], "LP5907 idle");
  near((r.dc.nodes[1] - r.dc.nodes[3]) / 1, 14e-6, 2e-6, "LP5907 ground current");
});

test("AMS1117-ADJ: Vout = 1.25 V·(1 + R2/R1) + 55 µA·R2; LT3042: Vout = 100 µA·Rset, 350 mV dropout at 200 mA", () => {
  const vo = 1.25 * (1 + 390 / 120) + 55e-6 * 390;
  let r = run([V(7, 1), { type: "reg", params: { model: "AMS1117-ADJ" }, pins: { I: 1, O: 2, A: 3 } }, R(120, 2, 3), R(390, 3, 0), R(vo / 0.5, 2, 0)], "AMS1117-ADJ");
  near(r.dc.nodes[2], vo, 0.03, "AMS1117-ADJ output");
  r = run([V(5, 1), { type: "reg", params: { model: "LT3042" }, pins: { I: 1, O: 2, A: 3 } }, R(33.2e3, 3, 0), R(3.32 / 0.2, 2, 0)], "LT3042");
  near(r.dc.nodes[2], 3.32, 0.01, "LT3042 output");
  r = run([V(3.5, 1), { type: "reg", params: { model: "LT3042" }, pins: { I: 1, O: 2, A: 3 } }, R(33.2e3, 3, 0), R(3.32 / 0.2, 2, 0)], "LT3042 dropout");
  const d = 3.5 - r.dc.nodes[2]; assert.ok(d > 0.25 && d < 0.45, `LT3042 dropout ${d} V`);
});

test("footprints: every pin lands on a pad; pin 1 where the maker puts it", () => {
  const models = ["AMS1117-3.3", "AMS1117-5.0", "AMS1117-ADJ", "LP5907-3.3", "TPS7A4700-5V", "TPS7A4700-12V", "TPS7A4700-15V", "LM2990-5", "LM2990-12", "LM2990-15", "LT3042"];
  const group = model => { const params = Object.assign({}, L.LIB.reg.defaults, { model }), pins = L.LIB.reg.pins({ params });
    return [B.physicalParts({ parts: [{ id: "x", type: "reg", label: "U1", params, pins: pins.map((p, i) => ({ id: p.id, net: i + 1 })) }] })[0], pins]; };
  for (const model of models) {
    const [g, pins] = group(model);
    assert.ok(g.options.length, `${model}: no footprint`);
    for (const name of g.options) {
      const map = B.padMap(g, B.footprint(name, ["a", "b", "c", "d"])), on = new Set([...map.values()].flat().map(q => q.pin));
      pins.forEach(p => assert.ok(on.has(p.id), `${model} ${name}: pin ${p.id} has no pad`));
    }
  }
  const pads = model => { const [g] = group(model); return [g.defaultFp, B.padMap(g, B.footprint(g.defaultFp))]; };
  let [fp, m] = pads("AMS1117-3.3"); assert.equal(fp, "SOT-223-GOI"); assert.equal(m.get("1")[0].pin, "G"); assert.equal(m.get("3")[0].pin, "I");
  [fp, m] = pads("AMS1117-ADJ"); assert.equal(m.get("1")[0].pin, "A");
  [fp, m] = pads("LP5907-3.3"); assert.equal(fp, "SOT-23-5");
  assert.deepEqual(["1", "2", "3", "5"].map(k => m.get(k)[0].pin), ["I", "G", "I", "O"]);
  [fp, m] = pads("LM2990-12"); assert.match(fp, /GIO/); assert.equal(m.get("1")[0].pin, "G"); assert.equal(m.get("2")[0].pin, "I");
  [fp] = pads("TPS7A4700-15V"); assert.equal(fp, "WIRE-3");
});
