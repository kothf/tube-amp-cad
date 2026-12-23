/* Does it oscillate? The oscillator instrument's arithmetic, no DOM: how to run a circuit that makes its own
   signal (an oscillator, a timer, a transmitter) over time, and what the record says: whether the oscillation
   starts, grows, holds or dies away, its frequency and level, its harmonics, and with an audio generator in
   the circuit the amplitude modulation, its distortion and the frequency deviation.
   A steady-state simulation cannot tell: it leaves an oscillator resting at its operating point. */
(function (root) {
  "use strict";
  const PER = 40;             // steps in a cycle, at least
  const MOD_CYCLES = 20000;   // carrier cycles a run may take to show the modulation
  // how to run it: hz the frequency expected, fa the audio generator's (0: none), stretch 1, 4, 16…: a longer run
  // for an oscillation that is still growing. A slow circuit runs from switch-on; a fast one from its operating
  // point with a nudge, because its bias would take far more cycles than a run can hold to settle from zero.
  // win: the last piece of the run, looked at against the piece before it
  function plan(hz, fa, stretch) {
    const k = stretch || 1, T = 1 / hz, slow = hz <= 20e3;
    const mod = fa > 0 && fa < hz / 20 && 5 * hz / fa <= MOD_CYCLES;
    let win = Math.max(slow ? 10 * T : 100 * T, mod ? 2 / fa : 0) * k;
    // (whole audio periods, so the modulation does not look like a change of level)
    if (mod) win = Math.max(1, Math.round(win * fa)) / fa;
    const stop = slow ? Math.max(0.1 * k, 3 * win) : 2 * win + 200 * T * k;
    return { start: slow ? "zero" : "kick", stop, step: T / PER, win, from: stop - 2 * win, mod };
  }
  const at = (t, x) => { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; };
  function range(y, i0, i1) { let mn = Infinity, mx = -Infinity; for (let i = i0; i < i1; i++) { if (y[i] < mn) mn = y[i]; if (y[i] > mx) mx = y[i]; } return { mn, mx, pp: i1 > i0 ? mx - mn : 0 }; }
  // the rising crossings of the middle in [i0, i1), each time straight between points, with some hysteresis
  function crossings(t, y, i0, i1) {
    const r = range(y, i0, i1), mid = (r.mn + r.mx) / 2, h = 0.04 * r.pp, out = [];
    let low = false, x = null;
    for (let i = i0 + 1; i < i1; i++) {
      if (y[i - 1] < mid && y[i] >= mid) x = t[i - 1] + (mid - y[i - 1]) / (y[i] - y[i - 1]) * (t[i] - t[i - 1]);
      if (y[i] < mid - h) low = true;
      else if (low && y[i] > mid + h && x !== null) { out.push(x); low = false; }
    }
    return out;
  }
  // least squares: the weights of the columns in y (few columns, so the normal equations do)
  function fit(cols, y) {
    const n = cols.length, A = cols.map((a, i) => cols.map((b, j) => { if (j < i) return 0; let s = 0; for (let k = 0; k < y.length; k++) s += a[k] * b[k]; return s; }).concat(a.reduce((s, v, k) => s + v * y[k], 0)));
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
    for (let i = 0; i < n; i++) {
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]];
      if (!(Math.abs(A[i][i]) > 1e-300)) return null;
      for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i] / A[i][i]; if (f) for (let c = i; c <= n; c++) A[r][c] -= f * A[i][c]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }
  // the first harmonics of y at f, from the 20 cycles after index i0: peak amplitudes. All fitted together, each
  // free to grow or fall along the piece: one by one, the uneven steps would leak the carrier into them
  function harmonics(t, y, i0, f, count) {
    const t0 = t[i0], len = 20 / f, i1 = at(t, t0 + len), ys = [], xs = [];
    for (let i = i0; i < i1; i++) { xs.push(t[i] - t0); ys.push(y[i]); }
    if (xs.length < 8 * count) return null;
    const cols = [xs.map(() => 1), xs.map(x => x / len - 0.5)];
    for (let k = 1; k <= count; k++) for (const g of [Math.cos, Math.sin]) { cols.push(xs.map(x => g(2 * Math.PI * k * f * x)), xs.map(x => g(2 * Math.PI * k * f * x) * (x / len - 0.5))); }
    const w = fit(cols, ys); if (!w) return null;
    return Array.from({ length: count }, (_, k) => Math.hypot(w[2 + 4 * k], w[4 + 4 * k]));
  }
  // what the record of one net says, p the plan it was run by, fa the audio generator's frequency:
  // { state: "none" | "dying" | "growing" | "steady", f, cycles, amp (peak), pp, min, max, before (pp of the piece
  //   before), harm: [dB below the fundamental, from the 2nd], depth, audioThd, dev (peak, Hz) }
  function analyse(t, y, p, fa) {
    const end = t[t.length - 1], i1 = t.length, im = at(t, end - p.win), i0 = at(t, end - 2 * p.win);
    const a = range(y, i0, im), b = range(y, im, i1), out = { state: "none", pp: b.pp, min: b.mn, max: b.mx, before: a.pp, amp: b.pp / 2, f: NaN, cycles: 0 };
    if (!(b.pp > 2e-3)) { out.state = a.pp > 4 * b.pp && a.pp > 1e-4 ? "dying" : b.pp > 1.5 * a.pp && b.pp > 1e-5 ? "growing" : "none"; }
    const x = crossings(t, y, im, i1);
    out.cycles = Math.max(0, x.length - 1);
    // (the piece where it is strongest gives the frequency: deep modulation can hide cycles elsewhere)
    if (x.length >= 3) out.f = (x.length - 1) / (x[x.length - 1] - x[0]);
    if (out.state !== "none" || !(b.pp > 2e-3)) return out;
    if (out.cycles < 3) return out;          // a level that moves is no oscillation
    out.state = b.pp < 0.85 * a.pp ? "dying" : b.pp > 1.15 * a.pp ? "growing" : "steady";
    // level and time of each cycle
    const env = [], tm = [];
    let i = im;
    for (let k = 1; k < x.length; k++) {
      while (i < i1 && t[i] < x[k - 1]) i++;
      let mn = Infinity, mx = -Infinity, j = i;
      for (; j < i1 && t[j] < x[k]; j++) { if (y[j] < mn) mn = y[j]; if (y[j] > mx) mx = y[j]; }
      if (mx > mn) { env.push((mx - mn) / 2); tm.push((x[k - 1] + x[k]) / 2); }
    }
    if (env.length) out.amp = env.reduce((s, v) => s + v, 0) / env.length;
    const big = env.indexOf(Math.max(...env.slice(0, 50000)));
    // the harmonics where the signal is strongest, clear of the window's end
    if (big >= 0) {
      const h = harmonics(t, y, at(t, Math.min(tm[big], end - 21 / out.f)), out.f, 5);
      if (h && h[0] > 0) out.harm = h.slice(1).map(v => 20 * Math.log10(Math.max(v / h[0], 1e-6)));
    }
    if (p.mod && fa > 0 && env.length > 40) {
      const tones = [env.map(() => 1)];
      for (let k = 1; k <= 5; k++) for (const g of [Math.cos, Math.sin]) tones.push(tm.map(q => g(2 * Math.PI * fa * k * (q - tm[0]))));
      const w = fit(tones, env), m = k => Math.hypot(w[2 * k - 1], w[2 * k]);
      if (w && w[0] > 0) {
        out.depth = 100 * m(1) / w[0]; out.amp = w[0];
        if (out.depth > 2) out.audioThd = 100 * Math.hypot(m(2), m(3), m(4), m(5)) / m(1);
      }
      // the crossings against an even beat: the audio in them is the phase, its slope the frequency's deviation
      const n = x.map((_, k) => k), cols = [n.map(() => 1), n.map(k => k / n.length)].concat([Math.cos, Math.sin].map(g => x.map(q => g(2 * Math.PI * fa * (q - x[0])))));
      const v = fit(cols, x.map(q => q - x[0]));
      if (v) out.dev = out.f * Math.hypot(v[2], v[3]) * 2 * Math.PI * fa;
    }
    return out;
  }
  root.OscTest = { plan, analyse, harmonics, crossings };
})(typeof window !== "undefined" ? window : globalThis);
