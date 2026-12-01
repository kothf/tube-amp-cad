#!/usr/bin/env node
/**
 * Builds sch-motifs.js: how the stages of hand-drawn schematics are drawn (sch-learn.js), the
 * library the AI's drawings copy (sch-layout.js). Learned from the examples, and from redrawn
 * circuits when EXTRA names a module of them (see sch-learn.js learnPlaced; the redraws
 * themselves are not part of the app, only what is learned from them).
 *
 *   node scripts/build-sch-motifs.mjs                     # the examples
 *   EXTRA=path/redraws.mjs node scripts/build-sch-motifs.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
globalThis.window = globalThis;
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "sch-learn.js"]) runInThisContext(readFileSync(new URL(f, root), "utf8"), { filename: f });
const { CadLib, SchLearn } = globalThis;
const snap = v => Math.round(v / 10) * 10;

const lib = [];
const ex = readdirSync(new URL("examples/", root)).filter(f => f.endsWith(".json")).sort();
ex.forEach(f => lib.push(...SchLearn.learn(JSON.parse(readFileSync(new URL("examples/" + f, root), "utf8")))));
const fromExamples = lib.length;

// a redrawn picture → placed parts: devices where drawn; a two-pin part turned so that its end on
// the device's net is the end nearer the device's pin, and lined up with that pin when it nearly is
function placeRedraw(c) {
  const LIB = CadLib.LIB, list = [];
  const pinsAt = (p) => SchLearn.pinsOf({ type: p.type, params: Object.assign({}, LIB[p.type].defaults, p.params, p.flip ? { flip: "yes" } : {}), rot: p.rot });
  c.parts.forEach(([ref, type, params, x, y, turn, nets]) => {
    if (!Array.isArray(nets)) list.push({ ref, type, params, x: snap(x * c.s), y: snap(y * c.s), rot: turn === "m" ? 2 : 0, flip: turn === "f" || turn === "m", pins: nets });
  });
  const devPins = [];
  list.forEach(p => pinsAt(p).forEach(q => devPins.push({ net: p.pins[q.id], x: p.x + q.x, y: p.y + q.y })));
  c.parts.forEach(([ref, type, params, x, y, turn, nets]) => {
    if (!Array.isArray(nets)) return;
    const ids = (LIB[type].pins.call ? LIB[type].pins({ type, params: Object.assign({}, LIB[type].defaults, params), x: 0, y: 0, rot: 0 }) : LIB[type].pins).map(q => String(q.id));
    const X = snap(x * c.s), Y = snap(y * c.s);
    let best = null;
    for (const rot of turn === "v" ? [1, 3] : [0, 2]) {
      const p = { ref, type, params, x: X, y: Y, rot, pins: { [ids[0]]: nets[0], [ids[1]]: nets[1] } };
      const ps = pinsAt(p);
      let d = 0, near = null;
      ps.forEach(q => { const dp = devPins.filter(z => z.net === p.pins[q.id]); dp.forEach(z => { const e = Math.abs(z.x - X - q.x) + Math.abs(z.y - Y - q.y); if (!near || e < near.e) near = { e, z, q }; }); });
      d = near ? near.e : 0;
      if (!best || d < best.d) best = { d, p, near };
    }
    const p = best.p, nr = best.near;
    if (nr) {
      const px = p.x + nr.q.x, py = p.y + nr.q.y;
      if (turn === "v" && Math.abs(px - nr.z.x) <= 30) p.x += nr.z.x - px;
      if (turn === "h" && Math.abs(py - nr.z.y) <= 30) p.y += nr.z.y - py;
    }
    list.push(p);
  });
  return list;
}
if (process.env.EXTRA) {
  const extra = (await import(pathToFileURL(process.env.EXTRA).href)).default;
  extra.forEach(c => lib.push(...SchLearn.learnPlaced(placeRedraw(c), c.rails)));
}
const r = v => Math.round(v);
const body = lib.map(m => JSON.stringify({ key: m.key, sats: m.sats.map(s => ({ pin: s.pin, t: s.t, other: s.other, n: s.n.map(r), f: s.f.map(r) })) })).join(",\n");
writeFileSync(new URL("sch-motifs.js", root), `/* How the stages of hand-drawn schematics are drawn: ${lib.length} stages (${fromExamples} from the examples,
   ${lib.length - fromExamples} from redrawn published circuits). Built by scripts/build-sch-motifs.mjs; read by sch-learn.js. */
(function (root) {
  "use strict";
  root.SchMotifs = [
${body}
  ];
})(typeof window !== "undefined" ? window : globalThis);
`);
console.log(`sch-motifs.js: ${lib.length} stages (${fromExamples} from the examples)`);
