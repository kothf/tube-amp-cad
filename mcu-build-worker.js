/* The Code tab's Build, off the page's thread (a module worker): fetches the AVR toolchain of avr/ the first
   time (about 21 MB, kept by the browser), then runs McuBuild.build.

   In:  { seq, code, target, base (the app's folder), v ("?v=3.310.0") }
   Out: { seq, step: { step, done, total } } along the way, { seq, result } or { seq, error } at the end. */
let McuBuild = null, manifest = null, base = "", total = 0, got = 0, report = () => {};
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
  async run(tool, args, files, out) {
    const T = manifest.tools.files;
    if (!factories.has(tool)) factories.set(tool, import(`${base}avr/tools/${tool}.js?h=${T[tool + ".js"].sha256.slice(0, 16)}`).then(m => m.default));
    if (!modules.has(tool)) modules.set(tool, file(`tools/${tool}.wasm`, T[tool + ".wasm"].sha256, T[tool + ".wasm"].bytes).then(b => WebAssembly.compile(b)));
    const [factory, wasm] = await Promise.all([factories.get(tool), modules.get(tool)]), log = [];
    const mod = await factory({
      noInitialRun: true, print: s => log.push(s), printErr: s => log.push(s),
      instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then(inst => done(inst, wasm)); return {}; }
    });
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

self.onmessage = async ev => {
  const m = ev.data, seq = m.seq;
  try {
    base = m.base; let step = "fetch";
    if (!McuBuild) { await import(`${base}mcu-build.js${m.v || ""}`); McuBuild = globalThis.McuBuild; }   // with the release's ?v=, as every script of the app
    report = () => { if (step === "fetch" && total) self.postMessage({ seq, step: { step, done: got, total } }); };
    if (!manifest) { const r = await fetch(`${base}avr/manifest.json${m.v || ""}`); if (!r.ok) throw new Error(`the compiler's list of files: the server answered ${r.status}`); manifest = await r.json(); }
    // the tools are asked for at once, so that the first build waits for one download and not four in a row
    const T = manifest.tools.files, warm = ["cc1plus", "avr-as", "avr-ld", "avr-objcopy"].map(t => file(`tools/${t}.wasm`, T[t + ".wasm"].sha256, T[t + ".wasm"].bytes));
    warm.forEach(p => p.catch(() => {}));
    const result = await McuBuild.build({ code: m.code, target: m.target, manifest, env, onStep: s => { step = s.step; self.postMessage({ seq, step: s.step === "fetch" ? { step, done: got, total } : s }); } });
    result.log = result.log.slice(0, 200);
    self.postMessage({ seq, result });
  } catch (e) {
    self.postMessage({ seq, error: String(e && e.message || e) });
  }
};
