/**
 * The chassis hardware of 3.281.0, each in a small circuit: the 3PDT footswitch wired as a true
 * bypass, the lit mains rocker (its neon's current), the standby switch, the Amperite thermal delay
 * relay (its delay at the rated heater voltage and on twice that), the thermal fuse, the XLR /
 * speakON / DC / binding-post sockets; the valves' shields, retainers and top-cap connectors on the
 * BOM and in 3D; every new part's footprint puts each pin on a pad (node --test). The G6K-2 and TQ2
 * relays are in switching.test.mjs.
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

test("3PDT footswitch as a true bypass: the input reaches the output straight in A, through the effect (×2) in B; the LED lights in B, the effect's input is grounded in A", () => {
  // input 1 V (1) to 1C; 1B → effect in (2), 1A → bypass wire (3); effect: a VCVS ×2 from 2 to 4 (its
  // output); 2C → output (5) loaded 10 kΩ; 2B ← effect out (4), 2A ← bypass (3); 3C to ground, 3A → effect
  // in (2, grounds it in bypass), 3B → LED's cathode (6) through 1 kΩ from 9 V
  for (const pos of ["A", "B"]) {
    const r = run([V(1, 1), { id: "S", type: "footsw", params: { pos }, pins: { "1C": 1, "1A": 3, "1B": 2, "2C": 5, "2A": 3, "2B": 4, "3C": 0, "3A": 2, "3B": 6 } },
      R(1e5, 2, 0), { type: "vcvs", params: { gain: 2 }, pins: { "+": 4, "-": 0, "C+": 2, "C-": 0 } }, R(1e4, 5, 0), V(9, 7), R(1e3, 7, 8), { type: "led", params: {}, pins: { A: 8, K: 6 } }], pos);
    near(r.dc.nodes[5], pos === "A" ? 1 : 2, 1e-3, `${pos}: the output`);
    if (pos === "A") assert.ok(Math.abs(r.dc.nodes[2]) < 1e-3, "bypass: the effect's input grounded");
    const led = (9 - r.dc.nodes[8]) / 1e3;
    assert.ok(pos === "B" ? led > 5e-3 : led < 1e-6, `${pos}: LED current ${led}`);
  }
  assert.deepEqual(L.LIB.footsw.pinNumbers(), { "1A": "1", "2A": "2", "3A": "3", "1C": "4", "2C": "5", "3C": "6", "1B": "7", "2B": "8", "3B": "9" });
});

test("mains rocker: both poles switched; its neon (330 kΩ on 230 V, 100 kΩ on 120 V) glows when on, dark when off", () => {
  for (const [mains, v] of [["230", 230], ["120", 120]]) for (const pos of ["on", "off"]) {
    const r = run([{ id: "M", type: "mains", params: { vrms: v, freq: "50" }, pins: { L: 1, N: 2 } }, { id: "S", type: "mainssw", params: { pos, mains }, pins: { L1: 1, N1: 2, L2: 3, N2: 4 } }, R(1e3, 3, 4)], `${mains} V ${pos}`);
    const tr = r.tran, a = tr.nodes[3], b = tr.nodes[4];
    let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
    const vl = Math.sqrt(s / a.length);
    assert.ok(pos === "on" ? Math.abs(vl - v) < 0.02 * v : vl < 1e-3 * v, `${mains} V ${pos}: load ${vl} V rms`);
    // the lamp: its glow discharge's share of the cycle lit
    const d = r.dc.devices["S#lamp"];
    if (pos === "off") assert.ok(!d || !d.main || !(d.main.q > 0.01), `${mains} V off: the neon is dark`);
    else assert.ok(d && d.main && d.main.q > 0.3, `${mains} V on: the neon glows (${JSON.stringify(d && d.main)})`);
  }
});

test("standby switch: a toggle in the B+ (closed in play, open in standby), drawn and listed as one", () => {
  for (const [pos, want] of [["on", 300], ["off", 0]]) {
    const r = run([V(300, 1), { type: "spst", params: { kind: "standby", pos }, pins: { 1: 1, 2: 2 } }, R(1e4, 2, 0)], pos);
    assert.ok(Math.abs(r.dc.nodes[2] - want) < 0.01, `${pos}: ${r.dc.nodes[2]}`);
  }
  assert.equal(L.LIB.spst.value({ params: { kind: "standby", pos: "off" } }), "standby");
  assert.equal(BOM.describe({ type: "spst", params: { kind: "standby" } }, 1)[0], "Standby switch, toggle, on–off");
  // a standby toggle is wired, not a tactile button on the board
  const g = B.physicalParts({ parts: [{ id: "s", type: "spst", label: "SA1", params: { kind: "standby", pos: "on" }, pins: [{ id: "1", net: 1 }, { id: "2", net: 2 }] }] })[0];
  assert.equal(g.options[0], "WIRE-2");
});

test("delay relay (Amperite 115NO30): the contact closes 30 s after 115 V reaches the heater, about 6 s on 230 V; the heater draws its 2 W", () => {
  const m = L.DELAY_RELAYS["115NO30"];
  for (const [v, want] of [[115, 30], [230, -m.t / Math.LN2 * Math.log(1 - (m.ph / 2) / (m.ph * 4))]]) {
    const r = E.transient(circuit([V(v, 1), { id: "K", type: "delayrelay", params: {}, pins: { H1: 1, H2: 0, C1: 2, C2: 3 } }, V(10, 2), R(1e3, 3, 0)]), { tStop: 40, maxStep: 0.02, uic: true, budgetMs: 60000 });
    assert.ok(r.ok, r.error);
    const t = r.t || r.time, c = r.nodes[3];
    const k = c.findIndex(x => x > 5);
    assert.ok(k > 0, `${v} V: it closes`);
    near(t[k], want, 0.03, `${v} V: delay`);
  }
  const d = run([V(115, 1), { id: "K", type: "delayrelay", params: {}, pins: { H1: 1, H2: 0, C1: 2, C2: 3 } }, V(10, 2), R(1e3, 3, 0)], "settled");
  near(-d.dc.devices.p0.main.i * 115, 2, 1e-3, "heater power");
  near(d.dc.nodes[3], 10 * 1e3 / (1e3 + 0.05), 1e-6, "settled: the contact closed");
  assert.deepEqual(L.LIB.delayrelay.pinNumbers(), { H1: "2", H2: "3", C1: "5", C2: "7" });
});

test("fuses: a thermal fuse is a closed contact rated by current; a panel holder or a thermal fuse goes off the board", () => {
  const r = run([V(10, 1), { type: "fuse", params: { speed: "TF", a: 2, tc: 130 }, pins: { 1: 1, 2: 2 } }, R(10, 2, 0)], "thermal fuse");
  near(r.dc.nodes[2], 10 * 10 / (10 + L.fuseCold(2)), 1e-9, "thermal fuse closed");
  assert.match(L.LIB.fuse.value({ params: { speed: "TF", a: 2, tc: 130 } }), /^130 °C 2 ?A$/);
  assert.match(BOM.describe({ type: "fuse", params: { speed: "TF", a: 2, tc: 115 } }, 1).join(" "), /Thermal fuse.*115 °C.*2 ?A, 250 V AC/);
  assert.match(BOM.describe({ type: "fuse", params: { speed: "T", a: 1, size: "5x20", holder: "panel" } }, 1)[0], /panel fuse holder/);
  const opt = params => B.physicalParts({ parts: [{ id: "f", type: "fuse", label: "FU1", params: Object.assign({}, L.LIB.fuse.defaults, params), pins: [{ id: "1", net: 1 }, { id: "2", net: 2 }] }] })[0].options[0];
  assert.equal(opt({}), "FUSE-5X20"); assert.equal(opt({ holder: "panel" }), "WIRE-2"); assert.equal(opt({ speed: "TF" }), "WIRE-2");
});

test("sockets: XLR pin 1 shield / 2 hot / 3 cold, speakON 1+ 1− 2+ 2−, the DC socket's switch, posts and bananas; nothing simulated but the switch; BOM rows with the Neutrik numbers", () => {
  const pins = k => Object.fromEntries(L.LIB.jack.pins({ params: { kind: k } }).map(p => [p.id, p.name]));
  assert.match(pins("XLR-F")["1"], /shield/); assert.match(pins("XLR-F")["2"], /hot/); assert.match(pins("XLR-M")["3"], /cold/);
  assert.deepEqual(Object.keys(pins("NL4")), ["1+", "1-", "2+", "2-"]);
  assert.deepEqual(BOM.describe({ type: "jack", params: { kind: "XLR-F" } }, 1), ["XLR female, 3 pole", "Neutrik NC3FD-LX", "16 A, 50 V"]);
  assert.deepEqual(BOM.describe({ type: "jack", params: { kind: "NL4" } }, 1), ["speakON NL4, 4 pole", "Neutrik NL4MPXX", "25 A rms, 250 V"]);
  for (const k of ["XLR-F", "XLR-M", "NL4", "POSTS", "BANANA"]) assert.equal(circuit([{ type: "jack", params: { kind: k }, pins: {} }]).elements.length, 0, k);
  assert.equal(circuit([{ type: "jack", params: { kind: "DC21" }, pins: {} }]).elements.length, 1, "DC21: its switch");
});

test("valve hardware: a shield on a 12AX7 (1-15/16\"), a retainer on an EL34, the top-cap connector of a 6KD6 (1/4\") and an 813 (9/16\"); BOM lines after the parts and 3D bodies", () => {
  const hw = n => L.tubeHardware(L.tubeByName(n));
  assert.equal(hw("12AX7").shield, '1-15/16"'); assert.equal(hw("EL84").shield, null, "no shield on a hot power valve");
  assert.ok(hw("EL34").retainer); assert.ok(!hw("12AX7").retainer);
  assert.equal(hw("6KD6").cap, '1/4"'); assert.equal(hw("813").cap, '9/16"'); assert.equal(hw("EL34").cap, null);
  const comps = [{ id: "a", type: "tube", label: "VL1.1", params: { tube: "12AX7", shield: "yes" } }, { id: "b", type: "tube", label: "VL1.2", params: { tube: "12AX7" } },
    { id: "c", type: "tube", label: "VL2", params: { tube: "EL34", retainer: "spring" } }, { id: "d", type: "tube", label: "VL3", params: { tube: "6KD6" } }, { id: "e", type: "tube", label: "VL4", params: { tube: "6KD6", capc: "no" } }];
  const rows = BOM.build(comps, {});
  const hwRows = rows.filter(r => r.socket);
  assert.deepEqual(hwRows.map(r => [r.desc, r.value, r.qty]), [["Tube shield, 9-pin, spring-loaded", '1-15/16"', 1], ["Tube retainer, spring", "octal", 1], ["Top-cap connector, insulated", '1/4"', 1]]);
  // 3D: the shield, the retainer's wires, the cap connector add bodies to the valve's
  const bodies = (tube, params) => {
    const p = Object.assign({ tube }, params), g = B.physicalParts({ parts: [{ id: "t", type: "tube", label: "VL1", params: p, pins: L.LIB.tube.pins({ params: p }).map((q, i) => ({ id: q.id, net: i + 1 })) }] })[0];
    const f = B.footprint(g.options[0], g.members[0].pins.map(q => q.id));
    return D3.partBodies({ ...g, fp: f, place: { x: 50, y: 40, rot: 0, side: "F" } }, 1.6, {}).length;
  };
  assert.equal(bodies("12AX7", { shield: "yes" }), bodies("12AX7", {}) + 2);
  assert.equal(bodies("EL34", { retainer: "spring" }), bodies("EL34", {}) + 3);
  assert.equal(bodies("EL34", { retainer: "clamp" }), bodies("EL34", {}) + 1);
  assert.equal(bodies("811A", {}), bodies("811A", { capc: "no" }) + 1, "811A's cap connector (UX4 socket; a compactron sits on wire pads, no 3D valve)");
});

test("footprints: every pin of the new parts on a pad, with 3D bodies", () => {
  const phys = (type, params) => { const p = Object.assign({}, L.LIB[type].defaults, params); return B.physicalParts({ parts: [{ id: "x", type, label: "X1", params: p, pins: L.LIB[type].pins({ params: p }).map((q, i) => ({ id: q.id, net: i + 1 })) }] })[0]; };
  for (const [type, params, fp] of [["footsw", {}, "WIRE-9"], ["mainssw", {}, "WIRE-4"], ["delayrelay", {}, "SOCKET-OCTAL"], ["relay", { model: "G6K-2" }, "RELAY-G6K-2"], ["relay", { model: "TQ2" }, "RELAY-TQ2"],
    ["jack", { kind: "XLR-F" }, "WIRE-3"], ["jack", { kind: "NL4" }, "WIRE-4"], ["jack", { kind: "DC21" }, "WIRE-3"], ["jack", { kind: "POSTS" }, "WIRE-2"]]) {
    const g = phys(type, params);
    assert.equal(g.options[0], fp, `${type} ${JSON.stringify(params)}`);
    const f = B.footprint(fp, g.members[0].pins.map(p => p.id)), map = B.padMap(g, f), got = new Set([...map.values()].flat().map(x => x.pin));
    g.members[0].pins.forEach(p => assert.ok(got.has(p.id), `${type} on ${fp}: pin ${p.id}`));
    const b = D3.partBodies({ ...g, fp: f, place: { x: 50, y: 40, rot: 0, side: "F" } }, 1.6, {});
    assert.ok(b.length && b.every(s => s.verts.every(v => v.every(Number.isFinite))), `${type}: 3D`);
  }
  // the delay relay's heater on octal pins 2 and 3, its contact on 5 and 7
  const g = phys("delayrelay", {}), map = B.padMap(g, B.footprint("SOCKET-OCTAL"));
  assert.deepEqual(["2", "3", "5", "7"].map(k => map.get(k)[0].pin), ["H1", "H2", "C1", "C2"]);
});
