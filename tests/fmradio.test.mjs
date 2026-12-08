/**
 * FM radio modules (sim-chips.js TEA5767, RDA5807M; mcu-libs.js TEA5767Radio.h, RDA5807.h): a sketch tunes them, and the station
 * from the part's own list comes out on LOUT/ROUT at the data sheets' audio level (node --test).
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
  const own = new Map();
  comps.forEach(c => L.LIB[c.type].pins(c).forEach(p => { if (!map.has(c.id + "." + p.id)) own.set(c.id + "." + p.id, alloc()); }));
  const netOf = (q, pid) => (map.has(q.id + "." + pid) ? map.get(q.id + "." + pid) : own.get(q.id + "." + pid));
  comps.forEach(c => L.LIB[c.type].build(c, pid => netOf(c, pid), alloc, els, { wired: pid => map.has(c.id + "." + pid), comps, netOf }));
  return { nodeCount: n, elements: els, map, comps, netOf };
}
function tran(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop, timeLimit: 120 }, o));
  assert.ok(r.t, r.error); r.v = k => r.nodes[nl.map.get(k)]; return r;
}
const R = r => ["resistor", { r }];
// the rms of the component at f and the mean between t0 and t1
function tone(r, k, f, t0, t1) {
  const v = r.v(k), t = r.t; let re = 0, im = 0, s = 0;
  for (let i = 1; i < t.length; i++) { if (t[i] <= t0 || t[i - 1] >= t1) continue; const a = Math.max(t[i - 1], t0), b = Math.min(t[i], t1), dt = b - a, m = (a + b) / 2, w = 2 * Math.PI * f * m, x = v[i - 1] + (v[i] - v[i - 1]) * (m - t[i - 1]) / (t[i] - t[i - 1]); re += x * Math.cos(w) * dt; im += x * Math.sin(w) * dt; s += x * dt; }
  return { rms: Math.SQRT2 * Math.hypot(re, im) / (t1 - t0), dc: s / (t1 - t0) };
}

test("TEA5767: TEA5767Radio tunes 100.0 MHz; the station's 1 kHz tone comes out at 75 mV rms on 0.85 V; a search finds the next station up", () => {
  const code = `#include <Wire.h>\n#include <TEA5767Radio.h>\nTEA5767Radio radio;\nvoid setup() { Wire.begin(); radio.setFrequency(100.0); }\nvoid loop() {}`;
  const parts = { U: ["mcu", { board: "uno", code }], T: ["chip", { model: "TEA5767", stations: "88.3/250, 100.0/1000, 104.5/440/9" }], RL: R(10e3), RR: R(10e3), PA: R(4.7e3), PB: R(4.7e3) };
  const nets = { "0": ["U.GND", "T.GND", "RL.2", "RR.2"], V5: ["U.5V", "T.VCC", "PA.1", "PB.1"], SDA: ["U.A4", "T.SDA", "PA.2"], SCL: ["U.A5", "T.SCL", "PB.2"], L: ["T.LOUT", "RL.1"], RO: ["T.ROUT", "RR.1"] };
  const r = tran(parts, nets, 0.012, { maxStep: 2e-5 });
  assert.ok(r.ok, r.error);
  const st = r.disp.T.final;
  near(st.f / 1e6, 100.0, 0.005, "tuned (MHz)"); assert.equal(st.station, 100e6); assert.equal(st.tone, 1000);
  const a = tone(r, "L", 1000, 0.008, 0.012), b = tone(r, "RO", 1000, 0.008, 0.012);
  near(a.rms * 1e3, 75 * 10 / 11, 2, "LOUT 1 kHz (mV rms, 1 kΩ out into 10 kΩ)"); near(b.rms * 1e3, a.rms * 1e3, 0.5, "ROUT the same");
  near(a.dc, 0.85 * 10 / 11, 0.01, "LOUT DC");
  assert.deepEqual(r.disp.T.warnings, []);
  // search mode by hand: from 100.1 MHz up at level ≥ 7 (SSL 10): 104.5 MHz (level 9); then read the five bytes back
  const pll = Math.trunc(4 * (100.1e6 + 225e3) / 32768);
  const code2 = `#include <Wire.h>\nbyte b[5];\nvoid setup() { Wire.begin(); Wire.beginTransmission(0x60); Wire.write(0x40 | ${pll >> 8}); Wire.write(${pll & 255}); Wire.write(0xD0); Wire.write(0x10); Wire.write(0); Wire.endTransmission(); delay(5);\n Wire.requestFrom(0x60, 5); for (int i = 0; i < 5; i++) b[i] = Wire.read(); }\nvoid loop() {}`;
  const r2 = tran(Object.assign({}, parts, { U: ["mcu", { board: "uno", code: code2 }] }), nets, 0.008, { maxStep: 2e-5 });
  assert.ok(r2.ok, r2.error);
  const s2 = r2.disp.T.final;
  assert.equal(s2.station, 104.5e6, "found 104.5 MHz"); near(s2.f / 1e6, 104.5, 0.005, "PLL moved there"); assert.equal(s2.level, 9); assert.equal(s2.ready, true);
  assert.ok(r2.disp.T.final.reads >= 5, "the five bytes read back");
});

test("RDA5807M: PU2CLR's library tunes 100.0 MHz at volume 15 (360 mV rms on 1.05 V), reads RSSI and stereo; volume 8 is 14 dB lower; seek finds 104.5", () => {
  const code = (vol, extra) => `#include <RDA5807.h>\nRDA5807 rx;\nint rssi, st, f2;\nvoid setup() { rx.setup(); rx.setVolume(${vol}); rx.setMono(false); rx.setFrequency(10000); rssi = rx.getRssi(); st = rx.isStereo(); ${extra || ""} }\nvoid loop() {}`;
  const parts = c => ({ U: ["mcu", { board: "uno", code: c }], F: ["chip", { model: "RDA5807M", stations: "88.3/250, 100.0/1000, 104.5/440/9" }], RL: R(10e3), RR: R(10e3), PA: R(4.7e3), PB: R(4.7e3) });
  const nets = { "0": ["U.GND", "F.GND", "RL.2", "RR.2"], V3: ["U.3V3", "F.VCC", "PA.1", "PB.1"], SDA: ["U.A4", "F.SDA", "PA.2"], SCL: ["U.A5", "F.SCL", "PB.2"], L: ["F.LOUT", "RL.1"], RO: ["F.ROUT", "RR.1"] };
  const r = tran(parts(code(15)), nets, 0.16, { maxStep: 2e-5 });
  assert.ok(r.ok, r.error);
  const st = r.disp.F.final;
  near(st.f / 1e6, 100.0, 0.001, "tuned (MHz)"); assert.equal(st.station, 100e6); assert.equal(st.volume, 15); assert.equal(st.rssi, 60);
  const t1 = r.t[r.t.length - 1], a = tone(r, "L", 1000, t1 - 0.01, t1);
  near(a.rms * 1e3, 360 * 1e4 / (1e4 + 20), 4, "LOUT 1 kHz (mV rms)"); near(a.dc, 1.05, 0.01, "LOUT DC");
  assert.deepEqual(r.disp.F.warnings, []);
  const r8 = tran(parts(code(8)), nets, 0.16, { maxStep: 2e-5 }), a8 = tone(r8, "L", 1000, t1 - 0.01, t1);
  near(20 * Math.log10(a.rms / a8.rms), 14, 0.3, "volume 15 to 8 (dB)");
  const rs = tran(parts(code(15, "rx.seek(RDA_SEEK_WRAP, RDA_SEEK_UP); f2 = rx.getRealFrequency();")), nets, 0.2, { maxStep: 2e-5 });
  assert.ok(rs.ok, rs.error);
  assert.equal(rs.disp.F.final.station, 104.5e6, "seek found 104.5 MHz");
});

test("Si4735: PU2CLR's library resets it, powers it up in FM and tunes 100.0 MHz (80 mV rms at volume 63); RSSI read back; seekStationUp finds 104.5; AM 999 kHz at 60 mV rms", () => {
  const code = extra => `#include <SI4735.h>\n#define RESET_PIN 12\nSI4735 rx;\nint rssi;\nvoid setup() { rx.setup(RESET_PIN, 0); rx.setFM(8400, 10800, 10000, 10); rx.setVolume(63); rx.getCurrentReceivedSignalQuality(); rssi = rx.getCurrentRSSI(); ${extra || ""} }\nvoid loop() {}`;
  const parts = c => ({ U: ["mcu", { board: "uno", code: c }], S: ["chip", { model: "SI4735" }], RL: R(10e3), RR: R(10e3), PA: R(4.7e3), PB: R(4.7e3), RA: R(1.8e3), RB: R(3.3e3) });
  // (RST through a divider: 5 V from the Uno to 3.2 V)
  const nets = { "0": ["U.GND", "S.GND", "RL.2", "RR.2", "RB.2"], V3: ["U.3V3", "S.VCC", "PA.1", "PB.1"], SDA: ["U.A4", "S.SDA", "PA.2"], SCL: ["U.A5", "S.SCL", "PB.2"], D12: ["U.D12", "RA.1"], RST: ["RA.2", "RB.1", "S.RST"], L: ["S.LOUT", "RL.1"], RO: ["S.ROUT", "RR.1"] };
  const r = tran(parts(code()), nets, 0.7, { maxStep: 5e-5 });
  assert.ok(r.ok, r.error);
  const st = r.disp.S.final;
  assert.equal(st.on, true); assert.equal(st.mode, "FM"); near(st.f / 1e6, 100.0, 1e-6, "tuned (MHz)"); assert.equal(st.station, 100e6); assert.equal(st.volume, 63); assert.equal(st.rssi, 60);
  const t1 = r.t[r.t.length - 1], a = tone(r, "L", 1000, t1 - 0.02, t1);
  near(a.rms * 1e3, 80 * 1e4 / (1e4 + 600), 1.5, "LOUT 1 kHz (mV rms, 600 Ω out into 10 kΩ)");
  assert.deepEqual(r.disp.S.warnings, []);
  const rs = tran(parts(code("rx.seekStationUp();")), nets, 1.0, { maxStep: 5e-5 });
  assert.equal(rs.disp.S.final.station, 104.5e6, "seek found 104.5 MHz");
  const am = tran(parts(code("rx.setAM(520, 1710, 999, 9);")), nets, 1.0, { maxStep: 5e-5 }), sa = am.disp.S.final;
  assert.equal(sa.mode, "AM"); assert.equal(sa.station, 0.999e6);
  const ta = am.t[am.t.length - 1], b = tone(am, "L", 400, ta - 0.02, ta);
  near(b.rms * 1e3, 60 * 1e4 / (1e4 + 600), 1.5, "AM LOUT 400 Hz (mV rms)");
});
