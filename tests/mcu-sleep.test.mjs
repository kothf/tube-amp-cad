/**
 * Sleep (mcu-sketch.js, sim-digital.js, mcu-boards.js): the AVR's sleep modes and its watchdog as an alarm clock
 * and as a reset, the LowPower library, the ESP32's light and deep sleep with its wake-up sources and RTC
 * variables, the ESP8266's deep sleep through GPIO16, and the chip's supply current asleep in a circuit
 * (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, B = globalThis.McuBoards, K = globalThis.McuSketch;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// a sketch run against a mock board that restarts it when it asks (a watchdog reset, a deep sleep's end), with
// the store that outlives a run; log: [time, "pw", mode | "run"], [time, "reset", cause], [time, "w", pin, level]
function run(code, board, tStop, pins = {}) {
  const b = B.get(board), c = K.compile(code, b);
  if (!c.ok) return { errors: c.errors };
  const store = {}, log = [];
  let t = 0, r, off = 0, soft = 0, out = "", resets = 0;
  const host = { mode: (k, m) => log.push([t, "mode", k, m]), write: (k, v) => log.push([t, "w", k, v]), latch() {}, pwm() {}, dac() {}, read: k => (typeof pins[k] === "function" ? pins[k](t) : pins[k] || 0),
    volts: () => 1, vcc: () => b.elec.vcc, aref: () => b.elec.vcc, store: (n, mk) => store[n] || (store[n] = mk()), power: () => log.push([t, "pw", r && r.power ? r.power.mode : "run"]) };
  const start = () => { r = c.start(host); off = t; soft = t; };
  start();
  for (let k = 0; k < 4e6 && t < tStop; k++) {
    if (r.poll(t - off)) soft = t;
    if (t >= soft) { const w = r.step(t - off, 1e-4); soft = w === Infinity ? Infinity : Math.max(w + off, t); }
    if (r.reset) { out += r.serial.map(q => q.s).join(""); log.push([t, "reset", r.reset]); resets++; start(); continue; }
    if (r.error) break;
    t = Math.max(t + 1e-6, Math.min(soft, r.alarm + off, t + 1e-3));
  }
  return { out: out + r.serial.map(q => q.s).join(""), log, resets, error: r.error, warnings: r.warnings.concat(r.notes), power: r.power, pw: log.filter(q => q[1] === "pw") };
}
const lines = r => r.out.trim().split("\n");

test("power-down with the watchdog as the alarm clock: it wakes every second, millis() stands still asleep", () => {
  const r = run(`#include <avr/sleep.h>
#include <avr/wdt.h>
volatile int n = 0;
ISR(WDT_vect) { n++; }
void setup() { Serial.begin(9600); MCUSR &= ~(1 << WDRF); WDTCSR |= (1 << WDCE) | (1 << WDE); WDTCSR = (1 << WDIE) | (1 << WDP2) | (1 << WDP1); }
void loop() { Serial.print(n); Serial.print(" "); Serial.println(millis()); set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_enable(); sleep_cpu(); sleep_disable(); }`, "uno", 3.5);
  assert.equal(r.error, null);
  assert.deepEqual(lines(r).map(l => +l.split(" ")[0]), [0, 1, 2, 3]);
  assert.ok(lines(r).every(l => +l.split(" ")[1] < 10), `millis() does not count the sleep: ${r.out}`);
  const wakes = r.pw.filter(q => q[2] === "run").map(q => q[0]);
  near(wakes[0], 1, 0.005, "the first wake"); near(wakes[1], 2, 0.01, "the second");
  assert.deepEqual(r.power, { mode: "down", wdt: true, bod: true, adc: true, timed: true });
  assert.ok(r.warnings.some(w => /slept with its converter on/.test(w)), "the converter left on is told");
});

test("the sleep registers and switches: ADEN, sleep_bod_disable(), SMCR, the ATtiny85's MCUCR and WDTCR", () => {
  const tiny = run(`#include <avr/sleep.h>
#include <avr/wdt.h>
ISR(WDT_vect) {}
void setup() { pinMode(0, OUTPUT); ADCSRA &= ~(1 << ADEN); }
void loop() { digitalWrite(0, HIGH); delay(20); digitalWrite(0, LOW); WDTCR = (1 << WDIE) | (1 << WDP2) | (1 << WDP1) | (1 << WDP0);
  set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_enable(); sleep_bod_disable(); sleep_cpu(); sleep_disable(); }`, "attiny85_1", 5);
  assert.equal(tiny.error, null);
  assert.deepEqual(tiny.power, { mode: "down", wdt: true, bod: false, adc: false, timed: true });
  assert.equal(tiny.warnings.length, 0);
  const ups = tiny.log.filter(q => q[1] === "w" && q[3] === 1).map(q => q[0]);
  near(ups[1] - ups[0], 2.02, 0.01, "a flash every 2 s and 20 ms");
  // SMCR written by hand; a write of MCUCR with BODS alone switches the detector off for that sleep
  const reg = run(`ISR(WDT_vect) {}
void setup() { WDTCSR = (1 << WDCE) | (1 << WDE); WDTCSR = (1 << WDIE) | (1 << WDP2); }
void loop() { SMCR = (1 << SM1) | (1 << SE); MCUCR = (1 << BODS) | (1 << BODSE); MCUCR = (1 << BODS); sleep_cpu(); }`, "atmega328p", 1);
  assert.equal(reg.error, null);
  assert.deepEqual(reg.power, { mode: "down", wdt: true, bod: false, adc: true, timed: true });
  near(reg.pw.filter(q => q[2] === "run")[0][0], 0.25, 0.005, "WDP2 is a quarter of a second");
  // sleep_cpu() without sleep_enable() does nothing, and says so
  const off = run("void setup() { sleep_cpu(); Serial.begin(9600); Serial.println(\"on\"); } void loop() {}", "uno", 0.1);
  assert.equal(off.out, "on\n"); assert.match(off.warnings.join(), /without sleep_enable\(\)/);
});

test("a pin's interrupt wakes the chip; idle wakes with the millis() tick; nothing to wake it is told", () => {
  const r = run(`#include <avr/sleep.h>
void wake() {}
void setup() { Serial.begin(9600); pinMode(2, INPUT_PULLUP); attachInterrupt(digitalPinToInterrupt(2), wake, FALLING); }
void loop() { Serial.println("sleep"); set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_mode(); Serial.println("awake"); delay(100); }`, "atmega328p", 3, { D2: t => (t % 1 < 0.5 ? 1 : 0) });
  assert.deepEqual(lines(r).slice(0, 5), ["sleep", "awake", "sleep", "awake", "sleep"]);
  near(r.pw.filter(q => q[2] === "run")[0][0], 0.5, 0.002, "the falling edge at 0.5 s");
  const idle = run(`#include <avr/sleep.h>
unsigned long n = 0;
void setup() { Serial.begin(9600); }
void loop() { set_sleep_mode(SLEEP_MODE_IDLE); sleep_mode(); n++; if (n == 100) Serial.println(millis()); }`, "uno", 0.3);
  near(+lines(idle)[0], 102, 2, "a hundred ticks of 1.024 ms");
  const dead = run("#include <avr/sleep.h>\nvoid setup() { set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_mode(); }\nvoid loop() {}", "uno", 1);
  assert.match(dead.warnings.join(), /nothing is set to wake it/);
  assert.equal(dead.power.mode, "down");
});

test("the watchdog as a reset: the sketch starts again and MCUSR says why", () => {
  const r = run(`#include <avr/wdt.h>
void setup() { Serial.begin(9600); Serial.println(MCUSR & (1 << WDRF) ? "wdt" : "power"); MCUSR = 0; wdt_enable(WDTO_1S); }
void loop() { delay(300); Serial.print("."); if (millis() < 700) wdt_reset(); }`, "uno", 4);
  assert.equal(r.resets, 2);
  assert.deepEqual(lines(r).slice(0, 3), ["power", ".....wdt", ".....wdt"]);
  near(r.log.find(q => q[1] === "reset")[0], 1.6, 0.01, "one second after the last wdt_reset()");
  // the interrupt enabled with no routine for it restarts the chip too
  const no = run("void setup() { WDTCSR = (1 << WDCE) | (1 << WDE); WDTCSR = (1 << WDIE); } void loop() { delay(1); }", "uno", 0.1);
  assert.equal(no.resets > 0, true); assert.match(no.warnings.concat(no.log.map(String)).join(), /reset/);
});

test("LowPower: powerDown() for a time, the converter and the detector off, idle with timer 0 off", () => {
  const r = run(`#include <LowPower.h>
void setup() { pinMode(13, OUTPUT); }
void loop() { digitalWrite(13, HIGH); delay(50); digitalWrite(13, LOW); LowPower.powerDown(SLEEP_2S, ADC_OFF, BOD_OFF); }`, "promini3", 5);
  assert.equal(r.error, null);
  assert.deepEqual(r.power, { mode: "down", wdt: true, bod: false, adc: false, timed: true });
  const ups = r.log.filter(q => q[1] === "w" && q[3] === 1).map(q => q[0]);
  near(ups[1] - ups[0], 2.052, 0.004, "2 s asleep, 50 ms awake, 2 ms for the crystal");
  assert.equal(r.warnings.length, 0);
  const id = run("#include <LowPower.h>\nvoid setup() { Serial.begin(9600); }\nvoid loop() { LowPower.idle(SLEEP_250MS, ADC_OFF, TIMER2_OFF, TIMER1_OFF, TIMER0_OFF, SPI_OFF, USART0_OFF, TWI_OFF); Serial.println(millis()); }", "uno", 0.6);
  near(+lines(id)[1] - +lines(id)[0], 250, 3, "idle for the watchdog's quarter second (timer 0 off: no tick wakes it)");
  assert.match(run("void setup() { LowPower.powerDown(SLEEP_1S, ADC_OFF, BOD_OFF); } void loop() {}", "uno", 0.1).errors[0].msg, /#include <LowPower\.h>/);
});

test("ESP32 deep sleep: a restart, RTC_DATA_ATTR variables kept, the cause readable; light sleep goes on", () => {
  const r = run(`RTC_DATA_ATTR int boots = 0;
int plain = 0;
void setup() { Serial.begin(115200); boots++; plain++; Serial.printf("%d %d %d\\n", boots, plain, esp_sleep_get_wakeup_cause()); esp_sleep_enable_timer_wakeup(2 * 1000000ULL); esp_deep_sleep_start(); Serial.println("never"); }
void loop() {}`, "esp32", 7.4);
  assert.deepEqual(lines(r), ["1 1 0", "2 1 4", "3 1 4", "4 1 4"]);
  assert.deepEqual(r.log.filter(q => q[1] === "reset").map(q => q[2]), ["deep:timer", "deep:timer", "deep:timer"]);
  assert.equal(r.power.mode, "deep");
  const l = run(`void setup() { Serial.begin(115200); esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 1); esp_sleep_enable_timer_wakeup(1000000); }
void loop() { esp_light_sleep_start(); esp_sleep_wakeup_cause_t c = esp_sleep_get_wakeup_cause(); Serial.printf("%d %lu\\n", c, millis()); }`, "esp32", 2.4, { IO33: t => (t > 0.4 && t < 0.4005 ? 1 : 0) });
  assert.equal(l.resets, 0);
  assert.equal(lines(l)[0].split(" ")[0], "2", "the pin woke it first (ESP_SLEEP_WAKEUP_EXT0)");
  near(+lines(l)[0].split(" ")[1], 401, 3, "at 0.4 s; millis() counts the sleep");
  assert.equal(lines(l)[1].split(" ")[0], "4", "then the timer");
  near(+lines(l)[1].split(" ")[1], 1402, 5, "a second later");
  const none = run("void setup() { esp_deep_sleep_start(); } void loop() {}", "esp32", 0.5);
  assert.match(none.warnings.join(), /nothing set to wake the chip/);
  assert.match(run("void setup() { esp_deep_sleep_start(); } void loop() {}", "uno", 0.1).error.msg, /is an ESP32 function/);
  assert.match(run("#include <avr/sleep.h>\nvoid setup() { sleep_mode(); } void loop() {}", "esp32", 0.1).error.msg, /belongs to the AVR boards/);
});

test("ESP8266 deep sleep: GPIO16 goes low at the end, and a board not reset by it says so", () => {
  const r = run("void setup() { Serial.begin(115200); Serial.println(\"up\"); ESP.deepSleep(1e6); }\nvoid loop() {}", "d1mini", 2);
  assert.equal(r.out, "up\n");
  const low = r.log.find(q => q[1] === "w" && q[2] === "D0");
  near(low[0], 1, 0.002, "D0 pulled low after a second"); assert.equal(low[3], 0);
  assert.match(r.warnings.join(), /join D0 to RST/);
});

test("every board with sleep has its currents; the sleep examples' boards differ by their rest", () => {
  B.list.forEach(b => {
    if (!b.low) { assert.ok(["unor4", "pico", "xiaorp2040"].includes(b.id), `${b.id} has no sleep figures`); return; }
    near(b.low.run + b.low.rest, b.elec.idle, 1e-9, `${b.id}: awake is the board's current`);
    assert.ok(b.low.rest >= 0 && b.low.run > 0, b.id);
    if (b.arch === "avr") assert.ok(b.low.down < 1e-5 && b.low.idle < b.low.run && b.low.wdt > 0 && b.low.adcOn > 1e-4, `${b.id}: the modes in order`);
    else assert.ok(b.low.deep < 1e-4, `${b.id}: deep sleep`);
  });
  assert.equal(B.get("atmega328p").low.rest, 0); assert.ok(B.get("uno").low.rest > 0.03);
});

test("in a circuit the supply current follows the sleep: microamperes asleep, the board's own awake", () => {
  // a 3 V cell behind 10 ohm, an ATtiny85 at 1 MHz with the resistor the CAD gives its awake current
  const b = B.get("attiny85_1");
  const nl = code => ({ nodeCount: 4, elements: [
    { id: "V1", kind: "V", nodes: [1, 0], v: 3 }, { id: "RS", kind: "R", nodes: [1, 2], r: 10 },
    { id: "U1#iq", kind: "R", nodes: [2, 0], r: b.elec.vcc / b.elec.idle },
    { id: "U1", kind: "MCU", board: "attiny85_1", code, nodes: [0, 2, 2, 0, 3], keys: ["D0"], has: { reset: false, aux: [] } },
    { id: "R1", kind: "R", nodes: [3, 0], r: 1e6 }] });
  const r = E.transient(nl(`#include <avr/sleep.h>
#include <avr/wdt.h>
ISR(WDT_vect) {}
void setup() { ADCSRA &= ~(1 << ADEN); }
void loop() { delay(100); WDTCR = (1 << WDIE) | (1 << WDP2) | (1 << WDP0); set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_enable(); sleep_bod_disable(); sleep_cpu(); sleep_disable(); }`), { tStop: 1.5 });
  assert.equal(r.mcu.U1.error, null);
  const i = x => { let k = 1; while (k < r.t.length - 1 && r.t[k] < x) k++; return -r.currents.V1[k]; };
  near(i(0.05), 0.00045, 0.00002, "awake at 3 V");
  near(i(0.4) * 1e6, 4.1, 0.3, "asleep with the watchdog running: 0.1 + 4 µA");
  near(i(0.65), 0.00045, 0.00002, "awake again after half a second");
  const p = r.mcu.U1.power;
  near(p.t.down, 1.2, 0.05, "0.5 s asleep of every 0.6 s"); near(p.t.run, 0.3, 0.05, "0.1 s awake");
  assert.equal(p.starts.length, 3); near(p.amps.down * 1e6, 4.1, 0.01, "the board's current asleep"); near(p.amps.run, 0.00045, 1e-9, "and awake");
  // the converter and the detector left on cost what the datasheet says
  const on = E.transient(nl(`#include <avr/sleep.h>
ISR(WDT_vect) {}
void setup() { WDTCR = (1 << WDIE) | (1 << WDP3); set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_mode(); }
void loop() {}`), { tStop: 0.3 });
  const io = (() => { let k = 1; while (k < on.t.length - 1 && on.t[k] < 0.2) k++; return -on.currents.V1[k]; })();
  near(io * 1e6, 0.1 + 4 + 17 + 120, 3, "watchdog, detector and converter on");
});

test("a sleep that only a pin ends is not timed (the battery line gives no advice to run for longer)", () => {
  const r = run(`#include <avr/sleep.h>
void wake() {}
void setup() { pinMode(2, INPUT_PULLUP); attachInterrupt(0, wake, FALLING); }
void loop() { set_sleep_mode(SLEEP_MODE_PWR_DOWN); sleep_mode(); }`, "atmega328p8", 2);
  assert.equal(r.error, null);
  assert.equal(r.power.mode, "down"); assert.equal(r.power.timed, false);
});
