/* The help page (help.html, and its Russian translation help-ru.html): fills the parts reference,
   glossary and tube table from Hints, CadLib.LIB and TUBE_DATABASE, so the manual cannot drift from
   the app. On the Russian page the generated parts take their Russian from i18n-ru.js (names,
   labels) and i18n-hints-ru.js (the hint texts), as the app's own Russian interface does. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // ---- language: the page's own (help.html English, help-ru.html Russian) ------------------
  const RU = document.documentElement.lang === "ru";
  const D = (RU && window.I18N_RU && window.I18N_RU.text) || {};
  const P = (RU && window.I18N_RU && window.I18N_RU.patterns) || [];
  // the Russian of an English text as i18n.js finds it: the dictionary, the patterns, then piece by piece
  const ru = t => {
    const key = String(t).replace(/\s+/g, " ").trim(); if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(D, key)) return D[key];
    for (const [re, to] of P) { const m = key.match(re); if (m) return typeof to === "function" ? to(...m) : key.replace(re, to); }
    for (const sep of [" · ", " — ", ": "]) {
      if (!key.includes(sep)) continue;
      let any = false;
      const out = key.split(sep).map(x => { const y = ru(x); if (y !== null) { any = true; return y; } return x; });
      if (any) return out.join(sep);
    }
    return null;
  };
  const tr = t => (RU && t ? ru(t) ?? t : t);
  // a readout's label: as shown, or as the Board's rules show it with a unit ("Via drill" ← "Via drill (mm)")
  let DK = null;
  const glossLabel = k => {
    if (!RU) return k;
    const t = ru(k); if (t !== null) return t;
    if (!DK) DK = Object.keys(D);
    const w = DK.find(x => x.startsWith(k + " (") && !x.slice(k.length + 2).includes("("));
    return w ? D[w].replace(/\s*\([^()]*\)$/, "") : k;
  };
  // an inspector label with its unit, as the Russian inspector shows it ("Resistance (Ω)" → "Сопротивление (Ом)")
  const labelHTML = (label, unit) => {
    const both = RU && unit ? ru(`${label} (${unit})`) : null;
    if (both) return esc(both);
    return esc(tr(label)) + (unit ? ` <span class="opts">${esc(unit)}</span>` : "");
  };
  const L10N = { "Choices:": "Варианты:", "Field": "Поле", "Meaning": "Значение", "Label": "Надпись", "Sort": "Сортировать",
    "The parts list could not be built here": "Список деталей здесь построить не удалось", "version ": "версия ", "development build": "сборка для разработки",
    "Nothing found": "Ничего не найдено", "triode": "триод", "pentode": "пентод", "rectifier": "кенотрон", "datasheet": "даташит",
    "Passive": "Пассивные", "Switches & relays": "Переключатели и реле", "Transformers": "Трансформаторы", "Sources": "Источники", "Ground & connectors": "Земля и разъёмы",
    "Tubes": "Лампы", "Semiconductors": "Полупроводники", "Integrated circuits": "Микросхемы", "Microcontroller boards": "Платы микроконтроллеров", "Gas-discharge tubes": "Газоразрядные приборы", "Instruments": "Приборы", "Document": "Документ",
    "Tube operating point": "Рабочая точка лампы", "With signal": "С сигналом", "Circuit summary": "Сводка схемы", "Other parts": "Другие детали", "Ratings (curve tracer)": "Предельные значения (характериограф)",
    "Koren model coefficients": "Коэффициенты модели Корена", "Oscilloscope": "Осциллограф", "Spectrum analyzer": "Анализатор спектра", "Bode plotter": "АЧХ и ФЧХ", "Board rules": "Правила платы",
    "Tube": "Лампа", "Type": "Тип", "Kind": "Вид", "Socket": "Цоколь", "Heater": "Накал", "Capacitances pF": "Ёмкости пФ", "Source": "Источник" };
  const T = t => (RU && L10N[t]) || tr(t);
  // a hint in the page's language: Russian by the same keys as hints.js, line by line otherwise
  let HRU = null;
  const hint = t => {
    if (!RU || !t || !window.I18N_HINTS_RU) return t;
    if (!HRU) {
      HRU = new Map(); const H = window.Hints, R = window.I18N_HINTS_RU;
      for (const cat of ["parts", "fields", "labels"]) for (const [k, en] of Object.entries(H[cat] || {})) if (R[cat] && R[cat][k]) HRU.set(en, R[cat][k]);
      for (const [en, ru] of Object.entries(R.text || {})) HRU.set(en, ru);
    }
    return HRU.get(t) || String(t).split("\n").map(l => HRU.get(l) || tr(l)).join("\n");
  };
  const hintHTML = t => t ? t.split("\n").map(l => /^= /.test(l) ? `<code>${esc(l.slice(2))}</code>` : /^- /.test(l) ? `<p>• ${esc(l.slice(2))}</p>` : `<p>${esc(l)}</p>`).join("") : "";

  // ---- parts reference, from the part library and the hints ----------------
  try {
    const L = window.CadLib, H = window.Hints, host = $("parts-ref");
    const order = [["Passive", ["resistor", "pot", "capacitor", "electrolytic", "inductor", "speaker", "fuse", "ntc", "mov", "crystal", "antenna"]],
      ["Switches & relays", ["switch", "spst", "rotary", "relay", "vactrol"]],
      ["Transformers", ["opt_se", "opt_cat", "opt_pp", "ptx", "ptx_cat", "itx", "htx", "sovtx"]],
      ["Sources", ["vdc", "rail", "isrc", "siggen", "rfport", "spblock", "logicsrc", "mains", "pickup", "phono", "vcvs", "vccs"]], ["Ground & connectors", ["ground", "netlabel", "bus", "offsheet", "jack", "iec", "terminal", "header", "faston", "xt", "molex"]],
      ["Tubes", ["tube"]], ["Semiconductors", ["diode", "bridge", "zener", "led", "npn", "pnp", "nmos", "pmos", "njf", "pjf"]],
      ["Integrated circuits", ["opamp", "chipamp", "classd", "micpre", "mdrv", "bldcdrv", "darl", "gdrv", "protic", "daudio", "timer555", "logic", "reg", "tl431"]], ["Microcontroller boards", ["mcu"]], ["Gas-discharge tubes", ["gasreg", "neon", "eye"]], ["Instruments", ["scope"]], ["Document", ["frame", "note"]]];
    let h = "";
    order.forEach(([g, types]) => {
      h += `<h4>${esc(T(g))}</h4>`;
      types.forEach(t => {
        const d = L.LIB[t]; if (!d) return;
        const seen = new Set();
        const rows = (d.fields || []).filter(f => { if (f.kind === "heading") return false; if (seen.has(f.key)) return f.key !== "amp"; seen.add(f.key); return true; }).map(f => {
          const opts = Array.isArray(f.options) ? f.options.map(o => Array.isArray(o) ? o[1] : (o && (o.label || o.v)) || o).filter(x => typeof x === "string") : [];
          const unit = f.key === "amp" && t === "siggen" ? "Vpk · Vrms · dBV" : f.unit;
          const text = hint(H.field(t, f.key) || H.label(f.label) || "");
          return `<tr><td>${labelHTML(f.label, unit)}</td><td class="wrap hint-text">${hintHTML(text)}${opts.length ? `<span class="opts">${T("Choices:")} ${opts.map(o => esc(tr(o))).join(" · ")}</span>` : ""}</td></tr>`;
        }).join("");
        h += `<div class="part" id="part-${t}"><h3>${esc(tr(d.name))}<span class="tag">${t}</span></h3><p>${esc(hint(H.parts[t] || ""))}</p>${rows ? `<table><tr><th>${T("Field")}</th><th>${T("Meaning")}</th></tr>${rows}</table>` : ""}</div>`;
      });
    });
    host.innerHTML = h;
  } catch (e) { $("parts-ref").innerHTML = `<p class="warn">${T("The parts list could not be built here")} (${esc(e.message)}).</p>`; }

  // ---- glossary of readouts -------------------------------------------------
  try {
    const groups = [
      ["Tube operating point", ["Va (anode–cathode)", "Vg1k (bias)", "Vg2k (screen)", "Ia (anode current)", "Ig2 (screen current)", "Ig (grid current)", "Pa (dissipation)", "Pg2 (screen dissipation)", "Ik (cathode current)", "Vhk (cathode above heater)", "Vhk (heater above cathode)", "Grid circuit R (cathode bias)", "Grid circuit R (fixed bias)", "Rectified current", "Peak inverse voltage"]],
      ["With signal", ["Plate swing", "Grid swing", "Plate/grid gain", "THD at plate", "Average Pa"]],
      ["Circuit summary", ["Parts · wires · nets", "From DC supplies", "Output (speakers)", "Tubes (anode + screen)", "Transistors", "Op-amps", "Resistors"]],
      ["Other parts", ["Voltage", "Current (DC)", "Current supplied", "DC drop", "DC voltage across", "Dissipation", "Power (avg)", "Wiper DC", "Primary DC current", "Voltage (A–K)", "Current (A→K)", "hFE (Ic/Ib)", "Ib"]],
      ["Ratings (curve tracer)", ["Va max", "Pa max", "Pg2 max", "Vg2 max", "Ik max", "Vhk max", "Rg max", "Heater", "Pins"]],
      ["Koren model coefficients", ["µ", "µ (g1–g2)", "kg1", "kp", "kvb", "x", "kg2", "knee vk", "slope λ", "screen share ks", "gm", "rp"]],
      ["Oscilloscope", ["Analysis", "Duration", "Volts/div", "Coupling", "Time/div", "Trigger source", "Slope", "Scope part"]],
      ["Spectrum analyzer", ["Span", "Units", "Frequency axis", "Scale", "Input", "Harmonic", "Other components"]],
      ["Bode plotter", ["Traces", "Gain", "Range", "Phase", "Generator", "Response"]],
      ["Board rules", ["Signal and power", "High voltage", "HV above", "To the board edge", "Signal width", "Power / HV width", "Minimum width", "Via drill", "Via pad", "Minimum drill", "Minimum annular ring", "Opening around pads", "Copper", "Board thickness", "Class"]],
    ];
    const H = window.Hints;
    $("glossary").innerHTML = groups.map(([g, keys]) => `<h3>${esc(T(g))}</h3><table><tr><th>${T("Label")}</th><th>${T("Meaning")}</th></tr>${keys.filter(k => H.labels[k]).map(k => `<tr><td>${esc(glossLabel(k))}</td><td class="wrap hint-text">${hintHTML(hint(H.labels[k]))}</td></tr>`).join("")}</table>`).join("");
  } catch (e) {}

  // ---- tube table -------------------------------------------------------------
  try {
    const DB = window.TUBE_DATABASE || [], kindOf = t => T(/rectifier/i.test(t.type) ? "rectifier" : t.koren && (t.koren.Pentode || t.koren.pentode) ? "pentode" : "triode");
    const pf = v => v == null ? "" : (v * 1e12 < 10 ? (v * 1e12).toFixed(1) : Math.round(v * 1e12));
    const caps = t => { const c = t.caps; if (!c) return ""; const s = c.pentode ? [c.pentode.cin, c.pentode.cga, c.pentode.cout] : c.triode ? [c.triode.cgk, c.triode.cga, c.triode.cak] : null; return s ? (c.estimated ? "≈ " : "") + s.map(pf).join(" / ") : ""; };
    const lim = (t, k) => t.limits && t.limits[k] != null ? t.limits[k] : "";
    const rows = DB.map(t => ({ t, cells: [t.commonName, t.nameGost || "", tr(t.type || ""), kindOf(t), t.socket || "", t.vaMax || "", t.paMax || "", t.vg2Max || lim(t, "vg2") || "", lim(t, "pg2"), t.ikMax || "", [lim(t, "vhk"), lim(t, "vhkNeg")].filter(x => x !== "").join(" / "), t.vh && t.ih ? `${t.vh} V ${t.ih} A` : "", caps(t), (t.book && t.book.source) || (t.limits && t.limits.source) || T("datasheet")] }));
    const head = (RU ? ["Tube", "ГОСТ", "Type", "Kind", "Socket", "Va max В", "Pa max Вт", "Vg2 max В", "Pg2 max Вт", "Ik max мА", "Vhk max В", "Heater", "Capacitances pF", "Source"]
      : ["Tube", "ГОСТ", "Type", "Kind", "Socket", "Va max V", "Pa max W", "Vg2 max V", "Pg2 max W", "Ik max mA", "Vhk max V", "Heater", "Capacitances pF", "Source"]).map(T);
    let sortCol = 0, asc = true;
    const draw = () => {
      const q = ($("tube-q").value || "").trim().toLowerCase();
      const list = rows.filter(r => !q || r.cells.join(" ").toLowerCase().includes(q)).sort((a, b) => { const x = a.cells[sortCol], y = b.cells[sortCol]; const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return asc ? c : -c; });
      $("tube-table").innerHTML = `<tr>${head.map((h, i) => `<th data-c="${i}" style="cursor:pointer" title="${T("Sort")}">${h}${i === sortCol ? (asc ? " ▲" : " ▼") : ""}</th>`).join("")}</tr>` + list.map(r => `<tr>${r.cells.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
    };
    $("tube-table").addEventListener("click", e => { const th = e.target.closest("th"); if (!th) return; const c = +th.dataset.c; asc = c === sortCol ? !asc : true; sortCol = c; draw(); });
    $("tube-q").addEventListener("input", draw);
    draw();
  } catch (e) {}

  // ---- version --------------------------------------------------------------
  const m = /[?&]v=([^&]+)/.exec([...document.scripts].map(s => s.src).find(s => /hints\.js/.test(s)) || "");
  $("ver").textContent = m && m[1] !== "dev" ? T("version ") + m[1] : T("development build");
  if (window.TubeAbout) {
    const ab = $("about-body"); ab.innerHTML = TubeAbout.html({ version: m ? m[1] : "dev", manual: true, ru: RU });
    // on the Russian page: its texts through the dictionary (about.js adds its own Russian there); names stay
    if (RU) {
      const w = document.createTreeWalker(ab, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest("[data-i18n-skip]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
      const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
      nodes.forEach(n => { const t = n.nodeValue.trim(); const r = t && ru(t); if (r) n.nodeValue = n.nodeValue.replace(t, r); });
    }
  }

  // ---- the reader: the manual as a help window, one topic at a time -------------------------
  // The page stays one document (the AI assistant reads it whole, Print prints it whole); here it is
  // cut into pages at its h2 and h3 headings: a contents tree, Previous / Next, "On this page",
  // search results with the words marked, and pictures from help/media.js that play while in sight.
  const main = $("doc"), MEDIA = window.HELP_MEDIA || {}, L2 = (en, ru) => (RU ? ru : en);
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pages = [];
  {
    let cur = { id: "home", title: L2("Start", "Начало"), level: 1, els: [] };
    pages.push(cur);
    [...main.children].forEach(el => {
      if (/^H[23]$/.test(el.tagName)) { cur = { id: el.id || "s-" + pages.length, title: el.textContent, level: +el.tagName[1], head: el, els: [] }; pages.push(cur); }
      cur.els.push(el);
    });
    let chap = null;
    pages.forEach(p => { if (p.level === 2) chap = p; else if (p.level === 3) p.chap = chap; });
    pages.forEach(p => {
      const sec = document.createElement("section");
      sec.className = "hp-page"; sec.hidden = true;
      main.insertBefore(sec, p.els[0]);
      p.els.forEach(e => sec.appendChild(e));
      p.sec = sec;
    });
  }
  const pageOf = el => pages.find(p => p.sec.contains(el));
  const kids = c => pages.filter(p => p.chap === c);
  const firstFig = p => { const f = [p, ...kids(p)].map(x => x.sec.querySelector("figure.hf[data-fig]")).find(f => f && MEDIA[f.dataset.fig]); return f && f.dataset.fig; };
  // the pictures carry the release's ?v= like the scripts, so a new release never shows old ones from a cache
  const VER = ((document.querySelector('script[src*="help-app.js"]') || {}).src || "").split("?")[1] || "";
  const src = (name, anim) => { const m = MEDIA[name]; return `help/${RU && m && m.ru ? "ru/" : ""}${name}${anim ? ".anim" : ""}.webp${VER ? "?" + VER : ""}`; };
  const firstText = p => { const e = p.els.find(x => x.tagName === "P" && !x.classList.contains("hp-crumb")); return e ? e.textContent.replace(/\s+/g, " ").trim().slice(0, 120).replace(/\s+\S*$/, "") + "…" : ""; };
  // cards: on the start page one per chapter, on a chapter's page one per topic in it
  const cards = list => `<ul class="hp-sub">${list.map(p => { const f = firstFig(p); return `<li><a href="#${p.id}">${f ? `<img src="${src(f)}" alt="" loading="lazy">` : ""}<b>${esc(p.title)}</b><span>${esc(firstText(p))}</span></a></li>`; }).join("")}</ul>`;
  pages.forEach(p => {
    if (p.level === 3) return;
    const list = p.level === 1 ? pages.filter(x => x.level === 2) : kids(p);
    if (!list.length) return;
    const box = document.createElement("div"); box.className = "hp-cards"; box.innerHTML = cards(list);
    p.sec.appendChild(box);
  });
  // breadcrumb, Previous / Next
  pages.forEach((p, i) => {
    if (p.level === 3 && p.chap) { const c = document.createElement("p"); c.className = "hp-crumb"; c.innerHTML = `<a href="#${p.chap.id}">${esc(p.chap.title)}</a>`; p.sec.prepend(c); }
    const prev = pages[i - 1], next = pages[i + 1], nav = document.createElement("nav");
    nav.className = "hp-pn"; nav.setAttribute("aria-label", L2("Previous and next topic", "Предыдущий и следующий раздел"));
    nav.innerHTML = (prev ? `<a class="hp-prev" href="#${prev.id}"><span>← ${L2("Previous", "Предыдущий")}</span>${esc(prev.title)}</a>` : "<span></span>")
      + (next ? `<a class="hp-next" href="#${next.id}"><span>${L2("Next", "Следующий")} →</span>${esc(next.title)}</a>` : "");
    p.sec.appendChild(nav);
  });
  // "On this page": the page's h4 headings, or on a long page its points that start with a bold name
  pages.forEach(p => {
    let items = [...p.sec.querySelectorAll("h4")].filter(h => !h.closest(".part, #parts-ref, #glossary"));
    if (items.length < 3 && p.sec.textContent.length > 9000)
      items = [...p.sec.querySelectorAll(":scope > p > b:first-child, :scope > ul > li > b:first-child, :scope > ol > li > b:first-child")].filter(b => !b.previousSibling || !b.previousSibling.textContent.trim()).filter(b => b.textContent.length < 70);
    if (items.length < 3) return;
    const box = document.createElement("nav"); box.className = "hp-toc"; box.setAttribute("aria-label", L2("On this page", "На этой странице"));
    box.innerHTML = `<p>${L2("On this page", "На этой странице")}</p><ul>${items.map((b, i) => { const t = (b.tagName === "B" ? b.closest("p, li") : b); if (!t.id) t.id = `${p.id}--${i + 1}`; return `<li><a href="#${t.id}">${esc(b.textContent.replace(/[.:]\s*$/, ""))}</a></li>`; }).join("")}</ul>`;
    // after the heading and the pictures right under it (a wide picture can't sit beside the box)
    let at = p.sec.querySelector(":scope > h2, :scope > h3") || p.sec.firstChild;
    while (at.nextElementSibling && at.nextElementSibling.matches("figure.hf")) at = at.nextElementSibling;
    at.after(box);
  });

  // ---- pictures ---------------------------------------------------------------
  const shown = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(e => {
    const f = e.target; if (f.dataset.paused || reduced()) return; play(f, e.isIntersecting && e.intersectionRatio > 0.45);
  }), { threshold: [0, 0.45, 1] }) : null;
  function play(f, on) {
    const img = f.querySelector(".hf-zoom img"), b = f.querySelector(".hf-play"); if (!img || !b) return;
    const want = src(f.dataset.fig, on); if (!img.src.endsWith(want)) img.src = want;
    f.dataset.playing = on ? "1" : "";
    b.innerHTML = on ? `<span aria-hidden="true">❚❚</span> ${L2("Pause", "Пауза")}` : `<span aria-hidden="true">▶</span> ${L2("Play", "Показать")}`;
  }
  document.querySelectorAll("figure.hf[data-fig]").forEach(f => {
    const name = f.dataset.fig, m = MEDIA[name];
    if (!m) { f.remove(); return; }
    const cap = (f.querySelector("figcaption") || {}).textContent || "";
    const box = document.createElement("div"); box.className = "hf-media";
    box.style.width = `min(${m.w}px, 100%)`;
    box.innerHTML = `<button type="button" class="hf-zoom" title="${L2("Enlarge", "Увеличить")}"><img src="${src(name)}" width="${m.w}" height="${m.h}" loading="lazy" decoding="async" alt="${esc(cap)}"></button>`
      + (m.anim ? `<button type="button" class="hf-play"><span aria-hidden="true">▶</span> ${L2("Play", "Показать")}</button><span class="hf-badge">${L2("animation", "анимация")}</span>` : "");
    f.prepend(box);
    if (m.anim && shown) shown.observe(f);
  });
  const zoomer = document.createElement("div");
  zoomer.className = "hp-zoomer"; zoomer.hidden = true; zoomer.setAttribute("role", "dialog"); zoomer.setAttribute("aria-modal", "true");
  zoomer.innerHTML = `<button type="button" aria-label="${L2("Close picture", "Закрыть рисунок")}">✕</button><div><img alt=""><p></p></div>`;
  document.body.appendChild(zoomer);
  let zoomFrom = null;
  const unzoom = () => { zoomer.hidden = true; if (zoomFrom) zoomFrom.focus(); };
  zoomer.addEventListener("click", unzoom);
  main.addEventListener("click", e => {
    const pb = e.target.closest(".hf-play");
    if (pb) { const f = pb.closest("figure"), on = !f.dataset.playing; f.dataset.paused = on ? "" : "1"; play(f, on); return; }
    const z = e.target.closest(".hf-zoom");
    if (z) { const img = z.querySelector("img"), f = z.closest("figure"); zoomFrom = z; zoomer.querySelector("img").src = f.dataset.playing || !MEDIA[f.dataset.fig].anim ? img.src : src(f.dataset.fig, true); zoomer.querySelector("p").textContent = img.alt; zoomer.hidden = false; zoomer.querySelector("button").focus(); }
  });

  // ---- contents tree ------------------------------------------------------------
  $("toc-list").innerHTML = pages.map(p => `<li class="${p.level === 1 ? "home" : "h" + p.level}" data-p="${p.id}"><a href="#${p.id}">${esc(p.level === 1 ? L2("Start", "Начало") : p.title)}</a></li>`).join("");
  const tocLi = id => $("toc-list").querySelector(`li[data-p="${CSS.escape(id)}"]`);
  let current = null;
  function show(p, target, words) {
    if (searching) leaveSearch();
    if (current !== p) { pages.forEach(x => { x.sec.hidden = x !== p; }); current = p; }
    unmark(main); if (words && words.length) markWords(p.sec, words);
    const chap = p.level === 2 ? p : p.chap;
    $("toc-list").querySelectorAll("li").forEach(li => {
      const q = pages.find(x => x.id === li.dataset.p);
      li.querySelector("a").classList.toggle("on", q === p);
      if (q.level === 3) li.classList.toggle("shut", q.chap !== chap);
      if (q.level === 2) li.classList.toggle("open", q === chap);
    });
    const on = tocLi(p.id); if (on && on.scrollIntoView && !matchMedia("(max-width: 860px)").matches) on.scrollIntoView({ block: "nearest" });
    document.title = `${p.level === 1 ? "" : p.title + " · "}${L2("Tube Amp CAD Manual", "Руководство Tube Amp CAD")}`;
    const mark = words && words.length && p.sec.querySelector("mark");
    const to = mark || (target && target !== p.head ? target : null);
    if (to) to.scrollIntoView({ block: mark ? "center" : "start" }); else scrollTo(0, 0);
    $("toc").classList.remove("open");
  }
  function route(words) {
    const id = decodeURIComponent(location.hash.slice(1));
    const el = id && document.getElementById(id);
    const p = (el && pageOf(el)) || pages[0];
    show(p, el, words);
  }
  addEventListener("hashchange", () => route(pendingWords.splice(0)));
  const pendingWords = [];

  // ---- search: a list of the topics that have every word, then the topic with them marked ------
  const unmark = root => { root.querySelectorAll("mark").forEach(m => m.replaceWith(document.createTextNode(m.textContent))); root.normalize(); };
  const reOf = words => new RegExp(words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  function markWords(el, words) {
    const re = reOf(words);
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentNode.closest("script, style, mark, #tube-table, .hp-pn, .hp-toc, .hp-crumb") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
    nodes.forEach(n => { re.lastIndex = 0; if (!re.test(n.textContent)) return; re.lastIndex = 0; const span = document.createElement("span"); span.innerHTML = esc(n.textContent).replace(re, m => `<mark>${m}</mark>`); n.replaceWith(...span.childNodes); });
  }
  const textOf = new Map();
  const plain = p => { if (!textOf.has(p)) { const c = p.sec.cloneNode(true); c.querySelectorAll(".hp-pn, .hp-toc, .hp-crumb, .hp-cards, script, style").forEach(x => x.remove()); c.querySelectorAll("p, li, td, th, h1, h2, h3, h4, div, tr, figcaption, pre").forEach(x => x.append(" ")); textOf.set(p, c.textContent.replace(/\s+/g, " ").trim()); } return textOf.get(p); };
  let searching = false;
  const results = document.createElement("section"); results.className = "hp-page"; results.id = "help-found"; results.hidden = true; main.prepend(results);
  function leaveSearch() { searching = false; results.hidden = true; results.innerHTML = ""; }
  let tmr = 0;
  $("q").addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(search, 150); });
  function search() {
    const q = $("q").value.trim();
    if (q.length < 2) { $("q-count").textContent = ""; if (searching) { leaveSearch(); if (current) { current.sec.hidden = false; } } return; }
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), re = reOf(words);
    const hits = [];
    pages.forEach(p => {
      const t = plain(p), low = t.toLowerCase(), title = p.title.toLowerCase();
      if (!words.every(w => low.includes(w) || title.includes(w))) return;
      let score = 0;
      words.forEach(w => { if (title.includes(w)) score += 40; let i = -1, n = 0; while ((i = low.indexOf(w, i + 1)) >= 0 && n < 30) n++; score += n; });
      const at = Math.max(0, Math.min(...words.map(w => low.indexOf(w)).filter(i => i >= 0)));
      const from = Math.max(0, t.lastIndexOf(" ", Math.max(0, at - 70)) + 1);
      hits.push({ p, score, snip: (from ? "…" : "") + esc(t.slice(from, from + 200)).replace(re, m => `<mark>${m}</mark>`) + (from + 200 < t.length ? "…" : "") });
    });
    hits.sort((a, b) => b.score - a.score);
    searching = true; pages.forEach(x => { x.sec.hidden = true; }); results.hidden = false;
    results.innerHTML = `<h2>${L2("Search results", "Результаты поиска")}</h2>` + (hits.length
      ? `<ul class="hp-hits">${hits.slice(0, 60).map(h => `<li><a href="#${h.p.id}" data-hit="${h.p.id}"><b>${esc(h.p.title).replace(re, m => `<mark>${m}</mark>`)}</b>${h.p.chap ? `<span class="hp-where">${esc(h.p.chap.title)}</span>` : ""}<span class="hp-snip">${h.snip}</span></a></li>`).join("")}</ul>`
      : `<p>${T("Nothing found")}. ${L2("Try another word, or fewer words.", "Попробуйте другое слово или меньше слов.")}</p>`);
    $("q-count").textContent = RU ? `Найдено разделов: ${hits.length}` : `${hits.length} topic${hits.length === 1 ? "" : "s"} found`;
    scrollTo(0, 0);
  }
  results.addEventListener("click", e => {
    const a = e.target.closest("[data-hit]"); if (!a) return;
    e.preventDefault();
    const words = $("q").value.trim().toLowerCase().split(/\s+/).filter(Boolean), p = pages.find(x => x.id === a.dataset.hit);
    if (location.hash === "#" + p.id) show(p, null, words); else { pendingWords.splice(0, 9, ...words); location.hash = p.id; }
  });
  addEventListener("keydown", e => {
    if (e.key === "/" && document.activeElement !== $("q") && document.activeElement !== $("tube-q")) { e.preventDefault(); $("q").focus(); }
    if (e.key === "Escape" && !zoomer.hidden) { unzoom(); return; }
    if (e.key === "Escape" && document.activeElement === $("q")) { $("q").value = ""; search(); }
    if ((e.key === "ArrowDown" || e.key === "Enter") && document.activeElement === $("q") && searching) { const a = results.querySelector("[data-hit]"); if (a) { e.preventDefault(); if (e.key === "Enter") a.click(); else a.focus(); } }
    if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight") && current && !searching) {
      const i = pages.indexOf(current) + (e.key === "ArrowLeft" ? -1 : 1); if (pages[i]) { e.preventDefault(); location.hash = pages[i].id; }
    }
  });
  $("toc-toggle").addEventListener("click", () => $("toc").classList.toggle("open"));
  // ↑ goes to the top of the topic, not to the start page
  document.querySelectorAll("a.top").forEach(a => a.addEventListener("click", e => { e.preventDefault(); scrollTo(0, 0); }));
  // ---- language: the button at the top flips the interface's language and opens this manual in it;
  // the other windows' RU / EN buttons bring the manual along (storage event) -------------------
  const other = () => (RU ? "help.html" : "help-ru.html") + location.search + location.hash;
  const sw = $("lang-switch");
  if (sw) sw.addEventListener("click", () => { try { localStorage.setItem("tubecad_lang", RU ? "en" : "ru"); } catch (e) { /* private mode: this page only */ } location.replace(other()); });
  addEventListener("storage", e => { if (e.key === "tubecad_lang" && (e.newValue === "ru") !== RU && (e.newValue === "ru" || e.newValue === "en")) location.replace(other()); });
  // open at #topic (or the start), or ?q=… with its results
  route();
  const qp = new URLSearchParams(location.search).get("q"); if (qp) { $("q").value = qp; search(); }
})();
