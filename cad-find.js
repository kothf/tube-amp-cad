/* Find on the schematic (Ctrl+F): a bar over the sheet that finds parts by designator, value, part
   name or model, and net names (net labels, rails, sheet connectors and ports) and the text of
   notes, on every sheet. Each match gets an orange frame; Enter (or ▼) goes to the next one,
   Shift+Enter (▲) back: it is selected, its sheet comes on screen and the view centres on it.
   Esc closes and keeps the selection. Board has its own find (the panels' filter).
   CadFind({ S, LIB, compBBox, render, updateInspector, getCanvas, fitBox, frames, host })
   → { open(), close(), isOpen(), matches(), next(dir), draw(ctx) }. */
(function (root) {
  "use strict";
  const ru = () => !!(root.I18n && root.I18n.lang === "ru");
  const T = (en, r) => (ru() ? r : en);
  const SKIP = new Set(["frame", "ground", "bus", "junction"]);

  function CadFind(o) {
    const { S, LIB } = o;
    let bar = null, input = null, count = null, list = [], at = -1, open = false;

    // the words a part is found by: designator, value, name, and every text field it has
    function textsOf(c) {
      const def = LIB[c.type] || {}, out = [c.label || ""];
      try { if (def.value) out.push(String(def.value(c) || "")); } catch (e) { /* a value that needs the simulation */ }
      out.push(def.name || "");
      Object.keys(c.params || {}).forEach(k => { const v = c.params[k]; if (typeof v === "string" && v.length < 400 && !/^(flip|nc|shown|side|dir)$/.test(k)) out.push(v); });
      return out.filter(Boolean);
    }
    // how well a part fits: 3 its designator exactly, 2 a word starts with the text, 1 it contains it
    function score(c, q) {
      const ts = textsOf(c).map(t => t.toLowerCase());
      if ((c.label || "").toLowerCase() === q) return 3;
      if (ts.some(t => t === q || t.split(/[\s,·/()]+/).some(w => w.startsWith(q)))) return 2;
      return ts.some(t => t.includes(q)) ? 1 : 0;
    }
    // reading order: sheet by sheet, then top to bottom, left to right
    function sheetIndex(c) {
      const fs = o.frames(), b = o.compBBox(c), x = (b.x1 + b.x2) / 2, y = (b.y1 + b.y2) / 2;
      const i = fs.findIndex(f => { const fb = o.compBBox(f); return x >= fb.x1 && x <= fb.x2 && y >= fb.y1 && y <= fb.y2; });
      return i < 0 ? fs.length : i;
    }
    function search(text) {
      const q = String(text || "").trim().toLowerCase();
      if (!q) return [];
      return S.comps.filter(c => !SKIP.has(c.type) && LIB[c.type]).map(c => ({ c, s: score(c, q) })).filter(m => m.s > 0)
        .map(m => { const b = o.compBBox(m.c); return { c: m.c, s: m.s, sheet: sheetIndex(m.c), x: b.x1, y: b.y1 }; })
        // an exact designator first, then reading order
        .sort((a, b) => (b.s === 3) - (a.s === 3) || a.sheet - b.sheet || (Math.abs(a.y - b.y) > 30 ? a.y - b.y : a.x - b.x))
        .map(m => m.c);
    }
    function show() {
      const m = list[at];
      if (!count) return;
      count.textContent = !input.value.trim() ? "" : list.length ? `${at + 1} / ${list.length}` : T("no match", "не найдено");
      count.classList.toggle("none", !!input.value.trim() && !list.length);
      if (!m) { o.render(); return; }
      S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(m.id);
      // bring it on screen: centred, at a scale where a part reads (zooming in only when it is tiny)
      const cv = o.getCanvas(), b = o.compBBox(m), cx = (b.x1 + b.x2) / 2, cy = (b.y1 + b.y2) / 2;
      const sx = cx * S.view.scale + S.view.ox, sy = cy * S.view.scale + S.view.oy;
      if (S.view.scale < 0.6) { const s = 1; S.view.scale = s; S.view.ox = cv.clientWidth / 2 - cx * s; S.view.oy = cv.clientHeight / 2 - cy * s; if (o.zoomed) o.zoomed(); }
      else if (sx < 60 || sy < 60 || sx > cv.clientWidth - 60 || sy > cv.clientHeight - 60) { S.view.ox = cv.clientWidth / 2 - cx * S.view.scale; S.view.oy = cv.clientHeight / 2 - cy * S.view.scale; }
      const nav = document.getElementById("sheet-nav"), fs = o.frames(), si = sheetIndex(m);
      if (nav && fs[si]) nav.value = fs[si].id;
      o.updateInspector(); o.render();
    }
    function update() { list = search(input.value); at = list.length ? 0 : -1; show(); }
    function next(dir) {
      if (!list.length) return;
      at = (at + (dir < 0 ? -1 : 1) + list.length) % list.length; show();
    }
    function build() {
      bar = document.createElement("div");
      bar.id = "find-bar"; bar.className = "find-bar"; bar.hidden = true; bar.setAttribute("role", "search");
      bar.innerHTML = `<input id="find-input" type="search" autocomplete="off" spellcheck="false" placeholder="${T("Find a part, value or net…", "Найти деталь, номинал или цепь…")}" aria-label="${T("Find on the schematic", "Найти на схеме")}" title="${T("Designator (R5), value (47k), part or model (EL84), net label or rail name (B+), note text. Enter: next, Shift+Enter: previous, Esc: close", "Обозначение (R5), номинал (47k), деталь или модель (EL84), имя метки цепи или шины питания (B+), текст заметки. Enter: следующее, Shift+Enter: предыдущее, Esc: закрыть")}">
        <span class="find-count" id="find-count" aria-live="polite"></span>
        <button class="btn ib" id="find-prev" title="${T("Previous match (Shift+Enter)", "Предыдущее совпадение (Shift+Enter)")}" aria-label="${T("Previous", "Предыдущее")}">▲</button>
        <button class="btn ib" id="find-next" title="${T("Next match (Enter)", "Следующее совпадение (Enter)")}" aria-label="${T("Next", "Следующее")}">▼</button>
        <button class="btn ib" id="find-close" title="${T("Close (Esc)", "Закрыть (Esc)")}" aria-label="${T("Close", "Закрыть")}">×</button>`;
      (o.host || document.body).appendChild(bar);
      input = bar.querySelector("input"); count = bar.querySelector(".find-count");
      if (root.UiKit && root.UiKit.noAutofill) root.UiKit.noAutofill(input);
      input.addEventListener("input", update);
      input.addEventListener("keydown", e => {
        if (e.key === "Enter") { e.preventDefault(); next(e.shiftKey ? -1 : 1); }
        else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
        else if ((e.ctrlKey || e.metaKey) && (e.code === "KeyF")) { e.preventDefault(); input.select(); }
      });
      bar.querySelector("#find-prev").onclick = () => next(-1);
      bar.querySelector("#find-next").onclick = () => next(1);
      bar.querySelector("#find-close").onclick = () => close();
    }
    function openBar(text) {
      if (!bar) build();
      bar.hidden = false; open = true;
      if (text !== undefined) input.value = text;
      input.focus(); input.select();
      update();
    }
    function close() {
      if (!bar || bar.hidden) return;
      bar.hidden = true; open = false; list = []; at = -1;
      const cv = o.getCanvas(); if (cv && cv.focus) cv.focus();
      o.render();
    }
    // an orange frame round every match (the current one thicker), drawn in sheet coordinates
    function draw(ctx) {
      if (!open || !list.length) return;
      ctx.save(); ctx.strokeStyle = "#ff9f1c"; ctx.setLineDash([]);
      list.forEach((c, i) => {
        if (!S.comps.includes(c)) return;
        const b = o.compBBox(c), p = 4 / Math.max(S.view.scale, 0.2);
        ctx.lineWidth = (i === at ? 3 : 1.5) / Math.max(S.view.scale, 0.2);
        ctx.globalAlpha = i === at ? 1 : 0.7;
        ctx.strokeRect(b.x1 - p, b.y1 - p, b.x2 - b.x1 + 2 * p, b.y2 - b.y1 + 2 * p);
      });
      ctx.restore();
    }
    return { open: openBar, close, isOpen: () => open, matches: () => list.map(c => c.label || c.id), current: () => (list[at] || null), next, draw, search: t => search(t).map(c => c.label || c.id) };
  }
  root.CadFind = CadFind;
})(typeof window !== "undefined" ? window : globalThis);
