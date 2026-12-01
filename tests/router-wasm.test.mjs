/**
 * The grid router's search as WebAssembly (wasm/router, Rust, built into board-router.wasm): on real boards it
 * gives exactly the copper the JavaScript search gives, so which one runs never changes a result (node --test).
 * The boards (tests/fixtures/router) are examples 03, 12 and 13, two field-test boards (one with 4 layers) and a
 * test board the router leaves one connection open on; each routed from its locked copper only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInThisContext } from "node:vm";

globalThis.self = globalThis;
for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "cad-components.js", "mpn.js", "board-outline.js", "board-core.js", "board-hs.js", "board-sat.js", "board-place.js", "board-pathfinder.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.BoardCore, PF = globalThis.BoardPathfinder;
const dir = new URL("fixtures/router/", import.meta.url);

function prepare(file) {
  const d = JSON.parse(readFileSync(new URL(file, dir), "utf8")), board = B.normaliseBoard ? (B.normaliseBoard(d.board) || d.board) : d.board;
  board.tracks = board.tracks.filter(t => t.locked); board.vias = board.vias.filter(v => v.locked);
  const nl = B.withHeaters(d.raw, board.rules), hv = B.hvNets(nl.volts, board.rules.hvVolts), model = B.model(board, nl);
  const gg = board.rules.ground === "star" ? B.groundGroups(board, model, nl) : null, star = gg && gg.star ? { pad: gg.star, groupOf: gg.groupOf } : null;
  const conn = B.connectivity(board, model.pads, null, star);
  return { board, model, conn, opts: { clr: B.clearanceRules(board, model, hv, nl), hv, amps: B.netCurrents(nl), netlist: nl, conn, fresh: false, time: 1e9 } };
}
const routed = (file, extra) => { const x = prepare(file), r = PF.route(x.board, x.model, x.conn, Object.assign(x.opts, extra)); return JSON.stringify([r.add, [...r.cut.tracks], [...r.cut.vias], r.open, r.conflicts, r.iters]); };

test("board-router.wasm loads and the router uses it; garbage does not load and the JavaScript takes over", () => {
  assert.equal(PF.loadWasm(new Uint8Array([0, 97, 115, 109, 9, 9])), false);
  assert.equal(PF.engine(), "js");
  assert.equal(PF.loadWasm(readFileSync(new URL("../board-router.wasm", import.meta.url))), true);
  assert.equal(PF.engine(), "wasm");
});

for (const file of readdirSync(dir).filter(f => f.endsWith(".json")).sort()) {
  test(`${file}: the WebAssembly search routes exactly as the JavaScript one`, () => {
    PF.useWasm(false); const js = routed(file);
    PF.useWasm(true); assert.equal(PF.engine(), "wasm"); const wasm = routed(file);
    assert.equal(wasm, js);
    assert.ok(JSON.parse(js)[0].tracks.length > 0, "it routed something");
  });
}

test("a heap too small for the search is laid out bigger and the search run again: same copper", () => {
  const file = "ft-balanced-input-pair.json";
  PF.useWasm(false); const js = routed(file);
  PF.useWasm(true); const small = routed(file, { wasmHeap: 8 });
  assert.equal(small, js);
});
