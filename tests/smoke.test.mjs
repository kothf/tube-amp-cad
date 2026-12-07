/* Every part in the library simulates (3.338.0): each parts-panel item, model and valve (tests/library-parts.mjs)
   alone in a small circuit, every pin through 100 kΩ to 0, +5 or +12 V, solves with no error and no NaN, so a part
   added later is run at least once. The field tests and each part's own tests check what it does (node --test). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { variants } from "./library-parts.mjs";
for (const f of ["tube-db.js", "sim-digital.js", "sim-chips.js", "sim-engine.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "rf-math.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const L = globalThis.CadLib, E = globalThis.TubeSimEngine;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const dflt = (type, params) => Object.assign({}, L.LIB[type].defaults, params);

test("every part in the library solves in a small circuit, with no error and no NaN", () => {
  const bad = []; let n = 0;
  for (const it of variants(L)) {
    const def = L.LIB[it.type], c = { id: "X", type: it.type, label: (def.prefix || "X") + "1", params: it.params };
    if (!def.build) continue;   // a drawing aid: frame, note, sheet symbol, the remote's keypad
    let pins; try { pins = def.pins(c); } catch (e) { bad.push(`${it.what}: pins threw ${e.message}`); continue; }
    if (!pins.length) continue;
    const els = [], node = {}; let nn = 2;
    try {
      L.LIB.vdc.build({ id: "V1", type: "vdc", label: "", params: dflt("vdc", { v: 12 }) }, k => (k === "+" ? 1 : 0), () => ++nn, els);
      L.LIB.vdc.build({ id: "V2", type: "vdc", label: "", params: dflt("vdc", { v: 5 }) }, k => (k === "+" ? 2 : 0), () => ++nn, els);
      pins.forEach((p, i) => { node[p.id] = ++nn; L.LIB.resistor.build({ id: "R" + i, type: "resistor", label: "", params: dflt("resistor", { r: 1e5 }) }, k => (k === "1" ? node[p.id] : [0, 2, 1][i % 3]), () => ++nn, els); });
      def.build(c, k => node[k] ?? 0, () => ++nn, els);
    } catch (e) { bad.push(`${it.what}: building its model threw ${e.message}`); continue; }
    let r; try { r = E.simulate({ nodeCount: nn + 1, elements: els }, { budgetMs: 4000 }); } catch (e) { bad.push(`${it.what}: the simulation threw ${e.message}`); continue; }
    n++;
    if (!r.ok) bad.push(`${it.what}: ${r.error}`);
    else if (!r.dc || [...r.dc.nodes].some(x => !Number.isFinite(x))) bad.push(`${it.what}: a node voltage is not a number`);
  }
  assert.ok(n > 1500, `${n} parts simulated`);
  assert.equal(bad.length, 0, `${bad.length} parts fail\n${bad.slice(0, 40).join("\n")}`);
});
