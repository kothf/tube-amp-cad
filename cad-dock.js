/* Where the panel under the sheet (BOM, Checks, Tolerance … Code, AI: cad-bom.js) sits, so the
   circuit gets the room: under the sheet or on its right, shrunk to its row of tabs, grown over
   the whole sheet, or moved into a browser window of its own (a second monitor).
   The window is a blank page of this site with the CAD's styles: the panel's very elements are
   moved there and back (adoptNode), so everything in it keeps working as it did: the scripts,
   their state, a sketch running live. While it is out, the CAD's look-ups by id and selector
   also search that window (see patchLookups). */
(function (root) {
  "use strict";
  // dock: { host, center, opts, save, render, key, i18n, hints, setStatus }
  //   opts: the saved panel options (place "bottom" | "right", max, mini, width, win {x, y, w, h})
  //   key(e): the CAD's shortcuts, for keys pressed in the window; render(): redraw the sheet
  root.CadDock = function (d) {
    const { host, center, opts, save, render } = d;
    const doc = root.document;
    let win = null, poll = 0, home = null, back = null;   // the window, while the panel is in it
    const T = s => (root.I18n && root.I18n.lang === "ru" ? root.I18n.ru(s) || s : s);

    // ---------------------------------------------------------------- docked
    function apply() {
      const right = opts.place === "right", out = isOut();
      center.classList.toggle("dock-right", right && !out);
      center.classList.toggle("dock-max", !!opts.max && !out);
      center.classList.toggle("dock-mini", !!opts.mini && !opts.max && !right && !out);
      if (opts.width) center.style.setProperty("--bom-w", opts.width + "px");
      sync();
      if (!out) render();
    }
    // the buttons at the panel head's right end say what a click does now
    function sync() {
      const out = isOut(), right = opts.place === "right";
      const set = (id, show, label, ico, pressed) => {
        const b = host.querySelector("#" + id); if (!b) return;
        b.hidden = !show; b.title = T(label); b.setAttribute("aria-label", T(label));
        if (ico && b.dataset.ico !== ico) { b.dataset.ico = ico; b.innerHTML = root.Icons ? root.Icons.svg(ico) : ""; }
        if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed));
      };
      set("btn-dock-mini", !out && !right && !opts.max, opts.mini ? "Show the panel again (its tabs too)" : "Shrink the panel to its row of tabs: the sheet gets the room; a tab brings it back", opts.mini ? "chevron-up" : "chevron-down", !!opts.mini);
      set("btn-dock-max", !out, opts.max ? "Back to its size (Esc)" : "Grow the panel over the whole sheet (double-click the tabs row)", opts.max ? "restore" : "maximize", !!opts.max);
      set("btn-dock-side", !out, right ? "Move the panel under the sheet" : "Move the panel to the right of the sheet (good on a wide screen)", right ? "dock-bottom" : "dock-right");
      set("btn-dock-pop", !out, "Open the panel in a window of its own (for a second monitor): the sheet gets all the room", "pop-out");
      set("btn-dock-back", out, "Put the panel back into the CAD window", "dock-in");
    }
    const setMini = on => { opts.mini = !!on; if (on) opts.max = false; save(); apply(); };
    const setMax = on => { opts.max = !!on; if (on) opts.mini = false; save(); apply(); };
    const setPlace = p => { opts.place = p === "right" ? "right" : "bottom"; opts.mini = false; save(); apply(); };
    // a tab clicked while the panel is shrunk brings it back
    const tabClicked = () => { if (opts.mini) setMini(false); };

    // the grip on the panel's edge: its height under the sheet, its width on the right
    function grip(e) {
      if (isOut() || opts.max) return;
      e.preventDefault();
      const right = opts.place === "right", x0 = e.clientX, y0 = e.clientY, w0 = host.offsetWidth, h0 = host.offsetHeight;
      const move = ev => {
        if (right) { opts.width = Math.round(Math.max(260, Math.min(center.clientWidth - 200, w0 + x0 - ev.clientX))); center.style.setProperty("--bom-w", opts.width + "px"); }
        else { opts.height = Math.round(Math.max(120, Math.min(center.clientHeight - 120, h0 + y0 - ev.clientY))); host.style.setProperty("--bom-h", opts.height + "px"); }
        if (opts.mini) { opts.mini = false; apply(); }
        render();
      };
      const up = () => { root.removeEventListener("mousemove", move); root.removeEventListener("mouseup", up); save(); };
      root.addEventListener("mousemove", move); root.addEventListener("mouseup", up);
    }

    // ---------------------------------------------------------------- in a window of its own
    const isOut = () => !!(win && !win.closed && host.ownerDocument !== doc);
    // the CAD's scripts find the panel's elements by id and selector in the CAD's document:
    // while it is out they look in the window too
    const ORIG = { id: doc.getElementById, one: doc.querySelector, all: doc.querySelectorAll };
    function patchLookups(on) {
      if (!on) { delete doc.getElementById; delete doc.querySelector; delete doc.querySelectorAll; return; }
      const other = () => (win && !win.closed ? win.document : null);
      doc.getElementById = function (id) { const el = ORIG.id.call(doc, id); if (el) return el; const o = other(); return o ? o.getElementById(id) : null; };
      doc.querySelector = function (s) { const el = ORIG.one.call(doc, s); if (el) return el; const o = other(); return o ? o.querySelector(s) : null; };
      doc.querySelectorAll = function (s) {
        const a = ORIG.all.call(doc, s), o = other(); if (!o) return a;
        const b = o.querySelectorAll(s); return b.length ? [...a, ...b] : a;
      };
    }
    function title() {
      const t = host.querySelector(".dock-tab.active"), file = doc.querySelector(".cur-file");
      const name = (file && file.textContent.trim()) || "";
      return `${t ? t.firstChild.textContent.trim() : T("Panel")}${name ? " · " + name : ""} — Tube Amp CAD`;
    }
    function popOut() {
      if (isOut()) { focus(); return true; }
      const g = opts.win || {}, W = g.w || Math.min(1100, Math.round(root.screen.availWidth * 0.6)), H = g.h || Math.min(760, Math.round(root.screen.availHeight * 0.6));
      const pos = g.x !== undefined ? `,left=${g.x},top=${g.y}` : "";
      const w = root.open("", "tubecad-panel", `popup,width=${W},height=${H}${pos}`);
      if (!w) { if (d.setStatus) d.setStatus("warn", T("The browser blocked the panel's window: allow pop-ups for this site, then try again")); return false; }
      win = w;
      const wd = w.document;
      wd.open(); wd.write(`<!doctype html><html lang="${doc.documentElement.lang || "en"}"><head><meta charset="utf-8"><base href="${root.location.href.replace(/"/g, "&quot;")}"><title></title></head><body class="dock-win"></body></html>`); wd.close();
      // the CAD's look: its style sheets (the page's own, ui.css, the hints' tooltip)
      ORIG.all.call(doc, "style, link[rel=stylesheet]").forEach(s => wd.head.appendChild(wd.importNode(s, true)));
      if (doc.body.className) wd.body.className += " " + doc.body.className.replace(/\bwin-tabs-on\b|\btab-frame-on\b/g, "");
      home = host.parentNode; back = host.nextSibling;
      patchLookups(true);
      wd.body.appendChild(wd.adoptNode(host));
      wd.title = title();
      // the window's keys: the CAD's shortcuts (B, Ctrl+S, F5 …) work there too; Esc closes nothing
      w.addEventListener("keydown", e => { if (!e.defaultPrevented && d.key) d.key(e); });
      // the language switch and the hints reach the window too
      if (d.i18n) d.i18n.addRoot(wd.body);
      if (d.hints) d.hints.bindDoc(wd);
      // closed with the browser's ✕ (or the CAD reloads): the panel comes home, shut
      w.addEventListener("pagehide", () => { if (win === w) dockBack(false); });
      clearInterval(poll); poll = setInterval(() => { if (win && win.closed) dockBack(false); }, 800);
      opts.out = true; apply();
      if (d.setStatus) d.setStatus("ok", T("The panel is in a window of its own: B or its tabs in View bring that window up; close it to shut the panel"));
      try { w.focus(); } catch (e) { /* the browser decides */ }
      return true;
    }
    // into the CAD window again; keepOpen: false shuts the panel (its window was closed)
    function dockBack(keepOpen = true) {
      clearInterval(poll); poll = 0;
      const w = win; win = null;
      if (host.ownerDocument !== doc) {
        if (w) { try { opts.win = { x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight }; } catch (e) { /* gone already */ } }
        if (d.i18n && host.ownerDocument.body) d.i18n.removeRoot(host.ownerDocument.body);
        const n = doc.adoptNode(host);
        if (home) home.insertBefore(n, back && back.parentNode === home ? back : null);
      }
      patchLookups(false);
      opts.out = false;
      if (w && !w.closed) { try { w.close(); } catch (e) { /* not ours */ } }
      if (!keepOpen && d.onShut) d.onShut();
      apply(); save();
    }
    function focus() { if (win && !win.closed) { try { win.focus(); } catch (e) { /* the browser decides */ } win.document.title = title(); } }
    root.addEventListener("pagehide", () => { if (win && !win.closed) { try { win.close(); } catch (e) { /* gone */ } } });

    function init() {
      const g = host.querySelector(".bom-grip"); if (g) g.addEventListener("mousedown", grip);
      const on = (id, f) => { const b = host.querySelector("#" + id); if (b) b.addEventListener("click", f); };
      on("btn-dock-mini", () => setMini(!opts.mini));
      on("btn-dock-max", () => setMax(!opts.max));
      on("btn-dock-side", () => setPlace(opts.place === "right" ? "bottom" : "right"));
      on("btn-dock-pop", popOut);
      on("btn-dock-back", () => dockBack(true));
      // a double-click on the empty part of the tabs row grows or shrinks the panel
      const head = host.querySelector(".bom-head");
      if (head) head.addEventListener("dblclick", e => { if (!isOut() && (e.target === head || e.target.classList.contains("spacer") || e.target.classList.contains("dock-tabs"))) setMax(!opts.max); });
      // Esc in the grown panel (not in a field): back to its size
      doc.addEventListener("keydown", e => {
        if (e.key !== "Escape" || e.defaultPrevented || !opts.max || isOut() || host.hidden) return;
        const tag = (e.target.tagName || "").toUpperCase(); if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (e.target.closest && e.target.closest(".modal, .menu-list")) || doc.querySelector(".modal:not([hidden])")) return;
        setMax(false);
      });
      // a window open at the last reload cannot come back by itself (browsers allow a window only on a click)
      opts.out = false;
      apply();
    }
    return { init, apply, sync, popOut, dockBack, focus, isOut, setMini, setMax, setPlace, tabClicked, title: () => { if (isOut()) win.document.title = title(); } };
  };
})(window);
