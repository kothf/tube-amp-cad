/* =============================================================================
   TUBE AMP CAD — schematic editor + live simulation
   Depends on: tube-db.js, sim-engine.js, cad-components.js
   ============================================================================= */
(function () {
  "use strict";
  const { LIB, DRAW, COL, parseEng, fmtEng, tubeByName, tubeKind } = CadLib;
  const GRID = 10;
  const STORAGE_KEY = "tubecad_circuit_v2";
  let storeWarned = false;                    // the browser's storage refused the circuit, and the user was told
  const OWN_KEY = "tubecad_own_circuit";     // sessionStorage: this tab's circuit, when another tab's is the stored one
  const FILE_KEY = "tubecad_file_v1";        // the open file's name and whether it had unsaved changes (for a reload)
  let clean = null;                          // the circuit and board as last opened or saved (showFile)
  const CHANNEL = "tube_cad_v2";
  // cache-busting version from this script's own URL (?v=...), passed on to the worker
  const VERSION = (document.currentScript && document.currentScript.src.split("?")[1]) ? "?" + document.currentScript.src.split("?")[1] : "";
  const snap = v => Math.round(v / GRID) * GRID;
  const key = (x, y) => x + "," + y;

  // File ▾ → Revisions… (cad-rev-dialog.js), made in init()
  let revisions = null, autosave = null;

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const S = {
    comps: [], wires: [],
    sel: { comps: new Set(), wires: new Set() },
    view: { scale: 1, ox: 0, oy: 0 },
    tool: "select",
    placing: null,        // { type, params, rot }
    wiring: null,         // { x, y } last committed point
    busing: null,         // the bus being drawn (Bus tool): { segs: [[x1, y1, x2, y2]], x, y, hFirst }
    unfold: null,         // Take a signal from a bus: { bus, name, x, y } (the point on the bus the wire starts from)
    drag: null,
    mouse: { sx: 0, sy: 0, wx: 0, wy: 0 },
    spaceDown: false,
    history: [], hIndex: -1,
    topo: null,
    sim: { seq: 0, busy: false, pending: false, result: null, netlist: null, nodeOfPin: null, error: null, at: 0 },
    showVolts: true,
    showAmps: true,
    hover: null,
    probe: { hover: null, pin: null },   // voltmeter probe: target under the pointer, and the one clicked down
    clipboard: null,
    blocks: [],           // reusable blocks (cad-blocks.js); their copies' parts carry c.block
    placingBlock: null,   // the block whose copy follows the pointer
    idCounter: 1
  };

  let canvas, ctx, dpr = 1, renderQueued = false;
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;

  // ---------------------------------------------------------------------------
  // Geometry
  // ---------------------------------------------------------------------------
  function rotPt(x, y, rot) {
    switch (rot & 3) {
      case 1: return [-y, x];
      case 2: return [-x, -y];
      case 3: return [y, -x];
      default: return [x, y];
    }
  }
  let finder = null;   // Ctrl+F, find on the schematic (cad-find.js), made once the page is up
  // Mirror: any part that can be rotated can also be flipped left to right (params.flip),
  // applied before the rotation. Parts added to the library get it automatically; a part
  // that does not rotate mirrors when its definition says so (mirror: true, the oscilloscope).
  const canMirror = type => !!LIB[type] && !LIB[type].noMirror && (!LIB[type].noRotate || !!LIB[type].mirror);
  const flipX = c => (c.params && c.params.flip === "yes" && canMirror(c.type) ? -1 : 1);
  function compPins(c) {
    const f = flipX(c);
    return LIB[c.type].pins(c).map(p => {
      const [x, y] = rotPt(f * p.x, p.y, c.rot);
      return { id: p.id, name: p.name, x: c.x + x, y: c.y + y };
    });
  }
  // pins the drawing marks as left open on purpose (a no-connect X): params.nc, their ids joined by commas
  const ncPins = c => new Set(String((c.params && c.params.nc) || "").split(",").filter(Boolean));
  function setNoConnect(c, pid, on) {
    const set = ncPins(c); if (on) set.add(pid); else set.delete(pid);
    if (set.size) c.params.nc = [...set].join(","); else delete c.params.nc;
  }
  // a net label at the end of a wire (or on a bare pin) whose name is on the sheet again: the way
  // its arrow points (away from the wire); null: the name alone, over the wire it names
  function breakDir(c) {
    if (c.type !== "netlabel" || c.id === undefined || c.id === "ghost" || c.id === "preview") return null;
    const n = String(c.params.name || "").trim().toUpperCase();
    if (!n || !S.comps.some(k => k !== c && k.type === "netlabel" && String(k.params.name || "").trim().toUpperCase() === n)) return null;
    let dir = null, ends = 0;
    for (const w of S.wires) {
      const a = w.x1 === c.x && w.y1 === c.y, b = w.x2 === c.x && w.y2 === c.y;
      if (a || b) { if (ends++) return null; const dx = a ? w.x1 - w.x2 : w.x2 - w.x1, dy = a ? w.y1 - w.y2 : w.y2 - w.y1; dir = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 2) : dy > 0 ? 1 : 3; } else if (onSegInterior(w, c.x, c.y)) return null;
    }
    if (ends) return dir;
    // right on a part's pin: away from the part
    for (const k of S.comps) {
      if (k.type === "netlabel" || Math.abs(k.x - c.x) > 600 || Math.abs(k.y - c.y) > 600 || !compPins(k).some(p => p.x === c.x && p.y === c.y)) continue;
      const b = compBBox(k), out = [b.x2 - c.x, b.y2 - c.y, c.x - b.x1, c.y - b.y1];
      return out.indexOf(Math.min(...out));
    }
    return c.rot & 3;
  }
  // the way a sheet connector points (0 right, 1 down, 2 left, 3 up)
  const connDir = c => ((c.rot & 3) + (flipX(c) < 0 ? 2 * ((c.rot & 1) ? 0 : 1) : 0)) & 3;
  function compBBox(c) {
    if (c.type === "netlabel" || c.type === "offsheet") { const d = c.type === "offsheet" ? connDir(c) : breakDir(c); if (d !== null) { const f = CadLib.netEnd(c.params.name, d).box; return { x1: c.x + f[0] - 2, y1: c.y + f[1] - 2, x2: c.x + f[2] + 2, y2: c.y + f[3] + 2 }; } }
    let b = typeof LIB[c.type].bbox === "function" ? LIB[c.type].bbox(c) : LIB[c.type].bbox;
    if (flipX(c) < 0) b = [-b[2], b[1], -b[0], b[3]];
    const a = rotPt(b[0], b[1], c.rot), d = rotPt(b[2], b[3], c.rot);
    return { x1: c.x + Math.min(a[0], d[0]), y1: c.y + Math.min(a[1], d[1]), x2: c.x + Math.max(a[0], d[0]), y2: c.y + Math.max(a[1], d[1]) };
  }
  const isH = w => w.y1 === w.y2;
  function onSegInterior(w, x, y) {
    if (isH(w)) return y === w.y1 && x > Math.min(w.x1, w.x2) && x < Math.max(w.x1, w.x2);
    return x === w.x1 && y > Math.min(w.y1, w.y2) && y < Math.max(w.y1, w.y2);
  }
  function distToSeg(px, py, w) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - w.x1) * dx + (py - w.y1) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (w.x1 + t * dx), py - (w.y1 + t * dy));
  }
  const newId = p => p + (S.idCounter++) + "_" + Math.floor(Math.random() * 1e4);

  // ---------------------------------------------------------------------------
  // Topology: nets from coincident points
  // ---------------------------------------------------------------------------
  function computeTopology(comps = S.comps, wires = S.wires) {
    const parent = new Map();
    const find = k => { if (!parent.has(k)) parent.set(k, k); let r = k; while (parent.get(r) !== r) r = parent.get(r); let c = k; while (parent.get(c) !== r) { const n = parent.get(c); parent.set(c, r); c = n; } return r; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
    const degree = new Map(), pinAt = new Map();
    const bump = k => degree.set(k, (degree.get(k) || 0) + 1);
    wires.forEach(w => { const a = key(w.x1, w.y1), b = key(w.x2, w.y2); union(a, b); bump(a); bump(b); });
    comps.forEach(c => compPins(c).forEach(p => { const k = key(p.x, p.y); find(k); bump(k); if (!pinAt.has(k)) pinAt.set(k, []); pinAt.get(k).push({ c, p }); }));
    let groundRoot = null;
    comps.forEach(c => { if (c.type === "ground") { const p = compPins(c)[0]; const r = find(key(p.x, p.y)); if (groundRoot === null) groundRoot = r; else union(r, groundRoot); } });
    // no ground symbol, but a board fed from its USB socket: the USB cable's ground is the circuit's (a lone
    // board with its sketch runs as it stands, as it does on a desk)
    let boardGround = false;
    if (groundRoot === null && window.McuBoards) comps.forEach(c => {
      if (c.type !== "mcu") return; const B = window.McuBoards.get(c.params.board); if (!B.power || !B.power.usb || c.params.power === "ext") return;
      compPins(c).forEach(p => { if (!/^GND/.test(p.id)) return; boardGround = true; const r = find(key(p.x, p.y)); if (groundRoot === null) groundRoot = r; else union(r, groundRoot); });
    });
    // sheet connectors and power rails with the same name are one net (as if wired)
    const byName = new Map();
    comps.forEach(c => { if (c.type !== "offsheet" && c.type !== "rail") return; const n = connName(c); if (!n) return; const r = find(key(c.x, c.y)); if (byName.has(n)) union(r, byName.get(n)); else byName.set(n, r); });
    // net labels: the same name on the same sheet is one net (labelScope: the frame it lies in)
    const frs = comps.filter(c => c.type === "frame").map(f => compBBox(f));
    const byLabel = new Map(), labelKey = new Map(), labelCount = new Map();
    comps.forEach(c => {
      if (c.type !== "netlabel") return; const n = connName(c); if (!n) return;
      const k = labelScope(c, frs) + "\u0001" + n, r = find(key(c.x, c.y));
      labelKey.set(c.id, k); labelCount.set(k, (labelCount.get(k) || 0) + 1);
      if (byLabel.has(k)) union(r, byLabel.get(k)); else byLabel.set(k, r);
    });
    // hierarchy (cad-hier.js): a sheet's port joins the pin of its name on that instance's sheet symbol
    const byPort = (k, r) => { if (byName.has(k)) union(r, byName.get(k)); else byName.set(k, r); };
    // a port or pin with a bus's name (D[0..7]) carries each member: the member's net label on the
    // port's sheet joins the one on the symbol's sheet (a member with no label there yet is held by name)
    const labelNode = (pt, m) => { const k = labelScope(pt, frs) + "\u0001" + String(m).toUpperCase(); if (!byLabel.has(k)) byLabel.set(k, find("\u0002" + k)); return byLabel.get(k); };
    const members = n => (CadLib.isBusName(n) ? CadLib.busMembers(n) : []);
    comps.forEach(c => {
      if (c.type === "hport" && c.block) {
        const n = connName(c); if (!n) return;
        byPort("\u0001" + c.block.i + "\u0001" + n, find(key(c.x, c.y)));
        members(c.params.name).forEach(m => byPort("\u0001" + c.block.i + "\u0001\u0002" + m.toUpperCase(), labelNode(c, m)));
      } else if (c.type === "sheetsym" && c.params.inst) compPins(c).forEach(p => {
        byPort("\u0001" + c.params.inst + "\u0001" + String(p.id).trim().toUpperCase(), find(key(p.x, p.y)));
        members(p.id).forEach(m => byPort("\u0001" + c.params.inst + "\u0001\u0002" + m.toUpperCase(), labelNode(p, m)));
      });
    });
    if (groundRoot !== null) groundRoot = find(groundRoot);
    const netOfRoot = new Map();
    let next = 1;
    if (groundRoot !== null) netOfRoot.set(groundRoot, 0);
    const netOfKey = k => { const r = find(k); if (!netOfRoot.has(r)) netOfRoot.set(r, next++); return netOfRoot.get(r); };
    const pinNet = new Map();
    comps.forEach(c => compPins(c).forEach(p => pinNet.set(c.id + ":" + p.id, netOfKey(key(p.x, p.y)))));
    const wireNet = new Map();
    wires.forEach(w => wireNet.set(w.id, netOfKey(key(w.x1, w.y1))));
    // connection count per pin (other things touching it)
    const pinConnected = new Map();
    comps.forEach(c => compPins(c).forEach(p => pinConnected.set(c.id + ":" + p.id, (degree.get(key(p.x, p.y)) || 0) > 1)));
    const junctions = [];
    const pinAtLabels = k => (pinAt.get(k) || []).filter(q => q.c.type === "netlabel").length;
    // (a name on a wire is no joint: no dot for it)
    degree.forEach((d, k) => { if (d >= 3 && d - pinAtLabels(k) >= 3) { const [x, y] = k.split(",").map(Number); junctions.push({ x, y }); } });
    return { pinNet, wireNet, nodeCount: next, hasGround: groundRoot !== null, boardGround, pinConnected, junctions, degree, pinAt, labelKey, labelCount };
  }
  function topo() { if (!S.topo) S.topo = computeTopology(); return S.topo; }
  // the connections of a design as File › Save writes it (a revision): "partId:pinId" → net number,
  // and each pin's name, for Compare (cad-revisions.js compares which pins share a net, not wires)
  function netsOf(d) {
    const comps = (d && d.comps || []).filter(c => LIB[c.type]).map(c => Object.assign({}, c, { params: Object.assign({}, LIB[c.type].defaults, c.params) }));
    const T = computeTopology(comps, (d && d.wires) || []), pins = new Map();
    comps.forEach(c => { try { LIB[c.type].pins(c).forEach(p => pins.set(c.id + ":" + p.id, p.name || String(p.id))); } catch (e) { /* a part that cannot say */ } });
    return { net: T.pinNet, pins };
  }
  const connName = c => String(c.params.name || "").trim().toUpperCase();
  // the sheet a net label names its net on: the frame its point lies in (the first, when frames
  // overlap), or "" on a circuit without frames; frs: the frames' boxes
  function labelScope(c, frs) {
    const i = frs.findIndex(b => c.x >= b.x1 && c.x <= b.x2 && c.y >= b.y1 && c.y <= b.y2);
    return i < 0 ? "" : String(i);
  }
  // the name a net goes by: GND, its sheet connector's or power rail's name, else its net label's, else ""
  function netName(net, T) {
    if (net === undefined || net === null) return "";
    if (net === 0 && T.hasGround) return "GND";
    let lab = "";
    for (const c of S.comps) {
      if (c.type !== "offsheet" && c.type !== "rail" && c.type !== "netlabel") continue;
      const n = String(c.params.name || "").trim(); if (!n || T.pinNet.get(c.id + ":1") !== net) continue;
      if (c.type !== "netlabel") return n; if (!lab) lab = n;
    }
    return lab;
  }

  // ---------------------------------------------------------------------------
  // Sheets: every drawing frame is a sheet, numbered left to right, then top to bottom
  // ---------------------------------------------------------------------------
  function frames() { return S.comps.filter(c => c.type === "frame").sort((a, b) => (a.y - b.y > 200 ? 1 : b.y - a.y > 200 ? -1 : a.x - b.x)); }
  // the sheet number shown in a frame: its "Sheet" field ("2/3" -> 2), else its position
  function sheetNo(f, list) { const m = /^\s*(\d+)/.exec(f.params.sheet || ""); return m ? m[1] : String((list || frames()).indexOf(f) + 1); }
  // keep automatic sheet fields ("1/1", "2/3", empty) numbered as frames are added or removed
  function numberSheets() {
    const list = frames();
    if (list.every(f => !f.params.sheet || /^\d+\/\d+$/.test(f.params.sheet))) list.forEach((f, i) => { f.params.sheet = `${i + 1}/${list.length}`; });
  }
  // sheet and reference-grid zone of a point, e.g. "2/B7" (IEC 61082-1 cross-reference)
  function zoneOf(x, y) {
    const list = frames();
    for (const f of list) {
      const g = CadLib.sheetGeom(f), lx = x - f.x, ly = y - f.y;
      if (lx < 0 || ly < 0 || lx > g.W || ly > g.H) continue;
      const col = Math.min(g.cols, Math.max(1, Math.floor((lx - g.fx1) / ((g.fx2 - g.fx1) / g.cols)) + 1));
      const row = Math.min(g.rows, Math.max(1, Math.floor((ly - g.fy1) / ((g.fy2 - g.fy1) / g.rows)) + 1));
      return { frame: f, text: (list.length > 1 ? sheetNo(f, list) + "/" : "") + "ABCDEFGHJKLMNPRSTUVWXYZ"[row - 1] + col };
    }
    return null;
  }
  // zone references written short: one row letter per group, its columns after it
  // ("B2, A3, A5, B5, B8" → "A3,5 B2,5,8"; on several sheets "2/A3,5")
  function refText(refs) {
    const groups = new Map();
    refs.forEach(t => { const m = /^(?:(\d+)\/)?([A-Z])(\d+)$/.exec(t); const k = m ? `${m[1] || ""}|${m[2]}` : `|${t}`; if (!groups.has(k)) groups.set(k, []); if (m) groups.get(k).push(+m[3]); });
    return [...groups.entries()].sort(([a], [b]) => { const [sa, ra] = a.split("|"), [sb, rb] = b.split("|"); return (+sa || 0) - (+sb || 0) || ra.localeCompare(rb); })
      .map(([k, cols]) => { const [sh, row] = k.split("|"); return (sh ? sh + "/" : "") + row + cols.sort((a, b) => a - b).join(","); }).join(" ");
  }
  // where the partners of a sheet connector are (connectors and power rails of its name)
  // away: only those on other sheets, which the drawing names under the connector
  function connRefs(c, away) {
    const n = connName(c), at = away ? (zoneOf(c.x, c.y) || {}).frame : null;
    return S.comps.filter(k => k !== c && (k.type === "offsheet" || k.type === "rail") && connName(k) === n).map(k => zoneOf(k.x, k.y)).filter(z => z && (!away || z.frame !== at)).map(z => z.text)
      .filter((t, i, a) => a.indexOf(t) === i);
  }

  // ---------------------------------------------------------------------------
  // Wire normalisation: split at T-junctions / pins, merge straight runs
  // ---------------------------------------------------------------------------
  function normalizeWires() {
    let wires = S.wires.filter(w => w.x1 !== w.x2 || w.y1 !== w.y2);
    // de-duplicate
    const seen = new Set();
    wires = wires.filter(w => { const a = key(w.x1, w.y1), b = key(w.x2, w.y2); const k = a < b ? a + "|" + b : b + "|" + a; if (seen.has(k)) return false; seen.add(k); return true; });
    // split wires where an endpoint or a pin lies on their interior
    // (the points by their row and column, so a big sheet does not try every point on every wire)
    const rows = new Map(), cols = new Map(), mark = (x, y) => { if (!rows.has(y)) rows.set(y, new Set()); rows.get(y).add(x); if (!cols.has(x)) cols.set(x, new Set()); cols.get(x).add(y); };
    wires.forEach(w => { mark(w.x1, w.y1); mark(w.x2, w.y2); });
    S.comps.forEach(c => compPins(c).forEach(p => mark(p.x, p.y)));
    const cut = [];
    wires.forEach(w => {
      const h = isH(w), a = h ? w.x1 : w.y1, b = h ? w.x2 : w.y2, lo = Math.min(a, b), hi = Math.max(a, b), on = [];
      ((h ? rows.get(w.y1) : cols.get(w.x1)) || []).forEach(v => { if (v > lo && v < hi) on.push(v); });
      if (!on.length) { cut.push(w); return; }
      on.sort((p, q) => (a < b ? p - q : q - p));
      const pt = v => (h ? [v, w.y1] : [w.x1, v]);
      let from = [w.x1, w.y1];
      [...on.map(pt), [w.x2, w.y2]].forEach((to, i) => {
        const part = { id: i ? newId("w") : w.id, x1: from[0], y1: from[1], x2: to[0], y2: to[1] };
        if (i && S.sel.wires.has(w.id)) S.sel.wires.add(part.id);
        cut.push(part); from = to;
      });
    });
    wires = cut;
    let changed = true;
    // merge collinear pairs meeting at a point with exactly two wire ends and no pin
    const pinKeys = new Set();
    S.comps.forEach(c => compPins(c).forEach(p => pinKeys.add(key(p.x, p.y))));
    changed = true;
    while (changed) {
      changed = false;
      const ends = new Map();
      wires.forEach((w, i) => { [[w.x1, w.y1], [w.x2, w.y2]].forEach(([x, y]) => { const k = key(x, y); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); }); });
      for (const [k, list] of ends) {
        if (list.length !== 2 || pinKeys.has(k)) continue;
        const a = wires[list[0]], b = wires[list[1]];
        if (a === b || isH(a) !== isH(b)) continue;
        const [x, y] = k.split(",").map(Number);
        const fa = (a.x1 === x && a.y1 === y) ? [a.x2, a.y2] : [a.x1, a.y1];
        const fb = (b.x1 === x && b.y1 === y) ? [b.x2, b.y2] : [b.x1, b.y1];
        const merged = { id: a.id, x1: fa[0], y1: fa[1], x2: fb[0], y2: fb[1] };
        if (S.sel.wires.has(b.id)) S.sel.wires.add(a.id);
        wires = wires.filter(w => w !== a && w !== b);
        wires.push(merged);
        changed = true;
        break;
      }
    }
    S.wires = wires;
    S.sel.wires.forEach(id => { if (!wires.some(w => w.id === id)) S.sel.wires.delete(id); });
  }

  // ---------------------------------------------------------------------------
  // History / persistence
  // ---------------------------------------------------------------------------
  function snapshot() { return JSON.stringify(Object.assign({ comps: S.comps, wires: S.wires }, S.blocks.length ? { blocks: S.blocks } : {})); }
  function restore(json) {
    const d = JSON.parse(json);
    S.comps = d.comps || []; S.wires = d.wires || []; S.blocks = d.blocks || [];
    S.sel.comps.clear(); S.sel.wires.clear();
    circuitChanged(false);
  }
  function commit() {
    normalizeWires();
    // a part number the app knows: the real part (package, size) is saved with the circuit (mpn.js)
    if (window.PartNo) S.comps.forEach(c => PartNo.keep(c));
    // a value edited on one copy of a block goes to every copy
    blocks.beforeCommit();
    // hierarchical sheets: the instance changed goes to the others, new symbols get their sheets
    if (hier.beforeCommit()) normalizeWires();   // the symbols' pins (new or moved) split the wires they stand on
    numberSheets();
    S.history = S.history.slice(0, S.hIndex + 1);
    S.history.push(snapshot());
    if (S.history.length > 150) S.history.shift();
    S.hIndex = S.history.length - 1;
    circuitChanged(true);
  }
  function undo() { if (S.hIndex > 0) { S.hIndex--; restore(S.history[S.hIndex]); } }
  function redo() { if (S.hIndex < S.history.length - 1) { S.hIndex++; restore(S.history[S.hIndex]); } }
  const storedCircuit = () => `{"version":${FILE_VERSION},` + snapshot().slice(1);
  function circuitChanged() {
    S.topo = null;
    if (revisions) revisions.changed();
    if (autosave) autosave.changed();
    scheduleBoardNetlist();
    updateSheetNav();
    if (S.trans && !S.trans.stale && !S.trans.running) { S.trans.stale = true; if (channel) channel.postMessage(transientMessage()); }
    tolerance.changed();
    power.changed();
    transient.changed();
    if (mcu) mcu.changed();
    noise.changed();
    rf.changed();
    listen.changed();
    sweep.changed();
    tune.changed();
    animChanged();
    try { localStorage.setItem(STORAGE_KEY, storedCircuit()); storeWarned = false; }
    catch (e) { if (!storeWarned) { storeWarned = true; setStatus("warn", "Browser storage is full or blocked: this circuit will not be here after a reload. Save it to a file (Ctrl+S)", null, 8000); } }
    circuitStored();   // and its own board with it
    showFile();
    scheduleSim();
    updateInspector();
    render();
  }

  // ---------------------------------------------------------------------------
  // Components
  // ---------------------------------------------------------------------------
  function nextLabel(prefix) {
    let n = 0;
    S.comps.forEach(c => { const m = c.label && c.label.match(new RegExp("^" + prefix + "(\\d+)(?:\\.\\d+)?$")); if (m) n = Math.max(n, +m[1]); });
    return prefix + (n + 1);
  }
  function makeComp(type, params, x, y, rot) {
    const def = LIB[type];
    const c = { id: newId("c"), type, x: snap(x), y: snap(y), rot: def.noRotate ? 0 : (rot || 0), params: Object.assign({}, def.defaults, def.newDefaults || {}, CadSettings.partDefaults(type, params), params || {}) };
    if (type === "tube") {
      const t = tubeByName(c.params.tube);
      c.params.connection = tubeKind(t) === "pentode" ? "pentode" : "triode";
    }
    c.label = def.noLabel ? "" : nextLabel(def.prefixFor ? def.prefixFor(c) : def.prefix);
    return c;
  }

  // ---------------------------------------------------------------------------
  // Netlist + simulation
  // ---------------------------------------------------------------------------
  // the engine's workers, one per processor core, shared by every calculation (sim-pool.js)
  const pool = SimPool("sim-worker.js" + VERSION);
  let simJob = null, simTimer = null;
  // "live" runs after every edit within a short time budget; "full" runs until
  // the periodic steady state is reached (slow supplies need seconds of solver time)
  const RUN_OPTIONS = { live: { budgetMs: 2500 }, full: { budgetMs: 120000, maxPeriods: 20000 } };
  const LIVE_KEY = "tubecad_live", LEGEND_KEY = "tubecad_legend";

  // What the CAD reads from the last result: node voltages, currents, power, tube data (cad-results.js)
  const { acDigits, harmonics, netAC, netAvg, netDC, netWave, oneCycle, otDcCurrent, pinCurrent, pinCurrents, pinMap, pinNetOf, sigDevice, sigDiffers, sigPinCurrent, resistorPower, semiData, signalFreq, antennaPower, speakerPower, speakerWave, stats, tubeData, tubeLimits, waveOf, wireCurrents } = CadResults({ S, buildNetlist, compPins, decimate, fmtEng, key, topo, tubeByName, tubeKind });

  // the selection as text, to tell whether it changed
  const selSig = () => [...S.sel.comps].sort().join(",") + "|" + [...S.sel.wires].sort().join(",");
  // The board window or tab, the netlist and board document it shares with the CAD, cross-probing (cad-board-link.js)
  const { boardNetlist, cadId, circuitStored, outStored, fromBoard, restoreBoard, isBoardTab, keepBoard, probeBoard, scheduleBoardNetlist, selectFromBoard, sendBoardNetlist, setBoardTab, showBoard, storeBoard } = CadBoardLink({ S, VERSION, channel, storeCircuit: () => localStorage.setItem(STORAGE_KEY, storedCircuit()), compBBox, compPins, frames, getCanvas: () => canvas, netDC, netWave, pinCurrents, render, resistorPower, selSig, tubeData, showFile, topo, updateInspector, usedCustomTubes });
  // KiCad export: schematic, board and project in one ZIP (cad-kicad.js, kicad-export.js)
  const { exportKicad, kicadFiles, fabZip, openKicad, openKicadDialog, isKicadFile, openLtspice, openLtspiceDialog, isLtspiceFile } = CadKicad({ S, VERSION, baseName, boardNetlist, compBBox, compPins, drawSymbol, frames, setStatus, topo, showBoard, storeBoard, sendBoardNetlist,
    openDesign: (d, what, ask) => openDesign(d, what, ask), setName: n => { setCurFile(null, n); markClean(); } });
  S.showLegend = (() => { try { return localStorage.getItem(LEGEND_KEY) !== "0"; } catch (e) { return true; } })();
  S.sim.live = (() => { try { return localStorage.getItem(LIVE_KEY) !== "0"; } catch (e) { return true; } })();

  // the other units on the sheet of the package a library part's unit belongs to (U1.1 with U1.2, U1.3)
  const packOf = c => String(c.label || "").replace(/\.\d+$/, "");
  const packageUnits = c => S.comps.filter(o => o !== c && o.type === "part" && o.params.lib === c.params.lib && packOf(o) === packOf(c));
  // the board's routed RF nets as lines (BoardHs.rfLines), when the RF tab's Board lines is on; kept while the
  // board and the circuit stay the same
  let rfLineMemo = null;
  function boardLines(T) {
    if (!(S.rf && S.rf.opts && S.rf.opts.boardLines) || !S.board || !window.BoardHs || !window.BoardCore) return [];
    if (rfLineMemo && rfLineMemo.board === S.board && rfLineMemo.T === T) return rfLineMemo.res.lines;
    let res = { lines: [], skipped: [] };
    try { res = BoardHs.rfLines(S.board, boardNetlist()); } catch (e) { console.warn("board lines", e); }
    rfLineMemo = { board: S.board, T, res }; S.rf.boardLines = res;
    return res.lines;
  }
  function buildNetlist() {
    const T = topo();
    let nodeCount = T.nodeCount;
    const alloc = () => nodeCount++;
    const elements = [], railNets = new Set();
    // routed RF tracks as lines (RF tab → Board lines): the far pad's pins move to a node of their own,
    // joined to the near one through a transmission line of the track's length and impedance
    const moved = new Map();
    boardLines(T).forEach(l => {
      const n = T.pinNet.get(l.a[0].comp + ":" + l.a[0].pin);
      if (n === undefined || n === 0 || l.b.some(q => T.pinNet.get(q.comp + ":" + q.pin) !== n)) return;
      const n2 = alloc(); l.b.forEach(q => moved.set(q.comp + ":" + q.pin, n2));
      elements.push({ id: "board#" + l.name, kind: "TLINE", nodes: [n, 0, n2, 0], z0: l.z0, td: l.td, internal: true });
    });
    S.comps.forEach(c => {
      const net = pid => (moved.size && moved.has(c.id + ":" + pid) ? moved.get(c.id + ":" + pid) : T.pinNet.get(c.id + ":" + pid));
      // power rails of one net are one supply: the first of them is its source
      if (c.type === "rail") { if (railNets.has(net("1"))) return; railNets.add(net("1")); }
      if (c.type !== "part" || !((c.params.syms || []).length > 1)) { LIB[c.type].build(c, net, alloc, elements, { wired: pid => !!T.pinConnected.get(c.id + ":" + pid), comps: S.comps, netOf: (q, pid) => T.pinNet.get(q.id + ":" + pid) }); return; }
      // a unit of a package from the user's library: its model may need pins of the package's other units
      const sibs = packageUnits(c);
      LIB.part.build(c, pid => { const k = net(pid); if (k !== undefined) return k; for (const o of sibs) { const q = T.pinNet.get(o.id + ":" + pid); if (q !== undefined) return q; } return undefined; }, alloc, elements, { first: !sibs.some(o => +o.params.unit < +c.params.unit) });
    });
    return { nodeCount, elements };
  }

  // a promise of the simulation's result once nothing is running or waiting to run (null: none)
  const simWaiters = [];
  function whenSimulated() { return new Promise(res => { simWaiters.push(res); setTimeout(flushSimWaiters, 300); }); }
  function flushSimWaiters() {
    if (S.sim.busy || S.sim.pending || simTimer) return;
    simWaiters.splice(0).forEach(res => res(S.sim.result));
  }
  function scheduleSim(delay) {
    clearTimeout(simTimer); simTimer = null;
    if (!S.sim.live) {
      // manual mode: the old result no longer matches the circuit
      if (S.sim.busy) cancelRun();
      S.sim.result = null; S.sim.error = null; S.sim.warnings = [];
      setStatus("idle", hasCircuit() ? "Circuit changed · press Simulate (Ctrl+Enter)" : "Empty sheet");
      broadcast();
      return;
    }
    simTimer = setTimeout(() => { simTimer = null; runSim("live"); }, delay === undefined ? 150 : delay);
  }
  function cancelRun() {
    if (simJob) { simJob.cancel(); simJob = null; }
    S.sim.busy = false; S.sim.pending = false; S.sim.seq++;
    simButton();
  }
  // ▶ Simulate shows how far a run has got: a bar along its bottom edge and the percentage
  // (■ Stop 48 % while a full run can be stopped)
  function simButton() {
    const b = document.getElementById("btn-sim"); if (!b) return;
    const stop = S.sim.busy && S.sim.mode === "full", pct = Math.floor((S.sim.progress || 0) * 100);
    b.textContent = stop ? `■ Stop · ${pct} %` : S.sim.busy ? `▶ Simulate · ${pct} %` : "▶ Simulate";
    b.classList.toggle("active", stop);
    b.classList.toggle("progress", S.sim.busy);
    b.style.setProperty("--progress", (S.sim.busy ? pct : 0) + "%");
  }
  function setLive(on) {
    S.sim.live = on;
    try { localStorage.setItem(LIVE_KEY, on ? "1" : "0"); } catch (e) {}
    const b = document.getElementById("btn-live"); if (b) b.classList.toggle("active", on);
    if (on) scheduleSim(0);
    else if (!S.sim.busy) setStatus("idle", "Live off · edits wait for ▶ Simulate (Ctrl+Enter)");
  }
  function runSim(mode) {
    mode = mode === "full" ? "full" : "live";
    const T = topo();
    if (!hasCircuit()) { S.sim.result = null; S.sim.error = null; setStatus("idle", "Empty sheet"); broadcast(); render(); setTimeout(flushSimWaiters, 0); return; }
    if (!T.hasGround) { S.sim.result = null; S.sim.error = "Add a ground symbol to simulate"; setStatus("warn", S.sim.error); broadcast(); render(); updateInspector(); setTimeout(flushSimWaiters, 0); return; }
    // a value that is none: named, instead of a run that fails or answers for another circuit
    const bad = badValues();
    if (bad.length) {
      cancelRun(); S.sim.result = null; S.sim.error = bad.slice(0, 3).map(b => b.msg).join("; ") + (bad.length > 3 ? `; and ${bad.length - 3} more` : "");
      setStatus("error", S.sim.error); broadcast(); render(); updateInspector(); setTimeout(flushSimWaiters, 0); return;
    }
    if (S.sim.busy) {
      // a full run is long: a new request replaces it; quick runs queue
      if (S.sim.mode === "full" || mode === "full") cancelRun();
      else { S.sim.pending = true; return; }
    }
    const netlist = buildNetlist();
    S.sim.busy = true; S.sim.mode = mode; S.sim.netlist = netlist; S.sim.topoForRun = T;
    const seq = ++S.sim.seq;
    simBusy(mode === "full" ? "Simulating until settled…" : "Simulating…");
    simButton();
    // the animation's frames over one period of the signal generator
    const g = S.comps.find(c => c.type === "siggen"), gf = g ? LIB.siggen.freqOf(g) : 0, options = Object.assign({}, RUN_OPTIONS[mode], gf > 0 ? { frameSpan: 1 / gf } : {});
    // An edit that leaves the circuit electrically as it was (a part moved with its wires, a label, a note,
    // a sticker) builds the very netlist of the last run: its result is the answer, without running again.
    // (A quick run's unsettled result is not taken for a full run.)
    const key = JSON.stringify([netlist, options.frameSpan || 0]), kept = S.sim.kept;
    S.sim.runKey = key;
    if (kept && kept.key === key && (mode === "live" || kept.full)) { setTimeout(() => onSimResult({ seq, result: kept.result }), 0); return; }
    if (pool.ok) simJob = pool.run({ netlist, options }, { urgent: true, onResult: result => { simJob = null; onSimResult({ seq, result }); }, onProgress: progress => onSimProgress({ seq, progress }) });
    else setTimeout(() => onSimResult({ seq, result: TubeSimEngine.simulate(netlist, options) }), 0);
  }
  // the busy text of the running steady-state simulation, with its readiness in percent
  function simBusy(text) { S.sim.busyText = text; S.sim.progress = 0; showBusy(); updatePct(); simButton(); }
  // the status while simulations run: the steady state and the power-on transient may run at once,
  // so both share one line and one bar (the lower readiness), instead of taking turns at it
  function showBusy() {
    const jobs = [];
    if (S.sim.busy) jobs.push([S.sim.busyText.replace(/…$/, ""), S.sim.progress || 0]);
    if (S.trans && S.trans.running) jobs.push([`Power-on transient, first ${fmtEng(S.trans.tStop, "s")}`, S.trans.progress || 0]);
    if (!jobs.length) return false;
    setStatus("busy", jobs.map(([t, p]) => `${t}: ${Math.floor(p * 100)} %`).join(" · "), Math.min(...jobs.map(j => j[1])));
    return true;
  }
  function onSimProgress({ seq, progress }) {
    if (seq !== S.sim.seq || !S.sim.busy) return;
    S.sim.progress = progress;
    showBusy();
    updatePct();
    simButton();
  }
  // the inspector's Operating point and Checks headings carry the readiness while a run is
  // going: the values and warnings under them come from an unfinished simulation
  const simPct = () => S.sim.busy
    ? ` <span class="sim-pct" title="Simulation still running: these values and checks may still change">${Math.floor((S.sim.progress || 0) * 100)} %</span>` : "";
  function updatePct() {
    const els = document.querySelectorAll("#inspector .sim-pct");
    if (!els.length) { if (S.sim.busy) updateInspector(true); return; }
    els.forEach(e => { e.textContent = Math.floor((S.sim.progress || 0) * 100) + " %"; });
  }
  function onSimResult({ seq, result }) {
    if (seq !== S.sim.seq) return;   // a cancelled run
    S.sim.busy = false;
    simButton();
    {
      S.sim.result = result.ok ? result : null;
      if (mcu) mcu.onSim(S.sim.result);
      S.sim.error = result.ok ? null : result.error;
      S.sim.kept = result.ok ? { key: S.sim.runKey, result, full: (S.sim.kept && S.sim.kept.result === result && S.sim.kept.full) || S.sim.mode === "full" || !(result.tran && !result.tran.settled) } : null;
      // the engine names a part by its id: the sheet's label instead (a self-heated transistor's warnings)
      S.sim.warnings = (result.warnings || []).map(w => (/\bc\d+_\d+/.test(w) ? S.comps.reduce((t, c) => t.split(c.id).join(c.label), w) : w));
      S.sim.topo = S.sim.topoForRun;
      detectBias();
      // the BOM's Sim. max column for every part, whether the BOM is open or not
      S.sim.stress = new Map();
      if (result.ok) S.comps.forEach(c => { let st = null; try { st = partStress(c); } catch (e) { st = null; } if (st) S.sim.stress.set(c.id, st); });
      if (result.ok) {
        const tr = result.tran;
        const what = tr && tr.fBase ? `${fmtEng(tr.samples * tr.dt, "s")} window, ${tr.periods ? `${tr.periods} cycles to settle` : `free-running at ${fmtEng(tr.fBase, "Hz")}`}` : "DC operating point";
        const took = result.elapsedMs >= 1000 ? (result.elapsedMs / 1000).toFixed(1) + " s" : result.elapsedMs + " ms";
        // a quick live run that ran out of time continues as a full run in the background
        const more = tr && !tr.settled && S.sim.mode === "live" && S.sim.live && !S.sim.pending;
        if (more) S.sim.warnings = S.sim.warnings.filter(w => !/^Not fully settled/.test(w));
        if (!(S.trans && S.trans.running && showBusy()))   // the power-on transient still runs: its progress stays on the line
          setStatus(S.sim.warnings.length ? "warn" : "ok", `Simulated in ${took} · ${what}` + (result.dcAveraged ? " · DC values averaged over the window" : "") + (S.sim.warnings.length ? " · " + S.sim.warnings[0] : ""));
        if (more) { broadcast(); updateInspector(true); render(); runSim("full"); simBusy("Preliminary result shown · settling fully…"); return; }
      } else {
        // the parts the solver was stuck at, named on the status line and selected on the sheet
        const stuck = (result.stuck && result.stuck.parts || []).map(id => S.comps.find(c => c.id === id)).filter(Boolean);
        if (stuck.length) { S.sel.comps.clear(); S.sel.wires.clear(); stuck.forEach(c => S.sel.comps.add(c.id)); }
        setStatus("error", result.error + (stuck.length ? " · stuck near " + stuck.map(c => c.label || c.type).join(", ") + " (selected)" : ""));
      }
      broadcast();
      updateInspector(true);
      render();
    }
    if (S.sim.pending) { S.sim.pending = false; runSim(); }
    flushSimWaiters();
  }

  // AC animation (View ▾ → Animate): dots for each wire's current, a tint for each node's AC (cad-anim.js)
  const { animData, changed: animChanged, drawAnimDots, drawAnimHud, drawAnimTint, eyeLevel, relayOn, heaterLevel, lampLevel, ledLevel, meterReading, needleLevel, nixieLevel, vfdLevel, setAnim } = CadAnim({ S, buildNetlist, compPins, fmtEng, getCtx: () => ctx, key, netAvg, netDC, pinCurrent, pinMap, sigPinCurrent, pool, render, setStatus, signalFreq, stats, topo, wireCurrents });
  // what a display (part lcd) shows: the last Transient's screen, played back in real time under
  // Animate (the run, then 1.5 s of its last screen, in a loop); else the screen after setup() from
  // the operating point. time drives the cursor blink.
  // What a servo, an encoder or another part with a state of its own did (sim-digital.js partReport): in Run
  // live now, otherwise in the last Transient run of this circuit
  function partState(c) {
    if (S.live && S.live.on && S.live.parts && S.live.parts.has(c.id)) return S.live.parts.get(c.id);
    return S.partsTran && S.partsTran.topo === topo() ? S.partsTran.parts[c.id] || null : null;
  }
  // each servo's supply over a Transient run: its lowest and its highest voltage (the supply sags while it turns)
  // a bus chip's report (sim-chips.js): in Run live now, else from the last Transient run, or from the operating point
  function chipState(c) {
    if (S.live && S.live.on && S.live.disp && S.live.disp.has(c.id)) return S.live.disp.get(c.id);
    const tr = S.lcdTran && S.lcdTran.topo === topo() ? S.lcdTran.disp : null, r = S.sim.result;
    return (tr && tr[c.id]) || (r && r.disp && r.disp[c.id]) || null;
  }
  function servoSupply(r) {
    const out = {}, els = buildNetlist().elements;
    S.comps.forEach(c => {
      if (c.type !== "servo") return;
      const e = els.find(x => x.id === c.id + "#rs"), a = e && r.nodes[e.nodes[0]], b = e && r.nodes[e.nodes[1]];
      if (!e || (!a && !b)) return;
      // only while its horn moves: a run from zero starts with every node at 0 V, and that is no sag
      const tr = (r.parts && r.parts[c.id] && r.parts[c.id].track) || [];
      let lo = Infinity, hi = -Infinity, k = 0;
      for (let i = 0; i < r.t.length; i++) {
        while (k < tr.length - 2 && tr[k + 1][0] <= r.t[i]) k++;
        if (tr.length < 2 || r.t[i] < tr[k][0] || r.t[i] > tr[k + 1][0] || tr[k + 1][1] === tr[k][1]) continue;
        const v = (a ? a[i] : 0) - (b ? b[i] : 0); if (v < lo) lo = v; if (v > hi) hi = v;
      }
      if (hi >= lo) out[c.id] = { lo, hi };
    });
    return out;
  }
  // a servo's horn (degrees): where Run live has it now; under Animate the last Transient run played back in
  // real time (then 1.5 s at its end, in a loop); otherwise where that run left it
  // the motors whose drawing turns with the shaft (c._ang, degrees)
  const SPINNERS = ["dcmotor", "fan", "encmotor", "bldc", "acmotor", "pump"];
  // a shaft's angle under Animate (not in Run live, which has its own): from where the run left it, on at its speed,
  // slowed for the eye (up to 1.5 turns a second; under that as it is)
  function spinAngle(ang, rpm) {
    if (!(S.anim.on && S.anim.since) || (S.live && S.live.on) || !rpm || Math.abs(rpm) < 0.5) return ang;
    const rps = Math.abs(rpm) / 60, vis = rps <= 1 ? rps : 1 + 0.5 * (1 - Math.exp(-(rps - 1) / 20));
    return ang + Math.sign(rpm) * vis * 360 * ((performance.now() - S.anim.since) / 1000);
  }
  // an encoder's knob or shaft under Animate: where its set motion has it (detents or turns), played over and over
  function encoderAnim(c) {
    if (!(S.anim.on && S.anim.since) || (S.live && S.live.on)) return null;
    const p = c.params, n = Math.max(0, +p.count || 0), rate = Math.max(+p.rate || 10, 0.01), t0 = +p.start || 0;
    if (p.motion === "none" || !p.motion || !n) return null;
    const total = p.motion === "both" ? 2 * n : n, span = t0 + total / rate + 1.5, t = ((performance.now() - S.anim.since) / 1000) % span, k = Math.max(0, Math.min(total, (t - t0) * rate));
    return p.motion === "ccw" ? -k : p.motion === "both" ? (k <= n ? k : 2 * n - k) : k;
  }
  function servoLevel(c) {
    const q = partState(c); if (!q) return null;
    if (!(S.live && S.live.on) && S.anim.on && S.anim.since && q.track && q.track.length > 1) {
      const tr = q.track, span = tr[tr.length - 1][0] + 1.5, t = ((performance.now() - S.anim.since) / 1000) % span;
      let k = 0; while (k < tr.length - 2 && tr[k + 1][0] <= t) k++;
      const [t0, a0] = tr[k], [t1, a1] = tr[k + 1];
      return t1 > t0 ? a0 + (a1 - a0) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : a1;
    }
    return q.angle;
  }
  // a buzzer sounds: an active one with its voltage across it, a passive one with a tone on it (Run live: its current)
  function buzzerOn(c) {
    const m = CadLib.buzzerModel(c);
    if (S.live && S.live.on && S.live.leds.has(c.id)) return Math.abs(S.live.leds.get(c.id)) > (m.active ? m.i / 3 : m.c ? 2e-5 : 2e-3);
    if (!S.sim.result) return false;
    const a = netDC(pinNetOf(c, "+")), b = netDC(pinNetOf(c, "-"));
    return m.active && a !== null && b !== null && a - b >= m.vmin;
  }
  function lcdLevel(c, live) {
    const now = performance.now() / 1000, tr = S.lcdTran && S.lcdTran.topo === topo() ? S.lcdTran.disp[c.id] : null;
    if (S.live && S.live.on && S.live.disp && S.live.disp.has(c.id)) return { snap: S.live.disp.get(c.id).final, time: now };
    if (tr) {
      if (live && S.anim.on && S.anim.since && tr.frames && tr.frames.length > 1) {
        const span = tr.frames[tr.frames.length - 1].t + 1.5, t = ((performance.now() - S.anim.since) / 1000) % span;
        return { snap: TubeLcd.frameAt(tr, t), time: t };
      }
      return { snap: tr.final, time: live ? now : 0 };
    }
    const r = S.sim.result, d = r && r.disp && r.disp[c.id];
    return { snap: d ? d.final : null, time: live ? now : 0 };
  }

  function limitRows(c) {
    return tubeLimits(c).filter(o => o.key !== "Vg2k").map(o => kv(o.label, `${o.value} · ${Math.round(o.share * 100)}% of ${o.lim}`, o.share > 1 ? "bad" : o.share > 0.85 ? "warn" : "")).join("");
  }

  // ---------------------------------------------------------------------------
  // Bias detection (bias.js): whether each tube is cathode or fixed biased and the resistance
  // in its grid circuit, for the grid-resistor limit in the checks
  // ---------------------------------------------------------------------------
  S.bias = { tubes: new Map() };
  function detectBias() {
    S.bias.tubes = new Map();
    const r = S.sim.result;
    if (!r || !window.TubeBias || !S.sim.netlist) return;
    TubeBias.detect(S.sim.netlist, r.dc).forEach(d => S.bias.tubes.set(d.tube, d));
  }

  // ---------------------------------------------------------------------------
  // Cross-window broadcast (curve tracer, oscilloscope, spectrum analyzer)
  // ---------------------------------------------------------------------------
  function decimate(a, maxN) {
    if (!a) return null;
    if (a.length <= maxN) return Array.from(a);
    const out = [], step = (a.length - 1) / (maxN - 1);
    for (let i = 0; i < maxN; i++) out.push(a[Math.round(i * step)]);
    return out;
  }
  function scopeChannels(c) {
    const r = S.sim.result;
    if (!r || !r.tran) return null;
    const com = waveOf(c, "COM");
    const T = S.sim.topo || topo();
    const ch = pid => {
      const connected = T.pinConnected.get(c.id + ":" + pid);
      const w = waveOf(c, pid);
      if (!connected || !w || !com) return null;
      const out = new Float32Array(w.length);
      for (let i = 0; i < w.length; i++) out[i] = w[i] - com[i];
      return out;
    };
    return { ch1: ch("CH1"), ch2: ch("CH2"), dt: r.tran.dt };
  }
  // What a tolerance run measures (cad-tolerance.js), from the result in S.sim.result: each tube's
  // Ia, Va and Pa, each transistor's current and dissipation, each speaker's power and each
  // scope channel's AC. max: the rating the runs are counted against.
  function measurements() {
    const out = [], r = S.sim.result;
    if (!r) return out;
    S.comps.forEach(c => {
      const name = desig(c) || c.id;
      if (c.type === "tube") {
        const d = tubeData(c);
        if (!d || d.kind === "rectifier" || !d.dc) return;
        out.push({ key: c.id + ":ia", label: `${name} Ia`, unit: "A", v: d.dc.ia }, { key: c.id + ":va", label: `${name} Va`, unit: "V", v: d.dc.vak, max: d.vaMax },
          { key: c.id + ":pa", label: `${name} Pa`, unit: "W", v: d.metrics ? d.metrics.pAvg : d.dc.vak * d.dc.ia, max: d.paMax });
      } else if (CadLib.isTransistor(c.type)) {
        const d = (r.dc.devices[c.id] || {}).main, bip = !CadLib.isFet(c.type), m = CadLib.semiTable(c.type)[c.params.model];
        if (!d) return;
        out.push({ key: c.id + ":i", label: `${name} ${bip ? "Ic" : "Id"}`, unit: "A", v: Math.abs(bip ? d.ic : d.id), max: m && m.i },
          { key: c.id + ":pd", label: `${name} dissipation`, unit: "W", v: d.pd, max: m && m.p });
      } else if (c.type === "speaker" || c.type === "loadbox") {
        const sp = speakerPower(c);
        if (sp) out.push({ key: c.id + ":p", label: `${name} output`, unit: "W", v: sp.p });
      } else if (c.type === "antenna" && c.params.rx !== "on") {
        const a = antennaPower(c);
        if (a && !a.tran) out.push({ key: c.id + ":p", label: `${name} output`, unit: "W", v: a.p });
      } else if (c.type === "scope") {
        const ch = scopeChannels(c);
        if (ch) ["ch1", "ch2"].forEach(k => { const st = stats(ch[k]); if (st) out.push({ key: c.id + ":" + k, label: `${name} ${k.toUpperCase()} AC`, unit: "Vrms", v: st.rmsAC }); });
      }
    });
    return out;
  }
  // what a revision keeps of the simulation (File ▾ → Revisions…, Performance): the power totals and
  // each tube's, transistor's, speaker's and scope channel's readings, "name (unit)" → number; null
  // when there is no result for the circuit as it is now (not simulated since the last edit)
  function perfMetrics() {
    if (!S.sim.result || S.sim.topo !== S.topo || !S.topo) return null;
    const m = {}, t = powerTotals();
    if (t) {
      if (t.out > 0) m["Output (W)"] = t.out;
      if (t.tubes > 0) m["Tubes dissipation (W)"] = t.tubes;
      if (t.semi > 0) m["Transistors dissipation (W)"] = t.semi;
      if (t.haveSup) m["From DC supplies (W)"] = t.sup;
      if (t.out > 0 && t.haveSup && t.sup > 0) m["Efficiency (%)"] = 100 * t.out / t.sup;
    }
    measurements().forEach(x => { if (Number.isFinite(x.v) && Object.keys(m).length < 40) m[`${x.label} (${x.unit})`] = x.v; });
    return Object.keys(m).length ? m : null;
  }
  // a revision's release package (File ▾ → Revisions…, a milestone): what goes to the fab and to the
  // bench, made from the sheet as it is now: the Gerbers (when the board has parts on it), the BOM
  // and the schematic as PDF. → [{ name, type, data (base64) }]
  function releasePackage() {
    const b64 = bytes => { const u = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes; let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const base = baseName().replace(/[^A-Za-z0-9_.-]+/g, "_").slice(0, 50) || "design", out = [];
    try { const z = fabZip(); if (z) out.push({ name: base + "-gerbers.zip", type: "application/zip", data: b64(z) }); } catch (e) { /* no board to make */ }
    try { out.push({ name: base + "-BOM.csv", type: "text/csv", data: b64(BomLib.toCsv(bomData())) }); } catch (e) { /* no BOM */ }
    try { out.push({ name: base + "-schematic.pdf", type: "application/pdf", data: b64(exportPDF(false)) }); } catch (e) { /* no PDF */ }
    return out;
  }
  // fn() with another run's result in place of the last simulation (synchronous, so nothing sees the swap)
  function withResult(result, netlist, T, fn) {
    const keep = [S.sim.result, S.sim.netlist, S.sim.topo];
    S.sim.result = result; S.sim.netlist = netlist; S.sim.topo = T;
    try { return fn(); } finally { [S.sim.result, S.sim.netlist, S.sim.topo] = keep; }
  }
  function buildSummary() {
    const r = S.sim.result;
    // seq: which run this is, so an instrument window can tell it shows the latest
    const summary = { type: "SIM_RESULT", version: VERSION, board: S.comps.some(c => c.type === "mcu"), seq: S.sim.seq, at: Date.now(), selectedTubeId: lastTubeId, ok: !!r, error: S.sim.error, warnings: S.sim.warnings || [], empty: !S.comps.length, fSig: signalFreq(), tubes: [], transistors: [], scopes: [], speakers: [], customTubes: usedCustomTubes() };
    if (!r) return summary;
    summary.elapsedMs = r.elapsedMs;
    S.comps.forEach(c => {
      if (c.type === "tube") {
        const d = tubeData(c);
        if (d && d.kind !== "rectifier") {
          summary.tubes.push({ id: c.id, label: c.label, tube: d.tube, kind: d.kind, model: d.model, paMax: d.paMax, vaMax: d.vaMax, dc: d.dc, metrics: d.metrics || null,
            traj: d.traj ? oneCycle(d.traj) : null });
        }
      } else if (CadLib.isTransistor(c.type)) {
        const d = semiData(c);
        if (d) summary.transistors.push(d);
      } else if (c.type === "scope") {
        const ch = scopeChannels(c);
        if (ch) summary.scopes.push({ id: c.id, label: c.label, dt: ch.dt, ch1: ch.ch1 ? Array.from(ch.ch1) : null, ch2: ch.ch2 ? Array.from(ch.ch2) : null });
      } else if (c.type === "speaker" || c.type === "loadbox") {
        const sp = speakerPower(c);
        if (sp) summary.speakers.push({ label: c.label, pAvg: sp.p, r: c.type === "loadbox" ? +c.params.z : c.params.r });
      }
    });
    return summary;
  }

  let lastSummary = null;
  function broadcast() {
    lastSummary = buildSummary();
    scheduleBoardNetlist();
    if (channel) { try { channel.postMessage(lastSummary); } catch (e) {} }
  }
  if (channel) channel.onmessage = e => {
    const m = e.data || {};
    if (m.type === "REQUEST_STATE") {
      if (!lastSummary) lastSummary = buildSummary(); lastSummary.selectedTubeId = lastTubeId; channel.postMessage(lastSummary);
      if (S.trans) channel.postMessage(transientMessage());
      if (S.ac.msg) channel.postMessage(acMessage());
      if (S.loop.msg) channel.postMessage(loopMessage());
    }
    // requests from instrument windows are acknowledged at once, so a window can
    // tell a CAD that does not understand them (an older version still open)
    else if (/^(RUN_SIM|RUN_TRANSIENT|STOP_TRANSIENT|RUN_AC|RUN_LOOP)$/.test(m.type)) channel.postMessage({ type: "ACK", req: m.type, id: m.id, version: VERSION });
    // the board of this CAD tab (cad-board-link.js): hello, save (acknowledged there), cross-probing
    if (/^BOARD_(HELLO|SAVE|SELECT|NET)$/.test(m.type) && fromBoard(m) === "saved") renderBom();   // the BOM names the parts made SMD there
    if (m.type === "RUN_SIM") runSim("full");                            // ▶ Simulate in an instrument window
    else if (m.type === "RUN_TRANSIENT") runTransient(m.tStop, m.warmup, m.scenario);
    else if (m.type === "STOP_TRANSIENT") stopTransient();
    else if (m.type === "RUN_AC") runAC(m.gen);
    else if (m.type === "RUN_LOOP") runLoop(m.at, m.reverse);
  };

  // ---------------------------------------------------------------------------
  // Power-on transient for the oscilloscopes and frequency response for the Bode plotter,
  // on workers of their own from the pool, so live runs go on (cad-analysis.js)
  // ---------------------------------------------------------------------------
  const { acMessage, loopMessage, loopPlaces, runAC, runLoop, runTransient, stopTransient, transientMessage } = CadAnalysis({ S, VERSION, buildNetlist, pool, channel, desig, fmtEng, netAC, setStatus, showBusy, topo });

  // ---------------------------------------------------------------------------
  // View transforms
  // ---------------------------------------------------------------------------
  const toWorld = (sx, sy) => ({ x: (sx - S.view.ox) / S.view.scale, y: (sy - S.view.oy) / S.view.scale });
  function zoomAt(sx, sy, factor) {
    const s = Math.min(5, Math.max(0.2, S.view.scale * factor));
    const w = toWorld(sx, sy);
    S.view.scale = s; S.view.ox = sx - w.x * s; S.view.oy = sy - w.y * s;
    updateZoomLabel(); render();
  }
  function fitView() {
    if (!S.comps.length && !S.wires.length) { S.view = { scale: 1, ox: canvas.clientWidth / 2 - 300, oy: canvas.clientHeight / 2 - 200 }; updateZoomLabel(); render(); return; }
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    S.comps.forEach(c => { const b = compBBox(c); x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); });
    S.wires.forEach(w => { x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); });
    const W = canvas.clientWidth, H = canvas.clientHeight, m = 60;
    const s = Math.min(3, Math.max(0.2, Math.min((W - 2 * m) / Math.max(x2 - x1, 1), (H - 2 * m) / Math.max(y2 - y1, 1))));
    S.view.scale = s; S.view.ox = W / 2 - (x1 + x2) / 2 * s; S.view.oy = H / 2 - (y1 + y2) / 2 * s;
    updateZoomLabel(); render();
  }

  // ---------------------------------------------------------------------------
  // Hit testing (world coordinates)
  // ---------------------------------------------------------------------------
  function hitPin(x, y) {
    const r = Math.max(5, 7 / S.view.scale);
    for (let i = S.comps.length - 1; i >= 0; i--) {
      const c = S.comps[i];
      for (const p of compPins(c)) if (Math.hypot(p.x - x, p.y - y) <= r) return { c, p };
    }
    return null;
  }
  function hitComp(x, y) {
    for (let i = S.comps.length - 1; i >= 0; i--) {
      const c = S.comps[i], def = LIB[c.type];
      if (def.hit) { if (def.hit(c, x, y)) return c; continue; }
      const b = compBBox(c);
      if (x >= b.x1 - 2 && x <= b.x2 + 2 && y >= b.y1 - 2 && y <= b.y2 + 2) return c;
    }
    return null;
  }
  function hitWire(x, y) {
    const tol = Math.max(3, 6 / S.view.scale);
    let best = null, bd = Infinity;
    S.wires.forEach(w => { const d = distToSeg(x, y, w); if (d <= tol && d < bd) { bd = d; best = w; } });
    return best;
  }

  // ---------------------------------------------------------------------------
  // Editing operations
  // ---------------------------------------------------------------------------
  function addSegment(x1, y1, x2, y2) {
    if (x1 === x2 && y1 === y2) return;
    S.wires.push({ id: newId("w"), x1, y1, x2, y2 });
  }
  // L-shaped route from a to b; horizontal first when |dx| >= |dy|
  function lRoute(ax, ay, bx, by, hFirst) {
    if (ax === bx || ay === by) return [[ax, ay, bx, by]];
    return hFirst ? [[ax, ay, bx, ay], [bx, ay, bx, by]] : [[ax, ay, ax, by], [ax, by, bx, by]];
  }
  function isConnectionPoint(x, y) {
    if (S.wires.some(w => (w.x1 === x && w.y1 === y) || (w.x2 === x && w.y2 === y) || onSegInterior(w, x, y))) return true;
    if (busAt(x, y)) return true;   // a wire may end on a bus (its entry is drawn)
    return S.comps.some(c => compPins(c).some(p => p.x === x && p.y === y));
  }
  // a sheet frame is locked unless unlocked in its inspector (older files have no setting: locked)
  // (a hierarchical sheet's frame always: its symbol is what moves or deletes it)
  const isLocked = c => c.type === "frame" && (c.params.locked !== "no" || !!c.sheetOf);
  const lockedNote = () => setStatus("warn", "The sheet frame is locked: select it and set Position to Unlocked in the inspector to move or delete it.");
  function deleteSelection() {
    if (!S.sel.comps.size && !S.sel.wires.size) return;
    // locked frames stay (and stay selected); everything else selected goes
    const keep = new Set(S.comps.filter(c => S.sel.comps.has(c.id) && isLocked(c)).map(c => c.id));
    if (keep.size) lockedNote();
    if (keep.size === S.sel.comps.size && !S.sel.wires.size) return;
    S.comps = S.comps.filter(c => !S.sel.comps.has(c.id) || keep.has(c.id));
    S.wires = S.wires.filter(w => !S.sel.wires.has(w.id));
    S.sel.comps = keep; S.sel.wires.clear();
    commit();
  }
  function mirrorSelection() {
    if (S.placing) { if (canMirror(S.placing.type)) { S.placing.params = Object.assign({}, S.placing.params, { flip: S.placing.params && S.placing.params.flip === "yes" ? "no" : "yes" }); render(); } return; }
    if (isGroup()) { if (!S.drag && turnGroup(true)) commit(); return; }
    let any = false;
    S.comps.forEach(c => { if (S.sel.comps.has(c.id) && canMirror(c.type)) { c.params.flip = c.params.flip === "yes" ? "no" : "yes"; any = true; } });
    if (any) commit();
  }
  // A group (two or more parts, or parts with wires) turns or mirrors as one drawing about its
  // middle, snapped to the grid: the parts swing round with their wires, and wires running from
  // the group to parts left out keep their ends on the pins (an L where they no longer line up)
  const isGroup = () => S.sel.comps.size + S.sel.wires.size > 1;
  function followWires(wires0, pinMove, T) {
    const out = [];
    wires0.forEach(w => {
      const selW = S.sel.wires.has(w.id);
      const m1 = selW ? T(w.x1, w.y1) : pinMove.get(key(w.x1, w.y1)), m2 = selW ? T(w.x2, w.y2) : pinMove.get(key(w.x2, w.y2));
      if (m1 && m2) { out.push({ id: w.id, x1: m1[0], y1: m1[1], x2: m2[0], y2: m2[1] }); return; }
      if (!m1 && !m2) { out.push(w); return; }
      const F = m1 ? [w.x2, w.y2] : [w.x1, w.y1], E = m1 || m2;
      if (F[0] === E[0] || F[1] === E[1]) { out.push({ id: w.id, x1: F[0], y1: F[1], x2: E[0], y2: E[1] }); return; }
      const corner = isH(w) ? [E[0], F[1]] : [F[0], E[1]];
      out.push({ id: w.id, x1: F[0], y1: F[1], x2: corner[0], y2: corner[1] });
      out.push({ id: w.id + "_j", x1: corner[0], y1: corner[1], x2: E[0], y2: E[1] });
    });
    return out.filter(x => x.x1 !== x.x2 || x.y1 !== x.y2);
  }
  function turnGroup(mirror) {
    const comps = S.comps.filter(c => S.sel.comps.has(c.id) && !isLocked(c)), wires = S.wires.filter(w => S.sel.wires.has(w.id));
    if (!comps.length && !wires.length) return false;
    const xs = [], ys = [];
    comps.forEach(c => { const b = compBBox(c); xs.push(b.x1, b.x2); ys.push(b.y1, b.y2); });
    wires.forEach(w => { xs.push(w.x1, w.x2); ys.push(w.y1, w.y2); });
    const cx = snap((Math.min(...xs) + Math.max(...xs)) / 2), cy = snap((Math.min(...ys) + Math.max(...ys)) / 2);
    // turning: (dx, dy) → (−dy, dx), the way a part's own rot + 1 goes (clockwise on the screen); mirroring: x → −x
    const T = mirror ? (x, y) => [2 * cx - x, y] : (x, y) => [cx - (y - cy), cy + (x - cx)];
    const pinMove = new Map();
    comps.forEach(c => {
      const before = compPins(c);
      [c.x, c.y] = T(c.x, c.y);
      if (mirror) { if (canMirror(c.type)) { c.params.flip = c.params.flip === "yes" ? "no" : "yes"; c.rot = (4 - c.rot) & 3; } }
      else if (!LIB[c.type].noRotate) c.rot = (c.rot + 1) & 3;
      const after = compPins(c);
      before.forEach((p, i) => { if (after[i]) pinMove.set(key(p.x, p.y), [after[i].x, after[i].y]); });
    });
    S.wires = followWires(S.wires, pinMove, T);
    S.topo = null;
    return true;
  }
  function rotateSelection() {
    if (S.placing) { if (!LIB[S.placing.type].noRotate) S.placing.rot = (S.placing.rot + 1) & 3; render(); return; }
    if (isGroup() && S.drag && S.drag.kind === "comps") {
      // a group being dragged turns about its middle; the drag goes on from here, one undo step with the move
      if (S.drag.copy && !S.drag.copied) copyForDrag();
      if (turnGroup(false)) { const d = S.drag; startCompDrag(S.mouse.wx, S.mouse.wy, d.copy); Object.assign(S.drag, { moved: true, copied: d.copied }); render(); }
      return;
    }
    if (isGroup() && !S.drag) { if (turnGroup(false)) commit(); return; }
    // parts being dragged turn where they are; letting go commits the move and the turn as one step
    const dragging = S.drag && S.drag.kind === "comps", moving = dragging && new Set(S.drag.comps0.map(o => o.id));
    let any = false;
    S.comps.forEach(c => { if (S.sel.comps.has(c.id) && (!dragging || moving.has(c.id)) && !LIB[c.type].noRotate) { c.rot = (c.rot + 1) & 3; any = true; } });
    if (any && dragging) { S.drag.moved = true; render(); } else if (any) commit();
  }
  function copySelection() {
    const comps = S.comps.filter(c => S.sel.comps.has(c.id));
    const wires = S.wires.filter(w => S.sel.wires.has(w.id));
    if (!comps.length && !wires.length) return false;
    S.clipboard = JSON.stringify({ comps, wires });
    return true;
  }
  function paste(dx, dy) {
    if (!S.clipboard) return;
    const d = JSON.parse(S.clipboard);
    S.sel.comps.clear(); S.sel.wires.clear();
    d.comps.forEach(c => {
      const n = makeComp(c.type, c.params, c.x + dx, c.y + dy, c.rot);
      S.comps.push(n); S.sel.comps.add(n.id);
    });
    d.wires.forEach(w => { const id = newId("w"); S.wires.push({ id, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy }); S.sel.wires.add(id); });
    commit();
  }

  // Component drag with rubber-banding of attached wires
  // (copy: Shift or Ctrl held on the part: the first move leaves the selection where it was and
  // drags a copy of it instead, see copyForDrag)
  function startCompDrag(wx, wy, copy) {
    const moving = new Set([...S.sel.comps].filter(id => !isLocked(S.comps.find(c => c.id === id) || {})));
    const pinKeys = new Set();
    S.comps.forEach(c => { if (moving.has(c.id)) compPins(c).forEach(p => pinKeys.add(key(p.x, p.y))); });
    S.drag = {
      kind: "comps", x0: snap(wx), y0: snap(wy), moved: false, copy: !!copy,
      comps0: S.comps.filter(c => moving.has(c.id)).map(c => ({ id: c.id, x: c.x, y: c.y })),
      wires0: S.wires.map(w => Object.assign({}, w)),
      pinKeys: copy ? new Set() : pinKeys
    };
  }
  // Shift+drag (or Ctrl+drag): the selection is copied where it stands and the copy follows the
  // pointer; the originals and their wires stay as they were
  function copyForDrag() {
    const d = S.drag;
    const comps = S.comps.filter(c => S.sel.comps.has(c.id) && !isLocked(c)), wires = S.wires.filter(w => S.sel.wires.has(w.id));
    S.sel.comps.clear(); S.sel.wires.clear();
    comps.forEach(c => { const n = makeComp(c.type, JSON.parse(JSON.stringify(c.params)), c.x, c.y, c.rot); S.comps.push(n); S.sel.comps.add(n.id); });
    wires.forEach(w => { const id = newId("w"); S.wires.push({ id, x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 }); S.sel.wires.add(id); });
    startCompDrag(d.x0, d.y0, true);
    Object.assign(S.drag, { copied: comps.length + wires.length });
    updateInspector();
  }
  function updateCompDrag(wx, wy) {
    let d = S.drag;
    const dx = snap(wx) - d.x0, dy = snap(wy) - d.y0;
    if (!dx && !dy && !d.moved) return;
    if (d.copy && !d.copied) { copyForDrag(); d = S.drag; }
    if (!d.comps0.length && !S.sel.wires.size) { if (!d.warned) { d.warned = true; lockedNote(); } return; }
    d.moved = true;
    d.comps0.forEach(o => { const c = S.comps.find(k => k.id === o.id); if (c) { c.x = o.x + dx; c.y = o.y + dy; } });
    const pinMove = new Map([...d.pinKeys].map(k => { const [x, y] = k.split(",").map(Number); return [k, [x + dx, y + dy]]; }));
    S.wires = followWires(d.wires0, pinMove, (x, y) => [x + dx, y + dy]);
    S.topo = null;
    render();
  }

  // Wire segment drag: move perpendicular, stretch neighbours, add jogs at pins
  function startWireDrag(w, wx, wy) {
    S.drag = { kind: "wire", id: w.id, w0: Object.assign({}, w), horiz: isH(w), x0: snap(wx), y0: snap(wy), moved: false, wires0: S.wires.map(x => Object.assign({}, x)) };
  }
  function updateWireDrag(wx, wy) {
    const d = S.drag, w = d.w0;
    const delta = d.horiz ? snap(wy) - d.y0 : snap(wx) - d.x0;
    if (!delta && !d.moved) return;
    d.moved = true;
    const dx = d.horiz ? 0 : delta, dy = d.horiz ? delta : 0;
    const pinKeys = new Set();
    S.comps.forEach(c => compPins(c).forEach(p => pinKeys.add(key(p.x, p.y))));
    const out = [], connectors = [];
    const ends = [[w.x1, w.y1], [w.x2, w.y2]];
    const handled = ends.map(() => false);
    d.wires0.forEach(o => {
      if (o.id === w.id) return;
      let n = Object.assign({}, o);
      ends.forEach(([ex, ey], i) => {
        const at1 = o.x1 === ex && o.y1 === ey, at2 = o.x2 === ex && o.y2 === ey;
        if (!at1 && !at2) return;
        const perpendicular = isH(o) !== d.horiz;
        if (perpendicular) {
          if (at1) { n.x1 += dx; n.y1 += dy; } else { n.x2 += dx; n.y2 += dy; }
        } else handled[i] = "connector";
        if (handled[i] !== "connector") handled[i] = true;
      });
      out.push(n);
    });
    ends.forEach(([ex, ey], i) => {
      if (handled[i] === "connector" || pinKeys.has(key(ex, ey))) connectors.push({ id: d.id + "_c" + i, x1: ex, y1: ey, x2: ex + dx, y2: ey + dy });
    });
    out.push({ id: w.id, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy });
    S.wires = out.concat(connectors).filter(x => x.x1 !== x.x2 || x.y1 !== x.y2);
    S.topo = null;
    render();
  }

  // ---------------------------------------------------------------------------
  // Mouse / keyboard
  // ---------------------------------------------------------------------------
  function evPos(e) {
    const r = canvas.parentElement.getBoundingClientRect();   // the stage: the canvas may be stretched for a moment (see gesture)
    const sx = e.clientX - r.left, sy = e.clientY - r.top;
    const w = toWorld(sx, sy);
    S.mouse = { sx, sy, wx: w.x, wy: w.y };
    return S.mouse;
  }

  function finishWiring() { S.wiring = null; render(); }

  function onMouseDown(e) {
    canvas.focus();
    const m = evPos(e);
    if (e.button === 0 && !S.spaceDown) S.lastClick = { x: m.wx, y: m.wy };   // Fit picks the sheet clicked last
    if (e.button === 0) clearBomShown();   // a click on the sheet shows its selection in the BOM again
    if (e.button === 1 || (e.button === 0 && S.spaceDown)) { if (S.spaceDown) S.spacePanned = true; S.drag = { kind: "pan", sx: m.sx, sy: m.sy, ox: S.view.ox, oy: S.view.oy }; e.preventDefault(); return; }
    // the AI is drawing on the sheet: the view pans and zooms, nothing else
    if (S.design && S.design.live) { if (e.button === 0) S.drag = { kind: "pan", sx: m.sx, sy: m.sy, ox: S.view.ox, oy: S.view.oy }; e.preventDefault(); return; }
    if (e.button === 2) { if (S.busing) finishBus(); else if (S.unfold) { S.unfold = null; render(); } else if (S.wiring) finishWiring(); else if (S.placing) { S.placing = null; setTool("select"); } else if (blocks.cancelPlace()) { if (modules) modules.cancelled(); } else openSheetMenu(e, m); return; }
    if (e.button !== 0) return;
    const gx = snap(m.wx), gy = snap(m.wy);
    if (S.placingBlock) { blocks.drop(m.wx, m.wy); if (modules) modules.dropped(); return; }

    if (S.placing) {
      const c = makeComp(S.placing.type, S.placing.params, gx, gy, S.placing.rot);
      S.comps.push(c);
      S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id);
      // the other units of a package placed with it (Add part…: a dual op-amp's second amplifier and supply pins), under one designator
      if (S.placing.more && S.placing.more.length) {
        const base = c.label; c.label = base + ".1";
        S.placing.more.forEach((u, i) => { const k = makeComp(S.placing.type, u.params, gx + u.dx, gy + u.dy, 0); k.label = `${base}.${i + 2}`; S.comps.push(k); S.sel.comps.add(k.id); });
      }
      commit();
      if (c.type === "netlabel") {
        // the next label on the pointer counts on (Shift keeps placing); one label: type its name
        lastLabel = c.params.name || lastLabel;
        if (e.shiftKey) S.placing.params = Object.assign({}, S.placing.params, { name: nextLabelName() });
        else { S.placing = null; setTool("select"); updateInspector(); focusLabelName(); }
        return;
      }
      if (!e.shiftKey) { S.placing = null; setTool("select"); }
      return;
    }

    if (S.unfold) { dropUnfold(gx, gy); return; }
    if (S.tool === "bus") {
      const B = S.busing;
      if (!B) { S.busing = { segs: [], x: gx, y: gy, hFirst: null }; render(); return; }
      if (gx === B.x && gy === B.y) { finishBus(); return; }
      lRoute(B.x, B.y, gx, gy, B.hFirst === null ? Math.abs(gx - B.x) >= Math.abs(gy - B.y) : B.hFirst).forEach(s => { if (s[0] !== s[2] || s[1] !== s[3]) B.segs.push(s); });
      B.x = gx; B.y = gy; B.hFirst = null;
      if (e.detail >= 2) finishBus(); else render();
      return;
    }
    if (S.wiring) {
      const pin = hitPin(m.wx, m.wy);
      const tx = pin ? pin.p.x : gx, ty = pin ? pin.p.y : gy;
      if (tx === S.wiring.x && ty === S.wiring.y) { finishWiring(); return; }
      const hFirst = S.wiring.hFirst;
      const endsOnSomething = isConnectionPoint(tx, ty);
      lRoute(S.wiring.x, S.wiring.y, tx, ty, hFirst).forEach(s => addSegment(s[0], s[1], s[2], s[3]));
      commit();
      if (endsOnSomething || e.detail >= 2) finishWiring();
      else S.wiring = { x: tx, y: ty, hFirst: null };
      return;
    }

    if (S.tool === "probe") { S.probe.pin = probeAt(m.wx, m.wy); S.probe.hover = null; render(); return; }
    // while Animate plays, the sheet is the amp's front panel: drag a pot's wiper, click a switch
    if (playing() && S.tool === "select" && !e.shiftKey) { const k = hitComp(m.wx, m.wy); if (k && playPress(k, m)) return; }

    const pin = hitPin(m.wx, m.wy);
    if (pin && S.tool === "select") { S.wiring = { x: pin.p.x, y: pin.p.y, hFirst: null }; S.sel.comps.clear(); S.sel.wires.clear(); updateInspector(); render(); return; }

    if (S.tool === "wire") {
      S.wiring = { x: pin ? pin.p.x : gx, y: pin ? pin.p.y : gy, hFirst: null };
      render(); return;
    }

    // Shift or Ctrl on a part or wire: a click adds it to the selection or takes it out; a drag
    // copies the selection (with it) and moves the copy (the toggle waits for the button to come up)
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    const c = hitComp(m.wx, m.wy);
    if (c) {
      if (add) { const was = S.sel.comps.has(c.id); S.sel.comps.add(c.id); startCompDrag(m.wx, m.wy, true); S.drag.toggle = { comp: c.id, was }; }
      else { if (!S.sel.comps.has(c.id)) { S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id); } startCompDrag(m.wx, m.wy); }
      updateInspector(); render(); return;
    }
    const w = hitWire(m.wx, m.wy);
    if (w) {
      if (add) { const was = S.sel.wires.has(w.id); S.sel.wires.add(w.id); startCompDrag(m.wx, m.wy, true); S.drag.toggle = { wire: w.id, was }; }
      else {
        // a wire of a selected group drags the group; one wire on its own slides sideways
        if (S.sel.wires.has(w.id) && isGroup()) startCompDrag(m.wx, m.wy);
        else { S.sel.comps.clear(); S.sel.wires.clear(); S.sel.wires.add(w.id); startWireDrag(w, m.wx, m.wy); }
      }
      updateInspector(); render(); return;
    }
    if (!add) { S.sel.comps.clear(); S.sel.wires.clear(); }
    S.drag = { kind: "box", x0: m.wx, y0: m.wy, x1: m.wx, y1: m.wy };
    updateInspector(); render();
  }

  // Right mouse button on the sheet: what can be done with the part or wire under the pointer
  // (selected first, unless it already is), or with the sheet
  function openSheetMenu(e, m) {
    // on a pin that is open (or marked open): mark it not connected, or clear the mark
    const hp = hitPin(m.wx, m.wy), hpOpen = hp && !["scope", "frame", "note", "ground", "netlabel", "offsheet", "rail", "bus", "hport", "sheetsym"].includes(hp.c.type) && (ncPins(hp.c).has(hp.p.id) || !topo().pinConnected.get(hp.c.id + ":" + hp.p.id));
    const ncItem = !hpOpen ? [] : ncPins(hp.c).has(hp.p.id)
      ? [{ label: `Clear not connected (pin ${hp.p.id})`, icon: ICONS.eraser, run: () => { setNoConnect(hp.c, hp.p.id, false); commit(); render(); updateInspector(); } }, null]
      : [{ label: `Mark pin ${hp.p.id} not connected`, icon: ICONS.close, run: () => { setNoConnect(hp.c, hp.p.id, true); commit(); render(); updateInspector(); } }, null];
    const c = hitComp(m.wx, m.wy), w = c ? null : hitWire(m.wx, m.wy);
    if ((c && !S.sel.comps.has(c.id)) || (w && !S.sel.wires.has(w.id))) {
      S.sel.comps.clear(); S.sel.wires.clear();
      if (c) S.sel.comps.add(c.id); else S.sel.wires.add(w.id);
      updateInspector(); render();
    }
    const item = id => { const k = cmds.get(id); return { label: k.label, key: (k.keys || [])[0], icon: k.icon, run: () => cmds.run(id) }; };
    const n = S.sel.comps.size + S.sel.wires.size;
    const items = c || w ? (c && c.type === "sheetsym" ? ["sheet-open", null] : []).concat(["rotate", "mirror", "duplicate", "delete", null, "copy", "paste", null, "block-make", "sheet-make"]).concat(c && blocks.member() ? ["block-select", "block-update", "block-detach"] : []).concat(hier.instOfComp(c) ? ["sheet-up"] : [])
      : ["paste", "select-all", null, "fit", "undo", "redo", null, "blocks"].concat((currentSheet() || {}).sheetOf ? ["sheet-up"] : []);
    const title = c ? (n > 1 ? `${n} selected` : desig(c) || LIB[c.type].name) : w ? (n > 1 ? `${n} selected` : "Wire") : "";
    // a bus: take one of its signals (a wire from the bus with the member's label on the pointer)
    const take = c && c.type === "bus" ? CadLib.busMembers(c.params.name).slice(0, 24).map(nm => ({ label: "Take a signal: " + nm, icon: ICONS.netlabel, run: () => startUnfold(c, nm, m.wx, m.wy) })) : [];
    UiKit.contextMenu(ncItem.concat(take, take.length ? [null] : [], items.map(id => (id ? item(id) : null))), e.clientX, e.clientY, title);
  }
  function onMouseMove(e) {
    const m = evPos(e);
    // the legend fades while the pointer is over it, to show the drawing under it
    const lh = !!legendBox && m.sx > legendBox.x - 12 && m.sx < legendBox.x + legendBox.w + 12 && m.sy > legendBox.y - 12 && m.sy < legendBox.y + legendBox.h + 12;
    if (lh !== legendHover) { legendHover = lh; render(); }
    const d = S.drag;
    if (d && d.kind === "pan") { S.view.ox = d.ox + (m.sx - d.sx); S.view.oy = d.oy + (m.sy - d.sy); gesture(); render(); return; }
    if (d && d.kind === "knob") { setKnob(d.c, knobAt(d.c, m)); return; }
    if (d && d.kind === "comps") { updateCompDrag(m.wx, m.wy); return; }
    if (d && d.kind === "wire") { updateWireDrag(m.wx, m.wy); return; }
    if (d && d.kind === "box") { d.x1 = m.wx; d.y1 = m.wy; render(); return; }
    if (S.wiring && S.wiring.hFirst === null) {
      const dx = Math.abs(snap(m.wx) - S.wiring.x), dy = Math.abs(snap(m.wy) - S.wiring.y);
      if (dx + dy >= GRID) S.wiring.hFirst = dx >= dy;
    }
    if (S.busing && S.busing.hFirst === null) {
      const dx = Math.abs(snap(m.wx) - S.busing.x), dy = Math.abs(snap(m.wy) - S.busing.y);
      if (dx + dy >= GRID) S.busing.hFirst = dx >= dy;
    }
    updateHover(m);
    if (S.tool === "probe") {
      const out = m.sx < 0 || m.sy < 0 || m.sx > canvas.clientWidth || m.sy > canvas.clientHeight;
      S.probe.hover = out || S.drag ? null : probeAt(m.wx, m.wy);
    }
    render();
  }

  function onMouseUp() {
    const d = S.drag;
    S.drag = null;
    if (!d) return;
    if (d.kind === "push") { setSwitch(d.c, "off"); updateInspector(); return; }
    if (d.kind === "encpush") { encPush(d.c, false); return; }
    if (d.kind === "irkey") { irPress(d.c, ""); return; }
    if (d.kind === "motion") { motionHold(d.c, false); return; }
    if (d.kind === "comps" && d.copied && d.comps0.every(o => { const c = S.comps.find(k => k.id === o.id); return c && c.x === o.x && c.y === o.y; }) && S.wires.every(w => !S.sel.wires.has(w.id) || d.wires0.some(o => o.id === w.id && o.x1 === w.x1 && o.y1 === w.y1))) {
      // a copy dropped back onto the originals is no copy: it goes away
      undoDrag(); setStatus("ok", "Copy dropped where it started: nothing copied"); render(); return;
    }
    if (d.kind === "comps" && d.toggle && !d.moved) {
      // Shift/Ctrl+click without a drag: in or out of the selection
      const t = d.toggle;
      if (t.was) { if (t.comp) S.sel.comps.delete(t.comp); else S.sel.wires.delete(t.wire); }
      updateInspector(); render(); return;
    }
    if ((d.kind === "comps" || d.kind === "wire") && d.moved) {
      commit();
      if (d.copied) setStatus("ok", `Copied ${d.copied} item${d.copied > 1 ? "s" : ""}: the copy is selected (Ctrl+Z takes it back)`);
    }
    if (d.kind === "knob") { if (d.c.params.pos !== d.pos0) commit(); updateInspector(); }
    if (d.kind === "box") {
      // dragged left to right: what lies wholly inside; right to left: everything the box touches
      const x1 = Math.min(d.x0, d.x1), x2 = Math.max(d.x0, d.x1), y1 = Math.min(d.y0, d.y1), y2 = Math.max(d.y0, d.y1), crossing = d.x1 < d.x0;
      const takes = (bx1, by1, bx2, by2) => (crossing ? !(bx2 < x1 || bx1 > x2 || by2 < y1 || by1 > y2) : bx1 >= x1 && bx2 <= x2 && by1 >= y1 && by2 <= y2);
      if (x2 - x1 > 2 || y2 - y1 > 2) {
        // a sheet frame is taken only when the box holds all of it (a crossing box would catch it everywhere)
        S.comps.forEach(c => { const b = compBBox(c); if (c.type === "frame" ? b.x1 >= x1 && b.x2 <= x2 && b.y1 >= y1 && b.y2 <= y2 : takes(b.x1, b.y1, b.x2, b.y2)) S.sel.comps.add(c.id); });
        S.wires.forEach(w => { if (takes(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2))) S.sel.wires.add(w.id); });
        const n = S.sel.comps.size + S.sel.wires.size;
        if (n > 1) setStatus("ok", `${S.sel.comps.size} part${S.sel.comps.size === 1 ? "" : "s"} and ${S.sel.wires.size} wire${S.sel.wires.size === 1 ? "" : "s"} selected: drag one to move them all, Shift+drag copies, Space turns, M mirrors, Del deletes`);
      }
      updateInspector();
    }
    render();
  }

  function onDblClick(e) {
    if (S.design && S.design.live) return;
    const m = evPos(e);
    const c = hitComp(m.wx, m.wy);
    if (c && c.type === "scope" && !S.wiring) ToolWindows.open("oscilloscope.html", { scope: c.id });
    if (c && c.type === "sheetsym" && !S.wiring && !S.anim.on) { hier.enter(c); return; }
    if (c && c.type === "mcu" && !S.wiring && S.tool === "select" && !playing()) { mcu.open(c); return; }
    if (playing() && S.tool === "select") return;   // Animate: a single click already flipped it
    // a switch, a push button or a selector moves on to its next position
    if (c && LIB[c.type].flip && !S.wiring) { setSwitch(c, LIB[c.type].flip(c)); updateInspector(); }
    if (c && c.type === "jack" && (CadLib.JACKS[c.params.kind] || {}).sw && !S.wiring) { c.params.plug = c.params.plug === "in" ? "out" : "in"; commit(); updateInspector(); }
    // a double-click on a wire (not on a part) puts a net label on it there
    if (!c && !S.wiring && !S.placing && S.tool === "select") { const w = hitWire(m.wx, m.wy); if (w && !isLocked(w)) labelWire(w, m.wx, m.wy); }
  }
  // Renumber reference designations (classic letter code + number: R, C, L, T,
  // V, Q ... as in IEEE 315) in reading order of the diagram: left to right,
  // then top to bottom. Parts whose labels share a base before a dot (a dual
  // triode V1.1/V1.2, the sections S1.1/S1.2 of one switch) stay one
  // object with their sections.
  // The sections of one physical part: the parts of its type whose labels share the base before
  // the dot (V2.1 and V2.2 are one dual triode), the part itself first.
  function sectionsOf(c) {
    const l = c.label || "", i = l.lastIndexOf(".");
    if (i <= 0) return [c];
    const base = l.slice(0, i);
    return [c, ...S.comps.filter(q => q !== c && q.type === c.type && (q.label || "").lastIndexOf(".") > 0 && q.label.slice(0, q.label.lastIndexOf(".")) === base)];
  }
  function renumber() {
    const groups = new Map();
    S.comps.forEach(c => {
      const def = LIB[c.type]; if (def.noLabel) return;
      const cls = def.prefixFor ? def.prefixFor(c) : def.prefix, l = c.label || "", i = l.lastIndexOf(".");
      const base = i > 0 ? l.slice(0, i) : null, key = base ? cls + "|" + base : c.id;
      if (!groups.has(key)) groups.set(key, { cls, members: [] });
      groups.get(key).members.push(c);
    });
    const pos = c => [Math.round(c.x / 10), Math.round(c.y / 10)];
    const order = (a, b) => { const [ax, ay] = pos(a), [bx, by] = pos(b); return ax - bx || ay - by; };
    const list = [...groups.values()].map(g => { g.members.sort(order); return g; }).sort((a, b) => order(a.members[0], b.members[0]));
    const next = {};
    list.forEach(g => {
      const n = next[g.cls] = (next[g.cls] || 0) + 1;
      if (g.members.length > 1 || (g.members[0].label || "").includes(".")) g.members.forEach((c, k) => { c.label = `${g.cls}${n}.${k + 1}`; });
      else g.members[0].label = g.cls + n;
    });
    commit();
  }
  // A circuit saved before 3.435 (file version 2) has the GOST letters (VL1, VT3, DA1). As it opens they become
  // the present ones, numbers kept, with the notes, the sketches' comments and the board that speak of them
  // (designators.js): one undo step, the file itself unchanged until it is saved. The status line says so
  const FILE_VERSION = 3;
  function convertDesignators(d) {
    if (d && d.version >= FILE_VERSION) return false;
    const map = Designators.plan(S.comps); if (!map.size) return false;
    const before = S.board ? boardNetlist() : null;
    S.comps.forEach(c => { Designators.relabel(c, map); Designators.texts(c, map); });
    S.blocks.forEach(b => (b.comps || []).forEach(c => { Designators.relabel(c, map); Designators.texts(c, map); }));
    commit();
    if (before) { const b = JSON.parse(JSON.stringify(S.board)); Designators.board(b, map, before, boardNetlist()); keepBoard(b); }
    const some = [...new Map([...map].map(p => [p[1].replace(/\d+$/, ""), p])).values()].slice(0, 3);
    setStatus("ok", `Part names updated: ${some.map(p => p.join(" → ")).join(", ")}${map.size > some.length ? " …" : ""} (${map.size}). Ctrl+Z brings the old ones back`, undefined, 12000);
    return true;
  }
  // Sections of one switch share its name before the dot (S1.1, S1.2) and always move together.
  function switchGang(c) { const i = c.label.lastIndexOf("."); return i > 0 ? c.label.slice(0, i) : null; }
  function setSwitch(c, pos) {
    const g = switchGang(c);
    S.comps.forEach(k => { if (k === c || (g && k.type === c.type && switchGang(k) === g)) k.params.pos = pos; });
    commit();
  }

  // Animate's front panel: a pot's wiper follows the pointer (its knob, from the pointer along the
  // pot's body), a switch, button, selector, relay contact or switched jack moves on a single
  // click. The circuit runs again (a quick run, even with Live off) as the knob turns, so the
  // dots, LEDs, eyes and meters follow; letting go is one undo step.
  const playKnob = c => c.type === "pot";
  function knobAt(c, m) {
    const r = (c.rot & 3) * Math.PI / 2, dx = m.wx - c.x, dy = m.wy - c.y;
    const lx = (dx * Math.cos(r) + dy * Math.sin(r)) * flipX(c);
    return Math.round(Math.min(1, Math.max(0, (lx + 15) / 30)) * 100) / 100;
  }
  let knobTimer = null, knobCommit = null;
  function setKnob(c, pos) {
    if (S.drag && S.drag.kind === "knob") S.drag.moved = true;
    if (c.params.pos === pos) return;
    const g = switchGang(c);
    S.comps.forEach(k => { if (k === c || (g && k.type === c.type && switchGang(k) === g)) k.params.pos = pos; });
    setStatus("ok", `${desig(c) || LIB[c.type].name} turned to ${Math.round(pos * 100)} %`);
    clearTimeout(knobTimer);
    knobTimer = setTimeout(() => { knobTimer = null; clearTimeout(simTimer); simTimer = null; runSim("live"); }, 60);
    if (mcu && S.live && S.live.on) mcu.changed();
    render();
  }
  // the front panel is played under Animate and in Run live (cad-mcu.js), where the circuit goes on running
  const playing = () => S.anim.on || !!(S.live && S.live.on);
  // a rotary encoder played: a detent to the right or the left (its knob's mark follows; Run live plays the
  // contacts), its knob pressed while the mouse button is held
  // an optical encoder turns by a 24th of a turn a click or a notch of the wheel
  const optStep = c => Math.max(1, Math.round((+c.params.ppr || 600) / 24));
  function encTurn(c, n) {
    c.params.pos = (+c.params.pos || 0) + n;
    setStatus("ok", c.type === "chip" && c.params.model === "MPR121" ? (() => { const f = Math.round(+(c.params.finger === undefined || c.params.finger === "" ? -1 : c.params.finger)) + c.params.pos; return `${desig(c) || "MPR121"}: finger ${f >= 0 && f <= 11 ? `on electrode ${f}` : "off the electrodes"}`; })() : c.type === "chip" && CadLib.TOFS.has(c.params.model) ? `${desig(c) || c.params.model}: object at ${Math.max(0, (+c.params.dist || 0) + c.params.pos)} mm` : c.type === "chip" && CadLib.IMUS.has(c.params.model) ? `${desig(c) || c.params.model}: turned ${Math.abs(n)}° ${n > 0 ? "clockwise" : "anticlockwise"}, heading ${(((+c.params.heading || 0) + c.params.pos) % 360 + 360) % 360}°` : c.type === "chip" ? `${desig(c) || c.params.model}: magnet turned ${Math.abs(n)}° ${n > 0 ? "clockwise" : "anticlockwise"}` : c.type === "optenc" ? `${desig(c) || LIB[c.type].name} turned ${Math.abs(n)} cycles ${n > 0 ? "clockwise" : "anticlockwise"}` : `${desig(c) || LIB[c.type].name} turned a detent ${n > 0 ? "clockwise" : "anticlockwise"}`);
    if (mcu && S.live && S.live.on) mcu.changed();
    render();
  }
  function encPush(c, down) {
    c.params.down = down ? "yes" : "no";
    if (mcu && S.live && S.live.on) mcu.changed();
    else { clearTimeout(knobTimer); knobTimer = setTimeout(() => { knobTimer = null; clearTimeout(simTimer); simTimer = null; runSim("live"); }, 60); }
    render(); updateInspector();
  }
  // a remote control's key held while the mouse button is (Run live sends it to the receivers); "" lets go
  const irSeen = new Map();   // receiver id -> { n: frames counted, t: when the count last grew } (its lens blinks)
  function irPress(c, name) {
    c.params.down = name;
    const q = name && CadLib.irCode(c, name), live = mcu && S.live && S.live.on;
    if (q) setStatus(live ? "ok" : "warn", live ? `Remote control: ${q.name} sent (${q.proto === "sony" ? `Sony, device ${q.addr}, command ${q.cmd}` : `${q.proto === "samsung" ? "Samsung" : "NEC"}, command 0x${q.cmd.toString(16).toUpperCase().padStart(2, "0")}`})${S.comps.some(k => k.type === "irrecv") ? "" : ". No IR receiver on the sheet sees it"}` : "A remote control's keys send in Run live (Analyze ▾ → Code → ▶ Run live). For a Transient run set its key in its fields");
    if (live) mcu.changed();
    render();
  }
  // a distance sensor's object (or a line sensor's surface or line) moved by the wheel: dir +1 farther (or to
  // the right along a QTR-8), −1 back. Run live takes it into the run; under Animate the circuit is solved again
  const FSR_STEPS = [0, 20, 30, 50, 75, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000];
  function senseMove(c, dir) {
    const p = c.params, m = c.type === "irdist" ? CadLib.irdistModel(c) : null, qtr = c.type === "linesens" && /^QTR/.test(p.model);
    const key = qtr ? "line" : { loadcell: "load", fsr: "force", hall: "field" }[c.type] || "dist";
    const cap = c.type === "loadcell" ? CadLib.loadcellModel(c).cap : 0;
    const step = c.type === "sonar" ? 5 : c.type === "irdist" ? (m.range[1] <= 30 ? 1 : 2) : qtr ? 0.25 : c.type === "loadcell" ? cap / 20 : c.type === "hall" ? 2 : c.type === "reed" ? 2 : p.model === "FC-51" ? 1 : 0.5;
    const lim = c.type === "sonar" ? [0, 1000] : c.type === "irdist" ? [0, 500] : qtr ? [-2, 9] : c.type === "loadcell" ? [-2 * cap, 2 * cap] : c.type === "hall" ? [-500, 500] : c.type === "reed" ? [0, 200] : p.model === "FC-51" ? [0, 200] : [0, 100];
    const now = isFinite(+p[key]) ? +p[key] : 0;
    let to;
    if (c.type === "fsr") { const up = FSR_STEPS.find(x => x > now + 1e-9), down = FSR_STEPS.filter(x => x < now - 1e-9).pop(); to = dir > 0 ? (up === undefined ? now : up) : (down === undefined ? now : down); }
    else to = Math.round(Math.min(lim[1], Math.max(lim[0], now + dir * step)) * 100) / 100;
    if (to === now) return;
    p[key] = to;
    const what = qtr ? `the line is under sensor position ${to} (0 to 7)` : c.type === "loadcell" ? `load ${to} kg` : c.type === "fsr" ? `pressed with ${to} g` : c.type === "hall" ? `field ${to} mT` : c.type === "reed" ? `magnet at ${to} mm` : `${c.type === "linesens" ? (p.model === "FC-51" ? "obstacle" : "surface") : "object"} at ${to} ${c.type === "linesens" && p.model !== "FC-51" ? "mm" : "cm"}`;
    setStatus("ok", `${desig(c) || p.model}: ${what}`);
    if (mcu && S.live && S.live.on) mcu.changed();
    else if (c.type !== "sonar") { clearTimeout(knobTimer); knobTimer = setTimeout(() => { knobTimer = null; clearTimeout(simTimer); simTimer = null; runSim("live"); }, 60); }
    clearTimeout(knobCommit); knobCommit = setTimeout(() => { commit(); updateInspector(); }, 500);
    render();
  }
  // someone moving in front of a motion sensor while the mouse button is held on it (Run live)
  function motionHold(c, on) {
    c.params.down = on ? "yes" : "";
    const live = mcu && S.live && S.live.on;
    if (on) setStatus(live ? "ok" : "warn", live ? `${desig(c) || c.params.model}: someone moves in front of it` : "A motion sensor is played in Run live (Analyze ▾ → Code → ▶ Run live). For a Transient run set when someone moves in its fields");
    if (live) mcu.changed();
    render();
  }
  function playPress(c, m) {
    if (c.type === "presence") { motionHold(c, true); S.drag = { kind: "motion", c }; return true; }
    if (c.type === "irremote") {
      const k = CadLib.irKeys(c).find(q => m.wx - c.x >= q.x && m.wx - c.x <= q.x + q.w && m.wy - c.y >= q.y && m.wy - c.y <= q.y + q.h);
      if (!k) return false;
      irPress(c, k.name); S.drag = { kind: "irkey", c };
      return true;
    }
    if (c.type === "optenc") {
      const r = (c.rot & 3) * Math.PI / 2, dx = m.wx - c.x, dy = m.wy - c.y, lx = (dx * Math.cos(r) + dy * Math.sin(r)) * flipX(c);
      encTurn(c, (lx > 14 ? 1 : -1) * optStep(c));
      return true;
    }
    if (c.type === "encoder") {
      const r = (c.rot & 3) * Math.PI / 2, dx = m.wx - c.x, dy = m.wy - c.y, lx = (dx * Math.cos(r) + dy * Math.sin(r)) * flipX(c), ly = -dx * Math.sin(r) + dy * Math.cos(r);
      if (Math.hypot(lx - 2, ly) <= 4.5) { encPush(c, true); S.drag = { kind: "encpush", c }; } else encTurn(c, lx > 2 ? 1 : -1);
      return true;
    }
    // Run live: a push button is held while the mouse button is (it lets go on mouse-up)
    // Run live: an end stop is hit, a touch pad touched, while the mouse button is held (a toggling pad flips on each touch)
    if (S.live && S.live.on && (c.type === "endstop" || c.type === "touch") && c.params.pos !== "on") {
      if (c.type === "touch" && c.params.mode === "toggle") c.params.on = c.params.on === "yes" ? "" : "yes";
      setSwitch(c, "on"); S.drag = { kind: "push", c }; updateInspector(); return true;
    }
    if (S.live && S.live.on && c.type === "spst" && (c.params.kind === "no" || c.params.kind === "nc") && c.params.pos !== "on") { setSwitch(c, "on"); S.drag = { kind: "push", c }; updateInspector(); return true; }
    if (playKnob(c)) { S.drag = { kind: "knob", c, pos0: c.params.pos, moved: false }; setKnob(c, knobAt(c, m)); return true; }
    if (LIB[c.type].flip) { setSwitch(c, LIB[c.type].flip(c)); updateInspector(); return true; }
    if (c.type === "jack" && (CadLib.JACKS[c.params.kind] || {}).sw) { c.params.plug = c.params.plug === "in" ? "out" : "in"; commit(); updateInspector(); return true; }
    return false;
  }
  function onWheel(e) {
    e.preventDefault();
    const m = evPos(e);
    // Animate: the wheel over a pot turns it, 2 % a notch (Ctrl+wheel still zooms)
    const k = playing() && !e.ctrlKey && !e.shiftKey && hitComp(m.wx, m.wy);
    if (k && k.type === "chip" && k.params.model === "MPR121") { encTurn(k, e.deltaY < 0 ? 1 : -1); return; }
    if (k && k.type === "chip" && (k.params.model === "AS5600" || k.params.model === "AS5048B" || CadLib.IMUS.has(k.params.model))) { encTurn(k, e.deltaY < 0 ? 15 : -15); return; }
    if (k && k.type === "chip" && CadLib.TOFS.has(k.params.model)) { encTurn(k, e.deltaY < 0 ? 10 : -10); return; }
    if (k && ["sonar", "irdist", "linesens", "loadcell", "fsr", "hall", "reed"].includes(k.type)) { senseMove(k, e.deltaY < 0 ? 1 : -1); return; }
    if (k && (k.type === "encoder" || k.type === "optenc")) { encTurn(k, (e.deltaY < 0 ? 1 : -1) * (k.type === "optenc" ? optStep(k) : 1)); return; }
    if (k && playKnob(k)) {
      const p0 = k.params.pos !== undefined ? k.params.pos : 0.5;
      setKnob(k, Math.round(Math.min(1, Math.max(0, p0 + (e.deltaY < 0 ? 0.02 : -0.02))) * 100) / 100);
      clearTimeout(knobCommit); knobCommit = setTimeout(() => { commit(); updateInspector(); }, 500);
      return;
    }
    gesture();
    if (e.shiftKey) { S.view.ox -= e.deltaY || e.deltaX; render(); return; }
    // a sideways swipe on a touchpad (or a tilted wheel) scrolls left and right
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) { S.view.ox -= e.deltaX; render(); return; }
    zoomAt(m.sx, m.sy, Math.exp(-e.deltaY * 0.0015));
  }

  // What the editor can do from the keyboard, in one table (UiKit.commands): the shortcuts, the
  // toolbar and menu buttons bound to them and the help's Keyboard list all come from it.
  // A new command with a key and a help text shows up in the help by itself.
  const cmds = UiKit.commands();
  const ICONS = Object.fromEntries(["netlabel", "rotate", "mirror", "delete", "duplicate", "undo", "redo", "copy", "paste", "select-all", "chip", "close", "eraser"].map(n => [n, Icons.svg(n)]));
  const helpModal = () => document.getElementById("help-modal");
  const toggleHelp = () => { const m = helpModal(); m.hidden = !m.hidden; };
  const zoomBy = k => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, k);
  // Esc while dragging: the parts (or the copy) go back where they were
  function undoDrag() {
    if (S.hIndex < 0) return;
    const sc = [...S.sel.comps], sw = [...S.sel.wires];
    restore(S.history[S.hIndex]);
    sc.forEach(id => { if (S.comps.some(c => c.id === id)) S.sel.comps.add(id); });
    sw.forEach(id => { if (S.wires.some(w => w.id === id)) S.sel.wires.add(id); });
    updateInspector();
  }
  function clearOrCancel() {
    if (S.drag && (S.drag.kind === "comps" || S.drag.kind === "wire")) { const d = S.drag; S.drag = null; if (d.moved) undoDrag(); setStatus("ok", "Move cancelled"); render(); return; }
    if (S.busing) finishBus();
    else if (S.unfold) { S.unfold = null; render(); }
    else if (S.wiring) finishWiring();
    else if (S.tool === "wire" || S.tool === "bus") setTool("select");   // the wire ended by the first Escape, the tool by the next
    else if (S.placing) { S.placing = null; setTool("select"); }
    else if (blocks.cancelPlace()) { if (modules) modules.cancelled(); }
    else if (S.probe.pin) { S.probe.pin = null; render(); }
    else if (S.tool === "probe") setTool("select");
    else { S.sel.comps.clear(); S.sel.wires.clear(); updateInspector(); render(); }
  }
  function selectAll() { S.comps.forEach(c => S.sel.comps.add(c.id)); S.wires.forEach(w => S.sel.wires.add(w.id)); updateInspector(); render(); }
  function toggleView(key) { S[key] = !S[key]; render(); }
  const openModal = () => [...document.querySelectorAll(".modal")].reverse().find(m => !m.hidden);
  cmds.modal = () => !!openModal();
  const atStart = () => (openModal() || {}).id === "start-modal";   // the start screen: opening and searching belong to it
  cmds
    .add({ id: "help-close", keys: ["Escape"], anyCtrl: true, inModal: true, when: () => !helpModal().hidden, run: () => { helpModal().hidden = true; } })
    // any other dialog: Escape is its Cancel or Close button, wherever the focus is (not only inside the dialog)
    .add({ id: "modal-close", keys: ["Escape"], anyCtrl: true, inModal: true, inInputs: true, inControls: true, when: () => !!openModal(), run: () => { const m = openModal(), b = m.querySelector(".modal-actions [id$='-cancel'], .modal-actions [id$='-close']"); if (b) b.click(); else m.hidden = true; } })
    .add({ id: "diff-close", keys: ["Escape"], anyCtrl: true, when: () => !!S.revDiff, run: () => revisions.closeDiff() })
    .add({ id: "save-revision", keys: ["Ctrl+Alt+S"], prevent: true, when: () => !!revisions, run: () => revisions.quickSave(), help: "save a revision of the project (File ▾ → Revisions…)" })
    .add({ id: "rotate", label: "Rotate", icon: ICONS.rotate, keys: ["Space", "R"], helpKeys: ["Space"], run: rotateSelection, help: "rotate the selection (a group turns about its middle with its wires), the part being placed or the parts being dragged (a tap: Space held down while dragging pans; R also rotates)" })
    .add({ id: "mirror", label: "Mirror left–right", icon: ICONS.mirror, keys: ["M"], run: mirrorSelection, help: "mirror left–right (a group as one drawing, with its wires)" })
    .add({ id: "duplicate", label: "Duplicate", icon: ICONS.duplicate, keys: ["D", "Ctrl+D"], prevent: true, run: () => { if (copySelection()) paste(40, 40); }, help: "duplicate (also Ctrl+D)", helpKeys: ["D"] })
    .add({ id: "delete", label: "Delete", icon: ICONS.delete, keys: ["Delete", "Backspace"], anyCtrl: true, prevent: true, run: deleteSelection, help: "delete" })
    .add({ id: "wire", keys: ["W"], run: () => setTool(S.tool === "wire" ? "select" : "wire"), help: "wire tool" })
    .add({ id: "select", keys: ["V"], run: () => setTool("select"), help: "select tool" })
    .add({ id: "bus", keys: ["Shift+B"], run: () => { S.placing = null; S.wiring = null; S.unfold = null; setTool(S.tool === "bus" ? "select" : "bus"); }, help: "bus tool: draw a bus like a wire, name it D[0..7] or {L R GND}; right-click it → Take a signal" })
    .add({ id: "label", keys: ["L"], run: () => placeLabel(), help: "net label: names the wire you put it on; the same name on the sheet is one net (double-click a wire to label it)" })
    .add({ id: "probe", keys: ["P"], run: () => { S.placing = null; S.wiring = null; setTool(S.tool === "probe" ? "select" : "probe"); }, help: "voltmeter probe: point at a wire or pin for its DC, AC and waveform; click to leave the probe there" })
    .add({ id: "escape", keys: ["Escape"], anyCtrl: true, run: clearOrCancel, help: "cancel / clear the selection (while dragging: put it back)" })
    .add({ id: "sheet-prev", label: "Previous sheet", keys: ["PageUp"], prevent: true, when: () => frames().length > 1, run: () => stepSheet(-1), help: "previous sheet" })
    .add({ id: "sheet-next", label: "Next sheet", keys: ["PageDown"], prevent: true, when: () => frames().length > 1, run: () => stepSheet(1), help: "next sheet" })
    .add({ id: "fit", label: "Fit the sheet", keys: ["F"], run: () => fitCurrent(), help: "fit the sheet in use; again: all sheets" })
    .add({ id: "bom", keys: ["B"], run: () => toggleBom(), check: () => bomOpts.open && bomOpts.tab === "bom", help: "bill of materials" })
    .add({ id: "checks", label: "Design checks", run: () => toggleBom(undefined, "checks"), check: () => bomOpts.open && bomOpts.tab === "checks" })
    .add({ id: "tolerance", label: "Tolerance runs", run: () => toggleBom(undefined, "tolerance"), check: () => bomOpts.open && bomOpts.tab === "tolerance" })
    .add({ id: "sweep", label: "Parameter sweep", run: () => toggleBom(undefined, "sweep"), check: () => bomOpts.open && bomOpts.tab === "sweep" })
    .add({ id: "listen", label: "Listen", run: () => toggleBom(undefined, "listen"), check: () => bomOpts.open && bomOpts.tab === "listen" })
    .add({ id: "power", label: "Power sweep", run: () => toggleBom(undefined, "power"), check: () => bomOpts.open && bomOpts.tab === "power" })
    .add({ id: "noise", label: "Noise and hum", run: () => toggleBom(undefined, "noise"), check: () => bomOpts.open && bomOpts.tab === "noise" })
    .add({ id: "rf", label: "RF analysis", run: () => toggleBom(undefined, "rf"), check: () => bomOpts.open && bomOpts.tab === "rf" })
    .add({ id: "code", label: "Code (Arduino, ESP32)", run: () => toggleBom(undefined, "code"), check: () => bomOpts.open && bomOpts.tab === "code" })
    .add({ id: "transient", label: "Transient", run: () => toggleBom(undefined, "transient"), check: () => bomOpts.open && bomOpts.tab === "transient" })
    .add({ id: "zoom-in", keys: ["+", "=", "NumpadAdd", "Equal"], anyCtrl: true, run: () => zoomBy(1.2), help: "zoom in · wheel zooms at the pointer", helpKeys: ["+"] })
    .add({ id: "zoom-out", keys: ["-", "NumpadSubtract", "Minus"], anyCtrl: true, run: () => zoomBy(1 / 1.2), help: "zoom out", helpKeys: ["-"] })
    .add({ id: "undo", menuId: "menu-undo", label: "Undo", icon: ICONS.undo, keys: ["Ctrl+Z"], prevent: true, inControls: true, run: undo, help: "undo" })
    .add({ id: "redo", menuId: "menu-redo", label: "Redo", icon: ICONS.redo, keys: ["Ctrl+Y", "Ctrl+Shift+Z"], prevent: true, inControls: true, run: redo, help: "redo (also Ctrl+Shift+Z)", helpKeys: ["Ctrl+Y"] })
    .add({ id: "copy", label: "Copy", icon: ICONS.copy, keys: ["Ctrl+C"], run: () => copySelection(), help: "copy" })
    .add({ id: "paste", label: "Paste", icon: ICONS.paste, keys: ["Ctrl+V"], prevent: true, run: () => paste(40, 40), help: "paste" })
    .add({ id: "select-all", label: "Select all", icon: ICONS["select-all"], keys: ["Ctrl+A"], prevent: true, run: selectAll, help: "select all" })
    .add({ id: "save", keys: ["Ctrl+S"], prevent: true, run: () => saveFile(), help: "save" })
    .add({ id: "save-as", keys: ["Ctrl+Shift+S"], prevent: true, run: () => saveFileAs(), help: "save as" })
    .add({ id: "open", keys: ["Ctrl+O"], prevent: true, inModal: atStart, run: () => openDialog(), help: "open" })
    .add({ id: "print", keys: ["Ctrl+P"], prevent: true, inInputs: true, run: () => openPrintDialog(), help: "print the sheet, all sheets or the bill of materials" })
    .add({ id: "simulate", keys: ["Ctrl+Enter"], prevent: true, run: () => runSim("full"), help: "simulate until settled" })
    .add({ id: "board", keys: ["Alt+B"], prevent: true, inInputs: true, run: showBoard, help: "the board layout (Alt+S in the Board window comes back)" })
    .add({ id: "board-tab", label: "Windows as tabs", run: () => setBoardTab(!isBoardTab()), check: isBoardTab })
    .add({ id: "help", keys: ["F1"], inInputs: true, inModal: true, prevent: true, run: toggleHelp, help: "this help (also ?)" })
    .add({ id: "find", menuId: "menu-find", label: "Find…", icon: Icons.svg("search"), keys: ["Ctrl+F"], inInputs: true, inControls: true, prevent: true, run: () => finder && finder.open(), help: "find a part, value or net on every sheet; Enter: the next one (also Edit ▾ → Find…)" })
    .add({ id: "command-search", keys: ["Ctrl+K"], inModal: atStart, inInputs: true, inControls: true, prevent: true, run: () => (cmdSearch.isOpen() ? cmdSearch.close() : cmdSearch.open()), help: "command search: every menu item, button and example by name (Help ▾ → Command search…)" })
    .add({ id: "help-alt", keys: ["?"], prevent: true, inModal: true, run: toggleHelp })
    .add({ id: "inspector", label: "Inspector", run: () => setDrawer(!document.body.classList.contains("insp-open")), check: () => document.body.classList.contains("insp-open") })
    .add({ id: "blocks", label: "Blocks…", title: "Reusable blocks: place a saved stage or channel again, rename, keep in your library", run: () => blocks.openDialog() })
    .add({ id: "block-make", label: "Make block from selection…", title: "The selected parts and their wires become a block you can place many times; a value changed on any copy changes on all", when: () => S.sel.comps.size > 0, run: () => blocks.openDialog("make") })
    .add({ id: "block-update", label: "Update block from selection", title: "The selected copy, with parts or wires added or moved, becomes the block; every other copy is drawn again from it", when: () => blocks.canUpdate(), run: () => blocks.update() })
    .add({ id: "block-select", label: "Select this copy", title: "Select the parts and wires of this copy of the block", when: () => !!blocks.member(), run: () => blocks.selectCopy() })
    .add({ id: "block-detach", label: "Detach from block", title: "This copy's parts become ordinary parts with values of their own", when: () => !!blocks.member(), run: () => blocks.detach() })
    .add({ id: "sheet-make", label: "Make sheet from selection…", title: "The selected stage moves to a sheet of its own; a sheet symbol takes its place, with a pin wherever a wire crossed its edge. Place more instances of it (a second channel) from Blocks…", when: () => S.sel.comps.size > 0, run: () => blocks.openDialog("sheet") })
    .add({ id: "sheet-open", label: "Open sheet", title: "Step into this sheet symbol's sheet (double-click does too)", when: () => { const c = S.comps.find(k => S.sel.comps.has(k.id)); return !!c && c.type === "sheetsym"; }, run: () => hier.enter(S.comps.find(k => S.sel.comps.has(k.id))) })
    .add({ id: "sheet-up", label: "Up to the sheet above", keys: ["Alt+Backspace"], prevent: true, title: "Back to the sheet holding this sheet's symbol", when: () => !!(currentSheet() || {}).sheetOf, run: () => hier.leave(), help: "from a hierarchical sheet up to the sheet above" })
    .add({ id: "add-part", label: "Add part by number…", icon: ICONS.chip, keys: ["Shift+A"], prevent: true, title: "Type a maker's part number (OPA2134, IRF540N, 2N3819): its SPICE model is found online, its pins matched and it is placed with a symbol and package", run: () => addPart.open(), help: "add a part by its maker's part number (model found online)" })
    .add({ id: "settings", label: "Settings…", title: "Part animations on or off", run: () => CadSettings.openDialog() })
    .add({ id: "renumber", menuId: "menu-renumber", label: "Renumber designations", title: "Letter code (R, C, D, Q, V …) and number for every part, in reading order", run: () => renumber() })
    .add({ id: "volts", run: () => toggleView("showVolts"), check: () => S.showVolts })
    .add({ id: "amps", run: () => toggleView("showAmps"), check: () => S.showAmps })
    .add({ id: "legend", run: () => { toggleView("showLegend"); try { localStorage.setItem(LEGEND_KEY, S.showLegend ? "1" : "0"); } catch (e) {} }, check: () => S.showLegend })
    .add({ id: "live", run: () => setLive(!S.sim.live), check: () => S.sim.live })
    .add({ id: "anim", run: () => setAnim(!S.anim.on), check: () => S.anim.on });

  function onKeyDown(e) {
    const tag = (e.target.tagName || "").toUpperCase(), typing = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
    // the AI is drawing on the sheet: no edits until it is done; Esc stops it
    if (S.design && S.design.busy && !typing && !inDialog(e)) {
      if (e.key === "Escape") { e.preventDefault(); design.stop(); return; }
      if (S.design.live && !/^F\d+$/.test(e.key)) { e.preventDefault(); return; }
    }
    // Space rotates: at once while placing or dragging parts; otherwise on letting go of a tap, since
    // Space held down while dragging the sheet pans it. Never a page scroll or a click on a focused button.
    if (e.key === " ") {
      if (typing || inDialog(e) || openModal()) return;
      e.preventDefault(); if (e.repeat) return;
      if (S.placing || (S.drag && S.drag.kind === "comps")) { cmds.run("rotate", e); return; }
      S.spaceDown = true; S.spacePanned = false; canvas.style.cursor = "grab"; return;
    }
    cmds.key(e);
  }
  // a dialog's or a menu's buttons keep Space for themselves
  const inDialog = e => !!(e.target.closest && e.target.closest(".modal, .menu-list"));
  function onKeyUp(e) {
    if (e.key !== " " || !S.spaceDown) return;
    e.preventDefault();
    const tap = !S.spacePanned;
    S.spaceDown = false; canvas.style.cursor = "";
    if (tap && !S.drag) cmds.run("rotate", e);
  }

  function updateHover(m) {
    const pin = hitPin(m.wx, m.wy);
    let net, label = "", wireI = "";
    const T = S.sim.topo || topo();
    if (pin) { net = T.pinNet.get(pin.c.id + ":" + pin.p.id); label = pin.c.type === "netlabel" ? `net ${pin.c.params.name || "(no name)"} (net label)` : pin.c.type === "offsheet" ? `${pin.c.params.name || "connector"} (also at ${refText(connRefs(pin.c)) || "no other place"})` : pin.c.type === "rail" ? `${pin.c.params.name || "rail"} ${LIB.rail.value(pin.c)}` : `${pin.c.label || LIB[pin.c.type].name} ${pin.p.name || pin.p.id}`; }
    else {
      const w = hitWire(m.wx, m.wy);
      if (w) { net = (S.sim.topo || topo()).wireNet.get(w.id); const nm = netName(net, S.sim.topo || topo()); label = nm ? `wire · net ${nm}` : "wire"; const wc = S.sim.result && wireCurrents(), i = wc ? wc.currents.get(w.id) : undefined; if (typeof i === "number") wireI = (isH(w) ? (i > 0 === w.x2 > w.x1 ? "→" : "←") : (i > 0 === w.y2 > w.y1 ? "↓" : "↑")) + fmtEng(Math.abs(i), "A", 2); }
    }
    let cursor = "";
    if (S.spaceDown) cursor = "grab";
    else if (S.tool === "probe") cursor = "crosshair";
    else if (S.placing || S.placingBlock || S.wiring || S.busing || S.unfold || S.tool === "wire" || S.tool === "bus" || pin) cursor = "crosshair";
    else if (playing() && S.tool === "select" && hitComp(m.wx, m.wy) && (() => { const k = hitComp(m.wx, m.wy); return playKnob(k) || k.type === "encoder" || k.type === "optenc" || (k.type === "chip" && (k.params.model === "AS5600" || k.params.model === "AS5048B" || k.params.model === "MPR121" || CadLib.IMUS.has(k.params.model) || CadLib.TOFS.has(k.params.model))) || k.type === "irremote" || k.type === "presence" || k.type === "sonar" || k.type === "irdist" || k.type === "linesens" || ["loadcell", "fsr", "hall", "reed", "endstop", "touch"].includes(k.type) || LIB[k.type].flip || (k.type === "jack" && !!(CadLib.JACKS[k.params.kind] || {}).sw); })()) { const k = hitComp(m.wx, m.wy); cursor = playKnob(k) ? (k.rot & 1 ? "ns-resize" : "ew-resize") : "pointer"; }
    else if (!pin) { const w = hitWire(m.wx, m.wy); if (w) cursor = isH(w) ? "ns-resize" : "ew-resize"; else if (hitComp(m.wx, m.wy)) cursor = "move"; }
    if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
    const el = document.getElementById("status-hover");
    if (net === undefined) { el.textContent = `x ${snap(m.wx)}  y ${snap(m.wy)}`; return; }
    const dc = netDC(net), wave = netWave(net), st = wave ? stats(wave) : null;
    el.textContent = `${label}: ` + (net === 0 ? "ground (0 V)" : (dc === null ? "not simulated" : `DC ${fmtEng(dc, "V", 2)}` + (st && st.pp > 1e-4 ? ` · AC ${fmtEng(st.rmsAC, "Vrms", 2)} (${fmtEng(st.pp, "Vpp", 2)}) · avg ${fmtEng(st.mean, "V", 2)}` : "") + (wireI ? ` · I ${wireI} DC` : "")));
  }

  // Voltmeter probe (P): the card at the pointer, the pinned card and the glow on the probed net (cad-probe.js)
  const { drawProbeGlow, drawProbes, probeAt, probeRead } = CadProbe({ S, LIB, acDigits, compPins, desig, fmtEng, getCtx: () => ctx, hitPin, hitWire, isH, netDC, netWave, render, signalFreq, stats });

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------
  function render() {
    updateHScroll();   // at once, not on the next frame: a page in the background gets none
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(draw);
  }

  // Zooming and panning with the wheel (or dragging the view) move and stretch the picture
  // last drawn (a CSS transform on the canvas, which costs the page next to nothing) until the
  // view rests for GESTURE_MS: a big circuit with its stickers and the animation takes longer to
  // draw than a wheel notch lasts. It is drawn anew on the way, at most every REDRAW_MS, once
  // the picture leaves more than a sixth of the view bare or is stretched past twice its size.
  const GESTURE_MS = 160, REDRAW_MS = 100;
  let drawnView = null, drawnAt = 0, gestureAt = 0, gestureTimer = null, stretched = false;
  function gesture() {
    gestureAt = performance.now();
    clearTimeout(gestureTimer);
    gestureTimer = setTimeout(() => { gestureTimer = null; gestureAt = 0; render(); }, GESTURE_MS);
  }
  function stretch(rel, x0, y0) {
    stretched = rel !== null;
    canvas.style.transform = stretched ? `translate(${x0}px, ${y0}px) scale(${rel})` : "";
  }

  function draw() {
    renderQueued = false;
    const W = canvas.clientWidth, H = canvas.clientHeight, v = S.view;
    if (gestureAt && drawnView && !forceRecord && (!S.drag || S.drag.kind === "pan") && !S.wiring && !S.placing) {
      const rel = v.scale / drawnView.scale, x0 = v.ox - drawnView.ox * rel, y0 = v.oy - drawnView.oy * rel;
      const bare = Math.max(0, x0, y0, W - (x0 + W * rel), H - (y0 + H * rel));
      if ((rel <= 2 && bare <= Math.min(W, H) / 6) || performance.now() - drawnAt < REDRAW_MS) { stretch(rel, x0, y0); return; }
    }
    if (stretched) stretch(null);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    drawScene(W, H);
    drawOverlays(W, H);
    drawnView = { scale: v.scale, ox: v.ox, oy: v.oy }; drawnAt = performance.now();
  }
  // the drawing itself, in the view S.view, W × H (CSS pixels) at dpr
  function drawScene(W, H) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#0a0e14"; ctx.fillRect(0, 0, W, H);
    const { scale, ox, oy } = S.view;

    // grid dots: one path filled once (thousands of fillRect calls a frame made zooming out stutter)
    const step = scale < 0.6 ? 50 : (scale < 1.2 ? 20 : 10);
    const tl = toWorld(0, 0), br = toWorld(W, H);
    ctx.fillStyle = "#1a2433";
    const sz = Math.max(1, 1.4 * Math.min(scale, 1.5));
    ctx.beginPath();
    for (let x = Math.floor(tl.x / step) * step; x <= br.x; x += step)
      for (let y = Math.floor(tl.y / step) * step; y <= br.y; y += step)
        ctx.rect(x * scale + ox - sz / 2, y * scale + oy - sz / 2, sz, sz);
    ctx.fill();

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);
    const T = topo();

    // Only what lies on screen is drawn (a part's labels may stand a little off its symbol).
    // The texts of the sheets and parts are recorded, so the stickers can keep clear of them,
    // only on a frame that places the stickers anew: then everything is drawn and measured.
    const record = forceRecord || stickersDue();
    const M = 80 / Math.min(scale, 1), vx1 = tl.x - M, vy1 = tl.y - M, vx2 = br.x + M, vy2 = br.y + M;
    const seen = record ? () => true : (x1, y1, x2, y2) => x2 >= vx1 && x1 <= vx2 && y2 >= vy1 && y1 <= vy2;
    const compSeen = c => { const b = compBBox(c); return seen(b.x1, b.y1, b.x2, b.y2); };
    const wireSeen = w => seen(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2));
    const wires = record ? S.wires : S.wires.filter(wireSeen);
    view = { seen, wires };

    // drawing sheets lie behind everything
    if (record) {
      textBoxes = [];
      ctx.fillText = function (t, x, y, mw) { recordText(this, String(t), x, y); return CanvasRenderingContext2D.prototype.fillText.call(this, t, x, y, mw); };
    }
    recordingFrame = true;
    S.comps.forEach(c => { if (c.type === "frame" && compSeen(c)) drawComp(c, S.sel.comps.has(c.id), false); });
    recordingFrame = false;
    // wires
    ctx.lineCap = "round";
    drawAnimTint(T, wires);
    // with the voltages shown, wires that carry signal (AC) get a cyan glow under them (the animation tints them instead)
    if (S.showVolts && !S.anim.on && S.sim.result && S.sim.result.tran) {
      ctx.strokeStyle = "rgba(0,229,255,0.30)"; ctx.lineWidth = 7;
      wires.forEach(w => { const ac = netAC(T.wireNet.get(w.id)); if (ac && ac.signal) { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); } });
    }
    drawProbeGlow(T);
    wires.forEach(w => {
      const sel = S.sel.wires.has(w.id);
      ctx.strokeStyle = sel ? "#ffd54f" : "#3fb950";
      ctx.lineWidth = sel ? 3 : 2;
      ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke();
    });
    drawAnimDots(wires);
    // dangling wire ends
    ctx.fillStyle = "#ff7b72";
    T.degree.forEach((d, k) => {
      if (d !== 1 || T.pinAt.has(k)) return;
      const [x, y] = k.split(",").map(Number);
      if (!seen(x, y, x, y)) return;
      ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill();
    });
    // junction dots
    ctx.fillStyle = "#3fb950";
    ctx.beginPath();
    T.junctions.forEach(j => { if (seen(j.x, j.y, j.x, j.y)) { ctx.moveTo(j.x + 4, j.y); ctx.arc(j.x, j.y, 4, 0, Math.PI * 2); } });
    ctx.fill();

    // components
    S.comps.forEach(c => { if (c.type !== "frame" && compSeen(c)) drawComp(c, S.sel.comps.has(c.id), false); });
    // no-connect marks: an X on each pin left open on purpose (red when it is wired after all)
    ctx.lineWidth = 1.6;
    S.comps.forEach(c => { const nc = c.params.nc && ncPins(c); if (!nc || !nc.size || !compSeen(c)) return; compPins(c).forEach(p => {
      if (!nc.has(p.id)) return;
      ctx.strokeStyle = T.pinConnected.get(c.id + ":" + p.id) ? "#f85149" : "#58a6ff";
      ctx.beginPath(); ctx.moveTo(p.x - 4, p.y - 4); ctx.lineTo(p.x + 4, p.y + 4); ctx.moveTo(p.x + 4, p.y - 4); ctx.lineTo(p.x - 4, p.y + 4); ctx.stroke();
    }); });
    if (finder) finder.draw(ctx);
    if (record) delete ctx.fillText;

    // voltage and current stickers
    if ((S.showVolts || S.showAmps) && S.sim.result) drawStickers(T);
    drawDiff();
    blocks.drawOutlines();
    blocks.drawGhost();

    // placing ghost
    if (S.placing) {
      const g = { id: "ghost", type: S.placing.type, x: snap(S.mouse.wx), y: snap(S.mouse.wy), rot: S.placing.rot, params: Object.assign({}, LIB[S.placing.type].defaults, S.placing.params), label: "" };
      if (g.type === "tube") g.params.connection = tubeKind(tubeByName(g.params.tube)) === "pentode" ? "pentode" : "triode";
      ctx.globalAlpha = 0.55; drawComp(g, false, true);
      (S.placing.more || []).forEach(u => drawComp({ id: "ghost", type: g.type, x: g.x + u.dx, y: g.y + u.dy, rot: 0, params: Object.assign({}, LIB[g.type].defaults, u.params), label: "" }, false, true));
      ctx.globalAlpha = 1;
    }
    // wiring preview
    if (S.wiring) {
      const pin = hitPin(S.mouse.wx, S.mouse.wy);
      const tx = pin ? pin.p.x : snap(S.mouse.wx), ty = pin ? pin.p.y : snap(S.mouse.wy);
      const hFirst = S.wiring.hFirst === null ? Math.abs(tx - S.wiring.x) >= Math.abs(ty - S.wiring.y) : S.wiring.hFirst;
      ctx.strokeStyle = "#00e5ff"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      lRoute(S.wiring.x, S.wiring.y, tx, ty, hFirst).forEach(s => { ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke(); });
      ctx.setLineDash([]);
      ctx.fillStyle = "#00e5ff"; ctx.beginPath(); ctx.arc(S.wiring.x, S.wiring.y, 3.5, 0, Math.PI * 2); ctx.fill();
      if (isConnectionPoint(tx, ty)) { ctx.strokeStyle = "#00e5ff"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(tx, ty, 6, 0, Math.PI * 2); ctx.stroke(); }
    }
    // a bus being drawn, a signal being taken from a bus
    if (S.busing) {
      const B = S.busing, tx = snap(S.mouse.wx), ty = snap(S.mouse.wy), hFirst = B.hFirst === null ? Math.abs(tx - B.x) >= Math.abs(ty - B.y) : B.hFirst;
      ctx.save(); ctx.strokeStyle = "#00e5ff"; ctx.lineCap = "round"; ctx.lineWidth = 5;
      B.segs.forEach(s => { ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke(); });
      ctx.setLineDash([8, 6]); lRoute(B.x, B.y, tx, ty, hFirst).forEach(s => { ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke(); });
      ctx.restore();
    }
    if (S.unfold) {
      const u = S.unfold, tx = snap(S.mouse.wx), ty = snap(S.mouse.wy);
      ctx.save(); ctx.strokeStyle = "#00e5ff"; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      unfoldRoute(u, tx, ty).forEach(s => { ctx.beginPath(); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[2], s[3]); ctx.stroke(); });
      ctx.setLineDash([]); ctx.globalAlpha = 0.7;
      drawComp({ id: "ghost", type: "netlabel", x: tx, y: ty, rot: tx < u.x ? 2 : 0, params: { name: u.name }, label: "" }, false, true);
      ctx.restore();
    }
    // box selection
    if (S.drag && S.drag.kind === "box") {
      const d = S.drag;
      ctx.strokeStyle = "#00e5ff"; ctx.lineWidth = 1 / scale; ctx.setLineDash([4 / scale, 3 / scale]);
      ctx.fillStyle = "rgba(0,229,255,0.06)";
      ctx.fillRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      ctx.strokeRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0));
      ctx.setLineDash([]);
    }
  }
  // what stands over the drawing in screen space: the empty-sheet hint, legend, animation's time line, probe cards
  function drawOverlays(W, H) {
    const T = topo();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!S.comps.length && !S.wires.length) {
      ctx.fillStyle = "#5c6b80"; ctx.textAlign = "center"; ctx.font = "15px system-ui, sans-serif";
      ctx.fillText("Empty sheet — pick parts from the left panel and click to place them.", W / 2, H / 2 - 12);
      ctx.font = "13px system-ui, sans-serif";
      ctx.fillText("Click a pin to start a wire · wheel zooms · Space or middle-drag pans", W / 2, H / 2 + 12);
      ctx.textAlign = "left";
    }
    if (S.showLegend) drawLegend(H - (document.getElementById("hscroll").hidden ? 0 : 18)); else legendBox = null;
    drawAnimHud();
    drawProbes(T, W, H);
  }
  // Compare with a revision (cad-rev-dialog.js), on the drawing: parts added in green, changed in
  // amber, moved in blue, and the parts and wires taken out drawn faintly in red where they were;
  // the change being looked at is drawn thicker
  const DIFF_COL = { added: "#3fb950", changed: "#ffb300", moved: "#79c0ff", removed: "#ff7b72" };
  // the frame a point lies on, by its order (marks are stepped through sheet by sheet)
  const frameIndex = (x, y) => { const i = frames().findIndex(f => { const b = compBBox(f); return x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2; }); return i < 0 ? 1e6 : i; };
  function showDiff(d) {
    if (d) d.marks.sort((p, q) => (frameIndex(p.comp.x, p.comp.y) - frameIndex(q.comp.x, q.comp.y)) || (p.comp.y - q.comp.y) || (p.comp.x - q.comp.x));
    S.revDiff = d || null; render();
  }
  // a part as drawn: an old revision's part gets the library's defaults, as loading it would
  const asDrawn = c => (LIB[c.type] ? Object.assign({}, c, { params: Object.assign({}, LIB[c.type].defaults, c.params) }) : null);
  function diffBox(m) { const c = asDrawn(m.comp); return c ? compBBox(c) : null; }
  function drawDiff() {
    const D = S.revDiff; if (!D) return;
    const sc = S.view.scale, cur = D.marks[D.idx];
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,123,114,0.75)"; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    D.wiresRemoved.forEach(w => { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); });
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(63,185,80,0.45)"; ctx.lineWidth = 7;
    D.wiresAdded.forEach(w => { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); });
    D.marks.forEach(m => {
      const c = asDrawn(m.comp); if (!c) return;
      if (m.kind === "removed") { ctx.globalAlpha = 0.4; drawComp(c, false, true); ctx.globalAlpha = 1; }
      const b = compBBox(c), pad = 8, on = m === cur;
      ctx.strokeStyle = DIFF_COL[m.kind]; ctx.lineWidth = (on ? 3 : 1.6) / Math.min(sc, 1);
      if (m.kind === "removed") ctx.setLineDash([5 / Math.min(sc, 1), 4 / Math.min(sc, 1)]);
      if (on) { ctx.fillStyle = DIFF_COL[m.kind] + "22"; ctx.fillRect(b.x1 - pad, b.y1 - pad, b.x2 - b.x1 + 2 * pad, b.y2 - b.y1 + 2 * pad); }
      ctx.strokeRect(b.x1 - pad, b.y1 - pad, b.x2 - b.x1 + 2 * pad, b.y2 - b.y1 + 2 * pad);
      ctx.setLineDash([]);
    });
    ctx.restore();
  }
  // the view centred on change i, close enough to read it
  function focusDiff(i) {
    const D = S.revDiff; if (!D || !D.marks.length) return;
    D.idx = (i + D.marks.length) % D.marks.length;
    const b = diffBox(D.marks[D.idx]);
    if (b) {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      const s = Math.max(S.view.scale, Math.min(1.6, Math.min(W / 3 / Math.max(b.x2 - b.x1, 40), H / 3 / Math.max(b.y2 - b.y1, 40))));
      S.view.scale = s; S.view.ox = W / 2 - (b.x1 + b.x2) / 2 * s; S.view.oy = H / 2 - (b.y1 + b.y2) / 2 * s;
      updateZoomLabel();
    }
    render();
  }
  // a small picture of the first sheet, in the editor's colours, for a revision (data: URL)
  function thumbnail(maxW = 640) {
    try {
      // the circuit of the first sheet, not the whole sheet with its title block: in a small picture
      // that left the circuit a few faint lines; widened to the picture's shape (480 × 340)
      const f = frames()[0] || null, d = drawingBox(f);
      let area = f;
      if (d) {
        const want = 480 / 340, w = d.x2 - d.x1, h = d.y2 - d.y1, cx = (d.x1 + d.x2) / 2, cy = (d.y1 + d.y2) / 2;
        // not closer than about half the sheet's width: a lone part (a board with its sketch) stays its size
        const fw = f ? compBBox(f).x2 - compBBox(f).x1 : 0, W = Math.max(w, h * want, fw * 0.45), H = W / want;
        area = { box: { x1: cx - W / 2, y1: cy - H / 2, x2: cx + W / 2, y2: cy + H / 2 }, sheet: f };
      }
      // drawn at least as wide as the picture (a small area at 100 dpi would come out smaller)
      const dpi = area && area.box ? Math.max(100, maxW / ((area.box.x2 - area.box.x1) / CadLib.MM / 25.4)) : 100;
      const { canvas: big } = renderPNG(area, dpi, "screen");
      const k = Math.min(1, maxW / big.width), cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.round(big.width * k)); cv.height = Math.max(1, Math.round(big.height * k));
      const g = cv.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(big, 0, 0, cv.width, cv.height);
      const webp = cv.toDataURL("image/webp", 0.8);
      return /^data:image\/webp/.test(webp) ? webp : cv.toDataURL("image/png");
    } catch (e) { return null; }
  }

  // what the colours on the sheet mean: only the marks that are showing
  function legendRows() {
    const r = S.sim.result; if (!r || !(S.showVolts || S.showAmps || S.anim.on)) return [];
    const rows = [], ac = S.showVolts && r.tran;
    if (S.anim.on && animData()) rows.push({ anim: "dots", text: "AC current: dots swing with it (mostly AC)" }, { anim: "dcdots", text: "DC current: dots flow steadily (mostly DC)" }, { anim: "up", text: "node swinging up (above its DC)" }, { anim: "down", text: "node swinging down" });
    else if (ac) rows.push({ glow: true, text: "signal: AC on the wire (≥ 1 % of its DC)" });
    if (S.showVolts) rows.push({ tag: "250V", fg: "#ffd54f", line: "rgba(255,213,79,0.35)", text: "DC voltage of the node" });
    if (ac) rows.push({ tag: "~1.2Vrms", fg: "#00e5ff", line: "rgba(0,229,255,0.45)", text: "AC on the node, rms" });
    if (S.showAmps) rows.push({ tag: "↓1.2mA", fg: "#d2a8ff", line: "rgba(210,168,255,0.45)", text: "DC current and its direction" });
    return rows;
  }
  function drawLegend(H) {
    const rows = legendRows(); if (!rows.length) { legendBox = null; return; }
    ctx.save();
    if (legendHover) ctx.globalAlpha = 0.12;
    ctx.font = "10px ui-monospace, monospace";
    const sw = 58, lh = 16, tw = Math.max(...rows.map(q => ctx.measureText(q.text).width)), w = sw + tw + 18, h = rows.length * lh + 10, x0 = 8, y0 = H - h - 8;
    ctx.font = "9px ui-monospace, monospace";
    ctx.fillStyle = "rgba(10,14,20,0.88)"; ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = "#26344a"; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    rows.forEach((q, i) => {
      const y = y0 + 5 + i * lh + lh / 2, x = x0 + 6;
      if (q.anim) {
        ctx.lineCap = "round";
        const dots = q.anim === "dots" || q.anim === "dcdots";
        if (!dots) { ctx.strokeStyle = q.anim === "up" ? "rgba(255,150,60,0.6)" : "rgba(70,160,255,0.6)"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + sw - 8, y); ctx.stroke(); }
        ctx.strokeStyle = "#3fb950"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + sw - 8, y); ctx.stroke();
        if (dots) { ctx.fillStyle = q.anim === "dots" ? "rgba(255,247,194,0.95)" : "rgba(210,168,255,0.95)"; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(x + 8 + k * 11, y, 2.2, 0, Math.PI * 2); ctx.fill(); } }
      } else if (q.glow) {
        ctx.lineCap = "round"; ctx.strokeStyle = "rgba(0,229,255,0.30)"; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + sw - 8, y); ctx.stroke();
        ctx.strokeStyle = "#3fb950"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 4, y); ctx.lineTo(x + sw - 8, y); ctx.stroke();
      } else {
        const tw2 = ctx.measureText(q.tag).width + 6;
        ctx.fillStyle = "rgba(10,14,20,0.85)"; ctx.fillRect(x, y - TAG_H / 2, tw2, TAG_H);
        ctx.strokeStyle = q.line; ctx.lineWidth = 0.8; ctx.strokeRect(x, y - TAG_H / 2, tw2, TAG_H);
        ctx.fillStyle = q.fg; ctx.fillText(q.tag, x + 3, y + 3);
      }
      ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = "#8b949e"; ctx.fillText(q.text, x + sw + 4, y + 3.5); ctx.font = "9px ui-monospace, monospace";
    });
    ctx.restore();
    legendBox = { x: x0, y: y0, w, h, rows: rows.map(q => q.text) };
  }
  let legendBox = null, legendHover = false;

  // Reference designation as shown on the diagram: the label as typed, e.g. R1, V1.2
  function desig(c) { return c.label || ""; }

  // the pin numbers beside the leads (CadLib.pinLabels lays them out: tubes, op-amps, chip amps, logic)
  function drawPinNumbers(c, sel) {
    ctx.save();
    ctx.fillStyle = sel ? COL.bodySel : COL.value;
    for (const t of CadLib.pinLabels(c, flipX(c), new Set(compPins(c).map(p => p.id)))) {
      ctx.font = `${t.size}px ui-monospace, Menlo, monospace`;
      ctx.textAlign = t.align; ctx.textBaseline = t.baseline;
      if (t.vertical) { ctx.save(); ctx.translate(c.x + t.x, c.y + t.y); ctx.rotate(-Math.PI / 2); ctx.fillText(t.text, 0, 0); ctx.restore(); } else ctx.fillText(t.text, c.x + t.x, c.y + t.y);
    }
    ctx.restore();
  }
  // a tube's anode temperature (CadLib.anodeTemp) from its average dissipation, kept with the
  // simulation's result so the sheet's redraws do not work it out again
  function anodeHeat(c) {
    const r = S.sim.result; if (!r) return null;
    const cache = r._heat || (r._heat = new Map());
    if (!cache.has(c.id)) { const d = tubeData(c); cache.set(c.id, d && d.dc && d.kind !== "rectifier" && d.paMax > 0 ? CadLib.anodeTemp(d.metrics ? d.metrics.pAvg : d.dc.vak * d.dc.ia, d.paMax) : null); }
    return cache.get(c.id);
  }
  // the symbol itself, turned and mirrored (what drawComp draws before the labels and pins)
  function drawBody(c, sel, ghost) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate((c.rot & 3) * Math.PI / 2);
    const mirrored = flipX(c) < 0, ownFill = Object.prototype.hasOwnProperty.call(ctx, "fillText"), prevFill = ctx.fillText;
    if (mirrored) {
      ctx.scale(-1, 1);
      // text inside a symbol (switch A/B, generator G) stays readable: un-mirror it about its anchor
      ctx.fillText = function (t, x, y, mw) {
        this.save(); this.translate(x, y); this.scale(-1, 1);
        const a = this.textAlign; this.textAlign = a === "left" || a === "start" ? "right" : a === "right" || a === "end" ? "left" : a;
        prevFill.call(this, t, 0, 0, mw); this.restore();
      };
    }
    ctx.strokeStyle = sel ? COL.bodySel : (c.type === "ground" ? "#8b949e" : (c.type === "vdc" || c.type === "rail" || (c.type === "offsheet" && CadLib.isSupplyName(c.params.name)) || c.type === "isrc" || c.type === "vcvs" || c.type === "vccs" || c.type === "ptx" || c.type === "ptx_cat" || c.type === "htx" || c.type === "sovtx" || c.type === "mains" ? "#ff9e64" : (c.type === "siggen" || c.type === "rfport" || c.type === "pickup" || c.type === "phono" ? "#00e5ff" : c.type === "offsheet" ? COL.text : COL.body)));
    ctx.lineWidth = 2;
    c._sel = sel;
    // the parts' animations, unless Settings turned them off (CadSettings): drawn plain then
    const live = !ghost && !S.printing && CadSettings.animations();
    if (["led", "vactrol", "neon", "gasreg", "hgrect"].includes(c.type) && live) c._lit = ledLevel(c);
    if (c.type === "hgrect" && live) c._heat = heaterLevel(c);
    if (c.type === "lamp" && live) c._lit = lampLevel(c);
    if (c.type === "nixie" && live) { const n = nixieLevel(c); if (n) { c._digit = n.digit; c._lit = n.lit; c._dl = n.dl; c._dr = n.dr; } }
    if (c.type === "vfd" && live) c._vfd = vfdLevel(c);
    if (c.type === "lcd" && !ghost) { const l = lcdLevel(c, live); c._lcd = l.snap; c._lcdTime = l.time; }
    if (c.type === "meter" && live) c._needle = needleLevel(c);
    if (c.type === "eye" && live) c._eye = eyeLevel(c);
    if (c.type === "tube" && live) { const h = anodeHeat(c); if (h) c._hot = h.glow; c._heat = heaterLevel(c); }
    // a relay drawn pulled in when the simulation has it so (under Animate, at the cycle's phase)
    if ((c.type === "relay" || c.type === "delayrelay") && live) c._on = !!relayOn(c);
    // a lit mains switch's neon: glowing while switched on in a simulated circuit
    if (c.type === "mainssw" && live) c._lit = c.params.pos === "on" && !!S.sim.result;
    if (c.type === "servo" && live) c._ang = servoLevel(c);
    // motors under Animate turn on at the speed the run ended with (fast ones shown slowed down), Run live as it goes
    if (c.type === "stepper" && live) { const d = chipState(c); c._ang = d && d.final && d.final.driven ? spinAngle(d.final.angle, d.final.moving ? d.final.speed * 60 / d.final.per : 0) : null; }
    if (SPINNERS.includes(c.type) && live) { const d = chipState(c); c._ang = d && d.final ? spinAngle(d.final.angle, d.final.rpm || 0) : null; }
    if ((c.type === "encoder" || c.type === "optenc") && live) { const a = encoderAnim(c); if (a !== null) c._encPos = a; }
    if (c.type === "solenoid" && live) { const d = chipState(c); c._pos = d && d.final ? d.final.pos : null; }
    if (c.type === "linact" && live) { const d = chipState(c); c._pos = d && d.final && d.final.pos !== null ? d.final.pos : null; }
    if (c.type === "motorpot" && live) { const d = chipState(c); c._pos = d && d.final && d.final.pos !== null ? d.final.pos : null; }
    if (c.type === "irrecv" && live) { const q = S.live && S.live.on ? partState(c) : null, was = irSeen.get(c.id), now = Date.now(); if (q && (!was || was.n !== q.frames)) irSeen.set(c.id, { n: q.frames, t: was ? now : 0 }); c._lit = !!(q && (q.low || q.held || now - irSeen.get(c.id).t < 250)); }
    if (c.type === "buzzer" && live) c._lit = buzzerOn(c);
    if ((c.type === "sonar" || c.type === "presence") && live) { const q = S.live && S.live.on ? partState(c) : null; c._lit = !!(q && (c.type === "sonar" ? q.high : q.on)); }
    DRAW[c.type](ctx, c);
    delete c._sel; delete c._ang; delete c._encPos; delete c._pos; delete c._lit; delete c._on; delete c._eye; delete c._hot; delete c._heat; delete c._digit; delete c._dl; delete c._dr; delete c._vfd; delete c._needle; delete c._lcd; delete c._lcdTime;
    if (mirrored) { if (ownFill) ctx.fillText = prevFill; else delete ctx.fillText; }
    ctx.restore();
  }
  // a part's symbol and pin numbers into another context (the KiCad export's ShapeCanvas), as printed
  function drawSymbol(target, c) {
    const keep = ctx; ctx = target; S.printing = true;
    try { drawBody(c, false, false); if (LIB[c.type].pinSpots || c.type === "tube") drawPinNumbers(c, false); }
    finally { ctx = keep; S.printing = false; }
  }
  function drawComp(c, sel, ghost) {
    const def = LIB[c.type];
    drawBody(c, sel, ghost);

    if (c.type === "scope" && !S.printing) drawScopeScreen(c);
    if (c.type === "mcu" && !ghost) {
      // its own name over the board; a dashed frame round the board whose sketch is in the Code tab
      const b = compBBox(c), name = String(c.params.name || "").trim();
      if (name) { ctx.save(); ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.textAlign = "right"; ctx.fillStyle = sel ? COL.bodySel : "#ff9e64"; ctx.fillText(name, b.x2 - 2, b.y1 - 5); ctx.restore(); }
      if (!S.printing && mcu && mcu.editing() === c.id) { ctx.save(); ctx.strokeStyle = COL.bodySel; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.strokeRect(b.x1 - 6, b.y1 - 6, b.x2 - b.x1 + 12, b.y2 - b.y1 + 12); ctx.restore(); }
    }
    if (isLocked(c) && !S.printing && !ghost) {
      // padlock in the filing margin, outside the frame: shows the sheet stays put
      ctx.save(); ctx.translate(c.x + 34, c.y + 34); ctx.strokeStyle = ctx.fillStyle = sel ? COL.bodySel : "#8b949e"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -6, 5, Math.PI, 0); ctx.stroke(); ctx.fillRect(-8, -6, 16, 12);
      ctx.restore();
    }

    // pins
    if (!ghost && !S.printing && c.id !== "preview") {
      const T = topo(), nc = ncPins(c);
      compPins(c).forEach(p => {
        const conn = T.pinConnected.get(c.id + ":" + p.id);
        if (conn || nc.has(p.id) || (c.type === "scope" && /^CH/.test(p.id))) return;   // probe inputs are optional; a no-connect X is drawn instead
        ctx.strokeStyle = "#ff7b72"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.stroke();
      });
    }
    if (c.type === "hport") {
      // the port's name beyond its flag, upright whichever way it points
      const d = [[1, 0], [0, 1], [-1, 0], [0, -1]][c.rot & 3], tx = c.x + d[0] * 30, ty = c.y + d[1] * 30;
      ctx.textAlign = d[0] > 0 ? "left" : d[0] < 0 ? "right" : "center"; ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.fillStyle = sel ? COL.bodySel : "#d2a8ff";
      ctx.fillText(c.params.name || "", tx, d[1] > 0 ? ty + 8 : d[1] < 0 ? ty - 4 : ty + 4);
      if (!c.block && !S.printing) { ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = "#ff7b72"; ctx.fillText("not on a hierarchical sheet", tx, (d[1] > 0 ? ty + 8 : d[1] < 0 ? ty - 4 : ty + 4) + 12); }
      ctx.textAlign = "left";
      return;
    }
    if (c.type === "sheetsym") {
      // the instance's name over the box, the sheet's (the block's) under it
      const w = +c.params.w || 160, h = +c.params.h || 100;
      ctx.textAlign = "left"; ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.fillStyle = sel ? COL.bodySel : COL.text;
      ctx.fillText((c.params.title ? c.params.title + " · " : "") + (c.params.name || "Sheet"), c.x, c.y - 5);
      const f = hier.frameOf(c.params.inst);
      ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = COL.value;
      ctx.fillText(f ? `sheet ${sheetNo(f)} ↓` : "no sheet yet", c.x, c.y + h + 12);
      ctx.textAlign = "left"; void w;
      return;
    }
    if (c.type === "bus") {
      // the name over the start of its first segment; a 45° entry where a wire ends on it
      const segs = busSegs(c), f = segs[0];
      if (f) {
        ctx.textAlign = "left"; ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.fillStyle = sel ? COL.bodySel : "#79c0ff";
        ctx.fillText(c.params.name || "", Math.min(f[0], f[2]) + 4, Math.min(f[1], f[3]) - 6);
      }
      ctx.save(); ctx.strokeStyle = sel ? COL.bodySel : "#79c0ff"; ctx.lineWidth = 2; ctx.lineCap = "round";
      S.wires.forEach(w => [[w.x1, w.y1, w.x2, w.y2], [w.x2, w.y2, w.x1, w.y1]].forEach(([x, y, ox, oy]) => {
        const q = segs.find(s => onSeg(s, x, y)); if (!q) return;
        // a short diagonal from the bus out along the wire's side
        const h = q[1] === q[3], away = h ? Math.sign(oy - y) || 1 : Math.sign(ox - x) || 1;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(h ? x + 6 : x + 6 * away, h ? y + 6 * away : y + 6); ctx.stroke();
      }));
      ctx.restore();
      return;
    }
    if (c.type === "netlabel") {
      // the name upright above its point (left of it when turned to face left); one label alone
      // is fine: it names the net (for the board, the probe, the exports)
      const left = (c.rot & 3) === 2, fd = ghost ? null : breakDir(c);
      if (fd !== null) {
        // the line is broken off here and goes on at the other arrows of this name
        const f = CadLib.netEnd(c.params.name, fd);
        const path = pts => { ctx.beginPath(); pts.forEach((q, k) => ctx[k ? "lineTo" : "moveTo"](c.x + q[0], c.y + q[1])); };
        ctx.fillStyle = sel ? COL.bodySel : COL.text;
        if (f.open) { ctx.strokeStyle = sel ? COL.bodySel : "#ff9e64"; ctx.lineWidth = 2; f.open.forEach(pts => { path(pts); ctx.stroke(); }); ctx.fillStyle = sel ? COL.bodySel : "#ff9e64"; }   // (a supply: as the rail symbol)
        else { path(f.poly); ctx.closePath(); ctx.fill(); }
        ctx.textAlign = f.align; ctx.font = "bold 11px ui-monospace, Menlo, monospace";
        ctx.fillText(c.params.name || "", c.x + f.tx, c.y + f.ty);
        ctx.textAlign = "left";
        return;
      }
      ctx.textAlign = left ? "right" : "left"; ctx.font = "bold 11px ui-monospace, Menlo, monospace";
      ctx.fillStyle = sel ? COL.bodySel : COL.text;
      ctx.fillText(c.params.name || "", c.x + (left ? -3 : 3), c.y - 5);
      // (no mark at the point itself: beside a wire it would read as one more wire; only while it is placed or selected)
      if (ghost || sel) { ctx.strokeStyle = sel ? COL.bodySel : COL.text; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x, c.y - 4); ctx.stroke(); }
      ctx.textAlign = "left";
      return;
    }
    if (c.type === "offsheet") {
      // the name at the arrow, as a net label's; under it the place of the other end when that is
      // on another sheet (sheet/zone), or that there is none. A supply says its name alone
      const d = connDir(c), f = CadLib.netEnd(c.params.name, d), refs = connRefs(c), away = f.open ? [] : connRefs(c, true), up = d === 3;
      const note = !refs.length ? "no partner" : refText(away), show = !!note && c.id !== "preview" && !ghost;   // a module's preview is not on the sheet: no partners to name
      ctx.textAlign = f.align; ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.fillStyle = sel ? COL.bodySel : f.open ? "#ff9e64" : COL.text;
      ctx.fillText(c.params.name || "", c.x + f.tx, c.y + f.ty - (show && up ? 12 : 0));
      ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = refs.length ? COL.value : "#ff7b72";
      if (show) ctx.fillText(note, c.x + f.tx, c.y + f.ty + (up ? 0 : 12));
      ctx.textAlign = "left";
      return;
    }
    if (c.type === "rail") {
      // name and voltage beyond the arrow's tip, upright whichever way the arrow points
      const d = [[0, -1], [1, 0], [0, 1], [-1, 0]][c.rot & 3], tx = c.x + d[0] * 22, ty = c.y + d[1] * 22;
      const name = String(c.params.name || "").trim(), val = CadLib.railNote(c);
      ctx.font = "bold 11px ui-monospace, Menlo, monospace"; const wn = name ? ctx.measureText(name + " ").width : 0;
      ctx.font = "10px ui-monospace, monospace"; const wv = ctx.measureText(val).width;
      const x0 = d[0] > 0 ? tx : d[0] < 0 ? tx - wn - wv : tx - (wn + wv) / 2, y0 = d[1] < 0 ? ty : d[1] > 0 ? ty + 8 : ty + 4;
      ctx.textAlign = "left";
      ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.fillStyle = sel ? COL.bodySel : "#ff9e64"; ctx.fillText(name, x0, y0);
      ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = sel ? COL.bodySel : COL.value; ctx.fillText(val, x0 + wn, y0);
      return;
    }
    // labels
    if (def.noLabel) return;
    const b = compBBox(c);
    const val = def.value(c);
    ctx.font = "bold 11px ui-monospace, Menlo, monospace";
    ctx.fillStyle = sel ? COL.bodySel : COL.text;
    if (c.type === "scope") {
      // IEC 60617 S00922 oscilloscope: circle with a time-base trace
      ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1.2;
      // the title over the body's left edge; the input names over their stubs, on whichever side they are
      const tx = c.x - 80, lx = flipX(c) < 0 ? c.x + 72 : c.x - 88;
      ctx.beginPath(); ctx.arc(tx + 18, b.y1 - 11, 8, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx + 13, b.y1 - 8); ctx.lineTo(tx + 20, b.y1 - 15); ctx.lineTo(tx + 20, b.y1 - 8); ctx.lineTo(tx + 24, b.y1 - 12); ctx.stroke(); ctx.restore();
      ctx.textAlign = "left"; ctx.fillText(desig(c) + "  oscilloscope", tx + 32, b.y1 - 6);
      ctx.font = "9px ui-monospace, monospace"; ctx.fillStyle = "#ffd54f"; ctx.fillText("CH1", lx, c.y - 34); ctx.fillStyle = "#00e5ff"; ctx.fillText("CH2", lx, c.y - 14); ctx.fillStyle = "#8b949e"; ctx.fillText("COM", lx, c.y + 26);
      return;
    }
    // IEC 61082-1 7.1.6.1 / 7.1.2.5: the reference designation goes to the left of a
    // symbol with mainly vertical terminal lines and above one with mainly horizontal
    // ones; technical data on the same side, below (or right of) the designation
    if (LIB[c.type].pinSpots) drawPinNumbers(c, sel);
    if (c.type === "tube") drawPinNumbers(c, sel);
    const t = CadLib.textAt(c, { pins: compPins(c), box: b, val, flip: flipX(c) });
    ctx.textAlign = t.align;
    ctx.fillText(desig(c), t.x, t.y);
    ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = COL.value;
    if (val) ctx.fillText(val, t.x, t.yv);
    ctx.textAlign = "left";
  }

  // Scaling of the on-canvas scope screens: same auto-ranging as the
  // oscilloscope window (scope-math.js)
  function scopeView(c, chans) {
    const SM = ScopeMath, dt = chans.dt, live = [chans.ch1, chans.ch2].filter(a => a && !SM.isFlat(SM.stats(a)));
    const trig = live[0] || chans.ch1 || chans.ch2;
    const tdiv = c.params.time === "auto" ? SM.timebase(trig, dt, signalFreq()).tdiv : parseFloat(c.params.time);
    const count = Math.max(2, Math.round((10 * tdiv) / dt));
    const start = SM.triggerIndex(trig, "rising");
    const ch = (arr, vd, coupling) => arr ? { arr, ...SM.channel(arr, vd === "auto" ? "auto" : parseFloat(vd), coupling) } : null;
    return { start, count, span: count * dt, c1: ch(chans.ch1, c.params.ch1, c.params.coupling1), c2: ch(chans.ch2, c.params.ch2, c.params.coupling2) };
  }
  function drawScopeScreen(c) {
    const x0 = c.x - 62, y0 = c.y - 39, w = 124, h = 66;
    ctx.fillStyle = "#03080d"; ctx.fillRect(x0, y0, w, h);
    ctx.strokeStyle = "rgba(0,180,216,0.18)"; ctx.lineWidth = 0.6;
    for (let i = 0; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(x0 + i * w / 10, y0); ctx.lineTo(x0 + i * w / 10, y0 + h); ctx.stroke(); }
    for (let j = 0; j <= 8; j++) { ctx.beginPath(); ctx.moveTo(x0, y0 + j * h / 8); ctx.lineTo(x0 + w, y0 + j * h / 8); ctx.stroke(); }
    const chans = scopeChannels(c);
    ctx.font = "7px ui-monospace, monospace";
    if (!chans || (!chans.ch1 && !chans.ch2)) {
      ctx.fillStyle = "#5c6b80"; ctx.textAlign = "center"; ctx.fillText(S.sim.result ? "connect CH1 / CH2" : "no signal", c.x, y0 + h / 2 + 2); ctx.textAlign = "left";
      return;
    }
    const v = scopeView(c, chans);
    const plot = (ch, color) => {
      if (!ch) return;
      ctx.strokeStyle = color; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let i = 0; i < v.count; i++) {
        const val = (ScopeMath.at(ch.arr, v.start + i) - ch.off) / ch.vdiv;
        const px = x0 + i / (v.count - 1) * w, py = y0 + h / 2 - Math.max(-4.2, Math.min(4.2, val)) * h / 8;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.stroke();
    };
    plot(v.c1, "#ffd54f"); plot(v.c2, "#00e5ff");
    // "+" marks a channel shown with a position offset (its DC level is off screen)
    ctx.fillStyle = "#ffd54f"; if (v.c1) ctx.fillText(fmtEng(v.c1.vdiv, "V") + "/div" + (c.params.coupling1 === "ac" ? " AC" : v.c1.offset ? "+" : ""), x0 + 2, y0 + h + 10);
    ctx.fillStyle = "#00e5ff"; if (v.c2) ctx.fillText(fmtEng(v.c2.vdiv, "V") + "/div" + (c.params.coupling2 === "ac" ? " AC" : v.c2.offset ? "+" : ""), x0 + 44, y0 + h + 10);
    ctx.fillStyle = "#8b949e"; ctx.fillText(fmtEng(v.span / 10, "s") + "/div", x0 + 88, y0 + h + 10);
  }

  // ---------------------------------------------------------------------------
  // Voltage and current stickers. Each is placed where it covers nothing: the
  // drawing records every text it prints (designations, values, pin numbers,
  // connector names, notes), and part symbols and wires count as taken too.
  // A voltage sticker may sit on any wire of its net, a current sticker on any
  // segment of its run, at several points along it and on either side; the
  // first free spot in order of preference wins (voltage above / right of a
  // wire, current below / left), else the one that covers least. Placement is
  // recomputed only when the circuit, the result or the switches change.
  // ---------------------------------------------------------------------------
  let textBoxes = [], stickerCache = null, recordingFrame = false, forceRecord = false;
  // what the frame being drawn shows: seen(x1, y1, x2, y2) says whether a box is on screen, wires the wires that are
  let view = { seen: () => true, wires: [] };
  const stickerKey = () => [S.history[S.hIndex], S.sim.result, S.showVolts, S.showAmps, S.wires];
  // the stickers are placed anew on this frame (while dragging, every frame)
  const stickersDue = () => (S.showVolts || S.showAmps) && !!S.sim.result && ((!!S.drag && S.drag.kind !== "pan" && S.drag.kind !== "box") || !stickerCache || stickerCache.key.some((k, i) => k !== stickerKey()[i]));
  const TAG_H = 12;
  // record the world-space box of a text drawn with the current transform
  function recordText(c2, t, x, y) {
    const m = c2.getTransform(), fs = parseFloat((/([\d.]+)px/.exec(c2.font) || ["", 10])[1]), w = c2.measureText(t).width;
    const al = c2.textAlign, bl = c2.textBaseline;
    const x0 = al === "center" ? x - w / 2 : al === "right" || al === "end" ? x - w : x;
    const y0 = bl === "middle" ? y - fs / 2 : bl === "top" || bl === "hanging" ? y : bl === "bottom" ? y - fs : y - 0.8 * fs;
    const { scale, ox, oy } = S.view;
    let X1 = Infinity, Y1 = Infinity, X2 = -Infinity, Y2 = -Infinity;
    [[x0, y0], [x0 + w, y0], [x0, y0 + fs], [x0 + w, y0 + fs]].forEach(([px, py]) => {
      const X = ((m.a * px + m.c * py + m.e) / dpr - ox) / scale, Y = ((m.b * px + m.d * py + m.f) / dpr - oy) / scale;
      X1 = Math.min(X1, X); Y1 = Math.min(Y1, Y); X2 = Math.max(X2, X); Y2 = Math.max(Y2, Y);
    });
    if (isFinite(X1)) textBoxes.push({ x1: X1, y1: Y1, x2: X2, y2: Y2, frame: recordingFrame });
  }
  const overlap = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  // the runs of wire that carry one current: segments joined where nothing else takes current
  function currentRuns(wc) {
    const { currents, adj, pinDraw } = wc;
    const parent = new Map(), find = a => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a); } return a; };
    currents.forEach((i, id) => parent.set(id, id));
    adj.forEach((l, k) => {
      if (l.some(e => !currents.has(e.w.id)) || !(Math.abs(pinDraw.get(k) || 0) < 1e-6)) return;
      const big = l.filter(e => Math.abs(currents.get(e.w.id)) >= 1e-6);
      if (big.length === 2) parent.set(find(big[0].w.id), find(big[1].w.id));
    });
    const runs = new Map();
    currents.forEach((i, id) => { const r = find(id); if (!runs.has(r)) runs.set(r, []); runs.get(r).push(id); });
    return [...runs.values()];
  }
  function placeStickers(T) {
    ctx.save(); ctx.font = "9px ui-monospace, monospace";
    const width = t => ctx.measureText(t).width + 6;
    const len = w => Math.abs(w.x2 - w.x1) + Math.abs(w.y2 - w.y1);
    // what is already on the sheet; text and symbols weigh more than crossing a wire
    const obst = [];
    textBoxes.forEach(b => obst.push({ ...b, k: 10 }));
    S.comps.forEach(c => {
      if (c.type === "frame") { const g = CadLib.sheetGeom(c); obst.push({ x1: c.x + g.tb.x1, y1: c.y + g.tb.y1, x2: c.x + g.tb.x2, y2: c.y + g.tb.y2, k: 10 }); return; }
      if (c.type === "note") return;   // its text is recorded
      const b = compBBox(c); obst.push({ x1: b.x1 - 1, y1: b.y1 - 1, x2: b.x2 + 1, y2: b.y2 + 1, k: 5 });
    });
    S.wires.forEach(w => obst.push({ x1: Math.min(w.x1, w.x2) - 1.5, y1: Math.min(w.y1, w.y2) - 1.5, x2: Math.max(w.x1, w.x2) + 1.5, y2: Math.max(w.y1, w.y2) + 1.5, k: 1 }));
    const placed = [];
    // hard: covering a text, a symbol or another sticker (never accepted); soft: crossing a wire
    const cost = r => {
      let hard = 0, soft = 0;
      for (const o of obst) { const a = overlap(r, o); if (a) { if (o.k > 1) hard += a * o.k; else soft += a; } }
      for (const p of placed) hard += overlap(r, p) * 20;
      return hard > 0.5 ? 1e6 + hard : soft;
    };
    // candidate spots along a list of wires (preferred first); side: "a" = above / right, "b" = below / left
    const place = (txt, wires, side, style) => {
      const tw = width(txt);
      let best = null;
      for (const w of wires) {
        const h = isH(w), L = len(w);
        const ts = L >= 60 ? [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9] : L >= 30 ? [0.5, 0.3, 0.7, 0.15, 0.85] : [0.5, 0.25, 0.75];
        for (const t of ts) for (const gap of [3, 9, 15]) for (const sd of side === "a" ? ["a", "b"] : ["b", "a"]) {
          const mx = w.x1 + (w.x2 - w.x1) * t, my = w.y1 + (w.y2 - w.y1) * t;
          const x = h ? mx - tw / 2 : sd === "a" ? mx + gap + 1 : mx - tw - gap - 1;
          const y = h ? (sd === "a" ? my - TAG_H - gap : my + gap) : my - TAG_H / 2;
          const r = { x1: x, y1: y, x2: x + tw, y2: y + TAG_H }, c = cost(r);
          if (!best || c < best.c - 1e-9) best = { r, c };
          if (c === 0) break;
        }
        if (best && best.c === 0) break;
      }
      // no spot clear of text, symbols and other stickers: leave it out (hovering the wire still reads it)
      if (best && best.c < 1e6) { placed.push(best.r); out.push({ txt, ...style, x: best.r.x1, y: best.r.y1, w: tw, c: best.c }); }
      else hidden.push(txt);
    };
    const out = [], hidden = [];
    const byLen = (a, b) => (isH(b) - isH(a)) || len(b) - len(a);
    if (S.showVolts) {
      const nets = new Map();
      S.wires.forEach(w => { const n = T.wireNet.get(w.id); if (n === 0 || n === undefined) return; if (!nets.has(n)) nets.set(n, []); nets.get(n).push(w); });
      nets.forEach((ws, n) => {
        const v = netDC(n); if (v === null) return;
        // DC in yellow, AC after it in cyan as "~1.2Vrms"; a node with no DC on it (a signal
        // after a coupling capacitor) shows its AC only
        const ac = netAC(n), dcT = fmtEng(v, "V", Math.abs(v) >= 100 ? 0 : 1), acT = ac && "~" + fmtEng(ac.rms, "Vrms", acDigits(ac.rms));
        const parts = !ac ? [[dcT, "#ffd54f"]] : Math.abs(v) < 1e-3 ? [[acT, "#00e5ff"]] : [[dcT, "#ffd54f"], [" " + acT, "#00e5ff"]];
        place(parts.map(q => q[0]).join(""), ws.sort(byLen), "a", { kind: "v", ac: !!ac, parts, fg: "#ffd54f", line: ac && ac.signal ? "rgba(0,229,255,0.45)" : "rgba(255,213,79,0.35)" });
      });
    }
    if (S.showAmps) {
      const wc = wireCurrents();
      if (wc) {
        const byId = new Map(S.wires.map(w => [w.id, w]));
        currentRuns(wc).forEach(ids => {
          const ws = ids.map(id => byId.get(id)).filter(w => w && len(w) >= 20).sort(byLen); if (!ws.length) return;
          const w = ws[0], i = wc.currents.get(w.id); if (!(Math.abs(i) >= 1e-6)) return;
          // the arrow follows the direction on whichever segment the sticker lands
          const lab = x => { const h = isH(x), j = wc.currents.get(x.id), fwd = j > 0 === (h ? x.x2 > x.x1 : x.y2 > x.y1); return (h ? (fwd ? "→" : "←") : (fwd ? "↓" : "↑")) + fmtEng(Math.abs(j), "A"); };
          // try each segment with its own arrow; keep the first free spot
          const before = out.length, saved = placed.length;
          let pick = null;
          const hid = hidden.length;
          for (const x of ws) {
            place(lab(x), [x], "b", { kind: "i", fg: "#d2a8ff", line: "rgba(210,168,255,0.45)" });
            if (out.length === before) continue;          // no room on this segment
            const s = out.pop(); placed.pop();
            if (!pick || s.c < pick.c) pick = s;
            if (s.c === 0) break;
          }
          out.length = before; placed.length = saved; hidden.length = hid;
          if (pick) { out.push(pick); placed.push({ x1: pick.x, y1: pick.y, x2: pick.x + pick.w, y2: pick.y + TAG_H }); }
          else hidden.push(lab(ws[0]));
        });
      }
    }
    ctx.restore();
    out.hidden = hidden;
    return out;
  }
  // Zoomed out (a big sheet at Fit), the 9 px stickers would be a few pixels high on screen. Unless
  // Settings → Readouts says "Sheet size", each is drawn grown about its own middle to stay at least
  // READ_PX high on screen (at most 3×), and where grown stickers would cover each other the first in
  // the order signal voltages, DC voltages, currents stays; the others come back as you zoom in (hovering
  // a wire still reads it in the status bar).
  const READ_PX = 8.5;
  const stickerGrow = () => (S.printing || (window.CadSettings && CadSettings.get("readouts") === "sheet") ? 1 : Math.min(3, Math.max(1, READ_PX / (9 * S.view.scale))));
  function stickersShown(list, f) {
    if (f <= 1) return list.map(t => ({ t, r: { x1: t.x, y1: t.y, x2: t.x + t.w, y2: t.y + TAG_H } }));
    const rank = t => (t.kind === "v" ? (t.ac ? 0 : 1) : 2);
    const order = list.map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(a => a[0]);
    const kept = [];
    order.forEach(t => {
      const cx = t.x + t.w / 2, cy = t.y + TAG_H / 2, hw = t.w * f / 2, hh = TAG_H * f / 2;
      const r = { x1: cx - hw, y1: cy - hh, x2: cx + hw, y2: cy + hh };
      if (!kept.some(k => overlap(k.r, r) > 0)) kept.push({ t, r });
    });
    return kept;
  }
  function drawStickers(T) {
    if (stickersDue()) stickerCache = { key: stickerKey(), list: placeStickers(T) };
    ctx.font = "9px ui-monospace, monospace";
    const f = stickerGrow();
    stickersShown(stickerCache.list, f).forEach(({ t, r }) => {
      if (!view.seen(r.x1, r.y1, r.x2, r.y2)) return;
      ctx.save();
      if (f > 1) { const cx = t.x + t.w / 2, cy = t.y + TAG_H / 2; ctx.translate(cx, cy); ctx.scale(f, f); ctx.translate(-cx, -cy); }
      ctx.fillStyle = "rgba(10,14,20,0.85)"; ctx.fillRect(t.x, t.y, t.w, TAG_H);
      ctx.strokeStyle = t.line; ctx.lineWidth = 0.8; ctx.strokeRect(t.x, t.y, t.w, TAG_H);
      if (!t.parts) { ctx.fillStyle = t.fg; ctx.fillText(t.txt, t.x + 3, t.y + 9); }
      else { let x = t.x + 3; t.parts.forEach(([s, col]) => { ctx.fillStyle = col; ctx.fillText(s, x, t.y + 9); x += ctx.measureText(s).width; }); }
      ctx.restore();
    });
  }
  // for tests: how many stickers and how many still cover a text or another sticker
  function stickerReport() {
    forceRecord = true; try { draw(); } finally { forceRecord = false; }   // every text of the drawing, measured now
    const list = (stickerCache && stickerCache.list) || [];
    const box = t => ({ x1: t.x, y1: t.y, x2: t.x + t.w, y2: t.y + TAG_H });
    const onText = list.filter(t => textBoxes.some(b => overlap(box(t), b) > 0.5)).map(t => t.txt);
    const onOther = list.filter((t, i) => list.some((u, j) => j !== i && overlap(box(t), box(u)) > 0.5)).map(t => t.txt);
    // texts of the drawing itself that run into each other (labels placed too close)
    const textClash = [], parts = textBoxes.filter(b => !b.frame), grow = b => ({ x1: b.x1 - 1, y1: b.y1 - 1, x2: b.x2 + 1, y2: b.y2 + 1 });   // touching counts
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (overlap(grow(parts[i]), parts[j]) > 2) textClash.push([parts[i], parts[j]].map(b => [Math.round(b.x1), Math.round(b.y1)]));
    const f = stickerGrow(), shown = stickersShown(list, f);
    return { grow: f, shown: shown.length, shownPx: shown.length ? Math.min(...shown.map(k => (k.r.y2 - k.r.y1) * S.view.scale)) : 0, count: list.length, hidden: list.hidden || [], textClash, volts: list.filter(t => t.kind === "v").length, ac: list.filter(t => t.ac).map(t => t.txt), signalNets: [...new Set(S.wires.map(w => (S.sim.topo || topo()).wireNet.get(w.id)))].filter(n => { const a = netAC(n); return a && a.signal; }).length, amps: list.filter(t => t.kind === "i").length, onText, onOther, list: list.map(t => ({ txt: t.txt, kind: t.kind, ...box(t) })) };
  }


  // ---------------------------------------------------------------------------
  // UI: palette, toolbar, inspector, status
  // ---------------------------------------------------------------------------
  // progress: readiness 0…1 of a running simulation (shown as a bar under the status text)
  // a note the user must read (what to do next) is held a few seconds: a live run that ends meanwhile
  // doesn't wipe it, only an error or a warning does
  let statusHold = 0;
  function setStatus(kind, text, progress, hold) {
    if (hold) statusHold = Date.now() + hold;
    else if (Date.now() < statusHold && kind !== "error" && kind !== "warn") return;
    else statusHold = 0;
    const el = document.getElementById("status-sim");
    el.className = "sim-status " + kind;
    el.textContent = text;
    const bar = kind === "busy" && progress !== undefined;
    el.classList.toggle("progress", bar);
    el.style.setProperty("--progress", bar ? (progress * 100).toFixed(1) + "%" : "0%");
    // instrument windows show what the CAD is doing (e.g. after their ▶ Simulate)
    if (channel) { try { channel.postMessage({ type: "SIM_STATUS", kind, text, busy: kind === "busy", progress: bar ? progress : null, version: VERSION }); } catch (e) {} }
  }
  function setTool(t) {
    S.tool = t;
    if (t !== "wire") S.wiring = null;
    if (t !== "bus") S.busing = null;
    const bb = document.getElementById("btn-tool-bus"); if (bb) bb.classList.toggle("active", t === "bus");
    document.getElementById("btn-tool-select").classList.toggle("active", t === "select" && !S.placing);
    document.getElementById("btn-tool-wire").classList.toggle("active", t === "wire");
    document.getElementById("btn-tool-probe").classList.toggle("active", t === "probe");
    const lb = document.getElementById("btn-tool-label"); if (lb) lb.classList.toggle("active", !!(S.placing && S.placing.type === "netlabel"));
    if (t !== "probe") S.probe.hover = null;
    document.querySelectorAll(".pal-item.active").forEach(el => { if (!S.placing) el.classList.remove("active"); });
    render();
  }
  // the text node's value, not textContent: a new child would wake the hints' page scan (hints.js) on every wheel notch
  function updateZoomLabel() {
    const el = document.getElementById("zoom-label"), t = Math.round(S.view.scale * 100) + "%";
    if (el.firstChild && el.firstChild.nodeType === 3 && !el.firstChild.nextSibling) { if (el.firstChild.nodeValue !== t) el.firstChild.nodeValue = t; } else el.textContent = t;
  }

  // Buses. The Bus tool draws one like a wire (click the corners; a double-click, the right button
  // or Esc ends it); its name is typed in the inspector. A wire ending on a bus gets its 45° entry
  // drawn; right-click a bus → Take a signal puts a wire from the bus with a member's label on the pointer
  const busSegs = b => (b.params.segs || []).map(q => [b.x + q[0], b.y + q[1], b.x + q[2], b.y + q[3]]);
  const onSeg = (q, x, y) => (q[1] === q[3] ? y === q[1] && x >= Math.min(q[0], q[2]) && x <= Math.max(q[0], q[2]) : x === q[0] && y >= Math.min(q[1], q[3]) && y <= Math.max(q[1], q[3]));
  const busAt = (x, y) => S.comps.find(c => c.type === "bus" && busSegs(c).some(q => onSeg(q, x, y))) || null;
  function finishBus() {
    const B = S.busing; S.busing = null;
    if (B && B.segs.length) {
      const [x0, y0] = B.segs[0], c = makeComp("bus", { name: lastBus || "D[0..7]", segs: B.segs.map(q => [q[0] - x0, q[1] - y0, q[2] - x0, q[3] - y0]) }, x0, y0, 0);
      S.comps.push(c); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id);
      commit(); setTool("select"); updateInspector(); focusLabelName();
      return;
    }
    render();
  }
  let lastBus = "";
  // the grid point of a bus nearest (x, y), and whether its segment there runs across
  function busPoint(b, x, y) {
    let best = null;
    busSegs(b).forEach(q => {
      const h = q[1] === q[3], px = h ? Math.max(Math.min(q[0], q[2]), Math.min(Math.max(q[0], q[2]), snap(x))) : q[0], py = h ? q[1] : Math.max(Math.min(q[1], q[3]), Math.min(Math.max(q[1], q[3]), snap(y)));
      const d = Math.hypot(px - x, py - y); if (!best || d < best.d) best = { x: px, y: py, h, d };
    });
    return best;
  }
  function startUnfold(b, name, x, y) {
    const p = busPoint(b, x, y); if (!p) return;
    S.placing = null; S.wiring = null; S.unfold = { bus: b.id, name, x: p.x, y: p.y, h: p.h };
    setTool("select"); canvas.focus(); render();
  }
  // where the wire of a signal taken from a bus runs: away from the bus first, then along
  const unfoldRoute = (u, tx, ty) => lRoute(u.x, u.y, tx, ty, !u.h);
  function dropUnfold(tx, ty) {
    const u = S.unfold; S.unfold = null;
    if (!u || (tx === u.x && ty === u.y)) { render(); return; }
    unfoldRoute(u, tx, ty).forEach(s => addSegment(s[0], s[1], s[2], s[3]));
    const left = tx < u.x, c = makeComp("netlabel", { name: u.name }, tx, ty, left ? 2 : 0);
    S.comps.push(c); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id);
    commit(); updateInspector();
  }
  // Net labels: L (or the Label button) puts one on the pointer with the next free name, the last
  // name placed counted on (IN1 → IN2, as KiCad does); a double-click on a wire labels it there
  let lastLabel = "";
  function nextLabelName() {
    const used = new Set(S.comps.filter(c => c.type === "netlabel").map(c => connName(c)));
    const m = /^(.*?)(\d+)$/.exec(lastLabel);
    if (lastLabel && !m) return lastLabel;
    const base = m ? m[1] : "NET", from = m ? +m[2] + 1 : 1;
    let k = from; while (used.has((base + k).toUpperCase())) k++;
    return base + k;
  }
  function placeLabel() {
    S.wiring = null;
    startPlacing("netlabel", { name: nextLabelName() }, null);
    setTool("label");
  }
  function labelWire(w, x, y) {
    // the grid point of the wire nearest the click (wires run on the grid)
    const px = isH(w) ? Math.max(Math.min(w.x1, w.x2), Math.min(Math.max(w.x1, w.x2), snap(x))) : w.x1;
    const py = isH(w) ? w.y1 : Math.max(Math.min(w.y1, w.y2), Math.min(Math.max(w.y1, w.y2), snap(y)));
    // the net's name if it has one already, else the next free one
    const nm = netName(topo().wireNet.get(w.id), topo()) || nextLabelName();
    const c = makeComp("netlabel", { name: nm }, px, py, 0);
    S.comps.push(c); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id);
    lastLabel = nm;
    commit(); updateInspector(); focusLabelName();
  }
  // the inspector's name field, selected, to type the label's name straight away
  function focusLabelName() {
    setTimeout(() => { const el = document.querySelector("#inspector input[data-key='name']"); if (el) { el.focus(); el.select(); } }, 0);
  }
  function startPlacing(type, params, el, more) {
    if (!more && type === "part") more = otherUnits(params);
    S.placing = { type, params: params || {}, rot: 0 };
    if (more && more.length) S.placing.more = more;
    S.wiring = null;
    document.querySelectorAll(".pal-item.active").forEach(x => x.classList.remove("active"));
    if (el) el.classList.add("active");
    setTool("select");
    canvas.focus();
  }

  // a library part of several units (a dual op-amp: A, B and the supply pins) is placed whole, under one
  // designator: its other units stacked below the first, as they would be drawn by hand
  function otherUnits(params) {
    if (!params || !params.lib || !(params.units > 1) || (params.unit || 1) !== 1) return null;
    const box = u => LIB.part.bbox({ type: "part", params: Object.assign({}, params, { unit: u }) }), snap = v => Math.ceil(v / (2 * GRID)) * 2 * GRID;
    const more = []; let y = 0, prev = box(1);
    for (let u = 2; u <= params.units; u++) {
      const b = box(u); y += snap(prev[3] - b[1] + 2 * GRID); prev = b;
      more.push({ params: Object.assign({}, params, { unit: u }), dx: 0, dy: y });
    }
    return more;
  }

  // ---------------------------------------------------------------------------
  // Parts panel (cad-palette.js): search, Favorites, Recent, the library with a picture of
  // each part's symbol, a preview card; a part is placed by click-then-click or by dragging
  // ---------------------------------------------------------------------------
  // a part's symbol as a small picture (a data URL), drawn by the sheet's own code, cached
  const escH = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const thumbs = new Map();
  function partThumb(type, params, w, h, big) {
    const key = `${type}|${JSON.stringify(params || {})}|${w}x${h}`;
    if (thumbs.has(key)) return thumbs.get(key);
    const def = LIB[type]; let url = "";
    if (def && DRAW[type]) {
      const c = { id: "pal-thumb", type, x: 0, y: 0, rot: 0, label: "", params: Object.assign({}, def.defaults, def.newDefaults || {}, params || {}) };
      if (type === "tube") c.params.connection = tubeKind(tubeByName(c.params.tube)) === "pentode" ? "pentode" : "triode";
      const b = compBBox(c), bw = Math.max(1, b.x2 - b.x1), bh = Math.max(1, b.y2 - b.y1);
      const dpr = Math.min(2, window.devicePixelRatio || 1), cv = document.createElement("canvas");
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext("2d"), s = Math.min((w - 2) / bw, (h - 2) / bh, big ? 1.6 : 1.2);
      g.setTransform(dpr * s, 0, 0, dpr * s, dpr * (w / 2 - s * (b.x1 + b.x2) / 2), dpr * (h / 2 - s * (b.y1 + b.y2) / 2));
      // strokes stay at least about a pixel wide however small the symbol is drawn
      const lw = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "lineWidth"), minW = 1.05 / s;
      Object.defineProperty(g, "lineWidth", { configurable: true, get() { return lw.get.call(this); }, set(v) { lw.set.call(this, Math.max(+v || 0, minW)); } });
      const keep = ctx, printing = S.printing; ctx = g; S.printing = true;
      try { drawBody(c, false, true); url = cv.toDataURL(); } catch (e) { url = ""; }
      finally { ctx = keep; S.printing = printing; }
    }
    thumbs.set(key, url);
    return url;
  }
  let palette = null;
  // the user's own parts (cad-library.js): kept in this browser, listed in the panel as My library
  const library = CadLibrary({ thumb: (...a) => partThumb(...a), setStatus: (...a) => setStatus(...a), changed: () => { if (palette) palette.rebuild(); updateInspector(); }, place: params => startPlacing("part", params),
    findModel: (name, cb) => addPart.open(name, { forModel: cb }),
    sheet: { placed: id => { const all = S.comps.filter(c => c.type === "part" && c.params.lib === id); return { n: all.length, old: all.filter(c => (library.differs(c.params) || []).length).length }; }, update: id => updateFromLibrary(S.comps.filter(c => c.type === "part" && c.params.lib === id)) } });
  // Add part…: a part by its maker's number, its model found and downloaded (cad-addpart.js)
  const addPart = CadAddPart({ thumb: (...a) => partThumb(...a), setStatus: (...a) => setStatus(...a), library, index: "spice-index.json" + VERSION, kicadIndex: "kicad-index.json" + VERSION,
    // a SPICE part's drawing for My library: the CAD's own drawing and its pins where they are
    symbol: params => { const g = builtInSymbol("spice", "", params); if (!g) return null; g.pins = LIB.spice.pins({ type: "spice", params }).map(p => ({ id: p.id, name: p.name || p.id, x: p.x, y: p.y, a: 0, l: 0 })); return g; },
    openLibrary: () => library.open(), aiSettings: () => ai.openSettings(), palette: () => buildPalette(),
    place: (type, params, more) => startPlacing(type, params, null, more),
    pasteModel: () => SpicePart.open(null, r => { startPlacing("spice", r); setStatus("ok", `${r.name || r.sub}: click where it goes.`); }) });
  // parts placed from the user's library brought up to it (their values, units and wires stay); returns how many changed
  function updateFromLibrary(comps) {
    let n = 0;
    comps.forEach(c => { if (!(library.differs(c.params) || []).length) return; const p = library.refreshed(c.params); if (!p) return; c.params = p; n++; });
    if (n) { S.topo = null; commit(); updateInspector(); }
    return n;
  }
  // Copy to My library: a built-in transistor, MOSFET, JFET or diode as a library part (part-lib.js fromBuiltIn),
  // its drawing the CAD's own; returns the library part's id
  // (Add part… passes a SPICE part's whole params: its drawing becomes the library part's)
  function builtInSymbol(type, model, params) {
    if (!window.KicadExport) return null;
    const rec = new KicadExport.ShapeCanvas([1, 0, 0, 1, 0, 0]), c = { id: "__copy", type, label: "", x: 0, y: 0, rot: 0, params: params ? Object.assign({}, params) : Object.assign({}, LIB[type].defaults, { model }) };
    const keep = ctx; ctx = rec; S.printing = true;
    try { drawBody(c, false, false); } finally { ctx = keep; S.printing = false; }
    const r1 = v => Math.round(v * 10) / 10, g = [];
    rec.shapes.forEach(sh => { if (sh.t === "circle") g.push(["c", sh.fill ? 1 : 0, r1(sh.x), r1(sh.y), r1(sh.r)]); else g.push(["p", sh.fill ? 1 : 0, ...sh.pts.flat().map(r1)]); });
    rec.texts.forEach(t => g.push(["t", r1(t.x), r1(t.y), r1(t.size), t.text]));
    return { g, pins: [], box: [0, 0, 0, 0], pn: 0, pm: 0 };
  }
  const copiedTo = new Map();   // a sheet part's id -> the library copy made of it
  function copyToLibrary(type, model) {
    const made = PartLib.fromBuiltIn(type, model, builtInSymbol(type, model), library.get());
    if (!made) { setStatus("warn", `${model}: this part cannot be copied`); return null; }
    let name = made.part.name;
    // a library part of that name already: the copy is "2N3904 (2)"
    for (let k = 2; library.get().parts.some(p => p.name.toLowerCase() === name.toLowerCase()); k++) name = `${made.part.name} (${k})`;
    made.part.name = name;
    const id = library.addPart(made.part, made.fp);
    setStatus("ok", `${model} is in My library as ${name}: change its drawing, footprint, 3D body or model in Parts library…`);
    return id;
  }
  function buildPalette() {
    if (palette) { palette.rebuild(); return; }
    palette = CadPalette({
      host: document.getElementById("palette"),
      thumb: partThumb,
      pick: (e, el) => startPlacing(e.type, e.params, el),
      library: () => library.entries(), openLibrary: () => library.open(), addPart: pn => addPart.open(pn), copyToLibrary,
      dragEnd: dropped => { if (!dropped && S.placing) { S.placing = null; setTool("select"); } }
    });
    // a part dragged from the panel: its ghost follows the pointer over the sheet, the drop places it
    const isPart = ev => [...(ev.dataTransfer && ev.dataTransfer.types || [])].includes(palette.DRAG_TYPE);
    canvas.addEventListener("dragover", ev => { if (!isPart(ev) || !S.placing) return; ev.preventDefault(); ev.dataTransfer.dropEffect = "copy"; evPos(ev); render(); });
    canvas.addEventListener("dragleave", () => render());
    canvas.addEventListener("drop", ev => {
      if (!isPart(ev) || !S.placing) return;
      ev.preventDefault();
      const m = evPos(ev), c = makeComp(S.placing.type, S.placing.params, snap(m.wx), snap(m.wy), S.placing.rot);
      S.comps.push(c); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id);
      S.placing = null; setTool("select"); commit(); canvas.focus();
    });
  }

  // a field's number without its unit; farads and henries keep pico values (fmtEng reads anything
  // under a nano as round-off unless told the unit, which showed a 200 pF capacitance as 0)
  function engText(v, unit) {
    const u = unit === "F" || unit === "H" ? unit : "", t = fmtEng(v, u);
    return u && t.endsWith(u) ? t.slice(0, -u.length) : t;
  }
  function selectedComp() { return S.sel.comps.size === 1 && !S.sel.wires.size ? S.comps.find(c => S.sel.comps.has(c.id)) : null; }

  // Tell the curve tracer which tube is selected so its graph follows the editor
  let selectedTubeId = null;      // tube selected right now (null when not a tube)
  let lastTubeId = null;          // last tube selected; a newly opened tracer starts on it
  // (and which transistor: the tracer draws their curves too)
  function announceSelectedTube(c) {
    const isTube = c && c.type === "tube" && tubeKind(tubeByName(c.params.tube)) !== "rectifier", isSemi = c && CadLib.isTransistor(c.type);
    if (!isTube && !isSemi) { selectedTubeId = null; return; }
    const key = c.id + ":" + (isTube ? c.params.tube : c.params.model);
    if (key === selectedTubeId) return;
    selectedTubeId = key; lastTubeId = c.id;
    if (!channel) return;
    try {
      channel.postMessage(isTube ? { type: "SELECT_TUBE", id: c.id, tube: c.params.tube, label: c.label, def: window.SpiceModel && SpiceModel.isCustom(tubeByName(c.params.tube)) ? tubeByName(c.params.tube) : undefined }
        : { type: "SELECT_TUBE", id: c.id, semi: c.type, model: c.params.model, label: c.label });
    } catch (e) {}
  }

  let inspectorFor = null;
  function updateInspector(liveOnly) {
    probeBoard();
    const host = document.getElementById("inspector");
    const c = selectedComp();
    announceSelectedTube(c);
    const sig = c ? c.id + ":" + c.type + ":" + c.params.tube + ":" + c.params.connection + ":" + (c.type === "ptx_cat" ? [c.params.model, c.params.tap, c.params.bias].join("/") : c.type === "htx" ? [c.params.model, c.params.tap, c.params.wiring].join("/") : c.type === "sovtx" ? c.params.model : "") : (S.sel.wires.size ? "wires" : "none") + S.sel.comps.size;
    if (!liveOnly || sig !== inspectorFor) {
      inspectorFor = sig;
      host.innerHTML = "";
      if (c) buildCompInspector(host, c);
      else if (S.sel.comps.size || S.sel.wires.size) {
        host.innerHTML = `<div class="insp-title">${S.sel.comps.size} part(s), ${S.sel.wires.size} wire segment(s)</div>
          <p class="insp-help">Drag to move · Space rotates parts · Del deletes · D duplicates · M mirrors.<br>Drag a wire segment sideways to move it; connected wires follow.</p>`;
        blocks.selectionTools(host);
      } else buildCircuitPanel(host);
    }
    const live = document.getElementById("insp-live");
    if (live) live.innerHTML = c ? liveReadout(c) : circuitReadout();
    syncDrawer();
    renderBom(); renderChecks();
  }

  // Narrow windows (below 900 px, where the page's CSS makes the inspector a drawer): it slides in
  // when something is selected and out when the selection is cleared; the toolbar's Inspector
  // button (the "inspector" command) opens and closes it at any time.
  const isNarrow = () => window.innerWidth <= 900;
  let drawerFor = "";
  function syncDrawer() {
    const sig = selSig() + "|" + [...S.sel.wires].join(",");
    if (sig === drawerFor) return;
    drawerFor = sig;
    if (isNarrow()) setDrawer(S.sel.comps.size + S.sel.wires.size > 0);
  }
  function setDrawer(on) { document.body.classList.toggle("insp-open", on); cmds.sync(); }

  function buildCompInspector(host, c) {
    const def = LIB[c.type];
    host.innerHTML = `<div class="insp-title">${def.name}</div>`;
    if (window.Hints) Hints.attach(host.firstChild, Hints.parts[c.type], def.name);
    if (!def.noLabel) host.appendChild(row("Designator", input("text", c.label, v => { c.label = v.trim() || c.label; commit(); })));
    if (!hier.inspector(host, c)) blocks.inspector(host, c);
    (canMirror(c.type) ? def.fields.concat([CadLib.FLIP_FIELD]) : def.fields).forEach(f => {
      if (f.when && !f.when(c)) return;
      // a heading over the fields that follow it (the signal generator's Signal / Level / Output)
      if (f.kind === "heading") { const h = document.createElement("div"); h.className = "insp-sub"; h.textContent = f.label; host.appendChild(h); return; }
      let el;
      if (f.kind === "eng") {
        // magnitude: the field shows the size of a signed value whose sign another field sets (the
        // DC supply's Polarity); a typed minus still flips it
        const shown = f.optional && !(c.params[f.key] > 0) ? "" : engText(f.magnitude ? Math.abs(c.params[f.key]) : c.params[f.key], f.unit);
        el = input("text", shown, v => {
          if (f.optional && !String(v).trim()) { delete c.params[f.key]; commit(); return; }
          let n = parseEng(v);
          if (f.magnitude && n >= 0 && c.params[f.key] < 0) n = -n;
          const allowNeg = f.signed || f.key === "v" || f.key === "offset";
          if (!isFinite(n) || (!allowNeg && n < 0) || (n === 0 && !f.zero && !["offset", "rs", "v"].includes(f.key))) { refuse(el, shown); return; }
          c.params[f.key] = n; commit();
        });
        if (f.placeholder) el.placeholder = typeof f.placeholder === "function" ? f.placeholder(c) : f.placeholder;
      } else if (f.kind === "level") {
        // RMS / dBV view of a peak amplitude: Vrms = Vpk / crest factor (√2 sine, 1 square, √3 triangle)
        const crest = { sine: Math.SQRT2, square: 1, triangle: Math.sqrt(3) }[c.params.wave] || Math.SQRT2;
        const rms = c.params[f.key] / crest;
        const shown = f.as === "dbv" ? (rms > 0 ? (20 * Math.log10(rms)).toFixed(2).replace(/\.?0+$/, "") : "-inf") : fmtEng(rms, "");
        el = input("text", shown, v => {
          const n = f.as === "dbv" ? parseFloat(String(v).replace(/dBV?/i, "").replace("−", "-")) : parseEng(v);
          if (!isFinite(n) || (f.as !== "dbv" && n <= 0)) { refuse(el, shown); return; }
          c.params[f.key] = (f.as === "dbv" ? Math.pow(10, n / 20) : n) * crest; commit();
        });
      } else if (f.kind === "text") {
        el = input("text", c.params[f.key] || "", v => { if (f.check && !f.check(v)) { flash(el); return; } c.params[f.key] = v; if (c.type === "netlabel") lastLabel = v.trim(); if (c.type === "bus") lastBus = v.trim(); commit(); });
        el.dataset.key = f.key;
        if (f.placeholder) el.placeholder = f.placeholder;
      } else if (f.kind === "number") {
        el = input("number", c.params[f.key] !== undefined ? c.params[f.key] : typeof f.dflt === "function" ? f.dflt(c) : f.dflt, v => { const n = parseFloat(v); if (!isFinite(n)) { flash(el); return; } c.params[f.key] = Math.min(f.max !== undefined ? f.max : Infinity, Math.max(f.min !== undefined ? f.min : -Infinity, n)); if (f.typed) delete c.params[f.typed]; commit(); });
      } else if (f.kind === "select") {
        el = document.createElement("select");
        // an option's third element puts it under that heading (<optgroup>), in the order the headings come
        const groups = {};
        (typeof f.options === "function" ? f.options(c) : f.options).forEach(([v, t, g]) => {
          const o = document.createElement("option"); o.value = v; o.textContent = t;
          if (!g) { el.appendChild(o); return; }
          if (!groups[g]) { groups[g] = document.createElement("optgroup"); groups[g].label = g; el.appendChild(groups[g]); }
          groups[g].appendChild(o);
        });
        // a setting of the whole physical part (a dual triode's socket): every section shows and takes it
        const secs = f.shared ? sectionsOf(c) : [c];
        el.value = String(f.get ? f.get(c) : f.shared ? (secs.map(q => q.params[f.key]).find(Boolean) || "") : c.params[f.key]);
        if (el.selectedIndex < 0) el.selectedIndex = 0;   // a setting the part was saved without (e.g. Mirror) shows its default
        el.addEventListener("change", () => { if (LIB[c.type].flip && f.key === "pos") setSwitch(c, el.value); else if (f.apply) { secs.forEach(q => f.apply(q, el.value)); commit(); } else { secs.forEach(q => { q.params[f.key] = el.value; }); commit(); } });
      } else if (f.kind === "range") {
        const wrap = document.createElement("div"); wrap.className = "range-wrap";
        const r = document.createElement("input"); r.type = "range"; r.min = f.min; r.max = f.max; r.step = f.step; r.value = c.params[f.key];
        const lab = document.createElement("span"); lab.textContent = f.format(c.params[f.key]);
        // a dual-gang pot's sections (R1.1, R1.2) turn together
        const gang = c.type === "pot" && f.key === "pos" && switchGang(c);
        r.addEventListener("input", () => { const v = parseFloat(r.value); S.comps.forEach(k => { if (k === c || (gang && k.type === c.type && switchGang(k) === gang)) k.params[f.key] = v; }); lab.textContent = f.format(c.params[f.key]); S.topo = null; scheduleSim(60); render(); });
        r.addEventListener("change", () => commit());
        wrap.appendChild(r); wrap.appendChild(lab); el = wrap;
      } else if (f.kind === "tube") {
        const sel = document.createElement("select"), custom = t => window.SpiceModel && SpiceModel.isCustom(t);
        [["triode", "Triodes"], ["pentode", "Pentodes & beam tetrodes"], ["rectifier", "Rectifiers"], ["custom", "Imported (SPICE models)"]].forEach(([kind, title]) => {
          const list = TUBE_DATABASE.filter(t => (kind === "custom" ? custom(t) : !custom(t) && tubeKind(t) === kind));
          if (!list.length) return;
          const g = document.createElement("optgroup"); g.label = title;
          list.forEach(t => { const o = document.createElement("option"); o.value = t.commonName; o.textContent = `${t.commonName} — ${t.type}`; g.appendChild(o); });
          sel.appendChild(g);
        });
        sel.value = c.params.tube;
        sel.addEventListener("change", () => { c.params.tube = sel.value; c.params.connection = tubeKind(tubeByName(sel.value)) === "pentode" ? "pentode" : "triode"; commit(); });
        // a model of your own: paste or open a SPICE subcircuit
        const imp = document.createElement("button"); imp.className = "btn"; imp.id = "btn-import-spice"; imp.textContent = "Import SPICE model…";
        imp.title = "Use a tube model from Koren, Ayumi, Duncan, Reefman or a maker's library: paste or open its .SUBCKT";
        const done = entry => { c.params.tube = entry.commonName; c.params.connection = tubeKind(entry) === "pentode" ? "pentode" : "triode"; buildPalette(); commit(); setStatus("ok", `${entry.commonName} imported (${entry.custom.sub}) and set on ${c.label}`); };
        done.inUse = name => S.comps.some(k => k.type === "tube" && k.params.tube === name); done.changed = () => { buildPalette(); updateInspector(); };
        imp.onclick = () => SpiceImport.open(done);
        el = document.createElement("div"); el.className = "tube-pick"; el.appendChild(sel); el.appendChild(imp);
      }
      else if (f.kind === "code") {
        // a board's sketch: how long it is, and the Code tab on it (cad-mcu.js)
        const n = String(c.params.code || "").split("\n").filter(l => l.trim()).length;
        const name = document.createElement("span"); name.className = "spice-name"; name.textContent = n ? `${n} line${n === 1 ? "" : "s"}` : "empty";
        const btn = document.createElement("button"); btn.className = "btn"; btn.id = "btn-mcu-code"; btn.textContent = "Edit code";
        btn.title = "Open the Code tab under the schematic on this board's sketch: write it, check it, run it with the circuit";
        btn.onclick = () => { if (mcu) mcu.open(c); };
        el = document.createElement("div"); el.className = "tube-pick"; el.appendChild(name); el.appendChild(btn);
      }
      else if (f.kind === "touchstone") {
        // an S-parameter block's data: the file's name, and the button that opens another (.s1p … .s4p)
        const name = document.createElement("span"); name.className = "spice-name"; name.textContent = c.params.file || "none yet";
        const btn = document.createElement("button"); btn.className = "btn"; btn.id = "btn-touchstone"; btn.textContent = "Open .sNp…";
        btn.title = "Open a Touchstone file (version 1.1: .s1p, .s2p, .s3p or .s4p) from a maker's site, a VNA or another simulator; the block takes its S-parameters and, for a 2-port, its noise parameters";
        const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".s1p,.s2p,.s3p,.s4p,.snp,.txt"; inp.hidden = true; inp.id = "touchstone-file";
        inp.onchange = () => {
          const file = inp.files && inp.files[0]; if (!file) return;
          file.text().then(text => {
            const m = /\.s(\d)p$/i.exec(file.name);
            let d; try { d = RfMath.parseTouchstone(text, m ? +m[1] : 0); } catch (e) { setStatus("warn", `${file.name}: ${e.message}`); return; }
            if (d.ports > 4) { setStatus("warn", `${file.name}: ${d.ports} ports; the block takes up to 4`); return; }
            c.params.text = text; c.params.file = file.name; c.params.ports = String(d.ports);
            S.topo = null; commit(); updateInspector(); setStatus("ok", `${c.label}: ${file.name}, ${d.ports}-port, ${d.freqs.length} points`);
          });
        };
        btn.onclick = () => inp.click();
        el = document.createElement("div"); el.className = "tube-pick"; el.appendChild(name); el.appendChild(btn); el.appendChild(inp);
      }
      else if (f.kind === "spice") {
        // a SPICE part's model: its name, and the dialog that takes one (spice-part.js)
        const name = document.createElement("span"); name.className = "spice-name"; name.textContent = c.params.text ? (c.type === "part" ? c.params.sub : c.params.name || c.params.sub) : "none yet";
        const btn = document.createElement("button"); btn.className = "btn"; btn.id = "btn-spice-model"; btn.textContent = "Model…";
        btn.title = "Paste or open a SPICE model (a maker's .SUBCKT or .MODEL), choose its symbol and say which pin is which";
        // a library part keeps its drawing: the model goes on its own pins
        if (c.type === "part") btn.onclick = () => SpicePart.open(c.params.text ? { text: c.params.text, sub: c.params.sub, name: c.params.sub, sym: "own", map: c.params.map } : null, r => {
          c.params.text = r.text; c.params.sub = r.sub; c.params.map = r.map;
          S.topo = null; commit(); updateInspector(); setStatus("ok", `${c.label}: model ${r.sub} set`);
        }, { pins: LIB.part.pins(c) });
        else btn.onclick = () => SpicePart.open(c.params, r => {
          // a new symbol has other pins: the wires stay where they are, the label takes the symbol's class of letter
          const was = c.params.sym; Object.assign(c.params, r);
          if (was !== r.sym) { const def = LIB.spice, cls = def.prefixFor(c); if (c.label && !c.label.startsWith(cls)) c.label = nextLabel(cls); }
          S.topo = null; commit(); updateInspector(); setStatus("ok", `${c.label}: model ${r.sub} set`);
        });
        el = document.createElement("div"); el.className = "tube-pick"; el.appendChild(name); el.appendChild(btn);
      }
      const r = row(f.label + (f.unit && f.kind !== "range" ? ` (${f.unit})` : ""), el, f.wide || f.kind === "tube");
      if (window.Hints) Hints.attach(r.firstChild, Hints.field(c.type, f.key) || Hints.label(f.label), f.label);
      host.appendChild(r);
    });
    // what the part library adds for this kind of part: a line of text, then a panel (cad-components.js)
    const info = def.info && def.info(c);
    if (info) { const p = document.createElement("p"); p.className = "insp-help"; p.textContent = info; host.appendChild(p); }
    // a built-in transistor, MOSFET, JFET or diode: a copy of it into My library, and then this part on the copy
    if (window.PartLib && PartLib.canCopy(c.type, c.params.model)) {
      const p = document.createElement("p"); p.className = "insp-help"; p.id = "insp-lib-copy";
      const b = document.createElement("button"); b.className = "btn"; b.id = "btn-lib-copy"; b.textContent = "Copy to My library";
      b.title = "A copy of this part in My library: the same drawing, a SPICE model of the same numbers, its footprint and 3D body, to change as you like. This part stays as it is until you switch it.";
      b.onclick = () => { const id = copyToLibrary(c.type, c.params.model); if (id) { copiedTo.set(c.id, id); updateInspector(); } };
      // copied already (the library's change redraws this panel): the copy's name and the switch to it
      const cid = copiedTo.get(c.id), cp = cid && library.part(cid);
      if (cp) {
        p.textContent = `Copied to My library as ${cp.name}. `;
        const u = document.createElement("button"); u.className = "btn"; u.id = "btn-lib-use"; u.textContent = "Use the copy here";
        u.title = "Put the library copy in this part's place: same label, same wires (its pins are where the built-in part's are)";
        u.onclick = () => {
          const prm = library.paramsOf(cid); if (!prm) return;
          // the sheet's own fields (temperature, cooling, part number) go with it
          ["temp", "thermal", "hsr", "hsm", "partno", "lcsc"].forEach(k => { if (c.params[k] !== undefined && c.params[k] !== "") prm[k] = c.params[k]; });
          c.type = "part"; c.params = prm; copiedTo.delete(c.id); commit(); updateInspector(); render();
          setStatus("ok", `${c.label} now uses ${prm.name} from My library`);
        };
        p.appendChild(u); host.appendChild(p);
      } else { p.appendChild(b); host.appendChild(p); }
    }
    // a part from the user's library whose library part has changed since it was placed
    const old = c.type === "part" ? library.differs(c.params) : null;
    if (old && old.length) {
      const p = document.createElement("p"); p.className = "insp-help warn"; p.id = "insp-lib-old";
      const WHAT = { drawing: "drawing", footprint: "footprint", model: "SPICE model", name: "name" };
      p.textContent = `Its ${old.map(k => WHAT[k]).join(", ").replace(/, ([^,]*)$/, " and $1")} in your parts library ${old.length === 1 ? "has" : "have"} changed since it was placed. `;
      const b = document.createElement("button"); b.className = "btn"; b.id = "btn-lib-update"; b.textContent = "Update from the library";
      b.title = "Take the library's drawing, footprint and model. The value and the wires stay; a wire to a pin that moved has to be joined again.";
      b.onclick = () => { const same = S.comps.filter(k => k.type === "part" && k.params.lib === c.params.lib && k.label.replace(/\.\d+$/, "") === c.label.replace(/\.\d+$/, "")); const n = updateFromLibrary(same.length ? same : [c]); setStatus("ok", `${c.label.replace(/\.\d+$/, "")}: updated from the library${n > 1 ? ` (${n} units)` : ""}`); };
      p.appendChild(b); host.appendChild(p);
    }
    const panel = def.panel && def.panel(c, readoutApi(c));
    if (panel) host.appendChild(panel);
    if (!def.noLabel) {
      const pnIn = input("text", c.params.partno || "", v => { c.params.partno = v.trim(); commit(); updateInspector(); });
      // a part with its own maker's number (an XT connector's order code) shows it until another is typed
      if (def.partNo && def.partNo(c)) { pnIn.placeholder = def.partNo(c); pnIn.title = "The maker's order code goes to the BOM unless you type another"; }
      host.appendChild(row("Part number (BOM)", pnIn));
      // JLCPCB's stock number: the board maker's assembly BOM (Board ▾ Export → For the board maker…)
      const lcIn = input("text", c.params.lcsc || "", v => { v = v.trim().toUpperCase(); if (v) c.params.lcsc = v; else delete c.params.lcsc; commit(); updateInspector(); });
      lcIn.placeholder = "C…"; lcIn.title = "JLCPCB's stock number (C25804, from jlcpcb.com/parts or lcsc.com): the board maker export puts it in JLCPCB's assembly BOM so it takes exactly this part";
      host.appendChild(row("LCSC #", lcIn));
      // what the number says the real part is: Board Design takes its footprint and size (mpn.js)
      const pn = window.PartNo && PartNo.resolve(c.params, c.type);
      if (pn) { const p = document.createElement("p"); p.className = "insp-help" + (pn.warn.length ? " warn" : pn.known ? " ok" : ""); p.textContent = PartNo.describe(pn) + pn.warn.map(w => " · " + w).join(""); host.appendChild(p); }
    }
    const live = document.createElement("div"); live.id = "insp-live"; live.className = "insp-live";
    host.appendChild(live);
    const act = document.createElement("div"); act.className = "insp-actions";
    act.innerHTML = `<button class="btn" data-a="rot" title="Rotate (Space)" ${def.noRotate ? "disabled" : ""}>${ICONS.rotate} Rotate</button><button class="btn" data-a="mir" title="Mirror left–right (M)" ${canMirror(c.type) ? "" : "disabled"}>${ICONS.mirror} Mirror</button><button class="btn danger" data-a="del" title="Delete (Del)">${ICONS.delete} Delete</button>`;
    act.querySelector('[data-a="rot"]').onclick = rotateSelection;
    act.querySelector('[data-a="mir"]').onclick = mirrorSelection;
    act.querySelector('[data-a="del"]').onclick = deleteSelection;
    host.appendChild(act);
  }

  // "1.4W · 64% of 2.2W": the share of the rating goes on a second, quieter line
  function kv(k, v, cls) {
    // a name from the circuit's file (a net, a model, a sheet) may stand in either: always text, never HTML
    const m = /^(.*?) · (\d+% of .*)$/.exec(v);
    return `<div class="kv${cls ? " " + cls : ""}"><span>${escH(k)}</span><b>${m ? `${escH(m[1])}<small>${escH(m[2])}</small>` : escH(v)}</b></div>`;
  }

  // the rms voltage between two of a part's pins over the capture (the DC value without one)
  function vRmsAcross(c, a, b) {
    const wa = waveOf(c, a), wb = waveOf(c, b);
    if (wa && wb) { let s = 0; for (let i = 0; i < wa.length; i++) { const v = wa[i] - wb[i]; s += v * v; } return Math.sqrt(s / wa.length); }
    const va = netDC(pinNetOf(c, a)), vb = netDC(pinNetOf(c, b));
    return va === null || vb === null ? null : Math.abs(va - vb);
  }
  // a fuse's or an inrush limiter's rms current, and the resistance it ran at (an NTC's self-heated one)
  function seriesPart(c) {
    const r = c.type === "fuse" ? CadLib.fuseCold(c.params.a) : S.sim.result && S.sim.result.ntc && S.sim.result.ntc[c.id] ? S.sim.result.ntc[c.id].r : null, v = vRmsAcross(c, "1", "2");
    return r === null || v === null ? null : { r, i: v / r, p: v * v / r };
  }
  // The simulation as a part sees it, for the readouts and panels of the part library
  // (cad-components.js: readout(c, R), panel(c, R)).
  function readoutApi(c) {
    const netOf = pid => pinNetOf(c, pid);
    const vAcross = (a, b) => { const va = netDC(netOf(a)), vb = netDC(netOf(b)); return va === null || vb === null ? null : va - vb; };
    const vRms = (a, b) => vRmsAcross(c, a, b);
    const pAvg = (a, b, R) => { const wa = waveOf(c, a), wb = waveOf(c, b); if (!wa || !wb) { const v = vAcross(a, b); return v === null ? null : v * v / R; } let s = 0; for (let i = 0; i < wa.length; i++) { const v = wa[i] - wb[i]; s += v * v; } return s / wa.length / R; };
    return {
      comps: S.comps, netOfComp: (q, pid) => pinNetOf(q, pid),
      r: S.sim.result, kv, note: (text, cls) => `<p class="insp-help${cls ? " " + cls : ""}">${escH(text)}</p>`,
      vAcross, vRms, pAvg, netDC, pinNet: netOf, pinCurrent: pid => pinCurrent(c, pid),
      // the source of a power rail's net: this rail or the first other rail on it (buildNetlist)
      railDevice: () => { const n = netOf("1"), k = S.comps.find(q => q.type === "rail" && pinNetOf(q, "1") === n && S.sim.result.dc.devices[q.id]); return k ? S.sim.result.dc.devices[k.id] : null; },
      tubeData: () => tubeData(c), tubeLimits: () => tubeLimits(c), limitRows: () => limitRows(c),
      heaters: () => heaterBudgetNow(), ptxHt: () => ptxHtLoad(c),
      seriesPart: () => seriesPart(c), resistorPower: () => resistorPower(c), speakerPower: () => speakerPower(c), antennaPower: () => antennaPower(c), otDcCurrent: () => otDcCurrent(c),
      scopeChannels: () => scopeChannels(c), wave: pid => waveOf(c, pid), signalFreq, stats, part: () => partState(c), chip: () => chipState(c),
      // with the signal on (cad-results.js): averages over the cycle, or the DC values without a signal
      sig: {
        on: !!(S.sim.result && S.sim.result.sig),
        pinCurrent: pid => sigPinCurrent(c, pid),
        vAcross: (a, b) => { const va = netAvg(netOf(a)), vb = netAvg(netOf(b)); return va === null || vb === null ? null : va - vb; },
        dev: id => sigDevice(id === undefined ? c.id : id), differs: sigDiffers
      }
    };
  }
  function liveReadout(c) {
    const head = `<div class="insp-sub">Operating point${simPct()}</div>`;
    if (!S.sim.result) return head + `<p class="insp-help">${escH(S.sim.error || (S.sim.busy ? "Simulating…" : "Not simulated yet."))}</p>`;
    const f = LIB[c.type].readout, body = f ? f(c, readoutApi(c)) : "";
    return body ? head + body : "";
  }

  function buildCircuitPanel(host) {
    host.innerHTML = `<div class="insp-title">Circuit</div><div id="insp-live" class="insp-live"></div>
      <button class="btn wide" id="btn-insp-bom" data-ico="bom" title="The parts to buy, with part numbers, stock and prices from DigiKey, Mouser and LCSC, and order files for each shop (B)">Bill of materials and prices</button>
      <button class="btn wide" id="btn-renumber" title="Letter code (R, C, D, Q, V …) and number for every part, in reading order">Renumber designations</button>
      <p class="insp-help">Click a part to see and edit it. Help and keyboard shortcuts: <kbd>F1</kbd> or the <b>?</b> button.</p>`;
    const rb = host.querySelector("#btn-renumber"); if (rb) rb.addEventListener("click", renumber);
    // the bill of materials, where a newcomer looks for "what do I buy" (also View ▾ and B)
    const bb = host.querySelector("#btn-insp-bom"); if (bb) { bb.addEventListener("click", () => cmds.run("bom")); if (window.Icons && Icons.decorate) Icons.decorate(host); }
  }
  // where the power goes: output into speakers, dissipation per kind of part, what the DC supplies deliver
  function powerSummary() {
    const t = powerTotals(); if (!t) return "";
    const { out, tubes, semi, ics, res, sup, haveSup } = t;
    let h = `<div class="insp-sub">Power</div>`;
    if (out > 0) h += kv("Output (speakers)", fmtEng(out, "W", 2));
    if (tubes > 0) h += kv("Tubes (anode + screen)", fmtEng(tubes, "W", 2));
    if (semi > 0) h += kv("Transistors", fmtEng(semi, "W", 2));
    if (ics > 0) h += kv("Integrated circuits", fmtEng(ics, "W", 2));
    if (res > 0) h += kv("Resistors", fmtEng(res, "W", 2));
    if (haveSup) h += kv("From DC supplies", fmtEng(sup, "W", 2));
    return h;
  }
  // the last result's power: into the speakers, per kind of part, and from the DC supplies (W)
  function powerTotals() {
    const r = S.sim.result; if (!r) return null;
    let out = 0, tubes = 0, res = 0, semi = 0, ics = 0, sup = 0, haveSup = false;
    S.comps.forEach(c => {
      if (c.type === "speaker" || c.type === "loadbox") { const sp = speakerPower(c); if (sp) out += sp.p; }
      else if (c.type === "antenna") { const a = c.params.rx !== "on" && antennaPower(c); if (a && !a.tran && a.p > 0) out += a.p; }
      else if (c.type === "resistor") { const p = resistorPower(c); if (p) res += p; }
      else if (c.type === "tube") { const d = tubeData(c); if (d && d.dc && d.kind !== "rectifier") tubes += (d.metrics ? d.metrics.pAvg : d.dc.vak * d.dc.ia) + (d.dc.vg2k && d.dc.ig2 ? d.dc.vg2k * d.dc.ig2 : 0); }
      else if (c.type === "opamp" || c.type === "chipamp") { const d = (r.dc.devices[c.id] || {}).main; if (d && d.pd > 0) ics += d.pd; }
      else if (c.type === "classd") [c.id, c.id + "#n"].forEach(k => { const d = (r.dc.devices[k] || {}).main; if (d && d.pd > 0) ics += d.pd; });
      else if (CadLib.isTransistor(c.type)) { const d = (r.dc.devices[c.id] || {}).main; if (d && d.pd > 0) semi += d.pd; }
      else if (c.type === "reg" || c.type === "tl431") { const d = (r.dc.devices[c.id] || {}).main; if (d && d.pd > 0) ics += d.pd; }
      else if (c.type === "vdc" || c.type === "rail") { const d = (r.dc.devices[c.id] || {}).main; if (d) { sup += -d.i * c.params.v; haveSup = true; } }
    });
    return { out, tubes, semi, ics, res, sup, haveSup };
  }

  function circuitReadout() {
    const T = topo();
    const counts = {};
    S.comps.forEach(c => { counts[c.type] = (counts[c.type] || 0) + 1; });
    // the title frame and notes are not parts; an empty sheet has no nets and nothing to renumber
    const rb = document.getElementById("btn-renumber"); if (rb) rb.hidden = !hasCircuit(); const bb = document.getElementById("btn-insp-bom"); if (bb) bb.hidden = !hasCircuit();
    const h = kv("Parts · wires · nets", `${S.comps.filter(c => c.type !== "frame" && c.type !== "note").length} · ${S.wires.length} · ${hasCircuit() ? T.nodeCount : 0}`) + powerSummary();
    return h + `<div class="insp-sub">Checks${simPct()}</div>` + checksHTML(circuitIssues());
  }
  const checksHTML = issues => (issues.length ? issues.map(i => `<p class="insp-help warn">⚠ ${escH(i)}</p>`).join("") : `<p class="insp-help ok">✓ No problems found.</p>`);
  // The Checks tab of the panel under the sheet: the same list, with the count on its tab
  function renderChecks() {
    const host = document.getElementById("checks-pane"), count = document.getElementById("checks-count");
    if (!host) return;
    const issues = circuitIssues();
    count.textContent = issues.length ? String(issues.length) : "";
    if (!host.hidden) host.innerHTML = checksHTML(issues);
  }
  // wiring problems and every part beyond its rating, one sentence each
  // the circuit as cad-erc.js checks it: every part with the net of each wired pin
  function erc() {
    if (!window.CadErc || !hasCircuit()) return [];
    const T = topo(), skip = new Set(["frame", "note", "scope", "irremote"]);
    return CadErc.check({ parts: S.comps.filter(c => !skip.has(c.type)).map(c => ({ label: c.label || LIB[c.type].name, type: c.type, params: c.params,
      pins: compPins(c).map(p => { const k = c.id + ":" + p.id; return { id: p.id, net: T.pinConnected.get(k) ? T.pinNet.get(k) : undefined }; }) })) });
  }
  // a part's dissipation averaged with the signal on (-Infinity without a signal-driven run)
  function sigPd(c) { const r = S.sim.result, d = r && r.sig && (r.sig.devices[c.id] || {}).main; return d && isFinite(d.pd) ? d.pd : -Infinity; }
  // the worse of a pin's DC current and its average with the signal on
  // ---------------------------------------------------------------------------
  // Power transformer budget: heaters by voltage against the heater windings on the sheet (the tubes'
  // heaters are not drawn), and each catalogue transformer's HT winding against its rating
  // ---------------------------------------------------------------------------
  function heaterLoads() {
    const out = [], seen = new Set();
    S.comps.forEach(c => {
      const l = c.label || "", m = /^(.*)\.\d+$/.exec(l), env = m ? m[1] : l;   // the sections of one dual triode share one heater
      if (c.type === "tube") {
        const t = tubeByName(c.params.tube); if (!t || !(+t.vh > 0) || !(+t.ih > 0)) return;
        if (env && seen.has(env)) return; if (env) seen.add(env);
        out.push({ who: `${env || "tube"} (${t.commonName || c.params.tube})`, v: +t.vh, a: +t.ih, ct: !!t.hasPin9CenterTap });
      } else if (c.type === "eye") { const e = CadLib.EYES[c.params.model]; if (e) out.push({ who: `${l} (${c.params.model})`, v: 6.3, a: e.ih || 0.3 }); }
      else if (c.type === "hgrect") { const h = CadLib.HGRECTS[c.params.model]; if (h) out.push({ who: `${l} (${c.params.model})`, v: h.vf, a: h.ihf }); }
    });
    return out;
  }
  function heaterSupplies() {
    const out = [];
    S.comps.forEach(c => {
      if (c.type === "ptx_cat") { const m = CadLib.powerTx(c.params.model, c.params.tap).m; CadLib.heaterWindings(m.heaters).forEach(w => out.push({ who: `${c.label} ${w.text}`, v: w.v, a: w.a, tx: c.id })); }
      else if (c.type === "htx") { const h = CadLib.heaterTx(c.params.model, c.params.tap, c.params.wiring); out.push({ who: `${c.label} ${h.vs} V ${h.ia} A`, v: h.vs, a: h.ia, tx: c.id }); }
      else if (c.type === "sovtx") { const m = CadLib.sovTx(c.params.model); m.windings.forEach(w => { const v = w.v[w.v.length - 1]; if (v <= 13.3) out.push({ who: `${c.label} ${w.pins[0]}-${w.pins[w.pins.length - 1]} ${v} V ${w.i} A`, v, a: w.i, tx: c.id }); }); }
    });
    return out;
  }
  // the budget, when the sheet has a transformer whose heater windings are known
  function heaterBudgetNow() { const sup = heaterSupplies(); return sup.length ? CadLib.heaterBudget(heaterLoads(), sup) : null; }
  // a catalogue power transformer's HT winding: the DC it delivers and each half's rms, against its rating
  // (Hammond rates mA DC; Antek's toroids rate AC rms per winding)
  function ptxHtLoad(c) {
    const h = CadLib.powerTx(c.params.model, c.params.tap), m = h.m, p1 = waveOf(c, "P1"), p2 = waveOf(c, "P2");
    const halves = h.ct ? [["HT1", "CT"], ["CT", "HT2"]] : [["HT1", "HT2"]];
    const cur = halves.map(([a, b]) => CadLib.powerTxHt(h, p1, p2, waveOf(c, a), waveOf(c, b)));
    const rms = cur.every(Boolean) ? Math.max(...cur.map(q => q.rms)) : null;
    let dc = null;
    if (h.ct) { const a = pinCurrent(c, "CT"), b = sigPinCurrent(c, "CT"); dc = a === null && b === null ? null : Math.max(Math.abs(a || 0), Math.abs(b || 0)); }
    else if (cur[0]) dc = cur[0].mean;
    const ac = !!m.toroid, used = ac ? rms : dc;
    return { m, dc, rms, ac, used, share: used === null ? null : used * 1000 / m.ma };
  }
  function worstPinCurrent(c, pid) { const a = pinCurrent(c, pid), b = sigPinCurrent(c, pid); return a === null ? b : b === null ? a : Math.abs(b) > Math.abs(a) ? b : a; }
  function circuitIssues() {
    const T = topo();
    const issues = [];
    if (hasCircuit() && !T.hasGround) issues.push("No ground symbol.");
    badValues().forEach(b => issues.push(b.msg + "."));
    const open = [];
    const ncWired = [];
    S.comps.forEach(c => { if (c.type === "scope") return; const nc = ncPins(c); compPins(c).forEach(p => { if (nc.has(p.id)) { if (T.pinConnected.get(c.id + ":" + p.id)) ncWired.push(`${c.label || LIB[c.type].name}.${p.id}`); return; } if (!T.pinConnected.get(c.id + ":" + p.id)) { if (c.type === "opt_pp" && (p.id === "U1" || p.id === "U2")) return; if (c.type === "opamp" && (p.id === "1" || p.id === "8")) return; if (c.type === "mcu" && (p.id !== "GND" || T.boardGround)) return;   /* a board on USB with no ground symbol: its GND is the ground */ if (c.type === "lcd" && !/^(VSS|VDD|GND|VCC)$/.test(p.id)) return; if (c.type === "chip" && (CadLib.busChip(c).open || []).includes(p.id)) return; if (c.type === "relay" && /^\d[24]$/.test(p.id) && T.pinConnected.get(c.id + ":" + p.id[0] + "1") && T.pinConnected.get(c.id + ":" + p.id[0] + (p.id[1] === "2" ? "4" : "2"))) return; /* a changeover contact's unused throw */ if (c.type === "l298n" && (p.id === "ENA" || p.id === "ENB" || (p.id === "5V" && c.params.reg !== "off") || [["IN1", "IN2", "OUT1", "OUT2"], ["IN3", "IN4", "OUT3", "OUT4"]].some(b => b.includes(p.id) && b.every(k => !T.pinConnected.get(c.id + ":" + k))))) return; if (c.type === "motorpot" && /^(1b|2b|Wb)$/.test(p.id) && ["1b", "2b", "Wb"].every(k => !T.pinConnected.get(c.id + ":" + k))) return; if (c.type === "stepdrv" && (/^(EN|MS[123])$/.test(p.id) || (p.id === "VDD" && c.params.model === "DRV8825"))) return; if (c.type === "fan" && (p.id === "TACH" || p.id === "PWM")) return; /* a fan runs flat out with PWM open, as its spec says */ if (c.type === "optenc" && p.id === "Z") return; if (c.type === "encoder" && (p.id === "S1" || p.id === "S2") && !T.pinConnected.get(c.id + ":S1") && !T.pinConnected.get(c.id + ":S2")) return; open.push(`${c.label || LIB[c.type].name}.${p.id}`); } }); });
    if (S.comps.some(c => c.type === "irremote") && !S.comps.some(c => c.type === "irrecv")) issues.push("A remote control is on the sheet, but no IR receiver to see it: add one from Sensors & actuators.");
    const lonely = S.comps.filter(c => c.type === "offsheet" && !connRefs(c).length && !S.comps.some(k => k !== c && (k.type === "offsheet" || k.type === "rail") && connName(k) === connName(c))).map(c => c.params.name || "(no name)");
    if (lonely.length) issues.push("Sheet connectors without a partner: " + lonely.join(", "));
    // net labels: two names on one net, and a label named like a connector or rail it does not reach (a label stays on its sheet)
    const labelsOn = new Map(), globalNet = new Map();
    S.comps.forEach(c => { const n = String(c.params.name || "").trim(); if (!n) return; const net = T.pinNet.get(c.id + ":1"); if (c.type === "netlabel") { if (!labelsOn.has(net)) labelsOn.set(net, new Set()); labelsOn.get(net).add(n); } else if (c.type === "offsheet" || c.type === "rail") globalNet.set(n.toUpperCase(), net); });
    const twoNames = [...labelsOn.values()].map(set => [...set].filter((t, i, a) => a.findIndex(u => u.toUpperCase() === t.toUpperCase()) === i)).filter(l => l.length > 1).map(l => l.join(" = "));
    if (twoNames.length) issues.push("Net labels with two names on one net: " + twoNames.join("; "));
    const apart = [];
    labelsOn.forEach((set, net) => set.forEach(n => { const g = globalNet.get(n.toUpperCase()); if (g !== undefined && g !== net && !apart.includes(n)) apart.push(n); }));
    // buses: each wire leaving a bus needs a member's name, and the name must be one of the bus's
    const unnamed = [], strangers = [];
    S.comps.filter(c => c.type === "bus").forEach(b => {
      const segs = busSegs(b), mem = new Set(CadLib.busMembers(b.params.name).map(t => t.toUpperCase()));
      S.wires.forEach(w => {
        if (![[w.x1, w.y1], [w.x2, w.y2]].some(([x, y]) => segs.some(q => onSeg(q, x, y)))) return;
        const names = labelsOn.get(T.wireNet.get(w.id));
        if (!names || !names.size) unnamed.push(b.params.name || "bus");
        else names.forEach(n => { if (!mem.has(n.toUpperCase()) && !strangers.includes(n)) strangers.push(`${n} (on ${b.params.name || "a bus"})`); });
      });
    });
    if (unnamed.length) issues.push(`Wires leaving a bus with no net label: ${unnamed.length} (${[...new Set(unnamed)].join(", ")}); label each with a member's name (right-click the bus → Take a signal)`);
    if (strangers.length) issues.push("Net labels on a bus's wire that are not members of the bus: " + strangers.join(", "));
    if (apart.length) issues.push(`Net labels named like a sheet connector or power rail but not joined to it: ${apart.join(", ")} (a label reaches only its own sheet; use a Sheet connector)`);
    // power rails: one voltage per net, never on ground
    const railsOn = new Map();
    S.comps.forEach(c => { if (c.type !== "rail") return; const n = T.pinNet.get(c.id + ":1"); if (!railsOn.has(n)) railsOn.set(n, []); railsOn.get(n).push(c); });
    railsOn.forEach((list, n) => {
      const named = list.map(c => `${c.params.name || "(no name)"} ${fmtEng(+c.params.v || 0, "V")}`).filter((t, i, a) => a.indexOf(t) === i);
      if (n === 0) issues.push("Power rail on ground: " + named.join(", "));
      else if (list.some(c => +c.params.v !== +list[0].params.v)) issues.push(`Power rails on one net with different voltages: ${named.join(", ")} (the simulation uses ${named[0]})`);
    });
    // one designator on two parts: the bill of materials, the board and the exports could not tell them apart
    const named = new Map(), twice = [];
    S.comps.forEach(c => { const l = LIB[c.type].noLabel ? "" : String(c.label || "").trim().toUpperCase(); if (!l) return; named.set(l, (named.get(l) || 0) + 1); if (named.get(l) === 2) twice.push(c.label); });
    if (twice.length) issues.push(`Designators used by more than one part: ${twice.slice(0, 8).join(", ")}${twice.length > 8 ? ` (+${twice.length - 8})` : ""} (change one in its inspector, or Renumber designations)`);
    if (open.length) issues.push("Unconnected pins: " + open.slice(0, 8).join(", ") + (open.length > 8 ? ` (+${open.length - 8})` : ""));
    if (ncWired.length) issues.push("Pins marked not connected but wired: " + ncWired.join(", ") + " (right-click the pin → Clear not connected)");
    // parts whose terminals are wired together
    const shortPairs = { resistor: [["1", "2"]], capacitor: [["1", "2"]], electrolytic: [["+", "-"]], inductor: [["1", "2"]], speaker: [["+", "-"]], fuse: [["1", "2"]], ntc: [["1", "2"]], mov: [["1", "2"]], gasreg: [["A", "K"]], neon: [["A", "K"]], eye: [["T", "K"]], itx: [["P1", "P2"], ["S1", "S2"]], htx: [["P1", "P2"], ["S1", "S2"]], diode: [["A", "K"]], bridge: [["+", "-"], ["AC1", "AC2"]], zener: [["A", "K"]], led: [["A", "K"]], npn: [["C", "E"]], pnp: [["C", "E"]], nmos: [["D", "S"]], pmos: [["D", "S"]], njf: [["D", "S"]], pjf: [["D", "S"]], reg: [["I", "O"]], tl431: [["K", "A"]], vdc: [["+", "-"]], pickup: [["+", "-"]], phono: [["+", "-"]], relay: [["A1", "A2"]], vactrol: [["A", "K"]], isrc: [["+", "-"]], opamp: [["V+", "V-"]], chipamp: [["V+", "V-"]], siggen: [["+", "-"]], rfport: [["+", "-"]],
      opt_se: [["P1", "P2"], ["S1", "S2"]], opt_cat: [["P1", "P2"], ["S1", "S2"]], opt_pp: [["P1", "CT"], ["CT", "P2"], ["S1", "S2"]], ptx: [["HT1", "CT"], ["CT", "HT2"]] };
    const shorted = [];
    S.comps.forEach(c => (shortPairs[c.type] || []).forEach(([a, b]) => {
      const na = T.pinNet.get(c.id + ":" + a), nb = T.pinNet.get(c.id + ":" + b);
      if (na !== undefined && na === nb && T.pinConnected.get(c.id + ":" + a)) shorted.push(`${c.label}(${a}–${b})`);
    }));
    if (shorted.length) issues.push("Shorted by wiring: " + shorted.join(", "));
    // the rules on pin types (cad-erc.js): inputs with no DC path, supply pins fed by nothing, outputs against each other
    erc().forEach(i => issues.push(i.text));
    // SPICE parts: one without a model, or with a model the simulator cannot run, is left out
    S.comps.forEach(c => {
      if (c.type !== "spice") return;
      if (!c.params.text) { issues.push(`${c.label} has no SPICE model yet (select it, then Model…): it is left out of the simulation.`); return; }
      try { window.SpiceNet.flat(c.params.text, c.params.sub).warnings.forEach(w => issues.push(`${c.label} (${c.params.sub}): ${w}.`)); }
      catch (e) { issues.push(`${c.label}: the model ${c.params.sub} cannot be simulated (${e.message}): the part is left out.`); }
    });
    // a unit of a library part's package whose model needs pins of a unit that is not on the sheet
    S.comps.forEach(c => {
      const m = c.type === "part" && (c.params.syms || []).length > 1 ? LIB.part.model(c) : null; if (!m) return;
      const own = new Set(compPins(c).map(q => q.id)), sibs = packageUnits(c), have = new Set(sibs.flatMap(o => compPins(o).map(q => q.id)));
      if (m.pack && sibs.some(o => +o.params.unit < +c.params.unit)) return;
      const miss = m.map.filter(k => k && k !== "0" && !own.has(k) && !have.has(k));
      if (miss.length) issues.push(`${c.label}: its model needs pin ${[...new Set(miss)].join(", ")} of the package, on a unit that is not on the sheet (the supply pins, usually): place that unit and wire it.`);
    });
    if (S.sim.error) issues.push(S.sim.error);
    (S.sim.warnings || []).forEach(w => issues.push(w));
    // power transformers: the HT winding against its rating, the heater windings against the tubes
    S.comps.forEach(c => { if (c.type !== "ptx_cat") return; const L = ptxHtLoad(c); if (L.share !== null && L.share > 1) issues.push(`${c.label} (${L.m.name}) HT winding carries ${(L.used * 1000).toFixed(0)} mA ${L.ac ? "rms" : "DC"}, more than its ${L.m.ma} mA rating.`); });
    (heaterBudgetNow() || []).forEach(g => {
      if (!g.need) return;
      if (!g.have) issues.push(`No heater winding for ${fmtEng(g.v, "V")} on the sheet's transformers: ${g.tubes.join(", ")} need${g.tubes.length > 1 ? "" : "s"} ${fmtEng(g.need, "A", 3)} (add a heater transformer, or note a DC heater supply).`);
      else if (g.need > g.have * 1.0001) issues.push(`Heaters at ${fmtEng(g.v, "V")} draw ${fmtEng(g.need, "A", 3)} (${g.tubes.join(", ")}), more than the ${fmtEng(g.have, "A", 3)} of ${g.windings.join(" + ")}.`);
    });
    S.comps.forEach(c => { if (c.type !== "opt_cat") return; const i = otDcCurrent(c), m = CadLib.OUTPUT_TX[c.params.model]; if (i !== null && m && i * 1000 > m.ma) issues.push(`${c.label} (${m.name}) carries ${(i * 1000).toFixed(0)} mA DC, more than its ${m.ma} mA rating.`); });
    S.comps.forEach(c => { if (c.type !== "opt_se" || !(+c.params.idc > 0)) return; const i = otDcCurrent(c); if (i !== null && i > +c.params.idc) issues.push(`${c.label} carries ${(i * 1000).toFixed(0)} mA DC, more than its ${fmtEng(+c.params.idc, "A")} rating.`); });
    // an output transformer's core driven past its knee
    S.comps.forEach(c => {
      const tr = (c.type === "opt_se" || c.type === "opt_cat" || c.type === "opt_pp") && S.sim.result && S.sim.result.tran && S.sim.result.tran.devices[c.id];
      if (!tr) return; let pk = 0; for (let k = 0; k < tr.i.length; k++) pk = Math.max(pk, Math.abs(tr.i[k]));
      if (pk > 0.95) issues.push(`${c.label}: the output transformer's core saturates (flux ${Math.round(pk * 100)} % of its knee): bass distortion. Less drive at this frequency${c.type === "opt_pp" ? ", the halves' DC in balance" : ", less DC"}, or a bigger transformer.`);
    });
    S.comps.forEach(c => { if (c.type !== "resistor" || !+c.params.w) return; const p = resistorPower(c); if (p !== null && p > +c.params.w) issues.push(`${c.label} dissipates ${fmtEng(p, "W", 2)}, more than its ${+c.params.w} W rating.`); });
    // a 3296 trimmer: its 0.5 W and 300 V
    S.comps.forEach(c => {
      if (c.type !== "pot" || c.params.body !== "3296W" || !S.sim.result) return;
      const T = CadLib.TRIM_3296, v = ["1", "W", "2"].map(k => netDC(pinNetOf(c, k)));
      if (v.some(x => x === null)) return;
      const f = Math.min(Math.max(+c.params.pos, 0.001), 0.999), r = +c.params.r, p = (v[0] - v[1]) ** 2 / (r * f) + (v[1] - v[2]) ** 2 / (r * (1 - f)), top = Math.abs(v[0] - v[2]);
      if (p > T.w) issues.push(`${c.label} (3296W trimmer) dissipates ${fmtEng(p, "W", 2)}, more than its ${T.w} W.`);
      if (top > T.vmax) issues.push(`${c.label} (3296W trimmer) has ${fmtEng(top, "V", 1)} across its track, more than its ${T.vmax} V.`);
    });
    // a power resistor's body: its largest working voltage
    S.comps.forEach(c => {
      const b = c.type === "resistor" && CadLib.RES_BODIES[c.params.body]; if (!b || !S.sim.result) return;
      const wa = waveOf(c, "1"), wb = waveOf(c, "2"), va = netDC(pinNetOf(c, "1")), vb = netDC(pinNetOf(c, "2"));
      let pk = null; if (wa && wb) { pk = 0; for (let k = 0; k < wa.length; k++) pk = Math.max(pk, Math.abs(wa[k] - wb[k])); } else if (va !== null && vb !== null) pk = Math.abs(va - vb);
      if (pk !== null && pk > b.vmax) issues.push(`${c.label} (${c.params.body}) has ${fmtEng(pk, "V", 1)} across it, more than its ${b.vmax} V working voltage.`);
    });
    S.comps.forEach(c => {
      if (!CadLib.isTransistor(c.type) || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.semiTable(c.type)[c.params.model];
      if (!d || !m) return;
      const v = Math.abs(d.vce !== undefined ? d.vce : d.vds);
      // its dissipation at rest, and with the signal on (a class-B output idles cool)
      const ps = sigPd(c);
      if (d.pd > m.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(d.pd, "W", 2)}, more than its ${m.p} W rating.`);
      else if (ps > m.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(ps, "W", 2)} on average with the signal on, more than its ${m.p} W rating.`);
      if (v > m.v) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(0)} V across it, more than its ${m.v} V rating.`);
    });
    S.comps.forEach(c => {
      if (c.type !== "opamp" || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.OPAMPS[c.params.model];
      if (d && m && d.vs > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${d.vs.toFixed(1)} V between V+ and V−, more than its ${m.vmax} V rating.`);
      if (d && m && d.vs < 2) issues.push(`${c.label} (${c.params.model}) has no supply between V+ and V−.`);
    });
    // power amplifier ICs: the supply within its range, the dissipation within the package's, the LM3886 not muted
    S.comps.forEach(c => {
      if (c.type !== "chipamp" || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.CHIPAMPS[c.params.model];
      if (!d || !m) return;
      if (d.vs > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${d.vs.toFixed(1)} V between its supply pins, more than its ${m.vmax} V rating.`);
      else if (d.vs < m.vmin) issues.push(`${c.label} (${c.params.model}) has ${d.vs.toFixed(1)} V between its supply pins, less than the ${m.vmin} V it needs.`);
      const pd = Math.max(d.pd, sigPd(c));
      if (pd > m.pmax) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(pd, "W", 2)}${pd > d.pd ? " on average with the signal on" : ""}, more than the ${m.pmax} W its package can${c.params.model === "LM386" ? "" : " on a large heatsink"}.`);
      const mu = (S.sim.result.dc.devices[c.id + "#mute"] || {}).main;
      if (c.params.model === "LM3886" && mu && !(mu.i > 0.5e-3 || -mu.i > 0.5e-3)) issues.push(`${c.label} (LM3886) is muted: draw 0.5 mA or more from its mute pin (8), a resistor to V− (10 kΩ from −28 V).`);
      if (c.params.model === "TDA7265" && !/\.2$/.test(c.label || "")) {
        const vp = netDC(pinNetOf(c, "V+")), vm = netDC(pinNetOf(c, "MUTE"));
        if (vp !== null && vm !== null && vp - vm < 6) issues.push(`${c.label} (TDA7265) is ${vp - vm < 2.5 ? "in standby" : "muted"}: MUTE/STAND-BY (pin 5) sits ${(vp - vm).toFixed(1)} V below +VS; it plays more than 6 V below +VS (tie it to GND, or through 10 kΩ).`);
      }
      if (c.params.model === "TDA7293" || c.params.model === "TDA7294") {
        const g = netDC(pinNetOf(c, "GND")), low = ["MUTE", "STBY"].filter(k => { const v = netDC(pinNetOf(c, k)); return v !== null && g !== null && v - g < 3.5; });
        if (low.length) issues.push(`${c.label} (${c.params.model}) is ${low.includes("STBY") ? "in standby" : "muted"}: ${low.map(k => (k === "MUTE" ? "MUTE (pin 10)" : "STAND-BY (pin 9)")).join(" and ")} must be above 3.5 V over its GND, a resistor from a 5 V or so rail.`);
      }
    });
    // class-D amplifier ICs: PVCC (and VDD) within range, not shut down by undervoltage, an output not stuck at a rail
    S.comps.forEach(c => {
      if (c.type !== "classd" || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.CLASSD_AMPS[c.params.model] || CadLib.CLASSD_AMPS.TPA3116D2;
      if (!d) return;
      const k = c.params.model || "TPA3116D2", gnd = netDC(pinNetOf(c, "GND")), vdd = m.vdd ? netDC(pinNetOf(c, "VDD")) : null;
      if (d.vs > m.vmax) issues.push(`${c.label} (${k}) has ${d.vs.toFixed(1)} V on PVCC, more than its ${m.vmax} V rating.`);
      else if (d.vs < m.uvlo) issues.push(`${c.label} (${k}) is off: PVCC is ${d.vs.toFixed(1)} V, under its ${m.uvlo} V undervoltage limit (it needs ${m.vmin}–${m.vmax} V).`);
      else if (d.vs < m.vmin) issues.push(`${c.label} (${k}) has ${d.vs.toFixed(1)} V on PVCC, less than the ${m.vmin} V it is specified from.`);
      if (m.vdd && vdd !== null && gnd !== null && vdd - gnd < m.uvdd) issues.push(`${c.label} (${k}) is off: VDD is ${(vdd - gnd).toFixed(1)} V; it needs 12 V for its gates and logic (pins 1, 2, 22).`);
      const ps = Math.max(d.pd + ((S.sim.result.dc.devices[c.id + "#n"] || {}).main || { pd: 0 }).pd, sigPd(c) * 2);
      if (ps > m.pdmax) issues.push(`${c.label} (${k}) dissipates about ${fmtEng(ps, "W", 2)} in this channel, more than the ${m.pdmax} W its package takes ${m.pkg.endsWith("-EP") ? "on a large ground copper area" : "with a heatsink on its PowerPAD"}.`);
    });
    S.comps.forEach(c => {
      if (c.type !== "reg" || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.REGS[c.params.model];
      if (!d || !m) return;
      const across = m.adj ? d.vio : d.vin;
      if (across > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${across.toFixed(1)} V ${m.adj ? "between input and output" : "at its input"}, more than its ${m.vmax} V rating.`);
      if (d.pd > m.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(d.pd, "W", 2)}, more than its ${m.p} W rating.`);
      else if (CadLib.HEATSINKS[c.params.hsm] && /^TO-(220|3|3P|247)\b/.test(m.pkg)) {
        // on the heatsink picked: 5 °C/W from the junction to the case and 0.5 °C/W of pad, in 40 °C air
        const tj = 40 + d.pd * (5.5 + CadLib.HEATSINKS[c.params.hsm].rth);
        if (tj > 125) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(d.pd, "W", 2)}: on the ${c.params.hsm} heatsink (${CadLib.HEATSINKS[c.params.hsm].rth} °C/W) its chip would reach ${Math.round(tj)} °C in 40 °C air, over 125 °C. Pick a larger heatsink or drop less voltage in it.`);
      } else if (d.pd > (m.pkg === "TO-92" ? 0.6 : 2)) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(d.pd, "W", 2)}: ${m.pkg === "TO-92" ? "too much for a TO-92" : /^TO-(220|3|3P|247)\b/.test(m.pkg) ? "it needs a heatsink (pick one in its Heatsink field)" : "it needs a heatsink"}.`);
      if (d.vin > 1 && d.vio < m.vdo + 0.5) issues.push(`${c.label} (${c.params.model}) is in dropout: ${d.vio.toFixed(2)} V between input and output, it needs ${(m.vdo + 0.5).toFixed(1)} V or more.`);
      if (m.adj && d.vio > 1 && d.iout < m.iq) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(d.iout, "A", 2)}, less than its ${fmtEng(m.iq, "A")} minimum load: the output rises.`);
    });
    S.comps.forEach(c => {
      if (c.type !== "tl431" || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.SHUNTS[c.params.model];
      if (d && m && d.vka > m.v) issues.push(`${c.label} (${c.params.model}) has ${d.vka.toFixed(1)} V on its cathode, more than its ${m.v} V rating.`);
      if (d && m && d.pd > m.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(d.pd, "W", 2)}, more than its ${m.p} W rating.`);
      if (d && m && m.fixed && d.ik > m.iop) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(d.ik, "A", 2)}, more than the ${fmtEng(m.iop, "A")} it is specified for: raise the resistor feeding it.`);
      else if (d && m && m.fixed && d.ik < m.izmin && d.vka > 0.5) issues.push(`${c.label} (${c.params.model}) carries only ${fmtEng(Math.max(d.ik, 0), "A", 2)}, less than the ${fmtEng(m.izmin, "A")} it needs to hold ${m.fixed} V: lower the resistor feeding it or the load.`);
    });
    // diodes and bridges: the peak reverse voltage over the capture (or DC) against VRRM, the average current against the rating
    S.comps.forEach(c => {
      if ((c.type !== "diode" && c.type !== "bridge") || !S.sim.result) return;
      const m = c.type === "diode" ? CadLib.DIODES[c.params.model] : CadLib.BRIDGES[c.params.model];
      if (!m) return;
      const [hi, lo] = c.type === "diode" ? ["K", "A"] : ["+", "-"], wh = waveOf(c, hi), wl = waveOf(c, lo);
      let piv = null;
      if (wh && wl) { piv = -Infinity; for (let k = 0; k < wh.length; k++) piv = Math.max(piv, wh[k] - wl[k]); }
      else { const a = netDC(pinNetOf(c, hi)), b = netDC(pinNetOf(c, lo)); if (a !== null && b !== null) piv = a - b; }
      const i = worstPinCurrent(c, c.type === "diode" ? "A" : "+"), iav = i === null ? null : Math.abs(i);
      if (piv !== null && piv > m.v) issues.push(`${c.label} (${c.params.model}) sees ${piv.toFixed(0)} V in reverse, more than its ${m.v} V rating.`);
      if (iav !== null && iav > m.i) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(iav, "A", 2)} on average, more than its ${m.i} A rating.`);
    });
    S.comps.forEach(c => {
      if (c.type !== "zener" || !S.sim.result) return;
      const z = CadLib.ZENERS[c.params.model], v = netDC(pinNetOf(c, "A")), w = netDC(pinNetOf(c, "K")), i = pinCurrent(c, "A");
      // (with the signal on, a clipping zener: its elements' average power)
      const r = S.sim.result, ps = r.sig ? ["", "#zz", "#bd", "#bv"].reduce((a, k) => a + (((r.sig.devices[c.id + k] || {}).main || {}).pd || 0), 0) : 0;
      if (z && v !== null && w !== null && i !== null && Math.abs((v - w) * i) > z.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(Math.abs((v - w) * i), "W", 2)}, more than its ${z.p} W rating.`);
      else if (z && ps > z.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(ps, "W", 2)} on average with the signal on, more than its ${z.p} W rating.`);
    });
    // TVS diodes: conducting at the operating point (the rail above the stand-off voltage);
    // current-regulator diodes, the LM334 and optocouplers: their voltage, current and power ratings
    S.comps.forEach(c => {
      if (!S.sim.result) return;
      const dv = (pa, pb) => { const a = netDC(pinNetOf(c, pa)), b = netDC(pinNetOf(c, pb)); return a === null || b === null ? null : a - b; };
      if (c.type === "zener") {
        const z = CadLib.ZENERS[c.params.model], v = dv("K", "A");
        if (z && z.tvs && v !== null && v > z.vwm) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(1)} V across it, above its ${z.vwm} V stand-off voltage: a TVS must sit idle at the working voltage and conduct only in a surge. Take the next higher type.`);
      } else if (c.type === "crd") {
        const m = CadLib.CRDS[c.params.model], v = dv("A", "K"), i = pinCurrent(c, "A");
        if (!m || v === null) return;
        if (v > m.pov) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(0)} V across it, more than its ${m.pov} V peak operating voltage: put a resistor or a zener in series to take the rest.`);
        else if (i !== null && Math.abs(v * i) > m.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(Math.abs(v * i), "W", 2)}, more than its ${m.p} W.`);
        else if (v >= 0 && v < m.vk) issues.push(`${c.label} (${c.params.model}) has only ${v.toFixed(2)} V across it, below its ${m.vk} V knee: it is not regulating, its current follows the voltage.`);
        else if (v < -0.3) issues.push(`${c.label} (${c.params.model}) is reversed: it conducts like a plain diode that way. Turn it round (current flows from anode to cathode).`);
      } else if (c.type === "ccsic") {
        const m = CadLib.CCS_ICS[c.params.model], v = dv("P", "M"), i = pinCurrent(c, "P");
        if (!m || v === null) return;
        if (v > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(0)} V from V+ to V−, more than its ${m.vmax} V.`);
        else if (v < -0.3) issues.push(`${c.label} (${c.params.model}) is reversed: it blocks (up to 20 V) and passes no current. V+ goes to the positive side.`);
        else if (v < m.vmin) issues.push(`${c.label} (${c.params.model}) has only ${v.toFixed(2)} V across it; it needs ${m.vmin} V to hold its current.`);
        if (i !== null && Math.abs(i) > m.imax) issues.push(`${c.label} (${c.params.model}) is set for ${fmtEng(Math.abs(i), "A", 2)}, more than its ${fmtEng(m.imax, "A")}: raise the resistor from R to V−.`);
        if (i !== null && v !== null && Math.abs(v * i) > m.p) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(Math.abs(v * i), "W", 2)}, more than its ${m.p} W.`);
      } else if (c.type === "chargepump") {
        const m = CadLib.CHARGE_PUMPS[c.params.model], v = dv("V+", "GND"), i = worstPinCurrent(c, "OUT");
        if (!m || v === null) return;
        if (v > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(1)} V from V+ to GND, more than its ${m.vmax} V.`);
        else if (v < m.vmin) issues.push(`${c.label} (${c.params.model}) has only ${v.toFixed(1)} V from V+ to GND; it needs ${m.vmin} V${c.params.model === "ICL7660" ? " (down to 1.5 V with LV, pin 6, to GND)" : ""}.`);
        if (i !== null && Math.abs(i) > m.imax) issues.push(`${c.label} (${c.params.model}) delivers ${fmtEng(Math.abs(i), "A", 2)} from its output, more than its ${fmtEng(m.imax, "A")}.`);
      } else if (c.type === "ota") {
        const i = worstPinCurrent(c, "IABC"), v = dv("V+", "V-");
        if (i !== null && Math.abs(i) > 2e-3) issues.push(`${c.label} (LM13700) has ${fmtEng(Math.abs(i), "A", 2)} into IABC, more than its 2 mA: raise the resistor feeding it.`);
        if (v !== null && v > 36) issues.push(`${c.label} (LM13700) has ${v.toFixed(1)} V between V+ and V−, more than its 36 V.`);
      } else if (c.type === "micpre") {
        const m = CadLib.MIC_PRE[c.params.model], v = dv("V+", "V-");
        if (m && v !== null && v > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(1)} V between its supply pins, more than its ${m.vmax} V (±${m.vmax / 2} V).`);
        else if (m && v !== null && v < m.vmin) issues.push(`${c.label} (${c.params.model}) has only ${v.toFixed(1)} V between its supply pins; it needs ${m.vmin} V (±${m.vmin / 2} V).`);
      } else if (c.type === "diffrx" || c.type === "balout") {
        const v = dv("V+", "V-");
        if (v !== null && v > 36) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(1)} V between its supply pins, more than its 36 V (±18 V).`);
      } else if (c.type === "vca") {
        const i = worstPinCurrent(c, "IN"), v = dv("V+", "V-");
        if (i !== null && Math.abs(i) > 1.5e-3 * Math.SQRT2) issues.push(`${c.label} (THAT 2180) takes ${fmtEng(Math.abs(i), "A", 2)} at its input, past its 1.5 mA rms: raise the input resistor.`);
        if (v !== null && v > 36) issues.push(`${c.label} (THAT 2180) has ${v.toFixed(1)} V between V+ and V−, more than its 36 V.`);
      } else if (c.type === "bargraph") {
        const v = dv("V+", "V-");
        if (v !== null && v > 25) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(1)} V on its supply, more than its 25 V.`);
        for (let k = 1; k <= 10; k++) { const i = worstPinCurrent(c, "L" + k); if (i !== null && Math.abs(i) > 30e-3) { issues.push(`${c.label} (${c.params.model}) sinks ${fmtEng(Math.abs(i), "A", 2)} at LED ${k}, more than 30 mA: raise the resistor from REF OUT to REF ADJ.`); break; } }
      } else if (c.type === "optocoupler") {
        const m = CadLib.OPTOS[c.params.model], i = worstPinCurrent(c, "A"), v = dv("C", "E"), ic = pinCurrent(c, "C");
        if (!m) return;
        if (i !== null && i > 0.05) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(i, "A", 2)} in its LED, more than the 50 mA it is rated for: raise its series resistor.`);
        if (v !== null && v > m.vceo) issues.push(`${c.label} (${c.params.model}) has ${v.toFixed(0)} V from collector to emitter, more than its ${m.vceo} V.`);
        if (v !== null && v < -0.5) issues.push(`${c.label} (${c.params.model}) has its output reversed: the collector must be positive to the emitter.`);
        if (ic !== null && Math.abs(ic) > m.ic) issues.push(`${c.label} (${c.params.model}) passes ${fmtEng(Math.abs(ic), "A", 2)} in its transistor, more than ${fmtEng(m.ic, "A")}.`);
      }
    });
    // thyristors, optotriacs and SSRs: the mains' peak against their blocking voltage (above it they break over, not
    // modelled), the voltage across them at the operating point, an optotriac's LED current, an SSR's input voltage
    {
      const mainsPk = Math.max(0, ...S.comps.filter(c => c.type === "mains").map(c => (+c.params.vrms || 0) * Math.SQRT2));
      S.comps.forEach(c => {
        const t = c.type; if (t !== "scr" && t !== "triac" && t !== "optotriac" && t !== "ssr") return;
        const m = t === "optotriac" ? CadLib.OPTOTRIACS[c.params.model] : t === "ssr" ? CadLib.SSRS[c.params.model] : CadLib.THYRISTORS[c.params.model];
        if (!m) return;
        if (mainsPk > m.vdrm) issues.push(`${c.label} (${c.params.model}) blocks only ${m.vdrm} V, but the mains on the sheet peaks at ${mainsPk.toFixed(0)} V: it would break over and conduct on its own. Take a higher-voltage type (a 600 V or 800 V one).`);
        if (!S.sim.result) return;
        const dv = (pa, pb) => { const a = netDC(pinNetOf(c, pa)), b = netDC(pinNetOf(c, pb)); return a === null || b === null ? null : a - b; };
        const v = t === "scr" ? dv("A", "K") : t === "ssr" ? dv("L1", "L2") : dv("T2", "T1");
        if (v !== null && Math.abs(v) > m.vdrm) issues.push(`${c.label} (${c.params.model}) has ${Math.abs(v).toFixed(0)} V across it, more than its ${m.vdrm} V.`);
        if (t === "optotriac") { const i = worstPinCurrent(c, "A"); if (i !== null && i > 0.06) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(i, "A", 2)} in its LED, more than 60 mA: raise its series resistor.`); }
        if (t === "ssr") { const vi = dv("+", "-"); if (vi !== null && vi > m.vin[1]) issues.push(`${c.label} (${c.params.model}) has ${vi.toFixed(1)} V on its input, more than its ${m.vin[1]} V.`); else if (vi !== null && vi < -0.5) issues.push(`${c.label} (${c.params.model}) has its input reversed: + must be positive.`); }
        if (t === "scr" || t === "triac") { const ig = worstPinCurrent(c, "G"); if (ig !== null && Math.abs(ig) > 2) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(Math.abs(ig), "A", 2)} in its gate, more than the 2 A peak it takes: put a resistor in series.`); }
      });
    }
    // protection parts: a resettable fuse over its voltage or tripped at the operating point, a GDT straight across
    // the mains (it fires each half cycle and shorts the line until the zero), an ESD part held above its stand-off
    {
      const mainsPk = Math.max(0, ...S.comps.filter(c => c.type === "mains").map(c => (+c.params.vrms || 0) * Math.SQRT2));
      S.comps.forEach(c => {
        const t = c.type; if (t !== "pptc" && t !== "gdt" && t !== "esd") return;
        if (t === "gdt") { const m = CadLib.GDTS[c.params.model]; if (m && mainsPk > 0.85 * m.vs) issues.push(`${c.label} (${c.params.model}) sparks over at ${m.vs} V (±${m.tol} %), close to or under the mains' ${mainsPk.toFixed(0)} V peak: it may fire on the mains itself and hold an arc until the zero. Take one well above the peak (or put a varistor in series with it).`); }
        if (!S.sim.result) return;
        const dv = (pa, pb) => { const a = netDC(pinNetOf(c, pa)), b = netDC(pinNetOf(c, pb)); return a === null || b === null ? null : a - b; };
        if (t === "pptc") {
          const m = CadLib.PPTCS[c.params.model]; if (!m) return;
          const v = dv("1", "2"), i = pinCurrent(c, "1");
          if (v !== null && Math.abs(v) > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${Math.abs(v).toFixed(1)} V across it, more than its ${m.vmax} V: tripped at this voltage it may fail. Take a higher-voltage type.`);
          if (i !== null && v !== null && Math.abs(i) > 1e-9 && Math.abs(v / i) > 3 * CadLib.pptcModel(m).r0) issues.push(`${c.label} (${c.params.model}) is tripped at the operating point (${fmtEng(Math.abs(i), "A", 2)} through it): the load takes more than its ${m.ih} A hold current, or there is a fault.`);
          else if (i !== null && Math.abs(i) > m.ih) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(Math.abs(i), "A", 2)}, more than its ${m.ih} A hold current: it may trip. Take a larger one.`);
        }
        if (t === "esd") {
          const m = CadLib.ESDS[c.params.model]; if (!m) return;
          const pairs = m.kind === "usb" ? [["IO1", "GND"], ["IO2", "GND"], ["VBUS", "GND"]] : [["1", "2"]];
          pairs.forEach(([a, b]) => { const v = dv(a, b); if (v !== null && Math.abs(v) > m.vrwm + 0.05) issues.push(`${c.label} (${c.params.model}) has ${Math.abs(v).toFixed(2)} V on ${a === "1" ? "its line" : a}, above its ${m.vrwm} V stand-off: it leaks and may clamp the signal. Use a part for the line's voltage.`); });
        }
      });
    }
    // digital audio ICs: a DAC whose I²S link does not work (and why), straps and pins the chips need, outputs out of range
    if (S.comps.some(c => c.type === "daudio")) {
      const links = CadLib.daudioLinks(S.comps, (q, pid) => pinNetOf(q, pid)), T0 = topo();
      S.comps.forEach(c => {
        if (c.type !== "daudio") return;
        const k = c.params.model, me = links[c.id] || {}, role = me.role || {}, wired = pid => pinNetOf(c, pid) !== undefined && !!T0.pinConnected.get(c.id + ":" + pid), tag = `${c.label} (${k})`;
        const dv = (pa, pb) => { const a = netDC(pinNetOf(c, pa)), b = netDC(pinNetOf(c, pb)); return a === null || b === null ? null : a - b; };
        if (role.rx && ["DIN", "DATA", "DATA2", "SDATA", "MP1"].some(wired) && me.judge && !me.judge.ok) issues.push(`${tag} plays nothing: ${me.judge.why}.`);
        if (role.src && role.src.data !== undefined && wired({ CS8416: "SDOUT", ADAU1701: "MP6" }[k] || "DOUT") && me.masters !== 1) issues.push(`${tag}: ${me.masters ? "two chips drive its I²S clocks; make one of them a slave" : "no chip drives its I²S clocks; strap one of them as the master"}.`);
        if (k === "PCM5102A") {
          if (!wired("XSMT")) issues.push(`${tag}: XSMT is open, so it may stay muted: tie it to AVDD (or drive it from a pin).`);
          if (!wired("SCK")) issues.push(`${tag}: SCK is open: tie it to DGND to let its PLL make the system clock from BCK, or feed it a system clock.`);
          if (!(wired("CAPP") && wired("CAPM") && wired("VNEG"))) issues.push(`${tag}: its charge pump needs 2.2 µF across CAPP–CAPM and from VNEG to AGND: without them the output's negative half is cut off.`);
        }
        if (k === "TDA1543" && S.sim.result) ["AOL", "AOR"].forEach(q => { const v = dv(q, "GND"), vdd = dv("VDD", "GND"); if (v !== null && vdd !== null && wired(q) && (v < 1.8 || v > vdd - 1.2)) issues.push(`${tag}: ${q} sits at ${v.toFixed(2)} V, outside its 1.8 … ${(vdd - 1.2).toFixed(1)} V range: the current output is not linear there. Choose the I/V resistor so the output stays inside.`); });
        if (k === "PCM1808" && S.sim.result) {
          const vcc = dv("VCC", "AGND"); if (vcc !== null && (vcc < 4.5 || vcc > 5.5)) issues.push(`${tag}: VCC is ${vcc.toFixed(2)} V, outside its 4.5–5.5 V.`);
        }
        if (k === "ES9038Q2M") {
          if (!wired("XI")) issues.push(`${tag}: XI has no system clock: wire a 3.3 V oscillator (or a crystal with XOUT); it plays nothing without one.`);
          if (!wired("DVDD")) issues.push(`${tag}: DVDD is its 1.2 V core regulator's output: put 4.7 µF (at least 1 µF) from it to DGND.`);
          if (!wired("RT1")) issues.push(`${tag}: RT1 is reserved and must go to DGND.`);
          if (!wired("RESETB")) issues.push(`${tag}: RESETB is open: pull it high (after the supplies) or drive it from a pin, else it stays in reset.`);
          if (S.sim.result) { const r = dv("RESETB", "DGND"), d = dv("DVCC", "DGND"); if (r !== null && d !== null && r < 0.5 * d) issues.push(`${tag}: RESETB is low, so it stays in reset with its outputs at ground.`); }
        }
        if (k === "AK4493") {
          const st = role.straps || {}, open = ["PDN", "MCLK", "SMUTE", "SD", "SLOW", "SSLOW", "DEM0", "INV", "ACKS", "DIF2"].filter(q => !wired(q));
          if (open.length) issues.push(`${tag}: ${open.join(", ")} ${open.length > 1 ? "are" : "is"} open; its inputs without pull resistors must not float: tie ${open.length > 1 ? "each" : "it"} high or low.`);
          if (st.PSN === "lo") issues.push(`${tag}: PSN is low (register control), so it waits for a controller to write its registers (not simulated here): pull PSN high for pin control.`);
          if (!wired("DVDD")) issues.push(`${tag}: DVDD needs 1 µF to DVSS (its regulator's output with LDOE high, the 1.8 V input with LDOE low).`);
          ["L", "R"].forEach(ch => { if (!wired("VREFH" + ch) || !wired("VREFL" + ch)) issues.push(`${tag}: VREFH${ch} and VREFL${ch} set the ${ch === "L" ? "left" : "right"} output's level: VREFH${ch} to VDD${ch} (through a filter), VREFL${ch} to VSS${ch}.`); if (!wired("VCM" + ch)) issues.push(`${tag}: VCM${ch} needs 10 µF to VREFL${ch}.`); });
          if (S.sim.result) { const r = dv("PDN", "DVSS"), t = dv("TVDD", "DVSS"); if (r !== null && t !== null && r < 0.5 * t) issues.push(`${tag}: PDN is low, so it stays powered down: take it high after the supplies are up.`); }
        }
        if (k === "ADAU1701") {
          if (role.prog === "none") issues.push(`${tag} has no program loaded (the Program field), so its converters stay muted after reset.`);
          if (!wired("MCLKI")) issues.push(`${tag}: MCLKI has no clock: a 12.288 MHz crystal across MCLKI–OSCO (100 Ω in series) or an oscillator, PLL_MODE1/0 = 01.`);
          [["CM", "47 µF"], ["FILTA", "10 µF"], ["FILTD", "10 µF"]].forEach(([q, cap]) => { if (!wired(q)) issues.push(`${tag}: ${q} needs ${cap} to ground.`); });
          if ((wired("ADC0") || wired("ADC1")) && !wired("ADC_RES")) issues.push(`${tag}: ADC_RES is open: 18 kΩ from it to ground sets the ADCs' full scale; without it they read nothing.`);
          if (!wired("PLL_LF")) issues.push(`${tag}: PLL_LF needs its loop filter (475 Ω + 56 nF, and 3.3 nF, to PVDD).`);
          if (!wired("SELFBOOT")) issues.push(`${tag}: SELFBOOT is open: tie it high to boot from an I²C EEPROM, low for a controller.`);
          if (!wired("DVDD")) issues.push(`${tag}: DVDD (1.8 V) is not fed: a PNP from 3.3 V with its base on VDRIVE, or a 1.8 V supply.`);
          if (S.sim.result) { const r = dv("RESET", "DGND"), d = dv("DVDD", "DGND"); if (r !== null && r < 1.5) issues.push(`${tag}: RESET is low, so it stays in reset.`); if (d !== null && (d < 1.62 || d > 1.98)) issues.push(`${tag}: DVDD is ${d.toFixed(2)} V, outside its 1.62–1.98 V.`); }
        }
        if (k === "CS8416") {
          const st = role.straps || {};
          if (st.SDOUT !== "lo") issues.push(`${tag}: SDOUT needs 47 kΩ to DGND to select hardware mode, the mode simulated here.`);
          ["RCBL", "AUDIO", "C"].forEach(q => { if (st[q] === null) issues.push(`${tag}: ${q} has no 47 kΩ strap to VL or DGND: it sets ${q === "RCBL" ? "master or slave" : "the serial format"} at reset.`); });
          if (!wired("FILT")) issues.push(`${tag}: FILT needs its PLL filter (3 kΩ + 0.1 µF to AGND, 0.01 µF across).`);
          if (S.sim.result) { const r = dv("RST", "DGND"), vl = dv("VL", "DGND"); if (r !== null && vl !== null && r < 0.5 * vl) issues.push(`${tag}: RST is low, so it stays in reset: pull it high (with a delay after power-up).`); }
        }
      });
    }
    // protection ICs: an eFuse over 18 V or so hot at the operating point that it shuts down (the operating point is
    // taken cold: its steady temperature worked out here), a uPC1237 with its pin 8 fed straight from a rail or its
    // relay driver over 80 mA
    S.comps.forEach(c => {
      if (c.type !== "protic" || !S.sim.result) return;
      const m = CadLib.PROT_ICS[c.params.model]; if (!m) return;
      const dv = (pa, pb) => { const a = netDC(pinNetOf(c, pa)), b = netDC(pinNetOf(c, pb)); return a === null || b === null ? null : a - b; };
      if (m.kind === "efuse") {
        const vi = dv("IN", "GND"), drop = dv("IN", "OUT"), io = pinCurrent(c, "OUT");
        if (vi !== null && vi > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${vi.toFixed(1)} V at IN, more than its ${m.vmax} V (20 V absolute): take a part for a higher voltage.`);
        if (drop !== null && io !== null) { const tj = 25 + Math.max(0, -io * drop) * (m.rth[0] + m.rth[1]); if (tj > m.tsd) issues.push(`${c.label} (${c.params.model}) dissipates ${fmtEng(Math.max(0, -io * drop), "W", 2)} (${fmtEng(-io, "A", 2)} with ${drop.toFixed(2)} V across it): its die would reach about ${Math.round(tj)} °C, so it shuts down ${m.auto ? "and retries every 93 ms" : "and stays off"}. Check the load and the current limit (RILM); a Transient run shows it.`); }
      } else {
        const v8 = dv("VCC", "GND"), i6 = pinCurrent(c, "RLY");
        if (v8 !== null && v8 > m.vmax) issues.push(`${c.label} (${c.params.model}) has ${v8.toFixed(1)} V on pin 8, more than its ${m.vmax} V: feed it through a resistor from the rail (15 kΩ from 45 V).`);
        if (i6 !== null && i6 > m.imax) issues.push(`${c.label} (${c.params.model}) sinks ${fmtEng(i6, "A", 2)} at pin 6, more than its 80 mA: use a relay with a higher coil resistance or a series resistor.`);
      }
    });
    // LEDs: the average current, with the signal on too, within the maximum
    S.comps.forEach(c => {
      if (c.type !== "led" || !S.sim.result) return;
      const l = CadLib.LEDS[c.params.color], i = worstPinCurrent(c, "A");
      if (l && i !== null && i > l.i) issues.push(`${c.label} (LED, ${c.params.color}) carries ${fmtEng(i, "A", 2)} on average, more than its ${l.i * 1000} mA maximum: raise its series resistor.`);
    });
    // microcontroller boards: the pins against their ratings (cad-bom.js partStress), a sketch that cannot run
    S.comps.forEach(c => {
      if (c.type !== "mcu") return;
      const B = McuBoards.get(c.params.board), st = S.sim.stress && S.sim.stress.get(c.id);
      if (st && st.warn && st.note) st.note.split("; ").forEach(n => issues.push(`${c.label} (${B.name}): ${n}.`));
      // (a board in exact AVR mode runs its built program: the compiler, not the interpreter, judges its sketch)
      // (until that program is built, the interpreter stands in for it)
      const exact = typeof McuAvr !== "undefined" && McuAvr.can(B.id) && McuAvr.wants(c.params) && !McuAvr.hold.has(c.id);
      if (exact && c.params.hex) return;
      const r = McuSketch.compile(String(c.params.code || ""), B);
      if (!r.ok && exact) issues.push(`${c.label} (${B.name}): its program is not built yet, and the interpreter cannot run the sketch in its place (${r.errors[0].msg}): Run sketch in the Code tab builds it (Analyze ▾ → Code).`);
      else if (!r.ok) issues.push(`${c.label} (${B.name}): its sketch has an error${r.errors[0].line ? ` on line ${r.errors[0].line}` : ""}, so it does not run: ${r.errors[0].msg} (Analyze ▾ → Code).`);
    });
    // servos: the supply in the last Transient run (it sags while the motor turns), and what the servo noticed on its signal
    S.comps.forEach(c => {
      if (c.type !== "servo" || !S.partsTran || S.partsTran.topo !== topo()) return;
      const m = CadLib.servoModel(c), q = S.partsTran.parts[c.id], v = S.partsTran.supply[c.id], name = `${c.label} (${c.params.model})`;
      if (v && v.hi > m.vmax + 0.05) issues.push(`${name}: ${fmtEng(v.hi, "V", 3)} on its supply, over its ${m.vmax} V.`);
      else if (v && (v.lo < m.vmin - 0.02 || v.hi - v.lo > 0.5) && v.hi > 1) issues.push(`${name}: its supply falls from ${fmtEng(v.hi, "V", 3)} to ${fmtEng(v.lo, "V", 3)} while it turns (it takes ${fmtEng(m.run, "A")}, ${fmtEng(m.stall, "A")} stalled)${v.lo < m.vmin - 0.02 ? `, under its ${m.vmin} V` : ""}: give it its own supply with the grounds joined, or 470 µF or more across it.`);
      if (q) q.notes.forEach(n => issues.push(`${name}: ${n}.`));
      if (q && q.period && q.period < 0.004) issues.push(`${name}: pulses every ${fmtEng(q.period, "s", 3)} are not a servo signal (it wants one every 20 ms): use the Servo library, not analogWrite().`);
    });
    // stepper motors and their driver modules (sim-chips.js): lost steps, wrong coil order, a driver asleep
    S.comps.forEach(c => {
      if (c.type !== "stepper" && c.type !== "stepdrv") return;
      const d = chipState(c); if (!d) return;
      const name = `${c.label} (${c.type === "stepper" ? c.params.model : CadLib.stepdrvModel(c).name})`, f = d.final;
      if (c.type === "stepdrv" && !d.power) { issues.push(`${name} is not powered: ${CadLib.stepdrvModel(c).name === "DRV8825" ? "its logic runs from VMOT and wants 8.2 V or more" : "wire VDD to the board's 5 V or 3.3 V pin"}.`); return; }
      if (c.type === "stepdrv" && f && f.why && !d.warnings.some(w => w.startsWith(f.why))) issues.push(`${name}: ${f.why}.`);
      if (c.type === "stepdrv" && f && f.active && (f.open[0] || f.open[1])) issues.push(`${name}: no coil between its ${f.open[0] ? "first" : "second"} pair of outputs: each of the motor's coils goes to one pair.`);
      d.warnings.forEach(w => issues.push(`${name}: ${w}.`));
    });
    // DC motors, the motorised pot and the L298N bridge module (sim-chips.js)
    S.comps.forEach(c => {
      const own = ["dcmotor", "fan", "encmotor", "bldc", "acmotor", "solenoid", "linact", "pump", "bms", "esc"];
      if (!own.includes(c.type) && c.type !== "motorpot" && c.type !== "l298n" && c.type !== "mdrv" && c.type !== "bldcdrv") return;
      const d = chipState(c); if (!d) return;
      const name = `${c.label} (${own.includes(c.type) ? c.params.model || CadLib.LIB[c.type].defaults.model : c.type === "motorpot" ? "motorised pot" : c.type === "mdrv" ? c.params.model || "DRV8833" : c.type === "bldcdrv" ? c.params.model || "DRV10983" : "L298N"})`, f = d.final;
      if ((c.type === "l298n" || c.type === "mdrv") && f && f.why) issues.push(`${name}: ${f.why}.`);
      d.warnings.forEach(w => issues.push(`${name}: ${w}.`));
    });
    // bus chips (sim-chips.js): what they noticed on their pins in the last run
    S.comps.forEach(c => {
      if (c.type !== "chip") return;
      const d = chipState(c); if (!d) return;
      const name = `${c.label} (${d.chip})`, m = window.TubeChips && window.TubeChips.MODELS[d.chip];
      if (!d.power && m) issues.push(`${name} is not powered: its supply is under ${m.vmin} V.`);
      d.warnings.forEach(w => issues.push(`${name}: ${w}.`));
    });
    // displays (sim-lcd.js): what they noticed on their pins in the last run (Transient, or the operating point)
    S.comps.forEach(c => {
      if (c.type !== "lcd") return;
      const tr = S.lcdTran && S.lcdTran.topo === topo() ? S.lcdTran.disp : null, r = S.sim.result, d = (tr && tr[c.id]) || (r && r.disp && r.disp[c.id]);
      if (!d) return;
      const m = CadLib.lcdModel(c), name = `${c.label} (${m.kind === "char" ? "LCD " + m.title : m.title})`;
      if (!d.final.power) issues.push(`${name} is not powered: its supply is under ${m.vmin} V.`);
      d.warnings.forEach(w => issues.push(`${name}: ${w}.`));
      if (d.final.power && !m.oled && d.final.vlcd !== undefined && TubeLcd.contrast) {
        // the liquid crystal's drive (VDD − V0, or more with the KS0108's negative VEE): the dots show only in a window of it
        const k = TubeLcd.contrast(m, d.final.vlcd), fix = low => (m.ctl === "pcd8544" ? `set ${low ? "a higher" : "a lower"} contrast in the sketch (setContrast)` : m.ctl === "st7920" ? `${low ? "raise" : "lower"} V0` : `bring V0 nearer ${low ? (m.vee ? "VEE" : "ground") : m.vee ? "ground" : "VDD"}`);
        if (k.on < 0.35) issues.push(`${name}: the contrast is too low to read (${d.final.vlcd.toFixed(1)} V across the liquid crystal, it wants about ${m.vlcd[1]}–${m.vlcd[2]} V): ${fix(true)}.`);
        else if (k.off > 0.5) issues.push(`${name}: the contrast is too high (${d.final.vlcd.toFixed(1)} V across the liquid crystal): the unlit dots show dark too; ${fix(false)}.`);
        }
      });
    // mains switches within their contacts' rating; a standby switch on high DC (toggles are rated
    // for AC); a thermal delay relay's heater near its voltage
    S.comps.forEach(c => {
      if (!S.sim.result) return;
      if (c.type === "mainssw" && c.params.pos === "on") {
        const a = c.params.kind === "toggle" ? 6 : 10, v = vRmsAcross(c, "L1", "L2"), i = v === null ? null : v / 0.01;
        if (i !== null && i > a) issues.push(`${c.label} (mains switch, ${a} A) carries ${fmtEng(i, "A", 2)} rms, more than its contacts' rating.`);
      }
      if (c.type === "spst" && c.params.kind === "standby") {
        const hi = Math.max(...["1", "2"].map(p => Math.abs(netDC(pinNetOf(c, p)) || 0)));
        if (hi > 250) issues.push(`${c.label} (standby switch) sits on ${fmtEng(hi, "V", 3)} DC: most toggles are rated 250 V AC and far less on DC, and opening a loaded HT line draws an arc. Put it in the transformer's centre tap, or use a switch rated for that DC.`);
      }
      if (c.type === "reverb") {
        const m = CadLib.reverbModel(c.params), f = signalFreq() || 1000, v = vRmsAcross(c, "IN", "IN-"), i = v === null ? null : v / Math.hypot(m.ri, 2 * Math.PI * f * m.li), idc = pinCurrent(c, "IN");
        if (i !== null && i > 1.25 * m.idrive) issues.push(`${c.label} (reverb tank ${m.code}) is driven with ${fmtEng(i, "A", 2)} rms, more than its rated ${fmtEng(m.idrive, "A", 2)}: the input coil's core saturates and the reverb distorts. Drive it less (a larger series resistor) or pick an input coil of higher impedance.`);
        if (idc !== null && Math.abs(idc) > 0.1 * m.idrive) issues.push(`${c.label} (reverb tank ${m.code}) has ${fmtEng(Math.abs(idc), "A", 2)} DC in its input coil: it pre-saturates the core. Couple the drive through a capacitor or a transformer.`);
      }
      if (c.type === "loadbox") {
        const v = vRmsAcross(c, "+", "-"), pw = +c.params.pw || 100, sp = speakerPower(c), p = sp ? sp.p : v === null ? null : v * v / (+c.params.z || 8);
        if (p !== null && p > pw) issues.push(`${c.label} (load box, ${pw} W) takes ${fmtEng(p, "W", 3)}: more than its rating, it overheats. Use one rated for the amp's full power with margin.`);
      }
      if (c.type === "delayrelay") {
        const m = CadLib.DELAY_RELAYS[c.params.model], v = vRmsAcross(c, "H1", "H2");
        if (m && v !== null && v > 1.1 * m.vh) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(v, "V", 3)} on its ${m.vh} V heater: it overheats and its delay is far shorter. Use a dropping resistor or a heater for that voltage.`);
        else if (m && v !== null && v > 0.1 * m.vh && v < 0.75 * m.vh) issues.push(`${c.label} (${c.params.model}) has only ${fmtEng(v, "V", 3)} on its ${m.vh} V heater: its delay is much longer, or it never closes.`);
      }
    });
    // ACS712 current sensors: the supply they want, and the current's peak against their range
    S.comps.forEach(c => {
      if (c.type !== "acs712" || !S.sim.result) return;
      const m = CadLib.acsModel(c), va = netDC(pinNetOf(c, "VCC")), vg = netDC(pinNetOf(c, "GND")), wa = waveOf(c, "IP+"), wb = waveOf(c, "IP-"), name = `${c.label} (ACS712-${c.params.model})`;
      let pk = null;
      if (wa && wb) { pk = 0; for (let i = 0; i < wa.length; i++) pk = Math.max(pk, Math.abs(wa[i] - wb[i])); } else { const a = netDC(pinNetOf(c, "IP+")), b = netDC(pinNetOf(c, "IP-")); if (a !== null && b !== null) pk = Math.abs(a - b); }
      if (va !== null && vg !== null && va - vg > 0.5 && (va - vg < 4.4 || va - vg > 5.6)) issues.push(`${name}: ${fmtEng(va - vg, "V", 3)} on its supply; it wants 4.5 to 5.5 V${va - vg < 4.4 ? " (on a 3.3 V board feed it from the 5 V pin and divide its output down)" : ""}.`);
      if (pk !== null && pk / 1.2e-3 > m.range * 1.02) issues.push(`${name} carries ${fmtEng(pk / 1.2e-3, "A", 3)}${wa && wb ? " at its peak" : ""}, over its ±${m.range} A range: its output stops at its limit and the reading is too low.`);
    });
    // fuses at 75 % of their rating or less (the makers' derating), inrush limiters within their current
    S.comps.forEach(c => {
      if ((c.type !== "fuse" && c.type !== "ntc") || !S.sim.result) return;
      const sp = seriesPart(c); if (!sp) return;
      if (c.type === "fuse") {
        const a = +c.params.a;
        if (c.params.speed === "TF") { if (sp.i > a) issues.push(`${c.label} (thermal fuse, ${fmtEng(a, "A")}) carries ${fmtEng(sp.i, "A", 2)} rms, more than its rating: its contact overheats and it opens.`); return; }
        if (sp.i > a) issues.push(`${c.label} (${c.params.speed}${fmtEng(a, "A")}) carries ${fmtEng(sp.i, "A", 2)} rms, more than its rating: it blows.`);
        else if (sp.i > 0.75 * a) issues.push(`${c.label} (${c.params.speed}${fmtEng(a, "A")}) runs at ${Math.round(sp.i / a * 100)} % of its rating: keep a fuse at 75 % or less, or it ages and blows.`);
      } else {
        const m = CadLib.NTCS[c.params.model];
        if (m && sp.i > m.imax) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(sp.i, "A", 2)} rms, more than its ${m.imax} A rating.`);
      }
    });
    // a relay coil switched by a transistor needs something across it (a diode, a zener, a varistor
    // or an RC snubber): when the transistor turns off, the coil's inductance kicks back hundreds of
    // volts at it. Wiring alone tells, no simulation needed.
    const SNUB = new Set(["diode", "zener", "led", "mov", "resistor", "capacitor", "electrolytic"]);
    S.comps.forEach(c => {
      if (c.type !== "relay") return;
      const a = T.pinNet.get(c.id + ":A1"), b = T.pinNet.get(c.id + ":A2");
      if (a === undefined || b === undefined || a === b) return;
      const across = S.comps.some(k => k !== c && SNUB.has(k.type) && compPins(k).some(p => T.pinNet.get(k.id + ":" + p.id) === a) && compPins(k).some(p => T.pinNet.get(k.id + ":" + p.id) === b));
      if (across) return;
      const sw = S.comps.find(k => { const ids = compPins(k).map(p => p.id), out = ids.includes("B") && ids.includes("E") ? "C" : ids.includes("G") && ids.includes("S") ? "D" : null; return out && ids.includes(out) && [a, b].includes(T.pinNet.get(k.id + ":" + out)); });
      if (sw) issues.push(`${c.label} (${c.params.model}) is switched by ${sw.label} with nothing across its coil: when ${sw.label} turns off, the coil kicks back hundreds of volts at it. Put a diode across the coil (cathode to A1, the + end), such as a 1N4148 or 1N4007.`);
    });
    // relays: the coil's voltage near its rating (it may not pull in below 75 %, and it overheats well
    // above), and a DC coil on AC (it chatters); vactrols: the LED's current within its 40 mA
    S.comps.forEach(c => {
      if (!S.sim.result) return;
      if (c.type === "relay") {
        const v = +c.params.v || 12, vc = Math.abs(netDC(T.pinNet.get(c.id + ":A1")) - netDC(T.pinNet.get(c.id + ":A2"))), m = CadLib.RELAYS[c.params.model];
        if (!m || !isFinite(vc)) return;
        const q = ((S.sim.result.dc.devices[c.id] || {}).main || {}).q, switching = q > 0.01 && q < 0.99;
        if (vc > 1.3 * v) issues.push(`${c.label} (${c.params.model}, ${v} V coil) has ${fmtEng(vc, "V", 2)} across its coil: more than 130 % of its rating, it overheats. Use a ${vc > 18 ? 24 : 12} V coil or a dropping resistor.`);
        // (a coil switched on and off within the cycle averages less: it does pull in)
        else if (!switching && vc > 0.2 * v && vc < m.op * v) issues.push(`${c.label} (${c.params.model}, ${v} V coil) has only ${fmtEng(vc, "V", 2)} across its coil: below its must-operate ${fmtEng(m.op * v, "V")}, it may not pull in.`);
        // AC on a DC coil (both polarities across it): its current passes zero twice a cycle, so the
        // armature buzzes; at mains frequency it holds through the zeros (its release time), slower it chatters
        const wa = netWave(T.pinNet.get(c.id + ":A1")), wb = netWave(T.pinNet.get(c.id + ":A2"));
        if (wa || wb) {
          let lo = Infinity, hi = -Infinity;
          for (let k = 0, n = (wa || wb).length; k < n; k++) { const d = (wa ? wa[k] : 0) - (wb ? wb[k] : 0); if (d < lo) lo = d; if (d > hi) hi = d; }
          if (lo < -0.2 * v && hi > 0.2 * v) issues.push(switching ? `${c.label} (${c.params.model}) has AC across its DC coil and chatters: pulled in only ${Math.round(q * 100)} % of the time, its current falling below must-release near each zero crossing. Feed the coil from rectified, smoothed DC.`
            : `${c.label} (${c.params.model}) has AC across its DC coil: ${q > 0.5 ? "it holds through the zero crossings, but its armature buzzes at twice the frequency" : "it does not pull in"}. Feed the coil from rectified, smoothed DC.`);
        }
      } else if (c.type === "vactrol") {
        const i = worstPinCurrent(c, "A");
        if (i !== null && i > 0.04) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(i, "A", 2)} in its LED, more than the 40 mA it is rated for: raise its series resistor.`);
      }
    });
    // gas regulators: lit, and within their current range; interstage transformers: the primary's DC within the gap's rating
    S.comps.forEach(c => {
      if (c.type !== "gasreg" || !S.sim.result) return;
      const d = (S.sim.result.dc.devices[c.id] || {}).main, m = CadLib.GASREGS[c.params.model];
      if (!d || !m) return;
      if (!d.q) issues.push(`${c.label} (${c.params.model}) does not strike: it needs ${m.vs} V across it to light, and then ${m.imin * 1000}–${m.imax * 1000} mA through it.`);
      else if (d.i > m.imax) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(d.i, "A", 2)}, more than its ${m.imax * 1000} mA maximum: raise its series resistor.`);
      else if (d.i < m.imin) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(d.i, "A", 2)}, less than the ${m.imin * 1000} mA it needs to regulate: lower its series resistor or lighten the load.`);
    });
    // mercury-vapour rectifiers: the DC (cathode) current, each anode's peak and its peak inverse voltage;
    // panel meters: pinned past full scale; lamps: over their rated voltage; nixies: over twice their current
    S.comps.forEach(c => {
      if (!S.sim.result) return;
      if (c.type === "hgrect") {
        const m = CadLib.HGRECTS[c.params.model]; if (!m) return;
        const ik = pinCurrent(c, "K"), wk = netWave(pinNetOf(c, "K")) || null;
        if (ik !== null && Math.abs(ik) > m.idc) issues.push(`${c.label} (${c.params.model}) delivers ${fmtEng(Math.abs(ik), "A", 2)} DC, more than its ${fmtEng(m.idc, "A")} rating.`);
        ["A1", "A2"].filter(a => compPins(c).some(q => q.id === a)).forEach(a => {
          const wa = netWave(pinNetOf(c, a)); if (!wa) return;
          let piv = 0; for (let k = 0; k < wa.length; k++) piv = Math.max(piv, (wk ? wk[k] : 0) - wa[k]);
          if (piv > m.piv) issues.push(`${c.label} (${c.params.model}) sees ${fmtEng(piv, "V", 3)} peak inverse on ${a === "A1" && !m.full ? "its anode" : "anode " + a.slice(1)}, more than its ${m.piv} V: it arcs back.`);
        });
      }
      if (c.type === "meter") {
        const x = meterReading(c);
        if (x !== null && x > 1.05) issues.push(`${c.label} reads past full scale (${Math.round(x * 100)} %): its needle pins. ${c.params.kind === "vu" ? "Pad the line down or set 0 VU to +4 dBu." : "Choose a larger full scale or add a shunt or multiplier."}`);
        else if (x !== null && x < -0.03) issues.push(`${c.label} reads backwards: swap its + and − leads.`);
      }
      if (c.type === "lamp") {
        const m = CadLib.LAMPS[c.params.model], e = S.sim.result.ntc && S.sim.result.ntc[c.id];
        if (m && e && e.i * e.r > 1.1 * m.v) issues.push(`${c.label} (${c.params.model}) runs at ${fmtEng(e.i * e.r, "V", 3)}, over its ${m.v} V rating: it burns out early (life falls about as V^−12).`);
      }
      if (c.type === "nixie") {
        const m = CadLib.NIXIES[c.params.model]; if (!m) return;
        const ia = worstPinCurrent(c, "A");
        if (ia !== null && ia > 2 * m.i) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(ia, "A", 2)}, over twice the ${fmtEng(m.i, "A")} a digit wants: raise its anode resistor.`);
      }
    });
    // neon lamps: no more than twice the design current; magic eyes: the target within its rating
    S.comps.forEach(c => {
      if (!S.sim.result) return;
      if (c.type === "neon") {
        const r = S.sim.result, sd = id => (r.sig && (r.sig.devices[id] || {}).main) || null, a = sd(c.id), b = sd(c.id + "#rev");
        const m = CadLib.NEONS[c.params.model], i = a && b ? Math.max(Math.abs(pinCurrent(c, "A") || 0), Math.abs(a.i || 0) + Math.abs(b.i || 0)) : pinCurrent(c, "A");
        if (m && i !== null && Math.abs(i) > 2 * m.i) issues.push(`${c.label} (${c.params.model}) carries ${fmtEng(Math.abs(i), "A", 2)}, more than twice its ${fmtEng(m.i, "A")} design current: it darkens and fails early. Raise its series resistor.`);
      }
      if (c.type === "eye") {
        const m = CadLib.EYES[c.params.model], vt = netDC(pinNetOf(c, "T")), vk = netDC(pinNetOf(c, "K"));
        if (m && vt !== null && vk !== null && vt - vk > 1.1 * m.vt) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(vt - vk, "V", 3)} on its target, above its ${m.vt} V rating.`);
      }
    });
    S.comps.forEach(c => {
      if (c.type !== "itx" || !S.sim.result) return;
      const i = pinCurrent(c, "P1"), lim = +c.params.idc || 0;
      if (i === null) return;
      if (lim > 0 && Math.abs(i) > lim) issues.push(`${c.label} has ${fmtEng(Math.abs(i), "A", 2)} DC in its primary, more than the ${fmtEng(lim, "A")} it is gapped for: the core saturates.`);
      else if (lim === 0 && Math.abs(i) > 0.5e-3) issues.push(`${c.label} is ungapped but has ${fmtEng(Math.abs(i), "A", 2)} DC in its primary: feed it through a capacitor (parafeed) or use a gapped one.`);
    });
    // chokes: the DC current within the rating, the winding's DC to ground within its insulation;
    // heater transformers: the primary on its rated voltage, the secondary within its current
    S.comps.forEach(c => {
      if (!S.sim.result) return;
      if (c.type === "inductor") {
        const va = netDC(pinNetOf(c, "1")), vb = netDC(pinNetOf(c, "2")), im = +c.params.imax || 0, vm = +c.params.vmax || 0;
        if (va === null || vb === null) return;
        const i = Math.abs(va - vb) / Math.max(+c.params.dcr || 0, 1e-3);
        if (im > 0 && i > im) issues.push(`${c.label} carries ${fmtEng(i, "A", 2)} DC, more than the ${fmtEng(im, "A")} it is rated for: its inductance falls to ${fmtEng(CadLib.chokeAt(+c.params.l, im, i), "H", 2)} and it runs hot.`);
        if (vm > 0 && Math.max(Math.abs(va), Math.abs(vb)) > vm) issues.push(`${c.label} sits at ${fmtEng(Math.max(Math.abs(va), Math.abs(vb)), "V", 1)} DC, above the ${vm} V its insulation to the core is rated for.`);
      }
      if (c.type === "htx") {
        const h = CadLib.heaterTx(c.params.model, c.params.tap, c.params.wiring), vp = vRmsAcross(c, "P1", "P2"), is = CadLib.heaterTxCurrent(h, waveOf(c, "P1"), waveOf(c, "P2"), waveOf(c, "S1"), waveOf(c, "S2"));
        if (vp !== null && vp > 1.1 * h.vp) issues.push(`${c.label} (Hammond ${h.id}) has ${fmtEng(vp, "V", 3)} on its ${h.vp} V primary: it saturates and burns.${h.dual ? " Wire its primaries in series (234 V)." : " On 230 V mains use the 266 series."}`);
        if (is !== null && is > h.ia * 1.02) issues.push(`${c.label} (Hammond ${h.id}) delivers about ${fmtEng(is, "A", 2)} rms, more than its ${h.ia} A rating.`);
      }
      if (c.type === "sovtx") {
        const m = CadLib.sovTx(c.params.model), vp = vRmsAcross(c, "P1", "P2"), p1 = waveOf(c, "P1"), p2 = waveOf(c, "P2"), short = m.name.replace(/-127\/220-50$/, "");
        if (vp !== null && vp > 1.1 * m.vp) issues.push(`${c.label} (${short}) has ${fmtEng(vp, "V", 3)} on its primary, wired for 220 V: it saturates and burns.`);
        m.windings.forEach(w => {
          const a = w.pins[0], b = w.pins[w.pins.length - 1], i = CadLib.sovTxCurrent(m, w, p1, p2, waveOf(c, a), waveOf(c, b));
          if (i !== null && i > w.i * 1.02) issues.push(`${c.label} (${short}) winding ${a}-${b} delivers about ${fmtEng(i, "A", 2)} rms, more than its ${w.i} A rating.`);
        });
      }
    });
    // varistors: the voltage across them within their continuous rating
    S.comps.forEach(c => {
      if (c.type !== "mov" || !S.sim.result) return;
      const m = CadLib.MOVS[c.params.model], v = vRmsAcross(c, "1", "2"), dc = Math.abs((netDC(pinNetOf(c, "1")) || 0) - (netDC(pinNetOf(c, "2")) || 0));
      if (m && v !== null && (v > m.vrms || dc > m.vdc)) issues.push(`${c.label} (${c.params.model}) has ${fmtEng(v, "V", 1)} rms across it, more than its ${m.vrms} V continuous rating: it conducts and burns.`);
    });
    // capacitors against the rating set on them (from 80 %); an electrolytic the wrong way round
    S.comps.forEach(c => {
      if ((c.type !== "capacitor" && c.type !== "electrolytic") || !S.sim.result) return;
      const [a, b] = c.type === "capacitor" ? ["1", "2"] : ["+", "-"], wa = waveOf(c, a), wb = waveOf(c, b), va = netDC(pinNetOf(c, a)), vb = netDC(pinNetOf(c, b));
      let pk = null;
      if (wa && wb) { pk = 0; for (let k = 0; k < wa.length; k++) pk = Math.max(pk, Math.abs(wa[k] - wb[k])); } else if (va !== null && vb !== null) pk = Math.abs(va - vb);
      const vr = +c.params.v;
      const vac = c.type === "capacitor" ? +c.params.vac : 0, vrms = vac > 0 ? vRmsAcross(c, "1", "2") : null;
      if (vrms !== null && vrms > vac) issues.push(`${c.label} has ${fmtEng(vrms, "V", 1)} rms across it, more than its ${vac} V AC rating.`);
      if (vr && pk !== null && pk > vr) issues.push(`${c.label} has ${fmtEng(pk, "V", 1)} peak across it, more than its ${vr} V rating.`);
      else if (vr && pk !== null && pk > 0.8 * vr) issues.push(`${c.label} runs at ${Math.round(pk / vr * 100)} % of its ${vr} V rating: keep a capacitor at 80 % or less.`);
      if (c.type === "electrolytic" && va !== null && vb !== null && va - vb < -1) issues.push(`${c.label} is reversed: its − is ${fmtEng(vb - va, "V", 1)} above its +.`);
      const ir = c.type === "electrolytic" ? +c.params.irip : 0, ri = ir > 0 && S.sim.result.tran ? CadLib.capRipple(wa, wb, +c.params.c, S.sim.result.tran.dt) : null;
      if (ri !== null && ri > ir) issues.push(`${c.label} carries ${fmtEng(ri, "A", 2)} rms ripple current, more than its ${fmtEng(ir, "A", 2)} rating: it heats and dries out. Use a bigger or a second capacitor, or a choke before it.`);
    });
    // can capacitors: each section's voltage, polarity and ripple current
    S.comps.forEach(c => {
      if (c.type !== "capcan" || !S.sim.result) return;
      const m = CadLib.CANCAPS[c.params.model]; if (!m) return;
      const wb = waveOf(c, "-"), vb = netDC(pinNetOf(c, "-"));
      m.cs.forEach((cv, k) => {
        const pin = "+" + (k + 1), wa = waveOf(c, pin), va = netDC(pinNetOf(c, pin));
        let pk = null;
        if (wa && wb) { pk = 0; for (let j = 0; j < wa.length; j++) pk = Math.max(pk, Math.abs(wa[j] - wb[j])); } else if (va !== null && vb !== null) pk = Math.abs(va - vb);
        if (pk !== null && pk > m.v) issues.push(`${c.label} section ${k + 1} has ${fmtEng(pk, "V", 1)} peak across it, more than its ${m.v} V rating.`);
        if (va !== null && vb !== null && va - vb < -1) issues.push(`${c.label} section ${k + 1} is reversed: the can is ${fmtEng(vb - va, "V", 1)} above its +.`);
        const ri = S.sim.result.tran ? CadLib.capRipple(wa, wb, cv, S.sim.result.tran.dt) : null;
        if (ri !== null && ri > m.iac[k]) issues.push(`${c.label} section ${k + 1} carries ${fmtEng(ri, "A", 2)} rms ripple current, more than its ${fmtEng(m.iac[k], "A", 2)} rating.`);
      });
    });
    // tubes: the plate's average dissipation over the signal cycle (with a reactive load the
    // path may cross the Pa max curve for part of a cycle, which is normal); the DC value without signal
    S.comps.forEach(c => {
      if (c.type !== "tube") return; const d = tubeData(c); if (!d || !d.dc || d.kind === "rectifier") return;
      const avg = d.metrics ? d.metrics.pAvg : null, dc = d.dc.vak * d.dc.ia;
      if (avg !== null && avg > d.paMax) issues.push(`${c.label} over dissipation: ${avg.toFixed(1)} W on average over the signal cycle > ${d.paMax} W.`);
      else if (avg === null && dc > d.paMax) issues.push(`${c.label} over dissipation (${dc.toFixed(1)} W > ${d.paMax} W).`);
      const th = CadLib.anodeTemp(avg !== null ? avg : dc, d.paMax);
      if (th.glow > 0) issues.push(`${c.label}: its anode runs at about ${Math.round(th.t / 10) * 10} °C and glows red (red-plating): it will fail within hours.`);
    });
    S.comps.forEach(c => { if (c.type === "tube") tubeLimits(c).forEach(o => { if (o.share > 1) issues.push(o.text); }); });
    return issues;
  }

  function row(label, el, wide) {
    const d = document.createElement("label"); d.className = "row" + (wide ? " wide" : "");
    const s = document.createElement("span"); s.textContent = label;
    d.appendChild(s); d.appendChild(el); return d;
  }
  function input(type, value, onCommit) {
    const el = document.createElement("input"); el.type = type; el.value = value;
    el.addEventListener("change", () => onCommit(el.value));
    // Enter takes the value; Escape drops what was typed (the part stays selected)
    el.addEventListener("keydown", e => { if (e.key === "Enter") el.blur(); else if (e.key === "Escape" && !openModal()) { e.stopPropagation(); el.value = value; el.blur(); } });
    return el;
  }
  function flash(el) { el.classList.add("invalid"); setTimeout(() => el.classList.remove("invalid"), 900); }
  // a value that cannot be read: a red flash, then the field shows the value in use again, not what was refused
  function refuse(el, was) {
    const typed = el.value; flash(el);
    setStatus("warn", `“${typed}” is not a value for this field: type a number such as 4.7k, 4k7, 100n or 47u. The old value stays.`, undefined, 4000);
    setTimeout(() => { if (el.value === typed) el.value = was; }, 900);
  }

  // ---------------------------------------------------------------------------
  // File operations, SPICE export
  // ---------------------------------------------------------------------------
  // a sheet with only document parts (frame, notes) holds no circuit yet
  const hasCircuit = () => S.comps.some(c => c.type !== "frame" && c.type !== "note");
  // New circuit: a sheet with an IEC 61082 drawing frame (format and orientation chosen in a dialog)
  // the format dialog serves both New (a fresh circuit) and Add sheet (one more frame)
  function openSheetDialog(mode) {
    const m = document.getElementById("new-modal"); m.dataset.mode = mode;
    m.querySelector(".insp-title").textContent = mode === "add" ? "Add sheet" : "New circuit";
    m.querySelector(".insp-help").textContent = mode === "add"
      ? "A further sheet of this circuit, to the right of the last one, with the same title block. Join wires between sheets with Sheet connectors (Ground & connectors) of the same name."
      : "The sheet starts with an IEC 61082 drawing frame: ISO 5457 border, reference grid and an ISO 7200 title block.";
    document.getElementById("new-title").placeholder = mode === "add" ? "Sheet title (empty: same as sheet 1)" : "e.g. 2 × EL84 single-ended amplifier";
    document.getElementById("btn-new-create").textContent = mode === "add" ? "Add" : "Create";
    // the format and orientation from Settings (New circuits), as the dialog opens
    if (mode !== "add") ["new-size", "new-orient"].forEach((id, k) => { const v = CadSettings.get(k ? "orient" : "size"); document.getElementById(id).querySelectorAll(".btn").forEach(b => b.classList.toggle("active", b.dataset.v === v)); });
    m.hidden = false; document.getElementById("new-title").focus();
  }
  function newCircuit(opts) {
    opts = Object.assign({ size: CadSettings.get("size"), orient: CadSettings.get("orient"), title: "" }, opts);
    if (revisions) revisions.detach();
    const f = makeComp("frame", { size: opts.size, orient: opts.orient, title: opts.title, date: new Date().toISOString().slice(0, 10) }, 0, 0, 0);
    S.comps = [f]; S.wires = []; S.blocks = []; S.sel.comps.clear(); S.sel.wires.clear();
    transient.reset();
    setCurFile(null, "");
    storeBoard(null);
    commit(); fitView(); markClean();
    sendBoardNetlist(true);
  }
  // File ▾ → Close project: the circuit and its board close together (the board's tab goes back to the
  // schematic, a board window of its own closes, its 3D view too), and the start screen comes up
  function closeProject() {
    const has = S.wires.length || S.comps.some(c => c.type !== "frame") || S.board;
    if (has && isDirty() && !confirm("Close the project?\n\nThe circuit or its board has changes that are not saved. Ctrl+Z brings the circuit back, but its board only if you save first.")) return false;
    newCircuit({ title: "" });
    if (channel) { try { channel.postMessage({ type: "BOARD_CLOSE", cad: cadId() }); } catch (e) { /* nothing listens */ } }
    if (ToolWindows.tabs && ToolWindows.tabs.active() === "board.html") ToolWindows.tabs.show("circuit_sandbox.html");
    setStatus("ok", "Project closed: the circuit and its board. Open a file or pick an example to go on");
    openStart();
    return true;
  }
  // Add sheet: a new frame to the right of the last one, with the same title block data
  function addSheet(opts) {
    const list = frames(), last = list[list.length - 1], first = list[0];
    const p = Object.assign({}, first ? first.params : { date: new Date().toISOString().slice(0, 10) }, { size: opts.size, orient: opts.orient, sheet: "" });
    if (opts.title) p.title = opts.title;
    let x = 0, y = 0;
    if (last) { const b = compBBox(last); x = Math.ceil((b.x2 + 100) / 100) * 100; y = first.y; }   // on the grid, so parts drawn on it snap into place
    const f = makeComp("frame", p, x, y, 0); f.x = x; f.y = y;
    S.comps.push(f);
    commit(); updateSheetNav(); fitSheet(f);
    return f;
  }
  function fitBox(x1, y1, x2, y2, most = 3) {
    const W = canvas.clientWidth, H = canvas.clientHeight, m = 40;
    const s = Math.min(most, Math.max(0.05, Math.min((W - 2 * m) / Math.max(x2 - x1, 1), (H - 2 * m) / Math.max(y2 - y1, 1))));
    S.view.scale = s; S.view.ox = W / 2 - (x1 + x2) / 2 * s; S.view.oy = H / 2 - (y1 + y2) / 2 * s;
    updateZoomLabel(); render();
  }
  // Fit (button or F): the sheet you are working on, which is the one holding the selection,
  // else the one clicked last (while it is on screen), else the one filling most of the
  // view. When that sheet already fills the view, or no sheet is on screen, everything.
  function currentSheet() {
    const list = frames(); if (!list.length) return null;
    const box = f => compBBox(f), inside = (b, x, y) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2;
    const W = canvas.clientWidth, H = canvas.clientHeight, v1 = toWorld(0, 0), v2 = toWorld(W, H);
    const visible = b => Math.max(0, Math.min(b.x2, v2.x) - Math.max(b.x1, v1.x)) * Math.max(0, Math.min(b.y2, v2.y) - Math.max(b.y1, v1.y));
    const at = (x, y) => list.find(f => inside(box(f), x, y));
    const sel = S.comps.find(c => S.sel.comps.has(c.id));
    if (sel) { if (sel.type === "frame") return sel; const b = compBBox(sel), f = at((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2); if (f) return f; }
    const w = S.wires.find(w => S.sel.wires.has(w.id));
    if (w) { const f = at((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2); if (f) return f; }
    if (S.lastClick) { const f = at(S.lastClick.x, S.lastClick.y); if (f && visible(box(f)) > 0) return f; }
    let best = null, area = 0;
    list.forEach(f => { const a = visible(box(f)); if (a > area) { area = a; best = f; } });
    return best;
  }
  function fitCurrent() {
    const f = currentSheet();
    if (f) {
      const before = [S.view.scale, S.view.ox, S.view.oy];
      fitSheet(f);
      if (Math.abs(S.view.scale / before[0] - 1) > 0.01 || Math.abs(S.view.ox - before[1]) > 2 || Math.abs(S.view.oy - before[2]) > 2) return;
    }
    const nav = document.getElementById("sheet-nav"); if (nav) nav.value = "";
    fitView();
  }
  // opening a circuit: its first sheet when it has several (the Sheet list and F show all)
  function fitStart() { const list = frames(); if (list.length > 1) fitSheet(list[0]); else fitView(); }
  // the circuit drawn on a sheet (its parts and wires, not the frame, its title block or the notes), with a
  // little room round it; null on an empty sheet
  function drawingBox(f) {
    const fb = f ? compBBox(f) : null, inF = (x, y) => !fb || (x >= fb.x1 && x <= fb.x2 && y >= fb.y1 && y <= fb.y2);
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    S.comps.forEach(c => { if (c.type === "frame" || c.type === "note") return; const b = compBBox(c); if (!inF((b.x1 + b.x2) / 2, (b.y1 + b.y2) / 2)) return; x1 = Math.min(x1, b.x1); y1 = Math.min(y1, b.y1); x2 = Math.max(x2, b.x2); y2 = Math.max(y2, b.y2); });
    S.wires.forEach(w => { if (!inF((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2)) return; x1 = Math.min(x1, w.x1, w.x2); y1 = Math.min(y1, w.y1, w.y2); x2 = Math.max(x2, w.x1, w.x2); y2 = Math.max(y2, w.y1, w.y2); });
    if (!(x1 <= x2)) return null;
    const pad = 30; return { x1: x1 - pad, y1: y1 - pad, x2: x2 + pad, y2: y2 + pad };
  }
  // a circuit just opened (an example, a file, a design): its first sheet's circuit fills the view, so the
  // values on it can be read; Fit (F) shows the whole sheet
  function fitOpened() {
    const b = drawingBox(frames()[0] || null);
    if (!b) { fitStart(); return; }
    fitBox(b.x1, b.y1, b.x2, b.y2, 1.5);
    const nav = document.getElementById("sheet-nav"); if (nav && frames().length > 1) nav.value = frames()[0].id;
  }
  function fitSheet(f) { const b = compBBox(f); fitBox(b.x1, b.y1, b.x2, b.y2); const nav = document.getElementById("sheet-nav"); if (nav) nav.value = f.id; }
  // the Sheet selector in the toolbar: all sheets, or zoom to one
  function updateSheetNav() {
    const nav = document.getElementById("sheet-nav"); if (!nav) return;
    const list = frames(), cur = nav.value;
    nav.hidden = list.length < 2;
    // a hierarchical sheet is listed under its parent's level: "  ↳ Sheet 3 · Channel (L)"
    nav.innerHTML = `<option value="">All sheets</option>` + list.map((f, i) => { const d = f.sheetOf ? hier.depth(f) : 0; return `<option value="${f.id}">${d ? "\u00a0\u00a0".repeat(d) + "↳ " : ""}Sheet ${sheetNo(f, list)}${f.sheetOf && f.sheetOf.t ? " · " + f.sheetOf.t.replace(/[<&]/g, "") : f.params.title ? " · " + f.params.title.replace(/[<&]/g, "") : ""}</option>`; }).join("");
    nav.value = list.some(f => f.id === cur) ? cur : "";
  }
  // The horizontal scroll bar under the drawing: its track spans the whole drawing (and the
  // view), the thumb is the part on screen, and every sheet is marked on it by its number.
  // Drag the thumb to scroll; click a sheet's mark to show that sheet, the bare track to move
  // a screen's width; the arrows (Page Up / Page Down) step from sheet to sheet. It shows
  // while there are several sheets or the drawing runs past the sides of the view.
  const hs = { range: null, key: "" };
  function drawingSpan() {
    let x1 = Infinity, x2 = -Infinity;
    S.comps.forEach(c => { const b = compBBox(c); x1 = Math.min(x1, b.x1); x2 = Math.max(x2, b.x2); });
    S.wires.forEach(w => { x1 = Math.min(x1, w.x1, w.x2); x2 = Math.max(x2, w.x1, w.x2); });
    return x1 <= x2 ? { x1, x2 } : null;
  }
  function hsRange() {
    const W = canvas.clientWidth, v1 = toWorld(0, 0).x, v2 = toWorld(W, 0).x, d = drawingSpan();
    if (!d) return null;
    const pad = 40 / S.view.scale;   // a little room past the drawing's ends
    return { x1: Math.min(d.x1 - pad, v1), x2: Math.max(d.x2 + pad, v2), v1, v2, over: d.x1 < v1 - 1e-6 || d.x2 > v2 + 1e-6 };
  }
  function updateHScroll() {
    const bar = document.getElementById("hscroll"); if (!bar) return;
    const list = frames();
    const r = hs.drag ? { ...hs.drag.range, v1: toWorld(0, 0).x, v2: toWorld(canvas.clientWidth, 0).x } : hsRange();
    const on = !!r && (list.length > 1 || r.over || !!hs.drag);
    bar.hidden = !on;
    if (!on) { hs.range = null; return; }
    hs.range = r;
    const track = document.getElementById("hs-track"), thumb = document.getElementById("hs-thumb"), tw = track.clientWidth, span = r.x2 - r.x1;
    const px = x => (x - r.x1) / span * tw;
    thumb.style.left = px(r.v1) + "px"; thumb.style.width = Math.max(16, px(r.v2) - px(r.v1)) + "px";
    thumb.setAttribute("aria-valuemin", 0); thumb.setAttribute("aria-valuemax", 100);
    thumb.setAttribute("aria-valuenow", Math.round(span > r.v2 - r.v1 ? (r.v1 - r.x1) / (span - (r.v2 - r.v1)) * 100 : 0));
    // the sheet marks, redrawn only when a sheet or the track's scale changed
    const marks = list.map(f => { const b = compBBox(f); return { id: f.id, no: sheetNo(f, list), title: f.params.title || "", l: px(b.x1), w: px(b.x2) - px(b.x1) }; });
    const key = JSON.stringify(marks.map(m => [m.id, m.no, m.title, Math.round(m.l), Math.round(m.w)]));
    if (key !== hs.key) {
      hs.key = key;
      track.querySelectorAll(".hs-mark").forEach(el => el.remove());
      if (list.length > 1) marks.forEach(m => {
        const el = document.createElement("div"); el.className = "hs-mark"; el.dataset.id = m.id;
        el.style.left = m.l + "px"; el.style.width = Math.max(2, m.w) + "px";
        el.textContent = m.w > 14 ? m.no : ""; el.title = `Sheet ${m.no}${m.title ? " · " + m.title : ""}: click to show it`;
        track.insertBefore(el, thumb);
      });
    }
    const cur = list.length > 1 ? viewedSheet() : -1;
    document.getElementById("hs-prev").hidden = document.getElementById("hs-next").hidden = list.length < 2;
    document.getElementById("hs-prev").disabled = cur <= 0;
    document.getElementById("hs-next").disabled = cur >= list.length - 1;
  }
  // the sheet that fills most of the view (its index in frames()), -1 for none
  function viewedSheet() {
    const list = frames(), v1 = toWorld(0, 0), v2 = toWorld(canvas.clientWidth, canvas.clientHeight);
    let best = -1, area = 0;
    list.forEach((f, i) => { const b = compBBox(f), a = Math.max(0, Math.min(b.x2, v2.x) - Math.max(b.x1, v1.x)) * Math.max(0, Math.min(b.y2, v2.y) - Math.max(b.y1, v1.y)); if (a > area) { area = a; best = i; } });
    return best;
  }
  // the previous (-1) or next (+1) sheet; from a view of all sheets, the first or last
  function stepSheet(dir) {
    const list = frames(); if (list.length < 2) return;
    const cur = viewedSheet(), f = list[Math.max(0, Math.min(list.length - 1, cur < 0 ? (dir > 0 ? 0 : list.length - 1) : cur + dir))];
    fitSheet(f);
  }
  // scroll so the left edge of the view is at world x
  function hsScrollTo(worldLeft) { S.view.ox = -worldLeft * S.view.scale; render(); }
  function bindHScroll() {
    const track = document.getElementById("hs-track"), thumb = document.getElementById("hs-thumb");
    thumb.addEventListener("pointerdown", e => {
      if (e.button !== 0 || !hs.range) return;
      e.preventDefault(); e.stopPropagation(); thumb.setPointerCapture(e.pointerId); thumb.classList.add("drag");
      hs.drag = { x0: e.clientX, v1: hs.range.v1, range: { x1: hs.range.x1, x2: hs.range.x2 } };
      const nav = document.getElementById("sheet-nav"); if (nav) nav.value = "";
    });
    thumb.addEventListener("pointermove", e => {
      if (!hs.drag) return;
      const d = hs.drag, k = (d.range.x2 - d.range.x1) / track.clientWidth;
      hsScrollTo(d.v1 + (e.clientX - d.x0) * k);
    });
    const end = () => { if (!hs.drag) return; hs.drag = null; thumb.classList.remove("drag"); render(); };
    thumb.addEventListener("pointerup", end); thumb.addEventListener("pointercancel", end);
    track.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.target === thumb || !hs.range) return;
      e.preventDefault();
      const f = e.target.classList.contains("hs-mark") && S.comps.find(c => c.id === e.target.dataset.id);
      if (f) { fitSheet(f); return; }
      // the bare track: a screen's width towards the click
      const r = hs.range, x = r.x1 + (e.clientX - track.getBoundingClientRect().left) / track.clientWidth * (r.x2 - r.x1), w = r.v2 - r.v1;
      hsScrollTo(r.v1 + (x < r.v1 ? -1 : 1) * w * 0.9);
      const nav = document.getElementById("sheet-nav"); if (nav) nav.value = "";
    });
    bind("hs-prev", () => stepSheet(-1));
    bind("hs-next", () => stepSheet(1));
  }
  // file name from the title block (or a default)
  function baseName() {
    const f = S.comps.find(c => c.type === "frame"), t = f && (f.params.docno || f.params.title);
    return (t ? t.replace(/[^\w.\- ]+/g, "").trim().replace(/\s+/g, "-") : "") || "tube-circuit";
  }
  // the printable drawing: frame, conductors, junctions and parts (no grid, tags or selection);
  // with a frame given, only what lies on that sheet
  function drawSheet(target, frame) {
    const keep = ctx; ctx = target; S.printing = true;
    try {
      const T = topo();
      let on = () => true;
      if (frame) { const b = compBBox(frame); on = (x1, y1, x2, y2) => x2 >= b.x1 && x1 <= b.x2 && y2 >= b.y1 && y1 <= b.y2; }
      const onComp = c => { const b = compBBox(c); return on(b.x1, b.y1, b.x2, b.y2); };
      S.comps.forEach(c => { if (c.type === "frame" && (!frame || c === frame)) drawComp(c, false, false); });
      ctx.lineCap = "round"; ctx.strokeStyle = "#3fb950"; ctx.lineWidth = 2;
      S.wires.forEach(w => { if (!on(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2))) return; ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); });
      ctx.fillStyle = "#3fb950";
      T.junctions.forEach(j => { if (!on(j.x, j.y, j.x, j.y)) return; ctx.beginPath(); ctx.arc(j.x, j.y, 4, 0, Math.PI * 2); ctx.fill(); });
      S.comps.forEach(c => { if (c.type !== "frame" && onComp(c)) drawComp(c, false, false); });
    } finally { ctx = keep; S.printing = false; }
  }
  // parts and wires that are not on the sheet (a module's preview), drawn as the sheet draws them
  function drawParts(target, comps, wires, dots) {
    const keep = ctx; ctx = target;
    try {
      ctx.lineCap = "round"; ctx.strokeStyle = "#3fb950"; ctx.lineWidth = 2;
      wires.forEach(w => { ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke(); });
      ctx.fillStyle = "#3fb950";
      (dots || []).forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); });
      comps.forEach(dm => { if (LIB[dm.type]) drawComp({ id: "preview", type: dm.type, x: dm.x, y: dm.y, rot: dm.rot || 0, params: Object.assign({}, LIB[dm.type].defaults, dm.params), label: dm.label || "" }, false, false); });
    } finally { ctx = keep; }
  }
  // ---------------------------------------------------------------------------
  // Bill of materials: a panel under the schematic (B), exported as TXT, CSV, XLSX or PDF (cad-bom.js)
  // ---------------------------------------------------------------------------
  // Tolerance runs: the Tolerance tab of the same panel (cad-tolerance.js)
  const tolerance = CadTolerance({ S, VERSION, buildNetlist, pool, cmds, esc: escH, fmtEng, measurements, setStatus, topo, withResult });
  // Power sweep: the Power tab (cad-power.js)
  const power = CadPower({ S, buildNetlist, cmds, commit, desig, esc: escH, fmtEng, harmonics, pool, scopeChannels, setStatus, signalFreq, speakerWave, topo, withResult });
  // Free transient: the Transient tab (cad-transient.js)
  // the Code tab (cad-mcu.js): the sketch of a microcontroller board, its problems and its serial monitor
  let mcu = null, modules = null;
  const transient = CadTransient({ S, buildNetlist, cmds, compPins, desig, esc: escH, fmtEng, parseEng, pool, setStatus, topo, onTran: (r, err) => { S.lcdTran = r && r.ok && r.disp ? { disp: r.disp, topo: topo() } : null; S.partsTran = r && r.ok && r.parts ? { parts: r.parts, topo: topo(), supply: servoSupply(r) } : null; if (mcu) mcu.onTransient(r, err); }, stopLive: () => { if (mcu) mcu.stopLive(); }, onTranProgress: () => { if (mcu) mcu.progress(); } });
  // Noise and hum: the Noise tab (cad-noise.js)
  const noise = CadNoise({ S, buildNetlist, cmds, desig, esc: escH, fmtEng, harmonics, pool, scopeChannels, setStatus, speakerWave, topo, tubeByName, withResult });
  // RF analysis: the RF tab (cad-rf.js): S-parameters between the RF ports, noise figure, Touchstone
  // a matching network from the RF tab: its parts (from the port's side) on the sheet beside RF port n, as a
  // ladder (series parts in line, shunt parts down to ground), selected, its two ends left for the user to wire
  function placeLadder(parts, n) {
    const port = S.comps.find(c => c.type === "rfport" && +c.params.n === n) || S.comps.find(c => c.type === "rfport");
    if (!port) return;
    // above the circuit, from the port's left edge: clear of every part on the sheet
    const bb = compBBox(port), others = S.comps.filter(c => c.type !== "frame" && c.type !== "note");
    // (a shunt part hangs about 100 below the ladder's line, its ground under it)
    const top = Math.min(...others.map(c => compBBox(c).y1), ...S.wires.map(w => Math.min(w.y1, w.y2)));
    let x = snap(bb.x1), y = snap(top - 140);
    S.sel.comps.clear(); S.sel.wires.clear();
    const wire = (x1, y1, x2, y2) => { if (x1 === x2 && y1 === y2) return; const id = newId("w"); S.wires.push({ id, x1, y1, x2, y2 }); S.sel.wires.add(id); };
    const add = (type, params, cx, cy, rot) => { const c = makeComp(type, params, cx, cy, rot); S.comps.push(c); S.sel.comps.add(c.id); return c; };
    wire(x, y, x + 20, y); x += 20;
    parts.forEach(p => {
      const params = p.type === "inductor" ? { l: p.value, dcr: 0.01 } : { c: p.value }, half = p.type === "inductor" ? 30 : 20;
      if (p.at === "series") {
        const c = add(p.type, params, x + half, y, 0), [a, b] = compPins(c);
        wire(x, y, a.x, a.y); x = b.x; y = b.y;
      } else {
        const c = add(p.type, params, x + 20, y + 20 + half, 1), [a, b] = compPins(c);
        wire(x, y, x + 20, y); wire(x + 20, y, a.x, a.y); add("ground", {}, b.x, b.y, 0); x += 20;
      }
    });
    wire(x, y, x + 20, y);
    commit();
    // out of sight: the whole circuit in view
    const sx = v => v * S.view.scale + S.view.ox, sy = v => v * S.view.scale + S.view.oy;
    if (sx(snap(bb.x1)) < 0 || sy(snap(top - 140)) < 0 || sx(x + 20) > canvas.clientWidth) fitView(); else render();
    setStatus("ok", `Matching network placed beside ${desig(port) || "the port"} (selected): wire its left end to the port and its right end to the circuit, in place of the wire between them`, undefined, 6000);
  }
  const rf = CadRf({ S, buildNetlist, cmds, desig, esc: escH, fmtEng, parseEng, pool, setStatus, topo, baseName, place: placeLadder, netNames: () => ai.netNames() });
  // Parameter sweep: the Sweep tab (cad-sweep.js)
  const sweep = CadSweep({ S, buildNetlist, cmds, commit, desig, esc: escH, fmtEng, harmonics, measurements, parseEng: CadLib.parseEng, pool, scopeChannels, setStatus, signalFreq, speakerWave, topo, withResult });
  // Listen: the Listen tab (cad-listen.js)
  const listen = CadListen({ S, buildNetlist, cmds, desig, esc: escH, fmtEng, pool, setStatus, topo });
  const { bomData, bomOpts, clearBomShown, exportBom, exportOrder, initBom, openKeyDialog, partStress, renderBom, toggleBom } = CadBom({ S, baseName, bind, cmds, renderChecks, renderTolerance: () => { tolerance.render(); power.render(); transient.render(); if (mcu) mcu.render(); noise.render(); rf.render(); sweep.render(); listen.render(); tune.render(); }, commit, fmtEng, frames, netDC, otDcCurrent, pinCurrent, pinNetOf, sigDevice, sigPinCurrent, render, resistorPower, seriesPart, setStatus, speakerPower, tubeByName, tubeData, tubeLimits, updateInspector, vRmsAcross, waveOf });
  // the circuit as the AI code helper is told it: each part with its value and the net on each pin; the supplies
  function aiParts() {
    const T = topo(), names = ai.netNames(), rails = new Set(), volts = [];
    S.comps.forEach(c => { if (c.type !== "rail" && c.type !== "offsheet") return; const n = String(c.params.name || "").trim(); if (!n) return; rails.add(n); if (c.type === "rail") { const v = netDC(T.pinNet.get(c.id + ":1")); if (v !== null && !volts.some(q => q.startsWith(n + ":"))) volts.push(`${n}: ${fmtEng(v, "V", 3)}`); } });
    const parts = S.comps.filter(c => LIB[c.type] && !["frame", "note", "ground", "offsheet", "netlabel", "bus", "rail"].includes(c.type)).map(c => ({ id: c.id, ref: ai.refOf(c), kind: LIB[c.type].name, value: String((LIB[c.type].value ? LIB[c.type].value(c) : "") || ""),
      pins: compPins(c).map(p => ({ id: p.id, net: names.get(T.pinNet.get(c.id + ":" + p.id)) || "" })) }));
    return { parts, rails, volts };
  }
  // The AI assistant: the AI tab and the AI menu (cad-ai.js)
  const ai = CadAi({ S, VERSION, circuitIssues, commit, compPins, desig, fmtEng, harmonics, measurements, netAC, netDC, runSim, selectParts: selectFromBoard, setStatus, signalFreq, speakerWave, toggleBom, topo, tubeData, undo, whenSimulated });
  // the instruments the assistant runs while it answers (cad-aitools.js)
  ai.setTools(CadAiTools({ S, desig, fmtEng, harmonics, stats, signalFreq, topo, pool, runSim, whenSimulated, tubeData, semiData, toggleBom,
    transient, tolerance, power, noise, sweep, listen, rf, runTransient, stopTransient, runLoop, loopPlaces, netNames: () => ai.netNames() }));
  // Auto-tune: the Tune tab (cad-tune.js)
  // AI ▾ → Design from a description: the drawn design on a new sheet, one undo step
  function placeDesign(out) {
    const f = makeComp("frame", { size: out.frame.size, orient: out.frame.orient, title: out.frame.title, date: new Date().toISOString().slice(0, 10) }, 0, 0, 0);
    S.comps = [f]; S.wires = []; S.blocks = [];
    out.comps.forEach(o => {
      const c = makeComp(o.type, o.params, o.x, o.y, o.rot);
      c.params = Object.assign({}, LIB[o.type].defaults, o.params);
      if (o.label) c.label = o.label;
      S.comps.push(c);
    });
    out.wires.forEach(w => addSegment(w.x1, w.y1, w.x2, w.y2));
    normalizeWires(); S.topo = null;
    S.sel.comps.clear(); S.sel.wires.clear();
    setCurFile(null, "");
    storeBoard(null);
    commit(); fitOpened();
    S.aiDrawn = S.history[S.hIndex];
    sendBoardNetlist(true);
  }
  // the design while the AI writes it: drawn on the sheet as a preview (no undo step, not simulated,
  // not sent to the board); the view fits again only when the drawing needs a bigger sheet
  let previewSize = null;
  function previewDesign(out) {
    const f = makeComp("frame", { size: out.frame.size, orient: out.frame.orient, title: out.frame.title, date: new Date().toISOString().slice(0, 10) }, 0, 0, 0);
    S.comps = [f]; S.wires = []; S.blocks = [];
    out.comps.forEach(o => {
      const c = makeComp(o.type, o.params, o.x, o.y, o.rot);
      c.params = Object.assign({}, LIB[o.type].defaults, o.params);
      if (o.label) c.label = o.label;
      S.comps.push(c);
    });
    out.wires.forEach(w => addSegment(w.x1, w.y1, w.x2, w.y2));
    normalizeWires(); S.topo = null;
    S.sel.comps.clear(); S.sel.wires.clear();
    if (previewSize !== out.frame.size) { previewSize = out.frame.size; fitStart(); }
    render();
  }
  // stopped: the sheet as it was (the last undo step)
  function endPreview() { previewSize = null; restore(S.history[S.hIndex]); fitStart(); render(); }
  const design = CadDesign({ S, circuitIssues, placeDesign: out => { previewSize = null; placeDesign(out); }, previewDesign, endPreview, runSim, setStatus, whenSimulated, power, rf });
  // AI ▾ → Find a fault…: readings from the built amplifier against simulated faults (cad-faults.js)
  // AI ▾ → Design review: the CAD's measurements in one sheet, and the AI's review of it (cad-review.js)
  const review = CadReview({ S, circuitIssues, desig, fmtEng, measurements, netAC, netDC, partStress, powerTotals, runSim, runTransient: (...a) => runTransient(...a), setStatus, topo, whenSimulated });
  // AI ▾ → Schematic from a picture…: a photo or scan read into a netlist and drawn (cad-picture.js)
  // AI ▾ → Part from a datasheet…: any component, made whole from the AI's reading (cad-partsheet.js, ai-part.js)
  const partsheet = CadPartSheet({ S, buildPalette, library, setStatus, thumb: (...a) => partThumb(...a), kicadIndex: "kicad-index.json" + VERSION, place: (type, params) => startPlacing(type, params),
    // one of the app's own drawings, its pins where they are, for a library part
    drawing: (type, params) => { const g = builtInSymbol(type, "", Object.assign({}, LIB[type].defaults, params)); if (!g) return null; g.pins = LIB[type].pins({ type, params: Object.assign({}, LIB[type].defaults, params) }).map(p => ({ id: p.id, name: p.name || p.id, x: p.x, y: p.y, a: 0, l: 0 })); return g; } });
  // AI ▾ → Voicing…: value changes for a sound asked in words, heard before and after in Listen (cad-voicing.js)
  const voicing = CadVoicing({ S, circuitIssues, desig, fmtEng, harmonics, listen, setStatus, signalFreq, speakerWave, toggleBom });
  const picture = CadPicture({ S, circuitIssues, placeDesign: out => { previewSize = null; placeDesign(out); }, runSim, setStatus, whenSimulated, drawing: design.drawing });
  const faults = CadFaults({ S, buildNetlist, commit, compPins, desig, fmtEng, pool, setStatus, topo, tubeByName, tubeKind });
  const build = CadBuild({ S, compPins, desig, faults, fmtEng, powerTotals, runSim, setStatus, topo, tubeByName, whenSimulated });
  const tune = CadTune({ S, buildNetlist, cmds, commit, compPins, desig, esc: escH, fmtEng, harmonics, measurements, pool, scopeChannels, setStatus, signalFreq, speakerWave, toggleBom, topo, withResult });
  const subs = CadSubs({ S, buildNetlist, commit, desig, fmtEng, pool, quantities: () => tune.quantities(), runSim, setStatus, topo, tubeByName, tubeKind, withResult });
  const edit = CadEdit({ S, addSegment, circuitIssues, commit, compBBox, compPins, makeComp, measurements: () => measurements(), normalizeWires, render, restore, runSim, selectParts: selectFromBoard, setStatus, topo, whenSimulated });
  // PDF / PNG export and printing (cad-export.js)
  const { expOpts, exportPDF, initExport, openExportDialog, openPrintDialog, printPages, prnOpts, renderPNG, runExport, runPrint } = CadExport({ S, baseName, bind, bomData, compBBox, currentSheet, drawSheet, frames, setStatus, sheetNo });
  // File ▾ → Build report: summary, operating points, ratings, the sheets and the BOM in one PDF (cad-report.js)
  const report = CadReport({ S, LIB, VERSION, baseName, bomData, circuitIssues, desig, drawSheet, fmtEng, frames, harmonics, partStress, powerTotals, runAC, scopeChannels, setStatus, signalFreq, tubeData, tubeLimits, whenSimulated });
  bind("btn-report", () => report.save());
  // The file this circuit came from or was last saved to. With the File System Access API
  // (Chromium) we keep its handle, so Save can write it again (after asking); other browsers
  // only download, so there Save works like Save as
  let curFile = { handle: null, name: "" };
  // File ▾ → Recent files (cad-recent.js), set up with the page
  let recent = { addFile() {}, addExample() {}, list: () => [] };
  const FS_API = typeof window.showSaveFilePicker === "function";
  const JSON_TYPES = [{ description: "Tube Amp CAD circuit", accept: { "application/json": [".json"] } }];
  // imported SPICE tubes the circuit uses travel inside the file, so it opens anywhere
  function usedCustomTubes() { return [...new Set(S.comps.filter(c => c.type === "tube").map(c => c.params.tube))].map(tubeByName).filter(t => window.SpiceModel && SpiceModel.isCustom(t)); }
  // revLink: the project and revision the sheet came from (File ▾ → Revisions…), so the file knows them when opened again
  const circuitJSON = () => { const tubes = usedCustomTubes(), rl = revisions && revisions.link(); return JSON.stringify(Object.assign({ app: "TubeAmpCAD", version: FILE_VERSION, comps: S.comps, wires: S.wires }, S.blocks.length ? { blocks: S.blocks } : {}, tubes.length ? { tubes } : {}, S.board ? { board: S.board } : {}, rl ? { revLink: rl } : {}), null, 1); };
  // Reusable blocks (cad-blocks.js): Edit ▾ → Blocks…, the copies' outlines and their inspector
  const blocks = CadBlocks({ S, LIB, commit, compBBox, drawComp, esc: escH, getCtx: () => ctx, makeComp, newId, render, setStatus, snap, updateInspector, hier: () => hier });
  // Hierarchical sheets (cad-hier.js), on top of the blocks: sheet symbols, ports, instances
  const hier = CadHier({ S, LIB, commit, compBBox, makeComp, newId, frames, fitSheet, setStatus, render, updateInspector, esc: escH, topo, compPins, currentSheet: () => currentSheet(),
    startPlace: id => blocks.startPlace(id), openBlocks: () => blocks.openDialog() });
  // ---------------------------------------------------------------------------
  // Examples (File menu): circuits drawn from published sources and checked against them
  // (docs: the README's Accuracy section and tests/reference.mjs)
  // ---------------------------------------------------------------------------
  const EXAMPLES = [
    { file: "06-gubin-6n23p-6p14p.json", title: "Gubin three-tube amplifier", tag: "tubes", about: "Igor Gubin's stereo single-ended amplifier (radionic.ru): 6N23P-EV direct-coupled to 6P14P, pentode / triode switch, 3–4 dB feedback; simulated 3.4 W at 1.9 % THD, 5 W at 10 % into 4 Ω" },
    { file: "07-gubin-5ts4s-stereo.json", title: "Gubin stereo amplifier with 5Ц4С supply", tag: "tubes", about: "GUB-245-01, three sheets (Radio 4/1957; musicangel.ru Fig. 3): 373BX transformer, 5Ц4С rectifier with capacitor input and a 2.5 H choke, two 6N23P-EV + 6P14P channels; anode resistors 180 Ω keep the 5Ц4С within its 375 mA peak; 6P14P at 276 V, −8.5 V bias; 2.2 kΩ feedback (R11, R12): a phone at full volume (−5.6 dBV) gives 1.1 W at 0.32 % THD in triode, 2 W in pentode; 1.7 W at 1 % THD in triode" },
    { file: "13-2a3-single-ended-1627sea.json", title: "Single-ended 2A3, Hammond 1627SEA", tag: "tubes", about: "The classic directly heated triode amplifier: a 6SN7 stage R-C coupled to a cathode-biased 2A3 at RCA's 250 V, −45 V, 60 mA into 2.5 kΩ, on a Hammond 1627SEA; simulated 3.6 W at 1.8 % THD at 1 kHz (RCA: 3.5 W at 5 %). At 20 Hz and 2.5 W the 20 H primary loads the 2A3: 6 % THD" },
    { file: "14-el84-push-pull-ultralinear-1608.json", title: "Push-pull EL84 ultralinear, Hammond 1608", tag: "tubes", about: "Mullard-style: a 12AX7 stage and split-load phase splitter, 2 × EL84 ultralinear (40 % taps) with a shared 160 Ω cathode resistor into 8 kΩ on a Hammond 1608, 14 dB of feedback; simulated 11 W at 0.9 % THD at 1 kHz, 9.4 W at 30 Hz, and at 15 Hz the core saturates (15 % THD)" },
    { file: "15-6v6-push-pull-guitar-1750h.json", title: "Push-pull 6V6 guitar amplifier, Hammond 1750H", tag: "tubes", about: "Tweed-style: a 12AX7 gain stage and split-load phase splitter, 2 × 6V6GT cathode-biased (250 Ω) in class AB1 at 315 V, no feedback, on a Hammond 1750H (6.6 kΩ, 70 Hz–15 kHz); simulated 7.7 W at 2 % THD, 14.5 W driven to 15 %; the small core's 21 H puts 40 Hz 4 dB down" },
    { file: "03-12ax7-ccs-vs-resistor.json", title: "12AX7: plate resistor vs current source", tag: "tube + transistor", about: "J. Broskie, TubeCAD (2000): the same 12AX7 stage loaded by 150k (gain 70) and by an MPSA92 current source (gain 100), side by side" },
    { file: "04-12ax7-irf820-follower.json", title: "12AX7 stage + IRF820 follower", tag: "tube + MOSFET", about: "The GE 12AX7 data sheet's resistance-coupled stage (gain 50, 40 Vrms at 5 % THD) driving an IRF820 source follower, which feeds an 8 Ω speaker through a parafeed output transformer (about 0.5 W)" },
    { file: "05-10w-mosfet-amplifier.json", title: "10 W complementary MOSFET amplifier", tag: "MOSFETs", about: "homemade-circuits.com, fig. 1: BC177 input, BC107 driver, IRF540 / IRF9540 followers into 8 Ω (A3 sheet)" },
    { file: "01-2n3904-ce-unbypassed.json", title: "2N3904 common emitter, RE unbypassed", tag: "transistor", about: "University of Washington lab notes (2017), with the bench-measured part values: gain −4.7" },
    { file: "02-2n3904-ce-bypassed.json", title: "2N3904 common emitter, RE bypassed", tag: "transistor", about: "The same stage with 10 µF across RE: gain about −115, distorting at 50 mVpp in" },
    { file: "16-12w-cfp-amplifier-smd.json", title: "12 W amplifier, complementary feedback pairs (SMD)", tag: "transistor", about: "All SMD at ±15 V: a PNP input pair on a current-source tail, a VAS with a current-source load and a Vbe-multiplier bias, BCP56/BCP53 drivers and D²PAK outputs as feedback pairs; simulated 12 W at 1 % THD into 8 Ω; 110 × 82 mm board" },
    { file: "17-50w-cfp-amplifier-mjl-smd.json", title: "50 W amplifier, MJL4281A / MJL4302A outputs", tag: "transistor", about: "±30 V: an NPN input pair with an LED-referenced tail sink, a PNP VAS on a current sink, BD139/BD140 drivers and TO-264 outputs on the board edge for the heatsink, SMD everything else; simulated 51 W at 1 % THD into 8 Ω, clipping cleanly; 125 × 86 mm board" },
    { file: "18-14w-class-a-amplifier-smd.json", title: "14 W class-A amplifier, current-sink output", tag: "transistor", about: "±18 V single-ended class A: a compound pair drives the load and a 1.8 A current sink pulls against it (2 × TIP36C each, on heatsinks along the top and bottom edges); LED-referenced input and VAS current sources, offset trim; simulated 14 W at 1 % THD, 64 W of heat at idle; 130 × 100 mm board" },
    { file: "19-30w-quasi-complementary-smd.json", title: "30 W quasi-complementary amplifier (SMD)", tag: "transistor", about: "All SMD at ±25 V: an input pair with a current mirror, a bootstrapped VAS, an NPN Darlington on top and a feedback pair below, both outputs TIP41C in D²PAK; simulated 32 W at 1 % THD into 8 Ω; 115 × 82 mm board" },
    { file: "20-40w-mosfet-amplifier-smd.json", title: "40 W amplifier, complementary MOSFET output (SMD)", tag: "MOSFETs", about: "All SMD at ±30 V: IRF540N / IRF9540N (D²PAK) source followers driven by emitter followers, a Vbe multiplier spanning both gate thresholds, an input pair with a current mirror; simulated 38 W at 1 % THD, 47 W at 10 %, into 8 Ω; 115 × 82 mm board" },
    { file: "08-555-astable.json", title: "NE555 astable multivibrator", tag: "555", about: "555-timer-circuits.com, the astable multivibrator: 1k, 10k, 100 nF at 9 V; simulated 678 Hz at 51.8 % (formula 686 Hz, 52.4 %; the discharge transistor's 0.1 V makes the difference)" },
    { file: "09-555-flashing-led.json", title: "NE555 flashing LED", tag: "555", about: "555-timer-circuits.com, flashing LED: 1K, 470K, 1 µF, red LED through 1K, 9 V; simulated 1.51 Hz, about 0.33 s on and off (formula 1.53 Hz); run the oscilloscope's power-on transient for 3 s" },
    { file: "10-555-metronome.json", title: "NE555 metronome", tag: "555", about: "555-timer-circuits.com, metronome: 1K, 250K speed pot (here 50k), 22 µF, an 8 Ω speaker through 22 µF; simulated 0.641 Hz (formula 0.648 Hz); power-on transient 5 s" },
    { file: "11-555-car-tachometer.json", title: "NE555 car tachometer", tag: "555", about: "555-timer-circuits.com, car tachometer: a one-shot of 47k and 100 nF from a 9 V zener supply; simulated 5.16 ms pulses (1.1 RC = 5.17 ms), the meter's current proportional to the spark rate" },
    { file: "12-555-simplest-oscillator.json", title: "NE555 simplest oscillator", tag: "555", about: "555-timer-circuits.com, the simplest 555 oscillator: the output charges 100 nF through 10k; simulated 572 Hz at 60 % high, slower than the 721 Hz of an ideal output because pin 3 rises only to VCC − 1.4 V" },
    // tube preamps, a headphone amp and a regulated B+ supply (3.408.0), each with its board
    { file: "28-riaa-phono-preamp.json", title: "RIAA phono preamp, 12AX7 + 12AU7", tag: "preamp", about: "A moving-magnet cartridge into a 12AX7 stage, a passive RIAA network (3180, 318 and 75 µs), a second 12AX7 stage and a 12AU7 cathode follower; simulated 0.92 V out for 5 mV at 1 kHz, flat within 0.4 dB from 20 Hz to 10 kHz from a record cut with the RIAA curve" },
    { file: "29-guitar-preamp-fender-tone-stack.json", title: "Guitar preamp with the Fender tone stack", tag: "preamp", about: "A Strat-style pickup into a 12AX7 stage, the blackface Fender treble-bass-middle stack (250 pF, 0.1 µF, 47 nF, 6.8 kΩ, 100 kΩ slope) and a second 12AX7 stage; turn Treble, Bass and Volume under Animate, or sweep it with the Bode plotter" },
    { file: "30-srpp-line-stage.json", title: "SRPP line stage, 6922", tag: "preamp", about: "Shunt-regulated push-pull: two 6922 triodes in series at 10 mA from 250 V, the heaters raised to +80 V for the upper cathode; gain about 15, output impedance about 1.6 kΩ, 5.2 V into 47 kΩ" },
    { file: "31-headphone-amplifier.json", title: "Headphone amplifier, 6N1P + 6N6P", tag: "headphones", about: "A 6N1P gain stage direct-coupled to a 6N6P cathode follower at 23 mA from 200 V, through 220 µF into 300 Ω headphones (Thiele–Small model): 1.5 V, 7 mW for 70 mV in" },
    { file: "32-regulated-b-plus-supply.json", title: "Regulated B+ supply, 5Y3GT + IRF820", tag: "power supply", about: "A 280-0-280 V transformer, a 5Y3GT full-wave rectifier and 22 µF, then an IRF820 source follower held by a zener string: 249 V at 25 mA, the ripple down from 2.8 V to 18 mV rms" },
    // a class-D power amp: averaged in the normal runs, switching at 400 kHz in the Transient tab
    { file: "27-class-d-tpa3116d2.json", title: "Class-D stereo amplifier, TPA3116D2", tag: "class D", about: "Texas Instruments' TPA3116D2EVM (SLOU336B): 24 V, 26 dB, 10 µH + 680 nF a side, Zobel, 4 Ω; simulated 11 W a channel at 0.5 V in, 92 % efficient; run the Transient tab for 2 ms to see the 400 kHz switching" },
    // amplifier-control projects on an Arduino Nano, each with its sketch (sketch: true: they run in Analyze ▾ → Code, and
    // are left out where the examples are compared with SPICE programs, which cannot run a sketch)
    // the simplest sketch, on a board with nothing wired: to try Run and Upload… (noBoard: a bought board, no PCB of its own)
    { file: "26-arduino-uno-blink.json", title: "Blink on an Arduino UNO", tag: "Arduino", sketch: true, noBoard: true, about: "Arduino UNO alone, fed from USB: its own LED (L, pin 13) blinks once a second. The sketch to start with, and to try Upload… on a real board" },
    { file: "21-soft-start-speaker-protection.json", title: "Soft start and speaker protection", tag: "Arduino", sketch: true, about: "Arduino Nano: a relay bridges the mains inrush limiter 2 s after switch-on, a second one connects the speaker 1.5 s later and opens it within 0.2 s when the output carries more than 2 V of DC; run the sketch for 7 s" },
    { file: "22-bias-monitor-display.json", title: "Bias monitor with a display", tag: "Arduino", sketch: true, about: "Arduino Nano with an I²C LCD: the cathode currents of two output valves over 10 Ω resistors, 0.1 mA a step against the 1.1 V reference; a warning when one leaves 45 to 70 mA or the two differ by more than 10 %" },
    { file: "23-fan-control-temperature.json", title: "Fan control by temperature", tag: "Arduino", sketch: true, about: "Arduino Nano: an NTC bead on the heatsink and a 12 V fan on a MOSFET; off below 35 °C, 30 % from 40 °C, full on at 65 °C, the board's LED from 80 °C; 2040 turns a minute at 55 °C" },
    { file: "24-motorised-volume-remote.json", title: "Motorised volume pot with a remote", tag: "Arduino", sketch: true, about: "Arduino Nano, an IR receiver and an L298N: + and − on the handset turn a motorised stereo pot for as long as they are held, EQ mutes with a relay that also keeps the outputs shorted while the board starts" },
    { file: "25-relay-input-selector.json", title: "Relay input selector with an encoder", tag: "Arduino", sketch: true, about: "Arduino Nano: a rotary encoder steps through three stereo inputs on signal relays, break before make; a press of the knob mutes, and the EEPROM keeps the input for the next start" }
  ];
  // Ctrl+F: find on the schematic (cad-find.js)
  finder = CadFind({ S, LIB, compBBox, frames, fitBox, render, updateInspector, getCanvas: () => canvas, zoomed: () => updateZoomLabel(), host: document.getElementById("stage") });
  // Ctrl+K: every menu item, toolbar button and example by name (cad-cmdsearch.js)
  const cmdSearch = CadCmdSearch.setup({
    header: document.querySelector("header"),
    examples: () => EXAMPLES.map(e => ({ title: (window.I18n && window.I18n.lang === "ru" && window.I18n.ru(e.title)) || e.title, file: e.file, ex: e })),
    openExample: e => openExample(e.ex),
    searchParts: text => { const s = document.getElementById("pal-search"); if (!s) return; s.value = text; s.dispatchEvent(new Event("input")); s.focus(); }
  });
  async function openExample(ex) {
    if ((S.wires.length || S.comps.some(c => c.type !== "frame")) && !confirm(`Open the example "${ex.title}"?\n\nIt replaces the circuit on the sheet. Ctrl+Z brings the circuit back; its board layout is kept only if you saved the circuit.`)) return;
    try {
      const r = await fetch("examples/" + ex.file + VERSION);
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      const d = await r.json();
      if (Array.isArray(d.tubes) && window.SpiceModel) { d.tubes.forEach(t => { try { SpiceModel.add(t); } catch (e) { /* a built-in of that name */ } }); buildPalette(); }
      if (revisions) revisions.detach();
      loadCircuit(d);
      storeBoard(d.board || null);
      S.sel.comps.clear(); S.sel.wires.clear();
      setCurFile(null, "");                       // untitled: Save asks for a name, the example stays as it is
      commit(); const renamed = convertDesignators(d); fitOpened(); markClean();
      sendBoardNetlist(true);
      if (!renamed) setStatus("ok", `Example: ${ex.title}. ${ex.about}.`);
      recent.addExample(ex.file);
    } catch (err) { setStatus("error", `Could not open the example: ${err.message}`); }
  }
  // ---------------------------------------------------------------------------
  // Share by link (cad-share.js): the design deflated into the address after #c=, and on
  // aerocat.tech also kept by the site's link store, which gives the short link /s/<id>
  // ---------------------------------------------------------------------------
  async function shareLink() {
    const d = JSON.parse(circuitJSON());
    if (!document.getElementById("share-board").checked) delete d.board;
    const packed = await CadShare.pack(d), long = CadShare.link(location.href, packed);
    const id = await CadShare.store(packed, location.origin);
    return { url: id ? CadShare.shortLink(location.origin, id) : long, short: !!id, long };
  }
  let shareSeq = 0;
  async function updateShare() {
    const t = document.getElementById("share-text"), info = document.getElementById("share-info"), seq = ++shareSeq;
    t.value = ""; info.textContent = "Making the link…";
    try {
      const L = await shareLink();
      if (seq !== shareSeq) return;            // the board was ticked again meanwhile
      t.value = L.url; t.dataset.short = L.short ? "1" : "";
      info.textContent = L.short ? "Short link: the design is kept on aerocat.tech under this id."
        : `Long link: the design is inside it (${L.url.length.toLocaleString("en")} characters), nothing is stored. ` + (location.origin === CadShare.SITE ? "The short-link store could not be reached." : "Short links are made on aerocat.tech.")
          + (L.url.length > 16000 ? " A link this long can be cut short by some chat apps and e-mail; there, share it without the board or send the saved .json file." : "");
    } catch (err) { if (seq === shareSeq) { t.value = ""; info.textContent = "Cannot make a link: " + err.message; } }
  }
  function openShareDialog() {
    const cb = document.getElementById("share-board");
    cb.disabled = !S.board; cb.checked = !!S.board;
    document.getElementById("share-modal").hidden = false;
    updateShare().then(() => { const t = document.getElementById("share-text"); if (t.value) { t.focus(); t.select(); } });
  }
  async function copyShare() {
    const t = document.getElementById("share-text"); if (!t.value) return;
    try { await navigator.clipboard.writeText(t.value); } catch (e) { t.select(); document.execCommand("copy"); }
    setStatus("ok", "Link copied: whoever opens it gets this design");
  }
  // a link with #c=… (or a short link, which arrives as #s=<id>) opens its design, after asking
  // if there is a circuit on the sheet; the fragment is then taken off the address, so a reload
  // keeps the design as edited
  async function openSharedLink() {
    if (!window.CadShare) return;
    const packed = CadShare.fromHash(location.hash), id = CadShare.shortFromHash(location.hash);
    if (!packed && !id) {
      // a share link whose text got lost on the way (#c= or #s= with nothing usable after it)
      if (/^#(.*&)?[cs]=/.test(location.hash)) setStatus("error", "Could not open the shared link: it is damaged or cut short. Ask for it again", null, 8000);
      return;
    }
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* file:// in some browsers */ }
    let d;
    try { d = await CadShare.unpack(packed || await CadShare.fetchShort(id, location.origin)); if (!d || d.app !== "TubeAmpCAD") throw new Error("not a Tube Amp CAD design"); }
    catch (err) { setStatus("error", "Could not open the shared link: " + err.message, null, 8000); return; }
    openDesign(d, "the design from this link", true);
  }
  // a design (as File › Save writes it) onto the sheet, untitled; `ask`: first ask if a circuit is there
  function openDesign(d, what, ask) {
    if (ask && S.comps.some(c => c.type !== "frame") && !confirm(`Open ${what}?\n\nIt replaces the circuit on the sheet. Ctrl+Z brings the circuit back; its board layout is kept only if you saved the circuit.`)) return false;
    try {
      if (Array.isArray(d.tubes) && window.SpiceModel) { d.tubes.forEach(t => { try { SpiceModel.add(t); } catch (e) { /* a built-in of that name */ } }); buildPalette(); }
      loadCircuit(d);
      if (revisions) revisions.detach();          // a revision being opened attaches itself again after
      storeBoard(d.board || null);
      S.sel.comps.clear(); S.sel.wires.clear();
      setCurFile(null, "");                       // untitled: Save asks for a name
      commit(); const renamed = convertDesignators(d); fitOpened(); markClean();
      sendBoardNetlist(true);
      if (!renamed) setStatus("ok", "Opened " + what + (sheetName().full ? ": " + sheetName().full : ""));
      return true;
    } catch (err) { setStatus("error", `Could not open ${what}: ` + err.message); return false; }
  }
  // The start screen (File ▾ → Gallery…): New, Open and every example with its picture
  // (examples/thumbs, drawn by scripts/example-thumbs.mjs). It shows by itself when the CAD
  // opens on an empty sheet, unless its tick box was cleared.
  const START_KEY = "tubecad_start";
  const EX_GROUPS = [["Tube amplifiers", t => t === "tubes"], ["Tubes with transistors", t => /^tube \+/.test(t)], ["Tube preamps, headphones, supplies", t => ["preamp", "headphones", "power supply"].includes(t)], ["Transistor amplifiers", t => t === "MOSFETs" || t === "transistor"], ["555 timer", t => t === "555"], ["Class-D amplifiers", t => t === "class D"], ["Amplifier control with Arduino", t => t === "Arduino"]];
  function buildGallery() {
    const host = document.getElementById("start-gallery"); if (!host || host.childElementCount) return;
    const grouped = EX_GROUPS.map(([name, is]) => [name, EXAMPLES.filter(ex => is(ex.tag))]);
    grouped.push(["Other", EXAMPLES.filter(ex => !grouped.some(([, list]) => list.includes(ex)))]);
    grouped.filter(([, list]) => list.length).forEach(([name, list]) => {
      const h = document.createElement("div"); h.className = "start-group"; h.textContent = name; h.dataset.group = name; host.appendChild(h);
      const grid = document.createElement("div"); grid.className = "start-grid"; host.appendChild(grid);
      list.forEach(ex => {
        const b = document.createElement("button"); b.className = "start-card"; b.dataset.example = ex.file; b.title = ex.about;
        b.dataset.find = [ex.title, ex.tag, ex.about, ex.file, (window.I18n && window.I18n.ru && window.I18n.ru(ex.title)) || ""].join(" ").toLowerCase();
        b.innerHTML = `<img src="examples/thumbs/${ex.file.replace(/\.json$/, ".webp")}${VERSION}" alt="" loading="lazy" width="480" height="339"><b>${escH(ex.title)}</b><span class="start-tag">${escH(ex.tag)}</span><p>${escH(ex.about)}</p>`;
        b.addEventListener("click", () => { closeStart(); Promise.resolve(openExample(ex)).then(() => { const U = ex.sketch && mcu && S.comps.find(c => c.type === "mcu"); if (U) mcu.open(U); }); });   // a sketch example opens with its sketch in view
        grid.appendChild(b);
      });
    });
    // the kinds as buttons over the gallery (All first), and the find box
    const tags = document.getElementById("start-tags");
    if (tags) {
      tags.innerHTML = [""].concat(grouped.filter(([, list]) => list.length).map(([name]) => name)).map(t => `<button class="btn${t === startTag ? " active" : ""}" data-tag="${escH(t)}">${escH(t || "All")}</button>`).join("");
      tags.querySelectorAll(".btn").forEach(b => b.addEventListener("click", () => { startTag = b.dataset.tag; filterGallery(); }));
    }
    const find = document.getElementById("start-find");
    if (find && !find.dataset.bound) { find.dataset.bound = "1"; find.addEventListener("input", filterGallery); find.addEventListener("keydown", e => { if (e.key === "Enter") { const c = [...host.querySelectorAll(".start-card")].find(x => !x.hidden); if (c) c.click(); } }); }
  }
  const startOn = () => { try { return localStorage.getItem(START_KEY) !== "0"; } catch (e) { return true; } };
  // the user's projects (on aerocat.tech when signed in, or in the folder vault), newest first, over the examples: a click opens the newest revision
  async function startProjects() {
    const host = document.getElementById("start-projects"), R = window.CadRevisions;
    if (!host || !R) return;
    // from the store chosen in File ▾ → Revisions…: aerocat.tech, or the folder vault (cad-vault.js)
    const api = R.active(location.origin), inVault = api.kind === "vault"; if (!api.available) return;
    let list;
    try { list = await api.projects(); } catch (e) { host.hidden = true; return; }     // not signed in, or no folder yet: the examples only
    list = list.filter(p => p.last && p.status !== "archived").slice(0, 8);
    if (!list.length) { host.hidden = true; return; }
    const ST = { idea: "Idea", design: "Design", building: "Building", done: "Done" };
    host.innerHTML = `<div class="start-group">Your projects<a href="projects.html" target="_blank" rel="noopener" title="${inVault ? "Every project and revision in the folder vault" : "Every project, revision and short link on the server"}">Manager ↗</a></div><div class="start-grid">` + list.map(p => `<button class="start-card proj" data-p="${escH(p.id)}" data-n="${p.last.n}" title="Open r${p.last.n} of ${escH(p.name)}${p.last.message ? ": " + escH(p.last.message) : ""}">
      ${p.thumb ? `<img src="${escH(api.thumbUrl(p.id, p.thumb))}" alt="" loading="lazy">` : ""}<b>${escH(p.name)}</b>
      <span class="start-st">r${p.last.n}${p.status && ST[p.status] ? " · " + ST[p.status] : ""}${p.milestones ? " · ★" + p.milestones : ""} · ${escH(new Date(p.last.time).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}${p.last.message ? " · " + escH(p.last.message.slice(0, 60)) : ""}</span></button>`).join("") + "</div>";
    host.hidden = false;
    host.querySelectorAll("[data-p]").forEach(b => b.addEventListener("click", () => { closeStart(); location.hash = R.hashOf(b.dataset.p, +b.dataset.n, inVault && (api.id() || true)); }));
  }
  // the examples shown: the words typed (all of them, in the title, kind or description) and the kind picked
  let startTag = "";
  function filterGallery() {
    const host = document.getElementById("start-gallery"), q = (document.getElementById("start-find").value || "").toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    host.querySelectorAll(".start-group").forEach(h => {
      const grid = h.nextElementSibling; let n = 0;
      const groupOk = !startTag || h.dataset.group === startTag;
      grid.querySelectorAll(".start-card").forEach(c => { const ok = groupOk && q.every(w => c.dataset.find.includes(w)); c.hidden = !ok; if (ok) n++; });
      h.hidden = grid.hidden = !n; shown += n;
    });
    let none = host.querySelector(".start-none");
    if (!shown) { if (!none) { none = document.createElement("p"); none.className = "start-none"; host.appendChild(none); } none.textContent = "No example has these words."; } else if (none) none.remove();
    document.querySelectorAll("#start-tags .btn").forEach(b => b.classList.toggle("active", b.dataset.tag === startTag));
  }
  // Recent files on the start screen: the newest eight of File ▾ → Recent files, one click to open again
  function startRecent() {
    const host = document.getElementById("start-recent"); if (!host) return;
    const list = recent ? recent.list().slice(0, 8) : [];
    host.hidden = !list.length; if (!list.length) { host.innerHTML = ""; return; }
    const when = t => { const d = new Date(t), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); };
    host.innerHTML = `<div class="start-group">Recent files</div><div class="start-recent-list">` + list.map(e => `<button class="start-recent-item" data-id="${escH(e.id)}" title="Open ${escH(e.name)} again${e.kind === "example" ? " (an example)" : ""}"><b>${escH(e.name)}</b><small>${e.kind === "example" ? "example" : "file"} · ${escH(when(e.time))}</small></button>`).join("") + "</div>";
    host.querySelectorAll(".start-recent-item").forEach(b => b.addEventListener("click", () => { closeStart(); recent.reopen(b.dataset.id); }));
  }
  function openStart() {
    buildGallery();
    startRecent();
    startProjects();
    document.getElementById("start-show").checked = startOn();
    document.getElementById("start-modal").hidden = false;
    const c = document.querySelector("#start-gallery .start-card"); if (c) c.focus();
  }
  function closeStart() { document.getElementById("start-modal").hidden = true; }
  function setCurFile(handle, name) {
    curFile = { handle: handle || null, name: name || "" };
    showFile();
  }
  // the file open now, in the toolbar and the tab title; • when the circuit or its board changed since it was opened or saved
  const boardText = () => JSON.stringify(S.board || null);
  function markClean() { clean = { snap: snapshot(), board: boardText() }; showFile(); }
  const isDirty = () => !clean || snapshot() !== clean.snap || boardText() !== clean.board;
  // a circuit not saved to a file yet (new, or an example) goes by its title block: title, else identification number
  function sheetName() {
    const f = S.comps.find(c => c.type === "frame"), p = f ? f.params : {};
    return { name: String(p.title || p.docno || "").trim(), full: [p.docno, p.title].map(t => String(t || "").trim()).filter(Boolean).join(" · ") };
  }
  function showFile() {
    const sheet = curFile.name ? null : sheetName();
    const el = document.getElementById("cur-file"), name = curFile.name || sheet.name || "Untitled", dirty = isDirty();
    if (el) {
      el.textContent = name; el.classList.toggle("untitled", !curFile.name);
      if (dirty) { const d = document.createElement("span"); d.className = "dirty"; d.textContent = " •"; el.appendChild(d); }
      el.title = (curFile.name ? `Open file: ${name}` : (sheet.full ? sheet.full + " · " : "") + "Not saved to a file yet") + (dirty ? " · changes not saved (Ctrl+S)" : " · saved");
    }
    document.title = (dirty ? "• " : "") + name + " — Tube Amp CAD";
    try { localStorage.setItem(FILE_KEY, JSON.stringify({ name: curFile.name, dirty })); } catch (e) {}
  }
  async function writeHandle(h) {
    try {
      const w = await h.createWritable(); await w.write(circuitJSON()); await w.close();
      setCurFile(h, h.name); markClean(); setStatus("ok", "Saved " + h.name);
      recent.addFile(h.name, h, circuitJSON()); learnDrawing();
    } catch (err) { setStatus("error", "Could not save " + h.name + ": " + err.message); }
  }
  function downloadJSON(name) {
    const blob = new Blob([circuitJSON()], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    setCurFile(null, name); markClean(); setStatus("ok", "Downloaded " + name);
    recent.addFile(name, null, circuitJSON()); learnDrawing();
  }
  const jsonName = n => { n = String(n || "").trim().replace(/[\\/:*?"<>|]+/g, "-"); return n ? (/\.json$/i.test(n) ? n : n + ".json") : ""; };
  // Save: the opened (or last saved) file is overwritten after a confirmation; otherwise Save as
  // a saved circuit teaches the AI's drawing how its stages are drawn (Settings › Learn my drawing
  // style; sch-learn.js); a drawing the AI made and nobody moved since teaches nothing
  function learnDrawing() {
    if (!window.SchLearn || !window.CadSettings || window.CadSettings.get("learnDrawing") === false || (S.aiDrawn && S.aiDrawn === S.history[S.hIndex])) return;
    try { window.SchLearn.remember({ comps: S.comps, wires: S.wires }); } catch (e) { /* not a drawing it can read */ }
  }
  function saveFile() {
    if (!curFile.handle) { saveFileAs(); return; }
    saveDialog("overwrite");
  }
  async function saveFileAs() {
    const suggested = curFile.name || baseName() + ".json";
    if (!FS_API) { saveDialog("name", suggested); return; }
    let h;
    try { h = await window.showSaveFilePicker({ suggestedName: suggested, types: JSON_TYPES }); }
    catch (err) { if (err.name !== "AbortError") setStatus("error", "Save as: " + err.message); return; }
    await writeHandle(h);
  }
  // overwrite: "Overwrite name.json?"; name: a file name for the download (browsers without the API)
  function saveDialog(mode, suggested) {
    const m = document.getElementById("save-modal"), inp = document.getElementById("save-name");
    m.dataset.mode = mode;
    document.getElementById("save-msg").textContent = mode === "overwrite"
      ? `Overwrite ${curFile.name} with the current circuit? The previous contents of the file are replaced.`
      : "This browser cannot write files directly, so the circuit is downloaded under this name.";
    inp.hidden = mode !== "name"; inp.value = suggested || "";
    document.getElementById("btn-save-as-alt").hidden = mode !== "overwrite";
    document.getElementById("btn-save-ok").textContent = mode === "overwrite" ? "Overwrite" : "Download";
    m.hidden = false;
    (mode === "name" ? inp : document.getElementById("btn-save-ok")).focus();
    if (mode === "name") inp.select();
  }
  function saveDialogOk() {
    const m = document.getElementById("save-modal"); m.hidden = true;
    if (m.dataset.mode === "overwrite") writeHandle(curFile.handle);
    else { const n = jsonName(document.getElementById("save-name").value); if (n) downloadJSON(n); else setStatus("warn", "Not saved: no file name"); }
  }
  // A circuit from a file or from browser storage: part defaults filled in and wires
  // split where another wire or a pin ends on them, so both load paths give the same nets
  // a circuit read from a file, checked before it takes the place of the one on the sheet: what cannot be drawn
  // is refused with the reason, what has one sensible reading is put right (an id missing or used twice: the
  // wires go by position, so a new one loses nothing)
  const isValueField = f => f.kind === "eng" || f.kind === "number" || f.kind === "level";
  /** the values on the sheet no part can have, from a damaged or hand-edited file: text where a number
      belongs, a negative resistance → [{ id, msg }]. The inspector refuses to take them. */
  function badValues() {
    const out = [];
    S.comps.forEach(c => (LIB[c.type].fields || []).forEach(f => {
      if (!isValueField(f) || (f.when && !f.when(c))) return;
      const v = c.params[f.key], who = `${c.label || LIB[c.type].name}: ${f.label}`;
      if (v === undefined || v === "") return;
      if (typeof v !== "number" || !Number.isFinite(v)) out.push({ id: c.id, msg: `${who} “${String(v).slice(0, 24)}” is not a number` });
      else if (v < 0 && f.kind === "eng" && !(f.signed || f.magnitude || f.optional || f.key === "v" || f.key === "offset")) out.push({ id: c.id, msg: `${who} cannot be negative (${fmtEng(v, f.unit || "")})` });
    }));
    return out;
  }
  function soundCircuit(d) {
    const obj = x => !!x && typeof x === "object" && !Array.isArray(x), num = v => typeof v === "number" && Number.isFinite(v);
    if (!obj(d) || !Array.isArray(d.comps) || !Array.isArray(d.wires)) throw new Error("not a Tube Amp CAD file");
    const ids = new Set(), free = (o, p) => { while (typeof o.id !== "string" || !o.id || ids.has(o.id)) o.id = newId(p); ids.add(o.id); };
    d.comps.forEach((c, i) => {
      if (!obj(c)) throw new Error(`the file is damaged: part ${i + 1} cannot be read`);
      if (typeof c.type !== "string" || !Object.hasOwn(LIB, c.type)) throw new Error("unknown part " + c.type);
      if (!num(c.x) || !num(c.y)) throw new Error(`the file is damaged: ${c.label || LIB[c.type].name} has no place on the sheet`);
      c.rot = num(c.rot) ? Math.round(c.rot) & 3 : 0;
      if (c.label === undefined || c.label === null) c.label = "";
      c.params = Object.assign({}, LIB[c.type].defaults, c.params);
      // a value written as text ("4.7k", "4700"): the number it stands for; what is none stays, and is named (badValues)
      (LIB[c.type].fields || []).forEach(f => { const v = c.params[f.key]; if (isValueField(f) && typeof v === "string" && v.trim()) { const n = parseEng(v); if (Number.isFinite(n)) c.params[f.key] = n; } });
      free(c, "c");
    });
    d.wires.forEach((w, i) => { if (!obj(w) || ![w.x1, w.y1, w.x2, w.y2].every(num)) throw new Error(`the file is damaged: wire ${i + 1} cannot be read`); });
    // the editor's wires run along the grid: a slanted one becomes the two sides of its corner
    d.wires = d.wires.flatMap(w => (w.x1 === w.x2 || w.y1 === w.y2 ? [w] : [{ ...w, y2: w.y1 }, { ...w, id: undefined, x1: w.x2 }]));
    d.wires.forEach(w => free(w, "w"));
  }
  function loadCircuit(d) {
    soundCircuit(d);
    S.comps = d.comps; S.wires = d.wires;
    blocks.load(d);
    normalizeWires();
    S.topo = null;
    transient.reset();   // the last circuit's run, traces and decoders do not belong to this one
  }
  // a circuit file's text onto the sheet (File ▾ → Open…, Recent files); false when it is not a circuit
  function openText(text, name, handle) {
    try {
      const d = JSON.parse(text); soundCircuit(d);
      if (Array.isArray(d.tubes) && window.SpiceModel) { d.tubes.forEach(t => { try { SpiceModel.add(t); } catch (e) { setStatus("warn", e.message); } }); buildPalette(); }
      loadCircuit(d);
      if (revisions) revisions.detach();
      storeBoard(d.board || null);
      S.sel.comps.clear(); S.sel.wires.clear();
      setCurFile(handle, name);
      if (revisions && d.revLink) revisions.relink(d.revLink);   // a file saved from a revision: its chip comes back
      commit(); convertDesignators(d); fitOpened(); markClean();
      sendBoardNetlist(true);                 // an open board window switches to this file's board
      const lost = window.BoardCore ? BoardCore.leftOut(d.board) : "";
      if (lost) setStatus("warn", `Opened ${name || "the file"}, but its board is damaged. Left out: ${lost}`, null, 8000);
      return true;
    } catch (err) { setStatus("error", `Could not open ${name || "file"}: ` + (err instanceof SyntaxError ? "not a Tube Amp CAD file, or damaged" : err.message), null, 5000); return false; }
  }
  function openFile(file, handle) {
    if (isKicadFile(file.name)) { openKicad([file]); return; }      // a KiCad schematic or board, or a ZIP of a project
    if (isLtspiceFile(file.name)) { openLtspice([file]); return; }  // an LTspice schematic
    const rd = new FileReader();
    rd.onload = () => { if (openText(rd.result, file.name, handle)) recent.addFile(file.name, handle || null, rd.result); };
    rd.readAsText(file);
  }
  // Open: with the File System Access API the handle is kept, so Save can write the file back
  async function openDialog() {
    if (typeof window.showOpenFilePicker !== "function") { document.getElementById("file-input").click(); return; }
    let hs;
    try { hs = await window.showOpenFilePicker({ types: JSON_TYPES, multiple: true }); }
    catch (err) { if (err.name !== "AbortError") setStatus("error", "Open: " + err.message); return; }
    try {
      // KiCad files picked here (under "All files"): the project's files together
      const files = await Promise.all(hs.map(h => h.getFile()));
      if (files.some(f => isKicadFile(f.name))) openKicad(files); else if (files.some(f => isLtspiceFile(f.name))) openLtspice(files); else openFile(files[0], hs[0]);
    } catch (err) { setStatus("error", "Could not open file: " + err.message); }
  }

  // a time waveform (sim-engine srcAt) as SPICE writes it: PULSE, SIN, EXP, SFFM or PWL
  function twText(w) {
    const g = v => +(+v || 0).toPrecision(7);
    switch (w.type) {
      case "pulse": return `PULSE(${g(w.v1)} ${g(w.v2)} ${g(w.td)} ${g(w.tr) || 1e-12} ${g(w.tf) || 1e-12} ${w.pw > 0 ? g(w.pw) : 1e30} ${w.per > 0 ? g(w.per) : 1e30})`;
      case "sin": return `SIN(${g(w.vo)} ${g(w.va)} ${g(w.freq)} ${g(w.td)} ${g(w.theta)} ${g(w.phase)})`;
      case "exp": return `EXP(${g(w.v1)} ${g(w.v2)} ${g(w.td1)} ${g(w.tau1) || 1e-12} ${w.td2 !== undefined ? g(w.td2) : 1e30} ${g(w.tau2) || 1e-12})`;
      case "sffm": return `SFFM(${g(w.vo)} ${g(w.va)} ${g(w.fc)} ${g(w.mdi)} ${g(w.fs)})`;
      case "pwl": return `PWL(${w.pts.map(g).join(" ")})${w.r >= 0 ? ` r=${g(w.r)}` : ""}`;
    }
    return "";
  }
  // A circuit with microcontroller boards, exported to SPICE: where the pins' drive is taken from ("" with no board)
  function spiceBoards() {
    if (!S.comps.some(c => c.type === "mcu")) return "";
    const T = S.tran, tr = T && T.result && T.result.ok && !T.result.live && T.result.mcu && Object.values(T.result.mcu).some(m => m.drive);
    if (tr && !T.stale) return `SPICE cannot run a sketch: each board's pins are written as they were in the last transient run (${fmtEng(T.result.tStop, "s")}). Run the netlist over the same time.`;
    if (tr) return "SPICE cannot run a sketch, and the circuit has changed since the last transient run: each board's pins are written as they are after setup(). For what loop() does, run Analyze ▾ Transient again, then export.";
    if (S.sim.result && S.sim.result.mcu) return "SPICE cannot run a sketch: each board's pins are written as they are after setup(). For what loop() does, run Analyze ▾ Transient first, then export.";
    return "SPICE cannot run a sketch, and nothing is simulated yet: each board's pins are written as inputs. Simulate, or run Analyze ▾ Transient, then export.";
  }
  // the nets are N1, N2 …; a maker's model of that name (BSIM cards are often N1 and P1) would read as
  // the node in ngspice, so the nets then take the next prefix free of every model and subcircuit name
  function spiceNetlist(prefix) {
    const P = prefix || "N", nl = buildNetlist();
    const nn = n => (n === 0 ? "0" : P + n);
    const lines = ["* Tube Amp CAD export — " + new Date().toISOString().slice(0, 10), "* Koren tube models as behavioural sources (LTspice and ngspice syntax)"];
    const models = new Set(), spiceTexts = [];
    let edgeStep = Infinity;   // the largest step a board's pin edges let ngspice take (McuBoards.spice)
    // the boards: their pins as in the last transient run (unless the circuit changed since), else as after setup()
    const boards = new Set(nl.elements.filter(e => e.kind === "MCU").map(e => e.id));
    const portZ = new Set(nl.elements.filter(e => e.port > 0 && e.zid).map(e => e.zid));
    const TRN = S.tran && S.tran.result && S.tran.result.ok && !S.tran.stale && !S.tran.result.live && S.tran.result.mcu && boards.size ? S.tran : null;
    nl.elements.forEach(e => {
      if (e.xref) {
        // a SPICE part: one line, and its model as it came (once per model)
        const x = e.xref, xc = S.comps.find(c => c.id === x.id), xid = x.id.replace(/[^A-Za-z0-9_]/g, "_"), xn = x.nodes.map(nn), key = "SPICE:" + x.sub.toLowerCase();
        const text = (xc && xc.params.text || "").replace(/^\s*\.end\s*$/gim, "").trim();
        if (!models.has(key)) { models.add(key); spiceTexts.push(`* ${xc ? xc.label + ": " : ""}the model of ${x.sub}, as it came`, text); }
        if (x.kind === "subckt") lines.push(`X${xid} ${xn.join(" ")} ${x.sub}`);
        else {
          // a lone transistor at another temperature, or self-heated (at its simulated junction temperature)
          const q = (x.kind === "npn" || x.kind === "pnp") && nl.elements.find(o => o.kind === "BJT" && o.id === x.id + "#q1");
          const tq = q && q.therm && S.sim.result && S.sim.result.tj && S.sim.result.tj[q.id] !== undefined ? S.sim.result.tj[q.id] : q && q.temp !== undefined ? q.temp : undefined;
          if (q && q.therm && tq !== undefined) lines.push(`* ${xid}: self-heated, at the ${+tq.toFixed(1)} C junction temperature it was simulated at`);
          lines.push(`${{ d: "D", npn: "Q", pnp: "Q", njf: "J", pjf: "J" }[x.kind] || "M"}${xid} ${xn.join(" ")}${/mos$/.test(x.kind) ? " " + xn[2] : ""} ${x.sub}${tq !== undefined && Math.abs(tq - 25) > 1e-9 ? ` temp=${+((tq + 273.15) * 300.15 / 298.15 - 273.15).toFixed(2)}` : ""}`);
        }
        x.open.forEach((k, i) => lines.push(`R${xid}_open${i} ${nn(k)} 0 1e9`));
      }
      // inside a part that goes out as a subcircuit (a 555's divider); a board's own parts (its USB supply,
      // regulators, pull-ups, protection diodes) go out as they are, beside its pins
      if (e.internal && !boards.has(String(e.id).split("#")[0])) return;
      // an RF port's Z0 is inside ngspice's port source (below)
      if (portZ.has(e.id)) return;
      const id = (e.id || "X").replace(/[^A-Za-z0-9_]/g, "_");
      const nd = (e.nodes || []).map(nn);
      switch (e.kind) {
        case "R": {
          // an inrush limiter at the resistance it settled at (cold before a simulation)
          const hot = e.ntc && S.sim.result && S.sim.result.ntc && S.sim.result.ntc[e.id];
          if (e.ntc) lines.push(e.ntc.n < 0 ? `* ${id}: lamp filament, ${hot ? "at its resistance as simulated" : "at its rated (hot) resistance"} (${+e.ntc.r25.toPrecision(3)} ohm cold)` : `* ${id}: NTC inrush limiter, ${hot ? "self-heated as simulated" : "cold"} (${e.ntc.r25} ohm at 25 C)`);
          lines.push(`R${id} ${nd[0]} ${nd[1]} ${hot ? +hot.r.toPrecision(4) : e.r}`);
          break;
        }
        case "C": lines.push(`C${id} ${nd[0]} ${nd[1]} ${e.c}`); break;
        case "L": lines.push(`L${id} ${nd[0]} ${nd[1]} ${e.l}`); break;
        // a Touchstone block: SPICE has no such element; its ports are left open (1 GΩ to the reference), as at DC here
        case "SPAR": {
          const xc = S.comps.find(c => c.id === e.id);
          lines.push(`* ${id}: S-parameter block${xc && xc.params.file ? " (" + xc.params.file + ")" : ""}, not written: SPICE has no Touchstone element; its ports are left open`);
          nd.slice(0, -1).forEach((n, i) => lines.push(`R${id}_open${i + 1} ${n} ${nd[nd.length - 1]} 1e9`));
          break;
        }
        case "V": lines.push(`V${id} ${nd[0]} ${nd[1]} DC ${e.v}${e.tw ? " " + twText(e.tw) : ""}`); break;
        case "I": lines.push(`I${id} ${nd[0]} ${nd[1]} DC ${e.i}${e.tw ? " " + twText(e.tw) : ""}`); break;
        case "E": lines.push(`E${id} ${nd.join(" ")} ${e.gain}`); break;
        case "G": lines.push(`G${id} ${nd.join(" ")} ${e.gm}`); break;
        case "GLOW": {
          // no glow discharge in SPICE: lit, the simulator's own curve (vm plus r per ampere, eased
          // over 50 mV) one way only, dark the other way (it neither strikes nor goes out here)
          const m = e.model, x = `(V(${nd[0]},${nd[1]})-${m.vm})/0.05`;
          lines.push(`* ${id}: glow discharge, lit (maintains ${m.vm} V, strikes at ${m.vs} V, out below ${m.iext * 1000} mA: not in this model)`);
          lines.push(`B${id} ${nd[0]} ${nd[1]} I=V(${nd[0]},${nd[1]})/1e10+${+(0.05 / m.r).toPrecision(6)}*(max(${x},0)+ln(1+exp(-abs(${x}))))`);
          break;
        }
        case "RELAY": {
          // the contacts as voltage-controlled switches with the relay's hysteresis, on its armature: a
          // node that follows |coil current × R| up at once and down with the release time constant
          // (a 1 F capacitor charged fast and discharged through tau), as the engine's ARM does
          const m = e.model, vt = (m.von + m.voff) / 2, vh = (m.von - m.voff) / 2, arm = `${id}_arm`, u = `abs(V(${nd[0]},${nd[1]}))`;
          lines.push(`* ${id}: relay contacts, pulled in above ${m.von} V across the coil's resistance, released below ${m.voff} V` + (m.tau ? `, the armature letting go with tau ${+m.tau.toPrecision(4)} s` : ""));
          let cp = nd[0], cn = nd[1];
          if (m.tau) {
            lines.push(`B${arm} 0 ${arm} I=1e6*max(${u}-V(${arm}),0)+(${u}-V(${arm}))/${+m.tau.toPrecision(6)}`, `C${arm} ${arm} 0 1`, `R${arm} ${arm} 0 1e12`);
            cp = arm; cn = "0";
          }
          if (!models.has("SRELAY_" + id)) { models.add("SRELAY_" + id); lines.push(`.model SNO_${id} SW(VT=${vt} VH=${vh} RON=${m.ron} ROFF=${m.roff})`, `.model SNC_${id} SW(VT=${-vt} VH=${vh} RON=${m.ron} ROFF=${m.roff})`); }
          for (let p = 2, k = 1; p + 2 < nd.length; p += 3, k++) lines.push(`S${id}_${k}NO ${nd[p]} ${nd[p + 2]} ${cp} ${cn} SNO_${id}`, `S${id}_${k}NC ${nd[p]} ${nd[p + 1]} ${cn} ${cp} SNC_${id}`);
          break;
        }
        case "LDR": {
          // no light in SPICE: the cell at the resistance it settled at (dark before a simulation)
          const d = S.sim.result && S.sim.result.dc && (S.sim.result.dc.devices[e.id] || {}).main, r = d && d.r ? +d.r.toPrecision(4) : e.model.rdark;
          lines.push(`* ${id}: vactrol cell, ${d ? "at its simulated resistance" : "dark"} (it follows the LED's light, not modelled here)`, `R${id} ${nd[0]} ${nd[1]} ${r}`);
          break;
        }
        // a sine as SPICE's SIN with its phase (the mains start at the peak); a square or a triangle
        // as the simulator makes it (a triangle, the square clipped from it with 1 % edges), phase too
        case "VSRC": {
          // an RF port: ngspice's port source (its Z0 inside it, for .sp; LTspice: drop portnum … z0 … and put a Z0 resistor in series)
          if (e.port > 0 && e.pnodes) { lines.push(`V${id} ${nn(e.pnodes[0])} ${nn(e.pnodes[1])} DC 0 SIN(0 ${e.amp} ${e.freq || 0}) AC 1 portnum ${e.port} z0 ${e.z0}`); break; }
          // a pulse, PWL, exponential or FM generator: SPICE's own source, from its value at 0
          if (e.tw) { lines.push(`V${id} ${nd[0]} ${nd[1]} DC ${+(+e.dcValue || 0).toPrecision(6)} ${twText(e.tw)}`); break; }
          const ph = +e.phase || 0, w = `(2*pi*${e.freq}*time+${+(ph * Math.PI / 180).toPrecision(9)})`, tri = `(2/pi)*asin(sin(${w}))`;
          if (e.wave === "square" || e.wave === "triangle") lines.push(`B${id} ${nd[0]} ${nd[1]} V=${e.offset || 0}+${e.amp}*${e.wave === "square" ? `max(-1,min(1,50*${tri}))` : tri}`);
          // DC: the operating point the engine starts from (SPICE would take the sine's t = 0 value, and a
        // mains source starting at its peak would then drive tens of amps of DC through a primary)
        else lines.push(`V${id} ${nd[0]} ${nd[1]} DC ${e.dcValue !== undefined ? +e.dcValue.toPrecision(6) : e.offset || 0} SIN(${e.offset || 0} ${e.amp} ${e.freq}${ph ? ` 0 0 ${ph}` : ""})`);
          break;
        }
        case "D": lines.push(`D${id} ${nd[0]} ${nd[1]} DMOD_${id}`); lines.push(`.model DMOD_${id} D(Is=${e.is} N=${e.n}${e.tt ? ` TT=${e.tt}` : ""}${e.cj ? ` CJO=${e.cj} M=0` : ""})`); break;
        case "BJT": {
          const m = e.model, mn = `Q${m.pol > 0 ? "N" : "P"}_${(S.comps.find(c => c.id === e.id) || { params: {} }).params.model || id}`.replace(/[^A-Za-z0-9_]/g, "_");
          lines.push(`Q${id} ${nd.join(" ")} ${mn}`);
          // the model's data with SPICE's temperature terms, the part's temperature on the instance. The
          // simulator's kT/q at 25 °C (25.85 mV) is SPICE's at its nominal 27 °C, so the data go out at
          // TNOM=27 and a temperature on that scale (ngspice runs at 27 °C unless told otherwise)
          const m0 = CadLib.BJTS[(S.comps.find(c => c.id === e.id) || { params: {} }).params.model] || m;
          // a self-heated part: the junction temperature it was simulated at (SPICE's BJT does not heat itself)
          const tjSim = e.therm && S.sim.result && S.sim.result.tj ? S.sim.result.tj[e.id] : undefined, tE = tjSim !== undefined ? tjSim : m.t;
          if (tjSim !== undefined) lines.splice(lines.length - 1, 0, `* ${id}: self-heated, at the ${+tjSim.toFixed(1)} C junction temperature it was simulated at`);
          if (tE !== undefined && Math.abs(tE - 25) > 1e-9) lines[lines.length - 1] += ` temp=${+((tE + 273.15) * 300.15 / 298.15 - 273.15).toFixed(2)}`;
          if (!models.has(mn)) { models.add(mn); lines.push(`.model ${mn} ${m.pol > 0 ? "NPN" : "PNP"}(IS=${m0.is} BF=${m0.bf} BR=${m0.br || 1} NF=${m.nf || 1} VAF=${m.vaf} IKF=${m.ikf} EG=${m.ge ? 0.67 : 1.11} XTI=3 XTB=1.5 TNOM=27)`); }
          // germanium leakage, collector to base: ICBO at this temperature, saturating as in the simulator
          if (m.icbo) {
            const [hi, lo] = m.pol > 0 ? [nd[0], nd[1]] : [nd[1], nd[0]], vbc = `V(${lo},${hi})`, vt = +m.vt.toPrecision(5);   // junction voltage, B–C for NPN, C–B for PNP
            lines.push(`B${id}_LK ${hi} ${lo} I=${m.icbo.toExponential(3)}*(${vbc}<0 ? 1-exp(${vbc}/${vt}) : -${vbc}/${vt})`);
          }
          break;
        }
        case "MOS": {
          const m = e.model, pm = (S.comps.find(c => c.id === e.id) || { params: {} }).params.model || id;
          if (m.jf) {
            // a JFET: SPICE's own (its gate junctions inside it); PJF takes VTO with the N-channel sign
            const mn = `J${m.pol > 0 ? "N" : "P"}_${pm}`.replace(/[^A-Za-z0-9_]/g, "_");
            lines.push(`J${id} ${nd[0]} ${nd[1]} ${nd[2]} ${mn}`);
            if (!models.has(mn)) { models.add(mn); lines.push(`.model ${mn} ${m.pol > 0 ? "NJF" : "PJF"}(VTO=${-Math.abs(m.vto)} BETA=${m.jf.beta} LAMBDA=${m.lambda || 0} IS=${m.jf.is})`); }
            break;
          }
          const mn = `M${m.pol > 0 ? "N" : "P"}_${pm}`.replace(/[^A-Za-z0-9_]/g, "_");
          lines.push(`M${id} ${nd[0]} ${nd[1]} ${nd[2]} ${nd[2]} ${mn}`);
          if (!models.has(mn)) { models.add(mn); lines.push(`.model ${mn} ${m.pol > 0 ? "NMOS" : "PMOS"}(LEVEL=1 VTO=${m.vto} KP=${m.kp} LAMBDA=${m.lambda || 0})`); }
          break;
        }
        // a 555 by its pins 1-8 (GND TRIG OUT RESET CV THR DIS VCC): the engine's own NE555 as a behavioural
        // subcircuit (a maker's macro model with the same pin order can take its place)
        case "TIMER555":
          if (!models.has("NE555_SIM")) { models.add("NE555_SIM"); lines.push("* NE555_SIM: the simulator's NE555 (pins GND TRIG OUT RESET CV THR DIS VCC); a maker's NE555 model with these pins can replace it", ...TubeSimEngine.Spice.timer555("NE555_SIM")); }
          lines.push(`X${id} ${nd.slice(0, 8).join(" ")} NE555_SIM`);
          break;
        case "REG": case "SHUNT": {
          const pm = (S.comps.find(c => c.id === e.id) || { params: {} }).params.model || id, name = `${e.kind}_${pm}`.replace(/[^A-Za-z0-9_]/g, "_");
          if (!models.has(name)) { models.add(name); lines.push(...TubeSimEngine.Spice[e.kind === "REG" ? "reg" : "shunt"](e.model, name)); }
          lines.push(`X${id} ${nd.join(" ")} ${name}`);
          break;
        }
        // a class-D IC's half bridge: averaged (the switching is the Transient tab's own)
        case "CLASSD": {
          const pm = (S.comps.find(c => c.id === String(e.id).split("#")[0]) || { params: {} }).params.model || id, name = `CLASSD_${pm}_${e.part || "p"}_${Math.round(e.model.g * 1000)}`.replace(/[^A-Za-z0-9_]/g, "_");
          if (!models.has(name)) { models.add(name); lines.push(...TubeSimEngine.Spice.classd(e.model, name)); }
          lines.push(`X${id} ${nd.join(" ")} ${name}`);
          break;
        }
        case "OPAMP": {
          const pm = (S.comps.find(c => c.id === e.id) || { params: {} }).params.model || id, name = `OPAMP_${pm}`.replace(/[^A-Za-z0-9_]/g, "_");
          if (!models.has(name)) { models.add(name); lines.push(...TubeSimEngine.Spice.opamp(e.model, name)); }
          lines.push(`X${id} ${nd.join(" ")} ${name}`);
          break;
        }
        // a behavioural source a part is built with (an OTA, a VCA, a bar-graph driver): its expression
        // written out, V(a,b) by node and I() of the 0 V sources it reads
        case "B": {
          if (!e.ast) break;
          const ctl = (e.ctl || []).map(c => "V" + c.replace(/[^A-Za-z0-9_]/g, "_"));
          const tx = t => {
            switch (t.k) {
              case "n": return String(+t.v);
              case "v": return `(V(${nd[t.a]})-V(${nd[t.b]}))`;
              case "i": return `I(${ctl[t.n]})`;
              case "u": return `(${t.op}${tx(t.x)})`;
              case "b": return t.op === "**" ? `pwr(${tx(t.a)},${tx(t.b)})` : `(${tx(t.a)}${t.op}${tx(t.b)})`;
              case "?": return `(${tx(t.c)}?${tx(t.a)}:${tx(t.b)})`;
              case "f": return `${t.s}(${t.args.map(tx).join(",")})`;
            }
            return "0";
          };
          lines.push(`B${id} ${nd[0]} ${nd[1]} ${e.out === "v" ? "V" : "I"}=${tx(e.ast)}`);
          break;
        }
        // a logic IC's unit: an XSPICE subcircuit per type (ngspice's code models; LTspice has none),
        // its pins found from the pin elements the part was built of
        case "DIG": {
          const xc = S.comps.find(c => c.id === e.id);
          if (xc && xc.type === "encoder") { lines.push(`* ${id}: a rotary encoder. It turns in Tube Amp CAD's own simulator only: here its contacts are left open`); break; }
          if (xc && xc.type === "irrecv") { lines.push(`* ${id}: an infrared receiver (${xc.params.model}). It receives in Tube Amp CAD's own simulator only: here its output rests high through its pull-up`); break; }
          if (xc && xc.type === "servo") { lines.push(`* ${id}: a servo (${xc.params.model}). It moves in Tube Amp CAD's own simulator only: here its rest current stays, its motor is left out`); break; }
          if (!xc || xc.type !== "logic") { lines.push(`* ${id}: logic not exported`); break; }
          const pm = xc.params.model, name = `LOGIC_${pm}`.replace(/[^A-Za-z0-9_]/g, "_"), m = CadLib.LOGIC_ICS[pm] || {}, { ins, outs } = CadLib.logicPinIds(m), at = k => nl.elements.find(o => o.id === e.id + k);
          if (!models.has(name)) { models.add(name); lines.push(...CadLib.logicSpice(pm, name)); }
          const first = at("#in" + ins[0]);
          lines.push(`X${id} ${ins.map(k => nn(at("#in" + k).nodes[0])).join(" ")} ${outs.map(k => nn(at("#ro" + k).nodes[1])).join(" ")} ${nn(first.nodes[2])} ${nn(first.nodes[1])} ${name}`);
          break;
        }
        // a logic source: its clock as a PULSE, its bits as a PWL, at the levels
        case "DAC": {
          const gen = nl.elements.find(o => o.kind === "DIG" && o.out && o.out[0] === e.in), p = e.p, g = v => +(+v).toPrecision(7), tr = p.trise || 1e-12;
          if (p.sw) break;   // a contact the logic moves (an encoder's, a servo's motor): said with its part
          if (!gen || (gen.type !== "clock" && gen.type !== "pattern")) { lines.push(`* ${id}: logic output not exported`); break; }
          if (gen.type === "clock") {
            const gp = gen.p;
            lines.push(`V${id} ${nd[0]} ${nd[1]} ${twText({ type: "pulse", v1: p.lo, v2: p.hi, td: gp.delay || 0, tr, tf: tr, pw: gp.period * (gp.duty || 0.5) - tr, per: gp.period })}`);
          } else {
            // two points at each bit's edge (its ramp), the first bit again at the end when it repeats
            const gp = gen.p, lv = b => (b === "1" ? p.hi : b === "0" ? p.lo : (p.lo + p.hi) / 2), bits = gp.bits.split("").concat(gp.repeat ? [gp.bits[0]] : []), t0 = gp.delay || 0, pts = [0, g(p.lo)];
            let last = p.lo;
            bits.forEach((b, k) => { const t = t0 + k * gp.tbit; pts.push(g(t), g(last), g(t + tr), g(lv(b))); last = lv(b); });
            lines.push(`V${id} ${nd[0]} ${nd[1]} PWL(${pts.join(" ")})${gp.repeat ? ` r=${g(t0 + tr)}` : ""}`);
          }
          break;
        }
        case "VDIODE": lines.push(`B${id}${e.part || ""} ${nd[0]} ${nd[1]} I=${e.perveance}*pwr(max(V(${nd[0]},${nd[1]}),0),1.5)`); break;
        case "XFMR": {
          // each winding's leakage on top of its share of the magnetising inductance, so the
          // coupling is below 1 by the leakage; a saturating core goes out linear (its slope at zero)
          const AL = e.lp / Math.pow(e.primaryTurns, 2), names = [], Ls = e.windings.map(w => AL * w.turns * w.turns + (w.leak || 0));
          if (e.sat) lines.push(`* ${id}: core saturation${e.sat.hys ? " and hysteresis" : ""} not exported (linear core)`);
          e.windings.forEach((w, j) => { const n = `L${id}_${j}`; names.push(n); lines.push(`${n} ${nn(w.a)} ${nn(w.b)} ${Ls[j]}`); });
          // the coupling pair by pair: ngspice's K takes two inductors only
          names.forEach((a, j) => names.slice(j + 1).forEach((b, k) => {
            const q = j + k + 1, kk = AL * e.windings[j].turns * e.windings[q].turns * e.k / Math.sqrt(Ls[j] * Ls[q]);
            lines.push(`K${id}_${j}_${q} ${a} ${b} ${+Math.min(kk, 0.999999).toPrecision(9)}`);
          }));
          break;
        }
        case "DISP":
          if (e.chip === "MOTOR") { lines.push(`* ${id}: a DC motor${e.opt && e.opt.pot ? " turning a potentiometer: the wiper stays where it starts here; it moves in Tube Amp CAD's own simulator only" : ". Its winding, inertia (a capacitor) and friction are the elements beside this line"}`); break; }
          if (e.chip === "FAN") { lines.push(`* ${id}: a fan with its driver inside. Its speed, current and tach run in Tube Amp CAD's own simulator only: here its pins keep only their leakage (and the PWM pull-up)`); break; }
          if (e.chip === "BLDC") { lines.push(`* ${id}: a brushless motor. Its windings stay as resistors and inductors; its back-EMF, rotor and Hall sensors run in Tube Amp CAD's own simulator only`); break; }
          if (e.chip === "ACMOTOR") { lines.push(`* ${id}: an AC motor. Its windings stay as resistors and inductors; its rotor runs in Tube Amp CAD's own simulator only`); break; }
          if (e.chip === "SOLENOID") { lines.push(`* ${id}: a solenoid. Its coil stays as a resistor and an inductor; its plunger moves in Tube Amp CAD's own simulator only`); break; }
          if (e.chip === "L298N") { lines.push(`* ${id}: an L298N bridge module. Its bridges switch in Tube Amp CAD's own simulator only: here its outputs are open`); break; }
          if (e.chip === "MDRV") { lines.push(`* ${id}: a motor driver IC. Its bridges switch in Tube Amp CAD's own simulator only: here its outputs are open and its inputs keep their pull-downs`); break; }
          if (e.chip === "STEPPER") { lines.push(`* ${id}: a stepper motor. Its coils stay as resistors; its rotor turns in Tube Amp CAD's own simulator only`); break; }
          if (e.chip === "DRV10983") { lines.push(`* ${id}: a DRV10983 sensorless BLDC driver. It drives its motor in Tube Amp CAD's own simulator only: here its outputs are open and its pins keep their leaks`); break; }
          if (e.chip === "A4988" || e.chip === "DRV8825" || e.chip === "TMC2208" || e.chip === "TMC2209") { lines.push(`* ${id}: a ${e.chip} stepper driver module. It steps in Tube Amp CAD's own simulator only: here its pins keep only their pull resistors`); break; }
          if (e.chip) { lines.push(`* ${id}: ${e.chip}. It runs in Tube Amp CAD's own simulator only (its bus, and what it then does to the circuit): here its pins keep only their leakage`); break; }
          lines.push(`* ${id}: a display module (${e.model}). Its controller runs in Tube Amp CAD's own simulator only: here its pull-ups, backlight and supply stay, its logic is left out`);
          break;
        case "MCU":
        {
          const tr = TRN && TRN.result.mcu[e.id], op = S.sim.result && S.sim.result.mcu && S.sim.result.mcu[e.id];
          const sp = McuBoards.spice(e, { id, nn, drive: tr && tr.drive, full: tr && tr.driveFull, pins: op && op.pins, tStop: TRN ? TRN.result.tStop : 0 });
          lines.push(...sp.lines); edgeStep = Math.min(edgeStep, sp.maxStep);
          break;
        }
        case "TRIODE": case "PENTODE": {
          if (e.model.spice) {
            // an imported model goes out as it came in; its pins wired by their roles
            const sp = e.model.spice, tri = e.kind === "TRIODE", at = { A: nd[0], G: nd[1], G2: tri ? nd[0] : nd[2], K: nd[tri ? 2 : 3] };
            if (!models.has("spice:" + sp.sub)) { models.add("spice:" + sp.sub); lines.push(`* imported model ${sp.sub}`, ...sp.text.trim().split("\n")); }
            lines.push(`X${id} ${sp.roles.map(r => at[r] !== undefined ? at[r] : at.K).join(" ")} ${sp.sub}`);
          } else if (e.kind === "TRIODE") {
            const m = e.model, p = (S.comps.find(c => c.id === e.id) || {}).params, name = `TRIODE_${(p.tube || p.model).replace(/[^A-Za-z0-9]/g, "_")}`;
            if (!models.has(name)) { const x = TubeSimEngine.Spice.triode(m); models.add(name); lines.push(`.subckt ${name} A G K`, `Bp A K I=${x.plate}`, `Bg G K I=${x.grid}`, `.ends`); }
            lines.push(`X${id} ${nd.join(" ")} ${name}`);
          } else {
            const m = e.model, name = `PENTODE_${(S.comps.find(c => c.id === e.id) || {}).params.tube.replace(/[^A-Za-z0-9]/g, "_")}`;
            if (!models.has(name)) { const x = TubeSimEngine.Spice.pentode(m); models.add(name); lines.push(`.subckt ${name} A G1 G2 K`, `Bp A K I=${x.plate}`, `Bs G2 K I=${x.screen}`, `Bg G1 K I=${x.grid}`, `.ends`); }
            lines.push(`X${id} ${nd.join(" ")} ${name}`);
          }
          break;
        }
      }
    });
    lines.push(...spiceTexts);
    // a 555's output switches in nanoseconds: under the trapezoidal rule its node rings from step to
    // step (tens of volts in a sample), so the run integrates by Gear's method
    if (models.has("NE555_SIM")) lines.push("* the 555 switches fast: Gear integration, as the trapezoidal rule rings on its output", ".options method=gear");
    // logic (XSPICE, ngspice only): a gate in a loop (an RC oscillator) has no operating point, and
    // ngspice's would give up on it, so the run starts from zero as the CAD's power-on does
    const logic = [...models].some(k => /^LOGIC_/.test(k));
    if (logic) lines.push("* logic ICs as XSPICE code models (ngspice; LTspice does not read A devices); the run starts from zero (uic): an oscillator has no operating point");
    const f = signalFreq() || 1000;
    // the print step also as the time step: ngspice refuses a time step of 0 (LTspice takes it)
    const step = (1 / f / 200).toPrecision(3);
    if (TRN) {
      // the boards' pins are written over the last transient run: the same span, started the same way
      const r = TRN.result, ran = TRN.ran || {}, n = Math.max(r.points || 0, 1000), ic = Object.keys(ran.ic || {}).filter(k => +k > 0);
      if (ran.script) lines.push("* the run was a test script: what it did to the circuit on the way (a button pressed, a knob turned) is not in this netlist");
      if (ic.length) lines.push(".ic " + ic.map(k => `V(${nn(+k)})=${+ran.ic[k]}`).join(" "));
      const hmax = Math.min(r.maxStep > 0 ? r.maxStep : r.tStop / n, edgeStep);
      lines.push("* the largest step is short enough for ngspice to keep every edge of the pins (it drops a PWL corner closer to the last than 5e-5 of that step)");
      lines.push(`.tran ${Math.min(r.tStop / n, hmax).toPrecision(3)} ${+r.tStop.toPrecision(9)} 0 ${hmax.toPrecision(3)}${logic || ran.uic ? " uic" : ""}`, ".end");
    } else { const h = Math.min(+step, edgeStep).toPrecision(3); lines.push(`.tran ${h} ${(20 / f).toPrecision(3)} ${(10 / f).toPrecision(3)} ${h}${logic ? " uic" : ""}`, ".end"); }
    const text = lines.join("\n"), names = new Set([...text.matchAll(/^\s*\.(?:model|subckt)\s+(\S+)/gim)].map(m => m[1].toUpperCase()));
    const clash = [...names].some(k => k.startsWith(P) && /^\d+$/.test(k.slice(P.length)));
    if (clash && P.length < 6) return spiceNetlist({ N: "NET", NET: "NODE", NODE: "NN_" }[P] || P + "_");
    return text;
  }

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  function bind(id, fn) { const el = document.getElementById(id); if (el) el.addEventListener("click", fn); }
  function init() {
    canvas = document.getElementById("cad");
    ctx = canvas.getContext("2d");
    dpr = window.devicePixelRatio || 1;
    canvas.tabIndex = 0;
    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("dblclick", onDblClick);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    // fingers on a phone or tablet: one drags the view (or the part under it), two pinch to zoom, a tap clicks (cad-touch.js)
    if (window.CadTouch) CadTouch({
      canvas, down: onMouseDown, move: onMouseMove, up: onMouseUp, dbl: onDblClick, gesture,
      stagePos: (x, y) => { const r = canvas.parentElement.getBoundingClientRect(); return { sx: x - r.left, sy: y - r.top }; },
      hit: (x, y) => { if (S.tool !== "select" || S.placing) return false; const r = canvas.parentElement.getBoundingClientRect(), w = toWorld(x - r.left, y - r.top); return !!(hitComp(w.x, w.y) || hitWire(w.x, w.y)); },
      pan: (dx, dy) => { S.view.ox += dx; S.view.oy += dy; render(); },
      zoomAt
    });
    canvas.addEventListener("contextmenu", e => e.preventDefault());
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", render);
    // palette and inspector widths: drag the edges (double-click resets)
    Panels.columns(document.querySelector("main"), { key: "cad", minViewport: 900, minCenter: 360,
      cols: [{ index: 0, side: "left", def: 240, min: 170, max: 480 }, { index: 2, side: "right", def: 280, min: 200, max: 700 }],
      template: w => `${w[0]}px minmax(0, 1fr) ${w[1]}px` });

    buildPalette();
    cmds.menuItems(document.querySelector("#edit-menu .menu-list"), ["undo", "redo", null, "rotate", "mirror", "duplicate", "delete", null, "copy", "paste", "select-all", "find", null, "block-make", "block-update", "blocks", null, "sheet-make", "sheet-up", null, "add-part", "renumber"]);
    blocks.init();
    // the version under the name: "?v=3.72.0" is stamped by npm run package, the source says "dev"
    const ver = (VERSION.match(/[?&]v=([^&]+)/) || [])[1];
    if (ver) { const v = ver === "dev" ? "dev" : "v" + ver; document.getElementById("app-version").textContent = v; document.getElementById("status-ver").textContent = v; document.querySelector(".brand").title = "Tube Amp CAD " + ver; }
    // toolbar menus (File, Edit, View, Windows) and the state of their ticks and switches
    UiKit.menus(document.querySelector("header"));
    bind("btn-new", () => openSheetDialog("new"));
    bind("btn-close-project", () => closeProject());
    bind("btn-add-sheet", () => openSheetDialog("add"));
    bindHScroll();
    document.getElementById("sheet-nav").addEventListener("change", e => { const f = S.comps.find(c => c.id === e.target.value); if (f) fitSheet(f); else fitView(); });
    initExport();
    // New dialog: format and orientation of the drawing frame
    const pickSeg = id => { const host = document.getElementById(id); host.querySelectorAll(".btn").forEach(b => b.addEventListener("click", () => host.querySelectorAll(".btn").forEach(x => x.classList.toggle("active", x === b)))); return () => host.querySelector(".btn.active").dataset.v; };
    const newSize = pickSeg("new-size"), newOrient = pickSeg("new-orient");
    document.getElementById("new-title").addEventListener("keydown", e => { if (e.key === "Enter") document.getElementById("btn-new-create").click(); });
    bind("btn-new-cancel", () => { document.getElementById("new-modal").hidden = true; });
    bind("btn-new-create", () => {
      const m = document.getElementById("new-modal"), opts = { size: newSize(), orient: newOrient(), title: document.getElementById("new-title").value.trim() };
      m.hidden = true;
      if (m.dataset.mode === "add") addSheet(opts); else { newCircuit(opts); updateSheetNav(); }
      document.getElementById("new-title").value = "";
    });
    bind("btn-open", openDialog);
    bind("btn-start", openStart);
    bind("btn-start-close", closeStart);
    bind("btn-start-new", () => { closeStart(); openSheetDialog("new"); });
    bind("btn-start-open", () => { closeStart(); openDialog(); });
    bind("btn-start-addpart", () => { closeStart(); addPart.open(); });
    document.getElementById("start-show").addEventListener("change", e => { try { localStorage.setItem(START_KEY, e.target.checked ? "1" : "0"); } catch (err) { /* private mode */ } });
    document.getElementById("file-input").addEventListener("change", e => { const fl = [...e.target.files]; if (fl.some(f => isKicadFile(f.name))) openKicad(fl); else if (fl.some(f => isLtspiceFile(f.name))) openLtspice(fl); else if (fl[0]) openFile(fl[0]); e.target.value = ""; });
    bind("btn-save", saveFile);
    bind("btn-save-as", saveFileAs);
    bind("btn-save-cancel", () => { document.getElementById("save-modal").hidden = true; });
    bind("btn-save-as-alt", () => { document.getElementById("save-modal").hidden = true; saveFileAs(); });
    bind("btn-save-ok", saveDialogOk);
    bind("btn-share", openShareDialog);
    bind("btn-share-copy", copyShare);
    bind("btn-share-close", () => { document.getElementById("share-modal").hidden = true; });
    document.getElementById("share-board").addEventListener("change", updateShare);
    document.getElementById("share-modal").addEventListener("keydown", e => { if (e.key === "Escape") document.getElementById("share-modal").hidden = true; });
    window.addEventListener("hashchange", openSharedLink);
    // File ▾ → Revisions… (cad-rev-dialog.js), and #rev=<project>.<n> addresses from the project manager
    if (window.CadRecent) recent = CadRecent({ host: document.getElementById("recent-list"), openText, openExample: f => { const ex = EXAMPLES.find(x => x.file === f); if (ex) openExample(ex); }, examples: EXAMPLES, setStatus, notice: (k, t) => { setStatus(k, t); whenSimulated().then(() => setStatus(k, t)); } });
    revisions = window.CadRevDialog ? CadRevDialog({ circuitJSON, openDesign, setStatus, sheetName, isDirty, showDiff, focusDiff, thumbnail, fitStart, netsOf, perfMetrics, releasePackage,
      boardDiff: (diff, rev) => { if (channel) try { channel.postMessage({ type: "BOARD_DIFF", cad: cadId(), diff: diff || null, rev }); } catch (e) { /* nothing listens */ } },
      relabel: () => { render(); sendBoardNetlist(); } }) : null;
    // File ▾ → Autosaves… (cad-autosave.js): copies kept in this browser while editing
    autosave = window.CadAutosave ? CadAutosave({ circuitJSON, openDesign, isDirty, setStatus, fileName: () => curFile.name, diff: (a, b) => CadRevisions.diff(a, b, { netsOf }) }) : null;
    if (autosave) { autosave.wire(); bind("btn-autosaves", () => autosave.open()); }
    if (revisions) {
      revisions.wire();
      bind("btn-revisions", () => revisions.open());
      bind("btn-vaults", () => revisions.manage());
      window.addEventListener("hashchange", () => revisions.openFromLink());
    }
    document.getElementById("save-name").addEventListener("keydown", e => { if (e.key === "Enter") saveDialogOk(); });
    document.getElementById("save-modal").addEventListener("keydown", e => { if (e.key === "Escape") document.getElementById("save-modal").hidden = true; });
    cmds.bind("btn-undo", "undo").bind("btn-redo", "redo");
    bind("btn-tool-select", () => { S.placing = null; setTool("select"); });
    bind("btn-tool-wire", () => { S.placing = null; setTool(S.tool === "wire" ? "select" : "wire"); });
    bind("btn-tool-probe", () => cmds.run("probe"));
    bind("btn-tool-label", () => cmds.run("label"));
    bind("btn-tool-bus", () => cmds.run("bus"));
    // the ? button opens the Help menu; F1 and ? open the quick help straight away
    cmds.helpRows(document.getElementById("help-keys"));
    bind("menu-help-keys", () => cmds.run("help"));
    bind("menu-cmd-search", () => cmdSearch.open());
    bind("btn-help-close", () => { document.getElementById("help-modal").hidden = true; });
    bind("btn-help-manual", () => { document.getElementById("help-modal").hidden = true; ToolWindows.open("help.html"); });
    const openAbout = () => {
      document.getElementById("help-modal").hidden = true;
      // filled when opened, so the blog link follows the language in use
      document.getElementById("about-body").innerHTML = TubeAbout.html({ version: (VERSION.match(/[?&]v=([^&]+)/) || [])[1] || "dev", ru: !!window.I18n && window.I18n.lang === "ru" });
      document.getElementById("about-modal").hidden = false;
      document.getElementById("btn-about-close").focus();
    };
    bind("btn-help-about", openAbout);
    bind("menu-help-about", openAbout);
    bind("btn-about-close", () => { document.getElementById("about-modal").hidden = true; });
    document.getElementById("about-modal").addEventListener("click", e => { if (e.target.id === "about-modal") e.target.hidden = true; });
    bind("btn-open-manual", () => ToolWindows.open("help.html"));
    document.getElementById("help-modal").addEventListener("click", e => { if (e.target.id === "help-modal") e.target.hidden = true; });
    bind("btn-zoom-in", () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 1.25));
    bind("btn-zoom-out", () => zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, 0.8));
    cmds.bind("btn-zoom-fit", "fit");
    cmds.bind("btn-live", "live");
    cmds.bind("btn-insp", "inspector");
    cmds.bind("btn-checks", "checks");
    cmds.bind("btn-tolerance", "tolerance");
    cmds.bind("btn-power", "power");
    cmds.bind("btn-listen", "listen");
    cmds.bind("btn-sweep", "sweep");
    cmds.bind("btn-noise", "noise");
    cmds.bind("btn-rf", "rf");
    cmds.bind("btn-transient", "transient");
    cmds.bind("btn-code", "code");
    bind("btn-sim", () => { if (S.sim.busy && S.sim.mode === "full") { cancelRun(); setStatus("idle", "Stopped"); } else runSim("full"); });
    cmds.bind("btn-volts", "volts").bind("btn-amps", "amps").bind("btn-legend", "legend").bind("btn-anim", "anim");
    bind("btn-kicad", () => exportKicad());
    bind("btn-kicad-open", () => openKicadDialog());
    bind("btn-ltspice-open", () => openLtspiceDialog());
    bind("btn-spice", () => {
      document.getElementById("spice-text").value = spiceNetlist();
      // a circuit with boards: where their pins come from, said above the netlist (SPICE cannot run a sketch)
      const note = document.getElementById("spice-note"), how = spiceBoards();
      if (note) { note.hidden = !how; note.textContent = how; }
      document.getElementById("spice-modal").hidden = false;
    });
    bind("btn-spice-close", () => { document.getElementById("spice-modal").hidden = true; });
    bind("btn-spice-copy", () => { const t = document.getElementById("spice-text"); t.select(); try { navigator.clipboard.writeText(t.value); } catch (e) { document.execCommand("copy"); } });
    bind("btn-spice-download", () => { const blob = new Blob([document.getElementById("spice-text").value], { type: "text/plain" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "tube-circuit.cir"; a.click(); });
    tolerance.init();
    power.init();
    transient.init();
    mcu = CadMcu({ S, updateInspector, aiParts, aiSettings: () => ai.openSettings(), buildNetlist, circuitIssues, commit, desig, netName, parseEng, render, setStatus, showDock: tab => toggleBom(true, tab), startPlacing, topo, transient, workerUrl: "sim-worker.js" + VERSION });
    mcu.init();
    // the Code tab's Module… window (cad-modules.js): ready-made modules placed wired to the board's pins
    if (window.CadModules && window.McuModules) { modules = CadModules({ S, LIB, addSegment, blocks, commit, compBBox, compPins, desig, drawParts, esc: escH, makeComp, mcu: () => mcu, normalizeWires, render, setStatus, topo }); modules.init(); }
    listen.init();
    noise.init();
    rf.init();
    sweep.init();
    initBom();
    ai.init();
    tune.init(ai);
    design.init(ai);
    faults.init(ai);
    partsheet.init(ai);
    voicing.init(ai);
    build.init(ai);
    subs.init(ai);
    edit.init(ai);
    review.init(ai);
    picture.init(ai);
    cmds.bind("btn-board-tab", "board-tab");
    cmds.bind("menu-settings", "settings");
    // Settings (View ▾ → Settings…): a change redraws the sheet, here and in the other windows;
    // the window reaches the switches kept elsewhere through these
    // (a Live run's time limit is Settings → Live time limit)
    let liveMs = RUN_OPTIONS.live.budgetMs = CadSettings.liveMs();
    CadSettings.onChange(() => { if (CadSettings.liveMs() !== liveMs) liveMs = RUN_OPTIONS.live.budgetMs = CadSettings.liveMs(); animChanged(); render(); });
    CadSettings.init({
      lang: () => (window.I18n ? window.I18n.lang : "en"), setLang: l => window.I18n && window.I18n.set(l),
      startOn, setStart: on => { try { localStorage.setItem(START_KEY, on ? "1" : "0"); } catch (e) { /* private mode */ } const b = document.getElementById("start-show"); if (b) b.checked = on; },
      live: () => S.sim.live, setLive: on => { if (on !== S.sim.live) setLive(on); },
      tabs: isBoardTab, setTabs: on => { if (on !== isBoardTab()) setBoardTab(on); },
      legend: () => S.showLegend, setLegend: on => { if (on !== S.showLegend) cmds.run("legend"); },
      units: () => { try { return localStorage.getItem("tubecad_munits") || "mm"; } catch (e) { return "mm"; } },
      setUnits: u => { try { localStorage.setItem("tubecad_munits", u); } catch (e) { /* private mode */ } },
      aiKey: () => { const c = AiClient.load(); return AiClient.ready(c) ? AiClient.label(c) : ""; }, editAi: () => ai.openSettings(),
      dkKey: () => !!(window.PartSearch && PartSearch.ready()), editDk: () => window.PartSearch && openKeyDialog()
    });
    cmds.bind("btn-doc-board", "board");
    bind("btn-open-tracer", () => ToolWindows.open("index.html"));
    bind("btn-open-scope", () => { const sc = S.comps.find(c => c.type === "scope"); ToolWindows.open("oscilloscope.html", sc ? { scope: sc.id } : null); });
    bind("btn-open-spectrum", () => { const sc = S.comps.find(c => c.type === "scope"); ToolWindows.open("spectrum_analyzer.html", sc ? { scope: sc.id } : null); });
    bind("btn-open-bode", () => { const sc = S.comps.find(c => c.type === "scope"); ToolWindows.open("bode.html", sc ? { scope: sc.id } : null); });

    let saved = null, was = null, own = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    // another browser tab stored its circuit after this one: a reload brings back this tab's own (kept on the way out)
    try { own = JSON.parse(sessionStorage.getItem(OWN_KEY)); sessionStorage.removeItem(OWN_KEY); } catch (e) { own = null; }
    if (own && own.circuit) saved = own.circuit; else own = null;
    if (saved) {
      try { const d = was = JSON.parse(saved); d.comps = (d.comps || []).filter(c => c && Object.hasOwn(LIB, c.type)); d.wires = (d.wires || []).filter(w => w && [w.x1, w.y1, w.x2, w.y2].every(Number.isFinite)); loadCircuit(d); } catch (e) { S.comps = []; S.wires = []; S.blocks = []; }
      if (own) keepBoard(own.board); else restoreBoard();
    }
    else S.comps = [makeComp("frame", { size: "A3", orient: "landscape", date: new Date().toISOString().slice(0, 10) }, 0, 0, 0)];   // first visit: an A3 sheet
    S.history = [snapshot()]; S.hIndex = 0;
    S.topo = null;
    // after a reload: the same file name, and the unsaved mark if there was one
    let last = null; try { last = own ? own.file : JSON.parse(localStorage.getItem(FILE_KEY)); } catch (e) {}
    curFile = { handle: null, name: (saved && last && last.name) || "" };
    const clean = !saved || !last || !last.dirty;
    if (clean) markClean(); else showFile();
    setTool("select");
    cmds.sync();
    updateInspector();
    updateSheetNav();
    if (was && convertDesignators(was) && clean) markClean();
    requestAnimationFrame(() => { fitOpened(); scheduleSim(0); });
    // nothing on the sheet and no link to open: the start screen
    if (!location.hash && !/[?&]board=1/.test(location.search) && !S.wires.length && !S.comps.some(c => c.type !== "frame") && startOn()) openStart();
    openSharedLink();
    if (revisions) revisions.openFromLink();
    window.addEventListener("pagehide", () => {
      try {
        if (outStored()) sessionStorage.setItem(OWN_KEY, JSON.stringify({ circuit: storedCircuit(), board: S.board || null, file: { name: curFile.name, dirty: isDirty() } }));
      } catch (e) { /* no storage, or too big for it: the last tab's circuit comes back, as before */ }
    });
  }

  // Exposed for tests and the other windows
  window.TubeCAD = { fitOpened, drawingBox, redraw: () => { updateZoomLabel(); render(); }, mcu: () => mcu, modules: () => modules, library, addPart, placeDesign, blocks, hier, recent: () => recent, openText, openStart, closeProject, kicadFiles, exportKicad, openKicad, openLtspice, circuitIssues, erc, ai, tune, design, faults, review, picture, partsheet, voicing, build, subs, edit, tolerance, power, transient, noise, rf, listen, sweep, probeAt, probeRead, measurements, anim: () => ({ on: S.anim.on, phase: S.anim.phase, data: animData(), power: S.anim.power }), ledLevel, relayOn, eyeLevel, heaterLevel, lampLevel, meterReading, needleLevel, nixieLevel, vfdLevel, lcdLevel, setAnim, legend: () => legendBox, state: S, updateInspector, circuitJSON, EXAMPLES, openExample, shareLink, openSharedLink, openDesign, revisions: () => revisions, showDiff, focusDiff, thumbnail, boardNetlist, storeBoard, fitStart, stickerReport, mirrorSelection, renderPNG, openExportDialog, runExport, exportOptions: expOpts, openPrintDialog, runPrint, printPages, printOptions: prnOpts, isLocked, deleteSelection, currentSheet, stepSheet, viewedSheet, pinCurrents, wireCurrents, bomData, exportBom, exportOrder, toggleBom, runOptions: RUN_OPTIONS, newCircuit, addSheet, resistorPower, frames, zoneOf, connRefs, refText, convertDesignators, fitSheet, exportPDF, saveFile, renumber, desig, runTransient, stopTransient, commit, setSwitch, setLive, undo, redo, fitView, buildNetlist, topo: () => topo(), makeComp, compPins, addSegment, lRoute, runSim, spiceNetlist, buildSummary, tubeData, normalizeWires, netsOf, perfMetrics, releasePackage, autosave: () => autosave, report };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
