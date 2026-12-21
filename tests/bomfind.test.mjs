// Find part numbers (bom-find.js): a BOM line's query, and DigiKey's real answers
// (tests/fixtures/digikey, saved from its keyword search) read, filtered and ranked.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const ctx = { console, localStorage: { getItem: () => null, setItem() {} } }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ["mpn.js", "mpn-online.js", "bom.js", "bom-find.js"]) vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), ctx, { filename: f });
const { BomFind: F, PartSearch } = ctx;
const arr = a => JSON.parse(JSON.stringify(a));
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
  assert.deepEqual(kw({ type: "resistor", params: { r: 1e5 }, fp: "AXIAL-0.4" }), ["api/search 100k Through Hole Resistors", "resistors/list.json 100kΩ D2.3xL6.5mm", "resistors/list.json 100kΩ D2.7xL6.2mm", "resistors/list.json 100kΩ through-hole"]);
  assert.deepEqual(kw({ type: "resistor", params: { r: 1500 }, smd: "0805" }), ["resistors/list.json 1.5kΩ 0805"]);
  assert.deepEqual(kw({ type: "electrolytic", params: { c: 47e-6, v: 450 } }), ["api/search 47uF 450V", "api/search 47uF Aluminum Electrolytic"]);
  assert.deepEqual(kw({ type: "capacitor", params: { c: 1e-7, v: 25 }, smd: "0603" }), ["capacitors/list.json 100nF 0603"]);
  assert.deepEqual(kw({ type: "resistor", params: { r: 1e5 } }, "MFR-25FRF52-100K"), ["api/search MFR-25FRF52-100K", "api/search 100k Through Hole Resistors", "resistors/list.json 100kΩ D2.3xL6.5mm", "resistors/list.json 100kΩ D2.7xL6.2mm", "resistors/list.json 100kΩ through-hole"], "the very part first");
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
  assert.equal(urls.length, 5); assert.match(urls[0], /^https:\/\/jlcsearch\.tscircuit\.com\/api\/search\?q=MFR-25FRF52-100K/);
  assert.equal(out.cands[0].f.lcsc, "C2903229"); assert.equal(out.kw, "100k Through Hole Resistors · 100kΩ D2.3xL6.5mm · 100kΩ D2.7xL6.2mm · 100kΩ through-hole");
  let n = 0; const waits = [];
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: async ms => { waits.push(ms); }, fetch: async () => { n++; return { ok: false, status: 503, json: async () => ({ error: "Database temporarily busy" }) }; } });
  assert.equal(n, 16, "three more tries for each search"); assert.deepEqual(waits, [].concat(...Array(4).fill([800, 1600, 3200]))); assert.match(out.err, /busy/);
  // busy once, then the answer
  n = 0;
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: async () => {}, fetch: async () => (++n === 1 ? { ok: false, status: 503, json: async () => ({ error: "Database temporarily busy" }) } : ok({ components: jx("res-100k-tht") })) });
  assert.equal(n, 5); assert.equal(out.cands[0].f.lcsc, "C2903229");
  // a refused request is not asked again
  n = 0;
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: async () => {}, fetch: async () => { n++; return { ok: false, status: 400, json: async () => ({}) }; } });
  assert.equal(n, 4, "once for each search");
  // a search jlcsearch calls too vague ("Invalid search", 400) finds nothing: no error, the next search is tried
  const asked = [];
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "2.5H", { wait: async () => {}, fetch: async u => { asked.push(u); return /2\.5H/.test(decodeURIComponent(u)) ? { ok: false, status: 400, json: async () => ({ error: "Invalid search", error_code: "invalid_search" }) } : ok({ components: jx("res-100k-tht") }); } });
  assert.equal(asked.length, 5); assert.ok(!out.err && out.cands && out.cands.length, JSON.stringify(out).slice(0, 200));
});

test("LCSC: the very part in the board's mounting and package", () => {
  // at LCSC "1N4007" is also an SMA diode: the board's DO-41 takes a DO-41 one
  let { r } = lc("pn-1n4007", { type: "diode", value: "1N4007", fp: "DO-41" }, 4, "1N4007");
  assert.ok(r[0].same); assert.equal(r[0].f.mount, "tht"); assert.match(r[0].f.pkg, /DO-41/);
  const smd = r.find(c => c.same && c.f.mount === "smd");
  assert.ok(smd && smd.why.some(w => !w[0] && /the board has/.test(w[1])));
  // SO-8, SOP-8 and SOIC-8 are one package
  ({ r } = lc("pn-ne5532dr", { type: "opamp", value: "NE5532", smd: "SOP-8" }, 4, "NE5532DR"));
  assert.equal(r[0].f.lcsc, "C7426"); assert.ok(r[0].why.some(w => w[0] && /SOIC-8, as on the board/.test(w[1])));
});

test("LCSC: safety caps are no film line's, Y5V ceramics rank lower", () => {
  const row = (lcsc, mfr, d, pkg) => ({ lcsc, mfr, package: pkg, is_basic: false, is_preferred: false, description: d, stock: 50000, price: 0.05 });
  const rows = [
    row(1, "X2-104", "100nF 310V ±10% 插件,P=15mm Safety Capacitors ROHS", "插件,P=15mm"),
    row(2, "MKP-104-630", "100nF 630V ±5% 插件,P=15mm Film Capacitors ROHS", "插件,P=15mm")
  ];
  const q = F.query({ type: "capacitor", params: { c: 1e-7, v: 250 }, fp: "FILM-15" });
  const r = F.rankLcsc(rows, q, 2);
  assert.deepEqual(r.map(c => c.f.lcsc), ["C2"], "the X2 part is dropped");
  const c = lc("cap-100n-0603", { type: "capacitor", params: { c: 1e-7, v: 25 }, smd: "0603" }, 10).r;
  const y = c.find(x => /Y5V/.test(x.f.desc));
  assert.ok(y && y.why.some(w => !w[0] && /Y5V/.test(w[1]))); assert.ok(!/Y5V/.test(c[0].f.desc), "an X7R / X5R first");
});

// Mouser's Search API, read from the shape of its answer (search/partnumber, Exact)
test("Mouser: the exact part, its stock and the price at the quantity", async () => {
  const M = ctx.MouserSearch;
  assert.equal(M.money("$0.10"), 0.1); assert.equal(M.money("0,10 €"), 0.1); assert.equal(M.money("1.234,50 kr"), 1234.5); assert.equal(M.money("$1,234.50"), 1234.5);
  const parts = [
    { MouserPartNumber: "N/A", ManufacturerPartNumber: "1N4007-T", AvailabilityInStock: "0", PriceBreaks: [] },
    { MouserPartNumber: "621-1N4007-T", ManufacturerPartNumber: "1N4007-T", Manufacturer: "Diodes Incorporated", AvailabilityInStock: "51230", Min: "1", Mult: "1",
      PriceBreaks: [{ Quantity: 1, Price: "$0.10", Currency: "USD" }, { Quantity: 10, Price: "$0.067", Currency: "USD" }, { Quantity: 100, Price: "$0.037", Currency: "USD" }], ProductDetailUrl: "https://www.mouser.com/ProductDetail/621-1N4007-T" },
    { MouserPartNumber: "512-1N4007", ManufacturerPartNumber: "1N4007", AvailabilityInStock: "9", PriceBreaks: [{ Quantity: 1, Price: "$0.09", Currency: "USD" }] }
  ];
  const r = M.pick(parts, "1N4007-T", 20);
  assert.equal(r.no, "621-1N4007-T"); assert.equal(r.stock, 51230); assert.equal(r.unit, 0.067, "the 10+ break for 20"); assert.equal(r.cur, "USD");
  assert.equal(M.pick(parts, "1N4148", 1), null);
  const sent = [];
  const got = await M.byNumber("1N4007-T", { key: "k", wait: 0, fetch: async (u, o) => { sent.push([u, JSON.parse(o.body)]); return { ok: true, status: 200, json: async () => ({ Errors: [], SearchResults: { Parts: parts } }) }; } });
  assert.equal(got.length, 3); assert.match(sent[0][0], /api\.mouser\.com\/api\/v1\/search\/partnumber\?apiKey=k$/);
  assert.equal(sent[0][1].SearchByPartRequest.partSearchOptions, "Exact");
  await assert.rejects(M.byNumber("x", { key: "bad", wait: 0, fetch: async () => ({ ok: true, status: 200, json: async () => ({ Errors: [{ Message: "Invalid unique identifier.", PropertyName: "API Key" }] }) }) }), /refused the key/);
});

test("order files: each shop's file carries its own number", () => {
  const rows = [{ refs: "R1", refList: ["R1"], desc: "Resistor", value: "100k", partno: "MFR-25FRF52-100K", maker: "YAGEO", dk: "13-MFR-25FRF52-100KCT-ND", mouser: "603-MFR-25FRF52-100K", lcsc: "C2903229", need: 2, buy: 2, qty: 1 }];
  const B = ctx.BomLib, csv = s => B.toOrderCsv({ rows, boards: 2 }, s).csv;
  assert.ok(csv("mouser").includes("603-MFR-25FRF52-100K") && !csv("mouser").includes("C2903229") && !csv("mouser").includes("13-MFR"));
  assert.ok(csv("digikey").includes("13-MFR-25FRF52-100KCT-ND") && !csv("digikey").includes("603-") && !csv("digikey").includes("C2903229"));
  assert.ok(csv("lcsc").includes("C2903229") && !csv("lcsc").includes("603-") && !csv("lcsc").includes("13-MFR"));
});

test("shop picked per line: its file takes it, the others don't; totals per shop", () => {
  const B = ctx.BomLib, row = (ref, shop, cost) => ({ refs: ref, refList: [ref], desc: "Resistor", value: "1k", partno: "P" + ref, dk: "DK" + ref, mouser: "MO" + ref, lcsc: "C" + ref.slice(1), need: 1, buy: 1, qty: 1, shop, lineCost: cost, cur: "USD" });
  const rows = [row("R1", "dk", 1), row("R2", "mouser", 2), row("R3", "lcsc", null), row("R4", "", null)];
  const o = B.toOrderCsv({ rows, boards: 1 }, "mouser");
  assert.ok(o.csv.includes("MOR2") && !o.csv.includes("MOR1") && !o.csv.includes("MOR3") && o.csv.includes("MOR4"), o.csv);
  assert.equal(o.other.join(), "R1,R3");
  const t = B.shopTotals(rows);
  assert.equal(t.dk.lines, 1); assert.equal(t.dk.text, "$1.00"); assert.equal(t.mouser.text, "$2.00"); assert.equal(t.lcsc.unpriced, 1);
});

test("Mouser by the line's own words: keywords, parts read from their description, ranked", () => {
  const q = F.query({ type: "resistor", params: { r: 47e3, w: "2" }, fp: "AXIAL-0.6" });
  assert.equal(F.mouserKeywords(q), "47k ohm 2W through hole resistor");
  const part = (no, mpn, cat, d, stock, price) => ({ MouserPartNumber: no, ManufacturerPartNumber: mpn, Manufacturer: "M", Category: cat, Description: d, AvailabilityInStock: String(stock), Min: "1", Mult: "1", PriceBreaks: [{ Quantity: 1, Price: price, Currency: "USD" }], ProductDetailUrl: "https://www.mouser.com/ProductDetail/" + no });
  const f = F.mouserFacts(part("603-CFR200J47K", "CFR200J47K", "Carbon Film Resistors - Through Hole", "Carbon Film Resistors - Through Hole 2W 47K ohm 5%", 900, "$0.21"));
  assert.equal(f.r, 47e3); assert.equal(f.w, 2); assert.equal(f.tol, 5); assert.equal(f.mount, "tht"); assert.equal(f.stock, 900);
  assert.equal(F.mouserFacts(part("1", "a", "Metal Film Resistors - Through Hole", "Metal Film Resistors - Through Hole 1/4W 100 OHM 1%", 1, "$1")).w, 0.25);
  const c = F.mouserFacts(part("2", "b", "Aluminum Electrolytic Capacitors - Radial Leaded", "Aluminum Electrolytic Capacitors - Radial Leaded 100V 220uF 20% 12.5x25", 5, "$1"));
  assert.ok(Math.abs(c.c - 220e-6) < 1e-12); assert.equal(c.v, 100); assert.equal(c.mount, "tht");
  const parts = [
    part("603-CFR200J47K", "CFR200J47K", "Carbon Film Resistors - Through Hole", "Carbon Film Resistors - Through Hole 2W 47K ohm 5%", 900, "$0.21"),
    part("71-X", "X", "Metal Film Resistors - Through Hole", "Metal Film Resistors - Through Hole 1/2W 47K ohm 1%", 9000, "$0.10"),
    part("71-Y", "Y", "Thick Film Resistors - SMD", "Thick Film Resistors - SMD 2W 47K ohm 1% 2512", 9000, "$0.10"),
    part("71-Z", "Z", "Metal Film Resistors - Through Hole", "Metal Film Resistors - Through Hole 3W 4.7K ohm 1%", 9000, "$0.10")];
  const out = F.rankMouser(parts, q, 2, "");
  assert.equal(out.length, 1, out.map(c => c.f.mpn).join()); assert.equal(out[0].rec.no, "603-CFR200J47K"); assert.equal(out[0].rec.unit, 0.21);
});

// ---- through-hole lines (3.420): the misses of a live check over 35 valve-amp lines ----
const mox = n => JSON.parse(readFileSync(new URL(`./fixtures/mouser/${n}.json`, import.meta.url), "utf8")).SearchResults.Parts;

test("through-hole: DigiKey's pots (Resistance (Ohms)), exact values, no safety discs", () => {
  let { r } = best("pot-1m-log", { type: "pot", params: { r: 1e6, taper: "log" } });
  assert.ok(r.length > 5 && r.every(c => c.f.r === 1e6 && /Logarithmic/.test(c.f.taper)), "a 1 MΩ log pot is found");
  ({ r } = best("res-68k-quarter", { type: "resistor", params: { r: 68e3, w: "0.25" }, fp: "AXIAL-0.4" }, 2));
  assert.ok(r.length && r.every(c => c.f.r === 68e3), "a 68.1 kΩ is not a 68 kΩ: " + r.filter(c => c.f.r !== 68e3).map(c => c.f.mpn).slice(0, 3));
  ({ r } = best("cap-cer-47p-500v", { type: "capacitor", params: { c: 47e-12, v: 500 }, fp: "DISC-5.08" }, 2));
  assert.deepEqual(arr(r.map(c => c.f.mpn)), ["C317C470KCR5TA", "C322C470KCR5TA"], "safety discs (X1 / Y1, rated in VAC, or for Safety) are dropped");
  assert.ok(r[0].why.some(w => w[0] && /5\.08 mm lead pitch, as on the board/.test(w[1])) && r[0].why.some(w => !w[0] && /not C0G/.test(w[1])));
});

test("through-hole: Mouser's British words and the power in a maker's number", () => {
  const q = F.query({ type: "electrolytic", params: { c: 22e-6, v: 500 }, fp: "RADIAL-D13-P5" });
  const r = F.rankMouser(mox("alu-22u-500v"), q, 2, "");
  assert.ok(r.length >= 5 && r.every(c => c.f.v >= 500 && Math.abs(c.f.c - 22e-6) < 1e-12 && c.f.mount === "tht"), "Aluminium, 500 Volts, 500VDC are read");
  const q2 = F.query({ type: "resistor", params: { r: 47e3, w: "2" }, fp: "AXIAL-0.6" });
  const r2 = F.rankMouser(mox("res-47k-2w"), q2, 2, "");
  assert.ok(r2.length && r2.slice(0, 3).every(c => c.f.w >= 2), "no ½ W part for a 2 W line: " + r2.slice(0, 3).map(c => c.f.mpn));
  assert.equal(F.mpnWatts("CF1/2CT52R473J"), 0.5); assert.equal(F.mpnWatts("PR02000204702JN300"), 2); assert.equal(F.mpnWatts("MFR-25FBF52-68K1"), 0.25);
  assert.equal(F.mpnWatts("MFR50SFTE52-470K"), 0.5); assert.equal(F.mpnWatts("FMP300JT-73-10K"), 3); assert.equal(F.mpnWatts("KNP500JT-91-220R"), 5); assert.equal(F.mpnWatts("KNP2WSJR-73-47R"), 2);
  assert.equal(F.mpnWatts("RSMF2JT47K0"), 2); assert.equal(F.mpnWatts("MFR1WSFBE52-100K"), 1); assert.equal(F.mpnWatts("1N4007"), null);
});

test("through-hole: LCSC's leaded film caps by lead pitch, the board's first", () => {
  const q = F.query({ type: "capacitor", params: { c: 47e-9, v: 630 }, fp: "BOX-15" });
  const s = F.lcscQueries(q);
  assert.equal(s[0].path, "capacitors/list.json"); assert.equal(s[0].params.package, "插件,P=15mm", "the board's pitch first");
  assert.equal(s.filter(x => x.path === "capacitors/list.json").length, 6);
  const r = F.rankLcsc(jx("film-47n-p15"), q, 2);
  assert.ok(r.length >= 20 && r.every(c => /Film|CBB|Polyester|Polypropylene/.test(c.f.category) && !c.f.vac && (c.f.v === null ? c.bad : c.f.v >= 630)), r.map(c => c.f.mpn).join());
  assert.ok(r.findIndex(c => c.f.v === null) > r.findIndex(c => c.f.v >= 630), "a voltage not said ranks after");
  assert.ok(r[0].why.some(w => w[0] && /15 mm lead pitch, as on the board/.test(w[1])));
});

test("Rank by: balanced, cheapest, most stock, JLCPCB basic first", () => {
  const c = (id, score, cost, stock, o = {}) => ({ score, cost: cost === null ? null : { cost }, f: Object.assign({ mpn: id, stock }, o), why: [] });
  const list = [c("a", 90, 3, 5000), c("b", 80, 1, 100), c("c", 70, 0.5, 0), c("d", 60, 2, 90000, { basic: true }), c("e", 99, 0.1, 9000), c("f", 50, 0.2, 9000)];
  list[4].bad = true;   // another package than the board's: last in every ranking
  const ids = m => F.order(list, m, 10).map(x => x.f.mpn).join("");
  assert.equal(ids("balanced"), "abcdfe", "the score");
  assert.equal(ids("cheapest"), "fbdace", "in stock for the boards, then the lowest cost");
  assert.equal(ids("stock"), "dfabce", "the deepest stock");
  assert.equal(ids("basic"), "dabcfe", "JLCPCB's basic part, then the score");
  F.setMode("cheapest"); assert.equal(F.order(list, undefined, 10)[0].f.mpn, "f", "the mode set is the default"); F.setMode("balanced");
});

test("Choose shops: cheapest per line, the lowest total with shipping, one shop", () => {
  const B = ctx.BomLib, o = (cost, cur = "USD") => ({ unit: cost, buy: 1, cost, cur });
  const row = (refs, dk, mouser, lcsc) => ({ refs, offer: { dk: dk === null ? null : o(dk), mouser: mouser === null ? null : o(mouser), lcsc: lcsc === null ? null : o(lcsc) } });
  const rows = [row("R1", 1.0, 1.1, 0.2), row("C1", 3.0, 2.5, null), row("C2", 2.0, 2.2, 1.9), { refs: "VL1", socket: true, offer: {} }, Object.assign(row("R9", 1, 1, 1), { own: 0.5 })];
  let p = B.planShops(rows, { mode: "cheapest" });
  assert.deepEqual(arr(p.pick), [[0, "lcsc"], [1, "mouser"], [2, "lcsc"]], "each line where it costs least; sockets and own prices left");
  assert.ok(Math.abs(p.total - 4.6) < 1e-9);
  // shipping: LCSC 12, Mouser 8 → one shop (DigiKey or Mouser) is cheaper than three parcels
  const ship = { dk: { fee: 8 }, mouser: { fee: 8, free: 5 }, lcsc: { fee: 12 } };
  p = B.planShops(rows, { mode: "total", ship });
  assert.deepEqual(arr(p.pick.map(x => x[1])), ["mouser", "mouser", "mouser"], "Mouser ships free over 5: " + JSON.stringify(p.pick));
  assert.ok(Math.abs(p.total - 5.8) < 1e-9 && p.shipping === 0);
  p = B.planShops(rows, { mode: "one", shop: "lcsc", ship });
  assert.equal(p.pick.length, 2); assert.deepEqual(arr(p.left), ["C1"]); assert.ok(Math.abs(p.total - (2.1 + 12)) < 1e-9);
  // another currency: counted at the rate given, else named
  const eur = [Object.assign(row("R1", 1, null, null), {}), row("R2", null, 1, null)]; eur[1].offer.mouser.cur = "EUR";
  p = B.planShops(eur, { mode: "cheapest", base: "USD" });
  assert.deepEqual(arr(p.needFx), ["EUR"]);
  p = B.planShops(eur, { mode: "cheapest", base: "USD", fx: { EUR: 1.1 } });
  assert.deepEqual(arr(p.needFx), []); assert.ok(Math.abs(p.total - 2.1) < 1e-9);
});
