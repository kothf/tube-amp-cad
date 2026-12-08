#!/usr/bin/env node
/**
 * Every example against ngspice: each example is opened in the CAD and simulated
 * ("Simulate until settled"), its SPICE export is run through ngspice, and the
 * node voltages are compared, so a change to a model, to the engine or to the
 * export that moves a result shows up here.
 *
 *   DC    the operating point (ngspice .op) against the CAD's DC readout; a
 *         circuit fed from the mains or an oscillator has no operating point,
 *         and then both sides are averaged over the CAD's capture window
 *   AC    the signal (rms about the mean) at every node over that same window,
 *         ngspice's taken once its transient has settled
 *   period  a free-running oscillator's (a 555 astable): the time between rising
 *         crossings of its mean, at the node that swings most
 *
 * KNOWN lists the examples whose comparison does not hold yet, and why.
 *
 *   node tests/ngspice.mjs [root]        # needs ngspice on the PATH (apt install ngspice)
 *
 * SIM=ltspice runs the same comparison against LTspice instead (under Wine on Linux, or
 * LTspice.exe itself on Windows; LTSPICE= names LTspice.exe, WINE= the wine binary or "" for none).
 *
 * Set CHROMIUM_PATH to use a specific browser binary, NGSPICE to the ngspice
 * binary, KEEP=dir to keep the netlists and ngspice's output, ONLY=07 to run the examples
 * whose file name has that in it.
 */
import { createServer } from "node:http";
import { readFile, writeFile, mkdtemp, rm, mkdir } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir, cpus } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { chromium } from "playwright";

const root = resolve(process.argv[2] || ".");
const NGSPICE = process.env.NGSPICE || "ngspice";
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
const server = createServer(async (req, res) => {
  const path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403); return res.end(); }
  let body;
  try { body = await readFile(path); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": MIME[extname(path)] || "application/octet-stream" }); res.end(body);
}).listen(0);

// ngspice in batch mode; its output as text (it exits non-zero on a netlist it cannot run). 15 minutes a netlist:
// example 07's transient takes 4.5–9.5 min on CI runners (the job itself stops at 20)
const ngspice = file => new Promise(done => execFile(NGSPICE, ["-b", file], { maxBuffer: 1 << 28, timeout: 900000 },
  (err, stdout, stderr) => done({ err, out: stdout + stderr })));
// or LTspice (SIM=ltspice): batch mode writes <file>.raw and <file>.log next to the netlist
const LT = process.env.SIM === "ltspice", NAME = LT ? "LTspice" : "ngspice";
const LTSPICE = process.env.LTSPICE || join(process.env.WINEPREFIX || join(process.env.HOME || "", ".wine"), "drive_c/Program Files/ADI/LTspice/LTspice.exe");
const WINE = process.env.WINE !== undefined ? process.env.WINE : process.platform === "win32" ? "" : "wine";
const ltspice = file => new Promise(done => execFile(WINE || LTSPICE, (WINE ? [LTSPICE] : []).concat(["-b", basename(file)]), { cwd: dirname(file), timeout: 900000, env: Object.assign({}, process.env, { WINEDEBUG: "-all" }) },
  async err => { let log = ""; try { log = await readFile(file.replace(/\.cir$/, ".log"), "latin1"); } catch { /* none */ } log = log.replace(/\0/g, ""); done({ err, out: log }); }));
// LTspice's .raw (binary or ASCII, UTF-16 header): { names (lower case), data: [Float64Array per variable] }
async function readRaw(file) {
  const buf = await readFile(file), u16 = buf[1] === 0, text = buf.toString(u16 ? "utf16le" : "latin1");
  const head = text.slice(0, Math.max(text.indexOf("Binary:"), text.indexOf("Values:")) + 8).split(/\n/);
  const nv = +/No\. Variables:\s*(\d+)/.exec(text)[1], np = +/No\. Points:\s*(\d+)/.exec(text)[1];
  const at = head.findIndex(l => /^Variables:/.test(l)), names = head.slice(at + 1, at + 1 + nv).map(l => l.trim().split(/\s+/)[1].toLowerCase());
  const data = names.map(() => new Float64Array(np));
  if (text.includes("Binary:")) {
    const off = (text.indexOf("Binary:") + 8) * (u16 ? 2 : 1), d = buf.subarray(off), per = d.length / np;
    const dbl = per >= 8 * nv;              // all doubles (.op, or numdgt > 6), else time a double and the rest floats
    for (let p = 0; p < np; p++) {
      let o = p * per;
      for (let k = 0; k < nv; k++) {
        if (dbl || k === 0) { data[k][p] = d.readDoubleLE(o); o += 8; } else { data[k][p] = d.readFloatLE(o); o += 4; }
      }
      data[0][p] = Math.abs(data[0][p]);
    }
  } else {
    const nums = text.slice(text.indexOf("Values:") + 7).trim().split(/\s+/).map(Number);
    for (let p = 0, i = 0; p < np; p++) { i++; for (let k = 0; k < nv; k++) data[k][p] = nums[i++]; }
  }
  // a transient that starts saving later (tstart) is written from there: its Offset is that time
  const offset = +((/Offset:\s*(\S+)/.exec(text) || [])[1] || 0);
  if (offset) for (let p = 0; p < np; p++) data[0][p] += offset;
  return { names, data };
}
if (!LT) {
  const v = await ngspice("-v");
  if (v.err && !/ngspice/i.test(v.out)) { console.log(`ngspice not found (${NGSPICE}): install it (apt install ngspice) or set NGSPICE`); process.exit(1); }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("dialog", d => d.accept());          // "Open the example? It replaces the circuit"
await page.goto(`http://localhost:${server.address().port}/circuit_sandbox.html`);
await page.waitForFunction(() => window.TubeCAD);

const work = process.env.KEEP ? resolve(process.env.KEEP) : await mkdtemp(join(tmpdir(), LT ? "ltspice-" : "ngspice-"));
await mkdir(work, { recursive: true });

// Tolerances. The export carries the CAD's own models (Koren tubes as B sources,
// Gummel-Poon, level-1 MOSFETs), so the two should agree closely; what remains is
// integration error and the ways the two step through a transient.
const TOL = {
  dc: { rel: 0.003, abs: 0.002 },            // 0.3 % + 2 mV
  avg: { rel: 0.01, swing: 0.001, abs: 0.01 }, // averaged over a window: 1 % + 0.1 % of the node's rms swing + 10 mV
  ac: { rel: 0.03, abs: 0.002 },             // signal rms: 3 % + 2 mV
  period: { rel: 0.005, abs: 0 }             // a free-running oscillator's period: 0.5 %
};
const limit = x => x.tol.rel * Math.abs(x.ng) + (x.tol.swing || 0) * (x.swing || 0) + x.tol.abs;
const within = x => Math.abs(x.app - x.ng) <= limit(x);
// a window's mean and its rms about the straight line through it: a supply still creeping up
// by a few millivolts (the CAD's averaged runs stop once the mean holds) is not signal. The
// first sample is the last one's period earlier, so it is left out. A free-running oscillator
// (flat): its rms about the mean, as the two windows start at different points of its cycle and
// a line through a few cycles of a square wave leans one way or the other with where it starts.
function stats(w, flat) {
  const n = w.length - 1, c = (n - 1) / 2;
  let m = 0, sxy = 0, sxx = 0;
  for (let i = 1; i <= n; i++) m += w[i];
  m /= n;
  for (let i = 1; i <= n; i++) { sxy += (i - 1 - c) * (w[i] - m); sxx += (i - 1 - c) ** 2; }
  const k = sxx && !flat ? sxy / sxx : 0;
  let s = 0; for (let i = 1; i <= n; i++) s += (w[i] - m - k * (i - 1 - c)) ** 2;
  return { mean: m, rms: Math.sqrt(s / n) };
}

// an oscillator's period from a waveform: the mean time between its rising crossings of its mean
function period(w, dt) {
  const m = w.reduce((a, v) => a + v, 0) / w.length, up = [];
  for (let i = 1; i < w.length; i++) if (w[i - 1] < m && w[i] >= m) up.push(i - 1 + (m - w[i - 1]) / (w[i] - w[i - 1]));
  return up.length > 1 ? (up.at(-1) - up[0]) / (up.length - 1) * dt : NaN;
}

// Examples whose comparison is known not to hold yet, and why: reported, not failed; one that
// starts to agree fails the run, so its entry is removed
const KNOWN = {
  "10-555-metronome.json": "the 555's output floats above its high level, held by the speaker's coupling capacitor, so its average follows how each simulator integrates that charge",
  "11-555-car-tachometer.json": "the one-shot's trigger pulses (a 100 nF, 10 kΩ differentiator) come out differently with ngspice's time step: under study"
};

// The CAD runs the examples one after another (one page); each one's ngspice runs go on in the
// background meanwhile, as many at once as the machine has processors, so the slow transients overlap
const slots = Math.max(1, Math.min(LT ? 4 : 8, cpus().length)), pending = [];
let running = 0; const queue = [];
const slot = () => (running < slots ? (running++, Promise.resolve()) : new Promise(r => queue.push(r)));
const free = () => { const next = queue.shift(); if (next) next(); else running--; };
// (the Arduino projects are left out: ngspice cannot run a sketch)
const examples = await page.evaluate(() => TubeCAD.EXAMPLES.filter(e => !e.sketch).map(e => ({ file: e.file, title: e.title })));
for (const ex of examples.filter(e => !process.env.ONLY || e.file.includes(process.env.ONLY))) {
  const app = await page.evaluate(async file => {
    const C = TubeCAD, S = C.state;
    await C.openExample(C.EXAMPLES.find(e => e.file === file));
    const t0 = performance.now();
    while (S.sim.busy && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 50));
    C.runSim("full");
    while (S.sim.busy && performance.now() - t0 < 300000) await new Promise(r => setTimeout(r, 50));
    const r = S.sim.result;
    if (!r || !r.tran) return { error: S.sim.error || "no result" };
    // the capture window: a whole number of periods at every node
    const tr = r.tran, waves = {};
    tr.nodes.forEach((w, n) => { if (w && w.length && n) waves[n] = Array.from(w); });
    // free-running: no source sets the period (a 555 astable), so the circuit keeps its own
    const free = !S.sim.netlist.elements.some(e => e.kind === "VSRC" && e.freq > 0 && e.amp);
    // RF: a port driving above 1 MHz, or a crystal (Q in the tens of thousands): a transient on the
    // CAD's capture window from a 1 s settle is out of reach, so only the operating point is compared
    const rf = S.comps.some(c => (c.type === "rfport" && c.params.drive !== "off" && +c.params.freq > 1e6) || c.type === "crystal");
    return { spice: C.spiceNetlist(), dc: r.dc.nodes, averaged: !!r.dcAveraged, waves, window: tr.dt * (tr.samples - 1), dt: tr.dt, free, rf };
  }, ex.file);
  pending.push(slot().then(() => compareOne(ex, app)).finally(free));
}
const results = await Promise.all(pending);

async function compareOne(ex, app) {
  const name = ex.file.replace(/\.json$/, "");
  if (app.error) return { ex, error: `CAD: ${app.error}` };

  // the operating point
  const body = app.spice.replace(/^\.tran .*$/m, "").replace(/^\.end\s*$/m, "");
  const nodes = [...new Set([...app.spice.matchAll(/\bN(\d+)\b/g)].map(m => +m[1]))].sort((a, b) => a - b);
  const rows = [];
  if (!app.averaged && LT) {
    const op = join(work, `${name}.op.cir`);
    await writeFile(op, `${body}\n.op\n.end\n`);
    const r = await ltspice(op);
    let raw = null; try { raw = await readRaw(op.replace(/\.cir$/, ".raw")); } catch { /* reported below */ }
    if (!raw) return { ex, error: `LTspice .op: ${(r.out.match(/^.*(error|fail|unknown|not found).*$/im) || [r.out.slice(0, 300)])[0]}` };
    for (const n of nodes) { const k = raw.names.indexOf(`v(n${n})`); if (k >= 0) rows.push({ what: "DC", node: n, app: app.dc[n], ng: raw.data[k][0], tol: TOL.dc }); }
  } else if (!app.averaged) {
    const op = join(work, `${name}.op.cir`);
    await writeFile(op, `${body}\n.control\nop\nprint ${nodes.map(n => `v(n${n})`).join(" ")}\n.endc\n.end\n`);
    const r = await ngspice(op);
    const v = {}; for (const m of r.out.matchAll(/^\s*v\(n(\d+)\)\s*=\s*([-+0-9.eE]+)/gm)) v[m[1]] = +m[2];
    if (!Object.keys(v).length) return { ex, error: `ngspice .op: ${(r.out.match(/^.*error.*$/im) || [r.out.slice(0, 300)])[0]}` };
    for (const n of nodes) if (v[n] !== undefined) rows.push({ what: "DC", node: n, app: app.dc[n], ng: v[n], tol: TOL.dc });
  }

  if (app.rf) return { ex, rows };
  // the transient: long enough to settle (the CAD's own run settles by shooting), then the
  // CAD's window. ngspice starts from its operating point; on a mains supply from nothing (uic):
  // its operating point would take the mains at t = 0, its peak, as DC through the primary
  const settle = app.averaged ? 8 : 1, step = app.dt, stop = settle + app.window;
  const tran = join(work, `${name}.tran.cir`), data = join(work, `${name}.tran.txt`);
  let head, cols;
  if (LT) {
    // LTspice: no compression of the waveform, the nodes only, then resampled on the CAD's steps
    await writeFile(tran, `${body}\n.options plotwinsize=0 numdgt=15\n.save ${nodes.map(n => `V(n${n})`).join(" ")}\n.tran 0 ${stop} ${settle} ${step}${app.averaged ? " uic" : ""}\n.end\n`);
    const r = await ltspice(tran);
    let raw = null; try { raw = await readRaw(tran.replace(/\.cir$/, ".raw")); } catch { /* reported below */ }
    if (!raw || raw.data[0].length < 3) return { ex, error: `LTspice tran: ${(r.out.match(/^.*(error|fail|unknown|not found).*$/im) || [r.out.slice(-300)])[0]}` };
    const t = raw.data[0], count = Math.round(app.window / step) + 1;
    head = []; cols = [];
    raw.names.forEach((nm, k) => {
      const m = /^v\(n(\d+)\)$/.exec(nm); if (!m) return;
      const v = raw.data[k], out = []; let j = 0;
      for (let i = 0; i < count; i++) {
        const ti = settle + i * step;
        while (j < t.length - 2 && t[j + 1] < ti) j++;
        const f = t[j + 1] > t[j] ? Math.min(1, Math.max(0, (ti - t[j]) / (t[j + 1] - t[j]))) : 0;
        out.push(v[j] + (v[j + 1] - v[j]) * f);
      }
      head.push(+m[1]); cols.push(out);
    });
  } else {
  await writeFile(tran, `${body}\n.options interp\n.control\nset wr_singlescale\nset wr_vecnames\noption numdgt=9\ntran ${step} ${stop} ${settle} ${step}${app.averaged ? " uic" : ""}\nlinearize\nwrdata ${data} ${nodes.map(n => `v(n${n})`).join(" ")}\n.endc\n.end\n`);
  const r = await ngspice(tran);
  let txt = "";
  try { txt = await readFile(data, "utf8"); } catch { /* reported below */ }
  const lines = txt.trim().split("\n");
  if (lines.length < 3) return { ex, error: `ngspice tran: ${(r.out.match(/^.*error.*$/im) || [r.out.slice(-300)])[0]}` };
  head = lines[0].trim().split(/\s+/).slice(1).map(h => +h.match(/n(\d+)/)[1]);
  cols = head.map(() => []);
  for (const l of lines.slice(1)) { const f = l.trim().split(/\s+/); head.forEach((_, k) => cols[k].push(+f[k + 1])); }
  }
  let osc = null;
  head.forEach((n, k) => {
    if (!app.waves[n]) return;
    const a = stats(app.waves[n], app.free), g = stats(cols[k], app.free);
    if (app.free && (!osc || a.rms > osc.rms)) osc = { n, k, rms: a.rms };
    if (app.averaged) rows.push({ what: "DC avg", node: n, app: a.mean, ng: g.mean, swing: g.rms, tol: TOL.avg });
    rows.push({ what: "AC rms", node: n, app: a.rms, ng: g.rms, tol: TOL.ac });
  });
  // and an oscillator's period, at the node that swings most
  if (osc) rows.push({ what: "period", node: osc.n, app: period(app.waves[osc.n], app.dt), ng: period(cols[osc.k], step), tol: TOL.period, unit: "s" });
  return { ex, rows };
}

// ---- report ------------------------------------------------------------------------
const fmt = v => (Math.abs(v) >= 100 ? v.toFixed(2) : Math.abs(v) >= 1 ? v.toFixed(4) : v.toPrecision(4));
let failed = 0, compared = 0;
for (const r of results) {
  console.log(`\n${r.ex.title} (${r.ex.file})`);
  if (r.skipped) { console.log(`  SKIP ${r.skipped}`); continue; }
  if (r.error) { console.log(`  FAIL ${r.error}`); failed++; continue; }
  const bad = r.rows.filter(x => !within(x)), known = LT ? null : KNOWN[r.ex.file];
  if (known) {
    console.log(bad.length ? `  KNOWN ${bad.length} of ${r.rows.length} comparisons differ: ${known}` : "  FAIL known to differ, and now agrees: remove it from KNOWN");
    if (!bad.length) failed++;
    bad.forEach(x => console.log(`    ${x.what} N${x.node}: CAD ${fmt(x.app)} ${x.unit || "V"}, ${NAME} ${fmt(x.ng)} ${x.unit || "V"} (limit ±${fmt(limit(x))} ${x.unit || "V"})`));
    continue;
  }
  compared += r.rows.length; failed += bad.length;
  const worst = kind => {
    const rs = r.rows.filter(x => x.what === kind); if (!rs.length) return;
    const w = rs.reduce((a, x) => (Math.abs(x.app - x.ng) / limit(x) > Math.abs(a.app - a.ng) / limit(a) ? x : a));
    console.log(`  ${rs.every(within) ? "PASS" : "FAIL"} ${kind}: ${rs.length} nodes, closest to its limit N${w.node}: CAD ${fmt(w.app)} ${w.unit || "V"}, ${NAME} ${fmt(w.ng)} ${w.unit || "V"}`);
  };
  ["DC", "DC avg", "AC rms", "period"].forEach(worst);
  (process.env.VERBOSE ? r.rows : bad).forEach(x => console.log(`    ${x.what} N${x.node}: CAD ${fmt(x.app)} ${x.unit || "V"}, ${NAME} ${fmt(x.ng)} ${x.unit || "V"} (limit ±${fmt(limit(x))} ${x.unit || "V"})`));
}
if (errors.length) console.log(`\npage errors: ${errors.slice(0, 3).join(" | ")}`);
const skipped = results.filter(r => r.skipped).length, nKnown = results.filter(r => !LT && KNOWN[r.ex.file] && !r.skipped && !r.error).length;
console.log(failed || errors.length ? `\n${failed} comparison(s) failed` : `\nAll ${compared} comparisons passed (${results.length - skipped - nKnown} examples${skipped ? `, ${skipped} skipped` : ""}${nKnown ? `, ${nKnown} known to differ` : ""})`);
await browser.close();
server.close();
if (!process.env.KEEP) await rm(work, { recursive: true, force: true });
process.exit(failed || errors.length ? 1 : 0);
