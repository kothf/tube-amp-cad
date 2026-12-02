/**
 * The pin planner (mcu-pins.js): what a sketch uses each pin for (found by running it dry), set against what the
 * board's pins can do and what the circuit wires to them; the conflicts it reports and the free pins it offers
 * (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["mcu-boards.js", "mcu-sketch.js", "mcu-libs.js", "mcu-complete.js", "mcu-pins.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.McuBoards, P = globalThis.McuPins;
const W = o => new Map(Object.entries(o || {}).map(([k, v]) => [k, typeof v === "string" ? { net: "N1", parts: v.split(",") } : v]));
const plan = (board, code, wired) => P.plan(B.get(board), W(wired), code, { fresh: true });
const row = (p, key) => p.rows.find(r => r.key === key);
const msgs = (p, level) => p.issues.filter(q => !level || q.level === level).map(q => q.msg);
const has = (p, level, re) => msgs(p, level).some(m => re.test(m));

test("the dry run finds the pins a sketch uses, also those worked out in the code", () => {
  const p = plan("uno", `const byte LEDS[] = {4, 5, 6};
void setup() { for (byte i = 0; i < 3; i++) pinMode(LEDS[i], OUTPUT); pinMode(2, INPUT_PULLUP); Serial.begin(9600); }
void loop() {
  if (digitalRead(2) == LOW) analogWrite(9, analogRead(A0) / 4);   // only while the button is held
  digitalWrite(LEDS[millis() / 500 % 3], HIGH); delay(20);
}`, { D4: "R1", D5: "R2", D6: "R3", D2: "SB1", D9: "R4", A0: "RP1" });
  assert.equal(p.sketch, "ok");
  ["D4", "D5", "D6"].forEach(k => assert.deepEqual(row(p, k).roles, ["output"], k));
  assert.deepEqual(row(p, "D2").roles, ["input with pull-up"]);
  assert.deepEqual(row(p, "D9").roles, ["PWM"], "the branch behind the button is reached");
  assert.deepEqual(row(p, "A0").roles, ["analogue input"]);
  assert.deepEqual(row(p, "D1").roles, ["Serial transmit"]);
  assert.equal(row(p, "D2").line, 2); assert.equal(row(p, "D9").line, 4);
  assert.equal(row(p, "D9").timer, "timer 1"); assert.ok(row(p, "D9").can.includes("PWM"));
  assert.equal(p.bad, 0, msgs(p, "bad").join("; ")); assert.equal(p.warn, 0, msgs(p, "warn").join("; "));
});

test("the sketch and the wiring that do not meet", () => {
  const p = plan("uno", "void setup() { pinMode(7, OUTPUT); }\nvoid loop() { digitalWrite(7, HIGH); digitalWrite(8, HIGH); delay(100); }", { D12: { net: "SPARE", parts: [] }, D8: "R1" });
  assert.ok(has(p, "warn", /the sketch uses D7 \(output\), but nothing is wired to it/));
  assert.ok(has(p, "info", /D12 is wired \(net SPARE\), but the sketch never touches it/));
  assert.ok(has(p, "warn", /D8 is written with digitalWrite\(\) but never made an OUTPUT/));
  const led = plan("uno", "void setup() { pinMode(LED_BUILTIN, OUTPUT); Serial.begin(9600); }\nvoid loop() { digitalWrite(13, HIGH); delay(100); }");
  assert.equal(led.issues.length, 0, "the board's own LED and its USB serial need no wiring: " + msgs(led).join("; "));
  const err = plan("uno", "void setup() { pinMode(7, OUTPUT) }\nvoid loop() {}", { D7: "R1" });
  assert.equal(err.sketch, "error"); assert.equal(err.error.line, 1);
  assert.ok(row(err, "D7").wired && !row(err, "D7").used, "the wiring is still shown");
  assert.equal(err.issues.length, 0, "and a sketch that cannot be read is not called unused");
});

test("timers on an UNO: Servo takes timer 1, tone() timer 2, IRremote timer 2", () => {
  const servo = plan("uno", `#include <Servo.h>
Servo s;
void setup() { s.attach(6); }
void loop() { analogWrite(9, 100); analogWrite(5, 100); delay(20); }`, { D6: "M1", D9: "R1", D5: "R2" });
  assert.ok(has(servo, "bad", /analogWrite\(\) on D9 does not work while a servo is attached: the Servo library takes timer 1, which makes the PWM of D9, D10\. Free PWM pins on other timers: D3, D11/), msgs(servo, "bad").join("; "));
  assert.equal(servo.bad, 1, "D5 (timer 0) is left alone");
  assert.equal(row(servo, "D9").level, "bad"); assert.equal(servo.issues[0].line, 4);
  const tone = plan("uno", "void setup() { }\nvoid loop() { tone(8, 440, 100); analogWrite(3, 10); analogWrite(11, 10); analogWrite(10, 10); delay(300); }", { D8: "BA1", D3: "R1", D11: "R2", D10: "R3" });
  assert.ok(has(tone, "bad", /analogWrite\(\) on D3, D11 stops while tone\(\) plays: tone\(\) takes timer 2/));
  assert.equal(tone.bad, 1);
  const ir = plan("uno", `#include <IRremote.hpp>
void setup() { IrReceiver.begin(2); }
void loop() { if (IrReceiver.decode()) IrReceiver.resume(); analogWrite(11, 60); tone(8, 1000, 50); delay(100); }`, { D2: "DA1", D11: "R1", D8: "BA1" });
  assert.ok(has(ir, "bad", /analogWrite\(\) on D11 does not work with IRremote: its receiver takes timer 2/));
  assert.ok(has(ir, "bad", /tone\(\) and IRremote both need timer 2/));
  const ok = plan("uno", `#include <IRremote.hpp>
void setup() { IrReceiver.begin(2); }
void loop() { if (IrReceiver.decode()) IrReceiver.resume(); analogWrite(9, 60); delay(100); }`, { D2: "DA1", D9: "R1" });
  assert.equal(ok.bad, 0, "timer 1 is free for PWM beside IRremote");
});

test("each AVR board has its own timers", () => {
  const mega = plan("mega", `#include <Servo.h>
Servo s;
void setup() { s.attach(9); }
void loop() { analogWrite(45, 100); analogWrite(11, 100); delay(20); }`, { D9: "M1", D45: "R1", D11: "R2" });
  assert.ok(has(mega, "bad", /analogWrite\(\) on D45 does not work while a servo is attached: the Servo library takes timer 5, which makes the PWM of D44, D45, D46/));
  assert.equal(mega.bad, 1);
  const leo = plan("leonardo", "void setup() {}\nvoid loop() { tone(8, 440, 100); analogWrite(5, 10); analogWrite(9, 10); delay(300); }", { D8: "BA1", D5: "R1", D9: "R2" });
  assert.ok(has(leo, "bad", /analogWrite\(\) on D5 stops while tone\(\) plays: tone\(\) takes timer 3/));
  assert.equal(leo.bad, 1);
  const regs = plan("uno", "void setup() { TCCR1B = (TCCR1B & 0xF8) | 1; TCCR0B = 2; pinMode(9, OUTPUT); }\nvoid loop() { analogWrite(9, 128); delay(10); }", { D9: "R1" });
  assert.ok(has(regs, "warn", /sets timer 1's registers: analogWrite\(\) on D9 changes its frequency/));
  assert.ok(has(regs, "warn", /sets timer 0's registers: millis\(\), micros\(\) and delay\(\) run on this timer/));
  assert.equal(B.get("esp32").timers, null); assert.equal(B.get("pico").timers, null);
});

test("ESP32: ADC2 with Wi-Fi, strapping pins, input-only pins", () => {
  const code = wifi => `${wifi ? "#include <WiFi.h>\n" : ""}void setup() { pinMode(12, OUTPUT); pinMode(34, INPUT_PULLUP); }
void loop() { int a = analogRead(4) + analogRead(32); digitalWrite(12, a > 100); delay(50); }`;
  const wired = { IO12: "R1,VT1", IO34: "SB1", IO4: "RP1", IO32: "RP2", IO0: "SB2" };
  const p = plan("esp32", code(true), wired);
  assert.ok(has(p, "bad", /analogRead\(\) on IO4 fails while Wi-Fi runs: this pin is on the second converter \(ADC2\), which the radio uses\. Free pins on ADC1: IO33, IO35, VP, VN/), msgs(p, "bad").join("; "));
  assert.ok(!msgs(p).some(m => /IO32 fails/.test(m)));
  assert.ok(has(p, "bad", /IO34 has no pull-up inside/));
  assert.ok(has(p, "warn", /IO12 is read as the chip leaves reset and has to be low then, or the chip sets its flash supply to 1\.8 V.*What is wired here \(R1, VT1\) must not hold it high/));
  assert.ok(has(p, "warn", /IO0 is read as the chip leaves reset and has to be high then/));
  assert.deepEqual(row(p, "IO4").can.filter(c => /ADC/.test(c)), ["ADC2"]); assert.deepEqual(row(p, "IO32").can.filter(c => /ADC/.test(c)), ["ADC1"]);
  assert.ok(!has(plan("esp32", code(false), wired), "bad", /Wi-Fi/), "without Wi-Fi ADC2 is free to use");
  const out = plan("esp32", "void setup() { pinMode(35, OUTPUT); }\nvoid loop() { digitalWrite(35, HIGH); analogRead(13); delay(10); }", { IO35: "R1", IO13: "RP1" });
  assert.ok(has(out, "bad", /IO35 is an input only: it cannot drive anything, and the sketch uses it as output/));
  assert.deepEqual(row(out, "IO13").roles, ["analogue input"], "the dry run goes on past the pin that cannot");
  assert.deepEqual(B.get("esp32s3").adc2, ["IO11", "IO12", "IO13", "IO14", "IO15", "IO16", "IO17", "IO18", "IO19", "IO20"]);
  assert.deepEqual(B.get("esp32c3").adc2, ["IO5"]); assert.deepEqual(B.get("uno").adc2, []);
  const mcu = plan("nodemcu", "void setup() { pinMode(D8, OUTPUT); }\nvoid loop() { digitalWrite(D8, HIGH); delay(10); }", { D8: "R1,VT1" });
  assert.ok(has(mcu, "warn", /D8 is read as the chip leaves reset and has to be low then/));
});

test("buses: a second job on an I²C, SPI or Serial pin", () => {
  const i2c = plan("uno", "#include <Wire.h>\nvoid setup() { Wire.begin(); }\nvoid loop() { int v = analogRead(A4); delay(10); }", { A4: "HG1", A5: "HG1" });
  assert.deepEqual(row(i2c, "A5").roles, ["I²C clock (SCL)"]);
  assert.ok(has(i2c, "bad", /A4 is I²C data \(SDA\), and the sketch also uses it as analogue input: one of the two has to move/));
  const ser = plan("uno", "void setup() { Serial.begin(9600); pinMode(1, OUTPUT); }\nvoid loop() { digitalWrite(1, HIGH); delay(10); }", { D1: "R1", D0: "SB1" });
  assert.ok(has(ser, "bad", /D1\/TX is Serial transmit, and the sketch also uses it as output/));
  assert.ok(has(ser, "warn", /D0\/RX carries Serial \(and the upload over USB\): what is wired here \(SB1\)/));
  const quiet = plan("uno", "void setup() { pinMode(0, INPUT_PULLUP); }\nvoid loop() { digitalRead(0); delay(10); }", { D0: "SB1" });
  assert.ok(has(quiet, "info", /D0\/RX is also the serial line of the USB upload/)); assert.equal(quiet.bad + quiet.warn, 0);
  assert.equal(plan("leonardo", "void setup() { pinMode(0, INPUT_PULLUP); }\nvoid loop() { digitalRead(0); delay(10); }", { D0: "SB1" }).issues.length, 0, "a Leonardo's USB is not on D0, D1");
  const spi = plan("uno", "#include <SPI.h>\nvoid setup() { SPI.begin(); pinMode(10, INPUT); pinMode(8, OUTPUT); }\nvoid loop() { digitalWrite(8, LOW); SPI.transfer(1); digitalWrite(8, HIGH); delay(10); }", { D8: "DD1", D10: "SB1", D11: "DD1", D12: "DD1", D13: "DD1" });
  assert.ok(has(spi, "warn", /D10 is the chip's own SPI select/));
  assert.deepEqual(row(spi, "D11").roles, ["SPI MOSI"]);
});

test("a free pin for a job: the plain ones first, the ones with a catch last", () => {
  const p = plan("uno", "#include <Servo.h>\nServo s;\nvoid setup() { s.attach(3); Serial.begin(9600); }\nvoid loop() { delay(10); }", { D3: "M1", D5: "R1" });
  const names = job => P.find(p, job).map(x => x.name);
  assert.deepEqual(names("pwm").slice(0, 2), ["D6", "D11"], "free PWM pins whose timer nothing took");
  const t1 = P.find(p, "pwm").filter(x => !x.ok);
  assert.deepEqual(t1.map(x => x.name), ["D9", "D10"]); assert.match(t1[0].why, /timer 1 is taken/);
  assert.deepEqual(names("out").slice(0, 3), ["D4", "D7", "D8"], "plain pins before PWM, interrupt and analogue ones");
  assert.ok(!names("out").includes("D3") && !names("out").includes("D5"), "wired or used pins are not offered");
  assert.equal(names("irq").join(), "D2"); assert.equal(names("ain")[0], "A0"); assert.equal(names("dac").length, 0);
  assert.ok(!names("out").includes("D1/TX"), "Serial has it");
  const tx = P.find(plan("uno", "void setup() {}\nvoid loop() {}"), "out").find(x => x.name === "D1/TX"); assert.ok(!tx.ok && /serial/.test(tx.why));
  const e = plan("esp32", "#include <WiFi.h>\nvoid setup() { }\nvoid loop() { delay(10); }", { IO32: "RP1" });
  const ain = P.find(e, "ain");
  assert.deepEqual(ain.filter(x => x.ok).map(x => x.name), ["IO33", "IO34", "IO35", "VP", "VN"], "ADC1 only while Wi-Fi is in the sketch");
  assert.match(ain.find(x => x.name === "IO4").why, /ADC2: not while Wi-Fi runs/);
  const outs = P.find(e, "out"); assert.ok(outs.find(x => x.name === "IO13").ok); assert.ok(!outs.find(x => x.name === "IO12").ok); assert.ok(!outs.some(x => x.name === "IO34"), "input-only pins are not outputs");
  assert.deepEqual(P.find(e, "dac").map(x => x.name), ["IO25", "IO26"]);
  const i2c = P.find(e, "sda"); assert.equal(i2c[0].name, "IO21, IO22"); assert.ok(i2c[0].ok);
  assert.ok(!P.find(plan("esp32", "void setup(){}\nvoid loop(){}", { IO21: "R1" }), "sda")[0].ok);
});

test("every ready sketch of the Code window plans without a conflict on the boards it is offered for", () => {
  const src = readFileSync(new URL("../cad-mcu.js", import.meta.url), "utf8");
  runInThisContext(src.replace("root.CadMcu = CadMcu;", "root.CadMcu = CadMcu; root.__EX = { EXAMPLES, exampleFits };"), { filename: "cad-mcu.js" });
  const { EXAMPLES, exampleFits } = globalThis.__EX;
  let n = 0;
  B.list.forEach(board => EXAMPLES.filter(x => exampleFits(x, board)).forEach(x => {
    const p = P.plan(board, new Map(), x.code || "void setup(){}\nvoid loop(){}", { fresh: true, budget: 2000 });
    assert.equal(p.sketch, "ok", `${x.id} on ${board.id}`);
    const bad = p.issues.filter(q => q.level === "bad");
    assert.equal(bad.length, 0, `${x.id} on ${board.id}: ${bad.map(q => q.msg).join("; ")}`);
    n++;
  }));
  assert.ok(n > 150, `${n} sketches`);
});
