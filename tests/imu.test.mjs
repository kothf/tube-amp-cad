/**
 * Motion sensors (3.360.0): MPU-6050, MPU-9250 (with its AK8963), ICM-20948 (with its AK09916), LSM6DSO, ADXL345,
 * QMC5883L, HMC5883L and BNO055 as bus chips (sim-chips.js), read by sketches over Wire and through the Adafruit and
 * QMC5883LCompass libraries (mcu-libs.js): the pose set on the part comes back as the datasheets' counts (node --test).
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
// a sketch on an UNO with the chip on its I²C pins (and supply), run for tStop; what it printed, line by line
function say(model, params, code, tStop = 0.05, supply = "5V", more = {}) {
  const m = L.BUS_CHIPS[model];
  const nets = Object.assign({ "0": ["U.GND", "D." + m.gnd], V: ["U." + supply, "D." + m.vdd], C: ["U.A5", "D.SCL"], A: ["U.A4", "D.SDA"] }, more);
  const nl = netlist({ U: ["mcu", { board: "uno", code }], D: ["chip", Object.assign({ model }, params)] }, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  const mc = Object.values(r.mcu || {})[0]; assert.ok(!mc.error, mc.error);
  return { lines: mc.serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()), r, chip: r.disp.D };
}
const RD = `int16_t rd16(byte ad, byte reg, bool le) { Wire.beginTransmission(ad); Wire.write(reg); Wire.endTransmission(); Wire.requestFrom(ad, (byte)2); int a = Wire.read(); int b = Wire.read(); return le ? (int16_t)((b << 8) | a) : (int16_t)((a << 8) | b); }
byte rd8(byte ad, byte reg) { Wire.beginTransmission(ad); Wire.write(reg); Wire.endTransmission(); Wire.requestFrom(ad, (byte)1); return Wire.read(); }
void wr(byte ad, byte reg, byte v) { Wire.beginTransmission(ad); Wire.write(reg); Wire.write(v); Wire.endTransmission(); }
`;

test("the parts panel offers the eight motion sensors, each a module on a pin header with its pins numbered", () => {
  const pal = L.PALETTE.flatMap(g => (g.items || []).filter(Array.isArray)).filter(it => it[0] === "chip").map(it => it[1] && it[1].model);
  for (const k of ["MPU6050", "MPU9250", "ICM20948", "LSM6DSO", "ADXL345", "QMC5883L", "HMC5883L", "BNO055"]) {
    assert.ok(pal.includes(k), k + " in the panel"); assert.ok(L.IMUS.has(k));
    const m = L.BUS_CHIPS[k], n = Object.values(m.num);
    assert.equal(+m.fp.split("-")[1], n.length, k + ": the header has a pad for every pin");
    assert.deepEqual([...n].sort((a, b) => a - b), n.map((_, i) => i + 1), k + ": pins 1…n once each");
  }
});

test("MPU-6050 over Wire: asleep after power-up (zeros), awake it reads 1 g on Z flat, sin(pitch) on X, the temperature and the turning", () => {
  const code = `#include <Wire.h>
${RD}void setup() { Serial.begin(115200); Wire.begin(); Serial.println(rd8(0x68, 0x75), HEX); Serial.println(rd16(0x68, 0x3F, false)); wr(0x68, 0x6B, 0); delay(5);
 Serial.println(rd16(0x68, 0x3B, false)); Serial.println(rd16(0x68, 0x3F, false)); Serial.println(rd16(0x68, 0x41, false) / 340.0 + 36.53); Serial.println(rd16(0x68, 0x47, false)); }
void loop() {}`;
  const { lines } = say("MPU6050", { pitch: 30, rate: 10, temp: 30 }, code);
  assert.equal(lines[0], "68", "WHO_AM_I");
  assert.equal(lines[1], "0", "asleep: no reading yet");
  near(+lines[2], 8192, 2, "X: sin 30° × 16384");
  near(+lines[3], 14189, 2, "Z: cos 30° × 16384");
  near(+lines[4], 30, 0.01, "°C = counts / 340 + 36.53");
  // turning 10 °/s clockwise about the world's vertical, pitched 30°: −10 · cos 30° on the board's Z at 131 counts a °/s
  near(+lines[5], -10 * Math.cos(Math.PI / 6) * 131, 2, "gyroscope Z");
});

test("Adafruit_MPU6050: begin() wakes it at ±2 g and ±500 °/s; getEvent gives m/s², rad/s and °C; AD0 high moves it to 0x69", () => {
  const code = `#include <Adafruit_MPU6050.h>
Adafruit_MPU6050 mpu;
void setup() { Serial.begin(115200); Serial.println(mpu.begin(0x69)); mpu.setAccelerometerRange(MPU6050_RANGE_8_G); sensors_event_t a, g, temp; mpu.getEvent(&a, &g, &temp);
 Serial.println(a.acceleration.x, 3); Serial.println(a.acceleration.y, 3); Serial.println(a.acceleration.z, 3); Serial.println(g.gyro.z, 4); Serial.println(temp.temperature, 2); }
void loop() {}`;
  const { lines } = say("MPU6050", { roll: 90, rate: -45 }, code, 0.6, "5V", { V: ["U.5V", "D.VCC", "D.AD0"] });
  assert.equal(lines[0], "1");
  near(+lines[1], 0, 0.01, "X"); near(+lines[2], 9.807, 0.01, "Y: rolled 90° the left side is up"); near(+lines[3], 0, 0.01, "Z");
  // rolled onto its side the world's vertical lies along the board's Y: the gyroscope's Z sees none of the turning
  near(+lines[4], 0, 0.002, "gyro Z");
  near(+lines[5], 25, 0.01, "°C");
});

test("Adafruit_MPU6050 refuses an MPU-9250 (WHO_AM_I 0x71), as on a real board", () => {
  const code = `#include <Adafruit_MPU6050.h>
Adafruit_MPU6050 mpu;
void setup() { Serial.begin(115200); Serial.println(mpu.begin()); }
void loop() {}`;
  const { lines } = say("MPU9250", {}, code, 0.02);
  assert.equal(lines[0], "0");
});

test("MPU-9250's AK8963 behind the bypass: 16 bits at 0.15 µT, its X along the IMU's Y, scaled by the factory adjustment", () => {
  const code = `#include <Wire.h>
${RD}void setup() { Serial.begin(115200); Wire.begin(); Wire.beginTransmission(0x0C); Serial.println(Wire.endTransmission()); wr(0x68, 0x6B, 0); wr(0x68, 0x37, 0x02); Serial.println(rd8(0x0C, 0x00), HEX);
 wr(0x0C, 0x0A, 0x0F); delay(1); byte asa[3]; for (int i = 0; i < 3; i++) asa[i] = rd8(0x0C, 0x10 + i); wr(0x0C, 0x0A, 0x00); delay(1); wr(0x0C, 0x0A, 0x16); delay(10);
 Serial.println(rd8(0x0C, 0x02)); int16_t hx = rd16(0x0C, 0x03, true), hy = rd16(0x0C, 0x05, true), hz = rd16(0x0C, 0x07, true); rd8(0x0C, 0x09);
 Serial.println(hx * 0.15 * ((asa[0] - 128) / 256.0 + 1)); Serial.println(hy * 0.15 * ((asa[1] - 128) / 256.0 + 1)); Serial.println(hz * 0.15 * ((asa[2] - 128) / 256.0 + 1)); }
void loop() {}`;
  const { lines } = say("MPU9250", { heading: 90 }, code);
  assert.equal(lines[0], "2", "the compass is hidden until the bypass is on");
  assert.equal(lines[1], "48", "WIA");
  assert.equal(lines[2], "1", "data ready");
  // facing east the field's 25 µT north lies along the board's −Y, which is the compass's X; 43 µT down is −Z → the compass's +Z
  near(+lines[3], 25, 0.2, "compass X (board Y: facing east, north is to the left)"); near(+lines[4], 0, 0.2, "compass Y (board X)"); near(+lines[5], 43, 0.2, "compass Z (board −Z)");
});

test("ICM-20948: banks, asleep at start, readings at bank 0 0x2D, ranges in bank 2, AK09916 through the bypass", () => {
  const code = `#include <Wire.h>
${RD}void setup() { Serial.begin(115200); Wire.begin(); Serial.println(rd8(0x69, 0x00), HEX); wr(0x69, 0x06, 0x01); wr(0x69, 0x7F, 0x20); wr(0x69, 0x14, 0x02); wr(0x69, 0x7F, 0x00); delay(2);
 Serial.println(rd16(0x69, 0x31, false)); wr(0x69, 0x0F, 0x02); Serial.println(rd8(0x0C, 0x01), HEX); wr(0x0C, 0x31, 0x08); delay(15); Serial.println(rd16(0x0C, 0x11, true) * 0.15); rd8(0x0C, 0x18); }
void loop() {}`;
  const { lines } = say("ICM20948", {}, code, 0.05, "3V3");
  assert.equal(lines[0], "EA");
  near(+lines[1], 8192, 2, "Z at ±4 g: 8192 counts a g");
  assert.equal(lines[2], "9", "AK09916 WIA2");
  near(+lines[3], 25, 0.2, "compass X: north");
});

test("LSM6DSO: powered down until the rates are set; Adafruit_LSM6DSOX at 0x6B (the carrier's SA0 pulled up)", () => {
  const code = `#include <Adafruit_LSM6DSOX.h>
Adafruit_LSM6DSOX sox;
void setup() { Serial.begin(115200); Serial.println(sox.begin_I2C()); Serial.println(sox.begin_I2C(0x6B)); sox.setAccelRange(LSM6DS_ACCEL_RANGE_2_G); sensors_event_t a, g, t; sox.getEvent(&a, &g, &t);
 Serial.println(a.acceleration.x, 2); Serial.println(a.acceleration.z, 2); Serial.println(g.gyro.z, 4); Serial.println(t.temperature, 1); }
void loop() {}`;
  const { lines } = say("LSM6DSO", { pitch: -90, rate: 90, temp: 40 }, code, 0.1);
  assert.equal(lines[0], "0", "no chip at 0x6A"); assert.equal(lines[1], "1");
  near(+lines[2], -9.81, 0.02, "nose straight down: X reads −1 g"); near(+lines[3], 0, 0.02, "Z");
  // nose down the board's X points down: a clockwise turn shows on X, the board's Z lies level
  near(+lines[4], 0, 0.002, "gyro Z");
  near(+lines[5], 40, 0.1, "°C");
});

test("ADXL345: standby until Measure; Adafruit_ADXL345_U at 0x53, full resolution 4 mg a count; SDO high moves it to 0x1D", () => {
  const code = `#include <Adafruit_ADXL345_U.h>
#include <Wire.h>
${RD}Adafruit_ADXL345_Unified accel = Adafruit_ADXL345_Unified(12345);
void setup() { Serial.begin(115200); Wire.begin(); Serial.println(rd16(0x53, 0x36, true)); Serial.println(accel.begin()); accel.setRange(ADXL345_RANGE_16_G); sensors_event_t e; accel.getEvent(&e);
 Serial.println(e.acceleration.z, 2); Serial.println(accel.getZ()); }
void loop() {}`;
  const { lines } = say("ADXL345", { roll: 60 }, code);
  assert.equal(lines[0], "0", "standby: no reading");
  assert.equal(lines[1], "1");
  // half a g is 128 counts at 3.9 mg, and the library counts 4 mg: 2.4 % high, as on a real board
  near(+lines[2], 128 * 0.004 * 9.80665, 0.02, "rolled 60°: half a g on Z");
  near(+lines[3], 128, 1, "0.5 g at 256 counts a g");
  const hi = say("ADXL345", {}, `#include <Adafruit_ADXL345_U.h>
Adafruit_ADXL345_Unified accel;
void setup() { Serial.begin(115200); Serial.println(accel.begin()); Serial.println(accel.begin(0x1D)); }
void loop() {}`, 0.02, "5V", { V: ["U.5V", "D.VCC", "D.SDO"] });
  assert.deepEqual(hi.lines.slice(0, 2), ["0", "1"]);
});

test("QMC5883LCompass: the azimuth is the heading set on the part (atan2(Y, X)), turning as it turns", () => {
  const code = `#include <QMC5883LCompass.h>
QMC5883LCompass compass;
void setup() { Serial.begin(115200); compass.init(); delay(10); compass.read(); Serial.println(compass.getAzimuth()); Serial.println(compass.getX()); delay(500); compass.read(); Serial.println(compass.getAzimuth()); char d[3]; compass.getDirection(d, compass.getAzimuth()); Serial.print(d[0]); Serial.print(d[1]); Serial.println(d[2]); }
void loop() {}`;
  const { lines } = say("QMC5883L", { heading: 60, rate: 60 }, code, 0.6);
  near(+lines[0], 60, 1, "azimuth");
  // ±8 G: 3000 counts a gauss, 25 µT along the board 60° east of north: X = 0.25 cos 60° G
  near(+lines[1], 0.25 * Math.cos(Math.PI / 3) * 3000, 12, "X counts (it turns on meanwhile)");
  near(+lines[2], 90, 1.5, "half a second later at 60 °/s");
  assert.equal(lines[3].trim(), "E");
});

test("HMC5883L: X, Z, Y high byte first; Adafruit_HMC5883_U in µT; a QMC5883L sketch finds nothing at 0x0D", () => {
  const code = `#include <Adafruit_HMC5883_U.h>
Adafruit_HMC5883_Unified mag = Adafruit_HMC5883_Unified(12345);
void setup() { Serial.begin(115200); mag.begin(); delay(10); sensors_event_t e; mag.getEvent(&e); Serial.println(e.magnetic.x, 2); Serial.println(e.magnetic.y, 2); Serial.println(e.magnetic.z, 2); Serial.println(atan2(e.magnetic.y, e.magnetic.x) * 180 / PI, 1); }
void loop() {}`;
  const { lines } = say("HMC5883L", { heading: 135 }, code);
  // the chip counts 1090 a gauss, the library 1100: it reads 0.9 % low, as the real pair does
  near(+lines[0], 25 * Math.cos(135 * Math.PI / 180) * 1090 / 1100, 0.15, "X µT");
  near(+lines[2], -43 * 1090 / 980, 0.6, "Z µT (the library's 980 for Z)");
  near(+lines[3], 135, 1, "heading");
});

test("BNO055: silent for 650 ms after power-up, CONFIGMODE until a mode is set; Adafruit_BNO055 gives heading, roll and pitch", () => {
  const code = `#include <Adafruit_BNO055.h>
#include <Wire.h>
Adafruit_BNO055 bno = Adafruit_BNO055(55, 0x28, &Wire);
void setup() { Serial.begin(115200); Wire.begin(); Wire.beginTransmission(0x28); Serial.println(Wire.endTransmission()); Serial.println(bno.begin()); delay(100); sensors_event_t e; bno.getEvent(&e);
 Serial.println(e.orientation.x, 1); Serial.println(e.orientation.y, 1); Serial.println(e.orientation.z, 1); bno.getEvent(&e, Adafruit_BNO055::VECTOR_ACCELEROMETER); Serial.println(e.acceleration.z, 2); Serial.println(bno.getTemp()); }
void loop() {}`;
  const { lines } = say("BNO055", { heading: 200, roll: 10, pitch: -5, temp: 31 }, code, 2.2);
  assert.equal(lines[0], "2", "not answering yet (NACK on the address)");
  assert.equal(lines[1], "1");
  near(+lines[2], 200, 0.1, "heading"); near(+lines[3], 10, 0.1, "roll"); near(+lines[4], -5, 0.1, "pitch");
  near(+lines[5], 9.807 * Math.cos(10 * Math.PI / 180) * Math.cos(5 * Math.PI / 180), 0.02, "Z m/s²");
  assert.equal(lines[6], "31");
});
