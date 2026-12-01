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
  const KNOWN_HEADERS = new Set(["Arduino.h", "math.h", "stdint.h", "stdlib.h", "string.h", "stdio.h", "stdbool.h", "avr/pgmspace.h", "pgmspace.h", "avr/io.h", "avr/interrupt.h", "util/delay.h", "limits.h", "ctype.h", "float.h", "inttypes.h", "HardwareSerial.h", "WString.h"]);
  const STUB_HEADERS = { "WiFi.h": "WiFi", "WiFiClient.h": "WiFi", "WebServer.h": "WiFi", "ESPmDNS.h": "WiFi", "HTTPClient.h": "WiFi", "BluetoothSerial.h": "Bluetooth", "BLEDevice.h": "Bluetooth", "SPI.h": "SPI", "ESP8266WiFi.h": "WiFi", "PubSubClient.h": "MQTT", "WiFiUdp.h": "WiFi" };
  const LATER_HEADERS = { "Servo.h": "Servo", "ESP32Servo.h": "Servo", "EEPROM.h": "EEPROM", "Preferences.h": "Preferences", "Adafruit_NeoPixel.h": "NeoPixel", "FastLED.h": "FastLED", "OneWire.h": "OneWire", "DallasTemperature.h": "DallasTemperature", "DHT.h": "DHT", "SoftwareSerial.h": "SoftwareSerial", "Keypad.h": "Keypad", "Stepper.h": "Stepper", "AccelStepper.h": "AccelStepper", "TimerOne.h": "TimerOne" };

  function preprocess(src, defines) {
    const text = stripComments(String(src || "").replace(/\r\n?/g, "\n"));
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
  const tname = t => !t ? "?" : t.k === "lib" ? t.name : t.k === "int" ? `${t.sgn ? "" : "u"}int${t.bits}` : t.k === "float" ? (t.bits === 32 ? "float" : "double") : t.k === "array" ? `${tname(t.of)}[${t.n === undefined ? "" : t.n}]` : t.k === "struct" ? t.name : t.k === "string" ? "String" : t.k === "cstr" ? "char*" : t.k === "stub" ? t.name : t.k;
  // the board's basic types (AVR: int 16 bit, double = float; ESP32: int 32 bit)
  function baseTypes(w) {
    const I = w.int, L = 32;
    return {
      "void": T.void, "bool": T.bool, "boolean": T.bool, "char": T.int(8, true), "signed char": T.int(8, true), "unsigned char": T.int(8, false), "byte": T.int(8, false),
      "short": T.int(16, true), "unsigned short": T.int(16, false), "int": T.int(I, true), "unsigned int": T.int(I, false), "unsigned": T.int(I, false), "word": T.int(I === 16 ? 16 : 16, false),
      "long": T.int(L, true), "unsigned long": T.int(L, false), "long long": T.int(64, true), "unsigned long long": T.int(64, false),
      "float": T.float(32), "double": T.float(w.dbl), "long double": T.float(w.dbl),
      "int8_t": T.int(8, true), "uint8_t": T.int(8, false), "int16_t": T.int(16, true), "uint16_t": T.int(16, false), "int32_t": T.int(32, true), "uint32_t": T.int(32, false),
      "int64_t": T.int(64, true), "uint64_t": T.int(64, false), "size_t": T.int(I === 16 ? 16 : 32, false), "String": T.string,
      "int_fast8_t": T.int(8, true), "uint_fast8_t": T.int(8, false), "int_least8_t": T.int(8, true), "uint_least8_t": T.int(8, false)
    };
  }
  const sizeOf = (t, w) => t.k === "int" ? t.bits / 8 : t.k === "bool" ? 1 : t.k === "float" ? t.bits / 8 : t.k === "array" ? (t.n || 0) * sizeOf(t.of, w) : t.k === "struct" ? t.fields.reduce((s, f) => s + sizeOf(f.type, w), 0) : t.k === "cstr" ? (w.int === 16 ? 2 : 4) : t.k === "string" ? 6 : 1;

  // ---------------------------------------------------------------------------
  // Parser: the tokens into a syntax tree
  // ---------------------------------------------------------------------------
  const TYPE_WORDS = new Set(["void", "bool", "boolean", "char", "byte", "short", "int", "long", "float", "double", "unsigned", "signed", "word", "String",
    "int8_t", "uint8_t", "int16_t", "uint16_t", "int32_t", "uint32_t", "int64_t", "uint64_t", "size_t", "int_fast8_t", "uint_fast8_t", "int_least8_t", "uint_least8_t"]);
  const QUALS = new Set(["const", "volatile", "static", "extern", "inline", "register", "constexpr", "PROGMEM", "unsigned", "signed", "struct", "enum", "auto"]);

  function parse(toks, opts) {
    let k = 0;
    const typedefs = new Map(), structs = new Map(), enums = new Set(), stubs = new Set(opts.stubClasses || []), later = new Set(opts.laterClasses || []);
    const peek = (o = 0) => toks[k + o];
    const at = (v, o = 0) => { const t = toks[k + o]; return !!t && (t.t === "op" || t.t === "id") && t.v === v; };
    const next = () => { const t = toks[k++]; if (!t) fail("the sketch ends too soon (a } or ; missing?)", toks[toks.length - 1]); return t; };
    const eat = v => { if (at(v)) { k++; return true; } return false; };
    const expect = (v, what) => { const t = toks[k]; if (!t || t.v !== v) fail(`expected "${v}"${what ? " " + what : ""}${t ? `, found "${t.v}"` : ""}`, t || toks[toks.length - 1]); k++; return t; };
    const ident = what => { const t = toks[k]; if (!t || t.t !== "id") fail(`expected ${what || "a name"}${t ? `, found "${t.v}"` : ""}`, t || toks[toks.length - 1]); k++; return t; };

    // does a type start here?
    const isTypeStart = (o = 0) => {
      const t = toks[k + o]; if (!t || t.t !== "id") return false;
      return TYPE_WORDS.has(t.v) || QUALS.has(t.v) || typedefs.has(t.v) || structs.has(t.v) || enums.has(t.v) || stubs.has(t.v) || later.has(t.v);
    };
    // type specifiers: { base: "int"|struct name|…, quals } (unsigned long, const char …)
    function typeSpec() {
      const start = peek();
      let words = [], isConst = false, isStatic = false, struct = null, en = null;
      for (;;) {
        const t = peek(); if (!t || t.t !== "id") break;
        if (t.v === "const" || t.v === "constexpr") { isConst = true; k++; continue; }
        if (t.v === "static") { isStatic = true; k++; continue; }
        if (["volatile", "extern", "inline", "register", "PROGMEM", "auto"].includes(t.v)) { k++; continue; }
        if (t.v === "struct") { k++; struct = structDef(); continue; }
        if (t.v === "enum") { k++; en = enumDef(); continue; }
        if (later.has(t.v)) fail(`${t.v} is not in the simulation yet (it comes in a later version); it still works on the real board`, t);
        if (["unsigned", "signed", "short", "long", "int", "char", "float", "double"].includes(t.v)) { words.push(t.v); k++; continue; }
        if (!words.length && !struct && !en && (TYPE_WORDS.has(t.v) || typedefs.has(t.v) || structs.has(t.v) || enums.has(t.v) || stubs.has(t.v))) { words.push(t.v); k++; if (at("::")) fail(`"${t.v}::" (C++ scopes) is not supported in the simulation`, peek()); break; }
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
      return { base, isConst, isStatic, tok: start };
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
      return { spec, ptr, ref, name: nameTok ? nameTok.v : null, tok: nameTok || spec.tok, dims };
    }

    const out = [];   // the top level's declarations, in order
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
        if (t.t === "id" && t.v === "ISR") fail("ISR() (AVR interrupt vectors) is not supported in the simulation", t);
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
          return { kind: "Cast", to: d, a: unary(), tok: t };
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
        if (t.v === "nullptr" || t.v === "NULL") return { kind: "Num", v: 0, tok: t };
        // a type used as a function: int(x), float(x), String(x), byte(x)
        if ((TYPE_WORDS.has(t.v) || typedefs.has(t.v) || stubs.has(t.v)) && at("(")) return { kind: "TypeCall", name: t.v, tok: t };
        return { kind: "Id", name: t.v, tok: t };
      }
      if (t.v === "(") { const e = expr(); expect(")", "closing the bracket"); return e; }
      if (t.v === "{") { k--; return initList(); }
      return fail(`"${t.v}" cannot start an expression`, t);
    }

    topLevel();
    return { decls: out, typedefs, structs, enums, stubs };
  }

  root.McuSketchParts = { lexLine, preprocess, parse, SketchError, T, isInt, isNum, isArith, tname, baseTypes, sizeOf, KNOWN_HEADERS, STUB_HEADERS, LATER_HEADERS };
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
    "MQTT": { objects: [], classes: ["PubSubClient"], consts: {} }
  };

  function generate(ast, board, stubNames) {
    const W = { int: board.int, dbl: board.dbl }, BT = P.baseTypes(W);
    const INT = BT.int, LONG = BT.long, ULONG = BT["unsigned long"], DBL = BT.double, FLT = BT.float, CHAR = BT.char, BOOL = T.bool, VOID = T.void, STR = T.string, CSTR = T.cstr;
    const C = +(board.cost.stmt).toPrecision(4);
    const { typedefs, structs, enums } = ast;
    const structCache = new Map();
    const scopes = [new Map()];
    const funcs = new Map();
    const globals = [], initBody = [], fnSrc = [];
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
      if (stubNames.libs.has(n)) { const L = stubNames.libs.get(n); if (L.why) fail(L.why, spec.tok); return { k: "lib", name: n }; }
      if (stubNames.classes.has(n)) return { k: "stub", name: n };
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
        if (d.ptr === 1 && t.k === "int" && t.bits === 8 && t.sgn) t = CSTR;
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
      return fail(`a ${tname(t)} cannot be printed or joined to a String`, tok);
    }
    function conv(e, to, tok) {
      const f = e.t;
      if (to.k === "void") return e.c;
      if (f.k === "void") fail("a function that returns nothing (void) is used as a value", tok);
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
          if (n.op === "!") { if (a.t.k === "serial") return { c: "0", t: BOOL, cv: 0 }; if (!isNum(a.t) && a.t.k !== "stub") fail(`"!" does not work on a ${tname(a.t)}`, n.tok); return fold({ c: `(${a.c}?0:1)`, t: BOOL }, [a], n.tok); }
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
          if (n.kind === "Pre") return { c: `(${l.c}=${res})`, t: l.t };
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
          return fail(`a ${tname(a.t)} has no elements to index`, n.tok);
        }
        case "Member": {
          const a = ex(n.a);
          if (a.t.k === "struct") {
            const f = a.t.fields.find(q => q.name === n.name); if (!f) fail(`struct ${a.t.name} has no member "${n.name}"`, n.tok);
            return { c: `${a.c}.m_${n.name}`, t: f.type, lv: a.lv !== false };
          }
          if (a.t.k === "stub") return { c: "0", t: INT };
          return fail(`a ${tname(a.t)} has no member "${n.name}" (a method needs its brackets)`, n.tok);
        }
        case "Call": return call(n);
        case "Addr": { const a = ex(n.a); if (a.t.k === "lib") return a; } fail("& (the address of a variable) is not supported in the simulation: pass the variable itself, or use a reference parameter", n.tok); break;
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
    const cond = (e, tok) => { if (e.t.k === "serial") return "1"; if (!isNum(e.t) && e.t.k !== "stub") fail(`a condition must be a number or a comparison, not a ${tname(e.t)}`, tok); return e.c; };
    function ident(n) {
      const s = lookup(n.name);
      if (s) return { c: s.ref ? `${s.js}.v` : s.js, t: s.type, lv: !s.isConst, cv: s.cval, sym: s };
      const K = board.consts;
      if (Object.prototype.hasOwnProperty.call(K, n.name)) { const v = K[n.name], t = Number.isInteger(v) ? (Math.abs(v) < 32768 ? INT : LONG) : DBL; return { c: num(v), t, cv: v }; }
      if (stubNames.consts[n.name] !== undefined) return { c: num(stubNames.consts[n.name]), t: INT, cv: stubNames.consts[n.name] };
      if (/^B[01]{1,8}$/.test(n.name)) { const v = parseInt(n.name.slice(1), 2); return { c: num(v), t: INT, cv: v }; }
      if (n.name === "Serial") return { c: "1", t: { k: "serial" } };
      if (/^Serial\d$/.test(n.name) || n.name === "SerialBT" || n.name === "ESP") return { c: "0", t: { k: "stub", name: n.name } };
      if (stubNames.libObjects.has(n.name)) return { c: `$.L.${n.name}`, t: { k: "lib", name: stubNames.libObjects.get(n.name) } };
      if (stubNames.u8g2 && root.McuLibs.isFont(n.name)) return { c: JSON.stringify(n.name), t: { k: "lib", name: "font" } };
      if (stubNames.objects.has(n.name)) return { c: "0", t: { k: "stub", name: n.name } };
      if (funcs.has(n.name) || BUILTIN[n.name]) fail(`${n.name} is a function: it needs its brackets ()`, n.tok);
      if (/^(PORT|DDR|PIN)[B-D]$|^(TCCR|OCR|TCNT|TIMSK|ADMUX|ADCSR|UCSR|EICR|EIMSK|PCICR|PCMSK)/.test(n.name)) fail(`${n.name}: direct AVR registers are not in the simulation yet (use pinMode, digitalWrite, analogWrite)`, n.tok);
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
      if (a.t.k === "stub" || b.t.k === "stub") return { c: "0", t: INT };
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
      if (n.op === "=") return { c: `(${l.c}=${conv(r, l.t, n.tok)})`, t: l.t };
      if (l.t.k === "string") { if (n.op !== "+=") fail(`"${n.op}" does not work on a String`, n.tok); return { c: `(${l.c}=${l.c}+${str(r, n.tok)})`, t: STR }; }
      const res = bin(n.op.slice(0, -1), { c: l.c, t: l.t }, r, n.tok);
      return { c: `(${l.c}=${conv(res, l.t, n.tok)})`, t: l.t };
    }

    // ---- calls ----
    const argc = (n, lo, hi) => { if (n.args.length < lo || n.args.length > (hi === undefined ? lo : hi)) fail(`${n.f.name || n.f.kind}() takes ${lo === hi || hi === undefined ? lo : `${lo} to ${hi}`} argument${lo === 1 && (hi === undefined || hi === 1) ? "" : "s"}, not ${n.args.length}`, n.tok); };
    function call(n) {
      const f = n.f;
      if (f.kind === "TypeCall") {
        const args = n.args.map(ex);
        if (stubNames.libs.has(f.name)) { specType({ base: { name: f.name }, tok: n.tok }); return { c: `$.L.make(${JSON.stringify(f.name)},[${args.map((e, i) => libArg(e, n.args[i].tok)).join(",")}])`, t: { k: "lib", name: f.name } }; }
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
            if (!a.lv) fail(`${name}(): argument ${i + 1} is a reference (&): it needs a variable`, node.tok);
            return `{get v(){return ${a.c}},set v(_x){${a.c}=_x}}`;
          }
          return conv(a, p.type, node.tok);
        });
        return { c: `(yield* ${fd.js}(${args.join(",")}))`, t: fd.ret };
      }
      if (BUILTIN[name]) return BUILTIN[name](n, n.args.map(ex));
      if (LATER_FN[name]) fail(`${name}() is not in the simulation yet (${LATER_FN[name]}); it still works on the real board`, n.tok);
      return fail(`the function ${name}() is not declared`, n.tok);
    }
    const LATER_FN = { attachInterrupt: "interrupts come in a later version", detachInterrupt: "interrupts come in a later version", pulseIn: "it comes in a later version", pulseInLong: "it comes in a later version", shiftOut: "it comes in a later version", shiftIn: "it comes in a later version",
      timerBegin: "hardware timers come in a later version", timerAttachInterrupt: "hardware timers come in a later version", touchRead: "touch pins are not simulated", hallRead: "the Hall sensor is not simulated", malloc: "dynamic memory is not supported", free: "dynamic memory is not supported", memcpy: "copy the elements in a loop", sscanf: "use atoi, atof or String.toInt()", scanf: "there is no console input" };

    // the built-in functions: (call node, generated arguments) → { c, t }
    const G = (name, n, a, types, ret, gen) => {
      argc(n, types.filter(t => !t.opt).length, types.length);
      const cs = a.map((e, i) => conv(e, types[i].t || types[i], n.args[i].tok));
      return { c: gen ? `(yield* $.${name}(${cs.join(",")}))` : `$.${name}(${cs.join(",")})`, t: ret };
    };
    const opt = t => ({ t, opt: true });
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
      analogSetAttenuation: (n, a) => G("analogSetAttenuation", n, a, [INT], VOID),
      analogSetPinAttenuation: (n, a) => G("analogSetPinAttenuation", n, a, [INT, INT], VOID),
      delay: (n, a) => G("delay", n, a, [T.float(64)], VOID, true),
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
      noInterrupts: (n, a) => { argc(n, 0); void a; return { c: "0", t: VOID }; }, interrupts: (n, a) => { argc(n, 0); void a; return { c: "0", t: VOID }; },
      cli: (n, a) => { argc(n, 0); void a; return { c: "0", t: VOID }; }, sei: (n, a) => { argc(n, 0); void a; return { c: "0", t: VOID }; },
      digitalPinToInterrupt: (n, a) => G("pinId", n, a, [INT], INT),
      random: (n, a) => G("random", n, a, [LONG, opt(LONG)], LONG), randomSeed: (n, a) => G("randomSeed", n, a, [ULONG], VOID),
      esp_random: (n, a) => G("espRandom", n, a, [], ULONG),
      map: (n, a) => G("map", n, a, [LONG, LONG, LONG, LONG, LONG], LONG),
      constrain: (n, a) => { argc(n, 3); const t = sameNum(n, a), c = a.map((e, i) => conv(e, t, n.args[i].tok)); return fold({ c: `Math.min(Math.max(${c[0]},${c[1]}),${c[2]})`, t }, a, n.tok); },
      min: (n, a) => { argc(n, 2); const t = sameNum(n, a); return fold({ c: `Math.min(${conv(a[0], t, n.tok)},${conv(a[1], t, n.tok)})`, t }, a, n.tok); },
      max: (n, a) => { argc(n, 2); const t = sameNum(n, a); return fold({ c: `Math.max(${conv(a[0], t, n.tok)},${conv(a[1], t, n.tok)})`, t }, a, n.tok); },
      abs: (n, a) => { argc(n, 1); const t = promote(sameNum(n, a)); return fold({ c: wrap(`Math.abs(${conv(a[0], t, n.tok)})`, t), t }, a, n.tok); },
      sq: (n, a) => { argc(n, 1); const t = promote(sameNum(n, a)); return bin("*", { c: conv(a[0], t, n.tok), t, cv: a[0].cv }, { c: conv(a[0], t, n.tok), t, cv: a[0].cv }, n.tok); },
      round: (n, a) => { argc(n, 1); return fold({ c: `$.round(${conv(a[0], T.float(64), n.tok)})`, t: LONG }, [], n.tok); },
      lround: (n, a) => { argc(n, 1); return { c: `$.round(${conv(a[0], T.float(64), n.tok)})`, t: LONG }; },
      sin: mathFn("Math.sin", 1), cos: mathFn("Math.cos", 1), tan: mathFn("Math.tan", 1), asin: mathFn("Math.asin", 1), acos: mathFn("Math.acos", 1), atan: mathFn("Math.atan", 1), atan2: mathFn("Math.atan2", 2),
      sqrt: mathFn("Math.sqrt", 1), pow: mathFn("Math.pow", 2), exp: mathFn("Math.exp", 1), log: mathFn("Math.log", 1), log10: mathFn("Math.log10", 1), log2: mathFn("Math.log2", 1),
      floor: mathFn("Math.floor", 1), ceil: mathFn("Math.ceil", 1), fabs: mathFn("Math.abs", 1), trunc: mathFn("Math.trunc", 1), fmod: mathFn("$.fmod", 2), cbrt: mathFn("Math.cbrt", 1), hypot: mathFn("Math.hypot", 2),
      sinf: mathFn("Math.sin", 1), cosf: mathFn("Math.cos", 1), sqrtf: mathFn("Math.sqrt", 1), powf: mathFn("Math.pow", 2), fabsf: mathFn("Math.abs", 1), expf: mathFn("Math.exp", 1), logf: mathFn("Math.log", 1), floorf: mathFn("Math.floor", 1), ceilf: mathFn("Math.ceil", 1), roundf: mathFn("Math.round", 1), tanf: mathFn("Math.tan", 1), atan2f: mathFn("Math.atan2", 2),
      radians: mathFn("$.rad", 1), degrees: mathFn("$.deg", 1),
      isnan: (n, a) => { argc(n, 1); return { c: `+Number.isNaN(${a[0].c})`, t: BOOL }; }, isinf: (n, a) => { argc(n, 1); return { c: `+(Math.abs(${a[0].c})===Infinity)`, t: BOOL }; },
      bit: (n, a) => { argc(n, 1); return bin("<<", { c: "1", t: ULONG, cv: 1 }, a[0], n.tok); }, _BV: (n, a) => { argc(n, 1); return bin("<<", { c: "1", t: INT, cv: 1 }, a[0], n.tok); },
      bitRead: (n, a) => { argc(n, 2); return bin("&", bin(">>", a[0], a[1], n.tok), { c: "1", t: INT, cv: 1 }, n.tok); },
      bitSet: (n, a) => { argc(n, 2); const l = lvArg(n, a, 0); return { c: `(${l.c}=${conv(bin("|", { c: l.c, t: l.t }, bin("<<", { c: "1", t: ULONG, cv: 1 }, a[1], n.tok), n.tok), l.t, n.tok)})`, t: l.t }; },
      bitClear: (n, a) => { argc(n, 2); const l = lvArg(n, a, 0); return { c: `(${l.c}=${conv(bin("&", { c: l.c, t: l.t }, { c: `(~(1<<${a[1].c}))`, t: LONG }, n.tok), l.t, n.tok)})`, t: l.t }; },
      bitToggle: (n, a) => { argc(n, 2); const l = lvArg(n, a, 0); return { c: `(${l.c}=${conv(bin("^", { c: l.c, t: l.t }, bin("<<", { c: "1", t: ULONG, cv: 1 }, a[1], n.tok), n.tok), l.t, n.tok)})`, t: l.t }; },
      bitWrite: (n, a) => { argc(n, 3); const l = lvArg(n, a, 0); return { c: `(${l.c}=${conv({ c: `(${cond(a[2], n.tok)}?(${l.c}|(1<<${a[1].c})):(${l.c}&~(1<<${a[1].c})))`, t: LONG }, l.t, n.tok)})`, t: l.t }; },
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
      if (e.t.k === "lib") return e.c;
      if (e.t.k === "string" || e.t.k === "array") return e.c;
      if (isText(e.t)) return `$.cs(${e.c})`;
      if (isNum(e.t)) return e.c;
      return fail(`a ${tname(e.t)} cannot be handed to a library`, tok);
    }
    // methods: Serial's, a String's, the stand-in libraries'
    function method(n) {
      const o = ex(n.f.a), m = n.f.name, a = n.args.map(ex), nm = `${tname(o.t) === "serial" ? "Serial" : tname(o.t)}.${m}`;
      const need = (lo, hi) => { if (a.length < lo || a.length > (hi === undefined ? lo : hi)) fail(`${nm}() takes ${lo === (hi === undefined ? lo : hi) ? lo : `${lo} to ${hi}`} argument${lo === 1 && (hi === undefined || hi === 1) ? "" : "s"}, not ${a.length}`, n.tok); };
      if (o.t.k === "serial") {
        switch (m) {
          case "begin": need(1, 4); return { c: `$.ser.begin(${conv(a[0], T.float(64), n.tok)})`, t: VOID };
          case "end": case "flush": case "setDebugOutput": case "setRxBufferSize": case "setTxBufferSize": return { c: "0", t: VOID };
          case "setTimeout": need(1); return { c: `$.ser.setTimeout(${conv(a[0], T.float(64), n.tok)})`, t: VOID };
          case "print": case "println": {
            need(m === "print" ? 1 : 0, 2);
            const s = a.length ? str(a[0], n.args[0].tok, a.length > 1 ? conv(a[1], INT, n.tok) : undefined) : '""';
            return { c: `$.ser.p(${s}${m === "println" ? '+"\\n"' : ""})`, t: BT.size_t };
          }
          case "write": need(1, 2); return { c: `$.ser.p(${isText(a[0].t) ? `$.cs(${a[0].c})${a.length > 1 ? `.slice(0,${a[1].c})` : ""}` : `String.fromCharCode(${conv(a[0], INT, n.tok)}&255)`})`, t: BT.size_t };
          case "printf": if (!a.length) fail("Serial.printf(format, …)", n.tok); return { c: `$.ser.p($.fmt(${text({ f: { name: "Serial.printf" }, args: n.args }, a, 0)},${fmtArgs(n, a, 1)}))`, t: BT.size_t };
          case "available": need(0); return { c: "$.ser.available()", t: INT };
          case "availableForWrite": need(0); return { c: "63", t: INT };
          case "read": need(0); return { c: "$.ser.read()", t: INT };
          case "peek": need(0); return { c: "$.ser.peek()", t: INT };
          case "readString": need(0); return { c: "(yield* $.ser.readString())", t: STR };
          case "readStringUntil": need(1); return { c: `(yield* $.ser.readString(${conv(a[0], INT, n.tok)}))`, t: STR };
          case "parseInt": need(0); return { c: "(yield* $.ser.parseInt())", t: LONG };
          case "parseFloat": need(0); return { c: "Math.fround(yield* $.ser.parseFloat())", t: FLT };
        }
        return fail(`Serial.${m}() is not in the simulation`, n.tok);
      }
      if (o.t.k === "lib") {
        const cls = stubNames.libs.get(o.t.name), spec = cls && root.McuLibs.methodOf(cls, m), on = o.t.name;
        if (!spec) fail(`${on}.${m}() is not in the simulation`, n.tok);
        if (a.length < spec.lo || a.length > spec.hi) fail(`${on}.${m}() takes ${spec.lo === spec.hi ? spec.lo : `${spec.lo} to ${spec.hi}`} argument${spec.hi === 1 ? "" : "s"}, not ${a.length}`, n.tok);
        const rt = spec.ret === "void" ? VOID : spec.ret === "bool" ? BOOL : BT[spec.ret] || INT;
        if (m === "print" || m === "println") {
          const s = a.length ? str(a[0], n.args[0].tok, a.length > 1 ? conv(a[1], INT, n.tok) : undefined) : '""';
          return { c: `(yield* ${o.c}.${m}(${s}))`, t: rt };
        }
        if (m === "printf") return { c: `(yield* ${o.c}.print($.fmt(${text({ f: { name: on + ".printf" }, args: n.args }, a, 0)},${fmtArgs(n, a, 1)})))`, t: rt };
        if (m === "write" && a.length === 1 && isText(a[0].t)) return { c: `(yield* ${o.c}.print($.cs(${a[0].c})))`, t: rt };
        return { c: `(yield* ${o.c}.${m}(${a.map((e, i) => libArg(e, n.args[i].tok)).join(",")}))`, t: rt };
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
        const L = stubNames.libs.get(t.name);
        if (!init || init.kind === "Ctor") return `$.L.make(${JSON.stringify(t.name)},[${(init ? init.args : []).map(q => libArg(ex(q), q.tok)).join(",")}])`;
        if (L && init.kind === "List") fail(`${t.name} starts from its constructor: ${t.name} name(…);`, tok);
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
        const a = ex(v.init); if (!a.lv) fail("a reference (&) needs a variable to refer to", d.tok);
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
      if (hoist) { globals.push(js); initBody.push(`$.l=${d.tok.line};${js}=${code};`); }
      else lines.push(`let ${js}=${code};`);
    }

    // ---- statements ----
    const tick = n => `$.l=${n.tok.line};$.t+=${C};`;
    const CHECK = "if($.t>$.lim)yield;";
    function st(n, L) {
      switch (n.kind) {
        case "Empty": return;
        case "Block": scopes.push(new Map()); L.push("{"); n.body.forEach(q => st(q, L)); L.push("}"); scopes.pop(); return;
        case "Vars": L.push(`$.l=${n.tok.line};`); n.decls.forEach(v => declVar(v, false, L)); return;
        case "Expr": L.push(`${tick(n)}${ex(n.e).c};`); return;
        case "If": {
          L.push(`${tick(n)}if(${cond(ex(n.c), n.tok)}){`); scopes.push(new Map()); st(n.a, L); scopes.pop(); L.push("}");
          if (n.b) { L.push("else{"); scopes.push(new Map()); st(n.b, L); scopes.pop(); L.push("}"); }
          return;
        }
        case "While": L.push(`$.l=${n.tok.line};while(${cond(ex(n.c), n.tok)}){${CHECK}$.t+=${C};`); scopes.push(new Map()); st(n.body, L); scopes.pop(); L.push("}"); return;
        case "Do": { L.push(`do{${CHECK}$.t+=${C};`); scopes.push(new Map()); st(n.body, L); scopes.pop(); L.push(`}while(${cond(ex(n.c), n.tok)});`); return; }
        case "For": {
          scopes.push(new Map()); L.push("{");
          if (n.init) st(n.init, L);
          L.push(`for(;${n.c ? cond(ex(n.c), n.tok) : "1"};${n.step ? ex(n.step).c : ""}){${CHECK}$.t+=${C};`);
          scopes.push(new Map()); st(n.body, L); scopes.pop();
          L.push("}}"); scopes.pop(); return;
        }
        case "Switch": {
          const d = ex(n.d); if (!isInt(d.t)) fail("switch needs an integer", n.tok);
          L.push(`${tick(n)}switch(${d.c}){`);
          const seen = new Set();
          n.cases.forEach(cs => {
            if (cs.test) { const v = constInt(cs.test, "a case"); if (seen.has(v)) fail(`case ${v} appears twice`, cs.test.tok); seen.add(v); L.push(`case ${v}:`); }
            else L.push("default:");
            if (cs.body.length) { scopes.push(new Map()); L.push("{"); cs.body.forEach(q => st(q, L)); L.push("}"); scopes.pop(); }
          });
          L.push("}"); return;
        }
        case "Break": L.push("break;"); return;
        case "Continue": L.push("continue;"); return;
        case "Return": {
          if (n.e) { if (fn.ret.k === "void") fail(`${fn.name}() is void: it cannot return a value`, n.tok); L.push(`${tick(n)}return ${conv(ex(n.e), fn.ret, n.tok)};`); }
          else L.push("return;");
          return;
        }
      }
      fail(`this statement (${n.kind}) is not supported`, n.tok);
    }

    // ---- the top level: enums, function signatures, then the globals and bodies in order ----
    ast.decls.forEach(d => {
      if (d.kind !== "Func" && d.kind !== "Proto") return;
      const name = d.decl.name, list = funcs.get(name) || [];
      if (BUILTIN[name] || board.consts[name] !== undefined) fail(`${name} is one of Arduino's own names`, d.tok);
      let fd = list.find(q => q.params.length === d.params.length);
      if (fd && d.kind === "Func" && fd.defined) fail(`${name}() is defined twice`, d.tok);
      if (!fd) { fd = { name, js: `f_${name}${list.length ? "_" + list.length : ""}`, node: null, params: d.params }; list.push(fd); funcs.set(name, list); }
      if (d.kind === "Func") { fd.defined = true; fd.node = d; }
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
        fnSrc.push(`function* ${fd.js}(${fd.params.map(p => `v_${p.name}`).join(",")}){${fn.temps.length ? `let ${fn.temps.join(",")};` : ""}\n${L.join("\n")}\n${fd.ret.k === "void" ? "" : "return 0;"}}`);
        fn = null;
      }
    });
    funcs.forEach((list, name) => list.forEach(fd => { if (!fd.defined) fd.undefinedProto = name; }));
    const need = name => { const l = funcs.get(name), fd = l && l.find(q => q.defined && q.params.length === 0); if (!fd) fail(`the sketch needs a ${name}() function: void ${name}() { … }`, { line: 1, col: 1 }); return fd.js; };
    const setup = need("setup"), loop = need("loop");
    // a prototype without a body, called: found when run; say so now
    funcs.forEach((list, name) => list.forEach(fd => { if (!fd.defined) fnSrc.push(`function* ${fd.js}(){throw $.err(${JSON.stringify(`${name}() is declared but has no body`)});}`); }));
    return `"use strict";\n${globals.length ? `let ${globals.join(",")};\n` : ""}function* __init(){\n${initBody.join("\n")}\n}\n${fnSrc.join("\n")}\nreturn{init:__init,setup:${setup},loop:${loop}};`;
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
    const K = board.cost, avr = board.arch === "avr";
    const $ = { t: 0, simT: 0, lim: 0, l: 0, act: false, loops: 0, host };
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
    const ser = $.ser = { baud: 0, out: [], size: 0, inbuf: "", timeout: 1 };
    ser.begin = baud => { ser.baud = baud; $.t += K.call; };
    ser.setTimeout = ms => { ser.timeout = ms / 1000; };
    ser.p = s => {
      if (!ser.baud) { warn("Serial.print before Serial.begin(): nothing is sent"); return 0; }
      $.t += K.serChar * s.length;
      if (ser.size > 400000) { if (!ser.cut) { ser.cut = true; warn("the serial log is full: later output is left out"); } return s.length; }
      ser.size += s.length;
      const last = ser.out[ser.out.length - 1];
      if (last && !last.s.endsWith("\n") && last.s.length < 2000) last.s += s; else ser.out.push({ t: $.t, s });
      return s.length;
    };
    ser.available = () => { $.t += K.call; return ser.inbuf.length; };
    ser.read = () => { $.t += K.call; if (!ser.inbuf.length) return -1; const c = ser.inbuf.charCodeAt(0); ser.inbuf = ser.inbuf.slice(1); return c; };
    ser.peek = () => (ser.inbuf.length ? ser.inbuf.charCodeAt(0) : -1);
    ser.readString = function* (until) {
      if (!ser.inbuf.length) { $.t += ser.timeout; yield; }
      let s = ser.inbuf; if (until !== undefined) { const i = s.indexOf(String.fromCharCode(until)); if (i >= 0) { ser.inbuf = s.slice(i + 1); return s.slice(0, i); } }
      ser.inbuf = ""; return s;
    };
    ser.parseInt = function* () { if (!/\d/.test(ser.inbuf)) { $.t += ser.timeout; yield; } const m = /[-+]?\d+/.exec(ser.inbuf); if (!m) { ser.inbuf = ""; return 0; } ser.inbuf = ser.inbuf.slice(m.index + m[0].length); return parseInt(m[0], 10) | 0; };
    ser.parseFloat = function* () { if (!/\d/.test(ser.inbuf)) { $.t += ser.timeout; yield; } const m = /[-+]?\d*\.?\d+/.exec(ser.inbuf); if (!m) { ser.inbuf = ""; return 0; } ser.inbuf = ser.inbuf.slice(m.index + m[0].length); return parseFloat(m[0]); };

    // pins
    const pin = p => { const k = board.pinOf(p); if (k === null) throw err((board.why && board.why(p)) || `pin ${p} does not exist on the ${board.name}`); return k; };
    const lastRead = new Map();
    const seen = (k, v) => { if (lastRead.get(k) !== v) { lastRead.set(k, v); $.act = true; } };
    const modes = new Map();
    $.pinId = p => p;
    $.pinMode = function* (p, m) {
      const k = pin(p); $.t += K.pinMode; if ($.t > $.simT) yield;
      if (!board.canOutput(k) && m === MODE.OUTPUT) throw err(`${board.pinName(k)} is an input-only pin: it cannot be an OUTPUT`);
      if (!board.canPull(k, m)) warn(`${board.pinName(k)} has no internal ${m === MODE.INPUT_PULLDOWN ? "pull-down" : "pull-up"}: the pin floats unless the circuit pulls it`);
      modes.set(k, m); host.mode(k, m); $.act = true;
    };
    $.digitalWrite = function* (p, v) {
      const k = pin(p); $.t += K.digitalWrite; if ($.t > $.simT) yield;
      const m = modes.get(k);
      // on an AVR, writing an input pin switches its pull-up; elsewhere it is remembered for when the pin becomes an output
      if (m === undefined || m === MODE.INPUT || m === MODE.INPUT_PULLUP) { if (m === undefined) warn(`digitalWrite(${board.pinName(k)}) without pinMode(${board.pinName(k)}, OUTPUT): the pin stays an input${avr ? ", only its pull-up switches" : ""}`); if (avr) { modes.set(k, v ? MODE.INPUT_PULLUP : MODE.INPUT); host.mode(k, v ? MODE.INPUT_PULLUP : MODE.INPUT); } host.latch(k, v ? 1 : 0); }
      else host.write(k, v ? 1 : 0);
      $.act = true;
    };
    $.digitalRead = p => { const k = pin(p); $.t += K.digitalRead; const v = host.read(k); seen(k, v); return v; };
    // the analogue inputs
    let aref = 0, adcBits = board.adcBits, atten = 3;
    const pinAtten = new Map();
    const ATT = [[0.075, 1.07], [0.08, 1.4], [0.1, 1.95], [0.13, 3.15]];   // ESP32: zero and full scale by attenuation (0, 2.5, 6, 11 dB), typical
    $.analogReference = m => { aref = m; };
    $.analogReadResolution = b => { if (avr) throw err("analogReadResolution() is not on this board (its ADC is 10 bit)"); adcBits = Math.max(1, Math.min(16, b | 0)); };
    $.analogSetAttenuation = a => { atten = Math.max(0, Math.min(3, a | 0)); };
    $.analogSetPinAttenuation = (p, a) => { pinAtten.set(pin(p), Math.max(0, Math.min(3, a | 0))); };
    const adcPin = p => { const k = board.adcPin(p); if (k === null) throw err(`pin ${p} is not an analogue input on the ${board.name}`); return k; };
    $.analogRead = function* (p) {
      const k = adcPin(p); if ($.t > $.simT) yield;
      const v = host.volts(k); $.t += K.analogRead;
      let n;
      if (avr) { const ref = aref === 3 ? 1.1 : aref === 0 ? host.aref() : host.vcc(); n = ref > 0.05 ? Math.max(0, Math.min(1023, Math.floor(v / ref * 1024))) : 0; }
      else { const [z, fs] = ATT[pinAtten.has(k) ? pinAtten.get(k) : atten], raw = Math.max(0, Math.min(4095, Math.round((v - z) / (fs - z) * 4095))); n = adcBits >= 12 ? raw * Math.pow(2, adcBits - 12) : raw >> (12 - adcBits); }
      seen("a" + k, n); return n;
    };
    $.analogReadMilliVolts = function* (p) {
      const k = adcPin(p); if ($.t > $.simT) yield;
      const v = host.volts(k); $.t += K.analogRead;
      const [z, fs] = avr ? [0, host.vcc()] : ATT[pinAtten.has(k) ? pinAtten.get(k) : atten], mv = Math.round(Math.max(z, Math.min(fs, v)) * 1000);
      seen("a" + k, mv); return mv;
    };
    // PWM
    let awBits = 8, awFreq = board.pwmFreq || 1000;
    $.analogWriteResolution = (a, b) => { if (avr) throw err("analogWriteResolution() is not on this board (its PWM is 8 bit)"); awBits = Math.max(1, Math.min(16, (b === undefined ? a : b) | 0)); };
    $.analogWriteFrequency = (a, b) => { if (avr) throw err("analogWriteFrequency() is not on this board"); awFreq = Math.max(1, b === undefined ? a : b); };
    $.analogWrite = function* (p, v) {
      const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it has no PWM`);
      modes.set(k, MODE.OUTPUT); $.act = true;
      if (avr) {
        const w = board.pwm[k];
        if (!w) { host.mode(k, MODE.OUTPUT); host.write(k, v >= 128 ? 1 : 0); warn(`${board.pinName(k)} has no PWM: analogWrite() switches it fully on (128 and up) or off`); return; }
        if (v <= 0) { host.mode(k, MODE.OUTPUT); host.write(k, 0); return; }
        if (v >= 255) { host.mode(k, MODE.OUTPUT); host.write(k, 1); return; }
        host.pwm(k, w.f, w.fast ? (v + 1) / 256 : v / 255); return;
      }
      const max = Math.pow(2, awBits) - 1;
      host.pwm(k, awFreq, v <= 0 ? 0 : v >= max ? 1 : v / (max + 1));
    };
    $.tone = function* (p, f, dur) {
      const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      modes.set(k, MODE.OUTPUT); $.act = true;
      if (!(f > 0)) { host.mode(k, MODE.OUTPUT); host.write(k, 0); return; }
      host.pwm(k, f, 0.5, dur > 0 ? $.simT + dur / 1000 : undefined);
    };
    $.noTone = function* (p) { const k = pin(p); $.t += K.digitalWrite; if ($.t > $.simT) yield; host.mode(k, MODE.OUTPUT); host.write(k, 0); $.act = true; };
    // ESP32 LEDC: by pin (core 3) or by channel (core 2: ledcSetup + ledcAttachPin)
    const ledPin = new Map(), ledCh = new Map();
    const notEsp = name => { if (avr) throw err(`${name}() is an ESP32 function: this board has analogWrite()`); };
    const ledSet = (k, c) => { const max = Math.pow(2, c.res); host.pwm(k, c.f, c.duty <= 0 ? 0 : c.duty >= max - 1 && max > 2 ? 1 : c.duty / max); };
    $.ledcAttach = function* (p, f, res, ch) {
      notEsp("ledcAttach"); const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it has no PWM`);
      if (!(f > 0) || !(res >= 1 && res <= 20)) throw err(`ledcAttach(${p}, ${f}, ${res}): the frequency or the resolution is out of range`);
      void ch; const c = { f, res: res | 0, duty: 0 }; ledPin.set(k, c); modes.set(k, MODE.OUTPUT); ledSet(k, c); $.act = true; return 1;
    };
    $.ledcSetup = (ch, f, res) => { notEsp("ledcSetup"); ledCh.set(ch, { f, res: res | 0, duty: 0, pins: [] }); return f; };
    $.ledcAttachPin = function* (p, ch) {
      notEsp("ledcAttachPin"); const k = pin(p), c = ledCh.get(ch); $.t += K.analogWrite; if ($.t > $.simT) yield;
      if (!c) throw err(`ledcAttachPin(${p}, ${ch}): channel ${ch} has no ledcSetup()`);
      if (!board.canOutput(k)) throw err(`${board.pinName(k)} is an input-only pin: it has no PWM`);
      c.pins.push(k); modes.set(k, MODE.OUTPUT); ledSet(k, c); $.act = true;
    };
    $.ledcWrite = function* (x, duty) {
      notEsp("ledcWrite"); $.t += K.analogWrite; if ($.t > $.simT) yield; $.act = true;
      if (ledCh.size && ledCh.has(x)) { const c = ledCh.get(x); c.duty = duty; c.pins.forEach(k => ledSet(k, c)); return 1; }
      const k = pin(x), c = ledPin.get(k); if (!c) throw err(`ledcWrite(${x}, …): pin ${x} has no ledcAttach()`);
      c.duty = duty; ledSet(k, c); return 1;
    };
    $.ledcWriteTone = function* (x, f) {
      notEsp("ledcWriteTone"); $.t += K.analogWrite; if ($.t > $.simT) yield; $.act = true;
      const viaCh = ledCh.size && ledCh.has(x), c = viaCh ? ledCh.get(x) : ledPin.get(pin(x)); if (!c) throw err(`ledcWriteTone(${x}, …): nothing is attached`);
      c.f = f > 0 ? f : c.f; c.duty = f > 0 ? Math.pow(2, c.res) / 2 : 0; (viaCh ? c.pins : [pin(x)]).forEach(k => ledSet(k, c)); return f;
    };
    $.ledcRead = x => { const c = ledCh.size && ledCh.has(x) ? ledCh.get(x) : ledPin.get(pin(x)); return c ? c.duty : 0; };
    $.ledcDetach = function* (p) { notEsp("ledcDetach"); const k = pin(p); if ($.t > $.simT) yield; ledPin.delete(k); host.mode(k, MODE.INPUT); modes.set(k, MODE.INPUT); $.act = true; return 1; };
    $.dacWrite = function* (p, v) {
      const k = pin(p); $.t += K.analogWrite; if ($.t > $.simT) yield;
      if (!board.dac || !board.dac.includes(k)) throw err(`${board.pinName(k)} has no DAC${board.dac && board.dac.length ? ` (the DAC pins are ${board.dac.map(q => board.pinName(q)).join(" and ")})` : " (this board has none)"}`);
      modes.set(k, MODE.OUTPUT); host.dac(k, Math.max(0, Math.min(255, v | 0)) / 255); $.act = true;
    };
    // the display libraries' objects (mcu-libs.js)
    $.L = root.McuLibs ? root.McuLibs.runtime({ $, host, board, K, pin, warn, err }) : null;
    $.dacDisable = function* (p) { const k = pin(p); if ($.t > $.simT) yield; host.mode(k, MODE.INPUT); modes.set(k, MODE.INPUT); $.act = true; };
    // time
    $.delay = function* (ms) { $.t += K.call; if (ms > 0) { $.t += ms / 1000; $.slept = true; yield; } };
    $.delayMicroseconds = function* (us) { if (us > 0) $.t += us * 1e-6; if ($.t > $.lim) yield; };
    $.yieldNow = function* () { if ($.t > $.lim) yield; };
    $.millis = () => { $.t += K.call; return Math.floor($.t * 1000) >>> 0; };
    $.micros = () => { $.t += K.call; return (avr ? Math.floor($.t * 250000) * 4 : Math.floor($.t * 1e6)) >>> 0; };
    // numbers
    let seed = 1;
    const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) % 2147483648; };
    $.random = (a, b) => { $.t += K.call * 4; if (b === undefined) { b = a; a = 0; } return b <= a ? a : a + rnd() % (b - a); };
    $.randomSeed = s => { seed = (s >>> 0) || 1; };
    $.espRandom = () => (rnd() * 2 + (rnd() & 1)) >>> 0;
    $.map = (x, a, b, c, d) => { if (b === a) throw err("map(): the input range is zero wide (division by zero)"); return (Math.trunc(Math.imul(x - a, d - c) / (b - a)) + c) | 0; };

    const P = factory($);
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
        if (run.error) return Infinity;
        $.simT = simT; if ($.t < simT) $.t = simT;
        $.lim = simT + quantum; $.act = false;
        try { main.next(); } catch (e) {
          if (!(e instanceof SketchError) && !(e instanceof RangeError)) throw e;
          run.error = { line: e.line || $.l, msg: e instanceof RangeError ? "the sketch calls itself without end (too deep a recursion)" : e.message };
          return Infinity;
        }
        return $.t;
      },
      get line() { return $.l; }, get loops() { return $.loops; }, get active() { return $.act; },
      input(text) { ser.inbuf += text; }
    };
    return run;
  }

  // compile(code, board): board from mcu-boards.js (its widths, constants, costs and pins)
  const cache = new Map();
  function compile(code, board) {
    const key = board.id + "\n" + code, hit = cache.get(key);
    if (hit) return hit;
    const warnings = [];
    let res;
    try {
      const pp = P.preprocess(code, board.defines);
      const stubNames = { classes: new Set(), objects: new Set(), consts: {}, used: new Set(), libs: new Map(), libObjects: new Map(), u8g2: false };
      // the display libraries this simulation runs (mcu-libs.js)
      const LH = root.McuLibs ? root.McuLibs.HEADERS : {}, libHeaders = pp.headers.filter(({ h }) => LH[h]).map(({ h }) => h);
      if (libHeaders.length) {
        const ids = []; pp.toks.forEach(t => { if (t.t === "id" && /^U8G2_/.test(t.v)) ids.push(t.v); });
        const D = root.McuLibs.declare(libHeaders, ids);
        D.classes.forEach((c, name) => stubNames.libs.set(name, c));
        D.objects.forEach((c, name) => stubNames.libObjects.set(name, c));
        Object.assign(stubNames.consts, D.consts); stubNames.u8g2 = D.u8g2;
      }
      pp.headers.forEach(({ h, line }) => {
        if (P.KNOWN_HEADERS.has(h) || LH[h]) return;
        // SPI.h beside a display library: only included, it needs no warning
        if (h === "SPI.h" && libHeaders.length) { STUB_SETS.SPI.classes.forEach(c => stubNames.classes.add(c)); STUB_SETS.SPI.objects.forEach(o => stubNames.objects.add(o)); Object.assign(stubNames.consts, STUB_SETS.SPI.consts); return; }
        const lib = P.STUB_HEADERS[h];
        if (lib) { const s = STUB_SETS[lib]; s.classes.forEach(c => stubNames.classes.add(c)); s.objects.forEach(o => stubNames.objects.add(o)); Object.assign(stubNames.consts, s.consts); warnings.push({ line, msg: `${lib} does nothing in the simulation: its calls answer 0 (the sketch still works on the real board)` }); return; }
        if (P.LATER_HEADERS[h]) throw new SketchError(`#include <${h}>: ${P.LATER_HEADERS[h]} is not in the simulation yet (it still works on the real board)`, line, 1);
        throw new SketchError(`#include <${h}>: this library is not in the simulation (it still works on the real board)`, line, 1);
      });
      const ast = P.parse(pp.toks, { stubClasses: [...stubNames.classes, ...stubNames.libs.keys()], laterClasses: ["Servo", "Preferences", "SoftwareSerial", "Adafruit_NeoPixel", "Stepper"] });
      const js = generate(ast, board, stubNames);
      const factory = new Function("$", js);
      res = { ok: true, errors: [], warnings, js, start: (host, opts) => makeRun(factory, board, host, Object.assign({ quiet: new Set([...stubNames.objects, ...stubNames.classes]) }, opts)) };
    } catch (e) {
      if (!(e instanceof SketchError)) throw e;
      res = { ok: false, errors: [{ line: e.line, col: e.col, msg: e.message }], warnings };
    }
    if (cache.size > 40) cache.clear();
    cache.set(key, res);
    return res;
  }

  root.McuSketch = { compile, MODE, SketchError, format: fmt };
})(typeof window !== "undefined" ? window : globalThis);
