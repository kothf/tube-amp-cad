/* A 2D finite-difference field solve of a coplanar line (CPW, CPWG), zero thickness: the reference figures of
   tests/rfboard.test.mjs come from it (node scripts/cpw-field-solve.mjs w s h er ground [dx as a fraction of
   min(w, s)], e.g. 1 0.2 1.6 4.5 1 0.125). Slow (seconds to a minute): not run by the tests. */
export function fdCpw(w, s, h, er, ground, dx) {
  const G = Math.max(6 * h, 6 * (w + 2 * s)), X = w / 2 + s + G, top = 8 * h + 4 * (w + 2 * s), bot = ground ? h : h + 8 * h;
  const nx = Math.round(X / dx), ny = Math.round((top + bot) / dx), jS = Math.round(bot / dx);   // the metal at row jS
  const iw = Math.round(w / 2 / dx), ig = Math.round((w / 2 + s) / dx);
  const solve = eps => {
    const V = new Float64Array((nx + 1) * (ny + 1)), fix = new Uint8Array(V.length), id = (i, j) => j * (nx + 1) + i;
    for (let i = 0; i <= nx; i++) { if (i <= iw) { V[id(i, jS)] = 1; fix[id(i, jS)] = 1; } else if (i >= ig) fix[id(i, jS)] = 1; }
    for (let i = 0; i <= nx; i++) { fix[id(i, 0)] = 1; fix[id(i, ny)] = 1; }
    for (let j = 0; j <= ny; j++) fix[id(nx, j)] = 1;
    const ep = j => (j < jS && j >= jS - Math.round(h / dx) ? eps : 1);   // cell row j..j+1 permittivity
    const om = 2 / (1 + Math.sin(Math.PI / Math.max(nx, ny)));
    for (let it = 0; it < 20000; it++) {
      let dmax = 0;
      for (let j = 1; j < ny; j++) {
        const eu = ep(j), ed = ep(j - 1), eh = (eu + ed) / 2;
        for (let i = 0; i < nx; i++) {
          const k = id(i, j); if (fix[k]) continue;
          const vl = i === 0 ? V[k + 1] : V[k - 1];   // symmetry at i = 0
          const nv = (eh * (vl + V[k + 1]) + eu * V[k + nx + 1] + ed * V[k - nx - 1]) / (2 * eh + eu + ed);
          const d = nv - V[k]; V[k] += om * d; if (Math.abs(d) > dmax) dmax = Math.abs(d);
        }
      }
      if (dmax < 1e-7) break;
    }
    // charge: flux through a box round the strip (Gauss), doubled for the other half
    let q = 0; const a = Math.round((w / 2 + s / 2) / dx), b0 = jS - Math.round(Math.min(h, 0.5 * h) / dx) , b1 = jS + Math.round(s / 2 / dx) + 2;
    for (let i = 0; i < a; i++) { const wgt = i === 0 ? 0.5 : 1; q += wgt * (V[id(i, b1)] - V[id(i, b1 + 1)]) * ep(b1); q += wgt * (V[id(i, b0)] - V[id(i, b0 - 1)]) * ep(b0 - 1); }
    for (let j = b0; j < b1; j++) q += (V[id(a, j)] - V[id(a + 1, j)]) * ep(j);   // cell to the right: row j to j+1 uses ep(j)
    return 2 * q * 8.854e-12;
  };
  const C = solve(er), C0 = solve(1), c = 299792458;
  return { z0: 1 / (c * Math.sqrt(C * C0)), eeff: C / C0 };
}
if (process.argv[1] && process.argv[1].endsWith("cpw-field-solve.mjs")) {
  const [w, s, h, er, g, f] = process.argv.slice(2).map(Number);
  console.log(fdCpw(w, s, h, er, !!g, (f || 0.125) * Math.min(s, w)));
}
