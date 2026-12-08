/**
 * Radio receiver ICs (R3c part 2b): the TA7642 AM receiver against its data sheet (Toshiba TA7642: 0.2 mA,
 * 3 mV of audio at 600 µV of 30 % AM, 15 mV at 10 mV, the AGC holding the level).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, LIB = globalThis.CadLib.LIB;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

function rig() {
  const ids = new Map([["0", 0]]), els = [];
  const n = k => { if (!ids.has(k)) ids.set(k, ids.size); return ids.get(k); };
  const api = {
    R: (id, a, b, r) => { els.push({ id, kind: "R", nodes: [n(a), n(b)], r }); return api; },
    C: (id, a, b, c) => { els.push({ id, kind: "C", nodes: [n(a), n(b)], c }); return api; },
    V: (id, a, b, v) => { els.push({ id, kind: "V", nodes: [n(a), n(b)], v }); return api; },
    sine: (id, a, b, amp, freq) => { els.push({ id, kind: "VSRC", nodes: [n(a), n(b)], wave: "sine", amp, freq, offset: 0 }); return api; },
    part: (id, type, params, pins) => { LIB[type].build({ id, type, params: Object.assign({}, LIB[type].defaults, params) }, pin => n(pins[pin]), () => n("#" + id + ids.size), els); return api; },
    n, nl: () => ({ nodeCount: ids.size, elements: els })
  };
  return api;
}
function fund(r, node, f, t0, t1) {
  const t = r.t, v = r.nodes[node], n = 8000; let re = 0, im = 0, i = 1;
  for (let k = 0; k < n; k++) { const x = t0 + (t1 - t0) * k / n; while (i < t.length - 1 && t[i] < x) i++; const y = v[i - 1] + (v[i] - v[i - 1]) * (x - t[i - 1]) / (t[i] - t[i - 1]); re += y * Math.cos(2 * Math.PI * f * x); im += y * Math.sin(2 * Math.PI * f * x); }
  return 2 * Math.hypot(re, im) / n;
}

// the sheet's test circuit: 1.5 V through 1 kΩ to pin 3, a 500 kHz carrier with 30 % AM at 2 kHz (carrier and two
// sidebands) into pin 2 through 100 nF, pin 2 biased from pin 3 through 100 kΩ with 10 nF to ground
function am(rms) {
  const A = rms * Math.SQRT2, fc = 500e3, fm = 2e3, m = 0.3;
  const r = rig().V("vs", "bat", "0", 1.5).R("rl", "bat", "out", 1000).C("cb", "bat", "0", 100e-6)
    .sine("s1", "s", "a1", A, fc).sine("s2", "a1", "a2", A * m / 2, fc - fm).sine("s3", "a2", "0", A * m / 2, fc + fm)
    .C("ck", "s", "in", 100e-9).R("rbias", "out", "bb", 100e3).C("cbb", "bb", "0", 10e-9).R("rbb", "bb", "in", 1e3)
    .part("U", "ta7642", {}, { IN: "in", OUT: "out", GND: "0" });
  const res = E.transient(r.nl(), { tStop: 12e-3, maxStep: 1 / fc / 20 });
  assert.ok(res.ok, res.error);
  const vo = res.nodes[r.n("out")], dc = vo[vo.length - 1];
  return { dc, audio: fund(res, r.n("out"), fm, 8e-3, 12e-3) / Math.SQRT2 };
}

test("TA7642: bias, detected audio at 600 µV and 10 mV, AGC", () => {
  const lo = am(600e-6), hi = am(10e-3);
  // 0.2 mA through 1 kΩ from 1.5 V: about 1.3 V on pin 3
  near(lo.dc, 1.3, 0.05, "pin 3 DC");
  near(lo.audio * 1e3, 3, 0.6, "audio at 600 µV (mV rms)");
  near(hi.audio * 1e3, 15, 3, "audio at 10 mV (mV rms)");
  // 24.4 dB more input gives about 14 dB more audio: the AGC at work
  const ratio = hi.audio / lo.audio;
  assert.ok(ratio > 3.5 && ratio < 8, `AGC compression ${ratio}`);
  // nothing in: no audio, the same bias
  const none = am(0);
  assert.ok(none.audio < 1e-5, `no signal ${none.audio}`);
});
