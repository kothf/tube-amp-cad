/**
 * The oscillator instrument's arithmetic (osc-test.js) on records whose answer is known: a modulated
 * carrier's frequency, level, depth, audio distortion, harmonics and deviation; an oscillation that grows,
 * dies or was never there; the runs it asks for (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

runInThisContext(readFileSync(new URL("../osc-test.js", import.meta.url), "utf8"), { filename: "osc-test.js" });
const O = globalThis.OscTest;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);
// a record as the engine makes one: steps of uneven length, single precision
function record(p, f) {
  const t = [], y = []; let x = p.from, s = 1;
  while (x <= p.stop) { t.push(x); y.push(f(x)); s = (s * 16807) % 2147483647; x += p.step * (0.6 + 0.4 * s / 2147483647); }
  return [Float64Array.from(t), Float32Array.from(y)];
}

test("a modulated carrier: frequency, level, depth, distortion of the audio, harmonics", () => {
  const p = O.plan(1e6, 1e3), w = 2 * Math.PI;
  assert.ok(p.mod && p.start === "kick" && p.win >= 2e-3, "the run holds two periods of the audio");
  const [t, y] = record(p, x => 2 + 0.8 * (1 + 0.6 * Math.sin(w * 1e3 * x) + 0.006 * Math.sin(w * 2e3 * x)) * (Math.sin(w * 1.024e6 * x) + 0.01 * Math.sin(w * 2.048e6 * x) + 0.1 * Math.cos(w * 3.072e6 * x)));
  const m = O.analyse(t, y, p, 1e3);
  assert.equal(m.state, "steady");
  near(m.f, 1.024e6, 100, "frequency"); near(m.amp, 0.8, 0.09, "level"); near(m.depth, 60, 1, "depth"); near(m.audioThd, 1, 0.3, "audio distortion");
  near(m.harm[0], -40, 1, "2nd harmonic"); near(m.harm[1], -20, 0.3, "3rd harmonic"); assert.ok(m.harm[2] < -55, `no 4th harmonic (${m.harm[2]})`);
  near(m.dev, 0, 60, "no deviation");
});
test("frequency modulation: the deviation, and no depth", () => {
  const p = O.plan(1e6, 1e3), w = 2 * Math.PI, m = O.analyse(...record(p, x => Math.sin(w * 1e6 * x + 5 * Math.sin(w * 1e3 * x))), p, 1e3);
  near(m.dev, 5000, 100, "deviation"); assert.ok(m.depth < 1, `depth ${m.depth}`);
});
test("growing, dying, at rest, and a level that only drifts", () => {
  const p = O.plan(1e5, 0), w = 2 * Math.PI * 1e5, st = f => O.analyse(...record(p, f), p, 0).state;
  assert.equal(st(x => 1e-3 * Math.exp(3e3 * x) * Math.sin(w * x)), "growing");
  assert.equal(st(x => 5 * Math.exp(-3e3 * x) * Math.sin(w * x)), "dying");
  assert.equal(st(() => 4.8), "none");
  assert.equal(st(x => 4 + 100 * x), "none");
  assert.equal(st(x => 1e-6 * Math.sin(w * x)), "none");
});
test("a slow timer runs from switch-on, a fast carrier over the audio only when it fits", () => {
  assert.deepEqual([O.plan(2, 0).start, O.plan(1e5, 0).start], ["zero", "kick"]);
  assert.ok(O.plan(2, 0).stop >= 10, "ten cycles and more");
  assert.equal(O.plan(1e8, 1e3).mod, false);
  const sq = O.plan(100, 0), m = O.analyse(...record(sq, x => (x * 100 % 1 < 0.7 ? 5 : 0)), sq, 0);
  assert.equal(m.state, "steady"); near(m.f, 100, 0.5, "a square wave's frequency"); near(m.pp, 5, 0.01, "its level");
});
