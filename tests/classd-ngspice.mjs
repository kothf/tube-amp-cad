#!/usr/bin/env node
/**
 * The class-D amplifier ICs (CLASSD in sim-engine.js, the classd part) against ngspice: each model
 * in its datasheet circuit (BTL, 10 µH and 680 nF a side, the speaker across the filtered outputs,
 * a 1 kHz sine through 1 µF), once averaged and once switching. ngspice gets the same half bridges
 * as behavioural sources (the duty cycle clipped softly between its limits, the output through
 * RDS(on) under the current limit, the body diodes, the idle current) and, switching, a triangle at
 * fsw that a comparator holds against the duty cycle (averaged, the SPICE export's subcircuits); it runs with a step of fsw/1000 at most.
 * For the output across the speaker, over the second millisecond:
 *   - the waveform at 400 instants within 1 % (averaged) or 2 % (switching) of its swing;
 *   - its power and the power PVCC delivers within 1 % (averaged) or 2 % (switching);
 *   - switching, the ripple across the speaker (less its average over each switching period, peak to
 *     peak) within 15 %.
 *
 *   node tests/classd-ngspice.mjs    # needs ngspice on the PATH (apt install ngspice); ONLY=TPA3255
 */
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const NGSPICE = process.env.NGSPICE || "ngspice", ONLY = process.env.ONLY || "";
try { execFileSync(NGSPICE, ["-v"], { stdio: "ignore" }); } catch { console.log(`ngspice not found (${NGSPICE}): install it (apt install ngspice) or set NGSPICE`); process.exit(1); }
const work = mkdtempSync(join(tmpdir(), "tubecad-classd-"));
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"} ${msg}`); if (!ok) failed++; };
const T0 = 1e-3, T1 = 2e-3;

// this program's circuit: node 1 PVCC, 2 the source, 7 and 8 the filtered outputs, 9 VDD
function ours(model, vs, rl, vin, pwm) {
  const m = L.CLASSD_AMPS[model], els = [];
  let n = 9;
  const add = (type, params, pins, id) => { const c = { id: id || "p" + els.length, type, label: "DA1.1", params: Object.assign({}, L.LIB[type].defaults, params) }; L.LIB[type].build(c, p => (pins[p] !== undefined ? pins[p] : ++n), () => ++n, els); };
  add("vdc", { v: vs }, { "+": 1, "-": 0 }, "VS");
  add("siggen", { amp: vin, freq: 1000, rs: 0.01 }, { "+": 2, "-": 0 });
  add("capacitor", { c: 1e-6 }, { 1: 2, 2: 3 }); add("capacitor", { c: 1e-6 }, { 1: 0, 2: 4 });
  add("classd", { model }, Object.assign({ "IN+": 3, "IN-": 4, "OUT+": 5, "OUT-": 6, PVCC: 1, GND: 0 }, m.vdd ? { VDD: 9 } : {}), "U");
  add("inductor", { l: 10e-6, dcr: 0.02 }, { 1: 5, 2: 7 }); add("inductor", { l: 10e-6, dcr: 0.02 }, { 1: 6, 2: 8 });
  add("capacitor", { c: 680e-9 }, { 1: 7, 2: 0 }); add("capacitor", { c: 680e-9 }, { 1: 8, 2: 0 });
  add("resistor", { r: rl }, { 1: 7, 2: 8 });
  if (m.vdd) add("vdc", { v: 12 }, { "+": 9, "-": 0 });
  const r = E.transient({ nodeCount: n + 1, elements: els }, { tStop: T1, maxStep: 2e-6, pwm, budgetMs: 600000, reltol: +process.env.RELTOL || undefined });
  if (!r.ok) return { error: r.error };
  return { t: r.t, vo: r.t.map((_, i) => r.nodes[7][i] - r.nodes[8][i]), is: r.currents.VS.map(i => -i), sw: r.nodes[5] };
}
// the same in ngspice: the half bridges' equations as B sources (GND is node 0 here)
function spice(model, vs, rl, vin, pwm) {
  const m = L.CLASSD_AMPS[model], g = Math.pow(10, (m.gains.includes(26) ? 26 : m.gains[0]) / 20), sg = m.inv ? -1 : 1, rin = m.rin[m.gains.includes(26) ? 26 : m.gains[0]];
  const sp = x => `(max(${x},0)+ln(1+exp(-abs(${x}))))`, w = 0.01 * vs + 0.01;
  const half = (k, s, out) => {
    const vt = `(${vs / 2}+(${s * g / 2})*(v(inp)-v(inn)))`, lo = m.dmin * vs, hi = m.dmax * vs;
    const smax = `(${lo}+${w}*${sp(`(${vt}-${lo})/${w}`)})`, smin = `(${hi}-${w}*${sp(`(${hi}-${smax})/${w}`)})`;
    const q = pwm ? `v(q${k})` : `v(d${k})`, io = `${m.ilim}*tanh((${q}*v(pvcc)-v(${out}))/${m.rds}/${m.ilim})`;
    const dh = `${sp(`(v(${out})-v(pvcc)-0.7)/0.02`)}`, dl = `${sp(`(0-v(${out})-0.7)/0.02`)}`;
    return [`Bd${k} d${k} 0 V=${smin}/${vs}`,
      pwm ? `Bq${k} q${k} 0 V=u(v(d${k})-v(tri))` : "",
      `Bo${k} 0 ${out} I=${io}-${dh}+${dl}`, `Bs${k} pvcc 0 I=${q}*${io}-${dh}+${m.iq / 4}`].filter(Boolean).join("\n");
  };
  const T = 1 / L.CLASSD_AMPS[model].fsw[0], step = T / 1000;
  const text = `* ${model}
VS pvcc 0 ${vs}
VIN src 0 SIN(0 ${vin} 1k)
C1 src inp 1u
C2 0 inn 1u
RIP inp 0 ${rin}
RIN inn 0 ${rin}
${pwm ? `VT tri 0 PULSE(0 1 0 ${T / 2} ${T / 2 - 1e-12} 1e-12 ${T})` : ""}
${pwm ? `${half("p", sg, "o5")}\n${half("n", -sg, "o6")}` : exported(model)}
L1 o5 x5 10u
R1 x5 o7 0.02
L2 o6 x6 10u
R2 x6 o8 0.02
C7 o7 0 680n
C8 o8 0 680n
RL o7 o8 ${rl}
.options reltol=1e-4
.control
set noaskquit
tran ${step} ${T1} 0 ${pwm ? step : 1e-6}
wrdata ${join(work, model + pwm + ".dat")} v(o7,o8) i(VS) v(o5)
.endc
.end
`;
  const cir = join(work, `${model}${pwm}.cir`);
  writeFileSync(cir, text);
  try { execFileSync(NGSPICE, ["-b", cir], { encoding: "utf8", timeout: 600000, stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { return { error: String(e.stderr || e.message).slice(0, 400) }; }
  const rows = readFileSync(join(work, model + pwm + ".dat"), "utf8").trim().split("\n").map(l => l.trim().split(/\s+/).map(Number));
  return { t: rows.map(r => r[0]), vo: rows.map(r => r[1]), is: rows.map(r => -r[3]), sw: rows.map(r => r[5]) };
}
// averaged, the SPICE export's own subcircuits (TubeSimEngine.Spice.classd, as File ▾ → Export SPICE writes them)
function exported(model) {
  const els = [], m = L.CLASSD_AMPS[model], nodes = { "IN+": "inp", "IN-": "inn", "OUT+": "o5", "OUT-": "o6", PVCC: "pvcc", GND: "0", VDD: "vdd" };
  L.LIB.classd.build({ id: "U", type: "classd", label: "DA1.1", params: Object.assign({}, L.LIB.classd.defaults, { model }) }, p => nodes[p], () => "x", els);
  const out = [];
  els.filter(e => e.kind === "CLASSD").forEach(e => { out.push(...E.Spice.classd(e.model, "CD" + e.part), `XU${e.part} ${e.nodes.join(" ")} CD${e.part}`); });
  if (m.vdd) out.push("VDD vdd 0 12");
  return out.join("\n");
}
const at = (w, tq) => { let lo = 0, hi = w.t.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (w.t[mid] <= tq) lo = mid; else hi = mid; } const f = (tq - w.t[lo]) / ((w.t[hi] - w.t[lo]) || 1); return k => w[k][lo] + f * (w[k][hi] - w[k][lo]); };
const mean = (w, k, f = x => x) => { let s = 0; for (let i = 1; i < w.t.length; i++) if (w.t[i] > T0) { const a = Math.max(w.t[i - 1], T0); s += (f(w[k][i]) + f(w[k][i - 1])) / 2 * (w.t[i] - a); } return s / (T1 - T0); };
const pp = (w, k) => { let hi = -Infinity, lo = Infinity; w.t.forEach((t, i) => { if (t > T0) { hi = Math.max(hi, w[k][i]); lo = Math.min(lo, w[k][i]); } }); return hi - lo; };

for (const [model, vs, rl, vin] of [["TPA3116D2", 24, 4, 0.9], ["TPA3118D2", 24, 8, 0.6], ["TPA3255", 51, 4, 2.4], ["TPA3251", 36, 4, 2]]) {
  if (ONLY && !model.includes(ONLY)) continue;
  const res = {};
  for (const pwm of [false, true]) {
    const a = ours(model, vs, rl, vin, pwm), b = spice(model, vs, rl, vin, pwm), tag = `${model} ${pwm ? "switching" : "averaged"}`;
    if (a.error || b.error) { check(false, `${tag}: ${a.error || b.error}`); continue; }
    res[pwm] = { a, b };
    const swing = pp(b, "vo"), tol = pwm ? 0.02 : 0.01;
    let worst = 0;
    for (let j = 0; j < 400; j++) { const tq = T0 + (T1 - T0) * j / 400, d = Math.abs(at(a, tq)("vo") - at(b, tq)("vo")); worst = Math.max(worst, d); }
    // switching, the waveform carries the ripple: compared after a moving average over one switching period
    if (pwm) {
      const T = 1 / L.CLASSD_AMPS[model].fsw[0], avg = (w, tq) => { let s = 0; for (let k = 0; k < 40; k++) s += at(w, tq - T + T * (k + 0.5) / 40)("vo"); return s / 40; };
      worst = 0;
      for (let j = 0; j < 400; j++) { const tq = T0 + (T1 - T0) * j / 400; worst = Math.max(worst, Math.abs(avg(a, tq) - avg(b, tq))); }
    }
    check(worst <= tol * swing, `${tag}: output within ${(worst / swing * 100).toFixed(2)} % of its ${swing.toFixed(1)} V swing (≤ ${tol * 100} %)`);
    const po = w => mean(w, "vo", v => v * v / rl), ps = w => mean(w, "is") * vs;
    check(Math.abs(po(a) / po(b) - 1) <= tol, `${tag}: speaker ${po(a).toFixed(2)} W, ngspice ${po(b).toFixed(2)} W`);
    check(Math.abs(ps(a) / ps(b) - 1) <= tol, `${tag}: PVCC ${ps(a).toFixed(2)} W, ngspice ${ps(b).toFixed(2)} W`);
  }
  if (res[true] && res[false]) {
    // the ripple: the switching run less its own average over each switching period, peak to peak over the second millisecond
    const T = 1 / L.CLASSD_AMPS[model].fsw[0], K = 40, N = Math.round((T1 - T0) / T) * K;
    const rip = w => { const v = Array.from({ length: N + K }, (_, j) => at(w, T0 - T + (j + 0.5) * T / K)("vo")); let hi = -Infinity, lo = Infinity, s = 0; for (let j = 0; j < K; j++) s += v[j]; for (let j = K; j < N + K; j++) { s += v[j] - v[j - K]; const d = v[j - K / 2] - s / K; hi = Math.max(hi, d); lo = Math.min(lo, d); } return hi - lo; };
    const ra = rip(res[true].a), rb = rip(res[true].b);
    check(Math.abs(ra / rb - 1) <= 0.15, `${model}: ripple across the speaker ${(ra * 1000).toFixed(0)} mV, ngspice ${(rb * 1000).toFixed(0)} mV peak to peak (within 15 %)`);
  }
}
console.log(failed ? `${failed} check(s) failed` : "all class-D checks pass");
process.exit(failed ? 1 : 0);
