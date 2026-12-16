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
