/**
 * Protection parts (cad-components.js "pptc", "gdt", "esd"): pins on their footprints' pads, the resettable fuses'
 * hold, trip, tripped dissipation and time to trip against Bourns' MF-R table, the 2027 GDTs' sparkover and arc,
 * the USBLC6-2SC6 and PESD5V0S1BA clamps against their sheets (node --test).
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

test("every protection part: pins on the grid, each with a number that is a pad of its footprint", () => {
  const sets = [["pptc", Object.keys(L.PPTCS)], ["gdt", Object.keys(L.GDTS)], ["esd", Object.keys(L.ESDS)]];
  for (const [type, models] of sets) for (const model of models) {
    const def = L.LIB[type], c = { type, params: Object.assign({}, def.defaults, { model }), label: "X1" }, pins = def.pins(c);
    pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${model} pin ${p.id} on the grid`));
    const name = B.fpOptions({ type, members: [{ params: c.params, pins }] })[0], f = name && B.footprint(name);
    assert.ok(f, `${model}: footprint ${name}`);
    const nums = def.pinNumbers ? def.pinNumbers(c) : Object.fromEntries(pins.map((p, i) => [p.id, String(i + 1)]));
    const pads = new Set(f.pads.map(q => String(q.num)));
    pins.forEach(p => assert.ok(pads.has(String(nums[p.id])), `${model} (${name}): pin ${p.id} = ${nums[p.id]} is a pad`));
    assert.equal(new Set(Object.values(nums)).size, pins.length, `${model}: one pad a pin`);
  }
});

test("resettable fuses hold 0.9 × Ihold, trip at 1.1 × Itrip and settle at the sheet's tripped dissipation", () => {
  for (const model of ["MF-R010", "MF-R050", "MF-R250"]) {
    const m = L.PPTCS[model];
    for (const [f, trips] of [[0.9 * m.ih, false], [1.1 * m.it, true]]) {
      const rl = 12 / f, r = dc({ V: ["vdc", { v: 12 }], RL: R(rl), F: ["pptc", { model }] }, { "0": ["V.-", "F.2"], P: ["V.+", "RL.1"], A: ["RL.2", "F.1"] });
      const i = (12 - r.v("A")) / rl;
      if (trips) { assert.ok(i < 0.4 * f, `${model} trips at ${f} A (left ${i})`); near(i * r.v("A"), m.pd, 0.25 * m.pd, `${model} tripped dissipation (W)`); }
      else near(i, f, 0.05 * f, `${model} carries ${f} A`);
    }
  }
});

test("resettable fuses trip at the sheet's test current in about half its maximum time", () => {
  for (const model of ["MF-R050", "MF-R110"]) {
    const m = L.PPTCS[model], q = L.pptcModel(m), rl = 0.001, v = m.ti * (q.r0 + rl);
    const nl = netlist({ G: step(v, 0.1), RL: R(rl), F: ["pptc", { model }] }, { "0": ["G.-", "F.2"], P: ["G.+", "RL.1"], A: ["RL.2", "F.1"] });
    const r = E.transient(nl, { tStop: 2 * m.tt, maxStep: m.tt / 200, timeLimit: 60 }); assert.ok(r.t, r.error);
    const P = r.nodes[nl.map.get("P")], A = r.nodes[nl.map.get("A")];
    let up = false, tt = null; for (let j = 0; j < r.t.length; j++) { const i = (P[j] - A[j]) / rl; if (i > 0.8 * m.ti) up = true; if (up && i < 0.5 * m.ti) { tt = r.t[j] - 0.1; break; } }
    assert.ok(tt !== null, `${model} trips`);
    near(tt, m.tt / 2, 0.15 * m.tt, `${model} time to trip at ${m.ti} A (s)`);
  }
});

test("gas discharge tubes spark over at their DC value both ways and arc at about 10 V", () => {
  for (const model of ["2027-09-B", "2027-23-B", "2027-60-B"]) {
    const m = L.GDTS[model];
    for (const sg of [1, -1]) {
      const nl = netlist({ G: ["siggen", { wave: "pulse", vlo: 0, vhi: sg * 1.5 * m.vs, td: 0, tr: 0.01, tf: 1e-4, pw: 0.01, per: 1, rs: 0.001 }], RS: R(100), D: ["gdt", { model }] }, { "0": ["G.-", "D.2"], P: ["G.+", "RS.1"], A: ["RS.2", "D.1"] });
      const r = E.transient(nl, { tStop: 0.012, maxStep: 5e-6, timeLimit: 60 }); assert.ok(r.t, r.error);
      const va = r.nodes[nl.map.get("A")], vp = r.nodes[nl.map.get("P")];
      let vbo = 0, t1 = null, varc = null;
      for (let i = 0; i < r.t.length; i++) { vbo = Math.max(vbo, sg * va[i]); if (sg * (vp[i] - va[i]) / 100 > 1 && t1 === null) t1 = r.t[i]; if (t1 !== null && varc === null && r.t[i] > t1 + 2e-4) varc = sg * va[i]; }
      near(vbo, m.vs, 0.02 * m.vs, `${model} sparkover ${sg > 0 ? "+" : "-"}`);
      near(varc, 10.5, 1, `${model} arc voltage`);
    }
  }
});

test("USBLC6-2SC6 clamps a line within the sheet's 12 V at 1 A and 17 V at 5 A; VBUS breaks down at 6 V or more", () => {
  const io = i => dc({ I: ["isrc", { i }], E: ["esd", { model: "USBLC6-2SC6" }] }, { "0": ["I.-", "E.GND"], A: ["I.+", "E.IO1"] }).v("A");
  const v1 = io(1), v5 = io(5);
  assert.ok(v1 > 6 && v1 <= 12, `1 A: ${v1}`); assert.ok(v5 > v1 && v5 <= 17, `5 A: ${v5}`);
  assert.ok(io(-1) > -1.5, "negative zap: a diode drop to GND");
  const vb = dc({ I: ["isrc", { i: 1e-3 }], E: ["esd", { model: "USBLC6-2SC6" }] }, { "0": ["I.-", "E.GND"], A: ["I.+", "E.VBUS"] }).v("A");
  assert.ok(vb >= 6 && vb < 8, `VBUS at 1 mA: ${vb}`);
  const leak = dc({ V: ["vdc", { v: 5 }], RS: R(1e6), E: ["esd", { model: "USBLC6-2SC6" }] }, { "0": ["V.-", "E.GND", "E.VBUS"], P: ["V.+", "RS.1"], A: ["RS.2", "E.IO1"] }).v("A");
  assert.ok(leak < 1, "an I/O above VBUS conducts into VBUS: " + leak);
});

test("PESD5V0S1BA: 7.5 V at 1 mA, the clamp under the sheet's 10 V at 1 A and 14 V at 12 A, the same both ways", () => {
  const v = i => dc({ I: ["isrc", { i }], E: ["esd", { model: "PESD5V0S1BA" }] }, { "0": ["I.-", "E.2"], A: ["I.+", "E.1"] }).v("A");
  near(v(1e-3), 7.5, 0.05, "VBR"); assert.ok(v(1) <= 10, `1 A: ${v(1)}`); assert.ok(v(12) <= 14, `12 A: ${v(12)}`);
  near(v(-1), -v(1), 1e-6, "bidirectional");
  const leak = dc({ V: ["vdc", { v: 5 }], RS: R(1e6), E: ["esd", { model: "PESD5V0S1BA" }] }, { "0": ["V.-", "E.2"], P: ["V.+", "RS.1"], A: ["RS.2", "E.1"] }).v("A");
  assert.ok((5 - leak) / 1e6 < 100e-9, `leaks under the sheet's 100 nA at 5 V: ${(5 - leak) / 1e6}`);
});
