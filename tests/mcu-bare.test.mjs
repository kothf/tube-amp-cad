/**
 * The bare chips (mcu-boards.js: ATmega328P and ATtiny85 in their DIP cases): the pins and their numbers on the
 * case, the ATtiny85 in sketches (ATTinyCore's numbers, its PWM, its registers, timers and interrupts), the
 * crystal a chip set for one needs (sim-digital.js), the supply a chip stops at, and the serial output kept
 * over a reset (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, B = globalThis.McuBoards, K = globalThis.McuSketch, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// a sketch run against a mock board (as tests/mcu.test.mjs does)
function run(code, { board = "attiny85", tStop = 1, volts = {}, dt = Infinity } = {}) {
  const b = B.get(board), c = K.compile(code, b);
  if (!c.ok) return { errors: c.errors };
  const ev = []; let now = 0;
  const v = k => (typeof volts[k] === "function" ? volts[k](now) : volts[k] || 0);
  const host = { mode: (k, m) => ev.push([now, "mode", k, m]), write: (k, x) => ev.push([now, "write", k, x]), latch: () => {}, pwm: (k, f, d) => ev.push([now, "pwm", k, f, d]), dac: () => {},
    read: k => (v(k) > b.elec.vcc / 2 ? 1 : 0), volts: v, vcc: () => b.elec.vcc, aref: () => b.elec.vcc };
  const r = c.start(host);
  let t = 0, soft = 0;
  for (let k = 0; k < 5e6 && t < tStop; k++) {
    now = t;
    if (r.poll(t)) soft = t;
    if (t >= soft) { const w = r.step(t, 1e-4); if (w === Infinity) break; soft = Math.max(w, t); }
    t = Math.max(t, Math.min(soft, r.alarm, t + dt));
  }
  return { ev, out: r.serial.map(x => x.s).join(""), error: r.error, warnings: r.warnings.concat(c.warnings.map(w => w.msg)) };
}
const lines = r => r.out.trim().split("\n");
const pwm = (r, key) => r.ev.filter(e => e[1] === "pwm" && e[2] === key).pop();
const sq = (per, hi) => t => (Math.floor(t / per) % 2 ? hi : 0);

test("the chips: four entries, the pins numbered as on the case, no regulator and no LED", () => {
  const ids = ["atmega328p", "atmega328p8", "attiny85", "attiny85_1"];
  ids.forEach(id => { const b = B.get(id); assert.equal(b.id, id); assert.equal(b.group, "Bare chips"); assert.equal(b.power.usb, null); assert.deepEqual(b.power.regs, []); assert.equal(b.led, null); assert.equal(b.lamp, null); });
  const m = B.get("atmega328p"), m8 = B.get("atmega328p8"), t = B.get("attiny85"), t1 = B.get("attiny85_1");
  assert.equal(m.chip, "ATmega328P"); assert.equal(m.fcpu, 16e6); assert.equal(m.bare.xtal, 16e6); assert.equal(m8.fcpu, 8e6); assert.equal(m8.bare.xtal, 0);
  assert.equal(m.bare.vmin, 3.8); assert.equal(m8.bare.vmin, 2.4); assert.equal(t.bare.vmin, 2.7);
  // the datasheet's legs
  assert.deepEqual([m.pinNo.RESET, m.pinNo.D0, m.pinNo.D13, m.pinNo.A0, m.pinNo.A5, m.pinNo.VCC, m.pinNo.AVCC, m.pinNo.XTAL1, m.pinNo.GND], [1, 2, 19, 23, 28, 7, 20, 9, "8, 22"]);
  assert.deepEqual([t.pinNo.RESET, t.pinNo.D3, t.pinNo.D4, t.pinNo.GND, t.pinNo.D0, t.pinNo.D1, t.pinNo.D2, t.pinNo.VCC], [1, 2, 3, 4, 5, 6, 7, 8]);
  // the UNO's numbers on the ATmega; ATTinyCore's on the ATtiny (pin n is PBn, A1 PB2, A2 PB4, A3 PB3)
  assert.equal(m.pinOf(13), "D13"); assert.equal(m.pinOf(14), "A0"); assert.equal(m.consts.F_CPU, 16e6); assert.equal(m8.consts.F_CPU, 8e6);
  assert.equal(t.pinOf(4), "D4"); assert.equal(t.pinOf(5), null); assert.equal(t.pinOf(t.consts.A1), "D2"); assert.equal(t.adcPin(t.consts.A2), "D4"); assert.equal(t.adcPin(3), "D3"); assert.equal(t.pinName("D0"), "PB0");
  assert.deepEqual(t.uarts[0], ["D1", "D0"]); assert.equal(t.eeprom, 512); assert.deepEqual(t.irq, ["D2"]);
  assert.equal(t.consts.SDA, 0); assert.equal(t.consts.SCL, 2); assert.equal(t1.consts.F_CPU, 1e6); assert.equal(t1.elec.vcc, 3);
  // the drawing: every pin with its number, the crystal's two pins on the 16 MHz entry only
  const g = L.mcuGeom(m), g8 = L.mcuGeom(m8), gt = L.mcuGeom(t);
  assert.equal(g.pins.length, 27); assert.equal(g8.pins.length, 25); assert.equal(gt.pins.length, 8);
  assert.ok(g.pins.find(p => p.id === "XTAL1") && !g8.pins.find(p => p.id === "XTAL1"));
  assert.equal(g.pins.find(p => p.id === "D13").no, 19); assert.match(g.pins.find(p => p.id === "D13").name, /PB5, pin 19 of the case/);
  assert.match(g.pins.find(p => p.id === "GND").name, /pins 8 and 22 of the case/); assert.match(gt.pins.find(p => p.id === "D0").name, /^PB0: pin 0: PWM.*pin 5 of the case/);
  assert.equal(L.LIB.mcu.value({ params: { board: "attiny85_1" } }), "ATtiny85");
});

test("ATtiny85 sketches: pins, PWM near 490 Hz at both clocks, analogRead by A1 to A3", () => {
  const b = run("void setup(){pinMode(0,OUTPUT);} void loop(){digitalWrite(0,HIGH);delay(100);digitalWrite(0,LOW);delay(100);}", { tStop: 0.35 });
  assert.deepEqual(b.ev.filter(e => e[1] === "write").map(e => [Math.round(e[0] * 10), e[3]]), [[0, 1], [1, 0], [2, 1], [3, 0]]);
  for (const board of ["attiny85", "attiny85_1"]) {
    const p = run("void setup(){analogWrite(0,64);analogWrite(1,128);analogWrite(4,200);} void loop(){}", { board, tStop: 0.01 });
    [["D0", 65 / 256], ["D1", 129 / 256], ["D4", 201 / 256]].forEach(([k, d]) => { near(pwm(p, k)[3], 488.28, 0.01, `${board} ${k} frequency`); near(pwm(p, k)[4], d, 1e-6, `${board} ${k} duty`); });
  }
  assert.match(run("void setup(){analogWrite(3,200);} void loop(){}", { tStop: 0.01 }).warnings.join(), /PB3 has no PWM/);
  const a = run("void setup(){Serial.begin(9600);Serial.println(analogRead(A1));Serial.println(analogRead(3));Serial.println(analogRead(A2));pinMode(A3,OUTPUT);digitalWrite(A3,HIGH);} void loop(){}", { tStop: 0.05, volts: { D2: 2.5, D3: 1, D4: 5 } });
  assert.deepEqual(lines(a), ["512", "204", "1023"]); assert.deepEqual(a.ev.filter(e => e[1] === "write")[0].slice(2), ["D3", 1]);
  // 1 MHz: the same time, sixteen times the UNO's cost for a call
  near(+lines(run("void setup(){Serial.begin(9600);delay(100);Serial.println(millis());} void loop(){}", { board: "attiny85_1", tStop: 0.3 }))[0], 100, 1, "millis() at 1 MHz");
});

test("ATtiny85 registers: port B, the pin-change interrupt, INT0, timer 0 and its own timer 1", () => {
  const p = run("void setup(){DDRB |= _BV(PB0)|(1<<PB3); PORTB |= (1<<PB3); PORTB ^= _BV(PB0); PINB = _BV(PINB0);} void loop(){}", { tStop: 0.01 });
  assert.deepEqual(p.ev.map(e => e.slice(1)), [["mode", "D0", 1], ["mode", "D3", 1], ["write", "D3", 1], ["write", "D0", 1], ["write", "D0", 0]]);
  const pc = run("volatile byte n=0; ISR(PCINT0_vect){n++;} void setup(){Serial.begin(9600);pinMode(3,INPUT_PULLUP);GIMSK |= _BV(PCIE); PCMSK |= _BV(PCINT3); sei();} void loop(){delay(100);Serial.println(n);Serial.println(GIMSK);Serial.println(PCMSK);}", { tStop: 0.15, dt: 1e-3, volts: { D3: sq(0.03, 5) } });
  assert.deepEqual(lines(pc), ["3", "32", "8"]);
  const i0 = run("volatile byte n=0; ISR(INT0_vect){n++;} void setup(){Serial.begin(9600); MCUCR |= _BV(ISC01); GIMSK |= _BV(INT0);} void loop(){delay(100);Serial.println(n);Serial.println(MCUCR & 3);}", { tStop: 0.15, dt: 1e-3, volts: { D2: sq(0.03, 5) } });
  assert.deepEqual(lines(i0), ["1", "2"]);   // falling edges only: one in the first 100 ms
  assert.deepEqual(lines(run("volatile byte n=0; void hit(){n++;} void setup(){Serial.begin(9600);attachInterrupt(0,hit,CHANGE);} void loop(){delay(100);Serial.println(n);}", { tStop: 0.15, dt: 1e-3, volts: { D2: sq(0.03, 5) } })), ["3"]);
  // timer 1: CTC with OCR1C the top, 8 MHz / 128 / 125 = 500 Hz; both spellings of the vector
  for (const v of ["TIMER1_COMPA_vect", "TIM1_COMPA_vect"]) {
    const t1 = run(`volatile unsigned int n=0; ISR(${v}){n++;} void setup(){Serial.begin(9600); TCCR1 = _BV(CTC1) | _BV(CS13); OCR1C = 124; OCR1A = 124; TIMSK |= _BV(OCIE1A);} void loop(){delay(100);Serial.println(n);Serial.println(TIMSK);}`, { tStop: 0.15 });
    near(+lines(t1)[0], 50, 1, v); assert.equal(lines(t1)[1], "66");   // OCIE1A, and TOIE0 of the core's own millis()
  }
  // timer 1 as PWM on PB4: 8 MHz / 100 = 80 kHz, a quarter
  const w = pwm(run("void setup(){pinMode(4,OUTPUT); TCCR1 = _BV(CS10); GTCCR = _BV(PWM1B) | _BV(COM1B1); OCR1C = 99; OCR1B = 24;} void loop(){}", { tStop: 0.01 }), "D4");
  near(w[3], 80000, 1, "timer 1 PWM frequency"); near(w[4], 0.25, 1e-6, "its duty");
  // timer 0's compare interrupt: 8 MHz / 64 / 256 = 488 Hz
  near(+lines(run("volatile unsigned int n=0; ISR(TIM0_COMPA_vect){n++;} void setup(){Serial.begin(9600); OCR0A = 100; TIMSK |= _BV(OCIE0A);} void loop(){delay(100);Serial.println(n);}", { tStop: 0.15 }))[0], 49, 1, "timer 0 compare");
});

test("what the ATtiny85 does not have is refused with the reason", () => {
  const err = (code, o) => { const r = run(code, o); return r.errors ? r.errors[0].msg : r.error ? r.error.msg : ""; };
  assert.match(err("void setup(){ TCCR2A = 0; } void loop(){}"), /TCCR2A: this register is not in the simulation \(the ATtiny85's port B, its timers 0 and 1 and its pin interrupts are\)/);
  assert.match(err("void setup(){ PORTD = 0; } void loop(){}"), /PORTD: this register is not in the simulation/);
  assert.match(err("ISR(TIMER2_OVF_vect){} void setup(){} void loop(){}"), /the ATtiny85's timer vectors/);
  assert.match(err("ISR(TIM0_OVF_vect){} void setup(){} void loop(){}"), /millis\(\)/);
  assert.match(err("void setup(){ pinMode(13, OUTPUT); } void loop(){}", { tStop: 0.01 }), /pin 13 does not exist on the ATtiny85 \(8 MHz internal, 5 V\)/);
  assert.match(err("void f(){} void setup(){ attachInterrupt(1, f, RISING); } void loop(){}", { tStop: 0.01 }), /interrupt 1 does not exist: the ATtiny85 \(8 MHz internal, 5 V\) has one interrupt, on PB2/);
  assert.match(err("void setup(){ analogReference(EXTERNAL); } void loop(){}", { tStop: 0.01 }), /no such reference/);
  // the bare ATmega328P keeps the UNO's registers
  assert.equal(run("void setup(){ TCCR2A = 0; PORTD = 0; EIMSK = 0; } void loop(){}", { board: "atmega328p", tStop: 0.01 }).error, null);
  near(pwm(run("void setup(){analogWrite(9,128);} void loop(){}", { board: "atmega328p8", tStop: 0.01 }), "D9")[3], 245.1, 0.01, "ATmega328P at 8 MHz, pin 9");
});

// the chip in a circuit: V1 feeds VCC, D13 drives 10 k; node 3 and 4 are the crystal's pins
const chip = (o = {}) => ({ nodeCount: 6, elements: [
  { id: "V1", kind: "V", nodes: [1, 0], v: o.v || 5, ...(o.tw ? { tw: o.tw } : {}) },
  { id: "U1", kind: "MCU", board: o.board || "atmega328p", code: o.code || "void setup(){ pinMode(13, OUTPUT); digitalWrite(13, HIGH); Serial.begin(9600); Serial.println(\"up\"); } void loop(){ delay(1); }", nodes: [0, 1, o.rst === undefined ? 1 : o.rst, 0, 2], keys: ["D13"], has: { reset: o.rst !== undefined, aux: o.aux || [] }, xtal: [3, 4] },
  { id: "R1", kind: "R", nodes: [2, 0], r: 10e3 }, { id: "RX1", kind: "R", nodes: [3, 0], r: 1e9 }, { id: "RX2", kind: "R", nodes: [4, 0], r: 1e9 },
  ...(o.xtal ? [{ id: "BQ1", kind: "C", nodes: o.swap ? [4, 3] : [3, 4], c: 4e-12, xtal: o.xtal }] : []), ...(o.more || [])] });
const at = (r, node, t) => { let k = 0; while (k < r.t.length - 1 && r.t[k] < t) k++; return r.nodes[node][k]; };

test("a chip set for a crystal needs it: no clock without one, a warning with another frequency", () => {
  const ok = E.transient(chip({ xtal: 16e6 }), { tStop: 0.01 });
  assert.ok(ok.ok, ok.error); assert.equal(ok.mcu.U1.boot, null); near(at(ok, 2, 0.009), 5, 0.05, "pin 13 with the crystal"); assert.equal(ok.mcu.U1.warnings.length, 0);
  assert.equal(E.transient(chip({ xtal: 16e6, swap: true }), { tStop: 0.01 }).mcu.U1.boot, null, "either way round");
  const none = E.transient(chip(), { tStop: 0.01 });
  assert.ok(none.ok, none.error); assert.match(none.mcu.U1.boot, /the chip has no clock: it is set for a 16 MHz crystal, and there is none between XTAL1 and XTAL2/); near(at(none, 2, 0.009), 0, 1e-3, "pin 13 without a clock"); assert.deepEqual(none.mcu.U1.serial, []);
  const off = E.transient(chip({ xtal: 8e6 }), { tStop: 0.01 });
  assert.equal(off.mcu.U1.boot, null); assert.match(off.mcu.U1.warnings.join(), /the crystal is 8 MHz, the chip's sketch is built for 16 MHz: on the real chip delay\(\), millis\(\) and Serial run slower by 2 times/);
  // the internal clock asks for nothing; AVCC left open is said
  const int = E.transient(chip({ board: "atmega328p8", v: 3, aux: ["AVCC"] }), { tStop: 0.01 });
  assert.equal(int.mcu.U1.boot, null); near(at(int, 2, 0.009), 3, 0.05, "the 8 MHz chip on 3 V"); assert.match(int.mcu.U1.warnings.join(), /AVCC is not wired: join it to VCC/);
  // the crystal part gives the engine its frequency
  const out = []; L.LIB.crystal.build({ id: "BQ1", params: { f: "8M" } }, id => ({ 1: 3, 2: 4 }[id]), () => 9, out);
  assert.deepEqual(out[0], { id: "BQ1", kind: "C", nodes: [3, 4], c: 4e-12, xtal: 8e6 });
});

test("where a bare chip stops: 1.8 V with no brown-out detector set, 2.7 V on the 16 MHz entry", () => {
  const up = v => E.transient(chip({ board: "attiny85_1", v, code: "void setup(){ pinMode(0, OUTPUT); digitalWrite(0, HIGH); } void loop(){}" }), { tStop: 0.005 }).mcu.U1.powered;
  assert.equal(up(3), true); assert.equal(up(2), true); assert.equal(up(1.6), false);
  const m = v => E.transient(chip({ xtal: 16e6, v }), { tStop: 0.005 }).mcu.U1.powered;
  assert.equal(m(3.3), true); assert.equal(m(2.5), false);
});

test("what a sketch printed before a reset stays in the run's serial output", () => {
  // RESET (node 5) held by 10 k to VCC, pulled low from 4 to 6 ms
  const nl = chip({ xtal: 16e6, rst: 5, more: [{ id: "R2", kind: "R", nodes: [1, 5], r: 10e3 }, { id: "R3", kind: "R", nodes: [5, 6], r: 100 }, { id: "V2", kind: "V", nodes: [6, 0], v: 5, tw: { type: "pulse", v1: 5, v2: 0, td: 4e-3, tr: 1e-5, tf: 1e-5, pw: 2e-3, per: 1 } }] });
  nl.nodeCount = 7;
  const r = E.transient(nl, { tStop: 0.012 });
  assert.ok(r.ok, r.error); assert.equal(r.mcu.U1.resets, 2);
  const s = r.mcu.U1.serial; assert.match(s.map(q => q.s).join(""), /^up\r?\nup\r?\n$/);
  assert.ok(s[0].t < 1e-3 && s[s.length - 1].t > 6e-3, "the first start's line and the second's, each at its time");
});
