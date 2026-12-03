// The AVR toolchain of avr/ run from Node, for the tests and the field tests: the same McuBuild.build the
// app's worker calls, with the packs read from disk.
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

const ROOT = new URL("../", import.meta.url);
if (!globalThis.McuBuild) runInThisContext(readFileSync(new URL("mcu-build.js", ROOT), "utf8"), { filename: "mcu-build.js" });
export const McuBuild = globalThis.McuBuild;
export const manifest = JSON.parse(readFileSync(new URL("avr/manifest.json", ROOT), "utf8"));

const factories = {}, wasm = {};
export const env = {
  pack: async file => new Uint8Array(readFileSync(new URL("avr/" + file, ROOT))),
  async run(tool, args, files, out) {
    const f = factories[tool] || (factories[tool] = (await import(new URL(`avr/tools/${tool}.js`, ROOT).href)).default);
    const bin = await (wasm[tool] || (wasm[tool] = WebAssembly.compile(readFileSync(new URL(`avr/tools/${tool}.wasm`, ROOT))))), log = []; let X = null;
    const mod = await f({ noInitialRun: true, print: s => log.push(s), printErr: s => log.push(s), instantiateWasm(imports, done) { WebAssembly.instantiate(bin, imports).then(inst => { X = inst.exports; done(inst, bin); }); return {}; } });
    McuBuild.roomy(tool, X);
    const made = new Set();
    for (const p of Object.keys(files)) {
      const parts = p.split("/").filter(Boolean); let d = "";
      for (const s of parts.slice(0, -1)) { d += "/" + s; if (!made.has(d)) { made.add(d); try { mod.FS.mkdir(d); } catch (e) { /* there already */ } } }
      mod.FS.writeFile(p, files[p]);
    }
    let code = 0;
    try { code = mod.callMain(args) || 0; } catch (e) { code = e && typeof e.status === "number" ? e.status : 1; if (code && !(e && typeof e.status === "number")) log.push(String(e && e.message || e)); }
    let o = null; try { o = mod.FS.readFile(out); } catch (e) { /* no output */ }
    return { out: o, log, code };
  },
  cache: { map: new Map(), async get(k) { return this.map.get(k) || null; }, async put(k, v) { this.map.set(k, v); } }
};
export const build = (code, target, onStep, libs) => McuBuild.build({ code, target, manifest, env, onStep, libs });
