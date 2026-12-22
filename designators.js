/* Reference designators (R1, V1.2, Q3): the letters are IEEE 315 / ASME Y14.44's, as KiCad and most
   Western schematics have them. Until 3.434 the app used the GOST 2.710 letters (VL1, VT3, DA1);
   a circuit saved then is renamed as it opens (cad-app.js convertDesignators): plan(comps) says
   what each one becomes; relabel, texts and board rename the parts and what speaks of them
   (notes, a sketch's comments, a test script, the board).
   No DOM; needs CadLib (the parts' letters), and BoardCore for a design with a board. */
(function (root) {
  "use strict";
  // GOST letters → the letters used when the part's own (LIB prefix) do not say
  const OLD = { VL: "V", VT: "Q", VS: "Q", VD: "D", DA: "U", DD: "U", SA: "S", SB: "S", SQ: "S", FU: "F", FV: "E", HL: "D", HG: "DS", HA: "BZ", BA: "LS", GB: "BT", XS: "J", XP: "J", XT: "J", XW: "J",
    RP: "RV", RK: "RT", RU: "RV", BM: "PU", BS: "PU", BQ: "Y", ZQ: "Y", YA: "L", PA: "P", PV: "P" };
  const split = label => { const m = /^([A-Z]+)(\d+)(.*)$/.exec(String(label || "").trim()); return m ? { pre: m[1], n: +m[2], rest: m[3], base: m[1] + m[2] } : null; };

  /** The designators to change: Map(old base → new base), e.g. VL1 → V1 (its sections VL1.1 and
      VL1.2 go with it). The number is kept unless another part has it already (VD1 and HL1 both want D1). */
  function plan(comps) {
    const L = root.CadLib, map = new Map(), used = new Set(), todo = [];
    comps.forEach(c => {
      const s = split(c.label), def = L.LIB[c.type]; if (!s) return;
      if (!OLD[s.pre]) { used.add(s.base); return; }
      if (map.has(s.base)) return;
      let pre = def ? (def.prefixFor ? def.prefixFor(c) : def.prefix) : ""; if (!pre || OLD[pre]) pre = OLD[s.pre];
      map.set(s.base, null); todo.push({ s, pre });
    });
    // the ones that can keep their numbers first, then the clashes onto the next free ones
    const late = [];
    todo.forEach(t => { const to = t.pre + t.s.n; if (used.has(to)) late.push(t); else { used.add(to); map.set(t.s.base, to); } });
    late.sort((a, b) => a.s.n - b.s.n).forEach(t => { let n = 1; while (used.has(t.pre + n)) n++; used.add(t.pre + n); map.set(t.s.base, t.pre + n); });
    return map;
  }
  /** A text with the designators of the map put in: "VL1.1's cathode" → "V1.1's cathode" */
  const inText = (text, map) => String(text).replace(/(^|[^A-Za-z0-9_])([A-Z]{2}\d+)(?![A-Za-z0-9_])/g, (m, a, b) => (map.get(b) ? a + map.get(b) : m));
  // a sketch: its comments only (D1 is a pin's name in some boards' code)
  const inComments = (code, map) => String(code).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, t => inText(t, map));

  const relabel = (c, map) => { const s = split(c.label), to = s && map.get(s.base); if (to) c.label = to + s.rest; };
  function texts(c, map) {
    const p = c.params || {};
    if (c.type === "note" && p.text) p.text = inText(p.text, map);
    if (p.code) p.code = inComments(p.code, map);
    if (p.test) p.test = inText(p.test, map);
  }
  /** Rename a board's parts and nets. before, after: the netlists (the CAD's boardNetlist) of the
      schematic with the old and the new designators: the board names nets after the parts on them */
  function board(b, map, before, after) {
    const B = root.BoardCore; if (!b || !B) return;
    const na = B.model(b, before).names, nb = B.model(b, after).names, to = new Map();
    Object.keys(na).forEach(n => { if (nb[n] !== undefined && nb[n] !== na[n]) to.set(na[n], nb[n]); });
    const net = n => (to.has(n) ? to.get(n) : typeof n === "string" ? inText(n, map) : n);
    Object.values(b.parts || {}).forEach(p => { if (p.ref) p.ref = inText(p.ref, map); if (p.ground) p.ground = inText(p.ground, map); });
    // a valve's heater on the board is kept under the valve's designator
    Object.keys(b.parts || {}).forEach(k => { const m = /^(heater:t:)(.+)$/.exec(k); if (m && map.get(m[2])) { b.parts[m[1] + map.get(m[2])] = b.parts[k]; delete b.parts[k]; } });
    ["tracks", "vias", "zones"].forEach(k => (b[k] || []).forEach(o => { if (o.net) o.net = net(o.net); }));
    const R = b.rules || {};
    ["netClass", "netRule"].forEach(k => { if (R[k]) R[k] = Object.fromEntries(Object.entries(R[k]).map(([n, v]) => [net(n), v])); });
    (R.pairs || []).forEach(p => { p.p = net(p.p); p.n = net(p.n); });
    (R.lengths || []).forEach(g => { if (Array.isArray(g.nets)) g.nets = g.nets.map(net); });
    (b.texts || []).forEach(t => { if (t.text) t.text = inText(t.text, map); });
  }
  root.Designators = { OLD, plan, inText, inComments, relabel, texts, board };
})(typeof window !== "undefined" ? window : globalThis);
