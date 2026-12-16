/* Command search (Ctrl+K): every menu item and toolbar button of the CAD window in one searchable
   list, as in VS Code's or KiCad's command palette. Typing filters by the words of the label, its
   menu and its tooltip; ↑ ↓ pick, Enter runs, Esc closes. The examples of the gallery open from it,
   and the last line hands the words to the parts panel's search, to place a part.
   CadCmdSearch.setup({ header, examples() → [{ title, file }], openExample(e), searchParts(text) })
   returns { open(), close(), items(), run(item), find(text) }. The list is read from the page each
   time it opens, so a menu item added later, a recent file or the language in use is in it. */
(function (root) {
  "use strict";
  const RECENT = "tubecad_cmd_recent";
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const ru = () => !!(root.I18n && root.I18n.lang === "ru");
  const T = (en, rus) => (ru() ? rus : en);

  function setup(o) {
    const header = o.header || document.querySelector("header");
    let box = null, input = null, list = null, shown = [], at = 0, opener = null;

    // the visible text of a button without its <kbd> note and icons
    const textOf = el => { const c = el.cloneNode(true); c.querySelectorAll("kbd, svg, .ico").forEach(k => k.remove()); return c.textContent.replace(/\s+/g, " ").trim(); };
    const keyOf = el => { const k = el.querySelector("kbd"); return k ? k.textContent.trim() : ""; };
    // every command the page offers now: { id, label, key, where, title, el }
    function items() {
      const out = [], seen = new Set();
      const add = (el, label, where) => {
        if (!label || el.disabled && el.closest("#recent-list")) return;
        const id = el.id || (el.dataset.lang ? "lang-" + el.dataset.lang : "") || (where + ":" + label);
        if (seen.has(id)) return; seen.add(id);
        // in Russian the English name finds it too (people know the commands by either)
        const en = ru() && root.I18n.en ? root.I18n.en(label) || "" : "";
        out.push({ id, label, en, key: keyOf(el), where, title: el.title || "", el, check: el.classList.contains("check"), active: el.classList.contains("active"), disabled: !!el.disabled });
      };
      header.querySelectorAll(".menu").forEach(m => {
        const btn = m.querySelector(":scope > .btn");
        const menuName = btn ? (textOf(btn).replace(/\s*▾\s*$/, "") || btn.getAttribute("aria-label") || "") : "";
        let head = "";
        m.querySelectorAll(".menu-list > *").forEach(el => {
          if (el.classList.contains("menu-sep")) { head = ""; return; }
          if (el.classList.contains("menu-head")) { head = el.textContent.trim(); return; }
          if (el.classList.contains("menu-item")) { add(el, textOf(el), menuName + (head ? " › " + head : "")); return; }
          el.querySelectorAll && el.querySelectorAll(".menu-item").forEach(x => add(x, textOf(x), menuName + (head ? " › " + head : "")));
        });
      });
      // toolbar buttons that are not a menu's own button
      header.querySelectorAll("button.btn[id]").forEach(el => {
        if (el.closest(".menu-list") || (el.parentElement && el.parentElement.classList.contains("menu") && el.parentElement.querySelector(":scope > .btn") === el)) return;
        if (el.offsetParent === null && !el.closest(".more-list")) return;
        const label = textOf(el) || el.getAttribute("aria-label") || (el.title || "").split(/[.:(]/)[0].trim();
        add(el, label, T("Toolbar", "Панель"));
      });
      return out;
    }
    // how well an item fits the words typed: 0 = not at all
    function score(it, words) {
      const L = it.label.toLowerCase(), all = (it.label + " " + it.where + " " + it.title + " " + it.key + " " + (it.en || "")).toLowerCase();
      let s = 0;
      for (const w of words) {
        if (!all.includes(w)) return 0;
        s += L.startsWith(w) ? 40 : new RegExp("(^|[\\s(/·-])" + w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(L) ? 25 : L.includes(w) ? 15 : it.where.toLowerCase().includes(w) ? 8 : 3;
      }
      return s - L.length / 100;
    }
    const recent = () => { try { const r = JSON.parse(localStorage.getItem(RECENT) || "[]"); return Array.isArray(r) ? r : []; } catch (e) { return []; } };
    const remember = id => { try { localStorage.setItem(RECENT, JSON.stringify([id].concat(recent().filter(x => x !== id)).slice(0, 6))); } catch (e) { /* no storage */ } };

    function find(text) {
      const words = String(text || "").toLowerCase().split(/\s+/).filter(Boolean), all = items();
      if (!words.length) {
        const r = recent(), mine = r.map(id => all.find(i => i.id === id)).filter(Boolean).map(i => Object.assign({ recent: true }, i));
        return mine.concat(all.filter(i => !r.includes(i.id)));
      }
      const hits = all.map(i => [i, score(i, words)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);
      const ex = (o.examples ? o.examples() : []).map(e => ({ id: "example:" + e.file, label: e.title, where: T("Gallery", "Галерея"), title: e.file, key: "", example: e }))
        .map(i => [i, score(i, words)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
      const parts = o.searchParts ? [{ id: "parts", label: T(`Find “${text.trim()}” in the parts`, `Найти «${text.trim()}» в деталях`), where: T("Parts", "Детали"), title: "", key: "", parts: text.trim() }] : [];
      return hits.concat(ex, parts);
    }
    function render() {
      shown = find(input.value);
      at = Math.max(0, Math.min(at, shown.length - 1));
      list.innerHTML = shown.length ? shown.map((it, i) => `<div class="cs-item${i === at ? " on" : ""}${it.disabled ? " off" : ""}" role="option" aria-selected="${i === at}" data-i="${i}" title="${esc(it.title)}">`
        + `<span class="cs-label">${it.check ? `<span class="cs-tick">${it.active ? "✓" : ""}</span>` : ""}${esc(it.label)}</span>`
        + `<span class="cs-where">${it.recent ? T("recently used · ", "недавно · ") : ""}${esc(it.where)}</span>${it.key ? `<kbd>${esc(it.key)}</kbd>` : ""}</div>`).join("")
        : `<div class="cs-none">${T("No command has these words.", "Нет команды с этими словами.")}</div>`;
      const on = list.querySelector(".cs-item.on"); if (on) on.scrollIntoView({ block: "nearest" });
    }
    function run(it) {
      if (!it || it.disabled) return false;
      close();
      if (it.example) { remember(it.id); o.openExample(it.example); return true; }
      if (it.parts !== undefined) { o.searchParts(it.parts); return true; }
      remember(it.id);
      // a menu item runs as if clicked in its menu (handlers read the click), with its menu closed
      it.el.click();
      return true;
    }
    function build() {
      box = document.createElement("div");
      box.id = "cmd-search"; box.className = "cs-back"; box.hidden = true;
      box.innerHTML = `<div class="cs-box" role="dialog" aria-label="${T("Command search", "Поиск команд")}">
        <input id="cmd-search-input" type="search" autocomplete="off" spellcheck="false" placeholder="${T("Type a command, a menu item or an example…", "Введите команду, пункт меню или пример…")}" aria-controls="cmd-search-list">
        <div id="cmd-search-list" class="cs-list" role="listbox"></div>
        <div class="cs-foot">${T("↑ ↓ choose · Enter run · Esc close", "↑ ↓ выбор · Enter выполнить · Esc закрыть")}</div></div>`;
      document.body.appendChild(box);
      input = box.querySelector("input"); list = box.querySelector(".cs-list");
      if (root.UiKit && root.UiKit.noAutofill) root.UiKit.noAutofill(input);
      input.addEventListener("input", () => { at = 0; render(); });
      input.addEventListener("keydown", e => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length); render(); }
        else if (e.key === "PageDown" || e.key === "PageUp") { e.preventDefault(); at = Math.max(0, Math.min(shown.length - 1, at + (e.key === "PageDown" ? 8 : -8))); render(); }
        else if (e.key === "Enter") { e.preventDefault(); run(shown[at]); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
      });
      list.addEventListener("mousemove", e => { const r = e.target.closest(".cs-item"); if (r && +r.dataset.i !== at) { at = +r.dataset.i; list.querySelectorAll(".cs-item").forEach((x, i) => { x.classList.toggle("on", i === at); x.setAttribute("aria-selected", String(i === at)); }); } });
      list.addEventListener("click", e => { const r = e.target.closest(".cs-item"); if (r) run(shown[+r.dataset.i]); });
      box.addEventListener("mousedown", e => { if (e.target === box) close(); });
    }
    function open() {
      if (!box) build();
      header.querySelectorAll(".menu-list").forEach(l => { l.hidden = true; });
      opener = document.activeElement;
      box.hidden = false; input.value = ""; at = 0; render(); input.focus();
    }
    function close() {
      if (!box || box.hidden) return;
      box.hidden = true;
      if (opener && opener.focus && document.contains(opener)) opener.focus();
    }
    return { open, close, items, find, run, isOpen: () => !!box && !box.hidden, el: () => box };
  }
  root.CadCmdSearch = { setup };
})(typeof window !== "undefined" ? window : globalThis);
