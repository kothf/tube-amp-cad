// Find part numbers against the real DigiKey API (a developer's check, not a test): each BOM line
// below goes through BomFind.query, PartSearch.search (in stock first, then any) and BomFind.rank,
// as the BOM's Find part numbers does, and the best three are printed with their reasons.
// DIGIKEY_CLIENT_ID and DIGIKEY_CLIENT_SECRET come from the environment and are never printed.
//   node scripts/bom-find-live.mjs [--save dir]   (--save writes each search's answer as JSON)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";
const id = process.env.DIGIKEY_CLIENT_ID, secret = process.env.DIGIKEY_CLIENT_SECRET;
if (!id || !secret) { console.error("Set DIGIKEY_CLIENT_ID and DIGIKEY_CLIENT_SECRET"); process.exit(1); }
const save = process.argv.includes("--save") ? process.argv[process.argv.indexOf("--save") + 1] : "";
if (save) mkdirSync(save, { recursive: true });
const store = { tubecad_digikey: JSON.stringify({ clientId: id, clientSecret: secret, currency: "USD" }) };
const ctx = { console, fetch, URLSearchParams, localStorage: { getItem: k => store[k] || null, setItem() {} } }; ctx.window = ctx; vm.createContext(ctx);
const dir = new URL("..", import.meta.url);
for (const f of ["mpn.js", "mpn-online.js", "bom.js", "bom-find.js"]) vm.runInContext(readFileSync(new URL(f, dir), "utf8"), ctx, { filename: f });
const { BomFind, PartSearch } = ctx;
const LINES = [
  ["100 kΩ resistor, 0.1 W simulated", { type: "resistor", params: { r: 1e5 }, pw: 0.05 }],
  ["1 MΩ ½ W resistor", { type: "resistor", params: { r: 1e6, w: 0.5 } }],
  ["220 Ω 2 W resistor", { type: "resistor", params: { r: 220, w: 2 } }],
  ["1.5 kΩ 0805", { type: "resistor", params: { r: 1500 }, fp: "CHIP-0805", smd: "0805", pw: 0.02 }],
  ["47 µF 450 V electrolytic", { type: "electrolytic", params: { c: 47e-6 }, rating: "450 V" }],
  ["100 µF 25 V electrolytic", { type: "electrolytic", params: { c: 100e-6 }, rating: "25 V" }],
  ["220 µF 63 V electrolytic", { type: "electrolytic", params: { c: 220e-6 }, rating: "63 V" }],
  ["100 nF 400 V film", { type: "capacitor", params: { c: 100e-9 }, rating: "400 V" }],
  ["22 nF 630 V film", { type: "capacitor", params: { c: 22e-9 }, rating: "630 V" }],
  ["100 nF 50 V 0603 ceramic", { type: "capacitor", params: { c: 100e-9 }, rating: "50 V", fp: "CHIP-0603", smd: "0603" }],
  ["47 pF ceramic", { type: "capacitor", params: { c: 47e-12 }, rating: "50 V" }],
  ["100 kΩ log pot", { type: "pot", params: { r: 1e5, taper: "log" } }],
  ["10 kΩ linear pot", { type: "pot", params: { r: 1e4, taper: "lin" } }],
  ["2 kΩ SMD trimmer (TC33)", { type: "pot", params: { r: 2e3, taper: "lin" }, fp: "TRIM-TC33", smd: "TC33" }],
  ["BD139 on a SOT-223 footprint", { type: "bjt", value: "BD139", params: {}, smd: "SOT-223" }],
  ["BC547", { type: "npn", params: {}, value: "BC547", fp: "TO-92-EBC" }],
  ["2N3904", { type: "npn", params: {}, value: "2N3904", fp: "TO-92-EBC" }],
  ["1N4007", { type: "diode", params: {}, value: "1N4007", fp: "DIODE-10.16" }],
  ["IRF540N", { type: "nmos", params: {}, value: "IRF540N", fp: "TO-220-GDS" }],
  ["LM317T", { type: "reg", params: {}, value: "LM317T", fp: "TO-220-IOA" }],
  ["Hammond 1608", { type: "opt_pp", params: {}, value: "Hammond 1608" }],
  ["Hammond 125ESE", { type: "opt_cat", params: {}, value: "Hammond 125ESE" }],
  ["Hammond 193J choke", { type: "inductor", params: {}, value: "Hammond 193J, 10H" }],
  ["12AX7 (skipped)", { type: "tube", params: {}, value: "12AX7" }]
];
let fit = 0;
for (const [name, line] of LINES) {
  const q = BomFind.query(line);
  if (q.skip) { console.log(`\n${name}: not searched (${q.skip})`); continue; }
  let prods = await PartSearch.search(q.keywords, null, { inStock: true }), how = "in stock";
  let cands = BomFind.rank(prods, q, 4);
  if (save) writeFileSync(`${save}/${name.replace(/\W+/g, "-")}.json`, JSON.stringify(prods, null, 1));
  if (!cands.length) { prods = await PartSearch.search(q.keywords); cands = BomFind.rank(prods, q, 4); how = "any"; }
  if (cands.length) fit++;
  console.log(`\n${name}: "${q.keywords}" (${how}) -> ${prods.length} products, ${cands.length} fit`);
  cands.slice(0, 3).forEach(c => console.log(`  ${c.score.toFixed(1).padStart(5)}  ${c.f.mpn} | ${c.f.maker} | ${c.f.category.split(" › ").pop()} | ${c.cost ? "$" + c.cost.unit + " × " + c.cost.buy : "no price"}\n         ${c.why.map(w => (w[0] ? "" : "⚠ ") + w[1]).join("; ")}`));
}
console.log(`\n${fit} of ${LINES.filter(l => !BomFind.query(l[1]).skip).length} searched lines found parts that fit`);
