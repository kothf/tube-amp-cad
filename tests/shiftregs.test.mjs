/**
 * The shift registers among the logic ICs (3.352.0): 74HC164, 74HC165, 74HC166, 74HC299, CD4015, CD4021,
 * CD4094 (sim-digital.js shreg), each run through its function table with bit patterns, and the
 * 74HC165 built by the app (cad-components.js) reading eight levels back through its analogue pins.
 * Against ngspice's XSPICE models of the SPICE export: tests/digital-ngspice.mjs (cad-logic).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-digital.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const net = (r, name) => r.digital.find(d => d.name === name);
const stateAt = (d, x) => { let v = d.v[0]; for (let i = 0; i < d.t.length && d.t[i] <= x; i++) v = d.v[i]; return v; };
const US = 1e-6;
// a pattern source on a net, bits of tb each
const pat = (id, bits, tb = 0.5 * US) => ({ id: "P" + id, kind: "DIG", type: "pattern", in: [], out: [id], p: { bits, tbit: tb } });
const run = (els, tStop) => { const r = E.transient({ nodeCount: 2, elements: [...els, { id: "R", kind: "R", nodes: [1, 0], r: 1e3 }] }, { tStop }); assert.ok(r.ok, r.error); return r; };
const word = (r, names, x) => names.reduce((s, k, i) => s + stateAt(net(r, k), x) * (1 << i), 0);
const Q = n => Array.from({ length: n }, (_, i) => "q" + i);
// clock: low then high, n pulses of 1 µs from 0 (rising edges at 0.5, 1.5 … µs)
const clk = n => "01".repeat(n) + "0".repeat(40);

test("74HC164: DSA AND DSB shift in on the rising clock, the newest on Q0; MR low clears", () => {
  const r = run([pat("a", "1101" + "0".repeat(4) + "0".repeat(20), US), pat("b", "1".repeat(30), US), pat("cp", clk(8)), pat("mr", "1".repeat(18) + "0" + "1".repeat(20)),
    { id: "U", kind: "DIG", type: "shreg", in: ["a", "b", "cp", "mr"], out: Q(8), p: { chip: "164", delay: 15e-9 } }], 12 * US);
  assert.equal(word(r, Q(8), 4.2 * US), 0b1101, "after four clocks the bits sent (1, 1, 0, 1) are on Q3 … Q0");
  assert.equal(word(r, Q(8), 8.2 * US), 0b11010000, "four zeros later it has moved up to Q4–Q7");
  assert.equal(word(r, Q(8), 9.4 * US), 0, "MR low (9–9.5 µs) clears all eight");
});

test("74HC165: PL low loads D0–D7 at once, the clock (CE low) shifts them out of Q7, D7 first; CE high stops it", () => {
  const D = "10110010";   // D0 … D7
  const els = [pat("pl", "0" + "1".repeat(40)), pat("cp", clk(9)), pat("ce", "0".repeat(14) + "1".repeat(30)), pat("ds", "1".repeat(40)),
    ...[...D].map((b, i) => pat("d" + i, b.repeat(40))),
    { id: "U", kind: "DIG", type: "shreg", in: ["ds", "cp", "ce", "pl", ...[...D].map((_, i) => "d" + i)], out: ["q7", "q7n"], p: { chip: "165", delay: 19e-9 } }];
  const r = run(els, 10 * US);
  // read Q7 before each rising edge, as shiftIn() does: D7, D6 … D0
  const got = Array.from({ length: 8 }, (_, k) => stateAt(net(r, "q7"), (k + 0.4) * US)).join("");
  assert.equal(got, [...D].reverse().join(""), "Q7 gives D7 … D0");
  assert.equal(stateAt(net(r, "q7n"), 0.4 * US), 1 - +D[7], "Q̄7 is Q7 inverted");
  assert.equal(stateAt(net(r, "q7"), 7.2 * US), 1, "after the eighth shift DS's ones have reached Q7 ... ");
  assert.equal(stateAt(net(r, "q7"), 8.4 * US), stateAt(net(r, "q7"), 6.9 * US), "... and with CE high from 7 µs the clock no longer shifts");
});

test("74HC166: PE low loads on the clock (not at once), PE high shifts; MR low clears", () => {
  const D = "01100101";
  const els = [pat("pe", "0000" + "1".repeat(40)), pat("cp", "0001" + "01".repeat(8) + "0".repeat(20)), pat("ce", "0".repeat(40)), pat("mr", "1".repeat(30) + "0" + "1".repeat(9)), pat("ds", "0".repeat(40)),
    ...[...D].map((b, i) => pat("d" + i, b.repeat(40))),
    { id: "U", kind: "DIG", type: "shreg", in: ["ds", "cp", "ce", "pe", "mr", ...[...D].map((_, i) => "d" + i)], out: ["q7"], p: { chip: "166", delay: 18e-9 } }];
  const r = run(els, 16 * US);
  assert.equal(stateAt(net(r, "q7"), 1.4 * US), 0, "PE low alone loads nothing");
  const got = Array.from({ length: 8 }, (_, k) => stateAt(net(r, "q7"), (1.7 + k) * US)).join("");
  assert.equal(got, [...D].reverse().join(""), "loaded on the 1.5 µs edge, then shifted out D7 … D0");
  assert.equal(stateAt(net(r, "q7"), 15.4 * US), 0, "MR low (15–15.5 µs) clears");
});

test("CD4021: PS high jams PI-1…PI-8 in at once; with PS low the clock shifts them toward Q8", () => {
  const P = "11010110";   // PI-1 … PI-8
  const els = [pat("ps", "1" + "0".repeat(40)), pat("ck", clk(8)), pat("ser", "0".repeat(40)), ...[...P].map((b, i) => pat("p" + i, b.repeat(40))),
    { id: "U", kind: "DIG", type: "shreg", in: ["ser", "ck", "ps", ...[...P].map((_, i) => "p" + i)], out: ["q6", "q7", "q8"], p: { chip: "4021", delay: 80e-9 } }];
  const r = run(els, 9 * US);
  assert.deepEqual(["q6", "q7", "q8"].map(k => stateAt(net(r, k), 0.4 * US)), [+P[5], +P[6], +P[7]], "Q6, Q7, Q8 show stages 6–8 after the load");
  const got = Array.from({ length: 8 }, (_, k) => stateAt(net(r, "q8"), (k + 0.45) * US)).join("");
  assert.equal(got, [...P].reverse().join(""), "Q8 gives PI-8 … PI-1");
});

test("CD4015: two 4-stage registers, RST high clears", () => {
  const r = run([pat("d", "1001" + "0".repeat(30), US), pat("ck", clk(4)), pat("rst", "0".repeat(10) + "1" + "0".repeat(20)),
    { id: "U", kind: "DIG", type: "shreg", in: ["d", "ck", "rst"], out: Q(4), p: { chip: "4015", delay: 80e-9 } }], 6 * US);
  assert.equal(word(r, Q(4), 4.2 * US), 0b1001, "1001 after four clocks (first bit on Q4)");
  assert.equal(word(r, Q(4), 5.4 * US), 0, "RST high clears");
});

test("CD4094: shifts on the rising clock, the outputs follow while STROBE is high and hold while low; Q'S half a clock after QS", () => {
  const els = [pat("d", "10110010" + "0".repeat(30), US), pat("ck", clk(8)), pat("st", "0".repeat(17) + "1" + "0".repeat(30)), pat("oe", "1".repeat(20) + "0".repeat(10)),
    { id: "U", kind: "DIG", type: "shreg", in: ["d", "ck", "st", "oe"], out: [...Q(8), "qs", "qsn"], p: { chip: "4094", delay: 125e-9, pdelay: 195e-9, sdelay: 145e-9, edelay: 60e-9, ndelay: 110e-9 } }];
  const r = run(els, 15 * US);
  assert.equal(word(r, Q(8), 8.4 * US), 0, "nothing on Q1–Q8 before the strobe");
  assert.equal(word(r, Q(8), 9.2 * US), 0b10110010, "after the strobe (8.5–9 µs) Q8 has the first bit sent");
  const qs = net(r, "qs"), qsn = net(r, "qsn"), up = qs.t.find(t => t > 7 * US), upn = qsn.t.find(t => t > 7 * US);
  assert.ok(Math.abs(up - (7.5 * US + 125e-9)) < 1e-12, `QS changes 125 ns after the eighth rising edge (${up})`);
  assert.ok(Math.abs(upn - (8 * US + 110e-9)) < 1e-12, `Q'S 110 ns after the falling edge that follows (${upn})`);
});

test("74HC299: holds on 00, shifts right on 01 (DSR into Q0) and left on 10 (DSL into Q7), loads its I/O pins on 11 with their outputs off", () => {
  // the I/O pins as separate nets here: inputs from patterns, outputs on their own nets
  const IO = "10011001";
  const els = [pat("dsr", "1".repeat(40)), pat("dsl", "0".repeat(40)), pat("cp", clk(12)), pat("s0", "1".repeat(2) + "1".repeat(8) + "0".repeat(6) + "0".repeat(20)), pat("s1", "1".repeat(2) + "0".repeat(8) + "1".repeat(6) + "0".repeat(20)),
    pat("mr", "1".repeat(40)), pat("oe1", "0".repeat(40)), pat("oe2", "0".repeat(40)), ...[...IO].map((b, i) => pat("i" + i, b.repeat(40))),
    { id: "U", kind: "DIG", type: "shreg", in: ["dsr", "dsl", "cp", "s0", "s1", "mr", "oe1", "oe2", ...[...IO].map((_, i) => "i" + i)], out: [...Q(8), "qa", "qb"], p: { chip: "299", delay: 24e-9 } }];
  const r = run(els, 12 * US);
  assert.equal(word(r, Q(8), 0.9 * US), 0b10011001, "S1 S0 = 11 loads the I/O pins' levels (shown once the outputs come back on)");
  assert.equal(word(r, Q(8), 1.9 * US), 0b00110011, "01: one shift right, DSR (1) into Q0");
  assert.equal(word(r, Q(8), 4.9 * US), (0b10011001 << 4 | 0b1111) & 255, "four shifts right");
  assert.equal(word(r, Q(8), 7.9 * US), ((0b10011001 << 4 | 0b1111) & 255) >> 3, "10: three shifts left, DSL (0) into Q7");
  assert.equal(word(r, Q(8), 11 * US), word(r, Q(8), 7.9 * US), "00 holds");
});

test("the app's 74HC165 reads eight levels from its analogue pins (5 V), one bit per clock out of Q7", () => {
  const els = [], pins = { VCC: 1, GND: 0 }; let n = 2;
  const add = id => (pins[id] = n++);
  ["DS", "CP", "CE", "PL", ...Array.from({ length: 8 }, (_, i) => "D" + i), "Q7", "Q7N"].forEach(add);
  els.push({ id: "VCC", kind: "V", nodes: [1, 0], v: 5 });
  const lvls = [1, 0, 0, 1, 1, 1, 0, 1];
  lvls.forEach((b, i) => els.push({ id: "VD" + i, kind: "V", nodes: [pins["D" + i], 0], v: b * 5 }));
  els.push({ id: "VDS", kind: "V", nodes: [pins.DS, 0], v: 0 }, { id: "VCE", kind: "V", nodes: [pins.CE, 0], v: 0 },
    { id: "VPL", kind: "V", nodes: [pins.PL, 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td: 0.5e-6, tr: 10e-9, tf: 10e-9, pw: 100e-6, per: 200e-6 } },
    { id: "VCP", kind: "V", nodes: [pins.CP, 0], v: 0, tw: { type: "pulse", v1: 0, v2: 5, td: 1.5e-6, tr: 10e-9, tf: 10e-9, pw: 0.5e-6, per: 1e-6 } },
    { id: "RL", kind: "R", nodes: [pins.Q7, 0], r: 100e3 });
  L.LIB.logic.build({ id: "U", type: "logic", label: "DD1", params: { model: "74HC165" } }, p => pins[p], () => n++, els);
  const r = E.transient({ nodeCount: n, elements: els }, { tStop: 10e-6, maxStep: 20e-9 });
  assert.ok(r.ok, r.error);
  const v = x => { let k = 1; while (k < r.t.length - 1 && r.t[k] < x) k++; return r.nodes[pins.Q7][k]; };
  const got = Array.from({ length: 8 }, (_, k) => (v((1.4 + k) * US) > 2.5 ? 1 : 0));
  assert.deepEqual(got, [...lvls].reverse(), "D7 first, then D6 … D0");
});
