/* The Code tab's Build, off the page's thread (a module worker): fetches the AVR toolchain of avr/ the first
   time (about 21 MB, kept by the browser), then runs McuBuild.build.

   In:  { seq, code, target, base (the app's folder), v ("?v=3.310.0"), libs: [{ n, v, u, k }], auto }
        { seq, op: "search", q, base, v, fresh }     the Arduino library index asked for words ("" = only its date)
   Out: { seq, step: { step, done, total } } along the way, { seq, result } or { seq, error } at the end. */
let McuBuild = null, McuLibList = null, manifest = null, base = "", total = 0, got = 0, report = () => {};
const bytes = new Map(), factories = new Map(), modules = new Map();

// a file of avr/, by its checksum: from the browser's cache when it is there, else fetched and kept
async function file(name, sha, size) {
  const key = name + "@" + sha; if (bytes.has(key)) return bytes.get(key);
  const p = (async () => {
    const url = `${base}avr/${name}?h=${sha.slice(0, 16)}`;
    let store = null; try { store = await caches.open("tubecad-avr-1"); } catch (e) { /* no cache storage here (a private window): fetched each time */ }
    let res = store ? await store.match(url) : null;
    if (!res) {
      total += size; report();
      const net = await fetch(url); if (!net.ok) throw new Error(`${name}: the server answered ${net.status}`);
      const rd = net.body.getReader(), parts = []; let n = 0;
      for (;;) { const { value, done } = await rd.read(); if (done) break; parts.push(value); n += value.length; got += value.length; report(); }
      const all = new Uint8Array(n); let o = 0; for (const q of parts) { all.set(q, o); o += q.length; }
      if (store) try { await store.put(url, new Response(all, { headers: { "Content-Type": "application/octet-stream" } })); } catch (e) { /* full: works without */ }
      return all;
    }
    return new Uint8Array(await res.arrayBuffer());
  })();
  bytes.set(key, p); p.catch(() => bytes.delete(key));
  return p;
}

const env = {
  pack: name => { const p = Object.values(manifest.packs).find(q => q.file === name); return file(name, p.sha256, p.bytes); },
  // the added libraries' objects, kept between builds and between visits
  cache: {
    mem: new Map(),
    async url(key) { return `${base}__obj/${await McuLibList.sha256(new TextEncoder().encode(key))}`; },
    async get(key) {
      if (this.mem.has(key)) return this.mem.get(key);
      try { const st = await caches.open("tubecad-avr-obj-1"), r = await st.match(await this.url(key)); if (r) { const b = new Uint8Array(await r.arrayBuffer()); this.mem.set(key, b); return b; } } catch (e) { /* no cache storage: built again */ }
      return null;
    },
    async put(key, b) { this.mem.set(key, b); try { const st = await caches.open("tubecad-avr-obj-1"); await st.put(await this.url(key), new Response(b)); } catch (e) { /* full: works without */ } }
  },
  async run(tool, args, files, out) {
    const T = manifest.tools.files;
    if (!factories.has(tool)) factories.set(tool, import(`${base}avr/tools/${tool}.js?h=${T[tool + ".js"].sha256.slice(0, 16)}`).then(m => m.default));
    if (!modules.has(tool)) modules.set(tool, file(`tools/${tool}.wasm`, T[tool + ".wasm"].sha256, T[tool + ".wasm"].bytes).then(b => WebAssembly.compile(b)));
    const [factory, wasm] = await Promise.all([factories.get(tool), modules.get(tool)]), log = [];
    let X = null;
    const mod = await factory({
      noInitialRun: true, print: s => log.push(s), printErr: s => log.push(s),
      instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then(inst => { X = inst.exports; done(inst, wasm); }); return {}; }
    });
    McuBuild.roomy(tool, X);
    const made = new Set();
    for (const p of Object.keys(files)) {
      let d = "";
      for (const s of p.split("/").filter(Boolean).slice(0, -1)) { d += "/" + s; if (!made.has(d)) { made.add(d); try { mod.FS.mkdir(d); } catch (e) { /* there already */ } } }
      mod.FS.writeFile(p, files[p]);
    }
    let code = 0;
    try { code = mod.callMain(args) || 0; } catch (e) { code = e && typeof e.status === "number" ? e.status : 1; if (code && !(e && typeof e.status === "number")) log.push(String(e && e.message || e)); }
    let o = null; try { o = mod.FS.readFile(out); } catch (e) { /* no output */ }
    return { out: o, log, code };
  }
};

// ---- the Arduino library index and the libraries' files (downloads.arduino.cc lets a page fetch them) ----
const LIBS = "tubecad-arduino-libs-1", WEEK = 7 * 864e5;
let index = null;      // { list, date }
async function libIndex(fresh, say) {
  if (index && !fresh) return index;
  const key = `${base}__libs/index.json`; let store = null, old = null;
  try { store = await caches.open(LIBS); const r = await store.match(key); if (r) old = await r.json(); } catch (e) { /* no cache storage */ }
  if (old && !fresh && Date.now() - old.date < WEEK) return (index = old);
  try {
    if (say) say({ step: "index" });
    const net = await fetch(McuLibList.INDEX, { cache: "no-store" }); if (!net.ok) throw new Error(`the server answered ${net.status}`);
    const made = { list: McuLibList.compact(JSON.parse(new TextDecoder().decode(await McuLibList.gunzip(new Uint8Array(await net.arrayBuffer()))))), date: Date.now() };
    if (store) try { await store.put(key, new Response(JSON.stringify(made), { headers: { "Content-Type": "application/json" } })); } catch (e) { /* full */ }
    return (index = made);
  } catch (e) { if (old && !fresh) return (index = old); throw e; }      // offline: the list from last time
}
const laid = new Map();
// a library's files by its entry { n, v, u, k }: from the browser's cache, else fetched and checked against the index's checksum
function libFiles(e) {
  const id = e.n + "@" + e.v; if (laid.has(id)) return laid.get(id);
  const p = (async () => {
    if (!/^https:\/\/downloads\.arduino\.cc\//.test(e.u)) throw new Error("its address is not the Arduino library server's");
    let store = null, res = null; try { store = await caches.open(LIBS); res = await store.match(e.u); } catch (x) { /* no cache storage */ }
    let b = res ? new Uint8Array(await res.arrayBuffer()) : null;
    if (!b) {
      const net = await fetch(e.u); if (!net.ok) throw new Error(`the server answered ${net.status}`);
      b = new Uint8Array(await net.arrayBuffer());
      if (e.k && await McuLibList.sha256(b) !== e.k) throw new Error("the file is not the one the Arduino list names (its checksum differs)");
      if (store) try { await store.put(e.u, new Response(b)); } catch (x) { /* full */ }
    }
    const lay = McuLibList.layout(await McuLibList.unzip(b)); lay.name = e.n; lay.version = e.v;
    if (lay.precompiled && !lay.sources.length) throw new Error("it comes built for other chips, without its source");
    return lay;
  })();
  laid.set(id, p); p.catch(() => laid.delete(id));
  return p;
}
const brief = l => ({ n: l.n, v: l.v, s: l.s, a: l.a, u: l.u, k: l.k, z: l.z });

self.onmessage = async ev => {
  const m = ev.data, seq = m.seq;
  try {
    base = m.base; let step = "fetch";
    if (!McuBuild) { await import(`${base}mcu-build.js${m.v || ""}`); McuBuild = globalThis.McuBuild; }   // with the release's ?v=, as every script of the app
    if (!McuLibList) { await import(`${base}mcu-liblist.js${m.v || ""}`); McuLibList = globalThis.McuLibList; }
    if (m.op === "search") {
      const ix = await libIndex(!!m.fresh);
      self.postMessage({ seq, result: { items: m.q ? McuLibList.search(ix.list, m.q, 40).map(brief) : [], count: ix.list.length, date: ix.date, latest: (m.names || []).map(n => { const l = ix.list.find(q => q.n === n); return l ? brief(l) : null; }) } });
      return;
    }
    report = () => { if (step === "fetch" && total) self.postMessage({ seq, step: { step, done: got, total } }); };
    if (!manifest) { const r = await fetch(`${base}avr/manifest.json${m.v || ""}`); if (!r.ok) throw new Error(`the compiler's list of files: the server answered ${r.status}`); manifest = await r.json(); }
    // the tools are asked for at once, so that the first build waits for one download and not four in a row
    const T = manifest.tools.files, warm = ["cc1plus", "avr-as", "avr-ld", "avr-objcopy"].map(t => file(`tools/${t}.wasm`, T[t + ".wasm"].sha256, T[t + ".wasm"].bytes));
    warm.forEach(p => p.catch(() => {}));
    const onStep = s => { step = s.step; self.postMessage({ seq, step: s.step === "fetch" ? { step, done: got, total } : s }); };
    const libs = [], lost = [];
    for (const e of m.libs || []) { onStep({ step: "add", name: e.n }); try { libs.push(await libFiles(e)); } catch (x) { lost.push({ line: 0, col: 0, kind: "error", lib: e.n, text: `${e.n} ${e.v} could not be fetched: ${x && x.message || x}` }); } }
    let result;
    if (lost.length) result = { ok: false, errors: lost, log: [], libs: [], added: [] };
    else result = await McuLibList.buildWith({ code: m.code, target: m.target, manifest, env, onStep, libs, build: McuBuild.build,
      find: m.auto === false ? null : McuLibList.finder(async () => (await libIndex(false, onStep)).list, libFiles) });
    result.log = result.log.slice(0, 200); result.added = (result.added || []).map(a => ({ name: a.name, version: a.version, header: a.header, entry: brief(a.entry) })); delete result.all;
    self.postMessage({ seq, result });
  } catch (e) {
    self.postMessage({ seq, error: String(e && e.message || e) });
  }
};
