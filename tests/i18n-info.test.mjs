/**
 * The Russian of the explanations under a selected part (i18n-info-ru.js): every explanation the
 * library can show, for every model and option of every part, has all its sentences in Russian.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const src = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const win = { console, setTimeout, performance, atob };
win.window = win.self = win.globalThis = win;
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "i18n-ru.js", "i18n-info-ru.js"]) runInNewContext(src(f), win, { filename: f });
const { I18N_RU: D } = win, LIB = win.CadLib.LIB;

// every text info() gives: each option of each list alone, with each option of the short lists, and
// each number at zero, much smaller, larger and at 1
const texts = new Map();
for (const [type, def] of Object.entries(LIB)) {
  if (typeof def.info !== "function") continue;
  const part = (params, label = "X1") => ({ id: "x", type, label, x: 0, y: 0, rot: 0, params });
  const read = (params, label) => { const s = def.info(part({ ...params }, label)); if (typeof s === "string" && s) texts.set(s.replace(/\s+/g, " ").trim(), type); };
  const options = (f, params) => f.when && !f.when(part(params)) ? [] : (typeof f.options === "function" ? f.options(part(params)) : f.options).map(o => Array.isArray(o) ? o[0] : o);
  const applied = (f, v) => { const c = part({ ...def.defaults, [f.key]: v }); if (typeof f.apply === "function") f.apply(c, v); return c.params; };
  const base = { ...def.defaults }, lists = (def.fields || []).filter(f => f.options);
  read(base); read(base, "U12.2"); read(base, "DA3");   // some name the other halves of a package by the designator
  for (const f of lists) for (const v of options(f, base)) {
    const params = applied(f, v);
    read(params); read({ ...base, [f.key]: v });
    for (const g of lists) { if (g === f) continue; const o = options(g, params); if (o.length <= 12) for (const w of o) read({ ...params, [g.key]: w }); }
  }
  for (const f of def.fields || []) {
    const b = base[f.key]; if (f.options || typeof b !== "number") continue;
    for (const v of [0, b / 1000, b * 3, b * 1000, 1]) read({ ...base, [f.key]: v });
  }
}

test("every explanation under a selected part is in Russian", () => {
  assert.ok(texts.size > 3000, `${texts.size} explanations read`);
  const english = [...texts].filter(([t]) => D.info(t, true) === null).map(([t, type]) => `${type}: ${t.slice(0, 300)}`);
  assert.deepEqual(english, [], "add the new sentence to i18n-info-ru.js");
});

test("every part has its list of fields (the inspector goes through it)", () => {
  assert.deepEqual(Object.keys(LIB).filter(t => !Array.isArray(LIB[t].fields)), []);
});

test("explanations have no holes, in either language", () => {
  for (const [t, type] of texts) {
    assert.doesNotMatch(t, /(?<!x: )undefined|NaN|\[object/, type);
    // eslint-disable-next-line no-control-regex
    assert.doesNotMatch(D.info(t, true), /undefined|NaN|null|[\x01\x02]/, `${type}: ${t.slice(0, 200)}`);
  }
});

test("numbers and units of an explanation are written the Russian way, names stay", () => {
  assert.match(D.info("BY228: controlled-recovery damper 3 A, 1500 V (SOD-64): HV supplies, snubbers, DO-201AD.", true), /^BY228: .*3 А, 1500 В \(SOD-64\).*DO-201AD\.$/);
  assert.equal(D.info("Nothing the program ever says about a part.", true), null);
});

test("a text with one unknown sentence keeps only that one in English", () => {
  const [known] = [...texts].find(([t]) => t.length > 200);
  const ru = D.info(known + " An unheard-of remark about nothing.", false);
  assert.ok(ru.startsWith(D.info(known, true)) && ru.endsWith("An unheard-of remark about nothing."), ru);
  assert.equal(D.info(known + " An unheard-of remark about nothing.", true), null);
});
