/**
 * The logic view's protocol decoders (logic-decode.js) and what they read from: hand-made lines for every
 * corner (no answer, a repeated start, the four SPI modes, parity, a wrong baud rate, an empty 1-Wire bus),
 * then real runs, where a sketch's libraries talk to a display and to chips and the board's pins are
 * recorded edge by edge inside each transfer (sim-digital.js) (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "logic-decode.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, D = globalThis.LogicDecode;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

// lines drawn by hand: set(name, level) at the pen's time, go(dt) moves the pen
function pen(names) {
  const sig = {}; names.forEach(n => { sig[n] = { t: [0], v: [1] }; });
  const p = { t: 1e-4, sig, set(n, v) { const s = sig[n]; if (s.v[s.v.length - 1] !== v) { s.t.push(p.t); s.v.push(v); } return p; }, go(dt) { p.t += dt; return p; } };
  return p;
}
// an I²C master and slave at 100 kHz: bytes as [value, ack]
function i2cBytes(p, bytes, opt = {}) {
  const q = 2.5e-6;
  if (opt.restart) { p.set("sda", 1).go(q).set("scl", 1).go(q); }
  p.set("sda", 0).go(q).set("scl", 0).go(q);
  for (const [b, ack] of bytes) {
    for (let i = 7; i >= -1; i--) { p.set("sda", i < 0 ? (ack ? 0 : 1) : (b >> i) & 1).go(q).set("scl", 1).go(2 * q).set("scl", 0).go(q); }
  }
  if (opt.stop !== false) p.set("sda", 0).go(q).set("scl", 1).go(q).set("sda", 1).go(4 * q);
}
function spiBytes(p, bytes, { mode = 0, lsb = false, half = 1e-6, n = 8 } = {}) {
  const cpol = mode >> 1, cpha = mode & 1;
  for (const [o, i] of bytes) for (let k = 0; k < n; k++) {
    const bit = lsb ? k : n - 1 - k, put = () => p.set("mosi", (o >> bit) & 1).set("miso", (i >> bit) & 1);
    if (!cpha) { put(); p.go(half).set("sck", 1 - cpol).go(half).set("sck", cpol); }
    else { p.set("sck", 1 - cpol); put(); p.go(half).set("sck", cpol).go(half); }
  }
}
function uartBytes(p, text, { baud = 9600, parity = "N", bits = 8, name = "tx", hi = 1 } = {}) {
  const bit = 1 / baud, lo = 1 - hi;
  for (const ch of text) {
    const c = typeof ch === "number" ? ch : ch.charCodeAt(0); let ones = 0;
    p.set(name, lo).go(bit);
    for (let b = 0; b < bits; b++) { const x = (c >> b) & 1; ones += x; p.set(name, x ? hi : lo).go(bit); }
    if (parity !== "N") p.set(name, ((ones & 1) ^ (parity === "O" ? 1 : 0)) ? hi : lo).go(bit);
    p.set(name, hi).go(bit);
  }
}

test("I²C: a write, a read after a repeated start, an address nobody answers, a byte refused", () => {
  const p = pen(["scl", "sda"]);
  i2cBytes(p, [[0x3c << 1, 1], [0x00, 1], [0xaf, 1]]);
  p.go(1e-4);
  i2cBytes(p, [[0x48 << 1, 1], [0x01, 1]], { stop: false });
  i2cBytes(p, [[(0x48 << 1) | 1, 1], [0x12, 1], [0x34, 0]], { restart: true });
  p.go(1e-4);
  i2cBytes(p, [[0x50 << 1, 0]]);
  p.go(1e-4);
  i2cBytes(p, [[0x20 << 1, 1], [0x07, 0]]);
  const r = D.i2c(p.sig.scl, p.sig.sda);
  assert.deepEqual(r.frames.map(f => f.text), ["0x3C write: 00 AF", "0x48 write: 01", "0x48 read: 12 34", "0x50 write (no answer)", "0x20 write: 07"]);
  assert.deepEqual(r.frames.map(f => !!f.bad), [false, false, false, true, true], "no answer and a refused byte are errors; a master's own NACK at the end of a read is not");
  assert.deepEqual(r.items.filter(q => q.kind !== "data" && q.kind !== "addr").map(q => q.text), ["S", "P", "S", "Sr", "P", "S", "P", "S", "P"]);
  const a = r.items.find(q => q.kind === "addr");
  assert.deepEqual([a.addr, a.read, a.ack, a.text], [0x3c, false, true, "3C W"]);
  assert.ok(r.items.every(q => q.t1 >= q.t0) && r.frames.every((f, i) => i === 0 || f.t0 >= r.frames[i - 1].t1), "in time order");
  // a line that never starts: nothing, and no error
  assert.deepEqual(D.i2c({ t: [0], v: [1] }, { t: [0, 1e-3], v: [1, 1] }).frames, []);
  // a line not driven (2) reads as high, the idle level of a pulled-up bus
  const x = pen(["scl", "sda"]); x.sig.scl.v[0] = 2; x.sig.sda.v[0] = 2; i2cBytes(x, [[0x27 << 1, 1]]);
  assert.deepEqual(D.i2c(x.sig.scl, x.sig.sda).frames.map(f => f.text), ["0x27 write"]);
});

test("SPI: the four modes, the low bit first, 16 bits, CS framing and groups without one", () => {
  for (const mode of [0, 1, 2, 3]) {
    const p = pen(["sck", "mosi", "miso", "cs"]); p.sig.sck.v[0] = mode >> 1;
    p.set("cs", 0).go(1e-6); spiBytes(p, [[0x9f, 0x00], [0x00, 0xef], [0xa5, 0x5a]], { mode }); p.go(1e-6).set("cs", 1).go(5e-5);
    p.set("cs", 0).go(1e-6); spiBytes(p, [[0x06, 0xff]], { mode }); p.go(1e-6).set("cs", 1);
    const r = D.spi(p.sig.sck, p.sig.mosi, p.sig.miso, p.sig.cs, { mode });
    assert.deepEqual(r.frames.map(f => f.text), ["out 9F 00 A5 · in 00 EF 5A", "out 06 · in FF"], `mode ${mode}`);
    assert.deepEqual(r.notes, []);
  }
  const p = pen(["sck", "mosi", "miso"]); p.sig.sck.v[0] = 0;
  spiBytes(p, [[0xa5, 0], [0x01, 0]], { lsb: true }); p.go(1e-3); spiBytes(p, [[0x80, 0]], { lsb: true });
  assert.deepEqual(D.spi(p.sig.sck, p.sig.mosi, null, null, { lsb: true }).frames.map(f => f.text), ["out A5 01", "out 80"], "a pause splits the groups when there is no CS");
  assert.deepEqual(D.spi(p.sig.sck, p.sig.mosi, null, null, {}).frames.map(f => f.text), ["out A5 80", "out 01"], "read the high bit first, the same lines give other bytes");
  const w = pen(["sck", "mosi", "miso", "cs"]); w.sig.sck.v[0] = 0;
  w.set("cs", 0).go(1e-6); spiBytes(w, [[0xbeef, 0x1234]], { n: 16 }); w.set("cs", 1);
  assert.deepEqual(D.spi(w.sig.sck, w.sig.mosi, w.sig.miso, w.sig.cs, { bits: 16 }).frames.map(f => f.text), ["out BEEF · in 1234"]);
  // CS let go in the middle of a byte: said
  const h = pen(["sck", "mosi", "miso", "cs"]); h.sig.sck.v[0] = 0;
  h.set("cs", 0).go(1e-6); spiBytes(h, [[0xff, 0]]); h.set("mosi", 1).go(1e-6).set("sck", 1).go(1e-6).set("sck", 0).go(1e-6).set("cs", 1);
  assert.match(D.spi(h.sig.sck, h.sig.mosi, h.sig.miso, h.sig.cs).notes.join(" "), /CS rose in the middle of a byte/);
});

test("Serial: text by lines, the baud rate found, parity, an inverted line, a wrong rate said", () => {
  const p = pen(["tx"]);
  uartBytes(p, "T=21.5\r\nok\n"); p.go(0.2); uartBytes(p, [0x00, 0xff, 0x41]);
  const r = D.uart(p.sig.tx);
  assert.equal(r.baud, 9600, "from the shortest pulse");
  assert.deepEqual(r.frames.map(f => f.text), ["T=21.5", "ok", "\\x00\\xFFA"]);
  assert.equal(r.items.length, 14);
  assert.deepEqual([r.items[0].value, r.items[0].text], [0x54, "T 54"]);
  for (const baud of [300, 31250, 115200, 1000000]) { const q = pen(["tx"]); uartBytes(q, "Uart\n", { baud }); const d = D.uart(q.sig.tx); assert.equal(d.baud, baud); assert.deepEqual(d.frames.map(f => f.text), ["Uart"]); }
  for (const parity of ["E", "O"]) {
    const q = pen(["tx"]); uartBytes(q, "abc\n", { parity });
    assert.deepEqual(D.uart(q.sig.tx, { baud: 9600, parity }).frames.map(f => [f.text, !!f.bad]), [["abc", false]]);
    assert.ok(D.uart(q.sig.tx, { baud: 9600, parity: parity === "E" ? "O" : "E" }).items.every(x => x.bad && /parity/.test(x.text)), "the other parity: every byte wrong");
  }
  const inv = pen(["tx"]); inv.sig.tx.v[0] = 0; uartBytes(inv, "RS232\n", { hi: 0 });
  assert.deepEqual(D.uart(inv.sig.tx, { baud: 9600, invert: true }).frames.map(f => f.text), ["RS232"]);
  // read at the wrong rate: rubbish, and the note asks about the baud rate
  for (const b of [2400, 4800, 19200, 38400]) assert.deepEqual(D.uart(p.sig.tx, { baud: b }).notes, [`The shortest pulse on the line is a bit at 9600 baud: is ${b} right?`]);
  assert.deepEqual(D.uart(p.sig.tx, { baud: 9600 }).notes, []);
  // the right rate, but seven bits where eight are sent: no stop bit where one should be
  assert.match(D.uart((q => (uartBytes(q, "\xff\x80\xc1\xff\x80\xc1"), q.sig.tx))(pen(["tx"])), { baud: 9600, bits: 7, parity: "E" }).notes.join(" "), /have no stop bit or the wrong parity: is the baud rate 9600\?/);
  assert.deepEqual(D.uart({ t: [0], v: [1] }).notes, ["Nothing moves on this line"]);
});

test("1-Wire: reset and presence, the commands by name, a DS18B20's temperature, an empty bus", () => {
  const p = pen(["dq"]);
  const reset = present => { p.set("dq", 0).go(480e-6).set("dq", 1).go(30e-6); if (present) p.set("dq", 0).go(110e-6).set("dq", 1); p.go(300e-6); };
  const wr = b => { for (let i = 0; i < 8; i++) { const x = (b >> i) & 1; p.set("dq", 0).go(x ? 8e-6 : 62e-6).set("dq", 1).go(x ? 62e-6 : 8e-6); } };
  reset(true); wr(0xcc); wr(0x44); p.go(0.1);
  reset(true); wr(0xcc); wr(0xbe); [0x91, 0x01, 0x4b, 0x46, 0x7f, 0xff, 0x0f, 0x10, 0x25].forEach(wr); p.go(0.01);
  reset(true); wr(0xcc); wr(0xbe); [0x5e, 0xff].forEach(wr); p.go(0.01);
  reset(false);
  const r = D.onewire(p.sig.dq);
  assert.deepEqual(r.frames.map(f => f.text), [
    "Reset, presence: CC (Skip ROM) 44 (Convert T)",
    "Reset, presence: CC (Skip ROM) BE (Read scratchpad) 91 01 4B 46 7F FF 0F 10 25 = 25.06 °C",
    "Reset, presence: CC (Skip ROM) BE (Read scratchpad) 5E FF = -10.13 °C",
    "Reset, no presence"]);
  assert.deepEqual(r.frames.map(f => !!f.bad), [false, false, false, true]);
  assert.equal(r.items.filter(q => q.kind === "reset").length, 4);
});

test("a voltage as a line: 30 and 70 % of its swing, the edge where it crosses the threshold", () => {
  const t = [], y = []; for (let i = 0; i <= 400; i++) { t.push(i * 1e-5); y.push(i < 100 ? 0.2 : i < 110 ? 0.2 + (i - 100) * 0.46 : i < 300 ? 4.8 : 0.2); }
  const s = D.fromAnalog(t, y);
  assert.deepEqual(Array.from(s.v), [0, 1, 0]);
  assert.ok(Math.abs(s.t[1] - 1.07e-3) < 1e-6 && Math.abs(s.t[2] - 2.997e-3) < 1e-6, `edges at ${s.t}`);
  assert.deepEqual(D.fromAnalog([0, 1], [5, 5]).v, [1], "a flat line is one level");
});

// ---- real runs ----
function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  Object.entries(parts).forEach(([key, [type, params]]) => {
    const def = L.LIB[type], c = { id: key, type, label: key, params: Object.assign({}, def.defaults, params), x: 0, y: 0, rot: 0 }, own = new Map();
    def.pins(c).forEach(p => { if (!map.has(key + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(key + "." + pid) ? map.get(key + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(key + "." + pid) });
  });
  return { nodeCount: n, elements: els, map };
}
const run = (parts, nets, tStop) => { const r = E.transient(netlist(parts, nets), { tStop }); assert.ok(r.ok, r.error); return r; };
const sig = (r, n) => r.digital.find(d => d.name === n);
const mcu = (board, code) => ["mcu", { board, code }];

test("an OLED on Wire: every transfer decoded as the library sends it, an address with no chip, Serial's own line", () => {
  const code = `#include <Wire.h>\n#include <Adafruit_GFX.h>\n#include <Adafruit_SSD1306.h>\nAdafruit_SSD1306 display(128, 64, &Wire, -1);\nvoid setup() { Serial.begin(115200); display.begin(SSD1306_SWITCHCAPVCC, 0x3C); display.clearDisplay(); display.setCursor(0, 0); display.setTextColor(SSD1306_WHITE); display.print("OLED"); display.display(); Wire.beginTransmission(0x50); Serial.println(Wire.endTransmission()); Serial.println("done"); }\nvoid loop() {}`;
  const r = run({ U: mcu("uno", code), L: ["lcd", { model: "SSD1306-64" }] }, { "0": ["U.GND", "L.GND"], V5: ["U.5V", "L.VCC"], SDA: ["U.A4", "L.SDA"], SCL: ["U.A5", "L.SCL"] }, 0.3);
  const b = r.mcu.U.buses;
  assert.deepEqual(b.i2c, [{ sda: "A4", scl: "A5" }]); assert.deepEqual(b.serial, [{ name: "Serial", tx: "D1", baud: 115200 }]); assert.equal(b.full, null);
  const d = D.i2c(sig(r, "U#A5"), sig(r, "U#A4"));
  assert.deepEqual(d.notes, []);
  // the library's start-up commands, the window it sets, then the frame: 1024 bytes in transfers of 31 after a 0x40
  assert.equal(d.frames[0].text, "0x3C write: 00 AE D5 80 A8 3F D3 00 40 8D 14 20 00 A1 C8 DA 12 81 CF D9 F1 DB 40 A4 A6 2E AF");
  assert.equal(d.frames[1].text, "0x3C write: 00 22 00 FF 21 00 7F");
  const data = d.frames.filter(f => f.addr === 0x3c && f.bytes[0] === 0x40);
  assert.equal(data.reduce((a, f) => a + f.bytes.length - 1, 0), 1024, "the whole frame");
  assert.deepEqual(data[0].bytes.slice(1, 6), [0x3e, 0x41, 0x41, 0x41, 0x3e], "the O of OLED, a column a byte");
  assert.ok(d.frames.slice(0, -1).every(f => !f.bad));
  const last = d.frames[d.frames.length - 1];
  assert.deepEqual([last.text, last.bad], ["0x50 write (no answer)", true]);
  // 400 kHz, as the library sets it: a byte and its ACK take nine clocks
  const by = d.items.filter(q => q.kind === "data").slice(0, 20), per = (by[19].t1 - by[0].t1) / 19;
  assert.ok(Math.abs(per - 9 / 400e3) < 1e-6, `a byte every ${per} s`);
  // what was printed, as the bytes on TX at 115200 baud
  const u = D.uart(sig(r, "U#D1"));
  assert.equal(u.baud, 115200); assert.deepEqual(u.frames.map(f => f.text), ["2", "done"]);
  assert.ok(u.frames[0].t0 > last.t1, "printed after the transfer that failed");
});

test("a DS18B20 on OneWire: search, convert, the scratchpad read back with the temperature set on the part", () => {
  const code = `#include <OneWire.h>\n#include <DallasTemperature.h>\nOneWire bus(2); DallasTemperature sensors(&bus);\nvoid setup() { Serial.begin(9600); sensors.begin(); sensors.requestTemperatures(); Serial.println(sensors.getTempCByIndex(0), 2); }\nvoid loop() {}`;
  const r = run({ U: mcu("uno", code), T: ["chip", { model: "DS18B20", temp: -7.5 }], RP: ["resistor", { r: 4700 }] }, { "0": ["U.GND", "T.GND"], V5: ["U.5V", "T.VDD", "RP.1"], DQ: ["U.D2", "T.DQ", "RP.2"] }, 1.0);
  assert.deepEqual(r.mcu.U.buses.onewire, ["D2"]);
  const d = D.onewire(sig(r, "U#D2"));
  assert.ok(d.frames.every(f => f.present), "the sensor answers every reset");
  assert.ok(d.frames.some(f => /F0 \(Search ROM\)/.test(f.text)) && d.frames.some(f => /CC \(Skip ROM\) 44 \(Convert T\)/.test(f.text)));
  const rd = d.frames.find(f => /BE \(Read scratchpad\)/.test(f.text));
  assert.match(rd.text, /55 \(Match ROM\) 28 .* BE \(Read scratchpad\) 88 FF .* = -7\.50 °C$/);
  assert.deepEqual(D.uart(sig(r, "U#D1")).frames.map(f => f.text), ["-7.50"]);
  // between the exchanges the line idles high on its pull-up (no X once the bus is in use)
  const s = sig(r, "U#D2"); assert.equal(s.v[s.v.length - 1], 1);
});

test("SPI to a digital pot with its CS, and shiftOut bit-banged on other pins, the low bit first", () => {
  const code = "#include <SPI.h>\nvoid w(byte a, byte b) { digitalWrite(10, LOW); SPI.transfer(a); SPI.transfer(b); digitalWrite(10, HIGH); }\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); delay(10); w(0, 32); delay(10); w(0, 128); pinMode(4, OUTPUT); pinMode(5, OUTPUT); pinMode(6, OUTPUT); digitalWrite(6, LOW); shiftOut(4, 5, LSBFIRST, 0xA5); shiftOut(4, 5, LSBFIRST, 0x0F); digitalWrite(6, HIGH); }\nvoid loop() {}";
  const r = run({ U: mcu("uno", code), D: ["chip", { model: "MCP4131", r: "103" }] }, { "0": ["U.GND", "D.VSS", "D.P0B"], V5: ["U.5V", "D.VDD", "D.P0A"], CS: ["U.D10", "D.CS"], CK: ["U.D13", "D.SCK"], DI: ["U.D11", "D.SDI"], W: ["D.P0W"] }, 0.04);
  assert.deepEqual(r.mcu.U.buses.spi, [{ sck: "D13", miso: "D12", mosi: "D11" }]);
  const d = D.spi(sig(r, "U#D13"), sig(r, "U#D11"), null, sig(r, "U#D10"));
  assert.deepEqual(d.frames.map(f => f.text), ["out 00 20", "out 00 80"]);
  assert.ok(Math.abs(d.frames[1].t0 - d.frames[0].t0 - 0.01) < 2e-4, "10 ms apart, as the sketch waits");
  // 4 MHz: a byte's eight clocks in 2 µs
  const it = d.items[0]; assert.ok(Math.abs(it.t1 - it.t0 - 7 * 0.25e-6) < 1e-8, `a byte in ${it.t1 - it.t0} s`);
  assert.deepEqual(D.spi(sig(r, "U#D5"), sig(r, "U#D4"), null, sig(r, "U#D6"), { lsb: true }).frames.map(f => f.text), ["out A5 0F"]);
});

test("the record of a pin is capped, and the report says when it filled up", () => {
  const code = `#include <Wire.h>\nvoid setup() { Wire.begin(); Wire.setClock(400000); }\nvoid loop() { Wire.beginTransmission(0x3C); for (byte i = 0; i < 30; i++) Wire.write(i); Wire.endTransmission(); }`;
  const r = run({ U: mcu("uno", code), R1: ["resistor", { r: 4700 }], R2: ["resistor", { r: 4700 }] }, { "0": ["U.GND"], V5: ["U.5V", "R1.1", "R2.1"], SDA: ["U.A4", "R1.2"], SCL: ["U.A5", "R2.2"] }, 3);
  const scl = sig(r, "U#A5");
  assert.ok(scl.t.length <= 400002, `${scl.t.length} edges kept`);
  const full = r.mcu.U.buses.full;
  assert.ok(full > 0.1 && full < 3, `full at ${full} s`);
  for (let i = 1; i < scl.t.length; i += 997) assert.ok(scl.t[i] > scl.t[i - 1], "times rise");
  // nobody answers: every transfer ends at its address
  const d = D.i2c(scl, sig(r, "U#A4"));
  assert.ok(d.frames.length > 1000 && d.frames.slice(0, 50).every(f => f.text === "0x3C write (no answer)"));
});
