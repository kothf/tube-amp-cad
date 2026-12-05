/* Every part the library offers, for the library-wide tests (tests/symbols.test.mjs, tests/library.test.mjs):
   each parts-panel item, each model, preset or valve its list offers, and every valve in the database (the
   panel lists those from it). A part added later is in here without anyone listing it. */
export function variants(L) {
  const all = [], seen = new Set();
  L.PALETTE.forEach(g => (g.items || []).forEach(it => {
    if (!Array.isArray(it)) return;
    const [type, , label] = it, params = it[1] || {}, def = L.LIB[type], base = Object.assign({}, def.defaults, params);
    all.push({ type, params: base, what: label || type });
    for (const f of Array.isArray(def.fields) ? def.fields : []) {
      if ((!(f.kind === "select" && ["model", "preset"].includes(f.key)) && f.key !== "tube") || params[f.key] !== undefined) continue;
      let o = typeof f.options === "function" ? f.options({ type, params: base }) : f.options;
      o = f.key === "tube" ? globalThis.TUBE_DATABASE.map(t => t.commonName) : (o || []).map(x => (Array.isArray(x) ? x[0] : x && typeof x === "object" ? x.value : x));
      // picked as the inspector picks it: a field's own apply sets what goes with the choice (a transformer's tap)
      o.forEach(v => { const c = { type, params: Object.assign({}, base) }; if (f.apply) f.apply(c, v); else c.params[f.key] = v; all.push({ type, params: c.params, what: `${type} ${v}` }); });
    }
  }));
  globalThis.TUBE_DATABASE.forEach(t => L.tubeByName(t.commonName) && all.push({ type: "tube", params: Object.assign({}, L.LIB.tube.defaults, { tube: t.commonName }), what: `tube ${t.commonName}` }));
  return all.filter(a => { const k = a.type + JSON.stringify(a.params); return !seen.has(k) && seen.add(k); });
}
