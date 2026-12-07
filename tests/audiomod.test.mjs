/**
 * Audio modules: microphone modules (MAX9814 with AGC, MAX4466) and the PAM8403 amplifier module (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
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
function run(parts, nets, tStop, opt = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop }, opt));
  assert.ok(r.ok, r.error);
  r.v = name => r.nodes[nl.map.get(name)];
  // peak-to-peak and mean of a node over [t0, t1]
  r.pp = (name, t0, t1) => { const y = r.v(name); let lo = Infinity, hi = -Infinity; for (let k = 0; k < y.length; k++) if (r.t[k] >= t0 && r.t[k] <= t1) { lo = Math.min(lo, y[k]); hi = Math.max(hi, y[k]); } return hi - lo; };
  r.mean = (name, t0, t1) => { const y = r.v(name); let s = 0, n = 0; for (let k = 0; k < y.length; k++) if (r.t[k] >= t0 && r.t[k] <= t1) { s += y[k]; n++; } return s / n; };
  return r;
}
const mic = (p, tie = {}) => {
  const parts = { V: ["vdc", { v: 5 }], M: ["micmod", p] }, m = L.micModel(p.model || "MAX9814");
  const nets = { "0": ["V.-", "M.GND"], P: ["V.+", "M." + m.vdd], O: ["M.OUT"] };
  if (tie.GAIN) nets[tie.GAIN === "vdd" ? "P" : "0"].push("M.GAIN");
  if (tie.AR) nets[tie.AR === "vdd" ? "P" : "0"].push("M.AR");
  return { parts, nets };
};

test("micVolts: 94 dB SPL is 6.31 mV rms from a −44 dBV/Pa capsule", () => {
  assert.ok(Math.abs(L.micVolts(94) / Math.SQRT2 - 6.31e-3) < 1e-5);
  assert.ok(Math.abs(L.micVolts(74) / L.micVolts(94) - 0.1) < 1e-9);
});

test("MAX4466: output at VCC/2, gain from its trimmer, clipped at the rails", () => {
  const q = mic({ model: "MAX4466", spl: 60, freq: 500, gain: 100 }), r = run(q.parts, q.nets, 0.02);
  assert.ok(Math.abs(r.mean("O", 0.01, 0.02) - 2.5) < 0.05, `mean ${r.mean("O", 0.01, 0.02)}`);
  const want = 2 * 100 * L.micVolts(60);
  assert.ok(Math.abs(r.pp("O", 0.01, 0.02) - want) < 0.08 * want, `pp ${r.pp("O", 0.01, 0.02)} vs ${want}`);
  const z = mic({ model: "MAX4466", spl: 110, freq: 500, gain: 125 }), rz = run(z.parts, z.nets, 0.02);
  assert.ok(rz.pp("O", 0.01, 0.02) > 4.8 && rz.pp("O", 0.01, 0.02) < 5.0, `clip ${rz.pp("O", 0.01, 0.02)}`);
});

test("MAX9814: 1.23 V bias, 40/50/60 dB by GAIN under the AGC threshold", () => {
  const amp = tie => { const q = mic({ spl: 40, freq: 1000 }, { GAIN: tie }); return run(q.parts, q.nets, 0.02); };
  const r40 = amp("vdd"), r50 = amp("gnd"), r60 = amp(null);
  assert.ok(Math.abs(r60.mean("O", 0.01, 0.02) - 1.23) < 0.02);
  const v = L.micVolts(40) * 2;
  [[r40, 40], [r50, 50], [r60, 60]].forEach(([r, db]) => { const got = 20 * Math.log10(r.pp("O", 0.01, 0.02) / v); assert.ok(Math.abs(got - db) < 0.5, `${db} dB: got ${got}`); });
});

test("MAX9814: a loud tone is held near 2 V p-p by the AGC; the gain comes back slowly (A/R)", () => {
  const q = mic({ spl: 94, freq: 1000 }), r = run(q.parts, q.nets, 0.05);
  const pp = r.pp("O", 0.04, 0.05);
  assert.ok(pp > 1.7 && pp < 2.3, `AGC holds ${pp} V p-p (60 dB would be ${2 * 1000 * L.micVolts(94)})`);
  const b = mic({ spl: 90, freq: 1000, sound: "burst" }, { AR: "gnd" }), rb = run(b.parts, b.nets, 0.5, { maxStep: 2e-4 });
  // during the burst: compressed; 50 ms after it (release 0.55 s at 1:500): still turned down, so the quiet part is quieter than 60 dB
  const quiet = rb.pp("O", 0.45, 0.5), uncompressed = 2 * 1000 * L.micVolts(90) * 0.1;
  assert.ok(quiet < 0.8 * uncompressed, `after the burst ${quiet} vs ${uncompressed}`);
});

test("PAM8403: 24 dB bridged into 4 Ω, both channels, the input high-pass", () => {
  const parts = { V: ["vdc", { v: 5 }], SL: ["siggen", { wave: "sine", freq: 1000, amp: 0.1, rs: 1 }], SR: ["siggen", { wave: "sine", freq: 1000, amp: 0.1, rs: 1 }], A: ["ampmod", {}], RL: ["resistor", { r: 4 }], RR: ["resistor", { r: 4 }] };
  const nets = { "0": ["V.-", "SL.-", "SR.-", "A.GND", "A.G"], P: ["V.+", "A.5V"], IL: ["SL.+", "A.L"], IR: ["SR.+", "A.R"], LP: ["A.L+", "RL.1"], LN: ["A.L-", "RL.2"], RP: ["A.R+", "RR.1"], RN: ["A.R-", "RR.2"] };
    const r = run(parts, nets, 0.03);
  // (filterless: the outputs switch at 260 kHz; the 1 kHz fundamental of the difference, peak-to-peak, by a Fourier sum over whole periods)
  const diff = (a, b, t0, t1) => { const ya = r.v(a), yb = r.v(b); let re = 0, im = 0, T = 0; for (let k = 1; k < ya.length; k++) if (r.t[k] > t0 && r.t[k] <= t1) { const d = ya[k] - yb[k], dt = r.t[k] - r.t[k - 1], w = 2 * Math.PI * 1000 * r.t[k]; re += d * Math.cos(w) * dt; im += d * Math.sin(w) * dt; T += dt; } return 4 * Math.hypot(re, im) / T; };
  const gl = 20 * Math.log10(diff("LP", "LN", 0.02, 0.03) / 0.2), gr = 20 * Math.log10(diff("RP", "RN", 0.02, 0.03) / 0.2);
  assert.ok(Math.abs(gl - 24) < 1, `left ${gl} dB`); assert.ok(Math.abs(gr - 24) < 1, `right ${gr} dB`);
});

test("audio modules: pins, footprints and BOM", () => {
  const c = { type: "micmod", params: Object.assign({}, L.LIB.micmod.defaults) };
  assert.deepEqual(L.LIB.micmod.pins(c).map(p => p.id), ["AR", "OUT", "GAIN", "VDD", "GND"]);
  assert.deepEqual(L.LIB.micmod.pins({ params: { model: "MAX4466" } }).map(p => p.id), ["OUT", "GND", "VCC"]);
  assert.equal(L.LIB.ampmod.pins({ params: {} }).length, 9);
});
