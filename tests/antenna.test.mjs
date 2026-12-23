/* The antenna part (cad-components.js LIB.antenna): its impedance in the RF analysis, the radiation resistance and
   effective length of each kind against antenna theory, the power a receiver gets from a field, and the AM and FM
   signals in the transient (node --test). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "rf-math.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, M = globalThis.RfMath, L = globalThis.CadLib, LIB = L.LIB, c0 = 299792458;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);
const ant = (kind, more) => { const c = { id: "AE1", type: "antenna", params: Object.assign({}, LIB.antenna.defaults) }; LIB.antenna.fields[0].apply(c, kind); Object.assign(c.params, more); return c; };
// the antenna on node 1 (its other side on ground), n nodes so far
const put = (c, els, n) => { let k = n; LIB.antenna.build(c, id => (id === "2" ? 0 : 1), () => k++, els); return k; };
const port = (els, k) => { LIB.rfport.build({ id: "P1", params: Object.assign({}, LIB.rfport.defaults) }, id => (id === "+" ? 1 : 0), () => k, els); return k + 1; };
const zAt = (c, freqs) => { const els = [], n = put(c, els, 2), nodeCount = port(els, n), sp = E.sParams({ nodeCount, elements: els }, { freqs }); assert.ok(sp.ok, sp.error); return freqs.map((_, k) => M.zin(M.at(sp, k)[0][0], 50)); };

test("the RF analysis sees each kind's impedance, the one its readout works out, on and off resonance", () => {
  for (const kind of Object.keys(L.ANTENNAS)) {
    const c = ant(kind), f0 = c.params.f0, freqs = [0.5, 0.95, 1, 1.05, 2, 3].map(k => k * f0);
    zAt(c, freqs).forEach((z, i) => { const a = L.antennaZ(c.params, freqs[i]), m = Math.hypot(a.r, a.x) * 1e-4 * (1 + Math.hypot(a.r, a.x) / 50); near(z[0], a.r, m, `${kind} R at ${freqs[i]}`); near(z[1], a.x, m, `${kind} X at ${freqs[i]}`); });
    if (["tuned", "mono", "dipole", "folded"].includes(kind)) { const a = L.antennaZ(c.params, f0); near(a.r, c.params.r, 1e-6 * a.r, kind); near(a.x, 0, 1e-6 * a.r, kind); }
  }
});
test("VSWR reaches 2 at the edges of the stated band; the chip antenna's at 2400 and 2500 MHz", () => {
  const p = { ...ant("tuned", {}).params, bw: 4, r: 50, f0: 433.92e6 };
  for (const s of [-1, 1]) near(L.antVswr(L.antennaZ(p, p.f0 * (1 + s * 0.02)), 50), 2, 0.05, "band edge");
  near(L.antVswr(L.antennaZ(p, p.f0), 50), 1, 1e-6, "resonance");
  const c = ant("tuned"); LIB.antenna.fields[1].apply(c, "2450AT18A100");
  for (const f of [2.4e9, 2.5e9]) near(L.antVswr(L.antennaZ(c.params, f), 50), 2, 0.06, `chip at ${f}`);
});
test("effective lengths: λ/π for a dipole, λ/2π for a quarter-wave whip, half its height for a short one, 2πNA/λ for a loop", () => {
  const f = 100e6, lam = c0 / f;
  near(L.antLength(ant("dipole").params, f), lam / Math.PI, 0.01 * lam / Math.PI, "dipole");
  near(L.antLength(ant("mono", { f0: f }).params, f), lam / (2 * Math.PI), 0.01 * lam / (2 * Math.PI), "quarter wave");
  near(L.antLength(ant("whip", { len: 0.7 }).params, 10e6), 0.35, 1e-9, "short whip");
  near(L.antLength(ant("loop", { turns: 10, dloop: 100 }).params, 1e6), 2 * Math.PI * 10 * Math.PI * 0.25 / 299.792458, 1e-6, "loop");
  // a 10 × 100 mm rod of µ 400: µrod about 45 (the demagnetising factor of a 10 : 1 ellipsoid is 0.0203)
  const r = L.antLength(ant("rod").params, 1e6) / (2 * Math.PI * 60 * Math.PI * 25e-6 / 299.792458); near(r, 1 / (1 / 400 + 0.0203 * (1 - 1 / 400)), 0.3, "rod");
});
test("a short whip's radiation resistance is 10·(2πh/λ)², its reactance −60·(ln(h/a) − 1)/(2πh/λ)", () => {
  const p = ant("whip", { len: 1, dia: 3, rg: 0 }).params;
  for (const f of [1e6, 5e6, 15e6]) { const kh = 2 * Math.PI * f / c0, z = L.antennaZ(p, f); near(z.r - 1e-3, 10 * kh * kh, 0.02 * 10 * kh * kh, `Rr at ${f}`); const X = -60 * (Math.log(1 / 0.0015) - 1) / kh; near(z.x, X, 0.05 * Math.abs(X), `X at ${f}`); }
  const z = L.antennaZ({ ...p, rg: 10 }, 5e6); near(z.rad, z.r > 0 ? 1 - 10 / z.r : 0, 1e-9, "the rest is lost in the ground");
});
test("a matched receiver takes E²·λ²·G / (4π·377) from the field", () => {
  const e = 1e-3, f = 100e6, c = ant("dipole", { rx: "on", e, fs: f, f0: f }), els = [], n = put(c, els, 2);
  els.push({ id: "RL", kind: "R", nodes: [1, 0], r: 73 });
  const r = E.simulate({ nodeCount: n, elements: els }, {}); assert.ok(r.ok, r.error); assert.ok(r.tran, "a steady state");
  const v = r.tran.nodes[1]; let s = 0; for (const x of v) s += x * x;
  const want = e * e * Math.pow(c0 / f, 2) * Math.pow(10, 0.215) / (4 * Math.PI * 376.73);
  near(s / v.length / 73, want, 0.01 * want, "power");
});
// the envelope's swing and the carrier in the transient, matched antenna into 50 Ω
function air(more, tStop) {
  const els = [], n = put(ant("matched", Object.assign({ rx: "on", e: 1, fs: 1e6, fa: 10e3 }, more)), els, 2);
  els.push({ id: "RL", kind: "R", nodes: [1, 0], r: 50 });
  const r = E.transient({ nodeCount: n, elements: els }, { tStop, maxStep: 2e-8 }); assert.ok(r.ok, r.error);
  return r;
}
test("AM: the envelope swings by the depth set; the carrier alone in the steady state", () => {
  const r = air({ mod: "am", depth: 50 }, 200e-6), y = r.nodes[1], half = Math.SQRT2 * L.antLength(ant("matched").params, 1e6) / 2;
  const peak = (a, b) => { let m = 0; r.t.forEach((t, i) => { if (t >= a && t < b) m = Math.max(m, Math.abs(y[i])); }); return m; };
  near(peak(23e-6, 27e-6) / half, 1.5, 0.02, "crest at a quarter of the audio period"); near(peak(73e-6, 77e-6) / half, 0.5, 0.02, "trough at three quarters");
});
test("FM: the carrier runs fc + deviation at the tone's crest", () => {
  const r = air({ mod: "fm", dev: 100e3 }, 200e-6), y = r.nodes[1], x = [];
  for (let i = 1; i < y.length; i++) if (y[i - 1] < 0 && y[i] >= 0) x.push(r.t[i - 1] - y[i - 1] / (y[i] - y[i - 1]) * (r.t[i] - r.t[i - 1]));
  const f = (a, b) => { const q = x.filter(t => t >= a && t < b); return (q.length - 1) / (q[q.length - 1] - q[0]); };
  near(f(95e-6, 105e-6), 1.1e6, 5e3, "highest"); near(f(45e-6, 55e-6), 0.9e6, 5e3, "lowest");
});
