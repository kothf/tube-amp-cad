/**
 * LED display drivers (sim-lcd.js, mcu-libs.js): MAX7219 modules (8×8 matrix, 4-in-1 32×8, 8-digit 7-segment) driven
 * by LedControl, HT16K33 backpacks (8×8 matrix, 4-digit 7-segment) by Adafruit LED Backpack, each read back from the
 * chip's registers as the module shows them; the chips' own rules (power-up shutdown, scan limit, standby, address,
 * VIH 3.5 V), the supply current by the lit LEDs, and the board side (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, T = globalThis.TubeLcd, B = globalThis.BoardCore, D = globalThis.Board3D;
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
const uno = code => ["mcu", { board: "uno", code }];
const lit = (s, x, y) => { const a = y * s.w + x; return (s.px[a >> 3] >> (a & 7)) & 1; };
const rows = s => { const out = []; for (let y = 0; y < s.h; y++) { let l = ""; for (let x = 0; x < s.w; x++) l += lit(s, x, y) ? "#" : "."; out.push(l); } return out; };
const spiNets = { "0": ["U.GND", "M.GND"], V5: ["U.5V", "M.VCC"], DIN: ["U.D12", "M.DIN"], CLK: ["U.D11", "M.CLK"], CS: ["U.D10", "M.CS"] };
const i2cNets = { "0": ["U.GND", "M.GND"], V5: ["U.5V", "M.VCC"], SDA: ["U.A4", "M.SDA"], SCL: ["U.A5", "M.SCL"] };
const LCTL = (n, body) => `#include <LedControl.h>\nLedControl lc(12, 11, 10, ${n});\nvoid setup() { ${body} }\nvoid loop() {}`;

test("MAX7219 8×8 from LedControl: setRow and setLed where they are, current by the lit dots", () => {
  const r = run({ U: uno(LCTL(1, "lc.shutdown(0, false); lc.setIntensity(0, 15); lc.clearDisplay(0); lc.setRow(0, 0, 0b10000001); lc.setLed(0, 3, 4, true);")), M: ["lcd", { model: "MAX7219-8x8" }] }, spiNets, 0.05);
  const d = r.disp.M;
  assert.deepEqual(rows(d.final), ["#......#", "........", "........", "....#...", "........", "........", "........", "........"]);
  assert.deepEqual(d.warnings, []);
  assert.ok(Math.abs(d.final.bright - 31 / 32) < 1e-9);
});

test("MAX7219 power-up: shut down until register C, and LedControl's set-up scans all 8 rows", () => {
  const off = run({ U: uno(LCTL(1, "lc.setRow(0, 2, 0xff);")), M: ["lcd", { model: "MAX7219-8x8" }] }, spiNets, 0.05).disp.M;
  assert.equal(rows(off.final).join("").includes("#"), false);
  assert.ok(off.warnings.some(w => /shut down/.test(w)), off.warnings.join("; "));
  const d = T.make({ id: "X", model: "MAX7219-8x8", keys: ["DIN", "CS", "CLK"] });
  // raw words: leave shutdown, then digit 5 = 0x0F; power-up scans digit 0 only, so row 5 stays dark and Checks say so
  let t = 0; const lv = { DIN: 0, CS: 1, CLK: 0 };
  const send = w => { lv.CS = 0; d.sample(lv, t += 1e-6, 5); for (let i = 15; i >= 0; i--) { lv.DIN = (w >> i) & 1; lv.CLK = 0; d.sample(lv, t += 1e-6, 5); lv.CLK = 1; d.sample(lv, t += 1e-6, 5); } lv.CLK = 0; d.sample(lv, t += 1e-6, 5); lv.CS = 1; d.sample(lv, t += 1e-6, 5); };
  d.sample(lv, 0, 5);
  send(0x0c01); send(0x060f);
  assert.equal(rows(d.picture())[5], "........");
  send(0x0b07);
  assert.equal(rows(d.picture())[5], "....####");
  send(0x0b00);
  assert.ok(d.report().warnings.some(w => /scan limit/.test(w)));
});

test("MAX7219 4-in-1: LedControl devices 0–3 from the right, each chip its own word", () => {
  const body = "for (int i = 0; i < 4; i++) { lc.shutdown(i, false); lc.setIntensity(i, 4); } lc.setLed(0, 0, 7, true); lc.setLed(3, 7, 0, true); lc.setColumn(1, 0, 0xff);";
  const d = run({ U: uno(LCTL(4, body)), M: ["lcd", { model: "MAX7219-32x8" }] }, spiNets, 0.2).disp.M;
  const g = rows(d.final);
  assert.equal(g[0][31], "#", "device 0 is the right-hand matrix");
  assert.equal(g[7][0], "#", "device 3 the left-hand one");
  for (let y = 0; y < 8; y++) assert.equal(g[y][16], "#", "device 1's column 0");
  assert.deepEqual(d.warnings, []);
  assert.ok(Math.abs(d.final.bright - 9 / 32) < 1e-9);
});

test("MAX7219 8 digits: setDigit and setChar from the right, the decimal point", () => {
  const body = "lc.shutdown(0, false); lc.setDigit(0, 0, 7, false); lc.setDigit(0, 1, 3, true); lc.setChar(0, 7, 'H', false); lc.setChar(0, 6, '-', false);";
  const d = run({ U: uno(LCTL(1, body)), M: ["lcd", { model: "MAX7219-7SEG8" }] }, spiNets, 0.05).disp.M;
  // a = bit 0 … g = bit 6, dp bit 7: 7 = a b c, 3. = a b c d g + dp, H = b c e f g, − = g
  assert.deepEqual([...d.final.segs], [0x76, 0x40, 0, 0, 0, 0, 0x4f | 0x80, 0x07]);
});

test("MAX7219 inputs: VIH 3.5 V whatever the supply, so 3.3 V logic is not enough", () => {
  const th = T.make({ id: "X", model: "MAX7219-8x8", keys: [] }).thresholds(5);
  assert.deepEqual(th, [0.8, 3.5]);
});

test("HT16K33 8×8 backpack from Adafruit_8x8matrix: GFX drawing, rotation, brightness, blink", () => {
  const code = `#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_LEDBackpack.h>\nAdafruit_8x8matrix m;\nvoid setup() { m.begin(0x70); m.clear(); m.drawPixel(0, 0, LED_ON); m.drawLine(0, 7, 7, 7, LED_ON); m.setBrightness(5); m.blinkRate(HT16K33_BLINK_1HZ); m.writeDisplay(); }\nvoid loop() {}`;
  const d = run({ U: uno(code), M: ["lcd", { model: "HT16K33-8x8", addr: "70" }] }, i2cNets, 0.05).disp.M;
  assert.deepEqual(rows(d.final), ["#.......", "........", "........", "........", "........", "........", "........", "########"]);
  assert.equal(d.final.bright, 6 / 16);
  assert.equal(d.final.blink, 1);
  assert.deepEqual(d.warnings, []);
});

test("HT16K33 4-digit backpack from Adafruit_7segment: numbers right-aligned, floats, the colon", () => {
  const S = body => `#include <Wire.h>\n#include <Adafruit_LEDBackpack.h>\nAdafruit_7segment s;\nvoid setup() { s.begin(0x71); ${body} s.writeDisplay(); }\nvoid loop() {}`;
  const show = body => run({ U: uno(S(body)), M: ["lcd", { model: "HT16K33-7SEG4", addr: "71" }] }, i2cNets, 0.05).disp.M;
  const a = show("s.print(42); s.drawColon(true);");
  assert.deepEqual([...a.final.segs], [0, 0, 0x66, 0x5b]);
  assert.equal(a.final.colon, 1);
  assert.deepEqual(a.warnings, []);
  const b = show("s.print(3.14159);");
  assert.deepEqual([...b.final.segs], [0, 0x4f | 0x80, 0x06, 0x66], "3.14: two decimals by default");
  const c = show('s.print("Err"); s.writeDigitNum(4, 0xB);');
  assert.deepEqual([...c.final.segs], [0x79, 0x50, 0x50, 0x7c]);
  const e = show("s.print(-12345);");
  assert.deepEqual([...e.final.segs], [0x40, 0x40, 0x40, 0x40], "too big: printError's dashes");
});

test("HT16K33: the wrong address is found, bytes before 0x21 are lost, the display left off is said", () => {
  const code = a => `#include <Wire.h>\n#include <Adafruit_LEDBackpack.h>\nAdafruit_8x8matrix m;\nvoid setup() { m.begin(${a}); m.fillScreen(1); m.writeDisplay(); }\nvoid loop() {}`;
  const d = run({ U: uno(code("0x72")), M: ["lcd", { model: "HT16K33-8x8", addr: "70" }] }, i2cNets, 0.05);
  assert.ok(d.disp.M.warnings.some(w => /0x72.*0x70/.test(w)), d.disp.M.warnings.join("; "));
  const s = T.ht16k33(T.MODELS["HT16K33-8x8"]);
  s.byte(0x00); s.byte(0xff);
  assert.equal(s.lost, 1, "RAM pointer in standby is ignored");
  s.stop(); s.byte(0x21); s.stop(); s.byte(0x00); s.byte(0xff); s.stop();
  assert.equal(s.ram[0], 0xff); assert.equal(s.pixel(1, 0), 0, "display still off");
  s.byte(0x81); s.stop(); assert.equal(s.pixel(1, 0), 1);
});

test("supply current: MAX7219 shut down 150 µA, all 64 dots at full intensity about 8 mA + 8 × 38 mA × 31/32", () => {
  const s = T.max7219(T.MODELS["MAX7219-8x8"]);
  assert.equal(s.ledCurrent(), 0);
  const w = x => { for (let i = 15; i >= 0; i--) s.clock((x >> i) & 1); s.load(); };
  w(0x0c01); w(0x0b07); w(0x0f01);
  assert.ok(Math.abs(s.ledCurrent() - 64 * 0.038 * 31 / 32 / 8) < 1e-9);
  const h = T.ht16k33(T.MODELS["HT16K33-8x8"]);
  h.byte(0x21); h.stop(); h.byte(0x81); h.stop(); h.byte(0x00); for (let i = 0; i < 16; i++) h.byte(i % 2 ? 0 : 0xff); h.stop();
  assert.ok(Math.abs(h.ledCurrent() - 64 * 0.025 / 9) < 1e-9);
});

test("board: header pads named by the pins, the module on its header with its LED blocks in 3D", () => {
  for (const id of ["MAX7219-8x8", "MAX7219-32x8", "MAX7219-7SEG8", "HT16K33-8x8", "HT16K33-7SEG4"]) {
    const m = T.MODELS[id], fp = B.footprint(`LCD-${id}`);
    assert.ok(fp, id);
    assert.deepEqual(fp.pads.map(p => p.name), m.pins, id);
    fp.pads.forEach(p => assert.ok(Math.abs(p.x) <= m.pcb[0] / 2 && Math.abs(p.y) <= m.pcb[1] / 2, `${id} pad ${p.name} inside the PCB`));
    const g = { ref: "DS1", type: "lcd", fp, members: [{ params: { model: id } }], place: { x: 80, y: 50, rot: 0, side: "F" } };
    const sol = D.partBodies(g, 1.6, {}), top = Math.max(...sol.flatMap(s => s.verts.map(v => v[2] - 1.6)));
    assert.ok(top > 18 && top < 21, `${id}: ${top.toFixed(1)} mm tall`);
    assert.ok(sol.filter(s => s.color === D.COLORS.lead).length >= fp.pads.length, `${id}: leads`);
  }
  assert.equal(L.LIB.lcd.pins({ type: "lcd", params: { ...L.LIB.lcd.defaults, model: "HT16K33-7SEG4" } }).length, 4);
});

// TLC5916 (TI SLVS695): a logic chip with constant-current sinks. Pins by name, LEDs from vled through the outputs
function tlc(opts) {
  let n = 1; const P = {}, node = k => (P[k] ??= n++), els = [];
  const pins = { VCC: node("vdd"), GND: 0, SDI: node("sdi"), CLK: node("clk"), LE: node("le"), OE: node("oe"), REXT: node("rext"), SDO: node("sdo") };
  for (let i = 0; i < 8; i++) pins["OUT" + i] = node("o" + i);
  els.push({ id: "VDD", kind: "V", nodes: [pins.VCC, 0], v: opts.vdd || 5 }, { id: "RX", kind: "R", nodes: [pins.REXT, 0], r: opts.rext });
  const src = (id, k, w) => els.push(typeof w === "number" ? { id, kind: "V", nodes: [pins[k], 0], v: w } : { id, kind: "V", nodes: [pins[k], 0], v: 0, tw: Object.assign({ type: "pulse", tr: 1e-8, tf: 1e-8, per: 1 }, w) });
  src("VS", "SDI", opts.sdi ?? 5); src("VC", "CLK", opts.clk ?? { v1: 0, v2: 5, td: 1e-6, pw: 1e-6 }); src("VL", "LE", opts.le ?? 5); src("VO", "OE", opts.oe ?? 0);
  // OUT0 (the bit clocked in): held at vout by a source (its current read), or with res, 100 Ω to 5 V
  if (opts.res) els.push({ id: "RL", kind: "R", nodes: [pins.OUT0, node("vled")], r: 100 }, { id: "VLED", kind: "V", nodes: [node("vled"), 0], v: 5 });
  else els.push({ id: "VOUT", kind: "V", nodes: [pins.OUT0, 0], v: opts.vout ?? 1 });
  L.LIB.logic.build({ id: "U", type: "logic", label: "DD1", params: { model: "TLC5916" } }, p => pins[p], () => n++, els);
  const r = E.transient({ nodeCount: n, elements: els }, { tStop: opts.t || 4e-6, maxStep: 1e-8 });
  assert.ok(r.ok, r.error);
  const last = a => a[a.length - 1];
  return { r, pins, iout: opts.res ? null : -last(r.currents.VOUT), v: k => last(r.nodes[pins[k]]), idd: -last(r.currents.VDD) };
}

test("TLC5916: IOUT = 18.75 V / Rext above the knee (26 mA at 720 Ω and 0.6 V, 52 mA at 360 Ω and 0.8 V), IDD with it", () => {
  const a = tlc({ rext: 720, vout: 0.6 }), b = tlc({ rext: 360, vout: 0.8 }), c = tlc({ rext: 720, vout: 3 });
  assert.ok(Math.abs(a.iout - 0.026) < 0.026 * 0.06, `${(a.iout * 1e3).toFixed(2)} mA`);
  assert.ok(Math.abs(b.iout - 0.052) < 0.052 * 0.06, `${(b.iout * 1e3).toFixed(2)} mA`);
  assert.ok(Math.abs(c.iout - a.iout) < 0.02 * a.iout, "flat above the knee");
  const knee = tlc({ rext: 720, vout: 0.15 });
  assert.ok(knee.iout < 0.6 * a.iout, "under the knee it falls");
  // IDD: 5 mA + 1.7 × the reference (TI: 8 mA typical at 720 Ω), the output's current is the LED supply's
  assert.ok(a.idd > 7e-3 && a.idd < 9e-3, `${(a.idd * 1e3).toFixed(2)} mA`);
  const off = tlc({ rext: 720, vout: 3, sdi: 0 });
  assert.ok(off.iout < 1e-6, "a 0 bit: off");
});

test("TLC5916: LE high lets the outputs follow, low holds them; OE high blanks; SDO the last stage; 300 ns on, 65 ns off", () => {
  const held = tlc({ rext: 720, le: 0 });
  assert.ok(held.iout < 1e-6, "LE low: the clocked bit stays in the stages");
  const blank = tlc({ rext: 720, oe: 5 });
  assert.ok(blank.iout < 1e-6, "OE high: off");
  const on = tlc({ rext: 720, t: 3e-6, res: true }), y = on.r.nodes[on.pins.OUT0], t = on.r.t;
  let at = null; for (let i = 1; i < t.length; i++) if (y[i - 1] > 2.5 && y[i] <= 2.5) { at = t[i] - 1e-6; break; }
  assert.ok(at > 280e-9 && at < 340e-9, `on after ${(at * 1e9).toFixed(0)} ns`);
  // eight more clocks: the first 1 reaches SDO after the 8th
  const sdo = tlc({ rext: 720, clk: { v1: 0, v2: 5, td: 1e-6, pw: 0.5e-6, per: 1e-6 }, t: 9.2e-6 }), s = sdo.r.nodes[sdo.pins.SDO];
  let rise = null; for (let i = 1; i < sdo.r.t.length; i++) if (s[i - 1] < 2.5 && s[i] >= 2.5) { rise = sdo.r.t[i]; break; }
  assert.ok(rise > 8e-6 && rise < 8.1e-6, `SDO at ${(rise * 1e6).toFixed(3)} µs`);
  // OE high from 3 µs: off after about 65 ns
  const ob = tlc({ rext: 720, oe: { v1: 0, v2: 5, td: 3e-6, pw: 1 }, t: 3.5e-6, res: true }), z = ob.r.nodes[ob.pins.OUT0];
  let offAt = null; for (let i = 1; i < ob.r.t.length; i++) if (ob.r.t[i] > 3e-6 && z[i - 1] < 2.5 && z[i] >= 2.5) { offAt = ob.r.t[i] - 3e-6; break; }
  assert.ok(offAt > 50e-9 && offAt < 110e-9, `off after ${(offAt * 1e9).toFixed(0)} ns`);
});

test("TLC5916: pins as in its DIP-16 / SOIC-16, the symbol names them", () => {
  const m = L.LOGIC_ICS.TLC5916, nums = L.logicPinOrder(m).map((id, i) => [id, m.units[0][i]]);
  assert.deepEqual(Object.fromEntries(nums), { SDI: 2, CLK: 3, LE: 4, OE: 13, OUT0: 5, OUT1: 6, OUT2: 7, OUT3: 8, OUT4: 9, OUT5: 10, OUT6: 11, OUT7: 12, SDO: 14, REXT: 15 });
  assert.equal(m.vccPin, "16"); assert.equal(m.gndPin, "1");
  const c = { id: "U", type: "logic", label: "DD1", params: { ...L.LIB.logic.defaults, model: "TLC5916" }, x: 0, y: 0, rot: 0 };
  const pins = L.LIB.logic.pins(c);
  assert.ok(pins.find(p => p.id === "REXT" && /18\.75 V/.test(p.name)), "R-EXT is drawn and named");
  assert.ok(L.logicSpice("TLC5916", "X").some(l => /^Bc_OUT0 OUT0 GND I=/.test(l)), "the SPICE export sinks a current");
});
