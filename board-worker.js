/* Runs the Board window's heavy placement and routing steps (board-place.js, board-pathfinder.js) off the page, so the
   window keeps drawing and answering while Route & nudge thinks.
   Message in:  { seq, fn, board, model, conn, rats, netlist, hv, amps, opts }   fn: "exact", "bridge", "access", …
                (one message, so model.pads and conn.items keep sharing their pads)
   Message out: { seq, result } or { seq, error }; the grid router also sends { seq, progress } after each pass */
const V = self.location.search;   // same ?v= as the page, so caches never mix versions
importScripts("tube-db.js" + V, "spice-model.js" + V, "spice-net.js" + V, "mcu-boards.js" + V, "sim-lcd.js" + V, "sim-engine.js" + V, "cad-components.js" + V, "mpn.js" + V, "board-outline.js" + V, "board-core.js" + V, "board-hs.js" + V, "board-sat.js" + V, "board-place.js" + V, "board-pathfinder.js" + V);

// the grid router's search as WebAssembly (board-router.wasm); without it the JavaScript does the same work
const routerReady = fetch("board-router.wasm" + V).then(r => (r.ok ? r.arrayBuffer() : null))
  .then(b => (b ? BoardPathfinder.loadWasm(new Uint8Array(b)) : false)).catch(() => false);

const FNS = new Set(["exact", "bridge", "escape", "passage", "access", "smooth", "design", "pathfinder"]);
// (messages wait for the module once, in the order they came)
self.onmessage = e => { routerReady.then(() => run(e)); };
function run(e) {
  const { seq, fn, board, model, conn, rats, netlist, hv, amps, opts } = e.data;
  try {
    if (!FNS.has(fn)) throw new Error(`no step ${fn}`);
    const clr = BoardCore.clearanceRules(board, model, hv, netlist);
    const o = Object.assign({}, opts, { clr, hv, amps, netlist, conn });
    if (fn === "pathfinder") o.progress = p => self.postMessage({ seq, progress: p });   // how the passes go, while it runs
    self.postMessage({ seq, result: fn === "pathfinder" ? BoardPathfinder.route(board, model, conn, o) : BoardPlace[fn](board, model, conn, rats, o) });
  } catch (err) {
    self.postMessage({ seq, error: String(err && err.message ? err.message : err) });
  }
}
