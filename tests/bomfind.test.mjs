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
  assert.deepEqual(kw({ type: "resistor", params: { r: 1e5 }, fp: "AXIAL-0.4" }), ["api/search 100k Through Hole Resistors", "resistors/list.json 100kΩ D2.3xL6.5mm", "resistors/list.json 100kΩ D2.7xL6.2mm", "resistors/list.json 100kΩ D2.4xL6.3mm", "resistors/list.json 100kΩ D2.2xL6.5mm", "resistors/list.json 100kΩ D3.2xL9mm", "resistors/list.json 100kΩ through-hole"]);
  assert.deepEqual(kw({ type: "resistor", params: { r: 1500 }, smd: "0805" }), ["resistors/list.json 1.5kΩ 0805"]);
  assert.deepEqual(kw({ type: "electrolytic", params: { c: 47e-6, v: 450 } }), ["api/search 47uF 450V", "api/search 47uF Aluminum Electrolytic"]);
  assert.deepEqual(kw({ type: "capacitor", params: { c: 1e-7, v: 25 }, smd: "0603" }), ["capacitors/list.json 100nF 0603"]);
  assert.deepEqual(kw({ type: "resistor", params: { r: 1e5 } }, "MFR-25FRF52-100K"), ["api/search MFR-25FRF52-100K", "api/search 100k Through Hole Resistors", "resistors/list.json 100kΩ D2.3xL6.5mm", "resistors/list.json 100kΩ D2.7xL6.2mm", "resistors/list.json 100kΩ D2.4xL6.3mm", "resistors/list.json 100kΩ D2.2xL6.5mm", "resistors/list.json 100kΩ D3.2xL9mm", "resistors/list.json 100kΩ through-hole"], "the very part first");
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
  assert.equal(urls.length, 8); assert.match(urls[0], /^https:\/\/jlcsearch\.tscircuit\.com\/api\/search\?q=MFR-25FRF52-100K/);
  assert.equal(out.cands[0].f.lcsc, "C2903229"); assert.equal(out.kw, "100k Through Hole Resistors · 100kΩ D2.3xL6.5mm · 100kΩ D2.7xL6.2mm · 100kΩ D2.4xL6.3mm · 100kΩ D2.2xL6.5mm · 100kΩ D3.2xL9mm · 100kΩ through-hole");
  let n = 0; const waits = [];
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: async ms => { waits.push(ms); }, fetch: async () => { n++; return { ok: false, status: 503, json: async () => ({ error: "Database temporarily busy" }) }; } });
  assert.equal(n, 28, "three more tries for each search"); assert.deepEqual(waits, [].concat(...Array(7).fill([800, 1600, 3200]))); assert.match(out.err, /busy/);
  // busy once, then the answer
  n = 0;
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: async () => {}, fetch: async () => (++n === 1 ? { ok: false, status: 503, json: async () => ({ error: "Database temporarily busy" }) } : ok({ components: jx("res-100k-tht") })) });
  assert.equal(n, 8); assert.equal(out.cands[0].f.lcsc, "C2903229");
  // a refused request is not asked again
  n = 0;
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "", { wait: async () => {}, fetch: async () => { n++; return { ok: false, status: 400, json: async () => ({}) }; } });
  assert.equal(n, 7, "once for each search");
  // a search jlcsearch calls too vague ("Invalid search", 400) finds nothing: no error, the next search is tried
  const asked = [];
  out = await F.lcscSearch(F.query({ type: "resistor", params: { r: 1e5 } }), 4, "2.5H", { wait: async () => {}, fetch: async u => { asked.push(u); return /2\.5H/.test(decodeURIComponent(u)) ? { ok: false, status: 400, json: async () => ({ error: "Invalid search", error_code: "invalid_search" }) } : ok({ components: jx("res-100k-tht") }); } });
  assert.equal(asked.length, 8); assert.ok(!out.err && out.cands && out.cands.length, JSON.stringify(out).slice(0, 200));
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

test("Best part: what it means reorders the same parts (Balanced, Cheapest, Most stock, JLCPCB basic first)", () => {
  const row = (lcsc, mfr, price, stock, basic) => ({ lcsc, mfr, package: "0603", is_basic: !!basic, is_preferred: false, description: `100kΩ 75V 100mW Thick Film Resistor ±1% 0603 Chip Resistor - Surface Mount ROHS`, stock, price });
  const rows = [row(1, "CHEAP", 0.001, 500), row(2, "DEEP", 0.004, 2000000), row(3, "BASIC", 0.003, 3000, true)];
  const q = F.query({ type: "resistor", params: { r: 1e5 }, smd: "0603" });
  const order = p => { F.setPrefer(p); return F.rankLcsc(rows, q, 100).map(c => c.f.mpn).join(); };
  try {
    assert.equal(F.prefer(), "balanced");
    const bal = order("balanced");
    assert.equal(order("price").split(",")[0], "CHEAP");
    assert.equal(order("stock").split(",")[0], "DEEP");
    assert.equal(order("basic").split(",")[0], "BASIC");
    assert.equal(F.setPrefer("nonsense"), "balanced");
    // the parts already found, put in the new order without searching again
    F.setPrefer("balanced");
    const c = F.rankLcsc(rows, q, 100);
    F.setPrefer("price"); F.rescore(c);
    assert.equal(c[0].f.mpn, "CHEAP");
    F.setPrefer("balanced"); F.rescore(c);
    assert.equal(c.map(x => x.f.mpn).join(), bal);
  } finally { F.setPrefer("balanced"); }
});

test("LCSC's own search page for a line JLCPCB does not stock", () => {
  assert.equal(F.lcscLink(F.query({ type: "resistor", params: { r: 68e3, w: 0.5 }, fp: "AXIAL-0.4" })), "https://www.lcsc.com/search?q=" + encodeURIComponent("68kΩ 1/2W through hole resistor"));
  assert.equal(F.lcscLink(F.query({ type: "capacitor", params: { c: 1e-7, v: 600 } })), "https://www.lcsc.com/search?q=" + encodeURIComponent("100nF 630V film capacitor through hole"));
  assert.equal(F.lcscLink(F.query({ type: "resistor", params: { r: 1e5 } }), "MFR-25FRF52-100K"), "https://www.lcsc.com/search?q=MFR-25FRF52-100K");
  assert.equal(F.lcscLink(F.query({ type: "tube", value: "EL34" })), "");
});

test("Choose shops: cheapest per line, lowest bill with shipping, one shop", () => {
  const BL = ctx.BomLib, o = (cost, cur = "USD") => ({ cost, cur });
  const lines = [
    { key: "a", offers: { dk: o(1.0), mouser: o(0.9), lcsc: o(0.2) } },
    { key: "b", offers: { dk: o(5.0), mouser: o(4.8) } },
    { key: "c", offers: { dk: o(2.0), lcsc: o(1.5) } }
  ];
  let p = BL.planShops(lines, {}, "cheapest");
  assert.deepEqual({ ...p.pick }, { a: "lcsc", b: "mouser", c: "lcsc" }); assert.ok(Math.abs(p.total - 6.5) < 1e-9); assert.equal(p.covered, 3);
  // shipping: two shops cost more than DigiKey alone
  const ship = { dk: { cost: 7, free: 0, min: 0 }, mouser: { cost: 8, free: 0, min: 0 }, lcsc: { cost: 9, free: 0, min: 0 } };
  p = BL.planShops(lines, ship, "fewest");
  assert.deepEqual(Object.keys(p.shops), ["dk"]); assert.ok(Math.abs(p.total - 15) < 1e-9, String(p.total));
  // free shipping from $4 at Mouser, and LCSC's for nothing: lines go there
  p = BL.planShops(lines, { dk: { cost: 7 }, mouser: { cost: 8, free: 4 }, lcsc: { cost: 0 } }, "fewest");
  assert.deepEqual({ ...p.pick }, { a: "lcsc", b: "mouser", c: "lcsc" });
  // a minimum order is paid up to
  p = BL.planShops(lines, { lcsc: { min: 10 } }, "cheapest");
  assert.ok(Math.abs(p.shops.lcsc.total - 10) < 1e-9 && Math.abs(p.shops.lcsc.topUp - 8.3) < 1e-9);
  // one shop: what it lacks is said
  p = BL.planShops(lines, {}, "lcsc");
  assert.deepEqual([...p.missing], ["b"]); assert.equal(p.covered, 2);
  // the most lines bought beats a lower bill
  p = BL.planShops(lines, ship, "fewest");
  assert.equal(p.covered, 3);
  // a line picked by hand stays with its shop
  p = BL.planShops([{ key: "a", keep: "dk", offers: lines[0].offers }], {}, "cheapest");
  assert.equal(p.pick.a, "dk");
  // another currency than most prices: not compared, and counted
  p = BL.planShops([{ key: "a", offers: { dk: o(1, "EUR"), mouser: o(2) } }, { key: "b", offers: { mouser: o(1) } }], {}, "cheapest");
  assert.equal(p.cur, "USD"); assert.equal(p.pick.a, "mouser"); assert.equal(p.skipped, 1);
});

// ---- simulated DigiKey and Mouser answers (tests/shop-sim.mjs: their API formats, made-up parts with the
// look-alikes real searches return): every kind of line finds a part that fits, and the misses of a walk
// through examples 14, 17, 28 and 31 with all three shops stay fixed (3.423) ----
const sim = await import("./shop-sim.mjs");
const simDk = (q, inStock) => { const a = sim.digikeyKeyword({ Keywords: q.keywords, Limit: 50, ...(inStock ? { FilterOptionsRequest: { SearchOptions: ["InStock"] } } : {}) }); return [...a.ExactMatches, ...a.Products]; };
const simMo = q => sim.mouserKeyword({ SearchByKeywordRequest: { keyword: F.mouserKeywords(q), records: 50, startingRecord: 0, searchOptions: "InStock" } }).SearchResults.Parts;

test("simulated shops: the answers are in DigiKey's v4 and Mouser's v1 shape", () => {
  const dk = sim.digikeyKeyword({ Keywords: "RES 100K OHM 1/2W AXIAL", Limit: 50 });
  for (const k of ["Products", "ProductsCount", "ExactMatches", "FilterOptions"]) assert.ok(k in dk, k);
  const p = dk.Products[0];
  for (const k of ["Description", "Manufacturer", "ManufacturerProductNumber", "ProductVariations", "QuantityAvailable", "ProductStatus", "Parameters", "Category", "ProductUrl"]) assert.ok(k in p, k);
  assert.ok(p.ProductVariations[0].StandardPricing[0].BreakQuantity > 0 && p.ProductVariations[0].DigiKeyProductNumber.endsWith("-ND"));
  const pr = PartSearch.pricingOf(p, "USD");
  assert.ok(pr && pr.breaks.length && pr.dk, "PartSearch reads its prices");
  const mo = sim.mouserKeyword({ SearchByKeywordRequest: { keyword: "100k ohm 1/2W through hole resistor", records: 50 } });
  assert.deepEqual(Object.keys(mo), ["Errors", "SearchResults"]);
  const m = mo.SearchResults.Parts[0], rec = ctx.MouserSearch.rec(m, 4);
  assert.ok(/^\$\d/.test(m.PriceBreaks[0].Price) && rec.unit > 0 && rec.no === m.MouserPartNumber);
});

test("simulated shops: every kind of line gets a fitting best part at DigiKey and Mouser", () => {
  const lines = [
    { type: "resistor", params: { r: 100e3, w: 0.5 }, fp: "AXIAL-0.4" }, { type: "resistor", params: { r: 47e3, w: 2 }, fp: "AXIAL-0.6" },
    { type: "resistor", params: { r: 1500 }, smd: "0805" }, { type: "electrolytic", params: { c: 47e-6, v: 450 } },
    { type: "capacitor", params: { c: 1e-7, v: 400 } }, { type: "capacitor", params: { c: 47e-12, v: 500 } },
    { type: "capacitor", params: { c: 1e-7, v: 50 }, smd: "0805" }, { type: "pot", params: { r: 100e3, taper: "log" } },
    { type: "diode", value: "1N4007", params: {} }, { type: "bjt", value: "BC547", params: {} }];
  for (const l of lines) {
    const q = F.query(l), dk = F.rank(simDk(q, true), q, 4), mo = F.rankMouser(simMo(q), q, 4, "");
    assert.ok(dk.length && !dk[0].bad, `DigiKey: ${q.keywords}`);
    assert.ok(mo.length && !mo[0].bad, `Mouser: ${F.mouserKeywords(q)}`);
    for (const c of [...dk, ...mo]) {
      if (q.kind === "pot") assert.ok(/^Logarithmic$/.test(c.f.taper), `${c.f.mpn}: ${c.f.taper} is not a volume pot's`);
      if (q.need.r && q.kind !== "part") assert.equal(c.f.r, q.need.r, c.f.mpn);
      if (q.need.c) assert.ok(Math.abs(c.f.c - q.need.c) < q.need.c * 1e-6, c.f.mpn);
    }
  }
});

test("walk with all shops: Mouser's words, disc ceramics, trimmers and reels", () => {
  // the power Mouser is asked for is the rating bought, not twice the simulated heat ("1/1562546W")
  const q1 = F.query({ type: "resistor", params: { r: 1e6 }, pw: 3.2e-7, fp: "AXIAL-0.4" });
  assert.equal(F.mouserKeywords(q1), "1M ohm 1/4W through hole resistor");
  assert.equal(F.mouserKeywords(F.query({ type: "resistor", params: { r: 100 }, pw: 0.3, fp: "AXIAL-0.4" })), "100 ohm 1W through hole resistor");
  assert.equal(F.mouserKeywords(F.query({ type: "capacitor", params: { c: 1e-7, v: 50 }, smd: "SMD" })), "100nF 50V ceramic capacitor SMD");
  // a part by its number: the words DigiKey is asked with (the maker's name and dashes kept)
  assert.equal(F.mouserKeywords(F.query({ type: "transformer", value: "Hammond 1608", params: {} })), "Hammond 1608");
  // a surface-mount trimmer (TC33 footprint) is Bourns' TC33X, not a panel pot
  const qt = F.query({ type: "pot", params: { r: 2e3, taper: "lin" }, smd: "TC33" });
  assert.equal(qt.keywords, "TC33X-2-202E");
  assert.ok(F.rank(simDk(qt), qt, 1).some(c => c.f.mpn === "TC33X-2-202E"));
  // Mouser's "Ceramic Disc Capacitors" are ceramics; "Rev Audio" is not a volume pot's taper
  const disc = { MouserPartNumber: "1", ManufacturerPartNumber: "a", Category: "Ceramic Disc Capacitors", Description: "Ceramic Disc Capacitors 1000V 47pF SL 10%" };
  assert.equal(F.mouserFacts(disc).mount, "tht");
  const qc = F.query({ type: "capacitor", params: { c: 47e-12, v: 500 } });
  assert.ok(F.rankMouser(simMo(qc), qc, 1, "").some(c => /Disc/.test(c.f.category)), "disc ceramics are kept");
  assert.equal(F.mouserFacts({ MouserPartNumber: "2", Description: "Potentiometers 16mm 100K ohm Rev Audio Taper" }).taper, "Reverse Logarithmic");
  // a part sold only by the reel (5,000 for one board) is never the best: last, marked
  const qr = F.query({ type: "resistor", params: { r: 47e3, w: 2 }, fp: "AXIAL-0.6" });
  const r = F.rank(simDk(qr), qr, 1), reel = r.find(c => /-TR$/.test(c.f.mpn));
  assert.ok(reel && reel.bad && !r[0].bad && r.indexOf(reel) > r.findIndex(c => !c.bad));
  // the package is said once: "TO-126", not "TO-126 / TO-126"
  const qb = F.query({ type: "bjt", value: "BD139", params: {}, smd: "SOT-223" });
  const b = F.rank(simDk(qb), qb, 1);
  assert.ok(b.length && b.every(c => c.bad) && b[0].why.some(w => !w[0] && /^TO-126, the board has SOT-223/.test(w[1])), b[0] && b[0].why.map(w => w[1]).join("; "));
});
