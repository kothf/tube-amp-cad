/* The whole parts library on the board (3.338.0), every part and every footprint it offers, so a part added
   later is checked too (tests/library-parts.mjs lists them):
   - every schematic pin lands on a pad of each footprint, and no pad joins two nets;
   - saved to a file and opened again, each part on each footprint has the same pads and 3D body;
   - each footprint builds a 3D body, with no broken coordinate, that stands on the board and keeps inside its
     courtyard (a valve's glass and what sits on top of its socket may reach over it, as they do, and so may a panel jack's barrel past the board's edge; node --test). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { variants } from "./library-parts.mjs";
for (const f of ["tube-db.js", "sim-engine.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "mpn.js", "board-outline.js", "board-core.js", "board-fab.js", "board-3d.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const L = globalThis.CadLib, B = globalThis.BoardCore, D3 = globalThis.Board3D;
const report = (what, bad) => assert.equal(bad.length, 0, `${what}: ${bad.length}\n${[...new Set(bad)].slice(0, 40).join("\n")}`);

// each part alone on a board, every pin on a net of its own, then each of its footprints in turn
const placed = [];
for (const it of variants(L)) {
  const def = L.LIB[it.type], c = { id: "p1", type: it.type, label: (def.prefix || "X") + "1", params: it.params, x: 0, y: 0, rot: 0 };
  let pins; try { pins = def.pins(c); } catch (e) { placed.push({ it, err: `pins threw ${e.message}` }); continue; }
  if (!pins.length) continue;
  const netlist = { names: {}, volts: {}, parts: [{ id: "p1", type: it.type, label: c.label, params: it.params, pins: pins.map((p, i) => ({ id: p.id, net: i + 1 })) }] };
  let board, m;
  try { board = B.newBoard(); board.outline = { w: 200, h: 200, r: 0 }; B.sync(board, netlist); m = B.model(board, netlist); } catch (e) { placed.push({ it, err: `board threw ${e.message}` }); continue; }
  const g = m.parts[0]; if (!g) continue;   // not a board part (a probe, a ground symbol)
  for (const fp of [...new Set([...(g.options || []), g.smdFp].filter(f => f && !/^WIRE/.test(f)))]) {
    board.parts[g.key].fp = fp;
    let model; try { model = B.model(board, netlist); } catch (e) { placed.push({ it, fp, err: `threw ${e.message}` }); continue; }
    // saved and opened again: the file is JSON, the board and the part's values read back from it
    let again; try { const nl = JSON.parse(JSON.stringify(netlist)); again = B.model(JSON.parse(JSON.stringify(board)), nl); } catch (e) { again = { err: e.message }; }
    placed.push({ it, fp, pins, model, again });
  }
}

test("every pin of every part lands on a pad of each footprint it offers; no pad joins two nets", () => {
  assert.ok(placed.length > 7000, `${placed.length} part footprints`);
  const bad = [];
  for (const { it, fp, pins, model, err } of placed) {
    if (err) { bad.push(`${it.what}${fp ? " on " + fp : ""}: ${err}`); continue; }
    const on = new Set(model.pads.flatMap(p => p.pins.map(q => q.pin))), miss = pins.filter(p => !on.has(p.id)).map(p => p.id), two = model.pads.filter(p => p.conflict).map(p => p.num);
    if (miss.length) bad.push(`${it.what} on ${fp}: no pad for ${miss.join(", ")}`);
    if (two.length) bad.push(`${it.what} on ${fp}: pads ${two.join(", ")} join two nets`);
  }
  report("pins without a pad", bad);
});

test("every footprint builds a sound 3D body, on the board and inside its courtyard", () => {
  const bad = [];
  for (const { it, fp, model, err } of placed) {
    if (err) continue;
    const g = model.parts[0], fb = g.fp.box, pl = g.place;
    let bodies; try { bodies = D3.partBodies(g, 1.6, {}); } catch (e) { bad.push(`${it.what} on ${fp}: 3D threw ${e.message}`); continue; }
    const all = bodies.flatMap(b => b.verts || []);
    if (!all.length) { bad.push(`${it.what} on ${fp}: no 3D body`); continue; }
    if (all.some(v => v.some(x => !Number.isFinite(x)))) { bad.push(`${it.what} on ${fp}: a broken coordinate in 3D`); continue; }
    const zs = all.map(v => v[2]);
    if (Math.max(...zs) <= 1.65 || Math.min(...zs) < -6) bad.push(`${it.what} on ${fp}: 3D from ${Math.min(...zs).toFixed(1)} to ${Math.max(...zs).toFixed(1)} mm (the board 0–1.6)`);
    // in the courtyard (1 mm to spare): everything but a valve's glass and what stands on top of its socket
    const vs = bodies.filter(b => !b.glass && (g.type !== "tube" || Math.min(...b.verts.map(v => v[2])) < 4)).flatMap(b => b.verts);
    if (!vs.length) continue;
    const xs = vs.map(v => v[0] - pl.x), ys = vs.map(v => -v[1] - pl.y), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    // a panel jack's barrel stands out past its front edge (the board's edge) by design
    const front = /^JACK-(RCA|6\.35)$/.test(fp) ? 10 : 1;
    if (box[0] < fb[0] - 1 || box[1] < fb[1] - 1 || box[2] > fb[2] + 1 || box[3] > fb[3] + front) bad.push(`${it.what} on ${fp}: 3D ${box.map(v => v.toFixed(1))} past its courtyard ${fb.map(v => v.toFixed(1))}`);
  }
  report("3D bodies", bad);
});

test("saved and opened again, every part on every footprint has the same pads and the same 3D body", () => {
  const bad = [];
  const pads = m => JSON.stringify(m.pads.map(p => [p.num, +p.x.toFixed(4), +p.y.toFixed(4), p.pins.map(q => q.pin + ":" + q.net)]));
  const body = m => { try { return JSON.stringify(D3.partBodies(m.parts[0], 1.6, {}).map(b => (b.verts || []).length)); } catch (e) { return "threw " + e.message; } };
  for (const { it, fp, model, again, err } of placed) {
    if (err) continue;
    if (again.err) { bad.push(`${it.what} on ${fp}: opening it again threw ${again.err}`); continue; }
    if (pads(again) !== pads(model)) bad.push(`${it.what} on ${fp}: other pads after opening it again`);
    else if (body(again) !== body(model)) bad.push(`${it.what} on ${fp}: another 3D body after opening it again`);
  }
  report("parts that change when saved", bad);
});
