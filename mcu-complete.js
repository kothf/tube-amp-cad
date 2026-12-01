// Code completion for the sketch editor, and the pin constants a circuit offers a sketch.
// No DOM here: the editor (cad-mcu.js) asks list() what fits at the caret, and netConsts() what the nets are called.
// The function names come from the runtime itself (McuSketch.names), so the list cannot offer what would not run.
(function (root) {
  "use strict";
  const Sk = () => root.McuSketch, Parts = () => root.McuSketchParts;

  // name: [what is typed between the brackets, what it does]
  const DOCS = {
    pinMode: ["pin, mode", "Sets a pin as INPUT, OUTPUT or INPUT_PULLUP"],
    digitalWrite: ["pin, value", "Drives an output pin HIGH or LOW"],
    digitalRead: ["pin", "Reads a pin: HIGH or LOW"],
    analogRead: ["pin", "Reads the voltage on an analog pin as a number (0 to 1023 on a 10-bit converter)"],
    analogReadMilliVolts: ["pin", "Reads the voltage on an analog pin in millivolts"],
    analogWrite: ["pin, value", "PWM on a pin: 0 is off, 255 is fully on"],
    analogReference: ["type", "Chooses the converter's reference: DEFAULT, INTERNAL or EXTERNAL"],
    analogReadResolution: ["bits", "Sets how many bits analogRead() returns"],
    analogWriteResolution: ["bits", "Sets how many bits analogWrite() takes"],
    analogWriteFreq: ["hertz", "Sets the PWM frequency"],
    analogWriteRange: ["top", "Sets the value of analogWrite() that means fully on"],
    analogSetAttenuation: ["attenuation", "Sets the converter's input range for all pins (ADC_11db reads to about 3.1 V)"],
    analogSetPinAttenuation: ["pin, attenuation", "Sets the converter's input range for one pin"],
    delay: ["milliseconds", "Waits"],
    delayMicroseconds: ["microseconds", "Waits a short time"],
    millis: ["", "Milliseconds since the board started"],
    micros: ["", "Microseconds since the board started"],
    tone: ["pin, hertz", "A square wave on a pin; a third number stops it after that many milliseconds"],
    noTone: ["pin", "Stops tone()"],
    ledcAttach: ["pin, hertz, bits", "Starts LEDC PWM on a pin at this frequency and resolution"],
    ledcWrite: ["pin, duty", "Sets the LEDC duty: 0 to 2^bits − 1"],
    ledcWriteTone: ["pin, hertz", "A square wave from the LEDC timer"],
    ledcDetach: ["pin", "Stops LEDC PWM on a pin"],
    dacWrite: ["pin, value", "A real analog voltage on a DAC pin: 0 to 255"],
    noInterrupts: ["", "Holds interrupts back until interrupts()"],
    interrupts: ["", "Lets interrupts through again"],
    attachInterrupt: ["digitalPinToInterrupt(pin), handler, mode", "Calls handler on an edge of a pin: RISING, FALLING or CHANGE"],
    detachInterrupt: ["digitalPinToInterrupt(pin)", "Stops calling the handler"],
    digitalPinToInterrupt: ["pin", "The interrupt number of a pin"],
    pulseIn: ["pin, level", "Waits for a pulse and returns its length in microseconds (0 when none comes)"],
    shiftOut: ["dataPin, clockPin, MSBFIRST, value", "Sends a byte bit by bit"],
    shiftIn: ["dataPin, clockPin, MSBFIRST", "Reads a byte bit by bit"],
    timerBegin: ["hertz", "Starts a hardware timer that counts at this rate"],
    timerAttachInterrupt: ["timer, handler", "Calls handler when the timer's alarm comes"],
    timerAlarm: ["timer, count, repeat, 0", "Sets the alarm after this many counts"],
    random: ["max", "A random number below max; with two numbers, from min to max − 1"],
    randomSeed: ["seed", "Starts the random numbers from a seed"],
    map: ["value, fromLow, fromHigh, toLow, toHigh", "Moves a number from one range to another"],
    constrain: ["value, low, high", "Keeps a number between two limits"],
    min: ["a, b", "The smaller of two numbers"], max: ["a, b", "The larger of two numbers"], abs: ["x", "A number without its sign"],
    sq: ["x", "x times x"], sqrt: ["x", "Square root"], pow: ["base, exponent", "A power"],
    bitRead: ["value, bit", "One bit of a number"], bitSet: ["variable, bit", "Sets one bit"], bitClear: ["variable, bit", "Clears one bit"],
    bitWrite: ["variable, bit, value", "Writes one bit"], lowByte: ["x", "The low 8 bits"], highByte: ["x", "The next 8 bits"],
    sprintf: ["buffer, format, …", "Formats text into a char array"], snprintf: ["buffer, size, format, …", "Formats text into a char array, never past its size"],
    dtostrf: ["value, width, decimals, buffer", "A float as text in a char array"],
    F: ["\"text\"", "Keeps a text in flash memory"]
  };
  const SERIAL = {
    begin: ["baud", "Opens the serial line"], print: ["value", "Sends a value as text"], println: ["value", "Sends a value as text and ends the line"],
    printf: ["format, …", "Sends formatted text"], write: ["byte", "Sends one byte"], available: ["", "How many received bytes wait to be read"],
    read: ["", "Takes one received byte (−1 when none waits)"], peek: ["", "The next received byte, left in place"],
    readString: ["", "Takes all received text"], readStringUntil: ["'\\n'", "Takes received text up to a character"],
    parseInt: ["", "Takes the next whole number from the received text"], parseFloat: ["", "Takes the next number from the received text"],
    setTimeout: ["milliseconds", "How long the reading functions wait for more"], flush: ["", "Waits until everything is sent"], end: ["", "Closes the serial line"]
  };
  const STRING = ["length", "charAt", "indexOf", "lastIndexOf", "substring", "toInt", "toFloat", "equals", "equalsIgnoreCase", "startsWith", "endsWith", "compareTo", "isEmpty",
    "toUpperCase", "toLowerCase", "trim", "replace", "remove", "concat", "setCharAt", "toCharArray"];
  // what only some chips have: the list offers a function only where it runs
  const ONLY = [[/^(ledc|timer|dac|portE|esp_|analogSet|analogReadMilliVolts)/, b => b.arch === "esp32"], [/^analogWrite(Freq|Range)$/, b => b.arch === "esp8266" || b.arch === "rp2040"],
    [/^analogWriteFrequency$/, b => b.arch === "esp32"], [/^(cli|sei|_BV|pgm_read_|PSTR)/, b => b.arch === "avr"], [/^analogReference$/, b => b.arch === "avr" || b.arch === "renesas"],
    [/^analog(Read|Write)Resolution$/, b => b.arch !== "avr" && b.arch !== "esp8266"]];
  const fits = (name, board) => { const q = ONLY.find(o => o[0].test(name)); return !q || q[1](board); };
  const KEYWORDS = ["void", "int", "long", "unsigned", "float", "double", "bool", "byte", "char", "String", "const", "volatile", "static", "if", "else", "for", "while", "do", "switch", "case", "default",
    "break", "continue", "return", "true", "false", "struct", "enum", "uint8_t", "uint16_t", "uint32_t", "int8_t", "int16_t", "int32_t", "sizeof", "#include", "#define"];
  // "|" marks where the caret goes
  const SNIPPETS = {
    for: ["for (int i = 0; i < |; i++) {\n  \n}", "a counted loop"],
    if: ["if (|) {\n  \n}", "a condition"],
    while: ["while (|) {\n  \n}", "a loop"],
    switch: ["switch (|) {\n  case 0:\n    break;\n  default:\n    break;\n}", "a choice by value"],
    every: ["static unsigned long last = 0;\nif (millis() - last >= |) {\n  last = millis();\n  \n}", "do something every so many milliseconds, without delay()"]
  };

  // ---- the pin constants of a circuit ----
  const ident = net => { let s = String(net).trim().replace(/\+/g, "P").replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_+|_+$/g, ""); if (!s) return ""; if (/^\d/.test(s)) s = "N" + s; return s.toUpperCase(); };
  // how a sketch writes a pin of this board: its name where the board has one for exactly that pin (A0, D5 on a NodeMCU), else its number
  const pinExpr = (board, key) => { const p = board.pin(key); if (!p || p.n === undefined) return null; return board.consts[key] === p.n ? key : String(p.n); };
  const valueOf = (board, text) => { const t = String(text).trim().replace(/^\((.*)\)$/, "$1").trim(); if (/^\d+$/.test(t)) return +t; if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16); return board.consts[t] !== undefined ? board.consts[t] : null; };
  const strip = code => String(code).replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, m => " ".repeat(m.length));
  function declared(board, code, name) {
    const src = strip(code), re = new RegExp(`(?:^|[;{}\\n])[ \\t]*(?:(?:static|const|constexpr)\\s+)*(?:unsigned\\s+)?(?:int|byte|char|long|short|uint8_t|int8_t|uint16_t|int16_t|gpio_num_t)\\s+${name}\\s*=\\s*([^;,]+)[;,]|^[ \\t]*#[ \\t]*define[ \\t]+${name}[ \\t]+([^\\n]+)$`, "m");
    const m = re.exec(src);
    if (m) return { value: valueOf(board, m[1] !== undefined ? m[1] : m[2]), text: (m[1] !== undefined ? m[1] : m[2]).trim(), line: src.slice(0, m.index + m[0].length).split("\n").length };
    return new RegExp(`\\b${name}\\b`).test(src.replace(/"(?:[^"\\\n]|\\.)*"/g, '""')) ? { value: undefined, text: "", line: 0, other: true } : null;
  }
  // nets: [{ key: the board's pin, net: the net's name on the sheet }] -> one constant per named net on a pin a sketch can use
  function netConsts(board, nets, code) {
    const taken = new Set(Sk().names(board).fns.concat(Object.keys(board.consts), KEYWORDS, ["setup", "loop", "Serial", "A0"])), seen = new Map(), out = [];
    (nets || []).forEach(q => {
      const expr = pinExpr(board, q.key); let name = ident(q.net);
      if (expr === null || !name) return;
      if (taken.has(name) || board.consts[name] !== undefined) name = "PIN_" + name;
      if (seen.has(name)) { seen.get(name).twice = true; return; }   // one net on two pins of the board: no single number names it
      const d = declared(board, code || "", name), p = board.pin(q.key);
      const o = { name, key: q.key, net: q.net, expr, n: p.n, line: `const int ${name} = ${expr};`, declared: !!d && !d.other, used: !!d, at: d ? d.line : 0, mismatch: d && !d.other && d.value !== null && d.value !== undefined && d.value !== p.n ? d.text : null };
      seen.set(name, o); out.push(o);
    });
    return out.filter(o => !o.twice);
  }
  // the missing constants written in: after the opening comment and the #include lines
  function insertConsts(code, list) {
    const add = list.filter(o => !o.declared).map(o => `${o.line}${" ".repeat(Math.max(1, 28 - o.line.length))}// net ${o.net}`);
    const lines = String(code).split("\n"); let k = 0, inC = false, last = 0, fixed = 0, first = 0;
    // a constant that names a net but holds another pin's number: its value is put right where it stands
    list.forEach(o => {
      if (o.mismatch === null || o.mismatch === undefined || !o.at || lines[o.at - 1] === undefined) return;
      const was = lines[o.at - 1], now = was.replace(new RegExp(`(\\b${o.name}\\s*=\\s*)[^;,]+`), `$1${o.expr}`).replace(new RegExp(`^(\\s*#\\s*define\\s+${o.name}\\s+)[^/\\n]*?(\\s*(?://.*)?)$`), `$1${o.expr}$2`);
      if (now !== was) { lines[o.at - 1] = now; fixed++; if (!first) first = o.at; }
    });
    if (!add.length) return { code: lines.join("\n"), added: 0, fixed, at: first };
    for (; k < lines.length; k++) {
      const t = lines[k].trim();
      if (inC) { if (t.includes("*/")) inC = false; last = k + 1; continue; }
      if (t.startsWith("/*")) { inC = !t.includes("*/"); last = k + 1; continue; }
      if (t.startsWith("//") || /^#\s*include\b/.test(t)) { last = k + 1; continue; }
      if (t === "") continue;
      break;
    }
    const block = add.concat(lines[last] !== undefined && lines[last].trim() === "" ? [] : [""]);
    if (last > 0 && lines[last - 1].trim() !== "") block.unshift("");
    lines.splice(last, 0, ...block);
    return { code: lines.join("\n"), added: add.length, fixed, at: last + 1 };
  }

  // ---- completion ----
  // where the caret is: the word being typed, the object before a dot, or neither (in a comment or a text)
  function context(code, pos) {
    const ls = code.lastIndexOf("\n", pos - 1) + 1, before = code.slice(ls, pos);
    let q = null, k = 0;
    for (; k < before.length; k++) {
      const ch = before[k];
      if (q) { if (ch === "\\") k++; else if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'") q = ch; else if (ch === "/" && before[k + 1] === "/") return null;
    }
    const inc = /^\s*#\s*include\s*[<"]([\w./]*)$/.exec(before);
    if (inc) return { from: pos - inc[1].length, word: inc[1], include: true };
    if (q) return null;
    const open = code.lastIndexOf("/*", pos - 1); if (open >= 0 && code.indexOf("*/", open) < 0 || (open >= 0 && code.indexOf("*/", open) >= pos)) return null;
    const m = /(?:([A-Za-z_]\w*)\s*\.\s*)?(#?[A-Za-z_]\w*|)$/.exec(before); if (!m) return null;
    if (/\d$/.test(before.slice(0, before.length - m[2].length)) && !m[1]) return null;   // inside a number (0x1F, 10e3)
    return { from: pos - m[2].length, word: m[2], member: m[1] || null };
  }
  // the sketch's own names: functions, variables, constants, macros
  function ownNames(code, skipFrom, skipTo) {
    const src = strip(code.slice(0, skipFrom) + " ".repeat(skipTo - skipFrom) + code.slice(skipTo)).replace(/"(?:[^"\\\n]|\\.)*"/g, '""'), out = new Map();
    const T = "(?:unsigned\\s+|const\\s+|static\\s+|volatile\\s+)*(?:void|int|long|short|float|double|bool|boolean|byte|char|String|word|size_t|u?int(?:8|16|32|64)_t|Servo|Preferences|hw_timer_t)\\s*\\*?\\s*";
    let m; const fn = new RegExp(`${T}([A-Za-z_]\\w*)\\s*\\(([^)]*)\\)\\s*\\{`, "g"), va = new RegExp(`${T}([A-Za-z_]\\w*)\\s*(?:=|;|\\[|,|\\))`, "g"), de = /^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*)/gm, cl = /\b(Servo|Preferences|String|hw_timer_t)\s*\*?\s*([A-Za-z_]\w*)/g;
    while ((m = fn.exec(src))) if (!out.has(m[1])) out.set(m[1], { kind: "fn", args: m[2].trim() });
    while ((m = va.exec(src))) if (!out.has(m[1])) out.set(m[1], { kind: "var" });
    while ((m = de.exec(src))) if (!out.has(m[1])) out.set(m[1], { kind: "var" });
    while ((m = cl.exec(src))) { const o = out.get(m[2]) || { kind: "var" }; o.cls = m[1]; out.set(m[2], o); }
    return out;
  }
  const RANK = { net: 0, var: 1, own: 1, snip: 2, fn: 3, method: 3, obj: 3, pin: 4, key: 5, const: 6, header: 3 };
  // what fits at pos: { from, to, items: [{ label, kind, detail, doc, insert, caret }] } or null. nets as for netConsts().
  function list(board, code, pos, nets, opts) {
    const cx = context(code, pos); if (!cx) return null;
    const forced = !!(opts && opts.forced), w = cx.word, lw = w.toLowerCase(), names = Sk().names(board), items = [];
    if (!forced && !cx.member && !cx.include && w.length < 2) return null;
    const call = (label, args) => (args === "" ? { insert: `${label}()`, caret: label.length + 2 } : { insert: `${label}()`, caret: label.length + 1 });
    const push = (label, kind, detail, doc, ins) => items.push(Object.assign({ label, kind, detail: detail || "", doc: doc || "", insert: label, caret: label.length }, ins));
    if (cx.include) {
      const P = Parts(); [...P.KNOWN_HEADERS].filter(h => !/\//.test(h)).concat(Object.keys(P.LIB_HEADERS), Object.keys(P.STUB_HEADERS)).forEach(h => push(h, "header", P.LIB_HEADERS[h] ? "runs in the simulation" : P.STUB_HEADERS[h] ? "accepted; its calls do nothing here" : ""));
    } else if (cx.member) {
      const own = ownNames(code, cx.from, pos).get(cx.member), sport = /^Serial[1-3]?$/.test(cx.member) && (cx.member === "Serial" || (board.uarts && board.uarts[cx.member.slice(6)])) ? cx.member : "", cls = sport ? "Serial" : cx.member === "EEPROM" ? "EEPROM" : own && own.cls;
      if (cls === "Serial") Object.keys(SERIAL).forEach(m => push(m, "method", `${sport}.${m}(${SERIAL[m][0]})`, SERIAL[m][1], call(m, SERIAL[m][0])));
      else if (cls === "String") STRING.forEach(m => push(m, "method", `String.${m}()`, "", call(m, m === "length" || m === "toInt" || m === "toFloat" || m === "trim" || m === "isEmpty" || m === "toUpperCase" || m === "toLowerCase" ? "" : "x")));
      else if (cls && names.classes[cls]) names.classes[cls].forEach(m => push(m, "method", `${cls}.${m}()`, "", call(m, /^(read|readMicroseconds|attached|detach|length|commit|end|clear)$/.test(m) ? "" : "x")));
      else return null;
    } else {
      const consts = netConsts(board, nets, code), isNet = new Set(consts.map(o => o.name));
      consts.forEach(o => { if (o.declared) push(o.name, "net", `net ${o.net} on ${board.pinName(o.key)}`, ""); else if (!o.used) push(o.name, "net", `${o.line}`, `Net ${o.net} is on ${board.pinName(o.key)}: this writes the constant`, { insert: o.line, caret: o.line.length, whole: true }); });
      ownNames(code, cx.from, pos).forEach((o, name) => { if (!isNet.has(name) && name !== "setup" && name !== "loop") push(name, "own", o.kind === "fn" ? `${name}(${o.args})` : "in this sketch", "", o.kind === "fn" ? call(name, o.args) : null); });
      Object.keys(SNIPPETS).forEach(s => { const t = SNIPPETS[s][0], c = t.indexOf("|"); push(s, "snip", SNIPPETS[s][1], "", { insert: t.replace("|", ""), caret: c, block: true }); });
      names.fns.filter(f => fits(f, board)).forEach(f => { const d = DOCS[f]; push(f, "fn", d ? `${f}(${d[0]})` : `${f}()`, d ? d[1] : "", call(f, d ? d[0] : "x")); });
      const ports = Object.keys(board.uarts || {}).filter(n => +n > 0).map(n => "Serial" + n), pinsOf = n => { const u = board.uarts[n]; return u[0] || u[1] ? `the serial port on ${[u[0] && `${board.pinName ? board.pinName(u[0]) : u[0]} (RX)`, u[1] && `${board.pinName ? board.pinName(u[1]) : u[1]} (TX)`].filter(Boolean).join(" and ")}` : "a serial port; begin(baud, SERIAL_8N1, rx, tx) names its pins"; };
      ["Serial"].concat(ports, Object.keys(names.classes).filter(c => c === "EEPROM")).forEach(o => push(o, "obj", o === "Serial" ? (board.usbSerial ? "the serial line to the computer (USB)" : "the serial line: USB and the RX, TX pins") : o === "EEPROM" ? "the chip's EEPROM" : pinsOf(o.slice(6))));
      const pinNames = new Set(board.pins.map(p => p.key).filter(k => board.consts[k] !== undefined));
      Object.keys(board.consts).forEach(c => push(c, pinNames.has(c) || /^(LED_BUILTIN|SDA|SCL|MOSI|MISO|SCK|SS|RX|TX|DAC\d?)$/.test(c) ? "pin" : "const", pinNames.has(c) || c === "LED_BUILTIN" ? `pin ${board.consts[c]}` : /^[A-Z_]+$/.test(c) && typeof board.consts[c] === "number" && Number.isInteger(board.consts[c]) ? String(board.consts[c]) : ""));
      names.regs.forEach(r => push(r, "const", "register"));
      KEYWORDS.forEach(k => push(k, "key", ""));
    }
    const score = it => { const l = it.label.toLowerCase(); if (!lw) return 2; if (it.label.startsWith(w)) return 0; if (l.startsWith(lw)) return 1; return lw.length >= 3 && l.includes(lw) ? 3 : -1; };
    const seen = new Set(), out = items.map(it => Object.assign(it, { s: score(it) })).filter(it => it.s >= 0 && !(it.label === w && it.insert === w) && !seen.has(it.label) && seen.add(it.label))
      .sort((a, b) => a.s - b.s || RANK[a.kind] - RANK[b.kind] || a.label.length - b.label.length || (a.label < b.label ? -1 : 1));
    // a register name (235 of them on an AVR) only once it is typed in capitals
    const shown = out.filter(it => it.kind !== "const" || it.s === 0 || w.length >= 3).slice(0, 40);
    return shown.length ? { from: cx.from, to: pos, word: w, items: shown } : null;
  }
  // an item put in: the new text and where the caret goes. A whole-line item (a net's constant) replaces only the word.
  function apply(code, res, item) {
    let ins = item.insert, caret = item.caret, to = res.to;
    if (item.block) { const ls = code.lastIndexOf("\n", res.from - 1) + 1, ind = /^[ \t]*/.exec(code.slice(ls, res.from))[0]; const head = ins.slice(0, caret); ins = ins.replace(/\n/g, "\n" + ind); caret += (head.split("\n").length - 1) * ind.length; }
    // brackets already there (a call being renamed): only the name goes in
    if (/\(\)$/.test(ins) && code[to] === "(") { ins = ins.slice(0, -2); caret = ins.length; }
    return { code: code.slice(0, res.from) + ins + code.slice(to), caret: res.from + caret };
  }

  const api = { list, apply, context, netConsts, insertConsts, ident, pinExpr, DOCS, SERIAL, fits };
  root.McuComplete = api;
})(typeof window !== "undefined" ? window : globalThis);
