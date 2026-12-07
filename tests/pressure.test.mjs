/**
 * Pressure, gas, soil and rain sensors (3.380.0): BME280 and BMP280 on I²C with the Adafruit libraries: chip id, trimming, the raw codes
 * that the library turns back into the part's temperature, pressure and humidity; forced mode; altitude.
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


const nets = (extra = {}) => Object.assign({ "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], SDA: ["U.A4", "X.SDA"], SCL: ["U.A5", "X.SCL"] }, extra);
test("BME280 + Adafruit_BME280: 0x76 by default on the module, the library's 0x77 not found; readings match the part", () => {
  const code = `#include <Adafruit_BME280.h>
Adafruit_BME280 bme;
void setup() {
  Serial.begin(115200);
  Serial.println(bme.begin());
  Serial.println(bme.begin(0x76));
  Serial.println(bme.sensorID(), HEX);
  Serial.println(bme.readTemperature(), 2);
  Serial.println(bme.readPressure() / 100.0, 2);
  Serial.println(bme.readHumidity(), 1);
  Serial.println(bme.readAltitude(1013.25), 0);
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "BME280", temp: 21.5, press: 899.0, hum: 37.2 }] }, nets(), 0.5);
  assert.equal(r.lines.slice(0, 3).join(" "), "0 1 60", r.lines.join(" | "));
  assert.ok(Math.abs(+r.lines[3] - 21.5) <= 0.011, r.lines[3]);
  assert.ok(Math.abs(+r.lines[4] - 899.0) <= 0.02, r.lines[4]);
  assert.ok(Math.abs(+r.lines[5] - 37.2) <= 0.06, r.lines[5]);
  assert.ok(Math.abs(+r.lines[6] - 1000) <= 3, r.lines[6]);
});
test("BMP280 + Adafruit_BMP280: 0x77 with SDO high, forced mode measures once; a BMP280 is no BME280", () => {
  const code = `#include <Adafruit_BMP280.h>
#include <Adafruit_BME280.h>
Adafruit_BMP280 bmp;
Adafruit_BME280 bme;
void setup() {
  Serial.begin(115200);
  Serial.println(bme.begin(0x77));
  Serial.println(bmp.begin());
  bmp.setSampling(Adafruit_BMP280::MODE_FORCED, Adafruit_BMP280::SAMPLING_X2, Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF, Adafruit_BMP280::STANDBY_MS_500);
  Serial.println(bmp.takeForcedMeasurement());
  Serial.println(bmp.readTemperature(), 1);
  Serial.println(bmp.readPressure(), 0);
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "BMP280", temp: -7.3, press: 1021.4 }] }, nets({ V: ["U.5V", "X.VCC", "X.SDO"] }), 0.5);
  assert.deepEqual(r.lines.slice(0, 4), ["0", "1", "1", "-7.3"], r.lines.join(" | "));
  assert.ok(Math.abs(+r.lines[4] - 102140) <= 2, r.lines[4]);
  assert.ok(r.disp.X.final.measured >= 1 && r.disp.X.final.mode === "sleep", JSON.stringify(r.disp.X.final));
});

const envRun = (params, code) => run({ U: ["mcu", { board: "uno", code }], X: ["envmod", params] }, { "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], D: ["U.D4", "X.DO"], A: ["U.A0", "X.AO"] }, 0.02);
const envCode = `void setup() { Serial.begin(115200); Serial.println(digitalRead(4)); Serial.println(analogRead(A0)); } void loop() {}`;
test("MQ gas modules: Rs from the data sheet's curve over the load; DO low past the trimmer", () => {
  const L = globalThis.CadLib;
  let r = envRun({ model: "MQ-2", gas: "LPG", ppm: 0 }, envCode);
  assert.equal(r.lines[0], "1");
  const clean = +r.lines[1];
  r = envRun({ model: "MQ-2", gas: "LPG", ppm: 5000, thresh: 20 }, envCode);
  const q = L.envNet({ params: { model: "MQ-2", gas: "LPG", ppm: 5000, thresh: 20 } });
  assert.ok(Math.abs(q.ratio - Math.pow(5000 / 574.25, 1 / -2.222)) < 1e-9);
  assert.equal(r.lines[0], "0", "past 20 % of VCC");
  assert.ok(+r.lines[1] > clean * 5 && Math.abs(+r.lines[1] - 1023 * q.vo) < 4, r.lines.join(" | "));
  r = envRun({ model: "MQ-3", gas: "alcohol", ppm: 0.4 }, envCode);
  assert.ok(Math.abs(+r.lines[1] - 1023 * 200e3 / (200e3 + 2e6 * Math.pow(0.4 / 0.3934, 1 / -1.504))) < 4, r.lines[1]);
});
test("soil and rain modules: wetter is lower on AO, DO low when wet; capacitive sensor 2.95 V in air", () => {
  let r = envRun({ model: "SOIL", moist: 0 }, envCode);
  assert.equal(r.lines[0], "1"); assert.ok(+r.lines[1] > 1000, r.lines[1]);
  r = envRun({ model: "SOIL", moist: 100 }, envCode);
  assert.equal(r.lines[0], "0"); assert.ok(Math.abs(+r.lines[1] - 1023 * 3 / 13) < 4, r.lines[1]);
  r = envRun({ model: "RAIN", wet: 80 }, envCode); assert.equal(r.lines[0], "0");
  r = run({ U: ["mcu", { board: "uno", code: envCode }], X: ["envmod", { model: "SOIL-CAP", moist: 0 }] }, { "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], A: ["U.A0", "X.AO"] }, 0.02);
  assert.ok(Math.abs(+r.lines[1] - 1023 * 2.95 / 5) < 6, r.lines[1]);
});
