// The Code tab's Module… window: a ready-made module (mcu-modules.js: a relay board, a joystick, an LCD keypad
// shield…) picked from a list, the board's pins it takes chosen with the pin planner's advice (mcu-pins.js),
// then placed on the sheet as a block (cad-blocks.js) whose connectors already carry the names of the nets put
// on the board's pins. So the module is wired the moment it lands, and "Write the pin names" under the editor writes its constants.
(function (root) {
  "use strict";
  const M = () => root.McuModules;
  const tr = s => s;   // the texts are English here: i18n.js swaps what the dictionary knows as it appears

  function CadModules(cad) {
    const { S, LIB, addSegment, blocks, commit, compBBox, compPins, desig, drawParts, esc, makeComp, mcu, normalizeWires, render, setStatus, topo } = cad;
    const $ = id => document.getElementById(id);
    const W = { open: false, id: "", board: "", choice: new Map(), tried: false, back: null };
    let pending = null;   // the module being placed: { def, board, rows }

    const boardComp = () => S.comps.find(c => c.id === W.board) || null;
    const boardOf = c => root.McuBoards.get(c.params.board);
    const pinsOf = (type, params, x, y, rot) => { const c = { id: "module", type, x, y, rot, params: Object.assign({}, LIB[type].defaults, params) }; return compPins(c).map(p => [p.x, p.y]); };
    const defOf = m => M().def(m, pinsOf);
    const rowsOf = (m, c) => M().plan(m, boardOf(c), mcu().pinPlan(c), W.choice);

    // ---- the window ----
    function open(c) {
      const box = $("module-modal"); if (!box || !c) return;
      W.open = true; W.board = c.id; W.choice = new Map(); W.tried = false; W.back = document.activeElement;
      if (!M().get(W.id)) W.id = M().MODULES[0].id;
      box.hidden = false;
      show();
      const on = box.querySelector(".mod-item[aria-selected='true']"); if (on) on.focus();
    }
    function close() {
      const box = $("module-modal"); if (!box) return;
      W.open = false; box.hidden = true;
      // opened from a menu: its item is shut away by now, so the focus goes to the menu's button
      let back = W.back; const ml = back && back.closest && back.closest(".menu-list"); if (ml && ml.hidden) back = ml.parentNode.querySelector(":scope > .btn") || back;
      if (back && back.focus) back.focus();
    }
    const roleSays = { out: "an output", in: "an input", pwm: "a PWM output", analog: "an analogue input", irq: "an input, best on an interrupt pin" };
    function show() {
      const c = boardComp(), list = $("mod-list"), det = $("mod-detail"); if (!c || !list) { close(); return; }
      const B = boardOf(c), m = M().get(W.id), fit = M().fits(m, B);
      $("mod-board").textContent = `${desig(c)} (${B.name})`;
      list.innerHTML = M().GROUPS.map(g => {
        const ms = M().MODULES.filter(x => x.group === g); if (!ms.length) return "";
        return `<div class="mod-group" role="presentation">${esc(tr(g))}</div>` + ms.map(x => `<button type="button" class="mod-item" role="option" data-id="${esc(x.id)}" aria-selected="${x.id === W.id}" tabindex="${x.id === W.id ? 0 : -1}">${esc(tr(x.name.replace(/\s*\(.*$/, "")))}</button>`).join("");
      }).join("");
      const all = fit.ok ? rowsOf(m, c) : [], rows = all.filter((r, k) => r.kind !== "supply" || all.findIndex(q => q.kind === "supply" && q.pin === r.pin && q.port.name === r.port.name) === k), bad = fit.ok ? M().problems(rows) : [], badAt = new Map(bad.map(b => [b.i, b.msg]));
      const blocked = rows.some(r => r.kind === "fixed" && r.taken);
      const pinCell = r => {
        if (r.kind === "supply") return r.pin ? `<span class="mod-fixed">${esc(r.pin)}</span>${r.note ? ` <span class="muted">${esc(tr(r.note))}</span>` : ""}` : `<span class="mod-warn">${esc(tr("not wired"))}</span> <span class="muted">${esc(tr(r.note))}</span>`;
        if (r.kind === "fixed") return `<span class="mod-fixed">${esc(B.pinName(r.pin))}</span>`;
        const good = r.options.filter(o => o.ok), rest = r.options.filter(o => !o.ok), opt = o => `<option value="${esc(o.key)}"${o.key === r.pin ? " selected" : ""}>${esc(o.name)}${o.why ? " · " + esc(o.why) : ""}</option>`;
        const err = (W.tried || r.pin) && badAt.has(r.i);
        return `<select class="tol-sel mod-pin" data-i="${r.i}" id="mod-pin-${r.i}" aria-describedby="mod-note-${r.i}"${err ? ' aria-invalid="true"' : ""}>${good.map(opt).join("")}${rest.length ? `<optgroup label="${esc(tr("Free, but better left alone"))}">${rest.map(opt).join("")}</optgroup>` : ""}<option value=""${r.pin ? "" : " selected"}>${esc(tr("Leave it unwired"))}</option></select>`;
      };
      const noteCell = r => { const e = badAt.get(r.i); return `<span id="mod-note-${r.i}">${e && (W.tried || r.kind === "fixed") ? `<span class="mod-err">${esc(e)}</span>` : esc(r.kind === "supply" ? tr(r.port.note || "") : [tr(roleSays[r.port.role] || ""), tr(r.port.note || "")].filter(Boolean).join(": "))}</span>`; };
      det.innerHTML = `
        <h3 class="mod-name" id="mod-name">${esc(tr(m.name))}</h3>
        <p class="mod-about">${esc(tr(m.about))}</p>
        <canvas id="mod-preview" class="mod-preview" role="img" aria-label="${esc(tr("The module as it is drawn on the sheet"))}"></canvas>
        <p class="mod-use"><span class="muted">${esc(tr("In the sketch"))}:</span> ${esc(tr(m.use))}</p>
        ${fit.ok && m.shield ? `<p class="mod-about muted">${esc(tr("A shield sits on its own pins of the board: there is nothing to choose."))}</p>` : ""}
        ${fit.ok ? `<table class="mod-pins"><thead><tr><th scope="col">${esc(tr("Module pin"))}</th><th scope="col">${esc(tr("Board pin"))}</th><th scope="col">${esc(tr("What it is"))}</th></tr></thead><tbody>
          ${rows.map(r => `<tr><th scope="row"><label for="mod-pin-${r.i}">${esc(r.port.name)}</label></th><td>${pinCell(r)}</td><td class="mod-note">${noteCell(r)}</td></tr>`).join("")}
          <tr><th scope="row">GND</th><td><span class="mod-fixed">GND</span></td><td class="mod-note">${esc(tr("ground symbols: the board's GND gets one too"))}</td></tr>
        </tbody></table>` : `<p class="mod-block" role="status">${esc(fit.why)}</p>`}
        <p class="mod-sum" id="mod-sum" role="alert" tabindex="-1"${(W.tried && bad.length) || blocked ? "" : " hidden"}>${esc(blocked ? tr("The shield cannot go on while its pins are in use.") : bad.length ? bad[0].msg : "")}</p>`;
      const go = $("btn-mod-place"); go.disabled = !fit.ok || blocked;
      preview(m);
    }
    // the module's drawing, fitted into the preview
    function preview(m) {
      const cv = $("mod-preview"); if (!cv || !cv.getContext) return;
      const d = defOf(m), xs = [], ys = [];
      d.comps.forEach(dm => { if (!LIB[dm.type]) return; const b = compBBox({ id: "module", type: dm.type, x: dm.x, y: dm.y, rot: dm.rot, params: Object.assign({}, LIB[dm.type].defaults, dm.params) }); xs.push(b.x1, b.x2); ys.push(b.y1, b.y2); });
      d.wires.forEach(w => { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); });
      const pad = 34, x1 = Math.min(...xs) - pad - 30, x2 = Math.max(...xs) + pad, y1 = Math.min(...ys) - pad, y2 = Math.max(...ys) + pad;
      const cw = cv.clientWidth || 420, ch = cv.clientHeight || 220, dpr = root.devicePixelRatio || 1, k = Math.min(cw / (x2 - x1), ch / (y2 - y1), 1.15);
      cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
      const g = cv.getContext("2d");
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cw, ch);
      g.translate((cw - (x2 - x1) * k) / 2, (ch - (y2 - y1) * k) / 2); g.scale(k, k); g.translate(-x1, -y1);
      drawParts(g, d.comps, d.wires, d.dots);
    }
    function place() {
      const c = boardComp(), m = M().get(W.id); if (!c || !m) { close(); return; }
      const B = boardOf(c); if (!M().fits(m, B).ok) return;
      const rows = rowsOf(m, c), bad = M().problems(rows);
      W.tried = true;
      if (bad.length) { show(); const f = $("mod-pin-" + bad[0].i) || $("mod-sum"); if (f) f.focus(); return; }
      const d = defOf(m), dots = d.dots; delete d.dots;
      const at = S.blocks.findIndex(b => b.id === d.id);
      // the block as it is in this circuit stays (its copies may have been changed since); a new circuit gets it fresh
      if (at < 0) S.blocks.push(d);
      pending = { def: d.id, module: m.id, board: c.id, rows, dots };
      close();
      blocks.startPlace(d.id);
      setStatus("ok", tr("Placing “{name}”: click where the module goes (Esc cancels). Its connectors get wired to the board as it lands.").replace("{name}", tr(d.name)));
    }

    // ---- the copy has landed: its connectors take the nets' names, the board's pins get theirs ----
    const netNames = () => new Set(S.comps.filter(k => k.type === "offsheet" || k.type === "rail" || k.type === "netlabel").map(k => String(k.params.name || "").trim().toUpperCase()).filter(Boolean));
    // the name already on a pin's net (a connector or a supply symbol on it), "" if it has none
    function nameOn(T, c, pin) {
      const net = T.pinNet.get(c.id + ":" + pin); if (net === undefined || net === null) return "";
      const k = S.comps.find(q => (q.type === "offsheet" || q.type === "rail") && String(q.params.name || "").trim() && T.pinNet.get(q.id + ":1") === net);
      return k ? String(k.params.name).trim() : "";
    }
    // the way out of the board at a pin: [dx, dy], from which edge of the pins' box it sits on
    function outward(pins, p) {
      const xs = pins.map(q => q.x), ys = pins.map(q => q.y);
      if (p.x === Math.min(...xs)) return [-1, 0]; if (p.x === Math.max(...xs)) return [1, 0];
      return p.y === Math.min(...ys) ? [0, -1] : [0, 1];
    }
    const CONN_ROT = { "1,0": 0, "0,1": 1, "-1,0": 2, "0,-1": 3 };
    function dropped() {
      const p = pending; pending = null;
      if (!p) return;
      const mine = S.comps.filter(k => S.sel.comps.has(k.id) && k.block && k.block.d === p.def), c = S.comps.find(k => k.id === p.board);
      if (!mine.length) return;
      const m = M().get(p.module);
      if (!c) { setStatus("warn", tr("The module is placed, but its board is gone: wire its connectors by hand.")); return; }
      const T = topo(), pins = compPins(c), used = netNames(), said = [], unwired = [];
      const fresh = base => { let n = base, j = 2; while (used.has(n.toUpperCase())) n = base + "_" + j++; used.add(n.toUpperCase()); return n; };
      // what to put on the board's pins: [{ pin, name (null = a ground symbol), row }]
      const jobs = [], supplies = new Map();
      p.rows.forEach(r => {
        const conn = mine.find(k => k.block.m === "p" + r.i); if (!conn) return;
        if (!r.pin) { unwired.push(r.port.name); return; }
        let name = nameOn(T, c, r.pin);
        if (!name && r.kind === "supply") name = supplies.get(r.pin) || "";
        if (!name) { name = r.kind === "supply" ? r.pin.replace(/^(\d)/, "+$1") : fresh(r.port.net || r.port.name); if (r.kind === "supply") used.add(name.toUpperCase()); jobs.push({ pin: r.pin, name, conn, port: r.port.name }); }
        if (r.kind === "supply") supplies.set(r.pin, name); else said.push(`${name} on ${boardOf(c).pinName(r.pin)}`);
        conn.params.name = name;
      });
      // the board's own ground, if nothing grounds it yet
      if ((m.gnd || []).length && !(T.hasGround && T.pinNet.get(c.id + ":GND") === 0)) jobs.push({ pin: "GND", name: null });
      // Where each goes. A pin alone gets a short stub. Pins next to each other on a side are fanned out to
      // 30 apart (a connector's name and its sheet reference take two lines), those moving up turning first
      // from the top, those moving down first from the bottom, so no two stubs cross. The supplies on top
      // are of different heights for the same reason
      jobs.forEach(j => { const q = pins.find(x => x.id === j.pin); j.q = q; if (q) j.dir = outward(pins, q); });
      const snapW = S.wires.map(w => Object.assign({}, w)), snapC = S.comps.slice(), skip = new Set(), added = [];
      const before = new Map(), mineIds = new Set(mine.map(k => k.id)), idOf = key => key.slice(0, key.lastIndexOf(":"));
      T.pinNet.forEach((net, key) => before.set(key, net));
      const sameName = name => new Set(S.comps.filter(k => (k.type === "offsheet" || k.type === "rail") && String(k.params.name || "").trim() === name).map(k => before.get(k.id + ":1")).filter(n => n !== undefined));
      for (let round = 0; round <= jobs.length; round++) {
      S.wires = snapW.map(w => Object.assign({}, w)); S.comps = snapC.slice(); added.length = 0;
      const live = jobs.filter(j => j.q && !skip.has(j));
      const put = (j, pts) => {
        for (let i = 0; i + 1 < pts.length; i++) if (pts[i][0] !== pts[i + 1][0] || pts[i][1] !== pts[i + 1][1]) addSegment(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        const [ex, ey] = pts[pts.length - 1], k = j.name === null ? makeComp("ground", {}, ex, ey, 0) : makeComp("offsheet", { name: j.name }, ex, ey, CONN_ROT[j.dir.join(",")]);
        S.comps.push(k); added.push({ j, comp: k });
      };
      [[-1, 0], [1, 0]].forEach(([dx]) => {
        const side = live.filter(j => j.dir[0] === dx).sort((a, b) => a.q.y - b.q.y);
        let run = [];
        const flush = () => {
          if (!run.length) return;
          const n = run.length, px = run[0].q.x, mid = Math.round(run.reduce((s, j) => s + j.q.y, 0) / n / 10) * 10, far = 30 + 10 * Math.ceil(n / 2);
          // the names already standing off this side of the board: the new ones keep 30 clear of them too
          const taken = S.comps.filter(k => (k.type === "offsheet" || k.type === "netlabel") && !mineIds.has(k.id) && (k.x - px) * dx > 0 && Math.abs(k.x - px) <= 160).map(k => k.y);
          const base = run.map((j, i) => (n === 1 ? j.q.y : mid + Math.round((i - (n - 1) / 2) * 30 / 10) * 10));
          const clash = d => base.some(y => taken.some(t => Math.abs(t - (y + d)) < 30));
          let shift = 0;
          for (let d = 0; d <= 120; d += 10) { if (!clash(d)) { shift = d; break; } if (!clash(-d)) { shift = -d; break; } }
          const up = [], down = [];
          run.forEach((j, i) => { j.ty = base[i] + shift; if (j.ty < j.q.y) up.push(j); else if (j.ty > j.q.y) down.push(j); });
          up.forEach((j, i) => { j.col = i; }); down.reverse().forEach((j, i) => { j.col = i; });
          const end = n === 1 && !shift ? 20 : n === 1 ? 30 : far;
          run.forEach(j => { const x = j.q.x, y = j.q.y, cx = x + dx * (10 + 10 * j.col); if (j.ty === y) put(j, [[x, y], [x + dx * end, y]]); else put(j, [[x, y], [cx, y], [cx, j.ty], [x + dx * end, j.ty]]); });
          run = [];
        };
        side.forEach(j => { if (run.length && j.q.y - run[run.length - 1].q.y >= 30) flush(); run.push(j); });
        flush();
      });
      live.filter(j => !j.dir[0]).sort((a, b) => a.q.x - b.q.x).forEach(j => {
        const row = pins.filter(x => x.y === j.q.y).sort((a, b) => a.x - b.x), k = j.name === null ? 0 : row.findIndex(x => x.id === j.pin);
        put(j, [[j.q.x, j.q.y], [j.q.x, j.q.y + j.dir[1] * (20 + 30 * Math.max(0, k))]]);
      });
      normalizeWires(); S.topo = null;
      // nothing but the pin, the module and its namesakes may be on a new connector's net: a stub that ran into
      // other wiring is taken out again and its pin left to the hand
      const T2 = topo(), byNet = new Map();
      T2.pinNet.forEach((net, key) => { if (!byNet.has(net)) byNet.set(net, []); byNet.get(net).push(key); });
      const newIds = new Set(added.map(a => a.comp.id));
      const strays = added.filter(a => {
        if (a.j.name === null) return false;
        const own = before.get(c.id + ":" + a.j.pin), ok = sameName(a.j.name);
        return (byNet.get(T2.pinNet.get(a.comp.id + ":1")) || []).some(key => { const id = idOf(key); if (newIds.has(id) || mineIds.has(id) || key === c.id + ":" + a.j.pin) return false; const n = before.get(key); return !(n !== undefined && (n === own || ok.has(n))); });
      });
      if (!strays.length) break;
      strays.forEach(a => skip.add(a.j));
      }
      skip.forEach(j => { if (j.conn) j.conn.params.name = fresh(j.name); unwired.push(`${j.port} (no room at ${j.pin})`); const at = said.findIndex(t => t.startsWith(j.name + " on ")); if (at >= 0) said.splice(at, 1); });
      normalizeWires(); S.topo = null;
      commit();
      const sup = [...supplies.keys()];
      const told = `“${blocksName(p.def)}” is wired to ${desig(c)}: ${said.join(", ") || "no signal pins"}${sup.length ? `; supply from ${sup.join(", ")}` : ""}.` + (unwired.length ? ` Not wired: ${unwired.join(", ")}.` : "") + ` In the sketch: ${m.use}`;
      setStatus(unwired.length ? "warn" : "ok", told);
      // the status line soon shows the simulation: the Code tab keeps what went where, with the way to the pin names
      if (mcu().current() === c) mcu().note(told.replace(/ In the sketch: .*$/, ""));
      render();
    }
    const blocksName = id => { const d = S.blocks.find(b => b.id === id); return d ? d.name : "The module"; };
    const cancelled = () => { pending = null; };

    function init() {
      const box = $("module-modal"), btn = $("btn-cd-module"); if (!box) return;
      if (btn) btn.addEventListener("click", () => { const c = mcu().current(); if (c) open(c); });
      $("btn-mod-cancel").addEventListener("click", close);
      $("btn-mod-place").addEventListener("click", place);
      box.addEventListener("mousedown", e => { if (e.target === box) close(); });
      box.addEventListener("keydown", e => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
        const it = e.target.closest && e.target.closest(".mod-item");
        if (it && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End")) {
          e.preventDefault();
          const all = [...box.querySelectorAll(".mod-item")], i = all.indexOf(it), n = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
          pick(all[n].dataset.id, true);
        }
        if (e.key === "Enter" && it) { e.preventDefault(); place(); }
      });
      box.addEventListener("click", e => { const it = e.target.closest && e.target.closest(".mod-item"); if (it) pick(it.dataset.id, true); });
      box.addEventListener("dblclick", e => { if (e.target.closest && e.target.closest(".mod-item")) place(); });
      box.addEventListener("change", e => { const s = e.target.closest && e.target.closest(".mod-pin"); if (!s) return; W.choice.set(+s.dataset.i, s.value); show(); const again = $("mod-pin-" + s.dataset.i); if (again) again.focus(); });
    }
    function pick(id, focus) {
      if (id !== W.id) { W.id = id; W.choice = new Map(); W.tried = false; }
      show();
      if (focus) { const on = $("module-modal").querySelector(".mod-item[aria-selected='true']"); if (on) on.focus(); }
    }
    return { init, open, close, place, pick, dropped, cancelled, isOpen: () => W.open, state: W, pending: () => pending, rows: () => { const c = boardComp(), m = M().get(W.id); return c && m ? rowsOf(m, c) : []; }, defOf: id => defOf(M().get(id)) };
  }
  root.CadModules = CadModules;
})(typeof window !== "undefined" ? window : globalThis);
