#!/usr/bin/env node
/**
 * Smoke test of the app in the Safari engine (WebKit) and in Firefox: the main paths a user takes,
 * so a change that works in Chromium (where tests/e2e.mjs runs) but breaks another browser is caught
 * before a release.
 *
 *   node tests/browsers.mjs                        # WebKit and Firefox, on the source tree
 *   node tests/browsers.mjs dist/tube-amp-cad      # on the packaged build
 *   BROWSERS=webkit node tests/browsers.mjs        # one browser only
 *
 * Needs Playwright's browsers: npx playwright install --with-deps webkit firefox
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { webkit, firefox } from "playwright";

const root = resolve(process.argv[2] || ".");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml" };
const server = createServer(async (req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403); return res.end(); }
  if (/\/favicon\.ico$/.test(path)) { res.writeHead(204); return res.end(); }
  let body;
  try { body = await readFile(path); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" }); res.end(body);
}).listen(0);
const U = page => `http://localhost:${server.address().port}/${page}`;

let failed = 0;
const ENGINES = { webkit, firefox };
const which = (process.env.BROWSERS || "webkit,firefox").split(",").map(s => s.trim()).filter(s => ENGINES[s]);

for (const name of which) {
  const check = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"} [${name}] ${msg}`); if (!cond) failed++; };
  const browser = await ENGINES[name].launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // tools open in windows of their own (driven as pages); the start screen shows (the gallery is tested)
  await ctx.addInitScript(() => { try { if (localStorage.getItem("tubecad_tabs") === null) localStorage.setItem("tubecad_tabs", "0"); } catch (e) { /* no storage */ } });
  const errors = [];
  const watch = (p, label) => {
    p.on("pageerror", e => errors.push(`${label}: ${e.message}`));
    // the share/revisions store and a local Freerouting are not served here
    p.on("console", m => { if (m.type() === "error" && !/\/api\/(share|rev)(\/|$)|127\.0\.0\.1:\d+\/v1\/|Failed to load resource/.test(m.text() + " " + ((m.location() || {}).url || ""))) errors.push(`${label}: ${m.text()}`); });
    return p;
  };

  // 1. the CAD opens with the start screen, and the gallery opens an example that simulates
  const cad = watch(await ctx.newPage(), "cad");
  cad.on("dialog", d => d.accept().catch(() => {}));   // "open over the circuit on the sheet?"
  await cad.goto(U("circuit_sandbox.html"));
  await cad.waitForFunction(() => window.TubeCAD && TubeCAD.EXAMPLES, null, { timeout: 60000 });
  const card = cad.getByText("Push-pull EL84 ultralinear", { exact: false }).first();
  await card.waitFor({ timeout: 15000 }).catch(() => {});
  check(await card.isVisible(), "the start screen shows the gallery of examples");
  await card.click();
  await cad.waitForFunction(() => TubeCAD.state.comps.length > 20 && TubeCAD.perfMetrics && (TubeCAD.perfMetrics() || {})["Output (W)"] > 0, null, { timeout: 60000 }).catch(() => {});
  const m = await cad.evaluate(() => ({ parts: TubeCAD.state.comps.length, out: (TubeCAD.perfMetrics() || {})["Output (W)"] }));
  check(m.parts > 20 && m.out > 5 && m.out < 30, `example 14 opens from the gallery and simulates (${m.parts} parts, ${m.out && m.out.toFixed(1)} W out)`);

  // 2. a part added, then undone
  const before = await cad.evaluate(() => TubeCAD.state.comps.length);
  await cad.evaluate(() => { const C = TubeCAD; C.state.comps.push(C.makeComp("resistor", {}, 200, 200, 0)); C.commit(); });
  const added = await cad.evaluate(() => TubeCAD.state.comps.length);
  await cad.evaluate(() => TubeCAD.undo());
  const undone = await cad.evaluate(() => TubeCAD.state.comps.length);
  check(added === before + 1 && undone === before, `a part is added and undone (${before} → ${added} → ${undone})`);

  // 3. save and open again: the same circuit
  const text = await cad.evaluate(() => TubeCAD.circuitJSON());
  await cad.evaluate(t => TubeCAD.openText(t, "roundtrip.json"), text);
  await cad.waitForTimeout(500);
  const again = await cad.evaluate(() => TubeCAD.state.comps.length);
  check(again === m.parts, `saved and opened again with the same ${again} parts`);

  // 4. a transient run (the 555 astable) gives a waveform
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file.startsWith("08"))));
  await cad.waitForFunction(() => TubeCAD.state.comps.length > 3, null, { timeout: 20000 }).catch(() => {});
  await cad.waitForFunction(() => !TubeCAD.state.sim.busy, null, { timeout: 60000 }).catch(() => {});
  await cad.evaluate(() => { const T = TubeCAD.transient; T.opts.mode = "tran"; T.opts.stop = "5m"; T.run(); });
  await cad.waitForTimeout(300);
  await cad.waitForFunction(() => !TubeCAD.state.tran.job, null, { timeout: 120000 }).catch(() => {});
  const tr = await cad.evaluate(() => { const c = TubeCAD.state.comps.find(k => k.type === "timer555"), v = c && TubeCAD.transient.evalTrace(`V(${TubeCAD.desig(c)}.3)`); return v && v.y ? { n: v.y.length, hi: Math.max(...v.y), lo: Math.min(...v.y) } : { err: v ? v.error : "no 555" }; });
  check(!tr.err && tr.n > 50 && tr.hi - tr.lo > 3, `the 555 astable's transient swings its output (${tr.err || `${tr.n} points, ${tr.lo && tr.lo.toFixed(2)}…${tr.hi && tr.hi.toFixed(2)} V`})`);

  // 5. the Arduino example: its sketch runs in the simulation and blinks the LED
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file.startsWith("26"))));
  await cad.waitForFunction(() => TubeCAD.state.comps.some(c => c.type === "mcu"), null, { timeout: 20000 }).catch(() => {});
  await cad.waitForFunction(() => !TubeCAD.state.sim.busy, null, { timeout: 60000 }).catch(() => {});
  await cad.evaluate(() => { const T = TubeCAD.transient; T.opts.mode = "tran"; T.opts.stop = "2.5"; T.run(); });
  await cad.waitForTimeout(300);
  await cad.waitForFunction(() => !TubeCAD.state.tran.job, null, { timeout: 180000 }).catch(() => {});
  const led = await cad.evaluate(() => { const c = TubeCAD.state.comps.find(k => k.type === "mcu"), v = c && TubeCAD.transient.evalTrace(`V(${TubeCAD.desig(c)}.D13)`); return v && v.y ? { hi: Math.max(...v.y), lo: Math.min(...v.y) } : { err: v ? v.error : "no board" }; });
  check(!led.err && led.hi > 4 && led.lo < 0.5, `Blink on the UNO switches D13, its LED pin (${led.err || `${led.lo.toFixed(2)}…${led.hi.toFixed(2)} V`})`);

  // 6. the Board opens from the Schematic | Board switch
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file.startsWith("14"))));
  await cad.waitForTimeout(1000);
  const [bd] = await Promise.all([ctx.waitForEvent("page", { timeout: 30000 }), cad.click("#btn-doc-board")]);
  watch(bd, "board");
  await bd.waitForFunction(() => window.BoardApp && BoardApp.state && BoardApp.state.model && BoardApp.state.model.parts.length > 0, null, { timeout: 60000 }).catch(() => {});
  const b = await bd.evaluate(() => { const S = window.BoardApp && BoardApp.state; return S ? { parts: S.model.parts.length, un: S.conn && S.conn.unrouted } : null; });
  check(!!b && b.parts > 20, `the board opens with the circuit's parts (${b && b.parts} parts, ${b && b.un} unrouted)`);
  await bd.close();

  // 7. Russian and back
  await cad.evaluate(() => document.getElementById("btn-lang") && document.getElementById("btn-lang").click());
  await cad.waitForTimeout(500);
  await cad.waitForFunction(() => document.documentElement.lang === "ru", null, { timeout: 15000 }).catch(() => {});   // the dictionaries load first
  const ru = await cad.evaluate(() => document.documentElement.lang);
  // a page opened in Russian has its dictionaries from the start
  const p2 = watch(await ctx.newPage(), "cad-ru");
  p2.on("dialog", d => d.accept().catch(() => {}));
  await p2.goto(U("circuit_sandbox.html"));
  await p2.waitForFunction(() => window.TubeCAD, null, { timeout: 60000 });
  const ru2 = await p2.evaluate(() => ({ lang: document.documentElement.lang, dict: !!window.I18N_RU, file: document.querySelector("#btn-file") ? document.querySelector("#btn-file").textContent.trim() : "" }));
  await p2.close();
  check(ru2.lang === "ru" && ru2.dict && /Файл/.test(ru2.file), `a page opened in Russian starts in Russian (${ru2.file})`);
  await cad.evaluate(() => document.getElementById("btn-lang") && document.getElementById("btn-lang").click());
  await cad.waitForTimeout(300);
  const en = await cad.evaluate(() => document.documentElement.lang);
  check(ru === "ru" && en === "en", `the interface switches to Russian and back (${ru}, ${en})`);
  const fresh = watch(await ctx.newPage(), "cad-en");
  await fresh.goto(U("circuit_sandbox.html"));
  await fresh.waitForFunction(() => window.TubeCAD, null, { timeout: 60000 });
  check(await fresh.evaluate(() => !window.I18N_RU), "an English page does not load the Russian dictionaries");
  await fresh.close();

  // 8. the other pages load
  for (const [page, ready] of [["index.html", "document.querySelector('canvas')"], ["oscilloscope.html", "document.querySelector('canvas')"], ["spectrum_analyzer.html", "document.querySelector('canvas')"], ["bode.html", "document.querySelector('canvas')"], ["help.html", "document.body.textContent.length > 1000"]]) {
    const p = watch(await ctx.newPage(), page);
    await p.goto(U(page));
    const ok = await p.waitForFunction(ready, null, { timeout: 30000 }).then(() => true, () => false);
    check(ok, `${page} loads`);
    await p.close();
  }

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
  await browser.close();
}

server.close();
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
