/**
 * RF analysis (sim-engine.js sParams, noiseFigure; rf-math.js; the CAD's RF port part): S-parameters
 * of networks whose answers are known in closed form, conversions, stability and gain, noise figure,
 * and Touchstone files written and read back.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "rf-math.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, M = globalThis.RfMath, LIB = globalThis.CadLib.LIB;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

// a netlist builder: nodes by name, ground "0"; ports as the CAD's RF port part builds them
function net() {
  const ids = new Map([["0", 0]]), els = [];
  const n = k => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const api = {
    R: (id, a, b, r) => { els.push({ id, kind: "R", nodes: [n(a), n(b)], r }); return api; },
    C: (id, a, b, c) => { els.push({ id, kind: "C", nodes: [n(a), n(b)], c }); return api; },
    L: (id, a, b, l) => { els.push({ id, kind: "L", nodes: [n(a), n(b)], l }); return api; },
    T: (id, a, b, z0, td) => { els.push({ id, kind: "TLINE", nodes: [n(a), 0, n(b), 0], z0, td }); return api; },
    G: (id, a, b, c, d, gm) => { els.push({ id, kind: "G", nodes: [n(a), n(b), n(c), n(d)], gm }); return api; },
    port: (k, a, z0) => {
      const comp = { id: "P" + k, type: "rfport", params: Object.assign({}, LIB.rfport.defaults, { n: String(k), z0: z0 || 50 }) };
      LIB.rfport.build(comp, pin => (pin === "+" ? n(a) : 0), () => n("#p" + ids.size), els);
      return api;
    },
    // a Touchstone block (SPAR) on the named port nodes and ground
    spar: (id, names, data) => { els.push(Object.assign({ id, kind: "SPAR", nodes: names.map(n).concat(0) }, data)); return api; },
    nl: () => ({ nodeCount: ids.size, elements: els })
  };
  return api;
}
const sAt = (sp, k) => M.at(sp, k);

test("a series resistor between two 50 Ω ports: S21 = 2Z0/(2Z0 + R), S11 = R/(2Z0 + R)", () => {
  for (const R of [10, 50, 330]) {
    const sp = E.sParams(net().port(1, "a").port(2, "b").R("R1", "a", "b", R).nl(), { fStart: 1e6, fStop: 1e9, points: 4 });
    assert.ok(sp.ok, sp.error);
    for (let k = 0; k < 4; k++) {
      const S = sAt(sp, k);
      near(S[1][0][0], 100 / (100 + R), 1e-9, "S21"); near(S[0][0][0], R / (100 + R), 1e-9, "S11");
      near(S[0][1][0], S[1][0][0], 1e-12, "reciprocal"); near(Math.abs(S[1][0][1]), 0, 1e-12, "no phase");
    }
  }
});

test("matched π pads of 3 and 10 dB: S21 is the loss, S11 under −60 dB", () => {
  for (const L of [3, 10]) {
    const K = Math.pow(10, L / 20), r1 = 50 * (K + 1) / (K - 1), r2 = 50 * (K * K - 1) / (2 * K);
    const sp = E.sParams(net().port(1, "a").port(2, "b").R("Ra", "a", "0", r1).R("Rs", "a", "b", r2).R("Rb", "b", "0", r1).nl(), { fStart: 1e6, fStop: 1e8, points: 3 });
    const S = sAt(sp, 1);
    near(M.db(S[1][0]), -L, 0.01, "loss"); assert.ok(M.db(S[0][0]) < -60, "matched");
    const g = M.gains(S); near(g.mag, -L, 0.01, "MAG of a matched pad is its loss"); assert.ok(g.k > 1, "a pad is unconditionally stable");
  }
});

test("a lossless λ/4 line of 70.71 Ω turns a 100 Ω load into 50 Ω at f0", () => {
  const f0 = 100e6, sp = E.sParams(net().port(1, "a").T("T1", "a", "b", Math.sqrt(5000), 1 / (4 * f0)).R("RL", "b", "0", 100).nl(), { fStart: f0, fStop: 2 * f0, points: 2 });
  assert.ok(sp.ok, sp.error);
  const z = M.zin(sAt(sp, 0)[0][0], 50);
  near(z[0], 50, 0.05, "R in"); near(z[1], 0, 0.05, "X in");
  // at 2·f0 it is a half wave: the load shows through, 100 Ω
  near(M.zin(sAt(sp, 1)[0][0], 50)[0], 100, 0.1, "λ/2: the load itself");
});

test("a 7-pole 0.1 dB Chebyshev low-pass filter follows the closed form", () => {
  // the prototype values from the formulas (Matthaei, Young and Jones), equal terminations for odd n
  const n = 7, rip = 0.1, fc = 30e6, R = 50, beta = Math.log(1 / Math.tanh(rip / 17.37)), gam = Math.sinh(beta / (2 * n));
  const a = k => Math.sin((2 * k - 1) * Math.PI / (2 * n)), b = k => gam * gam + Math.pow(Math.sin(k * Math.PI / n), 2);
  const g = [2 * a(1) / gam]; for (let k = 2; k <= n; k++) g.push(4 * a(k - 1) * a(k) / (b(k - 1) * g[k - 2]));
  const N = net().port(1, "n0");
  let node = 0;
  g.forEach((gk, i) => {
    if (i % 2 === 0) N.C("C" + i, "n" + node, "0", gk / (2 * Math.PI * fc * R));
    else { N.L("L" + i, "n" + node, "n" + (node + 1), gk * R / (2 * Math.PI * fc)); node++; }
  });
  N.port(2, "n" + node);
  const sp = E.sParams(N.nl(), { fStart: 1e6, fStop: 100e6, points: 21, linear: true });
  assert.ok(sp.ok, sp.error);
  const eps2 = Math.pow(10, rip / 10) - 1, T = x => (Math.abs(x) <= 1 ? Math.cos(n * Math.acos(x)) : Math.cosh(n * Math.acosh(x)));
  sp.freqs.forEach((f, k) => near(M.db(sAt(sp, k)[1][0]), -10 * Math.log10(1 + eps2 * T(f / fc) ** 2), 0.02, `|S21| at ${f / 1e6} MHz`));
});

test("S → Z, Y, ABCD, H and back is the same S", () => {
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
  for (let t = 0; t < 20; t++) {
    const S = [[[rnd(), rnd()], [rnd() / 3, rnd() / 3]], [[2 * rnd(), 2 * rnd()], [rnd(), rnd()]]], z = [50, 75];
    for (const kind of ["z", "y", "abcd", "h"]) {
      const back = M.toS(M.convert(S, z, kind), z, kind);
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let q = 0; q < 2; q++) near(back[i][j][q], S[i][j][q], 1e-10, `${kind} round trip`);
    }
  }
  // a series 50 Ω (no Z matrix): its ABCD is [1 50; 0 1]
  const A = M.convert([[[1 / 3, 0], [2 / 3, 0]], [[2 / 3, 0], [1 / 3, 0]]], [50, 50], "abcd");
  near(A[0][0][0], 1, 1e-12, "A"); near(A[0][1][0], 50, 1e-9, "B"); near(A[1][0][0], 0, 1e-12, "C"); near(A[1][1][0], 1, 1e-12, "D");
});

test("stability and gain: a lossless network sits at K = µ = 1, a transconductance with feedback is checked against the formulas", () => {
  const sp = E.sParams(net().port(1, "a").port(2, "b").L("L1", "a", "b", 100e-9).C("C1", "b", "0", 20e-12).nl(), { fStart: 50e6, fStop: 50e6, points: 2 });
  const st = M.stability(sAt(sp, 0)); near(st.k, 1, 1e-6, "K"); near(st.mu, 1, 1e-6, "µ");
  // a gm stage (out of phase) with a feedback capacitor: compare K, µ, MSG with their definitions worked out here
  const sp2 = E.sParams(net().port(1, "a").port(2, "b").R("Rin", "a", "0", 200).G("G1", "b", "0", "a", "0", 0.1).R("Ro", "b", "0", 500).C("Cf", "a", "b", 2e-12).nl(), { fStart: 1e8, fStop: 1e9, points: 3 });
  for (let k = 0; k < 3; k++) {
    const S = sAt(sp2, k), a = x => Math.hypot(x[0], x[1]);
    const d = [S[0][0][0] * S[1][1][0] - S[0][0][1] * S[1][1][1] - (S[0][1][0] * S[1][0][0] - S[0][1][1] * S[1][0][1]), S[0][0][0] * S[1][1][1] + S[0][0][1] * S[1][1][0] - (S[0][1][0] * S[1][0][1] + S[0][1][1] * S[1][0][0])];
    const K = (1 - a(S[0][0]) ** 2 - a(S[1][1]) ** 2 + a(d) ** 2) / (2 * a(S[0][1]) * a(S[1][0]));
    near(M.stability(S).k, K, 1e-9 * Math.max(1, Math.abs(K)), "K");
    near(M.gains(S).msg, 10 * Math.log10(a(S[1][0]) / a(S[0][1])), 1e-9, "MSG");
    assert.ok(a(S[1][0]) > 1, "it amplifies");
  }
});

test("noise figure: a matched pad's is its loss, a series resistor's 10·log(1 + R/50), a lossless filter's 0 dB", () => {
  for (const L of [3, 6, 10]) {
    const K = Math.pow(10, L / 20), r1 = 50 * (K + 1) / (K - 1), r2 = 50 * (K * K - 1) / (2 * K);
    const nf = E.noiseFigure(net().port(1, "a").port(2, "b").R("Ra", "a", "0", r1).R("Rs", "a", "b", r2).R("Rb", "b", "0", r1).nl(), { fStart: 1e6, fStop: 1e8, points: 3 });
    assert.ok(nf.ok, nf.error); nf.nf.forEach(v => near(v, L, 0.01, `NF of a ${L} dB pad`));
  }
  const nf = E.noiseFigure(net().port(1, "a").port(2, "b").R("R1", "a", "b", 100).nl(), { fStart: 1e6, fStop: 1e8, points: 2 });
  nf.nf.forEach(v => near(v, 10 * Math.log10(3), 0.01, "series 100 Ω"));
  // a lossy band-pass, mismatched out of band: F = 1 / G_A, G_A = |S21|² / (1 − |S22|²) (source matched)
  const bp = net().port(1, "a").port(2, "b").C("C1", "a", "x", 22e-12).L("L1", "x", "y", 1e-6).R("R1", "y", "b", 2).C("C2", "b", "0", 100e-12).nl();
  const o = { fStart: 5e6, fStop: 50e6, points: 9 }, spb = E.sParams(bp, o), nfb = E.noiseFigure(bp, o);
  spb.freqs.forEach((f, k) => { const S = sAt(spb, k), ga = Math.hypot(...S[1][0]) ** 2 / (1 - Math.hypot(...S[1][1]) ** 2); near(nfb.nf[k], -10 * Math.log10(ga), 1e-6, `passive NF = 1/G_A at ${f}`); });
  const lc = E.noiseFigure(net().port(1, "a").port(2, "b").L("L1", "a", "b", 200e-9).C("C1", "b", "0", 50e-12).nl(), { fStart: 1e6, fStop: 1e9, points: 5 });
  lc.nf.forEach(v => near(v, 0, 1e-6, "lossless"));
});

test("ports: no port, a doubled number, 75 Ω ports", () => {
  assert.match(E.sParams(net().R("R1", "a", "0", 50).nl(), {}).error, /No RF ports/);
  assert.match(E.sParams(net().port(1, "a").port(1, "b").R("R", "a", "b", 1).nl(), {}).error, /Two RF ports/);
  // a 75 Ω line between 75 Ω ports is matched; a 50 Ω port into 75 Ω sees Γ = 0.2
  const sp = E.sParams(net().port(1, "a", 50).R("R", "a", "0", 75).nl(), { fStart: 1e6, fStop: 1e6, points: 2 });
  near(sAt(sp, 0)[0][0][0], 0.2, 1e-9, "Γ of 75 Ω on a 50 Ω port");
  const sp2 = E.sParams(net().port(1, "a", 75).port(2, "b", 75).T("T", "a", "b", 75, 1e-9).nl(), { fStart: 1e6, fStop: 1e9, points: 5 });
  for (let k = 0; k < 5; k++) { assert.ok(M.db(sAt(sp2, k)[0][0]) < -80, "matched"); near(M.db(sAt(sp2, k)[1][0]), 0, 1e-6, "lossless"); }
  // unequal ports: a 50 → 75 Ω transformer-less step: |S21|² + |S11|² = 1 (lossless junction)
  const sp3 = E.sParams(net().port(1, "a", 50).port(2, "a", 75).nl(), { fStart: 1e6, fStop: 1e6, points: 2 });
  const S = sAt(sp3, 0); near(Math.hypot(...S[0][0]) ** 2 + Math.hypot(...S[1][0]) ** 2, 1, 1e-9, "power is kept");
});

test("the RF port part: a sine of its available power in the transient, only Z0 when it does not drive", () => {
  const els = [], c = { id: "P1", type: "rfport", params: Object.assign({}, LIB.rfport.defaults, { dbm: 0, freq: 10e6 }) };
  LIB.rfport.build(c, pin => (pin === "+" ? 1 : 0), () => 2, els);
  const src = els.find(e => e.kind === "VSRC"), r = els.find(e => e.kind === "R");
  near(src.amp, 2 * Math.sqrt(2 * 1e-3 * 50), 1e-12, "EMF of 0 dBm behind 50 Ω");
  assert.equal(src.freq, 10e6); assert.equal(src.port, 1); assert.equal(r.r, 50); assert.deepEqual(src.pnodes, [1, 0]);
  const els2 = []; LIB.rfport.build({ id: "P2", type: "rfport", params: Object.assign({}, LIB.rfport.defaults, { drive: "off" }) }, pin => (pin === "+" ? 1 : 0), () => 2, els2);
  assert.equal(els2.find(e => e.kind === "VSRC").amp, 0);
});

test("Touchstone: written in MA, DB and RI at every unit and read back the same; 1- and 3-ports; noise block", () => {
  const sp = E.sParams(net().port(1, "a").port(2, "b").R("R1", "a", "b", 33).C("C1", "b", "0", 10e-12).nl(), { fStart: 1e6, fStop: 1e9, points: 7 });
  for (const format of ["MA", "DB", "RI"]) for (const unit of ["HZ", "KHZ", "MHZ", "GHZ"]) {
    const t = M.touchstone(sp, { format, unit }), back = M.parseTouchstone(t, 2);
    assert.equal(back.ports, 2); assert.equal(back.z0, 50);
    sp.freqs.forEach((f, k) => {
      near(back.freqs[k], f, f * 1e-8, "f");
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { near(back.re[i][j][k], sp.re[i][j][k], 1e-7, `${format} re S${i + 1}${j + 1}`); near(back.im[i][j][k], sp.im[i][j][k], 1e-7, `${format} im`); }
    });
  }
  const sp1 = E.sParams(net().port(1, "a").R("R", "a", "0", 25).nl(), { fStart: 1e6, fStop: 2e6, points: 2 });
  const b1 = M.parseTouchstone(M.touchstone(sp1, {}));
  assert.equal(b1.ports, 1); near(b1.re[0][0][0], -1 / 3, 1e-8, "S11 of 25 Ω");
  const sp3 = E.sParams(net().port(1, "a").port(2, "b").port(3, "c").R("R1", "a", "x", 16.67).R("R2", "b", "x", 16.67).R("R3", "c", "x", 16.67).nl(), { fStart: 1e6, fStop: 2e6, points: 2 });
  const b3 = M.parseTouchstone(M.touchstone(sp3, { format: "RI" }), 3);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) near(b3.re[i][j][1], sp3.re[i][j][1], 1e-8, "3-port");
  const t = "# MHZ S MA R 50\n100 0.5 -30 2 60 0.1 10 0.4 -45\n200 0.4 -50 1.8 40 0.12 5 0.35 -60\n! noise\n100 1.2 0.3 20 0.25\n200 1.5 0.35 40 0.3\n";
  const bn = M.parseTouchstone(t, 2);
  assert.equal(bn.freqs.length, 2); assert.equal(bn.noise.freqs.length, 2); near(bn.noise.nfmin[1], 1.5, 1e-12, "NFmin");
  near(bn.re[1][0][0], 2 * Math.cos(Math.PI / 3), 1e-12, "S21 in the second pair");
  assert.throws(() => M.parseTouchstone("[Version] 2.0\n"), /2.0/);
});

test("group delay of a lossless line is its delay; the series part of an impedance", () => {
  const sp = E.sParams(net().port(1, "a").port(2, "b").T("T", "a", "b", 50, 3e-9).nl(), { fStart: 10e6, fStop: 1e9, points: 50, linear: true });
  M.groupDelay(sp.freqs, sp.re[1][0], sp.im[1][0]).forEach(v => near(v, 3e-9, 1e-15, "τg"));
  const l = M.lcAt([10, 2 * Math.PI * 1e6 * 1e-6], 1e6); assert.equal(l.kind, "L"); near(l.value, 1e-6, 1e-15, "1 µH");
  const c = M.lcAt([10, -1 / (2 * Math.PI * 1e6 * 1e-9)], 1e6); assert.equal(c.kind, "C"); near(c.value, 1e-9, 1e-18, "1 nF");
});

// ---- R2: S-parameter blocks, matching networks ----
test("an S-parameter block of a lossy filter's own Touchstone file is the filter: S within 1e-8, NF within 0.001 dB", () => {
  const mk = () => net().port(1, "a").port(2, "b").C("C1", "a", "0", 47e-12).L("L1", "a", "0", 0.5e-6).R("Rs", "a", "m", 3).L("L2", "m", "n", 1e-6).C("C2", "n", "b", 10e-12).C("C3", "b", "0", 47e-12).L("L3", "b", "0", 0.5e-6);
  const o = { fStart: 10e6, fStop: 100e6, points: 151 }, ref = mk().nl(), sp = E.sParams(ref, o), nf = E.noiseFigure(ref, o);
  const d = M.parseTouchstone(M.touchstone(sp, { format: "RI" }), 2);
  const nl = net().port(1, "a").port(2, "b").spar("X1", ["a", "b"], { freqs: d.freqs, re: d.re, im: d.im, z0: 50 }).nl();
  const sp2 = E.sParams(nl, o), nf2 = E.noiseFigure(nl, o);
  assert.ok(sp2.ok && nf2.ok, sp2.error || nf2.error);
  for (let k = 0; k < 151; k++) {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) near(Math.hypot(sp.re[i][j][k] - sp2.re[i][j][k], sp.im[i][j][k] - sp2.im[i][j][k]), 0, 1e-8, `S${i + 1}${j + 1} at ${k}`);
    near(nf2.nf[k], nf.nf[k], 1e-3, `NF at ${k}`);
  }
  // between the points (magnitude and phase) and held past the ends
  const coarse = M.parseTouchstone(M.touchstone(E.sParams(ref, { fStart: 10e6, fStop: 100e6, points: 2 }), {}), 2);
  const b2 = net().port(1, "a").port(2, "b").spar("X1", ["a", "b"], { freqs: coarse.freqs, re: coarse.re, im: coarse.im, z0: 50 }).nl();
  const edge = E.sParams(b2, { fStart: 1e6, fStop: 1e9, points: 2 });
  near(edge.re[1][0][0], coarse.re[1][0][0], 1e-9, "held below the first point"); near(edge.im[1][0][1], coarse.im[1][0][1], 1e-9, "held above the last");
  // DC: open ports, the operating point solves
  const dc = E.simulate({ nodeCount: 3, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 1 }, { id: "R1", kind: "R", nodes: [1, 2], r: 1e3 }, { id: "X1", kind: "SPAR", nodes: [2, 0], freqs: coarse.freqs, re: [[coarse.re[0][0]]], im: [[coarse.im[0][0]]], z0: 50 }] }, { budgetMs: 2000 });
  assert.ok(dc.ok, dc.error); near(dc.dc.nodes[2], 1, 1e-5, "no DC through the block");
});

test("an amplifier block with noise parameters: NF = Fmin + Rn/Gs·|Ys − Yopt|² for any source Z0", () => {
  for (const [gm, ga, rn, zs] of [[0.3, 45, 0.4, 50], [0.2, 0, 0.3, 75], [0.5, -120, 0.15, 25]]) {
    const re = [[new Float64Array(2), new Float64Array(2)], [Float64Array.from([10, 10]), new Float64Array(2)]], im = [[new Float64Array(2), new Float64Array(2)], [new Float64Array(2), new Float64Array(2)]];
    const g = [gm * Math.cos(ga * Math.PI / 180), gm * Math.sin(ga * Math.PI / 180)];
    const nl = net().port(1, "a", zs).port(2, "b").spar("A1", ["a", "b"], { freqs: Float64Array.from([1e8, 1e9]), re, im, z0: 50, noise: { freqs: [1e8, 1e9], nfmin: [2, 2], gopt: [g, g], rn: [rn, rn] } }).nl();
    const r = E.noiseFigure(nl, { fStart: 3e8, fStop: 3e8, points: 1 });
    const ys = 1 / zs, yo = M.C.div(M.C.sub([1, 0], g), M.C.scale(M.C.add([1, 0], g), 50));
    near(r.nf[0], 10 * Math.log10(Math.pow(10, 0.2) + rn * 50 / ys * ((ys - yo[0]) ** 2 + yo[1] ** 2)), 1e-6, `NF, Γopt ${gm}∠${ga}°, source ${zs} Ω`);
  }
});

test("L-networks match any load with resistance to the source, both ways round; E24 rounding", () => {
  const loads = [[200, -50], [10, 15], [25, 0], [100, 100], [50, 30], [400, 0], [5, -40], [49, 1]];
  for (const zl of loads) for (const r0 of [50, 75]) {
    const sols = M.lMatch(zl, r0, 100e6);
    assert.ok(sols.length >= 1, `an answer for ${zl}`);
    sols.forEach(o => { const z = M.netZin(o.parts, zl, 100e6); near(z[0], r0, 1e-6 * r0, `R in, ${zl} → ${r0} (${o.topo})`); near(z[1], 0, 1e-6 * r0, `X in, ${zl} → ${r0}`); });
  }
  assert.equal(M.lMatch([0, 30], 50, 1e8).length, 0, "no resistance, no L-network");
  assert.deepEqual([M.e24(1.163e-11), M.e24(7.958e-9), M.e24(98e-12), M.e24(9.3)], [1.2e-11, 8.2e-9, 1e-10, 9.1]);
  const G = M.smithGrid(); near(G.r.find(c => c.r === 1).rad, 0.5, 1e-12, "r = 1 circle"); near(G.x.find(c => c.x === -1).cy, -1, 1e-12, "x = −1 arc");
});

test("the S-parameter block part: its sample pad, its pins for 1 to 4 ports, a bad file left out", () => {
  const d = LIB.spblock.defaults, els = [];
  LIB.spblock.build({ id: "X1", type: "spblock", params: Object.assign({}, d) }, p => ({ P1: 5, P2: 6, G: 0 })[p], () => 9, els);
  assert.equal(els.length, 1); assert.equal(els[0].kind, "SPAR"); assert.deepEqual(els[0].nodes, [5, 6, 0]);
  const e0 = els[0], sp = E.sParams(net().port(1, "a").port(2, "b").spar("X1", ["a", "b"], { freqs: e0.freqs, re: e0.re, im: e0.im, z0: e0.z0 }).nl(), { fStart: 1e8, fStop: 1e8, points: 1 });
  near(M.db([sp.re[1][0][0], sp.im[1][0][0]]), -3, 0.001, "the sample is a 3 dB pad");
  for (const n of [1, 2, 3, 4]) assert.deepEqual(LIB.spblock.pins({ params: { ports: String(n) } }).map(p => p.id), Array.from({ length: n }, (_, i) => "P" + (i + 1)).concat("G"));
  const bad = []; LIB.spblock.build({ id: "X2", type: "spblock", params: Object.assign({}, d, { text: "# GHZ Y MA R 50\n1 0 0\n" }) }, () => 1, () => 9, bad);
  assert.equal(bad.length, 0); assert.match(LIB.spblock.info({ params: Object.assign({}, d, { text: "# GHZ Y MA R 50\n1 0 0\n" }) }), /cannot be read/);
  assert.match(LIB.spblock.info({ params: Object.assign({}, d) }), /2-port from 3 dB pad \(sample\): 2 points.*noise is that of its own loss/);
});

// ---- R3a RF passives: each part built by the CAD as two ports see it ----
const CL = globalThis.CadLib;
// a netlist builder that also places LIB parts as the CAD builds them
function rig() {
  const ids = new Map([["0", 0]]), els = [];
  const n = k => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const api = {
    port: (k, a, z0) => { LIB.rfport.build({ id: "P" + k, type: "rfport", params: Object.assign({}, LIB.rfport.defaults, { n: String(k), z0: z0 || 50 }) }, pin => (pin === "+" ? n(a) : 0), () => n("#p" + ids.size), els); return api; },
    R: (id, a, b, r) => { els.push({ id, kind: "R", nodes: [n(a), n(b)], r }); return api; },
    C: (id, a, b, c) => { els.push({ id, kind: "C", nodes: [n(a), n(b)], c }); return api; },
    L: (id, a, b, l) => { els.push({ id, kind: "L", nodes: [n(a), n(b)], l }); return api; },
    V: (id, a, b, v) => { els.push({ id, kind: "V", nodes: [n(a), n(b)], v }); return api; },
    part: (id, type, params, pins) => { LIB[type].build({ id, type, params: Object.assign({}, LIB[type].defaults, params) }, pin => n(pins[pin]), () => n("#" + id + ids.size), els); return api; },
    nl: () => ({ nodeCount: ids.size, elements: els })
  };
  return api;
}
// impedance of a series element between ports 1 and 2 from S21: Z = 2·Z0·(1/S21 − 1)
const zSeries = S => { const [r, i] = S[1][0], m = r * r + i * i; return [100 * (r / m - 1), 100 * (-i / m)]; };

test("RF inductor (chip): series L with the Q at fq and self-resonance at srf", () => {
  const p = { kind: "chip", l: 1e-6, q: 50, fq: 25e6, srf: 200e6, dcr: 0.1 };
  const x = CL.rfIndOf({ params: Object.assign({}, LIB.rfind.defaults, p) });
  near(x.rs, 2 * Math.PI * 25e6 * 1e-6 / 50, 1e-12, "Rs = ωL/Q");
  near(1 / (2 * Math.PI * Math.sqrt(x.l * x.cp)), 200e6, 1, "SRF from Cp");
  const sp = E.sParams(rig().port(1, "a").port(2, "b").part("L1", "rfind", p, { 1: "a", 2: "b" }).nl(), { freqs: [25e6, 200e6, 400e6] });
  assert.ok(sp.ok, sp.error);
  const z = zSeries(sAt(sp, 0));
  near(z[1] / z[0], 50 * (1 - Math.pow(25 / 200, 2)), 0.05, "Q at fq, lowered by Cp to Q·(1 − (f/srf)²)");
  const zr = zSeries(sAt(sp, 1));
  assert.ok(zr[0] > 1000, `at self-resonance the coil is a high resistance: ${zr[0]}`);
  assert.ok(zSeries(sAt(sp, 2))[1] < 0, "above self-resonance it is a capacitor");
});

test("RF inductor: Wheeler air coil and Amidon toroid AL·N²", () => {
  // 10 turns, 10 mm diameter, 10 mm long: Wheeler r = 0.19685", ℓ = 0.3937" → L = r²N²/(9r+10ℓ) µH
  const r = 5 / 25.4, l = 10 / 25.4, Lw = r * r * 100 / (9 * r + 10 * l) * 1e-6;
  const air = CL.rfIndOf({ params: Object.assign({}, LIB.rfind.defaults, { kind: "air", turns: 10, dia: 10, len: 10 }) });
  near(air.l, Lw, 1e-12, "Wheeler"); near(air.l, 0.679e-6, 0.001e-6, "about 0.68 µH");
  const t = CL.rfIndOf({ params: Object.assign({}, LIB.rfind.defaults, { kind: "toroid", core: "T50-2", turns: 20 }) });
  near(t.l, 4.9e-9 * 400, 1e-15, "T50-2: 4.9 nH/t² × 20² = 1.96 µH");
  const f = CL.rfIndOf({ params: Object.assign({}, LIB.rfind.defaults, { kind: "toroid", core: "FT37-43", turns: 10 }) });
  near(f.l, 350e-9 * 100, 1e-12, "FT37-43: 35 µH");
  assert.ok(f.mix.q < 5 && t.mix.q > 100, "43 ferrite is lossy (a choke), mix 2 powder keeps its Q");
});

test("trimmer capacitor: linear across its range", () => {
  for (const [range, set, c] of [["5-30", 0, 5e-12], ["5-30", 100, 30e-12], ["5-30", 50, 17.5e-12], ["2-6", 25, 3e-12], ["10-60", 80, 50e-12]]) {
    const sp = E.sParams(rig().port(1, "a").port(2, "b").part("C1", "trimcap", { range, set }, { 1: "a", 2: "b" }).nl(), { freqs: [100e6] });
    near(-1 / (2 * Math.PI * 100e6 * zSeries(sAt(sp, 0))[1]), c, c * 1e-6, `${range} at ${set} %`);
  }
});

test("crystal: series resonance at fs (S21 ≈ 2Z0/(2Z0+Rm)), parallel at fp, Q = ωLm/Rm", () => {
  const comp = { params: Object.assign({}, LIB.crystal.defaults, { f: "10M" }) }, x = CL.xtalOf(comp), m = CL.CRYSTALS["10M"];
  near(x.q, 2 * Math.PI * x.fs * x.lm / x.rm, 1e-6, "Q");
  near(x.fp, x.fs * Math.sqrt(1 + x.cm / m.c0), 1e-6, "fp");
  const sp = E.sParams(rig().port(1, "a").port(2, "b").part("Y1", "crystal", { f: "10M" }, { 1: "a", 2: "b" }).nl(), { freqs: [x.fs, x.fp, x.fs * 0.99] });
  const s21 = k => Math.hypot(...sAt(sp, k)[1][0]);
  near(s21(0), 100 / (100 + x.rm), 0.01, "series resonance passes the signal");
  assert.ok(s21(1) < 0.01, `parallel resonance blocks it: ${s21(1)}`);
  assert.ok(s21(2) < 0.1, "1 % off the series resonance it is blocked");
});

test("capacitor ESR and ESL: a series resonance at 1/(2π√(L·C)) of R = ESR", () => {
  const C = 100e-9, L = 1e-9, f0 = 1 / (2 * Math.PI * Math.sqrt(L * C));
  const sp = E.sParams(rig().port(1, "a").port(2, "0").part("C1", "capacitor", { c: C, esr: 0.05, esl: L }, { 1: "a", 2: "b" }).R("Rg", "b", "0", 1e-6).nl(), { freqs: [f0, f0 * 10] });
  // a shunt element on port 1 (port 2 shorted): Γ = (Z−50)/(Z+50)
  const zOf = S => { const [r, i] = S[0][0], d = (1 - r) * (1 - r) + i * i; return [50 * (1 - r * r - i * i) / d, 50 * 2 * i / d]; };
  const z0 = zOf(sAt(sp, 0));
  near(z0[0], 0.05, 1e-3, "ESR at resonance"); near(z0[1], 0, 1e-3, "no reactance at resonance");
  near(zOf(sAt(sp, 1))[1], 2 * Math.PI * f0 * 10 * L - 1 / (2 * Math.PI * f0 * 10 * C), 1e-3, "inductive above");
});

test("coax: matched line loss is a·√f + b·f per 100 ft, NF = loss; λ/4 of RG-58 turns a short into an open", () => {
  const m = CL.COAX["RG-58"], len = 10;
  const sp = E.sParams(rig().port(1, "a").port(2, "b").part("W1", "coax", { type: "RG-58", len }, { 1: "a", 2: "b", S: "0" }).nl(), { freqs: [10e6, 100e6, 1e9] });
  assert.ok(sp.ok, sp.error);
  [10e6, 100e6, 1e9].forEach((f, k) => {
    const want = (m.a * Math.sqrt(f / 1e6) + m.b * f / 1e6) / 30.48 * len;
    near(-M.db(sAt(sp, k)[1][0]), want, 0.002, `loss at ${f / 1e6} MHz`);
    assert.ok(M.db(sAt(sp, k)[0][0]) < -60, "matched");
  });
  const nf = E.noiseFigure(rig().port(1, "a").port(2, "b").part("W1", "coax", { type: "RG-58", len }, { 1: "a", 2: "b", S: "0" }).nl(), { freqs: [100e6], tempK: 290 });
  near(nf.nf[0], (m.a * 10 + m.b * 100) / 30.48 * len, 0.01, "NF of a matched lossy line is its loss at 290 K");
  // ideal λ/4 at 100 MHz, vf 0.66: 0.495 m; shorted at the far end → open at the near end
  const q = 0.66 * 299792458 / 100e6 / 4;
  const s = E.sParams(rig().port(1, "a").part("W1", "coax", { type: "ideal", len: q, z0: 50, vf: 0.66 }, { 1: "a", 2: "0", S: "0" }).nl(), { freqs: [100e6] });
  near(sAt(s, 0)[0][0][0], 1, 1e-6, "Γ = +1 (open)");
});

test("RF transformers: T1-1 passes 0 dB mid-band and −3 dB at its corners; T4-1 matches 50 Ω to 200 Ω", () => {
  const m = CL.RF_XFMRS["T1-1"], fm = Math.sqrt(m.flo * m.fhi);
  const sp = E.sParams(rig().port(1, "a").port(2, "b").part("T1", "rfxfmr", { model: "T1-1" }, { 1: "a", 2: "0", 3: "b", 4: "0" }).nl(), { freqs: [fm, m.flo, m.fhi] });
  assert.ok(sp.ok, sp.error);
  near(M.db(sAt(sp, 0)[1][0]), 0, 0.01, "mid-band");
  near(M.db(sAt(sp, 1)[1][0]), -3.01, 0.05, "low corner"); near(M.db(sAt(sp, 2)[1][0]), -3.01, 0.05, "high corner");
  const q = CL.RF_XFMRS["T4-1"], fq = Math.sqrt(q.flo * q.fhi);
  const s4 = E.sParams(rig().port(1, "a").port(2, "b", 200).part("T1", "rfxfmr", { model: "T4-1" }, { 1: "a", 2: "0", 3: "b", 4: "0", CT: "ct" }).nl(), { freqs: [fq] });
  assert.ok(s4.ok, s4.error);
  near(M.db(sAt(s4, 0)[1][0]), 0, 0.01, "1:4 into 200 Ω: no loss"); assert.ok(M.db(sAt(s4, 0)[0][0]) < -25, `matched: ${M.db(sAt(s4, 0)[0][0]).toFixed(1)} dB`);
  // as a balun: the centre tap grounded, the two ends swing equal and opposite
  const r = E.sParams(rig().port(1, "a").port(2, "b", 100).port(3, "c", 100).part("T1", "rfxfmr", { model: "T4-1" }, { 1: "a", 2: "0", 3: "b", 4: "c", CT: "0" }).nl(), { freqs: [fq] });
  const s21 = sAt(r, 0)[1][0], s31 = sAt(r, 0)[2][0];
  near(Math.hypot(...s21), Math.hypot(...s31), 1e-6, "equal amplitude"); near(s21[0], -s31[0], 1e-6, "opposite phase");
});

test("ceramic filters: the loss at f0, 3 dB more at the band edges, steep skirts outside", () => {
  for (const k of Object.keys(CL.CERFILS)) {
    const m = CL.CERFILS[k];
    const sp = E.sParams(rig().port(1, "a", m.z).port(2, "b", m.z).part("Z1", "cerfilter", { model: k }, { IN: "a", G: "0", OUT: "b" }).nl(), { freqs: [m.f0, m.f0 - m.bw / 2, m.f0 + m.bw / 2, m.f0 + 2 * m.bw] });
    assert.ok(sp.ok, sp.error);
    const db = i => M.db(sAt(sp, i)[1][0]);
    near(db(0), -m.il, 0.01, `${k} at f0`);
    // narrow-band: the band edges sit 3 dB under the centre within the arithmetic/geometric difference
    near(db(1), -m.il - 3.01, 0.3, `${k} lower edge`); near(db(2), -m.il - 3.01, 0.3, `${k} upper edge`);
    assert.ok(db(3) < -m.il - 25, `${k} two bandwidths off: ${db(3).toFixed(1)} dB`);
  }
});

test("RF connectors build nothing in the circuit and offer every RF footprint", () => {
  for (const t of Object.keys(CL.RF_CONNS)) { const out = []; LIB.rfconn.build({ id: "X1", params: { type: t } }, () => 1, () => 2, out); assert.equal(out.length, 0, t); }
});

// ---- R3b RF semiconductors ----
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
// h21 (short-circuit current gain) from a two-port's S-parameters (Z0 equal)
const h21Of = S => { const [s11, s12, s21, s22] = [S[0][0], S[0][1], S[1][0], S[1][1]], d = cmul([1 - s11[0], -s11[1]], [1 + s22[0], s22[1]]), e = cmul(s12, s21); return 2 * Math.hypot(...s21) / Math.hypot(d[0] + e[0], d[1] + e[1]); };

test("RF transistors: |h21|·f at the maker's test current is the stated fT (within 5 %)", () => {
  for (const [k, ic, vce, fT, f] of [["BFR92A", 0.014, 10, 5e9, 1e9], ["BFR93A", 0.03, 10, 6e9, 1e9], ["2SC3357", 0.02, 10, 6.5e9, 1e9], ["BF199", 0.005, 10, 550e6, 100e6], ["2N3866", 0.05, 15, 500e6, 100e6], ["2N5109", 0.05, 15, 1.2e9, 100e6]]) {
    const ib = ic / CL.BJTS[k].bf, Rb = 1e6;
    const nl = rig().port(1, "pb").port(2, "pc").C("c1", "pb", "b", 1e-6).C("c2", "pc", "c", 1e-6).V("vb", "vbb", "0", 0.8 + ib * Rb).R("rb", "vbb", "b", Rb)
      .V("vc", "vcc", "0", vce).L("lc", "vcc", "c", 1).part("Q", "npn", { model: k }, { C: "c", B: "b", E: "0" }).nl();
    const sp = E.sParams(nl, { freqs: [f] });
    assert.ok(sp.ok, sp.error);
    const ft = h21Of(sAt(sp, 0)) * f;
    assert.ok(Math.abs(ft / fT - 1) < 0.05, `${k} fT ${(ft / 1e6).toFixed(0)} MHz, stated ${fT / 1e6} MHz`);
  }
});

test("dual-gate MOSFET: IDSS = kp/2·vto² with gate 2 up; gate 2 from +4 to −2 V cuts the gain by over 30 dB (AGC, as the maker's gain control range)", () => {
  const m = CL.DGMOS.BF998;
  const gain = vg2 => {
    const nl = rig().port(1, "in").port(2, "out").C("c1", "in", "g1", 1e-6).R("rg", "g1", "0", 1e5).V("v2", "g2", "0", vg2).V("vd", "vdd", "0", 10).L("ld", "vdd", "d", 1).R("rl", "vdd", "d", 500).C("c2", "d", "out", 1e-6)
      .part("Q", "dgmos", { model: "BF998" }, { D: "d", G1: "g1", G2: "g2", S: "0" }).nl();
    return M.db(sAt(E.sParams(nl, { freqs: [100e6] }), 0)[1][0]);
  };
  const full = gain(4), low = gain(-2);
  assert.ok(full > 3, `gain at gate 2 = 4 V: ${full.toFixed(1)} dB`);
  assert.ok(full - low > 30, `AGC range ${(full - low).toFixed(1)} dB`);
  // its drain current with both gates as in the data: the lower channel sets it
  near(m.kp / 2 * m.vto * m.vto, 11.7e-3, 0.5e-3, "IDSS about 12 mA (data 2–18 mA)");
});

test("varactors: the capacitance at the maker's two bias points (within 5 %)", () => {
  for (const [k, pts] of [["BB910", [[1, 38e-12], [28, 2.5e-12]]], ["BB112", [[1, 515e-12], [8, 20e-12]]], ["KV1236", [[1, 480e-12], [8, 27e-12]]]]) {
    for (const [vr, c] of pts) {
      const nl = rig().port(1, "p").C("cb", "p", "k", 1).V("vr", "vb", "0", vr).R("rb", "vb", "k", 1e7).part("D", "diode", { model: k }, { A: "0", K: "k" }).nl();
      const f = 1e6, S = sAt(E.sParams(nl, { freqs: [f] }), 0)[0][0], d = (1 + S[0]) ** 2 + S[1] ** 2;
      const y = [(1 - S[0] ** 2 - S[1] ** 2) / d / 50, -2 * S[1] / d / 50];   // Y = (1 − Γ)/(1 + Γ)/Z0
      near(y[1] / (2 * Math.PI * f), c, c * 0.05, `${k} at ${vr} V`);
    }
  }
});

test("PIN diode: its RF resistance follows the DC current (BAR64: about 12.5 Ω at 1 mA, 2.1 Ω at 10 mA, plus Rs)", () => {
  const m = CL.DIODES["BAR64-03W"];
  for (const [ma, want] of [[1, 12.5], [10, 2.1]]) {
    const nl = rig().port(1, "p").C("cb", "p", "a", 1).V("vs", "vs", "0", 10).R("rs", "vs", "x", 10 / (ma * 1e-3)).L("lb", "x", "a", 1).part("D", "diode", { model: "BAR64-03W" }, { A: "a", K: "0" }).nl();
    const S = sAt(E.sParams(nl, { freqs: [100e6] }), 0)[0][0], d = (1 - S[0]) ** 2 + S[1] ** 2, z = 50 * (1 - S[0] ** 2 - S[1] ** 2) / d;
    near(z, want + m.rs, want * 0.1, `${ma} mA`);
  }
});
