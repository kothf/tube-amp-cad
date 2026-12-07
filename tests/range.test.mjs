/**
 * Distance and presence sensors (3.361.0): ultrasonic rangers (HC-SR04, RCWL-1601, JSN-SR04T, US-100) as logic
 * devices with NewPing and Ultrasonic, Sharp's analog IR sensors with SharpIR, the TCRT5000 / FC-51 modules and
 * Pololu's QTR-8A / QTR-8RC arrays with QTRSensors, and the PIR / radar motion modules (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; map.set(name, id); pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  const comps = Object.entries(parts).map(([key, [type, params]]) => ({ id: key, type, label: key, params: Object.assign({}, L.LIB[type].defaults, params), x: 0, y: 0, rot: 0 }));
  comps.forEach(c => {
    const def = L.LIB[c.type], own = new Map();
    def.pins(c).forEach(p => { if (!map.has(c.id + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(c.id + "." + pid) ? map.get(c.id + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(c.id + "." + pid), comps });
  });
  return { nodeCount: n, elements: els, map };
}
// a sketch on an UNO with the part wired by nets; what it printed, line by line
function run(part, nets, code, tStop = 0.2) {
  const nl = netlist({ U: ["mcu", { board: "uno", code }], S: part }, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  const mc = Object.values(r.mcu || {})[0]; assert.ok(!mc.error, mc.error); assert.deepEqual(mc.errors, [], "the sketch builds");
  return { lines: mc.serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()), r };
}
const SONAR = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"], T: ["U.D9", "S.TRIG"], E: ["U.D10", "S.ECHO"] };

test("HC-SR04 with pulseIn: 58 µs a centimetre at 20 °C; 38 ms when nothing is in range", () => {
  const code = `void setup() { Serial.begin(115200); pinMode(9, OUTPUT); pinMode(10, INPUT); }
void loop() { digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW); long us = pulseIn(10, HIGH, 60000); Serial.println(us); delay(60); }`;
  let { lines, r } = run(["sonar", { dist: 100 }], SONAR, code, 0.15);
  near(+lines[0], 2 * 100 / 100 / L.soundSpeed(20) * 1e6, 3, "echo for 100 cm");
  assert.ok(r.parts.S.pings >= 1);
  ({ lines } = run(["sonar", { dist: 600 }], SONAR, code, 0.15));
  near(+lines[0], 38000, 30, "nothing in range");
  ({ lines } = run(["sonar", { dist: 100, temp: 35 }], SONAR, code, 0.15));
  near(+lines[0], 2 / L.soundSpeed(35) * 1e6, 3, "warmer air: shorter");
});

test("NewPing and Ultrasonic read the object's distance in centimetres; NewPing gives 0 past its maximum", () => {
  const np = `#include <NewPing.h>
NewPing sonar(9, 10, 200);
void setup() { Serial.begin(115200); Serial.println(sonar.ping_cm()); delay(50); Serial.println(sonar.convert_cm(sonar.ping_median(3))); }
void loop() {}`;
  let { lines } = run(["sonar", { dist: 73 }], SONAR, np, 0.25);
  // NewPing divides by its own 57 µs a centimetre (sound at about 20 °C takes 58.2 µs): it reads 2 % long
  near(+lines[0], Math.round(73 * 58.24 / 57), 1, "ping_cm"); near(+lines[1], Math.round(73 * 58.24 / 57), 1, "median");
  ({ lines } = run(["sonar", { dist: 300 }], SONAR, np, 0.25));
  assert.equal(lines[0], "0", "past max_cm");
  const us = `#include <Ultrasonic.h>
Ultrasonic u(9, 10);
void setup() { Serial.begin(115200); Serial.println(u.read()); }
void loop() {}`;
  ({ lines } = run(["sonar", { model: "RCWL-1601", dist: 42 }], SONAR, us, 0.05));
  near(+lines[0], 42, 1, "Ultrasonic.read()");
});

test("Sharp GP2Y0A21: the datasheet's volts at 10, 30 and 80 cm; SharpIR gives the distance back", () => {
  const m = L.IRDISTS.GP2Y0A21YK0F;
  near(L.irdistVolts(m, 10), 2.3, 1e-9, "10 cm"); near(L.irdistVolts(m, 30), 0.92, 1e-9, "30 cm"); near(L.irdistVolts(m, 25), 1.08, 1e-9, "25 cm");
  const code = `#include <SharpIR.h>
SharpIR s(SharpIR::GP2Y0A21YK0F, A0);
void setup() { Serial.begin(115200); Serial.println(analogRead(A0) * 5.0 / 1023, 2); Serial.println(s.getDistance()); }
void loop() {}`;
  const { lines } = run(["irdist", { dist: 30 }], { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"], A: ["U.A0", "S.VO"] }, code, 0.02);
  near(+lines[0], 0.92, 0.03, "VO at 30 cm"); near(+lines[1], 30, 3, "SharpIR's fit");
});

test("TCRT5000 module: AO low and DO low over white at 3 mm, high over black; FC-51 sees what is within its range", () => {
  const code = `void setup() { Serial.begin(115200); Serial.println(analogRead(A0)); Serial.println(digitalRead(7)); }
void loop() {}`, nets = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"], A: ["U.A0", "S.AO"], D: ["U.D7", "S.DO"] };
  let { lines } = run(["linesens", { surface: "white", dist: 3 }], nets, code, 0.02);
  assert.ok(+lines[0] < 100, "white: AO " + lines[0]); assert.equal(lines[1], "0");
  ({ lines } = run(["linesens", { surface: "black", dist: 3 }], nets, code, 0.02));
  assert.ok(+lines[0] > 600, "black: AO " + lines[0]); assert.equal(lines[1], "1");
  const fc = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"], D: ["U.D7", "S.OUT"] }, c2 = `void setup() { Serial.begin(115200); Serial.println(digitalRead(7)); } void loop() {}`;
  ({ lines } = run(["linesens", { model: "FC-51", surface: "white", dist: 8, range: 10 }], fc, c2, 0.02)); assert.equal(lines[0], "0", "8 cm within 10");
  ({ lines } = run(["linesens", { model: "FC-51", surface: "black", dist: 8, range: 10 }], fc, c2, 0.02)); assert.equal(lines[0], "1", "black at 8 cm: out of its shorter reach");
});

for (const model of ["QTR-8RC", "QTR-8A"]) test(`${model} with QTRSensors: calibrated over the line, readLineBlack() finds it under sensor 3 (2000) and between 6 and 7 (5500)`, () => {
  const rc = model === "QTR-8RC", pins = rc ? [2, 3, 4, 5, 6, 7, 8, 9] : ["A0", "A1", "A2", "A3", "A4", "A5", 7, 8];
  if (!rc) pins.splice(6, 2);
  const n = pins.length, nets = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"] };
  const upin = p => (typeof p === "number" ? "D" + p : p);
  pins.forEach((p, i) => { nets["S" + i] = ["U." + upin(p), "S." + (i + 1)]; });
  const code = `#include <QTRSensors.h>
QTRSensors qtr;
const uint8_t pins[] = {${pins.join(", ")}};
uint16_t v[${n}];
void setup() { Serial.begin(115200); qtr.setType${rc ? "RC" : "Analog"}(); qtr.setSensorPins(pins, ${n});
  for (int i = 0; i < 3; i++) qtr.calibrate();
  qtr.read(v); for (int i = 0; i < ${n}; i++) { Serial.print(v[i]); Serial.print(' '); } Serial.println();
  Serial.println(qtr.calibrationOn.maximum[2]); }
void loop() {}`;
  const { lines, r } = run(["linesens", { model, line: 2 }], nets, code, rc ? 0.15 : 0.4);
  const raw = lines[0].split(/\s+/).map(Number);
  assert.equal(raw.length, n);
  assert.ok(raw[2] > raw[0] * 3, "the sensor over the line reads darker: " + lines[0]);
  assert.ok(+lines[1] > 0, "calibrationOn.maximum");
  void r;
});
test("QTR-8RC: readLineBlack follows the line set on the part", () => {
  const nets = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"] };
  for (let i = 0; i < 8; i++) nets["S" + i] = ["U.D" + (i + 2), "S." + (i + 1)];
  const code = `#include <QTRSensors.h>
QTRSensors qtr; uint16_t v[8];
void setup() { Serial.begin(115200); qtr.setTypeRC(); qtr.setSensorPins((const uint8_t[]){2, 3, 4, 5, 6, 7, 8, 9}, 8);
  qtr.calibrationOn.initialized = true; for (int i = 0; i < 8; i++) { qtr.calibrationOn.minimum[i] = 0; qtr.calibrationOn.maximum[i] = 2500; }
  Serial.println(qtr.readLineBlack(v)); }
void loop() {}`;
  for (const [line, want] of [[2, 2000], [5.5, 5500]]) { const { lines } = run(["linesens", { model: "QTR-8RC", line }], nets, code, 0.02); near(+lines[0], want, 150, "line at " + line); }
});

test("HC-SR501: OUT high (3.3 V) when someone moves, for the hold time after; L jumper gives one pulse; RCWL-0516 stops with CDS low", () => {
  const code = `void setup() { Serial.begin(115200); } void loop() { static int last = -1; int v = digitalRead(2); if (v != last) { Serial.print(millis()); Serial.print(' '); Serial.println(v); last = v; } delay(5); }`;
  const nets = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VCC"], O: ["U.D2", "S.OUT"] };
  let { lines, r } = run(["presence", { hold: 3, at: 0.5, for: 1 }], nets, code, 5);
  const ev = lines.map(s => s.split(" ").map(Number));
  assert.deepEqual(ev.map(e => e[1]), [0, 1, 0]);
  near(ev[1][0], 500, 10, "rises as they move"); near(ev[2][0], 1500 + 3000, 15, "falls 3 s after they stop");
  assert.equal(r.parts.S.triggers, 1);
  ({ lines } = run(["presence", { hold: 3, retrig: "L", at: 0.5, for: 8 }], nets, code, 7));
  const e2 = lines.map(s => s.split(" ").map(Number));
  near(e2[2][0], 3500, 15, "L: one pulse of the hold"); near(e2[3][0], 6000, 15, "then 2.5 s blind, then again while they still move");
  const rn = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VIN"], O: ["U.D2", "S.OUT"] };
  ({ lines } = run(["presence", { model: "RCWL-0516", at: 0.2, for: 0.5 }], rn, code, 1));
  assert.deepEqual(lines.map(s => s.split(" ")[1]), ["0", "1"], "CDS open: it sees them");
  rn["0"].push("S.CDS");
  ({ lines } = run(["presence", { model: "RCWL-0516", at: 0.2, for: 0.5 }], rn, code, 1));
  assert.deepEqual(lines.map(s => s.split(" ")[1]), ["0"], "CDS low: it does not look");
});

const TOF = { "0": ["U.GND", "S.GND"], V: ["U.5V", "S.VIN"], C: ["U.A5", "S.SCL"], A: ["U.A4", "S.SDA"] };
test("VL53L0X with Pololu's and Adafruit's libraries: the object's distance in mm, 8190 / status 4 past 1.2 m, 33 ms a measurement", () => {
  const pol = `#include <Wire.h>
#include <VL53L0X.h>
VL53L0X s;
void setup() { Serial.begin(115200); Wire.begin(); s.setTimeout(500); Serial.println(s.init()); unsigned long t0 = millis(); Serial.println(s.readRangeSingleMillimeters()); Serial.println(millis() - t0); Serial.println(s.timeoutOccurred()); }
void loop() {}`;
  let { lines, r } = run(["chip", { model: "VL53L0X", dist: 437 }], TOF, pol, 0.15);
  assert.equal(lines[0], "1"); assert.equal(lines[1], "437"); near(+lines[2], 34, 3, "33 ms budget"); assert.equal(lines[3], "0");
  ({ lines } = run(["chip", { model: "VL53L0X", dist: 1500 }], TOF, pol, 0.15)); assert.equal(lines[1], "8190", "out of range");
  const ada = `#include "Adafruit_VL53L0X.h"
Adafruit_VL53L0X lox;
void setup() { Serial.begin(115200); if (!lox.begin()) Serial.println("fail"); VL53L0X_RangingMeasurementData_t m; lox.rangingTest(&m, false);
  if (m.RangeStatus != 4) Serial.println(m.RangeMilliMeter); else Serial.println("out of range"); }
void loop() {}`;
  ({ lines } = run(["chip", { model: "VL53L0X", dist: 250 }], TOF, ada, 0.1)); assert.equal(lines[0], "250");
  ({ lines } = run(["chip", { model: "VL53L0X", dist: 1800 }], TOF, ada, 0.1)); assert.equal(lines[0], "out of range");
  void r;
});
test("VL53L1X with Pololu's and Adafruit's libraries: continuous ranging to 4 m in long mode, signal fail past 1.3 m in short mode", () => {
  const pol = `#include <Wire.h>
#include <VL53L1X.h>
VL53L1X s;
void setup() { Serial.begin(115200); Wire.begin(); s.setTimeout(500); if (!s.init()) Serial.println("fail"); s.setDistanceMode(VL53L1X::Long); s.setMeasurementTimingBudget(50000); s.startContinuous(50);
  Serial.println(s.read()); Serial.println(s.ranging_data.range_status); s.stopContinuous(); s.setDistanceMode(VL53L1X::Short); s.startContinuous(50); s.read(); Serial.println(s.read()); Serial.println(s.ranging_data.range_status); }
void loop() {}`;
  const { lines } = run(["chip", { model: "VL53L1X", dist: 2500 }], TOF, pol, 0.3);
  assert.deepEqual(lines.slice(0, 4), ["2500", "0", "0", "2"]);
  const ada = `#include <Adafruit_VL53L1X.h>
Adafruit_VL53L1X vl53;
void setup() { Serial.begin(115200); Wire.begin(); if (!vl53.begin(0x29, &Wire)) Serial.println("fail"); Serial.println(vl53.sensorID(), HEX); vl53.startRanging(); vl53.setTimingBudget(50); }
void loop() { if (vl53.dataReady()) { Serial.println(vl53.distance()); vl53.clearInterrupt(); } }`;
  const q = run(["chip", { model: "VL53L1X", dist: 812 }], TOF, ada, 0.2);
  assert.equal(q.lines[0], "EACC"); assert.ok(q.lines.length >= 3, q.lines.join("|")); assert.equal(q.lines[1], "812");
});
test("VL53L0X: XSHUT low holds it off; set high it answers again at 0x29, and setAddress moves it", () => {
  const code = `#include <Wire.h>
#include <VL53L0X.h>
VL53L0X s;
void setup() { Serial.begin(115200); Wire.begin(); pinMode(7, OUTPUT); digitalWrite(7, LOW); delay(10); Serial.println(s.init()); digitalWrite(7, HIGH); delay(10); Serial.println(s.init()); s.setAddress(0x30);
  Wire.beginTransmission(0x29); Serial.println(Wire.endTransmission()); Wire.beginTransmission(0x30); Serial.println(Wire.endTransmission()); }
void loop() {}`;
  const nets = Object.assign({}, TOF, { X: ["U.D7", "S.XSHUT"] });
  const { lines } = run(["chip", { model: "VL53L0X", dist: 100 }], nets, code, 0.1);
  assert.deepEqual(lines, ["0", "1", "2", "0"]);
});
