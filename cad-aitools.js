/* The instruments as tools of the AI assistant (cad-ai.js): the assistant runs the app's own
   instruments and analyses while it answers, reads their results back as text and reasons on them.
   It asks for a run with a line "[[TOOL]] name {json}" in its answer; the CAD runs it as the user
   would (the tabs under the schematic are set and run, so the run can be looked at afterwards) and
   sends the readings back. The tools:
   - scope: the steady-state waveforms of nets (DC, AC rms, peak to peak, frequency, THD, one cycle)
   - spectrum: a net's harmonics (dBc, THD) and its strongest spectral lines (hum)
   - transient: the free transient (Transient tab): any net, current or expression over a set time
   - power_on: the oscilloscope's power-on run: B+ settling, capacitor peaks, cold cathodes, events
   - bode: the frequency response from a generator to nets (gain, phase, −3 dB points)
   - loop_gain: the gain around a feedback loop, phase and gain margins
   - noise, power_sweep, sweep, dc_sweep, tolerance, listen, rf: the tabs of the same names
   - curve_tracer: a tube's or transistor's curves around its operating point, gm, rp, µ
   The tools only measure: none of them changes the circuit. */
(function (root) {
  "use strict";
  // cad: what this part of the CAD needs from cad-app.js; returns { list, prompt, run, label }
  function CadAiTools(cad) {
    const { S, desig, fmtEng, harmonics, stats, signalFreq, topo, pool, runSim, whenSimulated, tubeData, semiData, toggleBom,
      transient, tolerance, power, noise, sweep, listen, rf, runTransient, stopTransient, runLoop, loopPlaces, netNames } = cad;
    const WM = () => root.WaveMath;
    const $ = id => document.getElementById(id);
    const f3 = (v, u) => fmtEng(v, u, 3);
    const num = (v, d) => { const x = typeof v === "string" ? root.CadLib.parseEng(v) : +v; return Number.isFinite(x) ? x : d; };
    const db = x => 20 * Math.log10(Math.max(Math.abs(x), 1e-15));

    // -------------------------------------------------------------------------
    // The tools as the assistant is told them
    // -------------------------------------------------------------------------
    const TOOLS = [
      { name: "scope", label: "Oscilloscope", args: '{"nets": ["OUT", "N3"]}',
        what: "the steady-state waveforms of up to 6 nets, as the live simulation has them with the signal generator playing: DC level, AC rms, peak to peak, min and max, frequency, THD and one cycle sampled at 24 points (see clipping, asymmetry, crossover). Nets by the names in the circuit description (GND, a connector or rail name, N1…), a part's pin (R3.2, V1.A) or a scope channel (X1 CH1). With no nets: the scope channels or the named nets." },
      { name: "spectrum", label: "Spectrum analyzer", args: '{"net": "OUT", "harmonics": 10}',
        what: "the spectrum of one net in the steady state: the fundamental at the generator's frequency and each harmonic in Vrms and dBc, THD, and the strongest other spectral lines (mains hum and its harmonics, ripple)." },
      { name: "transient", label: "Transient", args: '{"stop": "20m", "start": "op", "traces": ["OUT", "I(R3)", "V(OUT)-V(IN)"], "from": "10m", "fft": false}',
        what: "the free transient of the Transient tab: the circuit run from its operating point (start op) or from zero (start zero: switch-on; start kick: the operating point nudged a few mV, so an oscillator starts) for stop seconds; max_step optional; ic: initial conditions like \"OUT=0, C1.1=5\". Traces are nets, currents I(R3) / I(Q1.C) or expressions (V(A)-V(B), V(R1.1)*I(R1)). Each trace: min, max, average, rms, peak to peak, frequency, duty, rise and fall time, overshoot, settling time over from…to (default the whole run) and 40 samples; fft true adds its strongest spectral lines. Use it for start-up, pulses, square-wave response, oscillators, switching supplies and digital circuits." },
      { name: "oscillator", label: "Oscillator test", args: '{"net": "OUT", "hz": 1000000}',
        what: "whether a circuit that makes its own signal (an oscillator, a timer, a multivibrator, a radio transmitter) really runs: it is started from its operating point with a nudge, or from switch-on, and followed until the oscillation holds or has died. net: where the signal comes out; hz: the frequency expected. Gives: starts or not, the frequency, the level, DC, the 2nd to 5th harmonic in dB below the fundamental, and with a signal generator as the audio the modulation depth, the audio's distortion and the frequency deviation. Use it for every such circuit: the steady-state simulation, the scope and the Checks show an oscillator at rest and never tell that it does not start." },
      { name: "power_on", label: "Oscilloscope power-on", args: '{"duration": "auto", "scenario": "cold"}',
        what: "the oscilloscope's power-on run from a cold start: B+ rise and settling, each capacitor's peak voltage against its rating, tubes drawing current with cold cathodes, rectifier surges, the soft-start relay, and each scope channel's start-up. scenario: cold (cathodes warming), hot (a standby switch closed onto empty capacitors), standby (standby seconds after the heaters) or soft (soft start through softR ohms until relay seconds). duration in seconds or auto." },
      { name: "bode", label: "Bode plotter", args: '{"nets": ["OUT"], "generator": "G1", "from": 1, "to": 1000000}',
        what: "the small-signal frequency response from a signal generator (1 V) to nets (default the scope channels or the speaker): gain at 1 kHz in dB and V/V, the most gain and where, the −3 dB points, the phase, and a table from 10 Hz to 100 kHz." },
      { name: "loop_gain", label: "Loop gain", args: '{"at": "R12", "reverse": false}',
        what: "the gain around a feedback loop broken at one end of a resistor or capacitor (at: its designator; default the likeliest feedback part): loop gain at 1 kHz, unity-gain frequencies, phase and gain margins at the high and the low end, and whether it is stable." },
      { name: "noise", label: "Noise and hum", args: '{"output": "SPK1"}',
        what: "the Noise tab: output noise and the input noise it amounts to (flat and A-weighted, 20 Hz – 20 kHz), S/N in dB(A), the parts the noise comes from, supply ripple and heater hum at the output (a speaker or a scope channel)." },
      { name: "power_sweep", label: "Power sweep", args: '{"output": "SPK1", "from_db": -24, "to_db": 12, "steps": 19}',
        what: "the Power tab: the circuit at a row of input levels (dB from the generator's level), each with the output power (or AC), THD and the 2nd and 3rd harmonics; the output at 1 %, 5 % and 10 % THD." },
      { name: "sweep", label: "Parameter sweep", args: '{"part": "R7", "field": "r", "from": "1k", "to": "10k", "steps": 9, "log": true}',
        what: "the Sweep tab: one value of one part stepped (field: the value's key, as in the circuit description with keys; default the part's main value; from/to default half to twice it), and every measured quantity at each step (tube Ia/Va/Pa, transistor currents and dissipation, speaker power and THD, scope AC and THD)." },
      { name: "dc_sweep", label: "DC sweep", args: '{"part": "V1", "field": "v", "from": 0, "to": 12, "steps": 25, "traces": ["OUT", "I(Q1.C)"]}',
        what: "the Transient tab's DC sweep: the operating point at each value of a part's value (a supply voltage, a resistor…) or of the temperature (part \"temperature\", from/to in °C), with each trace (nets, currents, expressions) at every point: transfer curves, bias against supply or temperature." },
      { name: "tolerance", label: "Tolerance", args: '{"runs": 20, "r": 5, "c": 20, "tube": 20, "seed": 1}',
        what: "the Tolerance tab (Monte Carlo): the circuit simulated runs times with resistors within r %, capacitors within c % and tubes drawing tube % more or less current; each measured quantity's nominal, min, mean, max, spread and how many runs went over the part's rating." },
      { name: "listen", label: "Listen", args: '{"source": "riff", "seconds": 4, "level_db": 0}',
        what: "the Listen tab: a guitar riff (riff) or the generator's tone (tone) played through the circuit at level_db from the generator's level; the output's peak and rms and how hard it is driven. It renders the clip; the user can play it from the Listen tab." },
      { name: "rf", label: "RF analysis", args: '{"from": "1M", "to": "1G", "points": 201}',
        what: "the RF tab, for circuits with RF ports: S-parameters, return loss, VSWR, port impedances, stability (K, µ), maximum gain and noise figure." },
      { name: "curve_tracer", label: "Curve tracer", args: '{"part": "V1"}',
        what: "a tube's or transistor's characteristic curves around its operating point in this circuit: the operating point, gm, rp (ro) and µ (hFE) there, the signal's swing along the load line, and a table of the output curves." }
    ];
    const byName = new Map(TOOLS.map(t => [t.name, t]));
    const LIST = () => "\n\nThe instruments (name, example arguments, what it gives):\n" + TOOLS.map(t => `- ${t.name} ${t.args}: ${t.what}`).join("\n");
    // for Design and Edit, whose answers are JSON: the instruments test the circuit the AI made
    function testPrompt() {
      return "# Instruments: test your own circuit\n"
        + "You have every instrument and analysis of the app, and use them on the circuit that is on the sheet. "
        + "To run instruments, answer with only lines of the form\n[[TOOL]] name {json arguments}\n(one line per run, at most 4 in one answer, no JSON of the design and no prose with them). "
        + "The app runs them and its next message gives you the readings; then run more, or answer. The runs do not change the circuit. "
        + "Net names are those in the circuit description the CAD sent last. "
        + "Choose the runs that show whether the circuit does its job, the few that decide it: does an oscillator or a transmitter start, at the right frequency and level, with the modulation and harmonics it should have (oscillator); an amplifier's gain, bandwidth and distortion (bode, power_sweep, spectrum); the margin of a feedback loop (loop_gain); a supply's start-up and ripple (power_on, transient); a filter's corners (bode); a circuit's spread with its parts (tolerance) when it hangs on their values; an RF stage's match and stability (rf). "
        + "The results decide: when a reading misses what was asked or what you expected, find the cause and change the circuit, and test it again; never explain a miss away, and never give a calculated figure where you have a measured one. "
        + "Runs cost the user time (most take seconds; power_on, tolerance, power_sweep and long transients up to minutes), and each is stopped at a time limit: a run that was stopped is not repeated as it was."
        + LIST();
    }
    function prompt() {
      return "# Instruments you can run\n"
        + "You can run the app's instruments and analyses yourself and read their results before you answer. Do it whenever a measurement would make the answer right or "
        + "more useful (the output's waveform or distortion, the frequency response, stability, noise, start-up, how a value changes things), instead of guessing or telling the user to measure. "
        + "To run instruments, answer with only lines of the form\n[[TOOL]] name {json arguments}\n(one line per run, at most 4, nothing else in that answer). "
        + "The app runs them as the user would, and its next message gives you the readings; then answer, or run more if you need to. The circuit is not changed by any of them. "
        + "When you have the readings, answer in prose with the measured numbers (say which instrument they come from). "
        + "Runs cost the user time: scope, spectrum, bode, loop_gain and curve_tracer take seconds; power_on, tolerance, power_sweep, sweep, listen and long transients can take a minute or more. "
        + "Each run is stopped at a time limit (the user's setting, usually 2 minutes) and gives what it has by then. So run only what the question needs: "
        + "a question about choosing, swapping or rating a part, a value, or how to do something in the app is answered from the circuit description (it has every net's DC and AC voltage and the operating points) "
        + "and the parts' ratings, without instruments, unless one figure only a run can give decides it (then run that one, with the shortest duration that shows it)."
        + LIST();
    }
    // the tool lines in an answer: [{ name, args }] (an unknown name or unreadable JSON is kept, with its error)
    const LINE = /^\s*\[\[TOOL\]\]\s*([a-z_]+)\s*(\{.*\})?\s*$/gim;
    function parse(text) {
      const out = []; let m;
      LINE.lastIndex = 0;
      while ((m = LINE.exec(String(text || "")))) {
        let args = {}, error = null;
        if (m[2]) { try { args = JSON.parse(m[2]); } catch (e) { try { args = root.AiClient.extractJson(m[2]); } catch (e2) { error = "the arguments are not JSON"; } } }
        const name = m[1].toLowerCase();
        out.push({ name, args: args && typeof args === "object" ? args : {}, error: error || (byName.has(name) ? null : `there is no instrument "${name}"`) });
      }
      return out;
    }
    const strip = text => String(text || "").replace(/^\s*\[\[TOOL\]\].*$/gim, "").trim();

    // -------------------------------------------------------------------------
    // Helpers: the simulation, nets, waiting for a run, a tab's text
    // -------------------------------------------------------------------------
    const stopped = () => Object.assign(new Error("stopped"), { quiet: true, name: "AbortError" });
    // why a run was stopped, from its signal's reason: "time" (the assistant's time limit) or the user's Stop
    const stopWhy = signal => signal && signal.reason === "time" ? "stopped at the time limit for a run" : "stopped by the user";
    function until(test, ms, signal, onStop) {
      return new Promise((res, rej) => {
        const t0 = Date.now();
        const tick = () => {
          if (signal && signal.aborted) { if (onStop) onStop(); rej(stopped()); return; }
          if (test()) { res(); return; }
          if (Date.now() - t0 > ms) { if (onStop) onStop(); rej(new Error(`no result after ${Math.round(ms / 1000)} s`)); return; }
          setTimeout(tick, 120);
        };
        setTimeout(tick, 30);
      });
    }
    // a simulation result of the circuit as it is now
    async function simulated(signal) {
      const fresh = () => S.sim.result && !S.sim.busy && !S.sim.pending && S.sim.topo && S.sim.topo === S.topo;
      if (!fresh()) {
        if (!S.sim.busy && !S.sim.pending) runSim("full");
        let over = false;   // (the wait ends with the simulation, so it leaves no timer behind to fail later)
        await Promise.race([whenSimulated().finally(() => { over = true; }), until(() => over, 300000, signal)]);
      }
      if (!S.sim.result) throw new Error(S.sim.error || "the circuit did not simulate (is there a ground?)");
      return S.sim.result;
    }
    // every name a net goes by, upper case → net
    function netMap() {
      const m = new Map([["GND", 0], ["0", 0]]);
      netNames().forEach((name, n) => m.set(String(name).toUpperCase(), n));
      transient.netNames().forEach(x => [x.name].concat(x.alias || []).forEach(a => { const k = String(a).toUpperCase(); if (!m.has(k)) m.set(k, x.net); }));
      return m;
    }
    const netKey = name => String(name || "").trim().replace(/^V\((.+)\)$/i, "$1").toUpperCase();
    function netOf(name, map) { return (map || netMap()).get(netKey(name)); }
    const namesHint = map => [...map.keys()].filter(k => k !== "0" && !/\.\w+$/.test(k)).slice(0, 30).join(", ");
    // the nets to look at when none are named: the scope channels, else the nets with the most signal
    function defaultNets() {
      const T = topo(), names = netNames(), sc = [];
      S.comps.filter(c => c.type === "scope").forEach(c => ["CH1", "CH2"].forEach(p => { const n = T.pinConnected.get(c.id + ":" + p) && T.pinNet.get(c.id + ":" + p); if (n > 0 && names.get(n) && !sc.includes(names.get(n))) sc.push(names.get(n)); }));
      if (sc.length) return sc.slice(0, 6);
      const r = S.sim.result, ac = [];
      if (r && r.tran) names.forEach((name, n) => { const w = n > 0 && r.tran.nodes[n]; if (w) { const st = stats(w); if (st.rmsAC > 1e-3) ac.push([name, st.rmsAC]); } });
      return ac.sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
    }
    // a trace as the Transient tab reads it: the circuit description's net names (N3, a rail) put as
    // the tab knows the same net (a connector, a scope channel or a part's pin)
    function traceOf(expr) {
      const list = transient.netNames(), known = new Set(list.flatMap(x => [x.key].concat((x.alias || []).map(a => a.toUpperCase()))));
      const names = netNames(), byName = new Map(); names.forEach((n2, n) => byName.set(String(n2).toUpperCase(), n));
      const swap = name => {
        const k = name.trim().toUpperCase(); if (known.has(k) && !/[+\-*/]/.test(name)) return name;
        const n = byName.get(k), hit = n !== undefined && list.find(x => x.net === n);
        const nm = hit ? hit.name : name;
        return /[+\-*/]/.test(nm) ? `V(${nm})` : nm;            // ("M-" alone would read as a subtraction)
      };
      const e = String(expr).trim();
      if (!/[()+\-*/]/.test(e) || /^[A-Z]\w*\d*[+-]$/i.test(e)) return swap(e);
      return e.replace(/\bV\(([^()]+)\)/gi, (m, x) => `V(${swap(x).replace(/^V\((.+)\)$/, "$1")})`);
    }
    const asList = (v, d) => { const l = (Array.isArray(v) ? v : v ? String(v).split(",") : []).map(x => String(x).trim()).filter(Boolean); return l.length ? l : d; };
    const comp = name => { const k = String(name || "").trim().toUpperCase(); if (!k) return null; return S.comps.find(c => (desig(c) || "").toUpperCase() === k || String(c.label || "").toUpperCase() === k); };
    // a tab's text as the user sees it (charts left out): the pane is drawn, read and hidden again
    function paneText(id, mod) {
      const el = $(id); if (!el) return "";
      const was = el.hidden; el.hidden = false;
      const hide = [];
      try {
        mod.render();
        el.querySelectorAll("svg, canvas").forEach(s => { hide.push([s, s.style.display]); s.style.display = "none"; });
        return String(el.innerText || "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 6000);
      } finally { hide.forEach(([s, d]) => { s.style.display = d; }); el.hidden = was; }
    }
    const setInput = (id, v) => { const el = $(id); if (el && v !== undefined) el.value = v; };
    // n points of y evenly over t0…t1, as numbers with 3 digits
    function samples(t, y, t0, t1, n) {
      const out = [], V = root.CadTransient.valueAt;
      for (let k = 0; k < n; k++) { const x = t0 + (t1 - t0) * k / (n - 1); out.push(+V(t, y, x).toPrecision(3)); }
      return out;
    }
    // the strongest spectral lines of y(t) over t0…t1 (not DC): [{ f, a (peak) }]
    function lines(t, y, t0, t1, count) {
      const sp = WM().fft(t, y, t0, t1, 65536); if (!sp) return [];
      const out = [];
      for (let k = 2; k < sp.a.length - 1; k++) if (sp.a[k] > sp.a[k - 1] && sp.a[k] >= sp.a[k + 1]) out.push({ f: sp.f[k], a: sp.a[k] });
      out.sort((a, b) => b.a - a.a);
      const top = out.slice(0, count || 8), ref = top.length ? top[0].a : 1;
      return top.filter(x => x.a > ref * 1e-4).sort((a, b) => a.f - b.f);
    }
    const linesText = (ls, u) => ls.map(x => `${f3(x.f, "Hz")} ${f3(x.a / Math.SQRT2, u + "rms")}`).join(", ");
    // the measures of a trace over a span, as text
    function measuresText(t, y, t0, t1, unit) {
      const M = WM(), m = k => M.measure(k, t, y, t0, t1), u = unit || "";
      const parts = [`min ${f3(m("min"), u)}`, `max ${f3(m("max"), u)}`, `avg ${f3(m("avg"), u)}`, `rms ${f3(m("rms"), u)}`, `pp ${f3(m("pp"), u)}`];
      const fq = m("freq"), periodic = Number.isFinite(fq) && fq * (t1 - t0) >= 3;
      if (Number.isFinite(fq)) parts.push(`frequency ${f3(fq, "Hz")}`, `duty ${m("duty").toFixed(1)} %`);
      // a step's figures; a signal that repeats has no settling or overshoot of its own
      [["rise", "rise 10–90 %"], ["fall", "fall 90–10 %"]].concat(periodic ? [] : [["settle", "settles (2 %) at"]]).forEach(([k, l]) => { const v = m(k); if (Number.isFinite(v)) parts.push(`${l} ${f3(v, "s")}`); });
      const os = periodic ? NaN : m("overshoot"); if (Number.isFinite(os) && os > 0.05 && os < 500) parts.push(`overshoot ${os.toFixed(1)} %`);
      return parts.join(", ");
    }

    // -------------------------------------------------------------------------
    // The tools
    // -------------------------------------------------------------------------
    // steady-state waveforms of nets
    async function scope(a, signal) {
      const r = await simulated(signal);
      if (!r.tran) return { text: "The simulation has no steady-state waveforms for this circuit (no signal or mains source): use transient instead." };
      const map = netMap(), names = asList(a.nets || a.net, defaultNets()).slice(0, 6);
      const dt = r.tran.dt, f0 = signalFreq() || r.tran.fBase || 0, n = r.tran.samples || (r.tran.nodes.find(x => x) || []).length;
      const t = new Float64Array(n); for (let i = 0; i < n; i++) t[i] = i * dt;
      const out = [`Steady state over ${f3((n - 1) * dt, "s")}${f0 ? `, signal ${f3(f0, "Hz")}` : ""}.`];
      names.forEach(name => {
        const net = netOf(name, map);
        if (net === undefined) { out.push(`${name}: no such net (nets: ${namesHint(map)})`); return; }
        const w = net === 0 ? new Float32Array(n) : r.tran.nodes[net];
        if (!w) { out.push(`${name}: no waveform`); return; }
        const st = stats(w);
        let line = `${name}: DC ${f3(st.mean, "V")}, AC ${f3(st.rmsAC, "Vrms")} (${f3(st.pp, "Vpp")}, min ${f3(st.min, "V")}, max ${f3(st.max, "V")})`;
        const fq = WM().measure("freq", t, w, 0, t[n - 1]); if (st.rmsAC > 1e-4 && Number.isFinite(fq)) line += `, frequency ${f3(fq, "Hz")}`;
        if (f0 && st.rmsAC > 1e-4 && f0 * dt < 0.05) { const h = harmonics(w, f0, dt, 8); line += `, THD ${(100 * Math.sqrt(h.slice(1).reduce((s, v) => s + v * v, 0)) / Math.max(h[0], 1e-15)).toFixed(3)} %`; }
        if (st.rmsAC > 1e-4) {
          const per = f0 ? Math.min(n - 1, Math.round(1 / (f0 * dt))) : n - 1;
          line += `\n  one cycle (24 points, V): ${samples(t, w, t[n - 1 - per], t[n - 1], 24).join(", ")}`;
        }
        out.push(line);
      });
      return { text: out.join("\n"), show: { window: "oscilloscope.html" }, about: names.join(", ") };
    }
    // a net's harmonics and spectral lines
    async function spectrum(a, signal) {
      const r = await simulated(signal);
      if (!r.tran) return { text: "The simulation has no steady-state waveforms for this circuit: use transient with fft true instead." };
      const map = netMap(), name = asList(a.net || a.nets, defaultNets())[0], net = netOf(name, map);
      if (net === undefined) return { text: `${name}: no such net (nets: ${namesHint(map)})` };
      const w = r.tran.nodes[net], dt = r.tran.dt, n = w ? w.length : 0;
      if (!w) return { text: `${name}: no waveform` };
      const t = new Float64Array(n); for (let i = 0; i < n; i++) t[i] = i * dt;
      const f0 = signalFreq() || 0, out = [`Spectrum of ${name} (steady state over ${f3((n - 1) * dt, "s")}, resolution ${f3(1 / ((n - 1) * dt), "Hz")}).`];
      if (f0 && f0 * dt < 0.05) {
        const N = Math.max(2, Math.min(20, Math.round(num(a.harmonics, 10)), Math.floor(0.4 / (f0 * dt)))), h = harmonics(w, f0, dt, N);
        const thd = 100 * Math.sqrt(h.slice(1).reduce((s, v) => s + v * v, 0)) / Math.max(h[0], 1e-15);
        out.push(`Fundamental ${f3(f0, "Hz")}: ${f3(h[0] / Math.SQRT2, "Vrms")}. THD ${thd.toFixed(3)} %.`);
        out.push("Harmonics: " + h.slice(1).map((v, k) => `H${k + 2} ${f3(v / Math.SQRT2, "Vrms")} (${(db(v / h[0])).toFixed(1)} dBc)`).join(", "));
      } else out.push("No signal generator: the spectrum's strongest lines only.");
      // other lines (hum, ripple, a second tone): not a harmonic of the signal, within 80 dB of the strongest
      const df = 1 / t[n - 1], ls = lines(t, w, 0, t[n - 1], 16).filter(x => !(f0 && Math.abs(x.f / f0 - Math.round(x.f / f0)) * f0 < df));
      const top = ls.reduce((m, x) => Math.max(m, x.a), 0), keep = ls.filter(x => x.a > top * 1e-4).slice(0, 8);
      if (keep.length) out.push("Other lines: " + linesText(keep, "V"));
      return { text: out.join("\n"), show: { window: "spectrum_analyzer.html" }, about: name };
    }
    // the free transient
    async function tran(a, signal) {
      const o = transient.opts;
      transient.setMode("tran");
      o.stop = String(a.stop || o.stop || "10m"); o.start = /zero/i.test(a.start) ? "zero" : /kick|nudge/i.test(a.start) ? "kick" : "op";   // from the operating point unless asked: not what the tab was last left at
      if (a.max_step !== undefined) o.step = String(a.max_step || ""); if (a.ic !== undefined) o.ic = String(a.ic || ""); o.from = a.save_from ? String(a.save_from) : "";
      ["stop", "step", "ic"].forEach(k => setInput("tr-" + k, o[k])); setInput("tr-start", o.start);
      const traces = asList(a.traces || a.nets, null);
      const asked = new Map();
      if (traces) transient.setTraces(traces.slice(0, 8).map(x => { const e = traceOf(x); asked.set(e, x); return e; }));
      transient.run();
      const TR = S.tran;
      await until(() => !TR.job, 300000, signal, () => transient.stop());
      if (!TR.result) return { text: `The transient did not run: ${TR.error || "no result"}.`, show: { tab: "transient" } };
      const r = TR.result, t = r.t, tEnd = t[t.length - 1];
      const t0 = Math.max(t[0], a.from !== undefined ? num(a.from, t[0]) : t[0]), t1 = Math.min(tEnd, a.to !== undefined ? num(a.to, tEnd) : tEnd);
      const out = [`Transient from ${o.start === "zero" ? "zero" : o.start === "kick" ? "the operating point, nudged," : "the operating point"} to ${f3(tEnd, "s")} (${t.length} points); figures over ${f3(t0, "s")} – ${f3(t1, "s")}.`];
      (TR.traces || []).forEach(tr => {
        const v = transient.evalTrace(tr.expr);
        const name = asked.has(tr.expr) && asked.get(tr.expr) !== tr.expr ? `${asked.get(tr.expr)} (${tr.expr})` : tr.expr;
        if (!v.y) { out.push(`${name}: ${v.error || "nothing to plot"}`); return; }
        out.push(`${name}: ${measuresText(t, v.y, t0, t1, v.unit)}\n  40 samples (${v.unit || "value"}): ${samples(t, v.y, t0, t1, 40).join(", ")}`
          + (a.fft ? `\n  spectrum: ${linesText(lines(t, v.y, t0, t1, 8), v.unit || "")}` : ""));
      });
      return { text: out.join("\n"), show: { tab: "transient" }, about: (TR.traces || []).map(x => asked.get(x.expr) || x.expr).join(", ") + " · " + f3(tEnd, "s") };
    }
    // does it oscillate: runs of growing length until the oscillation holds or is gone (osc-test.js)
    async function oscillator(a, signal) {
      const O = root.OscTest, hz = num(a.hz, NaN), tr = a.net ? traceOf(a.net) : (defaultNets().map(traceOf).pop());
      if (!(hz > 0)) return { text: "Give the frequency expected, hz.", error: true };
      if (!tr) return { text: "Name the net the signal comes out on.", error: true };
      const gen = S.comps.find(c => c.type === "siggen" && +c.params.amp !== 0 && +c.params.freq > 0), fa = gen ? +gen.params.freq : 0;
      let f = hz, stretch = 1, best = null, retuned = false, cold = false, secs = Date.now();
      const limit = root.CadSettings && root.CadSettings.aiToolMs ? root.CadSettings.aiToolMs() : 120000;
      OSC.on = true;
      try {
        for (let k = 0; k < 6; k++) {
          const p = O.plan(f, fa, stretch), t0 = Date.now();
          if (cold) { p.start = "zero"; p.stop = Math.max(p.stop, Math.min(20000 / f, 0.05)); p.from = p.stop - 2 * p.win; }
          OSC.p = 0; OSC.stop = p.stop;
          const r = await transient.probe(p, signal, q => { OSC.p = q; });
          if (r.stopped) { if (best) { best.cut = true; break; } throw stopped(); }
          if (r.error) return { text: `The run failed: ${r.error}.`, error: true };
          const net = (r.list.find(x => x.key === tr.toUpperCase() || (x.alias || []).some(q => q.toUpperCase() === tr.toUpperCase())) || {}).net;
          if (net === undefined) return { text: `There is no net ${a.net}. Nets: ${namesHint(netMap())}.`, error: true };
          const m = O.analyse(r.result.t, r.result.nodes[net], p, fa), took = Date.now() - t0;
          best = { p, r, m, cut: false };
          // far from the frequency expected: run again by the one it has
          if (!retuned && m.state !== "none" && m.f > 0 && (m.f > 2 * f || m.f < f / 2) && m.cycles >= 3) { retuned = true; f = m.f; stretch = 1; continue; }
          // still building up (a crystal takes tens of thousands of cycles), or falling: longer, while there is time
          if ((m.state === "growing" || m.state === "dying") && Date.now() - secs + 5 * took < 0.8 * limit) { stretch *= 4; continue; }
          // nothing from a nudge: some start only from the jolt of switching on
          if ((m.state === "none" || m.state === "dying") && p.start === "kick" && !cold) { cold = true; stretch = 1; continue; }
          break;
        }
      } finally { OSC.on = false; }
      secs = (Date.now() - secs) / 1000;
      const { p, r, m } = best, name = a.net || tr, pct = v => `${v < 10 ? v.toFixed(1) : v.toFixed(0)} %`;
      transient.adopt(r, p, [tr], { stop: String(+p.stop.toPrecision(4)), step: String(+p.step.toPrecision(3)), from: String(+p.from.toPrecision(4)), start: p.start });
      const driven = fa > 0 && Math.abs(m.f / fa - 1) < 0.02, runs = !driven && (m.state === "steady" || m.state === "growing"), how = `${p.start === "zero" ? "from switch-on (every capacitor empty)" : "from the operating point with a nudge of a few mV"}, ${f3(p.stop, "s")} of circuit time`;
      const out = [];
      if (driven) out.push(`${name} only follows the signal generator (${f3(fa, "Hz")}, ${f3(m.pp, "V")}pp) ${how}: the circuit does not oscillate by itself there.`);
      else if (!runs) out.push(`${name} does NOT oscillate ${how}: ${m.state === "dying" ? `the oscillation dies away (${f3(m.before, "V")}pp, then ${f3(m.pp, "V")}pp)` : `it rests at ${f3((m.min + m.max) / 2, "V")}${m.pp > 1e-5 ? `, moving ${f3(m.pp, "V")}pp` : ""}`}. ${m.state === "dying" ? "The loop gain is a little under 1: more transconductance or feedback, or less loss and loading." : "Look at the feedback path, the phase around the loop, the bias (is the active part conducting, not saturated?) and the loading of the tank."}`);
      else {
        out.push(`${name} oscillates ${how}: ${f3(m.f, "Hz")}${m.f > 0 && Math.abs(m.f / hz - 1) > 0.02 ? ` (${f3(hz, "Hz")} expected)` : ""}, ${f3(m.amp, "V")} peak (${f3(m.amp / Math.SQRT2, "V")}rms if a sine), ${f3(m.min, "V")} to ${f3(m.max, "V")}${m.state === "growing" ? "; still building up at the end of the run, so the final level is higher" : ", steady"}.`);
        if (m.harm) out.push(`Harmonics below the fundamental: ${m.harm.map((v, i) => `${i + 2}${["nd", "rd", "th", "th"][i]} ${v < -55 ? "over 55" : (-v).toFixed(1)} dB`).join(", ")}.`);
        if (m.depth !== undefined) out.push(m.depth > 2 ? `Amplitude modulation by the generator's ${f3(fa, "Hz")}: depth ${pct(m.depth)}, distortion of the audio in the envelope ${pct(m.audioThd)}.` : `No amplitude modulation by the generator's ${f3(fa, "Hz")} (depth ${pct(m.depth)}).`);
        if (m.dev !== undefined) out.push(`Frequency deviation by the audio: ±${f3(m.dev, "Hz")} (${(100 * m.dev / m.f).toPrecision(2)} % of the frequency).`);
        if (fa > 0 && !p.mod && fa < hz / 20) out.push(`The modulation by ${f3(fa, "Hz")} was not measured: it would take ${Math.round(5 * hz / fa)} cycles of the oscillation.`);
      }
      if (best.cut) out.push(`A longer run was ${stopWhy(signal)}: this is the one before it.`);
      return { text: out.join("\n"), show: { tab: "transient" }, about: `${name} · ${runs ? f3(m.f, "Hz") : "does not oscillate"}`, osc: Object.assign({ runs, hz, secs }, m) };
    }
    const OSC = { on: false, p: 0, stop: 0 };
    // the oscilloscope's power-on run
    async function powerOn(a, signal) {
      await simulated(signal).catch(() => null);
      const sc = String(a.scenario || "cold").toLowerCase(), scen = { kind: /^(cold|hot|standby|soft)$/.test(sc) ? sc : "cold", standby: a.standby, softR: a.softR, relay: a.relay };
      const d = a.duration === undefined || a.duration === "auto" ? "auto" : num(a.duration, "auto");
      runTransient(d, scen.kind !== "hot", scen);
      const asked = S.trans && S.trans.tStop;
      // stopped (the user's Stop or the assistant's time limit): what the run recorded so far is its result,
      // as the oscilloscope's Stop keeps it, and the assistant gets those readings
      let cut = null;
      try { await until(() => S.trans && !S.trans.running, 600000, signal, () => stopTransient()); }
      catch (e) { if (!e.quiet || !(S.trans && S.trans.ok && S.trans.stopped)) throw e; cut = stopWhy(signal); }
      const T = S.trans;
      if (!T.ok) return { text: `The power-on run failed: ${T.error || "no result"}.`, show: { window: "oscilloscope.html" } };
      const out = [cut || T.stopped
        ? `Power-on (${scen.kind} start): ${cut || "stopped"} at ${f3(T.tStop, "s")} of the ${f3(+asked || T.tStop, "s")} asked for, so these readings cover only the first ${f3(T.tStop, "s")} (later peaks and settling are not in them).`
        : `Power-on (${scen.kind} start) over ${f3(T.tStop, "s")}.`];
      (T.events || []).forEach(e => out.push(`- ${f3(e.t, "s")} ${e.level !== "info" && e.level !== "ok" ? e.level.toUpperCase() + " " : ""}${e.who}: ${e.text}`));
      if ((T.caps || []).length) out.push("Capacitor peaks: " + T.caps.map(c => `${c.label} ${f3(c.peak, "V")} at ${f3(c.at, "s")}${c.rating ? ` (rating ${f3(c.rating, "V")})` : ""}`).join("; "));
      (T.tubes || []).forEach(x => out.push(`${x.label} (${x.tube}${x.tau ? `, cathode warm-up τ ${f3(x.tau, "s")}` : ""}): peak ${f3(x.peak, "A")} at ${f3(x.peakAt, "s")}, settled ${f3(x.endPeak, "A")}${x.worst ? `, ${f3(x.worst.i, "A")} with a cold cathode` : ""}`));
      (T.scopes || []).forEach(s => ["ch1", "ch2"].forEach(k => {
        const c = s[k]; if (!c || !c.min) return;
        // the trace's envelope in 20 slices of the run: its lowest and highest in each
        const mn = c.min, mx = c.max, n = mn.length, seg = [], p3 = v => +v.toPrecision(3);
        for (let j = 0; j < 20; j++) { let lo = Infinity, hi = -Infinity; for (let i = Math.floor(j * n / 20); i < Math.max(Math.floor((j + 1) * n / 20), Math.floor(j * n / 20) + 1) && i < n; i++) { lo = Math.min(lo, mn[i]); hi = Math.max(hi, mx[i]); } seg.push(`${p3(lo)}…${p3(hi)}`); }
        // (a loop, not Math.min(...mn): a long run's record has more points than a call takes arguments)
        let lo0 = Infinity, hi0 = -Infinity; for (let i = 0; i < n; i++) { if (mn[i] < lo0) lo0 = mn[i]; if (mx[i] > hi0) hi0 = mx[i]; }
        out.push(`${desig(S.comps.find(x => x.id === s.id) || {}) || s.label} ${k.toUpperCase()}: min ${f3(lo0, "V")}, max ${f3(hi0, "V")}; envelope in 20 slices of the run (V): ${seg.join(", ")}`);
      }));
      if (!(T.scopes || []).length) out.push("No oscilloscope on the sheet: place one to see a net's start-up (or use transient with start zero).");
      return { text: out.join("\n"), show: { window: "oscilloscope.html" }, about: `${scen.kind} start · ${f3(T.tStop, "s")}${cut ? ` of ${f3(+asked || T.tStop, "s")}` : ""}`, partial: !!cut, stopped: !!cut };
    }
    // one engine job on the pool (or on the page)
    function engine(msg, signal) {
      return new Promise(res => {
        if (!pool.ok) {
          setTimeout(() => {
            const E = root.TubeSimEngine, o = msg.options;
            if (msg.kind === "op") { const r = E.simulate(msg.netlist, o); res(r.ok ? { ok: true, op: r.dc.nodes, opIm: E.opMagnetising(r), tj: r.tj } : r); }
            else res(E.acSweep(msg.netlist, o));
          }, 0);
          return;
        }
        const j = pool.run(msg, { urgent: true, high: true, onResult: res });
        if (signal) signal.addEventListener("abort", () => { j.cancel(); res({ ok: false, error: "stopped" }); }, { once: true });
      });
    }
    // complex → dB and phase unwrapped along the sweep, the phase at 1 kHz within ±180°
    function polar(f, re, im) {
      const d = new Float64Array(f.length), ph = new Float64Array(f.length);
      let prev = null, off = 0;
      for (let k = 0; k < f.length; k++) {
        d[k] = db(Math.hypot(re[k], im[k]));
        const p = Math.atan2(im[k], re[k]) * 180 / Math.PI;
        if (prev !== null) { while (p + off - prev > 180) off -= 360; while (p + off - prev < -180) off += 360; }
        prev = p + off; ph[k] = prev;
      }
      const k1 = nearest(f, 1000), shift = Math.round((ph[k1] - ((ph[k1] % 360 + 540) % 360 - 180)) / 360) * 360;
      for (let k = 0; k < f.length; k++) ph[k] -= shift;
      return { db: d, ph };
    }
    function nearest(f, x) { let b = 0; for (let k = 1; k < f.length; k++) if (Math.abs(Math.log(f[k] / x)) < Math.abs(Math.log(f[b] / x))) b = k; return b; }
    const at = (f, y, x) => { const k = nearest(f, x); return y[k]; };
    const TABLE_F = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
    // the frequency response
    async function bode(a, signal) {
      await simulated(signal);
      const netlist = S.sim.netlist, T = topo(), gens = S.comps.filter(c => c.type === "siggen");
      if (!netlist) return { text: "The circuit has not been simulated." };
      if (!gens.length) return { text: "There is no signal generator: the response is measured from one. Ask the user to place one at the input." };
      const g = (a.generator && comp(a.generator)) || gens[0];
      const map = netMap(), probes = [], labels = [];
      const named = asList(a.nets || a.net, null);
      if (named) named.slice(0, 4).forEach(name => { const n = netOf(name, map), ok = n !== undefined && n > 0; probes.push(ok ? [n, 0] : null); labels.push(ok ? name : null); });
      else {
        S.comps.filter(c => c.type === "scope").forEach(c => ["CH1", "CH2"].forEach(pid => { if (T.pinConnected.get(c.id + ":" + pid)) { probes.push([T.pinNet.get(c.id + ":" + pid), T.pinNet.get(c.id + ":COM") || 0]); labels.push(`${desig(c)} ${pid}`); } }));
        if (!probes.length) S.comps.filter(c => c.type === "speaker" || c.type === "loadbox").forEach(c => { probes.push([T.pinNet.get(c.id + ":+") || 0, T.pinNet.get(c.id + ":-") || 0]); labels.push(`${desig(c)} (speaker)`); });
      }
      const missing = named ? named.filter((x, k) => !probes[k]) : [];
      const use = probes.map((p, k) => [p, labels[k]]).filter(x => x[0]);
      if (!use.length) return { text: `Nothing to measure: ${missing.length ? `no net ${missing.join(", ")} (nets: ${namesHint(map)})` : "name the nets (there is no scope or speaker)"}.` };
      const quiet = new Set(gens.map(x => x.id));
      const nl = { nodeCount: netlist.nodeCount, elements: netlist.elements.map(e => (quiet.has(e.id) ? Object.assign({}, e, { amp: 0 }) : e)) };
      const fA = Math.max(0.01, num(a.from, 1)), fB = Math.max(fA * 10, num(a.to, 1e6));
      const options = { inputs: [{ id: g.id, mag: 1 }], probes: use.map(x => x[0]), fStart: fA, fStop: fB, perDecade: 24, budgetMs: 60000 };
      let op = null, opIm = null, tj = null;
      if (nl.elements.some(x => x.dcValue !== undefined || x.acMains)) {
        const r = await engine({ netlist: nl, options, kind: "op" }, signal);
        if (signal && signal.aborted) throw stopped();
        if (!r.ok) return { text: `The operating point did not solve: ${r.error}` };
        op = r.op; opIm = r.opIm; tj = r.tj;
      }
      const res = await engine({ netlist: nl, options: Object.assign({}, options, { op, opIm, tj }), kind: "ac" }, signal);
      if (signal && signal.aborted) throw stopped();
      if (!res.ok) return { text: `The frequency response failed: ${res.error}` };
      const f = Array.from(res.freqs), out = [`Frequency response from ${desig(g)} (1 V) over ${f3(fA, "Hz")} – ${f3(fB, "Hz")}.`];
      if (missing.length) out.push(`No net ${missing.join(", ")}.`);
      use.forEach(([, label], k) => {
        const p = polar(f, res.probes[k].re, res.probes[k].im), k1 = nearest(f, 1000), ref = p.db[k1];
        let kmax = 0; for (let i = 1; i < f.length; i++) if (p.db[i] > p.db[kmax]) kmax = i;
        const edge = dir => { for (let i = k1; i >= 0 && i < f.length; i += dir) if (p.db[i] < ref - 3) return f[i]; return null; };
        const lo = edge(-1), hi = edge(1);
        out.push(`${label}: at 1 kHz ${ref.toFixed(2)} dB (${f3(10 ** (ref / 20), "V/V")}), phase ${p.ph[k1].toFixed(1)}°; most ${p.db[kmax].toFixed(2)} dB at ${f3(f[kmax], "Hz")}; −3 dB from 1 kHz: ${lo ? f3(lo, "Hz") : `below ${f3(fA, "Hz")}`} to ${hi ? f3(hi, "Hz") : `above ${f3(fB, "Hz")}`}`
          + "\n  " + TABLE_F.filter(x => x >= fA && x <= fB).map(x => `${f3(x, "Hz")} ${at(f, p.db, x).toFixed(1)} dB ${Math.round(at(f, p.ph, x))}°`).join("; "));
      });
      return { text: out.join("\n"), show: { window: "bode.html" }, about: use.map(x => x[1]).join(", ") };
    }
    // stability of a loop from its gain T: unity-gain points and the margins each side of 1 kHz
    function margins(f, d, ph) {
      const k1 = nearest(f, 1000);
      let k0 = k1;
      if (d[k0] <= 0) { k0 = 0; for (let k = 1; k < f.length; k++) if (d[k] > d[k0]) k0 = k; }
      const pt = (k, j, t) => ({ f: f[k] * Math.pow(f[j] / f[k], t), db: d[k] + t * (d[j] - d[k]), ph: ph[k] + t * (ph[j] - ph[k]) });
      const side = dir => {
        const o = { unity: null, pm: null, g180: null, gm: null };
        for (let k = k0; k + dir >= 0 && k + dir < f.length; k += dir) {
          const j = k + dir;
          if (!o.unity && d[k] > 0 && d[j] <= 0) { const p = pt(k, j, d[k] / (d[k] - d[j])); o.unity = p.f; o.pm = 180 - Math.abs(p.ph); }
          if (!o.g180 && Math.abs(ph[k]) < 180 && Math.abs(ph[j]) >= 180) { const t = (180 - Math.abs(ph[k])) / (Math.abs(ph[j]) - Math.abs(ph[k])), p = pt(k, j, t); o.g180 = p.f; o.gm = -p.db; }
        }
        return o;
      };
      return { mid: d[k0], ph1: ph[k1], db1: d[k1], hi: side(1), lo: side(-1), max: Math.max(...d) };
    }
    async function loopGain(a, signal) {
      await simulated(signal);
      const places = loopPlaces();
      if (!places.length) return { text: "There is no resistor or capacitor off ground to break a loop at." };
      const c = a.at ? comp(a.at) : null;
      if (a.at && !c) return { text: `There is no part ${a.at}. Places: ${places.slice(0, 12).map(p => p.label).join(", ")}` };
      const id = c ? c.id : places[0].id;
      runLoop(id, !!a.reverse);
      await until(() => S.loop.msg && !S.loop.msg.running, 300000, signal);
      const m = S.loop.msg;
      if (!m.ok) return { text: `The loop gain failed: ${m.error}`, show: { window: "bode.html" } };
      const f = m.freqs, p = polar(f, m.re, m.im), M = margins(f, p.db, p.ph);
      const side = (n, s) => (s.unity ? `${n} end: unity gain at ${f3(s.unity, "Hz")}, phase margin ${s.pm.toFixed(0)}°` : `${n} end: no unity-gain point in the sweep`) + (s.gm !== null ? `, gain margin ${s.gm.toFixed(1)} dB at ${f3(s.g180, "Hz")}` : "");
      const w = [M.hi, M.lo].filter(s => s.pm !== null).reduce((x, y) => (!x || y.pm < x.pm ? y : x), null);
      const verdict = Math.abs(M.ph1) > 90 ? "The phase at 1 kHz is past 90°: this is positive feedback (or the loop is broken the wrong way round: reverse)."
        : M.max <= 0 ? "The loop gain is under 1 everywhere: it cannot oscillate."
          : !w ? "No unity-gain point within the sweep." : w.pm < 0 ? "UNSTABLE: it will oscillate." : w.pm < 20 ? "Barely stable." : w.pm < 45 ? "Stable, but it peaks and rings (45° or more is the usual aim)." : "Stable.";
      return { text: [`Loop broken at ${m.label}${m.reverse ? " (other end)" : ""}: loop gain at 1 kHz ${M.db1.toFixed(1)} dB (${f3(10 ** (M.db1 / 20), "")}×, feedback ${M.db1 > 0 ? (20 * Math.log10(1 + 10 ** (M.db1 / 20))).toFixed(1) + " dB" : "light"}), phase ${M.ph1.toFixed(0)}°.`,
        side("High", M.hi), side("Low", M.lo), verdict,
        "  " + TABLE_F.filter(x => x >= f[0] && x <= f[f.length - 1]).map(x => `${f3(x, "Hz")} ${at(f, p.db, x).toFixed(1)} dB ${Math.round(at(f, p.ph, x))}°`).join("; "),
        `Other places: ${places.slice(0, 8).map(q => q.label).join(", ")}`].join("\n"), show: { window: "bode.html" }, about: m.label };
    }
    // an output of a tab (speaker, scope channel) by a name the assistant gives
    function pickOut(list, name) {
      if (!name) return null;
      const k = String(name).trim().toUpperCase();
      return list.find(o => o.id.toUpperCase() === k || o.label.toUpperCase() === k) || list.find(o => o.label.toUpperCase().startsWith(k + " ") || o.label.toUpperCase().includes(k)) || null;
    }
    async function runTab(mod, state, pane, tab, signal, ms) {
      mod.run();
      await until(() => !state.job, ms || 300000, signal, () => mod.stop());
      return { text: state.error && !(state.res || state.rows || state.points || state.steps) ? `It did not run: ${state.error}` : paneText(pane, mod), show: { tab } };
    }
    async function noiseTool(a, signal) {
      const o = S.noise.opts, list = noise.outputs(), p = pickOut(list, a.output);
      if (a.output && !p) return { text: `No output ${a.output}: ${list.map(x => x.label).join(", ") || "place a speaker or an oscilloscope"}` };
      if (p) { o.out = p.id; setInput("nz-out", p.id); }
      return Object.assign(await runTab(noise, S.noise, "nz-pane", "noise", signal), { about: p ? p.label : "" });
    }
    async function powerSweep(a, signal) {
      const o = S.power.opts, list = power.outputs(), p = pickOut(list, a.output);
      if (a.output && !p) return { text: `No output ${a.output}: ${list.map(x => x.label).join(", ") || "place a speaker or an oscilloscope"}` };
      if (p) { o.out = p.id; setInput("pw-out", p.id); }
      if (a.from_db !== undefined) o.lo = Math.max(-60, Math.min(0, num(a.from_db, o.lo)));
      if (a.to_db !== undefined) o.hi = Math.max(o.lo + 1, Math.min(40, num(a.to_db, o.hi)));
      if (a.steps !== undefined) o.steps = Math.max(3, Math.min(60, Math.round(num(a.steps, o.steps))));
      ["lo", "hi", "steps"].forEach(k => setInput("pw-" + k, o[k]));
      return Object.assign(await runTab(power, S.power, "pw-pane", "power", signal), { about: p ? p.label : "" });
    }
    async function sweepTool(a, signal) {
      const c = comp(a.part), o = S.sweep.opts;
      if (!c) return { text: `There is no part ${a.part || "(none named)"}.` };
      const p = sweep.parts().find(x => x.c.id === c.id);
      if (!p) return { text: `${a.part} has no value to sweep.` };
      const fd = a.field ? p.fields.find(x => x.key === a.field || String(x.label).toLowerCase() === String(a.field).toLowerCase()) : p.fields[0];
      if (!fd) return { text: `${a.part} has no value "${a.field}": ${p.fields.map(x => x.key).join(", ")}` };
      o.part = c.id; o.field = fd.key; o.from = a.from !== undefined ? String(a.from) : ""; o.to = a.to !== undefined ? String(a.to) : "";
      if (a.steps !== undefined) o.steps = Math.max(2, Math.min(41, Math.round(num(a.steps, 9)))); if (a.log !== undefined) o.log = !!a.log;
      return Object.assign(await runTab(sweep, S.sweep, "sw-pane", "sweep", signal), { about: `${a.part} ${fd.key}` });
    }
    async function dcSweep(a, signal) {
      const o = transient.opts, temp = /^temp/i.test(String(a.part || ""));
      const c = temp ? null : comp(a.part);
      if (!temp && !c) return { text: `There is no part ${a.part || "(none named)"}; name one, or "temperature".` };
      transient.setMode("dc");
      o.dcPart = temp ? "@temp" : c.id; o.dcField = a.field ? String(a.field) : "";
      transient.setDc({ dcFrom: a.from !== undefined ? String(a.from) : "", dcTo: a.to !== undefined ? String(a.to) : "", dcSteps: Math.max(2, Math.min(201, Math.round(num(a.steps, 51)))) });
      o.dcLog = !!a.log;
      const traces = asList(a.traces || a.nets, null); if (traces) transient.setTraces(traces.slice(0, 8).map(traceOf));
      transient.run();
      const TR = S.tran;
      await until(() => !TR.job, 300000, signal, () => transient.stop());
      if (!TR.result) return { text: `The DC sweep did not run: ${TR.error || "no result"}.`, show: { tab: "transient" } };
      const r = TR.result, x = r.t, n = x.length, idx = [];
      const m = Math.min(n, 21); for (let k = 0; k < m; k++) idx.push(Math.round(k * (n - 1) / (m - 1)));
      const out = [`DC sweep of ${r.sweepName} from ${f3(x[0], r.xUnit)} to ${f3(x[n - 1], r.xUnit)} (${n} points)${r.failed && r.failed.length ? `, ${r.failed.length} without an operating point` : ""}.`,
        `${r.sweepName} (${r.xUnit || ""}): ${idx.map(i => +x[i].toPrecision(3)).join(", ")}`];
      (TR.traces || []).forEach(tr => { const v = transient.evalTrace(tr.expr); out.push(v.y ? `${tr.expr} (${v.unit || ""}): ${idx.map(i => +(+v.y[i]).toPrecision(3)).join(", ")}` : `${tr.expr}: ${v.error || "nothing"}`); });
      return { text: out.join("\n"), show: { tab: "transient" }, about: r.sweepName };
    }
    async function tol(a, signal) {
      const o = S.tol.opts;
      [["runs", 1, 200], ["r", 0, 50], ["c", 0, 80], ["tube", 0, 60], ["seed", 1, 1e9]].forEach(([k, lo, hi]) => { if (a[k] !== undefined) { const v = num(a[k], o[k]); o[k] = Math.max(lo, Math.min(hi, k === "runs" || k === "seed" ? Math.round(v) : v)); setInput("tol-" + k, o[k]); } });
      tolerance.run();
      await until(() => !S.tol.job, 600000, signal, () => tolerance.stop());
      const t = S.tol;
      if (!t.rows) return { text: `The tolerance runs did not finish: ${t.error || "no result"}.`, show: { tab: "tolerance" } };
      const pct = (v, n) => (n ? `±${(Math.abs(v / n) * 100).toFixed(1)} %` : "—");
      return { text: [`${t.runs} runs (resistors ±${o.r} %, capacitors ±${o.c} %, tubes ±${o.tube} %, seed ${o.seed})${t.failed ? `, ${t.failed} did not settle` : ""}. Quantity: nominal; min / mean / max; spread (2σ); runs over rating.`]
        .concat(t.rows.map(r => `${r.label}: ${f3(r.nominal, r.unit)}; ${f3(r.min, r.unit)} / ${f3(r.mean, r.unit)} / ${f3(r.maxV, r.unit)}; ${pct(2 * r.sd, r.nominal)}${r.max > 0 ? `; ${r.over} of ${r.n} over ${f3(r.max, r.unit)}` : ""}`)).join("\n"), show: { tab: "tolerance" }, about: `${t.runs} runs` };
    }
    async function listenTool(a, signal) {
      const o = S.listen.opts, list = listen.outputs(), p = pickOut(list, a.output);
      if (a.output && !p) return { text: `No output ${a.output}: ${list.map(x => x.label).join(", ") || "place a speaker or an oscilloscope"}` };
      if (p) o.out = p.id;
      o.src = /tone/i.test(a.source) ? "tone" : "riff";
      if (a.seconds !== undefined) o.len = Math.max(1, Math.min(20, num(a.seconds, 4)));
      if (a.level_db !== undefined) o.level = Math.max(-40, Math.min(30, num(a.level_db, 0)));
      ["src", "len", "level"].forEach(k => setInput("ls-" + k, o[k]));
      listen.run();
      await until(() => !S.listen.job, 600000, signal, () => listen.stop());
      const L = S.listen, tk = L.take;
      if (!tk) return { text: `Listen did not render: ${L.error || "no result"}.`, show: { tab: "listen" } };
      const pk = Math.max(...[].concat(tk.peak)), rm = Math.max(...[].concat(tk.rms));
      return { text: `Rendered ${f3(tk.seconds, "s")} of ${tk.source} at ${o.level} dB into ${tk.label}: output peak ${f3(pk, "V")}, rms ${f3(rm, "V")}, crest factor ${(pk / Math.max(rm, 1e-12)).toFixed(2)}${tk.vin ? `, generator ${f3(tk.vin, "V")}` : ""}.\n` + paneText("ls-pane", listen),
        show: { tab: "listen" }, about: `${o.src} · ${tk.label}` };
    }
    async function rfTool(a, signal) {
      const o = S.rf.opts;
      if (a.from !== undefined) o.from = String(a.from); if (a.to !== undefined) o.to = String(a.to); if (a.points !== undefined) o.points = Math.max(11, Math.min(2001, Math.round(num(a.points, 201))));
      o.test = "sp";
      return runTab(rf, S.rf, "rf-pane", "rf", signal);
    }
    // a tube's or transistor's curves around its operating point
    async function tracer(a, signal) {
      await simulated(signal);
      const c = comp(a.part) || (!a.part && S.comps.find(x => x.type === "tube" || root.CadLib.isTransistor(x.type)));
      if (!c) return { text: `There is no part ${a.part || "(a tube or transistor)"}.` };
      const name = desig(c);
      if (c.type === "tube") {
        const d = tubeData(c);
        if (!d || !d.dc) return { text: `${name} is a rectifier or has no operating point.` };
        const Tb = root.TubeSimEngine.Tube, vg2 = d.kind === "pentode" ? d.dc.vg2k : undefined, ia = (va, vg) => Tb.ia(d.kind, d.model, va, vg, vg2);
        const va = d.dc.vak, vg = d.dc.vgk, hv = Math.max(0.5, va * 0.005), hg = 0.01;
        const gm = (ia(va, vg + hg) - ia(va, vg - hg)) / (2 * hg), ga = (ia(va + hv, vg) - ia(Math.max(0, va - hv), vg)) / (2 * hv), rp = ga > 1e-12 ? 1 / ga : Infinity;
        const out = [`${name} ${d.tube} (${d.kind}): operating point Va ${f3(va, "V")}, Ia ${f3(d.dc.ia, "A")}, Vgk ${f3(vg, "V")}${vg2 !== undefined ? `, Vg2k ${f3(vg2, "V")}` : ""}; Pa ${f3(va * d.dc.ia, "W")} of ${f3(d.paMax, "W")}, Va max ${f3(d.vaMax, "V")}.`,
          `There: gm ${f3(gm, "S")}, rp ${f3(rp, "Ω")}, µ ${(gm * rp).toFixed(1)}.`];
        if (d.traj) { const s1 = stats(d.traj.vak), s2 = stats(d.traj.ia), s3 = stats(d.traj.vgk); out.push(`With the signal: Va ${f3(s1.min, "V")} – ${f3(s1.max, "V")}, Ia ${f3(s2.min, "A")} – ${f3(s2.max, "A")}, Vgk ${f3(s3.min, "V")} – ${f3(s3.max, "V")}${s3.max > 0 ? " (the grid goes positive: grid current)" : ""}${s2.min <= 1e-6 ? " (cut off for part of the cycle)" : ""}.`); }
        const top = Math.min(d.vaMax * 1.25 || 1e9, Math.max(va * 2, d.traj ? stats(d.traj.vak).max * 1.1 : 0)), step = Math.max(0.5, +(Math.abs(vg) / 3 || 1).toPrecision(1));
        const vas = []; for (let k = 0; k <= 8; k++) vas.push(top * k / 8);
        out.push(`Plate curves, Ia (mA) at Va ${vas.map(x => Math.round(x)).join(", ")} V:`);
        for (let k = 2; k >= -3; k--) { const g = Math.round((vg + k * step) / step) * step; out.push(`  Vgk ${+g.toPrecision(3)} V: ${vas.map(x => +(1000 * ia(x, g)).toPrecision(3)).join(", ")}`); }
        return { text: out.join("\n"), show: { window: "index.html" }, about: name };
      }
      if (!root.CadLib.isTransistor(c.type)) return { text: `${name} is not a tube or transistor.` };
      const d = semiData(c), SC = root.SemiCurves;
      if (!d || !SC) return { text: `${name} has no operating point.` };
      const dev = SC.device(c.type, c.params.model, d.temp === null ? 25 : d.temp);
      if (!dev) return { text: `${name}: no model for ${c.params.model}.` };
      const bip = dev.bip, q = d.dc, v = bip ? q.vce : q.vds, ctl = bip ? q.ib : q.vgs, i = bip ? q.ic : q.id, ss = SC.smallSignal(dev, Math.max(v, 0.01), ctl);
      const out = [`${name} ${c.params.model} (${c.type}${bip ? `, ${d.temp} °C` : ""}): operating point ${bip ? "VCE" : "VDS"} ${f3(v, "V")}, ${bip ? "IC" : "ID"} ${f3(i, "A")}, ${bip ? `IB ${f3(q.ib, "A")}, VBE ${f3(q.vbe, "V")}` : `VGS ${f3(q.vgs, "V")}`}; dissipation ${f3(q.pd, "W")}${dev.spec ? ` of ${f3(dev.spec.p, "W")} (${f3(dev.spec.i, "A")}, ${f3(dev.spec.v, "V")} max)` : ""}.`,
        bip ? `There: hFE ${ss.hfe ? ss.hfe.toFixed(0) : "—"}, h21 ${Number.isFinite(ss.h21) ? ss.h21.toFixed(0) : "—"}, gm ${f3(ss.gm, "S")}, ro ${f3(ss.ro, "Ω")}.` : `There: gm ${f3(ss.gm, "S")}, rds ${f3(ss.rds, "Ω")}, µ ${Number.isFinite(ss.mu) ? ss.mu.toFixed(0) : "—"}.`];
      if (d.traj) { const s1 = stats(d.traj.v), s2 = stats(d.traj.i); out.push(`With the signal: ${bip ? "VCE" : "VDS"} ${f3(s1.min, "V")} – ${f3(s1.max, "V")}, ${bip ? "IC" : "ID"} ${f3(s2.min, "A")} – ${f3(s2.max, "A")}${s2.min <= Math.abs(i) * 0.02 ? " (cut off for part of the cycle)" : ""}.`); }
      const rng = SC.autoRange(dev, { v: Math.abs(v), i: Math.abs(i) }), st = SC.steps(dev, rng.vMax, rng.iTop, 5), vs = []; for (let k = 0; k <= 8; k++) vs.push(rng.vMax * k / 8);
      out.push(`Output curves, ${bip ? "IC" : "ID"} (mA) at ${bip ? "VCE" : "VDS"} ${vs.map(x => +x.toPrecision(3)).join(", ")} V:`);
      st.values.forEach(cv => out.push(`  ${bip ? "IB" : "VGS"} ${bip ? f3(cv, "A") : f3(cv, "V")}: ${SC.outputCurve(dev, cv, vs).map(p => +(1000 * p[1]).toPrecision(3)).join(", ")}`));
      return { text: out.join("\n"), show: { window: "index.html" }, about: name };
    }
    const RUN = { scope, spectrum, transient: tran, oscillator, power_on: powerOn, bode, loop_gain: loopGain, noise: noiseTool, power_sweep: powerSweep, sweep: sweepTool, dc_sweep: dcSweep, tolerance: tol, listen: listenTool, rf: rfTool, curve_tracer: tracer };
    // run one: { name, label, text (the readings), show, about }; an error comes back as readings too
    async function run(call, signal) {
      const t = byName.get(call.name), base = { name: call.name, label: t ? t.label : call.name };
      if (call.error) return Object.assign(base, { text: `Not run: ${call.error}.`, error: true });
      const t0 = Date.now();
      try { return Object.assign(base, await RUN[call.name](call.args || {}, signal)); }
      catch (e) {
        // stopped before it had a result: that goes back as its readings, and the assistant answers without them
        if (e.quiet) return Object.assign(base, { text: `Not finished: ${stopWhy(signal)} after ${Math.round((Date.now() - t0) / 1000)} s, before it had a result. Answer without it; do not run it again.`, error: true, stopped: true });
        return Object.assign(base, { text: `It failed: ${e.message}`, error: true });
      }
    }
    // how far a running tool has got, for its line in the conversation ("" when it does not say)
    function progress(name) {
      if (name === "power_on" && S.trans && S.trans.running) return `${Math.floor((S.trans.progress || 0) * 100)} %${S.trans.tReached ? ` · ${f3(S.trans.tReached, "s")} of ${f3(S.trans.tStop, "s")} of circuit time` : ""}`;
      if (name === "oscillator" && OSC.on) return `${Math.floor(OSC.p * 100)} % of ${f3(OSC.stop, "s")} of circuit time`;
      if ((name === "transient" || name === "dc_sweep") && S.tran && S.tran.job) return `${Math.floor((S.tran.progress || 0) * 100)} %`;
      return "";
    }
    // the instrument's window or tab, for the Show button on the conversation's line
    function show(s) {
      if (!s) return;
      if (s.tab) toggleBom(true, s.tab);
      else if (s.window && root.ToolWindows) { const sc = S.comps.find(c => c.type === "scope"); root.ToolWindows.open(s.window, sc && s.window !== "index.html" ? { scope: sc.id } : null); }
    }
    return { TOOLS, prompt, testPrompt, parse, strip, run, show, progress };
  }
  root.CadAiTools = CadAiTools;
})(window);
