/* Test scripts for a board and its circuit (the Code tab's Test panel, cad-mcu.js): what a hand does on the
   bench and what should follow, written down so that it can be run again after every change.

     at 2 s: press SB1 for 0.2 s          a push button held, then let go
     at 3 s: set SA1 on                   a switch thrown (on, off, or a position's name)
     at 3 s: set RP1 to 80 %              a pot turned
     at 3.5 s: turn SE1 2 right           an encoder, by detents
     at 4 s: send "start"                 a line typed into the serial monitor (send raw "x": no line ending)
     at 5 s: expect K1 on                 a relay (on/off), a pin (high/low), an LED or a lamp (lit/dark)
     at 5 s: expect V(OUT) > 2.5 V        any expression the Transient tab plots, compared with a value
     at 5 s: expect V(OUT) = 3.3 V ± 0.1
     by 6 s: expect serial "Done"         by: at some time up to then (at: at that very time)
     at 2 s: open /led/on                 a page asked of the board's web server (post /name "n=amp": a form sent)
     by 3 s: expect page "LED is ON"      text in the server's answer (at: in the last answer by then)
     after 0.5 s: release SB1             after: counted from the step before
     # a note

   parse(text) reads the lines into steps and says what it could not read, with the line; judge(steps, probe)
   takes the run's signals from the caller and returns a verdict a line. No DOM and no simulator in here. */
(function (root) {
  "use strict";
  const PRE = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9 };
  const NUMRE = "[-+]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[-+]?\\d+)?";
  // "2.5 V", "500 mV", "20m", "3.3": { v, unit } or null
  function quantity(s) {
    const m = new RegExp(`^\\s*(${NUMRE})\\s*([pnuµμmkMG]?)\\s*([A-Za-zΩ°%]*)\\s*$`).exec(s || ""); if (!m) return null;
    const pre = m[2], unit = m[3];
    return { v: parseFloat(m[1]) * (pre ? PRE[pre] : 1), unit };
  }
  // a time: "2 s", "500 ms", "200 us", "1.5" (seconds), "2 min"
  function time(s) {
    const m = new RegExp(`^\\s*(${NUMRE})\\s*(s|sec|seconds?|ms|us|µs|μs|ns|min|minutes?)?\\s*$`, "i").exec(s || ""); if (!m) return null;
    const u = (m[2] || "s").toLowerCase(), k = u === "ms" ? 1e-3 : u === "us" || u === "µs" || u === "μs" ? 1e-6 : u === "ns" ? 1e-9 : u.startsWith("min") ? 60 : 1;
    const v = parseFloat(m[1]) * k; return v >= 0 ? v : null;
  }
  const fmtT = t => { const a = Math.abs(t); return a === 0 ? "0 s" : a < 1e-3 ? `${+(t * 1e6).toPrecision(4)} µs` : a < 1 ? `${+(t * 1e3).toPrecision(4)} ms` : `${+t.toPrecision(5)} s`; };
  const unq = s => s.replace(/\\n/g, "\n").replace(/\\r/g, "\r").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  const STATES = { on: 1, off: 0, high: 1, low: 0, lit: 1, dark: 0, closed: 1, open: 0, pressed: 1, released: 0 };
  const TIMERE = `(${NUMRE}\\s*(?:s|sec|seconds?|ms|us|µs|μs|ns|min|minutes?)?)`;

  // one action or check, without its time: a step's fields, or { error }
  function action(src) {
    const s = src.trim(); let m;
    if ((m = new RegExp(`^press\\s+(\\S+?)(?:\\s+(?!for\\b)(\\S+))?(?:\\s+for\\s+${TIMERE})?$`, "i").exec(s))) {
      const o = { kind: "press", part: m[1] }; if (m[2]) o.key = m[2];
      if (m[3]) { o.dur = time(m[3]); if (!(o.dur > 0)) return { error: `"${m[3]}" is not a time to hold it for (0.2 s, 150 ms)` }; }
      return o;
    }
    if ((m = /^release\s+(\S+)$/i.exec(s))) return { kind: "release", part: m[1] };
    if ((m = /^(?:set|turn|switch)\s+(\S+)\s+(?:to\s+)?(.+)$/i.exec(s))) {
      const v = m[2].trim(); let q;
      if (/^(on|off)$/i.test(v)) return { kind: "set", part: m[1], on: v.toLowerCase() === "on" };
      if ((q = new RegExp(`^(${NUMRE})\\s*%$`).exec(v))) { const f = parseFloat(q[1]) / 100; return f >= 0 && f <= 1 ? { kind: "set", part: m[1], frac: f } : { error: `${q[1]} % is outside 0 to 100 %` }; }
      if ((q = /^([-+]?\d+)\s*(?:clicks?|detents?|steps?)?\s*(left|right|cw|ccw|clockwise|anticlockwise)?$/i.exec(v)) && (q[2] || /^[-+]/.test(q[1]) || /click|detent|step/i.test(v))) {
        const n = parseInt(q[1], 10) * (/^(left|ccw|anticlockwise)$/i.test(q[2] || "") ? -1 : 1);
        return n ? { kind: "set", part: m[1], clicks: n } : { error: "Turn it by at least one detent" };
      }
      if ((q = new RegExp(`^(${NUMRE})$`).exec(v))) { const f = parseFloat(q[1]); if (f >= 0 && f <= 1) return { kind: "set", part: m[1], frac: f, word: v }; return { kind: "set", part: m[1], word: v }; }
      if (/^\S+$/.test(v)) return { kind: "set", part: m[1], word: v };
      return { error: `"${v}" is not a place to set it to: on, off, 80 %, or a position's name` };
    }
    if ((m = /^send\s+(raw\s+)?"((?:[^"\\]|\\.)*)"(?:\s+to\s+(\S+))?$/i.exec(s))) { const o = { kind: "send", text: unq(m[2]) + (m[1] ? "" : "\n") }; if (m[3]) o.board = m[3]; return o; }
    if (/^send\b/i.test(s)) return { error: 'Put the text in quotes: send "start"' };
    // a web page asked of the board's server: open /led/on, post /name "n=amp" (on A1: of that board)
    if ((m = /^(open|get|post)\s+(?:https?:\/\/[^/\s]+)?(\/\S*)(?:\s+"((?:[^"\\]|\\.)*)")?(?:\s+on\s+(\S+))?$/i.exec(s))) {
      const post = m[1].toLowerCase() === "post";
      if (m[3] !== undefined && !post) return { error: 'The text in quotes is a form\'s fields and goes with post: post /name "n=amp"; with open, put them in the address: open /set?n=amp' };
      const o = { kind: "http", method: post ? "POST" : "GET", url: m[2], body: post && m[3] !== undefined ? unq(m[3]) : "" }; if (m[4]) o.board = m[4]; return o;
    }
    if (/^(open|get|post)\b/i.test(s)) return { error: 'Give the page\'s address, from the slash on: open /led/on, or post /name "n=amp"' };
    if ((m = /^expect\s+(.+)$/i.exec(s))) {
      const e = m[1].trim(); let q;
      if ((q = /^serial(?:\s+of\s+(\S+))?\s+"((?:[^"\\]|\\.)*)"$/i.exec(e))) { const o = { kind: "expect", what: "serial", text: unq(q[2]) }; if (!o.text) return { error: "Say what text to look for between the quotes" }; if (q[1]) o.board = q[1]; return o; }
      if ((q = /^page(?:\s+of\s+(\S+))?\s+"((?:[^"\\]|\\.)*)"$/i.exec(e))) { const o = { kind: "expect", what: "page", text: unq(q[2]) }; if (!o.text) return { error: "Say what text to look for between the quotes" }; if (q[1]) o.board = q[1]; return o; }
      if (/^page\b/i.test(e)) return { error: 'Put the text to look for in quotes: expect page "LED is ON"' };
      if (/^serial\b/i.test(e)) return { error: 'Put the text to look for in quotes: expect serial "Ready"' };
      if ((q = /^(\S+)\s+(?:is\s+)?(on|off|high|low|lit|dark|closed|open|pressed|released)$/i.exec(e))) return { kind: "expect", what: "state", name: q[1], state: q[2].toLowerCase(), want: STATES[q[2].toLowerCase()] };
      if ((q = /^(.+?)\s*(>=|<=|==|=|>|<|≥|≤)\s*(.+?)(?:\s*(?:±|\+-|\+\/-)\s*(.+))?$/.exec(e))) {
        const v = quantity(q[3]); if (!v) return { error: `"${q[3]}" is not a value to compare with (2.5 V, 20 mA, 0.5)` };
        const op = q[2] === "≥" ? ">=" : q[2] === "≤" ? "<=" : q[2] === "==" ? "=" : q[2], o = { kind: "expect", what: "value", expr: q[1].trim(), op, value: v.v, unit: v.unit };
        if (q[4]) { const tol = /%\s*$/.test(q[4]) ? { v: Math.abs(v.v) * parseFloat(q[4]) / 100 } : quantity(q[4]); if (!tol || !(tol.v >= 0)) return { error: `"${q[4]}" is not a tolerance (± 0.1, ± 50 mV, ± 5 %)` }; if (op !== "=") return { error: "A tolerance (±) goes with =" }; o.tol = tol.v; }
        return o;
      }
      return { error: "Say what to expect: K1 on, D13 high, HL1 lit, V(OUT) > 2.5 V, serial \"text\", or page \"text\"" };
    }
    return { error: `"${s.split(/\s+/)[0]}" is not a step: use press, release, set, turn, send or expect` };
  }

  // a line without its note: # or // to the end, unless inside quotes
  function uncomment(raw) {
    let q = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === "\\" && q) { i++; continue; }
      if (c === '"') q = !q;
      else if (!q && (c === "#" || (c === "/" && raw[i + 1] === "/")) && (i === 0 || /\s/.test(raw[i - 1]))) return raw.slice(0, i);
    }
    return raw;
  }
  // the script as steps in the order written: { steps, errors: [{ line, msg }], tEnd (the last time named) }
  function parse(text) {
    const steps = [], errors = []; let prev = 0, tEnd = 0;
    String(text || "").split(/\r?\n/).forEach((raw, i) => {
      const line = i + 1, s = uncomment(raw).trim(); if (!s) return;
      let how = "at", t = prev, rest = s, timed = false;
      const m = new RegExp(`^(at|by|after|within)\\s+${TIMERE}\\s*[:,]?\\s*(.*)$`, "i").exec(s);
      if (m) {
        const v = time(m[2]); if (v === null) { errors.push({ line, msg: `"${m[2]}" is not a time (2 s, 500 ms)` }); return; }
        const w = m[1].toLowerCase(); timed = true;
        if (w === "after") t = prev + v; else if (w === "within") { t = prev + v; how = "by"; } else { t = v; how = w; }
        rest = m[3];
        if (!rest) { errors.push({ line, msg: "Say what happens then: press, release, set, turn, send, open or expect" }); return; }
      } else if (/^(at|by|after|within)\b/i.test(s)) { errors.push({ line, msg: "A time goes after it: at 2 s: press SB1" }); return; }
      const a = action(rest);
      if (a.error) { errors.push({ line, msg: a.error }); return; }
      if (how === "by" && a.kind !== "expect") { errors.push({ line, msg: `"by" and "within" go with expect; use "at" for ${a.kind}` }); return; }
      a.line = line; a.t = t; a.how = how; a.src = s; a.timed = timed;
      steps.push(a); prev = t; tEnd = Math.max(tEnd, t + (a.dur || 0));
    });
    return { steps, errors, tEnd };
  }

  // what a step does to the controls, in order of time: [{ t, line, kind, part, key?, on?, frac?, word?, clicks?, text?, board? }]
  // (a press with "for" also lets go)
  function actions(steps) {
    const out = [];
    steps.forEach((s, k) => {
      if (s.kind === "expect") return;
      out.push(Object.assign({ order: k }, s));
      if (s.kind === "press" && s.dur > 0) out.push({ kind: "release", part: s.part, t: s.t + s.dur, line: s.line, order: k + 0.5, auto: true });
    });
    return out.sort((a, b) => a.t - b.t || a.order - b.order);
  }

  // a signal's value at time t: the last point at or before it for a stepped one, a straight line between points otherwise
  function at(sig, t) {
    const T = sig.t, Y = sig.y, n = T.length; if (!n) return NaN;
    if (t <= T[0]) return Y[0]; if (t >= T[n - 1]) return Y[n - 1];
    let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (T[m] <= t) a = m; else b = m; }
    if (sig.step || T[b] === T[a]) return T[b] <= t ? Y[b] : Y[a];
    return Y[a] + (Y[b] - Y[a]) * (t - T[a]) / (T[b] - T[a]);
  }
  // the first time in [t0, t1] the test holds: a time or null (between two points, where the line crosses)
  function firstTrue(sig, ok, t0, t1) {
    const T = sig.t, Y = sig.y, n = T.length; if (!n || t1 < t0) return null;
    if (ok(at(sig, t0))) return t0;
    let lo = t0;
    for (let i = 0; i <= n; i++) {
      if (i < n && T[i] <= t0) continue;
      // the stretch from the point before (or t0) to this point (or t1, past the last one in reach)
      const end = i === n || T[i] > t1, hi = end ? t1 : T[i];
      if (hi > lo && ok(end ? at(sig, hi) : Y[i])) {
        if (sig.step) return end ? null : hi;
        // halve the stretch to where it turns true
        let a = lo, b = hi; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (ok(at(sig, m))) b = m; else a = m; }
        return b;
      }
      if (end) break;
      lo = hi;
    }
    return null;
  }
  const num = (v, unit) => {
    if (!isFinite(v)) return "no value";
    const a = Math.abs(v); let s;
    if (a !== 0 && a < 1e-3) s = `${+(v * 1e6).toPrecision(3)} µ`; else if (a !== 0 && a < 1) s = `${+(v * 1e3).toPrecision(3)} m`; else if (a >= 1e6) s = `${+(v / 1e6).toPrecision(4)} M`; else if (a >= 1e4) s = `${+(v / 1e3).toPrecision(4)} k`; else s = `${+v.toPrecision(4)} `;
    return unit ? s + unit : s.replace(/ $/, "").replace(/ (µ|m|k|M)$/, (x, p) => `e${{ "µ": -6, m: -3, k: 3, M: 6 }[p]}`);
  };

  // a page's text as it reads: no tags, title, scripts or styles, spaces run together
  const plain = b => b.replace(/<(script|style|title)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  // probe(step) gives a check its signal: { t, y, step?, unit?, names?: [word for 0, word for 1] }, for serial
  // { serial: [{ t, s }] }, or { error }. tRun: how far the run went. Returns a row a step:
  // { line, kind, ok (true, false, or null for an action), t, text, got, when? }
  function judge(steps, probe, tRun) {
    return steps.map(s => {
      const row = { line: s.line, kind: s.kind, t: s.t, how: s.how, text: s.src, ok: null, got: "" };
      if (s.kind !== "expect") { if (s.t >= tRun) { row.ok = false; row.got = `the run ended at ${fmtT(tRun)}, before this step`; } else if (s.error) { row.ok = false; row.got = s.error; } return row; }
      if (s.t > tRun * (1 + 1e-9)) { row.ok = false; row.got = `the run ended at ${fmtT(tRun)}, before this check`; return row; }
      const p = probe(s);
      if (!p || p.error) { row.ok = false; row.got = (p && p.error) || "nothing to check it on"; return row; }
      const T = Math.min(s.t, tRun);
      if (s.what === "serial") {
        // the text as it came, with the time each character's piece was printed
        let all = "", hit = -1; const marks = [];
        (p.serial || []).forEach(q => { marks.push([all.length, q.t]); all += q.s; });
        hit = all.indexOf(s.text);
        const whenOf = i => { let t = 0; for (const [k, tt] of marks) { if (k <= i) t = tt; else break; } return t; };
        // the piece that holds the text's last character is when it was all there
        const when = hit >= 0 ? whenOf(hit + s.text.length - 1) : null;
        row.ok = when !== null && when <= T * (1 + 1e-9);
        if (row.ok) { row.when = when; row.got = `printed at ${fmtT(when)}`; }
        else if (when !== null) { row.when = when; row.got = `not yet: it was printed at ${fmtT(when)}`; }
        else { const upto = all.slice(0, marks.length ? all.length : 0).trim().split(/\r?\n/).filter(Boolean); row.got = upto.length ? `never printed in this run; the last line was "${upto[upto.length - 1].slice(0, 60)}"` : "never printed: the sketch printed nothing in this run"; }
        return row;
      }
      if (s.what === "page") {
        // the answers the board's server gave up to then: "at" reads the last one, "by" any of them
        const got = (p.web || []).filter(e => e.tr <= T * (1 + 1e-9)), has = e => { const b = String(e.body || ""); return b.includes(s.text) || plain(b).includes(s.text); };
        const last = got[got.length - 1], hit = s.how === "by" ? got.find(has) : last && has(last) ? last : null;
        row.ok = !!hit;
        if (hit) { row.when = hit.tr; row.got = `in the answer to ${hit.method} ${hit.url} at ${fmtT(hit.tr)}`; }
        else if (!(p.web || []).length) row.got = p.listening === false ? "no page: the sketch's server was not listening" : "no page was asked for: put an open step before it (at 2 s: open /)";
        else if (!last) row.got = `no answer yet: the first one came at ${fmtT(p.web[0].tr)}`;
        else if (last.error) row.got = `${last.method} ${last.url} got no page: ${last.error}`;
        else { const later = (p.web || []).find(e => e.tr > T && has(e)); row.got = `${last.method} ${last.url} answered ${last.status}: "${plain(String(last.body || "")).slice(0, 60)}"` + (later ? `; it is there only from ${fmtT(later.tr)}` : ""); if (later) row.when = later.tr; }
        return row;
      }
      const sig = p, names = p.names || ["off", "on"];
      let ok, show;
      if (s.what === "state") { ok = v => (v > 0.5 ? 1 : 0) === s.want; show = v => (isFinite(v) ? names[v > 0.5 ? 1 : 0] : "not known"); }
      else {
        const x = s.value, tol = s.tol !== undefined ? s.tol : Math.max(Math.abs(x) * 0.02, 1e-9), unit = s.unit || p.unit || "";
        ok = s.op === ">" ? v => v > x : s.op === "<" ? v => v < x : s.op === ">=" ? v => v >= x : s.op === "<=" ? v => v <= x : v => Math.abs(v - x) <= tol;
        show = v => num(v, unit);
        if (s.op === "=" && s.tol === undefined) row.note = "within 2 %";
      }
      const v = at(sig, T);
      if (s.how === "by") {
        const when = firstTrue(sig, ok, 0, T);
        row.ok = when !== null;
        if (row.ok) { row.when = when; row.got = when <= 0 ? "so from the start" : `so from ${fmtT(when)}`; }
        else { const later = firstTrue(sig, ok, T, tRun); row.got = `${show(v)} at ${fmtT(T)}` + (later !== null ? `; so only from ${fmtT(later)}` : "; never so in this run"); if (later !== null) row.when = later; }
      } else {
        row.ok = !!ok(v);
        if (row.ok) row.got = s.what === "state" ? show(v) : show(v);
        else { const later = firstTrue(sig, ok, T, tRun), before = firstTrue(sig, ok, 0, T); row.got = `${show(v)}` + (later !== null ? `; as expected only from ${fmtT(later)}` : before !== null ? `; it was as expected at ${fmtT(before)}, not any more` : "; never as expected in this run"); if (later !== null) row.when = later; }
      }
      return row;
    });
  }

  root.McuTest = { parse, action, actions, judge, plain, at, firstTrue, quantity, time, fmtT, num, STATES };
})(typeof window !== "undefined" ? window : globalThis);
