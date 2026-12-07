/**
 * I/O expanders (3.377.0): MCP23017 (Adafruit_MCP23X17: outputs, inputs, pull-ups, interrupt on change) and PCF8574
 * (Rob Tillaart's PCF8574: quasi-bidirectional pins, INT, the A variant's address).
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
// the bus pull-ups (4.7 kΩ): a bare chip has none
const PU = { R1: ["resistor", { r: 4700 }], R2: ["resistor", { r: 4700 }] };
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error && (m.error.msg || m.error)); assert.deepEqual(m.errors, [], "the sketch builds"); });
  const mc = Object.values(r.mcu || {})[0];
  r.lines = mc ? mc.serial.filter(x => !x.port).map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()) : [];
  return r;
}

test("MCP23017 + Adafruit_MCP23X17: an output, an input, a pull-up, the interrupt on change and its pin", () => {
  const code = `#include <Adafruit_MCP23X17.h>
Adafruit_MCP23X17 mcp;
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT); pinMode(3, OUTPUT); digitalWrite(3, LOW); pinMode(4, INPUT); pinMode(5, INPUT);
  delay(DLY); Serial.println(mcp.begin_I2C());
  mcp.pinMode(0, OUTPUT); mcp.digitalWrite(0, HIGH); delay(1);
  Serial.println(digitalRead(2));
  mcp.digitalWrite(0, LOW); delay(1);
  Serial.println(digitalRead(2));
  mcp.pinMode(8, INPUT); mcp.pinMode(9, INPUT_PULLUP); delay(1);
  Serial.println(mcp.digitalRead(9));
  mcp.setupInterrupts(true, false, LOW);
  mcp.setupInterruptPin(8, CHANGE);
  mcp.clearInterrupts(); delay(1);
  Serial.println(digitalRead(4));
  digitalWrite(3, HIGH); delay(2);
  Serial.println(digitalRead(4));
  Serial.println(mcp.getLastInterruptPin());
  Serial.println(mcp.digitalRead(8));
  Serial.println(digitalRead(4));
  Serial.println(mcp.readGPIOAB(), HEX);
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code: code.replace("DLY", "0") }], X: ["chip", { model: "MCP23017" }], ...PU },
    { "0": ["U.GND", "X.VSS", "X.A0", "X.A1", "X.A2"], V: ["U.5V", "X.VDD", "X.RESET", "R1.2", "R2.2"], SDA: ["U.A4", "X.SDA", "R1.1"], SCL: ["U.A5", "X.SCL", "R2.1"],
      P0: ["X.GPA0", "U.D2"], P8: ["X.GPB0", "U.D3"], IA: ["X.INTA", "U.D4"], P9: ["X.GPB1", "U.D5"] }, 0.05);
  assert.deepEqual(r.lines, ["1", "1", "0", "1", "1", "0", "8", "1", "1", "300"], r.lines.join(" | "));
  const f = r.disp.X.final;
  assert.equal(f.iodir[0], 0xfe); assert.equal(f.gppu[1], 2);
});

test("PCF8574 + PCF8574 library: written 0 sinks, written 1 reads a switch to ground, INT on a change; PCF8574A at 0x38", () => {
  const code = `#include <PCF8574.h>
PCF8574 pcf(ADDR);
void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT); pinMode(3, OUTPUT); digitalWrite(3, HIGH); pinMode(4, INPUT_PULLUP);
  Wire.begin();
  Serial.println(pcf.begin());
  pcf.write(0, LOW); delay(1);
  Serial.println(digitalRead(2));
  pcf.toggle(0); delay(1);
  Serial.println(digitalRead(2));
  Serial.println(pcf.read(1));
  Serial.println(digitalRead(4));
  digitalWrite(3, LOW); delay(1);
  Serial.println(digitalRead(4));
  Serial.println(pcf.read(1));
  Serial.println(digitalRead(4));
  Serial.println(pcf.read8(), HEX);
}
void loop() {}`;
  const nets = { "0": ["U.GND", "X.VSS", "X.A0", "X.A1", "X.A2"], V: ["U.5V", "X.VDD", "R1.2", "R2.2"], SDA: ["U.A4", "X.SDA", "R1.1"], SCL: ["U.A5", "X.SCL", "R2.1"], P0: ["X.P0", "U.D2"], P1: ["X.P1", "U.D3"], I: ["X.INT", "U.D4"] };
  const r = run({ U: ["mcu", { board: "uno", code: code.replace("ADDR", "0x20") }], X: ["chip", { model: "PCF8574" }], ...PU }, nets, 0.05);
  assert.deepEqual(r.lines, ["1", "0", "1", "1", "1", "0", "0", "1", "FD"], r.lines.join(" | "));
  const a = run({ U: ["mcu", { board: "uno", code: code.replace("ADDR", "0x38") }], X: ["chip", { model: "PCF8574", addr: "A" }], ...PU }, nets, 0.02);
  assert.equal(a.lines[0], "1", "the A variant answers at 0x38");
  assert.equal(L.LIB.chip.value({ params: { model: "PCF8574", addr: "A" } }), "PCF8574A");
});

