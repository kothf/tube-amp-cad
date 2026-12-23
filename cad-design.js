/* AI ▾ → Design from a description: the model answers with a netlist (ai-design.js checks it and
   draws it), the CAD puts it on a new sheet and simulates it, and the Checks go back to the
   model for up to two revisions. Needs the user's AI key (cad-ai.js).
   The answer is drawn while it is written: each part goes on the sheet as soon as the model has
   finished writing it (a preview, not an undo step), with a bar over the sheet and Stop. Asking
   the assistant to draw something ("draw me a 2A3 amp") lands here too. */
(function (root) {
  "use strict";
  // cad: what this part of the CAD needs from cad-app.js; returns what cad-app.js uses of it
  function CadDesign(cad) {
    const { S, circuitIssues, placeDesign, previewDesign, endPreview, runSim, setStatus, whenSimulated, power, rf } = cad;
    const D = S.design = { busy: false, rounds: 2, live: false };
    const $ = id => document.getElementById(id);
    let ai = null;

    const SYSTEM = "You are an expert electronics designer, at home with vacuum-tube and transistor amplifiers, working inside Tube Amp CAD, a schematic editor with a circuit simulator. "
      + "The user describes a circuit (most often an amplifier or a stage of one; also supplies, op-amp circuits, timers and microcontroller projects); you design it as a netlist of the CAD's parts. The CAD draws it, simulates it and runs its Checks (each tube and transistor against its ratings, wiring problems), and may send the results back for a revision. "
      + "Design what a skilled builder would: proven topologies, bias points with margin inside the ratings, standard values. Keep it to what was asked; when the description leaves something open, choose sensibly and say so in the summary.\n\n";
    function system() {
      return SYSTEM + AiDesign.rules() + "\n\n# The part library (type: name. Pins. Values)\n" + AiCircuit.catalogue({ skip: ["rail", "offsheet", "netlabel", "bus", "ground"] })
        + "\nscope: Oscilloscope. Pins CH1 CH2 COM. Values: none needed."
        + "\n\n# Tubes in the library (name, kind, max anode voltage, max anode dissipation)\n" + AiCircuit.tubeList()
        + (root.AiSkill ? root.AiSkill.pack("design") : "")
        + (ai.tools() ? "\n\n" + ai.tools().testPrompt() + "\n\nThe first answer is always the design: the instruments work on a circuit that is drawn. Run them when the CAD has drawn your design and asks you to test or revise it." : "");
    }

    // the layout off the page's thread (sch-worker.js), one at a time; on the page where workers cannot run
    const W = { worker: null, seq: 0, wait: new Map(), failed: false };
    function layoutAsync(checked, opts) {
      const local = () => Promise.resolve(AiDesign.layout(checked, opts));
      if (W.failed || typeof Worker !== "function") return local();
      if (!W.worker) {
        try { W.worker = new Worker("sch-worker.js" + (root.location ? root.location.search : "")); }
        catch (e) { W.failed = true; return local(); }
        W.worker.onmessage = e => { const w = W.wait.get(e.data.id); if (!w) return; W.wait.delete(e.data.id); if (e.data.error) w.bad(new Error(e.data.error)); else w.ok(e.data.out); };
        W.worker.onerror = e => { if (e && e.preventDefault) e.preventDefault(); W.failed = true; const all = [...W.wait.values()]; W.wait.clear(); W.worker = null; all.forEach(w => w.retry()); };
      }
      const id = ++W.seq;
      // the learned drawings: the built-in ones and the user's own, which live in this page's storage
      const o = Object.assign({}, opts, { library: root.SchLearn ? root.SchLearn.library() : undefined });
      return new Promise((ok, bad) => {
        W.wait.set(id, { ok, bad, retry: () => local().then(ok, bad) });
        try { W.worker.postMessage({ id, checked, opts: o }); } catch (e) { W.wait.delete(id); local().then(ok, bad); }
      });
    }

    // drawing while the answer is written: the parts complete so far, laid out and shown on the
    // sheet a few times a second (only when a new part has arrived)
    const L = { text: "", n: -1, timer: 0, what: "", prev: null, drawing: false, gen: 0 };
    const bar = (text) => { const b = $("design-live"); if (!b) return; b.hidden = text === null; if (text !== null) $("design-live-text").textContent = text; };
    function live(what) {
      L.text = ""; L.n = -1; L.what = what; L.prev = null; clearTimeout(L.timer); L.timer = 0; L.gen++;
      bar(`${what}: waiting for the AI…`);
      return t => { L.text = t; if (!L.timer) L.timer = setTimeout(drawLive, 250); };
    }
    function drawLive() {
      L.timer = 0;
      if (!D.busy) return;
      // one drawing at a time: the next one starts when this one is on the sheet
      if (L.drawing) { L.timer = setTimeout(drawLive, 250); return; }
      const pd = AiDesign.partial(L.text), kb = (L.text.length / 1000).toFixed(1);
      if (pd.parts.length !== L.n) {
        L.n = pd.parts.length;
        let checked = null;
        try { checked = AiDesign.check({ parts: pd.parts, rails: pd.rails }); } catch (e) { checked = null; }
        if (checked && checked.parts.length) {
          // the parts drawn so far stay where they are; the new ones find their places
          const gen = L.gen; L.drawing = true;
          layoutAsync(checked, { title: pd.title || "AI design", prev: L.prev, effort: 0.3 })
            .then(out => { if (gen !== L.gen || !D.busy || D.placed) return; L.prev = out.places; previewDesign(out); D.live = true; })
            .catch(() => { /* the next part tries again */ })
            .finally(() => { L.drawing = false; });
        }
      }
      const text = L.n > 0 ? `${L.what}: drawing ${pd.title ? "“" + pd.title + "” · " : ""}${L.n} part${L.n === 1 ? "" : "s"} so far` : `${L.what}: the AI is writing (${kb} kB)…`;
      bar(text); ai.progress(text);
      setStatus("busy", text + "…");
    }
    function liveDone() { clearTimeout(L.timer); L.timer = 0; L.gen++; D.live = false; bar(null); }
    function stop() { ai.stop(); D.stopped = true; if (D.measuring) { if (power) power.stop(); if (rf) rf.stop(); } }

    // the answer: checked, and the problems sent back once for a corrected answer
    async function getDesign(msgs, what, judged) {
      const conv = async (w) => (await ai.converse({ system: system(), messages: msgs, maxTokens: 24000, what: w, live: live(w),
        next: "Go by these readings: run more if you need to, or answer with JSON as asked.", cut: "Answer with JSON as asked, from what you have.",
        onRun: label => { bar(`Design: testing the circuit (${label})…`); }, halted: () => D.stopped })).text;
      let text = await conv(what);
      // the design on the sheet passed the AI's own tests: { "ok": true, "summary" }, or the same design once more
      if (judged) {
        let v = null; try { v = root.AiClient.extractJson(text); } catch (e) { v = null; }
        const same = v && Array.isArray(v.parts) && JSON.stringify([v.parts, v.rails]) === JSON.stringify([judged.parts, judged.rails]);
        if (!v || same || (v.ok === true && !Array.isArray(v.parts))) { msgs.push({ role: "assistant", text }); return { ok: true, summary: v && !same && v.summary ? String(v.summary) : "" }; }
      }
      let { j, checked } = AiDesign.read(text);
      if (checked.problems.length) {
        msgs.push({ role: "assistant", text }, { role: "user", text: `The CAD could not use this as it is:\n${checked.problems.map(p => "- " + p).join("\n")}\n\nAnswer with the whole design again as JSON, corrected.` });
        ai.add({ kind: "note", text: `The design has ${checked.problems.length} problem${checked.problems.length === 1 ? "" : "s"} (${checked.problems.slice(0, 3).join("; ")}${checked.problems.length > 3 ? " …" : ""}): asking for a corrected one.` });
        text = await conv(`${what} · corrected`);
        ({ j, checked } = AiDesign.read(text));
      }
      msgs.push({ role: "assistant", text });
      if (checked.noJson) throw new Error(checked.problems[0].replace(/ Write the JSON.*| Answer with.*/, "") + " Try again, or pick a stronger model in AI settings.");
      if (!checked.parts.length) throw new Error("The answer has no parts the CAD knows.");
      if (checked.problems.length) ai.add({ kind: "note", text: `Still wrong in the answer, drawn without it (${checked.problems.length}): ${checked.problems.slice(0, 4).join("; ")}${checked.problems.length > 4 ? " …" : ""}` });
      return { j, checked };
    }
    // on the sheet (one undo step), simulated; the Checks after
    async function place(j, checked, out) {
      if (!out) {
        bar(`Design: laying out “${j.title || "AI design"}”, ${checked.parts.length} parts…`); setStatus("busy", "Design: laying out the drawing…");
        D.placed = true;
        try { out = await layoutAsync(checked, { title: j.title || "AI design" }); } finally { D.placed = false; }
      }
      if (D.stopped) throw Object.assign(new Error("stopped"), { quiet: true });
      liveDone();
      placeDesign(out);
      if (!S.sim.live) runSim("live");
      await whenSimulated();
      return { issues: circuitIssues(), out };
    }

    // ---- what the design was asked to do, measured: the power at a THD and the gain ----
    // j.targets: { power_w, thd_pct, gain_db } as the model read them off the request; null without any
    function targetsOf(j) {
      const t = j && j.targets; if (!t || typeof t !== "object") return null;
      const num = v => { const x = parseFloat(v); return isFinite(x) ? x : null; };
      const o = { power: num(t.power_w), thd: num(t.thd_pct), gain: num(t.gain_db), osc: num(t.osc_hz), oscNet: String(t.osc_net || "").trim(), am: num(t.am_pct), harm: num(t.harmonics_db) };
      if (typeof t.osc_hz === "string") o.osc = root.CadLib.parseEng(t.osc_hz);
      if (!(o.osc > 0)) o.osc = null;
      if (!(o.power > 0)) o.power = null;
      if (!(o.thd > 0 && o.thd <= 20)) o.thd = 5;
      return o.power !== null || o.gain !== null || o.osc !== null ? o : null;
    }
    // the Power tab's sweep on the design (its results stay in the tab): { lines, misses }
    // an RF circuit between two RF ports: its gain is S21 at the driven port's frequency (RF tab)
    async function measureRf(t, port) {
      const R = S.rf, o = R.opts, f = +port.params.freq || 100e6, keep = { from: o.from, to: o.to, points: o.points, test: o.test }, marker = R.marker;
      Object.assign(o, { from: String(f * 0.98), to: String(f * 1.02), points: 11, test: "sp" });
      bar("Design: measuring the gain (RF analysis)…"); setStatus("busy", "Design: measuring the gain…");
      D.measuring = true;
      let m = null;
      try {
        rf.run();
        const t0 = Date.now();
        while (R.job && !D.stopped && Date.now() - t0 < 120000) await new Promise(r => setTimeout(r, 100));
        if (R.job) rf.stop();
        R.marker = f; m = R.res && R.res.N > 1 ? rf.markerData() : null;
      } finally { D.measuring = false; Object.assign(o, keep); if (m) R.marker = marker; bar(null); }
      if (D.stopped) throw Object.assign(new Error("stopped"), { quiet: true });
      const fr = root.CadLib.fmtEng(f, "Hz"), g = m && m.s[1][0].db;
      if (!Number.isFinite(g)) return { lines: [`Gain not measured: ${R.error || "the RF analysis gave no S21"}.`.replace(/\.\.$/, ".")], misses: [] };
      return { lines: [`Gain: S21 is ${g.toFixed(1)} dB at ${fr} (asked for ${t.gain} dB); input match S11 ${m.s[0][0].db.toFixed(1)} dB${m.nf !== null && Number.isFinite(m.nf) ? `, noise figure ${(+m.nf).toFixed(1)} dB` : ""}.`],
        misses: Math.abs(g - t.gain) > 3 ? [`The gain (S21) is ${g.toFixed(1)} dB at ${fr}, not the ${t.gain} dB asked for.`] : [] };
    }
    // a circuit that makes its own signal, run over time (the oscillator instrument): does it start, and how it runs
    async function measureOsc(t, j) {
      // the net by a pin on it: the drawing need not write its name
      const u = t.oscNet.toUpperCase(), on = (j.parts || []).flatMap(p => Object.entries(p.pins || {}).filter(([, n]) => String(n).trim().toUpperCase() === u).map(([k]) => [p, k])).find(([p]) => !/^scope$/i.test(p.type) && S.comps.some(c => c.label === p.ref));
      const r = await ai.runTool({ name: "oscillator", args: Object.assign({ hz: t.osc }, on ? { net: `${on[0].ref}.${on[1]}` } : u ? { net: t.oscNet } : {}) });
      if (D.stopped) throw Object.assign(new Error("stopped"), { quiet: true });
      const text = String(r.text).split("\n"), m = r.osc, f = v => root.CadLib.fmtEng(v, "Hz"), misses = [];
      if (u) text[0] = text[0].replace(/^\S+/, t.oscNet);
      if (!m) return { lines: [`Oscillation not measured: ${text[0]}`], misses };
      if (!m.runs) misses.push(text[0]);
      else {
        if (Math.abs(m.f / t.osc - 1) > 0.1) misses.push(`It oscillates at ${f(m.f)}, not the ${f(t.osc)} aimed at.`);
        if (t.am !== null && t.am > 0 && m.depth !== undefined && Math.abs(m.depth - t.am) > Math.max(10, 0.3 * t.am)) misses.push(`The modulation depth is ${m.depth.toFixed(0)} %, not the ${t.am} % aimed at.`);
        if (t.harm !== null && m.harm) { const w = m.harm.reduce((a, v, i) => (v > m.harm[a] ? i : a), 0); if (-m.harm[w] < t.harm - 1) misses.push(`The harmonic at ${w + 2} times the frequency is only ${(-m.harm[w]).toFixed(0)} dB below the fundamental, not the ${t.harm} dB aimed at.`); }
      }
      return { lines: text, misses };
    }
    async function measure(t, j) {
      if (!t) return null;
      if (t.osc === null) return measureAmp(t);
      const a = await measureOsc(t, j), b = t.power !== null || t.gain !== null ? await measureAmp(t) : null;
      return b ? { lines: a.lines.concat(b.lines), misses: a.misses.concat(b.misses) } : a;
    }
    async function measureAmp(t) {
      const ports = S.comps.filter(c => c.type === "rfport"), p1 = ports.find(c => +c.params.n === 1);
      if (rf && p1 && ports.length > 1 && t.gain !== null && t.power === null) return measureRf(t, p1);
      if (!power) return null;
      const outs = power.outputs(), spk = outs.find(x => x.unit === "W"), ch2 = outs.find(x => / CH2$/.test(x.label));
      const out = t.power !== null ? spk : (spk || ch2);
      if (!out) return { lines: [`Not measured: ${t.power !== null ? "no speaker or load box to measure the power in" : "no speaker or scope channel 2 on the output"}.`], misses: [] };
      const P = S.power, o = P.opts, keep = { out: o.out, lo: o.lo, hi: o.hi, steps: o.steps };
      Object.assign(o, { out: out.id, lo: -20, hi: 30, steps: 17 });
      bar("Design: measuring the power and gain (Power tab)…"); setStatus("busy", "Design: measuring the power and gain…");
      D.measuring = true;
      try {
        power.run();
        const t0 = Date.now();
        while (P.job && !D.stopped && Date.now() - t0 < 180000) await new Promise(r => setTimeout(r, 200));
        if (P.job) power.stop();
      } finally { D.measuring = false; Object.assign(o, keep); bar(null); }
      if (D.stopped) throw Object.assign(new Error("stopped"), { quiet: true });
      const pts = (P.points || []).filter(q => q.out > 0 && q.thd > 0), lines = [], misses = [];
      if (!pts.length) return { lines: [`Not measured: ${P.error || "no level of the sweep settled"}.`.replace(/\.\.$/, ".")], misses };
      const f = (v, u) => root.CadLib.fmtEng(v, u);
      if (t.power !== null && P.unit === "W") {
        const c = root.CadPower.crossing(P.points, t.thd), top = pts[pts.length - 1];
        if (c) {
          lines.push(`Power: ${f(c.out, "W")} at ${t.thd} % THD into ${out.label} (asked for ${f(t.power, "W")}).`);
          if (c.out < 0.85 * t.power) misses.push(`The output power is ${f(c.out, "W")} at ${t.thd} % THD, short of the ${f(t.power, "W")} asked for.`);
        } else if (pts[0].thd >= t.thd) {
          lines.push(`Power: already past ${t.thd} % THD at the lowest level (${f(pts[0].out, "W")}, ${pts[0].thd.toFixed(1)} % THD) (asked for ${f(t.power, "W")}).`);
          misses.push(`The output is already distorted (${pts[0].thd.toFixed(1)} % THD at ${f(pts[0].out, "W")}): far short of ${f(t.power, "W")} at ${t.thd} % THD.`);
        } else lines.push(`Power: still under ${t.thd} % THD at ${f(top.out, "W")}, the sweep's top, 30 dB over the generator's level (asked for ${f(t.power, "W")}).`);
        if (!c && top.out < 0.85 * t.power && pts[0].thd < t.thd) misses.push(`The output power reaches only ${f(top.out, "W")} with the generator 30 dB over its level, short of ${f(t.power, "W")}: more gain is needed, or the generator's level is far too low.`);
      }
      if (t.gain !== null && P.vin > 0) {
        const at0 = pts.reduce((a, q) => (Math.abs(q.db) < Math.abs(a.db) ? q : a));
        const g = 20 * Math.log10(at0.vrms / (P.vin * Math.pow(10, at0.db / 20)));
        lines.push(`Gain: ${g.toFixed(1)} dB from the generator to ${out.label} (asked for ${t.gain} dB).`);
        if (Math.abs(g - t.gain) > 3) misses.push(`The gain is ${g.toFixed(1)} dB, not the ${t.gain} dB asked for.`);
      }
      return { lines, misses };
    }

    // opts.edit: a change to the circuit on the sheet (the assistant was asked for one): the sheet's
    // circuit goes with the request and the answer is the whole circuit with the change
    async function design(text, rounds, opts) {
      opts = opts || {};
      text = String(text || "").trim();
      if (!text || D.busy || !ai) return;
      ai.show();
      if (S.comps.some(c => c.type !== "frame") && !confirm(opts.edit ? "Redraw the circuit with this change?\n\n" + text + "\n\nThe AI draws the whole circuit again on a new sheet. Ctrl+Z brings back the circuit you have now." : "Design a new circuit?\n\nIt replaces the circuit on the sheet. Ctrl+Z brings the circuit back.")) { ai.add({ kind: "note", text: "Not drawn: the circuit on the sheet is kept." }); return; }
      D.busy = true; D.stopped = false;
      if (opts.asked === undefined) ai.add({ kind: "user", text: `Design: ${text}`, prompt: `Design: ${text}` });
      const msgs = [{ role: "user", text: opts.edit ? `The circuit on the sheet now, each part with its values as key=value:\n${ai.describe(true)}\n\nDraw it again with this change, keeping everything else as it is:\n${text}` : `Design this:\n${text}` }];
      try {
        let { j, checked } = await getDesign(msgs, "Design");
        ai.add({ kind: "note", text: `**${j.title || "Design"}**: ${checked.parts.length} parts. Drawing and simulating…` });
        // a round: drawn, simulated, the Checks, and what was asked for measured; the best round is kept
        const rate = async (j, checked) => {
          const p = await place(j, checked), t = targetsOf(j), m = t ? await measure(t, j) : null;
          return { j, checked, out: p.out, issues: p.issues, m, misses: m ? m.misses : [] };
        };
        const score = r => r.issues.length + r.misses.length;
        let cur = await rate(j, checked), best = cur, round = 0, tested = "";
        // sent back for a revision while something is wrong; and once nothing is, tested by the AI with the app's
        // instruments, which may lead to one revision more
        const tests = rounds > 0 && !!ai.tools();
        while (score(cur) ? round < rounds : tests && round <= rounds) {
          const bad = score(cur) > 0;
          const what = [cur.issues.length ? `${cur.issues.length} problem${cur.issues.length === 1 ? "" : "s"} in the Checks` : "", cur.misses.length ? `${cur.misses.length} target${cur.misses.length === 1 ? "" : "s"} missed` : ""].filter(Boolean).join(" and ");
          const lines = cur.m ? "\n" + cur.m.lines.map(l => "- " + l).join("\n") : "";
          ai.add({ kind: "note", text: bad ? `Round ${round + 1}: ${what}, sent back for a revision.${lines}` : `Drawn, and the Checks are clear. The AI now tests it with the instruments.${lines}` });
          const seen = `The CAD drew and simulated your design. What it measured:\n${ai.describe(false)}${cur.m ? "\n\nMeasured against what was asked:\n" + cur.m.lines.map(l => "- " + l).join("\n") : ""}\n\n${cur.issues.length ? "The Checks still list:\n" + cur.issues.map(i => "- " + i).join("\n") : "The Checks are clear."}`;
          msgs.push({ role: "user", text: seen + (bad
            ? `${cur.misses.length ? "\n\nWhat was asked for is missed:\n" + cur.misses.map(i => "- " + i).join("\n") : ""}\n\nRevise the design to cure this${tests ? " (run instruments on it first when they would show the cause)" : ""}. Answer with the whole design again as JSON, targets included.`
            : `\n\nBefore the user gets it, test it: run the instruments that show whether it does what was asked, unless the figures above already do. If a reading is not right, answer with the whole design again as JSON, corrected. If the circuit does its job, answer with {"ok": true, "summary": "what the circuit is and the key figures, as measured"} (the user reads this summary instead of your first one; name any limit the readings show).`) });
          const g = await getDesign(msgs, bad ? `Design · revision ${round + 1}` : "Design · test", bad ? null : cur.j);
          if (g.ok) { tested = g.summary || cur.j.summary || ""; break; }
          round++;
          ({ j, checked } = g);
          if (!bad) ai.add({ kind: "note", text: "The AI's tests led to a change: the design is drawn again." });
          cur = await rate(j, checked);
          if (score(cur) <= score(best)) best = cur;
        }
        // a revision that made it worse: the best round goes back on the sheet (one more undo step)
        let kept = "";
        if (best !== cur) {
          await place(best.j, best.checked, best.out);
          kept = `The last revision came out worse (${score(cur)} problems and missed targets against ${score(best)}), so the better round is back on the sheet.`;
        }
        ({ j, checked } = best);
        const issues = best.issues, misses = best.misses;
        const meas = best.m ? `\n\n**Measured**${/^Gain(: S21| not measured)/.test(best.m.lines[0]) || /oscillat|follows/i.test(best.m.lines[0]) ? "" : " (Power tab)"}:\n${best.m.lines.map(l => "- " + l).join("\n")}` : "";
        ai.add({ kind: "answer", text: `## ${j.title || "Design"}\n${tested || j.summary || ""}${meas}\n\n` + (issues.length ? `The Checks still list ${issues.length} problem${issues.length === 1 ? "" : "s"}${round ? ` after ${round} revision${round === 1 ? "" : "s"}` : ""}:\n${issues.map(i => "- " + i).join("\n")}\n\n**Fix the checks** or Auto-tune can take it from here.` : `Simulated: the Checks find no problems${round ? ` (after ${round} revision${round === 1 ? "" : "s"})` : ""}.`)
          + (misses.length ? `\n\nStill short of what was asked:\n${misses.map(i => "- " + i).join("\n")}` : "")
          + (kept ? `\n\n${kept}` : "")
          + "\n\nThe drawing is a starting point: parts are joined by wires in signal order, with supplies as rail symbols, one ground line and labels only for far connections. Read the operating points before you build it." });
        ai.add({ kind: "note", text: round ? `Ctrl+Z steps back through the versions to the circuit you had before.` : "Ctrl+Z brings back the circuit you had before." });
        setStatus(issues.length || misses.length ? "warn" : "ok", `Design: ${j.title || ""} · ${checked.parts.length} parts · ${issues.length ? issues.length + " problems in the Checks" : "no problems in the Checks"}${misses.length ? ` · ${misses.length} target${misses.length === 1 ? "" : "s"} missed` : ""}`);
      } catch (e) {
        // stopped or failed while drawing: the sheet goes back to the circuit it had (the last round drawn, in a revision)
        if (D.live) { endPreview(); ai.add({ kind: "note", text: "The sheet is back as it was before the AI started drawing." }); }
        ai.fail(e);
      }
      finally { liveDone(); D.busy = false; ai.render(); }
    }

    // the dialog: a description, examples to start from, how many revisions
    const EXAMPLES = ["A single-ended EL84 amplifier, about 4 W into 8 Ω, with a 12AX7 driver and 300 V B+",
      "A two-stage 12AX7 preamp with a gain of about 30 dB for a 10 kΩ load",
      "A push-pull 2×EL34 amplifier, 30 W into 8 Ω, with an ECC83 long-tailed-pair phase splitter",
      "A 6N1P line stage with a cathode follower output, gain about 10",
      "A 555 astable that flashes an LED about twice a second from 9 V"];
    function open() {
      const m = $("design-modal"); if (!m) return;
      m.hidden = false;
      $("design-chips").innerHTML = EXAMPLES.map(t => `<button class="btn ai-chip" type="button">${AiCircuit.esc(t)}</button>`).join("");
      setTimeout(() => $("design-text").focus(), 0);
    }
    function go() {
      const t = $("design-text").value; if (!t.trim()) { $("design-text").focus(); return; }
      $("design-modal").hidden = true;
      design(t, $("design-revise").checked ? D.rounds : 0);
    }
    function init(aiApi) {
      ai = aiApi;
      ai.setDrawer((text, o) => design(text, D.rounds, o));
      const bind = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
      bind("menu-ai-design", open); bind("btn-ai-design", open);
      bind("btn-design-go", go); bind("btn-design-cancel", () => { $("design-modal").hidden = true; });
      bind("btn-design-stop", stop);
      const chips = $("design-chips"); if (chips) chips.addEventListener("click", e => { const b = e.target.closest(".ai-chip"); if (b) { $("design-text").value = b.textContent; $("design-text").focus(); } });
      const m = $("design-modal"); if (m) m.addEventListener("keydown", e => { if (e.key === "Escape") m.hidden = true; else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); });
    }
    // for Schematic from a picture: the same live drawing, layout off the page's thread, bar and Stop
    const drawing = {
      begin: () => { if (D.busy) return false; D.busy = true; D.stopped = false; return true; },
      live, layout: layoutAsync,
      // the final drawing goes on the sheet: no live drawing may land over it
      final: async (checked, opts) => { D.placed = true; try { return await layoutAsync(checked, opts); } finally { D.placed = false; } },
      end: failed => { if (failed && D.live) endPreview(); const was = D.live; liveDone(); D.busy = false; return was; }
    };
    return { init, open, design, system, stop, drawing };
  }
  root.CadDesign = CadDesign;
})(window);
