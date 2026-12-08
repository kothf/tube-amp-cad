/* Large-signal RF tests (FRS R4), run on the engine's free transient: the circuit's RF ports (Sources › RF port, a sine
   EMF behind Z0) are set to the test's frequencies and powers, the run goes on until the bias and the coupling parts
   have settled, and the output port's voltage is read over a whole number of periods by a discrete Fourier sum. Powers
   are in dBm: available power at an input port (into a matched load), delivered power into the output port's Z0.
     sweep(E, nl, o)   power sweep at one frequency: Pout, gain and harmonics against Pin; P1dB (input and output)
     twoTone(E, nl, o) two tones f1 and f2 = f1 + Δf: IM3 and IM5 in dBc, OIP3 and IIP3 from the slopes of two levels
     mixer(E, nl, o)   RF and LO ports, IF at |fRF − fLO| at the output port: conversion gain, LO and RF leakage
     osc(E, nl, o)     an oscillator from power-on: start-up time, frequency from period-averaged zero crossings,
                       amplitude, harmonics, and the pulling with its supply (a second run at the supply × (1 + δ))
     xtalLoop(E, nl)   each crystal's small-signal loop: oscillation frequency, the negative resistance its arm sees,
                       the start-up margin −R/Rm and the envelope's growth rate (osc() adds it as .xtal)
     leeson(o)         phase noise L(fm) by Leeson's formula from the loaded Q, the active part's noise figure and the power
   Each returns { ok: true, … } or { ok: false, error }. The netlist is not changed (each run works on a copy). */
(function (root) {
  "use strict";
  const TWO_PI = 2 * Math.PI;
  const dbm = w => 10 * Math.log10(Math.max(w, 1e-30) / 1e-3);
  // the EMF amplitude behind z0 that makes p dBm available
  const emf = (p, z0) => 2 * Math.sqrt(2 * Math.pow(10, (p - 30) / 10) * z0);
  const clone = nl => ({ nodeCount: nl.nodeCount, elements: nl.elements.map(e => Object.assign({}, e)) });
  const portsOf = nl => nl.elements.filter(e => e.kind === "VSRC" && e.port);
  function port(nl, n) { const p = portsOf(nl).find(e => e.port === n); return p || null; }
  // set a port's drive (f 0 or amp 0: only its Z0)
  function drive(nl, n, f, p) { const e = port(nl, n); if (!e) return null; e.freq = f > 0 ? f : 0; e.amp = f > 0 && isFinite(p) ? emf(p, e.z0) : 0; e.phase = 0; e.offset = 0; return e; }
  // a second tone in series with a port's source: a new node between them
  function addTone(nl, e, f, p) {
    const x = nl.nodeCount++, neg = e.nodes[1];
    e.nodes = [e.nodes[0], x];
    nl.elements.push({ id: e.id + "#tone2", kind: "VSRC", nodes: [x, neg], wave: "sine", freq: f, amp: emf(p, e.z0), offset: 0, phase: 0, internal: true });
  }
  // the voltage across a port (its + and − nodes) over the run
  function across(r, e) { const a = r.nodes[e.pnodes[0]], b = e.pnodes[1] ? r.nodes[e.pnodes[1]] : null; return Array.from(a, (v, i) => v - (b ? b[i] : 0)); }
  // the amplitude at each f over [t0, t1] (t1 − t0 a whole number of periods of every f): the run's uneven points are
  // read on an even grid by cubic Lagrange interpolation through the four nearest points (error ∝ step⁴, where a
  // trapezoid sum on the points themselves loses (π·step/T)²/3, 0.05 dB at 24 points a period), then summed
  function dft(t, v, t0, t1, fs) {
    const fmax = Math.max.apply(null, fs.concat([1 / (t1 - t0)])), M = Math.max(2048, Math.ceil((t1 - t0) * fmax * 64)), h = (t1 - t0) / M;
    const out = fs.map(() => [0, 0]), n = t.length;
    let i = 1;
    for (let k = 0; k < M; k++) {
      const x = t0 + k * h;
      while (i < n - 1 && t[i] < x) i++;
      const j = Math.max(0, Math.min(n - 4, i - 2));
      let y = 0;
      for (let a = j; a < j + 4; a++) { let w = 1; for (let b = j; b < j + 4; b++) if (b !== a) w *= (x - t[b]) / (t[a] - t[b]); y += w * v[a]; }
      for (let q = 0; q < fs.length; q++) { const ph = TWO_PI * fs[q] * x; out[q][0] += y * Math.cos(ph); out[q][1] += y * Math.sin(ph); }
    }
    return out.map(([c, s], q) => (fs[q] === 0 ? Math.abs(c) / M : 2 * Math.hypot(c, s) / M));
  }
  // delivered power into a port's z0 from a peak amplitude
  const pOut = (a, z0) => dbm(a * a / (2 * z0));
  function check(nl, o, need) {
    for (const n of need) if (!port(nl, n)) return `No RF port ${n}: place an RF port (Sources › RF) numbered ${n}`;
    if (!(o.f > 0) && o.f !== undefined) return "Set the frequency";
    return null;
  }
  function run(E, nl, tStop, tStart, maxStep, extra) {
    const r = E.transient(nl, Object.assign({ tStop, tStart, maxStep, budgetMs: 60000 }, extra || {}));
    if (!r.ok) return { ok: false, error: r.error || "The transient run failed" };
    return r;
  }
  // settle: periods of f (or a time) before the measurement; window: periods measured
  const settleOf = (o, f) => (o.settle > 0 ? +o.settle : 60 / f);

  // ---- power sweep ----
  function sweep(E, nl0, o) {
    const inP = +o.in || 1, outP = +o.out || 2, f = +o.f, err = check(nl0, o, [inP, outP]); if (err) return { ok: false, error: err };
    const from = isFinite(+o.from) ? +o.from : -30, to = isFinite(+o.to) ? +o.to : 10, step = Math.max(0.1, +o.step || 1), H = Math.max(1, Math.min(9, +o.harmonics || 3));
    const levels = []; for (let p = from; p <= to + 1e-9; p += step) levels.push(+p.toFixed(6));
    if (levels.length > 201) return { ok: false, error: "Too many levels: at most 201 (widen the step)" };
    const ts = settleOf(o, f), win = (o.periods > 0 ? +o.periods : 10) / f, ms = 1 / (f * Math.max(24, 8 * H));
    const rows = [];
    for (let k = 0; k < levels.length; k++) {
      const nl = clone(nl0); portsOf(nl).forEach(e => drive(nl, e.port, 0, 0));
      drive(nl, inP, f, levels[k]); const out = port(nl, outP);
      const r = run(E, nl, ts + win, ts, ms); if (!r.ok) return Object.assign(r, { at: levels[k] });
      const v = across(r, out), hs = dft(r.t, v, ts, ts + win, Array.from({ length: H }, (_, i) => (i + 1) * f));
      const po = hs.map(a => pOut(a, out.z0));
      rows.push({ pin: levels[k], pout: po[0], gain: po[0] - levels[k], harm: po.slice(1).map(p => p - po[0]) });
      if (o.onProgress) o.onProgress((k + 1) / levels.length);
    }
    // small-signal gain: the first level's; P1dB where the gain is 1 dB below it (linear interpolation)
    const g0 = rows[0].gain;
    let p1 = null;
    for (let k = 1; k < rows.length; k++) if (rows[k].gain <= g0 - 1) { const a = rows[k - 1], b = rows[k], u = (a.gain - (g0 - 1)) / (a.gain - b.gain); p1 = { in: a.pin + u * (b.pin - a.pin), out: a.pout + u * (b.pout - a.pout) }; break; }
    return { ok: true, f, rows, gain: g0, p1db: p1 };
  }

  // ---- two-tone test ----
  function twoTone(E, nl0, o) {
    const inP = +o.in || 1, outP = +o.out || 2, err = check(nl0, o, [inP, outP]); if (err) return { ok: false, error: err };
    const df = +o.df > 0 ? +o.df : +o.f / 100, f1 = Math.max(df, Math.round(+o.f / df) * df), f2 = f1 + df, p = isFinite(+o.dbm) ? +o.dbm : -20;
    const back = isFinite(+o.back) && +o.back > 0 ? +o.back : 10;
    const ts = settleOf(o, f1), win = (o.periods > 0 ? Math.round(+o.periods) : 1) / df, ms = 1 / (f2 * 40);
    const at = pin => {
      const nl = clone(nl0); portsOf(nl).forEach(e => drive(nl, e.port, 0, 0));
      const e = drive(nl, inP, f1, pin); addTone(nl, e, f2, pin); const out = port(nl, outP);
      const r = run(E, nl, ts + win, ts, ms); if (!r.ok) return r;
      const fs = [f1, f2, 2 * f1 - f2, 2 * f2 - f1, 3 * f1 - 2 * f2, 3 * f2 - 2 * f1].map(Math.abs);
      const a = dft(r.t, across(r, out), ts, ts + win, fs).map(x => pOut(x, out.z0));
      const fund = (a[0] + a[1]) / 2, im3 = Math.max(a[2], a[3]), im5 = Math.max(a[4], a[5]);
      return { ok: true, pin, fund, im3, im5, tones: a };
    };
    const hi = at(p); if (!hi.ok) return hi;
    if (o.onProgress) o.onProgress(0.5);
    const lo = at(p - back); if (!lo.ok) return lo;
    // the slopes between the two levels (1 and 3 for a weak cubic); the lines meet at the intercept
    const s1 = (hi.fund - lo.fund) / back, s3 = (hi.im3 - lo.im3) / back;
    const x = s3 - s1 > 0.2 ? (hi.fund - hi.im3) / (s3 - s1) : (hi.fund - hi.im3) / 2;
    const oip3 = hi.fund + s1 * x, iip3 = hi.pin + x;
    return { ok: true, f1, f2, df, pin: p, gain: hi.fund - p, fund: hi.fund, im3: hi.im3 - hi.fund, im5: hi.im5 - hi.fund, slope1: s1, slope3: s3, oip3, iip3, simple: { oip3: hi.fund + (hi.fund - hi.im3) / 2 }, lo, hi };
  }

  // ---- mixer ----
  function mixer(E, nl0, o) {
    const rfP = +o.rf || 1, loP = +o.lo || 3, ifP = +o.out || 2, err = check(nl0, {}, [rfP, loP, ifP]); if (err) return { ok: false, error: err };
    const frf = +o.frf, flo = +o.flo, prf = isFinite(+o.prf) ? +o.prf : -30, plo = isFinite(+o.plo) ? +o.plo : 7;
    if (!(frf > 0) || !(flo > 0) || frf === flo) return { ok: false, error: "Set the RF and LO frequencies (not equal)" };
    const fif = Math.abs(frf - flo);
    // a window of whole periods of the IF that is also whole periods of the RF and LO (they are rounded to it)
    const n = Math.max(1, Math.round(+o.periods || 4)), T = n / fif, kr = Math.round(frf * T), kl = Math.round(flo * T);
    const fr = kr / T, fl = kl / T, fi = Math.abs(fr - fl);
    const ts = o.settle > 0 ? +o.settle : Math.max(60 / Math.min(fr, fl), 2 / fi), ms = 1 / (Math.max(fr, fl) * 30);
    const nl = clone(nl0); portsOf(nl).forEach(e => drive(nl, e.port, 0, 0));
    drive(nl, rfP, fr, prf); drive(nl, loP, fl, plo); const out = port(nl, ifP);
    const r = run(E, nl, ts + T, ts, ms); if (!r.ok) return r;
    const fs = [fi, fl, fr, fr + fl, 2 * fl - fr > 0 ? Math.abs(2 * fl - fr) : 2 * fr - fl];
    const a = dft(r.t, across(r, out), ts, ts + T, fs).map(x => pOut(x, out.z0));
    return { ok: true, frf: fr, flo: fl, fif: fi, prf, plo, pif: a[0], gain: a[0] - prf, loLeak: a[1], rfLeak: a[2], sum: a[3], loToIf: a[1] - plo, rfToIf: a[2] - prf };
  }

  // ---- oscillator ----
  // zero crossings (rising) of v − its mean over the last part of the run
  function crossings(t, v, from) {
    let s = 0, w = 0; for (let i = 1; i < t.length; i++) if (t[i] > from) { s += (v[i] + v[i - 1]) / 2 * (t[i] - t[i - 1]); w += t[i] - t[i - 1]; }
    const m = w ? s / w : 0, x = [];
    for (let i = 1; i < t.length; i++) if (t[i] > from && v[i - 1] < m && v[i] >= m) x.push(t[i - 1] + (m - v[i - 1]) / (v[i] - v[i - 1]) * (t[i] - t[i - 1]));
    return { mean: m, x };
  }
  function oscOnce(E, nl, o) {
    const tStop = +o.tStop, ms = o.maxStep > 0 ? +o.maxStep : tStop / 20000;
    const r = run(E, nl, tStop, 0, ms, Object.assign({ uic: true }, o.budget ? { budgetMs: o.budget } : {})); if (!r.ok) return r;
    let v;
    if (o.port) { const e = port(nl, +o.port); if (!e) return { ok: false, error: `No RF port ${o.port}` }; v = across(r, e); }
    else if (o.node > 0) v = Array.from(r.nodes[o.node]);
    else return { ok: false, error: "Pick the oscillator's output: an RF port (a load) or a net" };
    const t = r.t, from = t[t.length - 1] * (1 - (o.tail > 0 ? +o.tail : 0.3));
    const c = crossings(t, v, from);
    if (c.x.length < 4) return { ok: false, error: "It does not oscillate (or not enough cycles at the end of the run): run longer, or check the loop gain", t, v };
    const N = c.x.length - 1, f = N / (c.x[N] - c.x[0]);
    // amplitude and harmonics over the whole periods between the first and last crossing
    const H = Math.max(1, Math.min(9, +o.harmonics || 5)), hs = dft(t, v, c.x[0], c.x[N], Array.from({ length: H }, (_, i) => (i + 1) * f));
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < t.length; i++) if (t[i] >= c.x[0]) { lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); }
    // start-up: when the envelope (each cycle's peak deviation from the mean) first reaches 90 % of the settled amplitude
    const amp = (hi - lo) / 2, mean = c.mean;
    // (after the last cycle below it: the power-on step's own swing at the start is not the oscillation)
    let tUp = null, pk = 0, last = 0, low = 0;
    for (let i = 1; i < t.length; i++) { const d = Math.abs(v[i] - mean); if (d > pk) pk = d; if (t[i] - last > 1 / f) { if (pk < 0.9 * amp) low = t[i]; else if (tUp === null || tUp < low) tUp = t[i]; pk = 0; last = t[i]; } }
    if (tUp !== null && tUp < low) tUp = null;
    const e = o.port ? port(nl, +o.port) : null;
    return { ok: true, f, amp, pp: hi - lo, mean, harm: hs.slice(1).map(a => 20 * Math.log10(Math.max(a, 1e-30) / hs[0])), fund: hs[0], pout: e ? pOut(hs[0], e.z0) : null, tUp, cycles: N };
  }
  // A crystal oscillator's small-signal loop, crystal by crystal: the circuit linearised at its operating point, the
  // crystal's motional arm (Rm, Lm, Cm) taken out and the impedance Zext = R + jX the rest presents across its pins
  // (C0 included) solved near its resonance. It oscillates where X + ωLm − 1/(ωCm) = 0 (solved for ω with X at the
  // last ω: X changes slowly where the arm's reactance changes fast), and starts if −R > Rm: the margin −R/Rm (5 or
  // more is the usual design rule), and the envelope grows as e^(αt), α = (−R − Rm)/(2Lm). Exact to parts per
  // million where the transient's frequency, from a run of thousands of cycles, is a few hundred ppm off.
  function xtalLoop(E, nl0) {
    const out = [];
    nl0.elements.filter(e => e.kind === "C" && e.xtal > 0).forEach(x => {
      const rm = nl0.elements.find(e => e.id === x.id + "#rm"), lm = nl0.elements.find(e => e.id === x.id + "#lm"), cm = nl0.elements.find(e => e.id === x.id + "#cm");
      if (!rm || !lm || !cm) return;
      const nl = clone(nl0), [a, b] = x.nodes, drop = new Set([rm.id, lm.id, cm.id]);
      nl.elements = nl.elements.filter(e => !drop.has(e.id));
      portsOf(nl).forEach(e => drive(nl, e.port, 0, 0));
      nl.elements.push({ id: "#xt", kind: "I", nodes: [b, a], i: 0, internal: true });
      const zAt = f => {
        const r = E.acSweep(nl, { freqs: [f], inputs: [{ id: "#xt", mag: 1 }] });
        if (!r.ok) return null;
        return [(a ? r.re[a][0] : 0) - (b ? r.re[b][0] : 0), (a ? r.im[a][0] : 0) - (b ? r.im[b][0] : 0)];
      };
      const L = lm.l, C = cm.c, fs = 1 / (TWO_PI * Math.sqrt(L * C));
      let f = fs, z = null;
      for (let i = 0; i < 6; i++) {
        z = zAt(f); if (!z) return;
        const w = (-z[1] + Math.sqrt(z[1] * z[1] + 4 * L / C)) / (2 * L), f2 = w / TWO_PI;
        const done = Math.abs(f2 - f) < 1e-4 * f / 1e6; f = f2; if (done) break;
      }
      z = zAt(f); if (!z) return;
      const alpha = (-z[0] - rm.r) / (2 * L);
      out.push({ id: x.id, fs, f, ppm: (f / fs - 1) * 1e6, r: z[0], x: z[1], rm: rm.r, margin: -z[0] / rm.r, starts: -z[0] > rm.r, alpha, tau: alpha > 0 ? 1 / alpha : null });
    });
    return out;
  }
  // With a crystal in the circuit the step is set by its frequency (200 a period, or o.maxStep if shorter) and the
  // run is made twice, the second at half the step: the transient's period error goes as the step squared, so the
  // two frequencies extrapolate (Richardson) to the exact one, f2 + (f2 − f1)/3: within 10 ppm of ngspice at
  // 0.1 ns steps (example 29: 10.00380 MHz both), where one run is ~100 ppm low. The pulling run then takes the first run's step and is
  // read against it (the same error both sides).
  function osc(E, nl0, o) {
    if (!(+o.tStop > 0)) return { ok: false, error: "Set the run's length" };
    const nl = clone(nl0); portsOf(nl).forEach(e => drive(nl, e.port, 0, 0));
    const xt = xtalLoop(E, nl0), fx = xt.length ? Math.max.apply(null, xt.map(x => x.f)) : 0;
    const fine = fx > 0, h = fine ? Math.min(+o.maxStep > 0 ? +o.maxStep : Infinity, 1 / (200 * fx)) : +o.maxStep, prog = (k, n) => (o.onProgress ? o.onProgress(k / n) : null);
    const n = (fine ? 2 : 1) + (isFinite(+o.pull) && +o.pull === 0 ? 0 : 1);
    const a = oscOnce(E, nl, Object.assign({}, o, fine ? { maxStep: h, budget: 600000 } : {}));
    if (!a.ok) {
      const no = xt.find(x => !x.starts);
      if (no) a.error = `It does not oscillate: the crystal's arm sees −R = ${(-no.r).toFixed(1)} Ω against its Rm of ${no.rm.toFixed(1)} Ω, too little gain to start (more loop gain, or other capacitors)`;
      if (xt.length) a.xtal = xt; return a;
    }
    if (xt.length) a.xtal = xt;
    const f1 = a.f;
    if (fine) {
      prog(1, n);
      const b = oscOnce(E, nl, Object.assign({}, o, { maxStep: h / 2, budget: 600000 }));
      if (b.ok) { Object.assign(a, b); a.f = b.f + (b.f - f1) / 3; a.richardson = { h, f1, f2: b.f }; }
    }
    let pull = null;
    // the supply: the named DC source, or the one with the largest voltage
    const sup = o.supply ? nl.elements.find(e => e.id === o.supply) : nl.elements.filter(e => e.kind === "V" && isFinite(+e.v)).sort((x, y) => Math.abs(+y.v) - Math.abs(+x.v))[0];
    const d = isFinite(+o.pull) ? +o.pull : 0.05;
    if (sup && d) {
      prog(n - 1, n);
      const nl2 = clone(nl), s2 = nl2.elements.find(e => e.id === sup.id); s2.v = +sup.v * (1 + d);
      const b = oscOnce(E, nl2, Object.assign({}, o, fine ? { maxStep: h, budget: 600000 } : {}));
      if (b.ok) pull = { supply: sup.id, v: +sup.v, dv: +sup.v * d, df: b.f - f1, hzPerV: (b.f - f1) / (+sup.v * d), ppmPerV: (b.f - f1) / f1 * 1e6 / (+sup.v * d) };
    }
    return Object.assign(a, { pull });
  }


  // ---- Leeson ----
  // L(fm) = 10·log10( F·k·T / (2·Ps) · (1 + (f0 / (2·QL·fm))²) · (1 + fc / fm) ), dBc/Hz
  function leeson(o) {
    const f0 = +o.f0, Q = +o.q, F = Math.pow(10, (+o.nf || 6) / 10), Ps = Math.pow(10, ((isFinite(+o.ps) ? +o.ps : 0) - 30) / 10), fc = +o.fc || 0, T = +o.tempK || 290;
    if (!(f0 > 0) || !(Q > 0)) return { ok: false, error: "Leeson needs the frequency and the loaded Q" };
    const k = 1.380649e-23, at = fm => 10 * Math.log10(F * k * T / (2 * Ps) * (1 + Math.pow(f0 / (2 * Q * fm), 2)) * (1 + fc / fm));
    const fms = o.fms || [100, 1e3, 1e4, 1e5, 1e6];
    return { ok: true, f0, q: Q, nf: +o.nf || 6, ps: isFinite(+o.ps) ? +o.ps : 0, fc, corner: f0 / (2 * Q), points: fms.map(fm => ({ fm, l: at(fm) })), at };
  }

  root.RfLarge = { sweep, twoTone, mixer, osc, xtalLoop, leeson, dft, emf, dbm };
})(typeof window !== "undefined" ? window : globalThis);
