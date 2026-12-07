/* =============================================================================
   RF MATHS (no DOM, Node-testable): network parameters from the engine's S-parameters
   (sim-engine.js sParams), the figures an RF designer reads off them, and Touchstone files.
     at(sp, k) -> S matrix at point k as [[[re, im], …], …]
     convert(S, z0s, to) -> "z" | "y" | "abcd" | "h" matrix (2-ports for abcd/h), and back (toS)
     zin(s11, z0) / gamma(z, z0) / vswr(s) / rl(s) (return loss, dB) / db(s)
     stability(S) -> { k, mu, mu2, delta, stable }   (Rollett K, Edwards–Sinsky µ)
     gains(S) -> { gt, mag, msg } (dB; MAG only where K > 1)
     groupDelay(freqs, re, im) -> Float64Array (s)
     lcAt(z, f) -> { kind: "L" | "C", value }: the series part with that reactance
     lMatch(zl, r0, f) -> the L-networks that turn the load zl into r0 at f (series and shunt parts, L or C)
     netZin(parts, zl, f) -> the impedance into a ladder of series and shunt parts ending in zl
     e24(v) -> the nearest E24 value   smithGrid() -> the impedance chart's r circles and x arcs
     touchstone(sp, opts) -> text (.sNp, version 1.1)   parseTouchstone(text, ports?) -> { freqs, z0, re, im, noise? }
   Complex numbers are [re, im].
   ============================================================================= */
(function (root) {
  "use strict";
  const C = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1]], sub: (a, b) => [a[0] - b[0], a[1] - b[1]],
    mul: (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
    div: (a, b) => { const m = b[0] * b[0] + b[1] * b[1] || 1e-300; return [(a[0] * b[0] + a[1] * b[1]) / m, (a[1] * b[0] - a[0] * b[1]) / m]; },
    abs: a => Math.hypot(a[0], a[1]), arg: a => Math.atan2(a[1], a[0]), conj: a => [a[0], -a[1]], scale: (a, s) => [a[0] * s, a[1] * s]
  };
  const ONE = [1, 0], ZERO = [0, 0];
  // the S matrix at sweep point k
  function at(sp, k) { return sp.re.map((row, i) => row.map((col, j) => [col[k], sp.im[i][j][k]])); }
  // complex matrix helpers (n × n)
  const eye = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO)));
  const mmul = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((s, a, k) => C.add(s, C.mul(a, B[k][j])), ZERO)));
  const madd = (A, B, sg) => A.map((r, i) => r.map((a, j) => (sg < 0 ? C.sub(a, B[i][j]) : C.add(a, B[i][j]))));
  function minv(A) {
    const n = A.length, M = A.map((r, i) => r.concat(eye(n)[i]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (C.abs(M[r][c]) > C.abs(M[p][c])) p = r;
      if (!(C.abs(M[p][c]) > 0)) throw new Error("singular network matrix");
      [M[c], M[p]] = [M[p], M[c]];
      const piv = M[c][c]; M[c] = M[c].map(v => C.div(v, piv));
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; M[r] = M[r].map((v, j) => C.sub(v, C.mul(f, M[c][j]))); }
    }
    return M.map(r => r.slice(n));
  }
  const diag = v => v.map((x, i) => v.map((_, j) => (i === j ? [x, 0] : ZERO)));
  // S (real reference impedances z0s per port) to Z or Y (any N); ABCD and H of a 2-port straight from S
  // (Frickey's formulas: a series part, whose Z does not exist, still has them)
  function sToAbcd(S, z1, z2) {
    const [[s11, s12], [s21, s22]] = S, k = C.scale(s21, 2 * Math.sqrt(z1 * z2)), p = C.mul(s12, s21);
    const a1 = C.add([z1, 0], C.scale(s11, z1)), d2 = C.add([z2, 0], C.scale(s22, z2)), m11 = C.sub(ONE, s11), m22 = C.sub(ONE, s22);
    return [[C.div(C.add(C.mul(a1, m22), C.scale(p, z1)), k), C.div(C.sub(C.mul(a1, d2), C.scale(p, z1 * z2)), k)],
      [C.div(C.sub(C.mul(m11, m22), p), k), C.div(C.add(C.mul(m11, d2), C.scale(p, z2)), k)]];
  }
  function abcdToS(M, z1, z2) {
    const [[a, b], [c, d]] = M, az = C.scale(a, z2), cz = C.scale(c, z1 * z2), dz = C.scale(d, z1), q = 2 * Math.sqrt(z1 * z2);
    const den = C.add(C.add(az, b), C.add(cz, dz)), det = C.sub(C.mul(a, d), C.mul(b, c));
    return [[C.div(C.sub(C.add(az, b), C.add(cz, dz)), den), C.div(C.scale(det, q), den)],
      [C.div([q, 0], den), C.div(C.add(C.sub(b, az), C.sub(dz, cz)), den)]];
  }
  function convert(S, z0s, to) {
    const n = S.length;
    if (to === "abcd" || to === "h") {
      if (n !== 2) throw new Error(to + " parameters are for 2-ports");
      const A = sToAbcd(S, z0s[0], z0s[1]);
      if (to === "abcd") return A;
      const [[a, b], [c, d]] = A, det = C.sub(C.mul(a, d), C.mul(b, c));
      return [[C.div(b, d), C.div(det, d)], [C.div([-1, 0], d), C.div(c, d)]];
    }
    const I = eye(n), sq = diag(z0s.map(Math.sqrt));
    const Z = mmul(mmul(sq, mmul(madd(I, S), minv(madd(I, S, -1)))), sq);
    if (to === "z") return Z;
    if (to === "y") return minv(Z);
    throw new Error("unknown parameters " + to);
  }
  function toS(M, z0s, from) {
    const n = M.length, I = eye(n);
    if (from === "abcd") return abcdToS(M, z0s[0], z0s[1]);
    if (from === "h") {
      const [[h11, h12], [h21, h22]] = M, dh = C.sub(C.mul(h11, h22), C.mul(h12, h21)), m = C.div([-1, 0], h21);
      return abcdToS([[C.mul(dh, m), C.mul(h11, m)], [C.mul(h22, m), m]], z0s[0], z0s[1]);
    }
    let Z;
    if (from === "z") Z = M; else if (from === "y") Z = minv(M); else throw new Error("unknown parameters " + from);
    const isq = diag(z0s.map(z => 1 / Math.sqrt(z))), Zn = mmul(mmul(isq, Z), isq);
    return mmul(madd(Zn, I, -1), minv(madd(Zn, I)));
  }
  const db = s => 20 * Math.log10(Math.max(C.abs(s), 1e-30));
  const rl = s => -db(s);
  const vswr = s => { const g = Math.min(C.abs(s), 0.999999); return (1 + g) / (1 - g); };
  const zin = (s, z0) => C.scale(C.div(C.add(ONE, s), C.sub(ONE, s)), z0);
  const gamma = (z, z0) => C.div(C.sub(z, [z0, 0]), C.add(z, [z0, 0]));
  // the series inductor or capacitor with the reactance of z at f
  function lcAt(z, f) {
    const w = 2 * Math.PI * f;
    return z[1] >= 0 ? { kind: "L", value: z[1] / w } : { kind: "C", value: -1 / (w * z[1]) };
  }
  // Rollett's K with |Δ| < 1, and Edwards–Sinsky µ (input) and µ' (output): unconditionally stable when µ > 1
  function stability(S) {
    const [[s11, s12], [s21, s22]] = S, d = C.sub(C.mul(s11, s22), C.mul(s12, s21)), ad = C.abs(d), p = C.abs(C.mul(s12, s21));
    const a11 = C.abs(s11), a22 = C.abs(s22);
    const k = (1 - a11 * a11 - a22 * a22 + ad * ad) / (2 * (p || 1e-30));
    const mu = (1 - a11 * a11) / (C.abs(C.sub(s22, C.mul(d, C.conj(s11)))) + p || 1e-30);
    const mu2 = (1 - a22 * a22) / (C.abs(C.sub(s11, C.mul(d, C.conj(s22)))) + p || 1e-30);
    return { k, mu, mu2, delta: ad, stable: mu > 1 };
  }
  // transducer gain between the ports' own Z0 (|S21|²), the maximum available gain where K > 1, the
  // maximum stable gain |S21/S12| otherwise (dB)
  function gains(S) {
    const [[, s12], [s21]] = S, st = stability(S), gt = 20 * Math.log10(Math.max(C.abs(s21), 1e-30));
    const msgL = C.abs(s21) / Math.max(C.abs(s12), 1e-30), msg = 10 * Math.log10(msgL);
    const mag = st.k > 1 && st.delta < 1 ? 10 * Math.log10(msgL * (st.k - Math.sqrt(st.k * st.k - 1))) : null;
    return { gt, mag, msg, k: st.k };
  }
  // −dφ/dω, the phase unwrapped (central differences inside, one-sided at the ends)
  function groupDelay(freqs, re, im) {
    const K = freqs.length, ph = new Float64Array(K), out = new Float64Array(K);
    for (let k = 0; k < K; k++) { ph[k] = Math.atan2(im[k], re[k]); if (k) { while (ph[k] - ph[k - 1] > Math.PI) ph[k] -= 2 * Math.PI; while (ph[k] - ph[k - 1] < -Math.PI) ph[k] += 2 * Math.PI; } }
    for (let k = 0; k < K; k++) { const a = Math.max(0, k - 1), b = Math.min(K - 1, k + 1); out[k] = b > a ? -(ph[b] - ph[a]) / (2 * Math.PI * (freqs[b] - freqs[a])) : 0; }
    return out;
  }
  // Touchstone 1.1. opts: format "MA" | "DB" | "RI" (MA), unit "HZ" | "KHZ" | "MHZ" | "GHZ" (GHZ), z0
  // (the ports' own; one value for all), noise: { freqs, nfmin (dB), gopt: [re, im], rn (normalised) }
  const UNIT = { HZ: 1, KHZ: 1e3, MHZ: 1e6, GHZ: 1e9 };
  function touchstone(sp, opts) {
    opts = opts || {};
    const fmt = (opts.format || "MA").toUpperCase(), unit = (opts.unit || "GHZ").toUpperCase(), N = sp.re.length;
    const z0 = opts.z0 || (sp.ports && sp.ports[0] ? sp.ports[0].z0 : 50);
    // 9 significant digits, the zeros after a decimal point dropped (never those of an integer)
    const num = v => { if (Math.abs(v) < 1e-300) return "0"; const t = v.toPrecision(9); return t.includes(".") ? t.replace(/(\.\d*?)0+(e|$)/, "$1$2").replace(/\.(e|$)/, "$1") : t; };
    const pair = (r, i) => (fmt === "RI" ? [r, i] : [fmt === "DB" ? 20 * Math.log10(Math.max(Math.hypot(r, i), 1e-30)) : Math.hypot(r, i), Math.atan2(i, r) * 180 / Math.PI]).map(num).join(" ");
    const lines = [`! ${opts.title || "Tube Amp CAD"}: ${N}-port S-parameters`, ...(opts.comments || []).map(c => "! " + c), `# ${unit} S ${fmt} R ${num(z0)}`];
    for (let k = 0; k < sp.freqs.length; k++) {
      // order: a 2-port is S11 S21 S12 S22; any other N row by row (S11 S12 … then S21 …), 4 pairs a line
      const order = N === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [].concat(...Array.from({ length: N }, (_, i) => Array.from({ length: N }, (__, j) => [i, j])));
      const vals = order.map(([i, j]) => pair(sp.re[i][j][k], sp.im[i][j][k]));
      const f = num(sp.freqs[k] / UNIT[unit]);
      if (N <= 2) lines.push(f + " " + vals.join(" "));
      else for (let r = 0; r < N; r++) { const row = vals.slice(r * N, r * N + N); for (let q = 0; q < row.length; q += 4) lines.push((r === 0 && q === 0 ? f + " " : "  ") + row.slice(q, q + 4).join(" ")); }
    }
    if (N === 2 && opts.noise) {
      lines.push("! noise parameters: freq, NFmin (dB), |Γopt|, ∠Γopt (°), Rn/Z0");
      const n = opts.noise;
      for (let k = 0; k < n.freqs.length; k++) lines.push([n.freqs[k] / UNIT[unit], n.nfmin[k], Math.hypot(n.gopt[k][0], n.gopt[k][1]), Math.atan2(n.gopt[k][1], n.gopt[k][0]) * 180 / Math.PI, n.rn[k]].map(num).join(" "));
    }
    return lines.join("\n") + "\n";
  }
  // ports: the N of the file's name (.s2p: 2); if not given it is worked out from the first data line
  function parseTouchstone(text, ports) {
    let unit = 1e9, fmt = "MA", z0 = 50, N = ports || 0;
    const nums = [];
    String(text).split(/\r?\n/).forEach(line => {
      const l = line.replace(/!.*/, "").trim();
      if (!l) return;
      if (l[0] === "#") {
        const t = l.slice(1).trim().toUpperCase().split(/\s+/);
        for (let i = 0; i < t.length; i++) {
          if (UNIT[t[i]]) unit = UNIT[t[i]];
          else if (t[i] === "MA" || t[i] === "DB" || t[i] === "RI") fmt = t[i];
          else if (t[i] === "R" && t[i + 1]) { z0 = parseFloat(t[i + 1]); i++; }
          else if (t[i] !== "S") throw new Error("Only S-parameter Touchstone files are read (this one has " + t[i] + ")");
        }
        return;
      }
      if (l[0] === "[") throw new Error("Touchstone 2.0 keyword files are not read: save it as version 1.1");
      nums.push(l.split(/\s+/).map(Number));
    });
    if (!nums.length) throw new Error("No data in the Touchstone file");
    if (!N) { const w = nums[0].length; N = w === 3 ? 1 : w === 9 ? 2 : w === 7 ? 3 : 4; }   // 3- and 4-port lines carry 3 or 4 pairs
    const per = 2 * N * N, freqs = [], data = [], noise = { freqs: [], nfmin: [], gopt: [], rn: [] };
    const flat = nums;
    let i = 0;
    while (i < flat.length) {
      const row = flat[i];
      // a 2-port's noise block: frequencies start again lower, 5 numbers a line
      if (N === 2 && row.length === 5 && freqs.length && row[0] * unit <= freqs[freqs.length - 1]) {
        for (; i < flat.length; i++) { const r = flat[i]; noise.freqs.push(r[0] * unit); noise.nfmin.push(r[1]); const g = r[2], a = r[3] * Math.PI / 180; noise.gopt.push([g * Math.cos(a), g * Math.sin(a)]); noise.rn.push(r[4]); }
        break;
      }
      const vals = row.slice(1); i++;
      while (vals.length < per && i < flat.length) vals.push(...flat[i++]);
      if (vals.length !== per) throw new Error(`Touchstone data line at ${row[0]} has ${vals.length} numbers, not ${per}`);
      freqs.push(row[0] * unit); data.push(vals);
    }
    const K = freqs.length, re = Array.from({ length: N }, () => Array.from({ length: N }, () => new Float64Array(K))), im = Array.from({ length: N }, () => Array.from({ length: N }, () => new Float64Array(K)));
    const order = N === 2 ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [].concat(...Array.from({ length: N }, (_, a) => Array.from({ length: N }, (__, b) => [a, b])));
    data.forEach((vals, k) => order.forEach(([a, b], q) => {
      const x = vals[2 * q], y = vals[2 * q + 1];
      let r, m;
      if (fmt === "RI") { r = x; m = y; } else { const mag = fmt === "DB" ? Math.pow(10, x / 20) : x, ang = y * Math.PI / 180; r = mag * Math.cos(ang); m = mag * Math.sin(ang); }
      re[a][b][k] = r; im[a][b][k] = m;
    }));
    const out = { ports: N, freqs: Float64Array.from(freqs), z0, re, im };
    if (noise.freqs.length) out.noise = noise;
    return out;
  }
  // ---- matching: L-networks (Pozar §5.1) between a real source r0 and a load zl = R + jX ----
  // Each answer lists its parts from the source's side: { at: "series" | "shunt", kind: "L" | "C", value, x }
  // (x: the series reactance in Ω, or the shunt susceptance in S). The series part next to the source
  // and the shunt across the load (R > r0, or wherever it reaches), or the shunt part at the source and
  // the series next to the load (R < r0).
  function lMatch(zl, r0, f) {
    const [R, X] = zl, w = 2 * Math.PI * f, out = [];
    if (!(R > 0) || !(r0 > 0) || !(f > 0)) return out;
    const part = (at, v) => (at === "series"
      ? (v >= 0 ? { at, kind: "L", value: v / w, x: v } : { at, kind: "C", value: -1 / (w * v), x: v })
      : (v >= 0 ? { at, kind: "C", value: v / w, x: v } : { at, kind: "L", value: -1 / (w * v), x: v }));
    // the shunt part across the load, the series part toward the source
    const m = R * R + X * X, q = R * (m - r0 * R);
    if (q >= 0) for (const sg of [1, -1]) {
      const B = (X + sg * Math.sqrt(R / r0) * Math.sqrt(m - r0 * R)) / m;
      if (Math.abs(B) < 1e-15) { out.push({ topo: "series", parts: [part("series", -X)] }); continue; }   // R = r0: the reactance tuned out
      const Xs = 1 / B + X * r0 / R - r0 / (B * R);
      out.push({ topo: "series-shunt", parts: [part("series", Xs), part("shunt", B)] });
    }
    // the series part next to the load, the shunt part across the source
    if (R < r0) for (const sg of [1, -1]) {
      const Xs = sg * Math.sqrt(R * (r0 - R)) - X, B = sg * Math.sqrt((r0 - R) / R) / r0;
      out.push({ topo: "shunt-series", parts: [part("shunt", B), part("series", Xs)] });
    }
    // a part of 0 Ω or 0 S is no part: drop it
    out.forEach(o => { o.parts = o.parts.filter(p => Math.abs(p.x) > 1e-12 && isFinite(p.value) && p.value > 0); });
    return out.filter(o => o.parts.length);
  }
  // the impedance into a ladder (parts from the source side) that ends in zl, at f
  function netZin(parts, zl, f) {
    const w = 2 * Math.PI * f;
    let z = zl;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i], x = p.kind === "L" ? [0, w * p.value] : [0, -1 / (w * p.value)];
      z = p.at === "series" ? C.add(z, x) : C.div(C.mul(z, x), C.add(z, x));
    }
    return z;
  }
  const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
  function e24(v) {
    if (!(v > 0)) return v;
    const d = Math.floor(Math.log10(v)), m = v / Math.pow(10, d);
    let best = E24[0], bd = Infinity;
    E24.concat([10]).forEach(e => { const q = Math.abs(Math.log(m / e)); if (q < bd) { bd = q; best = e; } });
    return +(best * Math.pow(10, d)).toPrecision(3);
  }
  // the Smith chart's grid in the Γ plane: circles of constant r (centre r/(1+r), radius 1/(1+r)) and
  // of constant x (centre (1, 1/x), radius 1/|x|), the latter cut by the unit circle when drawn
  function smithGrid() {
    const rs = [0.2, 0.5, 1, 2, 5], xs = [0.2, 0.5, 1, 2, 5];
    return { r: rs.map(r => ({ r, cx: r / (1 + r), cy: 0, rad: 1 / (1 + r) })), x: xs.flatMap(x => [x, -x]).map(x => ({ x, cx: 1, cy: 1 / x, rad: 1 / Math.abs(x) })) };
  }
  root.RfMath = { lMatch, netZin, e24, smithGrid, C, at, convert, toS, db, rl, vswr, zin, gamma, lcAt, stability, gains, groupDelay, touchstone, parseTouchstone, minv, mmul };
})(typeof window !== "undefined" ? window : globalThis);
