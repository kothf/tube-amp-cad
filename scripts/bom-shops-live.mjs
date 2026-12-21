// Find part numbers against the real shops (a developer's check, not a test): each through-hole BOM
// line below is searched as the BOM's Find does, on DigiKey (DIGIKEY_CLIENT_ID / DIGIKEY_CLIENT_SECRET),
// Mouser (MOUSER_KEY, or a file named by MOUSER_KEY_FILE) and LCSC (jlcsearch, no key), and each
// shop's best is printed. Keys come from the environment and are never printed.
//   node scripts/bom-shops-live.mjs [--save dir] [--only text]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";
const arg = k => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : "");
const save = arg("--save"), only = arg("--only");
if (save) mkdirSync(save, { recursive: true });
const id = process.env.DIGIKEY_CLIENT_ID, secret = process.env.DIGIKEY_CLIENT_SECRET;
const mkey = process.env.MOUSER_KEY || (process.env.MOUSER_KEY_FILE ? readFileSync(process.env.MOUSER_KEY_FILE, "utf8").trim() : "");
const store = { tubecad_digikey: id ? JSON.stringify({ clientId: id, clientSecret: secret, currency: "USD" }) : null, tubecad_mouser: mkey || null };
const ctx = { console, URLSearchParams, setTimeout, localStorage: { getItem: k => store[k] || null, setItem() {}, removeItem() {} } };
const saved = [];
ctx.fetch = async (u, o) => { const r = await fetch(u, o); if (!save) return r; const t = await r.text(); saved.push({ u: String(u).replace(/apiKey=[^&]+/, "apiKey=…"), body: o && o.body, status: r.status, t }); return new Response(t, { status: r.status, headers: r.headers }); };
ctx.window = ctx; vm.createContext(ctx);
const dir = new URL("..", import.meta.url);
for (const f of ["mpn.js", "mpn-online.js", "bom.js", "bom-find.js"]) vm.runInContext(readFileSync(new URL(f, dir), "utf8"), ctx, { filename: f });
const { BomFind, PartSearch, MouserSearch } = ctx;
const R = (r, w, fp = "AXIAL-0.4") => ({ type: "resistor", params: { r, w }, fp });
const C = (c, v, fp = "RADIAL-5", type = "capacitor") => ({ type, params: { c }, rating: v + " V", fp });
export const LINES = [
  ["470 kΩ ½ W grid leak", R(4.7e5, 0.5)], ["100 kΩ 1 W plate", R(1e5, 1)], ["1.5 kΩ ½ W cathode", R(1500, 0.5)],
  ["1 MΩ ¼ W", R(1e6, 0.25)], ["47 kΩ 2 W dropping", R(4.7e4, 2)], ["10 kΩ 3 W", R(1e4, 3)], ["220 Ω 5 W", R(220, 5)],
  ["68 kΩ ¼ W", R(6.8e4, 0.25)], ["100 Ω 1 W screen stopper", R(100, 1)],
  ["22 µF 500 V", C(22e-6, 500, "RADIAL-D10-P5", "electrolytic")], ["47 µF 450 V", C(47e-6, 450, "RADIAL-D16-P7.5", "electrolytic")],
  ["100 µF 450 V", C(1e-4, 450, "RADIAL-D18-P7.5", "electrolytic")], ["10 µF 25 V", C(1e-5, 25, "RADIAL-D5-P2", "electrolytic")],
  ["220 µF 63 V", C(2.2e-4, 63, "RADIAL-D10-P5", "electrolytic")], ["22 µF 50 V", C(2.2e-5, 50, "RADIAL-D5-P2", "electrolytic")],
  ["22 nF 630 V film", C(2.2e-8, 630, "BOX-15")], ["47 nF 630 V film", C(4.7e-8, 630, "BOX-15")], ["100 nF 400 V film", C(1e-7, 400, "BOX-15")],
  ["220 nF 400 V film", C(2.2e-7, 400, "BOX-15")], ["4.7 nF 630 V film", C(4.7e-9, 630, "BOX-10")], ["1 µF 250 V film", C(1e-6, 250, "BOX-22.5")],
  ["47 pF 500 V", C(4.7e-11, 500, "DISC-5.08")], ["100 pF 500 V", C(1e-10, 500, "DISC-5.08")], ["470 pF 1 kV", C(4.7e-10, 1000, "DISC-5.08")],
  ["1 MΩ log pot", { type: "pot", params: { r: 1e6, taper: "log" } }], ["250 kΩ lin pot", { type: "pot", params: { r: 2.5e5, taper: "lin" } }],
  ["1N4007", { type: "diode", params: {}, value: "1N4007", fp: "DO-41" }], ["UF4007", { type: "diode", params: {}, value: "UF4007", fp: "DO-41" }],
  ["1N5408", { type: "diode", params: {}, value: "1N5408", fp: "DO-201" }], ["MPSA42", { type: "npn", params: {}, value: "MPSA42", fp: "TO-92-EBC" }],
  ["BC550C", { type: "npn", params: {}, value: "BC550C", fp: "TO-92-CBE" }], ["2N5457", { type: "njf", params: {}, value: "2N5457", fp: "TO-92-DSG" }],
  ["IRF820", { type: "nmos", params: {}, value: "IRF820", fp: "TO-220-GDS" }], ["LM317T", { type: "reg", params: {}, value: "LM317T", fp: "TO-220-IOA" }],
  ["1N4742A zener", { type: "zener", params: {}, value: "1N4742A", fp: "DO-41" }]
];
const sel = LINES.filter(([n]) => !only || n.includes(only)), qty = 2, res = [];
const show = c => (c ? `${c.f.mpn} ${c.f.pkg ? "[" + c.f.pkg + "] " : ""}${c.cost ? (c.cost.unit || 0).toFixed(3) : "-"} st ${c.f.stock}` : "");
for (const [name, line] of sel) {
  const q = BomFind.query(line), out = { name };
  if (id && !q.skip) { try { let p = await PartSearch.search(q.keywords, null, { inStock: true }), c = BomFind.rank(p, q, qty); if (!c.length) c = BomFind.rank(await PartSearch.search(q.keywords), q, qty); out.dk = c.length ? c.length + " · " + show(c[0]) : "NONE"; } catch (e) { out.dk = "ERR " + e.message; } }
  if (mkey && !q.skip) { try { const kw = BomFind.mouserKeywords(q); const c = kw ? BomFind.rankMouser(await MouserSearch.byKeyword(kw), q, qty, "") : []; out.mo = (c.length ? c.length + " · " + show(c[0]) : "NONE") + `  «${kw}»`; } catch (e) { out.mo = "ERR " + e.message; } }
  { const l = await BomFind.lcscSearch(q.skip ? null : q, qty, "", {}); out.lc = l.cands ? l.cands.length + " · " + (l.cands[0].same ? "" : "") + show(l.cands[0]) : l.skip ? "skip" : l.err ? "ERR " + l.err : "NONE"; }
  console.log(`\n${name}${q.skip ? " (skip: " + q.skip + ")" : ""}\n  DK ${out.dk || "-"}\n  MO ${out.mo || "-"}\n  LC ${out.lc}`);
  res.push(out);
  if (save) { writeFileSync(`${save}/${name.replace(/\W+/g, "-")}.json`, JSON.stringify(saved.splice(0), null, 1)); }
}
const cnt = k => res.filter(r => r[k] && !/^(NONE|ERR|skip|-)/.test(r[k])).length;
console.log(`\nfound: DigiKey ${cnt("dk")}, Mouser ${cnt("mo")}, LCSC ${cnt("lc")} of ${res.length}`);
