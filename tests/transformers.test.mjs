/**
 * Transformer models in the inspector: the Model (or Kind) picked is kept with the part, so its
 * type stays shown after a value is typed over it (marked edited), "Custom" stays custom, old
 * files are recognised by their values, and every example transformer from a catalogue shows
 * its model, and the Hammond 1750 guitar-amp output transformers from their drawings (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const L = globalThis.CadLib;
const field = (type, key) => L.LIB[type].fields.find(f => f.key === key);
const near = (a, e, tol, msg) => assert.ok(Math.abs(a - e) <= tol * Math.abs(e), `${msg}: got ${a}, expected ${e}`);
const part = (type, params) => ({ type, params: Object.assign({}, L.LIB[type].defaults, params) });

test("a picked output transformer model stays shown when a value is typed over it", () => {
  const c = part("opt_se"), f = field("opt_se", "model");
  assert.equal(f.get(c), "custom");
  f.apply(c, "1627SEA");
  assert.equal(c.params.model, "1627SEA");
  assert.equal(f.get(c), "1627SEA");
  c.params.llk = 0.0162;
  assert.equal(f.get(c), "1627SEA");
  assert.deepEqual(L.optModel(c).edited, ["llk"]);
  assert.match(f.options(c).find(o => o[0] === "1627SEA")[1], /Hammond 1627SEA \(edited\)/);
  assert.match(L.LIB.opt_se.info(c), /Your values in place of the datasheet's: leakage 16\.2mH \(datasheet 20\.2mH\)/);
  assert.match(L.LIB.opt_se.value(c), /^1627SEA /);
  f.apply(c, "custom");
  assert.equal(f.get(c), "custom");
  assert.equal(L.optModel(c), null);
  assert.match(L.LIB.opt_se.info(c), /^Custom transformer/);
});

test("a part saved without a model is still recognised by its values", () => {
  const pp = part("opt_pp", Object.assign({}, L.OPT_PP["1608"].p));
  assert.equal(field("opt_pp", "model").get(pp), "1608");
  assert.deepEqual(L.optModel(pp).edited, []);
});

test("the interstage keeps its kind when a value is typed over it", () => {
  const c = part("itx"), f = field("itx", "preset");
  assert.equal(f.get(c), "is11");
  f.apply(c, "mic10");
  c.params.lp = 12;
  assert.equal(f.get(c), "mic10");
  assert.match(L.LIB.itx.info(c), /^Microphone input 1:10 .*with your own primary inductance\./);
  f.apply(c, "custom");
  assert.equal(f.get(c), "custom");
});

test("every example transformer from a catalogue shows its model, with the datasheet's values", () => {
  const dir = new URL("../examples/", import.meta.url), seen = {};
  for (const name of readdirSync(dir).filter(n => n.endsWith(".json"))) {
    for (const c of JSON.parse(readFileSync(new URL(name, dir), "utf8")).comps) {
      if (c.type !== "opt_se" && c.type !== "opt_pp") continue;
      const m = L.optModel(c);
      if (!c.params.model) { assert.equal(m, null, `${name}: ${c.type} matches a model but does not name it`); continue; }
      assert.ok(m, `${name}: ${c.params.model}`);
      assert.deepEqual(m.edited, [], `${name}: ${m.id} differs from its datasheet`);
      seen[name.slice(0, 2)] = m.id;
    }
  }
  assert.deepEqual(seen, { "04": "1627SEA", 13: "1627SEA", 14: "1608", 15: "1750H" });
});

test("the Hammond 1750 guitar-amp output transformers: the drawings' values, their own secondary impedance, the worked-out ones named", () => {
  assert.deepEqual(Object.keys(L.OPT_PP).filter(k => /^1750/.test(k)).length, 21);
  assert.deepEqual(Object.keys(L.OPT_SE).filter(k => /^1750/.test(k)), ["1750A", "1750B", "1750C"]);
  // whole-primary figures as drawn: 1750M 4.2 kΩ, 5.60 H, 8.03 mH, 68.0 Ω (34.0 per half), 0.355 Ω on 8 Ω
  const m = L.OPT_PP["1750M"].p;
  assert.deepEqual([m.zaa, m.zs, m.lp, m.llk, m.dcrp, m.dcrs, m.pw], [4200, 8, 5.6, 0.00803, 34, 0.355, 50]);
  assert.deepEqual([L.OPT_PP["1750K"].p.zs, L.OPT_PP["1750J"].p.zs, L.OPT_PP["1750Q"].p.zs, L.OPT_SE["1750C"].p.zs], [2, 4, 16, 3.2]);
  assert.deepEqual(L.OPT_PP["1750J"].est, ["leakage"]);
  assert.deepEqual(L.OPT_SE["1750A"].est, ["DC rating", "leakage"]);
  near(L.OPT_SE["1750A"].p.idc, Math.sqrt(2 * 3.5 / 25000), 0.03, "1750A DC from its 3.5 W");
  const c = part("opt_pp"); field("opt_pp", "model").apply(c, "1750J");
  assert.match(L.LIB.opt_pp.info(c), /Not on the drawing, or out of keeping with the band .*: leakage\./);
  // every drawn leakage keeps its band: the treble 1 dB point at or above the top of the band
  for (const [k, x] of Object.entries(L.OPT_PP)) if (/^1750/.test(k)) assert.ok(x.p.llk <= 1.0176 * x.p.zaa / (2 * Math.PI * x.fhi) * 1.005, k);
});
