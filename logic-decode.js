/* Protocol decoders for the logic view (the Transient tab's Decode row, cad-transient.js): what a logic
   analyser's software does with its lanes. Each takes lines as their changes { t: [time…], v: [state…] }
   (0 low, 1 high, anything else: not driven, read as high, the level of an idle pulled-up bus) and returns
   what it read as { items, frames, notes }:
     items   the pieces along the time axis: { t0, t1, kind, text, value?, bad? }
     frames  the same grouped as a person reads it (a transfer, a line of text): { t0, t1, text, bad? }
     notes   what could not be read, in words
   No DOM and no simulator in here: the same functions read a recorded run, a test's hand-made edges or
   a capture from the bench. */
(function (root) {
  "use strict";
  const hex = (v, n) => v.toString(16).toUpperCase().padStart(n || 2, "0");
  const lvl = v => (v === 0 ? 0 : 1);
  // a line as its real changes: [{ t, v }], the first one its level from the start
  function edges(sig) {
    const out = [];
    if (!sig || !sig.t) return out;
    for (let i = 0; i < sig.t.length; i++) { const v = lvl(sig.v[i]); if (!out.length || out[out.length - 1].v !== v) out.push({ t: sig.t[i], v }); }
    return out;
  }
  // several lines walked together: fn(t, levels now, levels before) at every time one of them changes
  function walk(sigs, fn) {
    const es = sigs.map(edges), at = es.map(() => 0), cur = es.map(e => (e.length ? e[0].v : 1));
    es.forEach((e, k) => { if (e.length) at[k] = 1; });
    for (;;) {
      let t = Infinity;
      es.forEach((e, k) => { if (at[k] < e.length && e[at[k]].t < t) t = e[at[k]].t; });
      if (t === Infinity) return;
      const was = cur.slice();
      es.forEach((e, k) => { while (at[k] < e.length && e[at[k]].t <= t) cur[k] = e[at[k]++].v; });
      if (fn(t, cur, was) === false) return;
    }
  }
  // a line's level at a time
  function reader(sig) {
    const e = edges(sig); let k = 0;
    return t => { if (!e.length) return 1; if (k >= e.length || e[k].t > t) k = 0; while (k + 1 < e.length && e[k + 1].t <= t) k++; return e[k].t <= t ? e[k].v : e[0].v; };
  }
  const MAX_ITEMS = 200000;

  // ---- I²C: start and stop are SDA moving while SCL is high; a bit is SDA as SCL rises ----
  function i2c(scl, sda) {
    const items = [], frames = [], notes = [];
    let on = false, bits = 0, val = 0, t0 = 0, first = true, fr = null, tLast = 0;
    const close = (t, how) => { if (fr) { fr.t1 = t; fr.text = frameText(fr) + (how ? " " + how : ""); frames.push(fr); fr = null; } };
    const frameText = f => (f.addr === undefined ? "No address" : `0x${hex(f.addr)} ${f.read ? "read" : "write"}${f.ack ? "" : " (no answer)"}${f.bytes.length ? ": " + f.bytes.map(b => hex(b)).join(" ") : ""}`);
    walk([scl, sda], (t, [c, d], [c0, d0]) => {
      if (items.length > MAX_ITEMS) { notes.push("Too much to decode: only the start of the run is read"); return false; }
      tLast = t;
      if (c === c0 && c === 1 && d !== d0) {
        if (d === 0) {
          // start, or a repeated start inside a transfer
          items.push({ t0: t, t1: t, kind: on ? "restart" : "start", text: on ? "Sr" : "S" });
          if (fr) close(t, "");
          on = true; bits = 0; val = 0; first = true; fr = { t0: t, t1: t, bytes: [], ack: false, text: "" };
        } else if (on) {
          items.push({ t0: t, t1: t, kind: "stop", text: "P" });
          if (bits > 1) notes.push(`A stop in the middle of a byte at ${t.toExponential(3)} s`);
          close(t, ""); on = false;
        }
        return;
      }
      if (!on || c === c0) return;
      if (c === 1) {
        if (bits === 0) t0 = t;
        if (bits < 8) { val = (val << 1) | d; bits++; return; }
        const ack = d === 0;
        if (first) {
          const addr = val >> 1, read = !!(val & 1);
          items.push({ t0, t1: t, kind: "addr", value: val, addr, read, ack, bad: !ack, text: `${hex(addr)} ${read ? "R" : "W"}${ack ? "" : " !"}` });
          if (fr) { fr.addr = addr; fr.read = read; fr.ack = ack; }
          first = false;
        } else {
          items.push({ t0, t1: t, kind: "data", value: val, ack, bad: !ack && !(fr && fr.read), text: hex(val) + (ack || (fr && fr.read) ? "" : " !") });
          if (fr) { fr.bytes.push(val); if (!ack && !fr.read) fr.bad = true; }
        }
        if (fr && fr.addr !== undefined && !fr.ack) fr.bad = true;
        bits = 0; val = 0;
      }
    });
    if (fr) close(tLast, "(no stop)");
    return { items, frames, notes };
  }

  // ---- SPI: a bit on the clock's edge (mode 0 to 3), a byte every `bits` clocks; CS (low) frames them ----
  function spi(sck, mosi, miso, cs, o) {
    o = o || {};
    const mode = o.mode | 0, cpol = mode >> 1, cpha = mode & 1, n = o.bits || 8, lsb = !!o.lsb;
    const items = [], frames = [], notes = [];
    const sigs = [sck, mosi || null, miso || null, cs || null].map(s => s || { t: [0], v: [1] });
    let bits = 0, mo = 0, mi = 0, t0 = 0, fr = null, tPrev = -Infinity, per = Infinity;
    const put = (v, k, x) => (lsb ? v | (x << k) : (v << 1) | x) >>> 0;
    const close = t => { if (fr && fr.out.length) { fr.t1 = t; fr.text = (mosi ? "out " + fr.out.map(b => hex(b, n > 8 ? 4 : 2)).join(" ") : "") + (mosi && miso ? " · " : "") + (miso ? "in " + fr.in.map(b => hex(b, n > 8 ? 4 : 2)).join(" ") : ""); frames.push(fr); } fr = null; };
    walk(sigs, (t, [c, d, q, s], [c0, , , s0]) => {
      if (items.length > MAX_ITEMS) { notes.push("Too much to decode: only the start of the run is read"); return false; }
      if (cs && s !== s0) { if (s === 1) { if (bits) notes.push(`CS rose in the middle of a byte at ${t.toExponential(3)} s`); close(t); bits = 0; } return; }
      if (cs && s === 1) return;
      if (c === c0) return;
      // the sampling edge: the first one from idle in modes 0 and 3 (rising), the second in 1 and 2 (falling)
      const lead = c !== cpol;
      if (lead === !!cpha) return;
      // without a CS a long pause starts a new group (and drops a half-read byte)
      if (!cs && t - tPrev > 12 * per && bits === 0) close(tPrev);
      if (!cs && bits && t - tPrev > 12 * per) { bits = 0; mo = mi = 0; }
      if (isFinite(tPrev) && t - tPrev < per) per = t - tPrev;
      if (bits === 0) { t0 = t; mo = mi = 0; }
      mo = put(mo, bits, d); mi = put(mi, bits, q); bits++; tPrev = t;
      if (bits === n) {
        if (!fr) fr = { t0, t1: t, out: [], in: [], text: "" };
        fr.out.push(mo); fr.in.push(mi);
        items.push({ t0, t1: t, kind: "data", value: mo, mosi: mo, miso: mi, text: mosi && miso ? `${hex(mo, n > 8 ? 4 : 2)}/${hex(mi, n > 8 ? 4 : 2)}` : hex(mosi ? mo : mi, n > 8 ? 4 : 2) });
        bits = 0;
      }
    });
    close(tPrev);
    return { items, frames, notes };
  }

  // ---- Serial (UART): idle high, a start bit, the data bits low one first, a stop bit ----
  const RATES = [300, 600, 1200, 2400, 4800, 9600, 14400, 19200, 28800, 31250, 38400, 57600, 74880, 76800, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000];
  // the baud rate from the shortest pulse on the line (a bit), snapped to a usual rate within 6 %
  function baudOf(sig) {
    const e = edges(sig); let w = Infinity;
    for (let i = 2; i < e.length; i++) w = Math.min(w, e[i].t - e[i - 1].t);
    if (!(w > 0) || w === Infinity) return 0;
    const raw = 1 / w, near = RATES.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a));
    return Math.abs(near - raw) <= 0.06 * raw ? near : Math.round(raw);
  }
  const charOf = c => (c >= 32 && c < 127 ? String.fromCharCode(c) : c === 10 ? "\\n" : c === 13 ? "\\r" : c === 9 ? "\\t" : "·");
  function uart(line, o) {
    o = o || {};
    const items = [], frames = [], notes = [];
    const src = o.invert ? { t: line.t, v: Array.from(line.v, v => (v === 0 ? 1 : v === 1 ? 0 : 0)) } : line;
    const baud = o.baud > 0 ? o.baud : baudOf(src), n = o.bits || 8, parity = (o.parity || "N").toUpperCase()[0];
    if (!baud) return { items, frames, notes: ["Nothing moves on this line"], baud: 0 };
    const bit = 1 / baud, e = edges(src), at = reader(src);
    let free = -Infinity, fr = null, bad = 0;
    const close = () => { if (fr) { fr.text = fr.text.replace(/\r$/, ""); frames.push(fr); fr = null; } };
    for (let i = 1; i < e.length && items.length <= MAX_ITEMS; i++) {
      if (e[i].v !== 0 || e[i].t < free - bit * 0.25) continue;
      const t0 = e[i].t;
      if (at(t0 + 0.5 * bit) !== 0) continue;   // a glitch, not a start bit
      let v = 0, ones = 0;
      for (let b = 0; b < n; b++) { const x = at(t0 + (1.5 + b) * bit); v |= x << b; ones += x; }
      let k = n, perr = false;
      if (parity !== "N") { const x = at(t0 + (1.5 + k) * bit); perr = ((ones + x) & 1) !== (parity === "O" ? 1 : 0); k++; }
      const stop = at(t0 + (1.5 + k) * bit) === 1, t1 = t0 + (k + 2) * bit;
      free = t1 - bit * 0.5;
      const wrong = !stop || perr; if (wrong) bad++;
      items.push({ t0, t1, kind: "data", value: v, bad: wrong, text: (n === 8 ? charOf(v) + " " : "") + hex(v) + (!stop ? " framing!" : perr ? " parity!" : "") });
      // the text, a line at a time (a pause of 50 characters ends one too)
      if (fr && t0 - fr.t1 > 500 * bit) close();
      if (!fr) fr = { t0, t1, text: "", bytes: [] };
      fr.t1 = t1; fr.bytes.push(v); if (wrong) fr.bad = true;
      if (v === 10) close(); else fr.text += v === 13 ? "\r" : v >= 32 && v < 127 ? String.fromCharCode(v) : v === 9 ? "\t" : `\\x${hex(v)}`;
    }
    close();
    // a rate set by hand that the line's own shortest pulse does not fit
    const est = o.baud > 0 ? baudOf(src) : 0;
    if (est && Math.abs(est - baud) > 0.1 * baud) notes.push(`The shortest pulse on the line is a bit at ${est} baud: is ${baud} right?`);
    else if (bad && bad * 4 > items.length) notes.push(`${bad} of ${items.length} bytes have no stop bit${parity !== "N" ? " or the wrong parity" : ""}: is the baud rate ${baud}?`);
    return { items, frames, notes, baud };
  }

  // ---- 1-Wire: a long low is a reset, the slaves answer with a presence pulse; a short low is a 1, a long one a 0 ----
  const ROM = { 0xcc: "Skip ROM", 0x55: "Match ROM", 0x33: "Read ROM", 0xf0: "Search ROM", 0xec: "Alarm search" };
  const FUNC = { 0x44: "Convert T", 0xbe: "Read scratchpad", 0x4e: "Write scratchpad", 0x48: "Copy scratchpad", 0xb8: "Recall", 0xb4: "Read power supply" };
  function onewire(line) {
    const items = [], frames = [], notes = [], e = edges(line);
    let fr = null, bits = 0, val = 0, t0 = 0, nb = 0, rom = -1, search = false, skip = 0;
    const close = t => { if (fr) { fr.t1 = t; fr.text = `Reset, ${fr.present ? "presence" : "no presence"}${fr.parts.length ? ": " + fr.parts.join(" ") : ""}`;
      // a DS18B20's scratchpad starts with its temperature, in sixteenths of a degree
      if (fr && fr.fn === 0xbe && fr.bytes.length >= fr.fnAt + 3) { const raw = fr.bytes[fr.fnAt + 1] | (fr.bytes[fr.fnAt + 2] << 8); fr.text += ` = ${((raw > 32767 ? raw - 65536 : raw) / 16).toFixed(2)} °C`; } if (!fr.present) fr.bad = true; frames.push(fr); fr = null; } };
    for (let i = 1; i + 1 <= e.length && items.length <= MAX_ITEMS; i++) {
      if (e[i].v !== 0) continue;
      const a = e[i].t, b = i + 1 < e.length ? e[i + 1].t : Infinity, d = b - a;
      if (d >= 360e-6) {
        // a reset: then a low of the slaves within 300 µs of the line being let go
        close(a);
        let present = false, end = b;
        if (i + 2 < e.length && e[i + 2].v === 0 && e[i + 2].t - b < 300e-6) { present = true; end = i + 3 < e.length ? e[i + 3].t : e[i + 2].t; i += 2; }
        items.push({ t0: a, t1: end, kind: "reset", bad: !present, text: present ? "Reset · presence" : "Reset · nobody" });
        fr = { t0: a, t1: end, present, parts: [], bytes: [], text: "" };
        bits = 0; val = 0; nb = 0; rom = -1; search = false; skip = 0;
        continue;
      }
      if (!fr || search) continue;
      if (bits === 0) t0 = a;
      val |= (d < 15e-6 ? 1 : 0) << bits; bits++;
      if (bits < 8) continue;
      const t1 = Math.min(b, a + 70e-6);
      let name = "";
      if (nb === 0) { rom = val; name = ROM[val] || ""; skip = val === 0x55 ? 8 : 0; search = val === 0xf0 || val === 0xec; }
      else if (skip > 0) skip--;
      else if (fr.fn === undefined && rom !== 0x33) { fr.fn = val; fr.fnAt = nb; name = FUNC[val] || ""; }
      items.push({ t0, t1, kind: nb === 0 || name ? "cmd" : "data", value: val, text: hex(val) + (name ? " " + name : "") });
      fr.bytes.push(val); fr.parts.push(hex(val) + (name ? ` (${name})` : "")); fr.t1 = t1;
      if (search) fr.parts.push("…");
      nb++; bits = 0; val = 0;
    }
    close(fr ? fr.t1 : 0);
    return { items, frames, notes };
  }

  // the lines each decoder reads, and its options: [key, label, needed]
  const KINDS = {
    i2c: { label: "I²C", lines: [["scl", "SCL", true], ["sda", "SDA", true]] },
    spi: { label: "SPI", lines: [["sck", "Clock", true], ["mosi", "MOSI", false], ["miso", "MISO", false], ["cs", "CS", false]] },
    uart: { label: "Serial", lines: [["rx", "Line", true]] },
    onewire: { label: "1-Wire", lines: [["dq", "Data", true]] }
  };
  // run a decoder by its kind: sig(key) gives a line's record (or null)
  function decode(kind, sig, o) {
    o = o || {};
    if (kind === "i2c") return i2c(sig("scl"), sig("sda"));
    if (kind === "spi") return spi(sig("sck"), sig("mosi"), sig("miso"), sig("cs"), o);
    if (kind === "uart") return uart(sig("rx"), o);
    if (kind === "onewire") return onewire(sig("dq"));
    return { items: [], frames: [], notes: ["No such decoder"] };
  }
  // a voltage record as a line: high above 70 % of its swing, low below 30 %, as it was between
  function fromAnalog(t, y) {
    let mn = Infinity, mx = -Infinity; for (let i = 0; i < y.length; i++) { const v = y[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    const lo = mn + 0.3 * (mx - mn), hi = mn + 0.7 * (mx - mn), ot = [], ov = [];
    let st = -1;
    for (let i = 0; i < y.length; i++) {
      const s = y[i] >= hi ? 1 : y[i] <= lo ? 0 : st;
      if (s !== st && s >= 0) {
        // where it crosses the threshold between the two points
        let at = t[i];
        if (i > 0 && st >= 0) { const th = s ? hi : lo, f = (th - y[i - 1]) / ((y[i] - y[i - 1]) || 1); if (f > 0 && f < 1) at = t[i - 1] + f * (t[i] - t[i - 1]); }
        ot.push(ot.length ? at : t[0]); ov.push(s); st = s;
      }
    }
    if (!ot.length) { ot.push(t.length ? t[0] : 0); ov.push(mx - mn < 1e-9 ? (mn > 0.5 ? 1 : 0) : 1); }
    return { t: ot, v: ov };
  }
  root.LogicDecode = { i2c, spi, uart, onewire, decode, baudOf, edges, fromAnalog, KINDS };
})(typeof window !== "undefined" ? window : globalThis);
