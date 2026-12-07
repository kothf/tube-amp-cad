/**
 * Analogue multiplexer CD74HC4067 and SPI ADC MCP3008 (3.377.0): the channel S3–S0 pick joins SIG; the ADC by
 * hardware SPI, by its own pins (Adafruit_MCP3008) and by hand with SPI.transfer(); single and differential.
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
// CH0 at half the board's 5 V (10k/10k), CH1 at a fifth (4k/1k): ratiometric, as VREF is that 5 V
const dividers = { R1: ["resistor", { r: 10000 }], R2: ["resistor", { r: 10000 }], R3: ["resistor", { r: 4000 }], R4: ["resistor", { r: 1000 }] };
const divNets = (a, b) => ({ [a]: ["R1.2", "R2.1"], [b]: ["R3.2", "R4.1"] });

test("MCP3008: hardware SPI, its own pins and SPI.transfer() by hand; single-ended and differential", () => {
  const code = `#include <Adafruit_MCP3008.h>
#include <SPI.h>
Adafruit_MCP3008 adc;
void setup() {
  Serial.begin(115200);
  Serial.println(adc.begin(MODE));
  Serial.println(adc.readADC(0));
  Serial.println(adc.readADC(1));
  Serial.println(adc.readADCDifference(0));
  SPI.begin(); pinMode(10, OUTPUT);
  digitalWrite(10, LOW); SPI.transfer(1); int hi = SPI.transfer(0x90) & 3; int lo = SPI.transfer(0); digitalWrite(10, HIGH);
  Serial.println(hi << 8 | lo);
}
void loop() {}`;
  const nets = Object.assign({ "0": ["U.GND", "X.DGND", "X.AGND", "R2.2", "R4.2"], V: ["U.5V", "X.VDD", "X.VREF", "R1.1", "R3.1"],
    K: ["U.D13", "X.CLK"], I: ["U.D11", "X.DIN"], O: ["U.D12", "X.DOUT"], C: ["U.D10", "X.CS"] }, divNets("A", "B"));
  nets.A.push("X.CH0"); nets.B.push("X.CH1");
  for (const mode of ["10", "13, 11, 12, 10"]) {
    const r = run(Object.assign({ U: ["mcu", { board: "uno", code: code.replace("MODE", mode) }], X: ["chip", { model: "MCP3008" }] }, dividers), nets, 0.02);
    const v = r.lines.map(Number), want = [1, 512, 204, 307, 204];
    want.forEach((w, i) => assert.ok(Math.abs(v[i] - w) <= 1, mode + ": " + r.lines.join(" | ")));
    assert.equal(r.disp.X.final.reads, 4);
  }
});

test("CD74HC4067: S3–S0 pick the channel that reaches SIG; EN high opens it", () => {
  const code = `void pick(int ch) { digitalWrite(2, ch & 1); digitalWrite(3, ch >> 1 & 1); digitalWrite(4, ch >> 2 & 1); digitalWrite(5, ch >> 3 & 1); delay(2); }
void setup() {
  Serial.begin(115200);
  for (int p = 2; p <= 6; p++) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }
  pick(3); Serial.println(analogRead(A0));
  pick(12); Serial.println(analogRead(A0));
  digitalWrite(6, HIGH); delay(2); Serial.println(analogRead(A0));
}
void loop() {}`;
  const nets = Object.assign({ "0": ["U.GND", "X.GND", "R2.2", "R4.2", "RP.2"], V: ["U.5V", "X.VCC", "R1.1", "R3.1"], SIG: ["U.A0", "X.SIG", "RP.1"],
    A2: ["U.D2", "X.S0"], A3: ["U.D3", "X.S1"], A4: ["U.D4", "X.S2"], A5: ["U.D5", "X.S3"], E: ["U.D6", "X.EN"] }, divNets("A", "B"));
  nets.A.push("X.C3"); nets.B.push("X.C12");
  const r = run(Object.assign({ U: ["mcu", { board: "uno", code }], X: ["chip", { model: "CD74HC4067" }], RP: ["resistor", { r: 1e6 }] }, dividers), nets, 0.03);
  const [a, b, c] = r.lines.map(Number);
  assert.ok(Math.abs(a - 509) <= 2, "channel 3: half the supply less the 5 k divider into 1 MΩ: " + r.lines.join(" | "));
  assert.ok(Math.abs(b - 204) <= 2, "channel 12: 1 V: " + r.lines.join(" | "));
  assert.ok(c <= 2, "EN high: SIG only sees its 1 MΩ to ground: " + c);
  assert.equal(r.disp.X.final.channel, -1);
});
