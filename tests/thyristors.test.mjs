/**
 * Thyristors, optotriacs and solid-state relays (cad-components.js "scr", "triac", "diac", "optotriac", "ssr"):
 * pins on their footprints' pads, gate firing per quadrant around the datasheet's IGT, latching and turn-off at the
 * mains zero, the DB3's break-over, a lamp dimmer's firing angle following its pot, random-phase vs zero-crossing
 * optotriacs and the SSRs' input threshold (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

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
function tran(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop, timeLimit: 60 }, o));
  assert.ok(r.t, r.error); r.v = k => r.nodes[nl.map.get(k)]; return r;
}
const R = r => ["resistor", { r }], C = c => ["capacitor", { c }];
const mains = ["mains", { vrms: 230, freq: "50", rs: 0.5 }];
const pulse = (vhi, td, pw) => ["siggen", { wave: "pulse", vlo: 0, vhi, td, tr: 1e-6, tf: 1e-6, pw, per: 1, rs: 1 }];
// the mains part starts at its peak: zeros at 5, 15, 25 ms
// on/off edges of a load current, [on, ms] (the first millisecond skipped: the sources start there)
function edges(r, a, b, rl, thr) {
  const out = []; let prev = false;
  for (let i = 0; i < r.t.length; i++) { if (r.t[i] < 1e-3) continue; const c = Math.abs(r.v(a)[i] - r.v(b)[i]) / rl > thr; if (c !== prev) { out.push([c, r.t[i] * 1000]); prev = c; } }
  return out;
}

test("every thyristor part: pins on the grid, each with a number that is a pad of its footprint", () => {
  const sets = [["scr", Object.keys(L.THYRISTORS).filter(k => L.THYRISTORS[k].kind === "scr")], ["triac", Object.keys(L.THYRISTORS).filter(k => L.THYRISTORS[k].kind === "triac")],
    ["diac", ["DB3"]], ["optotriac", Object.keys(L.OPTOTRIACS)], ["ssr", Object.keys(L.SSRS)]];
  for (const [type, models] of sets) for (const model of models) {
    assert.ok(models.length, type);
    const def = L.LIB[type], c = { type, params: Object.assign({}, def.defaults, { model }), label: "X1" };
    const pins = def.pins(c);
    pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${model} pin ${p.id} on the grid`));
    const name = B.fpOptions({ type, members: [{ params: c.params, pins }] })[0];
    const f = name && B.footprint(name);
    assert.ok(f, `${model}: footprint ${name}`);
    const nums = def.pinNumbers ? def.pinNumbers(c) : Object.fromEntries(pins.map((p, i) => [p.id, String(i + 1)]));
    const pads = new Set(f.pads.map(q => String(q.num)));
    pins.forEach(p => assert.ok(pads.has(String(nums[p.id])), `${model} (${name}): pin ${p.id} = ${nums[p.id]} is a pad`));
  }
});

test("triacs fire in each quadrant between half and twice the datasheet's typical IGT, and latch", () => {
  for (const model of ["BT136-600", "Z0103MA"]) {
    const m = L.THYRISTORS[model];
    [[12, 1], [12, -1], [-12, -1], [-12, 1]].forEach(([v, s], q) => {
      const run = f => {
        const ig = f * m.igt[q] / 1000, rg = 1000, vhi = s * (ig * rg + 0.7);
        const r = tran({ V: ["vdc", { v }], RL: R(60), G: pulse(vhi, 1e-3, 1e-3), RG: R(rg), T: ["triac", { model }] },
          { "0": ["V.-", "T.T1", "G.-"], P: ["V.+", "RL.1"], A: ["RL.2", "T.T2"], GS: ["G.+", "RG.1"], GG: ["RG.2", "T.G"] }, 4e-3, { maxStep: 10e-6 });
        const k = r.t.length - 1; return Math.abs(r.v("A")[k]) < 3;
      };
      assert.equal(run(0.4), false, `${model} Q${q + 1} stays off at 0.4 × IGT`);
      assert.equal(run(2.5), true, `${model} Q${q + 1} fires at 2.5 × IGT and stays on after the pulse`);
    });
  }
});

test("SCR on mains fires on its gate pulse and turns off at the zero", () => {
  const r = tran({ M: mains, RL: R(100), G: pulse(5, 0.019, 1e-4), RG: R(1000), T: ["scr", { model: "BT151-500R" }] },
    { "0": ["M.N", "T.K", "G.-"], L: ["M.L", "RL.1"], A: ["RL.2", "T.A"], GS: ["G.+", "RG.1"], GG: ["RG.2", "T.G"] }, 0.04, { maxStep: 20e-6 });
  const e = edges(r, "L", "A", 100, 0.1);
  assert.ok(e.length >= 2, JSON.stringify(e));
  near(e[0][1], 19, 0.1, "fires at the pulse (ms)");
  assert.equal(e[0][0], true); assert.equal(e[1][0], false);
  near(e[1][1], 25, 0.3, "turns off near the zero (ms)");
  assert.equal(e.length, 2, "stays off afterwards: " + JSON.stringify(e));
});

test("DB3 breaks over near 32 V both ways", () => {
  for (const sg of [1, -1]) {
    const nl = netlist({ RS: R(3000), D: ["diac", {}] }, { "0": ["D.2"], S: ["RS.1"], A: ["RS.2", "D.1"] });
    nl.elements.push({ id: "vs", kind: "VSRC", nodes: [nl.map.get("S"), 0], v: 0, tw: { type: "pwl", pts: [0, 0, 0.01, sg * 60] } });
    const q = E.transient(nl, { tStop: 0.01, maxStep: 2e-6, timeLimit: 60 });
    assert.ok(q.t, q.error);
    const va = q.nodes[nl.map.get("A")]; let vbo = 0; va.forEach(v => { vbo = Math.max(vbo, sg * v); });
    near(vbo, 32, 3, `VBO ${sg > 0 ? "+" : "-"}`);
    assert.ok(sg * va[va.length - 1] < vbo - 5, "falls back once it conducts");
  }
});

test("lamp dimmer (BT136 + DB3): firing delay grows with the pot, the lamp's voltage falls", () => {
  const run = rp => {
    const r = tran({ M: mains, LMP: R(529), P: R(rp), C1: C(100e-9), D: ["diac", {}], T: ["triac", { model: "BT136-600" }] },
      { "0": ["M.N", "T.T1", "C1.2"], L: ["M.L", "LMP.1"], A: ["LMP.2", "T.T2", "P.1"], X: ["P.2", "C1.1", "D.1"], G: ["D.2", "T.G"] }, 0.07, { maxStep: 50e-6 });
    let s2 = 0, n = 0; const fires = [];
    for (let i = 1; i < r.t.length; i++) {
      const t = r.t[i]; if (t < 0.045) continue;
      const vm = r.v("L")[i], va = r.v("A")[i], dt = t - r.t[i - 1]; s2 += (vm - va) ** 2 * dt; n += dt;
      const half = Math.floor((t - 0.005) / 0.01), ph = (t - 0.005) - half * 0.01;
      if (Math.abs(vm) > 20 && Math.abs(va) < 5 && !fires.some(f => f[0] === half)) fires.push([half, ph * 1000]);
    }
    assert.ok(fires.length >= 2, `fires each half-cycle at ${rp}`);
    return { delay: fires.reduce((a, f) => a + f[1], 0) / fires.length, vrms: Math.sqrt(s2 / n) };
  };
  const a = run(22e3), b = run(150e3);
  assert.ok(b.delay > a.delay + 1.5, `delay ${a.delay.toFixed(2)} → ${b.delay.toFixed(2)} ms`);
  assert.ok(b.vrms < a.vrms - 20, `lamp ${a.vrms.toFixed(0)} → ${b.vrms.toFixed(0)} V rms`);
});

test("MOC3021 fires at once, MOC3041 waits for the zero crossing", () => {
  const run = model => {
    const r = tran({ M: mains, LMP: R(529), RG: R(360), RGK: R(330), RL: R(330), PG: pulse(5, 0.012, 0.02), O: ["optotriac", { model }], T: ["triac", { model: "BT136-600" }] },
      { "0": ["M.N", "T.T1", "PG.-", "O.K", "RGK.2"], L: ["M.L", "LMP.1"], A: ["LMP.2", "T.T2", "RG.1"], B: ["RG.2", "O.T2"], G: ["O.T1", "T.G", "RGK.1"], P: ["PG.+", "RL.1"], LA: ["RL.2", "O.A"] },
      0.06, { maxStep: 50e-6 });
    return edges(r, "L", "A", 529, 0.05);
  };
  const a = run("MOC3021M"), b = run("MOC3041M");
  near(a[0][1], 12, 0.3, "MOC3021 on with the LED (ms)");
  near(b[0][1], 15, 0.5, "MOC3041 on at the next zero (ms)");
  for (const e of [a, b]) { const off = e[e.length - 1]; assert.ok(!off[0] && off[1] > 32 && off[1] < 36, "off for good at the zero after the LED: " + JSON.stringify(e)); }
});

test("SSRs: on from the next zero above the input threshold, off below it, with the snubber's leakage", () => {
  const run = (model, vhi, load) => {
    const r = tran({ M: mains, LD: R(load), PG: pulse(vhi, 0.012, 0.02), S: ["ssr", { model }] },
      { "0": ["M.N", "S.L2", "PG.-", "S.-"], L: ["M.L", "LD.1"], A: ["LD.2", "S.L1"], P: ["PG.+", "S.+"] }, 0.04, { maxStep: 50e-6 });
    let lk = 0; for (let i = 0; i < r.t.length; i++) if (r.t[i] > 0.002 && r.t[i] < 0.012) lk = Math.max(lk, Math.abs(r.v("L")[i] - r.v("A")[i]) / load);
    return { e: edges(r, "L", "A", load, 0.05 * 325 / load), lk };
  };
  const g = run("G3MB-202P", 3.3, 230);
  near(g.e[0][1], 15, 0.5, "G3MB on at the zero after the input (ms)");
  assert.ok(g.lk > 1e-3 && g.lk < 4e-3, `G3MB off-state leak ${g.lk}`);
  assert.equal(run("G3MB-202P", 1.0, 230).e.length, 0, "G3MB stays off at 1 V");
  near(run("SSR-25DA", 3.3, 23).e[0][1], 15, 0.5, "SSR-25DA on at 3.3 V (ms)");
  assert.equal(run("SSR-25DA", 1.4, 23).e.length, 0, "SSR-25DA stays off at 1.4 V");
});

test("with a high DC voltage from the start and no gate current every SCR blocks", () => {
  for (const [model, m] of Object.entries(L.THYRISTORS)) if (m.kind === "scr") for (const v of [50, 200, m.vdrm]) for (const gate of [R(1e3), R(1e9)]) {
    const nl = netlist({ Q1: [m.kind, { model }], RL: R(m.it < 2 ? 1e4 : 100), RG: gate }, { a: ["RL.2", "Q1.A"], s: ["RL.1"], g: ["Q1.G", "RG.1"], 0: ["Q1.K", "RG.2"] });
    nl.elements.push({ id: "V", kind: "V", nodes: [nl.map.get("RL.1"), 0], v });
    const dc = E.dcOperatingPoint(E.buildCircuit(nl)); assert.ok(dc.ok); near(dc.x[nl.map.get("a") - 1], v, 0.1, `${model} at ${v} V`);
  }
});
