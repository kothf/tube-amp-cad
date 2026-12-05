/**
 * Real chokes and heater transformers (cad-components.js CHOKES, HEATER_TX): the catalogue values
 * from Hammond's drawings, the gapped core against Hammond's one published sweep (159ZJ), a choke
 * filter's ripple as the core saturates, and the heater transformers' no-load and rated-load
 * voltages against the drawings, and the 290 / 291 guitar power transformers' no-load volts on each kind
 * of primary, HV and bias winding (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

const near = (actual, expected, relTol, msg) => assert.ok(Math.abs(actual - expected) <= relTol * Math.abs(expected), `${msg}: got ${actual}, expected ${expected} ±${relTol * 100}%`);
function circuit(parts) {
  let n = 0;
  parts.forEach(p => Object.values(p.pins).forEach(v => { n = Math.max(n, v); }));
  const els = [];
  parts.forEach((p, i) => {
    const c = { id: p.id || "p" + i, type: p.type, label: "", params: Object.assign({}, L.LIB[p.type].defaults, p.params) };
    L.LIB[p.type].build(c, pin => (p.pins[pin] !== undefined ? p.pins[pin] : ++n), () => ++n, els);
  });
  return { nodeCount: n + 1, elements: els };
}
const rms = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += (a[k] - b[k]) ** 2; return Math.sqrt(s / a.length); };

test("chokes: values as on Hammond's drawings", () => {
  assert.equal(Object.keys(L.CHOKE_TX).length, 29);
  assert.deepEqual(L.CHOKE_TX["193J"], { name: "Hammond 193J", series: "193", l: 10, i: 0.2, dcr: 79, v: 600 });
  assert.deepEqual([L.CHOKE_TX["159P"].l, L.CHOKE_TX["159P"].i, L.CHOKE_TX["159P"].dcr], [10, 0.125, 145.9]);
  assert.deepEqual([L.CHOKE_TX["193Q"].l, L.CHOKE_TX["193Q"].i, L.CHOKE_TX["193Q"].dcr, L.CHOKE_TX["193Q"].v], [10, 0.5, 57, 1000]);
  for (const [k, m] of Object.entries(L.CHOKE_TX)) {
    assert.ok(m.l > 0 && m.i > 0 && m.dcr > 0, k);
    // a choke's I²R at its rating stays a few watts (the enclosed 15 lb 193Q: 14 W; a typo in a table would show here)
    assert.ok(m.i * m.i * m.dcr < 15, `${k}: ${m.i * m.i * m.dcr} W`);
  }
});

test("chokes: the gapped core follows Hammond's 159ZJ sweep (11 mH unloaded, 10 mH at 5 A, 4.5 mH at 10 A)", () => {
  near(L.chokeAt(0.010, 5, 5), 0.010, 0.001, "at the rated current");
  near(L.chokeAt(0.010, 5, 0), 0.011, 0.05, "unloaded");
  near(L.chokeAt(0.010, 5, 10), 0.0045, 0.12, "at twice the rating");
  assert.equal(L.chokeAt(5, 0, 1), 5, "no rating: never saturates");
});

test("chokes: a choke-input filter's ripple follows the inductance, and rises past the rating", () => {
  const ripple = mult => {
    const m = L.CHOKE_TX["193J"], vdc = 300, i = mult ? mult * m.i : 1e-4;
    const r = E.simulate(circuit([{ type: "vdc", params: { v: vdc, rs: 0.01 }, pins: { "+": 1, "-": 0 } },
      { type: "siggen", params: { amp: 10, freq: 100, rs: 0.01, wave: "sine" }, pins: { "+": 2, "-": 1 } },
      { type: "inductor", params: { model: "193J", l: m.l, dcr: m.dcr, imax: m.i, vmax: m.v }, pins: { 1: 2, 2: 3 } },
      { type: "electrolytic", params: { c: 100e-6 }, pins: { "+": 3, "-": 0 } }, { type: "resistor", params: { r: vdc / i }, pins: { 1: 3, 2: 0 } }]), { budgetMs: 20000 });
    assert.ok(r.ok, r.error);
    const w = r.tran.nodes[3], mean = w.reduce((a, b) => a + b) / w.length; let pk = 0; for (const v of w) pk = Math.max(pk, Math.abs(v - mean));
    return { pk, mean, lEff: 10 / pk / ((2 * Math.PI * 100) ** 2 * 100e-6) };
  };
  const at = ripple(1), over = ripple(2);
  near(at.lEff, 10, 0.05, "the inductance the ripple shows at the rated 200 mA");
  near(at.mean, 300 - 0.2 * 79, 0.01, "the DC drop across 79 Ω");
  assert.ok(over.pk > 1.6 * at.pk, `twice the rating: ripple ${over.pk} vs ${at.pk}`);
});

test("chokes: the model stays shown, marked edited, and goes to the BOM with its part number", () => {
  const f = L.LIB.inductor.fields.find(x => x.key === "model"), c = { type: "inductor", params: Object.assign({}, L.LIB.inductor.defaults) };
  assert.equal(f.get(c), "");
  f.apply(c, "193M");
  assert.deepEqual([c.params.l, c.params.dcr, c.params.imax, c.params.vmax], [10, 63, 0.3, 800]);
  assert.equal(L.LIB.inductor.partNo(c), "193M");
  c.params.dcr = 70;
  assert.deepEqual(L.chokeModel(c).edited, ["dcr"]);
  assert.match(f.options(c).find(o => o[0] === "193M")[1], /\(edited\)$/);
  assert.equal(L.LIB.inductor.partNo(c), "");
  // chassis mount: wire pads first
  const g = { type: "inductor", members: [{ params: c.params, pins: [{ id: "1" }, { id: "2" }] }] };
  assert.equal(B.fpOptions(g)[0], "WIRE-2");
  assert.ok(!B.fpOptions(g).some(n => /^CHIP-/.test(n)), "no SMD chip for a chassis choke");
  // the generic one keeps its board-mount choices
  assert.equal(B.fpOptions({ type: "inductor", members: [{ params: { l: 0.01, dcr: 1 }, pins: [{ id: "1" }, { id: "2" }] }] })[0], "AXIAL-15.24");
});

test("heater transformers: no-load and rated-load voltages as on Hammond's drawings, on either primary wiring", () => {
  const run = (model, tap, vin, load) => {
    const r = E.simulate(circuit([{ type: "mains", params: { vrms: vin, freq: "60", rs: 0.01 }, pins: { L: 1, N: 2 } },
      { type: "htx", params: { model, tap }, pins: { P1: 1, P2: 2, S1: 3, CT: 0, S2: 4 } }, { type: "resistor", params: { r: load }, pins: { 1: 3, 2: 4 } }]), { budgetMs: 20000 });
    assert.ok(r.ok, r.error);
    return rms(r.tran.nodes[3], r.tran.nodes[4]);
  };
  near(run("266M6", "234", 234, 1e6), 7.304, 0.005, "266M6 no load (drawing: 2 × 3.652 V)");
  near(run("266M6", "234", 234, 6.3 / 3), 6.3, 0.005, "266M6 at 3 A");
  near(run("266M6", "117", 117, 6.3 / 3), 6.3, 0.005, "266M6 on 117 V, primaries in parallel");
  near(run("166M12", "117", 117, 1e6), 14.19, 0.005, "166M12 no load (drawing 14.19 V)");
  near(run("166F6", "115", 115, 1e6), 7.604, 0.005, "166F6 no load (drawing 7.604 V)");
  near(run("166L6", "115", 115, 6.3 / 2), 6.3, 0.005, "166L6 at 2 A (estimated regulation)");
});

test("heater transformers: ratings from Hammond's pages, the 266's parallel wiring and the current from the terminals", () => {
  assert.equal(Object.keys(L.HEATER_TX).length, 31);
  for (const [k, [vp, vs, ia, va]] of Object.entries(L.HEATER_TX)) near(vs * ia, va, 0.02, `${k}: V × A = VA`);
  const h = L.heaterTx("266L6", "234", "par");
  assert.deepEqual([h.vs, h.ia, h.ct], [3.15, 4, false]);
  assert.equal(L.LIB.htx.pins({ params: { model: "266L6", tap: "234", wiring: "par" } }).some(p => p.id === "CT"), false);
  // the regulation estimate where Hammond gives none: between the drawings' 21 % (2 VA) and 13 % (38 VA)
  const e = L.heaterTx("166N6", "115");
  assert.ok(!e.measured && e.reg > 0.1 && e.reg < 0.14, String(e.reg));
  const m = L.heaterTx("166M12", "117"), w = n => Array.from({ length: 64 }, (x, k) => n * Math.sin(2 * Math.PI * k / 64));
  near(L.heaterTxCurrent(m, w(117 * Math.SQRT2), w(0), w(12.6 * Math.SQRT2), w(0)), 3, 0.02, "the rated current from the rated terminal voltages");
});

test("guitar power transformers (290 / 291): no-load volts as on the drawings, CT or single HV, bias tap and bias winding", () => {
  const run = (model, tap, vin, opts = {}) => {
    const m = L.POWER_TX[model], pins = { P1: 1, P2: 2, HT1: 3, HT2: 4 };
    if (m.ct) pins.CT = 0;
    const parts = [{ type: "mains", params: { vrms: vin, freq: "60", rs: 0.01 }, pins: { L: 1, N: 2 } },
      { type: "ptx_cat", params: { model, tap, bias: opts.bias ? "yes" : "no" }, pins }, { type: "resistor", params: { r: 1e7 }, pins: { 1: 3, 2: 0 } }];
    if (!m.ct) parts.push({ type: "resistor", params: { r: 1e7 }, pins: { 1: 4, 2: 0 } });
    if (opts.bias && m.bias) { pins.B = 5; parts.push({ type: "resistor", params: { r: 1e7 }, pins: { 1: 5, 2: 0 } }); }
    if (opts.bias && m.aux) { pins.X1 = 6; pins.X2 = 0; parts.push({ type: "resistor", params: { r: 1e7 }, pins: { 1: 6, 2: 0 } }); }
    const r = E.simulate(circuit(parts), { budgetMs: 20000 });
    assert.ok(r.ok, `${model}: ${r.error}`);
    const z = r.tran.nodes[3].map(() => 0), v = n => r.tran.nodes[n];
    return { ht: rms(v(3), v(4)), half: m.ct ? rms(v(3), z) : null, b: opts.bias && m.bias ? rms(v(5), z) : null, x: opts.bias && m.aux ? rms(v(6), z) : null };
  };
  assert.equal(Object.keys(L.POWER_TX).filter(k => /^29[01]/.test(k)).length, 33);
  let m = run("290DX", "120", 120, { bias: true });
  near(m.ht, 712.3, 0.005, "290DX HV"); near(m.half, 356.15, 0.005, "290DX half"); near(m.b, 53.01, 0.005, "290DX bias tap");
  m = run("290QX", "240", 240, { bias: true });            // two 120 V primaries in series, a single HV winding, a 25 V bias winding
  near(m.ht, 353.7, 0.005, "290QX HV (no CT)"); near(m.x, 27.27, 0.005, "290QX bias winding");
  near(run("290QX", "120", 120).ht, 353.7, 0.005, "290QX primaries in parallel");
  near(run("291KX", "230", 230).ht, 707.1, 0.005, "291KX: 230 V on its 230 V tap");
  near(run("290NX", "240", 240).ht, 591.4, 0.005, "290NX at 240 V");
  near(run("291HX", "115", 115, { bias: true }).x, 25.39, 0.005, "291HX 24 V CT winding");
  near(run("290SX", "100", 100).ht, 348.7, 0.005, "290SX on its 100 V tap");
  // the primary tap follows the model; a 120 V-only one says it needs a step-down on 230 V mains
  const f = L.LIB.ptx_cat.fields.find(q => q.key === "model"), c = { type: "ptx_cat", params: { model: "373BX", tap: "230", bias: "yes" } };
  f.apply(c, "290WX");
  assert.deepEqual([c.params.tap, c.params.bias], ["120", "no"]);
  assert.match(L.LIB.ptx_cat.info(c), /step-down/);
  assert.deepEqual(L.LIB.ptx_cat.pins(c).map(p => p.id), ["P1", "P2", "HT1", "HT2"]);
  f.apply(c, "291KX"); assert.equal(c.params.tap, "120");
  assert.equal(L.LIB.ptx_cat.partNo(c), "291KX");
  // on the board: chassis wire pads, one per pin
  for (const [model, bias] of [["290QX", "yes"], ["290DX", "yes"], ["290WX", "no"], ["373BX", "no"]]) {
    const p = { model, tap: "120", bias }, pins = L.LIB.ptx_cat.pins({ params: p });
    const g = B.physicalParts({ parts: [{ id: "x", type: "ptx_cat", label: "T1", params: p, pins: pins.map((q, i) => ({ id: q.id, net: i + 1 })) }] })[0];
    assert.equal(g.options[0], `WIRE-${pins.length}`, model);
  }
});

test("Antek toroidal power transformers: no-load volts and the loaded volts of each test sheet's load test", () => {
  // the sheet's load test: 120 V 60 Hz on the primaries in parallel, a resistor on one HV winding
  // (an AS-05T) or on the two in parallel (here: across one half, at half the current)
  const run = (model, rl) => {
    const m = L.POWER_TX[model], pins = { P1: 1, P2: 2, HT1: 3, HT2: 4 };
    if (m.ct) pins.CT = 0;
    const parts = [{ type: "mains", params: { vrms: 120, freq: "60", rs: 0.01 }, pins: { L: 1, N: 2 } },
      { type: "ptx_cat", params: { model, tap: "120", bias: "no" }, pins }, { type: "resistor", params: { r: rl }, pins: { 1: 3, 2: m.ct ? 0 : 4 } }];
    if (!m.ct) parts.push({ type: "resistor", params: { r: 1e7 }, pins: { 1: 4, 2: 0 } });
    const r = E.simulate(circuit(parts), { budgetMs: 20000 });
    assert.ok(r.ok, `${model}: ${r.error}`);
    return rms(r.tran.nodes[3], m.ct ? r.tran.nodes[3].map(() => 0) : r.tran.nodes[4]);
  };
  const ants = Object.keys(L.POWER_TX).filter(k => /^AS-/.test(k));
  assert.equal(ants.length, 20);
  // [model, no-load V, loaded V, load A (both windings / the one winding)] from the sheets
  const sheets = [["AS-05T240", 249, 206, 0.21], ["AS-05TC250", 259, 248, 0.08], ["AS-1T150", 157, 137, 0.8], ["AS-1T250", 257, 237, 0.5], ["AS-1T275", 284, 264, 0.35],
    ["AS-1T350", 360, 346, 0.3], ["AS-2T300", 303, 275, 1.0], ["AS-4T360", 365, 342, 1.2]];
  for (const [k, v0, v1, a] of sheets) {
    const m = L.POWER_TX[k];
    near(run(k, 1e7), v0, 0.01, `${k} no load`);
    // one half carries half of the test's current at the test's voltage
    const vl = run(k, m.ct ? v1 / (a / 2) : v1 / a);
    // (within 8 %: the model has the windings' resistance but not their leakage inductance, which the
    // smaller ones' tests at or past full load show; most land within 3 %)
    assert.ok(Math.abs(vl - v1) / v1 < 0.08, `${k}: ${vl.toFixed(1)} V loaded, the sheet ${v1} V`);
  }
  const c = { type: "ptx_cat", params: { model: "AS-1T250", tap: "240", bias: "no" } };
  assert.match(L.LIB.ptx_cat.info(c), /250-0-250 V 200 mA AC/);
  assert.match(L.LIB.ptx_cat.info(c), /toroidal/i);
});

test("Lundahl interstage and input transformers: the datasheet's ratio and band", () => {
  const P = id => L.ITX_PRESETS.find(p => p.id === id);
  // LL1538 from 200 Ω: ×5 at 1 kHz, within 0.3 dB at 10 Hz (its inductance is fitted to that)
  const gain = (f) => {
    const r = E.simulate(circuit([{ type: "siggen", params: { amp: 0.1, freq: f, rs: 200 }, pins: { "+": 1, "-": 0 } },
      { type: "itx", params: P("ll1538"), pins: { P1: 1, P2: 0, S1: 2, S2: 0 } }, { type: "resistor", params: { r: 1e7 }, pins: { 1: 2, 2: 0 } }]), { budgetMs: 20000 });
    assert.ok(r.ok, r.error);
    const z = r.tran.nodes[2].map(() => 0); return rms(r.tran.nodes[2], z) / (0.1 / Math.SQRT2);
  };
  const g1k = gain(1000);
  near(g1k, 5, 0.02, "LL1538 at 1 kHz");
  const g10 = gain(10);
  assert.ok(20 * Math.log10(g10 / g1k) > -0.35, `LL1538 at 10 Hz: ${(20 * Math.log10(g10 / g1k)).toFixed(2)} dB`);
  // LL1660 Alt V: 2.25 : 2 + 2, each grid gets 0.89 of the primary's swing, in opposite phase
  const r = E.simulate(circuit([{ type: "siggen", params: { amp: 1, freq: 1000, rs: 100 }, pins: { "+": 1, "-": 0 } },
    { type: "itx", params: P("ll1660v"), pins: { P1: 1, P2: 0, S1: 2, SC: 0, S2: 3 } },
    { type: "resistor", params: { r: 1e6 }, pins: { 1: 2, 2: 0 } }, { type: "resistor", params: { r: 1e6 }, pins: { 1: 3, 2: 0 } }]), { budgetMs: 20000 });
  assert.ok(r.ok, r.error);
  const z = r.tran.nodes[2].map(() => 0);
  near(rms(r.tran.nodes[2], z), 0.889 / Math.SQRT2, 0.02, "LL1660 Alt V, one grid");
  near(rms(r.tran.nodes[2], r.tran.nodes[3]), 2 * 0.889 / Math.SQRT2, 0.02, "LL1660 Alt V, grid to grid");
  const c = { type: "itx", params: P("ll1660s") }; c.params.preset = "ll1660s";
  assert.match(L.LIB.itx.info(c), /Datasheet: LL1660\/10mA Alt S/);
});

test("Schaffner RN mains common-mode chokes: noise on both lines meets L, the mains current only the DC resistance and the leakage", () => {
  assert.equal(Object.keys(L.CMCHOKES).length, 13);
  assert.deepEqual(L.CMCHOKES["RN122-2-02-6M8"], { a: 2, l: 6.8e-3, r: 0.156, h: "RN122" });
  for (const [k, m] of Object.entries(L.CMCHOKES)) {
    assert.ok(L.CMC_HOUSINGS[m.h], k);
    assert.ok(k.startsWith(m.h), k);
    // the datasheet's codes carry the current and the inductance: RN122-2-02-6M8 is 2 A, 6.8 mH
    const [, a, , lc] = k.split("-"); assert.equal(+a, m.a, k); assert.equal(+lc.replace("M", "."), m.l * 1e3, k);
  }
  const chokeOut = (pins, f, load, src) => {
    const parts = [src, { type: "cmchoke", params: { model: "RN122-2-02-6M8" }, pins }].concat(load);
    const r = E.simulate(circuit(parts), { budgetMs: 20000 }); assert.ok(r.ok, r.error); return r;
  };
  // common mode at 10 kHz: both windings fed from one 50 Ω source, each output into 50 Ω: about
  // 25 / |75 + j·2π·10k·6.8m| = 0.058 of the source, where a wire would give 0.333
  const cm = chokeOut({ 1: 1, 3: 1, 2: 2, 4: 3 }, 1e4, [{ type: "resistor", params: { r: 50 }, pins: { 1: 2, 2: 0 } }, { type: "resistor", params: { r: 50 }, pins: { 1: 3, 2: 0 } }],
    { type: "siggen", params: { amp: 1, freq: 1e4, rs: 50 }, pins: { "+": 1, "-": 0 } });
  const z = cm.tran.nodes[2].map(() => 0), vcm = rms(cm.tran.nodes[2], z) / (1 / Math.SQRT2);
  near(vcm, 25 / Math.hypot(75, 2 * Math.PI * 1e4 * 6.8e-3), 0.1, "common-mode output at 10 kHz");
  // differential: 230 V 50 Hz through live 1-2, a 50 Ω load, back through neutral 4-3: the load
  // sees 230 · 50 / (50 + 2 · 0.156) less the leakage's tiny drop
  const dm = chokeOut({ 1: 1, 2: 2, 4: 3, 3: 4 }, 50, [{ type: "resistor", params: { r: 50 }, pins: { 1: 2, 2: 3 } }],
    { type: "mains", params: { vrms: 230, freq: "50", rs: 0.01 }, pins: { L: 1, N: 4 } });
  near(rms(dm.tran.nodes[2], dm.tran.nodes[3]), 230 * 50 / 50.312, 0.01, "mains across the load");
  // its board pattern: four pins a × b apart, the potted body over them, and the BOM row
  const fp = B.footprint("CMC-RN122");
  assert.deepEqual(fp.pads.map(p => [p.name, p.x, p.y]), [["1", 0, 15], ["2", 25, 15], ["3", 0, 0], ["4", 25, 0]]);
  assert.equal(fp.silk[0].w, 28);
  assert.match(L.LIB.cmchoke.info({ params: { model: "RN142-4-02-3M3" } }), /two windings of 3\.3mH/);
});

test("Soviet unified transformers (ТН, ТАН, ТПП): the catalogue's rows, rated voltages at rated load, terminals, ERC, BOM", () => {
  assert.deepEqual(Object.values(L.SOV_TX).map(t => Object.keys(t).length), [57, 117, 126]);
  // each row's windings add up to about its rated power (a tapped heater winding counted at 6.3 V; the
  // catalogue's power is the core's rating, so the windings may stay a little under it)
  for (const fam of Object.values(L.SOV_TX)) for (const k of Object.keys(fam)) {
    const m = L.sovTx(k), p = m.windings.reduce((s, w) => s + w.v[w.v.length - 1] * w.i, 0);
    assert.ok(p > 0.6 * m.va && p < 1.32 * m.va, `${m.name}: windings ${p.toFixed(1)} W against ${m.va} W`);
  }
  assert.deepEqual(L.sovTx("TN46").windings.map(w => w.pins.join("-")), ["7-8", "9-10", "11-12-13", "14-15-16"]);
  assert.deepEqual(L.sovTx("TN5").windings.map(w => w.pins.join("-")), ["7-8", "9-10-11"]);
  assert.deepEqual(L.sovTx("TAN28").windings.map(w => `${w.pins.join("-")} ${w.v[0]} V ${w.i} A`), ["7-8 56 V 0.16 A", "9-10 56 V 0.16 A", "11-12 40 V 0.2 A", "13-14 40 V 0.2 A", "15-16 16 V 0.2 A", "17-18 16 V 0.2 A", "19-21 6.3 V 1.6 A", "22-24 6.3 V 1.6 A"]);
  assert.deepEqual(L.sovTx("TPP259").windings.map(w => w.v[0]), [5, 5, 20, 20, 1.34, 1.34]);
  const run = (model, load) => {
    const m = L.sovTx(model), tx = { type: "sovtx", params: { model }, pins: { P1: 1, P2: 2 } }, parts = [{ type: "mains", params: { vrms: 220, freq: "50", rs: 0.01 }, pins: { L: 1, N: 2 } }], ends = [];
    let n = 10;
    m.windings.forEach(w => { const a = ++n, b = ++n; tx.pins[w.pins[0]] = a; tx.pins[w.pins[w.pins.length - 1]] = b; if (w.pins.length === 3) tx.pins[w.pins[1]] = ++n;
      parts.push({ type: "resistor", params: { r: load ? w.v[w.v.length - 1] / w.i : 1e7 }, pins: { 1: a, 2: b } }, { type: "resistor", params: { r: 1e6 }, pins: { 1: b, 2: 0 } }); ends.push([a, b]); });
    parts.push(tx);
    const r = E.simulate(circuit(parts), { budgetMs: 20000 });
    assert.ok(r.ok, r.error);
    return ends.map(([a, b]) => rms(r.tran.nodes[a], r.tran.nodes[b]));
  };
  for (const model of ["TN1", "TN46", "TAN28", "TPP201", "TPP323"]) {
    const m = L.sovTx(model), full = run(model, true), open = run(model, false);
    m.windings.forEach((w, k) => {
      near(full[k], w.v[w.v.length - 1], 0.02, `${m.name} ${w.pins.join("-")} at rated current`);
      near(open[k], w.v[w.v.length - 1] * (1 + m.reg), 0.02, `${m.name} ${w.pins.join("-")} at no load`);
    });
  }
  // the winding current from its terminals, the pins and the ERC's winding groups, the BOM line
  const m = L.sovTx("TN46"), w = m.windings[0], sw = n => Array.from({ length: 64 }, (x, k) => n * Math.sin(2 * Math.PI * k / 64));
  near(L.sovTxCurrent(m, w, sw(220 * Math.SQRT2), sw(0), sw(6.3 * Math.SQRT2), sw(0)), 2.3, 0.02, "the rated current from the rated terminal voltages");
  assert.deepEqual(L.LIB.sovtx.pins({ params: { model: "TN46" } }).map(p => p.id), ["P1", "P2", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16"]);
  const bom = globalThis.BomLib.describe({ type: "sovtx", params: { model: "TAN28" } });
  assert.deepEqual(bom.slice(0, 2), ["Mains transformer", "ТАН28-127/220-50"]);
  assert.match(bom[2], /^60 W, 220 V primary: 7-8 56 V 0.16 A/);
  assert.deepEqual(B.fpOptions({ type: "sovtx", members: [{ params: { model: "TN46" }, pins: L.LIB.sovtx.pins({ params: { model: "TN46" } }) }] })[0], "WIRE-12");
});

test("Lundahl MC step-ups: every connection a kind, ratios and resistances from the datasheets", () => {
  const P = id => L.ITX_PRESETS.find(p => p.id === id);
  assert.equal(L.ITX_PRESETS.filter(p => /^ll(19|92|16|96)/.test(p.id) && /MC step-up/.test(p.name)).length, 19);
  assert.deepEqual([P("ll1931s").ratio, P("ll1931s").dcrp, P("ll1931s").dcrs, P("ll1931p").ratio, P("ll1931p").dcrp], [8, 3.6, 210, 16, 0.9]);
  assert.deepEqual([P("ll9206c").ratio, P("ll9206c").dcrp, P("ll9206c").dcrs], [10, 10, 790]);
  near(P("ll9206a").lp, 8000 / (2 * Math.PI * 50), 0.01, "LL9206 all in series: 8 kΩ at 50 Hz");
  near(P("ll9226e").lp, 3000 / (2 * Math.PI * 50) / 16, 0.01, "LL9226 alt E: primaries in parallel, a sixteenth");
  assert.deepEqual([P("ll1678e").ratio, P("ll1678e").dcrp, P("ll1678e").dcrs], [32, 1.1, 790]);
});
