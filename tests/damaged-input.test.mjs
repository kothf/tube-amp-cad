/**
 * What people type and what damaged files hold: values in every usual notation (parseEng), cells a
 * spreadsheet would run as formulas (bom.js), and boards with numbers and items that are none
 * (board-core.js normaliseBoard) (node --test). The same through the windows: tests/e2e/05k, 05l.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const L = globalThis.CadLib, B = globalThis.BoardCore, Bom = globalThis.BomLib;

test("values as people write them", () => {
  const same = { "4.7k": 4700, "4,7k": 4700, "4k7": 4700, "4K7": 4700, "2M2": 2.2e6, "4R7": 4.7, "10": 10, "1e3": 1000, "100n": 100e-9, "4n7": 4.7e-9, "47u": 47e-6, "47µ": 47e-6, "47μ": 47e-6, "10к": 10e3, "0.022мк": 0.022e-6, "−5": -5, "33p": 33e-12 };
  for (const [s, v] of Object.entries(same)) assert.ok(Math.abs(L.parseEng(s) - v) <= 1e-9 * Math.abs(v), `${s}: got ${L.parseEng(s)}, expected ${v}`);
  for (const s of ["1/0", "4.7kk", "1.2.3", "abc", "", "100n/50V", "1,000,000"]) assert.ok(Number.isNaN(L.parseEng(s)), `${JSON.stringify(s)} is no value, got ${L.parseEng(s)}`);
});

test("a part number that looks like a formula is text in the CSV files", () => {
  const row = { desc: "Resistor", value: "1 k", partno: '=HYPERLINK("http://x")', maker: "@SUM(A1)", refList: ["R1"], need: 1, buy: 1, dk: "=1+1", rows: [] };
  const bom = { rows: [row], title: "t", docno: "d", rev: "1", date: "" };
  for (const csv of [Bom.toCsv(bom), Bom.toOrderCsv(bom, "dk").csv]) {
    assert.ok(!/(^|,)"?[=@]/m.test(csv), csv);
    assert.ok(csv.includes("'=HYPERLINK"), "kept, as text");
  }
});

test("a damaged board: what cannot be read goes, the rest and every good board stay as they are", () => {
  const good = { outline: { w: 80, h: 60, r: 2 }, parts: { a: { ref: "R1", fp: "AXIAL-10.16", x: 10, y: 10, rot: 0, side: "F" } }, tracks: [{ layer: "F.Cu", w: 1, pts: [[1, 1], [5, 5]] }], vias: [{ x: 1, y: 1 }], holes: [{ x: 4, y: 4, d: 3.2 }], texts: [{ x: 1, y: 1, text: "A", size: 1.5, layer: "F.SilkS" }], zones: [{ net: "GND", layer: "B.Cu", pts: null }] };
  const n = B.normaliseBoard({ ...good, parts: { ...good.parts, b: null, c: { ref: "R2", fp: "AXIAL-10.16", x: "left", y: 1 } }, tracks: [...good.tracks, { layer: "F.Cu", w: 1, pts: [[1, 1], null] }, { layer: "F.Cu", w: "wide", pts: [[1, 1], [2, 2]] }],
    vias: [...good.vias, null, { x: "a", y: 1 }], holes: [...good.holes, { x: 1 }, null], texts: [...good.texts, null, { x: 1, y: 1 }], zones: [...good.zones, { layer: "F.Cu", pts: [[0, 0]] }], rules: { clearance: null, track: "x", power: 3 } });
  for (const k of ["parts", "tracks", "vias", "holes", "texts", "zones"]) assert.deepEqual(n[k], good[k], k);
  const d = B.defaultRules(); assert.deepEqual([n.rules.clearance, n.rules.track, n.rules.power], [d.clearance, d.track, 3]);
  for (const w of [0, -5, 1e9, "a", null]) assert.ok(B.normaliseBoard({ outline: { w, h: w } }).outline.w <= B.MAX_BOARD && B.normaliseBoard({ outline: { w, h: w } }).outline.h > 0, `outline ${w}`);
  assert.deepEqual(B.normaliseBoard([1, 2]).parts, {});
  // what goes is told
  assert.equal(B.leftOut({ ...good, parts: { ...good.parts, c: { ref: "R2", x: "left", y: 1 } }, tracks: [null, null], vias: [...good.vias, null], outline: { w: -1, h: 5 } }), "the footprint of R2; 2 tracks; 1 via; the board's size");
  assert.deepEqual([B.leftOut([1]), B.leftOut(undefined), B.leftOut(good)], ["the whole board", "", ""]);
  // every board of the gallery comes through untouched
  const dir = new URL("../examples/", import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith(".json"))) {
    const b = JSON.parse(readFileSync(new URL(f, dir), "utf8")).board; if (!b) continue;
    assert.equal(B.leftOut(b), "", `${f}: nothing left out`);
    const m = B.normaliseBoard(JSON.parse(JSON.stringify(b)));
    for (const k of ["parts", "tracks", "vias", "holes", "texts", "zones"]) assert.deepEqual(m[k], b[k] || (k === "parts" ? {} : []), `${f} ${k}`);
    assert.deepEqual([m.outline.w, m.outline.h], [b.outline.w, b.outline.h], f);
  }
});
