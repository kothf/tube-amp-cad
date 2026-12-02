/* The serial plotter (the Code tab's serial monitor, cad-mcu.js): the numbers a sketch prints, as curves.
   It reads lines the way the Arduino IDE's plotter does, so a sketch written for one plots in the other:
     512                     one curve
     512,300  512 300        values split by a comma, a tab, a semicolon or spaces: a curve for each place
     Temp:23.5,Hum:40        label:value names the curves (label=value and a unit after the number also read:
                             "Temp = 23.5 C, Hum = 40 %")
     Temp,Hum                a line of names before the numbers names the places (as many names as numbers,
                             split the same way: "DHT22 test" does not name "23.5,40")
   A line that is anything else (a sentence, a hex address) is left out and counted. Each point's time is
   the simulation's time when its line ended, so the curves share the Transient tab's clock.
   No DOM and no simulator in here: parse() reads [{ t, s }] chunks, svg() returns the chart as a string. */
(function (root) {
  "use strict";
  const NUM = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i, GAP = /^[-+]?(?:nan|inf|ovf)$/i;
  // a number after a label: the number, then nothing or a unit that does not start with a digit, x (hex) or a dot
  const PAIR = /^(.*?)\s*[:=]\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[-+]?(?:nan|inf|ovf))(?:\s*([^\d\s.,:=][^\s,:=]*))?$/i;
  const val = s => (GAP.test(s) ? null : parseFloat(s));
  const isNum = s => NUM.test(s) || GAP.test(s);

  // one line as its fields: { vals: [{ name?, v, unit? }] }, { names: [..] } (a line of names), or null
  function fields(line) {
    const s = line.trim(); if (!s) return null;
    let parts = /[,;\t]/.test(s) ? s.split(/[,;\t]/).map(x => x.trim()).filter(x => x !== "") : null;
    if (!parts) {
      // no comma: "T=23.5 H=40" or "T: 23.5 C" are label and value pairs, anything else splits at spaces
      if (/[:=]/.test(s)) {
        const out = [], re = /([^\s:=][^:=]*?)\s*[:=]\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[-+]?(?:nan|inf|ovf))(?![\w.])(?:\s*([^\d\s.,:=][^\s,:=]*)(?=\s|$))?/gi;
        let m, end = 0, ok = true;
        while ((m = re.exec(s))) {
          if (s.slice(end, m.index).trim()) { ok = false; break; }
          // a word after the number is its unit, unless it is the next label ("T=23.5 H=40")
          let unit = m[3] || "", stop = re.lastIndex;
          if (unit && /^\s*[:=]/.test(s.slice(stop))) { unit = ""; stop = m.index + m[0].length - m[3].length; re.lastIndex = stop; }
          out.push({ name: m[1].trim(), v: val(m[2]), unit }); end = stop;
        }
        if (ok && out.length && !s.slice(end).trim()) return { vals: out };
        return null;
      }
      parts = s.split(/\s+/);
    }
    const sep = /[,;\t]/.test(s) ? "c" : "s";
    if (parts.every(isNum)) return { vals: parts.map(p => ({ v: val(p) })), sep };
    const pairs = parts.map(p => PAIR.exec(p));
    if (pairs.every(m => m && m[1].trim())) return { vals: pairs.map(m => ({ name: m[1].trim(), v: val(m[2]), unit: m[3] || "" })) };
    // a line of names: words only, none of them a number and no label marks
    if (parts.every(p => !isNum(p) && !/[:=]/.test(p) && /^[A-Za-z_À-￿°%][\wÀ-￿°% ./()-]*$/.test(p) && !/^0x/i.test(p))) return { names: parts, sep };
    return null;
  }

  // chunks: [{ t, s }] in the order they were printed (a line may come in several chunks). o.end: the run is
  // over, so a last line without its newline counts. Returns { series: [{ name, unit, t: [], y: [] }],
  // lines (plotted), skipped, sample (the first line left out), last (time of the last point) }
  function parse(chunks, o) {
    const series = [], byName = new Map(), byPlace = [];
    let buf = "", lines = 0, skipped = 0, sample = "", head = null, last = 0, no = 0, sampleNo = Infinity;
    // lines of words in front of the first numbers: the last may be the line of names, the others are left out
    let pend = [];
    const skip = (text, at) => { skipped++; if (at < sampleNo) { sampleNo = at; sample = text.trim().slice(0, 60); } };
    const get = (name, unit) => { let q = byName.get(name); if (!q) { q = { name, unit: unit || "", t: [], y: [] }; byName.set(name, q); series.push(q); } else if (unit && !q.unit) q.unit = unit; return q; };
    const take = (line, t) => {
      if (!line.trim()) return;
      const f = fields(line), at = no++;
      if (!f) { skip(line, at); if (!lines) head = null; return; }
      if (f.names) {
        // names count only in front of numbers; among them a line of words is a line left out
        // (the same names printed again, by a board that restarted, are not)
        if (lines) { if (!(head && head.used && head.join("\n") === f.names.join("\n"))) skip(line, at); }
        else { head = f.names; head.sep = f.sep; head.line = line; head.at = at; pend.push(head); }
        return;
      }
      if (!lines) {
        if (head && !(head.length === f.vals.length && (head.sep === f.sep || head.length === 1) && !f.vals[0].name)) head = null;
        if (head) head.used = true;
        pend.forEach(h => { if (h !== head) skip(h.line, h.at); }); pend = [];
      }
      lines++; last = t;
      f.vals.forEach((x, k) => {
        let q;
        if (x.name) q = get(x.name, x.unit);
        else {
          if (!byPlace[k]) byPlace[k] = get(head && head.length === f.vals.length ? head[k] : uniq(`Value ${k + 1}`));
          q = byPlace[k];
        }
        q.t.push(t); q.y.push(x.v);
      });
    };
    const uniq = n => { let s = n, i = 2; while (byName.has(s)) s = `${n} (${i++})`; return s; };
    (chunks || []).forEach(q => {
      const s = String(q.s).replace(/\r/g, "");
      let a = 0, i;
      while ((i = s.indexOf("\n", a)) >= 0) { take(buf + s.slice(a, i), q.t); buf = ""; a = i + 1; }
      buf += s.slice(a); if (buf.length > 4000) buf = "";
    });
    if (o && o.end && buf.trim()) take(buf, chunks[chunks.length - 1].t);
    pend.forEach(h => skip(h.line, h.at));
    return { series, lines, skipped, sample, last };
  }

  // the numbers as a table: a row per time, a column per curve
  function csv(data) {
    const S = data.series, times = [...new Set([].concat(...S.map(q => q.t)))].sort((a, b) => a - b);
    const at = S.map(q => { const m = new Map(); q.t.forEach((t, i) => m.set(t, q.y[i])); return m; });
    const cell = v => (v === undefined || v === null ? "" : String(v));
    const name = q => { const n = q.unit ? `${q.name} (${q.unit})` : q.name; return /[",\n]/.test(n) ? `"${n.replace(/"/g, '""')}"` : n; };
    return [["Time (s)"].concat(S.map(name)).join(",")].concat(times.map(t => [String(+t.toFixed(6))].concat(at.map(m => cell(m.get(t)))).join(","))).join("\n") + "\n";
  }

  // round steps for an axis from lo to hi: about n of them, at 1, 2 or 5 times a power of ten
  function ticks(lo, hi, n) {
    if (!(hi > lo)) return [lo];
    const raw = (hi - lo) / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    const step = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = [];
    for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
    return out;
  }
  const fmt = v => {
    if (v === null || v === undefined || !isFinite(v)) return "–";
    const a = Math.abs(v);
    if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(2).replace(/\.?0+e/, "e");
    return String(+v.toPrecision(a >= 1000 ? 6 : 4));
  };
  // a time with the decimals its neighbours need to differ
  const fmtT = (t, step) => { const d = step >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(step) - 1e-9)); return `${t.toFixed(d)}`; };

  // what is drawn: the curves not hidden, between t0 and t1, and the range they span
  // o: { hidden: Set of names, span: seconds shown from the end (0: all), end: the time at the right edge }
  function view(data, o) {
    o = o || {};
    const hidden = o.hidden || new Set(), all = data.series, shown = all.filter(q => !hidden.has(q.name) && q.t.length);
    let t1 = o.end !== undefined && o.end !== null ? o.end : Math.max(0, ...all.map(q => (q.t.length ? q.t[q.t.length - 1] : 0)));
    let t0 = Math.min(t1, ...all.map(q => (q.t.length ? q.t[0] : t1)));
    if (o.span > 0 && t1 - t0 > o.span) t0 = t1 - o.span;
    if (!(t1 > t0)) { t0 -= 0.5; t1 += 0.5; }
    let lo = Infinity, hi = -Infinity;
    shown.forEach(q => { for (let i = 0; i < q.t.length; i++) { const y = q.y[i]; if (q.t[i] >= t0 && q.t[i] <= t1 && y !== null) { if (y < lo) lo = y; if (y > hi) hi = y; } } });
    if (lo === Infinity) { lo = 0; hi = 1; }
    if (hi - lo < 1e-12) { const pad = Math.abs(hi) > 1e-12 ? Math.abs(hi) * 0.1 : 1; lo -= pad; hi += pad; }
    else { const pad = (hi - lo) * 0.06; lo -= pad; hi += pad; }
    return { t0, t1, lo, hi, shown };
  }

  // the nearest point of each curve to time t: [{ name, t, y }]
  function near(data, t) {
    return data.series.map(q => {
      let a = 0, b = q.t.length - 1; if (b < 0) return { name: q.name, t: null, y: null };
      while (b - a > 1) { const m = (a + b) >> 1; if (q.t[m] <= t) a = m; else b = m; }
      const i = Math.abs(q.t[b] - t) < Math.abs(q.t[a] - t) ? b : a;
      return { name: q.name, t: q.t[i], y: q.y[i] };
    });
  }

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  // the chart: o { w, h, colors: name -> colour, hidden, span, end, cursor: time or null }
  // geometry comes back with it, for the pointer: { svg, L, R, T, B, t0, t1 }
  function svg(data, o) {
    const w = Math.max(160, o.w | 0), h = Math.max(90, o.h | 0), V = view(data, o);
    const yt = ticks(V.lo, V.hi, Math.max(2, Math.floor(h / 30)));
    const L = Math.max(34, 12 + 6.2 * Math.max(...yt.map(v => fmt(v).length))), R = 10, T = 8, B = 22;
    const X = t => L + (t - V.t0) / (V.t1 - V.t0) * (w - L - R), Y = y => T + (V.hi - y) / (V.hi - V.lo) * (h - T - B);
    const xt = ticks(V.t0, V.t1, Math.max(2, Math.floor((w - L - R) / 70))), xs = xt.length > 1 ? xt[1] - xt[0] : 1;
    let s = `<svg class="sp-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(V.shown.length ? `Plot of ${V.shown.map(q => q.name).join(", ")} over ${fmt(V.t1 - V.t0)} s` : "Plot: every curve is hidden")}">`;
    yt.forEach(v => { const y = Y(v).toFixed(1); s += `<line class="sp-grid${v === 0 ? " sp-zero" : ""}" x1="${L}" x2="${w - R}" y1="${y}" y2="${y}"/><text class="sp-ax" x="${L - 5}" y="${(+y + 3.5).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`; });
    xt.forEach(v => { const x = X(v).toFixed(1); s += `<line class="sp-grid" x1="${x}" x2="${x}" y1="${T}" y2="${h - B}"/><text class="sp-ax" x="${x}" y="${h - B + 13}" text-anchor="middle">${fmtT(v, xs)}</text>`; });
    s += `<text class="sp-ax sp-unit" x="${L - 5}" y="${h - B + 13}" text-anchor="end">s</text>`;
    s += `<clipPath id="sp-clip"><rect x="${L}" y="${T}" width="${w - L - R}" height="${h - T - B}"/></clipPath><g clip-path="url(#sp-clip)">`;
    V.shown.forEach(q => {
      const col = (o.colors && o.colors[q.name]) || "#00e5ff";
      let d = "", pen = false, n = 0, one = null;
      for (let i = 0; i < q.t.length; i++) {
        // one point outside the view on each side, so the line runs to the edge
        if (q.t[i] < V.t0 && i + 1 < q.t.length && q.t[i + 1] < V.t0) continue;
        if (q.t[i] > V.t1 && i > 0 && q.t[i - 1] > V.t1) break;
        if (q.y[i] === null) { pen = false; continue; }
        d += `${pen ? "L" : "M"}${X(q.t[i]).toFixed(1)} ${Y(q.y[i]).toFixed(1)}`; pen = true; n++; one = i;
      }
      if (d) s += `<path class="sp-line" d="${d}" stroke="${col}"/>`;
      // a few points show as dots, so one sample is seen and sparse ones are told from a line
      if (n && n <= 60) for (let i = 0; i < q.t.length; i++) if (q.y[i] !== null && q.t[i] >= V.t0 && q.t[i] <= V.t1) s += `<circle class="sp-dot" cx="${X(q.t[i]).toFixed(1)}" cy="${Y(q.y[i]).toFixed(1)}" r="${n === 1 && i === one ? 3 : 2}" fill="${col}"/>`;
    });
    s += "</g>";
    if (o.cursor !== null && o.cursor !== undefined && o.cursor >= V.t0 && o.cursor <= V.t1) {
      const x = X(o.cursor).toFixed(1);
      s += `<line class="sp-cursor" x1="${x}" x2="${x}" y1="${T}" y2="${h - B}"/>`;
      near(data, o.cursor).forEach(p => { const q = V.shown.find(k => k.name === p.name); if (q && p.y !== null && p.t >= V.t0 && p.t <= V.t1) s += `<circle class="sp-at" cx="${X(p.t).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.5" stroke="${(o.colors && o.colors[p.name]) || "#00e5ff"}"/>`; });
    }
    s += `<rect class="sp-frame" x="${L}" y="${T}" width="${w - L - R}" height="${h - T - B}"/></svg>`;
    return { svg: s, L, R, T, B, w, h, t0: V.t0, t1: V.t1, lo: V.lo, hi: V.hi };
  }

  root.SerialPlot = { parse, fields, csv, ticks, fmt, view, near, svg };
})(typeof window !== "undefined" ? window : globalThis);
