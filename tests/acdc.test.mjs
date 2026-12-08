/**
 * AC-DC power modules (HLK-PM01, Mean Well IRM-05/IRM-10) and the isolated B0505S DC-DC (third parts list batch
 * 11a) against their datasheets: output and load regulation, efficiency at full load from the mains, the input range,
 * the B0505S's unregulated output; their footprints put every pin on the maker's pad (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

// parts: [id, type, params, {pin: net}] with nets numbered from 1 (0 ground)
function netlist(parts) {
  let n = 100; const els = [];
  for (const [id, type, params, pins] of parts) {
    const c = { id, type, label: id, params: Object.assign({}, L.LIB[type].defaults, params) };
    L.LIB[type].build(c, p => (pins[p] === undefined ? (pins[p] = n++) : pins[p]), () => n++, els, { wired: () => true });
  }
  return { nodeCount: n, elements: els };
}
const mainsIn = (model, rl, vrms = 230) => [["M", "mains", { vrms, freq: "50", rs: 0.5 }, { L: 1, N: 2 }], ["RS", "resistor", { r: 1 }, { 1: 1, 2: 5 }],
  ["U", "acdc", { model }, { L: 5, N: 2, "+V": 3, "-V": 4 }], ["RL", "resistor", { r: rl }, { 1: 3, 2: 4 }], ["CO", "capacitor", { c: 100e-6 }, { 1: 3, 2: 4 }], ["G", "resistor", { r: 1 }, { 1: 4, 2: 0 }]];

test("AC-DC modules: rated output within the load regulation, about the datasheet's efficiency at full load from 230 V", () => {
  for (const [model, m] of Object.entries(L.ACDCS)) {
    const rl = m.vo / m.imax, r = E.transient(netlist(mainsIn(model, rl)), { tStop: 0.2, timeLimit: 60, maxStep: 2e-5 });
    assert.ok(r.t, `${model}: ${r.error}`);
    const v = k => r.nodes[k], from = r.t.findIndex(t => t >= 0.1);
    let pin = 0, pout = 0, T = 0;
    for (let i = from + 1; i < r.t.length; i++) {
      const dt = r.t[i] - r.t[i - 1], vin = v(5)[i] - v(2)[i], iin = v(1)[i] - v(5)[i], vo = v(3)[i] - v(4)[i];
      const vin0 = v(5)[i - 1] - v(2)[i - 1], iin0 = v(1)[i - 1] - v(5)[i - 1], vo0 = v(3)[i - 1] - v(4)[i - 1];
      pin += (vin * iin + vin0 * iin0) / 2 * dt; pout += (vo * vo + vo0 * vo0) / 2 / rl * dt; T += dt;
    }
    pin /= T; pout /= T;
    const vo = v(3).at(-1) - v(4).at(-1);
    assert.ok(Math.abs(vo - m.vo) <= 0.006 * m.vo, `${model}: ${vo} V at full load`);
    assert.ok(Math.abs(pout / pin - m.eff) < 0.03, `${model}: efficiency ${pout / pin}`);
  }
});

test("AC-DC modules: on from the low end of their mains range, off when the bulk is too low; DC operating point is the mains' peak", () => {
  for (const model of ["HLK-PM01", "IRM-05-5"]) {
    const m = L.ACDCS[model];
    let r = E.transient(netlist(mainsIn(model, m.vo / m.imax, m.vac[0])), { tStop: 0.15, timeLimit: 60 });
    assert.ok(r.t, r.error);
    const lo = Math.min(...r.t.map((t, i) => (t > 0.05 ? r.nodes[3][i] - r.nodes[4][i] : 99)));
    assert.ok(lo > 0.99 * m.vo, `${model} at ${m.vac[0]} Vac, full load: dips to ${lo} V`);
    // DC in: IRM takes 120–430 Vdc; 30 V DC leaves it off
    for (const [vdc, on] of [[300, true], [30, false]]) {
      const d = E.simulate(netlist([["V", "vdc", { v: vdc }, { "+": 1, "-": 2 }], ["E", "resistor", { r: 1 }, { 1: 2, 2: 0 }], ["U", "acdc", { model }, { L: 1, N: 2, "+V": 3, "-V": 4 }], ["RL", "resistor", { r: 50 }, { 1: 3, 2: 4 }], ["G", "resistor", { r: 1 }, { 1: 4, 2: 0 }]]), { budgetMs: 5000 });
      assert.ok(d.ok, d.error);
      const vo = d.dc.nodes[3] - d.dc.nodes[4];
      assert.ok(on ? Math.abs(vo - m.vo) < 0.05 : vo < 0.1, `${model} from ${vdc} V DC: ${vo} V`);
    }
  }
});

test("B0505S: unregulated, 5 V at 200 mA, about 5.6 V at 20 mA, follows its input, 80 % at full load, isolated", () => {
  const run = (vin, rl) => {
    const d = E.simulate(netlist([["V", "vdc", { v: vin }, { "+": 4, "-": 0 }], ["RS", "resistor", { r: 0.1 }, { 1: 4, 2: 1 }], ["U", "dcdc", { model: "B0505S" }, { "IN+": 1, "IN-": 0, "OUT+": 2, "OUT-": 3 }], ["RL", "resistor", { r: rl }, { 1: 2, 2: 3 }], ["G", "resistor", { r: 10 }, { 1: 3, 2: 0 }]]), { budgetMs: 5000 });
    assert.ok(d.ok, d.error); return d;
  };
  let d = run(5.02, 25), vo = d.dc.nodes[2] - d.dc.nodes[3];
  assert.ok(Math.abs(vo - 5) < 0.05, `full load ${vo}`);
  const pin = d.dc.nodes[1] * (d.dc.nodes[4] - d.dc.nodes[1]) / 0.1, eff = vo * vo / 25 / pin;
  assert.ok(Math.abs(eff - 0.8) < 0.03, `efficiency ${eff} (${pin} W in)`);
  d = run(5, 250); vo = d.dc.nodes[2] - d.dc.nodes[3];
  assert.ok(vo > 5.45 && vo < 5.7, `10 % load ${vo}`);
  d = run(5.5, 25); vo = d.dc.nodes[2] - d.dc.nodes[3];
  assert.ok(Math.abs(vo / 5 - 1.1) < 0.02, `5.5 V in: ${vo}`);
});

test("footprints: every pin on the maker's pad", () => {
  const pads = (type, params) => {
    const pins = L.LIB[type].pins({ params });
    const g = B.physicalParts({ parts: [{ id: "x", type, label: "A1", params, pins: pins.map((p, i) => ({ id: p.id, net: i + 1 })) }] })[0];
    for (const name of g.options) {
      const map = B.padMap(g, B.footprint(name, ["a", "b", "c", "d"])), on = new Set([...map.values()].flat().map(q => q.pin));
      pins.forEach(p => assert.ok(on.has(p.id), `${params.model} ${name}: pin ${p.id} has no pad`));
    }
    return [g.defaultFp, B.padMap(g, B.footprint(g.defaultFp))];
  };
  for (const model of Object.keys(L.ACDCS)) {
    const [fp, m] = pads("acdc", { model });
    assert.equal(fp, /^IRM/.test(model) ? "ACDC-IRM" : "ACDC-HLK");
    assert.deepEqual(["1", "2", "3", "4"].map(k => m.get(k)[0].pin), ["L", "N", "-V", "+V"]);
  }
  const [fp, m] = pads("dcdc", { model: "B0505S", vout: "" });
  assert.equal(fp, "DCDC-SIP4");
  assert.deepEqual(["1", "2", "3", "4"].map(k => m.get(k)[0].pin), ["IN-", "IN+", "OUT-", "OUT+"]);
  // the IRM's pins 38.5 mm apart across, AC 10.75 mm apart; the HLK's DC 15.4 mm apart
  const f = B.footprint("ACDC-IRM"), p = n => f.pads.find(q => String(q.num) === n);
  assert.equal(+(p("1").x - p("3").x).toFixed(2), 38.5); assert.equal(+(p("2").y - p("1").y).toFixed(2), 10.75);
  const h = B.footprint("ACDC-HLK"), q = n => h.pads.find(x => String(x.num) === n);
  assert.equal(+(q("4").y - q("3").y).toFixed(2), 15.4);
});
