/**
 * RF synthesisers (sim-chips.js SI5351, AD9850, ADF4351; mcu-libs.js si5351.h, AD9850.h): what a sketch writes, the chip puts out
 * at its pins, at the frequency its registers give by the data sheets (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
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
  assert.ok(r.t, r.error); r.v = k => r.nodes[nl.map.get(k)]; r.nl = nl; return r;
}
// rising crossings of the middle of a trace after t0: their count and mean period
function edges(r, k, t0, mid) {
  const v = r.v(k), t = r.t, x = [];
  for (let i = 1; i < t.length; i++) if (t[i] > t0 && v[i - 1] < mid && v[i] >= mid) x.push(t[i - 1] + (mid - v[i - 1]) / (v[i] - v[i - 1]) * (t[i] - t[i - 1]));
  return { n: x.length, period: x.length > 1 ? (x[x.length - 1] - x[0]) / (x.length - 1) : 0, first: x[0] };
}
const R = r => ["resistor", { r }];
// the amplitude of the component at f between t0 and t1 (a whole number of periods), trapezoids over the run's points
function fund(r, k, f, t0, t1) {
  const v = r.v(k), t = r.t; let re = 0, im = 0;
  for (let i = 1; i < t.length; i++) { if (t[i] <= t0 || t[i - 1] >= t1) continue; const a = Math.max(t[i - 1], t0), b = Math.min(t[i], t1), dt = b - a, m = (a + b) / 2, w = 2 * Math.PI * f * m, x = v[i - 1] + (v[i] - v[i - 1]) * (m - t[i - 1]) / (t[i] - t[i - 1]); re += x * Math.cos(w) * dt; im += x * Math.sin(w) * dt; }
  return 2 * Math.hypot(re, im) / (t1 - t0);
}

test("Si5351A: Etherkit's library sets CLK0 to 1 MHz and CLK1 to 250 kHz; the outputs are 3.3 V squares at those frequencies, CLK2 stays off", () => {
  const code = `#include <si5351.h>\n#include <Wire.h>\nSi5351 si5351;\nvoid setup() { Wire.begin(); Wire.setClock(400000); si5351.init(SI5351_CRYSTAL_LOAD_8PF, 0, 0); si5351.set_freq(100000000ULL, SI5351_CLK0); si5351.set_freq(25000000ULL, SI5351_CLK1); }\nvoid loop() {}`;
  const parts = { U: ["mcu", { board: "uno", code }], S: ["chip", { model: "SI5351" }], R0: R(1e6), R1: R(1e6), R2: R(1e6) };
  const nets = { "0": ["U.GND", "S.GND", "R0.2", "R1.2", "R2.2"], V5: ["U.5V", "S.VIN"], SDA: ["U.A4", "S.SDA"], SCL: ["U.A5", "S.SCL"], C0: ["S.CLK0", "R0.1"], C1: ["S.CLK1", "R1.1"], C2: ["S.CLK2", "R2.1"] };
  const r = tran(parts, nets, 0.0072, { maxStep: 1e-4 });
  assert.ok(r.ok, r.error);
  const st = r.disp.S.final;
  near(st.out[0].f, 1e6, 0.01, "CLK0 set"); near(st.out[1].f, 250e3, 0.01, "CLK1 set"); assert.equal(st.out[2].on, false, "CLK2 off");
  const tEnd = r.t[r.t.length - 1], t0 = tEnd - 40e-6;
  const e0 = edges(r, "C0", t0, 1.65), e1 = edges(r, "C1", t0, 1.65);
  near(e0.period, 1e-6, 1e-9, "CLK0 period"); near(e1.period, 4e-6, 4e-9, "CLK1 period");
  const v0 = Array.from(r.v("C0")).slice(r.t.findIndex(t => t > t0));
  near(Math.max(...v0), 3.3, 0.05, "CLK0 high at 3.3 V"); near(Math.min(...v0), 0, 0.01, "CLK0 low at 0 V");
  assert.ok(Math.max(...Array.from(r.v("C2")).slice(r.t.findIndex(t => t > t0))) < 0.01, "CLK2 low");
  assert.deepEqual(r.disp.S.warnings, []);
});

test("AD9850: F4GOJ's library loads 100 kHz with a 90° phase; ZOUT1 is a 1 V peak-to-peak sine at 100 kHz, QOUT1 its square; down() stops it", () => {
  const code = d => `#include <AD9850.h>\nvoid setup() { DDS.begin(13, 8, 9, 10); DDS.setfreq(100000, 8); ${d ? "delay(1); DDS.down();" : ""} }\nvoid loop() {}`;
  const parts = d => ({ U: ["mcu", { board: "uno", code: code(d) }], D: ["chip", { model: "AD9850" }], RZ: R(1e6), RQ: R(1e6) });
  const nets = { "0": ["U.GND", "D.GND", "RZ.2", "RQ.2"], V5: ["U.5V", "D.VCC"], WC: ["U.D13", "D.W_CLK"], FQ: ["U.D8", "D.FQ_UD"], DA: ["U.D9", "D.DATA"], RS: ["U.D10", "D.RESET"], Z: ["D.ZOUT1", "RZ.1"], Q: ["D.QOUT1", "RQ.1"] };
  let r = tran(parts(false), nets, 0.004, { maxStep: 1e-6 });
  assert.ok(r.ok, r.error);
  const st = r.disp.D.final;
  near(st.f, 100000, 0.03, "frequency from the tuning word"); assert.equal(st.word, Math.trunc(100000 * 4294967296 / 125e6)); assert.equal(st.phase, 90); assert.equal(st.serial, true);
  const t0 = 0.004 - 50e-6, i0 = r.t.findIndex(t => t > t0), z = Array.from(r.v("Z")).slice(i0);
  near(edges(r, "Z", t0, 0.5).period, 1e-5, 1e-8, "ZOUT1 period");
  near(Math.max(...z) - Math.min(...z), 1.0, 0.02, "ZOUT1 peak to peak"); near((Math.max(...z) + Math.min(...z)) / 2, 0.5, 0.01, "around 0.5 V");
  near(edges(r, "Q", t0, 2.4).period, 1e-5, 1e-8, "QOUT1 period");
  r = tran(parts(true), nets, 0.006, { maxStep: 1e-6 });
  assert.equal(r.disp.D.final.pd, true, "powered down");
  const z2 = Array.from(r.v("Z")).slice(r.t.findIndex(t => t > 0.0058));
  assert.ok(Math.max(...z2) - Math.min(...z2) < 0.01, "no output while powered down");
});

test("ADF4351: six words over SPI set 35 MHz (VCO 2240 MHz ÷ 64, PFD 25 MHz, N = 89 + 3/5) at +5 dBm; LD and MUXOUT show the lock; the output is that sine into 50 Ω", () => {
  const regs = [(89 << 15) | (3 << 3), (1 << 27) | (1 << 15) | (5 << 3) | 1, (6 << 26) | (1 << 14) | (7 << 9) | (1 << 6) | 2, 0x4b3, (1 << 23) | (6 << 20) | (200 << 12) | (1 << 5) | (3 << 3) | 4, (1 << 22) | (3 << 19) | 5];
  const code = `#include <SPI.h>\nvoid w(unsigned long v) { digitalWrite(10, LOW); for (int i = 3; i >= 0; i--) SPI.transfer((v >> (8 * i)) & 255); digitalWrite(10, HIGH); }\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); ${regs.slice().reverse().map(v => `w(${v >>> 0}UL);`).join(" ")} }\nvoid loop() {}`;
  const parts = { U: ["mcu", { board: "uno", code }], A: ["chip", { model: "ADF4351" }], RL: R(50), RD: R(1e6), RM: R(1e6) };
  const nets = { "0": ["U.GND", "A.GND", "RL.2", "RD.2", "RM.2"], V5: ["U.5V", "A.VCC"], LE: ["U.D10", "A.LE"], CK: ["U.D13", "A.CLK"], DA: ["U.D11", "A.DATA"], O: ["A.RFOUTA+", "RL.1"], LD: ["A.LD", "RD.1"], MX: ["A.MUXOUT", "RM.1"] };
  const r = tran(parts, nets, 0.0004, { maxStep: 1e-6 });
  assert.ok(r.ok, r.error);
  const st = r.disp.A.final;
  near(st.f, 35e6, 1, "RF out"); near(st.vco, 2240e6, 10, "VCO"); assert.equal(st.dv, 64); assert.equal(st.dbm, 5); assert.equal(st.locked, true);
  assert.deepEqual(r.disp.A.warnings, []);
  const t0 = 0.0004 - 0.5e-6, i0 = r.t.findIndex(t => t > t0), o = Array.from(r.v("O")).slice(i0);
  near(edges(r, "O", t0, 0).period, 1 / 35e6, 1e-11, "output period");
  // +5 dBm into 50 Ω: 0.562 V peak at 35 MHz
  void o; near(fund(r, "O", 35e6, 0.0004 - 20 / 35e6, 0.0004), Math.sqrt(2 * 50 * 10 ** (5 / 10) * 1e-3), 0.005, "output at 35 MHz");
  const ld = r.v("LD"), mx = r.v("MX");
  near(ld[ld.length - 1], 3.3, 0.05, "LD high when locked"); near(mx[mx.length - 1], 3.3, 0.05, "MUXOUT: digital lock detect");
});
