#!/usr/bin/env node
/**
 * Builds sch-motifs.js: how the stages of hand-drawn schematics are drawn (sch-learn.js), the
 * library the AI's drawings copy (sch-layout.js). Learned from the examples, and from redrawn
 * circuits when EXTRA names a JSON file of their drawings.
 *
 *   node scripts/build-sch-motifs.mjs                     # the examples
 *   EXTRA=path/drawn.json node scripts/build-sch-motifs.mjs
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

const root = new URL("../", import.meta.url);
globalThis.window = globalThis;
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "sch-learn.js"]) runInThisContext(readFileSync(new URL(f, root), "utf8"), { filename: f });
const { SchLearn } = globalThis;

const lib = [];
const ex = readdirSync(new URL("examples/", root)).filter(f => f.endsWith(".json")).sort();
ex.forEach(f => lib.push(...SchLearn.learn(JSON.parse(readFileSync(new URL("examples/" + f, root), "utf8")))));
const fromExamples = lib.length;

// redrawn published circuits: a JSON list of drawings ({ name, comps, wires }), each drawn by the
// app itself with its parts where the original has them (the redraws are not part of the app, only
// what is learned from them)
if (process.env.EXTRA) JSON.parse(readFileSync(process.env.EXTRA, "utf8")).forEach(d => lib.push(...SchLearn.learn(d)));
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
