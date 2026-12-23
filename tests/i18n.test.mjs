/**
 * The Russian interface: every hover hint has its Russian twin, the dictionary has no key twice,
 * and the patterns turn the numbers of the instruments and the board into Russian.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runInNewContext } from "node:vm";

const src = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const win = { document: undefined };
win.window = win;
for (const f of ["hints.js", "i18n-ru.js", "i18n-hints-ru.js"]) runInNewContext(src(f), { window: win, setTimeout, console }, { filename: f });
const { Hints, I18N_RU, I18N_HINTS_RU } = win;

test("every hint of hints.js has a Russian one, by the same key", () => {
  for (const cat of ["parts", "fields", "labels"]) {
    const missing = Object.keys(Hints[cat]).filter(k => !I18N_HINTS_RU[cat][k]);
    assert.deepEqual(missing, [], `${cat} without Russian`);
    const stray = Object.keys(I18N_HINTS_RU[cat]).filter(k => !(k in Hints[cat]));
    assert.deepEqual(stray, [], `${cat} in Russian that hints.js no longer has`);
  }
});

test("a formula line of a hint stays a formula line in Russian", () => {
  for (const cat of ["fields", "labels"])
    for (const [k, en] of Object.entries(Hints[cat])) {
      const f = l => l.split("\n").filter(x => x.startsWith("= ")).length;
      assert.equal(f(I18N_HINTS_RU[cat][k]), f(en), `${cat} ${k}`);
    }
});

test("the dictionary has no English text twice", () => {
  const keys = [...src("i18n-ru.js").matchAll(/^ {4}("(?:[^"\\]|\\.)*"): "/gm)].map(m => JSON.parse(m[1]));
  const seen = new Set(), twice = keys.filter(k => seen.has(k) || !seen.add(k));
  assert.deepEqual(twice, []);
  assert.ok(Object.keys(I18N_RU.text).length > 1500);
});

test("numbers of the instruments and the board", () => {
  const ru = t => { for (const [re, to] of I18N_RU.patterns) if (to && re.test(t)) return t.replace(re, to); return null; };
  assert.equal(ru("500µs/div"), "500 мкс/дел");
  assert.equal(ru("20mV/div"), "20 мВ/дел");
  assert.equal(ru("THD 0.304 %"), "КНИ 0.304 %");
  assert.equal(ru("0 – 20 kHz"), "0 – 20 кГц");
  assert.equal(ru("4 pads, 93.8 mm of track, 5.10 mA DC"), "площадок: 4, дорожек 93.8 мм, 5.10 мА пост.");
  assert.equal(ru("15 placed of 15"), "поставлено 15 из 15");
  assert.equal(ru("Tube socket, Noval (B9A), top view"), "Ламповая панель, новал (B9A), вид сверху");
  assert.equal(ru("Axial, 10.16 mm lead spacing"), "Аксиальный, шаг выводов 10.16 мм");
});

test("the notes of the models: every phrase known, or left alone; numbers in their places", () => {
  const n = I18N_RU.note;
  assert.equal(n("J113 · 35 V 0.05 A · switch, mute"), "J113 · 35 В 0.05 А · ключ, отключение звука");
  assert.equal(n("3 V CR2032 lithium coin cell"), "Литиевая таблетка 3 В CR2032");
  assert.equal(n("LT1083 · adjustable low dropout, 7.5 A (1.3 V at 7.5 A)"), "LT1083 · регулируемый с малым падением, 7.5 А (1.3 В при 7.5 А)");
  assert.equal(n("J113 · switch, something nobody wrote yet"), null, "never half English");
  for (const t of ["line", "open", "EL84", "GND", "my own net 5"]) assert.equal(n(t), null, t);
});

// The Russian manual (help-ru.html) is a translation of help.html, kept in step with it: the same
// sections, anchors, links, key caps, code and tables, in the same order. Add a paragraph, list
// item or row to one and this fails until the other has it too.
test("the Russian manual has the English one's structure", () => {
  const en = src("help.html"), ru = src("help-ru.html");
  const all = (s, re) => [...s.matchAll(re)].map(m => m[1]);
  assert.deepEqual(all(ru, /\sid="([^"]+)"/g), all(en, /\sid="([^"]+)"/g), "the same ids, in order");
  assert.deepEqual(all(ru, /href="([^"]+)"/g), all(en, /href="([^"]+)"/g), "the same links, in order");
  assert.deepEqual(all(ru, /<(code|pre)>([^<]*)</g).length, all(en, /<(code|pre)>([^<]*)</g).length, "the same code");
  for (const tag of ["h2", "h3", "h4", "p", "li", "tr", "td", "table", "kbd", "code", "pre", "ul", "ol", "div"])
    assert.equal((ru.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length, (en.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length, `<${tag}> count`);
  assert.deepEqual(all(ru, /<script src="([^"]+)"/g), all(en, /<script src="([^"]+)"/g), "the same scripts");
  assert.match(ru, /<html lang="ru">/);
  // each page sends the reader to the other when the interface is in the other language
  assert.match(en, /tubecad_lang"\) === "ru"\) location\.replace\("help-ru\.html"/);
  assert.match(ru, /tubecad_lang"\) === "en"\) location\.replace\("help\.html"/);
  // headings and the lead are Russian
  const heads = all(ru, /<h[23][^>]*>([^<]+)</g);
  assert.ok(heads.every(h => /[а-яё]/i.test(h)), "every heading in Russian: " + heads.filter(h => !/[а-яё]/i.test(h)).join(", "));
});

// The manual's pictures (tests/help/run.mjs makes them): both manuals show the same ones, each has its
// entry in help/media.js and its files, and a Russian copy where the entry says so.
test("every picture of the manuals is there, in both languages", () => {
  const en = src("help.html"), ru = src("help-ru.html");
  const figs = s => [...s.matchAll(/data-fig="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(figs(ru), figs(en), "the same pictures, in order");
  assert.ok(figs(en).length >= 50, "pictures in the manual");
  const box = {}; runInNewContext(src("help/media.js"), { window: box });
  const M = box.HELP_MEDIA;
  for (const name of new Set(figs(en))) {
    const m = M[name]; assert.ok(m, `help/media.js has ${name}`);
    for (const dir of m.ru ? ["help/", "help/ru/"] : ["help/"]) {
      assert.ok(existsSync(new URL("../" + dir + name + ".webp", import.meta.url)), dir + name + ".webp");
      if (m.anim) assert.ok(existsSync(new URL("../" + dir + name + ".anim.webp", import.meta.url)), dir + name + ".anim.webp");
    }
  }
  assert.deepEqual(Object.keys(M).filter(k => !figs(en).includes(k)), [], "no picture left unused");
});
