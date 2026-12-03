// The AI code helper's own work, with no DOM and no network: what the model is told about the board and its wiring,
// the five requests (write, explain, fix, check against the circuit, change), reading its answer, and the line
// difference shown before a change is accepted. cad-mcu-ai.js is the panel that uses it.
(function (root) {
  "use strict";

  // ---- the wiring, pin by pin ----
  // parts: [{ ref, kind, value, pins: [{ id, net }] }] with net names (GND for ground); own: the board's ref.
  // A two-pin part is followed to what is on its other side, once: "D7 → R1 1 kΩ → VT1 2N3904 pin B".
  const SUPPLY = /^(GND|0|VCC|VDD|VSS|[+-]?\d+(\.\d+)?\s*V\d*|\+?[0-9]+V[0-9]*|B\+|V\+|V-)$/i;
  const isRail = (net, rails) => net === "GND" || (rails && rails.has(net)) || SUPPLY.test(net);
  function wiring(own, pins, parts, rails) {
    const byNet = new Map();
    parts.forEach(p => { if (p.ref === own) return; p.pins.forEach(q => { if (!q.net) return; if (!byNet.has(q.net)) byNet.set(q.net, []); byNet.get(q.net).push({ p, pin: q.id }); }); });
    const name = (p, pin) => `${p.ref} ${p.value ? p.value : p.kind}${p.pins.length > 2 ? ` pin ${pin}` : ""}`.replace(/\s+/g, " ");
    const what = p => (p.value && p.kind && !p.value.toLowerCase().includes(p.kind.toLowerCase()) ? ` (${p.kind})` : "");
    // a transistor (or another three- or four-pin part) reached from a pin: what its other pins go to, so that
    // "the pin drives a relay through VT1" can be read from the list
    const beyond = (p, id) => {
      if (p.pins.length < 3 || p.pins.length > 4 || !/transistor|fet\b|darlington|igbt|triac|thyristor|optocoupler/i.test(p.kind || "")) return "";
      const rest = p.pins.filter(q => q.id !== id && q.net).map(q => {
        if (isRail(q.net, rails)) return `pin ${q.id}: ${q.net}`;
        const there = (byNet.get(q.net) || []).filter(o => o.p !== p).map(o => name(o.p, o.pin));
        return there.length ? `pin ${q.id}: ${there.slice(0, 3).join(", ")}${there.length > 3 ? ", …" : ""}` : "";
      }).filter(Boolean);
      return rest.length ? ` [its ${rest.join("; ")}]` : "";
    };
    const out = [];
    pins.forEach(pin => {
      const there = (byNet.get(pin.net) || []);
      if (!there.length) { out.push(`${pin.name} (net ${pin.net}): nothing else on this net`); return; }
      const branches = there.map(({ p, pin: id }) => {
        let s = name(p, id) + what(p) + beyond(p, id);
        if (p.pins.length === 2) {
          const other = p.pins.find(q => q.id !== id), net = other && other.net;
          if (!net) s += " → open";
          else if (isRail(net, rails)) s += ` → ${net}`;
          else {
            const next = (byNet.get(net) || []).filter(o => o.p !== p).map(o => name(o.p, o.pin) + what(o.p) + beyond(o.p, o.pin));
            const mine = pins.filter(q => q.net === net && q !== pin).map(q => `this board's ${q.name}`);
            s += ` → ${next.concat(mine).slice(0, 6).join(", ") || "nothing"}${next.length > 6 ? ", …" : ""} (net ${net})`;
          }
        }
        return s;
      });
      out.push(`${pin.name} (net ${pin.net}): ${branches.join("; ")}`);
    });
    return out;
  }

  // ---- what the model is given: the board, its wiring, the sketch and what the last run said ----
  // o: { ref, board, power, wiring: [lines], rails: ["5V: 5.00 V"], code, problems: [{kind,line,msg}], serial, checks: [text], run: text, others: [text] }
  function context(o) {
    const B = o.board, E = B.elec, out = [];
    out.push(`Board: ${o.ref ? o.ref + ", " : ""}${B.name} (${B.chip}), ${E.vcc} V logic, ${o.power}.`);
    out.push(`A pin drives ${Math.round(E.pinRated * 1000)} mA at most (${Math.round(E.pinMax * 1000)} mA absolute). int is ${B.int} bits.`);
    const pwm = B.pins.filter(p => /^~/.test(p.label)).map(p => B.pinName(p.key)), adc = B.pins.filter(p => p.adc !== undefined).map(p => B.pinName(p.key));
    const ref = B.adc && B.adc.refs ? B.adc.refs[B.adc.ref] : null, top = B.adc && B.adc.att ? +B.adc.att[3][1].toFixed(1) : typeof ref === "number" ? ref : E.vcc;
    if (pwm.length) out.push(`PWM (analogWrite) only on: ${pwm.join(", ")}.`);
    if (adc.length) out.push(`analogRead on: ${adc.join(", ")}; ${B.adcBits} bits over 0 to about ${top} V.`);
    if (o.consts && o.consts.length) out.push(`\nPin constants from the net names (use exactly these names for the pins):\n${o.consts.map(c => c.line).join("\n")}`);
    out.push(`\nWhat is wired to the board's pins:\n${o.wiring.length ? o.wiring.map(l => "- " + l).join("\n") : "- nothing yet: no pin is wired"}`);
    if (o.found && o.found.length) out.push(`\nWhat the app recognised on the pins (its own fixed rules; trust this for what a part is and how it is switched):\n${o.found.map(l => "- " + l).join("\n")}`);
    if (o.unknown && o.unknown.length) out.push(`\nWired pins the app could not name a use for: ${o.unknown.join(", ")}.`);
    if (o.rails && o.rails.length) out.push(`\nSupplies: ${o.rails.join("; ")}.`);
    if (o.others && o.others.length) out.push(`\nOther boards on the sheet: ${o.others.join("; ")}.`);
    if (o.exact !== undefined) out.push(`\nHow the sketch runs here: ${o.exact ? "it is built with the Arduino IDE's compiler (avr-gcc, the board's real core) and the program runs in an emulator of the chip. Libraries from the Arduino library list are fetched by their #include." : "the app's own interpreter reads it (no compiler, no libraries beyond the built-in ones)."}`);
    if (o.skeleton) out.push(`\nA starting sketch the app wrote from this wiring (pin constants, the modules' libraries and objects with the addresses and sizes set on the sheet, every pin set up with the outputs off; its loop() only reads and prints):\n\`\`\`cpp\n${String(o.skeleton).replace(/\s+$/, "")}\n\`\`\``);
    out.push(`\nThe sketch now:\n\`\`\`cpp\n${String(o.code || "").replace(/\s+$/, "")}\n\`\`\``);
    out.push(`\nThe app's check of the sketch: ${o.problems && o.problems.length ? "\n" + o.problems.map(p => `- ${p.kind === "err" ? "error" : "note"}${p.line ? ` line ${p.line}` : ""}: ${p.msg}`).join("\n") : "no problems found."}`);
    if (o.run) out.push(`\nThe last run: ${o.run}`);
    if (o.serial) out.push(`\nSerial output of the last run (the end of it):\n${String(o.serial).slice(-1500)}`);
    if (o.checks && o.checks.length) out.push(`\nThe circuit's checks:\n${o.checks.map(c => "- " + c).join("\n")}`);
    return out.join("\n");
  }

  const SYSTEM = `You help with Arduino and ESP32 sketches inside Tube Amp CAD, a circuit simulator that runs the sketch together with the circuit it is wired to. You are given the board, exactly what is wired to each of its pins, the sketch, and what the app's checker and the last simulated run said.

Rules for any sketch you write:
%LIBS%
- Use the pin constants given from the net names, with exactly those names; declare them at the top if the sketch does not have them yet. Never invent a pin: use only pins that are wired, and say so when the task needs a pin that is not.
- Respect the wiring: a relay coil or a motor is driven through its transistor, never straight from a pin; a button to ground needs INPUT_PULLUP unless a pull-up resistor is drawn; analogWrite only on a PWM pin; a voltage on an analog pin must stay within the converter's range.
- Prefer millis() timing to long delay() calls when the sketch also has to watch inputs.
- Keep what the user's sketch already does unless asked to change it, and keep its style and comments.

Answer format:
- When you write or change code: first two to five short lines on what the sketch does or what you changed, then the COMPLETE new sketch in one \`\`\`cpp block. Never a fragment, never "rest unchanged".
- When you only explain or review: plain prose, short, no code block unless a fix is needed; if you propose a fix, give the complete sketch in one \`\`\`cpp block after the findings.
- No Markdown headings or tables.`;
  const LIBS = {
    interp: "- Plain Arduino C++ with setup() and loop(). The simulator runs the Arduino core functions, Serial, Servo, EEPROM, Preferences, interrupts, tone, pulseIn, shiftOut, and on the ESP32 the LEDC and hardware timer functions. Classes of your own, templates, pointers to functions other than interrupt handlers, dynamic memory and other libraries do not run here: do not use them.",
    exact: "- Arduino C++ with setup() and loop(), built by the real compiler for this chip: the whole language and the board's core work. Libraries from the Arduino library list are fetched by their #include; for a module use the library, the object, the address and the size the starting sketch or the recognised parts name, and no other library where one of those does the job. Mind the chip's memory: keep buffers small and put fixed text in F()."
  };
  const system = exact => SYSTEM.replace("%LIBS%", exact ? LIBS.exact : LIBS.interp);

  const ACTIONS = {
    write: { label: "Write code…", needs: "text", ask: "What should the board do?", go: "Write code", busy: "Writing the sketch" },
    circuit: { label: "Write from the circuit…", needs: "text", optional: true, ask: "What should the circuit do? Leave this empty for a sketch that tries every part in turn.", go: "Write from the circuit", busy: "Writing the sketch from the circuit" },
    explain: { label: "Explain", busy: "Explaining the sketch" },
    fix: { label: "Fix errors", busy: "Fixing the sketch" },
    check: { label: "Check against the circuit", busy: "Checking the sketch against the circuit" },
    change: { label: "Change…", needs: "text", ask: "What should change?", go: "Change", busy: "Changing the sketch" }
  };
  // one request: { system, messages }. extra: { text (what the user typed), selection (lines to explain), lang, failed (a run's result sent back) }
  function request(action, ctx, extra) {
    const x = extra || {}, lang = x.lang === "ru" ? "Answer in Russian (code and its comments stay as they are in the sketch; new comments in Russian)." : "Answer in English.";
    let task;
    if (action === "write") task = `Write the sketch for this board and wiring. What it should do: ${x.text}`;
    else if (action === "circuit") task = `Write the complete, working sketch for this circuit, from its wiring: every wired part gets used, each on the pins it is really wired to and switched the way the wiring needs (through its transistor, with its pull-up, on its bus address). Start from the starting sketch the app wrote: keep its pin constants, libraries, objects and set-up lines, and replace its reading-and-printing loop() with the real logic. ${x.text ? `What the circuit should do: ${x.text}` : "The user gave no description: work out from the parts what this circuit is most likely for and write that; where it is open, write a short demonstration that tries every part in turn (outputs switched one after another, inputs read and shown on the display or on Serial)."} In your lines before the code, say per part what the sketch does with it, and name anything on the sheet that the sketch cannot use and why.`;
    else if (action === "change") task = `Change the sketch as asked, and nothing else: ${x.text}`;
    else if (action === "explain") task = x.selection ? `Explain these lines of the sketch, and what they do to the circuit:\n\`\`\`cpp\n${x.selection}\n\`\`\`` : "Explain what this sketch does, step by step, and what each pin does to the circuit it is wired to. Do not rewrite it.";
    else if (action === "fix" && x.draft) task = `You answered with the sketch below, and the app's compiler refuses it:\n${x.failed}\n\`\`\`cpp\n${x.draft}\`\`\`\nGive the whole sketch again with this put right, and say in one line what was wrong.`;
    else if (action === "fix") task = x.failed ? `The sketch was run in the simulation after your change and this came back:\n${x.failed}\nFix the sketch so that this no longer happens.` : "Fix what the app's check and the last run report in this sketch. If nothing is reported, say so in one line and give no code.";
    else if (action === "check") task = "Check the sketch against the wiring and list every mismatch: a pin used as PWM that has no PWM, a button with no pull-up anywhere, a load driven straight from a pin, analogRead of a voltage outside the converter's range, a pin constant that does not match its net, a pin the sketch uses that is not wired, a wired pin the sketch never uses, a strapping pin misused. One line per finding, the worst first; \"No mismatches found.\" if there are none. Give a corrected sketch only if a finding needs one.";
    else throw new Error("unknown action " + action);
    return { system: system(x.exact), messages: [{ role: "user", text: `${ctx}\n\n${task}\n\n${lang}` }], maxTokens: 8000 };
  }

  // ---- the answer: its words and, when it has one, its sketch ----
  function parse(text) {
    const t = String(text || ""), blocks = []; let m; const re = /```[ \t]*([A-Za-z+]*)[ \t]*\r?\n([\s\S]*?)```/g;
    while ((m = re.exec(t))) blocks.push({ at: m.index, len: m[0].length, lang: m[1].toLowerCase(), body: m[2].replace(/\s+$/, "") });
    // the sketch is the block with setup() and loop() (the last such); a fragment is not taken for one
    const full = blocks.filter(b => /\bvoid\s+setup\s*\(/.test(b.body) && /\bvoid\s+loop\s*\(/.test(b.body)).pop() || null;
    let notes = t;
    if (full) notes = t.slice(0, full.at) + t.slice(full.at + full.len);
    notes = notes.replace(/\n{3,}/g, "\n\n").trim();
    return { code: full ? full.body + "\n" : null, notes, fragment: !full && blocks.length > 0, cut: /```/.test(t) && (t.match(/```/g).length % 2 === 1) };
  }

  // ---- the difference, line by line (longest common run of lines) ----
  function diff(a, b) {
    const A = String(a).replace(/\s+$/, "").split("\n"), B = String(b).replace(/\s+$/, "").split("\n"), n = A.length, m = B.length;
    let s = 0; while (s < n && s < m && A[s] === B[s]) s++;
    let e = 0; while (e < n - s && e < m - s && A[n - 1 - e] === B[m - 1 - e]) e++;
    const a2 = A.slice(s, n - e), b2 = B.slice(s, m - e), N = a2.length, M = b2.length, out = [];
    for (let i = 0; i < s; i++) out.push({ t: " ", s: A[i] });
    if (N * M <= 4e6) {
      const L = Array.from({ length: N + 1 }, () => new Uint16Array(M + 1));
      for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) L[i][j] = a2[i] === b2[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0;
      while (i < N && j < M) { if (a2[i] === b2[j]) { out.push({ t: " ", s: a2[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: "-", s: a2[i++] }); else out.push({ t: "+", s: b2[j++] }); }
      while (i < N) out.push({ t: "-", s: a2[i++] }); while (j < M) out.push({ t: "+", s: b2[j++] });
    } else { a2.forEach(l => out.push({ t: "-", s: l })); b2.forEach(l => out.push({ t: "+", s: l })); }
    for (let i = n - e; i < n; i++) out.push({ t: " ", s: A[i] });
    let la = 0, lb = 0; out.forEach(r => { if (r.t !== "+") r.a = ++la; if (r.t !== "-") r.b = ++lb; });
    return out;
  }
  // only the changed places, with a few lines round each: [{ gap: lines left out } | row]
  function hunks(rows, keep) {
    const k = keep === undefined ? 2 : keep, show = new Uint8Array(rows.length);
    rows.forEach((r, i) => { if (r.t !== " ") for (let j = Math.max(0, i - k); j <= Math.min(rows.length - 1, i + k); j++) show[j] = 1; });
    const out = []; let gap = 0;
    rows.forEach((r, i) => { if (show[i]) { if (gap) { out.push({ gap }); gap = 0; } out.push(r); } else gap++; });
    if (gap) out.push({ gap });
    return out;
  }
  const stats = rows => ({ added: rows.filter(r => r.t === "+").length, removed: rows.filter(r => r.t === "-").length });

  root.McuAi = { wiring, context, request, parse, diff, hunks, stats, ACTIONS, SYSTEM: system(false), system };
})(typeof window !== "undefined" ? window : globalThis);
