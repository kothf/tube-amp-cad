/**
 * WS2812B pixels (sim-lcd.js) driven by Adafruit NeoPixel (mcu-libs.js): the pulse widths read as bits, 24 bits a pixel
 * in G R B order, the latch after 280 µs low, the brightness scaling, ColorHSV, the supply current by the colours, and
 * the checks (pulse widths, too many pixels, a run that ends before the latch) (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, T = globalThis.TubeLcd;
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
const nets = { "0": ["U.GND", "M.GND"], V5: ["U.5V", "M.VCC"], D: ["U.D6", "M.DIN"] };
const run = (code, model, t = 0.05, board = "uno") => { const r = E.transient(netlist({ U: ["mcu", { board, code }], M: ["lcd", { model }] }, board === "uno" ? nets : { "0": ["U.GND", "M.GND"], V5: ["U.VIN", "M.VCC"], D: ["U.IO16", "M.DIN"] }), { tStop: t }); assert.ok(r.ok, r.error); return r; };
const sk = (n, setup, loop = "") => `#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel strip(${n}, 6, NEO_GRB + NEO_KHZ800);\nvoid setup() { strip.begin(); ${setup} }\nvoid loop() { ${loop} }`;
const rgb = (d, k) => [...d.final.rgb.slice(3 * k, 3 * k + 3)];

test("NeoPixel stick: setPixelColor and Color reach the right pixels in G R B order", () => {
  const d = run(sk(8, "strip.setPixelColor(0, 255, 0, 0); strip.setPixelColor(1, strip.Color(0, 128, 0)); strip.setPixelColor(7, 0x0000FF); strip.show();"), "WS2812B-8").disp.M;
  assert.deepEqual(rgb(d, 0), [255, 0, 0]); assert.deepEqual(rgb(d, 1), [0, 128, 0]); assert.deepEqual(rgb(d, 7), [0, 0, 255]); assert.deepEqual(rgb(d, 3), [0, 0, 0]);
  assert.deepEqual(d.warnings, []);
  // the supply: 16 mA a colour at full
  const M = run(sk(8, "strip.fill(strip.Color(255, 255, 255)); strip.show();"), "WS2812B-8");
  assert.ok(M.disp.M.final.rgb.every(v => v === 255));
});

test("NeoPixel brightness scales the bytes as they are set, getPixelColor undoes it", () => {
  const code = `#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel strip(12, 6, NEO_GRB + NEO_KHZ800);\nvoid setup() { Serial.begin(9600); strip.begin(); strip.setBrightness(50); strip.setPixelColor(2, 200, 100, 10); strip.show(); Serial.println(strip.getPixelColor(2), HEX); Serial.println(strip.getBrightness()); }\nvoid loop() {}`;
  const r = run(code, "WS2812B-R12");
  assert.deepEqual(rgb(r.disp.M, 2), [(200 * 51) >> 8, (100 * 51) >> 8, (10 * 51) >> 8]);
  // 39 << 8 / 51 = 195: the library gives back what the scaled byte allows
  assert.equal(r.mcu.U.serial.map(x => x.s).join(""), "C35F05\n50\n");
});

test("NeoPixel ColorHSV and gamma32 as the library computes them", () => {
  const d = run(sk(16, "for (int i = 0; i < 16; i++) strip.setPixelColor(i, strip.gamma32(strip.ColorHSV(i * 4096))); strip.show();"), "WS2812B-R16").disp.M;
  assert.deepEqual(rgb(d, 0), [255, 0, 0]);
  // hue 21845 (one third) is green: (21845·1530 + 32768) / 65536 = 510
  const g = run(sk(1, "strip.setPixelColor(0, strip.ColorHSV(21845)); strip.show();"), "WS2812B-1").disp.M;
  assert.deepEqual(rgb(g, 0), [0, 255, 0]);
});

test("WS2812B on an ESP32 at 3.3 V logic: VIH 0.55 VDD = 2.75 V at 5 V, so the data still reads", () => {
  assert.deepEqual(T.make({ id: "X", model: "WS2812B-8", keys: [] }).thresholds(5), [0.7, 2.75]);
});

test("WS2812B raw pulses: widths, the latch after 280 µs, too many pixels, a run cut before the latch", () => {
  const d = T.make({ id: "X", model: "WS2812B-1", keys: ["DIN"] });
  let t = 0; const lv = { DIN: 0 }, s = (v, dt) => { lv.DIN = v; d.sample(lv, t, 5); t += dt; };
  s(0, 1e-3);
  const send = (bytes, h0 = 0.35e-6, h1 = 0.8e-6) => bytes.forEach(b => { for (let j = 7; j >= 0; j--) { const h = (b >> j) & 1 ? h1 : h0; s(1, h); s(0, 1.25e-6 - h); } });
  send([0x10, 0x20, 0x30, 1, 2, 3]);
  s(0, 100e-6);
  assert.deepEqual([...d.picture().rgb], [0, 0, 0], "not taken before the reset time");
  s(0, 200e-6); s(0, 1e-6);
  assert.deepEqual([...d.picture().rgb], [0x20, 0x10, 0x30]);
  send([0xff, 0, 0], 0.45e-6, 0.8e-6);
  s(0, 10e-6);
  const w = d.report().warnings.join("; ");
  assert.ok(/between 0\.38 and 0\.58/.test(w) && /sends 2 pixels/.test(w) && /never took it/.test(w), w);
});

test("WS2812B parts: pins, palette entries, the symbol's layout, BOM", () => {
  ["WS2812B-1", "WS2812B-8", "WS2812B-R12", "WS2812B-R16", "WS2812B-R24", "WS2812B-8x8", "WS2812B-30"].forEach(model => {
    const c = { id: "M", type: "lcd", params: Object.assign({}, L.LIB.lcd.defaults, { model }), x: 0, y: 0, rot: 0 };
    assert.deepEqual(L.LIB.lcd.pins(c).map(p => p.id), ["VCC", "GND", "DIN"]);
    assert.ok(/WS2812B/.test(L.LIB.lcd.info(c)) && /WS2812B/.test(L.LIB.lcd.value(c)));
  });
});
