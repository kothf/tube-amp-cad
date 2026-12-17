// Find LCSC numbers against the real jlcsearch API (a developer's check, not a test): each BOM line
// below goes through BomFind.lcscQuery, jlcsearch.tscircuit.com and BomFind.lcscRank, as the BOM's
// Find LCSC numbers does, and the best three are printed with their reasons. No key is needed.
//   node scripts/bom-lcsc-live.mjs [--save dir]   (--save writes each answer as JSON, named by its search)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";
const save = process.argv.includes("--save") ? process.argv[process.argv.indexOf("--save") + 1] : "";
if (save) mkdirSync(save, { recursive: true });
const ctx = { console, fetch, setTimeout, URLSearchParams, localStorage: { getItem: () => null, setItem() {} } }; ctx.window = ctx; vm.createContext(ctx);
const dir = new URL("..", import.meta.url);
for (const f of ["mpn.js", "mpn-online.js", "bom.js", "bom-find.js"]) vm.runInContext(readFileSync(new URL(f, dir), "utf8"), ctx, { filename: f });
const { BomFind } = ctx;
const LINES = [
  ["100 kΩ resistor, through-hole", { type: "resistor", params: { r: 1e5 }, pw: 0.05 }],
  ["1.5 kΩ 0805", { type: "resistor", params: { r: 1500 }, fp: "CHIP-0805", smd: "0805", pw: 0.02 }],
  ["1 MΩ ½ W resistor", { type: "resistor", params: { r: 1e6, w: 0.5 } }],
  ["47 µF 450 V electrolytic", { type: "electrolytic", params: { c: 47e-6 }, rating: "450 V" }],
  ["220 µF 63 V electrolytic", { type: "electrolytic", params: { c: 220e-6 }, rating: "63 V" }],
  ["100 nF 630 V film", { type: "capacitor", params: { c: 100e-9 }, rating: "630 V" }],
  ["22 nF 630 V film", { type: "capacitor", params: { c: 22e-9 }, rating: "630 V" }],
  ["100 nF 50 V 0603 ceramic", { type: "capacitor", params: { c: 100e-9 }, rating: "50 V", fp: "CHIP-0603", smd: "0603" }],
  ["47 pF ceramic", { type: "capacitor", params: { c: 47e-12 }, rating: "50 V" }],
  ["1N4007, axial", { type: "diode", params: {}, value: "1N4007", fp: "DIODE-10.16" }],
  ["TL072, SOIC", { type: "opamp", params: {}, value: "TL072", fp: "SOIC-8", smd: "SOIC-8" }],
  ["NE5532DR by number", { type: "opamp", params: {}, value: "NE5532", partno: "NE5532DR", fp: "SOIC-8", smd: "SOIC-8" }],
  ["RC0805FR-071K5L by number", { type: "resistor", params: { r: 1500 }, partno: "RC0805FR-071K5L", fp: "CHIP-0805", smd: "0805" }],
  ["100 kΩ log pot", { type: "pot", params: { r: 1e5, taper: "log" } }],
  ["12AX7", { type: "tube", params: {}, value: "12AX7" }]
];
const f0 = ctx.fetch;
let fit = 0, n = 0;
for (const [name, line] of LINES) {
  const q = BomFind.lcscQuery(line);
  if (q.skip) { console.log(`\n${name}: not searched (${q.skip})`); continue; }
  n++;
  const f = async (url, o) => { const r = await f0(url, o); if (save && r.ok) { const t = await r.clone().text(); writeFileSync(`${save}/${decodeURIComponent(url.replace(BomFind.JLC, "")).replace(/[^\w.Ωµ]+/g, "-").replace(/^-|-$/g, "")}.json`, t); } return r; };
  const res = await BomFind.lcscFind(line, 4, f);
  if (res.cands.length) fit++;
  console.log(`\n${name}: “${res.words}” (${res.by || "nothing"}) -> ${res.cands.length} fit`);
  res.cands.slice(0, 3).forEach(c => console.log(`  ${c.score.toFixed(1).padStart(5)}  ${c.f.lcsc} ${c.f.mpn} | ${c.f.pkg} | ${c.f.price ? "$" + c.f.price : "no price"}\n         ${c.why.map(w => (w[0] ? "" : "⚠ ") + w[1]).join("; ")}`));
}
console.log(`\n${fit} of ${n} searched lines found LCSC parts that fit`);
