/* Building a sketch for a real AVR board with avr-gcc (the files in avr/, made by scripts/avr-toolchain.mjs).

     McuBuild.targetOf(boardId)        the avr/ target of a board on the sheet, or null (no build for it)
     McuBuild.prepare(code)            the sketch as the C++ the compiler gets: Arduino.h in front and a prototype
                                       for every function, as the Arduino IDE adds them; line numbers kept
     McuBuild.build({ code, target, manifest, env, onStep })
                                       → { ok, hex, flash, ram, flashMax, ramMax, errors: [{ line, col, kind, text }], log }
     McuBuild.unpack(bytes)            a .pack of avr/ as { path: Uint8Array }
     McuBuild.sizes(elf)               { flash, ram } from the linked program's section table

   env is what runs the tools and fetches the packs: env.pack(name) → bytes, env.run(tool, args, files, out) →
   { out, log, code }. The worker (mcu-build-worker.js) and the tests each give their own; no DOM in here. */
(function (root) {
  "use strict";

  // boards of the sheet (mcu-boards.js ids) → targets of avr/manifest.json
  const TARGET = { uno: "uno", nano: "nano", promini5: "pro16", promini3: "pro8", atmega328p: "uno", atmega328p8: "pro8", mega: "mega", leonardo: "leonardo", micro: "micro", attiny85: "tiny8", attiny85_1: "tiny1" };
  const targetOf = id => TARGET[id] || null;

  // the code with comments, strings and character constants blanked (same length, line breaks kept)
  function blank(code) {
    const out = code.split(""); let i = 0; const n = code.length;
    const wipe = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== "\n") out[k] = " "; };
    while (i < n) {
      const c = code[i], d = code[i + 1];
      if (c === "/" && d === "/") { let j = i; while (j < n && code[j] !== "\n") j++; wipe(i, j); i = j; }
      else if (c === "/" && d === "*") { let j = code.indexOf("*/", i + 2); j = j < 0 ? n : j + 2; wipe(i, j); i = j; }
      else if (c === "R" && d === "\"") { const m = /^R"([^()\\\s]{0,16})\(/.exec(code.slice(i, i + 20)); if (m) { let j = code.indexOf(")" + m[1] + "\"", i); j = j < 0 ? n : j + m[1].length + 2; wipe(i + 2, j - 1); i = j; } else i++; }
      else if (c === "\"" || c === "'") { let j = i + 1; while (j < n && code[j] !== c && code[j] !== "\n") j += code[j] === "\\" ? 2 : 1; wipe(i + 1, Math.min(j, n)); i = j + 1; }
      else i++;
    }
    return out.join("");
  }

  const NOT_FN = /^(?:if|else|for|while|do|switch|return|struct|class|union|enum|namespace|typedef|template|using|extern|case|catch|try)\b/;
  /* The functions defined at the top level of the sketch: [{ name, proto, at (offset of the definition's line) }].
     A definition is a head "type name(parameters)" followed by "{" outside every brace; members (A::b), operators,
     templates and initialisers are left alone, as the IDE leaves them. */
  function functions(code) {
    const b = blank(code), out = []; let depth = 0, head = 0, i = 0; const n = b.length;
    while (i < n) {
      const c = b[i];
      if (c === "#" && /^[ \t]*$/.test(b.slice(b.lastIndexOf("\n", i - 1) + 1, i))) {            // a preprocessor line, with its continuations
        let j = i; for (;;) { let e = b.indexOf("\n", j); if (e < 0) e = n; if (code[e - 1] === "\\" || code[e - 2] === "\\" && code[e - 1] === "\r") j = e + 1; else { j = e; break; } if (j >= n) break; }
        i = j; if (!depth) head = i; continue;
      }
      if (c === "{") {
        if (!depth) {
          const h = b.slice(head, i), t = h.trim();
          const m = /^([\w\s*&:<>,[\]]*?[\w*&>\]])\s*\b([A-Za-z_]\w*)\s*\(([\s\S]*)\)\s*$/.exec(t);
          if (m && !NOT_FN.test(t) && !/\boperator\b|=/.test(m[1]) && !/::\s*$/.test(m[1]) && !NOT_FN.test(m[2]) && !/^(?:else|do)$/.test(m[1].trim())) {
            const start = head + (h.length - h.trimStart().length), raw = code.slice(start, start + t.length);
            // default values belong to one declaration only: the prototype keeps none
            const open = raw.indexOf("(", raw.search(new RegExp("\\b" + m[2] + "\\s*\\("))), params = raw.slice(open + 1, raw.lastIndexOf(")"));
            out.push({ name: m[2], at: b.lastIndexOf("\n", start) + 1, proto: raw.slice(0, open + 1).replace(/\s+/g, " ") + stripDefaults(params) + ");" });
          }
        }
        depth++;
      } else if (c === "}") { depth = Math.max(0, depth - 1); if (!depth) head = i + 1; }
      else if (c === ";" && !depth) head = i + 1;
      i++;
    }
    return out;
  }
  function stripDefaults(params) {
    const parts = []; let d = 0, cur = "";
    for (const ch of params) { if (ch === "(" || ch === "<" || ch === "[") d++; else if (ch === ")" || ch === ">" || ch === "]") d--; if (ch === "," && !d) { parts.push(cur); cur = ""; } else cur += ch; }
    parts.push(cur);
    return parts.map(p => p.replace(/\s*=[\s\S]*$/, "").replace(/\s+/g, " ").trim()).join(", ");
  }

  // the sketch as C++: errors keep the sketch's own line numbers through #line
  function prepare(code) {
    const src = String(code || "").replace(/\r\n?/g, "\n"), fns = functions(src);
    const head = "#include <Arduino.h>\n#line 1 \"sketch.ino\"\n";
    if (!fns.length) return { cpp: head + src + "\n", functions: [] };
    const at = fns[0].at, line = src.slice(0, at).split("\n").length;
    return { cpp: head + src.slice(0, at) + fns.map(f => f.proto).join(" ") + `\n#line ${line} "sketch.ino"\n` + src.slice(at) + "\n", functions: fns.map(f => f.name) };
  }

  // the headers a sketch includes, by name: ["Wire.h", "Servo.h"]
  function includes(code) {
    const out = [], re = /^[ \t]*#[ \t]*include[ \t]*[<"]([^>"]+)[>"]/gm, b = String(code || ""); let m;
    while ((m = re.exec(b))) if (!out.includes(m[1])) out.push(m[1]);
    return out;
  }

  function unpack(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (String.fromCharCode(u[0], u[1], u[2], u[3]) !== "AVRP") throw new Error("not a pack of the AVR toolchain");
    const len = new DataView(u.buffer, u.byteOffset + 4, 4).getUint32(0, true), idx = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + len))), files = {};
    for (const e of idx) files[e.p] = u.subarray(8 + len + e.o, 8 + len + e.o + e.n);
    return files;
  }

  // program and data sizes from the ELF's section headers, as avr-size counts them
  function sizes(elf) {
    const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), shoff = v.getUint32(32, true), shentsize = v.getUint16(46, true), shnum = v.getUint16(48, true), strndx = v.getUint16(50, true);
    const sec = i => { const o = shoff + i * shentsize; return { name: v.getUint32(o, true), type: v.getUint32(o + 4, true), flags: v.getUint32(o + 8, true), off: v.getUint32(o + 16, true), size: v.getUint32(o + 20, true) }; };
    const str = sec(strndx), nameAt = o => { let s = ""; for (let k = str.off + o; elf[k]; k++) s += String.fromCharCode(elf[k]); return s; };
    let text = 0, data = 0, bss = 0;
    for (let i = 0; i < shnum; i++) {
      const s = sec(i), n = nameAt(s.name);
      if (n === ".text" || n === ".bootloader") text += s.size; else if (n === ".data") data += s.size; else if (n === ".bss" || n === ".noinit") bss += s.size;
    }
    return { flash: text + data, ram: data + bss };
  }

  // where the linked program has its functions: { name: address in the flash } for the names asked (-1: not there)
  // loop, setup and delay for the run; the core's pin functions for the pin planner (mcu-avr.js uses())
  const SYMS = ["loop", "setup", "delay", "pinMode", "digitalWrite", "digitalRead", "analogWrite", "_Z4tonehjm", "_ZN5Servo6attachEi", "_ZN5Servo6attachEiii"];
  function symbols(elf, names) {
    const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), shoff = v.getUint32(32, true), shentsize = v.getUint16(46, true), shnum = v.getUint16(48, true), out = {};
    names.forEach(n => { out[n] = -1; });
    for (let i = 0; i < shnum; i++) {
      const o = shoff + i * shentsize; if (v.getUint32(o + 4, true) !== 2) continue;                  // the symbol table
      const off = v.getUint32(o + 16, true), size = v.getUint32(o + 20, true), str = v.getUint32(shoff + v.getUint32(o + 24, true) * shentsize + 16, true);
      for (let k = off; k + 16 <= off + size; k += 16) {
        if ((elf[k + 12] & 15) !== 2) continue;                                                       // functions only
        let s = ""; for (let c = str + v.getUint32(k, true); elf[c]; c++) s += String.fromCharCode(elf[c]);
        if (out[s] === -1) out[s] = v.getUint32(k + 4, true);
      }
    }
    return out;
  }

  // ---- the debugger's map of the program, from the stabs the compiler writes with -g (the linker has put the final
  // addresses in): where each line of the sketch starts in the flash, the functions with their variables, the
  // globals, and how each variable's bytes read. The program's bytes are the same with and without -g.
  //   { lines: [address, line, …] by address (line 0: code from another file),
  //     funcs: [{ n, a, e, l, vars: [{ n, k: "r" register | "y" stack (Y + at) | "m" memory, at, t, lo, hi }] }],
  //     globals: [{ n, at, t }] }
  //   t, how a variable reads: ["i", name, bytes, unsigned] ["f", name, bytes] ["b", name] ["c", name] ["p", name]
  //     ["e", name, bytes, { value: name }] ["a", length, of] ["o", name, bytes, [[field, offset, t]…]] ["S", "String"]
  //     ["x", name, bytes]
  function debugInfo(elf) {
    const v = new DataView(elf.buffer, elf.byteOffset, elf.byteLength), shoff = v.getUint32(32, true), shentsize = v.getUint16(46, true), shnum = v.getUint16(48, true), strndx = v.getUint16(50, true);
    const sec = i => { const o = shoff + i * shentsize; return { name: v.getUint32(o, true), type: v.getUint32(o + 4, true), off: v.getUint32(o + 16, true), size: v.getUint32(o + 20, true), link: v.getUint32(o + 24, true) }; };
    const cstr = at => { let e = at; while (elf[e]) e++; return new TextDecoder().decode(elf.subarray(at, e)); };
    const shstr = sec(strndx); let stab = null, stabstr = null; const objs = new Map(), marks = new Map();
    for (let i = 0; i < shnum; i++) {
      const x = sec(i), n = cstr(shstr.off + x.name);
      if (n === ".stab") stab = x; else if (n === ".stabstr") stabstr = x;
      else if (x.type === 2) {
        const str = sec(x.link).off;
        for (let k = x.off; k + 16 <= x.off + x.size; k += 16) {
          if ((elf[k + 12] & 15) === 1) objs.set(cstr(str + v.getUint32(k, true)), v.getUint32(k + 4, true));
          // the compiler's own labels at each line's start and each function's end: the linker moves them with the code
          // it shortens (--relax), which it does not always do for the distances the stabs give
          else if ((elf[k + 12] & 15) === 0 && elf[str + v.getUint32(k, true)] === 46) { const n = cstr(str + v.getUint32(k, true)); if (/^\.(LM|Lscope)\d+$/.test(n) && !marks.has(n)) marks.set(n, v.getUint32(k + 4, true)); }
        }
      }
    }
    if (!stab || !stabstr) return null;
    const lms = [...marks].filter(x => x[0][2] === "M").map(x => [+x[0].slice(3), x[1]]).sort((p, q) => p[0] - q[0]), ends = [...marks].filter(x => x[0][2] === "s").map(x => x[1]).sort((p, q) => p - q);
    // -- the types: "(file,number)" names one, "=" defines it where it first appears
    const defs = new Map(), names = new Map(), OPAQUE = {};
    function parser(s, i0) {
      let i = i0;
      const num = () => { const m = /^-?\d+/.exec(s.slice(i, i + 48)); if (!m) throw OPAQUE; i += m[0].length; return m[0]; };
      const want = ch => { if (s[i] !== ch) throw OPAQUE; i++; };
      const bound = t => (/^0\d/.test(t) ? parseInt(t, 8) : /^-/.test(t) ? -1 : +t);     // (octal for the wide ones; only its sign and size are used)
      function type() {
        if (s[i] === "(") {
          const m = /^\((\d+),(\d+)\)/.exec(s.slice(i, i + 24)); if (!m) throw OPAQUE; i += m[0].length; const id = m[1] + "," + m[2];
          if (s[i] === "=") { i++; const had = defs.has(id); if (!had) defs.set(id, { k: "x", size: 0 }); let d; try { d = def(); } catch (e) { if (!had) defs.delete(id); throw e; } if (!had || defs.get(id).k === "x") defs.set(id, d.ref === id ? { k: "void" } : d); }
          return { ref: id };
        }
        if (s[i] === "-") { const n = +num(); want(";"); return n === -16 ? { k: "b" } : { k: "x", size: 0 }; }
        return def();
      }
      function def(bits) {
        const ch = s[i];
        if (ch === "@") { i++; if (s[i] !== "s") throw OPAQUE; i++; const b = +num(); want(";"); return def(b); }
        if (ch === "(" || ch === "-") { const t = type(); return bits && t.k === "b" ? t : t; }
        i++;
        if (ch === "r") { type(); want(";"); const lo = num(); want(";"); const hi = num(); want(";"); const L = bound(lo), H = bound(hi);
          if (H === 0 && L > 0) return { k: "f", size: L };
          const size = bits ? bits / 8 : H === 127 || H === 255 ? 1 : 2; return { k: "i", size, u: L >= 0 && !(H === 127 && L === 0 && !bits) ? 1 : 0, ch: H === 127 && L === 0 ? 1 : 0 }; }
        if (ch === "*" || ch === "&") return { k: "p", to: type() };
        if (ch === "k" || ch === "B") return type();
        if (ch === "a") { want("r"); type(); want(";"); num(); want(";"); const hi = +num(); want(";"); return { k: "a", len: hi + 1, of: type() }; }
        if (ch === "s" || ch === "u") {
          const size = +num(), out = { k: "o", size, f: [] };
          if (s[i] === "!") return { k: "x", size, cls: 1 };                       // a class with bases: its bytes only
          while (s[i] !== ";") {
            const c = s.indexOf(":", i); if (c < 0) throw OPAQUE; const name = s.slice(i, c); i = c + 1;
            if (s[i] === ":") return { k: "x", size, cls: 1, f: out.f };               // methods follow: the data members are read
            if (s[i] === "/") i += 2;
            const t = type();
            if (s[i] === ":") { const e = s.indexOf(";", i); if (e < 0) throw OPAQUE; i = e + 1; continue; }   // a static member
            want(","); const off = +num(); want(","); num(); want(";");
            if (off % 8 === 0) out.f.push([name, off / 8, t]);
          }
          i++; return out;
        }
        if (ch === "e") { const map = {}; while (s[i] !== ";") { const c = s.indexOf(":", i); if (c < 0) throw OPAQUE; const name = s.slice(i, c); i = c + 1; map[num()] = name; want(","); } i++; return { k: "e", size: bits ? bits / 8 : 2, map }; }
        if (ch === "f") { type(); return { k: "x", size: 0 }; }
        if (ch === "x") { const c = s.indexOf(":", i); if (c < 0) throw OPAQUE; const name = s.slice(i + 1, c); i = c + 1; return { k: "x", size: 0, n: name }; }
        throw OPAQUE;
      }
      return { type, get at() { return i; } };
    }
    const typeOf = (s, i) => { try { return parser(s, i).type(); } catch (e) { if (e !== OPAQUE) throw e; const m = /^\((\d+),(\d+)\)/.exec(s.slice(i, i + 24)); return m ? { ref: m[1] + "," + m[2] } : { k: "x", size: 0 }; } };
    // how a variable of a type reads (the names the sketch uses, a few levels deep)
    function shape(t, deep, seen) {
      let name = ""; const chain = seen || new Set();
      while (t && t.ref) { if (!name && names.has(t.ref)) name = names.get(t.ref); if (chain.has(t.ref)) return ["x", name || "?", 0]; chain.add(t.ref); t = defs.get(t.ref); }
      if (!t) return ["x", name || "?", 0];
      if (t.k === "i") return t.size === 1 && (t.ch || /^(char|signed char)$/.test(name)) && name !== "int8_t" ? ["c", name || "char"] : ["i", name || "int", t.size, t.u];
      if (t.k === "f") return ["f", name || "float", t.size];
      if (t.k === "b") return ["b", name || "bool"];
      if (t.k === "e") return ["e", name || "enum", t.size, t.map];
      if (t.k === "p") { const to = deep < 3 ? shape(t.to, deep + 1, new Set(chain)) : ["x", "?", 0]; return ["p", (to[0] === "a" ? "?" : to[1]) + " *", to[0] === "c" ? 1 : 0]; }
      if (t.k === "a") return ["a", t.len, deep < 3 ? shape(t.of, deep + 1, new Set(chain)) : ["x", "?", 0]];
      if (name === "String") return ["S", "String"];
      if (t.k === "o" || (t.k === "x" && t.f && t.f.length)) return deep < 3 ? ["o", name || "struct", t.size, t.f.slice(0, 24).map(([n, off, ft]) => [n, off, shape(ft, deep + 1, new Set(chain))])] : ["x", name || "struct", t.size];
      return ["x", name || t.n || "?", t.size || 0];
    }
    const plain = n => { const m = /^_Z(\d+)/.exec(n); return m ? n.slice(m[0].length, m[0].length + +m[1]) : n; };
    // -- the symbols, in the order the compiler wrote them
    const out = { lines: [], funcs: [], globals: [] }, raw = [];
    let fn = null, inSketch = false, pending = [], blocks = [], base = 0, next = 0;
    for (let k = stab.off; k + 12 <= stab.off + stab.size; k += 12) {
      const strx = v.getUint32(k, true), type = elf[k + 4], desc = v.getUint16(k + 6, true), value = v.getUint32(k + 8, true);
      if (type === 0) { base = next; next += value; continue; }                                    // a unit's header: its strings start here
      let str = strx ? cstr(stabstr.off + base + strx) : "";
      while (str.endsWith("\\") && k + 24 <= stab.off + stab.size) { k += 12; str = str.slice(0, -1) + cstr(stabstr.off + base + v.getUint32(k, true)); }   // a long one goes on in the next
      // (the unit itself, sketch.cpp, is the sketch too: when the linker drops the sketch's first function, inlined
      //  everywhere, the note that names sketch.ino goes with it)
      if (type === 0x64 || type === 0x84) { inSketch = /(^|\/)sketch\.(ino|cpp)$/.test(str); continue; }
      if (type === 0x44) { if (fn) { const l = inSketch && !fn.init ? desc : 0; raw.push([fn.a + value, l]); if (l && !fn.l) fn.l = l; } continue; }
      const c = str.indexOf(":"), name = c < 0 ? "" : str.slice(0, c), kind = c < 0 ? "" : str[c + 1];
      if (type === 0x24) {
        if (!str) {
          if (fn) {
            // the function's end and its lines' starts by the labels, when they are all there: the first end label past
            // its start, and the line labels between the two, in the compiler's order as the line notes are
            const e = ends.find(x => x > fn.a), own = e === undefined ? [] : lms.filter(x => x[1] >= fn.a && x[1] < e), mine = raw.length - fn.r0;
            fn.e = e !== undefined && own.length === mine ? e : fn.a + value;
            if (mine && own.length === mine) own.forEach((x, j) => { raw[fn.r0 + j][0] = x[1]; });
            fn = null;
          }
          continue;
        }
        // (init: the start-up code the compiler makes for the globals; no line of the sketch is stopped at in it)
        fn = { n: plain(name), a: value, e: value, l: 0, vars: [], init: /^_GLOBAL__/.test(name), r0: raw.length }; out.funcs.push(fn); pending = []; blocks = []; continue;
      }
      if (type === 0xc0) { blocks.push({ vars: pending, lo: value }); pending = []; continue; }
      if (type === 0xe0) { const b = blocks.pop(); if (b && fn) b.vars.forEach(x => { x.lo = fn.a + b.lo; x.hi = fn.a + value; }); continue; }
      if (c < 0) continue;
      if (type === 0x80 && (kind === "t" || kind === "T")) {
        let i = c + 2; if (str[i] === "t") i++;
        const m = /^\((\d+),(\d+)\)/.exec(str.slice(i, i + 24));
        if (m && name && !names.has(m[1] + "," + m[2]) && !/^\._\d+$/.test(name)) names.set(m[1] + "," + m[2], name);
        typeOf(str, i);
        // (the definitions inside one that could not be read to its end)
        const re = /\((\d+),(\d+)\)=/g; let q;
        while ((q = re.exec(str))) if (!defs.has(q[1] + "," + q[2])) typeOf(str, q.index);
        continue;
      }
      if (kind === "c") continue;                                                                  // a constant: no place in memory
      const at = c + 1 + (/[A-Za-z]/.test(kind) ? 1 : 0), t = typeOf(str, at);
      if (type === 0x20) { if (objs.has(name)) out.globals.push({ n: name, at: objs.get(name) - 0x800000, t }); }
      else if (type === 0x26 || type === 0x28) {
        if (value < 0x800000) continue;
        if (kind === "V" && fn) { if (!fn.vars.some(x => x.n === name)) { const x = { n: name, k: "m", at: value - 0x800000, t, lo: fn.a, hi: 0 }; fn.vars.push(x); } }
        else if (kind !== "V" && !out.globals.some(g => g.n === name)) out.globals.push({ n: name, at: value - 0x800000, t });
      }
      else if (fn && (type === 0x40 || type === 0x80 || type === 0xa0)) {
        const x = { n: name, k: type === 0x40 ? "r" : "y", at: type === 0x40 ? value : value | 0, t, lo: fn.a, hi: 0 };
        if (name && !/^(this|__)/.test(name) || name === "this") { fn.vars.push(x); if (kind !== "P" && kind !== "p") pending.push(x); }
      }
    }
    out.funcs.forEach(f => f.vars.forEach(x => { if (!x.hi) x.hi = f.e; x.t = shape(x.t, 0); }));
    out.funcs = out.funcs.filter(f => f.e > f.a && !f.init).sort((a, b) => a.a - b.a); out.funcs.forEach(f => { delete f.init; delete f.r0; });
    out.globals.forEach(g => { g.t = shape(g.t, 0); });
    out.globals = out.globals.filter(g => g.at >= 0 && g.t[0] !== "x" || (g.t[0] === "x" && g.t[2] > 0));
    raw.sort((a, b) => a[0] - b[0]);
    raw.forEach(([a, l], k) => { if (k && raw[k - 1][0] === a) { out.lines[out.lines.length - 1] = l || out.lines[out.lines.length - 1]; return; } out.lines.push(a, l); });
    return out;
  }

  // the compiler's and the linker's lines → what the Code tab shows
  function diagnostics(log, fns) {
    const out = []; let where = "", pending = "";
    for (const raw of log) {
      const l = String(raw).replace(/^\[[\w-]+\]\s*/, "");
      let m = /^(?:\/build\/)?sketch\.(?:ino|cpp):(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note):\s*(.*)$/.exec(l);
      if (m) {
        if (m[3] === "note") { if (out.length) out[out.length - 1].note = (out[out.length - 1].note ? out[out.length - 1].note + "; " : "") + m[4]; continue; }
        const e = { line: +m[1], col: m[2] ? +m[2] : 0, kind: m[3] === "warning" ? "warning" : "error", text: m[4] };
        const inc = /^(\S+): No such file or directory/.exec(m[4]);
        if (inc) { e.missing = inc[1]; e.text = `${inc[1]}: no library of this sketch has this file`; }
        out.push(e); continue;
      }
      m = /In function [`'](.+?)':?$/.exec(l); if (m) { where = m[1]; continue; }
      m = /\(\.text\.([A-Za-z]\w*)\+0x/.exec(l); if (m && !/^_Z/.test(m[1])) where = m[1];
      m = /undefined reference to [`'](.+?)'/.exec(l);
      if (m) { if (!out.some(e => e.sym === m[1])) out.push({ line: 0, col: 0, kind: "error", sym: m[1], text: `${m[1]} is used${where ? " in " + where.replace(/\(.*$/, "") + "()" : ""} but defined nowhere (a function declared and never written, or a library that is not there)` }); continue; }
      m = /address 0x([0-9a-f]+) of \S+ section [`']\.(\w+)' is not within region [`'](\w+)'/.exec(l);
      if (m) {
        const t = fns.target, end = parseInt(m[1], 16), data = m[3] === "data";
        if (!out.some(e => e.fit)) out.push({ line: 0, col: 0, kind: "error", fit: true, text: data ? `The sketch's variables take ${end - parseInt(t.tdata, 16)} bytes and the chip has ${t.ram} bytes of memory` : `The program is ${end} bytes and the board holds ${t.flash}: it does not fit` });
        continue;
      }
      m = /section [`']\.\w+' will not fit in region [`'](\w+)'|region [`'](\w+)' overflowed by \d+ bytes/.exec(l);
      if (m) { const t = fns.target, data = (m[1] || m[2]) === "data"; if (!out.some(e => e.fit)) out.push({ line: 0, col: 0, kind: "error", fit: true, text: data ? `The sketch's variables take more than the chip's ${t.ram} bytes of memory` : `The program is larger than the ${t.flash} bytes the board holds: it does not fit` }); continue; }
      // a C file that meets a C++ header: the error is at the word's stand-in, the place in the note after it
      m = /^<command-line>:\d+:\d+:\s*error:\s*(.*)$/.exec(l); if (m) { pending = m[1]; continue; }
      m = pending && /^(\/[\w./-]+):(\d+):(?:\d+:)?\s*note: in expansion of macro '(\w+)'/.exec(l);
      if (m) { const x = (fns.extra || []).find(q => m[1].startsWith(q.dir + "/")); out.push({ line: 0, col: 0, kind: "error", lib: x ? x.name : undefined, text: `${x ? `${x.name}: ${m[1].slice(x.dir.length + 1)}` : m[1]} line ${m[2]}: "${m[3]}" is C++, and this file is read from a C file` }); pending = ""; continue; }
      m = /^(\/[\w./-]+|[\w.-]+\.(?:h|hpp|cpp|c)):(\d+):(?:\d+:)?\s*(fatal error|error|sorry, unimplemented):\s*(.*)$/.exec(l);
      if (m) {
        const x = (fns.extra || []).find(q => m[1].startsWith(q.dir + "/")), inc = /^(\S+): No such file or directory/.exec(m[4]);
        const where = x ? `${x.name}: ${m[1].slice(x.dir.length + 1)} line ${m[2]}` : `${m[1].replace(/^\/(?:t?lib|core(?:-tiny)?|sysroot\/\w+\/include)\//, "")} line ${m[2]}`;
        const e = { line: 0, col: 0, kind: "error", text: inc ? `${where}: ${inc[1]}: no library of this sketch has this file` : `${where}: ${m[4]}` };
        if (x) e.lib = x.name; if (inc) e.missing = inc[1];
        out.push(e);
      }
    }
    return out;
  }

  const enc = s => new TextEncoder().encode(s);
  const packs = {};      // unpacked once per name

  /* The compiler was built with a small stack, and a large header (a display library's thousands of classes) runs
     it over into its own heap. Before it starts, its stack is moved to a block of 32 MB taken from that heap. */
  function roomy(tool, exports) {
    if (tool !== "cc1plus" || !exports || !exports.emscripten_builtin_memalign || !exports._emscripten_stack_restore) return;
    const n = 32 << 20, p = exports.emscripten_builtin_memalign(16, n); if (p) exports._emscripten_stack_restore(p + n);
  }
  const folder = name => String(name).replace(/[^\w.-]+/g, "_");
  /* A C file through the C++ compiler (the toolchain in the browser has no C compiler): the file is read as C
     (its headers see no __cplusplus, so they declare what they declare to C), its functions keep C names, and the
     words only C++ keeps for itself (new, class, this…) are plain names again. */
  const CWORDS = ["new", "delete", "class", "this", "template", "namespace", "private", "public", "protected", "virtual", "try", "catch", "throw", "operator", "typename", "friend", "explicit", "mutable", "using", "typeid", "export"].map(w => `-D${w}=${w}_`);
  const asC = path => `extern "C" {\n#include "${path}"\n}\n`;

  async function build(o) {
    const { manifest, env } = o, t = manifest.targets[o.target], say = o.onStep || (() => {}), log = [];
    if (!t) throw new Error(`no build for "${o.target}"`);
    const get = async name => packs[name] || (packs[name] = unpack(await env.pack(manifest.packs[name].file, manifest.packs[name].bytes)));
    say({ step: "fetch" });
    const [H, F, B] = await Promise.all([get("headers"), get(t.family), get(o.target)]);
    const extra = (o.libs || []).map(l => Object.assign({ dir: "/xlib/" + folder(l.name) }, l));
    // (the ATtiny85's core has its own set of libraries: its Wire and SPI go through the chip's USI)
    const LIB = t.libset ? manifest.libsets[t.libset] : manifest.libraries, CORE = t.core || "/core";
    const libNames = Object.keys(LIB), known = libNames.concat(extra.map(l => l.name)), fail = errors => ({ ok: false, errors, log, flashMax: t.flash, ramMax: t.ram, libs: used.concat(usedX.map(l => l.name)) });
    // the libraries the sketch names, and those they name in turn (a display library → Wire). One the user added
    // comes before a built-in one with the same header.
    const used = [], usedX = [];
    const want = (inc, from) => {
      if (from && from.headers.some(h => h === inc || h.endsWith("/" + inc))) return;      // a file of its own
      const x = extra.find(l => l.headers.includes(inc));
      if (x) { if (!usedX.includes(x)) { usedX.push(x); for (const p of Object.keys(x.files)) if (x.files[p].length < 1048576) includes(new TextDecoder().decode(x.files[p])).forEach(i => want(i, x)); } return; }
      for (const n of libNames) if (LIB[n].headers.includes(inc) && !used.includes(n)) used.push(n);
    };
    includes(o.code).forEach(i => want(i));
    const lacks = used.filter(n => LIB[n].code && !t.libs.includes(n));
    if (lacks.length) return fail(lacks.map(n => ({ line: 0, col: 0, kind: "error", lib: n, text: `${n} is not built for this chip at ${t.fcpu / 1e6} MHz: its timing needs a faster clock` })));
    const pre = prepare(o.code);
    // every compile sees the libraries' headers; a source file is added for its own compile only (a display library's fonts are 30 MB)
    const mount = {}; for (const l of usedX) for (const p of Object.keys(l.files)) if (!l.sources.includes(p) || l.files[p].length < 262144) mount[`${l.dir}/${p}`] = l.files[p];
    const incl = usedX.flatMap(l => l.include.flatMap(d => ["-I", l.dir + (d ? "/" + d : "")])).concat(used.flatMap(n => LIB[n].include.flatMap(d => ["-I", d])));
    const diag = { libs: libNames, known, target: t, extra: usedX };
    // four of avr-gcc's built-in functions stop this build of the compiler; they are one instruction each, and given as that
    const BUILTIN = ["sei", "cli", "wdr", "sleep"].map(n => `-D__builtin_avr_${n}()=__asm__ __volatile__ ("${n}")`);
    const cc1 = (src, base, more, files) => env.run("cc1plus", ["-quiet", "-imultilib", t.family, ...t.defines, ...BUILTIN, "-isystem", "/sysroot/gcc/include", "-isystem", "/sysroot/gcc/include-fixed", "-isystem", "/sysroot/avr/include",
      "-I", CORE, "-I", `/variants/${t.variant}`, ...more, ...incl, src, `-mn-flash=${t.nflash}`, "-mno-skip-bug", "-dumpbase", base, `-mmcu=${t.family}`, "-auxbase-strip", "/build/out.s",
      "-Os", "-w", "-std=gnu++11", "-fpermissive", "-fno-exceptions", "-fno-threadsafe-statics", "-fno-rtti", "-fno-enforce-eh-specs", "-ffunction-sections", "-fdata-sections", "-o", "/build/out.s"],
    Object.assign({ "/build/.keep": new Uint8Array(0) }, H, mount, files || {}), "/build/out.s");
    const as1 = s => env.run("avr-as", [`-mmcu=${t.mcu}`, "-o", "/build/out.o", "/build/out.s"], { "/build/out.s": s }, "/build/out.o");

    say({ step: "compile" });
    // (-g: the debugger's map of the program; the program's own bytes do not change with it)
    const cc = await cc1("/build/sketch.cpp", "sketch.cpp", ["-g"], { "/build/sketch.cpp": enc(pre.cpp) });
    log.push(...cc.log);
    const first = diagnostics(cc.log, diag);
    if (cc.code || !cc.out || first.some(e => e.kind === "error")) return fail(first.length ? first : [{ line: 0, col: 0, kind: "error", text: cc.log.slice(-3).join(" ") || "the compiler stopped without a word" }]);
    say({ step: "assemble" });
    const as = await as1(cc.out);
    log.push(...as.log);
    if (as.code || !as.out) return fail([{ line: 0, col: 0, kind: "error", text: "the assembler refused the compiler's output: " + as.log.slice(-2).join(" ") }]);

    // the added libraries' own sources: each built once and kept (by library, version, board and the set of libraries)
    const objs = {}, jobs = usedX.flatMap(l => l.sources.map(p => ({ l, p }))), set = usedX.map(l => l.name + "@" + l.version).sort().join(",") + "|" + used.join(",");
    for (let i = 0; i < jobs.length; i++) {
      const { l, p } = jobs[i], path = `${l.dir}/${p}`, key = `${manifest.version || 1}|${o.target}|${l.name}@${l.version}|${p}|${set}`, name = `/build/x${i}.o`;
      say({ step: "library", name: l.name, done: i, total: jobs.length });
      let obj = env.cache ? await env.cache.get(key) : null;
      if (!obj) {
        const own = (l.own || []).flatMap(d => ["-I", `${l.dir}/${d}`]), isC = /\.c$/.test(p);
        // assembly with #if and #include in it: the compiler only reads it through (its preprocessor), the assembler builds it.
        // The chip's headers are given as plain folders: as system headers, every name of theirs would start a new line
        const r = /\.S$/.test(p) ? await env.run("cc1plus", ["-E", "-quiet", "-D__ASSEMBLER__", "-imultilib", t.family, ...t.defines, "-I", "/sysroot/gcc/include", "-I", "/sysroot/gcc/include-fixed", "-I", "/sysroot/avr/include",
          "-I", CORE, "-I", `/variants/${t.variant}`, "-I", path.replace(/\/[^/]*$/, ""), ...own, ...incl, path, `-mmcu=${t.family}`, "-o", "/build/out.s"], Object.assign({ "/build/.keep": new Uint8Array(0), [path]: l.files[p] }, H, mount), "/build/out.s") : isC ? await cc1("/build/c.cpp", p.replace(/^.*\//, ""), ["-U__cplusplus", "-D_Bool=bool", ...CWORDS, "-I", path.replace(/\/[^/]*$/, ""), ...own], { "/build/c.cpp": enc(asC(path)), [path]: l.files[p] }) : await cc1(path, p.replace(/^.*\//, ""), own, { [path]: l.files[p] });
        log.push(...r.log);
        const d = diagnostics(r.log, diag);
        if (isC) d.forEach(e => { if (e.kind === "error" && !e.missing) e.text += " (a C file: the compiler in the browser reads C as C++, and this is C that C++ does not take)"; });
        if (r.code || !r.out || d.some(e => e.kind === "error")) return fail(d.some(e => e.kind === "error") ? d.filter(e => e.kind === "error") : [{ line: 0, col: 0, kind: "error", lib: l.name, text: `${l.name}: ${p} did not compile: ` + (r.log.slice(-2).join(" ") || "the compiler stopped without a word") }]);
        const a = await as1(r.out); log.push(...a.log);
        if (a.code || !a.out) return fail([{ line: 0, col: 0, kind: "error", lib: l.name, text: `${l.name}: ${p}: the assembler refused the compiler's output: ` + a.log.slice(-2).join(" ") }]);
        obj = a.out; if (env.cache) await env.cache.put(key, obj);
      }
      objs[name] = obj;
    }

    say({ step: "link" });
    const libs = used.filter(n => LIB[n].code && B[`/lib/${n}.a`]), files = Object.assign({ "/build/sketch.o": as.out, "/core.a": B["/core.a"] }, F, objs);
    libs.forEach(n => { files[`/lib/${n}.a`] = B[`/lib/${n}.a`]; });
    const ld = await env.run("avr-ld", ["-m", t.family, `-Tdata=${t.tdata}`, "--gc-sections", "--relax", "-o", "/build/sketch.elf", `/libs/crt${t.mcu}.o`, "/build/sketch.o", ...Object.keys(objs), "--start-group", ...libs.map(n => `/lib/${n}.a`), "/core.a", "--end-group",
      "-L/libs", "-lgcc", "-lm", "--start-group", "-lgcc", "-lm", "-lc", `-l${t.mcu}`, "--end-group"], files, "/build/sketch.elf");
    log.push(...ld.log);
    const second = diagnostics(ld.log, diag);
    if (ld.code || !ld.out || second.some(e => e.kind === "error")) return fail(second.length ? second : [{ line: 0, col: 0, kind: "error", text: "the linker stopped: " + ld.log.slice(-2).join(" ") }]);
    const sz = sizes(ld.out);
    say({ step: "hex" });
    const oc = await env.run("avr-objcopy", ["-O", "ihex", "-R", ".eeprom", "/build/sketch.elf", "/build/sketch.hex"], { "/build/sketch.elf": ld.out }, "/build/sketch.hex");
    log.push(...oc.log);
    if (oc.code || !oc.out) return fail([{ line: 0, col: 0, kind: "error", text: "the program could not be written as a .hex file: " + oc.log.slice(-2).join(" ") }]);
    const res = { ok: true, hex: new TextDecoder().decode(oc.out), flash: sz.flash, ram: sz.ram, flashMax: t.flash, ramMax: t.ram, libs: used.concat(usedX.map(l => l.name)), errors: first.filter(e => e.kind === "warning"), log, upload: t.upload, mcu: t.mcu, sym: symbols(ld.out, SYMS) };
    // (where the sketch's variables end in the chip's memory: the stack comes down towards it)
    res.sym.$ramTop = (parseInt(t.tdata || "0x800100", 16) & 0xffff) + sz.ram;
    try { res.dbg = debugInfo(ld.out); } catch (e) { res.dbg = null; }
    if (sz.flash > t.flash) { res.ok = false; res.errors = [{ line: 0, col: 0, kind: "error", fit: true, text: `The program is ${sz.flash} bytes and the board holds ${t.flash}: it does not fit` }]; }
    else if (sz.ram > t.ram) { res.ok = false; res.errors = [{ line: 0, col: 0, kind: "error", fit: true, text: `The sketch's variables take ${sz.ram} bytes and the chip has ${t.ram} bytes of memory` }]; }
    return res;
  }

  root.McuBuild = { TARGET, targetOf, blank, functions, prepare, includes, unpack, sizes, symbols, debugInfo, diagnostics, build, roomy };
})(typeof window !== "undefined" ? window : globalThis);
