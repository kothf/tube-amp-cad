/**
 * The sketch written from the circuit (mcu-skeleton.js): what is wired to a board's pins is told apart (an LED, a
 * button, a relay behind its transistor, modules and bus chips), and the sketch written for it compiles for the
 * board and sits on the pins without a conflict in the pin planner (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["mcu-boards.js", "mcu-sketch.js", "mcu-libs.js", "mcu-complete.js", "mcu-pins.js", "mcu-skeleton.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.McuBoards, S = globalThis.McuSkeleton, K = globalThis.McuSketch, P = globalThis.McuPins;

// wires: the board's pins by net; parts: [ref, type, { pin: net }, params, info]; named: [{ key, net }]
function circ(wires, parts, named) {
  const all = [{ id: "own", ref: "A1", type: "mcu", params: {}, pins: Object.entries(wires).map(([id, net]) => ({ id, net })) }]
    .concat(parts.map(([ref, type, pins, params, info]) => ({ id: ref, ref, type, params: params || {}, info, pins: Object.entries(pins).map(([id, net]) => ({ id, net })) })));
  return { own: "own", ref: "A1", parts: all, rails: new Set(["5V", "3V3", "12V"]), named: named || [] };
}
function go(board, wires, parts, named) {
  const b = B.get(board), r = S.make(b, circ(wires, parts, named)), k = K.compile(r.code, b, {});
  assert.ok(k.ok, `the sketch compiles for ${board}: ${JSON.stringify(k.errors)}\n${r.code}`);
  const plan = P.plan(b, new Map(r.wired.map(key => [key, { net: "n", parts: ["X"] }])), r.code, { fresh: true });
  assert.equal(plan.sketch, "ok", `the planner can run it dry: ${plan.error}`);
  return Object.assign(r, { plan, has: re => re.test(r.code), bad: plan.issues.filter(i => i.level === "bad").map(i => i.msg) });
}
const R = (ref, a, b, r) => [ref, "resistor", { 1: a, 2: b }, {}, { r: r || 10000 }];

test("a usual circuit on an UNO: every part is told apart, the sketch compiles and has no pin conflict", () => {
  const r = go("uno", { D13: "n1", D2: "n2", D7: "n3", A0: "n4", D9: "n5", A1: "n6", D3: "n7", D4: "n8", A4: "SDA", A5: "SCL", D5: "n9", D6: "n10", D8: "n11", "5V": "VCC", GND: "GND" }, [
    ["HL1", "led", { A: "n1", K: "n1b" }], R("R1", "n1b", "GND", 220),
    ["SB1", "spst", { 1: "n2", 2: "GND" }],
    R("R2", "n3", "b1", 1000), ["VT1", "npn", { B: "b1", C: "c1", E: "GND" }], ["K1", "relay", { A1: "12V", A2: "c1" }], ["VD1", "diode", { A: "c1", K: "12V" }],
    ["RP1", "pot", { 1: "5V", 2: "GND", W: "n4" }],
    ["M1", "servo", { SIG: "n5", "V+": "5V", GND: "GND" }],
    ["RT1", "thermistor", { 1: "n6", 2: "GND" }, {}, { r25: 10000, b: 3950 }], R("R3", "VCC", "n6", 4700),
    ["S1", "encoder", { A: "n7", B: "n8", C: "GND", S1: "n9", S2: "GND" }],
    ["DD1", "lcd", { SDA: "SDA", SCL: "SCL", VCC: "5V", GND: "GND" }, { iface: "i2c", addr: "3f" }, { kind: "char", cols: 20, rows: 4 }],
    ["BZ1", "buzzer", { "+": "n10", "-": "GND" }, {}, { active: false }],
    ["U3", "irrecv", { OUT: "n11", VS: "5V", GND: "GND" }]
  ], [{ key: "D7", net: "RELAY_ON" }]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []); assert.deepEqual(r.unknown, []); assert.equal(r.pins, 13);
  ["#include <Servo.h>", "#include <IRremote.hpp>", "#include <Wire.h>", "#include <LiquidCrystal_I2C.h>"].forEach(h => assert.ok(r.code.includes(h), h));
  assert.ok(r.has(/const int RELAY_ON = 7; +\/\/ relay K1 through R2 and VT1 \(on: HIGH\)/), "the named net gives the constant its name, the relay is found behind the transistor");
  assert.ok(r.has(/const int LED = 13; +\/\/ LED HL1 \(on: HIGH\)/)); assert.ok(r.has(/pinMode\(BUTTON, INPUT_PULLUP\);/)); assert.ok(r.has(/bool button = digitalRead\(BUTTON\) == LOW;/));
  assert.ok(r.has(/LiquidCrystal_I2C lcd\(0x3F, 20, 4\);/)); assert.ok(r.has(/attachInterrupt\(digitalPinToInterrupt\(ENC_A\), onTurn, FALLING\);/), "A is on an interrupt pin");
  assert.ok(r.has(/\/\/ +tone\(BUZZER, 1000, 200\);/), "a passive buzzer wants tone()"); assert.ok(r.has(/IrReceiver\.begin\(IR\);/));
  assert.ok(r.has(/float celsius = 1\.0 \/ \(log\(tempRaw \/ \(1023\.0 - tempRaw\) \* 0\.4700\) \/ 3950\.0/), "the divider through the board's own 5V pin, with its values");
  // the constants stand in the order of the board's pins
  const order = [...r.code.matchAll(/^const int (\w+) = /gm)].map(m => m[1]);
  assert.deepEqual(order, ["BUTTON", "ENC_A", "ENC_B", "ENC_SW", "BUZZER", "RELAY_ON", "IR", "SERVO", "LED", "POT", "TEMP"]);
  assert.equal(S.make(B.get("uno"), circ({ D13: "n1" }, [["HL1", "led", { A: "n1", K: "GND" }]])).code, S.make(B.get("uno"), circ({ D13: "n1" }, [["HL1", "led", { A: "n1", K: "GND" }]])).code, "the same circuit, the same sketch");
});

test("which level switches a load on, and what a button needs", () => {
  const r = go("uno", { D2: "l1", D3: "l2", D4: "b", D5: "g", D6: "bs", D7: "bs2", D8: "f" }, [
    ["HL1", "led", { K: "l1", A: "x" }], R("R1", "x", "5V"), ["HL2", "led", { A: "l2", K: "GND" }],
    R("R2", "b", "bb"), ["VT1", "pnp", { B: "bb", E: "12V", C: "c" }], ["HL3", "lamp", { 1: "c", 2: "GND" }],
    ["VT2", "pmos", { G: "g", S: "5V", D: "d" }], ["M1", "dcmotor", { "M+": "d", "M-": "GND" }],
    ["SB1", "spst", { 1: "bs", 2: "5V" }], ["SB2", "spst", { 1: "bs2", 2: "5V" }], R("R9", "bs2", "GND"),
    ["VT3", "npn", { B: "f", C: "12V", E: "e" }], ["K2", "relay", { A1: "e", A2: "GND" }]]);
  assert.ok(r.has(/const int LED_HL1 = 2; +\/\/ LED HL1 \(on: LOW\)/), "an LED to the supply lights on LOW; two LEDs carry their designators");
  assert.ok(r.has(/digitalWrite\(LED_HL1, HIGH\); +\/\/ off, before the pin becomes an output\n +pinMode\(LED_HL1, OUTPUT\);/), "it is switched off before it becomes an output");
  assert.ok(r.has(/const int LED_HL2 = 3; .*\(on: HIGH\)/)); assert.ok(r.has(/const int LAMP = 4; .*through R2 and VT1 \(on: LOW\)/), "a PNP on the supply side");
  assert.ok(r.has(/const int MOTOR = 5; .*through VT2 \(on: LOW\)/)); assert.ok(r.has(/analogWrite\(MOTOR, 127\);.*255 is off here/));
  assert.ok(r.has(/const int RELAY = 8; .*through VT3 \(on: HIGH\)/), "an emitter follower");
  assert.ok(r.has(/pinMode\(BUTTON_SB1, INPUT\);/) && r.notes.some(n => /SB1 on D6 needs a pull-down resistor/.test(n)), "an AVR has no pull-down inside");
  assert.ok(r.has(/pulled down by R9 \(closed: HIGH\)/) && !r.notes.some(n => /SB2/.test(n)));
  const t = go("uno", { D4: "a" }, [R("R1", "a", "b1"), ["VT1", "npn", { B: "b1", C: "c1", E: "GND" }], R("R2", "c1", "b2"), R("R3", "b2", "12V"), ["VT2", "pnp", { B: "b2", E: "12V", C: "c2" }], ["K1", "relay", { A1: "c2", A2: "GND" }]]);
  assert.ok(t.has(/const int RELAY = 4; +\/\/ relay K1 through R1, VT1 and VT2 \(on: HIGH\)/), "an NPN that pulls a PNP's base: HIGH is on again");
  const e = go("esp32", { IO34: "led", IO35: "btn", IO4: "b2", IO13: "srv", IO32: "sw" }, [["HL1", "led", { A: "led", K: "GND" }], ["SB1", "spst", { 1: "btn", 2: "GND" }], ["SB2", "spst", { 1: "b2", 2: "3V3" }], ["M1", "servo", { SIG: "srv" }],
    ["SA1", "switch", { C: "sw", A: "3V3", B: "GND" }]]);
  assert.ok(e.has(/pinMode\(BUTTON_SB2, INPUT_PULLDOWN\);/), "the ESP32 has one");
  assert.ok(e.notes.some(n => /IO34 is an input only and cannot switch HL1/.test(n))); assert.ok(e.notes.some(n => /SB1 on IO35 needs a pull-up resistor/.test(n)));
  assert.ok(e.has(/#include <ESP32Servo\.h>/)); assert.ok(e.has(/Serial\.begin\(115200\);/));
  assert.ok(e.has(/pinMode\(SWITCH, INPUT\);/) && e.has(/switch SA1 between the supply and ground \(closed: HIGH\)/), "a changeover switch holds the pin both ways");
});

test("the bus chips: libraries, addresses from the wiring, and a bus on the wrong pins", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL", D13: "SCK", D11: "MOSI", D10: "cs1", D9: "cs2", D8: "mute", D2: "dq" }, [
    ["U1", "chip", { DQ: "dq", VDD: "5V", GND: "GND" }, { model: "DS18B20" }], R("R1", "dq", "5V", 4700),
    ["U2", "chip", { SDA: "SDA", SCL: "SCL", VCC: "5V", GND: "GND" }, { model: "INA219", addr: "41" }],
    ["U3", "chip", { SDA: "SDA", SCL: "SCL", VDD: "5V", GND: "GND", A0: "x0", A1: "x1", ADDR: "5V" }, { model: "ADS1115" }],
    ["U4", "chip", { SDA: "SDA", SCL: "SCL", VDD: "5V", GND: "GND", A0: "5V" }, { model: "MCP4725" }],
    ["U5", "chip", { SDA: "SDA", SCL: "SCL", VCC: "12V", GND: "GND", CODE1: "12V", CODE2: "GND" }, { model: "PT2258" }],
    ["U6", "chip", { CS: "cs1", SCLK: "SCK", SDI: "MOSI", MUTE: "mute" }, { model: "PGA2311" }],
    ["U7", "chip", { CS: "cs2", SCK: "SCK", SDI: "MOSI" }, { model: "MCP4131" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
  assert.ok(r.has(/OneWire bus\(ONE_WIRE\);\nDallasTemperature sensors\(&bus\);/)); assert.ok(r.has(/Adafruit_INA219 ina\(0x41\);/)); assert.ok(r.has(/ads\.begin\(0x49\);/), "ADDR to the supply");
  assert.ok(r.has(/dac\.begin\(0x61\);/), "A0 high adds one"); assert.ok(r.has(/const byte PT2258 = 0x44;/), "CODE1 high");
  assert.ok(r.has(/const int CS_U6 = 10;/) && r.has(/const int CS_U7 = 9;/)); assert.equal((r.code.match(/SPI\.begin\(\);/g) || []).length, 1); assert.equal((r.code.match(/Wire\.begin\(\);/g) || []).length, 1);
  assert.ok(r.has(/ads\.computeVolts\(ads\.readADC_SingleEnded\(1\)\), 3\)/) && !r.has(/readADC_SingleEnded\(2\)/), "only the wired inputs are printed");
  const w = go("uno", { D2: "SDA", D3: "SCL" }, [["U2", "chip", { SDA: "SDA", SCL: "SCL" }, { model: "INA219" }]]);
  assert.ok(w.notes.some(n => /U2 is wired to D2 \(SDA\) and D3 \(SCL\), but this board's I2C is on A4 and A5: move the two wires/.test(n)));
  const e = go("esp32", { IO25: "SDA", IO26: "SCL" }, [["HG1", "lcd", { SDA: "SDA", SCL: "SCL" }, { model: "SSD1306-64" }, { kind: "gfx", ctl: "ssd1306", w: 128, h: 64 }]]);
  assert.ok(e.has(/Wire\.begin\(25, 26\);/) && e.notes.length === 0, "an ESP32 puts I2C on the pins that are wired");
  assert.ok(!e.plan.issues.some(i => /IO21|IO22/.test(i.msg)), "and the display's own begin() leaves the bus on them");
  const mu = go("uno", { D13: "SCK", D11: "MOSI", D7: "la" }, [["U8", "chip", { LATCH: "la", CLOCK: "SCK", DATA: "MOSI", ADR0: "5V" }, { model: "MUSES72320" }]]);
  assert.deepEqual(mu.notes, []); assert.ok(mu.has(/const int LATCH = 7;/) && mu.has(/SPI\.transfer\(0x01\);/) && mu.has(/SPI\.transfer\(0x21\);/), "MUSES72320: LATCH, both registers at address 1");
  const d = go("uno", { D2: "dq" }, [["U1", "chip", { DQ: "dq" }, { model: "DS18B20" }]]);
  assert.ok(d.notes.some(n => /U1's data line needs a 4.7 k resistor to the supply/.test(n)));
});

test("drivers and displays", () => {
  const r = go("mega", { D2: "ena", D3: "in1", D4: "in2", D22: "in3", D23: "in4", D30: "u1", D31: "u2", D32: "u3", D33: "u4", D40: "st", D41: "di", D42: "en", D50: "ds", D51: "sh", D52: "stc" }, [
    ["A2", "l298n", { ENA: "ena", IN1: "in1", IN2: "in2", IN3: "in3", IN4: "in4" }], ["A3", "uln2003", { IN1: "u1", IN2: "u2", IN3: "u3", IN4: "u4", A: "ma" }], ["M2", "stepper", { A: "ma" }, {}, { per: 2048 }],
    ["A4", "stepdrv", { STEP: "st", DIR: "di", EN: "en" }], ["DD1", "logic", { DS: "ds", SHCP: "sh", STCP: "stc" }, { model: "74HC595" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
  assert.ok(r.has(/L298N motorA\(ENA, IN1_A2, IN2_A2\);/) && r.has(/L298N motorB\(IN3_A2, IN4_A2\);/), "the channel without its enable pin keeps the jumper");
  assert.ok(r.has(/Stepper stepper\(STEPS, IN1_A3, IN3_A3, IN2_A3, IN4_A3\);/)); assert.ok(r.has(/AccelStepper stepper2\(AccelStepper::DRIVER, STEP, DIR\);/) && r.has(/ {2}stepper2\.run\(\);/));
  assert.ok(r.has(/void write595\(byte bits\)/) && r.has(/shiftOut\(DATA, CLOCK, MSBFIRST, bits\);/));
  const d = go("uno", { D12: "rs", D11: "e", D5: "d4", D4: "d5", D3: "d6", D2: "d7", D7: "clk", D6: "din", D8: "dc", D9: "ce", D10: "rst", A4: "SDA", A5: "SCL", A0: "x" }, [
    ["HG1", "lcd", { RS: "rs", E: "e", D4: "d4", D5: "d5", D6: "d6", D7: "d7", RW: "GND" }, { model: "2004", iface: "par" }, { kind: "char", cols: 20, rows: 4 }],
    ["HG2", "lcd", { CLK: "clk", DIN: "din", DC: "dc", CE: "ce", RST: "rst" }, { model: "PCD8544" }, { kind: "gfx", ctl: "pcd8544", w: 84, h: 48 }],
    ["HG3", "lcd", { SDA: "SDA", SCL: "SCL" }, { model: "SH1106" }, { kind: "gfx", ctl: "sh1106", w: 128, h: 64 }],
    ["HG4", "lcd", { E: "x" }, { model: "ST7920" }, { kind: "gfx", ctl: "st7920", w: 128, h: 64, title: "128×64 ST7920" }]]);
  assert.ok(d.has(/LiquidCrystal lcd\(LCD_RS, LCD_E, LCD_D4, LCD_D5, LCD_D6, LCD_D7\);/) && d.has(/lcd\.begin\(20, 4\);/));
  assert.ok(d.has(/Adafruit_PCD8544 display\(LCD_CLK, LCD_DIN, LCD_DC, LCD_CE, LCD_RST\);/) && d.has(/Adafruit_SH1106G display2\(128, 64, &Wire, -1\);/));
  assert.ok(d.notes.some(n => /HG4 \(128×64 ST7920\): its sketch is not written here/.test(n)));
  const m = go("uno", { D12: "rs", D11: "e" }, [["HG1", "lcd", { RS: "rs", E: "e" }, { iface: "par" }, { kind: "char", cols: 16, rows: 2 }]]);
  assert.ok(m.notes.some(n => /HG1: RS, E and D4 to D7 must all be wired.*missing: D4, D5, D6, D7/.test(n)));
});

test("what it cannot tell, pins that do not fit, and Serial's own pins", () => {
  const r = go("nano", { D7: "q", A6: "bt", D4: "pt", A2: "dv", D0: "rx" }, [["DA1", "opamp", { "+": "q", OUT: "o" }], ["SB1", "spst", { 1: "bt", 2: "GND" }], ["RP1", "pot", { W: "pt", 1: "5V", 2: "GND" }],
    R("R1", "5V", "dv"), R("R2", "dv", "GND"), ["HL1", "led", { A: "rx", K: "GND" }]]);
  assert.deepEqual(r.unknown, ["D7 (net q): DA1"]); assert.ok(r.has(/\/\/ Not recognised, nothing written for:\n\/\/ {3}D7 \(net q\): DA1/));
  assert.ok(r.notes.some(n => /SB1 is on A6, an analogue input only/.test(n))); assert.ok(r.notes.some(n => /The wiper of RP1 is on D4, which has no analogue input: move it to one of A0, A1, A2/.test(n)));
  assert.ok(r.has(/const int VOLTAGE = A2; +\/\/ the divider R1 and R2/) && r.has(/int voltage = analogRead\(VOLTAGE\);/));
  assert.ok(r.notes.some(n => /D0\/RX is wired, and Serial needs it: nothing is printed/.test(n)) && !r.has(/Serial\./));
  const leo = go("leonardo", { D4: "w" }, [["RP1", "pot", { W: "w", 1: "5V", 2: "GND" }]]);
  assert.ok(leo.has(/const int POT = A6;/), "pin 4 of a Leonardo is read as A6: analogRead(4) would be A4");
  const none = S.make(B.get("uno"), circ({ "5V": "VCC", GND: "GND" }, [R("R1", "VCC", "GND")]));
  assert.equal(none.pins, 0, "only the supply pins wired: nothing to write");
  const named = go("uno", { D5: "a", D6: "b" }, [["HL1", "led", { A: "a", K: "GND" }], ["HL2", "led", { A: "b", K: "GND" }]], [{ key: "D5", net: "LED" }, { key: "D6", net: "A0" }]);
  assert.ok(named.has(/const int LED = 5;/) && named.has(/const int PIN_A0 = 6;/), "a net called like a name of the board is not taken as it is");
});

test("on every board: an LED, a button and a potentiometer on its first pins compile and plan clean", () => {
  B.list.forEach(b => {
    const outs = b.pins.filter(p => p.n !== undefined && p.out && !p.analogOnly && !(b.uarts[0] || []).includes(p.key) && !p.strap && !/LED|BOOT/i.test(p.label)), adc = b.pins.find(p => p.adc !== undefined && !outs.slice(0, 2).includes(p));
    const wires = { [outs[0].key]: "l", [outs[1].key]: "s" }; if (adc) wires[adc.key] = "w";
    const r = go(b.id, wires, [["HL1", "led", { A: "l", K: "k" }], R("R1", "k", "GND", 330), ["SB1", "spst", { 1: "s", 2: "GND" }]].concat(adc ? [["RP1", "pot", { W: "w", 1: "3V3", 2: "GND" }]] : []));
    assert.deepEqual(r.bad, [], b.id); assert.ok(r.has(/pinMode\(LED, OUTPUT\);/) && r.has(/pinMode\(BUTTON, INPUT/), b.id);
    if (adc) assert.ok(r.has(/analogRead\(POT\)/), b.id);
  });
});

test("distance, line and motion sensors: NewPing, SharpIR, QTRSensors, a PIR and a VL53L0X", () => {
  const r = go("uno", { D7: "t", D8: "e", A0: "vo", D2: "do", A1: "ao", D3: "pir", A4: "SDA", A5: "SCL", D4: "q1", D5: "q2", D6: "q3", D9: "le", "5V": "VCC", GND: "GND" }, [
    ["DA1", "sonar", { VCC: "5V", TRIG: "t", ECHO: "e", GND: "GND" }, { model: "HC-SR04" }],
    ["DA2", "irdist", { VO: "vo", GND: "GND", VCC: "5V" }, { model: "GP2Y0A21YK0F" }],
    ["DA3", "linesens", { VCC: "5V", GND: "GND", DO: "do", AO: "ao" }, { model: "TCRT5000" }],
    ["DA4", "presence", { VCC: "5V", OUT: "pir", GND: "GND" }, { model: "HC-SR501" }],
    ["DA5", "linesens", { VCC: "5V", GND: "GND", LEDON: "le", 1: "q1", 2: "q2", 3: "q3" }, { model: "QTR-8RC" }],
    ["DA6", "chip", { VIN: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "VL53L0X" }]
  ]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []); assert.deepEqual(r.unknown, []);
  ["NewPing.h", "SharpIR.h", "QTRSensors.h", "VL53L0X.h", "Wire.h"].forEach(h => assert.ok(r.code.includes(`#include <${h}>`), h));
  assert.ok(r.has(/NewPing sonar\(TRIG, ECHO, 400\);/)); assert.ok(r.has(/SharpIR sharp\(SharpIR::GP2Y0A21YK0F, IR_DIST\);/));
  assert.ok(r.has(/setSensorPins\(\(const uint8_t\[\]\)\{QTR1, QTR2, QTR3\}, 3\);/)); assert.ok(r.has(/readLineBlack\(values\)/));
  assert.ok(r.has(/bool motion = digitalRead\(MOTION\) == HIGH;/)); assert.ok(r.has(/readRangeContinuousMillimeters\(\)/));
  const e = go("esp32", { IO21: "SDA", IO22: "SCL", IO34: "vo" }, [["DA1", "chip", { VIN: "3V3", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "VL53L1X" }], ["DA2", "irdist", { VO: "vo", GND: "GND", VCC: "5V" }, {}]]);
  assert.ok(e.has(/VL53L1X::Long/)); assert.ok(e.has(/int cm = analogRead\(IR_DIST\);/), "away from a 5 V AVR the raw reading");
});

test("force, magnetic and touch sensors: HX711, Hall switch and SS49E, end stop, touch pad", () => {
  const r = go("uno", { D2: "sck", D3: "dt", D4: "hs", A0: "hl", D5: "es", D6: "tp", "5V": "VCC", GND: "GND" }, [
    ["DA1", "chip", { VCC: "5V", GND: "GND", DT: "dt", SCK: "sck" }, { model: "HX711" }],
    ["B1", "hall", { VCC: "5V", GND: "GND", OUT: "hs" }, { model: "A3144" }], ["B2", "hall", { VCC: "5V", GND: "GND", OUT: "hl" }, { model: "SS49E" }],
    ["SQ1", "endstop", { COM: "GND", NO: "es" }, { model: "KW12" }], ["DA2", "touch", { VCC: "5V", "I/O": "tp", GND: "GND" }, { model: "TTP223" }]
  ]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []); assert.deepEqual(r.unknown, []);
  assert.ok(r.code.includes("#include <HX711.h>")); assert.ok(r.has(/scale\.begin\(HX_DT, HX_SCK\);/)); assert.ok(r.has(/get_units\(5\)/));
  assert.ok(r.has(/pinMode\(HALL_B1, INPUT_PULLUP\);/)); assert.ok(r.has(/int field = analogRead\(HALL_B2\);/));
  assert.ok(r.has(/bool hit = digitalRead\(ENDSTOP\) == LOW;/)); assert.ok(r.has(/bool touched = digitalRead\(TOUCH\) == HIGH;/));
});

test("angle and touch controllers: AS5048B and MPR121 on one I²C bus", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL" }, [["DA1", "chip", { VDD5V: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "AS5048B" }], ["DA2", "chip", { VIN: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "MPR121" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.unknown, []);
  ["ams_as5048b.h", "Adafruit_MPR121.h", "Wire.h"].forEach(h => assert.ok(r.code.includes(`#include <${h}>`), h));
  assert.ok(r.has(/float deg = enc\.angleR\(U_DEG, true\);/)); assert.ok(r.has(/uint16_t keys = cap\.touched\(\);/));
});

test("power monitors and a fuel gauge: INA226, INA3221 and MAX17048 on one I²C bus", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL" }, [["DA1", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "INA226", addr: "41" }], ["DA2", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA", "IN1-": "LOAD" }, { model: "INA3221" }], ["DA3", "chip", { CELL: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "MAX17048" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.unknown, []);
  ["INA226.h", "Adafruit_INA3221.h", "Adafruit_MAX1704X.h", "Wire.h"].forEach(h => assert.ok(r.code.includes(`#include <${h}>`), h));
  assert.ok(r.has(/INA226 ina\(0x41\);/)); assert.ok(r.has(/setMaxCurrentShunt\(0\.8, 0\.1\)/)); assert.ok(r.has(/getBusVoltage\(0\)/)); assert.ok(r.has(/cellPercent\(\)/));
});

test("a PCA9685 servo board: begin, 50 Hz and each wired output to the middle", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL" }, [["DA1", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA", PWM0: "S0", PWM3: "S3" }, { model: "PCA9685" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.unknown, []);
  assert.ok(r.code.includes("#include <Adafruit_PWMServoDriver.h>")); assert.ok(r.has(/pwm\.setPWMFreq\(50\);/)); assert.ok(r.has(/pwm\.writeMicroseconds\(3, 1500\);/)); assert.ok(!r.has(/writeMicroseconds\(1,/));
});

test("I/O expanders: MCP23017 and PCF8574A opened, wired pins as inputs, all read", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL" }, [["DD1", "chip", { VDD: "5V", VSS: "GND", SCL: "SCL", SDA: "SDA", GPA0: "k0", GPB2: "k1" }, { model: "MCP23017" }],
    ["DD2", "chip", { VDD: "5V", VSS: "GND", SCL: "SCL", SDA: "SDA", P0: "k2" }, { model: "PCF8574", addr: "A" }]]);
  ["Adafruit_MCP23X17.h", "PCF8574.h"].forEach(h => assert.ok(r.code.includes(`#include <${h}>`), h));
  assert.ok(r.has(/mcp\.begin_I2C\(0x20\)/) && r.has(/pinMode\(0, INPUT_PULLUP\)/) && r.has(/pinMode\(10, INPUT_PULLUP\)/), r.code);
  assert.ok(r.has(/PCF8574 pcf\(0x38\)/) && r.has(/readGPIOAB\(\)/) && r.has(/read8\(\)/), r.code);
});

test("real-time clocks: RTClib opened, the time set on a new clock, now() printed", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL" }, [["DD1", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "DS3231" }]]);
  assert.ok(r.code.includes("#include <RTClib.h>") && r.has(/RTC_DS3231 rtc;/) && r.has(/lostPower\(\)/) && r.has(/DateTime now = rtc\.now\(\);/) && r.has(/now\.timestamp\(\)/), r.code);
  const q = go("uno", { A4: "SDA", A5: "SCL" }, [["DD1", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "DS1307" }]]);
  assert.ok(q.has(/RTC_DS1307 rtc;/) && q.has(/isrunning\(\)/), q.code);
});

test("environment sensors: DHT22 on D2, BH1750 at 0x5C, AHT20 and SHT31 read in loop()", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL", D2: "dq" }, [["DA1", "chip", { VCC: "5V", GND: "GND", DATA: "dq" }, { model: "DHT22" }],
    ["DA2", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA", ADDR: "5V" }, { model: "BH1750" }],
    ["DA3", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "AHT20" }],
    ["DA4", "chip", { VCC: "5V", GND: "GND", SCL: "SCL", SDA: "SDA" }, { model: "SHT31" }]]);
  ["DHT.h", "BH1750.h", "Adafruit_AHTX0.h", "Adafruit_SHT31.h"].forEach(h => assert.ok(r.code.includes(`#include <${h}>`), h));
  assert.ok(r.has(/DHT dht\(DHT_PIN, DHT22\);/) && r.has(/dht\.readHumidity\(\)/) && r.has(/BH1750::CONTINUOUS_HIGH_RES_MODE, 0x5C/) && r.has(/aht\.getEvent\(&humidity2?, &temp\);/) && r.has(/sht\.begin\(0x44\)/), r.code);
});

test("gas and soil modules: DO read as LOW = gas / wet, AO with analogRead()", () => {
  const r = go("uno", { D4: "gd", A0: "ga", D5: "sd", A1: "sa" }, [["DA1", "envmod", { VCC: "5V", GND: "GND", DO: "gd", AO: "ga" }, { model: "MQ-2" }],
    ["DA2", "envmod", { VCC: "5V", GND: "GND", DO: "sd", AO: "sa" }, { model: "SOIL" }]]);
  assert.ok(r.has(/bool gas = digitalRead\(GAS_DO\) == LOW;/) && r.has(/int level = analogRead\(GAS_AO\);/) && r.has(/bool wet = digitalRead\(SOIL_DO\) == LOW;/) && r.has(/int moisture = analogRead\(SOIL_AO\);/), r.code);
});

test("an MCP3008 on the hardware SPI: begin(CS) and a reading of each wired input", () => {
  const r = go("uno", { D13: "SCK", D11: "MOSI", D12: "MISO", D10: "CS" }, [["DD1", "chip", { VDD: "5V", VREF: "5V", DGND: "GND", AGND: "GND", CLK: "SCK", DIN: "MOSI", DOUT: "MISO", CS: "CS", CH0: "a0", CH5: "a5" }, { model: "MCP3008" }]]);
  assert.ok(r.code.includes("#include <Adafruit_MCP3008.h>") && r.has(/adc\.begin\(ADC_CS\)/) && r.has(/readADC\(0\)/) && r.has(/readADC\(5\)/), r.code);
});

test("a TM1637 display: TM1637Display on its CLK and DIO, the brightness set, a number shown", () => {
  const r = go("uno", { D2: "ck", D3: "io" }, [["HG1", "lcd", { VCC: "5V", GND: "GND", CLK: "ck", DIO: "io" }, { model: "TM1637-4" }, { kind: "led", ctl: "tm1637", w: 4, h: 1 }]]);
  assert.ok(r.code.includes("#include <TM1637Display.h>") && r.has(/TM1637Display display\(TM_CLK, TM_DIO\);/) && r.has(/display\.setBrightness\(7\);/) && r.has(/showNumberDec\(0\)/), r.code);
});

test("WS2812B pixels: Adafruit_NeoPixel with the part's count on its DIN pin, begin and show", () => {
  const r = go("uno", { D6: "din" }, [["HL1", "lcd", { VCC: "5V", GND: "GND", DIN: "din" }, { model: "WS2812B-R16" }, { kind: "rgb", ctl: "ws2812", n: 16, w: 16, h: 1 }]]);
  assert.ok(r.code.includes("#include <Adafruit_NeoPixel.h>") && r.has(/Adafruit_NeoPixel strip\(16, LED_PIN, NEO_GRB \+ NEO_KHZ800\);/) && r.has(/strip\.begin\(\);/) && r.has(/strip\.show\(\);/), r.code);
});

test("RF synthesisers: the Si5351A with Etherkit's library, the AD9850 with F4GOJ's, the ADF4351's six registers over SPI", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL", D13: "SCK", D11: "MOSI", D10: "le", D2: "wc", D3: "fq", D4: "da", D5: "rs" }, [
    ["U1", "chip", { SDA: "SDA", SCL: "SCL", VIN: "5V", GND: "GND" }, { model: "SI5351" }],
    ["U2", "chip", { W_CLK: "wc", FQ_UD: "fq", DATA: "da", RESET: "rs", VCC: "5V", GND: "GND" }, { model: "AD9850" }],
    ["U3", "chip", { CLK: "SCK", DATA: "MOSI", LE: "le", VCC: "5V", GND: "GND" }, { model: "ADF4351" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
  assert.ok(r.has(/#include <si5351\.h>/) && r.has(/si5351\.init\(SI5351_CRYSTAL_LOAD_8PF, 0, 0\);/) && r.has(/si5351\.set_freq\(1000000000ULL, SI5351_CLK0\);/));
  assert.ok(r.has(/#include <AD9850\.h>/) && r.has(/DDS\.begin\(DDS_W_CLK, DDS_FQ_UD, DDS_DATA, DDS_RESET\);/));
  assert.ok(r.has(/const int LE = 10;/) && r.has(/adfWrite\(0x580005UL\);/) && r.has(/adfWrite\(0x400000UL\);/), "R5 first, R0 last: INT 128 for 100 MHz from 25 MHz");
});

test("FM radios: the TEA5767 with TEA5767Radio, the RDA5807M with PU2CLR's library, tuned to the part's first station", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL" }, [
    ["U1", "chip", { SDA: "SDA", SCL: "SCL", VCC: "5V", GND: "GND" }, { model: "TEA5767", stations: "101.7/1000" }],
    ["U2", "chip", { SDA: "SDA", SCL: "SCL", VCC: "3V3", GND: "GND" }, { model: "RDA5807M" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
  assert.ok(r.has(/#include <TEA5767Radio\.h>/) && r.has(/TEA5767Radio radio;/) && r.has(/radio\.setFrequency\(101\.7\);/), r.code);
  assert.ok(r.has(/#include <RDA5807\.h>/) && r.has(/rx\.setup\(\);/) && r.has(/rx\.setFrequency\(8830\);/), r.code);
});

test("an Si4735: PU2CLR's library, reset on its RST pin, FM at the part's first station", () => {
  const r = go("uno", { A4: "SDA", A5: "SCL", D12: "rst" }, [["U1", "chip", { SDA: "SDA", SCL: "SCL", RST: "rst", VCC: "3V3", GND: "GND" }, { model: "SI4735", stations: "101.7/1000" }]]);
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
  assert.ok(r.has(/#include <SI4735\.h>/) && r.has(/const int SI4735_RESET = 12;/) && r.has(/rx\.setup\(SI4735_RESET, 0\);/) && r.has(/rx\.setFM\(8400, 10800, 10170, 10\);/), r.code);
});
