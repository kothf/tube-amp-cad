/**
 * The integrated circuits of 3.337.0, each in a small circuit against its datasheet: the op-amps
 * OPA627, OPA1642, OPA2156, LME49720, OPA604/OPA2604 (swing into 2 kΩ, gain and gain-bandwidth), the
 * chip amplifiers TDA7294 and TDA7265 (gain, output power at clipping, the TDA7265's two channels),
 * the LM4040 fixed references (voltage, dynamic impedance), the microphone preamplifiers INA217,
 * INA163, THAT1510, THAT1512 (their gain equations, common-mode rejection); the board footprints put
 * every pin on its datasheet pad (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

const near = (actual, expected, relTol, msg) =>
  assert.ok(Math.abs(actual - expected) <= relTol * Math.abs(expected), `${msg}: got ${actual}, expected ${expected} ±${relTol * 100}%`);
function circuit(parts) {
  let n = 0;
  parts.forEach(p => Object.values(p.pins).forEach(v => { n = Math.max(n, v); }));
  const els = [];
  parts.forEach((p, i) => {
    const c = { id: p.id || "p" + i, type: p.type, label: p.label || "", params: Object.assign({}, L.LIB[p.type].defaults, p.params) };
    L.LIB[p.type].build(c, pin => (p.pins[pin] !== undefined ? p.pins[pin] : ++n), () => ++n, els);
  });
  return { nodeCount: n + 1, elements: els };
}
const R = (r, a, b) => ({ type: "resistor", params: { r }, pins: { 1: a, 2: b } });
const C = (c, a, b) => ({ type: "capacitor", params: { c }, pins: { 1: a, 2: b } });
const V = (v, a) => ({ type: "vdc", params: { v }, pins: { "+": a, "-": 0 } });
const sine = (amp, a, freq = 1000) => ({ type: "siggen", params: { amp, freq, rs: 0.01 }, pins: { "+": a, "-": 0 } });
const run = (parts, msg, opts) => { const r = E.simulate(circuit(parts), Object.assign({ budgetMs: 30000 }, opts)); assert.ok(r.ok, `${msg}: ${r.error}`); return r; };
const pk = w => (Math.max(...w) - Math.min(...w)) / 2;
const NEW_OPAMPS = ["OPA627", "OPA1642", "OPA2156", "LME49720", "OPA604", "OPA2604"];

test("new op-amps: a follower's swing into 2 kΩ from ±15 V; gain 10 at 1 kHz; the gain-bandwidth at a gain of 100", () => {
  for (const model of NEW_OPAMPS) {
    const m = L.OPAMPS[model];
    const amp = (a, freq, rf, rg) => run([V(15, 1), V(-15, 2), sine(a, 3, freq),
      { id: "U", label: m.units > 1 ? "DA1.1" : "DA1", type: "opamp", params: { model }, pins: { "+": 3, "-": 5, OUT: 4, "V+": 1, "V-": 2 } }, R(rf, 4, 5), R(rg, 5, 0), R(2e3, 4, 0)], model);
    const w = amp(16, 100, 1, 1e9).tran.nodes[4], hi = Math.max(...w), lo = Math.min(...w);
    assert.ok(hi > 15 - m.dhi - 0.6 && hi < 15 - m.dhi + 0.1, `${model}: swings to ${hi} V (V+ less ${m.dhi})`);
    assert.ok(lo < -15 + m.dlo + 0.6 && lo > -15 + m.dlo - 0.1, `${model}: swings to ${lo} V (V− plus ${m.dlo})`);
    near(pk(amp(0.1, 1000, 9e3, 1e3).tran.nodes[4]) / 0.1, 10, 0.01, `${model}: gain 10`);
    // a gain of 100 at GBW/100: 3 dB down (the second stage's pole takes a little more)
    const g = pk(amp(0.001, m.gbw / 100, 99e3, 1e3).tran.nodes[4]) / 0.001;
    assert.ok(g > 55 && g < 80, `${model}: gain ${g.toFixed(1)} at ${m.gbw / 100} Hz (≈ 71 at the gain-bandwidth)`);
  }
});

test("TDA7294: gain 23, 70 W into 8 Ω from ±35 V and into 4 Ω from ±27 V (0.5 % THD); TDA7265: both channels 31, 20 W into 8 Ω from ±20 V", () => {
  const peak = w => Math.max(...w.map(Math.abs));
  const t94 = (vs, rl, vin) => run([V(vs, 1), V(-vs, 9), sine(vin, 2), V(5, 11), C(22e-6, 12, 3), R(22e3, 3, 4), R(1e3, 4, 5), C(100e-6, 5, 0), R(rl, 3, 0),
    { id: "U", type: "chipamp", params: { model: "TDA7294" }, pins: { "+": 2, "-": 4, OUT: 3, "V+": 1, "V-": 9, GND: 0, MUTE: 11, STBY: 11, BOOT: 12 } }], "TDA7294");
  near(peak(t94(35, 8, 0.1).tran.nodes[3]) / 0.1, 23, 0.01, "TDA7294 gain");
  near(Math.pow(peak(t94(35, 8, 1.6).tran.nodes[3]), 2) / 16, 70, 0.12, "TDA7294 into 8 Ω at ±35 V");
  near(Math.pow(peak(t94(27, 4, 1.6).tran.nodes[3]), 2) / 8, 70, 0.12, "TDA7294 into 4 Ω at ±27 V");
  const t65 = (vin, ch2) => run([V(20, 1), V(-20, 9), sine(vin, 2), sine(ch2, 6),
    { id: "U1", label: "DA1.1", type: "chipamp", params: { model: "TDA7265" }, pins: { "+": 2, "-": 4, OUT: 3, "V+": 1, "V-": 9, GND: 0, MUTE: 0 } }, R(30e3, 3, 4), R(1e3, 4, 5), C(100e-6, 5, 0), R(8, 3, 0),
    { id: "U2", label: "DA1.2", type: "chipamp", params: { model: "TDA7265" }, pins: { "+": 6, "-": 8, OUT: 7, "V+": 1, "V-": 9, GND: 0, MUTE: 0 } }, R(30e3, 7, 8), R(1e3, 8, 10), C(100e-6, 10, 0), R(8, 7, 0)], "TDA7265");
  const r = t65(0.1, 0.05);
  near(peak(r.tran.nodes[3]) / 0.1, 31, 0.01, "TDA7265 channel 1 gain");
  near(peak(r.tran.nodes[7]) / 0.05, 31, 0.01, "TDA7265 channel 2 gain");
  near(Math.pow(peak(t65(0.7, 0.7).tran.nodes[3]), 2) / 16, 20, 0.12, "TDA7265 into 8 Ω at ±20 V, both channels driven");
});

test("LM4040: the fixed voltage at 1 mA, the dynamic impedance from 1 to 10 mA, little current below the knee", () => {
  for (const [model, m] of Object.entries(L.SHUNTS).filter(([, m]) => m.fixed)) {
    const at = i => { const rs = (15 - m.fixed) / i; return run([V(15, 1), R(rs, 1, 2), { id: "U", type: "tl431", params: { model }, pins: { K: 2, A: 0 } }], model).dc.nodes[2]; };
    const v1 = at(1e-3), v10 = at(10e-3);
    near(v1, m.fixed, 0.002, `${model} at 1 mA`);
    near((v10 - v1) / 9e-3, m.zz, 0.15, `${model}: dynamic impedance`);
    // fed from below its voltage it draws next to nothing
    const r = run([V(m.fixed * 0.8, 1), R(1e3, 1, 2), { id: "U", type: "tl431", params: { model }, pins: { K: 2, A: 0 } }], model);
    assert.ok((m.fixed * 0.8 - r.dc.nodes[2]) / 1e3 < 30e-6, `${model}: below its voltage it draws ${(m.fixed * 0.8 - r.dc.nodes[2]) / 1e3} A`);
  }
});

test("microphone preamplifiers: 40 dB and 60 dB with the datasheets' RG, 0 / −6 dB open, common mode rejected", () => {
  for (const [model, m] of Object.entries(L.MIC_PRE)) {
    const pre = (rg, a, cm) => {
      const pins = { "IN+": 3, "IN-": cm ? 3 : 0, RG1: 5, RG2: 6, OUT: 4, REF: 0, "V+": 1, "V-": 2 };
      if (m.pins.SNS) pins.SNS = 4;
      const parts = [V(15, 1), V(-15, 2), sine(a, 3), { id: "U", type: "micpre", params: { model }, pins }, R(10e3, 4, 0)];
      if (rg) parts.push(R(rg, 5, 7), C(1, 7, 6)); else parts.push(R(1e9, 5, 6));
      return run(parts, model);
    };
    const rg = g => 2 * m.rf * m.ka / (g - m.ka);
    near(pk(pre(rg(100), 0.01).tran.nodes[4]) / 0.01, 100, 0.01, `${model}: 40 dB`);
    near(pk(pre(rg(1000), 0.001).tran.nodes[4]) / 0.001, 1000, 0.02, `${model}: 60 dB`);
    near(pk(pre(0, 1).tran.nodes[4]), m.ka, 0.01, `${model}: RG open`);
    assert.ok(pk(pre(rg(100), 1, true).tran.nodes[4]) < 1e-3, `${model}: common mode`);
  }
});

test("footprints: TDA7294 Multiwatt15 as the TDA7293, TDA7265 both channels on one Multiwatt11, mic preamps DIP-8 / SO-14, LM4040 TO-92 2 K 3 A", () => {
  const phys = (type, params, labels) => B.physicalParts({ parts: labels.map((label, n) => { const p = Object.assign({}, L.LIB[type].defaults, params); return { id: "x" + n, type, label, params: p, pins: L.LIB[type].pins({ params: p, label }).map((q, i) => ({ id: q.id, net: 100 * n + i + 1 })) }; }) })[0];
  const pins = (g, fp, pads) => { const map = B.padMap(g, B.footprint(fp, g.members[0].pins.map(p => p.id))); return pads.map(k => (map.get(k) || []).map(x => x.pin).join()); };
  for (const [type, params, labels, fp] of [["chipamp", { model: "TDA7294" }, ["DA1"], "TO-220-15S"], ["chipamp", { model: "TDA7265" }, ["DA1.1", "DA1.2"], "TO-220-11S"],
    ["micpre", { model: "INA217" }, ["DA1"], "DIP-8"], ["micpre", { model: "THAT1512" }, ["DA1"], "DIP-8"], ["micpre", { model: "INA163" }, ["DA1"], "WIRE-9"], ["tl431", { model: "LM4040-2.5" }, ["DA1"], "TO-92-RKA"]]) {
    const g = phys(type, params, labels);
    assert.equal(g.options[0], fp, `${type} ${params.model}`);
    for (const name of g.options) {
      const f = B.footprint(name, g.members[0].pins.map(p => p.id));
      assert.ok(f, `${params.model}: ${name}`);
      const map = B.padMap(g, f), got = new Set([...map.values()].flat().map(x => x.comp + ":" + x.pin));
      g.members.forEach(m => m.pins.forEach(p => assert.ok(got.has(m.id + ":" + p.id), `${params.model} on ${name}: ${m.label} pin ${p.id}`)));
    }
  }
  assert.deepEqual(pins(phys("chipamp", { model: "TDA7294" }, ["DA1"]), "TO-220-15S", ["3", "2", "14", "7", "13", "8", "15", "1", "4", "10", "9", "6"]), ["+", "-", "OUT", "V+", "V+", "V-", "V-", "GND", "GND", "MUTE", "STBY", "BOOT"]);
  assert.deepEqual(pins(phys("chipamp", { model: "TDA7265" }, ["DA1.1", "DA1.2"]), "TO-220-11S", ["11", "10", "2", "7", "8", "4", "3", "1", "6", "9", "5"]),
    ["+", "-", "OUT", "+", "-", "OUT", "V+,V+", "V-,V-", "V-,V-", "GND,GND", "MUTE,MUTE"]);
  assert.deepEqual(pins(phys("micpre", { model: "INA217" }, ["DA1"]), "DIP-8", ["1", "2", "3", "4", "5", "6", "7", "8"]), ["RG1", "IN-", "IN+", "V-", "REF", "OUT", "V+", "RG2"]);
  assert.deepEqual(pins(phys("micpre", { model: "INA163" }, ["DA1"]), "SOIC-14", ["3", "4", "5", "6", "8", "9", "10", "11", "12"]), ["RG1", "IN-", "IN+", "V-", "SNS", "OUT", "REF", "V+", "RG2"]);
  assert.deepEqual(pins(phys("tl431", { model: "LM4040-5.0" }, ["DA1"]), "TO-92-RKA", ["1", "2", "3"]), ["", "K", "A"]);
  assert.deepEqual(pins(phys("tl431", { model: "LM4040-5.0" }, ["DA1"]), "SOT-23-KAR", ["1", "2", "3"]), ["K", "A", ""]);
});
