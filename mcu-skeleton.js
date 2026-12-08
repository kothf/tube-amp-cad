// A sketch written from the circuit: for a microcontroller board on the sheet, what is wired to each of its pins is
// worked out (an LED through its resistor, a button to ground, a relay behind its transistor, a servo, a display,
// a bus chip…), and a sketch is written with a constant for every pin, the libraries and objects of the modules,
// a setup() that sets every pin up with the outputs switched off, and a loop() that reads every input and prints
// it. The logic is left to the user; how each output is switched stands there as a comment.
// No DOM here and nothing guessed: fixed rules, the same circuit always gives the same sketch. The Code window
// (cad-mcu.js) hands over the parts and nets; make() returns the text and what it found.
(function (root) {
  "use strict";
  const MC = () => root.McuComplete;
  // a transistor as a switch: the pin that controls it, where its load sits, where it returns; low: switches the load's ground side
  const TR = { npn: { ctl: "B", load: "C", ret: "E", low: true }, nmos: { ctl: "G", load: "D", ret: "S", low: true }, pnp: { ctl: "B", load: "C", ret: "E", low: false }, pmos: { ctl: "G", load: "D", ret: "S", low: false } };
  const LOADS = { relay: ["RELAY", "relay"], dcmotor: ["MOTOR", "motor"], led: ["LED", "LED"], lamp: ["LAMP", "lamp"], buzzer: ["BUZZER", "buzzer"], speaker: ["SPEAKER", "speaker"], optocoupler: ["OPTO", "optocoupler"], vactrol: ["VACTROL", "vactrol"] };
  const SWITCHES = new Set(["spst", "switch", "footsw", "rotary"]);
  const PASS = new Set(["capacitor", "electrolytic", "filmcap", "note", "frame"]);
  const hex = n => "0x" + n.toString(16).toUpperCase().padStart(2, "0");
  const list = a => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const pad = (s, note, w) => (note ? s + " ".repeat(Math.max(1, (w || 34) - s.length)) + "// " + note : s);

  // circ: { own: the board's id, ref: its designator, parts: [{ id, ref, type, params, info, pins: [{ id, net }] }], rails: Set of the supply nets' names,
  //         named: [{ key, net }] the named nets on the board's pins (McuComplete.netConsts makes their constants) }
  // info (what the part's model says, where the sketch needs it): resistor { r }, thermistor { r25, b }, acs712 { sens }, stepper { per },
  //         buzzer { active }, lcd { kind: "char" | "gfx", ctl, cols, rows, w, h }
  function make(board, circ) {
    const own = circ.parts.find(p => p.id === circ.own), rails = circ.rails || new Set();
    // the board's own supply pins are supplies too: a divider from its 5V pin, a button to its GND pin
    const ownGnd = new Set(), ownSup = new Set();
    if (own) own.pins.forEach(q => { const bp = board.pin(q.id); if (!q.net || (bp && bp.n !== undefined) || /^(RESET|RST|EN|AREF|BOOT|RUN)$/i.test(q.id)) return; (/GND/i.test(q.id) ? ownGnd : ownSup).add(q.net); });
    const isGnd = n => n === "GND" || n === "0" || n === "AGND" || n === "DGND" || ownGnd.has(n), isSup = n => !!n && !isGnd(n) && (rails.has(n) || ownSup.has(n)), isRail = n => isGnd(n) || isSup(n);
    const byNet = new Map();
    circ.parts.forEach(p => p.pins.forEach(q => { if (!q.net) return; if (!byNet.has(q.net)) byNet.set(q.net, []); byNet.get(q.net).push({ p, pin: q.id }); }));
    const netOf = (p, id) => { const q = p.pins.find(x => x.id === id); return q ? q.net : ""; };
    const others = (net, p) => (byNet.get(net) || []).filter(o => o.p !== p && o.p.id !== circ.own && !PASS.has(o.p.type));
    const two = (p, id) => { const q = p.pins.length === 2 ? p.pins.find(x => x.id !== id) : null; return q ? q.net : ""; };
    // where a net ends up: ground, a supply, or neither; through a resistor, an LED or a diode on the way (two steps at most)
    function side(net, skip, depth) {
      if (!net) return "open";
      if (isGnd(net)) return "gnd";
      if (isSup(net)) return "sup";
      if (depth > 1) return "net";
      const next = others(net, skip).filter(o => ["resistor", "led", "diode"].includes(o.p.type));
      for (const o of next) { const s = side(two(o.p, o.pin), o.p, depth + 1); if (s === "gnd" || s === "sup") return s; }
      return "net";
    }
    // what a pin's net reaches: the parts on it, and those behind one resistor; the resistors that pull it to a rail
    function reach(net) {
      const hits = [], pulls = [], seen = new Set();
      (byNet.get(net) || []).forEach(({ p, pin }) => {
        if (p.id === circ.own || PASS.has(p.type)) return;
        if (p.type !== "resistor") { hits.push({ p, pin, via: null }); return; }
        const o = two(p, pin);
        if (isGnd(o)) pulls.push({ dir: "down", r: p }); else if (isSup(o)) pulls.push({ dir: "up", r: p });
        else if (o && o !== net && !seen.has(o)) { seen.add(o); (byNet.get(o) || []).forEach(x => { if (x.p !== p && x.p.id !== circ.own && !PASS.has(x.p.type) && x.p.type !== "resistor") hits.push({ p: x.p, pin: x.pin, via: p }); }); }
      });
      return { hits, pulls };
    }

    // ---- the board's wired pins ----
    const P = MC(), consts = new Map((P.netConsts(board, circ.named || [], "") || []).map(o => [o.key, o.name]));
    const pins = [];
    board.pins.forEach(bp => {
      if (bp.n === undefined || !own) return;
      const net = netOf(own, bp.key); if (!net || isRail(net)) return;
      const r = reach(net); if (!r.hits.length && !r.pulls.length) return;
      pins.push({ key: bp.key, bp, net, expr: P.pinExpr(board, bp.key), hits: r.hits, pulls: r.pulls, done: false, label: board.pinName(bp.key) });
    });
    const pinAt = new Map(pins.map(p => [p.key, p]));
    // the board pin a part's pin is wired to (straight or through a resistor)
    const keyOf = (part, id) => { const p = pins.find(q => q.hits.some(h => h.p === part && h.pin === id)); return p ? p.key : null; };
    const canPwm = k => { const bp = board.pin(k); return board.arch === "avr" || board.arch === "renesas" ? !!(board.pwm && board.pwm[k]) : !!bp.out && !bp.analogOnly && !(board.aw && board.aw.pins && !board.aw.pins.includes(k)); };
    const canIrq = k => (board.irq === "any" ? (board.irqPins ? board.irqPins.includes(k) : !board.pin(k).analogOnly) : (board.irq || []).includes(k));
    const busKey = name => { const n = board.consts[name]; return n === undefined ? null : board.pinOf(n); };
    const adcTop = (1 << (board.adcBits || 10)) - 1;
    const uart0 = (board.uarts && board.uarts[0] ? board.uarts[0] : []).filter(Boolean), serialOk = board.usbSerial || !uart0.some(k => pinAt.has(k));
    const baud = board.arch === "avr" ? 9600 : 115200;

    // ---- one writing of the sketch; names: the constants' names decided by the pass before (null on the first) ----
    function write(names) {
      const G = { inc: [], consts: [], globals: [], helpers: [], setup: [], reads: [], body: [], slow: [], prints: [], hints: [], notes: [], unknown: [], found: [], wants: new Map(), ids: new Set(), key2name: new Map() };
      pins.forEach(p => { p.done = false; });
      const include = h => { if (!G.inc.includes(h)) G.inc.push(h); };
      const id = base => { let s = base, k = 2; while (G.ids.has(s) || board.consts[s] !== undefined) s = base + k++; G.ids.add(s); return s; };
      // the constant of a board pin: the net's name where it has one, else what is wired there (with the part's designator when two share the word)
      // how analogRead() names a pin: on an AVR a bare number means the channel (analogRead(4) is A4), so a digital pin that is also an analogue input needs its A name (pin 4 of a Leonardo is A6)
      const aExpr = key => { const bp = board.pin(key); if (bp.n === undefined || board.adcPin(bp.n) === key) return null; const name = Object.keys(board.consts).find(k => /^A\d+$/.test(k) && board.adcPin(board.consts[k]) === key); return name || null; };
      const C = (key, base, ref, note, expr) => {
        if (G.key2name.has(key)) return G.key2name.get(key);
        let name = consts.get(key);
        if (!name) { const w = `${base}`; G.wants.set(w, (G.wants.get(w) || 0) + 1); name = names && names.get(w) > 1 ? `${base}_${P.ident(ref)}` : base; }
        name = id(name); G.key2name.set(key, name);
        const p = pinAt.get(key); if (p) p.done = true;
        G.consts.push({ key, line: pad(`const int ${name} = ${expr || (p ? p.expr : P.pinExpr(board, key))};`, note) });
        return name;
      };
      const found = (key, what) => G.found.push({ pin: key ? board.pinName(key) : "", what });
      const v = name => id(name.toLowerCase().replace(/_([a-z0-9])/g, (m, c) => c.toUpperCase()));
      const through = h => (h.via ? ` through ${h.via.ref}` : "");

      // -- the buses --
      let wire = false, spi = false;
      function needWire(part, sdaId, sclId) {
        const s = keyOf(part, sdaId), c = keyOf(part, sclId), hs = busKey("SDA"), hc = busKey("SCL");
        [s, c].forEach(k => { if (k && pinAt.get(k)) pinAt.get(k).done = true; });
        if (!s || !c) { G.notes.push(`${part.ref}: its ${!s ? sdaId : sclId} is not wired to this board, so the I2C bus cannot reach it.`); }
        if (wire) return; wire = true; include("Wire.h");
        if (s && c && (s !== hs || c !== hc)) {
          if (board.arch === "esp32" || board.arch === "esp8266" || board.arch === "rp2040") { G.setup.push(pad(`Wire.begin(${P.pinExpr(board, s)}, ${P.pinExpr(board, c)});`, `I2C on ${board.pinName(s)} (SDA) and ${board.pinName(c)} (SCL), as wired`)); return; }
          G.notes.push(`${part.ref} is wired to ${board.pinName(s)} (SDA) and ${board.pinName(c)} (SCL), but this board's I2C is on ${hs ? board.pinName(hs) : "SDA"} and ${hc ? board.pinName(hc) : "SCL"}: move the two wires.`);
        }
        G.setup.push("Wire.begin();");
      }
      function needSpi(part, sckId, mosiId) {
        const s = keyOf(part, sckId), m = keyOf(part, mosiId), hs = busKey("SCK"), hm = busKey("MOSI");
        [s, m].forEach(k => { if (k && pinAt.get(k)) pinAt.get(k).done = true; });
        if (!s || !m) G.notes.push(`${part.ref}: its ${!s ? sckId : mosiId} is not wired to this board, so SPI cannot reach it.`);
        else if (hs && hm && (s !== hs || m !== hm)) G.notes.push(`${part.ref} is wired to ${board.pinName(s)} (clock) and ${board.pinName(m)} (data), but this board's SPI is on ${board.pinName(hs)} (SCK) and ${board.pinName(hm)} (MOSI): move the two wires.`);
        if (spi) return; spi = true; include("SPI.h"); G.setup.push("SPI.begin();");
      }
      const high = (part, pinId) => isSup(netOf(part, pinId));

      // -- the modules: a part with pins of its own meaning, written once for all its pins --
      const modules = [], seenPart = new Set();
      pins.forEach(p => p.hits.forEach(h => { if (!seenPart.has(h.p.id) && MODULE[h.p.type]) { seenPart.add(h.p.id); modules.push(h.p); } }));
      const ctx = { G, C, aExpr, found, include, id, v, keyOf, needWire, needSpi, high, netOf, isGnd, isSup, side, board, canPwm, canIrq, adcTop, pinAt, others, serialOk, P };
      modules.forEach(m => MODULE[m.type](m, ctx));

      // -- every other pin: the one thing that is wired to it --
      pins.forEach(p => {
        if (p.done) return;
        const bp = p.bp, digital = !bp.analogOnly;
        const pick = t => p.hits.find(h => (typeof t === "function" ? t(h) : h.p.type === t));
        let h;
        // a transistor (or an optocoupler's LED) that switches a load
        if ((h = pick(x => TR[x.p.type] && x.pin === TR[x.p.type].ctl))) {
          const T = TR[h.p.type], loadNet = netOf(h.p, T.load), retNet = netOf(h.p, T.ret);
          // the load: on the collector or drain; for a follower on the emitter or source
          const loadsOn = (net, skip) => (isRail(net) ? [] : others(net, skip)), aLoad = (net, skip) => {   // a load on the net, or behind one resistor in series with it
            const on = loadsOn(net, skip), o = on.find(q => LOADS[q.p.type]); if (o) return o.p;
            for (const r of on.filter(q => q.p.type === "resistor")) { const far = two(r.p, r.pin), x = far && !isRail(far) ? others(far, r.p).find(q => LOADS[q.p.type]) : null; if (x) return x.p; }
            return null;
          };
          let load = aLoad(loadNet, h.p), second = null;
          if (!load) {   // two stages: the next transistor's base or gate on this collector, straight or through a resistor
            const ctl = o => TR[o.p.type] && o.pin === TR[o.p.type].ctl && o.p !== h.p, next = [];
            loadsOn(loadNet, h.p).forEach(o => { if (ctl(o)) next.push(o.p); else if (o.p.type === "resistor") { const far = two(o.p, o.pin); if (far && !isRail(far)) others(far, o.p).forEach(x => { if (ctl(x)) next.push(x.p); }); } });
            second = next[0] || null;
            if (second) load = aLoad(netOf(second, TR[second.type].load), second) || aLoad(netOf(second, TR[second.type].ret), second);
            if (!load) second = null;
          }
          if (!load) load = aLoad(retNet, h.p);
          const follower = isSup(loadNet) && !isRail(retNet) && T.low;
          const onHigh = second ? TR[second.type].low !== T.low ? T.low : !T.low : follower ? true : T.low;
          const word = load ? LOADS[load.type] : ["OUT", "load"];
          out(p, word[0], load || h.p, `${load ? `${word[1]} ${load.ref}` : "a load"} through ${list([h.via && h.via.ref, h.p.ref, second && second.ref].filter(Boolean))}`, onHigh, load);
          return;
        }
        if ((h = pick(x => (x.p.type === "optocoupler" || x.p.type === "vactrol") && (x.pin === "A" || x.pin === "K")))) {
          const far = side(netOf(h.p, h.pin === "A" ? "K" : "A"), h.p, 0);
          out(p, LOADS[h.p.type][0], h.p, `${LOADS[h.p.type][1]} ${h.p.ref}${through(h)}`, h.pin === "A" ? far !== "sup" : false, h.p); return;
        }
        if ((h = pick(x => x.p.type === "relay" && (x.pin === "A1" || x.pin === "A2")))) { out(p, "RELAY", h.p, `relay ${h.p.ref}'s coil${through(h)}, straight from the pin`, side(netOf(h.p, h.pin === "A1" ? "A2" : "A1"), h.p, 0) !== "sup", h.p); return; }
        if ((h = pick(x => ["led", "lamp", "buzzer", "dcmotor", "speaker"].includes(x.p.type)))) {
          const far = side(two(h.p, h.pin), h.p, 0), anode = h.p.type !== "led" || h.pin === "A";
          out(p, LOADS[h.p.type][0], h.p, `${LOADS[h.p.type][1]} ${h.p.ref}${through(h)}`, h.p.type === "led" ? (anode ? far !== "sup" : false) : far !== "sup", h.p); return;
        }
        if ((h = pick(x => SWITCHES.has(x.p.type)))) {
          const rest = h.p.pins.filter(q => q.id !== h.pin && q.net).map(q => side(q.net, h.p, 0));
          const toGnd = rest.includes("gnd"), toSup = rest.includes("sup"), up = p.pulls.some(q => q.dir === "up"), down = p.pulls.some(q => q.dir === "down");
          if (!digital) { G.notes.push(`${h.p.ref} is on ${p.label}, an analogue input only: digitalRead() does not work there, move it to a digital pin.`); const n = C(p.key, "BUTTON", h.p.ref, `switch ${h.p.ref}: move it to a digital pin`); found(p.key, `switch ${h.p.ref} (needs a digital pin)`); void n; return; }
          let mode = "INPUT", on = "LOW", how;
          if (toGnd && toSup) { on = "HIGH"; how = `switch ${h.p.ref} between the supply and ground`; }
          else if (toGnd || (!toSup && !down)) {
            how = `${h.p.type === "spst" || h.p.type === "footsw" ? "button" : "switch"} ${h.p.ref}${through(h)} to ${toGnd ? "ground" : "its other side"}`;
            if (up) how += `, pulled up by ${p.pulls.find(q => q.dir === "up").r.ref}`;
            else if (board.canPull(p.key, 2)) mode = "INPUT_PULLUP";
            else G.notes.push(`${h.p.ref} on ${p.label} needs a pull-up resistor (10 k to the supply): this pin has none inside.`);
          } else {
            on = "HIGH"; how = `button ${h.p.ref}${through(h)} to the supply`;
            if (down) how += `, pulled down by ${p.pulls.find(q => q.dir === "down").r.ref}`;
            else if (board.consts.INPUT_PULLDOWN !== undefined && board.canPull(p.key, 3)) mode = "INPUT_PULLDOWN";
            else G.notes.push(`${h.p.ref} on ${p.label} needs a pull-down resistor (10 k to ground): without it the pin floats while the button is open.`);
          }
          const name = C(p.key, h.p.type === "spst" || h.p.type === "footsw" ? "BUTTON" : "SWITCH", h.p.ref, `${how} (closed: ${on})`), x = v(name);
          G.setup.push(`pinMode(${name}, ${mode});`);
          G.reads.push(pad(`bool ${x} = digitalRead(${name}) == ${on};`, `true while ${h.p.ref} is closed`, 44));
          G.prints.push([x, x]); found(p.key, `${how}: ${mode}`); return;
        }
        if ((h = pick(x => (x.p.type === "pot" || x.p.type === "motorpot") && /^W/.test(x.pin)))) { analog(p, "POT", h.p, `the wiper of ${h.p.ref}`); return; }
        if ((h = pick("thermistor"))) {
          const fix = p.pulls[0], ntcSide = side(two(h.p, h.pin), h.p, 0), I = h.p.info || {}, R = fix && fix.r.info && fix.r.info.r;
          const name = analog(p, "TEMP", h.p, `temperature sensor ${h.p.ref}${fix ? ` with ${fix.r.ref}` : ""}`, true);
          if (name && fix && R && I.r25 && I.b && ((ntcSide === "gnd" && fix.dir === "up") || (ntcSide === "sup" && fix.dir === "down"))) {
            const raw = v(name + "_RAW"), x = v("celsius");
            G.reads.push(pad(`int ${raw} = analogRead(${name});`, `0 to ${adcTop}`, 44));
            G.reads.push(`// ${h.p.ref} by the B equation: ${fix.r.ref} is ${R} ohm, the sensor ${I.r25} ohm at 25 C, B ${I.b}`);
            G.reads.push(`float ${x} = 1.0 / (log(${ntcSide === "gnd" ? `${raw} / (${adcTop}.0 - ${raw})` : `(${adcTop}.0 - ${raw}) / ${raw}`}${R === I.r25 ? "" : ` * ${(R / I.r25).toFixed(4)}`}) / ${I.b}.0 + 1.0 / 298.15) - 273.15;`);
            G.prints.push([x, x, 1]);
          } else if (name) { const x = v(name); G.reads.push(pad(`int ${x} = analogRead(${name});`, `0 to ${adcTop}`, 44)); G.prints.push([x, x]); if (!fix) G.notes.push(`${h.p.ref} on ${p.label} needs a second resistor to make a divider (10 k from the pin to the supply, the sensor to ground).`); }
          return;
        }
        if ((h = pick("mcu"))) { const name = C(p.key, "LINK", h.p.ref, `to ${h.p.ref}'s pin ${h.pin}: set its pinMode yourself`); found(p.key, `board ${h.p.ref}, pin ${h.pin}`); void name; return; }
        // nothing known: a voltage to read on an analogue input, else a line for the user
        const there = [...new Set(p.hits.map(x => x.p.ref).concat(p.pulls.map(x => x.r.ref)))];
        if (bp.adc !== undefined && (!bp.out || /^A\d/.test(p.label) || p.pulls.length === 2)) { analog(p, p.pulls.length === 2 && !p.hits.length ? "VOLTAGE" : "SENSE", { ref: p.label }, p.pulls.length === 2 && !p.hits.length ? `the divider ${list(p.pulls.map(x => x.r.ref))}` : `a voltage to read: ${list(there)}`); return; }
        if (consts.has(p.key)) C(p.key, "PIN", p.label, `${list(there)}: not recognised, set its pinMode yourself`);
        G.unknown.push(`${p.label}${consts.has(p.key) ? "" : ` (net ${p.net})`}: ${list(there)}`); found(p.key, `${list(there)}: not recognised`);
      });

      function out(p, base, part, what, onHigh, load) {
        if (!p.bp.out) { G.notes.push(`${p.label} is an input only and cannot switch ${part.ref}: move it to a pin that can be an output.`); C(p.key, base, part.ref, `${what}: move it, this pin is an input only`); found(p.key, `${what} (needs an output pin)`); return; }
        const on = onHigh ? "HIGH" : "LOW", off = onHigh ? "LOW" : "HIGH", name = C(p.key, base, part.ref, `${what} (on: ${on})`), pwm = canPwm(p.key), t = load ? load.type : "";
        if (onHigh) G.setup.push(pad(`pinMode(${name}, OUTPUT);`, "starts LOW: off"));
        else { G.setup.push(pad(`digitalWrite(${name}, HIGH);`, "off, before the pin becomes an output")); G.setup.push(`pinMode(${name}, OUTPUT);`); }
        const passive = (t === "buzzer" && load.info && load.info.active === false) || t === "speaker";
        if (passive) G.hints.push(pad(`tone(${name}, 1000, 200);`, `${load.ref}: 1 kHz for 0.2 s`, 40));
        else {
          G.hints.push(pad(`digitalWrite(${name}, ${on});`, `${load ? load.ref : part.ref} on; ${off} switches it off`, 40));
          if (pwm && ["dcmotor", "led", "lamp"].includes(t)) G.hints.push(pad(`analogWrite(${name}, ${onHigh ? 128 : 127});`, `${load.ref} at half power (0 to 255${onHigh ? "" : ", 255 is off here"})`, 40));
        }
        found(p.key, `${what}: output, on is ${on}`);
      }
      function analog(p, base, part, what, quiet) {
        if (p.bp.adc === undefined) { G.notes.push(`${what[0].toUpperCase() + what.slice(1)} is on ${p.label}, which has no analogue input: move it to one of ${board.pins.filter(q => q.adc !== undefined).slice(0, 3).map(q => board.pinName(q.key)).join(", ")}…`); C(p.key, base, part.ref, `${what}: move it to an analogue input`); found(p.key, `${what} (needs an analogue input)`); return null; }
        const name = C(p.key, base, part.ref, what, aExpr(p.key)); found(p.key, `${what}: analogRead()`);
        if (!quiet) { const x = v(name); G.reads.push(pad(`int ${x} = analogRead(${name});`, `0 to ${adcTop}`, 44)); G.prints.push([x, x]); }
        return name;
      }
      return G;
    }

    const first = write(null), G = write(first.wants);
    // ---- the text ----
    const L = [], useSerial = serialOk && (G.prints.length || G.serial);
    // comment text broken into lines of 78 characters at most; the lines after the first indented by lead
    const wrap = (text, lead) => { const out = []; let line = "//"; text.split(" ").forEach(w => { if (line.length + 1 + w.length > 78 && line.trim() !== "//") { out.push(line); line = "//" + (lead || ""); } line += " " + w; }); out.push(line); return out; };
    wrap(`${circ.ref ? circ.ref + ", " : ""}${board.name}: written from the circuit. Every wired pin has its constant and is set up, the outputs start switched off${G.prints.length && useSerial ? ", and loop() prints what the inputs read" : ""}. The logic is yours to fill in.`).forEach(x => L.push(x));
    if (!serialOk && G.prints.length) { const w = uart0.filter(k => pinAt.has(k)); G.notes.push(`${list(w.map(k => board.pinName(k)))} ${w.length > 1 ? "are" : "is"} wired, and Serial needs ${w.length > 1 ? "them" : "it"}: nothing is printed.`); }
    G.notes.forEach(n => wrap(`NOTE: ${n}`, "  ").forEach(x => L.push(x)));
    if (G.unknown.length) { L.push("// Not recognised, nothing written for:"); G.unknown.forEach(u => L.push(`//   ${u}`)); }
    if (G.inc.length) { L.push(""); G.inc.forEach(h => L.push(`#include <${h}>`)); }
    const order = new Map(board.pins.map((p, i) => [p.key, i]));
    if (G.consts.length) { L.push(""); G.consts.map((c, i) => [c.key === null ? 1e6 + i : order.get(c.key), c.line]).sort((a, b) => a[0] - b[0]).forEach(c => L.push(c[1])); }
    if (G.globals.length) { L.push(""); G.globals.forEach(c => L.push(c)); }
    G.helpers.forEach(h => { L.push(""); h.forEach(x => L.push(x)); });
    L.push("", "void setup() {");
    if (useSerial) L.push(`  Serial.begin(${baud});`);
    G.setup.forEach(s => L.push("  " + s));
    L.push("}", "", "void loop() {");
    G.body.forEach(s => L.push("  " + s));
    G.reads.forEach(s => L.push("  " + s));
    L.push(G.hints.length ? "  // your logic goes here. How the outputs are switched:" : "  // your logic goes here");
    G.hints.forEach(s => L.push("  //   " + s));
    if (useSerial && (G.prints.length || G.slow.length)) {
      L.push("", "  static unsigned long shown = 0;", pad("  if (millis() - shown >= 500) {", "twice a second: what the inputs read"), "    shown = millis();");
      G.slow.forEach(s => L.push("    " + s));
      G.prints.forEach(([label, expr, digits], k) => { L.push(`    Serial.print("${k ? " " : ""}${label}=");`); L.push(`    Serial.print${k === G.prints.length - 1 ? "ln" : ""}(${expr}${digits !== undefined ? ", " + digits : ""});`); });
      L.push("  }");
    }
    L.push("}", "");
    return { code: L.join("\n"), found: G.found, notes: G.notes, unknown: G.unknown, pins: pins.length, wired: pins.map(p => p.key) };
  }

  // ---- the modules ----
  const MODULE = {
    servo(m, X) {
      const k = X.keyOf(m, "SIG"); if (!k) return;
      const name = X.C(k, "SERVO", m.ref, `servo ${m.ref}'s signal`), o = X.id("servo");
      X.include(X.board.arch === "esp32" ? "ESP32Servo.h" : "Servo.h"); X.G.globals.push(`Servo ${o};`);
      X.G.setup.push(`${o}.attach(${name});`, pad(`${o}.write(90);`, "the middle"));
      X.G.hints.push(pad(`${o}.write(45);`, `${m.ref} to 45 degrees (0 to 180)`, 40)); X.found(k, `servo ${m.ref}: Servo library`);
    },
    irrecv(m, X) {
      const k = X.keyOf(m, "OUT"); if (!k) return;
      const name = X.C(k, "IR", m.ref, `IR receiver ${m.ref}'s output`);
      X.include("IRremote.hpp"); X.G.setup.push(`IrReceiver.begin(${name});`); X.G.serial = true;
      X.G.body.push(pad("if (IrReceiver.decode()) {", "a button of the remote control"));
      if (X.serialOk) X.G.body.push("  Serial.print(\"remote: 0x\");", "  Serial.println(IrReceiver.decodedIRData.command, HEX);");
      X.G.body.push("  IrReceiver.resume();", "}"); X.found(k, `IR receiver ${m.ref}: IRremote library`);
    },
    encoder(m, X) {
      const a = X.keyOf(m, "A"), b = X.keyOf(m, "B"), s = X.keyOf(m, "S1") || X.keyOf(m, "S2");
      const cs = X.side(X.netOf(m, "C"), m, 0), mode = cs === "sup" ? "INPUT" : "INPUT_PULLUP";
      if (cs === "sup") X.G.notes.push(`${m.ref}: its common is on the supply, so A and B need pull-down resistors; the usual way is the common to ground.`);
      if (a && b) {
        const A = X.C(a, "ENC_A", m.ref, `encoder ${m.ref}, A`), B = X.C(b, "ENC_B", m.ref, `encoder ${m.ref}, B`), pos = X.id("position");
        X.G.setup.push(`pinMode(${A}, ${mode});`, `pinMode(${B}, ${mode});`);
        if (X.canIrq(a)) {
          const fn = X.id("onTurn");
          X.G.globals.push(`volatile int ${pos} = 0;`);
          X.G.helpers.push([pad(`void ${fn}() {`, "A has just closed: B still open means clockwise"), `  if (digitalRead(${B}) == HIGH) ${pos}++;`, `  else ${pos}--;`, "}"]);
          X.G.setup.push(`attachInterrupt(digitalPinToInterrupt(${A}), ${fn}, FALLING);`);
          const now = X.id("turned");
          X.G.reads.push("noInterrupts();", pad(`int ${now} = ${pos};`, `detents turned since the start, ${m.ref}`, 44), "interrupts();"); X.G.prints.push([now, now]);
        } else {
          const last = X.id("lastA");
          X.G.globals.push(`int ${pos} = 0;`, `int ${last} = HIGH;`);
          X.G.body.push(pad(`int a = digitalRead(${A});`, `${m.ref}: a step on each falling edge of A`), `if (${last} == HIGH && a == LOW) {`, `  if (digitalRead(${B}) == HIGH) ${pos}++;`, `  else ${pos}--;`, "}", `${last} = a;`);
          X.G.prints.push([pos, pos]);
        }
        X.found(a, `encoder ${m.ref}, A${X.canIrq(a) ? " (interrupt)" : ""}`); X.found(b, `encoder ${m.ref}, B`);
      } else if (a || b) X.G.notes.push(`${m.ref}: both A and B must be wired to pins of this board.`);
      if (s) {
        const S = X.C(s, "ENC_SW", m.ref, `encoder ${m.ref}'s push switch (pressed: LOW)`), x = X.v("pressed");
        X.G.setup.push(`pinMode(${S}, INPUT_PULLUP);`); X.G.reads.push(pad(`bool ${x} = digitalRead(${S}) == LOW;`, `true while ${m.ref}'s knob is pressed`, 44)); X.G.prints.push([x, x]); X.found(s, `encoder ${m.ref}'s switch: INPUT_PULLUP`);
      }
    },
    acs712(m, X) {
      const k = X.keyOf(m, "OUT"); if (!k) return;
      const p = X.pinAt.get(k);
      if (p.bp.adc === undefined) { X.G.notes.push(`${m.ref}'s OUT is on ${p.label}, which has no analogue input: move it.`); X.C(k, "CURRENT", m.ref, `current sensor ${m.ref}: move it to an analogue input`); return; }
      const name = X.C(k, "CURRENT", m.ref, `current sensor ${m.ref}'s OUT`, X.aExpr(k)), sens = (m.info && m.info.sens) || 0.185, vcc = X.board.elec.vcc, x = X.v("amps");
      if (X.board.arch === "avr") X.G.reads.push(pad(`float ${x} = (analogRead(${name}) - ${Math.round((X.adcTop + 1) / 2)}) * ${vcc.toFixed(1)} / ${X.adcTop + 1}.0 / ${sens};`, `${m.ref}: ${Math.round(sens * 1000)} mV for each ampere, half the supply at zero`, 44));
      else X.G.reads.push(pad(`int ${x} = analogRead(${name});`, `${m.ref}: ${Math.round(sens * 1000)} mV for each ampere around half its supply; 0 to ${X.adcTop} here`, 44));
      X.G.prints.push([x, x, X.board.arch === "avr" ? 2 : undefined]); X.found(k, `current sensor ${m.ref}: analogRead()`);
    },
    l298n(m, X) {
      [["A", "ENA", "IN1", "IN2"], ["B", "ENB", "IN3", "IN4"]].forEach(([ch, en, i1, i2]) => {
        const e = X.keyOf(m, en), a = X.keyOf(m, i1), b = X.keyOf(m, i2);
        if (!a && !b && !e) return;
        if (!a || !b) { X.G.notes.push(`${m.ref}: ${i1} and ${i2} must both be wired to pins of this board to turn the motor on OUT${ch === "A" ? "1 and OUT2" : "3 and OUT4"}.`); return; }
        const E = e ? X.C(e, en, m.ref, `${m.ref} ${en}: the speed, PWM`) : null, A = X.C(a, i1, m.ref, `${m.ref} ${i1}`), B = X.C(b, i2, m.ref, `${m.ref} ${i2}`), o = X.id("motor" + ch);
        if (e && !X.canPwm(e)) X.G.notes.push(`${m.ref}'s ${en} is on ${X.board.pinName(e)}, which has no PWM: the motor runs at full speed only. Move it to a PWM pin for the speed.`);
        X.include("L298N.h"); X.G.globals.push(E ? `L298N ${o}(${E}, ${A}, ${B});` : pad(`L298N ${o}(${A}, ${B});`, `${en}'s jumper stays on the module: full speed`));
        if (E) X.G.setup.push(pad(`${o}.setSpeed(200);`, "0 to 255"));
        X.G.hints.push(pad(`${o}.forward();`, `${m.ref}'s motor ${ch}; also backward() and stop()`, 40));
        [e, a, b].filter(Boolean).forEach(k => X.found(k, `motor driver ${m.ref}, channel ${ch}: L298N library`));
      });
    },
    uln2003(m, X) {
      const k = ["IN1", "IN2", "IN3", "IN4"].map(i => X.keyOf(m, i));
      if (k.some(x => !x)) { if (k.some(Boolean)) X.G.notes.push(`${m.ref}: IN1 to IN4 must all be wired to pins of this board.`); return; }
      const n = k.map((x, i) => X.C(x, "IN" + (i + 1), m.ref, `${m.ref} IN${i + 1}`)), o = X.id("stepper"), S = X.id("STEPS");
      const motor = ["A", "B", "C", "D"].map(i => X.others(X.netOf(m, i), m).map(q => q.p).find(q => q.type === "stepper")).find(Boolean), per = (motor && motor.info && motor.info.per) || 2048;
      X.include("Stepper.h"); X.G.globals.push(pad(`const int ${S} = ${per};`, `steps for a turn${motor ? ` of ${motor.ref}` : ""}`), pad(`Stepper ${o}(${S}, ${n[0]}, ${n[2]}, ${n[1]}, ${n[3]});`, "this order of the pins makes the right sequence"));
      X.G.setup.push(pad(`${o}.setSpeed(10);`, "turns a minute"));
      X.G.hints.push(pad(`${o}.step(${S} / 4);`, "a quarter turn; a minus sign turns it back", 40)); k.forEach(x => X.found(x, `stepper driver ${m.ref}: Stepper library`));
    },
    sonar(m, X) {
      const t = X.keyOf(m, "TRIG"), e = X.keyOf(m, "ECHO");
      if (!t || !e) { if (t || e) X.G.notes.push(`${m.ref}: TRIG and ECHO must both be wired to pins of this board.`); return; }
      const T = X.C(t, "TRIG", m.ref, `ranger ${m.ref} TRIG`), E = X.C(e, "ECHO", m.ref, `ranger ${m.ref} ECHO`), o = X.id("sonar"), x = X.v("cm");
      X.include("NewPing.h"); X.G.globals.push(pad(`NewPing ${o}(${T}, ${E}, 400);`, "the farthest it waits for, cm"));
      X.G.slow.push(pad(`unsigned int ${x} = ${o}.ping_cm();`, `${m.ref}: 0 when nothing came back`)); X.G.prints.push([x, x]); X.G.serial = true;
      [t, e].forEach(k => X.found(k, `ultrasonic ranger ${m.ref}: NewPing library`));
    },
    irdist(m, X) {
      const k = X.keyOf(m, "VO"); if (!k) return;
      const p = X.pinAt.get(k), model = String(m.params.model || "GP2Y0A21YK0F");
      if (p.bp.adc === undefined) { X.G.notes.push(`${m.ref}'s VO is on ${p.label}, which has no analogue input: move it.`); X.C(k, "IR_DIST", m.ref, `distance sensor ${m.ref}: move it to an analogue input`); return; }
      const name = X.C(k, "IR_DIST", m.ref, `distance sensor ${m.ref}'s VO`, X.aExpr(k)), o = X.id("sharp"), x = X.v("cm");
      if (X.board.arch === "avr") {
        X.include("SharpIR.h"); X.G.globals.push(`SharpIR ${o}(SharpIR::${model}, ${name});`);
        X.G.reads.push(pad(`int ${x} = ${o}.getDistance();`, `${m.ref}: cm, from its curve (5 V boards)`, 44)); X.found(k, `distance sensor ${m.ref}: SharpIR library`);
      } else {
        X.G.reads.push(pad(`int ${x} = analogRead(${name});`, `${m.ref}: higher when nearer (0 to ${X.adcTop})`, 44)); X.found(k, `distance sensor ${m.ref}: analogRead()`);
      }
      X.G.prints.push([x, x]);
    },
    envmod(m, X) {
      const model = String(m.params.model || "MQ-2"), gas = /^MQ/.test(model), tag = gas ? "GAS" : /RAIN/.test(model) ? "RAIN" : "SOIL";
      const d = X.keyOf(m, "DO"), a = X.keyOf(m, "AO");
      if (d) {
        const D = X.C(d, tag + "_DO", m.ref, `${m.ref} DO (LOW: ${gas ? "gas past the trimmer" : "wet"})`), x = X.v(gas ? "gas" : /RAIN/.test(model) ? "raining" : "wet");
        X.G.setup.push(`pinMode(${D}, INPUT);`); X.G.reads.push(pad(`bool ${x} = digitalRead(${D}) == LOW;`, `${m.ref}: ${gas ? "gas past the trimmer" : "wet past the trimmer"}`, 44)); X.G.prints.push([x, x]); X.found(d, `${m.ref}: digitalRead()`);
      }
      if (a) {
        const p = X.pinAt.get(a);
        if (p.bp.adc === undefined) { X.G.notes.push(`${m.ref}'s AO is on ${p.label}, which has no analogue input: move it.`); X.C(a, tag + "_AO", m.ref, `${m.ref} AO: move it to an analogue input`); }
        else { const A = X.C(a, tag + "_AO", m.ref, `${m.ref} AO`, X.aExpr(a)), x = X.v(gas ? "level" : "moisture"); X.G.reads.push(pad(`int ${x} = analogRead(${A});`, `${m.ref}: ${gas ? "higher with more gas" : "lower when wetter"}`, 44)); X.G.prints.push([x, x]); X.found(a, `${m.ref}: analogRead()`); }
      }
      if (gas && X.netOf(m, "VCC") && !X.isSup(X.netOf(m, "VCC"))) X.G.notes.push(`${m.ref}'s heater needs 5 V and about 150 mA: feed VCC from the 5 V supply.`);
    },
    linesens(m, X) {
      const model = String(m.params.model || "TCRT5000");
      if (/^QTR/.test(model)) {
        const ks = ["1", "2", "3", "4", "5", "6", "7", "8"].map(i => X.keyOf(m, i)), w = ks.map((k, i) => [k, i]).filter(q => q[0]);
        if (!w.length) return;
        const rc = /RC/.test(model), o = X.id("qtr"), arr = X.id("values"), pos = X.v("line");
        const names = w.map(([k, i]) => X.C(k, "QTR" + (i + 1), m.ref, `${m.ref} sensor ${i + 1}`, rc ? undefined : X.aExpr(k)));
        if (!rc) w.forEach(([k, i]) => { if (X.pinAt.get(k).bp.adc === undefined) X.G.notes.push(`${m.ref}'s sensor ${i + 1} is on ${X.pinAt.get(k).label}, which has no analogue input: a QTR-8A needs analogue pins.`); });
        const le = X.keyOf(m, "LEDON");
        X.include("QTRSensors.h"); X.G.globals.push(`QTRSensors ${o};`, `uint16_t ${arr}[${w.length}];`);
        X.G.setup.push(`${o}.setType${rc ? "RC" : "Analog"}();`, `${o}.setSensorPins((const uint8_t[]){${names.join(", ")}}, ${w.length});`);
        if (le) { const L = X.C(le, "QTR_LEDON", m.ref, `${m.ref} LEDON`); X.G.setup.push(`${o}.setEmitterPin(${L});`); X.found(le, `line sensor ${m.ref}, LEDs`); }
        X.G.setup.push(pad(`for (int i = 0; i < 400; i++) ${o}.calibrate();`, "move it over the line and the floor now"));
        X.G.reads.push(pad(`uint16_t ${pos} = ${o}.readLineBlack(${arr});`, `${m.ref}: 0 to ${(w.length - 1) * 1000}, the line's place`, 44)); X.G.prints.push([pos, pos]);
        w.forEach(([k]) => X.found(k, `line sensor ${m.ref}: QTRSensors library`));
        return;
      }
      const d = X.keyOf(m, model === "FC-51" ? "OUT" : "DO"), a = X.keyOf(m, "AO");
      if (d) {
        const D = X.C(d, model === "FC-51" ? "OBSTACLE" : "LINE", m.ref, `${m.ref} ${model === "FC-51" ? "OUT" : "DO"} (LOW: it sees something)`), x = X.v(model === "FC-51" ? "obstacle" : "white");
        X.G.setup.push(`pinMode(${D}, INPUT);`); X.G.reads.push(pad(`bool ${x} = digitalRead(${D}) == LOW;`, `${m.ref}: ${model === "FC-51" ? "something in front" : "light floor under it (black: HIGH)"}`, 44)); X.G.prints.push([x, x]); X.found(d, `${m.ref}: digitalRead()`);
      }
      if (a) {
        const p = X.pinAt.get(a);
        if (p.bp.adc === undefined) { X.G.notes.push(`${m.ref}'s AO is on ${p.label}, which has no analogue input: move it.`); X.C(a, "LINE_A", m.ref, `${m.ref} AO: move it to an analogue input`); }
        else { const A = X.C(a, "LINE_A", m.ref, `${m.ref} AO`, X.aExpr(a)), x = X.v("reflect"); X.G.reads.push(pad(`int ${x} = analogRead(${A});`, `${m.ref}: lower over white, higher over black`, 44)); X.G.prints.push([x, x]); X.found(a, `${m.ref}: analogRead()`); }
      }
    },
    hall(m, X) {
      const k = X.keyOf(m, "OUT"); if (!k) return;
      const lin = String(m.params.model || "A3144") !== "A3144";
      if (!lin) {
        const name = X.C(k, "HALL", m.ref, `Hall switch ${m.ref}'s OUT (LOW: a magnet is near)`), x = X.v("magnet");
        X.G.setup.push(pad(`pinMode(${name}, INPUT_PULLUP);`, "its open collector needs a pull-up")); X.G.reads.push(pad(`bool ${x} = digitalRead(${name}) == LOW;`, `${m.ref}: a south pole is near`, 44)); X.G.prints.push([x, x]);
        X.found(k, `Hall switch ${m.ref}: digitalRead()`); return;
      }
      const p = X.pinAt.get(k);
      if (p.bp.adc === undefined) { X.G.notes.push(`${m.ref}'s OUT is on ${p.label}, which has no analogue input: move it.`); X.C(k, "HALL", m.ref, `Hall sensor ${m.ref}: move it to an analogue input`); return; }
      const name = X.C(k, "HALL", m.ref, `Hall sensor ${m.ref}'s OUT`, X.aExpr(k)), x = X.v("field");
      X.G.reads.push(pad(`int ${x} = analogRead(${name});`, `${m.ref}: ${/SS49E/.test(m.params.model) ? "the middle with no field" : "1 V with no field"} (0 to ${X.adcTop})`, 44)); X.G.prints.push([x, x]); X.found(k, `Hall sensor ${m.ref}: analogRead()`);
    },
    endstop(m, X) {
      const micro = !m.params.model || m.params.model === "KW12";
      const k = micro ? X.keyOf(m, "NO") || X.keyOf(m, "NC") : X.keyOf(m, "SIG"); if (!k) return;
      const nc = micro && !X.keyOf(m, "NO"), name = X.C(k, "ENDSTOP", m.ref, `end stop ${m.ref}`), x = X.v("hit");
      X.G.setup.push(micro ? pad(`pinMode(${name}, INPUT_PULLUP);`, "COM to ground") : `pinMode(${name}, INPUT);`);
      X.G.reads.push(pad(`bool ${x} = digitalRead(${name}) == ${micro && !nc ? "LOW" : "HIGH"};`, `${m.ref} is hit`, 44)); X.G.prints.push([x, x]);
      X.found(k, `end stop ${m.ref}: digitalRead()`);
    },
    touch(m, X) {
      const k = X.keyOf(m, "I/O"); if (!k) return;
      const name = X.C(k, "TOUCH", m.ref, `touch pad ${m.ref} (HIGH: touched)`), x = X.v("touched");
      X.G.setup.push(`pinMode(${name}, INPUT);`); X.G.reads.push(pad(`bool ${x} = digitalRead(${name}) == HIGH;`, `${m.ref}: a finger on the pad`, 44)); X.G.prints.push([x, x]);
      X.found(k, `touch pad ${m.ref}: digitalRead()`);
    },
    presence(m, X) {
      const k = X.keyOf(m, "OUT"); if (!k) return;
      const name = X.C(k, "MOTION", m.ref, `motion sensor ${m.ref}'s OUT (HIGH: movement)`), x = X.v("motion");
      X.G.setup.push(`pinMode(${name}, INPUT);`); X.G.reads.push(pad(`bool ${x} = digitalRead(${name}) == HIGH;`, `${m.ref}: something moved (stays HIGH for its hold time)`, 44)); X.G.prints.push([x, x]);
      X.found(k, `motion sensor ${m.ref}: digitalRead()`);
    },
    stepdrv(m, X) {
      const s = X.keyOf(m, "STEP"), d = X.keyOf(m, "DIR"), e = X.keyOf(m, "EN");
      if (!s || !d) { if (s || d || e) X.G.notes.push(`${m.ref}: STEP and DIR must both be wired to pins of this board.`); return; }
      const S = X.C(s, "STEP", m.ref, `${m.ref} STEP`), D = X.C(d, "DIR", m.ref, `${m.ref} DIR`), o = X.id("stepper");
      X.include("AccelStepper.h"); X.G.globals.push(`AccelStepper ${o}(AccelStepper::DRIVER, ${S}, ${D});`);
      if (e) { const E = X.C(e, "ENABLE", m.ref, `${m.ref} EN (LOW: the driver is on)`); X.G.setup.push(`pinMode(${E}, OUTPUT);`, pad(`digitalWrite(${E}, LOW);`, "the driver on")); X.found(e, `stepper driver ${m.ref}, enable`); }
      X.G.setup.push(pad(`${o}.setMaxSpeed(800);`, "steps a second"), pad(`${o}.setAcceleration(400);`, "steps a second, each second"));
      X.G.body.push(pad(`${o}.run();`, `${m.ref}: makes the steps that are due; call it as often as you can`));
      X.G.hints.push(pad(`${o}.moveTo(200);`, "go to step 200, with the ramp", 40)); [s, d].forEach(x => X.found(x, `stepper driver ${m.ref}: AccelStepper library`));
    },
    logic(m, X) {
      if (!/595/.test(String(m.params.model || ""))) return;
      const d = X.keyOf(m, "DS"), c = X.keyOf(m, "SHCP"), l = X.keyOf(m, "STCP");
      if (!d || !c || !l) { if (d || c || l) X.G.notes.push(`${m.ref}: DS, SHCP and STCP must all be wired to pins of this board.`); return; }
      const D = X.C(d, "DATA", m.ref, `${m.ref} DS`), K = X.C(c, "CLOCK", m.ref, `${m.ref} SHCP`), T = X.C(l, "LATCH", m.ref, `${m.ref} STCP`), fn = X.id("write595");
      X.G.helpers.push([pad(`void ${fn}(byte bits) {`, `${m.ref}: bit 0 is Q0`), `  digitalWrite(${T}, LOW);`, `  shiftOut(${D}, ${K}, MSBFIRST, bits);`, pad(`  digitalWrite(${T}, HIGH);`, "the outputs change here"), "}"]);
      X.G.setup.push(`pinMode(${D}, OUTPUT);`, `pinMode(${K}, OUTPUT);`, `pinMode(${T}, OUTPUT);`, pad(`${fn}(0);`, "all outputs off"));
      X.G.hints.push(pad(`${fn}(0b00000101);`, `${m.ref}: Q0 and Q2 high`, 40)); [d, c, l].forEach(x => X.found(x, `shift register ${m.ref}: shiftOut()`));
    },
    chip(m, X) {
      const model = String(m.params.model || "DS18B20"), G = X.G, par = m.params;
      if (model === "DS18B20") {
        const k = X.keyOf(m, "DQ"); if (!k) return;
        const first = !G.ids.has("sensors"), name = X.C(k, "ONE_WIRE", m.ref, `${m.ref} DQ (needs 4.7 k to the supply)`);
        if (!X.pinAt.get(k).pulls.some(q => q.dir === "up")) G.notes.push(`${m.ref}'s data line needs a 4.7 k resistor to the supply: none is drawn on ${X.board.pinName(k)}.`);
        if (!first) return;
        const bus = X.id("bus"), o = X.id("sensors"), x = X.id("celsius");
        X.include("OneWire.h"); X.include("DallasTemperature.h"); G.globals.push(`OneWire ${bus}(${name});`, `DallasTemperature ${o}(&${bus});`); G.setup.push(`${o}.begin();`);
        G.slow.push(pad(`${o}.requestTemperatures();`, "takes up to 0.75 s"), `float ${x} = ${o}.getTempCByIndex(0);`); G.prints.push([x, x, 1]); G.serial = true; X.found(k, `thermometer ${m.ref}: DallasTemperature library`);
      } else if (model === "INA219") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("ina"), a = { 41: 0x41, 44: 0x44, 45: 0x45 }[par.addr] || 0x40;
        X.include("Adafruit_INA219.h"); G.globals.push(a === 0x40 ? `Adafruit_INA219 ${o};` : pad(`Adafruit_INA219 ${o}(${hex(a)});`, "its address, as set in the part"));
        G.setup.push(`${o}.begin();`); G.prints.push([`${o}_V`, `${o}.getBusVoltage_V()`, 2], [`${o}_mA`, `${o}.getCurrent_mA()`, 1]); X.found(null, `current monitor ${m.ref} at ${hex(a)}: Adafruit INA219 library`);
      } else if (model === "PCA9685") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("pwm"), a = parseInt(par.addr || "40", 16) || 0x40;
        X.include("Adafruit_PWMServoDriver.h"); G.globals.push(a === 0x40 ? `Adafruit_PWMServoDriver ${o};` : pad(`Adafruit_PWMServoDriver ${o}(${hex(a)});`, "its address, as set in the part"));
        G.setup.push(`${o}.begin();`, pad(`${o}.setPWMFreq(50);`, "50 Hz for servos"));
        Array.from({ length: 16 }, (_, k) => k).filter(k => X.netOf(m, "PWM" + k)).forEach(k => G.setup.push(pad(`${o}.writeMicroseconds(${k}, 1500);`, `output ${k}: a servo to its middle`)));
        X.found(null, `servo driver ${m.ref} at ${hex(a)}: Adafruit PWM Servo Driver library`);
      } else if (model === "MCP3008") {
        const cs = X.keyOf(m, "CS"); if (!cs) return;
        const o = X.id("adc"), csn = X.C(cs, "ADC_CS", m.ref, `${m.ref} CS`);
        X.include("SPI.h"); X.include("Adafruit_MCP3008.h"); G.globals.push(`Adafruit_MCP3008 ${o};`); G.setup.push(pad(`${o}.begin(${csn});`, "hardware SPI: CLK to SCK, DIN to MOSI, DOUT to MISO"));
        Array.from({ length: 8 }, (_, k) => k).filter(k => X.netOf(m, "CH" + k)).forEach(k => { const x = X.id(`ch${k}`); G.reads.push(pad(`int ${x} = ${o}.readADC(${k});`, `${m.ref} CH${k}: 0–1023 of VREF`, 44)); G.prints.push([x, x]); });
        G.serial = true; X.found(cs, `ADC ${m.ref}: Adafruit MCP3008 library`);
      } else if (model === "DHT11" || model === "DHT22") {
        const k = X.keyOf(m, "DATA"); if (!k) return;
        const o = X.id("dht"), pin = X.C(k, "DHT_PIN", m.ref, `${m.ref} DATA`), h = X.id("humidity"), t = X.id("celsius");
        X.include("DHT.h"); G.globals.push(`DHT ${o}(${pin}, ${model});`); G.setup.push(`${o}.begin();`);
        G.reads.push(pad(`float ${h} = ${o}.readHumidity();`, `${m.ref}: % (NAN when it did not answer; at most every 2 s)`, 44), pad(`float ${t} = ${o}.readTemperature();`, `${m.ref}: °C`, 44));
        G.prints.push([h, h, 1], [t, t, 1]); G.serial = true; X.found(k, `${model} ${m.ref}: DHT sensor library (Adafruit)`);
      } else if (model === "BH1750") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("light"), an = X.netOf(m, "ADDR"), a = an && X.isSup(an) ? 0x5c : 0x23, x = X.id("lux");
        X.include("BH1750.h"); G.globals.push(`BH1750 ${o};`); G.setup.push(pad(`${o}.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, ${hex(a)});`, "ADDR low or open: 0x23, high: 0x5C"));
        G.reads.push(pad(`float ${x} = ${o}.readLightLevel();`, `${m.ref}: lux (a new value every 120 ms)`, 44)); G.prints.push([x, x, 1]); G.serial = true;
        X.found(null, `light sensor ${m.ref} at ${hex(a)}: BH1750 library (Christopher Laws)`);
      } else if (model === "AHT20") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("aht"), h = X.id("humidity"), t = X.id("temp");
        X.include("Adafruit_AHTX0.h"); G.globals.push(`Adafruit_AHTX0 ${o};`); G.setup.push(`${o}.begin();`);
        G.reads.push(pad(`sensors_event_t ${h}, ${t};`, `${m.ref}: one measurement fills both`, 44), `${o}.getEvent(&${h}, &${t});`);
        G.prints.push([h, `${h}.relative_humidity`, 1], [t, `${t}.temperature`, 2]); G.serial = true; X.found(null, `temperature and humidity sensor ${m.ref} at 0x38: Adafruit AHTX0 library`);
      } else if (model === "SHT31") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("sht"), an = X.netOf(m, "ADDR"), a = an && X.isSup(an) ? 0x45 : 0x44, t = X.id("celsius"), h = X.id("humidity");
        X.include("Adafruit_SHT31.h"); G.globals.push(`Adafruit_SHT31 ${o};`); G.setup.push(pad(`${o}.begin(${hex(a)});`, "ADDR low or open: 0x44, high: 0x45"));
        G.reads.push(pad(`float ${t} = ${o}.readTemperature();`, `${m.ref}: °C`, 44), pad(`float ${h} = ${o}.readHumidity();`, `${m.ref}: %`, 44));
        G.prints.push([t, t, 2], [h, h, 1]); G.serial = true; X.found(null, `temperature and humidity sensor ${m.ref} at ${hex(a)}: Adafruit SHT31 library`);
      } else if (model === "DS3231" || model === "DS1307") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("rtc"), x = X.id("now");
        X.include("RTClib.h"); G.globals.push(`RTC_${model} ${o};`); G.setup.push(`${o}.begin();`);
        G.setup.push(pad(model === "DS3231" ? `if (${o}.lostPower()) ${o}.adjust(DateTime(F(__DATE__), F(__TIME__)));` : `if (!${o}.isrunning()) ${o}.adjust(DateTime(F(__DATE__), F(__TIME__)));`, "a new clock gets the time the sketch was built"));
        G.reads.push(pad(`DateTime ${x} = ${o}.now();`, `${m.ref}: the date and time`, 44)); G.prints.push([x, `${x}.timestamp()`]); G.serial = true;
        X.found(null, `real-time clock ${m.ref} at 0x68: RTClib`);
      } else if (model === "MCP23017") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("mcp");
        X.include("Adafruit_MCP23X17.h"); G.globals.push(`Adafruit_MCP23X17 ${o};`);
        G.setup.push(pad(`${o}.begin_I2C(0x20);`, "A0–A2 to ground; each one to VDD adds 1, 2, 4"));
        Array.from({ length: 16 }, (_, k) => k).filter(k => X.netOf(m, (k < 8 ? "GPA" : "GPB") + (k & 7))).forEach(k => G.setup.push(pad(`${o}.pinMode(${k}, INPUT_PULLUP);`, `${k < 8 ? "GPA" : "GPB"}${k & 7}: an input (OUTPUT to drive it)`)));
        { const x = X.id("pins"); G.reads.push(pad(`uint16_t ${x} = ${o}.readGPIOAB();`, `${m.ref}: bit n = pin n (GPA0–7, then GPB0–7)`, 44)); G.prints.push([x, x]); G.serial = true; } X.found(null, `I/O expander ${m.ref}: Adafruit MCP23017 library`);
      } else if (model === "PCF8574") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("pcf"), a = par.addr === "A" ? 0x38 : 0x20;
        X.include("PCF8574.h"); G.globals.push(pad(`PCF8574 ${o}(${hex(a)});`, "A0–A2 to ground; each one to VDD adds 1, 2, 4"));
        G.setup.push(pad(`${o}.begin();`, "all pins 1: weak highs that read buttons to ground"));
        { const x = X.id("pins"); G.reads.push(pad(`uint8_t ${x} = ${o}.read8();`, `${m.ref}: bit n = P${"n"}`, 44)); G.prints.push([x, x]); G.serial = true; } X.found(null, `I/O expander ${m.ref} at ${hex(a)}: PCF8574 library (Rob Tillaart)`);
      } else if (model === "INA226") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("ina"), a = { 41: 0x41, 44: 0x44, 45: 0x45 }[par.addr] || 0x40, rs = +par.shunt > 0 ? +par.shunt : 0.1;
        X.include("INA226.h"); G.globals.push(pad(`INA226 ${o}(${hex(a)});`, "its address, as set in the part"));
        G.setup.push(`${o}.begin();`, pad(`${o}.setMaxCurrentShunt(${+(0.08 / rs).toFixed(3)}, ${rs});`, "the most current it reads, and its shunt"));
        G.prints.push([`${o}_V`, `${o}.getBusVoltage()`, 3], [`${o}_mA`, `${o}.getCurrent_mA()`, 1]); X.found(null, `current monitor ${m.ref} at ${hex(a)}: INA226 library (Rob Tillaart)`);
      } else if (model === "INA3221") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("ina"), a = { 41: 0x41, 42: 0x42, 43: 0x43 }[par.addr] || 0x40, rs = +par.shunt > 0 ? +par.shunt : 0.1;
        X.include("Adafruit_INA3221.h"); G.globals.push(`Adafruit_INA3221 ${o};`);
        G.setup.push(`${o}.begin(${hex(a)});`, pad(`for (int ch = 0; ch < 3; ch++) ${o}.setShuntResistance(ch, ${rs});`, "the module's shunts (the library assumes 0.05)"));
        [1, 2, 3].filter(c => X.netOf(m, `IN${c}-`)).forEach(c => G.prints.push([`${o}_V${c}`, `${o}.getBusVoltage(${c - 1})`, 3], [`${o}_mA${c}`, `${o}.getCurrentAmps(${c - 1}) * 1000`, 1]));
        X.found(null, `three-channel current monitor ${m.ref} at ${hex(a)}: Adafruit INA3221 library`);
      } else if (model === "MAX17048") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("lipo");
        X.include("Adafruit_MAX1704X.h"); G.globals.push(`Adafruit_MAX17048 ${o};`); G.setup.push(pad(`${o}.begin();`, "it answers only with a cell on CELL"));
        G.prints.push([`${o}_V`, `${o}.cellVoltage()`, 3], [`${o}_pct`, `${o}.cellPercent()`, 1]); X.found(null, `fuel gauge ${m.ref} at 0x36: Adafruit MAX1704X library`);
      } else if (model === "ADS1115") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("ads"), an = X.netOf(m, "ADDR");
        const a = 0x48 + (an ? (X.isSup(an) ? 1 : an === X.netOf(m, "SDA") ? 2 : an === X.netOf(m, "SCL") ? 3 : 0) : ({ vdd: 1, sda: 2, scl: 3 }[par.addr] || 0));
        X.include("Adafruit_ADS1X15.h"); G.globals.push(`Adafruit_ADS1115 ${o};`); G.setup.push(pad(`${o}.begin(${hex(a)});`, "full scale is 6.144 V until setGain() is called"));
        ["A0", "A1", "A2", "A3"].forEach((ch, i) => { if (X.netOf(m, ch) && !X.isGnd(X.netOf(m, ch))) G.prints.push([`${o}${i}`, `${o}.computeVolts(${o}.readADC_SingleEnded(${i}))`, 3]); });
        X.found(null, `converter ${m.ref} at ${hex(a)}: Adafruit ADS1X15 library`);
      } else if (model === "MCP4725") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("dac"), a = (par.addr === "62" ? 0x62 : 0x60) | (X.high(m, "A0") ? 1 : 0);
        X.include("Adafruit_MCP4725.h"); G.globals.push(`Adafruit_MCP4725 ${o};`); G.setup.push(`${o}.begin(${hex(a)});`, pad(`${o}.setVoltage(0, false);`, "0 V out"));
        G.hints.push(pad(`${o}.setVoltage(2048, false);`, `${m.ref}: 0 to 4095 is 0 V to its supply`, 40)); X.found(null, `DAC ${m.ref} at ${hex(a)}: Adafruit MCP4725 library`);
      } else if (model === "HX711") {
        const d = X.keyOf(m, "DT"), k = X.keyOf(m, "SCK");
        if (!d || !k) { G.notes.push(`${m.ref}: DT and SCK must both be wired to pins of this board.`); return; }
        const D = X.C(d, "HX_DT", m.ref, `${m.ref} DT (data)`), K = X.C(k, "HX_SCK", m.ref, `${m.ref} SCK (clock)`), o = X.id("scale"), x = X.v("grams");
        X.include("HX711.h"); G.globals.push(`HX711 ${o};`);
        G.setup.push(`${o}.begin(${D}, ${K});`, pad(`${o}.set_scale(420.0);`, "the reading for one gram: put a known weight on and divide"), pad(`${o}.tare();`, "nothing on the scale at start-up"));
        G.slow.push(pad(`float ${x} = ${o}.get_units(5);`, `${m.ref}: five readings, half a second`)); G.prints.push([x, x, 1]); G.serial = true;
        [d, k].forEach(q => X.found(q, `load cell amplifier ${m.ref}: HX711 library`));
      } else if (model === "AS5048B") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("enc"), x = X.v("deg");
        X.include("ams_as5048b.h"); G.globals.push(`AMS_AS5048B ${o};`);
        G.setup.push(pad(`${o}.begin();`, "0x40 with A1 and A2 low"));
        G.reads.push(pad(`float ${x} = ${o}.angleR(U_DEG, true);`, `${m.ref}: the magnet's angle, degrees`, 44)); G.prints.push([x, x, 1]); G.serial = true;
        X.found(null, `angle sensor ${m.ref} at 0x40: AMS_AS5048B library`);
      } else if (model === "MPR121") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("cap"), x = X.v("keys");
        X.include("Adafruit_MPR121.h"); G.globals.push(`Adafruit_MPR121 ${o};`);
        G.setup.push(`if (!${o}.begin(0x5A)) {`);
        if (X.serialOk) G.setup.push(`  Serial.println("${m.ref} (MPR121) did not answer");`);
        G.setup.push("  while (1) {}", "}");
        G.reads.push(pad(`uint16_t ${x} = ${o}.touched();`, `${m.ref}: bit n set = electrode n touched`, 44)); G.prints.push([x, x]); G.serial = true;
        X.found(null, `touch sensor ${m.ref} at 0x5A: Adafruit_MPR121 library`);
      } else if (model === "VL53L0X" || model === "VL53L1X") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("tof"), x = X.v("mm"), l1 = model === "VL53L1X";
        X.include(model + ".h"); G.globals.push(`${model} ${o};`);
        G.setup.push(pad(`${o}.setTimeout(500);`, "ms"), `if (!${o}.init()) {`);
        if (X.serialOk) G.setup.push(`  Serial.println("${m.ref} (${model}) did not answer");`);
        G.setup.push("  while (1) {}", "}");
        if (l1) G.setup.push(pad(`${o}.setDistanceMode(VL53L1X::Long);`, "up to 4 m"), pad(`${o}.startContinuous(50);`, "a reading every 50 ms"));
        else G.setup.push(pad(`${o}.startContinuous();`, "back to back, about 33 ms each"));
        G.reads.push(pad(`int ${x} = ${o}.read${l1 ? "" : "RangeContinuousMillimeters"}();`, `${m.ref}: distance, mm`, 44)); G.prints.push([x, x]); G.serial = true;
        X.found(null, `distance sensor ${m.ref} at 0x29: Pololu ${model} library`);
      } else if (model === "PT2258") {
        X.needWire(m, "SDA", "SCL"); const a = 0x40 | (X.high(m, "CODE2") ? 2 : 0) | (X.high(m, "CODE1") ? 4 : 0), A = X.id("PT2258"), fn = X.id("setVolume");
        G.consts.push({ key: null, line: pad(`const byte ${A} = ${hex(a)};`, `${m.ref}'s I2C address, from CODE1 and CODE2`) });
        G.helpers.push([pad(`void ${fn}(int dB) {`, `${m.ref}: all six channels, 0 to 79 dB down`), "  dB = constrain(dB, 0, 79);", `  Wire.beginTransmission(${A});`, pad("  Wire.write(0xD0 | (dB / 10));", "the tens and the units, in one transmission"), "  Wire.write(0xE0 | (dB % 10));", "  Wire.endTransmission();", "}"]);
        G.setup.push(pad("delay(300);", `${m.ref} needs 200 ms after power-up`), `Wire.beginTransmission(${A});`, pad("Wire.write(0xC0);", "clears its registers"), "Wire.endTransmission();", pad(`${fn}(40);`, "quiet at the start"));
        G.hints.push(pad(`${fn}(20);`, `${m.ref}: 20 dB down`, 40)); X.found(null, `volume control ${m.ref} at ${hex(a)}: Wire`);
      } else if (model === "MUSES72320") {
        X.needSpi(m, "CLOCK", "DATA");
        const k = X.keyOf(m, "LATCH"); if (!k) { G.notes.push(`${m.ref}: its LATCH must be wired to a pin of this board.`); return; }
        const LA = X.C(k, "LATCH", m.ref, `${m.ref} LATCH (the frame is taken as it rises)`), fn = X.id("setVolume"), adr = (X.high(m, "ADR2") ? 4 : 0) | (X.high(m, "ADR1") ? 2 : 0) | (X.high(m, "ADR0") ? 1 : 0);
        G.setup.unshift(`pinMode(${LA}, OUTPUT);`, pad(`digitalWrite(${LA}, HIGH);`, "idle"));
        G.helpers.push([pad(`void ${fn}(float dB) {`, `${m.ref}: 0 down to -111.5 dB, both channels`), pad("  int n = 0x10 + (int)(-dB * 2 + 0.5);", "0x10 is 0 dB, each step 0.5 dB"), pad("  if (n > 0xEF) n = 0;", "past -111.5 dB: mute"),
          ...[0, 2].map(reg => [`  digitalWrite(${LA}, LOW);`, "  SPI.transfer(n);", pad(`  SPI.transfer(0x${(reg << 4 | adr).toString(16).padStart(2, "0")});`, `${reg ? "right" : "left"} attenuation, chip address ${adr}`), `  digitalWrite(${LA}, HIGH);`]).flat(), "}"]);
        G.setup.push(pad(`${fn}(-40.0);`, "it starts muted: quiet, not silent")); G.hints.push(pad(`${fn}(-20.0);`, `${m.ref}: -20 dB`, 40));
        X.found(k, `volume control ${m.ref}: SPI, LATCH as chip select`);
      } else if (model === "SI5351") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("si5351");
        X.include("si5351.h"); G.globals.push(`Si5351 ${o};`);
        G.setup.push(pad(`${o}.init(SI5351_CRYSTAL_LOAD_8PF, 0, 0);`, `the module's ${+par.xtal || 25} MHz crystal`), pad(`${o}.set_freq(1000000000ULL, SI5351_CLK0);`, "10 MHz: hundredths of a hertz"), pad(`${o}.drive_strength(SI5351_CLK0, SI5351_DRIVE_8MA);`, "the strongest output"));
        G.hints.push(pad(`${o}.set_freq(714000000ULL, SI5351_CLK1);`, `${m.ref}: CLK1 at 7.14 MHz`, 40)); X.found(null, `clock generator ${m.ref} at 0x60: Etherkit Si5351 library`);
      } else if (model === "TEA5767" || model === "RDA5807M") {
        // the first station of the part's own list (MHz/tone), else 100.0 MHz
        X.needWire(m, "SDA", "SCL"); const f0 = parseFloat(String(par.stations || "").split(/[,;]/)[0]) || (par.stations ? 100 : 88.3), mhz = (Math.round(f0 * 10) / 10).toFixed(1);
        if (model === "TEA5767") {
          const o = X.id("radio"); X.include("TEA5767Radio.h"); G.globals.push(`TEA5767Radio ${o};`);
          G.setup.push(pad(`${o}.setFrequency(${mhz});`, `MHz: five bytes to 0x60, then 100 ms`)); G.hints.push(pad(`${o}.setFrequency(104.5);`, `${m.ref}: another station`, 40));
          X.found(null, `FM radio ${m.ref} at 0x60: TEA5767Radio library (Simon Monk)`);
        } else {
          const o = X.id("rx"); X.include("RDA5807.h"); G.globals.push(`RDA5807 ${o};`);
          G.setup.push(pad(`${o}.setup();`, "powers it up (32.768 kHz crystal)"), pad(`${o}.setVolume(8);`, "0 to 15 (0 mutes)"), pad(`${o}.setFrequency(${Math.round(f0 * 100)});`, `${mhz} MHz, in tens of kHz`));
          G.hints.push(pad(`${o}.seek(RDA_SEEK_WRAP, RDA_SEEK_UP);`, `${m.ref}: the next station up`, 40), pad(`int rssi = ${o}.getRssi();`, `${m.ref}: signal strength`, 40));
          X.found(null, `FM radio ${m.ref} at 0x10/0x11: PU2CLR RDA5807 library`);
        }
      } else if (model === "SI4735") {
        X.needWire(m, "SDA", "SCL");
        const k = X.keyOf(m, "RST"); if (!k) { G.notes.push(`${m.ref}: its RST must be wired to a pin of this board (the library resets the chip on it).`); return; }
        const RS = X.C(k, "SI4735_RESET", m.ref, `${m.ref} RST`), o = X.id("rx"), f0 = parseFloat(String(par.stations || "").split(/[,;]/)[0]) || 88.3, fm = f0 >= 30;
        X.include("SI4735.h"); G.globals.push(`SI4735 ${o};`);
        G.setup.push(pad(`${o}.setup(${RS}, ${fm ? 0 : 1});`, `resets it on RST and powers it up in ${fm ? "FM" : "AM"}`),
          fm ? pad(`${o}.setFM(8400, 10800, ${Math.round(f0 * 100)}, 10);`, `84–108 MHz, start at ${f0.toFixed(1)} MHz, 100 kHz steps`) : pad(`${o}.setAM(520, 1710, ${Math.round(f0 * 1000)}, 10);`, `520–1710 kHz, start at ${Math.round(f0 * 1000)} kHz`),
          pad(`${o}.setVolume(45);`, "0 to 63"));
        G.hints.push(pad(`${o}.seekStationUp();`, `${m.ref}: the next station up`, 40), pad(`${o}.getCurrentReceivedSignalQuality(); int rssi = ${o}.getCurrentRSSI();`, `${m.ref}: signal strength`, 40));
        X.found(k, `radio ${m.ref}: PU2CLR SI4735 library, RST on this pin`);
      } else if (model === "AD9850") {
        const ids = ["W_CLK", "FQ_UD", "DATA", "RESET"], k = ids.map(i => X.keyOf(m, i)), miss = ids.filter((i, n) => !k[n]);
        if (miss.length) { G.notes.push(`${m.ref}: W_CLK, FQ_UD, DATA and RESET must all be wired to pins of this board (missing: ${miss.join(", ")}).`); return; }
        const n = k.map((x, i) => X.C(x, "DDS_" + ids[i], m.ref, `${m.ref} ${ids[i]}`));
        X.include("AD9850.h"); G.setup.push(pad(`DDS.begin(${n.join(", ")});`, "resets it and switches it to serial loading"), pad("DDS.setfreq(1000000, 0);", "1 MHz, phase 0"));
        G.hints.push(pad("DDS.setfreq(7100000, 0);", `${m.ref}: 7.1 MHz`, 40)); k.forEach(x => X.found(x, `DDS ${m.ref}: AD9850 library (F4GOJ)`));
      } else if (model === "ADF4351") {
        X.needSpi(m, "CLK", "DATA");
        const k = X.keyOf(m, "LE"); if (!k) { G.notes.push(`${m.ref}: its LE must be wired to a pin of this board.`); return; }
        const LE = X.C(k, "LE", m.ref, `${m.ref} LE (the word loads as it rises)`), fn = X.id("adfWrite"), ref = +par.ref || 25;
        G.setup.unshift(`pinMode(${LE}, OUTPUT);`, pad(`digitalWrite(${LE}, HIGH);`, "idle"));
        G.helpers.push([pad(`void ${fn}(unsigned long w) {`, `${m.ref}: one 32-bit register, MSB first`), `  digitalWrite(${LE}, LOW);`, "  for (int i = 3; i >= 0; i--) SPI.transfer((w >> (8 * i)) & 255);", `  digitalWrite(${LE}, HIGH);`, "}"]);
        // 100 MHz from the reference: the VCO at 3200 MHz ÷ 32, N = 3200 / ref
        const N = 3200 / ref, INT = Math.floor(N), FRAC = Math.round((N - INT) * 25), regs = [(1 << 22) | (3 << 19) | 5, (1 << 23) | (5 << 20) | (200 << 12) | (1 << 5) | (3 << 3) | 4, 0x4b3, (6 << 26) | (1 << 14) | (7 << 9) | (1 << 6) | 2, (1 << 27) | (1 << 15) | (25 << 3) | 1, (INT << 15) | (FRAC << 3)];
        G.setup.push(...regs.map((v, i) => pad(`${fn}(0x${(v >>> 0).toString(16).toUpperCase()}UL);`, i ? ["", "R4: fundamental feedback, ÷32, output on, +5 dBm", "R3", "R2: MUXOUT lock detect, R = 1", "R1: prescaler 8/9, MOD 25", `R0: INT ${INT}, FRAC ${FRAC}: 100 MHz from ${ref} MHz`][i] : "R5: LD pin = digital lock detect")));
        X.found(k, `synthesiser ${m.ref}: SPI, LE as chip select`);
      } else if (model === "PGA2311" || model === "PGA2320" || model === "MCP4131") {
        const pga = model !== "MCP4131"; X.needSpi(m, pga ? "SCLK" : "SCK", "SDI");
        const k = X.keyOf(m, "CS"); if (!k) { G.notes.push(`${m.ref}: its CS must be wired to a pin of this board.`); return; }
        const CS = X.C(k, "CS", m.ref, `${m.ref} chip select (LOW while it is written)`), fn = X.id(pga ? "setVolume" : "setWiper");
        G.setup.unshift(`pinMode(${CS}, OUTPUT);`, pad(`digitalWrite(${CS}, HIGH);`, "not selected"));
        if (pga) {
          const mk = X.keyOf(m, "MUTE");
          if (mk) { const M = X.C(mk, "MUTE", m.ref, `${m.ref} MUTE (LOW: muted)`); G.setup.push(`pinMode(${M}, OUTPUT);`, pad(`digitalWrite(${M}, HIGH);`, "not muted")); G.hints.push(pad(`digitalWrite(${M}, LOW);`, `${m.ref} muted`, 40)); X.found(mk, `volume control ${m.ref}, mute`); }
          G.helpers.push([pad(`void ${fn}(float dB) {`, `${m.ref}: +31.5 down to -95.5 dB, both channels`), pad("  int n = 255 - (int)((31.5 - dB) * 2 + 0.5);", "each step is 0.5 dB"), pad("  if (n < 1) n = 0;", "0 mutes"), `  digitalWrite(${CS}, LOW);`, pad("  SPI.transfer(n);", "right"), pad("  SPI.transfer(n);", "left"), `  digitalWrite(${CS}, HIGH);`, "}"]);
          G.setup.push(pad(`${fn}(-40.0);`, "quiet at the start")); G.hints.push(pad(`${fn}(-20.0);`, `${m.ref}: -20 dB`, 40));
        } else {
          G.helpers.push([pad(`void ${fn}(byte n) {`, `${m.ref}: 0 (wiper at B) to 128 (at A)`), `  digitalWrite(${CS}, LOW);`, pad("  SPI.transfer(0x00);", "write the wiper"), "  SPI.transfer(n);", `  digitalWrite(${CS}, HIGH);`, "}"]);
          G.setup.push(pad(`${fn}(64);`, "the middle")); G.hints.push(pad(`${fn}(100);`, `${m.ref}'s wiper`, 40));
        }
        X.found(k, `${pga ? "volume control" : "digital potentiometer"} ${m.ref}: SPI`);
      }
    },
    lcd(m, X) {
      const I = m.info || { kind: "char", cols: 16, rows: 2 }, G = X.G, par = m.params;
      if (I.kind === "char" && par.iface === "i2c") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("lcd"), a = { "3f": 0x3f, 20: 0x20, 38: 0x38 }[par.addr] || 0x27;
        X.include("LiquidCrystal_I2C.h"); G.globals.push(`LiquidCrystal_I2C ${o}(${hex(a)}, ${I.cols}, ${I.rows});`);
        G.setup.push(`${o}.init();`, `${o}.backlight();`, `${o}.print("Ready");`); G.hints.push(pad(`${o}.setCursor(0, ${I.rows > 1 ? 1 : 0});  ${o}.print("text");`, `${m.ref}: column, line`, 40));
        X.found(null, `display ${m.ref} at ${hex(a)}: LiquidCrystal_I2C library`);
      } else if (I.kind === "char") {
        const ids = ["RS", "E", "D4", "D5", "D6", "D7"], k = ids.map(i => X.keyOf(m, i)), miss = ids.filter((i, n) => !k[n]);
        if (miss.length) { if (miss.length < ids.length) G.notes.push(`${m.ref}: RS, E and D4 to D7 must all be wired to pins of this board (missing: ${miss.join(", ")}).`); return; }
        const rw = X.keyOf(m, "RW"), n = k.map((x, i) => X.C(x, "LCD_" + ids[i], m.ref, `${m.ref} ${ids[i]}`)), RW = rw ? X.C(rw, "LCD_RW", m.ref, `${m.ref} RW`) : null, o = X.id("lcd");
        X.include("LiquidCrystal.h"); G.globals.push(`LiquidCrystal ${o}(${[n[0]].concat(RW ? [RW] : [], n.slice(1)).join(", ")});`);
        G.setup.push(`${o}.begin(${I.cols}, ${I.rows});`, `${o}.print("Ready");`); G.hints.push(pad(`${o}.setCursor(0, ${I.rows > 1 ? 1 : 0});  ${o}.print("text");`, `${m.ref}: column, line`, 40));
        k.forEach(x => X.found(x, `display ${m.ref}: LiquidCrystal library`));
      } else if (I.ctl === "ssd1306" || I.ctl === "sh1106") {
        X.needWire(m, "SDA", "SCL"); const o = X.id("display"), sh = I.ctl === "sh1106";
        X.include("Adafruit_GFX.h"); X.include(sh ? "Adafruit_SH110X.h" : "Adafruit_SSD1306.h");
        G.globals.push(`${sh ? "Adafruit_SH1106G" : "Adafruit_SSD1306"} ${o}(${I.w}, ${I.h}, &Wire, -1);`);
        G.setup.push(sh ? `${o}.begin(0x3C, true);` : `${o}.begin(SSD1306_SWITCHCAPVCC, 0x3C);`, `${o}.clearDisplay();`, `${o}.setTextColor(${sh ? "SH110X_WHITE" : "SSD1306_WHITE"});`, `${o}.setCursor(0, 0);`, `${o}.print("Ready");`, pad(`${o}.display();`, "nothing shows before this"));
        G.hints.push(pad(`${o}.clearDisplay();  ${o}.setCursor(0, 0);  ${o}.print("text");  ${o}.display();`, m.ref, 40)); X.found(null, `display ${m.ref} at 0x3C: Adafruit ${sh ? "SH110X" : "SSD1306"} library`);
      } else if (I.ctl === "pcd8544") {
        const ids = ["CLK", "DIN", "DC", "CE", "RST"], k = ids.map(i => X.keyOf(m, i)), miss = ids.filter((i, n) => !k[n]);
        if (miss.length) { if (miss.length < ids.length) G.notes.push(`${m.ref}: CLK, DIN, DC, CE and RST must all be wired to pins of this board (missing: ${miss.join(", ")}).`); return; }
        const n = k.map((x, i) => X.C(x, "LCD_" + ids[i], m.ref, `${m.ref} ${ids[i]}`)), o = X.id("display");
        X.include("Adafruit_GFX.h"); X.include("Adafruit_PCD8544.h"); G.globals.push(`Adafruit_PCD8544 ${o}(${n.join(", ")});`);
        G.setup.push(`${o}.begin();`, `${o}.setContrast(55);`, `${o}.clearDisplay();`, `${o}.print("Ready");`, pad(`${o}.display();`, "nothing shows before this"));
        G.hints.push(pad(`${o}.clearDisplay();  ${o}.print("text");  ${o}.display();`, m.ref, 40)); k.forEach(x => X.found(x, `display ${m.ref}: Adafruit PCD8544 library`));
      } else if (I.ctl === "ws2812") {
        const k = X.keyOf(m, "DIN"); if (!k) return;
        const pin = X.C(k, "LED_PIN", m.ref, `${m.ref} DIN`), o = X.id("strip");
        X.include("Adafruit_NeoPixel.h"); G.globals.push(`Adafruit_NeoPixel ${o}(${I.n || 1}, ${pin}, NEO_GRB + NEO_KHZ800);`);
        G.setup.push(`${o}.begin();`, pad(`${o}.setBrightness(50);`, "0–255: keeps the current down"), pad(`${o}.show();`, "all pixels off"));
        G.hints.push(pad(`${o}.setPixelColor(0, ${o}.Color(255, 0, 0));  ${o}.show();`, `${m.ref}: pixel 0 red`, 40)); X.found(k, `pixels ${m.ref}: Adafruit NeoPixel library`);
      } else if (I.ctl === "tm1637") {
        const ids = ["CLK", "DIO"], k = ids.map(i => X.keyOf(m, i)), miss = ids.filter((i, n) => !k[n]);
        if (miss.length) { if (miss.length < ids.length) G.notes.push(`${m.ref}: CLK and DIO must both be wired to pins of this board (missing: ${miss.join(", ")}).`); return; }
        const n = k.map((x, i) => X.C(x, "TM_" + ids[i], m.ref, `${m.ref} ${ids[i]}`)), o = X.id("display");
        X.include("TM1637Display.h"); G.globals.push(`TM1637Display ${o}(${n.join(", ")});`);
        G.setup.push(pad(`${o}.setBrightness(7);`, "0–7; the display stays off without it"), `${o}.showNumberDec(0);`);
        G.hints.push(pad(`${o}.showNumberDecEx(1234, 0x40);`, `${m.ref}: 12:34 with the colon`, 40)); k.forEach(x => X.found(x, `display ${m.ref}: TM1637Display library`));
      } else {
        const wired = m.pins.map(q => X.keyOf(m, q.id)).filter(Boolean);
        if (wired.length) { G.notes.push(`${m.ref} (${I.title || par.model}): its sketch is not written here. Take the U8g2 example from the Example list and put these pins in.`); wired.forEach(k => { const p = X.pinAt.get(k); if (p) p.done = true; }); }
      }
    }
  };

  root.McuSkeleton = { make };
})(typeof window !== "undefined" ? window : globalThis);
