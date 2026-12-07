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
