/**
 * AI ▾ → Part from a datasheet… (ai-part.js): what a model answered about real datasheets
 * (fixtures/ai-part/answers.json, read by Claude) made into whole parts: the symbol, the SPICE model
 * against the datasheet's numbers, a footprint with a pad for every pin, a 3D body, the library part.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "koren-fit.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "kicad-import.js", "part-lib.js", "mpn.js", "board-core.js", "board-3d.js", "spice-find.js", "addpart-core.js", "semi-fit.js", "ai-datasheet.js", "ai-part.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, A = globalThis.AiPart, P = globalThis.PartLib, SF = globalThis.SemiFit;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const ANSWERS = JSON.parse(readFileSync(new URL("./fixtures/ai-part/answers.json", import.meta.url), "utf8"));
const of = name => JSON.parse(JSON.stringify(ANSWERS.find(a => a.id.name === name)));
// the app's own drawing of a part, as cad-app.js gives it: here only its pins
const drawing = (type, params) => { const p = Object.assign({}, L.LIB[type].defaults, params); return { g: [["p", 0, -20, 0, 20, 0]], pins: L.LIB[type].pins({ type, params: p }).map(q => ({ id: q.id, name: q.id, x: q.x, y: q.y, a: 0, l: 0 })), box: [0, 0, 0, 0], pn: 0, pm: 0 }; };
const modelOf = (id, j) => {
  const K = A.KINDS[id.kind];
  if (K.fam === "semi") { const fit = SF.fit(SF.read(Object.assign({}, j, { name: id.name, kind: K.as || id.kind, package: "", pins: "" }))); return A.arrayOf(id, fit) || { text: fit.text, sub: SF.read(Object.assign({}, j, { name: id.name })).name, order: SF.PINS[K.as || id.kind] }; }
  return K.fam === "macro" ? A.macro(id, j) : K.fam === "passive" ? A.passive(id, j) : K.fam === "ai" ? A.written(id, j) : null;
};
async function make(name) {
  const a = of(name), id = A.readId(a.id), sym = A.symbol(id, id.packages[0], drawing), f = await A.footprints(id, null), model = modelOf(id, a.numbers);
  const r = { id, sym, pkgs: f.pkgs, problems: f.problems, model }, lib = { parts: [], footprints: {} }, made = A.assemble(id, r, 0, lib);
  return Object.assign(r, made, { lib: Object.assign(lib, { footprints: made.fps }) });
}
// the part on a sheet of its own: its units, and the net of each pin from { pin name or role: net }
function netlist(r, nets, more) {
  const node = { 0: 0 }; let n = 1; const at = k => (k in node ? node[k] : (node[k] = n++)), els = [], keys = A.pinKeys(r.pkgs[0].pkg);
  r.part.units.forEach((u, i) => {
    const params = P.params(r.lib, r.part, i + 1), c = { id: "u" + i, type: "part", label: "U1." + (i + 1), params };
    L.LIB.part.build(c, pid => { const k = keys.find(q => q.nums.includes(String(pid))); const w = k && (nets[k.name] ?? nets[k.role]); return at(w === undefined ? "nc" + pid : w); }, () => n++, els);
  });
  more.forEach(e => els.push(Object.assign({ id: "e" + els.length }, e, { nodes: e.nodes.map(at) })));
  Object.keys(node).filter(k => k !== "0").forEach(k => els.push({ id: "leak" + k, kind: "R", nodes: [node[k], 0], r: 1e9 }));
  return { c: { nodeCount: n, elements: els }, at };
}

const PARTS = ANSWERS.filter(a => A.KINDS[A.readId(a.id).kind].fam !== "tube").map(a => a.id.name);
for (const name of PARTS) test(`${name}: every pin has a pad in every package, nothing touches, the part is whole`, async () => {
  const r = await make(name);
  assert.deepEqual(r.problems, []); assert.deepEqual(r.sym.problems, []); assert.ok(r.pkgs.length >= 1);
  r.part.pkgs.forEach((k, i) => {
    const fp = r.fps[k.fp], have = new Set(fp.pads.map(p => String(p.num))); assert.deepEqual(r.pkgs[i].faults, [], k.label);
    assert.ok(fp.body3d, `${k.label} has a 3D body`);
    const live = A.pinKeys(r.pkgs[i].pkg).filter(p => p.type !== "nc"); assert.equal(Object.keys(k.pads).length, live.length, `${k.label}: ${JSON.stringify(k.pads)}`);
    Object.values(k.pads).forEach(l => l.split(",").forEach(n => assert.ok(have.has(n), `${k.label}: pad ${n}`)));
  });
  // no two pins of the drawing at one place, all on the grid
  r.part.units.forEach(u => { const at = u.pins.map(p => `${p.x},${p.y}`); assert.equal(new Set(at).size, at.length); u.pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${p.id} at ${p.x}, ${p.y}`)); });
  const fam = A.KINDS[r.id.kind].fam;
  if (fam === "none") assert.equal(r.part.spice, undefined); else assert.ok(r.part.spice.map.every(Boolean), `the model's nodes on the pins: ${r.part.spice.map}`);
  const m = A.measure(r.id, r.model || {}); if (fam === "macro") assert.ok(m.length);
  m.forEach(c => assert.ok(Math.abs(c.got - c.want) < 0.03 || Math.abs(c.got / c.want - 1) < 0.1, `${c.what}: ${c.got}, the datasheet ${c.want}`));
});

test("a package's pins become the right units: a dual comparator, six gates, two diodes in series, one transistor", async () => {
  const units = async n => (await make(n)).part.units.map(u => u.pins.map(p => p.num).sort((a, b) => a - b).join(" "));
  assert.deepEqual(await units("LM393"), ["1 2 3", "5 6 7", "4 8"]);
  assert.deepEqual(await units("SN74HC14"), ["1 2", "3 4", "5 6", "8 9", "10 11", "12 13", "7 14"]);
  assert.deepEqual(await units("BAV99L"), ["1 2 3"]);
  assert.deepEqual(await units("2N3904"), ["1 2 3"]);
  const g = (await make("SN74HC14")).sym.units[0].g; assert.ok(g.some(s => s[0] === "t" && s[4] === "1") && g.some(s => s[0] === "c"), "an inverter: the sign 1 and a bubble");
});

test("two diodes in series: the model has both, the middle pin between them", async () => {
  const r = await make("BAV99L"); assert.equal(r.model.text.match(/^D\d /gm).length, 2);
  const { c, at } = netlist(r, { A: "in", K: "0", AK: "mid" }, [{ kind: "I", nodes: ["0", "in"], i: 0.01 }]), dc = E.dcOperatingPoint(E.buildCircuit(c));
  assert.ok(dc.ok); const v = n => dc.x[at(n) - 1]; assert.ok(Math.abs(v("in") - 2 * v("mid")) < 1e-3 && v("mid") > 0.65 && v("mid") < 0.8, `${v("in")} V over two, ${v("mid")} V over one`);
});

test("the AI's own model runs in a circuit: the Schmitt inverter's thresholds and its six circuits apart", async () => {
  const r = await make("SN74HC14"), up = [], down = [];
  for (const [list, dir] of [[up, 1], [down, -1]]) {
    const tw = { type: "pwl", pts: dir > 0 ? [0, 0, 1e-3, 4.5] : [0, 4.5, 1e-3, 0] }, { c, at } = netlist(r, { VCC: "vcc", GND: "0", "1A": "in", "1Y": "out", "2A": "0", "2Y": "y2" }, [{ kind: "V", nodes: ["vcc", "0"], v: 4.5 }, { kind: "V", nodes: ["in", "0"], v: tw.pts[1], tw }]);
    const t = E.transient(c, { tStop: 1e-3, maxStep: 2e-6 }); assert.ok(t.ok, t.error); assert.ok(t.nodes[at("y2")].every(v => v > 4.4), "the second gate, its input low, stays high"); list.push(t, at);
  }
  const cross = ([t, at], dir) => { const o = t.nodes[at("out")]; for (let i = 1; i < t.t.length; i++) if ((o[i - 1] - 2.25) * (o[i] - 2.25) < 0) return dir > 0 ? t.t[i] * 4500 : 4.5 - t.t[i] * 4500; return NaN; };
  const p = cross(up, 1), n = cross(down, -1); assert.ok(Math.abs(p - 2.5) < 0.25 && Math.abs(n - 1.6) < 0.25, `V+ ${p}, V- ${n} (the datasheet: 2.5 V and 1.6 V at 4.5 V)`);
});

// a macromodel in a small circuit: elements on nodes named by the model's roles
function bench(m, list, opts) {
  const node = { 0: 0 }; let n = 1; const at = k => (k in node ? node[k] : (node[k] = n++)), els = [];
  const params = { text: m.text, sub: m.sub, sym: "box", pinNames: m.order, map: m.order.map((_, i) => String(i + 1)) }; m.order.forEach(at);
  list.forEach(([kind, a, b, x], i) => els.push(Object.assign({ id: "b" + i, kind, nodes: [at(a), at(b)] }, x)));
  L.LIB.spice.build({ id: "x", type: "spice", label: "X1", params }, p => at(m.order[+p - 1]), () => n++, els);
  const t = E.transient({ nodeCount: n, elements: els }, opts); assert.ok(t.ok, t.error); return k => ({ t: t.t, v: t.nodes[at(k)] });
}
const step = (v1, v2, td) => ({ v: v1, tw: { type: "pulse", v1, v2, td, tr: 1e-9, tf: 1e-9, pw: 0, per: 0 } });
const cross = (w, level) => { for (let i = 1; i < w.t.length; i++) if ((w.v[i - 1] - level) * (w.v[i] - level) <= 0 && w.v[i] !== w.v[i - 1]) return w.t[i - 1] + (level - w.v[i - 1]) / (w.v[i] - w.v[i - 1]) * (w.t[i] - w.t[i - 1]); return NaN; };
const near = (got, want, tol, what) => assert.ok(Math.abs(got / want - 1) < tol, `${what}: ${got}, wanted ${want}`);
const idOf = (kind, name, pins) => A.readId({ kind, name, packages: [{ case: "X", pins: pins.split(" ").map((r, i) => ({ num: String(i + 1), name: r, role: r })) }] });

test("an op-amp's model has the datasheet's bandwidth and slew rate", () => {
  const id = idOf("opamp", "OA", "+ - V+ V- OUT"), m = A.macro(id, { supply: { vp: 15, vn: -15 }, a0_db: 106, gbw: 3e6, sr: 13e6, isc: 0.026, iq: 1.4e-3, rin: 1e12, swing_hi: 1.5, swing_lo: 1.5, swing_rl: 1e4 });
  const rails = [["V", "V+", "0", { v: 15 }], ["V", "V-", "0", { v: -15 }], ["R", "OUT", "0", { r: 1e4 }]];
  // gain of 11: a small step rises as 1 - e^(-t/tau), tau = 11 / (2 pi GBW)
  const s = bench(m, rails.concat([["V", "+", "0", step(0, 1e-3, 1e-6)], ["R", "OUT", "-", { r: 1e4 }], ["R", "-", "0", { r: 1e3 }]]), { tStop: 6e-6, maxStep: 1e-8 })("OUT"), end = s.v[s.v.length - 1], base = s.v[1];
  near(end - base, 0.011, 0.02, "the gain"); near(cross(s, base + (end - base) * (1 - Math.exp(-1))) - 1e-6, 11 / (2 * Math.PI * 3e6), 0.15, "the time constant at a gain of 11");
  const f = bench(m, rails.concat([["V", "+", "0", step(-5, 5, 1e-6)], ["R", "OUT", "-", { r: 1 }]]), { tStop: 3e-6, maxStep: 5e-9 })("OUT");
  near(6 / (cross(f, 3) - cross(f, -3)), 13e6, 0.1, "the slew rate");
});

test("a comparator answers in its response time, an optocoupler in its rise time", () => {
  const c = A.macro(idOf("comparator", "CMP", "+ - V+ V- OUT"), { output: "open_collector", a0: 2e5, tpd: 3e-7, vsat: 0.15, vsat_i: 4e-3, isink: 0.016, iq: 2e-4 });
  const w = bench(c, [["V", "V+", "0", { v: 5 }], ["V", "V-", "0", { v: 0 }], ["V", "-", "0", { v: 2.5 }], ["V", "+", "0", step(2.6, 2.4, 1e-6)], ["R", "V+", "OUT", { r: 5100 }]], { tStop: 3e-6, maxStep: 5e-9 })("OUT");
  near(cross(w, 2.5) - 1e-6, 3e-7, 0.35, "the response time");
  const o = A.macro(idOf("optocoupler", "OPT", "A K E C"), { vf: 1.2, vf_if: 0.01, ctr: 1, ctr_if: 5e-3, tr: 4e-6, tf: 4e-6, vce_sat: 0.1, vce_sat_ic: 1e-3 });
  const q = bench(o, [["V", "S", "0", { v: 5 }], ["R", "S", "C", { r: 100 }], ["R", "E", "0", { r: 1e-3 }], ["V", "D", "0", step(0, 5, 5e-6)], ["R", "D", "A", { r: 1900 }], ["R", "K", "0", { r: 1e-3 }]], { tStop: 4e-5, maxStep: 5e-8 })("C"), lo = q.v[q.v.length - 1];
  near(cross(q, 5 - 0.9 * (5 - lo)) - cross(q, 5 - 0.1 * (5 - lo)), 4e-6, 0.3, "10 to 90 %");
});

test("tubes: a rectifier without a curve takes its twin's drop, one with a curve its own", () => {
  const g = of("GZ34"), id = A.readId(g.id), r = A.rectifier(id, g.numbers); assert.equal(r.kin, "GZ34"); assert.equal(r.perv, E.RECTIFIER_PERVEANCE.GZ34); assert.match(r.problems.join(), /no curve/);
  assert.deepEqual(r.tube.pinout.map(p => `${p.pin}${p.sym}`), ["2H", "4A2", "6A1", "8K_H"]);
  const q = A.rectifier(id, Object.assign({}, g.numbers, { drop: [{ v: 20, ma: 89.4 }, { v: 40, ma: 253 }] })); near(q.perv, 1e-3, 0.01, "the perveance"); assert.equal(q.kin, "");
  assert.throws(() => A.rectifier(Object.assign({}, id, { name: "QX1", variants: [] }), Object.assign({}, g.numbers, { similar: "" })), /nothing to model/);
  for (const n of ["ECC83", "EL84"]) { const a = of(n), t = globalThis.AiDatasheet.read(Object.assign({}, a.numbers, { name: n, kind: a.id.kind })), f = globalThis.AiDatasheet.model(t); assert.ok(f && f.r2 > 0.9, `${n}: R2 ${f && f.r2}`); assert.ok(globalThis.BoardCore.socketFor(t.tube), `${n} has a socket on the board`); }
});

test("the user's own kind and part number win; an unknown kind, a missing pinout and a bad model are said", () => {
  const p = [{ case: "SOIC-8", pins: [{ num: "1", name: "A", type: "in" }, { num: "2", name: "B", type: "out" }] }];
  const id = A.readId({ kind: "ic", name: "AB1", packages: p }, { as: "sensor", name: "AB1C" }); assert.equal(id.kind, "sensor"); assert.equal(id.name, "AB1C");
  const u = A.readId({ kind: "flux capacitor", name: "FC1", packages: p }); assert.equal(u.kind, "other"); assert.match(u.problems.join(), /no recipe/);
  assert.throws(() => A.readId({ kind: "ic", name: "X", packages: [] }), /no pins were read/); assert.throws(() => A.readId({ kind: "ic", packages: p }), /no part number/);
  assert.throws(() => A.written(id, { spice: { order: ["A", "Q"], code: ".SUBCKT X a q\nR1 a q 1k\n.ENDS" } }), /none of the part's pins/);
  assert.equal(A.written(id, { spice: null, why_none: "x" }), null);
  assert.equal(A.caseName("SO-8"), "SOIC-8"); assert.equal(A.caseName("PDIP-8"), "DIP-8"); assert.equal(A.caseName("TO-236AB"), "SOT-23");
});

test("diodes with a pin in common: the pair drawn end to end from the common pin, a model with both", () => {
  for (const [pins, ends] of [["A:1 A:2 K:0", "AA"], ["K:1 K:2 A:0", "KK"], ["A:1 K:2 AK:0", "AK"]]) {
    const id = A.readId({ kind: "diode", name: "DD", packages: [{ case: "SOT-23", pins: pins.split(" ").map((s, i) => { const [r, u] = s.split(":"); return { num: String(i + 1), name: r, role: r, unit: +u }; }) }] });
    const s = A.symbol(id, id.packages[0], drawing); assert.equal(s.units.length, 1); assert.deepEqual(s.units[0].pins.map(p => [p.num, p.x, p.y]), [["1", -40, 0], ["2", 40, 0], ["3", 0, 20]]);
    const m = A.arrayOf(id, { text: ".MODEL DD D(IS=1n)" }), d = m.text.match(/^D\d .*$/gm).map(l => l.split(" ").slice(1, 3).map(q => m.order[+q.slice(1) - 1]));
    assert.deepEqual(d, ends === "AA" ? [["1|A", "0|K"], ["2|A", "0|K"]] : ends === "KK" ? [["0|A", "1|K"], ["0|A", "2|K"]] : [["1|A", "0|AK"], ["0|AK", "2|K"]]);
  }
});

test("a drawn land: a tab may touch its own lead, other pads may not", async () => {
  const faults = async name6 => {
    const pin = (num, name, role) => ({ num, name, role, type: "passive", unit: 1 }), pad = (num, x, y, w, h) => ({ num, x, y, w, h, drill: 0 });
    const id = A.readId({ kind: "ic", name: "TAB5", packages: [{ code: "X", type: "SOT89-5 special", pins: [pin("1", "EN"), { ...pin("2", "GND"), type: "gnd" }, pin("3", "NC2"), pin("4", "IN"), pin("5", "OUT"), { ...pin("6", name6), type: name6 === "GND" ? "gnd" : "passive" }],
      land: { pattern: "list", n: 6, pitch: 1.5, row: 3.3, along: 0.55, across: 1.3, from: "datasheet", pads: [pad("1", -1.5, 1.65, 0.55, 1.3), pad("2", 0, 1.65, 0.55, 1.5), pad("3", 1.5, 1.65, 0.55, 1.3), pad("4", 1.5, -1.65, 0.55, 1.3), pad("5", -1.5, -1.65, 0.55, 1.3), pad("6", 0, -0.7, 1.85, 3.2)] } }] });
    return (await A.footprints(id, null)).pkgs[0].faults;
  };
  assert.deepEqual(await faults("GND"), []);
  assert.deepEqual(await faults("TAB"), ["pads 2 and 6 touch"]);
});

test("a 5 mm LED has the 5 mm footprint, a 3 mm one the 3 mm", async () => {
  assert.equal((await make("WP7113ID")).pkgs[0].fp.name, "LED-5MM");
  const j = of("WP7113ID").id; for (const [c, want] of [["T-1", "LED-3MM"], ["3MM", "LED-3MM"], ["T-1 3/4", "LED-5MM"], ["T-1-3/4", "LED-5MM"], ["5mm", "LED-5MM"]]) {
    j.packages[0].case = c; assert.equal((await A.footprints(A.readId(j), null)).pkgs[0].fp.name, want, c);
  }
});

const pwl = (...pts) => ({ v: pts[1], tw: { type: "pwl", pts } });
test("the thyristor made: blocks, fires on a gate pulse, stays on without it, lets go at its holding current", async () => {
  const r = await make("TS420"), q = r.model.own.q, rl = 1e4, at = bench(r.model, [["V", "S", "0", pwl(0, 200, 0.02, 200, 0.12, 0)], ["R", "S", "A", { r: rl }], ["R", "K", "0", { r: 1e-3 }], ["I", "0", "G", { i: 0, tw: { type: "pwl", pts: [0, 0, 5e-3, 0, 5.1e-3, 3 * q.igt, 8e-3, 3 * q.igt, 8.1e-3, 0] } }], ["R", "G", "0", { r: 1e9 }]], { tStop: 0.12, maxStep: 5e-5 });
  const a = at("A"), s = at("S"), i = k => (s.v[k] - a.v[k]) / rl, k = t => a.t.findIndex(x => x >= t);
  assert.ok(i(k(4e-3)) < 1e-5, "blocks"); assert.ok(a.v[k(0.015)] < 1.2, "latched after the pulse");
  let off = 0; for (let n = 0; n < a.t.length; n++) if (a.t[n] > 0.01 && s.v[n] > 5 && a.v[n] < 2) off = i(n);
  assert.ok(Math.abs(off / q.ih - 1) < 0.25, `lets go at ${off} A, wanted ${q.ih} A`);
});

test("the relay made: pulls in and lets go at its voltages, both coil ends free, its contacts change over", async () => {
  for (const name of ["SRD-05VDC-SL-C", "40.52.9.012.0000"]) {
    const r = await make(name), y = r.model.own.relay, two = r.model.order.includes("21"), T = 2, v = y.v;
    // the coil hangs 100 V up; a slow triangle on it
    const at = bench(r.model, [["V", "A2", "0", { v: 100 }], ["V", "A1", "A2", pwl(0, 0, T / 2, v, T, 0)], ["V", "11", "0", { v: 1 }], ["R", "14", "0", { r: 1e3 }], ["R", "12", "0", { r: 1e3 }]].concat(two ? [["V", "21", "0", { v: 2 }], ["R", "24", "0", { r: 1e3 }], ["R", "22", "0", { r: 1e3 }]] : []), { tStop: T, maxStep: 2e-3 });
    const no = at("14"), nc = at("12"), up = no.t[no.v.findIndex(x => x > 0.5)] / (T / 2) * v; let last = 0; no.v.forEach((x, k) => { if (x > 0.5) last = no.t[k]; }); const down = (T - last) / (T / 2) * v;
    assert.ok(Math.abs(up - y.up) < 0.05 * v && Math.abs(down - y.down) < 0.05 * v, `${name}: in at ${up} (${y.up}), out at ${down} (${y.down})`);
    assert.ok(nc.v[0] > 0.99 && no.v[0] < 0.01); assert.ok(no.v.every((x, k) => !(x > 0.5 && nc.v[k] > 0.5)), "never both made");
    if (two) assert.ok(at("24").v.some(x => x > 1.9) && at("22").v[0] > 1.9);
  }
});

test("relays: numbered as the app's own part and the common SRD, a contact called NC is no unused pin, a make contact alone is drawn", async () => {
  const g = await make("G5LE-1-DC12"); assert.equal(g.pkgs[0].fp.name, "RELAY-G5LE-1");
  const num = r => Object.fromEntries(r.pkgs[0].pkg.pins.map(p => [p.num, p.role])), want = { 1: "11", 2: "A1", 3: "14", 4: "12", 5: "A2" };
  assert.deepEqual(num(g), want); assert.deepEqual(num(await make("SRD-05VDC-SL-C")), want); assert.match(g.model.notes.join(" "), /G5LE-1/);
  const pin = (n, name, role) => ({ num: String(n), name, role, type: "nc", unit: 1 }), id = A.readId({ kind: "relay", name: "X1A", packages: [{ case: "X", pins: [pin(1, "coil", "A1"), pin(2, "coil", "A2"), pin(3, "COM", "11"), pin(4, "NO", "14")] }] });
  const s = A.symbol(id, id.packages[0], drawing); assert.ok(s.own); assert.equal(s.units[0].pins.length, 4); assert.equal(A.readId({ kind: "relay", name: "X1C", packages: [{ case: "X", pins: [pin(1, "NC", "12")] }] }).packages[0].pins[0].type, "passive");
  assert.throws(() => A.macro(A.readId({ kind: "relay", name: "L2", packages: [{ case: "X", pins: [pin(1, "SET", null), pin(2, "RESET", null)] }] }), { coil_v: 5, coil_r: 100 }), /not recognized/);
});
