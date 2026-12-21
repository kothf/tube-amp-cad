/* File ▾ → Build report (PDF): one document for a finished design, made from the app's own results
   (no AI, the same circuit and results give the same pages): a summary with the Checks, the power,
   the signal at each scope channel (level and THD) and its frequency response (with a small Bode
   chart), each tube's and transistor's operating point, every part's load against its rating (the
   BOM's Load column), then the schematic sheets and the bill of materials. Black on white, Courier,
   as the other PDF exports (pdf-export.js). The text is English: the standard PDF fonts carry no
   Cyrillic. */
(function (root) {
  "use strict";
  function CadReport(cad) {
    const { S, LIB, VERSION, baseName, bomData, circuitIssues, desig, drawSheet, fmtEng, frames, harmonics, partStress, powerTotals, runAC,
      scopeChannels, setStatus, signalFreq, tubeData, tubeLimits, whenSimulated } = cad;
    const W = 595, H = 842, M = 40, FS = 8, ADV = 0.6, INK = "#e6edf3";   // A4 portrait, points; light colours print black

    // --- what goes in it ----------------------------------------------------------------------
    const nameOf = c => desig(c) || c.label || c.id;
    const valueOf = c => { try { return String((LIB[c.type].value && LIB[c.type].value(c)) || ""); } catch (e) { return ""; } };
    const pct = v => (v === null || !isFinite(v) ? "" : Math.round(v * 100) + " %");
    const dbOf = (re, im) => 20 * Math.log10(Math.max(Math.hypot(re, im), 1e-15));
    // the frequency response of one probe: gain at 1 kHz, the -3 dB points, 20 Hz and 20 kHz relative to 1 kHz, the peak
    function response(f, re, im) {
      const db = f.map((_, k) => dbOf(re[k], im[k]));
      let k1 = 0; f.forEach((x, k) => { if (Math.abs(Math.log(x / 1000)) < Math.abs(Math.log(f[k1] / 1000))) k1 = k; });
      const at = x => { let k = 1; while (k < f.length - 1 && f[k] < x) k++; const t = Math.log(x / f[k - 1]) / Math.log(f[k] / f[k - 1]); return db[k - 1] + Math.max(0, Math.min(1, t)) * (db[k] - db[k - 1]); };
      const corner = dir => { const lim = db[k1] - 3; for (let k = k1; k + dir >= 0 && k + dir < f.length; k += dir) { const j = k + dir; if (db[j] < lim) { const t = (db[k] - lim) / (db[k] - db[j]); return f[k] * Math.pow(f[j] / f[k], t); } } return null; };
      let kp = 0; db.forEach((v, k) => { if (v > db[kp]) kp = k; });
      return { db, g1k: db[k1], lo: corner(-1), hi: corner(1), r20: at(20) - db[k1], r20k: at(20000) - db[k1], peak: db[kp] - db[k1] > 0.5 ? { db: db[kp] - db[k1], f: f[kp] } : null };
    }
    // the frequency response from each signal generator in turn (the others quiet), waiting for each
    // run (a minute at most); each scope channel then takes the generator that drives it most at 1 kHz,
    // so a stereo amplifier's channels each get their own input. null without a generator or a scope.
    async function acNow() {
      const gens = S.comps.filter(c => c.type === "siggen");
      if (!gens.length || !S.comps.some(c => c.type === "scope")) return null;
      const runs = [];
      for (const g of gens) {
        runAC(g.id);
        for (let k = 0; k < 600 && S.ac.job; k++) await new Promise(r => setTimeout(r, 100));
        const m = S.ac.msg; if (m && m.ok && m.freqs && m.freqs.length) runs.push(m);
      }
      return runs.length ? runs : null;
    }
    // the run that drives one scope channel most at 1 kHz: { freqs, re, im, gen }
    function bestRun(runs, id, k) {
      let best = null;
      (runs || []).forEach(m => {
        const s = (m.scopes || []).find(x => x.id === id), p = s && s[k]; if (!p) return;
        let k1 = 0; m.freqs.forEach((x, j) => { if (Math.abs(Math.log(x / 1000)) < Math.abs(Math.log(m.freqs[k1] / 1000))) k1 = j; });
        const g = Math.hypot(p.re[k1], p.im[k1]);
        if (!best || g > best.g) best = { g, freqs: m.freqs, re: p.re, im: p.im, gen: (m.gens.find(x => x.id === m.gen) || {}).label || "" };
      });
      return best;
    }
    function collect(ac) {
      const issues = circuitIssues(), totals = powerTotals(), f0 = signalFreq(), r = S.sim.result;
      const parts = S.comps.filter(c => LIB[c.type] && !["frame", "note", "ground", "junction", "bus", "netlabel", "offsheet", "hport", "rail"].includes(c.type));
      // each scope channel: AC level, DC, THD (H2…H10 of the signal frequency over the whole-period capture)
      const signal = [];
      S.comps.filter(c => c.type === "scope").forEach(c => {
        const ch = scopeChannels(c); if (!ch) return;
        ["ch1", "ch2"].forEach(k => {
          const a = ch[k]; if (!a || !a.length) return;
          let mean = 0; for (const v of a) mean += v; mean /= a.length;
          let q = 0, mn = Infinity, mx = -Infinity; for (const v of a) { q += (v - mean) ** 2; mn = Math.min(mn, v); mx = Math.max(mx, v); }
          let thd = null;
          if (f0 && r.tran && mx - mn > 1e-4) { const h = harmonics(a, f0, r.tran.dt, 10); thd = 100 * Math.sqrt(h.slice(1).reduce((s, v) => s + v * v, 0)) / Math.max(h[0], 1e-15); }
          const run = bestRun(ac, c.id, k), fr = run ? Object.assign(response(run.freqs, run.re, run.im), { gen: run.gen, freqs: run.freqs }) : null;
          signal.push({ name: `${nameOf(c)} ${k.toUpperCase()}`, rms: Math.sqrt(q / a.length), pp: mx - mn, dc: mean, thd, fr });
        });
      });
      const tubes = S.comps.filter(c => c.type === "tube").map(c => {
        const d = tubeData(c); if (!d || !d.dc || d.kind === "rectifier") return null;
        const pa = d.metrics ? d.metrics.pAvg : d.dc.vak * d.dc.ia;
        const worst = tubeLimits(c).reduce((w, o) => (o.share > (w ? w.share : 0) ? o : w), null);
        return { name: nameOf(c), tube: c.params.tube, va: d.dc.vak, ia: d.dc.ia, vgk: d.dc.vgk, pa, paMax: d.paMax, gain: d.metrics && d.metrics.gain, thd: d.metrics && d.metrics.thd, worst };
      }).filter(Boolean);
      const semis = S.comps.filter(c => root.CadLib.isTransistor(c.type)).map(c => {
        const d = r && (r.dc.devices[c.id] || {}).main, m = root.CadLib.semiTable(c.type)[c.params.model]; if (!d) return null;
        const bip = !root.CadLib.isFet(c.type), v = Math.abs(d.vce !== undefined ? d.vce : d.vds), i = Math.abs(bip ? d.ic : d.id);
        return { name: nameOf(c), model: c.params.model || "", bip, v, i, pd: d.pd, pShare: m && m.p ? d.pd / m.p : null, vShare: m && m.v ? v / m.v : null };
      }).filter(Boolean);
      const loads = parts.map(c => { let s = null; try { s = partStress(c); } catch (e) { /* no reading for this part */ } return s && s.text ? { name: nameOf(c), value: valueOf(c), text: s.text, warn: !!s.warn, note: s.note || "" } : null; }).filter(Boolean)
        .sort((a, b) => (b.warn - a.warn) || a.name.localeCompare(b.name, "en", { numeric: true }));
      return { issues, totals, f0, parts, signal, tubes, semis, loads, ac };
    }

    // --- laying out text pages --------------------------------------------------------------------
    // ops per page: ["t", x, y, text, size, bold] | ["l", x1, y1, x2, y2, width] | ["chart", x, y, w, h, series]
    function layout(D, meta) {
      const pages = [[]], bottom = H - M - 16;
      let y = M + 10;
      const pg = () => pages[pages.length - 1];
      const room = h => { if (y + h > bottom) { pages.push([]); y = M + 10; } };
      const maxChars = (size, width) => Math.floor(width / (size * ADV));
      const wrap = (s, n) => { const out = []; let cur = ""; String(s).split(/(?<=\s)/).forEach(w => { if ((cur + w).trimEnd().length > n && cur) { out.push(cur.trimEnd()); cur = w.trimStart(); } else cur += w; while (cur.length > n) { out.push(cur.slice(0, n)); cur = cur.slice(n); } }); if (cur.trim() || !out.length) out.push(cur.trimEnd()); return out; };
      const text = (s, o = {}) => { const size = o.size || FS, x = M + (o.indent || 0); wrap(s, maxChars(size, W - M - x)).forEach(line => { room(size * 1.4); pg().push(["t", x, y + size, line, size, !!o.bold]); y += size * 1.4; }); };
      const gap = h => { y += h; };
      const heading = s => { room(40); gap(6); pg().push(["t", M, y + 11, s.toUpperCase(), 11, true]); y += 16; pg().push(["l", M, y, W - M, y, 0.8]); y += 5; };
      // a table: columns { title, w (characters), right }, rows of cells; wraps cells, repeats the header after a page break
      const table = (cols, rows) => {
        const size = 7.5, lh = size * 1.35, xs = []; cols.reduce((x, c, i) => { xs[i] = x; return x + (c.w + 2) * size * ADV; }, M);
        const head = () => { room(lh * 2); cols.forEach((c, i) => pg().push(["t", c.right ? xs[i] + c.w * size * ADV : xs[i], y + size, c.title, size, true, c.right])); y += lh; pg().push(["l", M, y + 1, W - M, y + 1, 0.5]); y += 3; };
        const titled = cols.some(c => c.title);
        if (titled) head();
        rows.forEach(r => {
          const cells = r.map((v, i) => wrap(v === null || v === undefined ? "" : v, cols[i].w)), h = Math.max(...cells.map(c => c.length)) * lh;
          if (y + h > bottom) { pages.push([]); y = M + 10; if (titled) head(); }
          cells.forEach((lines, i) => lines.forEach((t, k) => pg().push(["t", cols[i].right ? xs[i] + cols[i].w * size * ADV : xs[i], y + size + k * lh, t, size, false, cols[i].right])));
          y += h + 1;
        });
      };
      // title block
      pg().push(["t", M, y + 16, "BUILD REPORT", 16, true]); y += 24;
      text(meta.title || meta.file, { size: 11, bold: true });
      text(`File: ${meta.file} · ${meta.date} · Tube Amp CAD ${meta.version}`);
      text(`${D.parts.length} parts on ${Math.max(1, frames().length)} sheet${frames().length > 1 ? "s" : ""}${D.f0 ? ` · signal ${fmtEng(D.f0, "Hz")}` : ""}. Values from the app's own simulation of the circuit as saved; the schematic and the bill of materials follow these pages.`);
      heading("Checks");
      if (!D.issues.length) text("No problems found: every part within its ratings, every pin connected.");
      else D.issues.forEach(s => text("! " + s, { indent: 0 }));
      const t = D.totals;
      if (t) {
        heading("Power");
        const rows = [];
        if (t.out > 0) rows.push(["Output (speakers, loads)", fmtEng(t.out, "W", 2)]);
        if (t.tubes > 0) rows.push(["Tubes, anode and screen", fmtEng(t.tubes, "W", 2)]);
        if (t.semi > 0) rows.push(["Transistors", fmtEng(t.semi, "W", 2)]);
        if (t.ics > 0) rows.push(["ICs and regulators", fmtEng(t.ics, "W", 2)]);
        if (t.res > 0) rows.push(["Resistors", fmtEng(t.res, "W", 2)]);
        if (t.haveSup) rows.push(["From the DC supplies", fmtEng(t.sup, "W", 2)]);
        if (t.out > 0 && t.haveSup && t.sup > 0) rows.push(["Efficiency (output / supplies)", (100 * t.out / t.sup).toFixed(1) + " %"]);
        if (rows.length) table([{ title: "", w: 36 }, { title: "", w: 14, right: true }], rows); else text("No power figures: the circuit has no supply or load with a reading.");
      }
      if (D.signal.length) {
        heading("Signal at the scope channels");
        table([{ title: "Channel", w: 14 }, { title: "AC rms", w: 10, right: true }, { title: "p-p", w: 10, right: true }, { title: "DC", w: 10, right: true }, { title: `THD${D.f0 ? " @ " + fmtEng(D.f0, "Hz") : ""}`, w: 14, right: true }],
          D.signal.map(s => [s.name, fmtEng(s.rms, "V"), fmtEng(s.pp, "V"), fmtEng(s.dc, "V"), s.thd === null ? "" : s.thd < 0.001 ? "<0.001 %" : s.thd.toFixed(s.thd < 1 ? 3 : 2) + " %"]));
        const fr = D.signal.filter(s => s.fr);
        if (fr.length) {
          heading("Frequency response (small signal, 1 V from the generator)");
          table([{ title: "Channel", w: 12 }, { title: "From", w: 5 }, { title: "at 1 kHz", w: 9, right: true }, { title: "-3 dB low", w: 9, right: true }, { title: "-3 dB high", w: 10, right: true }, { title: "20 Hz", w: 7, right: true }, { title: "20 kHz", w: 7, right: true }, { title: "Peak", w: 17 }],
            fr.map(s => [s.name, s.fr.gen, s.fr.g1k.toFixed(1) + " dB", s.fr.lo ? fmtEng(s.fr.lo, "Hz") : "below " + fmtEng(s.fr.freqs[0], "Hz"), s.fr.hi ? fmtEng(s.fr.hi, "Hz") : "above " + fmtEng(s.fr.freqs[s.fr.freqs.length - 1], "Hz"),
              (s.fr.r20 >= 0 ? "+" : "") + s.fr.r20.toFixed(2), (s.fr.r20k >= 0 ? "+" : "") + s.fr.r20k.toFixed(2), s.fr.peak ? `+${s.fr.peak.db.toFixed(1)} dB @ ${fmtEng(s.fr.peak.f, "Hz")}` : "none"]));
          room(170); gap(6);
          pg().push(["chart", M, y, W - 2 * M, 150, { f: fr[0].fr.freqs, series: fr.map(s => ({ name: s.name, db: s.fr.db })) }]); y += 162;
        }
      }
      if (D.tubes.length) {
        heading("Tubes: operating point");
        table([{ title: "Tube", w: 7 }, { title: "Type", w: 9 }, { title: "Va", w: 7, right: true }, { title: "Ia", w: 8, right: true }, { title: "Vgk", w: 7, right: true }, { title: "Pa (of max)", w: 17, right: true }, { title: "Gain", w: 5, right: true }, { title: "THD", w: 7, right: true }, { title: "Closest other limit", w: 22 }],
          D.tubes.map(d => [d.name, d.tube, fmtEng(d.va, "V"), fmtEng(d.ia, "A"), d.vgk === undefined || d.vgk === null ? "" : fmtEng(d.vgk, "V"), `${fmtEng(d.pa, "W", 2)} (${pct(d.pa / d.paMax)})`, d.gain ? d.gain.toFixed(1) : "", d.thd === null || d.thd === undefined ? "" : d.thd.toFixed(2) + " %", d.worst ? `${d.worst.label} ${d.worst.value}, ${pct(d.worst.share)} of ${d.worst.lim}` : ""]));
      }
      if (D.semis.length) {
        heading("Transistors: operating point");
        table([{ title: "Part", w: 7 }, { title: "Model", w: 12 }, { title: "Vce / Vds", w: 10, right: true }, { title: "Ic / Id", w: 10, right: true }, { title: "Dissipation", w: 11, right: true }, { title: "of max P", w: 8, right: true }, { title: "of max V", w: 8, right: true }],
          D.semis.map(d => [d.name, d.model, fmtEng(d.v, "V"), fmtEng(d.i, "A"), fmtEng(d.pd, "W", 2), pct(d.pShare), pct(d.vShare)]));
      }
      if (D.loads.length) {
        heading("Every part against its ratings");
        text("Each part's load as the bill of materials' Load column gives it; '!' marks one over its rating or over the usual margin.", { size: 7 });
        table([{ title: "", w: 1 }, { title: "Part", w: 7 }, { title: "Value", w: 16 }, { title: "Load", w: 44 }], D.loads.map(l => [l.warn ? "!" : "", l.name, l.value, l.text + (l.warn && l.note ? ` (${l.note})` : "")]));
      }
      return pages;
    }
    // draw one text page's ops
    function drawPage(pc, ops, i, n) {
      pc.fillStyle = INK; pc.strokeStyle = INK; pc.textBaseline = "alphabetic";
      ops.forEach(o => {
        if (o[0] === "t") { pc.font = `${o[5] ? "bold " : ""}${o[4]}px monospace`; pc.textAlign = o[6] ? "right" : "left"; pc.fillText(o[3], o[1], o[2]); }
        else if (o[0] === "l") { pc.lineWidth = o[5]; pc.beginPath(); pc.moveTo(o[1], o[2]); pc.lineTo(o[3], o[4]); pc.stroke(); }
        else if (o[0] === "chart") chart(pc, o[1], o[2], o[3], o[4], o[5]);
      });
      pc.textAlign = "right"; pc.font = "7px monospace"; pc.fillText(`Build report · page ${i + 1} of ${n}`, W - M, H - M + 8); pc.textAlign = "left";
    }
    // gain against log frequency, each channel its own dash
    function chart(pc, x, y, w, h, d) {
      const f = d.f, lf = Math.log10, fa = f[0], fb = f[f.length - 1];
      let mx = -Infinity, mn = Infinity; d.series.forEach(s => s.db.forEach(v => { mx = Math.max(mx, v); mn = Math.min(mn, v); }));
      const top = Math.ceil((mx + 3) / 10) * 10, bot = Math.max(Math.floor((mn - 3) / 10) * 10, top - 60);
      const X = v => x + 34 + (lf(v) - lf(fa)) / (lf(fb) - lf(fa)) * (w - 40), Y = v => y + (top - Math.max(bot, Math.min(top, v))) / (top - bot) * (h - 14);
      pc.lineWidth = 0.25; pc.font = "6px monospace";
      for (let e = Math.ceil(lf(fa)); e <= Math.floor(lf(fb)); e++) { const v = Math.pow(10, e); pc.beginPath(); pc.moveTo(X(v), y); pc.lineTo(X(v), y + h - 14); pc.stroke(); pc.textAlign = "center"; pc.fillText(fmtEng(v, "Hz"), X(v), y + h - 6); }
      for (let g = bot; g <= top; g += 10) { pc.beginPath(); pc.moveTo(x + 34, Y(g)); pc.lineTo(x + w - 6, Y(g)); pc.stroke(); pc.textAlign = "right"; pc.fillText(g + " dB", x + 30, Y(g) + 2); }
      pc.textAlign = "left";
      const dashes = [[], [4, 2], [1, 2], [6, 2, 1, 2]];
      d.series.forEach((s, i) => {
        pc.lineWidth = 1; pc.setLineDash(dashes[i % 4]); pc.beginPath();
        f.forEach((v, k) => (k ? pc.lineTo(X(v), Y(s.db[k])) : pc.moveTo(X(v), Y(s.db[k]))));
        pc.stroke();
        pc.beginPath(); pc.moveTo(x + w - 110, y + 6 + i * 8); pc.lineTo(x + w - 92, y + 6 + i * 8); pc.stroke();
        pc.setLineDash([]); pc.fillText(s.name, x + w - 88, y + 8 + i * 8);
      });
      pc.setLineDash([]);
    }

    // --- the document ---------------------------------------------------------------------------
    async function build() {
      if (!S.comps.some(c => LIB[c.type] && !["frame", "note"].includes(c.type))) { setStatus("warn", "Nothing to report: the sheet is empty"); return null; }
      setStatus("idle", "Build report: simulating…");
      await whenSimulated();
      if (!S.sim.result) { setStatus("bad", "Build report: the circuit does not simulate (" + (S.sim.error || "no result") + ")"); return null; }
      setStatus("idle", "Build report: frequency response…");
      const ac = await acNow();
      const f = frames()[0], file = baseName(), version = (VERSION.match(/[?&]v=([^&]+)/) || [])[1] || "dev";
      const d = new Date(), date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const D = collect(ac), meta = { title: f && f.params.title, file, date, version };
      const textPages = layout(D, meta);
      // the schematic sheets, each at its own paper size (as Save as PDF), then the BOM pages
      const MMU = root.CadLib.MM, k = 72 / 25.4 / MMU, sheets = frames().map(fr => { const g = root.CadLib.sheetGeom(fr); return { widthPt: g.W * k, heightPt: g.H * k, k, ox: fr.x, oy: fr.y, frame: fr }; });
      let bom = null; try { bom = root.BomLib.pdfPages(bomData()); } catch (e) { /* no BOM */ }
      const pages = textPages.map(() => ({ widthPt: W, heightPt: H, k: 1, ox: 0, oy: 0 })).concat(sheets, bom ? bom.pages : []);
      const nT = textPages.length, nS = sheets.length;
      const bytes = root.PdfExport.buildPdf(pages, (pc, i) => {
        if (i < nT) drawPage(pc, textPages[i], i, nT);
        else if (i < nT + nS) drawSheet(pc, sheets[i - nT].frame);
        else bom.draw(pc, i - nT - nS);
      }, { title: "Build report - " + (meta.title || file) });
      return { bytes, name: file + "-build-report.pdf", data: D, pages: pages.length, textPages: nT };
    }
    async function save() {
      const r = await build(); if (!r) return null;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([r.bytes], { type: "application/pdf" })); a.download = r.name;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("ok", `Saved ${r.name} (${r.pages} pages, ${Math.round(r.bytes.length / 1024)} kB)`);
      return r;
    }
    return { build, save, collect, response };
  }
  root.CadReport = CadReport;
})(typeof window !== "undefined" ? window : globalThis);
