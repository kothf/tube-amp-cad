/**
 * Character and graphic displays (sim-lcd.js, mcu-libs.js): each module driven from an Arduino or ESP32 sketch
 * through the real libraries' byte streams (LiquidCrystal, LiquidCrystal_I2C, Adafruit SSD1306/SH110X/PCD8544,
 * U8g2), the picture read back from the controller's memory, the warnings, and the board side: footprints
 * named by the module's pins and the 3D module standing on its header (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, T = globalThis.TubeLcd, B = globalThis.BoardCore, D = globalThis.Board3D;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

// parts { key: [type, params] }, nets { name: ["key.pin", …] } ("0" is ground); a pin left out gets a node of its own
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
const lit = (s, x, y) => { const a = y * s.w + x; return (s.px[a >> 3] >> (a & 7)) & 1; };
const count = (s, x0 = 0, x1 = s.w) => { let n = 0; for (let y = 0; y < s.h; y++) for (let x = x0; x < x1; x++) n += lit(s, x, y); return n; };
// a character module's glass read back as text: each cell matched against the ROM font (rows 0–6, the cursor line left out)
function text(s) {
  const lines = [];
  for (let r = 0; r < s.rows; r++) {
    let line = "";
    for (let c = 0; c < s.cols; c++) {
      const k = r * s.cols + c, on = (x, y) => { const b = k * 40 + y * 5 + x; return (s.px[b >> 3] >> (b & 7)) & 1; };
      let ch = "?";
      for (let code = 32; code < 128 && ch === "?"; code++) {
        let same = true;
        for (let y = 0; y < 7 && same; y++) for (let x = 0; x < 5 && same; x++) same = on(x, y) === ((T.FONT_A00[code * 8 + y] >> x) & 1);
        if (same) ch = String.fromCharCode(code);
      }
      line += ch;
    }
    lines.push(line.replace(/ +$/, ""));
  }
  return lines;
}
const run = (parts, nets, tStop) => { const r = E.transient(netlist(parts, nets), { tStop }); assert.ok(r.ok, r.error); return r; };
const uno = code => ["mcu", { board: "uno", code }], esp = code => ["mcu", { board: "esp32", code }];
const char4 = { "0": ["U.GND", "L.VSS", "L.RW", "L.K", "L.V0"], V5: ["U.5V", "L.VDD", "L.A"], RS: ["U.D12", "L.RS"], EN: ["U.D11", "L.E"], D4: ["U.D5", "L.D4"], D5: ["U.D4", "L.D5"], D6: ["U.D3", "L.D6"], D7: ["U.D2", "L.D7"] };
const LC = (begin, body) => `#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);\nvoid setup() { lcd.begin(${begin}); ${body} }\nvoid loop() {}`;

test("16×2 on LiquidCrystal's 4-bit bus: the text where setCursor put it", () => {
  const r = run({ U: uno(LC("16, 2", 'lcd.print("Hello, world!"); lcd.setCursor(3, 1); lcd.print(42);')), L: ["lcd", { model: "1602" }] }, char4, 0.25);
  const d = r.disp.L;
  assert.deepEqual(text(d.final), ["Hello, world!", "   42"]);
  assert.deepEqual(d.warnings, []);
  assert.ok(d.frames.length >= 1 && d.writes > 10);
});

test("20×4: lines 3 and 4 continue lines 1 and 2 in memory, setCursor reaches each", () => {
  const r = run({ U: uno(LC("20, 4", 'for (int i = 0; i < 4; i++) { lcd.setCursor(i, i); lcd.print("row"); lcd.print(i); }')), L: ["lcd", { model: "2004" }] }, char4, 0.25);
  assert.deepEqual(text(r.disp.L.final), ["row0", " row1", "  row2", "   row3"]);
});

test("16×1 is two halves of 8: begin(16, 1) shows only the first 8, begin(16, 2) and line 2 at 0x40 fill it", () => {
  const a = run({ U: uno(LC("16, 1", 'lcd.print("ABCDEFGHIJKLMNOP");')), L: ["lcd", { model: "1601" }] }, char4, 0.25);
  assert.deepEqual(text(a.disp.L.final), ["ABCDEFGH"]);
  const b = run({ U: uno(LC("16, 2", 'lcd.print("ABCDEFGH"); lcd.setCursor(0, 1); lcd.print("IJKLMNOP");')), L: ["lcd", { model: "1601" }] }, char4, 0.25);
  assert.deepEqual(text(b.disp.L.final), ["ABCDEFGHIJKLMNOP"]);
});

test("createChar: the character drawn from the sketch's own bytes", () => {
  const r = run({ U: uno(LC("8, 2", "byte h[8] = {0, 10, 31, 31, 14, 4, 0, 0}; lcd.createChar(0, h); lcd.setCursor(0, 0); lcd.write(byte(0));")), L: ["lcd", { model: "0802" }] }, char4, 0.25);
  const s = r.disp.L.final, row = y => [0, 1, 2, 3, 4].map(x => { const b = y * 5 + x; return (s.px[b >> 3] >> (b & 7)) & 1; }).join("");
  assert.deepEqual([1, 2, 3, 4, 5].map(row), ["01010", "11111", "11111", "01110", "00100"]);
});

test("I²C backpack: LiquidCrystal_I2C at 0x27 writes; a sketch at the wrong address gets nothing and a warning", () => {
  const nets = { "0": ["U.GND", "L.GND"], V5: ["U.5V", "L.VCC"], SDA: ["U.A4", "L.SDA"], SCL: ["U.A5", "L.SCL"] };
  const sk = a => uno(`#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(${a}, 16, 2);\nvoid setup() { lcd.init(); lcd.backlight(); lcd.print("I2C ok"); }\nvoid loop() {}`);
  const ok = run({ U: sk("0x27"), L: ["lcd", { iface: "i2c" }] }, nets, 1.3);
  assert.deepEqual(text(ok.disp.L.final), ["I2C ok", ""]);
  assert.ok(ok.disp.L.final.bl > 0, "backlight on");
  const bad = run({ U: sk("0x3F"), L: ["lcd", { iface: "i2c" }] }, nets, 1.3);
  assert.deepEqual(text(bad.disp.L.final), ["", ""]);
  assert.ok(bad.disp.L.warnings.some(w => /0x3F|0x3f/.test(w) && /0x27/.test(w)), bad.disp.L.warnings.join(" | "));
});

test("SSD1306 128×64 on Adafruit_SSD1306: text lit; begin() with no address asks 0x3D and is warned", () => {
  const nets = { "0": ["U.GND", "L.GND"], V5: ["U.5V", "L.VCC"], SDA: ["U.A4", "L.SDA"], SCL: ["U.A5", "L.SCL"] };
  const sk = beg => uno(`#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);\nvoid setup() { display.begin(${beg}); display.clearDisplay(); display.setTextColor(SSD1306_WHITE); display.setCursor(0, 0); display.print("OLED"); display.fillRect(0, 40, 20, 10, SSD1306_WHITE); display.display(); }\nvoid loop() {}`);
  const r = run({ U: sk("SSD1306_SWITCHCAPVCC, 0x3C"), L: ["lcd", { model: "SSD1306-64" }] }, nets, 0.2);
  const s = r.disp.L.final;
  assert.equal(count(s, 0, 128) > 200 + 10, true, "the box and the letters");
  assert.equal(lit(s, 5, 45), 1); assert.equal(lit(s, 25, 45), 0);
  assert.deepEqual(r.disp.L.warnings, []);
  const n = run({ U: sk("SSD1306_SWITCHCAPVCC"), L: ["lcd", { model: "SSD1306-64" }] }, nets, 0.2);
  assert.equal(count(n.disp.L.final), 0);
  assert.ok(n.disp.L.warnings.some(w => /0x3D/i.test(w)), n.disp.L.warnings.join(" | "));
});

test("SH1106 on U8g2's page loop: the 132-column memory shown from column 2", () => {
  const r = run({ U: uno(`#include <U8g2lib.h>\nU8G2_SH1106_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE);\nvoid setup() { u8g2.begin(); u8g2.firstPage(); do { u8g2.drawBox(0, 0, 4, 64); } while (u8g2.nextPage()); }\nvoid loop() {}`), L: ["lcd", { model: "SH1106" }] },
    { "0": ["U.GND", "L.GND"], V5: ["U.5V", "L.VCC"], SDA: ["U.A4", "L.SDA"], SCL: ["U.A5", "L.SCL"] }, 0.4);
  const s = r.disp.L.final;
  assert.equal(count(s), 4 * 64); assert.equal(lit(s, 0, 10), 1); assert.equal(lit(s, 3, 63), 1); assert.equal(lit(s, 4, 10), 0);
});

test("ST7920 on U8g2's 3-wire serial bus (PSB low): the frame where it was drawn", () => {
  const r = run({ U: uno(`#include <U8g2lib.h>\nU8G2_ST7920_128X64_F_SW_SPI u8g2(U8G2_R0, 13, 11, 10, 8);\nvoid setup() { u8g2.begin(); u8g2.clearBuffer(); u8g2.drawFrame(0, 0, 128, 64); u8g2.sendBuffer(); }\nvoid loop() {}`), L: ["lcd", { model: "ST7920" }] },
    { "0": ["U.GND", "L.VSS", "L.PSB", "L.BLK"], V5: ["U.5V", "L.VDD", "L.BLA"], CLK: ["U.D13", "L.E"], SID: ["U.D11", "L.RW"], CS: ["U.D10", "L.RS"], RST: ["U.D8", "L.RST"] }, 1.2);
  const s = r.disp.L.final;
  assert.equal(count(s), 2 * 128 + 2 * 62);
  assert.equal(lit(s, 0, 0) & lit(s, 127, 63) & lit(s, 0, 63) & lit(s, 127, 0), 1);
});

test("KS0108: U8g2 fills both 64-column halves through CS1 and CS2", () => {
  const r = run({ U: uno(`#include <U8g2lib.h>\nU8G2_KS0108_128X64_F u8g2(U8G2_R0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, U8X8_PIN_NONE, A0);\nvoid setup() { u8g2.begin(); u8g2.clearBuffer(); u8g2.drawBox(60, 8, 8, 8); u8g2.sendBuffer(); }\nvoid loop() {}`), L: ["lcd", { model: "KS0108" }], P: ["pot", {}] },
    { "0": ["U.GND", "L.VSS", "L.RW", "L.K", "P.1"], V5: ["U.5V", "L.VDD", "L.A"], VEE: ["L.VEE", "P.2"], V0: ["L.V0", "P.W"], ...Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(i => ["D" + i, ["U.D" + (i + 2), "L.D" + i]])), EN: ["U.D10", "L.E"], DI: ["U.D11", "L.DI"], CS1: ["U.D12", "L.CS1"], CS2: ["U.D13", "L.CS2"], RST: ["U.A0", "L.RST"] }, 1.2);
  const s = r.disp.L.final;
  assert.equal(count(s, 60, 64), 32, "left half"); assert.equal(count(s, 64, 68), 32, "right half"); assert.equal(count(s), 64);
});

test("Nokia 5110 on an ESP32 (Adafruit_PCD8544, software SPI at 3.3 V)", () => {
  const r = run({ U: esp(`#include <SPI.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_PCD8544.h>\nAdafruit_PCD8544 display = Adafruit_PCD8544(18, 23, 4, 15, 2);\nvoid setup() { display.begin(); display.clearDisplay(); display.drawRect(0, 0, 84, 48, BLACK); display.display(); }\nvoid loop() {}`), L: ["lcd", { model: "PCD8544" }] },
    { "0": ["U.GND", "L.GND"], V3: ["U.3V3", "L.VCC", "L.BL"], CLK: ["U.IO18", "L.CLK"], DIN: ["U.IO23", "L.DIN"], DC: ["U.IO4", "L.DC"], CE: ["U.IO15", "L.CE"], RST: ["U.IO2", "L.RST"] }, 0.3);
  const s = r.disp.L.final;
  assert.equal(count(s), 2 * 84 + 2 * 46);
  assert.deepEqual(r.disp.L.warnings, []);
});

test("an unpowered module shows nothing", () => {
  const nets = { ...char4, V5: ["U.5V", "L.A"] };
  const r = run({ U: uno(LC("16, 2", 'lcd.print("x");')), L: ["lcd", { model: "1602" }] }, nets, 0.1);
  assert.deepEqual(text(r.disp.L.final), ["", ""]);
});

test("footprints: a pad for each pin, named by it, pin 1 square; holes; the I²C backpack's four pads", () => {
  for (const id of T.ORDER) {
    const m = T.MODELS[id], f = B.footprint(`LCD-${id}`);
    assert.ok(f, id);
    assert.deepEqual(f.pads.map(p => p.name), T.pinsOf(m, {}), id);
    assert.equal(f.pads[0].shape, "rect", `${id}: pin 1 square`);
    assert.equal((f.holes || []).length, m.holes ? 4 : 0, id);
    if (m.kind === "char") assert.deepEqual(B.footprint(`LCD-${id}-I2C`).pads.map(p => p.name), ["GND", "VCC", "SDA", "SCL"]);
  }
  const c = { type: "lcd", params: { ...L.LIB.lcd.defaults, model: "2004", iface: "i2c" } };
  assert.ok(L.LIB.lcd.pins(c).length === 4);
});

test("3D: the module on its header, its glass over the visible area, a lead into each pad", () => {
  for (const name of ["LCD-1602", "LCD-1602-I2C", "LCD-SSD1306-64", "LCD-PCD8544", "LCD-ST7920"]) {
    const fp = B.footprint(name), g = { ref: "DS1", type: "lcd", fp, members: [{ params: { backlight: "blue" } }], place: { x: 50, y: 50, rot: 0, side: "F" } };
    const sol = D.partBodies(g, 1.6, {}), top = Math.max(...sol.flatMap(s => s.verts.map(v => v[2] - 1.6)));
    const oled = /SSD|SH/.test(name);
    assert.ok(top > 11.6 && top < (oled ? 13.5 : 19), `${name}: ${top.toFixed(1)} mm tall`);
    assert.ok(sol.filter(s => s.color === D.COLORS.lead).length >= fp.pads.length, `${name}: leads`);
  }
});

test("the Code tab's display examples run and draw", () => {
  const src = readFileSync(new URL("../cad-mcu.js", import.meta.url), "utf8"), ex = id => { const m = new RegExp(`id: "${id}"[^\`]*\`([^\`]*)\``).exec(src); return m[1].replace(/\\\\/g, "\\"); };
  const iic = (u, sda, scl, v) => ({ "0": ["U.GND", "L.GND", "R.2"], [v]: ["U." + v, "L.VCC", "R.1"], SDA: ["U." + sda, "L.SDA"], SCL: ["U." + scl, "L.SCL"] });
  const a = run({ U: uno(ex("lcd1602")), L: ["lcd", { model: "1602" }] }, char4, 0.3);
  assert.equal(text(a.disp.L.final)[0], "Bias monitor");
  const b = run({ U: uno(ex("lcdi2c")), L: ["lcd", { iface: "i2c" }], R: ["resistor", { r: 1e9 }] }, iic("U", "A4", "A5", "5V"), 1.4);
  assert.equal(text(b.disp.L.final)[0], "B+ supply");
  const c = run({ U: uno(ex("oled")), L: ["lcd", { model: "SSD1306-64" }], R: ["resistor", { r: 1e9 }] }, iic("U", "A4", "A5", "5V"), 0.2);
  assert.ok(count(c.disp.L.final) > 300, "frame and text");
  const d = run({ U: esp(ex("u8g2")), L: ["lcd", { model: "SSD1306-64" }], R: ["resistor", { r: 1e9 }] }, iic("U", "IO21", "IO22", "3V3"), 0.3);
  assert.ok(count(d.disp.L.final) > 300, "U8g2 frame");
  for (const r of [a, b, c, d]) assert.ok(!r.mcu.U.error, r.mcu.U.error);
});

test("a yellow-green backlight straight on 5 V is warned with the resistor it needs; with the resistor it is quiet", () => {
  const sk = uno(LC("16, 2", 'lcd.print("x");'));
  const bare = run({ U: sk, L: ["lcd", { model: "1602", backlight: "yg" }] }, char4, 0.1);
  assert.ok(bare.disp.L.warnings.some(w => /backlight LED takes \d+ mA, over its 100 mA: give it a series resistor of about [\d.]+ Ω/.test(w)), bare.disp.L.warnings.join(" | "));
  const nets = { ...char4, V5: ["U.5V", "L.VDD", "R.1"], BL: ["R.2", "L.A"] };
  const ok = run({ U: sk, L: ["lcd", { model: "1602", backlight: "yg" }], R: ["resistor", { r: 8.2 }] }, nets, 0.1);
  assert.deepEqual(ok.disp.L.warnings, []);
  assert.ok(ok.disp.L.final.bl > 0.8, `lit (${ok.disp.L.final.bl})`);
});
