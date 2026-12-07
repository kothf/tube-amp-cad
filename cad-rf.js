/* RF analysis, the RF tab under the schematic: S-parameters between the circuit's RF ports (Sources ›
   RF port), linearised at its operating point (engine sParams), and the figures read off them: |Sij|
   in dB and phase, return loss and VSWR, the impedance seen into each port, group delay, stability
   (K, µ) with the maximum available or stable gain, and the noise figure from port 1 to port 2
   (engine noiseFigure, 290 K). A click on the chart puts the marker there; Export writes a Touchstone
   .sNp or a CSV. The run goes to the engine's pool. */
(function (root) {
  "use strict";
  const M = () => root.RfMath;
  // what the Show menu offers, and which need two ports
  const VIEWS = [
    ["smith", "Smith chart (S11, S22)"], ["db", "S-parameters, magnitude (dB)"], ["phase", "S-parameters, phase (°)"], ["vswr", "Return loss and VSWR"],
    ["z", "Impedance into each port (R + jX)"], ["delay", "Group delay (S21)"], ["stab", "Stability (K, µ) and gain"], ["nf", "Noise figure (port 1 → 2)"]
  ];
  const COLORS = ["#00e5ff", "#ffd54f", "#c792ea", "#3fb950", "#ff7b72", "#82aaff", "#f78c6c", "#89ddff"];

  function CadRf(cad) {
    const { S, buildNetlist, cmds, desig, esc, fmtEng, parseEng, pool, setStatus, topo, baseName, place } = cad;
    const KEY = "tubecad_rf";
    const opts = { from: "1M", to: "1G", points: 201, scale: "log", view: "db", fmt: "MA", mport: 0, mr0: "", e24: true };
    try { Object.assign(opts, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) {} };
    S.rf = { seq: 0, job: null, res: null, error: null, stale: false, marker: null, opts };
    let job = null;

    const ports = () => S.comps.filter(c => c.type === "rfport").sort((a, b) => +a.params.n - +b.params.n);
    function range() {
      const a = parseEng(opts.from), b = parseEng(opts.to), n = Math.round(+opts.points);
      if (!(a > 0) || !(b > a)) return { error: "Set the sweep: From above 0 and To above From (1M, 2.4G…)" };
      if (b > 100e9) return { error: "The sweep goes up to 100 GHz" };
      return { fStart: a, fStop: b, points: Math.max(2, Math.min(n || 201, 4001)), linear: opts.scale === "lin" };
    }
    function stop() {
      if (job) { job.cancel(); job = null; }
      if (S.rf.job) { S.rf.job = null; S.rf.seq++; setStatus("idle", "RF run stopped"); render(); cmds.sync(); }
    }
    function run() {
      stop();
      const R = S.rf, T = topo(), P = ports(), rg = range();
      const nums = P.map(c => +c.params.n), dup = nums.find((n, i) => nums.indexOf(n) !== i);
      R.error = !S.comps.length ? "Empty sheet" : !T.hasGround ? "Add a ground symbol to simulate"
        : !P.length ? "No RF ports: place an RF port (Sources › RF) on each input and output of the network, numbered 1, 2…"
        : dup ? `Two RF ports are numbered ${dup}: give each its own number` : rg.error || null;
      if (R.error) { R.res = null; render(); return; }
      const nl = buildNetlist(), seq = ++R.seq;
      const options = Object.assign({}, rg, nums.includes(1) && nums.includes(2) ? { nf: { from: 1, to: 2 } } : {});
      R.job = { seq }; R.stale = false;
      setStatus("busy", "RF analysis…"); render(); cmds.sync();
      const done = r => {
        if (R.seq !== seq) return;
        job = null; R.job = null;
        if (!r.ok) { R.error = r.error; R.res = null; setStatus("warn", "RF: " + r.error); render(); cmds.sync(); return; }
        R.error = null;
        R.res = finish(r, P);
        if (!R.marker || R.marker < rg.fStart || R.marker > rg.fStop) R.marker = r.sp.freqs[Math.floor(r.sp.freqs.length / 2)];
        const m = markerData(R.res, R.marker);
        setStatus("ok", `RF: ${R.res.N} port${R.res.N > 1 ? "s" : ""}, ${R.res.f.length} points` + (m && R.res.N > 1 ? ` · |S21| ${m.s[1][0].db.toFixed(2)} dB at ${fmtEng(m.f, "Hz")}` : ""));
        render(); cmds.sync();
      };
      const payload = { netlist: nl, kind: "sparams", options };
      if (!pool || !pool.ok) { setTimeout(() => { if (R.seq !== seq) return; let r; try { const sp = TubeSimEngine.sParams(nl, options); r = !sp.ok ? sp : { ok: true, sp, nf: options.nf ? TubeSimEngine.noiseFigure(nl, Object.assign({}, options, options.nf)) : null }; } catch (e) { r = { ok: false, error: String(e.message || e) }; } done(r); }, 0); return; }
      job = pool.run(payload, { urgent: true, high: true, onResult: done });
    }
    // the sweep in the shapes the views draw
    function finish(r, P) {
      const sp = r.sp, N = sp.ports.length, f = Array.from(sp.freqs);
      const names = sp.ports.map(p => { const c = P.find(x => x.id === p.id); return c ? desig(c) || c.id : p.id; });
      const res = { sp, N, f, names, nf: r.nf && r.nf.ok ? Array.from(r.nf.nf) : null, nfErr: r.nf && !r.nf.ok ? r.nf.error : null };
      res.s = (i, j, k) => [sp.re[i][j][k], sp.im[i][j][k]];
      if (N >= 2) {
        res.stab = f.map((_, k) => { const S2 = [[res.s(0, 0, k), res.s(0, 1, k)], [res.s(1, 0, k), res.s(1, 1, k)]]; return Object.assign(M().stability(S2), M().gains(S2)); });
        res.delay = Array.from(M().groupDelay(sp.freqs, sp.re[1][0], sp.im[1][0]));
      }
      if (res.nf && r.nf.sources) {
        // where the noise comes from at the marker is worked out when shown; keep the sources
        res.nfSources = r.nf.sources; res.nfF = Array.from(r.nf.f);
      }
      return res;
    }
    // the sweep point nearest the marker, and every figure there
    function markerData(res, fm) {
      if (!res) return null;
      let k = 0; res.f.forEach((x, i) => { if (Math.abs(Math.log(x / fm)) < Math.abs(Math.log(res.f[k] / fm))) k = i; });
      const z0 = res.sp.ports.map(p => p.z0), s = [];
      for (let i = 0; i < res.N; i++) { s.push([]); for (let j = 0; j < res.N; j++) { const v = res.s(i, j, k); s[i].push({ v, db: M().db(v), ph: Math.atan2(v[1], v[0]) * 180 / Math.PI }); } }
      const zin = s.map((row, i) => M().zin(row[i].v, z0[i]));
      return { k, f: res.f[k], s, zin, z0, stab: res.stab ? res.stab[k] : null, delay: res.delay ? res.delay[k] : null, nf: res.nf ? res.nf[k] : null };
    }
    function changed() { if (S.rf.res && !S.rf.stale) { S.rf.stale = true; render(); } }

    // ---- the Smith chart: each port's reflection Sii over the sweep on the impedance grid (Γ plane),
    // normalised to that port's Z0; the marker's point on each, and a matching network's path when shown ----
    function smith(res, extra) {
      const W = 300, R = 130, cx = W / 2, cy = W / 2, P = (g) => [cx + g[0] * R, cy - g[1] * R], G = M().smithGrid();
      let s = `<svg class="pw-chart rf-smith" viewBox="0 0 ${W} ${W}" role="img" aria-label="Smith chart of the ports' reflections"><defs><clipPath id="rf-uc"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath></defs>`;
      s += `<circle class="g1" cx="${cx}" cy="${cy}" r="${R}" fill="none"/><line class="g1" x1="${cx - R}" x2="${cx + R}" y1="${cy}" y2="${cy}"/><g clip-path="url(#rf-uc)">`;
      G.r.forEach(c => { s += `<circle class="${c.r === 1 ? "g1" : "g2"}" cx="${cx + c.cx * R}" cy="${cy}" r="${c.rad * R}" fill="none"/>`; });
      G.x.forEach(c => { s += `<circle class="${Math.abs(c.x) === 1 ? "g1" : "g2"}" cx="${cx + c.cx * R}" cy="${cy - c.cy * R}" r="${c.rad * R}" fill="none"/>`; });
      s += "</g>";
      G.r.forEach(c => { s += `<text class="ax" x="${cx + (c.cx - c.rad) * R + 2}" y="${cy - 3}">${c.r}</text>`; });
      [0.5, 1, 2].forEach(x => { [x, -x].forEach(v => { const g = M().gamma([0, v], 1), [px, py] = P(g); s += `<text class="ax" x="${px + (g[0] > 0 ? 3 : -3)}" y="${py + (v > 0 ? -3 : 10)}" text-anchor="${g[0] > 0 ? "start" : "end"}">${v > 0 ? "+" : "−"}j${x}</text>`; }); });
      const m = markerData(res, S.rf.marker), key = [];
      for (let i = 0; i < res.N; i++) {
        const col = COLORS[i % COLORS.length], pts = res.f.map((_, k) => P(res.s(i, i, k)).map(v => v.toFixed(1)).join(",")).join(" ");
        s += `<polyline style="stroke:${col}" points="${pts}"/>`;
        if (m) { const [px, py] = P(m.s[i][i].v); s += `<circle class="rf-mk" cx="${px}" cy="${py}" r="3.5" style="fill:${col}"><title>S${i + 1}${i + 1} at ${esc(fmtEng(m.f, "Hz"))}</title></circle>`; }
        key.push(`<span class="k" style="background:${col}"></span>S${i + 1}${i + 1}`);
      }
      // a matching network's path: from the load's point through each part to the centre
      if (extra && extra.path) { s += `<polyline class="rf-match" points="${extra.path.map(g => P(g).map(v => v.toFixed(1)).join(",")).join(" ")}"/>`; key.push(`<span class="k rf-kmatch"></span>matched`); }
      return s + "</svg>" + `<div class="pw-key">${key.join(" ")}</div>`;
    }
    // ---- matching: L-networks that turn the impedance into a port (at the marker) into a resistance ----
    function matchData(res, m) {
      if (!res || !m) return null;
      const i = Math.min(Math.max(0, +opts.mport || 0), res.N - 1), z0 = m.z0[i], r0 = parseEng(opts.mr0) > 0 ? parseEng(opts.mr0) : z0;
      const zl = m.zin[i], sols = M().lMatch(zl, r0, m.f);
      return {
        port: i, z0, r0, zl, f: m.f,
        sols: sols.map(o => {
          const parts = o.parts.map(p => Object.assign({}, p, { std: opts.e24 ? M().e24(p.value) : p.value }));
          const zin = M().netZin(parts.map(p => Object.assign({}, p, { value: p.std })), zl, m.f), g = M().gamma(zin, r0);
          // the path on the chart (normalised to the port's Z0): the load, then after each part from the load's side
          const path = [M().gamma(zl, z0)];
          for (let q = parts.length - 1; q >= 0; q--) path.push(M().gamma(M().netZin(parts.slice(q), zl, m.f), z0));
          return Object.assign({}, o, { parts, rl: M().rl(g), path });
        })
      };
    }
    function placeMatch(k) {
      const R = S.rf, m = markerData(R.res, R.marker), md = matchData(R.res, m), sol = md && md.sols[k];
      if (!sol || !place) return;
      place(sol.parts.map(p => ({ at: p.at, type: p.kind === "L" ? "inductor" : "capacitor", value: p.std })), md.port + 1);
    }
    // ---- the chart: series against frequency, log or linear ----
    function chart(res, view) {
      if (view === "smith") { const md = S.rf.matchSel !== undefined ? matchData(res, markerData(res, S.rf.marker)) : null, sol = md && md.sols[S.rf.matchSel]; return smith(res, sol && md.port < res.N ? { path: sol.path } : null); }
      const W = 520, H = 240, L = 50, Rm = 50, Tp = 10, B = 30, f = res.f, lin = opts.scale === "lin";
      const f0 = f[0], f1 = f[f.length - 1], lg = Math.log10;
      const X = v => L + (lin ? (v - f0) / (f1 - f0) : (lg(v) - lg(f0)) / (lg(f1) - lg(f0))) * (W - L - Rm);
      const series = [], series2 = [];   // left axis, right axis
      const N = res.N, sName = (i, j) => `S${i + 1}${j + 1}`;
      let unit = "dB", unit2 = "";
      const each = fn => { for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) fn(i, j); };
      if (view === "db") each((i, j) => series.push({ name: sName(i, j), y: f.map((_, k) => M().db(res.s(i, j, k))) }));
      else if (view === "phase") { unit = "°"; each((i, j) => series.push({ name: sName(i, j), y: f.map((_, k) => { const v = res.s(i, j, k); return Math.atan2(v[1], v[0]) * 180 / Math.PI; }) })); }
      else if (view === "vswr") {
        unit = "dB"; unit2 = "VSWR";
        for (let i = 0; i < N; i++) { series.push({ name: `RL ${i + 1}`, y: f.map((_, k) => M().rl(res.s(i, i, k))) }); series2.push({ name: `VSWR ${i + 1}`, y: f.map((_, k) => Math.min(M().vswr(res.s(i, i, k)), 20)), dash: true }); }
      } else if (view === "z") {
        unit = "Ω";
        for (let i = 0; i < N; i++) { const z = f.map((_, k) => M().zin(res.s(i, i, k), res.sp.ports[i].z0)); series.push({ name: `R${i + 1}`, y: z.map(v => v[0]) }); series.push({ name: `X${i + 1}`, y: z.map(v => v[1]), dash: true }); }
      } else if (view === "delay") { unit = "s"; if (res.delay) series.push({ name: "τg S21", y: res.delay }); }
      else if (view === "stab") {
        unit = ""; unit2 = "dB";
        if (res.stab) { series.push({ name: "K", y: res.stab.map(s => Math.min(Math.max(s.k, -1), 10)) }); series.push({ name: "µ", y: res.stab.map(s => Math.min(Math.max(s.mu, -1), 10)) }); series2.push({ name: "MAG/MSG", y: res.stab.map(s => (s.mag !== null ? s.mag : s.msg)), dash: true }); }
      } else if (view === "nf") { unit = "dB"; if (res.nf) series.push({ name: "NF", y: res.nf.map(v => (isFinite(v) ? v : NaN)) }); }
      if (!series.length) return `<div class="bom-empty">${esc(view === "nf" ? res.nfErr || "The noise figure needs RF ports 1 and 2" : "This view needs two ports (1 and 2)")}</div>`;
      const axis = (ss, clampDb) => {
        let lo = Infinity, hi = -Infinity; ss.forEach(s => s.y.forEach(v => { if (isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
        if (!isFinite(lo)) { lo = 0; hi = 1; }
        if (clampDb && lo < hi - 120) lo = hi - 120;   // a deep notch would flatten the rest
        if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
        const span = hi - lo, st = Math.pow(10, Math.floor(lg(span / 5))), step = [1, 2, 5, 10].map(m => m * st).find(s => span / s <= 6) || st * 10;
        return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
      };
      const A = axis(series, unit === "dB"), A2 = series2.length ? axis(series2, false) : null;
      const Y = (v, a) => Tp + (a.hi - Math.max(a.lo, Math.min(a.hi, v))) / (a.hi - a.lo) * (H - Tp - B);
      const lab = (v, u) => (u === "dB" || u === "°" || u === "" || u === "VSWR" ? String(+v.toFixed(6)) : fmtEng(v, u));
      let s = `<svg class="pw-chart rf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(VIEWS.find(v => v[0] === view)[1])} against frequency">`;
      // frequency grid
      if (lin) { for (let q = 0; q <= 5; q++) { const v = f0 + (f1 - f0) * q / 5, x = X(v); s += `<line class="g1" x1="${x}" x2="${x}" y1="${Tp}" y2="${H - B}"/><text class="ax" x="${x}" y="${H - B + 14}" text-anchor="middle">${esc(fmtEng(v, "Hz"))}</text>`; } }
      else for (let d = Math.floor(lg(f0)); d <= Math.ceil(lg(f1)); d++) for (let m = 1; m < 10; m++) {
        const v = m * Math.pow(10, d); if (v < f0 * 0.999 || v > f1 * 1.001) continue;
        const x = X(v); s += `<line class="${m === 1 ? "g1" : "g2"}" x1="${x}" x2="${x}" y1="${Tp}" y2="${H - B}"/>`;
        if (m === 1 || (lg(f1 / f0) < 1.2 && (m === 2 || m === 5))) s += `<text class="ax" x="${x}" y="${H - B + 14}" text-anchor="middle">${esc(fmtEng(v, "Hz"))}</text>`;
      }
      for (let v = A.lo; v <= A.hi + A.step / 2; v += A.step) { const y = Y(v, A); s += `<line class="g1" x1="${L}" x2="${W - Rm}" y1="${y}" y2="${y}"/><text class="ax" x="${L - 4}" y="${y + 4}" text-anchor="end">${esc(lab(v, unit))}</text>`; }
      if (A2) for (let v = A2.lo; v <= A2.hi + A2.step / 2; v += A2.step) { const y = Y(v, A2); s += `<text class="ax" x="${W - Rm + 4}" y="${y + 4}">${esc(lab(v, unit2))}</text>`; }
      if (view === "stab") { const y = Y(1, A); s += `<line class="ref" x1="${L}" x2="${W - Rm}" y1="${y}" y2="${y}"><title>K = 1, µ = 1: above it the 2-port is unconditionally stable</title></line>`; }
      s += `<text class="ax" x="${L - 4}" y="${Tp - 1}" text-anchor="end">${esc(unit)}</text>` + (A2 ? `<text class="ax" x="${W - Rm + 4}" y="${Tp - 1}">${esc(unit2)}</text>` : "");
      const poly = (sr, a, col) => {
        const pts = []; let seg = "";
        f.forEach((x, k) => { const v = sr.y[k]; if (isFinite(v)) seg += `${X(x).toFixed(1)},${Y(v, a).toFixed(1)} `; else if (seg) { pts.push(seg); seg = ""; } });
        if (seg) pts.push(seg);
        return pts.map(p => `<polyline style="stroke:${col}"${sr.dash ? ' stroke-dasharray="5 3"' : ""} points="${p.trim()}"/>`).join("");
      };
      series.forEach((sr, q) => { s += poly(sr, A, COLORS[q % COLORS.length]); });
      series2.forEach((sr, q) => { s += poly(sr, A2, COLORS[(series.length + q) % COLORS.length]); });
      const m = markerData(res, S.rf.marker);
      if (m) { const x = X(m.f); s += `<line class="now" x1="${x}" x2="${x}" y1="${Tp}" y2="${H - B}"/>`; }
      s += `<rect class="rf-hit" x="${L}" y="${Tp}" width="${W - L - Rm}" height="${H - Tp - B}" fill="transparent" data-l="${L}" data-w="${W - L - Rm}" data-vw="${W}" style="cursor:crosshair"><title>Click to put the marker at that frequency</title></rect>`;
      const key = series.concat(series2).map((sr, q) => `<span class="k" style="background:${COLORS[q % COLORS.length]}"></span>${esc(sr.name)}`).join(" ");
      return s + "</svg>" + `<div class="pw-key">${key}</div>`;
    }
    function matchPanel(res, m) {
      const md = matchData(res, m); if (!md) return "";
      const portSel = `<select data-rf-m="mport" title="The port whose impedance (at the marker) the network matches">${res.sp.ports.map((p, i) => `<option value="${i}"${i === md.port ? " selected" : ""}>port ${p.n}</option>`).join("")}</select>`;
      const pl = p => `${p.at === "series" ? "series" : "shunt"} ${p.kind} ${esc(fmtEng(p.std, p.kind === "L" ? "H" : "F", 3))}`;
      const rows = md.sols.map((o, k) => `<tr${S.rf.matchSel === k ? ' class="sel"' : ""}><td>${o.parts.map(pl).join(", ")}</td><td class="n mono" title="Return loss with these values (${opts.e24 ? "E24" : "exact"})">${isFinite(o.rl) ? o.rl.toFixed(1) : "∞"} dB</td>`
        + `<td><button class="btn" data-rf-show="${k}" title="Show its path on the Smith chart">Show</button> <button class="btn" data-rf-place="${k}" title="Put these parts on the sheet beside the port, wired as a ladder: connect its ends between the port and the circuit">Place</button></td></tr>`).join("");
      return `<div class="rf-match-box"><div class="muted rf-at"><span>Matching network for</span> ${portSel} → <input data-rf-m="mr0" class="rf-r0" placeholder="${esc(fmtEng(md.z0, "Ω"))}" value="${esc(opts.mr0 || "")}" title="The resistance to match to: the port's Z0 when empty"> <span>Ω at ${esc(fmtEng(md.f, "Hz", 4))}</span> <label title="Round each part to the E24 series and show the return loss it gives"><input type="checkbox" data-rf-m="e24"${opts.e24 ? " checked" : ""}> E24</label></div>`
        + (md.sols.length ? `<table class="nz-table"><thead><tr><th>Network (from the port's side)</th><th>Return loss</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
          : `<div class="bom-empty">${Math.hypot(md.zl[0] - md.r0, md.zl[1]) < 1e-9 * md.r0 ? "Already matched here." : "No L-network: the impedance has no resistance here."}</div>`) + `</div>`;
    }
    const cplx = (z, u) => `${esc(fmtEng(z[0], u, 3))} ${z[1] < 0 ? "−" : "+"} j${esc(fmtEng(Math.abs(z[1]), u, 3))}`;
    function render() {
      const host = document.getElementById("rf-pane"), btn = document.getElementById("btn-rf-run");
      if (btn) btn.textContent = S.rf.job ? "■ Stop" : "▶ Run";
      const ex = document.getElementById("btn-rf-export"); if (ex) ex.disabled = !S.rf.res;
      if (!host || host.hidden) return;
      const R = S.rf, res = R.res;
      if (R.error && !R.job) { host.innerHTML = `<div class="bom-empty">${esc(R.error)}</div>`; return; }
      if (R.job) { host.innerHTML = `<div class="bom-empty">Working out the S-parameters…</div>`; return; }
      if (!res) {
        host.innerHTML = `<div class="bom-empty">Press ▶ Run: the circuit is linearised at its operating point and every RF port (Sources › RF port), a matched termination of its Z0, is driven in turn over the sweep. You get the S-parameters, return loss and VSWR, the impedance into each port, group delay, stability (K, µ) and gain, and the noise figure from port 1 to port 2. ${ports().length ? "" : "This circuit has no RF port yet."}</div>`;
        return;
      }
      const m = markerData(res, R.marker), N = res.N;
      const card = (label, value, title, main) => `<div class="pw-card${main ? " main" : ""}" title="${esc(title)}"><span>${label}</span><b>${value}</b></div>`;
      let cards = "";
      if (N >= 2) cards += card("|S21|", `${m.s[1][0].db.toFixed(2)} dB`, "Forward gain (or loss) from port 1 to port 2 between the ports' Z0", true);
      cards += card("|S11|", `${m.s[0][0].db.toFixed(2)} dB`, "Input reflection: the return loss is minus this") + card("VSWR in", M().vswr(m.s[0][0].v).toFixed(2), "Voltage standing-wave ratio at port 1");
      if (N >= 2) cards += card("|S22|", `${m.s[1][1].db.toFixed(2)} dB`, "Output reflection at port 2");
      if (m.stab) cards += card("K / µ", `${m.stab.k.toFixed(2)} / ${m.stab.mu.toFixed(2)}`, "Rollett's K (with |Δ| < 1) and Edwards–Sinsky µ: µ above 1 means stable with any passive source and load");
      if (m.stab) cards += card(m.stab.mag !== null ? "MAG" : "MSG", `${(m.stab.mag !== null ? m.stab.mag : m.stab.msg).toFixed(1)} dB`, m.stab.mag !== null ? "Maximum available gain, with both ports conjugate-matched" : "Maximum stable gain |S21/S12| (the 2-port is not unconditionally stable here)");
      if (m.nf !== null && isFinite(m.nf)) cards += card("NF", `${m.nf.toFixed(2)} dB`, "Noise figure from port 1 (its Z0 as the source, 290 K) to port 2");
      // the matrix at the marker
      const rows = [];
      for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) rows.push(`<tr><td>S${i + 1}${j + 1}</td><td class="n mono">${m.s[i][j].db.toFixed(3)} dB</td><td class="n mono">${m.s[i][j].ph.toFixed(2)}°</td><td class="n mono">${Math.hypot(...m.s[i][j].v).toFixed(4)}</td></tr>`);
      const zrows = m.zin.map((z, i) => { const lc = M().lcAt(z, m.f); return `<tr><td>${esc(res.names[i])} (port ${res.sp.ports[i].n}, ${esc(fmtEng(m.z0[i], "Ω"))})</td><td class="n mono">${cplx(z, "Ω")}</td><td class="n mono">${lc.kind === "L" ? "L " : "C "}${esc(fmtEng(lc.value, lc.kind === "L" ? "H" : "F", 3))}</td><td class="n mono">${M().rl(m.s[i][i].v).toFixed(2)} dB</td></tr>`; }).join("");
      const note = R.stale ? `<div class="bom-empty tol-note">The circuit changed since this run: press ▶ Run again.</div>` : "";
      host.innerHTML = note + `<div class="pw-wrap"><div class="pw-left rf-left"><div class="pw-cards">${cards}</div>${chart(res, opts.view)}</div>`
        + `<div class="pw-right"><div class="muted rf-at">At the marker, ${esc(fmtEng(m.f, "Hz", 4))}${m.delay !== null ? ` · group delay ${esc(fmtEng(m.delay, "s", 3))}` : ""}</div>`
        + `<table class="nz-table"><thead><tr><th>S</th><th>Magnitude</th><th>Phase</th><th>Linear</th></tr></thead><tbody>${rows.join("")}</tbody></table>`
        + `<table class="nz-table"><thead><tr><th>Into port</th><th title="The impedance seen into the port, the others terminated in their Z0">Z in</th><th title="The series inductor or capacitor with that reactance at this frequency">As</th><th>Return loss</th></tr></thead><tbody>${zrows}</tbody></table>`
        + matchPanel(res, m) + `</div></div>`;
      host.querySelectorAll("[data-rf-m]").forEach(el => el.addEventListener("change", () => {
        const k = el.dataset.rfM; opts[k] = el.type === "checkbox" ? el.checked : el.value; save(); render();
      }));
      host.querySelectorAll("[data-rf-show]").forEach(b => b.addEventListener("click", () => { const k = +b.dataset.rfShow; R.matchSel = R.matchSel === k ? undefined : k; if (R.matchSel !== undefined && opts.view !== "smith") { opts.view = "smith"; save(); const v = document.getElementById("rf-view"); if (v) v.value = "smith"; } render(); }));
      host.querySelectorAll("[data-rf-place]").forEach(b => b.addEventListener("click", () => placeMatch(+b.dataset.rfPlace)));
      const hit = host.querySelector(".rf-hit");
      if (hit) hit.addEventListener("click", e => {
        const svg = hit.ownerSVGElement, r = svg.getBoundingClientRect(), vw = +hit.dataset.vw, x = (e.clientX - r.left) * vw / r.width;
        const u = Math.max(0, Math.min(1, (x - +hit.dataset.l) / +hit.dataset.w)), f0 = res.f[0], f1 = res.f[res.f.length - 1];
        R.marker = opts.scale === "lin" ? f0 + u * (f1 - f0) : f0 * Math.pow(f1 / f0, u);
        render();
      });
    }
    // Touchstone (.sNp) or CSV of the last run
    function exportAs(kind) {
      const res = S.rf.res; if (!res) return;
      const base = (baseName && baseName()) || "circuit";
      let text, name;
      if (kind === "csv") {
        const head = ["f (Hz)"]; for (let i = 0; i < res.N; i++) for (let j = 0; j < res.N; j++) head.push(`S${i + 1}${j + 1} dB`, `S${i + 1}${j + 1} deg`);
        if (res.nf) head.push("NF dB");
        const lines = [head.join(",")];
        res.f.forEach((f, k) => {
          const row = [f]; for (let i = 0; i < res.N; i++) for (let j = 0; j < res.N; j++) { const v = res.s(i, j, k); row.push(M().db(v).toFixed(4), (Math.atan2(v[1], v[0]) * 180 / Math.PI).toFixed(3)); }
          if (res.nf) row.push(isFinite(res.nf[k]) ? res.nf[k].toFixed(4) : "");
          lines.push(row.join(","));
        });
        text = lines.join("\n") + "\n"; name = `${base}-rf.csv`;
      } else {
        const z = res.sp.ports.map(p => p.z0);
        text = M().touchstone(res.sp, { format: opts.fmt, unit: "HZ", z0: z[0], title: base, comments: [`ports ${res.sp.ports.map((p, i) => `${p.n} = ${res.names[i]} (${p.z0} Ω)`).join(", ")}`, "linearised at the operating point by Tube Amp CAD"].concat(z.some(v => v !== z[0]) ? ["the ports' Z0 differ; the header gives port 1's"] : []) });
        name = `${base}.s${res.N}p`;
      }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("ok", "Saved " + name);
    }
    function init() {
      const bindIn = (id, key, check) => {
        const el = document.getElementById(id); if (!el) return;
        el.value = opts[key];
        el.addEventListener("change", () => { const v = el.value.trim(); if (!check || check(v)) { opts[key] = el.type === "number" ? +v : v; save(); } el.value = opts[key]; render(); });
      };
      bindIn("rf-from", "from", v => parseEng(v) > 0); bindIn("rf-to", "to", v => parseEng(v) > 0);
      bindIn("rf-points", "points", v => +v >= 2 && +v <= 4001); bindIn("rf-scale", "scale"); bindIn("rf-fmt", "fmt");
      const view = document.getElementById("rf-view");
      if (view) { view.innerHTML = VIEWS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join(""); view.value = opts.view; view.addEventListener("change", () => { opts.view = view.value; save(); render(); }); }
      const btn = document.getElementById("btn-rf-run");
      if (btn) btn.addEventListener("click", () => (S.rf.job ? stop() : run()));
      const ex = document.getElementById("btn-rf-export"), menu = document.getElementById("rf-export-menu");
      if (ex && menu) {
        ex.addEventListener("click", e => { e.stopPropagation(); menu.hidden = !menu.hidden; });
        menu.addEventListener("click", e => { const b = e.target.closest("[data-rf-export]"); if (!b) return; menu.hidden = true; exportAs(b.dataset.rfExport); });
        document.addEventListener("click", () => { menu.hidden = true; });
      }
      render();
    }
    return { changed, init, render, run, stop, exportAs, markerData: () => markerData(S.rf.res, S.rf.marker), matchData: () => matchData(S.rf.res, markerData(S.rf.res, S.rf.marker)), placeMatch };
  }
  CadRf.VIEWS = VIEWS;
  root.CadRf = CadRf;
})(typeof window !== "undefined" ? window : globalThis);
