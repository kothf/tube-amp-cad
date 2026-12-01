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

for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-digital.js", "sim-engine.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, B = globalThis.McuBoards, K = globalThis.McuSketch;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// a sketch run against a mock board: the pins' voltages given, what it did recorded
function run(code, { board = "uno", tStop = 1, volts = {}, input = "" } = {}) {
  const b = B.get(board), c = K.compile(code, b);
  if (!c.ok) return { errors: c.errors };
  const ev = []; let now = 0;
  const v = k => (typeof volts[k] === "function" ? volts[k](now) : volts[k] || 0);
  const host = { mode: (k, m) => ev.push([now, "mode", k, m]), write: (k, x) => ev.push([now, "write", k, x]), latch: () => {}, pwm: (k, f, d) => ev.push([now, "pwm", k, f, d]), dac: (k, s) => ev.push([now, "dac", k, s]),
    read: k => (v(k) > b.elec.vcc / 2 ? 1 : 0), volts: v, vcc: () => b.elec.vcc, aref: () => b.elec.vcc };
  const r = c.start(host); if (input) r.input(input);
  let t = 0;
  for (let k = 0; k < 5e6 && t < tStop; k++) { now = t; const w = r.step(t, 1e-4); if (w === Infinity) break; t = Math.max(w, t); }
  return { ev, out: r.serial.map(x => x.s).join(""), error: r.error, warnings: r.warnings.concat(c.warnings.map(w => w.msg)), loops: r.loops };
}
const lines = r => r.out.trim().split("\n");
const sketch = body => `void setup() { Serial.begin(9600);\n${body}\n}\nvoid loop() {}`;

test("the three boards: widths, pins and constants", () => {
  assert.deepEqual(B.list.map(b => b.id), ["uno", "nano", "esp32"]);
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
  assert.match(err("#include <Servo.h>\nvoid setup() {} void loop() {}").msg, /Servo is not in the simulation yet/);
  assert.match(err("class Foo { }; void setup() {} void loop() {}").msg, /class is not supported/);
  assert.match(err("void setup() { PORTB = 1; } void loop() {}").msg, /direct AVR registers/);
  // at run time: the line the sketch stopped on
  const r = run("int a[3];\nint n = 5;\nvoid setup() {\n  a[n] = 1;\n}\nvoid loop() {}");
  assert.equal(r.error.line, 4); assert.match(r.error.msg, /index 5 is outside the array/);
  assert.match(run("void setup() { pinMode(34, OUTPUT); } void loop() {}", { board: "esp32" }).error.msg, /input-only/);
  assert.match(run("void setup() { digitalWrite(6, 1); } void loop() {}", { board: "esp32" }).error.msg, /flash memory/);
  // a library that only talks to the outside: it does nothing, with a note
  const w = run("#include <Wire.h>\nvoid setup() { Wire.begin(); Wire.beginTransmission(0x3C); Wire.write(1); Wire.endTransmission(); Serial.begin(9600); Serial.println(F(\"ok\")); }\nvoid loop() {}");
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

// ---- the boards in the simulation ----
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
