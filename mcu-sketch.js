/* =============================================================================
   SKETCH — the Arduino sketch interpreter of the microcontroller boards (part `mcu`).

   A sketch (setup() and loop(), Arduino C/C++) is preprocessed (#define, #if, #include of the
   libraries the simulation knows), parsed into a syntax tree, checked and compiled to JavaScript:
   every function a generator that yields wherever the sketch has to wait for the circuit (a
   delay, a pin written later than the circuit's time, a long stretch of computing), so the code
   runs inside the simulation's time, not the computer's. Types keep the chip's widths: int is
   16 bit on an AVR and 32 bit on an ESP32, double is a float on an AVR; integer arithmetic wraps
   as on the chip.

   McuSketch.compile(code, board) → { ok, errors: [{ line, col, msg }], warnings, program }
   program.start(host) → a run: { step(), $ } (sim-digital.js drives it; host: the pins)

   The host the run calls (sim-digital.js gives it):
     host.mode(pin, mode)                 INPUT, OUTPUT, INPUT_PULLUP, INPUT_PULLDOWN
     host.write(pin, level)               0 / 1
     host.pwm(pin, freq, duty)            duty 0…1 (0: low, 1: high), freq in Hz
     host.dac(pin, share)                 0…1 of the supply
     host.read(pin)                       0 / 1 as the pin's input reads its voltage now
     host.volts(pin)                      the pin's voltage against GND now
     host.vcc()                           the chip's supply now
   ============================================================================= */
(function (root) {
  "use strict";

  class SketchError extends Error { constructor(msg, line, col) { super(msg); this.line = line || 0; this.col = col || 0; } }
  const fail = (msg, tok) => { throw new SketchError(msg, tok ? tok.line : 0, tok ? tok.col : 0); };

  // ---------------------------------------------------------------------------
  // Lexer
  // ---------------------------------------------------------------------------
  const PUNCT = ["<<=", ">>=", "...", "->", "++", "--", "<<", ">>", "<=", ">=", "==", "!=", "&&", "||", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "::",
    "+", "-", "*", "/", "%", "<", ">", "=", "!", "~", "&", "|", "^", "?", ":", ";", ",", ".", "(", ")", "[", "]", "{", "}", "#"];
  const ESC = { n: 10, t: 9, r: 13, 0: 0, "\\": 92, "'": 39, '"': 34, a: 7, b: 8, f: 12, v: 11, "?": 63 };
  // one line's tokens (the preprocessor works a line at a time)
  function lexLine(s, line) {
    const out = [];
    let i = 0;
    const n = s.length;
    while (i < n) {
      const c = s[i];
      if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") { i++; continue; }
      const col = i + 1;
      if (/[A-Za-z_]/.test(c)) {
        let j = i + 1; while (j < n && /[\w]/.test(s[j])) j++;
        out.push({ t: "id", v: s.slice(i, j), line, col }); i = j; continue;
      }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(s[i + 1] || ""))) {
        let j = i, v, float = false, suf = "", hex = false;
        if (/^0[xX]/.test(s.slice(i, i + 2))) { hex = true; j = i + 2; while (j < n && /[0-9a-fA-F']/.test(s[j])) j++; v = parseInt(s.slice(i + 2, j).replace(/'/g, ""), 16); }
        else if (/^0[bB][01]/.test(s.slice(i, i + 3))) { hex = true; j = i + 2; while (j < n && /[01']/.test(s[j])) j++; v = parseInt(s.slice(i + 2, j).replace(/'/g, ""), 2); }
        else {
          while (j < n && /[0-9']/.test(s[j])) j++;
          if (s[j] === "." && !/[A-Za-z_]/.test(s[j + 1] || "")) { float = true; j++; while (j < n && /[0-9]/.test(s[j])) j++; }
          if (/[eE]/.test(s[j] || "") && /[-+0-9]/.test(s[j + 1] || "")) { float = true; j++; if (/[-+]/.test(s[j])) j++; while (j < n && /[0-9]/.test(s[j])) j++; }
          const txt = s.slice(i, j).replace(/'/g, "");
          v = float ? parseFloat(txt) : /^0[0-7]+$/.test(txt) ? parseInt(txt, 8) : parseInt(txt, 10);
        }
        while (j < n && /[uUlLfF]/.test(s[j])) suf += s[j++];
        if (/[fF]/.test(suf)) float = true;
        if (j < n && /[\w]/.test(s[j])) fail(`"${s.slice(i, j + 1)}" is not a number`, { line, col });
        out.push({ t: "num", v, float, hex, suf: suf.toUpperCase().replace("F", ""), f32: /[fF]/.test(suf) && !hex, line, col }); i = j; continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, str = "";
        while (j < n && s[j] !== c) {
          if (s[j] === "\\") {
            const e = s[j + 1];
            if (e === "x") { const m = /^[0-9a-fA-F]{1,2}/.exec(s.slice(j + 2)); str += String.fromCharCode(parseInt(m ? m[0] : "0", 16)); j += 2 + (m ? m[0].length : 0); continue; }
            if (/[0-7]/.test(e) && e !== "0" || (e === "0" && /[0-7]/.test(s[j + 2] || ""))) { const m = /^[0-7]{1,3}/.exec(s.slice(j + 1)); str += String.fromCharCode(parseInt(m[0], 8)); j += 1 + m[0].length; continue; }
            str += String.fromCharCode(ESC[e] !== undefined ? ESC[e] : e.charCodeAt(0)); j += 2; continue;
          }
          str += s[j++];
        }
        if (j >= n) fail(c === '"' ? "a string is not closed on its line" : "a character is not closed", { line, col });
        if (c === "'") { if (str.length !== 1) fail(`'${str}' must be one character`, { line, col }); out.push({ t: "chr", v: str.charCodeAt(0), line, col }); }
        else out.push({ t: "str", v: str, line, col });
        i = j + 1; continue;
      }
      const p = PUNCT.find(q => s.startsWith(q, i));
      if (!p) fail(`"${c}" is not part of C`, { line, col });
      out.push({ t: "op", v: p, line, col }); i += p.length;
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Preprocessor: comments, line joins, #define (object and function-like), #undef, #if,
  // #ifdef, #ifndef, #elif, #else, #endif, #include (the libraries it knows), #pragma, #error
  // ---------------------------------------------------------------------------
  function stripComments(src) {
    let out = "", i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === '"' || c === "'") {
        let j = i + 1; while (j < n && src[j] !== c && src[j] !== "\n") { if (src[j] === "\\") j++; j++; }
        out += src.slice(i, j + 1); i = j + 1; continue;
      }
      if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
      if (c === "/" && src[i + 1] === "*") {
        const e = src.indexOf("*/", i + 2), end = e < 0 ? n : e + 2;
        out += " " + src.slice(i, end).replace(/[^\n]/g, ""); i = end; continue;
      }
      out += c; i++;
    }
    return out;
  }
  const KNOWN_HEADERS = new Set(["StreamString.h", "uri/UriBraces.h", "uri/UriGlob.h", "uri/UriRegex.h", "Arduino.h", "math.h", "stdint.h", "stdlib.h", "string.h", "stdio.h", "stdbool.h", "avr/pgmspace.h", "pgmspace.h", "avr/io.h", "avr/interrupt.h", "util/delay.h", "limits.h", "ctype.h", "float.h", "inttypes.h", "HardwareSerial.h", "WString.h", "avr/sleep.h", "avr/wdt.h", "avr/power.h", "esp_sleep.h", "driver/rtc_io.h", "esp_system.h"]);
  const STUB_HEADERS = { "WiFi.h": "WiFi", "WiFiClient.h": "WiFi", "WebServer.h": "WiFi", "ESPmDNS.h": "WiFi", "HTTPClient.h": "HTTPClient", "WiFiClientSecure.h": "HTTPClient", "BluetoothSerial.h": "Bluetooth", "BLEDevice.h": "Bluetooth", "SPI.h": "SPI", "ESP8266WiFi.h": "WiFi", "PubSubClient.h": "MQTT", "WiFiUdp.h": "WiFiUDP", "WiFiUDP.h": "WiFiUDP", "ESP8266HTTPClient.h": "HTTPClient" };
  // libraries the simulation runs itself (the class or object each header brings)
  const LIB_HEADERS = { "Servo.h": "Servo", "ESP32Servo.h": "Servo", "EEPROM.h": "EEPROM", "Preferences.h": "Preferences", "LowPower.h": "LowPower" };
  const LATER_HEADERS = { "Adafruit_NeoPixel.h": "NeoPixel", "FastLED.h": "FastLED", "Keypad.h": "Keypad", "MultiStepper.h": "MultiStepper", "TimerOne.h": "TimerOne" };

  // raw strings R"tag( … )tag" (a web page kept in the sketch) become ordinary one-line strings; the
  // lines they covered follow as empty ones, so the line numbers after them stay right
  function plainStrings(src) {
    if (src.indexOf('R"') < 0) return src;
    let out = "", i = 0;
    const n = src.length;
    while (i < n) {
      const c = src[i];
      if (c === "/" && src[i + 1] === "/") { const e = src.indexOf("\n", i), end = e < 0 ? n : e; out += src.slice(i, end); i = end; continue; }
      if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2), end = e < 0 ? n : e + 2; out += src.slice(i, end); i = end; continue; }
      if (c === "R" && src[i + 1] === '"' && !/\w/.test(src[i - 1] || "")) {
        const m = /^R"([^()\\\s"]{0,16})\(/.exec(src.slice(i, i + 20));
        if (m) {
          const from = i + m[0].length, close = ")" + m[1] + '"', e = src.indexOf(close, from);
          if (e < 0) { const line = src.slice(0, i).split("\n").length; fail(`this raw string is not closed: ${close} is missing`, { line, col: 1 }); }
          const body = src.slice(from, e);
          out += '"' + body.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t") + '"' + body.replace(/[^\n]/g, "");
          i = e + close.length; continue;
        }
      }
      if (c === '"' || c === "'") {
        let j = i + 1; while (j < n && src[j] !== c && src[j] !== "\n") { if (src[j] === "\\") j++; j++; }
        out += src.slice(i, j + 1); i = j + 1; continue;
      }
      out += c; i++;
    }
    return out;
  }

  function preprocess(src, defines) {
    const text = stripComments(plainStrings(String(src || "").replace(/\r\n?/g, "\n")));
    // backslash line joins (the joined lines' numbers kept: the tokens carry the first line's)
    const raw = text.split("\n"), lines = [];
    for (let i = 0; i < raw.length; i++) {
      let s = raw[i]; const at = i + 1;
      while (/\\\s*$/.test(s) && i + 1 < raw.length) { s = s.replace(/\\\s*$/, " ") + raw[++i]; }
      lines.push([at, s]);
    }
    const macros = new Map(Object.entries(defines || {}).map(([k, v]) => [k, { body: lexLine(String(v), 0) }]));
    const toks = [], stack = [], warnings = [], headers = [];
    const active = () => stack.every(f => f.on);
    for (const [line, s] of lines) {
      const m = /^\s*#\s*(\w*)\s*(.*)$/.exec(s);
      if (m) {
        const d = m[1], rest = m[2].trim();
        if (d === "if" || d === "ifdef" || d === "ifndef") {
          const outer = active();
          let on = false;
          if (outer) on = d === "ifdef" ? macros.has(rest.split(/\s/)[0]) : d === "ifndef" ? !macros.has(rest.split(/\s/)[0]) : !!ppEval(rest, macros, line);
          stack.push({ on: outer && on, done: on, outer }); continue;
        }
        if (d === "elif") { const f = stack[stack.length - 1]; if (!f) fail("#elif without #if", { line, col: 1 }); const on = f.outer && !f.done && !!ppEval(rest, macros, line); f.on = on; f.done = f.done || on; continue; }
        if (d === "else") { const f = stack[stack.length - 1]; if (!f) fail("#else without #if", { line, col: 1 }); f.on = f.outer && !f.done; f.done = true; continue; }
        if (d === "endif") { if (!stack.length) fail("#endif without #if", { line, col: 1 }); stack.pop(); continue; }
        if (!active()) continue;
        if (d === "define") {
          const dm = /^([A-Za-z_]\w*)(\(([^)]*)\))?\s*(.*)$/.exec(rest);
          if (!dm) fail("#define needs a name", { line, col: 1 });
          const params = dm[2] !== undefined ? dm[3].split(",").map(x => x.trim()).filter(Boolean) : null;
          macros.set(dm[1], { params, body: lexLine(dm[4], line) });
          continue;
        }
        if (d === "undef") { macros.delete(rest.split(/\s/)[0]); continue; }
        if (d === "include") {
          const h = (/^[<"]([^>"]+)[>"]/.exec(rest) || [])[1] || rest;
          headers.push({ h, line });
          continue;
        }
        if (d === "error") fail(`#error ${rest}`, { line, col: 1 });
        if (d === "pragma" || d === "warning" || d === "line" || d === "") continue;
        fail(`#${d} is not a preprocessor directive`, { line, col: 1 });
      }
      if (!active()) continue;
      toks.push(...lexLine(s, line));
    }
    if (stack.length) fail("an #if is not closed by #endif", { line: lines.length, col: 1 });
    return { toks: expand(toks, macros), warnings, headers, macros };
  }
  // macro expansion over a token list (a macro does not expand inside itself)
  function expand(toks, macros, hide) {
    hide = hide || new Set();
    const out = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.t !== "id" || !macros.has(t.v) || hide.has(t.v)) { out.push(t); continue; }
      const m = macros.get(t.v);
      const at = b => b.map(x => Object.assign({}, x, { line: t.line, col: t.col }));
      if (!m.params) { out.push(...expand(at(m.body), macros, new Set([...hide, t.v]))); continue; }
      if (!toks[i + 1] || toks[i + 1].v !== "(") { out.push(t); continue; }
      // the arguments: split at top-level commas
      const args = [[]];
      let depth = 0, j = i + 2;
      for (; j < toks.length; j++) {
        const q = toks[j];
        if (q.t === "op" && (q.v === "(" || q.v === "[" || q.v === "{")) depth++;
        if (q.t === "op" && (q.v === ")" || q.v === "]" || q.v === "}")) { if (depth === 0 && q.v === ")") break; depth--; }
        if (q.t === "op" && q.v === "," && depth === 0) { args.push([]); continue; }
        args[args.length - 1].push(q);
      }
      if (j >= toks.length) fail(`the macro ${t.v}( is not closed`, t);
      if (m.params.length === 0 && args.length === 1 && !args[0].length) args.length = 0;
      const body = [];
      m.body.forEach((b, k) => {
        if (b.t === "op" && b.v === "#" && m.body[k + 1] && m.params.includes(m.body[k + 1].v)) return;
        const pk = b.t === "id" ? m.params.indexOf(b.v) : -1;
        if (pk >= 0) {
          const a = expand(args[pk] || [], macros, hide);
          if (k > 0 && m.body[k - 1].t === "op" && m.body[k - 1].v === "#") body.push({ t: "str", v: (args[pk] || []).map(x => x.t === "str" ? JSON.stringify(x.v) : String(x.v)).join(" "), line: t.line, col: t.col });
          else body.push(...a);
        } else body.push(b);
      });
      out.push(...expand(at(body), macros, new Set([...hide, t.v])));
      i = j;
    }
    return out;
  }
  // #if's expression: integers, defined(), the usual operators; an unknown name is 0
  function ppEval(text, macros, line) {
    let toks = lexLine(text, line);
    const pre = [];
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.t === "id" && t.v === "defined") {
        const paren = toks[i + 1] && toks[i + 1].v === "(", name = toks[i + (paren ? 2 : 1)];
        pre.push({ t: "num", v: name && macros.has(name.v) ? 1 : 0, line }); i += paren ? 3 : 1; continue;
      }
      pre.push(t);
    }
    toks = expand(pre, macros).map(t => (t.t === "id" ? { t: "num", v: t.v === "true" ? 1 : 0, line } : t));
    let k = 0;
    const peek = () => toks[k], eat = v => { if (toks[k] && toks[k].v === v) { k++; return true; } return false; };
    const BIN = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
    const prim = () => {
      const t = toks[k++];
      if (!t) fail("#if expression ends too soon", { line, col: 1 });
      if (t.t === "num" || t.t === "chr") return t.v;
      if (t.v === "(") { const v = cond(); eat(")"); return v; }
      if (t.v === "!") return prim() ? 0 : 1;
      if (t.v === "-") return -prim();
      if (t.v === "+") return prim();
      if (t.v === "~") return ~prim();
      return fail(`"${t.v}" in an #if expression`, t);
    };
    const bin = lvl => {
      if (lvl >= BIN.length) return prim();
      let a = bin(lvl + 1);
      for (;;) {
        const t = peek(); if (!t || t.t !== "op" || !BIN[lvl].includes(t.v)) return a;
        k++; const b = bin(lvl + 1);
        a = { "||": a || b ? 1 : 0, "&&": a && b ? 1 : 0, "|": a | b, "^": a ^ b, "&": a & b, "==": +(a === b), "!=": +(a !== b), "<": +(a < b), ">": +(a > b), "<=": +(a <= b), ">=": +(a >= b), "<<": a << b, ">>": a >> b, "+": a + b, "-": a - b, "*": a * b, "/": b ? Math.trunc(a / b) : 0, "%": b ? a % b : 0 }[t.v];
      }
    };
    const cond = () => { const c = bin(0); if (eat("?")) { const a = cond(); eat(":"); const b = cond(); return c ? a : b; } return c; };
    return cond();
  }

  // ---------------------------------------------------------------------------
  // Types
  // ---------------------------------------------------------------------------
  // { k: "int", bits, sgn } | { k: "float", bits } | { k: "bool" } | { k: "void" } | { k: "string" } (Arduino's String)
  // | { k: "cstr" } (char*, const char*) | { k: "array", of, n } | { k: "struct", name, fields: [{ name, type }] } | { k: "stub", name }
  const T = {
    int: (bits, sgn) => ({ k: "int", bits, sgn }), float: bits => ({ k: "float", bits }),
    bool: { k: "bool" }, void: { k: "void" }, string: { k: "string" }, cstr: { k: "cstr" }
  };
  const isInt = t => t && (t.k === "int" || t.k === "bool");
  const isNum = t => t && (t.k === "int" || t.k === "bool" || t.k === "float");
  const isArith = isNum;
  const tname = t => !t ? "?" : (t.k === "obj" || t.k === "lib") ? t.name : t.k === "int" ? `${t.sgn ? "" : "u"}int${t.bits}` : t.k === "float" ? (t.bits === 32 ? "float" : "double") : t.k === "array" ? `${tname(t.of)}[${t.n === undefined ? "" : t.n}]` : t.k === "struct" ? t.name : t.k === "string" ? "String" : t.k === "cstr" ? "char*" : t.k === "stub" ? t.name : t.k;
  // the board's basic types (AVR: int 16 bit, double = float; ESP32: int 32 bit)
  function baseTypes(w) {
    const I = w.int, L = 32;
    return {
      "void": T.void, "bool": T.bool, "boolean": T.bool, "char": T.int(8, true), "signed char": T.int(8, true), "unsigned char": T.int(8, false), "byte": T.int(8, false),
      "short": T.int(16, true), "unsigned short": T.int(16, false), "int": T.int(I, true), "unsigned int": T.int(I, false), "unsigned": T.int(I, false), "word": T.int(I === 16 ? 16 : 16, false),
      "long": T.int(L, true), "unsigned long": T.int(L, false), "long long": T.int(64, true), "unsigned long long": T.int(64, false),
      "float": T.float(32), "double": T.float(w.dbl), "long double": T.float(w.dbl),
      "int8_t": T.int(8, true), "uint8_t": T.int(8, false), "int16_t": T.int(16, true), "uint16_t": T.int(16, false), "int32_t": T.int(32, true), "uint32_t": T.int(32, false),
      "int64_t": T.int(64, true), "uint64_t": T.int(64, false), "size_t": T.int(I === 16 ? 16 : 32, false), "String": T.string, "StreamString": T.string,
      "int_fast8_t": T.int(8, true), "uint_fast8_t": T.int(8, false), "int_least8_t": T.int(8, true), "uint_least8_t": T.int(8, false)
    };
  }
  const sizeOf = (t, w) => t.k === "int" ? t.bits / 8 : t.k === "bool" ? 1 : t.k === "float" ? t.bits / 8 : t.k === "array" ? (t.n || 0) * sizeOf(t.of, w) : t.k === "struct" ? t.fields.reduce((s, f) => s + sizeOf(f.type, w), 0) : t.k === "cstr" ? (w.int === 16 ? 2 : 4) : t.k === "string" ? 6 : 1;

  // ---------------------------------------------------------------------------
  // Parser: the tokens into a syntax tree
  // ---------------------------------------------------------------------------
  const TYPE_WORDS = new Set(["void", "bool", "boolean", "char", "byte", "short", "int", "long", "float", "double", "unsigned", "signed", "word", "String", "StreamString",
    "int8_t", "uint8_t", "int16_t", "uint16_t", "int32_t", "uint32_t", "int64_t", "uint64_t", "size_t", "int_fast8_t", "uint_fast8_t", "int_least8_t", "uint_least8_t"]);
  const QUALS = new Set(["__rtc_data", "const", "volatile", "static", "extern", "inline", "register", "constexpr", "PROGMEM", "unsigned", "signed", "struct", "enum", "auto"]);

  function parse(toks, opts) {
    let k = 0;
    const typedefs = new Map(), structs = new Map(), enums = new Set(), stubs = new Set(opts.stubClasses || []), later = new Set(opts.laterClasses || []), libs = new Set(opts.libClasses || []), needs = opts.needInclude || {};
    const peek = (o = 0) => toks[k + o];
    const at = (v, o = 0) => { const t = toks[k + o]; return !!t && (t.t === "op" || t.t === "id") && t.v === v; };
    const next = () => { const t = toks[k++]; if (!t) fail("the sketch ends too soon (a } or ; missing?)", toks[toks.length - 1]); return t; };
    const eat = v => { if (at(v)) { k++; return true; } return false; };
    const expect = (v, what) => { const t = toks[k]; if (!t || t.v !== v) fail(`expected "${v}"${what ? " " + what : ""}${t ? `, found "${t.v}"` : ""}`, t || toks[toks.length - 1]); k++; return t; };
    const ident = what => { const t = toks[k]; if (!t || t.t !== "id") fail(`expected ${what || "a name"}${t ? `, found "${t.v}"` : ""}`, t || toks[toks.length - 1]); k++; return t; };

    // does a type start here?
    const isTypeStart = (o = 0) => {
      const t = toks[k + o]; if (!t || t.t !== "id") return false;
      return TYPE_WORDS.has(t.v) || QUALS.has(t.v) || typedefs.has(t.v) || structs.has(t.v) || enums.has(t.v) || stubs.has(t.v) || later.has(t.v) || libs.has(t.v) || Object.prototype.hasOwnProperty.call(needs, t.v);
    };
    // type specifiers: { base: "int"|struct name|…, quals } (unsigned long, const char …)
    function typeSpec() {
      const start = peek();
      let words = [], isConst = false, isStatic = false, isRtc = false, struct = null, en = null;
      for (;;) {
        const t = peek(); if (!t || t.t !== "id") break;
        if (t.v === "const" || t.v === "constexpr") { isConst = true; k++; continue; }
        if (t.v === "static") { isStatic = true; k++; continue; }
        if (t.v === "__rtc_data") { isRtc = true; k++; continue; }
        if (["volatile", "extern", "inline", "register", "PROGMEM", "auto"].includes(t.v)) { k++; continue; }
        if (t.v === "struct") { k++; struct = structDef(); continue; }
        if (t.v === "enum") { k++; en = enumDef(); continue; }
        if (later.has(t.v)) fail(`${t.v} is not in the simulation yet (it comes in a later version); it still works on the real board`, t);
        if (Object.prototype.hasOwnProperty.call(needs, t.v) && !libs.has(t.v)) fail(`${t.v} needs ${needs[t.v]} at the top of the sketch`, t);
        if (["unsigned", "signed", "short", "long", "int", "char", "float", "double"].includes(t.v)) { words.push(t.v); k++; continue; }
        if (!words.length && !struct && !en && (TYPE_WORDS.has(t.v) || typedefs.has(t.v) || structs.has(t.v) || enums.has(t.v) || stubs.has(t.v) || libs.has(t.v))) { words.push(t.v); k++; if (at("::")) fail(`"${t.v}::" (C++ scopes) is not supported in the simulation`, peek()); break; }
        break;
      }
      if (at("<")) fail("templates are not supported in the simulation", peek());
      let base;
      if (struct) base = { struct };
      else if (en) base = { name: "int" };
      else if (!words.length) fail("expected a type", start);
      else {
        let w = words.join(" ");
        w = w.replace(/^signed (char)$/, "signed char").replace(/^signed( int)?$/, "int").replace(/^signed /, "").replace(/ int$/, "").replace(/^short int$/, "short").replace(/^unsigned short int$/, "unsigned short");
        if (w === "long long int") w = "long long";
        base = { name: w };
      }
      return { base, isConst, isStatic, isRtc, tok: start };
    }
    function structDef() {
      const nameTok = at("{") ? null : ident("a struct name"), name = nameTok ? nameTok.v : `__anon${k}`;
      if (eat("{")) {
        const fields = [];
        while (!eat("}")) {
          const spec = typeSpec();
          do { const d = declarator(spec); fields.push({ name: d.name, decl: d }); } while (eat(","));
          expect(";", "after a struct member");
        }
        structs.set(name, { name, fields, tok: nameTok });
      } else if (!structs.has(name)) fail(`struct ${name} is not defined`, nameTok);
      return name;
    }
    function enumDef() {
      const nameTok = at("{") ? null : peek().t === "id" ? next() : null;
      if (nameTok) enums.add(nameTok.v);
      if (eat("class")) fail("enum class is not supported in the simulation", peek());
      if (at(":")) { k++; typeSpec(); }
      const items = [];
      if (eat("{")) {
        while (!eat("}")) {
          const n = ident("an enum constant");
          items.push({ name: n.v, value: eat("=") ? assignExpr() : null, tok: n });
          if (!eat(",")) { expect("}", "closing the enum"); break; }
        }
        out.push({ kind: "Enum", items, tok: nameTok || peek() });
      }
      return nameTok ? nameTok.v : "";
    }
    // a declarator: pointers, & (a reference), the name, array sizes, a function's parameters
    function declarator(spec, abstract) {
      let ptr = 0, ref = false;
      for (;;) { if (eat("*")) { ptr++; while (eat("const")); continue; } if (eat("&")) { ref = true; continue; } break; }
      let nameTok = null;
      if (!abstract || (peek() && peek().t === "id")) nameTok = ident("a name");
      const dims = [];
      while (eat("[")) { dims.push(at("]") ? null : expr()); expect("]"); }
      while (eat("PROGMEM"));
      return { spec, ptr, ref, name: nameTok ? nameTok.v : null, tok: nameTok || spec.tok, dims };
    }

    const out = [];   // the top level's declarations, in order
    let lambdas = 0;
    function topLevel() {
      while (k < toks.length) {
        if (eat(";")) continue;
        const t = peek();
        if (t.t === "id" && t.v === "typedef") {
          k++; const spec = typeSpec();
          do { const d = declarator(spec); typedefs.set(d.name, d); } while (eat(","));
          expect(";"); continue;
        }
        if (t.t === "id" && (t.v === "class" || t.v === "template" || t.v === "namespace")) fail(`${t.v} is not supported in the simulation yet (it comes in a later version)`, t);
        if (t.t === "id" && t.v === "using") { while (!eat(";")) next(); continue; }
        if (t.t === "id" && t.v === "ISR" && at("(", 1)) {
          // ISR(TIMER1_COMPA_vect) { … }: an AVR interrupt vector's routine, kept as a function of its own
          k += 2; const v = ident("an interrupt vector"); while (eat(",")) next(); expect(")");
          const body = block();
          out.push({ kind: "Func", decl: { spec: { base: { name: "void" }, tok: t }, ptr: 0, ref: false, name: `__vect_${v.v}`, tok: v, dims: [] }, params: [], body, tok: v, vect: v.v });
          continue;
        }
        if (!isTypeStart()) fail(`"${t.v}" does not start a declaration (a type expected; is the type spelled right?)`, t);
        const spec = typeSpec();
        if (eat(";")) continue;   // struct S { … }; or enum { … };
        const d = declarator(spec);
        if (at("(") && d.dims.length === 0 && !(stubs.has(spec.base.name) && !d.ptr && !at(")", 1) && !isTypeStart(1))) {
          // a function's definition or prototype
          k++;
          const params = [];
          if (!at(")")) {
            if (at("void") && toks[k + 1] && toks[k + 1].v === ")") k++;
            else do {
              if (eat("...")) fail("functions with a variable number of arguments are not supported", peek());
              const ps = typeSpec(), pd = declarator(ps, true);
              params.push({ decl: pd, def: eat("=") ? assignExpr() : null });
            } while (eat(","));
          }
          expect(")", "closing the parameters");
          while (eat("const") || eat("noexcept"));
          if (eat(";")) { out.push({ kind: "Proto", decl: d, params, tok: d.tok }); continue; }
          const body = block();
          out.push({ kind: "Func", decl: d, params, body, tok: d.tok });
          continue;
        }
        const decls = [varRest(d)];
        while (eat(",")) decls.push(varRest(declarator(spec)));
        expect(";", "after a declaration");
        out.push({ kind: "Vars", decls, tok: d.tok, top: true });
      }
    }
    // the rest of a variable's declaration: its initializer
    function varRest(d) {
      let init = null;
      if (eat("=")) init = at("{") ? initList() : assignExpr();
      else if (at("{")) init = initList();
      else if (at("(") && !(d.spec.base.name && /^(int|long|float|double|byte|char|bool|unsigned|short)/.test(d.spec.base.name) && false)) {
        // constructor style: String s("abc"); int x(5);
        k++; const args = []; if (!at(")")) do args.push(assignExpr()); while (eat(",")); expect(")");
        init = { kind: "Ctor", args, tok: d.tok };
      }
      return { decl: d, init };
    }
    function initList() {
      const t = expect("{"), items = [];
      while (!eat("}")) { items.push(at("{") ? initList() : at(".") ? (k++, ident(), expect("="), assignExpr()) : assignExpr()); if (!eat(",")) { expect("}", "closing the list"); break; } }
      return { kind: "List", items, tok: t };
    }

    // statements
    function block() {
      const t = expect("{"), body = [];
      while (!eat("}")) { if (k >= toks.length) fail("a { is not closed", t); body.push(stmt()); }
      return { kind: "Block", body, tok: t };
    }
    function stmt() {
      const t = peek();
      if (t.t === "op" && t.v === "{") return block();
      if (t.t === "op" && t.v === ";") { k++; return { kind: "Empty", tok: t }; }
      if (t.t === "id") {
        switch (t.v) {
          case "if": { k++; expect("("); const c = expr(); expect(")"); const a = stmt(); const b = eat("else") ? stmt() : null; return { kind: "If", c, a, b, tok: t }; }
          case "while": { k++; expect("("); const c = expr(); expect(")"); return { kind: "While", c, body: stmt(), tok: t }; }
          case "do": { k++; const body = stmt(); expect("while"); expect("("); const c = expr(); expect(")"); expect(";"); return { kind: "Do", c, body, tok: t }; }
          case "for": {
            k++; expect("(");
            let init = null;
            if (!eat(";")) {
              if (isTypeStart() && !(peek(1) && peek(1).t === "op" && peek(1).v === "(" && !typedefs.has(t.v))) init = localDecl();
              else { init = { kind: "Expr", e: expr(), tok: peek() }; expect(";"); }
            }
            const c = at(";") ? null : expr(); expect(";");
            const step = at(")") ? null : expr(); expect(")");
            return { kind: "For", init, c, step, body: stmt(), tok: t };
          }
          case "switch": {
            k++; expect("("); const d = expr(); expect(")"); expect("{");
            const cases = [];
            while (!eat("}")) {
              if (eat("case")) { const v = condExpr(); if (eat("...")) fail("case ranges are not supported", peek()); expect(":"); cases.push({ test: v, body: [], tok: t }); continue; }
              if (eat("default")) { expect(":"); cases.push({ test: null, body: [], tok: t }); continue; }
              if (!cases.length) fail("a statement in a switch before its first case", peek());
              cases[cases.length - 1].body.push(stmt());
            }
            return { kind: "Switch", d, cases, tok: t };
          }
          case "break": k++; expect(";"); return { kind: "Break", tok: t };
          case "continue": k++; expect(";"); return { kind: "Continue", tok: t };
          case "return": { k++; const e = at(";") ? null : expr(); expect(";"); return { kind: "Return", e, tok: t }; }
          case "goto": fail("goto is not supported in the simulation", t); break;
          case "asm": case "__asm__": fail("inline assembly is not supported in the simulation", t); break;
          case "typedef": fail("a typedef inside a function: move it to the top of the sketch", t); break;
        }
        if (isTypeStart() && !(peek(1) && peek(1).t === "op" && (peek(1).v === "(" || peek(1).v === ".") && !QUALS.has(t.v) && !TYPE_WORDS.has(t.v))) return localDecl();
      }
      const e = expr(); expect(";", "after a statement");
      return { kind: "Expr", e, tok: t };
    }
    function localDecl() {
      const spec = typeSpec();
      if (eat(";")) return { kind: "Empty", tok: spec.tok };
      const decls = [varRest(declarator(spec))];
      while (eat(",")) decls.push(varRest(declarator(spec)));
      expect(";", "after a declaration");
      return { kind: "Vars", decls, tok: spec.tok };
    }

    // expressions (C's precedence)
    function expr() {
      let e = assignExpr();
      while (at(",")) { const t = next(); e = { kind: "Comma", a: e, b: assignExpr(), tok: t }; }
      return e;
    }
    const ASSIGN = new Set(["=", "+=", "-=", "*=", "/=", "%=", "<<=", ">>=", "&=", "|=", "^="]);
    function assignExpr() {
      const l = condExpr(), t = peek();
      if (t && t.t === "op" && ASSIGN.has(t.v)) { k++; return { kind: "Assign", op: t.v, l, r: assignExpr(), tok: t }; }
      return l;
    }
    function condExpr() {
      const c = binExpr(0);
      if (at("?")) { const t = next(); const a = expr(); expect(":"); const b = condExpr(); return { kind: "Cond", c, a, b, tok: t }; }
      return c;
    }
    const BIN = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
    function binExpr(lvl) {
      if (lvl >= BIN.length) return unary();
      let a = binExpr(lvl + 1);
      for (;;) {
        const t = peek(); if (!t || t.t !== "op" || !BIN[lvl].includes(t.v)) return a;
        k++; a = { kind: "Bin", op: t.v, a, b: binExpr(lvl + 1), tok: t };
      }
    }
    // (type) at k: a cast
    const castAhead = () => {
      if (!at("(")) return false;
      const t = peek(1); if (!t || t.t !== "id") return false;
      if (!(TYPE_WORDS.has(t.v) || typedefs.has(t.v) || structs.has(t.v) || ["unsigned", "signed", "const", "struct", "volatile"].includes(t.v))) return false;
      // String(x) is a call, (String)x a cast
      return true;
    };
    function unary() {
      const t = peek();
      if (t.t === "op") {
        if (t.v === "++" || t.v === "--") { k++; return { kind: "Pre", op: t.v, a: unary(), tok: t }; }
        if (["-", "+", "!", "~"].includes(t.v)) { k++; return { kind: "Un", op: t.v, a: unary(), tok: t }; }
        if (t.v === "&") { k++; return { kind: "Addr", a: unary(), tok: t }; }
        if (t.v === "*") { k++; return { kind: "Deref", a: unary(), tok: t }; }
        if (castAhead()) {
          k++; const spec = typeSpec(), d = declarator(spec, true); expect(")");
          // (const uint8_t[]){3, 4, 5}: a compound literal, an array made on the spot
          return { kind: "Cast", to: d, a: at("{") ? initList() : unary(), tok: t };
        }
      }
      if (t.t === "id" && t.v === "sizeof") {
        k++;
        if (castAhead()) { k++; const spec = typeSpec(), d = declarator(spec, true); expect(")"); return { kind: "SizeofT", to: d, tok: t }; }
        return { kind: "Sizeof", a: unary(), tok: t };
      }
      if (t.t === "id" && /^(static_cast|reinterpret_cast|const_cast)$/.test(t.v)) {
        k++; expect("<"); const spec = typeSpec(), d = declarator(spec, true); expect(">"); expect("("); const a = expr(); expect(")");
        return { kind: "Cast", to: d, a, tok: t };
      }
      if (t.t === "id" && t.v === "new") fail("new (dynamic memory) is not supported in the simulation", t);
      return postfix(primary());
    }
    function postfix(e) {
      for (;;) {
        const t = peek(); if (!t || t.t !== "op") return e;
        if (t.v === "(") { k++; const args = []; if (!at(")")) do args.push(assignExpr()); while (eat(",")); expect(")", "closing the call"); e = { kind: "Call", f: e, args, tok: t }; continue; }
        if (t.v === "[") { k++; const i = expr(); expect("]"); e = { kind: "Index", a: e, i, tok: t }; continue; }
        if (t.v === ".") { k++; const n = ident("a member name"); e = { kind: "Member", a: e, name: n.v, tok: n }; continue; }
        if (t.v === "->") fail("-> (pointers to structs) is not supported in the simulation", t);
        if (t.v === "::") fail(`"::" (C++ scopes) is not supported in the simulation`, t);
        if (t.v === "++" || t.v === "--") { k++; e = { kind: "Post", op: t.v, a: e, tok: t }; continue; }
        return e;
      }
    }
    function primary() {
      const t = next();
      if (t.t === "num") return { kind: "Num", v: t.v, float: t.float, hex: t.hex, suf: t.suf, tok: t };
      if (t.t === "chr") return { kind: "Chr", v: t.v, tok: t };
      if (t.t === "str") { let v = t.v; while (peek() && peek().t === "str") v += next().v; return { kind: "Str", v, tok: t }; }
      if (t.t === "id") {
        if (t.v === "true" || t.v === "false") return { kind: "Num", v: t.v === "true" ? 1 : 0, bool: true, tok: t };
        if (t.v === "nullptr" || t.v === "NULL") return { kind: "Num", v: 0, suf: "", tok: t };
        // a type used as a function: int(x), float(x), String(x), byte(x)
        if ((TYPE_WORDS.has(t.v) || typedefs.has(t.v) || stubs.has(t.v)) && at("(")) return { kind: "TypeCall", name: t.v, tok: t };
        return { kind: "Id", name: t.v, tok: t };
      }
      if (t.v === "(") { const e = expr(); expect(")", "closing the bracket"); return e; }
      if (t.v === "{") { k--; return initList(); }
      // a lambda without arguments, []() { … }: a function of the sketch under a name of its own. It sees the
      // globals, as most do (server.on("/", []() { server.send(…); })); a captured local is not carried over
      if (t.v === "[") {
        while (!at("]")) { const c = next(); if (!c) fail("a lambda's [ has no ]", t); }
        k++;
        if (eat("(")) { if (!eat(")")) { if (at("void") && at(")", 1)) k += 2; else fail("a lambda with arguments is not supported in the simulation: write a function of the sketch and give its name", peek()); } }
        if (eat("->")) typeSpec();
        if (!at("{")) fail("expected the lambda's { body }", peek() || t);
        const name = `__lambda${++lambdas}`, body = block();
        out.push({ kind: "Func", decl: { spec: { base: { name: "void" }, isConst: false, isStatic: false, isRtc: false, tok: t }, ptr: 0, ref: false, name, tok: t, dims: [] }, params: [], body, tok: t, lambda: true });
        return { kind: "Id", name, tok: t, lambda: true };
      }
      return fail(`"${t.v}" cannot start an expression`, t);
    }

    topLevel();
    return { decls: out, typedefs, structs, enums, stubs };
  }

  root.McuSketchParts = { lexLine, preprocess, parse, SketchError, T, isInt, isNum, isArith, tname, baseTypes, sizeOf, KNOWN_HEADERS, STUB_HEADERS, LATER_HEADERS, LIB_HEADERS };
})(typeof window !== "undefined" ? window : globalThis);

/* ---- the compiler: the syntax tree checked and written as JavaScript generators ---- */
(function (root) {
  "use strict";
  const P = root.McuSketchParts, { SketchError, T, isInt, isNum, tname, sizeOf } = P;
  const fail = (msg, tok) => { throw new SketchError(msg, tok ? tok.line : 0, tok ? tok.col : 0); };
  const num = v => (Object.is(v, -0) ? "(-0)" : v < 0 ? `(${v})` : Number.isNaN(v) ? "NaN" : String(v));
  const wrapNum = (v, t) => {
    if (t.k === "bool") return v ? 1 : 0;
    if (t.k === "float") return t.bits === 32 ? Math.fround(v) : v;
    if (t.k !== "int") return v;
    v = Math.trunc(v); if (!isFinite(v)) return 0;
    if (t.bits === 64) return v;
    const m = Math.pow(2, t.bits); v = ((v % m) + m) % m;
    return t.sgn && v >= m / 2 ? v - m : v;
  };
  const CONST$ = {
    idiv: (a, b) => { if (b === 0) throw new SketchError("division by zero"); return Math.trunc(a / b); },
    imod: (a, b) => { if (b === 0) throw new SketchError("division by zero"); return a % b; },
    b64: (op, a, b) => { const x = BigInt(Math.trunc(a)), y = BigInt(Math.trunc(b)); return Number(BigInt.asIntN(64, op === "&" ? x & y : op === "|" ? x | y : x ^ y)); },
    f2i: x => (x !== x ? 0 : Math.trunc(x)),
    round: x => (x >= 0 ? Math.trunc(x + 0.5) : Math.trunc(x - 0.5)) | 0,
    fmod: (a, b) => a % b, rad: x => x * Math.PI / 180, deg: x => x * 180 / Math.PI
  };
  // the stand-ins of libraries the simulation does not run (their calls answer 0)
  const STUB_SETS = {
    "WiFi": { objects: ["WiFi", "MDNS"], classes: ["WiFiClient", "WiFiClientSecure", "WiFiServer", "WebServer", "HTTPClient", "IPAddress", "WiFiUDP", "PubSubClient", "ESP8266WebServer"], consts: { WL_CONNECTED: 3, WL_IDLE_STATUS: 0, WL_DISCONNECTED: 6, WL_CONNECT_FAILED: 4, WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3, WIFI_OFF: 0, HTTP_GET: 1, HTTP_POST: 3 } },
    "Bluetooth": { objects: [], classes: ["BluetoothSerial", "BLEServer", "BLEService", "BLECharacteristic", "BLEAdvertising"], consts: {} },
    "I²C (Wire)": { objects: ["Wire", "Wire1"], classes: ["TwoWire"], consts: {} },
    "SPI": { objects: ["SPI"], classes: ["SPISettings", "SPIClass"], consts: { SPI_MODE0: 0, SPI_MODE1: 1, SPI_MODE2: 2, SPI_MODE3: 3 } },
    "MQTT": { objects: [], classes: ["PubSubClient"], consts: {} },
    // (the made-up network has no Internet behind it: what reaches out answers 0)
    "HTTPClient": { objects: [], classes: ["HTTPClient", "WiFiClientSecure"], consts: { HTTP_CODE_OK: 200 } },
    "WiFiUDP": { objects: [], classes: ["WiFiUDP"], consts: {} }
  };

  let lastNames = null, lastStops = null;
  // dry: for the pin planner's dry run every if and switch goes through $.br / $.sw, which can send the run down
  // a side it never took (makeRun)
  function generate(ast, board, stubNames, dry, debug) {
    let brN = 0;
    const W = { int: board.int, dbl: board.dbl }, BT = P.baseTypes(W);
    const INT = BT.int, LONG = BT.long, ULONG = BT["unsigned long"], DBL = BT.double, FLT = BT.float, CHAR = BT.char, BOOL = T.bool, VOID = T.void, STR = T.string, CSTR = T.cstr;
    const C = +(board.cost.stmt).toPrecision(4);
    const { typedefs, structs, enums } = ast;
    const avr = board.arch === "avr", esp = board.arch === "esp32", F64 = T.float(64), OBJ = name => ({ k: "obj", name });
    const structCache = new Map(), vects = [];
    // the libraries the simulation runs: a class's methods as { a: argument types, r: result, g: it may wait (a generator) }
    const optT = t => ({ t, opt: true });
    const prefs = (r, v) => ({ [`put${r}`]: { a: [CSTR, v], r: BT.size_t, js: "put" }, [`get${r}`]: { a: [CSTR, optT(v)], r: v, js: "get", fill: v.k === "string" ? '""' : "0" } });
    const LIBC = {
      Servo: { make: true, m: { attach: { a: [INT, optT(INT), optT(INT)], r: INT, g: true }, write: { a: [INT], r: VOID, g: true }, writeMicroseconds: { a: [INT], r: VOID, g: true },
        read: { a: [], r: INT }, readMicroseconds: { a: [], r: INT }, attached: { a: [], r: BOOL }, detach: { a: [], r: VOID, g: true }, setPeriodHertz: { a: [INT], r: VOID, esp: true } } },
      LowPower: { m: { powerDown: { a: [INT, INT, INT], r: VOID, g: true }, powerSave: { a: [INT, INT, INT, optT(INT)], r: VOID, g: true }, powerStandby: { a: [INT, INT, INT], r: VOID, g: true },
        powerExtStandby: { a: [INT, INT, INT, optT(INT)], r: VOID, g: true }, adcNoiseReduction: { a: [INT, INT, optT(INT)], r: VOID, g: true },
        idle: { a: [INT, INT, optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT), optT(INT)], r: VOID, g: true } } },
      EEPROM: { m: { read: { a: [INT], r: BT.byte }, write: { a: [INT, INT], r: VOID, g: true }, update: { a: [INT, INT], r: VOID, g: true }, length: { a: [], r: BT["unsigned int"] },
        begin: { a: [LONG], r: BOOL, esp: "ee" }, commit: { a: [], r: BOOL, esp: "ee" }, end: { a: [], r: VOID, esp: "ee" } } },
      Preferences: { make: true, m: Object.assign({ begin: { a: [CSTR, optT(BOOL)], r: BOOL }, end: { a: [], r: VOID }, clear: { a: [], r: BOOL }, remove: { a: [CSTR], r: BOOL }, isKey: { a: [CSTR], r: BOOL } },
        prefs("Char", BT.char), prefs("UChar", BT.byte), prefs("Short", BT.short), prefs("UShort", BT["unsigned short"]), prefs("Int", T.int(32, true)), prefs("UInt", T.int(32, false)), prefs("Long", LONG), prefs("ULong", ULONG),
        prefs("Long64", BT["long long"]), prefs("ULong64", BT["unsigned long long"]), prefs("Float", FLT), prefs("Double", T.float(64)), prefs("Bool", BOOL), prefs("String", STR)) },
      hw_timer_t: { handle: true, m: {} }, portMUX_TYPE: { handle: true, m: {} }
    };
    // the ATmega328P's registers the simulation runs: the ports, the three timers, the pin interrupts
    const REGS = {};
    // (the ATtiny85: port B, timer 0 as the ATmega's, its own timer 1, and the interrupt registers under its names)
    if (avr && board.tiny) ["PORTB", "DDRB", "PINB", "TCCR0A", "TCCR0B", "TCNT0", "OCR0A", "OCR0B", "TCCR1", "TCNT1", "OCR1A", "OCR1B", "OCR1C", "GTCCR", "TIMSK", "TIFR", "GIMSK", "GIFR", "MCUCR", "PCMSK", "SREG", "WDTCR", "MCUSR", "ADCSRA", "PRR"].forEach(r => { REGS[r] = 8; });
    else if (avr && board.ports) {
      ["B", "C", "D"].forEach(q => { REGS[`PORT${q}`] = 8; REGS[`DDR${q}`] = 8; REGS[`PIN${q}`] = 8; });
      [0, 1, 2].forEach(q => ["TCCR_A", "TCCR_B", "TCNT_", "OCR_A", "OCR_B", "TIMSK_", "TIFR_", "PCMSK_"].forEach(r => { REGS[r.replace("_", q)] = q === 1 && /^(TCNT|OCR)/.test(r) ? 16 : 8; }));
      Object.assign(REGS, { ICR1: 16, TCCR1C: 8, GTCCR: 8, EICRA: 8, EIMSK: 8, EIFR: 8, PCICR: 8, PCIFR: 8, SREG: 8, SMCR: 8, MCUCR: 8, WDTCSR: 8, MCUSR: 8, ADCSRA: 8, PRR: 8 });
    }
    const VECTS = board.tiny ? /^(TIMER[01]_(COMPA|COMPB|OVF)|INT0|PCINT0|WDT)_vect$/ : /^(TIMER[012]_(COMPA|COMPB|OVF)|INT[01]|PCINT[012]|WDT)_vect$/;
    const store = (l, v) => (l.reg ? `(yield* $.regW("${l.reg}",${v}))` : `(${l.c}=${v})`);
    // a type as the EEPROM lays it out (get, put)
    const layout = (t, tok) => (t.k === "int" ? `{k:"i",b:${t.bits},s:${t.sgn ? 1 : 0}}` : t.k === "bool" ? '{k:"i",b:8,s:0}' : t.k === "float" ? `{k:"f",b:${t.bits}}` : t.k === "array" && t.n !== undefined ? `{k:"a",n:${t.n},of:${layout(t.of, tok)}}`
      : t.k === "struct" ? `{k:"s",f:[${t.fields.map(f => `["m_${f.name}",${layout(f.type, tok)}]`).join(",")}]}` : fail(`EEPROM.get() and put() need a number, a struct or an array of them, not a ${tname(t)} (for text use a char array)`, tok));
    const scopes = [new Map()];
    const funcs = new Map();
    const globals = [], initBody = [], fnSrc = [], rtcVars = [];
    let fn = null, staticN = 0, tempN = 0;

    // ---- types ----
    function structType(name, tok) {
      if (structCache.has(name)) return structCache.get(name);
      const s = structs.get(name); if (!s) fail(`struct ${name} is not defined`, tok);
      const t = { k: "struct", name, fields: [] };
      structCache.set(name, t);
      s.fields.forEach(f => t.fields.push({ name: f.name, type: declType(f.decl) }));
      return t;
    }
    function specType(spec) {
      if (spec.base.struct) return structType(spec.base.struct, spec.tok);
      const n = spec.base.name;
      if (BT[n]) return BT[n];
      if (typedefs.has(n)) return declType(typedefs.get(n));
      if (structs.has(n)) return structType(n, spec.tok);
      if (enums.has(n)) return INT;
      if (stubNames.dlibs.has(n)) { const L = stubNames.dlibs.get(n); if (L.why) fail(L.why, spec.tok); return { k: "lib", name: L.as || n }; }
      if (stubNames.classes.has(n)) return { k: "stub", name: n };
      if (LIBC[n] && stubNames.libs.has(n)) return OBJ(n);
      return fail(`"${n}" is not a type the simulation knows`, spec.tok);
    }
    function constInt(node, what) {
      const e = ex(node);
      if (e.cv === undefined || !isNum(e.t)) fail(`${what} must be a constant`, node.tok);
      return Math.trunc(e.cv);
    }
    function declType(d, opts) {
      let t = specType(d.spec);
      if (d.ptr) {
        if (d.ptr === 1 && t.k === "obj" && LIBC[t.name].handle) { /* a handle: hw_timer_t *timer */ }
        else if (d.ptr === 1 && t.k === "int" && t.bits === 8 && t.sgn) t = CSTR;
        else if (d.ptr === 1 && opts && opts.param && isNum(t)) t = { k: "array", of: t };
        else fail("pointers are not supported in the simulation (use an array, or a reference parameter with &)", d.tok);
      }
      for (let i = d.dims.length - 1; i >= 0; i--) {
        const n = d.dims[i] === null ? undefined : constInt(d.dims[i], "an array's size");
        if (n !== undefined && !(n > 0 && n <= 1e6)) fail(`an array of ${n} elements`, d.tok);
        t = { k: "array", of: t, n };
      }
      return t;
    }
    const promote = t => (t.k === "bool" || (t.k === "int" && t.bits < W.int) ? INT : t);
    function common(a, b) {
      if (a.k === "float" || b.k === "float") return T.float(Math.max(a.k === "float" ? a.bits : 0, b.k === "float" ? b.bits : 0));
      a = promote(a); b = promote(b);
      if (a.bits === b.bits) return T.int(a.bits, a.sgn && b.sgn);
      return a.bits > b.bits ? a : b;
    }
    const fits = (f, to) => f.k === "bool" || (f.k === "int" && to.k === "int" && ((f.sgn === to.sgn && f.bits <= to.bits) || (!f.sgn && to.sgn && f.bits < to.bits)));
    function wrap(c, t) {
      if (t.k === "bool") return `(${c}?1:0)`;
      if (t.k === "float") return t.bits === 32 ? `Math.fround(${c})` : c;
      if (t.k !== "int") return c;
      if (t.bits === 64) return `Math.trunc(${c})`;
      if (t.bits === 32) return t.sgn ? `(${c}|0)` : `(${c}>>>0)`;
      const sh = 32 - t.bits;
      return t.sgn ? `(${c}<<${sh}>>${sh})` : `(${c}&${Math.pow(2, t.bits) - 1})`;
    }
    const isCharArr = t => t.k === "array" && t.of.k === "int" && t.of.bits === 8;
    const isText = t => t.k === "string" || t.k === "cstr" || isCharArr(t);
    // a value as a JavaScript string (for a String, a print)
    function str(e, tok, fmt) {
      const t = e.t;
      if (t.k === "string") return e.c;
      if (t.k === "cstr" || isCharArr(t)) return `$.cs(${e.c})`;
      if (t.k === "float") return `$.S.flt(${e.c},${fmt ? fmt : 2})`;
      if (t.k === "bool") return fmt ? `$.S.radix(${e.c},${fmt},8)` : `String(${e.c})`;
      if (t.k === "int") return fmt ? `$.S.radix(${e.c},${fmt},${t.bits})` : t.bits === 8 && t.sgn ? `String.fromCharCode(${e.c}&255)` : `String(${e.c})`;
      if (t.k === "stub") return `String(${e.c})`;
      if (t.k === "lib" && t.name === "IPAddress") return `${e.c}.text()`;
      return fail(`a ${tname(t)} cannot be printed or joined to a String`, tok);
    }
    function conv(e, to, tok) {
      const f = e.t;
      if (to.k === "void") return e.c;
      if (f.k === "void") fail("a function that returns nothing (void) is used as a value", tok);
      if (to.k === "obj") {
        if (f.k === "obj" && f.name === to.name) return e.c;
        if (LIBC[to.name].handle && isNum(f) && e.cv === 0) return "null";
        return fail(`a ${to.name} is expected here, not a ${tname(f)}`, tok);
      }
      if (isNum(to)) {
        if (f.k === "serial") return "1";
        if (f.k === "stub") return wrap(e.c, to);
        if (!isNum(f)) fail(`a ${tname(f)} cannot be used as a number${f.k === "string" ? " (use .toInt() or .toFloat())" : ""}`, tok);
        if (e.cv !== undefined) return num(wrapNum(e.cv, to));
        if (to.k === "bool") return f.k === "bool" ? e.c : `(${e.c}?1:0)`;
        if (to.k === "float") return to.bits === 64 || (f.k === "float" && f.bits === 32) || (isInt(f) && (f.k === "bool" || f.bits <= 16)) ? e.c : `Math.fround(${e.c})`;
        if (f.k === "float") return to.bits === 64 ? `$.f2i(${e.c})` : wrap(`$.f2i(${e.c})`, to);
        return fits(f, to) ? e.c : wrap(e.c, to);
      }
      if (to.k === "lib") { if (e.t.k === "lib" && e.t.name === to.name) return e.c; fail(`a ${tname(f)} is not a ${to.name}`, tok); }
      if (to.k === "string") return str(e, tok);
      if (to.k === "cstr") {
        if (f.k === "cstr" || f.k === "string" || isCharArr(f)) return e.c;
        if (isNum(f) && e.cv === 0) return '""';
        return fail(`a ${tname(f)} is not text (char*)`, tok);
      }
      if (to.k === "array") {
        if (f.k === "array") return e.c;
        if (isCharArr(to) && (f.k === "cstr" || f.k === "string")) return `$.chars(undefined,${e.c})`;
        return fail(`an array is expected here, not a ${tname(f)}`, tok);
      }
      if (to.k === "struct") {
        if (f.k === "struct" && f.name === to.name) return `$.clone(${e.c})`;
        return fail(`a ${to.name} is expected here, not a ${tname(f)}`, tok);
      }
      return e.c;
    }
    const constOf = (c, tok) => { try { return new Function("$", `return ${c};`)(CONST$); } catch (err) { return fail(err.message, tok); } };

    // ---- symbols ----
    const lookup = name => { for (let i = scopes.length - 1; i >= 0; i--) { const s = scopes[i].get(name); if (s) return s; } return null; };
    function declare(name, sym, tok) {
      const top = scopes[scopes.length - 1];
      if (top.has(name)) fail(`"${name}" is declared twice`, tok);
      top.set(name, sym); return sym;
    }
    const temp = () => { const n = `_t${++tempN}`; if (fn) fn.temps.push(n); else globals.push(n); return n; };

    // ---- expressions: { c: code, t: type, lv: assignable, cv: constant value } ----
    function ex(n) {
      switch (n.kind) {
        case "Num": {
          if (n.bool) return { c: String(n.v), t: BOOL, cv: n.v };
          if (n.float) { const t = n.tok.f32 ? FLT : DBL; const v = t.bits === 32 ? Math.fround(n.v) : n.v; return { c: num(v), t, cv: v }; }
          const u = /U/.test(n.suf), l = (n.suf.match(/L/g) || []).length;
          const cands = l >= 2 ? [BT["long long"], BT["unsigned long long"]] : l === 1 ? [LONG, ULONG, BT["long long"]] : [INT, BT["unsigned int"], LONG, ULONG, BT["long long"]];
          const t = cands.find(q => (u ? !q.sgn : (q.sgn || n.hex)) && n.v <= (q.bits === 64 ? Number.MAX_SAFE_INTEGER : Math.pow(2, q.bits - (q.sgn ? 1 : 0)) - 1)) || BT["long long"];
          return { c: num(n.v), t, cv: n.v };
        }
        case "Chr": return { c: num(wrapNum(n.v, CHAR)), t: CHAR, cv: wrapNum(n.v, CHAR) };
        case "Str": return { c: JSON.stringify(n.v), t: CSTR, sv: n.v };
        case "Id": return ident(n);
        case "Un": {
          const a = ex(n.a);
          if (n.op === "!") { if (a.t.k === "serial") return { c: "0", t: BOOL, cv: 0 }; if (a.t.k === "obj") return { c: `(${a.c}?0:1)`, t: BOOL }; if (a.t.k === "lib") return { c: `($.ok(${a.c})?0:1)`, t: BOOL }; if (!isNum(a.t) && a.t.k !== "stub") fail(`"!" does not work on a ${tname(a.t)}`, n.tok); return fold({ c: `(${a.c}?0:1)`, t: BOOL }, [a], n.tok); }
          if (!isNum(a.t)) fail(`"${n.op}" does not work on a ${tname(a.t)}`, n.tok);
          const t = promote(a.t), ca = conv(a, t, n.tok);
          if (n.op === "+") return fold({ c: ca, t }, [a], n.tok);
          if (n.op === "-") return fold({ c: t.k === "float" ? `(-${ca})` : wrap(`(-${ca})`, t), t }, [a], n.tok);
          if (t.k !== "int") fail(`"~" needs an integer`, n.tok);
          return fold({ c: t.bits === 64 ? `(-${ca}-1)` : wrap(`(~${ca})`, t), t }, [a], n.tok);
        }
        case "Bin": return bin(n.op, ex(n.a), ex(n.b), n.tok);
        case "Assign": return assign(n);
        case "Pre": case "Post": {
          const l = ex(n.a);
          if (!l.lv || !isNum(l.t)) fail(`"${n.op}" needs a number variable`, n.tok);
          const res = conv(bin(n.op[0], { c: l.c, t: l.t }, { c: "1", t: INT, cv: 1 }, n.tok), l.t, n.tok);
          if (n.kind === "Pre") return { c: store(l, res), t: l.t };
          if (l.reg) fail(`${l.reg}${n.op} : write ${l.reg} ${n.op[0]}= 1`, n.tok);
          const tmp = temp();
          return { c: `(${tmp}=${l.c},${l.c}=${res.split(l.c).join(tmp)},${tmp})`, t: l.t };
        }
        case "Cond": {
          const c = ex(n.c), a = ex(n.a), b = ex(n.b);
          let t;
          if (isNum(a.t) && isNum(b.t)) t = common(a.t, b.t);
          else if (a.t.k === "string" || b.t.k === "string") t = STR;
          else t = a.t;
          return fold({ c: `(${cond(c, n.tok)}?${conv(a, t, n.tok)}:${conv(b, t, n.tok)})`, t }, [c, a, b], n.tok);
        }
        case "Comma": { const a = ex(n.a), b = ex(n.b); return { c: `(${a.c},${b.c})`, t: b.t }; }
        case "Cast": {
          if (n.a.kind === "List") { const to = declType(n.to); if (to.k !== "array" && to.k !== "struct") fail("a { } list can only make an array or a struct: (const uint8_t[]){1, 2, 3}", n.tok); const c = initOf(to, n.a, n.tok); return { c, t: to }; }
          const to = declType(n.to), a = ex(n.a);
          const c = conv(a, to, n.tok);
          return { c: isNum(to) && a.cv !== undefined ? num(wrapNum(a.cv, to)) : c, t: to, cv: isNum(to) && a.cv !== undefined ? wrapNum(a.cv, to) : undefined };
        }
        case "TypeCall": fail("a type is not a value", n.tok); break;
        case "Sizeof": { const a = ex(n.a); const v = a.sv !== undefined ? a.sv.length + 1 : sizeOf(a.t, W); return { c: num(v), t: BT.size_t, cv: v }; }
        case "SizeofT": { const v = sizeOf(declType(n.to), W); return { c: num(v), t: BT.size_t, cv: v }; }
        case "Index": {
          const a = ex(n.a), ie = ex(n.i);
          if (!isNum(ie.t)) fail("an index must be a number", n.tok);
          const i = conv(ie, LONG, n.tok);
          if (a.t.k === "array") {
            if (ie.cv !== undefined && a.t.n !== undefined && (ie.cv < 0 || ie.cv >= a.t.n)) fail(`index ${ie.cv} is outside the array (0 to ${a.t.n - 1})`, n.tok);
            if (/^[\w$.]+$/.test(a.c)) return { c: `${a.c}[$.ix(${a.c},${i})]`, t: a.t.of, lv: a.lv !== false };
            const tmp = temp();
            return { c: `(${tmp}=${a.c})[$.ix(${tmp},${i})]`, t: a.t.of, lv: a.lv !== false };
          }
          if (a.t.k === "cstr" || a.t.k === "string") return { c: `$.chAt(${a.c},${i})`, t: CHAR };
          if (a.t.k === "obj" && a.t.name === "EEPROM") return { c: `$.ee.d[$.ee.ix(${i})]`, t: BT.byte, lv: true };
          return fail(`a ${tname(a.t)} has no elements to index`, n.tok);
        }
        case "Member": {
          const a = ex(n.a);
          if (a.t.k === "struct") {
            const f = a.t.fields.find(q => q.name === n.name); if (!f) fail(`struct ${a.t.name} has no member "${n.name}"`, n.tok);
            return { c: `${a.c}.m_${n.name}`, t: f.type, lv: a.lv !== false };
          }
          if (a.t.k === "stub") return { c: "0", t: INT };
          // a library object's own data (IrReceiver.decodedIRData): a struct its header declares
          if (a.t.k === "lib") { const cls = stubNames.dlibs.get(a.t.name), st = cls && cls.fields && cls.fields[n.name]; if (st) return stubNames.dlibs.has(st) ? { c: `${a.c}.${n.name}`, t: { k: "lib", name: st } } : { c: `${a.c}.${n.name}`, t: structType(st, n.tok), lv: true }; }
          return fail(`a ${tname(a.t)} has no member "${n.name}" (a method needs its brackets)`, n.tok);
        }
        case "Call": return call(n);
        // (&results and &Serial handed to a library: the struct or the port itself)
        case "Addr": { const q = n.a.kind === "Id" ? lookup(n.a.name) : null; if (q && q.type.k === "obj") return ex(n.a); const a = ex(n.a); if (a.t.k === "lib" || a.t.k === "struct" || a.t.k === "serial") return a; }
        // falls through
        case "AddrNo": fail("& (the address of a variable) is not supported in the simulation: pass the variable itself, or use a reference parameter", n.tok); break;
        case "Deref": fail("* (pointers) is not supported in the simulation: use an array or a reference parameter", n.tok); break;
        case "List": fail("a { } list can only initialize a variable", n.tok); break;
      }
      return fail(`this expression (${n.kind}) is not supported`, n.tok);
    }
    // constants fold: when every operand is constant, the code's value replaces it
    function fold(r, ops, tok) {
      if (ops.every(o => o.cv !== undefined) && isNum(r.t)) { const v = wrapNum(constOf(r.c, tok), r.t); r.cv = v; r.c = num(v); }
      return r;
    }
    const cond = (e, tok) => { if (e.t.k === "serial") return "1"; if (e.t.k === "obj") return `(${e.c}?1:0)`; if (e.t.k === "lib") return `$.ok(${e.c})`; if (!isNum(e.t) && e.t.k !== "stub") fail(`a condition must be a number or a comparison, not a ${tname(e.t)}`, tok); return e.c; };
    function ident(n) {
      const s = lookup(n.name);
      if (s) return { c: s.ref ? `${s.js}.v` : s.js, t: s.type, lv: !s.isConst, cv: s.cval, sym: s };
      const K = board.consts;
      if (Object.prototype.hasOwnProperty.call(K, n.name)) { const v = K[n.name], t = Number.isInteger(v) ? (Math.abs(v) < 32768 ? INT : LONG) : DBL; return { c: num(v), t, cv: v }; }
      if (stubNames.consts[n.name] !== undefined) return { c: num(stubNames.consts[n.name]), t: Number.isInteger(stubNames.consts[n.name]) ? INT : FLT, cv: stubNames.consts[n.name] };
      if (n.name === "__LINE__") { const v = (n.tok && n.tok.line) || 0; return { c: num(v), t: INT, cv: v }; }
      if (/^B[01]{1,8}$/.test(n.name)) { const v = parseInt(n.name.slice(1), 2); return { c: num(v), t: INT, cv: v }; }
      if (n.name === "Serial") return { c: "1", t: { k: "serial" } };
      if (/^Serial[1-3]$/.test(n.name) && board.uarts && board.uarts[n.name.slice(6)]) return { c: "1", t: { k: "serial", port: +n.name.slice(6) } };
      if (/^Serial\d$/.test(n.name) || n.name === "SerialBT" || n.name === "ESP") return { c: "0", t: { k: "stub", name: n.name } };
      if (stubNames.libObjects.has(n.name)) return { c: `$.L.${n.name}`, t: { k: "lib", name: stubNames.libObjects.get(n.name) } };
      if (stubNames.u8g2 && root.McuLibs.isFont(n.name)) return { c: JSON.stringify(n.name), t: { k: "lib", name: "font" } };
      if (n.name === "LowPower") { if (!stubNames.libs.has("LowPower")) fail("LowPower needs #include <LowPower.h> at the top of the sketch", n.tok); if (!avr) fail("the LowPower library is for the AVR boards: this one sleeps with esp_deep_sleep_start()", n.tok); return { c: "$.lp", t: OBJ("LowPower") }; }
      if (n.name === "EEPROM") { if (!stubNames.libs.has("EEPROM")) fail("EEPROM needs #include <EEPROM.h> at the top of the sketch", n.tok); return { c: "$.ee", t: OBJ("EEPROM") }; }
      if (REGS[n.name]) return { c: `$.regR("${n.name}")`, t: T.int(REGS[n.name], false), lv: true, reg: n.name };
      if (stubNames.objects.has(n.name)) return { c: "0", t: { k: "stub", name: n.name } };
      if (funcs.has(n.name) || BUILTIN[n.name] || SPECIAL[n.name]) fail(`${n.name} is a function: it needs its brackets ()`, n.tok);
      if (/^(PORT|DDR|PIN)[A-L]$|^(TCCR|OCR|TCNT|TIMSK|TIFR|ICR)\d|^(ADMUX|ADCSR|ADC[HL]?$|UCSR|UBRR|UDR|SPCR|SPSR|SPDR|TW[BCSD]R|EICR|EIMSK|PCICR|PCMSK|WDTCR|WDTCSR|MCUSR|MCUCR|SMCR|ACSR|EE[CD]R|EEAR|GIMSK|GIFR|GTCCR|PLLCSR|USI[CSDB]R|DIDR|PRR$|OSCCAL|CLKPR)/.test(n.name)) fail(board.tiny ? `${n.name}: this register is not in the simulation (the ATtiny85's port B, its timers 0 and 1 and its pin interrupts are); the Arduino functions do the same work` : board.ports ? `${n.name}: this register is not in the simulation (the ports B, C and D, the three timers and the pin interrupts are); the Arduino functions do the same work` : avr ? `${n.name}: the ${board.chip}'s registers are not in the simulation (those of the ATmega328P and the ATtiny85 are); the Arduino functions do the same work` : `${n.name} is a register of the AVR boards: the ${board.name} has none by that name`, n.tok);
      if (Object.prototype.hasOwnProperty.call(LIBC, n.name) || ["Servo", "Preferences"].includes(n.name)) fail(`${n.name} is a type: declare a variable of it (${n.name} name;)`, n.tok);
      return fail(`"${n.name}" is not declared`, n.tok);
    }
    function bin(op, a, b, tok) {
      if (op === "&&" || op === "||") return fold({ c: `(${cond(a, tok)}${op}${cond(b, tok)}?1:0)`, t: BOOL }, [a, b], tok);
      const cmp = ["==", "!=", "<", ">", "<=", ">="].includes(op);
      // text: a String joined with +, text compared
      if (a.t.k === "string" || b.t.k === "string" || (isText(a.t) && isText(b.t))) {
        if (op === "+") return { c: `(${str(a, tok)}+${str(b, tok)})`, t: STR };
        if (cmp && isText(a.t) && isText(b.t)) return { c: `+(${str(a, tok)}${op === "==" ? "===" : op === "!=" ? "!==" : op}${str(b, tok)})`, t: BOOL };
        fail(`"${op}" does not work between a ${tname(a.t)} and a ${tname(b.t)}`, tok);
      }
      // a library type's operators: RTClib's DateTime ± TimeSpan, DateTime − DateTime, TimeSpan ± TimeSpan, comparisons
      if (a.t.k === "lib" && (a.t.name === "DateTime" || a.t.name === "TimeSpan")) {
        const bn = b.t.k === "lib" ? b.t.name : isNum(b.t) ? "num" : "";
        const r = cmp && bn === a.t.name ? BOOL : op === "-" && a.t.name === "DateTime" && bn === "DateTime" ? { k: "lib", name: "TimeSpan" }
          : (op === "+" || op === "-") && (bn === "TimeSpan" || bn === "num") ? { k: "lib", name: a.t.name } : null;
        if (!r) fail(`"${op}" does not work between a ${a.t.name} and a ${bn === "num" ? "number" : bn || tname(b.t)}`, tok);
        return { c: `$.L.op(${a.c},${JSON.stringify(op)},${b.c})`, t: r };
      }
      if (a.t.k === "obj" || b.t.k === "obj") {
        const o = a.t.k === "obj" ? a.t : b.t;
        if (op !== "==" && op !== "!=") fail(`"${op}" does not work on a ${o.name}`, tok);
        return { c: `+(${conv(a, o, tok)}${op === "==" ? "===" : "!=="}${conv(b, o, tok)})`, t: BOOL };
      }
      if (a.t.k === "stub" || b.t.k === "stub") return { c: "0", t: INT };
      // "text" + number: C++ moves along the text (pointer arithmetic), it does not join the two. It compiles,
      // so it runs here too, as on the board, with a note
      if (op === "+" && ((a.t.k === "cstr" && a.sv !== undefined && isNum(b.t)) || (b.t.k === "cstr" && b.sv !== undefined && isNum(a.t)))) {
        const s = a.t.k === "cstr" ? a : b, k = s === a ? b : a;
        if (stubNames.warnings) stubNames.warnings.push({ line: tok && tok.line, msg: '"text" + number does not join them in C++: it gives the text from that many characters on (past its end: rubbish on a board, nothing here). Write String("text") + number' });
        return { c: `${s.c}.slice(Math.max(0,${conv(k, INT, tok)}))`, t: CSTR };
      }
      if (!isNum(a.t) || !isNum(b.t)) fail(`"${op}" does not work between a ${tname(a.t)} and a ${tname(b.t)}${isText(a.t) && op === "+" ? " (make one of them a String: String(\"text\") + value)" : ""}`, tok);
      if (cmp) { const t = common(a.t, b.t); return fold({ c: `+(${conv(a, t, tok)}${op === "==" ? "===" : op === "!=" ? "!==" : op}${conv(b, t, tok)})`, t: BOOL }, [a, b], tok); }
      if (op === "<<" || op === ">>") {
        if (!isInt(a.t) || !isInt(b.t)) fail(`"${op}" needs integers`, tok);
        const t = promote(a.t), ca = conv(a, t, tok), cb = b.c;
        const c = op === "<<" ? (t.bits === 64 ? `Math.trunc(${ca}*Math.pow(2,${cb}))` : wrap(`(${ca}<<${cb})`, t)) : t.bits === 64 ? `Math.floor(${ca}/Math.pow(2,${cb}))` : t.sgn ? `(${ca}>>${cb})` : `(${ca}>>>${cb})`;
        return fold({ c, t }, [a, b], tok);
      }
      const t = common(a.t, b.t), ca = conv(a, t, tok), cb = conv(b, t, tok);
      if (t.k === "float") {
        if (!["+", "-", "*", "/"].includes(op)) fail(`"${op}" needs integers (for a float remainder use fmod())`, tok);
        return fold({ c: t.bits === 32 ? `Math.fround(${ca}${op}${cb})` : `(${ca}${op}${cb})`, t }, [a, b], tok);
      }
      let c;
      switch (op) {
        case "+": case "-": c = wrap(`(${ca}${op}${cb})`, t); break;
        case "*": c = t.bits === 32 ? (t.sgn ? `Math.imul(${ca},${cb})` : `(Math.imul(${ca},${cb})>>>0)`) : wrap(`(${ca}*${cb})`, t); break;
        case "/": c = wrap(`$.idiv(${ca},${cb})`, t); break;
        case "%": c = wrap(`$.imod(${ca},${cb})`, t); break;
        case "&": case "|": case "^": c = t.bits === 64 ? `$.b64("${op}",${ca},${cb})` : wrap(`(${ca}${op}${cb})`, t); break;
        default: fail(`"${op}" is not supported`, tok);
      }
      return fold({ c, t }, [a, b], tok);
    }
    function assign(n) {
      const l = ex(n.l);
      if (!l.lv) fail(l.sym && l.sym.isConst ? `"${n.l.name}" is const: it cannot be changed` : n.l.kind === "Index" ? "this text cannot be changed (a char* or a String): for a text the function fills, declare the parameter as a char array, char b[]" : "the left side of = cannot be assigned", n.tok);
      if (l.t.k === "array") fail("an array cannot be assigned as a whole (copy its elements in a loop, or use strcpy for text)", n.tok);
      const r = n.r.kind === "List" ? fail("a { } list can only initialize a variable", n.tok) : ex(n.r);
      if (n.op === "=") return { c: store(l, conv(r, l.t, n.tok)), t: l.t };
      if (l.t.k === "string") { if (n.op !== "+=") fail(`"${n.op}" does not work on a String`, n.tok); return { c: `(${l.c}=${l.c}+${str(r, n.tok)})`, t: STR }; }
      const res = bin(n.op.slice(0, -1), { c: l.c, t: l.t }, r, n.tok);
      return { c: store(l, conv(res, l.t, n.tok)), t: l.t };
    }

    // ---- calls ----
    const argc = (n, lo, hi) => { if (n.args.length < lo || n.args.length > (hi === undefined ? lo : hi)) fail(`${n.f.name || n.f.kind}() takes ${lo === hi || hi === undefined ? lo : `${lo} to ${hi}`} argument${lo === 1 && (hi === undefined || hi === 1) ? "" : "s"}, not ${n.args.length}`, n.tok); };
    function call(n) {
      const f = n.f;
      if (f.kind === "TypeCall") {
        const args = n.args.map(ex);
        if (stubNames.dlibs.has(f.name)) { specType({ base: { name: f.name }, tok: n.tok }); return { c: `$.L.make(${JSON.stringify(f.name)},[${args.map((e, i) => libArg(e, n.args[i].tok)).join(",")}])`, t: { k: "lib", name: f.name } }; }
        if (stubNames.classes.has(f.name)) return { c: "0", t: { k: "stub", name: f.name } };
        if (f.name === "String") {
          if (!args.length) return { c: '""', t: STR };
          if (args.length === 2) { const a = args[0]; if (!isNum(a.t)) fail("String(value, format) needs a number", n.tok); return { c: str(a, n.tok, conv(args[1], INT, n.tok)), t: STR }; }
          return { c: str(args[0], n.tok), t: STR };
        }
        const to = BT[f.name] || declType(typedefs.get(f.name));
        if (args.length !== 1) fail(`${f.name}(x) takes one value`, n.tok);
        return { c: args[0].cv !== undefined && isNum(to) && isNum(args[0].t) ? num(wrapNum(args[0].cv, to)) : conv(args[0], to, n.tok), t: to, cv: args[0].cv !== undefined && isNum(to) && isNum(args[0].t) ? wrapNum(args[0].cv, to) : undefined };
      }
      if (f.kind === "Member") return method(n);
      if (f.kind !== "Id") fail("only a named function can be called", n.tok);
      const name = f.name;
      if (!lookup(name) && funcs.has(name)) {
        const list = funcs.get(name), fd = list.find(q => n.args.length <= q.params.length && n.args.length >= q.params.filter(p => !p.def).length);
        if (!fd) fail(`${name}() takes ${list.map(q => q.params.length).join(" or ")} argument${list[0].params.length === 1 ? "" : "s"}, not ${n.args.length}`, n.tok);
        const args = fd.params.map((p, i) => {
          const node = i < n.args.length ? n.args[i] : p.def, a = ex(node);
          if (p.ref) {
            if (a.sym && a.sym.ref) return a.sym.js;
            if (!a.lv || a.reg) fail(`${name}(): argument ${i + 1} is a reference (&): it needs a variable`, node.tok);
            return `{get v(){return ${a.c}},set v(_x){${a.c}=_x}}`;
          }
          return conv(a, p.type, node.tok);
        });
        return { c: `(yield* ${fd.js}(${args.join(",")}))`, t: fd.ret };
      }
      if (SPECIAL[name]) return SPECIAL[name](n);
      if (BUILTIN[name]) return BUILTIN[name](n, n.args.map(ex));
      if (LATER_FN[name]) fail(`${name}() is not in the simulation yet (${LATER_FN[name]}); it still works on the real board`, n.tok);
      return fail(`the function ${name}() is not declared`, n.tok);
    }
    const LATER_FN = { touchRead: "touch pins are not simulated", hallRead: "the Hall sensor is not simulated", malloc: "dynamic memory is not supported", free: "dynamic memory is not supported", memcpy: "copy the elements in a loop", sscanf: "use atoi, atof or String.toInt()", scanf: "there is no console input" };

    // the built-in functions: (call node, generated arguments) → { c, t }
    const G = (name, n, a, types, ret, gen) => {
      argc(n, types.filter(t => !t.opt).length, types.length);
      const cs = a.map((e, i) => conv(e, types[i].t || types[i], n.args[i].tok));
      return { c: gen ? `(yield* $.${name}(${cs.join(",")}))` : `$.${name}(${cs.join(",")})`, t: ret };
    };
    const opt = optT;
    // a function of the sketch given by its name (an interrupt's routine): the generator it compiled to
    const fnRef = (node, what) => {
      if (node.kind === "Addr") node = node.a;
      if (node.kind !== "Id" || lookup(node.name) || !funcs.has(node.name)) fail(`${what} needs the name of a function of the sketch here (void name() { … }), without brackets`, node.tok);
      const fd = funcs.get(node.name).find(q => q.params.length === 0);
      if (!fd) fail(`${node.name}() takes arguments: an interrupt's function takes none`, node.tok);
      return fd.js;
    };
    const TIMER = OBJ("hw_timer_t"), espOnly = n => { if (!esp) fail(`${n.f.name}() is an ESP32 function${/^timer/.test(n.f.name) ? (board.ports ? ": on this board set a timer by its registers (TCCR1A, TCCR1B, OCR1A, TIMSK1) and ISR(TIMER1_COMPA_vect)" : ": on this board keep time with millis() or micros()") : ""}`, n.tok); };
    // calls that take a function's name: their arguments are not plain values
    const SPECIAL = {
      attachInterrupt: n => { argc(n, 3); return { c: `$.attachInterrupt(${conv(ex(n.args[0]), INT, n.tok)},${fnRef(n.args[1], "attachInterrupt()")},${conv(ex(n.args[2]), INT, n.tok)})`, t: VOID }; },
      timerAttachInterrupt: n => { espOnly(n); argc(n, 2, 3); return { c: `$.timerAttach(${conv(ex(n.args[0]), TIMER, n.tok)},${fnRef(n.args[1], "timerAttachInterrupt()")})`, t: VOID }; }
    };
    const TM = (name, js, types, ret) => ({ [name]: (n, a) => { espOnly(n); return G(js, n, a, types, ret); } });
    const critical = d => (n, a) => { espOnly(n); argc(n, 1); if (a[0].t.k !== "obj") fail(`${n.f.name}() takes the lock: ${n.f.name}(&mux), with portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;`, n.tok); return { c: `$.crit(${d})`, t: VOID }; };
    const mathFn = (js, k) => (n, a) => { argc(n, k); return fold({ c: DBL.bits === 32 ? `Math.fround(${js}(${a.map((e, i) => conv(e, T.float(64), n.args[i].tok)).join(",")}))` : `${js}(${a.map((e, i) => conv(e, DBL, n.args[i].tok)).join(",")})`, t: DBL }, a, n.tok); };
    const sameNum = (n, a) => { a.forEach((e, i) => { if (!isNum(e.t)) fail(`${n.f.name}() needs numbers`, n.args[i].tok); }); return a.map(e => e.t).reduce(common); };
    const lvArg = (n, a, i) => { if (!a[i].lv || !isInt(a[i].t)) fail(`${n.f.name}(): argument ${i + 1} must be an integer variable`, n.args[i].tok); return a[i]; };
    const text = (n, a, i) => { if (!isText(a[i].t)) fail(`${n.f.name}(): argument ${i + 1} must be text`, n.args[i].tok); return a[i].t.k === "string" || a[i].t.k === "cstr" ? `$.cs(${a[i].c})` : `$.cs(${a[i].c})`; };
    const charBuf = (n, a, i) => { if (!isCharArr(a[i].t)) fail(`${n.f.name}(): argument ${i + 1} must be a char array`, n.args[i].tok); return a[i].c; };
    const fmtArgs = (n, a, from) => `[${a.slice(from).map((e, i) => (isText(e.t) ? `$.cs(${e.c})` : isNum(e.t) ? e.c : fail("printf: an argument that is neither a number nor text", n.args[from + i].tok))).join(",")}]`;
    const BUILTIN = {
      pinMode: (n, a) => G("pinMode", n, a, [INT, INT], VOID, true),
      digitalWrite: (n, a) => G("digitalWrite", n, a, [INT, INT], VOID, true),
      digitalRead: (n, a) => G("digitalRead", n, a, [INT], INT),
      analogRead: (n, a) => G("analogRead", n, a, [INT], INT, true),
      analogReadMilliVolts: (n, a) => G("analogReadMilliVolts", n, a, [INT], ULONG, true),
      analogWrite: (n, a) => G("analogWrite", n, a, [INT, LONG], VOID, true),
      analogReference: (n, a) => G("analogReference", n, a, [INT], VOID),
      analogReadResolution: (n, a) => G("analogReadResolution", n, a, [INT], VOID),
      analogWriteResolution: (n, a) => G("analogWriteResolution", n, a, [INT, opt(INT)], VOID),
      analogWriteFrequency: (n, a) => G("analogWriteFrequency", n, a, [LONG, opt(LONG)], VOID),
      analogWriteFreq: (n, a) => G("analogWriteFreq", n, a, [LONG], VOID, true), analogWriteRange: (n, a) => G("analogWriteRange", n, a, [LONG], VOID, true),
      analogSetAttenuation: (n, a) => G("analogSetAttenuation", n, a, [INT], VOID),
      analogSetPinAttenuation: (n, a) => G("analogSetPinAttenuation", n, a, [INT, INT], VOID),
      delay: (n, a) => G("delay", n, a, [T.float(64)], VOID, true),
      set_sleep_mode: (n, a) => G("sleepMode", n, a, [INT], VOID), sleep_enable: n => { argc(n, 0); return { c: "$.sleepEn(1)", t: VOID }; }, sleep_disable: n => { argc(n, 0); return { c: "$.sleepEn(0)", t: VOID }; },
      sleep_cpu: (n, a) => G("sleepCpu", n, a, [], VOID, true), sleep_mode: (n, a) => G("sleepNow", n, a, [], VOID, true), sleep_bod_disable: (n, a) => G("sleepBod", n, a, [], VOID),
      wdt_enable: (n, a) => G("wdtEnable", n, a, [INT], VOID), wdt_disable: (n, a) => G("wdtDisable", n, a, [], VOID), wdt_reset: (n, a) => G("wdtReset", n, a, [], VOID),
      ...Object.fromEntries(["adc", "all", "timer0", "timer1", "timer2", "spi", "twi", "usart0", "usi"].flatMap(q => [[`power_${q}_disable`, n => { argc(n, 0); return { c: `$.powerPart("${q}",0)`, t: VOID }; }], [`power_${q}_enable`, n => { argc(n, 0); return { c: `$.powerPart("${q}",1)`, t: VOID }; }]])),
      esp_sleep_enable_timer_wakeup: (n, a) => G("espWakeTimer", n, a, [F64], INT), esp_deep_sleep_start: (n, a) => G("espDeep", n, a, [], VOID, true), esp_light_sleep_start: (n, a) => G("espLight", n, a, [], INT, true),
      esp_deep_sleep: (n, a) => G("espDeepSleep", n, a, [F64], VOID, true), esp_sleep_enable_ext0_wakeup: (n, a) => G("espWakeExt0", n, a, [INT, INT], INT), esp_sleep_enable_ext1_wakeup: (n, a) => G("espWakeExt1", n, a, [F64, INT], INT),
      esp_sleep_enable_gpio_wakeup: (n, a) => G("espWakeGpio", n, a, [], INT), gpio_wakeup_enable: (n, a) => G("espGpioWake", n, a, [INT, INT], INT), esp_sleep_get_wakeup_cause: (n, a) => G("espCause", n, a, [], INT),
      esp_sleep_disable_wakeup_source: (n, a) => G("espWakeOff", n, a, [INT], INT), esp_reset_reason: (n, a) => G("espReason", n, a, [], INT), esp_restart: (n, a) => G("espRestart", n, a, [], VOID, true),
      delayMicroseconds: (n, a) => G("delayMicroseconds", n, a, [T.float(64)], VOID, true),
      millis: (n, a) => G("millis", n, a, [], ULONG), micros: (n, a) => G("micros", n, a, [], ULONG),
      yield: (n, a) => G("yieldNow", n, a, [], VOID, true),
      tone: (n, a) => G("tone", n, a, [INT, T.float(64), opt(T.float(64))], VOID, true), noTone: (n, a) => G("noTone", n, a, [INT], VOID, true),
      ledcAttach: (n, a) => G("ledcAttach", n, a, [INT, T.float(64), INT], BOOL, true),
      ledcAttachChannel: (n, a) => G("ledcAttach", n, a, [INT, T.float(64), INT, INT], BOOL, true),
      ledcSetup: (n, a) => G("ledcSetup", n, a, [INT, T.float(64), INT], T.float(64)),
      ledcAttachPin: (n, a) => G("ledcAttachPin", n, a, [INT, INT], VOID, true),
      ledcWrite: (n, a) => G("ledcWrite", n, a, [INT, ULONG], BOOL, true),
      ledcWriteTone: (n, a) => G("ledcWriteTone", n, a, [INT, T.float(64)], T.float(64), true),
      ledcDetach: (n, a) => G("ledcDetach", n, a, [INT], BOOL, true), ledcDetachPin: (n, a) => G("ledcDetach", n, a, [INT], BOOL, true),
      ledcRead: (n, a) => G("ledcRead", n, a, [INT], ULONG),
      dacWrite: (n, a) => G("dacWrite", n, a, [INT, INT], VOID, true), dacDisable: (n, a) => G("dacDisable", n, a, [INT], VOID, true),
      noInterrupts: (n, a) => G("cli", n, a, [], VOID), interrupts: (n, a) => G("sei", n, a, [], VOID), cli: (n, a) => G("cli", n, a, [], VOID), sei: (n, a) => G("sei", n, a, [], VOID),
      digitalPinToInterrupt: (n, a) => G("pinToIrq", n, a, [INT], INT), detachInterrupt: (n, a) => G("detachInterrupt", n, a, [INT], VOID),
      pulseIn: (n, a) => G("pulseIn", n, a, [INT, INT, opt(F64)], ULONG, true), pulseInLong: (n, a) => G("pulseIn", n, a, [INT, INT, opt(F64)], ULONG, true),
      shiftOut: (n, a) => G("shiftOut", n, a, [INT, INT, INT, INT], VOID, true), shiftIn: (n, a) => G("shiftIn", n, a, [INT, INT, INT], BT.byte, true),
      ...TM("timerBegin", "timerBegin", [F64, opt(F64), opt(BOOL)], TIMER), ...TM("timerAlarm", "timerAlarm", [TIMER, F64, BOOL, opt(F64)], VOID), ...TM("timerAlarmWrite", "timerAlarmWrite", [TIMER, F64, BOOL], VOID),
      ...TM("timerAlarmEnable", "timerAlarmOn", [TIMER], VOID), ...TM("timerAlarmDisable", "timerAlarmOff", [TIMER], VOID), ...TM("timerStart", "timerStart", [TIMER], VOID), ...TM("timerStop", "timerStop", [TIMER], VOID),
      ...TM("timerRestart", "timerRestart", [TIMER], VOID), ...TM("timerEnd", "timerEnd", [TIMER], VOID), ...TM("timerDetachInterrupt", "timerDetach", [TIMER], VOID), ...TM("timerWrite", "timerWrite", [TIMER, F64], VOID),
      ...TM("timerRead", "timerRead", [TIMER], BT["unsigned long long"]), ...TM("timerReadMicros", "timerReadMicros", [TIMER], BT["unsigned long long"]), ...TM("timerReadMillis", "timerReadMillis", [TIMER], BT["unsigned long long"]),
      portENTER_CRITICAL: critical(1), portEXIT_CRITICAL: critical(-1), portENTER_CRITICAL_ISR: critical(0), portEXIT_CRITICAL_ISR: critical(0),
      random: (n, a) => G("random", n, a, [LONG, opt(LONG)], LONG), randomSeed: (n, a) => G("randomSeed", n, a, [ULONG], VOID),
      esp_random: (n, a) => G("espRandom", n, a, [], ULONG),
      rand: (n, a) => G("rand", n, a, [], LONG), srand: (n, a) => G("randomSeed", n, a, [ULONG], VOID),
      // (the ESP32's log lines go to a port nobody reads here)
      ...Object.fromEntries(["log_e", "log_w", "log_i", "log_d", "log_v", "log_n"].map(f => [f, () => ({ c: "0", t: VOID })])),
      map: (n, a) => G("map", n, a, [LONG, LONG, LONG, LONG, LONG], LONG),
      constrain: (n, a) => { argc(n, 3); const t = sameNum(n, a), c = a.map((e, i) => conv(e, t, n.args[i].tok)); return fold({ c: `Math.min(Math.max(${c[0]},${c[1]}),${c[2]})`, t }, a, n.tok); },
      min: (n, a) => { argc(n, 2); const t = sameNum(n, a); return fold({ c: `Math.min(${conv(a[0], t, n.tok)},${conv(a[1], t, n.tok)})`, t }, a, n.tok); },
      max: (n, a) => { argc(n, 2); const t = sameNum(n, a); return fold({ c: `Math.max(${conv(a[0], t, n.tok)},${conv(a[1], t, n.tok)})`, t }, a, n.tok); },
      abs: (n, a) => { argc(n, 1); const t = promote(sameNum(n, a)); return fold({ c: wrap(`Math.abs(${conv(a[0], t, n.tok)})`, t), t }, a, n.tok); },
      sq: (n, a) => { argc(n, 1); const t = promote(sameNum(n, a)); return bin("*", { c: conv(a[0], t, n.tok), t, cv: a[0].cv }, { c: conv(a[0], t, n.tok), t, cv: a[0].cv }, n.tok); },
      round: (n, a) => { argc(n, 1); return fold({ c: `$.round(${conv(a[0], T.float(64), n.tok)})`, t: LONG }, a, n.tok); },
      lround: (n, a) => { argc(n, 1); return { c: `$.round(${conv(a[0], T.float(64), n.tok)})`, t: LONG }; },
      sin: mathFn("Math.sin", 1), cos: mathFn("Math.cos", 1), tan: mathFn("Math.tan", 1), asin: mathFn("Math.asin", 1), acos: mathFn("Math.acos", 1), atan: mathFn("Math.atan", 1), atan2: mathFn("Math.atan2", 2),
      sqrt: mathFn("Math.sqrt", 1), pow: mathFn("Math.pow", 2), exp: mathFn("Math.exp", 1), log: mathFn("Math.log", 1), log10: mathFn("Math.log10", 1), log2: mathFn("Math.log2", 1),
      floor: mathFn("Math.floor", 1), ceil: mathFn("Math.ceil", 1), fabs: mathFn("Math.abs", 1), trunc: mathFn("Math.trunc", 1), fmod: mathFn("$.fmod", 2), cbrt: mathFn("Math.cbrt", 1), hypot: mathFn("Math.hypot", 2),
      sinf: mathFn("Math.sin", 1), cosf: mathFn("Math.cos", 1), sqrtf: mathFn("Math.sqrt", 1), powf: mathFn("Math.pow", 2), fabsf: mathFn("Math.abs", 1), expf: mathFn("Math.exp", 1), logf: mathFn("Math.log", 1), floorf: mathFn("Math.floor", 1), ceilf: mathFn("Math.ceil", 1), roundf: mathFn("Math.round", 1), tanf: mathFn("Math.tan", 1), atan2f: mathFn("Math.atan2", 2),
      radians: mathFn("$.rad", 1), degrees: mathFn("$.deg", 1),
      isnan: (n, a) => { argc(n, 1); return { c: `+Number.isNaN(${a[0].c})`, t: BOOL }; }, isinf: (n, a) => { argc(n, 1); return { c: `+(Math.abs(${a[0].c})===Infinity)`, t: BOOL }; },
      bit: (n, a) => { argc(n, 1); return bin("<<", { c: "1", t: ULONG, cv: 1 }, a[0], n.tok); }, _BV: (n, a) => { argc(n, 1); return bin("<<", { c: "1", t: INT, cv: 1 }, a[0], n.tok); },
      bitRead: (n, a) => { argc(n, 2); return bin("&", bin(">>", a[0], a[1], n.tok), { c: "1", t: INT, cv: 1 }, n.tok); },
      bitSet: (n, a) => { argc(n, 2); const l = lvArg(n, a, 0); return { c: store(l, conv(bin("|", { c: l.c, t: l.t }, bin("<<", { c: "1", t: ULONG, cv: 1 }, a[1], n.tok), n.tok), l.t, n.tok)), t: l.t }; },
      bitClear: (n, a) => { argc(n, 2); const l = lvArg(n, a, 0); return { c: store(l, conv(bin("&", { c: l.c, t: l.t }, { c: `(~(1<<${a[1].c}))`, t: LONG }, n.tok), l.t, n.tok)), t: l.t }; },
      bitToggle: (n, a) => { argc(n, 2); const l = lvArg(n, a, 0); return { c: store(l, conv(bin("^", { c: l.c, t: l.t }, bin("<<", { c: "1", t: ULONG, cv: 1 }, a[1], n.tok), n.tok), l.t, n.tok)), t: l.t }; },
      bitWrite: (n, a) => { argc(n, 3); const l = lvArg(n, a, 0); return { c: store(l, conv({ c: `(${cond(a[2], n.tok)}?(${l.c}|(1<<${a[1].c})):(${l.c}&~(1<<${a[1].c})))`, t: LONG }, l.t, n.tok)), t: l.t }; },
      lowByte: (n, a) => { argc(n, 1); return { c: `(${conv(a[0], LONG, n.tok)}&255)`, t: BT.byte }; }, highByte: (n, a) => { argc(n, 1); return { c: `((${conv(a[0], LONG, n.tok)}>>8)&255)`, t: BT.byte }; },
      word: (n, a) => { argc(n, 1, 2); return a.length === 1 ? { c: conv(a[0], BT.word, n.tok), t: BT.word } : { c: `(((${a[0].c}&255)<<8)|(${a[1].c}&255))`, t: BT.word }; },
      strlen: (n, a) => { argc(n, 1); return { c: `${text(n, a, 0)}.length`, t: BT.size_t }; },
      strcmp: (n, a) => { argc(n, 2); return { c: `$.strcmp(${text(n, a, 0)},${text(n, a, 1)})`, t: INT }; },
      strncmp: (n, a) => { argc(n, 3); return { c: `$.strcmp(${text(n, a, 0)}.slice(0,${a[2].c}),${text(n, a, 1)}.slice(0,${a[2].c}))`, t: INT }; },
      strcpy: (n, a) => { argc(n, 2); return { c: `$.strcpy(${charBuf(n, a, 0)},${text(n, a, 1)})`, t: VOID }; },
      strncpy: (n, a) => { argc(n, 3); return { c: `$.strcpy(${charBuf(n, a, 0)},${text(n, a, 1)}.slice(0,${a[2].c}))`, t: VOID }; },
      strcat: (n, a) => { argc(n, 2); return { c: `$.strcpy(${charBuf(n, a, 0)},$.cs(${a[0].c})+${text(n, a, 1)})`, t: VOID }; },
      sprintf: (n, a) => { if (a.length < 2) fail("sprintf(buffer, format, …)", n.tok); return { c: `$.strcpy(${charBuf(n, a, 0)},$.fmt(${text(n, a, 1)},${fmtArgs(n, a, 2)}))`, t: INT }; },
      snprintf: (n, a) => { if (a.length < 3) fail("snprintf(buffer, size, format, …)", n.tok); return { c: `$.strcpy(${charBuf(n, a, 0)},$.fmt(${text(n, a, 2)},${fmtArgs(n, a, 3)}).slice(0,Math.max(0,${a[1].c}-1)))`, t: INT }; },
      dtostrf: (n, a) => { argc(n, 4); return { c: `$.strcpy(${charBuf(n, a, 3)},$.dtostrf(${a[0].c},${a[1].c},${a[2].c}))`, t: VOID }; },
      itoa: (n, a) => { argc(n, 3); return { c: `$.strcpy(${charBuf(n, a, 1)},$.S.radix(${a[0].c},${a[2].c},${W.int}))`, t: VOID }; },
      ltoa: (n, a) => { argc(n, 3); return { c: `$.strcpy(${charBuf(n, a, 1)},$.S.radix(${a[0].c},${a[2].c},32))`, t: VOID }; },
      atoi: (n, a) => { argc(n, 1); return { c: wrap(`$.atoi(${text(n, a, 0)})`, INT), t: INT }; }, atol: (n, a) => { argc(n, 1); return { c: `($.atoi(${text(n, a, 0)})|0)`, t: LONG }; },
      atof: (n, a) => { argc(n, 1); return { c: wrap(`$.atof(${text(n, a, 0)})`, DBL), t: DBL }; },
      memset: (n, a) => { argc(n, 3); if (a[0].t.k !== "array") fail("memset() needs an array", n.tok); return { c: `${a[0].c}.fill(${a[1].c})`, t: VOID }; },
      isDigit: (n, a) => { argc(n, 1); return { c: `+(${a[0].c}>=48&&${a[0].c}<=57)`, t: BOOL }; }, isdigit: (n, a) => { argc(n, 1); return { c: `+(${a[0].c}>=48&&${a[0].c}<=57)`, t: BOOL }; },
      isAlpha: (n, a) => { argc(n, 1); return { c: `+/[A-Za-z]/.test(String.fromCharCode(${a[0].c}))`, t: BOOL }; }, isalpha: (n, a) => { argc(n, 1); return { c: `+/[A-Za-z]/.test(String.fromCharCode(${a[0].c}))`, t: BOOL }; },
      isAlphaNumeric: (n, a) => { argc(n, 1); return { c: `+/[A-Za-z0-9]/.test(String.fromCharCode(${a[0].c}))`, t: BOOL }; }, isSpace: (n, a) => { argc(n, 1); return { c: `+/\\s/.test(String.fromCharCode(${a[0].c}))`, t: BOOL }; }, isspace: (n, a) => { argc(n, 1); return { c: `+/\\s/.test(String.fromCharCode(${a[0].c}))`, t: BOOL }; },
      isUpperCase: (n, a) => { argc(n, 1); return { c: `+(${a[0].c}>=65&&${a[0].c}<=90)`, t: BOOL }; }, isLowerCase: (n, a) => { argc(n, 1); return { c: `+(${a[0].c}>=97&&${a[0].c}<=122)`, t: BOOL }; },
      toupper: (n, a) => { argc(n, 1); return { c: `(${a[0].c}>=97&&${a[0].c}<=122?${a[0].c}-32:${a[0].c})`, t: INT }; }, tolower: (n, a) => { argc(n, 1); return { c: `(${a[0].c}>=65&&${a[0].c}<=90?${a[0].c}+32:${a[0].c})`, t: INT }; },
      F: (n, a) => { argc(n, 1); return a[0]; }, PSTR: (n, a) => { argc(n, 1); return a[0]; },
      pgm_read_byte: (n, a) => { argc(n, 1); return a[0]; }, pgm_read_word: (n, a) => { argc(n, 1); return a[0]; }
    };

    // a value handed to a library: a number, text, an array (a bitmap, a custom character) or a library object
    function libArg(e, tok) {
      if (e.t.k === "lib" || e.t.k === "fn") return e.c;
      if (e.t.k === "string" || e.t.k === "array" || e.t.k === "struct") return e.c;
      if (e.t.k === "serial") return `$.port(${e.t.port || 0})`;
      if (isText(e.t)) return `$.cs(${e.c})`;
      if (isNum(e.t)) return e.c;
      return fail(`a ${tname(e.t)} cannot be handed to a library`, tok);
    }
    // methods: Serial's, a String's, the stand-in libraries'
    function method(n) {
      const o = ex(n.f.a), m = n.f.name;
      // a library's method takes a function of the sketch by its name (server.on("/", handleRoot)) or as a lambda
      const fnArg = q => { const id = q.kind === "Addr" ? q.a : q; if (o.t.k !== "lib" || id.kind !== "Id" || lookup(id.name) || !funcs.has(id.name)) return null; const fd = funcs.get(id.name).find(f => f.params.length === 0); if (!fd) fail(`${id.name}() takes arguments: a function handed to ${tname(o.t)}.${m}() takes none`, q.tok); return { c: fd.js, t: { k: "fn" } }; };
      // (a library's out-parameter given as &x, readBoth(&t, &h): the variable itself, checked against the method's references below)
        const a = n.args.map(q => fnArg(q) || (o.t && o.t.k === "lib" && q.kind === "Addr" && q.a.kind === "Id" && (() => { const y = lookup(q.a.name); return y && isNum(y.type); })() ? Object.assign(ex(q.a), { addr: true }) : ex(q))), nm = `${o.t && o.t.k === "serial" ? "Serial" + (o.t.port || "") : tname(o.t)}.${m}`;
      const need = (lo, hi) => { if (a.length < lo || a.length > (hi === undefined ? lo : hi)) fail(`${nm}() takes ${lo === (hi === undefined ? lo : hi) ? lo : `${lo} to ${hi}`} argument${lo === 1 && (hi === undefined || hi === 1) ? "" : "s"}, not ${a.length}`, n.tok); };
      if (o.t.k === "serial") {
        const SP = o.t.port ? `$.port(${o.t.port})` : "$.ser";
        switch (m) {
          case "begin": need(1, 4); return { c: `${SP}.begin(${conv(a[0], T.float(64), n.tok)}${a.length === 4 ? `,${conv(a[2], INT, n.tok)},${conv(a[3], INT, n.tok)}` : ""})`, t: VOID };
          case "end": case "flush": case "setDebugOutput": case "setRxBufferSize": case "setTxBufferSize": return { c: "0", t: VOID };
          case "setTimeout": need(1); return { c: `${SP}.setTimeout(${conv(a[0], T.float(64), n.tok)})`, t: VOID };
          case "print": case "println": {
            need(m === "print" ? 1 : 0, 2);
            const s = a.length ? str(a[0], n.args[0].tok, a.length > 1 ? conv(a[1], INT, n.tok) : undefined) : '""';
            return { c: `${SP}.p(${s}${m === "println" ? '+"\\n"' : ""})`, t: BT.size_t };
          }
          case "write": need(1, 2); return { c: `${SP}.p(${isText(a[0].t) ? `$.cs(${a[0].c})${a.length > 1 ? `.slice(0,${a[1].c})` : ""}` : `String.fromCharCode(${conv(a[0], INT, n.tok)}&255)`})`, t: BT.size_t };
          case "printf": if (!a.length) fail("Serial.printf(format, …)", n.tok); return { c: `${SP}.p($.fmt(${text({ f: { name: "Serial.printf" }, args: n.args }, a, 0)},${fmtArgs(n, a, 1)}))`, t: BT.size_t };
          case "available": need(0); return { c: `${SP}.available()`, t: INT };
          case "availableForWrite": need(0); return { c: "63", t: INT };
          case "read": need(0); return { c: `${SP}.read()`, t: INT };
          case "peek": need(0); return { c: `${SP}.peek()`, t: INT };
          case "readString": need(0); return { c: `(yield* ${SP}.readString())`, t: STR };
          case "readStringUntil": need(1); return { c: `(yield* ${SP}.readString(${conv(a[0], INT, n.tok)}))`, t: STR };
          case "parseInt": need(0); return { c: `(yield* ${SP}.parseInt())`, t: LONG };
          case "parseFloat": need(0); return { c: `Math.fround(yield* ${SP}.parseFloat())`, t: FLT };
        }
        return fail(`${nm}() is not in the simulation`, n.tok);
      }
      if (o.t.k === "obj") {
        const cls = LIBC[o.t.name];
        if (o.t.name === "EEPROM" && (m === "get" || m === "put")) {
          need(2); const addr = conv(a[0], LONG, n.tok);
          if (m === "put") return { c: `(yield* $.ee.put(${addr},${a[1].t.k === "cstr" || a[1].t.k === "string" ? fail("EEPROM.put() of text: copy it into a char array first", n.tok) : a[1].c},${layout(a[1].t, n.tok)}))`, t: VOID };
          const l = a[1]; if (!l.lv || l.reg) fail("EEPROM.get(address, variable) fills a variable", n.tok);
          return { c: l.t.k === "array" || l.t.k === "struct" ? `$.ee.fill(${l.c},${addr},${layout(l.t, n.tok)})` : `(${l.c}=$.ee.get(${addr},${layout(l.t, n.tok)}))`, t: VOID };
        }
        const d = Object.prototype.hasOwnProperty.call(cls.m, m) ? cls.m[m] : null;
        if (!d) fail(cls.handle ? `a ${o.t.name} has no methods (use the timer functions: timerAlarm(timer, …))` : `${o.t.name}.${m}() is not in the simulation`, n.tok);
        if (d.esp && !(d.esp === "ee" ? board.eeBegin : esp)) fail(d.esp === "ee" ? `EEPROM.${m}() is not on this board: its EEPROM keeps every write at once` : `${o.t.name}.${m}() is on the ESP32 only`, n.tok);
        need(d.a.filter(q => !q.opt).length, d.a.length);
        const cs = d.a.map((q, i) => { const ty = q.t || q; if (i >= a.length) return d.fill !== undefined ? d.fill : null; return ty.k === "cstr" ? `$.cs(${conv(a[i], ty, n.args[i].tok)})` : conv(a[i], ty, n.args[i].tok); }).filter(q => q !== null);
        const c = `${o.c}.${d.js || m}(${cs.join(",")})`;
        return { c: d.g ? `(yield* ${c})` : c, t: d.r };
      }
      if (o.t.k === "lib") {
        const cls = stubNames.dlibs.get(o.t.name), spec = cls && root.McuLibs.methodOf(cls, m), on = o.t.name;
        if (!spec) fail(`${on}.${m}() is not in the simulation`, n.tok);
        if (a.length < spec.lo || a.length > spec.hi) fail(`${on}.${m}() takes ${spec.lo === spec.hi ? spec.lo : `${spec.lo} to ${spec.hi}`} argument${spec.hi === 1 ? "" : "s"}, not ${a.length}`, n.tok);
        const rt = spec.ret === "void" ? VOID : spec.ret === "bool" ? BOOL : spec.ret === "String" ? STR : stubNames.dlibs.has(spec.ret) ? { k: "lib", name: spec.ret } : BT[spec.ret] || INT;
        // a library that prints the value itself (Adafruit_7segment: a number right-aligned): the value, its kind, the base or digits
        if ((m === "print" || m === "println") && cls.rawPrint) {
          if (!a.length) return { c: `(yield* ${o.c}.${m}())`, t: rt };
          const t0 = a[0].t, kind = isText(t0) ? "s" : t0.k === "float" ? "f" : t0.k === "int" && t0.bits === 8 ? (t0.sgn ? "c" : "u8") : "i";
          if (kind !== "s" && !isNum(t0)) fail(`a ${tname(t0)} cannot be printed`, n.args[0].tok);
          return { c: `(yield* ${o.c}.${m}(${kind === "s" ? str(a[0], n.args[0].tok) : a[0].c},"${kind}"${a.length > 1 ? "," + conv(a[1], INT, n.tok) : ""}))`, t: rt };
        }
        if (m === "print" || m === "println") {
          const s = a.length ? str(a[0], n.args[0].tok, a.length > 1 ? conv(a[1], INT, n.tok) : undefined) : '""';
          return { c: `(yield* ${o.c}.${m}(${s}))`, t: rt };
        }
        if (m === "printf") return { c: `(yield* ${o.c}.print($.fmt(${text({ f: { name: on + ".printf" }, args: n.args }, a, 0)},${fmtArgs(n, a, 1)})))`, t: rt };
        // (a text written: a display prints it; Wire sends its bytes with its own write())
        if (m === "write" && a.length === 1 && isText(a[0].t)) return { c: `(yield* (${o.c}.print?${o.c}.print($.cs(${a[0].c})):${o.c}.write($.cs(${a[0].c}))))`, t: rt };
        const refArg = (e, i) => {
          if (!spec.refs.includes(i)) { if (e.addr) fail("& (the address of a variable) is not supported in the simulation here: pass the variable itself", n.args[i].tok); return libArg(e, n.args[i].tok); }
          if (e.sym && e.sym.ref) return e.sym.js;
          if (!e.lv || e.reg || !isNum(e.t)) fail(`${on}.${m}(): argument ${i + 1} is a reference: it needs a number variable`, n.args[i].tok);
          return `{get v(){return ${e.c}},set v(_x){${e.c}=_x}}`;
        };
        return { c: `(yield* ${o.c}.${m}(${a.map(refArg).join(",")}))`, t: rt };
      }
      if (o.t.k === "stub" && o.t.name === "ESP" && (m === "deepSleep" || m === "restart" || m === "reset")) {
        if (m === "deepSleep") { need(1, 2); return { c: `(yield* $.espDeepSleep(${conv(a[0], F64, n.tok)}))`, t: VOID }; }
        need(0); return { c: "(yield* $.espRestart())", t: VOID };
      }
      if (o.t.k === "stub") { stubNames.used.add(o.t.name); return { c: `$.stub(${JSON.stringify(nm)},[${a.map(e => (isNum(e.t) || isText(e.t) ? e.c : "0")).join(",")}])`, t: INT }; }
      if (o.t.k === "string") {
        const s = o.c, mut = c => { if (!o.lv) fail(`${nm}() changes the String: it needs a variable`, n.tok); return { c: `(${s}=${c})`, t: VOID }; };
        const tx = i => str(a[i], n.args[i].tok), iv = i => conv(a[i], LONG, n.args[i].tok);
        switch (m) {
          case "length": need(0); return { c: `${s}.length`, t: INT };
          case "charAt": need(1); return { c: `$.chAt(${s},${iv(0)})`, t: CHAR };
          case "indexOf": need(1, 2); return { c: `${s}.indexOf(${tx(0)}${a.length > 1 ? "," + iv(1) : ""})`, t: INT };
          case "lastIndexOf": need(1, 2); return { c: `${s}.lastIndexOf(${tx(0)}${a.length > 1 ? "," + iv(1) : ""})`, t: INT };
          case "substring": need(1, 2); return { c: `${s}.substring(${iv(0)}${a.length > 1 ? "," + iv(1) : ""})`, t: STR };
          case "toInt": need(0); return { c: `($.atoi(${s})|0)`, t: LONG };
          case "toFloat": need(0); return { c: `Math.fround($.atof(${s}))`, t: FLT };
          case "toDouble": need(0); return { c: wrap(`$.atof(${s})`, DBL), t: DBL };
          case "equals": need(1); return { c: `+(${s}===${tx(0)})`, t: BOOL };
          case "equalsIgnoreCase": need(1); return { c: `+(${s}.toLowerCase()===${tx(0)}.toLowerCase())`, t: BOOL };
          case "startsWith": need(1); return { c: `+${s}.startsWith(${tx(0)})`, t: BOOL };
          case "endsWith": need(1); return { c: `+${s}.endsWith(${tx(0)})`, t: BOOL };
          case "compareTo": need(1); return { c: `$.strcmp(${s},${tx(0)})`, t: INT };
          case "c_str": need(0); return { c: s, t: CSTR };
          case "isEmpty": need(0); return { c: `+(${s}.length===0)`, t: BOOL };
          case "toUpperCase": need(0); return mut(`${s}.toUpperCase()`);
          case "toLowerCase": need(0); return mut(`${s}.toLowerCase()`);
          case "trim": need(0); return mut(`${s}.trim()`);
          case "replace": need(2); return mut(`${s}.split(${tx(0)}).join(${tx(1)})`);
          case "remove": need(1, 2); return mut(a.length > 1 ? `${s}.slice(0,${iv(0)})+${s}.slice(${iv(0)}+${iv(1)})` : `${s}.slice(0,${iv(0)})`);
          case "concat": need(1); return { c: `(${s}=${s}+${tx(0)},1)`, t: BOOL };
          case "setCharAt": need(2); return mut(`${s}.slice(0,${iv(0)})+String.fromCharCode(${iv(1)}&255)+${s}.slice(${iv(0)}+1)`);
          case "reserve": return { c: "1", t: BOOL };
          // (a StreamString: text that is printed into)
          case "printf": if (!a.length) need(1); return { c: `(${s}=${s}+$.fmt(${text({ f: { name: "String.printf" }, args: n.args }, a, 0)},${fmtArgs(n, a, 1)}),1)`, t: INT };
          case "print": case "println": need(m === "print" ? 1 : 0, 2); return { c: `(${s}=${s}+${a.length ? str(a[0], n.args[0].tok, a.length > 1 ? conv(a[1], INT, n.tok) : undefined) : '""'}${m === "println" ? '+"\\r\\n"' : ""},1)`, t: INT };
          case "toCharArray": need(2); if (!isCharArr(a[0].t)) fail("toCharArray() needs a char array", n.tok); return { c: `$.strcpy(${a[0].c},${s}.slice(0,Math.max(0,${iv(1)}-1)))`, t: VOID };
        }
        return fail(`String.${m}() is not in the simulation`, n.tok);
      }
      return fail(`a ${tname(o.t)} has no method ${m}()`, n.tok);
    }

    // ---- declarations ----
    const ARR = t => (t.k === "bool" ? "u8" : t.k === "float" ? (t.bits === 32 ? "f32" : "f64") : t.bits === 64 ? "f64" : (t.sgn ? "i" : "u") + t.bits);
    // a variable's starting value: its initializer converted, or zero
    function initOf(t, init, tok) {
      if (t.k === "lib") {
        const L = stubNames.dlibs.get(t.name);
        if (!init || init.kind === "Ctor") return `$.L.make(${JSON.stringify(t.name)},[${(init ? init.args : []).map(q => libArg(ex(q), q.tok)).join(",")}])`;
        if (L && init.kind === "List") fail(`${t.name} starts from its constructor: ${t.name} name(…);`, tok);
        return conv(ex(init), t, tok);
      }
      if (t.k === "obj") {
        if (init && init.kind === "Ctor") { if (init.args.length > 1) fail(`a ${t.name} takes no starting values`, tok); init = init.args[0] || null; }
        if (init && init.kind === "List") fail(`a ${t.name} cannot start from a { } list`, tok);
        if (!init) return LIBC[t.name].make ? `$.mk(${JSON.stringify(t.name)})` : "null";
        return conv(ex(init), t, tok);
      }
      if (init && init.kind === "Ctor") {
        if (t.k === "stub") return "0";
        if (init.args.length !== 1) fail("one starting value is expected", tok);
        init = init.args[0];
      }
      if (t.k === "array") {
        const dims = []; let e = t; while (e.k === "array") { dims.push(e.n); e = e.of; }
        if (isCharArr(t) && init && init.kind !== "List") {
          const s = ex(init); if (!isText(s.t)) fail("a char array starts from text in quotes or a { } list", tok);
          if (t.n === undefined) { if (s.sv === undefined) fail("an array without a size needs constant text", tok); t.n = s.sv.length + 1; }
          else if (s.sv !== undefined && s.sv.length > t.n) fail(`the text (${s.sv.length} characters) does not fit the array of ${t.n}`, tok);
          return `$.chars(${t.n},${str(s, tok)})`;
        }
        if (init && init.kind !== "List") fail("an array starts from a { } list", tok);
        if (t.n === undefined) { if (!init) fail("an array without a size needs a { } list", tok); t.n = init.items.length; dims[0] = t.n; }
        if (init && init.items.length > t.n) fail(`${init.items.length} values for an array of ${t.n}`, init.tok);
        const leafInit = (lt, node) => (node.kind === "List" && lt.k !== "struct" && lt.k !== "array" ? fail("too many { } levels", node.tok) : lt.k === "struct" || lt.k === "array" ? initOf(lt, node, node.tok) : conv(ex(node), lt, node.tok));
        if (isNum(e)) {
          const lit = (at, node) => (at.k === "array" ? (node.kind !== "List" ? fail("a { } list is expected for each row", node.tok) : (node.items.length > at.n ? fail(`${node.items.length} values for a row of ${at.n}`, node.tok) : `[${node.items.map(q => lit(at.of, q)).join(",")}]`)) : leafInit(at, node));
          if (dims.some(d => d === undefined)) fail("only the first size of an array may be left out", tok);
          return `$.A("${ARR(e)}",[${dims.join(",")}],${init ? `[${init.items.map(q => lit(t.of, q)).join(",")}]` : "null"})`;
        }
        if (dims.length > 1) fail("arrays of Strings or structs with more than one dimension are not supported", tok);
        const items = init ? init.items.map(q => leafInit(e, q)) : [];
        return `$.O(${t.n},()=>(${initOf(e, null, tok)}),[${items.join(",")}])`;
      }
      if (t.k === "struct") {
        if (init && init.kind !== "List") return conv(ex(init), t, tok);
        if (init && init.items.length > t.fields.length) fail(`${init.items.length} values for the ${t.fields.length} members of ${t.name}`, init.tok);
        return `{${t.fields.map((f, i) => `m_${f.name}:${initOf(f.type, init && init.items[i] ? init.items[i] : null, tok)}`).join(",")}}`;
      }
      if (init && init.kind === "List") { if (init.items.length !== 1) fail("one starting value is expected", tok); init = init.items[0]; }
      if (!init) return t.k === "string" || t.k === "cstr" ? '""' : "0";
      return conv(ex(init), t, tok);
    }
    function declVar(v, isGlobal, lines) {
      const d = v.decl, t = declType(d), isConst = d.spec.isConst;
      if (t.k === "void") fail("a variable cannot be void", d.tok);
      if (d.ref) {
        if (!v.init || v.init.kind === "List") fail("a reference (&) needs a variable to refer to", d.tok);
        const a = ex(v.init); if (!a.lv || a.reg) fail("a reference (&) needs a variable to refer to", d.tok);
        const js = `v_${d.name}`; declare(d.name, { type: t, js, ref: true }, d.tok);
        lines.push(`const ${js}=${a.sym && a.sym.ref ? a.sym.js : `{get v(){return ${a.c}},set v(_x){${a.c}=_x}}`};`);
        return;
      }
      const code = initOf(t, v.init, d.tok);
      let cval;
      if (isConst && isNum(t) && v.init && v.init.kind !== "List" && v.init.kind !== "Ctor") { const e = ex(v.init); if (e.cv !== undefined) cval = wrapNum(e.cv, t); }
      const hoist = isGlobal || d.spec.isStatic;
      const js = isGlobal ? `v_${d.name}` : d.spec.isStatic ? `s${++staticN}_${d.name}` : `v_${d.name}`;
      declare(d.name, { type: t, js, isConst: isConst && t.k !== "array" ? true : isConst && t.k === "array" ? false : false, cval, konst: isConst }, d.tok);
      if (hoist) { globals.push(js); if (d.spec.isRtc && isGlobal) { rtcVars.push(js); initBody.push(`$.l=${d.tok.line};${js}=$.rtcGet("${js}",()=>(${code}));`); } else initBody.push(`$.l=${d.tok.line};${js}=${code};`); }
      else lines.push(`let ${js}=${code};`);
    }

    // ---- the debugger's stops (a debug build only): before a statement, a test that costs one look-up while nothing
    // is asked, and where the run halts, the names in reach with their values (read only then) ----
    const dbgTypes = [], dbgTypeIx = new Map();
    // a type as a sketch writes it (the board's own int: 16 bits on an AVR, 32 on an ESP)
    const cname = t => (t.k === "int" ? (t.bits === 8 ? (t.sgn ? "char" : "byte") : (t.sgn ? "" : "unsigned ") + (t.bits === INT.bits ? "int" : t.bits === 16 ? "short" : t.bits === 32 ? "long" : "long long")) : t.k === "array" ? `${cname(t.of)}[${t.n === undefined ? "" : t.n}]` : tname(t));
    const dbgType = t => {
      const d = t.k === "int" ? { k: "i", n: cname(t), b: t.bits } : t.k === "float" ? { k: "f", n: cname(t) } : t.k === "bool" ? { k: "b", n: "bool" } : t.k === "string" ? { k: "s", n: "String" } : t.k === "cstr" ? { k: "s", n: "char*" }
        : t.k === "array" ? { k: "a", n: cname(t), of: dbgType(t.of) } : t.k === "struct" ? { k: "o", n: t.name, f: t.fields.map(f => [f.name, dbgType(f.type)]) } : { k: "x", n: cname(t) };
      const key = JSON.stringify(d); let ix = dbgTypeIx.get(key); if (ix === undefined) { ix = dbgTypes.length; dbgTypes.push(d); dbgTypeIx.set(key, ix); }
      return ix;
    };
    const dbgVars = from => {
      const seen = new Set(), out = [];
      for (let i = scopes.length - 1; i >= from; i--) scopes[i].forEach((sym, name) => {
        if (seen.has(name) || !sym.type || !sym.js || sym.type.k === "void" || (i === 0 && sym.cval !== undefined)) return;
        seen.add(name); out.push(`[${JSON.stringify(name)},${dbgType(sym.type)},${sym.ref ? `${sym.js}.v` : sym.js}]`);
      });
      return out.join(",");
    };
    const stopLines = new Set();
    let stopN = 0;
    const stop = n => (debug && fn ? (stopLines.add(n.tok.line), `if($.dbg){$.v=()=>[${dbgVars(1)}];if($.chk(${n.tok.line},${stopN}))yield*$.halt(${n.tok.line},$.v,${stopN++});}`) : "");
    // the end of a loop's pass, on the loop's own line: a step from the body's last line goes there, as the loop's
    // condition is next (a breakpoint on the loop's line does not hold here: it holds where the loop starts)
    const stopPass = n => (debug && fn ? `if($.dbg){$.v=()=>[${dbgVars(1)}];if($.chk(${n.tok.line},-1))yield*$.halt(${n.tok.line},$.v,-1);}` : "");
    // ---- statements ----
    const tick = n => `${stop(n)}$.l=${n.tok.line};$.t+=${C};`;
    const CHECK = "if($.t>$.lim)yield;";
    function st(n, L) {
      switch (n.kind) {
        case "Empty": return;
        case "Block": scopes.push(new Map()); L.push("{"); n.body.forEach(q => st(q, L)); L.push("}"); scopes.pop(); return;
        case "Vars": L.push(`${stop(n)}$.l=${n.tok.line};`); n.decls.forEach(v => declVar(v, false, L)); return;
        case "Expr": L.push(`${tick(n)}${ex(n.e).c};`); return;
        case "If": {
          L.push(dry ? `${tick(n)}if($.br(${brN++},${cond(ex(n.c), n.tok)})){` : `${tick(n)}if(${cond(ex(n.c), n.tok)}){`); scopes.push(new Map()); st(n.a, L); scopes.pop(); L.push("}");
          if (n.b) { L.push("else{"); scopes.push(new Map()); st(n.b, L); scopes.pop(); L.push("}"); }
          return;
        }
        case "While": L.push(`${stop(n)}$.l=${n.tok.line};while(${cond(ex(n.c), n.tok)}){${CHECK}$.t+=${C};`); scopes.push(new Map()); st(n.body, L); scopes.pop(); L.push(`${stopPass(n)}}`); return;
        case "Do": { L.push(`${stop(n)}do{${CHECK}$.t+=${C};`); scopes.push(new Map()); st(n.body, L); scopes.pop(); L.push(`${stopPass(n)}}while(${cond(ex(n.c), n.tok)});`); return; }
        case "For": {
          scopes.push(new Map()); L.push("{");
          if (n.init) st(n.init, L);
          if (!n.init) L.push(stop(n));
          L.push(`for(;${n.c ? cond(ex(n.c), n.tok) : "1"};${n.step ? ex(n.step).c : ""}){${CHECK}$.t+=${C};`);
          scopes.push(new Map()); st(n.body, L); scopes.pop();
          L.push(`${stopPass(n)}}}`); scopes.pop(); return;
        }
        case "Switch": {
          const d = ex(n.d); if (!isInt(d.t)) fail("switch needs an integer", n.tok);
          const at = L.length, id = brN++;
          L.push(`${tick(n)}switch(${d.c}){`);
          const seen = new Set();
          n.cases.forEach(cs => {
            if (cs.test) { const v = constInt(cs.test, "a case"); if (seen.has(v)) fail(`case ${v} appears twice`, cs.test.tok); seen.add(v); L.push(`case ${v}:`); }
            else L.push("default:");
            if (cs.body.length) { scopes.push(new Map()); L.push("{"); cs.body.forEach(q => st(q, L)); L.push("}"); scopes.pop(); }
          });
          if (dry) L[at] = `${tick(n)}switch($.sw(${id},${d.c},[${[...seen].join(",")}])){`;
          L.push("}"); return;
        }
        case "Break": L.push("break;"); return;
        case "Continue": L.push("continue;"); return;
        case "Return": {
          if (n.e) { if (fn.ret.k === "void") fail(`${fn.name}() is void: it cannot return a value`, n.tok); L.push(`${tick(n)}return ${conv(ex(n.e), fn.ret, n.tok)};`); }
          else L.push(`${stop(n)}return;`);
          return;
        }
      }
      fail(`this statement (${n.kind}) is not supported`, n.tok);
    }

    // ---- the top level: enums, function signatures, then the globals and bodies in order ----
    ast.decls.forEach(d => {
      if (d.kind !== "Func" && d.kind !== "Proto") return;
      const name = d.decl.name, list = funcs.get(name) || [];
      if (BUILTIN[name] || SPECIAL[name] || board.consts[name] !== undefined || REGS[name]) fail(`${name} is one of Arduino's own names`, d.tok);
      if (d.vect) {
        if (board.tiny) d.vect = d.vect.replace(/^TIM([01])_/, "TIMER$1_");    // the ATtiny's headers have both spellings
        if (!avr) fail(`ISR() belongs to the AVR boards: on the ${board.name} use attachInterrupt()${esp ? " or a timer (timerBegin, timerAttachInterrupt)" : ""}`, d.tok);
        if (!board.ports) fail(`ISR(): the simulation runs the interrupt vectors of the ATmega328P and the ATtiny85 only; on the ${board.name} use attachInterrupt()`, d.tok);
        if (d.vect === "TIMER0_OVF_vect") fail(board.tiny ? "TIMER0_OVF_vect belongs to Arduino's own millis(): the real sketch would not build (use TIMER0_COMPA_vect, or timer 1)" : "TIMER0_OVF_vect belongs to Arduino's own millis(): the real sketch would not build (use TIMER0_COMPA_vect, or timer 1 or 2)", d.tok);
        if (!VECTS.test(d.vect)) fail(board.tiny ? `ISR(${d.vect}): the simulation runs the ATtiny85's timer vectors (TIMER0_COMPA_vect, TIMER1_COMPA_vect, TIMER1_OVF_vect, …), INT0_vect and PCINT0_vect` : `ISR(${d.vect}): the simulation runs the timer vectors (TIMER1_COMPA_vect, TIMER2_OVF_vect, …), INT0_vect, INT1_vect and PCINT0_vect to PCINT2_vect`, d.tok);
        if (list.length) fail(`ISR(${d.vect}) is defined twice`, d.tok);
      }
      let fd = list.find(q => q.params.length === d.params.length);
      if (fd && d.kind === "Func" && fd.defined) fail(`${name}() is defined twice`, d.tok);
      if (!fd) { fd = { name, js: `f_${name}${list.length ? "_" + list.length : ""}`, node: null, params: d.params }; list.push(fd); funcs.set(name, list); }
      if (d.kind === "Func") { fd.defined = true; fd.node = d; if (d.vect) vects.push([d.vect, fd.js]); }
      fd.astParams = d.params; fd.declNode = d;
    });
    // their types (after the structs and typedefs are known: all are, the parser collected them)
    funcs.forEach(list => list.forEach(fd => {
      const d = fd.declNode;
      fd.ret = d.decl.ptr && !(specType(d.decl.spec).k === "int" && specType(d.decl.spec).bits === 8) ? fail("a function returning a pointer is not supported", d.tok) : declType(d.decl);
      fd.params = fd.astParams.map(p => ({ name: p.decl.name, type: declType(p.decl, { param: true }), ref: p.decl.ref, def: p.def, tok: p.decl.tok }));
      fd.params.forEach(p => { if (p.type.k === "array" || p.type.k === "stub" || p.type.k === "lib") p.ref = false; });
    }));
    ast.decls.forEach(d => {
      if (d.kind === "Enum") {
        let v = -1;
        d.items.forEach(it => { v = it.value ? constInt(it.value, "an enum value") : v + 1; declare(it.name, { type: INT, js: num(v), isConst: true, cval: v }, it.tok); });
      } else if (d.kind === "Vars") {
        d.decls.forEach(v => declVar(v, true, null));
      } else if (d.kind === "Func") {
        const fd = funcs.get(d.decl.name).find(q => q.node === d);
        fn = { name: fd.name, ret: fd.ret, temps: [] };
        scopes.push(new Map());
        fd.params.forEach((p, i) => { if (!p.name) fail(`${fd.name}(): parameter ${i + 1} needs a name`, p.tok); declare(p.name, { type: p.type, js: `v_${p.name}`, ref: p.ref }, p.tok); });
        const L = [];
        d.body.body.forEach(q => st(q, L));
        scopes.pop();
        const body = `${fn.temps.length ? `let ${fn.temps.join(",")};` : ""}\n${L.join("\n")}\n${fd.ret.k === "void" ? "" : "return 0;"}`;
        // (a debug build keeps the calls' chain: the function's name and the line it was called from)
        fnSrc.push(`function* ${fd.js}(${fd.params.map(p => `v_${p.name}`).join(",")}){${debug ? `$.fr.push([${JSON.stringify(fd.name)},$.l,++$.fc]);try{${body}}finally{$.fr.pop();$.v=null;}` : body}}`);
        fn = null;
      }
    });
    funcs.forEach((list, name) => list.forEach(fd => { if (!fd.defined) fd.undefinedProto = name; }));
    const need = name => { const l = funcs.get(name), fd = l && l.find(q => q.defined && q.params.length === 0); if (!fd) fail(`the sketch needs a ${name}() function: void ${name}() { … }`, { line: 1, col: 1 }); return fd.js; };
    const setup = need("setup"), loop = need("loop");
    const dbgVars0 = () => { const out = []; scopes[0].forEach((sym, name) => { if (sym.type && sym.js && sym.type.k !== "void" && sym.cval === undefined && !sym.isConst) out.push(`[${JSON.stringify(name)},${dbgType(sym.type)},${sym.js}]`); }); return out.join(","); };
    // a prototype without a body, called: found when run; say so now
    funcs.forEach((list, name) => list.forEach(fd => { if (!fd.defined) fnSrc.push(`function* ${fd.js}(){throw $.err(${JSON.stringify(`${name}() is declared but has no body`)});}`); }));
    lastNames = { fns: Object.keys(BUILTIN).concat(Object.keys(SPECIAL)), later: Object.keys(LATER_FN), regs: Object.keys(REGS), classes: Object.fromEntries(Object.entries(LIBC).map(([k, v]) => [k, Object.keys(v.m).filter(m => !v.m[m].esp || esp || board.arch === "esp8266")])) };
    lastStops = [...stopLines].sort((x, y) => x - y);
    const dbgG = debug ? dbgVars0() : "", dbgSrc = debug ? `dbg:{types:${JSON.stringify(dbgTypes)},globals:()=>[${dbgG}]},` : "";
    return `"use strict";\n${globals.length ? `let ${globals.join(",")};\n` : ""}function* __init(){\n${initBody.join("\n")}\n}\n${fnSrc.join("\n")}\nreturn{init:__init,setup:${setup},loop:${loop},${dbgSrc}rtc:()=>({${rtcVars.map(v => `${v}:${v}`).join(",")}}),vect:{${vects.map(v => `${v[0]}:${v[1]}`).join(",")}}};`;
  }

  // ---------------------------------------------------------------------------
  // The run: the compiled sketch on its own clock, against the host's pins
  // ---------------------------------------------------------------------------
  const MODE = { INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 3 };
  function fmt(f, args) {
    let k = 0;
    return String(f).replace(/%([-+ 0#]*)(\d+|\*)?(?:\.(\d+|\*))?(hh|h|ll|l|z)?([diuxXocsfFeEgG%])/g, (m, flags, width, prec, len, cv) => {
      if (cv === "%") return "%";
      if (width === "*") width = args[k++]; if (prec === "*") prec = args[k++];
      let v = args[k++], s;
      const p = prec === undefined ? undefined : +prec;
      switch (cv) {
        case "d": case "i": s = String(Math.trunc(+v || 0)); break;
        case "u": { const n = Math.trunc(+v || 0); s = String(n < 0 ? n + (len === "ll" ? 18446744073709551616 : 4294967296) : n); break; }
        case "x": case "X": { let n = Math.trunc(+v || 0); if (n < 0) n += 4294967296; s = n.toString(16); if (cv === "X") s = s.toUpperCase(); if (flags.includes("#")) s = "0x" + s; break; }
        case "o": { let n = Math.trunc(+v || 0); if (n < 0) n += 4294967296; s = n.toString(8); break; }
        case "c": s = typeof v === "string" ? v[0] || "" : String.fromCharCode((+v || 0) & 255); break;
        case "s": s = String(v === undefined ? "" : v); if (p !== undefined) s = s.slice(0, p); break;
        case "e": case "E": s = (+v || 0).toExponential(p === undefined ? 6 : p).replace(/e([-+])(\d)$/, "e$10$2"); if (cv === "E") s = s.toUpperCase(); break;
        case "g": case "G": s = String(+(+v || 0).toPrecision(p === undefined ? 6 : Math.max(1, p))); break;
        default: s = !isFinite(+v) ? (Number.isNaN(+v) ? "nan" : +v < 0 ? "-inf" : "inf") : (+v || 0).toFixed(p === undefined ? 6 : p);
      }
      if ("dieEfFgG".includes(cv) && +v >= 0) { if (flags.includes("+")) s = "+" + s; else if (flags.includes(" ")) s = " " + s; }
      const w = +width || 0;
      if (s.length < w) s = flags.includes("-") ? s.padEnd(w) : flags.includes("0") && cv !== "s" && cv !== "c" ? (/^[-+ ]/.test(s) ? s[0] + s.slice(1).padStart(w - 1, "0") : s.padStart(w, "0")) : s.padStart(w);
      return s;
    });
  }

  function makeRun(factory, board, host, opts) {
    opts = opts || {};
    // the pin planner's dry run goes on past a pin that cannot do what is asked of it: the planner says so itself
    if (opts.dry) { const real = board; board = Object.assign(Object.create(real), { canOutput: () => true, canPull: () => true, pinOf: n => real.pinOf(n) || (real.pins.find(q => q.n === n) || { key: null }).key }); }
    const K = board.cost, avr = board.arch === "avr", esp = board.arch === "esp32", regs = !!board.ports;
    const $ = { t: 0, simT: 0, lim: 0, l: 0, act: false, loops: 0, host };
    // a dry run's branches: once $.force is set, an if that went the same way three times and never the other is sent
    // the other way (twice at most), and a switch is sent to each case it never reached, so the pins used only after
    // an event the dry run cannot make (a remote's key, a byte received) are found too
    const brs = new Map();
    $.br = (i, c) => {
      c = !!c; let b = brs.get(i); if (!b) brs.set(i, b = [0, 0, 0]);
      if ($.force && b[c ? 1 : 0] >= 3 && b[c ? 0 : 1] === 0 && b[2] < 2) { b[2]++; return !c; }
      b[c ? 1 : 0]++; return c;
    };
    $.sw = (i, v, cases) => {
      let b = brs.get(i); if (!b) brs.set(i, b = { seen: new Set(), n: 0 });
      b.n++;
      if ($.force && b.n > 3) { const to = cases.find(q => !b.seen.has(q)); if (to !== undefined) { b.seen.add(to); return to; } }
      b.seen.add(v); return v;
    };
    const err = msg => new SketchError(msg, $.l);
    $.err = err;
    $.idiv = (a, b) => { if (b === 0) throw err("division by zero"); return Math.trunc(a / b); };
    $.imod = (a, b) => { if (b === 0) throw err("division by zero (%)"); return a % b; };
    $.b64 = CONST$.b64; $.f2i = CONST$.f2i; $.round = CONST$.round; $.fmod = CONST$.fmod; $.rad = CONST$.rad; $.deg = CONST$.deg;
    $.ix = (a, i) => { if (!(i >= 0 && i < a.length)) throw err(`index ${i} is outside the array (0 to ${a.length - 1})`); return i; };
    $.cs = x => { if (typeof x === "string") return x; let s = ""; for (let i = 0; i < x.length && x[i] !== 0; i++) s += String.fromCharCode(x[i] & 255); return s; };
    $.chAt = (s, i) => { if (typeof s !== "string") s = $.cs(s); const c = i >= 0 && i < s.length ? s.charCodeAt(i) & 255 : 0; return c > 127 ? c - 256 : c; };
    $.chars = (n, s) => { s = String(s); const a = new Int8Array(n === undefined ? s.length + 1 : n); for (let i = 0; i < s.length && i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
    $.strcpy = (a, s) => { if (s.length + 1 > a.length) throw err(`the text (${s.length} characters and its end mark) does not fit the char array of ${a.length}`); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); a[s.length] = 0; return s.length; };
    $.strcmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    $.atoi = s => { const m = /^\s*[-+]?\d+/.exec(String(s)); return m ? parseInt(m[0], 10) : 0; };
    $.atof = s => { const m = /^\s*[-+]?(\d+\.?\d*([eE][-+]?\d+)?|\.\d+([eE][-+]?\d+)?)/.exec(String(s)); return m ? parseFloat(m[0]) : 0; };
    $.dtostrf = (v, w, p) => { const s = (+v).toFixed(Math.max(0, p)); return w < 0 ? s.padEnd(-w) : s.padStart(w); };
    $.fmt = fmt;
    const TA = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array, f64: Float64Array };
    $.A = (code, dims, init) => {
      if (dims.length === 1) { const a = new TA[code](dims[0]); if (init) a.set(init); return a; }
      return Array.from({ length: dims[0] }, (_, i) => $.A(code, dims.slice(1), init && init[i] ? init[i] : null));
    };
    $.O = (n, make, init) => Array.from({ length: n }, (_, i) => (i < init.length ? init[i] : make()));
    $.clone = o => { if (o === null || typeof o !== "object") return o; if (ArrayBuffer.isView(o)) return o.slice(); if (Array.isArray(o)) return o.map($.clone); const r = {}; for (const k in o) r[k] = $.clone(o[k]); return r; };
    $.S = {
      flt: (x, d) => (x !== x ? "nan" : !isFinite(x) ? (x < 0 ? "-inf" : "inf") : Math.abs(x) > 4294967040 ? "ovf" : (+x).toFixed(Math.max(0, Math.min(20, d | 0)))),
      radix: (x, base, bits) => { base |= 0; if (base === 10 || base < 2 || base > 36) return String(x); let n = Math.trunc(x); if (n < 0) n += bits === 64 ? 18446744073709551616 : 4294967296; return n.toString(base).toUpperCase(); }
    };
    const warned = new Set();
    const warn = m => { if (!warned.has(m)) { warned.add(m); run.warnings.push(m); } };
    $.stub = name => { if (!(opts.quiet && opts.quiet.has(name.split(".")[0]))) warn(`${name.split(".")[0]} does nothing in the simulation (it still works on the real board)`); $.t += K.call; return 0; };

    // serial
    const ports = [];
    const makeSer = port => {
      const ser = { port, name: "Serial" + (port || ""), baud: 0, out: [], size: 0, inbuf: "", timeout: 1 };
      ser.begin = (baud, rx, tx) => {
        ser.baud = baud; if (rx !== undefined && rx >= 0) ser.rxPin = rx; if (tx !== undefined && tx >= 0) ser.txPin = tx; $.t += K.call;
        if (host.use) { const u = (board.uarts || {})[port] || [], key = (n, d) => (n !== undefined ? board.pinOf(n) : d); [key(ser.rxPin, u[0]), key(ser.txPin, u[1])].forEach((k, i) => { if (k) host.use(k, i ? "tx" : "rx", $.l); }); }
      };
      ser.setTimeout = ms => { ser.timeout = ms / 1000; };
      ser.p = s => {
        if (!ser.baud) { warn(`${ser.name}.print before ${ser.name}.begin(): nothing is sent`); return 0; }
        $.t += K.serChar * s.length;
        if (ser.size > 400000) { if (!ser.cut) { ser.cut = true; warn(port ? `${ser.name} has sent more than the run keeps: later output is left out` : "the serial log is full: later output is left out"); } return s.length; }
        ser.size += s.length;
        const last = ser.out[ser.out.length - 1];
        if (last && !last.s.endsWith("\n") && last.s.length < 2000) last.s += s; else ser.out.push({ t: $.t, s });
        return s.length;
      };
      ser.available = () => { $.t += K.call; return ser.inbuf.length; };
      ser.read = () => { $.t += K.call; if (!ser.inbuf.length) return -1; const c = ser.inbuf.charCodeAt(0); ser.inbuf = ser.inbuf.slice(1); return c; };
      ser.peek = () => (ser.inbuf.length ? ser.inbuf.charCodeAt(0) : -1);
      ser.readString = function* (until) {
        if (!ser.inbuf.length) { $.t += ser.timeout; $.rxWait = ser; yield; $.rxWait = null; }
        let s = ser.inbuf; if (until !== undefined) { const i = s.indexOf(String.fromCharCode(until)); if (i >= 0) { ser.inbuf = s.slice(i + 1); return s.slice(0, i); } }
        ser.inbuf = ""; return s;
      };
      ser.parseInt = function* () { if (!/\d/.test(ser.inbuf)) { $.t += ser.timeout; $.rxWait = ser; yield; $.rxWait = null; } const m = /[-+]?\d+/.exec(ser.inbuf); if (!m) { ser.inbuf = ""; return 0; } ser.inbuf = ser.inbuf.slice(m.index + m[0].length); return parseInt(m[0], 10) | 0; };
      ser.parseFloat = function* () { if (!/\d/.test(ser.inbuf)) { $.t += ser.timeout; $.rxWait = ser; yield; $.rxWait = null; } const m = /[-+]?\d*\.?\d+/.exec(ser.inbuf); if (!m) { ser.inbuf = ""; return 0; } ser.inbuf = ser.inbuf.slice(m.index + m[0].length); return parseFloat(m[0]); };
      return ser;
    };
    const ser = $.ser = ports[0] = makeSer(0);
    $.port = n => ports[n] || (ports[n] = makeSer(n));

    // pins
    // what a pin is used for, told to a host that asks (the pin planner's dry run, mcu-pins.js)
    const use = (k, what) => { if (host.use) host.use(k, what, $.l); };
    const pin = p => { const k = board.pinOf(p); if (k === null) throw err((board.why && board.why(p)) || `pin ${p} does not exist on the ${board.name}`); return k; };
    const lastRead = new Map();
    const seen = (k, v) => { if (lastRead.get(k) !== v) { lastRead.set(k, v); $.act = true; } };
    const modes = new Map(), lvl = new Map();   // each pin's mode, and its output latch (an AVR's PORT bit)
    // a pin read straight after it was written (digitalWrite(p, !digitalRead(q)) chains) answers with what was written:
    // the circuit has not been solved since, and a real pin has followed its latch within nanoseconds
    const drove = new Map(), lset = lvl.set.bind(lvl);
    lvl.set = (k, v) => { drove.set(k, $.simT); return lset(k, v); };
    const readPin = k => (modes.get(k) === MODE.OUTPUT && drove.get(k) === $.simT ? lvl.get(k) : host.read(k));
    $.pinMode = function* (p, m) {
      const k = pin(p); $.t += K.pinMode; if ($.t > $.simT) yield;
      use(k, m === MODE.OUTPUT ? "out" : m === MODE.INPUT_PULLUP ? "pullup" : m === MODE.INPUT ? "in" : "pulldown");
      if (board.arch === "esp8266" && m >= 3) { if (m === 3) throw err("OUTPUT_OPEN_DRAIN is not in the simulation: use OUTPUT, or INPUT to let the pin go"); m = MODE.INPUT_PULLDOWN; }
      if (!board.canOutput(k) && m === MODE.OUTPUT) throw err(`${board.pinName(k)} is an input-only pin: it cannot be an OUTPUT`);
      if (!board.canPull(k, m)) warn(`${board.pinName(k)} has no internal ${m === MODE.INPUT_PULLDOWN ? "pull-down" : "pull-up"}: the pin floats unless the circuit pulls it`);
      // an AVR's pull-up is its PORT bit: INPUT clears it, INPUT_PULLUP sets it, OUTPUT then drives what it holds
      if (avr && m !== MODE.OUTPUT) { lvl.set(k, m === MODE.INPUT_PULLUP ? 1 : 0); host.latch(k, lvl.get(k)); }
      modes.set(k, m); host.mode(k, m); $.act = true;
      if (avr && m === MODE.OUTPUT && ocOf.has(k)) tmApply(ocOf.get(k).n);
      // a pin made an input (its pull-up switched on or off) settles before the next line reads it: the circuit is
      // solved again a microsecond on, as a real pin's few picofarads charge through the pull-up
      if (m !== MODE.OUTPUT) { $.t += 1e-6; yield; }
    };
    $.digitalWrite = function* (p, v) {
      const k = pin(p); $.t += K.digitalWrite; if ($.t > $.simT) yield;
      const m = modes.get(k);
      use(k, m === MODE.OUTPUT ? "out" : "dw");
      lvl.set(k, v ? 1 : 0);
      if (avr && ocOf.has(k)) ocDrop(k);    // digitalWrite takes the pin back from its timer
      // on an AVR, writing an input pin switches its pull-up; elsewhere it is remembered for when the pin becomes an output
      if (m === undefined || m === MODE.INPUT || m === MODE.INPUT_PULLUP) { if (m === undefined) warn(`digitalWrite(${board.pinName(k)}) without pinMode(${board.pinName(k)}, OUTPUT): the pin stays an input${avr ? ", only its pull-up switches" : ""}`); if (avr) { modes.set(k, v ? MODE.INPUT_PULLUP : MODE.INPUT); host.mode(k, v ? MODE.INPUT_PULLUP : MODE.INPUT); } host.latch(k, v ? 1 : 0); }
      else host.write(k, v ? 1 : 0);
      $.act = true;
    };
    $.digitalRead = p => { const k = pin(p); use(k, "din"); $.t += K.digitalRead; const v = readPin(k); seen(k, v); return v; };
    // the analogue inputs
    const ADC = board.adc || {}, ATT = ADC.att || null;   // ESP32: zero and full scale by attenuation (0, 2.5, 6, 11 dB), typical
    let aref = ADC.ref || 0, adcBits = board.adcBits, atten = 3;
    const pinAtten = new Map();
    const notEsp = (name, instead) => { if (!esp) throw err(`${name}() is an ESP32 function${instead ? `: ${instead}` : ""}`); };
    $.analogReference = m => { if (esp) return; if (!ADC.refs || ADC.refs[m] === undefined) throw err("analogReference(): this board has no such reference"); aref = m; };
    $.analogReadResolution = b => {
      if (!esp && !ADC.res) throw err(`analogReadResolution() is not on this board (its ADC is ${ADC.native || 10} bit)`);
      adcBits = esp ? Math.max(1, Math.min(16, b | 0)) : Math.max(ADC.res[0], Math.min(ADC.res[1], b | 0));
    };
    $.analogSetAttenuation = a => { notEsp("analogSetAttenuation"); atten = Math.max(0, Math.min(3, a | 0)); };
    $.analogSetPinAttenuation = (p, a) => { notEsp("analogSetPinAttenuation"); pinAtten.set(pin(p), Math.max(0, Math.min(3, a | 0))); };
    const adcPin = p => { const k = board.adcPin(p); if (k === null) throw err(`pin ${p} is not an analogue input on the ${board.name}`); use(k, "ain"); return k; };
    const scaleAdc = (raw, native) => (adcBits >= native ? raw * Math.pow(2, adcBits - native) : raw >> (native - adcBits));
    $.analogRead = function* (p) {
      const k = adcPin(p); if ($.t > $.simT) yield;
      const v = host.volts(k); $.t += K.analogRead;
      let n;
      if (esp) { const [z, fs] = ATT[pinAtten.has(k) ? pinAtten.get(k) : atten]; n = scaleAdc(Math.max(0, Math.min(4095, Math.round((v - z) / (fs - z) * 4095))), 12); }
      else {
        // against the reference: the supply, the AREF pin or a fixed voltage
        const R = ADC.refs[aref], ref = R === "aref" ? host.aref() : R === "vcc" ? host.vcc() : R, full = Math.pow(2, ADC.native);
        n = scaleAdc(ref > 0.05 ? Math.max(0, Math.min(full - 1, Math.floor(v / ref * full))) : 0, ADC.native);
      }
      seen("a" + k, n); return n;
    };
    $.analogReadMilliVolts = function* (p) {
      notEsp("analogReadMilliVolts", "here analogRead(pin) * (supply in mV) / 1024");
      const k = adcPin(p); if ($.t > $.simT) yield;
      const v = host.volts(k); $.t += K.analogRead;
      const [z, fs] = ATT[pinAtten.has(k) ? pinAtten.get(k) : atten], mv = Math.round(Math.max(z, Math.min(fs, v)) * 1000);
      seen("a" + k, mv); return mv;
    };
    // PWM
    const AW = board.aw || {}, awOn = new Map();
    let awBits = 8, awFreq = board.pwmFreq || 1000, awRange = AW.range || 255;
    const awSet = (k, v) => { awOn.set(k, v); host.pwm(k, awFreq, v <= 0 ? 0 : v >= awRange ? 1 : v / awRange); };
    $.analogWriteResolution = (a, b) => {
      if (esp) { awBits = Math.max(1, Math.min(16, (b === undefined ? a : b) | 0)); return; }
      if (!AW.res) throw err("analogWriteResolution() is not on this board (its PWM is 8 bit)");
      awBits = Math.max(AW.res[0], Math.min(AW.res[1], a | 0)); awRange = Math.pow(2, awBits) - 1;
    };
    $.analogWriteFrequency = (a, b) => { notEsp("analogWriteFrequency", AW.freq ? "this board has analogWriteFreq(Hz)" : ""); awFreq = Math.max(1, b === undefined ? a : b); };
    $.analogWriteFreq = function* (f) {
      if (!AW.freq) throw err(`analogWriteFreq() is not on this board${esp ? ": the ESP32 has analogWriteFrequency(pin, Hz) and ledcAttach()" : ""}`);
      $.t += K.call; if ($.t > $.simT) yield;
      awFreq = Math.max(AW.freq[0], Math.min(AW.freq[1], f)); awOn.forEach((v, k) => awSet(k, v));
    };
    $.analogWriteRange = function* (r) {
      if (!AW.rangeLim) throw err("analogWriteRange() is not on this board");
      $.t += K.call; if ($.t > $.simT) yield;
      awRange = Math.max(AW.rangeLim[0], Math.min(AW.rangeLim[1], r | 0)); awOn.forEach((v, k) => awSet(k, v));
    };
    $.analogWrite = function* (p, v) {
      const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      use(k, board.dacBy === "analogWrite" && board.dac.includes(k) ? "dac" : "pwm");
      if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it has no PWM`);
      modes.set(k, MODE.OUTPUT); $.act = true;
      if (avr) {
        const w = board.pwm[k], oc = ocOf.get(k);
        if (!w) { host.mode(k, MODE.OUTPUT); host.write(k, v >= 128 ? 1 : 0); lvl.set(k, v >= 128 ? 1 : 0); warn(`${board.pinName(k)} has no PWM: analogWrite() switches it fully on (128 and up) or off`); return; }
        if (oc && oc.n === 1 && servos.size) warn(tiny ? "the Servo library takes timer 1: analogWrite() on PB4 does not work on the real chip while a servo is attached" : "the Servo library takes timer 1: analogWrite() on pins 9 and 10 does not work on the real board while a servo is attached");
        if (v <= 0 || v >= 255) { if (oc) ocDrop(k); lvl.set(k, v > 0 ? 1 : 0); host.mode(k, MODE.OUTPUT); host.write(k, v > 0 ? 1 : 0); return; }
        // as the Arduino core does it: the timer's output is connected (COM bits) and its compare register takes the value
        if (oc) { reg[`OCR${oc.n}${oc.ch}`] = v; comSet(oc.n, oc.ch, true); tmApply(oc.n); }
        else host.pwm(k, w.f, w.fast ? (v + 1) / 256 : v / 255);
        return;
      }
      if (!esp) {
        // a pin with a DAC gives a true voltage (the UNO R4's A0), a pin without PWM switches on or off
        if (board.dacBy === "analogWrite" && board.dac.includes(k)) { awOn.delete(k); host.dac(k, Math.max(0, Math.min(1, v / awRange))); return; }
        if (AW.pins && !AW.pins.includes(k)) { host.mode(k, MODE.OUTPUT); host.write(k, v > awRange / 2 ? 1 : 0); lvl.set(k, v > awRange / 2 ? 1 : 0); warn(`${board.pinName(k)} has no PWM: analogWrite() switches it fully on or off`); return; }
        awSet(k, v); return;
      }
      const max = Math.pow(2, awBits) - 1;
      host.pwm(k, awFreq, v <= 0 ? 0 : v >= max ? 1 : v / (max + 1));
    };
    $.tone = function* (p, f, dur) {
      const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      modes.set(k, MODE.OUTPUT); $.act = true; use(k, "tone");
      if (!(f > 0)) { host.mode(k, MODE.OUTPUT); host.write(k, 0); return; }
      host.pwm(k, f, 0.5, dur > 0 ? $.simT + dur / 1000 : undefined);
    };
    $.noTone = function* (p) { const k = pin(p); $.t += K.digitalWrite; if ($.t > $.simT) yield; host.mode(k, MODE.OUTPUT); host.write(k, 0); $.act = true; };
    // ESP32 LEDC: by pin (core 3) or by channel (core 2: ledcSetup + ledcAttachPin)
    const ledPin = new Map(), ledCh = new Map();
    const noLedc = "this board has analogWrite()";
    const ledSet = (k, c) => { const max = Math.pow(2, c.res); host.pwm(k, c.f, c.duty <= 0 ? 0 : c.duty >= max - 1 && max > 2 ? 1 : c.duty / max); };
    $.ledcAttach = function* (p, f, res, ch) {
      notEsp("ledcAttach", noLedc); const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it has no PWM`);
      if (!(f > 0) || !(res >= 1 && res <= 20)) throw err(`ledcAttach(${p}, ${f}, ${res}): the frequency or the resolution is out of range`);
      void ch; const c = { f, res: res | 0, duty: 0 }; use(k, "pwm"); ledPin.set(k, c); modes.set(k, MODE.OUTPUT); ledSet(k, c); $.act = true; return 1;
    };
    $.ledcSetup = (ch, f, res) => { notEsp("ledcSetup", noLedc); ledCh.set(ch, { f, res: res | 0, duty: 0, pins: [] }); return f; };
    $.ledcAttachPin = function* (p, ch) {
      notEsp("ledcAttachPin", noLedc); const k = pin(p), c = ledCh.get(ch); $.t += K.analogWrite; if ($.t > $.simT) yield;
      if (!c) throw err(`ledcAttachPin(${p}, ${ch}): channel ${ch} has no ledcSetup()`);
      if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it has no PWM`);
      c.pins.push(k); modes.set(k, MODE.OUTPUT); ledSet(k, c); $.act = true;
    };
    $.ledcWrite = function* (x, duty) {
      notEsp("ledcWrite", noLedc); $.t += K.analogWrite; if ($.t > $.simT) yield; $.act = true;
      if (ledCh.size && ledCh.has(x)) { const c = ledCh.get(x); c.duty = duty; c.pins.forEach(k => ledSet(k, c)); return 1; }
      const k = pin(x), c = ledPin.get(k); if (!c) throw err(`ledcWrite(${x}, …): pin ${x} has no ledcAttach()`);
      c.duty = duty; ledSet(k, c); return 1;
    };
    $.ledcWriteTone = function* (x, f) {
      notEsp("ledcWriteTone", noLedc); $.t += K.analogWrite; if ($.t > $.simT) yield; $.act = true;
      const viaCh = ledCh.size && ledCh.has(x), c = viaCh ? ledCh.get(x) : ledPin.get(pin(x)); if (!c) throw err(`ledcWriteTone(${x}, …): nothing is attached`);
      c.f = f > 0 ? f : c.f; c.duty = f > 0 ? Math.pow(2, c.res) / 2 : 0; (viaCh ? c.pins : [pin(x)]).forEach(k => ledSet(k, c)); return f;
    };
    $.ledcRead = x => { const c = ledCh.size && ledCh.has(x) ? ledCh.get(x) : ledPin.get(pin(x)); return c ? c.duty : 0; };
    $.ledcDetach = function* (p) { notEsp("ledcDetach", noLedc); const k = pin(p); if ($.t > $.simT) yield; ledPin.delete(k); host.mode(k, MODE.INPUT); modes.set(k, MODE.INPUT); $.act = true; return 1; };
    $.dacWrite = function* (p, v) {
      notEsp("dacWrite", board.dacBy === "analogWrite" ? "on this board analogWrite(DAC, value)" : "this board has no DAC");
      const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      use(k, "dac");
      if (!board.dac || !board.dac.includes(k)) throw err(`${board.pinName(k)} has no DAC${board.dac && board.dac.length ? ` (the DAC pins are ${board.dac.map(q => board.pinName(q)).join(" and ")})` : " (this board has none)"}`);
      modes.set(k, MODE.OUTPUT); host.dac(k, Math.max(0, Math.min(255, v | 0)) / 255); $.act = true;
    };
    // the display libraries' objects (mcu-libs.js)
    $.L = root.McuLibs ? root.McuLibs.runtime({ $, host, board, K, pin: p => { const k = pin(p); use(k, "lib"); return k; }, warn, err, listen: (k, fn) => { if (fn) taps.set(k, fn); else taps.delete(k); rewatch(); if (fn) watch.set(k, host.read(k)); } }) : null;
    $.dacDisable = function* (p) { const k = pin(p); if ($.t > $.simT) yield; host.mode(k, MODE.INPUT); modes.set(k, MODE.INPUT); $.act = true; };
    // time
    $.delay = function* (ms) {
      if (inIsr) throw err("delay() does not work inside an interrupt routine on the real board (its clock stands still there): set a flag and do the waiting in loop()");
      $.t += K.call; if (ms > 0) { $.t += ms / 1000; $.slept = true; yield; }
    };
    $.delayMicroseconds = function* (us) { if (us > 0) $.t += us * 1e-6; if ($.t > $.lim) yield; };
    $.yieldNow = function* () { if ($.t > $.lim) yield; };
    $.millis = () => { $.t += K.call; return Math.floor(($.t - lost) * 1000) >>> 0; };
    $.micros = () => { $.t += K.call; return (board.usTick ? Math.floor(($.t - lost) / board.usTick + 1e-9) * Math.round(board.usTick * 1e6) : Math.floor(($.t - lost) * 1e6)) >>> 0; };
    // numbers
    let seed = 1;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % 2147483648; };
    $.random = (a, b) => { $.t += K.call * 4; if (b === undefined) { b = a; a = 0; } return b <= a ? a : a + rnd() % (b - a); };
    $.randomSeed = s => { seed = (s >>> 0) || 1; };
    $.rand = () => { $.t += K.call * 4; return rnd(); };
    $.espRandom = () => (rnd() * 2 + (rnd() & 1)) >>> 0;
    $.map = (x, a, b, c, d) => { if (b === a) throw err("map(): the input range is zero wide (division by zero)"); return (Math.trunc(Math.imul(x - a, d - c) / (b - a)) + c) | 0; };

    // ---- interrupts ---------------------------------------------------------------------------------
    // A routine runs between the main sketch's steps, at the circuit's time: the host calls poll(t) at every
    // accepted time. Modes: LOW 0, CHANGE 1, FALLING 2, RISING 3, HIGH 4 (McuBoards.IRQ).
    const irq = new Map();        // pin key -> { fn, mode, reg: set by the AVR's registers }
    const watch = new Map();      // the pins looked at for edges: key -> the level last seen
    const pcint = [null, null, null];   // the AVR's pin-change groups: { fn, keys }
    const alarms = new Set();     // timer events: { t: next time, per: period (0: once), fn, hit(a) }
    const pend = [];              // routines waiting to run: { fn, t }
    let ien = true, inIsr = false, crit = 0, wait = null, isrEnd = 0, vect = {};
    const taps = new Map();       // a library listening to a pin's edges (IRremote): key -> fn(level, t)
    function rewatch() {
      const keys = new Set(irq.keys());
      taps.forEach((fn, k) => keys.add(k));
      pcint.forEach(g => { if (g) g.keys.forEach(k => keys.add(k)); });
      if (wait) keys.add(wait.k);
      [...watch.keys()].forEach(k => { if (!keys.has(k)) watch.delete(k); });
      keys.forEach(k => { if (!watch.has(k)) watch.set(k, host.read(k)); });
    }
    // one flag for each source, as on the chip: a second edge before the routine ran is not a second call
    const raise = (fn, t) => { if (fn && !pend.some(q => q.fn === fn)) pend.push({ fn, t }); };
    function runIsr(fn, t) {
      const sv = { t: $.t, lim: $.lim, l: $.l, simT: $.simT, slept: $.slept };
      inIsr = true; $.t = t; $.lim = t + 0.01; $.simT = t;
      try {
        const g = fn();
        for (let k = 0; !g.next().done; k++) {
          if ($.t - t > 0.01 || k > 1e5) throw err("an interrupt routine ran for more than 10 ms: it has to be short (set a flag there and do the work in loop())");
          $.simT = $.t;
        }
      } finally {
        inIsr = false; isrEnd = $.t;
        // the main sketch loses the routine's time, unless it sleeps past it
        $.t = sv.t <= t ? $.t : Math.max(sv.t, $.t); $.lim = sv.lim; $.simT = sv.simT; $.l = sv.l; $.slept = sv.slept;
        // an AVR asleep: any routine that ran woke it
        if (slp && !slp.esp) wakeUp(isrEnd);
      }
    }
    function serve(now) {
      for (let n = 0; pend.length && ien && crit === 0 && !inIsr; n++) {
        if (n > 5000) throw err("interrupts come faster than their routines can serve them");
        const q = pend.shift(); runIsr(q.fn, Math.max(q.t, now, isrEnd));
      }
    }
    $.cli = () => { ien = false; $.t += K.stmt; };
    $.sei = () => { ien = true; $.t += K.stmt; serve($.t); };
    $.crit = d => { crit = Math.max(0, crit + d); if (!crit) serve($.t); };
    const irqNames = l => l.map(q => board.pinName(q).replace(/^D(?=\d)/, "")).join(l.length > 2 ? ", " : " and ");
    const irqKey = n => {
      if (board.irq === "any") {
        const lim = board.irqPins, k = lim && n === -1 ? null : pin(n);
        if (lim && !lim.includes(k)) throw err(lim.length > 4 ? `the ${board.name} has no interrupt on ${board.pins.filter(q => q.out && !q.onboard && !lim.includes(q.key)).map(q => board.pinName(q.key)).join(", ")}` : `the ${board.name} has interrupts on pins ${irqNames(lim)} only`);
        return k;
      }
      const k = (board.irq || [])[n];
      if (!k) { const pins = (board.irq || []).map(q => board.pinName(q).replace(/^D/, "")); throw err(`interrupt ${n} does not exist: the ${board.name} has ${pins.length === 1 ? `one interrupt, on ${/^\d/.test(pins[0]) ? "pin " : ""}${pins[0]}` : `interrupts on pins ${pins.join(" and ")} only`}, written attachInterrupt(digitalPinToInterrupt(${pins[0]}), …)`); }
      return k;
    };
    $.pinToIrq = p => (board.irq === "any" ? (board.irqPins && !board.irqPins.includes(board.pinOf(p)) ? -1 : p) : (board.irq || []).indexOf(board.pinOf(p)));
    $.attachInterrupt = (n, fn, mode) => {
      $.t += K.call;
      const k = irqKey(n), md = (board.irqModes || [])[mode];
      if (md === undefined || md === null) throw err(`attachInterrupt(): the mode is ${board.irqNames || "RISING, FALLING or CHANGE"}`);
      use(k, "irq"); irq.set(k, { fn, mode: md }); rewatch(); watch.set(k, host.read(k));
      if (regs) { reg.EIMSK |= 1 << n; reg.EICRA = (reg.EICRA & ~(3 << (2 * n))) | (md << (2 * n)); }
    };
    $.detachInterrupt = n => { $.t += K.call; irq.delete(irqKey(n)); rewatch(); if (regs) reg.EIMSK &= ~(1 << n); };
    // pulseIn: the main sketch sleeps to its timeout; the edge it waits for wakes it at the edge's time
    function* until(k, want, end) {
      if (host.read(k) === want) return true;
      wait = { k, want, hit: false }; rewatch(); watch.set(k, 1 - want);
      $.t = end; $.slept = true; yield;
      const w = wait; wait = null; rewatch();
      return w.hit;
    }
    $.pulseIn = function* (p, state, timeout) {
      if (inIsr) throw err("pulseIn() waits: it does not work inside an interrupt routine");
      const k = pin(p), st = state ? 1 : 0; use(k, "din"); $.t += K.call; if ($.t > $.simT) yield;
      const end = $.t + (timeout === undefined ? 1 : Math.max(0, timeout) * 1e-6);
      if (!(yield* until(k, 1 - st, end)) || !(yield* until(k, st, end))) return 0;
      const t0 = $.t;
      if (!(yield* until(k, 1 - st, end))) return 0;
      $.act = true;
      return Math.round(($.t - t0) * 1e6);
    };
    $.shiftOut = function* (d, c, order, v) {
      for (let i = 0; i < 8; i++) { yield* $.digitalWrite(d, (v >> (order ? 7 - i : i)) & 1); yield* $.digitalWrite(c, 1); yield* $.digitalWrite(c, 0); }
    };
    $.shiftIn = function* (d, c, order) {
      let v = 0;
      for (let i = 0; i < 8; i++) {
        yield* $.digitalWrite(c, 1);
        const k = pin(d); $.t += K.digitalRead; if ($.t > $.simT) yield;
        v |= host.read(k) << (order ? 7 - i : i);
        yield* $.digitalWrite(c, 0);
      }
      return v;
    };
    const alarmAt = (a, first, now) => { a.t = first; if (a.per > 0) while (a.t <= now + 1e-12) a.t += a.per; };

    // ---- the ESP32's hardware timers ------------------------------------------------------------------
    const tmr = x => { if (!x) throw err("the timer is NULL: timerBegin() has to give it first"); return x; };
    const tmCount = x => (x.run ? ($.t - x.t0) * x.f : x.held);
    function tmSched(x) {
      alarms.delete(x.alarm); x.alarm = null;
      if (!x.on || !x.fn || !x.run || !(x.ticks > 0)) return;
      const left = (x.ticks - tmCount(x)) / x.f;
      if (left <= 0 && !x.reload) return;
      x.alarm = { t: 0, per: x.reload ? x.ticks / x.f : 0, fn: x.fn, hit: a => { if (x.reload) x.t0 = a.t; } };
      alarmAt(x.alarm, $.t + (left > 0 ? left : x.alarm.per), $.t); alarms.add(x.alarm);
    }
    $.timerBegin = (a, b) => {
      // core 3: timerBegin(frequency); core 2: timerBegin(number, divider, countUp) of the 80 MHz clock
      const f = b === undefined ? a : 80e6 / Math.max(2, b);
      if (!(f >= 1 && f <= 80e6)) throw err(`timerBegin(): a frequency of ${f} Hz is out of range (1 Hz to 80 MHz)`);
      $.t += K.call * 10;
      return { f, t0: $.t, run: true, held: 0, fn: null, on: false, ticks: 0, reload: false, alarm: null };
    };
    $.timerAttach = (x, fn) => { tmr(x).fn = fn; tmSched(x); };
    $.timerDetach = x => { tmr(x).fn = null; tmSched(x); };
    $.timerAlarm = (x, ticks, reload) => { tmr(x); x.ticks = ticks; x.reload = !!reload; x.on = true; tmSched(x); };
    $.timerAlarmWrite = (x, ticks, reload) => { tmr(x); x.ticks = ticks; x.reload = !!reload; tmSched(x); };
    $.timerAlarmOn = x => { tmr(x).on = true; tmSched(x); };
    $.timerAlarmOff = x => { tmr(x).on = false; tmSched(x); };
    $.timerStart = x => { if (!tmr(x).run) { x.run = true; x.t0 = $.t - x.held / x.f; } tmSched(x); };
    $.timerStop = x => { if (tmr(x).run) { x.held = tmCount(x); x.run = false; } tmSched(x); };
    $.timerRestart = x => { tmr(x).t0 = $.t; x.held = 0; tmSched(x); };
    $.timerWrite = (x, v) => { tmr(x).t0 = $.t - v / x.f; x.held = v; tmSched(x); };
    $.timerEnd = x => { if (x) { x.on = false; x.fn = null; x.run = false; tmSched(x); } };
    $.timerRead = x => { $.t += K.call; return Math.floor(tmCount(tmr(x)) + 1e-6); };
    $.timerReadMicros = x => Math.floor(tmCount(tmr(x)) / x.f * 1e6 + 1e-6);
    $.timerReadMillis = x => Math.floor(tmCount(tmr(x)) / x.f * 1e3 + 1e-6);

    // ---- the ATmega328P's registers: ports, timers 0 to 2, the pin interrupts ---------------------------
    // The timers are kept as their registers, with the Arduino core's settings at reset (timer 0 fast PWM,
    // timers 1 and 2 phase correct, all at 16 MHz/64): analogWrite() sets the same bits the core sets, so a
    // sketch that then changes a prescaler or a top value gets the frequency the chip would give.
    const tiny = !!board.tiny;
    const reg = { TCCR0A: 3, TCCR0B: 3, TCCR1A: 1, TCCR1B: 3, TCCR1C: 0, TCCR2A: 1, TCCR2B: 4, TIMSK0: 1, TIMSK1: 0, TIMSK2: 0, OCR0A: 0, OCR0B: 0, OCR1A: 0, OCR1B: 0, OCR2A: 0, OCR2B: 0, ICR1: 0,
      EICRA: 0, EIMSK: 0, PCICR: 0, PCMSK0: 0, PCMSK1: 0, PCMSK2: 0, GTCCR: 0 };
    // the ATtiny85 as ATTinyCore sets it: both timers near 490 Hz (a prescaler of 8 at 4 MHz and below); its timer 1
    // is an 8-bit one with its own registers (TCCR1, GTCCR, OCR1C the top)
    if (tiny) Object.assign(reg, { TCCR0B: board.fcpu > 4e6 ? 3 : 2, TCCR1: board.fcpu > 4e6 ? 7 : 4, OCR1C: 255, MCUCR: 0 });
    const ocOf = new Map(), ocOn = new Map();   // a timer output's pin -> { n, ch }; the pins a timer drives now
    if (avr && board.oc) Object.keys(board.oc).forEach(q => ocOf.set(board.oc[q], { n: +q[0], ch: q[1] }));
    const servos = new Set();
    const PRESC = [[0, 1, 8, 64, 256, 1024, 0, 0], [0, 1, 8, 64, 256, 1024, 0, 0], [0, 1, 8, 32, 64, 128, 256, 1024]];
    const tm = [0, 1, 2].map(() => ({ t0: 0, sig: "", alarms: [] }));
    // a timer's shape from its registers: counting kind (n: to its end, ctc, fast, pc: up and down), top, tick, period
    function tmShape(n) {
      if (tiny && n === 1) {
        const c = reg.TCCR1, cs = c & 15, ps = cs ? 1 << (cs - 1) : 0, pwm = (c & 0x40) || (reg.GTCCR & 0x40), ctc = c & 0x80;
        const top = pwm || ctc ? reg.OCR1C : 255, tick = ps / (board.fcpu || 8e6);
        return { ps, kind: pwm ? "fast" : ctc ? "ctc" : "n", top, tick, max: 255, topA: false, per: !ps ? 0 : (top + 1) * tick };
      }
      const a = reg[`TCCR${n}A`], b = reg[`TCCR${n}B`], ps = PRESC[n][b & 7], ocr = reg[`OCR${n}A`], icr = reg.ICR1, max = n === 1 ? 65535 : 255;
      const wgm = n === 1 ? (a & 3) | ((b >> 1) & 12) : (a & 3) | ((b >> 1) & 4);
      const [kind, top] = n === 1
        ? [["n", 65535], ["pc", 255], ["pc", 511], ["pc", 1023], ["ctc", ocr], ["fast", 255], ["fast", 511], ["fast", 1023], ["pc", icr], ["pc", ocr], ["pc", icr], ["pc", ocr], ["ctc", icr], ["n", 65535], ["fast", icr], ["fast", ocr]][wgm]
        : [["n", 255], ["pc", 255], ["ctc", ocr], ["fast", 255], ["n", 255], ["pc", ocr], ["n", 255], ["fast", ocr]][wgm];
      const tick = ps / (board.fcpu || 16e6), topA = n === 1 ? [4, 9, 11, 15].includes(wgm) : [2, 5, 7].includes(wgm);
      return { ps, kind, top, tick, max, topA, per: !ps ? 0 : kind === "pc" ? 2 * Math.max(1, top) * tick : (top + 1) * tick };
    }
    // a timer output's connection to its pin (the COM bits): 0 none, 1 toggling, 2 PWM, 3 PWM inverted
    function comOf(n, ch) {
      if (tiny && n === 1) {
        const r = ch === "A" ? reg.TCCR1 : reg.GTCCR, c = (r >> 4) & 3;
        return r & 0x40 ? (c === 3 ? 3 : c ? 2 : 0) : c === 1 ? 1 : 0;
      }
      return (reg[`TCCR${n}A`] >> (ch === "A" ? 6 : 4)) & 3;
    }
    function comSet(n, ch, on) {
      if (tiny && n === 1) { const r = ch === "A" ? "TCCR1" : "GTCCR"; reg[r] = on ? (reg[r] & ~0x30) | 0x60 : reg[r] & ~0x30; return; }
      reg[`TCCR${n}A`] &= ch === "A" ? ~0xC0 : ~0x30;
      if (on) reg[`TCCR${n}A`] |= ch === "A" ? 0x80 : 0x20;
    }
    function ocDrop(k) {
      const oc = ocOf.get(k);
      comSet(oc.n, oc.ch, false); ocOn.delete(k);
    }
    function tmApply(n, tcnt) {
      const T = tm[n], sh = tmShape(n), now = $.t, sig = `${sh.kind}:${sh.top}:${sh.ps}`;
      if (tcnt !== undefined) T.t0 = now - tcnt * sh.tick;
      else if (sig !== T.sig) T.t0 = now;
      T.sig = sig;
      // the interrupts TIMSKn lets through, each at its place in the period
      T.alarms.forEach(a => alarms.delete(a)); T.alarms = [];
      const add = (name, offs) => {
        const fn = vect[`TIMER${n}_${name}_vect`];
        if (!fn) { if (!(n === 0 && name === "OVF")) warn(`TIMSK${tiny ? "" : n} lets the timer ${n} ${name} interrupt through, but the sketch has no ISR(TIMER${n}_${name}_vect): the real board would restart`); return; }
        offs.forEach(o => { const a = { t: 0, per: sh.per, fn }; alarmAt(a, T.t0 + o, now); alarms.add(a); T.alarms.push(a); });
      };
      const msk = reg[`TIMSK${n}`];
      if (sh.per > 0) {
        if (msk & 1 && (sh.kind !== "ctc" || sh.top === sh.max)) add("OVF", [sh.per]);
        ["A", "B"].forEach((ch, i) => {
          const o = reg[`OCR${n}${ch}`];
          if (!(msk & (2 << i)) || o > sh.top) return;
          add(`COMP${ch}`, sh.kind === "pc" ? (o === 0 || o === sh.top ? [o * sh.tick] : [o * sh.tick, (2 * sh.top - o) * sh.tick]) : [(o + 1) * sh.tick]);
        });
      }
      // the timer's two outputs on their pins (the pin has to be an output)
      ["A", "B"].forEach(ch => {
        const k = board.oc[n + ch], com = comOf(n, ch), o = reg[`OCR${n}${ch}`];
        if (!k) return;
        let f = 0, duty = 0;
        if (com && sh.per > 0 && modes.get(k) === MODE.OUTPUT) {
          if (com === 1) { if (sh.kind === "n" || sh.kind === "ctc" || (ch === "A" && sh.topA)) { f = 1 / (2 * sh.per); duty = 0.5; } }
          else {
            f = 1 / sh.per;
            duty = sh.kind === "fast" ? Math.min(1, (o + 1) / (sh.top + 1)) : sh.kind === "pc" ? Math.min(1, o / Math.max(1, sh.top)) : 0;
            if (com === 3) duty = 1 - duty;
          }
        }
        const s = f ? `${f}:${duty}` : "";
        if (s === (ocOn.get(k) || "")) return;
        if (f) { ocOn.set(k, s); host.pwm(k, f, duty); }
        else { ocOn.delete(k); if (modes.get(k) === MODE.OUTPUT) host.write(k, lvl.get(k) || 0); }
        $.act = true;
      });
    }
    const tcnt = n => { const sh = tmShape(n); if (!sh.per) return 0; let c = Math.floor(((($.t - tm[n].t0) % sh.per) + sh.per) % sh.per / sh.tick + 1e-6); if (sh.kind === "pc" && c > sh.top) c = 2 * sh.top - c; return Math.min(c, sh.max); };
    function extApply() {
      (board.irq || []).forEach((k, i) => {
        const on = (reg.EIMSK >> i) & 1, cur = irq.get(k), fn = vect[`INT${i}_vect`];
        if (on && cur && !cur.reg) return;   // attachInterrupt() holds it
        if (on && !fn) warn(`${tiny ? "GIMSK" : "EIMSK"} lets INT${i} through, but the sketch has no ISR(INT${i}_vect): the real board would restart`);
        if (on && fn) irq.set(k, { fn, mode: (reg.EICRA >> (2 * i)) & 3, reg: true }); else if (cur && cur.reg) irq.delete(k);
      });
      rewatch();
    }
    function pcApply() {
      Object.keys(board.ports).forEach((q, g) => {
        const keys = new Set(board.ports[q].filter((k, i) => k && (reg[`PCMSK${g}`] >> i) & 1)), on = (reg.PCICR >> g) & 1, fn = vect[`PCINT${g}_vect`];
        if (on && keys.size && !fn) warn(tiny ? "GIMSK lets the pin-change interrupt through, but the sketch has no ISR(PCINT0_vect): the real chip would restart" : `PCICR lets the pin-change group ${g} through, but the sketch has no ISR(PCINT${g}_vect): the real board would restart`);
        pcint[g] = on && fn && keys.size ? { fn, keys } : null;
      });
      rewatch();
    }
    const portBits = (q, f) => board.ports[q].reduce((v, k, i) => (k && f(k) ? v | (1 << i) : v), 0);
    $.regR = name => {
      const m = /^(PORT|DDR|PIN)([B-D])$/.exec(name);
      if (m) return portBits(m[2], m[1] === "PORT" ? k => lvl.get(k) : m[1] === "DDR" ? k => modes.get(k) === MODE.OUTPUT : k => { const v = readPin(k); seen(k, v); return v; });
      if (/^TCNT/.test(name)) return tcnt(+name[4]);
      if (name === "SREG") return ien ? 0x80 : 0;
      if (name === "WDTCSR" || name === "WDTCR") return wdReg();
      if (tiny) {
        // the ATtiny85's own names over the same bits
        if (name === "TIMSK") { const a = reg.TIMSK0, b = reg.TIMSK1; return ((a & 1) << 1) | ((a & 2) << 3) | ((a & 4) << 1) | ((b & 1) << 2) | ((b & 2) << 5) | ((b & 4) << 3); }
        if (name === "GIMSK") return ((reg.EIMSK & 1) << 6) | ((reg.PCICR & 1) << 5);
        if (name === "MCUCR") return (reg.MCUCR & ~3) | (reg.EICRA & 3);
        if (name === "PCMSK") return reg.PCMSK0;
        if (name === "TIFR" || name === "GIFR") return 0;
      }
      return reg[name] || 0;
    };
    $.regW = function* (name, v) {
      $.t += 125e-9;
      const m = /^(PORT|DDR|PIN)([B-D])$/.exec(name);
      if (m) {
        if ($.t > $.simT) yield;
        if (m[1] === "PIN") v = portBits(m[2], k => lvl.get(k)) ^ v;    // writing PINx toggles PORTx
        board.ports[m[2]].forEach((k, i) => {
          if (!k) return;
          const b = (v >> i) & 1, out = modes.get(k) === MODE.OUTPUT;
          if (m[1] === "DDR") {
            if (b === (out ? 1 : 0) || (!b && !modes.has(k))) return;
            const md = b ? MODE.OUTPUT : lvl.get(k) ? MODE.INPUT_PULLUP : MODE.INPUT;
            modes.set(k, md); use(k, b ? "out" : md === MODE.INPUT_PULLUP ? "pullup" : "in"); host.latch(k, lvl.get(k) || 0); host.mode(k, md);
            if (b && ocOf.has(k)) tmApply(ocOf.get(k).n);
          } else {
            if (b === (lvl.get(k) || 0)) return;
            lvl.set(k, b);
            if (out) { if (!ocOn.has(k)) host.write(k, b); else host.latch(k, b); }
            else { modes.set(k, b ? MODE.INPUT_PULLUP : MODE.INPUT); if (b) use(k, "pullup"); host.latch(k, b); host.mode(k, b ? MODE.INPUT_PULLUP : MODE.INPUT); }
          }
          $.act = true;
        });
        return v;
      }
      if (tiny) {
        if (name === "TIMSK") {
          if ($.t > $.simT) yield;
          reg.TIMSK0 = ((v >> 1) & 1) | ((v >> 3) & 2) | ((v >> 1) & 4); reg.TIMSK1 = ((v >> 2) & 1) | ((v >> 5) & 2) | ((v >> 3) & 4);
          tmApply(0); tmApply(1); return v;
        }
        if (name === "GIMSK") { reg.EIMSK = (v >> 6) & 1; reg.PCICR = (v >> 5) & 1; extApply(); pcApply(); return v; }
        if (name === "MCUCR") { reg.MCUCR = v; reg.EICRA = v & 3; extApply(); sleepReg(name, v); return v; }
        if (name === "PCMSK") { reg.PCMSK0 = v; pcApply(); return v; }
        if (name === "GTCCR") { if ($.t > $.simT) yield; reg.GTCCR = v; tmApply(1); return v; }
      }
      const tmr = /^(TCCR|OCR|TIMSK|TCNT)([012])/.exec(name);
      if (tmr || name === "ICR1") {
        const n = tmr ? +tmr[2] : 1;
        if ($.t > $.simT) yield;
        if (n === 0 && tmr && tmr[1] === "TCCR" && v !== reg[name]) warn("timer 0 also runs millis(), micros() and delay(): on the real board they change with it (here they keep their time)");
        if (n === 1 && servos.size) warn(`the Servo library runs on timer 1: changing its registers stops the servos on the real ${tiny ? "chip" : "board"}`);
        if (tmr && tmr[1] === "TCNT") tmApply(n, v); else { reg[name] = v; tmApply(n); }
        return v;
      }
      if (name === "SREG") { ien = !!(v & 0x80); if (ien) serve($.t); return v; }
      if (/^(TIFR|EIFR|PCIFR)/.test(name)) return v;    // flags: writing a 1 clears one; a routine not yet run stays due here
      if (/^(SMCR|MCUCR|WDTCS?R|PRR)$/.test(name)) { sleepReg(name, v); if (/^WDT/.test(name)) return v; }
      reg[name] = v;
      if (name === "EICRA" || name === "EIMSK") extApply();
      else if (/^PC(ICR|MSK)/.test(name)) pcApply();
      return v;
    };

    // ---- EEPROM, Preferences, Servo -------------------------------------------------------------------
    const local = {};
    const kept = (name, make) => (host.store ? host.store(name, make) : local[name] || (local[name] = make()));

    // ---- sleep, the watchdog ----------------------------------------------------------------------------
    // The chip asleep: the main sketch waits with no time of its own (Infinity) until something wakes it: an
    // interrupt's routine (an AVR), the watchdog, the wake-up timer or pin (an ESP). The host reads power to
    // work out the supply current. A watchdog reset and an ESP's deep sleep end the run: run.reset says why,
    // and the next run reads the cause from the store that outlives it (with the RTC_DATA_ATTR variables).
    const low = board.low, e82 = board.arch === "esp8266", bootMem = kept("boot", () => ({ cause: null, rtc: null }));
    const bootCause = bootMem.cause, rtcMem = bootCause && /^deep/.test(bootCause) ? bootMem.rtc : null;
    bootMem.cause = null; bootMem.rtc = null;
    $.rtcGet = (name, make) => (rtcMem && Object.prototype.hasOwnProperty.call(rtcMem, name) ? rtcMem[name] : make());
    let slp = null, sMode = "idle", sEn = false, bodSkip = false, lost = 0, woke = false, t0off = false, sawAdc = false, lightCause = 0;
    // an ESP waking from deep sleep (or restarting itself) goes through its boot loader first: about a quarter
    // of a second at full current before setup(), of which millis() counts the last 30 ms
    if ((esp || e82) && bootCause) { $.t = 0.25; lost = 0.22; }
    const SLEEP_OF = tiny ? { 0: "idle", 8: "adc", 16: "down" } : { 0: "idle", 2: "adc", 4: "down", 6: "save", 12: "standby", 14: "save" };
    const WD_PER = [0.016, 0.032, 0.064, 0.125, 0.25, 0.5, 1, 2, 4, 8];
    const wd = { ie: false, rst: false, p: 0, alarm: null, lp: false };
    reg.ADCSRA = 0x87; reg.MCUSR = bootCause === "wdt" ? 8 : 1; reg.SMCR = 0; reg.PRR = 0; reg.MCUCR = 0;
    const adcOn = () => (reg.ADCSRA & 0x80) !== 0;
    const powerNote = () => { if (host.power) host.power(); };
    const avrSleep = what => { if (!avr || !low) throw err(`${what} belongs to the AVR boards${esp || e82 ? `: the ${board.name} sleeps with ${e82 ? "ESP.deepSleep()" : "esp_deep_sleep_start() or esp_light_sleep_start()"}` : ": sleep is not in the simulation for this board"}`); };
    const espSleepOnly = what => { if (!esp || !low) throw err(`${what} is an ESP32 function${avr ? ": this board sleeps with the <avr/sleep.h> functions or the LowPower library" : e82 ? ": the ESP8266 sleeps with ESP.deepSleep(microseconds)" : ": sleep is not in the simulation for this board"}`); };
    function doReset(cause) {
      bootMem.cause = cause; if (/^deep/.test(cause)) bootMem.rtc = P.rtc();
      run.reset = cause; alarms.clear(); $.t = Infinity; woke = true;
    }
    function wdApply() {
      if (wd.alarm) { alarms.delete(wd.alarm); wd.alarm = null; }
      if (!wd.rst && !wd.ie) return;
      const per = WD_PER[Math.min(wd.p, 9)], now = isFinite($.t) ? $.t : isrEnd;
      wd.alarm = { t: now + per, per, wd: true, fn: null }; alarms.add(wd.alarm);
    }
    function wdFire(t) {
      if (wd.lp) { if (slp) wakeUp(t); return; }
      if (!wd.ie) { doReset("wdt"); return; }
      const fn = vect.WDT_vect;
      if (!fn) { warn("the watchdog's interrupt is on (WDIE) but the sketch has no ISR(WDT_vect): the real chip restarts there"); doReset("wdt"); return; }
      if (wd.rst) wd.ie = false;        // interrupt first, reset the next time
      raise(fn, t);
    }
    // the time millis() and the timers lose in a sleep that stops their clock; the oscillator's start after it
    function wakeUp(t) {
      const s = slp; slp = null;
      if (s.frozen && !s.esp) { const d = Math.max(0, t - s.t0); lost += d; alarms.forEach(a => { if (!a.wd && !a.wk) a.t += d; }); }
      const up = (s.mode === "down" || s.mode === "save") && !tiny && !(board.bare && !board.bare.xtal) ? 16384 / (board.fcpu || 16e6) : 0;
      $.t = t + up + 4 / (board.fcpu || 16e6); woke = true;
      powerNote();
    }
    const tickPer = (tiny && (board.fcpu || 8e6) <= 4e6 ? 8 : 64) * 256 / (board.fcpu || 16e6);
    function* goSleep(mode, o) {
      if (inIsr) throw err("the chip is put to sleep inside an interrupt routine: interrupts are off there, so nothing would wake it");
      $.t += K.call; if ($.t > $.simT) yield;
      const frozen = mode !== "idle", pins = irq.size > 0 || pcint.some(Boolean), tick = !frozen && !t0off && (!regs || (reg.TIMSK0 & 1) === 1);
      let timers = false; alarms.forEach(a => { if (!a.wd && !a.wk && !frozen) timers = true; });
      if (!ien) warn("the chip goes to sleep with its interrupts off (noInterrupts() or cli()): nothing but a reset wakes it then");
      else if (!pins && !wd.alarm && !tick && !timers) warn("the chip goes to sleep and nothing is set to wake it: attach an interrupt or start the watchdog first");
      const adc = mode === "adc" || (adcOn() && !o.adcOff);
      if (frozen && mode !== "adc" && adc) sawAdc = true;
      slp = { mode, t0: $.t, frozen, bod: !o.bodOff, adc };
      powerNote();
      $.t = tick ? (Math.floor($.t / tickPer + 1e-9) + 1) * tickPer : Infinity; $.slept = true;
      yield;
      if (slp) wakeUp($.t);        // the millis() tick woke it
    }
    $.sleepMode = m => { avrSleep("set_sleep_mode()"); const md = SLEEP_OF[m]; if (!md) throw err(`set_sleep_mode(${m}): the modes are SLEEP_MODE_IDLE, SLEEP_MODE_ADC${tiny ? " and SLEEP_MODE_PWR_DOWN" : ", SLEEP_MODE_PWR_DOWN, SLEEP_MODE_PWR_SAVE and SLEEP_MODE_STANDBY"}`); sMode = md; $.t += K.stmt; };
    $.sleepEn = on => { avrSleep(on ? "sleep_enable()" : "sleep_disable()"); sEn = !!on; $.t += K.stmt; };
    $.sleepBod = () => { avrSleep("sleep_bod_disable()"); bodSkip = true; };
    $.sleepCpu = function* () { avrSleep("sleep_cpu()"); if (!sEn) { warn("sleep_cpu() without sleep_enable() before it: the chip does not sleep"); return; } const b = bodSkip; bodSkip = false; yield* goSleep(sMode, { bodOff: b }); };
    $.sleepNow = function* () { avrSleep("sleep_mode()"); const b = bodSkip; bodSkip = false; yield* goSleep(sMode, { bodOff: b }); };
    $.wdtEnable = p => { avrSleep("wdt_enable()"); if (!(p >= 0 && p <= 9)) throw err("wdt_enable(): the times are WDTO_15MS to WDTO_8S"); wd.p = p; wd.rst = true; wd.ie = false; wdApply(); };
    $.wdtDisable = () => { avrSleep("wdt_disable()"); wd.rst = false; wd.ie = false; wdApply(); };
    $.wdtReset = () => { avrSleep("wdt_reset()"); if (wd.alarm) wd.alarm.t = $.t + wd.alarm.per; $.t += K.stmt; };
    $.powerPart = (q, on) => { avrSleep(`power_${q}_${on ? "enable" : "disable"}()`); if (q === "timer0" || q === "all") t0off = !on; };
    // the sleep registers (the boards whose registers are simulated)
    const sleepReg = (name, v) => {
      if (name === "SMCR") { sEn = (v & 1) === 1; sMode = SLEEP_OF[v & 14] || "idle"; }
      else if (name === "MCUCR") {
        if (tiny) { sEn = ((v >> 5) & 1) === 1; sMode = SLEEP_OF[v & 24] || "idle"; if ((v & 0x80) && !(v & 4)) bodSkip = true; }
        else if ((v & 0x40) && !(v & 0x20)) bodSkip = true;
      } else if (name === "WDTCSR" || name === "WDTCR") {
        if (v & 0x10) return;       // the timed unlock (WDCE): the next write sets it
        wd.ie = (v & 0x40) !== 0; wd.rst = (v & 8) !== 0; wd.p = Math.min(9, (((v >> 5) & 1) << 3) | (v & 7)); wdApply();
      } else if (name === "PRR") t0off = (v & (tiny ? 4 : 0x20)) !== 0;
    };
    const wdReg = () => (wd.ie ? 0x40 : 0) | (wd.rst ? 8 : 0) | ((wd.p & 8) ? 0x20 : 0) | (wd.p & 7);
    // LowPower (Rocket Scream): the watchdog as the timer, the converter and the detector off as asked
    function* lpSleep(mode, period, adc, bod) {
      avrSleep("LowPower");
      if (!(period >= 0 && period <= 10)) throw err("LowPower: the time is SLEEP_15MS to SLEEP_8S, or SLEEP_FOREVER");
      const sv = { ie: wd.ie, rst: wd.rst, p: wd.p };
      if (period < 10) { wd.ie = true; wd.rst = false; wd.p = period; wd.lp = true; wdApply(); }
      yield* goSleep(mode, { bodOff: !bod, adcOff: !adc });
      if (period < 10) { wd.ie = sv.ie; wd.rst = sv.rst; wd.p = sv.p; wd.lp = false; wdApply(); }
    }
    const t0Arg = /2560/.test(board.chip) ? 5 : /32U4/.test(board.chip) ? 3 : 2;
    $.lp = {
      powerDown: (p, adc, bod) => lpSleep("down", p, adc, bod), powerSave: (p, adc, bod) => lpSleep("save", p, adc, bod), powerStandby: (p, adc, bod) => lpSleep("standby", p, adc, bod),
      powerExtStandby: (p, adc, bod) => lpSleep("save", p, adc, bod), adcNoiseReduction: p => lpSleep("adc", p, 1, 1),
      idle: function* (p, adc, ...r) { const sv = t0off; if (r[t0Arg] === 0) t0off = true; yield* lpSleep("idle", p, adc, 1); t0off = sv; }
    };
    // the ESP32: wake-up sources, light sleep (the sketch goes on after it), deep sleep (it starts again)
    let wTimer = null, wExt0 = null, wExt1 = null, wGpio = false;
    const gpioW = new Map();
    const CAUSE = { ext0: 2, ext1: 3, timer: 4, gpio: 7 };
    $.espWakeTimer = us => { espSleepOnly("esp_sleep_enable_timer_wakeup()"); if (!(us >= 0)) throw err("esp_sleep_enable_timer_wakeup(): the time is in microseconds, 0 or more"); wTimer = us * 1e-6; return 0; };
    $.espWakeExt0 = (p, level) => { espSleepOnly("esp_sleep_enable_ext0_wakeup()"); wExt0 = { k: pin(p), lv: level ? 1 : 0 }; return 0; };
    $.espWakeExt1 = (mask, mode) => {
      espSleepOnly("esp_sleep_enable_ext1_wakeup()");
      const ks = []; for (let i = 0; i < 40; i++) if (Math.floor(mask / Math.pow(2, i)) % 2 === 1) ks.push(pin(i));
      if (!ks.length) throw err("esp_sleep_enable_ext1_wakeup(): the mask names no pin (1ULL << pin for each one)");
      wExt1 = { ks, any: mode === 1 }; return 0;
    };
    $.espWakeGpio = () => { espSleepOnly("esp_sleep_enable_gpio_wakeup()"); wGpio = true; return 0; };
    $.espGpioWake = (p, type) => { espSleepOnly("gpio_wakeup_enable()"); if (type !== 4 && type !== 5) throw err("gpio_wakeup_enable(): the level is GPIO_INTR_LOW_LEVEL or GPIO_INTR_HIGH_LEVEL"); gpioW.set(pin(p), type === 5 ? 1 : 0); return 0; };
    $.espWakeOff = src => { espSleepOnly("esp_sleep_disable_wakeup_source()"); if (src === 1 || src === 4) wTimer = null; if (src === 1 || src === 2) wExt0 = null; if (src === 1 || src === 3) wExt1 = null; if (src === 1 || src === 7) wGpio = false; return 0; };
    $.espCause = () => { espSleepOnly("esp_sleep_get_wakeup_cause()"); return lightCause || (rtcMem !== null || /^deep/.test(bootCause || "") ? CAUSE[(bootCause || "").slice(5)] || 0 : 0); };
    $.espReason = () => (/^deep/.test(bootCause || "") ? 8 : bootCause === "soft" ? 3 : 1);
    $.espRestart = function* () { if (!esp && !e82) throw err("ESP.restart() is for the ESP boards"); $.t += K.call; if ($.t > $.simT) yield; doReset("soft"); yield; };
    function wakeEsp(t, cause) {
      const s = slp; if (!s || !s.esp) return;
      s.off();
      if (s.mode === "deep") { slp = null; doReset("deep:" + cause); powerNote(); return; }
      slp = null; lightCause = CAUSE[cause] || 0; $.t = t + 1e-3; woke = true; powerNote();
    }
    function* espSleep(kind) {
      if (inIsr) throw err("the chip is put to sleep inside an interrupt routine");
      $.t += K.call; if ($.t > $.simT) yield;
      const deep = kind === "deep", t0 = $.t, added = [], was = new Map();
      // a deep sleep lets go of every pin
      if (deep) modes.forEach((md, k) => { if (md !== MODE.INPUT) { host.mode(k, MODE.INPUT); modes.set(k, MODE.INPUT); } });
      const pinsW = [];
      if (wExt0) pinsW.push({ ks: [wExt0.k], test: () => host.read(wExt0.k) === wExt0.lv, cause: "ext0" });
      if (wExt1) pinsW.push({ ks: wExt1.ks, test: () => (wExt1.any ? wExt1.ks.some(k => host.read(k) === 1) : wExt1.ks.every(k => host.read(k) === 0)), cause: "ext1" });
      if (wGpio && !deep) gpioW.forEach((lv, k) => pinsW.push({ ks: [k], test: () => host.read(k) === lv, cause: "gpio" }));
      if (wTimer === null && !pinsW.length) warn(`${deep ? "esp_deep_sleep_start()" : "esp_light_sleep_start()"} with nothing set to wake the chip (esp_sleep_enable_timer_wakeup() or a pin): it sleeps until it is reset`);
      slp = { mode: kind, t0, esp: true, frozen: true, off() { added.forEach(a => alarms.delete(a)); was.forEach((fn, k) => { if (fn) taps.set(k, fn); else taps.delete(k); }); rewatch(); } };
      if (wTimer !== null) { const a = { t: t0 + Math.max(wTimer, 1e-4), per: 0, wk: t => wakeEsp(t, "timer"), fn: null }; alarms.add(a); added.push(a); }
      let now = null;
      pinsW.forEach(w => { if (now === null && w.test()) now = w.cause; w.ks.forEach(k => { if (!was.has(k)) was.set(k, taps.get(k) || null); taps.set(k, (lv, t) => { if (w.test()) wakeEsp(t, w.cause); }); }); });
      rewatch();
      if (now !== null) { const a = { t: t0 + 1e-4, per: 0, wk: t => wakeEsp(t, now), fn: null }; alarms.add(a); added.push(a); }
      powerNote();
      $.t = Infinity; $.slept = true;
      yield;
      return 0;
    }
    $.espDeep = function* () { espSleepOnly("esp_deep_sleep_start()"); yield* espSleep("deep"); };
    $.espLight = function* () { espSleepOnly("esp_light_sleep_start()"); return yield* espSleep("light"); };
    $.espDeepSleep = function* (us) {
      if (esp) { if (!low) throw err("sleep is not in the simulation for this board"); wTimer = us > 0 ? us * 1e-6 : null; yield* espSleep("deep"); return; }
      if (!e82) throw err("ESP.deepSleep() is for the ESP boards");
      // the ESP8266: its timer pulls GPIO16 low at the end; that wakes the chip only through its RST pin
      $.t += K.call; if ($.t > $.simT) yield;
      const k16 = board.pinOf(16), t0 = $.t;
      modes.forEach((md, k) => { if (md !== MODE.INPUT) { host.mode(k, MODE.INPUT); modes.set(k, MODE.INPUT); } });
      slp = { mode: "deep", t0, esp: true, frozen: true, off() {} };
      if (us > 0) {
        alarms.add({ t: t0 + us * 1e-6, per: 0, fn: null, wk: () => { bootMem.cause = "deep:timer"; host.mode(k16, MODE.OUTPUT); host.write(k16, 0); } });
        alarms.add({ t: t0 + us * 1e-6 + 2e-3, per: 0, fn: null, wk: () => { bootMem.cause = null; warn(`ESP.deepSleep(): its time ran out and the chip pulled ${board.pinName(k16)} (GPIO16) low, but nothing reset it: join ${board.pinName(k16)} to RST, or it sleeps for ever`); } });
      } else warn("ESP.deepSleep(0) sleeps until the chip is reset");
      powerNote();
      $.t = Infinity; $.slept = true;
      yield;
    };
    const ee = $.ee = { d: kept("eeprom", () => new Uint8Array(board.eeprom || 1024).fill(255)), n: board.eeBegin ? 0 : board.eeprom || 1024, dirty: false };
    ee.ix = i => {
      if (!ee.n) throw err(`EEPROM.begin(size) has to come first on the ${esp ? "ESP32" : board.name}`);
      if (!(i >= 0 && i < ee.n)) throw err(`EEPROM address ${i} is outside the memory (0 to ${ee.n - 1})`);
      return i;
    };
    ee.begin = n => { if (!(n > 0 && n <= ee.d.length)) throw err(`EEPROM.begin(${n}): the size is 1 to ${ee.d.length} bytes`); ee.n = n; return 1; };
    ee.commit = () => { ee.dirty = false; return 1; };
    ee.end = () => { ee.dirty = false; ee.n = 0; };
    ee.length = () => ee.n;
    ee.read = i => { $.t += K.call; return ee.d[ee.ix(i)]; };
    // an AVR's write of one byte takes 3.3 ms and blocks the sketch
    ee.set = function* (i, v, always) {
      ee.ix(i); v &= 255;
      if (ee.d[i] !== v || always) { ee.d[i] = v; ee.dirty = !!board.eeBegin; if (avr) { $.t += 3.3e-3; if ($.t > $.lim) yield; } }
    };
    ee.write = function* (i, v) { yield* ee.set(i, v, true); };
    ee.update = function* (i, v) { yield* ee.set(i, v, false); };
    const sizeD = d => (d.k === "a" ? d.n * sizeD(d.of) : d.k === "s" ? d.f.reduce((q, f) => q + sizeD(f[1]), 0) : d.b / 8);
    function enc(dv, o, d, v) {
      if (d.k === "a") { const z = sizeD(d.of); for (let i = 0; i < d.n; i++) enc(dv, o + i * z, d.of, v[i]); }
      else if (d.k === "s") d.f.forEach(f => { enc(dv, o, f[1], v[f[0]]); o += sizeD(f[1]); });
      else if (d.k === "f") { if (d.b === 32) dv.setFloat32(o, v, true); else dv.setFloat64(o, v, true); }
      else if (d.b === 64) dv.setBigInt64(o, BigInt(Math.trunc(v) || 0), true);
      else if (d.b === 32) dv.setUint32(o, v >>> 0, true); else if (d.b === 16) dv.setUint16(o, v & 65535, true); else dv.setUint8(o, v & 255);
    }
    function dec(dv, o, d, into) {
      if (d.k === "a") { const z = sizeD(d.of); for (let i = 0; i < d.n; i++) { const r = dec(dv, o + i * z, d.of, into[i]); if (d.of.k !== "a" && d.of.k !== "s") into[i] = r; } return into; }
      if (d.k === "s") { d.f.forEach(f => { const r = dec(dv, o, f[1], into[f[0]]); if (f[1].k !== "a" && f[1].k !== "s") into[f[0]] = r; o += sizeD(f[1]); }); return into; }
      if (d.k === "f") return d.b === 32 ? dv.getFloat32(o, true) : dv.getFloat64(o, true);
      if (d.b === 64) return Number(d.s ? dv.getBigInt64(o, true) : dv.getBigUint64(o, true));
      return d.b === 32 ? (d.s ? dv.getInt32(o, true) : dv.getUint32(o, true)) : d.b === 16 ? (d.s ? dv.getInt16(o, true) : dv.getUint16(o, true)) : d.s ? dv.getInt8(o) : dv.getUint8(o);
    }
    const eeView = (a, d) => { const z = sizeD(d); ee.ix(a); ee.ix(a + z - 1); return new DataView(ee.d.buffer, ee.d.byteOffset + a, z); };
    ee.get = (a, d) => { $.t += K.call; return dec(eeView(a, d), 0, d, null); };
    ee.fill = (into, a, d) => { $.t += K.call; dec(eeView(a, d), 0, d, into); };
    ee.put = function* (a, v, d) {
      const z = sizeD(d); eeView(a, d);
      const dv = new DataView(new ArrayBuffer(z)); enc(dv, 0, d, v);
      for (let i = 0; i < z; i++) yield* ee.set(a + i, dv.getUint8(i), false);
    };
    function Prefs() { this.ns = null; }
    Prefs.prototype = {
      begin(name) { this.ns = kept("prefs:" + name, () => new Map()); $.t += K.call * 20; return 1; },
      end() { this.ns = null; },
      open() { if (!this.ns) warn("Preferences is used before its begin(\"name\"): nothing is kept"); return this.ns; },
      put(k, v) { const m = this.open(); if (!m) return 0; m.set(k, v); $.t += K.call * 50; return typeof v === "string" ? v.length : 4; },
      get(k, def) { const m = this.open(); $.t += K.call * 10; return m && m.has(k) ? m.get(k) : def; },
      isKey(k) { const m = this.open(); return m && m.has(k) ? 1 : 0; },
      remove(k) { const m = this.open(); return m && m.delete(k) ? 1 : 0; },
      clear() { const m = this.open(); if (m) m.clear(); return m ? 1 : 0; }
    };
    // a servo: a pulse of 544 to 2400 us every 20 ms, 1500 us from attach() on
    function Servo() { this.k = null; this.min = 544; this.max = 2400; this.us = 1500; this.hz = 50; }
    Servo.prototype = {
      out() { host.pwm(this.k, this.hz, this.us * 1e-6 * this.hz); $.act = true; },
      attach: function* (p, mn, mx) {
        const k = pin(p); $.t += K.pinMode; if ($.t > $.simT) yield;
        use(k, "servo");
        if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it cannot drive a servo`);
        if (mn !== undefined) { this.min = mn; if (mx !== undefined) this.max = mx; if (!(this.max > this.min && this.min > 0)) throw err(`Servo.attach(${p}, ${mn}, ${mx}): the pulse limits are in microseconds, the least first (544 and 2400 by default)`); }
        this.k = k; this.us = Math.max(this.min, Math.min(this.max, this.us)); servos.add(this); modes.set(k, MODE.OUTPUT); if (avr && ocOf.has(k)) ocDrop(k); this.out();
        return 1;
      },
      setPeriodHertz(hz) { if (!(hz >= 20 && hz <= 400)) throw err(`setPeriodHertz(${hz}): a servo's pulses come 50 to 333 times a second`); this.hz = hz; if (this.k !== null) this.out(); },
      // write(): up to 180 an angle, from 544 on a pulse width in microseconds (as the library has it)
      write: function* (v) { yield* this.writeMicroseconds(v < 544 ? this.min + Math.trunc((this.max - this.min) * Math.max(0, Math.min(180, v)) / 180) : v); },
      writeMicroseconds: function* (us) {
        $.t += K.digitalWrite; this.us = Math.max(this.min, Math.min(this.max, us));
        if (this.k === null) { warn("Servo.write() before attach(): the servo gets no pulses yet"); return; }
        if ($.t > $.simT) yield;
        this.out();
      },
      read() { return Math.round((this.us - this.min) * 180 / (this.max - this.min)); },
      readMicroseconds() { return this.us; },
      attached() { return this.k === null ? 0 : 1; },
      detach: function* () { if (this.k === null) return; if ($.t > $.simT) yield; host.mode(this.k, MODE.OUTPUT); host.write(this.k, 0); lvl.set(this.k, 0); servos.delete(this); this.k = null; $.act = true; }
    };
    $.ok = o => (o && o.ok ? (o.ok() ? 1 : 0) : o ? 1 : 0);
    $.mk = name => (name === "Servo" ? new Servo() : new Prefs());

    const P = factory($);
    vect = P.vect || {};
    /* ---- the debugger (a debug build: compile(code, board, { debug: true })) ----
       $.dbg is null until the debugger is switched on; then every statement asks $.chk(line) whether to stop there:
       at a breakpoint, or where a step ends. A stop is a yield like a wait, with run.halted set: the circuit's time
       stands until go(). Interrupt routines run whole (they are not stopped in). */
    $.dbg = null; $.fr = []; $.fc = 0; $.v = null;
    // id: the statement's number in the sketch (-1: the end of a loop's pass, where only a step holds)
    $.chk = (line, id) => {
      const d = $.dbg; if (inIsr || run.halted) return false;
      // here: the line the last stop (or the step's start) was at, in the same call of its function
      const depth = $.fr.length, here = line === d.line && depth === d.depth && (depth ? $.fr[depth - 1][2] : 0) === d.call;
      if (!here) d.fresh = false;
      if (d.mode === "into" ? !here : d.mode === "over" ? depth < d.depth || (depth === d.depth && !here) : d.mode === "out" ? depth < d.depth : d.mode === "pause") return true;
      if (id < 0 || !d.bps.has(line)) return false;
      // (the statements after the stop's own on a breakpoint's line do not stop again; the same one in the next pass does)
      if (here && d.fresh && id > d.sid) { d.sid = id; return false; }
      return true;
    };
    $.halt = function* (line, vars, id) {
      const d = $.dbg; d.line = line; d.depth = $.fr.length; d.call = d.depth ? $.fr[d.depth - 1][2] : 0; d.mode = "run"; d.sid = id < 0 ? Infinity : id;
      $.l = line; run.halted = { line, vars }; yield;
      d.fresh = true;
    };
    // a value as plain data for the Code tab: a number, a text, { a: [...], n } for an array, { o: { field: … } } for a struct
    const dbgVal = (v, t, deep) => {
      const T = P.dbg.types[t];
      if (v === undefined || v === null) return null;
      if (T.k === "i" || T.k === "f") return typeof v === "bigint" ? String(v) : +v;
      if (T.k === "b") return !!v;
      if (T.k === "s") return typeof v === "string" ? v : v && v.length !== undefined ? { s: Array.from(v.subarray ? v.subarray(0, 80) : v.slice(0, 80), c => (c ? String.fromCharCode(c & 255) : "\0")).join("").split("\0")[0] } : String(v);
      if (T.k === "a") { const n = v.length || 0, max = deep > 1 ? 8 : 64, a = []; for (let i = 0; i < n && i < max; i++) a.push(dbgVal(v[i], T.of, deep + 1)); return { a, n }; }
      if (T.k === "o") { const o = {}; T.f.forEach(([name, ft]) => { o[name] = deep > 3 ? null : dbgVal(v["m_" + name], ft, deep + 1); }); return { o }; }
      return { x: T.n };
    };
    const dbgList = rows => rows.map(([name, t, v]) => { let val; try { val = dbgVal(v, t, 0); } catch (e) { val = null; } return { name, type: P.dbg.types[t].n, kind: P.dbg.types[t].k, of: P.dbg.types[t].of !== undefined ? P.dbg.types[P.dbg.types[t].of].k + (P.dbg.types[P.dbg.types[t].of].b || "") : undefined, bits: P.dbg.types[t].b, v: val }; });
    const fault = e => {
      if (!(e instanceof SketchError) && !(e instanceof RangeError)) throw e;
      run.error = { line: e.line || $.l, msg: e instanceof RangeError ? "the sketch calls itself without end (too deep a recursion)" : e.message };
    };
    const main = (function* () {
      yield* P.init();
      yield* P.setup();
      run.setupDone = true;
      for (;;) { yield* P.loop(); $.loops++; $.t += K.loop; if ($.t > $.lim) yield; }
    })();
    const run = {
      $, warnings: [], error: null, setupDone: false, serial: ser.out,
      // run from the circuit's time simT until the sketch has to wait: returns the time it waits for
      step(simT, quantum) {
        if (run.error || run.reset || run.halted) return Infinity;
        $.simT = simT; if ($.t < simT) $.t = simT;
        $.lim = simT + quantum; $.act = false;
        try { main.next(); } catch (e) { fault(e); return Infinity; }
        return $.t;
      },
      // an accepted time t of the circuit: the watched pins' edges, the timers due, then the routines they call.
      // True when the main sketch has to go on now (the edge its pulseIn() waited for).
      poll(t) {
        if (run.error || run.reset || run.halted) return false;
        let wake = false;
        try {
          watch.forEach((was, k) => {
            const lv = host.read(k), q = irq.get(k);
            if (lv !== was) {
              watch.set(k, lv);
              if (taps.has(k)) taps.get(k)(lv, t);
              if (q && (q.mode === 1 || (q.mode === 3 && lv) || (q.mode === 2 && !lv))) raise(q.fn, t);
              pcint.forEach(g => { if (g && g.keys.has(k)) raise(g.fn, t); });
              if (wait && wait.k === k && lv === wait.want && !wait.hit) { wait.hit = true; wake = true; }
            }
            if (q && ((q.mode === 0 && !lv) || (q.mode === 4 && lv))) raise(q.fn, t);
          });
          alarms.forEach(a => {
            if (a.t > t + 1e-12 + t * 1e-12) return;
            if (slp && slp.frozen && !a.wd && !a.wk) return;      // its timer stands still while the chip sleeps
            if (a.wd) wdFire(a.t); else if (a.wk) a.wk(a.t); else raise(a.fn, a.t);
            if (a.hit) a.hit(a);
            if (a.per > 0) { while (a.t <= t + 1e-12 + t * 1e-12) a.t += a.per; } else alarms.delete(a);
          });
          serve(t);
        } catch (e) { fault(e); return false; }
        if (wake) $.t = t;
        if (woke) { woke = false; wake = true; }
        return wake;
      },
      // the next time a timer calls its routine; the pins watched for edges; anything of the kind going on
      get alarm() { let m = Infinity; alarms.forEach(a => { if (slp && slp.frozen && !a.wd && !a.wk) return; if (a.t < m) m = a.t; }); return m; },
      // asleep: { mode, wdt, bod, adc } for the supply current; null awake
      // the WiFi is on (mcu-libs.js net)
      get radio() { return !!($.L && $.L.net && $.L.net.radio); },
      get power() { return slp ? { mode: slp.mode, wdt: !!wd.alarm, bod: slp.bod !== false, adc: !!slp.adc, timed: this.alarm < Infinity } : null; },
      get watch() { return watch; },
      get fast() { return irq.size > 0 || alarms.size > 0 || pcint.some(Boolean); },
      get notes() {
        const out = board.eeBegin && ee.dirty ? ["EEPROM was written without EEPROM.commit() after it: the real board would not keep the data"] : [];
        if (sawAdc) out.push(`the chip slept with its converter on, which takes about ${Math.round(low.adcOn * 1e6)} µA more: switch it off before sleeping (ADCSRA &= ~(1 << ADEN);) and on again after waking`);
        return out;
      },
      get line() { return $.l; }, get loops() { return $.loops; }, get active() { return $.act; },
      // the debugger. halted: { line } while the sketch stands at a statement.
      halted: null,
      get canDebug() { return !!P.dbg; },
      // breakpoints: the lines to stop at (switches the debugger on)
      breakpoints(lines) { if (!P.dbg) return false; if (!$.dbg) $.dbg = { bps: new Set(), mode: "run", line: 0, depth: 0, call: 0, fresh: false, sid: Infinity }; $.dbg.bps = new Set(lines || []); return true; },
      // go on from a stop (or set how the run stops next): "run" to the next breakpoint, "into" / "over" / "out" a step
      // from where the sketch is, "pause" at the next statement
      go(mode) {
        if (!P.dbg) return false; if (!$.dbg) run.breakpoints([]);
        const d = $.dbg; if (!run.halted) { d.line = $.l; d.depth = $.fr.length; d.call = d.depth ? $.fr[d.depth - 1][2] : 0; d.fresh = false; d.sid = Infinity; }
        d.mode = mode || "run"; run.halted = null; return true;
      },
      // where the sketch is and what its variables hold: the calls' chain (innermost last), the names in reach of the
      // statement it stands at (only at a stop), the globals
      debugState() {
        if (!P.dbg) return null;
        const h = run.halted, fr = $.fr.map(f => ({ fn: f[0], from: f[1] }));
        let locals = null, globals = [];
        try { if (h) locals = dbgList(h.vars()); else if ($.v) locals = dbgList($.v()); } catch (e) { locals = null; }
        try { globals = dbgList(P.dbg.globals()); } catch (e) { /* a global read before its line of the start-up ran */ }
        return { line: h ? h.line : $.l, at: !!h, stack: fr, fn: fr.length ? fr[fr.length - 1].fn : run.setupDone ? "loop" : "setup", locals, globals, t: $.t };
      },
      // bytes for a port; true when the sketch was waiting in a read of that port (readStringUntil, parseInt): it
      // goes on at t. A sketch in a delay() is left to finish it, as on the real board
      // a browser's request to the sketch's web server at the sketch's time t (mcu-libs.js net): false when it
      // cannot be asked (its reason is in web.log)
      http(q, t) {
        const N = $.L && $.L.net; if (!N) return false;
        if (slp && slp.mode === "deep") { N.state(t).log.push({ id: q.id, t, tr: t, method: String(q.method || "GET").toUpperCase(), url: q.url || "/", status: 0, error: "the chip is in deep sleep, its radio off: nothing answers until it wakes" }); return false; }
        return N.request(q, t);
      },
      // the network side for the Code tab at the sketch's time t: null when the sketch has none
      web(t) { const N = $.L && $.L.net; if (!N) return null; N.tick(t); const w = N.state(t); return w.wifi || w.server ? w : null; },
      webForget() { if ($.L && $.L.net) $.L.net.forget(); },
      input(text, port, t) { const sp = port ? $.port(port) : ser; sp.inbuf += text; if ($.rxWait === sp && t !== undefined && t < $.t) { $.t = t; return true; } return false; },
      port: n => ports[n] || null
    };
    return run;
  }

  // compile(code, board): board from mcu-boards.js (its widths, constants, costs and pins)
  const cache = new Map();
  function compile(code, board, opts) {
    const dry = !!(opts && opts.dry), debug = !!(opts && opts.debug), key = (dry ? "dry " : debug ? "dbg " : "") + board.id + "\n" + code, hit = cache.get(key);
    if (hit) return hit;
    const warnings = [];
    let res;
    try {
      const pp = P.preprocess(code, board.defines);
      const esp = board.arch === "esp32";
      const stubNames = { classes: new Set(), objects: new Set(), consts: {}, used: new Set(), libs: new Set(esp ? ["hw_timer_t", "portMUX_TYPE"] : []), dlibs: new Map(), libObjects: new Map(), u8g2: false, warnings };
      // the display libraries this simulation runs (mcu-libs.js)
      const LH0 = root.McuLibs ? root.McuLibs.HEADERS : {}, LH = {};
      // (a library of some boards only, WiFi on the ESP ones: elsewhere its header is the stand-in it was)
      Object.keys(LH0).forEach(h => { if (!LH0[h].arch || LH0[h].arch.includes(board.arch)) LH[h] = LH0[h]; });
      const libHeaders = pp.headers.filter(({ h }) => LH[h]).map(({ h }) => h);
      if (libHeaders.length) {
        const ids = []; pp.toks.forEach(t => { if (t.t === "id" && /^U8G2_/.test(t.v)) ids.push(t.v); });
        const D = root.McuLibs.declare(libHeaders, ids);
        D.classes.forEach((c, name) => stubNames.dlibs.set(name, c));
        D.objects.forEach((c, name) => stubNames.libObjects.set(name, c));
        Object.assign(stubNames.consts, D.consts); stubNames.u8g2 = D.u8g2;
        // what a header declares in C itself (DallasTemperature's DeviceAddress), on its #include's line
        pp.headers.forEach(({ h, line }) => { if (LH[h] && LH[h].pre) pp.toks.unshift(...P.lexLine(LH[h].pre, line)); });
        // a path with places in it, server.on(UriBraces("/users/{}"), …): the text, marked with its kind
        for (let i = pp.toks.length - 4; i >= 0; i--) {
          const t = pp.toks[i], m = t.t === "id" ? /^Uri(Braces|Glob|Regex)$/.exec(t.v) : null;
          if (m && pp.toks[i + 1].v === "(" && pp.toks[i + 2].t === "str" && pp.toks[i + 3].v === ")") { pp.toks.splice(i, 4, Object.assign({}, pp.toks[i + 2], { v: `\u0001${m[1]}:${pp.toks[i + 2].v}` })); }
        }
      }
      pp.headers.forEach(({ h, line }) => {
        if (P.KNOWN_HEADERS.has(h) || LH[h]) return;
        // SPI.h beside a display library: only included, it needs no warning
        if (h === "SPI.h" && libHeaders.length) { STUB_SETS.SPI.classes.forEach(c => stubNames.classes.add(c)); STUB_SETS.SPI.objects.forEach(o => stubNames.objects.add(o)); Object.assign(stubNames.consts, STUB_SETS.SPI.consts); return; }
        if (P.LIB_HEADERS[h]) {
          const name = P.LIB_HEADERS[h];
          if (!esp && h === "ESP32Servo.h") throw new SketchError("#include <ESP32Servo.h>: on this board the servo library is <Servo.h>", line, 1);
          if (!esp && name === "Preferences") throw new SketchError("#include <Preferences.h>: Preferences is an ESP32 library (this board keeps data in its EEPROM: #include <EEPROM.h>)", line, 1);
          stubNames.libs.add(name); return;
        }
        const lib = P.STUB_HEADERS[h];
        if (lib) { const s = STUB_SETS[lib]; s.classes.forEach(c => stubNames.classes.add(c)); s.objects.forEach(o => stubNames.objects.add(o)); Object.assign(stubNames.consts, s.consts); warnings.push({ line, msg: `${lib} does nothing in the simulation: its calls answer 0 (the sketch still works on the real board)` }); return; }
        if (h === "PinDefinitionsAndMore.h") throw new SketchError('#include "PinDefinitionsAndMore.h": that file comes with the IRremote examples and only names the pins. Leave the line out and write the pin yourself: #define IR_RECEIVE_PIN 2', line, 1);
        if (P.LATER_HEADERS[h]) throw new SketchError(`#include <${h}>: ${P.LATER_HEADERS[h]} is not in the simulation yet (it still works on the real board)`, line, 1);
        throw new SketchError(`#include <${h}>: this library is not in the simulation (it still works on the real board)`, line, 1);
      });
      // the compiler's own texts (the sketch's file, the day it was built) and a library's (its version): text
      // tokens, so they join the texts written beside them, as "START " __FILE__ does
      const TXT = { __FILE__: "sketch.ino", __DATE__: "Jan  1 2026", __TIME__: "12:00:00" };
      pp.toks.forEach(t => { if (t.t !== "id") return; const v = Object.prototype.hasOwnProperty.call(TXT, t.v) ? TXT[t.v] : typeof stubNames.consts[t.v] === "string" ? stubNames.consts[t.v] : null; if (v !== null) { t.t = "str"; t.v = v; } });
      // a library's scoped constants (AccelStepper::DRIVER): one name each, a constant like the others
      for (let i = pp.toks.length - 3; i >= 0; i--) {
        const t = pp.toks[i], name = t.t === "id" && pp.toks[i + 1].v === "::" && pp.toks[i + 2].t === "id" ? `${t.v}::${pp.toks[i + 2].v}` : "";
        if (name && stubNames.consts[name] !== undefined) { t.v = name; pp.toks.splice(i + 1, 2); }
        else if (name && stubNames.dlibs.has(t.v)) { const has = Object.keys(stubNames.consts).filter(k => k.startsWith(t.v + "::")).map(k => k.split("::")[1]); throw new SketchError(has.length ? `${name}: ${t.v} has no such name (it has ${has.join(", ")})` : `${name}: this part of ${t.v} is not in the simulation (it still works on the real board)`, t.line, t.col || 1); }
      }
      const ast = P.parse(pp.toks, { stubClasses: [...stubNames.classes, ...stubNames.dlibs.keys()], laterClasses: ["Adafruit_NeoPixel"], libClasses: [...stubNames.libs].filter(q => q !== "EEPROM"),
        needInclude: { Servo: esp ? "#include <ESP32Servo.h>" : "#include <Servo.h>", Preferences: "#include <Preferences.h>" } });
      const js = generate(ast, board, stubNames, dry, debug);
      const factory = new Function("$", js);
      res = { ok: true, errors: [], warnings, js, debug, stops: debug ? lastStops : null, names: lastNames, start: (host, opts) => makeRun(factory, board, host, Object.assign({ quiet: new Set([...stubNames.objects, ...stubNames.classes]) }, opts)) };
    } catch (e) {
      if (!(e instanceof SketchError)) throw e;
      res = { ok: false, errors: [{ line: e.line, col: e.col, msg: e.message }], warnings };
    }
    if (cache.size > 40) cache.clear();
    cache.set(key, res);
    return res;
  }

  // the names the runtime knows on this board: its functions and the methods of its library classes (for completion)
  function names(board) { const r = compile("void setup(){}\nvoid loop(){}", board); return r.ok ? r.names : { fns: [], later: [], regs: [], classes: {} }; }
  root.McuSketch = { compile, names, MODE, SketchError, format: fmt };
})(typeof window !== "undefined" ? window : globalThis);
