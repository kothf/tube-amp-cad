/**
 * The guitar-amp parts and test gear of 3.282.0, each in a small circuit: the spring reverb tank (its
 * coils from the Accutronics impedance tables, the recovery level at the rated drive, the springs'
 * band), the Jensen and Celestion speaker presets against their spec sheets, the load box (reactive
 * and resistive, the attenuator's tap keeping power balanced), the variac (its ratio, winding drop and
 * power balance), the bias probe's 1 Ω (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js", "board-3d.js", "bom.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore, D3 = globalThis.Board3D, BOM = globalThis.BomLib;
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
const V = (v, a, b) => ({ type: "vdc", params: { v }, pins: { "+": a, "-": b || 0 } });
const run = (parts, msg, opts) => { const r = E.simulate(circuit(parts), Object.assign({ budgetMs: 20000 }, opts)); assert.ok(r.ok, `${msg}: ${r.error}`); return r; };
const sine = (amp, a, freq) => ({ type: "siggen", params: { amp, freq: freq || 1000, rs: 0.01 }, pins: { "+": a, "-": 0 } });
const acRms = w => { const m = w.reduce((s, x) => s + x, 0) / w.length; return Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / w.length); };
const pIn = (n, a, b, rs) => { let p = 0; for (let k = 0; k < n[a].length; k++) p += (n[a][k] - n[b][k]) / rs * n[b][k]; return p / n[a].length; };

test("reverb tank 4AB3C1B: 8 Ω input coil (1 Ω DC, 1.26 mH), 2250 Ω output; about 2 mV out at the rated 28 mA drive", () => {
  const m = L.reverbModel(L.LIB.reverb.defaults);
  assert.equal(m.code, "4AB3C1B");
  near(Math.hypot(m.ri, 2 * Math.PI * 1000 * m.li), 8, 1e-9, "input |Z| at 1 kHz");
  near(m.li, 1.26e-3, 0.02, "input inductance (ESP measures 1.27 mH)");
  near(m.idrive, 0.028, 1e-9, "rated drive");
  const r = run([sine(1, 1), R(100, 1, 2), { type: "reverb", params: {}, pins: { IN: 2, "IN-": 0, OUT: 3, "OUT-": 0 } }, R(1e6, 3, 0)], "reverb");
  const n = r.tran.nodes, i = acRms(n[1].map((x, k) => (x - n[2][k]) / 100)), out = acRms(n[3]);
  near(out / i * m.idrive, 2e-3 * 0.97, 0.02, "recovery at the rated drive (the band 0.97 at 1 kHz)");
  // the other letters: 8EB2C1B (3 springs: E 800 Ω in, B 2575 Ω out), the D input 310 Ω, F 1925 Ω
  const b = L.reverbModel({ type: "8", input: "E", output: "B", decay: "2", conn: "C", mount: "B" });
  assert.equal(b.code, "8EB2C1B"); assert.equal(b.zi, 800); assert.equal(b.zo, 2575);
  near(b.idrive, 0.028 * Math.sqrt(8 / 800), 1e-9, "the same drive power");
  near(L.reverbModel({ type: "4", input: "E", output: "B" }).li, 95e-3, 0.02, "E input coil (ESP: 95 mH)");
  near(L.reverbModel({ type: "4", input: "B", output: "B" }).li, 23.6e-3, 0.03, "B input coil (ESP: 24 mH)");
});

test("reverb tank's springs: a band from about 100 Hz to 4 kHz", () => {
  const net = circuit([{ id: "g", type: "siggen", params: { amp: 1, rs: 0.01 }, pins: { "+": 1, "-": 0 } }, R(1e3, 1, 2), { type: "reverb", params: {}, pins: { IN: 2, "IN-": 0, OUT: 3, "OUT-": 0 } }, R(1e9, 3, 0)]);
  const ac = E.acSweep(net, { inputs: [{ id: "g" }], fStart: 10, fStop: 1e5, perDecade: 50 });
  assert.ok(ac.ok, ac.error);
  // the drive current is flat (1 kΩ ≫ the coil), so the output's shape is the springs' band
  const mag = ac.freqs.map((f, k) => Math.hypot(ac.re[3][k], ac.im[3][k]));
  const at = f => mag[ac.freqs.findIndex(x => x >= f)], top = Math.max(...mag);
  near(at(1000) / top, 0.97, 0.03, "flat in the middle");
  near(at(100) / top, Math.SQRT1_2, 0.08, "−3 dB near 100 Hz");
  assert.ok(at(4000) / top < 0.8 && at(4000) / top > 0.6, `about −3 dB at 4 kHz: ${at(4000) / top}`);
  assert.ok(at(20) / top < 0.25 && at(40e3) / top < 0.15, "rolled off outside");
});

test("speaker presets match the Jensen spec sheets (Qts) and Celestion's Fs and Re", () => {
  const P = id => L.SPEAKER_PRESETS.find(p => p.id === id), qts = p => p.qms * p.qes / (p.qms + p.qes);
  near(qts(P("c12n-8")), 1.02, 0.01, "C12N 8 Ω Qts"); near(qts(P("c12n-16")), 1.06, 0.01, "C12N 16 Ω Qts");
  near(qts(P("p12n-8")), 0.77, 0.01, "P12N 8 Ω Qts"); near(qts(P("p12n-16")), 0.84, 0.01, "P12N 16 Ω Qts");
  assert.equal(P("g12m-8").fs, 75); assert.equal(P("g12m-8").re, 6.7); assert.equal(P("g12m-16").re, 13.1);
  // the impedance peaks at fs at Re (1 + Qms/Qes); at 1 kHz the voice coil's inductance shows
  for (const id of ["c12n-8", "p12n-16", "g12m-8"]) {
    const p = Object.assign({ model: "ts" }, P(id));
    near(L.speakerZ(p, p.fs)[0], p.re * (1 + p.qms / p.qes), 0.01, `${id} peak`);
  }
  // in a circuit: 1 V at fs through 100 Ω, the speaker's voltage as its impedance says
  const p = Object.assign({}, P("c12n-8"), { model: "ts" }), r = run([sine(1, 1, 113), R(100, 1, 2), { type: "speaker", params: p, pins: { "+": 2, "-": 0 } }], "C12N");
  const z = L.speakerZ(p, 113)[0];
  near(acRms(r.tran.nodes[2]), Math.SQRT1_2 * z / Math.hypot(100 + z, 0), 0.03, "C12N at its resonance");
  assert.equal(BOM.describe({ type: "speaker", params: p }, 1).join(" | "), "Loudspeaker, Jensen C12N | 8Ω | 12″, ceramic, 50 W");
});

test("load box: resistive 8 Ω takes V²/8; reactive rises at its resonance; the attenuator's tap gives the speaker −20 dB and the power balances", () => {
  let r = run([sine(20, 1), { id: "LB", type: "loadbox", params: { kind: "resistive" }, pins: { "+": 1, "-": 0, "S+": 2, "S-": 0 } }], "dummy");
  near(acRms(r.tran.nodes[1]), 20 / Math.SQRT2, 0.005, "load voltage");
  // reactive: 10 V through 100 Ω at the cab's 100 Hz resonance and at 1 kHz
  const ts = Object.assign({ model: "ts" }, L.loadboxTS(8)), z100 = L.speakerZ(ts, 100)[0], z1k = L.speakerZ(ts, 1000)[0];
  assert.ok(z100 > 40 && z100 < 60, `peak ${z100} Ω`); assert.ok(z1k > 7.5 && z1k < 11, `1 kHz ${z1k} Ω`);
  for (const [f, z] of [[100, z100], [1000, z1k]]) {
    r = run([sine(10, 1, f), R(100, 1, 2), { type: "loadbox", params: {}, pins: { "+": 2, "-": 0, "S+": 3, "S-": 0 } }], "reactive " + f);
    near(acRms(r.tran.nodes[2]) / (10 / Math.SQRT2), z / Math.abs(100 + z), 0.1, `reactive at ${f} Hz`);
  }
  // attenuator −20 dB into an 8 Ω speaker: 0.1 of the voltage; the source gives the load's power and the speaker's
  r = run([sine(10, 1), R(1, 1, 3), { type: "loadbox", params: { kind: "resistive", att: "-20" }, pins: { "+": 3, "-": 0, "S+": 2, "S-": 0 } }, R(8, 2, 0)], "attenuator");
  const n = r.tran.nodes;
  near(acRms(n[2]) / acRms(n[3]), 0.1 * 8 / 8.05, 0.002, "−20 dB tap");
  near(pIn(n, 1, 3, 1), acRms(n[3]) ** 2 / 8 + acRms(n[2]) ** 2 / 8 + (acRms(n[2]) / 8) ** 2 * 0.05, 0.005, "power in = load + speaker");
  assert.equal(L.LIB.loadbox.build.length, 4);
});

test("variac: 50 % of 230 V, the winding's 2 % drop at full current, power in = power out + its loss; reflected current a × the load's", () => {
  const r = run([{ type: "mains", params: { vrms: 230, rs: 0 }, pins: { L: 1, N: 0 } }, R(0.01, 1, 3), { type: "variac", params: { set: 50, a: "2" }, pins: { L: 3, N: 0, O: 2 } }, R(100, 2, 0)], "variac");
  const n = r.tran.nodes, vin = acRms(n[3]), vout = acRms(n[2]), rw = L.variacR({ mains: "230", a: "2" });
  near(rw, 2.3, 1e-9, "winding: 2 % of 230 V at 2 A");
  near(vout, 0.5 * vin * 100 / (100 + rw), 0.002, "output");
  near(pIn(n, 1, 3, 0.01), vout * vout / 100 + (vout / 100) ** 2 * rw, 0.01, "power balance");
  near(acRms(n[1].map((x, k) => (x - n[3][k]) / 0.01)), 0.5 * vout / 100, 0.02, "mains current = half the load's");
});

test("bias probe: 1 Ω in the cathode lead (50 mA reads 50 mV); the anode sense draws nothing", () => {
  const r = run([V(400, 1), R(7000, 1, 2), { type: "biasprobe", pins: { K: 2, G: 3, A: 1 } }, R(1000, 3, 0)], "probe");
  const ik = (400) / 8001;
  near(r.dc.nodes[2] - r.dc.nodes[3], ik * 1, 0.001, "1 mV per mA");
  near(r.dc.nodes[3], ik * 1000, 0.001, "the cathode resistor's");
});

test("BOM and board: the reverb tank on the bill and on 4 wire pads; test gear only on the bench list", () => {
  assert.deepEqual(BOM.describe({ type: "reverb", params: L.LIB.reverb.defaults }, 1), ["Reverb tank (spring)", "4AB3C1B", "long, 2 springs, in 8Ω, out 2.25kΩ, decay 2.75–4 s"]);
  const comps = [{ id: "a", type: "reverb", label: "E1", params: L.LIB.reverb.defaults }, { id: "b", type: "loadbox", label: "RL1", params: L.LIB.loadbox.defaults },
    { id: "c", type: "variac", label: "T1", params: L.LIB.variac.defaults }, { id: "d", type: "biasprobe", label: "PA1", params: L.LIB.biasprobe.defaults }];
  assert.deepEqual(BOM.build(comps, {}).map(r => r.desc), ["Reverb tank (spring)"]);
  assert.equal(BOM.build(comps, { bench: true }).length, 4);
  const pins = L.LIB.reverb.pins({ params: {} }).map((q, i) => ({ id: q.id, net: i + 1 }));
  const g = B.physicalParts({ parts: [{ id: "x", type: "reverb", label: "E1", params: L.LIB.reverb.defaults, pins }, ...["loadbox", "variac", "biasprobe"].map(t => ({ id: t, type: t, label: "X", params: L.LIB[t].defaults, pins: L.LIB[t].pins({ params: L.LIB[t].defaults }).map((q, i) => ({ id: q.id, net: 10 + i })) }))] });
  assert.equal(g.length, 1, "test gear is not on the board");
  assert.equal(g[0].options[0], "WIRE-4");
  const map = B.padMap(g[0], B.footprint("WIRE-4", pins.map(p => p.id)));
  assert.deepEqual(new Set([...map.values()].flat().map(x => x.pin)), new Set(["IN", "IN-", "OUT", "OUT-"]));
});
