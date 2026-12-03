/**
 * The sketch debugger (mcu-sketch.js debug builds, sim-digital.js, sim-engine.js live runs): breakpoints, pause,
 * steps into, over and out of a function, the variables in reach and the globals as plain values, the calls'
 * chain; a stop holds the circuit's time, and a debug build runs as the plain one does (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["spice-model.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, B = globalThis.McuBoards, K = globalThis.McuSketch;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

// a sketch on a bare host, driven as the simulation drives it; adv() runs on until a stop or for `span` seconds
function bench(code, board = "uno", opts = { debug: true }) {
  const c = K.compile(code, B.get(board), opts); assert.ok(c.ok, JSON.stringify(c.errors));
  const host = { mode() {}, write() {}, latch() {}, pwm() {}, dac() {}, read: () => 0, volts: () => 0, vcc: () => 5, aref: () => 5, store: (n, mk) => (host.s[n] || (host.s[n] = mk())), s: {}, power() {} };
  const run = c.start(host); let t = 0, soft = 0;
  const adv = (span = 1) => { const end = t + span; while (t < end && !run.halted && !run.error) { run.poll(t); if (t >= soft) { const w = run.step(t, 1e-4); if (run.halted) break; soft = w === Infinity ? Infinity : Math.max(w, t); } t += 1e-4; } return run.debugState(); };
  const go = (mode, span) => { run.go(mode); soft = t; return adv(span); };
  return { c, run, adv, go, time: () => t };
}
const vals = list => Object.fromEntries((list || []).map(q => [q.name, q.v]));

const CODE = `struct P { int x; float y; };
int count = 0; char name[8] = "abc"; P pt = {1, 2.5}; String msg = "hi"; unsigned long big = 70000; const int LED = 13; byte tab[3] = {7, 8, 9}; bool on = true;
int add(int a, int b) {
  int s = a + b;
  return s;
}
void setup() { pinMode(LED, OUTPUT); }
void loop() {
  count = add(count, 2);
  for (int i = 0; i < 2; i++) { pt.x += i; }
  delay(100);
}`;

test("a debug build lists the lines a breakpoint can stand on, and a plain build knows nothing of the debugger", () => {
  const d = K.compile(CODE, B.get("uno"), { debug: true }), p = K.compile(CODE, B.get("uno"));
  assert.deepEqual(d.stops, [4, 5, 7, 9, 10, 11]); assert.equal(p.stops, null);
  assert.ok(!/\$\.chk|\$\.halt/.test(p.js), "no stops in the plain build's code");
  const r = bench(CODE, "uno", {}).run;
  assert.equal(r.canDebug, false); assert.equal(r.breakpoints([9]), false); assert.equal(r.go("pause"), false); assert.equal(r.debugState(), null);
});

test("a breakpoint stops the sketch before its line; into, out and over walk through a call; the values are plain data", () => {
  const s = bench(CODE); s.run.breakpoints([9]);
  let d = s.adv();
  assert.equal(d.at, true); assert.equal(d.line, 9); assert.equal(d.fn, "loop"); assert.deepEqual(d.locals, []);
  assert.deepEqual(vals(d.globals), { count: 0, name: { a: [97, 98, 99, 0, 0, 0, 0, 0], n: 8 }, pt: { o: { x: 1, y: 2.5 } }, msg: "hi", big: 70000, tab: { a: [7, 8, 9], n: 3 }, on: true });
  const g = Object.fromEntries(d.globals.map(q => [q.name, q]));
  assert.equal(g.count.type, "int"); assert.equal(g.name.type, "char[8]"); assert.equal(g.name.of, "i8"); assert.equal(g.big.type, "unsigned long"); assert.equal(g.tab.type, "byte[3]"); assert.equal(g.pt.type, "P"); assert.equal(g.msg.type, "String");
  assert.ok(!("LED" in g), "a constant is not a variable");
  const t0 = s.time();
  d = s.go("into"); assert.equal(d.line, 4); assert.equal(d.fn, "add"); assert.deepEqual(vals(d.locals), { a: 0, b: 2 });
  assert.deepEqual(d.stack, [{ fn: "loop", from: d.stack[0].from }, { fn: "add", from: 9 }]);
  d = s.go("into"); assert.equal(d.line, 5); assert.deepEqual(vals(d.locals), { a: 0, b: 2, s: 2 });
  d = s.go("out"); assert.equal(d.line, 10); assert.equal(d.fn, "loop"); assert.equal(vals(d.globals).count, 2);
  d = s.go("over"); assert.equal(d.line, 11); assert.equal(vals(d.globals).pt.o.x, 2, "the for loop on one line is one step");
  assert.ok(s.time() - t0 < 0.01, "the steps take no time of the sketch's worth speaking of");
  d = s.go("over"); assert.equal(d.line, 9); assert.ok(s.time() - t0 >= 0.1, "a step over delay(100) takes its 100 ms");
  d = s.go("over"); assert.equal(d.line, 10); assert.equal(vals(d.globals).count, 4, "over a call: the function ran whole");
  // without the breakpoint the sketch runs on
  s.run.breakpoints([]); d = s.go("run", 0.5); assert.equal(d.at, false); assert.equal(s.run.halted, null); assert.ok(vals(d.globals).count >= 10);
});

test("pause stops at the next statement; a breakpoint in a loop stops at every pass, once for a line of several statements", () => {
  const code = "int n = 0, m = 0;\nvoid setup() {}\nvoid loop() {\n  for (int i = 0; i < 3; i++) {\n    n++; m += 2;\n  }\n  delay(50);\n}";
  const s = bench(code); s.run.breakpoints([5]);
  const seen = [];
  let d = s.adv();
  for (let k = 0; k < 4; k++) { seen.push([d.line, vals(d.locals).i, vals(d.globals).n, vals(d.globals).m]); d = s.go("run"); }
  assert.deepEqual(seen, [[5, 0, 0, 0], [5, 1, 1, 2], [5, 2, 2, 4], [5, 0, 3, 6]]);
  s.run.breakpoints([]); s.go("run", 0.2);
  assert.equal(s.run.halted, null);
  d = s.go("pause", 0.2); assert.equal(d.at, true); assert.ok([4, 5, 7].includes(d.line), `paused at a statement (line ${d.line})`);
});

test("a recursion's frames, a reference parameter, a local array and a char* show; a stop is never inside an interrupt routine", () => {
  const code = `volatile int ticks = 0;
void tick() {
  ticks++;
}
int fact(int n) {
  if (n <= 1) return 1;
  return n * fact(n - 1);
}
void bump(int &v) {
  v += 5;
}
void setup() { attachInterrupt(digitalPinToInterrupt(2), tick, RISING); }
void loop() {
  int buf[4] = {1, 2, 3, 4}; const char* word = "yes"; int q = 1;
  bump(q);
  q = fact(3);
  delay(20);
}`;
  const s = bench(code); s.run.breakpoints([3, 6, 10]);
  let d = s.adv(); assert.equal(d.line, 10); assert.deepEqual(vals(d.locals), { v: 1 }); assert.equal(d.fn, "bump");
  d = s.go("out"); assert.equal(d.line, 16); assert.deepEqual(vals(d.locals), { buf: { a: [1, 2, 3, 4], n: 4 }, word: "yes", q: 6 });
  const depth = [];
  for (let k = 0; k < 3; k++) { d = s.go("run"); assert.equal(d.line, 6); depth.push([d.stack.length, vals(d.locals).n]); }
  assert.deepEqual(depth, [[2, 3], [3, 2], [4, 1]]);
  assert.deepEqual(d.stack.map(f => f.fn), ["loop", "fact", "fact", "fact"]); assert.deepEqual(d.stack.slice(1).map(f => f.from), [16, 7, 7]);
  // out of the innermost call: the callers above it only finish their return, so the next statement to run is loop()'s
  d = s.go("out"); assert.equal(d.line, 17); assert.equal(d.stack.length, 1); assert.equal(vals(d.locals).q, 6);
  // line 3 is in the interrupt's routine: it has a breakpoint and the routine runs, but the sketch does not stop in it
  s.run.breakpoints([3]); d = s.go("run", 0.3); assert.equal(d.at, false);
});

test("a debug build runs as the plain build does: the same output at the same times", () => {
  const code = "unsigned long n = 0;\nint f(int x) { return x * 3 + 1; }\nvoid setup() { Serial.begin(9600); }\nvoid loop() { n += f(n & 7); if (n % 5 == 0) { Serial.print(millis()); Serial.print(' '); Serial.println(n); } delay(7); }";
  const out = o => { const s = bench(code, "uno", o); s.adv(0.5); return s.run.serial.map(q => `${q.t.toFixed(6)} ${q.s}`).join(""); };
  const plain = out({}), dbg = out({ debug: true });
  assert.ok(plain.length > 100); assert.equal(dbg, plain);
});

// ---- in a live run of the circuit ----
const LIVE = `int n = 0;
int twice(int v) {
  int r = v * 2;
  return r;
}
void setup() { pinMode(13, OUTPUT); Serial.begin(9600); }
void loop() {
  n++;
  digitalWrite(13, n & 1);
  int k = twice(n);
  Serial.println(k);
  delay(100);
}`;
const netlist = code => ({ nodeCount: 3, elements: [{ id: "V1", kind: "V", nodes: [1, 0], v: 5 }, { id: "U1", kind: "MCU", board: "uno", code, nodes: [0, 1, 1, 0, 2], keys: ["D13"], has: {} }, { id: "R1", kind: "R", nodes: [2, 0], r: 1e3 }] });

test("a live run: the circuit's time stands at a stop, a millisecond after it so that the pin's new level shows; steps and pause work through the session", () => {
  const s = E.transientLive(netlist(LIVE), { tStop: 1 }); assert.equal(s.ok, true);
  const take = () => { const r = s.take(); return { d: r.mcu.U1.debug, pin: r.points ? r.nodes[2][r.points - 1] : null, said: r.mcu.U1.serial.map(q => q.s).join("") }; };
  assert.equal(s.run(0.05), null); assert.equal(take().d, null, "the debugger says nothing until it is used"); assert.equal(s.halted(), false);
  assert.equal(s.debug("U1", { bps: [10] }), true); assert.equal(s.debug("U9", { bps: [1] }), false);
  assert.equal(s.run(0.5), null);
  let q = take();
  assert.equal(q.d.halted, true); assert.equal(q.d.paused, false); assert.equal(q.d.line, 10); assert.equal(vals(q.d.globals).n, 2); assert.deepEqual(q.d.bps, [10]);
  assert.ok(Math.abs(s.time() - 0.101) < 5e-4, `the run stopped at ${s.time()} s, a millisecond after the breakpoint at 0.1 s`); assert.equal(s.halted(), true);
  assert.ok(q.pin < 0.1, `digitalWrite(13, 0) on the line before shows on the pin (${q.pin} V)`);
  const t1 = s.time(); assert.equal(s.run(0.9), null); assert.equal(s.time(), t1, "the time stands while the sketch does");
  s.debug("U1", { go: "into" }); s.run(0.9); q = take(); assert.equal(q.d.line, 3); assert.equal(q.d.fn, "twice"); assert.deepEqual(vals(q.d.locals), { v: 2 });
  s.debug("U1", { go: "out" }); s.run(0.9); q = take(); assert.equal(q.d.line, 11); assert.deepEqual(vals(q.d.locals), { k: 4 });
  s.debug("U1", { go: "over" }); s.run(0.9); q = take(); assert.equal(q.d.line, 12); assert.equal(q.said, "4\n");
  assert.ok(s.time() < 0.11, "four stops cost four milliseconds");
  // on, without the breakpoint, then a pause in the middle of the delay
  s.debug("U1", { bps: [] }); s.debug("U1", { go: "run" }); assert.equal(s.run(0.55), null); assert.ok(Math.abs(s.time() - 0.55) < 1e-9); assert.equal(s.halted(), false);
  q = take(); assert.equal(q.d.halted, false); assert.ok(vals(q.d.globals).n >= 5);
  s.debug("U1", { go: "pause" }); s.run(0.9); q = take();
  assert.equal(q.d.halted, true); assert.equal(q.d.paused, true); assert.equal(q.d.line, 12, "in the delay"); assert.ok("k" in vals(q.d.locals), "the names in reach show at a pause too");
  assert.ok(Math.abs(s.time() - 0.551) < 5e-4);
  s.debug("U1", { go: "over" }); s.run(0.9); q = take(); assert.equal(q.d.halted, true); assert.equal(q.d.line, 8, "the delay ran out, the next statement is the loop's first");
  s.debug("U1", { go: "run" }); assert.equal(s.run(0.9), null); assert.ok(Math.abs(s.time() - 0.9) < 1e-9);
});

test("a live run that is not debugged gives what the measured run gives; breakpoints stay over a reset of the board", () => {
  const a = E.transient(netlist(LIVE), { tStop: 0.35 }), l = E.transientLive(netlist(LIVE), { tStop: 1 }), p = E.transientLive(netlist(LIVE), { tStop: 1, debug: false });
  l.run(0.35); p.run(0.35); const rl = l.take(), rp = p.take();
  const said = r => r.mcu.U1.serial.map(q => `${q.t.toFixed(5)} ${q.s}`).join("");
  assert.equal(said(rl), said(a)); assert.equal(said(rp), said(a)); assert.equal(a.mcu.U1.debug, null); assert.equal(p.debug("U1", { bps: [8] }), false, "a run started without the debugger has none");
  // the reset pin pulled low and let go: the sketch starts again and stops at its breakpoint again
  const nl = netlist(LIVE); nl.nodeCount = 4; nl.elements[1].nodes = [0, 1, 3, 0, 2]; nl.elements[1].has = { reset: true };
  nl.elements.push({ id: "RP", kind: "R", nodes: [1, 3], r: 1e4 }, { id: "SW", kind: "R", nodes: [3, 0], r: 1e10 });
  const s = E.transientLive(nl, { tStop: 1 });
  s.debug("U1", { bps: [10] }); s.run(0.3); let d = s.take().mcu.U1.debug; assert.equal(d.line, 10); assert.equal(vals(d.globals).n, 1);
  s.debug("U1", { go: "run" }); s.run(0.3); d = s.take().mcu.U1.debug; assert.equal(vals(d.globals).n, 2);
  s.patch([{ id: "SW", r: 1 }]); s.debug("U1", { go: "run" }); s.run(0.32); s.patch([{ id: "SW", r: 1e10 }]); s.run(0.6);
  const r = s.take(); d = r.mcu.U1.debug;
  assert.equal(r.mcu.U1.resets, 2); assert.equal(d.halted, true); assert.equal(d.line, 10); assert.equal(vals(d.globals).n, 1, "the sketch started again");
});

test("breakpoints and a hold handed over with the run's start stop in setup(), before its first statement has run", () => {
  const code = "int ready = 0;\nvoid setup() {\n  Serial.begin(9600);\n  ready = 1;\n  Serial.println(\"up\");\n}\nvoid loop() { delay(10); }";
  let s = E.transientLive(netlist(code), { tStop: 1, debug: { U1: { bps: [4] } } });
  s.run(0.1); let r = s.take(), d = r.mcu.U1.debug;
  assert.equal(d.halted, true); assert.equal(d.line, 4); assert.equal(d.fn, "setup"); assert.equal(vals(d.globals).ready, 0); assert.equal(r.mcu.U1.serial.length, 0);
  // held at the very first statement, then walked on
  s = E.transientLive(netlist(code), { tStop: 1, debug: { U1: { bps: [], go: "pause" } } });
  s.run(0.1); d = s.take().mcu.U1.debug; assert.equal(d.halted, true); assert.equal(d.line, 3); assert.equal(d.fn, "setup");
  s.debug("U1", { go: "over" }); s.run(0.1); d = s.take().mcu.U1.debug; assert.equal(d.line, 4);
  // sent after the start they come too late for a setup() this short: it has run by then
  s = E.transientLive(netlist(code), { tStop: 1 }); s.debug("U1", { bps: [4] }); s.run(0.1); r = s.take();
  assert.equal(r.mcu.U1.debug.halted, false); assert.match(r.mcu.U1.serial.map(q => q.s).join(""), /^up\r?\n$/);
});

// found by field test 26 (the Wire library's master_writer example): not the debugger's, but met while it was tested
test("Wire.write(\"text\") sends the text's bytes (it stopped the run with an engine error)", () => {
  const code = "#include <Wire.h>\nbyte x = 7;\nvoid setup() { Serial.begin(9600); Wire.begin(); Wire.beginTransmission(8); Serial.println(Wire.write(\"x is \")); Serial.println(Wire.write(x)); Serial.println(Wire.endTransmission()); }\nvoid loop() {}";
  const r = E.transient(netlist(code), { tStop: 0.02 });
  assert.ok(r.ok, r.error); assert.equal(r.mcu.U1.error, null);
  // five bytes and one taken; nobody answers at address 8, so endTransmission() says 2 (address not acknowledged)
  assert.deepEqual(r.mcu.U1.serial.map(q => q.s).join("").trim().split(/\s+/), ["5", "1", "2"]);
});

test("loops and one-line functions: a step from a loop's last line goes to the loop's line, a breakpoint in a one-statement body holds at every pass, a step in a one-line loop() holds at its next call", () => {
  const code = "int n = 0;\nvoid setup() {\n  for (int i = 0; i < 3; i++) {\n    n += i;\n  }\n  while (n < 6) {\n    n++;\n  }\n}\nvoid loop() { delay(10); }";
  let s = bench(code); s.run.breakpoints([4]);
  const seen = []; let d = s.adv();
  for (let k = 0; k < 3; k++) { seen.push([d.line, vals(d.locals).i]); d = s.go("run", 0.05); }
  assert.deepEqual(seen, [[4, 0], [4, 1], [4, 2]], "the breakpoint on the body's only line holds at each of the three passes"); assert.equal(d.at, false);
  // walked: the body, the for's line (its next pass), the body … then the while the same way
  s = bench(code); s.run.breakpoints([4]); d = s.adv(); s.run.breakpoints([]);
  const walk = [d.line]; for (let k = 0; k < 13; k++) { d = s.go("over", 0.05); walk.push(d.line); }
  assert.deepEqual(walk, [4, 3, 4, 3, 4, 3, 6, 7, 6, 7, 6, 7, 6, 10]);
  // a breakpoint on the for's own line holds once, where the loop starts
  s = bench(code); s.run.breakpoints([3]); d = s.adv(); assert.equal(d.line, 3); d = s.go("run", 0.05); assert.equal(d.at, false);
  // loop() of one line: paused in its delay, a step holds at the same line in the next call of loop()
  d = s.go("pause", 0.05); assert.equal(d.line, 10);
  const t = s.time(); d = s.go("over", 0.05); assert.equal(d.at, true); assert.equal(d.line, 10); assert.ok(s.time() > t);
  d = s.go("into", 0.05); assert.equal(d.at, true); assert.equal(d.line, 10);
});
