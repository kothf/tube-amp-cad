/**
 * RF ICs (R3c): MMIC gain blocks (ERA-3, MAR-6, PGA-103) against their data sheets' gain, match, noise
 * figure, bias and P1dB; the SA612A mixer's bias, conversion gain and LO leak; the ADE-1 diode-ring
 * mixer's conversion loss and isolation; the AD8307 log detector's law (25 mV/dB, −84 dBm intercept).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "rf-math.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, M = globalThis.RfMath, CL = globalThis.CadLib, LIB = CL.LIB;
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
    sine: (id, a, b, amp, freq) => { els.push({ id, kind: "VSRC", nodes: [n(a), n(b)], wave: "sine", amp, freq, offset: 0 }); return api; },
    part: (id, type, params, pins) => { LIB[type].build({ id, type, params: Object.assign({}, LIB[type].defaults, params) }, pin => n(pins[pin]), () => n("#" + id + ids.size), els); return api; },
    n, nl: () => ({ nodeCount: ids.size, elements: els })
  };
  return api;
}
// a sine's amplitude at f over [t0, t1] (the run's uneven steps read on an even grid)
function fund(r, node, f, t0, t1) {
  const t = r.t, v = r.nodes[node], n = 4000; let re = 0, im = 0, i = 1;
  for (let k = 0; k < n; k++) { const x = t0 + (t1 - t0) * k / n; while (i < t.length - 1 && t[i] < x) i++; const y = v[i - 1] + (v[i] - v[i - 1]) * (x - t[i - 1]) / (t[i] - t[i - 1]); re += y * Math.cos(2 * Math.PI * f * x); im += y * Math.sin(2 * Math.PI * f * x); }
  return 2 * Math.hypot(re, im) / n;
}
function mean(r, node, t0) { const t = r.t, v = r.nodes[node]; let s = 0, w = 0; for (let i = 1; i < t.length; i++) if (t[i] > t0) { s += (v[i] + v[i - 1]) / 2 * (t[i] - t[i - 1]); w += t[i] - t[i - 1]; } return s / w; }
const dbmAmp = dbm => Math.sqrt(2 * 50 * 1e-3 * Math.pow(10, dbm / 10));

// an MMIC as its data sheet's test circuit: capacitors in and out, the bias through a choke (and a resistor from 12 V)
function mmic(model, src) {
  const m = CL.MMICS[model], r = rig();
  if (src) r.sine("g", "s", "0", src.amp, src.f).R("rs", "s", "in", 50).R("rl", "out", "0", 50); else r.port(1, "in").port(2, "out");
  r.C("ci", "in", "i", 1e-6).C("co", "o", "out", 1e-6);
  if (m.gdc) r.V("vs", "vs", "0", m.vd).R("rs", "vs", "vdd", 0.01).L("lc", "vdd", "o", 1e-3); else r.V("vs", "vdd", "0", 12).R("rb", "vdd", "vb", (12 - m.vd) / m.id).L("lc", "vb", "o", 1e-3);
  return r.part("U", "mmic", { model }, { IN: "i", OUT: "o", GND: "0" });
}

test("MMIC gain blocks: gain within 1 dB of the data sheet at each of its frequencies, matched in and out, the noise figure", () => {
  for (const [model, m] of Object.entries(CL.MMICS)) {
    const nl = mmic(model).nl(), sp = E.sParams(nl, { freqs: m.gain.map(g => g[0] * 1e9) });
    assert.ok(sp.ok, sp.error);
    m.gain.forEach(([f, db], k) => {
      const S = M.at(sp, k);
      near(M.db(S[1][0]), db, 1, `${model} gain at ${f} GHz`);
      assert.ok(M.db(S[0][0]) < -20 && M.db(S[1][1]) < -20, `${model} matched at ${f} GHz`);
    });
    const nf = E.noiseFigure(nl, { freqs: [m.gain[0][0] * 1e9] });
    assert.ok(nf.ok, nf.error);
    near(nf.nf[0], m.nf, 0.1, `${model} noise figure`);
  }
});

test("MMIC bias: through the data sheet's resistor it settles at its device voltage; the PGA-103 draws its current from 5 V", () => {
  for (const [model, m] of Object.entries(CL.MMICS)) {
    const r = mmic(model), nl = r.nl(), res = E.simulate(nl, { budgetMs: 20000 });
    assert.ok(res.ok, `${model}: ${res.error}`);
    const v = res.dc.nodes[r.n("o")];
    if (m.gdc) near(v, m.vd, 0.01, `${model} at its supply`);
    else near(v, m.vd, 0.05, `${model} device voltage`);
    // the current through the choke: from the bias resistor's drop, or the supply's own
    const i = m.gdc ? (res.dc.nodes[r.n("vs")] - res.dc.nodes[r.n("vdd")]) / 0.01 : (12 - res.dc.nodes[r.n("vb")]) / ((12 - m.vd) / m.id);
    near(i, m.id, 0.05 * m.id, `${model} current`);
  }
});

test("MMIC P1dB: at the drive that compresses the gain 1 dB, the output is the data sheet's P1dB (ERA-3, 100 MHz)", () => {
  const model = "ERA-3", m = CL.MMICS[model], f = 100e6, T = 1 / f;
  const gain = a => { const r = mmic(model, { amp: a, f }), res = E.transient(r.nl(), { tStop: 2e-5 + 20 * T, tStart: 2e-5, maxStep: T / 50 }); assert.ok(res.ok, res.error); const vo = fund(res, r.n("out"), f, res.t[res.t.length - 1] - 10 * T, res.t[res.t.length - 1]); return { g: 20 * Math.log10(vo / (a / 2)), p: 10 * Math.log10(vo * vo / 100 / 1e-3) }; };
  const g0 = gain(1e-3).g;
  let lo = 0.01, hi = 2;
  for (let k = 0; k < 14; k++) { const mid = Math.sqrt(lo * hi); if (g0 - gain(mid).g < 1) lo = mid; else hi = mid; }
  near(gain(lo).p, m.p1, 0.3, "output P1dB");
});

test("SA612A: inputs and outputs biased inside, 17 dB conversion gain with a 300 mV p-p LO, the LO balanced out", () => {
  const r = rig().V("vcc", "vcc", "0", 6).sine("rf", "rf", "0", 0.01, 10e6).C("c1", "rf", "ina", 100e-9).C("c2", "inb", "0", 100e-9)
    .sine("lo", "lo", "0", 0.15, 9e6).C("c3", "lo", "b6", 100e-9)
    .part("U", "sa612", {}, { INA: "ina", INB: "inb", OUTA: "oa", OUTB: "ob", OSCB: "b6", OSCE: "e7", GND: "0", VCC: "vcc" });
  const res = E.transient(r.nl(), { tStop: 8e-6, maxStep: 2e-9 });
  assert.ok(res.ok, res.error);
  near(mean(res, r.n("ina"), 4e-6), 1.5, 0.05, "IN_A at a quarter of VCC");
  near(mean(res, r.n("oa"), 4e-6), 6 - 0.7 - 0.75, 0.05, "OUT_A: 0.5 mA through 1.5 kΩ from the internal supply");
  assert.ok(mean(res, r.n("b6"), 4e-6) > 5.5 && mean(res, r.n("e7"), 4e-6) > 4.8, "the oscillator transistor biased on");
  const a = fund(res, r.n("oa"), 1e6, 4e-6, 8e-6);
  near(20 * Math.log10(a / 0.01), CL.RF_MIXERS.SA612A.gc, 1, "conversion gain to the 1 MHz IF");
  assert.ok(fund(res, r.n("oa"), 9e6, 4e-6, 8e-6) < 0.01 * a && fund(res, r.n("oa"), 10e6, 4e-6, 8e-6) < 0.01 * a, "double balanced: no LO or RF at the output");
  // the supply current
  const u = rig();
  const s = E.simulate(u.V("vcc", "v6", "0", 6).R("rs", "v6", "vcc", 1).part("U", "sa612", {}, { INA: "a", INB: "a", OUTA: "oa", OUTB: "ob", OSCB: "b6", OSCE: "e7", GND: "0", VCC: "vcc" }).nl(), { budgetMs: 10000 });
  assert.ok(s.ok, s.error);
  near(s.dc.nodes[u.n("v6")] - s.dc.nodes[u.n("vcc")], CL.RF_MIXERS.SA612A.icc, 0.3e-3, "2.4 mA from 6 V");
});

test("ADE-1: about 5 dB conversion loss at +7 dBm LO, 50 Ω at every port; the LO kept off the IF port", () => {
  const A = dbm => 2 * dbmAmp(dbm);
  const r = rig().sine("rf", "s1", "0", A(-20), 10e6).R("r1", "s1", "rf", 50).sine("lo", "s2", "0", A(7), 11e6).R("r2", "s2", "lo", 50).R("rl", "if", "0", 50)
    .part("U", "dbmixer", {}, { RF: "rf", LO: "lo", IF: "if", GND: "0" });
  const res = E.transient(r.nl(), { tStop: 8e-6, maxStep: 2e-9 });
  assert.ok(res.ok, res.error);
  const pIf = 10 * Math.log10(fund(res, r.n("if"), 1e6, 4e-6, 8e-6) ** 2 / 100 / 1e-3);
  assert.ok(-20 - pIf > 4 && -20 - pIf < 6.5, `conversion loss ${(-20 - pIf).toFixed(2)} dB (data sheet 5 typ., 6.5 max.)`);
  const pLo = 10 * Math.log10(fund(res, r.n("if"), 11e6, 4e-6, 8e-6) ** 2 / 100 / 1e-3);
  assert.ok(7 - pLo > 30, `L-I isolation ${(7 - pLo).toFixed(1)} dB`);
});

test("AD8307: 25 mV per dB, 0 V at −84 dBm, within 1 dB from −74 to +10 dBm (10 MHz sine, 52.3 Ω across the input)", () => {
  const out = dbm => {
    const r = rig().V("vps", "vps", "0", 5).sine("s", "s", "0", 2 * dbmAmp(dbm), 10e6).R("rs", "s", "a", 50).C("c1", "a", "inp", 10e-9).C("c2", "inm", "0", 10e-9).R("rt", "a", "0", 52.3)
      .part("U", "logdet", {}, { INP: "inp", INM: "inm", OUT: "out", VPS: "vps", ENB: "vps", COM: "0", OFS: "ofs", INT: "int" });
    const res = E.transient(r.nl(), { tStop: 6e-6, maxStep: 2e-9 });
    assert.ok(res.ok, res.error);
    return mean(res, r.n("out"), 4e-6);
  };
  const v = [-74, -60, -40, -20, 0, 10].map(d => [d, out(d)]);
  v.forEach(([d, x]) => near(x, 0.025 * (d + 84), 0.025, `${d} dBm`));
  near((v[3][1] - v[1][1]) / 40, 0.025, 0.0005, "slope from −60 to −20 dBm");
});
