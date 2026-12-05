/**
 * The board's own grid router (board-pathfinder.js): negotiated congestion, rip-up and reroute.
 * It routes crossing nets within the rules, keeps high-voltage clearances, takes up only the
 * unlocked copper in the way and never locked copper (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "board-core.js", "board-sat.js", "board-place.js", "board-pathfinder.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.BoardCore, PF = globalThis.BoardPathfinder, BP = globalThis.BoardPlace, L = globalThis.CadLib;

const part = (id, type, label, params, pins) => ({ id, type, label, params: Object.assign({}, L.LIB[type].defaults, params), pins: Object.entries(pins).map(([pid, net]) => ({ id: pid, net })) });
// resistors in a ring whose nets cross: A joins R1 to R3, B joins R2 to R4, C joins R5 to R6 across both
const NETLIST = {
  names: { 0: "GND", 1: "A", 2: "B", 3: "C" },
  volts: { 0: 0, 1: 5, 2: 5, 3: 5 },
  parts: [
    part("r1", "resistor", "R1", { r: 1e3 }, { 1: 1, 2: 0 }),
    part("r2", "resistor", "R2", { r: 1e3 }, { 1: 2, 2: 0 }),
    part("r3", "resistor", "R3", { r: 1e3 }, { 1: 1, 2: 0 }),
    part("r4", "resistor", "R4", { r: 1e3 }, { 1: 2, 2: 0 }),
    part("r5", "resistor", "R5", { r: 1e3 }, { 1: 3, 2: 0 }),
    part("r6", "resistor", "R6", { r: 1e3 }, { 1: 3, 2: 0 }),
    part("gnd", "ground", "", {}, { G: 0 })
  ]
};
function setup(nl0, at, w, h) {
  const board = B.newBoard(); board.outline = { w: w || 70, h: h || 50, r: 0 }; board.rules.heaters = false; board.rules.shields = false;
  const nl = B.withHeaters(nl0, board.rules); B.sync(board, nl);
  Object.values(board.parts).forEach(p => { if (at[p.ref]) { p.x = at[p.ref][0]; p.y = at[p.ref][1]; p.rot = at[p.ref][2] || 0; } });
  return { board, nl };
}
function check(board, nl) {
  const hv = B.hvNets(nl.volts, board.rules.hvVolts), m = B.model(board, nl), conn = B.connectivity(board, m.pads);
  return { m, conn, hv, clr: B.clearanceRules(board, m, hv, nl), drc: B.drc(board, m, conn, hv, [], nl).filter(d => ["clearance", "short", "dangling", "edge", "keepout"].includes(d.kind)) };
}
function apply(board, r) {
  board.tracks = board.tracks.filter((_, i) => !r.cut.tracks.has(i)).concat(r.add.tracks);
  board.vias = board.vias.filter((_, i) => !r.cut.vias.has(i)).concat(r.add.vias);
}
const AT = { R1: [8, 12], R2: [8, 38], R3: [50, 38], R4: [50, 12], R5: [32, 4], R6: [32, 46] };

test("a bare board: crossing nets all routed, none too close to another, the ends in the pads' middles", () => {
  const { board, nl } = setup(NETLIST, AT), c0 = check(board, nl);
  assert.ok(c0.conn.unrouted >= 5, `${c0.conn.unrouted} to route`);
  const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.equal(r.open, 0); assert.equal(r.conflicts, 0);
  assert.equal(r.cut.tracks.size, 0, "nothing on the board to take up");
  apply(board, r);
  const c1 = check(board, nl);
  assert.equal(c1.conn.unrouted, 0);
  assert.deepEqual(c1.drc.map(d => d.msg), []);
  // every track ends in a pad's middle, a via or another track of its net
  const pads = c1.m.pads;
  board.tracks.forEach(t => [t.pts[0], t.pts[t.pts.length - 1]].forEach(([x, y]) => assert.ok(pads.some(p => Math.hypot(p.x - x, p.y - y) < 1e-3) || board.vias.some(v => Math.hypot(v.x - x, v.y - y) < 1e-3) || board.tracks.some(u => u !== t && u.pts.some((q, k) => k && B.segDist(u.pts[k - 1][0], u.pts[k - 1][1], q[0], q[1], x, y) < u.w / 2 + 1e-3)), `track end ${x},${y}`)));
});

test("copper in the way: only the unlocked pieces that block come up and are routed again; locked copper stays", () => {
  const { board, nl } = setup(NETLIST, AT);
  // B (R2 to R4) runs straight down the middle, blocking A and C on the top layer; one piece of it is locked
  const m0 = B.model(board, nl), pad = (ref, num) => m0.pads.find(p => p.ref === ref && p.num === num);
  const p2 = pad("R2", "1"), p4 = pad("R4", "1");
  board.tracks.push({ layer: "F.Cu", w: 0.6, pts: [[p2.x, p2.y], [p2.x + 5, p2.y]], net: "B", locked: true });
  board.tracks.push({ layer: "F.Cu", w: 0.6, pts: [[p2.x + 5, p2.y], [p2.x + 5, p4.y + 3], [p4.x, p4.y + 3], [p4.x, p4.y]], net: "B" });
  const c0 = check(board, nl);
  const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.ok(!r.cut.tracks.has(0), "the locked track stays");
  assert.ok(r.cut.tracks.has(1), "the unlocked track in the way comes up");
  apply(board, r);
  const c1 = check(board, nl);
  assert.equal(c1.conn.unrouted, 0, `open: ${c1.conn.rats.map(x => c1.m.names[x.net]).join(", ")}`);
  assert.deepEqual(c1.drc.map(d => d.msg), []);
  assert.ok(board.tracks.some(t => t.locked && t.net === "B"));
  // nothing laid twice: no piece of the old track is left beside the new route
  assert.deepEqual(BP.redundant(board, c1.m, c1.conn).tracks, []);
});

test("doubled copper: a track laid beside one of its net joining the same pads is found; one that joins is not", () => {
  const { board, nl } = setup(NETLIST, AT), m0 = B.model(board, nl), pad = (ref, num) => m0.pads.find(p => p.ref === ref && p.num === num);
  const p1 = pad("R1", "1"), p3 = pad("R3", "1");
  board.tracks.push({ layer: "F.Cu", w: 0.6, net: "A", pts: [[p1.x, p1.y], [p1.x, p3.y - 6], [p3.x, p3.y - 6], [p3.x, p3.y]] });
  board.tracks.push({ layer: "F.Cu", w: 0.6, net: "A", pts: [[p1.x, p1.y], [p1.x + 0.5, p3.y - 6.4], [p3.x, p3.y - 6.4], [p3.x, p3.y]] });
  const c = check(board, nl), r = BP.redundant(board, c.m, c.conn);
  assert.equal(r.tracks.length, 1, "one of the two goes");
  board.tracks.splice(r.tracks[0], 1);
  const c2 = check(board, nl);
  assert.ok(!c2.conn.rats.some(x => c2.m.names[x.net] === "A"), "A stays joined");
  assert.deepEqual(BP.redundant(board, c2.m, c2.conn).tracks, []);
});

test("high voltage: tracks keep the clearance the voltage between the nets asks", () => {
  const nl0 = JSON.parse(JSON.stringify(NETLIST)); nl0.volts[1] = 400; nl0.volts[3] = 300;
  const { board, nl } = setup(nl0, AT), c0 = check(board, nl);
  assert.ok(c0.clr.need(1, 2).c >= 2, `A to B needs ${c0.clr.need(1, 2).c} mm`);
  const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  apply(board, r);
  const c1 = check(board, nl);
  assert.equal(c1.conn.unrouted, 0);
  assert.deepEqual(c1.drc.map(d => d.msg), []);
});

test("no way through: a net walled in by locked copper is left open, nothing else breaks", () => {
  const { board, nl } = setup(NETLIST, { ...AT, R1: [16, 16] }), m0 = B.model(board, nl), p1 = m0.pads.find(p => p.ref === "R1" && p.num === "1");
  // a locked GND ring round R1's pin 1 on both layers
  const ring = (L) => ({ layer: L, w: 0.6, net: "GND", locked: true, pts: [[p1.x - 3, p1.y - 3], [p1.x + 3, p1.y - 3], [p1.x + 3, p1.y + 3], [p1.x - 3, p1.y + 3], [p1.x - 3, p1.y - 3]] });
  board.tracks.push(ring("F.Cu"), ring("B.Cu"));
  const c0 = check(board, nl), r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.ok(r.open >= 1);
  assert.equal(r.cut.tracks.size, 0);
  apply(board, r);
  const c1 = check(board, nl);
  assert.ok(c1.conn.rats.some(x => c1.m.names[x.net] === "A"), "A is still open");
  assert.deepEqual(c1.drc.filter(d => d.kind !== "dangling").map(d => d.msg), []);
});

test("SMD parts: crossing nets drop to the bottom through vias beside the pads, never in one (no paste down a hole)", () => {
  const { board, nl } = setup(NETLIST, AT);
  const parts = B.physicalParts(nl);
  Object.values(board.parts).forEach(p => { const g = parts.find(q => q.ref === p.ref); if (g && g.smdFp) p.fp = g.smdFp; });
  const c0 = check(board, nl);
  assert.ok(c0.m.pads.filter(p => p.smd).length === 12, "all six resistors are chips");
  const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.equal(r.open, 0); apply(board, r);
  assert.ok(board.vias.length > 0, "the crossings need vias");
  const c1 = check(board, nl), all = B.drc(board, c1.m, c1.conn, c1.hv, [], nl);
  assert.equal(c1.conn.unrouted, 0);
  assert.deepEqual(all.filter(d => d.kind === "viapad").map(d => d.msg), []);
  board.vias.forEach(v => c1.m.pads.filter(p => p.smd).forEach(p => {
    const dx = Math.max(Math.abs(v.x - p.x) - p.w / 2, 0), dy = Math.max(Math.abs(v.y - p.y) - p.h / 2, 0);
    assert.ok(Math.hypot(dx, dy) >= v.pad / 2 + 0.1, `via at (${v.x}, ${v.y}) is off ${p.ref}-${p.num}`);
  }));
  // a via put into a pad by hand is reported
  const p = c1.m.pads.find(q => q.smd && q.net === 0);
  board.vias.push({ x: p.x, y: p.y, drill: board.rules.viaDrill, pad: board.rules.viaPad, net: "GND" });
  const c2 = check(board, nl), d2 = B.drc(board, c2.m, c2.conn, c2.hv, [], nl).filter(d => d.kind === "viapad");
  assert.equal(d2.length, 1); assert.match(d2[0].msg, /a via in its SMD pad/);
});

test("your own net classes: a class with a wide clearance and big vias, a rule area that asks more; the routes keep both", () => {
  const { board, nl } = setup(NETLIST, AT);
  Object.assign(board.rules, { classes: [{ name: "Wide", track: 0.8, clearance: 1.2, viaDrill: 1, viaPad: 2.2 }], netClass: { C: "Wide" } });
  // a rule area across the middle: copper in it keeps 1 mm from other nets
  board.keepouts.push({ name: "Middle", pts: [[20, 15], [45, 15], [45, 35], [20, 35]], layers: ["F.Cu", "B.Cu"], tracks: false, vias: false, pour: false, parts: false, rule: { clearance: 1 } });
  const c0 = check(board, nl), r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.equal(r.open, 0); assert.equal(r.conflicts, 0);
  apply(board, r);
  const c1 = check(board, nl);
  assert.equal(c1.conn.unrouted, 0);
  assert.deepEqual(c1.drc.map(d => d.msg), [], "no clearance error against the class or the area");
  const cTracks = r.add.tracks.filter(t => t.net === "C");
  assert.ok(cTracks.length && cTracks.every(t => t.w >= 0.8), "net C has its class's width");
  r.add.vias.filter(v => v.net === "C").forEach(v => assert.deepEqual([v.drill, v.pad], [1, 2.2], "its vias are its class's"));
});

test("4 and 6 layers: the grid router runs tracks on the inner signal layers, never on a plane; a high-current net stays outside", () => {
  const { board, nl } = setup(NETLIST, AT);
  board.stackup = B.normaliseStackup({ ...board.stackup, layers: 4, inner: [{ type: "signal" }, { type: "plane", net: "GND" }] });
  board.zones.push({ net: "GND", layer: "In2.Cu", pts: null, thermal: true, plane: true });
  assert.deepEqual(B.copperOf(board), ["F.Cu", "In1.Cu", "In2.Cu", "B.Cu"]);
  assert.deepEqual(B.routeLayers(board), ["F.Cu", "In1.Cu", "B.Cu"]);
  // keep top and bottom out of the middle: the crossings must use In1
  board.keepouts.push({ name: "", pts: [[14, 0], [44, 0], [44, 50], [14, 50]], layers: ["F.Cu", "B.Cu"], tracks: true, vias: false, pour: true, parts: false });
  const c0 = check(board, nl), r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.equal(r.open, 0); assert.equal(r.conflicts, 0);
  assert.ok(r.add.tracks.some(t => t.layer === "In1.Cu"), "tracks on the inner signal layer");
  assert.ok(!r.add.tracks.some(t => t.layer === "In2.Cu"), "none on the plane");
  apply(board, r);
  const c1 = check(board, nl);
  assert.equal(c1.conn.unrouted, 0);
  assert.deepEqual(c1.drc.map(d => d.msg), []);
  // 2 A on net C: on an inner layer it would need a wider track than its class gives, so it keeps to top and bottom
  board.tracks = []; board.vias = [];
  const c2 = check(board, nl), r2 = PF.route(board, c2.m, c2.conn, { clr: c2.clr, hv: c2.hv, netlist: nl, amps: { 3: 2 } });
  assert.ok(B.currentWidth(2, board.rules, board.stackup, "In1.Cu") > B.currentWidth(2, board.rules, board.stackup, "F.Cu"), "an inner layer needs more width for the same current");
  assert.ok(!r2.add.tracks.some(t => t.net === "C" && t.layer === "In1.Cu"), "net C keeps off the inner layer");
});

test("the same board routed twice gives the same copper (the price map carried from net to net loses nothing)", () => {
  const once = () => { const { board, nl } = setup(NETLIST, AT), c0 = check(board, nl); const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl, time: 1e9 }); return JSON.stringify([r.add, [...r.cut.tracks], [...r.cut.vias], r.open, r.conflicts]); };
  const a = once(), b = once();
  assert.equal(a, b);
  // and on a tight board, where nets fight over the same cells for several passes
  const tight = () => { const { board, nl } = setup(NETLIST, AT, 62, 50), c0 = check(board, nl); const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl, time: 1e9 }); apply(board, r); const c1 = check(board, nl); return JSON.stringify([r.add, r.open, r.conflicts, c1.drc.length]); };
  assert.equal(tight(), tight());
});

test("fine pitch: a 1 mm power net reaches a 0.65 mm HTSSOP's ground pins through narrow necks the check allows", () => {
  const nl0 = {
    names: { 0: "GND", 1: "PVCC" }, volts: { 0: 0, 1: 24 },
    parts: [
      part("da1", "classd", "DA1.1", { model: "TPA3116D2" }, { "IN+": null, "IN-": null, "OUT+": null, "OUT-": null, PVCC: 1, GND: 0 }),
      part("c1", "capacitor", "C1", { c: 1e-7 }, { 1: 1, 2: 0 }),
      part("gnd", "ground", "", {}, { G: 0 })
    ]
  };
  const { board, nl } = setup(nl0, { "DA1.1": [25, 25], DA1: [25, 25], C1: [50, 25] }, 70, 50);
  Object.assign(board.rules, { clearance: 0.2, minTrack: 0.25, track: 0.3 });
  const c0 = check(board, nl), gndPads = c0.m.pads.filter(p => p.ref === "DA1" && p.net === 0);
  assert.ok(gndPads.length >= 4 && gndPads.every(p => Math.min(p.w, p.h) < 1), `${gndPads.length} ground pins, narrower than the 1 mm power width`);
  const r = PF.route(board, c0.m, c0.conn, { clr: c0.clr, hv: c0.hv, netlist: nl });
  assert.equal(r.open, 0); assert.equal(r.conflicts, 0);
  apply(board, r);
  const hv = B.hvNets(nl.volts, board.rules.hvVolts), m = B.model(board, nl), conn = B.connectivity(board, m.pads);
  assert.equal(conn.unrouted, 0);
  assert.deepEqual(B.drc(board, m, conn, hv, [], nl).filter(d => ["clearance", "short", "width", "class"].includes(d.kind)).map(d => d.msg), []);
  // into each ground pin a neck no wider than the pin, out of it the net's full width
  const necks = board.tracks.filter(t => t.net === "GND" && t.w < 1 - 1e-9);
  assert.ok(necks.length >= 4 && necks.every(t => B.neckPad(t, m, 0, 1)), `${necks.length} necks, each a short run into a pin`);
  assert.ok(board.tracks.some(t => t.net === "GND" && t.w >= 1 - 1e-9), "the rest at the power width");
});
