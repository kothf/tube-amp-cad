/* RF analysis, the RF tab under the schematic: S-parameters between the circuit's RF ports (Sources ›
   RF port), linearised at its operating point (engine sParams), and the figures read off them: |Sij|
   in dB and phase, return loss and VSWR, the impedance seen into each port, group delay, stability
   (K, µ) with the maximum available or stable gain, and the noise figure from port 1 to port 2
   (engine noiseFigure, 290 K). A click on the chart puts the marker there; Export writes a Touchstone
   .sNp or a CSV. The run goes to the engine's pool.
   The Test menu also offers the large-signal tests (rf-large.js, run on the transient): a power sweep (P1dB and
   harmonics), a two-tone test (IM3, IM5, OIP3/IIP3), a mixer test (conversion gain, leakage) and an oscillator test
   (start-up, frequency, amplitude, harmonics, pulling, and Leeson's phase noise). */
(function (root) {
  "use strict";
  const M = () => root.RfMath;
  // what the Show menu offers, and which need two ports
  const VIEWS = [
    ["smith", "Smith chart (S11, S22)"], ["db", "S-parameters, magnitude (dB)"], ["phase", "S-parameters, phase (°)"], ["vswr", "Return loss and VSWR"],
    ["z", "Impedance into each port (R + jX)"], ["delay", "Group delay (S21)"], ["stab", "Stability (K, µ) and gain"], ["nf", "Noise figure (port 1 → 2)"]
  ];
  // the Test menu: the small-signal S-parameter run, then the large-signal tests
  const TESTS = [["sp", "S-parameters (small signal)"], ["sweep", "Power sweep (P1dB)"], ["twotone", "Two-tone (IM3, IP3)"], ["mixer", "Mixer (conversion gain)"], ["osc", "Oscillator (start-up, f, phase noise)"]];
  // each large-signal test's fields: [key, label, default, hint, kind] (kind: port, freq, num, time, out)
  const LS_FIELDS = {
    sweep: [["in", "In port", 1, "The RF port driven by the sine", "port"], ["out", "Out port", 2, "The RF port whose load takes the output power", "port"], ["f", "f", "100M", "The test frequency (Hz)", "freq"],
      ["from", "Pin from", -30, "The first available input power (dBm): low enough to be in the small-signal range", "num"], ["to", "to", 10, "The last input power (dBm)", "num"], ["step", "step", 1, "The power step (dB)", "num"]],
    twotone: [["in", "In port", 1, "The RF port driven by the two tones", "port"], ["out", "Out port", 2, "The RF port whose load the products are read at", "port"], ["f", "f1", "100M", "The first tone (Hz); the second is f1 + Δf", "freq"],
      ["df", "Δf", "1M", "The tone spacing (Hz): the window is a whole period of it", "freq"], ["dbm", "Pin", -20, "Each tone's available power (dBm), well below P1dB", "num"], ["back", "back-off", 10, "The second level, this many dB lower: the slopes between the two correct the intercept", "num"]],
    mixer: [["rf", "RF port", 1, "The RF port of the signal", "port"], ["lo", "LO port", 3, "The RF port of the local oscillator", "port"], ["out", "IF port", 2, "The RF port whose load the IF (|fRF − fLO|) is read at", "port"],
      ["frf", "fRF", "100M", "The signal frequency (Hz)", "freq"], ["flo", "fLO", "89.3M", "The local oscillator frequency (Hz)", "freq"], ["prf", "PRF", -30, "The signal's available power (dBm)", "num"], ["plo", "PLO", 7, "The local oscillator's available power (dBm)", "num"]],
    osc: [["out", "Output", "", "Where the oscillation is read: an RF port (its Z0 is the load) or a named net (put a net label on it)", "out"], ["tStop", "Run", "20u", "The run's length from power-on (s): long enough to start and settle, many cycles", "time"],
      ["pull", "Supply step", 5, "Pulling: a second run with the largest supply this many % higher (0: none)", "num"],
      ["q", "Loaded Q", "", "For Leeson's phase noise: the resonator's loaded Q (empty: no phase noise)", "num"], ["nf", "NF", 6, "For Leeson: the active part's noise figure (dB)", "num"], ["fc", "1/f corner", "10k", "For Leeson: the active part's flicker corner (Hz)", "freq"]]
  };
  const COLORS = ["#00e5ff", "#ffd54f", "#c792ea", "#3fb950", "#ff7b72", "#82aaff", "#f78c6c", "#89ddff"];

  function CadRf(cad) {
    const { S, buildNetlist, cmds, desig, esc, fmtEng, parseEng, pool, setStatus, topo, baseName, place, netNames } = cad;
    const KEY = "tubecad_rf";
    const opts = { from: "1M", to: "1G", points: 201, scale: "log", view: "db", fmt: "MA", mport: 0, mr0: "", e24: true, test: "sp", ls: {}, boardLines: false };
    try { Object.assign(opts, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) {} };
    if (!TESTS.some(t => t[0] === opts.test)) opts.test = "sp";
    Object.keys(LS_FIELDS).forEach(k => { opts.ls[k] = Object.assign(Object.fromEntries(LS_FIELDS[k].map(f => [f[0], f[2]])), opts.ls[k] || {}); });
    S.rf = { seq: 0, job: null, res: null, error: null, stale: false, marker: null, opts, ls: null, lsTest: null };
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
      if (opts.test !== "sp") { runLarge(); return; }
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
    // ---- large-signal tests (rf-large.js) ----
    // the oscillator's output choices: the RF ports, then the nets with a name (labels, rails, connectors)
    function outChoices() {
      const out = ports().map(c => ({ v: "p" + c.params.n, l: `RF port ${c.params.n}` }));
      const names = netNames ? netNames() : new Map();
      names.forEach((name, n) => { if (n > 0 && !/^N\d+$/.test(name)) out.push({ v: "n" + n, l: `net ${name}` }); });
      return out;
    }
    // the options the test gets, or an error
    function lsOptions(test) {
      const o = opts.ls[test], fs = LS_FIELDS[test], P = ports(), nums = P.map(c => +c.params.n), x = { test };
      for (const [k, label, , , kind] of fs) {
        const raw = String(o[k] === undefined ? "" : o[k]).trim();
        if (kind === "port") { if (!nums.includes(+raw)) return { error: `${label}: no RF port ${raw || "?"} on the sheet (Sources › RF port, its number)` }; x[k] = +raw; }
        else if (kind === "freq" || kind === "time") { if (raw === "" && k === "fc") { x[k] = 0; continue; } const v = parseEng(raw); if (!(v > 0)) return { error: `${label}: type a value above 0 (100M, 2.4G, 20u…)` }; x[k] = v; }
        else if (kind === "num") { if (raw === "" && k === "q") { x[k] = null; continue; } const v = +raw; if (!isFinite(v)) return { error: `${label}: type a number` }; x[k] = v; }
        else if (kind === "out") {
          const ch = outChoices(), pick = ch.find(c => c.v === raw) || ch[0];
          if (!pick) return { error: "Output: put an RF port (its Z0 the load) or a net label on the oscillator's output" };
          if (pick.v[0] === "p") x.port = +pick.v.slice(1); else x.node = +pick.v.slice(1);
          x.outName = pick.l;
        }
      }
      if (test === "sweep" && !(x.to > x.from)) return { error: "Pin: the last level must be above the first" };
      if (test === "sweep" && (x.to - x.from) / Math.max(0.1, x.step) > 200) return { error: "At most 200 steps: widen the step" };
      if (test === "mixer" && x.frf === x.flo) return { error: "fRF and fLO must differ" };
      if (test === "osc") { x.maxStep = x.tStop / 20000; x.pull = x.pull / 100; }
      return x;
    }
    function runLarge() {
      stop();
      const R = S.rf, T = topo(), test = opts.test, o = !S.comps.length ? { error: "Empty sheet" } : !T.hasGround ? { error: "Add a ground symbol to simulate" } : lsOptions(test);
      R.lsTest = test;
      if (o.error) { R.lsError = o.error; R.ls = null; render(); return; }
      const nl = buildNetlist(), seq = ++R.seq;
      R.job = { seq, large: true, progress: 0 }; R.lsError = null; R.lsStale = false;
      const label = TESTS.find(t => t[0] === test)[1];
      setStatus("busy", `RF: ${label}…`, 0); render(); cmds.sync();
      const done = r => {
        if (R.seq !== seq) return;
        job = null; R.job = null;
        if (!r.ok) { R.lsError = r.error; R.ls = null; setStatus("warn", "RF: " + r.error); render(); cmds.sync(); return; }
        if (test === "osc" && o.q > 0) {
          // Leeson: the power is the output port's, or 0 dBm read at a net
          const l = root.RfLarge.leeson({ f0: r.f, q: o.q, nf: o.nf, ps: r.pout !== null && isFinite(r.pout) ? r.pout : 0, fc: o.fc, fms: [100, 1e3, 1e4, 1e5, 1e6, 1e7].filter(fm => fm < r.f / 2) });
          if (l.ok) { delete l.at; r.leeson = l; }
        }
        R.ls = Object.assign(r, { test, o });
        setStatus("ok", "RF: " + lsSummary(R.ls));
        render(); cmds.sync();
      };
      const options = Object.assign({}, o, { in: o.in, out: o.out });
      if (test === "osc") delete options.out;
      const fn = { sweep: "sweep", twotone: "twoTone", mixer: "mixer", osc: "osc" }[test];
      options.test = fn;
      if (!pool || !pool.ok) { setTimeout(() => { if (R.seq !== seq) return; let r; try { r = root.RfLarge[fn](TubeSimEngine, nl, options); } catch (e) { r = { ok: false, error: String(e.message || e) }; } done(r); }, 0); return; }
      job = pool.run({ netlist: nl, kind: "rflarge", options }, { urgent: true, high: true, onResult: done, onProgress: p => { if (R.seq === seq && R.job) { R.job.progress = p; setStatus("busy", `RF: ${label}…`, p); } } });
    }
    const dB = (v, d) => (isFinite(v) ? v.toFixed(d === undefined ? 2 : d).replace(/^-/, "−") : "—");
    function lsSummary(r) {
      if (r.test === "sweep") return `gain ${dB(r.gain)} dB` + (r.p1db ? `, P1dB ${dB(r.p1db.in, 1)} dBm in, ${dB(r.p1db.out, 1)} dBm out` : ", no 1 dB compression in the range");
      if (r.test === "twotone") return `IM3 ${dB(r.im3, 1)} dBc, OIP3 ${dB(r.oip3, 1)} dBm, IIP3 ${dB(r.iip3, 1)} dBm`;
      if (r.test === "mixer") return `IF ${fmtEng(r.fif, "Hz", 4)}, conversion gain ${dB(r.gain)} dB`;
      return `oscillates at ${fmtEng(r.f, "Hz", 6)}` + (r.tUp ? `, starts in ${fmtEng(r.tUp, "s", 3)}` : "");
    }
    // Pout and gain against Pin, the small-signal line and the P1dB point
    function sweepChart(r) {
      const W = 520, H = 240, L = 50, Rm = 50, Tp = 18, B = 30, rows = r.rows, x0 = rows[0].pin, x1 = rows[rows.length - 1].pin;
      const X = v => L + (v - x0) / (x1 - x0 || 1) * (W - L - Rm);
      const ax = vals => { let lo = Math.min(...vals.filter(isFinite)), hi = Math.max(...vals.filter(isFinite)); if (!(hi > lo)) { lo -= 1; hi += 1; } const st = [1, 2, 5, 10, 20].find(s => (hi - lo) / s <= 6) || 50; return { lo: Math.floor(lo / st) * st, hi: Math.ceil(hi / st) * st, step: st }; };
      const pv = rows.map(q => q.pout).concat(rows.map(q => q.pin + r.gain)).filter(v => v <= Math.max(...rows.map(q => q.pout)) + 6);
      const A = ax(pv), A2 = ax(rows.map(q => q.gain)), Y = (v, a) => Tp + (a.hi - Math.max(a.lo, Math.min(a.hi, v))) / (a.hi - a.lo) * (H - Tp - B);
      let s = `<svg class="pw-chart rf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Output power and gain against input power">`;
      const st = [1, 2, 5, 10].find(q => (x1 - x0) / q <= 8) || 20;
      for (let v = Math.ceil(x0 / st) * st; v <= x1; v += st) { const x = X(v); s += `<line class="g1" x1="${x}" x2="${x}" y1="${Tp}" y2="${H - B}"/><text class="ax" x="${x}" y="${H - B + 14}" text-anchor="middle">${dB(v, 0)}</text>`; }
      s += `<text class="ax" x="${W - Rm}" y="${H - 2}" text-anchor="end">Pin, dBm</text>`;
      for (let v = A.lo; v <= A.hi + A.step / 2; v += A.step) { const y = Y(v, A); s += `<line class="g1" x1="${L}" x2="${W - Rm}" y1="${y}" y2="${y}"/><text class="ax" x="${L - 4}" y="${y + 4}" text-anchor="end">${dB(v, 0)}</text>`; }
      for (let v = A2.lo; v <= A2.hi + A2.step / 2; v += A2.step) s += `<text class="ax" x="${W - Rm + 4}" y="${Y(v, A2) + 4}">${dB(v, 0)}</text>`;
      s += `<text class="ax" x="${L - 4}" y="${Tp - 8}" text-anchor="end">dBm</text><text class="ax" x="${W - Rm + 4}" y="${Tp - 8}">dB</text>`;
      const line = (pts, col, dash) => `<polyline style="stroke:${col}"${dash ? ' stroke-dasharray="5 3"' : ""} points="${pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ")}"/>`;
      s += line(rows.map(q => [X(q.pin), Y(q.pin + r.gain, A)]), "#8b949e", true);
      s += line(rows.map(q => [X(q.pin), Y(q.pout, A)]), COLORS[0]);
      s += line(rows.map(q => [X(q.pin), Y(q.gain, A2)]), COLORS[1]);
      (rows[0].harm || []).forEach((_, h) => { s += line(rows.map(q => [X(q.pin), Y(q.pout + q.harm[h], A)]), COLORS[2 + h], true); });
      if (r.p1db) s += `<circle class="rf-p1" cx="${X(r.p1db.in).toFixed(1)}" cy="${Y(r.p1db.out, A).toFixed(1)}" r="4" fill="#ff7b72"><title>P1dB: ${dB(r.p1db.in, 1)} dBm in, ${dB(r.p1db.out, 1)} dBm out</title></circle>`;
      const key = [["Pout", COLORS[0]], ["gain", COLORS[1]], ["linear", "#8b949e"]].concat((rows[0].harm || []).map((_, h) => [`H${h + 2}`, COLORS[2 + h]])).map(([n, c]) => `<span class="k" style="background:${c}"></span>${esc(n)}`).join(" ");
      return s + "</svg>" + `<div class="pw-key">${key}${r.p1db ? ` <span class="k" style="background:#ff7b72"></span>P1dB` : ""}</div>`;
    }
    function lsForm(test) {
      const o = opts.ls[test];
      return `<div class="rf-ls-form">` + LS_FIELDS[test].map(([k, label, , hint, kind]) => {
        if (kind === "out") { const ch = outChoices(); return `<label title="${esc(hint)}">${esc(label)} <select data-rf-ls="${k}" class="tol-sel">${ch.map(c => `<option value="${c.v}"${c.v === o[k] ? " selected" : ""}>${esc(c.l)}</option>`).join("") || `<option value="">(none)</option>`}</select></label>`; }
        const unit = kind === "freq" ? " Hz" : kind === "time" ? " s" : k === "pull" ? " %" : ["from", "to", "dbm", "prf", "plo"].includes(k) ? " dBm" : ["step", "back", "nf"].includes(k) ? " dB" : "";
        return `<label title="${esc(hint)}">${esc(label)} <input data-rf-ls="${k}" class="tol-num${kind === "port" ? " rf-port-n" : ""}" value="${esc(String(o[k]))}">${unit}</label>`;
      }).join(" ") + `</div>`;
    }
    function lsResult(r) {
      const card = (label, value, title, main) => `<div class="pw-card${main ? " main" : ""}" title="${esc(title)}"><span>${label}</span><b>${value}</b></div>`;
      const tbl = (head, rows) => `<table class="nz-table"><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.map(rw => `<tr>${rw.map((c, i) => `<td${i ? ' class="n mono"' : ""}>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      if (r.test === "sweep") {
        const cards = card("Gain", `${dB(r.gain)} dB`, "Small-signal gain: delivered power into the output port's Z0 over the available power at the input, at the first level", true)
          + card("P1dB in", r.p1db ? `${dB(r.p1db.in, 1)} dBm` : "—", "Input power where the gain is 1 dB below the small-signal gain")
          + card("P1dB out", r.p1db ? `${dB(r.p1db.out, 1)} dBm` : "—", "Output power at the 1 dB compression point");
        const rows = r.rows.map(q => [`${dB(q.pin, 1)} dBm`, `${dB(q.pout)} dBm`, `${dB(q.gain)} dB`].concat(q.harm.map(h => `${dB(h, 1)} dBc`)));
        return `<div class="pw-wrap"><div class="pw-left rf-left"><div class="pw-cards">${cards}</div>${sweepChart(r)}</div><div class="pw-right"><div class="muted rf-at">At ${esc(fmtEng(r.f, "Hz", 4))}${r.p1db ? "" : " · no 1 dB compression in this range: raise the last level"}</div>${tbl(["Pin", "Pout", "Gain"].concat(r.rows[0].harm.map((_, h) => `H${h + 2}`)), rows)}</div></div>`;
      }
      if (r.test === "twotone") {
        const cards = card("OIP3", `${dB(r.oip3, 1)} dBm`, "Output third-order intercept: where the fundamental and IM3 lines (slopes 1 and 3) meet, from the two levels' slopes", true)
          + card("IIP3", `${dB(r.iip3, 1)} dBm`, "Input third-order intercept: OIP3 minus the gain") + card("IM3", `${dB(r.im3, 1)} dBc`, "The larger third-order product (2f1 − f2 or 2f2 − f1) below each tone")
          + card("IM5", `${dB(r.im5, 1)} dBc`, "The larger fifth-order product (3f1 − 2f2 or 3f2 − 2f1) below each tone") + card("Gain", `${dB(r.gain)} dB`, "Each tone's gain at this level");
        const lv = q => [`${dB(q.pin, 1)} dBm`, `${dB(q.fund)} dBm`, `${dB(q.im3 - q.fund, 1)} dBc`, `${dB(q.im5 - q.fund, 1)} dBc`];
        const warn = Math.abs(r.slope3 - 3) > 0.5 ? `<div class="bom-empty tol-note">The IM3 slope is ${dB(r.slope3, 2)}, not 3: the level is near compression (lower it) or the products are at the noise floor (raise it).</div>` : "";
        return warn + `<div class="pw-wrap"><div class="pw-left rf-left"><div class="pw-cards">${cards}</div></div><div class="pw-right"><div class="muted rf-at">Tones ${esc(fmtEng(r.f1, "Hz", 6))} and ${esc(fmtEng(r.f2, "Hz", 6))} · slopes ${dB(r.slope1, 2)} and ${dB(r.slope3, 2)} dB/dB</div>${tbl(["Pin (each)", "Tone out", "IM3", "IM5"], [lv(r.hi), lv(r.lo)])}</div></div>`;
      }
      if (r.test === "mixer") {
        const cards = card("Conversion gain", `${dB(r.gain)} dB`, "IF power into the IF port's Z0 over the RF port's available power", true) + card("IF", `${dB(r.pif)} dBm`, "IF power at |fRF − fLO|")
          + card("LO → IF", `${dB(r.loToIf, 1)} dB`, "LO power at the IF port relative to the LO's available power (isolation)") + card("RF → IF", `${dB(r.rfToIf, 1)} dB`, "RF power at the IF port relative to the RF's available power");
        return `<div class="pw-wrap"><div class="pw-left rf-left"><div class="pw-cards">${cards}</div></div><div class="pw-right"><div class="muted rf-at">fRF ${esc(fmtEng(r.frf, "Hz", 6))}, fLO ${esc(fmtEng(r.flo, "Hz", 6))} (rounded to a common window) → IF ${esc(fmtEng(r.fif, "Hz", 6))}</div>`
          + tbl(["At the IF port", "Power"], [["IF", `${dB(r.pif)} dBm`], ["LO leak", `${dB(r.loLeak, 1)} dBm`], ["RF leak", `${dB(r.rfLeak, 1)} dBm`], ["fRF + fLO", `${dB(r.sum, 1)} dBm`]]) + `</div></div>`;
      }
      const cards = card("Frequency", esc(fmtEng(r.f, "Hz", 6)), "From the average period over the last part of the run (rising zero crossings)", true)
        + card("Amplitude", esc(fmtEng(r.amp, "V", 3)) + " pk", "Half the peak-to-peak swing over the settled cycles") + (r.pout !== null ? card("Pout", `${dB(r.pout)} dBm`, "Fundamental power into the output port's Z0") : "")
        + card("Start-up", r.tUp ? esc(fmtEng(r.tUp, "s", 3)) : "—", "From power-on until the cycles' swing stays at 90 % of the settled amplitude or more")
        + (r.pull ? card("Pulling", `${esc(fmtEng(r.pull.hzPerV, "Hz", 3))}/V`, `The frequency moved ${fmtEng(r.pull.df, "Hz", 3)} with ${r.pull.supply} raised ${fmtEng(r.pull.dv, "V", 3)} (${r.pull.ppmPerV.toFixed(1)} ppm/V)`) : "");
      const harm = tbl(["Harmonic", "Level"], r.harm.map((h, i) => [`H${i + 2}`, `${dB(h, 1)} dBc`]));
      const lee = r.leeson ? `<div class="muted rf-at">Phase noise by Leeson (Q ${r.leeson.q}, NF ${r.leeson.nf} dB, ${dB(r.leeson.ps, 1)} dBm, 1/f corner ${esc(fmtEng(r.leeson.fc, "Hz"))}); the resonator's half-bandwidth f0/2Q is ${esc(fmtEng(r.leeson.corner, "Hz", 3))}</div>`
        + tbl(["Offset", "L(fm)"], r.leeson.points.map(p => [esc(fmtEng(p.fm, "Hz")), `${dB(p.l, 1)} dBc/Hz`])) : `<div class="muted rf-at">Type the loaded Q to get Leeson's phase-noise estimate.</div>`;
      const xname = id => { const c = S.comps.find(k => k.id === id); return c ? desig(c) || id : id; };
      const xt = r.xtal && r.xtal.length ? `<div class="muted rf-at rf-xtal">The crystal's small-signal loop: the rest of the circuit across its motional arm, at the operating point. It starts if −R is above Rm (a margin of 5 or more is the usual rule); the envelope grows by e every τ.${r.richardson ? ` The frequency is two runs at ${esc(fmtEng(r.richardson.h, "s", 2))} and half that steps extrapolated (${esc(fmtEng(r.richardson.f1, "Hz", 8))}, ${esc(fmtEng(r.richardson.f2, "Hz", 8))}).` : ""}</div>`
        + tbl(["Crystal", "f small-signal", "−R", "Rm", "Margin", "τ"], r.xtal.map(x => [esc(xname(x.id)), `${esc(fmtEng(x.f, "Hz", 8))} (${x.ppm >= 0 ? "+" : "−"}${Math.abs(x.ppm).toFixed(0)} ppm)`, esc(fmtEng(-x.r, "Ω", 3)), esc(fmtEng(x.rm, "Ω", 3)), `${dB(x.margin, 1)}${x.starts ? "" : " (no start)"}`, x.tau ? esc(fmtEng(x.tau, "s", 3)) : "—"])) : "";
      return `<div class="pw-wrap"><div class="pw-left rf-left"><div class="pw-cards">${cards}</div><div class="muted rf-at">Read at ${esc(r.o.outName)} · ${r.cycles} cycles measured</div>${harm}</div><div class="pw-right">${xt}${lee}</div></div>`;
    }
    // which routed RF tracks the runs take as lines (Board lines on)
    function boardNote() {
      if (!opts.boardLines) return "";
      const b = S.rf.boardLines;
      if (!S.board) return `<div class="bom-empty tol-note">Board lines is on, but the circuit has no board yet.</div>`;
      if (!b) return "";
      const ls = b.lines.map(l => `${esc(l.name)} ${l.len.toFixed(1)} mm, ${l.z0.toFixed(1)} Ω, ${(l.td * 1e12).toFixed(1)} ps`), sk = b.skipped.map(q => `${esc(q.name)} (${esc(q.why)})`);
      return `<div class="muted rf-at rf-board">${ls.length ? `Board lines: ${ls.join("; ")}` : "Board lines: no routed net of an RF class (Design rules: a class with Z₀) between two pads"}${sk.length ? ` · not as lines: ${sk.join(", ")}` : ""}</div>`;
    }
    function renderLarge(host) {
      const R = S.rf, test = opts.test, r = R.ls && R.lsTest === test && R.ls.test === test ? R.ls : null;
      let body;
      if (R.job) body = `<div class="bom-empty">Running the ${esc(TESTS.find(t => t[0] === test)[1].toLowerCase())} on the transient…</div>`;
      else if (R.lsError && R.lsTest === test) body = `<div class="bom-empty">${esc(R.lsError)}</div>`;
      else if (r) body = (R.lsStale ? `<div class="bom-empty tol-note">The circuit changed since this run: press ▶ Run again.</div>` : "") + lsResult(r);
      else body = `<div class="bom-empty">${esc({ sweep: "Press ▶ Run: the input port is driven with a sine stepped in power, each level run on the transient until the bias settles; you get Pout, gain and harmonics against Pin, and the 1 dB compression point.",
        twotone: "Press ▶ Run: two equal tones f1 and f1 + Δf drive the input port at two levels; you get IM3 and IM5 below the tones and the third-order intercept from the slopes.",
        mixer: "Press ▶ Run: the RF and LO ports are driven together, and the IF port's load is read at |fRF − fLO|; you get the conversion gain and the LO and RF leakage.",
        osc: "Press ▶ Run: the circuit runs from power-on with no drive; you get the start-up time, the settled frequency, amplitude and harmonics, the pulling with the supply, and (with the loaded Q) Leeson's phase noise." }[test])}</div>`;
      host.innerHTML = lsForm(test) + boardNote() + body;
      host.querySelectorAll("[data-rf-ls]").forEach(el => el.addEventListener("change", () => { opts.ls[test][el.dataset.rfLs] = el.value.trim(); save(); }));
    }
    function changed() {
      if (S.rf.ls && !S.rf.lsStale) { S.rf.lsStale = true; if (opts.test !== "sp") render(); }
      if (S.rf.res && !S.rf.stale) { S.rf.stale = true; render(); }
    }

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
      document.querySelectorAll(".rf-sp").forEach(el => { el.hidden = opts.test !== "sp"; });
      if (btn) btn.title = opts.test === "sp" ? "Work out the S-parameters (and the noise figure from port 1 to port 2); press again to stop" : "Run the large-signal test on the transient; press again to stop";
      if (!host || host.hidden) return;
      if (opts.test !== "sp") { renderLarge(host); return; }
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
      host.innerHTML = note + boardNote() + `<div class="pw-wrap"><div class="pw-left rf-left"><div class="pw-cards">${cards}</div>${chart(res, opts.view)}</div>`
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
      const bl = document.getElementById("rf-board");
      if (bl) { bl.checked = !!opts.boardLines; bl.addEventListener("change", () => { opts.boardLines = bl.checked; save(); S.rf.boardLines = null; changed(); if (cad.onBoardLines) cad.onBoardLines(); render(); }); }
      const tsel = document.getElementById("rf-test");
      if (tsel) { tsel.innerHTML = TESTS.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join(""); tsel.value = opts.test; tsel.addEventListener("change", () => { opts.test = tsel.value; save(); render(); }); }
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
    return { changed, init, render, run, stop, exportAs, setTest: k => { opts.test = k; save(); const t = document.getElementById("rf-test"); if (t) t.value = k; render(); }, lsSet: (test, k, v) => { opts.ls[test][k] = v; save(); }, markerData: () => markerData(S.rf.res, S.rf.marker), matchData: () => matchData(S.rf.res, markerData(S.rf.res, S.rf.marker)), placeMatch };
  }
  CadRf.VIEWS = VIEWS;
  CadRf.TESTS = TESTS;
  root.CadRf = CadRf;
})(typeof window !== "undefined" ? window : globalThis);
