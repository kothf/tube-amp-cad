/**
 * Darlington driver arrays (cad-components.js "darl", DARLINGTONS): each channel's transistors against the makers'
 * typical curves (ULN2003A/ULN2803A VCE(sat) and input current, UDN2981A output drop and input current), the clamp
 * diodes taking an inductive kick, off-state leakage, pins on their footprints' pads (node --test).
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
function dc(parts, nets) {
  const nl = netlist(parts, nets), r = E.simulate(nl, {});
  assert.ok(r.ok, r.error);
  r.v = name => r.dc.nodes[nl.map.get(name)];
  return r;
}
const vdc = v => ["vdc", { v }], isrc = i => ["isrc", { i }], R = r => ["resistor", { r }];

test("every Darlington array: pins on the grid, each with a number that is a pad of its DIP and SOIC footprints", () => {
  Object.entries(L.DARLINGTONS).forEach(([k, m]) => {
    const c = { type: "darl", params: { model: k }, label: "DA1" }, pins = L.LIB.darl.pins(c), nums = L.LIB.darl.pinNumbers(c);
    assert.equal(pins.length, 2 * m.n + 2, `${k} pin count`);
    pins.forEach(p => { assert.equal(Math.abs(p.x % 10), 0, `${k} ${p.id} x`); assert.equal(Math.abs(p.y % 10), 0, `${k} ${p.id} y`); assert.ok(nums[p.id], `${k} ${p.id} has a number`); });
    [m.pkg, m.smd].forEach(name => {
      const f = B.footprint(name); assert.ok(f, `${k}: footprint ${name}`);
      const pads = new Set(f.pads.map(q => q.num)), used = Object.values(nums);
      assert.equal(f.pads.length, used.length, `${k}: every pad of ${name} used`);
      used.forEach(u => assert.ok(pads.has(u), `${k}: pin ${u} is a pad of ${name}`));
    });
  });
});

// a sink channel at TI's test point: a set current into IN1, OUT1 sinking a set current from a 30 V supply
function sink(model, iin, iout) {
  return dc({ II: isrc(iin), VS: vdc(30), IL: isrc(iout), D: ["darl", { model }] },
    { "0": ["II.-", "VS.-", "D.GND"], IN: ["II.+", "D.IN1"], P: ["VS.+", "D.COM", "IL.-"], O: ["IL.+", "D.OUT1"] });
}

test("ULN2003A and ULN2803A: VCE(sat) at 100, 200 and 350 mA (II 250, 350, 500 µA) as the datasheets' typical values", () => {
  [["ULN2003A", [0.9, 1.0, 1.2]], ["ULN2803A", [0.9, 1.0, 1.3]]].forEach(([k, vs]) => {
    [[0.1, 250e-6], [0.2, 350e-6], [0.35, 500e-6]].forEach(([i, ii], j) => near(sink(k, ii, i).v("O"), vs[j], 0.1, `${k} VCE(sat) at ${i * 1000} mA`));
  });
});

test("ULN2003A: off with the input low (output pulled to the load's supply), on from 3.3 V logic at 300 mA", () => {
  const off = dc({ VI: vdc(0.4), VS: vdc(24), D: ["darl", { model: "ULN2003A" }], RL: R(80) }, { "0": ["VI.-", "VS.-", "D.GND"], IN: ["VI.+", "D.IN1"], P: ["VS.+", "D.COM", "RL.1"], O: ["RL.2", "D.OUT1"] });
  near(off.v("O"), 24, 0.01, "off: output at the supply");
  const on = dc({ VI: vdc(3.3), VS: vdc(24), D: ["darl", { model: "ULN2003A" }], RL: R(80) }, { "0": ["VI.-", "VS.-", "D.GND"], IN: ["VI.+", "D.IN1"], P: ["VS.+", "D.COM", "RL.1"], O: ["RL.2", "D.OUT1"] });
  assert.ok(on.v("O") < 1.3 && on.v("O") > 0.8, `on from 3.3 V: ${on.v("O")} V`);
});

test("ULN2003A input current: about 0.93 mA at 3.85 V (TI typical)", () => {
  const r = dc({ VI: vdc(3.85), RS: R(1), D: ["darl", { model: "ULN2003A" }], VS: vdc(12), RL: R(1000) },
    { "0": ["VI.-", "VS.-", "D.GND"], A: ["VI.+", "RS.1"], IN: ["RS.2", "D.IN1"], P: ["VS.+", "D.COM", "RL.1"], O: ["RL.2", "D.OUT1"] });
  near((r.v("A") - r.v("IN")) * 1000, 0.93, 0.08, "input mA");
});

test("ULN2003A clamp diode: a negative-going load current through COM drops about 1.7 V at 350 mA", () => {
  const r = dc({ VS: vdc(12), IL: isrc(0.35), D: ["darl", { model: "ULN2003A" }], RI: R(1) },
    { "0": ["VS.-", "D.GND", "IL.-", "RI.1"], I: ["RI.2", "D.IN1"], P: ["VS.+", "D.COM"], O: ["IL.+", "D.OUT1"] });
  near(r.v("O") - 12, 1.7, 0.1, "VF at 350 mA");
});

// a source channel: VS 24 V, IN1 at vin, OUT1 into a current sink to ground
function source(vin, iout) {
  return dc({ VS: vdc(24), VI: vdc(vin), IL: isrc(iout), D: ["darl", { model: "UDN2981A" }], RL: R(1e7) },
    { "0": ["VS.-", "VI.-", "D.GND", "IL.+", "RL.2"], P: ["VS.+", "D.VS"], IN: ["VI.+", "D.IN1"], O: ["D.OUT1", "IL.-", "RL.1"] });
}

test("UDN2981A: output drop 1.6 / 1.7 / 1.8 V at 100 / 225 / 350 mA (VIN 2.4 V), off with the input low", () => {
  [[0.1, 1.6], [0.225, 1.7], [0.35, 1.8]].forEach(([i, v]) => near(24 - source(2.4, i).v("O"), v, 0.1, `drop at ${i * 1000} mA`));
  const off = dc({ VS: vdc(24), VI: vdc(0.4), D: ["darl", { model: "UDN2981A" }], RL: R(100) }, { "0": ["VS.-", "VI.-", "D.GND", "RL.2"], P: ["VS.+", "D.VS"], IN: ["VI.+", "D.IN1"], O: ["D.OUT1", "RL.1"] });
  assert.ok(off.v("O") < 0.05, `off: ${off.v("O")} V`);
});

test("UDN2981A input current: about 140 µA at 2.4 V and 310 µA at 3.85 V (Allegro typical)", () => {
  [[2.4, 140], [3.85, 310]].forEach(([v, ua]) => {
    const r = dc({ VS: vdc(24), VI: vdc(v), RS: R(1), D: ["darl", { model: "UDN2981A" }], RL: R(240) },
      { "0": ["VS.-", "VI.-", "D.GND", "RL.2"], P: ["VS.+", "D.VS"], A: ["VI.+", "RS.1"], IN: ["RS.2", "D.IN1"], O: ["D.OUT1", "RL.1"] });
    near((r.v("A") - r.v("IN")) * 1e6, ua, 25, `input µA at ${v} V`);
  });
});


test("ULN2803A in a transient run: a relay coil switched off kicks its output only to COM plus the clamp diode's drop", () => {
  const nl = netlist({ VS: vdc(12), G: ["siggen", { wave: "pulse", vlo: 0, vhi: 5, td: 1e-3, tr: 1e-6, tf: 1e-6, pw: 5e-3, per: 20e-3, rs: 50 }], D: ["darl", { model: "ULN2803A" }], LC: ["inductor", { l: 0.1, dcr: 120 }] },
    { "0": ["VS.-", "D.GND", "G.-"], P: ["VS.+", "D.COM", "LC.1"], O: ["LC.2", "D.OUT1"], IN: ["G.+", "D.IN8", "D.IN1"] });
  const r = E.transient(nl, { tStop: 10e-3 });
  assert.ok(r.ok, r.error);
  const o = r.nodes[nl.map.get("O")], t = r.t, at = s => o[t.findIndex(x => x >= s)];
  assert.ok(at(5.5e-3) < 1.2, `on: output ${at(5.5e-3)} V`);
  const peak = Math.max(...o);
  assert.ok(peak > 12.3 && peak < 14, `the kick clamped at COM + a diode: ${peak} V`);
});
