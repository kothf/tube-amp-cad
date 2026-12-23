/* AC animation: one period of the signal, slowed to ANIM_S seconds (Settings → Animate speed, 3 by default) (a cycle of REAL_S or more, such
   as a slow 555 flasher's, plays in real time). Each wire's current (the
   simulation's terminal currents at 120 instants, carried through the wiring as for the
   current stickers) runs as dots along it, showing only its DC or its AC, by its node's
   voltage: where the node's DC is at least its AC rms, violet dots flow steadily with the
   DC current; elsewhere pale dots swing with the current less its DC. Wires in series, also
   through a part (a resistor's two sides), carry one current and show one kind of dots: where
   their nodes disagree the current decides, as it does at ground; a run that carries next to none
   of the chosen part shows the other. Each
   node's AC voltage tints its wires, orange swinging up, blue swinging down. The AC is scaled
   to each wire's own peak, so the microamps at a grid move as visibly as the plate's
   milliamps; brighter dots, more current.
   LEDs light up by their current: with the animation on, at its moment; otherwise by the
   settled average. So do neon lamps (orange, on either polarity) and gas regulators (violet);
   incandescent lamps follow their current through the filament's heat (CadLib.lampHeat), and a
   magic eye's shadow opens and closes with its triode's plate against its target. Tube heaters glow
   orange once simulated and, from the moment Animate is pressed, warm up from cold over each
   tube's own warm-up time. A free-running 555 sets its own cycle (the simulation finds its period), so a 555
   flasher animates as any other circuit. A circuit with LEDs but no cycle at all (no signal
   generator, mains or free-running 555) plays its power-on transient instead, in real time and
   looping, so the LEDs light as they would on the bench. */
(function (root) {
  "use strict";
  // cad: what this part of the CAD needs from cad-app.js; returns what cad-app.js uses of it
  root.CadAnim = function (cad) {
    const { S, buildNetlist, compPins, fmtEng, getCtx, key, netAvg, netDC, pinMap, sigPinCurrent, pool, render, setStatus, signalFreq, stats, topo, wireCurrents } = cad;
    const REAL_S = 0.25, ANIM_DC_SPEED = 25;   // DC dots: units a second, about the AC dots' average
    // ANIM_S: how long a slowed-down cycle plays (Settings → Animate speed, 3 s unless changed)
    const animS = () => CadSettings.animSeconds();
    // how long one cycle of the animation takes (s)
    const cycleS = d => (d.f > 0 && 1 / d.f >= REAL_S ? 1 / d.f : animS());
    // the parts that light by their current in pin A: an LED, a vactrol's LED (full brightness at
    // 10 mA), a neon (at its design current, either way) and a gas regulator (at its maximum);
    // probed at power-on across their sense resistor (c.id#rs: the gas regulator has none)
    const LED_FULL = 0.01;
    function glowSpec(c) {
      if (c.type === "led" || c.type === "vactrol") return { full: LED_FULL, min: 1e-4, probe: true };
      if (c.type === "neon") { const m = CadLib.NEONS[c.params.model] || CadLib.NEONS["NE-2"]; return { full: m.i, min: m.iext / 2, abs: true, probe: true }; }
      if (c.type === "gasreg") { const m = CadLib.GASREGS[c.params.model] || CadLib.GASREGS["0A2"]; return { full: m.imax, min: m.iext / 2 }; }
      // a mercury-vapour rectifier glows blue by its filament's (cathode's) current, full at twice its DC rating
      if (c.type === "hgrect") { const m = CadLib.HGRECTS[c.params.model] || CadLib.HGRECTS["83"]; return { full: 2 * m.idc, min: m.iext, abs: true, pin: "K" }; }
      return null;
    }
    // what the power-on playback shows: the probed glows and the magic eyes
    const powerShows = c => (glowSpec(c) || {}).probe || c.type === "eye";
    const POWER_S = 4;     // the power-on playback's length (s)
    S.anim = { on: false, phase: 0, last: 0, data: null, off: new Map(), raf: 0, power: null };
    function animData() {
      const r = S.sim.result, F = r && r.tran && r.tran.frames;
      if (!F || F.cur.length < 8) return null;
      if (S.anim.data && S.anim.data.r === r) return S.anim.data;
      const T = S.sim.topo || topo(), flat = F.layout.slice(), n = F.cur.length;
      const pinFrames = F.cur.map(vals => { for (let k = 0; k < vals.length; k++) flat[3 * k + 2] = vals[k]; return pinMap(flat); });
      const perFrame = pinFrames.map(pm => { const wc = wireCurrents(pm); return wc ? wc.currents : new Map(); });
      // each LED's (neon's, gas regulator's) current at the frames; each magic eye's target and
      // plate over its cathode
      const leds = new Map(), eyes = new Map();
      S.comps.forEach(c => { const g = glowSpec(c), pin = g && c.id + ":" + (g.pin || "A"); if (g && pinFrames.every(pm => pm.has(pin))) leds.set(c.id, pinFrames.map(pm => pm.get(pin))); });
      // each nixie's cathodes' currents at the frames, and each meter's current
      const nixies = new Map(), meters = new Map();
      S.comps.forEach(c => {
        // (then its decimal points' currents, DL and DR, where it has them and they are wired)
        if (c.type === "nixie") { const ks = Array.from({ length: 10 }, (_, k) => c.id + ":K" + k).concat(["DL", "DR"].map(d => c.id + ":" + d)); if (pinFrames.every(pm => ks.slice(0, 10).every(k => pm.has(k)))) nixies.set(c.id, pinFrames.map(pm => ks.map(k => (pm.has(k) ? -pm.get(k) : 0)))); }
        if (c.type === "meter" && pinFrames.every(pm => pm.has(c.id + ":+"))) meters.set(c.id, pinFrames.map(pm => pm.get(c.id + ":+")));
      });
      // each lamp's light at the frames: its filament's power (i²R at the resistance it settled at)
      // through its thermal lag over the period the frames span
      const lamps = new Map(), spanS = F.at.length > 1 ? (F.at[F.at.length - 1] - F.at[0]) * F.at.length / (F.at.length - 1) * r.tran.dt : 0;
      S.comps.forEach(c => {
        const e = c.type === "lamp" && r.ntc && r.ntc[c.id], pin = c.id + ":1";
        if (!e || !(spanS > 0) || !pinFrames.every(pm => pm.has(pin))) return;
        const m = CadLib.LAMPS[c.params.model] || CadLib.LAMPS["47"], heat = CadLib.lampHeat(m, pinFrames.map(pm => pm.get(pin) * pm.get(pin) * e.r), spanS);
        lamps.set(c.id, Array.from(heat, p => CadLib.lampGlowP(m, p)));
      });
      S.comps.forEach(c => {
        if (c.type !== "eye") return;
        const w = pid => { const n = T.pinNet.get(c.id + ":" + pid), a = n > 0 && r.tran.nodes[n]; return n === 0 ? F.at.map(() => 0) : a ? F.at.map(k => a[k]) : null; };
        const t = w("T"), p = w("P"), k = w("K"), p2 = (CadLib.EYES[c.params.model] || {}).sec2 && w("P2");
        if (t && p && k) eyes.set(c.id, { vt: t.map((v, j) => v - k[j]), vp: p.map((v, j) => v - k[j]), vp2: p2 ? p2.map((v, j) => v - k[j]) : null });
      });
      // each VFD's pins over its filament's middle at the frames (its segments' light is worked out from them)
      const vfds = new Map();
      S.comps.forEach(c => {
        if (c.type !== "vfd") return;
        const w = pid => { const n = T.pinNet.get(c.id + ":" + pid), a = n > 0 && r.tran.nodes[n]; return n === 0 ? F.at.map(() => 0) : a ? F.at.map(k => a[k]) : null; };
        const f1 = w("F1"), f2 = w("F2"); if (!f1 || !f2) return;
        const v = {}; CadLib.vfdGeom(CadLib.VFDS[c.params.model] || CadLib.VFDS["IV-11"]).pins.forEach(p => { const a = w(p.id); if (a) v[p.id] = a.map((x, j) => x - (f1[j] + f2[j]) / 2); });
        vfds.set(c.id, v);
      });
      const acOf = (xs, m0) => { const m = m0 !== undefined ? m0 : xs.reduce((a, v) => a + v, 0) / xs.length, ac = xs.map(v => v - m); return { ac, pk: Math.max(...ac.map(Math.abs)), dc: m, rms: Math.sqrt(ac.reduce((a, v) => a + v * v, 0) / ac.length) }; };
      // DC or AC is judged over the whole settled capture, not the one signal cycle the frames
      // span: against a 1 kHz signal the 50 Hz mains barely moves in a cycle and would pass for DC
      const wc = wireCurrents(), dcW = wc ? wc.currents : new Map();
      const wires = new Map(), nets = new Map();
      S.wires.forEach(w => {
        const net = T.wireNet.get(w.id), wave = net > 0 && r.tran.nodes[net];
        if (wave && !nets.has(net)) { const a = acOf(F.at.map(k => wave[k])); if (a.pk >= 1e-3) nets.set(net, a); }
        const xs = perFrame.map(m => m.get(w.id));
        if (xs.every(v => v !== undefined && isFinite(v))) {
          const a = acOf(xs, dcW.get(w.id)), vs = wave && stats(wave), vdc = netDC(net);
          // DC or AC by the node's voltage (its DC against its AC rms); ground, with neither, has no say
          a.byNode = vs && vdc !== null && (Math.abs(vdc) >= 1e-3 || vs.rmsAC >= 1e-3) ? (Math.abs(vdc) >= vs.rmsAC ? "dc" : "ac") : null;
          a.xs = xs;
          wires.set(w.id, a);
        }
      });
      // one current, one kind of dots: the wires in series share the choice, also through the parts between them
      seriesRuns(pinFrames, wires).forEach(run => {
        const says = new Set(run.map(a => a.byNode).filter(Boolean)), big = run.reduce((m, a) => (a.rms + Math.abs(a.dc) > m.rms + Math.abs(m.dc) ? a : m)), dcI = Math.abs(big.dc);
        // where the nodes along it disagree (a feedback resistor from a speaker to a biased cathode), or
        // all are ground, the current itself decides. (A rectifier that does not conduct in the frames has
        // rms = DC: its current is pulses, AC)
        let mode = says.size === 1 ? [...says][0] : dcI > 1.02 * big.rms || (!says.size && dcI >= big.rms) ? "dc" : "ac";
        // ...unless the run carries next to none of that part: a filter capacitor on a DC rail passes only the ripple
        if (mode === "dc" && dcI < 0.05 * big.rms) mode = "ac"; else if (mode === "ac" && big.rms < 0.05 * dcI) mode = "dc";
        run.forEach(a => { a.mode = mode; delete a.xs; delete a.byNode; });
      });
      wires.forEach((a, id) => { if ((a.mode === "dc" ? Math.abs(a.dc) : a.pk) < 1e-6) wires.delete(id); });
      // each relay's state (1 pulled in) at the frames, as the run recorded it
      const relays = new Map();
      if (F.relays) F.relays.ids.forEach((id, j) => relays.set(id, F.relays.q.map(q => q[j])));
      S.anim.data = { r, n, wires, nets, leds, eyes, lamps, nixies, vfds, meters, relays, f: signalFreq() };
      return S.anim.data;
    }
    // the wires grouped into runs that carry one current: wires that meet and carry the same current (within 2 % at
    // every frame, either direction), and those at the two pins of a two-pin part
    // (a resistor, a capacitor, a diode)
    function seriesRuns(pinFrames, wires) {
      const up = new Map(), find = k => { let r = k; while (up.get(r) !== r) r = up.get(r); up.set(k, r); return r; };
      const same = (p, q) => {
        let top = 0, d1 = 0, d2 = 0;
        for (let j = 0; j < p.length; j++) { top = Math.max(top, Math.abs(p[j]), Math.abs(q[j])); d1 = Math.max(d1, Math.abs(p[j] - q[j])); d2 = Math.max(d2, Math.abs(p[j] + q[j])); }
        return top >= 1e-6 && Math.min(d1, d2) <= 0.02 * top;
      };
      const at = new Map(), xsOf = new Map(), add = (k, xs, x, y) => { xsOf.set(k, xs); up.set(k, k); const p = key(x, y); if (!at.has(p)) at.set(p, []); at.get(p).push(k); };
      const tie = (a, b) => { const p = find(a), q = find(b); if (p !== q && same(xsOf.get(a), xsOf.get(b))) up.set(p, q); };
      S.wires.forEach(w => { const a = wires.get(w.id); if (a) { const k = "w:" + w.id; add(k, a.xs, w.x1, w.y1); const p = key(w.x2, w.y2); if (!at.has(p)) at.set(p, []); at.get(p).push(k); } });
      const parts = S.comps.map(c => [c, compPins(c)]).filter(([, ps]) => ps.length === 2).map(([c, ps]) => ps.filter(p => pinFrames.every(m => m.has(c.id + ":" + p.id))).map(p => { const k = "p:" + c.id + ":" + p.id; add(k, pinFrames.map(m => m.get(c.id + ":" + p.id)), p.x, p.y); return k; }));
      const pairs = ks => { for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) tie(ks[i], ks[j]); };
      at.forEach(pairs); parts.forEach(pairs);
      const runs = new Map();
      wires.forEach((a, id) => { const r = find("w:" + id); if (!runs.has(r)) runs.set(r, []); runs.get(r).push(a); });
      return runs;
    }
    // a quantity at the animation's phase, between its frames
    const animAt = (a, phase) => { const n = a.length, f = phase * n, j = Math.floor(f) % n, u = f - Math.floor(f); return a[j] * (1 - u) + a[(j + 1) % n] * u; };
    function animTick(now) {
      if (!S.anim.on) return;
      const d = animData();
      const dt = S.anim.last ? Math.min(0.1, (now - S.anim.last) / 1000) : 0; S.anim.last = now;
      const P = powerOn();
      if (P && P.ok) P.t = (P.t + dt) % P.tStop;
      if (d && !P) {
        S.anim.phase = (S.anim.phase + dt / cycleS(d)) % 1;
        // AC dots move at up to 40 units a second at the wire's peak AC current, with its sign; DC dots steadily with the DC
        d.wires.forEach((a, id) => S.anim.off.set(id, (S.anim.off.get(id) || 0) + dt * (a.mode === "dc" ? ANIM_DC_SPEED * Math.sign(a.dc) : 40 * animAt(a.ac, S.anim.phase) / a.pk)));
      }
      render();
      S.anim.raf = requestAnimationFrame(animTick);
    }
    function setAnim(on) {
      S.anim.on = on; S.anim.last = 0; S.anim.since = on ? performance.now() : 0;
      const b = document.getElementById("btn-anim"); if (b) { b.classList.toggle("active", on); b.setAttribute("aria-pressed", String(on)); }
      cancelAnimationFrame(S.anim.raf);
      if (on) {
        if (!animData() && !powerOn() && !S.comps.some(c => c.type === "tube" || (c.type === "lcd" && S.lcdTran) || ["dcmotor", "fan", "encmotor", "bldc", "acmotor", "stepper", "encoder", "optenc", "servo"].includes(c.type))) setStatus("warn", S.sim.result ? "Nothing to animate: the circuit has no signal (add a signal generator) and no LED to blink" : "Simulate first: the animation plays the simulated signal");
        else if (S.comps.some(c => c.type === "pot" || (CadLib.LIB[c.type] || {}).flip)) setStatus("ok", "Animate: drag a pot's wiper (or turn it with the wheel) and click a switch to play the circuit live");
        S.anim.raf = requestAnimationFrame(animTick);
      }
      render();
    }
    // the power-on playback, when the animation is on and has no cycle (no source, no free-running 555) but LEDs to light:
    // the first POWER_S seconds after switch-on, each LED's current probed across its series
    // resistance (the bins' largest, so a short blink still shows); run again when the circuit's
    // netlist changes
    function powerOn() {
      const r = S.sim.result;
      // a board's sketch drives its LEDs (a run of the sketch, or Run live): the power-on run, which has no sketch, would show nothing true
      if (!S.anim.on || !CadSettings.animations() || !S.comps.some(powerShows) || S.comps.some(c => c.type === "siggen" || c.type === "mains" || c.type === "mcu") || (r && r.tran && r.tran.fBase)) return null;
      if (S.anim.power && !S.anim.power.dirty) return S.anim.power;
      const netlist = buildNetlist(), key = JSON.stringify(netlist.elements), old = S.anim.power;
      if (old && old.key === key) { old.dirty = false; return old; }
      if (old && old.job) old.job.cancel();
      const leds = [], eyes = [], probes = [];
      S.comps.forEach(c => {
        const e = (glowSpec(c) || {}).probe && netlist.elements.find(x => x.id === c.id + "#rs");
        if (e) { leds.push({ id: c.id, r: e.r, k: probes.length }); probes.push([e.nodes[0], e.nodes[1]]); }
        // an eye: its target (#t: T, K) and its triode's plate (P, G, K) over the cathode
        const t = c.type === "eye" && netlist.elements.find(x => x.id === c.id + "#t"), tr = t && netlist.elements.find(x => x.id === c.id);
        const tr2 = tr && netlist.elements.find(x => x.id === c.id + "#2");
        if (tr) { eyes.push({ id: c.id, k: probes.length, two: !!tr2 }); probes.push([t.nodes[0], t.nodes[1]], [tr.nodes[0], tr.nodes[2]]); if (tr2) probes.push([tr2.nodes[0], tr2.nodes[2]]); }
      });
      const P = S.anim.power = { key, running: true, progress: 0, tStop: POWER_S, t: 0, leds: new Map(), eyes: new Map() };
      const done = res => {
        if (S.anim.power !== P) return;
        Object.assign(P, { job: null, running: false, ok: !!res.ok, error: res.ok ? null : res.error, progress: 1 });
        if (res.ok) {
          // the bins' largest current, either way (a neon on AC); an eye's voltages at the bins' middle
          P.dt = res.dt;
          leds.forEach(l => P.leds.set(l.id, Float64Array.from(res.max[l.k], (v, j) => Math.max(v, -res.min[l.k][j]) / l.r)));
          const mid = k => Float64Array.from(res.max[k], (v, j) => (v + res.min[k][j]) / 2);
          eyes.forEach(e => P.eyes.set(e.id, { vt: mid(e.k), vp: mid(e.k + 1), vp2: e.two ? mid(e.k + 2) : null }));
        }
        else setStatus("error", "Power-on playback: " + res.error);
        render();
      };
      const options = { tStop: POWER_S, probes, maxPoints: 4000, budgetMs: 120000 };
      if (pool && pool.ok) P.job = pool.run({ netlist, options, kind: "startup" }, { urgent: true, onResult: done, onProgress: f => { P.progress = f; } });
      else setTimeout(() => done(TubeSimEngine.startup(netlist, options)), 0);
      return P;
    }
    // the signal cycle being animated, when the animation is on and not playing the power-on
    const cycle = () => (S.anim.on && !powerOn() ? animData() : null);
    // the circuit changed: the power-on playback is checked against it when next drawn
    function changed() { if (S.anim.power) S.anim.power.dirty = true; }
    // how brightly an LED (neon, gas regulator) shines now, 0 (dark) to 1, or null when there is
    // nothing simulated to go by
    function ledLevel(c) {
      const g = glowSpec(c); if (!g) return null;
      let i = null;
      // Run live (cad-mcu.js): its current in the run, now
      const lv = S.live && S.live.on && S.live.leds.has(c.id) ? S.live.leds.get(c.id) : null;
      if (lv !== null) return lv > g.min ? Math.min(1, Math.sqrt(lv / g.full)) : 0;
      const P = powerOn(), d = !P && cycle();
      if (P && P.ok) { const a = P.leds.get(c.id); if (a && a.length) i = a[Math.min(a.length - 1, Math.floor(P.t / P.dt))]; }
      // the brightest of the last 1.5 % of the cycle: a neon flasher's brief flash still shows
      else if (d) { const a = d.leds.get(c.id); if (a) i = Math.max(...[0, 0.005, 0.01, 0.015].map(b => { const v = animAt(a, (S.anim.phase - b + 1) % 1); return g.abs ? Math.abs(v) : v; })); }
      // settled on AC, a neon by its average current either way (the frames' mean of its size)
      if (i === null && g.abs && S.sim.result) { const a = (animData() || { leds: new Map() }).leds.get(c.id); if (a) i = a.reduce((s, v) => s + Math.abs(v), 0) / a.length; }
      // (an LED a signal drives: its average over the cycle)
      if (i === null && S.sim.result) i = sigPinCurrent(c, g.pin || "A");
      if (i === null || !isFinite(i)) return null;
      if (g.abs) i = Math.abs(i);
      return i > g.min ? Math.min(1, Math.sqrt(i / g.full)) : 0;
    }
    // whether a relay is pulled in now: under Animate at the cycle's phase (a coil on AC or on
    // pulses moves its contacts within the cycle), else when the settled result has it in for more
    // than half the time; null with nothing simulated
    function relayOn(c) {
      if (S.live && S.live.on && S.live.relays.has(c.id)) return S.live.relays.get(c.id);
      const d = cycle(), a = d && d.relays && d.relays.get(c.id);
      if (a && a.length) return a[Math.floor(S.anim.phase * a.length) % a.length] > 0.5;
      const m = S.sim.result && S.sim.result.dc && (S.sim.result.dc.devices[c.id] || {}).main;
      return m ? m.q > 0.5 : null;
    }
    // a magic eye now: { shadow 0–1 (of 90°), glow 0–1 }, or null with nothing simulated
    function eyeLevel(c) {
      const m = CadLib.EYES[c.params.model] || CadLib.EYES["6E5"];
      let vt = null, vp = null, vp2;
      const P = powerOn(), d = !P && cycle(), at = (a, j) => a[Math.min(a.length - 1, j)];
      if (P && P.ok) { const e = P.eyes.get(c.id); if (e && e.vt.length) { const j = Math.floor(P.t / P.dt); vt = at(e.vt, j); vp = at(e.vp, j); if (e.vp2) vp2 = at(e.vp2, j); } }
      else if (d) { const e = d.eyes.get(c.id); if (e) { vt = animAt(e.vt, S.anim.phase); vp = animAt(e.vp, S.anim.phase); if (e.vp2) vp2 = animAt(e.vp2, S.anim.phase); } }
      if (vt === null && S.sim.result) {
        // (with a signal on, its average over the cycle: a rectified level on its grid)
        const T = S.sim.topo || topo(), v = pid => netAvg(T.pinNet.get(c.id + ":" + pid)), k = v("K");
        if (k !== null && v("T") !== null && v("P") !== null) { vt = v("T") - k; vp = v("P") - k; if (m.sec2 && v("P2") !== null) vp2 = v("P2") - k; }
      }
      return vt === null || !isFinite(vt) || !isFinite(vp) ? null : CadLib.eyeShadow(m, vt, vp, vp2);
    }
    // how brightly a tube's heater (its filament, on a directly heated tube) glows now, 0 (cold) to 1:
    // dark with nothing simulated, fully hot on a settled result, and warming from cold over the
    // tube's own warm-up time constant (CadLib.tubeWarmup, the scope's power-on model) from the
    // moment Animate is pressed, as on the bench after switch-on. It glows from about 750 K (dull
    // red) to the working 1050 K (orange); the heater runs hotter than the cathode, so it shows
    // before the cathode emits
    function heaterLevel(c) {
      if (!S.sim.result) return 0;
      const w = c.type === "hgrect" ? { tau: 1.5 } : CadLib.tubeWarmup(CadLib.tubeByName(c.params.tube), c);
      if (!S.anim.on || !S.anim.since || !w) return 1;
      const T = TubeSimEngine.cathodeWarm((performance.now() - S.anim.since) / 1000, w.tau * 0.5).T;
      return Math.min(1, Math.max(0, (T - 750) / (TubeSimEngine.CATHODE.hot - 750)));
    }
    // a lamp's light, 0 to about 1.3: from its filament's settled rms current (its heat outlasts a
    // cycle of mains or audio); under Animate its heat at the moment, lagging its power by the
    // filament's time constant, so a lamp a slow 555 drives blinks with a soft edge
    function lampLevel(c) {
      const r = S.sim.result, e = r && r.ntc && r.ntc[c.id];
      if (!e) return null;
      const d = cycle(), a = d && d.lamps && d.lamps.get(c.id);
      if (a && a.length) return animAt(a, S.anim.phase);
      return CadLib.lampGlow(CadLib.LAMPS[c.params.model] || CadLib.LAMPS["47"], e.i * e.r);
    }
    // a nixie now: { digit, lit 0–1 } for the cathode with the most current, and its decimal
    // points' brightness { dl, dr }, or null
    function nixieLevel(c) {
      const m = CadLib.NIXIES[c.params.model] || CadLib.NIXIES["IN-14"];
      let cur = null;
      const d = cycle(), a = d && d.nixies.get(c.id);
      if (a) { const j = Math.floor(S.anim.phase * a.length) % a.length; cur = a[j]; }
      else if (S.sim.result) cur = Array.from({ length: 10 }, (_, k) => "K" + k).concat(["DL", "DR"]).map(p => { const v = sigPinCurrent(c, p); return v === null || v === undefined ? 0 : -v; });
      if (!cur) return null;
      let k = 0; for (let j = 0; j < 10; j++) if (cur[j] > cur[k]) k = j;
      // a decimal point is a small cathode: full brightness at about a sixth of a digit's current
      const dp = i => (i > m.iext ? Math.min(1, Math.sqrt(i / (m.i / 6))) : 0);
      return Object.assign(cur[k] > m.iext ? { digit: k, lit: Math.min(1, Math.sqrt(cur[k] / m.i)) } : { digit: null, lit: 0 }, { dl: dp(cur[10] || 0), dr: dp(cur[11] || 0) });
    }
    // a VFD now: each digit's segments' brightness [digit][segment] 0–1, or null. Under Animate at the
    // cycle's phase (a multiplexed display scans); settled, the average over the cycle's frames, as
    // the eye sees a fast scan; with no frames, from the pins' settled voltages
    function vfdLevel(c) {
      const m = CadLib.VFDS[c.params.model] || CadLib.VFDS["IV-11"], d = cycle(), data = d || animData(), a = data && data.vfds && data.vfds.get(c.id);
      const at = j => { const v = {}; for (const k in a) v[k] = a[k][j]; return CadLib.vfdLit(m, v); };
      if (a) {
        const n = (a.F1 || Object.values(a)[0] || []).length;
        if (!n) return null;
        if (d) return at(Math.floor(S.anim.phase * n) % n);
        const sum = at(0).map(r => r.map(() => 0));
        for (let j = 0; j < n; j++) at(j).forEach((r, k) => r.forEach((x, i) => { sum[k][i] += x / n; }));
        return sum;
      }
      if (!S.sim.result) return null;
      const T = S.sim.topo || topo(), v = pid => netAvg(T.pinNet.get(c.id + ":" + pid)), f1 = v("F1"), f2 = v("F2");
      if (f1 === null || f2 === null) return null;
      const out = {}; CadLib.vfdGeom(m).pins.forEach(p => { const x = v(p.id); if (x !== null) out[p.id] = x - (f1 + f2) / 2; });
      return CadLib.vfdLit(m, out);
    }
    // a panel meter's reading, 0 to 1 of its travel (signed), for its needle: the movement's average
    // current over full scale, a VU meter's rms against its full travel; under Animate a slow cycle
    // played in real time (a 555 metronome) gives it the moment's value
    function meterReading(c) {
      const m = CadLib.meterModel(c.params), r = S.sim.result;
      if (!r) return null;
      const d = cycle(), a = d && d.meters.get(c.id);
      if (m.kind === "vu") {
        const T = S.sim.topo || topo(), wave = p => { const n = T.pinNet.get(c.id + ":" + p); return n > 0 && r.tran ? r.tran.nodes[n] : null; };
        const wp = wave("+"), wm = wave("-");
        if (!wp && !wm) return 0;
        const len = (wp || wm).length;
        let sa = 0; for (let k = 0; k < len; k++) sa += Math.abs((wp ? wp[k] : 0) - (wm ? wm[k] : 0));
        return (sa / len) * 1.1107 / m.vref;
      }
      if (a && d.f > 0 && cycleS(d) === 1 / d.f) return animAt(a, S.anim.phase) / m.ifs;
      // the average current, with a signal on over its cycle (a rectifier meter on audio)
      const i = sigPinCurrent(c, "+");
      return i === null ? null : i / m.ifs;
    }
    // the needle, moved towards the reading with a meter's ballistics while Animate runs (a second-
    // order movement, 99 % in about 300 ms with about 1.5 % overshoot); straight to it otherwise
    function needleLevel(c) {
      const want = meterReading(c);
      if (want === null || !isFinite(want)) return 0;
      const nd = S.anim.needles || (S.anim.needles = new Map());
      let st = nd.get(c.id);
      const now = performance.now();
      if (!S.anim.on || !st) { st = { x: want, v: 0, t: now }; nd.set(c.id, st); return want; }
      const wn = 14, z = 0.8;
      let dt = Math.min(0.1, (now - st.t) / 1000); st.t = now;
      while (dt > 0) { const h = Math.min(dt, 0.004); st.v += h * (wn * wn * (want - st.x) - 2 * z * wn * st.v); st.x += h * st.v; dt -= h; }
      return st.x;
    }
    // under the wires: each node's AC voltage as a tint
    // (wires: the ones on screen)
    function drawAnimTint(T, wires = S.wires) {
      const ctx = getCtx();
      const d = cycle(); if (!d) return;
      ctx.lineCap = "round";
      wires.forEach(w => {
        const a = d.nets.get(T.wireNet.get(w.id)); if (!a) return;
        const v = animAt(a.ac, S.anim.phase) / a.pk;
        ctx.strokeStyle = v >= 0 ? `rgba(255,150,60,${(0.12 + 0.5 * v).toFixed(3)})` : `rgba(70,160,255,${(0.12 - 0.5 * v).toFixed(3)})`;
        ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(w.x1, w.y1); ctx.lineTo(w.x2, w.y2); ctx.stroke();
      });
    }
    // over the wires: the current as moving dots (spaced 12 units, from x1,y1 towards x2,y2 when positive), violet DC or pale AC
    function drawAnimDots(wires = S.wires) {
      const ctx = getCtx();
      const d = cycle(); if (!d) return;
      wires.forEach(w => {
        const a = d.wires.get(w.id), id = w.id; if (!a) return;
        const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1); if (L < 1) return;
        const ux = (w.x2 - w.x1) / L, uy = (w.y2 - w.y1) / L, off = (((S.anim.off.get(id) || 0) % 12) + 12) % 12;
        const dc = a.mode === "dc", bright = Math.max(0.35, Math.min(1, (Math.log10(dc ? Math.abs(a.dc) : a.pk) + 6.5) / 5));
        ctx.fillStyle = dc ? `rgba(210,168,255,${bright.toFixed(2)})` : `rgba(255,247,194,${bright.toFixed(2)})`;
        ctx.beginPath();   // a wire's dots in one path
        for (let s = off; s <= L; s += 12) { const x = w.x1 + ux * s, y = w.y1 + uy * s; ctx.moveTo(x + 2.2, y); ctx.arc(x, y, 2.2, 0, Math.PI * 2); }
        ctx.fill();
      });
    }
    // the time line, top left of the sheet
    function drawAnimHud() {
      const ctx = getCtx();
      const P = powerOn(), d = !P && cycle(); if (!d && !P) return;
      const x = 10, y = 10, w = 250, h = 34, ph = S.anim.phase;
      ctx.fillStyle = "rgba(10,14,20,0.88)"; ctx.fillRect(x, y, w, h); ctx.strokeStyle = "#26344a"; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      ctx.font = "10px ui-monospace, monospace"; ctx.fillStyle = "#c9d1d9"; ctx.textAlign = "left";
      if (P) {
        // the power-on playback: its time line, or the run's progress
        const f = P.ok ? P.t / P.tStop : P.progress || 0;
        ctx.fillText(P.running ? `Power-on: simulating ${fmtEng(P.tStop, "s")}… ${Math.floor(f * 100)} %` : P.ok ? `Power-on · ${P.t.toFixed(2)} s of ${fmtEng(P.tStop, "s")}, real time` : "Power-on playback failed", x + 7, y + 13);
        ctx.fillStyle = "rgba(201,209,217,0.25)"; ctx.fillRect(x + 7, y + 21, w - 14, 5);
        ctx.fillStyle = P.ok ? "#ffd54f" : "#58a6ff"; ctx.fillRect(x + 7, y + 21, (w - 14) * f, 5);
        return;
      }
      ctx.fillText(`AC · ${fmtEng(d.f, "Hz")}, ${d.f > 0 && 1 / d.f >= REAL_S ? "real time" : `one cycle in ${animS()} s`} · ${Math.round(ph * 360)}°`, x + 7, y + 13);
      // one cycle of a sine, with the moment marked
      const sx = x + 7, sw = w - 14, sy = y + 24;
      ctx.strokeStyle = "rgba(201,209,217,0.5)"; ctx.beginPath();
      for (let i = 0; i <= 60; i++) { const px = sx + sw * i / 60, py = sy - 5 * Math.sin(2 * Math.PI * i / 60); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke(); ctx.fillStyle = "#ffd54f"; ctx.beginPath(); ctx.arc(sx + sw * ph, sy - 5 * Math.sin(2 * Math.PI * ph), 3, 0, Math.PI * 2); ctx.fill();
    }
    return { animData, changed, drawAnimDots, drawAnimHud, drawAnimTint, eyeLevel, relayOn, heaterLevel, lampLevel, ledLevel, meterReading, needleLevel, nixieLevel, vfdLevel, setAnim };
  };
})(window);
