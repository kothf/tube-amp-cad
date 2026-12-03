// The pin planner from the built program (mcu-avr.js uses(), mcu-pins.js plan() with opts.built): the program runs
// dry in the emulator and every use of a pin is booked on the sketch's line that led to it
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { McuBuild, build } from "./mcu-build-env.mjs";

const ROOT = new URL("../", import.meta.url);
for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "avr8js.js", "mcu-avr.js", "mcu-pins.js"])
  runInThisContext(readFileSync(new URL(f, ROOT), "utf8"), { filename: f });
const A = globalThis.McuAvr, P = globalThis.McuPins, B = globalThis.McuBoards;
async function uses(code, board = "uno") {
  const r = await build(code, McuBuild.targetOf(board)); assert.ok(r.ok, JSON.stringify(r.errors));
  const u = A.uses({ hex: r.hex, sym: r.sym, dbg: r.dbg }, B.get(board), { fresh: true, budget: 2000 }); assert.ok(u.ok, JSON.stringify(u.error));
  return u;
}
const jobs = u => Object.fromEntries([...u.pins].map(([k, p]) => [k, [...p.roles].sort().map(r => `${r}@${p.lines.get(r) || 0}`).join(" ")]));

test("the core's pin functions: each use on the line of the sketch that made it, a pin number worked out in a loop too", async () => {
  const u = await uses("const byte leds[] = {4, 5, 6};\nvoid setup() {\n  pinMode(13, OUTPUT);\n  for (byte i = 0; i < 3; i++) pinMode(leds[i], OUTPUT);\n  pinMode(7, INPUT_PULLUP);\n  pinMode(8, INPUT);\n}\nvoid loop() {\n  if (!digitalRead(7)) digitalWrite(A2, HIGH);\n  digitalWrite(13, digitalRead(9));\n  analogWrite(3, analogRead(A0) / 4);\n  delay(500);\n}");
  assert.deepEqual(jobs(u), { D13: "out@3", D4: "out@4", D5: "out@4", D6: "out@4", D7: "pullup@5", D8: "in@6", A2: "dw@9", D9: "din@10", A0: "ain@11", D3: "pwm@11" });
  assert.ok(u.loops > 20, "delay() is passed over: loop() goes round many times");
});

test("the pins' registers: a DDR bit, a pull-up, the bit of a PIN register that is tested, a pin interrupt's mask", async () => {
  const u = await uses("ISR(PCINT0_vect) {}\nvoid setup() {\n  DDRB |= _BV(5);\n  PORTD |= _BV(2);\n  EIMSK |= _BV(INT1);\n  PCICR |= _BV(PCIE0);\n  PCMSK0 |= _BV(PCINT4);\n}\nvoid loop() {\n  if (PIND & _BV(4)) PORTB ^= _BV(5);\n  if (bit_is_clear(PINC, 3)) PINB = _BV(5);\n}");
  assert.deepEqual(jobs(u), { D13: "out@3", D2: "pullup@4", D3: "irq@5", D12: "irq@7", D4: "din@10", A3: "din@11" });
});

test("libraries: their buses and jobs by name, their own pins as a library's, the serial port on its pins", async () => {
  const u = await uses("#include <Servo.h>\n#include <Wire.h>\n#include <SPI.h>\n#include <LiquidCrystal.h>\nServo s;\nLiquidCrystal lcd(7, 6, 5, 4, 3, 2);\nvoid setup() {\n  Serial.begin(9600);\n  s.attach(9);\n  Wire.begin();\n  SPI.begin();\n  lcd.begin(16, 2);\n  tone(8, 440);\n}\nvoid loop() {\n}");
  const j = jobs(u);
  assert.equal(j.D9, "servo@9"); assert.equal(j.A4, "sda@10"); assert.equal(j.A5, "scl@10"); assert.equal(j.D8, "tone@13");
  assert.deepEqual([j.D13, j.D12, j.D11, j.D10], ["sck@0", "miso@0", "mosi@0", "lib@11"]);
  for (const k of ["D2", "D3", "D4", "D5", "D6", "D7"]) assert.match(j[k], /^lib@(6|12)$/, k);
  assert.deepEqual([j.D0, j.D1], ["rx@0", "tx@0"]);
});

test("an ATtiny85 and a Mega: the same by their own registers and pin numbers; a chip asleep is woken by its inputs", async () => {
  let u = await uses("#include <avr/sleep.h>\nISR(PCINT0_vect) {}\nvoid setup() {\n  DDRB |= 1;\n  GIMSK |= _BV(PCIE);\n  PCMSK |= _BV(PCINT3);\n}\nvoid loop() {\n  PINB = 1;\n  analogWrite(4, 99);\n  set_sleep_mode(SLEEP_MODE_PWR_DOWN);\n  sleep_enable();\n  sleep_cpu();\n  analogRead(A1);\n}", "attiny85");
  assert.deepEqual(jobs(u), { D0: "out@4", D3: "irq@6", D4: "pwm@10", D2: "ain@14" }); assert.ok(u.loops >= 2);
  u = await uses("void setup() {\n  pinMode(22, OUTPUT);\n  Serial1.begin(9600);\n}\nvoid loop() {\n  if (PINL & 4) digitalWrite(22, HIGH);\n  analogRead(A10);\n}", "mega");
  assert.deepEqual(jobs(u), { D22: "out@2", D47: "din@6", A10: "ain@7", D19: "rx@0", D18: "tx@0" });
});

test("the stack's lowest point against the variables; the planner says when they come close", async () => {
  const roomy = await uses("void setup() {}\nvoid loop() {}");
  assert.ok(roomy.stack.free > 1900 && roomy.stack.free < 2048, JSON.stringify(roomy.stack));
  const code = "char big[1900];\nvoid deep(byte n) {\n  volatile char pad[20];\n  pad[0] = n;\n  if (n) deep(n - 1);\n  big[n] = pad[0];\n}\nvoid setup() {\n  pinMode(13, OUTPUT);\n  big[0] = 1;\n}\nvoid loop() {\n  deep(3);\n}";
  const r = await build(code, "uno"); assert.ok(r.ok, JSON.stringify(r.errors));
  const built = A.uses({ hex: r.hex, sym: r.sym, dbg: r.dbg }, B.get("uno"), { fresh: true, budget: 2000 });
  assert.ok(built.stack.free < 64 && built.stack.free > -200, JSON.stringify(built.stack));
  const plan = P.plan(B.get("uno"), new Map(), code, { built });
  const m = plan.issues.find(q => q.memory); assert.ok(m && m.level === "warn" && /stack (came within \d+ bytes of|ran into) the sketch's variables/.test(m.msg), JSON.stringify(plan.issues));
});

test("the plan from the built program: a pin the text does not show, the text's finds added, where it came from", async () => {
  const U = B.get("uno"), row = (pl, k) => pl.rows.find(q => q.key === k), dry = async code => { const r = await build(code, "uno"); assert.ok(r.ok, JSON.stringify(r.errors)); return A.uses({ hex: r.hex, sym: r.sym, dbg: r.dbg }, U, { fresh: true, budget: 2000 }); };
  // code the interpreter cannot read (a register through its address): the text gives nothing, the program does
  let code = "void setup() {\n  *(volatile uint8_t *)0x2A |= _BV(6);\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  *(volatile uint8_t *)0x2B ^= _BV(6);\n  delay(100);\n}";
  const wired = new Map([["D6", { net: "LED", parts: ["R1"] }]]);
  let text = P.plan(U, wired, code), both = P.plan(U, wired, code, { built: await dry(code) });
  assert.equal(text.from, "text"); assert.equal(text.sketch, "error"); assert.equal(row(text, "D6").used, false);
  assert.equal(both.from, "built"); assert.equal(both.sketch, "ok");
  assert.deepEqual([row(both, "D6").roles, row(both, "D6").line], [["output"], 2]);
  assert.ok(!both.issues.some(q => q.pin === "D6" && /never touches/.test(q.msg)));
  // a pin behind a condition the dry run never meets comes from the text
  code = "volatile bool never = false;\nvoid setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  if (never) pinMode(12, OUTPUT);\n  delay(100);\n}";
  const built = await dry(code); assert.ok(built.pins.has("D13") && !built.pins.has("D12"));
  both = P.plan(U, new Map(), code, { built });
  assert.deepEqual([row(both, "D12").used, row(both, "D12").line, row(both, "D13").line], [true, 6, 3]);
});
