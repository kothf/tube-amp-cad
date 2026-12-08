/**
 * Chips a sketch talks to over a bus (sim-chips.js, mcu-libs.js): each driven from an Arduino sketch through
 * the real libraries' transfers (OneWire and DallasTemperature bit by bit on one wire, Wire with read-back, SPI),
 * what the chip then does to the circuit measured in the transient and in the AC analysis, and what it
 * notices on its pins (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, CH = globalThis.TubeChips, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// parts { key: [type, params] }, nets { name: ["key.pin", …] } ("0" is ground); a pin left out gets a node of its own
function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  Object.entries(parts).forEach(([key, [type, params]]) => {
    const def = L.LIB[type], c = { id: key, type, label: key, params: Object.assign({}, def.defaults, params), x: 0, y: 0, rot: 0 }, own = new Map();
    def.pins(c).forEach(p => { if (!map.has(key + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(key + "." + pid) ? map.get(key + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(key + "." + pid) });
  });
  return { nodeCount: n, elements: els, map };
}
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  r.v = name => r.nodes[nl.map.get(name)];
  r.at = (name, t) => r.v(name)[r.t.findIndex(q => q >= t)];
  r.end = name => { const y = r.v(name); return y[y.length - 1]; };
  r.rms = (name, t0) => { const y = r.v(name); let m = 0, n = 0, s = 0; for (let i = 0; i < y.length; i++) if (r.t[i] >= t0) { m += y[i]; n++; } m /= n; for (let i = 0; i < y.length; i++) if (r.t[i] >= t0) s += (y[i] - m) ** 2; return Math.sqrt(s / n); };
  r.out = Object.values(r.mcu)[0].serial.map(x => x.s).join("").trim().split(/\s+/);
  return r;
}
const uno = code => ["mcu", { board: "uno", code }], esp = code => ["mcu", { board: "esp32", code }];
const res = r => ["resistor", { r }], cap = c => ["capacitor", { c }];
const DALLAS = body => `#include <OneWire.h>\n#include <DallasTemperature.h>\nOneWire bus(2); DallasTemperature sensors(&bus);\nvoid setup() { Serial.begin(9600); ${body} }\nvoid loop() {}`;
const ONE = { "0": ["U.GND", "T.GND"], V5: ["U.5V", "T.VDD", "RP.1"], DQ: ["U.D2", "T.DQ", "RP.2"] };

test("DS18B20: DallasTemperature finds it and reads the temperature set, at each resolution", () => {
  const r = run({ U: uno(DALLAS("sensors.begin(); Serial.println(sensors.getDeviceCount()); sensors.requestTemperatures(); Serial.println(sensors.getTempCByIndex(0), 4); sensors.setResolution(9); sensors.requestTemperatures(); Serial.println(sensors.getTempCByIndex(0), 4); Serial.println(millis());")), T: ["chip", { model: "DS18B20", temp: 21.3 }], RP: res(4700) }, ONE, 1.1);
  assert.equal(r.out[0], "1");
  assert.equal(r.out[1], "21.3125");           // 12 bits: 1/16 °C
  assert.equal(r.out[2], "21.5000");           // 9 bits: 1/2 °C
  near(+r.out[3], 750 + 94, 60, "a 12-bit conversion takes 750 ms, a 9-bit one 94 ms");
  assert.deepEqual(r.disp.T.warnings, []);
  assert.equal(r.disp.T.final.converted, 2);
});

test("DS18B20: below zero, and two sensors on one pin told apart by their codes", () => {
  const r = run({ U: uno(DALLAS("sensors.begin(); Serial.println(sensors.getDeviceCount()); sensors.requestTemperatures(); DeviceAddress a, b; sensors.getAddress(a, 0); sensors.getAddress(b, 1); Serial.println(a[0], HEX); Serial.println(sensors.validAddress(a)); Serial.println(sensors.getTempC(a) + sensors.getTempC(b), 2); float lo = min(sensors.getTempC(a), sensors.getTempC(b)); Serial.println(lo, 2);")),
    T: ["chip", { model: "DS18B20", temp: 40 }], T2: ["chip", { model: "DS18B20", temp: -10.25 }], RP: res(4700) }, { "0": ["U.GND", "T.GND", "T2.GND"], V5: ["U.5V", "T.VDD", "T2.VDD", "RP.1"], DQ: ["U.D2", "T.DQ", "T2.DQ", "RP.2"] }, 1);
  assert.deepEqual(r.out, ["2", "28", "1", "29.75", "-10.25"]);
});

test("DS18B20: no pull-up, or read before a conversion: what the real one gives", () => {
  const a = run({ U: uno(DALLAS("sensors.begin(); sensors.requestTemperatures(); Serial.println(sensors.getTempCByIndex(0), 1);")), T: ["chip", { model: "DS18B20" }] }, { "0": ["U.GND", "T.GND"], V5: ["U.5V", "T.VDD"], DQ: ["U.D2", "T.DQ"] }, 1);
  assert.equal(a.out[0], "-127.0");
  assert.match(Object.values(a.mcu)[0].warnings.join(" "), /pull-up of 4\.7 kΩ/);
  const b = run({ U: uno(DALLAS("sensors.begin(); sensors.setWaitForConversion(false); sensors.requestTemperatures(); Serial.println(sensors.getTempCByIndex(0), 1); delay(800); Serial.println(sensors.getTempCByIndex(0), 1);")), T: ["chip", { model: "DS18B20", temp: 30 }], RP: res(4700) }, ONE, 1);
  assert.deepEqual(b.out, ["85.0", "30.0"]);
});

test("DS18B20 on an ESP32 at 3.3 V", () => {
  const r = run({ U: esp(DALLAS("sensors.begin(); sensors.requestTemperatures(); Serial.println(sensors.getTempCByIndex(0), 2);").replace("bus(2)", "bus(4)")), T: ["chip", { model: "DS18B20", temp: 55.5 }], RP: res(4700) }, { "0": ["U.GND", "T.GND"], V3: ["U.3V3", "T.VDD", "RP.1"], DQ: ["U.IO4", "T.DQ", "RP.2"] }, 1);
  assert.equal(r.out[0], "55.50");
});

const I2C = (chip, more) => Object.assign({ "0": ["U.GND", "D.GND"].concat(more.gnd || []), V5: ["U.5V", "D." + chip].concat(more.v5 || []), SDA: ["U.A4", "D.SDA"], SCL: ["U.A5", "D.SCL"] }, more.nets);

test("MCP4725: the output is the supply times code / 4096, at the address the module has", () => {
  const code = ad => `#include <Wire.h>\n#include <Adafruit_MCP4725.h>\nAdafruit_MCP4725 dac;\nvoid setup() { Serial.begin(9600); Serial.println(dac.begin(${ad})); dac.setVoltage(1024, false); delay(20); dac.setVoltage(3072, false); }\nvoid loop() {}`;
  const r = run({ U: uno(code("0x60")), D: ["chip", { model: "MCP4725" }], RL: res(10000) }, I2C("VDD", { gnd: ["RL.2"], nets: { OUT: ["D.OUT", "RL.1"] } }), 0.06);
  const vdd = r.end("D.VDD");
  assert.equal(r.out[0], "1");
  near(r.at("D.OUT", 0.015), vdd / 4, 2e-3, "a quarter of the supply");
  near(r.end("D.OUT"), vdd * 0.75, 2e-3, "three quarters");
  assert.equal(r.disp.D.final.code, 3072);
  // A0 high: one up; the library's default 0x62 is not this module's address
  const hi = run({ U: uno(code("0x61")), D: ["chip", { model: "MCP4725" }] }, I2C("VDD", { v5: ["D.A0"], nets: {} }), 0.06);
  assert.equal(hi.out[0], "1");
  const no = run({ U: uno(code("")), D: ["chip", { model: "MCP4725" }] }, I2C("VDD", { nets: {} }), 0.06);
  assert.equal(no.out[0], "0");
  assert.match(no.disp.D.warnings.join(" "), /talks to 0x62, but this chip answers at 0x60/);
});

test("ADS1115: single-ended and differential readings at the gain set, full scale said", () => {
  const r = run({ U: uno(`#include <Adafruit_ADS1X15.h>\nAdafruit_ADS1115 ads;\nvoid setup() { Serial.begin(9600); Serial.println(ads.begin()); ads.setGain(GAIN_ONE); int16_t a = ads.readADC_SingleEnded(0); Serial.println(a); Serial.println(ads.computeVolts(a), 4); Serial.println(ads.readADC_Differential_0_1()); ads.setGain(GAIN_SIXTEEN); Serial.println(ads.readADC_SingleEnded(1)); }\nvoid loop() {}`),
    D: ["chip", { model: "ADS1115" }], R1: res(10000), R2: res(10000), R3: res(30000), R4: res(10000) },
  I2C("VDD", { gnd: ["R2.2", "R4.2", "D.ADDR"], v5: ["R1.1", "R3.1"], nets: { A: ["D.A0", "R1.2", "R2.1"], B: ["D.A1", "R3.2", "R4.1"] } }), 0.2);
  const va = r.end("D.A0"), vb = r.end("D.A1");
  assert.equal(r.out[0], "1");
  near(+r.out[1], va / 4.096 * 32768, 2, "A0 at ±4.096 V");
  near(+r.out[2], va, 2e-4, "computeVolts");
  near(+r.out[3], (va - vb) / 4.096 * 32768, 2, "A0 − A1");
  assert.equal(r.out[4], "32767");
  assert.match(r.disp.D.warnings.join(" "), /over the ±0\.256 V range/);
  // ADDR to the supply: 0x49
  const a49 = run({ U: uno("#include <Adafruit_ADS1X15.h>\nAdafruit_ADS1115 ads;\nvoid setup() { Serial.begin(9600); Serial.println(ads.begin(0x49)); Serial.println(ads.begin(0x48)); }\nvoid loop() {}"), D: ["chip", { model: "ADS1115" }] }, I2C("VDD", { v5: ["D.ADDR"], nets: {} }), 0.05);
  assert.deepEqual(a49.out, ["1", "0"]);
});

test("INA219: bus voltage, shunt drop, current and power of a load", () => {
  const r = run({ U: uno("#include <Adafruit_INA219.h>\nAdafruit_INA219 ina;\nvoid setup() { Serial.begin(9600); Serial.println(ina.begin()); Serial.println(ina.getBusVoltage_V(), 3); Serial.println(ina.getShuntVoltage_mV(), 2); Serial.println(ina.getCurrent_mA(), 1); Serial.println(ina.getPower_mW(), 0); ina.setCalibration_32V_1A(); Serial.println(ina.getCurrent_mA(), 1); }\nvoid loop() {}"),
    D: ["chip", { model: "INA219" }], V: ["vdc", { v: 12 }], RL: res(24) }, I2C("VCC", { gnd: ["RL.2", "V.-"], nets: { P: ["V.+", "D.VIN+"], LD: ["D.VIN-", "RL.1"] } }), 0.1);
  const i = 12 / 24.1;
  assert.equal(r.out[0], "1");
  near(+r.out[1], 12 - i * 0.1, 0.004, "bus voltage at VIN−");
  near(+r.out[2], i * 100, 0.02, "shunt drop in mV");
  near(+r.out[3], i * 1000, 0.2, "current");
  near(+r.out[4], i * (12 - i * 0.1) * 1000, 25, "power (20 mW a step)");
  near(+r.out[5], i * 1000, 0.2, "the 1 A calibration gives the same current");
  near(r.end("D.VIN-"), 12 - i * 0.1, 1e-3, "the shunt is in the circuit");
});

test("PGA2311: the gain written over SPI on each channel, in the transient and in the AC analysis; MUTE", () => {
  const sk = (r, l) => `#include <SPI.h>\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); digitalWrite(10, LOW); SPI.transfer(${r}); SPI.transfer(${l}); digitalWrite(10, HIGH); }\nvoid loop() {}`;
  const parts = (r, l) => ({ U: uno(sk(r, l)), D: ["chip", { model: "PGA2311" }], G: ["siggen", { freq: 1000, amp: 0.1, rs: 50 }], VP: ["vdc", { v: 5 }], VN: ["vdc", { v: 5 }], RL: res(10000), RR: res(10000) });
  const nets = mute => ({ "0": ["U.GND", "D.DGND", "D.AGNDL", "D.AGNDR", "G.-", "VP.-", "VN.+", "RL.2", "RR.2"].concat(mute ? ["D.MUTE"] : []), V5: ["U.5V", "D.VD+"].concat(mute ? [] : ["D.MUTE"]), AP: ["VP.+", "D.VA+"], AN: ["VN.-", "D.VA-"], CS: ["U.D10", "D.CS"], CK: ["U.D13", "D.SCLK"], DI: ["U.D11", "D.SDI"], IN: ["G.+", "D.VINL", "D.VINR"], OL: ["D.VOUTL", "RL.1"], OR: ["D.VOUTR", "RR.1"] });
  const r = run(parts(192, 212), nets(false), 0.01), vin = r.rms("G.+", 0.004);
  near(r.rms("D.VOUTR", 0.004) / vin, 1, 0.005, "N = 192 is 0 dB");
  near(r.rms("D.VOUTL", 0.004) / vin, Math.pow(10, 10 / 20), 0.02, "N = 212 is +10 dB");
  assert.deepEqual(r.disp.D.final.dB, [0, 10]);
  assert.deepEqual(r.disp.D.warnings, []);
  // the operating point keeps what the sketch's setup wrote: the AC analysis sees the gain
  const nl = netlist(parts(192, 152), nets(false)), ac = E.acSweep(nl, { fStart: 1000, fStop: 1000, perDecade: 1, inputs: [{ id: "G", mag: 1 }] });
  assert.ok(ac.ok, ac.error);
  const mag = name => Math.hypot(ac.re[nl.map.get(name)][0], ac.im[nl.map.get(name)][0]);
  near(mag("D.VOUTL") / mag("D.VINL"), Math.pow(10, -20 / 20), 0.002, "N = 152 is −20 dB in the AC analysis");
  near(mag("D.VOUTR") / mag("D.VINR"), 1, 0.002, "0 dB in the AC analysis");
  // MUTE low: nothing comes out; a frame of 8 bits is said
  const m = run(parts(192, 192), nets(true), 0.01);
  assert.ok(m.rms("D.VOUTL", 0.004) < 1e-6);
  const bad = run(Object.assign(parts(0, 0), { U: uno("#include <SPI.h>\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); digitalWrite(10, LOW); SPI.transfer(200); digitalWrite(10, HIGH); }\nvoid loop() {}") }), nets(false), 0.01);
  assert.match(bad.disp.D.warnings.join(" "), /after 8 bits: the PGA2311 takes 16/);
});

test("PGA2320: the PGA2311's writes on ±15 V; inputs 12 kΩ; it swings to within 0.86 V of its supplies", () => {
  const sk = (r, l) => `#include <SPI.h>\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); digitalWrite(10, LOW); SPI.transfer(${r}); SPI.transfer(${l}); digitalWrite(10, HIGH); }\nvoid loop() {}`;
  const parts = (r, l, amp) => ({ U: uno(sk(r, l)), D: ["chip", { model: "PGA2320" }], G: ["siggen", { freq: 1000, amp, rs: 1200 }], VP: ["vdc", { v: 15 }], VN: ["vdc", { v: 15 }], RL: res(100000), RR: res(100000) });
  const nets = { "0": ["U.GND", "D.DGND", "D.AGNDL", "D.AGNDR", "G.-", "VP.-", "VN.+", "RL.2", "RR.2"], V5: ["U.5V", "D.VD+", "D.MUTE"], AP: ["VP.+", "D.VA+"], AN: ["VN.-", "D.VA-"], CS: ["U.D10", "D.CS"], CK: ["U.D13", "D.SCLK"], DI: ["U.D11", "D.SDI"], IN: ["G.+", "D.VINL"], OL: ["D.VOUTL", "RL.1"], OR: ["D.VOUTR", "RR.1"] };
  const r = run(parts(192, 202, 1), nets, 0.01);
  const t2 = run({ U: uno("void setup(){}\nvoid loop(){}"), G: ["siggen", { freq: 1000, amp: 1, rs: 1200 }], RX: res(12000) }, { "0": ["U.GND", "G.-", "RX.2"], IN: ["G.+", "RX.1"] }, 0.01);
  // the generator (1200 Ω) loaded by the input as by a 12 kΩ resistor
  near(r.rms("D.VINL", 0.004) / t2.rms("G.+", 0.004), 1, 0.015, "input resistance 12 kΩ");
  near(r.rms("D.VOUTL", 0.004) / r.rms("D.VINL", 0.004), Math.pow(10, 5 / 20), 0.02, "N = 202 is +5 dB");
  assert.deepEqual(r.disp.D.final.dB, [0, 5]);
  assert.deepEqual(r.disp.D.warnings, []);
  // about 6 V peak in, +11 dB: past 15 − 0.86 V it says so
  const big = run(parts(192, 214, 7.4), nets, 0.01);
  assert.match(big.disp.D.warnings.join(" "), /PGA2320 swings to within 0.86 V/);
});

test("PT2258: master and channel attenuation over I²C, the clear command and the pair rule", () => {
  const sk = body => `#include <Wire.h>\nvoid pt(byte a, byte b) { Wire.beginTransmission(0x44); Wire.write(a); Wire.write(b); Wire.endTransmission(); }\nvoid setup() { Wire.begin(); delay(250); ${body} }\nvoid loop() {}`;
  const parts = body => ({ U: uno(sk(body)), D: ["chip", { model: "PT2258" }], G: ["siggen", { freq: 1000, amp: 1, rs: 50 }], V9: ["vdc", { v: 9 }], C1: cap(10e-6), C2: cap(10e-6), C3: cap(1e-6), C4: cap(1e-6), CR: cap(10e-6), RL: res(47000), R2: res(47000), P1: res(4700), P2: res(4700) });
  const nets = { "0": ["U.GND", "D.GND", "D.DGND", "G.-", "V9.-", "RL.2", "R2.2", "D.CODE2", "CR.2"], V5: ["U.5V", "P1.1", "P2.1"], V9: ["V9.+", "D.VCC", "D.CODE1"], RF: ["D.REF", "CR.1"], SDA: ["U.A4", "D.SDA", "P1.2"], SCL: ["U.A5", "D.SCL", "P2.2"],
    IN: ["G.+", "C1.1", "C2.1"], I1: ["C1.2", "D.IN1"], I2: ["C2.2", "D.IN2"], O1: ["D.OUT1", "C3.1"], O2: ["D.OUT2", "C4.1"], L1: ["C3.2", "RL.1"], L2: ["C4.2", "R2.1"] };
  const r = run(parts("Wire.beginTransmission(0x44); Wire.write(0xC0); Wire.endTransmission(); pt(0xD0 | 2, 0xE0 | 0); pt(0x80 | 0, 0x90 | 6);"), nets, 0.5), vin = r.rms("G.+", 0.45), load = 47000 / 47600;
  near(r.rms("RL.1", 0.45) / vin, Math.pow(10, -26 / 20) * load, 0.002, "channel 1: 20 dB for all plus 6 dB of its own");
  near(r.rms("R2.1", 0.45) / vin, Math.pow(10, -20 / 20) * load, 0.003, "channel 2: the 20 dB for all");
  near(r.end("D.REF"), 4.5, 0.01, "REF is half the supply");
  near(r.end("D.OUT1") - r.at("D.OUT1", 0.4995), 0, 0.2, "the output rides on it");
  assert.deepEqual(r.disp.D.warnings, []);
  assert.deepEqual(r.disp.D.final.att, [26, 20, 20, 20, 20, 20]);
  // not cleared first, written too early, a tens code alone: each is said
  const q = run(Object.assign(parts(""), { U: uno("#include <Wire.h>\nvoid setup() { Wire.begin(); delay(50); Wire.beginTransmission(0x44); Wire.write(0xD0 | 3); Wire.endTransmission(); }\nvoid loop() {}") }), nets, 0.1).disp.D.warnings.join(" ");
  assert.match(q, /less than 200 ms after its supply came up/); assert.match(q, /before it has sent the clear command 0xC0/); assert.match(q, /10 dB code or its 1 dB code alone/);
});

test("MCP4131: the wiper where the sketch puts it, a real resistance in the circuit", () => {
  const r = run({ U: uno("#include <SPI.h>\nvoid w(byte a, byte b) { digitalWrite(10, LOW); SPI.transfer(a); SPI.transfer(b); digitalWrite(10, HIGH); }\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); delay(10); w(0, 32); delay(10); digitalWrite(10, LOW); SPI.transfer(0x04); digitalWrite(10, HIGH); delay(10); w(0, 0); delay(10); w(0, 128); }\nvoid loop() {}"),
    D: ["chip", { model: "MCP4131", r: "103" }] }, { "0": ["U.GND", "D.VSS", "D.P0B"], V5: ["U.5V", "D.VDD", "D.P0A"], CS: ["U.D10", "D.CS"], CK: ["U.D13", "D.SCK"], DI: ["U.D11", "D.SDI"], W: ["D.P0W"] }, 0.06);
  const vdd = r.end("D.VDD");
  near(r.at("D.P0W", 0.005), vdd / 2, 2e-3, "mid-scale at power-up");
  near(r.at("D.P0W", 0.015), vdd * 32 / 128, 2e-3, "step 32");
  near(r.at("D.P0W", 0.025), vdd * 33 / 128, 2e-3, "one step up");
  near(r.at("D.P0W", 0.035), 0, 2e-3, "step 0: at B");
  near(r.end("D.P0W"), vdd, 2e-3, "step 128: at A");
  assert.equal(r.disp.D.final.n, 128);
  // 5 kΩ type as a rheostat: W to B through the wiper's 75 Ω
  const rh = run({ U: uno("#include <SPI.h>\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); digitalWrite(10, LOW); SPI.transfer(0); SPI.transfer(64); digitalWrite(10, HIGH); }\nvoid loop() {}"), D: ["chip", { model: "MCP4131", r: "502" }], R1: res(2575) },
    { "0": ["U.GND", "D.VSS", "D.P0B"], V5: ["U.5V", "D.VDD", "R1.1"], CS: ["U.D10", "D.CS"], CK: ["U.D13", "D.SCK"], DI: ["U.D11", "D.SDI"], W: ["D.P0W", "R1.2"] }, 0.02);
  near(rh.end("D.P0W"), rh.end("D.VDD") / 2, 2e-3, "2.5 kΩ + 75 Ω against 2575 Ω");
});

test("the chips' ROM code and CRC, footprints and pin numbers", () => {
  assert.equal(CH.crc8([0x02, 0x1c, 0xb8, 0x01, 0x00, 0x00, 0x00]), 0xa2);   // Maxim's application note 27
  const rom = CH.romOf("DA1", 0x28);
  assert.equal(rom[0], 0x28); assert.equal(CH.crc8(rom.slice(0, 7)), rom[7]);
  for (const [id, m] of Object.entries(L.BUS_CHIPS)) {
    const c = { type: "chip", params: { model: id } }, pins = L.LIB.chip.pins(c).map(p => p.id), nums = L.LIB.chip.pinNumbers(c), f = B.footprint(m.fp);
    assert.ok(f, `${id}: the footprint ${m.fp} exists`);
    assert.deepEqual(pins.slice().sort(), Object.keys(nums).sort(), `${id}: every pin has its number`);
    assert.equal(new Set([...Object.values(nums).flatMap(v => String(v).split(",")), ...(m.nc || []).map(String)]).size, f.pads.length, `${id}: as many numbers as ${m.fp} has pads`);
    assert.deepEqual(pins.slice().sort(), CH.MODELS[id].pins.slice().sort(), `${id}: the drawing and the model have the same pins`);
    pins.forEach(p => { const q = L.LIB.chip.pins(c).find(x => x.id === p); assert.ok(q.x % 10 === 0 && q.y % 10 === 0, `${id}.${p} sits on the grid`); });
  }
});

test("SPI on a Leonardo: the sketch is told where its SPI pins are; the Micro has them", () => {
  const sk = "#include <SPI.h>\nvoid setup() { Serial.begin(9600); pinMode(10, OUTPUT); SPI.begin(); digitalWrite(10, LOW); SPI.transfer(0); SPI.transfer(64); digitalWrite(10, HIGH); Serial.println(1); }\nvoid loop() {}";
  const leo = E.transient(netlist({ U: ["mcu", { board: "leonardo", code: sk }] }, { "0": ["U.GND"] }), { tStop: 0.01 });
  assert.match(String((Object.values(leo.mcu)[0].error || {}).msg), /only on the Leonardo's ICSP header/);
  const r = run({ U: ["mcu", { board: "micro", code: sk }], D: ["chip", { model: "MCP4131" }] }, { "0": ["U.GND", "D.VSS", "D.P0B"], V5: ["U.5V", "D.VDD", "D.P0A"], CS: ["U.D10", "D.CS"], CK: ["U.SCK", "D.SCK"], DI: ["U.MOSI", "D.SDI"] }, 0.01);
  assert.equal(r.out[0], "1");
  assert.equal(r.disp.D.final.n, 64);
});
