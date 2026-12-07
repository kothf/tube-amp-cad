/**
 * Environment sensors (3.379.0): DHT11/DHT22 on their one data line with the Adafruit DHT library, the BH1750 light
 * sensor, the AHT20 and SHT31 temperature and humidity sensors on I²C with their usual libraries.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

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
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error && (m.error.msg || m.error)); assert.deepEqual(m.errors, [], "the sketch builds"); });
  const mc = Object.values(r.mcu || {})[0];
  r.lines = mc ? mc.serial.filter(x => !x.port).map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()) : [];
  return r;
}
const ds31 = { "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], SDA: ["U.A4", "X.SDA"], SCL: ["U.A5", "X.SCL"], Q: ["X.SQW", "U.D2"] };


const dhtNets = { "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], D: ["U.D2", "X.DATA"] };
const dhtCode = type => `#include <DHT.h>
DHT dht(2, ${type});
void setup() {
  Serial.begin(115200);
  dht.begin();
  Serial.println(isnan(dht.readTemperature()) ? "nan" : "val");
  delay(2100);
  float h = dht.readHumidity(), t = dht.readTemperature();
  Serial.println(h, 1); Serial.println(t, 1);
  Serial.println(dht.readTemperature(true), 1);
  Serial.println(dht.computeHeatIndex(t, h, false), 1);
}
void loop() {}`;

test("DHT22: start pulse, 40 bits, humidity and temperature in tenths; silent in the first second", () => {
  const r = run({ U: ["mcu", { board: "uno", code: dhtCode("DHT22") }], X: ["chip", { model: "DHT22", temp: -12.3, hum: 64.5 }] }, dhtNets, 2.3);
  assert.deepEqual(r.lines, ["nan", "64.5", "-12.3", "9.9", "-15.8"], r.lines.join(" | "));
});
test("DHT11: whole-percent humidity, temperature with its tenths", () => {
  const r = run({ U: ["mcu", { board: "uno", code: dhtCode("DHT11") }], X: ["chip", { model: "DHT11", temp: 23.4, hum: 41.6 }] }, dhtNets, 2.3);
  assert.deepEqual(r.lines.slice(1, 3), ["42.0", "23.4"], r.lines.join(" | "));
});

test("DHT22: a start pulse too short gets no answer; read() repeats the last result within 2 s", () => {
  const code = `#include <DHT.h>
DHT dht(2, DHT22);
void setup() {
  Serial.begin(115200);
  dht.begin();
  delay(1200);
  pinMode(2, OUTPUT); digitalWrite(2, LOW); delayMicroseconds(200); pinMode(2, INPUT_PULLUP);
  delay(5);
  Serial.println(dht.read());
  Serial.println(dht.read());
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "DHT22" }] }, dhtNets, 1.4);
  assert.deepEqual(r.lines, ["1", "1"], r.lines.join(" | "));
  const f = r.disp.X.final; assert.equal(f.reads, 1); assert.equal(f.short, 1);
});

const i2cNets = (extra = {}) => Object.assign({ "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], SDA: ["U.A4", "X.SDA"], SCL: ["U.A5", "X.SCL"] }, extra);
test("BH1750: continuous H, H2 and L modes; MTreg; address 0x5C with ADDR high", () => {
  const code = `#include <Wire.h>
#include <BH1750.h>
BH1750 lm;
void setup() {
  Serial.begin(115200);
  Wire.begin();
  Serial.println(lm.readLightLevel());
  Serial.println(lm.begin(BH1750::CONTINUOUS_HIGH_RES_MODE, 0x5C));
  delay(200);
  Serial.println(lm.readLightLevel(), 1);
  lm.configure(BH1750::CONTINUOUS_HIGH_RES_MODE_2); delay(200);
  Serial.println(lm.readLightLevel(), 1);
  lm.configure(BH1750::CONTINUOUS_LOW_RES_MODE); delay(30);
  Serial.println(lm.readLightLevel(), 1);
  lm.configure(BH1750::CONTINUOUS_HIGH_RES_MODE); lm.setMTreg(138); delay(300);
  Serial.println(lm.readLightLevel(), 1);
  Serial.println(lm.begin());
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "BH1750", lux: 321.7 }] }, i2cNets({ V: ["U.5V", "X.VCC", "X.ADDR"] }), 1.1);
  assert.deepEqual(r.lines, ["-2.00", "1", "321.7", "321.7", "320.0", "321.7", "0"], r.lines.join(" | "));
});

test("AHT20 + Adafruit_AHTX0: calibrated after reset, 80 ms measurement, 20-bit humidity and temperature", () => {
  const code = `#include <Adafruit_AHTX0.h>
Adafruit_AHTX0 aht;
void setup() {
  Serial.begin(115200);
  Serial.println(aht.begin());
  sensors_event_t humidity, temp;
  unsigned long t0 = millis();
  Serial.println(aht.getEvent(&humidity, &temp));
  Serial.println(millis() - t0 >= 80);
  Serial.println(temp.temperature, 2); Serial.println(humidity.relative_humidity, 2);
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "AHT20", temp: 21.37, hum: 47.25 }] }, i2cNets(), 0.3);
  assert.deepEqual(r.lines, ["1", "1", "1", "21.37", "47.25"], r.lines.join(" | "));
});

test("SHT31 + Adafruit_SHT31: CRC-checked readings, readBoth(&t, &h), heater, 0x45 with ADDR high", () => {
  const code = `#include <Adafruit_SHT31.h>
Adafruit_SHT31 sht = Adafruit_SHT31();
void setup() {
  Serial.begin(115200);
  Serial.println(sht.begin(0x44));
  Serial.println(sht.begin(0x45));
  Serial.println(sht.readTemperature(), 2); Serial.println(sht.readHumidity(), 2);
  float t, h;
  Serial.println(sht.readBoth(&t, &h)); Serial.println(t, 1);
  sht.heater(true);
  Serial.println(sht.isHeaterEnabled());
  Serial.println(sht.readTemperature(), 1); Serial.println(sht.readHumidity() < 50);
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "SHT31", temp: 24.5, hum: 55 }] }, i2cNets({ V: ["U.5V", "X.VCC", "X.ADDR"] }), 0.3);
  assert.deepEqual(r.lines, ["0", "1", "24.49", "54.99", "1", "24.5", "1", "27.5", "1"], r.lines.join(" | "));
});
