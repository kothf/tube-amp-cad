/**
 * Serial modules (3.374.0): SoftwareSerial in sketches, the HC-05 Bluetooth module (data and AT mode) and the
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
// an Uno, the module on 5 V; its TXD/TX to pin 10 (SoftwareSerial RX), its RXD/RX from pin 11
const wire = (x, rx, tx, extra = {}) => Object.assign({ "0": ["U.GND", `${x}.GND`], V: ["U.5V", `${x}.VCC`], A: ["U.D10", `${x}.${tx}`], B: ["U.D11", `${x}.${rx}`] }, extra);

test("HC-05: SoftwareSerial out to the phone and the phone's message back in, 9600 baud", () => {
  const code = `#include <SoftwareSerial.h>
SoftwareSerial bt(10, 11);
void setup() { Serial.begin(115200); bt.begin(9600); bt.print("hello"); }
void loop() { while (bt.available()) Serial.write(bt.read()); }`;
  const r = run({ U: ["mcu", { board: "uno", code }], H: ["chip", { model: "HC05", phone: "ON\\n", phoneAt: 50 }] }, wire("H", "RXD", "TXD"), 0.12);
  const d = r.disp.H.final;
  assert.equal(d.heard, "hello", "the phone got the sketch's bytes");
  assert.deepEqual(d.sent, ["ON\n"]);
  assert.equal(r.lines[0], "ON", "the sketch read the phone's bytes");
});

test("HC-05: EN high at power-up is AT mode at 38400; AT and AT+NAME? answer", () => {
  const code = `#include <SoftwareSerial.h>
SoftwareSerial bt(10, 11);
void setup() { Serial.begin(115200); bt.begin(38400); delay(10); bt.print("AT\\r\\n"); delay(20); while (bt.available()) Serial.write(bt.read()); bt.print("AT+NAME?\\r\\n"); delay(30); while (bt.available()) Serial.write(bt.read()); }
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], H: ["chip", { model: "HC05" }] }, wire("H", "RXD", "TXD", { V: ["U.5V", "H.VCC", "H.EN"] }), 0.1);
  assert.equal(r.disp.H.final.at, true);
  assert.deepEqual(r.lines.slice(0, 3), ["OK", "+NAME:HC-05", "OK"]);
});

test("NEO-6M + TinyGPS++: no fix, then the position, altitude, satellites and time", () => {
  const code = `#include <SoftwareSerial.h>
#include <TinyGPS++.h>
SoftwareSerial ss(10, 11);
TinyGPSPlus gps;
void setup() { Serial.begin(115200); ss.begin(9600); }
unsigned long last = 0;
void loop() {
  while (ss.available()) gps.encode(ss.read());
  if (millis() - last >= 500) { last = millis();
    if (gps.location.isValid()) { Serial.print(gps.location.lat(), 6); Serial.print(" "); Serial.print(gps.location.lng(), 6); Serial.print(" "); Serial.print(gps.altitude.meters(), 1); Serial.print(" "); Serial.print(gps.satellites.value()); Serial.print(" "); Serial.println(gps.time.second()); }
    else { Serial.print("nofix "); Serial.println(gps.charsProcessed() > 0); } }
}`;
  const r = run({ U: ["mcu", { board: "uno", code }], G: ["chip", { model: "NEO6M", lat: 48.8584, lon: -2.2945, alt: 35, ttff: 1 }] }, wire("G", "RX", "TX"), 2.6);
  assert.ok(r.lines.some(l => l === "nofix 1"), r.lines.join(" | "));
  const fix = r.lines.filter(l => !l.startsWith("nofix")).map(l => l.split(" ").map(Number));
  assert.ok(fix.length >= 1, r.lines.join(" | "));
  const [la, lo, alt, sats] = fix[fix.length - 1];
  assert.ok(Math.abs(la - 48.8584) < 1e-5 && Math.abs(lo + 2.2945) < 1e-5, `${la} ${lo}`);
  assert.equal(alt, 35); assert.equal(sats, 8);
  assert.equal(r.disp.G.final.fix, true);
});
