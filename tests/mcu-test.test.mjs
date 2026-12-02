/**
 * Test scripts for a board (mcu-test.js): the lines read into steps, what cannot be read said with its
 * line, the verdicts from a run's signals; and the engine's side, a transient with things done to the
 * circuit on the way (opts.events) and the relays' states in its record (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "mcu-test.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, M = globalThis.McuTest;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const pick = (s, keys) => Object.fromEntries(keys.map(k => [k, s[k]]));

test("times: at, by, after and within, in seconds unless a unit says otherwise", () => {
  const p = M.parse(`at 2 s: press SB1
after 0.2 s: release SB1
at 500 ms set SA1 on
by 6: expect K1 on
within 1.5 s: expect D13 high
expect HL1 lit
at 2 min, expect V(OUT) > 1`);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.steps.map(s => [s.how, s.t, s.kind]), [["at", 2, "press"], ["at", 2.2, "release"], ["at", 0.5, "set"], ["by", 6, "expect"], ["by", 7.5, "expect"], ["at", 7.5, "expect"], ["at", 120, "expect"]]);
  assert.equal(p.tEnd, 120);
});

test("the things a hand does: press (for a time, a remote's key), release, set, turn, send", () => {
  const p = M.parse(`press SB1 for 150 ms
press A2 POWER for 0.2 s
release SB1
set SA1 off
set RP1 to 80 %
turn RP1 0.25
turn SE1 2 right
turn SE1 3 clicks left
set SE1 -1
switch SA2 to B
send "start"
send raw "x\\n" to A2`);
  assert.deepEqual(p.errors, []);
  const S = p.steps;
  assert.deepEqual(pick(S[0], ["kind", "part", "dur"]), { kind: "press", part: "SB1", dur: 0.15 });
  assert.deepEqual(pick(S[1], ["part", "key", "dur"]), { part: "A2", key: "POWER", dur: 0.2 });
  assert.equal(S[3].on, false); assert.equal(S[4].frac, 0.8); assert.equal(S[5].frac, 0.25);
  assert.equal(S[6].clicks, 2); assert.equal(S[7].clicks, -3); assert.equal(S[8].clicks, -1); assert.equal(S[9].word, "B");
  assert.equal(S[10].text, "start\n"); assert.deepEqual(pick(S[11], ["text", "board"]), { text: "x\n", board: "A2" });
  assert.equal(p.tEnd, 0.2, "a held press counts to the run's length");
  // a press with a time lets go by itself
  assert.deepEqual(M.actions(M.parse("at 1 s: press SB1 for 0.2 s\nat 1.1 s: set RP1 to 10 %").steps).map(a => [a.t, a.kind, a.part]), [[1, "press", "SB1"], [1.1, "set", "RP1"], [1.2, "release", "SB1"]]);
});

test("the things to expect: a state, a value with its comparison, text on Serial", () => {
  const p = M.parse(`expect K1 on
expect D13 is low
expect HL1 dark
expect V(OUT) > 2.5 V
expect V(OUT)-V(REF) <= 500 mV
expect I(R1) = 20 mA ± 2 mA
expect V(OUT) = 3.3 +- 5 %
expect V(A) >= -1.5
expect serial "Done #1"   # with a note after it
expect serial of A2 "ok\\n"`);
  assert.deepEqual(p.errors, []);
  const S = p.steps;
  assert.deepEqual(pick(S[0], ["what", "name", "state", "want"]), { what: "state", name: "K1", state: "on", want: 1 });
  assert.equal(S[1].want, 0); assert.equal(S[2].want, 0);
  assert.deepEqual(pick(S[3], ["expr", "op", "value", "unit"]), { expr: "V(OUT)", op: ">", value: 2.5, unit: "V" });
  assert.deepEqual(pick(S[4], ["expr", "op", "value"]), { expr: "V(OUT)-V(REF)", op: "<=", value: 0.5 });
  assert.ok(Math.abs(S[5].value - 0.02) < 1e-12 && Math.abs(S[5].tol - 0.002) < 1e-12);
  assert.ok(Math.abs(S[6].tol - 0.165) < 1e-12); assert.equal(S[7].value, -1.5);
  assert.equal(S[8].text, "Done #1"); assert.deepEqual(pick(S[9], ["text", "board"]), { text: "ok\n", board: "A2" });
});

test("what cannot be read is said, with its line, and the rest still reads", () => {
  const p = M.parse(`at two: press SB1
at 2 s:
by 3 s: press SB1
jump SB1
send start
expect serial Ready
expect K1
set RP1 to 150 %
expect V(OUT) > lots
expect V(OUT) > 2 ± 0.1
press SB1 for ever
at 1 s: press SB1   // fine`);
  assert.deepEqual(p.errors.map(e => e.line), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.match(p.errors[0].msg, /A time goes after it/); assert.match(p.errors[2].msg, /"by" and "within" go with expect/);
  assert.match(p.errors[3].msg, /"jump" is not a step/); assert.match(p.errors[4].msg, /in quotes/); assert.match(p.errors[6].msg, /Say what to expect/);
  assert.match(p.errors[7].msg, /outside 0 to 100 %/); assert.match(p.errors[9].msg, /goes with =/);
  assert.equal(p.steps.length, 1); assert.equal(p.steps[0].line, 12);
});

test("verdicts: at a time, by a time, and what is said when it fails", () => {
  // a relay that pulls in at 5.2 s, a voltage that ramps 0 to 5 V over 10 s, two printed lines
  const relay = { t: [0, 5.2, 10], y: [0, 1, 1], step: true, names: ["off", "on"] };
  const ramp = { t: [0, 10], y: [0, 5], unit: "V" };
  const ser = { serial: [{ t: 0.1, s: "Ready\n" }, { t: 6, s: "Do" }, { t: 6.5, s: "ne\n" }] };
  const probe = s => (s.what === "serial" ? ser : s.what === "state" ? (s.name === "K1" ? relay : { error: "No part K9 on the sheet" }) : ramp);
  const run = text => M.judge(M.parse(text).steps, probe, 10);
  let r = run("at 5 s: expect K1 on\nat 6 s: expect K1 on\nby 6 s: expect K1 on\nby 5 s: expect K1 on\nat 6 s: expect K1 off");
  assert.deepEqual(r.map(x => x.ok), [false, true, true, false, false]);
  assert.equal(r[0].got, "off; as expected only from 5.2 s"); assert.equal(r[1].got, "on"); assert.equal(r[2].got, "so from 5.2 s"); assert.equal(r[2].when, 5.2);
  assert.equal(r[3].got, "off at 5 s; so only from 5.2 s"); assert.equal(r[4].got, "on; it was as expected at 0 s, not any more");
  r = run("at 4 s: expect V(X) > 2.5 V\nat 6 s: expect V(X) > 2.5 V\nby 8 s: expect V(X) > 2.5\nat 5 s: expect V(X) = 2.5 V\nat 5 s: expect V(X) = 2.4 V\nat 5 s: expect V(X) = 2.4 V ± 0.2\nat 9 s: expect V(X) < 1");
  assert.deepEqual(r.map(x => x.ok), [false, true, true, true, false, true, false]);
  assert.equal(r[0].got, "2 V; as expected only from 5 s"); assert.equal(r[1].got, "3 V"); assert.ok(Math.abs(r[2].when - 5) < 1e-5);
  assert.equal(r[3].note, "within 2 %"); assert.equal(r[6].got, "4.5 V; it was as expected at 0 s, not any more");
  r = run('at 1 s: expect serial "Ready"\nat 6.2 s: expect serial "Done"\nby 7 s: expect serial "Done"\nexpect serial "Never"\nat 0.05 s: expect serial "Ready"');
  assert.deepEqual(r.map(x => x.ok), [true, false, true, false, false]);
  assert.equal(r[0].got, "printed at 100 ms"); assert.equal(r[1].got, "not yet: it was printed at 6.5 s"); assert.equal(r[2].when, 6.5);
  assert.equal(r[3].got, 'never printed in this run; the last line was "Done"');
  // a check past the run's end, a part that is not there, a step that is no check
  r = M.judge(M.parse("at 12 s: expect K1 on\nat 1 s: expect K9 on\nat 1 s: press SB1").steps, probe, 10);
  assert.equal(r[0].got, "the run ended at 10 s, before this check"); assert.equal(r[1].got, "No part K9 on the sheet"); assert.equal(r[2].ok, null);
});

test("the engine: a resistor changed on the way is a corner of the run, as a switch thrown in Run live", () => {
  // 5 V through a switch (1 GΩ open) into 1 kΩ: closed at 2 ms, opened at 5 ms
  const nl = { nodeCount: 3, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "S1", kind: "R", nodes: [1, 2], r: 1e9 }, { id: "R1", kind: "R", nodes: [2, 0], r: 1000 }] };
  const r = E.transient(nl, { tStop: 8e-3, events: [{ t: 5e-3, list: [{ id: "S1", r: 1e9 }] }, { t: 2e-3, list: [{ id: "S1", r: 0.01 }] }, { t: 9e-3, list: [{ id: "S1", r: 0.01 }] }] });
  assert.ok(r.ok, r.error);
  const v = t => M.at({ t: Array.from(r.t), y: Array.from(r.nodes[2]) }, t);
  assert.ok(v(1.9e-3) < 1e-3 && v(2.1e-3) > 4.99 && v(4.9e-3) > 4.99 && v(5.1e-3) < 1e-3 && v(7.9e-3) < 1e-3, `${v(1.9e-3)} ${v(2.1e-3)} ${v(5.1e-3)}`);
  assert.ok(Array.from(r.t).some(t => Math.abs(t - 2e-3) < 1e-12) && Array.from(r.t).some(t => Math.abs(t - 5e-3) < 1e-12), "the run lands on each event's time");
  // the same netlist without events is the plain run
  const plain = E.transient(nl, { tStop: 8e-3 });
  assert.ok(plain.ok && Math.max(...plain.nodes[2]) < 1e-3);
});
