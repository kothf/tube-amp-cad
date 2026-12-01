/* Drawing by example (no DOM, Node-testable): how people draw the parts round a tube, transistor,
   IC or transformer, learned from schematics drawn by hand, and used by sch-layout.js when the
   AI's circuits are drawn.
   A "stage" is a device (a part with three or more pins) with the two-pin parts that hang off it:
   a part with one end on a pin of the device and the other on ground, a supply rail, or a net no
   other device is on (the anode load, the cathode resistor and its bypass capacitor, a grid leak,
   an emitter resistor). learn() reads a drawing and keeps each stage as it was drawn, in the
   device's own frame: where each part's two pins are, relative to the device. match() finds, for a
   stage of a new circuit, the drawn stage of the same device that shares most of its parts (same
   pin, same kind of part, same kind of far end) and gives the places of the parts it shares.
   The library: SchMotifs (sch-motifs.js, built from the examples by scripts/build-sch-motifs.mjs)
   and the stages learned from the user's own circuits (kept in this browser). */
(function (root) {
  "use strict";
  const L = () => root.CadLib;
  const rotPt = (x, y, r) => { switch (r & 3) { case 1: return [-y, x]; case 2: return [-x, -y]; case 3: return [y, -x]; default: return [x, y]; } };
  const PASSIVE = /^(resistor|capacitor|electrolytic|inductor|diode|zener|led|pot|trimmer|fuse|lamp)$/;
  const cls = t => (t === "electrolytic" || t === "capacitor" ? "cap" : t === "zener" || t === "diode" || t === "led" ? "diode" : t);
  const SKIP = /^(frame|note|ground|rail|netlabel|offsheet|bus|junction|scope)$/;

  // a part's pins where the CAD draws them (rot, then a mirror across: params.flip)
  function pinsOf(c) {
    const def = L().LIB[c.type]; if (!def) return [];
    const raw = (typeof def.pins === "function" ? def.pins(c) : def.pins) || [], f = c.params && c.params.flip === "yes" ? -1 : 1;
    return raw.map(q => { const [x, y] = rotPt(f * q.x, q.y, c.rot || 0); return { id: String(q.id), x, y }; });
  }
  // the device's turn as a matrix: local (x, y) → drawn offset
  const turnM = (rot, flip) => { const a = rotPt(flip ? -1 : 1, 0, rot), b = rotPt(0, 1, rot); return [a[0], b[0], a[1], b[1]]; };
  const mul = (m, x, y) => [m[0] * x + m[1] * y, m[2] * x + m[3] * y];
  const inv = m => [m[0], m[2], m[1], m[3]];                     // orthogonal: the transpose

  // the device kind a stage is learned and matched by: its type and pin names (a triode and a
  // pentode of one type differ)
  const devKey = (type, pinIds) => type + ":" + pinIds.slice().sort().join(",");

  // the nets of a drawing: pins at one point, wire ends, T-joins, grounds and named symbols
  function netsOf(comps, wires) {
    const par = new Map(), key = (x, y) => x + "," + y;
    const find = k => { if (!par.has(k)) par.set(k, k); while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
    const uni = (a, b) => par.set(find(a), find(b));
    const pts = new Set(), pin = new Map();
    comps.forEach((c, n) => pinsOf(c).forEach(q => { const k = key(c.x + q.x, c.y + q.y); pts.add(k); pin.set(n + "." + q.id, k); }));
    (wires || []).forEach(w => { pts.add(key(w.x1, w.y1)); pts.add(key(w.x2, w.y2)); });
    const P = [...pts].map(k => k.split(",").map(Number));
    (wires || []).forEach(w => {
      uni(key(w.x1, w.y1), key(w.x2, w.y2));
      const h = w.y1 === w.y2, a = h ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2), b = h ? Math.max(w.x1, w.x2) : Math.max(w.y1, w.y2);
      P.forEach(([x, y]) => { if (h ? y === w.y1 && x > a && x < b : x === w.x1 && y > a && y < b) uni(key(x, y), key(w.x1, w.y1)); });
    });
    const named = new Map(), kind = new Map();
    comps.forEach((c, n) => {
      const nm = c.type === "ground" ? "GND" : /^(rail|netlabel|offsheet)$/.test(c.type) ? String(c.params.name || "").trim().toUpperCase() : null;
      if (!nm) return; const k = pin.get(n + ".1") || key(c.x, c.y);
      if (named.has(nm)) uni(k, named.get(nm)); else named.set(nm, k);
      if (c.type === "rail") kind.set(nm, +c.params.v < 0 ? "neg" : "rail");
    });
    const kindOf = new Map();
    named.forEach((k, nm) => { const r = find(k); if (nm === "GND") kindOf.set(r, "gnd"); else if (kind.has(nm) && !kindOf.has(r)) kindOf.set(r, kind.get(nm)); });
    return { net: (n, id) => { const k = pin.get(n + "." + id); return k === undefined ? null : find(k); }, kind: r => kindOf.get(r) || "sig" };
  }

  // the stages of a circuit given as parts with nets: [{ dev: i, sats: [{ i, pin, near, far, other }] }]
  // parts: [{ type, pins: { id: net } }], kindOf(net) → "gnd" | "rail" | "neg" | "sig" | "ext"
  function stagesOf(parts, kindOf) {
    const devs = [], isDev = parts.map(p => !SKIP.test(p.type) && (p.n || Object.keys(p.pins).length) >= 3);
    const devPinsOn = new Map();                                       // net → [{ i, id }]
    parts.forEach((p, i) => { if (isDev[i]) Object.entries(p.pins).forEach(([id, n]) => { if (!devPinsOn.has(n)) devPinsOn.set(n, []); devPinsOn.get(n).push({ i, id }); }); });
    const users = new Map(); parts.forEach(p => Object.values(p.pins).forEach(n => users.set(n, (users.get(n) || 0) + 1)));
    const taken = new Set(), byDev = new Map();
    parts.forEach((p, i) => { if (isDev[i]) { byDev.set(i, []); devs.push(i); } });
    parts.forEach((p, i) => {
      const ids = Object.keys(p.pins);
      if (isDev[i] || ids.length !== 2 || !PASSIVE.test(p.type)) return;
      for (const [near, far] of [[ids[0], ids[1]], [ids[1], ids[0]]]) {
        const nn = p.pins[near], fn = p.pins[far], on = devPinsOn.get(nn);
        if (!on || kindOf(nn) !== "sig") continue;
        const other = kindOf(fn);
        if (other === "ext") continue;
        if (other === "sig" && (devPinsOn.has(fn) || users.get(fn) > 3)) continue;
        if (taken.has(i)) break;
        const d = on[0];
        byDev.get(d.i).push({ i, pin: d.id, near, far, other, t: p.type });
        taken.add(i);
        break;
      }
    });
    return devs.map(i => ({ dev: i, sats: byDev.get(i) }));
  }

  // learn the stages of a drawing ({ comps, wires }) → [{ key, sats: [{ pin, t, other, n: [x, y], f: [x, y] }] }]
  function learn(design) {
    const comps = ((design && design.comps) || []).filter(c => L().LIB[c.type]).map(c => Object.assign({}, c, { params: Object.assign({}, L().LIB[c.type].defaults, c.params) }));
    const N = netsOf(comps, design.wires || []);
    const parts = [], at = [];
    comps.forEach((c, n) => {
      if (SKIP.test(c.type)) return;
      const pins = {}, ps = pinsOf(c); ps.forEach(q => { const r = N.net(n, q.id); if (r !== null) pins[q.id] = r; });
      parts.push({ type: c.type, pins, n: ps.length }); at.push(c);
    });
    // nets on one pin only are not connections
    const users = new Map(); parts.forEach(p => Object.values(p.pins).forEach(r => users.set(r, (users.get(r) || 0) + 1)));
    parts.forEach(p => Object.keys(p.pins).forEach(id => { const r = p.pins[id]; if (users.get(r) < 2 && N.kind(r) === "sig") delete p.pins[id]; }));
    return learnAt(parts, at, N.kind);
  }
  // the stages of parts placed as drawn: parts [{ type, pins: { id: net } }], at [{ type, params, x, y, rot }]
  function learnAt(parts, at, kind) {
    const out = [];
    stagesOf(parts, kind).forEach(st => {
      if (!st.sats.length) return;
      const d = at[st.dev], m = inv(turnM(d.rot || 0, d.params.flip === "yes"));
      const allIds = pinsOf(d).map(q => q.id);
      const sats = st.sats.map(s => {
        const c = at[s.i], ps = pinsOf(c), pn = ps.find(q => q.id === s.near), pf = ps.find(q => q.id === s.far);
        return { pin: s.pin, t: s.t, other: s.other, n: mul(m, c.x + pn.x - d.x, c.y + pn.y - d.y), f: mul(m, c.x + pf.x - d.x, c.y + pf.y - d.y) };
      }).filter(q => {
        // a part drawn far from its pin, or turned back toward it, is not a way to draw it
        const dp = pinsOf(Object.assign({}, d, { rot: 0, params: Object.assign({}, d.params, { flip: "" }) })).find(z => z.id === q.pin);
        if (!dp) return false;
        const dn = Math.abs(q.n[0] - dp.x) + Math.abs(q.n[1] - dp.y), df = Math.abs(q.f[0] - dp.x) + Math.abs(q.f[1] - dp.y);
        return dn <= 260 && df > dn;
      });
      if (sats.length) out.push({ key: devKey(d.type, allIds), sats });
    });
    return out;
  }

  // a circuit given as placed parts with nets (a redrawn picture): [{ type, params, x, y, rot, flip, pins: { id: net } }],
  // rails: { net: volts }; GND is ground
  function learnPlaced(list, rails) {
    rails = rails || {};
    const kind = nt => (nt === "GND" ? "gnd" : rails[nt] !== undefined ? (rails[nt] < 0 ? "neg" : "rail") : "sig");
    const at = list.map(p => ({ type: p.type, x: p.x, y: p.y, rot: p.rot || 0, params: Object.assign({}, L().LIB[p.type].defaults, p.params, p.flip ? { flip: "yes" } : {}) }));
    const parts = list.map((p, i) => ({ type: p.type, pins: Object.assign({}, p.pins), n: pinsOf(at[i]).length }));
    const users = new Map(); parts.forEach(p => Object.values(p.pins).forEach(r => users.set(r, (users.get(r) || 0) + 1)));
    parts.forEach(p => Object.keys(p.pins).forEach(id => { const r = p.pins[id]; if (users.get(r) < 2 && kind(r) === "sig") delete p.pins[id]; }));
    return learnAt(parts, at, kind);
  }

  // the places for a stage of a new circuit, from the best matching learned stage:
  // st: { sats: [{ i, pin, near, far, other, t }] }, key: the device's kind, lib: learned stages
  // → { score, places: Map(sat i → { n: [x, y], f: [x, y] }) } in the device's own frame, or null
  function match(st, key, lib) {
    let best = null;
    (lib || []).forEach(m => {
      if (m.key !== key) return;
      const used = new Set(), places = new Map(); let score = 0;
      // exact part type first, then the same kind of part (a film or an electrolytic capacitor)
      for (const exact of [true, false]) st.sats.forEach(s => {
        if (places.has(s.i)) return;
        const k = m.sats.findIndex((q, t) => !used.has(t) && q.pin === s.pin && q.other === s.other && (exact ? q.t === s.t : cls(q.t) === cls(s.t)));
        if (k < 0) return;
        used.add(k); places.set(s.i, { n: m.sats[k].n, f: m.sats[k].f }); score += exact ? 3 : 2;
      });
      // a learned stage with parts this one lacks fits it less
      score -= 0.5 * (m.sats.length - used.size) + 0.25 * (st.sats.length - places.size);
      if (places.size && (!best || score > best.score)) best = { score, places };
    });
    return best;
  }

  // the learned library: the examples' stages and the user's own (this browser)
  const KEY = "tubecad_drawstyle";
  function userLib() { try { return JSON.parse(root.localStorage && root.localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } }
  function library() { return (root.SchMotifs || []).concat(userLib()); }
  // a circuit the user drew: its stages join the library (the newest 400 kept)
  function remember(design) {
    let got = [];
    try { got = learn(design); } catch (e) { return 0; }
    if (!got.length) return 0;
    const seen = new Set(), all = got.concat(userLib()).filter(m => { const s = JSON.stringify(m); if (seen.has(s)) return false; seen.add(s); return true; }).slice(0, 400);
    try { root.localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { return 0; }
    return got.length;
  }
  function forget() { try { root.localStorage.removeItem(KEY); } catch (e) { /* no storage */ } }

  root.SchLearn = { learn, learnPlaced, match, stagesOf, devKey, library, remember, forget, userCount: () => userLib().length, netsOf, pinsOf };
})(typeof window !== "undefined" ? window : globalThis);
