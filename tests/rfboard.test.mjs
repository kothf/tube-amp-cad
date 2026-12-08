/* RF board layout (R5): the coplanar waveguide (CPW, CPWG) against its exact limits and a field solve, RF net
   classes (target Z0, the width set for it, the impedance check), and the via fence's count, pitch and clearance. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "board-core.js", "board-hs.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.BoardCore, H = globalThis.BoardHs, L = globalThis.CadLib;
const part = (id, type, label, params, pins) => ({ id, type, label, params: Object.assign({}, L.LIB[type].defaults, params), pins: Object.entries(pins).map(([pid, net]) => ({ id: pid, net })) });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b} ± ${tol}`);
const rel = (a, b, tol, what) => assert.ok(Math.abs(a / b - 1) <= tol, `${what}: ${a} vs ${b} (±${tol * 100} %)`);

test("CPW on a very thick substrate is Wen's exact line: εeff (εr + 1)/2, Z0 = η0/4/√εeff · K(k')/K(k); CPWG tends to it", () => {
  // k = 1/√2 makes K(k) = K(k'): Z0 = η0/(4√εeff) exactly (η0 = 376.73 Ω, about 120π)
  const w = 1, s = (w * Math.SQRT2 - w) / 2;
  for (const er of [1, 4.5, 10.2]) {
    const r = H.cpw(w, s, 1e4, 0, er, false);
    rel(r.eeff, (er + 1) / 2, 1e-6, `εeff, εr ${er}`); rel(r.z0, 376.730313668 / 4 / Math.sqrt((er + 1) / 2), 1e-6, `Z0, εr ${er}`);
    rel(H.cpw(w, s, 1e4, 0, er, true).z0, r.z0, 1e-4, `CPWG far above its plane, εr ${er}`);
  }
  // in air the substrate does not matter
  rel(H.cpw(0.5, 0.2, 0.3, 0, 1, false).z0, H.cpw(0.5, 0.2, 1e4, 0, 1, false).z0, 1e-9, "CPW in air");
  // a plane under it lowers the impedance; copper thickness lowers it too
  assert.ok(H.cpw(1, 0.2, 1.6, 0, 4.5, true).z0 < H.cpw(1, 0.2, 1.6, 0, 4.5, false).z0);
  assert.ok(H.cpw(1, 0.2, 1.6, 0.035, 4.5, true).z0 < H.cpw(1, 0.2, 1.6, 0, 4.5, true).z0);
});

test("CPW and CPWG agree with a 2D field solve within 2 % (scripts/cpw-field-solve.mjs)", () => {
  // [w, s, h, εr, ground, Z0, εeff] from the finite-difference solve at a cell of min(w, s)/8
  for (const [w, s, h, er, g, z0, ee] of [[1, 0.2, 1.6, 4.5, true, 54.13, 2.770], [1, 0.2, 1.6, 4.5, false, 56.98, 2.663], [0.5, 0.3, 0.4, 3.66, true, 63.66, 2.544]]) {
    const r = H.cpw(w, s, h, 0, er, g), what = `${g ? "CPWG" : "CPW"} ${w}/${s} on ${h} mm εr ${er}`;
    rel(r.z0, z0, 0.02, what + " Z0"); rel(r.eeff, ee, 0.02, what + " εeff");
  }
});

test("lines on the board: coplanar on outer layers, stripline inside; the width and the gap for a Z0", () => {
  const b = B.newBoard();
  const r = H.line(b, "F.Cu", 1, { type: "cpwg", s: 0.2 });
  assert.equal(r.type, "cpwg"); rel(r.z0, H.cpw(1, 0.2, r.h, r.t, r.er, true).z0, 1e-12, "the stack-up's geometry");
  const w = H.lineWidth(b, "F.Cu", 50, { type: "cpwg", s: 0.2 }); near(H.line(b, "F.Cu", w, { type: "cpwg", s: 0.2 }).z0, 50, 0.01, "solved width");
  assert.ok(w < H.widthFor(b, "F.Cu", 50), "a CPWG is narrower than a microstrip of the same Z0 on 1.6 mm");
  const s = H.lineGap(b, "F.Cu", 1.2, 50, { type: "cpwg" }); near(H.line(b, "F.Cu", 1.2, { type: "cpwg", s }).z0, 50, 0.01, "solved gap");
  // microstrip type is the old calculator
  rel(H.line(b, "F.Cu", 1, { type: "microstrip" }).z0, H.impedance(b, "F.Cu", 1).z0, 1e-12, "microstrip");
  Object.assign(b.stackup, { layers: 4, inner: [{ type: "plane", net: "GND" }, { type: "signal" }] });
  assert.equal(H.line(b, "In2.Cu", 0.2, { type: "cpwg", s: 0.2 }).type, "stripline", "a coplanar line inside is a stripline");
});

test("RF net classes keep Z0, line and fence frequency; the check flags a track more than 10 % off", () => {
  const R = B.normaliseRules({ ...B.defaultRules ? B.defaultRules() : B.newBoard().rules, classes: [{ name: "RF", track: 1, clearance: 0.2, z0: 50, line: "cpwg", fenceF: 2.4e9 }, { name: "X", track: 0.3, clearance: 0.2, z0: 75, line: "nonsense" }] });
  assert.deepEqual([R.classes[0].z0, R.classes[0].line, R.classes[0].fenceF, R.classes[1].line], [50, "cpwg", 2.4e9, "microstrip"]);
  const b = B.newBoard(); b.rules = R; b.rules.netClass = { ANT: "RF" };
  const w = H.lineWidth(b, "F.Cu", 50, { type: "cpwg", s: 0.2 });
  const conn = w2 => ({ items: [{ kind: "track", net: 1, s: [0, 0, 10, 0], r: w2 / 2, layers: ["F.Cu"] }] }), model = { names: { 1: "ANT" } };
  assert.equal(H.rfDrc(b, model, conn(w)).length, 0, "on target");
  assert.equal(H.rfDrc(b, model, conn(w * 1.05)).length, 0, "5 % wider is within 10 % of Z0");
  const bad = H.rfDrc(b, model, conn(2.5 * w));
  assert.equal(bad.length, 1); assert.match(bad[0].msg, /class RF wants 50 Ω ± 10 %: make it \d\.\d{3} mm/);
});

test("via fence: the count and pitch along a track, both sides at the offset, none where a clearance forbids", () => {
  const pts = [[0, 0], [20, 0]];
  const f = H.fence(pts, { w: 1, s: 0.2, viaPad: 0.6, pitch: 2 });
  assert.equal(f.vias.length, 20); near(f.pitch, 2, 1e-9, "pitch"); near(f.off, 0.5 + 0.2 + 0.3 + 0.1, 1e-9, "offset");
  assert.deepEqual(f.vias.filter(v => v.y > 0).map(v => v.x), [1, 3, 5, 7, 9, 11, 13, 15, 17, 19]);
  assert.ok(f.vias.every(v => Math.abs(Math.abs(v.y) - f.off) < 1e-9), "every via at the offset");
  // λ/20 at 6 GHz in εeff 3: 28.85 mm / 20 = 1.44 mm, so 14 per side over 20 mm; at 1 GHz λ/20 is 8.7 mm, held to 2.5
  const g = H.fence(pts, { w: 1, s: 0.2, viaPad: 0.6, f: 6e9, eeff: 3 });
  assert.equal(g.vias.length, 28); near(g.pitch, 20 / 14, 1e-4, "λ/20 rounded to whole steps");
  assert.equal(H.fence(pts, { w: 1, s: 0.2, viaPad: 0.6, f: 1e9, eeff: 3 }).vias.length, 16, "at most 2.5 mm apart");
  // a pad of another net at (9, 1): no via within its clearance
  const clear = (x, y, r) => Math.hypot(x - 9, y - 1) - r - 0.5 >= 0.25;
  const c = H.fence(pts, { w: 1, s: 0.2, viaPad: 0.6, pitch: 2, clear });
  assert.equal(c.vias.length + c.skipped, 20); assert.ok(c.skipped >= 1 && c.vias.every(v => clear(v.x, v.y, 0.3)));
  // round a corner the vias stay off the track
  const L = H.fence([[0, 0], [10, 0], [10, 10]], { w: 1, s: 0.2, viaPad: 0.6, pitch: 1.5 });
  const dist = v => Math.min(Math.hypot(Math.max(0, v.x - 10, -v.x), v.y), Math.hypot(v.x - 10, Math.max(0, v.y - 10, -v.y)));
  assert.ok(L.vias.every(v => dist(v) >= L.off - 1e-3), "every via at least the offset from the centre line");
});

test("routed RF tracks as lines: the routed length, the calculator's Z0 and the delay from εeff (T5.3)", () => {
  // an RF port's SMA (centre pad at 12.7, 123.19) to a 50 Ω resistor (pad at 25.4, 119.38), the track bent once
  const nl = { names: { 0: "GND", 1: "ANT" }, parts: [part("p1", "rfport", "P1", { n: "1" }, { "+": 1, "-": 0 }), part("r1", "resistor", "R1", { r: 50 }, { 1: 1, 2: 0 }), part("gnd", "ground", "", {}, { G: 0 })] };
  const board = B.newBoard(); B.sync(board, nl);
  // a 4-layer board with 0.21 mm prepreg: 50 Ω is a 0.36 mm track, which clears the SMA's ground pads
  Object.assign(board.stackup, { layers: 4, inner: [{ type: "plane", net: "GND" }, { type: "signal" }], diel: [0.2104, 1.065, 0.2104], er: 4.4 });
  const w = H.widthFor(board, "F.Cu", 50);
  board.tracks.push({ layer: "F.Cu", w, pts: [[12.7, 123.19], [25.4, 123.19], [25.4, 119.38]] });
  assert.equal(H.rfLines(board, nl).lines.length, 0, "no RF class: no lines");
  board.rules = B.normaliseRules({ ...board.rules, classes: [{ name: "RF", track: w, clearance: 0.3, z0: 50, line: "microstrip" }], netClass: { ANT: "RF" } });
  const r = H.rfLines(board, nl);
  assert.equal(r.lines.length, 1, JSON.stringify(r.skipped));
  const l = r.lines[0], g = H.line(board, "F.Cu", w, { type: "microstrip" });
  rel(l.len, 12.7 + 3.81, 0.001, "routed length"); rel(l.z0, g.z0, 0.001, "Z0 = the calculator's"); near(l.z0, 50, 0.01, "50 Ω track");
  rel(l.td, (12.7 + 3.81) * 1e-3 * Math.sqrt(g.eeff) / 299792458, 0.001, "delay");
  assert.deepEqual([l.a, l.b].map(x => x[0].comp).sort(), ["p1", "r1"]);
  // unrouted: skipped with the reason
  board.tracks = [];
  assert.deepEqual(H.rfLines(board, nl).skipped, [{ name: "ANT", why: "not routed" }]);
});

test("mitred RF bends: a 90° corner cut back 0.57·w along both legs; gentle bends kept", () => {
  const m = H.mitre([[0, 0], [10, 0], [10, 10]], 1);
  assert.deepEqual(m, [[0, 0], [9.43, 0], [10, 0.57], [10, 10]]);
  assert.deepEqual(H.mitre([[0, 0], [10, 0], [20, 1]], 1), [[0, 0], [10, 0], [20, 1]], "a 6° bend stays");
  const k = H.mitre([[0, 0], [10, 0], [15, 5]], 2);   // 45°: d = 0.57·2·tan(22.5°)
  near(k[1][0], 10 - 1.14 * Math.tan(Math.PI / 8), 1e-4, "45° cut back");
});
