/* The Code tab under the schematic (Analyze ▾ → Code): the sketch of a microcontroller board on the sheet
   (mcu-boards.js, mcu-sketch.js), with what the simulation made of it.
     left   the editor: line numbers, colours, the line of a problem marked; the sketch is kept in the part
            (params.code) as it is typed, checked when the typing pauses
     under  the problems, each a link to its line
     right  the serial monitor: what the sketch printed in the last Transient run
   ▶ Run sketch runs the Transient analysis for the time set here (the Transient tab's stop time).
   McuState holds what the last run left on each board's pins: the drawing lights the on-board LED from it. */
(function (root) {
  "use strict";

  // what the last run left on the pins: { compId: { key: 0…1 } }
  const state = new Map();
  root.McuState = {
    // a lamp wired to the supply (low: true) is lit by a pin driven low
    level: (id, key, low) => { const m = state.get(id), q = m && m[key]; return !q ? 0 : low ? (q.on ? 1 - q.v : 0) : q.v; },
    set(id, pins) { const m = {}; (pins || []).forEach(p => { const on = !!p.pwm || p.mode >= 3; m[p.key] = { v: p.pwm ? p.pwm.duty : on ? p.level : 0, on, pwm: !!p.pwm, pull: p.mode === 1 || p.mode === 2 }; }); state.set(id, m); },
    clear: () => state.clear(),
    // each pin's state for the drawing's dots, while they are shown (Run live, Animate): { key: { v, on, pwm, pull } }
    shown: () => false,
    pins: id => (root.McuState.shown() ? state.get(id) || null : null)
  };

  const EXAMPLES = [
    { id: "blink", name: "Blink", arch: "any", code: null },
    { id: "fade", name: "Fade an LED (PWM)", arch: "avr", code: `// Fade: an LED on pin 9 (through 220 ohm to ground) grows bright and dim
const int LED = 9;
int level = 0;
int step = 5;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  analogWrite(LED, level);
  level += step;
  if (level <= 0 || level >= 255) step = -step;
  delay(30);
}
` },
    { id: "button", name: "Button and LED", arch: "avr", code: `// Button: a push button from pin 2 to ground switches the on-board LED
const int BUTTON = 2;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);   // HIGH until the button pulls it to ground
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  if (digitalRead(BUTTON) == LOW) digitalWrite(LED_BUILTIN, HIGH);
  else digitalWrite(LED_BUILTIN, LOW);
}
` },
    { id: "analog", name: "Read a voltage, print it", v5: true, arch: "avr", code: `// A voltage on A0 (0 to 5 V), printed ten times a second
void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);            // 0 to 1023
  float volts = raw * 5.0 / 1023.0;
  Serial.print("A0 = ");
  Serial.print(volts, 2);
  Serial.println(" V");
  delay(100);
}
` },
    { id: "fan", name: "Fan speed from a temperature sensor", arch: "avr", code: `// A fan on pin 9 (through a MOSFET) runs faster as the voltage
// of the temperature sensor's divider on A0 rises
const int SENSOR = A0;
const int FAN = 9;

void setup() {
  pinMode(FAN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(SENSOR);
  int speed = map(raw, 300, 700, 0, 255);   // below 300 off, above 700 full
  speed = constrain(speed, 0, 255);
  if (speed > 0 && speed < 60) speed = 60;  // a fan needs a minimum to turn
  analogWrite(FAN, speed);
  Serial.print(raw);
  Serial.print(" -> ");
  Serial.println(speed);
  delay(200);
}
` },
    { id: "softstart", name: "Soft start: delay relay for an amplifier", arch: "avr", code: `// Soft start: the inrush resistor is bridged 2 s after switch-on,
// the speaker relay closes 3 s later, when the supply has settled
const int BYPASS = 7;    // relay across the inrush resistor (via a transistor)
const int SPEAKER = 8;   // speaker relay (via a transistor)

void setup() {
  pinMode(BYPASS, OUTPUT);
  pinMode(SPEAKER, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  delay(2000);
  digitalWrite(BYPASS, HIGH);
  delay(3000);
  digitalWrite(SPEAKER, HIGH);
  digitalWrite(LED_BUILTIN, HIGH);   // ready
}

void loop() {
}
` },
    { id: "bias", name: "Bias monitor for a power tube", only: ["uno", "nano", "promini5"], arch: "avr", code: `// Bias monitor: the voltage over a 10 ohm cathode resistor on A0, as milliamps.
// The LED on pin 4 lights when the current leaves 30 to 45 mA.
const int SENSE = A0;
const int WARN = 4;
const float R_CATHODE = 10.0;

void setup() {
  pinMode(WARN, OUTPUT);
  analogReference(INTERNAL);   // 1.1 V full scale: 0.11 mA a step
  Serial.begin(9600);
}

void loop() {
  long sum = 0;
  for (int i = 0; i < 16; i++) sum += analogRead(SENSE);
  float volts = (sum / 16.0) * 1.1 / 1023.0;
  float mA = volts / R_CATHODE * 1000.0;
  Serial.print("Bias ");
  Serial.print(mA, 1);
  Serial.println(" mA");
  digitalWrite(WARN, mA < 30.0 || mA > 45.0);
  delay(250);
}
` },
    { id: "dcprot", name: "Speaker DC protection", v5: true, arch: "avr", code: `// DC protection: A0 reads the amplifier's output through 47k, with 22k to 5 V,
// 41.2k to ground and 10 uF to ground: 2.5 V with no DC, 0.23 V per volt of DC.
// More than about 1.3 V of DC for 100 ms opens the speaker relay on pin 8,
// and it stays open until reset.
const int SENSE = A0;
const int RELAY = 8;
const int LIMIT = 60;          // steps from the middle (512): 0.3 V at the pin
unsigned long since = 0;
bool tripped = false;

void setup() {
  pinMode(RELAY, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  delay(1500);                 // let the amplifier settle
  digitalWrite(RELAY, HIGH);
}

void loop() {
  int offset = analogRead(SENSE) - 512;
  if (abs(offset) < LIMIT) since = millis();
  if (!tripped && millis() - since > 100) {
    tripped = true;
    digitalWrite(RELAY, LOW);
    digitalWrite(LED_BUILTIN, HIGH);
  }
  delay(5);
}
` },
    { id: "tach", name: "Frequency meter (interrupt on pin 2)", arch: "avr", code: `// Frequency meter: every rising edge on pin 2 calls onPulse();
// twice a second loop() prints how many came
volatile unsigned long pulses = 0;

void onPulse() {
  pulses++;
}

void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT);
  attachInterrupt(digitalPinToInterrupt(2), onPulse, RISING);
}

void loop() {
  delay(500);
  noInterrupts();                  // read and clear in one piece
  unsigned long n = pulses;
  pulses = 0;
  interrupts();
  Serial.print(n * 2);
  Serial.println(" Hz");
}
` },
    { id: "tick", name: "Timer 1 interrupt: a 1 kHz tick", only: ["uno", "nano", "promini5"], arch: "avr", code: `// Timer 1 calls its routine 1000 times a second (16 MHz / 64 / 250),
// whatever loop() is doing: the LED turns over every half second
volatile unsigned int ms = 0;

ISR(TIMER1_COMPA_vect) {
  ms++;
  if (ms >= 500) {
    ms = 0;
    PINB = _BV(PINB5);             // toggles pin 13
  }
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  noInterrupts();
  TCCR1A = 0;
  TCCR1B = _BV(WGM12) | _BV(CS11) | _BV(CS10);   // CTC, prescaler 64
  OCR1A = 249;
  TIMSK1 = _BV(OCIE1A);
  interrupts();
}

void loop() {
  delay(1000);                     // the timer does the work
}
` },
    { id: "servo", name: "Servo sweep", arch: "avr", code: `// Servo: its signal wire on pin 9; the pulse goes from 0.544 ms (0 degrees)
// to 2.4 ms (180 degrees), fifty times a second
#include <Servo.h>

Servo arm;

void setup() {
  arm.attach(9);
}

void loop() {
  for (int angle = 0; angle <= 180; angle += 30) {
    arm.write(angle);
    delay(200);
  }
}
` },
    { id: "boots", name: "EEPROM: count the starts", arch: "avr", code: `// The EEPROM keeps its bytes without power: this counts how often
// the board has started (in the simulation it lives through a reset)
#include <EEPROM.h>

void setup() {
  Serial.begin(9600);
  byte starts = EEPROM.read(0);
  if (starts == 255) starts = 0;   // an erased byte reads 255
  starts++;
  EEPROM.update(0, starts);
  Serial.print("Start number ");
  Serial.println(starts);
}

void loop() {
}
` },
    { id: "ledc", name: "ESP32: fade an LED (LEDC PWM)", arch: "esp32", code: `// ESP32: an LED on GPIO 18 (through 220 ohm to ground) fades,
// with 5 kHz, 10 bit PWM
const int LED = 18;

void setup() {
  ledcAttach(LED, 5000, 10);   // pin, frequency, bits
}

void loop() {
  for (int duty = 0; duty <= 1023; duty += 16) { ledcWrite(LED, duty); delay(10); }
  for (int duty = 1023; duty >= 0; duty -= 16) { ledcWrite(LED, duty); delay(10); }
}
` },
    { id: "espadc", name: "ESP32: read a voltage, set the DAC", only: ["esp32", "wroom32e"], arch: "esp32", code: `// ESP32: the voltage on GPIO 34 (0 to 3.1 V) printed, and repeated on the DAC of GPIO 25
void setup() {
  Serial.begin(115200);
}

void loop() {
  int raw = analogRead(34);              // 0 to 4095
  int mV = analogReadMilliVolts(34);
  dacWrite(25, raw / 16);                // 0 to 255
  Serial.printf("raw %d, %d mV\\n", raw, mV);
  delay(100);
}
` },
    { id: "esptimer", name: "ESP32: hardware timer interrupt", arch: "esp32", code: `// ESP32: a hardware timer calls onTimer() every 10 ms; loop() prints the count
hw_timer_t *timer = NULL;
volatile unsigned long ticks = 0;

void IRAM_ATTR onTimer() {
  ticks++;
}

void setup() {
  Serial.begin(115200);
  timer = timerBegin(1000000);             // counts microseconds
  timerAttachInterrupt(timer, &onTimer);
  timerAlarm(timer, 10000, true, 0);       // every 10000 counts, again and again
}

void loop() {
  delay(250);
  Serial.println(ticks);
}
` },
    { id: "r4dac", name: "UNO R4: a sine wave from the DAC", arch: "renesas", code: `// UNO R4: pin A0 is a true analogue output. A 50 Hz sine wave, 0.5 to 4.5 V,
// from 12-bit steps; A1 reads it back with the 14-bit converter
void setup() {
  Serial.begin(115200);
  analogWriteResolution(12);             // 0 to 4095
  analogReadResolution(14);              // 0 to 16383
}

void loop() {
  float angle = TWO_PI * (micros() % 20000) / 20000.0;
  analogWrite(DAC, 2048 + (int)(1638 * sin(angle)));
  delayMicroseconds(500);
  static unsigned long last = 0;
  if (millis() - last >= 5) {
    last = millis();
    Serial.println(analogRead(A1) * 5.0 / 16384, 3);
  }
}
` },
    { id: "picofade", name: "Pico: fade an LED, read a voltage", arch: "rp2040", code: `// Raspberry Pi Pico: an LED on GP15 (through 330 ohm to ground) fades,
// 20 kHz PWM in 1000 steps; GP26 (A0) reads a voltage of 0 to 3.3 V
const int LED = 15;

void setup() {
  Serial.begin(115200);
  analogWriteFreq(20000);
  analogWriteRange(1000);
  analogReadResolution(12);              // 0 to 4095
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  for (int duty = 0; duty <= 1000; duty += 50) {
    analogWrite(LED, duty);
    delay(10);
  }
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  Serial.print(analogRead(A0) * 3.3 / 4096, 3);
  Serial.println(" V");
}
` },
    { id: "e82button", name: "ESP8266: button, LED and the analogue input", arch: "esp8266", code: `// ESP8266: a push button from D5 to ground switches an LED on D6
// (through 330 ohm to ground); the on-board LED is lit when its pin is LOW.
// A0 reads 0 to 3.2 V: the board's only analogue input
volatile bool pressed = false;

void IRAM_ATTR onButton() {
  pressed = true;
}

void setup() {
  Serial.begin(115200);
  pinMode(D5, INPUT_PULLUP);
  pinMode(D6, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);       // off
  attachInterrupt(digitalPinToInterrupt(D5), onButton, FALLING);
}

void loop() {
  if (pressed) {
    pressed = false;
    digitalWrite(D6, !digitalRead(D6));
    digitalWrite(LED_BUILTIN, !digitalRead(D6));
    Serial.print("A0: ");
    Serial.print(analogRead(A0) * 3.2 / 1024, 2);
    Serial.println(" V");
  }
  delay(20);
}
` }
  ];
  // an example is offered for the boards it is written for and builds on: the UNO's sketches also on the UNO R4
  // (only: the boards a sketch's own numbers hold for; v5: it reckons with a 5 V supply)
  const exampleFits = (x, B) => (x.arch === "any" || x.arch === B.arch || (x.arch === "avr" && B.arch === "renesas")) && (!x.only || x.only.includes(B.id)) && (!x.v5 || B.elec.vcc > 4)
    && (x.code === null || root.McuSketch.compile(x.code, B).ok);

  // ---- colours: one pass over the text, a span per token ----
  const KW = new Set("void int long short char float double bool boolean byte word unsigned signed const static volatile struct enum typedef if else for while do switch case default break continue return true false sizeof String uint8_t int8_t uint16_t int16_t uint32_t int32_t uint64_t int64_t size_t Servo Preferences hw_timer_t HIGH LOW INPUT OUTPUT INPUT_PULLUP INPUT_PULLDOWN LED_BUILTIN RISING FALLING CHANGE".split(" "));
  const FN = /^(setup|loop|pinMode|digitalWrite|digitalRead|analogRead|analogWrite|analogWriteFreq|analogWriteRange|analogWriteResolution|analogReadResolution|analogReference|delay|delayMicroseconds|millis|micros|map|constrain|min|max|abs|random|randomSeed|tone|noTone|ledcAttach|ledcWrite|ledcSetup|ledcAttachPin|dacWrite|analogReadMilliVolts|Serial|attachInterrupt|detachInterrupt|digitalPinToInterrupt|interrupts|noInterrupts|pulseIn|shiftOut|shiftIn|ISR|EEPROM|timerBegin|timerAttachInterrupt|timerAlarm|bitRead|bitSet|bitClear|bitWrite)$/;
  const TOK = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(^[ \t]*#[^\n]*)|(\b(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+\.?\d*(?:[eE][-+]?\d+)?)[uUlLfF]*\b)|([A-Za-z_]\w*)/gm;
  const escH = s => s.replace(/[&<>]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[ch]);
  function highlight(src) {
    let out = "", last = 0, m;
    TOK.lastIndex = 0;
    while ((m = TOK.exec(src))) {
      out += escH(src.slice(last, m.index)); last = m.index + m[0].length;
      const cls = m[1] ? "c" : m[2] ? "s" : m[3] ? "p" : m[4] ? "n" : KW.has(m[5]) ? "k" : FN.test(m[5]) ? "f" : "";
      out += cls ? `<span class="cd-${cls}">${escH(m[0])}</span>` : escH(m[0]);
      if (!m[0].length) TOK.lastIndex++;
    }
    return out + escH(src.slice(last));
  }

  function CadMcu(cad) {
    const { S, buildNetlist, commit, desig, parseEng, render, setStatus, showDock, startPlacing, topo, transient, workerUrl } = cad;
    const KEY = "tubecad_code";
    const opts = { times: false };
    try { Object.assign(opts, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* no storage */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) { /* no storage */ } };
    // M.id: the board shown; problems: the check's; run: what the last Transient made of this board; stale: the
    // sketch (or the circuit) changed since; fromHere: that run was started here (its pins go to the plot)
    const M = { id: null, problems: [], run: null, runError: null, stale: false, fromHere: false, built: false, undo: null };
    let checkTimer = null, commitTimer = null, typed = false;
    const $ = id => document.getElementById(id);
    const boards = () => S.comps.filter(c => c.type === "mcu");
    const current = () => { const list = boards(); return list.find(c => c.id === M.id) || list[0] || null; };
    const boardOf = c => McuBoards.get(c.params.board);
    const nameOf = c => `${desig(c) || "board"} · ${boardOf(c).name}`;

    // ---- the check: the sketch compiled for its board (mcu-sketch.js), and what the last run said ----
    function check() {
      const c = current(); M.problems = [];
      if (!c) return;
      const r = McuSketch.compile(String(c.params.code || ""), boardOf(c));
      r.errors.forEach(e => M.problems.push({ kind: "err", line: e.line || 0, msg: e.msg }));
      r.warnings.forEach(w => M.problems.push({ kind: "warn", line: w.line || 0, msg: w.msg }));
      const run = M.run;
      if (run && !M.stale && r.ok) {
        if (run.error) M.problems.push({ kind: "err", line: run.error.line || 0, msg: `the sketch stopped here in the run: ${run.error.msg}` });
        run.warnings.forEach(w => { if (!M.problems.some(p => w.endsWith(p.msg))) M.problems.push({ kind: "warn", line: 0, msg: w }); });
      }
    }
    function showProblems() {
      const ul = $("cd-problems"), st = $("cd-status"); if (!ul) return;
      const errs = M.problems.filter(p => p.kind === "err").length, warns = M.problems.length - errs;
      ul.innerHTML = M.problems.map((p, k) => `<li><button type="button" class="cd-prob ${p.kind}" data-k="${k}" title="${p.line ? "Go to this line" : ""}"><span class="cd-tag">${p.kind === "err" ? "Error" : "Note"}</span>${p.line ? `<span class="cd-ln">line ${p.line}</span>` : ""}<span>${escH(p.msg)}</span></button></li>`).join("");
      ul.hidden = !M.problems.length;
      const n = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
      st.className = errs ? "cd-st bad" : warns ? "cd-st warn" : "cd-st ok";
      st.textContent = errs ? `${n(errs, "error")}${warns ? `, ${n(warns, "note")}` : ""}: the sketch cannot run yet` : warns ? `Ready to run · ${n(warns, "note")}` : "Ready to run · no problems found";
      paint();
    }

    // ---- the editor ----
    function paint() {
      const ta = $("cd-text"); if (!ta) return;
      const src = ta.value, lines = src.split("\n"), bad = new Map();
      M.problems.forEach(p => { if (p.line > 0 && (p.kind === "err" || !bad.has(p.line))) bad.set(p.line, p.kind); });
      const html = highlight(src).split("\n");
      $("cd-hl").innerHTML = html.map((h, i) => `<span class="cd-line${bad.has(i + 1) ? " " + bad.get(i + 1) : ""}">${h || " "}</span>`).join("\n") + "\n";
      $("cd-gutter").innerHTML = lines.map((_, i) => `<span class="${bad.has(i + 1) ? bad.get(i + 1) : ""}">${i + 1}</span>`).join("\n");
      scroll();
    }
    function scroll() {
      const ta = $("cd-text"), hl = $("cd-hl"), g = $("cd-gutter");
      hl.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`; g.style.transform = `translateY(${-ta.scrollTop}px)`;
    }
    function gotoLine(n) {
      const ta = $("cd-text"), lines = ta.value.split("\n");
      n = Math.max(1, Math.min(lines.length, n));
      let a = 0; for (let i = 0; i < n - 1; i++) a += lines[i].length + 1;
      ta.focus(); ta.setSelectionRange(a, a + lines[n - 1].length);
      const lh = parseFloat(getComputedStyle(ta).lineHeight) || 17;
      ta.scrollTop = Math.max(0, (n - 4) * lh); scroll();
    }
    // the typed text into the part: at once (a run started now takes it), an undo step when the typing pauses
    function onInput() {
      const c = current(), ta = $("cd-text"); if (!c) return;
      c.params.code = ta.value; typed = true; M.undo = null;
      if (M.run || M.runError) M.stale = true;
      paint();
      $("cd-saved").textContent = "";
      clearTimeout(checkTimer); checkTimer = setTimeout(() => { check(); showProblems(); showSerial(); }, 600);
      clearTimeout(commitTimer); commitTimer = setTimeout(flush, 1200);
    }
    function flush() {
      clearTimeout(commitTimer); commitTimer = null;
      if (!typed) return;
      typed = false; commit();
      const el = $("cd-saved"); if (el) el.textContent = "Kept in the circuit";
    }
    function onKey(e) {
      const ta = e.target;
      if (e.key === "Escape") { ta.dataset.free = "1"; $("cd-keys").textContent = "Tab now leaves the editor"; return; }
      if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (ta.dataset.free) return;   // after Esc, Tab moves on (no keyboard trap)
        e.preventDefault();
        const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, ls = v.lastIndexOf("\n", a - 1) + 1;
        if (a === b && !e.shiftKey) { ta.setRangeText("  ", a, b, "end"); }
        else {
          const block = v.slice(ls, b), out = e.shiftKey ? block.replace(/^ {1,2}/gm, "") : block.replace(/^/gm, "  ");
          ta.setRangeText(out, ls, b, "select");
        }
        onInput(); return;
      }
      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
        // the new line starts where this one does, two further in after a {
        const v = ta.value, a = ta.selectionStart, ls = v.lastIndexOf("\n", a - 1) + 1, line = v.slice(ls, a), ind = /^[ \t]*/.exec(line)[0] + (/\{\s*$/.test(line) ? "  " : "");
        e.preventDefault(); ta.setRangeText("\n" + ind, a, ta.selectionEnd, "end"); onInput(); return;
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); runSketch(); return; }
      if (e.key === "}" ) {
        const v = ta.value, a = ta.selectionStart, ls = v.lastIndexOf("\n", a - 1) + 1;
        if (/^ {2,}$/.test(v.slice(ls, a))) { e.preventDefault(); ta.setRangeText("}", a - 2, ta.selectionEnd, "end"); onInput(); }
      }
    }

    // ---- the serial monitor ----
    function showSerial() {
      const pre = $("cd-serial"), note = $("cd-serial-note"), baud = $("cd-baud"); if (!pre) return;
      const c = current(), run = M.run, busy = !!(S.tran && S.tran.job);
      const say = (html, cls) => { note.innerHTML = html; note.className = "cd-note" + (cls ? " " + cls : ""); note.hidden = !html; };
      pre.setAttribute("aria-busy", String(busy));
      baud.textContent = run && run.baud ? `${run.baud} baud` : "";
      $("btn-cd-copy").hidden = !(run && run.serial.length);
      $("cd-times-wrap").hidden = !(run && run.serial.length);
      if (!c) { pre.textContent = ""; say(""); return; }
      if (busy && M.fromHere) { pre.textContent = ""; say(`Running… ${Math.floor((S.tran.progress || 0) * 100)} %`); return; }
      if (L.starting) { pre.textContent = ""; say("Starting the live run…"); return; }
      if (M.runError) { pre.textContent = ""; say(`The run did not finish: ${escH(M.runError)} <button type="button" class="btn" data-act="run">Run again</button>`, "bad"); return; }
      if (!run) { pre.textContent = ""; say("Nothing yet. ▶ Run sketch runs the sketch with the circuit for the time set above; what it prints with Serial.print() appears here. <a href=\"help.html#sim-mcu\" target=\"_blank\" rel=\"noopener\">How it works</a>"); return; }
      let text = "";
      if (opts.times) { let open = false; run.serial.forEach(q => q.s.split(/(?<=\n)/).forEach((ln, i) => { text += (open && i === 0 ? "" : `[${q.t.toFixed(3)} s] `) + ln; open = !ln.endsWith("\n"); })); }
      else text = run.serial.map(q => q.s).join("");
      pre.textContent = text;
      const notes = [];
      if (L.on) notes.push(`Live: ${L.t.toFixed(1)} s${L.speed < 0.9 ? `, at ${L.speed < 0.095 ? L.speed.toFixed(2) : L.speed.toFixed(1)} of real time (the circuit takes longer to work out than it runs)` : ""}. Click a switch or a button on the sheet, turn a pot, type to the sketch below.`);
      else if (L.why) notes.push(`Run live stopped at ${L.t.toFixed(1)} s: ${escH(L.why)}.`);
      else if (M.stale) notes.push(`From the run before your last change. <button type="button" class="btn" data-act="run">Run again</button>`);
      if (!run.powered && !run.serial.length) notes.push(boardOf(c).power.usb ? "The board had no supply in this run, so the sketch did not start: power it from USB (Powered from, in the inspector), or feed its VIN or 5V pin." : "The board had no supply in this run, so the sketch did not start: feed its supply pins from the circuit (this board has no USB).");
      else if (run.boot) notes.push(`The board did not start its sketch: ${escH(run.boot)}.`);
      else if (!run.ok) notes.push("The sketch has errors, so it did not run.");
      if (run.doubt && !run.boot) notes.push(`The real board may not start: ${escH(run.doubt)}.`);
      else if (run.error) notes.push(`The sketch stopped at line ${run.error.line}: ${escH(run.error.msg)}.`);
      else if (!run.serial.length) notes.push(run.baud ? "The sketch printed nothing in this run." : "The sketch has no Serial.begin(), so it prints nothing.");
      if (run.ok && run.powered && !run.error && !run.boot) notes.push(`${run.loops ? `loop() ran ${run.loops.toLocaleString("en-US")} time${run.loops === 1 ? "" : "s"}` : run.setup ? "loop() was still in its first pass when the run ended" : "setup() was still running when the run ended"}${run.resets > 1 ? `, the board restarted ${run.resets - 1} time${run.resets === 2 ? "" : "s"} (its supply dropped)` : ""}. <button type="button" class="btn" data-act="plot">Show the waveforms</button>`);
      say(notes.join("<br>"), M.stale && !L.on ? "warn" : "");
      if (!L.on || pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40 || !L.scrolled) pre.scrollTop = pre.scrollHeight;
      L.scrolled = true;
    }

    // ---- the tools and the whole tab ----
    function syncTools() {
      const sel = $("cd-board"), ex = $("cd-example"), st = $("cd-stop"), c = current(), list = boards();
      if (sel && document.activeElement !== sel) {
        const html = list.length ? list.map(b => `<option value="${b.id}">${escH(nameOf(b))}</option>`).join("") : `<option value="">No board</option>`;
        if (sel.innerHTML !== html) sel.innerHTML = html;
        sel.value = c ? c.id : ""; sel.disabled = list.length < 2;
        sel.title = list.length < 2 ? "The board whose sketch is shown (this sheet has one)" : "The board whose sketch is shown";
      }
      if (ex && c) {
        const B = boardOf(c), html = `<option value="">Choose a sketch…</option>` + EXAMPLES.filter(x => exampleFits(x, B)).map(x => `<option value="${x.id}">${escH(x.name)}</option>`).join("");
        if (ex.innerHTML !== html) ex.innerHTML = html;
      }
      if (st && document.activeElement !== st) st.value = transient.opts.stop;
      const run = $("btn-cd-run"), busy = !!(S.tran && S.tran.job);
      if (run) run.textContent = busy ? `■ Stop · ${Math.floor((S.tran.progress || 0) * 100)} %` : "▶ Run sketch";
      const lv = $("btn-cd-live");
      if (lv) { lv.textContent = L.on || L.starting ? "■ Stop live" : "▶ Run live"; lv.classList.toggle("active", L.on); lv.setAttribute("aria-pressed", String(L.on)); }
      const send = $("cd-send"), sb = $("btn-cd-send"), hint = $("cd-send-hint");
      if (send) { send.disabled = !L.on; sb.disabled = !L.on; hint.textContent = L.on ? "Enter sends" : "Works while Run live is on"; }
      document.querySelectorAll('.bom-tools[data-for="code"] .cd-need').forEach(el => { el.hidden = !c; });
    }
    function build() {
      const host = $("cd-pane"); if (!host || M.built) return;
      M.built = true;
      host.innerHTML = `<div class="bom-empty" id="cd-empty" hidden><p>This sheet has no microcontroller board yet. Place one, wire its pins, and its sketch is written and run here. <a href="help.html#sim-mcu" target="_blank" rel="noopener">How it works</a></p>
          <p><button type="button" class="btn primary" data-add="uno">Add an Arduino UNO R3</button> <button type="button" class="btn" data-add="nano">Add an Arduino Nano</button> <button type="button" class="btn" data-add="esp32">Add an ESP32-DevKitC</button></p></div>
        <div class="cd-main" id="cd-main">
          <div class="cd-edit">
            <div class="cd-code"><div class="cd-gutter-box" aria-hidden="true"><pre id="cd-gutter"></pre></div>
              <div class="cd-area"><pre id="cd-hl" aria-hidden="true"></pre><textarea id="cd-text" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="Sketch" aria-describedby="cd-status cd-keys"></textarea></div></div>
            <div class="cd-foot"><span id="cd-status" class="cd-st" role="status" aria-live="polite"></span><span id="cd-saved" class="muted" role="status" aria-live="polite"></span><span id="cd-undo"></span><span id="cd-keys" class="muted">Tab indents · Esc, then Tab leaves the editor · Ctrl+Enter runs</span></div>
            <ul id="cd-problems" class="cd-problems" aria-label="Problems in the sketch" hidden></ul>
          </div>
          <div class="cd-side" role="region" aria-label="Serial monitor">
            <div class="cd-side-head"><b>Serial monitor</b><span id="cd-baud" class="muted"></span><span class="cd-grow"></span>
              <label id="cd-times-wrap" title="The simulation's time in front of each line" hidden><input type="checkbox" id="cd-times"> Time of each line</label>
              <button type="button" class="btn" id="btn-cd-copy" title="Copy everything the sketch printed" hidden>Copy output</button></div>
            <div id="cd-serial-note" class="cd-note" role="status" aria-live="polite"></div>
            <pre id="cd-serial" role="log" aria-label="What the sketch printed" tabindex="0"></pre>
            <form id="cd-send-form" class="cd-send" autocomplete="off">
              <label for="cd-send">To the sketch</label><input type="text" id="cd-send" aria-describedby="cd-send-hint" spellcheck="false" autocapitalize="off" disabled>
              <select id="cd-eol" class="tol-sel" title="What is sent after the text" aria-label="Line ending"><option value="nl">Newline</option><option value="">No line ending</option><option value="cr">Carriage return</option><option value="crnl">Both NL and CR</option></select>
              <button type="submit" class="btn" id="btn-cd-send" disabled>Send</button><span id="cd-send-hint" class="muted"></span>
            </form>
          </div>
        </div>`;
      const ta = $("cd-text");
      ta.addEventListener("input", onInput);
      ta.addEventListener("keydown", onKey);
      ta.addEventListener("scroll", scroll);
      ta.addEventListener("focus", () => { delete ta.dataset.free; $("cd-keys").textContent = "Tab indents · Esc, then Tab leaves the editor · Ctrl+Enter runs"; });
      ta.addEventListener("blur", flush);
      host.addEventListener("click", e => {
        const p = e.target.closest(".cd-prob"); if (p) { const q = M.problems[+p.dataset.k]; if (q && q.line) gotoLine(q.line); return; }
        const a = e.target.closest("[data-act]"); if (a) { if (a.dataset.act === "run") runSketch(); else if (a.dataset.act === "plot") showDock("transient"); else if (a.dataset.act === "undo" && M.undo) undoExample(); return; }
        const add = e.target.closest("[data-add]"); if (add) { startPlacing("mcu", { board: add.dataset.add }); setStatus("idle", "Click on the sheet to place the board"); }
      });
      $("cd-send-form").addEventListener("submit", e => { e.preventDefault(); sendSerial(); });
      $("cd-eol").value = opts.eol === undefined ? "nl" : opts.eol;
      $("cd-eol").addEventListener("change", e => { opts.eol = e.target.value; save(); });
      $("cd-times").checked = opts.times;
      $("cd-times").addEventListener("change", e => { opts.times = e.target.checked; save(); showSerial(); });
      $("btn-cd-copy").addEventListener("click", () => {
        const text = $("cd-serial").textContent;
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => setStatus("ok", "Serial output copied"), () => setStatus("warn", "The browser did not allow copying: select the text and press Ctrl+C"));
      });
    }
    // the tab drawn again: after an edit elsewhere (undo, another file, the board deleted) the editor follows
    function sync(force) {
      const host = $("cd-pane"); if (!host) return;
      syncTools();
      if (host.hidden) return;
      build();
      const sel = S.sel && S.sel.comps && S.sel.comps.size === 1 ? S.comps.find(k => S.sel.comps.has(k.id)) : null;
      if (sel && sel.type === "mcu" && sel.id !== M.id && document.activeElement !== $("cd-text")) pick(sel.id);
      const c = current();
      $("cd-empty").hidden = !!c; $("cd-main").hidden = !c;
      if (!c) { M.id = null; return; }
      if (M.id !== c.id) { M.id = c.id; M.run = null; M.runError = null; M.stale = false; force = true; }
      const ta = $("cd-text"), code = String(c.params.code || "");
      if (ta.value !== code || force) {
        if (ta.value !== code) ta.value = code;
        check(); showProblems(); showSerial();
      }
      syncTools();
    }
    function pick(id) { flush(); M.id = id; M.run = lastOf(id); M.runError = null; M.stale = false; M.undo = null; const u = $("cd-undo"); if (u) u.innerHTML = ""; }
    let lastResult = null;
    const lastOf = id => (lastResult && lastResult.mcu && lastResult.mcu[id]) || null;

    function loadExample(id) {
      const c = current(), x = EXAMPLES.find(q => q.id === id); if (!c || !x) return;
      flush();
      const was = String(c.params.code || ""), code = x.code || CadLib.MCU_BLINK;
      if (was === code) return;
      c.params.code = code; M.stale = !!M.run; commit(); sync(true);
      // the sketch that was there comes back with one press (and with Ctrl+Z on the sheet)
      M.undo = { id: c.id, code: was };
      $("cd-undo").innerHTML = `Example “${escH(x.name)}” loaded. <button type="button" class="btn" data-act="undo">Bring my sketch back</button>`;
      setStatus("ok", `${desig(c)}: example “${x.name}” loaded (Ctrl+Z brings the sketch back)`);
    }
    function undoExample() {
      const u = M.undo, c = u && S.comps.find(k => k.id === u.id); M.undo = null; $("cd-undo").innerHTML = "";
      if (!c) return;
      c.params.code = u.code; commit(); sync(true); $("cd-text").focus();
    }
    function openFile(file) {
      const c = current(); if (!c || !file) return;
      if (file.size > 400000) { setStatus("error", `${file.name} is too large for a sketch (400 kB at most)`); return; }
      file.text().then(text => {
        flush();
        const was = String(c.params.code || "");
        c.params.code = text.replace(/\r\n?/g, "\n"); c.params.file = file.name; M.stale = !!M.run; commit(); sync(true);
        M.undo = { id: c.id, code: was };
        $("cd-undo").innerHTML = `${escH(file.name)} opened. <button type="button" class="btn" data-act="undo">Bring my sketch back</button>`;
        setStatus("ok", `${desig(c)}: sketch ${file.name} opened`);
      }, () => setStatus("error", `${file.name} could not be read`));
    }
    function saveFile() {
      const c = current(); if (!c) return;
      flush();
      const name = c.params.file && /\.(ino|cpp|c|txt)$/i.test(c.params.file) ? c.params.file : `${(desig(c) || "sketch").replace(/[^\w.-]+/g, "_")}.ino`;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([String(c.params.code || "")], { type: "text/plain;charset=utf-8" }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("ok", `Saved ${name}`);
    }
    // the sketch checked before a run: with an error nothing runs, the first one is shown (the button stays pressable, it says why)
    function ready(c) {
      flush(); check(); showProblems();
      const bad = M.problems.find(p => p.kind === "err");
      if (bad) { if (bad.line) gotoLine(bad.line); else { const b = document.querySelector(".cd-prob.err"); if (b) b.focus(); } setStatus("error", `${desig(c)}: the sketch has an error${bad.line ? ` on line ${bad.line}` : ""}: ${bad.msg}`); return false; }
      return true;
    }
    function runSketch() {
      const c = current(); if (!c) return;
      if (S.tran && S.tran.job) { transient.stop(); return; }
      if (L.on || L.starting) stopLive();
      if (!ready(c)) return;
      const st = $("cd-stop"), v = st ? st.value.trim() : transient.opts.stop;
      if (!(parseEng(v) > 0)) { if (st) { st.setAttribute("aria-invalid", "true"); st.focus(); } setStatus("error", "Run for: type how long the sketch should run, in seconds (3, 500m, 0.2)"); return; }
      if (st) st.removeAttribute("aria-invalid");
      M.fromHere = true; M.runError = null; L.why = "";
      transient.setMode("tran"); transient.runFor(v);
      showSerial(); syncTools();
    }
    // a Transient run ended (cad-transient.js): what each board did
    function onTransient(result, error) {
      if (L.on || L.starting) stopLive("a Transient run took over");
      lastResult = result && result.ok ? result : null;
      root.McuState.clear();
      if (lastResult && lastResult.mcu) Object.keys(lastResult.mcu).forEach(id => root.McuState.set(id, lastResult.mcu[id].pins));
      const c = current();
      if (c) {
        M.run = lastOf(c.id); M.runError = lastResult ? null : (boards().length ? error || "the transient failed" : null); M.stale = false;
        // a run started here: the pins the sketch drove go to the plot, as logic traces
        if (M.fromHere && M.run) {
          const have = new Set((transient.shown() || []).map(q => q.expr.toUpperCase()));
          M.run.pins.filter(p => p.used).slice(0, 6).forEach(p => { const e = `D(${desig(c)}:${p.key})`; if (!have.has(e.toUpperCase())) transient.addTrace(e); });
        }
      }
      M.fromHere = false;
      check(); if (M.built) { showProblems(); showSerial(); syncTools(); }
      render();
    }
    // a simulation ended (the operating point, the steady state): the boards' pins as the sketch holds them
    // there light the lamps and the pin dots (not while a live run shows its own)
    function onSim(r) {
      if (L.on || L.starting || !r || !r.mcu) return;
      Object.keys(r.mcu).forEach(id => root.McuState.set(id, r.mcu[id].pins));
    }
    function progress() { if (M.built && !$("cd-pane").hidden) { showSerial(); syncTools(); } }
    // the circuit changed: the run shown is of the circuit before
    function changed() { if (L.on) { liveChanged(); return; } if ((M.run || M.runError) && !M.stale) { M.stale = true; if (M.built) showSerial(); } }

    // ---- Run live: the transient going on in a worker of its own, close to real time, until it is stopped ----
    // (sim-worker.js "live"; the engine's transientLive). The sheet shows it as it goes: the boards' pins and
    // lamps (McuState), the LEDs and relays (S.live, read by cad-anim.js), and a switch, button or pot moved on
    // the sheet changes its resistance in the running circuit. The Transient tab draws the last seconds.
    const LIVE_WIN = 5, LIVE_POINTS = 60000, LIVE_CHARS = 200000;
    const L = { on: false, starting: false, worker: null, seq: 0, wait: new Map(), t: 0, speed: 1, wall0: 0, chunks: [], dig: new Map(), ser: new Map(), last: null, netlist: null, sig: null, list: null, T: null, glow: [], plotAt: 0, serAt: 0, scrolled: false, gen: 0 };
    S.live = { on: false, leds: new Map(), relays: new Map() };
    root.McuState.shown = () => L.on || !!(S.anim && S.anim.on);
    const post = msg => new Promise(res => { const seq = ++L.seq; L.wait.set(seq, res); L.worker.postMessage(Object.assign({ kind: "live", seq }, msg)); });
    // an element as it is apart from a resistor's value: what must stay the same while the run goes on
    const sigOf = e => JSON.stringify(e.kind === "R" ? Object.assign({}, e, { r: 0 }) : e);
    function startLive() {
      const c = current(); if (!c || L.on || L.starting) return;
      if (S.tran && S.tran.job) transient.stop();
      if (!ready(c)) return;
      if (typeof Worker === "undefined") { setStatus("error", "Run live needs a browser with web workers"); return; }
      const T = topo();
      if (!T.hasGround) { setStatus("error", "Run live: add a ground symbol to the circuit first"); return; }
      const netlist = buildNetlist(), step = transient.opts.step ? parseEng(transient.opts.step) : 0, gen = ++L.gen;
      try { L.worker = new Worker(workerUrl); } catch (e) { setStatus("error", "Run live could not start its worker"); return; }
      L.worker.onmessage = e => { const res = L.wait.get(e.data.seq); if (res) { L.wait.delete(e.data.seq); res(e.data.result); } };
      L.worker.onerror = e => { if (e && e.preventDefault) e.preventDefault(); stopLive("the engine stopped" + (e && e.message ? ": " + e.message : ""), true); };
      Object.assign(L, { starting: true, t: 0, speed: 1, points: 0, traced: false, chunks: [], dig: new Map(), ser: new Map(), last: null, netlist, sig: netlist.elements.map(sigOf), list: transient.netNames(), T, plotAt: 0, serAt: 0, scrolled: false });
      // what lights by its current: each LED's (neon's) sense resistor
      L.glow = [];
      S.comps.forEach(k => { const e = (k.type === "led" || k.type === "vactrol" || k.type === "neon") && netlist.elements.find(x => x.id === k.id + "#rs"); if (e) L.glow.push({ id: k.id, a: e.nodes[0], b: e.nodes[1], r: e.r, abs: k.type === "neon" }); });
      M.run = null; M.runError = null; M.stale = false; L.why = "";
      setStatus("busy", "Run live: starting…"); showSerial(); syncTools();
      post({ op: "start", netlist, options: { tStop: 1, maxStep: step > 0 ? step : undefined, uic: transient.opts.start === "zero", currents: true, maxValues: 6e5 } }).then(r => {
        if (gen !== L.gen) return;
        L.starting = false;
        if (!r.ok) { stopLive(r.error || "the circuit could not start", true); return; }
        L.on = true; S.live.on = true; L.wall0 = performance.now();
        setStatus("ok", "Run live: the circuit runs until you stop it. Click a switch or a button, turn a pot, type to the sketch.");
        syncTools(); liveLoop(gen);
      });
    }
    function liveLoop(gen) {
      if (gen !== L.gen || !L.on) return;
      const now = performance.now(), want = (now - L.wall0) / 1000;
      if (want <= L.t + 2e-3) { setTimeout(() => liveLoop(gen), 12); return; }
      const t0 = L.t;
      post({ op: "run", until: want, wallMs: 40 }).then(r => {
        if (gen !== L.gen) return;
        const wall = (performance.now() - now) / 1000;
        liveTake(r);
        if (!L.on) return;
        // behind the clock: the run owes no more than a fifth of a second (it goes on slower than real time)
        const lag = (performance.now() - L.wall0) / 1000 - L.t;
        if (lag > 0.2) L.wall0 += (lag - 0.2) * 1000;
        if (wall > 0.01) L.speed += 0.2 * (Math.min(1, (L.t - t0) / wall) - L.speed);
        liveLoop(gen);
      });
    }
    // a piece of the run: the boards, the lights, the plot's window
    function liveTake(r) {
      if (r.t && r.t.length) {
        L.t = r.time; L.last = r;
        L.chunks.push(r);
        // the window: the last LIVE_WIN seconds, less where a fast PWM makes them more points than the plot can redraw
        L.points += r.t.length;
        while (L.chunks.length > 1 && (L.chunks[0].t[L.chunks[0].t.length - 1] < L.t - LIVE_WIN || L.points > LIVE_POINTS)) L.points -= L.chunks.shift().t.length;
        (r.digital || []).forEach(d => {
          let q = L.dig.get(d.name); if (!q) L.dig.set(d.name, q = { t: [], v: [] });
          for (let i = 0; i < d.t.length; i++) if (!q.t.length || d.t[i] > q.t[q.t.length - 1]) { q.t.push(d.t[i]); q.v.push(d.v[i]); }
          let k = 0; while (k + 1 < q.t.length && q.t[k + 1] <= L.t - LIVE_WIN) k++;
          if (k) { q.t.splice(0, k); q.v.splice(0, k); }
        });
        // each light's current, averaged over the piece (a PWM's brightness is its average)
        const t = r.t, span = t[t.length - 1] - t[0];
        L.glow.forEach(g => {
          const va = g.a ? r.nodes[g.a] : null, vb = g.b ? r.nodes[g.b] : null, at = i => { const v = ((va ? va[i] : 0) - (vb ? vb[i] : 0)) / g.r; return g.abs ? Math.abs(v) : v; };
          let sum = 0; for (let i = 1; i < t.length; i++) sum += (at(i) + at(i - 1)) / 2 * (t[i] - t[i - 1]);
          S.live.leds.set(g.id, span > 0 ? sum / span : at(t.length - 1));
        });
        Object.keys(r.latches || {}).forEach(id => { const h = id.indexOf("#"); S.live.relays.set(h < 0 ? id : id.slice(0, h), r.latches[id] > 0.5); });
      }
      if (r.mcu) Object.keys(r.mcu).forEach(id => {
        const rep = r.mcu[id]; let acc = L.ser.get(id); if (!acc) L.ser.set(id, acc = { list: [], size: 0 });
        rep.serial.forEach(q => { acc.list.push(q); acc.size += q.s.length; });
        while (acc.size > LIVE_CHARS && acc.list.length > 1) acc.size -= acc.list.shift().s.length;
        root.McuState.set(id, rep.pins);
        rep.serial = acc.list;
      });
      const c = current();
      if (c && r.mcu && r.mcu[c.id]) M.run = r.mcu[c.id];
      // the pins the sketch drives go to the plot, as logic traces (once they are known)
      if (c && M.run && !L.traced && M.run.setup && L.t > 0.05) {
        L.traced = true;
        const have = new Set((transient.shown() || []).map(q => q.expr.toUpperCase()));
        M.run.pins.filter(p => p.used).slice(0, 6).forEach(p => { const e = `D(${desig(c)}:${p.key})`; if (!have.has(e.toUpperCase())) transient.addTrace(e); });
      }
      if (r.ok === false) { stopLive(r.error || "the run failed", true); return; }
      const now = performance.now();
      if (M.built && !$("cd-pane").hidden && now - L.serAt > 120) { L.serAt = now; showSerial(); }
      const tp = $("tr-pane");
      if (tp && !tp.hidden && now - L.plotAt > 250) { L.plotAt = now; transient.live(liveResult(), L.list, L.T); }
      render();
    }
    // the window's pieces as one run, for the Transient tab
    function liveResult() {
      const cs = L.chunks, n = cs.reduce((q, c) => q + c.t.length, 0), first = cs[0];
      const cat = (pick, F) => { const a = new F(n); let o = 0; cs.forEach(c => { a.set(pick(c), o); o += c.t.length; }); return a; };
      const currents = {};
      Object.keys(first.currents).forEach(id => { currents[id] = cat(c => c.currents[id], Float32Array); });
      const mcu = {};
      if (L.last && L.last.mcu) Object.keys(L.last.mcu).forEach(id => { mcu[id] = L.last.mcu[id]; });
      const t = cat(c => c.t, Float64Array);
      return { ok: true, t, nodes: first.nodes.map((a, k) => (a ? cat(c => c.nodes[k], Float32Array) : null)), currents, points: n,
        pinI: first.pinI ? { ids: first.pinI.ids, vals: first.pinI.vals.map((_, k) => cat(c => c.pinI.vals[k], Float32Array)) } : null,
        digital: [...L.dig].map(([name, q]) => ({ name, t: Float64Array.from(q.t), v: Uint8Array.from(q.v) })), mcu,
        steps: n, rejected: 0, tStop: L.t, tStart: t[0], elapsedMs: 0 };
    }
    // why: said in the status line when the run stopped by itself; bad: it failed
    function stopLive(why, bad) {
      const was = L.on || L.starting;
      L.gen++; L.on = false; L.starting = false; S.live.on = false; S.live.leds.clear(); S.live.relays.clear();
      if (L.worker) { L.worker.onmessage = L.worker.onerror = null; L.worker.terminate(); L.worker = null; }
      L.wait.clear();
      if (!was) return;
      if (L.chunks.length) { const res = liveResult(); lastResult = res; transient.live(res, L.list, L.T); transient.liveEnd(); }
      L.chunks = [];
      if (bad) M.runError = why; else L.why = why || "";
      setStatus(bad ? "error" : "ok", `Run live stopped at ${L.t.toFixed(1)} s${why ? ": " + why : ""}`);
      check(); if (M.built) { showProblems(); showSerial(); syncTools(); }
      render();
    }
    // the circuit changed while it runs: a resistor's new value goes into the run (a switch, a button, a pot);
    // anything else is another circuit, and the run stops
    function liveChanged() {
      if (!L.on) return;
      const nl = buildNetlist(), els = nl.elements, old = L.netlist.elements;
      if (els.length !== old.length || els.some((e, k) => sigOf(e) !== L.sig[k])) { stopLive("the circuit or the sketch changed. Press ▶ Run live to run the new one"); M.stale = false; if (M.built) showSerial(); return; }
      const list = [];
      els.forEach((e, k) => { if (e.kind === "R" && e.r !== old[k].r) list.push({ id: e.id, r: e.r }); });
      if (list.length) { L.netlist = nl; post({ op: "patch", list }); }
    }
    function sendSerial() {
      const c = current(), el = $("cd-send"); if (!c || !el || !L.on) return;
      const eol = { nl: "\n", cr: "\r", crnl: "\r\n" }[$("cd-eol").value] || "", text = el.value + eol;
      if (!text) return;
      post({ op: "serial", id: c.id, text }).then(r => { if (r && r.ok === false) setStatus("warn", `${desig(c)}: the sketch is not running, so the text was not taken`); });
      el.value = ""; el.focus();
    }
    const toggleLive = () => { if (L.on || L.starting) stopLive(); else startLive(); };

    function init() {
      const sel = $("cd-board"), ex = $("cd-example"), st = $("cd-stop"), file = $("cd-file");
      if (sel) sel.addEventListener("change", () => { pick(sel.value); sync(true); });
      if (ex) ex.addEventListener("change", () => { const v = ex.value; ex.value = ""; if (v) loadExample(v); });
      if (st) st.addEventListener("change", () => { const v = st.value.trim(); if (parseEng(v) > 0) { st.removeAttribute("aria-invalid"); transient.opts.stop = v; const t = $("tr-stop"); if (t) t.value = v; } else st.setAttribute("aria-invalid", "true"); });
      const bo = $("btn-cd-open"), bs = $("btn-cd-save"), br = $("btn-cd-run");
      if (bo && file) { bo.addEventListener("click", () => file.click()); file.addEventListener("change", () => { openFile(file.files[0]); file.value = ""; }); }
      if (bs) bs.addEventListener("click", saveFile);
      if (br) br.addEventListener("click", runSketch);
      const bl = $("btn-cd-live"); if (bl) bl.addEventListener("click", toggleLive);
      sync();
    }
    // the inspector's Edit code button: the tab, on this board
    function open(c) { if (c) pick(c.id); showDock("code"); sync(true); const ta = $("cd-text"); if (ta) ta.focus(); }
    return { init, render: sync, open, onTransient, onSim, progress, changed, startLive, stopLive, live: L, check: () => { check(); return M.problems; }, problems: () => M.problems, runSketch, loadExample, current, examples: EXAMPLES, state: M };
  }
  CadMcu.highlight = highlight; CadMcu.EXAMPLES = EXAMPLES; CadMcu.exampleFits = exampleFits;
  root.CadMcu = CadMcu;
})(typeof window !== "undefined" ? window : globalThis);
