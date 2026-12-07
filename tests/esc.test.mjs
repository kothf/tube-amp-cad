/**
 * Hobby brushless ESC (cad-components.js "esc", ESCS; the model in sim-chips.js: the DRV10983 model with opt.esc):
 * arming on zero throttle, the throttle from the servo pulse, signal loss, the BEC, the pins and the board (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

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
// a servo pulse train as PWL: [until, width] stretches at 50 Hz (width 0: no pulses)
function servoPwl(plan, per = 0.02) {
  const pts = ["0 0"]; let t = 0;
  plan.forEach(([until, w]) => { for (; t + per <= until + 1e-9; t += per) if (w > 0) pts.push(`${(t + 1e-4).toFixed(6)} 0`, `${(t + 1e-4 + 1e-6).toFixed(6)} 5`, `${(t + 1e-4 + w).toFixed(6)} 5`, `${(t + 1e-4 + w + 1e-6).toFixed(6)} 0`); });
  return pts.join(", ");
}
function run({ model = "ESC-30A", motor = "GBM2804H-100T", vb = 11.1, plan, tStop, bec = 0 }) {
  const parts = { VB: ["vdc", { v: vb }], SG: ["siggen", { wave: "pwl", pwl: servoPwl(plan), rs: 50 }], X: ["esc", { model, motor }], M: ["bldc", { model: motor }] };
  if (bec) parts.RL = ["resistor", { r: bec }];
  const nets = { "0": ["VB.-", "SG.-", "X.BAT-", "X.GND"], P: ["VB.+", "X.BAT+"], S: ["SG.+", "X.SIG"], A: ["X.A", "M.U"], Bp: ["X.B", "M.V"], C: ["X.C", "M.W"] };
  if (bec) { nets.BEC = ["X.+5V", "RL.1"]; nets["0"].push("RL.2"); }
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  r.end = name => { const y = r.nodes[nl.map.get(name)]; return y[y.length - 1]; };
  r.D = r.disp.X.final; r.warn = (r.disp.X.warnings || []).join(" // ");
  return r;
}

test("ESC: pins, footprint (header on wires), BOM and the opto model without BEC", () => {
  const c = { type: "esc", params: Object.assign({}, L.LIB.esc.defaults) };
  assert.deepEqual(L.LIB.esc.pins(c).map(p => p.id), ["SIG", "+5V", "GND", "BAT+", "BAT-", "A", "B", "C"]);
  const o = { type: "esc", params: { model: "ESC-40A-OPTO", motor: "A2212-1000KV" } };
  assert.deepEqual(L.LIB.esc.pins(o).map(p => p.id), ["SIG", "GND", "BAT+", "BAT-", "A", "B", "C"]);
  assert.ok(/no BEC/.test(L.LIB.esc.info(o)));
  const bb = L.LIB.esc.bbox(c); L.LIB.esc.pins(c).forEach(p => assert.ok(p.x >= bb[0] && p.x <= bb[2] && p.y >= bb[1] && p.y <= bb[3], p.id));
});

test("ESC: throttle without arming first does nothing; after 0.3 s at 1 ms it runs the motor", () => {
  const r1 = run({ plan: [[0.6, 1.4e-3]], tStop: 0.6 });
  assert.equal(r1.D.armed, false); assert.equal(r1.D.on, false);
  assert.ok(/not armed/.test(r1.D.why), r1.D.why);
  const r2 = run({ plan: [[0.4, 1.0e-3], [1.6, 1.4e-3]], tStop: 1.6 });
  assert.equal(r2.D.armed, true);
  assert.equal(r2.D.phase, "closed", r2.D.why + " " + r2.warn);
  assert.ok(Math.abs(r2.D.throttle - 0.425) < 0.02, `throttle ${r2.D.throttle}`);
  assert.ok(Math.abs(r2.D.pw - 1.4e-3) < 2e-5, `pulse ${r2.D.pw}`);
  // the speed follows the drive: U over Kt (less the drop in the windings)
  const m = L.BLDCS["GBM2804H-100T"], kt = m.kt * 2 * Math.PI / m.pp, fe = Math.abs(r2.D.f);
  assert.ok(fe > 0.6 * r2.D.U / kt && fe < 1.05 * r2.D.U / kt, `f ${fe} Hz vs U/Kt ${r2.D.U / kt}`);
});

test("ESC: more throttle, more speed; the signal lost stops it and disarms", () => {
  const lo = run({ plan: [[0.4, 1.0e-3], [1.4, 1.3e-3]], tStop: 1.4 }), hi = run({ plan: [[0.4, 1.0e-3], [1.4, 1.6e-3]], tStop: 1.4 });
  assert.ok(Math.abs(hi.D.f) > 1.5 * Math.abs(lo.D.f), `${lo.D.f} → ${hi.D.f}`);
  const r = run({ plan: [[0.4, 1.0e-3], [1.2, 1.4e-3], [1.6, 0]], tStop: 1.6 });
  assert.equal(r.D.armed, false); assert.equal(r.D.on, false);
  assert.ok(/no throttle signal/.test(r.D.why), r.D.why);
});

test("ESC: the BEC holds 5 V under a 1 A load; an over-voltage battery warns", () => {
  const r = run({ plan: [[0.2, 1.0e-3]], tStop: 0.2, bec: 5 });
  assert.ok(Math.abs(r.end("BEC") - 5) < 0.3, `BEC ${r.end("BEC")}`);
  const o = run({ model: "ESC-12A", vb: 16.8, plan: [[0.1, 1.0e-3]], tStop: 0.1 });
  assert.ok(/over its 12.6 V rating/.test(o.warn), o.warn);
});

test("ESC: an A2212 outrunner on 3S spins up to thousands of turns a minute", () => {
  const r = run({ motor: "A2212-1000KV", plan: [[0.4, 1.0e-3], [1.2, 1.3e-3]], tStop: 1.2 });
  assert.equal(r.D.phase, "closed", r.D.why + " " + r.warn);
  const rpm = Math.abs(r.D.f) * 60 / 7;
  assert.ok(rpm > 1500 && rpm < 4000, `rpm ${rpm}`);
});
