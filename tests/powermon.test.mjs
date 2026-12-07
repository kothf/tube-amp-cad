/**
 * Power monitors, a fuel gauge and protection boards (3.369.0): the INA226 (Rob Tillaart's INA226 library), the
 * INA3221 (Adafruit_INA3221), the MAX17048 (Adafruit_MAX1704X) and the 1S–4S Li-ion protection boards (node --test).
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
function run(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop }, o));
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error); assert.deepEqual(m.errors, [], "the sketch builds"); });
  const mc = Object.values(r.mcu || {})[0];
  r.lines = mc ? mc.serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()) : [];
  r.wave = name => r.nodes[nl.map.get(name)];
  r.end = name => { const y = r.wave(name); return y[y.length - 1]; };
  return r;
}
const BUS = (x, extra = {}) => Object.assign({ "0": ["U.GND", `${x}.GND`], V: ["U.5V", `${x}.VCC`], SDA: ["U.A4", `${x}.SDA`], SCL: ["U.A5", `${x}.SCL`] }, extra);

test("INA226: zeros before the first conversion, then bus, shunt, current and power after setMaxCurrentShunt; IDs", () => {
  const code = `#include <Wire.h>
#include <INA226.h>
INA226 ina(0x40);
void setup() { Serial.begin(115200); Wire.begin(); Serial.println(ina.begin()); Serial.println(ina.getBusVoltage(), 3); delay(5);
  Serial.println(ina.getCurrent_mA(), 1); Serial.println(ina.setMaxCurrentShunt(0.8, 0.1)); Serial.println(ina.getCurrentLSB_uA(), 1);
  Serial.println(ina.getBusVoltage(), 3); Serial.println(ina.getShuntVoltage_mV(), 2); Serial.println(ina.getCurrent_mA(), 1); Serial.println(ina.getPower(), 2);
  Serial.println(ina.getManufacturerID(), HEX); Serial.println(ina.getDieID(), HEX); Serial.println(ina.isConversionReady()); Serial.println(ina.isConversionReady()); }
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], S: ["vdc", { v: 12 }], A: ["chip", { model: "INA226" }], RL: ["resistor", { r: 24 }] },
    BUS("A", { "0": ["U.GND", "A.GND", "S.-", "RL.2"], P: ["S.+", "A.IN+"], LD: ["A.IN-", "A.VBS", "RL.1"] }), 0.05);
  const l = r.lines;
  assert.equal(l[0], "1", "begin");
  assert.equal(+l[1], 0, "no conversion yet: 0 V");
  assert.equal(+l[2], 0, "not calibrated: 0 mA");
  assert.equal(+l[3], 0, "setMaxCurrentShunt OK"); near(+l[4], 50, 0.01, "50 µA a step (0.8 A / 32768, rounded up to 1-2-5)");
  const vl = 12 * 24 / 24.1;
  near(+l[5], vl, 0.003, "bus at VBS"); near(+l[6], 12 / 24.1 * 0.1 * 1000, 0.05, "shunt mV");
  near(+l[7], 12 / 24.1 * 1000, 0.1, "current mA"); near(+l[8], vl * 12 / 24.1, 0.03, "power W");
  assert.equal(l[9], "5449"); assert.equal(l[10], "2260");
  assert.equal(l[11], "1", "a conversion is ready"); assert.equal(l[12], "0", "reading Mask/Enable cleared it");
});

test("INA226: ALE pulls low on shunt over-voltage; INA3221: three channels, its shunts, CRI and PV", () => {
  const code = `#include <Wire.h>
#include <INA226.h>
INA226 ina(0x40);
void setup() { Serial.begin(115200); Wire.begin(); ina.begin(); delay(1); Serial.println(digitalRead(2)); ina.setAlertLimit(16000); ina.setAlertRegister(INA226_SHUNT_OVER_VOLTAGE); delay(5); Serial.println(digitalRead(2));
  ina.setAlertLimit(24000); delay(5); Serial.println(digitalRead(2)); }
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], S: ["vdc", { v: 12 }], A: ["chip", { model: "INA226" }], RL: ["resistor", { r: 24 }] },
    BUS("A", { "0": ["U.GND", "A.GND", "S.-", "RL.2"], P: ["S.+", "A.IN+"], LD: ["A.IN-", "A.VBS", "RL.1"], AL: ["U.D2", "A.ALE"] }), 0.05);
  assert.deepEqual(r.lines, ["1", "0", "1"], "ALE: high, low over 40 mV (it drops 50), high again under 60 mV");

  const code3 = `#include <Wire.h>
#include <Adafruit_INA3221.h>
Adafruit_INA3221 ina;
void setup() { Serial.begin(115200); Serial.println(ina.begin(0x40)); for (int c = 0; c < 3; c++) ina.setShuntResistance(c, 0.1); delay(10);
  for (int c = 0; c < 3; c++) { Serial.println(ina.getBusVoltage(c), 2); Serial.println(ina.getCurrentAmps(c) * 1000, 0); }
  Serial.println(digitalRead(2)); Serial.println(digitalRead(3)); ina.setCriticalAlertThreshold(0, 0.3); delay(10); Serial.println(digitalRead(2)); Serial.println(ina.getFlags() & INA3221_CRITICAL_CH1 ? 1 : 0);
  ina.setPowerValidLimits(4.0, 13.0); delay(10); Serial.println(digitalRead(3)); }
void loop() {}`;
  const t = run({ U: ["mcu", { board: "uno", code: code3 }], S: ["vdc", { v: 12 }], F: ["vdc", { v: 5 }], A: ["chip", { model: "INA3221" }], R1: ["resistor", { r: 24 }], R2: ["resistor", { r: 50 }], R3: ["resistor", { r: 100 }] },
    BUS("A", { "0": ["U.GND", "A.GND", "S.-", "F.-", "R1.2", "R2.2", "R3.2"], P: ["S.+", "A.IN1+", "A.IN2+"], P5: ["F.+", "A.IN3+"], L1: ["A.IN1-", "R1.1"], L2: ["A.IN2-", "R2.1"], L3: ["A.IN3-", "R3.1"], CR: ["U.D2", "A.CRI"], PV: ["U.D3", "A.PV"] }), 0.08);
  const l = t.lines;
  assert.equal(l[0], "1", "begin");
  near(+l[1], 12 * 24 / 24.1, 0.01, "ch1 bus"); near(+l[2], 12 / 24.1 * 1000, 1, "ch1 mA");
  near(+l[3], 12 * 50 / 50.1, 0.01, "ch2 bus"); near(+l[4], 12 / 50.1 * 1000, 1, "ch2 mA");
  near(+l[5], 5 * 100 / 100.1, 0.01, "ch3 bus"); near(+l[6], 5 / 100.1 * 1000, 1, "ch3 mA");
  assert.equal(l[7], "1", "CRI high: no limit crossed");
  assert.equal(l[8], "0", "PV low: buses outside 9–10 V");
  assert.equal(l[9], "0", "CRI low: channel 1's 0.5 A over 0.3 A"); assert.equal(l[10], "1", "its flag");
  assert.equal(l[11], "1", "PV high: every bus within 4–13 V");
});

test("MAX17048: begin, cell voltage, state of charge on the cell's curve, version; the high-voltage alert", () => {
  const code = `#include <Wire.h>
#include <Adafruit_MAX1704X.h>
Adafruit_MAX17048 lipo;
void setup() { Serial.begin(115200); Serial.println(lipo.begin()); delay(50); Serial.println(lipo.cellVoltage(), 3); Serial.println(lipo.cellPercent(), 1); Serial.println(lipo.getICversion(), HEX);
  Serial.println(digitalRead(2)); lipo.setAlertVoltages(3.0, 3.6); delay(5); Serial.println(digitalRead(2)); Serial.println(lipo.isActiveAlert()); Serial.println(lipo.getAlertStatus() & MAX1704X_ALERTFLAG_VOLTAGE_HIGH ? 1 : 0); }
void loop() {}`;
  for (const [q, pct] of [[0.5, 50], [0.75, 0.5 + (0.75 - 0.5) / 0.4 * 0.4]]) {
    const r = run({ U: ["mcu", { board: "uno", code }], B: ["battery", { model: "18650", charge: q }], G: ["chip", { model: "MAX17048" }] },
      { "0": ["U.GND", "G.GND", "B.-"], C: ["B.+", "G.CELL"], SDA: ["U.A4", "G.SDA"], SCL: ["U.A5", "G.SCL"], AL: ["U.D2", "G.ALRT"] }, 0.1);
    const l = r.lines, emf = q === 0.5 ? 3.7 : 3.7 + (0.75 - 0.5) / 0.4 * 0.35;
    assert.equal(l[0], "1", "begin");
    near(+l[1], emf, 0.002, "VCELL"); near(+l[2], q * 100, 0.3, "SOC"); void pct;
    assert.equal(l[3], "12", "version");
    assert.equal(l[4], "1", "ALRT released");
    assert.deepEqual(l.slice(5), ["0", "1", "1"], "over 3.6 V: ALRT low, the CONFIG bit and the VH flag");
  }
});

test("protection boards: over-discharge and over-charge cut-offs, over-current, a short, balancing", () => {
  // 1S on a 'cell' that sags under 2.4 V: the load is cut after 50 ms
  const uv = run({ B: ["vdc", { v: 2.3 }], P: ["bms", { model: "1S-3A" }], RL: ["resistor", { r: 10 }] }, { "0": ["B.-", "P.B-"], BP: ["B.+", "P.B+"], O: ["P.P+", "RL.1"], OM: ["P.P-", "RL.2"] }, 0.1);
  assert.equal(uv.disp.P.final.dsg, false, "discharge cut"); assert.equal(uv.disp.P.final.why, "uv");
  near(uv.end("O") - uv.end("OM"), 0, 0.01, "no load voltage");
  const ok = run({ B: ["vdc", { v: 3.7 }], P: ["bms", { model: "1S-3A" }], RL: ["resistor", { r: 10 }] }, { "0": ["B.-", "P.B-"], BP: ["B.+", "P.B+"], O: ["P.P+", "RL.1"], OM: ["P.P-", "RL.2"] }, 0.1);
  near(ok.end("O") - ok.end("OM"), 3.7 * 10 / 10.05, 0.01, "3.7 V: the load gets it"); assert.deepEqual(ok.disp.P.warnings, []);
  // over-current: 3.7 V into 0.9 ohm (4 A) trips the 3 A board; a short (0.1 ohm, 30 A) trips at once
  const oc = run({ B: ["vdc", { v: 3.7 }], P: ["bms", { model: "1S-3A" }], RL: ["resistor", { r: 0.9 }] }, { "0": ["B.-", "P.B-"], BP: ["B.+", "P.B+"], O: ["P.P+", "RL.1"], OM: ["P.P-", "RL.2"] }, 0.05);
  assert.equal(oc.disp.P.final.why, "oc"); assert.equal(oc.disp.P.final.dsg, false);
  const sc = run({ B: ["vdc", { v: 3.7 }], P: ["bms", { model: "1S-3A" }], RL: ["resistor", { r: 0.1 }] }, { "0": ["B.-", "P.B-"], BP: ["B.+", "P.B+"], O: ["P.P+", "RL.1"], OM: ["P.P-", "RL.2"] }, 0.005);
  assert.equal(sc.disp.P.final.why, "sc", "short");
  // over-charge on a 3S pack's middle cell: a 13 V charger through 1 ohm; cells 4.1, 4.4, 4.0 → the charge stops
  const parts = { C1: ["vdc", { v: 4.1 }], C2: ["vdc", { v: 4.4 }], C3: ["vdc", { v: 4.0 }], P: ["bms", { model: "3S-20A-BAL" }], CH: ["vdc", { v: 13 }], RC: ["resistor", { r: 1 }] };
  const nets = { "0": ["C1.-", "P.B-"], T1: ["C1.+", "C2.-", "P.B1"], T2: ["C2.+", "C3.-", "P.B2"], BP: ["C3.+", "P.B+"], O: ["P.P+", "CH.+"], CM: ["CH.-", "RC.1"], OM: ["RC.2", "P.P-"] };
  const ov = run(parts, nets, 0.2);
  const f = ov.disp.P.final;
  assert.equal(f.chg, false, "charge cut"); assert.equal(f.dsg, true, "discharge still on");
  near((ov.end("CM") - ov.end("OM")), 0, 0.05, "no charge current");
  assert.deepEqual(f.bal, [false, true, false], "the high cell is bled");
  near(f.cells[1], 4.4, 0.01, "cell 2");
});

test("protection boards: pins on the grid, palette entries, pads in the footprint", () => {
  for (const k of Object.keys(L.BMS_BOARDS)) {
    const c = { id: "P", type: "bms", params: Object.assign({}, L.LIB.bms.defaults, { model: k }) };
    const pins = L.LIB.bms.pins(c);
    assert.equal(pins.length, L.BMS_BOARDS[k].cells + 3, k);
    pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${k} ${p.id} on the grid`));
    const [x0, y0, x1, y1] = L.LIB.bms.bbox(c); pins.forEach(p => assert.ok(p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1, `${k} ${p.id} in the box`));
  }
});
