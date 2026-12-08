/**
 * Large-signal RF tests (rf-large.js, FRS R4): a tanh gain block's P1dB against the closed form, a weak cubic's
 * IIP3 against √(4a1 / (3|a3|)), an ideal multiplier mixer's conversion gain, a Colpitts oscillator's frequency
 * against 1 / (2π√(L·C1C2/(C1 + C2))), and Leeson's phase noise.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "rf-math.js", "rf-large.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, CL = globalThis.CadLib, LIB = CL.LIB, BX = CL.BX, X = globalThis.RfLarge;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

function rig() {
  const ids = new Map([["0", 0]]), els = [];
  const n = k => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const api = {
    port: (k, a) => { LIB.rfport.build({ id: "P" + k, type: "rfport", params: Object.assign({}, LIB.rfport.defaults, { n: String(k), z0: 50 }) }, pin => (pin === "+" ? n(a) : 0), () => n("#p" + ids.size), els); return api; },
    R: (id, a, b, r) => { els.push({ id, kind: "R", nodes: [n(a), n(b)], r }); return api; },
    C: (id, a, b, c) => { els.push({ id, kind: "C", nodes: [n(a), n(b)], c }); return api; },
    L: (id, a, b, l) => { els.push({ id, kind: "L", nodes: [n(a), n(b)], l }); return api; },
    V: (id, a, b, v) => { els.push({ id, kind: "V", nodes: [n(a), n(b)], v }); return api; },
    // a current into node `to` set by an expression of the control nodes' voltages (v(2,0) is the first control)
    B: (id, to, ctl, ast) => { els.push({ id, kind: "B", nodes: [0, n(to)].concat(ctl.map(n)), out: "i", ast }); return api; },
    BJT: (id, c, b, e) => { els.push({ id, kind: "BJT", nodes: [n(c), n(b), n(e)], model: { pol: 1, is: 1e-15, bf: 100, br: 1, vaf: 100, nf: 1, rb: 0, re: 0, ikf: 0 } }); return api; },
    n, nl: () => ({ nodeCount: ids.size, elements: els })
  };
  return api;
}
const V = k => BX.v(k, 0);
// the fundamental of tanh(k·A·sin) by a fine Fourier sum: the closed form the sweep is checked against
const tanhFund = (k, A) => { let s = 0; const N = 4096; for (let i = 0; i < N; i++) { const w = 2 * Math.PI * i / N; s += Math.tanh(k * A * Math.sin(w)) * Math.sin(w); } return 2 * s / N; };

test("a tanh gain block: P1dB from the power sweep matches the closed form within 0.1 dB, harmonics odd", () => {
  // input: port 1 into 50 Ω (matched, V(a) = √(2·50·P)); output: I0·tanh(k·V(a)) into port 2's 50 Ω
  const k = 10, I0 = 0.02, nl = rig().port(1, "a").R("ri", "a", "0", 50).port(2, "b").B("g", "b", ["a"], BX.mul(BX.n(I0), BX.tanh(BX.mul(BX.n(k), V(2))))).nl();
  const r = X.sweep(E, nl, { in: 1, out: 2, f: 10e6, from: -40, to: 0, step: 0.25, harmonics: 3, settle: 1e-7 });
  assert.ok(r.ok, r.error);
  // small-signal gain: 50·I0·k across 50 Ω → (I0·k·50)² power ratio vs available Vin²/(8·50)… V(a) = emf/2
  const g0 = 20 * Math.log10(I0 * k * 50);
  near(r.gain, g0, 0.02, "small-signal gain");
  // P1dB: the input amplitude A where 50·I0·tanhFund = (1 dB below) linear
  let lo = 1e-4, hi = 1;
  for (let i = 0; i < 60; i++) { const A = Math.sqrt(lo * hi); if (20 * Math.log10(tanhFund(k, A) / (k * A)) > -1) lo = A; else hi = A; }
  const pin = 10 * Math.log10(lo * lo / (2 * 50) / 1e-3);
  near(r.p1db.in, pin, 0.1, "input P1dB");
  near(r.p1db.out, pin + g0 - 1, 0.1, "output P1dB");
  const top = r.rows[r.rows.length - 1];
  assert.ok(top.harm[0] < -80, `no 2nd harmonic in an odd law: ${top.harm[0]}`);
  assert.ok(top.harm[1] > -20, `a strong 3rd in compression: ${top.harm[1]}`);
});

test("a weak cubic a1·x + a3·x³: IIP3 from two tones is √(4a1/(3|a3|)) within 0.2 dB, IM3 slope 3", () => {
  const a1 = 0.05, a3 = -2, nl = rig().port(1, "a").R("ri", "a", "0", 50).port(2, "b")
    .B("g", "b", ["a"], BX.add(BX.mul(BX.n(a1), V(2)), BX.mul(BX.n(a3), V(2), V(2), V(2)))).nl();
  const r = X.twoTone(E, nl, { in: 1, out: 2, f: 10e6, df: 100e3, dbm: -35, back: 10, settle: 1e-7 });
  assert.ok(r.ok, r.error);
  const A = Math.sqrt(4 * a1 / (3 * Math.abs(a3))), iip3 = 10 * Math.log10(A * A / (2 * 50) / 1e-3);
  near(r.iip3, iip3, 0.2, "IIP3");
  near(r.oip3, iip3 + 20 * Math.log10(a1 * 50), 0.2, "OIP3 = IIP3 + gain");
  near(r.slope1, 1, 0.02, "fundamental slope"); near(r.slope3, 3, 0.05, "IM3 slope");
});

test("an ideal multiplier mixer: the IF's conversion gain is k·50·A_LO/2 within 0.1 dB, LO leaks nothing", () => {
  const k = 4, nl = rig().port(1, "rf").R("r1", "rf", "0", 50).port(3, "lo").R("r3", "lo", "0", 50).port(2, "if")
    .B("m", "if", ["rf", "lo"], BX.mul(BX.n(k), V(2), BX.v(3, 0))).nl();
  const r = X.mixer(E, nl, { rf: 1, lo: 3, out: 2, frf: 100e6, flo: 90e6, prf: -30, plo: 0, periods: 2, settle: 5e-8 });
  assert.ok(r.ok, r.error);
  near(r.fif, 10e6, 1, "IF");
  const alo = Math.sqrt(2 * 50 * 1e-3), g = 20 * Math.log10(k * 50 * alo / 2);
  near(r.gain, g, 0.1, "conversion gain");
  assert.ok(r.loToIf < -100 && r.rfToIf < -100, `no feed-through: ${r.loToIf} ${r.rfToIf}`);
});

test("a common-base Colpitts oscillator: f = 1/(2π√(L·Cs)) within 0.5 %, it starts, and moves with its supply", () => {
  const L = 10e-6, C1 = 1e-9, C2 = 4.7e-9, Cs = C1 * C2 / (C1 + C2), f0 = 1 / (2 * Math.PI * Math.sqrt(L * Cs));
  const r0 = rig().V("vcc", "vcc", "0", 9).L("l", "vcc", "c", L).C("c1", "c", "e", C1).C("c2", "e", "0", C2)
    .R("re", "e", "0", 1000).R("rb1", "vcc", "b", 10e3).R("rb2", "b", "0", 4.7e3).C("cb", "b", "0", 100e-9).BJT("q", "c", "b", "e");
  const nl = r0.nl();
  const r = X.osc(E, nl, { tStop: 80e-6, maxStep: 1 / (f0 * 200), node: r0.n("c"), tail: 0.25, supply: "vcc" });
  assert.ok(r.ok, r.error);
  near(r.f / f0, 1, 0.005, `frequency (f0 ${f0})`);
  assert.ok(r.amp > 0.5 && r.tUp > 0 && r.tUp < 70e-6, `amplitude ${r.amp}, start-up ${r.tUp}`);
  assert.ok(r.pull && isFinite(r.pull.ppmPerV), "pulling measured");
});

// a crystal as the CAD builds it (Butterworth–Van Dyke): C0 across its pins, Rm-Lm-Cm in series beside it
function xtal(r, id, a, b, { f, rm, cm, c0 }) {
  const lm = 1 / (Math.pow(2 * Math.PI * f, 2) * cm), els = r.nl().elements;
  els.push({ id, kind: "C", nodes: [r.n(a), r.n(b)], c: c0, xtal: f }, { id: id + "#rm", kind: "R", nodes: [r.n(a), r.n(id + "a")], r: rm, internal: true },
    { id: id + "#lm", kind: "L", nodes: [r.n(id + "a"), r.n(id + "b")], l: lm, internal: true }, { id: id + "#cm", kind: "C", nodes: [r.n(id + "b"), r.n(b)], c: cm, internal: true });
  return lm;
}

test("a crystal's small-signal loop: between two capacitors it resonates at 1/(2π√(Lm·Cm·Ct/(Cm + Ct))) exactly, with no gain to start", () => {
  const cm = 16e-15, c0 = 4e-12, C1 = 33e-12, C2 = 33e-12, r = rig().C("c1", "a", "0", C1).C("c2", "b", "0", C2).R("rb", "a", "0", 1e6);
  const lm = xtal(r, "x", "a", "b", { f: 10e6, rm: 30, cm, c0 }), Ct = c0 + C1 * C2 / (C1 + C2), f = 1 / (2 * Math.PI * Math.sqrt(lm * cm * Ct / (cm + Ct)));
  const [x] = X.xtalLoop(E, r.nl());
  near(x.f / f, 1, 2e-7, "frequency");
  assert.ok(!x.starts && x.margin < 0.01, `no start (margin ${x.margin})`);
});

test("a Pierce crystal oscillator: two runs extrapolate the frequency to the small-signal loop's within 10 ppm while it grows, where one run is 300 ppm low", () => {
  // a low-Q crystal (Q 2 000) so that it settles in a short run; the reference is one run at an eighth of the step
  const r = rig().V("vcc", "vcc", "0", 5).R("rc", "vcc", "c", 1000).R("rb", "c", "b", 470e3).C("c1", "b", "0", 33e-12).C("c2", "c", "0", 33e-12).BJT("q", "c", "b", "0");
  xtal(r, "x", "b", "c", { f: 10e6, rm: 500, cm: 16e-15, c0: 4e-12 });
  const nl = r.nl(), o = { tStop: 60e-6, node: r.n("c"), tail: 0.2, pull: 0 };
  const a = X.osc(E, nl, o);
  assert.ok(a.ok, a.error);
  assert.ok(a.xtal[0].starts && a.xtal[0].margin > 1, `margin ${a.xtal[0].margin}`);
  assert.ok(a.richardson, "two runs");
  // still growing (τ ≈ 100 µs) and small at the end of the run: the transient's frequency is the linear loop's
  assert.ok(a.amp < 0.05, `still small: ${a.amp} V`);
  near((a.f - a.xtal[0].f) / a.xtal[0].f * 1e6, 0, 10, "extrapolated against the small-signal loop (ppm)");
  near(a.xtal[0].tau, 1e-4, 2e-5, "τ = 2Lm/(−R − Rm)");
  const ref = X.osc(E, nl, Object.assign({}, o, { maxStep: a.richardson.h / 8 }));
  const fine = ref.richardson.f2 + (ref.richardson.f2 - ref.richardson.f1) / 3;
  near((a.f - fine) / fine * 1e6, 0, 10, "extrapolated against eight times finer steps (ppm)");
  assert.ok(Math.abs(a.richardson.f1 - fine) / fine * 1e6 > Math.abs(a.f - fine) / fine * 1e6, "closer than one run");
});

test("Leeson: L(fm) has the −20 dB/decade slope inside f0/2Q, the floor F·kT/2Ps outside, and 1/f³ under fc", () => {
  const l = X.leeson({ f0: 100e6, q: 50, nf: 6, ps: 0, fc: 10e3, fms: [1e3, 1e4, 1e7, 1e8] });
  assert.ok(l.ok);
  near(l.corner, 1e6, 1e-6, "Leeson corner f0/2Q");
  const floor = 10 * Math.log10(Math.pow(10, 0.6) * 1.380649e-23 * 290 / (2 * 1e-3));
  near(l.points[3].l, floor, 0.01, "floor");
  near(l.at(1e5) - l.at(1e6 / 3), 20 * Math.log10(10 / 3) + 0, 1.5, "about 20 dB/decade under the corner");
  near(l.at(100) - l.at(1000), 30, 0.5, "30 dB/decade under fc");
});
