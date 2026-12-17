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

// ---- Find LCSC numbers: jlcsearch's real answers (tests/fixtures/lcsc), read, filtered and ranked ----
const lfx = n => { const j = JSON.parse(readFileSync(new URL(`./fixtures/lcsc/${n}.json`, import.meta.url), "utf8")); return j.components || Object.values(j).find(Array.isArray); };
const arr = a => JSON.parse(JSON.stringify(a));   // from the vm's realm
const lbest = (n, line, k = 0, qty = 4) => { const q = F.lcscQuery(line); return { q, r: F.lcscRank(lfx(n), q, qty, q.steps[k]) }; };

test("LCSC: numbers in LCSC's words", () => {
  assert.equal(F.lnum("-55℃~+155℃ 250V 250mW 470kΩ Metal Film Resistors", "Ω"), 4.7e5);
  assert.equal(F.lnum("-55℃~+155℃ 250V 250mW 470kΩ Metal Film Resistors", "W"), 0.25);
  assert.equal(F.lnum("16mm 2.55Ω@100KHz 25mm 450V 47uF ±20%", "F"), 47e-6);
  assert.equal(F.lnum("16mm 2.55Ω@100KHz 25mm 450V 47uF ±20%", "Ω"), null, "an ESR is not the value");
  assert.equal(F.lnum("-20V~-3V、3V~20V 100dB", "V"), null, "a supply range is not a rating");
  assert.equal(F.lcOhms(1.5e3), "1.5kΩ"); assert.equal(F.lcOhms(1e6), "1MΩ"); assert.equal(F.lcCap(4.7e-11), "47pF"); assert.equal(F.lcCap(1e-7), "100nF"); assert.equal(F.lcCap(4.7e-5), "47uF");
});

test("LCSC: a line becomes jlcsearch's searches, its number first", () => {
  const p = s => decodeURIComponent(s.path);
  assert.equal(p(F.lcscQuery({ type: "resistor", params: { r: 1500 }, fp: "CHIP-0805", smd: "0805" }).steps[0]), "/resistors/list.json?resistance=1500&package=0805");
  assert.equal(p(F.lcscQuery({ type: "resistor", params: { r: 1e5 } }).steps[0]), "/api/search?limit=100&q=Through Hole Resistors 100kΩ");
  assert.deepEqual(arr(F.lcscQuery({ type: "electrolytic", params: { c: 47e-6 }, rating: "450 V" }).steps.map(s => s.words)), ["47uF 450V Aluminum Electrolytic Capacitors", "47uF 500V Aluminum Electrolytic Capacitors"]);
  assert.equal(F.lcscQuery({ type: "capacitor", params: { c: 1e-7 }, rating: "50 V", fp: "CHIP-0603", smd: "0603" }).steps[0].path, "/capacitors/list.json?capacitance=1e-7&package=0603");
  const n = F.lcscQuery({ type: "resistor", params: { r: 1500 }, partno: "RC0805FR-071K5L", fp: "CHIP-0805", smd: "0805" });
  assert.deepEqual(arr(n.steps.map(s => s.kind)), ["number", "resistor"], "the very part, then any of that value");
  assert.match(F.lcscQuery({ type: "pot", params: { r: 1e5, taper: "log" } }).skip, /taper/);
  assert.match(F.lcscQuery({ type: "tube", params: {}, value: "12AX7" }).skip, /LCSC sells no valves/);
});

test("LCSC: passives by value, rating, mounting and size", () => {
  const s = lbest("res-1k5-0805", { type: "resistor", params: { r: 1500 }, fp: "CHIP-0805", smd: "0805", pw: 0.02 }).r;
  assert.ok(s.length > 20 && s.every(c => c.f.r === 1500 && c.f.size === "0805"));
  assert.ok(s[0].f.stock >= 4, "in stock first");
  // "1MΩ" also finds 1.5 MΩ and a 1/4 W part: neither is offered for a 1 MΩ ½ W line
  const m = lbest("res-1m-tht", { type: "resistor", params: { r: 1e6, w: 0.5 } }).r;
  assert.ok(m.length && m.every(c => c.f.r === 1e6 && c.f.w >= 0.5 && c.f.mount === "tht"));
  const a = lbest("alu-47u-450v", { type: "electrolytic", params: { c: 47e-6 }, rating: "450 V" }).r;
  assert.ok(a.length > 10 && a.every(c => c.f.c === 47e-6 && c.f.v >= 450 && c.f.mount === "tht"));
  // a 630 V film line: the polypropylene one, not the ceramics the words also find
  const f = lbest("film-100n-630v", { type: "capacitor", params: { c: 1e-7 }, rating: "630 V" }).r;
  assert.deepEqual(arr(f.map(c => c.f.mpn)), ["MPP104J2J1906136LC"]);
  assert.equal(lbest("film-22n-630v", { type: "capacitor", params: { c: 2.2e-8 }, rating: "630 V" }).r.length, 0, "a safety X2 part and ceramics are no film line's");
  const c = lbest("cer-100n-0603", { type: "capacitor", params: { c: 1e-7 }, rating: "50 V", fp: "CHIP-0603", smd: "0603" }).r;
  assert.ok(c.length && c.every(x => Math.abs(x.f.c / 1e-7 - 1) < 1e-9 && x.f.v >= 50 && x.f.size === "0603"));
  assert.ok(!/Y5V/.test(c[0].f.desc), "an X7R first");
  assert.ok(lbest("cer-47p-leaded", { type: "capacitor", params: { c: 4.7e-11 }, rating: "50 V" }).r.every(x => x.f.mount === "tht"));
});

test("LCSC: parts by number, in the board's mounting; basic parts first", () => {
  // at LCSC "1N4007" is also an SMA diode: an axial footprint takes the DO-41 one
  const d = lbest("1n4007", { type: "diode", params: {}, value: "1N4007", fp: "DIODE-10.16" }).r;
  assert.ok(d.length && d.every(c => c.f.mount !== "smd" && /^1N4007/.test(c.f.mpn)) && d[0].f.mount === "tht");
  const t = lbest("tl072", { type: "opamp", params: {}, value: "TL072", fp: "SOIC-8", smd: "SOIC-8" }).r;
  assert.equal(t[0].f.lcsc, "C6961", "TL072CDT: SO-8 is SOIC-8, and it is a JLCPCB basic part");
  assert.ok(t[0].why.some(w => w[0] && /basic part/.test(w[1])));
  const n = lbest("ne5532dr", { type: "opamp", params: {}, value: "NE5532", partno: "NE5532DR", fp: "SOIC-8", smd: "SOIC-8" }).r;
  assert.deepEqual(arr(n.map(c => c.f.lcsc)), ["C7426"]);
  // a number JLCPCB doesn't stock: the same value from another maker, said so
  const q = F.lcscQuery({ type: "resistor", params: { r: 1500 }, partno: "RC0805FR-071K5L", fp: "CHIP-0805", smd: "0805" });
  assert.equal(F.lcscRank(lfx("rc0805fr-071k5l"), q, 4, q.steps[0]).length, 0);
  const v = F.lcscRank(lfx("res-1k5-0805"), q, 4, q.steps[1]);
  assert.ok(v.length && v[0].why.some(w => !w[0] && /not RC0805FR-071K5L/.test(w[1])));
});

test("LCSC: a busy jlcsearch is asked again; one line searched in turn", async () => {
  let calls = 0;
  const f = async url => { calls++; return calls < 3 ? { ok: false, status: 503 } : { ok: true, json: async () => ({ components: lfx("ne5532dr") }), url }; };
  const res = await F.lcscFind({ type: "opamp", params: {}, value: "NE5532", partno: "NE5532DR", fp: "SOIC-8", smd: "SOIC-8" }, 4, f, async () => {});
  assert.equal(calls, 3); assert.equal(res.by, "number"); assert.equal(res.cands[0].f.lcsc, "C7426");
  await assert.rejects(F.lcscFetch("/api/search?q=x", async () => ({ ok: false, status: 400 }), async () => {}), /answered 400/);
  // the number not found: the value searched next
  const seen = [];
  const g = async url => { seen.push(decodeURIComponent(url.replace(F.JLC, ""))); return { ok: true, json: async () => (/RC0805/.test(url) ? { components: [] } : { resistors: lfx("res-1k5-0805") }) }; };
  const r2 = await F.lcscFind({ type: "resistor", params: { r: 1500 }, partno: "RC0805FR-071K5L", fp: "CHIP-0805", smd: "0805" }, 4, g, async () => {});
  assert.deepEqual(arr(seen), ["/api/search?limit=50&q=RC0805FR-071K5L", "/resistors/list.json?resistance=1500&package=0805"]);
  assert.equal(r2.by, "resistor");
});
