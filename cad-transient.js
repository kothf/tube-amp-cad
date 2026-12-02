/* Free transient, the Transient tab under the schematic (Analyze ▾ → Transient): the circuit run
   from its operating point (or from zero) for as long as you set, at the steps the circuit asks
   for (sim-engine.js transient: steps land on every corner of a pulse, PWL or exponential source).
   Nothing has to repeat: start-up, one-shots, oscillators, switching supplies. The viewer plots
   the nets you pick (the scope channels and named nets to begin with), any part's current (I(R3),
   I(Q1.C)) and expressions over them (wave-math.js: V(OUT)-V(IN), V(R1.1)*I(R1), d(), integ()),
   in panes of their own scale, each in time or as a spectrum (FFT); a cursor reads every trace,
   a drag zooms, cursors A and B measure Δt and the figures between them, and a run can be kept
   as a dashed reference under the next. Initial conditions (SPICE's .ic) name nets by their
   connector or rail name, or a part's pin (R3.2, V1.+). */
(function (root) {
  "use strict";
  // "OUT=2.5, B+=300 V1.+=0": [{ name, v }] (the names as typed), or { error }
  function parseIc(text, parseEng) {
    const out = [];
    const s = String(text || "").trim();
    if (!s) return out;
    for (const part of s.split(/[,;\n]+|\s+(?=[^=\s]+\s*=)/).map(x => x.trim()).filter(Boolean)) {
      const m = /^(?:v\()?([^=()\s]+)\)?\s*=\s*(\S+)$/i.exec(part);
      if (!m) return { error: `"${part}" is not NAME=VOLTS` };
      const v = parseEng(m[2].replace(/v$/i, ""));
      if (!isFinite(v)) return { error: `"${m[2]}" is not a voltage` };
      out.push({ name: m[1], v });
    }
    return out;
  }
  // summary of one trace over [i0, i1] of the record: min, max, average and RMS by the time between points
  function traceStats(t, y, i0, i1) {
    i0 = Math.max(0, i0 || 0); i1 = Math.min(t.length - 1, i1 === undefined ? t.length - 1 : i1);
    if (i1 < i0) return null;
    let mn = Infinity, mx = -Infinity, area = 0, sq = 0;
    for (let i = i0; i <= i1; i++) {
      const v = y[i]; if (v < mn) mn = v; if (v > mx) mx = v;
      if (i > i0) { const dt = t[i] - t[i - 1], a = y[i - 1]; area += (a + v) / 2 * dt; sq += (a * a + a * v + v * v) / 3 * dt; }
    }
    const span = t[i1] - t[i0];
    return { min: mn, max: mx, avg: span > 0 ? area / span : y[i0], rms: span > 0 ? Math.sqrt(Math.max(0, sq / span)) : Math.abs(y[i0]), end: y[i1], pp: mx - mn };
  }
  // the record's value at time x, straight between points
  function valueAt(t, y, x) {
    const n = t.length; if (!n) return NaN;
    if (x <= t[0]) return y[0]; if (x >= t[n - 1]) return y[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= x) lo = m; else hi = m; }
    const f = (x - t[lo]) / ((t[hi] - t[lo]) || 1);
    return y[lo] + f * (y[hi] - y[lo]);
  }
  // first index with t ≥ x
  function indexAt(t, x) { let lo = 0, hi = t.length; while (lo < hi) { const m = (lo + hi) >> 1; if (t[m] < x) lo = m + 1; else hi = m; } return lo; }

  const COLORS = ["#00e5ff", "#ffb300", "#c792ea", "#3fb950", "#ff6b81", "#82aaff", "#f78c6c", "#c3e88d"];
  const SKIP = new Set(["frame", "note", "irremote", "ground", "offsheet", "netlabel", "bus", "rail", "scope"]);

  // cad: what this part of the CAD needs from cad-app.js; returns what cad-app.js uses of it
  function CadTransient(cad) {
    const { S, buildNetlist, cmds, compPins, desig, esc, fmtEng, parseEng, pool, setStatus, topo } = cad;
    const LIB = CadLib.LIB, WM = WaveMath;
    const KEY = "tubecad_tran";
    const opts = { mode: "tran", stop: "10m", step: "", from: "", start: "op", ic: "", dcPart: "", dcField: "", dcFrom: "", dcTo: "", dcSteps: 51, dcLog: false };
    try { Object.assign(opts, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) {} };
    // job: the run under way; result: the engine's; traces: what is plotted, [{ expr, pane }] (a net's
    // name or an expression, kept across runs and edits); panes: [{ fft }] (a pane shows its traces
    // in time, or their spectrum); active: the pane new traces go to; view: the time span shown
    // [t0, t1] (null: all); hover: the pointer's time (or frequency in a spectrum); cur: cursors A and
    // B (times); ref: a run kept to compare against ({ t, data: { expr: y }, label })
    const TR = S.tran = { seq: 0, job: null, result: null, nets: null, T: null, stale: false, error: null, traces: null, panes: [{ fft: false }], active: 0, view: null, hover: null, hoverPane: 0, cur: { a: null, b: null }, ref: null, meas: [], progress: 0 };
    let job = null, cache = new Map(), cacheOf = null;

    // every net with a name: { net, name, key, kind: "conn" | "scope" | "pin" }. A net is named by
    // its sheet connector or rail, else by a part's pin on it (R3.2); the scope channels too
    function netNames() {
      const T = topo(), byNet = new Map(), add = (net, name, kind) => {
        if (net === undefined || net === 0) return;
        const cur = byNet.get(net), rank = { conn: 0, label: 1, scope: 2, pin: 3 };
        if (!cur || rank[kind] < rank[cur.kind]) byNet.set(net, { net, name, kind, alias: cur ? [cur.name].concat(cur.alias || []) : [] });
        else (cur.alias = cur.alias || []).push(name);
      };
      S.comps.forEach(c => {
        if (!LIB[c.type] || c.type === "frame" || c.type === "note" || c.type === "ground") return;
        if (c.type === "offsheet" || c.type === "rail" || c.type === "netlabel") { const n = String(c.params.name || "").trim(); if (n) add(T.pinNet.get(c.id + ":" + compPins(c)[0].id), n, c.type === "netlabel" ? "label" : "conn"); return; }
        const d = desig(c);
        if (c.type === "scope") { compPins(c).forEach(p => { if (/^CH/i.test(p.id)) add(T.pinNet.get(c.id + ":" + p.id), `${d || "scope"} ${p.id}`, "scope"); }); return; }
        if (!d) return;
        compPins(c).forEach(p => add(T.pinNet.get(c.id + ":" + p.id), `${d}.${p.id}`, "pin"));
      });
      const list = [...byNet.values()];
      list.forEach(x => { x.key = x.name.toUpperCase(); });
      return list.sort((a, b) => ({ conn: 0, scope: 1, pin: 2 })[a.kind] - ({ conn: 0, scope: 1, pin: 2 })[b.kind] || a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    // the currents that can be plotted: I(R3) for a part of two pins (into its first pin), I(Q1.C) for each pin of the others
    function currentNames() {
      const out = [];
      S.comps.forEach(c => {
        if (!LIB[c.type] || SKIP.has(c.type)) return;
        const d = desig(c), pins = compPins(c); if (!d || pins.length < 2) return;
        if (pins.length === 2) out.push(`I(${d})`); else pins.forEach(p => out.push(`I(${d}.${p.id})`));
      });
      return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    }
    // a name typed in the initial conditions or kept as a trace: the net it is now
    function findNet(list, name) {
      const k = String(name).trim().toUpperCase();
      const hit = list.find(x => x.key === k || (x.alias || []).some(a => a.toUpperCase() === k));
      return hit ? hit.net : undefined;
    }
    // what is plotted to begin with: the scope channels, else the named nets (not the supplies'
    // own rails), else the generator's output
    function defaultTraces(list) {
      const sc = list.filter(x => x.kind === "scope").map(x => x.name);
      if (sc.length) return sc.slice(0, 6);
      const conn = list.filter(x => x.kind === "conn").map(x => x.name);
      if (conn.length) return conn.slice(0, 4);
      const g = S.comps.find(c => c.type === "siggen" || c.type === "pickup" || c.type === "phono"), d = g && desig(g);
      return d ? [`${d}.+`] : list.slice(0, 2).map(x => x.name);
    }
    const asTrace = (x, pane) => (typeof x === "string" ? { expr: x, pane: pane || 0 } : { expr: String(x.expr), pane: x.pane | 0 });

    function stop() {
      if (job) { job.cancel(); job = null; }
      if (TR.job) { TR.job = null; TR.seq++; setStatus("idle", "Transient stopped"); render(); cmds.sync(); }
    }
    function run() {
      // Run live is on (cad-mcu.js): the button stops it
      if (TR.result && TR.result.live && cad.stopLive) { cad.stopLive(); return; }
      stop();
      if (opts.mode === "dc") return runDc();
      const T = topo();
      TR.error = !S.comps.length ? "Empty sheet" : !T.hasGround ? "Add a ground symbol to simulate" : null;
      const tStop = parseEng(opts.stop), maxStep = opts.step ? parseEng(opts.step) : 0, tStart = opts.from ? parseEng(opts.from) : 0;
      if (!TR.error && !(tStop > 0)) TR.error = "Set the stop time (10m, 2.5, 500u…)";
      if (!TR.error && opts.step && !(maxStep > 0)) TR.error = "The maximum step is not a time: leave it empty for automatic";
      if (!TR.error && opts.from && !(tStart >= 0 && tStart < tStop)) TR.error = "Save from must be before the stop time";
      const list = netNames(), ic = {};
      if (!TR.error) {
        const p = parseIc(opts.ic, parseEng);
        if (p.error) TR.error = "Initial conditions: " + p.error;
        else for (const { name, v } of p) { const n = findNet(list, name); if (n === undefined) { TR.error = `Initial conditions: no net called ${name} (name a connector, a rail, or a pin like R3.2)`; break; } ic[n] = v; }
      }
      if (TR.error) { TR.result = null; render(); return; }
      const netlist = buildNetlist();
      const seq = ++TR.seq;
      TR.job = { seq, t0: Date.now() }; TR.progress = 0; TR.stale = false;
      if (!TR.traces) TR.traces = defaultTraces(list).map(x => asTrace(x));
      const options = { tStop, tStart, maxStep: maxStep || undefined, uic: opts.start === "zero", ic, currents: true, budgetMs: 300000 };
      const done = result => {
        if (TR.seq !== seq) return;
        job = null; TR.job = null;
        if (result.ok) {
          result.kind = "tran";
          TR.result = result; TR.nets = list; TR.T = T; TR.error = null;
          // the zoom and the cursors stay while they fit the new run
          if (TR.view && !(TR.view[0] >= result.t[0] && TR.view[1] <= result.tStop)) TR.view = null;
          ["a", "b"].forEach(k => { if (TR.cur[k] !== null && !(TR.cur[k] >= result.t[0] && TR.cur[k] <= result.tStop)) TR.cur[k] = null; });
        } else { TR.result = null; TR.error = result.error || "The transient failed"; }
        if (cad.onTran) cad.onTran(result, TR.error);
        setStatus(result.ok ? "ok" : "error", result.ok ? `Transient: ${fmtEng(result.tStop, "s")} in ${(result.elapsedMs / 1000).toFixed(1)} s · ${result.steps} steps${result.rejected ? ` (${result.rejected} retaken shorter)` : ""}` : "Transient: " + TR.error);
        render(); cmds.sync();
      };
      render(); cmds.sync();
      setStatus("busy", "Transient…", 0);
      if (!pool.ok) { setTimeout(() => done(TubeSimEngine.transient(netlist, options)), 0); return; }
      job = pool.run({ netlist, options, kind: "tran" }, {
        urgent: true, onResult: done,
        onProgress: f => { if (TR.seq !== seq) return; TR.progress = f; setStatus("busy", `Transient… ${Math.floor(f * 100)} %`, f); if (cad.onTranProgress) cad.onTranProgress(f); const b = document.getElementById("btn-tr-run"); if (b) b.textContent = `■ Stop · ${Math.floor(f * 100)} %`; }
      });
    }
    // what a DC sweep can step: the parts with a numeric value ([{ id, name, fields }]), and the
    // temperature of every part that has one (the transistors, built in and in SPICE parts)
    function dcTargets() {
      const out = [];
      S.comps.forEach(c => { const d = desig(c), def = LIB[c.type]; if (!d || !def || SKIP.has(c.type)) return; const fields = CadSweep.fieldsOf(def, c).filter(f => f.key !== "temp"); if (fields.length) out.push({ id: c.id, name: d, fields }); });
      return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    const tempParts = () => S.comps.filter(c => LIB[c.type] && (LIB[c.type].fields || []).some(f => f.key === "temp" && (!f.when || f.when(c))));
    // the sweep asked for: { label, unit, key, parts: [comp], values } or { error }
    function dcPlan() {
      let parts, key, label, unit, a, b, field = null;
      if (opts.dcPart === "@temp") {
        parts = tempParts(); key = "temp"; label = "temperature"; unit = "°C";
        if (!parts.length) return { error: "No part here has a temperature to sweep (the transistors, built in or in a SPICE part, do)" };
        a = opts.dcFrom === "" ? -20 : parseEng(opts.dcFrom); b = opts.dcTo === "" ? 100 : parseEng(opts.dcTo);
      } else {
        const c = S.comps.find(x => x.id === opts.dcPart);
        if (!c) return { error: "Pick what to sweep: a part's value (a supply's voltage, a resistor…) or the temperature" };
        const fields = CadSweep.fieldsOf(LIB[c.type], c).filter(f => f.key !== "temp");
        field = fields.find(f => f.key === opts.dcField) || fields[0];
        if (!field) return { error: `${desig(c)} has no value to sweep` };
        parts = [c]; key = field.key; label = `${desig(c)} ${field.label.toLowerCase()}`; unit = field.unit || "";
        const nom = +c.params[key];
        a = opts.dcFrom === "" ? (field.range ? field.min || 0 : nom >= 0 ? 0 : 2 * nom) : parseEng(opts.dcFrom);
        b = opts.dcTo === "" ? (field.range ? (field.max === undefined ? 1 : field.max) : nom > 0 ? 2 * nom : nom < 0 ? 0 : 1) : parseEng(opts.dcTo);
      }
      if (!isFinite(a) || !isFinite(b) || a === b) return { error: "Set From and To (two different values)" };
      if (a > b) { const x = a; a = b; b = x; }
      const steps = Math.max(2, Math.min(1001, Math.round(+opts.dcSteps) || 51));
      return { label, unit, key, parts, values: CadSweep.values(a, b, steps, opts.dcLog && a > 0), field };
    }
    function runDc() {
      const T = topo();
      TR.error = !S.comps.length ? "Empty sheet" : !T.hasGround ? "Add a ground symbol to simulate" : null;
      const plan = TR.error ? null : dcPlan();
      if (plan && plan.error) TR.error = plan.error;
      if (TR.error) { TR.result = null; render(); return; }
      const list = netNames();
      // each value's netlist: the parts' value set, the netlist built, the value put back (nothing sees it)
      const keep = plan.parts.map(c => c.params[plan.key]);
      const netlists = plan.values.map(v => { plan.parts.forEach(c => { c.params[plan.key] = v; }); try { return buildNetlist(); } finally { plan.parts.forEach((c, k) => { c.params[plan.key] = keep[k]; }); } });
      const seq = ++TR.seq;
      TR.job = { seq, t0: Date.now() }; TR.progress = 0; TR.stale = false;
      if (!TR.traces) TR.traces = defaultTraces(list).map(x => asTrace(x));
      const options = { netlists, x: plan.values, currents: true, budgetMs: 300000 };
      const done = result => {
        if (TR.seq !== seq) return;
        job = null; TR.job = null;
        if (result.ok) {
          Object.assign(result, { kind: "dc", xUnit: plan.unit, sweepName: plan.label });
          TR.result = result; TR.nets = list; TR.T = T; TR.error = null;
          if (TR.view && !(TR.view[0] >= result.t[0] && TR.view[1] <= result.t[result.t.length - 1])) TR.view = null;
          ["a", "b"].forEach(k => { if (TR.cur[k] !== null && !(TR.cur[k] >= result.t[0] && TR.cur[k] <= result.t[result.t.length - 1])) TR.cur[k] = null; });
        } else { TR.result = null; TR.error = result.error || "The DC sweep failed"; }
        setStatus(result.ok ? (result.failed.length ? "warn" : "ok") : "error", result.ok ? `DC sweep of ${plan.label}: ${result.points} points in ${(result.elapsedMs / 1000).toFixed(1)} s${result.failed.length ? `, ${result.failed.length} without an operating point (gaps)` : ""}` : "DC sweep: " + TR.error);
        render(); cmds.sync();
      };
      render(); cmds.sync();
      setStatus("busy", "DC sweep…", 0);
      if (!pool.ok) { setTimeout(() => done(TubeSimEngine.dcSweep(netlists, options)), 0); return; }
      job = pool.run({ options, kind: "dcsweep" }, {
        urgent: true, onResult: done,
        onProgress: f => { if (TR.seq !== seq) return; TR.progress = f; setStatus("busy", `DC sweep… ${Math.floor(f * 100)} %`, f); const b = document.getElementById("btn-tr-run"); if (b) b.textContent = `■ Stop · ${Math.floor(f * 100)} %`; }
      });
    }
    // the tool row: the transient's fields or the DC sweep's
    function syncMode() {
      document.querySelectorAll(".tr-only").forEach(el => { el.hidden = opts.mode === "dc"; });
      document.querySelectorAll(".dc-only").forEach(el => { el.hidden = opts.mode !== "dc"; });
      const ps = document.getElementById("tr-dc-part"), fs = document.getElementById("tr-dc-field");
      if (!ps || opts.mode !== "dc") return;
      const tg = dcTargets();
      const html = `<option value="">Sweep…</option><option value="@temp">Temperature (every transistor)</option>` + tg.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("");
      if (document.activeElement !== ps) { if (ps.innerHTML !== html) ps.innerHTML = html; ps.value = tg.some(x => x.id === opts.dcPart) || opts.dcPart === "@temp" ? opts.dcPart : ""; }
      const t = tg.find(x => x.id === opts.dcPart), fh = t ? t.fields.map(f => `<option value="${esc(f.key)}">${esc(f.label)}${f.unit ? ` (${esc(f.unit)})` : ""}</option>`).join("") : "";
      if (fs && document.activeElement !== fs) { if (fs.innerHTML !== fh) fs.innerHTML = fh; fs.hidden = !t; if (t) fs.value = t.fields.some(f => f.key === opts.dcField) ? opts.dcField : t.fields[0].key; }
    }
    function changed() { if (TR.result && !TR.stale) { TR.stale = true; render(); } }

    // a part's current in the run, by I(R3) (into its first pin) or I(Q1.C) (into that pin)
    function partCurrent(name) {
      const r = TR.result, T = TR.T;
      if (!r.pinI) throw new Error("this run has no currents: run again");
      const key = String(name).trim().toUpperCase();
      let c = S.comps.find(x => (desig(x) || "").toUpperCase() === key), pin = null;
      if (!c) {
        const dot = key.lastIndexOf(".");
        if (dot > 0) { c = S.comps.find(x => (desig(x) || "").toUpperCase() === key.slice(0, dot)); if (c) { pin = compPins(c).find(p => p.id.toUpperCase() === key.slice(dot + 1)); if (!pin) throw new Error(`${desig(c)} has no pin ${name.slice(dot + 1)}`); } }
      }
      if (!c) throw new Error(`no part called ${name}`);
      const pins = compPins(c);
      if (!pin) { if (pins.length !== 2) throw new Error(`name a pin of ${desig(c)}: ${pins.map(p => `I(${desig(c)}.${p.id})`).slice(0, 3).join(", ")}`); pin = pins[0]; }
      const net = T.pinNet.get(c.id + ":" + pin.id);
      if (net === undefined) throw new Error(`${desig(c)}.${pin.id} is not connected`);
      // a part built of several elements may say which one a pin belongs to (a relay's coil pins its
      // coil, the others its contacts): then a pin sharing its net with another of the part's pins
      // (a coil and a common contact on one supply) still has its own current
      const pe = LIB[c.type] && LIB[c.type].pinEl, own = pe ? c.id + pe(pin.id) : null;
      if (pins.some(p => p.id !== pin.id && T.pinNet.get(c.id + ":" + p.id) === net && (!pe || pe(p.id) === pe(pin.id)))) throw new Error(`${desig(c)} has another pin on the same net: its current there is not known`);
      let y = null;
      r.pinI.ids.forEach(([id, node], k) => {
        const s = String(id), h = s.indexOf("#");
        if ((own ? s !== own : (h < 0 ? s : s.slice(0, h)) !== c.id) || node !== net) return;
        const v = r.pinI.vals[k];
        if (!y) y = Float64Array.from(v); else for (let i = 0; i < y.length; i++) y[i] += v[i];
      });
      if (!y) {
        // the part is in the run but nothing of it sits on this pin: an ideal input (a 555's trigger
        // and threshold, a controlled source's control pins) draws no current
        const own = id => { const s = String(id), h = s.indexOf("#"); return (h < 0 ? s : s.slice(0, h)) === c.id; };
        if (r.pinI.ids.some(([id]) => own(id))) return new Float64Array(r.t.length);
        // in the run's wiring but with no element: a connector (a terminal block, a jack, a header)
        // only joins its nets
        throw new Error(`${desig(c)} only joins its nets and carries no current of its own: plot the current of a part wired to it`);
      }
      return y;
    }
    // the logic simulator's nets (result.digital): a logic IC's inputs and outputs and a SPICE part's
    // logic nodes, each named by its part and node (DD1.1:Y, U3:q), plotted as D(DD1.1:Y)
    function digitalNames(r) {
      return ((r && r.digital) || []).map((d, k) => {
        const i = d.name.indexOf("#"), c = i > 0 ? S.comps.find(x => x.id === d.name.slice(0, i)) : null, who = c ? desig(c) || c.id : d.name.slice(0, i);
        return { k, name: i > 0 ? `${who}:${d.name.slice(i + 1)}` : d.name, own: c && c.type === "logicsrc" };
      }).filter(x => !x.own);
    }
    // a logic net as a trace on the run's time points: 0, 1, or ½ for X (undefined)
    function digitalTrace(r, name) {
      const hit = digitalNames(r).find(x => x.name.toUpperCase() === name.trim().toUpperCase()); if (!hit) return null;
      const d = r.digital[hit.k], y = new Float64Array(r.t.length), lv = v => (v === 0 ? 0 : v === 1 ? 1 : 0.5);
      let j = 0, v = d.v.length ? lv(d.v[0]) : 0.5;
      for (let i = 0; i < r.t.length; i++) { while (j < d.t.length && d.t[j] <= r.t[i]) v = lv(d.v[j++]); y[i] = v; }
      return y;
    }
    // a trace's values in the run: { y, unit } or { error }
    function evalTrace(expr) {
      const r = TR.result; if (!r) return { error: "no run" };
      if (cacheOf !== r) { cache = new Map(); cacheOf = r; }
      if (cache.has(expr)) return cache.get(expr);
      let out;
      const net = findNet(TR.nets || [], expr), dm = /^\s*D\((.+)\)\s*$/i.exec(expr);
      if (net !== undefined) out = { y: r.nodes[net], unit: "V", net: true };
      else if (dm) { const y = digitalTrace(r, dm[1]); out = y ? { y, unit: "", dig: true } : { error: `no logic net ${dm[1]}` }; }
      else {
        try {
          const tree = WM.parse(expr);
          out = WM.evaluate(tree, { t: r.t, volt: name => { const k = findNet(TR.nets || [], name); return k === undefined ? null : r.nodes[k]; }, cur: partCurrent });
        } catch (e) { out = { error: e.message }; }
      }
      cache.set(expr, out);
      return out;
    }
    // the traces with their values: { name, expr, pane, color, y, unit, missing, error }
    function shown() {
      if (!TR.traces) return [];
      return TR.traces.map((tr, k) => {
        const v = TR.result ? evalTrace(tr.expr) : { error: "no run" };
        return { name: tr.expr, expr: tr.expr, pane: tr.pane, color: COLORS[k % COLORS.length], y: v.y || null, unit: v.unit || "", dig: !!v.dig, missing: !v.y, error: v.error || null, k };
      });
    }
    const span = () => { const t = TR.result.t; return TR.view || [t[0], t[t.length - 1]]; };
    // a DC sweep's result reads as a run whose "time" is the swept value
    const isDc = () => !!(TR.result && TR.result.kind === "dc");
    const fmtX = x => (isDc() ? fmtEng(x, TR.result.xUnit || "") : fmtEng(x, "s"));
    const unitOfPane = tr => { const u = [...new Set(tr.filter(q => q.y).map(q => q.unit))]; return u.length === 1 ? u[0] : ""; };

    const W = 900, L = 58, R = 12, Tp = 10, B = 28;
    const paneH = () => (TR.panes.length > 1 ? 190 : 280);
    const nice = (a, b, k) => { const raw = (b - a) / k, p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p, st = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, out = []; for (let v = Math.ceil(a / st) * st; v <= b + st * 1e-9; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v); return out; };
    // per pixel column its first, lowest, highest and last point (fast edges stay sharp)
    function polyline(t, y, i0, i1, X, Y, v0, sp, cls, color) {
      const pts = [], cols = W - L - R;
      let col = -1, first = 0, mn = 0, mx = 0, last = 0, imn = 0, imx = 0;
      const flush = () => { if (col < 0) return; const x = (L + col).toFixed(1); const a = imn < imx ? [mn, mx] : [mx, mn]; pts.push(`${x},${Y(first).toFixed(1)}`, `${x},${Y(a[0]).toFixed(1)}`, `${x},${Y(a[1]).toFixed(1)}`, `${x},${Y(last).toFixed(1)}`); };
      for (let i = i0; i <= i1; i++) {
        const v = y[i]; if (!isFinite(v)) continue;
        const c = Math.max(0, Math.min(cols, Math.round((t[i] - v0) / sp * cols)));
        if (c !== col) { flush(); col = c; first = mn = mx = last = v; imn = imx = i; } else { if (v < mn) { mn = v; imn = i; } if (v > mx) { mx = v; imx = i; } last = v; }
      }
      flush();
      return `<polyline${cls ? ` class="${cls}"` : ""} style="stroke:${color}" points="${pts.join(" ")}"/>`;
    }
    // a pane in time: its traces, the kept run's dashed, the cursors
    function chartTime(p, tr) {
      const H = paneH(), r = TR.result, t = r.t, n = t.length, [v0, v1] = span(), sp = (v1 - v0) || 1;
      const i0 = Math.max(0, indexAt(t, v0) - 1), i1 = Math.min(n - 1, indexAt(t, v1));
      const ref = TR.ref, refs = ref ? tr.map(q => ({ q, y: ref.data[q.expr] })).filter(x => x.y) : [];
      const ri0 = ref ? Math.max(0, indexAt(ref.t, v0) - 1) : 0, ri1 = ref ? Math.min(ref.t.length - 1, indexAt(ref.t, v1)) : 0;
      let lo = Infinity, hi = -Infinity;
      const scan = (y, a, b) => { for (let i = a; i <= b; i++) { const v = y[i]; if (!isFinite(v)) continue; if (v < lo) lo = v; if (v > hi) hi = v; } };
      tr.forEach(q => { if (q.y) scan(q.y, i0, i1); });
      refs.forEach(x => scan(x.y, ri0, ri1));
      if (!isFinite(lo)) { lo = -1; hi = 1; }
      if (hi - lo < 1e-12) { const m = Math.max(Math.abs(hi), 1e-6); lo -= m * 0.1; hi += m * 0.1; }
      const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
      const X = x => L + (x - v0) / sp * (W - L - R), Y = v => Tp + (hi - v) / (hi - lo) * (H - Tp - B), unit = unitOfPane(tr);
      let s = `<svg class="pw-chart tr-chart" ${p === 0 ? 'id="tr-chart" ' : ""}data-pane="${p}" data-kind="time" viewBox="0 0 ${W} ${H}" role="img" aria-label="Waveforms, pane ${p + 1}">`;
      nice(v0, v1, 8).forEach(x => { s += `<line class="g1" x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}" y1="${Tp}" y2="${H - B}"/><text class="ax" x="${X(x).toFixed(1)}" y="${H - B + 14}" text-anchor="middle">${esc(fmtX(x))}</text>`; });
      nice(lo, hi, 5).forEach(v => { s += `<line class="g1" x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="ax" x="${L - 5}" y="${(Y(v) + 3).toFixed(1)}" text-anchor="end">${esc(fmtEng(v, unit))}</text>`; });
      refs.forEach(x => { s += polyline(ref.t, x.y, ri0, ri1, X, Y, v0, sp, "tr-ref", x.q.color); });
      tr.forEach(q => { if (q.y) s += polyline(t, q.y, i0, i1, X, Y, v0, sp, "", q.color); });
      ["a", "b"].forEach(k => { const c = TR.cur[k]; if (c !== null && c >= v0 && c <= v1) s += `<line class="tr-mark" x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${Tp}" y2="${H - B}"/><text class="tr-mark-l" x="${(X(c) + 3).toFixed(1)}" y="${Tp + 11}">${k.toUpperCase()}</text>`; });
      if (TR.hover !== null && TR.hoverPane >= 0 && !TR.panes[TR.hoverPane].fft && TR.hover >= v0 && TR.hover <= v1) s += `<line class="tr-cursor" x1="${X(TR.hover).toFixed(1)}" x2="${X(TR.hover).toFixed(1)}" y1="${Tp}" y2="${H - B}"/>`;
      s += `<rect class="tr-zoom" x="0" y="${Tp}" width="0" height="${H - Tp - B}" visibility="hidden"/>`;
      return s + "</svg>";
    }
    // a pane as logic: a lane per trace, high, low or X (hatched). A logic net (D(…)) is its states;
    // a voltage is high above 70 % of its swing over the run, low below 30 %, X between
    const LANE = 30;
    const logicH = n => Tp + Math.max(1, n) * LANE + B;
    function logicLevels(q) {
      if (q.dig) return { lo: 0.25, hi: 0.75 };
      let mn = Infinity, mx = -Infinity; for (let i = 0; i < q.y.length; i++) { const v = q.y[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
      const sw = mx - mn; return sw > 1e-9 ? { lo: mn + 0.3 * sw, hi: mn + 0.7 * sw } : { lo: mn - 1, hi: mn + 1 };
    }
    const logicState = (v, lv) => (v >= lv.hi ? 1 : v <= lv.lo ? 0 : 0.5);
    function chartLogic(p, tr) {
      const qs = tr.filter(q => q.y), H = logicH(qs.length), r = TR.result, t = r.t, n = t.length, [v0, v1] = span(), sp = (v1 - v0) || 1;
      const i0 = Math.max(0, indexAt(t, v0) - 1), i1 = Math.min(n - 1, indexAt(t, v1)), X = x => L + (Math.max(v0, Math.min(v1, x)) - v0) / sp * (W - L - R);
      let s = `<svg class="pw-chart tr-chart tr-logic" ${p === 0 ? 'id="tr-chart" ' : ""}data-pane="${p}" data-kind="time" viewBox="0 0 ${W} ${H}" role="img" aria-label="Logic, pane ${p + 1}">`
        + `<defs><pattern id="tr-hatch-${p}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" class="tr-hatch"/></pattern></defs>`;
      nice(v0, v1, 8).forEach(x => { s += `<line class="g1" x1="${X(x).toFixed(1)}" x2="${X(x).toFixed(1)}" y1="${Tp}" y2="${H - B}"/><text class="ax" x="${X(x).toFixed(1)}" y="${H - B + 14}" text-anchor="middle">${esc(fmtX(x))}</text>`; });
      if (!qs.length) s += `<text class="ax" x="${W / 2}" y="${Tp + LANE / 2}" text-anchor="middle">Nothing to show</text>`;
      qs.forEach((q, k) => {
        const lv = logicLevels(q), yHi = Tp + k * LANE + 6, yLo = Tp + (k + 1) * LANE - 6, yOf = st => (st === 1 ? yHi : st === 0 ? yLo : (yHi + yLo) / 2);
        // the runs of one state over the time shown
        const runs = []; let st = logicState(q.y[i0], lv), a = Math.max(v0, t[i0]);
        for (let i = i0 + 1; i <= i1; i++) { const x = logicState(q.y[i], lv); if (x !== st) { runs.push([a, t[i], st]); st = x; a = t[i]; } }
        runs.push([a, Math.min(v1, t[i1]), st]);
        const pts = [];
        runs.forEach(([a0, a1, x]) => { pts.push(`${X(a0).toFixed(1)},${yOf(x).toFixed(1)}`, `${X(a1).toFixed(1)},${yOf(x).toFixed(1)}`); if (x === 0.5) s += `<rect x="${X(a0).toFixed(1)}" y="${yHi}" width="${Math.max(0.5, X(a1) - X(a0)).toFixed(1)}" height="${yLo - yHi}" fill="url(#tr-hatch-${p})" class="tr-x-run"/>`; });
        s += `<line class="g2" x1="${L}" x2="${W - R}" y1="${Tp + (k + 1) * LANE}" y2="${Tp + (k + 1) * LANE}"/><text class="ax" x="${L - 5}" y="${((yHi + yLo) / 2 + 3).toFixed(1)}" text-anchor="end">${esc((nm => (nm.length > 8 ? nm.slice(0, 7) + "…" : nm))(q.name.replace(/^D\((.*)\)$/i, "$1")))}</text>`;
        s += `<polyline style="stroke:${q.color}" points="${pts.join(" ")}"/>`;
      });
      ["a", "b"].forEach(k => { const c = TR.cur[k]; if (c !== null && c >= v0 && c <= v1) s += `<line class="tr-mark" x1="${X(c).toFixed(1)}" x2="${X(c).toFixed(1)}" y1="${Tp}" y2="${H - B}"/><text class="tr-mark-l" x="${(X(c) + 3).toFixed(1)}" y="${Tp + 11}">${k.toUpperCase()}</text>`; });
      if (TR.hover !== null && TR.hoverPane >= 0 && !TR.panes[TR.hoverPane].fft && TR.hover >= v0 && TR.hover <= v1) s += `<line class="tr-cursor" x1="${X(TR.hover).toFixed(1)}" x2="${X(TR.hover).toFixed(1)}" y1="${Tp}" y2="${H - B}"/>`;
      s += `<rect class="tr-zoom" x="0" y="${Tp}" width="0" height="${H - Tp - B}" visibility="hidden"/>`;
      return s + "</svg>";
    }
    // the spectra of a pane's traces over the time shown (A to B when both cursors are set)
    const fftSpan = () => { const [v0, v1] = span(), a = TR.cur.a, b = TR.cur.b; return a !== null && b !== null && Math.abs(b - a) > 0 ? [Math.min(a, b), Math.max(a, b)] : [v0, v1]; };
    const fftCache = new Map();
    function spectrum(q) {
      const [f0, f1] = fftSpan(), key = q.expr + "|" + f0 + "|" + f1;
      if (fftCache.res !== TR.result) { fftCache.clear(); fftCache.res = TR.result; }
      if (!fftCache.has(key)) fftCache.set(key, WM.fft(TR.result.t, q.y, f0, f1, 65536));
      return fftCache.get(key);
    }
    const fftAxis = [];
    function chartFft(p, tr) {
      const H = paneH(), sps = tr.filter(q => q.y).map(q => ({ q, sp: spectrum(q) })).filter(x => x.sp);
      let s = `<svg class="pw-chart tr-chart" ${p === 0 ? 'id="tr-chart" ' : ""}data-pane="${p}" data-kind="fft" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spectrum, pane ${p + 1}">`;
      if (!sps.length) return s + `<text class="ax" x="${W / 2}" y="${H / 2}" text-anchor="middle">Nothing to show</text></svg>`;
      const fa = sps[0].sp.df, fb = sps[0].sp.f[sps[0].sp.f.length - 1];
      const lf0 = Math.log10(fa), lf1 = Math.log10(Math.max(fb, fa * 10));
      fftAxis[p] = { lf0, lf1 };
      let top = -Infinity;
      sps.forEach(({ sp }) => { for (let k = 1; k < sp.a.length; k++) top = Math.max(top, 20 * Math.log10(sp.a[k] || 1e-30)); });
      top = Math.ceil((top + 3) / 10) * 10; const bot = top - 120;
      const X = f => L + (Math.log10(f) - lf0) / (lf1 - lf0) * (W - L - R), Y = d => Tp + (top - Math.max(bot, Math.min(top, d))) / (top - bot) * (H - Tp - B);
      for (let d = Math.ceil(lf0); d <= lf1; d++) { const f = Math.pow(10, d); s += `<line class="g1" x1="${X(f).toFixed(1)}" x2="${X(f).toFixed(1)}" y1="${Tp}" y2="${H - B}"/><text class="ax" x="${X(f).toFixed(1)}" y="${H - B + 14}" text-anchor="middle">${esc(fmtEng(f, "Hz"))}</text>`; for (let m = 2; m < 10; m++) { const g = m * f; if (Math.log10(g) < lf1) s += `<line class="g2" x1="${X(g).toFixed(1)}" x2="${X(g).toFixed(1)}" y1="${Tp}" y2="${H - B}"/>`; } }
      const unit = unitOfPane(tr);
      for (let d = bot; d <= top; d += 20) s += `<line class="g1" x1="${L}" x2="${W - R}" y1="${Y(d).toFixed(1)}" y2="${Y(d).toFixed(1)}"/><text class="ax" x="${L - 5}" y="${(Y(d) + 3).toFixed(1)}" text-anchor="end">${d} dB${esc(unit)}</text>`;
      sps.forEach(({ q, sp }) => {
        const cols = new Map();
        for (let k = 1; k < sp.a.length; k++) { const c = Math.round(X(sp.f[k])), v = 20 * Math.log10(sp.a[k] || 1e-30); if (!cols.has(c) || v > cols.get(c)) cols.set(c, v); }
        s += `<polyline style="stroke:${q.color}" points="${[...cols].map(([c, v]) => `${c},${Y(v).toFixed(1)}`).join(" ")}"/>`;
      });
      if (TR.hover !== null && TR.hoverPane === p) s += `<line class="tr-cursor" x1="${X(TR.hover).toFixed(1)}" x2="${X(TR.hover).toFixed(1)}" y1="${Tp}" y2="${H - B}"/>`;
      return s + "</svg>";
    }
    function readout(tr) {
      const r = TR.result, x = TR.hover, p = TR.hoverPane;
      if (x === null) return `<span class="muted">Point at a chart to read the traces · drag to zoom in · click: cursor A, Shift+click: cursor B · double-click: all</span>`;
      if (TR.panes[p] && TR.panes[p].fft) {
        return `<b class="mono">${esc(fmtEng(x, "Hz"))}</b> ` + tr.filter(q => q.y && q.pane === p).map(q => { const sp = spectrum(q); if (!sp) return ""; const k = Math.max(1, Math.min(sp.a.length - 1, Math.round(x / sp.df))); return `<span class="tr-val"><i style="background:${q.color}"></i>${esc(q.name)} <b class="mono">${(20 * Math.log10(sp.a[k] || 1e-30)).toFixed(1)} dB${esc(q.unit)}</b> <span class="muted">(${esc(fmtEng(sp.a[k], q.unit, 3))})</span></span>`; }).join(" ");
      }
      const val = q => { const v = valueAt(r.t, q.y, x); if (!TR.panes[q.pane].logic && !q.dig) return fmtEng(v, q.unit); const st = logicState(v, logicLevels(q)); return st === 0.5 ? "X" : String(st); };
      return `<b class="mono">${esc(fmtX(x))}</b> ` + tr.filter(q => q.y && !TR.panes[q.pane].fft).map(q => `<span class="tr-val"><i style="background:${q.color}"></i>${esc(q.name)} <b class="mono">${esc(val(q))}</b></span>`).join(" ");
    }
    function cursorLine() {
      const a = TR.cur.a, b = TR.cur.b;
      if (a === null && b === null) return "";
      const d = a !== null && b !== null ? Math.abs(b - a) : null;
      return `<div class="tr-curline"><span class="tr-mk">A</span> ${a === null ? "—" : esc(fmtX(a))} <span class="tr-mk">B</span> ${b === null ? "—" : esc(fmtX(b))}${d ? (isDc() ? ` · Δ <b class="mono">${esc(fmtX(d))}</b>` : ` · Δt <b class="mono">${esc(fmtX(d))}</b> · 1/Δt <b class="mono">${esc(fmtEng(1 / d, "Hz"))}</b>`) : ""} <button class="btn tr-curx" id="btn-tr-curx" title="Take the cursors off">Clear cursors</button></div>`;
    }
    function render() {
      syncMode();
      const host = document.getElementById("tr-pane"), btn = document.getElementById("btn-tr-run");
      if (btn) btn.textContent = TR.job ? `■ Stop · ${Math.floor(TR.progress * 100)} %` : TR.result && TR.result.live ? "■ Stop live" : "▶ Run";
      const add = document.getElementById("tr-add");
      if (add && document.activeElement !== add) {
        const list = TR.nets && TR.result ? TR.nets : netNames(), have = new Set((TR.traces || []).map(x => x.expr.toUpperCase()));
        const dig = digitalNames(TR.result).map(x => `D(${x.name})`).filter(x => !have.has(x.toUpperCase()));
        const html = `<option value="">+ Plot a net…</option>` + list.filter(x => !have.has(x.key)).map(x => `<option value="${esc(x.name)}">${esc(x.name)}${x.alias && x.alias.length ? " (" + esc(x.alias.slice(0, 2).join(", ")) + ")" : ""}</option>`).join("")
          + (dig.length ? `<optgroup label="Logic nets">${dig.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join("")}</optgroup>` : "");
        if (add.innerHTML !== html) add.innerHTML = html;
        add.value = "";
      }
      const dl = document.getElementById("tr-names");
      if (dl && document.activeElement !== document.getElementById("tr-expr")) {
        const html = (TR.nets && TR.result ? TR.nets : netNames()).map(x => `<option value="${esc(/^[A-Za-z_][\w.]*$/.test(x.name) ? x.name : `V(${x.name})`)}">`).join("") + currentNames().map(x => `<option value="${esc(x)}">`).join("") + digitalNames(TR.result).map(x => `<option value="${esc(`D(${x.name})`)}">`).join("");
        if (dl.innerHTML !== html) dl.innerHTML = html;
      }
      if (!host || host.hidden) return;
      if (TR.error && !TR.job) { host.innerHTML = `<div class="bom-empty">${esc(TR.error)}</div>`; return; }
      if (!TR.result && opts.mode === "dc") { host.innerHTML = `<div class="bom-empty">${TR.job ? "Running the DC sweep…" : "Pick what to sweep (a part's value, such as a supply's voltage or a resistor, or the temperature of every transistor), From, To and the number of points, and press ▶ Run: the circuit's DC operating point at each value, plotted against it (SPICE's .dc). Plot nets, currents (I(R3)) and expressions as in a transient; the cursors read the curves, and Measure finds a value, a slope or where a curve crosses a level."}</div>`; return; }
      if (!TR.result) {
        host.innerHTML = `<div class="bom-empty">${TR.job ? "Running the transient…" : `Press ▶ Run: the circuit runs from ${opts.start === "zero" ? "zero (every capacitor empty)" : "its operating point"} for ${esc(opts.stop || "?")}s, at the steps it needs, and the chart shows the scope channels and named nets (add any net with + Plot a net, or type an expression such as V(OUT)-V(IN) or I(R3)). A pulse, PWL or exponential generator gives one-off events: start-up, a step response, a switching supply's soft start.`}</div>`;
        return;
      }
      if (TR.active >= TR.panes.length) TR.active = TR.panes.length - 1;
      if (isDc()) TR.panes.forEach(pn => { pn.fft = false; });
      const tr = shown(), r = TR.result, t = r.t, [v0, v1] = span();
      const ca = TR.cur.a, cb = TR.cur.b, both = ca !== null && cb !== null && ca !== cb;
      const [s0, s1] = both ? [Math.min(ca, cb), Math.max(ca, cb)] : [v0, v1], i0 = indexAt(t, s0), i1 = Math.min(t.length - 1, indexAt(t, s1));
      const chip = q => `<span class="tr-chip${q.missing ? " gone" : ""}" title="${q.error ? esc(q.error) : esc(q.name) + (q.unit ? " (" + esc(q.unit) + ")" : "")}"><i style="background:${q.color}"></i>${esc(q.name)}${q.error ? ` <span class="tr-err">${esc(q.error)}</span>` : ""}${TR.panes.length > 1 ? `<button class="tr-x tr-mv" data-k="${q.k}" title="Move it to the next pane" aria-label="Move ${esc(q.name)} to the next pane">⇅</button>` : ""}<button class="tr-x" data-k="${q.k}" title="Stop plotting it" aria-label="Remove ${esc(q.name)}">×</button></span>`;
      const panes = TR.panes.map((pn, p) => {
        const mine = tr.filter(q => q.pane === p);
        let info = "";
        if (pn.fft) info = mine.filter(q => q.y).map(q => { const pk = WM.peak(spectrum(q)); return pk ? `<span class="muted tr-info">${esc(q.name)} peak ${esc(fmtEng(pk.f, "Hz", 1))} ${esc(fmtEng(pk.a, q.unit, 3))}</span>` : ""; }).join("");
        return `<div class="tr-panebox${p === TR.active ? " on" : ""}" data-pane="${p}"><div class="tr-chips"><button class="tr-pn" data-p="${p}" title="New traces go to this pane">${TR.panes.length > 1 ? `Pane ${p + 1}` : "Traces"}</button>${mine.map(chip).join("")}`
          + `<span class="tr-pane-tools">${isDc() ? "" : `<button class="btn tr-logic-b${pn.logic ? " active" : ""}" data-p="${p}" title="Show this pane's traces as logic: a lane each, high, low or X (between 30 and 70 % of a voltage's swing), as a logic analyser does">${pn.logic ? "Analogue" : "Logic"}</button><button class="btn tr-fft${pn.fft ? " active" : ""}" data-p="${p}" title="Show this pane's traces as a spectrum (FFT of the time shown, or from cursor A to B), or back in time">${pn.fft ? "Time" : "FFT"}</button>`}${TR.panes.length > 1 ? `<button class="btn tr-px" data-p="${p}" title="Remove this pane and its traces">×</button>` : ""}</span></div>${info ? `<div class="tr-chips">${info}</div>` : ""}`
          + (pn.fft ? chartFft(p, mine) : pn.logic ? chartLogic(p, mine) : chartTime(p, mine)) + `</div>`;
      }).join("");
      const timeTr = tr.filter(q => q.y && !TR.panes[q.pane].fft);
      const rows = timeTr.map(q => {
        const st = traceStats(t, q.y, i0, i1); if (!st) return "";
        const at = k => (TR.cur[k] === null ? "" : `<td class="n mono">${esc(fmtEng(valueAt(t, q.y, TR.cur[k]), q.unit, 4))}</td>`);
        return `<tr><td><i class="tr-sw" style="background:${q.color}"></i>${esc(q.name)}</td>${["min", "max", "pp", "avg", "rms", "end"].map(k => `<td class="n mono">${esc(fmtEng(st[k], q.unit, 4))}</td>`).join("")}${at("a")}${at("b")}${both ? `<td class="n mono">${esc(fmtEng(valueAt(t, q.y, cb) - valueAt(t, q.y, ca), q.unit, 4))}</td>` : ""}</tr>`;
      }).join("");
      const over = both ? "from A to B" : "over the time shown";
      const note = (r.live ? `<div class="bom-empty tol-note" role="status">Run live: the last ${esc(fmtEng(t[t.length - 1] - t[0], "s", 2))} of the run, drawn as it goes. Press ■ Stop live to zoom and measure.</div>` : TR.stale ? `<div class="bom-empty tol-note">The circuit changed since this run: press ▶ Run again.</div>` : "")
        + (TR.job ? `<div class="bom-empty tol-note">Running again…</div>` : "");
      host.innerHTML = note + `<div class="tr-wrap"><div class="tr-chips">${isDc() ? `<span class="muted tr-info" title="The swept value and how many points were solved">DC sweep of ${esc(r.sweepName)} · ${r.points} points${r.failed.length ? ` · ${r.failed.length} without an operating point` : ""}${TR.view ? ` · showing ${esc(fmtX(v0))} to ${esc(fmtX(v1))}` : ""}</span>` : `<span class="muted tr-info" title="Steps the run took, and how many were taken again shorter because the waveform turned faster than the step">${esc(fmtEng(r.tStop, "s"))} · ${r.steps} steps · ${r.points} points${TR.view ? ` · showing ${esc(fmtX(v0))} to ${esc(fmtX(v1))}` : ""}</span>`}`
        + `<button class="btn" id="btn-tr-pane" title="Add a pane under the others: traces added next go there (each pane has its own scale)">+ Pane</button>`
        + `<button class="btn" id="btn-tr-keep" title="Keep this run's traces to compare: they are drawn dashed under the next runs">${TR.ref ? "Keep this run instead" : "Keep as reference"}</button>${TR.ref ? `<button class="btn" id="btn-tr-unref" title="Stop drawing the kept run (${esc(TR.ref.label)})">Clear reference</button>` : ""}`
        + `<button class="btn tr-csv" id="btn-tr-csv" title="Save the traces in time as a CSV file (time and one column per trace)">CSV</button>${TR.view ? `<button class="btn" id="btn-tr-all" title="Show the whole run (or double-click the chart)">Show all</button>` : ""}</div>`
        + panes + `<div class="tr-read" id="tr-read">${readout(tr)}</div>` + cursorLine()
        + `<table class="nz-table tr-table"><thead><tr><th style="text-align:left" title="Figures ${over}">Trace</th><th>Min</th><th>Max</th><th title="Peak to peak">p-p</th><th title="Average ${over}">Average</th><th title="RMS ${over} (with the DC)">RMS</th><th title="At the end of the time shown">End</th>${ca !== null ? `<th title="At cursor A">At A</th>` : ""}${cb !== null ? `<th title="At cursor B">At B</th>` : ""}${both ? `<th title="The value at B less the value at A">B − A</th>` : ""}</tr></thead><tbody>${rows}</tbody></table>${measures(tr, s0, s1)}</div>`;
    }
    // the measurements (SPICE's .meas): each a kind, a trace and its parameter, worked out over the
    // time shown (or from cursor A to B)
    // four significant figures in engineering notation (617.2 Hz, 2.197 ms)
    const sig4 = (v, unit) => { const a = Math.abs(v); if (!a) return fmtEng(0, unit); const m = a / Math.pow(1000, Math.floor(Math.log10(a) / 3)); return fmtEng(v, unit, Math.max(0, 3 - Math.floor(Math.log10(m * 1.0000001)))); };
    const DC_KINDS = ["max", "min", "pp", "avg", "at", "slope", "when", "integ"];
    function measures(tr, s0, s1) {
      const M = WM.MEASURES, kinds = Object.keys(M).filter(k => !isDc() || DC_KINDS.includes(k)), r = TR.result, xu = isDc() ? r.xUnit || "" : "s";
      const opt = (sel, list) => list.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(l)}</option>`).join("");
      const rows = TR.meas.map((m, k) => {
        const def = M[m.kind], v = evalTrace(m.expr);
        let val = NaN;
        if (v.y && def) val = WM.measure(m.kind, r.t, v.y, s0, s1, { at: m.at, level: m.level });
        const unit = def ? def.unit(v.unit || "", xu) : "";
        const par = def && def.param ? `<input type="text" class="tol-num tr-meas-p" data-k="${k}" value="${esc(m[def.param] === undefined || !isFinite(m[def.param]) ? "" : String(+(+m[def.param]).toPrecision(4)))}" title="${def.param === "at" ? (isDc() ? "At this value of the sweep" : "At this time") : "The level the trace crosses"}" placeholder="${def.param === "at" ? (isDc() ? "value" : "time") : "level"}">` : "";
        return `<tr><td><select class="tol-sel tr-meas-k" data-k="${k}">${opt(m.kind, kinds.map(x => [x, M[x].label]))}</select></td><td><select class="tol-sel tr-meas-tr" data-k="${k}">${opt(m.expr, tr.map(q => [q.expr, q.expr]))}</select></td><td>${par}</td><td class="n mono">${v.error ? `<span class="tr-err">${esc(v.error)}</span>` : isFinite(val) ? esc(sig4(val, unit)) : `<span class="muted" title="The trace does not have it over this span (no edge, no crossing, no full period)">—</span>`}</td><td><button class="tr-x tr-meas-x" data-k="${k}" title="Remove this measurement" aria-label="Remove">×</button></td></tr>`;
      }).join("");
      return `<div class="tr-meas"><select id="tr-meas-add" class="tol-sel" title="Add a measurement of a trace over the span shown (or from cursor A to B): its extremes, average, RMS, value or slope at a point, where it first crosses a level${isDc() ? "" : ", rise and fall time, overshoot, settling time, period, frequency, duty cycle"}"><option value="">+ Measure…</option>${opt("", kinds.map(x => [x, M[x].label]))}</select>${rows ? `<table class="nz-table tr-table tr-meas-t"><tbody>${rows}</tbody></table>` : ""}</div>`;
    }
    function exportCsv() {
      const r = TR.result; if (!r) return "";
      const tr = shown().filter(q => q.y);
      const head = q => { const v = evalTrace(q.expr); return v.net ? `V(${q.name})` : q.name + (q.unit ? ` (${q.unit})` : ""); };
      const lines = [(isDc() ? `"${r.sweepName}${r.xUnit ? ` (${r.xUnit})` : ""}"` : "time") + "," + tr.map(q => `"${head(q).replace(/"/g, "'")}"`).join(",")];
      for (let i = 0; i < r.t.length; i++) lines.push(+r.t[i].toPrecision(9) + "," + tr.map(q => +q.y[i].toPrecision(7)).join(","));
      const data = lines.join("\n") + "\n";
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8" })); a.download = "transient.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("ok", `Saved transient.csv (${r.t.length} points, ${tr.length} traces)`);
      return data;
    }
    // a trace typed or picked: into the active pane
    function addTrace(expr) {
      expr = String(expr || "").trim(); if (!expr) return false;
      TR.traces = (TR.traces || []).concat({ expr, pane: TR.active });
      render();
      return true;
    }
    // a measurement's parameter to begin with: the middle of the span, or half way up the trace
    function defaultsOf(m) {
      const r = TR.result; if (!r) return m;
      const [v0, v1] = span();
      if (m.at === undefined) m.at = (v0 + v1) / 2;
      if (m.level === undefined) { const v = evalTrace(m.expr); if (v.y) { const st = traceStats(r.t, v.y, indexAt(r.t, v0), Math.min(r.t.length - 1, indexAt(r.t, v1))); m.level = st ? (st.min + st.max) / 2 : 0; } else m.level = 0; }
      return m;
    }
    function addMeasure(kind, expr) {
      if (!kind || !WM.MEASURES[kind] || !TR.result) return null;
      const tr = shown(), q = tr.find(x => x.expr === expr) || tr.find(x => x.y && !TR.panes[x.pane].fft) || tr[0];
      if (!q) return null;
      const m = defaultsOf({ kind, expr: q.expr });
      TR.meas.push(m); render();
      return m;
    }
    function keepRef() {
      const r = TR.result; if (!r) return;
      const data = {};
      shown().forEach(q => { if (q.y) data[q.expr] = q.y; });
      const d = new Date();
      TR.ref = { t: r.t, data, label: `run at ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
      render();
    }
    // the chart's pointer: the cursor, a drag across it zooms to that span, a click sets cursor A (Shift: B)
    let drag = null;
    const W2 = W - L - R;
    const posAt = (svg, clientX) => {
      const b = svg.getBoundingClientRect(), x = Math.max(L, Math.min(W - R, (clientX - b.left) / b.width * W)), p = +svg.dataset.pane;
      if (svg.dataset.kind === "fft") { const ax = fftAxis[p] || { lf0: 0, lf1: 1 }; return { t: Math.pow(10, ax.lf0 + (x - L) / W2 * (ax.lf1 - ax.lf0)), x, p, fft: true }; }
      const [v0, v1] = span();
      return { t: v0 + (x - L) / W2 * (v1 - v0), x, p, fft: false };
    };
    function init() {
      const bindIn = (id, key, check) => {
        const el = document.getElementById(id); if (!el) return;
        el.value = opts[key];
        el.addEventListener("change", () => { const v = el.value.trim(); if (check && v && !check(v)) { el.classList.add("bad"); return; } el.classList.remove("bad"); opts[key] = v; save(); render(); });
      };
      bindIn("tr-stop", "stop", v => parseEng(v) > 0);
      bindIn("tr-step", "step", v => parseEng(v) > 0);
      bindIn("tr-from", "from", v => parseEng(v) >= 0);
      bindIn("tr-ic", "ic", v => !parseIc(v, parseEng).error);
      const mo = document.getElementById("tr-mode");
      if (mo) { mo.value = opts.mode; mo.addEventListener("change", () => { opts.mode = mo.value; save(); TR.meas = []; TR.result = null; TR.error = null; TR.view = null; TR.cur = { a: null, b: null }; TR.ref = null; render(); }); }
      bindIn("tr-dc-from", "dcFrom", v => isFinite(parseEng(v)));
      bindIn("tr-dc-to", "dcTo", v => isFinite(parseEng(v)));
      bindIn("tr-dc-steps", "dcSteps", v => +v >= 2 && +v <= 1001);
      const lg = document.getElementById("tr-dc-log");
      if (lg) { lg.checked = !!opts.dcLog; lg.addEventListener("change", () => { opts.dcLog = lg.checked; save(); }); }
      const ps = document.getElementById("tr-dc-part"), fs = document.getElementById("tr-dc-field");
      if (ps) ps.addEventListener("change", () => { opts.dcPart = ps.value; opts.dcField = ""; opts.dcFrom = ""; opts.dcTo = ""; ["tr-dc-from", "tr-dc-to"].forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; }); save(); render(); });
      if (fs) fs.addEventListener("change", () => { opts.dcField = fs.value; opts.dcFrom = ""; opts.dcTo = ""; ["tr-dc-from", "tr-dc-to"].forEach(id => { const el = document.getElementById(id); if (el) el.value = ""; }); save(); render(); });
      const st = document.getElementById("tr-start");
      if (st) { st.value = opts.start; st.addEventListener("change", () => { opts.start = st.value; save(); render(); }); }
      const add = document.getElementById("tr-add");
      if (add) add.addEventListener("change", () => { if (!add.value) return; addTrace(add.value); add.value = ""; });
      const ex = document.getElementById("tr-expr");
      if (ex) ex.addEventListener("keydown", e => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        const v = ex.value.trim(); if (!v) return;
        // a typo is caught before it becomes a trace (names are checked against the run)
        try { if (findNet(TR.nets || netNames(), v) === undefined && !/^D\(.+\)$/i.test(v)) WM.parse(v); ex.classList.remove("bad"); } catch (err) { ex.classList.add("bad"); ex.title = err.message; setStatus("warn", "Expression: " + err.message); return; }
        addTrace(v); ex.value = "";
      });
      const btn = document.getElementById("btn-tr-run");
      if (btn) btn.addEventListener("click", () => (TR.job ? stop() : run()));
      const host = document.getElementById("tr-pane");
      if (!host) return;
      host.addEventListener("change", e => {
        const k = e.target.dataset && +e.target.dataset.k, m = TR.meas[k];
        if (e.target.id === "tr-meas-add") { addMeasure(e.target.value); return; }
        if (!m) return;
        if (e.target.classList.contains("tr-meas-k")) { m.kind = e.target.value; defaultsOf(m); render(); }
        else if (e.target.classList.contains("tr-meas-tr")) { m.expr = e.target.value; render(); }
        else if (e.target.classList.contains("tr-meas-p")) { const d = WM.MEASURES[m.kind], v = parseEng(e.target.value); if (d && d.param && isFinite(v)) { m[d.param] = v; render(); } else e.target.classList.add("bad"); }
      });
      host.addEventListener("click", e => {
        const mx = e.target.closest(".tr-meas-x"); if (mx) { TR.meas.splice(+mx.dataset.k, 1); render(); return; }
        const mv = e.target.closest(".tr-mv"); if (mv) { const q = TR.traces[+mv.dataset.k]; q.pane = (q.pane + 1) % TR.panes.length; render(); return; }
        const x = e.target.closest(".tr-x"); if (x) { TR.traces.splice(+x.dataset.k, 1); render(); return; }
        const pn = e.target.closest(".tr-pn"); if (pn) { TR.active = +pn.dataset.p; render(); return; }
        const ff = e.target.closest(".tr-fft"); if (ff) { const p = TR.panes[+ff.dataset.p]; p.fft = !p.fft; p.logic = false; TR.hover = null; render(); return; }
        const lg = e.target.closest(".tr-logic-b"); if (lg) { const p = TR.panes[+lg.dataset.p]; p.logic = !p.logic; p.fft = false; TR.hover = null; render(); return; }
        const px = e.target.closest(".tr-px"); if (px) { const p = +px.dataset.p; TR.panes.splice(p, 1); TR.traces = TR.traces.filter(q => q.pane !== p).map(q => (q.pane > p ? Object.assign(q, { pane: q.pane - 1 }) : q)); TR.active = Math.min(TR.active, TR.panes.length - 1); render(); return; }
        if (e.target.closest("#btn-tr-pane")) { TR.panes.push({ fft: false }); TR.active = TR.panes.length - 1; render(); return; }
        if (e.target.closest("#btn-tr-keep")) { keepRef(); return; }
        if (e.target.closest("#btn-tr-unref")) { TR.ref = null; render(); return; }
        if (e.target.closest("#btn-tr-curx")) { TR.cur = { a: null, b: null }; render(); return; }
        if (e.target.closest("#btn-tr-csv")) exportCsv();
        if (e.target.closest("#btn-tr-all")) { TR.view = null; render(); }
      });
      host.addEventListener("mousedown", e => {
        const svg = e.target.closest(".tr-chart"); if (!svg || !TR.result || e.button !== 0) return;
        e.preventDefault();
        const p = +svg.dataset.pane; if (TR.active !== p) { TR.active = p; host.querySelectorAll(".tr-panebox").forEach(b => b.classList.toggle("on", +b.dataset.pane === p)); }
        if (svg.dataset.kind === "fft") return;
        drag = Object.assign(posAt(svg, e.clientX), { svg, shift: e.shiftKey });
      });
      host.addEventListener("mousemove", e => {
        const svg = (drag && drag.svg.isConnected && drag.svg) || e.target.closest(".tr-chart");
        if (!svg || !TR.result) return;
        const p = posAt(svg, e.clientX);
        TR.hover = p.t; TR.hoverPane = p.p;
        const z = svg.querySelector(".tr-zoom");
        if (drag && z) { const a = Math.min(drag.x, p.x), b = Math.max(drag.x, p.x); z.setAttribute("x", a); z.setAttribute("width", b - a); z.setAttribute("visibility", b - a > 3 ? "visible" : "hidden"); }
        // the cursor line on every time pane at once (they share the time axis), or on this spectrum
        host.querySelectorAll(".tr-chart").forEach(c => {
          let cur = c.querySelector(".tr-cursor");
          const on = p.fft ? c === svg : c.dataset.kind === "time";
          if (!on) { if (cur) cur.remove(); return; }
          if (!cur) { cur = document.createElementNS("http://www.w3.org/2000/svg", "line"); cur.setAttribute("class", "tr-cursor"); cur.setAttribute("y1", Tp); cur.setAttribute("y2", c.viewBox.baseVal.height - B); c.appendChild(cur); }
          cur.setAttribute("x1", p.x); cur.setAttribute("x2", p.x);
        });
        const rd = document.getElementById("tr-read"); if (rd) rd.innerHTML = readout(shown());
      });
      window.addEventListener("mouseup", e => {
        if (!drag) return;
        const a = drag; drag = null;
        if (!a.svg.isConnected || !TR.result) return;
        const b = posAt(a.svg, e.clientX);
        if (Math.abs(b.x - a.x) > 3) { TR.view = [Math.min(a.t, b.t), Math.max(a.t, b.t)]; render(); return; }
        const z = a.svg.querySelector(".tr-zoom"); if (z) z.setAttribute("visibility", "hidden");
        TR.cur[a.shift ? "b" : "a"] = a.t; render();
      });
      host.addEventListener("dblclick", e => { if (e.target.closest(".tr-chart") && TR.view) { TR.view = null; render(); } });
      host.addEventListener("mouseleave", () => { if (drag) return; TR.hover = null; const rd = document.getElementById("tr-read"); if (rd && TR.result) rd.innerHTML = readout(shown()); host.querySelectorAll(".tr-chart .tr-cursor").forEach(c => c.remove()); });
      render();
    }
    return {
      runFor: v => { opts.stop = String(v); save(); const el = document.getElementById("tr-stop"); if (el) el.value = opts.stop; run(); },
      // Run live (cad-mcu.js): the last seconds of a run that goes on, shown as a run
      live(result, list, T) {
        stop(); result.kind = "tran"; result.live = true;
        TR.result = result; TR.nets = list; TR.T = T; TR.error = null; TR.stale = false; TR.view = null; TR.cur = { a: null, b: null };
        if (!TR.traces) TR.traces = defaultTraces(list).map(x => asTrace(x));
        render();
      },
      liveEnd() { if (TR.result && TR.result.live) { TR.result.live = false; render(); } },
      changed, init, render, run, stop, exportCsv, netNames, currentNames, shown, opts, addTrace, keepRef, evalTrace, addMeasure, dcTargets,
      setMode: m => { opts.mode = m === "dc" ? "dc" : "tran"; TR.meas = []; const el = document.getElementById("tr-mode"); if (el) el.value = opts.mode; TR.result = null; TR.view = null; TR.cur = { a: null, b: null }; render(); },
      setDc: o => { Object.assign(opts, o); ["dcFrom", "dcTo", "dcSteps"].forEach(k => { const el = document.getElementById("tr-dc-" + k.slice(2).toLowerCase()); if (el) el.value = opts[k]; }); render(); },
      setTraces: list => { TR.traces = list.map(x => asTrace(x)); TR.traces.forEach(q => { while (q.pane >= TR.panes.length) TR.panes.push({ fft: false }); }); render(); },
      setPanes: n => { while (TR.panes.length < n) TR.panes.push({ fft: false }); render(); },
      setCursor: (k, v) => { TR.cur[k] = v; render(); }
    };
  }
  CadTransient.parseIc = parseIc; CadTransient.traceStats = traceStats; CadTransient.valueAt = valueAt;
  root.CadTransient = CadTransient;
})(typeof window !== "undefined" ? window : globalThis);
