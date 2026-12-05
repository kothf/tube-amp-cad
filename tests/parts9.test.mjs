/**
 * The parts of 3.340.0, each against its datasheet: the TIP142 / TIP147 and TIP122 / TIP127 Darlingtons, the
 * LT1083 7.5 A regulator, Amphenol's CL-series inrush limiters and the NE-51 neons (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "cad-components.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${msg}: got ${a}, expected ${b} ±${tol * 100}%`);
function run(parts, what) {
  let n = 0;
  parts.forEach(p => Object.values(p.pins).forEach(v => { n = Math.max(n, v); }));
  const els = [];
  parts.forEach((p, i) => L.LIB[p.type].build({ id: p.id || "p" + i, type: p.type, label: "", params: Object.assign({}, L.LIB[p.type].defaults, p.params) }, k => (p.pins[k] !== undefined ? p.pins[k] : ++n), () => ++n, els));
  const r = E.simulate({ nodeCount: n + 1, elements: els }, { budgetMs: 20000 });
  assert.ok(r.ok, `${what}: ${r.error}`);
  return r;
}
const R = (r, a, b) => ({ type: "resistor", params: { r }, pins: { 1: a, 2: b } });
const V = (v, a) => ({ type: "vdc", params: { v }, pins: { "+": a, "-": 0 } });

test("Darlingtons: hFE twice the sheet's 1000 minimum at its test point, VBE inside the sheet's maximum at full current", () => {
  for (const [k, ic, vce, vbeMax, imax] of [["TIP142", 5, 4, 3, 10], ["TIP147", 5, 4, 3, 10], ["TIP122", 3, 3, 2.5, 5], ["TIP127", 3, 3, 2.5, 5]]) {
    const m = L.BJTS[k], type = m.pol > 0 ? "npn" : "pnp";
    const at = vb => { const r = run([V(m.pol * vce, 1), V(m.pol * vb, 2), { id: "Q", type, params: { model: k }, pins: { C: 1, B: 2, E: 0 } }], k); return r.dc.devices.Q.main; };
    const vbeFor = i => { let lo = 0, hi = 4; for (let j = 0; j < 40; j++) { const v = (lo + hi) / 2; if (Math.abs(at(v).ic) < i) lo = v; else hi = v; } return lo; };
    const q = at(vbeFor(ic));
    near(Math.abs(q.ic / q.ib), 2000, 0.03, `${k} hFE at ${ic} A`);
    const v = vbeFor(imax);
    assert.ok(v > 1.3 && v < vbeMax, `${k} VBE ${v} V at ${imax} A (max ${vbeMax} V)`);
  }
});

test("LT1083: 5 V set by 120 Ω / 360 Ω holds to 7 A, and drops out about 1.3 V at 7.5 A", () => {
  const vo = 1.25 * (1 + 360 / 120) + 55e-6 * 360;
  let r = run([V(8, 1), { type: "reg", params: { model: "LT1083" }, pins: { I: 1, O: 2, A: 3 } }, R(120, 2, 3), R(360, 3, 0), R(vo / 7, 2, 0)], "LT1083");
  near(r.dc.nodes[2], vo, 0.02, "LT1083 at 7 A");
  r = run([V(5, 1), { type: "reg", params: { model: "LT1083" }, pins: { I: 1, O: 2, A: 3 } }, R(120, 2, 3), R(360, 3, 0), R(3.7 / 7.5, 2, 0)], "LT1083 dropout");
  const d = 5 - r.dc.nodes[2]; assert.ok(d > 1.1 && d < 1.5, `LT1083 dropout ${d} V at ${r.dc.nodes[2] / (3.7 / 7.5)} A`);
});

test("CL inrush limiters: the makers' resistance under load at 50 % and 100 % of the largest current", () => {
  for (const [k, r50, r100] of [["CL-60", 0.44, 0.18], ["CL-70", 0.65, 0.27], ["CL-80", 1.2, 0.49], ["CL-90", 3.04, 1.18]]) {
    const m = L.NTCS[k], law = L.ntcLaw(m), at = i => Math.min(law.r25, law.k * Math.pow(i, -law.n));
    near(at(m.imax), r100, 0.01, `${k} at ${m.imax} A`);
    near(at(m.imax / 2), r50, 0.01, `${k} at ${m.imax / 2} A`);
  }
});

test("NE-51 neons: dark below the strike voltage; on the board wired to a panel holder", () => {
  for (const k of ["NE-51", "NE-51H"]) {
    const m = L.NEONS[k];
    const off = run([V(m.vs * 0.9, 1), R(m.rser, 1, 2), { id: "N", type: "neon", params: { model: k }, pins: { A: 2, K: 0 } }], k);
    assert.ok(Math.abs(off.dc.nodes[1] - off.dc.nodes[2]) / m.rser < m.iext, `${k} dark below ${m.vs} V`);
    const nl = { names: {}, volts: {}, parts: [{ id: "N", type: "neon", label: "HL1", params: { model: k }, pins: [{ id: "A", net: 1 }, { id: "K", net: 2 }] }] };
    const board = B.newBoard(); B.sync(board, nl);
    assert.deepEqual(B.model(board, nl).parts[0].options, ["WIRE-2"], `${k}: a bayonet lamp is wired`);
  }
});
