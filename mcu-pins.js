// The pin planner of the microcontroller boards: what each pin of a board can do, what the circuit wires to it,
// what the sketch uses it for, and where the three do not fit (a strapping pin that is wired, PWM on a pin whose
// timer the Servo library took, analogRead() on the second converter of an ESP32 while Wi-Fi runs…).
// No DOM here: the Pins panel of the Code window (cad-mcu.js) shows what plan() returns.
//
// What the sketch uses comes from running it dry: the compiled sketch (mcu-sketch.js) runs for a few simulated
// seconds against pins that only take notes. The inputs are made to change (buttons seem pressed and let go, the
// analogue inputs wander), so the code behind an if (digitalRead(…)) is reached too. A pin number that is worked
// out in the code (an array of pins in a loop) is found this way, which reading the text would miss.
(function (root) {
  "use strict";
  const Sk = () => root.McuSketch;

  const ROLE = { out: "output", in: "input", pullup: "input with pull-up", pulldown: "input with pull-down", din: "read", dw: "written, but never made an OUTPUT", ain: "analogue input", pwm: "PWM",
    dac: "DAC", tone: "tone()", servo: "servo", irq: "interrupt", sda: "I²C data (SDA)", scl: "I²C clock (SCL)", sck: "SPI clock", miso: "SPI MISO", mosi: "SPI MOSI", rx: "Serial receive", tx: "Serial transmit", lib: "a library's pin" };
  const ORDER = Object.keys(ROLE);
  const BUS = new Set(["sda", "scl", "sck", "miso", "mosi", "rx", "tx"]), DRIVES = new Set(["out", "pwm", "dac", "tone", "servo"]);
  const WIFI = /^[ \t]*#[ \t]*include[ \t]*[<"](WiFi|WiFiClient|WiFiClientSecure|WebServer|HTTPClient|ESPmDNS|WiFiUdp|esp_now|ESPAsyncWebServer|AsyncTCP|PubSubClient|ArduinoOTA|WiFiManager|esp_wifi)\.h[>"]/m;
  const strip = src => String(src || "").replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "");

  // ---- what the sketch does with the pins: { ok, pins: Map(key → { roles: Set, lines: Map(role → line) }), wifi, ir, timers: Set, error } ----
  const cache = new Map();
  function uses(code, board, opts) {
    opts = opts || {};
    const key = board.id + "\n" + code;
    if (!opts.fresh && cache.has(key)) return cache.get(key);
    const text = strip(code), out = { ok: false, empty: !text.trim(), pins: new Map(), wifi: WIFI.test(text), ir: /#[ \t]*include[ \t]*[<"]IRremote/.test(text), timers: new Set(), error: null, steps: 0, t: 0 };
    // a timer's registers set by hand (TCCR1B = …): its pins' PWM and what else runs on it change with them
    text.replace(/\bTCCR(\d)[ABC]\b\s*(?:[|&^]?=)(?!=)/g, (m, n) => { out.timers.add(+n); return m; });
    const r = Sk().compile(String(code || ""), board, { dry: true });
    if (!r.ok) { out.error = r.errors[0] || null; return keep(key, out); }
    out.ok = true;
    let run = null;
    const note = (k, what, line) => {
      if (!k || !ROLE[what]) return;
      let p = out.pins.get(k); if (!p) out.pins.set(k, p = { roles: new Set(), lines: new Map() });
      p.roles.add(what); if (line && !p.lines.has(what)) p.lines.set(what, line);
    };
    const order = new Map(board.pins.map((p, i) => [p.key, i])), vcc = board.elec.vcc;
    const now = () => (run ? run.$.t : 0);
    const host = {
      steady: false, use: note, mode() {}, write() {}, latch() {}, pwm() {}, dac() {}, burst() {},
      // a button's two states in turn, each pin at its own moments; an I²C line answers (low), as a chip there would
      read(k) { const p = out.pins.get(k); if (p && (p.roles.has("sda") || p.roles.has("scl"))) return 0; return (Math.floor(now() / 0.23 + (order.get(k) || 0) * 0.37) & 1) ^ 1; },
      volts(k) { return vcc * (0.5 + 0.45 * Math.sin(now() * 4.1 + (order.get(k) || 0))); },
      vcc: () => vcc, aref: () => vcc
    };
    try {
      run = r.start(host, { dry: true });
      const T = opts.time || 8, maxSteps = opts.steps || 4000, t0 = Date.now(), budget = opts.budget || 250;
      let t = 0;
      while (t < T && out.steps < maxSteps && !run.error && Date.now() - t0 < budget) {
        // the second half of the run also takes the branches the first never took
        run.$.force = t >= T / 2 || out.steps >= maxSteps / 2;
        const next = run.step(t, 1e-3), alarm = run.alarm;
        let to = Math.min(isFinite(next) ? next : t + 1e-3, alarm);
        if (!(to > t)) to = t + 1e-5;
        run.poll(to); t = to; out.steps++;
      }
      out.t = t; if (run.error) out.stopped = Object.assign({ forced: !!run.$.force }, run.error);
    } catch (e) { /* a sketch the dry run cannot follow: what it used so far stands */ }
    // a library's own pin that is also a bus pin is the bus's
    out.pins.forEach(p => { if ([...p.roles].some(q => BUS.has(q))) p.roles.delete("lib"); if (p.roles.has("in") || p.roles.has("pullup") || p.roles.has("pulldown")) p.roles.delete("din"); if (p.roles.has("out")) p.roles.delete("dw"); });
    return keep(key, out);
  }
  // the program's uses with the text's: a pin's jobs from both, each with the line that was found for it
  function join(T, P) {
    const pins = new Map();
    const add = (src, first) => src.pins.forEach((p, k) => { let q = pins.get(k); if (!q) pins.set(k, q = { roles: new Set(), lines: new Map() }); p.roles.forEach(r => { q.roles.add(r); const l = p.lines.get(r); if (l && (first || !q.lines.has(r))) q.lines.set(r, l); }); });
    add(P, true); if (T.ok) add(T, false);
    pins.forEach(p => { if (p.roles.size > 1) p.roles.delete("lib"); if (p.roles.has("in") || p.roles.has("pullup") || p.roles.has("pulldown")) p.roles.delete("din"); if (p.roles.has("out")) p.roles.delete("dw"); });
    return { ok: true, empty: false, built: true, pins, wifi: T.wifi, ir: T.ir, timers: T.timers, error: null, steps: T.steps, t: P.t };
  }
  function keep(key, v) { if (cache.size > 30) cache.clear(); cache.set(key, v); return v; }

  // ---- what a pin can do ----
  const canPwm = (B, p) => (B.arch === "avr" || B.arch === "renesas" ? !!(B.pwm && B.pwm[p.key]) : !!p.out && !p.analogOnly && !(B.aw && B.aw.pins && !B.aw.pins.includes(p.key)));
  const canIrq = (B, p) => (B.irq === "any" ? (B.irqPins ? B.irqPins.includes(p.key) : !p.analogOnly) : (B.irq || []).includes(p.key));
  function busOf(B) {
    const m = new Map(), put = (name, what) => { const n = B.consts[name], k = n === undefined ? null : B.pinOf(n); if (k && !m.has(k)) m.set(k, what); };
    put("SDA", "SDA"); put("SCL", "SCL"); put("MOSI", "MOSI"); put("MISO", "MISO"); put("SCK", "SCK"); put("SS", "SS");
    return m;
  }
  function caps(B, p, bus) {
    const c = [];
    if (!p.out) c.push(p.analogOnly ? "analogue input only" : "input only");
    if (canPwm(B, p)) c.push("PWM");
    if (p.adc !== undefined) c.push(B.adc2 && B.adc2.length ? (B.adc2.includes(p.key) ? "ADC2" : "ADC1") : "ADC");
    if ((B.dac || []).includes(p.key)) c.push("DAC");
    if (B.irq !== "any" && canIrq(B, p)) c.push("interrupt");
    if (bus.has(p.key)) c.push(bus.get(p.key));
    const u = (B.uarts || {})[0] || [];
    if (u[0] === p.key) c.push("RX"); if (u[1] === p.key) c.push("TX");
    if (B.led === p.key || p.onboard) c.push("LED");
    if (p.boot || p.strap) c.push("strapping");
    return c;
  }

  const list = (B, keys) => keys.map(k => B.pinName(k)).join(", ");
  const sayRoles = roles => ORDER.filter(r => roles.has(r)).map(r => ROLE[r]);

  // ---- the plan: rows (one per pin) and issues ({ level: "bad" | "warn" | "info", pin, line, msg }) ----
  // wired: Map(key → { net: name or "", parts: ["R3", "VT1"] }) for the pins something is wired to
  function plan(board, wired, code, opts) {
    // (opts.built: what the built program does with the pins, McuAvr.uses(); the reading of the sketch's text is
    //  added to it, for the branches the program's dry run did not take)
    const B = board, built = opts && opts.built && opts.built.ok ? opts.built : null, U = built ? join(uses(code, B, opts), built) : uses(code, B, opts), bus = busOf(B), issues = [];
    const say = (level, pin, msg, line, memory) => issues.push(Object.assign({ level, pin, msg, line: line || 0 }, memory ? { memory: true } : null));
    const gp = B.pins.filter(p => p.n !== undefined && !/^RGB/.test(p.key));
    const roleOf = k => (U.pins.get(k) || { roles: new Set(), lines: new Map() });
    const has = (k, r) => roleOf(k).roles.has(r), lineOf = (k, r) => roleOf(k).lines.get(r) || 0;
    const anyRole = r => gp.filter(p => has(p.key, r)).map(p => p.key);
    const uart0 = (B.uarts || {})[0] || [], serialOn = uart0.some(k => k && (has(k, "rx") || has(k, "tx")));
    const free = p => !wired.has(p.key) && !U.pins.has(p.key);

    gp.forEach(p => {
      const k = p.key, name = B.pinName(k), w = wired.get(k), R = roleOf(k).roles, used = R.size > 0;
      const what = w ? (w.parts.length ? w.parts.join(", ") : `net ${w.net}`) : "";
      // the chip reads these pins as it leaves reset
      if (w && p.boot) say("warn", k, `${name} is read as the chip leaves reset and has to be ${p.boot.need ? "high" : "low"} then, or ${p.boot.fail}. What is wired here (${what}) must not hold it ${p.boot.need ? "low" : "high"} at switch-on; a run checks it`);
      else if (w && p.strap) say("info", k, `${name} is a strapping pin: the chip reads it as it leaves reset. Keep loads that pull it one way off it, or take another pin`);
      // input-only pins
      if (!p.out && !p.analogOnly && [...R].some(r => DRIVES.has(r))) say("bad", k, `${name} is an input only: it cannot drive anything, and the sketch uses it as ${sayRoles(new Set([...R].filter(r => DRIVES.has(r)))).join(", ")}`, lineOf(k, [...R].find(r => DRIVES.has(r))));
      const digital = [...R].filter(r => r === "out" || r === "in" || r === "pullup" || r === "pulldown" || r === "din" || r === "dw" || r === "irq");
      if (p.analogOnly && digital.length) say("bad", k, `${name} is an analogue input only: analogRead() works on it, the digital functions do not (the sketch uses it as ${sayRoles(new Set(digital)).join(", ")})`, lineOf(k, digital[0]));
      else if ((R.has("pullup") && !p.pull) || (R.has("pulldown") && !B.canPull(k, 3))) say("bad", k, `${name} has no ${R.has("pullup") ? "pull-up" : "pull-down"} inside: the sketch asks for one, so the pin floats. Add a resistor in the circuit (10 k), or take another pin`, lineOf(k, R.has("pullup") ? "pullup" : "pulldown"));
      if (R.has("dw")) say("warn", k, `${name} is written with digitalWrite() but never made an OUTPUT with pinMode()`, lineOf(k, "dw"));
      // the sketch and the wiring do not meet
      if (used && !w && !(B.led === k || p.onboard) && ![...R].every(r => r === "rx" || r === "tx")) say("warn", k, `the sketch uses ${name} (${sayRoles(R).join(", ")}), but nothing is wired to it`, [...roleOf(k).lines.values()][0]);
      if (!used && w && U.ok && !U.empty) say("info", k, `${name} is wired (${what}), but the sketch never touches it`);
      // two jobs on one pin
      const owners = [...R].filter(r => BUS.has(r) || r === "servo" || r === "tone" || r === "pwm" || r === "dac" || r === "ain" || r === "irq");
      const busy = owners.filter(r => BUS.has(r)), i2c = busy.some(r => r === "sda" || r === "scl"), other = owners.filter(r => !BUS.has(r)).concat([...R].filter(r => r === "out" || (!i2c && (r === "pullup" || r === "in"))));
      if (busy.length && other.length) say("bad", k, `${name} is ${sayRoles(new Set(busy)).join(" and ")}, and the sketch also uses it as ${sayRoles(new Set(other)).join(", ")}: one of the two has to move`, lineOf(k, other[0]));
      else if (R.has("servo") && (R.has("pwm") || R.has("tone"))) say("bad", k, `${name} drives a servo and is also ${R.has("pwm") ? "written with analogWrite()" : "used by tone()"}: the two fight over the pin`, lineOf(k, R.has("pwm") ? "pwm" : "tone"));
      else if (R.has("ain") && [...R].some(r => DRIVES.has(r))) say("warn", k, `${name} is read with analogRead() and also driven as ${sayRoles(new Set([...R].filter(r => DRIVES.has(r)))).join(", ")}`, lineOf(k, "ain"));
      // the serial port's pins
      if (uart0.includes(k) && !B.usbSerial) {
        const mine = R.has("rx") || R.has("tx"), gpio = [...R].some(r => !BUS.has(r));
        if (w && serialOn && !gpio) say("warn", k, `${name} carries Serial (and the upload over USB): what is wired here (${what}) shares the line with the USB chip and can garble both`);
        else if (w && !mine) say("info", k, `${name} is also the serial line of the USB upload: what is wired here (${what}) may have to come off while a sketch is uploaded`);
      }
    });

    // ---- timers shared between analogWrite(), Servo, tone() and IRremote (the AVR boards) ----
    const TM = B.timers;
    if (TM) {
      const pwmOn = n => Object.keys(TM.pins).filter(k => TM.pins[k] === n && has(k, "pwm"));
      const servo = anyRole("servo"), tone = anyRole("tone");
      if (servo.length) { const hit = pwmOn(TM.servo); if (hit.length) say("bad", hit[0], `analogWrite() on ${list(B, hit)} does not work while a servo is attached: the Servo library takes timer ${TM.servo}, which makes the PWM of ${list(B, Object.keys(TM.pins).filter(k => TM.pins[k] === TM.servo))}. Free PWM pins on other timers: ${freePwm(TM.servo) || "none"}`, lineOf(hit[0], "pwm")); }
      if (tone.length) { const hit = pwmOn(TM.tone).filter(k => !tone.includes(k)); if (hit.length) say("bad", hit[0], `analogWrite() on ${list(B, hit)} stops while tone() plays: tone() takes timer ${TM.tone}, which makes the PWM of ${list(B, Object.keys(TM.pins).filter(k => TM.pins[k] === TM.tone))}. Free PWM pins on other timers: ${freePwm(TM.tone) || "none"}`, lineOf(hit[0], "pwm")); }
      if (U.ir && TM.ir !== undefined) {
        const hit = pwmOn(TM.ir);
        if (hit.length) say("bad", hit[0], `analogWrite() on ${list(B, hit)} does not work with IRremote: its receiver takes timer ${TM.ir}. Free PWM pins on other timers: ${freePwm(TM.ir) || "none"}`, lineOf(hit[0], "pwm"));
        if (tone.length && TM.tone === TM.ir) say("bad", tone[0], `tone() and IRremote both need timer ${TM.ir}: the remote stops being heard while a tone plays (and the tone is off pitch)`, lineOf(tone[0], "tone"));
        if (servo.length && TM.servo === TM.ir) say("bad", servo[0], `the Servo library and IRremote both need timer ${TM.ir}`, lineOf(servo[0], "servo"));
      }
      if (servo.length && tone.length && TM.servo === TM.tone) say("bad", tone[0], `tone() and the Servo library both need timer ${TM.tone}`, lineOf(tone[0], "tone"));
      U.timers.forEach(n => {
        const pins = Object.keys(TM.pins).filter(k => TM.pins[k] === n), hit = pins.filter(k => has(k, "pwm"));
        if (n === TM.clock) say("warn", null, `the sketch sets timer ${n}'s registers: millis(), micros() and delay() run on this timer and change their speed with it`);
        if (hit.length) say("warn", hit[0], `the sketch sets timer ${n}'s registers: analogWrite() on ${list(B, hit)} changes its frequency with them (timer ${n} makes the PWM of ${list(B, pins)})`, lineOf(hit[0], "pwm"));
        if (n === TM.servo && servo.length) say("bad", servo[0], `the sketch sets timer ${n}'s registers, and the Servo library runs on that timer`, lineOf(servo[0], "servo"));
      });
    }
    function freePwm(not) { return list(B, gp.filter(p => TM.pins[p.key] !== undefined && TM.pins[p.key] !== not && free(p)).map(p => p.key)); }

    // ---- the second converter of an ESP32 belongs to the radio while Wi-Fi runs ----
    if (U.wifi && B.adc2 && B.adc2.length) {
      const hit = B.adc2.filter(k => has(k, "ain"));
      const adc1 = gp.filter(p => p.adc !== undefined && !B.adc2.includes(p.key) && free(p)).map(p => p.key);
      if (hit.length) say("bad", hit[0], `analogRead() on ${list(B, hit)} fails while Wi-Fi runs: ${hit.length === 1 ? "this pin is" : "these pins are"} on the second converter (ADC2), which the radio uses. Free pins on ADC1: ${list(B, adc1) || "none"}`, lineOf(hit[0], "ain"));
    }
    // ---- SPI on an AVR: its SS pin as an input can throw the chip out of master mode ----
    if (B.arch === "avr" && anyRole("sck").length) {
      const ss = [...bus].find(([, v]) => v === "SS");
      if (ss && (has(ss[0], "in") || has(ss[0], "pullup") || has(ss[0], "din")) && !has(ss[0], "out")) say("warn", ss[0], `${B.pinName(ss[0])} is the chip's own SPI select: as an input that goes low it switches SPI out of master mode. Make it an OUTPUT, or use it as the chip select`, lineOf(ss[0], "in") || lineOf(ss[0], "pullup"));
    }

    // the stack and the variables share the chip's memory
    if (built && built.stack && built.stack.free < 64) say("warn", null, built.stack.free <= 0 ? "In a dry run of the built program the stack ran into the sketch's variables: the chip's memory is too small for this sketch as it is. Make the variables smaller (F(\"…\") around the texts that are printed, shorter arrays)"
      : `In a dry run of the built program the stack came within ${built.stack.free} bytes of the sketch's variables. A deeper call or a String that grows overwrites them, and the program then does odd things. Make the variables smaller (F("…") around the texts that are printed, shorter arrays)`, 0, true);
    if (!built && U.stopped && !U.stopped.forced) say("info", null, `run without the circuit, the sketch stops in line ${U.stopped.line} (${U.stopped.msg}): what it uses after that is not shown`, U.stopped.line);
    const rank = { bad: 0, warn: 1, info: 2 };
    issues.sort((a, b) => rank[a.level] - rank[b.level]);
    const rows = gp.map(p => {
      const w = wired.get(p.key), R = roleOf(p.key), mine = issues.filter(q => q.pin === p.key);
      const tm = TM && TM.pins[p.key] !== undefined ? `timer ${TM.pins[p.key]}` : "";
      return { key: p.key, name: B.pinName(p.key), can: caps(B, p, bus), timer: tm, note: p.note || "", net: w ? w.net : "", parts: w ? w.parts : [], wired: !!w, roles: sayRoles(R.roles), used: R.roles.size > 0,
        line: [...R.lines.values()].sort((a, b) => a - b)[0] || 0, level: mine.length ? mine[0].level : "", free: free(p) };
    });
    const n = l => issues.filter(q => q.level === l).length;
    return { board: B, rows, issues, bad: n("bad"), warn: n("warn"), info: n("info"), sketch: U.ok ? (U.empty ? "empty" : "ok") : "error", error: U.error, wifi: U.wifi, uses: U, from: built ? "built" : "text", stack: built ? built.stack : null };
  }

  // ---- a free pin for a job: the pins that can do it, the plain ones first ----
  const JOBS = { out: "A digital output", in: "A digital input", pwm: "A PWM output", ain: "An analogue input", irq: "An interrupt input", dac: "A DAC output", sda: "I²C (SDA and SCL)" };
  function find(P, job) {
    const B = P.board, bus = busOf(B), uart0 = (B.uarts || {})[0] || [];
    const row = new Map(P.rows.map(r => [r.key, r]));
    if (job === "sda") {
      const pair = [...bus].filter(([, v]) => v === "SDA" || v === "SCL").map(([k]) => k), busy = pair.filter(k => !row.get(k) || !row.get(k).free);
      return pair.length < 2 ? [] : [{ key: pair.join("+"), keys: pair, name: list(B, pair), why: busy.length ? `taken: ${list(B, busy)} ${busy.length === 1 ? "is" : "are"} already in use` : "the board's I²C pins, free", ok: !busy.length }];
    }
    const fits = p => (job === "out" ? p.out : job === "in" ? !p.analogOnly : job === "pwm" ? canPwm(B, p) : job === "ain" ? p.adc !== undefined : job === "irq" ? canIrq(B, p) : job === "dac" ? (B.dac || []).includes(p.key) : false);
    const out = [];
    B.pins.forEach(p => {
      const r = row.get(p.key); if (!r || !r.free || !fits(p)) return;
      const cost = [], add = (n, why) => cost.push([n, why]);
      if (p.boot) add(8, "read at reset"); else if (p.strap) add(6, "strapping pin");
      if (uart0.includes(p.key) && !B.usbSerial) add(7, "the serial line");
      if (/^USB/.test(p.note || "")) add(9, "the USB line");
      if (job === "ain" && P.wifi && (B.adc2 || []).includes(p.key)) add(9, "ADC2: not while Wi-Fi runs");
      if (B.led === p.key || p.onboard) add(3, "the board's LED is on it");
      if (bus.has(p.key)) add(2, `also ${bus.get(p.key)}`);
      if (job !== "ain" && job !== "dac" && p.adc !== undefined && B.arch === "avr" && /^A/.test(p.key)) add(1, "an analogue input");
      if (job !== "pwm" && job !== "dac" && (B.arch === "avr" || B.arch === "renesas") && canPwm(B, p)) add(1, "a PWM pin");
      if (job !== "irq" && B.irq !== "any" && canIrq(B, p)) add(1, "an interrupt pin");
      if (job === "in" && !p.pull) add(1, "no pull-up inside");
      if (job === "pwm" && B.timers && B.timers.pins[p.key] !== undefined) {
        const n = B.timers.pins[p.key], U = P.uses;
        const took = (n === B.timers.servo && [...U.pins.values()].some(q => q.roles.has("servo"))) || (n === B.timers.tone && [...U.pins.values()].some(q => q.roles.has("tone"))) || (U.ir && n === B.timers.ir);
        if (took) add(9, `timer ${n} is taken`);
      }
      const sum = cost.reduce((s, c) => s + c[0], 0);
      out.push({ key: p.key, keys: [p.key], name: B.pinName(p.key), cost: sum, ok: sum < 6, why: cost.sort((a, b) => b[0] - a[0]).map(c => c[1]).join("; ") });
    });
    return out.sort((a, b) => a.cost - b.cost || 0);
  }

  root.McuPins = { uses, plan, find, ROLE, JOBS };
})(typeof window !== "undefined" ? window : globalThis);
