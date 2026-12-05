/* Catalogue heatsinks (3.338.0): Aavid and Fischer parts with their makers' °C/W, picked in a
   transistor's Cooling (the engine's self-heating) and in a board part's Heat path (the thermal map),
   a board-standing one drawn behind the TO-220's tab in 3D (node --test). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
for (const f of ["tube-db.js", "sim-engine.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "mpn.js", "board-outline.js", "board-core.js", "board-fab.js", "board-3d.js", "board-thermal.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.BoardCore, L = globalThis.CadLib, T = globalThis.BoardThermal, D3 = globalThis.Board3D, E = globalThis.TubeSimEngine;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} ± ${tol}`);
const part = (id, type, label, params, pins) => ({ id, type, label, params: Object.assign({}, L.LIB[type].defaults, params), pins: Object.entries(pins).map(([pid, net]) => ({ id: pid, net })) });

test("the catalogue: every heatsink has its °C/W and size; a longer one of a profile is the better; the makers' figures", () => {
  const H = L.HEATSINKS;
  assert.ok(Object.keys(H).length >= 17);
  for (const [k, m] of Object.entries(H)) {
    assert.ok(m.rth > 0 && /^(Aavid|Fischer)$/.test(m.maker), k);
    assert.ok(m.kind === "board" ? m.w > 0 && m.d > 0 && m.h > 0 : m.w > 0 && m.h > 0 && m.l > 0, `${k}: size`);
  }
  for (const fam of ["SK 104", "SK 92", "SK 85"]) {
    const xs = Object.entries(H).filter(([k]) => k.startsWith(fam + " ")).map(([, m]) => [m.kind === "board" ? m.h : m.l, m.rth]).sort((a, b) => a[0] - b[0]);
    xs.forEach((x, i) => i && assert.ok(x[1] < xs[i - 1][1], `${fam}: longer is better`));
  }
  assert.equal(H["530002B02500G"].rth, 2.6); assert.equal(H["577202B00000G"].rth, 24.4); assert.equal(H["SK 104 38,1"].rth, 11);
  assert.equal(L.hsRsa({ hsm: "SK 85 100", hsr: 3 }), 0.9, "the catalogue's value wins over Heatsink Rth");
  assert.equal(L.hsRsa({ hsr: 3 }), 3); assert.equal(L.hsRsa({}), 1.5);
});

test("Cooling on a catalogue heatsink: the engine's junction runs at ambient + P × (Rth j-c + 0.5 insulator + the heatsink's)", () => {
  // a TIP31C as an emitter follower dissipating about 10 W
  const tj = hsm => {
    const els = [], parts = [{ type: "vdc", params: { v: 20 }, pins: { "+": 1, "-": 0 } }, { type: "vdc", params: { v: 10.7 }, pins: { "+": 2, "-": 0 } },
      { id: "Q", type: "npn", params: { model: "TIP31C", thermal: "hs1", hsm }, pins: { C: 1, B: 2, E: 3 } }, { type: "resistor", params: { r: 10 }, pins: { 1: 3, 2: 0 } }];
    let n = 3;
    parts.forEach((p, i) => L.LIB[p.type].build({ id: p.id || "p" + i, type: p.type, label: "", params: Object.assign({}, L.LIB[p.type].defaults, p.params) }, k => p.pins[k], () => ++n, els));
    const r = E.simulate({ nodeCount: n + 1, elements: els }, { budgetMs: 20000 });
    assert.ok(r.ok, r.error);
    const q = els.find(e => e.id === "Q"), pd = (20 - r.dc.nodes[3]) * r.dc.nodes[3] / 10;
    return { tj: r.thermal && r.thermal.Q ? r.thermal.Q.tj : r.dc.devices.Q.main.tj, pd, th: q.therm };
  };
  const a = tj("SK 85 100"), b = tj("577202B00000G");
  near(a.th.rsa, 0.9, 1e-9, "SK 85 100 in the model"); near(b.th.rsa, 24.4, 1e-9, "577202B in the model");
  assert.ok(Number.isFinite(a.tj) && Number.isFinite(b.tj), `junction temperatures ${a.tj} ${b.tj}`);
  near(a.tj, 25 + a.pd * (a.th.rjc + 0.5 + 0.9), 3, "on the SK 85");
  assert.ok(b.tj > a.tj + 50, `the little clip runs far hotter: ${b.tj} vs ${a.tj}`);
});

test("board: the Heat path's catalogue heatsink sets the thermal map's °C/W, and a board one stands behind the tab in 3D", () => {
  const netlist = { names: { 0: "GND" }, volts: {}, parts: [part("q1", "nmos", "VT1", { model: "IRF540" }, { D: 1, G: 2, S: 0 })], heat: { q1: { p: 5 } } };
  const mk = hs => { const board = B.newBoard(); board.outline = { w: 80, h: 60, r: 0 }; B.sync(board, netlist); const bp = Object.values(board.parts)[0]; Object.assign(bp, { x: 40, y: 30, heat: "heatsink" }); if (hs) bp.hs = hs; return { board, model: B.model(board, netlist) }; };
  const solve = s => T.solve(s.board, s.model, netlist).parts.find(p => p.ref === "VT1");
  const big = solve(mk("530002B02500G")), small = solve(mk("577202B00000G")), own = solve(mk());
  assert.ok(small.t > big.t + 40, `the clip at 24.4 °C/W runs hotter: ${small.t} vs ${big.t}`);
  assert.ok(Math.abs(own.t - big.t) < 10, `own 1.5 °C/W near the 2.6 °C/W one: ${own.t} vs ${big.t}`);
  const s = mk("530002B02500G"), g = s.model.parts.find(p => p.ref === "VT1");
  const bodies = D3.partBodies(g, 1.6, {}), sink = bodies.filter(b => b.sink);
  assert.ok(sink.length >= 3, "base and fins");
  const top = Math.max(...sink.flatMap(b => b.verts.map(v => v[2])));
  near(top, 1.6 + 63.5, 0.01, "its 63.5 mm height over the board");
  assert.ok(sink.every(b => b.mat === "anodised"));
  // a chassis heatsink is not drawn on the board
  const c = mk("SK 85 100"), gc = c.model.parts.find(p => p.ref === "VT1");
  assert.equal(D3.partBodies(gc, 1.6, {}).filter(b => b.sink).length, 0);
});

test("board: two board-standing heatsinks in each other's way are a courtyard note; apart, none", () => {
  const netlist = { names: { 0: "GND" }, volts: {}, parts: [part("q1", "nmos", "VT1", { model: "IRF540" }, { D: 1, G: 2, S: 0 }), part("q2", "nmos", "VT2", { model: "IRF540" }, { D: 3, G: 4, S: 0 })] };
  const run = (gap, hs) => { const board = B.newBoard(); board.outline = { w: 160, h: 80, r: 0 }; B.sync(board, netlist);
    Object.values(board.parts).forEach((bp, i) => Object.assign(bp, { x: 30 + i * gap, y: 50, rot: 0, heat: "heatsink", hs }));
    const m = B.model(board, netlist), c = B.connectivity(board, m.pads);
    return B.drc(board, m, c, new Set()).filter(d => d.kind === "courtyard").map(d => d.msg); };
  const close = run(15, "530002B02500G");
  assert.ok(close.some(s => /heatsinks of VT1 .* and VT2 .* overlap/.test(s)), close.join(" | "));
  assert.equal(run(60, "530002B02500G").length, 0, "60 mm apart: room for both 41.9 mm sinks");
  assert.equal(run(15, "577202B00000G").length, 0, "the 13.2 mm clips fit at 15 mm");
  assert.equal(run(15, "SK 85 100").length, 0, "a chassis heatsink is not on the board");
});

test("picked once: on Auto the board takes the schematic's heatsink (3D, overlap check); the Board's pick wins; plain words in Cooling", () => {
  const one = (type, params) => { const netlist = { names: { 0: "GND" }, volts: {}, parts: [part("q1", type, "VT1", params, type === "npn" ? { C: 1, B: 2, E: 0 } : { D: 1, G: 2, S: 0 })] };
    const board = B.newBoard(); board.outline = { w: 80, h: 80, r: 0 }; B.sync(board, netlist); Object.assign(Object.values(board.parts)[0], { x: 40, y: 50 }); return { board, netlist }; };
  const sinks = s => { const g = B.model(s.board, s.netlist).parts[0]; return { of: B.heatsinkOf(g), n: D3.partBodies(g, 1.6, {}).filter(b => b.sink).length }; };
  // a MOSFET has no self-heating, so its pick alone counts; a BJT's only while Cooling is on a heatsink
  const mos = one("nmos", { model: "IRF540", hsm: "530002B02500G" }), a = sinks(mos);
  assert.equal(a.of.from, "schematic"); assert.ok(a.n >= 3, "drawn in 3D from the schematic's pick");
  assert.equal(sinks(one("npn", { model: "TIP31C", hsm: "530002B02500G" })).of, null, "a BJT at fixed temperature: no heatsink");
  assert.equal(sinks(one("npn", { model: "TIP31C", thermal: "hs2", hsm: "530002B02500G" })).of.from, "schematic");
  Object.assign(Object.values(mos.board.parts)[0], { heat: "heatsink", hs: "577202B00000G" });
  const b = sinks(mos); assert.equal(b.of.from, "board"); assert.equal(b.of.key, "577202B00000G", "the Board's pick wins");
  Object.values(mos.board.parts)[0].heat = "air"; assert.equal(sinks(mos).of, null, "free air: none");
  assert.deepEqual(L.COOLING.map(o => o[0]), ["", "air", "hs1", "hs2", "hs3", "hs4"], "the saved values stay");
  assert.ok(L.COOLING.every(o => !/Self-heating/.test(o[1])), "plain words");
  const opts = L.heatsinkOptions("Own"), groups = [...new Set(opts.slice(1).map(o => o[2]))];
  assert.equal(groups.length, 2, "grouped: on the board, chassis");
  for (const gname of groups) { const r = opts.filter(o => o[2] === gname).map(o => L.HEATSINKS[o[0]].rth); assert.deepEqual(r, [...r].sort((x, y) => x - y), "best first"); }
  near(L.heatsinkNeeded(10, 1.5, 25, 125), 8, 1e-9, "(125 − 25) / 10 − 1.5 − 0.5");
});

test("a MOSFET's schematic heatsink cools it in the thermal map on Auto; a heatsink past the board edge is noted", () => {
  const mk = hsm => { const netlist = { names: { 0: "GND" }, volts: {}, parts: [part("q1", "nmos", "VT1", { model: "IRF540", hsm }, { D: 1, G: 2, S: 0 })], heat: { q1: { p: 5 } } };
    const board = B.newBoard(); board.outline = { w: 80, h: 80, r: 0 }; B.sync(board, netlist); Object.assign(Object.values(board.parts)[0], { x: 40, y: 50 }); return { board, netlist }; };
  const t = s => T.solve(s.board, B.model(s.board, s.netlist), s.netlist).parts.find(p => p.ref === "VT1").t;
  const bare = t(mk()), sunk = t(mk("530002B02500G"));
  assert.ok(sunk < bare - 40, `on the schematic's 530002B: ${sunk} vs free air ${bare}`);
  // the tab faces +y (the board's top edge at y 80 in the layout's flipped axis): moved to the edge, the sink is past it
  const e = mk("530002B02500G"), bp = Object.values(e.board.parts)[0];
  const notes = y => { bp.y = y; const m = B.model(e.board, e.netlist); return B.drc(e.board, m, B.connectivity(e.board, m.pads), new Set()).filter(d => d.kind === "edge").map(d => d.msg); };
  assert.equal(notes(40).length, 0, "well inside");
  // somewhere between the middle and an edge the part fits but its 25.4 mm deep heatsink does not
  const far = Array.from({ length: 36 }, (_, i) => notes(4 + i * 2)).find(n => n.length && n.every(m => /heatsink/.test(m)));
  assert.ok(far && /VT1's heatsink \(530002B02500G\) stands past the board edge: turn VT1/.test(far.join()), String(far));
});
