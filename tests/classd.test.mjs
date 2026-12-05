/**
 * The class-D amplifier ICs of 3.343.0 (TPA3116D2, TPA3118D2, TPA3255, TPA3251) in their datasheet
 * circuits (BTL, 10 µH and 680 nF a side, the speaker across the filtered outputs): the gain, the
 * maximum output power at 1 % and 10 % THD against the datasheets' tables and curves, the efficiency,
 * the real switching in a transient run against the averaged model, the undervoltage shutdown, the
 * overcurrent limit, and every pin on its HTSSOP pad (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js", "board-3d.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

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
const Lf = (l, a, b) => ({ type: "inductor", params: { l, dcr: 0.02 }, pins: { 1: a, 2: b } });
const V = (v, a) => ({ id: "VS", type: "vdc", params: { v }, pins: { "+": a, "-": 0 } });
const sine = (amp, a, freq = 1000) => ({ type: "siggen", params: { amp, freq, rs: 0.01 }, pins: { "+": a, "-": 0 } });
// node 1 PVCC, 9 VDD (12 V), 2 the source, 7 and 8 the filtered outputs
function amp(model, vs, rl, vin, o = {}) {
  const m = L.CLASSD_AMPS[model];
  const p = [V(vs, 1), sine(vin, 2), C(1e-6, 2, 3), C(1e-6, 0, 4),
    { id: "U", label: "DA1.1", type: "classd", params: Object.assign({ model }, o.params), pins: Object.assign({ "IN+": 3, "IN-": 4, "OUT+": 5, "OUT-": 6, PVCC: 1, GND: 0 }, m.vdd ? { VDD: 9 } : {}) },
    Lf(10e-6, 5, 7), Lf(10e-6, 6, 8), C(680e-9, 7, 0), C(680e-9, 8, 0), R(rl, 7, 8)];
  if (m.vdd) p.push({ type: "vdc", params: { v: o.vdd === undefined ? 12 : o.vdd }, pins: { "+": 9, "-": 0 } });
  return circuit(p);
}
const run = (nl, msg) => { const r = E.simulate(nl, { budgetMs: 30000 }); assert.ok(r.ok, `${msg}: ${r.error}`); return r; };
const vout = r => { const N = r.tran.samples - 1; return r.tran.nodes[7].slice(0, N).map((v, i) => v - r.tran.nodes[8][i]); };
// the fundamental's amplitude and the THD (harmonics 2…15) over the run's whole periods of 1 kHz
function thd(r) {
  const w = vout(r), N = w.length, per = Math.round(N * r.tran.dt * 1000), a = [];
  for (let h = 1; h <= 15; h++) { let re = 0, im = 0; for (let i = 0; i < N; i++) { const t = 2 * Math.PI * h * per * i / N; re += w[i] * Math.cos(t); im += w[i] * Math.sin(t); } a.push(2 * Math.hypot(re, im) / N); }
  return { a1: a[0], thd: Math.sqrt(a.slice(1).reduce((s, v) => s + v * v, 0)) / a[0] };
}
// the output power (W, continuous sine) at which the THD reaches `target`
function maxPower(model, vs, rl, target) {
  let lo = 0.05, hi = 10, P = 0;
  while (hi / lo > 1.005) {
    const vin = Math.sqrt(lo * hi), t = thd(run(amp(model, vs, rl, vin), model));
    if (t.thd > target) hi = vin; else { lo = vin; P = t.a1 * t.a1 / 2 / rl; }
  }
  return P;
}

test("class D: the gain of every model and setting (BTL, into 8 Ω), the TPA325x inverting", () => {
  for (const [model, m] of Object.entries(L.CLASSD_AMPS)) for (const g of m.gains) {
    const r = run(amp(model, m.vmin + 0.6 * (m.vmax - m.vmin), 8, 0.05, { params: { gain: g } }), `${model} ${g} dB`), t = thd(r);
    const db = 20 * Math.log10(t.a1 / 0.05);
    assert.ok(db > g - 0.5 && db < g + 0.1, `${model} at ${g} dB: ${db.toFixed(2)} dB (the 8 Ω load less the switches' and coils' resistance)`);
    // the sign: in phase for the TPA311x, inverted for the TPA325x (the output's value a quarter period in)
    const w = vout(r), q = w[Math.round(w.length / 4 / Math.round(w.length * r.tran.dt * 1000))];
    assert.equal(Math.sign(q), m.inv ? -1 : 1, `${model}: ${m.inv ? "inverting" : "non-inverting"}`);
  }
});

test("class D: the maximum output power at 1 % and 10 % THD against the datasheets (within 6 %)", () => {
  for (const [model, vs, rl, p1, p10] of [
    ["TPA3116D2", 21, 4, 43, 52],     // SLOS708G figure 14 (and 50 W at 10 % in table 6.6)
    ["TPA3116D2", 24, 8, 30, 37],     // figure 13
    ["TPA3255", 51, 4, 255, 315],     // SLASEA5 table 7.6
    ["TPA3251", 36, 4, 140, 175]]) {  // SLASEB7 table 7.6
    const a = maxPower(model, vs, rl, 0.01), b = maxPower(model, vs, rl, 0.1);
    assert.ok(Math.abs(a / p1 - 1) < 0.06, `${model} ${vs} V ${rl} Ω at 1 %: ${a.toFixed(1)} W, datasheet ${p1} W`);
    assert.ok(Math.abs(b / p10 - 1) < 0.06, `${model} ${vs} V ${rl} Ω at 10 %: ${b.toFixed(1)} W, datasheet ${p10} W`);
  }
});

test("class D: switching in the Transient tab against the averaged model: the output, the supply's power, the ripple, the body diodes", () => {
  const meas = pwm => {
    const r = E.transient(amp("TPA3116D2", 24, 4, 0.9), { tStop: 3e-3, maxStep: 2e-6, pwm });
    assert.ok(r.ok, r.error);
    const T = r.t, a = T.findIndex(t => t >= 1e-3), I = r.currents.VS;
    let ps = 0, po = 0, hi = -Infinity, lo = Infinity, sw = -Infinity;
    for (let i = a + 1; i < T.length; i++) {
      const dt = T[i] - T[i - 1], v = k => r.nodes[7][k] - r.nodes[8][k];
      ps += 24 * -(I[i] + I[i - 1]) / 2 * dt; po += (v(i) ** 2 + v(i - 1) ** 2) / 2 / 4 * dt;
      hi = Math.max(hi, v(i)); lo = Math.min(lo, v(i)); sw = Math.max(sw, r.nodes[5][i]);
    }
    return { po: po / (T[T.length - 1] - T[a]), ps: ps / (T[T.length - 1] - T[a]), pk: (hi - lo) / 2, sw, n: T.length };
  };
  const avg = meas(false), pwm = meas(true);
  assert.ok(Math.abs(avg.po / 35 - 1) < 0.05, `averaged: ${avg.po.toFixed(1)} W`);
  assert.ok(avg.po / avg.ps > 0.9, `averaged efficiency ${(avg.po / avg.ps * 100).toFixed(1)} % (datasheet ~90 % at 35 W)`);
  assert.ok(Math.abs(pwm.po / avg.po - 1) < 0.02, `switching ${pwm.po.toFixed(2)} W vs averaged ${avg.po.toFixed(2)} W`);
  assert.ok(Math.abs(pwm.ps / avg.ps - 1) < 0.03, `supply: switching ${pwm.ps.toFixed(2)} W vs averaged ${avg.ps.toFixed(2)} W`);
  assert.ok(pwm.sw > 24 && pwm.sw < 24.8, `the switch node to PVCC plus a body diode's drop at most: ${pwm.sw.toFixed(2)} V`);
  assert.ok(pwm.n > 20 * 400 * 2 && pwm.n < 200 * 400 * 2, `${pwm.n} points over 2 ms at 400 kHz`);
});

test("class D: undervoltage shutdown (PVCC, and the TPA3255's VDD), overcurrent limit into a short", () => {
  const out = (r) => thd(r).a1;
  assert.ok(out(run(amp("TPA3116D2", 4, 8, 0.05), "4 V")) < 0.01, "TPA3116D2 off at 4 V PVCC (UVLO 4.2 V)");
  assert.ok(out(run(amp("TPA3116D2", 5, 8, 0.05), "5 V")) > 0.8, "TPA3116D2 plays at 5 V");
  assert.ok(out(run(amp("TPA3255", 51, 8, 0.05, { vdd: 6 }), "VDD 6 V")) < 0.01, "TPA3255 off with VDD at 6 V");
  assert.ok(out(run(amp("TPA3255", 12, 8, 0.05), "PVCC 12 V")) < 0.01, "TPA3255 off at 12 V PVCC (UVLO 14.5 V)");
  for (const model of ["TPA3116D2", "TPA3255"]) {
    const m = L.CLASSD_AMPS[model], r = run(amp(model, m.vmax - 2, 0.05, 5), `${model} short`), ipk = Math.max(...vout(r).map(Math.abs)) / 0.05;
    assert.ok(ipk < m.ilim * 1.02 && ipk > m.ilim * 0.7, `${model}: ${ipk.toFixed(1)} A peak into a short (limit ${m.ilim} A)`);
  }
});

test("class D footprints: HTSSOP-32 (TPA3118D2 with its pad), HTSSOP-44, both channels on one package, every pin on its pad", () => {
  const phys = (params, labels) => B.physicalParts({ parts: labels.map((label, n) => { const p = Object.assign({}, L.LIB.classd.defaults, params); return { id: "x" + n, type: "classd", label, params: p, pins: L.LIB.classd.pins({ params: p, label }).map((q, i) => ({ id: q.id, net: 100 * n + i + 1 })) }; }) })[0];
  const pins = (g, fp, pads) => { const map = B.padMap(g, B.footprint(fp, g.members[0].pins.map(p => p.id))); return pads.map(k => (map.get(k) || []).map(x => x.pin).join()); };
  for (const [model, fp] of [["TPA3116D2", "HTSSOP-32"], ["TPA3118D2", "HTSSOP-32-EP"], ["TPA3255", "HTSSOP-44"], ["TPA3251", "HTSSOP-44"]]) {
    const g = phys({ model }, ["DA1.1", "DA1.2"]);
    assert.equal(g.options[0], fp, model);
    const f = B.footprint(fp, g.members[0].pins.map(p => p.id)), map = B.padMap(g, f), got = new Set([...map.values()].flat().map(x => x.comp + ":" + x.pin));
    g.members.forEach(m => m.pins.forEach(p => assert.ok(got.has(m.id + ":" + p.id), `${model}: ${m.label} pin ${p.id}`)));
  }
  assert.deepEqual(pins(phys({ model: "TPA3116D2" }, ["DA1.1", "DA1.2"]), "HTSSOP-32", ["10", "11", "23", "21", "4", "5", "29", "27", "18", "22"]), ["IN+", "IN-", "OUT+", "OUT-", "IN+", "IN-", "OUT+", "OUT-", "PVCC,PVCC", "GND,GND"]);
  assert.deepEqual(pins(phys({ model: "TPA3118D2" }, ["DA1.1", "DA1.2"]), "HTSSOP-32-EP", ["33"]), ["GND,GND"]);
  assert.deepEqual(pins(phys({ model: "TPA3255" }, ["DA1.1", "DA1.2"]), "HTSSOP-44", ["5", "6", "39", "40", "35", "16", "17", "32", "27", "28", "2", "37"]),
    ["IN+", "IN-", "OUT+", "OUT+", "OUT-", "IN+", "IN-", "OUT+", "OUT-", "OUT-", "VDD,VDD", "PVCC,PVCC"]);
});
