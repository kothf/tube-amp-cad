/**
 * Buck regulator chips (third parts list batch 11b): TI LM2576 / LM2596 (fixed and ADJ) and the MPS MP1584 in their
 * datasheets' typical circuits, averaged: regulation, efficiency near the sheets' figures, ON/OFF and EN, the current
 * limit, dropout, a power-up that settles; the pins on the grid and on the maker's pads (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

function netlist(parts) {
  let n = 100; const els = [];
  for (const [id, type, params, pins] of parts) {
    const c = { id, type, label: id, params: Object.assign({}, L.LIB[type].defaults, params) };
    L.LIB[type].build(c, p => (pins[p] === undefined ? (pins[p] = n++) : pins[p]), () => n++, els, { wired: () => true });
  }
  return { nodeCount: n, elements: els };
}
// nets: 10 the supply, 1 VIN (after a 10 mΩ sense resistor), 2 SW, 3 the output, 6 the FB tap, 5 ON/EN
function circuit(model, { vin = 12, rl, l, c, vset, on, src } = {}) {
  const m = L.BUCK_ICS[model], mp = m.kind === "mp", adj = !m.vout;
  if (on === undefined) on = mp ? null : 0;
  const pins = mp ? { VIN: 1, SW: 2, GND: 0, FB: 6, COMP: 7, FREQ: 9, EN: 5 } : { VIN: 1, OUT: 2, GND: 0, FB: adj ? 6 : 3, ON: 5 };
  const parts = [src || ["V", "vdc", { v: vin }, { "+": 10, "-": 0 }], ["RS", "resistor", { r: 0.01 }, { 1: 10, 2: 1 }], ["U", "buckic", { model }, pins], ["D", "diode", { model: "1N5822" }, { A: 0, K: 2 }],
    ["L", "inductor", { l, dcr: 0.03 }, { 1: 2, 2: 3 }], ["C", "capacitor", { c }, { 1: 3, 2: 0 }], ["RL", "resistor", { r: rl }, { 1: 3, 2: 0 }]];
  if (on !== null) parts.push(["VON", "vdc", { v: on }, { "+": 5, "-": 0 }]);
  if (adj) { const r2 = 10e3, r1 = r2 / (vset / m.vref - 1); parts.push(mp ? ["R1", "resistor", { r: r1 * (vset / m.vref - 1) ** 2 / (vset / m.vref - 1) }, { 1: 3, 2: 6 }] : ["R2", "resistor", { r: r2 }, { 1: 3, 2: 6 }], mp ? ["R2", "resistor", { r: r1 }, { 1: 6, 2: 0 }] : ["R1", "resistor", { r: r1 }, { 1: 6, 2: 0 }]); }
  if (mp) parts.push(["R3", "resistor", { r: 33e3 }, { 1: 7, 2: 8 }], ["C3", "capacitor", { c: 1.5e-9 }, { 1: 8, 2: 0 }], ["RF", "resistor", { r: 100e3 }, { 1: 9, 2: 0 }]);
  return netlist(parts);
}
const dc = (model, o) => { const d = E.simulate(circuit(model, o), { budgetMs: 8000 }); assert.ok(d.ok, `${model}: ${d.error}`); const x = d.dc.nodes; return { vo: x[3], iin: (x[10] - x[1]) / 0.01, vin: x[10] }; };

test("fixed and adjustable versions regulate; efficiency near the datasheets' typical figures", () => {
  // [model, vin, vout, load A, L, C, efficiency (sheet: LM2576 77 %, LM2596 80 % at 12 V → 5 V 3 A; LM2596-12 90 % at 25 V 3 A)]
  for (const [model, vin, vo, i, l, c, eff, vset] of [["LM2576-5.0", 12, 5, 3, 100e-6, 680e-6, 0.77], ["LM2576-3.3", 12, 3.3, 3, 100e-6, 680e-6, 0.75], ["LM2576-12", 25, 12, 3, 150e-6, 680e-6, 0.88],
    ["LM2596-5.0", 12, 5, 3, 33e-6, 220e-6, 0.80], ["LM2596-12", 25, 12, 3, 47e-6, 220e-6, 0.90], ["LM2596-ADJ", 24, 9, 2, 47e-6, 220e-6, 0.86, 9], ["LM2576-ADJ", 20, 9, 2, 100e-6, 680e-6, 0.83, 9],
    ["MP1584", 12, 5, 2, 10e-6, 44e-6, 0.89, 5]]) {
    const r = dc(model, { vin, rl: vo / i, l, c, vset });
    assert.ok(Math.abs(r.vo - vo) < 0.01 * vo + 0.03, `${model}: ${r.vo} V`);
    const e = r.vo * r.vo / (vo / i) / (r.vin * r.iin);
    assert.ok(Math.abs(e - eff) < 0.05, `${model}: efficiency ${e} (sheet ${eff})`);
  }
});

test("ON/OFF high (LM) or EN low (MP) turns it off; open ON/OFF or EN runs it", () => {
  let r = dc("LM2596-5.0", { rl: 5, l: 33e-6, c: 220e-6, on: 5 });
  assert.ok(r.vo < 0.05, `off: ${r.vo}`); assert.ok(r.iin < 300e-6, `standby ${r.iin} A`);
  r = dc("LM2596-5.0", { rl: 5, l: 33e-6, c: 220e-6, on: null }); assert.ok(Math.abs(r.vo - 5) < 0.05, `ON/OFF open: ${r.vo}`);
  r = dc("MP1584", { rl: 5, l: 10e-6, c: 44e-6, vset: 5, on: 0 }); assert.ok(r.vo < 0.05 && r.iin < 50e-6, `EN low: ${r.vo} V, ${r.iin} A`);
  r = dc("MP1584", { rl: 5, l: 10e-6, c: 44e-6, vset: 5, on: null }); assert.ok(Math.abs(r.vo - 5) < 0.06, `EN open: ${r.vo}`);
});

test("current limit near the peak limit less the ripple; dropout from the switch's saturation", () => {
  for (const [model, l, c, lo, hi] of [["LM2576-5.0", 100e-6, 680e-6, 4.2, 5.8], ["LM2596-5.0", 33e-6, 220e-6, 3.6, 4.5], ["MP1584", 10e-6, 44e-6, 3.6, 4.7]]) {
    const r = dc(model, { rl: 0.3, l, c, vset: 5 }), i = r.vo / 0.3;
    assert.ok(i > lo && i < hi, `${model} into 0.3 Ω: ${i} A`);
  }
  // LM2596-5.0 from 6 V at 3 A: the switch drops 1.16 V, the inductor 0.09 V: the output sags to about 4.7 V
  const r = dc("LM2596-5.0", { vin: 6, rl: 5 / 3, l: 33e-6, c: 220e-6 });
  assert.ok(r.vo > 4.4 && r.vo < 4.85, `dropout: ${r.vo}`);
});

test("power-up: the output settles within 2 % without ringing on", () => {
  for (const [model, rl, l, c, vset] of [["LM2596-5.0", 5 / 3, 33e-6, 220e-6], ["LM2576-5.0", 50, 100e-6, 680e-6], ["MP1584", 2.5, 10e-6, 44e-6, 5]]) {
    const r = E.transient(circuit(model, { rl, l, c, vset, src: ["V", "siggen", { wave: "pulse", vlo: 0, vhi: 12, td: 1e-3, tr: 1e-3, tf: 1e-6, pw: 1, per: 2, rs: 0.01 }, { "+": 10, "-": 0 }] }), { tStop: 0.03, timeLimit: 60 });
    assert.ok(r.t, `${model}: ${r.error}`);
    const v = r.nodes[3], end = v.at(-1);
    assert.ok(Math.abs(end - 5) < 0.06, `${model}: ends at ${end}`);
    const late = r.t.map((t, i) => (t > 0.015 ? Math.abs(v[i] - end) : 0));
    assert.ok(Math.max(...late) < 0.02 * end, `${model}: still moving after 15 ms (${Math.max(...late)} V)`);
  }
});

test("pins on the grid, each on its pad of every footprint offered; the tab and exposed pad are GND", () => {
  for (const model of Object.keys(L.BUCK_ICS)) {
    const params = Object.assign({}, L.LIB.buckic.defaults, { model }), pins = L.LIB.buckic.pins({ params });
    pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${model} ${p.id} on the grid`));
    const g = B.physicalParts({ parts: [{ id: "x", type: "buckic", label: "U1", params, pins: pins.map((p, i) => ({ id: p.id, net: i + 1 })) }] })[0];
    assert.ok(g.options.length, model);
    for (const name of g.options) {
      const map = B.padMap(g, B.footprint(name)), on = new Set([...map.values()].flat().map(q => q.pin));
      pins.forEach(p => assert.ok(on.has(p.id), `${model} ${name}: pin ${p.id} has no pad`));
      if (name === "TO-263-5") assert.equal(map.get("6")[0].pin, "GND");
      if (name === "HSOP-8-EP") assert.equal(map.get("9")[0].pin, "GND");
    }
  }
});
