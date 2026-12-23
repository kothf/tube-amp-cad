/* =============================================================================
   BOARD DESIGN — core (no DOM): the PCB document, the footprint library, how the
   schematic's parts and nets map onto footprints and pads, copper connectivity,
   ratsnest and design-rule checks. The Board window (board-app.js) draws and
   edits it; Node tests load it directly.
   Depends on: cad-components.js (CadLib: part library, tube pin numbers, models)
   Units: millimetres, board coordinates with y down, origin at the outline's top left.
   ============================================================================= */
(function (root) {
  "use strict";
  const DOC_VERSION = 1;
  const LAYERS = ["F.Cu", "B.Cu", "F.SilkS", "B.SilkS", "Edge.Cuts"];
  const COPPER = ["F.Cu", "B.Cu"];
  // every copper layer a board may have (6 layers at most), top to bottom
  const ALLCU = ["F.Cu", "In1.Cu", "In2.Cu", "In3.Cu", "In4.Cu", "B.Cu"];
  const LAYER_COUNTS = [2, 4, 6];
  /** The board's copper layers, top to bottom: F.Cu, In1.Cu … In(n-2).Cu, B.Cu */
  function copperOf(board) {
    const n = board && board.stackup && LAYER_COUNTS.includes(+board.stackup.layers) ? +board.stackup.layers : 2;
    return ["F.Cu"].concat(Array.from({ length: n - 2 }, (_, i) => `In${i + 1}.Cu`), ["B.Cu"]);
  }
  /** An inner layer's setup: { type: "signal" | "plane", net } (a plane carries its net's pour, no tracks) */
  function innerOf(board, L) {
    const m = /^In(\d)\.Cu$/.exec(L); if (!m) return null;
    const st = (board && board.stackup) || {}, e = (Array.isArray(st.inner) ? st.inner : [])[+m[1] - 1] || {};
    return { type: e.type === "plane" ? "plane" : "signal", net: e.net || "" };
  }
  const isPlane = (board, L) => { const i = innerOf(board, L); return !!(i && i.type === "plane"); };
  /** The layers tracks may run on: the board's copper less its plane layers */
  const routeLayers = board => copperOf(board).filter(L => !isPlane(board, L));
  /** A layer's name for people: Top, Inner 1 …, Bottom */
  const layerName = L => (L === "F.Cu" ? "Top" : L === "B.Cu" ? "Bottom" : /^In(\d)\.Cu$/.test(L) ? "Inner " + L[2] : L);

  // ---------------------------------------------------------------------------
  // The board document (saved inside the circuit file as "board")
  // ---------------------------------------------------------------------------
  function newBoard() {
    return {
      app: "TubeAmpCAD-Board", version: DOC_VERSION, units: "mm",
      outline: { w: 160, h: 100, r: 0 },          // r: corner radius
      sheet: { size: "auto", orient: "landscape" },   // the drawing sheet round the board: auto | A4..A0 | none
      stackup: { layers: 2, thickness: 1.6, copper: 35, inner: [] },   // mm, µm; inner: per inner layer { type: "signal" | "plane", net } (In1.Cu first)
      rules: defaultRules(),
      parts: {},            // key -> { ref, fp, x, y, rot, side }   key: the schematic part ids, joined by "+"
      tracks: [],           // { layer, w, pts: [[x, y], ...] }
      vias: [],             // { x, y, drill, pad }
      holes: [],            // mounting holes: { x, y, d, plated, pad (ring Ø when plated), net (name, when plated) }
      texts: [],            // { x, y, text, size, layer: "F.SilkS" | "B.SilkS" | "F.Cu" | "B.Cu", rot }
      zones: [],            // copper pours: { net: name, layer, pts: [[x, y]...] | null (the whole board), thermal, gap, spoke, locked }
      keepouts: []          // { name, pts, layers: ["F.Cu", "B.Cu"], tracks, vias, pour, parts (true: not allowed), locked }
    };
  }
  // Design rules for valve circuits: generous widths and clearances, more for high voltage.
  // Net classes: every net is Signal, Power or HV — automatically (HV above hvVolts in the
  // simulation, GND is Power) unless netClass names a class for it.
  function defaultRules() {
    return {
      track: 0.6, power: 1.0, minTrack: 0.4,                       // widths, mm (power nets widen further for their DC current)
      clearance: 0.4, hvClearance: 2.0, hvVolts: 60, edgeClearance: 0.5, holeEdge: 1.0,   // holeEdge: a hole's wall to the board edge
      viaDrill: 0.8, viaPad: 1.8, minDrill: 0.6, minAnnular: 0.3,
      maskExpansion: 0.05, tentVias: true,                        // solder mask: opening around pads; vias covered
      tempRise: 10,                                               // °C a track may warm up at its DC current (IPC-2221, outer layer)
      netClass: {},                                               // net name -> "Signal" | "Power" | "HV" | one of classes[].name
      classes: [],                                                // your own net classes: { name, track, clearance, viaDrill, viaPad }
      matrix: {},                                                 // class-to-class clearance: "A|B" (names sorted) -> mm
      netRule: {},                                                // one net's own width / clearance: net name -> { track, clearance }
      pairs: [],                                                  // differential pairs: { p, n (net names), width, gap (edge to edge), skew (mm) }
      lengths: [],                                                // length groups: { name, nets: [names], tol (mm), target (mm, 0: match the longest) }
      ipc: "B2",                                                  // clearance by voltage: IPC-2221B table B2 | B4 | A6 | off
      heaters: true, heater126: false, shields: true,             // heater wiring on the board; 12AX7-type heaters at 12.6 V; internal shields to GND
      stopperMax: 10, couplingLen: 10, couplingGap: 2, heatGap: 10, hotWatts: 1, socketHole: 40, boardTmax: 105, capLife: 10000,   // valve layout checks (mm, W)
      ground: "free",                                             // free | star (every ground return to the star point XG1)
      teardrops: true,                                            // copper fillets where tracks meet pads and vias
      socketBody: true,                                           // under a valve socket's body a track may pass its pins as close as they are to each other
      maxHeight: 0,                                               // the room under the enclosure's lid above the board's top (mm; 0: no limit)
      checks: { thermal: true, star: true, clearance: true, short: true, edge: true, unplaced: true, annular: true, viapad: true, drill: true, width: true, class: true, pinout: true, current: true, courtyard: true, height: true, keepout: true, silk: true, dangling: true, holeedge: true, stopper: true, coupling: true, heat: true, support: true, length: true, impedance: true }
    };
  }
  const CLASSES = ["Signal", "Power", "HV"];
  // the classes a net may belong to: the three built in, then your own (Board ▾ → Design rules…)
  const userClasses = R => (Array.isArray(R && R.classes) ? R.classes.filter(c => c && typeof c.name === "string" && c.name && !CLASSES.includes(c.name)) : []);
  const classNames = R => CLASSES.concat(userClasses(R).map(c => c.name));
  const pairKey = (a, b) => (a < b ? a + "|" + b : b + "|" + a);
  // the rules as saved: your own classes, the matrix and the per-net rules kept only where they make sense
  function normaliseRules(R) {
    const pos = v => Number.isFinite(+v) && +v > 0;
    const seen = new Set(), classes = (Array.isArray(R.classes) ? R.classes : []).filter(c => c && typeof c.name === "string" && c.name.trim() && !CLASSES.includes(c.name.trim()) && !seen.has(c.name.trim()) && seen.add(c.name.trim()))
      .map(c => ({ name: c.name.trim(), track: pos(c.track) ? +c.track : R.track, clearance: pos(c.clearance) ? +c.clearance : R.clearance, ...(pos(c.viaDrill) ? { viaDrill: +c.viaDrill } : {}), ...(pos(c.viaPad) ? { viaPad: +c.viaPad } : {}),
        // an RF class (R5): its target impedance, the line it is (microstrip, cpwg, cpw) and the via fence's frequency (Hz)
        ...(pos(c.z0) ? { z0: +c.z0, line: ["microstrip", "cpwg", "cpw"].includes(c.line) ? c.line : "microstrip", ...(pos(c.fenceF) ? { fenceF: +c.fenceF } : {}) } : {}) }));
    const names = new Set(CLASSES.concat(classes.map(c => c.name))), matrix = {};
    Object.entries(R.matrix && typeof R.matrix === "object" ? R.matrix : {}).forEach(([k, v]) => { const [a, b] = k.split("|"); if (names.has(a) && names.has(b) && pos(v)) matrix[pairKey(a, b)] = +v; });
    const netRule = {};
    Object.entries(R.netRule && typeof R.netRule === "object" ? R.netRule : {}).forEach(([n, o]) => { if (!o) return; const r = {}; if (pos(o.track)) r.track = +o.track; if (pos(o.clearance)) r.clearance = +o.clearance; if (Object.keys(r).length) netRule[n] = r; });
    const used = new Set(), pairs = (Array.isArray(R.pairs) ? R.pairs : []).filter(q => q && typeof q.p === "string" && typeof q.n === "string" && q.p && q.n && q.p !== q.n && !used.has(q.p) && !used.has(q.n) && used.add(q.p) && used.add(q.n))
      .map(q => ({ p: q.p, n: q.n, ...(pos(q.width) ? { width: +q.width } : {}), ...(pos(q.gap) ? { gap: +q.gap } : {}), skew: Number.isFinite(+q.skew) && +q.skew >= 0 ? +q.skew : 0.5 }));
    const lengths = (Array.isArray(R.lengths) ? R.lengths : []).filter(g => g && Array.isArray(g.nets))
      .map((g, i) => ({ name: String(g.name || `Group ${i + 1}`), nets: [...new Set(g.nets.filter(n => typeof n === "string" && n))], tol: pos(g.tol) ? +g.tol : 1, ...(pos(g.target) ? { target: +g.target } : {}) })).filter(g => g.nets.length);
    return { ...R, classes, matrix, netRule, pairs, lengths };
  }
  // the differential pair a net (by name) is in: { p, n, width, gap, skew, partner }
  function pairOf(name, R) {
    const q = ((R && R.pairs) || []).find(q => q.p === name || q.n === name);
    return q ? { ...q, partner: q.p === name ? q.n : q.p } : null;
  }
  function netClassOf(net, names, hv, R) {
    const m = R.netClass && R.netClass[names[net]];
    if (m && classNames(R).includes(m)) return m;
    if (hv && hv.has(net)) return "HV";
    return names[net] === "GND" || isHeaterNet(names[net]) ? "Power" : "Signal";
  }
  /** Track width (mm) for a DC current: IPC-2221, I = k · ΔT^0.44 · A^0.725 (A in mil²), k = 0.048 on
      an outer layer, 0.024 on an inner one (layer: In1.Cu …; its copper: the stack-up's inner copper),
      copper thickness from the stack-up */
  function currentWidth(I, R, stackup, layer) {
    const a = Math.abs(I || 0); if (!a) return 0;
    const inner = /^In\d\.Cu$/.test(layer || ""), k = inner ? 0.024 : 0.048, cu = inner && stackup && stackup.innerCopper > 0 ? stackup.innerCopper : (stackup && stackup.copper) || 35;
    const area = Math.pow(a / (k * Math.pow(R.tempRise > 0 ? R.tempRise : 10, 0.44)), 1 / 0.725), tMil = cu / 25.4;
    return +(area / tMil * 0.0254).toFixed(3);
  }
  /** The DC current a net's copper must carry: the largest current into any pin on it */
  function netCurrents(netlist) {
    const out = {};
    (netlist.parts || []).forEach(p => p.pins.forEach(q => { if (q.net === undefined || q.net === null || !Number.isFinite(q.i)) return; out[q.net] = Math.max(out[q.net] || 0, Math.abs(q.i)); }));
    return out;
  }
  /** A class's rule: { track, clearance, viaDrill, viaPad } (the three built in from the rules' own fields) */
  function classRule(cls, R) {
    const u = !CLASSES.includes(cls) && userClasses(R).find(c => c.name === cls);
    if (u) return { track: u.track > 0 ? u.track : R.track, clearance: u.clearance > 0 ? u.clearance : R.clearance, viaDrill: u.viaDrill > 0 ? u.viaDrill : R.viaDrill, viaPad: u.viaPad > 0 ? u.viaPad : R.viaPad };
    return { track: cls === "Power" || cls === "HV" ? R.power : R.track, clearance: cls === "HV" ? R.hvClearance : R.clearance, viaDrill: R.viaDrill, viaPad: R.viaPad };
  }
  /** One net's rule: its class's, with the net's own width or clearance in its place where set.
      Returns { cls, track, clearance, viaDrill, viaPad, own: { track, clearance } | null } */
  function netRule(net, names, hv, R) {
    const cls = net === null || net === undefined || net === "short" ? "Signal" : netClassOf(net, names, hv, R), r = classRule(cls, R), own = (R.netRule || {})[names[net]] || null;
    // a differential pair's width comes before the class's (a net's own width before both)
    const pr = net === null || net === undefined ? null : pairOf(names[net], R), pw = pr && pr.width > 0 ? pr.width : 0;
    return { cls, ...r, track: own && own.track > 0 ? own.track : pw || r.track, clearance: own && own.clearance > 0 ? own.clearance : r.clearance, own, pair: pr };
  }
  // a neck-down: where a net's track is wider than a pad it ends in (a power track into a 0.65 mm
  // HTSSOP pin), its last straight run into the pad may come down to the minimum width for up to
  // NECK_LEN mm. neckWidths(R, w, pad): the widths a router tries there, widest first
  const NECK_LEN = 6;
  const neckWidths = (R, w, pad) => {
    const lo = +R.minTrack || 0.1, n = Math.min(pad.w, pad.h);
    return n >= w ? [] : [...new Set([n, 0.8 * n, 0.6 * n, lo].map(v => Math.round(Math.max(lo, v) * 100) / 100))].filter(v => v < w - 1e-9).sort((a, b) => b - a);
  };
  // a track that is such a neck: two points, one in the middle of a pad of its net narrower than the
  // width wanted (w), no longer than NECK_LEN; the pad, or null
  function neckPad(t, model, net, w) {
    if (!t || t.pts.length !== 2 || !model || !model.pads) return null;
    const [a, b] = t.pts, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return model.pads.find(p => p.net !== null && String(p.net) === String(net) && !(Math.min(p.w, p.h) >= (w || Infinity)) && (!p.layers || p.layers.includes(t.layer)) && [a, b].some(q => Math.abs(q[0] - p.x) < 1e-3 && Math.abs(q[1] - p.y) < 1e-3) && len <= Math.max(p.w, p.h) / 2 + NECK_LEN) || null;
  }
  // rule areas: keep-outs that carry a rule ({ clearance, track, minTrack }) for the copper inside them
  const ruleAreas = board => (board.keepouts || []).filter(k => k && k.rule && Array.isArray(k.pts) && k.pts.length >= 3);
  /** The rule areas an item (a conn item: s, r, layers) lies in or touches */
  function areasOf(board, it) {
    if (!it || !it.s) return [];
    return ruleAreas(board).filter(k => koLayers(k).some(l => !it.layers || it.layers.includes(l)) && segInPoly(it.s, k.pts, it.r || 0));
  }
  // board-outline.js: boards that are not a plain rectangle (outline.shape: an edge of lines and arcs, cut-outs)
  const OL = () => root.BoardOutline, shaped = o => !!(o && o.shape && OL() && OL().isShape(o));
  // signed distance from the board edge, positive inside (a rectangle with rounded corners, or the
  // outline's own shape: then from the nearest edge, a cut-out's too)
  function edgeDist(x, y, o) {
    if (shaped(o)) return OL().dist(o, x, y);
    const r = Math.max(0, Math.min(o.r || 0, o.w / 2, o.h / 2));
    const qx = Math.abs(x - o.w / 2) - (o.w / 2 - r), qy = Math.abs(y - o.h / 2) - (o.h / 2 - r);
    return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
  }
  // corner mounting holes: n per corner pattern, inset from the edges
  function cornerHoles(o, d, inset) { return [[inset, inset], [o.w - inset, inset], [inset, o.h - inset], [o.w - inset, o.h - inset]].map(([x, y]) => ({ x, y, d })); }

  // a shape that is no list of loops of [x, y, bulge] is dropped (the board is then its rectangle)
  const MAX_BOARD = 2000;   // mm: well past any panel; a larger one is a typing error, and its pours would not fit in memory
  function cleanOutline(o, d) {
    // a damaged file: a size that is no size becomes the new board's
    ["w", "h"].forEach(k => { if (!(o[k] > 0 && o[k] <= MAX_BOARD)) o[k] = d[k]; });
    if (!(o.r >= 0 && o.r <= MAX_BOARD)) o.r = d.r;
    if (o.shape === undefined) return o;
    const ok = Array.isArray(o.shape) && o.shape.length && o.shape.every(l => Array.isArray(l) && l.length >= 2 && l.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p[2] === undefined || Number.isFinite(p[2]))));
    if (ok) return o;
    const c = { ...o }; delete c.shape; return c;
  }
  // a keep-out on top and bottom (as "both layers" was saved before inner layers): every layer
  function allLayers(k) {
    if (!Array.isArray(k.layers) || k.layers.length !== 2 || !k.layers.includes("F.Cu") || !k.layers.includes("B.Cu")) return k;
    const c = { ...k }; delete c.layers; return c;
  }
  // the stack-up: 2, 4 or 6 layers; one entry per inner layer
  function normaliseStackup(st) {
    const layers = LAYER_COUNTS.includes(+st.layers) ? +st.layers : 2, inner = Array.isArray(st.inner) ? st.inner : [];
    return { ...st, layers, inner: Array.from({ length: layers - 2 }, (_, i) => { const e = inner[i] || {}; return e.type === "plane" ? { type: "plane", net: String(e.net || "GND") } : { type: "signal" }; }),
      ...(st.innerCopper > 0 ? { innerCopper: +st.innerCopper } : {}),
      // the dielectric between neighbouring copper layers (mm; one per gap, top first) and its εr, for impedance
      ...(Array.isArray(st.diel) && st.diel.length === layers - 1 && st.diel.every(v => +v > 0) ? { diel: st.diel.map(Number) } : { diel: undefined }),
      ...(st.er > 0 ? { er: +st.er } : {}) };
  }
  // what a damaged or hand-edited file may hold in place of a part, a track, a via …: the board drops
  // it (a dropped part shows as one the schematic has and the board lacks: Update from schematic puts it back)
  const fin = Number.isFinite, isPt = p => Array.isArray(p) && fin(p[0]) && fin(p[1]), atPt = o => !!o && fin(o.x) && fin(o.y);
  const sizeOk = v => v === undefined || v === null || (fin(v) && v > 0);
  const okPart = p => atPt(p) && typeof p.fp === "string";
  const okTrack = t => !!t && Array.isArray(t.pts) && t.pts.length >= 2 && t.pts.every(isPt) && sizeOk(t.w) && ALLCU.includes(t.layer);
  const okZone = z => !!z && ALLCU.includes(z.layer) && (z.pts === null || z.pts === undefined || (Array.isArray(z.pts) && z.pts.length >= 3 && z.pts.every(isPt)));
  const okHole = h => atPt(h) && fin(h.d) && h.d > 0, okText = t => atPt(t) && typeof t.text === "string" && sizeOk(t.size), okVia = v => atPt(v) && sizeOk(v.drill) && sizeOk(v.pad);
  const okKeepout = k => !!k && Array.isArray(k.pts) && k.pts.length >= 3 && k.pts.every(isPt);
  /** What normaliseBoard leaves out of a damaged board, in words ("the footprints of R1, R2; 2 tracks"); "" for a sound one */
  function leftOut(b) {
    if (b === undefined || b === null) return "";
    if (typeof b !== "object" || Array.isArray(b)) return "the whole board";
    const out = [], P = b.parts && typeof b.parts === "object" ? Object.entries(b.parts).filter(([, p]) => !okPart(p)).map(([k, p]) => (p && p.ref) || k) : [];
    if (P.length) out.push(`the footprint${P.length > 1 ? "s" : ""} of ${P.slice(0, 8).join(", ")}${P.length > 8 ? "…" : ""}`);
    [["tracks", okTrack, "track", "tracks"], ["vias", okVia, "via", "vias"], ["holes", okHole, "hole", "holes"], ["texts", okText, "text", "texts"], ["zones", okZone, "copper pour", "copper pours"], ["keepouts", okKeepout, "keep-out area", "keep-out areas"]]
      .forEach(([k, ok, one, many]) => { const n = Array.isArray(b[k]) ? b[k].filter(x => !ok(x)).length : 0; if (n) out.push(`${n} ${n > 1 ? many : one}`); });
    const o = b.outline, sz = v => v === undefined || (fin(v) && v > 0 && v <= MAX_BOARD);
    if (o && !(sz(o.w) && sz(o.h))) out.push("the board's size");
    return out.join("; ");
  }
  function normaliseBoard(b) {
    const d = newBoard();
    if (!b || typeof b !== "object" || Array.isArray(b)) return d;
    registerFootprints(b);
    const list = (k, ok) => (Array.isArray(b[k]) ? b[k].filter(ok) : []);
    // the numbers of the rules: one that is no number (null, text) is the default's
    const nums = { ...(b.rules || {}) }; Object.keys(d.rules).forEach(k => { if (typeof d.rules[k] === "number" && !(fin(nums[k]) && nums[k] >= 0)) delete nums[k]; });
    return {
      ...d, ...b,
      outline: cleanOutline({ ...d.outline, ...(b.outline || {}) }, d.outline),
      stackup: normaliseStackup({ ...d.stackup, ...(b.stackup || {}) }),
      sheet: { ...d.sheet, ...(b.sheet || {}) },
      rules: normaliseRules({ ...d.rules, ...nums, netClass: { ...((b.rules || {}).netClass || {}) }, checks: { ...d.rules.checks, ...((b.rules || {}).checks || {}) } }),
      holes: list("holes", okHole),
      texts: list("texts", okText),
      zones: list("zones", okZone),
      keepouts: list("keepouts", okKeepout).map(k => (k.rule ? { ...k, tracks: false, vias: false, pour: false, parts: false } : k)).map(allLayers),
      parts: Object.fromEntries(Object.entries(b.parts && typeof b.parts === "object" ? b.parts : {}).filter(([, p]) => okPart(p))),
      tracks: list("tracks", okTrack),
      vias: list("vias", okVia)
    };
  }

  // ---------------------------------------------------------------------------
  // Footprints. A footprint: { name, title, pads: [{ num, name, x, y, shape, w, h, drill }],
  // silk: [{ t: "line"|"rect"|"circle", ... }], box: [x1, y1, x2, y2] (courtyard) }
  // Through-hole footprints (valve amplifiers are mostly built that way: every pad on both layers)
  // and, for the small parts, surface-mount ones (fp.smd; pads on the part's side only).
  // ---------------------------------------------------------------------------
  const pad = (num, x, y, d, drill, shape, name) => ({ num: String(num), name: name || String(num), x, y, shape: shape || "circle", w: d, h: d, drill });
  const bbox = (pads, silk, m) => {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); };
    pads.forEach(p => { add(p.x - p.w / 2, p.y - p.h / 2); add(p.x + p.w / 2, p.y + p.h / 2); });
    silk.forEach(s => {
      if (s.t === "line") { add(s.x1, s.y1); add(s.x2, s.y2); }
      else if (s.t === "rect") { add(s.x, s.y); add(s.x + s.w, s.y + s.h); }
      else if (s.t === "circle") { add(s.x - s.r, s.y - s.r); add(s.x + s.r, s.y + s.r); }
    });
    return [x1 - m, y1 - m, x2 + m, y2 + m];
  };
  // holes: the part's own non-plated holes (locating pegs, fixing screws): [{ x, y, d }]
  const fp = (name, title, pads, silk, holes) => ({ name, title, pads, silk, holes: holes || [], box: bbox(pads, silk, 0.5) });
  // a connector's pin 1 marked on the silkscreen (the layer with R1, C1): a small arrow just outside the
  // outline, pointing at pad 1 from the nearest side; the courtyard stays the outline's
  function pin1Mark(f) {
    const p1 = f.pads[0], [bx1, by1, bx2, by2] = bbox([], f.silk.filter(s => s.t !== "text"), 0);
    if (!p1 || !isFinite(bx1)) return f;
    const sides = [[p1.x - bx1, -1, 0], [bx2 - p1.x, 1, 0], [p1.y - by1, 0, -1], [by2 - p1.y, 0, 1]].filter((s, k) => k < 2 ? p1.y >= by1 && p1.y <= by2 : p1.x >= bx1 && p1.x <= bx2);
    if (!sides.length) return f;
    const [, sx, sy] = sides.reduce((a, b) => b[0] < a[0] - 0.01 ? b : a);
    const r3 = v => +v.toFixed(3), tx = sx ? (sx < 0 ? bx1 : bx2) + sx * 0.3 : p1.x, ty = sy ? (sy < 0 ? by1 : by2) + sy * 0.3 : p1.y;
    const bx = tx + sx * 0.7, by = ty + sy * 0.7, wx = sy ? 0.4 : 0, wy = sx ? 0.4 : 0;
    f.silk.push({ t: "line", x1: r3(bx - wx), y1: r3(by - wy), x2: r3(tx), y2: r3(ty) }, { t: "line", x1: r3(tx), y1: r3(ty), x2: r3(bx + wx), y2: r3(by + wy) }, { t: "line", x1: r3(bx - wx), y1: r3(by - wy), x2: r3(bx + wx), y2: r3(by + wy) });
    f.pin1 = true;
    return f;
  }

  // axial: resistors, diodes, small chokes. pitch: lead spacing; body length and diameter
  const AXIAL = { 7.62: [3.6, 1.8], 10.16: [6.3, 2.5], 12.7: [9, 3.2], 15.24: [11, 4.5], 20.32: [15, 5.5], 25.4: [18, 6.5], 30.48: [22, 8], 40.64: [34, 10], 50.8: [45, 12] };
  // holes as KiCad's: 0.85 mm for the 0.6 mm leads of 1/8–1/2 W resistors and DO-35; 1.1 mm for a
  // DO-41's 0.8 mm (a diode on 10.16 mm or more); 1.2 mm for the 0.8–1.0 mm leads of 1 W and up
  // (DIN0411 and longer) and the 5 W zeners
  // body: the real part's { l, d, lead } (its part number, or set by hand); a thicker lead than the
  // pitch's own takes a hole 0.3 mm over it
  function axialHole(pitch, diode, b) {
    const big = pitch >= 15, do41 = diode && pitch >= 10, base = big ? 1.2 : do41 ? 1.1 : 0.85;
    const dr = Math.max(base, b.lead > 0 ? Math.ceil((b.lead + 0.3) * 20) / 20 : 0);
    return { dr, d: Math.max(big ? 2.4 : do41 ? 2.2 : 1.8, dr > base ? dr + 1 : 0) };
  }
  function axial(pitch, diode, body) {
    const b = body || {}, L = b.l > 0 ? b.l : AXIAL[pitch][0], D = b.d > 0 ? b.d : AXIAL[pitch][1], h = pitch / 2;
    const { dr, d } = axialHole(pitch, diode, b);
    const silk = [{ t: "rect", x: -L / 2, y: -D / 2, w: L, h: D }];
    if (h - d / 2 - 0.3 > L / 2) silk.push({ t: "line", x1: -h + d / 2 + 0.3, y1: 0, x2: -L / 2, y2: 0 }, { t: "line", x1: L / 2, y1: 0, x2: h - d / 2 - 0.3, y2: 0 });
    if (diode) silk.push({ t: "line", x1: -L / 2 + 0.8, y1: -D / 2, x2: -L / 2 + 0.8, y2: D / 2 });   // band at the cathode (pad 1)
    const f = fp(`${diode ? "DIODE" : "AXIAL"}-${pitch}`, `Axial, ${pitch} mm lead spacing${diode ? " (band at pad 1, the cathode)" : ""}`,
      [pad(1, -h, 0, d, dr, diode ? "rect" : "circle", diode ? "K" : "1"), pad(2, h, 0, d, dr, "circle", diode ? "A" : "2")], silk);
    f.zHeight = +(D + 0.4).toFixed(2);   // lying down: the body's diameter over a 0.4 mm stand-off (as the 3D model)
    return f;
  }
  // Vertical (standing) mounting of a 2-lead axial resistor: the body upright on pad 1, its top lead
  // bent over in a hairpin and down to pad 2. Everything comes from the body and lead sizes (the part
  // number's, set by hand, or the horizontal footprint's standard ones), no stored variants:
  //   L, D: body length and diameter; d: lead diameter; R: the lead's minimum bend radius (IPC-A-610:
  //   1 × d for leads under 0.8 mm, 1.5 × d to 1.2 mm, 2 × d over that; or set by hand as body.bend)
  //   pitch = max(D + d + 2R up to 0.05 mm, the least spacing: 2.54 mm and the pads 0.4 mm apart)
  //   Z-height = L + R + 2d (the body on a lead-diameter stand-off, the bend over it)
  // The courtyard grows with the height: a standing part soldered by hand or on a wave may lean
  // AXIAL_TILT degrees, so its top moves Z · tan(tilt) sideways.
  const AXIAL_TILT = 5, canStand = name => /^AXIAL-[\d.]+$/.test(String(name || ""));
  // a lying axial part (resistor, diode) raised off the board on its leads, for air under a hot body:
  // bp.lift mm between the board and the body (0 to 15; the usual 0.4 mm stand-off when not set)
  const canLift = (name, bp) => /^(AXIAL|DIODE)-[\d.]+$/.test(String(name || "")) && !(bp && bp.mount === "V");
  const liftOf = (bp, name) => (bp && canLift(name || bp.fp, bp) && +bp.lift > 0 ? Math.min(15, +bp.lift) : 0);
  const r2 = v => +(+v).toFixed(2);
  function axialStand(pitch, body) {
    const b = body || {}, L = b.l > 0 ? b.l : AXIAL[pitch][0], D = b.d > 0 ? b.d : AXIAL[pitch][1];
    const d = b.lead > 0 ? b.lead : pitch >= 15 ? 0.8 : 0.6, R = b.bend > 0 ? b.bend : d < 0.8 ? d : d <= 1.2 ? 1.5 * d : 2 * d;
    const { dr, d: pd } = axialHole(pitch, false, b), least = Math.max(2.54, pd + 0.4);
    const P = Math.max(Math.ceil((D + d + 2 * R) * 20 - 1e-6) / 20, least), Z = L + R + 2 * d;
    return { L: r2(L), D: r2(D), d: r2(d), R: r2(R), P: r2(P), Z: r2(Z), least: r2(least), dr, pd, bendSet: b.bend > 0 };
  }
  function axialV(pitch, body) {
    const v = axialStand(pitch, body), x1 = -v.P / 2, x2 = v.P / 2, r = Math.max(v.D / 2, v.pd / 2 + 0.3);
    const silk = [{ t: "circle", x: x1, y: 0, r }, { t: "line", x1: x1 - r - 0.7, y1: 0, x2: x1 - r, y2: 0 }];   // the body, and pin 1's notch mark beside it
    // the hairpin lead: over from the body to pad 2, its bend round the pad's near side
    const rb = v.pd / 2 + 0.35, lx = x2 - rb;
    if (lx - (x1 + r) > 0.2) silk.push({ t: "line", x1: x1 + r, y1: 0, x2: lx, y2: 0 });
    silk.push({ t: "circle", x: x2, y: 0, r: rb, from: 110, to: 250 });
    const pads = [pad(1, x1, 0, v.pd, v.dr, "circle", "1"), pad(2, x2, 0, v.pd, v.dr, "circle", "2")];
    const f = fp(`AXIAL-V-D${v.D}-L${v.L}-P${v.P}`, `Axial, standing (vertical): ${v.P} mm lead spacing from its Ø ${v.D} × ${v.L} mm body, ${v.d} mm leads bent at R ${v.R} mm; ${v.Z} mm tall (body on pad 1)`, pads, silk);
    f.box = bbox(pads, silk, Math.max(0.5, 0.25 + v.Z * Math.tan(AXIAL_TILT * Math.PI / 180)));
    f.mount = "V"; f.vert = v; f.zHeight = v.Z;
    return f;
  }
  // film capacitors: a box, metric lead spacing
  const BOX = { 5: [7.2, 3.5], 7.5: [10, 4.5], 10: [13, 5], 15: [18, 7], 22.5: [26.5, 9], 27.5: [31.5, 11] };
  // holes as KiCad's C_Rect: 0.8 mm at 5 mm (0.5 mm leads), 1.0 at 7.5 and 10 mm, 1.2 from 15 mm (0.8–1.0 mm leads)
  function box(pitch, body) {
    const b = body || {}, L = b.l > 0 ? b.l : BOX[pitch][0], W = b.w > 0 ? b.w : BOX[pitch][1], h = pitch / 2, [d, dr] = pitch >= 15 ? [2.4, 1.2] : pitch >= 7.5 ? [2, 1] : [1.6, 0.8];
    return fp(`BOX-${pitch}`, `Film capacitor, ${pitch} mm lead spacing`, [pad(1, -h, 0, d, dr), pad(2, h, 0, d, dr)], [{ t: "rect", x: -L / 2, y: -W / 2, w: L, h: W }]);
  }
  // electrolytics: radial, diameter / lead spacing; pad 1 (square) is +
  const RADIAL = [[5, 2], [6.3, 2.5], [8, 3.5], [10, 5], [12.5, 5], [16, 7.5], [18, 7.5], [22, 10], [25, 10], [30, 10], [35, 10]];
  function radial(D, P, body) {
    // the 2 and 2.5 mm pitches take 1.6 mm pads (0.8 mm drill) as KiCad's CP_Radial do: 1.8 mm pads left 0.2 mm between them;
    // Ø10 a 1.0 mm drill and Ø12.5–18 1.2 mm for their 0.6 and 0.8 mm leads, as KiCad's
    const big = D >= 22, small = P <= 2.5, [d, dr] = big ? [2.6, 1.4] : small ? [1.6, 0.8] : D >= 12.5 ? [2.4, 1.2] : D >= 10 ? [2, 1] : [1.8, 0.9];
    const R = body && body.d > 0 ? body.d / 2 : D / 2;
    return fp(`RADIAL-D${D}-P${P}`, `Electrolytic, Ø${D} mm, ${P} mm lead spacing (+ at the square pad)`,
      [pad(1, -P / 2, 0, d, dr, "rect", "+"), pad(2, P / 2, 0, d, dr, "circle", "-")],
      [{ t: "circle", x: 0, y: 0, r: R }, { t: "line", x1: -D / 2 - 1.2, y1: -D / 2, x2: -D / 2 - 1.2, y2: -D / 2 + 2 }, { t: "line", x1: -D / 2 - 2.2, y1: -D / 2 + 1, x2: -D / 2 - 0.2, y2: -D / 2 + 1 }]);
  }
  // transistors: the order is the pins from pad 1 (e.g. "EBC"), as printed in the maker's drawing
  // oval pads 1.07 × 1.5 mm, 0.7 mm holes: round 1.4 mm pads on the 1.27 mm pitch would overlap. KiCad's TO-92_Inline
  // (1.05 mm, 0.75 mm holes) leaves a 0.15 mm ring across the oval, under JLCPCB's 0.18 mm for 2-layer boards; this leaves
  // 0.185 mm and keeps 0.2 mm between the pads. A 0.7 mm hole takes the usual 0.45 × 0.4 mm lead (0.6 mm across).
  // pitchRing: the pitch allows no wider ring, so the board's own annular-ring rule (0.3 mm) does not apply
  function to92(order) {
    return fp(`TO-92-${order}`, `TO-92, pins ${order.split("").join("-")}`, [...order].map((n, i) => ({ ...pad(i + 1, (i - 1) * 1.27, 0, 1.07, 0.7, i ? "circle" : "rect", n), h: 1.5, pitchRing: true })),
      [{ t: "line", x1: -2.4, y1: 1.6, x2: 2.4, y2: 1.6 }, { t: "circle", x: 0, y: 0, r: 2.5, from: 200, to: 340 }]);
  }
  // seen from the top, as the board is: the makers draw the cans from below, pin 1 at the left
  // with the tab beside it, so here pin 1 is at the right and the tab at the lower right
  function to18(order) {   // pins on a 2.54 mm circle, tab next to pin 1
    const pos = [[1.27, 0], [0, -1.27], [-1.27, 0]];
    return fp(`TO-18-${order}`, `TO-18 metal can, pins ${order.split("").join("-")}`, [...order].map((n, i) => pad(i + 1, pos[i][0], pos[i][1], 1.3, 0.7, i ? "circle" : "rect", n)),
      [{ t: "circle", x: 0, y: 0, r: 2.8 }, { t: "line", x1: 2.4, y1: 1.5, x2: 3.2, y2: 2.3 }]);
  }
  // larger metal cans of the germanium era: pins on a 5.08 mm circle as in TO-18's pattern.
  // TO-1 (AC128, OC71 size, Ø 6.1 mm), TO-5 (2N404, Ø 9.1 mm), MP (USSR МП39–МП42, МП25/26:
  // a flanged can, Ø 11.5 mm at the flange)
  const CANS = { "TO-1": [3.05, "TO-1 metal can"], "TO-5": [4.6, "TO-5 metal can"], "MP": [5.75, "MP flanged can (МП)"] };
  function bigCan(pkg, order) {
    const [r, what] = CANS[pkg], pos = [[2.54, 0], [0, -2.54], [-2.54, 0]];
    return fp(`${pkg}-${order}`, `${what}, pins ${order.split("").join("-")}`, [...order].map((n, i) => pad(i + 1, pos[i][0], pos[i][1], 1.5, 0.8, i ? "circle" : "rect", n)),
      [{ t: "circle", x: 0, y: 0, r }, { t: "line", x1: r * 0.86, y1: r * 0.5, x2: r * 0.86 + 0.8, y2: r * 0.5 + 0.8 }]);
  }
  function inline(pkg, pitch, order, L, W, tab, d, dr) {
    // a package with a tab stands behind its pins (the body above the pad row); one without sits over them
    const n = order.length, x0 = -(n - 1) / 2 * pitch, y0 = tab ? -W - (d || 2) / 2 - 0.4 : -W / 2, silk = [{ t: "rect", x: -L / 2, y: y0, w: L, h: W }];
    if (tab) silk.push({ t: "line", x1: -L / 2, y1: y0 + 1.2, x2: L / 2, y2: y0 + 1.2 });
    return fp(`${pkg}-${order}`, `${pkg}, pins ${order.split("").join("-")} (tab at the top)`, [...order].map((c, i) => pad(i + 1, x0 + i * pitch, 0, d || 2, dr || 1.05, i ? "circle" : "rect", c)), silk);
  }
  const to126 = order => inline("TO-126", 2.29, order, 8, 3.2, false);
  // a triac's TO-220 (1 MT1, 2 MT2 and the tab, 3 gate) or ST's TO-92 (1 A1, 2 G, 3 A2), the pads named as its pins
  function triacFp(name) {
    const big = name === "TO-220-TRIAC", names = big ? ["T1", "T2", "G"] : ["T1", "G", "T2"], f = big ? inline("TO-220", 2.54, "XYZ", 10.4, 4.6, true) : to92("XYZ");
    f.pads.forEach((q, i) => { q.name = names[i]; });
    return Object.assign(f, { name, title: big ? "TO-220, pins MT1-MT2-G (tab at the top: MT2)" : "TO-92, pins MT1-G-MT2" });
  }
  // Omron G3MB: a 4-pin SIP, seen from the top (the sheet draws the bottom): 1 and 2 the load 7.62 mm apart, then
  // + (3) 10.16 mm on and − (4) 2.54 mm beyond; holes 1.0 mm, the body 24.5 × 5.5 mm (20.5 mm tall)
  function g3mbFp() {
    const xs = [0, 7.62, 17.78, 20.32], x0 = -10.16;
    return fp("SSR-G3MB", "Omron G3MB SIP-4 (1, 2 load; 3 +, 4 −)", xs.map((x, i) => pad(i + 1, +(x0 + x).toFixed(2), 0, 1.8, 1.0, i ? "circle" : "rect")), [{ t: "rect", x: -12.25, y: -2.75, w: 24.5, h: 5.5 }]);
  }
  // power modules seen from the top (the makers draw the bottom): Mean Well IRM case 222A 45.7 × 25.4 mm, AC/L and AC/N
  // 3.6 mm in from one end, 3.45 and 14.2 mm down, −V and +V 38.5 mm across at 3.45 and 11.45 mm; Hi-Link HLK-PM 34 × 20.2 mm,
  // AC 5 mm apart, DC 15.4 mm apart, 29.4 mm across; Mornsun SIP-4 (B0505S) 2.54 mm, 11.6 × 6 mm. Holes for 1.0 mm pins
  function moduleFp(name) {
    const P = (n, x, y) => pad(n, x, y, 2.0, 1.2, n === 1 ? "rect" : "circle");
    if (name === "ACDC-IRM") return fp(name, "Mean Well IRM case 222A (1 AC/L, 2 AC/N, 3 −V, 4 +V)", [P(1, 19.25, -9.25), P(2, 19.25, 1.5), P(3, -19.25, -9.25), P(4, -19.25, -1.25)], [{ t: "rect", x: -22.85, y: -12.7, w: 45.7, h: 25.4 }]);
    if (name === "ACDC-HLK") return fp(name, "Hi-Link HLK-PM (1, 2 AC; 3 −Vo, 4 +Vo)", [P(1, -14.7, -2.5), P(2, -14.7, 2.5), P(3, 14.7, -7.7), P(4, 14.7, 7.7)], [{ t: "rect", x: -17, y: -10.1, w: 34, h: 20.2 }]);
    return fp(name, "Mornsun SIP-4 DC-DC (1 GND, 2 VIN, 3 0V, 4 +VO)", [0, 1, 2, 3].map(i => pad(i + 1, +(-3.81 + i * 2.54).toFixed(2), 0, 1.6, 1.0, i ? "circle" : "rect")), [{ t: "rect", x: -5.8, y: -3, w: 11.6, h: 6 }]);
  }
  // a radial resettable fuse (Bourns MF-R): PPTC-P<pitch>-W<width>-T<thickness>, holes for its lead
  function pptcFp(name, p, w, e) {
    const lead = p > 6 ? 0.81 : 0.51, drill = lead > 0.6 ? 1.2 : 0.9, d = drill > 1 ? 2.2 : 1.8;
    return fp(name, `Radial PPTC, ${p} mm pitch, ${w} × ${e} mm`, [pad(1, -p / 2, 0, d, drill, "rect"), pad(2, p / 2, 0, d, drill, "circle")], [{ t: "rect", x: -w / 2, y: -e / 2, w, h: e }]);
  }
  // a gas discharge tube lying down: Bourns 2027-xx-B, 8 mm across, 6 mm long, 0.8 mm leads bent at 12.7 mm
  function gdtFp() {
    return fp("GDT-8x6", "GDT Ø8 × 6 mm, axial, 12.7 mm pitch", [pad(1, -6.35, 0, 2.0, 1.1, "rect"), pad(2, 6.35, 0, 2.0, 1.1, "circle")], [{ t: "rect", x: -3, y: -4, w: 6, h: 8 }]);
  }
  // a two-lead TO-220 (TO-220-2, a SiC diode) has its leads where a three-lead one has pins 1 and 3
  const to220 = order => inline("TO-220", order.length === 2 ? 5.08 : 2.54, order, 10.4, 4.6, true);
  // multiwatt TO-220s with staggered leads, standing (KiCad TO-220-5_P3.4x3.7mm_StaggerOdd, the
  // Pentawatt of a TDA2050; TO-220-11_P3.4x5.08mm_StaggerOdd, an LM3886T): 1.7 mm between
  // neighbours, the even pins in the row by the body, the odd ones bent the stagger further out,
  // away from the tab (ST's Pentawatt V drawing: 1, 3, 5 the long leads; TI's NDA0011B). The
  // Multiwatt15 V of a TDA7293 (TO-220-15S): 1.27 mm between neighbours, the rows 5.08 mm apart,
  // a 20 mm body (ST's drawing: G 1.27, G1 17.78, M1 5.08, leads 0.75 × 0.55 mm)
  function to220Stagger(n) {
    const e = n > 11 ? 1.27 : 1.7, row = n > 5 ? 5.08 : 3.7, L = n > 5 ? 20 : 10.4, x0 = -(n - 1) / 2 * e, pads = [];
    for (let k = 1; k <= n; k++) pads.push(pad(k, +(x0 + (k - 1) * e).toFixed(3), k % 2 ? row : 0, n > 11 ? 1.7 : 1.8, n > 11 ? 1.0 : 1.1, k === 1 ? "rect" : "circle"));
    const y0 = -4.6 - 1.3;
    return fp(`TO-220-${n}S`, `TO-220-${n}, staggered leads (${n > 11 ? "Multiwatt15, TDA7293V, TDA7294V" : n > 5 ? "TO-220-11, LM3886T, TDA7265 Multiwatt11" : "Pentawatt, TDA2050, LM1875T"}), tab at the top`, pads,
      [{ t: "rect", x: -L / 2, y: y0, w: L, h: 4.6 }, { t: "line", x1: -L / 2, y1: y0 + 1.2, x2: L / 2, y2: y0 + 1.2 }]);
  }
  // R-6 (P600): a 6–10 A axial rectifier (Ø 9.1 × 9.1 mm, leads Ø 1.3 mm), 15.24 mm lead spacing
  function r6() {
    const h = 7.62, L = 9.1, D = 9.1;
    return fp("R-6", "R-6 (P600) axial rectifier, 15.24 mm lead spacing (band at pad 1, the cathode)", [pad(1, -h, 0, 3.2, 1.6, "rect", "K"), pad(2, h, 0, 3.2, 1.6, "circle", "A")],
      [{ t: "rect", x: -L / 2, y: -D / 2, w: L, h: D }, { t: "line", x1: -h + 1.7, y1: 0, x2: -L / 2, y2: 0 }, { t: "line", x1: L / 2, y1: 0, x2: h - 1.7, y2: 0 }, { t: "line", x1: -L / 2 + 1.2, y1: -D / 2, x2: -L / 2 + 1.2, y2: D / 2 }]);
  }
  // DO-201AD: a 3–5 A axial rectifier (Ø 5.3 × 9.5 mm, leads Ø 1.3 mm), 15.24 mm lead spacing
  function do201() {
    const h = 7.62, L = 9.5, D = 5.3;
    return fp("DO-201AD", "DO-201AD axial rectifier, 15.24 mm lead spacing (band at pad 1, the cathode)", [pad(1, -h, 0, 3.2, 1.6, "rect", "K"), pad(2, h, 0, 3.2, 1.6, "circle", "A")],
      [{ t: "rect", x: -L / 2, y: -D / 2, w: L, h: D }, { t: "line", x1: -h + 1.7, y1: 0, x2: -L / 2, y2: 0 }, { t: "line", x1: L / 2, y1: 0, x2: h - 1.7, y2: 0 }, { t: "line", x1: -L / 2 + 1.2, y1: -D / 2, x2: -L / 2 + 1.2, y2: D / 2 }]);
  }
  // bridge rectifiers: DIP-4 (DF-M: 7.62 × 5.08 mm, + and − on one side) and the inline SIL-4 (B…C2300-1500A:
  // 5 mm pitch, − ~ ~ +, a 19 × 3.5 mm body standing over its pins); the pads named for the pins
  // The others after KiCad's patterns (Diode_Bridge_Vishay_GBU / _KBU, Diode_Bridge_Round_D9.8mm):
  // GBU and KBU flat inline at 5.08 mm, + ~ ~ −; the round WOB on a 5.08 mm square, + ~ − ~.
  const BRIDGE_PINS = { DIP4: ["+", "-", "AC2", "AC1"], SIL4: ["-", "AC1", "AC2", "+"], GBU: ["+", "AC1", "AC2", "-"], KBU: ["+", "AC1", "AC2", "-"], WOB: ["+", "AC1", "-", "AC2"] };
  function bridgeFp(kind) {
    const names = BRIDGE_PINS[kind];
    if (kind === "GBU" || kind === "KBU") {
      const [d, dr, body] = kind === "GBU" ? [3.2, 1.6, { t: "rect", x: -11.3, y: -1.85, w: 22.6, h: 4.4 }] : [2.8, 1.4, { t: "rect", x: -11.9, y: -2.3, w: 23.8, h: 7.75 }];
      return fp(`BRIDGE-${kind}`, `Bridge rectifier, ${kind} (5.08 mm pitch, ${kind === "GBU" ? "22 × 4" : "23 × 7"} mm body standing over its pins), pins + ~ ~ −`,
        names.map((n, i) => pad(i + 1, -7.62 + i * 5.08, 0, d, dr, i ? "circle" : "rect", n)), [body, { t: "line", x1: body.x + 1, y1: body.y, x2: body.x + 1, y2: body.y + body.h }]);
    }
    if (kind === "WOB") {
      const at = [[-2.54, -2.54], [-2.54, 2.54], [2.54, 2.54], [2.54, -2.54]];
      return fp("BRIDGE-WOB", "Bridge rectifier, round WOB (Ø 9.8 mm, pins on a 5.08 mm square), pins + ~ − ~", names.map((n, i) => pad(i + 1, at[i][0], at[i][1], 2, 1, i ? "circle" : "rect", n)),
        [{ t: "circle", x: 0, y: 0, r: 4.9 }, { t: "line", x1: -4.9, y1: -4.9, x2: -3.5, y2: -4.9 }, { t: "line", x1: -4.2, y1: -5.6, x2: -4.2, y2: -4.2 }]);
    }
    if (kind === "DIP4") {
      const at = [[-3.81, -2.54], [-3.81, 2.54], [3.81, 2.54], [3.81, -2.54]];
      return fp("BRIDGE-DIP4", "Bridge rectifier, DIP-4 (7.62 × 5.08 mm), pins + − ~ ~", names.map((n, i) => pad(i + 1, at[i][0], at[i][1], 1.8, 0.9, i ? "circle" : "rect", n)),
        [{ t: "rect", x: -2.5, y: -4.2, w: 5, h: 8.4 }, { t: "line", x1: -2.5, y1: -3.2, x2: -1.5, y2: -4.2 }]);
    }
    return fp("BRIDGE-SIL4", "Bridge rectifier, inline SIL-4 (5 mm pitch), pins − ~ ~ +", names.map((n, i) => pad(i + 1, -7.5 + i * 5, 0, 2.4, 1.2, i ? "circle" : "rect", n)),
      [{ t: "rect", x: -9.5, y: -1.75, w: 19, h: 3.5 }]);
  }
  const to247 = order => inline("TO-247", 5.45, order, 15.9, 5, true, 2.6, 1.4);
  const to3p = order => inline("TO-3P", 5.45, order, 15.6, 4.8, true, 2.8, 1.5);     // Toshiba TO-3P(N), Hitachi 2SK1058
  const to264 = order => inline("TO-264", 5.45, order, 19.8, 5, true, 3, 1.6);       // TO-264 / TO-3P(L): 2SC5200, MJL3281A
  function led5() {
    return fp("LED-5MM", "LED 5 mm (flat side and square pad: cathode)", [pad(1, -1.27, 0, 1.8, 0.9, "rect", "K"), pad(2, 1.27, 0, 1.8, 0.9, "circle", "A")],
      [{ t: "circle", x: 0, y: 0, r: 2.9 }, { t: "line", x1: -2.9, y1: -1.6, x2: -2.9, y2: 1.6 }]);
  }
  function led3() {
    return fp("LED-3MM", "LED 3 mm (flat side and square pad: cathode)", [pad(1, -1.27, 0, 1.6, 0.8, "rect", "K"), pad(2, 1.27, 0, 1.6, 0.8, "circle", "A")],
      [{ t: "circle", x: 0, y: 0, r: 2.4 }, { t: "line", x1: -2.4, y1: -1.2, x2: -2.4, y2: 1.2 }]);
  }
  // potentiometers, board mount, pins 1 · wiper · 2 in a row, the shaft above them
  const POTS = { "9MM": [2.5, 9.8, 10, 1.8, 1.0, 3.5, "Alpha 9 mm"], "16MM": [5, 16, 15, 2.2, 1.2, 3.5, "Alpha 16 mm"], "24MM": [7.5, 24, 22, 2.6, 1.4, 3.5, "24 mm (Alps RK27 style)"] };
  function pot(size) {
    const [P, W, H, d, dr, sh, t] = POTS[size];
    return fp(`POT-${size}`, `Potentiometer ${t}, board mount (1 · wiper · 2)`, [pad(1, -P, 0, d, dr, "rect", "1"), pad(2, 0, 0, d, dr, "circle", "W"), pad(3, P, 0, d, dr, "circle", "2")],
      [{ t: "rect", x: -W / 2, y: -H - 2, w: W, h: H }, { t: "circle", x: 0, y: -H / 2 - 2, r: sh }]);
  }
  function trim3296() {
    return fp("TRIM-3296W", "Trimmer 3296W, 9.5 × 4.8 mm, pins 2.54 mm (1 · wiper · 2)", [pad(1, -2.54, 0, 1.6, 0.8, "rect", "1"), pad(2, 0, 0, 1.6, 0.8, "circle", "W"), pad(3, 2.54, 0, 1.6, 0.8, "circle", "2")],
      [{ t: "rect", x: -4.75, y: -2.4, w: 9.5, h: 4.8 }, { t: "circle", x: -3.9, y: -1.5, r: 0.6 }]);
  }
  // ceramic disc and silver mica capacitors (the small values in valve circuits)
  function disc(pitch, body) {   // the 7.62 mm ones (high-voltage discs) with 0.6–0.8 mm leads a 1.0 mm drill, as KiCad's C_Disc P7.50
    const [d, dr] = pitch > 7 ? [2, 1] : [1.6, 0.8], w = Math.max(pitch + 3.2, body && body.d > 0 ? +body.d + 0.4 : 0);   // a catalogue disc (Y2) as wide as it is
    return fp(`DISC-${pitch}`, `Ceramic disc / silver mica, ${pitch} mm lead spacing`, [pad(1, -pitch / 2, 0, d, dr), pad(2, pitch / 2, 0, d, dr)],
      [{ t: "rect", x: -w / 2, y: -1.4, w, h: 2.8 }]);
  }
  // axial electrolytics (the classic can, lying down) and snap-in cans for the HT reservoir
  const ECAP_AXIAL = { 20.32: [12, 8], 25.4: [16, 10], 30.48: [20, 13], 40.64: [30, 16], 50.8: [38, 22] };
  function ecapAxial(pitch) {
    const [L, D] = ECAP_AXIAL[pitch], h = pitch / 2;
    return fp(`ECAP-AXIAL-${pitch}`, `Axial electrolytic Ø${D} × ${L} mm, ${pitch} mm lead spacing (+ at the square pad)`,
      [pad(1, -h, 0, 2.2, 1.1, "rect", "+"), pad(2, h, 0, 2.2, 1.1, "circle", "-")],
      [{ t: "rect", x: -L / 2, y: -D / 2, w: L, h: D }, { t: "line", x1: -h + 1.4, y1: 0, x2: -L / 2, y2: 0 }, { t: "line", x1: L / 2, y1: 0, x2: h - 1.4, y2: 0 }, { t: "line", x1: -L / 2 + 1.5, y1: -D / 2 + 1.5, x2: -L / 2 + 3.5, y2: -D / 2 + 1.5 }, { t: "line", x1: -L / 2 + 2.5, y1: -D / 2 + 0.5, x2: -L / 2 + 2.5, y2: -D / 2 + 2.5 }]);
  }
  const SNAPIN = [20, 22, 25, 30, 35, 40];
  function snapin(D, body) {
    return fp(`SNAPIN-D${D}`, `Snap-in electrolytic Ø${D} mm, 10 mm pin spacing (+ at the square pad)`,
      [pad(1, -5, 0, 3.2, 2.0, "rect", "+"), pad(2, 5, 0, 3.2, 2.0, "circle", "-")],
      [{ t: "circle", x: 0, y: 0, r: body && body.d > 0 ? body.d / 2 : D / 2 }, { t: "line", x1: -D / 2 + 2, y1: -3, x2: -D / 2 + 5, y2: -3 }, { t: "line", x1: -D / 2 + 3.5, y1: -4.5, x2: -D / 2 + 3.5, y2: -1.5 }]);
  }
  // screw terminal blocks: 5.08 mm, or 7.5 mm for mains; the pads take the part's pin names
  function terminal(pitch, names) {
    const n = names.length, x0 = -(n - 1) / 2 * pitch, big = pitch >= 7, d = big ? 3.0 : 2.6, dr = big ? 1.5 : 1.3, W = n * pitch, H = big ? 10 : 8;
    return pin1Mark(fp(`TERM-${pitch}-${n}`, `Screw terminal, ${n} way, ${pitch} mm pitch (wire entry at the top)`, names.map((nm, i) => pad(i + 1, x0 + i * pitch, 0, d, dr, i ? "circle" : "rect", nm)),
      [{ t: "rect", x: -W / 2, y: -H / 2, w: W, h: H }, { t: "line", x1: -W / 2, y1: -H / 2 + 1.5, x2: W / 2, y2: -H / 2 + 1.5 }]));
  }
  // board-mount jacks: input (RCA, 3.5 mm) and speaker / input (6.35 mm); tip is +, sleeve −
  function jack(kind) {
    if (kind === "RCA") return pin1Mark(fp("JACK-RCA", "RCA (phono) socket, board mount, front at the bottom", [pad(1, 0, 0, 2.4, 1.3, "rect", "+"), pad(2, -3.5, 5, 3, 1.8, "circle", "-")],
      [{ t: "rect", x: -6, y: -3, w: 12, h: 13 }, { t: "line", x1: -4, y1: 10, x2: -4, y2: 13 }, { t: "line", x1: 4, y1: 10, x2: 4, y2: 13 }, { t: "line", x1: -4, y1: 13, x2: 4, y2: 13 }]));
    if (kind === "3.5") return pin1Mark(fp("JACK-3.5", "3.5 mm jack, board mount (tip +, ring unused, sleeve −), front at the bottom", [pad(1, 2.5, -2, 1.8, 1.0, "rect", "+"), pad(2, 0, 3, 1.8, 1.0, "circle", "R"), pad(3, -2.5, -2, 1.8, 1.0, "circle", "-")],
      [{ t: "rect", x: -4.5, y: -6, w: 9, h: 14 }, { t: "rect", x: -2.5, y: 8, w: 5, h: 2.5 }]));
    return pin1Mark(fp("JACK-6.35", "6.35 mm (1/4\") jack, board mount (tip +, sleeve −, switch unused), front at the bottom", [pad(1, 5, -6, 2.6, 1.5, "rect", "+"), pad(2, -5, -6, 2.6, 1.5, "circle", "-"), pad(3, 5, 0, 2.6, 1.5, "circle", "SW")],
      [{ t: "rect", x: -8, y: -11, w: 16, h: 21 }, { t: "rect", x: -5, y: 10, w: 10, h: 3 }]));
  }
  // an Amidon toroid lying on the board, its two leads side by side under it (T37: 9.5 mm, T50: 12.7 mm)
  function toroidFp(size) {
    const od = size === "T50" ? 12.7 : 9.5, sp = size === "T50" ? 5.08 : 3.81;
    return fp(`TOROID-${size}`, `Toroid ${size === "T50" ? "T50 / FT50" : "T37 / FT37"} (Ø${od} mm) lying flat, its two leads ${sp} mm apart`, [pad(1, -sp / 2, 0, 1.8, 0.9, "rect", "1"), pad(2, sp / 2, 0, 1.8, 0.9, "circle", "2")],
      [{ t: "circle", x: 0, y: 0, r: od / 2 + 0.3 }]);
  }
  // a trimmer capacitor, 5 mm class (Murata TZB4 style): two pads 5 mm apart, the round body
  function trimcapFp() {
    return fp("TRIMCAP-5MM", "Trimmer capacitor, 5 mm body (Murata TZB4 class), two pads 5 mm apart", [pad(1, -2.5, 0, 1.6, 0.8, "rect", "1"), pad(2, 2.5, 0, 1.6, 0.8, "circle", "2")],
      [{ t: "line", x1: -2.9, y1: -2.7, x2: 2.9, y2: -2.7 }, { t: "line", x1: -2.9, y1: 2.7, x2: 2.9, y2: 2.7 }]);
  }
  // RF ICs: Mini-Circuits' Micro-X (VV105: an MMIC's four leads in a cross, 1 in, 3 out, 2 and 4 ground;
  // check their PL-261 layout) and CD636 (the ADE-1 mixer: two rows of three, 2.54 mm pitch, rows 7.62 mm apart)
  function rficFp(name) {
    if (name === "MICRO-X") return smdFp("MICRO-X", "Micro-X (Mini-Circuits VV105) MMIC: 1 RF in, 3 RF out, 2 and 4 ground, the leads in a cross (check the maker's layout PL-261)",
      [smdPad(1, -1.9, 0, 1.3, 0.8, "1"), smdPad(2, 0, 1.9, 0.8, 1.3, "2"), smdPad(3, 1.9, 0, 1.3, 0.8, "3"), smdPad(4, 0, -1.9, 0.8, 1.3, "4")],
      [{ t: "circle", x: 0, y: 0, r: 0.85 }, { t: "line", x1: -3.1, y1: -0.7, x2: -3.1, y2: 0.7 }]);
    return smdFp("CD636", "CD636 (Mini-Circuits ADE-1 mixer): pads 1–3 down the left, 4–6 up the right, 2.54 mm pitch, rows 7.62 mm apart",
      [1, 2, 3].map((k, j) => smdPad(k, -3.81, -2.54 + 2.54 * j, 1.65, 1.0, String(k))).concat([4, 5, 6].map((k, j) => smdPad(k, 3.81, 2.54 - 2.54 * j, 1.65, 1.0, String(k)))),
      [{ t: "line", x1: -2.6, y1: -3.95, x2: 2.6, y2: -3.95 }, { t: "line", x1: -2.6, y1: 3.95, x2: 2.6, y2: 3.95 }, { t: "line", x1: -4.9, y1: -3.6, x2: -4.9, y2: -3.2 }]);
  }
  // a dual-gate MOSFET: SOT-143 (pin 1 the wide source, 2 drain, 3 gate 2, 4 gate 1, as the BF998) or four
  // leads in a cross (drain and source opposite, the gates between them: check your maker's lead drawing)
  function dgmosFp(name) {
    if (name === "SOT-143") return smdFp("SOT-143", "SOT-143 dual-gate MOSFET: 1 source (the wide pad), 2 drain, 3 gate 2, 4 gate 1", [smdPad(1, -0.75, 1.1, 1.0, 0.9, "S"), smdPad(2, 0.95, 1.1, 0.6, 0.9, "D"), smdPad(3, 0.95, -1.1, 0.6, 0.9, "G2"), smdPad(4, -0.95, -1.1, 0.6, 0.9, "G1")],
      [{ t: "line", x1: -1.6, y1: -0.3, x2: -1.6, y2: 0.3 }, { t: "line", x1: 1.6, y1: -0.3, x2: 1.6, y2: 0.3 }]);
    return fp("DGMOS-X4", "Dual-gate MOSFET, four leads in a cross: drain and source opposite, gate 1 and gate 2 between them (check your maker's lead drawing)", [pad(1, 0, -2.54, 1.4, 0.8, "rect", "D"), pad(2, 2.54, 0, 1.4, 0.8, "circle", "G2"), pad(3, 0, 2.54, 1.4, 0.8, "circle", "S"), pad(4, -2.54, 0, 1.4, 0.8, "circle", "G1")],
      [{ t: "circle", x: 0, y: 0, r: 4.1 }]);
  }
  // RF transformers in a 6-pin DIP-like case (Mini-Circuits X65 class, or a toroid on a header): primary 1–2 on
  // the left, secondary 3–4 on the right, CT between them when it has one
  function rfxFp(ct) {
    const pads = [pad(1, -3.81, -2.54, 1.6, 0.8, "rect", "1"), pad(2, -3.81, 2.54, 1.6, 0.8, "circle", "2"), pad(3, 3.81, -2.54, 1.6, 0.8, "circle", "3"), pad(ct ? 5 : 4, 3.81, 2.54, 1.6, 0.8, "circle", "4")];
    if (ct) pads.splice(3, 0, pad(4, 3.81, 0, 1.6, 0.8, "circle", "CT"));
    return fp(ct ? "RFX-5" : "RFX-4", `RF transformer, ${ct ? 5 : 4} pins (Mini-Circuits X65 case class): primary 1–2 left, secondary 3–4 right${ct ? ", CT between them" : ""}`, pads,
      [{ t: "rect", x: -5.3, y: -4.2, w: 10.6, h: 8.4 }, { t: "line", x1: -6.3, y1: -2.54, x2: -5.7, y2: -2.54 }]);
  }
  // a ceramic filter in its 3-pin SIP (Murata SFELF / CFULA class): IN, G, OUT 2.5 mm apart
  function cerfilFp() {
    return fp("CERFIL-SIP3", "Ceramic filter, 3-pin SIP 2.5 mm pitch (Murata SFELF / CFULA class): input, ground, output", [pad(1, -2.5, 0, 1.5, 0.8, "rect", "IN"), pad(2, 0, 0, 1.5, 0.8, "circle", "G"), pad(3, 2.5, 0, 1.5, 0.8, "circle", "OUT")],
      [{ t: "rect", x: -3.6, y: -1.8, w: 7.2, h: 3.6 }]);
  }
  // RF connectors: centre + and shell −. An edge-launch SMA (its barrel past the board's edge at the bottom),
  // a right-angle BNC and F jack (front at the bottom), and a U.FL socket
  function rfConnFp(name) {
    if (name === "SMA-EDGE") return smdFp("SMA-EDGE", "SMA jack, edge launch (50 Ω): the centre pad + between two ground pads −, the barrel past the board's edge at the bottom",
      [smdPad(1, 0, 0, 1.2, 4, "+"), smdPad(2, -2.85, 0, 1.6, 4, "-"), smdPad(3, 2.85, 0, 1.6, 4, "-")], [{ t: "rect", x: -3.8, y: 2.6, w: 7.6, h: 7.4 }]);
    if (name === "BNC-RA") return fp("BNC-RA", "BNC jack, right angle, board mount (50 Ω): centre +, two shell legs −, front at the bottom", [pad(1, 0, 0, 1.8, 1.0, "rect", "+"), pad(2, -5.08, 2.54, 3.4, 2.1, "circle", "-"), pad(3, 5.08, 2.54, 3.4, 2.1, "circle", "-")],
      [{ t: "rect", x: -7.3, y: -3, w: 14.6, h: 24 }]);
    if (name === "F-RA") return fp("F-RA", "F jack, right angle, board mount (75 Ω): centre +, two shell legs −, front at the bottom", [pad(1, 0, 0, 1.8, 1.0, "rect", "+"), pad(2, -4.5, 3, 3, 1.8, "circle", "-"), pad(3, 4.5, 3, 3, 1.8, "circle", "-")],
      [{ t: "rect", x: -7, y: -3, w: 14, h: 21 }]);
    return smdFp("UFL", "U.FL (IPEX MHF) socket, SMD, 3 × 3 mm: the centre pad + and two ground pads −", [smdPad(1, 0, 1.525, 1.0, 1.05, "+"), smdPad(2, -1.475, -0.5, 1.05, 2.2, "-"), smdPad(3, 1.475, -0.5, 1.05, 2.2, "-")],
      [{ t: "line", x1: -0.8, y1: -1.9, x2: 0.8, y2: -1.9 }, { t: "line", x1: -1.6, y1: 2.4, x2: -0.7, y2: 2.4 }, { t: "line", x1: 0.7, y1: 2.4, x2: 1.6, y2: 2.4 }]);
  }
  // SMA jack, vertical through-hole (Amphenol 132134 style): centre pin + in the middle, four
  // ground legs − on a 5.08 mm square, 6.35 mm square flange, the threaded barrel up top
  function smaVertical() {
    const g = [[-2.54, -2.54], [2.54, -2.54], [-2.54, 2.54], [2.54, 2.54]];
    return fp("SMA-V", "SMA jack (50 Ω), vertical through-hole, centre pin + and four ground legs −", [pad(1, 0, 0, 1.6, 1.0, "circle", "+"), ...g.map(([x, y], i) => pad(i + 2, x, y, 2.4, 1.4, "rect", "-"))],
      [{ t: "rect", x: -4.3, y: -4.3, w: 8.6, h: 8.6 }]);
  }
  // Neutrik NJ…FD-V 6.35 mm jacks, vertical (KiCad Jack_6.35mm_Neutrik_NJ2FD-V / NJ3FD-V /
  // NJ5FD-V): the plug goes in from above; two plastic pegs locate the body in unplated holes
  // (Ø 1.6 and Ø 2.1 mm). NJ2: tip, sleeve; NJ3: tip, ring, sleeve; NJ5: and the tip's and the
  // ring's normalling contacts, TN (the switched jack's SW) and RN
  const NJFD = { 2: [["+", 0, 0], ["-", -5.08, 5.72]], 3: [["+", 0, 0], ["R", 5.08, 5.72], ["-", -5.08, 5.72]], 5: [["+", 0, 0], ["SW", -5.08, 0.64], ["R", 5.08, 5.72], ["RN", 4.45, 10.17], ["-", -5.08, 5.72]] };
  function njfd(n) {
    const pads = NJFD[n].map(([nm, x, y], i) => pad(i + 1, x, y, nm === "+" || nm === "SW" || nm === "RN" ? 3 : 3.4, nm === "+" || nm === "SW" || nm === "RN" ? 1.2 : 1.6, i ? "circle" : "rect", nm));
    return pin1Mark(fp(`JACK-NJ${n}FD-V`, `Neutrik NJ${n}FD-V, 6.35 mm ${n === 2 ? "mono" : n === 3 ? "stereo" : "stereo, tip and ring switched"} jack, vertical (plug from above), two locating pegs`, pads,
      [{ t: "rect", x: -7.75, y: -2.28, w: 15.5, h: 16 }], [{ x: -3.18, y: 12.07, d: 1.6 }, { x: 3.81, y: 1.91, d: 2.1 }]));
  }
  // Neutrik M-series 6.35 mm jacks, horizontal (KiCad Jack_6.35mm_Neutrik_NMJ4HCD2 / NMJ6HCD2): tip,
  // sleeve and their switch contacts in two rows 16.23 mm apart, the ferrule (the front) to the left
  function neutrik(stereo) {
    const cx = 6.395, cy = 8.115, P = (n, x, y, name) => pad(n, +(x - cx).toFixed(3), +(y - cy).toFixed(3), 3, 1.4, n === 1 ? "rect" : "circle", name);
    const pads = [P(1, 0, 0, "+"), P(2, 12.7, 0, "-"), P(3, 0, 16.23, "SW"), P(4, 12.7, 16.23, "SN")];
    if (stereo) pads.push(P(5, 6.35, 0, "R"), P(6, 6.35, 16.23, "RN"));
    return pin1Mark(fp(stereo ? "JACK-NMJ6HCD2" : "JACK-NMJ4HCD2", `Neutrik ${stereo ? "NMJ6HCD2, 6.35 mm stereo" : "NMJ4HCD2, 6.35 mm mono"} jack, switched, horizontal (front to the left)`, pads,
      [{ t: "rect", x: -3.91 - cx, y: -1.985 - cy, w: 20.61, h: 20.2 }, { t: "rect", x: -6.83 - cx, y: 3.765 - cy, w: 2.92, h: 8.7 }]));
  }
  // straight pin headers, 2.54 mm (KiCad PinHeader_1xNN_P2.54mm_Vertical: Ø 1.7 mm pads, 1 mm drills), in a row
  function header(n) {
    const x0 = -(n - 1) / 2 * 2.54;
    return pin1Mark(fp(`HEADER-1x${n}`, `Pin header 1 × ${n}, 2.54 mm, straight`, Array.from({ length: n }, (_, i) => pad(i + 1, x0 + i * 2.54, 0, 1.7, 1, i ? "circle" : "rect", String(i + 1))),
      [{ t: "rect", x: x0 - 1.27, y: -1.27, w: n * 2.54, h: 2.54 }]));
  }
  // board-mount quick-connect tabs, one pin each (Keystone 1287: 6.3 mm tab, 1.32 mm hole; 1285: 4.8 mm, 1.17 mm)
  function faston(size) {
    const big = size === "6.3", w = big ? 6.35 : 4.75;
    return fp(`FASTON-${size}`, `Quick-connect tab ${size} mm (Keystone ${big ? "1287" : "1285"}), board mount`, [pad(1, 0, 0, big ? 2.8 : 2.4, big ? 1.35 : 1.2, "rect", "1")],
      [{ t: "rect", x: -w / 2 - 0.8, y: -2, w: w + 1.6, h: 4 }, { t: "line", x1: -w / 2, y1: 0, x2: -2.2, y2: 0 }, { t: "line", x1: 2.2, y1: 0, x2: w / 2, y2: 0 }]);
  }
  // a silkscreen outline's lines broken where they would cross a pad (a square pad counts as its circumcircle,
  // an oval one as the circle round its long side), 0.35 mm clear of the copper
  function breakAtPads(silk, pads) {
    const lines = [];
    silk.forEach(q => {
      const segs = q.t === "rect" ? [[q.x, q.y, q.x + q.w, q.y], [q.x + q.w, q.y, q.x + q.w, q.y + q.h], [q.x + q.w, q.y + q.h, q.x, q.y + q.h], [q.x, q.y + q.h, q.x, q.y]] : [[q.x1, q.y1, q.x2, q.y2]];
      segs.forEach(([x1, y1, x2, y2]) => {
        const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy, cut = [];
        pads.forEach(pd => {
          // a square pad counts as its circumcircle
          const r = (pd.shape === "rect" ? Math.hypot(pd.w, pd.h || pd.w) / 2 : Math.max(pd.w, pd.h || pd.w) / 2) + 0.35, fx = x1 - pd.x, fy = y1 - pd.y, b = fx * dx + fy * dy, c = fx * fx + fy * fy - r * r, disc = b * b - L2 * c;
          if (disc > 0) cut.push([(-b - Math.sqrt(disc)) / L2, (-b + Math.sqrt(disc)) / L2]);
        });
        cut.sort((a, b) => a[0] - b[0]);
        let t0 = 0;
        cut.forEach(([a, b]) => { if (a > t0 + 0.02) lines.push({ t: "line", x1: +(x1 + dx * t0).toFixed(3), y1: +(y1 + dy * t0).toFixed(3), x2: +(x1 + dx * Math.min(a, 1)).toFixed(3), y2: +(y1 + dy * Math.min(a, 1)).toFixed(3) }); t0 = Math.max(t0, b); });
        if (t0 < 0.98) lines.push({ t: "line", x1: +(x1 + dx * t0).toFixed(3), y1: +(y1 + dy * t0).toFixed(3), x2, y2 });
      });
    });
    return lines;
  }
  // Amass XT power connectors (Amass spec sheets and KiCad's Connector_AMASS), seen from above.
  // Right-angle ones (PW) lie with their mouth to the front, at the bottom (+y), over the board's
  // edge; the vertical ones (UPB, and the XT60's solder cups pushed into the board) stand with
  // their chamfered end to the left. − is always the contact at the housing's chamfered end, so
  // the male and the female of one series are mirror images. The housings' tabs and pegs solder
  // into plated mounting pads (MP, no net); the tab slots are drilled round.
  //   pads: [x of −, x of +], pin drill / pad Ø, mounting pads [[x, y]...] with their drill / pad Ø,
  //   body: [[x1, y1, x2, y2] ...] (the housing's outline, rear part first), h: height above the board
  const XT_FP = {
    "XT30PW-M": { pads: [-2.5, 2.5], drill: 1.7, d: 3.0, mp: [[-5.5, 10], [5.5, 10]], mpDrill: 1.0, mpD: 1.7, body: [[-4.95, 4.1, 4.95, 13.1]], h: 5.2 },
    "XT30PW-F": { pads: [2.5, -2.5], drill: 1.7, d: 3.0, mp: [[-5.5, 5], [5.5, 5]], mpDrill: 1.0, mpD: 1.7, body: [[-4.95, 4, 4.95, 8.05], [-4.42, 8.05, 4.42, 14.05]], h: 5.15 },
    "XT60PW-M": { pads: [3.6, -3.6], drill: 2.7, d: 4.1, mp: [[-6.75, 6], [6.75, 6]], mpDrill: 1.9, mpD: 2.6, body: [[-7.75, -1.85, 7.75, 16.35]], h: 8.45 },
    "XT60PW-F": { pads: [-3.6, 3.6], drill: 2.7, d: 4.1, mp: [[-6.75, 6], [6.75, 6]], mpDrill: 1.9, mpD: 2.6, body: [[-7.75, -1.85, 7.75, 15.35]], h: 8.4 },
    "XT90PW-M": { pads: [5.45, -5.45], drill: 3.9, d: 6.4, mp: [[-9.45, 9.4], [9.45, 9.4]], mpDrill: 2.1, mpD: 2.9, body: [[-10.4, -2.5, 10.4, 24.6]], h: 10.2 },
    "XT90PW-F": { pads: [-5.45, 5.45], drill: 3.9, d: 6.4, mp: [[-9.45, 8.9], [9.45, 8.9]], mpDrill: 2.1, mpD: 2.9, body: [[-10.4, -2.5, 10.4, 22.9]], h: 10.2 },
    "XT30UPB-M": { pads: [-2.5, 2.5], drill: 1.8, d: 3.0, body: [[-5.1, -2.6, 5.1, 2.6]], ch: 1.7, h: 10.7, up: true },
    "XT30UPB-F": { pads: [-2.5, 2.5], drill: 1.8, d: 3.0, body: [[-5.1, -2.6, 5.1, 2.6]], ch: 1.7, h: 9.4, up: true },
    "XT60-M": { pads: [-3.6, 3.6], drill: 4.5, d: 6.0, body: [[-7.75, -4.05, 7.75, 4.05]], ch: 2.75, h: 16, up: true },
    "XT60-F": { pads: [-3.6, 3.6], drill: 4.5, d: 6.0, body: [[-7.75, -4.05, 7.75, 4.05]], ch: 2.75, h: 15.7, up: true }
  };
  // the mating parts by series (Amass drawings, rounded): a male's pin Ø, the shroud's wall, the mouth's
  // depth (how far the female's insert goes in) and the chamfer at the housing's − end
  const XT_MATE = { XT30: { pin: 2.0, wall: 0.8, dep: 5, cf: 1.0 }, XT60: { pin: 3.5, wall: 1.0, dep: 7.7, cf: 1.6 }, XT90: { pin: 4.5, wall: 1.2, dep: 10, cf: 2.0 } };
  function xtFp(model) {
    const X = XT_FP[model], [xm, xp] = X.pads, silk = [], sign = (x, y, plus) => { silk.push({ t: "line", x1: x - 0.8, y1: y, x2: x + 0.8, y2: y }); if (plus) silk.push({ t: "line", x1: x, y1: y - 0.8, x2: x, y2: y + 0.8 }); };
    X.body.forEach(([x1, y1, x2, y2]) => {
      if (!X.ch) return silk.push({ t: "rect", x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
      // the upright housing, its − end's corners chamfered, drawn 0.8 mm out so its big pads leave it whole
      const o = 0.8; x1 -= o; y1 -= o; x2 += o; y2 += o;
      const c = X.ch + o * 0.4, pts = [[x1 + c, y1], [x2, y1], [x2, y2], [x1 + c, y2], [x1, y2 - c * 0.9], [x1, y1 + c * 0.9]];
      pts.forEach((p, k) => { const q = pts[(k + 1) % pts.length]; silk.push({ t: "line", x1: p[0], y1: p[1], x2: q[0], y2: q[1] }); });
    });
    // + and − behind their pads
    const sy = Math.min(X.body[0][1] - (X.up ? 0.8 : 0), -X.d / 2) - 1.4;
    sign(xm, sy, false); sign(xp, sy, true);
    const pads = [pad(1, xm, 0, X.d, X.drill, "rect", "-"), pad(2, xp, 0, X.d, X.drill, "circle", "+")];
    (X.mp || []).forEach(([x, y], k) => pads.push(pad(3 + k, x, y, X.mpD, X.mpDrill, "circle", "MP")));
    // the outline's lines broken where they would cross a pad (the rear of a right-angle housing runs
    // between its pins, its sides past the mounting tabs)
    const lines = breakAtPads(silk, pads);
    silk.length = 0; silk.push(...lines);
    const kind = X.up ? (model.startsWith("XT60-") ? "solder cups upright in the board" : "vertical") : "right-angle, mouth at the bottom";
    const f = fp(`AMASS-${model}`, `Amass ${model} power connector, ${kind}`, pads, silk);
    f.xt = { model, h: X.h, up: !!X.up, body: X.body, ch: X.ch || 0, male: /-M$/.test(model), mate: XT_MATE[model.slice(0, 4)] }; f.zHeight = X.h;
    // the mouth may sit flush with the board's edge: no courtyard margin beyond it
    if (!X.up) f.box[3] = Math.max(...X.body.map(b => b[3]));
    return f;
  }
  // Molex wire-to-board headers (the part's family, pin count and mount: cad-components.js MOLEX), seen
  // from above. Checked (2026-12) against Molex's own sales drawings, cited by document and page:
  //   KK 254 vertical: SDAE-6410-N p. 1–2 (2.54·N wide, 5.8 mm deep, 11.7 mm high, base 3.18, pins to 10.67);
  //     right-angle: SDA-7478 (Ø 1.8 mm pads, 1.19 mm holes, 3.68 mm behind to 7.75 mm in front, 6.5 mm high;
  //     summary: tails 3.58 mm, 1.6 mm board).
  //   Mini-Fit Jr. vertical: catalogue K-18 p. 1 (12.8 mm high, 9.6 mm deep, span + 5.4); right-angle: 55690002-SD
  //     p. 2 (rows 5.5 mm, Ø 3 pegs 7.30 in front, 13.9 in front to 1.1 behind, 9.6 mm high).
  //   Micro-Fit 3.0 vertical: SD-43045-005 rev G p. 1 (2.47 behind row 1, Ø 1.02 pegs 3 mm outside the end
  //     columns 3.94 behind, 9.91 high); right-angle: SD-43045-001 rev H1 p. 1 (8.92 in front, 0.99 behind,
  //     7.37 high, Ø 3 pegs 4.32 in front, 2.15 in from the end columns).
  //   KK 396 vertical: SDA-41791 R2 p. 1 and table p. 14 (friction wall on the rear, 4.90 behind and 5.11 in
  //     front of the pins, base 3.30 high, pins 11.43 above it); right-angle: SDA-41792 L1 p. 1–2 (the wafer
  //     5.41 in front of the tails, 3.30 thick, the wall over the pins to 16.74, 10.01 high, the pins 5.11 above
  //     the board, 11.43 past the wafer).
  //   PicoBlade vertical: 530470000-SD rev B p. 1 (±1.5 past the end pins, 4.2 high, floor 1.18, pins 2.25
  //     above it); right-angle: 530480001-SD rev B p. 1 (5.5 deep: 1.05 behind, 4.45 in front; 3.5 high).
  //   SL vertical: SDA-70543 p. 1 (B − A + 2 × 1.02 mm walls: 2.545 mm past the end pins, 2.415 for 2 pins;
  //     5.08 deep, 11.43 + 0.38 standoff high, base 2.92, pins to about 8.9); right-angle: SDA-70553 rev M p. 1
  //     (Ø 1.75 pads, 1.09 holes, the shroud 13.21 in front of the tails to 0.38 behind, the mouth 8.89 deep,
  //     the same width (the table's B is inside the 1.02 mm walls), 6.99 high, the pin row 2.54 above the board).
  // Pads, holes and pegs agree with KiCad's Connector_Molex footprints where KiCad has one. Each spec in
  // KiCad's own frame: pin 1 at (0, 0), the row along +x, a dual row's second row at +y (Molex numbers row by
  // row: 1 … n/2, then n/2 + 1 … n).
  //   pad [w, h] and dr (drill), body [x1, y1, x2, y2] past the first and last pin (x2 counted from the
  //   last column; a function of the pin count where the ends differ), latch [width (0: the pins' span), y,
  //   depth]: the latch's ramp, centred, h the housing's height, wall: 1 (the KK's friction-lock wall, on the
  //   +y side of a vertical one) or 4 (a shroud), plate (a right-angle KK 254: where its upright plate ends in
  //   front of the pins, KiCad's frame turned), roof (a right-angle KK 396: the wafer's thickness, the wall over
  //   the pins), pinTop (vertical: the pins' tips), pinZ (right-angle: the pins' height over the board), tip
  //   (right-angle: how far in front of the tails the pins reach, where past the housing), pegs: the locating
  //   pegs' unplated holes, rot: the housing lies at −y in KiCad's frame (turned half round here, so every
  //   right-angle one opens to the front, +y, as the XT ones do)
  const SL_END = n => (n === 2 ? 2.415 : 2.545);
  // Mega-Fit: the housing 3.175 mm past the end columns, 4.175 for the 2-circuit one (8.35 wide: SD-76825-0100 p. 4,
  // SD-76829-0100 p. 4, dim A)
  const MEGA_END = n => (n === 2 ? 4.175 : 3.175);
  const MOLEX_FP = {
    KK254: { p: 2.54, black: false,
      V: { pad: [1.74, 2.19], dr: 1.19, body: [-1.27, -2.92, 1.27, 2.88], h: 11.7, base: 3.18, pinTop: 10.67, wall: 1, title: "KK 254 vertical (6410)" },
      RA: { pad: [1.8, 1.8], dr: 1.19, body: [-1.27, -7.75, 1.27, 3.68], h: 6.5, wall: 1, plate: 1.6, rot: true, title: "KK 254 right-angle (7478)" } },
    MINIFIT: { p: 4.2, rp: 5.5, black: false,
      V: { pad: [2.7, 3.3], dr: 1.4, body: [-2.7, -2.25, 2.7, 7.35], latch: [3.4, 7.35, 1.4], h: 12.8, base: 2, pinTop: 10.5, wall: 4, title: "Mini-Fit Jr. vertical (5566)" },
      RA: { pad: [2.7, 3.7], dr: 1.8, body: [-2.7, -13.9, 2.7, -1.1], h: 9.6, wall: 4, rot: true, pegs: "mfj", title: "Mini-Fit Jr. right-angle (5569)" } },
    MICROFIT: { p: 3, rp: 3, black: true,
      V: { pad: [1.5, 1.5], dr: 1.02, body: [-3.575, -2.47, 3.575, 4.9], latch: [1.4, 4.9, 1.4], h: 9.91, base: 2, pinTop: 8, wall: 4, pegs: "mf3v", title: "Micro-Fit 3.0 vertical (43045)" },
      RA: { pad: [1.5, 1.5], dr: 1.02, body: [-3.575, -8.92, 3.575, 0.99], h: 7.37, wall: 4, rot: true, pegs: "mf3r", title: "Micro-Fit 3.0 right-angle (43045)" } },
    KK396: { p: 3.96, black: false,
      V: { pad: [3.16, 4.1], dr: 1.7, body: [-1.905, -5.11, 1.905, 4.9], h: 11.33, base: 3.3, pinTop: 14.73, wall: 1, title: "KK 396 vertical (41791)" },
      RA: { pad: [3.16, 4.1], dr: 1.7, body: [-1.905, -16.74, 1.905, -5.41], h: 10.01, wall: 1, roof: 3.3, pinZ: 5.11, tip: 20.14, rot: true, title: "KK 396 right-angle (41792)" } },
    PICOBLADE: { p: 1.25, black: false,
      V: { pad: [0.8, 1.3], dr: 0.5, body: [-1.5, -2.05, 1.5, 1.15], h: 4.2, base: 1.18, pinTop: 3.43, wall: 4, title: "PicoBlade vertical (53047)" },
      RA: { pad: [0.8, 1.3], dr: 0.5, body: [-1.5, -1.05, 1.5, 4.45], h: 3.5, wall: 4, title: "PicoBlade right-angle (53048)" } },
    SL: { p: 2.54, black: true,
      V: { pad: [1.74, 1.74], dr: 1.09, body: n => [-SL_END(n), -2.54, SL_END(n), 2.54], latch: [0, 2.54, 1.5], h: 11.81, base: 2.92, pinTop: 8.9, wall: 4, title: "SL vertical (70543)" },
      RA: { pad: [1.75, 1.75], dr: 1.09, body: n => [-SL_END(n), -13.21, SL_END(n), 0.38], h: 6.99, wall: 4, pinZ: 2.54, mouth: 8.89, rot: true, title: "SL right-angle (70553)" } },
    MEGAFIT: { p: 5.7, black: true,
      V: { pad: [3.7, 3.7], dr: 1.8, rp: 5.7, body: n => [-MEGA_END(n), -3.31, MEGA_END(n), 9.17], latch: [3.4, 9.17, 1.55], h: 14.8, base: 2.5, pinTop: 12.3, wall: 4, pegs: "megav", ears: [4.5, 7.55], title: "Mega-Fit vertical (76829)" },
      RA: { pad: [3.7, 3.7], dr: 1.8, rp: 5.5, body: n => [-MEGA_END(n), -15.9, MEGA_END(n), -1.1], h: 14.53, wall: 4, pinZ: 6.65, rot: true, pegs: "mfj", title: "Mega-Fit right-angle (76825)" } },
    ULTRAFIT: { p: 3.5, black: true,
      V: { pad: [1.7, 1.7], dr: 1.02, rp: 4.6, body: [-2.25, -2.7, 2.25, 7.3], latch: [7.8, -6.01, 3.31], h: 11.8, base: 2, pinTop: 9.5, wall: 4, pegs: "ufv", title: "Ultra-Fit vertical (172298)" } },
    // Milli-Grid (SD-87831-0001 vertical, SD-87833-0001 right-angle): Ø 0.9 mm holes 2 mm apart both ways, the housing
    // 2.325 mm past the end columns (C = A + 4.65), numbered in pairs across the rows (zig: 1 and 2 in the first column).
    // Vertical: 6.3 mm deep about the rows, 6.4 mm high, the pins 3.9 − 3.6 = 0.3 mm under the top. Right-angle: 6.4 mm
    // deep from the front row of tails to the mouth (that row 1.7 mm behind the shroud's floor face, the other 2 mm further
    // back), 6.3 mm high, the contacts 2.15 and 4.15 mm over the board, the mouth 3.9 mm deep
    MILLIGRID: { p: 2, rp: 2, black: true, zig: true,
      V: { pad: [1.35, 1.35], dr: 0.9, body: [-2.325, -2.15, 2.325, 4.15], h: 6.4, base: 1.7, pinTop: 6.1, wall: 4, title: "Milli-Grid vertical (87831)" },
      RA: { pad: [1.35, 1.35], dr: 0.9, body: [-2.325, -6.4, 2.325, 0], h: 6.3, wall: 4, pinZ: 3.15, mouth: 3.9, rot: true, title: "Milli-Grid right-angle (87833)" } },
    // C-Grid III (SDA-90130 rev CA6, both styles on one drawing): Ø 1.0 mm holes on a 2.54 mm grid, the housing B = A + 4.88
    // long (2.44 mm past the end columns), 9.75 mm across the rows and centred on them, numbered in pairs across the rows
    // (CKT # 1 and # 2 in the first column). Straight: 10.9 mm high, the pins 7.6 − 6.75 mm under the mouth. Right-angle:
    // 9.75 mm high (the rows 3.6 and 6.15 mm over the board), the mouth 7.68 + 2.858 mm in front of the near row of tails,
    // the housing's end walls 0.36 mm behind it, the far row 2.54 mm further back
    CGRID3: { p: 2.54, rp: 2.54, black: true, zig: true,
      V: { pad: [1.7, 1.7], dr: 1, body: [-2.44, -3.605, 2.44, 6.145], h: 10.9, base: 1, pinTop: 10.05, wall: 4, title: "C-Grid III vertical (90130-1)" },
      RA: { pad: [1.7, 1.7], dr: 1, body: [-2.44, -10.538, 2.44, 0.362], h: 9.75, wall: 4, pinZ: 4.875, mouth: 7.68, rot: true, title: "C-Grid III right-angle (90130-3)" } }
  };
  // the pegs' holes by column count: Mini-Fit Jr. right-angle Ø 3 mm, one under the middle of a 1- or 2-column
  // housing, else under the first and last columns; Micro-Fit right-angle Ø 3 mm, one in the middle up to 3
  // columns, else 2.15 mm in from the first and last (SD-43045-001 p. 1); Micro-Fit vertical Ø 1.02 mm, 3 mm outside
  const molexPegs = (kind, cols, p) => {
    const xl = (cols - 1) * p;
    if (kind === "mfj") return (cols <= 2 ? [xl / 2] : [0, xl]).map(x => ({ x, y: -7.3, d: 3 }));
    if (kind === "mf3r") return (cols <= 3 ? [xl / 2] : [2.15, xl - 2.15]).map(x => ({ x, y: -4.32, d: 3 }));
    if (kind === "mf3v") return [-3, xl + 3].map(x => ({ x, y: 3.94, d: 1.02 }));
    // Mega-Fit vertical (SD-76829-0100 p. 2): Ø 3 mm, 5.17 mm outside the end columns (6.17 for 2 circuits), 0.325 mm
    // past the second row
    // Ultra-Fit vertical (SD-172298-1000 p. 2): one Ø 1.6 mm peg 1.75 mm in from the first column, 2.23 mm past row 2
    if (kind === "ufv") return [{ x: 1.75, y: 6.83, d: 1.6 }];
    if (kind === "megav") { const o = cols === 1 ? 6.17 : 5.17; return [-o, xl + o].map(x => ({ x, y: 6.025, d: 3 })); }
    return [];
  };
  function molexFp(fam, mount, n) {
    const F = MOLEX_FP[fam], S = F[mount], L = root.CadLib, M = L && L.MOLEX && Object.values(L.MOLEX).find(m => m.fp === fam);
    if (!F || !S || !M || !(M[mount === "RA" ? "ra" : "v"] || []).includes(n)) return null;
    const rows = M.rows, cols = n / rows, xl = (cols - 1) * F.p, k = S.rot ? -1 : 1, dx = S.rot ? xl / 2 : -xl / 2, rp = S.rp || F.rp || 0;
    // KiCad's frame to ours: turned half round where the housing lies at −y, the columns centred on x = 0
    const T = (x, y) => [+(k * x + dx).toFixed(3), +(k * y).toFixed(3)];
    const box = (x1, y1, x2, y2) => { const [a, b] = T(x1, y1), [c, d] = T(x2, y2); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; };
    const pads = [], ring = Math.min(...S.pad) - S.dr < 0.6;
    for (let i = 0; i < n; i++) {
      // Milli-Grid pairs across the rows (pin 1 at the origin; on a right-angle one in the row behind, SD-87833 CKT # 1); the others row by row
      const r = F.zig ? (S.rot ? 1 - (i % 2) : i % 2) : Math.floor(i / cols), c = F.zig ? Math.floor(i / 2) : i % cols, [x, y] = T(c * F.p, r * rp);
      pads.push({ ...pad(i + 1, x, y, S.pad[0], S.dr, i ? "circle" : "rect", String(i + 1)), h: S.pad[1], ...(ring ? { pitchRing: true } : {}) });
    }
    const SB = typeof S.body === "function" ? S.body(n) : S.body, body = box(SB[0], SB[1], xl + SB[2], SB[3]);
    const lw = S.latch && (S.latch[0] || xl), latch = S.latch ? box(xl / 2 - lw / 2, S.latch[1], xl / 2 + lw / 2, S.latch[1] + S.latch[2]) : null;
    const holes = S.pegs ? molexPegs(S.pegs, cols, F.p).map(h => { const [x, y] = T(h.x, h.y); return { x, y, d: h.d }; }) : [];
    const silk = [{ t: "rect", x: body[0], y: body[1], w: body[2] - body[0], h: body[3] - body[1] }];
    // Mega-Fit vertical: ears out to the pegs past the housing's ends (KiCad's 76829 outline, 4.5–7.55 mm behind row 1)
    const ears = [];
    if (S.ears) holes.forEach(h => { const [, ya] = T(0, S.ears[0]), [, yb] = T(0, S.ears[1]), e = h.x < 0 ? body[0] : body[2];
      silk.push({ t: "line", x1: h.x, y1: ya, x2: e, y2: ya }, { t: "line", x1: h.x, y1: yb, x2: e, y2: yb });
      ears.push([Math.min(e, h.x - h.d / 2), Math.min(ya, yb), Math.max(e, h.x + h.d / 2), Math.max(ya, yb)].map(v => +v.toFixed(3))); });
    if (latch) silk.push({ t: "line", x1: latch[0], y1: latch[1], x2: latch[0], y2: latch[3] }, { t: "line", x1: latch[0], y1: latch[3], x2: latch[2], y2: latch[3] }, { t: "line", x1: latch[2], y1: latch[3], x2: latch[2], y2: latch[1] });
    // pin 1: an arrow pointing at it from outside the housing's end
    const p1 = pads[0], ex = p1.x < 0 ? body[0] - 0.4 : body[2] + 0.4, sx = p1.x < 0 ? -1 : 1;
    const lines = breakAtPads(silk, pads);
    lines.push({ t: "line", x1: ex + sx * 0.8, y1: p1.y - 0.5, x2: ex, y2: p1.y }, { t: "line", x1: ex, y1: p1.y, x2: ex + sx * 0.8, y2: p1.y + 0.5 });
    const kind = mount === "RA" ? "right-angle, mouth at the bottom" : "vertical";
    const f = fp(`MOLEX-${fam}-${mount}-${n}`, `Molex ${M.name} header, ${rows === 2 ? `2 × ${cols}` : `1 × ${n}`}, ${F.p} mm, ${kind} (${M.pn(n, mount === "RA")})`, pads, lines, holes);
    const tip = S.tip ? T(0, -S.tip)[1] : undefined;
    f.molex = { fam, ra: mount === "RA", n, rows, cols, p: F.p, rp, body, latch, h: S.h, plate: S.plate, mouth: S.mouth, roof: S.roof, pinZ: S.pinZ, tip, base: S.base || 0, pinTop: S.pinTop || S.h, wall: S.wall, black: F.black, rot: !!S.rot, ears };
    f.zHeight = Math.max(S.h, mount === "RA" ? 0 : S.pinTop || 0);
    // the pegs inside the courtyard (Mega-Fit's stand past the housing's ends)
    holes.forEach(h => { const r = h.d / 2 + 0.5; f.box = [Math.min(f.box[0], h.x - r), Math.min(f.box[1], h.y - r), Math.max(f.box[2], h.x + r), Math.max(f.box[3], h.y + r)].map(v => +v.toFixed(3)); });
    // a right-angle one's mouth (or its pins, where they reach past it) may sit flush with the board's edge:
    // no courtyard margin beyond it
    if (mount === "RA") f.box[3] = Math.max(body[3], tip || -Infinity);
    return f;
  }
  // fuse holders: clips for 5 × 20 mm (Littelfuse 519, pins 5 mm apart, clips 20.6 mm) and 6.3 × 32 mm
  // (Littelfuse 102071, 7.6 and 34.7 mm) cartridges, each clip on two pins; a TR5 subminiature fuse
  // (Littelfuse 372/395, Ø 8.5 mm, 5.08 mm)
  const FUSES = { "5X20": [20.6, 5, 2, 1, 20, 5.2, "5 × 20 mm, Littelfuse 519 clips"], "6.3X32": [34.7, 7.6, 3, 2, 32, 6.6, "6.3 × 32 mm, Littelfuse 102071 clips"] };
  function fuseFp(kind) {
    if (kind === "TR5") return fp("FUSE-TR5", "TR5 subminiature fuse (Ø 8.5 mm), 5.08 mm, or its socket", [pad(1, -2.54, 0, 2, 1, "rect", "1"), pad(2, 2.54, 0, 2, 1, "circle", "2")], [{ t: "circle", x: 0, y: 0, r: 4.25 }]);
    const [L, P, d, dr, , D, t] = FUSES[kind], h = L / 2;
    return fp(`FUSE-${kind}`, `Fuse holder for ${t}`, [pad(1, -h, 0, d, dr, "rect", "1"), pad(2, +(-h + P).toFixed(3), 0, d, dr, "rect", "1"), pad(3, +(h - P).toFixed(3), 0, d, dr, "circle", "2"), pad(4, h, 0, d, dr, "circle", "2")],
      [{ t: "rect", x: -h - d / 2 - 0.5, y: -D / 2 - 0.3, w: L + d + 1, h: D + 0.6 }, { t: "line", x1: -h + P + d / 2 + 0.6, y1: 0, x2: h - P - d / 2 - 0.6, y2: 0 }]);
  }
  // disc parts standing on two leads, seen from above (the disc edge-on): varistors (MOV, KiCad
  // RV_Disc) and inrush thermistors (NTC); Ø d, lead pitch p, the disc's thickness w
  function discPart(kind, d, p, w, lead) {
    const dr = +(lead + 0.4).toFixed(2), pd = Math.max(1.8, dr + 0.9);
    return fp(`${kind}-D${d}-P${p}`, `${kind === "MOV" ? "Varistor" : "Inrush NTC thermistor"} disc Ø ${d} mm, ${p} mm lead pitch`, [pad(1, -p / 2, 0, pd, dr, "rect", "1"), pad(2, p / 2, 0, pd, dr, "circle", "2")],
      [{ t: "rect", x: -d / 2, y: -w / 2, w: d, h: w }]);
  }
  // relays, KiCad's Relay_THT patterns (the datasheet's pin numbers), each pad named for the part's
  // pin: coil A1 A2, poles COM 11/21, NC 12/22, NO 14/24
  const RELAY_FP = {
    "G5LE-1": { pads: [[1, 0, 0, "11"], [2, -6, 2, "A1"], [3, -6, 14.2, "14"], [4, 6, 14.2, "12"], [5, 6, 2, "A2"]], d: 2.5, dr: 1.3, box: [-8.5, -2.91, 17, 23.11], title: "Omron G5LE-1 relay, SPDT (KiCad Relay_SPDT_Omron-G5LE-1)" },
    "G5V-2": { pads: [[1, 0, 0, "A1"], [4, 0, 7.62, "11"], [6, 0, 12.7, "12"], [8, 0, 17.78, "14"], [9, 7.62, 17.78, "24"], [11, 7.62, 12.7, "22"], [13, 7.62, 7.62, "21"], [16, 7.62, 0, "A2"]], d: 1.4, dr: 0.7, box: [-1.54, -1.55, 10.64, 20.85], title: "Omron G5V-2 relay, DPDT (KiCad Relay_DPDT_Omron_G5V-2)" },
    // from the datasheets' PCB patterns, top view: G6K-2P 2 × 4 pins 2.54 mm apart, the rows 5.08 mm
    // apart, 0.85 mm holes, body 10 × 6.5 mm; TQ2 2 × 5 places 2.54 mm apart (5 and 6 not fitted),
    // the rows 7.62 mm apart, 1.0 mm holes, body 14 × 9 mm
    "G6K-2": { pads: [[1, 0, 0, "A1"], [2, 0, 2.54, "12"], [3, 0, 5.08, "11"], [4, 0, 7.62, "14"], [5, 5.08, 7.62, "24"], [6, 5.08, 5.08, "21"], [7, 5.08, 2.54, "22"], [8, 5.08, 0, "A2"]], d: 1.4, dr: 0.85, box: [-0.71, -1.19, 6.5, 10], title: "Omron G6K-2P relay, DPDT (datasheet PCB holes)" },
    "TQ2": { pads: [[1, 0, 0, "A1"], [2, 0, 2.54, "12"], [3, 0, 5.08, "11"], [4, 0, 7.62, "14"], [7, 7.62, 7.62, "24"], [8, 7.62, 5.08, "21"], [9, 7.62, 2.54, "22"], [10, 7.62, 0, "A2"]], d: 1.6, dr: 1.0, box: [-0.69, -1.92, 9, 14], title: "Panasonic TQ2 relay, DPDT (datasheet PC board pattern)" }
  };
  function relayFp(k) {
    const r = RELAY_FP[k];
    return fp(`RELAY-${k}`, r.title, r.pads.map(([n, x, y, nm], i) => pad(n, x, y, r.d, r.dr, i ? "circle" : "rect", nm)), [{ t: "rect", x: r.box[0], y: r.box[1], w: r.box[2], h: r.box[3] }]);
  }
  // a mains common-mode choke, Schaffner RN housing (datasheet's mechanical data, top view): pins 3 4
  // above 1 2, a apart along each winding and b between the windings; the potted body l × w centred
  function cmcFp(k) {
    const h = root.CadLib.CMC_HOUSINGS[k], d = h.pin + 0.4, pd = Math.max(d + 1, 2);
    const pads = [["1", 0, h.b], ["2", h.a, h.b], ["3", 0, 0], ["4", h.a, 0]].map(([n, x, y], i) => pad(n, x, y, pd, d, i ? "circle" : "rect", n));
    return fp(`CMC-${k}`, `Schaffner ${k} common-mode choke housing`, pads, [{ t: "rect", x: (h.a - h.l) / 2, y: (h.b - h.w) / 2, w: h.l, h: h.w }]);
  }
  // a vactrol (KiCad OptoDevice PerkinElmer_VTL5C): the LED's leads (K pin 1, A pin 2) at one end of
  // the body, the cell's at the other
  const vtl5c = () => fp("VTL5C", "Vactrol VTL5C, axial (KiCad PerkinElmer_VTL5C)", [pad(1, 0, 0, 1.4, 0.7, "rect", "K"), pad(2, 0, 3.8, 1.4, 0.7, "circle", "A"), pad(3, 15, -0.64, 1.4, 0.7, "circle", "1"), pad(4, 15, 4.44, 1.4, 0.7, "circle", "2")],
    [{ t: "rect", x: 2.5, y: -1.6, w: 10, h: 7.2 }]);
  // a neon lamp (NE-2: a 6 mm bulb) standing on its two leads, 2.54 mm apart
  const neonFp = () => fp("NEON-T2", "Neon lamp NE-2, standing (6.4 mm bulb), leads 2.54 mm", [pad(1, 0, 0, 1.6, 0.8, "rect", "A"), pad(2, 2.54, 0, 1.6, 0.8, "circle", "K")],
    [{ t: "circle", x: 1.27, y: 0, r: 3.3 }]);
  // a 6 mm tactile push button (KiCad SW_PUSH_6mm): each side's two pads joined inside
  const push6 = () => fp("SW-PUSH-6MM", "Tactile push button 6 × 6 mm (KiCad SW_PUSH_6mm)", [pad(1, 0, 0, 2, 1.1, "rect", "1"), pad(2, 6.5, 0, 2, 1.1, "circle", "1"), pad(3, 0, 4.5, 2, 1.1, "circle", "2"), pad(4, 6.5, 4.5, 2, 1.1, "circle", "2")],
    [{ t: "rect", x: 0.25, y: -0.75, w: 6, h: 6 }, { t: "circle", x: 3.25, y: 2.25, r: 1.75 }]);
  // a rotary encoder with push switch (Alps EC11E, vertical): A · C · B on 2.5 mm at one side, the switch's two
  // pins 5 mm apart 14.5 mm across from them, the two mounting lugs between (their slots drilled round)
  const ec11 = () => fp("ENC-EC11", "Rotary encoder with push switch, Alps EC11E vertical (A · C · B, switch opposite)",
    [pad(1, -7.25, -2.5, 1.8, 1.0, "rect", "A"), pad(2, -7.25, 0, 1.8, 1.0, "circle", "C"), pad(3, -7.25, 2.5, 1.8, 1.0, "circle", "B"), pad(4, 7.25, -2.5, 1.8, 1.0, "circle", "S1"), pad(5, 7.25, 2.5, 1.8, 1.0, "circle", "S2")],
    [{ t: "rect", x: -6, y: -6.25, w: 12, h: 12.5 }, { t: "circle", x: 0, y: 0, r: 3 }], [{ x: 0, y: -5.6, d: 2.2 }, { x: 0, y: 5.6, d: 2.2 }]);
  // a servo's lead on a 3-pin header: ground (brown), supply (red), signal (orange), as its plug has them
  const servoHdr = () => fp("SERVO-HDR", "Servo lead on a 3-pin header, 2.54 mm (GND · V+ · signal)", [pad(1, -2.54, 0, 1.7, 1.0, "rect", "GND"), pad(2, 0, 0, 1.7, 1.0, "circle", "V+"), pad(3, 2.54, 0, 1.7, 1.0, "circle", "SIG")],
    [{ t: "rect", x: -3.81, y: -1.27, w: 7.62, h: 2.54 }]);
  // an infrared receiver (VS1838B, TSOP382xx): three leads 2.54 mm apart, seen from the lens OUT · GND · VS
  const irRx = () => fp("IR-RX", "Infrared receiver, 3 leads 2.54 mm apart (OUT · GND · VS, lens to the front)", [pad(1, -2.54, 0, 1.6, 0.8, "rect", "OUT"), pad(2, 0, 0, 1.6, 0.8, "circle", "GND"), pad(3, 2.54, 0, 1.6, 0.8, "circle", "VS")],
    [{ t: "rect", x: -3.8, y: -2.6, w: 7.6, h: 4.2 }]);
  // the ACS712 module (31 × 13 mm): a 2-way screw terminal for the current at one end, a 3-pin header at the other
  const acsMod = () => fp("ACS712-MOD", "ACS712 current sensor module, 31 × 13 mm (screw terminal IP+ · IP−; header VCC · OUT · GND)",
    [pad(1, -11.5, -2.54, 2.6, 1.3, "rect", "IP+"), pad(2, -11.5, 2.54, 2.6, 1.3, "circle", "IP-"), pad(3, 13, -2.54, 1.7, 1.0, "circle", "VCC"), pad(4, 13, 0, 1.7, 1.0, "circle", "OUT"), pad(5, 13, 2.54, 1.7, 1.0, "circle", "GND")],
    [{ t: "rect", x: -15.5, y: -6.5, w: 31, h: 13 }]);
  // a stepper driver module (Pololu's A4988 or DRV8825 carrier, 15.2 × 20.3 mm): two rows of eight pins 12.7 mm apart
  const stepDrv = () => fp("STEPDRV-16", "Stepper driver module A4988 / DRV8825, 2 × 8 pins, rows 12.7 mm apart (EN … DIR; VMOT … GND)",
    [...["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"].map((n, i) => pad(i + 1, -6.35, -8.89 + 2.54 * i, 1.7, 1.0, i ? "circle" : "rect", n)),
      ...["VMOT", "GNDM", "2B", "2A", "1A", "1B", "VDD", "GND"].map((n, i) => pad(i + 9, 6.35, -8.89 + 2.54 * i, 1.7, 1.0, "circle", n))],
    [{ t: "rect", x: -7.62, y: -10.16, w: 15.24, h: 20.32 }]);
  // the DFPlayer Mini (DFRobot DFR0299, 20.3 × 20.3 mm): two rows of eight pins 17.78 mm (700 mil) apart; pin 1 VCC top left,
  // 9 IO1 bottom right, 16 BUSY top right (its sheet, figure 5.1)
  const dfplayerFp = () => fp("DFPLAYER-16", "DFPlayer Mini MP3 module, 2 × 8 pins, rows 17.78 mm apart (VCC … SPK2; IO1 … BUSY)",
    [...["VCC", "RX", "TX", "DAC_R", "DAC_L", "SPK1", "GND", "SPK2"].map((n, i) => pad(i + 1, -8.89, -8.89 + 2.54 * i, 1.7, 1.0, i ? "circle" : "rect", n)),
      ...["IO1", "GND", "IO2", "ADKEY1", "ADKEY2", "USB+", "USB-", "BUSY"].map((n, i) => pad(i + 9, 8.89, 8.89 - 2.54 * i, 1.7, 1.0, "circle", n))],
    [{ t: "rect", x: -10.16, y: -10.16, w: 20.32, h: 20.32 }]);
  // the TMC2208/TMC2209 SilentStepStick (Watterott v2): the same 16 pins, and on its top edge DIAG and INDEX 2.54 and 5.08 mm
  // in from EN, with the VREF trimmer's test pad between them a little lower
  const stepDrvTmc = () => {
    const f = stepDrv();
    return fp("STEPDRV-19", "TMC2208 / TMC2209 SilentStepStick, 2 × 8 pins rows 12.7 mm apart, DIAG · VREF · INDEX on the top edge",
      [...f.pads, pad(17, -3.81, -8.89, 1.7, 1.0, "circle", "DIAG"), pad(18, -2.54, -7.3, 1.2, 0.7, "circle", "VREF"), pad(19, -1.27, -8.89, 1.7, 1.0, "circle", "INDEX")],
      [{ t: "rect", x: -7.62, y: -10.16, w: 15.24, h: 20.32 }]);
  };
  // a 12 mm buzzer (TMB12A, the kits' passive one): leads 7.6 mm apart
  // quartz crystals: the low HC-49S can (leads 4.88 mm apart, 11 × 4.7 mm) and the watch crystal's 3 × 8 mm cylinder laid on the board
  const xtalFp = name => (name === "XTAL-3X8"
    ? fp(name, "Watch crystal, 3 × 8 mm cylinder laid flat (leads 2.54 mm apart)", [pad(1, -1.27, 0, 1.3, 0.6, "circle"), pad(2, 1.27, 0, 1.3, 0.6, "circle")], [{ t: "rect", x: -1.6, y: -10.2, w: 3.2, h: 8.2 }])
    : fp(name, "Crystal HC-49S (leads 4.88 mm apart, 11 × 4.7 mm can)", [pad(1, -2.44, 0, 1.6, 0.8, "circle"), pad(2, 2.44, 0, 1.6, 0.8, "circle")], [{ t: "rect", x: -5.55, y: -2.35, w: 11.1, h: 4.7 }]));
  const buzzer12 = () => fp("BUZZER-12MM", "Buzzer 12 mm, leads 7.6 mm apart (square pad: plus)", [pad(1, -3.8, 0, 1.8, 0.9, "rect", "+"), pad(2, 3.8, 0, 1.8, 0.9, "circle", "-")], [{ t: "circle", x: 0, y: 0, r: 6 }]);
  // an NTC bead on its two leads, 2.54 mm
  const ntcBead = () => fp("NTC-BEAD", "NTC thermistor bead, leads 2.54 mm apart", [pad(1, -1.27, 0, 1.6, 0.8, "circle", "1"), pad(2, 1.27, 0, 1.6, 0.8, "circle", "2")], [{ t: "rect", x: -2.6, y: -1.4, w: 5.2, h: 2.8 }]);
  // toggle switches, board mount: SPDT (A · C · B) or DPDT (two rows, one per section)
  function toggle(poles) {
    const pads = [];
    for (let k = 0; k < poles; k++) ["A", "C", "B"].forEach((nm, i) => pads.push(pad(pads.length + 1, (i - 1) * 4.7, (k - (poles - 1) / 2) * 4.7, 2.6, 1.6, pads.length ? "circle" : "rect", poles > 1 ? `${k + 1}.${nm}` : nm)));
    return fp(`TOGGLE-${poles > 1 ? "DPDT" : "SPDT"}`, `Toggle switch ${poles > 1 ? "DPDT" : "SPDT"}, board mount (A · common · B${poles > 1 ? ", one row per section" : ""})`, pads,
      [{ t: "rect", x: -6.5, y: -4 - (poles - 1) * 2.35, w: 13, h: 8 + (poles - 1) * 4.7 }]);
  }
  // EI-core transformers and chokes, board mount: the pin rows on the two long sides.
  // Kinds: SE (P1 P2 | S1 S2), PP (P1 U1 CT U2 P2 | S1 S2), PT (mains AC1 AC2 | HT1 CT HT2),
  // PTP (P1 P2 | HT1 CT HT2), IS (P1 P2 | S1 SC S2); CHOKE: 1 2.
  const EI = [30, 38, 42, 48, 54, 66, 76, 96];
  const XF = { SE: [["P1", "P2"], ["S1", "S2"], "single-ended output transformer"], PP: [["P1", "U1", "CT", "U2", "P2"], ["S1", "S2"], "push-pull output transformer"],
    PT: [["AC1", "AC2"], ["HT1", "CT", "HT2"], "power transformer (mains primary AC1–AC2)"], PTP: [["P1", "P2"], ["HT1", "CT", "HT2"], "power transformer"], IS: [["P1", "P2"], ["S1", "SC", "S2"], "interstage transformer, centre-tapped secondary"], CHOKE: [["1", "2"], [], "choke"] };
  function ei(size, kind) {
    const [top, bot, what] = XF[kind], W = size, D = Math.round(size * 0.85), big = size >= 54, pitch = size <= 42 ? 5.08 : 7.62;
    const d = big ? 3.0 : 2.4, dr = big ? 1.6 : 1.2, pads = [];
    [[top, -D / 2 + 3], [bot, D / 2 - 3]].forEach(([row, y]) => row.forEach((nm, i) => pads.push(pad(pads.length + 1, (i - (row.length - 1) / 2) * pitch, y, d, dr, pads.length ? "circle" : "rect", nm))));
    const name = kind === "CHOKE" ? `CHOKE-EI${size}` : `XFMR-EI${size}-${kind}`;
    return fp(name, `EI${size} ${what}, board mount, ${W} × ${D} mm`, pads,
      [{ t: "rect", x: -W / 2, y: -D / 2, w: W, h: D }, { t: "rect", x: -W * 0.3, y: -D / 2 + 6, w: W * 0.6, h: D - 12 }]);
  }
  // Tube sockets, top (component) side. Viewed from below, the pins run clockwise from the
  // gap or key; seen from above that is counter-clockwise, so pin k sits at 90° − k·step
  // (screen angles, y down: 90° points down at the gap).
  const SOCKETS = {
    "B9A": { title: "Noval (B9A)", n: 9, dia: 11.89, step: 36, offset: 0, body: 22, drill: 1.3, padD: 2.4 },
    "B7G": { title: "Miniature 7-pin (B7G)", n: 7, dia: 9.53, step: 45, offset: 0, body: 18, drill: 1.2, padD: 2.2 },
    "B9D": { title: "Magnoval (B9D)", n: 9, dia: 17.45, step: 36, offset: 0, body: 30, drill: 1.6, padD: 2.8 },
    "OCTAL": { title: "Octal (K8A)", n: 8, dia: 17.45, step: 45, offset: -0.5, body: 34, drill: 2.0, padD: 3.4 },
    "UX4": { title: "UX4 4-pin", n: 4, dia: 16.25, step: 90, offset: -0.5, body: 38, drill: 3.4, padD: 5 },
    "UX6": { title: "UX6 6-pin", n: 6, dia: 19.05, step: 60, offset: -0.5, body: 38, drill: 3.4, padD: 5 }
  };
  // A valve with its anode (or a rectifier's) on a top cap: one more pad, "cap", behind the socket
  // (away from its key) for the lead from the cap.
  function socket(kind, nPins, cap) {
    const s = SOCKETS[kind] || { title: `${nPins}-pin socket`, n: nPins, dia: 15, step: 360 / (nPins + 1), offset: 0, body: 26, drill: 1.3, padD: 2.4 };
    const pads = [];
    for (let k = 1; k <= s.n; k++) {
      const a = (90 - (k + s.offset) * s.step) * Math.PI / 180;
      pads.push(pad(k, +(s.dia / 2 * Math.cos(a)).toFixed(3), +(s.dia / 2 * Math.sin(a)).toFixed(3), s.padD, s.drill, k === 1 ? "rect" : "circle"));
    }
    const silk = [{ t: "circle", x: 0, y: 0, r: s.body / 2 }, { t: "circle", x: 0, y: 0, r: s.dia / 2 - s.padD }];
    silk.push({ t: "line", x1: 0, y1: s.body / 2 - 2.5, x2: 0, y2: s.body / 2 + 0.5 });   // the gap / key, down
    if (cap) {
      const y = -s.body / 2 - 3.5;
      pads.push(pad("cap", 0, y, 3, 1.3, "circle", "cap"));
      silk.push({ t: "circle", x: 0, y, r: 2.6 });
    }
    return fp(`${SOCKETS[kind] ? `SOCKET-${kind}` : `SOCKET-${nPins}`}${cap ? "-CAP" : ""}`, `Tube socket, ${s.title}, top view${cap ? ", with a pad for the top-cap lead" : ""}`, pads, silk);
  }
  // A real socket from the shop's list (tube-db.js TUBE_SOCKETS): "SOCKET-B9A.GZC9-Y". Its tails
  // come down on their own circle (bent out past the contacts on most PCB novals), at the
  // contacts' angles; a flange's screws go in unplated holes, as do the locating ears
  const gcList = () => root.TUBE_SOCKETS || [];
  const gcBoard = id => gcList().find(s => s.id === id && s.body && SOCKETS[s.base]) || null;
  // the convex outline of a flange: its round middle and an ear round each screw
  // (rMin: no smaller round middle, for a silkscreen that keeps off the tails' pads)
  function flangeOutline(s, rMin) {
    const F = s.flange, pts = [], ring = (cx, cy, r) => { for (let k = 0; k < 48; k++) { const a = 2 * Math.PI * k / 48; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
    ring(0, 0, Math.max(F.d / 2, rMin || 0));
    if (s.screw) {
      const re = Math.max(F.hole / 2 + 1.5, (F.l - s.screw) / 2), c = F.c * Math.PI / 180, ux = Math.sin(c), uy = -Math.cos(c);
      [1, -1].forEach(k => ring(k * ux * s.screw / 2, k * uy * s.screw / 2, re));
    }
    // monotone chain
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    pts.forEach(p => { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
    pts.slice().reverse().forEach(p => { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); });
    return lo.slice(0, -1).concat(hi.slice(0, -1)).map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);
  }
  // the hole for a tail: a round pin's Ø + 0.3; a flat tail's diagonal (0.5 mm stock) + 0.25
  const tailDrill = (s, k) => {
    const d = s.pins && s.pins[String(k)] ? s.pins[String(k)] + 0.3 : Math.hypot(s.tw || 1.2, 0.5) + 0.25;
    return Math.round(d * 10) / 10;
  };
  function gcSocket(id, cap) {
    const s = gcBoard(id); if (!s) return null;
    const S = SOCKETS[s.base], r = s.tail / 2, pads = [];
    const spacing = 2 * r * Math.sin(S.step * Math.PI / 360);
    for (let k = 1; k <= S.n; k++) {
      const a = (90 - (k + S.offset) * S.step) * Math.PI / 180, dr = tailDrill(s, k);
      pads.push(pad(k, +(r * Math.cos(a)).toFixed(3), +(r * Math.sin(a)).toFixed(3), +Math.min(dr + 0.8, spacing - 0.5).toFixed(2), dr, k === 1 ? "rect" : "circle"));
    }
    const dMax = Math.max(...s.body.map(b => b[0]), s.shield ? s.shield[0] : 0, s.flange && !s.screw ? s.flange.d : 0);
    // the outline: the body, or round the tails where they stand at (or past) its edge
    const rs = Math.max(dMax / 2, r + Math.max(...pads.map(p => p.w)) / 2 + 0.35);
    const silk = [{ t: "circle", x: 0, y: 0, r: +rs.toFixed(2) }];
    silk.push({ t: "line", x1: 0, y1: rs - 2.5, x2: 0, y2: rs + 0.5 });   // the key / gap, down
    const holes = [];
    if (s.flange && s.screw) {
      const o = flangeOutline(s, rs + 0.3);
      o.forEach((p, i) => { const q = o[(i + 1) % o.length]; silk.push({ t: "line", x1: p[0], y1: p[1], x2: q[0], y2: q[1] }); });
      const c = s.flange.c * Math.PI / 180;
      [1, -1].forEach(k => holes.push({ x: +(k * Math.sin(c) * s.screw / 2).toFixed(3), y: +(-k * Math.cos(c) * s.screw / 2).toFixed(3), d: s.flange.hole }));
    }
    (s.ears || []).forEach(([ang, er, d]) => {
      const a = ang * Math.PI / 180, x = +(er * Math.sin(a)).toFixed(3), y = +(-er * Math.cos(a)).toFixed(3);
      holes.push({ x, y, d }); silk.push({ t: "circle", x, y, r: d / 2 + 1.2 });
    });
    if (cap) {
      const y = -Math.max(rs, ...holes.map(h => -h.y + h.d)) - 3.5;
      pads.push(pad("cap", 0, y, 3, 1.3, "circle", "cap"));
      silk.push({ t: "circle", x: 0, y, r: 2.6 });
    }
    const f = fp(`SOCKET-${s.base}${cap ? "-CAP" : ""}.${s.id}`, `${root.tubeSocketName ? root.tubeSocketName(s) : s.id}, ${S.title} ${s.mat} socket, PCB mount, tails on Ø${s.tail}${s.screw && s.flange ? `, screws ${s.screw} apart` : ""}`, pads, silk, holes);
    f.gc = s.id;
    return f;
  }
  // the board sockets that take a base, and every socket (board or not) for it
  const gcFor = base => gcList().filter(s => s.base === base && s.body && SOCKETS[s.base]).map(s => s.id);
  // wires to a chassis-mounted part (transformer, choke, speaker, pot, jack, mains, supply)
  function wirePads(names) {
    const n = names.length, x0 = -(n - 1) / 2 * 5.08;
    return fp(`WIRE-${n}`, `${n} wire pad${n > 1 ? "s" : ""} to a chassis-mounted part`, names.map((nm, i) => pad(i + 1, x0 + i * 5.08, 0, 2.8, 1.3, i ? "circle" : "rect", nm)),
      [{ t: "rect", x: x0 - 2.3, y: -2.3, w: (n - 1) * 5.08 + 4.6, h: 4.6 }]);
  }

  // the star ground point: one plated hole for a solder lug or a ring terminal bolted to the chassis
  // dual in-line package, 2.54 mm pitch, rows 7.62 mm apart: pin 1 top left (square), counted
  // down the left row and up the right one (from the component side), the notch at the top
  function dip(n) {
    const h = n / 2, y0 = -(h - 1) / 2 * 2.54, L = h * 2.54 + 0.6;
    const pads = Array.from({ length: n }, (_, i) => i < h ? pad(i + 1, -3.81, y0 + i * 2.54, 1.6, 0.8, i ? "circle" : "rect") : pad(i + 1, 3.81, y0 + (n - 1 - i) * 2.54, 1.6, 0.8, "circle"));
    return fp(`DIP-${n}`, `DIP-${n}, 2.54 mm pitch, rows 7.62 mm apart (pin 1 square, the notch at the top)`, pads,
      [{ t: "rect", x: -2.6, y: -L / 2, w: 5.2, h: L }, { t: "circle", x: 0, y: -L / 2, r: 0.9, from: 0, to: 180 }]);
  }
  // a single-in-line package (SIP-8: a THAT 2180), 2.54 mm pitch, the body standing over its leads
  function sip(n) {
    const x0 = -(n - 1) / 2 * 2.54, L = n * 2.54 - 0.3;
    return fp(`SIP-${n}`, `SIP-${n}, 2.54 mm pitch (pin 1 square)`, Array.from({ length: n }, (_, i) => pad(i + 1, +(x0 + i * 2.54).toFixed(3), 0, 1.6, 0.8, i ? "circle" : "rect")),
      [{ t: "rect", x: -L / 2, y: -1.6, w: L, h: 3.2 }]);
  }
  // Korg's Nutube 6P1 (its sheet, "External Dimensions"): 17 places on a 2.0 mm pitch, leads only at 1 2 4 7 8 9 10
  // 14 16 17 (0.9 mm holes; pads 1.5 mm, not Korg's 1.45, for the usual 0.3 mm ring, 0.5 mm apart); the 45 × 16 mm glass lies flat over the board, centred on pin 9, the
  // leads 2 mm in from its long edge
  const NUTUBE_PINS = [1, 2, 4, 7, 8, 9, 10, 14, 16, 17];
  function nutube() {
    return fp("NUTUBE-6P1", "Korg Nutube 6P1, 17 places at 2.0 mm (10 leads), the 45 × 16 mm glass lying flat (pin 1 square)",
      NUTUBE_PINS.map(k => pad(k, (k - 9) * 2, 0, 1.5, 0.9, k === 1 ? "rect" : "circle")),
      [{ t: "rect", x: -22.5, y: -14, w: 45, h: 16 }, { t: "rect", x: -12.5, y: -11, w: 25, h: 8 }, { t: "line", x1: -18.5, y1: 1.4, x2: -17.5, y2: 1.4 }]);
  }
  // Microcontroller boards (mcu-boards.js), as the header sockets they plug into: the pads named by the
  // board's pins (a pin on two pads, as GND, joins both), the board's outline and its USB end in silk
  const MCU_FP = { uno: "ARDUINO-UNO", nano: "ARDUINO-NANO", mega: "ARDUINO-MEGA", leonardo: "ARDUINO-LEONARDO", micro: "ARDUINO-MICRO", promini5: "ARDUINO-PRO-MINI", promini3: "ARDUINO-PRO-MINI", unor4: "ARDUINO-UNO-R4",
    esp32: "ESP32-DEVKITC", esp32s3: "ESP32-S3-DEVKITC", esp32c3: "ESP32-C3-DEVKITM", wroom32e: "ESP32-WROOM-32E", xiaoc3: "SEEED-XIAO", xiaorp2040: "SEEED-XIAO", nodemcu: "NODEMCU-ESP8266", d1mini: "WEMOS-D1-MINI", pico: "RPI-PICO",
    atmega328p: "ATMEGA328P-DIP28", atmega328p8: "ATMEGA328P-DIP28", attiny85: "ATTINY85-DIP8", attiny85_1: "ATTINY85-DIP8" };
  // the bare chips in their DIP cases: each pad named by the chip's pin, counted as a DIP's (the crystal's pads stay free with the internal clock)
  const MCU_DIP = {
    "ATMEGA328P-DIP28": ["RESET", "D0", "D1", "D2", "D3", "D4", "VCC", "GND", "XTAL1", "XTAL2", "D5", "D6", "D7", "D8", "D9", "D10", "D11", "D12", "D13", "AVCC", "AREF", "GND", "A0", "A1", "A2", "A3", "A4", "A5"],
    "ATTINY85-DIP8": ["RESET", "D3", "D4", "GND", "D0", "D1", "D2", "VCC"]
  };
  const mcuList = (pre, a, b) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => pre + (a + (b >= a ? i : -i)));
  function mcuBoardFp(kind) {
    const hp = (n, x, y, name, first) => pad(n, +x.toFixed(3), +y.toFixed(3), 1.7, 1.0, first ? "rect" : "circle", name);
    const mark = (f, id, body) => Object.assign(f, { mcu: id, body: body || [] });
    if (kind === "ARDUINO-UNO" || kind === "ARDUINO-LEONARDO" || kind === "ARDUINO-UNO-R4" || kind === "ARDUINO-MEGA") {
      // The UNO's outline: 68.58 × 53.34 mm (the Mega 101.6 mm long), the USB socket and the barrel jack on the left;
      // inches from the lower left corner. The Leonardo has D2 and D3 on the two pads past AREF (SDA, SCL), the others A4 and A5
      const mega = kind === "ARDUINO-MEGA", leo = kind === "ARDUINO-LEONARDO", r4 = kind === "ARDUINO-UNO-R4", W = mega ? 101.6 : 68.58;
      const X = i => i * 25.4 - W / 2, Y = i => 26.67 - i * 25.4, pads = [];
      let n = 1;
      [["NC", 1.1], ["5V", 1.2], ["RESET", 1.3], ["3V3", 1.4], ["5V", 1.5], ["GND", 1.6], ["GND", 1.7], ["VIN", 1.8]].forEach(([nm, x]) => pads.push(hp(n++, X(x), Y(0.1), nm, n === 2)));
      for (let i = 0; i < (mega ? 8 : 6); i++) pads.push(hp(n++, X(2.0 + i * 0.1), Y(0.1), "A" + i));
      if (mega) for (let i = 8; i < 16; i++) pads.push(hp(n++, X(2.1 + i * 0.1), Y(0.1), "A" + i));
      for (let d = 0; d <= 7; d++) pads.push(hp(n++, X(2.5 - d * 0.1), Y(2.0), "D" + d));
      [["D8", 1.64], ["D9", 1.54], ["D10", 1.44], ["D11", 1.34], ["D12", 1.24], ["D13", 1.14], ["GND", 1.04], ["AREF", 0.94], [mega ? "D20" : leo ? "D2" : "A4", 0.84], [mega ? "D21" : leo ? "D3" : "A5", 0.74]].forEach(([nm, x]) => pads.push(hp(n++, X(x), Y(2.0), nm)));
      if (mega) {
        for (let d = 14; d <= 21; d++) pads.push(hp(n++, X(2.7 + (d - 14) * 0.1), Y(2.0), "D" + d));
        // the double row at the right end: 5V, D22 to D53, GND
        pads.push(hp(n++, X(3.7), Y(2.0), "5V"), hp(n++, X(3.8), Y(2.0), "5V"));
        for (let d = 22; d <= 53; d++) pads.push(hp(n++, X(d % 2 ? 3.8 : 3.7), Y(1.9 - Math.floor((d - 22) / 2) * 0.1), "D" + d));
        pads.push(hp(n++, X(3.7), Y(0.3), "GND"), hp(n++, X(3.8), Y(0.3), "GND"));
      }
      const usbC = r4, silk = [{ t: "rect", x: -W / 2, y: -26.67, w: W, h: 53.34 }, usbC ? { t: "rect", x: +(-W / 2 - 1.5).toFixed(2), y: -15.6, w: 7.5, h: 9 } : leo ? { t: "rect", x: +(-W / 2 - 1.5).toFixed(2), y: -15.1, w: 6, h: 8 } : { t: "rect", x: +(-W / 2 - 6.31).toFixed(2), y: -17.1, w: 16, h: 12 }, { t: "rect", x: +(-W / 2 - 1.91).toFixed(2), y: 14.3, w: 13.5, h: 9 }];
      const holes = (mega ? [[0.55, 0.1], [0.6, 2.0], [2.6, 0.3], [2.6, 1.4], [3.8, 0.1], [3.55, 2.0]] : [[0.55, 0.1], [0.6, 2.0], [2.6, 0.3], [2.6, 1.4]]).map(([x, y]) => ({ x: +X(x).toFixed(2), y: +Y(y).toFixed(2), d: 3.2 }));
      const title = mega ? "Arduino Mega 2560 on header sockets (101.6 × 53.3 mm), USB and power jack at the left" : `Arduino ${leo ? "Leonardo" : r4 ? "UNO R4 Minima" : "UNO R3"} on header sockets (68.6 × 53.3 mm), USB and power jack at the left`;
      return mark(fp(kind, title, pads, silk, holes), mega ? "mega" : leo ? "leonardo" : r4 ? "unor4" : "uno");
    }
    // two rows of pins down the long sides: left and right from the top, the board's outline w × h with its middle
    // dy below the pins' middle, the USB socket (or the antenna) at the top or the bottom edge
    const two = (title, left, right, row, w, h, o) => {
      o = o || {};
      const nL = left.length, y0 = -(Math.max(nL, right.length) - 1) / 2 * 2.54, dy = o.dy || 0, pads = [];
      left.forEach((nm, i) => pads.push(hp(i + 1, -row / 2, y0 + i * 2.54, nm, i === 0)));
      right.forEach((nm, i) => pads.push(hp(nL + i + 1, row / 2, y0 + i * 2.54, nm)));
      (o.more || []).forEach(([nm, x, y]) => pads.push(hp(pads.length + 1, x, y, nm)));
      const silk = [{ t: "rect", x: -w / 2, y: dy - h / 2, w, h }];
      if (o.usb) silk.push({ t: "rect", x: -4, y: o.usb === "top" ? dy - h / 2 - 1.5 : dy + h / 2 - 5, w: 8, h: 6.5 });
      if (o.ant) silk.push({ t: "rect", x: -w / 2 + 1, y: dy - h / 2 - o.ant, w: w - 2, h: o.ant });
      return fp(kind, title, pads, silk);
    };
    if (kind === "ARDUINO-NANO") return mark(two("Arduino Nano on two 15-pin sockets (rows 15.24 mm apart), USB at the top",
      ["D1", "D0", "RESET", "GND", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "D10", "D11", "D12"],
      ["VIN", "GND", "RESET", "5V", "A7", "A6", "A5", "A4", "A3", "A2", "A1", "A0", "AREF", "3V3", "D13"], 15.24, 18, 43.2, { usb: "top" }), "nano");
    if (kind === "ESP32-DEVKITC") return mark(two("ESP32-DevKitC V4 on two 19-pin sockets (rows 25.4 mm apart), antenna at the top, USB at the bottom",
      ["3V3", "EN", "IO36", "IO39", "IO34", "IO35", "IO32", "IO33", "IO25", "IO26", "IO27", "IO14", "IO12", "GND", "IO13", "NC", "NC", "NC", "5V"],
      ["GND", "IO23", "IO22", "IO1", "IO3", "IO21", "GND", "IO19", "IO18", "IO5", "IO17", "IO16", "IO4", "IO0", "IO2", "IO15", "NC", "NC", "NC"], 25.4, 27.94, 48.26, { usb: "bottom", ant: 6 }), "esp32");   // the WROOM's antenna end 6 mm over the top edge
    // Arduino Micro: 48 × 18 mm, USB at the top
    if (kind === "ARDUINO-MICRO") return mark(two("Arduino Micro on two 17-pin sockets (rows 15.24 mm apart), USB at the top",
      ["MOSI", "SS", "D1", "D0", "RESET", "GND", ...mcuList("D", 2, 12)],
      ["SCK", "MISO", "VIN", "GND", "RESET", "5V", "NC", "NC", ...mcuList("A", 5, 0), "AREF", "3V3", "D13"], 15.24, 18, 48, { usb: "top" }), "micro",
      [{ k: "chip", box: [-3.6, -1, 3.6, 6.2], h: 1 }, { k: "usb", box: [-3.9, -25.5, 3.9, -19.5], h: 2.6 }, { k: "btn", box: [-1.7, 14, 1.7, 17.4], h: 2 }]);
    // Arduino Pro Mini: 33 × 17.8 mm, the six programming pins across the top, A4 to A7 on pads inside the rows
    if (kind === "ARDUINO-PRO-MINI") return mark(two("Arduino Pro Mini on two 12-pin sockets (rows 15.24 mm apart), the programming header at the top",
      ["D1", "D0", "RESET", "GND", ...mcuList("D", 2, 9)], ["RAW", "GND", "RESET", "VCC", "A3", "A2", "A1", "A0", "D13", "D12", "D11", "D10"], 15.24, 17.78, 33.02,
      { dy: -1.27, more: [["A4", 4.694, -2.659], ["A5", 4.694, -5.199], ["A7", 4.694, 5.214], ["A6", 4.694, 7.755], ["NC", 6.35, -16.51], ["D1", 3.81, -16.51], ["D0", 1.27, -16.51], ["VCC", -1.27, -16.51], ["GND", -3.81, -16.51], ["GND", -6.35, -16.51]] }), "promini",
      [{ k: "chip", box: [-3.6, -1.5, 3.6, 5.7], h: 1 }, { k: "btn", box: [-1.7, 9.5, 1.7, 12.9], h: 2 }]);
    // Espressif's boards: 25.4 mm wide, rows 22.86 mm apart, the module's antenna over the top edge, USB at the bottom
    if (kind === "ESP32-S3-DEVKITC") return mark(two("ESP32-S3-DevKitC-1 on two 22-pin sockets (rows 22.86 mm apart), antenna at the top, USB at the bottom",
      ["3V3", "3V3", "RST", ...mcuList("IO", 4, 7), "IO15", "IO16", "IO17", "IO18", "IO8", "IO3", "IO46", ...mcuList("IO", 9, 14), "5V", "GND"],
      ["GND", "IO43", "IO44", "IO1", "IO2", ...mcuList("IO", 42, 35), "IO0", "IO45", "IO48", "IO47", "IO21", "IO20", "IO19", "GND", "GND"], 22.86, 25.4, 63.4, { dy: 4.18, usb: "bottom", ant: 6.2 }), "esp32s3",
      [{ k: "can", box: [-7.9, -26.5, 7.9, -7.5], h: 2.4, base: [-9, -33.7, 9, -8.2] }, { k: "usb", box: [-10.5, 28.6, -2.5, 36.2], h: 3.2 }, { k: "usb", box: [2.5, 28.6, 10.5, 36.2], h: 3.2 }, { k: "btn", box: [-11, 3, -7.5, 6.5], h: 1.6 }, { k: "btn", box: [7.5, 3, 11, 6.5], h: 1.6 }]);
    if (kind === "ESP32-C3-DEVKITM") return mark(two("ESP32-C3-DevKitM-1 on two 15-pin sockets (rows 22.86 mm apart), antenna at the top, USB at the bottom",
      ["GND", "3V3", "3V3", "IO2", "IO3", "GND", "RST", "GND", "IO0", "IO1", "IO10", "GND", "5V", "5V", "GND"],
      ["GND", "IO21", "IO20", "GND", "IO9", "IO8", "GND", "IO7", "IO6", "IO5", "IO4", "GND", "IO18", "IO19", "GND"], 22.86, 25.4, 38.9, { dy: 0.35, usb: "bottom", ant: 5.7 }), "esp32c3",
      [{ k: "can", box: [-5.6, -15.5, 5.6, -5.5], h: 2.2, base: [-6.6, -24.8, 6.6, -4.9] }, { k: "usb", box: [-3.8, 13.6, 3.8, 20], h: 2.6 }, { k: "btn", box: [-11, 9, -7.5, 12.5], h: 1.6 }, { k: "btn", box: [7.5, 9, 11, 12.5], h: 1.6 }]);
    // Seeed Studio XIAO (ESP32-C3, RP2040): 21 × 17.8 mm, two rows of seven 15.24 mm apart, USB-C at the top;
    // D0–D6 down the left, 5V GND 3V3 D10 D9 D8 D7 down the right
    if (kind === "SEEED-XIAO") return mark(two("Seeed Studio XIAO on two 7-pin sockets (rows 15.24 mm apart), USB-C at the top",
      ["D0", "D1", "D2", "D3", "D4", "D5", "D6"], ["5V", "GND", "3V3", "D10", "D9", "D8", "D7"], 15.24, 17.8, 21, { usb: "top" }), "xiao",
      [{ k: "can", box: [-6, -4.5, 6, 6.5], h: 2.2, base: [-6.5, -5, 6.5, 7] }, { k: "usb", box: [-4.5, -11.9, 4.5, -4.6], h: 3.2 }, { k: "btn", box: [-8, -9.5, -5.5, -7], h: 1.4 }, { k: "btn", box: [5.5, -9.5, 8, -7], h: 1.4 }]);
    // Raspberry Pi Pico: 51 × 21 mm, rows 17.78 mm apart, USB at the top; pin 1 top left, pin 40 top right
    if (kind === "RPI-PICO") return mark(two("Raspberry Pi Pico on two 20-pin sockets (rows 17.78 mm apart), USB at the top",
      ["GP0", "GP1", "GND", "GP2", "GP3", "GP4", "GP5", "GND", "GP6", "GP7", "GP8", "GP9", "GND", "GP10", "GP11", "GP12", "GP13", "GND", "GP14", "GP15"],
      ["VBUS", "VSYS", "GND", "NC", "3V3", "NC", "GP28", "GND", "GP27", "GP26", "RUN", "GP22", "GND", "GP21", "GP20", "GP19", "GP18", "GND", "GP17", "GP16"], 17.78, 21, 51, { usb: "top" }), "pico",
      [{ k: "chip", box: [-3.5, -1.5, 3.5, 5.5], h: 0.9 }, { k: "usb", box: [-3.8, -26.8, 3.8, -20.8], h: 2.6 }, { k: "btn", box: [-6.5, -15.5, -2, -11.5], h: 2.4 }]);
    // ESP8266 boards: rows 22.86 mm apart, antenna at the top, USB at the bottom
    if (kind === "NODEMCU-ESP8266") return mark(two("NodeMCU V2 on two 15-pin sockets (rows 22.86 mm apart), antenna at the top, USB at the bottom",
      ["A0", "NC", "NC", "NC", "NC", "NC", "NC", "NC", "NC", "GND", "3V3", "NC", "RST", "GND", "VIN"],
      ["D0", "D1", "D2", "D3", "D4", "3V3", "GND", "D5", "D6", "D7", "D8", "RX", "TX", "GND", "3V3"], 22.86, 25.6, 48.3, { usb: "bottom" }), "nodemcu",
      [{ k: "can", box: [-6, -17, 6, -2], h: 2.6, base: [-8, -24.1, 8, -0.1] }, { k: "usb", box: [-3.8, 18.4, 3.8, 24.6], h: 2.6 }, { k: "btn", box: [-10.5, 18.5, -7, 22], h: 1.6 }, { k: "btn", box: [7, 18.5, 10.5, 22], h: 1.6 }]);
    if (kind === "WEMOS-D1-MINI") return mark(two("Wemos D1 mini on two 8-pin sockets (rows 22.86 mm apart), antenna at the top, USB at the bottom",
      ["RST", "A0", "D0", "D5", "D6", "D7", "D8", "3V3"], ["TX", "RX", "D1", "D2", "D3", "D4", "GND", "5V"], 22.86, 25.6, 34.2, { usb: "bottom" }), "d1mini",
      [{ k: "can", box: [-6, -9.5, 6, 5.5], h: 2.6, base: [-8, -17, 8, 7] }, { k: "btn", box: [8.3, 12.5, 11.8, 16], h: 1.6 }]);
    if (kind === "ESP32-WROOM-32E") {
      // the module itself, soldered down: 18 × 25.5 mm, 38 castellated pads 1.27 mm apart and the ground pad under it;
      // the antenna end (the top 6.2 mm) wants no copper under it
      const L = ["GND", "3V3", "EN", "IO36", "IO39", "IO34", "IO35", "IO32", "IO33", "IO25", "IO26", "IO27", "IO14", "IO12"], Bm = ["GND", "IO13", "NC", "NC", "NC", "NC", "NC", "NC", "IO15", "IO2"],
        R = ["IO0", "IO4", "IO16", "IO17", "IO5", "IO18", "IO19", "NC", "IO21", "IO3", "IO1", "IO22", "IO23", "GND"], pads = [];
      let n = 1;
      L.forEach((nm, i) => pads.push(smdPad(n++, -8.75, +(-5.26 + i * 1.27).toFixed(3), 1.5, 0.9, nm)));
      Bm.forEach((nm, i) => pads.push(smdPad(n++, +(-5.715 + i * 1.27).toFixed(3), 12.5, 0.9, 1.5, nm)));
      R.forEach((nm, i) => pads.push(smdPad(n++, 8.75, +(11.25 - i * 1.27).toFixed(3), 1.5, 0.9, nm)));
      pads.push(smdPad(n++, -1.5, 2.46, 3.7, 3.7, "GND"));
      return mark(smdFp(kind, "ESP32-WROOM-32E module, surface mount (18 × 25.5 mm, pads 1.27 mm apart); keep copper away from under the antenna at the top",
        pads, [{ t: "rect", x: -9, y: -12.75, w: 18, h: 25.5 }, { t: "line", x1: -9, y1: -6.55, x2: 9, y2: -6.55 }]), "wroom32e");
    }
    return null;
  }
  // Display modules (sim-lcd.js MODELS): the module stands over the board on its header, so the footprint is the
  // header's pads named by the module's pins, its four mounting holes, its outline and its visible area in silk.
  // A character LCD on its I²C backpack: the backpack's 4-pin header at the module's left edge instead.
  function lcdFp(id, i2c) {
    const L = root.TubeLcd, m = L && L.MODELS[id]; if (!m) return null;
    const [w, h] = m.pcb, ids = L.pinsOf(m, i2c ? { iface: "i2c" } : {}), x0 = -w / 2, y0 = -h / 2, r3 = v => +v.toFixed(3);
    const pads = i2c ? ids.map((nm, k) => pad(k + 1, r3(x0 - 3.5), r3((k - 1.5) * 2.54), 1.7, 1.0, k ? "circle" : "rect", nm))
      : m.pinsLeft ? ids.map((nm, k) => pad(k + 1, r3(x0 + m.pin1[0]), r3(y0 + m.pin1[1] + k * 2.54), 1.7, 1.0, k ? "circle" : "rect", nm))
        : ids.map((nm, k) => pad(k + 1, r3(x0 + m.pin1[0] + k * 2.54), r3(y0 + m.pin1[1]), 1.7, 1.0, k ? "circle" : "rect", nm));
    const [vw, vh] = m.va, silk = [{ t: "rect", x: x0, y: y0, w, h }, { t: "rect", x: r3(-vw / 2), y: r3(-vh / 2 + (m.kind === "char" ? 1.5 : 0)), w: vw, h: vh }];
    if (i2c) silk.push({ t: "rect", x: r3(x0 - 5.5), y: r3(-6), w: 4, h: 12 });
    const d = m.oled ? 2.2 : 3.0, holes = m.holes ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: r3(a * m.holes[0] / 2), y: r3(b * m.holes[1] / 2), d })) : [];
    return fp(`LCD-${id}${i2c ? "-I2C" : ""}`, `${m.kind === "char" ? `Character LCD ${m.title}` : m.title} module (${w} × ${h} mm) on its ${i2c ? "I²C backpack's 4-pin" : ids.length + "-pin"} header, standing over the board`, pads, silk, holes);
  }
  function starPoint(size) {
    const D = size === "M4" ? 8 : 7, drill = size === "M4" ? 4.3 : 3.4;
    return fp(`STAR-${size}`, `Star ground point: a plated ${size} hole for a solder lug or ring terminal`, [pad(1, 0, 0, D, drill, "circle", "GND")], [{ t: "circle", x: 0, y: 0, r: D / 2 + 0.5 }]);
  }

  // ---------------------------------------------------------------------------
  // Surface-mount footprints: pads on one copper layer only (the part's side), no drill. The pad
  // sizes follow IPC-7351 nominal lands as KiCad's libraries have them; fp.smd marks the footprint.
  // ---------------------------------------------------------------------------
  const smdPad = (num, x, y, w, h, name) => ({ num: String(num), name: name || String(num), x, y, shape: "rect", w, h, drill: 0, smd: true });
  // how far a rectangular pad reaches from its centre along x as the checks see it (a capsule 15 % wider than the pad)
  const reachX = p => { const r = Math.min(p.w, p.h) / 2; return p.w >= p.h ? p.w / 2 + 0.15 * r : 1.15 * r; };
  const reachY = p => { const r = Math.min(p.w, p.h) / 2; return p.h > p.w ? p.h / 2 + 0.15 * r : 1.15 * r; };
  const smdFp = (name, title, pads, silk) => ({ name, title, pads, silk, box: bbox(pads, silk, 0.25), smd: true });
  // chip resistors, capacitors and inductors (EIA inch codes): body L × W × H; pads w × h at ±x
  const CHIPS = {
    "0603": [1.6, 0.8, 0.45, 0.8, 0.95, 0.825], "0805": [2.0, 1.25, 0.5, 1.0, 1.45, 0.95], "1206": [3.2, 1.6, 0.55, 1.15, 1.8, 1.475],
    "1210": [3.2, 2.5, 0.6, 1.15, 2.7, 1.475], "1812": [4.5, 3.2, 1.1, 1.35, 3.4, 2.1], "2010": [5.0, 2.5, 0.6, 1.25, 2.65, 2.4],
    "2220": [5.7, 5.0, 1.6, 1.5, 5.3, 2.65], "2512": [6.3, 3.2, 0.6, 1.55, 3.4, 3.0]
  };
  // two-pad lands: the silkscreen above and below the body, a bar beside pad 1 (the cathode, the +) when polar
  function twoPad(name, title, xc, w, h, L, W, names, polar) {
    const yl = Math.max(h, W) / 2 + 0.2, xl = Math.max(L / 2, xc + w / 2), silk = [{ t: "line", x1: -xl, y1: -yl, x2: xl, y2: -yl }, { t: "line", x1: -xl, y1: yl, x2: xl, y2: yl }];
    if (polar) silk.push({ t: "line", x1: -xc - w / 2 - 0.5, y1: -yl, x2: -xc - w / 2 - 0.5, y2: yl });
    return smdFp(name, title, [smdPad(1, -xc, 0, w, h, names[0]), smdPad(2, xc, 0, w, h, names[1])], silk);
  }
  function chip(code, led) {
    const [L, W, , w, h, xc] = CHIPS[code];
    return twoPad(`${led ? "LED" : "CHIP"}-${code}`, led ? `SMD LED ${code} (the bar and pad 1: cathode)` : `SMD chip ${code} (${L} × ${W} mm), resistor, capacitor or inductor`, xc, w, h, L, W, led ? ["K", "A"] : ["1", "2"], led);
  }
  // diode packages, pad 1 the cathode (the band): body L × W × H, pads w × h at ±x
  const SMD_DIODES = {
    "SOD-323": [1.7, 1.25, 0.95, 0.65, 0.55, 1.15, "SOD-323"], "SOD-123": [2.7, 1.6, 1.1, 0.9, 1.2, 1.65, "SOD-123"], "MINIMELF": [3.5, 1.5, 1.5, 1.2, 1.6, 1.75, "MiniMELF (SOD-80)"],
    "SMA": [4.3, 2.6, 2.1, 2.5, 1.7, 2.0, "SMA (DO-214AC)"], "SMB": [4.3, 3.6, 2.2, 2.5, 2.3, 2.15, "SMB (DO-214AA)"], "SMC": [6.9, 5.9, 2.3, 3.3, 3.3, 3.4, "SMC (DO-214AB)"]
  };
  function smdDiode(pkg) {
    const [L, W, , w, h, xc, t] = SMD_DIODES[pkg];
    return twoPad(pkg, `${t} diode (the bar and pad 1: cathode)`, xc, w, h, L, W, ["K", "A"], true);
  }
  // SMD aluminium electrolytics (V-chip): the square plastic base, pad 1 the +; [x, w, h, can height]
  const SMD_ECAP = { 4: [1.8, 2.6, 1.6, 5.4], 5: [2.2, 3.0, 1.6, 5.4], 6.3: [2.7, 3.3, 1.6, 5.4], 8: [3.5, 4.2, 2.2, 10], 10: [4.3, 4.6, 2.5, 10], 12.5: [4.9, 5.4, 2.5, 13.5], 16: [6.4, 6.5, 3.5, 17.5], 18: [7.2, 7.0, 3.5, 17.5] };
  function smdEcap(D) {
    // the base's outline, its sides broken where the pads reach out under them
    const [xc, w, h] = SMD_ECAP[D], b = D / 2 + 0.15, c = Math.min(1.5, D * 0.25), pads = [smdPad(1, -xc, 0, w, h, "+"), smdPad(2, xc, 0, w, h, "-")], yc = reachY(pads[0]) + 0.2;
    return smdFp(`CP-SMD-D${D}`, `SMD electrolytic Ø${D} mm (V-chip; + at pad 1, the cut corners)`, pads,
      [{ t: "line", x1: -b + c, y1: -b, x2: b, y2: -b }, { t: "line", x1: b, y1: -b, x2: b, y2: -yc }, { t: "line", x1: b, y1: yc, x2: b, y2: b }, { t: "line", x1: b, y1: b, x2: -b + c, y2: b }, { t: "line", x1: -b + c, y1: b, x2: -b, y2: b - c },
        { t: "line", x1: -b, y1: b - c, x2: -b, y2: Math.min(b - c, yc) }, { t: "line", x1: -b, y1: -Math.min(b - c, yc), x2: -b, y2: -b + c }, { t: "line", x1: -b, y1: -b + c, x2: -b + c, y2: -b },
        { t: "line", x1: -b - 1.6, y1: -b - 0.4, x2: -b - 0.4, y2: -b - 0.4 }, { t: "line", x1: -b - 1, y1: -b - 1, x2: -b - 1, y2: -b + 0.2 }]);
  }
  // transistors. SOT-23: pins 1 and 2 along the bottom, 3 alone at the top; the order is the pins
  // from pad 1 (BJTs B-E-C as the MMBT3904, BC847; MOSFETs G-S-D as the 2N7002, BSS84)
  function sot23(order) {
    return smdFp(`SOT-23-${order}`, `SOT-23, pins ${order.split("").join("-")}`, [smdPad(1, -0.95, 1.14, 0.6, 1.33, order[0]), smdPad(2, 0.95, 1.14, 0.6, 1.33, order[1]), smdPad(3, 0, -1.14, 0.6, 1.33, order[2])],
      [{ t: "line", x1: -1.6, y1: -0.7, x2: -1.6, y2: 0.7 }, { t: "line", x1: 1.6, y1: -0.7, x2: 1.6, y2: 0.7 }, { t: "line", x1: -1.6, y1: -0.7, x2: -0.6, y2: -0.7 }, { t: "line", x1: 0.6, y1: -0.7, x2: 1.6, y2: -0.7 }]);
  }
  // SOT-23-6 (USBLC6-2SC6): 1 · 2 · 3 along one side, 6 · 5 · 4 along the other, 0.95 mm pitch
  function sot236() {
    return smdFp("SOT-23-6", "SOT-23-6, 0.95 mm pitch", [smdPad(1, -0.95, 1.14, 0.6, 1.33, "1"), smdPad(2, 0, 1.14, 0.6, 1.33, "2"), smdPad(3, 0.95, 1.14, 0.6, 1.33, "3"), smdPad(4, 0.95, -1.14, 0.6, 1.33, "4"), smdPad(5, 0, -1.14, 0.6, 1.33, "5"), smdPad(6, -0.95, -1.14, 0.6, 1.33, "6")],
      [{ t: "line", x1: -1.6, y1: -0.45, x2: -1.6, y2: 0.45 }, { t: "line", x1: 1.6, y1: -0.45, x2: 1.6, y2: 0.45 }, { t: "line", x1: -1.6, y1: 0.45, x2: -1.6, y2: 1.9 }]);
  }
  // WSON-8 (TI DSG0008A, TPS2595): 2 × 2 mm, 0.5 mm pitch; TI's land 0.5 × 0.25 mm pads on rows 1.9 mm apart (centres),
  // the exposed pad 0.9 × 1.6 mm (pad 9, ground)
  function wson8ep() {
    const pads = Array.from({ length: 8 }, (_, i) => (i < 4 ? smdPad(i + 1, -0.95, -0.75 + i * 0.5, 0.5, 0.25) : smdPad(i + 1, 0.95, 0.75 - (i - 4) * 0.5, 0.5, 0.25)));
    pads.push(smdPad(9, 0, 0, 0.9, 1.6, "EP"));
    return smdFp("WSON-8-EP", "WSON-8 (TI DSG), 2 × 2 mm, 0.5 mm pitch, exposed pad down: solder it to ground copper", pads,
      [{ t: "line", x1: -0.5, y1: -1.15, x2: 0.5, y2: -1.15 }, { t: "line", x1: -0.5, y1: 1.15, x2: 0.5, y2: 1.15 }, { t: "line", x1: -1.45, y1: -1.25, x2: -1.0, y2: -1.25 }]);
  }
  // SOT-23-5 (MCP73831, regulators, single gates): 1 · 2 · 3 along one side, 5 · 4 along the other, 0.95 mm pitch
  function sot235() {
    return smdFp("SOT-23-5", "SOT-23-5, 0.95 mm pitch", [smdPad(1, -0.95, 1.14, 0.6, 1.33, "1"), smdPad(2, 0, 1.14, 0.6, 1.33, "2"), smdPad(3, 0.95, 1.14, 0.6, 1.33, "3"), smdPad(4, 0.95, -1.14, 0.6, 1.33, "4"), smdPad(5, -0.95, -1.14, 0.6, 1.33, "5")],
      [{ t: "line", x1: -1.6, y1: -0.45, x2: -1.6, y2: 0.45 }, { t: "line", x1: 1.6, y1: -0.45, x2: 1.6, y2: 0.45 }, { t: "line", x1: -1.6, y1: 0.45, x2: -1.6, y2: 1.9 }]);
  }
  // packages with a tab: pins 1 · 2 · 3 in a row at the bottom, the tab (pin 2's electrode: the
  // collector or drain) a large pad above them. SOT-89 (LND150N8, DN2540N8), SOT-223 (BCP56),
  // DPAK / TO-252 and D²PAK / TO-263 (the middle lead cut off: the tab is pin 2)
  const TABBED = {
    "SOT-89": { pins: 3, pitch: 1.5, py: 1.9, pw: 0.9, ph: 1.3, ty: -0.6, tw: 2.0, th: 2.2, body: [4.5, 2.5, 1.5], title: "SOT-89" },
    "SOT-223": { pins: 3, pitch: 2.3, py: 3.15, pw: 1.0, ph: 2.0, ty: -3.15, tw: 3.3, th: 2.0, body: [6.5, 3.5, 1.6], title: "SOT-223" },
    "DPAK": { pins: 2, pitch: 2.28, py: 3.5, pw: 1.2, ph: 2.2, ty: -1.6, tw: 6.0, th: 5.6, body: [6.6, 6.1, 2.3], title: "DPAK (TO-252)" },
    "D2PAK": { pins: 2, pitch: 2.54, py: 5.0, pw: 1.4, ph: 3.0, ty: -1.5, tw: 10.6, th: 8.4, body: [10.2, 9.0, 4.4], title: "D²PAK (TO-263)" }
  };
  function tabbed(pkg, order) {
    const T = TABBED[pkg], pads = [smdPad(1, -T.pitch, T.py, T.pw, T.ph, order[0])];
    if (T.pins === 3) pads.push(smdPad(2, 0, T.py, T.pw, T.ph, order[1]));
    pads.push(smdPad(3, T.pitch, T.py, T.pw, T.ph, order[2]), smdPad(T.pins === 3 ? 4 : 2, 0, T.ty, T.tw, T.th, order[1]));
    // a DPAK's or D²PAK's big tab gets paste on about 70 % of it, in windowpanes: a full sheet floats
    // the part on the molten solder and traps voids (IPC-7525)
    if (T.pins === 2) pads[pads.length - 1].paste = 0.7;
    // the body's sides between the tab and the pins, clear of the pads as the checks see them
    const x = Math.max(T.body[0] / 2, ...pads.map(q => Math.abs(q.x) + reachX(q) + 0.15)), y1 = T.ty - T.th / 2, y2 = T.py - T.ph / 2 - 0.2, xm = T.pitch + reachX(pads[0]) + 0.2;
    return smdFp(`${pkg}-${order}`, `${T.title}, pins ${order.split("").join("-")} (the tab: ${order[1]})`, pads,
      [{ t: "line", x1: -x, y1, x2: -x, y2 }, { t: "line", x1: x, y1, x2: x, y2 }, { t: "line", x1: -xm, y1: T.py, x2: -xm, y2: T.py + T.ph / 2 + 0.3 }]);
  }
  // SOIC, 1.27 mm pitch, the pins numbered as a DIP's (pin 1 top left, the bevelled side)
  function soic(n) {
    const h = n / 2, y0 = -(h - 1) / 2 * 1.27, L = (h - 1) * 1.27 + 1.1;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -2.475, y0 + i * 1.27, 1.95, 0.6) : smdPad(i + 1, 2.475, y0 + (n - 1 - i) * 1.27, 1.95, 0.6)));
    return smdFp(`SOIC-${n}`, `SOIC-${n}, 1.27 mm pitch, 3.9 mm body (pin 1 at the top left)`, pads,
      [{ t: "line", x1: -1.95, y1: -L / 2 - 0.3, x2: 1.95, y2: -L / 2 - 0.3 }, { t: "line", x1: -1.95, y1: L / 2 + 0.3, x2: 1.95, y2: L / 2 + 0.3 }, { t: "line", x1: -3.6, y1: y0 - 0.6, x2: -3.6, y2: y0 + 0.6 }]);
  }
  // wide SOIC (SO20, Nexperia SOT163-1: 7.5 mm body, leads over 10.3 mm, 1.27 mm pitch): IPC-style 2.0 × 0.6 mm pads on rows 9.3 mm apart
  function soicw(n) {
    const h = n / 2, y0 = -(h - 1) / 2 * 1.27, L = (h - 1) * 1.27 + 1.4;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -4.65, y0 + i * 1.27, 2.0, 0.6) : smdPad(i + 1, 4.65, y0 + (n - 1 - i) * 1.27, 2.0, 0.6)));
    return smdFp(`SOIC-${n}W`, `SOIC-${n} wide, 1.27 mm pitch, 7.5 mm body (pin 1 at the top left)`, pads,
      [{ t: "line", x1: -3.75, y1: -L / 2 - 0.3, x2: 3.75, y2: -L / 2 - 0.3 }, { t: "line", x1: -3.75, y1: L / 2 + 0.3, x2: 3.75, y2: L / 2 + 0.3 }, { t: "line", x1: -5.9, y1: y0 - 0.6, x2: -5.9, y2: y0 + 0.6 }]);
  }
  // motor driver packages, from the makers' drawings (2026-12):
  // SSOP-24: Toshiba SSOP24-P-300-0.65A (TB6612FNG): 7.8 × 5.6 mm body, leads over 7.6 mm, 0.65 mm pitch; no land
  // pattern given: IPC-style 1.5 × 0.4 mm pads on rows 7 mm apart
  function ssop24() {
    const n = 24, h = n / 2, y0 = -(h - 1) / 2 * 0.65;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -3.5, y0 + i * 0.65, 1.5, 0.4) : smdPad(i + 1, 3.5, y0 + (n - 1 - i) * 0.65, 1.5, 0.4)));
    return smdFp("SSOP-24", "SSOP-24, 0.65 mm pitch, 5.6 × 7.8 mm body (Toshiba SSOP24-P-300-0.65A; pin 1 at the top left)", pads,
      [{ t: "line", x1: -2.0, y1: -4.0, x2: 2.0, y2: -4.0 }, { t: "line", x1: -2.0, y1: 4.0, x2: 2.0, y2: 4.0 }, { t: "line", x1: -4.6, y1: y0 - 0.4, x2: -4.6, y2: y0 + 0.4 }]);
  }
  // HTSSOP-16 PowerPAD (TI PWP0016C, DRV8833): 4.4 × 5.0 mm body, leads over 6.4 mm, 0.65 mm pitch; TI's land:
  // 1.5 × 0.45 mm pads on rows 5.8 mm apart, the thermal pad's land 2.46 × 2.31 mm (pin 17, ground)
  function htssop16ep() {
    const n = 16, h = n / 2, y0 = -(h - 1) / 2 * 0.65;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -2.9, y0 + i * 0.65, 1.5, 0.45) : smdPad(i + 1, 2.9, y0 + (n - 1 - i) * 0.65, 1.5, 0.45)));
    pads.push(smdPad(17, 0, 0, 2.46, 2.31, "EP"));
    return smdFp("HTSSOP-16-EP", "HTSSOP-16 PowerPAD (TI PWP), 0.65 mm pitch, 4.4 × 5.0 mm body, thermal pad down: solder it to ground copper with vias", pads,
      [{ t: "line", x1: -1.4, y1: -2.75, x2: 1.4, y2: -2.75 }, { t: "line", x1: -1.4, y1: 2.75, x2: 1.4, y2: 2.75 }, { t: "line", x1: -3.9, y1: y0 - 0.4, x2: -3.9, y2: y0 + 0.4 }]);
  }
  // HTSSOP-24 PowerPAD (TI PWP0024J, DRV10983; the DRV10983's own sheet has no drawing, the DRV10983-Q1's has):
  // 4.4 × 7.8 mm body, leads over 6.4 mm, 0.65 mm pitch; TI's land: 1.5 × 0.45 mm pads on rows 5.8 mm apart, the
  // thermal pad's land 3.2 × 5.26 mm (pin 25, ground)
  function htssop24ep() {
    const n = 24, h = n / 2, y0 = -(h - 1) / 2 * 0.65;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -2.9, y0 + i * 0.65, 1.5, 0.45) : smdPad(i + 1, 2.9, y0 + (n - 1 - i) * 0.65, 1.5, 0.45)));
    pads.push(smdPad(25, 0, 0, 3.2, 5.26, "EP"));
    return smdFp("HTSSOP-24-EP", "HTSSOP-24 PowerPAD (TI PWP), 0.65 mm pitch, 4.4 × 7.8 mm body, thermal pad down: solder it to ground copper with vias", pads,
      [{ t: "line", x1: -1.4, y1: -4.15, x2: 1.4, y2: -4.15 }, { t: "line", x1: -1.4, y1: 4.15, x2: 1.4, y2: 4.15 }, { t: "line", x1: -3.9, y1: y0 - 0.4, x2: -3.9, y2: y0 + 0.4 }]);
  }
  // HSOP-8 PowerPAD (TI DDA0008B, DRV8871): an SOIC-8 body (3.9 × 4.9 mm, leads over 6.0 mm) with a thermal pad;
  // TI's land: 1.55 × 0.6 mm pads on rows 5.4 mm apart, the pad's land 2.71 × 3.4 mm (pin 9, ground)
  function hsop8ep() {
    const y0 = -1.5 * 1.27;
    const pads = Array.from({ length: 8 }, (_, i) => (i < 4 ? smdPad(i + 1, -2.7, y0 + i * 1.27, 1.55, 0.6) : smdPad(i + 1, 2.7, y0 + (7 - i) * 1.27, 1.55, 0.6)));
    pads.push(smdPad(9, 0, 0, 2.71, 3.4, "EP"));
    return smdFp("HSOP-8-EP", "HSOP-8 PowerPAD (TI DDA, SOIC-8 with a thermal pad), 1.27 mm pitch, thermal pad down: solder it to ground copper with vias", pads,
      [{ t: "line", x1: -1.4, y1: -2.75, x2: 1.4, y2: -2.75 }, { t: "line", x1: -1.4, y1: 2.75, x2: 1.4, y2: 2.75 }, { t: "line", x1: -3.75, y1: y0 - 0.5, x2: -3.75, y2: y0 + 0.5 }]);
  }
  // TO-263-7 (Infineon P-TO-263-7, BTS7960B): Infineon's footprint: the tab's land 10.8 × 9.4 mm (pin 8, the output),
  // seven 0.8 × 4.6 mm lead pads at 1.27 mm, 16.15 mm from the tab land's far edge to the lead pads' ends
  function to263_7() {
    const pads = Array.from({ length: 7 }, (_, i) => smdPad(i + 1, (i - 3) * 1.27, 5.775, 0.8, 4.6));
    pads.push(smdPad(8, 0, -3.375, 10.8, 9.4, "TAB"));
    return smdFp("TO-263-7", "TO-263-7 (D²PAK-7, Infineon P-TO-263-7), 1.27 mm pitch, the tab soldered down (pin 8)", pads,
      [{ t: "line", x1: -5.6, y1: 2.9, x2: -5.6, y2: 4.2 }, { t: "line", x1: 5.6, y1: 2.9, x2: 5.6, y2: 4.2 }]);
  }
  // TO-263-5 (TI KTT, LM2576S / LM2596S): five 1.07 × 3.6 mm lead pads at 1.7 mm, the tab's land 10.8 × 9.4 mm (pin 6, GND)
  function to263_5() {
    const pads = Array.from({ length: 5 }, (_, i) => smdPad(i + 1, (i - 2) * 1.7, 5.275, 1.07, 3.6));
    pads.push(smdPad(6, 0, -3.375, 10.8, 9.4, "TAB"));
    return smdFp("TO-263-5", "TO-263-5 (D²PAK-5, TI KTT), 1.7 mm pitch, the tab soldered down (pin 6)", pads,
      [{ t: "line", x1: -5.6, y1: 2.9, x2: -5.6, y2: 4.2 }, { t: "line", x1: 5.6, y1: 2.9, x2: 5.6, y2: 4.2 }]);
  }
  // MultiPowerSO-30 (ST, VNH2SP30-E / VNH5019A-E): 16.0 × 17.2 mm body, leads over 19.0 mm, 1 mm pitch, turned so pin 1
  // is at the top left; ST's suggested land: 0.65 × 1.3 mm pads, the three slugs' lands: VCC 5.25 × 10.3 mm by pins 1–15
  // (pin 31), OUTA and OUTB 5.25 × 6.23 mm by pins 25–30 and 16–21 (pins 32, 33), 2.1 mm apart and 0.85 mm from VCC's
  function mpso30() {
    const pads = Array.from({ length: 30 }, (_, i) => (i < 15 ? smdPad(i + 1, -9.1, -7 + i, 1.3, 0.65) : smdPad(i + 1, 9.1, 7 - (i - 15), 1.3, 0.65)));
    pads.push(smdPad(31, -3.05, 0, 5.25, 10.3, "VCC"), smdPad(32, 3.05, -4.165, 5.25, 6.23, "OUTA"), smdPad(33, 3.05, 4.165, 5.25, 6.23, "OUTB"));
    return smdFp("MPSO-30", "MultiPowerSO-30 (ST), 1 mm pitch, 16 × 17.2 mm body, three slugs soldered down (VCC, OUTA, OUTB: big copper areas)", pads,
      [{ t: "line", x1: -8.0, y1: -8.7, x2: 8.0, y2: -8.7 }, { t: "line", x1: -8.0, y1: 8.7, x2: 8.0, y2: 8.7 }, { t: "line", x1: -10.2, y1: -7.5, x2: -10.2, y2: -6.5 }]);
  }
  // TSSOP (TI PW, JEDEC MO-153; Cirrus 28L TSSOP): 4.4 mm body, leads over 6.4 mm, 0.65 mm pitch; TI's land:
  // 1.5 × 0.45 mm pads on rows 5.8 mm apart
  function tssop(n) {
    const h = n / 2, y0 = -(h - 1) / 2 * 0.65, L = { 14: 5.0, 16: 5.0, 20: 6.5, 24: 7.8, 28: 9.7 }[n];
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -2.9, y0 + i * 0.65, 1.5, 0.45) : smdPad(i + 1, 2.9, y0 + (n - 1 - i) * 0.65, 1.5, 0.45)));
    return smdFp(`TSSOP-${n}`, `TSSOP-${n}, 0.65 mm pitch, 4.4 × ${L} mm body (pin 1 at the top left)`, pads,
      [{ t: "line", x1: -1.4, y1: -L / 2, x2: 1.4, y2: -L / 2 }, { t: "line", x1: -1.4, y1: L / 2, x2: 1.4, y2: L / 2 }, { t: "line", x1: -3.9, y1: y0 - 0.4, x2: -3.9, y2: y0 + 0.4 }]);
  }
  // SSOP-28 (TI DB0028A: PCM1794A, PCM2704; Wolfson DS 28-pin, WM8805): 5.3 × 10.2 mm body, leads over 7.8 mm,
  // 0.65 mm pitch; TI's land: 1.85 × 0.45 mm pads on rows 7 mm apart
  function ssop28() {
    const n = 28, h = n / 2, y0 = -(h - 1) / 2 * 0.65;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -3.5, y0 + i * 0.65, 1.85, 0.45) : smdPad(i + 1, 3.5, y0 + (n - 1 - i) * 0.65, 1.85, 0.45)));
    return smdFp("SSOP-28", "SSOP-28, 0.65 mm pitch, 5.3 × 10.2 mm body (TI DB0028A; pin 1 at the top left)", pads,
      [{ t: "line", x1: -1.9, y1: -5.25, x2: 1.9, y2: -5.25 }, { t: "line", x1: -1.9, y1: 5.25, x2: 1.9, y2: 5.25 }, { t: "line", x1: -4.75, y1: y0 - 0.4, x2: -4.75, y2: y0 + 0.4 }]);
  }
  // an optical (TOSLINK-type) socket on the board's edge, Everlight PLT133/T10W: pins 1 2 3 (0.8 mm holes) 2.54 mm
  // apart, the two mounting pins (4, 5; 1.1 mm holes) 5.08 mm apart, 2.62 mm behind them; a 9.7 × 13.5 mm body whose
  // fibre opening faces away from the pins (put that edge on the board's edge)
  function optT10() {
    const pads = [pad(1, -2.54, 0, 1.6, 0.8, "rect"), pad(2, 0, 0, 1.6, 0.8, "circle"), pad(3, 2.54, 0, 1.6, 0.8, "circle"), pad(4, -2.54, -2.62, 2.0, 1.1, "circle"), pad(5, 2.54, -2.62, 2.0, 1.1, "circle")];
    return fp("OPT-T10", "optical S/PDIF socket (Everlight Photolink T10 housing): 3 pins on 2.54 mm and 2 mounting pins; the fibre opening at the far edge", pads,
      [{ t: "rect", x: -4.85, y: -11.8, w: 9.7, h: 13.5 }, { t: "line", x1: -2, y1: -11.8, x2: 2, y2: -11.8 }]);
  }
  // SSOP-32 (Nisshinbo PI-SSOP32-E-B, MUSES72320): 5.6 × 11.0 mm body, leads over 7.6 mm, 0.65 mm pitch; the maker's
  // land: 0.35 × 1.0 mm pads on rows 7.1 mm apart
  function ssop32() {
    const n = 32, h = n / 2, y0 = -(h - 1) / 2 * 0.65;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -3.55, y0 + i * 0.65, 1.0, 0.35) : smdPad(i + 1, 3.55, y0 + (n - 1 - i) * 0.65, 1.0, 0.35)));
    return smdFp("SSOP-32", "SSOP-32, 0.65 mm pitch, 5.6 × 11.0 mm body (Nisshinbo PI-SSOP32-E-B; pin 1 at the top left)", pads,
      [{ t: "line", x1: -2.0, y1: -5.6, x2: 2.0, y2: -5.6 }, { t: "line", x1: -2.0, y1: 5.6, x2: 2.0, y2: 5.6 }, { t: "line", x1: -4.4, y1: y0 - 0.4, x2: -4.4, y2: y0 + 0.4 }]);
  }
  // PowerPAD HTSSOP (TI DAD/DAP-32, 0.65 mm pitch; DDV-44, 0.635 mm), 6.1 mm body, the pins numbered as a SOIC's;
  // TI's land pattern: 1.5 × 0.45 mm pads on rows 6 mm apart. "-EP": the thermal pad down (DAP), soldered to a
  // 3.04 × 3.74 mm land (pin n + 1, ground); without it the pad is up, for a heatsink on top (DAD, DDV)
  // HTSSOP-56 (TI DCA, DRV8301): 0.5 mm pitch, 6.1 × 14 mm body, 0.3 mm pads; the sheet has no land drawing, so the
  // thermal land is the common 3.61 × 6.35 mm of this package (KiCad's HTSSOP-56 EP3.61x6.35), pin 57
  function htssop(n, ep) {
    const h = n / 2, pitch = n === 56 ? 0.5 : n === 44 ? 0.635 : 0.65, y0 = -(h - 1) / 2 * pitch, L = n === 32 ? 11 : 14, w = n === 56 ? 0.3 : pitch * 0.68;
    const pads = Array.from({ length: n }, (_, i) => (i < h ? smdPad(i + 1, -3.0, y0 + i * pitch, 1.5, w) : smdPad(i + 1, 3.0, y0 + (n - 1 - i) * pitch, 1.5, w)));
    if (ep) pads.push(n === 56 ? smdPad(n + 1, 0, 0, 3.61, 6.35, "EP") : smdPad(n + 1, 0, 0, 3.04, 3.74, "EP"));
    return smdFp(`HTSSOP-${n}${ep ? "-EP" : ""}`, `HTSSOP-${n} PowerPAD, ${pitch} mm pitch, 6.1 × ${L} mm body (pin 1 at the top left)${ep ? ", thermal pad down: solder it to ground copper with vias" : ", thermal pad up: a heatsink on top"}`, pads,
      [{ t: "line", x1: -2.0, y1: -L / 2, x2: 2.0, y2: -L / 2 }, { t: "line", x1: -2.0, y1: L / 2, x2: 2.0, y2: L / 2 }, { t: "line", x1: -3.9, y1: y0 - 0.5, x2: -3.9, y2: y0 + 0.5 }]);
  }
  // a quad package's pads, counter-clockwise seen from the top: the left side top to bottom, the bottom left to right,
  // the right bottom to top, the top right to left; q.start names the side pin 1 is on, q.n the pins on each side
  // ([left, bottom, right, top]), q.rx / q.ry the pad rows' centres, q.l × q.w a pad (long side outwards)
  function quadPads(q) {
    const sides = ["l", "b", "r", "t"], first = sides.indexOf(q.start), pads = [];
    let num = 1;
    for (let k = 0; k < 4; k++) {
      const sd = sides[(first + k) % 4], cnt = q.n[(first + k) % 4], horiz = sd === "b" || sd === "t";
      for (let i = 0; i < cnt; i++) {
        const off = (i - (cnt - 1) / 2) * q.pitch;
        if (sd === "l") pads.push(smdPad(num++, -q.rx, off, q.l, q.w));
        else if (sd === "b") pads.push(smdPad(num++, off, q.ry, q.w, q.l));
        else if (sd === "r") pads.push(smdPad(num++, q.rx, -off, q.l, q.w));
        else pads.push(smdPad(num++, -off, -q.ry, q.w, q.l));
        void horiz;
      }
    }
    return pads;
  }
  // QFN-30 (ESS, ES9038Q2M): 5 × 3 mm, 0.4 mm pitch, 10 pins on the long sides and 5 on the short ones, pin 1 at the
  // bottom row's left end; the sheet gives no land, so 0.75 × 0.22 mm pads reaching 0.4 mm under the body and the
  // exposed pad's land 3.8 × 1.8 mm (pin 31, DGND)
  function qfn30ep() {
    const pads = quadPads({ start: "b", n: [5, 10, 5, 10], pitch: 0.4, rx: 2.475, ry: 1.475, l: 0.75, w: 0.22 });
    pads.push(smdPad(31, 0, 0, 3.8, 1.8, "EP"));
    return smdFp("QFN-30-EP", "QFN-30, 5 × 3 mm, 0.4 mm pitch, exposed pad down (pin 31): solder it to ground copper with vias", pads,
      [{ t: "line", x1: -2.6, y1: -1.6, x2: -2.2, y2: -1.6 }, { t: "line", x1: 2.2, y1: -1.6, x2: 2.6, y2: -1.6 }, { t: "line", x1: 2.2, y1: 1.6, x2: 2.6, y2: 1.6 }, { t: "line", x1: -2.6, y1: 2.0, x2: -2.2, y2: 2.0 }]);
  }
  // LQFP-48 (JEDEC MS-026, AKM 48LQFP, ADI ST-48): 7 × 7 mm body, leads over 9 mm, 0.5 mm pitch; the common land
  // (IPC-7351, KiCad's LQFP-48_7x7mm_P0.5mm): 1.475 × 0.3 mm pads on rows 8.325 mm apart, pin 1 at the left side's top
  function lqfp48() {
    const pads = quadPads({ start: "l", n: [12, 12, 12, 12], pitch: 0.5, rx: 4.1625, ry: 4.1625, l: 1.475, w: 0.3 });
    return smdFp("LQFP-48", "LQFP-48, 7 × 7 mm body, 0.5 mm pitch (pin 1 at the top of the left side)", pads,
      [{ t: "line", x1: -3.6, y1: -3.6, x2: -3.1, y2: -3.6 }, { t: "line", x1: -3.6, y1: -3.6, x2: -3.6, y2: -3.1 }, { t: "line", x1: 3.6, y1: -3.6, x2: 3.1, y2: -3.6 }, { t: "line", x1: 3.6, y1: -3.6, x2: 3.6, y2: -3.1 },
        { t: "line", x1: 3.6, y1: 3.6, x2: 3.1, y2: 3.6 }, { t: "line", x1: 3.6, y1: 3.6, x2: 3.6, y2: 3.1 }, { t: "line", x1: -3.6, y1: 3.6, x2: -3.1, y2: 3.6 }, { t: "line", x1: -3.6, y1: 3.6, x2: -3.6, y2: 3.1 }, { t: "line", x1: -5.1, y1: -3.0, x2: -5.1, y2: -2.5 }]);
  }
  // SMD trimmer, Bourns TC33X style (3 × 3 mm): 1 and 2 at the bottom, the wiper at the top
  function trimTc33() {
    return smdFp("TRIM-TC33", "Trimmer TC33X, SMD 3.8 × 3.6 mm (1 · wiper · 2); check the land against your part's datasheet",
      [smdPad(1, -1.0, 1.45, 1.2, 1.2, "1"), smdPad(2, 0, -1.5, 2.0, 1.3, "W"), smdPad(3, 1.0, 1.45, 1.2, 1.2, "2")],
      [{ t: "line", x1: -1.9, y1: -0.7, x2: -1.9, y2: 0.7 }, { t: "line", x1: 1.9, y1: -0.7, x2: 1.9, y2: 0.7 }]);
  }
  /** A footprint by name ("AXIAL-10.16", "TO-92-EBC", "SOCKET-B9A", "WIRE-3" …) */
  // body: the real part's size ({ l, d, w, h, lead } in mm, from its part number or set by hand):
  // the silkscreen outline and the holes follow it (f.body keeps it for the 3D model)
  // Footprints a board brings with it (board.footprints: a KiCad board's own, kicad-import.js), by
  // name ("KICAD:…"): drawn, checked and exported like the ones above
  const CUSTOM = new Map();
  const isCustom = name => CUSTOM.has(String(name || ""));
  function registerFootprints(board) {
    const fps = board && board.footprints;
    if (fps && typeof fps === "object") Object.keys(fps).forEach(k => { const f = fps[k]; if (f && Array.isArray(f.pads) && Array.isArray(f.box)) CUSTOM.set(k, f); });
  }
  function footprint(name, pinNames, body) {
    if (CUSTOM.has(name)) {
      const c = CUSTOM.get(name), f = { ...c, name, title: c.title || name, silk: c.silk || [], holes: c.holes || [], custom: true };
      // its own 3D body (the footprint editor's, or a KiCad footprint's fabrication outline) tells how tall it stands
      const z = (c.body3d || c.fab) && root.Board3D ? root.Board3D.bodyHeight(f) : 0;
      if (z > 0) f.zHeight = z;
      return f;
    }
    const f = shape(name, pinNames, body);
    if (f && body && Object.keys(body).length) f.body = body;
    return f;
  }
  function shape(name, pinNames, body) {
    let m;
    if ((m = /^AXIAL-([\d.]+)$/.exec(name)) && AXIAL[m[1]]) return axial(+m[1], false, body);
    if ((m = /^AXIAL-([\d.]+)-V$/.exec(name)) && AXIAL[m[1]]) return axialV(+m[1], body);
    if ((m = /^DIODE-([\d.]+)$/.exec(name)) && AXIAL[m[1]]) return axial(+m[1], true, body);
    if ((m = /^BOX-([\d.]+)$/.exec(name)) && BOX[m[1]]) return box(+m[1], body);
    if ((m = /^RADIAL-D([\d.]+)-P([\d.]+)$/.exec(name))) return radial(+m[1], +m[2], body);
    if ((m = /^TO-92-([A-Z]{3})$/.exec(name))) return to92(m[1]);
    if ((m = /^TO-18-([A-Z]{3})$/.exec(name))) return to18(m[1]);
    if ((m = /^(TO-1|TO-5|MP)-([A-Z]{3})$/.exec(name))) return bigCan(m[1], m[2]);
    if ((m = /^TO-126-([A-Z]{3})$/.exec(name))) return to126(m[1]);
    if ((m = /^TO-220-([A-Z]{2,3})$/.exec(name))) return to220(m[1]);
    if (name === "TO-220-TRIAC" || name === "TO-92-TRIAC") return triacFp(name);
    if (name === "SSR-G3MB") return g3mbFp();
    if (name === "ACDC-IRM" || name === "ACDC-HLK" || name === "DCDC-SIP4") return moduleFp(name);
    if (name === "GDT-8x6") return gdtFp();
    if (name === "SOT-23-6") return sot236();
    if (name === "WSON-8-EP") return wson8ep();
    if ((m = /^PPTC-P([\d.]+)-W([\d.]+)-T([\d.]+)$/.exec(name))) return pptcFp(name, +m[1], +m[2], +m[3]);
    if (name === "DO-201AD") return do201();
    if (name === "R-6") return r6();
    if ((m = /^BRIDGE-(DIP4|SIL4|GBU|KBU|WOB)$/.exec(name))) return bridgeFp(m[1]);
    if ((m = /^JACK-NMJ(4|6)HCD2$/.exec(name))) return neutrik(m[1] === "6");
    if ((m = /^JACK-NJ(2|3|5)FD-V$/.exec(name))) return njfd(+m[1]);
    if ((m = /^HEADER-1x(\d+)$/.exec(name)) && +m[1] >= 1 && +m[1] <= 40) return header(+m[1]);
    if ((m = /^FASTON-(6\.3|4\.8)$/.exec(name))) return faston(m[1]);
    if ((m = /^AMASS-(.+)$/.exec(name)) && XT_FP[m[1]]) return xtFp(m[1]);
    if ((m = /^MOLEX-([A-Z0-9]+)-(V|RA)-(\d+)$/.exec(name))) { const f = molexFp(m[1], m[2], +m[3]); if (f) return f; }
    if ((m = /^FUSE-(5X20|6\.3X32|TR5)$/.exec(name))) return fuseFp(m[1]);
    if ((m = /^(MOV|NTC)-D([\d.]+)-P([\d.]+)$/.exec(name))) {
      const L = root.CadLib, t = m[1] === "MOV" ? L.MOVS : L.NTCS, part = Object.values(t).find(x => String(x.d) === m[2] && String(x.p) === m[3]);
      // a board saved before a part's size was corrected keeps the disc its name gives
      return part ? discPart(m[1], part.d, part.p, part.w || 6, part.lead) : discPart(m[1], +m[2], +m[3], 6, 1);
    }
    if ((m = /^TO-247-([A-Z]{3})$/.exec(name))) return to247(m[1]);
    if ((m = /^TO-3P-([A-Z]{3})$/.exec(name))) return to3p(m[1]);
    if ((m = /^TO-264-([A-Z]{3})$/.exec(name))) return to264(m[1]);
    if (name === "LED-5MM") return led5();
    if (name === "LED-3MM") return led3();
    if ((m = /^POT-(\w+)$/.exec(name)) && POTS[m[1]]) return pot(m[1]);
    if (name === "TRIM-3296W") return trim3296();
    if ((m = /^DISC-([\d.]+)$/.exec(name)) && ["2.54", "5.08", "7.62"].includes(m[1])) return disc(+m[1], body);
    if ((m = /^ECAP-AXIAL-([\d.]+)$/.exec(name)) && ECAP_AXIAL[m[1]]) return ecapAxial(+m[1]);
    if ((m = /^SNAPIN-D(\d+)$/.exec(name)) && SNAPIN.includes(+m[1])) return snapin(+m[1], body);
    if ((m = /^TERM-([\d.]+)-(\d+)$/.exec(name)) && ["5.08", "7.5"].includes(m[1])) return terminal(+m[1], pinNames && pinNames.length === +m[2] ? pinNames : Array.from({ length: +m[2] }, (_, i) => String(i + 1)));
    if ((m = /^JACK-(RCA|3\.5|6\.35)$/.exec(name))) return jack(m[1]);
    if (name === "SMA-V") return smaVertical();
    if (name === "RFX-4" || name === "RFX-5") return rfxFp(name === "RFX-5");
    if (name === "CERFIL-SIP3") return cerfilFp();
    if (name === "SOT-143" || name === "DGMOS-X4") return dgmosFp(name);
    if (name === "MICRO-X" || name === "CD636") return rficFp(name);
    if (name === "SMA-EDGE" || name === "BNC-RA" || name === "F-RA" || name === "UFL") return rfConnFp(name);
    if (name === "TOROID-T37" || name === "TOROID-T50") return toroidFp(name.slice(7));
    if (name === "TRIMCAP-5MM") return trimcapFp();
    // Johanson 2450AT18A100: its data sheet's lands, 0.8 × 1.6 mm, 2.6 mm between them, 4.2 mm over both
    if (name === "ANT-3216") return pin1Mark(smdFp("ANT-3216", "Chip antenna 3.2 × 1.6 mm (Johanson 2450AT18A100): pad 1 the feed, pad 2 not connected; no copper under it or beside it on any layer", [smdPad(1, -1.7, 0, 0.8, 1.6, "A"), smdPad(2, 1.7, 0, 0.8, 1.6, "NC")],
      [{ t: "line", x1: -1.6, y1: -1.05, x2: 1.6, y2: -1.05 }, { t: "line", x1: -1.6, y1: 1.05, x2: 1.6, y2: 1.05 }]));
    if ((m = /^TOGGLE-(SPDT|DPDT)$/.exec(name))) return toggle(m[1] === "DPDT" ? 2 : 1);
    if ((m = /^RELAY-(G5LE-1|G5V-2|G6K-2|TQ2)$/.exec(name))) return relayFp(m[1]);
    if ((m = /^CMC-(RN1[1-5]\d)$/.exec(name)) && root.CadLib && root.CadLib.CMC_HOUSINGS[m[1]]) return cmcFp(m[1]);
    if (name === "VTL5C") return vtl5c();
    if (name === "NEON-T2") return neonFp();
    if ((m = /^TO-220-(5|11|15)S$/.exec(name))) return to220Stagger(+m[1]);
    if (name === "SW-PUSH-6MM") return push6();
    if (name === "ENC-EC11") return ec11();
    if (name === "SERVO-HDR") return servoHdr();
    if (name === "IR-RX") return irRx();
    if (name === "ACS712-MOD") return acsMod();
    if (name === "STEPDRV-16") return stepDrv();
    if (name === "DFPLAYER-16") return dfplayerFp();
    if (name === "STEPDRV-19") return stepDrvTmc();
    if (name === "BUZZER-12MM") return buzzer12();
    if (name === "XTAL-HC49S" || name === "XTAL-3X8") return xtalFp(name);
    if (MCU_DIP[name]) {
      const f = dip(MCU_DIP[name].length), chip = name.split("-")[0].replace("ATMEGA", "ATmega").replace("ATTINY", "ATtiny");
      f.pads.forEach((q, k) => { q.name = MCU_DIP[name][k]; });
      return Object.assign(f, { name, title: `${chip} in its DIP-${f.pads.length} case (pin 1 square, the notch at the top)` });
    }
    if (name === "NTC-BEAD") return ntcBead();
    if ((m = /^XFMR-EI(\d+)-(SE|PP|PTP|PT|IS)$/.exec(name)) && EI.includes(+m[1])) return ei(+m[1], m[2]);
    if ((m = /^CHOKE-EI(\d+)$/.exec(name)) && EI.includes(+m[1])) return ei(+m[1], "CHOKE");
    if ((m = /^SOCKET-([A-Z0-9]+)(-CAP)?\.([A-Z0-9-]+)$/.exec(name))) return gcBoard(m[3]) && gcBoard(m[3]).base === m[1] ? gcSocket(m[3], !!m[2]) : null;
    if ((m = /^SOCKET-([A-Z0-9]+)(-CAP)?$/.exec(name))) return /^\d+$/.test(m[1]) ? socket(null, +m[1], !!m[2]) : socket(m[1], 0, !!m[2]);
    if ((m = /^DIP-(\d+)$/.exec(name)) && [4, 6, 8, 14, 16, 18, 20, 24, 28].includes(+m[1])) return dip(+m[1]);
    if ((m = /^SIP-(\d+)$/.exec(name)) && +m[1] >= 3 && +m[1] <= 12) return sip(+m[1]);
    if (name === "NUTUBE-6P1") return nutube();
    if ((m = /^STAR-(M3|M4)$/.exec(name))) return starPoint(m[1]);
    if ((m = /^LCD-([A-Za-z0-9-]+?)(-I2C)?$/.exec(name))) return lcdFp(m[1], !!m[2]);
    if (Object.values(MCU_FP).includes(name) && !MCU_DIP[name]) return mcuBoardFp(name);
    if ((m = /^(CHIP|LED)-(\d{4})$/.exec(name)) && CHIPS[m[2]] && (m[1] === "CHIP" || ["0805", "1206"].includes(m[2]))) return chip(m[2], m[1] === "LED");
    if (SMD_DIODES[name]) return smdDiode(name);
    if ((m = /^CP-SMD-D([\d.]+)$/.exec(name)) && SMD_ECAP[m[1]]) return smdEcap(+m[1]);
    if ((m = /^SOT-23-([A-Z]{3})$/.exec(name))) return sot23(m[1]);
    if (name === "SOT-23-5") return sot235();
    if ((m = /^(SOT-89|SOT-223|DPAK|D2PAK)-([A-Z]{3})$/.exec(name))) return tabbed(m[1], m[2]);
    if ((m = /^SOIC-(\d+)$/.exec(name)) && [8, 14, 16].includes(+m[1])) return soic(+m[1]);
    if (name === "SOIC-16W") return soicw(16);
    if (name === "SOIC-18W") return soicw(18);
    if (name === "SOIC-20W") return soicw(20);
    if (name === "SSOP-24") return ssop24();
    if ((m = /^TSSOP-(14|16|20|24|28)$/.exec(name))) return tssop(+m[1]);
    if (name === "SSOP-28") return ssop28();
    if (name === "OPT-T10") return optT10();
    if (name === "SSOP-32") return ssop32();
    if (name === "QFN-30-EP") return qfn30ep();
    if (name === "LQFP-48") return lqfp48();
    if (name === "HTSSOP-16-EP") return htssop16ep();
    if (name === "HTSSOP-24-EP") return htssop24ep();
    if (name === "HSOP-8-EP") return hsop8ep();
    if (name === "TO-263-7") return to263_7();
    if (name === "TO-263-5") return to263_5();
    if (name === "MPSO-30") return mpso30();
    if ((m = /^HTSSOP-(32|44|56)(-EP)?$/.exec(name))) return htssop(+m[1], !!m[2]);
    if (name === "TRIM-TC33") return trimTc33();
    if ((m = /^WIRE-(\d+)$/.exec(name))) return wirePads(pinNames && pinNames.length === +m[1] ? pinNames : Array.from({ length: +m[1] }, (_, i) => String(i + 1)));
    return null;
  }

  // ---------------------------------------------------------------------------
  // Stroke font for silkscreen and copper text: what the screen shows is what the Gerbers
  // get. Glyphs on a 4 × 6 grid (y down, the baseline at 6), strokes separated by "|".
  // ---------------------------------------------------------------------------
  const GLYPHS = {
    A: "0,6 0,2 2,0 4,2 4,6|0,3.5 4,3.5", B: "0,0 0,6 3,6 4,5 4,4 3,3 0,3|0,0 3,0 4,1 4,2 3,3", C: "4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5", D: "0,0 0,6 2,6 4,4 4,2 2,0 0,0",
    E: "4,0 0,0 0,6 4,6|0,3 3,3", F: "4,0 0,0 0,6|0,3 3,3", G: "4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,3 2,3", H: "0,0 0,6|4,0 4,6|0,3 4,3", I: "1,0 3,0|2,0 2,6|1,6 3,6",
    J: "4,0 4,5 3,6 1,6 0,5", K: "0,0 0,6|4,0 0,4|1,3 4,6", L: "0,0 0,6 4,6", M: "0,6 0,0 2,3 4,0 4,6", N: "0,6 0,0 4,6 4,0", O: "1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0",
    P: "0,6 0,0 3,0 4,1 4,2 3,3 0,3", Q: "1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0|2,4 4,6", R: "0,6 0,0 3,0 4,1 4,2 3,3 0,3|2,3 4,6", S: "4,1 3,0 1,0 0,1 0,2 1,3 3,3 4,4 4,5 3,6 1,6 0,5",
    T: "0,0 4,0|2,0 2,6", U: "0,0 0,5 1,6 3,6 4,5 4,0", V: "0,0 2,6 4,0", W: "0,0 1,6 2,3 3,6 4,0", X: "0,0 4,6|4,0 0,6", Y: "0,0 2,3 4,0|2,3 2,6", Z: "0,0 4,0 0,6 4,6",
    0: "1,0 3,0 4,1 4,5 3,6 1,6 0,5 0,1 1,0|0.5,5 3.5,1", 1: "1,1 2,0 2,6|1,6 3,6", 2: "0,1 1,0 3,0 4,1 4,2 0,6 4,6", 3: "0,1 1,0 3,0 4,1 4,2 3,3 4,4 4,5 3,6 1,6 0,5|1,3 3,3",
    4: "3,6 3,0 0,4 4,4", 5: "4,0 0,0 0,3 3,3 4,4 4,5 3,6 0,6", 6: "4,1 3,0 1,0 0,1 0,5 1,6 3,6 4,5 4,4 3,3 0,3", 7: "0,0 4,0 1,6",
    8: "1,0 3,0 4,1 4,2 3,3 1,3 0,4 0,5 1,6 3,6 4,5 4,4 3,3|1,3 0,2 0,1 1,0", 9: "0,5 1,6 3,6 4,5 4,1 3,0 1,0 0,1 0,2 1,3 4,3",
    "-": "1,3 3,3", "+": "0,3 4,3|2,1 2,5", ".": "2,5.4 2,6", ",": "2,5 1.4,7", "/": "0,6 4,0", "(": "3,0 2,1 2,5 3,6", ")": "1,0 2,1 2,5 1,6", ":": "2,1.6 2,2.2|2,4.4 2,5",
    "=": "0,2 4,2|0,4 4,4", "_": "0,6 4,6", "'": "2,0 2,1.5", "\"": "1,0 1,1.5|3,0 3,1.5", "%": "0,6 4,0|0,0 1,0 1,1 0,1 0,0|3,5 4,5 4,6 3,6 3,5", "×": "1,2 3,4|3,2 1,4",
    "·": "1.8,3 2.2,3", "µ": "0,7.5 0,2|0,5 1,6 3,6 4,5|4,2 4,6", "Ω": "0,6 1,6 1,5 0,3.5 0,1 1,0 3,0 4,1 4,3.5 3,5 3,6 4,6", "#": "1,0 1,6|3,0 3,6|0,2 4,2|0,4 4,4",
    "~": "0,3.5 1,2.5 3,3.5 4,2.5", "<": "4,1 0,3 4,5", ">": "0,1 4,3 0,5", "!": "2,0 2,4|2,5.4 2,6", "?": "0,1 1,0 3,0 4,1 4,2 2,3.5 2,4|2,5.4 2,6", "&": "4,6 0.5,2 0.5,1 1.5,0 2.5,1 2.5,2 0,4 0,5 1,6 2.5,6 4,4"
  };
  /** Text as strokes, centred on (x, y): size is the cap height; rot in 90° steps (counter-clockwise
      on screen), mirror for the bottom side. Returns { w: stroke width, lines: [[[x, y]...]...], width } */
  // ${REV} in a board text: the revision the CAD's sheet came from (File ▾ → Revisions…), r5 or r5+
  const revText = t => String(t).replace(/\$\{REV(?:ISION)?\}/gi, () => (typeof root !== "undefined" && root.CadRevLabel) || "");
  function strokeText(text, x, y, size, rot, mirror) {
    const u = size / 6, chars = [...revText(text)].map(c => (GLYPHS[c] ? c : c.toUpperCase())), adv = 6 * u, W = Math.max(0, chars.length * adv - 2 * u), lines = [];
    const tf = (px, py) => { let X = px - W / 2, Y = py - 3 * u; for (let r = 0; r < ((rot || 0) & 3); r++) [X, Y] = [Y, -X]; if (mirror) X = -X; return [+(x + X).toFixed(4), +(y + Y).toFixed(4)]; };
    chars.forEach((ch, i) => { const g = GLYPHS[ch]; if (g) g.split("|").forEach(st => lines.push(st.split(" ").map(pt => { const [a, b] = pt.split(",").map(Number); return tf(i * adv + a * u, b * u); }))); });
    return { w: +Math.max(0.12, size / 8).toFixed(3), lines, width: W };
  }

  // Pin order of each transistor package, pad 1 first, from the maker's drawing. Parts marked
  // "verify" have pinouts that differ between makers: check the datasheet of the part you buy.
  // a SPICE part drawn as a regulator: the orders of its pins the makers use (I input, G ground or adjust, O output)
  const REG_ORDERS = ["IGO", "OGI", "GIO", "GOI"];
  const PINOUT = {
    "BF199": ["BEC"], "2N3866": ["EBC"], "2N5109": ["EBC"], "2N4416": ["SDG"],
    "2N2222A": ["EBC"], "2N3904": ["EBC"], "BC107": ["EBC"], "BC547B": ["CBE"], "BC546B": ["CBE"], "BC549C": ["CBE"], "BD139": ["ECB"], "MPSA42": ["EBC"], "MJE340": ["ECB"],
    "2N2907A": ["EBC"], "2N3906": ["EBC"], "BC177": ["EBC"], "BC557B": ["CBE"], "BC556B": ["CBE"], "BC559C": ["CBE"], "BD140": ["ECB"], "MPSA92": ["EBC"], "MJE350": ["ECB"],
    "2N7000": ["SGD"], "BS170": ["DGS"], "BS250": ["DGS", "verify"], "LND150": ["SGD", "verify"], "DN2540": ["GDS"],
    "IRF510": ["GDS"], "IRF540": ["GDS"], "IRF820": ["GDS"], "IRF840": ["GDS"], "IRF9540": ["GDS"], "IRF9610": ["GDS"], "IRF9640": ["GDS"],
    // power pairs: pin 1 left, the leads down, the type printed towards you. A TO-3 can is the
    // collector (its case); its two pins are B and E, so it goes on wires (heatsink on the chassis)
    "2SD669A": ["ECB"], "2SB649A": ["ECB"], "2SC4793": ["BCE"], "2SA1837": ["BCE"], "MJE15032": ["BCE"], "MJE15033": ["BCE"],
    "TIP41C": ["BCE"], "TIP42C": ["BCE"], "TIP142": ["BCE"], "TIP147": ["BCE"], "TIP122": ["BCE"], "TIP127": ["BCE"], "TIP35C": ["BCE"], "TIP36C": ["BCE"], "MJL4281A": ["BCE"], "MJL4302A": ["BCE"], "2SC5200": ["BCE"], "2SA1943": ["BCE"], "MJL3281A": ["BCE"], "MJL1302A": ["BCE"],
    "MJL21194": ["BCE"], "MJL21193": ["BCE"], "MJ15003": ["BEC"], "MJ15004": ["BEC"], "MJ15024": ["BEC"], "MJ15025": ["BEC"], "2N3055": ["BEC"], "MJ2955": ["BEC"],
    // germanium: the cans' leads read E, B, C round the circle from the tab (the collector is
    // marked by a dot or the wider spacing on some makes); the USSR parts' pinouts vary by year
    "AC127": ["EBC", "verify"], "AC128": ["EBC", "verify"], "AC187": ["EBC", "verify"], "AC188": ["EBC", "verify"], "OC71": ["EBC", "verify"], "NKT275": ["EBC", "verify"], "2N404": ["EBC"],
    "AD149": ["BEC"], "AD161": ["ECB", "verify"], "AD162": ["ECB", "verify"], "P213B": ["BEC", "verify"],
    "MP39B": ["EBC", "verify"], "MP40A": ["EBC", "verify"], "MP41A": ["EBC", "verify"], "MP42B": ["EBC", "verify"], "MP25B": ["EBC", "verify"], "MP26B": ["EBC", "verify"], "MP38A": ["EBC", "verify"],
    "GT402G": ["EBC", "verify"], "GT404G": ["EBC", "verify"],
    // USSR silicon and germanium (the reference books' drawings; round-flange and TO-3 power parts go on wires)
    "KT315G": ["BCE"], "KT361G": ["BCE", "verify"], "KT3102BM": ["CBE"], "KT3102EM": ["CBE"], "KT3107B": ["CBE", "verify"], "KT3107L": ["CBE", "verify"],
    "KT342BM": ["CBE"], "KT502E": ["CBE"], "KT503E": ["CBE"], "KT3117A1": ["CBE"], "KT940A": ["ECB"], "KT9115A": ["ECB"],
    "KT969A": ["ECB"], "KT604BM": ["ECB"], "KT605BM": ["ECB"], "KT611BM": ["ECB"], "KT815G": ["ECB"], "KT814G": ["ECB"],
    "KT817G": ["ECB"], "KT816G": ["ECB"], "KT961B": ["ECB"], "KT639D": ["ECB"], "KT972A": ["ECB"], "KT973A": ["ECB"],
    "KT819G": ["ECB"], "KT818G": ["ECB"], "KT819GM": ["BEC"], "KT818GM": ["BEC"], "KT805A": ["BEC", "verify"], "KT808A": ["BEC", "verify"],
    "KT803A": ["BEC", "verify"], "KT812B": ["BEC", "verify"], "KT838A": ["BEC", "verify"], "KT827A": ["BEC"], "KT825G": ["BEC"], "MP20B": ["EBC", "verify"],
    "MP21D": ["EBC", "verify"], "P27A": ["EBC", "verify"], "P401": ["BCE", "verify"], "GT403B": ["BCE", "verify"], "GT703G": ["BEC", "verify"], "GT806V": ["BEC", "verify"],
    "GT905A": ["BEC", "verify"], "P201AE": ["BEC", "verify"], "P210A": ["BEC", "verify"], "P214A": ["BEC", "verify"], "P215": ["BEC", "verify"], "P217A": ["BEC", "verify"],
    // 3.341.0: BF469/470, BF871/872 and the Hitachi 2SC2547/2SA1084 E-C-B; the USSR cans from Andrey's notes (П13–П16,
    // МП1xx: collector apart, then base and emitter); ГТ308 E-C-B in a row and ГТ322 E, B, C round the can (rudatasheet.ru
    // drawings; ГТ322's 4th lead the shield, not drawn); Toshiba TO-92 JFETs D-G-S, the SOT-23 ones (2SK209, BF862) D-S-G; power MOSFETs G-D-S, the TO-3 laterals G-S with the drain the case
    "BF469": ["ECB"], "BF470": ["ECB"], "BF871": ["ECB"], "BF872": ["ECB"], "2SC2547": ["ECB"], "2SA1084": ["ECB"],
    "GT308B": ["ECB"], "GT308V": ["ECB"], "GT322A": ["EBC"], "GT322B": ["EBC"], "P13B": ["EBC", "verify"], "P14B": ["EBC", "verify"],
    "P15A": ["EBC", "verify"], "P16B": ["EBC", "verify"], "MP101B": ["EBC", "verify"], "MP111B": ["EBC", "verify"], "MP113A": ["EBC", "verify"], "MP114": ["EBC", "verify"],
    "MP115": ["EBC", "verify"], "MP116": ["EBC", "verify"],
    "2SK117-Y": ["DGS"], "2SK117-GR": ["DGS"], "2SK117-BL": ["DGS"], "2SK209-GR": ["DSG", "verify"], "2SK209-BL": ["DSG", "verify"], "2SK369-GR": ["DGS"], "2SK369-BL": ["DGS"], "2SK369-V": ["DGS"],
    "2SK246-GR": ["DGS"], "2SK246-BL": ["DGS"], "2SJ103-GR": ["DGS"], "2SJ103-BL": ["DGS"], "LSK389A": ["DSG"], "LSK389B": ["DSG"], "LSK389C": ["DSG"], "LSK389D": ["DSG"], "BF862": ["DSG"],
    "2SK2013": ["GDS"], "2SK1530": ["GDS"], "2SJ201": ["GDS"], "2SK2221": ["GDS"], "2SJ352": ["GDS"], "BUZ900": ["GSD"], "BUZ905": ["GSD"], "FQP30N06": ["GDS"], "FQP27P06": ["GDS"],
    "FQA28N15": ["GDS"], "FQA36P15": ["GDS"], "IXTP16N25L2": ["GDS"], "IXTP3N50D2": ["GDS"], "IXTP08N50D2": ["GDS"],
    "IRFP240": ["GDS"], "IRFP250": ["GDS"], "IRFP460": ["GDS"], "IRFP9240": ["GDS"], "2SK1058": ["GSD"], "2SJ162": ["GSD"], "ECX10N20": ["GSD"], "ECX10P20": ["GSD"],
    "IRF530": ["GDS"], "IRF9530": ["GDS"], "IRF610": ["GDS"], "IRF740": ["GDS"], "IRF830": ["GDS"], "IRFBC40": ["GDS"], "IRFBE30": ["GDS"], "IRFZ44": ["GDS"], "IRLZ44": ["GDS"], "IRFP140": ["GDS"], "IRFP9140": ["GDS"], "STP5NK100Z": ["GDS"], "STF3N80K5": ["GDS"], "AO3400": ["GSD"], "BSS138": ["GSD"], "C2M0280120D": ["GDS"], "2SK3878": ["GDS"],
    "KP501A": ["GDS", "verify"], "KP505A": ["SDG", "verify"], "KP707V1": ["SDG"], "KP809A1": ["GDS"],
    // JFETs: most American TO-92 parts D-S-G, but J175 D-G-S and 2N5460 S-D-G; the Toshiba types
    // (and their replacements) put the gate in the middle, so drain and source may swap without harm
    "J201": ["DSG"], "J113": ["DSG"], "J310": ["DSG", "verify"], "2N5457": ["DSG"], "MPF102": ["DSG"], "2N5460": ["SDG"], "J175": ["DGS"],
    "2SK170": ["DGS", "verify"], "LSK170B": ["DGS", "verify"], "2SJ74": ["DGS", "verify"], "2SK30A": ["SGD"],
    // onsemi's BF245 and BF256B: G-S-D (Philips' BF245 D-S-G); the USSR cans from the key: S-D-G
    "2N5458": ["DSG"], "J111": ["DSG"], "J112": ["DSG"], "BF245A": ["GSD", "verify"], "BF245B": ["GSD", "verify"], "BF245C": ["GSD", "verify"],
    "BF256B": ["GSD"], "2N3819": ["DGS"], "KP303V": ["SDG", "verify"], "KP303E": ["SDG", "verify"], "KP302A": ["SDG", "verify"], "KP302B": ["SDG", "verify"],
    "KP307B": ["SDG", "verify"], "KP307D": ["SDG", "verify"], "KP307E": ["SDG", "verify"], "KP103ZH": ["SDG", "verify"], "KP103L": ["SDG", "verify"], "KP103M": ["SDG", "verify"],
    // regulators by their pins: I input, O output, A adjust, G ground (the TO-220 and TO-92 drawings);
    // the TL431: R reference, A anode, K cathode
    "LM317": ["AOI"], "LM317L": ["AOI"], "LM338": ["AOI"], "LM337": ["AIO"], "7805": ["IGO"], "7809": ["IGO"], "7812": ["IGO"], "7815": ["IGO"], "7824": ["IGO"],
    "78L05": ["OGI"], "78L12": ["OGI"], "7905": ["GIO"], "7912": ["GIO"], "7915": ["GIO"], "TL431": ["RAK"],
    // TL783, LM1084, LT1085: ADJ, OUT (tab), IN; LT3080's 3-lead SOT-223: SET, OUT (tab), IN; LR8 TO-92 as the maker draws it
    "TL783": ["AOI"], "LM1084": ["AOI"], "LT1085": ["AOI"], "LT1083": ["AOI"], "LT3080": ["AOI"], "LT3045": ["AOI"], "LR8": ["IOA", "verify"],
    // 3.38x: AMS1117 GND/ADJ, OUT (tab), IN; LM2990 GND, IN (tab), OUT as the 79xx; LT3042 as the LT3045
    "AMS1117-ADJ": ["AOI"], "AMS1117-3.3": ["GOI"], "AMS1117-5.0": ["GOI"], "LM2990-5": ["GIO"], "LM2990-12": ["GIO"], "LM2990-15": ["GIO"], "LT3042": ["AOI"],
    // high-voltage and low-noise pairs: onsemi TO-92 E-B-C, the TO-126 KSC3503/KSA1381 E-C-B,
    // Toshiba's TO-92 (2-5F1B) E-C-B; the 600–1000 V MOSFETs G-D-S, the IXCP10M45S G, A (drain), K (source)
    "2N5551": ["EBC"], "2N5401": ["EBC"], "BC550C": ["CBE"], "BC560C": ["CBE"], "2SC2240": ["ECB"], "2SA970": ["ECB"], "KSC3503": ["ECB"], "KSA1381": ["ECB"],
    "2SK3767": ["GDS"], "IRFBG30": ["GDS"], "IXTP01N100D": ["GDS"], "IXCP10M45S": ["GDS"],
    // 3.332.0: TO-92 E-B-C (2N4401/03, MPSA18), C-B-E (BC337/327, PN2222A), E-C-B (BC639/640, KSC1845/KSA992,
    // Toshiba, ZTX E-Line), TO-126 E-C-B (2SC2911/2SA1209); TO-220/TO-3P/TO-264 B-C-E; TO-3 B-E (case C)
    "BC337-25": ["CBE"], "BC639": ["ECB"], "2N4401": ["EBC"], "PN2222A": ["CBE"], "MPSA18": ["EBC"], "KSC1845": ["ECB"], "2SC1815": ["ECB"], "2SC2705": ["ECB"], "2SC2911": ["ECB"],
    "ZTX450": ["ECB"], "ZTX458": ["ECB"], "BC327-25": ["CBE"], "BC640": ["ECB"], "2N4403": ["EBC"], "KSA992": ["ECB"], "2SA1145": ["ECB"], "2SA1209": ["ECB"], "ZTX550": ["ECB"],
    "ZTX558": ["ECB"], "2SC3298B": ["BCE"], "MJE15034": ["BCE"], "TIP31C": ["BCE"], "BD711": ["BCE"], "BD911": ["BCE"], "TIP3055": ["BCE"], "NJW0281": ["BCE"], "2SC3281": ["BCE"],
    "2SC5242": ["BCE"], "MJ21196": ["BEC"], "2SA1306B": ["BCE"], "MJE15035": ["BCE"], "TIP32C": ["BCE"], "BD712": ["BCE"], "BD912": ["BCE"], "TIP2955": ["BCE"], "NJW0302": ["BCE"],
    "2SA1302": ["BCE"], "2SA1962": ["BCE"], "MJ21195": ["BEC"], "MJ21193": ["BEC"], "MJ21194": ["BEC"],
    // the LM334 in TO-92: V+, R, V− (P, R, M)
    "LM334": ["PRM"]
  };
  const AXIAL_FOR_WATTS = { "": 10.16, "0.125": 7.62, "0.25": 10.16, "0.5": 12.7, "1": 15.24, "2": 20.32, "3": 25.4, "5": 30.48, "10": 40.64, "20": 50.8 };
  const radialFor = c => { const u = c * 1e6; return u <= 4.7 ? [5, 2] : u <= 10 ? [6.3, 2.5] : u <= 47 ? [8, 3.5] : u <= 100 ? [10, 5] : u <= 220 ? [12.5, 5] : u <= 470 ? [16, 7.5] : u <= 1000 ? [18, 7.5] : [22, 10]; };
  const boxFor = c => (c <= 10e-9 ? 7.5 : c <= 100e-9 ? 10 : c <= 470e-9 ? 15 : 22.5);
  // The socket a valve's base fits, "-CAP" when its anode is on a top cap; null for the bases with
  // no board socket here (wire-lead subminiatures, nuvistors, the glass bases of 6С33С, ГУ-50, 6П36С,
  // the jumbo 4-pin of the 211 and 845, ГМ-70's): those go on wires to a chassis socket
  const SOCKET_OF = [[/Magnoval|B9D/i, "B9D"], [/Noval|B9A/i, "B9A"], [/B7G|^Miniature/i, "B7G"], [/Octal|K8A/i, "OCTAL"], [/UX4/i, "UX4"]];
  function socketFor(tube) {
    const s = (tube && tube.socket) || "", k = SOCKET_OF.find(([re]) => re.test(s));
    if (/^Nutube/i.test(s)) return "NUTUBE-6P1";   // soldered in: its own footprint, no socket
    return k ? `SOCKET-${k[1]}${/top cap/i.test(s) ? "-CAP" : ""}` : null;
  }

  // ---------------------------------------------------------------------------
  // From the schematic to physical parts. The CAD sends { parts: [{ id, type, label, params,
  // pins: [{ id, net }] }], names: { net: "GND" | connector name } }. Sections of one part
  // (V1.1 / V1.2, S1.1 / S1.2) are one physical part with one footprint.
  // ---------------------------------------------------------------------------
  // not on the board: these, and the sources that stand for an instrument off it (a guitar's pickup, a turntable's cartridge)
  const SKIP = new Set(["frame", "note", "irremote", "ground", "offsheet", "netlabel", "bus", "hport", "sheetsym", "rail", "scope", "vcvs", "vccs", "spblock", "coax", "pickup", "phono", "biasprobe", "loadbox", "variac"]);
  function physicalParts(netlist) {
    const L = root.CadLib, groups = new Map(), baseOf = p => { const lab = String(p.label || "").trim(), i = lab.lastIndexOf("."); return i > 0 ? lab.slice(0, i) : lab; };
    // a unit kept as KiCad drew it (a valve's heater, V1.H) belongs to the part of its name
    const own = new Map();
    (netlist.parts || []).forEach(p => { const b = baseOf(p); if (p.type !== "kicad" && b && L.LIB[p.type] && !SKIP.has(p.type)) own.set(b, own.has(b) && own.get(b) !== p.type ? null : p.type); });
    // a library part brings its footprint with it (params.fp, part-lib.js): known by its name from here on
    // (and the other packages it comes in, params.pkgs, which the board may change it to)
    const libFp = f => { if (f && Array.isArray(f.pads) && Array.isArray(f.box) && f.name) CUSTOM.set("LIB:" + f.name, f); };
    (netlist.parts || []).forEach(p => { if (p.type !== "part" || !p.params) return; libFp(p.params.fp); (p.params.pkgs || []).forEach(k => libFp(k && k.fp)); });
    (netlist.parts || []).forEach(p => {
      if (SKIP.has(p.type) || (!L.LIB[p.type] && p.type !== "heater" && p.type !== "star")) return;
      const base = baseOf(p), type = p.type === "kicad" && own.get(base) ? own.get(base) : p.type;
      const k = base ? type + "|" + base : p.id;
      if (!groups.has(k)) groups.set(k, { ref: base || "?", type, members: [] });
      groups.get(k).members.push(p);
    });
    return [...groups.values()].map(g => {
      g.members.sort((a, b) => (a.type !== g.type) - (b.type !== g.type) || String(a.label).localeCompare(String(b.label), undefined, { numeric: true }));
      g.key = g.members.map(m => m.id).sort().join("+");
      const first = g.members[0], def = L.LIB[g.type];
      g.value = g.type === "heater" ? `${first.params.v} V ~ ${fmtA(first.params.i)}` : g.type === "star" ? "star ground" : def.value ? def.value({ params: first.params, label: first.label }) : "";
      g.options = fpOptions(g);
      g.defaultFp = g.options[0];
      g.smdFp = smdOptions(g)[0] || null;   // the SMD version's footprint (null: the part stays through-hole)
      partNumber(g);
      socketChoice(g);
      return g;
    }).sort((a, b) => a.ref.localeCompare(b.ref, undefined, { numeric: true }));
  }
  // A part number (the BOM's) that names the real part: g.mpn what it says (PartNo.lookup), g.mpnFp
  // the footprint it picks (first among the options: the default of its kind, through-hole or SMD),
  // g.body its size for the silkscreen and the 3D model
  function partNumber(g) {
    const P = root.PartNo, p = g.members[0].params || {};
    g.mpn = null; g.mpnFp = null; g.body = null;
    // a catalogue electrolytic (its Model): the can's own diameter and height
    const em = g.type === "electrolytic" && root.CadLib && root.CadLib.ECAPS && root.CadLib.ECAPS[p.model];
    if (em) g.body = { d: em.d, h: em.l };
    const fc = g.type === "capacitor" && root.CadLib && root.CadLib.FILMCAPS && root.CadLib.FILMCAPS[p.model];
    const rb = g.type === "resistor" && root.CadLib && root.CadLib.RES_BODIES && root.CadLib.RES_BODIES[p.body];
    if (rb && rb.kind === "cement") g.body = { l: rb.l, d: rb.d };
    if (fc) g.body = fc.kind === "x2" ? { l: fc.l, w: fc.w, h: fc.h } : fc.kind === "y2" ? { d: fc.d } : { d: fc.d, l: fc.l };
    if (!P || !String(p.partno || "").trim()) return;
    g.mpn = P.resolve(p, g.type);
    const f = P.footprintFor(g.mpn, g.options);
    if (g.mpn && g.mpn.body && g.mpn.body.kind !== "chip") { const { kind, ...size } = g.mpn.body; g.body = size; }   // eslint-disable-line no-unused-vars
    if (!f || !shape(f)) return;
    g.mpnFp = f;
    if (isSmd(f)) g.smdFp = f;
    else g.defaultFp = f;
    if (!g.options.includes(f)) g.options = [f, ...g.options];
    else if (!isSmd(f)) g.options = [f, ...g.options.filter(o => o !== f)];
  }
  // The socket picked for a valve in the schematic (its "Socket" field, params.sock, an item of
  // tube-db.js TUBE_SOCKETS): g.sock its id, g.sockFp the footprint it means: the socket's own on
  // the board, or the wire pads when it sits on the chassis
  function socketChoice(g) {
    g.sock = null; g.sockFp = null;
    if (g.type !== "tube" && g.type !== "gasreg") return;
    const id = g.members.map(m => m.params && m.params.sock).find(Boolean); if (!id) return;
    const s = gcList().find(x => x.id === id); if (!s) return;
    g.sock = id;
    const f = s.body ? g.options.find(o => o.endsWith("." + id)) : g.options.find(o => /^WIRE-/.test(o));
    if (!f) return;
    g.sockFp = f; g.defaultFp = f;
    g.options = [f, ...g.options.filter(o => o !== f)];
  }
  /** Board parts whose part number changed since the board last saw it take the footprint it
      names (once: picking another footprint by hand afterwards stays). Returns [{ ref, fp, text }]. */
  function applyPartNumbers(board, netlist, parts) {
    const done = [], P = root.PartNo;
    (parts || physicalParts(netlist)).forEach(g => {
      const bp = board.parts[g.key]; if (!bp) return;
      const key = P ? P.norm(g.members[0].params.partno) : "";
      if ((bp.mpn || "") === key) return;
      if (key) bp.mpn = key; else delete bp.mpn;
      if (g.mpnFp && bp.fp !== g.mpnFp) { bp.fp = g.mpnFp; done.push({ ref: g.ref, fp: g.mpnFp, text: P.describe(g.mpn) }); }
    });
    // a valve whose socket was picked (or changed) in the schematic takes that socket's footprint, once
    (parts || physicalParts(netlist)).forEach(g => {
      const bp = board.parts[g.key]; if (!bp || (bp.sock || "") === (g.sock || "")) return;
      if (g.sock) bp.sock = g.sock; else delete bp.sock;
      if (g.sockFp && bp.fp !== g.sockFp) { bp.fp = g.sockFp; done.push({ ref: g.ref, fp: g.sockFp, text: `socket ${g.sock}` }); }
    });
    return done;
  }
  // the surface-mount footprints that fit a part, the default first (none for the parts that stay
  // through-hole: valves, transformers, panel pots, jacks, power transistors in big cases)
  const SMD_R = { "": "1206", "0.125": "0805", "0.25": "1206", "0.5": "2010", "1": "2512" };
  function smdOptions(g) {
    const L = root.CadLib, p = g.members[0].params, t = g.type, first = (d, all) => [d, ...all.filter(a => a !== d)];
    switch (t) {
      case "resistor": { if (L.RES_BODIES && L.RES_BODIES[p.body]) return []; const d = SMD_R[String(p.w || "")]; return d ? first("CHIP-" + d, ["0603", "0805", "1206", "2010", "2512"].map(k => "CHIP-" + k)) : []; }
      case "capacitor": { if (L.FILMCAPS && L.FILMCAPS[p.model]) return []; const d = p.c <= 1e-9 ? "0805" : p.c <= 100e-9 ? "1206" : p.c <= 1e-6 ? "1812" : "2220"; return first("CHIP-" + d, ["0603", "0805", "1206", "1210", "1812", "2220"].map(k => "CHIP-" + k)); }
      case "electrolytic": { if (L.ECAPS && L.ECAPS[p.model]) return []; const D = radialFor(p.c)[0]; return SMD_ECAP[D] ? first(`CP-SMD-D${D}`, Object.keys(SMD_ECAP).sort((a, b) => a - b).map(k => `CP-SMD-D${k}`)) : []; }
      // the SMD twins: SS14 / US1M / ES1J (SMA), S3M / SS34 (SMC), the 1N4148W and BAT85 in SOD-123; SiC: none here
      // the SMD-only ones (SOT-23, MiniMELF, SMA, SMC: their own package first), stud and chassis ones none
      case "diode": { const d = L.DIODES[p.model] || {}; if (d.pkg === "SOT-23") return ["SOT-23-ANK"]; if (d.pkg === "SOD-323") return ["SOD-323", "SOD-123"]; if (d.pkg === "MINIMELF") return ["MINIMELF", "SOD-123", "SOD-323"]; if (d.pkg === "SMA" || d.pkg === "SMC") return first(d.pkg, ["SMA", "SMB", "SMC"]);
        return d.pkg === "DO-35" ? ["SOD-123", "SOD-323", "MINIMELF"] : d.pkg === "DO-201AD" || d.pkg === "R-6" ? ["SMC", "SMB"] : d.pkg === "TO-220-2" || d.pkg === "stud" ? [] : ["SMA", "SMB", "SMC"]; }
      case "bridge": return [];
      case "zener": { const z = L.ZENERS[p.model] || {}; if (z.pkg === "R-6") return []; return z.pkg === "SMB" ? ["SMB", "SMC"] : z.p >= 5 ? ["SMC", "SMB"] : z.p >= 1 ? ["SMA", "SMB"] : ["SOD-123", "SOD-323", "MINIMELF"]; }
      case "led": return ["LED-1206", "LED-0805"];
      case "inductor": return +p.l < 0.05 && !(L.CHOKE_TX && L.CHOKE_TX[p.model]) ? ["CHIP-1210", "CHIP-1812"] : [];
      case "rfind": return (p.kind || "chip") === "chip" ? ["CHIP-0805", "CHIP-1210"] : [];
      case "antenna": return p.kind === "tuned" && (L.ANT_MODELS[p.model] || {}).fp ? [L.ANT_MODELS[p.model].fp] : [];
      case "dgmos": return ["SOT-143"];
      case "sa612": case "logdet": return ["SOIC-8"];
      case "dbmixer": return ["CD636"];
      case "mmic": return (L.MMICS[p.model] || {}).pkg === "SOT-89" ? ["SOT-89-IGO"] : ["MICRO-X"];
      case "pot": return g.members.length > 1 || g.members.some(m => m.params && m.params.sw === "spst") ? [] : ["TRIM-TC33"];
      case "timer555": case "chargepump": case "diffrx": case "balout": return ["SOIC-8"];
      case "micpre": return p.model === "INA163" ? ["SOIC-14"] : ["SOIC-8"];
      case "ota": return ["SOIC-16"];
      case "chipamp": return p.model === "LM386" ? ["SOIC-8"] : [];
      case "classd": return [((L.CLASSD_AMPS || {})[p.model] || (L.CLASSD_AMPS || {}).TPA3116D2 || { pkg: "HTSSOP-32" }).pkg];
      case "mdrv": { const m = (L.MOTOR_DRIVERS || {})[p.model] || (L.MOTOR_DRIVERS || {}).DRV8833 || {}; return m.smd ? [m.smd] : []; }
      case "bldcdrv": { const m = (L.BLDC_DRIVERS || {})[p.model] || (L.BLDC_DRIVERS || {}).DRV10983 || {}; return m.smd ? [m.smd] : []; }
      case "gdrv": { const m = (L.GATE_DRIVERS || {})[p.model] || (L.GATE_DRIVERS || {}).UCC27524 || {}; return m.smd ? [m.smd] : []; }
      case "darl": { const m = (L.DARLINGTONS || {})[p.model] || (L.DARLINGTONS || {}).ULN2003A || {}; return m.smd ? [m.smd] : []; }
      case "protic": { const m = (L.PROT_ICS || {})[p.model] || {}; return m.smd ? [m.smd] : []; }
      case "buckic": { const m = (L.BUCK_ICS || {})[p.model] || {}; return m.smd ? [m.smd] : []; }
      case "daudio": { const m = (L.DAUDIO || {})[p.model] || {}; return m.smd ? [m.smd] : []; }
      case "chip": { const m = L.busChip({ params: p }); return m.smdOnly ? [m.fp] : []; }
      case "opamp": { const m = L.OPAMPS[p.model] || {}; return [m.units === 4 ? "SOIC-14" : "SOIC-8"]; }
      case "logic": { const m = L.LOGIC_ICS[p.model] || {}; return [m.pkg === 20 ? "SOIC-20W" : m.pkg === 16 ? "SOIC-16" : "SOIC-14"]; }
      case "spice": {
        const n = g.members[0].pins.length;
        switch (p.sym) {
          case "opamp": case "comp": case "comp6": return ["SOIC-8"];
          case "reg": return ["SOT-223", "DPAK", "D2PAK", "SOT-89"].flatMap(k => REG_ORDERS.map(o => `${k}-${o}`));
          case "shunt": return ["SOT-23-KRA", "SOT-89-RAK"];
          case "opto": case "optob": return [];
          case "diode": case "zener": return ["SMA", "SMB", "SMC", "SOD-123", "SOD-323", "MINIMELF"];
          case "npn": case "pnp": return ["SOT-23-BEC"];
          case "nmos": case "pmos": return ["SOT-23-GSD"];
          case "njf": case "pjf": return ["SOT-23-DSG"];
          default: return n > 3 && n <= 16 ? [`SOIC-${n <= 8 ? 8 : n <= 14 ? 14 : 16}`] : [];
        }
      }
      // JFETs: SOT-23 D-S-G as the MMBFJ201, MMBF5457 (MMBFJ175 for the P-channel ones); one half of an SOIC-8 dual none
      case "njf": case "pjf": return /SOIC/.test((L.JFETS[p.model] || {}).pkg || "") ? [] : ["SOT-23-DSG"];
      // regulators: SOT-223 / DPAK with the output (LM317) or ground (78xx) or input (79xx) on the tab,
      // the 100 mA ones SOT-89; the TL431 SOT-23 (K-REF-A, TI's DBZ) or SOT-89 (REF-A-K, the tab the anode)
      case "reg": {
        const m = L.REGS[p.model] || {}, order = (PINOUT[p.model] || ["AOI"])[0];
        if (m.pkg === "SOIC-8") return ["SOIC-8"];
        // the LP5907 on its SOT-23-5 (EN on IN's pads); an AMS1117 on its own SOT-223; a VQFN one (TPS7A4700) on a module, wired
        if (m.pkg === "SOT-23-5") return ["SOT-23-5"];
        if (/QFN/.test(m.pkg || "")) return [];
        if (m.pkg === "SOT-223" && !m.adj) return [`SOT-223-${order}`, `DPAK-${order}`, `D2PAK-${order}`];
        return m.pkg === "TO-92" ? [`SOT-89-${order}`] : m.adj && m.pol > 0 ? [`SOT-223-${order}`, `DPAK-${order}`, `D2PAK-${order}`] : [`DPAK-${order}`, `D2PAK-${order}`];
      }
      case "tl431": return (L.SHUNTS[p.model] || {}).fixed ? ["SOT-23-KAR"] : ["SOT-23-KRA", "SOT-89-RAK"];
      case "npn": case "pnp": case "nmos": case "pmos": {
        const bjt = t === "npn" || t === "pnp", m = (bjt ? L.BJTS : L.MOSFETS)[p.model] || {}, pkg = m.pkg || "TO-92";
        // the makers' SMD pinouts: SOT-23 B-E-C / G-S-D; the tabbed cases B-C-E / G-D-S (the tab the collector or drain)
        const s23 = `SOT-23-${bjt ? "BEC" : "GSD"}`, tab = bjt ? "BCE" : "GDS";
        if (pkg === "SOT-23") return [s23];
        if (pkg === "SOT-89") return [`SOT-89-${tab}`];
        if (/TO-92|TO-18/.test(pkg) || !m.pkg) return /^(LND150|DN2540)$/.test(p.model) ? [`SOT-89-${tab}`, s23] : [s23, `SOT-89-${tab}`];
        if (/TO-126/.test(pkg)) return [`SOT-223-${tab}`, `DPAK-${tab}`];
        if (/TO-220/.test(pkg)) return [`D2PAK-${tab}`, `DPAK-${tab}`];
        return [];
      }
      default: return [];
    }
  }
  // footprints that fit a part, the default first (the through-hole ones, then the SMD ones)
  function fpOptions(g) { return thtOptions(g).concat(smdOptions(g)); }
  /** true for a surface-mount footprint's name */
  const isSmd = name => { const f = typeof name === "string" ? footprint(name) : name; return !!(f && f.smd); };
  function thtOptions(g) {
    const L = root.CadLib, p = g.members[0].params, t = g.type, wires = g.members.reduce((s, m) => s + m.pins.length, 0);
    const axials = Object.keys(AXIAL).map(k => "AXIAL-" + k), first = (d, all) => [d, ...all.filter(a => a !== d)];
    const diodes = ["DIODE-7.62", "DIODE-10.16", "DIODE-12.7", "DIODE-15.24", "DIODE-20.32"], t2 = "TERM-5.08-2";
    const eiFor = (kind, size) => first(kind === "CHOKE" ? `CHOKE-EI${size}` : `XFMR-EI${size}-${kind}`, EI.map(s => (kind === "CHOKE" ? `CHOKE-EI${s}` : `XFMR-EI${s}-${kind}`)));
    switch (t) {
      case "resistor": {
        // a power resistor's body: a cement one on the axial pattern it fits, an aluminium-housed one wired
        const rb = L.RES_BODIES && L.RES_BODIES[p.body];
        if (rb) { if (rb.kind === "housed") return ["WIRE-2"]; const k = Object.keys(AXIAL).map(Number).sort((x, y) => x - y).find(x => x >= rb.l + 5); return k ? [`AXIAL-${k}`, "WIRE-2"] : ["WIRE-2"]; }
        // a rating between the table's steps takes the next larger body; above 20 W no axial pattern fits: wired
        const w = +p.w || 0, step = w ? Object.keys(AXIAL_FOR_WATTS).filter(Boolean).map(Number).sort((x, y) => x - y).find(x => x >= w - 1e-9) : 0.25;
        if (step === undefined) return ["WIRE-2"];
        const d = "AXIAL-" + AXIAL_FOR_WATTS[String(step)]; return [...first(d, axials), "WIRE-2"];
      }
      // a dual-gang or switched pot sits on the front panel, wired
      case "pot": return g.members.length > 1 || g.members.some(m => m.params && m.params.sw === "spst") ? [`WIRE-${wires}`, `TERM-5.08-${wires}`] : p.body === "3296W" ? ["TRIM-3296W", "POT-9MM", "TERM-5.08-3", "WIRE-3"] : ["POT-16MM", "POT-24MM", "POT-9MM", "TRIM-3296W", "TERM-5.08-3", "WIRE-3"];
      // a stepped attenuator sits on the front panel: wire pads
      case "attn": return ["WIRE-3"];
      case "capacitor": {
        // a catalogue part: an X2 box on its lead spacing, a Y2 disc, an oil capacitor on the axial pattern it fits
        const fm = L.FILMCAPS && L.FILMCAPS[p.model];
        if (fm && fm.kind === "x2" && BOX[fm.pitch]) return [`BOX-${fm.pitch}`, "WIRE-2"];
        if (fm && fm.kind === "y2") return ["DISC-7.62", "WIRE-2"];
        if (fm && fm.kind === "oil") { const k = Object.keys(AXIAL).map(Number).sort((a, b) => a - b).find(x => x >= fm.l + 6); return k ? [`AXIAL-${k}`, "WIRE-2"] : ["WIRE-2"]; }
        const boxes = Object.keys(BOX).map(k => "BOX-" + k), discs = ["DISC-5.08", "DISC-2.54", "DISC-7.62"];
        return p.c <= 1e-9 ? [...discs, ...boxes, ...axials, "WIRE-2"] : [...first("BOX-" + boxFor(p.c), boxes), ...discs, ...axials, "WIRE-2"];
      }
      case "electrolytic": {
        // a catalogue part: a snap-in on its own pattern, a clamp-mounted can on the chassis (wired)
        const em = L.ECAPS && L.ECAPS[p.model];
        if (em) return em.mount === "snapin" ? [`SNAPIN-D${em.d}`, "WIRE-2"] : ["WIRE-2", `SNAPIN-D${em.d}`];
        const [D, P] = radialFor(p.c), d = `RADIAL-D${D}-P${P}`;
        return [...first(d, RADIAL.map(([a, b]) => `RADIAL-D${a}-P${b}`)), ...SNAPIN.map(x => `SNAPIN-D${x}`), ...Object.keys(ECAP_AXIAL).map(k => `ECAP-AXIAL-${k}`), "WIRE-2"];
      }
      case "diode": {
        const d = L.DIODES[p.model] || {};
        if (d.pkg === "TO-220-2") return ["TO-220-KA", "WIRE-2"];
        if (d.pkg === "DO-201AD") return ["DO-201AD", "WIRE-2"];
        if (d.pkg === "R-6") return ["R-6", "DO-201AD", "WIRE-2"];
        // on the chassis or a heatsink (a stud, a Soviet flat metal case): wire pads
        if (d.pkg === "stud") return ["WIRE-2"];
        // surface mount only: no through-hole pattern (the SMD ones are its options)
        if (d.pkg === "SOT-23" || d.pkg === "SOD-323" || d.pkg === "MINIMELF" || d.pkg === "SMA" || d.pkg === "SMC") return [];
        return [...first(d.pkg === "DO-35" ? "DIODE-7.62" : d.pkg === "DO-15" ? "DIODE-12.7" : "DIODE-10.16", diodes), "WIRE-2"];
      }
      // a bridge in its own package, or a chassis-mounted one (KBPC) wired by its Faston tabs
      case "bridge": { const b = L.BRIDGES[p.model] || {}, k = { "DIP-4": "DIP4", "SIL-4": "SIL4", GBU: "GBU", KBU: "KBU", WOB: "WOB" }[b.pkg]; return k ? [`BRIDGE-${k}`, "WIRE-4"] : ["WIRE-4"]; }
      // connectors: the maker's pattern, or wire pads where the part sits on the chassis
      case "jack": {
        const k = p.kind || "TS-SW";
        const jk = L.JACKS && L.JACKS[k];
        if (jk && jk.at) return [`WIRE-${jk.pins.length}`];
        return k === "TS-SW" ? ["JACK-NMJ4HCD2", "JACK-NJ5FD-V", "JACK-6.35", "WIRE-3"] : k === "TS" ? ["JACK-NMJ4HCD2", "JACK-NJ2FD-V", "JACK-6.35", "WIRE-2"] : k === "TRS" ? ["JACK-NMJ6HCD2", "JACK-NJ3FD-V", "WIRE-3"] : k === "TRS-3.5" ? ["JACK-3.5", "WIRE-3"] : ["JACK-RCA", "WIRE-2"];
      }
      case "iec": return ["WIRE-3", "TERM-7.5-3"];
      case "terminal": return [`TERM-${p.pitch === "7.5" ? "7.5" : "5.08"}-${wires}`, `TERM-${p.pitch === "7.5" ? "5.08" : "7.5"}-${wires}`, `WIRE-${wires}`];
      case "header": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "faston": return [`FASTON-${p.size === "4.8" ? "4.8" : "6.3"}`, `FASTON-${p.size === "4.8" ? "6.3" : "4.8"}`, "WIRE-1"];
      // XT power connectors: the board-mount ones on their own pattern, the cable ones wired
      // Molex headers: the family's pattern for its pin count and mount, or wire pads
      case "molex": { const n = L.molexPins ? L.molexPins(p) : wires; return [`MOLEX-${(L.MOLEX[p.family] || L.MOLEX.kk254).fp}-${(L.molexRA ? L.molexRA(p) : p.mount === "ra") ? "RA" : "V"}-${n}`, `WIRE-${n}`]; }
      case "xt": { const k = L.XTS && L.XTS[p.model] ? p.model : "XT60PW-M"; return XT_FP[k] ? [`AMASS-${k}`, "WIRE-2"] : ["WIRE-2"]; }
      // a fuse in board clips (or a panel holder on the chassis, wired)
      case "fuse": {
        // a thermal fuse rides on its transformer, a panel holder on the chassis: wired to the board
        if (p.speed === "TF" || (p.holder === "panel" && p.size !== "TR5")) return ["WIRE-2"];
        const k = { "6.3x32": "FUSE-6.3X32", TR5: "FUSE-TR5" }[p.size] || "FUSE-5X20"; return first(k, ["FUSE-5X20", "FUSE-6.3X32", "FUSE-TR5"]).concat("WIRE-2");
      }
      case "ntc": { const m = L.NTCS[p.model] || L.NTCS["SL22 10005"]; return [`NTC-D${m.d}-P${m.p}`, "WIRE-2"]; }
      case "mov": { const m = L.MOVS[p.model] || L.MOVS.S10K275; return [`MOV-D${m.d}-P${m.p}`, "WIRE-2"]; }
      // a can capacitor stands on the chassis (twist lugs): one wire pad per lug
      case "capcan": return [`WIRE-${wires}`];
      case "cmchoke": { const m = L.CMCHOKES[p.model] || L.CMCHOKES["RN122-2-02-6M8"]; return [`CMC-${m.h}`, "WIRE-4"]; }
      case "zener": { const z = L.ZENERS[p.model] || {}; if (z.pkg === "SMB") return []; if (z.pkg === "R-6") return ["R-6", "DO-201AD", "WIRE-2"]; return first(z.p >= 5 ? "DIODE-15.24" : z.p < 1 ? "DIODE-7.62" : "DIODE-10.16", diodes); }
      case "led": return ["LED-5MM", "LED-3MM", "WIRE-2"];
      // transformers and filter chokes sit on the chassis (their weight, their field, their heat): wire pads
      // first, a board-mount EI footprint as an option
      case "inductor": { const l = +p.l || 0; if (L.CHOKE_TX && L.CHOKE_TX[p.model]) return ["WIRE-2", t2]; return l < 0.05 ? [...first("AXIAL-15.24", axials), ...eiFor("CHOKE", 42), t2, "WIRE-2"] : ["WIRE-2", ...eiFor("CHOKE", l <= 1 ? 42 : l <= 5 ? 54 : 66), ...axials, t2]; }
      case "opt_se": case "opt_cat": return ["WIRE-4", ...eiFor("SE", 66), "TERM-5.08-4"];
      // interstage and input transformers: small cores, board mount first
      case "itx": return p.ct === "yes" ? [...eiFor("IS", 38), "WIRE-5", "TERM-5.08-5"] : [...eiFor("SE", 38), "WIRE-4", "TERM-5.08-4"];
      // a glow tube in its socket: the miniature types B7G, the octal ones octal
      case "gasreg": { const b = (L.GASREGS[p.model] || {}).socket || "B7G", d = `SOCKET-${b}`; return [d, ...gcFor(b).map(id => `${d}.${id}`), ...["SOCKET-B7G", "SOCKET-OCTAL"].filter(a => a !== d), "WIRE-2"]; }
      case "opt_pp": return ["WIRE-7", ...eiFor("PP", 76), "TERM-5.08-7"];
      case "ptx": return ["WIRE-3", ...eiFor("PT", 76), "TERM-5.08-3"];
      // a Hammond power transformer on the chassis, its leads to pads; a board-mount EI only for P1 P2 HT1 CT HT2
      case "ptx_cat": return [`WIRE-${wires}`, ...(wires === 5 && L.powerTx(p.model).ct ? eiFor("PTP", 76) : []), `TERM-5.08-${wires}`];
      // a Hammond heater transformer sits on the chassis: its leads to pads (P1 P2 S1 [CT] S2)
      case "htx": return L.heaterTx(p.model, p.tap, p.wiring).ct ? ["WIRE-5", "TERM-5.08-5"] : ["WIRE-4", "TERM-5.08-4"];
      // a Soviet unified transformer on the chassis: its solder tags to pads (P1 P2 and every secondary terminal)
      case "sovtx": return [`WIRE-${wires}`, `TERM-5.08-${wires}`];
      case "switch": return g.members.length === 1 ? ["TOGGLE-SPDT", "TERM-5.08-3", "WIRE-3"] : g.members.length === 2 ? ["TOGGLE-DPDT", `TERM-5.08-${wires}`, `WIRE-${wires}`] : [`TERM-5.08-${wires}`, `WIRE-${wires}`];
      // a push button on the board; a toggle or a rotary selector on the panel, wired
      case "spst": return (p.kind === "no" || p.kind === "nc") && g.members.length === 1 ? ["SW-PUSH-6MM", "WIRE-2", t2] : [`WIRE-${wires}`, `TERM-5.08-${wires}`];
      case "rotary": return [`WIRE-${wires}`, `TERM-5.08-${wires}`];
      // on the enclosure, wired: the footswitch's nine lugs, the mains switch's four
      case "footsw": case "mainssw": return [`WIRE-${wires}`, `TERM-5.08-${wires}`];
      // an Amperite delay relay plugs into an octal socket (heater 2, 3; contact 5, 7)
      case "delayrelay": return ["SOCKET-OCTAL", `WIRE-${wires}`];
      // a reverb tank in the cabinet, its RCA leads to the board
      case "reverb": return ["WIRE-4", "TERM-5.08-4"];
      case "relay": return [`RELAY-${L.RELAYS[p.model] ? p.model : "G5LE-1"}`, `WIRE-${wires}`];
      case "vactrol": return ["VTL5C", "WIRE-4"];
      // a neon on the board or on the panel; a magic eye in its socket (often on the front panel: wired)
      case "neon": return /^NE-51/.test(p.model || "") ? ["WIRE-2"] : ["NEON-T2", "WIRE-2"];   // NE-51: bayonet, in a panel holder
      case "eye": { const d = `SOCKET-${(L.EYES[p.model] || {}).base || "UX6"}`; return [d, `WIRE-${wires}`]; }
      // a mercury-vapour rectifier in its UX4 socket (the 866A's anode on its top cap); a lamp, a battery
      // and a panel meter on the chassis or the front panel, wired; a nixie's flying leads, wired
      case "hgrect": { const m = L.HGRECTS[p.model] || L.HGRECTS["83"]; return [m.cap ? "SOCKET-UX4-CAP" : "SOCKET-UX4", m.full ? "WIRE-3" : "WIRE-2"]; }
      case "lamp": return ["WIRE-2", t2];
      case "battery": return ["WIRE-2", t2];
      case "meter": return ["WIRE-2", t2];
      case "nixie": case "vfd": return [`WIRE-${wires}`];
      case "speaker": return [t2, "JACK-6.35", "WIRE-2"];
      case "siggen": return ["JACK-RCA", "JACK-6.35", "JACK-3.5", t2, "WIRE-2"];
      // an RF port is where a coax meets the board: its wires (an RF connector part goes there for real)
      case "rfport": return ["SMA-V", "WIRE-2", t2];
      // a logic source stands for the board or microcontroller pin that drives it: two terminals
      case "logicsrc": return [t2, "WIRE-2"];
      // an encoder on the board (or on the panel, wired); a servo's lead on its header; a buzzer; a sensor bead (or on its wires)
      case "encoder": return ["ENC-EC11", "WIRE-5"];
      case "servo": return ["SERVO-HDR", "WIRE-3"];
      case "irrecv": return ["IR-RX", "WIRE-3"];
      // distance and presence modules on their pin headers (2.54 mm), or wired; Sharp's sensors on their JST lead
      case "sonar": return ["HEADER-1x4", "WIRE-4"];
      case "irdist": return ["HEADER-1x3", "WIRE-3"];
      case "linesens": case "presence": case "envmod": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      // force, magnetic and touch sensors: a load cell's and an FSR's leads on a header; Hall sensors in TO-92 (VCC, GND, OUT);
      // a reed switch's glass body as an axial part; an end stop and a touch module on their pins
      case "loadcell": case "fsr": case "endstop": case "touch": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "charger": return L.chargerModel({ params: p }).kind === "mcp" ? ["SOT-23-5"] : [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "dcdc": return (L.dcdcModel({ params: p }).kind === "iso" ? ["DCDC-SIP4", "WIRE-4"] : ["HEADER-1x4", "WIRE-4"]);
      // an AC-DC module on its own four pins (Mean Well's case 222A, Hi-Link's 34 mm box)
      case "acdc": return [L.acdcModel({ params: p }).fp, "WIRE-4"];
      // an ESC sits off the board on its wires: the signal lead on a 2.54 mm header, the battery and the motor soldered
      case "micmod": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "ampmod": return ["HEADER-1x9", "WIRE-9"];
      case "esc": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "bms": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "hall": return ["TO-92-VGO", "WIRE-3"];
      case "reed": return ["AXIAL-20.32", "AXIAL-15.24", "AXIAL-25.4", "WIRE-2"];
      case "acs712": return ["ACS712-MOD", "WIRE-5"];
      // a stepper motor's lead and the ULN2003 board's wires on a pin header (the 28BYJ-48's plug is 2.54 mm); a driver module in its two socket strips
      case "stepper": case "uln2003": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "stepdrv": return /^TMC/.test(p.model || "") ? ["STEPDRV-19", "WIRE-19"] : ["STEPDRV-16", "WIRE-16"];
      // a DC motor on a screw terminal; the L298N module and a motorised pot sit off the board, on wires
      case "dcmotor": case "pump": return [t2, "WIRE-2"];
      case "linact": return wires > 2 ? [`HEADER-1x${wires}`, `WIRE-${wires}`] : [t2, "WIRE-2"];
      // a fan's lead on its 2.54 mm plug (the 3- and 4-pin fan header), or on wires
      case "acmotor": return [`TERM-7.5-${wires}`, `WIRE-${wires}`];
      case "solenoid": return [t2, "WIRE-2"];
      case "bldc": return [wires > 3 ? `HEADER-1x${wires}` : "TERM-5.08-3", `WIRE-${wires}`];
      case "optenc": return ["HEADER-1x5", "WIRE-5"];
      case "encmotor": return ["HEADER-1x6", "WIRE-6"];
      case "fan": return [`HEADER-1x${wires}`, `WIRE-${wires}`];
      case "l298n": case "motorpot": return [`WIRE-${wires}`];
      case "chip": { const m = L.busChip({ params: p }); return m.smdOnly ? [] : [m.fp, `WIRE-${Object.keys(m.num).length}`]; }
      case "buzzer": return p.kind === "piezo" ? ["WIRE-2", t2] : ["BUZZER-12MM", "WIRE-2"];
      case "crystal": return [(L.CRYSTALS[p.f] || L.CRYSTALS["16M"]).fp, "WIRE-2"];
      case "rfind": {
        if (p.kind === "toroid") return [/50/.test(p.core || "") ? "TOROID-T50" : "TOROID-T37", "TOROID-T50", "WIRE-2"].filter((v, i, a) => a.indexOf(v) === i);
        if (p.kind === "air") { const len = +p.len || 10, k = Object.keys(AXIAL).map(Number).sort((a, b) => a - b).find(x => x >= len + 4); return k ? [...first(`AXIAL-${k}`, axials), "WIRE-2"] : ["WIRE-2"]; }
        return [...first("AXIAL-10.16", axials), "WIRE-2"];
      }
      case "trimcap": return ["TRIMCAP-5MM", "WIRE-2"];
      case "rfxfmr": return [(L.RF_XFMRS[p.model] || L.RF_XFMRS["T1-1"]).ct ? "RFX-5" : "RFX-4", `WIRE-${(L.RF_XFMRS[p.model] || L.RF_XFMRS["T1-1"]).ct ? 5 : 4}`];
      case "cerfilter": return ["CERFIL-SIP3", "WIRE-3"];
      case "dgmos": return (L.DGMOS[p.model] || {}).pkg === "SOT-143" ? [] : ["DGMOS-X4", "WIRE-4"];
      // RF ICs: the NE602A and AD8307 in DIP-8 (NE602AN, AD8307ANZ) or SO-8; the SA612A, ADE-1 and MMICs SMD only
      case "sa612": return (L.RF_MIXERS[p.model] || {}).pkg === "DIP-8" ? ["DIP-8", `WIRE-${wires}`] : [];
      case "logdet": return ["DIP-8", `WIRE-${wires}`];
      // the TA7642 AM receiver in its TO-92 (1 GND, 2 IN, 3 OUT)
      case "ta7642": return ["TO-92-GIO", "WIRE-3"];
      case "dbmixer": case "mmic": return [];
      case "rfconn": { const f = (L.RF_CONNS[p.type] || L.RF_CONNS["sma-edge"]).fp; return [f, ...["SMA-EDGE", "SMA-V", "BNC-RA", "F-RA", "UFL"].filter(x => x !== f), "WIRE-2"]; }
      // an antenna's wire is soldered to the board, or its lead goes on a terminal (one on a coax goes through an RF connector part)
      case "antenna": return p.kind === "tuned" && L.ANT_MODELS[p.model] ? [] : wires > 1 ? ["WIRE-2", t2] : ["WIRE-1"];
      case "thermistor": return ["NTC-BEAD", "WIRE-2", t2];
      case "vdc": return [t2, "TERM-7.5-2", "WIRE-2"];
      // the ideal current source stands for a small current-source board: wired in by two terminals
      case "isrc": return [t2, "WIRE-2"];
      case "timer555": return ["DIP-8", "WIRE-8"];
      // a display module on its header (sim-lcd.js), or wired to one on the front panel
      case "lcd": return [`LCD-${p.model || "1602"}${(p.iface === "i2c" && /^\d/.test(p.model || "1602")) ? "-I2C" : ""}`, `WIRE-${wires}`];
      // a microcontroller board on its header sockets
      case "mcu": return [MCU_FP[p.board] || "ARDUINO-UNO"];
      // power amplifier ICs: an LM386 in its DIP-8, the others standing at the board's edge on a heatsink
      case "chipamp": return p.model === "LM386" ? ["DIP-8", `WIRE-${wires}`] : p.model === "TPA6120A2" ? [`WIRE-${wires}`] : [p.model === "LM3886" || p.model === "TDA7265" ? "TO-220-11S" : p.model === "TDA7293" || p.model === "TDA7294" ? "TO-220-15S" : "TO-220-5S", `WIRE-${wires}`];
      case "classd": return [];
      // motor driver ICs: the through-hole ones in their DIP-16 or Multiwatt (on a heatsink at the board's edge); the SMD-only ones none
      case "mdrv": { const m = (L.MOTOR_DRIVERS || {})[p.model] || (L.MOTOR_DRIVERS || {}).DRV8833 || {}; return m.pkg ? [m.pkg] : []; }
      // the DRV10983 comes in HTSSOP-24 only: no through-hole footprint
      case "bldcdrv": return [];
      case "gdrv": { const m = (L.GATE_DRIVERS || {})[p.model] || (L.GATE_DRIVERS || {}).UCC27524 || {}; return m.pkg ? [m.pkg] : []; }
      // Darlington arrays in their DIP-16 or DIP-18
      case "darl": { const m = (L.DARLINGTONS || {})[p.model] || (L.DARLINGTONS || {}).ULN2003A || {}; return m.pkg ? [m.pkg] : []; }
      // the TPS2595 comes in WSON-8 only; the uPC1237 in SIP-8
      case "protic": { const m = (L.PROT_ICS || {})[p.model] || {}; return m.pkg ? [m.pkg] : []; }
      case "buckic": { const m = (L.BUCK_ICS || {})[p.model] || {}; return m.pkg ? [m.pkg] : []; }
      case "daudio": { const m = (L.DAUDIO || {})[p.model] || {}; return m.pkg ? [m.pkg] : []; }
      case "mains": return ["TERM-7.5-2", t2, "WIRE-2"];
      case "heater": return [t2, "WIRE-2", "TERM-7.5-2"];
      case "star": return ["STAR-M3", "STAR-M4", "WIRE-1"];
      // JFETs come in TO-92 (the other small cases as options)
      // the USSR JFETs in metal cans: the TO-18 pattern first
      case "njf": case "pjf": { const order = (PINOUT[p.model] || ["DSG"])[0], m = L.JFETS[p.model] || {}, can = m.pkg === "TO-18";
        // an SMD-only one (2SK209, BF862) none; one half of a dual in an SOIC-8 (LSK389) wired to where the chip sits
        if (m.pkg === "SOT-23") return [];
        if (/SOIC/.test(m.pkg || "")) return ["WIRE-3"];
        return [`TO-${can ? 18 : 92}-${order}`, `TO-${can ? 92 : 18}-${order}`, "WIRE-3"]; }
      // a regulator in its case (a TO-220 one on the board's edge, its heatsink bolted on), or wired
      // (the other case is another part, with its own pinout: an LM317L, a 78L05)
      case "reg": {
        const m = L.REGS[p.model] || {}, o = (PINOUT[p.model] || ["AOI"])[0];
        // an SOT-223 part on its own pattern; an MSOP/DFN one (LT3045) on a module, wired; an SOIC-8 reference (REF50xx) SMD only
        if (m.pkg === "SOIC-8" || m.pkg === "SOT-23-5") return [];
        if (/QFN/.test(m.pkg || "")) return ["WIRE-3"];
        if (m.pkg === "SOT-223") return [`SOT-223-${o}`, `TO-220-${o}`, "WIRE-3"];
        if (/MSOP|DFN/.test(m.pkg || "")) return ["WIRE-3", `SOT-223-${o}`];
        return [`${m.pkg === "TO-92" ? "TO-92" : "TO-220"}-${o}`, "WIRE-3"];
      }
      // an LM334 in its TO-92, a current-regulator diode like a small diode, a PC817 in its DIP-4
      case "ccsic": return ["TO-92-PRM", "WIRE-3"];
      case "chargepump": return ["DIP-8", "WIRE-5"];
      case "ota": return ["DIP-16", `WIRE-${wires}`];
      case "diffrx": case "balout": return ["DIP-8", `WIRE-${wires}`];
      case "micpre": return p.model === "INA163" ? [`WIRE-${wires}`] : ["DIP-8", `WIRE-${wires}`];
      case "vca": return ["SIP-8", `WIRE-${wires}`];
      case "bargraph": return ["DIP-18", `WIRE-${wires}`];
      case "crd": return [...first("DIODE-7.62", diodes), "WIRE-2"];
      case "optocoupler": return ["DIP-4", "WIRE-4"];
      // thyristors: an SCR on its own pin order, a triac as MT1-MT2-G (TO-220) or MT1-G-MT2 (ST's TO-92), the DB3 a
      // glass diode's body; optotriacs in their DIP-6; Omron's G3MB on its SIP pattern, a panel SSR wired
      case "scr": { const m = (L.THYRISTORS || {})[p.model] || {}; return [`${m.pkg === "TO-92" ? "TO-92" : "TO-220"}-${m.order || "KAG"}`, "WIRE-3"]; }
      case "triac": { const m = (L.THYRISTORS || {})[p.model] || {}; return [m.pkg === "TO-92" ? "TO-92-TRIAC" : "TO-220-TRIAC", "WIRE-3"]; }
      case "diac": return ["DIODE-7.62", "DIODE-10.16", "WIRE-2"];
      case "optotriac": return ["DIP-6", "WIRE-4"];
      case "pptc": { const m = (L.PPTCS || {})[p.model] || {}; return [`PPTC-P${m.p}-W${m.w}-T${m.e}`, "WIRE-2"]; }
      case "gdt": return ["GDT-8x6", "WIRE-2"];
      case "esd": { const m = (L.ESDS || {})[p.model] || {}; return [m.pkg || "SOD-323"]; }
      case "ssr": { const m = (L.SSRS || {})[p.model] || {}; return m.pcb ? ["SSR-G3MB", "WIRE-4"] : ["WIRE-4"]; }
      case "tl431": return (L.SHUNTS[p.model] || {}).fixed ? ["TO-92-RKA", "WIRE-2"] : ["TO-92-RAK", "WIRE-3"];
      case "npn": case "pnp": case "nmos": case "pmos": {
        const m = (t === "npn" || t === "pnp" ? L.BJTS : L.MOSFETS)[p.model] || {}, order = (PINOUT[p.model] || [t[1] === "m" ? "GDS" : "EBC"])[0];
        const all = ["TO-92", "TO-18", "TO-126", "TO-220", "TO-247", "TO-3P", "TO-264"].map(k => `${k}-${order}`);
        // a TO-3 can sits on the chassis heatsink, wired to the board; one transistor of an array
        // (THAT340, DMMT5401) is wired to where the IC sits
        if (m.pkg === "TO-3" || m.pkg === "SOT-9" || / array$/.test(m.pkg || "")) return ["WIRE-3", ...all];
        // SMD-only parts (AO3400, BSS138): no through-hole footprint, SOT-23 among the SMD ones
        if (m.pkg === "SOT-23" || m.pkg === "SOT-89") return [];
        // germanium cans: their own pattern first, the other cans next
        if (CANS[m.pkg]) return [`${m.pkg}-${order}`, ...["TO-1", "TO-5", "MP"].filter(k => k !== m.pkg).map(k => `${k}-${order}`), ...all, "WIRE-3"];
        const pkg = /TO-220/.test(m.pkg) ? "TO-220" : /TO-126/.test(m.pkg) ? "TO-126" : /TO-18/.test(m.pkg) ? "TO-18" : /TO-264/.test(m.pkg) ? "TO-264" : /TO-3P/.test(m.pkg) ? "TO-3P" : /TO-247/.test(m.pkg) ? "TO-247" : "TO-92";
        return [`${pkg}-${order}`, ...all.filter(a => a !== `${pkg}-${order}`), "WIRE-3"];
      }
      // an op-amp's package; its amplifiers (U1.1 … U1.4) share it
      case "opamp": { const m = L.OPAMPS[p.model] || {}; return [m.units === 4 ? "DIP-14" : "DIP-8", `WIRE-${wires}`]; }
      // a logic IC's package; its gates (U1.1 … U1.4) share it
      case "logic": { const m = L.LOGIC_ICS[p.model] || {}; return [m.pkg === 20 ? "DIP-20" : m.pkg === 16 ? "DIP-16" : "DIP-14", `WIRE-${wires}`]; }
      // a SPICE part: the case of the symbol it took (an op-amp a DIP-8, a transistor the usual
      // cases); a box a DIP its pins fit, pad 1 the model's first pin (three pins or fewer: wired)
      case "spice": {
        const cases = ["TO-92", "TO-18", "TO-126", "TO-220", "TO-247", "TO-3P", "TO-264"];
        switch (p.sym) {
          case "opamp": case "comp": case "comp6": return ["DIP-8", `WIRE-${wires}`];
          case "reg": return [...["TO-220", "TO-92"].flatMap(k => REG_ORDERS.map(o => `${k}-${o}`)), "WIRE-3"];
          case "shunt": return ["TO-92-RAK", "TO-92-KAR", "WIRE-3"];
          case "opto": return ["DIP-4", "WIRE-4"];
          case "optob": return ["DIP-6", "WIRE-5"];
          case "diode": case "zener": return [...diodes.slice(1), diodes[0], "DO-201AD", "TO-220-KA", "WIRE-2"];
          case "npn": case "pnp": return [...cases.map(k => `${k}-EBC`), ...cases.map(k => `${k}-ECB`), "WIRE-3"];
          case "nmos": case "pmos": return [...cases.slice(3).map(k => `${k}-GDS`), ...cases.slice(0, 3).map(k => `${k}-GDS`), "WIRE-3"];
          case "njf": case "pjf": return ["TO-92-DSG", "TO-92-DGS", "TO-92-SGD", "TO-18-DSG", "WIRE-3"];
          default: return wires <= 3 ? [`WIRE-${wires}`] : wires <= 16 ? [`DIP-${wires <= 8 ? 8 : wires <= 14 ? 14 : 16}`, `WIRE-${wires}`] : [`WIRE-${wires}`];
        }
      }
      // a library part: its own footprint, else a DIP its pins fit or a row of pads
      case "part": {
        const own = p.fp && p.fp.name && CUSTOM.has("LIB:" + p.fp.name) ? ["LIB:" + p.fp.name] : [];
        // a part with packages: the chosen one first, then the others it comes in
        (p.pkgs || []).forEach(k => { const n = k && k.fp && k.fp.name && "LIB:" + k.fp.name; if (n && CUSTOM.has(n) && !own.includes(n)) own.push(n); });
        return [...own, ...(wires > 3 && wires <= 16 && !own.length ? [`DIP-${wires <= 8 ? 8 : wires <= 14 ? 14 : 16}`] : []), `WIRE-${wires}`];
      }
      case "tube": {
        const t = L.tubeByName(p.tube), d = socketFor(t), cap = t && /top cap/i.test(t.socket) ? "-CAP" : "";
        // only the bases with a pin for every pin its sections use (a 12AX7's pin 9 is on no UX4 or B7G socket)
        const top = Math.max(0, ...g.members.flatMap(m => { const d2 = L.LIB[m.type]; return d2 && d2.pinNumbers ? Object.values(d2.pinNumbers(m) || {}) : []; }).flatMap(v => String(v).split(",")).map(Number).filter(Number.isFinite));
        const all = ["B9A", "B7G", "B9D", "OCTAL", "UX4"].filter(k => SOCKETS[k].n >= top).map(k => `SOCKET-${k}${cap}`);
        // the real sockets of its base from the shop's list come right after the generic one
        const real = d && /^SOCKET-/.test(d) ? gcFor(/^SOCKET-([A-Z0-9]+)/.exec(d)[1]).map(id => `${d}.${id}`) : [];
        // a valve whose base is known goes on a socket of that base (a 300B's UX4 base on no noval socket); the
        // other bases only for one the database gives no base for
        return d ? [d, ...real, `WIRE-${wires}`] : [`WIRE-${wires}`, ...all];
      }
      default: return [`WIRE-${wires}`];
    }
  }
  // wired to a chassis-mounted part (wire pads or a screw terminal) rather than soldered in
  const isOffboard = g => !!(g.fp && /^(WIRE|TERM)-/.test(g.fp.name));
  // which schematic pins land on each pad: Map padNum -> [{ comp, pin }]
  function padMap(g, f, bp) {
    const L = root.CadLib, map = new Map(), add = (num, comp, pin) => { num = String(num); if (!map.has(num)) map.set(num, []); map.get(num).push({ comp, pin }); };
    const one = g.members[0];
    // a KiCad footprint under one of the app's parts: the pads as the KiCad symbol numbered its pins
    // (bp.pins: pad → [[section, pin]])
    if (f.custom && bp && bp.pins && !(L.LIB[g.type] && L.LIB[g.type].pinNumbers)) {
      Object.entries(bp.pins).forEach(([num, list]) => (list || []).forEach(([mi, pin]) => { const m = g.members[mi]; if (m && m.pins.some(p => p.id === pin)) add(num, m.id, pin); }));
      return map;
    }
    // a library part with packages on one of its packages: the pads that package gives its pins
    if (g.type === "part" && one.params && Array.isArray(one.params.pkgs) && one.params.pkgs.length) {
      const k = one.params.pkgs.find(q => q.fp && "LIB:" + q.fp.name === f.name);
      if (k) {
        g.members.forEach(m => m.pins.forEach(p => {
          const sym = ((m.params.syms || [])[(m.params.unit || 1) - 1] || { pins: [] }).pins.find(q => q.id === p.id);
          String((k.pads || {})[p.id] || (sym && sym.num) || p.id).split(",").filter(Boolean).forEach(n => add(n.trim(), m.id, p.id));
        }));
        return map;
      }
    }
    if (/^(WIRE|TERM)-/.test(f.name) || (/^HEADER-1x/.test(f.name) && ["stepper", "uln2003", "fan", "encmotor", "optenc", "bldc", "sonar", "irdist", "linesens", "presence", "envmod", "loadcell", "fsr", "endstop", "touch", "charger", "dcdc", "bms", "linact"].includes(g.type))) { let k = 1; g.members.forEach(m => m.pins.forEach(p => add(k++, m.id, p.id))); return map; }
    if (L.LIB[g.type] && L.LIB[g.type].pinNumbers && L.LIB[g.type].pinNumbers({ params: one.params, label: one.label })) {
      // pin numbers from the part's pinout (a tube's, an op-amp's); the sections of a dual tube or
      // the amplifiers of a dual op-amp each bring their own
      g.members.forEach(m => {
        const nums = ((L.LIB[m.type] && L.LIB[m.type].pinNumbers) || L.LIB[g.type].pinNumbers)({ params: m.params, label: m.label });
        m.pins.forEach(p => String(nums[p.id] || p.pads || "").split(",").filter(Boolean).forEach(n => add(n.trim(), m.id, p.id)));
      });
      return map;
    }
    // a name may be on more than one pad (an SOT-223's collector: pin 2 and the tab)
    const byName = {};
    f.pads.forEach(p => { (byName[p.name] = byName[p.name] || []).push(p.num); });
    const SEM = { resistor: { 1: "1", 2: "2" }, capacitor: { 1: "1", 2: "2" }, electrolytic: { "+": "1", "-": "2" }, inductor: { 1: "1", 2: "2" },
      diode: { K: "1", A: "2" }, zener: { K: "1", A: "2" }, led: { K: "1", A: "2" }, pot: { 1: "1", W: "2", 2: "3" }, star: { 1: "1" } };
    // sections of one part (a DPDT switch) find their pads as "1.A", "2.A" …
    (SEM[g.type] ? [one] : g.members).forEach((m, k) => m.pins.forEach(p => {
      // a two-pin part on a package that names its pads (a diode's SOT-23: anode pad 1, cathode pad 3) by those names
      const nums = SEM[g.type] && !(g.type === "diode" && /^SOT-23/.test(f.name)) ? [SEM[g.type][p.id]] : byName[g.members.length > 1 ? `${k + 1}.${p.id}` : p.id] || [];
      nums.forEach(num => { if (num) add(num, m.id, p.id); });
    }));
    return map;
  }

  // Net names. A sheet connector's name, GND and the heater nets come with the netlist; the rest
  // are named for what they are:
  //  supply rails (a source's + terminal, or a reservoir capacitor's + with no valve on it): B+ … B+3
  //    from the highest voltage down above 60 V, else +12V, -24V;
  //  valve electrodes: V1.1-A, V2-G1, V1.2-K (anode before screen, cathode, grid);
  //  the output transformer's secondary OUT, a generator's output IN;
  //  else the parts the net joins: R8_C3 (or R8-2 for a pin alone)
  // The names of earlier versions (Net-(R8-2)) are kept in legacy, so a board's stored names move over.
  const PIN_RANK = { A: 0, A1: 0, A2: 0, G2: 1, K: 2, G: 3, G1: 3 };
  function legacyNames(netlist, parts, padsByPart) {
    const names = {};
    Object.entries(netlist.names || {}).forEach(([n, nm]) => { names[n] = nm; });
    parts.forEach(g => (padsByPart.get(g.key) || []).forEach(p => {
      if (p.net === null || names[p.net]) return;
      names[p.net] = `Net-(${g.ref}-${p.num})`;
    }));
    return names;
  }
  function netNames(netlist, parts, padsByPart) {
    const L = root.CadLib, names = {}, used = new Set(), volts = netlist.volts || {}, nets = new Set();
    Object.entries(netlist.names || {}).forEach(([n, nm]) => { names[n] = nm; used.add(nm); });
    parts.forEach(g => (padsByPart.get(g.key) || []).forEach(p => { if (p.net !== null) nets.add(p.net); }));
    const on = new Map(), refOf = {};
    parts.forEach(g => g.members.forEach(m => { refOf[m.id] = g.ref; }));
    (netlist.parts || []).forEach(p => p.pins.forEach(q => { if (q.net === undefined || q.net === null) return; if (!on.has(q.net)) on.set(q.net, []); on.get(q.net).push({ p, pin: q.id }); }));
    const cat = p => { const t = p.type === "tube" && L && L.tubeByName ? L.tubeByName(p.params && p.params.tube) : null; return t ? t.category || "" : ""; };
    const valvePins = list => list.filter(e => e.p.type === "tube" && cat(e.p) !== "rectifier" && PIN_RANK[e.pin] !== undefined);
    const take = (n, nm) => { let k = nm, i = 2; while (used.has(k)) k = `${nm}_${i++}`; used.add(k); names[n] = k; };
    const todo = [...nets].filter(n => !names[n]);
    // supply rails
    const rails = todo.filter(n => { const l = on.get(n) || []; return !valvePins(l).length && l.some(e => (e.p.type === "vdc" && e.pin === "+") || (e.p.type === "electrolytic" && e.pin === "+" && Math.abs(volts[n] || 0) >= 60)); });
    const hv = rails.filter(n => Math.abs(volts[n] || 0) >= 60).sort((a, b) => (volts[b] || 0) - (volts[a] || 0));
    hv.forEach((n, i) => take(n, hv.length > 1 ? `B+${i + 1}` : "B+"));
    rails.filter(n => !hv.includes(n) && volts[n] !== undefined && Math.abs(volts[n]) >= 0.5).forEach(n => take(n, `${volts[n] < 0 ? "-" : "+"}${+Math.abs(volts[n]).toPrecision(2)}V`));
    // valve electrodes, outputs and inputs, then the parts the net joins
    todo.filter(n => !names[n]).forEach(n => {
      const l = on.get(n) || [], v = valvePins(l).sort((a, b) => PIN_RANK[a.pin] - PIN_RANK[b.pin] || String(a.p.label).localeCompare(String(b.p.label), undefined, { numeric: true }));
      if (v.length) return take(n, `${v[0].p.label || refOf[v[0].p.id]}-${v[0].pin === "A1" || v[0].pin === "A2" ? "A" : v[0].pin}`);
      if (l.some(e => /^opt_/.test(e.p.type) && /^S\d$/.test(e.pin)) && n !== 0) return take(n, "OUT");
      if (l.some(e => e.p.type === "siggen")) return take(n, "IN");
      const refs = [...new Set(l.map(e => refOf[e.p.id]).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      if (refs.length >= 2) return take(n, `${refs[0]}_${refs[1]}`);
      const e = l[0]; take(n, e ? `${refOf[e.p.id] || "N"}-${e.pin}` : `N${n}`);
    });
    return names;
  }
  /** Move a board's stored net names (net classes, pours, stitching vias and loose tracks) from the
      names of earlier versions to today's. Returns how many were renamed. */
  function migrateNetNames(board, model) {
    const legacy = model.legacy || {}, now = new Set(Object.values(model.names)), to = n => (n && !now.has(n) && legacy[n] !== undefined ? model.names[legacy[n]] : null);
    let k = 0;
    const R = board.rules || {};
    if (R.netClass) Object.keys(R.netClass).forEach(n => { const t = to(n); if (t) { R.netClass[t] = R.netClass[n]; delete R.netClass[n]; k++; } });
    (board.zones || []).concat(board.tracks || [], board.vias || []).forEach(o => { const t = to(o.net); if (t) { o.net = t; k++; } });
    return k;
  }

  // ---------------------------------------------------------------------------
  // Synchronise the board with the schematic: new parts go to a staging row below the
  // outline, parts gone from the schematic leave the board; positions are kept by part key
  // ---------------------------------------------------------------------------
  // only: a test on a part's reference that limits the update to those parts (the board's own XH / XG)
  function sync(board, netlist, only) {
    registerFootprints(board);
    const ok = r => !only || only(r), parts = physicalParts(netlist), keys = new Set(parts.map(g => g.key)), added = [], removed = [];
    Object.keys(board.parts).forEach(k => { if (!keys.has(k) && ok(board.parts[k].ref)) { removed.push(board.parts[k].ref); delete board.parts[k]; } });
    let x = 8, y = board.outline.h + 18, rowH = 0;
    parts.forEach(g => {
      const old = board.parts[g.key];
      // a footprint that no longer fits (a resistor's rating changed): the default, SMD when it was SMD
      if (old) { old.ref = g.ref; if (!g.options.includes(old.fp) && !isCustom(old.fp)) old.fp = (isSmd(old.fp) && g.smdFp) || g.defaultFp; return; }
      if (!ok(g.ref)) return;
      const f = footprint(g.mpnFp || g.defaultFp, g.members.flatMap(m => m.pins.map(p => (g.members.length > 1 ? m.label.split(".").pop() + "." : "") + p.id)));
      const w = f.box[2] - f.box[0], h = f.box[3] - f.box[1];
      if (x + w > Math.max(board.outline.w, 160)) { x = 8; y += rowH + 6; rowH = 0; }
      board.parts[g.key] = { ref: g.ref, fp: g.mpnFp || g.defaultFp, x: snap(x - f.box[0], 1.27), y: snap(y - f.box[1], 1.27), rot: 0, side: "F" };
      if (g.mpn && root.PartNo) board.parts[g.key].mpn = root.PartNo.norm(g.members[0].params.partno);
      if (g.sock) board.parts[g.key].sock = g.sock;
      x += w + 6; rowH = Math.max(rowH, h);
      added.push(g.ref);
    });
    applyPartNumbers(board, netlist, parts.filter(g => ok(g.ref)));
    return { added, removed, parts };
  }
  const snap = (v, g) => Math.round(v / g) * g;

  // ---------------------------------------------------------------------------
  // Placement transforms: rotate (90° steps, counter-clockwise on screen) then mirror for the bottom side
  // ---------------------------------------------------------------------------
  function place(pt, part) {
    let [x, y] = pt;
    for (let r = 0; r < ((part.rot || 0) & 3); r++) [x, y] = [y, -x];
    if (part.side === "B") x = -x;
    return [part.x + x, part.y + y];
  }
  function placeSize(p, part) { return ((part.rot || 0) & 1) ? [p.h, p.w] : [p.w, p.h]; }

  // the footprint a board part uses: its name with the mounting (bp.mount "V": an axial stood up),
  // the body the part number's size with what was set by hand over it
  const mountedName = bp => (bp.mount === "V" && canStand(bp.fp) ? bp.fp + "-V" : bp.fp);
  function partFootprint(g, bp, pinNames) {
    const names = pinNames || g.members.flatMap(m => m.pins.map(p => (g.members.length > 1 ? m.label.split(".").pop() + "." : "") + p.id));
    const body = g.body || bp.body ? { ...(g.body || {}), ...(bp.body || {}) } : null;
    return footprint(mountedName(bp), names, body) || footprint(g.defaultFp, names, body);
  }
  /** Everything the editor needs about a board against a netlist: physical parts with
      their footprints, pads in board coordinates with nets, net names */
  function model(board, netlist) {
    registerFootprints(board);
    const parts = physicalParts(netlist), pads = [], holes = [], padsByPart = new Map(), netOf = {}, CU = copperOf(board);
    (netlist.parts || []).forEach(p => p.pins.forEach(q => { netOf[p.id + ":" + q.id] = q.net; }));
    parts.forEach(g => {
      const bp = board.parts[g.key]; if (!bp) return;
      const pinNames = g.members.flatMap(m => m.pins.map(p => (g.members.length > 1 ? m.label.split(".").pop() + "." : "") + p.id));
      // the body: the part number's size, what was set by hand over it
      const f = partFootprint(g, bp, pinNames);
      g.fp = f; g.place = bp;
      if (f.custom && !g.options.includes(f.name)) g.options = [f.name, ...g.options];
      const map = padMap(g, f, bp), list = [];
      f.pads.forEach(p => {
        const conns = map.get(p.num) || [], nets = [...new Set(conns.map(c => netOf[c.comp + ":" + c.pin]).filter(n => n !== undefined))];
        const [x, y] = place([p.x, p.y], bp), [w, h] = placeSize(p, bp);
        // an SMD pad is on the part's side only
        const P = { part: g.key, ref: g.ref, num: p.num, name: p.name, x, y, w, h, shape: p.shape, drill: p.drill, pitchRing: p.pitchRing, smd: !!p.smd, paste: p.paste, layers: p.smd ? [(bp.side === "B") !== !!p.back ? "B.Cu" : "F.Cu"] : CU,
          net: nets.length ? nets[0] : null, pins: conns, conflict: nets.length > 1 };
        list.push(P); pads.push(P);
      });
      (f.holes || []).forEach(h => { const [x, y] = place([h.x, h.y], bp); holes.push({ part: g.key, ref: g.ref, x, y, d: h.d }); });
      padsByPart.set(g.key, list);
    });
    const names = netNames(netlist, parts, padsByPart), old = legacyNames(netlist, parts, padsByPart), legacy = {};
    Object.entries(old).forEach(([n, nm]) => { if (names[n] !== nm) legacy[nm] = netKey(n); });
    pads.forEach(p => { p.netName = p.net === null ? "" : names[p.net] || ("N" + p.net); });
    return { parts, pads, holes, names, legacy };
  }

  // ---------------------------------------------------------------------------
  // Geometry helpers: copper items as capsules (a segment with a radius) — pads, tracks, vias
  // ---------------------------------------------------------------------------
  function segDist(ax, ay, bx, by, px, py) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  // segDist(…) <= r, without the root wherever the squares already tell (all but a hair's breadth round r)
  function segWithin(ax, ay, bx, by, px, py, r) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const ex = px - ax - t * dx, ey = py - ay - t * dy, d2 = ex * ex + ey * ey, r2 = r * r;
    if (r < 0) return false;
    if (d2 < r2 * (1 - 1e-9)) return true;
    if (d2 > r2 * (1 + 1e-9)) return false;
    return Math.hypot(ex, ey) <= r;
  }
  function segSeg(a, b) {   // distance between segments a=[x1,y1,x2,y2] and b
    const inter = (() => {
      const d = (a[2] - a[0]) * (b[3] - b[1]) - (a[3] - a[1]) * (b[2] - b[0]); if (!d) return false;
      const t = ((b[0] - a[0]) * (b[3] - b[1]) - (b[1] - a[1]) * (b[2] - b[0])) / d, u = ((b[0] - a[0]) * (a[3] - a[1]) - (b[1] - a[1]) * (a[2] - a[0])) / d;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    })();
    if (inter) return 0;
    return Math.min(segDist(a[0], a[1], a[2], a[3], b[0], b[1]), segDist(a[0], a[1], a[2], a[3], b[2], b[3]), segDist(b[0], b[1], b[2], b[3], a[0], a[1]), segDist(b[0], b[1], b[2], b[3], a[2], a[3]));
  }
  // a pad as a capsule: round = point; rect/oval = segment along the long side
  function padCapsule(p) {
    const r = Math.min(p.w, p.h) / 2, l = Math.max(p.w, p.h) / 2 - r, hz = p.w >= p.h;
    return { s: hz ? [p.x - l, p.y, p.x + l, p.y] : [p.x, p.y - l, p.x, p.y + l], r: p.shape === "rect" ? r * 1.15 : r };
  }
  // all copper items: { kind, layers, s: segment, r, net (pads only), ref }
  // a plated mounting hole: a copper ring on both layers (Ø 6 mm round an M3 hole unless set)
  const holeRing = h => (h.pad > h.d ? h.pad : +(h.d + 2.8).toFixed(3));
  // the non-plated holes: the board's mounting holes and, with the model, the parts' own (a part's
  // hole carries its part and ref: a locating peg, not a screw at chassis potential)
  const npHoles = (board, model) => (board.holes || []).filter(h => !h.plated).concat((model && model.holes) || []);
  function copperItems(board, pads) {
    const items = [];
    // a square pad also keeps its exact rectangle: the capsule misses its corners by up to 0.14 mm
    pads.forEach((p, i) => { const c = padCapsule(p); items.push({ kind: "pad", i, layers: p.layers || copperOf(board), s: c.s, r: c.r, pad: p, box: p.shape === "rect" ? [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2] : null }); });
    board.tracks.forEach((t, ti) => { for (let k = 0; k + 1 < t.pts.length; k++) items.push({ kind: "track", ti, k, layers: [t.layer], s: [t.pts[k][0], t.pts[k][1], t.pts[k + 1][0], t.pts[k + 1][1]], r: t.w / 2 }); });
    const CU = copperOf(board);
    board.vias.forEach((v, vi) => items.push({ kind: "via", vi, layers: CU, s: [v.x, v.y, v.x, v.y], r: (v.pad || board.rules.viaPad) / 2 }));
    (board.holes || []).forEach((h, hi) => { if (h.plated) items.push({ kind: "hole", hi, layers: CU, s: [h.x, h.y, h.x, h.y], r: holeRing(h) / 2 }); });
    return items;
  }
  const shareLayer = (a, b) => a.layers.some(l => b.layers.includes(l));
  // The items' boxes, four numbers each (x1, y1, x2, y2): the capsule and, for a square pad, its rectangle.
  // Two items are never nearer than their boxes (boxSep), so the checks that go through every pair
  // work out the exact distance only for neighbours: the answers are the same, a board of a few
  // hundred items is checked several times faster
  function itemBoxes(items) {
    const bb = new Float64Array(items.length * 4);
    items.forEach((it, i) => {
      const s = it.s, r = it.r; let x1 = Math.min(s[0], s[2]) - r, y1 = Math.min(s[1], s[3]) - r, x2 = Math.max(s[0], s[2]) + r, y2 = Math.max(s[1], s[3]) + r;
      if (it.box) { x1 = Math.min(x1, it.box[0]); y1 = Math.min(y1, it.box[1]); x2 = Math.max(x2, it.box[2]); y2 = Math.max(y2, it.box[3]); }
      bb[4 * i] = x1; bb[4 * i + 1] = y1; bb[4 * i + 2] = x2; bb[4 * i + 3] = y2;
    });
    return bb;
  }
  const boxSep = (bb, i, j) => Math.max(bb[4 * i] - bb[4 * j + 2], bb[4 * j] - bb[4 * i + 2], bb[4 * i + 1] - bb[4 * j + 3], bb[4 * j + 1] - bb[4 * i + 3]);
  // how far box i is from the box x1..y2 (below zero when they overlap)
  const boxOff = (bb, i, x1, y1, x2, y2) => Math.max(bb[4 * i] - x2, x1 - bb[4 * i + 2], bb[4 * i + 1] - y2, y1 - bb[4 * i + 3]);
  const BOX_EPS = 1e-7;   // (rounding of the exact distances is a million times smaller)
  // distance from segment s to rectangle b = [x1, y1, x2, y2] (0 when it touches or is inside)
  function segBox(s, b) {
    const inb = (x, y) => x >= b[0] - 1e-9 && x <= b[2] + 1e-9 && y >= b[1] - 1e-9 && y <= b[3] + 1e-9;
    if (inb(s[0], s[1]) || inb(s[2], s[3])) return 0;
    return Math.min(segSeg(s, [b[0], b[1], b[2], b[1]]), segSeg(s, [b[2], b[1], b[2], b[3]]), segSeg(s, [b[2], b[3], b[0], b[3]]), segSeg(s, [b[0], b[3], b[0], b[1]]));
  }
  /** Distance from segment s (no width) to copper item it's edge: a square pad as its rectangle,
      the rest as capsules */
  const segItem = (s, it) => (it.box ? segBox(s, it.box) : segSeg(s, it.s) - it.r);
  const gap = (a, b) => {
    if (a.box && b.box) return Math.hypot(Math.max(0, a.box[0] - b.box[2], b.box[0] - a.box[2]), Math.max(0, a.box[1] - b.box[3], b.box[1] - a.box[3]));
    if (a.box) return segBox(b.s, a.box) - b.r;
    if (b.box) return segBox(a.s, b.box) - a.r;
    return segSeg(a.s, b.s) - a.r - b.r;
  };
  /** A track entering a pad may come as close to the same footprint's other pads as that pad
      itself is: the part's own pin spacing (a noval socket's pins are 1.3 mm apart, whatever the
      voltage) is a limit no layout can beat. Returns that spacing to padIt when the segment s
      ends in another pad of padIt's footprint, else null. */
  function entryGap(s, padIt, items) {
    let best = null;
    items.forEach(q => {
      if (q.kind !== "pad" || q === padIt || q.pad.part !== padIt.pad.part) return;
      const inside = (x, y) => segDist(q.s[0], q.s[1], q.s[2], q.s[3], x, y) <= q.r + 1e-6;
      // a track joining two pads of the footprint: the pad nearest padIt is where it comes close
      // (taking the farther one refused a straight run pad to pad once its corners were merged)
      if (inside(s[0], s[1]) || inside(s[2], s[3])) { const g = gap(q, padIt); best = best === null ? g : Math.min(best, g); }
    });
    return best;
  }

  /** Two tracks ending in neighbouring pads of one footprint (a TO-92's pins are 0.2 mm apart)
      are as close as those pads where they enter them. Only the parts of the tracks outside their
      pads must keep the clearance; inside, the limit is the pads' own spacing. Returns { entry:
      the pads' gap, out: the distance between the tracks' centre lines outside their pads } when
      segments sa and sb end in different pads of one footprint, else null. */
  function outsidePad(s, p) {   // the part of segment s outside pad item p; null when all of it is inside
    const inside = (x, y) => segDist(p.s[0], p.s[1], p.s[2], p.s[3], x, y) <= p.r + 1e-6;
    let [x1, y1, x2, y2] = s; const i1 = inside(x1, y1), i2 = inside(x2, y2);
    if (i1 && i2) return null;
    if (!i1 && !i2) return s;
    if (i2) [x1, y1, x2, y2] = [x2, y2, x1, y1];
    let lo = 0, hi = 1;
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (inside(x1 + (x2 - x1) * m, y1 + (y2 - y1) * m)) lo = m; else hi = m; }
    return [x1 + (x2 - x1) * hi, y1 + (y2 - y1) * hi, x2, y2];
  }
  function anchorGap(sa, sb, items) {
    const ins = (q, x, y) => segDist(q.s[0], q.s[1], q.s[2], q.s[3], x, y) <= q.r + 1e-6;
    const ends = s => items.filter(q => q.kind === "pad" && (ins(q, s[0], s[1]) || ins(q, s[2], s[3])));
    let best = null;
    for (const pa of ends(sa)) for (const pb of ends(sb)) {
      if (pa === pb || pa.pad.part !== pb.pad.part) continue;
      const ta = outsidePad(sa, pa), tb = outsidePad(sb, pb), r = { entry: gap(pa, pb), out: ta && tb ? segSeg(ta, tb) : Infinity };
      if (!best || r.out > best.out) best = r;
    }
    return best;
  }
  /** true when two tracks closer than need are excused by anchorGap */
  function anchoredOk(a, b, g, need, items) {
    const ag = anchorGap(a.s, b.s, items);
    return !!ag && g >= ag.entry - 0.02 - 1e-6 && ag.out - a.r - b.r >= need - 1e-6;
  }

  /** Copper connectivity: which items touch (union-find), what each cluster's nets are, the
      ratsnest (shortest links still missing per net), unrouted count and shorts */
  function connectivity(board, pads, fills, star) {
    const items = copperItems(board, pads), n = items.length, par = items.map((_, i) => i), bb = itemBoxes(items);
    const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (boxSep(bb, i, j) > 1e-6 + BOX_EPS) continue;             // too far apart to touch
      const a = items[i], b = items[j];
      if (a.kind === "pad" && b.kind === "pad") continue;          // pads only join through copper
      if (shareLayer(a, b) && gap(a, b) <= 1e-6) par[find(i)] = find(j);
    }
    // a copper pour joins everything each of its pieces reaches
    (fills || []).forEach(f => f.links.forEach(list => list.forEach(i => { if (i < n) par[find(i)] = find(list[0]); })));
    const cl = new Map();   // root -> { nets:Set, pads:[] }
    items.forEach((it, i) => { const r = find(i); if (!cl.has(r)) cl.set(r, { nets: new Set(), pads: [], items: [] }); const c = cl.get(r); c.items.push(it); if (it.kind === "pad") { c.pads.push(it.pad); if (it.pad.net !== null) c.nets.add(it.pad.net); } });
    items.forEach((it, i) => { it.cluster = find(i); it.net = cl.get(it.cluster).nets.size === 1 ? [...cl.get(it.cluster).nets][0] : (cl.get(it.cluster).nets.size ? "short" : null); });
    // ratsnest: per net, join its clusters with the shortest pad-to-pad links (Prim over clusters)
    const byNet = new Map();
    pads.forEach((p, i) => { if (p.net === null) return; if (!byNet.has(p.net)) byNet.set(p.net, new Map()); const r = items[i].cluster, m = byNet.get(p.net); if (!m.has(r)) m.set(r, []); m.get(r).push(p); });
    const rats = []; let unrouted = 0;
    const prim = (gs, net, group) => {
      if (gs.length < 2) return;
      unrouted += gs.length - 1;
      const inTree = [gs[0]], rest = gs.slice(1);
      while (rest.length) {
        let best = null;
        inTree.forEach(a => rest.forEach((b, bi) => a.forEach(p => b.forEach(q => { const d = Math.hypot(p.x - q.x, p.y - q.y); if (!best || d < best.d) best = { d, p, q, bi }; }))));
        rats.push({ net, group, x1: best.p.x, y1: best.p.y, x2: best.q.x, y2: best.q.y });
        inTree.push(rest[best.bi]); rest.splice(best.bi, 1);
      }
    };
    const si = star && star.pad ? pads.indexOf(star.pad) : -1;
    byNet.forEach((groups, net) => {
      if (si < 0 || net !== star.pad.net) return prim([...groups.values()], net);
      // star grounding: each ground return joins its own pads, then runs to the star point on its own
      const sc = items[si].cluster, by = new Map();
      pads.forEach((p, i) => {
        if (p.net !== net || i === si) return;
        const g = star.groupOf.get(p) || "Signal"; if (!by.has(g)) by.set(g, new Map([[sc, [star.pad]]]));
        const m = by.get(g), r = items[i].cluster; if (!m.has(r)) m.set(r, []); m.get(r).push(p);
      });
      by.forEach((m, g) => prim([...m.values()], net, g));
    });
    const shorts = [...cl.values()].filter(c => c.nets.size > 1).map(c => [...c.nets]);
    return { items, clusters: cl, rats, unrouted, shorts };
  }

  // ---------------------------------------------------------------------------
  // Copper pours. A pour is the zone's polygon (or the whole board inside the edge clearance)
  // minus a clearance around every copper item of another net, holes and copper text; its own
  // net's pads join through thermal reliefs (a gap and four spokes), its tracks and vias solidly.
  // A raster of the result (0.2 mm cells) finds the pieces: which items each piece reaches
  // (that is the connectivity) and the islands that reach none, which are removed.
  // The result is a list of drawing operations, the same for the screen, the Gerbers and PDFs:
  // { pol: "D" (copper) | "C" (clear), t: "region", pts } | { t: "flash", shape: "C"|"R"|"O", x, y, w, h } | { t: "line", w, pts }
  // ---------------------------------------------------------------------------
  const RES = 0.2, POUR_TRIM = 0.075;   // raster cell; how much further a pour keeps off at the end (mm)
  function pip(x, y, poly) {
    let ins = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; }
    return ins;
  }
  /** The outline as a polygon (corner arcs in steps), inset by d. A board with a shape of its own: its
      edge when d is 0, else the box round it inset (what lies outside the edge is cut off the pours
      and the silkscreen by other means: OL().outside, OL().clipPolyline) */
  function outlinePoly(o, d) {
    if (shaped(o)) { if (!d) return OL().poly(o, 0.005); return [[d, d], [o.w - d, d], [o.w - d, o.h - d], [d, o.h - d]]; }
    const R = Math.max(0, Math.min(o.r || 0, o.w / 2, o.h / 2)), r = Math.max(0, R - d), pts = [];
    const c = (cx, cy, a0) => { for (let k = 0; k <= (r > 0 ? 8 : 0); k++) { const a = (a0 + k * 90 / 8) * Math.PI / 180; pts.push([+(cx + r * Math.cos(a)).toFixed(4), +(cy + r * Math.sin(a)).toFixed(4)]); } };
    const m = Math.max(R, d);
    c(o.w - m, m, -90); c(o.w - m, o.h - m, 0); c(m, o.h - m, 90); c(m, m, 180);
    return pts;
  }
  // a pour's outline cut to the board inside the edge clearance (round corners too): Sutherland-Hodgman
  // against the inset outline, which is convex
  function clipConvex(P, C) {
    const cx = C.reduce((s, p) => s + p[0], 0) / C.length, cy = C.reduce((s, p) => s + p[1], 0) / C.length;
    const cr = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const side = (a, b, p) => cr(a, b, p) * Math.sign(cr(a, b, [cx, cy])) >= -1e-9;
    let out = P;
    for (let i = 0; i < C.length && out.length; i++) {
      const a = C[i], b = C[(i + 1) % C.length], inp = out; out = [];
      for (let k = 0; k < inp.length; k++) {
        const p = inp[k], q = inp[(k + 1) % inp.length], pin = side(a, b, p), qin = side(a, b, q);
        if (pin) out.push(p);
        if (pin !== qin) {
          const dx = q[0] - p[0], dy = q[1] - p[1], ex = b[0] - a[0], ey = b[1] - a[1], den = dx * ey - dy * ex;
          if (Math.abs(den) > 1e-12) { const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / den; out.push([+(p[0] + t * dx).toFixed(4), +(p[1] + t * dy).toFixed(4)]); }
        }
      }
    }
    return out;
  }
  function zonePoly(board, z) {
    const o = board.outline, e = board.rules.edgeClearance, inset = outlinePoly(o, e);
    if (z.pts && z.pts.length >= 3) { const P = clipConvex(z.pts, inset); return P.length >= 3 ? P : z.pts.slice(0, 1).concat(z.pts.slice(0, 1), z.pts.slice(0, 1)); }
    return inset;
  }
  const flashOf = (p, grow) => ({ t: "flash", shape: p.shape === "rect" ? "R" : Math.abs(p.w - p.h) < 1e-6 ? "C" : "O", x: p.x, y: p.y, w: +(p.w + 2 * grow).toFixed(4), h: +(p.h + 2 * grow).toFixed(4) });
  // a copper item (capsule) grown by c, as an operation
  function itemOp(pol, it, c) {
    if (it.kind === "pad") return { pol, ...flashOf(it.pad, c) };
    const [x1, y1, x2, y2] = it.s;
    return { pol, t: "line", w: +(2 * (it.r + c)).toFixed(4), pts: [[x1, y1], [x2, y2]] };
  }
  /** Paint operations into a grid (1 = copper) */
  function rasterise(ops, nx, ny) {
    const g = new Uint8Array(nx * ny);
    const cell = (x1, y1, x2, y2, test, v) => {
      const i1 = Math.max(0, Math.floor(x1 / RES)), i2 = Math.min(nx - 1, Math.ceil(x2 / RES)), j1 = Math.max(0, Math.floor(y1 / RES)), j2 = Math.min(ny - 1, Math.ceil(y2 / RES));
      for (let j = j1; j <= j2; j++) { const y = (j + 0.5) * RES; for (let i = i1; i <= i2; i++) { const x = (i + 0.5) * RES; if (test(x, y)) g[j * nx + i] = v; } }
    };
    ops.forEach(op => {
      const v = op.pol === "C" ? 0 : 1;
      if (op.t === "region") {
        const P = op.pts;
        for (let j = 0; j < ny; j++) {
          const y = (j + 0.5) * RES, xs = [];
          for (let a = 0, b = P.length - 1; a < P.length; b = a++) { const [xa, ya] = P[a], [xb, yb] = P[b]; if ((ya > y) !== (yb > y)) xs.push(xa + (y - ya) * (xb - xa) / (yb - ya)); }
          xs.sort((p, q) => p - q);
          for (let k = 0; k + 1 < xs.length; k += 2) { const i1 = Math.max(0, Math.ceil(xs[k] / RES - 0.5)), i2 = Math.min(nx - 1, Math.floor(xs[k + 1] / RES - 0.5)); for (let i = i1; i <= i2; i++) g[j * nx + i] = v; }
        }
      } else if (op.t === "flash") {
        const { x, y, w, h } = op;
        if (op.shape === "R") cell(x - w / 2, y - h / 2, x + w / 2, y + h / 2, (px, py) => Math.abs(px - x) <= w / 2 && Math.abs(py - y) <= h / 2, v);
        else { const r = Math.min(w, h) / 2, l = Math.max(w, h) / 2 - r, s = w >= h ? [x - l, y, x + l, y] : [x, y - l, x, y + l]; cell(x - w / 2, y - h / 2, x + w / 2, y + h / 2, (px, py) => segWithin(s[0], s[1], s[2], s[3], px, py, r), v); }
      } else if (op.t === "line") {
        const r = op.w / 2;
        for (let k = 0; k + 1 < op.pts.length; k++) { const [x1, y1] = op.pts[k], [x2, y2] = op.pts[k + 1]; cell(Math.min(x1, x2) - r, Math.min(y1, y2) - r, Math.max(x1, x2) + r, Math.max(y1, y2) + r, (px, py) => segWithin(x1, y1, x2, y2, px, py, r), v); }
      }
    });
    return g;
  }
  /** Fill every pour. conn: the connectivity without pours (gives the items and their nets).
      Returns per zone { zone, layer, net, ops, links: [[item index...] per piece], pieces, islands, unknownNet } */
  function fillZones(board, model, conn, hv, netlist, tears) {
    const R = board.rules, zones = board.zones || [], o = board.outline;
    if (!zones.length || !model) return [];
    const byName = {}; Object.entries(model.names).forEach(([n, nm]) => { byName[nm] = isNaN(+n) ? n : +n; });
    // an item's net: from the copper it touches, else the net stored on the track or via
    const netOf = it => {
      if (it.net !== null && it.net !== undefined) return it.net;
      const stored = it.kind === "track" ? board.tracks[it.ti].net : it.kind === "via" ? board.vias[it.vi].net : it.kind === "hole" ? board.holes[it.hi].net : null;
      return stored && byName[stored] !== undefined ? byName[stored] : null;
    };
    const nx = Math.max(1, Math.ceil(o.w / RES)), ny = Math.max(1, Math.ceil(o.h / RES)), CR = clearanceRules(board, model, hv, netlist), bb = itemBoxes(conn.items);
    return zones.map((z, zi) => {
      const net = byName[z.net], L = z.layer, poly = zonePoly(board, z), zc = netRule(net, model.names, hv, R).clearance;
      const need = (n, it) => CR.need(net, n, null, it).c, gapT = z.gap > 0 ? z.gap : 0.5, spoke = z.spoke > 0 ? z.spoke : 0.8;
      const xs = poly.map(p => p[0]), ys = poly.map(p => p[1]), bx1 = Math.min(...xs), bx2 = Math.max(...xs), by1 = Math.min(...ys), by2 = Math.max(...ys);
      const near = (s, r) => Math.max(s[0], s[2]) + r >= bx1 && Math.min(s[0], s[2]) - r <= bx2 && Math.max(s[1], s[3]) + r >= by1 && Math.min(s[1], s[3]) - r <= by2;
      const ops = [{ pol: "D", t: "region", pts: poly }], own = [], others = [];
      // a board with a shape of its own: the pour is cut off outside the edge and in every cut-out, and
      // kept the edge clearance off them all
      if (shaped(o)) {
        const P = OL().polys(o, 0.02), ew = +(2 * R.edgeClearance).toFixed(4);
        ops.push({ pol: "C", t: "region", pts: OL().outside(o, 2, 0.02) });
        P.forEach((pl, i) => { if (i) ops.push({ pol: "C", t: "region", pts: pl }); if (ew > 0) ops.push({ pol: "C", t: "line", w: ew, pts: pl.concat([pl[0]]) }); });
      }
      (board.keepouts || []).forEach(k => { if (k.pour !== false && koLayers(k).includes(L)) ops.push({ pol: "C", t: "region", pts: k.pts }); });
      // a split plane: a pour of higher priority on this layer (another net) is cut out, with the clearance round it
      zones.forEach((z2, j) => {
        if (j === zi || z2.layer !== L || z2.net === z.net || !((+z2.priority || 0) > (+z.priority || 0))) return;
        const P2 = zonePoly(board, z2), c = need(byName[z2.net]);
        ops.push({ pol: "C", t: "region", pts: P2 }, { pol: "C", t: "line", w: +(2 * c).toFixed(4), pts: P2.concat([P2[0]]) });
      });
      conn.items.forEach((it, i) => {
        if (!it.layers.includes(L)) return;
        const n = netOf(it);
        if (net !== undefined && n === net) { if (it.kind === "pad" && z.thermal !== false) own.push(it); return; }
        const c = need(n, it); others.push({ it, c, i });
        if (near(it.s, it.r + c)) ops.push(itemOp("C", it, c));
      });
      const hcm = Math.max(zc, CR.toChassis(net).c);
      // other nets' teardrops: the shape and the clearance round its edges
      (tears || []).forEach(td => { if (td.layer !== L || (net !== undefined && td.net === net)) return; const c = need(td.net); ops.push({ pol: "C", t: "region", pts: td.pts }); td.pts.forEach((a, i) => { const b = td.pts[(i + 1) % td.pts.length]; ops.push({ pol: "C", t: "line", w: +(2 * c).toFixed(4), pts: [a, b] }); }); });
      npHoles(board, model).forEach(h => { const hc = h.part ? zc : hcm; if (near([h.x, h.y, h.x, h.y], h.d / 2 + hc)) ops.push({ pol: "C", t: "flash", shape: "C", x: h.x, y: h.y, w: +(h.d + 2 * hc).toFixed(4), h: +(h.d + 2 * hc).toFixed(4) }); });
      (board.texts || []).filter(t => t.layer === L).forEach(t => { const st = strokeText(t.text, t.x, t.y, t.size, t.rot, L === "B.Cu"); st.lines.forEach(l => ops.push({ pol: "C", t: "line", w: +(st.w + 2 * zc).toFixed(4), pts: l })); });
      // thermal reliefs: the gap around the pad, then spokes that stay in the pour and clear of other nets
      const spokes = [];
      own.forEach(it => {
        const p = it.pad; ops.push({ pol: "C", ...flashOf(p, gapT) });
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          const len = (dx ? p.w : p.h) / 2 + gapT + spoke, s = [p.x, p.y, +(p.x + dx * len).toFixed(4), +(p.y + dy * len).toFixed(4)];
          if (!pip(s[2], s[3], poly)) return;
          const sx1 = Math.min(s[0], s[2]), sy1 = Math.min(s[1], s[3]), sx2 = Math.max(s[0], s[2]), sy2 = Math.max(s[1], s[3]);
          if (others.some(({ it: q, c, i }) => boxOff(bb, i, sx1, sy1, sx2, sy2) - spoke / 2 <= c + BOX_EPS && segItem(s, q) - spoke / 2 < c - 1e-6)) return;
          if (npHoles(board, model).some(h => segDist(s[0], s[1], s[2], s[3], h.x, h.y) - spoke / 2 - h.d / 2 < (h.part ? zc : hcm) - 1e-6)) return;
          spokes.push({ pol: "D", t: "line", w: spoke, pts: [[s[0], s[1]], [s[2], s[3]]] });
        });
      });
      ops.push(...spokes);
      // the pieces: flood fill the raster
      const g = rasterise(ops, nx, ny), lab = new Int32Array(nx * ny);
      let pieces = 0, top = 0; const stack = new Int32Array(nx * ny);
      for (let k = 0; k < g.length; k++) {
        if (!g[k] || lab[k]) continue;
        lab[k] = ++pieces; stack[top++] = k;
        while (top) {
          const c = stack[--top], i = c % nx;
          if (i > 0 && g[c - 1] && !lab[c - 1]) { lab[c - 1] = pieces; stack[top++] = c - 1; }
          if (i < nx - 1 && g[c + 1] && !lab[c + 1]) { lab[c + 1] = pieces; stack[top++] = c + 1; }
          if (c >= nx && g[c - nx] && !lab[c - nx]) { lab[c - nx] = pieces; stack[top++] = c - nx; }
          if (c + nx < g.length && g[c + nx] && !lab[c + nx]) { lab[c + nx] = pieces; stack[top++] = c + nx; }
        }
      }
      const hit = Array.from({ length: pieces + 1 }, () => []);
      conn.items.forEach((it, idx) => {
        if (!it.layers.includes(L)) return;
        const [x1, y1, x2, y2] = it.s, m = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / RES)), seen = new Set();
        for (let k = 0; k <= m; k++) {
          const i = Math.floor((x1 + (x2 - x1) * k / m) / RES), j = Math.floor((y1 + (y2 - y1) * k / m) / RES);
          if (i < 0 || j < 0 || i >= nx || j >= ny) continue;
          const l = lab[j * nx + i]; if (l && !seen.has(l)) { seen.add(l); hit[l].push(idx); }
        }
      });
      // islands: pieces that reach no item are removed (cleared in runs, one cell wider all round)
      let islands = 0;
      for (let l = 1; l <= pieces; l++) if (!hit[l].length) islands++;
      if (islands) for (let j = 0; j < ny; j++) {
        let i = 0;
        while (i < nx) {
          const l = lab[j * nx + i];
          if (!l || hit[l].length) { i++; continue; }
          let e = i; while (e + 1 < nx && lab[j * nx + e + 1] && !hit[lab[j * nx + e + 1]].length) e++;
          ops.push({ pol: "C", t: "flash", shape: "R", x: +((i + e + 1) / 2 * RES).toFixed(4), y: +((j + 0.5) * RES).toFixed(4), w: +((e - i + 3) * RES).toFixed(4), h: +(3 * RES).toFixed(4) });
          i = e + 1;
        }
      }
      // last, every cut grows by POUR_TRIM (and the pour's outline comes in by as much): crumbs of copper thinner
      // than twice that, which the raster cannot see (where two clearances nearly touch, or beside an island's
      // cut), go too. A board maker's check flags such slivers; they can flake off and short
      const trim = +(2 * POUR_TRIM).toFixed(4), edges = pts => pts.map((a, i) => ({ pol: "C", t: "line", w: trim, pts: [a, pts[(i + 1) % pts.length]] })), more = edges(poly);
      ops.forEach((op, k) => {
        if (!k || op.pol !== "C") return;
        if (op.t === "line") op.w = +(op.w + trim).toFixed(4);
        else if (op.t === "flash") { op.w = +(op.w + trim).toFixed(4); op.h = +(op.h + trim).toFixed(4); }
        else if (op.t === "region") more.push(...edges(op.pts));
      });
      ops.push(...more, ...spokes);
      return { zone: zi, layer: L, net: net === undefined ? null : net, ops, links: hit.filter(h => h.length > 1), pieces: pieces - islands, islands, unknownNet: net === undefined };
    });
  }

  // ---------------------------------------------------------------------------
  // A part's silkscreen in board coordinates (outline lines, circles as polylines, the reference
  // above it in the stroke font), as drawing operations; the editor, the Gerbers and the check use it
  // ---------------------------------------------------------------------------
  const SILK_W = 0.15, REF_H = 1.27;
  function partBox(g) {
    const pts = [[g.fp.box[0], g.fp.box[1]], [g.fp.box[2], g.fp.box[1]], [g.fp.box[0], g.fp.box[3]], [g.fp.box[2], g.fp.box[3]]].map(p => place(p, g.place));
    return { x1: Math.min(...pts.map(p => p[0])), y1: Math.min(...pts.map(p => p[1])), x2: Math.max(...pts.map(p => p[0])), y2: Math.max(...pts.map(p => p[1])) };
  }
  // a catalogue heatsink standing on the board behind a TO-220/247's tab (its Heat path, as the 3D view draws it): its box
  // on the board, so the courtyard check sees two sinks, or a sink and a part, in each other's way
  // A part's catalogue heatsink: the Board's Heat path "On a heatsink" pick, or on Auto the schematic's (a transistor's
  // Cooling on a heatsink with one from the list), so it is picked once. { key, sink (HEATSINKS row), from } or null
  function heatsinkOf(g) {
    const H = root.CadLib && root.CadLib.HEATSINKS, pl = g && g.place; if (!H || !pl) return null;
    if (pl.heat === "heatsink") return H[pl.hs] ? { key: pl.hs, sink: H[pl.hs], from: "board" } : null;
    if (pl.heat && pl.heat !== "auto") return null;
    // (a transistor that self-heats in the simulation only while its Cooling is on a heatsink; a MOSFET or chip amp by its pick alone)
    const p = (g.members || []).filter(m => m.params && H[m.params.hsm] && (/^hs/.test(m.params.thermal || "") || m.type === "nmos" || m.type === "pmos" || m.type === "chipamp")).map(m => m.params)[0];
    return p ? { key: p.hsm, sink: H[p.hsm], from: "schematic" } : null;
  }
  function sinkBox(g) {
    const h = heatsinkOf(g), hs = h && h.sink, r = hs && hs.kind === "board" && /^TO-(126|220|247|3P|264)-/.test(g.fp.name) && g.fp.silk.find(s => s.t === "rect");
    if (!r) return null;
    const cx = r.x + r.w / 2, pts = [[cx - hs.w / 2, r.y - hs.d], [cx + hs.w / 2, r.y - hs.d], [cx - hs.w / 2, r.y], [cx + hs.w / 2, r.y]].map(p => place(p, g.place));
    return { x1: Math.min(...pts.map(p => p[0])), y1: Math.min(...pts.map(p => p[1])), x2: Math.max(...pts.map(p => p[0])), y2: Math.max(...pts.map(p => p[1])) };
  }
  function partSilk(g, noRef, outline, pads) {
    const r4 = v => +(+v).toFixed(4), P = pt => place(pt, g.place).map(r4), ops = [];
    g.fp.silk.forEach(s => {
      let pts;
      if (s.t === "line") pts = [[s.x1, s.y1], [s.x2, s.y2]];
      else if (s.t === "rect") pts = [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h], [s.x, s.y]];
      else if (s.t === "circle") {
        const a0 = (s.from || 0), a1 = s.to === undefined ? 360 : s.to, n = Math.max(8, Math.ceil(Math.abs(a1 - a0) / 7.5));
        pts = Array.from({ length: n + 1 }, (_, k) => { const a = (a0 + (a1 - a0) * k / n) * Math.PI / 180; return [s.x + s.r * Math.cos(a), s.y + s.r * Math.sin(a)]; });
      }
      if (pts) ops.push({ pol: "D", t: "line", w: SILK_W, pts: pts.map(P) });
    });
    if (!noRef) {
      // above the part; below it when that would leave the board (a part along the top edge).
      // Given the board's pads, the first of above, below, right and left that clears every pad on
      // the part's side (and the outline): small SMD parts packed close would otherwise have their
      // references printed over their neighbours' pads, which the maker clips
      const b = partBox(g), above = b.y1 - 0.4 - REF_H / 2, below = b.y2 + 0.4 + REF_H / 2, mid = (b.x1 + b.x2) / 2, mir = g.place.side === "B";
      const y0 = outline && above - REF_H / 2 < 0.5 && below + REF_H / 2 <= outline.h - 0.5 ? below : above;
      let st = strokeText(g.ref, mid, y0, REF_H, 0, mir);
      if (pads && pads.length) {
        const side = g.place.side || "F", near = pads.filter(pd => onSide(pd, side) && pd.x > b.x1 - st.width - 6 && pd.x < b.x2 + st.width + 6 && pd.y > b.y1 - 6 && pd.y < b.y2 + 6).map(padCapsule);
        const half = st.width / 2, cy = (b.y1 + b.y2) / 2;
        const spots = [[mid, y0], [mid, y0 === above ? below : above], [b.x2 + 0.5 + half, cy], [b.x1 - 0.5 - half, cy]];
        const inside = (x, y) => !outline || (x - half > 0.5 && x + half < outline.w - 0.5 && y - REF_H / 2 > 0.5 && y + REF_H / 2 < outline.h - 0.5);
        const clear = t => t.lines.every(l => l.every((p, k) => !k || near.every(c => segSeg([l[k - 1][0], l[k - 1][1], p[0], p[1]], c.s) >= c.r + t.w / 2 + 0.05)));
        for (const [x, y] of spots) { const t = strokeText(g.ref, x, y, REF_H, 0, mir); if (inside(x, y) && clear(t)) { st = t; break; } }
      }
      st.lines.forEach(l => ops.push({ pol: "D", t: "line", w: st.w, pts: l, ref: true }));
    }
    return ops;
  }
  // does segment s cross polygon P (an end inside, or an edge crossing)?
  function segInPoly(s, P, r) {
    if (pip(s[0], s[1], P) || pip(s[2], s[3], P)) return true;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (segSeg(s, [P[j][0], P[j][1], P[i][0], P[i][1]]) <= (r || 0)) return true;
    return false;
  }
  const boxPoly = b => [[b.x1, b.y1], [b.x2, b.y1], [b.x2, b.y2], [b.x1, b.y2]];
  function polyHitsPoly(A, Bp) {
    if (A.some(p => pip(p[0], p[1], Bp)) || Bp.some(p => pip(p[0], p[1], A))) return true;
    for (let i = 0, j = A.length - 1; i < A.length; j = i++) if (segInPoly([A[j][0], A[j][1], A[i][0], A[i][1]], Bp, 0)) return true;
    return false;
  }
  // a keep-out's layers; none named: every copper layer
  const koLayers = k => (Array.isArray(k.layers) && k.layers.length ? k.layers : ALLCU);

  /** Design-rule check. Kinds: clearance (copper of different nodes closer than their net
      classes allow; holes against copper), short, edge (copper or parts over or too near the
      outline), unplaced, annular (ring around a hole too thin), drill (hole below the minimum),
      width (track below the minimum), class (track narrower than its net class), pinout
      (footprints whose pin order differs between makers). rules.checks turns kinds off. */
  /** Valve sockets' pads: under the socket's body (a disc round its pins) a track may pass a pin
      as close as that pin is to its nearest neighbour; the socket fixes that spacing, and copper
      there adds no new path between the pins. Returns Map pad -> { x, y, r: the body's centre and
      radius, gap: the pin's edge-to-edge distance to its nearest neighbour } (empty when the rule
      is off) */
  function socketPads(board, model) {
    const out = new Map();
    if (board.rules.socketBody === false) return out;
    model.parts.forEach(g => {
      const m = g.fp && g.place && /^SOCKET-([A-Z0-9]+)(-CAP)?(?:\.([A-Z0-9-]+))?$/.exec(g.fp.name); if (!m) return;
      // the top cap's pad stands outside the body; a real socket's body is its own (its widest part on the board)
      const real = m[3] && gcBoard(m[3]), S = real ? { body: Math.max(...real.body.filter(b => b[1] < 1).map(b => b[0]), real.tail + 1) } : SOCKETS[m[1]], pads = model.pads.filter(p => p.part === g.key && p.num !== "cap"), cap = p => padCapsule(p);
      const body = S ? S.body / 2 : Math.max(...g.fp.pads.filter(p => p.num !== "cap").map(p => Math.hypot(p.x, p.y))) + 4;
      pads.forEach(p => {
        const gp = Math.min(...pads.filter(q => q !== p).map(q => { const a = cap(p), b = cap(q); return segSeg(a.s, b.s) - a.r - b.r; }));
        out.set(p, { x: g.place.x, y: g.place.y, r: body, gap: gp });
      });
    });
    return out;
  }
  // the clearance a track or via needs from a socket's pin where it comes closest to it
  function underSocket(sp, padIt, other) {
    const b = sp.get(padIt.pad); if (!b) return null;
    const [x, y] = nearest(padIt.s, other.s);
    return Math.hypot(x - b.x, y - b.y) <= b.r ? b.gap - 0.02 : null;
  }
  // a pad has copper on that side ("F" or "B"): a through-hole pad on both
  const onSide = (p, side) => !p.layers || p.layers.includes(side + ".Cu");
  function drc(board, model, conn, hvNets, fills, netlist) {
    const out = [], R = board.rules, on = k => !R.checks || R.checks[k] !== false, items = conn.items, hv = hvNets || new Set(), o = board.outline;
    const cls = net => (net === null || net === "short" ? "Signal" : netClassOf(net, model.names, hv, R));
    const SP = socketPads(board, model), CR = clearanceRules(board, model, hv, netlist), vNote = (r, hvx) => (r.ipc ? ` (${Math.round(r.v)} V between them${r.why === "inductive" ? " at full drive" : ""}: IPC-2221B ${CR.table})` : hvx ? " (high voltage)" : "");
    // the widest clearance any two of the board's nets need (or a rule area asks): pairs further apart
    // than that are not looked at
    const bb = itemBoxes(items);
    let FAR = 0;
    if (on("clearance")) {
      const ns = [...new Set(items.map(it => it.net))];
      ns.forEach(na => ns.forEach(nb => { FAR = Math.max(FAR, CR.need(na, nb).c); }));
      ruleAreas(board).forEach(k => { if (k.rule.clearance > 0) FAR = Math.max(FAR, +k.rule.clearance); });
    }
    if (on("clearance")) for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.cluster === b.cluster) continue;
      const sep = boxSep(bb, i, j);
      if (sep > FAR + BOX_EPS || !shareLayer(a, b)) continue;
      if (a.kind === "pad" && b.kind === "pad" && a.pad.part === b.pad.part) continue;   // within a footprint: the maker's spacing
      const rq = CR.need(a.net, b.net, a, b);
      if (sep > rq.c + BOX_EPS) continue;   // their boxes alone are further apart than they need be
      const ca = cls(a.net), cb = cls(b.net), g = gap(a, b);
      let need = rq.c;
      if (g < need - 1e-6 && a.kind !== b.kind && (a.kind === "pad" || b.kind === "pad") && (a.kind === "track" || b.kind === "track")) {
        const [t, p] = a.kind === "track" ? [a, b] : [b, a], eg = entryGap(t.s, p, items);
        if (eg !== null) need = Math.min(need, eg - 0.02);
      }
      if (g < need - 1e-6 && a.kind !== b.kind && (a.kind === "pad" || b.kind === "pad")) {
        const [p, t] = a.kind === "pad" ? [a, b] : [b, a], us = (t.kind === "track" || t.kind === "via") ? underSocket(SP, p, t) : null;
        if (us !== null) need = Math.min(need, us);
      }
      if (g < need - 1e-6 && a.kind === "track" && b.kind === "track" && anchoredOk(a, b, g, need, items)) continue;
      if (g < need - 1e-6) {
        const [x, y] = nearest(a.s, b.s), hvx = ca === "HV" || cb === "HV";
        out.push({ kind: "clearance", x, y, msg: `Clearance ${Math.max(0, g).toFixed(2)} mm < ${+need.toFixed(2)} mm${vNote(rq, hvx)}${rq.area && !rq.ipc ? ` (rule area "${rq.area}")` : ""}`, between: [label(a), label(b)] });
      }
    }
    // mounting holes against copper (a part's own unplated hole: the net class's clearance, its own pads too)
    if (on("clearance")) npHoles(board, model).forEach(hl => items.forEach(it => {
      const rq = hl.part ? { c: 0 } : CR.toChassis(it.net), g = segItem([hl.x, hl.y, hl.x, hl.y], it) - hl.d / 2, need = Math.max(netRule(it.net, model.names, hv, R).clearance, rq.c);
      if (g < need - 1e-6) out.push({ kind: "clearance", x: hl.x, y: hl.y, msg: `Clearance ${Math.max(0, g).toFixed(2)} mm < ${+need.toFixed(2)} mm to ${hl.part ? `${hl.ref}'s unplated hole` : "a mounting hole (its screw is at chassis potential)"}${rq.ipc ? `; ${Math.round(rq.v)} V: IPC-2221B ${CR.table}` : ""}`, between: [label(it), hl.part ? `${hl.ref} hole` : "hole"] });
    }));
    if (on("short")) conn.clusters.forEach(c => { if (c.nets.size > 1) { const p = c.pads[0]; out.push({ kind: "short", x: p.x, y: p.y, msg: `Short between ${[...c.nets].map(n => model.names[n] || n).join(" and ")}` }); } });
    // the outline: a part entirely off the board is waiting to be placed; partly over the edge,
    // or copper closer to the edge than the edge clearance, is an error
    const ins = (x, y) => edgeDist(x, y, o) >= 0;
    const placedOff = new Set();
    model.parts.forEach(g => {
      if (!g.place || !g.fp) return;
      const c = [[g.fp.box[0], g.fp.box[1]], [g.fp.box[2], g.fp.box[1]], [g.fp.box[0], g.fp.box[3]], [g.fp.box[2], g.fp.box[3]]].map(pt => place(pt, g.place));
      const n = c.filter(([x, y]) => ins(x, y)).length;
      if (n === 0 && !ins(g.place.x, g.place.y)) { placedOff.add(g.key); if (on("unplaced")) out.push({ kind: "unplaced", x: g.place.x, y: g.place.y, msg: `${g.ref} is not on the board yet` }); }
      else if (n < 4 && on("edge")) out.push({ kind: "edge", x: g.place.x, y: g.place.y, msg: `${g.ref} reaches over the board edge` });
      // its board-standing heatsink, behind the tab: turn the part so the tab faces into the board
      else if (on("edge")) { const h = sinkBox(g); if (h && [[h.x1, h.y1], [h.x2, h.y1], [h.x1, h.y2], [h.x2, h.y2]].some(([x, y]) => !ins(x, y))) out.push({ kind: "edge", x: (h.x1 + h.x2) / 2, y: (h.y1 + h.y2) / 2, msg: `${g.ref}'s heatsink (${heatsinkOf(g).key}) stands past the board edge: turn ${g.ref} so its tab faces into the board, or move it in` }); }
    });
    if (on("edge")) items.forEach(it => {
      if (it.kind === "pad" && placedOff.has(it.pad.part)) return;
      const [x1, y1, x2, y2] = it.s, n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.5));
      let worst = Infinity, wx = x1, wy = y1;
      for (let k = 0; k <= n; k++) { const x = x1 + (x2 - x1) * k / n, y = y1 + (y2 - y1) * k / n, d = edgeDist(x, y, o) - it.r; if (d < worst) { worst = d; wx = x; wy = y; } }
      // a square pad's corners reach past its capsule
      if (it.box) [[it.box[0], it.box[1]], [it.box[2], it.box[1]], [it.box[0], it.box[3]], [it.box[2], it.box[3]]].forEach(([x, y]) => { const d = edgeDist(x, y, o); if (d < worst) { worst = d; wx = x; wy = y; } });
      if (worst < R.edgeClearance - 1e-6) out.push({ kind: "edge", x: wx, y: wy, msg: worst < 0 ? `A ${label(it)} runs outside the board outline` : `A ${label(it)} is ${worst.toFixed(2)} mm from the board edge (< ${R.edgeClearance} mm)` });
    });
    // holes and rings
    if (on("drill") || on("annular")) {
      const seen = new Set();
      model.pads.forEach(p => {
        if (placedOff.has(p.part) || p.smd) return;
        const k = p.part + p.num, ring = (Math.min(p.w, p.h) - p.drill) / 2;
        if (on("drill") && p.drill < R.minDrill - 1e-6 && !seen.has("d" + p.part)) { seen.add("d" + p.part); out.push({ kind: "drill", x: p.x, y: p.y, msg: `${p.ref}: drill ${p.drill} mm < ${R.minDrill} mm` }); }
        if (on("annular") && ring < R.minAnnular - 1e-6 && !p.pitchRing && !seen.has("a" + k)) { seen.add("a" + k); out.push({ kind: "annular", x: p.x, y: p.y, msg: `${p.ref}-${p.num}: annular ring ${ring.toFixed(2)} mm < ${R.minAnnular} mm` }); }
      });
      board.vias.forEach(v => {
        const d = v.drill || R.viaDrill, pd = v.pad || R.viaPad;
        if (on("drill") && d < R.minDrill - 1e-6) out.push({ kind: "drill", x: v.x, y: v.y, msg: `Via drill ${d} mm < ${R.minDrill} mm` });
        if (on("annular") && (pd - d) / 2 < R.minAnnular - 1e-6) out.push({ kind: "annular", x: v.x, y: v.y, msg: `Via annular ring ${((pd - d) / 2).toFixed(2)} mm < ${R.minAnnular} mm` });
      });
      // a via in (or touching) an SMD pad: the mask opens over it and the paste runs down the hole
      if (on("viapad")) items.forEach(v => {
        if (v.kind !== "via") return;
        const p = items.find(q => q.kind === "pad" && q.pad.smd && shareLayer(q, v) && gap(q, v) < 0.1);
        if (p) out.push({ kind: "viapad", x: v.s[0], y: v.s[1], msg: `${p.pad.ref}-${p.pad.num}: a via in its SMD pad; solder paste runs down the hole and starves the joint: move the via just off the pad` });
      });
      (board.holes || []).forEach(h => { if (h.plated && on("annular") && (holeRing(h) - h.d) / 2 < R.minAnnular - 1e-6) out.push({ kind: "annular", x: h.x, y: h.y, msg: `Plated hole: annular ring ${((holeRing(h) - h.d) / 2).toFixed(2)} mm < ${R.minAnnular} mm` }); });
    }
    // a mounting hole's wall too near the board edge: the web of board between them breaks when it is drilled or screwed down
    if (on("holeedge")) (board.holes || []).forEach(h => {
      const g = edgeDist(h.x, h.y, o) - h.d / 2, need = Number.isFinite(+R.holeEdge) ? +R.holeEdge : 1;
      if (g < need - 1e-6) out.push({ kind: "holeedge", x: h.x, y: h.y, msg: g < 0 ? `Mounting hole Ø${h.d} cuts the board edge` : `Mounting hole Ø${h.d}: its wall is ${g.toFixed(2)} mm from the board edge (< ${need} mm)` });
    });
    // a plated hole given a net (a grounded screw) that its copper does not reach
    if (on("dangling")) (board.holes || []).forEach((h, hi) => {
      if (!h.plated || !h.net) return;
      const it = items.find(x => x.kind === "hole" && x.hi === hi), want = Object.keys(model.names).find(k => model.names[k] === h.net);
      if (it && (want === undefined || String(it.net) !== String(want))) out.push({ kind: "dangling", x: h.x, y: h.y, msg: want === undefined ? `Plated hole: there is no net ${h.net}` : `Plated hole for ${h.net} is not connected to it: run a track or a ${h.net} pour to its ring` });
    });
    // track widths: the minimum, and the width of the net's class
    // inside a rule area its own minimum and width hold (a neck-down between fine-pitch pins)
    const RA = ruleAreas(board).filter(k => k.rule.track > 0 || k.rule.minTrack > 0);
    if (on("width") || on("class")) board.tracks.forEach((t, ti) => {
      const it = items.find(x => x.kind === "track" && x.ti === ti), p = t.pts[0];
      const segs = t.pts.slice(1).map((q, k) => [t.pts[k][0], t.pts[k][1], q[0], q[1]]), inA = RA.filter(k => koLayers(k).includes(t.layer) && segs.length && segs.every(sg => segInPoly(sg, k.pts, 0) && pip((sg[0] + sg[2]) / 2, (sg[1] + sg[3]) / 2, k.pts)));
      const minT = inA.some(k => k.rule.minTrack > 0) ? Math.min(...inA.filter(k => k.rule.minTrack > 0).map(k => +k.rule.minTrack)) : R.minTrack;
      if (on("width") && t.w < minT - 1e-6) out.push({ kind: "width", x: p[0], y: p[1], msg: `Track ${t.w} mm narrower than the minimum ${minT} mm${minT !== R.minTrack ? ` of rule area "${inA[0].name || "rule area"}"` : ""}` });
      else if (on("class") && it && it.net !== null && it.net !== "short") {
        const r = netRule(it.net, model.names, hv, R), aw = inA.filter(k => k.rule.track > 0), want = aw.length ? Math.min(...aw.map(k => +k.rule.track)) : r.track;
        if (t.w < want - 1e-6 && !neckPad(t, model, it.net, want)) out.push({ kind: "class", x: p[0], y: p[1], msg: `Track on ${model.names[it.net] || it.net} (${r.own && r.own.track ? "its own rule" : r.cls}) is ${t.w} mm; ${aw.length ? `rule area "${aw[0].name || "rule area"}"` : r.own && r.own.track ? "the net" : "the class"} asks ${want} mm` });
      }
    });
    // pours: a net that is not in the schematic; pours of different nets overlapping on a layer
    (board.zones || []).forEach((z, i) => {
      const P = zonePoly(board, z);
      if (!Object.values(model.names).includes(z.net)) out.push({ kind: "check", x: P[0][0], y: P[0][1], msg: `Copper pour on ${z.layer}: net ${z.net || "(none)"} is not in the schematic` });
      (board.zones || []).slice(i + 1).forEach(z2 => {
        if (z2.layer !== z.layer || z2.net === z.net || (+z2.priority || 0) !== (+z.priority || 0)) return;
        const Q = zonePoly(board, z2), hitP = P.find(p => pip(p[0], p[1], Q)) || Q.find(q => pip(q[0], q[1], P));
        if (hitP) out.push({ kind: "clearance", x: hitP[0], y: hitP[1], msg: `Copper pours of ${z.net} and ${z2.net} overlap on ${z.layer}` });
      });
    });
    // DC current: a track narrower than its net's current needs (IPC-2221 at the allowed rise)
    const amps = netlist ? netCurrents(netlist) : {};
    if (on("current")) board.tracks.forEach((t, ti) => {
      const it = items.find(x => x.kind === "track" && x.ti === ti); if (!it || it.net === null || it.net === "short") return;
      const I = amps[it.net], need = currentWidth(I, R, board.stackup, t.layer);
      if (need > t.w + 1e-6 && !neckPad(t, model, it.net, need)) out.push({ kind: "current", x: t.pts[0][0], y: t.pts[0][1], msg: `Track on ${model.names[it.net] || it.net} carries ${fmtA(I)}: ${t.w} mm < ${need} mm for a ${R.tempRise || 10} °C rise` });
    });
    // courtyards: parts on the same side overlapping
    const onBoard = model.parts.filter(g => g.place && g.fp && !placedOff.has(g.key)).map(g => ({ g, b: partBox(g), s: sinkBox(g) }));
    const cross = (p, q) => { const x1 = Math.max(p.x1, q.x1), x2 = Math.min(p.x2, q.x2), y1 = Math.max(p.y1, q.y1), y2 = Math.min(p.y2, q.y2); return x2 - x1 > 0.05 && y2 - y1 > 0.05 ? [(x1 + x2) / 2, (y1 + y2) / 2] : null; };
    if (on("courtyard")) onBoard.forEach((a, i) => onBoard.slice(i + 1).forEach(b => {
      if ((a.g.place.side || "F") !== (b.g.place.side || "F")) return;
      let at = cross(a.b, b.b);
      if (at) return out.push({ kind: "courtyard", x: at[0], y: at[1], msg: `${a.g.ref} and ${b.g.ref} overlap (courtyards)` });
      // the heatsinks: two sinks in each other's way, or one over another part
      if (a.s && b.s && (at = cross(a.s, b.s))) return out.push({ kind: "courtyard", x: at[0], y: at[1], msg: `The heatsinks of ${a.g.ref} (${heatsinkOf(a.g).key}) and ${b.g.ref} (${heatsinkOf(b.g).key}) overlap: move the parts apart or pick narrower heatsinks` });
      const [s, o] = a.s && cross(a.s, b.b) ? [a, b] : b.s && cross(b.s, a.b) ? [b, a] : [];
      if (s) { at = cross(s.s, o.b); out.push({ kind: "courtyard", x: at[0], y: at[1], msg: `${s.g.ref}'s heatsink (${heatsinkOf(s.g).key}) stands over ${o.g.ref}` }); }
    }));
    // Z-axis: a top-side part taller than the room under the enclosure's lid (parts whose footprint knows its height)
    if (on("height") && R.maxHeight > 0) onBoard.forEach(({ g }) => {
      const z = g.fp.zHeight > 0 ? +(g.fp.zHeight + liftOf(g.place, g.fp.name)).toFixed(2) : g.fp.zHeight; if (!(z > R.maxHeight + 1e-6) || (g.place.side || "F") !== "F") return;
      out.push({ kind: "height", x: g.place.x, y: g.place.y, msg: `${g.ref} is ${z} mm tall${g.fp.mount === "V" ? " standing (L + R + 2d)" : liftOf(g.place, g.fp.name) ? ` raised ${liftOf(g.place, g.fp.name)} mm off the board` : ""}: over the ${R.maxHeight} mm enclosure height (Z-axis clearance)` });
    });
    // mounting holes under a part: the screw head, its washer and the standoff (Ø 7 mm for M3: the
    // hole's diameter plus 3.8 mm) need the board's surface free on both sides
    if (on("courtyard")) (board.holes || []).forEach(h => onBoard.forEach(({ g, b }) => {
      const r = h.d / 2 + 1.9, dx = Math.max(b.x1 - h.x, 0, h.x - b.x2), dy = Math.max(b.y1 - h.y, 0, h.y - b.y2);
      if (Math.hypot(dx, dy) < r - 0.05) out.push({ kind: "courtyard", x: h.x, y: h.y, msg: `Mounting hole (Ø ${h.d} mm) under ${g.ref}: the screw head, washer and standoff need Ø ${+(2 * r).toFixed(1)} mm clear of parts` });
    }));
    // copper on a layer the board does not have, or a track on a plane layer (it would split the plane)
    if (on("keepout")) {
      const CU = copperOf(board);
      board.tracks.forEach(t => { const p = t.pts[0]; if (!CU.includes(t.layer)) out.push({ kind: "keepout", x: p[0], y: p[1], msg: `A track on ${t.layer}: the board has ${CU.length} layers (Board setup)` }); else if (isPlane(board, t.layer)) out.push({ kind: "keepout", x: p[0], y: p[1], msg: `A track on ${t.layer}, a ${innerOf(board, t.layer).net} plane: it cuts the plane; route it on a signal layer` }); });
      (board.zones || []).forEach(z => { if (!CU.includes(z.layer)) { const P = zonePoly(board, z); out.push({ kind: "keepout", x: P[0][0], y: P[0][1], msg: `A ${z.net} pour on ${z.layer}: the board has ${CU.length} layers (Board setup)` }); } });
    }
    // keep-out areas
    if (on("keepout")) (board.keepouts || []).forEach(k => {
      const P = k.pts, L = koLayers(k), nm = k.name ? `keep-out "${k.name}"` : "a keep-out area";
      if (k.tracks !== false) board.tracks.forEach(t => { if (!L.includes(t.layer)) return; for (let s = 0; s + 1 < t.pts.length; s++) { const sg = [t.pts[s][0], t.pts[s][1], t.pts[s + 1][0], t.pts[s + 1][1]]; if (segInPoly(sg, P, t.w / 2)) { out.push({ kind: "keepout", x: (sg[0] + sg[2]) / 2, y: (sg[1] + sg[3]) / 2, msg: `A track on ${t.layer} runs through ${nm}` }); break; } } });
      if (k.vias !== false) board.vias.forEach(v => { const r = (v.pad || R.viaPad) / 2; if (segInPoly([v.x, v.y, v.x, v.y], P, r)) out.push({ kind: "keepout", x: v.x, y: v.y, msg: `A via in ${nm}` }); });
      if (k.parts) onBoard.forEach(({ g, b }) => { if (polyHitsPoly(boxPoly(b), P)) out.push({ kind: "keepout", x: g.place.x, y: g.place.y, msg: `${g.ref} is in ${nm}` }); });
    });
    // silkscreen over pads (the maker clips it: a warning) — the reference and outlines of each part
    // (each pad's capsule and its box, worked out once: a stroke is measured only against the pads beside it)
    const caps = model.pads.map(pd => { const c = padCapsule(pd); return { s: c.s, r: c.r, x1: Math.min(c.s[0], c.s[2]) - c.r, y1: Math.min(c.s[1], c.s[3]) - c.r, x2: Math.max(c.s[0], c.s[2]) + c.r, y2: Math.max(c.s[1], c.s[3]) + c.r }; });
    const strokeNear = (c, ax, ay, bx, by, hw) => { const m = hw + BOX_EPS; return Math.min(ax, bx) - c.x2 <= m && c.x1 - Math.max(ax, bx) <= m && Math.min(ay, by) - c.y2 <= m && c.y1 - Math.max(ay, by) <= m; };
    if (on("silk")) onBoard.forEach(({ g }) => {
      const side = g.place.side || "F", hit = partSilk(g, false, board.outline, model.pads.filter(pd => !placedOff.has(pd.part))).find(op => op.pts.some((p, k) => k && model.pads.some((pd, pi) => !placedOff.has(pd.part) && (op.ref || pd.part !== g.key) && onSide(pd, side) && strokeNear(caps[pi], op.pts[k - 1][0], op.pts[k - 1][1], p[0], p[1], op.w / 2) &&
        segSeg([op.pts[k - 1][0], op.pts[k - 1][1], p[0], p[1]], caps[pi].s) < caps[pi].r + op.w / 2)));
      if (hit) out.push({ kind: "silk", x: hit.pts[0][0], y: hit.pts[0][1], msg: `${g.ref}: ${hit.ref ? "its reference" : "silkscreen"} lies over a pad (${side === "B" ? "bottom" : "top"}); the maker clips it` });
    });
    if (on("silk")) (board.texts || []).filter(t => /SilkS$/.test(t.layer)).forEach(t => {
      const st = strokeText(t.text, t.x, t.y, t.size, t.rot, t.layer[0] === "B");
      const over = st.lines.some(l => l.some((p, k) => k && model.pads.some((pd, pi) => !placedOff.has(pd.part) && onSide(pd, t.layer[0]) && strokeNear(caps[pi], l[k - 1][0], l[k - 1][1], p[0], p[1], st.w / 2) && segSeg([l[k - 1][0], l[k - 1][1], p[0], p[1]], caps[pi].s) < caps[pi].r + st.w / 2)));
      if (over) out.push({ kind: "silk", x: t.x, y: t.y, msg: `The text "${t.text}" lies over a pad; the maker clips it` });
    });
    // track ends that touch nothing (other copper, or a pour of their net)
    if (on("dangling")) {
      const inPour = new Set(); (fills || []).forEach(f => f.links.forEach(l => l.forEach(i => inPour.add(i))));
      const segAt = new Map(); items.forEach((it, i) => { if (it.kind === "track" && !segAt.has(it.ti + ":" + it.k)) segAt.set(it.ti + ":" + it.k, i); });
      board.tracks.forEach((t, ti) => {
        [t.pts[0], t.pts[t.pts.length - 1]].forEach(([x, y], end) => {
          const mine = segAt.has(ti + ":" + (end ? t.pts.length - 2 : 0)) ? segAt.get(ti + ":" + (end ? t.pts.length - 2 : 0)) : -1;
          if (inPour.has(mine)) return;
          const rr = t.w / 2 + 1e-6 + BOX_EPS;
          const touch = items.some((it, i) => boxOff(bb, i, x, y, x, y) <= rr && !(it.kind === "track" && it.ti === ti) && it.layers.includes(t.layer) && segDist(it.s[0], it.s[1], it.s[2], it.s[3], x, y) <= it.r + t.w / 2 + 1e-6);
          if (!touch) out.push({ kind: "dangling", x, y, msg: `A track end on ${t.layer} is not connected` });
        });
      });
      // a via should join copper on two layers at least (copper, or a pour of its net)
      items.forEach((v, k) => {
        if (v.kind !== "via") return;
        const on = copperOf(board).filter(L => inPour.has(k) && (fills || []).some(f => f.layer === L && f.links.some(l => l.includes(k))) ||
          items.some(it => it !== v && it.layers.includes(L) && gap(it, v) <= 1e-6));
        if (on.length < 2) out.push({ kind: "dangling", x: v.s[0], y: v.s[1], msg: on.length ? `A via joins copper on ${on[0]} only` : "A via is not connected" });
      });
    }
    valveChecks(board, model, conn, netlist, on, placedOff, onBoard, out);
    if (on("star") && board.rules.ground === "star") starCheck(board, model, conn, fills, netlist, out);
    // differential pairs' skew and length groups (board-hs.js)
    if (on("length") && root.BoardHs) root.BoardHs.drc(board, model, conn).forEach(d => out.push(d));
    // RF classes' tracks against their impedance (board-hs.js)
    if (on("impedance") && root.BoardHs) root.BoardHs.rfDrc(board, model, conn).forEach(d => out.push(d));
    if (on("pinout")) model.parts.forEach(g => { const m = g.members[0].params.model; if (PINOUT[m] && PINOUT[m][1] === "verify" && g.place) out.push({ kind: "check", x: g.place.x, y: g.place.y, msg: `${g.ref} (${m}): pinouts differ between makers — check the ${g.fp.name} pin order against your part's datasheet` }); });
    return out;
  }
  // ---------------------------------------------------------------------------
  // Teardrops: where a track meets a round pad or a via, copper widens from the track to most of
  // the pad's width over about a pad's length, so the joint survives drilling slop, heat and a
  // heavy part's leverage. One is left out where it would come closer to another net's copper
  // (or a mounting hole) than the clearance. Returns [{ layer, net, ti, pts }] (polygons).
  // ---------------------------------------------------------------------------
  function teardrops(board, conn, CR, model) {
    const out = [], items = conn.items, holes = npHoles(board, model);
    const ends = items.filter(it => (it.kind === "pad" && Math.abs(it.pad.w - it.pad.h) < 1e-6) || it.kind === "via");
    const bb = itemBoxes(items), first = new Map(); items.forEach(it => { if (it.kind === "track" && !first.has(it.ti)) first.set(it.ti, it); });
    board.tracks.forEach((t, ti) => {
      const tr = first.get(ti); if (!tr || t.pts.length < 2) return;
      const net = tr.net;
      [0, t.pts.length - 1].forEach(k => {
        const P = t.pts[k], Q = t.pts[k ? k - 1 : 1];
        const at = ends.find(e => e.layers.includes(t.layer) && Math.hypot(e.s[0] - P[0], e.s[1] - P[1]) < 1e-3); if (!at) return;
        const rp = at.r, w = t.w, Ls = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
        const wp = Math.min(2 * rp * 0.8, Math.max(w, 2 * rp - 0.2)), L = Math.min(rp + 2 * rp * 0.9, Ls * 0.7);
        if (wp <= w * 1.15 || L <= rp + 0.3) return;
        const ux = (Q[0] - P[0]) / Ls, uy = (Q[1] - P[1]) / Ls, nx = -uy, ny = ux, d0 = Math.sqrt(Math.max(0, rp * rp - wp * wp / 4));
        const pt = (a, b) => [+(P[0] + ux * a + nx * b).toFixed(4), +(P[1] + uy * a + ny * b).toFixed(4)];
        // the sides: from the pad's edge curving in to the track's edges (a quadratic Bézier each)
        const side = sg => { const res = []; for (let q = 0; q <= 6; q++) { const u = q / 6, a = (1 - u) * (1 - u) * d0 + 2 * u * (1 - u) * (d0 + (L - d0) * 0.35) + u * u * L, b = (1 - u) * (1 - u) * wp / 2 + 2 * u * (1 - u) * w / 2 + u * u * w / 2; res.push(pt(a, sg * b)); } return res; };
        const left = side(1), right = side(-1).reverse(), poly = [pt(0, 0)].concat(left, right);
        // keep the clearance to every other net's copper and to the mounting holes
        const edges = poly.map((a, i) => [a[0], a[1], poly[(i + 1) % poly.length][0], poly[(i + 1) % poly.length][1]]);
        let px1 = Infinity, py1 = Infinity, px2 = -Infinity, py2 = -Infinity;
        poly.forEach(q => { if (q[0] < px1) px1 = q[0]; if (q[0] > px2) px2 = q[0]; if (q[1] < py1) py1 = q[1]; if (q[1] > py2) py2 = q[1]; });
        const bad = items.some((it, i) => {
          if (it.net === net && net !== null && net !== "short") return false;
          if (it === at || it === tr || !it.layers.includes(t.layer)) return false;
          const need = CR ? CR.need(net, it.net).c : board.rules.clearance;
          if (boxOff(bb, i, px1, py1, px2, py2) > need + BOX_EPS) return false;   // nowhere near the teardrop
          return edges.some(e => segItem(e, it) < need - 1e-6);
        }) || holes.some(h => edges.some(e => segDist(e[0], e[1], e[2], e[3], h.x, h.y) - h.d / 2 < (CR ? CR.toChassis(net).c : board.rules.clearance) - 1e-6));
        if (!bad) out.push({ layer: t.layer, net, ti, pts: poly });
      });
    });
    return out;
  }

  // ---------------------------------------------------------------------------
  // Star grounding. Every part with a pad on GND belongs to a ground return: Supply (sources,
  // rectifiers, reservoir and filter capacitors, bleeders), Output (power valves, the output
  // transformer's secondary, the speaker), Input (the input jack), or the stage of the small-signal
  // valve it serves (V1: its cathode resistor and bypass, its grid leak), else Signal. The board
  // part's ground field overrides it. Each return joins its own pads and runs to the star point
  // XG1 alone; copper joining two returns anywhere but there is reported.
  // ---------------------------------------------------------------------------
  const SUPPLY_TYPES = new Set(["vdc", "ptx", "ptx_cat", "htx", "sovtx", "mains", "diode", "bridge", "inductor"]), OUTPUT_TYPES = new Set(["opt_se", "opt_cat", "opt_pp", "speaker"]);
  const RETURNS = ["Supply", "Output", "Input", "Signal"];
  function groundGroups(board, model, netlist) {
    const L = root.CadLib, out = { star: null, groupOf: new Map(), byPart: new Map() };
    if (!netlist || !model) return out;
    const gnd = 0, volts = netlist.volts || {}, on = new Map(), refOf = {};
    model.parts.forEach(g => g.members.forEach(m => { refOf[m.id] = g; }));
    (netlist.parts || []).forEach(p => p.pins.forEach(q => { if (q.net === undefined || q.net === null) return; if (!on.has(q.net)) on.set(q.net, []); on.get(q.net).push({ p, pin: q.id }); }));
    const cat = p => { const t = p.type === "tube" && L && L.tubeByName ? L.tubeByName(p.params && p.params.tube) : null; return t ? t.category || "" : ""; };
    const supplyNet = n => { const l = on.get(n) || []; return l.some(e => SUPPLY_TYPES.has(e.p.type) || (e.p.type === "tube" && cat(e.p) === "rectifier")) ||
      (!l.some(e => e.p.type === "tube") && l.some(e => e.p.type === "electrolytic" && e.pin === "+") && Math.abs(volts[n] || 0) >= 60); };
    const stageOf = e => { const c = cat(e.p); return c === "rectifier" ? "Supply" : c === "power" ? "Output" : (refOf[e.p.id] || {}).ref || "Signal"; };
    function classify(g) {
      if (g.type === "star" || g.type === "heater") return null;
      if (SUPPLY_TYPES.has(g.type)) return "Supply";
      if (OUTPUT_TYPES.has(g.type)) return "Output";
      if (g.type === "siggen") return "Input";
      if (g.type === "tube") return stageOf({ p: g.members[0] });
      const start = [...new Set(g.members.flatMap(m => m.pins.map(q => q.net)).filter(n => n !== gnd && n !== undefined && n !== null))];
      if (start.some(supplyNet)) return "Supply";
      // the nearest valve electrode, input or output through resistors and capacitors (not through GND or a rail)
      const seen = new Set(start); let front = start;
      for (let depth = 0; depth < 3 && front.length; depth++) {
        let hit = null; const next = [];
        front.forEach(n => (on.get(n) || []).forEach(e => {
          if (hit) return;
          if (e.p.type === "tube" && PIN_RANK[e.pin] !== undefined) hit = stageOf(e);
          else if (e.p.type === "siggen") hit = "Input";
          else if (OUTPUT_TYPES.has(e.p.type)) hit = "Output";
          else if (["resistor", "capacitor", "electrolytic", "pot"].includes(e.p.type) && !g.members.includes(e.p)) e.p.pins.forEach(q => { if (q.net !== gnd && !seen.has(q.net) && !supplyNet(q.net)) { seen.add(q.net); next.push(q.net); } });
        }));
        if (hit) return hit;
        front = next;
      }
      return "Signal";
    }
    model.parts.forEach(g => {
      const pads = model.pads.filter(p => p.part === g.key && p.net === gnd);
      if (g.type === "star") { out.star = pads[0] || null; return; }
      if (!pads.length) return;
      const auto = classify(g), set = board.parts[g.key] && board.parts[g.key].ground, grp = set || auto || "Signal";
      out.byPart.set(g.key, { group: grp, auto: auto || "Signal", manual: !!set });
      pads.forEach(p => out.groupOf.set(p, grp));
    });
    return out;
  }
  // ground copper that joins two returns away from the star point
  function starCheck(board, model, conn, fills, netlist, out) {
    const gg = groundGroups(board, model, netlist); if (!gg.star) return;
    const items = conn.items, n = items.length, si = model.pads.indexOf(gg.star), par = items.map((_, i) => i);
    const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const g0 = items.map((it, i) => i !== si && it.net === 0);
    for (let i = 0; i < n; i++) if (g0[i]) for (let j = i + 1; j < n; j++) {
      if (!g0[j]) continue; const a = items[i], b = items[j];
      if (a.kind === "pad" && b.kind === "pad") continue;
      if (shareLayer(a, b) && gap(a, b) <= 1e-6) par[find(i)] = find(j);
    }
    (fills || []).forEach(f => f.links.forEach(list => { const l = list.filter(i => i < n && g0[i]); l.forEach(i => { par[find(i)] = find(l[0]); }); }));
    const comp = new Map();
    model.pads.forEach((p, i) => { if (!g0[i]) return; const g = gg.groupOf.get(p); if (!g) return; const r = find(i); if (!comp.has(r)) comp.set(r, new Map()); const m = comp.get(r); if (!m.has(g)) m.set(g, p); });
    comp.forEach((m, r) => {
      if (m.size < 2) return;
      const gs = [...m.keys()], at = items.findIndex((it, i) => g0[i] && find(i) === r && it.kind !== "pad"), it = at >= 0 ? items[at] : null, p = m.get(gs[0]);
      out.push({ kind: "star", x: it ? (it.s[0] + it.s[2]) / 2 : p.x, y: it ? (it.s[1] + it.s[3]) / 2 : p.y,
        msg: `Ground returns ${gs.slice(0, -1).join(", ")} and ${gs[gs.length - 1]} share copper away from the star point ${gg.star.ref}: ${gs.includes("Supply") ? "the reservoir's charging pulses" : "one return's current"} then flows through the other's ground and hums; run each return to ${gg.star.ref} on its own` });
    });
  }

  // ---------------------------------------------------------------------------
  // Valve layout checks: what makes a valve board hum, oscillate, cook its capacitors or crack
  //  stopper: a grid stopper far from its grid pin (the track before it picks up and oscillates)
  //  coupling: a grid track running alongside an anode or heater track (feedback, hum)
  //  heat: an electrolytic close to a power valve, a rectifier or a resistor dissipating hotWatts or more
  //  support: a board-mounted valve socket with no mounting hole near it (pulling a valve flexes the board)
  // ---------------------------------------------------------------------------
  // a part that runs hot: a power valve, a rectifier, a resistor dissipating hotWatts or more (from the simulation)
  function hotWhy(g, netlist, R) {
    const L = root.CadLib, volts = (netlist && netlist.volts) || {};
    const t = g.type === "tube" && L && L.tubeByName ? L.tubeByName(g.members[0].params.tube) : null;
    if (t && (/power|rectifier/i.test(t.category || "") || (+t.paMax || 0) >= 5)) return `${g.ref} (${g.members[0].params.tube}) runs hot`;
    if (g.type === "resistor") {
      const V = n => (volts[n] !== undefined ? volts[n] : n === 0 ? 0 : undefined);   // GND is 0 V
      const p = g.members[0], [a, c] = p.pins, va = a && V(a.net), vc = c && V(c.net), i = Math.abs((a && a.i) || (c && c.i) || 0);
      const w = va !== undefined && vc !== undefined ? Math.abs(va - vc) * i : 0;
      if (w >= (R.hotWatts > 0 ? R.hotWatts : 1)) return `${g.ref} dissipates ${w.toFixed(1)} W`;
    }
    return null;
  }
  const GRID_PINS = new Set(["G", "G1"]), ANODE_PINS = new Set(["A", "A1", "A2"]);
  function valveChecks(board, model, conn, netlist, on, placedOff, onBoard, out) {
    const L = root.CadLib, R = board.rules, byId = {}, names = model.names, nm = n => names[n] || String(n);
    if (!netlist || !L) return;
    (netlist.parts || []).forEach(p => { byId[p.id] = p; });
    const role = (pad, set) => pad.pins.some(c => byId[c.comp] && byId[c.comp].type === "tube" && set.has(c.pin));
    const live = model.pads.filter(p => !placedOff.has(p.part)), partOf = {}; model.parts.forEach(g => { partOf[g.key] = g; });
    const gridPads = live.filter(p => p.net !== null && role(p, GRID_PINS)), anodePads = live.filter(p => p.net !== null && role(p, ANODE_PINS));
    const anodeNets = new Map(); anodePads.forEach(p => { if (!anodeNets.has(p.net)) anodeNets.set(p.net, `the anode of ${p.ref} (pin ${p.num})`); });
    // grid stoppers: the grid net holds the grid pin(s) and one resistor, nothing else
    if (on("stopper")) gridPads.forEach(gp => {
      // (the valve's own other pins count too: an anode of the other section direct-coupled to this grid is no stopper)
      const others = model.pads.filter(p => p.net === gp.net && p !== gp && !role(p, GRID_PINS));
      const res = [...new Set(others.map(p => p.part))];
      if (res.length !== 1 || !partOf[res[0]] || partOf[res[0]].type !== "resistor" || isOffboard(partOf[res[0]]) || placedOff.has(res[0]) || isOffboard(partOf[gp.part])) return;
      // (measured past the socket's own body: a pin deep inside a big octal socket is that far from anything outside it)
      const rp = others[0], d = Math.hypot(rp.x - gp.x, rp.y - gp.y), sb = partBox(partOf[gp.part]);
      const inset = Math.max(0, Math.min(gp.x - sb.x1, sb.x2 - gp.x, gp.y - sb.y1, sb.y2 - gp.y)), max = (R.stopperMax || 10) + inset;
      if (d > max + 1e-6) out.push({ kind: "stopper", x: rp.x, y: rp.y, msg: `${rp.ref} is the grid stopper of ${gp.ref} (pin ${gp.num}) but sits ${d.toFixed(0)} mm from it: put it right at the socket (≤ ${R.stopperMax || 10} mm from its edge, ${max.toFixed(0)} mm from the pin), or the track before it can pick up and oscillate` });
    });
    // grid tracks alongside anode or heater tracks
    if (on("coupling")) {
      const victims = new Map(); gridPads.forEach(p => { if (!anodeNets.has(p.net) && names[p.net] !== "GND" && !victims.has(p.net)) victims.set(p.net, `grid of ${p.ref} (pin ${p.num})`); });
      const aggr = new Map(anodeNets); Object.entries(names).forEach(([n, t]) => { if (isHeaterNet(t)) aggr.set(netKey(n), "the heater wiring"); });
      const tr = conn.items.filter(it => it.kind === "track" && it.net !== null && it.net !== "short");
      const vs = tr.filter(it => victims.has(it.net)), as = tr.filter(it => aggr.has(it.net)), lim = R.couplingGap > 0 ? R.couplingGap : 2, acc = new Map();
      vs.forEach(v => {
        const [x1, y1, x2, y2] = v.s, lv = Math.hypot(x2 - x1, y2 - y1); if (lv < 1e-6) return;
        const ux = (x2 - x1) / lv, uy = (y2 - y1) / lv;
        as.forEach(a => {
          if (a.net === v.net) return;
          const [ax1, ay1, ax2, ay2] = a.s, la = Math.hypot(ax2 - ax1, ay2 - ay1); if (la < 1e-6) return;
          if (Math.abs(ux * (ay2 - ay1) - uy * (ax2 - ax1)) / la > 0.26) return;          // more than 15° apart: crossing, not running alongside
          const t1 = (ax1 - x1) * ux + (ay1 - y1) * uy, t2 = (ax2 - x1) * ux + (ay2 - y1) * uy;
          const ov = Math.min(lv, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2)); if (ov <= 0) return;
          const d1 = Math.abs((ax1 - x1) * uy - (ay1 - y1) * ux), d2 = Math.abs((ax2 - x1) * uy - (ay2 - y1) * ux), gap = (d1 + d2) / 2 - v.r - a.r;
          if (gap > lim) return;
          const k = v.net + "|" + a.net, r = acc.get(k) || { v: v.net, a: a.net, len: 0, gap: Infinity, x: 0, y: 0, cross: v.layers[0] !== a.layers[0] };
          r.len += ov; if (gap < r.gap) { r.gap = gap; const t = Math.max(0, Math.min(t1, t2)) + ov / 2; r.x = x1 + ux * t; r.y = y1 + uy * t; }
          acc.set(k, r);
        });
      });
      acc.forEach(r => {
        if (r.len < (R.couplingLen > 0 ? R.couplingLen : 10)) return;
        const what = aggr.get(r.a), heater = what === "the heater wiring";
        out.push({ kind: "coupling", x: r.x, y: r.y, msg: `${nm(r.v)} (${victims.get(r.v)}) runs ${r.len.toFixed(0)} mm alongside ${nm(r.a)} (${what})${r.cross ? " on the other side of the board" : ""}, ${Math.max(0, r.gap).toFixed(1)} mm apart: ${heater ? "it will pick up hum" : "the coupling can make the amplifier oscillate"}; move them apart or cross at right angles` });
      });
    }
    // heat: electrolytics near hot parts
    if (on("heat")) {
      const hot = [];
      onBoard.forEach(({ g, b }) => { const why = hotWhy(g, netlist, R); if (why) hot.push({ g, b, why }); });
      const lim = R.heatGap > 0 ? R.heatGap : 10;
      onBoard.filter(({ g }) => g.type === "electrolytic").forEach(({ g, b }) => {
        let worst = null;
        hot.forEach(h => { const dx = Math.max(0, h.b.x1 - b.x2, b.x1 - h.b.x2), dy = Math.max(0, h.b.y1 - b.y2, b.y1 - h.b.y2), d = Math.hypot(dx, dy); if (d < lim && (!worst || d < worst.d)) worst = { d, h }; });
        if (worst) out.push({ kind: "heat", x: g.place.x, y: g.place.y, msg: `${g.ref} (electrolytic) is ${worst.d.toFixed(0)} mm from ${worst.h.g.ref}: ${worst.h.why}, and every 10 °C halves a capacitor's life; keep ≥ ${lim} mm` });
      });
    }
    // socket support
    if (on("support")) onBoard.forEach(({ g }) => {
      if (g.type !== "tube" || !/^SOCKET-/.test(g.fp.name)) return;
      const lim = R.socketHole > 0 ? R.socketHole : 40, d = Math.min(Infinity, ...(board.holes || []).map(h => Math.hypot(h.x - g.place.x, h.y - g.place.y)));
      if (d > lim) out.push({ kind: "support", x: g.place.x, y: g.place.y, msg: `${g.ref}: no mounting hole within ${lim} mm of its socket${isFinite(d) ? ` (the nearest is ${d.toFixed(0)} mm away)` : ""}; pulling a valve flexes the board and cracks joints: add a hole and standoff near it` });
    });
  }
  const fmtA = I => (Math.abs(I) >= 1 ? `${Math.abs(I).toFixed(2)} A` : `${(Math.abs(I) * 1000).toPrecision(3)} mA`);
  /** Each net with its class (manual or automatic), voltage, width and clearance — for the rules window */
  function netTable(board, model, hv, volts) {
    const R = board.rules, nets = [...new Set(model.pads.filter(p => p.net !== null).map(p => p.net))];
    return nets.map(n => { const name = model.names[n] || String(n), r = netRule(n, model.names, hv, R);
      return { net: n, name, cls: r.cls, manual: classNames(R).includes((R.netClass || {})[name]), volts: volts && volts[n] !== undefined ? volts[n] : null, track: r.track, clearance: r.clearance, own: r.own, pads: model.pads.filter(p => p.net === n).length }; })
      .sort((a, b) => Math.abs(b.volts || 0) - Math.abs(a.volts || 0) || a.name.localeCompare(b.name));
  }
  const label = it => (it.kind === "pad" ? `${it.pad.ref}-${it.pad.num}` : it.kind === "via" ? "via" : it.kind === "hole" ? "plated hole" : `track (${it.layers[0]})`);
  function nearest(a, b) {
    let best = null;
    const tryP = (px, py, s) => { const dx = s[2] - s[0], dy = s[3] - s[1], l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((px - s[0]) * dx + (py - s[1]) * dy) / l2)) : 0, qx = s[0] + t * dx, qy = s[1] + t * dy, d = Math.hypot(px - qx, py - qy); if (!best || d < best.d) best = { d, x: (px + qx) / 2, y: (py + qy) / 2 }; };
    tryP(a[0], a[1], b); tryP(a[2], a[3], b); tryP(b[0], b[1], a); tryP(b[2], b[3], a);
    return [best.x, best.y];
  }

  /** Place the given parts on the board where they sit in the schematic: the schematic's extent is
      mapped onto the board (3 mm in from the edges), so the signal runs across the board as it runs
      across the sheet. Big parts go first; each takes the free spot nearest its target (1 mm
      between courtyards, clear of the parts already on the board). Without schematic positions,
      rows by reference. Returns how many did not fit. */
  function arrange(board, mdl, keys, netlist) {
    const want = new Set(keys), o = board.outline, m = 3, gapM = 1, heat = board.rules.heatGap > 0 ? board.rules.heatGap : 10;
    // electrolytics keep the heat check's distance from hot parts from the start
    const kind = g => (g.type === "electrolytic" ? "cap" : hotWhy(g, netlist, board.rules) ? "hot" : "");
    const posOf = g => { const ms = g.members.filter(x => Number.isFinite(x.x) && Number.isFinite(x.y)); return ms.length ? [ms.reduce((s, x) => s + x.x, 0) / ms.length, ms.reduce((s, x) => s + x.y, 0) / ms.length] : null; };
    const sel = mdl.parts.filter(p => want.has(p.key) && p.fp);
    if (!sel.some(posOf)) return arrangeRows(board, mdl, keys);
    const rel = g => { const bp = board.parts[g.key], pts = [[g.fp.box[0], g.fp.box[1]], [g.fp.box[2], g.fp.box[3]], [g.fp.box[0], g.fp.box[3]], [g.fp.box[2], g.fp.box[1]]].map(q => place(q, { ...bp, x: 0, y: 0 }));
      return { x1: Math.min(...pts.map(q => q[0])), y1: Math.min(...pts.map(q => q[1])), x2: Math.max(...pts.map(q => q[0])), y2: Math.max(...pts.map(q => q[1])) }; };
    // the schematic's extent, from every part that has a place there
    const all = mdl.parts.map(posOf).filter(Boolean), X = all.map(p => p[0]), Y = all.map(p => p[1]);
    const sx1 = Math.min(...X), sx2 = Math.max(...X), sy1 = Math.min(...Y), sy2 = Math.max(...Y);
    const map = ([x, y]) => [m + (sx2 > sx1 ? (x - sx1) / (sx2 - sx1) : 0.5) * (o.w - 2 * m), m + (sy2 > sy1 ? (y - sy1) / (sy2 - sy1) : 0.5) * (o.h - 2 * m)];
    const taken = mdl.parts.filter(g => !want.has(g.key) && g.place && g.fp && g.place.x >= 0 && g.place.x <= o.w && g.place.y >= 0 && g.place.y <= o.h).map(g => ({ ...partBox(g), k: kind(g) }));
    const free = (b, k) => b.x1 >= 0.5 && b.y1 >= 0.5 && b.x2 <= o.w - 0.5 && b.y2 <= o.h - 0.5 && !taken.some(t => {
      const gp = (k === "cap" && t.k === "hot") || (k === "hot" && t.k === "cap") ? heat + 0.5 : gapM;
      return b.x1 < t.x2 + gp && b.x2 > t.x1 - gp && b.y1 < t.y2 + gp && b.y2 > t.y1 - gp;
    });
    const area = g => { const r = rel(g); return (r.x2 - r.x1) * (r.y2 - r.y1); };
    let left = 0;
    sel.sort((a, b) => area(b) - area(a) || a.ref.localeCompare(b.ref, undefined, { numeric: true })).forEach(g => {
      // the board's own parts (heater supply, star point) have no place in the schematic: top left
      const k = kind(g), r = rel(g), P = posOf(g), [tx, ty] = P ? map(P) : [m + (r.x2 - r.x1) / 2, m + (r.y2 - r.y1) / 2], cx = (r.x1 + r.x2) / 2, cy = (r.y1 + r.y2) / 2, step = 1.27, rings = Math.ceil(Math.max(o.w, o.h) / step);
      let spot = null;
      for (let ring = 0; ring <= rings && !spot; ring++) {
        // the ring steps out from the target, nearest first
        const cand = [];
        for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) if (Math.max(Math.abs(i), Math.abs(j)) === ring) cand.push([i, j]);
        cand.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
        for (const [i, j] of cand) {
          const x = snap(tx - cx + i * step, 1.27), y = snap(ty - cy + j * step, 1.27), b = { x1: x + r.x1, y1: y + r.y1, x2: x + r.x2, y2: y + r.y2 };
          if (free(b, k)) { spot = { x, y, b }; break; }
        }
      }
      if (!spot) { left++; return; }
      board.parts[g.key].x = spot.x; board.parts[g.key].y = spot.y; taken.push({ ...spot.b, k });
    });
    return left;
  }
  /** Rows inside the outline (a starting point for placement, not an optimiser): left to right by
      reference, a 3 mm gap, the next row when one is full */
  function arrangeRows(board, mdl, keys) {
    const want = new Set(keys), g = 3, o = board.outline;
    let x = g, y = g, rowH = 0, left = 0;
    mdl.parts.filter(p => want.has(p.key) && p.fp).forEach(p => {
      const bp = board.parts[p.key], pts = [[p.fp.box[0], p.fp.box[1]], [p.fp.box[2], p.fp.box[3]], [p.fp.box[0], p.fp.box[3]], [p.fp.box[2], p.fp.box[1]]].map(q => place(q, { ...bp, x: 0, y: 0 }));
      const bx1 = Math.min(...pts.map(q => q[0])), by1 = Math.min(...pts.map(q => q[1])), w = Math.max(...pts.map(q => q[0])) - bx1, h = Math.max(...pts.map(q => q[1])) - by1;
      if (x + w > o.w - g && x > g) { x = g; y += rowH + g; rowH = 0; }
      if (y + h > o.h - g) { left++; return; }
      bp.x = snap(x - bx1, 1.27); bp.y = snap(y - by1, 1.27);
      x += w + g; rowH = Math.max(rowH, h);
    });
    return left;          // parts that did not fit
  }

  /** Nets that carry high voltage (the DC level of the node above the limit in the simulation) */
  function hvNets(netVolts, limit) {
    const s = new Set(); Object.entries(netVolts || {}).forEach(([n, v]) => { if (Math.abs(v) > (limit || 60)) s.add(isNaN(+n) ? n : +n); }); return s;
  }
  const netKey = n => (isNaN(+n) ? n : +n);

  // ---------------------------------------------------------------------------
  // Heaters and internal shields. The schematic draws a valve's anode, grids and cathode only;
  // on the board its heater pins need copper too. withHeaters gives every indirectly heated valve
  // heater pins on heater nets, one pair per heater voltage (HTR6.3_A / HTR6.3_B), fed from a
  // heater-supply connector (XH1…) that carries the sum of the currents; a heater joined to its
  // cathode (GZ34, 6Ts13P) gets its own winding from its own connector. Internal shields (pin "S")
  // go to GND. Directly heated valves are left alone: their filament is the cathode.
  // ---------------------------------------------------------------------------
  function withHeaters(netlist, R) {
    const L = root.CadLib;
    if (!netlist || !L || !L.tubeByName) return netlist;
    const heaters = !R || R.heaters !== false, shields = !R || R.shields !== false, series = !!(R && R.heater126), star = !!(R && R.ground === "star");
    if (!heaters && !shields && !star) return netlist;
    const parts = (netlist.parts || []).map(p => ({ ...p, pins: p.pins.slice() })), volts = { ...(netlist.volts || {}) }, names = { ...(netlist.names || {}) };
    const groups = new Map(), done = new Set(), hasGnd = names[0] === "GND";
    const fmtV = v => String(+(+v).toFixed(2));
    // a valve whose heater is drawn (a KiCad sheet's heater unit, V1.H) is wired as drawn
    const drawn = new Set(parts.filter(p => p.type === "kicad").map(p => { const lab = String(p.label || "").trim(), dot = lab.lastIndexOf("."); return dot > 0 ? lab.slice(0, dot) : lab; }));
    const group = (key, name, v, a, b) => { if (!groups.has(key)) groups.set(key, { key, name, v, a, b, i: 0, tubes: [], hv: 0 }); return groups.get(key); };
    parts.forEach(p => {
      if (p.type !== "tube") return;
      const lab = String(p.label || "").trim(), dot = lab.lastIndexOf("."), base = dot > 0 ? lab.slice(0, dot) : lab, id = base || p.id;
      if (done.has(id)) return; done.add(id);
      if (drawn.has(id)) return;
      const t = L.tubeByName(p.params && p.params.tube); if (!t || !t.pinout) return;
      const po = t.pinout, pins = f => po.filter(f).map(q => String(q.pin));
      if (shields && hasGnd) { const s = pins(q => q.sym === "S"); if (s.length) p.pins.push({ id: "S", name: "internal shield", net: 0, pads: s.join(",") }); }
      if (!heaters || t.directlyHeated) return;
      const hp = po.filter(q => q.isHeater && !q.isCathode), tie = po.filter(q => q.isHeater && q.isCathode);
      const vh = +t.vh || 6.3, ih = +t.ih || 0, raise = Math.abs(+(p.params || {}).heaterV || 0) ? +(p.params || {}).heaterV : 0;
      let g, ia = [], ib = [], I = ih, links = null;
      if (tie.length) {
        // the heater returns through the cathode: a winding of its own at the cathode's potential
        const k = (p.pins.find(q => q.id === "K") || {}).net;
        if (k === undefined || !hp.length) return;
        g = group("t:" + id, `HTR-${id}`, vh, "h:" + id + ":a", k);
        ia = hp.map(q => String(q.pin));
      } else if (hp.some(q => q.sym === "CT")) {
        // 12AX7 family: pins 4 and 5 joined against 9 for 6.3 V, or 4 to 5 for 12.6 V
        const h1 = pins(q => q.sym === "H1"), h2 = pins(q => q.sym === "H2"), ct = pins(q => q.sym === "CT");
        if (series) { ia = h1; ib = h2; I = ih; } else { ia = h1.concat(h2); ib = ct; I = 2 * ih; }
      } else if (hp.length === 4) {
        // a heater in two halves (6S33S: 1-2 and 6-7): in parallel at half the voltage, or in series with a link
        const h = hp.map(q => String(q.pin));
        if (series) { ia = [h[0]]; ib = [h[3]]; links = [h[1], h[2]]; I = ih; } else { ia = [h[0], h[2]]; ib = [h[1], h[3]]; I = 2 * ih; }
      } else if (hp.length >= 2) { ia = [String(hp[0].pin)]; ib = hp.slice(1).map(q => String(q.pin)); }
      else return;
      if (!g) {
        const v = (hp.some(q => q.sym === "CT") || hp.length === 4) ? (series ? vh : vh / 2) : vh, k = fmtV(v) + (raise ? "@" + raise : "");
        g = group("v:" + k, `HTR${fmtV(v)}${raise ? "_" + Math.round(raise) + "V" : ""}`, v, `h:${k}:a`, `h:${k}:b`);
      }
      g.i += I; g.tubes.push(id); if (raise) g.hv = raise;
      p.pins.push({ id: "HA", name: "heater", net: g.a, i: I, pads: ia.join(",") });
      if (ib.length) p.pins.push({ id: "HB", name: "heater", net: g.b, i: I, pads: ib.join(",") });
      if (links) { const n = "h:link:" + id; names[n] = `HTR-${id}-LINK`; p.pins.push({ id: "HL", name: "heater link", net: n, i: I, pads: links.join(",") }); }
    });
    // the shared supplies are numbered first (XH1 stays the 6.3 V one), the windings of their own after
    let k = 0;
    [...groups.values()].sort((a, b) => (typeof a.b !== "string") - (typeof b.b !== "string")).forEach(g => {
      const own = typeof g.b !== "string";      // the cathode net is the schematic's
      names[g.a] = own ? g.name : g.name + "_A"; if (!own) names[g.b] = g.name + "_B";
      const v = own ? (volts[g.b] !== undefined ? volts[g.b] : 0) : g.hv;
      volts[g.a] = v; if (!own) volts[g.b] = v;
      const I = +g.i.toPrecision(4);
      parts.push({ id: "heater:" + g.key, type: "heater", label: `XH${++k}`, params: { v: g.v, i: I, tubes: g.tubes },
        pins: [{ id: "1", name: "~", net: g.a, i: I }, { id: "2", name: "~", net: g.b, i: I }] });
    });
    // star grounding: every ground return meets at one terminal, XG1
    if (star && hasGnd) parts.push({ id: "star:gnd", type: "star", label: "XG1", params: {}, pins: [{ id: "1", name: "GND", net: 0 }] });
    const ranges = netlist.ranges ? { ...netlist.ranges } : undefined;
    return { ...netlist, parts, names, volts, ranges };
  }
  const isHeaterNet = name => /^HTR/.test(name || "");

  // ---------------------------------------------------------------------------
  // Clearance by voltage: IPC-2221B table 6-1 (mm) between two conductors, by the largest
  // voltage between them. Columns: up to 15, 30, 50, 100, 150, 170, 250, 300, 500 V, then mm per
  // volt above 500. B2: outer layer, uncoated, up to 3050 m; B4: outer layer under a permanent
  // polymer coating; A6: outer layer of an assembly with conformal coating.
  // ---------------------------------------------------------------------------
  const IPC_V = [15, 30, 50, 100, 150, 170, 250, 300, 500];
  const IPC = {
    B2: [0.1, 0.1, 0.6, 0.6, 0.6, 1.25, 1.25, 1.25, 2.5, 0.005],
    B4: [0.05, 0.05, 0.13, 0.13, 0.4, 0.4, 0.4, 0.4, 0.8, 0.00305],
    A6: [0.13, 0.25, 0.4, 0.5, 0.8, 0.8, 0.8, 0.8, 1.5, 0.00305]
  };
  function ipcClearance(V, table) {
    const t = IPC[table]; if (!t) return 0;
    const a = Math.abs(V || 0);
    for (let k = 0; k < IPC_V.length; k++) if (a <= IPC_V[k]) return t[k];
    return +(t[8] + (a - 500) * t[9]).toFixed(3);
  }
  // The voltage range of every net: the DC level, the swing in the simulation (netlist.ranges, from
  // the CAD's transient), and for an output transformer's anode ends the swing at full drive: an
  // inductive load takes the anode up to about twice its DC level
  const OPT_ENDS = { opt_se: ["P2"], opt_cat: ["P2"], opt_pp: ["P1", "P2", "U1", "U2"] };
  function netRanges(netlist) {
    const out = {}, put = (n, lo, hi, why) => { const r = out[n] || (out[n] = { lo: Infinity, hi: -Infinity, why: "" }); if (lo < r.lo) r.lo = lo; if (hi > r.hi) { r.hi = hi; if (why) r.why = why; } };
    if (!netlist) return out;
    Object.entries(netlist.volts || {}).forEach(([n, v]) => put(netKey(n), v, v));
    Object.entries(netlist.ranges || {}).forEach(([n, r]) => { if (Array.isArray(r)) put(netKey(n), r[0], r[1], "signal"); });
    (netlist.parts || []).forEach(p => (OPT_ENDS[p.type] || []).forEach(id => {
      const q = p.pins.find(x => x.id === id), v = q && (netlist.volts || {})[q.net];
      if (v > 0) put(q.net, 0, 2 * v, "inductive");
    }));
    out[0] = out[0] || { lo: 0, hi: 0, why: "" };
    return out;
  }
  /** The clearance two nets need. The base: a net's own clearance when either has one set (the
      larger of the two nets'), else the class-to-class matrix's entry for their classes, else the
      larger of their classes' clearances. Items given (conn items) and lying in a rule area: the
      area's clearance is the base (the largest, when in several). With a voltage table chosen,
      IPC-2221B for the largest voltage between them is the floor. Returns { c, v, ipc, area } */
  function clearanceRules(board, model, hv, netlist) {
    const R = board.rules, names = (model && model.names) || {}, ranges = netRanges(netlist), table = R.ipc === undefined ? "B2" : R.ipc;
    const nr = n => netRule(n, names, hv, R), M = R.matrix || {}, areas = ruleAreas(board).filter(k => k.rule.clearance > 0);
    const span = n => (n === null || n === undefined || n === "short" ? null : ranges[n] || null);
    const between = (a, b) => {
      const ra = span(a), rb = span(b);
      if (!ra && !rb) return 0;
      const A = ra || { lo: 0, hi: 0 }, Bq = rb || { lo: 0, hi: 0 };
      if (a === b) return 0;
      return Math.max(Math.abs(A.hi - Bq.lo), Math.abs(Bq.hi - A.lo));
    };
    const memo = new Map();
    function baseOf(a, b) {
      const ra = nr(a), rb = nr(b);
      // the two nets of a differential pair keep the pair's gap between them (closer than the class may allow)
      if (ra.pair && ra.pair.gap > 0 && ra.pair.partner === names[b]) return ra.pair.gap;
      if ((ra.own && ra.own.clearance > 0) || (rb.own && rb.own.clearance > 0)) return Math.max(ra.clearance, rb.clearance);
      const m = M[pairKey(ra.cls, rb.cls)];
      return m > 0 ? m : Math.max(ra.clearance, rb.clearance);
    }
    function need(a, b, ia, ib) {
      if (areas.length && (ia || ib)) {
        const inA = areas.filter(k => [ia, ib].some(it => it && it.s && koLayers(k).some(l => !it.layers || it.layers.includes(l)) && segInPoly(it.s, k.pts, it.r || 0)));
        if (inA.length) {
          const r0 = need(a, b), base = Math.max(...inA.map(k => +k.rule.clearance)), ic = table && table !== "off" ? ipcClearance(r0.v, table) : 0;
          return { ...r0, c: Math.max(base, ic), ipc: ic > base + 1e-9, area: inA[0].name || "rule area" };
        }
      }
      const k = a + "|" + b; if (memo.has(k)) return memo.get(k);
      const base = baseOf(a, b), v = between(a, b), ic = table && table !== "off" ? ipcClearance(v, table) : 0;
      const r = { c: Math.max(base, ic), v, ipc: ic > base + 1e-9, why: (span(a) || {}).why || (span(b) || {}).why || "" };
      memo.set(k, r); memo.set(b + "|" + a, r); return r;
    }
    // a mounting hole: its screw, standoff and the chassis are at 0 V
    const toChassis = n => need(n, 0);
    return { need, toChassis, ranges, table };
  }

  root.BoardCore = { MAX_BOARD, leftOut, socketFor, NECK_LEN, neckWidths, neckPad, heatsinkOf, sinkBox, canLift, liftOf, itemBoxes, boxSep, segWithin, registerFootprints, isCustom, gcFlange: flangeOutline, gcBoard, segBox, segItem, itemGap: gap, canStand, axialStand, mountedName, partFootprint, socketPads, underSocket, holeRing, npHoles, padCapsule, hotWhy, boxPoly, FPDATA: { BRIDGE_PINS, FUSES, AXIAL, BOX, ECAP_AXIAL, SNAPIN, POTS, SOCKETS, EI, XF, CHIPS, SMD_DIODES, SMD_ECAP, TABBED }, currentWidth, netCurrents, fmtA, partBox, partSilk, segInPoly, polyHitsPoly, koLayers, entryGap, anchoredOk, RES, GLYPHS, strokeText, fillZones, zonePoly, outlinePoly, rasterise, pip, flashOf, segSeg, teardrops, groundGroups, RETURNS, migrateNetNames, withHeaters, isHeaterNet, ipcClearance, IPC, netRanges, clearanceRules, DOC_VERSION, LAYERS, COPPER, SOCKETS, PINOUT, newBoard, normaliseBoard, normaliseStackup, defaultRules, normaliseRules, ALLCU, LAYER_COUNTS, copperOf, innerOf, isPlane, routeLayers, layerName, CLASSES, classNames, userClasses, pairKey, netClassOf, classRule, netRule, pairOf, ruleAreas, areasOf, netTable, edgeDist, cornerHoles, arrange, footprint, fpOptions, applyPartNumbers, smdOptions, isSmd, onSide, physicalParts, padMap, sync, place, model, connectivity, drc, hvNets, segDist, isOffboard };
})(typeof window !== "undefined" ? window : globalThis);
