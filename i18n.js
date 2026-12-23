/* Interface language: English (the source) or Russian. The pages are written in English; in
   Russian every text and tooltip found in the dictionary (i18n-ru.js) is swapped in place, and
   whatever the scripts write later (menus, the inspector, the status line) is swapped as it
   appears, by a MutationObserver. Texts with numbers in them go by patterns. Whatever is not
   in the dictionary stays English; the drawing on the canvas is never translated.
   The choice is kept in this browser (localStorage) and every open window follows it. */
(function (root) {
  "use strict";
  const KEY = "tubecad_lang", ATTRS = ["title", "placeholder", "aria-label"];
  const get = () => { try { return localStorage.getItem(KEY) === "ru" ? "ru" : "en"; } catch (e) { return "en"; } };
  let lang = get(), observer = null, busy = false;
  const origText = new WeakMap(), origAttr = new WeakMap();

  // the Russian of one English text: the dictionary, else the patterns, else null
  function ru(text) {
    const D = root.I18N_RU; if (!D) return null;
    const key = text.replace(/\s+/g, " ").trim(); if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(D.text, key)) return D.text[key];
    if (D.info) { const t = D.info(key, true); if (t !== null) return t; }   // an explanation under a selected part, sentence by sentence (i18n-info-ru.js)
    for (const [re, to] of D.patterns) { const m = key.match(re); if (!m) continue; const t = typeof to === "function" ? to(...m) : key.replace(re, to); if (t !== null) return t; }   // null: not this pattern's text after all
    if (D.note) { const t = D.note(key); if (t !== null) return t; }
    if (D.info) { const t = D.info(key, false); if (t !== null) return t; }
    // a text made of pieces ("R1 · Resistor", "EL84 — Power Output Pentode"): each piece on its own
    for (const sep of [" · ", " — ", ": "]) {
      if (!key.includes(sep)) continue;
      let any = false;
      const out = key.split(sep).map(p => { const t = ru(p); if (t !== null) { any = true; return t; } return p; });
      if (any) return out.join(sep);
    }
    return null;
  }
  // the dictionary's own entry for a text, no patterns
  function exact(text) {
    const D = root.I18N_RU, key = text.replace(/\s+/g, " ").trim();
    return D && key && Object.prototype.hasOwnProperty.call(D.text, key) ? D.text[key] : null;
  }
  // the English of a Russian text the dictionary gave (exact entries only)
  let EN = null;
  function en(text) {
    const D = root.I18N_RU; if (!D) return null;
    if (!EN) { EN = new Map(); for (const [k, v] of Object.entries(D.text)) if (!EN.has(v)) EN.set(v, k); }
    return EN.get(String(text).replace(/\s+/g, " ").trim()) || null;
  }
  // a text with the spaces round it kept
  const keepSpace = (orig, t) => orig.match(/^\s*/)[0] + t + orig.match(/\s*$/)[0];

  function doText(n) {
    const p = n.parentNode; if (!p || /^(SCRIPT|STYLE|TEXTAREA|CODE)$/.test(p.nodeName) || p.closest && p.closest("[data-i18n-skip]")) return;
    const cur = n.nodeValue, had = origText.get(n);
    // the script changed it since: that is the new English
    const en = had && (cur === had.ru) ? had.en : cur;
    if (lang === "en") { if (had && cur === had.ru) n.nodeValue = had.en; origText.delete(n); return; }
    // a key cap (<kbd>): keys stay as they are; words (a menu item's "under the schematic", the
    // keys list's "right-click") only by an exact dictionary entry, never by the patterns
    const t = p.nodeName === "KBD" ? exact(en) : ru(en); if (t === null) { origText.delete(n); return; }
    const out = keepSpace(en, t); origText.set(n, { en, ru: out }); if (cur !== out) n.nodeValue = out;
  }
  function doAttrs(el) {
    let saved = origAttr.get(el);
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const cur = el.getAttribute(a), had = saved && saved[a], en = had && cur === had.ru ? had.en : cur;
      if (lang === "en") { if (had && cur === had.ru) el.setAttribute(a, had.en); if (saved) delete saved[a]; continue; }
      const t = ru(en); if (t === null) { if (saved) delete saved[a]; continue; }
      if (!saved) origAttr.set(el, saved = {});
      saved[a] = { en, ru: t }; if (cur !== t) el.setAttribute(a, t);
    }
  }
  function walk(node) {
    if (node.nodeType === 3) { doText(node); return; }
    if (node.nodeType !== 1) return;
    doAttrs(node);
    const w = document.createTreeWalker(node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeType === 3) doText(n); else doAttrs(n);
  }
  function apply() {
    busy = true;
    try { walk(document.body); extra.forEach(walk); if (document.title) { const t = lang === "ru" ? ru(document.title) : null; if (t) document.title = t; } }
    finally { busy = false; }
    document.documentElement.lang = lang;
    document.querySelectorAll("[data-lang]").forEach(b => { const on = b.dataset.lang === lang; b.setAttribute(b.getAttribute("role") === "menuitemradio" ? "aria-checked" : "aria-pressed", String(on)); b.classList.toggle("active", on); });
    // the one-button switch names the language it switches to
    document.querySelectorAll("[data-lang-toggle]").forEach(b => { b.textContent = lang === "ru" ? "EN" : "RU"; b.title = lang === "ru" ? "Interface in English" : "Интерфейс на русском"; });
  }
  // more roots to translate and watch: the CAD's panel moved into a window of its own (cad-dock.js)
  const extra = new Set();
  function addRoot(el) { extra.add(el); if (observer) observer.observe(el, OBS); if (lang !== "en") { busy = true; try { walk(el); } finally { busy = false; } } }
  function removeRoot(el) { extra.delete(el); }
  const OBS = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS };
  function watch() {
    if (observer || !root.MutationObserver) return;
    observer = new MutationObserver(list => {
      if (busy || lang === "en") return;
      busy = true;
      try {
        for (const m of list) {
          if (m.type === "childList") m.addedNodes.forEach(walk);
          else if (m.type === "characterData") doText(m.target);
          else if (m.type === "attributes") doAttrs(m.target);
        }
      } finally { busy = false; }
    });
    observer.observe(document.body, OBS);
  }
  // the Russian dictionaries (about 1.5 MB) are not loaded for an English page: the page loads them at
  // its start only when Russian was chosen, and a switch to Russian loads them here first
  const V = (document.currentScript && document.currentScript.src.split("?")[1]) || "";
  let loading = null;
  function dictionaries() {
    if (root.I18N_RU && root.I18N_HINTS_RU) return Promise.resolve();
    if (!loading) {
      const one = f => new Promise((ok, fail) => { const s = document.createElement("script"); s.src = f + (V ? "?" + V : ""); s.onload = ok; s.onerror = fail; document.head.appendChild(s); });
      loading = (root.I18N_RU ? Promise.resolve() : one("i18n-ru.js")).then(() => {
        // texts other scripts brought with them (about.js) join the dictionary
        (root.I18N_EXTRA || []).forEach(T => { for (const [k, v] of Object.entries(T)) if (!(k in root.I18N_RU.text)) root.I18N_RU.text[k] = v; });
        return root.I18N_HINTS_RU ? null : one("i18n-hints-ru.js");
      }).then(() => root.I18N_PARTS && !root.I18N_RU.info ? one("i18n-info-ru.js") : null)   // the circuit editor's explanations of parts
        .catch(e => { loading = null; throw e; });
    }
    return loading;
  }
  function set(l) {
    const to = l === "ru" ? "ru" : "en";
    try { localStorage.setItem(KEY, to); } catch (e) { /* private mode: this page only */ }
    if (to === "ru" && !root.I18N_RU) return dictionaries().then(() => { lang = to; apply(); }, () => { /* offline: stays English */ });
    lang = to; apply();
    return Promise.resolve();
  }
  // another window changed the language
  root.addEventListener("storage", e => { if (e.key === KEY && get() !== lang) { const to = get(); (to === "ru" ? dictionaries() : Promise.resolve()).then(() => { lang = to; apply(); }, () => {}); } });
  function start() {
    // the switch: any element with data-lang="en" / "ru", or data-lang-toggle (one button, flips)
    document.addEventListener("click", e => {
      const b = e.target.closest && e.target.closest("[data-lang], [data-lang-toggle]");
      if (b) set(b.hasAttribute("data-lang-toggle") ? (lang === "ru" ? "en" : "ru") : b.dataset.lang);
    });
    watch(); apply();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  // Russian chosen but its dictionaries are not on the page (a page that does not load them at its
  // start): load them, then translate
  if (lang === "ru" && !root.I18N_RU) dictionaries().then(apply, () => {});
  root.I18n = { get lang() { return lang; }, set, ru, en, apply, addRoot, removeRoot, dictionaries };
})(window);
