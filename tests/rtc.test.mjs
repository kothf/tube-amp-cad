/**
 * Real-time clocks (3.378.0): DS3231 and DS1307 with RTClib: the time runs from the part's setting, rolls over
 * midnight, alarms pull SQW low, a lost battery stops the DS1307 and sets the DS3231's OSF; DateTime arithmetic.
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

test("DS3231 + RTClib: the time set in the part runs on past midnight; temperature; DateTime arithmetic", () => {
  const code = `#include <RTClib.h>
RTC_DS3231 rtc;
void show(DateTime n) { Serial.print(n.year()); Serial.print("-"); Serial.print(n.month()); Serial.print("-"); Serial.print(n.day()); Serial.print(" "); Serial.print(n.hour()); Serial.print(":"); Serial.print(n.minute()); Serial.print(":"); Serial.print(n.second()); Serial.print(" "); Serial.println(n.dayOfTheWeek()); }
void setup() {
  Serial.begin(115200);
  Serial.println(rtc.begin());
  Serial.println(rtc.lostPower());
  show(rtc.now());
  delay(2500);
  DateTime n = rtc.now();
  show(n);
  Serial.println(rtc.getTemperature());
  DateTime f = n + TimeSpan(1, 2, 3, 4);
  TimeSpan d = f - n;
  Serial.println(d.totalseconds());
  Serial.println(f > n);
  Serial.println(f.timestamp());
  rtc.adjust(DateTime(2027, 3, 4, 5, 6, 7));
  show(rtc.now());
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "DS3231", time: "2026-12-07 23:59:58", temp: 30.25 }] }, ds31, 2.7);
  assert.deepEqual(r.lines, ["1", "0", "2026-12-7 23:59:58 1", "2026-12-8 0:0:0 2", "30.25", "93784", "1", "2026-12-09T02:03:04", "2027-3-4 5:6:7 4"], r.lines.join(" | "));
});

test("DS3231 alarm 1 pulls SQW low until cleared; a lost battery sets OSF and starts at 2000-01-01", () => {
  const code = `#include <RTClib.h>
RTC_DS3231 rtc;
void setup() {
  Serial.begin(115200); pinMode(2, INPUT);
  rtc.begin();
  Serial.println(rtc.lostPower());
  Serial.println(rtc.now().year());
  rtc.adjust(DateTime(2026, 6, 1, 10, 0, 0));
  Serial.println(rtc.lostPower());
  rtc.writeSqwPinMode(DS3231_OFF);
  Serial.println(rtc.setAlarm1(rtc.now() + TimeSpan(2), DS3231_A1_Second));
  Serial.println(digitalRead(2));
  delay(1500);
  Serial.println(rtc.alarmFired(1));
  delay(1000);
  Serial.println(rtc.alarmFired(1));
  Serial.println(digitalRead(2));
  rtc.clearAlarm(1);
  Serial.println(digitalRead(2));
  rtc.writeSqwPinMode(DS3231_SquareWave1Hz);
  Serial.println(rtc.setAlarm1(rtc.now(), DS3231_A1_Second));
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "DS3231", battery: "lost" }] }, ds31, 2.7);
  assert.deepEqual(r.lines, ["1", "2000", "0", "1", "1", "0", "1", "0", "1", "0"], r.lines.join(" | "));
  assert.equal(r.disp.X.final.alarms[0], 1);
});

test("DS1307: stopped after a lost battery until adjust(); RAM; 1 Hz on SQ", () => {
  const code = `#include <RTClib.h>
RTC_DS1307 rtc;
void setup() {
  Serial.begin(115200); pinMode(2, INPUT);
  rtc.begin();
  Serial.println(rtc.isrunning());
  Serial.println(rtc.now().timestamp());
  delay(1200);
  Serial.println(rtc.now().timestamp());
  rtc.adjust(DateTime(F("Dec  7 2026"), F("12:00:00")));
  Serial.println(rtc.isrunning());
  rtc.writenvram(3, 42);
  Serial.println(rtc.readnvram(3));
  rtc.writeSqwPinMode(DS1307_SquareWave1HZ);
  Serial.println(rtc.readSqwPinMode(), HEX);
  delay(250); int a = digitalRead(2); delay(500); int b = digitalRead(2);
  Serial.println(a != b);
  delay(1300);
  Serial.println(rtc.now().timestamp());
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "DS1307", battery: "lost" }] },
    { "0": ["U.GND", "X.GND"], V: ["U.5V", "X.VCC"], SDA: ["U.A4", "X.SDA"], SCL: ["U.A5", "X.SCL"], Q: ["X.SQ", "U.D2"] }, 3.4);
  assert.deepEqual(r.lines, ["0", "2000-01-01T00:00:00", "2000-01-01T00:00:00", "1", "42", "10", "1", "2026-12-07T12:00:02"], r.lines.join(" | "));
  assert.equal(r.disp.X.final.sqw, 1);
});
