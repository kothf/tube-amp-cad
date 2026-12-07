/**
 * Batch 4 logic (3.356.0): the 3-state buffers 74HC125, 74HC244, 74HC541, the bus transceiver 74HC245 and the power
 * shift registers TPIC6B595/TPIC6C595, each built by the app (cad-components.js) and run with analogue sources:
 * truth tables, outputs that let go (high impedance) with OE high, both directions of the 245, and the TPIC's open
 * drains sinking a 24 V load and clamping a coil's kick. Against ngspice: tests/digital-ngspice.mjs (cad-logic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-digital.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const US = 1e-6;

// the chip with VCC at 5 V; levels { pin: 0/1 } as sources (pulses { pin: [td, pw, per] } from 0 to 5 V);
// loads { pin: [r, to volts] }; returns v(pin, t)
function chip(model, levels, loads = {}, pulses = {}, tStop = 4 * US, extra = []) {
  const ids = L.LIB.logic.pins({ type: "logic", params: { model } }).map(p => p.id), pins = {}; let n = 1;
  ids.forEach(k => { pins[k] = k === "GND" ? 0 : n++; });
  const els = [{ id: "VCC", kind: "V", nodes: [pins.VCC, 0], v: 5 }];
  Object.entries(levels).forEach(([k, b]) => els.push({ id: "V" + k, kind: "V", nodes: [pins[k], 0], v: b * 5 }));
  Object.entries(pulses).forEach(([k, [td, pw, per]]) => els.push({ id: "P" + k, kind: "V", nodes: [pins[k], 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td, tr: 10e-9, tf: 10e-9, pw, per } }));
  Object.entries(loads).forEach(([k, [r, v]]) => { const s = n++; els.push({ id: "S" + k, kind: "V", nodes: [s, 0], v }, { id: "L" + k, kind: "R", nodes: [pins[k], s], r }); });
  extra.forEach(f => f(els, pins, () => n++));
  L.LIB.logic.build({ id: "U", type: "logic", label: "DD1", params: { model } }, p => pins[p], () => n++, els);
  const r = E.transient({ nodeCount: n, elements: els }, { tStop, maxStep: 20e-9 });
  assert.ok(r.ok, r.error);
  return (k, x = tStop) => { let j = 1; while (j < r.t.length - 1 && r.t[j] < x) j++; return r.nodes[pins[k]][j]; };
}
const hi = v => v > 4.4, lo = v => v < 0.6;

test("74HC125: Y follows A while OE is low; OE high lets Y go (a 100 kΩ pull to 2.5 V takes it there)", () => {
  [0, 1].forEach(a => { const v = chip("74HC125", { OE: 0, A: a }, { Y: [100e3, 2.5] }); assert.ok(a ? hi(v("Y")) : lo(v("Y")), `A=${a}: Y ${v("Y")}`); });
  const z = chip("74HC125", { OE: 1, A: 1 }, { Y: [100e3, 2.5] });
  assert.ok(Math.abs(z("Y") - 2.5) < 0.1, `OE high: Y floats to the pull, ${z("Y")} V`);
});

test("74HC244: each group of four follows its inputs under its own OE", () => {
  const lv = { "1OE": 0, "2OE": 1, "1A1": 1, "1A2": 0, "1A3": 1, "1A4": 0, "2A1": 1, "2A2": 1, "2A3": 0, "2A4": 0 };
  const loads = Object.fromEntries(["1Y1", "1Y2", "1Y3", "1Y4", "2Y1", "2Y2", "2Y3", "2Y4"].map(k => [k, [100e3, 2.5]]));
  const v = chip("74HC244", lv, loads);
  [1, 2, 3, 4].forEach(i => assert.ok(lv["1A" + i] ? hi(v("1Y" + i)) : lo(v("1Y" + i)), `1Y${i}`));
  [1, 2, 3, 4].forEach(i => assert.ok(Math.abs(v("2Y" + i) - 2.5) < 0.1, `2Y${i} high impedance`));
});

test("74HC541: the outputs follow only while OE1 and OE2 are both low", () => {
  const A = { A1: 1, A2: 0, A3: 1, A4: 1, A5: 0, A6: 0, A7: 1, A8: 0 }, loads = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(i => ["Y" + i, [100e3, 2.5]]));
  const on = chip("74HC541", Object.assign({ OE1: 0, OE2: 0 }, A), loads);
  [1, 2, 3, 4, 5, 6, 7, 8].forEach(i => assert.ok(A["A" + i] ? hi(on("Y" + i)) : lo(on("Y" + i)), `Y${i}`));
  const off = chip("74HC541", Object.assign({ OE1: 0, OE2: 1 }, A), loads);
  assert.ok(Math.abs(off("Y1") - 2.5) < 0.1 && Math.abs(off("Y2") - 2.5) < 0.1, "OE2 high: high impedance");
});

test("74HC245: DIR high drives A to B, DIR low drives B to A; OE high isolates both ports", () => {
  const ab = chip("74HC245", { DIR: 1, OE: 0, A1: 1, A2: 0 }, { B1: [100e3, 2.5], B2: [100e3, 2.5] });
  assert.ok(hi(ab("B1")) && lo(ab("B2")), `A→B: ${ab("B1")}, ${ab("B2")}`);
  const ba = chip("74HC245", { DIR: 0, OE: 0, B1: 0, B2: 1 }, { A1: [100e3, 2.5], A2: [100e3, 2.5] });
  assert.ok(lo(ba("A1")) && hi(ba("A2")), `B→A: ${ba("A1")}, ${ba("A2")}`);
  const off = chip("74HC245", { DIR: 1, OE: 1, A1: 1 }, { B1: [100e3, 2.5] });
  assert.ok(Math.abs(off("B1") - 2.5) < 0.1, `OE high: B1 ${off("B1")}`);
});

// shift 8 bits in (SERIN high for the first k clocks), RCK latches, G low: drains of the bits set sink their loads
test("TPIC6B595: bits shifted in and latched by RCK pull their drains low (24 V, 240 Ω load: about 0.45 V at 100 mA); G high lets go", () => {
  // SERIN high for the first 3 µs (three clocks at 0.5, 1.5, 2.5 µs), eight clocks, RCK at 8.1 µs
  const run = g => chip("TPIC6B595", { SRCLR: 1, G: g }, Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7].map(i => ["DRAIN" + i, [240, 24]])),
    { SERIN: [0, 3 * US, 100 * US], SRCK: [0.5 * US, 0.5 * US, 1 * US], RCK: [8.1 * US, 0.3 * US, 100 * US] }, 8.4 * US);
  const v = run(0);
  // after 8 clocks the three ones sit in stages 5, 6, 7 (sent first, shifted furthest)
  [5, 6, 7].forEach(i => { const d = v("DRAIN" + i); assert.ok(d > 0.2 && d < 0.8, `DRAIN${i} on: ${d} V`); });
  [0, 1, 2, 3, 4].forEach(i => assert.ok(v("DRAIN" + i) > 23.5, `DRAIN${i} off: ${v("DRAIN" + i)} V`));
  assert.ok(v("DRAIN7", 7.9 * US) > 23.5, "before RCK the drains still show the old (cleared) register");
  const off = run(1);
  [5, 6, 7].forEach(i => assert.ok(off("DRAIN" + i) > 23.5, `G high: DRAIN${i} off`));
});

test("TPIC6C595: a coil's kick on a drain is clamped near its 37 V avalanche, not beyond", () => {
  // DRAIN0 holds a 0.1 H coil from 24 V on, then G goes high at 20 µs and the coil's current flies back into the clamp
  const coil = (els, pins, alloc) => { const s = alloc(); els.push({ id: "VS", kind: "V", nodes: [s, 0], v: 24 }, { id: "LC", kind: "L", nodes: [s, pins.DRAIN0], l: 0.01, i0: 0.08 }); };
  const v = chip("TPIC6C595", { CLR: 1, SERIN: 1 }, {}, { SRCK: [0.5 * US, 0.5 * US, 1 * US], RCK: [8.7 * US, 0.5 * US, 100 * US], G: [20 * US, 100 * US, 200 * US] }, 25 * US, [coil]);
  assert.ok(v("DRAIN0", 15 * US) < 1.5, `on: ${v("DRAIN0", 15 * US)} V`);
  const pk = v("DRAIN0", 21 * US);
  assert.ok(pk > 33 && pk < 42, `clamped at about 37 V: ${pk} V`);
});
