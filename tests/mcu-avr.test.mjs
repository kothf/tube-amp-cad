// Exact AVR mode (mcu-avr.js): the program the build made runs in the avr8js emulator inside the simulation
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { McuBuild, build } from "./mcu-build-env.mjs";

const ROOT = new URL("../", import.meta.url);
for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "avr8js.js", "mcu-avr.js", "sim-digital.js", "sim-engine.js", "tube-db.js", "spice-net.js", "cad-components.js"])
  runInThisContext(readFileSync(new URL(f, ROOT), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, A = globalThis.McuAvr, L = globalThis.CadLib, T = globalThis.TubeLcd;
E.loadWasm(readFileSync(new URL("sim-solver.wasm", ROOT)));

// every MCU of the netlist gets the program built from its sketch
async function exact(nl) {
  for (const e of nl.elements) if (e.kind === "MCU") {
    const r = await build(e.code, McuBuild.targetOf(e.board));
    assert.ok(r.ok, JSON.stringify(r.errors));
    e.hex = r.hex; e.sym = r.sym; e.exact = true;
  }
  return nl;
}
const tran = (nl, tStop) => { const r = E.transient(nl, { tStop }); assert.ok(r.ok, r.error); return r; };
const dig = (r, name) => r.digital.find(d => d.name === name);
const at = (r, node, t) => { let i = 0; while (i < r.t.length - 1 && r.t[i + 1] <= t) i++; return r.nodes[node][i]; };
const uno = (code, keys, nodes, more, extra, board = "uno") => ({ nodeCount: extra, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board, code, nodes: [0, 1, 0, 0, ...nodes], keys, has: {} }, ...more] });
const serial = (r, id = "U1") => r.mcu[id].serial.map(s => s.s).join("");
function wave(d) {
  const n = d.t.length, per = (d.t[n - 1] - d.t[n - 21]) / 10; let hi = 0;
  for (let i = n - 21; i < n - 1; i++) if (d.v[i] === 1) hi += d.t[i + 1] - d.t[i];
  return { f: 1 / per, duty: hi / (per * 10) };
}
// a circuit of the app's parts, by pin names
function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  Object.entries(parts).forEach(([key, [type, params]]) => {
    const def = L.LIB[type], c = { id: key, type, params: Object.assign({}, def.defaults, params), x: 0, y: 0, rot: 0 }, own = new Map();
    def.pins(c).forEach(p => { if (!map.has(key + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(key + "." + pid) ? map.get(key + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(key + "." + pid) });
  });
  return { nodeCount: n, elements: els };
}
function lcdText(s) {
  const lines = [];
  for (let r = 0; r < s.rows; r++) {
    let line = "";
    for (let c = 0; c < s.cols; c++) {
      const k = r * s.cols + c, on = (x, y) => { const b = k * 40 + y * 5 + x; return (s.px[b >> 3] >> (b & 7)) & 1; };
      let ch = "?";
      for (let code = 32; code < 128 && ch === "?"; code++) {
        let same = true;
        for (let y = 0; y < 7 && same; y++) for (let x = 0; x < 5 && same; x++) same = on(x, y) === ((T.FONT_A00[code * 8 + y] >> x) & 1);
        if (same) ch = String.fromCharCode(code);
      }
      line += ch;
    }
    lines.push(line.replace(/ +$/, ""));
  }
  return lines;
}

test("which boards have the mode, and the key of a built program", () => {
  for (const b of ["uno", "nano", "promini5", "promini3", "atmega328p", "atmega328p8", "mega"]) assert.ok(A.can(b), b);
  for (const b of ["leonardo", "micro", "attiny85", "attiny85_1"]) assert.ok(A.can(b), b);
  for (const b of ["esp32", "esp8266", "pico", "unor4"]) assert.ok(!A.can(b), b);
  const k = A.key("uno", "void setup() {}\nvoid loop() {}\n", []);
  assert.equal(k, A.key("uno", "void setup() {}\nvoid loop() {}\n", []));
  assert.notEqual(k, A.key("uno", "void setup() {}\nvoid loop() { }\n", []));
  assert.notEqual(k, A.key("nano", "void setup() {}\nvoid loop() {}\n", []));
  assert.notEqual(k, A.key("uno", "void setup() {}\nvoid loop() {}\n", [{ n: "Servo", v: "1.2.2" }]));
});

test("an Intel HEX file is read into the flash, with its address records", () => {
  const f = A.parseHex(":020000020000FC\n:040000000C943400F8\n:02000004000100F9\n:0200000012345B\n:00000001FF\n".replace(":0200000012345B", ":020000001234B8"), 0x20000).bytes;
  assert.deepEqual([...f.slice(0, 4)], [0x0c, 0x94, 0x34, 0x00]);
  assert.deepEqual([...f.slice(0x10000, 0x10002)], [0x12, 0x34]);
});

test("a board set to exact mode with no built program says so, and does not run the sketch", () => {
  const nl = uno("void setup() { pinMode(13, OUTPUT); digitalWrite(13, HIGH); } void loop() {}", ["D13"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1000 }], 3);
  nl.elements[1].exact = true;
  const r = E.transient(nl, { tStop: 0.01 }), m = r.mcu && r.mcu.U1;
  assert.ok(m && m.errors && m.errors.length, "an error is reported");
  assert.match(m.errors[0].msg, /buil/i);
  assert.ok(at(r, 2, 0.009) < 0.1);
});

test("Blink: the built program's edges fall where the real board's do, and the LED takes its current", async () => {
  const nl = await exact(uno("void setup() { pinMode(13, OUTPUT); } void loop() { digitalWrite(13, HIGH); delay(100); digitalWrite(13, LOW); delay(100); }", ["D13"], [2],
    [{ id: "R1", kind: "R", nodes: [2, 3], r: 220 }, { id: "D1", kind: "D", nodes: [3, 0], is: 1e-18, n: 2 }], 4));
  const r = tran(nl, 0.45), d = dig(r, "U1#D13"), m = r.mcu.U1;
  assert.ok(m.exact, "the report says the built program ran");
  const edges = [...d.t].filter((t, i) => t > 0.001 && d.v[i] !== d.v[i - 1]);
  assert.ok(edges.length >= 4);
  // delay(100) on a real UNO is 100 ms and a few microseconds of calls
  for (let i = 1; i < edges.length; i++) assert.ok(Math.abs(edges[i] - edges[i - 1] - 0.1) < 2e-4, `edge ${i}: ${edges[i] - edges[i - 1]}`);
  const i = (at(r, 2, 0.05) - at(r, 3, 0.05)) / 220;
  assert.ok(i > 0.008 && i < 0.02, `LED current ${i}`);
  assert.ok(at(r, 2, 0.15) < 0.1);
});

test("ADC, both PWM timers, pull-ups and Serial, and the operating point", async () => {
  const code = "void setup() { Serial.begin(9600); pinMode(2, INPUT_PULLUP); pinMode(4, INPUT_PULLUP); analogWrite(9, 128); analogWrite(5, 128); } void loop() { Serial.print(analogRead(A0)); Serial.print(' '); Serial.print(digitalRead(2)); Serial.println(digitalRead(4)); delay(20); }";
  const nl = await exact(uno(code, ["A0", "D9", "D5", "D2", "D4"], [2, 3, 4, 5, 7], [{ id: "R1", kind: "R", nodes: [1, 2], r: 10e3 }, { id: "R2", kind: "R", nodes: [2, 0], r: 10e3 },
    { id: "R3", kind: "R", nodes: [3, 6], r: 10e3 }, { id: "C1", kind: "C", nodes: [6, 0], c: 1e-6 }, { id: "R4", kind: "R", nodes: [4, 0], r: 10e3 }, { id: "R5", kind: "R", nodes: [7, 0], r: 100 }], 8));
  const r = tran(nl, 0.1), lines = serial(r).trim().split(/\r?\n/);
  assert.ok(lines.length >= 4);
  for (const l of lines) assert.match(l, /^51[12] 10$/);
  assert.equal(r.mcu.U1.baud, 9600);
  const p9 = wave(dig(r, "U1#D9")), p5 = wave(dig(r, "U1#D5"));
  assert.ok(Math.abs(p9.f - 490.2) < 0.5 && Math.abs(p9.duty - 128 / 255) < 0.002, JSON.stringify(p9));
  // fast PWM is high for OCR + 1 counts of 256
  assert.ok(Math.abs(p5.f - 976.56) < 1 && Math.abs(p5.duty - 129 / 256) < 0.002, JSON.stringify(p5));
  assert.ok(at(r, 5, 0.05) > 4.5, "pin 2 is pulled up");
  // with no run, a PWM pin stands as its average
  const dc = E.dcOperatingPoint(E.buildCircuit(nl));
  const v = n => dc.x[n - 1];
  assert.ok(Math.abs(v(2) - 2.5) < 0.01);
  assert.ok(Math.abs(v(6) - 5 * 128 / 255) < 0.02, `PWM average ${v(6)}`);
  assert.ok(Math.abs(v(4) - 5 * 129 / 256) < 0.05, `fast PWM average ${v(4)}`);
  assert.ok(v(5) > 4.5);
});

test("I2C by the chip's own TWI: a PCF8574 backpack LCD shows the text", async () => {
  const code = `#include <Wire.h>
void wr(byte v) { Wire.beginTransmission(0x27); Wire.write(v | 8); Wire.endTransmission(); }
void nib(byte n, byte rs) { byte v = (n << 4) | rs; wr(v); wr(v | 4); delayMicroseconds(1); wr(v); delayMicroseconds(50); }
void send(byte b, byte rs) { nib(b >> 4, rs); nib(b & 15, rs); }
void setup() { Wire.begin(); Serial.begin(115200); for (byte a = 0x20; a < 0x40; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) { Serial.print("found 0x"); Serial.println(a, HEX); } }
  delay(50); nib(3, 0); delay(5); nib(3, 0); delay(5); nib(3, 0); delay(1); nib(2, 0); send(0x28, 0); send(0x0c, 0); send(0x01, 0); delay(2); send(0x06, 0);
  const char *s = "I2C exact"; while (*s) send(*s++, 1); }
void loop() {}`;
  const nl = await exact(netlist({ U: ["mcu", { board: "uno", code }], L: ["lcd", { iface: "i2c" }] }, { "0": ["U.GND", "L.GND"], V5: ["U.5V", "L.VCC"], SDA: ["U.A4", "L.SDA"], SCL: ["U.A5", "L.SCL"] }));
  const r = tran(nl, 0.35);
  assert.equal(serial(r, "U").trim(), "found 0x27");
  assert.equal(lcdText(r.disp.L.final)[0], "I2C exact");
});

test("SPI by the chip's own port sets an MCP4131, and 1-Wire by hand reads a DS18B20", async () => {
  const spi = "#include <SPI.h>\nvoid w(byte a, byte b) { digitalWrite(10, LOW); SPI.transfer(a); SPI.transfer(b); digitalWrite(10, HIGH); }\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); delay(10); w(0, 32); delay(10); w(0, 64); }\nvoid loop() {}";
  const nets = { "0": ["U.GND", "D.VSS", "D.P0B"], V5: ["U.5V", "D.VDD", "D.P0A"], CS: ["U.D10", "D.CS"], CK: ["U.D13", "D.SCK"], DI: ["U.D11", "D.SDI"], W: ["D.P0W"] };
  let r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code: spi }], D: ["chip", { model: "MCP4131", r: "103" }] }, nets)), 0.03);
  const w = Object.keys(nets).indexOf("W");
  assert.ok(Math.abs(at(r, w, 0.015) - 5 * 32 / 128) < 0.1, `wiper at 32: ${at(r, w, 0.015)}`);
  assert.ok(Math.abs(at(r, w, 0.029) - 2.5) < 0.1, `wiper at 64: ${at(r, w, 0.029)}`);
  assert.ok(r.mcu.U.buses.spi, "the SPI bus is reported");

  const ow = `const byte P = 2;
void low() { pinMode(P, OUTPUT); digitalWrite(P, LOW); } void rel() { pinMode(P, INPUT); }
bool rst() { low(); delayMicroseconds(480); rel(); delayMicroseconds(70); bool p = !digitalRead(P); delayMicroseconds(410); return p; }
void wb(bool b) { noInterrupts(); low(); delayMicroseconds(b ? 6 : 60); rel(); interrupts(); delayMicroseconds(b ? 64 : 10); }
bool rb() { noInterrupts(); low(); delayMicroseconds(3); rel(); delayMicroseconds(9); bool b = digitalRead(P); interrupts(); delayMicroseconds(55); return b; }
void w8(byte v) { for (byte i = 0; i < 8; i++) wb(v & (1 << i)); } byte r8() { byte v = 0; for (byte i = 0; i < 8; i++) if (rb()) v |= 1 << i; return v; }
void setup() { Serial.begin(9600); digitalWrite(P, LOW); Serial.println(rst()); w8(0xCC); w8(0x44); delay(800); rst(); w8(0xCC); w8(0xBE); int lo = r8(), hi = r8(); Serial.println(((hi << 8) | lo) / 16.0);
  // a reset while it still converts: it answers the reset's falling edge as a read slot (a 0), and must still see the reset
  rst(); w8(0xCC); w8(0x44); delay(100); Serial.println(rst());
  // the alarm search (0xEC): a sensor at or over TH takes part (its first code bit and that bit's complement differ),
  // one inside its limits stays silent (both read 1)
  for (byte th = 20; th <= 30; th += 10) { rst(); w8(0xCC); w8(0x4E); w8(th); w8(10); w8(0x7F); rst(); w8(0xCC); w8(0x44); delay(800); rst(); w8(0xEC); bool a = rb(), b = rb(); Serial.println(a != b); } }
void loop() {}`;
  r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code: ow }], T: ["chip", { model: "DS18B20", temp: 23.5 }], RP: ["resistor", { r: 4700 }] }, { "0": ["U.GND", "T.GND"], V5: ["U.5V", "T.VDD", "RP.1"], DQ: ["U.D2", "T.DQ", "RP.2"] })), 2.8);
  assert.deepEqual(serial(r, "U").trim().split(/\r?\n/), ["1", "23.50", "1", "1", "0"]);
});

test("a character LCD read back: the busy flag, the address counter and a character; an ST7920 takes a serial stream at 1 MHz", async () => {
  const code = `const byte RS = 12, RW = 10, EN = 11; unsigned polls = 0;
void dir(byte m) { for (byte i = 0; i < 8; i++) pinMode(2 + i, m); }
void put(byte v) { dir(OUTPUT); for (byte i = 0; i < 8; i++) digitalWrite(2 + i, (v >> i) & 1); digitalWrite(EN, HIGH); delayMicroseconds(1); digitalWrite(EN, LOW); }
byte get(byte rs) { dir(INPUT); digitalWrite(RS, rs); digitalWrite(RW, HIGH); digitalWrite(EN, HIGH); delayMicroseconds(1); byte v = 0; for (byte i = 0; i < 8; i++) if (digitalRead(2 + i)) v |= 1 << i; digitalWrite(EN, LOW); digitalWrite(RW, LOW); return v; }
void wait() { while (get(0) & 0x80) polls++; }
void wr(byte rs, byte v) { wait(); digitalWrite(RS, rs); put(v); }
void setup() { Serial.begin(9600); pinMode(RS, OUTPUT); pinMode(RW, OUTPUT); pinMode(EN, OUTPUT); delay(50);
  for (byte i = 0; i < 3; i++) { digitalWrite(RS, LOW); put(0x38); delay(5); }
  wr(0, 0x0C); wr(0, 0x01); wr(0, 0x06); wr(1, 'O'); wr(1, 'K');
  wait(); Serial.println(get(0) & 0x7F); Serial.println(polls > 0);
  wr(0, 0x80); wait(); Serial.println((char)get(1)); wait(); Serial.println(get(0) & 0x7F); }
void loop() {}`;
  let nets = { "0": ["U.GND", "L.VSS", "L.V0", "L.K"], V5: ["U.5V", "L.VDD", "L.A"], RS: ["U.D12", "L.RS"], RW: ["U.D10", "L.RW"], EN: ["U.D11", "L.E"] };
  for (let i = 0; i < 8; i++) nets["DB" + i] = ["U.D" + (i + 2), "L.D" + i];
  let r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], L: ["lcd", { model: "1602" }] }, nets)), 0.2);
  assert.equal(lcdText(r.disp.L.final)[0], "OK");
  assert.deepEqual(serial(r, "U").trim().split(/\r?\n/), ["2", "1", "O", "1"], "address 2 after two characters; the clear was waited for; the character read back; the read moved the address on");
  assert.deepEqual(r.disp.L.warnings.filter(w => /lost/.test(w)), []);

  // ST7920, serial (PSB low): the sync byte and the two halves of each byte, one after the other at 1 MHz as U8g2 sends them
  const st = `#include <SPI.h>
void tx(byte sync, byte c) { SPI.transfer(sync); SPI.transfer(c & 0xF0); SPI.transfer(c << 4); }
void setup() { pinMode(10, OUTPUT); SPI.begin(); SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE3)); delay(50); digitalWrite(10, HIGH);
  tx(0xF8, 0x30); tx(0xF8, 0x0C); tx(0xF8, 0x01); delay(2); tx(0xF8, 0x80); for (byte i = 0; i < 16; i++) tx(0xFA, 'A' + i); digitalWrite(10, LOW); }
void loop() {}`;
  nets = { "0": ["U.GND", "L.VSS", "L.PSB", "L.BLK"], V5: ["U.5V", "L.VDD", "L.BLA"], CS: ["U.D10", "L.RS"], SID: ["U.D11", "L.RW"], CLK: ["U.D13", "L.E"] };
  r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code: st }], L: ["lcd", { model: "ST7920" }] }, nets)), 0.1);
  assert.deepEqual(r.disp.L.warnings.filter(w => /lost/.test(w)), []);
  let n = 0; r.disp.L.final.px.forEach(b => { for (let k = 0; k < 8; k++) n += (b >> k) & 1; });
  assert.ok(n > 200, `sixteen characters drawn: ${n} dots`);
});

test("timer 1 against the circuit: input capture, the counter clocked from its pin, the analogue comparator", async () => {
  const gen = o => ["siggen", Object.assign({ wave: "pulse", vlo: 0, vhi: 5, td: 0, tr: 1e-6, tf: 1e-6, rs: 50 }, o)];
  const lines = r => serial(r, "U").trim().split(/\r?\n/);
  // a 2 kHz pulse train on ICP1 (D8), the timer at 2 MHz: 1000 counts between rising edges, 300 from a rise to the fall
  let code = `volatile unsigned a, b, n; volatile byte k;
ISR(TIMER1_CAPT_vect) { unsigned c = ICR1; if (k == 0) a = c; if (k == 1) b = c; if (k == 2) { n = c; TCCR1B &= ~_BV(ICES1); } if (k == 3) n = c - n; if (k < 4) k++; }
void setup() { Serial.begin(9600); TCCR1A = 0; TCCR1B = _BV(ICES1) | _BV(CS11); TIMSK1 = _BV(ICIE1); delay(20); Serial.println(b - a); Serial.println(n); }
void loop() {}`;
  let r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], G: gen({ per: 0.0005, pw: 0.00015 }) }, { "0": ["U.GND", "G.-"], SIG: ["U.D8", "G.+"] })), 0.05);
  let s = lines(r);
  assert.ok(Math.abs(+s[0] - 1000) <= 2, `a period of 1000 counts: ${s[0]}`);
  assert.ok(Math.abs(+s[1] - 300) <= 3, `high for 300 counts: ${s[1]}`);
  // 5 kHz on T1 (D5), the timer clocked from the pin: 500 counts in 100 ms
  code = `void setup() { Serial.begin(9600); TCCR1A = 0; TCCR1B = _BV(CS12) | _BV(CS11) | _BV(CS10); TCNT1 = 0; delay(100); Serial.println(TCNT1); }\nvoid loop() {}`;
  r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], G: gen({ per: 0.0002, pw: 0.0001 }) }, { "0": ["U.GND", "G.-"], SIG: ["U.D5", "G.+"] })), 0.15);
  assert.ok(Math.abs(+lines(r)[0] - 500) <= 3, `500 pulses counted: ${lines(r)[0]}`);
  // the comparator: a 100 Hz sine around 2.5 V on AIN0 (D6) against 2.5 V on AIN1 (D7): ten rises in 100 ms; its output read
  code = `volatile unsigned n; ISR(ANALOG_COMP_vect) { n++; }
void setup() { Serial.begin(9600); ACSR = _BV(ACIE) | _BV(ACIS1) | _BV(ACIS0); delay(102); Serial.println(n); ACSR = 0; delay(1); byte hi = 0; for (byte i = 0; i < 40; i++) { if (ACSR & _BV(ACO)) hi++; delay(1); } Serial.println(hi > 10 && hi < 30); }
void loop() {}`;
  r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], G: ["siggen", { wave: "sine", freq: 100, amp: 1, offset: 2.5, rs: 50 }], R1: ["resistor", { r: 10000 }], R2: ["resistor", { r: 10000 }], V: ["vdc", { v: 5 }] },
    { "0": ["U.GND", "G.-", "R2.2", "V.-"], VR: ["V.+", "R1.1"], SIG: ["U.D6", "G.+"], REF: ["U.D7", "R1.2", "R2.1"] })), 0.2);
  s = lines(r);
  assert.ok(Math.abs(+s[0] - 10) <= 1, `ten rising crossings in 100 ms: ${s[0]}`);
  assert.equal(s[1], "1", "ACO is high for about half of the time");
});

test("an MCP4725 takes the general call: reset reloads its EEPROM value, wake-up ends power-down", async () => {
  const code = `#include <Wire.h>
void w(byte a, byte b, byte c) { Wire.beginTransmission(0x60); Wire.write(a); Wire.write(b); Wire.write(c); Wire.endTransmission(); }
void gc(byte b) { Wire.beginTransmission(0); Wire.write(b); Serial.println(Wire.endTransmission()); }
void setup() { Serial.begin(9600); Wire.begin(); w(0x60, 0x80, 0x00); delay(20); w(0x44, 0x00, 0x00); delay(20); Serial.println(analogRead(A0)); gc(0x06); delay(5); Serial.println(analogRead(A0));
  w(0x42, 0x40, 0x00); delay(5); Serial.println(analogRead(A0)); gc(0x09); delay(5); Serial.println(analogRead(A0)); }
void loop() {}`;
  const r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], A: ["chip", { model: "MCP4725" }], RL: ["resistor", { r: 100000 }], RA: ["resistor", { r: 4700 }], RB: ["resistor", { r: 4700 }] },
    { "0": ["U.GND", "A.GND", "A.A0", "RL.2"], V5: ["U.5V", "A.VDD", "RA.1", "RB.1"], OUT: ["A.OUT", "RL.1", "U.A0"], SDA: ["U.A4", "A.SDA", "RA.2"], SCL: ["U.A5", "A.SCL", "RB.2"] })), 0.2);
  const s = serial(r, "U").trim().split(/\r?\n/).map(Number);
  assert.ok(s[0] < 4, `powered down with 0 in the register: ${s[0]}`);
  assert.equal(s[1], 0, "the general call is acknowledged");
  assert.ok(Math.abs(s[2] - 512) < 4, `after the reset, the EEPROM's half scale: ${s[2]}`);
  assert.ok(s[3] < 8, `quarter scale written, but powered down: ${s[3]}`);
  assert.ok(Math.abs(s[5] - 256) < 4, `woken up: a quarter of the supply: ${s[5]}`);
});

test("power-down sleep woken by a button's low level: once for each press, not again when the interrupt is attached anew", async () => {
  const code = `#include <avr/sleep.h>
volatile byte w; void wake() { sleep_disable(); detachInterrupt(0); w++; }
void setup() { Serial.begin(9600); pinMode(2, INPUT_PULLUP); delay(20); }
void loop() { set_sleep_mode(SLEEP_MODE_PWR_DOWN); noInterrupts(); sleep_enable(); attachInterrupt(0, wake, LOW); interrupts(); sleep_cpu(); sleep_disable(); Serial.println(w); while (!digitalRead(2)) ; delay(20); }`;
  const r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], E: ["encoder", { motion: "none", press: 0.2 }] }, { "0": ["U.GND", "E.S2"], BTN: ["U.D2", "E.S1"] })), 0.6);
  assert.deepEqual(serial(r, "U").trim().split(/\r?\n/), ["1"]);
});

test("an ADS1115's ready pin: a pulse at each conversion in the continuous mode, low until the next start in single shots", async () => {
  const head = `#include <Wire.h>
volatile unsigned int n = 0; void rdy() { n++; }
void w(byte r, unsigned v) { Wire.beginTransmission(0x48); Wire.write(r); Wire.write(v >> 8); Wire.write(v & 255); Wire.endTransmission(); }
int rd() { Wire.beginTransmission(0x48); Wire.write(0); Wire.endTransmission(); Wire.requestFrom(0x48, 2); int h = Wire.read(); return (h << 8) | Wire.read(); }
`;
  const parts = { U: ["mcu", { board: "uno" }], A: ["chip", { model: "ADS1115" }], R1: ["resistor", { r: 10000 }], R2: ["resistor", { r: 10000 }], RP: ["resistor", { r: 10000 }], RA: ["resistor", { r: 4700 }], RB: ["resistor", { r: 4700 }] };
  const nets = { "0": ["U.GND", "A.GND", "A.ADDR", "R2.2"], V5: ["U.5V", "A.VDD", "R1.1", "RP.1", "RA.1", "RB.1"], IN: ["A.A0", "R1.2", "R2.1"], RDY: ["A.ALRT", "RP.2", "U.D2"], SDA: ["U.A4", "A.SDA", "RA.2"], SCL: ["U.A5", "A.SCL", "RB.2"] };
  const run = async (code, t) => { const P = JSON.parse(JSON.stringify(parts)); P.U[1].code = head + code; return serial(tran(await exact(netlist(P, nets)), t), "U").trim().split(/\r?\n/); };
  // continuous, 250 a second, A0 against ground at ±4.096 V: a pulse every 4 ms, whether the sketch reads meanwhile or not
  let s = await run(`void setup() { Serial.begin(9600); Wire.begin(); attachInterrupt(0, rdy, FALLING); w(2, 0); w(3, 0x8000); w(1, 0x42A0); unsigned long t0 = millis(); while (millis() - t0 < 100) ; Serial.println(n); n = 0; t0 = millis(); long sum = 0; while (millis() - t0 < 100) sum += rd(); Serial.println(n); Serial.println(rd()); }\nvoid loop() {}`, 0.3);
  assert.ok(Math.abs(+s[0] - 25) <= 1, `25 conversions in 100 ms: ${s[0]}`);
  assert.ok(Math.abs(+s[1] - 25) <= 1, `25 in 100 ms while the sketch reads all the time: ${s[1]}`);
  assert.ok(Math.abs(+s[2] - 20000) < 200, `2.5 V of 4.096 V: ${s[2]}`);
  // single shot at 860 a second: the pin falls when the conversion is done and stays low until the next is started
  s = await run(`void setup() { Serial.begin(9600); Wire.begin(); pinMode(2, INPUT); w(2, 0); w(3, 0x8000); w(1, 0xC3E0); Serial.println(digitalRead(2)); delay(3); Serial.println(digitalRead(2)); w(1, 0xC3E0); Serial.println(digitalRead(2)); delay(3); Serial.println(digitalRead(2)); w(1, 0x43E3); Serial.println(digitalRead(2)); }\nvoid loop() {}`, 0.1);
  assert.deepEqual(s, ["1", "0", "1", "0", "1"]);
  // the comparator: over Hi_thresh the pin is asserted (low)
  s = await run(`void setup() { Serial.begin(9600); Wire.begin(); pinMode(2, INPUT); w(2, 8000); w(3, 16000); w(1, 0x42A0); delay(20); Serial.println(digitalRead(2)); w(3, 24000); w(2, 22000); delay(20); Serial.println(digitalRead(2)); }\nvoid loop() {}`, 0.1);
  assert.deepEqual(s, ["0", "1"]);
});

test("an interrupt on a pin, power-down sleep woken by the watchdog, and a watchdog reset that keeps the EEPROM", async () => {
  let code = "volatile int n = 0; void hit() { n++; } void setup() { Serial.begin(9600); attachInterrupt(digitalPinToInterrupt(2), hit, RISING); } void loop() { delay(100); Serial.println(n); }";
  let nl = await exact({ nodeCount: 3, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "V2", kind: "V", nodes: [2, 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td: 0.001, tr: 1e-6, tf: 1e-6, pw: 0.01, per: 0.02 } }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 0, 0, 2], keys: ["D2"], has: {} }] });
  let r = tran(nl, 0.25);
  assert.deepEqual(serial(r).trim().split(/\r?\n/), ["5", "10"]);

  code = `#include <avr/sleep.h>\n#include <avr/wdt.h>\nISR(WDT_vect) { }
void setup() { pinMode(13, OUTPUT); MCUSR = 0; WDTCSR = (1 << WDCE) | (1 << WDE); WDTCSR = (1 << WDIE) | (1 << WDP2); }
void loop() { digitalWrite(13, !digitalRead(13)); set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_enable(); sleep_cpu(); sleep_disable(); }`;
  nl = await exact(uno(code, ["D13"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1000 }], 3));
  r = tran(nl, 0.9);
  const d = dig(r, "U1#D13"), edges = [...d.t].filter((t, i) => t > 0.001 && d.v[i] !== d.v[i - 1]);
  assert.ok(edges.length >= 3, `edges ${edges}`);
  // the watchdog's 250 ms setting is 32768 cycles of its 128 kHz clock
  for (let i = 1; i < edges.length; i++) assert.ok(Math.abs(edges[i] - edges[i - 1] - 0.256) < 0.002, `woke after ${edges[i] - edges[i - 1]}`);

  code = `#include <EEPROM.h>\n#include <avr/wdt.h>\nvoid setup() { Serial.begin(9600); byte n = EEPROM.read(0); if (n == 255) n = 0; Serial.print("boot "); Serial.print(n); Serial.print(" cause "); Serial.println(MCUSR); MCUSR = 0; EEPROM.write(0, n + 1); wdt_enable(WDTO_120MS); }\nvoid loop() { }`;
  nl = await exact(uno(code, [], [], [], 2));
  r = tran(nl, 0.4);
  const lines = serial(r).trim().split(/\r?\n/);
  assert.equal(lines[0], "boot 0 cause 1");
  assert.equal(lines[1], "boot 1 cause 8");
  assert.ok(lines.length >= 3);
});

test("a read of a pin sees the circuit at that moment; the ADC runs free; a PCF8574 backpack is read back", async () => {
  // pulseIn() of a 300 µs pulse that comes at 1 ms: the loop that waits for it polls the pin (seen within 20 µs),
  // and once the pin has changed the program watches it (within 2 µs)
  let code = "void setup() { Serial.begin(115200); pinMode(13, OUTPUT); unsigned long w = pulseIn(2, HIGH, 20000UL); Serial.println(w); while (!(PIND & 4)) { } PORTB |= 0x20; }\nvoid loop() { }";
  let nl = await exact({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "V2", kind: "V", nodes: [2, 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td: 0.001, tr: 1e-7, tf: 1e-7, pw: 0.0003, per: 0.004 } },
    { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 0, 0, 2, 3], keys: ["D2", "D13"], has: {} }, { id: "R1", kind: "R", nodes: [3, 0], r: 1000 }] });
  let r = tran(nl, 0.0062);
  const w = +serial(r).trim();
  assert.ok(Math.abs(w - 300) <= 24, `pulseIn gave ${w}`);
  const d = dig(r, "U1#D13"), up = [...d.t].find((t, i) => i > 0 && d.v[i] === 1 && d.v[i - 1] === 0);
  assert.ok(up > 0.005 && up - 0.005 < 22e-6, `pin 13 followed the second pulse after ${(up - 0.005) * 1e6} µs`);

  code = "volatile unsigned long count = 0; volatile unsigned int last = 0; ISR(ADC_vect) { last = ADC; count++; }\nvoid setup() { Serial.begin(115200); ADMUX = _BV(REFS0); ADCSRB = 0; ADCSRA = _BV(ADEN) | _BV(ADSC) | _BV(ADATE) | _BV(ADIE) | 7; }\nvoid loop() { delay(50); noInterrupts(); unsigned long c = count; unsigned int v = last; interrupts(); Serial.print(c); Serial.print(' '); Serial.println(v); }";
  r = tran(await exact(uno(code, ["A0"], [2], [{ id: "R1", kind: "R", nodes: [1, 2], r: 10e3 }, { id: "R2", kind: "R", nodes: [2, 0], r: 10e3 }], 3)), 0.06);
  const m = /^(\d+) (\d+)/.exec(serial(r)) || [];
  // a conversion every 13 cycles of the 125 kHz ADC clock
  assert.ok(Math.abs(+m[1] - 481) <= 3 && Math.abs(+m[2] - 511.5) <= 1, serial(r));

  code = "#include <Wire.h>\nbyte rd() { Wire.requestFrom(0x27, 1); return Wire.read(); }\nvoid wr(byte v) { Wire.beginTransmission(0x27); Wire.write(v); Wire.endTransmission(); }\nvoid setup() { Wire.begin(); Serial.begin(115200); wr(0); Serial.print(rd(), HEX); Serial.print(' '); wr(0xff); Serial.print(rd(), HEX); Serial.print(' '); wr(0xfb); Serial.println(rd(), HEX); }\nvoid loop() {}";
  r = tran(await exact(netlist({ U: ["mcu", { board: "uno", code }], L: ["lcd", { iface: "i2c" }] }, { "0": ["U.GND", "L.GND"], V5: ["U.5V", "L.VCC"], SDA: ["U.A4", "L.SDA"], SCL: ["U.A5", "L.SCL"] })), 0.02);
  // all low; all let go: P3 held low by the backlight transistor, the LCD (R/W and E high, RS high) drives a space; E low: the data pins float high
  assert.equal(serial(r, "U").trim(), "0 27 F3");
});

test("a Mega 2560: two serial ports, an upper ADC channel, PWM of timers 0 and 5", async () => {
  const code = `void setup() { Serial.begin(9600); Serial1.begin(9600); analogWrite(4, 128); analogWrite(44, 64); pinMode(53, OUTPUT); digitalWrite(53, HIGH); }\nvoid loop() { delay(50); Serial.println(analogRead(A8)); Serial1.print("x"); }`;
  const nl = await exact({ nodeCount: 7, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "mega", code, nodes: [0, 1, 0, 0, 2, 3, 4, 5, 6], keys: ["D13", "D4", "D44", "A8", "D53"], has: {} },
    { id: "R1", kind: "R", nodes: [1, 5], r: 3e4 }, { id: "R2", kind: "R", nodes: [5, 0], r: 1e4 }, { id: "R3", kind: "R", nodes: [6, 0], r: 1e4 }] });
  const r = tran(nl, 0.17);
  assert.match(serial(r).trim().split(/\r?\n/)[0], /^25[56]$/);
  const p4 = wave(dig(r, "U1#D4")), p44 = wave(dig(r, "U1#D44"));
  assert.ok(Math.abs(p4.f - 976.56) < 1 && Math.abs(p4.duty - 129 / 256) < 0.002, JSON.stringify(p4));
  assert.ok(Math.abs(p44.f - 490.2) < 0.5 && Math.abs(p44.duty - 64 / 255) < 0.002, JSON.stringify(p44));
  assert.ok(at(r, 6, 0.1) > 4.5);
  assert.ok(r.mcu.U1.uart.ports.filter(p => p.begun).length >= 2, "both ports are open");
});

test("the part passes the built program to the simulation unless it is set to the sketch, and marks a stale one", () => {
  const def = L.LIB.mcu, code = "void setup() {}\nvoid loop() {}\n";
  const el = params => { const c = { id: "U", type: "mcu", params: Object.assign({}, def.defaults, params), x: 0, y: 0, rot: 0 }, els = []; let n = 1; def.build(c, () => n++, () => n++, els, { wired: () => true }); return els.find(e => e.kind === "MCU"); };
  assert.ok(el({ board: "uno", code, hex: ":00000001FF" }).exact, "the built program is the default");
  assert.ok(el({ board: "uno", code }).auto, "and the interpreter may stand in for it");
  assert.ok(!el({ board: "uno", code, exact: false, hex: ":00000001FF" }).exact, "the sketch, chosen for this board");
  A.hold.add("U"); assert.ok(!el({ board: "uno", code, hex: ":00000001FF" }).exact, "a board held for the debugger runs its sketch"); A.hold.clear();
  globalThis.CadSettings = { get: k => (k === "mcuExact" ? false : undefined) };
  try { assert.ok(!el({ board: "uno", code }).exact, "Settings turn the default off"); assert.ok(el({ board: "uno", code, exact: true }).exact, "and a board's own choice stands"); } finally { delete globalThis.CadSettings; }
  const fresh = el({ board: "uno", code, exact: true, hex: ":00000001FF", hexFor: A.key("uno", code, undefined) });
  assert.ok(fresh.exact && fresh.hex && !fresh.stale);
  assert.ok(el({ board: "uno", code: code + " ", exact: true, hex: ":00000001FF", hexFor: A.key("uno", code, undefined) }).stale);
  assert.ok(!el({ board: "esp32", code, exact: true, hex: ":00000001FF" }).exact, "a board with no emulator runs the sketch");
});

test("the interpreter stands in for a program that is not built yet, or is older than the sketch, and says so", async () => {
  const code = "void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); delay(1); digitalWrite(13, LOW); delay(1); }";
  const nl = () => uno(code, ["D13"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e4 }], 3);
  // no program yet
  let n = nl(); Object.assign(n.elements[1], { exact: true, auto: true, hex: "" });
  let r = tran(n, 0.01);
  assert.ok(r.mcu.U1.ok && !r.mcu.U1.exact && !r.mcu.U1.error, JSON.stringify(r.mcu.U1.errors));
  assert.ok(r.mcu.U1.warnings.some(w => /the interpreter runs the sketch: its program is not built yet/.test(w)), JSON.stringify(r.mcu.U1.warnings));
  assert.ok(dig(r, "U1#D13").t.length > 6, "the sketch ran");
  // a program older than the sketch: the interpreter runs the sketch as it is now
  n = await exact(nl()); Object.assign(n.elements[1], { auto: true, stale: true });
  r = tran(n, 0.01);
  assert.ok(r.mcu.U1.ok && !r.mcu.U1.exact, "interpreted");
  assert.ok(r.mcu.U1.warnings.some(w => /the built program is older than the sketch/.test(w)), JSON.stringify(r.mcu.U1.warnings));
  // … unless it cannot: then the old program runs, with its own note
  n.elements[1].code = "#include <NoSuchLibraryOfMine.h>\nNoSuch x;\nvoid setup() { x.begin(); }\nvoid loop() {}";
  r = tran(n, 0.01);
  assert.ok(r.mcu.U1.exact && r.mcu.U1.stale, JSON.stringify(r.mcu.U1.errors));
  // a fresh program runs itself
  n = await exact(nl()); n.elements[1].auto = true;
  r = tran(n, 0.01);
  assert.ok(r.mcu.U1.exact && !r.mcu.U1.stale && !r.mcu.U1.warnings.some(w => /interpreter/.test(w)));
});

// ---- the debugger on the built program ----
const DBG_CODE = `struct P { int x; float y; };
int count = 0; char name[8] = "abc"; P pt = {1, 2.5}; String msg = "hi"; unsigned long big = 70000; const int LED = 13; byte tab[3] = {7, 8, 9}; bool on = true; enum Mode { OFF, ON, AUTO }; Mode mode = AUTO;
__attribute__((noinline)) int add(int a, int b) {
  int s = a + b;
  Serial.println(s);
  return s;
}
void setup() { pinMode(LED, OUTPUT); Serial.begin(9600); Serial.println(name); Serial.println(msg); }
void loop() {
  count = add(count, 2);
  for (int i = 0; i < 2; i++) { pt.x += i; tab[i]++; }
  pt.y *= 2; big += count; on = !on; mode = OFF;
  delay(100);
}`;
// the built program on a bare host, driven as the simulation drives it; adv() runs on until a stop or for `span` seconds
async function bench(code, board = "uno") {
  const r = await build(code, McuBuild.targetOf(board)); assert.ok(r.ok, JSON.stringify(r.errors));
  const c = A.compile({ hex: r.hex, sym: r.sym, dbg: r.dbg }, globalThis.McuBoards.get(board)); assert.ok(c.ok, JSON.stringify(c.errors));
  const host = { mode() {}, write() {}, latch() {}, pwm() {}, dac() {}, read: () => 0, volts: () => 0, vcc: () => 5, aref: () => 5, store: (n, mk) => (host.s[n] || (host.s[n] = mk())), s: {}, power() {}, level: () => 0, burst() {}, stop() {}, uart() {} };
  const run = c.start(host); let t = 0, soft = 0;
  const adv = (span = 1) => { const end = t + span; while (t < end && !run.halted && !run.error) { run.poll(t); if (t >= soft) { const w = run.step(t, 1e-4); if (run.halted) break; soft = w === Infinity ? Infinity : Math.max(w, t); } t += 1e-4; } return run.debugState(); };
  const go = (mode, span) => { run.go(mode); soft = t; return adv(span); };
  return { r, c, run, adv, go };
}
const vals = list => Object.fromEntries((list || []).map(q => [q.name, q.v]));

test("the build keeps the compiler's map of the program: the lines, the functions, the globals and their types", async () => {
  const r = await build(DBG_CODE, "uno"); assert.ok(r.ok);
  const d = r.dbg, lines = new Set(d.lines.filter((x, k) => k % 2 && x > 0));
  assert.deepEqual([...lines].sort((a, b) => a - b), [3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14]);
  for (let k = 2; k < d.lines.length; k += 2) assert.ok(d.lines[k] > d.lines[k - 2], "by address");
  assert.deepEqual(d.funcs.map(f => [f.n, f.l]), [["add", 3], ["setup", 8], ["loop", 9]]);
  assert.deepEqual(d.funcs[0].vars.map(v => [v.n, v.k, v.t[1]]), [["a", "r", "int"], ["b", "r", "int"], ["s", "r", "int"]]);
  const g = Object.fromEntries(d.globals.map(x => [x.n, x.t]));
  assert.deepEqual(g.count, ["i", "int", 2, 0]); assert.deepEqual(g.big, ["i", "long unsigned int", 4, 1]); assert.deepEqual(g.on, ["b", "bool"]);
  assert.deepEqual(g.name, ["a", 8, ["c", "char"]]); assert.deepEqual(g.tab, ["a", 3, ["i", "byte", 1, 1]]); assert.deepEqual(g.msg, ["S", "String"]);
  assert.deepEqual(g.pt, ["o", "P", 6, [["x", 0, ["i", "int", 2, 0]], ["y", 2, ["f", "float", 4]]]]); assert.deepEqual(g.mode, ["e", "Mode", 2, { 0: "OFF", 1: "ON", 2: "AUTO" }]);
  assert.ok(!("LED" in g), "a constant has no place in memory");
  assert.ok(JSON.stringify(d).length < 4000, "small enough to keep in the circuit's file");
});

test("a program without the map has no debugger; with it, a breakpoint stops the program and the variables read", async () => {
  const b = await bench(DBG_CODE);
  const plain = A.compile({ hex: b.r.hex, sym: b.r.sym }, globalThis.McuBoards.get("uno"));
  assert.equal(plain.debug, false); assert.equal(b.c.debug, true); assert.equal(b.run.canDebug, true);
  b.run.breakpoints([10]);
  let d = b.adv();
  assert.ok(d.at && d.line === 10 && d.fn === "loop", JSON.stringify([d.line, d.fn]));
  assert.deepEqual(vals(d.globals), { mode: { x: "AUTO = 2" }, on: true, tab: { a: [7, 8, 9], n: 3 }, big: 70000, msg: { s: "hi" }, pt: { o: { x: 1, y: 2.5 } }, name: { s: "abc" }, count: 0 });
  assert.deepEqual(d.globals.find(q => q.name === "name"), { name: "name", type: "char[8]", kind: "s", of: "i8", bits: 64, v: { s: "abc" } });
  assert.equal(b.run.step(1, 1e-4), Infinity, "a stopped program does not run");
});

test("steps into, over and out of a function; the locals where the compiler keeps them; the calls from the stack", async () => {
  const b = await bench(DBG_CODE);
  b.run.breakpoints([10]); b.adv();
  let d = b.go("into"); assert.deepEqual([d.line, d.fn], [3, "add"]);
  assert.deepEqual(d.stack, [{ fn: "loop", from: 0 }, { fn: "add", from: 10 }]);
  assert.deepEqual([vals(d.locals).a, vals(d.locals).b], [0, 2]);
  d = b.go("into"); assert.equal(d.line, 4);
  d = b.go("over"); assert.equal(d.line, 5); assert.equal(vals(d.locals).s, 2, "s after its line");
  d = b.go("out"); assert.deepEqual([d.line, d.fn], [11, "loop"]); assert.equal(vals(d.globals).count, 2);
  d = b.go("over"); assert.equal(d.line, 12); assert.deepEqual(vals(d.globals).tab, { a: [8, 9, 9], n: 3 });
  d = b.go("over"); assert.equal(d.line, 13);
  const g = vals(d.globals); assert.deepEqual([g.pt, g.big, g.on, g.mode], [{ o: { x: 2, y: 5 } }, 70002, false, { x: "OFF = 0" }]);
  // over a delay(): the circuit's 100 ms pass, and the breakpoint of the next round holds
  const t0 = d.t; d = b.go("run"); assert.equal(d.line, 10); assert.ok(d.t - t0 > 0.099 && d.t - t0 < 0.102, String(d.t - t0));
  // a breakpoint inside the function, then out
  b.run.breakpoints([4]); d = b.go("run"); assert.deepEqual([d.line, d.fn, vals(d.locals).a], [4, "add", 2]);
  d = b.go("out"); assert.equal(d.line, 11);
  // no breakpoints: it runs; in the delay() the state names the line that called it
  b.run.breakpoints([]); b.run.go("run"); d = b.adv(0.05);
  assert.ok(!d.at && !b.run.halted && d.line === 13 && d.fn === "loop", JSON.stringify([d.at, d.line, d.fn]));
});

test("the built program's serial port on the wire: every byte a frame as the port is set (bits, parity, stop bits), on the pin and in its record", async () => {
  // 19200 baud, 8 data bits, even parity, 2 stop bits; two bytes that are no text and a letter, 5 ms after the start
  const code = "void setup() { Serial.begin(19200, SERIAL_8E2); delay(5); Serial.write(0x55); Serial.write(0xC3); Serial.print(\"A\"); } void loop() {}";
  const nl = await exact(uno(code, ["D1"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 10000 }], 3));
  const r = tran(nl, 0.009), bit = 1 / 19200, len = 12;
  assert.ok(at(r, 2, 0.004) > 4.5, "the line idles high once the port has begun");
  const i0 = r.nodes[2].findIndex((v, i) => r.t[i] > 0.004 && v < 2.5), t0 = r.t[i0];
  assert.ok(t0 > 0.005 && t0 < 0.0054, `the first byte starts when it is written (${t0})`);
  const lv = t => (at(r, 2, t) > 2.5 ? 1 : 0);
  const frame = k => { const a = t0 + k * len * bit, bits = []; for (let b = 0; b < len; b++) bits.push(lv(a + (b + 0.5) * bit)); return bits.join(""); };
  // start, the eight bits low one first, the parity bit (the ones made even), two stop bits
  assert.deepEqual([0, 1, 2].map(frame), ["010101010011", "011000011011", "010000010011"], "0x55, 0xC3 and A, one after the other");
  assert.ok(at(r, 2, t0 + 3 * len * bit + 4 * bit) > 4.5, "and the line is high again");
  // the pin's record (the logic analyser, the UART decoder) has the wire's edges, each once
  const rec = dig(r, "U1#D1"), falls = Array.from(rec.t).filter((t, i) => rec.v[i] === 0);
  assert.equal(falls.length, 5 + 3 + 3, "the falls of the three frames");
  assert.ok(Math.abs(falls[0] - t0) < 3e-5 && Math.abs(falls[1] - falls[0] - 2 * bit) < 1e-9, "a bit is 1/19200 s");
  assert.equal(r.mcu.U1.serial.map(s => s.s).join("").slice(-1), "A", "the monitor has the text");
  // a TX pin with no wire: nothing to drive, the record still shows the frames
  const r2 = tran(await exact(uno(code, [], [], [], 2)), 0.009);
  assert.ok(r2.ok && r2.t.length < r.t.length, "no steps are spent on a pin that is not wired");
});

test("a serial port's RX pin reads the wire: a software serial port's bits are received by a hardware port; another rate drops the bytes and says so", async () => {
  const tx = "#include <SoftwareSerial.h>\nSoftwareSerial out(10, 11);\nvoid setup() { out.begin(9600); delay(10); }\nvoid loop() { out.println(\"fox 42\"); delay(40); }";
  const rx = baud => `void setup() { Serial.begin(${baud}); pinMode(13, OUTPUT); }\nvoid loop() { if (Serial.available()) { String s = Serial.readStringUntil('\\n'); if (s.startsWith("fox 42")) digitalWrite(13, HIGH); Serial.print("["); Serial.print(s); Serial.println("]"); } }`;
  // nodes: 1 the 5 V supply, 2 the wire from U1's pin 11 to U2's RX (pin 0), 3 U2's pin 13
  const mk = async baud => exact({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 },
    { id: "U1", kind: "MCU", board: "nano", code: tx, nodes: [0, 1, 0, 0, 2], keys: ["D11"], has: {} },
    { id: "U2", kind: "MCU", board: "uno", code: rx(baud), nodes: [0, 1, 0, 0, 2, 3], keys: ["D0", "D13"], has: {} }, { id: "R1", kind: "R", nodes: [3, 0], r: 1e4 }] });
  let r = tran(await mk(9600), 0.12);
  assert.match(serial(r, "U2"), /^\[fox 42\r\]\r\n\[fox 42\r\]\r\n/, "every line is received whole");
  assert.ok(at(r, 3, 0.11) > 4.5, "and the sketch acts on it");
  assert.deepEqual(r.mcu.U2.warnings.filter(w => /stop bit|parity/.test(w)), []);
  r = tran(await mk(4800), 0.12);
  assert.ok(!/fox/.test(serial(r, "U2")), "at half the rate nothing readable arrives");
  assert.equal(r.mcu.U2.warnings.filter(w => /has no stop bit/.test(w)).length, 1, "and the report says why, once: " + r.mcu.U2.warnings.join(" | "));
});

test("two boards wired TX to RX with different frames: the listener reads rubbish and says which frames", async () => {
  const tx = "void setup() { Serial.begin(9600, SERIAL_8E1); delay(5); Serial.println(\"T=42\"); } void loop() {}";
  const rx = cfg => `void setup() { Serial.begin(9600${cfg}); } void loop() { if (Serial.available()) { char c = Serial.read(); Serial.print(c == 'T' || c == '=' || c == '4' || c == '2' ? c : '?'); } }`;
  const mk = cfg => exact({ nodeCount: 3, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 },
    { id: "U1", name: "A1", kind: "MCU", board: "uno", code: tx, nodes: [0, 1, 0, 0, 2], keys: ["D1"], has: {} },
    { id: "U2", name: "A2", kind: "MCU", board: "uno", code: rx(cfg), nodes: [0, 1, 0, 0, 2], keys: ["D0"], has: {} }] });
  let r = tran(await mk(", SERIAL_8E1"), 0.03);
  assert.match(serial(r, "U2"), /^T=42/); assert.deepEqual(r.mcu.U2.warnings, []);
  r = tran(await mk(""), 0.03);
  assert.ok(!/T=42/.test(serial(r, "U2")), serial(r, "U2"));
  assert.deepEqual(r.mcu.U2.warnings, ["Serial from A1 comes as 8E1, but Serial here is set to 8N1: it reads rubbish"]);
});

// ---- ATmega32U4: the Leonardo and the Micro run their built programs ----
const duty = (d, n = 20) => { const k = d.t.length; let hi = 0; for (let i = k - n - 1; i < k - 1; i++) if (d.v[i] === 1) hi += d.t[i + 1] - d.t[i]; return { duty: hi / (d.t[k - 1] - d.t[k - n - 1]), f: n / 2 / (d.t[k - 1] - d.t[k - n - 1]) }; };
test("a Leonardo runs its built program: Serial over its own USB port once the computer has opened it, millis, the converter's channels by A number", async () => {
  assert.equal(A.can("leonardo"), true); assert.equal(A.can("micro"), true);
  const code = "void setup() { Serial.begin(9600); pinMode(13, OUTPUT); while (!Serial) ; Serial.println(\"hello\"); }\nvoid loop() { digitalWrite(13, HIGH); delay(20); digitalWrite(13, LOW); delay(20); Serial.print(analogRead(A0)); Serial.print(' '); Serial.print(analogRead(A5)); Serial.print(' '); Serial.println(analogRead(A7)); }";
  // A0 at 3/4 of the supply, A5 at 1/4, A7 (pin 6) at 1/2
  const nl = await exact(uno(code, ["D13", "A0", "A5", "D6"], [2, 3, 4, 5], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e4 }, { id: "R2", kind: "R", nodes: [1, 3], r: 1e4 }, { id: "R3", kind: "R", nodes: [3, 0], r: 3e4 },
    { id: "R4", kind: "R", nodes: [1, 4], r: 3e4 }, { id: "R5", kind: "R", nodes: [4, 0], r: 1e4 }, { id: "R6", kind: "R", nodes: [1, 5], r: 1e4 }, { id: "R7", kind: "R", nodes: [5, 0], r: 1e4 }], 6, "leonardo"));
  const r = tran(nl, 0.2), s = serial(r).split("\r\n");
  assert.equal(r.mcu.U1.exact, true); assert.equal(r.mcu.U1.error, null);
  assert.equal(s[0], "hello", "what is printed after while (!Serial) arrives");
  assert.ok(s.length >= 4 && s.slice(1, 4).every(l => /^76[78] 25[56] 51[12]$/.test(l)), JSON.stringify(s.slice(0, 4)));
  const d = dig(r, "U1#D13"), per = d.t[d.t.length - 1] - d.t[d.t.length - 3];
  assert.ok(per > 0.04 && per < 0.0412, `a blink of two 20 ms delays and three conversions takes ${per}`);
  const up = d.t[Array.from(d.v).indexOf(1)];
  assert.ok(up > 0.004 && up < 0.04, `the computer opens the port a few milliseconds after the start (${up})`);
});

test("a Leonardo's PWM pins: timer 4 on pins 6 and 13, timer 3 on pin 5, timer 1 on 9 and 10, timer 0 on 3 and 11", async () => {
  const code = "void setup() { analogWrite(6, 64); analogWrite(13, 191); analogWrite(5, 128); analogWrite(9, 51); analogWrite(10, 204); analogWrite(3, 32); analogWrite(11, 127); }\nvoid loop() {}";
  const keys = ["D6", "D13", "D5", "D9", "D10", "D3", "D11"], nl = await exact(uno(code, keys, keys.map((k, i) => 2 + i), keys.map((k, i) => ({ id: "R" + i, kind: "R", nodes: [2 + i, 0], r: 1e4 })), 9, "leonardo"));
  const r = tran(nl, 0.06), got = Object.fromEntries(keys.map(k => [k, duty(dig(r, "U1#" + k))]));
  // phase-correct PWM at 490 Hz, the high time value/255; timer 0 is fast PWM at 977 Hz, high for value + 1 of 256
  for (const [k, v] of [["D6", 64], ["D13", 191], ["D5", 128], ["D9", 51], ["D10", 204]]) { assert.ok(Math.abs(got[k].duty - v / 255) < 0.002, `${k}: duty ${got[k].duty}`); assert.ok(Math.abs(got[k].f - 490.2) < 0.5, `${k}: ${got[k].f} Hz`); }
  for (const [k, v] of [["D3", 32], ["D11", 127]]) { assert.ok(Math.abs(got[k].duty - (v + 1) / 256) < 0.002, `${k}: duty ${got[k].duty}`); assert.ok(Math.abs(got[k].f - 976.6) < 1, `${k}: ${got[k].f} Hz`); }
  // the operating point has each pin as its average
  const dc = E.dcOperatingPoint(E.buildCircuit(nl));
  assert.ok(Math.abs(dc.x[2 - 1] - 5 * 64 / 255) < 0.03 && Math.abs(dc.x[3 - 1] - 5 * 191 / 255) < 0.03, `pins 6 and 13 at ${dc.x[1]} and ${dc.x[2]} V`);
});

test("a Micro: what is typed in the monitor reaches Serial over USB; Serial1 is the port on pins 0 and 1, with its frames on the wire", async () => {
  const code = "void setup() { Serial.begin(115200); Serial1.begin(9600); }\nvoid loop() { if (Serial.available()) { String s = Serial.readStringUntil('\\n'); Serial.print(\"got \"); Serial.println(s); Serial1.print(s); } }";
  const nl = await exact(uno(code, ["D1"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e4 }], 3, "micro"));
  const s = E.transientLive(nl, { tStop: 1 }); assert.equal(s.ok, true);
  assert.equal(s.run(0.05), null); s.take();
  assert.equal(s.serial("U1", "abc\n"), true);
  assert.equal(s.run(0.1), null);
  const r = s.take();
  assert.equal(r.mcu.U1.serial.map(q => q.s).join(""), "got abc\r\n");
  assert.deepEqual(r.mcu.U1.uart.ports.map(p => [p.name, p.tx, p.begun, p.baud]), [["Serial1", "D1", true, 9600]]);
  const d = r.digital.find(q => q.name === "U1#D1"), falls = Array.from(d.v).filter((v, i) => i && v === 0).length;
  assert.equal(falls, 3 + 3 + 3, "a, b, c as frames on pin 1: 0x61, 0x62, 0x63 have three falls each");
});

test("the chip's SPI port into a logic chip: a 74HC595 on the port's pins gets the byte as real clock and data edges, on a UNO and on a Micro", async () => {
  const code = "#include <SPI.h>\nvoid setup() {\n  pinMode(10, OUTPUT);\n  SPI.begin();\n  digitalWrite(10, LOW);\n  SPI.transfer(0xA5);\n  digitalWrite(10, HIGH);\n}\nvoid loop() {\n}\n";
  for (const [board, mosi, sck] of [["uno", "D11", "D13"], ["micro", "MOSI", "SCK"]]) {
    const parts = { U: ["mcu", { board, code }], X: ["logic", { model: "74HC595" }] }, nets = { V5: ["U.5V", "X.VCC", "X.MR"], "0": ["U.GND", "X.GND", "X.OE"], DS: ["U." + mosi, "X.DS"], CK: ["U." + sck, "X.SHCP"], LT: ["U.D10", "X.STCP"] };
    for (let i = 0; i < 8; i++) { parts["R" + i] = ["resistor", { r: 10000 }]; nets["Q" + i] = [`X.Q${i}`, `R${i}.1`]; nets["0"].push(`R${i}.2`); }
    const nl = await exact(netlist(parts, nets)), r = tran(nl, 0.05), names = Object.keys(nets).filter(k => k !== "0");
    assert.equal(r.mcu.U.error, null, board);
    const q = [7, 6, 5, 4, 3, 2, 1, 0].map(i => (at(r, names.indexOf("Q" + i) + 1, 0.04) > 2.5 ? 1 : 0)).join("");
    assert.equal(q, "10100101", `${board}: Q7 to Q0 after the latch`);
    const ck = dig(r, "X#SHCP"), rises = Array.from(ck.v).filter((v, i) => i && v === 1).length;
    assert.equal(rises, 8, `${board}: eight clock pulses reach the register`);
    // the clock is the port's: 4 MHz at the default divider of 4, so a bit is 250 ns
    const k = Array.from(ck.v).indexOf(1), bit = ck.t[k + 2] - ck.t[k];
    assert.ok(Math.abs(bit - 250e-9) < 2e-9, `${board}: a bit takes ${bit}`);
  }
});

// ---- the ATtiny85: built with ATTinyCore, the chip with its timer 1, its USI and the core's serial port ----
const tiny = (parts, nets) => netlist(Object.assign({ V: ["vdc", { v: 5 }] }, parts), Object.assign({}, nets, { "0": nets["0"].concat("V.-"), V5: nets.V5.concat("V.+") }));
const node = (nets, name) => Object.keys(nets).filter(k => k !== "0").indexOf(name) + 1;
test("an ATtiny85 runs its built program: Serial on PB0 read back from its bits, the converter, millis, at 8 MHz and at 1 MHz", async () => {
  const code = "void setup() { Serial.begin(9600); Serial.println(\"hello tiny\"); }\nvoid loop() { Serial.println(analogRead(A1)); Serial.println(millis()); delay(50); }";
  for (const board of ["attiny85", "attiny85_1"]) {
    // A1 (PB2) at 3/4 of the supply
    const nets = { "0": ["U.GND", "R2.2", "R3.2"], V5: ["U.VCC", "R1.1"], A: ["U.D2", "R1.2", "R2.1"], T: ["U.D0", "R3.1"] };
    const r = tran(await exact(tiny({ U: ["mcu", { board, code }], R1: ["resistor", { r: 1e4 }], R2: ["resistor", { r: 3e4 }], R3: ["resistor", { r: 1e4 }] }, nets)), 0.3);
    assert.equal(r.mcu.U.exact, true); assert.equal(r.mcu.U.error, null);
    const s = serial(r, "U").split("\r\n");
    assert.equal(s[0], "hello tiny", board);
    assert.match(s[1], /^76[78]$/, board); assert.match(s[3], /^76[78]$/, board);
    const d = +s[4] - +s[2]; assert.ok(d >= 55 && d <= 75, `${board}: a round of delay(50) and two lines at 9600 baud takes ${d} ms`);
    // the line itself: 'h' begins with its start bit and three zeros, four bits of 104 µs at 9600 baud
    const w = dig(r, "U#D0"), k = Array.from(w.v).findIndex((v, i) => i > 0 && !v && w.v[i - 1] === 1), low = w.t[k + 1] - w.t[k];
    // (the core's loop: 12 clocks a count and 46 more, so 838 clocks of 8 MHz and 106 of 1 MHz)
    assert.ok(Math.abs(low / 4 - (board === "attiny85" ? 838 / 8e6 : 106e-6)) < 1e-6, `${board}: a bit takes ${low / 4}`);
    assert.deepEqual(r.mcu.U.warnings, []);
    assert.deepEqual(r.mcu.U.uart.ports.map(p => [p.name, p.tx, p.rx, p.baud]), [["Serial", "D0", "D1", 9600]]);
  }
});

test("an ATtiny85's Serial at a rate its timing loop cannot make says so, and the monitor reads what a computer would", async () => {
  const nets = { "0": ["U.GND", "R.2"], V5: ["U.VCC"], T: ["U.D0", "R.1"] };
  const r = tran(await exact(tiny({ U: ["mcu", { board: "attiny85_1", code: "void setup() { Serial.begin(19200); Serial.print(\"abc\"); }\nvoid loop() {}" }], R: ["resistor", { r: 1e4 }] }, nets)), 0.02);
  assert.match(r.mcu.U.warnings.join(" | "), /Serial\.begin\(19200\) on this chip at 1 MHz sends at 17241 baud \(slower by 11 %\)/);
  assert.notEqual(serial(r, "U"), "abc");
});

test("an ATtiny85's PWM: timer 0 on PB0, timer 1 on PB1 and PB4, and their averages in the operating point; tone() and Servo on timer 1", async () => {
  const nets = { "0": ["U.GND", "R0.2", "R1.2", "R4.2"], V5: ["U.VCC"], P0: ["U.D0", "R0.1"], P1: ["U.D1", "R1.1"], P4: ["U.D4", "R4.1"] }, R = { R0: ["resistor", { r: 1e4 }], R1: ["resistor", { r: 1e4 }], R4: ["resistor", { r: 1e4 }] };
  for (const board of ["attiny85", "attiny85_1"]) {
    const nl = await exact(tiny(Object.assign({ U: ["mcu", { board, code: "void setup() { analogWrite(0, 64); analogWrite(1, 128); analogWrite(4, 191); }\nvoid loop() {}" }] }, R), nets));
    const r = tran(nl, 0.05), got = k => duty(dig(r, "U#" + k));
    // timer 0 is fast PWM (high for value + 1 of 256), timer 1 counts to OCR1C = 255 (high for value of 256)
    for (const [k, want] of [["D0", 65 / 256], ["D1", 128 / 256], ["D4", 191 / 256]]) { const g = got(k); assert.ok(Math.abs(g.duty - want) < 0.002, `${board} ${k}: duty ${g.duty}`); assert.ok(Math.abs(g.f - 488.3) < 0.6, `${board} ${k}: ${g.f} Hz`); }
    const dc = E.dcOperatingPoint(E.buildCircuit(nl));
    for (const [n, want] of [["P0", 65 / 256], ["P1", 0.5], ["P4", 191 / 256]]) assert.ok(Math.abs(dc.x[node(nets, n) - 1] - 5 * want) < 0.04, `${board}: ${n} rests at ${dc.x[node(nets, n) - 1]} V`);
  }
  let r = tran(await exact(tiny(Object.assign({ U: ["mcu", { board: "attiny85", code: "void setup() { tone(1, 440); }\nvoid loop() {}" }] }, R), nets)), 0.05);
  assert.ok(Math.abs(duty(dig(r, "U#D1"), 8).f - 440) < 1.5, `tone(1, 440) gives ${duty(dig(r, "U#D1"), 8).f} Hz`);
  // (the core's Servo waits a second in attach(); 90° is a pulse of about 1.5 ms every 20 ms)
  r = tran(await exact(tiny(Object.assign({ U: ["mcu", { board: "attiny85", code: "#include <Servo.h>\nServo s;\nvoid setup() { s.attach(1); s.write(90); }\nvoid loop() {}" }] }, R), nets)), 1.1);
  const d = dig(r, "U#D1"), k = Array.from(d.v).lastIndexOf(1, d.v.length - 2), pulse = d.t[k + 1] - d.t[k], per = d.t[k] - d.t[k - 2];
  assert.ok(pulse > 1.4e-3 && pulse < 1.6e-3, `the servo pulse is ${pulse}`); assert.ok(per > 0.019 && per < 0.022, `every ${per}`);
});

test("an ATtiny85's USI: Wire finds a PCF8574 backpack and writes its LCD; SPI fills a 74HC595 and sets an MCP4131", async () => {
  const lcd = `#include <Wire.h>
byte found = 0;
void wr(byte v) { Wire.beginTransmission(0x27); Wire.write(v | 8); Wire.endTransmission(); }
void nib(byte n, byte rs) { byte v = (n << 4) | rs; wr(v); wr(v | 4); delayMicroseconds(1); wr(v); delayMicroseconds(50); }
void send(byte b, byte rs) { nib(b >> 4, rs); nib(b & 15, rs); }
void setup() { Wire.begin(); pinMode(4, OUTPUT); for (byte a = 0x20; a < 0x40; a++) { Wire.beginTransmission(a); if (Wire.endTransmission() == 0) found = a; }
  if (found == 0x27) digitalWrite(4, HIGH);
  delay(50); nib(3, 0); delay(5); nib(3, 0); delay(5); nib(3, 0); delay(1); nib(2, 0); send(0x28, 0); send(0x0c, 0); send(0x01, 0); delay(2); send(0x06, 0);
  const char *s = "I2C tiny"; while (*s) send(*s++, 1); }
void loop() {}`;
  for (const board of ["attiny85", "attiny85_1"]) {
    const nets = { "0": ["U.GND", "L.GND", "R.2"], V5: ["U.VCC", "L.VCC"], SDA: ["U.D0", "L.SDA"], SCL: ["U.D2", "L.SCL"], OK: ["U.D4", "R.1"] };
    const r = tran(await exact(tiny({ U: ["mcu", { board, code: lcd }], L: ["lcd", { iface: "i2c" }], R: ["resistor", { r: 1e4 }] }, nets)), 0.5);
    assert.equal(r.mcu.U.error, null);
    assert.ok(at(r, node(nets, "OK"), 0.4) > 4, `${board}: the scan finds the backpack at 0x27`);
    assert.equal(lcdText(r.disp.L.final)[0], "I2C tiny", board);
  }
  const code = "#include <SPI.h>\nvoid setup() {\n  pinMode(3, OUTPUT);\n  SPI.begin();\n  digitalWrite(3, LOW);\n  SPI.transfer(0xA5);\n  digitalWrite(3, HIGH);\n}\nvoid loop() {\n}\n";
  const parts = { U: ["mcu", { board: "attiny85", code }], X: ["logic", { model: "74HC595" }] }, nets = { V5: ["U.VCC", "X.VCC", "X.MR"], "0": ["U.GND", "X.GND", "X.OE"], DS: ["U.D1", "X.DS"], CK: ["U.D2", "X.SHCP"], LT: ["U.D3", "X.STCP"] };
  for (let i = 0; i < 8; i++) { parts["R" + i] = ["resistor", { r: 10000 }]; nets["Q" + i] = [`X.Q${i}`, `R${i}.1`]; nets["0"].push(`R${i}.2`); }
  let r = tran(await exact(tiny(parts, nets)), 0.05);
  assert.equal([7, 6, 5, 4, 3, 2, 1, 0].map(i => (at(r, node(nets, "Q" + i), 0.04) > 2.5 ? 1 : 0)).join(""), "10100101", "DO on PB1, the clock on PB2");
  const spi = "#include <SPI.h>\nvoid w(byte a, byte b) { digitalWrite(3, LOW); SPI.transfer(a); SPI.transfer(b); digitalWrite(3, HIGH); }\nvoid setup() { pinMode(3, OUTPUT); digitalWrite(3, HIGH); SPI.begin(); delay(10); w(0, 32); delay(10); w(0, 64); }\nvoid loop() {}";
  const n2 = { "0": ["U.GND", "D.VSS", "D.P0B"], V5: ["U.VCC", "D.VDD", "D.P0A"], CS: ["U.D3", "D.CS"], CK: ["U.D2", "D.SCK"], DI: ["U.D1", "D.SDI"], W: ["D.P0W"] };
  r = tran(await exact(tiny({ U: ["mcu", { board: "attiny85_1", code: spi }], D: ["chip", { model: "MCP4131", r: "103" }] }, n2)), 0.04);
  assert.ok(Math.abs(at(r, node(n2, "W"), 0.017) - 1.25) < 0.1 && Math.abs(at(r, node(n2, "W"), 0.035) - 2.5) < 0.1, `wiper at ${at(r, node(n2, "W"), 0.017)} then ${at(r, node(n2, "W"), 0.035)}`);
});

test("an ATtiny85's Serial hears: what is typed in the monitor, and a UNO's bytes on the wire to PB1", async () => {
  const echo = "char buf[12]; byte n = 0;\nvoid setup() { Serial.begin(9600); Serial.println(\"ready\"); }\nvoid loop() { if (Serial.available()) { char c = Serial.read(); if (c == '\\n') { buf[n] = 0; Serial.print('<'); Serial.print(buf); Serial.print('>'); n = 0; } else if (n < 11) buf[n++] = c; } }";
  for (const board of ["attiny85", "attiny85_1"]) {
    const nl = await exact(tiny({ U: ["mcu", { board, code: echo }], R: ["resistor", { r: 1e4 }] }, { "0": ["U.GND", "R.2"], V5: ["U.VCC"], T: ["U.D0", "R.1"] }));
    const s = E.transientLive(nl, { tStop: 1 }); assert.equal(s.ok, true);
    assert.equal(s.run(0.05), null); s.take();
    assert.equal(s.serial("U", "tiny85\n"), true);
    assert.equal(s.run(0.15), null);
    assert.equal(s.take().mcu.U.serial.map(q => q.s).join(""), "<tiny85>", board);
  }
  // a UNO's port sends frames on its TX wire; the ATtiny takes them bit by bit and answers on its PB0
  const nets = { "0": ["U.GND", "W.GND", "R.2"], V5: ["U.VCC", "W.5V"], L: ["W.D1", "U.D1"], O: ["U.D0", "R.1"] };
  const r = tran(await exact(tiny({ U: ["mcu", { board: "attiny85", code: echo }], W: ["mcu", { board: "uno", code: "void setup() { Serial.begin(9600); delay(30); Serial.print(\"from uno\\n\"); }\nvoid loop() {}" }], R: ["resistor", { r: 1e4 }] }, nets)), 0.12);
  assert.equal(serial(r, "U"), "ready\r\n<from uno>");
});

test("an ATtiny85 asleep: power-down woken by the watchdog's interrupt (its time-out set by a plain write) and by INT0; the EEPROM", async () => {
  const code = "#include <EEPROM.h>\n#include <avr/sleep.h>\nvolatile byte n = 0;\nISR(WDT_vect) { n++; }\nvoid flip() { digitalWrite(4, !digitalRead(4)); }\nvoid setup() { Serial.begin(9600); EEPROM.write(3, 77); Serial.println(EEPROM.read(3)); pinMode(4, OUTPUT); pinMode(2, INPUT_PULLUP); attachInterrupt(0, flip, FALLING);\n  WDTCR = _BV(WDIE) | _BV(WDP2); }\nvoid loop() { set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_enable(); sleep_cpu(); sleep_disable(); Serial.println(n); }";
  const nets = { "0": ["U.GND", "R.2", "P.-"], V5: ["U.VCC"], O: ["U.D4", "R.1"], I: ["U.D2", "P.+"] };
  const r = tran(await exact(tiny({ U: ["mcu", { board: "attiny85", code }], R: ["resistor", { r: 1e4 }], P: ["siggen", { wave: "pulse", vlo: 5, vhi: 0, per: 0.2, pw: 0.05, td: 0.1 }] }, nets)), 1);
  const s = serial(r, "U").trim().split("\r\n");
  assert.equal(s[0], "77");
  // the watchdog every 0.25 s (three in a second), the pin's falls at 0.1, 0.3, 0.5, 0.7 and 0.9 s
  assert.equal(s[s.length - 1], "3", JSON.stringify(s)); assert.equal(s.length, 1 + 3 + 5);
  const d = dig(r, "U#D4"); assert.equal(Array.from(d.v).filter((v, i) => i > 1 && v !== d.v[i - 1]).length, 5);
  assert.ok(r.mcu.U.power.t.down > 0.9, `asleep for ${r.mcu.U.power.t.down} s of 1`);
});

test("an ATtiny85's relative jumps wrap around the end of its 8 K flash; its third reference bit and its temperature channel", async () => {
  // word 0: rjmp to word 0xffd "backwards" (0 + 1 - 4 = -3); there: sbi DDRB,0; sbi PORTB,0; rjmp to itself
  const rec = (addr, bytes) => { const b = [bytes.length, addr >> 8, addr & 255, 0, ...bytes], sum = (-b.reduce((a, x) => a + x, 0)) & 255; return ":" + b.concat(sum).map(x => x.toString(16).padStart(2, "0")).join("").toUpperCase(); };
  const hex = [rec(0, [0xfc, 0xcf]), rec(0x1ffa, [0xb8, 0x9a, 0xc0, 0x9a, 0xff, 0xcf]), ":00000001FF"].join("\n") + "\n";
  const nets = { "0": ["U.GND", "R.2"], V5: ["U.VCC"], O: ["U.D0", "R.1"] };
  const nl = tiny({ U: ["mcu", { board: "attiny85", code: "void setup() {}\nvoid loop() {}" }], R: ["resistor", { r: 1e4 }] }, nets);
  nl.elements.forEach(e => { if (e.kind === "MCU") { e.hex = hex; e.exact = true; } });
  let r = tran(nl, 0.001);
  assert.equal(r.mcu.U.error, null); assert.ok(at(r, node(nets, "O"), 0.0009) > 4.5, "the pin is set by the code at the flash's end");
  // ADMUX: REFS1 with channel 15 is the temperature sensor against 1.1 V (300 at 25 °C); bit 4 with REFS1 is 2.56 V
  const code = "int rd(byte m) { ADMUX = m; delay(2); ADCSRA |= _BV(ADSC); while (ADCSRA & _BV(ADSC)) ; ADCSRA |= _BV(ADSC); while (ADCSRA & _BV(ADSC)) ; return ADC; }\nvoid setup() { Serial.begin(9600); analogRead(A3); Serial.println(rd(0x8f)); Serial.println(rd(0x0c)); Serial.println(rd(0x9c)); }\nvoid loop() {}";
  r = tran(await exact(tiny({ U: ["mcu", { board: "attiny85", code }], R: ["resistor", { r: 1e4 }] }, nets)), 0.08);
  assert.deepEqual(serial(r, "U").trim().split("\r\n"), ["300", "225", "440"]);   // 1.1 V of 5 V, 1.1 V of 2.56 V
});

test("an ATtiny85's timer 1 on the PLL: a PWM of a few clock cycles a period is played by the circuit, at its exact frequency and duty", async () => {
  const code = "void setup() {\n  pinMode(1, OUTPUT);\n  PLLCSR = _BV(PLLE);\n  while (!(PLLCSR & _BV(PLOCK))) ;\n  PLLCSR |= _BV(PCKE);\n  OCR1C = 255;\n  OCR1A = 63;\n  TCCR1 = _BV(PWM1A) | _BV(COM1A1) | _BV(CS10);\n  delay(2);\n  OCR1A = 127;\n  delay(2);\n  TCCR1 = 0;\n  digitalWrite(1, HIGH);\n}\nvoid loop() {}";
  for (const board of ["attiny85", "attiny85_1"]) {
    const nets = { "0": ["U.GND", "R.2"], V5: ["U.VCC"], O: ["U.D1", "R.1"] };
    const r = tran(await exact(tiny({ U: ["mcu", { board, code }], R: ["resistor", { r: 1e4 }] }, nets)), 0.006);
    const d = dig(r, "U#D1"), ups = [], hi = []; for (let i = 1; i < d.t.length; i++) { if (d.v[i] === 1 && d.v[i - 1] === 0) ups.push(d.t[i]); if (d.v[i] === 0 && d.v[i - 1] === 1 && ups.length) hi.push([ups[ups.length - 1], d.t[i] - ups[ups.length - 1]]); }
    const a = ups.filter(t => t > 0.0006 && t < 0.0016), per = (a[a.length - 1] - a[0]) / (a.length - 1);
    assert.ok(Math.abs(per - 4e-6) < 1e-9, `${board}: 64 MHz / 256 = 250 kHz, measured ${1 / per}`);
    const h1 = hi.find(q => q[0] > 0.001)[1], h2 = hi.find(q => q[0] > 0.003)[1];
    assert.ok(Math.abs(h1 - 63 / 64e6) < 2e-8 && Math.abs(h2 - 127 / 64e6) < 2e-8, `${board}: high for ${h1} then ${h2}`);
    assert.equal(d.v[d.v.length - 1], 1, "the timer lets the pin go: the port's level again");
  }
});

test("the debugger on an ATtiny85: a breakpoint, a step into a function and out, the variables", async () => {
  const b = await bench("int count = 0;\n__attribute__((noinline)) int add(int a, int b) {\n  int s = a + b;\n  return s;\n}\nvoid setup() { pinMode(1, OUTPUT); }\nvoid loop() {\n  count = add(count, 2);\n  digitalWrite(1, count & 2);\n  delay(10);\n}", "attiny85_1");
  assert.equal(b.run.canDebug, true);
  b.run.breakpoints([8]);
  let d = b.adv(); assert.deepEqual([d.line, d.fn, vals(d.globals).count], [8, "loop", 0]);
  d = b.go("into"); assert.deepEqual([d.line, d.fn], [5, "add"]); assert.deepEqual(d.stack, [{ fn: "loop", from: 0 }, { fn: "add", from: 8 }]);   // (the whole of add() is one instruction, which the compiler books on its closing line)
  d = b.go("out"); assert.deepEqual([d.line, vals(d.globals).count], [9, 2]);
  const t0 = d.t; d = b.go("run"); assert.equal(d.line, 8); assert.ok(d.t - t0 > 0.0099 && d.t - t0 < 0.0125, String(d.t - t0));
});

test("the debugger's map keeps the sketch's lines when its first function is inlined and dropped by the linker", async () => {
  const r = await build("int count = 0;\nint add(int a, int b) {\n  int s = a + b;\n  return s;\n}\nvoid setup() { pinMode(1, OUTPUT); }\nvoid loop() {\n  count = add(count, 2);\n  digitalWrite(1, count & 2);\n  delay(10);\n}", "uno");
  assert.ok(r.ok); assert.deepEqual(r.dbg.funcs.map(f => [f.n, f.l]), [["setup", 6], ["loop", 7]]);
  const lines = new Set(r.dbg.lines.filter((x, k) => k % 2)); [6, 8, 9, 10].forEach(l => assert.ok(lines.has(l), "line " + l));
});

test("a Leonardo as a USB keyboard and mouse: the reports the computer takes, as keys typed and the mouse's steps", async () => {
  // (the Keyboard and Mouse libraries' own reports, sent through the core's HID: number 2 the keys, number 1 the mouse)
  const code = `#include <HID.h>
static void keys(byte mods, byte k) { byte r[8] = { mods, 0, k, 0, 0, 0, 0, 0 }; HID().SendReport(2, r, 8); byte z[8] = { 0 }; HID().SendReport(2, z, 8); }
static void mouse(byte b, int8_t x, int8_t y, int8_t w) { byte r[4] = { b, (byte)x, (byte)y, (byte)w }; HID().SendReport(1, r, 4); }
void setup() {
  HID();
  delay(100);
  keys(2, 0x0b); keys(0, 0x0c); keys(2, 0x1e); keys(0, 0x28);      // H i ! Enter
  keys(1, 0x06); keys(0, 0x3e);                                    // Ctrl+C, F5
  mouse(0, 40, -10, 0); mouse(0, 5, 0, 0); mouse(1, 0, 0, 0); mouse(0, 0, 0, 0); mouse(2, 0, 0, 0); mouse(2, 0, 0, -2); mouse(0, 0, 0, 0);
  Serial.println("done");
}
void loop() {}`;
  const r = tran(await exact(uno(code, ["D13"], [2], [{ id: "R1", kind: "R", nodes: [2, 0], r: 1e4 }], 3, "leonardo")), 0.3);
  assert.equal(serial(r), "done\r\n");
  assert.equal(A.hidText(r.mcu.U1.hid), "Keyboard: Hi![Enter]\nKeyboard: [Ctrl+C][F5]\nMouse: moved 45 right, 10 up\nMouse: left click\nMouse: right button pressed\nMouse: wheel 2 down\nMouse: right button released");
  assert.ok(r.mcu.U1.hid[0].t > 0.1 && r.mcu.U1.hid[0].t < 0.2);
});

test("a board as another board's I2C device: bytes written to it and read from it through Wire, the wrong address not answered", async () => {
  // nodes: 1 the 5 V supply, 2 SDA and 3 SCL with 4.7 kΩ to 5 V
  const master = `#include <Wire.h>
void setup() {
  Wire.begin(); Serial.begin(9600);
  delay(20);
  Wire.beginTransmission(8); Wire.write("x is "); Wire.write(42);
  Serial.println(Wire.endTransmission());
  Wire.beginTransmission(9); Wire.write(1);
  Serial.println(Wire.endTransmission());
  delay(5);
  byte n = Wire.requestFrom(8, 6);
  Serial.print(n); Serial.print(':');
  while (Wire.available()) Serial.print((char)Wire.read());
  Serial.println();
  Wire.beginTransmission(8); Wire.write(7); Wire.endTransmission(false);
  Wire.requestFrom(8, 1);
  Serial.println(Wire.read());
}
void loop() {}`;
  const slave = `#include <Wire.h>
volatile byte last = 0;
void got(int n) { while (Wire.available() > 1) Serial.print((char)Wire.read()); last = Wire.read(); Serial.println(last); }
void asked() { if (last == 7) Wire.write(last * 3); else Wire.write("hello "); }
void setup() { Wire.begin(8); Wire.onReceive(got); Wire.onRequest(asked); Serial.begin(9600); }
void loop() { delay(100); }`;
  const nl = await exact({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "R1", kind: "R", nodes: [1, 2], r: 4700 }, { id: "R2", kind: "R", nodes: [1, 3], r: 4700 },
    { id: "U1", kind: "MCU", board: "uno", code: master, nodes: [0, 1, 0, 0, 2, 3], keys: ["A4", "A5"], has: {} },
    { id: "U2", kind: "MCU", board: "uno", code: slave, nodes: [0, 1, 0, 0, 2, 3], keys: ["A4", "A5"], has: {} }] });
  const r = tran(nl, 0.12);
  assert.equal(serial(r, "U2"), "x is 42\r\n7\r\n");
  assert.equal(serial(r, "U1"), "0\r\n2\r\n6:hello \r\n21\r\n");
});

test("an ATtiny85 as an I2C device (its USI, Wire.begin(address)): a UNO writes to it and reads from it", async () => {
  // nodes: 1 the 5 V supply, 2 SDA and 3 SCL with 4.7 kΩ to 5 V, 4 the tiny's pin 1 (lit when bytes came)
  const master = `#include <Wire.h>
void setup() {
  Wire.begin(); Serial.begin(9600);
  delay(30);
  Wire.beginTransmission(8); Wire.write(5); Wire.write(42);
  Serial.println(Wire.endTransmission());
  Wire.beginTransmission(9); Wire.write(1);
  Serial.println(Wire.endTransmission());
  delay(5);
  byte n = Wire.requestFrom(8, 3);
  Serial.print(n); Serial.print(':');
  while (Wire.available()) { Serial.print(Wire.read()); Serial.print(' '); }
  Serial.println();
}
void loop() {}`;
  const slave = `#include <Wire.h>
volatile byte last = 0, sum = 0;
void got(int n) { while (Wire.available()) { last = Wire.read(); sum += last; } digitalWrite(1, HIGH); }
void asked() { Wire.write(last); Wire.write(sum); Wire.write(99); }
void setup() { pinMode(1, OUTPUT); Wire.begin(8); Wire.onReceive(got); Wire.onRequest(asked); }
void loop() {}`;
  for (const board of ["attiny85", "attiny85_1"]) {
    const nl = await exact({ nodeCount: 5, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "R1", kind: "R", nodes: [1, 2], r: 4700 }, { id: "R2", kind: "R", nodes: [1, 3], r: 4700 }, { id: "R3", kind: "R", nodes: [4, 0], r: 1e4 },
      { id: "U1", kind: "MCU", board: "uno", code: master, nodes: [0, 1, 0, 0, 2, 3], keys: ["A4", "A5"], has: {} },
      { id: "U2", kind: "MCU", board, code: slave, nodes: [0, 1, 0, 0, 2, 3, 4], keys: ["D0", "D2", "D1"], has: {} }] });
    const r = tran(nl, 0.12), d = dig(r, "U2#D1");
    assert.equal(serial(r, "U1"), "0\r\n2\r\n3:42 47 99 \r\n", board);
    const up = d.t[Array.from(d.v).indexOf(1)]; assert.ok(up > 0.028 && up < 0.034, `${board}: the bytes were handed to the sketch at the stop (${up})`);
  }
});

test("an ATtiny85 as the master of a UNO (the tiny's USI moves the lines edge by edge; the UNO is the device)", async () => {
  // nodes: 1 the 5 V supply, 2 SDA and 3 SCL with 4.7 kΩ to 5 V
  const master = `#include <Wire.h>
void setup() { Wire.begin(); }
byte x = 0;
void loop() {
  Wire.beginTransmission(8); Wire.write("x is "); Wire.write(x); Wire.endTransmission();
  Wire.requestFrom(8, 2);
  if (Wire.read() == 'o' && Wire.read() == 'k') x++;
  delay(20);
}`;
  const slave = `#include <Wire.h>
void got(int n) { while (Wire.available() > 1) Serial.print((char)Wire.read()); Serial.println(Wire.read()); }
void asked() { Wire.write("ok"); }
void setup() { Wire.begin(8); Wire.onReceive(got); Wire.onRequest(asked); Serial.begin(9600); }
void loop() { delay(100); }`;
  for (const board of ["attiny85", "attiny85_1"]) {
    const nl = await exact({ nodeCount: 4, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "R1", kind: "R", nodes: [1, 2], r: 4700 }, { id: "R2", kind: "R", nodes: [1, 3], r: 4700 },
      { id: "U1", kind: "MCU", board, code: master, nodes: [0, 1, 0, 0, 2, 3], keys: ["D0", "D2"], has: {} },
      { id: "U2", kind: "MCU", board: "uno", code: slave, nodes: [0, 1, 0, 0, 2, 3], keys: ["A4", "A5"], has: {} }] });
    const r = tran(nl, 0.1);
    assert.ok(serial(r, "U2").startsWith("x is 0\r\nx is 1\r\nx is 2\r\n"), `${board}: ${JSON.stringify(serial(r, "U2"))}`);
  }
});
