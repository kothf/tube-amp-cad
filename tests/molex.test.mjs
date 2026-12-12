/**
 * Molex wire-to-board headers (KK 254, Mini-Fit Jr., Micro-Fit 3.0, KK 396, PicoBlade, SL, Mega-Fit, Ultra-Fit, Milli-Grid, C-Grid III; vertical and
 * right-angle, every pin count each makes): the part, the order numbers (checked against DigiKey's listings),
 * the footprints against KiCad's Connector_Molex patterns, the design-rule checks on a board, the 3D body,
 * the bill of materials (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "board-core.js", "pdf-export.js", "board-fab.js", "board-3d.js", "mpn.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const B = globalThis.BoardCore, L = globalThis.CadLib, D3 = globalThis.Board3D, BOM = globalThis.BomLib;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);
const M = L.MOLEX, every = [];
for (const [fam, m] of Object.entries(M)) for (const mount of ["v", "ra"]) for (const n of m[mount]) every.push({ fam, mount, n, m });
const comp = (fam, mount, pins) => ({ id: "j", type: "molex", label: "XP1", params: { family: fam, mount, pins } });

test("Molex: one part per family, pins and mount in the inspector, nothing simulated, XP, the order number for every pin count", () => {
  const out = []; L.LIB.molex.build(comp("kk254", "v", 4), () => 1, null, out); assert.equal(out.length, 0);
  assert.deepEqual(Object.keys(M), ["kk254", "minifit", "microfit", "kk396", "picoblade", "sl", "megafit", "ultrafit", "milligrid", "cgrid3"]);
  assert.deepEqual(L.LIB.molex.fields.map(f => f.key), ["family", "pins", "mount"]);
  // the counts Molex makes (DigiKey, 2026-12): KK 254 vertical 2–16, right-angle 2–18 and 20; the dual-row
  // ones even counts 2–24; KK 396 2–18; PicoBlade 2–15; SL 2–25 (right-angle: no 21)
  assert.deepEqual(M.kk254.ra.slice(-3), [17, 18, 20]); assert.equal(M.kk254.v.at(-1), 16);
  assert.deepEqual(M.minifit.v, [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24]); assert.deepEqual(M.microfit.ra, M.minifit.v);
  assert.ok(!M.sl.ra.includes(21) && M.sl.v.includes(21));
  // a sample of the numbers as DigiKey lists them (all 190 were checked there when the table was made)
  const pn = (f, n, ra) => M[f].pn(n, ra);
  assert.equal(pn("kk254", 4, false), "0022272041"); assert.equal(pn("kk254", 20, true), "0022053201");
  assert.equal(pn("minifit", 8, false), "0039281083"); assert.equal(pn("minifit", 24, true), "0039300240");
  assert.equal(pn("megafit", 4, false), "0768290004"); assert.equal(pn("megafit", 12, true), "0768250012");
  assert.equal(pn("ultrafit", 4, false), "1722981104"); assert.equal(pn("ultrafit", 16, false), "1722981116");
  // Ultra-Fit's dual-row right-angle header (172316) is obsolete: vertical only, a right-angle ask falls back with a note
  assert.deepEqual(M.ultrafit.ra, []); assert.equal(L.molexRA({ family: "ultrafit", mount: "ra" }), false);
  assert.equal(L.LIB.molex.partNo(comp("ultrafit", "ra", 6)), "1722981106");
  assert.equal(pn("milligrid", 14, false), "0878311420"); assert.equal(pn("milligrid", 14, true), "0878331420"); assert.equal(pn("milligrid", 50, true), "0878335020");
  assert.equal(pn("cgrid3", 12, false), "0901301112"); assert.equal(pn("cgrid3", 12, true), "0901303112"); assert.equal(pn("cgrid3", 6, false), "0901301106");
  // the symbol: odd pins on the left, even on the right, pair by pair
  assert.deepEqual(L.LIB.molex.pins(comp("milligrid", "v", 4)).map(p => [p.id, p.x, p.y]), [["1", -30, 0], ["2", 30, 0], ["3", -30, 20], ["4", 30, 20]]);
  assert.equal(pn("microfit", 4, false), "0430450412"); assert.equal(pn("microfit", 16, true), "0430451600");
  assert.equal(pn("kk396", 3, false), "0026604030"); assert.equal(pn("kk396", 18, true), "0026605180");
  assert.equal(pn("picoblade", 4, false), "0530470410"); assert.equal(pn("picoblade", 15, true), "0530481510");
  assert.equal(pn("sl", 2, false), "0705430001"); assert.equal(pn("sl", 25, true), "0705530024");
  for (const { fam, mount, n, m } of every) {
    const c = comp(fam, mount, n), pins = L.LIB.molex.pins(c);
    assert.equal(pins.length, n, `${fam} ${mount} ${n}`);
    assert.deepEqual(pins.map(p => p.id), Array.from({ length: n }, (_, i) => String(i + 1)));
    // a dual row's second row on the symbol's right, in order down from the top (Milli-Grid: the even pins)
    if (m.rows === 2) assert.deepEqual(pins.filter(p => p.x > 0).map(p => +p.id), Array.from({ length: n / 2 }, (_, i) => (m.zig ? 2 * i + 2 : n / 2 + i + 1)));
    assert.equal(L.LIB.molex.partNo(c), m.pn(n, mount === "ra"));
    assert.equal(L.LIB.molex.prefix, "XP");
    assert.ok(L.LIB.molex.info(c).includes(m.pn(n, mount === "ra")) && L.LIB.molex.info(c).includes(`${m.a} A`));
  }
  // a count the family does not make in that mount: the nearest it does
  assert.equal(L.molexPins({ family: "minifit", mount: "v", pins: 5 }), 4);
  assert.equal(L.molexPins({ family: "kk254", mount: "v", pins: 20 }), 16);
  assert.equal(L.molexPins({ family: "sl", mount: "ra", pins: 21 }), 20);
  assert.ok(L.LIB.molex.info(comp("kk254", "v", 20)).includes("this one has 16"));
});

test("footprints: KiCad's Connector_Molex pads, pitch and drills; Molex's numbering; the pegs; right-angle mouths at the front", () => {
  const fpOf = (fam, mount, n) => B.footprint(`MOLEX-${M[fam].fp}-${mount === "ra" ? "RA" : "V"}-${n}`);
  for (const { fam, mount, n, m } of every) {
    const f = fpOf(fam, mount, n), what = `${fam} ${mount} ${n}`;
    assert.ok(f, what);
    assert.equal(f.pads.length, n, what);
    assert.equal(f.pads[0].shape, "rect", what + ": pin 1 square");
    const cols = n / m.rows, row1 = m.zig ? f.pads.filter((_, i) => i % 2 === 0) : f.pads.slice(0, cols);
    // the columns at the pitch, centred
    for (let i = 1; i < cols; i++) near(Math.abs(row1[i].x - row1[i - 1].x), m.pitch, 1e-6, what + " pitch");
    near(row1[0].x + row1[cols - 1].x, 0, 1e-6, what + " centred");
    if (m.zig) {
      // Milli-Grid, C-Grid III: in pairs across the rows, pin 2k + 2 straight across from pin 2k + 1
      for (let k = 0; k < n; k += 2) { near(f.pads[k + 1].x, f.pads[k].x, 1e-6, what + " pairs aligned"); near(Math.abs(f.pads[k + 1].y - f.pads[k].y), m.pitch, 1e-6, what + " pair rows"); }
      for (let k = 2; k < n; k += 2) near(Math.abs(f.pads[k].x - f.pads[k - 2].x), m.pitch, 1e-6, what + " pair pitch");
    } else if (m.rows === 2) {
      // row by row: pin k + n/2 straight behind pin k
      const row2 = f.pads.slice(cols);
      row2.forEach((p, i) => { near(p.x, row1[i].x, 1e-6, what + " rows aligned"); near(Math.abs(p.y - row1[i].y), ({ minifit: 5.5, megafit: mount === "ra" ? 5.5 : 5.7, ultrafit: 4.6 })[fam] ?? 3, 1e-6, what + " row spacing"); });
    } else f.pads.forEach(p => assert.equal(p.y, 0));
    // every pad inside the courtyard, rings at least as KiCad's
    f.pads.forEach(p => { assert.ok(p.x - p.w / 2 >= f.box[0] && p.x + p.w / 2 <= f.box[2], what + " pad in courtyard"); });
    if (mount === "ra") near(f.box[3], Math.max(f.molex.body[3], f.molex.tip ?? -Infinity), 1e-9, what + ": no courtyard past the mouth (or the pins' tips)");
  }
  // KiCad's numbers: pads and drills
  const pd = (fam, mount, n) => { const p = fpOf(fam, mount, n).pads[1]; return [p.w, p.h, p.drill]; };
  assert.deepEqual(pd("kk254", "v", 4), [1.74, 2.19, 1.19]);
  assert.deepEqual(pd("minifit", "v", 4), [2.7, 3.3, 1.4]); assert.deepEqual(pd("minifit", "ra", 4), [2.7, 3.7, 1.8]);
  assert.deepEqual(pd("microfit", "v", 4), [1.5, 1.5, 1.02]);
  assert.deepEqual(pd("kk396", "v", 4), [3.16, 4.1, 1.7]);
  assert.deepEqual(pd("picoblade", "ra", 4), [0.8, 1.3, 0.5]);
  assert.deepEqual(pd("sl", "v", 4), [1.74, 1.74, 1.09]);
  // the pegs: Mini-Fit right-angle Ø 3 under the middle up to two columns, else under the end columns, 7.3 mm in
  // front of the pins; Micro-Fit right-angle one in the middle up to three columns, else 2.15 mm in from the ends
  // (SD-43045-001 p. 1);
  // Micro-Fit vertical Ø 1.02 mm, 3 mm outside the end columns, 3.94 mm behind row 1
  const holes = (fam, mount, n) => fpOf(fam, mount, n).holes;
  assert.deepEqual(holes("minifit", "ra", 4), [{ x: 0, y: 7.3, d: 3 }]);
  assert.deepEqual(holes("minifit", "ra", 8).map(h => h.x), [6.3, -6.3]);
  assert.deepEqual(holes("microfit", "ra", 6), [{ x: 0, y: 4.32, d: 3 }]);
  assert.deepEqual(holes("microfit", "ra", 10).map(h => h.x), [3.85, -3.85]);
  assert.deepEqual(holes("microfit", "v", 4), [{ x: -4.5, y: 3.94, d: 1.02 }, { x: 4.5, y: 3.94, d: 1.02 }]);
  assert.deepEqual(holes("kk254", "v", 4), []);
  // the right-angle housings lie at the front, the second row of tails behind the first
  for (const fam of ["kk254", "minifit", "microfit", "kk396", "picoblade", "sl", "megafit"]) {
    const f = fpOf(fam, "ra", M[fam].rows === 2 ? 4 : 3);
    assert.ok(f.molex.body[3] > 3, fam + " mouth at +y");
    if (M[fam].rows === 2) assert.ok(f.pads[2].y < f.pads[0].y, fam + " row 2 behind");
  }
  // Mega-Fit (SD-76829 / SD-76825): pads 3.7, Ø 1.8 holes; vertical rows 5.7, Ø 3 pegs 5.17 mm outside the end
  // columns (6.17 for 2 circuits) 0.325 behind row 2; right-angle rows 5.5, pegs like Mini-Fit's 7.3 mm in front
  assert.deepEqual(pd("megafit", "v", 4), [3.7, 3.7, 1.8]); assert.deepEqual(pd("megafit", "ra", 4), [3.7, 3.7, 1.8]);
  assert.deepEqual(holes("megafit", "v", 2).map(h => [h.x, h.y, h.d]), [[-6.17, 6.025, 3], [6.17, 6.025, 3]]);
  assert.deepEqual(holes("megafit", "v", 8).map(h => h.x.toFixed(3)), ["-13.720", "13.720"]);
  assert.deepEqual(holes("megafit", "ra", 4).map(h => [h.x, h.y]), [[0, 7.3]]);
  near(fpOf("megafit", "v", 2).molex.body[2] - fpOf("megafit", "v", 2).molex.body[0], 8.35, 1e-9, "Mega-Fit 2 ckt dim A");
  near(fpOf("megafit", "v", 8).molex.body[2] - fpOf("megafit", "v", 8).molex.body[0], 3 * 5.7 + 6.35, 1e-9, "Mega-Fit 8 ckt dim A");
  near(fpOf("megafit", "v", 4).zHeight, 14.8, 1e-9, "Mega-Fit V height"); near(fpOf("megafit", "ra", 4).zHeight, 14.53, 1e-9, "Mega-Fit RA height");
  // Ultra-Fit (SD-172298-1000): vertical only, Ø 1.02 holes, rows 4.6, one Ø 1.6 peg 1.75 from column 1, 2.23 past row 2
  assert.equal(pd("ultrafit", "v", 4)[2], 1.02);
  assert.deepEqual(holes("ultrafit", "v", 4).map(h => [h.d]), [[1.6]]);
  near(fpOf("ultrafit", "v", 4).zHeight, 11.8, 1e-9, "Ultra-Fit height");
  assert.equal(B.footprint("MOLEX-ULTRAFIT-RA-4"), null);
  // Milli-Grid (SD-87831-0001 p. 2–3, SD-87833-0001 p. 2): Ø 0.9 holes; vertical 6.3 deep about the rows, 6.4 high,
  // 4.65 wider than the columns; right-angle 6.4 deep from the front tails, 6.3 high, pin 1 in the row behind
  const w = f => f.molex.body[2] - f.molex.body[0];
  const mgv = fpOf("milligrid", "v", 4), mgr = fpOf("milligrid", "ra", 4);
  assert.equal(pd("milligrid", "v", 4)[2], 0.9);
  near(w(mgv), 2 + 4.65, 1e-9, "Milli-Grid 4 ckt C"); near(w(fpOf("milligrid", "ra", 50)), 48 + 4.65, 1e-9, "Milli-Grid RA 50 ckt A");
  near(mgv.molex.body[3] - mgv.molex.body[1], 6.3, 1e-9, "Milli-Grid V depth"); near(mgv.zHeight, 6.4, 1e-9, "Milli-Grid V height");
  near(mgr.molex.body[1], 0, 1e-9, "Milli-Grid RA rear at the front tails"); near(mgr.molex.body[3], 6.4, 1e-9, "Milli-Grid RA front"); near(mgr.zHeight, 6.3, 1e-9, "Milli-Grid RA height");
  assert.ok(mgr.pads[0].y < mgr.pads[1].y, "Milli-Grid RA: pin 1 in the row behind");
  // C-Grid III (SDA-90130 rev CA6): Ø 1.0 holes; housing B = A + 4.88 long, 9.75 across the rows; straight 10.9 high;
  // right-angle 9.75 high, the mouth 10.538 in front of the near tails, the end walls 0.362 behind them
  const cgv = fpOf("cgrid3", "v", 12), cgr = fpOf("cgrid3", "ra", 12);
  assert.equal(pd("cgrid3", "v", 12)[2], 1);
  near(w(cgv), 12.7 + 4.88, 1e-9, "C-Grid III 12 ckt B"); near(w(fpOf("cgrid3", "ra", 68)), 83.82 + 4.88, 1e-9, "C-Grid III 68 ckt B");
  near(cgv.molex.body[3] - cgv.molex.body[1], 9.75, 1e-9, "C-Grid III V across the rows"); near(cgv.zHeight, 10.9, 1e-9, "C-Grid III V height");
  near(cgr.molex.body[3], 10.538, 1e-9, "C-Grid III RA mouth"); near(cgr.molex.body[1], -0.362, 1e-9, "C-Grid III RA end walls"); near(cgr.zHeight, 9.75, 1e-9, "C-Grid III RA height");
  assert.ok(cgr.pads[0].y < cgr.pads[1].y, "C-Grid III RA: pin 1 in the far row");
  // KiCad's outlines: KK 254 vertical 2.54·n wide, 5.8 mm deep; Mini-Fit vertical 5.4 mm past the end columns
  near(w(fpOf("kk254", "v", 6)), 6 * 2.54, 1e-9, "KK 254 width"); near(fpOf("kk254", "v", 6).molex.body[3] - fpOf("kk254", "v", 6).molex.body[1], 5.8, 1e-9, "KK 254 depth");
  near(w(fpOf("minifit", "v", 10)), 4 * 4.2 + 5.4, 1e-9, "Mini-Fit width");
  near(fpOf("minifit", "v", 4).zHeight, 12.8, 1e-9, "Mini-Fit vertical height (DigiKey)");
  // the right-angle KK 254 (SDA-7478) and SL (SDA-70553), from Molex's drawings: pads, holes, the housing's
  // reach behind and in front of the pins, its width and height
  const kk = fpOf("kk254", "ra", 4), sl = fpOf("sl", "ra", 4);
  assert.deepEqual(pd("kk254", "ra", 4), [1.8, 1.8, 1.19]); assert.deepEqual(pd("sl", "ra", 4), [1.75, 1.75, 1.09]);
  near(kk.molex.body[1], -3.68, 1e-9, "KK 254 RA behind"); near(kk.molex.body[3], 7.75, 1e-9, "KK 254 RA in front"); near(w(kk), 4 * 2.54, 1e-9, "KK 254 RA width"); near(kk.zHeight, 6.5, 1e-9, "KK 254 RA height");
  // SL (SDA-70553 rev M p. 1): 13.21 mm in front of the tails, 0.38 behind; the width B − A + 2 × 1.02 walls
  // (2.545 past the end pins, 2.415 for 2 pins); the pin row 2.54 above the board
  near(sl.molex.body[1], -0.38, 1e-9, "SL RA behind"); near(sl.molex.body[3], 13.21, 1e-9, "SL RA in front"); near(w(sl), 3 * 2.54 + 2 * 2.545, 1e-9, "SL RA width"); near(sl.zHeight, 6.99, 1e-9, "SL RA height");
  near(w(fpOf("sl", "ra", 2)), 2.54 + 2 * 2.415, 1e-9, "SL RA 2-pin width");
  near(sl.molex.pinZ, 2.54, 1e-9, "SL RA pin row height"); near(sl.molex.mouth, 8.89, 1e-9, "SL RA mouth depth");
  // SL vertical (SDA-70543 p. 1): the same width, 5.08 deep, 11.81 high, base 2.92
  const slv = fpOf("sl", "v", 4);
  near(w(slv), 3 * 2.54 + 2 * 2.545, 1e-9, "SL V width"); near(slv.molex.body[3] - slv.molex.body[1], 5.08, 1e-9, "SL V depth");
  near(slv.zHeight, 11.81, 1e-9, "SL V height"); near(slv.molex.base, 2.92, 1e-9, "SL V base");
  // KK 396 vertical (SDA-41791 p. 1, 14): 5.11 in front, 4.90 behind (the friction wall), base 3.30, pins
  // 11.43 above it; right-angle (SDA-41792 p. 1–2): the wafer 5.41 in front of the tails, the housing to 16.74,
  // 10.01 high, the pins 5.11 over the board reaching 20.14
  const k3v = fpOf("kk396", "v", 4), k3r = fpOf("kk396", "ra", 4);
  near(k3v.molex.body[1], -5.11, 1e-9, "KK 396 V front"); near(k3v.molex.body[3], 4.9, 1e-9, "KK 396 V rear"); near(k3v.molex.base, 3.3, 1e-9, "KK 396 V base");
  near(k3v.molex.pinTop, 14.73, 1e-9, "KK 396 V pins"); near(k3v.zHeight, 14.73, 1e-9, "KK 396 V height (its pins)");
  near(k3r.molex.body[1], 5.41, 1e-9, "KK 396 RA wafer"); near(k3r.molex.body[3], 16.74, 1e-9, "KK 396 RA front"); near(k3r.zHeight, 10.01, 1e-9, "KK 396 RA height");
  near(k3r.molex.tip, 20.14, 1e-9, "KK 396 RA pin tips"); near(k3r.box[3], 20.14, 1e-9, "KK 396 RA courtyard to the tips");
  // Micro-Fit vertical (SD-43045-005 p. 1): 2.47 behind row 1; PicoBlade right-angle (530480001-SD p. 1): 5.5 deep
  near(fpOf("microfit", "v", 4).molex.body[1], -2.47, 1e-9, "Micro-Fit V rear");
  const pb = fpOf("picoblade", "ra", 4); near(pb.molex.body[1], -1.05, 1e-9, "PicoBlade RA rear"); near(pb.molex.body[3] - pb.molex.body[1], 5.5, 1e-9, "PicoBlade RA depth");
});

test("board: every family, mount and pin count, pins on their own pads, a 3D body in the courtyard, no rule broken by the pattern", () => {
  for (const { fam, mount, n } of every) {
    const pins = Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i + 1), i + 1]));
    const names = Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, "N" + (i + 1)])), volts = Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 5]));
    const part = { ...comp(fam, mount, n), pins: Object.entries(pins).map(([id, net]) => ({ id, net })) }, netlist = { names, volts, parts: [part] };
    const g = B.physicalParts(netlist)[0], what = `${fam} ${mount} ${n}`;
    assert.deepEqual(g.options, [`MOLEX-${M[fam].fp}-${mount === "ra" ? "RA" : "V"}-${n}`, `WIRE-${n}`], what);
    const f = B.footprint(g.options[0]), map = B.padMap(g, f);
    for (const [num, v] of map.entries()) assert.equal(v[0].pin, num, what + ": pin k on pad k");
    const bodies = D3.partBodies({ ...g, fp: f, place: { x: 0, y: 0, rot: 0, side: "F" } }, 1.6, {});
    const vs = bodies.flatMap(s => s.verts);
    assert.ok(vs.length && vs.every(v => v.every(Number.isFinite)), what + ": 3D");
    const xs = vs.map(v => v[0]), ys = vs.map(v => -v[1]), zs = vs.map(v => v[2]);
    assert.ok(Math.min(...xs) >= f.box[0] - 1 && Math.max(...xs) <= f.box[2] + 1 && Math.min(...ys) >= f.box[1] - 1 && Math.max(...ys) <= f.box[3] + 1, what + ": 3D in the courtyard");
    near(Math.max(...zs), 1.6 + f.zHeight, 1e-6, what + ": its height");
    const board = B.newBoard(); board.outline = { w: 120, h: 60, r: 0 }; B.sync(board, netlist);
    Object.values(board.parts).forEach(p => Object.assign(p, { x: 60, y: 25, fp: g.options[0] }));
    const m = B.model(board, netlist), drc = B.drc(board, m, B.connectivity(board, m.pads), B.hvNets(netlist.volts, board.rules.hvVolts), [], netlist);
    // PicoBlade's 0.5 mm holes (Molex's and KiCad's) are under the board's default 0.6 mm minimum drill: the one message
    const msgs = drc.filter(d => ["clearance", "short", "annular", "drill", "silk", "courtyard", "edge", "holeedge"].includes(d.kind)).map(d => d.msg);
    assert.deepEqual(msgs, fam === "picoblade" ? ["XP1: drill 0.5 mm < 0.6 mm"] : [], what);
    // a right-angle one with its mouth flush with the board's edge is on the board
    if (mount === "ra") {
      Object.values(board.parts).forEach(p => Object.assign(p, { y: board.outline.h - f.box[3] }));
      const m2 = B.model(board, netlist), d2 = B.drc(board, m2, B.connectivity(board, m2.pads), B.hvNets(netlist.volts, board.rules.hvVolts), [], netlist);
      assert.deepEqual(d2.filter(d => d.kind === "edge").map(d => d.msg), [], what + " flush with the edge");
    }
  }
});

test("3D: a shroud with its mouth, tinned pins, natural or black nylon; BOM: the Molex number and the rating", () => {
  const body = (name) => D3.partBodies({ id: "x", label: "XP1", fp: B.footprint(name), place: { x: 0, y: 0, rot: 0, side: "F" } }, 1.6, {});
  const mf = body("MOLEX-MICROFIT-V-6"), kk = body("MOLEX-KK254-RA-4");
  assert.ok(mf.some(s => s.faces.some(fc => fc.loops.length === 2)), "Micro-Fit: a shroud round the pins");
  assert.ok(mf.some(s => s.color === D3.COLORS.black) && kk.some(s => s.color === D3.COLORS.nylon), "black Micro-Fit, natural KK");
  // pin 1 red, and its dot on the housing's end; pin 2 yellow
  const pins = sol => sol.filter(s => s.color === D3.COLORS.metal || s.color === D3.COLORS.pin1 || s.color === D3.COLORS.pin2).length - 1;
  assert.equal(pins(mf), 6, "a pin each");
  assert.equal(pins(kk), 8, "a right-angle pin: its tail and its blade");
  assert.equal(kk.filter(s => s.color === D3.COLORS.pin1).length, 3, "pin 1 red (tail and blade) and its dot");
  assert.equal(kk.filter(s => s.color === D3.COLORS.pin2).length, 2, "pin 2 yellow (tail and blade)");
  const parts = [{ id: "a", type: "molex", label: "XP1", params: { family: "minifit", pins: 4, mount: "v" } }, { id: "b", type: "molex", label: "XP2", params: { family: "kk254", pins: 3, mount: "ra" } }];
  const rows = BOM.build(parts, {}), by = r => rows.find(x => x.refs === r), txt = JSON.stringify(rows);
  assert.equal(by("XP1").partno, "0039281043"); assert.equal(by("XP2").partno, "0022053031");
  // Mini-Fit Jr. derated by pin count (catalogue K-18 p. 1, 16 AWG): 4 pins 8 A each
  assert.ok(/0039281043/.test(txt) && /8 A, 600 V/.test(txt), "Mini-Fit: number and derated rating " + txt);
  assert.deepEqual([2, 4, 6, 8, 10, 12, 24].map(n => L.molexAmps(M.minifit, n)), [9, 8, 8, 7, 7, 6, 6]);
  assert.equal(L.molexAmps(M.kk254, 10), 4);
  assert.ok(L.LIB.molex.info(comp("minifit", "ra", 12)).includes("6 A a pin with all 12 loaded"));
  // the KK's friction-lock wall at the rear (+y) of a vertical one
  const kv = B.footprint("MOLEX-KK254-V-4"), kvb = D3.partBodies({ id: "x", label: "XP1", fp: kv, place: { x: 0, y: 0, rot: 0, side: "F" } }, 1.6, {});
  const tall = kvb.filter(s => s.color === D3.COLORS.nylon).flatMap(s => s.verts).filter(v => v[2] > 1.6 + kv.molex.base + 1);
  assert.ok(tall.length && tall.every(v => -v[1] >= kv.molex.body[3] - 0.9 - 1e-6), "KK wall on the +y side");
  assert.ok(/0022053031/.test(txt) && /right-angle/.test(txt), "KK 254 right-angle " + txt);
});
