// Find part numbers (bom-find.js): a BOM line's query, and DigiKey's real answers
// (tests/fixtures/digikey, saved from its keyword search) read, filtered and ranked.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = { console, localStorage: { getItem: () => null, setItem() {} } }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ["mpn.js", "mpn-online.js", "bom.js", "bom-find.js"]) vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), ctx, { filename: f });
const { BomFind: F, PartSearch } = ctx;
const fx = n => JSON.parse(readFileSync(new URL(`./fixtures/digikey/${n}.json`, import.meta.url), "utf8")).Products;
const best = (n, line, qty = 4) => { const q = F.query(line); return { q, r: F.rank(fx(n), q, qty) }; };

test("numbers in DigiKey's words", () => {
  assert.equal(F.num("100 kOhms", "Ω"), 1e5);
  assert.equal(F.num("1.5 kOhms", "Ω"), 1500);
  assert.equal(F.num("0.1 µF", "F"), 1e-7);
  assert.equal(F.num("470 pF", "F"), 4.7e-10);
  assert.equal(F.num("0.25W, 1/4W", "W"), 0.25);
  assert.equal(F.num("1/2W", "W"), 0.5);
  assert.equal(F.num("400VDC", "V"), 400);
  assert.equal(F.num("±1%", "%"), 1);
  assert.equal(F.capText(1e-7), "0.1UF");
  assert.equal(F.capText(4.7e-11), "47PF");
  assert.equal(F.ohmsText(1500), "1.5K");
});

test("a line becomes a parametric query", () => {
  assert.equal(F.query({ type: "resistor", params: { r: 1e5 }, pw: 0.05 }).keywords, "RES 100K OHM 1/4W AXIAL");
  assert.equal(F.query({ type: "resistor", params: { r: 1e5 }, pw: 0.2 }).keywords, "RES 100K OHM 1/2W AXIAL", "twice the simulated dissipation");
  assert.equal(F.query({ type: "resistor", params: { r: 1500 }, fp: "CHIP-0805", smd: "0805" }).keywords, "RES 1.5K OHM 0805");
  assert.equal(F.query({ type: "electrolytic", params: { c: 47e-6 }, rating: "450 V" }).keywords, "CAP ALUM 47UF 450V RADIAL");
  assert.equal(F.query({ type: "capacitor", params: { c: 1e-7 }, rating: "400 V" }).keywords, "CAP FILM 0.1UF 400V RADIAL");
  assert.equal(F.query({ type: "capacitor", params: { c: 1e-7 }, rating: "50 V", fp: "CHIP-0603", smd: "0603" }).keywords, "CAP CER 0.1UF 50V 0603");
  assert.equal(F.query({ type: "pot", params: { r: 1e5, taper: "log" } }).keywords, "ROTARY POTENTIOMETER 100K LOG PANEL MOUNT");
  assert.deepEqual(F.query({ type: "inductor", params: {}, value: "Hammond 193J, 10H" }).need.model, "193J");
  assert.ok(F.query({ type: "tube", params: {}, value: "12AX7" }).skip);
});

test("resistors: the value, the rating and the mounting", () => {
  const { r } = best("res-100k-axial", { type: "resistor", params: { r: 1e5 }, pw: 0.05 });
  assert.ok(r.length >= 10);
  assert.ok(r.every(c => c.f.r === 1e5 && c.f.mount === "tht" && c.f.w >= 0.1));
  assert.equal(r[0].f.status, "Active");
  // trimmers come back for "100K OHM 1/2W through hole resistor": none is offered for a resistor
  const t = best("res-470k-half", { type: "resistor", params: { r: 1e5, w: 0.5 } }).r;
  assert.equal(F.rank(fx("res-470k-half").filter(p => /Trimmer/.test(JSON.stringify(p.Category))), F.query({ type: "resistor", params: { r: 1e5, w: 0.5 } }), 1).length, 0);
  assert.ok(t.every(c => c.f.w >= 0.5));
  // a chip on the board: only that size
  const s = best("res-1k5-0805", { type: "resistor", params: { r: 1500 }, fp: "CHIP-0805", smd: "0805" }).r;
  assert.ok(s.length && s.every(c => c.f.size === "0805" && c.f.mount === "smd"));
});

test("capacitors: the DC voltage rating at or above what is needed", () => {
  const { r } = best("cap-alu-47u-450v", { type: "electrolytic", params: { c: 47e-6 }, rating: "450 V" });
  assert.ok(r.length && r.every(c => c.f.c === 47e-6 && c.f.v >= 450));
  // a film capacitor rated 400 V DC / 200 V AC is read at 400 V
  const f = best("cap-film-100n-400v", { type: "capacitor", params: { c: 1e-7 }, rating: "400 V" }).r;
  assert.ok(f.length >= 10 && f.every(c => c.f.v >= 400));
  assert.equal(PartSearch.specsOf(fx("cap-film-100n-400v")[0]).voltage, "400V", "Look up reads the DC rating too");
  // a part sold only by the reel says so and loses to one sold in small amounts
  assert.ok(f.some(c => c.why.some(w => /^sold from/.test(w[1]))));
});

test("parts by number: the same part, its package, and lifecycle first", () => {
  const d = best("1n4007", { type: "diode", params: {}, value: "1N4007", fp: "DIODE-10.16" }).r;
  assert.ok(d[0].f.mount === "tht", `${d[0].f.mpn} is through-hole`);
  const m = best("irf540n", { type: "nmos", params: {}, value: "IRF540N", fp: "TO-220-GDS" }).r;
  assert.equal(m[0].f.mpn, "IRF540NPBF");
  assert.ok(m.findIndex(c => c.f.status === "Obsolete") > m.findIndex(c => c.f.status === "Active"));
  const h = best("hammond-1608", { type: "opt_pp", params: {}, value: "Hammond 1608" }).r;
  assert.equal(h[0].f.mpn, "1608", "the transformer, not the rack parts the search also finds");
  // DigiKey leaves the stock out of some products: not given, never 'none'
  assert.equal(PartSearch.pricingOf({ ProductVariations: [{ StandardPricing: [{ BreakQuantity: 1, UnitPrice: 1 }], PackageType: { Name: "Bulk" } }] }).stock, null);
});

test("pots: a rotary pot of the right taper, never a digital one", () => {
  const { r } = best("pot-100k-log", { type: "pot", params: { r: 1e5, taper: "log" } });
  assert.ok(r.every(c => !/Digital/i.test(c.f.category)));
});

// LCSC (JLCPCB's stock) through jlcsearch: its real answers (tests/fixtures/jlcsearch)
const jx = n => { const j = JSON.parse(readFileSync(new URL(`./fixtures/jlcsearch/${n}.json`, import.meta.url), "utf8")); return j.components || j.resistors || j.capacitors; };
const lc = (n, line, qty = 4, mpn) => { const q = F.query(line); return { q, r: F.rankLcsc(jx(n), q, qty, mpn), s: F.lcscQueries(q, mpn) }; };

test("LCSC: a line's searches at jlcsearch", () => {
  const kw = (line, mpn) => [...F.lcscQueries(F.query(line), mpn).map(s => s.path + " " + s.kw)];
  assert.deepEqual(kw({ type: "resistor", params: { r: 1e5 }, fp: "AXIAL-0.4" }), ["api/search 100k Through Hole Resistors"]);
  assert.deepEqual(kw({ type: "resistor", params: { r: 1500 }, smd: "0805" }), ["resistors/list.json 1.5kΩ 0805"]);
  assert.deepEqual(kw({ type: "electrolytic", params: { c: 47e-6, v: 450 } }), ["api/search 47uF 450V", "api/search 47uF Aluminum Electrolytic"]);
  assert.deepEqual(kw({ type: "capacitor", params: { c: 1e-7, v: 25 }, smd: "0603" }), ["capacitors/list.json 100nF 0603"]);
  assert.deepEqual(kw({ type: "resistor", params: { r: 1e5 } }, "MFR-25FRF52-100K"), ["api/search MFR-25FRF52-100K", "api/search 100k Through Hole Resistors"], "the very part first");
  assert.deepEqual(kw({ type: "tube", value: "EL34" }), []);
});

test("LCSC: rows read and ranked like DigiKey's", () => {
  const f = F.lcscFacts(jx("res-100k-tht").find(r => r.lcsc === 2903229));
  assert.equal(f.lcsc, "C2903229"); assert.equal(f.r, 1e5); assert.equal(f.w, 0.25); assert.equal(f.mount, "tht"); assert.equal(f.status, null);
  assert.match(f.url, /lcsc\.com\/product-detail\/C2903229\.html$/);
  let { r } = lc("res-100k-tht", { type: "resistor", params: { r: 1e5 }, fp: "AXIAL-0.4", pw: 0.01 });
  assert.equal(r[0].f.lcsc, "C2903229", "¼ W, the cheapest that fits");
  ({ r } = lc("res-1k5-0805", { type: "resistor", params: { r: 1500 }, smd: "0805" }, 10));
  assert.ok(r.length > 10 && r.every(c => c.f.size === "0805" && c.f.r === 1500));
  ({ r } = lc("cap-alu-47u-450v", { type: "electrolytic", params: { c: 47e-6, v: 450 } }, 2));
  assert.ok(r.length && r.every(c => c.f.c === 47e-6 && c.f.v >= 450 && c.f.mount === "tht"), "47 µF, 450 V or more, leaded");
  ({ r } = lc("cap-alu-100u-63v", { type: "electrolytic", params: { c: 1e-4, v: 50 } }, 2));
  assert.ok(r.length && r.every(c => c.f.v >= 50) && r[0].f.stock > 1000);
  ({ r } = lc("cap-100n-0603", { type: "capacitor", params: { c: 1e-7, v: 25 }, smd: "0603" }, 10));
  assert.ok(r.length && r.every(c => c.f.v >= 25 && /Ceramic|MLCC/.test(c.f.category)), "a feed-through or 6.3 V part is dropped");
  ({ r } = lc("film-100n-630v", { type: "capacitor", params: { c: 1e-7, v: 400 }, fp: "FILM-15" }, 2));
  assert.equal(r.length, 1); assert.match(r[0].f.category, /Film/);
  ({ r } = lc("pot-100k", { type: "pot", params: { r: 1e5, taper: "log" } }, 1));
  assert.equal(r.length, 0, "digital pots, trimmers and multi-turn pots are not a volume pot");
  ({ r } = lc("pn-1n4007", { type: "diode", value: "1N4007", fp: "DO-41" }, 4));
  assert.equal(r[0].f.pkg, "DO-41", "the board's package first");
});

test("LCSC: the very part the line names comes first", () => {
  const { r } = lc("mpn-mf14w", { type: "resistor", params: { r: 1e5 } }, 4, "MF1/4W-100K±1%-OT52");
  assert.equal(r[0].f.lcsc, "C2903229"); assert.ok(r[0].same); assert.match(r[0].why[0][1], /the same part/);
});

test("LCSC: the search tries the next words, and says when jlcsearch fails", async () => {
  const urls = [], ok = b => ({ ok: true, status: 200, json: async () => b });
  let out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "MFR-25FRF52-100K", { fetch: async u => { urls.push(u); return ok(/Through/.test(decodeURIComponent(u)) ? { components: jx("res-100k-tht") } : { components: [] }); } });
  assert.equal(urls.length, 2); assert.match(urls[0], /^https:\/\/jlcsearch\.tscircuit\.com\/api\/search\?q=MFR-25FRF52-100K/);
  assert.equal(out.cands[0].f.lcsc, "C2903229"); assert.equal(out.kw, "100k Through Hole Resistors");
  let n = 0;
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: 0, fetch: async () => { n++; return { ok: false, status: 503, json: async () => ({ error: "Database temporarily busy" }) }; } });
  assert.equal(n, 4, "asked again three times"); assert.match(out.err, /busy/);
});

test("LCSC: #407's checks: package names, safety caps, Y5V, another maker", () => {
  const q = F.query({ type: "opamp", value: "NE5532", smd: "SO-8" });
  const rows = [{ lcsc: 7426, mfr: "NE5532DR", package: "SOIC-8", stock: 5000, price: 0.2, description: "Dual Op Amp SOIC-8 Operational Amplifier ROHS" }];
  const r = F.rankLcsc(rows, Object.assign({}, q, { need: Object.assign({}, q.need, { pkg: "SO-8" }) }), 4, "");
  assert.ok(r.length && r[0].why.some(w => w[0] && /as on the board/.test(w[1])), "SO-8 on the board is SOIC-8 at LCSC");
  const film = F.rankLcsc([{ lcsc: 1, mfr: "X", package: "插件,P=15mm", stock: 9999, price: 0.1, description: "100nF 310V X2 ±10% 插件,P=15mm Safety Capacitors Film ROHS" }], F.query({ type: "capacitor", params: { c: 1e-7, v: 250 }, fp: "FILM-15" }), 2, "");
  assert.equal(film.length, 0, "an X2 safety capacitor is not a film line's part");
  const cer = F.rankLcsc([{ lcsc: 2, mfr: "A", package: "0603", stock: 9999, price: 0.001, description: "100nF 50V Y5V ±20% 0603 Multilayer Ceramic Capacitors MLCC - SMD/SMT ROHS" }, { lcsc: 3, mfr: "B", package: "0603", stock: 9999, price: 0.002, description: "100nF 50V X7R ±10% 0603 Multilayer Ceramic Capacitors MLCC - SMD/SMT ROHS" }], F.query({ type: "capacitor", params: { c: 1e-7, v: 25 }, smd: "0603" }), 10, "");
  assert.equal(cer[0].f.mpn, "B", "X7R before a cheaper Y5V");
  const other = F.rankLcsc(jx("res-100k-tht"), F.query({ type: "resistor", params: { r: 1e5 }, fp: "AXIAL-0.4" }), 4, "CF14JT100K");
  assert.ok(other.length && other.every(c => !c.same && /another maker/.test(c.why[0][1])), "the line's own number is not stocked: said so");
});
