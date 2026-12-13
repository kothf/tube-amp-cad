/* Pictures and moving pictures for the manual (help.html, help-ru.html), made from the app with real
   clicks, drags and keys; the page's own objects (TubeCAD, BoardApp) are only read, to find where things
   are on screen, or used to open an example as the gallery does.
     node tests/help/run.mjs [scene …]          every scene, or the named ones; HELP_LANG=en|ru (both when unset)
   Stills go to help/<name>.webp (help/ru/<name>.webp for the Russian interface), moving pictures to
   <name>.anim.webp beside a still of the frame `poster` picks; help/media.js keeps each picture's size. */
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, readdirSync, statSync, copyFileSync } from "node:fs";
import { dirname, join, extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), "../.."));
const OUT = join(ROOT, "help"), MANIFEST = join(OUT, "media.js"), TMP = "/tmp/help-media";
mkdirSync(join(OUT, "ru"), { recursive: true });
export const manifest = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8").replace(/^[\s\S]*?window\.HELP_MEDIA = /, "").replace(/;\s*$/, "")) : {};
export function saveManifest() {
  const keys = Object.keys(manifest).sort();
  writeFileSync(MANIFEST, "/* Pictures of the manual, written by tests/help/media.mjs: name → size in px, anim = has a moving picture,\n   ru = has a Russian capture in help/ru/. */\n/* global window */\nwindow.HELP_MEDIA = {\n"
    + keys.map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(manifest[k])}`).join(",\n") + "\n};\n");
}

// the app, served from the tree under test
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".mp3": "audio/mpeg", ".wav": "audio/wav" };
const server = createServer(async (req, res) => {
  const path = join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (path !== ROOT && !path.startsWith(ROOT + sep)) { res.writeHead(403); return res.end(); }
  let body; try { body = await readFile(path); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" }); res.end(body);
}).listen(0);
export const U = page => `http://localhost:${server.address().port}/${page}`;
export const stopServer = () => server.close();

// The pointer is drawn into the pictures, so a reader sees where to click; a ring shows each press.
export const CURSOR = () => {
  if (document.getElementById("hm-cursor") || !document.documentElement) return;
  const c = document.createElement("div");
  c.id = "hm-cursor";
  c.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2v20l5.2-4.6 3.4 8 3.6-1.6-3.4-7.8H18z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  Object.assign(c.style, { position: "fixed", left: "-50px", top: "-50px", zIndex: 2147483647, pointerEvents: "none", transform: "translate(-2px,-2px)", display: "none" });
  document.documentElement.appendChild(c);
  addEventListener("mousemove", e => { c.style.left = `${e.clientX}px`; c.style.top = `${e.clientY}px`; }, true);
  addEventListener("mousedown", e => {
    if (c.style.display === "none") return;
    const r = document.createElement("div");
    Object.assign(r.style, { position: "fixed", left: `${e.clientX - 14}px`, top: `${e.clientY - 14}px`, width: "28px", height: "28px", borderRadius: "50%", border: "3px solid #ffb300", zIndex: 2147483646, pointerEvents: "none", transition: "opacity 0.5s, transform 0.5s" });
    document.documentElement.appendChild(r);
    requestAnimationFrame(() => requestAnimationFrame(() => { r.style.opacity = "0"; r.style.transform = "scale(1.6)"; }));
    setTimeout(() => r.remove(), 700);
  }, true);
};

let browser = null;
export async function launch() { browser = browser || await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] }); return browser; }
export const closeBrowser = async () => { if (browser) await browser.close(); browser = null; };

/** A fresh browser context in `lang`, the start screen and first-use tips off; `page` opened in it. */
export async function openApp(page = "circuit_sandbox.html", { lang = "en", width = 1440, height = 900, tabs = false, start = false, settings } = {}) {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, acceptDownloads: true });
  await ctx.addInitScript(([lang, tabs, start, settings]) => {
    try {
      localStorage.setItem("tubecad_lang", lang);
      if (!start) localStorage.setItem("tubecad_start", "0");
      if (localStorage.getItem("tubecad_tabs") === null) localStorage.setItem("tubecad_tabs", tabs ? "1" : "0");
      if (settings && localStorage.getItem("tubecad_settings") === null) localStorage.setItem("tubecad_settings", JSON.stringify(settings));
    } catch (e) { /* no storage */ }
  }, [lang, tabs, start, settings || null]);
  await ctx.addInitScript(CURSOR);
  const pg = await ctx.newPage();
  pg.on("pageerror", e => console.log(`  page error: ${e.message}`));
  pg.on("dialog", d => d.accept());
  await pg.goto(U(page));
  if (page.startsWith("circuit_sandbox")) await pg.waitForFunction(() => window.TubeCAD);
  await pg.evaluate(CURSOR);
  pg.lang = lang;
  return pg;
}
export const closeApp = pg => pg.context().close();
export const cursor = (pg, on) => pg.evaluate(on => { const c = document.getElementById("hm-cursor"); if (c) c.style.display = on ? "block" : "none"; }, on);

/** Numbered badges beside elements (for "the parts of the screen" pictures); removed by unbadge. */
export const badge = (pg, items) => pg.evaluate(items => {
  for (const [sel, n, where = "r", dx = 0, dy = 0] of items) {
    const el = typeof sel === "string" ? document.querySelector(sel) : null;
    const r = el ? el.getBoundingClientRect() : { left: sel[0], top: sel[1], width: 0, height: 0 };
    if (el && !r.width) continue;
    const b = document.createElement("div");
    b.className = "hm-badge"; b.textContent = String(n);
    const x = where === "l" ? r.left + 4 : where === "r" ? r.left + r.width - 4 : r.left + r.width / 2;
    const y = where === "c" ? r.top + r.height / 2 : where === "b" ? r.top + r.height - 4 : r.top + 4;
    Object.assign(b.style, { position: "fixed", left: `${x - 13 + dx}px`, top: `${y - 13 + dy}px`, width: "26px", height: "26px", borderRadius: "50%", background: "#e8590c", color: "#fff", font: "bold 14px/26px sans-serif", textAlign: "center", zIndex: 2147483646, boxShadow: "0 0 0 2px #fff, 0 2px 6px rgba(0,0,0,.5)", pointerEvents: "none" });
    document.documentElement.appendChild(b);
  }
}, items);
export const unbadge = pg => pg.evaluate(() => document.querySelectorAll(".hm-badge").forEach(b => b.remove()));
/** An outline round a region, to point at it in a still. */
export const ring = (pg, sel, pad = 4) => pg.evaluate(([sel, pad]) => {
  const el = document.querySelector(sel); if (!el) return;
  const r = el.getBoundingClientRect(), b = document.createElement("div");
  b.className = "hm-badge";
  Object.assign(b.style, { position: "fixed", left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px`, border: "3px solid #e8590c", borderRadius: "8px", zIndex: 2147483645, pointerEvents: "none" });
  document.documentElement.appendChild(b);
}, [sel, pad]);

const ffmpeg = args => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);
const kb = f => `${(statSync(f).size / 1024).toFixed(0)} KB`;
const outOf = (pg, name, anim) => join(OUT, pg.lang === "ru" ? "ru" : "", `${name}${anim ? ".anim" : ""}.webp`);
function note(pg, name, W, H, anim) {
  const m = manifest[name] || {};
  if (pg.lang === "ru") m.ru = true; else { m.w = W; m.h = H; if (anim) m.anim = true; else delete m.anim; }
  manifest[name] = m;
}
export const rect = (pg, sel) => pg.locator(sel).first().boundingBox();
/** A clip round several elements (with `pad` px) inside the page. */
export async function around(pg, sels, pad = 8) {
  const rs = (await Promise.all(sels.map(s => rect(pg, s)))).filter(Boolean);
  const vp = pg.viewportSize();
  const x = Math.max(0, Math.min(...rs.map(r => r.x)) - pad), y = Math.max(0, Math.min(...rs.map(r => r.y)) - pad);
  const r = Math.min(vp.width, Math.max(...rs.map(r => r.x + r.width)) + pad), b = Math.min(vp.height, Math.max(...rs.map(r => r.y + r.height)) + pad);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(r - x), height: Math.round(b - y) };
}

/** A still: the page or a region `clip` {x, y, width, height}, at most `w` px wide. */
export async function still(pg, name, clip, w = 1440) {
  mkdirSync(TMP, { recursive: true });
  const png = `${TMP}/${pg.lang}-${name}.png`;
  await cursor(pg, false);
  await pg.screenshot({ path: png, clip: clip || undefined });
  const vp = pg.viewportSize(), cw = clip ? clip.width : vp.width, ch = clip ? clip.height : vp.height;
  const W = Math.min(w, cw), H = Math.round((ch * W) / cw);
  const out = outOf(pg, name, false);
  ffmpeg(["-i", png, "-vf", `scale=${W}:${H}:flags=lanczos`, "-quality", "84", "-compression_level", "6", out]);
  note(pg, name, W, H, false);
  console.log(`  still ${pg.lang} ${name} ${W}×${H} ${kb(out)}`);
  return png;
}

/**
 * A moving picture: `play(rec)` does the steps and calls `await rec.frame(n)` to keep the screen for n frames.
 * Frames are taken at `fps`; the still shown before it plays is frame `poster` (default the last).
 */
export async function anim(pg, name, clip, play, { w = 1100, fps = 8, poster = -1 } = {}) {
  const dir = `${TMP}/${pg.lang}-${name}`;
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  let n = 0;
  await cursor(pg, true);
  const shot = () => `${dir}/f${String(n).padStart(4, "0")}.png`;
  const rec = {
    async frame(k = 1) {
      const f = shot(); await pg.screenshot({ path: f, clip: clip || undefined }); n++;
      for (let i = 1; i < k; i++) { copyFileSync(f, shot()); n++; }
    },
    /** Moves the pointer to (x, y) in `steps`, one frame each. */
    async move(x, y, steps = 7) {
      const from = await pg.evaluate(() => { const c = document.getElementById("hm-cursor"); const l = parseFloat(c.style.left), t = parseFloat(c.style.top); return [l > 0 ? l : innerWidth / 2, t > 0 ? t : innerHeight / 2]; });
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, e = t * t * (3 - 2 * t);
        await pg.mouse.move(from[0] + (x - from[0]) * e, from[1] + (y - from[1]) * e);
        await pg.waitForTimeout(20);
        await rec.frame();
      }
    },
    async click(x, y, hold = 4, opts = {}) {
      await rec.move(x, y, opts.steps);
      await pg.mouse.down({ button: opts.button || "left" }); await pg.mouse.up({ button: opts.button || "left" });
      await pg.waitForTimeout(opts.wait ?? 250);
      await rec.frame(hold);
    },
    /** Clicks the middle of the element `sel`. */
    async press(sel, hold = 4, opts = {}) { const r = await rect(pg, sel); if (!r) throw new Error(`no ${sel}`); await rec.click(r.x + r.width / 2, r.y + r.height / 2, hold, opts); },
    /** A drag from where the pointer is to (x, y). */
    async drag(x, y, steps = 12, button = "left") {
      await pg.mouse.down({ button });
      await rec.move(x, y, steps);
      await pg.mouse.up({ button });
      await pg.waitForTimeout(200);
      await rec.frame(2);
    },
    async key(k, hold = 4, wait = 350) { await pg.keyboard.press(k); await pg.waitForTimeout(wait); await rec.frame(hold); },
    async type(text, perFrame = 2) { for (let i = 0; i < text.length; i += perFrame) { await pg.keyboard.type(text.slice(i, i + perFrame)); await pg.waitForTimeout(30); await rec.frame(); } },
    /** Waits `ms`, a frame every `every` ms (for something that moves by itself). */
    async wait(ms, every = 125) { const end = Date.now() + ms; while (Date.now() < end) { await pg.waitForTimeout(every); await rec.frame(); } },
  };
  await play(rec);
  await cursor(pg, false);
  const vp = pg.viewportSize(), cw = clip ? clip.width : vp.width, ch = clip ? clip.height : vp.height;
  const W = Math.min(w, cw), H = Math.round((ch * W) / cw / 2) * 2;
  const files = readdirSync(dir).sort(), p = files[poster < 0 ? files.length + poster : poster];
  ffmpeg(["-i", `${dir}/${p}`, "-vf", `scale=${W}:${H}:flags=lanczos`, "-quality", "84", outOf(pg, name, false)]);
  ffmpeg(["-framerate", String(fps), "-i", `${dir}/f%04d.png`, "-vf", `scale=${W}:${H}:flags=lanczos`, "-loop", "0", "-c:v", "libwebp_anim", "-lossless", "0", "-quality", "70", "-compression_level", "6", outOf(pg, name, true)]);
  note(pg, name, W, H, true);
  console.log(`  anim ${pg.lang} ${name} ${W}×${H} ${files.length} frames ${kb(outOf(pg, name, true))}`);
  return dir;
}

// ---- the CAD --------------------------------------------------------------------------------
/** Opens example `file` (as the gallery does) and waits for its simulation. */
export async function example(pg, file) {
  await pg.evaluate(f => TubeCAD.openExample(TubeCAD.EXAMPLES.find(e => e.file.startsWith(f))), file);
  await settle(pg);
}
export async function settle(pg, ms = 600) {
  await pg.waitForTimeout(300);
  await pg.waitForFunction(() => !/Simulating|Моделирование|running|идёт/i.test(document.getElementById("status")?.textContent || ""), null, { timeout: 120000 }).catch(() => {});
  await pg.waitForTimeout(ms);
}
/** Where sheet point (x, y) is on the screen. */
export const toScreen = (pg, x, y) => pg.evaluate(([x, y]) => { const v = TubeCAD.state.view, r = document.getElementById("cad").getBoundingClientRect(); return [r.left + x * v.scale + v.ox, r.top + y * v.scale + v.oy]; }, [x, y]);
/** Where a part's pin is on the screen (part by designator, pin by id). */
export const pinAt = (pg, label, pin) => pg.evaluate(([label, pin]) => {
  const c = TubeCAD.state.comps.find(c => c.label === label), p = c && TubeCAD.compPins(c).find(q => q.id === pin);
  if (!p) return null;
  const v = TubeCAD.state.view, r = document.getElementById("cad").getBoundingClientRect();
  return [r.left + p.x * v.scale + v.ox, r.top + p.y * v.scale + v.oy];
}, [label, pin]);
/** Where a part's middle is on the screen. */
export const partAt = (pg, label) => pg.evaluate(label => {
  const c = TubeCAD.state.comps.find(c => c.label === label); if (!c) return null;
  const ps = TubeCAD.compPins(c), x = ps.length ? ps.reduce((s, p) => s + p.x, 0) / ps.length : c.x, y = ps.length ? ps.reduce((s, p) => s + p.y, 0) / ps.length : c.y;
  const v = TubeCAD.state.view, r = document.getElementById("cad").getBoundingClientRect();
  return [r.left + x * v.scale + v.ox, r.top + y * v.scale + v.oy];
}, label);
/** Zooms the sheet so the parts `labels` fill the view's middle (`fill` of it). */
export const frameParts = (pg, labels, fill = 0.7) => pg.evaluate(([labels, fill]) => {
  const S = TubeCAD.state, cs = S.comps.filter(c => labels.includes(c.label)), pts = cs.flatMap(c => [...TubeCAD.compPins(c), { x: c.x, y: c.y }]);
  const x0 = Math.min(...pts.map(p => p.x)) - 40, x1 = Math.max(...pts.map(p => p.x)) + 40, y0 = Math.min(...pts.map(p => p.y)) - 40, y1 = Math.max(...pts.map(p => p.y)) + 40;
  const r = document.getElementById("cad").getBoundingClientRect(), k = Math.min(r.width * fill / (x1 - x0), r.height * fill / (y1 - y0));
  S.view.scale = k; S.view.ox = r.width / 2 - (x0 + x1) / 2 * k; S.view.oy = r.height / 2 - (y0 + y1) / 2 * k;
  TubeCAD.redraw();
}, [labels, fill]);
