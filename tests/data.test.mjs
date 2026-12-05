/* The library's data, for every part, now and added later (3.339.0): each parts-panel part has its hover hint, each
   inspector field a hint, every panel label, field name and choice that is English text has its Russian, and no
   part, model or valve carries a value that is not a number (node --test). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext, runInNewContext } from "node:vm";
import { variants } from "./library-parts.mjs";
const src = f => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
for (const f of ["tube-db.js", "sim-engine.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js"]) runInThisContext(src(f), { filename: f });
const L = globalThis.CadLib;
const win = { addEventListener() {} };
win.window = win;
for (const f of ["hints.js", "i18n-ru.js", "i18n-hints-ru.js"]) runInNewContext(src(f), { window: win, setTimeout, console }, { filename: f });
runInNewContext(src("i18n.js"), { window: win, document: { readyState: "loading", addEventListener() {} }, localStorage: undefined }, { filename: "i18n.js" });
const { Hints, I18N_RU, I18n } = win;

const items = L.PALETTE.flatMap(g => (g.items || []).filter(Array.isArray));
const types = [...new Set(items.map(it => it[0]))];
const fieldsOf = t => (Array.isArray(L.LIB[t].fields) ? L.LIB[t].fields : []);
// as the inspector writes a field's name: with its unit
const fieldName = f => f.label + (f.unit && f.kind !== "range" ? ` (${f.unit})` : "");
const choices = f => (f.kind === "select" && Array.isArray(f.options) ? f.options.map(o => (Array.isArray(o) ? o[1] : o && typeof o === "object" ? o.label : o)).filter(s => typeof s === "string") : []);

test("every part in the parts panel has its hover hint, and every field of its inspector one", () => {
  assert.ok(types.length > 100, `${types.length} part types`);
  assert.deepEqual(types.filter(t => !Hints.parts[t]), [], "parts without a hint (Hints.parts in hints.js)");
  const bare = types.flatMap(t => fieldsOf(t).filter(f => f.key && f.kind !== "heading" && !(Hints.field(t, f.key) || Hints.label(f.label))).map(f => `${t}.${f.key} (${f.label})`));
  assert.deepEqual(bare, [], "fields without a hint (Hints.fields in hints.js)");
});

test("every panel label, field name and choice in English words has its Russian", () => {
  // a word the dictionary's English uses is English to translate; part numbers and makers' names are not
  const words = new Set();
  for (const k of Object.keys(I18N_RU.text)) for (const m of k.matchAll(/(?<![A-Za-z])[a-z]{3,}(?![A-Za-z])/g)) words.add(m[0]);
  const english = s => (s.match(/[A-Za-z]+/g) || []).some(w => w.length >= 3 && w !== w.toUpperCase() && words.has(w.toLowerCase()));
  const texts = new Set(L.PALETTE.map(g => g.group).filter(Boolean));
  items.forEach(it => it[2] && texts.add(it[2]));
  types.forEach(t => fieldsOf(t).forEach(f => { if (f.label) texts.add(fieldName(f)); choices(f).forEach(s => texts.add(s)); }));
  assert.ok(texts.size > 500, `${texts.size} texts`);
  const missing = [...texts].filter(s => english(s) && I18n.ru(s) === null);
  assert.deepEqual(missing, [], "English with no Russian (add them to i18n-ru.js)");
});

test("no part, model or valve has a value that is not a number", () => {
  const bad = [];
  for (const v of variants(L)) for (const [k, x] of Object.entries(v.params)) if (typeof x === "number" && !Number.isFinite(x)) bad.push(`${v.what}: ${k} = ${x}`);
  assert.deepEqual(bad, []);
});
