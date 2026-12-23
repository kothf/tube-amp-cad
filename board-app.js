/* =============================================================================
   BOARD DESIGN — the editor window. Gets the netlist from the Circuit CAD (which
   also keeps the board document with the circuit), places footprints, routes tracks
   on two copper layers, places vias, texts and mounting holes, measures, shows the
   ratsnest and the design-rule check; Board setup and Design rules dialogs; layers.
   Depends on: windows.js, panels.js, cad-components.js, board-core.js, board-route.js (Auto-route)
   ============================================================================= */
(function () {
  "use strict";
  const B = BoardCore, $ = id => document.getElementById(id);
  const VERSION = (() => { const sc = document.currentScript; const q = sc && sc.src.split("?")[1]; return q ? "?" + q : ""; })();
  const LAYER_INFO = [
    ["F.Cu", "Top copper", "#e5534b"], ["In1.Cu", "Inner 1 copper", "#c9b458"], ["In2.Cu", "Inner 2 copper", "#c264c2"], ["In3.Cu", "Inner 3 copper", "#3fb9a8"], ["In4.Cu", "Inner 4 copper", "#9a8cff"], ["B.Cu", "Bottom copper", "#4d8fdc"], ["zones", "Copper pours", "#8b949e"], ["F.SilkS", "Top silkscreen", "#e6edf3"], ["B.SilkS", "Bottom silkscreen", "#b392f0"],
    ["Edge.Cuts", "Board outline", "#ffd54f"], ["keepouts", "Keep-out areas", "#ff9e3d"], ["Holes", "Mounting holes", "#9aa7b4"], ["rats", "Ratsnest", "#c9d1d9"], ["drc", "Rule markers", "#ff7b72"]
  ];
  const COLORS = Object.fromEntries(LAYER_INFO.map(([k, , c]) => [k, c]));
  COLORS.pad = "#d4a72c";

  const S = {
    netlist: null, raw: null, clr: null, board: B.newBoard(), model: null, conn: null, drc: [], hv: new Set(),
    view: { scale: 5, ox: 40, oy: 40 }, tool: "select", layer: "F.Cu", grid: 1.27, dim: 0.5,
    sel: null,              // { kind: "part", key } | { kind: "track" | "via" | "text" | "hole" | "zone" | "keepout", i } | { kind: "multi", parts, tracks, vias, texts, holes }
    fills: [],              // filled copper pours (BoardCore.fillZones), refilled on every change
    netHL: null,            // the highlighted net (Nets tab, ` key)
    netFromCad: false,      // netHL came from wires selected in the schematic (cleared with that selection)
    poly: null,             // a pour outline being drawn: [[x, y]...]
    routeBad: null,         // while routing: where the next segment breaks the clearance
    route: null,            // { net, layer, pts: [[x, y]...], w, segs: [] }
    measure: null,          // { a: [x, y], b: [x, y] | null, sa, sb: what each end stuck to }
    snapHint: null,         // the measure tool: where the pointer sticks (snapPoint)
    mMode: "centre",        // smart measure between two round things: centre | min (edge to edge) | max (outer span)
    shoveOn: (() => { try { return localStorage.getItem("tubecad_shove") !== "0"; } catch (e) { return true; } })(),   // routing pushes other nets' tracks aside
    mUnits: (() => { try { return localStorage.getItem("tubecad_munits") || "mm"; } catch (e) { return "mm"; } })(),
    pins: [],               // pinned measurements: { r } (BoardMeasure results); kept until taken off
    gridStyle: "lines", axes: true,   // the screen grid (lines | dots | off) and the X / Y axes
    drag: null, hover: null, mouse: [0, 0], space: false,
    history: [], hIndex: -1,
    show: Object.fromEntries(LAYER_INFO.map(([k]) => [k, true])),
    cad: false, saved: true, linked: false, pendingSync: null
  };
  let canvas;
  // the grid style and the axes are this viewer's preference (kept in the browser)
  const VIEW_KEY = "tubecad_board_view";
  try { const v = JSON.parse(localStorage.getItem(VIEW_KEY) || "{}"); if (["lines", "dots", "off"].includes(v.gridStyle)) S.gridStyle = v.gridStyle; if (typeof v.axes === "boolean") S.axes = v.axes; } catch (e) { /* no storage */ }
  const keepView = () => { try { localStorage.setItem(VIEW_KEY, JSON.stringify({ gridStyle: S.gridStyle, axes: S.axes })); } catch (e) { /* no storage */ } };
  const snap = v => +(Math.round(v / S.grid) * S.grid).toFixed(4);
  // The board's origin is its bottom-left corner, X to the right and Y up, as in the Gerbers and
  // the drill file. The document keeps y down from the top edge; the user reads and types
  // showY(y), and the grid runs from the origin (snapY).
  const showY = y => +(S.board.outline.h - y).toFixed(4);
  const snapY = v => +(S.board.outline.h - snap(S.board.outline.h - v)).toFixed(4);
  const toWorld = (sx, sy) => [(sx - S.view.ox) / S.view.scale, (sy - S.view.oy) / S.view.scale];
  const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const kv = (k, v, cls) => `<div class="kv${cls ? " " + cls : ""}"><span>${k}</span><b>${v}</b></div>`;
  const LISTS = { track: "tracks", via: "vias", text: "texts", hole: "holes", zone: "zones" };
  const appVersion = () => VERSION.replace(/^\?v=/, "") || "dev";

  // ---------------------------------------------------------------------------
  // Link with the CAD: BOARD_HELLO asks for the netlist and the stored board; the CAD
  // sends BOARD_NETLIST after every schematic change; BOARD_SAVE hands the board back
  // ---------------------------------------------------------------------------
  const bc = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("tube_cad_v2") : null;
  let saveTimer = 0, helloTimer = 0, reqId = 0;
  const pendingAck = {};
  // The CAD this board belongs to: its id comes in the URL (?cad=, from the CAD that opened the
  // board) or from the first CAD that answers; messages of another CAD tab are not for this board.
  // gen: the circuit the board was loaded for; a save carries it, so the CAD drops a save of the
  // circuit before. A circuit switched while the board routes waits until the routing has stopped.
  const ownCad = () => S.cadId || "";
  const fromOtherCad = m => !!(m.cad && S.cadId && m.cad !== S.cadId);
  S.cadId = (() => { try { return new URLSearchParams(location.search).get("cad") || ""; } catch (e) { return ""; } })();
  S.gen = undefined;
  let waitingReplace = null;
  // a message of the CAD that comes while this page is still loading waits for init (it draws on the canvas)
  const early = [];
  if (bc) bc.onmessage = e => {
    if (!canvas) { early.push(e); return; }
    const m = e.data || {};
    // a board window (not a tab) brought up by another CAD tab: it takes that tab's circuit
    if (m.type === "BOARD_LINK") { if (!ToolWindows.framed && m.target === ToolWindows.myName && m.cad && m.cad !== S.cadId) { S.cadId = m.cad; S.linked = false; keepCadInUrl(); hello(); } return; }
    if (fromOtherCad(m)) return;
    // File ▾ → Close project in the CAD: the 3D view closes, and a board window of its own with it
    if (m.type === "BOARD_CLOSE") { if (!$("view3d").hidden) close3D(); if (!ToolWindows.framed) { try { window.close(); } catch (e) { /* a window the browser keeps */ } } return; }
    if (m.type === "BOARD_NETLIST") {
      // not linked yet: only the answer to this board's hello (with the circuit's board) links it
      if (!S.linked && !m.replace) return;
      if (m.replace && router.busy) { waitingReplace = e; router.stop = true; msg("The schematic opened another circuit: its board comes once the routing has stopped"); afterRouting(); return; }
      // a netlist of another circuit than the board's (its board did not come): ask for it
      if (!m.replace && m.gen !== undefined && S.gen !== undefined && m.gen !== S.gen) { hello(); return; }
      clearTimeout(helloTimer);
      if (m.version !== undefined && m.version !== VERSION) status("bad", `The Circuit CAD runs another version (${(m.version || "?").replace("?v=", "")}): reload both tabs.`);
      S.linked = true;
      if (m.cad && !S.cadId) { S.cadId = m.cad; keepCadInUrl(); }
      if (m.replace) { clearTimeout(saveTimer); S.gen = m.gen; S.lost = B.leftOut(m.board); S.board = B.normaliseBoard(m.board); S.history = []; S.hIndex = -1; S.sel = null; S.route = null; }
      // imported SPICE tubes of the circuit: their socket and pinout come with them
      if (window.SpiceModel && Array.isArray(m.netlist.tubes)) m.netlist.tubes.forEach(t => { try { SpiceModel.register(t); } catch (e) { /* a built-in of that name */ } });
      S.raw = m.netlist; S.netlist = B.withHeaters(S.raw, S.board.rules);
      window.CadRevLabel = m.netlist.rev || "";      // ${REV} in board texts, "auto" in the sheet's Rev. field
      // a new board (or one without parts) takes the schematic's parts at once
      let placed = false;
      if (!Object.keys(S.board.parts).length && (m.netlist.parts || []).length) { const r = B.sync(S.board, S.netlist); placed = r.added.length > 0; if (placed) msg(`Placed ${r.added.length} parts below the board: drag them onto it, or Place all on the board`); }
      // a part number typed in the BOM that names the real part: its footprint (once per new number)
      const byNo = Object.keys(S.board.parts).length ? B.applyPartNumbers(S.board, S.netlist) : [];
      if (byNo.length) { if (S.hIndex >= 0) pushHistory(); save(); msg(byNo.length === 1 ? `${byNo[0].ref}: ${byNo[0].fp} from its ${/^socket /.test(byNo[0].text) ? "" : "part number "}(${byNo[0].text})` : `${byNo.length} parts took the footprint their part number or socket names (${byNo.map(x => x.ref).join(", ")})`); }
      if (S.hIndex < 0) pushHistory();
      if (placed) save();                     // the first placement goes into the circuit file too
      analyse(); checkSync();
      if (m.replace || placed) fit();
      render(); renderPanels();
      // the 3D view, when open, follows: another circuit's board (framed anew), parts placed or given
      // their footprint, new dissipations for the thermal map
      if (viewer && !$("view3d").hidden && (m.replace || placed || byNo.length || TH.on)) { const fr = !!(m.replace || placed); clearTimeout(v3Timer); v3Timer = setTimeout(() => build3D(fr), m.replace ? 0 : 300); }
      S.cad = true; status("ok", linkText());
    } else if (m.type === "CAD_SELECT" && S.model) {
      // the schematic's selection: select the same part here (without echoing it back)
      const ids = new Set(m.ids || []), g = S.model.parts.find(p => p.members.some(x => ids.has(x.id)));
      if (g) { S.sel = { kind: "part", key: g.key }; if (g.place) ensureVisible(g.place.x, g.place.y); renderPanels(); render(); }
      else if (S.sel && S.sel.kind === "part") { S.sel = null; renderPanels(); render(); }
      // wires of one net selected there: highlight that net here; cleared there: off again
      if (!g && typeof m.net === "number" && S.model.names[m.net] !== undefined) { S.netHL = m.net; S.netFromCad = true; msg(`Highlighting ${netName(m.net)} (selected in the schematic)`); renderNets(); render(); }
      else if (S.netFromCad && S.netHL !== null) { S.netHL = null; S.netFromCad = false; renderNets(); render(); }
    } else if (m.type === "BOARD_DIFF") {
      // Compare in the CAD's Revisions: the board's changes since that revision, drawn over the board
      S.revDiff = m.diff || null;
      if (S.revDiff) msg(`Changes since ${m.rev || "the revision"}: ${S.revDiff.text}`); else msg("Compare finished");
      render();
    } else if (m.type === "ACK" && pendingAck[m.id] && (!m.cad || m.cad === S.cadId)) { clearTimeout(pendingAck[m.id]); delete pendingAck[m.id]; S.saved = true; status("ok", linkText()); }
  };
  // cross-probing: a part selected here is selected in the schematic too
  function probe(g) { if (bc && g) bc.postMessage({ type: "BOARD_SELECT", cad: ownCad(), ids: g.members.map(m => m.id) }); }
  function selectPart(g) { S.sel = { kind: "part", key: g.key }; probe(g); }
  // the CAD id stays in the address, so a reload of this window keeps to the same CAD
  function keepCadInUrl() {
    if (ToolWindows.framed) return;
    try { const u = new URL(location.href); u.searchParams.set("cad", S.cadId); history.replaceState(history.state, "", u.pathname + u.search + u.hash); } catch (e) { /* a file:// page */ }
  }
  function hello() {
    if (!bc) { status("bad", "This browser cannot talk to the Circuit CAD window"); return; }
    clearTimeout(helloTimer);
    bc.postMessage({ type: "BOARD_HELLO", cad: ownCad() });
    helloTimer = setTimeout(() => {
      if (S.linked) return;
      // the CAD tab this window was linked to is gone (closed): the CAD open now takes it, if one is
      if (S.cadId && !ToolWindows.framed) { S.cadId = ""; hello(); return; }
      status("idle", "No Circuit CAD open: open it (Schematic, top left) to load the circuit's parts");
    }, 2000);
  }
  // a circuit opened in the schematic while the board routed: once the routing has stopped, its board
  function afterRouting() {
    clearTimeout(afterRouting.t);
    afterRouting.t = setTimeout(() => {
      if (router.busy) { afterRouting(); return; }
      const e = waitingReplace; waitingReplace = null;
      if (e) bc.onmessage(e);
    }, 200);
  }
  const linkText = () => { const nl = S.netlist || {}, t = nl.docno || nl.title; return `Linked to CAD${t ? " · " + t : ""} · ${S.model ? S.model.parts.length : 0} parts${S.saved ? "" : " · saving…"}`; };
  // the board goes to the CAD, which saves it with the circuit (debounced; the CAD acknowledges)
  function save() {
    S.saved = false;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!bc) return;
      const id = "b" + (++reqId);
      pendingAck[id] = setTimeout(() => { delete pendingAck[id]; status("bad", "Not saved: no Circuit CAD answered. Open it, or export the board file."); }, 2000);
      bc.postMessage({ type: "BOARD_SAVE", id, cad: ownCad(), gen: S.gen, doc: S.board });
    }, 300);
  }

  // ---------------------------------------------------------------------------
  // Model and checks
  // ---------------------------------------------------------------------------
  // light: while dragging, keep the pours as they were filled (they refill when the drag ends)
  // the layer picker: the layers tracks may run on (inner signal layers on a 4 or 6 layer board)
  function layerPicker() {
    const el = $("layer"), RL = B.routeLayers(S.board), key = RL.join();
    if (el.dataset.k !== key) { el.dataset.k = key; el.innerHTML = RL.map(L => `<option value="${L}">${B.layerName(L)} copper</option>`).join(""); }
    if (!RL.includes(S.layer)) S.layer = "F.Cu";
    el.value = S.layer;
  }
  function analyse(light) {
    layerPicker();
    if (S.raw) S.netlist = B.withHeaters(S.raw, S.board.rules);
    if (!S.netlist) { S.model = null; S.conn = null; S.drc = []; S.fills = []; cons.solve(); if (dimui.enforce()) cons.solve(); return; }
    S.hv = B.hvNets(S.netlist.volts, S.board.rules.hvVolts);
    S.model = B.model(S.board, S.netlist);
    cons.solve();   // construction geometry, and the holes tied to it moved where it now puts them
    // driving dimensions: what they hold moved back where it belongs (what was just moved by hand stays)
    if (dimui.enforce()) { S.model = B.model(S.board, S.netlist); cons.solve(); }
    // names of earlier versions stored in the board (net classes, pours, vias) move to today's
    if (B.migrateNetNames(S.board, S.model)) save();
    // star grounding: the ground returns and the star point steer the ground's ratsnest
    S.gg = S.board.rules.ground === "star" ? B.groundGroups(S.board, S.model, S.netlist) : null;
    const star = S.gg && S.gg.star ? { pad: S.gg.star, groupOf: S.gg.groupOf } : null;
    const c0 = B.connectivity(S.board, S.model.pads, null, star);
    S.clr = B.clearanceRules(S.board, S.model, S.hv, S.netlist);
    S.sp = B.socketPads(S.board, S.model);
    if (!light) {
      // teardrops first: the pours keep clear of other nets' teardrops
      const tears = S.board.rules.teardrops !== false ? B.teardrops(S.board, c0, S.clr, S.model) : [];
      S.fills = ((S.board.zones || []).length ? B.fillZones(S.board, S.model, c0, S.hv, S.netlist, tears) : [])
        .concat(tears.map(t => ({ tear: true, zone: -1, layer: t.layer, net: t.net, ti: t.ti, pts: t.pts, ops: [{ pol: "D", t: "region", pts: t.pts }], links: [] })));
    }
    S.conn = S.fills.some(f => !f.tear) ? B.connectivity(S.board, S.model.pads, S.fills, star) : c0;
    S.amps = B.netCurrents(S.netlist);
    S.drcBase = B.drc(S.board, S.model, S.conn, S.hv, S.fills, S.netlist);
    // the file's board was damaged: what it lost stays in the rule check while this board is open
    if (S.lost) S.drcBase.push({ kind: "damaged", x: 0, y: 0, msg: `The file's board is damaged. Left out: ${S.lost}` });
    thermalNotes(); thermalLater();
  }
  function checkSync() {
    if (!S.netlist) return;
    const parts = B.physicalParts(S.netlist), keys = new Set(parts.map(g => g.key));
    let add = parts.filter(g => !S.board.parts[g.key]).map(g => g.ref), del = Object.keys(S.board.parts).filter(k => !keys.has(k)).map(k => S.board.parts[k].ref);
    // the heater supplies and the star point come from the board's rules, not from the schematic: they follow at once
    const own = r => /^X[HG]\d+$/.test(r);
    if (add.concat(del).some(own)) {
      const r = B.sync(S.board, S.netlist, own); analyse(); save();
      const what = r => (/^XG/.test(r) ? "star ground point" : "heater supply");
      msg(r.added.length ? r.added.map(x => `${what(x)} ${x}`).join(", ") + " added below the board (Board ▾ → Design rules… sets it)" : r.removed.map(x => `${what(x)} ${x}`).join(", ") + " removed");
      add = add.filter(x => !own(x)); del = del.filter(x => !own(x));
    }
    S.pendingSync = add.length || del.length ? { add, del } : null;
    $("banner").hidden = !S.pendingSync;
    if (S.pendingSync) $("banner-text").textContent = `The schematic changed: ${add.length ? `${add.length} new part${add.length > 1 ? "s" : ""} (${add.slice(0, 6).join(", ")}${add.length > 6 ? "…" : ""})` : ""}${add.length && del.length ? "; " : ""}${del.length ? `${del.length} removed (${del.slice(0, 6).join(", ")})` : ""}.`;
    $("btn-sync").classList.toggle("warn", !!S.pendingSync);
  }
  function syncNow() {
    if (!S.netlist) return;
    const r = B.sync(S.board, S.netlist);
    commit(`Updated from the schematic: ${r.added.length} added${r.removed.length ? `, ${r.removed.length} removed` : ""}`);
  }
  const netName = n => (n === null || n === undefined ? "no net" : n === "short" ? "SHORT" : (S.model && S.model.names[n]) || String(n));
  const classOf = n => (n === null || n === undefined || n === "short" || !S.model ? "Signal" : B.netClassOf(n, S.model.names, S.hv, S.board.rules));
  const ruleOf = n => B.netRule(n === undefined || !S.model ? null : n, S.model ? S.model.names : {}, S.hv, S.board.rules);
  const trackWidth = n => ruleOf(n).track;
  const storedNet = n => (n === null || n === undefined || n === "short" ? undefined : netName(n));
  const netOfTrack = ti => { const it = S.conn && S.conn.items.find(it => it.kind === "track" && it.ti === ti); return it ? it.net : null; };
  // a track's points without repeats and without corners that are not corners
  function tidy(pts) {
    const out = [];
    pts.forEach(p => { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push([+p[0].toFixed(4), +p[1].toFixed(4)]); });
    for (let k = out.length - 2; k >= 1; k--) { const [a, b, c] = [out[k - 1], out[k], out[k + 1]]; if (Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < 1e-6 && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0) out.splice(k, 1); }
    return out;
  }

  // ---------------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------------
  function pushHistory() {
    S.history = S.history.slice(0, S.hIndex + 1); S.history.push(JSON.stringify({ ...S.board, panel: undefined }));   // the panel (and its boards) stays out of undo
    if (S.history.length > 200) S.history.shift();
    S.hIndex = S.history.length - 1;
  }
  function refresh() { analyse(); checkSync(); save(); render(); renderPanels(); sheetUi(); if (viewer && !$("view3d").hidden) { clearTimeout(v3Timer); v3Timer = setTimeout(() => build3D(false), 150); } }
  function commit(text) { pushHistory(); refresh(); if (text) msg(text); }
  function undo() { if (sketch.active()) { sketch.undo(); return; } if (S.hIndex > 0) { S.hIndex--; restore(); } }
  function redo() { if (sketch.active()) { sketch.redo(); return; } if (S.hIndex < S.history.length - 1) { S.hIndex++; restore(); } }
  // a board of another height: the screen keeps the origin (the bottom-left corner) still
  // (outline.at: where the box's top-left corner is in a frame that never moves; setHeight and a new
  // outline shape keep it, so the screen stays still whichever corner the change moved)
  const atOf = o => (Array.isArray(o.at) ? o.at : [0, 0]);
  function restore() { const a0 = atOf(S.board.outline), panel = S.board.panel; S.board = JSON.parse(S.history[S.hIndex]); if (panel) S.board.panel = panel; const a1 = atOf(S.board.outline); S.view.ox += (a1[0] - a0[0]) * S.view.scale; S.view.oy += (a1[1] - a0[1]) * S.view.scale; S.sel = null; S.measure = null; refresh(); }
  // A new board height keeps the origin where it is: everything on the board (and a locked
  // sheet) moves down by the change in the document, so only the top edge moves.
  function setHeight(h) {
    const b = S.board, dh = +(h - b.outline.h).toFixed(4); if (!dh) return;
    const mv = o => { if (Number.isFinite(o.y)) o.y = +(o.y + dh).toFixed(4); }, mp = p => { p[1] = +(p[1] + dh).toFixed(4); };
    Object.values(b.parts).forEach(mv); b.vias.forEach(mv); b.holes.forEach(mv); b.texts.forEach(mv);
    b.tracks.forEach(t => t.pts.forEach(mp)); b.zones.forEach(z => z.pts && z.pts.forEach(mp)); b.keepouts.forEach(k => k.pts.forEach(mp));
    if (b.sheet && b.sheet.locked && Number.isFinite(b.sheet.y)) b.sheet.y = +(b.sheet.y + dh).toFixed(4);
    // the filled pours and teardrops move too: a light analyse (outline drag) keeps them, and left
    // behind they drew as stray copper until the full analyse at the end (new arrays: some are shared)
    const sp = pts => pts.map(q => [q[0], +(q[1] + dh).toFixed(4)]);
    S.fills.forEach(f => { if (f.pts) f.pts = sp(f.pts); f.ops = f.ops.map(op => ({ ...op, ...(op.pts ? { pts: sp(op.pts) } : {}), ...(Number.isFinite(op.y) ? { y: +(op.y + dh).toFixed(4) } : {}) })); });
    b.outline.h = h; b.outline.at = [atOf(b.outline)[0], +(atOf(b.outline)[1] - dh).toFixed(4)]; S.view.oy -= dh * S.view.scale; S.measure = null;
  }
  // Everything on the board moved by dx, dy in the document (the outline's box starts at 0, 0 again
  // after its shape changed); the screen stays still
  function shiftBoard(dx, dy) {
    const b = S.board; if (!dx && !dy) return;
    const mv = o => { if (Number.isFinite(o.x)) o.x = +(o.x + dx).toFixed(4); if (Number.isFinite(o.y)) o.y = +(o.y + dy).toFixed(4); }, mp = p => { p[0] = +(p[0] + dx).toFixed(4); p[1] = +(p[1] + dy).toFixed(4); };
    Object.values(b.parts).forEach(mv); b.vias.forEach(mv); b.holes.forEach(mv); b.texts.forEach(mv);
    b.tracks.forEach(t => t.pts.forEach(mp)); b.zones.forEach(z => z.pts && z.pts.forEach(mp)); b.keepouts.forEach(k => k.pts.forEach(mp));
    if (b.sheet && b.sheet.locked && Number.isFinite(b.sheet.y)) { b.sheet.x = +(b.sheet.x + dx).toFixed(4); b.sheet.y = +(b.sheet.y + dy).toFixed(4); }
    S.view.ox -= dx * S.view.scale; S.view.oy -= dy * S.view.scale;
  }
  /** A new outline (from the sketch, or Board setup's shape): o is { w, h, r, shape? } with its box at
      0, 0; dx, dy: how far the sketch moved to get there, so the board's things move as much and stay where
      they are under it. remap(oldCurves, newCurves, newH) → { old curve index: new } keeps the
      construction lines tied to an edge on that edge. */
  function applyOutline(o, dx, dy, remap, text) {
    const old = S.board.outline, map = moveOutline(o, dx, dy, remap);
    const gone = dimui.outlineChanged(old, map);
    S.sel = null; S.measure = null;
    commit((text || `Board outline: ${BoardOutline.describe(S.board.outline)}`) + (gone ? `; ${gone > 1 ? `${gone} dimensions went with the edges they were on` : "1 dimension went with the edge it was on"}` : ""));
  }
  /** the outline replaced and everything on the board kept in its place, without a step for Ctrl+Z
      (the dimensions resize the board this way from inside analyse); → the curve map, if any */
  function moveOutline(o, dx, dy, remap) {
    const b = S.board, K = window.BoardConstruct, old = b.outline, h0 = old.h, oldCurves = K.outlineCurves(old);
    dx = dx || 0; dy = dy || 0;
    shiftBoard(dx, dy);
    const at0 = atOf(old);
    b.outline = { ...o, at: [+(at0[0] - dx).toFixed(4), +(at0[1] - dy).toFixed(4)] };
    // the construction's own coordinates count from the bottom-left corner of the box, Y up
    const map = remap ? remap(oldCurves, K.outlineCurves(b.outline), o.h) : null;
    K.shift(b, dx, +(o.h - h0 - dy).toFixed(4), map);
    return map;
  }

  // ---------------------------------------------------------------------------
  // Hit testing
  // ---------------------------------------------------------------------------
  function partBox(g) {
    const pts = [[g.fp.box[0], g.fp.box[1]], [g.fp.box[2], g.fp.box[1]], [g.fp.box[0], g.fp.box[3]], [g.fp.box[2], g.fp.box[3]]].map(p => B.place(p, g.place));
    return { x1: Math.min(...pts.map(p => p[0])), y1: Math.min(...pts.map(p => p[1])), x2: Math.max(...pts.map(p => p[0])), y2: Math.max(...pts.map(p => p[1])) };
  }
  // an SMD pad only while its layer is shown
  const hitPad = (x, y) => S.model && S.model.pads.find(p => (!p.smd || S.show[p.layers[0]]) && Math.abs(x - p.x) <= p.w / 2 + 0.2 && Math.abs(y - p.y) <= p.h / 2 + 0.2);
  function hitPart(x, y) {
    if (!S.model) return null;
    // (a part's board-standing heatsink picks it too)
    for (let i = S.model.parts.length - 1; i >= 0; i--) { const g = S.model.parts[i]; if (!g.place) continue; const b = partBox(g), h = B.sinkBox && B.sinkBox(g); if ((x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2) || (h && x >= h.x1 && x <= h.x2 && y >= h.y1 && y <= h.y2)) return g; }
    return null;
  }
  function hitSeg(x, y, tolPx) {
    const tol = (tolPx === undefined ? 3 : tolPx) / S.view.scale;
    for (let i = S.board.tracks.length - 1; i >= 0; i--) { const t = S.board.tracks[i]; if (!S.show[t.layer]) continue; for (let k = 0; k + 1 < t.pts.length; k++) if (B.segDist(t.pts[k][0], t.pts[k][1], t.pts[k + 1][0], t.pts[k + 1][1], x, y) <= t.w / 2 + tol) return { i, k }; }
    return null;
  }
  const hitTrack = (x, y) => { const h = hitSeg(x, y); return h ? h.i : -1; };
  // pours and keep-outs (areas) are picked by their outline (inside, the copper and parts under them
  // stay selectable); the selected one's corners are handles
  const AREAS = { zone: "zones", keepout: "keepouts" };
  const areaPoly = (kind, a) => (kind === "zone" ? B.zonePoly(S.board, a) : a.pts);
  const areaShown = (kind, a) => (kind === "zone" ? S.show.zones && S.show[a.layer] : S.show.keepouts && B.koLayers(a).some(l => S.show[l]));
  function hitAreaCorner(x, y) {
    if (!S.sel || !AREAS[S.sel.kind]) return -1;
    const a = S.board[AREAS[S.sel.kind]][S.sel.i]; if (!a || !a.pts) return -1;
    return a.pts.findIndex(p => Math.hypot(p[0] - x, p[1] - y) <= 6 / S.view.scale);
  }
  // the "+" in the middle of each edge of the selected area: dragging it adds a corner there
  function hitAreaMid(x, y) {
    if (!S.sel || !AREAS[S.sel.kind]) return -1;
    const a = S.board[AREAS[S.sel.kind]][S.sel.i]; if (!a || !a.pts) return -1;
    const P = a.pts;
    return P.findIndex((p, k) => { const q = P[(k + 1) % P.length]; return Math.hypot((p[0] + q[0]) / 2 - x, (p[1] + q[1]) / 2 - y) <= 6 / S.view.scale; });
  }
  // a corner of the selected area removed (an area keeps three at least)
  function dropCorner(k) {
    const a = S.board[AREAS[S.sel.kind]][S.sel.i];
    if (a.locked) { lockedNote(); return; }
    if (a.pts.length <= 3) { msg("An area keeps three corners at least"); return; }
    a.pts.splice(k, 1); commit(`Corner removed: ${a.pts.length} left`);
  }
  // a pour's outline over the whole board: a rectangle (the pour is cut to the outline, round corners and edge clearance included)
  function boardShape() { const o = S.board.outline; return [[0, 0], [o.w, 0], [o.w, o.h], [0, o.h]]; }
  // the convex hull round the given parts' courtyards, m mm out (a pour round them)
  function hullAround(keys, m) {
    const pts = [];
    S.model.parts.forEach(g => { if (!g.place || !keys.includes(g.key)) return; const b = B.partBox(g); [[b.x1 - m, b.y1 - m], [b.x2 + m, b.y1 - m], [b.x2 + m, b.y2 + m], [b.x1 - m, b.y2 + m]].forEach(p => pts.push([snap(p[0]), snapY(p[1])])); });
    if (pts.length < 3) return null;
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    pts.forEach(p => { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
    pts.slice().reverse().forEach(p => { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); });
    const h = lo.slice(0, -1).concat(hi.slice(0, -1));
    return h.length >= 3 ? h : null;
  }
  const onBoardKeys = () => { const o = S.board.outline; return S.model ? S.model.parts.filter(g => g.place && g.place.x >= 0 && g.place.x <= o.w && g.place.y >= 0 && g.place.y <= o.h).map(g => g.key) : []; };
  function pourAround(keys) {
    const P = hullAround(keys, 2); if (!P) { msg("No parts on the board to pour round"); return null; }
    return P;
  }
  // refill the pours while a corner or the whole area is dragged (at most every 120 ms)
  let liveT = 0;
  function liveFill() { const t = performance.now(); if (t - liveT < 120) return; analyse(); liveT = performance.now(); }
  function hitArea(x, y) {
    const tol = 5 / S.view.scale;
    for (const kind of ["keepout", "zone"]) {
      const list = S.board[AREAS[kind]] || [];
      for (let i = list.length - 1; i >= 0; i--) {
        if (!areaShown(kind, list[i])) continue;
        const P = areaPoly(kind, list[i]);
        for (let k = 0, j = P.length - 1; k < P.length; j = k++) if (B.segDist(P[j][0], P[j][1], P[k][0], P[k][1], x, y) <= tol) return { kind, i };
      }
    }
    return null;
  }
  // a pour picked from inside, where nothing else lies under the pointer: the active layer's first, then the topmost
  function pourAt(x, y) {
    const list = S.board.zones || [], at = [];
    for (let i = list.length - 1; i >= 0; i--) if (areaShown("zone", list[i]) && B.pip(x, y, areaPoly("zone", list[i]))) at.push(i);
    const i = at.find(k => list[k].layer === S.layer); return at.length ? { kind: "zone", i: i === undefined ? at[0] : i } : null;
  }
  const hitVia = (x, y) => S.board.vias.findIndex(v => Math.hypot(v.x - x, v.y - y) <= (v.pad || S.board.rules.viaPad) / 2);
  const holeR = h => (h.plated ? B.holeRing(h) : h.d) / 2;
  const hitHole = (x, y) => (S.show.Holes ? S.board.holes.findIndex(h => Math.hypot(h.x - x, h.y - y) <= holeR(h) + 0.6) : -1);
  function textBox(t) { const w = Math.max(t.size, B.strokeText(t.text, 0, 0, t.size).width), h = t.size; return (t.rot & 1) ? { x1: t.x - h / 2, y1: t.y - w / 2, x2: t.x + h / 2, y2: t.y + w / 2 } : { x1: t.x - w / 2, y1: t.y - h / 2, x2: t.x + w / 2, y2: t.y + h / 2 }; }
  const hitText = (x, y) => S.board.texts.findIndex(t => { if (!S.show[t.layer]) return false; const b = textBox(t); return x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2; });
  // the board's edge (outside the handle): dragging it moves the board on the drawing sheet. It is
  // grabbed on the line and up to 8 px outside; a pour's outline (0.5 mm in) is picked further in
  const onEdge = (x, y) => { const d = B.edgeDist(x, y, S.board.outline) * S.view.scale; return S.show["Edge.Cuts"] && !!sheetPlace() && d >= -8 && d <= 2; };
  // the board's resize handle: its top-right corner (the origin, bottom left, stays put)
  const onHandle = (x, y) => { const o = S.board.outline, t = 6 / S.view.scale; return !o.shape && S.show["Edge.Cuts"] && Math.abs(x - o.w) <= t && Math.abs(y) <= t; };
  function netAt(x, y) {
    const p = hitPad(x, y); if (p) return { net: p.net, pad: p };
    const vi = hitVia(x, y); if (vi >= 0 && S.conn) { const it = S.conn.items.find(it => it.kind === "via" && it.vi === vi); if (it && it.net !== null && it.net !== "short") { const v = S.board.vias[vi]; return { net: it.net, at: [v.x, v.y] }; } }
    const h = hitSeg(x, y); if (h && S.conn) { const it = S.conn.items.find(it => it.kind === "track" && it.ti === h.i); if (it && it.net !== null && it.net !== "short") return { net: it.net, track: h.i, at: onTrack(h.i, x, y) }; }
    return null;
  }
  // the point of track ti a route joins at: a corner or end within 8 px; else where a straight or
  // 45° line from the route's last corner (from) meets it near the pointer; else the nearest point
  // of its centre line (so the new copper really touches it, on or off the grid)
  function onTrack(ti, x, y, from) {
    const t = S.board.tracks[ti], tol = 8 / S.view.scale;
    let best = null, bd = Infinity;
    t.pts.forEach(p => { const d = Math.hypot(p[0] - x, p[1] - y); if (d <= tol && d < bd) { bd = d; best = p.slice(); } });
    if (best) return best;
    if (from) {
      const reach = Math.max(tol, S.grid * 1.5);
      for (let k = 0; k + 1 < t.pts.length; k++) {
        const [a, b] = [t.pts[k], t.pts[k + 1]], ex = b[0] - a[0], ey = b[1] - a[1];
        [[1, 0], [0, 1], [1, 1], [1, -1]].forEach(([ux, uy]) => {
          const den = ux * ey - uy * ex; if (Math.abs(den) < 1e-9) return;
          const u = ((from[0] - a[0]) * uy - (from[1] - a[1]) * ux) / -den;   // along the track segment
          if (u < -1e-9 || u > 1 + 1e-9) return;
          const q = [a[0] + u * ex, a[1] + u * ey], d = Math.hypot(q[0] - x, q[1] - y);
          if (d <= reach && d < bd) { bd = d; best = [+q[0].toFixed(4), +q[1].toFixed(4)]; }
        });
      }
      if (best) return best;
    }
    for (let k = 0; k + 1 < t.pts.length; k++) {
      const [a, b] = [t.pts[k], t.pts[k + 1]], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
      const u = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0, q = [a[0] + u * dx, a[1] + u * dy], d = Math.hypot(q[0] - x, q[1] - y);
      if (d < bd) { bd = d; best = [+q[0].toFixed(4), +q[1].toFixed(4)]; }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Routing: from a pad, 45° bends (straight first, then the diagonal), V changes layer with a via
  // ---------------------------------------------------------------------------
  // alt: the diagonal first, then straight
  function bend(a, b, alt) {
    const dx = b[0] - a[0], dy = b[1] - a[1], ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax < 1e-6 || ay < 1e-6 || Math.abs(ax - ay) < 1e-6) return [b];
    const d = Math.min(ax, ay);
    if (alt) return [[a[0] + Math.sign(dx) * d, a[1] + Math.sign(dy) * d], b];
    return [ax > ay ? [b[0] - Math.sign(dx) * d, a[1]] : [a[0], b[1] - Math.sign(dy) * d], b];
  }
  // Which bend comes first follows the pointer, as in KiCad: within TRAIL_PX of the last corner the
  // way the pointer heads decides (along an axis: straight first; at about 45°: the diagonal
  // first); once it has left that circle the choice stays, until it comes back. / sets it by hand
  // until the next corner.
  const TRAIL_PX = 40;
  function followPointer(x, y) {
    const r = S.route; if (!r || r.manual) return;
    const last = r.pts[r.pts.length - 1], dx = x - last[0], dy = y - last[1], d = Math.hypot(dx, dy) * S.view.scale;
    if (d < 4 || (d > TRAIL_PX && r.decided)) return;
    const a = Math.atan2(Math.abs(dy), Math.abs(dx)) * 180 / Math.PI;
    r.flip = a > 22.5 && a < 67.5; r.decided = true;
  }
  // a new corner: the next bend follows the pointer again
  function newCorner(r) { r.decided = false; r.manual = false; }
  // the segments from the last corner to the pointer: straight first or the diagonal first (as the
  // pointer left the corner, or as / set it), and the other way round by itself when only that one
  // keeps the clearance
  function routeTail() {
    const r = S.route, last = r.pts[r.pts.length - 1], t = routeTarget();
    const a = [last].concat(bend(last, t.p, r.flip)), badA = tailCheck(a);
    if (!badA) return { pts: a, t, bad: null };
    const b = [last].concat(bend(last, t.p, !r.flip)), badB = tailCheck(b);
    if (!badB) return { pts: b, t, bad: null };
    // push and shove: other nets' tracks step aside when only tracks are in the way
    if (S.shoveOn && S.conn) {
      for (const pts of [a, b]) {
        if (tailCheck(pts, { tracks: false })) continue;
        const sh = shoveFor(pts);
        if (sh.moved) return { pts, t, bad: null, shove: sh.moved };
      }
      const sh = tailCheck(a, { tracks: false }) ? null : shoveFor(a);
      if (sh && sh.fail) badA.shove = sh.fail;
    }
    return { pts: a, t, bad: badA };
  }
  // the tracks the segments pts would push aside (BoardShove), cached for the same tail
  function shoveFor(pts) {
    const r = S.route, key = JSON.stringify([pts, r.layer, r.w]);
    if (r.shoveKey === key && r.shoveConn === S.conn) return r.shoveRes;
    const tracks = S.board.tracks.map((t, i) => ({ layer: t.layer, w: t.w, pts: t.pts, net: netOfTrack(i), locked: !!t.locked }));
    const segs = []; for (let k = 0; k + 1 < pts.length; k++) segs.push([pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]]);
    const need = (a, b) => S.clr ? S.clr.need(a, b).c : Math.max(ruleOf(a).clearance, ruleOf(b).clearance);
    const res = BoardShove.shove({ tracks, layer: r.layer, net: r.net, segs, r: r.w / 2, need,
      fixed: (s, w2, net) => segBad(s, net, w2, r.layer, { tracks: false }) });
    r.shoveKey = key; r.shoveConn = S.conn; r.shoveRes = res;
    return res;
  }
  // the clearance of the segments to the pointer against other nets' copper, holes and the edge
  function routeCheck() { return S.route && S.conn ? routeTail().bad : null; }
  function tailCheck(pts, o) {
    const r = S.route;
    for (let k = 0; k + 1 < pts.length; k++) {
      const bad = segBad([pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]], r.net, r.w / 2, r.layer, Object.assign({ vias: r.vias || [] }, o));
      if (bad) return bad;
    }
    return null;
  }
  // one segment s of net (half width w2) on layer against other nets' copper (o.tracks false: not
  // their tracks), keep-outs and holes: null, or what it comes too close to
  function segBad(s, net, w2, layer, o) {
    o = o || {}; const mine = ruleOf(net).clearance, own = o.vias || [];
    for (const it of S.conn.items) {
      if (!it.layers.includes(layer) || (it.net === net && net !== null)) continue;
      if (it.kind === "track" && o.tracks === false) continue;
      if (it.kind === "via" && own.includes(it.vi)) continue;   // the route's own via: not joined to its net until the route ends
      let need = S.clr ? S.clr.need(net, it.net, { s, r: w2, layers: [layer] }, it).c : Math.max(mine, ruleOf(it.net).clearance); const g = B.segItem(s, it) - w2;   // a square pad as its rectangle, as the check measures it
      if (g < need - 1e-6 && it.kind === "pad") { const eg = B.entryGap(s, it, S.conn.items); if (eg !== null) need = Math.min(need, eg - 0.02); }
      if (g < need - 1e-6 && it.kind === "pad" && S.sp) { const us = B.underSocket(S.sp, it, { s }); if (us !== null) need = Math.min(need, us); }
      if (g < need - 1e-6 && it.kind === "track" && B.anchoredOk({ s, r: w2 }, it, g, need, S.conn.items)) continue;
      if (g < need - 1e-6) { const [x, y] = it.kind === "pad" ? [it.pad.x, it.pad.y] : [(it.s[0] + it.s[2]) / 2, (it.s[1] + it.s[3]) / 2]; return { x, y, g, need, what: it.kind === "pad" ? `${it.pad.ref}-${it.pad.num}` : it.kind === "via" ? "a via" : "a track", net: netName(it.net) }; }
    }
    for (const ko of S.board.keepouts) if (ko.tracks !== false && B.koLayers(ko).includes(layer) && B.segInPoly(s, ko.pts, w2)) return { x: s[2], y: s[3], g: 0, need: 0, what: ko.name ? `keep-out "${ko.name}"` : "a keep-out area", net: "", ko: true };
    const hn = Math.max(mine, S.clr ? S.clr.toChassis(net).c : 0);
    for (const h of B.npHoles(S.board, S.model)) { const need = h.part ? mine : hn, g = B.segDist(s[0], s[1], s[2], s[3], h.x, h.y) - w2 - h.d / 2; if (g < need - 1e-6) return { x: h.x, y: h.y, g, need, what: h.part ? `${h.ref}'s unplated hole` : "a mounting hole", net: "" }; }
    return null;
  }
  // where the route goes next: { p, end: the click finishes it there, what }.
  // A pad's centre; the net's own via or track (a corner, else onto its centre line) on this
  // layer; else the grid, lined up with the last corner and with the net's pads and vias when
  // within half a grid step, so tracks run straight into pads that are off the grid.
  function routeTarget() {
    const [x, y] = S.mouse, r = S.route, p = hitPad(x, y);
    if (p) return { p: [p.x, p.y], end: true, what: `${p.ref}-${p.num}` };
    if (r && S.conn) {
      // on the first corner, copper already joined to where the route began is a corner, not the end
      // (ending there would join nothing); later it ends the route (a loop back onto the net)
      const home = r.pts.length === 1 ? routeHome() : null;
      const vi = hitVia(x, y), vit = vi >= 0 && S.conn.items.find(it => it.kind === "via" && it.vi === vi);
      if (vit && vit.net === r.net && vit.cluster !== home) { const v = S.board.vias[vi]; return { p: [v.x, v.y], end: true, what: "via" }; }
      const h = hitSeg(x, y), tit = h && S.board.tracks[h.i].layer === r.layer && S.conn.items.find(it => it.kind === "track" && it.ti === h.i);
      if (tit && tit.net === r.net && tit.cluster !== home && !(r.pts.length === 1 && h.i === r.from)) return { p: onTrack(h.i, x, y, r.pts[r.pts.length - 1]), end: true, what: "track" };
    }
    let gx = snap(x), gy = snapY(y);
    if (r) {
      const half = S.grid / 2 + 1e-6, last = r.pts[r.pts.length - 1];
      const xs = [last[0]], ys = [last[1]];
      if (S.model) S.model.pads.forEach(q => { if (q.net === r.net) { xs.push(q.x); ys.push(q.y); } });
      S.board.vias.forEach(v => { xs.push(v.x); ys.push(v.y); });
      const near = (v, list, raw) => { let b = v, bd = half; list.forEach(c => { const d = Math.abs(c - raw); if (d < bd) { bd = d; b = c; } }); return b; };
      gx = near(gx, xs, x); gy = near(gy, ys, y);
    }
    return { p: [gx, gy], end: false, what: "grid" };
  }
  // the copper cluster the route starts from: the pad, via or track under its first point
  function routeHome() {
    const r = S.route, [x, y] = r.pts[0], its = S.conn.items;
    const it = its.find(it => it.kind === "pad" && Math.hypot(it.pad.x - x, it.pad.y - y) < 1e-6) || its.find(it => it.kind === "via" && Math.hypot(it.s[0] - x, it.s[1] - y) < 1e-6)
      || its.find(it => it.kind === "track" && it.layers.includes(r.layer) && B.segDist(it.s[0], it.s[1], it.s[2], it.s[3], x, y) < 1e-4);
    return it ? it.cluster : null;
  }
  function startRoute(x, y) {
    const at = netAt(x, y);
    if (!at) { msg("Start a track on a pad (or on a routed track)"); return; }
    const start = at.pad ? [at.pad.x, at.pad.y] : at.at;
    // from an SMD pad the track starts on the pad's own layer
    if (at.pad && at.pad.smd && at.pad.layers[0] !== S.layer) setLayer(at.pad.layers[0]);
    // the class width, or wider when the net's DC current asks for it (IPC-2221)
    const I = (S.amps || {})[at.net], wI = Math.ceil(B.currentWidth(I, S.board.rules, S.board.stackup) * 20) / 20;
    S.route = { net: at.net, layer: S.layer, w: Math.max(trackWidth(at.net), wI), pts: [start], segs: [], from: at.track, flip: false };
    msg(`Routing ${netName(at.net)} (${classOf(at.net)}${I ? `, ${B.fmtA(I)}` : ""}, ${S.route.w} mm) on ${S.layer}: click corners (the bend follows the way you move off the last one), end on a pad, track or via of the same net; /: the other bend, V: via, Backspace: undo a corner, Esc: stop`);
    render();
  }
  function routeClick(e) {
    const r = S.route, tail = routeTail(), tgt = tail.t.p, last = r.pts[r.pts.length - 1], bad = tail.bad;
    if (bad && bad.ko && !(e && e.shiftKey)) { msg(`Not through ${bad.what}: route around it, or Shift+click to place it anyway`); return; }
    if (bad && !(e && e.shiftKey)) { msg(`Too close to ${bad.what}${bad.net ? " on " + bad.net : ""}: ${Math.max(0, bad.g).toFixed(2)} mm < ${bad.need} mm. Choose another way, or Shift+click to place it anyway`); return; }
    if (Math.hypot(tgt[0] - last[0], tgt[1] - last[1]) < 1e-6) { finishRoute(); return; }
    const p = hitPad(tgt[0], tgt[1]);
    // an SMD pad on the other side: the track needs a via (V) to get there
    if (p && p.smd && !p.layers.includes(r.layer)) { msg(`${p.ref}-${p.num} is an SMD pad on ${p.layers[0] === "F.Cu" ? "the top" : "the bottom"}, this track is on ${r.layer}: place a via (V) first`); return; }
    if (tail.shove) {
      // the pushed tracks take their new shape; Backspace past this corner puts them back
      const old = []; tail.shove.forEach((pts, ti) => { old.push([ti, S.board.tracks[ti].pts]); S.board.tracks[ti].pts = pts; });
      (r.shoved = r.shoved || []).push({ n: r.pts.length, segs: r.segs.length, old });
      msg(`Pushed ${old.length === 1 ? "a track" : old.length + " tracks"} aside (Backspace puts ${old.length === 1 ? "it" : "them"} back)`);
    }
    tail.pts.slice(1).forEach(q => r.pts.push(q));
    newCorner(r);
    if (tail.shove) analyse();
    if (p && r.pts.length > 1) {
      if (p.net !== r.net) msg(`${p.ref}-${p.num} is on ${netName(p.net)}, not ${netName(r.net)}: the check will report a short`);
      finishRoute(); return;
    }
    if (tail.t.end && r.pts.length > 1) { finishRoute(); msg(`Joined the ${tail.t.what} of ${netName(r.net)}`); return; }
    render();
  }
  // a via, and the route goes on on layer to (by default top <-> bottom)
  function routeVia(to) {
    const r = S.route, last = r.pts[r.pts.length - 1];
    if (r.pts.length > 1) r.segs.push({ layer: r.layer, w: r.w, pts: r.pts.slice() });
    const vr = ruleOf(r.net); S.board.vias.push({ x: last[0], y: last[1], drill: vr.viaDrill, pad: vr.viaPad, net: storedNet(r.net) });
    r.layer = typeof to === "string" ? to : r.layer === "F.Cu" ? "B.Cu" : "F.Cu"; r.pts = [last]; r.via = S.board.vias.length - 1; (r.vias = r.vias || []).push(r.via); newCorner(r);
    setLayer(r.layer); analyse(); render();
  }
  // ---------------------------------------------------------------------------
  // Differential pairs and length matching (board-hs.js)
  // ---------------------------------------------------------------------------
  const netId = name => { if (!S.model) return null; const e = Object.entries(S.model.names).find(([, v]) => v === name); return e ? (isNaN(+e[0]) ? e[0] : +e[0]) : null; };
  // the length net n should have: its pair partner's when that is longer, else its length group's
  // target or longest; { target, tol, why } or null
  function lengthTarget(n) {
    if (!S.conn || !window.BoardHs) return null;
    const L = BoardHs.netLengths(S.conn), nm = netName(n), cur = L.get(n) || 0, R = S.board.rules, pr = B.pairOf(nm, R);
    if (pr) { const o = L.get(netId(pr.partner)) || 0; if (o > cur + pr.skew / 2) return { target: o, tol: pr.skew, why: `to ${pr.partner}'s ${o.toFixed(2)} mm` }; }
    const g = (R.lengths || []).find(g => g.nets.includes(nm));
    if (g) {
      const target = g.target > 0 ? g.target : Math.max(...g.nets.map(x => L.get(netId(x)) || 0));
      if (target > cur + g.tol / 2) return { target, tol: g.tol, why: `to ${target.toFixed(2)} mm, group "${g.name}"` };
    }
    return null;
  }
  // a via fence (R5) along both sides of a track: ground vias every λ/20 (the RF class's fence frequency) or
  // 2.5 mm, outside the class's gap to the pour; vias that would break a clearance are left out
  function viaFence(ti) {
    const t = S.board.tracks[ti], n = netOfTrack(ti), R = S.board.rules, names = S.model ? S.model.names : {};
    const gnd = netId("GND") !== null ? netId("GND") : null, zone = (S.board.zones || []).find(z => z.net && z.net !== netName(n));
    const gn = gnd !== null ? gnd : zone ? netId(zone.net) : null;
    if (gn === null) { msg("A via fence needs a ground net (GND, or a pour of another net)"); return; }
    const cls = B.netClassOf(n, names, S.hv, R), c = BoardHs.rfClasses(R).find(q => q.name === cls), rule = ruleOf(n), vr = ruleOf(gn);
    const geo = BoardHs.line(S.board, t.layer, t.w, { type: c ? c.line : "microstrip", s: rule.clearance });
    const layers = B.copperOf(S.board);
    const clear = (x, y, r) => layers.every(L => !segBad([x, y, x, y], gn, r, L)) && B.edgeDist(x, y, S.board.outline) >= (R.edgeClearance || 0.5) + r;
    // the whole track: every track of the net joined end to end is fenced piece by piece
    const f = BoardHs.fence(t.pts, { w: t.w, s: rule.clearance, viaPad: vr.viaPad, f: c && c.fenceF ? c.fenceF : 0, eeff: geo.eeff, clear });
    if (!f.vias.length) { msg(`No room for a via fence along this track (${f.skipped} places blocked)`); return; }
    f.vias.forEach(v => S.board.vias.push({ x: v.x, y: v.y, drill: vr.viaDrill, pad: vr.viaPad, net: netName(gn) }));
    commit(`Via fence: ${f.vias.length} ${netName(gn)} vias every ${f.pitch.toFixed(2)} mm, ${f.off.toFixed(2)} mm either side of ${netName(n)}${f.skipped ? ` (${f.skipped} left out for clearance)` : ""}`);
  }
  // a serpentine on the clicked segment (else the longest that has room) adds what the net lacks;
  // its runs keep the net's clearance from everything else
  function addMeander(ti, k) {
    const t = S.board.tracks[ti], n = netOfTrack(ti), lt = lengthTarget(n);
    if (t.locked) return lockedNote();
    if (!lt) { msg(`${netName(n)} is long enough`); return; }
    const extra = lt.target - (BoardHs.netLengths(S.conn).get(n) || 0), rule = ruleOf(n), s = +Math.max(3 * t.w, t.w + 2 * rule.clearance).toFixed(3);
    const len = j => Math.hypot(t.pts[j + 1][0] - t.pts[j][0], t.pts[j + 1][1] - t.pts[j][1]);
    const order = [k].concat(t.pts.slice(1).map((p, j) => j).filter(j => j !== k).sort((a, b) => len(b) - len(a)));
    let why = "";
    for (const j of order) for (const side of [1, -1]) {
      const m = BoardHs.meander(t.pts, j, extra, { s, amax: 4 * s, side, smin: +(t.w + rule.clearance).toFixed(3) });   // runs 3 widths apart, closer on a short segment
      if (m.fail) { why = why || m.fail; continue; }
      let bad = null;
      for (let q = j; q + 1 < m.pts.length - (t.pts.length - j - 2) && !bad; q++) bad = segBad([m.pts[q][0], m.pts[q][1], m.pts[q + 1][0], m.pts[q + 1][1]], n, t.w / 2, t.layer);
      if (bad) { why = why || `too close to ${bad.what}${bad.net ? " on " + bad.net : ""}`; continue; }
      t.pts = m.pts; commit(`Meander on ${netName(n)}: +${extra.toFixed(2)} mm (${m.n} turn${m.n === 1 ? "" : "s"} of ${m.A.toFixed(2)} mm), ${lt.why}`); return;
    }
    msg(`No room for a meander on this track (${why}). Try a longer straight segment`);
  }
  // the pair's other track, alongside this one at the pair's gap, from and to the partner's pads nearest its ends
  function routePartner(ti) {
    const t = S.board.tracks[ti], n = netOfTrack(ti), R = S.board.rules, pr = B.pairOf(netName(n), R), pn = netId(pr.partner);
    const pads = S.conn.items.filter(it => it.kind === "pad" && it.net === pn && it.layers.includes(t.layer)).map(it => it.pad);
    if (!pads.length) { msg(`${pr.partner} has no pad on ${B.layerName(t.layer).toLowerCase()} to start from`); return; }
    const nearest = p => pads.reduce((b, q) => (Math.hypot(q.x - p[0], q.y - p[1]) < Math.hypot(b.x - p[0], b.y - p[1]) ? q : b));
    const w = pr.width > 0 ? pr.width : t.w, d = (t.w + w) / 2 + (pr.gap > 0 ? pr.gap : ruleOf(n).clearance), a = t.pts[0], z = t.pts[t.pts.length - 1], pa = nearest(a), pb = nearest(z);
    if (pa === pb) { msg(`${pr.partner} needs a pad near each end of this track`); return; }
    // the partner runs beside the track at the pair's spacing, but its pads are its own: where they
    // sit off that line (a connector's pins further apart than the pair) the run starts and ends a
    // little in from the track's ends, and the partner fans in to it from its pads with a 45° bend
    const segsBad = pts => { for (let q = 0; q + 1 < pts.length; q++) { const b = segBad([pts[q][0], pts[q][1], pts[q + 1][0], pts[q + 1][1]], pn, w / 2, t.layer); if (b) return b; } return null; };
    const STEP = 0.25;
    let best = null, why = null;
    for (const side of [d, -d]) {
      const off = BoardHs.offsetPath(t.pts, side), L = BoardHs.pathLength(off), mid = L / 2;
      // the least trim at the start (then at the end) that lets the partner leave its pad cleanly
      let head = null, tail = null;
      for (let ts = 0; ts < mid - STEP && !head; ts += STEP) for (const alt of [false, true]) {
        const o = BoardHs.subPath(off, ts, mid), pts = tidy([[pa.x, pa.y]].concat(bend([pa.x, pa.y], o[0], alt), o.slice(1)));
        const b = segsBad(pts); if (!b) { head = pts; break; } if (!why) why = b;
      }
      if (!head) continue;
      for (let te = 0; te < mid - STEP && !tail; te += STEP) for (const alt of [true, false]) {
        const o = BoardHs.subPath(off, mid, L - te), pts = tidy(o.concat(bend(o[o.length - 1], [pb.x, pb.y], alt)));
        const b = segsBad(pts); if (!b) { tail = pts; break; } if (!why) why = b;
      }
      if (!tail) continue;
      const pts = tidy(head.concat(tail.slice(1))), coupled = BoardHs.pathLength(pts);
      // the side whose partner stays closest to the track's length (the shortest fan-in) wins
      if (!best || coupled < best.len) best = { pts, len: coupled };
    }
    if (!best) { const bad = why || {}; msg(`${pr.partner} cannot run alongside here: too close to ${bad.what || "copper"}${bad.net ? " on " + bad.net : ""}${bad.need !== undefined ? ` (${Math.max(0, bad.g).toFixed(2)} < ${bad.need} mm)` : ""}`); return; }
    const clean = best.pts;
    S.board.tracks.push({ layer: t.layer, w: +w.toFixed(3), pts: clean, net: pr.partner });
    commit(`${pr.partner} routed alongside ${netName(n)} (pair gap ${(d - (t.w + w) / 2).toFixed(2)} mm)`);
  }
  // the impedance calculator (Board ▾): the selected track's layer and width to start with
  function openImpedance() {
    const sel = S.sel && S.sel.kind === "track" ? S.board.tracks[S.sel.i] : null, ly = $("imp-layer");
    ly.innerHTML = B.copperOf(S.board).filter(l => !B.isPlane(S.board, l)).map(l => `<option value="${l}">${esc(B.layerName(l))}</option>`).join("");
    ly.value = sel ? sel.layer : S.layer; if (!ly.value) ly.selectedIndex = 0;
    if (sel) $("imp-w").value = sel.w;
    const pr = sel && B.pairOf(netName(netOfTrack(S.sel.i)), S.board.rules); if (pr && pr.gap) $("imp-gap").value = pr.gap;
    impNow(); $("imp-modal").hidden = false;
  }
  const impNum = id => parseFloat(String($(id).value).replace(",", "."));
  function impNow() {
    const l = $("imp-layer").value, w = impNum("imp-w"), g = impNum("imp-gap"), out = $("imp-out");
    if (!(w > 0)) { out.textContent = "A width above 0, please"; return; }
    const type = $("imp-line").value, sg = impNum("imp-s"); $("imp-srow").hidden = type === "microstrip";
    if (type !== "microstrip" && !(sg > 0)) { out.textContent = "A gap to ground above 0, please"; return; }
    const r = type === "microstrip" ? BoardHs.impedance(S.board, l, w, g > 0 ? g : 0) : BoardHs.line(S.board, l, w, { type, s: sg });
    const geo = r.type === "cpwg" || r.type === "cpw" ? `${r.type === "cpwg" ? "CPWG" : "CPW"}, ${sg} mm gaps, ${r.h.toFixed(3)} mm over the next layer` : r.kind === "microstrip" ? `microstrip, ${r.h.toFixed(3)} mm over the next layer` : `stripline, ${r.h1.toFixed(3)} mm and ${r.h2.toFixed(3)} mm to its neighbours${type !== "microstrip" ? " (a coplanar line only on an outer layer)" : ""}`;
    out.innerHTML = `<b>Z₀ ${r.z0.toFixed(1)} Ω</b>${r.zdiff ? ` · <b>Zdiff ${r.zdiff.toFixed(1)} Ω</b>` : ""} · delay ${r.delay.toFixed(2)} ps/mm (εeff ${r.eeff.toFixed(2)})<br><span class="mut">${geo}, εr ${r.er}, copper ${Math.round(r.t * 1000)} µm</span>`;
  }
  function impFit(kind) {
    const l = $("imp-layer").value;
    const type = $("imp-line").value, lo = { type, s: impNum("imp-s") };
    if (kind === "w") { const z = impNum("imp-z0"), w = z > 0 ? (type === "microstrip" ? BoardHs.widthFor(S.board, l, z) : BoardHs.lineWidth(S.board, l, z, lo)) : null; if (w) $("imp-w").value = w.toFixed(3); else msg(`${z} Ω is out of reach on ${B.layerName(l)} (width 0.05-10 mm)`); }
    else { const z = impNum("imp-zd"), w = impNum("imp-w"), g = z > 0 && w > 0 ? BoardHs.gapFor(S.board, l, w, z) : null; if (g) $("imp-gap").value = g.toFixed(3); else msg(`${z} Ω differential is out of reach at ${w} mm (gap 0.05-10 mm): change the width first`); }
    impNow();
  }
  // push and shove on or off (Route ▾, Shift+X); kept in this browser
  function setShove(on, quiet) {
    S.shoveOn = !!on; try { localStorage.setItem("tubecad_shove", on ? "1" : "0"); } catch (e) { /* no storage */ }
    const mi = $("mi-shove"); if (mi) { mi.querySelector("small").textContent = on ? "on: other nets' tracks step aside" : "off: tracks in the way stop the route"; mi.setAttribute("aria-checked", on ? "true" : "false"); }
    if (!quiet) msg(on ? "Push and shove on: while routing, other nets' tracks step aside when only they are in the way (Shift+X: off)" : "Push and shove off: tracks in the way stop the route (Shift+X: on)");
    if (S.route) { S.routeBad = routeCheck(); render(); }
  }
  // corners taken back past a push: the pushed tracks go back where they were (all: the route dropped)
  function unshove(r, all) {
    let back = false;
    while (r.shoved && r.shoved.length) {
      const l = r.shoved[r.shoved.length - 1];
      if (!all && (r.segs.length > l.segs || (r.segs.length === l.segs && r.pts.length > l.n))) break;
      l.old.forEach(([ti, pts]) => { if (S.board.tracks[ti]) S.board.tracks[ti].pts = pts; }); r.shoved.pop(); back = true;
    }
    if (back) analyse();
  }
  function finishRoute() {
    const r = S.route; if (!r) return;
    // stopped right after a via (V, then Esc): the via goes too, unless it already joins copper
    // or a pour on the new layer (a via down to the ground plane stays)
    const vi = r.pts.length === 1 && r.via === S.board.vias.length - 1 ? r.via : -1;
    const joins = vi >= 0 && S.conn && (() => { const k = S.conn.items.findIndex(it => it.kind === "via" && it.vi === vi), v = S.conn.items[k];
      return !v || S.conn.items.some(it => it !== v && it.layers.includes(r.layer) && B.segSeg(it.s, v.s) <= it.r + v.r + 1e-6) || (S.fills || []).some(f => f.layer === r.layer && f.links.some(l => l.includes(k))); })();
    if (vi >= 0 && !joins) S.board.vias.pop();
    if (r.pts.length > 1) r.segs.push({ layer: r.layer, w: r.w, pts: r.pts });
    S.route = null;
    if (!r.segs.length) { if (vi >= 0 || (r.shoved && r.shoved.length)) { if (joins || (r.shoved && r.shoved.length)) commit(); else analyse(); } render(); return; }
    r.segs.forEach(t => { const pts = tidy(t.pts); if (pts.length > 1) S.board.tracks.push({ layer: t.layer, w: +t.w.toFixed(3), pts, net: storedNet(r.net) }); });
    commit();
  }

  // ---------------------------------------------------------------------------
  // Tools: select, route, via, text, mounting hole, measure
  // ---------------------------------------------------------------------------
  const TOOL_HELP = { select: "Select: drag parts, vias, texts and holes; drag the board's top-right corner handle to resize it (the origin, bottom left, stays put)", route: "Route: click a pad to start a track",
    via: "Via: click to place a via", text: "Text: click where the text goes, then type it in the inspector", hole: "Mounting hole: click to place one", measure: "Smart measure (Shift+D): click a pad, via, hole, track or board edge for its size, then a second one for what relates them (pitch, edge to edge against the rule, angle); C: centre / edge / span, Enter keeps it (between two pads, holes, vias or corners as a dimension). For dimensions that stay and move things: Dimension (D)",
    pour: "Copper pour: click the corners on the active layer, double-click (or click the first corner) to close; Backspace: take back a corner",
    keepout: "Keep-out area: click the corners, double-click to close; no tracks, vias or pour may enter it (set in the inspector)",
    rulearea: "Rule area: click the corners, double-click to close; copper inside it keeps the area's own clearance and track width (a neck-down between fine-pitch pins, more room round a mains entry; set in the inspector)" };
  TOOL_HELP.hole = "Mounting hole: click to place one; it sticks to holes, pads, board corners, construction points and crossings and stays tied to them (Alt: the grid only). Type Δx Δy (and Ø) to place it that far from where the pointer sticks";
  function setTool(t) {
    if (sketch.active() && t !== "select") { msg("Finish or cancel the outline sketch first (the bar over the board)"); return; }
    if (cons.HELP[t]) TOOL_HELP[t] = cons.HELP[t];
    if (t === "dim") TOOL_HELP.dim = dimui.HELP;
    if (S.route && t !== "route") finishRoute();
    if (t !== "measure") S.measure = null;
    if (t !== S.tool || (t !== "pour" && t !== "keepout" && t !== "rulearea")) S.poly = null;
    S.tool = t; cons.toolChanged(t); dimui.toolChanged(t);
    document.querySelectorAll("[data-tool]").forEach(b => b.classList.toggle("active", b.dataset.tool === t));
    const more = $("btn-tool-more"), folded = more && more.parentElement.querySelector(`.menu-item[data-tool="${t}"]`);   // the narrow toolbar's More tools
    if (more) { more.classList.toggle("active", !!folded); if (folded) more.querySelector(".tm-ico").innerHTML = folded.querySelector("svg").outerHTML; }
    if (canvas) canvas.style.cursor = t === "select" ? "" : "crosshair";
    msg(TOOL_HELP[t]);
    render();
  }
  // the active layer; while a track is being placed it changes the track's layer too: before the
  // first corner the track simply starts on the other side, after it a via goes in (as V does)
  function setLayer(l) {
    const r = S.route;
    if (/\.Cu$/.test(l) && !B.routeLayers(S.board).includes(l)) { msg(B.copperOf(S.board).includes(l) ? `${l} is a ${B.innerOf(S.board, l).net} plane: no tracks on it (Board setup sets the layers)` : `The board has no ${l} (Board setup → layers)`); $("layer").value = S.layer; renderLayers(); return; }
    if (r && l !== r.layer && /\.Cu$/.test(l)) {
      if (r.pts.length > 1) { routeVia(l); return; }
      const p = hitPad(r.pts[0][0], r.pts[0][1]);
      if (p && p.smd && !p.layers.includes(l)) { msg(`${p.ref}-${p.num} is an SMD pad on ${r.layer === "F.Cu" ? "the top" : "the bottom"}: the track starts there`); $("layer").value = S.layer; renderLayers(); return; }
      r.layer = l; S.routeBad = routeCheck();
    }
    S.layer = l; $("layer").value = l; renderLayers(); render();
  }
  // Measure sticks to what is on the board: the centres of pads, vias and holes, track corners
  // and ends, the board's corners, edge middles and centre, area corners, texts and part
  // origins; failing those, onto a track's centre line, a hole's rim or the board edge; else
  // the grid. Shift (or Alt): the grid only. Returns { p: [x, y], what, shape: centre | corner | on | grid,
  // kind: point | pad | via | hole | track | edge, and the pad, via, hole, track (+ seg) or edge seg it is }:
  // smart measure (board-measure.js) reads what it stuck to.
  const SNAP_PX = 10;
  const connNet = (kind, key, i) => { const it = S.conn && S.conn.items.find(q => q.kind === kind && q[key] === i); return it ? it.net : null; };
  function snapPoint(x, y, gridOnly) {
    const grid = { p: [snap(x), snapY(y)], what: "grid", shape: "grid", kind: "point" };
    if (gridOnly) return grid;
    const tol = SNAP_PX / S.view.scale, o = S.board.outline, copper = S.show["F.Cu"] || S.show["B.Cu"];
    let best = null, bd = tol;
    // the first of equally near ones wins: a pad over the track end on its centre
    const at = (px, py, what, shape, ent) => { const d = Math.hypot(px - x, py - y); if (d < bd - 1e-9 || (!best && d <= bd)) { bd = d; best = { p: [+px.toFixed(4), +py.toFixed(4)], what, shape, kind: "point", ...(ent || {}) }; } };
    const edges = [[0, 0, o.w, 0], [o.w, 0, o.w, o.h], [o.w, o.h, 0, o.h], [0, o.h, 0, 0]];
    const padEnt = p => ({ kind: "pad", pad: p, net: p.net });
    const holeEnt = h => ({ kind: "hole", hole: h, net: h.plated ? connNet("hole", "hi", S.board.holes.indexOf(h)) : null });
    const holes = () => S.board.holes.concat((S.model && S.model.holes) || []);
    if (S.model && copper) S.model.pads.forEach(p => at(p.x, p.y, `pad ${p.ref}-${p.num}`, "centre", padEnt(p)));
    if (copper) S.board.vias.forEach((v, i) => at(v.x, v.y, "via", "centre", { kind: "via", via: v, net: connNet("via", "vi", i) }));
    if (S.show.Holes) holes().forEach(h => at(h.x, h.y, `${h.ref ? h.ref + " " : ""}hole Ø${h.d}`, "centre", holeEnt(h)));
    S.board.tracks.forEach((t, ti) => { if (S.show[t.layer]) t.pts.forEach((p, k) => at(p[0], p[1], k && k < t.pts.length - 1 ? "track corner" : "track end", "corner", { track: t })); });
    const shapeSegs = BoardOutline.isShape(o) ? BoardOutline.segs(o) : null;   // a shape of its own: its real corners, middles, arc centres
    if (S.show["Edge.Cuts"] && shapeSegs) {
      shapeSegs.forEach(g => { at(g.x1, g.y1, "board corner", "corner"); const m = BoardOutline.segMid(g); at(m[0], m[1], "middle of the board edge", "corner", { kind: "edge", seg: [g.x1, g.y1, g.x2, g.y2] }); if (g.t === "A") at(g.cx, g.cy, "arc centre", "centre"); });
      at(o.w / 2, o.h / 2, "board centre", "centre");
    } else if (S.show["Edge.Cuts"]) {
      [[0, 0], [o.w, 0], [0, o.h], [o.w, o.h]].forEach(p => at(p[0], p[1], "board corner", "corner"));
      [[o.w / 2, 0], [o.w / 2, o.h], [0, o.h / 2], [o.w, o.h / 2]].forEach((p, i) => at(p[0], p[1], "middle of the board edge", "corner", { kind: "edge", seg: edges[[0, 2, 3, 1][i]] }));
      at(o.w / 2, o.h / 2, "board centre", "centre");
    }
    if (S.show.zones) S.board.zones.forEach(z => { if (z.pts && S.show[z.layer]) z.pts.forEach(p => at(p[0], p[1], "pour corner", "corner")); });
    if (S.show.keepouts) S.board.keepouts.forEach(k => k.pts.forEach(p => at(p[0], p[1], "keep-out corner", "corner")));
    S.board.texts.forEach(t => { if (S.show[t.layer]) at(t.x, t.y, `text "${t.text}"`, "centre"); });
    if (S.model) S.model.parts.forEach(g => { if (g.place) at(g.place.x, g.place.y, `${g.ref} origin`, "centre"); });
    cons.snapInto(x, y, at, "point");   // construction points, crossings, centres, middles, ends, tangent points
    if (best) return best;
    const pad = S.model && copper && hitPad(x, y);
    if (pad) return { p: [pad.x, pad.y], what: `pad ${pad.ref}-${pad.num}`, shape: "centre", ...padEnt(pad) };
    // onto a line: the nearest point of a track's centre line, a hole's rim or the board edge
    const on = (ax, ay, bx, by, what, ent) => {
      const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; if (!L) return;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)); at(ax + t * dx, ay + t * dy, what, "on", { ...ent, seg: [ax, ay, bx, by] });
    };
    S.board.tracks.forEach((t, ti) => { if (S.show[t.layer]) for (let k = 0; k + 1 < t.pts.length; k++) on(t.pts[k][0], t.pts[k][1], t.pts[k + 1][0], t.pts[k + 1][1], "on a track", { kind: "track", track: t, net: netOfTrack(ti) }); });
    if (S.show.Holes) holes().forEach(h => { const d = Math.hypot(x - h.x, y - h.y); if (d > 1e-9) at(h.x + (x - h.x) / d * h.d / 2, h.y + (y - h.y) / d * h.d / 2, "hole rim", "on", holeEnt(h)); });
    if (S.show["Edge.Cuts"] && shapeSegs) shapeSegs.forEach(g => {
      if (g.t === "L") { on(g.x1, g.y1, g.x2, g.y2, "board edge", { kind: "edge" }); return; }
      const a = Math.atan2(y - g.cy, x - g.cx); if (BoardOutline.onArc(g, a)) at(g.cx + g.r * Math.cos(a), g.cy + g.r * Math.sin(a), "board edge", "on", { kind: "edge" });
    });
    else if (S.show["Edge.Cuts"]) edges.forEach(([a, b, c, d]) => on(a, b, c, d, "board edge", { kind: "edge" }));
    cons.snapInto(x, y, at, "on");   // onto a construction line or circle
    return best || grid;
  }
  // smart measure: the result for the clicks so far (and the pointer, before the second click)
  const measureEnv = () => ({ outline: S.board.outline, rules: S.board.rules, need: S.clr ? S.clr.need : null, toChassis: S.clr ? S.clr.toChassis : null, netName });
  function measureResult(hover) {
    const m = S.measure; if (!m) return null;
    const B2 = m.b ? m.sb : hover, env = measureEnv();
    if (!B2 || (!m.b && B2.kind === "point" && B2.what === "grid" && Math.hypot(B2.p[0] - m.a[0], B2.p[1] - m.a[1]) < 1e-9)) return BoardMeasure.single(m.sa, env);
    return BoardMeasure.pair(m.sa, B2, env, S.mMode);
  }
  // the measure card over the board (bottom left): the result's title, value and details, the
  // centre / edge / span switch, Pin, Copy, the units; the pinned measurements under it
  function measureCard(r) {
    const box = $("mcard"); if (!box) return;
    const show = S.tool === "measure" && (r || S.pins.length);
    const key = show ? JSON.stringify([r && [r.title, r.value, r.rows, r.mode, r.ok], S.pins.length, S.mUnits]) : "";
    if (key === S.mLast) return; S.mLast = key; box.hidden = !show; if (!show) return;
    const U = S.mUnits, oh = S.board.outline.h, F = BoardMeasure.fmt, MODE = { centre: "Centre", min: "Edge", max: "Outer" };
    const MT = { centre: "Centre to centre, or square to the line (C)", min: "Edge to edge: copper to copper, or a bare hole's wall (C)", max: "Outer span: from the far side of one to the far side of the other (C)" };
    let h = "";
    if (r) {
      h += `<div class="mc-ttl"><b>${esc(r.title)}</b><button class="mc-x" data-mc="close" title="Clear (Esc)">✕</button></div>`;
      if (r.vtype !== "none") h += `<div class="mc-val${r.ok === false ? " bad" : ""}">${esc(BoardMeasure.label(r, U))}</div>`;
      if (r.modes) h += `<div class="mc-modes">${r.modes.map(m => `<button class="btn${m === r.mode ? " on" : ""}" data-mc-mode="${m}" title="${MT[m]}">${MODE[m]}</button>`).join("")}</div>`;
      h += `<table>${r.rows.map(([l, t, v]) => `<tr><td>${esc(l)}</td><td class="${t === "check" ? (v.gap >= v.need - 1e-6 ? "ok" : "bad") : ""}">${esc(F(v, t, U, oh))}</td></tr>`).join("")}</table>`;
      h += `<div class="mc-act"><button class="btn" data-mc="pin" title="Keep it (Enter): between two pads, holes, vias, part origins or board corners it becomes a dimension you can drag and give a value; anything else stays as a pinned note">Keep</button><button class="btn" data-mc="copy" title="Copy the value and its details as text">Copy</button>`;
    } else h += `<div class="mc-act">`;
    h += `<select data-mc="units" title="Units of the measurements">${Object.keys(BoardMeasure.UNITS).map(u => `<option value="${u}"${u === U ? " selected" : ""}>${u}</option>`).join("")}</select></div>`;
    if (S.pins.length) h += `<div class="mc-pins"><div class="mc-ph">Pinned<button class="mc-x" data-mc="clear" title="Take every pinned measurement off">Clear all</button></div>${S.pins.map((p, i) => `<div class="mc-pin"><span>${esc(BoardMeasure.label(p.r, U))}</span> <small>${esc(p.r.title)}</small><button class="mc-x" data-mc-unpin="${i}" title="Take this one off (Del takes the last)">✕</button></div>`).join("")}</div>`;
    box.innerHTML = h;
  }
  function pinMeasure() {
    const r = S.measure && measureResult(S.snapHint); if (!r || (!r.lines.length && r.vtype === "none")) { msg("Measure something first, then Keep keeps it"); return; }
    // between two things a dimension can hold: it becomes a dimension (it stays, drags, takes a value)
    if (S.measure.b && (!r.mode || r.mode === "centre") && dimui.fromMeasure(S.measure.a, S.measure.b)) { S.measure = null; S.mLast = null; render(); return; }
    const at = r.lines.length ? r.at : S.measure.a;
    S.pins.push({ r: { ...r, at } }); S.measure = null; S.mLast = null; msg(`Pinned: ${r.title} ${BoardMeasure.label(r, S.mUnits)} (Del takes the last pin off)`); render();
  }
  function measureText(r) { const U = S.mUnits, oh = S.board.outline.h; return [r.title + (r.vtype === "none" ? "" : ": " + BoardMeasure.label(r, U)), ...r.rows.map(([l, t, v]) => `${l}: ${BoardMeasure.fmt(v, t, U, oh)}`)].join("\n"); }
  function measureCycle() {
    const r = S.measure && measureResult(S.snapHint); if (!r || !r.modes) return false;
    S.mMode = r.modes[(r.modes.indexOf(r.mode) + 1) % r.modes.length]; S.mLast = null; render(); return true;
  }
  // the measure tool's keys: C switches centre / edge / span, Enter pins, Del takes the last pin off
  function measureKey(e, L) {
    if (L === "c") { e.preventDefault(); if (!measureCycle()) msg("C switches centre / edge / span once two pads, vias, holes or a track are measured"); return true; }
    if (e.key === "Enter") { e.preventDefault(); pinMeasure(); return true; }
    if ((e.key === "Delete" || e.key === "Backspace") && S.pins.length) { e.preventDefault(); S.pins.pop(); S.mLast = null; render(); return true; }
    return false;
  }
  function measureCardInit() {
    const box = $("mcard"); if (!box) return;
    box.addEventListener("mousedown", e => e.stopPropagation());
    box.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.mcMode) { S.mMode = b.dataset.mcMode; S.mLast = null; render(); return; }
      if (b.dataset.mcUnpin !== undefined) { S.pins.splice(+b.dataset.mcUnpin, 1); S.mLast = null; render(); return; }
      const a = b.dataset.mc;
      if (a === "close") { S.measure = null; render(); }
      else if (a === "pin") pinMeasure();
      else if (a === "clear") { S.pins = []; S.mLast = null; render(); }
      else if (a === "copy") { const r = S.measure && measureResult(S.snapHint); if (r) { const t = measureText(r); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => msg("Copied the measurement"), () => msg(t.split("\n")[0])); } }
    });
    // the units changed in the CAD's Settings (another window, or the CAD around this tab)
    window.addEventListener("storage", e => { if (e.key === "tubecad_munits" && e.newValue && e.newValue !== S.mUnits) { S.mUnits = e.newValue; S.mLast = null; render(); } });
    box.addEventListener("change", e => { if (e.target.dataset.mc === "units") { S.mUnits = e.target.value; try { localStorage.setItem("tubecad_munits", S.mUnits); } catch (x) { /* private mode */ } S.mLast = null; render(); } });
  }
  function placeAt(x, y) {
    const sx = snap(x), sy = snapY(y), R = S.board.rules;
    if (S.tool === "via") {
      // a via dropped in a pour takes its net (a stitching via)
      if (S.board.keepouts.some(k => k.vias !== false && B.pip(sx, sy, k.pts))) { msg("Not here: a keep-out area forbids vias"); return; }
      const zi = S.board.zones.findIndex(z => B.pip(sx, sy, B.zonePoly(S.board, z)));
      S.board.vias.push({ x: sx, y: sy, drill: R.viaDrill, pad: R.viaPad, net: zi >= 0 ? S.board.zones[zi].net : undefined }); S.sel = { kind: "via", i: S.board.vias.length - 1 }; commit("Via placed"); }
    else if (S.tool === "hole") { S.board.holes.push({ x: sx, y: sy, d: 3.2 }); S.sel = { kind: "hole", i: S.board.holes.length - 1 }; commit("Mounting hole placed (Ø 3.2 mm, M3): change it in the inspector"); }
    else if (S.tool === "text") {
      S.board.texts.push({ x: sx, y: sy, text: "TEXT", size: 1.5, layer: S.layer === "B.Cu" ? "B.SilkS" : "F.SilkS", rot: 0 });
      S.sel = { kind: "text", i: S.board.texts.length - 1 }; setTool("select"); commit("Text placed: type it in the inspector");
      const inp = document.querySelector("#inspector input"); if (inp) { inp.focus(); inp.select(); }
    }
  }

  const defaultNet = () => { const names = S.model ? [...new Set(S.model.pads.filter(p => p.net !== null).map(p => p.netName))] : []; return names.includes("GND") ? "GND" : names.sort()[0] || "GND"; };
  function closePoly() {
    const pts = tidy((S.poly || []).concat([S.poly[0]])).slice(0, -1);
    S.poly = null;
    if (pts.length < 3) { msg("An area needs at least three corners"); render(); return; }
    if (S.tool === "rulearea") {
      const R = S.board.rules, n = B.ruleAreas(S.board).length + 1;
      S.board.keepouts.push({ name: `Rule area ${n}`, pts, layers: ["F.Cu", "B.Cu"], tracks: false, vias: false, pour: false, parts: false, rule: { clearance: +Math.min(0.2, R.clearance).toFixed(2), track: +Math.min(0.25, R.track).toFixed(2), minTrack: +Math.min(0.2, R.minTrack).toFixed(2) } });
      S.sel = { kind: "keepout", i: S.board.keepouts.length - 1 }; setTool("select");
      commit("Rule area: copper inside keeps its clearance and width (the inspector sets them)"); return;
    }
    if (S.tool === "keepout") {
      S.board.keepouts.push({ name: "", pts, layers: ["F.Cu", "B.Cu"], tracks: true, vias: true, pour: true, parts: false });
      S.sel = { kind: "keepout", i: S.board.keepouts.length - 1 }; setTool("select");
      commit("Keep-out area: no tracks, vias or pour on either layer (the inspector sets what it forbids)"); return;
    }
    S.board.zones.push({ net: defaultNet(), layer: S.layer, pts, thermal: true, gap: 0.5, spoke: 0.8 });
    S.sel = { kind: "zone", i: S.board.zones.length - 1 }; setTool("select");
    commit(`Copper pour on ${S.layer}, net ${defaultNet()}: change its net in the inspector`);
  }
  function groundPlane(layer) {
    S.board.zones.push({ net: defaultNet(), layer: layer || "B.Cu", pts: boardShape(), thermal: true, gap: 0.5, spoke: 0.8 });
    S.sel = { kind: "zone", i: S.board.zones.length - 1 };
    commit(`${defaultNet()} pour over the whole ${layer === "F.Cu" ? "top" : "bottom"} layer: drag its corners, or the + on an edge for a new corner`);
  }
  // drag a track segment sideways: its neighbours keep their direction (45° stays 45°), a
  // segment at a track's end gets a jog
  function inter(p1, p2, p3, p4) {
    const d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0]); if (Math.abs(d) < 1e-9) return null;
    const a = p1[0] * p2[1] - p1[1] * p2[0], b = p3[0] * p4[1] - p3[1] * p4[0];
    return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d];
  }
  function dragSeg(P, k, dx, dy) {
    const a = P[k], b = P[k + 1], ux = b[0] - a[0], uy = b[1] - a[1], L = Math.hypot(ux, uy); if (!L) return P;
    const nx = -uy / L, ny = ux / L, d = Math.round((dx * nx + dy * ny) / S.grid) * S.grid; if (!d) return P;
    const a2 = [a[0] + nx * d, a[1] + ny * d], b2 = [b[0] + nx * d, b[1] + ny * d], res = P.slice(0, k).map(p => p.slice());
    let q;
    if (k > 0 && (q = inter(P[k - 1], P[k], a2, b2))) res.push(q); else res.push(a.slice(), a2);
    if (k + 2 < P.length && (q = inter(P[k + 1], P[k + 2], a2, b2))) res.push(q); else res.push(b2, b.slice());
    return res.concat(P.slice(k + 2).map(p => p.slice()));
  }
  // U: the whole connected track (all segments of the copper it belongs to, on both layers)
  function selectConnected() {
    let ti = hitTrack(S.mouse[0], S.mouse[1]);
    if (ti < 0 && S.sel && S.sel.kind === "track") ti = S.sel.i;
    if (ti < 0 || !S.conn) { msg("Point at a track (or select one), then U"); return; }
    const it = S.conn.items.find(x => x.kind === "track" && x.ti === ti), list = [...new Set(S.conn.items.filter(x => x.kind === "track" && x.cluster === it.cluster).map(x => x.ti))];
    S.sel = simplify({ ...newMulti(), tracks: list }); msg(`${list.length} track${list.length > 1 ? "s" : ""} selected: Del removes them, the inspector sets their width`); renderPanels(); render();
  }
  const trackSelected = i => isSel("track", i);
  function ensureVisible(x, y) { const [sx, sy] = [x * S.view.scale + S.view.ox, y * S.view.scale + S.view.oy]; if (sx < 40 || sy < 40 || sx > canvas.clientWidth - 40 || sy > canvas.clientHeight - 40) centerOn(x, y); }

  // ---------------------------------------------------------------------------
  // Comfort: zoom, the card at the pointer, the route's width, the right-click menu
  // ---------------------------------------------------------------------------
  // the side panels hidden (\\): more room for the board
  function setBare(on) {
    S.bare = on; document.querySelector("main").classList.toggle("bare", on); $("btn-panels").classList.toggle("active", !on);
    window.dispatchEvent(new Event("resize")); msg(on ? "Side panels hidden (\\ or View ▾ brings them back)" : "Side panels shown");
  }
  function zoomAt(f, sx, sy) {
    if (sx === undefined) { sx = canvas.clientWidth / 2; sy = canvas.clientHeight / 2; }
    const s = Math.max(0.5, Math.min(80, S.view.scale * f)), k = s / S.view.scale;
    S.view.ox = sx - (sx - S.view.ox) * k; S.view.oy = sy - (sy - S.view.oy) * k; S.view.scale = s; render();
  }
  // the selection's extent, else the highlighted net's pads
  function zoomToSel() {
    const bx = []; const add = (x1, y1, x2, y2) => bx.push([x1, y1, x2, y2]);
    selItems().forEach(([k, id]) => {
      if (k === "part") { const g = S.model && S.model.parts.find(x => x.key === id); if (g && g.place) { const b = partBox(g); add(b.x1, b.y1, b.x2, b.y2); } }
      else { const o = objOf(k, id); if (!o) return; if (o.pts) o.pts.forEach(p => add(p[0], p[1], p[0], p[1])); else add(o.x - 2, o.y - 2, o.x + 2, o.y + 2); }
    });
    if (S.sel && AREAS[S.sel.kind]) { const a = S.board[AREAS[S.sel.kind]][S.sel.i]; if (a) areaPoly(S.sel.kind, a).forEach(p => add(p[0], p[1], p[0], p[1])); }
    if (!bx.length && S.netHL !== null && S.model) S.model.pads.filter(p => p.net === S.netHL).forEach(p => add(p.x - p.w, p.y - p.h, p.x + p.w, p.y + p.h));
    if (!bx.length) { fit(); return; }
    const x1 = Math.min(...bx.map(b => b[0])) - 4, y1 = Math.min(...bx.map(b => b[1])) - 4, x2 = Math.max(...bx.map(b => b[2])) + 4, y2 = Math.max(...bx.map(b => b[3])) + 4;
    const W = canvas.clientWidth, H = canvas.clientHeight, sc = Math.max(0.5, Math.min(40, W / (x2 - x1), H / (y2 - y1)));
    S.view.scale = sc; S.view.ox = W / 2 - (x1 + x2) / 2 * sc; S.view.oy = H / 2 - (y1 + y2) / 2 * sc; render();
  }
  // While routing: W steps through the useful widths (the class's, signal, power, the minimum, what the
  // current asks); the corners placed so far keep the old width
  function routeWidth() {
    const r = S.route, R = S.board.rules, need = Math.ceil(B.currentWidth((S.amps || {})[r.net], R, S.board.stackup) * 20) / 20;
    // in a rule area: its width and minimum too (a neck-down between fine-pitch pins)
    const last = r.pts[r.pts.length - 1], inA = B.ruleAreas(S.board).filter(k => B.koLayers(k).includes(r.layer) && B.pip(last[0], last[1], k.pts)), aMin = inA.filter(k => k.rule.minTrack > 0).map(k => +k.rule.minTrack), minT = aMin.length ? Math.min(...aMin) : R.minTrack;
    const opts = [...new Set([trackWidth(r.net), R.track, R.power, R.minTrack, need, ...inA.map(k => +k.rule.track || 0), ...aMin].filter(v => v >= minT - 1e-9).map(v => +(+v).toFixed(2)))].sort((a, b) => a - b);
    const w = opts[(opts.indexOf(+r.w.toFixed(2)) + 1) % opts.length];
    if (r.pts.length > 1) { r.segs.push({ layer: r.layer, w: r.w, pts: r.pts.slice() }); r.pts = [r.pts[r.pts.length - 1]]; }
    r.w = w; S.routeBad = routeCheck();
    msg(`Track width ${w} mm${w < need - 1e-9 ? ` (narrower than the ${need} mm its ${B.fmtA((S.amps || {})[r.net])} asks)` : ""} · W: next width (${opts.join(" / ")} mm)`); render(); hudNow();
  }
  // the card at the pointer: what is under it (after a short rest), or the route being drawn
  let hudTimer = 0, hudAt = null;
  const fmtV = v => (v === undefined || v === null ? "" : `${Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1)} V`);
  function hudText(x, y) {
    if (S.route) {
      const r = S.route, pts = r.pts.concat([[S.mouse[0], S.mouse[1]]]); let len = 0;
      r.segs.forEach(t => { for (let k = 1; k < t.pts.length; k++) len += Math.hypot(t.pts[k][0] - t.pts[k - 1][0], t.pts[k][1] - t.pts[k - 1][1]); });
      for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      const bad = S.routeBad;
      return `<b>${esc(netName(r.net))}</b> · ${r.w} mm · ${B.layerName(r.layer).toLowerCase()} · ${len.toFixed(1)} mm` + (bad ? `<br><span class="bad">too close to ${esc(bad.what)}: ${Math.max(0, bad.g).toFixed(2)} &lt; ${bad.need} mm</span>` : "") +
        `<br><span class="mut">W width · V via · / bend · ⌫ corner · Esc end</span>`;
    }
    if (S.tool !== "select" || S.drag || !S.model) return "";
    const volts = (S.netlist && S.netlist.volts) || {}, p = hitPad(x, y);
    const netLine = n => { const I = (S.amps || {})[n]; return `${esc(netName(n))} <span class="mut">${classOf(n)}${volts[n] !== undefined ? " · " + fmtV(volts[n]) : ""}${I ? " · " + B.fmtA(I) : ""}</span>`; };
    if (p) return `<b>${esc(p.ref)}-${esc(p.num)}</b>${p.name !== p.num ? " " + esc(p.name) : ""} · ${p.net === null ? "<span class='mut'>no net</span>" : netLine(p.net)}`;
    const vi = hitVia(x, y); if (vi >= 0) { const it = S.conn && S.conn.items.find(q => q.kind === "via" && q.vi === vi); return `<b>Via</b> · ${it && it.net !== null ? netLine(it.net) : "<span class='mut'>no net</span>"}`; }
    const h = hitSeg(x, y); if (h) { const t = S.board.tracks[h.i], n = netOfTrack(h.i); return `<b>Track</b> ${t.w} mm · ${B.layerName(t.layer).toLowerCase()} · ${n === null ? "<span class='mut'>no net</span>" : netLine(n)}`; }
    const g = hitPart(x, y);
    if (g) { const gr = S.gg && S.gg.byPart.get(g.key); return `<b>${esc(g.ref)}</b> ${esc(g.value || "")} <span class="mut">· ${esc(g.fp.name)}${g.place.side === "B" ? " · bottom" : ""}${g.place.locked ? " · locked" : ""}${gr ? " · ground: " + esc(gr.group) : ""}</span>`; }
    return "";
  }
  function placeHud(el) {
    const st = $("stage").getBoundingClientRect(), [mx, my] = hudAt || [0, 0], w = el.offsetWidth, h = el.offsetHeight;
    let left = mx - st.left + 16, top = my - st.top + 18;
    if (left + w > st.width - 6) left = mx - st.left - w - 12;
    if (top + h > st.height - 6) top = my - st.top - h - 12;
    el.style.left = Math.max(4, left) + "px"; el.style.top = Math.max(4, top) + "px";
  }
  function hudNow() { const el = $("hud"); if (!hudAt) { el.hidden = true; return; } const [x, y] = S.mouse, t = hudText(x, y); el.hidden = !t; if (t) { el.innerHTML = t; placeHud(el); } }
  function hudMove(e) {
    const el = $("hud"); clearTimeout(hudTimer);
    if (e.target !== canvas || !$("ctx").hidden) { hudAt = null; el.hidden = true; return; }
    hudAt = [e.clientX, e.clientY];
    if (S.route) { hudNow(); return; }
    el.hidden = true; hudTimer = setTimeout(hudNow, 380);
  }

  // the right-click menu: what can be done with the thing under the pointer
  function closeCtx() { $("ctx").hidden = true; }
  function openCtx(cx, cy, x, y) {
    const items = [], it = (label, key, fn, dis) => items.push({ label, key, fn, dis }), sep = () => items.push(null);
    let title = "";
    const p = hitPad(x, y), vi = hitVia(x, y), hi = hitHole(x, y), ti = hitText(x, y), seg = hitSeg(x, y), g = hitPart(x, y), ar = hitArea(x, y) || pourAt(x, y);
    if (vi >= 0 || hi >= 0 || ti >= 0) {
      const kind = vi >= 0 ? "via" : hi >= 0 ? "hole" : "text", i = vi >= 0 ? vi : hi >= 0 ? hi : ti, o = objOf(kind, i);
      S.sel = { kind, i }; title = { via: "Via", hole: "Mounting hole", text: `Text "${o.text}"` }[kind];
      if (kind === "text") it("Turn 90°", "Space", rotateSel);
      if (kind === "hole") { it("Construction circle round it", "⇧C", () => cons.circleRound(o)); if (o.at) it("Detach from the construction", "", () => { delete o.at; commit("Hole detached: fixed X and Y"); }); }
      it(o.locked ? "Unlock" : "Lock", "L", lockSel); sep(); it("Delete", "Del", deleteSel);
    } else if (seg) {
      const t = S.board.tracks[seg.i], n = netOfTrack(seg.i), R = S.board.rules; S.sel = { kind: "track", i: seg.i };
      title = `Track · ${netName(n)} · ${t.w} mm`;
      it("Select the whole track", "U", selectConnected);
      [[R.track, "signal"], [R.power, "power"], [R.minTrack, "minimum"]].filter(([w]) => w !== t.w).forEach(([w, nm]) => it(`Width ${w} mm (${nm})`, "", () => { if (t.locked) return lockedNote(); t.w = w; commit(`Track ${w} mm`); }));
      it(`Move to the ${t.layer === "F.Cu" ? "bottom" : "top"} layer`, "", () => { if (t.locked) return lockedNote(); t.layer = t.layer === "F.Cu" ? "B.Cu" : "F.Cu"; commit(`Track moved to ${t.layer}`); });
      if (n !== null && n !== "short") it(`Highlight ${netName(n)}`, "`", () => highlightNet(n));
      if (n !== null && n !== "short" && window.BoardHs) {
        const pr = B.pairOf(netName(n), R), lt = lengthTarget(n);
        if (pr) it(`Route ${pr.partner} alongside (pair)`, "", () => routePartner(seg.i));
        if (lt) it(`Add a meander (${lt.why})`, "", () => addMeander(seg.i, seg.k));
        it("Via fence along it", "", () => viaFence(seg.i));
        if (t.pts.length > 2) it("Mitre its corners (RF)", "", () => { if (t.locked) return lockedNote(); const p = BoardHs.mitre(t.pts, t.w), n0 = t.pts.length; t.pts = p; commit(`Corners mitred: ${(p.length - n0)} cut back by 0.57 × the width at 90°`); });
      }
      it(t.locked ? "Unlock" : "Lock", "L", lockSel); sep(); it("Delete", "Del", deleteSel);
    } else if (g) {
      selectPart(g); const bp = S.board.parts[g.key];
      title = `${g.ref} · ${g.value || g.fp.name}`;
      if (p) {
        it(`Route from ${p.ref}-${p.num}`, "X", () => { setTool("route"); startRoute(p.x, p.y); });
        if (p.net !== null) it(`Highlight ${netName(p.net)}`, "`", () => highlightNet(p.net));
        sep();
      }
      it("Turn 90°", "Space", rotateSel); it(`Move to the ${(bp.side || "F") === "F" ? "bottom" : "top"} side`, "M", flipSel); it(bp.locked ? "Unlock" : "Lock", "L", lockSel);
      if (B.canStand(bp.fp)) it(bp.mount === "V" ? "Lay it down (horizontal)" : "Stand it up (vertical)", "Shift+V", () => toggleMount([g.key]));
      it("Zoom to it", "Z", zoomToSel);
    } else if (ar) {
      S.sel = { kind: ar.kind, i: ar.i }; const a = S.board[AREAS[ar.kind]][ar.i];
      title = ar.kind === "zone" ? `Copper pour · ${a.net}` : "Keep-out area";
      if (a.pts) it("Add a corner here", "", () => { if (a.locked) return lockedNote(); let best = 0, bd = Infinity; a.pts.forEach((q, k) => { const r = a.pts[(k + 1) % a.pts.length], d = B.segDist(q[0], q[1], r[0], r[1], x, y); if (d < bd) { bd = d; best = k; } }); a.pts.splice(best + 1, 0, [snap(x), snapY(y)]); commit(`Corner added: ${a.pts.length} corners`); });
      if (ar.kind === "zone") {
        it("Round the parts", "", () => { if (a.locked) return lockedNote(); const P = pourAround(onBoardKeys()); if (P) { a.pts = P; commit(`Pour round the parts: ${P.length} corners`); } });
        it("Over the whole board", "", () => { if (a.locked) return lockedNote(); a.pts = boardShape(); commit("Pour over the whole board"); });
      }
      it(a.locked ? "Unlock" : "Lock", "L", () => { a.locked = !a.locked; commit(a.locked ? "Locked" : "Unlocked"); }); sep(); it("Delete", "Del", deleteSel);
    } else {
      title = `x ${x.toFixed(1)}  y ${showY(y).toFixed(1)} mm`;
      const here = tool => () => { S.tool = tool; placeAt(snap(x), snapY(y)); setTool("select"); };
      it("Via here", "⇧V", here("via")); it("Mounting hole here", "H", here("hole")); it("Text here", "T", here("text"));
      sep(); it("Fit the board", "F", fit); if (S.sel) it("Zoom to the selection", "Z", zoomToSel); if (S.sel) it("Clear the selection", "Esc", () => { S.sel = null; });
    }
    renderPanels(); render();
    const el = $("ctx");
    el.innerHTML = (title ? `<div class="ctx-title">${esc(title)}</div>` : "") + items.map((m, k) => (m ? `<button class="menu-item" data-k="${k}" ${m.dis ? "disabled" : ""}><span>${esc(m.label)}</span>${m.key ? `<kbd>${esc(m.key)}</kbd>` : ""}</button>` : `<div class="menu-sep"></div>`)).join("");
    el.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => { closeCtx(); items[+b.dataset.k].fn(); renderPanels(); render(); }));
    el.hidden = false; $("hud").hidden = true;
    const w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.min(cx, innerWidth - w - 6) + "px"; el.style.top = Math.min(cy, innerHeight - h - 6) + "px";
  }

  // ---------------------------------------------------------------------------
  // Mouse and keyboard
  // ---------------------------------------------------------------------------
  function evPos(e) { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function onDown(e) {
    canvas.focus();
    const [sx, sy] = evPos(e), [x, y] = toWorld(sx, sy);
    closeCtx();
    if (e.button === 1 || e.button === 2 || S.space) { if (S.space) S.spacePanned = true; S.drag = { kind: "pan", sx, sy, ox: S.view.ox, oy: S.view.oy, menu: e.button === 2 && !S.space && !S.route && !S.poly }; e.preventDefault(); return; }
    if (S.tool === "route") { if (S.route) routeClick(e); else startRoute(x, y); return; }
    if (S.tool === "pour" || S.tool === "keepout" || S.tool === "rulearea") {
      const pt = [snap(x), snapY(y)];
      if (!S.poly) S.poly = [pt];
      else if (S.poly.length >= 3 && Math.hypot(pt[0] - S.poly[0][0], pt[1] - S.poly[0][1]) <= 6 / S.view.scale + 1e-6) closePoly();
      else S.poly.push(pt);
      render(); return;
    }
    if (S.tool === "measure") { const sp = snapPoint(x, y, e.shiftKey || e.altKey); S.measure = !S.measure || S.measure.b ? { a: sp.p, sa: sp, b: null } : { ...S.measure, b: sp.p, sb: sp }; S.mLast = null; render(); return; }
    if (sketch.onDown(x, y, e)) return;   // the outline sketch: nothing else is edited while it is open
    if (cons.onDown(x, y, e)) return;   // construction tools and the hole tool
    if (dimui.onDown(x, y, e)) return;   // the Dimension tool
    if (S.tool !== "select") { placeAt(x, y); return; }
    if (onHandle(x, y)) { S.drag = { kind: "outline", w0: S.board.outline.w, h0: S.board.outline.h, mx: x, sy, moved: false }; return; }
    let zc;
    if ((zc = hitAreaMid(x, y)) >= 0 && hitAreaCorner(x, y) < 0) {
      const list = AREAS[S.sel.kind], a = S.board[list][S.sel.i];
      if (a.locked) { S.drag = { kind: "locked" }; return; }
      const p = a.pts[zc], q = a.pts[(zc + 1) % a.pts.length], np = [+((p[0] + q[0]) / 2).toFixed(4), +((p[1] + q[1]) / 2).toFixed(4)];
      a.pts.splice(zc + 1, 0, np);
      S.drag = { kind: "corner", list, i: S.sel.i, k: zc + 1, x0: np[0], y0: np[1], mx: x, my: y, moved: true, added: true }; render(); return;
    }
    if ((zc = hitAreaCorner(x, y)) >= 0) {
      const list = AREAS[S.sel.kind], a = S.board[list][S.sel.i];
      S.drag = a.locked ? { kind: "locked" } : { kind: "corner", list, i: S.sel.i, k: zc, x0: a.pts[zc][0], y0: a.pts[zc][1], mx: x, my: y, moved: false }; return;
    }
    // what is under the pointer: vias, holes, texts, then a track right under it, a part, a track near it
    if (dimui.select(x, y)) return;   // a dimension (its value or its line)
    if (cons.select(x, y, true, e.altKey)) return;   // a construction point (or, with Alt, any construction)
    let hit = null, i;
    if ((i = hitVia(x, y)) >= 0) hit = { kind: "via", id: i };
    else if ((i = hitHole(x, y)) >= 0) hit = { kind: "hole", id: i };
    else if ((i = hitText(x, y)) >= 0) hit = { kind: "text", id: i };
    else {
      const seg = hitPad(x, y) ? null : hitSeg(x, y, 1), g = seg ? null : hitPart(x, y);
      if (g) hit = { kind: "part", id: g.key };
      else { const sg = seg || hitSeg(x, y); if (sg) hit = { kind: "track", id: sg.i, k: sg.k }; }
    }
    if (hit) {
      // Shift or Ctrl: a click adds it to the selection or takes it out; a drag copies the selected
      // tracks, vias, holes and texts (with it) and moves the copy (see copyDrag)
      if (e.shiftKey || e.ctrlKey || e.metaKey) { S.drag = { kind: "modclick", hit, mx: x, my: y, sx, sy }; return; }
      if (S.sel && S.sel.kind === "multi" && isSel(hit.kind, hit.id)) { const items = selItems(); S.drag = { kind: "group", items, base: snapshot(items), mx: x, my: y, moved: false }; return; }
      if (hit.kind === "part") selectPart(S.model.parts.find(g => g.key === hit.id)); else S.sel = { kind: hit.kind, i: hit.id };
      const o = objOf(hit.kind, hit.id);
      if (o.locked) S.drag = { kind: "locked" };
      else if (hit.kind === "track") S.drag = { kind: "seg", i: hit.id, k: hit.k, pts0: o.pts.map(p => p.slice()), mx: x, my: y, moved: false };
      else if (hit.kind === "part") S.drag = { kind: "part", key: hit.id, x0: o.x, y0: o.y, mx: x, my: y, moved: false, ends: trackEnds([["part", hit.id]]) };
      else S.drag = { kind: hit.kind, i: hit.id, x0: o.x, y0: o.y, mx: x, my: y, moved: false };
      renderPanels(); render(); return;
    }
    if (cons.select(x, y, false)) return;   // a construction line or circle off everything else
    if (onEdge(x, y)) { const p = sheetPlace(); S.drag = { kind: "board", x0: p.x, y0: p.y, sx, sy, ox: S.view.ox, oy: S.view.oy, moved: false }; return; }
    // inside the selected pour or keep-out, on empty space: drag the whole area
    let ar = hitArea(x, y);
    if (!ar && S.sel && AREAS[S.sel.kind]) { const a = S.board[AREAS[S.sel.kind]][S.sel.i]; if (a && a.pts && areaShown(S.sel.kind, a) && B.pip(x, y, areaPoly(S.sel.kind, a))) ar = { kind: S.sel.kind, i: S.sel.i }; }
    if (ar) {
      S.sel = { kind: ar.kind, i: ar.i }; const a = S.board[AREAS[ar.kind]][ar.i];
      if (a.locked) S.drag = { kind: "locked" }; else if (a.pts) S.drag = { kind: "area", list: AREAS[ar.kind], i: ar.i, pts0: a.pts.map(p => p.slice()), mx: x, my: y, moved: false };
      renderPanels(); render(); return;
    }
    // empty space: a selection box (dragged left to right: what lies inside; right to left: what it touches)
    S.drag = { kind: "box", x0: x, y0: y, x1: x, y1: y, add: e.shiftKey, moved: false };
  }
  function onMove(e) {
    if (!canvas) return;
    const [sx, sy] = evPos(e), [x, y] = toWorld(sx, sy);
    S.mouse = [x, y];
    if (S.route) followPointer(x, y);
    const d = S.drag;
    if (d && d.kind === "pan") { S.view.ox = d.ox + sx - d.sx; S.view.oy = d.oy + sy - d.sy; render(); return; }
    if (sketch.onMove(x, y, e)) { render(); return; }
    if (d && d.kind === "part") {
      const bp = S.board.parts[d.key], nx = snap(d.x0 + x - d.mx), ny = snapY(d.y0 + y - d.my);
      if (nx !== bp.x || ny !== bp.y) { bp.x = nx; bp.y = ny; moveEnds(d.ends, nx - d.x0, ny - d.y0); d.moved = true; analyse(true); render(); }
    } else if (d && d.kind === "modclick") {
      if (Math.hypot(sx - d.sx, sy - d.sy) > 4) copyDrag(d, x, y);
    } else if (d && d.kind === "group") {
      onMoveGroup(x, y);
    } else if (d && d.kind === "seg") {
      const t = S.board.tracks[d.i], np = dragSeg(d.pts0, d.k, x - d.mx, y - d.my);
      if (JSON.stringify(np) !== JSON.stringify(t.pts)) { t.pts = np; d.moved = true; analyse(true); render(); }
    } else if (d && d.kind === "corner") {
      const p = S.board[d.list][d.i].pts[d.k], nx = snap(d.x0 + x - d.mx), ny = snapY(d.y0 + y - d.my);
      if (nx !== p[0] || ny !== p[1]) { p[0] = nx; p[1] = ny; d.moved = true; if (d.list === "zones") liveFill(); render(); }
    } else if (d && d.kind === "area") {
      const dx = snap(x - d.mx), dy = snap(y - d.my);
      if (dx !== d.dx || dy !== d.dy) { d.dx = dx; d.dy = dy; S.board[d.list][d.i].pts = d.pts0.map(p => [p[0] + dx, p[1] + dy]); d.moved = !!(dx || dy); if (d.list === "zones") liveFill(); render(); }
    } else if (d && d.kind === "box") {
      d.x1 = x; d.y1 = y; d.moved = Math.hypot(d.x1 - d.x0, d.y1 - d.y0) * S.view.scale > 4; render();
    } else if (d && d.kind === "locked") {
      if (!d.noted) { d.noted = true; lockedNote(); }
    } else if (d && d.kind === "cons") {
      cons.drag(d, x, y);
    } else if (d && d.kind === "dim") {
      dimui.drag(d, x, y);
    } else if (d && LISTS[d.kind]) {
      const o = S.board[LISTS[d.kind]][d.i]; o.x = snap(d.x0 + x - d.mx); o.y = snapY(d.y0 + y - d.my); d.moved = true; analyse(true); render();
    } else if (d && d.kind === "board") {
      // the sheet stays still on the screen and the board slides over it
      const dx = snap((sx - d.sx) / S.view.scale), dy = snap((sy - d.sy) / S.view.scale);
      const sh = dx || dy || d.moved ? pinSheet() : {}; sh.x = +(d.x0 - dx).toFixed(4); sh.y = +(d.y0 - dy).toFixed(4); S.view.ox = d.ox + dx * S.view.scale; S.view.oy = d.oy + dy * S.view.scale; d.moved = !!(dx || dy); render();
    } else if (d && d.kind === "outline") {
      const o = S.board.outline; o.w = Math.max(10, snap(d.w0 + x - d.mx)); setHeight(Math.max(10, snap(d.h0 + (d.sy - sy) / S.view.scale))); d.moved = true; analyse(true); render();
    }
    const p = hitPad(x, y);
    S.hover = p ? p.net : null;
    S.snapHint = S.tool === "measure" ? snapPoint(x, y, e.shiftKey || e.altKey) : null;
    cons.onMove(x, y, e); dimui.onMove(x, y);
    // the part under the pointer gets a faint outline and the move cursor
    const hp = S.tool === "select" && !d && e.target === canvas ? hitPart(x, y) : null, hk = hp ? hp.key : null;
    if (hk !== S.hoverPart) { S.hoverPart = hk; render(); }
    canvas.style.cursor = (S.tool === "select" || (S.tool === "dim" && !d)) && dimui.hit(x, y, S.tool === "dim") ? "move" : S.tool === "select" && onHandle(x, y) ? "nesw-resize" : S.tool === "select" && (onEdge(x, y) || (hp && !p)) ? "move" : S.tool === "select" ? "" : "crosshair";
    hudMove(e);
    const zone = sheetZone(x, y);
    $("st-pos").textContent = `x ${x.toFixed(2)}  y ${showY(y).toFixed(2)} mm` + (zone ? ` · ${zone}` : "") + (p ? ` · ${p.ref}-${p.num}${p.name !== p.num ? " (" + p.name + ")" : ""} · ${p.netName || "no net"} (${classOf(p.net)})` : "");
    if (S.route) S.routeBad = routeCheck();
    if (S.route || p || S.measure || S.tool !== "select") render();
  }
  function onUp(e) {
    const d = S.drag; S.drag = null;
    if (d && d.kind === "modclick") { toggleSel(d.hit.kind, d.hit.id); renderPanels(); render(); return; }
    if (d && d.kind === "group" && d.copy && !d.dx && !d.dy) { undoDrag(); msg("Copy dropped where it started: nothing copied"); return; }
    if (sketch.onUp()) return;
    if (d && d.kind === "dim" && d.edit && !d.moved) { dimui.editAt(d.id); return; }   // the Dimension tool: a click on a value opens its box
    if (d && d.kind === "pan" && d.menu && e && Math.hypot(S.view.ox - d.ox, S.view.oy - d.oy) < 3) { const [x, y] = toWorld(...evPos(e)); openCtx(e.clientX, e.clientY, x, y); return; }
    if (d && d.kind === "box") {
      if (d.moved) { boxSelect(d.x0, d.y0, d.x1, d.y1, d.x1 < d.x0, d.add); const n = selItems().length; msg(n ? `${n} selected: drag one to move them all, Space turns them, arrows nudge, L locks, the inspector aligns` : "Nothing in the box"); }
      else if (!d.add) { const z = pourAt(d.x0, d.y0); S.sel = z; if (z) msg(`Copper pour · ${S.board.zones[z.i].net} selected: Del deletes it, drag it to move it, its corners reshape it`); }
      renderPanels(); render(); return;
    }
    if (d && d.kind === "seg" && d.moved) S.board.tracks[d.i].pts = tidy(S.board.tracks[d.i].pts);
    if (d && d.kind === "corner" && d.moved) {
      // a corner dropped onto its neighbour (or onto the line through its neighbours) goes away
      const P = S.board[d.list][d.i].pts, n = P.length, a = P[(d.k + n - 1) % n], b = P[d.k], c = P[(d.k + 1) % n];
      const flat = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-6;
      if (n > 3 && (flat || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6 || Math.hypot(b[0] - c[0], b[1] - c[1]) < 1e-6)) { P.splice(d.k, 1); commit(d.added ? undefined : `Corner merged: ${P.length} left`); return; }
      commit(d.added ? `Corner added: ${P.length} corners (double-click a corner to remove it)` : undefined); return;
    }
    if (d && d.kind === "group" && d.copy) { commit(`Copied ${d.items.length} item${d.items.length > 1 ? "s" : ""}${d.parts ? `; ${d.parts} part${d.parts > 1 ? "s" : ""} not copied (parts come from the schematic: copy them there)` : ""}: the copy is selected (Ctrl+Z takes it back)`); return; }
    if (d && d.kind !== "pan" && d.moved) commit(d.kind === "outline" ? `Board ${S.board.outline.w} × ${S.board.outline.h} mm` : d.kind === "board" ? `Board moved on the sheet: origin ${onSheet().map(v => v.toFixed(2)).join(", ")} mm from the sheet's bottom-left corner (the sheet is locked)` : undefined);
  }
  function onWheel(e) {
    e.preventDefault();
    const [sx, sy] = evPos(e), k = Math.exp(-e.deltaY * 0.0015), s = Math.max(0.5, Math.min(80, S.view.scale * k)), f = s / S.view.scale;
    S.view.ox = sx - (sx - S.view.ox) * f; S.view.oy = sy - (sy - S.view.oy) * f; S.view.scale = s;
    render();
  }
  const openModal = () => [...document.querySelectorAll(".modal")].reverse().find(m => !m.hidden);
  function highlightNet(n) { S.netHL = n === null || n === undefined || n === S.netHL ? null : n; S.netFromCad = false;
    if (bc && typeof S.netHL === "number") bc.postMessage({ type: "BOARD_NET", cad: ownCad(), net: S.netHL });   // cross-probing: its wires are selected in the schematic
    msg(S.netHL === null ? "Net highlight off" : `Highlighting ${netName(S.netHL)} (again: off)`); renderNets(); render(); }
  function onKeyUp(e) {
    if (e.key !== " " || !S.space) return;
    e.preventDefault();
    const tap = !S.spacePanned; S.space = false;
    if (tap && !S.drag) rotateSel();
  }
  function onKey(e) {
    const tag = (e.target.tagName || "").toUpperCase();
    if (e.key === "F1") { e.preventDefault(); toggle("help-modal"); return; }
    if (e.key === "Escape") { const open = openModal(); if (open) { open.hidden = true; return; } if (!$("ctx").hidden) { closeCtx(); return; } }
    if ((e.ctrlKey || e.metaKey) && (e.code === "KeyF" || String(e.key).toLowerCase() === "f")) { e.preventDefault(); $("find").focus(); $("find").select(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.code === "KeyP" || String(e.key).toLowerCase() === "p")) { e.preventDefault(); if ($("print-modal").hidden) openPrint(); return; }
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (openModal()) return;   // a key pressed in a dialog never edits the board behind it
    if (!$("view3d").hidden) {
      if (e.key === "Escape" || e.code === "Digit3") { e.preventDefault(); close3D(); }
      else if (e.code === "KeyT" && !(e.ctrlKey || e.metaKey || e.altKey)) { e.preventDefault(); thermal(); }
      return;
    }
    if (sketch.onKey(e, /^Key[A-Z]$/.test(e.code || "") ? e.code.slice(3).toLowerCase() : String(e.key).toLowerCase())) return;   // the outline sketch takes the keyboard while it is open
    if (dimui.onKey(e)) return;   // the Dimension tool: its value, H V A, Enter, Esc
    if (cons.hudKey(e)) return;   // numbers typed with a construction tool or the hole tool go into its HUD (3 too)
    if (e.code === "Digit3" && !(e.ctrlKey || e.metaKey || e.altKey)) { e.preventDefault(); open3D(); return; }
    const ctrl = e.ctrlKey || e.metaKey, L = /^Key[A-Z]$/.test(e.code || "") ? e.code.slice(3).toLowerCase() : String(e.key).toLowerCase();
    // Space turns: at once the part or text being dragged; otherwise the selection on letting go of a
    // tap, since Space held down while dragging pans. Never a page scroll or a click on a focused button.
    if (e.key === " ") {
      if (e.target.closest && e.target.closest(".menu-list, #ctx")) return;
      e.preventDefault(); if (e.repeat) return;
      const d = S.drag;
      if (d && (d.kind === "part" || d.kind === "text")) { const o = objOf(d.kind, d.kind === "part" ? d.key : d.i); o.rot = ((o.rot || 0) + 1) & 3; d.moved = true; analyse(true); render(); return; }
      S.space = true; S.spacePanned = false; return;
    }
    if (e.code === "Backquote") { const p = hitPad(S.mouse[0], S.mouse[1]), ti = hitTrack(S.mouse[0], S.mouse[1]); highlightNet(p ? p.net : ti >= 0 ? netOfTrack(ti) : null); return; }
    if (S.poly && e.key === "Escape") { S.poly = null; render(); return; }
    if (S.poly && e.key === "Backspace") { e.preventDefault(); S.poly.pop(); if (!S.poly.length) S.poly = null; render(); return; }
    if (S.poly && e.key === "Enter") { closePoly(); return; }
    const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (ARROWS[e.key] && S.sel && !S.route) { e.preventDefault(); const k = S.grid * (e.shiftKey ? 10 : 1); nudge(ARROWS[e.key][0] * k, ARROWS[e.key][1] * k); return; }
    if (S.tool === "measure" && !ctrl && measureKey(e, L)) return;
    if (cons.onKey(e, L)) return;   // the HUD's numbers, Esc in a construction tool, C / O / Shift+C / Shift+P
    if (e.key === "Escape" && S.drag && S.drag.moved && !["pan", "box", "board", "outline", "locked"].includes(S.drag.kind)) { S.drag = null; undoDrag(); msg("Move cancelled"); return; }
    if (e.key === "Escape") { if (S.route) finishRoute(); else if (S.measure) { S.measure = null; render(); } else { S.sel = null; setTool("select"); renderPanels(); } return; }
    if (S.route && (e.code === "Slash" || e.key === "/")) { e.preventDefault(); S.route.flip = !S.route.flip; S.route.manual = true; msg(S.route.flip ? "Diagonal first, until the next corner (/: straight first)" : "Straight first, until the next corner (/: diagonal first)"); S.routeBad = routeCheck(); render(); return; }
    if (e.key === "Backspace" && S.route) { e.preventDefault(); if (S.route.pts.length > 1) S.route.pts.pop(); unshove(S.route); newCorner(S.route); render(); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && S.sel) { e.preventDefault(); deleteSel(); return; }
    // while routing, Ctrl+Z takes back the last corner (or drops the route), not a finished track
    if (ctrl && L === "z" && S.route && !e.shiftKey) { e.preventDefault(); if (S.route.pts.length > 1) { S.route.pts.pop(); unshove(S.route); } else if (S.route.segs.length) finishRoute(); else { unshove(S.route, true); S.route = null; msg("Route dropped"); } S.routeBad = routeCheck(); render(); return; }
    if (ctrl && L === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (ctrl && L === "y") { e.preventDefault(); redo(); return; }
    if (ctrl) return;
    if (L === "w" && S.route) routeWidth();
    else if (e.code === "Equal" || e.code === "NumpadAdd" || e.key === "+") zoomAt(1.25);
    else if (e.code === "Minus" || e.code === "NumpadSubtract" || e.key === "-") zoomAt(0.8);
    else if (L === "z") zoomToSel();
    else if (e.code === "Backslash" || e.key === "\\") setBare(!S.bare);
    else if (L === "x" && e.shiftKey) setShove(!S.shoveOn);
    else if (L === "x") setTool(S.tool === "route" ? "select" : "route");
    else if (L === "v" && e.shiftKey) { if (S.route || !toggleMount()) setTool("via"); }
    else if (L === "v") { if (S.route) routeVia(); else setLayer(S.layer === "F.Cu" ? "B.Cu" : "F.Cu"); }
    else if (L === "t") setTool("text");
    else if (L === "h") setTool("hole");
    else if (L === "d" && e.shiftKey) setTool("measure");
    else if (L === "d") setTool("dim");
    else if (L === "s") setTool("select");
    else if (L === "p") setTool("pour");
    else if (L === "u") selectConnected();
    else if (L === "k") setTool("keepout");
    else if (L === "l") lockSel();
    else if (L === "r") rotateSel();
    else if (L === "m") flipSel();
    else if (L === "f") (e.shiftKey ? fitSheet() : fit());
    else if (L === "g") setGridStyle({ lines: "dots", dots: "off", off: "lines" }[S.gridStyle]);
    else if (L === "a") setAxes(!S.axes);
    else if (e.key === "?") toggle("help-modal");
  }
  // ---------------------------------------------------------------------------
  // Selection of several things (box, Shift+click, U): { kind: "multi", parts: [keys], tracks, vias, texts, holes: [indices] }
  // ---------------------------------------------------------------------------
  const MLIST = { track: "tracks", via: "vias", text: "texts", hole: "holes" };
  const newMulti = () => ({ kind: "multi", parts: [], tracks: [], vias: [], texts: [], holes: [] });
  function asMulti(s) {
    const m = newMulti(); if (!s || AREAS[s.kind]) return m;
    if (s.kind === "multi") { Object.keys(m).forEach(k => { if (Array.isArray(s[k])) m[k] = s[k].slice(); }); return m; }
    if (s.kind === "part") m.parts.push(s.key); else if (MLIST[s.kind]) m[MLIST[s.kind]].push(s.i);
    return m;
  }
  function simplify(m) {
    const n = m.parts.length + m.tracks.length + m.vias.length + m.texts.length + m.holes.length;
    if (!n) return null; if (n > 1) return m;
    if (m.parts.length) return { kind: "part", key: m.parts[0] };
    for (const [k, l] of Object.entries(MLIST)) if (m[l].length) return { kind: k, i: m[l][0] };
    return null;
  }
  function toggleSel(kind, id) {
    const m = asMulti(S.sel), arr = kind === "part" ? m.parts : m[MLIST[kind]], at = arr.indexOf(id);
    if (at >= 0) arr.splice(at, 1); else arr.push(id);
    S.sel = simplify(m);
  }
  function isSel(kind, id) {
    const s = S.sel; if (!s) return false;
    if (s.kind === "multi") return (kind === "part" ? s.parts : s[MLIST[kind]] || []).includes(id);
    return kind === "part" ? s.kind === "part" && s.key === id : s.kind === kind && s.i === id;
  }
  const objOf = (kind, id) => (kind === "part" ? S.board.parts[id] : (S.board[MLIST[kind] || AREAS[kind]] || [])[id]);
  const isLocked = (kind, id) => !!(objOf(kind, id) || {}).locked;
  function selItems() {
    const s = S.sel; if (!s || s.kind === "cons" || s.kind === "dim") return [];
    if (s.kind === "multi") return [...s.parts.map(k => ["part", k]), ...Object.entries(MLIST).flatMap(([k, l]) => s[l].map(i => [k, i]))];
    return [[s.kind, s.kind === "part" ? s.key : s.i]];
  }
  function boxSelect(x1, y1, x2, y2, crossing, add) {
    const bx1 = Math.min(x1, x2), bx2 = Math.max(x1, x2), by1 = Math.min(y1, y2), by2 = Math.max(y1, y2), R = [[bx1, by1], [bx2, by1], [bx2, by2], [bx1, by2]];
    const inside = (x, y) => x >= bx1 && x <= bx2 && y >= by1 && y <= by2;
    const box = b => (crossing ? !(b.x2 < bx1 || b.x1 > bx2 || b.y2 < by1 || b.y1 > by2) : inside(b.x1, b.y1) && inside(b.x2, b.y2));
    const pt = (x, y, r) => box({ x1: x - r, y1: y - r, x2: x + r, y2: y + r });
    const m = add ? asMulti(S.sel) : newMulti(), put = (arr, v) => { if (!arr.includes(v)) arr.push(v); };
    if (S.model) S.model.parts.forEach(g => { if (g.place && box(partBox(g))) put(m.parts, g.key); });
    S.board.tracks.forEach((t, i) => { if (!S.show[t.layer]) return; if (crossing ? t.pts.some((p, k) => k && B.segInPoly([t.pts[k - 1][0], t.pts[k - 1][1], p[0], p[1]], R, 0)) : t.pts.every(p => inside(p[0], p[1]))) put(m.tracks, i); });
    S.board.vias.forEach((v, i) => { if (pt(v.x, v.y, (v.pad || S.board.rules.viaPad) / 2)) put(m.vias, i); });
    if (S.show.Holes) S.board.holes.forEach((h, i) => { if (pt(h.x, h.y, h.d / 2)) put(m.holes, i); });
    S.board.texts.forEach((t, i) => { if (S.show[t.layer] && box(textBox(t))) put(m.texts, i); });
    S.sel = simplify(m);
  }
  // positions of the selected things, to move them all from where they started (locked ones stay)
  // (with the ends of the tracks that run into the moving parts' pads: they follow the pads)
  const snapshot = items => Object.assign(items.map(([k, id]) => { const o = objOf(k, id); return o.pts ? o.pts.map(p => p.slice()) : [o.x, o.y]; }), { ends: trackEnds(items) });
  function moveItems(items, base, dx, dy) {
    items.forEach(([k, id], n) => {
      const o = objOf(k, id); if (!o || o.locked) return;
      if (o.pts) o.pts = base[n].map(p => [+(p[0] + dx).toFixed(4), +(p[1] + dy).toFixed(4)]);
      else if (o.x !== undefined) { o.x = +(base[n][0] + dx).toFixed(4); o.y = +(base[n][1] + dy).toFixed(4); }
    });
    moveEnds(base.ends, dx, dy);
  }
  // the track ends lying on the pads of the parts among items (tracks moving along are left out)
  function trackEnds(items) {
    if (!S.model) return [];
    const parts = new Set(items.filter(([k, id]) => k === "part" && !isLocked(k, id)).map(([, id]) => id)), moving = new Set(items.filter(([k]) => k === "track").map(([, i]) => i));
    if (!parts.size) return [];
    const pads = S.model.pads.filter(p => parts.has(p.part)), out = [];
    S.board.tracks.forEach((t, ti) => { if (moving.has(ti) || t.locked) return; [0, t.pts.length - 1].forEach(k => { const q = t.pts[k]; if (pads.some(p => Math.hypot(p.x - q[0], p.y - q[1]) < 0.01)) out.push({ ti, k, x: q[0], y: q[1] }); }); });
    return out;
  }
  function moveEnds(ends, dx, dy) { (ends || []).forEach(e => { const t = S.board.tracks[e.ti]; if (t) t.pts[e.k] = [+(e.x + dx).toFixed(4), +(e.y + dy).toFixed(4)]; }); }
  const lockedNote = () => msg("Locked: it stays put. Select it and press L to unlock");
  // Shift+drag (or Ctrl+drag) on the board: the selected tracks, vias, mounting holes and texts are
  // copied where they stand and the copy follows the pointer (parts come from the schematic, so
  // they are not copied here); the copy is selected, the originals stay
  function copyDrag(d, x, y) {
    if (!isSel(d.hit.kind, d.hit.id)) toggleSel(d.hit.kind, d.hit.id);
    const it = selItems(), parts = it.filter(([k]) => k === "part").length, src = it.filter(([k]) => MLIST[k]);
    if (!src.length) { S.drag = { kind: "locked", noted: true }; msg("Parts come from the schematic: copy them there (Shift+drag in the schematic), then Update from schematic"); return; }
    const m = newMulti();
    src.forEach(([k, i]) => { const l = MLIST[k], o = JSON.parse(JSON.stringify(S.board[l][i])); delete o.locked; S.board[l].push(o); m[l].push(S.board[l].length - 1); });
    S.sel = simplify(m);
    const items = selItems();
    S.drag = { kind: "group", items, base: snapshot(items), mx: d.mx, my: d.my, moved: true, copy: true, parts };
    onMoveGroup(x, y);
  }
  function onMoveGroup(x, y) {
    const d = S.drag, dx = snap(x - d.mx), dy = snap(y - d.my);
    if (dx !== d.dx || dy !== d.dy) { d.dx = dx; d.dy = dy; moveItems(d.items, d.base, dx, dy); d.moved = d.copy || !!(dx || dy); analyse(true); render(); }
  }
  // Esc while dragging: back to the last saved step (a copy being dragged goes away)
  function undoDrag() { if (S.hIndex >= 0) restore(); render(); }
  function nudge(dx, dy) {
    if (S.sel && S.sel.kind === "cons") { cons.nudge(dx, dy); return; }
    if (S.sel && S.sel.kind === "dim") return;
    const it = selItems(); if (!it.length) return;
    if (it.every(([k, id]) => isLocked(k, id))) { lockedNote(); return; }
    moveItems(it, snapshot(it), dx, dy); commit();
  }
  function lockSel() {
    const it = selItems(); if (!it.length) { msg("Select something, then L locks it in place"); return; }
    const lock = !it.every(([k, id]) => isLocked(k, id));
    it.forEach(([k, id]) => { const o = objOf(k, id); if (!o) return; if (lock) o.locked = true; else delete o.locked; });
    commit(lock ? `Locked ${it.length} item${it.length > 1 ? "s" : ""}: they cannot be moved by mistake (L again unlocks)` : `Unlocked ${it.length} item${it.length > 1 ? "s" : ""}`);
  }
  function rotateSel() {
    const it = selItems(); if (!it.length) return;
    if (it.some(([k, id]) => isLocked(k, id))) { lockedNote(); return; }
    if (it.length === 1 && (it[0][0] === "part" || it[0][0] === "text")) { const o = objOf(it[0][0], it[0][1]); o.rot = ((o.rot || 0) + 1) & 3; commit(); return; }
    // a group turns 90° (counter-clockwise on screen) about its middle, snapped to the grid
    const pts = [];
    it.forEach(([k, id]) => { const o = objOf(k, id); if (o.pts) pts.push(...o.pts); else if (o.x !== undefined) pts.push([o.x, o.y]); });
    if (!pts.length) return;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), cx = snap((Math.min(...xs) + Math.max(...xs)) / 2), cy = snapY((Math.min(...ys) + Math.max(...ys)) / 2);
    const T = ([x, y]) => [+(cx + (y - cy)).toFixed(4), +(cy - (x - cx)).toFixed(4)];
    it.forEach(([k, id]) => {
      const o = objOf(k, id);
      if (o.pts) { o.pts = o.pts.map(T); return; }
      [o.x, o.y] = T([o.x, o.y]);
      // a mirrored (bottom-side) footprint or text turns the other way in its own frame
      if (k === "part") o.rot = ((o.rot || 0) + (o.side === "B" ? 3 : 1)) & 3;
      if (k === "text") o.rot = ((o.rot || 0) + (o.layer.startsWith("B") ? 3 : 1)) & 3;
    });
    commit(`Turned ${it.length} items 90°`);
  }
  // Copy this layout to the other copies: the selected parts of one copy of a block (or one
  // instance of a hierarchical sheet) set where the same parts of every other copy go, at the
  // same distances from each other, with the tracks and vias of the copy's own nets. Each other
  // copy keeps the place of its part that matches the first selected one; shared nets (ground,
  // supplies) are left as they are. Locked parts and tracks stay put.
  function replicateLayout() {
    if (!S.model) return;
    const keys = S.sel && S.sel.kind === "part" ? [S.sel.key] : S.sel && S.sel.kind === "multi" ? S.sel.parts.slice() : [];
    const blockOf = g => { const b = g && g.members.map(m => m.block).filter(Boolean); return b && b.length === g.members.length && new Set(b.map(x => x.i)).size === 1 ? b[0] : null; };
    const src = keys.map(k => S.model.parts.find(g => g.key === k)).filter(g => blockOf(g));
    const ids = new Set(src.map(g => blockOf(g).i));
    if (!src.length || ids.size !== 1) { msg("Select parts of one copy of a block (or one instance of a hierarchical sheet), placed and routed as you want them, then copy the layout to the others"); return; }
    const { i: si, d } = blockOf(src[0]);
    const sig = g => g.members.map(m => m.block.m).sort().join("+");
    const others = [...new Set(S.model.parts.map(g => blockOf(g)).filter(b => b && b.d === d && b.i !== si).map(b => b.i))];
    if (!others.length) { msg("This block has no other copy on the board"); return; }
    // nets: a pad's net in the source copy and the same pad's net in a copy
    const padNet = (key, num) => { const p = S.model.pads.find(q => q.part === key && q.num === num); return p ? p.net : null; };
    let placed = 0, tracks = 0, vias = 0;
    const viaNet = vi => { const it = S.conn && S.conn.items.find(x => x.kind === "via" && x.vi === vi); return it ? it.net : null; };
    const srcT = S.board.tracks.map((t, ti) => [{ ...t, pts: t.pts.map(p => p.slice()) }, netOfTrack(ti)]), srcV = S.board.vias.map((v, vi) => [{ ...v }, viaNet(vi)]);
    others.forEach(oi => {
      const twin = g => S.model.parts.find(h => { const b = blockOf(h); return b && b.i === oi && sig(h) === sig(g); });
      const pairs = src.map(g => [g, twin(g)]).filter(([, h]) => h);
      if (!pairs.length) return;
      const [a0, b0] = pairs[0], A = S.board.parts[a0.key], Bp = S.board.parts[b0.key];
      // a copy still waiting off the board goes beside the source copy instead, one width along
      const off = h => S.drc.some(e => e.kind === "unplaced" && e.msg.startsWith(h.ref + " "));
      let dx = Bp.x - A.x, dy = Bp.y - A.y;
      if (pairs.every(([, h]) => off(h))) { const xs = src.map(g => S.board.parts[g.key].x); dx = (Math.max(...xs) - Math.min(...xs) + 12) * (others.indexOf(oi) + 1); dy = 0; }
      const map = new Map(), shared = new Set();
      pairs.forEach(([g, h]) => {
        const bp = S.board.parts[g.key], hp = S.board.parts[h.key];
        if (!hp.locked) { hp.x = +(bp.x + dx).toFixed(4); hp.y = +(bp.y + dy).toFixed(4); hp.rot = bp.rot || 0; hp.side = bp.side; if (bp.mount) hp.mount = bp.mount; else delete hp.mount; placed++; }
        S.model.pads.filter(p => p.part === g.key).forEach(p => { const n = padNet(h.key, p.num); if (p.net === null || n === null || p.net === undefined || n === undefined) return; if (p.net === n) shared.add(p.net); else if (!map.has(p.net)) map.set(p.net, n); });
      });
      shared.forEach(n => map.delete(n));
      if (!map.size) return;
      const dst = new Set(map.values()), name = n => storedNet(n);
      // with the parts in their new places: the copy's own copper goes, and so does copper left
      // over there that now joins nothing or shorts nets (an older layout of that copy); then the
      // source's tracks and vias come over moved by the same step
      analyse();
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      S.model.pads.filter(p => pairs.some(([, h]) => h.key === p.part)).forEach(p => { box[0] = Math.min(box[0], p.x - 3); box[1] = Math.min(box[1], p.y - 3); box[2] = Math.max(box[2], p.x + 3); box[3] = Math.max(box[3], p.y + 3); });
      const inBox = pts => pts.some(([x, y]) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]);
      const goes = (n, pts) => dst.has(n) || ((n === null || n === "short") && inBox(pts));
      const nowT = S.board.tracks.map((t, ti) => [t, netOfTrack(ti)]), nowV = S.board.vias.map((v, vi) => [v, viaNet(vi)]);
      S.board.tracks = nowT.filter(([t, n]) => t.locked || !goes(n, t.pts)).map(([t]) => t);
      S.board.vias = nowV.filter(([v, n]) => v.locked || !goes(n, [[v.x, v.y]])).map(([v]) => v);
      srcT.forEach(([t, n]) => { if (map.has(n)) { S.board.tracks.push({ ...t, locked: undefined, pts: t.pts.map(([x, y]) => [+(x + dx).toFixed(4), +(y + dy).toFixed(4)]), net: name(map.get(n)) }); tracks++; } });
      srcV.forEach(([v, n]) => { if (map.has(n)) { S.board.vias.push({ ...v, locked: undefined, x: +(v.x + dx).toFixed(4), y: +(v.y + dy).toFixed(4), net: name(map.get(n)) }); vias++; } });
    });
    commit(`Layout of ${src.length} part${src.length > 1 ? "s" : ""} copied to ${others.length} other cop${others.length > 1 ? "ies" : "y"}: ${placed} part${placed === 1 ? "" : "s"} placed${tracks ? `, ${tracks} track${tracks > 1 ? "s" : ""}` : ""}${vias ? `, ${vias} via${vias > 1 ? "s" : ""}` : ""} (Ctrl+Z takes it back)`);
  }
  // Mounting of axial resistors: lying down (horizontal) or standing up (vertical, Shift+V). The pads
  // move to the pitch the body and leads need; the ends of the tracks on them follow, so nothing is
  // unrouted. keys: the parts (default: the selection or the part being dragged); to: "H" | "V" | undefined (swap)
  const standKeys = keys => (keys || []).filter(k => S.board.parts[k] && B.canStand(S.board.parts[k].fp));
  function toggleMount(keys, to) {
    if (!S.model) return false;
    const d = S.drag, sel = keys || (d && d.kind === "part" ? [d.key] : S.sel && S.sel.kind === "part" ? [S.sel.key] : S.sel && S.sel.kind === "multi" ? S.sel.parts : []);
    const ks = standKeys(sel);
    if (!ks.length) return false;   // nothing that can stand up: Shift+V is the via tool
    const free = ks.filter(k => !S.board.parts[k].locked); if (!free.length) { lockedNote(); return true; }
    const want = to || (free.every(k => S.board.parts[k].mount === "V") ? "H" : "V");
    let moved = 0;
    free.forEach(k => {
      const bp = S.board.parts[k], g = S.model.parts.find(x => x.key === k); if (!g) return;
      const before = S.model.pads.filter(p => p.part === k);
      if (want === "V") bp.mount = "V"; else delete bp.mount;
      const f = B.partFootprint(g, bp);
      before.forEach(p => {
        const q = f.pads.find(x => x.num === p.num); if (!q) return;
        // a track end anywhere on the pad's copper (an autorouted one need not end at its centre) moves with it
        const [nx, ny] = B.place([q.x, q.y], bp), on = e => (p.shape === "rect" ? Math.abs(e[0] - p.x) <= p.w / 2 && Math.abs(e[1] - p.y) <= p.h / 2 : Math.hypot(e[0] - p.x, e[1] - p.y) <= Math.min(p.w, p.h) / 2);
        S.board.tracks.forEach(t => { if (t.locked) return; [...new Set([0, t.pts.length - 1])].forEach(i => { const e = t.pts[i]; if (on(e)) { t.pts[i] = [+(e[0] + nx - p.x).toFixed(4), +(e[1] + ny - p.y).toFixed(4)]; moved++; } }); });
      });
    });
    const one = free.length === 1 ? S.board.parts[free[0]].ref : `${free.length} resistors`, v = free.length === 1 && want === "V" ? B.partFootprint(S.model.parts.find(x => x.key === free[0]), S.board.parts[free[0]]).vert : null;
    if (d && d.kind === "part") {
      // the drag moves the track ends from where they started: from the new pads now
      const bp = S.board.parts[d.key], dx = bp.x - d.x0, dy = bp.y - d.y0;
      (d.ends || []).forEach(e => { const t = S.board.tracks[e.ti]; if (t) { e.x = t.pts[e.k][0] - dx; e.y = t.pts[e.k][1] - dy; } });
      d.moved = true; analyse(true); render(); msg(`${one}: ${want === "V" ? "standing" : "lying down"}`); return true; }
    commit(`${one}: ${want === "V" ? `standing up (vertical)${v ? `, ${v.P} mm lead spacing, ${v.Z} mm tall` : ""}` : "lying down (horizontal)"}${moved ? `; ${moved} track end${moved > 1 ? "s" : ""} followed the pads` : ""}`);
    return true;
  }
  function flipSel() {
    if (!S.sel) return;
    if (S.sel.kind === "multi") { msg("M moves one part at a time to the other side"); return; }
    if (S.sel.kind === "part") { const p = S.board.parts[S.sel.key]; if (p.locked) { lockedNote(); return; } p.side = p.side === "B" ? "F" : "B"; commit(`${p.ref} is now on the ${p.side === "B" ? "bottom" : "top"} side`); }
    else if (S.sel.kind === "text") { const t = S.board.texts[S.sel.i]; t.layer = { "F.SilkS": "B.SilkS", "B.SilkS": "F.SilkS", "F.Cu": "B.Cu", "B.Cu": "F.Cu" }[t.layer]; commit(); }
  }
  function deleteSel() {
    if (S.sel && S.sel.kind === "cons") { cons.deleteSel(); return; }
    if (S.sel && S.sel.kind === "dim") { dimui.deleteSel(); return; }
    const it = selItems(); if (!it.length) return;
    const parts = it.filter(([k]) => k === "part").length, locked = it.filter(([k, id]) => k !== "part" && isLocked(k, id)).length, del = it.filter(([k, id]) => k !== "part" && !isLocked(k, id));
    if (!del.length) { msg(parts ? "Parts come from the schematic: delete them there (then Update from schematic)" : "Locked: press L to unlock it first"); return; }
    const by = {}; del.forEach(([k, i]) => { const l = MLIST[k] || AREAS[k]; (by[l] = by[l] || []).push(i); });
    const gone = [...(by.tracks || []).map(i => S.board.tracks[i]), ...(by.vias || []).map(i => S.board.vias[i])];
    Object.entries(by).forEach(([l, idx]) => idx.sort((a, b) => b - a).forEach(i => S.board[l].splice(i, 1)));
    S.sel = null;
    const left = gone.length ? dropResidue(gone) : 0;
    commit(`Deleted ${del.length}${left ? ` and ${left} piece${left === 1 ? "" : "s"} of its route left hanging` : ""}${locked ? `; ${locked} locked kept` : ""}${parts ? "; parts stay (they come from the schematic)" : ""}`);
  }
  // after tracks or vias are deleted: the copper of the same route that now hangs loose where it met them
  // (a track end or a via the checks call unconnected, on a deleted piece) goes too, until the route ends
  // at pads, a pour or copper still in use. Locked copper stays. gone: the deleted tracks and vias; returns how many more went
  // gone null: every loose end on the board counts (before an auto-route)
  function dropResidue(gone) {
    const b = S.board, R = b.rules, n0 = b.tracks.length + b.vias.length;
    const segs = o => o.pts ? o.pts.slice(1).map((p, k) => [o.pts[k][0], o.pts[k][1], p[0], p[1], o.w / 2]) : [[o.x, o.y, o.x, o.y, (o.pad || R.viaPad) / 2]];
    let cut = gone ? gone.flatMap(segs) : null;
    const near = (x, y, r) => !cut || cut.some(c => B.segDist(c[0], c[1], c[2], c[3], x, y) <= c[4] + r + 1e-6);
    for (let pass = 0; pass < 50 && (!cut || cut.length); pass++) {
      analyse();
      const loose = S.drc.filter(d => d.kind === "dangling").map(d => [d.x, d.y]), at = (x, y) => loose.some(([lx, ly]) => Math.abs(lx - x) < 1e-6 && Math.abs(ly - y) < 1e-6);
      const tr = b.tracks.filter(t => !t.locked && [t.pts[0], t.pts[t.pts.length - 1]].some(([x, y]) => at(x, y) && near(x, y, t.w / 2)));
      const vi = b.vias.filter(v => !v.locked && at(v.x, v.y) && near(v.x, v.y, (v.pad || R.viaPad) / 2));
      if (!tr.length && !vi.length) break;
      b.tracks = b.tracks.filter(t => !tr.includes(t)); b.vias = b.vias.filter(v => !vi.includes(v));
      if (cut) cut = [...tr, ...vi].flatMap(segs);
    }
    return n0 - b.tracks.length - b.vias.length;
  }
  // align and distribute the selected parts by their outlines (locked parts count, but stay)
  function alignParts(how) {
    const s = S.sel; if (!s || s.kind !== "multi" || !S.model) return;
    const gs = s.parts.map(k => S.model.parts.find(g => g.key === k)).filter(g => g && g.place); if (gs.length < 2) return;
    const bs = gs.map(partBox), X1 = Math.min(...bs.map(b => b.x1)), X2 = Math.max(...bs.map(b => b.x2)), Y1 = Math.min(...bs.map(b => b.y1)), Y2 = Math.max(...bs.map(b => b.y2));
    const move = (i, dx, dy) => { const bp = S.board.parts[gs[i].key]; if (bp.locked) return; bp.x = +(bp.x + dx).toFixed(4); bp.y = +(bp.y + dy).toFixed(4); };
    const cxs = bs.map(b => (b.x1 + b.x2) / 2), cys = bs.map(b => (b.y1 + b.y2) / 2);
    if (how === "left") bs.forEach((b, i) => move(i, X1 - b.x1, 0));
    else if (how === "right") bs.forEach((b, i) => move(i, X2 - b.x2, 0));
    else if (how === "hcenter") bs.forEach((b, i) => move(i, (X1 + X2) / 2 - cxs[i], 0));
    else if (how === "top") bs.forEach((b, i) => move(i, 0, Y1 - b.y1));
    else if (how === "bottom") bs.forEach((b, i) => move(i, 0, Y2 - b.y2));
    else if (how === "vcenter") bs.forEach((b, i) => move(i, 0, (Y1 + Y2) / 2 - cys[i]));
    else if (how === "hdist" || how === "vdist") {
      const c = how === "hdist" ? cxs : cys, order = c.map((v, i) => i).sort((a, b) => c[a] - c[b]), a = c[order[0]], z = c[order[order.length - 1]], step = (z - a) / (order.length - 1);
      order.forEach((i, n) => { const t = a + n * step - c[i]; move(i, how === "hdist" ? t : 0, how === "vdist" ? t : 0); });
    }
    commit({ left: "Aligned left", right: "Aligned right", hcenter: "Centred on one vertical line", top: "Aligned to the top", bottom: "Aligned to the bottom", vcenter: "Centred on one horizontal line", hdist: "Spread evenly across", vdist: "Spread evenly down" }[how] + ` (${gs.length} parts)`);
  }
  function fit() {
    if (!canvas) return;
    const W = canvas.clientWidth, H = canvas.clientHeight, o = S.board.outline;
    let x1 = 0, y1 = 0, x2 = o.w, y2 = o.h;
    if (S.model) S.model.parts.forEach(g => { if (!g.place) return; const b = partBox(g); x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); });
    const m = 30, s = Math.max(0.5, Math.min(40, Math.min((W - 2 * m) / (x2 - x1 || 1), (H - 2 * m) / (y2 - y1 || 1))));
    S.view = { scale: s, ox: W / 2 - (x1 + x2) / 2 * s, oy: H / 2 - (y1 + y2) / 2 * s };
    render();
  }
  // Shift+F: the whole drawing sheet
  function fitSheet() {
    const sh = sheetPlace(); if (!sh) { fit(); return; }
    const W = canvas.clientWidth, H = canvas.clientHeight, m = 20, s = Math.max(0.5, Math.min(40, Math.min((W - 2 * m) / sh.w, (H - 2 * m) / sh.h)));
    S.view = { scale: s, ox: W / 2 - (sh.x + sh.w / 2) * s, oy: H / 2 - (sh.y + sh.h / 2) * s };
    render();
  }
  function setGridStyle(v) { S.gridStyle = v; gridUi(); keepView(); msg({ lines: "Grid: lines (G: dots)", dots: "Grid: dots (G: off)", off: "Grid off (G: lines)" }[v]); render(); }
  const gridUi = () => document.querySelectorAll("[data-gs]").forEach(b => b.classList.toggle("active", b.dataset.gs === S.gridStyle));
  function setAxes(on) { S.axes = on; $("btn-axes").classList.toggle("active", on); keepView(); msg(on ? "X / Y axes shown (A: hide)" : "Axes hidden (A: show)"); render(); }

  // ---------------------------------------------------------------------------
  // Drawing sheet: the board on an ISO 5457 sheet with the reference grid and the ISO 7200
  // title block, as the Circuit CAD draws its frames (CadLib.DRAW.frame, 4 units per mm).
  // The sheet is laid round the board, the board centred above the title block, and follows it
  // when it grows. Size "auto": the smallest sheet of the chosen orientation the board fits on.
  // Locked, the sheet keeps its size and its place (x, y: its top-left corner on the board).
  // ---------------------------------------------------------------------------
  const SHEET_ORDER = ["A4", "A3", "A2", "A1", "A0"];
  function sheetPlace() {
    const sh = S.board.sheet || {}, o = S.board.outline, L = window.CadLib;
    if (!L || sh.size === "none") return null;
    const orient = sh.orient === "portrait" ? "portrait" : "landscape", MM = L.MM;
    const geom = size => L.sheetGeom({ params: { size, orient } });
    // room for the board: inside the reference-grid band, above the title block (or beside it)
    const room = (g, tb) => ({ x1: g.fx1 / MM + 5, x2: g.fx2 / MM - 5, y1: g.fy1 / MM + 5, y2: (tb ? g.tb.y1 / MM : g.fy2 / MM - 5) });
    const fits = (g, tb) => { const r = room(g, tb); return o.w + 10 <= r.x2 - r.x1 && o.h + 10 <= r.y2 - r.y1; };
    const size = L.SHEETS[sh.size] ? sh.size : SHEET_ORDER.find(k => fits(geom(k), true)) || SHEET_ORDER.find(k => fits(geom(k), false)) || "A0";
    const g = geom(size), r = room(g, fits(g, true)), locked = !!sh.locked && Number.isFinite(sh.x) && Number.isFinite(sh.y);
    const x = locked ? -sh.x : Math.round((r.x1 + r.x2) / 2 - o.w / 2), y = locked ? -sh.y : Math.round((r.y1 + r.y2) / 2 - o.h / 2);
    const f = (S.netlist && S.netlist.frame) || {};
    const params = { ...L.LIB.frame.defaults, ...f, title: f.title || (S.netlist && S.netlist.title) || "", docno: f.docno || (S.netlist && S.netlist.docno) || "",
      size, orient, doctype: "PCB layout", sheet: "1/1" };
    return { size, orient, g, x: -x, y: -y, w: g.W / MM, h: g.H / MM, params, MM, locked };
  }
  // a new format (or orientation) for the sheet; a locked sheet is laid round the board afresh
  // and stays locked there
  function setSheet(patch, text) {
    const sh = { ...S.board.sheet, ...patch };
    S.board.sheet = { size: sh.size, orient: sh.orient };
    const p = sh.locked && sheetPlace();
    if (p) S.board.sheet = { ...S.board.sheet, size: p.size, locked: true, x: p.x, y: p.y };
    commit(text || (sh.size === "none" ? "No drawing sheet" : `Drawing sheet ${sheetName()}`));
  }
  function sheetName() { const p = sheetPlace(); return p ? `${p.size} ${p.orient}` : "none"; }
  // Lock: the sheet stays where it is (and keeps its size) whatever happens to the board
  function lockSheet(on) {
    const sh = S.board.sheet || {};
    if (on && sh.size === "none") { msg("There is no sheet to lock: choose a format first"); sheetUi(); return; }
    if (on) { const p = sheetPlace(); S.board.sheet = { ...sh, size: p.size, locked: true, x: p.x, y: p.y }; commit(`Drawing sheet ${p.size} locked in place (unlock: it follows the board again)`); }
    else { S.board.sheet = { size: sh.size, orient: sh.orient }; commit("Drawing sheet unlocked: it follows the board"); }
  }
  // the sheet locked where it is now (moving the board on it needs a sheet that stays put)
  function pinSheet() {
    const sh = S.board.sheet || {}, p = sheetPlace();
    if (!sh.locked) S.board.sheet = { ...sh, size: p.size, locked: true, x: p.x, y: p.y };
    return S.board.sheet;
  }
  // the origin (the board's bottom-left corner) from the sheet's bottom-left corner, mm
  function onSheet() { const p = sheetPlace(); return p ? [-p.x, +(p.y + p.h - S.board.outline.h).toFixed(4)] : null; }
  function moveOnSheet(X, Y) {
    const p = sheetPlace(); if (!p) return;
    const sh = pinSheet(), x = -X, y = +(S.board.outline.h + Y - p.h).toFixed(4), dx = sh.x - x, dy = sh.y - y;
    sh.x = x; sh.y = y; S.view.ox += dx * S.view.scale; S.view.oy += dy * S.view.scale;
    commit(`Board on the sheet at ${X}, ${Y} mm (the sheet is locked)`);
  }
  function centreOnSheet() {
    const sh = S.board.sheet || {}, before = sheetPlace(); if (!before) return;
    S.board.sheet = { size: before.size, orient: before.orient }; const p = sheetPlace();
    S.board.sheet = { ...S.board.sheet, locked: !!sh.locked, ...(sh.locked ? { x: p.x, y: p.y } : {}) };
    S.view.ox += (before.x - p.x) * S.view.scale; S.view.oy += (before.y - p.y) * S.view.scale;
    commit("Board centred on the sheet, above the title block");
  }
  function sheetUi() {
    const sh = S.board.sheet || {}, el = $("sheet-pick");
    if (!el) return;
    el.value = sh.size === "none" ? "none" : `${sh.size || "auto"} ${sh.orient === "portrait" ? "portrait" : "landscape"}`;
    $("btn-sheet-lock").classList.toggle("active", !!sh.locked); $("btn-sheet-lock").disabled = sh.size === "none";
    $("btn-sheet-lock").textContent = "Lock sheet";
  }
  // the reference-grid zone of a board point, e.g. "B3" (as the Circuit CAD shows it)
  function sheetZone(x, y) {
    const sh = sheetPlace(); if (!sh) return "";
    const g = sh.g, lx = (x - sh.x) * sh.MM, ly = (y - sh.y) * sh.MM;
    if (lx < g.fx1 || lx > g.fx2 || ly < g.fy1 || ly > g.fy2) return "";
    const col = Math.min(g.cols, Math.floor((lx - g.fx1) / ((g.fx2 - g.fx1) / g.cols)) + 1), row = Math.min(g.rows, Math.floor((ly - g.fy1) / ((g.fy2 - g.fy1) / g.rows)) + 1);
    return "ABCDEFGHJKLMNPRSTUVWXYZ"[row - 1] + col;
  }
  function centerOn(x, y) { const W = canvas.clientWidth, H = canvas.clientHeight; S.view.ox = W / 2 - x * S.view.scale; S.view.oy = H / 2 - y * S.view.scale; render(); }
  const toggle = id => { $(id).hidden = !$(id).hidden; };

  // ---------------------------------------------------------------------------
  // Drawing (millimetres, scaled by the view)
  // ---------------------------------------------------------------------------
  const NOTE = ["damaged", "unplaced", "check", "class", "silk", "dangling", "stopper", "coupling", "heat", "thermal", "support"];
  const errors = () => S.drc.filter(d => !NOTE.includes(d.kind)).length;
  // the drawing of the board: render() asks for a frame (board-draw.js)
  const { attachCanvas, render } = BoardDraw({ $, B, COLORS, NOTE, S, classOf, errors, isSel, measureCard, measureResult, netOfTrack, partBox, routeTail, sheetPlace, snap, snapPoint, snapY, trackSelected, consDraw: (c, px, mark) => { thermal2dDraw(c); cons.draw(c, px, mark); dimui.draw(c, px); sketch.draw(c, px); } });
  // construction geometry: the Construct menu's tools, the HUD, tied holes (board-cons.js)
  const cons = BoardCons({ $, B, S, commit, msg, snap, esc, kv, analyse, snapPoint, setTool, render: () => render(), renderPanels: () => renderPanels(), canvas: () => canvas, toScreen: (x, y) => [x * S.view.scale + S.view.ox, y * S.view.scale + S.view.oy] });
  // driving dimensions: the Dimension tool, Align, enforcing them after each change (board-dimui.js)
  const sketch = BoardSketch({ $, S, msg, snapPoint, setTool, applyOutline, render: () => render(), renderPanels: () => renderPanels(), canvas: () => canvas, toScreen: (x, y) => [x * S.view.scale + S.view.ox, y * S.view.scale + S.view.oy] });
  const panelUi = BoardPanelUI({ $, S, save, msg, esc, download: (data, name, type) => download(data, name, type), fabMeta: () => fabMeta(), fabReady: what => fabReady(what) });
  const dimui = BoardDimUI({ $, S, commit, msg, esc, cons, moveOutline: (o, dx, dy) => moveOutline(o, dx, dy), selItems: () => selItems(), render: () => render(), renderPanels: () => renderPanels(), canvas: () => canvas, toScreen: (x, y) => [x * S.view.scale + S.view.ox, y * S.view.scale + S.view.oy] });

  // ---------------------------------------------------------------------------
  // Design rules window: rules, checks, net classes; edited on a copy, Apply commits
  // ---------------------------------------------------------------------------
  let draft = null;
  const CHECK_NAMES = { clearance: "Clearance", short: "Shorts", edge: "Board edge", unplaced: "Parts not placed", annular: "Annular rings", viapad: "Vias in SMD pads", drill: "Minimum drill", width: "Minimum track width", class: "Track width of the net class",
    current: "Track width for the current", courtyard: "Parts overlapping", height: "Part height under the lid", keepout: "Keep-out areas", silk: "Silkscreen over pads", dangling: "Unconnected track ends", holeedge: "Hole to the board edge", pinout: "Pinouts to check",
    star: "Ground returns meet only at the star point", stopper: "Grid stoppers at the socket", coupling: "Grid tracks near anodes, heaters", heat: "Electrolytics near hot parts", thermal: "Thermal map: hot board, parts over their rating, capacitor life", support: "Mounting hole near each socket", length: "Lengths: pair skew and length groups", impedance: "Impedance of RF classes (±10 %)" };
  // the side panels: parts list, inspector, rule check, layers (board-panels.js)
  const { renderLayers, renderNets, renderPanels } = BoardPanels({ $, B, cons, dimui, toggleMount, CHECK_NAMES, LAYER_INFO, NOTE, S, alignParts, boardShape, centerOn, centreOnSheet, classOf, commit, defaultNet, deleteSel, errors, esc, fit, groundPlane, highlightNet, isLocked, isSel, kv, lockSel, lockedNote, moveOnSheet, netName, netOfTrack, onBoardKeys, onSheet, openRules, openSetup, partPreview, pourAround, render, selItems, selectPart, setLayer, showY, trackWidth });
  function openRules() {
    draft = B.normaliseRules(JSON.parse(JSON.stringify(S.board.rules)));
    document.querySelectorAll("#rules-modal [data-r]").forEach(el => { el.value = draft[el.dataset.r]; el.classList.remove("invalid"); });
    $("rules-tent").checked = draft.tentVias !== false;
    $("rules-ipc").value = draft.ipc || "B2"; $("rules-heaters").checked = draft.heaters !== false; $("rules-shields").checked = draft.shields !== false; $("rules-h126").value = draft.heater126 ? "1" : "0"; $("rules-socket").checked = draft.socketBody !== false;
    $("rules-ground").value = draft.ground === "star" ? "star" : "free"; $("rules-tear").checked = draft.teardrops !== false;
    $("rules-checks").innerHTML = Object.keys(CHECK_NAMES).map(k => `<label><input type="checkbox" data-c="${k}" ${draft.checks[k] !== false ? "checked" : ""}> ${CHECK_NAMES[k]}</label>`).join("");
    rulesNets();
    $("rules-modal").hidden = false;
  }
  function readRules() {
    let ok = true;
    document.querySelectorAll("#rules-modal [data-r]").forEach(el => { const v = parseFloat(String(el.value).replace(",", ".")), good = el.dataset.min !== undefined ? v >= +el.dataset.min : v > 0; if (!good) { el.classList.add("invalid"); ok = false; } else { el.classList.remove("invalid"); draft[el.dataset.r] = v; } });
    draft.tentVias = $("rules-tent").checked;
    draft.ipc = $("rules-ipc").value; draft.heaters = $("rules-heaters").checked; draft.shields = $("rules-shields").checked; draft.heater126 = $("rules-h126").value === "1"; draft.socketBody = $("rules-socket").checked;
    draft.ground = $("rules-ground").value; draft.teardrops = $("rules-tear").checked;
    document.querySelectorAll("#rules-checks [data-c]").forEach(el => { draft.checks[el.dataset.c] = el.checked; });
    return ok;
  }
  // the nets with their class and own rule; then the classes and the matrix, which show the nets' counts
  function rulesNets() {
    const tb = $("rules-nets");
    readRules();
    if (!S.model) { tb.innerHTML = `<tr><td colspan="7">The nets arrive from the Circuit CAD.</td></tr>`; rulesClasses(); return; }
    const hv = B.hvNets(S.netlist.volts, draft.hvVolts), rows = B.netTable({ ...S.board, rules: draft }, S.model, hv, S.netlist.volts), cr = B.clearanceRules({ ...S.board, rules: draft }, S.model, hv, S.netlist);
    const names = B.classNames(draft), cc = c => (B.CLASSES.includes(c) ? `cls-${c}` : "cls-user"), base = n => B.classRule(B.netClassOf(n, S.model.names, hv, draft), draft);
    tb.innerHTML = rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.pads}</td><td>${r.volts === null ? "—" : r.volts.toFixed(Math.abs(r.volts) >= 100 ? 0 : 1) + " V"}</td>
      <td><select data-net="${esc(r.name)}"><option value="">Auto (${esc(B.netClassOf(r.net, S.model.names, hv, { ...draft, netClass: {} }))})</option>${names.map(c => `<option value="${esc(c)}" ${r.manual && r.cls === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></td>
      <td class="${cc(r.cls)}"><input class="cell" data-own="track" data-net="${esc(r.name)}" value="${r.own && r.own.track ? r.own.track : ""}" placeholder="${base(r.net).track}"></td>
      <td class="${cc(r.cls)}"><input class="cell" data-own="clearance" data-net="${esc(r.name)}" value="${r.own && r.own.clearance ? r.own.clearance : ""}" placeholder="${base(r.net).clearance}"></td>
      <td class="${cc(r.cls)}">${+Math.max(r.clearance, cr.toChassis(r.net).c).toFixed(2)}</td></tr>`).join("");
    tb.querySelectorAll("select").forEach(sel => sel.addEventListener("change", () => { if (sel.value) draft.netClass[sel.dataset.net] = sel.value; else delete draft.netClass[sel.dataset.net]; rulesNets(); }));
    tb.querySelectorAll("input[data-own]").forEach(el => el.addEventListener("change", () => {
      const nm = el.dataset.net, k = el.dataset.own, t = String(el.value).trim(), v = parseFloat(t.replace(",", "."));
      if (t && !(v > 0)) { el.classList.add("invalid"); return; }
      const o = { ...(draft.netRule[nm] || {}) }; if (t) o[k] = v; else delete o[k];
      if (Object.keys(o).length) draft.netRule[nm] = o; else delete draft.netRule[nm];
      rulesNets();
    }));
    rulesClasses(rows);
  }
  // an RF class's width for its Z0 on the top layer (the clearance as a coplanar line's gap)
  function rfWidth(c) {
    if (!(c.z0 > 0)) return;
    const w = BoardHs.lineWidth(S.board, B.copperOf(S.board)[0], c.z0, { type: c.line || "microstrip", s: c.clearance > 0 ? c.clearance : draft.clearance });
    if (w) c.track = +w.toFixed(3); else msg(`${c.z0} Ω is out of reach as a ${c.line || "microstrip"} on the top layer (width 0.05-10 mm): change the gap (clearance) or the stack-up`);
  }
  // your own classes (the built-in three shown for reference) and the class-to-class matrix
  function rulesClasses(rows) {
    const count = c => (rows || []).filter(r => r.cls === c).length, tb = $("rules-classes");
    const builtin = B.CLASSES.map(c => { const r = B.classRule(c, draft); return `<tr><td class="cls-${c}">${c}</td><td>${r.track}</td><td>${r.clearance}</td><td>${r.viaDrill}</td><td>${r.viaPad}</td><td></td><td></td><td>${rows ? count(c) : "—"}</td><td></td></tr>`; });
    const lineSel = (c, i) => `<select class="cell" data-ci="${i}" data-k="line" title="The RF line: a microstrip over the next layer, or a coplanar waveguide with ground under it (CPWG) or without (CPW): the class's clearance is then its gap to the ground pour beside it">${BoardHs.LINES.map(l => `<option value="${l}"${(c.line || "microstrip") === l ? " selected" : ""}>${{ microstrip: "Microstrip", cpwg: "CPWG", cpw: "CPW" }[l]}</option>`).join("")}</select>`;
    const own = draft.classes.map((c, i) => `<tr><td><input class="cell name" data-ci="${i}" data-k="name" value="${esc(c.name)}" title="The class's name (also in the KiCad export)"></td>${["track", "clearance", "viaDrill", "viaPad"].map(k => `<td><input class="cell" data-ci="${i}" data-k="${k}" value="${c[k] > 0 ? c[k] : ""}" placeholder="${k === "viaDrill" ? draft.viaDrill : k === "viaPad" ? draft.viaPad : ""}"${k === "track" && c.z0 > 0 ? ' title="Set from the class\'s Z0 on the top layer (the stack-up in Board setup)"' : ""}></td>`).join("")}`
      + `<td><input class="cell" data-ci="${i}" data-k="z0" value="${c.z0 > 0 ? c.z0 : ""}" placeholder="—" title="An RF class: the target impedance (Ω). The width is set for it on the top layer, and the check flags its tracks more than 10 % off"></td><td>${c.z0 > 0 ? lineSel(c, i) + ` <input class="cell" data-ci="${i}" data-k="fenceF" value="${c.fenceF > 0 ? +(c.fenceF / 1e9).toFixed(4) : ""}" placeholder="GHz" style="width:52px" title="The via fence's frequency in GHz: its vias go every λ/20 there (at most 2.5 mm); empty: every 2.5 mm">` : ""}</td>`
      + `<td>${rows ? count(c.name) : "—"}</td><td><button class="btn" data-del="${i}" title="Remove the class (its nets go back to Auto)">×</button></td></tr>`);
    tb.innerHTML = builtin.concat(own).join("");
    tb.querySelectorAll("[data-ci]").forEach(el => el.addEventListener("change", () => {
      const c = draft.classes[+el.dataset.ci], k = el.dataset.k, t = String(el.value).trim();
      if (k === "line") { c.line = t; rfWidth(c); rulesNets(); return; }
      if (k === "name") {
        if (!t || B.classNames(draft).some(n => n === t && n !== c.name)) { el.classList.add("invalid"); return; }
        renameClass(c.name, t); c.name = t;
      } else {
        const v = parseFloat(t.replace(",", "."));
        if (t ? !(v > 0) : k === "track" || k === "clearance") { el.classList.add("invalid"); return; }
        if (t) c[k] = k === "fenceF" ? v * 1e9 : v; else delete c[k];
        if (k === "z0" || (k === "clearance" && c.z0 > 0)) rfWidth(c);
      }
      rulesNets();
    }));
    tb.querySelectorAll("button[data-del]").forEach(b => b.addEventListener("click", () => { const c = draft.classes[+b.dataset.del]; renameClass(c.name, null); draft.classes.splice(+b.dataset.del, 1); rulesNets(); }));
    rulesMatrix(); rulesPairs(); rulesLengths();
  }
  // the nets' names, for the pair and length-group pickers
  const netNames = () => (S.model ? [...new Set(S.model.pads.filter(p => p.net !== null).map(p => p.netName))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : []);
  function rulesPairs() {
    const tb = $("rules-pairs"), nets = netNames(), num = v => (v > 0 ? v : "");
    const opt = (sel, taken) => `<option value=""></option>` + nets.filter(n => n === sel || !taken.has(n)).map(n => `<option ${n === sel ? "selected" : ""}>${esc(n)}</option>`).join("");
    const taken = new Set(draft.pairs.flatMap(q => [q.p, q.n]));
    tb.innerHTML = draft.pairs.map((q, i) => {
      const w = q.width > 0 ? q.width : B.classRule(B.netClassOf(null, {}, null, draft), draft).track, z = q.gap > 0 && window.BoardHs ? BoardHs.impedance(S.board, "F.Cu", w, q.gap).zdiff : null;
      return `<tr><td><select data-pi="${i}" data-k="p">${opt(q.p, taken)}</select></td><td><select data-pi="${i}" data-k="n">${opt(q.n, taken)}</select></td>
        <td><input class="cell" data-pi="${i}" data-k="width" value="${num(q.width)}" placeholder="class"></td><td><input class="cell" data-pi="${i}" data-k="gap" value="${num(q.gap)}" placeholder="class"></td>
        <td><input class="cell" data-pi="${i}" data-k="skew" value="${q.skew}"></td><td>${z ? `${z.toFixed(0)} Ω` : "—"}</td><td><button class="btn" data-pdel="${i}" title="Remove the pair">×</button></td></tr>`;
    }).join("") || `<tr><td colspan="7" class="mut">No pairs.</td></tr>`;
    tb.querySelectorAll("[data-pi]").forEach(el => el.addEventListener("change", () => {
      const q = draft.pairs[+el.dataset.pi], k = el.dataset.k, t = String(el.value).trim();
      if (k === "p" || k === "n") q[k] = t;
      else { const v = parseFloat(t.replace(",", ".")); if (t ? !(k === "skew" ? v >= 0 : v > 0) : k === "skew") { el.classList.add("invalid"); return; } if (t) q[k] = v; else delete q[k]; }
      setTimeout(rulesPairs);   // after the blur that sent the change: the row is redrawn under it
    }));
    tb.querySelectorAll("[data-pdel]").forEach(b => b.addEventListener("click", () => { draft.pairs.splice(+b.dataset.pdel, 1); rulesPairs(); }));
    const guess = window.BoardHs ? BoardHs.guessPairs(nets).filter(([a, b]) => !taken.has(a) && !taken.has(b)) : [];
    $("rules-pair-hint").textContent = guess.length ? ` Named like pairs: ${guess.map(g => g.join(" / ")).join(", ")} (+ Add pair takes the first)` : "";
  }
  function addPair() {
    const nets = netNames(), taken = new Set(draft.pairs.flatMap(q => [q.p, q.n])), g = window.BoardHs ? BoardHs.guessPairs(nets).find(([a, b]) => !taken.has(a) && !taken.has(b)) : null;
    draft.pairs.push({ p: g ? g[0] : "", n: g ? g[1] : "", skew: 0.5 }); rulesPairs();
  }
  function rulesLengths() {
    const tb = $("rules-lengths");
    tb.innerHTML = draft.lengths.map((g, i) => `<tr><td><input class="cell name" data-li="${i}" data-k="name" value="${esc(g.name)}"></td><td><input class="cell nets" data-li="${i}" data-k="nets" value="${esc(g.nets.join(", "))}" placeholder="net, net, …" title="Net names, separated by commas"></td>
      <td><input class="cell" data-li="${i}" data-k="tol" value="${g.tol}"></td><td><input class="cell" data-li="${i}" data-k="target" value="${g.target > 0 ? g.target : ""}" placeholder="longest"></td><td><button class="btn" data-ldel="${i}" title="Remove the group">×</button></td></tr>`).join("") || `<tr><td colspan="5" class="mut">No length groups.</td></tr>`;
    tb.querySelectorAll("[data-li]").forEach(el => el.addEventListener("change", () => {
      const g = draft.lengths[+el.dataset.li], k = el.dataset.k, t = String(el.value).trim();
      if (k === "name") g.name = t || g.name;
      else if (k === "nets") { const all = new Set(netNames()), list = t.split(/[,;]+/).map(x => x.trim()).filter(Boolean); if (list.some(n => !all.has(n))) { el.classList.add("invalid"); el.title = `Not a net here: ${list.filter(n => !all.has(n)).join(", ")}`; return; } g.nets = list; }
      else { const v = parseFloat(t.replace(",", ".")); if (t ? !(v > 0) : k === "tol") { el.classList.add("invalid"); return; } if (t) g[k] = v; else delete g[k]; }
      setTimeout(rulesLengths);
    }));
    tb.querySelectorAll("[data-ldel]").forEach(b => b.addEventListener("click", () => { draft.lengths.splice(+b.dataset.ldel, 1); rulesLengths(); }));
  }
  function addLength() { draft.lengths.push({ name: `Group ${draft.lengths.length + 1}`, nets: [], tol: 1 }); rulesLengths(); }
  // a class renamed (or removed: to null): the nets given to it and the matrix follow
  function renameClass(from, to) {
    Object.keys(draft.netClass).forEach(n => { if (draft.netClass[n] === from) { if (to) draft.netClass[n] = to; else delete draft.netClass[n]; } });
    const m = {}; Object.entries(draft.matrix).forEach(([k, v]) => { const [a, b] = k.split("|").map(x => (x === from ? to : x)); if (a && b) m[B.pairKey(a, b)] = v; }); draft.matrix = m;
  }
  function rulesMatrix() {
    const names = B.classNames(draft), tb = $("rules-matrix"), cl = c => B.classRule(c, draft).clearance;
    tb.innerHTML = `<thead><tr><th></th>${names.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>` + names.map((a, i) => `<tr><th>${esc(a)}</th>${names.map((b, j) => {
      if (j < i) return `<td class="self">·</td>`;
      const k = B.pairKey(a, b), v = draft.matrix[k];
      return `<td><input class="cell" data-pair="${esc(k)}" value="${v > 0 ? v : ""}" placeholder="${Math.max(cl(a), cl(b))}" title="${esc(a)} to ${esc(b)}: clearance (mm); empty: the larger of the two classes'"></td>`;
    }).join("")}</tr>`).join("") + "</tbody>";
    tb.querySelectorAll("input[data-pair]").forEach(el => el.addEventListener("change", () => {
      const t = String(el.value).trim(), v = parseFloat(t.replace(",", "."));
      if (t && !(v > 0)) { el.classList.add("invalid"); return; }
      if (t) draft.matrix[el.dataset.pair] = v; else delete draft.matrix[el.dataset.pair];
      rulesNets();
    }));
  }
  function addClass() {
    let n = 1; while (B.classNames(draft).includes(`Class ${n}`)) n++;
    draft.classes.push({ name: `Class ${n}`, track: draft.track, clearance: draft.clearance });
    rulesNets();
  }
  function applyRules() { if (!readRules()) return; draft.pairs = draft.pairs.filter(q => q.p && q.n); S.board.rules = B.normaliseRules(draft); $("rules-modal").hidden = true; commit("Design rules applied"); }

  // ---------------------------------------------------------------------------
  // Board setup window: outline, corners, mounting holes, layer stack
  // ---------------------------------------------------------------------------
  let setupHoles = null;
  function setupShape() {
    const v = $("setup-shape").value;
    document.querySelectorAll("#setup-modal [data-shape]").forEach(el => { el.hidden = el.dataset.shape !== v; });
  }
  function openSetup() {
    const o = S.board.outline, shaped = BoardOutline.isShape(o), E = shaped ? BoardOutline.toEntities(o) : [], round = shaped && E.length === 1 && E[0].t === "C";
    $("setup-shape").value = round ? "round" : shaped ? "custom" : "rect"; $("setup-shape").querySelector('[value="custom"]').disabled = !shaped || round;
    $("setup-dia").value = round ? o.w : Math.min(o.w, o.h); $("setup-dia").classList.remove("invalid");
    $("setup-custom").textContent = shaped && !round ? `The board has its own shape: ${BoardOutline.describe(o)}. Sketch the outline… edits it; Rectangle or Round replaces it.` : "";
    setupShape();
    document.querySelectorAll("#setup-modal [data-o]").forEach(el => { el.value = o[el.dataset.o] || 0; el.classList.remove("invalid"); });
    document.querySelectorAll("#setup-modal [data-s]").forEach(el => { el.value = String(S.board.stackup[el.dataset.s]); });
    setupStack = JSON.parse(JSON.stringify(B.normaliseStackup(S.board.stackup))); $("setup-layers").value = String(setupStack.layers);
    $("setup-innercu").value = String(setupStack.innerCopper || setupStack.copper || 35); stackUi();
    $("setup-er").value = setupStack.er > 0 ? String(setupStack.er) : ""; $("setup-diel").value = (setupStack.diel || []).join("  ");
    setupHoles = S.board.holes.slice(); holesNow();
    const sh = S.board.sheet || {}; $("sheet-size").value = sh.size || "auto"; $("sheet-orient").value = sh.orient || "landscape";
    $("setup-modal").hidden = false;
  }
  const holesNow = () => { $("holes-now").textContent = setupHoles.length ? `${setupHoles.length} mounting hole${setupHoles.length > 1 ? "s" : ""}: ${setupHoles.map(h => `Ø${h.d} at ${h.x.toFixed(1)}, ${showY(h.y).toFixed(1)}`).slice(0, 4).join("; ")}` : "No mounting holes."; };
  function readOutline() {
    const kind = $("setup-shape").value;
    if (kind === "custom") return S.board.outline;
    if (kind === "round") { const el = $("setup-dia"), d = parseFloat(String(el.value).replace(",", ".")); if (!(d >= 10 && d <= B.MAX_BOARD)) { el.classList.add("invalid"); return null; } return BoardOutline.circleOutline(d); }
    const o = {}; let ok = true;
    document.querySelectorAll("#setup-modal [data-o]").forEach(el => { const v = parseFloat(String(el.value).replace(",", ".")); const min = el.dataset.o === "r" ? 0 : 10; if (!(v >= min && v <= B.MAX_BOARD)) { el.classList.add("invalid"); ok = false; } else o[el.dataset.o] = v; });
    return ok ? o : null;
  }
  // the inner layers in Board setup: each a signal layer or a plane of one net
  let setupStack = null;
  function stackUi() {
    const st = setupStack, host = $("setup-inner"), nets = S.model ? [...new Set(S.model.pads.filter(p => p.net !== null).map(p => p.netName))].sort((a, b) => (b === "GND") - (a === "GND") || a.localeCompare(b, undefined, { numeric: true })) : ["GND"];
    st.inner = Array.from({ length: st.layers - 2 }, (_, i) => st.inner[i] || (i === 0 ? { type: "plane", net: nets.includes("GND") ? "GND" : nets[0] || "GND" } : { type: "signal" }));
    host.innerHTML = st.inner.map((e, i) => `<div class="row"><span>Inner ${i + 1} (In${i + 1}.Cu)</span><span><select data-in="${i}" title="Signal: tracks run on it. Plane: one net's copper over the whole board (a pour of that net, priority 0); a pour of higher priority on it makes a split plane"><option value="signal" ${e.type !== "plane" ? "selected" : ""}>Signal</option><option value="plane" ${e.type === "plane" ? "selected" : ""}>Plane</option></select>${e.type === "plane" ? `<select data-net="${i}">${(nets.includes(e.net) ? nets : [e.net].concat(nets)).map(n => `<option ${n === e.net ? "selected" : ""}>${esc(n)}</option>`).join("")}</select>` : ""}</span></div>`).join("");
    $("setup-innercu-row").hidden = st.layers === 2;
    $("setup-diel").placeholder = window.BoardHs ? BoardHs.dielectrics({ ...S.board, stackup: { ...S.board.stackup, layers: st.layers, inner: st.inner, diel: undefined } }).map(v => v.toFixed(3)).join("  ") : "";
    $("setup-diel").title = `${st.layers - 1} thicknesses in mm, top first, separated by spaces (prepreg and core as your fab lists them); empty: the board's thickness shared out evenly`;
    host.querySelectorAll("select[data-in]").forEach(el => el.addEventListener("change", () => { const i = +el.dataset.in; st.inner[i] = el.value === "plane" ? { type: "plane", net: nets.includes("GND") ? "GND" : nets[0] || "GND" } : { type: "signal" }; stackUi(); }));
    host.querySelectorAll("select[data-net]").forEach(el => el.addEventListener("change", () => { st.inner[+el.dataset.net].net = el.value; }));
  }
  // the stack-up applied: copper on layers the board no longer has goes; each plane layer has its
  // whole-board pour (plane: true), a layer turned back to signal loses it
  function applyStack(st) {
    const b = S.board, before = B.copperOf(b).length; b.stackup = B.normaliseStackup({ ...b.stackup, layers: st.layers, inner: st.inner, innerCopper: st.innerCopper, er: st.er, diel: st.diel });
    const CU = B.copperOf(b), nT = b.tracks.length, nZ = b.zones.length;
    b.tracks = b.tracks.filter(t => CU.includes(t.layer)); b.zones = b.zones.filter(z => CU.includes(z.layer));
    b.keepouts.forEach(k => { if (Array.isArray(k.layers)) { k.layers = k.layers.filter(l => CU.includes(l)); if (!k.layers.length) delete k.layers; } });
    CU.forEach(L => {
      const inn = B.innerOf(b, L); if (!inn) return;
      const i = b.zones.findIndex(z => z.layer === L && z.plane);
      if (inn.type === "plane") { if (i >= 0) b.zones[i].net = inn.net; else b.zones.push({ net: inn.net, layer: L, pts: null, thermal: true, gap: 0.5, spoke: 0.8, plane: true }); }
      else if (i >= 0) b.zones.splice(i, 1);
    });
    if (!CU.includes(S.layer)) S.layer = "F.Cu";
    const gone = (nT - b.tracks.length) + (nZ - b.zones.length > 0 && CU.length < before ? nZ - b.zones.length : 0);
    return CU.length !== before ? `${CU.length} copper layers${gone ? ` (${gone} tracks and pours on the removed layers deleted)` : ""}` : "";
  }
  function applySetup() {
    const o = readOutline(); if (!o) return;
    const was = S.board.outline, kind = $("setup-shape").value;
    if (kind === "rect") {
      setHeight(o.h);   // the origin (bottom left) stays put; the holes kept from before move with the board
      const next = { ...S.board.outline, ...o, r: Math.min(o.r, o.w / 2, o.h / 2) }; delete next.shape;
      // from a shape of its own back to a rectangle: what was tied to its edges is let go
      if (was.shape) window.BoardConstruct.shift(S.board, 0, 0, {});
      S.board.outline = next;
    } else if (kind === "round" && JSON.stringify(o.shape) !== JSON.stringify(was.shape)) {
      // a round board in the place of the old box: its bottom-left corner stays the origin
      setHeight(o.h); window.BoardConstruct.shift(S.board, 0, 0, {});
      S.board.outline = { ...o, at: S.board.outline.at };
    }
    document.querySelectorAll("#setup-modal [data-s]").forEach(el => { S.board.stackup[el.dataset.s] = +el.value; });
    setupStack.innerCopper = +$("setup-innercu").value;
    // the dielectric for impedance: εr and the thickness of each gap between copper layers (empty: the thickness shared out)
    const er = parseFloat(String($("setup-er").value).replace(",", ".")); setupStack.er = er > 1 ? er : undefined;
    const dl = String($("setup-diel").value).split(/[;\s]+|,(?=\s)/).map(v => parseFloat(v.replace(",", "."))).filter(v => v > 0);
    setupStack.diel = dl.length === setupStack.layers - 1 ? dl : undefined;
    const stackMsg = applyStack(setupStack);
    S.board.holes = setupHoles;
    const sh = S.board.sheet || {}, size = $("sheet-size").value, orient = $("sheet-orient").value;
    $("setup-modal").hidden = true;
    const what = `Board ${BoardOutline.describe(S.board.outline)}${stackMsg ? ", " + stackMsg : ""}`;
    if (size !== sh.size || orient !== sh.orient) setSheet({ size, orient }, what); else commit(what);
    fit();
  }

  // ---------------------------------------------------------------------------
  // Exports: SVG drawings at 1:1 mm, the board file
  // ---------------------------------------------------------------------------
  function svgDoc(layers, mirror) {
    const o = S.board.outline, M = S.model, parts = [], color = layers.length > 1, r = Math.min(o.r || 0, o.w / 2, o.h / 2);
    const tr = mirror ? ` transform="translate(${o.w} 0) scale(-1 1)"` : "";
    if (BoardOutline.isShape(o)) parts.push(`<path d="${BoardOutline.svgPath(o)}" fill-rule="evenodd" fill="${color ? "#0c1712" : "white"}" stroke="${color ? COLORS["Edge.Cuts"] : "black"}" stroke-width="0.15"/>`);
    else parts.push(`<rect x="0" y="0" width="${o.w}" height="${o.h}" rx="${r}" fill="${color ? "#0c1712" : "white"}" stroke="${color ? COLORS["Edge.Cuts"] : "black"}" stroke-width="0.15"/>`);
    const ink = l => (color ? COLORS[l] : "black");
    ["B.Cu", "F.Cu"].filter(l => layers.includes(l)).forEach(l => {
      S.fills.filter(f => f.tear && f.layer === l).forEach(f => parts.push(`<polygon points="${f.pts.map(p => p.join(",")).join(" ")}" fill="${ink(l)}"/>`));
      S.board.tracks.filter(t => t.layer === l).forEach(t => parts.push(`<polyline points="${t.pts.map(p => p.join(",")).join(" ")}" fill="none" stroke="${ink(l)}" stroke-width="${t.w}" stroke-linecap="round" stroke-linejoin="round"/>`));
      S.board.texts.filter(t => t.layer === l).forEach(t => parts.push(svgText(t, ink(l))));
    });
    if (layers.some(l => l.endsWith("Cu")) && M) {
      M.pads.filter(p => !p.smd || layers.includes(p.layers[0])).forEach(p => parts.push(p.shape === "rect" ? `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" fill="${color ? COLORS.pad : "black"}"/>` : `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.w / 2}" ry="${p.h / 2}" fill="${color ? COLORS.pad : "black"}"/>`, p.smd ? "" : `<circle cx="${p.x}" cy="${p.y}" r="${p.drill / 2}" fill="${color ? "#070b10" : "white"}"/>`));
      S.board.vias.forEach(v => parts.push(`<circle cx="${v.x}" cy="${v.y}" r="${(v.pad || S.board.rules.viaPad) / 2}" fill="${color ? "#a9b4c2" : "black"}"/><circle cx="${v.x}" cy="${v.y}" r="${(v.drill || S.board.rules.viaDrill) / 2}" fill="${color ? "#070b10" : "white"}"/>`));
    }
    S.board.holes.forEach(h => parts.push(`<circle cx="${h.x}" cy="${h.y}" r="${h.d / 2}" fill="${color ? "#070b10" : "white"}" stroke="${color ? COLORS.Holes : "black"}" stroke-width="0.1"/>`));
    if (layers.includes("F.SilkS") && M) {
      M.parts.forEach(g => { if (!g.place || g.place.side === "B") return; const b = partBox(g); parts.push(`<text x="${(b.x1 + b.x2) / 2}" y="${b.y1 - 0.3}" font-family="monospace" font-size="1.6" text-anchor="middle" fill="${COLORS["F.SilkS"]}">${esc(g.ref)}</text>`); });
      S.board.texts.filter(t => t.layer === "F.SilkS").forEach(t => parts.push(svgText(t, COLORS["F.SilkS"])));
    }
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${o.w}mm" height="${o.h}mm" viewBox="0 0 ${o.w} ${o.h}"><g${tr}>${parts.join("")}</g></svg>\n`;
  }
  const svgText = (t, fill) => `<text x="0" y="0" transform="translate(${t.x} ${t.y})${t.layer.startsWith("B") ? " scale(-1 1)" : ""} rotate(${-(t.rot || 0) * 90})" font-family="monospace" font-weight="bold" font-size="${t.size}" text-anchor="middle" dominant-baseline="middle" fill="${fill}">${esc(t.text)}</text>`;
  // ---------------------------------------------------------------------------
  // 3D: the board with its parts (Board3D solids in the Viewer3D), its faces textured with the
  // real copper, mask openings, silkscreen and holes; STEP export of the same solids
  // ---------------------------------------------------------------------------
  let viewer = null, v3Timer = 0, pvCanvas = null, pv = null;
  function boardTexture(side) {
    const o = S.board.outline, k = Math.min(10, 4096 / Math.max(o.w, o.h)), c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(o.w * k)); c.height = Math.max(2, Math.round(o.h * k));
    const x = c.getContext("2d"); x.scale(k, k);
    const [cu, mask, silk] = side === "top" ? ["F.Cu", "F.Mask", "F.SilkS"] : ["B.Cu", "B.Mask", "B.SilkS"], ops = l => BoardFab.layerOps(S.board, S.model, S.fills, l);
    const P = B.outlinePoly(o, 0); x.fillStyle = "#14532d"; x.beginPath(); P.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill();
    BoardFab.paint(x, ops(cu), "#1f7a3e", "#14532d");          // copper under the mask: a lighter green
    BoardFab.paint(x, ops(mask), "#d4a72c", "#14532d");        // mask openings: tinned pads
    // the silkscreen on its own layer: its cut-outs round the pads erase silk, not the pads under it
    const sc = document.createElement("canvas"); sc.width = c.width; sc.height = c.height; const sx = sc.getContext("2d"); sx.scale(k, k);
    BoardFab.paint(sx, ops(silk), "#f2f2ea", "erase"); sx.globalCompositeOperation = "source-over"; x.drawImage(sc, 0, 0, o.w, o.h);
    x.globalCompositeOperation = "destination-out"; x.fillStyle = "#000";
    const d = BoardFab.drills(S.board, S.model);
    d.pth.concat(d.npth).forEach(([dia, pts]) => pts.forEach(([hx, hy]) => { x.beginPath(); x.arc(hx, hy, +dia / 2, 0, Math.PI * 2); x.fill(); }));
    // a board with a shape of its own: its cut-outs are open too
    if (BoardOutline.isShape(o)) BoardOutline.polys(o, 0.02).slice(1).forEach(pl => { x.beginPath(); pl.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); x.closePath(); x.fill(); });
    return c;
  }
  // ---- Thermal map: the 3D view coloured by the estimated temperatures (board-thermal.js) --------
  // TH.res: the last solve; the settings live in the board document (S.board.thermal)
  const TH = { on: false, res: null, blend: 0.3, boxes: [], byRef: new Map() };
  const thRange = () => { const r = TH.res, hi = Math.max(r.boardMax, ...r.parts.map(p => (p.t === null ? -Infinity : p.t))); return [Math.floor(r.ambient / 5) * 5, Math.max(Math.floor(r.ambient / 5) * 5 + 10, Math.ceil(hi / 10) * 10)]; };
  const thU = t => { const [lo, hi] = thRange(); return (t - lo) / (hi - lo); };
  // a face of the board as the temperature field, the copper and silkscreen showing through
  function thermalTexture(side) {
    const base = boardTexture(side), r = TH.res, a = side === "top" ? r.top : r.bottom, o = S.board.outline, k = base.width / o.w;
    const f = document.createElement("canvas"); f.width = r.nx; f.height = r.ny;
    const fx = f.getContext("2d"), img = fx.createImageData(r.nx, r.ny), t = Float32Array.from(a);
    // cells off the board take their neighbours' temperature, so the edge does not fade when the picture is stretched
    for (let pass = 0; pass < 3; pass++) { const u = t.slice(); for (let j = 0; j < r.ny; j++) for (let i = 0; i < r.nx; i++) { const c = j * r.nx + i; if (Number.isFinite(u[c])) continue; let sum = 0, n = 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([di, dj]) => { const p = i + di, q = j + dj; if (p >= 0 && q >= 0 && p < r.nx && q < r.ny && Number.isFinite(u[q * r.nx + p])) { sum += u[q * r.nx + p]; n++; } }); if (n) t[c] = sum / n; } }
    for (let c = 0; c < t.length; c++) { const col = BoardThermal.color(thU(Number.isFinite(t[c]) ? t[c] : r.ambient)); img.data[4 * c] = col[0] * 255; img.data[4 * c + 1] = col[1] * 255; img.data[4 * c + 2] = col[2] * 255; img.data[4 * c + 3] = 255; }
    fx.putImageData(img, 0, 0);
    const c = document.createElement("canvas"); c.width = base.width; c.height = base.height;
    const x = c.getContext("2d"); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    // the field's cell centres sit half a cell in: stretch it so they land on their places
    x.drawImage(f, 0, 0, r.nx, r.ny, 0, 0, r.nx * r.step * k, r.ny * r.step * k);
    if (TH.blend > 0) { x.save(); x.globalAlpha = TH.blend; if ("filter" in x) x.filter = "grayscale(1) brightness(1.6)"; x.drawImage(base, 0, 0); x.restore(); }
    x.globalCompositeOperation = "destination-in"; x.drawImage(base, 0, 0);     // the board's shape and holes
    return c;
  }
  // the scale beside the view: colours with their temperatures
  function drawLegend(x, x0, y0, h, ink) {
    const [lo, hi] = thRange(), w = 16;
    for (let i = 0; i < h; i++) { const c = BoardThermal.color(1 - i / (h - 1)); x.fillStyle = `rgb(${c.map(v => Math.round(v * 255)).join(",")})`; x.fillRect(x0, y0 + i, w, 1.5); }
    x.strokeStyle = ink; x.lineWidth = 1; x.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    x.fillStyle = ink; x.font = "11px system-ui, sans-serif"; x.textBaseline = "middle"; x.textAlign = "left";
    const n = 5; for (let i = 0; i <= n; i++) { const t = hi - (hi - lo) * i / n, y = y0 + (h - 1) * i / n; x.fillRect(x0 + w, Math.round(y), 4, 1); x.fillText(`${Math.round(t)} °C`, x0 + w + 7, Math.min(y0 + h - 5, Math.max(y0 + 5, y))); }
  }
  const thFmtW = w => (Math.abs(w) >= 10 ? w.toFixed(1) : Math.abs(w) >= 0.1 ? w.toFixed(2) : (w * 1000).toFixed(0) + " m") + (Math.abs(w) >= 0.1 ? " W" : "W");
  function thermalPanel() {
    const r = TH.res, st = BoardThermal.settings(S.board), lg = $("th-legend"), x = lg.getContext("2d");
    x.clearRect(0, 0, lg.width, lg.height); drawLegend(x, 2, 4, lg.height - 8, "#c9d1d9");
    const hot = r.parts.filter(p => p.t !== null).sort((a, b) => b.t - a.t)[0], over = r.parts.filter(p => p.limit && (p.tj !== undefined ? p.tj : p.tCore !== undefined ? p.tCore : p.t) > p.limit);
    $("th-sum").innerHTML = `<div>Heat on the board: <b>${thFmtW(r.total)}</b></div><div>Board, hottest: <b>${Math.round(r.boardMax)} °C</b></div>` +
      (hot ? `<div>Hottest part: <b>${esc(hot.ref)} ${Math.round(hot.t)} °C</b></div>` : "") +
      (over.length ? `<div class="over" style="color:#ff7b72">Over their limit: <b>${over.map(p => esc(p.ref)).join(", ")}</b></div>` : "");
    $("th-amb").value = st.ambient; $("th-enc").value = st.enclosure; $("th-ori").value = st.orient; $("th-point").value = st.point; $("th-blend").value = TH.blend;
  }
  // a part's card under the pointer: its heat, where it goes, its temperature against its limit
  // ---- the map in the layout: its findings in the check list, and the board's field over the copper.
  // TH.chk is the result for the board as it is (TH.stale: an edit since); it is worked out a moment
  // after the last edit, so drawing and dragging stay quick
  let thTimer = 0;
  const thermalWanted = () => !!(S.model && S.netlist && S.netlist.heat) && (S.thermal2d || S.board.rules.checks.thermal !== false);
  function thermalNotes() {
    const res = thermalWanted() && S.board.rules.checks.thermal !== false ? TH.chk : null;
    // with a map, an electrolytic near a hot part is judged by its temperature and life, not by its distance
    S.drc = res ? (S.drcBase || []).filter(d => d.kind !== "heat").concat(BoardThermal.checks(res, S.board.rules)) : (S.drcBase || []);
  }
  function thermalNow() {
    thTimer = 0;
    if (!thermalWanted()) { TH.chk = null; TH.img = null; thermalNotes(); return; }
    TH.chk = BoardThermal.solve(S.board, S.model, S.netlist); if (!TH.chk.ok) TH.chk = null;
    TH.stale = false; TH.img = null; thermalNotes(); renderPanels(); thermal2dLegend(); render();
  }
  function thermalLater() {
    TH.stale = true; clearTimeout(thTimer);
    if (!thermalWanted()) { TH.chk = null; TH.img = null; thTimer = 0; thermal2dLegend(); return; }
    thTimer = setTimeout(thermalNow, TH.chk ? 1500 : 300);
  }
  // the board's own scale (the parts are not coloured in the layout): the ambient to the board's hottest point
  const th2Range = r => { const lo = Math.floor(r.ambient / 5) * 5; return [lo, Math.max(lo + 10, Math.ceil(r.boardMax / 5) * 5)]; };
  const th2Side = () => (S.layer === "B.Cu" ? "bottom" : "top");
  function thermal2dDraw(c) {
    const r = TH.chk; if (!S.thermal2d || !r) return;
    const side = th2Side();
    if (!TH.img || TH.img.side !== side) {
      const a = side === "top" ? r.top : r.bottom, [lo, hi] = th2Range(r), f = document.createElement("canvas"); f.width = r.nx; f.height = r.ny;
      const fx = f.getContext("2d"), img = fx.createImageData(r.nx, r.ny);
      for (let k = 0; k < a.length; k++) { if (!Number.isFinite(a[k])) continue; const col = BoardThermal.color((a[k] - lo) / (hi - lo)); img.data[4 * k] = col[0] * 255; img.data[4 * k + 1] = col[1] * 255; img.data[4 * k + 2] = col[2] * 255; img.data[4 * k + 3] = 255; }
      fx.putImageData(img, 0, 0); TH.img = { side, canvas: f };
    }
    c.save(); c.globalAlpha = 0.6; c.imageSmoothingEnabled = true; c.drawImage(TH.img.canvas, 0, 0, r.nx * r.step, r.ny * r.step); c.restore();
  }
  function thermal2dLegend() {
    const box = $("th2d"); if (!box) return;
    box.hidden = !S.thermal2d; if (!S.thermal2d) return;
    const r = TH.chk, lg = $("th2d-legend"), x = lg.getContext("2d"); x.clearRect(0, 0, lg.width, lg.height);
    if (!r) { $("th2d-sum").textContent = S.netlist && S.netlist.heat ? "Working out the thermal map…" : "Thermal overlay: run the simulation in the Circuit CAD first"; lg.hidden = true; return; }
    lg.hidden = false;
    const [lo, hi] = th2Range(r), h = lg.height - 8, w = 14;
    for (let i = 0; i < h; i++) { const col = BoardThermal.color(1 - i / (h - 1)); x.fillStyle = `rgb(${col.map(v => Math.round(v * 255)).join(",")})`; x.fillRect(2, 4 + i, w, 1.5); }
    x.fillStyle = "#c9d1d9"; x.font = "11px system-ui, sans-serif"; x.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) { const y = 4 + (h - 1) * i / 4; x.fillRect(2 + w, Math.round(y), 4, 1); x.fillText(`${Math.round(hi - (hi - lo) * i / 4)} °C`, 2 + w + 7, Math.min(h - 1, Math.max(9, y))); }
    $("th2d-sum").innerHTML = `<div><b>Thermal overlay</b>, ${th2Side()} side</div><div>Board up to <b>${Math.round(r.boardMax)} °C</b> at ${r.ambient} °C</div><div>${thFmtW(r.total)} on the board</div><div class="help">An estimate, about ±15 °C</div>`;
  }
  function thermal2d(on) {
    S.thermal2d = on === undefined ? !S.thermal2d : !!on; $("btn-thermal2d").classList.toggle("active", S.thermal2d);
    if (S.thermal2d && !(S.netlist && S.netlist.heat)) msg("Thermal overlay: run the simulation in the Circuit CAD first: the map needs what each part dissipates");
    else if (S.thermal2d) msg("Thermal overlay: the board's estimated temperature over the copper, for the side of the active layer; it follows the layout a moment after each change");
    if (S.thermal2d && (!TH.chk || TH.stale)) thermalLater();
    thermal2dLegend(); render(); return S.thermal2d;
  }
  function thermalCard(e) {
    const card = $("th-card");
    if (!TH.on || !TH.res || !viewer || e.buttons) { card.hidden = true; return; }
    const rc = $("gl3d").getBoundingClientRect(), k = viewer.pick(e.clientX - rc.left, e.clientY - rc.top, TH.boxes.map(b => b.box)), p = k >= 0 ? TH.boxes[k].part : null;
    if (!p) { card.hidden = true; return; }
    const pw = p.p + p.heater, kind = { bulb: "Bulb", case: "Case", body: "Body" }[p.tKind] || "Body", row = (a, b, cls) => `<div${cls ? ` class="${cls}"` : ""}>${a}: <b>${b}</b></div>`;
    const mount = { lying: "lying on the board", raised: "raised off the board", standing: "standing", smd: "surface mount", socket: "in its socket", heatsink: "on a heatsink", upright: "upright", wired: "wired, off the board", tab: "bent over, its tab on the copper", chassis: "on the chassis" }[p.mount] || p.mount;
    let h = `<div><b>${esc(p.ref)}</b> ${esc(p.value || "")}</div>`;
    h += row("Heat", pw > 0.0005 ? thFmtW(pw) + (p.heater > 0 ? ` (heater ${thFmtW(p.heater)})` : "") : "none of its own");
    if (pw > 0.0005) h += row("Goes", [["board", p.toBoard], ["air", p.toAir + p.byRadiation], ["heatsink", p.toSink]].filter(([, w]) => w > 0.005).map(([n, w]) => `${n} ${thFmtW(w)}`).join(" · ") || "air");
    else if (p.toBoard < -0.005 || p.byRadiation < -0.005) h += row("Warmed by", [p.toBoard < -0.005 ? `the board ${thFmtW(-p.toBoard)}` : "", p.byRadiation < -0.005 ? `the valves ${thFmtW(-p.byRadiation)}` : ""].filter(Boolean).join(" · "));
    const lim = (t, l) => (l ? ` (limit ${l} °C${t > l ? ", over by " + Math.round(t - l) : ""})` : "");
    const own = p.tj === undefined && p.tCore === undefined;   // the limit is the junction's or the core's where it has one
    h += row(p.tMean !== undefined ? "Bulb, beside the plate" : kind, `${Math.round(p.t)} °C` + (own ? lim(p.t, p.limit) : ""), own && p.limit && p.t > p.limit ? "over" : "");
    if (p.tMean !== undefined) h += row("Bulb, mean", `${Math.round(p.tMean)} °C`) + row("Bulb, base and top", `${Math.round(p.tRest)} °C`);
    if (p.tj !== undefined) h += row("Junction", `${Math.round(p.tj)} °C` + lim(p.tj, p.limit), p.limit && p.tj > p.limit ? "over" : "");
    if (p.tCore !== undefined) h += row("Core", `${Math.round(p.tCore)} °C` + lim(p.tCore, p.limit), p.limit && p.tCore > p.limit ? "over" : "");
    if (p.life !== undefined) h += row("Life", `about ${BoardThermal.lifeText(p.life)} (${p.lifeRated} h at ${p.limit} °C)`, p.life < (S.board.rules.capLife > 0 ? S.board.rules.capLife : 10000) ? "over" : "");
    h += row("Mounted", mount);
    card.innerHTML = h; card.hidden = false;
    const vr = $("view3d").getBoundingClientRect(); card.style.left = Math.min(vr.width - 290, e.clientX - vr.left + 16) + "px"; card.style.top = Math.min(vr.height - 130, e.clientY - vr.top + 14) + "px";
  }
  /** the thermal map on or off (or as said); returns whether it is on */
  function thermal(on) {
    on = on === undefined ? !TH.on : !!on;
    if (on && !(S.netlist && S.netlist.heat)) { msg("Thermal map: run the simulation in the Circuit CAD first: the map needs what each part dissipates"); on = false; }
    TH.on = on; $("v3-thermal").classList.toggle("active", on); $("th-panel").hidden = !on; $("th-card").hidden = true;
    if (!$("view3d").hidden) build3D(false);
    if (on && TH.res && TH.res.ok) msg(`Thermal map: ${thFmtW(TH.res.total)} on the board, its hottest point ${Math.round(TH.res.boardMax)} °C at ${TH.res.ambient} °C ambient (an estimate, about ±15 °C)`);
    return TH.on;
  }
  function thermalSet(k, v) { S.board.thermal = Object.assign(BoardThermal.settings(S.board), { [k]: v }); commit(); }
  function build3D(frame) {
    if (!viewer || !S.model) return;
    const sc = Board3D.scene(S.board, S.model, { tubes: $("v3-tubes").checked, parts: $("v3-parts").checked });
    if (TH.on) {
      TH.res = BoardThermal.solve(S.board, S.model, S.netlist);
      if (!TH.res.ok) { TH.on = false; $("v3-thermal").classList.remove("active"); $("th-panel").hidden = true; msg("Thermal map: run the simulation in the Circuit CAD first: the map needs what each part dissipates"); }
    }
    if (!TH.on) { viewer.setScene([sc.board, ...sc.bodies], { top: boardTexture("top"), bottom: boardTexture("bottom") }, frame); return; }
    const r = TH.res, byRef = new Map(r.parts.map(p => [p.ref, p])), LEAD = [0.8, 0.8, 0.82], isLead = c => Math.abs(c[0] - LEAD[0]) + Math.abs(c[1] - LEAD[1]) + Math.abs(c[2] - LEAD[2]) < 1e-6;
    const col = t => BoardThermal.color(thU(t));
    // every body in its part's colour (its leads at the temperature of its pads, its solder joints at the board's under them); the board's edge at the board's mean
    let sum = 0, n = 0; for (const v of r.top) if (Number.isFinite(v)) { sum += v; n++; }
    const solids = [{ ...sc.board, color: col(n ? sum / n : r.ambient) }, ...sc.bodies.map(s => { const p = s.solder ? null : byRef.get(s.ref); if (p && p.t !== null) return { ...s, alpha: 1, color: col(isLead(s.color) ? p.tPads : p.t) }; const v = s.verts, m = v.reduce((a, q) => [a[0] + q[0] / v.length, a[1] + q[1] / v.length, a[2] + q[2] / v.length], [0, 0, 0]), tb = BoardThermal.at(r, m[0], -m[1], s.solder && m[2] < sc.t / 2 ? "bottom" : "top"); return { ...s, alpha: 1, color: col(tb === null ? r.ambient : tb) }; })];   // a part with no node of its own (a terminal, a wire pad): the board's temperature under it
    const shown = new Set(sc.bodies.map(s => s.ref));
    TH.boxes = r.parts.filter(p => p.box && shown.has(p.ref)).map(p => ({ part: p, box: { x0: p.box.x0, x1: p.box.x1, y0: -p.box.y1, y1: -p.box.y0, z0: p.box.z0, z1: p.box.z1 } }));
    viewer.setScene(solids, { top: thermalTexture("top"), bottom: thermalTexture("bottom") }, frame, { flat: 0.6 });
    thermalPanel();
  }
  // the 3D view as a picture; with the thermal map on, its scale and conditions drawn into it
  function png3D() {
    const url = viewer.png(); if (!TH.on || !TH.res || !TH.res.ok) return Promise.resolve(url);
    return new Promise(done => { const im = new Image(); im.onload = () => {
      const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const x = c.getContext("2d"), k = im.width / ($("gl3d").clientWidth || im.width), st = TH.res.settings;
      x.drawImage(im, 0, 0); x.scale(k, k); x.fillStyle = "rgba(13,20,28,0.85)"; x.fillRect(8, 8, 250, 236);
      drawLegend(x, 18, 18, 180, "#e6edf3");
      x.fillStyle = "#e6edf3"; x.font = "11px system-ui, sans-serif"; x.textBaseline = "alphabetic";
      [`Thermal map (estimate, about ±15 °C)`, `Ambient ${st.ambient} °C · ${{ open: "open frame", vented: "vented chassis", closed: "closed chassis" }[st.enclosure]}`, `${thFmtW(TH.res.total)} · ${st.point === "idle" ? "at idle" : "as simulated"}`].forEach((t, i) => x.fillText(t, 18, 214 + i * 13));
      done(c.toDataURL("image/png"));
    }; im.src = url; });
  }
  // the thermal map as a package for other programs: the mesh with its temperatures (.vtu), the heat
  // sources (CSV), the manifest, a README, the picture, the STEP and the Gerbers of the same moment, in one ZIP.
  // The 3D view is opened in Thermal mode first: what is exported is what is shown
  // MöbiusCAD: the board and every part as part files (equal parts share one) and an assembly that
  // references them, with a thermal study made from the map (board-mcad.js). Chrome and Edge write the
  // folder in place, so a second export overwrites the same files; the ZIP is the same folder to send.
  function mcadPack() {
    if (!S.model) { msg("The board needs its parts: open the Circuit CAD first"); return null; }
    const heat = !!(S.netlist && S.netlist.heat), res = heat ? (TH.on && TH.res && TH.res.ok ? TH.res : BoardThermal.solve(S.board, S.model, S.netlist)) : null;
    const pk = BoardMcad.pack(S.board, S.model, res && res.ok ? res : null, { name: baseName(), title: fabMeta().title, version: appVersion(), tubes: $("v3-tubes").checked });
    pk.study = !!(res && res.ok);
    return pk;
  }
  function mcadSaved(pk, where) {
    const n = Object.keys(pk.files).length - 1;
    msg(`${where}: ${pk.name}.mcadasm with ${n} part file${n === 1 ? "" : "s"}${pk.study ? " and a thermal study" : "; no thermal study: run the simulation in the Circuit CAD first"}. Open the .mcadasm in MöbiusCAD`);
  }
  function exportMcadZip() {
    const pk = mcadPack(); if (!pk) return null;
    const files = {}; Object.entries(pk.files).forEach(([f, b]) => { files[pk.name + "/" + f] = b; });
    download(BoardFab.zip(files), pk.name + "-mobiuscad.zip", "application/zip"); mcadSaved(pk, "Saved " + pk.name + "-mobiuscad.zip");
    return pk;
  }
  async function exportMcad() {
    if (typeof window.showDirectoryPicker !== "function") return exportMcadZip();
    const pk = mcadPack(); if (!pk) return null;
    let dir;
    try { dir = await window.showDirectoryPicker({ id: "tubecad-mcad", mode: "readwrite" }); } catch (e) { return null; }   // cancelled
    try {
      for (const [f, b] of Object.entries(pk.files)) { const w = await (await dir.getFileHandle(f, { create: true })).createWritable(); await w.write(b); await w.close(); }
    } catch (e) { msg("Could not write the folder (" + (e && e.message || e) + "): saving a ZIP instead"); return exportMcadZip(); }
    mcadSaved(pk, "Written to " + dir.name);
    return pk;
  }
  function open3D() {
    if (!S.model) { msg("The board needs its parts: open the Circuit CAD first"); return; }
    if (S.route) finishRoute();
    $("view3d").hidden = false;
    if (!viewer) { viewer = new Viewer3D($("gl3d")); if (!viewer.ok) { viewer = null; $("view3d").hidden = true; msg("This browser cannot draw 3D (no WebGL)"); return; } }
    build3D(true); msg("3D view: drag to turn, right-drag to move, wheel to zoom; 3 or Esc goes back to the layout");
  }
  function close3D() { $("view3d").hidden = true; render(); }
  function exportStep() {
    if (!S.model) return;
    const name = baseName() + ".step", sc = Board3D.scene(S.board, S.model, { tubes: $("v3-tubes").checked });
    download(Board3D.step(sc, { title: fabMeta().title, version: appVersion(), file: name }), name, "application/step");
  }
  // KiCad: the board with its project file (net classes), custom rules (clearance by voltage) and
  // footprint library, as a ZIP to open in KiCad 7 or later; an unfinished board goes too, to be
  // finished there (the CAD's File ▾ → Export KiCad project adds the schematic)
  function exportKicad() {
    if (!S.model) { msg("Open the Circuit CAD first: the board needs its parts"); return null; }
    const K = KicadExport, name = baseName(), files = {}, M = K.mapBoards(S.model);
    files[name + ".kicad_pcb"] = K.pcb(S.board, M, S.conn, { title: fabMeta().title, version: appVersion() });
    files[name + ".kicad_pro"] = K.project(name, S.board, M, S.hv);
    files[name + ".kicad_dru"] = K.rules(S.board, M, S.hv, S.netlist);
    Object.assign(files, K.footprintLib(M, S.board));
    files["fp-lib-table"] = K.FP_TABLE;
    const zipped = {};
    Object.entries(files).forEach(([p, t]) => { zipped[name + "/" + p] = t; });
    download(BoardFab.zip(zipped), name + "-kicad.zip", "application/zip");
    return files;
  }
  // the selected part in 3D, on a small piece of board, turning slowly (drag to turn it yourself)
  function partPreview(h, g) {
    if (typeof Viewer3D === "undefined") return;
    if (!pvCanvas) { pvCanvas = document.createElement("canvas"); pvCanvas.className = "preview3d"; pvCanvas.title = "3D model of the part: drag to turn, wheel to zoom"; pv = new Viewer3D(pvCanvas, { spin: true }); if (!pv.ok) { pv = null; return; } }
    if (!pv) return;
    h.appendChild(pvCanvas);
    const key = g.key + "|" + g.fp.name;
    if (pv.key !== key) { pv.key = key; pv.spin = true; pv.lastView = "iso"; pv.setScene(Board3D.preview(g, { tubes: true }), null, true); } else pv.draw();
  }

  // manufacturing outputs: ask first when the board is not finished
  function fabReady(what) {
    const off = S.drc.filter(d => d.kind === "unplaced").length, errs = errors(), todo = S.conn ? S.conn.unrouted : 0;
    if (!S.model) { msg("Open the Circuit CAD first: the board needs its parts"); return false; }
    const why = [off ? `${off} part${off > 1 ? "s are" : " is"} not on the board (left out)` : "", todo ? `${todo} connection${todo > 1 ? "s" : ""} not routed` : "", errs ? `${errs} rule violation${errs > 1 ? "s" : ""}` : ""].filter(Boolean);
    return !why.length || confirm(`${what}: the board is not finished —\n• ${why.join("\n• ")}\n\nExport anyway?`);
  }
  const fabMeta = () => ({ base: baseName(), title: (S.netlist && (S.netlist.title || S.netlist.docno)) || baseName(), version: appVersion() });
  function exportGerber() { if (!fabReady("Gerber files")) return; download(BoardFab.zip(BoardFab.fabFiles(S.board, S.model, S.fills, fabMeta())), baseName() + "-gerbers.zip", "application/zip"); }
  // For the board maker… (board-maker.js): maker, assembly and files, kept with the board; the check
  // against the maker's limits is a list of lines, each one showing its spot on the board
  const MK = () => BoardMaker;
  function makerOpts() {
    const f = S.board.fab || {}, smd = S.model && S.model.parts.some(g => g.fp && g.fp.smd && g.place);
    return { maker: MK().MAKERS[f.maker] ? f.maker : "jlcpcb", asm: ["none", "smd", "all"].includes(f.asm) ? f.asm : smd ? "smd" : "none", files: Array.isArray(f.files) ? f.files.filter(k => MK().FILES.includes(k)) : MK().FILES.slice() };
  }
  function openMaker() {
    if (!S.model) { msg("Open the Circuit CAD first: the board needs its parts"); return; }
    const o = makerOpts();
    $("mk-maker").value = o.maker; $("mk-asm").value = o.asm;
    document.querySelectorAll("#mk-files [data-mk]").forEach(el => { el.checked = o.files.includes(el.dataset.mk); });
    makerUi(); $("maker-modal").hidden = false;
  }
  function makerRead() {
    S.board.fab = { maker: $("mk-maker").value, asm: $("mk-asm").value, files: [...document.querySelectorAll("#mk-files [data-mk]:checked")].map(el => el.dataset.mk) };
    return S.board.fab;
  }
  let mkCheck = null;
  function makerUi() {
    const o = makerRead(), M = MK().MAKERS[o.maker], L = MK().layersOf(S.board), lim = MK().limitsOf(o.maker, L);
    const parts = MK().assembled(S.board, S.model, o.asm), lines = MK().bomLines(parts), noLcsc = o.maker === "jlcpcb" ? lines.filter(l => !l.lcsc).length : 0;
    $("mk-note").textContent = `${M.note}.` + (o.asm === "none" ? "" : parts.length ? ` ${parts.length} part${parts.length > 1 ? "s" : ""} to assemble in ${lines.length} BOM line${lines.length > 1 ? "s" : ""}${noLcsc ? `, ${noLcsc} without an LCSC # (JLCPCB then matches by value and package; type the numbers in the schematic's BOM)` : ""}.` : " No part on the board is of that kind.");
    mkCheck = MK().check(S.board, S.model, o.maker, S.drc);
    const bad = mkCheck.items.filter(i => i.bad).length, warn = mkCheck.items.length - bad;
    $("mk-sum").textContent = !lim ? "Generic: no maker's limits to check against; the board check holds it to your design rules." :
      `${M.name}, ${L} layers: tracks and gaps from ${lim.track} mm, drills ${lim.drill}–${lim.maxDrill} mm, annular ring ${lim.ring} mm, holes ${lim.padHoleGap} mm apart, board up to ${lim.max[0]} × ${lim.max[1]} mm. ` +
      (mkCheck.items.length ? `${bad ? `${bad} problem${bad > 1 ? "s" : ""}` : ""}${bad && warn ? " and " : ""}${warn ? `${warn} note${warn > 1 ? "s" : ""}` : ""}: click one to see it on the board.` : "The board is within them.");
    $("mk-check").innerHTML = mkCheck.items.map((it, i) => `<button class="drc${it.bad ? "" : " check"}" data-i="${i}">${esc(it.msg)}</button>`).join("");
    $("mk-check").querySelectorAll(".drc").forEach(b => { b.onclick = () => { const it = mkCheck.items[+b.dataset.i]; if (it.x === undefined) return; if (S.view.scale < 8) S.view.scale = 8; centerOn(it.x, it.y); }; });
    $("mk-rules").disabled = !lim; $("mk-ok").disabled = !o.files.length;
  }
  function makerRules() {
    const o = makerRead(), done = MK().useLimits(S.board.rules, o.maker, MK().layersOf(S.board));
    if (done.length) { commit(`Design rules raised to ${MK().MAKERS[o.maker].name}'s limits: ${done.join(", ")}`); analyse(); } else msg(`The design rules are already within ${MK().MAKERS[o.maker].name}'s limits`);
    makerUi();
  }
  function exportMaker() {
    const o = makerRead();
    if (!fabReady("Board maker files")) return;
    const files = MK().makerFiles(S.board, S.model, { ...o, meta: fabMeta(), fills: S.fills, pdf: () => BoardFab.pdfPages(S.board, S.model, S.fills, ["assembly"], fabMeta()) });
    $("maker-modal").hidden = true;
    download(BoardFab.zip(files), `${baseName()}-${MK().MAKERS[o.maker].name}.zip`, "application/zip");
  }
  // Print (Ctrl+P): the pages ticked in the Print dialog, through the browser's print dialog
  // (PdfExport.print), or saved as one PDF
  const PRINT_KEY = "tubecad_board_print";
  let printSel = BoardFab.PRINT_SETS.print.slice();
  try { const v = JSON.parse(localStorage.getItem(PRINT_KEY)); if (Array.isArray(v) && v.length) printSel = v.filter(id => BoardFab.PRINTS[id]); } catch (e) { /* no storage */ }
  function openPrint() {
    if (!S.model) return;
    printUi(); $("print-modal").hidden = false;
  }
  function printUi() {
    document.querySelectorAll("#print-pages [data-pg]").forEach(el => { el.checked = printSel.includes(el.dataset.pg); });
    const pg = BoardFab.pageFor(S.board), n = printSel.length;
    $("print-summary").textContent = n ? `${n} page${n > 1 ? "s" : ""}, ${pg.name} ${pg.w > pg.h ? "landscape" : "portrait"}, ${pg.scale === 1 ? "scale 1:1" : `scaled to ${(pg.scale * 100).toFixed(0)} % (the board does not fit A3)`}.` : "Tick at least one page.";
    $("print-ok").disabled = $("print-pdf").disabled = !n;
  }
  function setPrintPages(ids) {
    const order = Object.keys(BoardFab.PRINTS);
    printSel = order.filter(id => ids.includes(id));
    try { localStorage.setItem(PRINT_KEY, JSON.stringify(printSel)); } catch (e) { /* no storage */ }
    printUi();
  }
  function printPages(ids) { return BoardFab.pdfPages(S.board, S.model, S.fills, ids || printSel, fabMeta()); }
  function runPrint(ids) {
    if (!S.model || !(ids || printSel).length) return null;
    $("print-modal").hidden = true;
    const bytes = printPages(ids), n = (ids || printSel).length, how = PdfExport.print(bytes, { name: baseName() + "-board.pdf" });
    msg(how === "dialog" ? `Printing ${n} page${n > 1 ? "s" : ""}… choose Actual size (100 %) for 1:1` : how === "tab" ? "Opened the prints as a PDF in a new tab: print it from there at Actual size (100 %)" : `The browser blocked the print tab; saved ${baseName()}-board.pdf to print instead`);
    return bytes;
  }
  function exportPdf(kind) { if (!S.model) return; download(BoardFab.pdfPages(S.board, S.model, S.fills, kind, fabMeta()), baseName() + (kind === "toner" ? "-toner-transfer.pdf" : "-prints.pdf"), "application/pdf"); }
  function download(text, name, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); msg("Saved " + name); }
  const baseName = () => ((S.netlist && (S.netlist.docno || S.netlist.title)) || "board").replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "-") || "board";

  // ---------------------------------------------------------------------------
  // Status and boot
  // ---------------------------------------------------------------------------
  function status(kind, text) { const el = $("status"); el.className = "status " + kind; el.textContent = text; el.title = text; }   // the title: the whole text when the pill is cut short
  // Auto-route through Freerouting, the Freerouting… dialog, .ses import (board-autoroute.js)
  const { stopRouting, autoRoute, clearStale, dsnOf, importSes, pollRouter, rearrange, routeNudge, router, routerSave, routerSetup, routerTest, routerUi, routerStatusLink, routerWhere, unroute } = BoardAutoroute({ $, B, S, analyse, appVersion, baseName, commit, dropResidue, msg, render: () => render(), renderPanels: () => renderPanels() });
  function msg(t) { if (t) { const el = $("st-msg"); el.textContent = t; el.title = t; } }
  function init() {
    canvas = $("pcb"); attachCanvas(canvas); canvas.tabIndex = 0; measureCardInit(); cons.init(); dimui.init(); sketch.init();
    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
    canvas.addEventListener("dblclick", e => {
      if (S.route) finishRoute(); else if (S.poly) closePoly();
      else { const [x, y] = toWorld(...evPos(e)); if (sketch.active()) { sketch.dbl(x, y); return; } if (S.tool === "select" && dimui.dbl(x, y)) return; const k = hitAreaCorner(x, y); if (k >= 0) dropCorner(k); else if (S.tool === "select" && S.show["Edge.Cuts"] && Math.abs(B.edgeDist(x, y, S.board.outline)) * S.view.scale <= 5 && !hitPart(x, y)) sketch.open(); }   // a double-click on the board's edge: its sketch
    });
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", render);
    Panels.columns(document.querySelector("main"), { key: "board", minViewport: 1000, minCenter: 360,
      cols: [{ index: 0, side: "left", def: 220, min: 160, max: 480 }, { index: 2, side: "right", def: 300, min: 220, max: 640 }], template: w => (S.bare ? "1fr" : `${w[0]}px minmax(0, 1fr) ${w[1]}px`) });
    // comfort: the zoom bar, side panels, the find box, sections that remember being folded, the menu closing
    $("z-in").onclick = () => zoomAt(1.25); $("z-out").onclick = () => zoomAt(0.8); $("z-pct").onclick = () => fit(); $("z-sel").onclick = zoomToSel;
    $("btn-panels").onclick = () => setBare(!S.bare);
    $("find").addEventListener("input", e => { S.find = e.target.value; renderPanels(); });
    $("find").addEventListener("keydown", e => {
      if (e.key === "Escape") { e.target.value = ""; S.find = ""; renderPanels(); e.target.blur(); }
      else if (e.key === "Enter") {
        const first = document.querySelector($("nets").hidden ? "#parts .item" : "#nets .net");
        if (first) first.click(); if (!$("nets").hidden) zoomToSel(); e.target.blur();
      }
    });
    const SEC_KEY = "tubecad_board_sections";
    let secs = {}; try { secs = JSON.parse(localStorage.getItem(SEC_KEY) || "{}"); } catch (e) { /* no storage */ }
    document.querySelectorAll("details.sec").forEach(d => { if (secs[d.id] === false) d.open = false; d.addEventListener("toggle", () => { secs[d.id] = d.open; try { localStorage.setItem(SEC_KEY, JSON.stringify(secs)); } catch (e) { /* no storage */ } }); });
    document.addEventListener("mousedown", e => { if (!$("ctx").contains(e.target)) closeCtx(); });
    canvas.addEventListener("mouseleave", () => { clearTimeout(hudTimer); hudAt = null; $("hud").hidden = true; if (S.hoverPart) { S.hoverPart = null; render(); } });
    document.querySelectorAll("[data-tool]").forEach(b => { b.onclick = () => setTool(b.dataset.tool); });
    $("layer").onchange = e => setLayer(e.target.value);
    $("grid").onchange = e => { S.grid = +e.target.value; render(); };
    $("dim").oninput = e => { S.dim = +e.target.value; render(); };
    $("btn-fit").onclick = e => (e.shiftKey ? fitSheet() : fit());
    $("sheet-pick").onchange = e => { const [size, orient] = e.target.value.split(" "); setSheet(orient ? { size, orient } : { size }); if (size !== "none") fitSheet(); };
    $("btn-sheet-lock").onclick = () => lockSheet(!(S.board.sheet || {}).locked);
    gridUi(); document.querySelectorAll("[data-gs]").forEach(b => { b.onclick = () => setGridStyle(b.dataset.gs); });
    $("btn-axes").classList.toggle("active", S.axes); $("btn-axes").onclick = () => setAxes(!S.axes); $("btn-thermal2d").onclick = () => thermal2d(); $("btn-undo").onclick = undo; $("btn-redo").onclick = redo;
    $("btn-sync").onclick = syncNow; $("banner-sync").onclick = syncNow;
    $("btn-setup").onclick = openSetup; $("btn-rules").onclick = openRules;
    $("rules-apply").onclick = applyRules; $("rules-cancel").onclick = () => { $("rules-modal").hidden = true; };
    $("btn-imp").onclick = openImpedance; $("imp-close").onclick = () => { $("imp-modal").hidden = true; }; ["imp-layer", "imp-w", "imp-gap", "imp-line", "imp-s"].forEach(id => $(id).addEventListener("input", impNow)); $("imp-fit-w").onclick = () => impFit("w"); $("imp-fit-g").onclick = () => impFit("g");
    $("rules-add-class").onclick = addClass; $("rules-add-pair").onclick = addPair; $("rules-add-length").onclick = addLength;
    $("rules-reset").onclick = () => { const { netClass, classes, matrix, netRule, pairs, lengths } = draft; draft = { ...B.defaultRules(), netClass, classes, matrix, netRule, pairs, lengths }; $("rules-tent").checked = true; document.querySelectorAll("#rules-modal [data-r]").forEach(el => { el.value = draft[el.dataset.r]; }); document.querySelectorAll("#rules-checks [data-c]").forEach(el => { el.checked = true; }); rulesNets(); };
    document.querySelectorAll("#rules-modal [data-r]").forEach(el => el.addEventListener("change", rulesNets));
    $("rules-ipc").addEventListener("change", rulesNets);
    $("setup-layers").onchange = () => { setupStack.layers = +$("setup-layers").value; stackUi(); };
    $("setup-apply").onclick = applySetup; $("setup-cancel").onclick = () => { $("setup-modal").hidden = true; };
    $("setup-shape").onchange = setupShape;
    $("setup-sketch").onclick = () => { $("setup-modal").hidden = true; sketch.open(); };
    $("holes-corners").onclick = () => {
      const o = readOutline() || S.board.outline, d = +$("hole-d").value, inset = parseFloat($("hole-inset").value) || 5;
      if (BoardOutline.isShape(o)) {
        // a shape of its own: from each corner of the box towards the middle, the first place the inset inside the edge
        setupHoles = [[0, 0], [o.w, 0], [0, o.h], [o.w, o.h]].map(([cx, cy]) => { for (let t = 0; t <= 1; t += 0.002) { const x = cx + (o.w / 2 - cx) * t, y = cy + (o.h / 2 - cy) * t; if (B.edgeDist(x, y, o) >= inset) return { x: +x.toFixed(2), y: +y.toFixed(2), d, locked: true }; } return null; }).filter(Boolean);
        holesNow(); return;
      }
      setupHoles = B.cornerHoles(o, d, inset).map((h, k) => ({ ...h, locked: true, at: { ref: { t: "board", at: ["TL", "TR", "BL", "BR"][k] }, dx: k % 2 ? -inset : inset, dy: k < 2 ? -inset : inset } })); holesNow();   // tied to the corners: a resized board takes them along
    };
    $("holes-clear").onclick = () => { setupHoles = []; holesNow(); };
    $("btn-cad").onclick = () => ToolWindows.open("circuit_sandbox.html");
    $("btn-help").onclick = () => { $("help-modal").hidden = false; }; $("btn-help-close").onclick = () => { $("help-modal").hidden = true; };
    // the release at the right end of the status bar ("?v=3.72.0" is stamped by npm run package, the source says "dev")
    { const v = appVersion(); $("st-ver").textContent = v === "dev" ? "dev" : "v" + v; }
    // the toolbar's menus (one open at a time; ticks keep it open) and the state of their ticks
    UiKit.menus(document.querySelector("header"));
    const list = $("export-menu").querySelector(".menu-list");
    $("ex-svg").onclick = () => { list.hidden = true; download(svgDoc(["F.Cu", "B.Cu", "F.SilkS", "Edge.Cuts"], false), baseName() + "-board.svg", "image/svg+xml"); };
    $("ex-gerber").onclick = () => { list.hidden = true; exportGerber(); };
    $("ex-maker").onclick = () => { list.hidden = true; openMaker(); };
    $("mk-maker").onchange = $("mk-asm").onchange = makerUi; document.querySelectorAll("#mk-files [data-mk]").forEach(el => { el.onchange = makerUi; });
    $("mk-rules").onclick = makerRules; $("mk-ok").onclick = exportMaker; $("mk-cancel").onclick = () => { $("maker-modal").hidden = true; };
    panelUi.init();
    $("ex-step").onclick = () => { list.hidden = true; exportStep(); };
    $("ex-kicad").onclick = () => { list.hidden = true; exportKicad(); };
    $("ex-mcad").onclick = () => { list.hidden = true; exportMcad(); }; $("ex-mcad-zip").onclick = () => { list.hidden = true; exportMcadZip(); }; $("th-export").onclick = () => exportMcad();
    $("btn-3d").onclick = () => ($("view3d").hidden ? open3D() : close3D());
    $("v3-close").onclick = close3D; $("v3-step").onclick = exportStep;
    $("v3-png").onclick = () => { if (!viewer) return; png3D().then(url => { const a = document.createElement("a"); a.href = url; a.download = baseName() + (TH.on ? "-thermal.png" : "-3d.png"); a.click(); msg("Saved " + a.download); }); };
    $("v3-thermal").onclick = () => thermal();
    $("th-amb").onchange = () => { const v = parseFloat($("th-amb").value); if (isFinite(v)) thermalSet("ambient", Math.max(-20, Math.min(90, v))); };
    $("th-enc").onchange = () => thermalSet("enclosure", $("th-enc").value);
    $("th-ori").onchange = () => thermalSet("orient", $("th-ori").value);
    $("th-point").onchange = () => thermalSet("point", $("th-point").value);
    $("th-blend").oninput = () => { TH.blend = +$("th-blend").value; clearTimeout(v3Timer); v3Timer = setTimeout(() => build3D(false), 120); };
    $("gl3d").addEventListener("mousemove", thermalCard); $("gl3d").addEventListener("mouseleave", () => { $("th-card").hidden = true; });
    document.querySelectorAll("[data-view]").forEach(b => { b.onclick = () => viewer && viewer.view(b.dataset.view); });
    ["v3-parts", "v3-tubes"].forEach(id => { $(id).onchange = () => build3D(false); });
    window.addEventListener("resize", () => { if (viewer && !$("view3d").hidden) viewer.draw(); });
    $("ex-pdf").onclick = () => { list.hidden = true; exportPdf("print"); };
    $("ex-toner").onclick = () => { list.hidden = true; exportPdf("toner"); };
    $("ex-print").onclick = () => { list.hidden = true; openPrint(); };
    document.querySelectorAll("#print-pages [data-pg]").forEach(el => { el.onchange = () => setPrintPages([...document.querySelectorAll("#print-pages [data-pg]:checked")].map(x => x.dataset.pg)); });
    document.querySelectorAll("[data-pset]").forEach(b => { b.onclick = () => setPrintPages(BoardFab.PRINT_SETS[b.dataset.pset]); });
    $("print-ok").onclick = () => runPrint(); $("print-cancel").onclick = () => { $("print-modal").hidden = true; };
    $("print-pdf").onclick = () => { $("print-modal").hidden = true; download(printPages(), baseName() + "-prints.pdf", "application/pdf"); };
    document.querySelectorAll("[data-tab]").forEach(t => { t.onclick = () => { document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("active", x === t)); $("parts").hidden = t.dataset.tab !== "parts"; $("nets").hidden = t.dataset.tab !== "nets"; }; });
    $("ex-json").onclick = () => { list.hidden = true; download(JSON.stringify(S.board, null, 1), baseName() + "-board.json", "application/json"); };
    $("ex-dsn").onclick = () => { list.hidden = true; if (S.model) download(dsnOf().text, baseName() + ".dsn", "text/plain"); };
    $("btn-autoroute").onclick = autoRoute; $("st-stop").onclick = stopRouting; $("btn-nudge").onclick = routeNudge; $("btn-rearrange").onclick = rearrange; $("mi-autoroute").onclick = autoRoute; $("mi-shove").onclick = () => setShove(!S.shoveOn); setShove(S.shoveOn, true); $("btn-unroute").onclick = unroute; $("btn-replicate").onclick = replicateLayout; $("btn-router").onclick = routerSetup;
    $("router-test").onclick = routerTest; $("router-save").onclick = routerSave; $("router-cancel").onclick = () => { $("router-modal").hidden = true; };
    $("router-addr").onkeydown = e => { if (e.key === "Enter") routerSave(); };
    $("router-use-server").onchange = $("router-use-own").onchange = routerWhere;
    $("router-addr").oninput = routerStatusLink;
    $("btn-ses").onclick = () => $("ses-file").click(); $("ses-file").onchange = e => { importSes(e.target.files[0]); e.target.value = ""; };
    routerUi(); pollRouter();
    renderPanels(); fit(); hello();
  }
  window.BoardApp = { panel: panelUi, replicateLayout, addMeander, viaFence, routePartner, lengthTarget, cons, dimui, sketch, applyOutline, toggleMount, exportKicad, autoRoute, rearrange, routeNudge, unroute, clearStale, router, open3D, close3D, thermal, thermalResult: () => TH.res, mcadPack, exportMcad, exportMcadZip, thermal2d, thermalCheck: () => { clearTimeout(thTimer); thermalNow(); return TH.chk; }, exportStep, viewer: () => viewer, preview: () => pv, state: S, analyse, commit, groundPlane, highlightNet, selectConnected, exportGerber, openMaker, makerFiles: () => BoardMaker.makerFiles(S.board, S.model, { ...makerOpts(), meta: fabMeta(), fills: S.fills }), makerCheck: () => mkCheck, exportPdf, openPrint, runPrint, setPrintPages, printPages, printSel: () => printSel.slice(), fabFiles: () => BoardFab.fabFiles(S.board, S.model, S.fills, fabMeta()), routeCheck, syncNow, fit, fitSheet, sheetPlace, setSheet, lockSheet, onSheet, moveOnSheet, centreOnSheet, snapPoint, setTool, setLayer, undo, redo, svgDoc, openRules, openSetup, toWorld, toScreen: (x, y) => [x * S.view.scale + S.view.ox, y * S.view.scale + S.view.oy] };
  const boot = () => { init(); early.splice(0).forEach(e => bc.onmessage(e)); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
