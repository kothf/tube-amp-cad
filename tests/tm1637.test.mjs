/**
 * TM1637 4-digit LED modules (sim-lcd.js) driven by TM1637Display (mcu-libs.js): the two-wire protocol (start, stop,
 * LSB first, the chip's ACK on DIO), the colon and the points, the brightness and the display-off power-up, the
 * supply current by the lit digits, and a raw byte stream decoded straight (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, T = globalThis.TubeLcd, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  Object.entries(parts).forEach(([key, [type, params]]) => {
    const def = L.LIB[type], c = { id: key, type, params: Object.assign({}, def.defaults, params), x: 0, y: 0, rot: 0 }, own = new Map();
    def.pins(c).forEach(p => { if (!map.has(key + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(key + "." + pid) ? map.get(key + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(key + "." + pid) });
  });
  return { nodeCount: n, elements: els };
}
const run = (parts, nets, tStop) => { const r = E.transient(netlist(parts, nets), { tStop }); assert.ok(r.ok, r.error); return r; };
const nets = { "0": ["U.GND", "M.GND"], V5: ["U.5V", "M.VCC"], CLK: ["U.D2", "M.CLK"], DIO: ["U.D3", "M.DIO"] };
const sketch = body => `#include <TM1637Display.h>\nTM1637Display display(2, 3);\nvoid setup() { ${body} }\nvoid loop() {}`;
const show = (body, model = "TM1637-4", t = 0.15) => run({ U: ["mcu", { board: "uno", code: sketch(body) }], M: ["lcd", { model }] }, nets, t).disp.M;
const D = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];

test("TM1637Display showNumberDec: right-aligned, blank leading zeros, full brightness", () => {
  const d = show("display.setBrightness(7); display.showNumberDec(42);");
  assert.deepEqual([...d.final.segs], [0, 0, D[4], D[2]]);
  assert.equal(d.final.colon, 0);
  assert.ok(Math.abs(d.final.bright - 14 / 16) < 1e-9);
  assert.deepEqual(d.warnings, []);
});

test("TM1637Display: the colon from showNumberDecEx(…, 0x40), a minus, leading zeros", () => {
  const d = show("display.setBrightness(2); display.showNumberDecEx(1234, 0b01000000, true);");
  assert.deepEqual([...d.final.segs], [D[1], D[2], D[3], D[4]]);
  assert.equal(d.final.colon, 1);
  assert.ok(Math.abs(d.final.bright - 4 / 16) < 1e-9);
  const m = show("display.setBrightness(7); display.showNumberDec(-12, false);");
  assert.deepEqual([...m.final.segs], [0, 0x40, D[1], D[2]]);
  const z = show("display.setBrightness(7); display.showNumberDec(5, true);");
  assert.deepEqual([...z.final.segs], [D[0], D[0], D[0], D[5]]);
});

test("TM1637 with points: bit 7 is each digit's point; setSegments at a position", () => {
  const d = show("display.setBrightness(7); uint8_t s[] = { SEG_A | SEG_DP, SEG_G }; display.clear(); display.setSegments(s, 2, 2);", "TM1637-4DP");
  assert.deepEqual([...d.final.segs], [0, 0, 0x81, 0x40]);
});

test("TM1637 power-up: the display stays off without setBrightness, and Checks say so", () => {
  const d = show("display.showNumberDec(8888);");
  assert.deepEqual([...d.final.segs], [0, 0, 0, 0]);
  assert.ok(d.warnings.some(w => /display is off/.test(w)), d.warnings.join("; "));
});

test("TM1637 not wired: the library finds no ACK and warns", () => {
  const r = run({ U: ["mcu", { board: "uno", code: sketch("display.setBrightness(7); display.showNumberDec(1);") }], M: ["lcd", { model: "TM1637-4" }] },
    { "0": ["U.GND", "M.GND"], V5: ["U.5V", "M.VCC"], CLK: ["U.D2", "M.CLK"], DIO: ["U.D4", "M.DIO"] }, 0.1);
  const all = JSON.stringify(r.mcu || r);
  assert.ok(/no TM1637 acknowledged/.test(all), "the sketch's warning");
});

test("TM1637 raw bytes: start/stop, LSB first, the ACK pull after the 8th clock, fixed address", () => {
  const d = T.make({ id: "X", model: "TM1637-4", keys: ["CLK", "DIO"] });
  let t = 0; const lv = { CLK: 1, DIO: 1 }, s = () => d.sample(lv, t += 1e-5, 5);
  let acks = 0;
  const start = () => { lv.DIO = 0; s(); lv.CLK = 0; s(); };
  const stop = () => { lv.DIO = 0; s(); lv.CLK = 1; s(); lv.DIO = 1; s(); };
  const byte = b => { for (let i = 0; i < 8; i++) { lv.DIO = (b >> i) & 1; s(); lv.CLK = 1; s(); lv.CLK = 0; s(); } if (d.pulls.has("DIO")) acks++; lv.DIO = 1; lv.CLK = 1; s(); lv.CLK = 0; s(); assert.equal(d.pulls.has("DIO"), false); };
  s();
  start(); byte(0x44); stop();              // fixed address
  start(); byte(0xc3); byte(D[7]); byte(D[9]); stop();
  start(); byte(0x8f); stop();
  assert.equal(acks, 5);
  assert.deepEqual([...d.picture().segs], [0, 0, 0, D[9]]);
  // the supply: one digit lit at 14/16 of its 1/6 of the scan
  assert.ok(Math.abs(d.current() - (5e-3 + 0.025 * 14 / 16 / 6)) < 1e-9);
});

test("TM1637 module: pins, pull-ups, footprint, BOM line", () => {
  const c = { id: "M", type: "lcd", params: Object.assign({}, L.LIB.lcd.defaults, { model: "TM1637-4" }), x: 0, y: 0, rot: 0 };
  assert.deepEqual(L.LIB.lcd.pins(c).map(p => p.id), ["CLK", "DIO", "VCC", "GND"]);
  const els = []; let n = 10;
  L.LIB.lcd.build(c, id => ({ CLK: 1, DIO: 2, VCC: 3, GND: 0 })[id], () => n++, els, { wired: () => true });
  assert.ok(els.some(e => e.id === "M#puc" && e.r === 10e3) && els.some(e => e.id === "M#pud" && e.r === 10e3));
  assert.ok(/TM1637/.test(L.LIB.lcd.info(c)));
});
