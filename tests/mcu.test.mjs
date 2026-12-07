/**
 * Microcontroller boards (mcu-boards.js), their sketch interpreter (mcu-sketch.js) and the boards in the
 * simulation (sim-digital.js MCU, sim-engine.js): the Arduino language's arithmetic at each chip's widths,
 * the Arduino functions against a mock board, and the phase-1 acceptance circuits in the free transient
 * (Blink's period, analogRead of a divider, analogWrite's frequencies and duty, a pull-up, the ESP32's
 * LEDC and DAC, the operating point the other analyses use) (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, B = globalThis.McuBoards, K = globalThis.McuSketch;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// a sketch run against a mock board: the pins' voltages given, what it did recorded
// (dt: the most the mock's time moves at once, for inputs that change by themselves; kept: what outlives the run)
function run(code, { board = "uno", tStop = 1, volts = {}, input = "", dt = Infinity, kept = null } = {}) {
  const b = B.get(board), c = K.compile(code, b);
  if (!c.ok) return { errors: c.errors };
  const ev = []; let now = 0;
  const v = k => (typeof volts[k] === "function" ? volts[k](now) : volts[k] || 0);
  const host = { mode: (k, m) => ev.push([now, "mode", k, m]), write: (k, x) => ev.push([now, "write", k, x]), latch: () => {}, pwm: (k, f, d) => ev.push([now, "pwm", k, f, d]), dac: (k, s) => ev.push([now, "dac", k, s]),
    read: k => (v(k) > b.elec.vcc / 2 ? 1 : 0), volts: v, vcc: () => b.elec.vcc, aref: () => b.elec.vcc };
  if (kept) host.store = (name, make) => kept[name] || (kept[name] = make());
  const r = c.start(host); if (input) r.input(input);
  let t = 0, soft = 0;
  for (let k = 0; k < 5e6 && t < tStop; k++) {
    now = t;
    if (r.poll(t)) soft = t;
    if (t >= soft) { const w = r.step(t, 1e-4); if (w === Infinity) break; soft = Math.max(w, t); }
    t = Math.max(t, Math.min(soft, r.alarm, t + dt));
  }
  return { ev, notes: r.notes, out: r.serial.map(x => x.s).join(""), error: r.error, warnings: r.warnings.concat(c.warnings.map(w => w.msg)), loops: r.loops };
}
const lines = r => r.out.trim().split("\n");
const sketch = body => `void setup() { Serial.begin(9600);\n${body}\n}\nvoid loop() {}`;

test("the boards: widths, pins and constants", () => {
  assert.deepEqual(B.list.map(b => b.id), ["uno", "nano", "mega", "leonardo", "micro", "promini5", "promini3", "unor4", "esp32", "esp32s3", "esp32c3", "wroom32e", "xiaoc3", "nodemcu", "d1mini", "pico", "xiaorp2040", "atmega328p", "atmega328p8", "attiny85", "attiny85_1"]);
  const uno = B.get("uno"), nano = B.get("nano"), esp = B.get("esp32");
  assert.equal(uno.chip, "ATmega328P"); assert.equal(uno.int, 16); assert.equal(esp.int, 32);
  assert.equal(uno.pinOf(13), "D13"); assert.equal(uno.pinOf(14), "A0"); assert.equal(uno.adcPin(0), "A0"); assert.equal(uno.adcPin(15), "A1");
  assert.equal(uno.pinOf(20), null); assert.equal(nano.adcPin(20), "A6"); assert.equal(nano.pinOf(20), null, "A6 of the Nano is analogue only");
  assert.match(nano.why(20), /analogue input only/);
  assert.equal(esp.pinOf(6), null); assert.match(esp.why(6), /flash/);
  assert.equal(esp.canOutput("IO34"), false); assert.equal(esp.canPull("IO34", 2), false); assert.equal(esp.consts.A0, 36);
  assert.deepEqual(Object.keys(uno.pwm), ["D3", "D5", "D6", "D9", "D10", "D11"]);
});

test("integer arithmetic at the chip's widths: 16-bit int on the AVR, 32-bit on the ESP32", () => {
  const body = `int a = 32767; a++; Serial.println(a); unsigned int u = 65535; u += 2; Serial.println(u); Serial.println(1000 * 60); Serial.println(200 * 200);
    long l = 100000L * 3; Serial.println(l); byte b = 250; b += 10; Serial.println(b); Serial.println(sizeof(int)); Serial.println(7 / 2); Serial.println(-7 % 3); Serial.println(7 / 2.0);
    unsigned long big = 4000000000UL; Serial.println(big + 500000000UL); word w = 60000; Serial.println(w + 6000); Serial.println(1 << 15); Serial.println(1L << 20);`;
  assert.deepEqual(lines(run(sketch(body))), ["-32768", "1", "-5536", "-25536", "300000", "4", "2", "3", "-1", "3.50", "205032704", "464", "-32768", "1048576"]);
  assert.deepEqual(lines(run(sketch(body), { board: "esp32" })).slice(0, 7), ["32768", "65537", "60000", "40000", "300000", "4", "4"]);
});

test("floats are 32 bit on the AVR, doubles 64 bit on the ESP32; printing follows Arduino's", () => {
  const body = `float q = 16777216.0; q += 1; Serial.println(q, 1); double d = 1.0 / 3; Serial.println(d, 10); Serial.println(1.0f / 3, 4); Serial.println(255, HEX); Serial.println(5, BIN); Serial.print(3.14159, 3); Serial.println();`;
  const avr = lines(run(sketch(body))), esp = lines(run(sketch(body), { board: "esp32" }));
  assert.equal(avr[0], "16777216.0"); assert.equal(avr[1], "0.3333333433", "an AVR's double is a float"); assert.equal(esp[1], "0.3333333333");
  assert.deepEqual(avr.slice(2), ["0.3333", "FF", "101", "3.142"]);
});

test("arrays, structs, enums, references, strings, control flow", () => {
  const r = run(`
#define N 5
const int pins[] = {2, 3, 4, 5, 6};
int buf[N]; int grid[2][3] = {{1, 2, 3}, {4, 5, 6}};
struct Pt { int x; float y; };
Pt pts[2] = {{1, 2.5}, {3, 4.5}};
enum State { IDLE, RUN = 5, STOP };
State st = IDLE;
int sum(int *a, int n) { int s = 0; for (int i = 0; i < n; i++) s += a[i]; return s; }
void bump(int &v) { v += 10; }
void fill(char b[]) { b[0] = 'z'; b[1] = 0; }
int fact(int n) { return n <= 1 ? 1 : n * fact(n - 1); }
void setup() { Serial.begin(9600);
  for (int i = 0; i < N; i++) buf[i] = i * i;
  Serial.println(sum(buf, N)); int q = 1; bump(q); Serial.println(q); Serial.println(later(4)); Serial.println(fact(7)); Serial.println(grid[1][2]); Serial.println(sizeof(grid));
  Pt p = pts[1]; p.x += 5; Serial.print(p.x); Serial.print(' '); Serial.println(pts[1].x + pts[0].y);
  st = STOP; switch (st) { case IDLE: Serial.println("idle"); break; case STOP: Serial.println("stop"); default: Serial.println("fall"); }
  String s = "abc"; s += 12; s += String(3.14159, 3); Serial.println(s); Serial.println(s.length()); Serial.println(s.substring(1, 3)); Serial.println(String("12").toInt() + 1);
  char txt[16]; sprintf(txt, "%03d-%s", 7, "ok"); Serial.println(txt); char b[4]; fill(b); Serial.println(b);
  int i = 5; int j = i++ + ++i; Serial.println(j); int k = 0; do { k += 3; } while (k < 10); Serial.println(k);
  for (int a = 0, c = 10; a < c; a += 3, c--) { if (a == 3) continue; Serial.print(a); Serial.print(','); } Serial.println();
  byte reg = 0; bitSet(reg, 3); bitWrite(reg, 0, 1); Serial.println(reg, BIN); Serial.println(map(512, 0, 1023, 0, 255)); Serial.println(constrain(300, 0, 255)); Serial.println(pins[2]);
}
int later(int v) { return v * 2; }
void loop() {}`);
  assert.equal(r.error, null);
  assert.deepEqual(lines(r), ["30", "11", "8", "5040", "6", "12", "8 5.50", "stop", "fall", "abc123.142", "10", "bc", "13", "007-ok", "z", "12", "12", "0,6,", "1001", "127", "255", "4"]);
});

test("mistakes are reported with their line, in plain words", () => {
  const err = code => run(code).errors[0];
  assert.match(err("void setup() {\n  int x = 5\n  Serial.println(x);\n}\nvoid loop() {}").msg, /expected ";"/);
  assert.equal(err("void setup() {\n  int x = 5\n  Serial.println(x);\n}\nvoid loop() {}").line, 3);
  assert.match(err("void setup() { foo(3); } void loop() {}").msg, /foo\(\) is not declared/);
  assert.match(err("void setup() {}").msg, /needs a loop\(\)/);
  assert.match(err("#include <Keypad.h>\nvoid setup() {} void loop() {}").msg, /Keypad is not in the simulation yet/);
  assert.match(err("Servo s;\nvoid setup() {} void loop() {}").msg, /Servo needs #include <Servo\.h>/);
  assert.match(err("void setup() { EEPROM.write(0, 1); } void loop() {}").msg, /EEPROM needs #include <EEPROM\.h>/);
  assert.match(err("class Foo { }; void setup() {} void loop() {}").msg, /class is not supported/);
  assert.match(err("void setup() { ADMUX = 1; } void loop() {}").msg, /ADMUX: this register is not in the simulation/);
  assert.match(run("void setup() { PORTB = 1; } void loop() {}", { board: "esp32" }).errors[0].msg, /register of the AVR boards/);
  assert.match(err("ISR(TIMER0_OVF_vect) {}\nvoid setup() {} void loop() {}").msg, /millis\(\)/);
  assert.match(err("ISR(ADC_vect) {}\nvoid setup() {} void loop() {}").msg, /the simulation runs the timer vectors/);
  assert.match(run("ISR(TIMER1_COMPA_vect) {}\nvoid setup() {} void loop() {}", { board: "esp32" }).errors[0].msg, /ISR\(\) belongs to the AVR boards/);
  assert.match(err("void setup() { timerBegin(1000); } void loop() {}").msg, /ESP32 function/);
  assert.match(err("void tick(int a) {}\nvoid setup() { attachInterrupt(0, tick, RISING); } void loop() {}").msg, /takes arguments/);
  assert.match(err("int x;\nvoid setup() { attachInterrupt(0, x, RISING); } void loop() {}").msg, /needs the name of a function/);
  // at run time: the line the sketch stopped on
  const r = run("int a[3];\nint n = 5;\nvoid setup() {\n  a[n] = 1;\n}\nvoid loop() {}");
  assert.equal(r.error.line, 4); assert.match(r.error.msg, /index 5 is outside the array/);
  assert.match(run("void setup() { pinMode(34, OUTPUT); } void loop() {}", { board: "esp32" }).error.msg, /input-only/);
  assert.match(run("void setup() { digitalWrite(6, 1); } void loop() {}", { board: "esp32" }).error.msg, /flash memory/);
  // a library that only talks to the outside: it does nothing, with a note
  const w = run("#include <BluetoothSerial.h>\nBluetoothSerial bt;\nvoid setup() { bt.begin(\"amp\"); Serial.begin(9600); Serial.println(F(\"ok\")); }\nvoid loop() {}", { board: "esp32" });
  assert.equal(w.out, "ok\n"); assert.equal(w.warnings.length, 1); assert.match(w.warnings[0], /does nothing in the simulation/);
});

test("time, pins and Serial against a mock board", () => {
  const blink = run("void setup() { pinMode(LED_BUILTIN, OUTPUT); } void loop() { digitalWrite(LED_BUILTIN, HIGH); delay(1000); digitalWrite(LED_BUILTIN, LOW); delay(1000); }", { tStop: 4.5 });
  const w = blink.ev.filter(e => e[1] === "write");
  assert.deepEqual(w.map(e => e[3]), [1, 0, 1, 0, 1]);
  near(w[2][0] - w[0][0], 2, 1e-4, "Blink's period");
  // analogRead of 2.5 V on a 5 V board, analogWrite's two timers
  const a = run("void setup() { Serial.begin(9600); } void loop() { int v = analogRead(A0); Serial.println(v); analogWrite(9, v / 4); analogWrite(5, 128); delay(100); }", { tStop: 0.05, volts: { A0: 2.5 } });
  assert.equal(lines(a)[0], "512");
  const p9 = a.ev.find(e => e[1] === "pwm" && e[2] === "D9"), p5 = a.ev.find(e => e[1] === "pwm" && e[2] === "D5");
  near(p9[3], 490.2, 0.05, "pin 9's PWM frequency"); near(p9[4], 128 / 255, 1e-6, "pin 9's duty"); near(p5[3], 976.56, 0.05, "pin 5's PWM frequency"); near(p5[4], 129 / 256, 1e-6, "pin 5's duty");
  // millis() without delay, serial input
  const m = run("unsigned long last = 0; int n = 0; void setup() { Serial.begin(9600); } void loop() { if (millis() - last >= 100) { last += 100; Serial.println(++n); } }", { tStop: 0.55 });
  assert.deepEqual(lines(m), ["1", "2", "3", "4", "5"]);
  assert.equal(run("void setup() { Serial.begin(9600); } void loop() { if (Serial.available()) { int v = Serial.parseInt(); Serial.println(v * 2); } delay(10); }", { tStop: 0.1, input: "21\n" }).out, "42\n");
  // the ESP32's LEDC, DAC and 12-bit ADC (11 dB: about 0.13 to 3.15 V)
  const e = run("void setup() { Serial.begin(115200); ledcAttach(18, 5000, 10); ledcWrite(18, 512); dacWrite(25, 128); Serial.println(analogRead(34)); } void loop() {}", { board: "esp32", volts: { IO34: 1.65 } });
  near(+lines(e)[0], 2048, 2048 * 0.03, "analogRead of 1.65 V");
  const led = e.ev.filter(x => x[1] === "pwm").pop(); assert.equal(led[3], 5000); near(led[4], 0.5, 1e-9, "LEDC duty");
  near(e.ev.find(x => x[1] === "dac")[3], 128 / 255, 1e-9, "the DAC's share");
});

// ---- phase 2: interrupts, timers, registers, the libraries the simulation runs ----
const sq = (f, lo = 0, hi = 5) => t => ((t * f) % 1 < 0.5 ? hi : lo);
const pwms = (r, key) => r.ev.filter(e => e[1] === "pwm" && e[2] === key);

test("attachInterrupt: a 1 kHz square on pin 2 is counted edge by edge; noInterrupts() holds the routine back", () => {
  const code = mode => `volatile unsigned long n = 0; volatile unsigned long first = 0, last = 0;
void onEdge() { if (!n) first = micros(); last = micros(); n++; }
void setup() { Serial.begin(115200); Serial.println(digitalPinToInterrupt(3)); Serial.println(digitalPinToInterrupt(7)); attachInterrupt(digitalPinToInterrupt(2), onEdge, ${mode}); }
void loop() { delay(500); noInterrupts(); unsigned long c = n, a = first, b = last; n = 0; interrupts(); Serial.print(c); Serial.print(' '); Serial.println(c > 1 ? (b - a) / (c - 1) : 0); }`;
  const r = run(code("RISING"), { tStop: 1.01, volts: { D2: sq(1000) }, dt: 50e-6 });
  assert.equal(r.error, null);
  const l = lines(r); assert.deepEqual(l.slice(0, 2), ["1", "-1"]);
  l.slice(2).forEach(q => { const [c, per] = q.split(" ").map(Number); near(c, 500, 1, "rising edges in 500 ms"); near(per, 1000, 4, "their spacing in microseconds"); });
  near(+lines(run(code("CHANGE"), { tStop: 0.51, volts: { D2: sq(1000) }, dt: 50e-6 }))[2].split(" ")[0], 1000, 2, "every edge with CHANGE");
  near(+lines(run(code("FALLING"), { tStop: 0.51, volts: { D2: sq(1000) }, dt: 50e-6 }))[2].split(" ")[0], 500, 1, "falling edges");
  // held back: edges during noInterrupts() leave one flag, served at interrupts()
  const h = run("volatile int n = 0; void hit() { n++; }\nvoid setup() { Serial.begin(9600); attachInterrupt(0, hit, RISING); noInterrupts(); delay(20); Serial.println(n); interrupts(); Serial.println(n); detachInterrupt(0); delay(20); Serial.println(n); }\nvoid loop() {}", { tStop: 0.1, volts: { D2: sq(1000) }, dt: 50e-6 });
  assert.deepEqual(lines(h), ["0", "1", "1"]);
  // the usual slips, said plainly
  assert.match(run("void f() {}\nvoid setup() { attachInterrupt(2, f, RISING); } void loop() {}").error.msg, /interrupts on pins 2 and 3 only.*digitalPinToInterrupt\(2\)/);
  assert.match(run("void f() { delay(5); }\nvoid setup() { attachInterrupt(0, f, RISING); } void loop() {}", { tStop: 0.01, volts: { D2: sq(1000) }, dt: 50e-6 }).error.msg, /delay\(\) does not work inside an interrupt/);
  assert.match(run("void f() { while (1) {} }\nvoid setup() { attachInterrupt(0, f, RISING); } void loop() {}", { tStop: 0.01, volts: { D2: sq(1000) }, dt: 50e-6 }).error.msg, /more than 10 ms/);
});

test("the AVR's registers: ports, timer 1 in CTC with its ISR, PWM frequency by prescaler and by ICR1, INT0 and pin change by register", () => {
  // DDRB/PORTB/PINB against pinMode/digitalWrite
  const p = run("void setup() { Serial.begin(9600); DDRB |= _BV(DDB5) | _BV(DDB0); PORTB |= (1 << PORTB5); PORTB &= ~(1 << PORTB5); PINB = _BV(PINB0); pinMode(10, OUTPUT); digitalWrite(10, HIGH); Serial.println(PORTB, BIN); Serial.println(DDRB, BIN); PORTD |= _BV(PD4); Serial.println(PIND & _BV(PD7) ? 1 : 0); }\nvoid loop() {}", { volts: { D7: 5 } });
  assert.equal(p.error, null);
  assert.deepEqual(p.ev.filter(e => e[1] === "write").map(e => [e[2], e[3]]), [["D13", 1], ["D13", 0], ["D8", 1], ["D10", 1]]);
  assert.deepEqual(p.ev.filter(e => e[1] === "mode").map(e => [e[2], e[3]]), [["D8", 1], ["D13", 1], ["D10", 1], ["D4", 2]], "a PORT bit of an input pin is its pull-up");
  assert.deepEqual(lines(p), ["101", "100101", "1"]);
  // timer 1, CTC at 1 kHz (16 MHz / 64 / 250), its compare interrupt toggles the LED and counts
  const t1 = run(`volatile unsigned int ticks = 0;
ISR(TIMER1_COMPA_vect) { ticks++; PINB = _BV(PINB5); }
void setup() { Serial.begin(9600); pinMode(13, OUTPUT); cli(); TCCR1A = 0; TCCR1B = 0; TCNT1 = 0; OCR1A = 249; TCCR1B |= (1 << WGM12) | (1 << CS11) | (1 << CS10); TIMSK1 |= (1 << OCIE1A); sei(); }
void loop() { delay(250); Serial.println(ticks); }`, { tStop: 1.01 });
  assert.equal(t1.error, null); assert.deepEqual(lines(t1), ["250", "500", "750", "1000"]);
  const tg = t1.ev.filter(e => e[1] === "write" && e[2] === "D13"); near(tg[11][0] - tg[1][0], 0.01, 1e-6, "ten toggles, 1 ms apart");
  // analogWrite after a prescaler change: 31.4 kHz on pin 9; fast PWM with ICR1 as its top: 20 kHz, 25 %
  const f = run("void setup() { TCCR1B = (TCCR1B & 0xF8) | 1; analogWrite(9, 64); analogWrite(3, 64); }\nvoid loop() {}");
  near(pwms(f, "D9").pop()[3], 16e6 / 510, 0.5, "pin 9 at prescaler 1"); near(pwms(f, "D9").pop()[4], 64 / 255, 1e-9, "its duty"); near(pwms(f, "D3").pop()[3], 490.2, 0.05, "timer 2 is untouched");
  const g = run("void setup() { pinMode(9, OUTPUT); pinMode(10, OUTPUT); TCCR1A = _BV(COM1A1) | _BV(COM1B1) | _BV(COM1B0) | _BV(WGM11); TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS10); ICR1 = 799; OCR1A = 199; OCR1B = 199; }\nvoid loop() {}");
  near(pwms(g, "D9").pop()[3], 20000, 1e-6, "16 MHz / 800"); near(pwms(g, "D9").pop()[4], 0.25, 1e-9, "200 of 800"); near(pwms(g, "D10").pop()[4], 0.75, 1e-9, "the inverted output");
  // a square wave by toggling OC2A in CTC: 16 MHz / 32 / 250 / 2 = 1 kHz
  const sqw = run("void setup() { pinMode(11, OUTPUT); TCCR2A = _BV(COM2A0) | _BV(WGM21); TCCR2B = _BV(CS21) | _BV(CS20); OCR2A = 249; }\nvoid loop() {}");
  near(pwms(sqw, "D11").pop()[3], 1000, 1e-6, "OC2A toggling"); near(pwms(sqw, "D11").pop()[4], 0.5, 1e-9, "a square");
  // TCNT1 counts: 16 MHz / 8 over 10 ms is 20000
  near(+lines(run("void setup() { Serial.begin(9600); TCCR1A = 0; TCCR1B = _BV(CS11); TCNT1 = 0; delay(10); Serial.println(TCNT1); }\nvoid loop() {}"))[0], 20000, 40, "TCNT1 after 10 ms");
  // INT0 and a pin-change group set by their registers
  const ext = run(`volatile int a = 0, b = 0;
ISR(INT0_vect) { a++; }
ISR(PCINT1_vect) { b++; }
void setup() { Serial.begin(9600); EICRA = _BV(ISC01); EIMSK = _BV(INT0); PCICR = _BV(PCIE1); PCMSK1 = _BV(PCINT9); }
void loop() { delay(100); Serial.print(a); Serial.print(' '); Serial.println(b); }`, { tStop: 0.11, volts: { D2: sq(100), A1: sq(200), A0: sq(700) }, dt: 100e-6 });
  assert.equal(ext.error, null);
  const [a, b] = lines(ext)[0].split(" ").map(Number); near(a, 10, 1, "falling edges of 100 Hz in 100 ms"); near(b, 40, 1, "every edge of 200 Hz on A1 (A0 is masked out)");
  assert.match(run("void setup() { TIMSK1 = _BV(OCIE1A); } void loop() {}").warnings.join(), /no ISR\(TIMER1_COMPA_vect\)/);
});

test("pulseIn, shiftOut, shiftIn", () => {
  // a 1.5 ms pulse every 20 ms (a servo signal) on pin 7
  const pulse = t => ((t % 0.02) < 1.5e-3 ? 5 : 0);
  const r = run("void setup() { Serial.begin(9600); Serial.println(pulseIn(7, HIGH)); Serial.println(pulseIn(7, LOW)); Serial.println(pulseIn(8, HIGH, 30000)); Serial.println(millis()); }\nvoid loop() {}", { tStop: 0.2, volts: { D7: pulse }, dt: 10e-6 });
  assert.equal(r.error, null);
  const l = lines(r).map(Number); near(l[0], 1500, 12, "the high pulse"); near(l[1], 18500, 12, "the low time"); assert.equal(l[2], 0, "nothing on pin 8: the timeout"); assert.ok(l[3] >= 90 && l[3] < 93, `21.5 ms, to 60 ms, then the 30 ms timeout (${l[3]})`);
  const so = run("void setup() { pinMode(4, OUTPUT); pinMode(5, OUTPUT); shiftOut(4, 5, MSBFIRST, 0xA5); shiftOut(4, 5, LSBFIRST, 0x01); }\nvoid loop() {}");
  const bits = []; let d = 0; so.ev.filter(e => e[1] === "write").forEach(e => { if (e[2] === "D4") d = e[3]; else if (e[3] === 1) bits.push(d); });
  assert.equal(bits.join(""), "1010010110000000");
  assert.equal(lines(run("void setup() { Serial.begin(9600); pinMode(5, OUTPUT); Serial.println(shiftIn(4, 5, MSBFIRST)); }\nvoid loop() {}", { volts: { D4: 5 } }))[0], "255");
});

test("Servo: 50 Hz, 1.5 ms from attach(), write() in degrees or microseconds", () => {
  const r = run("#include <Servo.h>\nServo s; Servo arm[2];\nvoid setup() { Serial.begin(9600); s.attach(9); delay(100); s.write(0); delay(100); s.write(180); delay(100); s.write(90); Serial.println(s.read()); s.writeMicroseconds(1000); Serial.println(s.readMicroseconds()); arm[1].attach(6, 1000, 2000); arm[1].write(180); Serial.println(s.attached() + arm[0].attached()); s.detach(); }\nvoid loop() {}");
  assert.equal(r.error, null);
  const p = pwms(r, "D9"); p.forEach(e => assert.equal(e[3], 50));
  [1500, 544, 2400, 1472, 1000].forEach((us, i) => near(p[i][4] * 20000, us, 1e-6, `pulse ${i}`));
  near(pwms(r, "D6").pop()[4] * 20000, 2000, 1e-6, "attach(pin, min, max)");
  assert.deepEqual(lines(r), ["90", "1000", "1"]);
  assert.deepEqual(r.ev.filter(e => e[1] === "write" && e[2] === "D9").pop().slice(2), ["D9", 0], "detach() leaves the pin low");
  const e = run("#include <ESP32Servo.h>\nServo s;\nvoid setup() { s.setPeriodHertz(50); s.attach(18, 500, 2500); s.write(90); }\nvoid loop() {}", { board: "esp32" });
  assert.equal(e.error, null); near(pwms(e, "IO18").pop()[4] * 20000, 1500, 1e-6, "the ESP32's servo");
});

test("EEPROM and Preferences: bytes, get/put of numbers and structs, what a reset keeps", () => {
  const code = `#include <EEPROM.h>
struct Cfg { int gain; float bias; byte ch[3]; };
void setup() { Serial.begin(9600);
  Serial.println(EEPROM.read(0)); Serial.println(EEPROM.length());
  byte boots = EEPROM.read(0) == 255 ? 0 : EEPROM.read(0); EEPROM.write(0, boots + 1); Serial.println(EEPROM[0]);
  Cfg c = {-7, 1.25, {1, 2, 3}}; EEPROM.put(10, c); Cfg d; EEPROM.get(10, d); Serial.print(d.gain); Serial.print(' '); Serial.print(d.bias); Serial.print(' '); Serial.println(d.ch[2]);
  long big = 123456789; EEPROM.put(40, big); long back; EEPROM.get(40, back); Serial.println(back); Serial.println(EEPROM.read(40));
  unsigned long t0 = millis(); EEPROM.update(0, boots + 1); unsigned long t1 = millis(); EEPROM.write(1, 5); Serial.print(t1 - t0); Serial.print(' '); Serial.println(millis() - t1);
  EEPROM[2] = 9; EEPROM[2] += 1; Serial.println(EEPROM.read(2)); }
void loop() {}`;
  const kept = {}, r = run(code, { kept });
  assert.equal(r.error, null);
  assert.deepEqual(lines(r), ["255", "1024", "1", "-7 1.25 3", "123456789", "21", "0 3", "10"]);
  assert.equal(lines(run(code, { kept }))[2], "2", "the next start finds what the last one wrote");
  assert.match(run("#include <EEPROM.h>\nvoid setup() { EEPROM.write(1024, 1); } void loop() {}").error.msg, /address 1024 is outside the memory \(0 to 1023\)/);
  // the ESP32: begin() first, commit() to keep
  const e = run("#include <EEPROM.h>\nvoid setup() { Serial.begin(115200); EEPROM.begin(64); EEPROM.put(0, 3.5f); float f; EEPROM.get(0, f); Serial.println(f); }\nvoid loop() {}", { board: "esp32" });
  assert.deepEqual(lines(e), ["3.50"]); assert.match(e.notes.join(), /without EEPROM\.commit\(\)/);
  assert.match(run("#include <EEPROM.h>\nvoid setup() { EEPROM.write(0, 1); } void loop() {}", { board: "esp32" }).error.msg, /EEPROM\.begin\(size\) has to come first/);
  const pr = `#include <Preferences.h>\nPreferences prefs;\nvoid setup() { Serial.begin(115200); prefs.begin("amp", false); unsigned int n = prefs.getUInt("boots", 0) + 1; prefs.putUInt("boots", n); prefs.putString("name", "left"); Serial.print(n); Serial.print(' '); Serial.print(prefs.getString("name", "?")); Serial.print(' '); Serial.print(prefs.getFloat("gain", 2.5)); Serial.println(prefs.isKey("boots")); prefs.end(); }\nvoid loop() {}`;
  const k2 = {}; assert.deepEqual(lines(run(pr, { board: "esp32", kept: k2 })), ["1 left 2.501"]); assert.deepEqual(lines(run(pr, { board: "esp32", kept: k2 })), ["2 left 2.501"]);
  assert.match(run("#include <Preferences.h>\nvoid setup() {} void loop() {}").errors[0].msg, /Preferences is an ESP32 library/);
});

test("the ESP32: hardware timers (both cores' calls), an interrupt on any pin, critical sections", () => {
  const core3 = `hw_timer_t *timer = NULL; volatile int ticks = 0; portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
void IRAM_ATTR onTimer() { portENTER_CRITICAL_ISR(&mux); ticks++; portEXIT_CRITICAL_ISR(&mux); }
void setup() { Serial.begin(115200); timer = timerBegin(1000000); timerAttachInterrupt(timer, &onTimer); timerAlarm(timer, 10000, true, 0); }
void loop() { delay(250); portENTER_CRITICAL(&mux); int n = ticks; portEXIT_CRITICAL(&mux); Serial.println(n); if (n >= 75 && timer) { timerEnd(timer); timer = NULL; } }`;
  const r = run(core3, { board: "esp32", tStop: 1.3 });
  assert.equal(r.error, null); assert.deepEqual(lines(r), ["25", "50", "75", "75", "75"]);
  const core2 = `hw_timer_t *timer = NULL; volatile int ticks = 0;
void IRAM_ATTR onTimer() { ticks++; }
void setup() { Serial.begin(115200); timer = timerBegin(0, 80, true); timerAttachInterrupt(timer, &onTimer, true); timerAlarmWrite(timer, 1000, true); timerAlarmEnable(timer); }
void loop() { delay(100); Serial.println(ticks); }`;
  assert.deepEqual(lines(run(core2, { board: "esp32", tStop: 0.25 })), ["100", "200"]);
  // one shot; timerRead in ticks
  assert.deepEqual(lines(run("hw_timer_t *t; volatile int n = 0; void once() { n++; }\nvoid setup() { Serial.begin(115200); t = timerBegin(1000000); timerAttachInterrupt(t, once); timerAlarm(t, 5000, false, 0); delay(50); Serial.println(n); Serial.println(timerRead(t) / 1000); }\nvoid loop() {}", { board: "esp32" })), ["1", "50"]);
  const io = run("volatile int n = 0; void IRAM_ATTR hit() { n++; }\nvoid setup() { Serial.begin(115200); pinMode(4, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(4), hit, CHANGE); }\nvoid loop() { delay(100); Serial.println(n); }", { board: "esp32", tStop: 0.11, volts: { IO4: sq(200, 0, 3.3) }, dt: 100e-6 });
  near(+lines(io)[0], 40, 1, "both edges of 200 Hz in 100 ms");
  assert.match(run("hw_timer_t *t = NULL;\nvoid setup() { timerAlarm(t, 5, true, 0); } void loop() {}", { board: "esp32" }).error.msg, /timer is NULL/);
});

// ---- the boards in the simulation ----
test("every board: its pins and constants agree, its drawing has every pin once, Blink runs", () => {
  for (const b of B.list) {
    const keys = b.pins.map(p => p.key), drawn = [...b.sym.left, ...b.sym.right].filter(Boolean);
    assert.equal(new Set(keys).size, keys.length, `${b.id}: pin keys unique`);
    assert.equal(new Set(b.pins.map(p => p.n)).size, keys.length, `${b.id}: pin numbers unique`);
    assert.deepEqual(drawn.slice().sort(), b.pins.filter(p => !p.onboard).map(p => p.key).sort(), `${b.id}: the drawing has every pin of the board once`);
    for (const k of Object.keys(b.pwm)) assert.ok(b.pin(k), `${b.id}: PWM pin ${k}`);
    for (const k of b.dac) assert.ok(b.pin(k), `${b.id}: DAC pin ${k}`);
    if (Array.isArray(b.irq)) b.irq.forEach(k => assert.ok(b.pin(k), `${b.id}: interrupt pin ${k}`));
    b.power.rails.forEach(r => assert.ok(!b.pin(r), `${b.id}: supply ${r} is no I/O pin`));
    assert.ok(b.power.rails.includes(b.power.vcc), `${b.id}: the chip's supply is one of its pins`);
    // (the XIAO ESP32-C3 has no LED of its own: its core names none)
    if (b.consts.LED_BUILTIN === undefined) { assert.equal(b.id, "xiaoc3"); continue; }
    const led = b.pinOf(b.consts.LED_BUILTIN);
    assert.ok(led, `${b.id}: LED_BUILTIN is a pin`);
    const r = run("void setup() { pinMode(LED_BUILTIN, OUTPUT); }\nvoid loop() { digitalWrite(LED_BUILTIN, HIGH); delay(100); digitalWrite(LED_BUILTIN, LOW); delay(100); }", { board: b.id, tStop: 0.55 });
    assert.equal(r.error, null, `${b.id}: Blink`);
    assert.deepEqual(r.ev.filter(e => e[1] === "write").map(e => [Math.round(e[0] * 10), e[2], e[3]]), [0, 1, 2, 3, 4, 5].map(k => [k, led, k % 2 ? 0 : 1]), `${b.id}: Blink's edges`);
  }
});

test("the AVR boards beyond the UNO: Mega, Leonardo, Micro and the 8 MHz Pro Mini", () => {
  const mega = B.get("mega"), leo = B.get("leonardo"), micro = B.get("micro");
  assert.equal(mega.pinOf(53), "D53"); assert.equal(mega.pinOf(54), "A0"); assert.equal(mega.adcPin(15), "A15"); assert.equal(mega.adcPin(69), "A15"); assert.equal(mega.consts.SDA, 20);
  assert.equal(leo.pinOf(18), "A0"); assert.equal(leo.adcPin(6), "D4", "A6 of the Leonardo is pin 4"); assert.equal(leo.adcPin(24), "D4"); assert.equal(leo.pinOf(14), null, "MISO is on the Leonardo's ICSP header only"); assert.equal(micro.pinOf(14), "MISO");
  // analogWrite: timer 0 has pins 4 and 13 on the Mega, 3 and 11 on the Leonardo
  let r = run(sketch("analogWrite(4, 128); analogWrite(9, 128); analogWrite(45, 64); analogWrite(22, 200);"), { board: "mega" });
  near(pwms(r, "D4")[0][3], 976.56, 0.01, "Mega pin 4"); near(pwms(r, "D9")[0][3], 490.2, 0.01, "Mega pin 9"); near(pwms(r, "D45")[0][4], 64 / 255, 1e-9, "Mega pin 45's duty");
  assert.match(r.warnings.join(), /D22 has no PWM/);
  r = run(sketch("analogWrite(3, 128); analogWrite(13, 128);"), { board: "leonardo" });
  near(pwms(r, "D3")[0][3], 976.56, 0.01, "Leonardo pin 3"); near(pwms(r, "D13")[0][3], 490.2, 0.01, "Leonardo pin 13");
  // interrupts: the Mega's pin 18 is interrupt 5, the Leonardo's pin 7 is interrupt 4
  r = run(sketch("Serial.println(digitalPinToInterrupt(18)); Serial.println(digitalPinToInterrupt(2)); Serial.println(digitalPinToInterrupt(4));"), { board: "mega" });
  assert.deepEqual(lines(r), ["5", "0", "-1"]);
  r = run(`volatile int n = 0; void hit() { n++; } void setup() { Serial.begin(9600); attachInterrupt(digitalPinToInterrupt(7), hit, RISING); delay(100); Serial.println(n); } void loop() {}`, { board: "micro", volts: { D7: sq(100) }, dt: 1e-4 });
  assert.deepEqual(lines(r), ["10"]);
  // the references: 2.56 V inside the Mega and the 32U4, 1.1 V also on the Mega
  r = run(sketch("analogReference(INTERNAL2V56); Serial.println(analogRead(A8)); analogReference(INTERNAL1V1); Serial.println(analogRead(A8)); analogReference(DEFAULT); Serial.println(analogRead(8));"), { board: "mega", volts: { A8: 1 } });
  assert.deepEqual(lines(r), ["400", "930", "204"]);
  r = run(sketch("analogReference(INTERNAL); Serial.println(analogRead(A6));"), { board: "leonardo", volts: { D4: 1.28 } });
  assert.deepEqual(lines(r), ["512"]);
  // their registers and vectors are not simulated: said so
  assert.match(run(sketch("DDRB |= 1;"), { board: "mega" }).errors[0].msg, /ATmega2560's registers are not in the simulation/);
  assert.match(run("ISR(TIMER1_COMPA_vect) {} void setup() {} void loop() {}", { board: "micro" }).errors[0].msg, /ATmega328P and the ATtiny85 only/);
  // the 8 MHz Pro Mini: half the PWM frequency, micros() in steps of 8, readings against 3.3 V; the registers work
  r = run(sketch("analogWrite(9, 128); analogWrite(5, 128); delay(1); Serial.println(micros() % 8); Serial.println(analogRead(A0)); Serial.println(F_CPU); DDRB |= _BV(5); PORTB |= _BV(5);"), { board: "promini3", volts: { A0: 1.65 } });
  near(pwms(r, "D9")[0][3], 245.1, 0.01, "Pro Mini 3.3 V pin 9"); near(pwms(r, "D5")[0][3], 488.28, 0.01, "Pro Mini 3.3 V pin 5");
  assert.deepEqual(lines(r), ["0", "512", "8000000"]);
  assert.deepEqual(r.ev.filter(e => e[1] === "write" && e[2] === "D13").map(e => e[3]).slice(-1), [1]);
  near(pwms(run(sketch("analogWrite(9, 128);"), { board: "promini5" }), "D9")[0][3], 490.2, 0.01, "Pro Mini 5 V pin 9");
});

test("the UNO R4: 14-bit analogRead, the DAC on A0, PWM pins, interrupts on 2 and 3, EEPROM at once", () => {
  let r = run(sketch("Serial.println(analogRead(A1)); analogReadResolution(14); Serial.println(analogRead(A1)); analogReadResolution(12); Serial.println(analogRead(A1)); analogReference(AR_INTERNAL); Serial.println(analogRead(A1)); Serial.println(sizeof(int));"), { board: "unor4", volts: { A1: 1.25 } });
  assert.deepEqual(lines(r), ["256", "4096", "1024", "3413", "4"]);
  r = run(sketch("analogWrite(DAC, 128); analogWriteResolution(12); analogWrite(A0, 1024); analogWrite(9, 1024); analogWrite(4, 4000);"), { board: "unor4" });
  const dac = r.ev.filter(e => e[1] === "dac"); near(dac[0][3], 128 / 255, 1e-9, "DAC at 8 bits"); near(dac[1][3], 1024 / 4095, 1e-9, "DAC at 12 bits");
  near(pwms(r, "D9")[0][3], 490, 1e-9, "PWM frequency"); near(pwms(r, "D9")[0][4], 1024 / 4095, 1e-9, "PWM duty at 12 bits");
  assert.match(r.warnings.join(), /D4 has no PWM/);
  r = run(`volatile int n = 0; void hit() { n++; } void setup() { Serial.begin(9600); attachInterrupt(digitalPinToInterrupt(3), hit, FALLING); delay(100); Serial.println(n); Serial.println(RISING); } void loop() {}`, { board: "unor4", volts: { D3: sq(50) }, dt: 1e-4 });
  assert.deepEqual(lines(r), ["5", "4"]);
  assert.match(run(sketch("attachInterrupt(digitalPinToInterrupt(5), 0, RISING);").replace("0, RISING", "f, RISING").replace("void setup", "void f() {}\nvoid setup"), { board: "unor4" }).error.msg, /interrupts on pins 2 and 3 only/);
  const kept = {};
  r = run("#include <EEPROM.h>\n" + sketch("EEPROM.write(8000, 77); Serial.println(EEPROM.length());"), { board: "unor4", kept });
  assert.deepEqual(lines(r), ["8192"]); assert.deepEqual(r.notes, []);
  assert.deepEqual(lines(run("#include <EEPROM.h>\n" + sketch("Serial.println(EEPROM.read(8000));"), { board: "unor4", kept })), ["77"]);
  assert.match(run("#include <EEPROM.h>\n" + sketch("EEPROM.commit();"), { board: "unor4" }).errors[0].msg, /keeps every write at once/);
  assert.match(run(sketch("ledcAttach(9, 1000, 8);"), { board: "unor4" }).error.msg, /ESP32 function: this board has analogWrite/);
  assert.match(run(sketch("dacWrite(14, 1);"), { board: "unor4" }).error.msg, /analogWrite\(DAC, value\)/);
});

test("the Seeed XIAO boards: D0–D10 by their GPIO, analogue inputs, the RP2040's red LED lit by LOW", () => {
  const c3 = B.get("xiaoc3"), rp = B.get("xiaorp2040");
  assert.equal(c3.pinOf(c3.consts.D6), "D6"); assert.equal(c3.consts.D6, 21); assert.equal(c3.pinName("D6"), "D6/TX"); assert.equal(c3.adcPin(c3.consts.A2), "D2"); assert.equal(c3.adcPin(6), null); assert.deepEqual(c3.adc2, ["D3"]);
  assert.equal(rp.consts.D0, 26); assert.equal(rp.adcPin(rp.consts.A3), "D3"); assert.equal(rp.consts.SDA, 6); assert.equal(rp.pinOf(rp.consts.SDA), "D4"); assert.equal(rp.led, "LED_R"); assert.ok(rp.ledLow);
  let r = run(sketch("Serial.println(analogRead(A0)); pinMode(D10, OUTPUT); digitalWrite(D10, HIGH);"), { board: "xiaoc3", volts: { D0: 1.25 } });
  assert.deepEqual(lines(r), ["2048"]);
  assert.deepEqual(r.ev.filter(e => e[1] === "write").pop().slice(2), ["D10", 1]);
  r = run(sketch("Serial.println(analogRead(A1)); pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, LOW);"), { board: "xiaorp2040", volts: { D1: 1.65 } });
  assert.deepEqual(lines(r), ["512"]);
  assert.deepEqual(r.ev.filter(e => e[1] === "write").pop().slice(2), ["LED_R", 0]);
});

test("the ESP32-S3 and C3: their pins, analogue ranges, no DAC, the RGB LED as LED_BUILTIN", () => {
  const s3 = B.get("esp32s3"), c3 = B.get("esp32c3");
  assert.equal(s3.pinOf(22), null); assert.match(s3.why(27), /flash/); assert.equal(s3.pinOf(43), "IO43"); assert.equal(s3.pinName("IO43"), "TX"); assert.equal(s3.adcPin(20), "IO20"); assert.equal(s3.adcPin(21), null); assert.equal(s3.consts.A0, 1);
  assert.equal(c3.pinOf(11), null); assert.match(c3.why(12), /flash/); assert.equal(c3.adcPin(4), "IO4"); assert.equal(c3.adcPin(6), null);
  // 11 dB: 3.1 V full scale on the S3, 2.5 V on the C3
  let r = run(sketch("Serial.println(analogRead(4)); Serial.println(analogReadMilliVolts(4)); analogSetAttenuation(ADC_0db); Serial.println(analogRead(4));"), { board: "esp32s3", volts: { IO4: 1.55 } });
  assert.deepEqual(lines(r), ["2048", "1550", "4095"]);
  r = run(sketch("Serial.println(analogRead(A2));"), { board: "esp32c3", volts: { IO2: 1.25 } });
  assert.deepEqual(lines(r), ["2048"]);
  assert.match(run(sketch("dacWrite(17, 100);"), { board: "esp32s3" }).error.msg, /has no DAC \(this board has none\)/);
  r = run(sketch("ledcAttach(5, 20000, 10); ledcWrite(5, 256); pinMode(RGB_BUILTIN, OUTPUT); digitalWrite(RGB_BUILTIN, HIGH);"), { board: "esp32c3" });
  near(pwms(r, "IO5")[0][3], 20000, 1e-9, "LEDC on the C3"); near(pwms(r, "IO5").pop()[4], 0.25, 1e-9, "its duty");
  assert.deepEqual(r.ev.filter(e => e[1] === "write").pop().slice(2), ["RGB", 1]);
});

test("the Raspberry Pi Pico: analogRead at 10 and 12 bits, analogWrite's range and frequency, interrupts on any pin, EEPROM by commit", () => {
  const pico = B.get("pico");
  assert.equal(pico.pinOf(25), "GP25"); assert.equal(pico.pinOf(23), null); assert.equal(pico.adcPin(26), "GP26"); assert.equal(pico.adcPin(22), null); assert.equal(pico.consts.A2, 28);
  let r = run(sketch("Serial.println(analogRead(A0)); analogReadResolution(12); Serial.println(analogRead(26)); Serial.println(sizeof(int)); Serial.println(CHANGE);"), { board: "pico", volts: { GP26: 1.65 } });
  assert.deepEqual(lines(r), ["512", "2048", "4", "2"]);
  r = run(sketch("analogWrite(15, 64); analogWriteFreq(20000); analogWriteRange(1000); analogWrite(15, 250); analogWrite(16, 1000); analogWriteResolution(12); analogWrite(17, 1024);"), { board: "pico" });
  const w = pwms(r, "GP15");
  near(w[0][3], 1000, 1e-9, "1 kHz by default"); near(w[0][4], 64 / 255, 1e-9, "of 255"); near(w[w.length - 1][3], 20000, 1e-9, "analogWriteFreq"); near(w[w.length - 1][4], 0.25, 1e-9, "analogWriteRange");
  assert.equal(pwms(r, "GP16").pop()[4], 1, "the full range is fully on"); near(pwms(r, "GP17")[0][4], 1024 / 4095, 1e-9, "analogWriteResolution(12)");
  r = run(`volatile int n = 0; void hit() { n++; } void setup() { Serial.begin(9600); attachInterrupt(digitalPinToInterrupt(22), hit, CHANGE); delay(100); Serial.println(n); } void loop() {}`, { board: "pico", volts: { GP22: sq(50, 0, 3.3) }, dt: 1e-4 });
  assert.deepEqual(lines(r), ["10"]);
  r = run("#include <EEPROM.h>\n" + sketch("EEPROM.begin(256); EEPROM.write(0, 5);"), { board: "pico" });
  assert.match(r.notes.join(), /without EEPROM.commit/);
  assert.match(run(sketch("analogWriteFreq(1000);"), { board: "uno" }).error.msg, /analogWriteFreq\(\) is not on this board/);
  assert.match(run("#include <Preferences.h>\nvoid setup() {} void loop() {}", { board: "pico" }).errors[0].msg, /Preferences is an ESP32 library/);
});

test("the ESP8266 boards: pins by their printed names, A0 over 3.2 V, PWM, no interrupt on D0", () => {
  const n = B.get("nodemcu");
  assert.equal(n.pinOf(n.consts.D1), "D1"); assert.equal(n.consts.D1, 5); assert.equal(n.pinOf(2), "D4"); assert.equal(n.pinOf(9), null); assert.match(n.why(9), /flash/); assert.equal(n.adcPin(17), "A0"); assert.equal(n.pinOf(17), null);
  assert.equal(n.canPull("D0", 2), false); assert.equal(n.canPull("D0", 3), true); assert.equal(n.canPull("D5", 2), true); assert.equal(n.canPull("D5", 3), false);
  let r = run(sketch("Serial.println(analogRead(A0)); analogWrite(D6, 128); analogWriteRange(1023); analogWriteFreq(5000); analogWrite(D7, 512); pinMode(D0, INPUT_PULLDOWN_16); pinMode(D0, INPUT_PULLUP);"), { board: "d1mini", volts: { A0: 1.6 } });
  assert.deepEqual(lines(r), ["512"]);
  near(pwms(r, "D6")[0][3], 1000, 1e-9, "1 kHz"); near(pwms(r, "D6")[0][4], 128 / 255, 1e-9, "of 255"); near(pwms(r, "D7")[0][3], 5000, 1e-9, "analogWriteFreq"); near(pwms(r, "D7")[0][4], 512 / 1023, 1e-9, "analogWriteRange");
  assert.deepEqual(r.ev.filter(e => e[1] === "mode" && e[2] === "D0").map(e => e[3]), [3, 2]);
  assert.match(r.warnings.join(), /D0 has no internal pull-up/);
  const isr = pin => `volatile int n = 0; void IRAM_ATTR hit() { n++; } void setup() { Serial.begin(115200); attachInterrupt(digitalPinToInterrupt(${pin}), hit, RISING); delay(100); Serial.println(n); } void loop() {}`;
  assert.deepEqual(lines(run(isr("D5"), { board: "nodemcu", volts: { D5: sq(100, 0, 3.3) }, dt: 1e-4 })), ["10"]);
  assert.match(run(isr("D0"), { board: "nodemcu" }).error.msg, /has no interrupt on D0/);
  assert.match(run(sketch("pinMode(D1, INPUT_PULLDOWN);"), { board: "nodemcu" }).errors[0].msg, /INPUT_PULLDOWN/);
  assert.match(run(sketch("timerBegin(1000000);"), { board: "nodemcu" }).errors[0].msg, /ESP32 function/);
});

const dig = (r, name) => r.digital.find(d => d.name === name);
const at = (r, node, t) => { let k = 0; while (k < r.t.length - 1 && r.t[k] < t) k++; return r.nodes[node][k]; };
// the frequency and duty of a recorded pin over its last ten periods
function wave(d) {
  const n = d.t.length, per = (d.t[n - 1] - d.t[n - 21]) / 10; let hi = 0;
  for (let i = n - 21; i < n - 1; i++) if (d.v[i] === 1) hi += d.t[i + 1] - d.t[i];
  return { f: 1 / per, duty: hi / (per * 10) };
}
const uno = (code, keys, nodes, more, extra) => ({ nodeCount: extra, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 0, 0, ...nodes], keys, has: {} }, ...more] });

test("Blink drives an LED through 220 Ω: 1.000 s on, 1.000 s off, about 13 mA", () => {
  const nl = uno("void setup() { pinMode(13, OUTPUT); } void loop() { digitalWrite(13, HIGH); delay(1000); digitalWrite(13, LOW); delay(1000); }", ["D13"], [2],
    [{ id: "R1", kind: "R", nodes: [2, 3], r: 220 }, { id: "D1", kind: "D", nodes: [3, 0], is: 1e-18, n: 2 }], 4);
  const r = E.transient(nl, { tStop: 4.2 });
  assert.ok(r.ok, r.error);
  const d = dig(r, "U1#D13"), ups = [...d.t].filter((_, i) => d.v[i] === 1), downs = [...d.t].filter((x, i) => d.v[i] === 0 && x > 0.5);
  near(ups[1] - ups[0], 2, 2e-4, "the period"); near(downs[0] - ups[0], 1, 1e-4, "the time on");
  const iOn = (at(r, 2, 0.5) - at(r, 3, 0.5)) / 220;
  assert.ok(iOn > 0.011 && iOn < 0.015, `LED current ${iOn}`);
  near(at(r, 2, 0.5), 5 - iOn * 25, 0.02, "the pin sags by its 25 Ω"); near(at(r, 2, 1.5), 0, 0.01, "low");
  assert.equal(r.mcu.U1.error, null); assert.equal(r.mcu.U1.loops, 2);
});

test("analogRead of a 10k/10k divider, analogWrite on pins 9 and 5, a pull-up, Serial", () => {
  const code = "void setup() { Serial.begin(9600); pinMode(2, INPUT_PULLUP); pinMode(4, INPUT_PULLUP); analogWrite(9, 128); analogWrite(5, 128); } void loop() { Serial.print(analogRead(A0)); Serial.print(' '); Serial.print(digitalRead(2)); Serial.println(digitalRead(4)); delay(20); }";
  const nl = uno(code, ["A0", "D9", "D5", "D2", "D4"], [2, 3, 4, 5, 7], [{ id: "R1", kind: "R", nodes: [1, 2], r: 10e3 }, { id: "R2", kind: "R", nodes: [2, 0], r: 10e3 },
    { id: "R3", kind: "R", nodes: [3, 6], r: 10e3 }, { id: "C1", kind: "C", nodes: [6, 0], c: 1e-6 }, { id: "R4", kind: "R", nodes: [4, 0], r: 10e3 }, { id: "R5", kind: "R", nodes: [7, 0], r: 100 }], 8);
  const r = E.transient(nl, { tStop: 0.1 });
  assert.ok(r.ok, r.error);
  const out = r.mcu.U1.serial.map(s => s.s).join("").trim().split("\n");
  assert.ok(out.length >= 4);
  out.forEach(l => assert.match(l, /^51[12] 10$/, "511 or 512, the open button high, the pressed one low"));
  const p9 = wave(dig(r, "U1#D9")), p5 = wave(dig(r, "U1#D5"));
  near(p9.f, 490.2, 0.5, "pin 9's frequency"); near(p9.duty, 0.502, 0.002, "pin 9's duty"); near(p5.f, 976.6, 1, "pin 5's frequency"); near(p5.duty, 0.504, 0.002, "pin 5's duty");
  near(at(r, 5, 0.05), 5, 0.01, "the pull-up holds the open pin high");
  near(at(r, 7, 0.05), 5 * 100 / 35100, 0.002, "35 kΩ against 100 Ω");
  // the other analyses: the pins as the sketch holds them when it first waits in loop(), PWM as its average
  const dc = E.dcOperatingPoint(E.buildCircuit(nl));
  assert.ok(dc.ok); near(dc.x[2], 5 * 128 / 255, 0.02, "pin 9 at its average"); near(dc.x[5], 5 * 0.504 * 10e3 / 10025, 0.02, "pin 5 into 10 kΩ"); near(dc.x[1], 2.5, 0.001, "the divider");
});

test("an ESP32: 5 kHz LEDC at 25 %, the DAC, analogRead at 11 dB", () => {
  const code = "void setup() { Serial.begin(115200); ledcAttach(18, 5000, 10); ledcWrite(18, 256); dacWrite(25, 128); } void loop() { Serial.println(analogRead(34)); delay(10); }";
  const nl = { nodeCount: 6, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 3.3 }, { id: "U1", kind: "MCU", board: "esp32", code, nodes: [0, 1, 0, 0, 2, 3, 4], keys: ["IO34", "IO18", "IO25"], has: {} },
    { id: "R1", kind: "R", nodes: [1, 2], r: 10e3 }, { id: "R2", kind: "R", nodes: [2, 0], r: 10e3 }, { id: "R3", kind: "R", nodes: [3, 5], r: 10e3 }, { id: "C1", kind: "C", nodes: [5, 0], c: 100e-9 }, { id: "R4", kind: "R", nodes: [4, 0], r: 1e6 }] };
  const r = E.transient(nl, { tStop: 0.03 });
  assert.ok(r.ok, r.error);
  r.mcu.U1.serial.forEach(s => near(+s.s, 2048, 2048 * 0.03, "analogRead of half the supply"));
  const w = wave(dig(r, "U1#IO18")); near(w.f, 5000, 1, "LEDC frequency"); near(w.duty, 0.25, 0.002, "LEDC duty");
  near(at(r, 5, 0.029), 3.3 * 0.25, 0.09, "its average behind 10 kΩ and 100 nF"); near(at(r, 4, 0.02), 3.3 * 128 / 255, 0.01, "the DAC's level");
});

test("a board with no supply does not run; a supply that comes up starts the sketch; RESET low holds it", () => {
  const code = "void setup() { pinMode(13, OUTPUT); digitalWrite(13, HIGH); } void loop() {}";
  const mk = (src, has, rst) => ({ nodeCount: 4, elements: [src, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, rst, 0, 2], keys: ["D13"], has }, { id: "R1", kind: "R", nodes: [2, 0], r: 10e3 }, { id: "R2", kind: "R", nodes: [3, 0], r: 1e3 }] });
  const off = E.transient(mk({ id: "V1", kind: "V", nodes: [1, 0], v: 1.5 }, {}, 0), { tStop: 0.01 });
  assert.ok(off.ok, off.error); assert.equal(off.mcu.U1.powered, false); near(at(off, 2, 0.009), 0, 1e-3, "an unpowered board's pin");
  // the supply steps on at 5 ms
  const up = E.transient(mk({ id: "V1", kind: "V", nodes: [1, 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td: 5e-3, tr: 1e-4, tf: 1e-4, pw: 1, per: 2 } }, {}, 0), { tStop: 0.01 });
  assert.ok(up.ok, up.error); assert.equal(up.mcu.U1.powered, true);
  near(at(up, 2, 0.004), 0, 1e-3, "before the supply"); near(at(up, 2, 0.009), 5, 0.02, "after it");
  const d = dig(up, "U1#D13"), tOn = d.t[[...d.v].indexOf(1)];
  assert.ok(tOn > 5e-3 && tOn < 5.2e-3, `the sketch started with the supply, at ${tOn}`);
  // RESET tied to ground: the chip never starts
  const held = E.transient(mk({ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { reset: true }, 0), { tStop: 0.01 });
  assert.ok(held.ok, held.error); near(at(held, 2, 0.009), 0, 1e-3, "held in reset");
});

test("a sketch that reacts to the circuit: a threshold on A0 switches a pin within one loop", () => {
  // A0 follows a ramp 0 → 5 V over 20 ms; the sketch sets pin 8 when it reads more than 512
  const code = "void setup() { pinMode(8, OUTPUT); } void loop() { digitalWrite(8, analogRead(A0) > 512 ? HIGH : LOW); }";
  const nl = { nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "V2", kind: "V", nodes: [2, 0], v: 0, tw: { type: "pwl", pts: [0, 0, 0.02, 5] } },
    { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 0, 0, 2, 3], keys: ["A0", "D8"], has: {} }, { id: "R1", kind: "R", nodes: [3, 0], r: 10e3 }] };
  const r = E.transient(nl, { tStop: 0.02 });
  assert.ok(r.ok, r.error);
  const d = dig(r, "U1#D8"), tUp = d.t[[...d.v].lastIndexOf(1)];
  near(tUp, 0.02 * 513 / 1024, 3e-4, "pin 8 rises when A0 passes 2.5 V (within two conversions)");
});

// ---- phase 2 in the circuit ----
const src = (f, pw) => ({ id: "V2", kind: "V", nodes: [2, 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td: 1e-4, tr: 1e-6, tf: 1e-6, pw: pw || 0.5 / f, per: 1 / f } });
const said = r => r.mcu.U1.serial.map(q => q.s).join("").trim().split("\n");

test("a frequency counter on attachInterrupt: 1234 Hz is counted and timed within 0.5 %", () => {
  const code = `volatile unsigned long n = 0, first = 0, last = 0;
void onEdge() { unsigned long m = micros(); if (!n) first = m; last = m; n++; }
void setup() { Serial.begin(115200); attachInterrupt(digitalPinToInterrupt(2), onEdge, RISING); }
void loop() { delay(200); noInterrupts(); unsigned long c = n, a = first, b = last; n = 0; interrupts(); Serial.print(c); Serial.print(' '); Serial.println(1e6 * (c - 1) / (b - a)); }`;
  const r = E.transient(uno(code, ["D2"], [2], [src(1234)], 3), { tStop: 0.41 });
  assert.ok(r.ok, r.error); assert.equal(r.mcu.U1.error, null);
  said(r).forEach(l => { const [c, f] = l.split(" ").map(Number); near(c, 246.8, 1, "edges in 200 ms"); near(f, 1234, 1234 * 0.005, "the frequency from the edges' times"); });
});

test("timer 1's compare interrupt toggles a pin every millisecond; pulseIn reads a 1.5 ms pulse; a servo gets its pulses", () => {
  const tog = `ISR(TIMER1_COMPA_vect) { PINB = _BV(PINB5); }
void setup() { pinMode(13, OUTPUT); TCCR1A = 0; TCCR1B = _BV(WGM12) | _BV(CS11) | _BV(CS10); OCR1A = 249; TIMSK1 = _BV(OCIE1A); }
void loop() { delay(1000); }`;
  const a = E.transient(uno(tog, ["D13"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e3 }], 3), { tStop: 0.05 });
  assert.ok(a.ok, a.error); assert.equal(a.mcu.U1.error, null);
  const d = dig(a, "U1#D13"); near(d.t[42] - d.t[2], 0.04, 2e-6, "forty toggles, while the sketch sleeps in delay()"); near(at(a, 2, d.t[2] + 5e-4), 5 * 1000 / 1025, 0.02, "the pin is high after the first");
  const b = E.transient(uno("void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(pulseIn(2, HIGH)); }", ["D2"], [2], [src(50, 1.5e-3)], 3), { tStop: 0.1 });
  assert.ok(b.ok, b.error); assert.ok(said(b).length >= 4); said(b).forEach(l => near(+l, 1500, 8, "the pulse in microseconds"));
  const c = E.transient(uno("#include <Servo.h>\nServo s;\nvoid setup() { s.attach(9); delay(100); s.write(180); }\nvoid loop() {}", ["D9"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 10e3 }], 3), { tStop: 0.2 });
  assert.ok(c.ok, c.error); assert.equal(c.mcu.U1.error, null);
  const p = dig(c, "U1#D9"), ups = [...p.t].filter((_, i) => p.v[i] === 1), width = t => { const i = [...p.t].findIndex((x, k) => p.v[k] === 1 && x >= t); return p.t[i + 1] - p.t[i]; };
  near(ups[2] - ups[1], 0.02, 1e-7, "50 Hz"); near(width(0.03), 1.5e-3, 1e-7, "1.5 ms from attach()"); near(width(0.15), 2.4e-3, 1e-7, "2.4 ms at 180 degrees");
});

test("the EEPROM lives through a reset: a start counter reads 2 after RESET was pulled low", () => {
  const code = "#include <EEPROM.h>\nvoid setup() { Serial.begin(9600); byte b = EEPROM.read(0); if (b == 255) b = 0; EEPROM.write(0, b + 1); Serial.println(b + 1); }\nvoid loop() {}";
  const nl = { nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "V2", kind: "V", nodes: [2, 0], v: 5, tw: { type: "pulse", v1: 5, v2: 0, td: 0.02, tr: 1e-5, tf: 1e-5, pw: 0.01, per: 1 } },
    { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 2, 0, 3], keys: ["D13"], has: { reset: true } }, { id: "R1", kind: "R", nodes: [3, 0], r: 1e3 }] };
  const r = E.transient(nl, { tStop: 0.06 });
  assert.ok(r.ok, r.error); assert.equal(r.mcu.U1.resets, 2); assert.deepEqual(said(r), ["1", "2"]);   // the first start's line stays in the output
  // a new run starts from an erased memory
  assert.deepEqual(said(E.transient(nl, { tStop: 0.01 })), ["1"]);
});

test("a pin read straight after it was written answers with what was written, before the circuit has moved", () => {
  // D7 is written from a read of D6 made in the same instant: it must be D6's opposite at every toggle
  const code = "void setup() { Serial.begin(9600); pinMode(6, OUTPUT); pinMode(7, OUTPUT); }\nvoid loop() { digitalWrite(6, !digitalRead(6)); digitalWrite(7, !digitalRead(6)); Serial.print(digitalRead(6)); Serial.println(PIND & 0x80 ? 1 : 0); delay(10); }";
  const nl = { nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2, 3], keys: ["D6", "D7"], has: {} },
    { id: "R1", kind: "R", nodes: [2, 0], r: 1e3 }, { id: "R2", kind: "R", nodes: [3, 0], r: 1e3 }] };
  const r = E.transient(nl, { tStop: 0.045 });
  assert.ok(r.ok, r.error); assert.deepEqual(said(r), ["10", "01", "10", "01", "10"]);
});

// ---- phase 2c: Run live, the strapping pins, PWM in the steady state ----
test("a live run goes on piece by piece: a switch thrown and a line typed on the way reach the sketch, and it matches the batch run", () => {
  const code = "void setup(){ Serial.begin(9600); pinMode(13, OUTPUT); pinMode(2, INPUT_PULLUP); }\nvoid loop(){ digitalWrite(13, !digitalRead(2)); if (Serial.available()) { Serial.print(\"got \"); Serial.println(Serial.readStringUntil('\\n')); } delay(5); }";
  const nl = { nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2, 3], keys: ["D13", "D2"], has: {} },
    { id: "R1", kind: "R", nodes: [2, 0], r: 1e3 }, { id: "SW", kind: "R", nodes: [3, 0], r: 1e10 }, { id: "C1", kind: "C", nodes: [2, 0], c: 1e-6 }] };
  const s = E.transientLive(nl, { tStop: 1 });
  assert.equal(s.ok, true);
  const v13 = [], said = [];
  let pts = 0;
  for (let k = 1; k <= 8; k++) {
    if (k === 3) assert.equal(s.patch([{ id: "SW", r: 0.01 }]), 1, "the switch's resistor takes its new value");
    if (k === 5) assert.equal(s.serial("U1", "hello\n"), true);
    if (k === 6) s.patch([{ id: "SW", r: 1e10 }]);
    assert.equal(s.run(k * 0.1), null);
    const r = s.take();
    near(s.time(), k * 0.1, 1e-9, "the piece ends on its time"); assert.ok(r.t[0] > (k - 1) * 0.1 - 1e-9, "a piece holds only its own points");
    v13.push(r.nodes[2][r.points - 1]); said.push(r.mcu.U1.serial.map(q => q.s).join("")); pts += r.points;
  }
  assert.deepEqual(v13.map(v => (v > 2.5 ? 1 : 0)), [0, 0, 1, 1, 1, 0, 0, 0], "pin 13 follows the switch: closed from 0.2 s to 0.5 s");
  assert.deepEqual(said, ["", "", "", "", "got hello\n", "", "", ""], "the typed line comes back once, in its own piece");
  // the first 0.2 s, before anything was touched, against the one-piece run
  const b = E.transient(nl, { tStop: 0.2 }), l2 = E.transientLive(nl, { tStop: 1 });
  l2.run(0.2); const a = l2.take();
  near(a.nodes[2][a.points - 1], b.nodes[2][b.points - 1], 1e-6, "the same end state as the batch run");
  assert.ok(pts > 800 && s.patch([{ id: "V1", r: 5 }]) === 0, "only resistors are patched");
});

test("a live run takes a PWM edge in one step: far fewer steps than the measured run, the same filtered voltage and ripple", () => {
  // Timer 1 at 20 kHz, a quarter duty on D9, into 1 kΩ and 100 nF (0.1 ms: the ripple shows)
  const code = "void setup(){ pinMode(9, OUTPUT); TCCR1A = _BV(COM1A1) | _BV(WGM11); TCCR1B = _BV(WGM13) | _BV(WGM12) | _BV(CS10); ICR1 = 799; OCR1A = 199; }\nvoid loop(){}";
  const nl = { nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2], keys: ["D9"], has: {} },
    { id: "R1", kind: "R", nodes: [2, 3], r: 1e3 }, { id: "C1", kind: "C", nodes: [3, 0], c: 1e-7 }] };
  // the mean and the swing of the capacitor's voltage over the last millisecond (20 periods), by the trapezoid rule
  const stat = (t, v, t0) => { let s = 0, lo = Infinity, hi = -Infinity, w = 0; for (let i = 1; i < t.length; i++) if (t[i - 1] >= t0) { s += (v[i] + v[i - 1]) / 2 * (t[i] - t[i - 1]); w += t[i] - t[i - 1]; lo = Math.min(lo, v[i]); hi = Math.max(hi, v[i]); } return { mean: s / w, pp: hi - lo }; };
  const b = E.transient(nl, { tStop: 0.005 }); assert.ok(b.ok, b.error);
  const s = E.transientLive(nl, { tStop: 1 }); assert.equal(s.ok, true);
  assert.equal(s.run(0.005), null); const l = s.take();
  const B = stat(b.t, b.nodes[3], 0.004), L = stat(l.t, l.nodes[3], 0.004);
  near(B.mean, 1.25, 0.02, "a quarter of 5 V, less the pin's drop"); near(L.mean, B.mean, 0.003, `the same mean (${L.mean.toFixed(4)} V live, ${B.mean.toFixed(4)} V measured)`);
  near(L.pp, B.pp, 0.02 * B.pp, `the same ripple (${L.pp.toFixed(4)} V live, ${B.pp.toFixed(4)} V measured)`);
  assert.ok(l.points < b.points / 2.5 && l.points >= 200 * 3, `the live run takes ${l.points} steps for 200 edges, the measured run ${b.points}`);
  // the edge itself is one step: the pin goes from rail to rail between two points 20 ns apart
  let k = -1; for (let i = 1; i < l.t.length && k < 0; i++) if (l.t[i] > 0.004 && l.nodes[2][i - 1] < 0.5 && l.nodes[2][i] > 4.5) k = i;
  assert.ok(k > 0, "a rising edge of the pin is there"); near(l.t[k] - l.t[k - 1], 20e-9, 1e-12, "and it is one step of the board's edge time");
});

test("a strapping pin held the wrong way at reset keeps the board from starting; the chip's own resistor holds an open one", () => {
  const code = "void setup(){ Serial.begin(115200); Serial.println(\"up\"); }\nvoid loop(){ delay(10); }";
  const mk = (board, key, r, to) => ({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 3.3 }, { id: "U1", kind: "MCU", board, code, nodes: [0, 1, 1, 0, 2], keys: [key], has: {} }, { id: "R1", kind: "R", nodes: [2, to], r }] });
  const go = nl => { const r = E.transient(nl, { tStop: 0.02 }), s = E.simulate(nl, {}); assert.ok(r.ok && s.ok); return { said: r.mcu.U1.serial.map(q => q.s).join(""), boot: r.mcu.U1.boot, dc: s.mcu.U1.boot, doubt: r.mcu.U1.doubt, dcDoubt: s.mcu.U1.doubt, v0: r.nodes[2][0] }; };
  // [board, pin, resistor, to node (1 the supply, 0 ground), starts]
  for (const [board, key, r, to, starts] of [["esp32", "IO12", 1e4, 1, false], ["esp32", "IO12", 1e4, 0, true], ["esp32", "IO12", 1e6, 1, true], ["esp32", "IO0", 1e3, 0, false], ["esp32", "IO0", 1e7, 0, true], ["esp32", "IO2", 1e3, 1, true],
    ["esp32s3", "IO45", 1e4, 1, false], ["esp32s3", "IO0", 1e3, 0, false], ["esp32c3", "IO9", 1e3, 0, false], ["esp32c3", "IO2", 1e3, 0, false], ["esp32c3", "IO8", 1e3, 0, true], ["wroom32e", "IO12", 1e4, 1, false]]) {
    const q = go(mk(board, key, r, to));
    assert.equal(q.said, starts ? "up\n" : "", `${board} ${key} ${r} Ω to ${to ? "the supply" : "ground"}: ${starts ? "starts" : "does not start"}`);
    assert.equal(!!q.boot, !starts); assert.equal(!!q.dc, !starts, "the steady state says the same");
    if (!starts) assert.match(q.boot, new RegExp(`^${B.get(board).pinName(key)} is (low|high) \\(\\d\\.\\d\\d V\\) while the chip starts`));
  }
  // the ESP32's own 45 k pull-up on IO0 against 100 k to ground: 0.69 of the supply, not low
  const mid = go(mk("esp32", "IO0", 1e5, 0));
  near(mid.v0, 3.3 * 100 / 145, 0.01, "IO0's pull-up at reset");
  // ... but between the levels: the board starts here, with a warning; a firm level gets none
  assert.equal(mid.said, "up\n"); assert.match(mid.doubt, /^IO0 is at 2\.2\d V while the chip starts, between low and high/); assert.equal(mid.dcDoubt, mid.doubt);
  assert.equal(go(mk("esp32", "IO12", 1e4, 0)).doubt, null); assert.equal(go(mk("esp32", "IO12", 1e4, 1)).doubt, null, "a board that does not start has the one message");
});

test("with nothing else to set the time base, a PWM pin plays as a square wave in the steady state: an RC filter's ripple matches theory", () => {
  const code = "void setup(){ pinMode(9, OUTPUT); analogWrite(9, 64); }\nvoid loop(){ delay(10); }";
  for (const [R, C] of [[10e3, 100e-9], [10e3, 1e-6], [10e3, 100e-6]]) {
    const nl = { nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2], keys: ["D9"], has: {} }, { id: "R1", kind: "R", nodes: [2, 3], r: R }, { id: "C1", kind: "C", nodes: [3, 0], c: C }] };
    const s = E.simulate(nl, {}); assert.ok(s.ok, s.error);
    const y = Array.from(s.tran.nodes[3]), avg = y.reduce((a, b) => a + b, 0) / y.length, T = 510 * 64 / 16e6, D = 64 / 255, tau = (R + B.get("uno").elec.rout) * C;
    const rip = 5 * (1 - Math.exp(-D * T / tau)) * (1 - Math.exp(-(1 - D) * T / tau)) / (1 - Math.exp(-T / tau));
    near(s.tran.fBase, 1 / T, 1e-6, "the cycle is the PWM's"); assert.ok(s.tran.settled);
    near(avg, 5 * D, 0.003, `the filter's average, ${C} F`); near(Math.max(...y) - Math.min(...y), rip, 0.01 * rip + 2e-5, `the ripple, ${C} F`);
    near(s.dc.nodes[3], 5 * D, 0.001, "the operating point keeps the average");
  }
  // a signal generator sets the base instead: the pin stays at its average
  const nl2 = { nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2], keys: ["D9"], has: {} }, { id: "R1", kind: "R", nodes: [2, 0], r: 1e4 },
    { id: "G1", kind: "VSRC", nodes: [3, 0], amp: 1, freq: 1000, offset: 0 }, { id: "R2", kind: "R", nodes: [3, 0], r: 1e4 }] };
  const s2 = E.simulate(nl2, {}); assert.ok(s2.ok, s2.error);
  near(s2.tran.fBase, 1000, 1e-9, "the generator's cycle"); const p = Array.from(s2.tran.nodes[2]); near(Math.max(...p) - Math.min(...p), 0, 1e-6, "the PWM pin at its average");
});

// ---- phase 2d: Serial between boards ----
test("Serial between two boards: what one prints, the board with its RX on that TX reads; another baud rate reads rubbish and says so", () => {
  const tx = "void setup(){ Serial.begin(9600); }\nvoid loop(){ Serial.println(\"T=42\"); delay(100); }";
  const rx = baud => `int n = 0;\nvoid setup(){ Serial.begin(${baud}); pinMode(13, OUTPUT); }\nvoid loop(){ if (Serial.available()) { String s = Serial.readStringUntil('\\n'); n++; if (s == "T=42") digitalWrite(13, HIGH); Serial.print(n); Serial.print(":"); Serial.println(s); } }`;
  // nodes: 1 the 5 V supply, 2 the line from U1's TX (D1) to U2's RX (D0), 3 U2's pin 13
  const mk = (baud, board2 = "uno", rxKey = "D0") => ({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 },
    { id: "U1", name: "A1", kind: "MCU", board: "uno", code: tx, nodes: [0, 1, 1, 0, 2], keys: ["D1"], has: {} },
    { id: "U2", name: "A2", kind: "MCU", board: board2, code: rx(baud), nodes: [0, 1, 1, 0, 2, 3], keys: [rxKey, "D13"], has: {} }, { id: "R1", kind: "R", nodes: [3, 0], r: 1e4 }] });
  const r = E.transient(mk(9600), { tStop: 0.35 }); assert.ok(r.ok, r.error);
  assert.deepEqual([r.mcu.U1.uart.to, r.mcu.U1.uart.from], [["U2"], []]); assert.deepEqual([r.mcu.U2.uart.to, r.mcu.U2.uart.from], [[], ["U1"]]);
  assert.deepEqual(r.mcu.U1.uart.ports, [{ port: 0, name: "Serial", tx: "D1", rx: "D0", begun: true, baud: 9600, to: ["U2"], from: [] }]);
  // the wire itself: high while the port is idle, and the bytes as frames (start bit, eight bits low one first, stop bit)
  const vAt = t => { let i = 0; while (i < r.t.length - 1 && r.t[i + 1] <= t) i++; return r.nodes[2][i]; };
  assert.ok(vAt(0.05) > 4.5 && vAt(0.09) > 4.5, "a port that has begun holds its TX line high between the bytes");
  const i0 = r.nodes[2].findIndex((v, i) => i > 5 && v < 2.5), t0 = r.t[i0], bit = 1 / 9600;
  const byteAt = k => { let c = 0; for (let b = 0; b < 8; b++) if (vAt(t0 + (k * 10 + b + 1.5) * bit) > 2.5) c |= 1 << b; return [vAt(t0 + (k * 10 + 0.5) * bit) < 0.5, String.fromCharCode(c), vAt(t0 + (k * 10 + 9.5) * bit) > 4.5]; };
  assert.deepEqual([0, 1, 2, 3, 4].map(byteAt), [..."T=42\n"].map(ch => [true, ch, true]), "the first line on the wire, bit by bit");
  assert.ok(t0 < 0.002, `the first byte starts when it is printed (${t0})`);
  // the logic analyser's record of the pin is the wire's
  const rec = r.digital.find(d => d.name === "U1#D1"), e0 = Array.from(rec.t).findIndex((t, i) => rec.v[i] === 0);
  assert.ok(Math.abs(rec.t[e0] - t0) < 2e-5 && Math.abs(rec.t[e0 + 1] - rec.t[e0] - 3 * bit) < 1e-9, "the pin's record has the same edges: T is 0x54, low for the start bit and two more");
  const got = r.mcu.U2.serial.map(q => q.s).join("");
  assert.match(got, /^1:T=42\n2:T=42\n3:T=42\n(4:T=42\n)?$/, "a line every 0.1 s, each read whole");
  // the very first line goes out while the other board is still in its setup(): lost, as on the bench
  // read when it is through the wire: six characters ("T=42", CR, LF) of ten bits at 9600 baud after the print
  near(r.mcu.U2.serial[0].t - r.mcu.U1.serial[1].t, 60 / 9600, 0.0015, "read once the line has been sent");
  assert.ok(r.nodes[3][r.nodes[3].length - 1] > 4, "and acted on: pin 13 went high");
  // the receiver at 115200: rubbish, and a note
  const bad = E.transient(mk(115200), { tStop: 0.25 });
  assert.ok(!/T=42/.test(bad.mcu.U2.serial.map(q => q.s).join("")) && bad.nodes[3][bad.nodes[3].length - 1] < 0.5);
  assert.ok(bad.mcu.U2.warnings.some(w => /Serial from A1 comes at 9600 baud, but Serial here listens at 115200/.test(w)));
  // a Leonardo's Serial is its USB port, not pins 0 and 1: nothing arrives
  const leo = E.transient(mk(9600, "leonardo"), { tStop: 0.25 });
  assert.equal(leo.mcu.U2.serial.length, 0); assert.deepEqual(leo.mcu.U2.uart.ports.map(q => [q.name, q.begun, q.from]), [["Serial1", false, ["U1"]]], "the wire is seen on Serial1, which the sketch has not begun");
  // the same sketch reading Serial1 on the Leonardo hears it, and its own Serial stays the USB monitor
  const leo1 = E.transient(Object.assign(mk(9600, "leonardo"), {}), { tStop: 0.01 }); assert.ok(leo1.ok);
  const net1 = mk(9600, "leonardo"); net1.elements[2].code = "void setup(){ Serial.begin(9600); Serial1.begin(9600); }\nvoid loop(){ if (Serial1.available()) { String s = Serial1.readStringUntil('\\n'); Serial.println(s); } }";
  const l1 = E.transient(net1, { tStop: 0.35 }); assert.ok(l1.ok, l1.error);
  assert.match(l1.mcu.U2.serial.map(q => q.s).join(""), /^(T=42\n){3,4}$/);
  // not wired: nothing arrives
  const open = mk(9600); open.nodeCount = 5; open.elements[2].nodes[4] = 4; open.elements.push({ id: "R2", kind: "R", nodes: [4, 0], r: 1e5 });
  assert.equal(E.transient(open, { tStop: 0.25 }).mcu.U2.serial.length, 0);
});

test("Serial1 to Serial3 on a Mega, Serial2 on an ESP32 with its pins moved by begin(), the answer back", () => {
  // nodes: 1 supply 5 V, 2 Mega TX2 (D16) -> ESP32 GPIO 25 (Serial2's RX, moved), 3 ESP32 GPIO 26 (TX, moved) -> Mega RX2 (D17)
  const mega = "void setup(){ Serial.begin(115200); Serial2.begin(19200); delay(20); Serial2.println(\"PING\"); }\nvoid loop(){ if (Serial2.available()) { String s = Serial2.readStringUntil('\\n'); Serial.print(\"got \"); Serial.println(s); } }";
  const esp = "void setup(){ Serial2.begin(19200, SERIAL_8N1, 25, 26); }\nvoid loop(){ if (Serial2.available()) { String s = Serial2.readStringUntil('\\n'); Serial2.print(s); Serial2.println(\" PONG\"); } }";
  const net = { nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "V2", kind: "V", nodes: [4, 0], v: 3.3 },
    { id: "U1", name: "A1", kind: "MCU", board: "mega", code: mega, nodes: [0, 1, 1, 0, 2, 3], keys: ["D16", "D17"], has: {} },
    { id: "U2", name: "A2", kind: "MCU", board: "esp32", code: esp, nodes: [0, 4, 4, 0, 2, 3], keys: ["IO25", "IO26"], has: {} }] };
  const r = E.transient(net, { tStop: 0.2 }); assert.ok(r.ok, r.error);
  assert.equal(r.mcu.U1.serial.map(q => q.s).join(""), "got PING PONG\n");
  assert.equal(r.mcu.U2.serial.length, 0, "Serial2 is not the monitor's port");
  const p2 = r.mcu.U2.uart.ports.find(q => q.port === 2); assert.deepEqual([p2.rx, p2.tx, p2.to, p2.from], ["IO25", "IO26", ["U1"], ["U1"]]);
  assert.equal(K.compile("void setup(){ Serial3.begin(9600); }\nvoid loop(){}", B.get("mega")).ok, true);
});

test("a pin read on the line after pinMode(INPUT_PULLUP) reads its pull-up, not the level from before", () => {
  const code = "void setup(){ Serial.begin(9600); pinMode(2, INPUT_PULLUP); Serial.println(digitalRead(2) == HIGH ? \"HIGH\" : \"LOW\"); }\nvoid loop(){}";
  const net = { nodeCount: 3, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "R1", kind: "R", nodes: [2, 0], r: 1e6 },
    { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2], keys: ["D2"], has: {} }] };
  const r = E.transient(net, { tStop: 0.02 }); assert.ok(r.ok, r.error);
  assert.equal(r.mcu.U1.serial.map(q => q.s).join(""), "HIGH\n");
});

test("a serial line through a divider still links the boards; a divider that leaves too little does not, and says so", () => {
  const tx = "void setup(){ Serial.begin(9600); delay(10); }\nvoid loop(){ Serial.println(\"hi\"); delay(50); }";
  const rx = "void setup(){ Serial.begin(9600); }\nvoid loop(){ if (Serial.available()) { String s = Serial.readStringUntil('\\n'); Serial.println(s); } }";
  // nodes: 1 5 V, 2 the UNO's TX, 3 the divider's tap on the ESP32's RX, 4 3.3 V
  const mk = (r1, r2) => ({ nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "V2", kind: "V", nodes: [4, 0], v: 3.3 }, { id: "R1", kind: "R", nodes: [2, 3], r: r1 }, { id: "R2", kind: "R", nodes: [3, 0], r: r2 },
    { id: "U1", name: "A1", kind: "MCU", board: "uno", code: tx, nodes: [0, 1, 1, 0, 2], keys: ["D1"], has: {} },
    { id: "U2", name: "A2", kind: "MCU", board: "esp32", code: rx, nodes: [0, 4, 4, 0, 3], keys: ["IO3"], has: {} }] });
  const ok = E.transient(mk(1000, 2000), { tStop: 0.15 }); assert.ok(ok.ok, ok.error);
  assert.match(ok.mcu.U2.serial.map(q => q.s).join(""), /^(hi\n){2,3}$/);
  assert.deepEqual(ok.mcu.U1.uart.to, ["U2"]);
  const low = E.transient(mk(10000, 2000), { tStop: 0.15 }); assert.ok(low.ok, low.error);
  assert.equal(low.mcu.U2.serial.length, 0);
  assert.ok(low.mcu.U2.warnings.some(w => /Serial from A1 idles at 0\.8\d V on RX, below the 2\.4\d V this board reads as high: nothing is received/.test(w)), low.mcu.U2.warnings.join("; "));
});

test("bytes that arrive while a sketch sits in delay() do not cut the delay short; a read that waits goes on at once", () => {
  const talk = "void setup(){ Serial.begin(9600); delay(20); Serial.println(\"A\"); }\nvoid loop(){}";
  const slow = "void setup(){ Serial.begin(9600); pinMode(13, OUTPUT); }\nvoid loop(){ digitalWrite(13, HIGH); delay(100); digitalWrite(13, LOW); delay(100); }";
  const wait = "void setup(){ Serial.begin(9600); Serial.setTimeout(5000); String s = Serial.readStringUntil('\\n'); Serial.println(millis()); }\nvoid loop(){}";
  const mk = code => ({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "R1", kind: "R", nodes: [3, 0], r: 1e4 },
    { id: "U1", name: "A1", kind: "MCU", board: "uno", code: talk, nodes: [0, 1, 1, 0, 2], keys: ["D1"], has: {} },
    { id: "U2", name: "A2", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2, 3], keys: ["D0", "D13"], has: {} }] });
  const r = E.transient(mk(slow), { tStop: 0.25 }); assert.ok(r.ok, r.error);
  const y = r.nodes[3], dn = r.t.find((t, k) => k > 0 && y[k - 1] > 2.5 && y[k] <= 2.5);
  near(dn, 0.1, 0.002, "pin 13 goes low after its 100 ms, though a byte came at 20 ms");
  const w = E.transient(mk(wait), { tStop: 0.1 }); assert.ok(w.ok, w.error);
  near(+w.mcu.U2.serial[0].s, 20, 2, "readStringUntil() returns when the line comes, not at its time-out");
});

// ---- peripheral parts: the 74HC595, the rotary encoder, the servo ----
test("shiftOut fills a 74HC595: each byte shows on Q0 to Q7 after the latch pin rises", () => {
  const code = "void setup(){ pinMode(11, OUTPUT); pinMode(12, OUTPUT); pinMode(8, OUTPUT); }\nvoid loop(){ for (int n = 0; n < 256; n += 51) { digitalWrite(8, LOW); shiftOut(11, 12, MSBFIRST, n); digitalWrite(8, HIGH); delay(10); } }";
  const adc = (k, n) => ({ id: "in" + k, kind: "ADC", nodes: [n, 0, 1], out: "u#" + k, p: { lo: 0.3, hi: 0.5, hyst: true, rise: 0, fall: 0 } });
  const Q = Array.from({ length: 8 }, (_, i) => "u#Q" + i).concat("u#Q7S"), els = [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 },
    { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2, 3, 4], keys: ["D11", "D12", "D8"], has: {} }, adc("DS", 2), adc("SH", 3), adc("ST", 4),
    { id: "u", kind: "DIG", type: "sr595", in: ["u#DS", "u#SH", "u#ST", null, null], out: Q, p: { delay: 17e-9 } }];
  for (let i = 0; i < 8; i++) els.push({ id: "o" + i, kind: "DAC", nodes: [5 + i, 0, 1], in: "u#Q" + i, p: { tri: true, trise: 6e-9, tfall: 6e-9 } }, { id: "rl" + i, kind: "R", nodes: [5 + i, 0], r: 10e3 });
  const r = E.transient({ nodeCount: 13, elements: els }, { tStop: 0.055 });
  assert.ok(r.ok, r.error);
  const at = (n, x) => { let k = 0; while (k < r.t.length - 1 && r.t[k] < x) k++; return r.nodes[n][k]; };
  // a byte takes about 0.2 ms to shift; each is held 10 ms
  [0, 51, 102, 153, 204].forEach((v, j) => { const x = j * 0.0102 + 0.006, got = Array.from({ length: 8 }, (_, i) => (at(5 + i, x) > 2.5 ? 1 << i : 0)).reduce((a, b) => a + b, 0); assert.equal(got, v, `byte ${j}`); });
});

test("a rotary encoder into a sketch: an interrupt on A counts up clockwise and down the other way; a live run takes turns and a press", () => {
  const code = "volatile int n = 0; int shown = 0;\nvoid turn(){ if (digitalRead(3)) n++; else n--; }\nvoid setup(){ pinMode(2, INPUT_PULLUP); pinMode(3, INPUT_PULLUP); pinMode(4, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(2), turn, FALLING); Serial.begin(9600); }\n"
    + "void loop(){ noInterrupts(); int k = n; interrupts(); if (k != shown) { shown = k; Serial.println(k); } if (!digitalRead(4)) { Serial.println(\"down\"); while (!digitalRead(4)) delay(1); } }";
  const sw = (k, n) => [{ id: "k" + k, kind: "DAC", nodes: [10 + n, 0, 0], in: "e#" + k, p: { sw: true, trise: 0, tfall: 0 } }, { id: "r" + k, kind: "R", nodes: [10 + n, n], r: 0.1 }];
  const mk = p => ({ nodeCount: 15, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2, 3, 4], keys: ["D2", "D3", "D4"], has: {} },
    { id: "e", kind: "DIG", type: "encoder", in: [], out: ["e#a", "e#b", "e#s"], p }, ...sw("a", 2), ...sw("b", 3), ...sw("s", 4)] });
  const said = r => r.mcu.U1.serial.map(q => q.s.trim()).join(" ");
  const r = E.transient(mk({ motion: "both", rate: 50, count: 4, start: 0.01, press: 0.25, hold: 0.02 }), { tStop: 0.3 });
  assert.ok(r.ok, r.error); assert.equal(said(r), "1 2 3 4 3 2 1 0 down");
  // live: nothing by itself; two detents right, one left, a press
  const s = E.transientLive(mk({ motion: "none" }), { tStop: 1 }), out = [];
  for (let k = 1; k <= 6; k++) {
    if (k === 2) assert.equal(s.patch([{ id: "e", turn: 2 }]), 1);
    if (k === 3) s.patch([{ id: "e", turn: -1 }]);
    if (k === 4) s.patch([{ id: "e", press: 1 }]);
    if (k === 5) s.patch([{ id: "e", press: 0 }]);
    assert.equal(s.run(k * 0.1), null); const q = s.take(); out.push(q.mcu.U1.serial.map(x => x.s.trim()).join(" "));
    if (k === 6) assert.deepEqual(q.parts.e, { pos: 1, a: 0, b: 0, s: 0 });
  }
  assert.deepEqual(out, ["", "1 2", "1", "down", "", ""]);
});

test("the Servo library turns a servo: write(90) is a 1472 µs pulse every 20 ms, the horn goes there at the servo's speed", () => {
  const code = "#include <Servo.h>\nServo s;\nvoid setup(){ s.attach(9); s.write(0); delay(300); s.write(90); }\nvoid loop(){}";
  const nl = { nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2], keys: ["D9"], has: {} },
    { id: "in", kind: "ADC", nodes: [2, 0, 1], out: "m#sig", p: { lo: 0.25, hi: 0.45, hyst: true, rise: 0, fall: 0 } }, { id: "rin", kind: "R", nodes: [2, 0], r: 100e3 },
    { id: "m", kind: "DIG", type: "servo", in: ["m#sig"], out: ["m#mv"], p: { speed: 600, usMin: 500, usMax: 2400, span: 180, rest: 90 } },
    { id: "km", kind: "DAC", nodes: [3, 0, 0], in: "m#mv", p: { sw: true, trise: 0, tfall: 0 } }, { id: "rm", kind: "R", nodes: [1, 3], r: 25 }] };
  const r = E.transient(nl, { tStop: 0.6 });
  assert.ok(r.ok, r.error);
  const q = r.parts.m, a0 = (544 - 500) / 1900 * 180, a90 = (1472 - 500) / 1900 * 180;
  near(q.us, 1472, 1, "write(90): 544 + 90/180 of 1856 µs"); near(q.period, 0.02, 1e-4, "the frame"); near(q.angle, a90, 0.1, "the horn at the end"); assert.equal(q.moving, false);
  // from its rest at 90° down to write(0)'s place, held, then up again: the track's corners
  const lowest = Math.min(...q.track.map(p => p[1])); near(lowest, a0, 0.1, "write(0) is a 544 µs pulse: 4.2° on this servo");
  const up = q.track.filter(p => p[0] > 0.3), took = up[up.length - 2][0] - up[0][0]; near(took, (a90 - a0) / 600, 0.002, "the way up at 600°/s");
});

test("round() of a variable, the compiler's own texts, and a text plus a number as C++ takes it", () => {
  // round() of anything but a constant used to stop the sketch ("v_x is not defined")
  let r = run(sketch("float a = analogRead(A0) * 0.01; int n = round(a / 0.76); Serial.println(n); Serial.println(round(-2.5)); const int K = round(3.6); Serial.println(K); Serial.println(lround(a));"), { volts: { A0: 1.5 } });
  assert.deepEqual(r.errors, undefined); assert.deepEqual(lines(r).map(s => s.trim()), ["4", "-3", "4", "3"]);
  // __FILE__, __DATE__ and __TIME__ are texts and join the texts beside them; __LINE__ is the line's number
  r = run('void setup() { Serial.begin(9600);\nSerial.println(__FILE__);\nSerial.println(F("START " __FILE__ " from " __DATE__));\nSerial.println(__LINE__);\n}\nvoid loop() {}');
  assert.deepEqual(lines(r).map(s => s.trim()), ["sketch.ino", "START sketch.ino from Jan  1 2026", "4"]);
  // "text" + number compiles in C++ and moves along the text: it runs here the same way, with a note
  r = run(sketch('int zero = 5; Serial.println("Zero point = " + zero); Serial.println("abc" + 100); Serial.println(String("Zero point = ") + zero);'));
  assert.deepEqual(lines(r).map(s => s.trim()), ["point =", "", "Zero point = 5"]);
  assert.ok(r.warnings.some(w => /does not join them in C\+\+/.test(w)), "the note says what C++ does with it");
});

// ---- the SPICE export of a board (mcu-boards.js spice): the pins as what they did in a transient ----
// a PWL source's value at t, from the netlist's text
function pwlAt(lines, name, t) {
  const text = lines.join("\n"), m = new RegExp(`^V${name} \\S+ 0 (?:DC (\\S+)|PWL\\(([^)]*)\\))`, "m").exec(text);
  assert.ok(m, `no source ${name} in\n${text}`);
  if (m[1] !== undefined) return +m[1];
  const q = m[2].replace(/\n\+/g, " ").trim().split(/\s+/).map(Number); let v = q[1];
  for (let k = 0; k + 3 < q.length; k += 2) { if (t >= q[k + 2]) { v = q[k + 3]; continue; } if (t > q[k]) v = q[k + 1] + (q[k + 3] - q[k + 1]) * (t - q[k]) / (q[k + 2] - q[k]); break; }
  return v;
}
test("a transient keeps what each wired pin drove, and the SPICE export writes it as PWL sources", () => {
  // D13 blinks, D4 is an open-drain line (an output pulling low, then let go), D2 has its pull-up, A0 is only read
  const code = "void setup() { pinMode(13, OUTPUT); pinMode(2, INPUT_PULLUP); digitalWrite(4, LOW); } void loop() { digitalWrite(13, HIGH); pinMode(4, OUTPUT); delay(1); digitalWrite(13, LOW); pinMode(4, INPUT); analogRead(A0); delay(1); }";
  const nl = uno(code, ["D13", "D4", "D2", "A0"], [2, 3, 4, 5], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e3 }, { id: "R2", kind: "R", nodes: [1, 3], r: 4700 }, { id: "R3", kind: "R", nodes: [4, 0], r: 1e5 }, { id: "R4", kind: "R", nodes: [5, 0], r: 1e4 }], 6);
  const r = E.transient(nl, { tStop: 0.0061 });
  assert.ok(r.ok, r.error);
  const dr = r.mcu.U1.drive, el = B.get("uno").elec;
  assert.deepEqual(Object.keys(dr).sort(), ["A0", "D13", "D2", "D4"], "one record per wired pin");
  assert.deepEqual(dr.D13[0], [0, 0, 0, 0, 0], "an input while the board starts");
  assert.ok(dr.D13.length >= 7 && dr.D13.every((q, k) => !k || q[0] > dr.D13[k - 1][0]), "its changes in time's order");
  const last = dr.D13[dr.D13.length - 1];
  near(last[3] + last[4], 1 / el.rout, 1e-12, "an output: its two conductances add up to its output resistance");
  assert.ok(dr.D4.some(q => q[4] > 0) && dr.D4.some((q, k) => k && q[3] === 0 && q[4] === 0), "D4 pulls low and lets go");
  assert.deepEqual(dr.D2[dr.D2.length - 1].slice(3), [1 / el.rpu, 0], "D2 ends as its pull-up");
  assert.deepEqual(dr.A0, [[0, 0, 0, 0, 0]], "an input never drives");
  assert.deepEqual(r.mcu.U1.driveFull, {});
  // a live run keeps no record
  const live = E.transientLive(nl, { tStop: 1 }); live.run(0.002);
  assert.equal(live.take().mcu.U1.drive, null);

  const e = nl.elements.find(x => x.kind === "MCU"), nn = n => (n ? "N" + n : "0");
  const sp = B.spice(e, { id: "U1", nn, drive: dr, full: r.mcu.U1.driveFull, tStop: r.tStop }), text = sp.lines.join("\n");
  assert.equal(sp.how, "tran");
  assert.match(sp.lines[0], /^\* U1: a microcontroller board \(Arduino UNO R3\)\. SPICE cannot run its sketch.*in the last transient run \(0\.0061 s\)/);
  assert.match(text, /D13 output from \S+ s \(an input before\), \d+ changes; D4 input and output in turn, \d+ changes; D2 input, its pull resistor on from \S+ s; A0 input/);
  // every wired pin has its leakage; the output's current comes out of the supply (N1) and goes to ground
  ["D13", "D4", "D2", "A0"].forEach((k, i) => assert.match(text, new RegExp(`^RU1_${k}_lk N${2 + i} 0 100000000$`, "m")));
  assert.match(text, /^BU1_D13_h N1 N2 I=V\(U1_D13_s\)\*V\(U1_D13_g\)\*V\(N1,N2\)$/m);
  assert.match(text, /^BU1_D13_l N2 0 I=\(1-V\(U1_D13_s\)\)\*V\(U1_D13_g\)\*V\(N2,0\)$/m);
  assert.ok(!/U1_A0_s/.test(text), "an input is its leakage alone");
  // the sources say what the simulator's own stamp was: gh = s·g, gl = (1 − s)·g, at times away from the edges
  for (const t of [0.0005, 0.0015, 0.0025, 0.0045, 0.006]) {
    for (const k of ["D13", "D4", "D2"]) {
      let q = dr[k][0]; dr[k].forEach(x => { if (x[0] <= t) q = x; });
      const s = pwlAt(sp.lines, `U1_${k}_s`, t), g = pwlAt(sp.lines, `U1_${k}_g`, t);
      near(s * g, q[3], 1e-9, `${k} to the supply at ${t}`); near((1 - s) * g, q[4], 1e-9, `${k} to ground at ${t}`);
    }
  }
  // ngspice drops a PWL corner closer to the last than 5e-5 of its largest step: the corners are an edge time apart or more
  const times = /^VU1_D13_s \S+ 0 PWL\(([^)]*)\)/m.exec(text)[1].replace(/\n\+/g, " ").trim().split(/\s+/).filter((_, k) => k % 2 === 0).map(Number);
  assert.ok(times.every((t, k) => !k || t - times[k - 1] >= el.edge * 0.999), "no two corners closer than the edge time");
  assert.ok(sp.maxStep * 5e-5 < el.edge, "and the largest step keeps ngspice's corners apart");
});

test("with no transient the SPICE export has the pins as after setup(): levels, pull-ups, PWM as a square wave", () => {
  const code = "void setup() { pinMode(13, OUTPUT); digitalWrite(13, HIGH); pinMode(2, INPUT_PULLUP); analogWrite(9, 64); pinMode(7, OUTPUT); } void loop() { }";
  const nl = uno(code, ["D13", "D2", "D9", "D7", "A0"], [2, 3, 4, 5, 6], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e3 }, { id: "R2", kind: "R", nodes: [3, 0], r: 1e5 }, { id: "R3", kind: "R", nodes: [4, 0], r: 1e4 }, { id: "R4", kind: "R", nodes: [5, 0], r: 1e4 }, { id: "R5", kind: "R", nodes: [6, 0], r: 1e4 }], 7);
  const r = E.simulate(nl, { freq: 1000 });
  assert.ok(r.ok !== false && r.mcu && r.mcu.U1, "the operating point reports the board");
  const e = nl.elements.find(x => x.kind === "MCU"), nn = n => (n ? "N" + n : "0");
  const sp = B.spice(e, { id: "U1", nn, pins: r.mcu.U1.pins }), text = sp.lines.join("\n");
  assert.equal(sp.how, "op");
  assert.match(sp.lines[0], /after setup\(\) \(no transient run to take it from\).*run Analyze > Transient first and export again/);
  assert.match(text, /D13 output high; D2 input with its pull-up; D9 PWM 490\.196 Hz at 25\.098 %; D7 output low; A0 input/);
  assert.match(text, /^VU1_D13_s U1_D13_s 0 DC 1\nBU1_D13_h N1 N2 I=V\(U1_D13_s\)\*0\.04\*V\(N1,N2\)\nBU1_D13_l N2 0 I=\(1-V\(U1_D13_s\)\)\*0\.04\*V\(N2,0\)$/m);
  assert.match(text, /^RU1_D2_pu N1 N3 35000$/m);
  assert.match(text, /^VU1_D9_s U1_D9_s 0 PULSE\(0 1 0 2e-8 2e-8 0\.00051198 0\.00204\)$/m);
  // nothing simulated: the pins are inputs, as in reset
  const none = B.spice(e, { id: "U1", nn });
  assert.equal(none.how, "none");
  assert.match(none.lines[0], /nothing yet \(no simulation to take it from\)/);
  assert.equal(none.lines.filter(l => /^[VB]/.test(l)).length, 0);
  assert.equal(none.lines.filter(l => /_lk /.test(l)).length, 5);
});
