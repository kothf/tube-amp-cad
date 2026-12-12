/* =============================================================================
   KiCad's own libraries online, for Add part… (no DOM; pages and Node tests).
   The index (kicad-index.json, made by scripts/kicad-index.mjs) names every symbol of the official
   KiCad symbol library and every footprint of its footprint library, at the commits it was read at;
   it is read when first asked for. A symbol's file (and its parent's, for a symbol that extends
   another) and the footprints a part takes are downloaded from GitLab only when a part is added,
   through GitLab's file API, which lets a page read them (CORS).
   Depends on: kicad-import.js (readSymbols, rawSymbols, readFootprint), part-lib.js (symbols,
   footprint, glob), spice-find.js (norm, candidates)
   ============================================================================= */
(function (root) {
  "use strict";
  const API = "https://gitlab.com/api/v4/projects/";
  let index = null, loading = null;

  /** The index as { sym: { project, commit, libs }, fp: { project, commit, libs }, names: Map(NAME → { name, lib, desc }), fps: ["Lib:Name"] } */
  function read(d) {
    const names = new Map(), S = d.symbols, F = d.footprints;
    String(S.names || "").split("\n").forEach(l => { const t = l.split("\t"); if (t.length >= 2 && S.libs[+t[1]]) names.set(t[0].toUpperCase(), { name: t[0], lib: S.libs[+t[1]], desc: t[2] || "" }); });
    const fps = String(F.names || "").split("\n").map(l => { const t = l.split("\t"); return t.length === 2 && F.libs[+t[0]] ? `${F.libs[+t[0]]}:${t[1]}` : ""; }).filter(Boolean);
    return { sym: { project: S.project, commit: S.commit }, fp: { project: F.project, commit: F.commit }, names, fps };
  }
  function load(url) {
    if (index) return Promise.resolve(index);
    if (!loading) loading = fetch(url || "kicad-index.json").catch(() => { throw new Error("no connection"); }).then(r => { if (!r.ok) throw new Error("the list of KiCad symbols could not be read"); return r.json(); }).then(d => (index = read(d))).catch(e => { loading = null; throw e; });
    return loading;
  }
  /** The KiCad symbols a part number may mean, best first (as SpiceFind.candidates: exact, base, starts): [{ name, lib, desc, why }] */
  function candidates(ix, pn, limit) {
    return root.SpiceFind.candidates({ names: ix.names }, pn, limit || 4);
  }
  // what a symbol's library says it is, for the dialog's kind filter
  function catOf(lib) {
    const l = String(lib);
    if (/^Valve/i.test(l)) return "tube";
    if (/^Transistor_BJT|^Transistor_Array|^Transistor_Power_Module/i.test(l)) return "bjt";
    if (/^Transistor_FET/i.test(l)) return "fet";
    if (/^Diode|^LED$|^Device$/i.test(l)) return /^Device$/i.test(l) ? "passive" : "diode";
    if (/^(Transformer|Inductor|Relay|Fuse|Switch|Connector|Jumper|Battery|Motor|Speaker|Potentiometer|Filter|Oscillator|Crystal|Converter_DCDC)/i.test(l)) return "passive";
    return "ic";
  }
  const fileApi = (project, path, commit) => `${API}${encodeURIComponent(project)}/repository/files/${encodeURIComponent(path)}/raw?ref=${commit}`;
  const symUrl = (ix, lib, name) => fileApi(ix.sym.project, `${lib}.kicad_symdir/${name}.kicad_sym`, ix.sym.commit);
  const fpUrl = (ix, id) => { const [lib, name] = String(id).split(":"); return fileApi(ix.fp.project, `${lib}.pretty/${name}.kicad_mod`, ix.fp.commit); };
  // a file's text; GitLab's limits and a missing connection said in words
  async function text(url, what) {
    const r = await fetch(url).catch(() => { throw new Error(`${what} could not be downloaded: no connection to gitlab.com. Check the internet connection and press Find again`); });
    if (r.status === 429) throw new Error(`gitlab.com is limiting downloads from this address for a minute (429): wait a minute and press Find again`);
    if (!r.ok) throw new Error(`${what} could not be downloaded (${r.status})`);
    return r.text();
  }
  const cache = new Map();
  const once = (url, what) => { if (!cache.has(url)) cache.set(url, text(url, what).catch(e => { cache.delete(url); throw e; })); return cache.get(url); };
  /** A KiCad symbol as a library part (PartLib.symbols' read()): its parents (extends) are downloaded too.
      Returns { part, footprint (its Footprint property), filters } */
  async function getPart(ix, c) {
    const K = root.KicadImport, others = new Map();
    let want = c.name, lib = c.lib;
    for (let k = 0; k < 4; k++) {
      const raw = K.rawSymbols(await once(symUrl(ix, lib, want), `The KiCad symbol ${want}`));
      raw.forEach((v, n) => { if (!others.has(n)) others.set(n, v); });
      const s = raw.get(want), ext = s && s.find(x => Array.isArray(x) && x[0] === "extends");
      if (!ext) break;
      want = String(ext[1]); if (others.has(want)) break;
      const up = ix.names.get(want.toUpperCase()); if (up) lib = up.lib;
    }
    const first = await once(symUrl(ix, c.lib, c.name), "");
    const sym = root.PartLib.symbols(first, `${c.lib}.kicad_symdir`, others).find(s => s.name === c.name);
    if (!sym) throw new Error(`the KiCad library has no symbol called ${c.name}`);
    if (sym.missing) throw new Error(`the KiCad symbol ${c.name} is drawn by ${sym.missing}, which could not be found`);
    const part = sym.read();
    part.src = `KiCad: ${c.lib}`;
    return { part, footprint: sym.footprint || "", filters: part.filters || "" };
  }
  /** The footprints of the official library that a part may take, best first: the one its symbol
      names, then those its filters allow, with as many pads as it has pins (by name: 8 for DIP-8),
      through-hole first. ["Lib:Name"] */
  function footprintsFor(ix, part, max) {
    const out = [], P = root.PartLib, want = String(part.fpHint || "");
    if (want && ix.fps.includes(want)) out.push(want);
    const filters = String(part.filters || "").split(/\s+/).filter(Boolean);
    const nums = new Set(); (part.units || []).forEach(u => (u.pins || []).forEach(p => nums.add(String(p.num || p.id))));
    // pads by the highest pin number, where every pin is numbered: a 74LS90 has no pins 4 and 13 but is a DIP-14
    const numbered = [...nums].every(x => /^\d+$/.test(x)), n = numbered && nums.size ? Math.max(nums.size, ...[...nums].map(Number)) : nums.size, count = name => { const nm = name.split(":")[1] || "", g = /_(\d+)x(\d+)(?:[-_]|$)/.exec(nm); if (g) return +g[1] * +g[2]; const m = /[-_](\d+)(?:[-_]|$)/.exec(nm); return m ? +m[1] : 0; };
    // a name that says another pin count is left out; through-hole first, then the usual surface-mount
    // packages, then the rest; a maker's own package (Texas_…) last
    const allowed = ix.fps.filter(id => id !== want && filters.some(f => P.glob(f, id.split(":")[1]) || P.glob(f, id)));
    let sure = allowed.filter(id => count(id) === n);
    // a filter that says another pin count than the symbol has (KiCad's 74LS90: DIP?12* for a DIP-14): the same kind of package with as many pads
    if (!sure.length && n) {
      const stems = filters.map(f => (/^[A-Za-z]{2,}/.exec(f.split(":").pop()) || [""])[0]).filter(Boolean);
      sure = ix.fps.filter(id => id !== want && stems.some(t => (id.split(":")[1] || "").startsWith(t)) && count(id) === n);
    }
    const fit = sure.length ? sure : allowed.filter(id => !count(id));
    const kind = id => { const nm = id.split(":")[1] || id; return /^[A-Z][a-z]+_/.test(nm) ? 3 : /DIP|^TO-|^D_DO|^D_[AT]|SIP|Valve/i.test(nm) ? 0 : /^SOIC|^SOT|^SOD|DPAK/i.test(nm) ? 1 : /^SO-|TSSOP|MSOP|SSOP/i.test(nm) ? 1.5 : 2; };
    fit.sort((a, b) => kind(a) - kind(b) || a.length - b.length || a.localeCompare(b));
    // one of a family (DIP-8, SOIC-8, TO-92): its plainest, the shortest name
    const fam = id => (/^[^\d]*\d+/.exec(id.split(":")[1] || id) || [id])[0], seen = new Set(out.map(fam));
    fit.forEach(id => { if (!seen.has(fam(id))) { seen.add(fam(id)); out.push(id); } });
    return out.slice(0, max || 6);
  }
  /** A footprint of the official library as a library footprint (named as KiCad names it, without its library) */
  async function getFootprint(ix, id) {
    const name = String(id).split(":")[1] || String(id);
    const f = root.PartLib.footprint(await once(fpUrl(ix, id), `The KiCad footprint ${name}`), name);
    f.title = f.title || name;
    return f;
  }
  /** A symbol of the index by its Library:Name (as the AI names it): the candidate getPart takes, or null */
  function symbolOf(ix, id) { const [lib, name] = String(id || "").split(":"); const e = name && ix.names.get(name.toUpperCase()); return e && e.lib === lib ? { name: e.name, lib: e.lib } : null; }
  const hasFootprint = (ix, id) => ix.fps.includes(String(id || ""));
  root.KicadOnline = { symbolOf, hasFootprint, read, load, candidates, catOf, symUrl, fpUrl, getPart, footprintsFor, getFootprint, reset() { index = null; loading = null; cache.clear(); } };
})(typeof window !== "undefined" ? window : globalThis);
