/**
 * Infrared remote control (sim-digital.js "irrecv", cad-components.js irrecv / irremote, mcu-libs.js IRremote):
 * a handset's frames as the receiver's output shows them, measured edge by edge, and read back by sketches
 * through the IRremote library, the 4.x way and the old one (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// parts { key: [type, params] }, nets { name: ["key.pin", …] } ("0" is ground)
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
function run(parts, nets, tStop, opts) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop }, opts));
  assert.ok(r.ok, r.error);
  r.v = name => r.nodes[nl.map.get(name)];
  r.lines = Object.values(r.mcu || {}).map(m => m.serial.map(x => x.s).join("").trim().split(/\r?\n/))[0] || [];
  // the times the net crosses 2.5 V: [t, falling]
  r.edges = name => { const y = r.v(name), o = []; for (let i = 1; i < y.length; i++) if ((y[i - 1] > 2.5) !== (y[i] > 2.5)) o.push([r.t[i - 1] + (r.t[i] - r.t[i - 1]) * (2.5 - y[i - 1]) / (y[i] - y[i - 1]), y[i] < 2.5]); return o; };
  return r;
}
const uno = code => ["mcu", { board: "uno", code }];
const NETS = { "0": ["U.GND", "RX.GND"], V5: ["U.5V", "RX.VS"], IR: ["U.D2", "RX.OUT"] };
const NEW = body => `#include <IRremote.hpp>\nvoid setup() { Serial.begin(115200); IrReceiver.begin(2, ENABLE_LED_FEEDBACK); }\nvoid loop() { if (IrReceiver.decode()) { ${body} IrReceiver.resume(); } }`;
const SHORT = NEW("IrReceiver.printIRResultShort(&Serial);");

test("NEC: the frame on the receiver's output has the protocol's timing", () => {
  const r = run({ U: uno("void setup() {}\nvoid loop() {}"), RX: ["irrecv", {}], K: ["irremote", { model: "car", key: "CH−", at: 0.01 }] }, NETS, 0.1);
  const e = r.edges("IR");
  assert.equal(e.length, 68);                                   // 34 marks
  assert.ok(e[0][1], "the output rests high and a mark pulls it low");
  near(e[0][0], 0.01, 5e-6, "the key is pressed at its time");
  near(e[1][0] - e[0][0], 9e-3, 5e-6, "9 ms header mark");
  near(e[2][0] - e[1][0], 4.5e-3, 5e-6, "4.5 ms header space");
  // address 0x00, its inverse, command 0x45, its inverse: low bit first
  let v = 0; for (let k = 0; k < 32; k++) { const sp = e[4 + 2 * k][0] - e[3 + 2 * k][0]; near(e[3 + 2 * k][0] - e[2 + 2 * k][0], 560e-6, 5e-6, "560 µs mark"); if (sp > 1.1e-3) v += 2 ** k; }
  assert.equal(v.toString(16), "ba45ff00");
  near(e[67][0] - e[0][0], 67.98e-3, 0.02e-3, "a NEC frame with sixteen ones lasts 68 ms");
  assert.deepEqual([r.parts.RX.frames, r.parts.RX.last.cmd, r.parts.RX.last.name], [1, 0x45, "CH−"]);
});

test("IRremote 4: a NEC key decoded, and its repeats while it is held", () => {
  const r = run({ U: uno(SHORT), RX: ["irrecv", {}], K: ["irremote", { model: "car", key: "5", at: 0.05, hold: 0.3 }] }, NETS, 0.5);
  assert.deepEqual(r.lines, ["Protocol=NEC Address=0x0, Command=0x1C, Raw-Data=0xE31CFF00, 32 bits, LSB first", "Protocol=NEC Address=0x0, Command=0x1C, Repeat", "Protocol=NEC Address=0x0, Command=0x1C, Repeat"]);
  const e = r.edges("IR");
  near(e[68][0] - e[0][0], 0.110, 0.2e-3, "the repeat code comes 110 ms after the frame began");
  near(e[70][0] - e[69][0], 2.25e-3, 5e-6, "its space is 2.25 ms");
});

test("IRremote 4: decodedIRData's fields, the 17-key handset, a custom 16-bit address", () => {
  const body = "Serial.print(IrReceiver.decodedIRData.protocol == NEC); Serial.print(' '); Serial.print(IrReceiver.decodedIRData.address, HEX); Serial.print(' '); Serial.print(IrReceiver.decodedIRData.command, HEX); Serial.print(' '); Serial.print(IrReceiver.decodedIRData.decodedRawData, HEX); Serial.print(' '); Serial.print(IrReceiver.decodedIRData.numberOfBits); Serial.print(' '); Serial.println(IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT);";
  let r = run({ U: uno(NEW(body)), RX: ["irrecv", {}], K: ["irremote", { model: "k17", key: "OK", at: 0.02 }] }, NETS, 0.15);
  assert.deepEqual(r.lines, ["1 0 1C E31CFF00 32 0"]);
  r = run({ U: uno(NEW(body)), RX: ["irrecv", { model: "TSOP38238" }], K: ["irremote", { model: "custom", addr: 0xBF00, cmd: 0x0D, key: "Send", at: 0.02 }] }, NETS, 0.15);
  assert.deepEqual(r.lines, ["1 BF00 D F20DBF00 32 0"]);
});

test("Samsung and Sony remotes: their own protocols, the Sony frame three times", () => {
  let r = run({ U: uno(SHORT), RX: ["irrecv", {}], K: ["irremote", { model: "samsung", key: "Power", at: 0.02 }] }, NETS, 0.15);
  assert.deepEqual(r.lines, ["Protocol=Samsung Address=0x707, Command=0x2, Raw-Data=0xFD020707, 32 bits, LSB first"]);
  r = run({ U: uno(SHORT), RX: ["irrecv", {}], K: ["irremote", { model: "sony", key: "Power", at: 0.02 }] }, NETS, 0.2);
  assert.deepEqual(r.lines, ["Protocol=Sony Address=0x1, Command=0x15, Raw-Data=0x95, 12 bits, LSB first", "Protocol=Sony Address=0x1, Command=0x15, Repeat, Raw-Data=0x95, 12 bits, LSB first", "Protocol=Sony Address=0x1, Command=0x15, Repeat, Raw-Data=0x95, 12 bits, LSB first"]);
  const e = r.edges("IR");
  near(e[1][0] - e[0][0], 2.4e-3, 5e-6, "Sony's 2.4 ms header");
  near(e[26][0] - e[0][0], 45e-3, 0.1e-3, "the next frame 45 ms later");
});

test("the old IRremote 2 way: IRrecv, decode(&results), the codes people know", () => {
  const OLD = "#include <IRremote.h>\nIRrecv irrecv(2); decode_results results;\nvoid setup() { Serial.begin(9600); irrecv.enableIRIn(); }\nvoid loop() { if (irrecv.decode(&results)) { Serial.println(results.value, HEX); irrecv.resume(); } }";
  let r = run({ U: uno(OLD), RX: ["irrecv", {}], K: ["irremote", { model: "car", key: "CH−", at: 0.02, hold: 0.12 }] }, NETS, 0.3);
  assert.deepEqual(r.lines, ["FFA25D", "FFFFFFFF"]);
  r = run({ U: uno(OLD), RX: ["irrecv", {}], K: ["irremote", { model: "samsung", key: "Power", at: 0.02 }] }, NETS, 0.15);
  assert.deepEqual(r.lines, ["E0E040BF"]);
  r = run({ U: uno(OLD), RX: ["irrecv", {}], K: ["irremote", { model: "sony", key: "Power", at: 0.02 }] }, NETS, 0.1);
  assert.equal(r.lines[0], "A90");
});

test("a sketch that forgets resume() sees the first key for ever; one that is busy misses keys", () => {
  const two = { U: null, RX: ["irrecv", {}], K: ["irremote", { model: "car", key: "1", at: 0.02 }], K2: ["irremote", { model: "car", key: "2", at: 0.2 }] };
  let r = run(Object.assign({}, two, { U: uno("#include <IRremote.hpp>\nint n;\nvoid setup() { Serial.begin(115200); IrReceiver.begin(2); }\nvoid loop() { if (IrReceiver.decode() && n < 3) { n++; Serial.println(IrReceiver.decodedIRData.command, HEX); delay(100); } }") }), NETS, 0.4);
  assert.deepEqual(r.lines, ["C", "C", "C"]);
  r = run(Object.assign({}, two, { U: uno(NEW("Serial.println(IrReceiver.decodedIRData.command, HEX);")) }), NETS, 0.4);
  assert.deepEqual(r.lines, ["C", "18"]);
});

test("two receivers see the same remote; no remote, no frames; an unpowered receiver gives nothing", () => {
  let r = run({ U: uno(SHORT), RX: ["irrecv", {}], RX2: ["irrecv", {}], K: ["irremote", { model: "car", key: "EQ", at: 0.02 }] }, { "0": ["U.GND", "RX.GND", "RX2.GND"], V5: ["U.5V", "RX.VS", "RX2.VS"], IR: ["U.D2", "RX.OUT"], IR2: ["U.D3", "RX2.OUT"] }, 0.12);
  assert.equal(r.edges("IR").length, 68); assert.equal(r.edges("IR2").length, 68);
  r = run({ U: uno(SHORT), RX: ["irrecv", {}], K: ["irremote", { model: "car" }] }, NETS, 0.1);
  assert.deepEqual([r.parts.RX.frames, r.lines.join("")], [0, ""]);
  near(r.v("IR")[r.t.length - 1], 5, 0.05, "the output rests at the supply through its pull-up");
  r = run({ U: uno(SHORT), RX: ["irrecv", {}], K: ["irremote", { model: "car", key: "EQ", at: 0.02 }] }, { "0": ["U.GND", "RX.GND", "RX.VS"], IR: ["U.D2", "RX.OUT"] }, 0.12);
  assert.equal(r.lines.join(""), "");
});

test("the receiver on the board and in the bill; the remote in neither; IrSender is refused in words", () => {
  assert.deepEqual(B.footprint("IR-RX").pads.map(p => p.name), ["OUT", "GND", "VS"]);
  const c = globalThis.McuSketch.compile("#include <IRremote.hpp>\nvoid setup() { IrSender.sendNEC(0, 0x45, 0); }\nvoid loop() {}", globalThis.McuBoards.get("uno"));
  assert.ok(!c.ok && /IRsend\.sendNEC\(\) is not in the simulation/.test(c.errors[0].msg), JSON.stringify(c.errors));
  assert.equal(L.irCode({ params: { model: "sony" } }, "Vol+").cmd, 18);
  assert.equal(L.irKeys({ params: { model: "car" } }).length, 21);
});
