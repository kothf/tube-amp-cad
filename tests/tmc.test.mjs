/**
 * TMC2208 and TMC2209 stepper driver modules (cad-components.js "stepdrv", models TMC2208/TMC2209; the translator in
 * sim-chips.js stepdrv()): their standalone microstep tables, the current set by the limit or by a voltage on VREF,
 * the current reduction at standstill (PDN_UART low), EN, DIAG and INDEX, the footprint (node --test).
 * Values: Trinamic/ADI TMC220X datasheet Rev 1.14, TMC2209 Rev 1.09; Watterott SilentStepStick v2 pinout.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f })
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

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
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error); assert.deepEqual(m.errors, []); });
  r.M = r.disp.M.final; r.D = r.disp.D.final; r.warn = k => r.disp[k].warnings.join(" // ");
  r.end = name => { const y = r.nodes[nl.map.get(name)]; return y[y.length - 1]; };
  return r;
}
// an UNO, a TMC module on 24 V (EN to ground) and a NEMA 17
const tmc = (code, t, o = {}) => run({ U: ["mcu", { board: "uno", code }], VS: ["vdc", { v: o.vs || 24 }], D: ["stepdrv", Object.assign({ model: "TMC2209", ilim: 1 }, o.drv)], M: ["stepper", { model: "17HS4401" }], ...(o.parts || {}) },
  Object.assign({ "0": ["VS.-", "D.GNDM", "D.GND", "U.GND", "D.EN"], VM: ["VS.+", "D.VMOT"], V5: ["U.5V", "D.VDD"], ST: ["U.D3", "D.STEP"], DI: ["U.D2", "D.DIR"],
    A1: ["D.1A", "M.A+"], A2: ["D.1B", "M.A-"], B1: ["D.2A", "M.B+"], B2: ["D.2B", "M.B-"] }, o.nets), t);
const pulses = (n, us, dir = "HIGH") => `void setup() { pinMode(3, OUTPUT); pinMode(2, OUTPUT); digitalWrite(2, ${dir}); for (int i = 0; i < ${n}; i++) { digitalWrite(3, HIGH); delayMicroseconds(${us}); digitalWrite(3, LOW); delayMicroseconds(${us}); } }\nvoid loop() {}`;

test("TMC2209 standalone microsteps: 1/8 open, 1/32 on MS1, 1/64 on MS2, 1/16 on both", () => {
  const e = tmc(pulses(800, 150), 0.3);
  assert.equal(e.D.mode, 8); near(e.M.steps, 100, 1e-6, "800 eighths"); assert.equal(e.M.lost, 0); near(e.M.peak, 1, 6e-3, "one coil at the whole limit on the way");
  assert.equal(e.warn("D"), "");
  const t32 = tmc(pulses(1600, 40), 0.2, { nets: { V5: ["U.5V", "D.VDD", "D.MS1"] } });
  assert.equal(t32.D.mode, 32); near(t32.M.steps, 50, 1e-6, "1600 thirty-seconds");
  const t64 = tmc(pulses(640, 40, "LOW"), 0.1, { nets: { V5: ["U.5V", "D.VDD", "D.MS2"] } });
  assert.equal(t64.D.mode, 64); near(t64.M.steps, -10, 1e-6, "640 sixty-fourths back");
  const t16 = tmc(pulses(160, 60), 0.1, { nets: { V5: ["U.5V", "D.VDD", "D.MS1", "D.MS2"] } });
  assert.equal(t16.D.mode, 16); near(t16.M.steps, 10, 1e-6, "160 sixteenths");
});

test("TMC2208: the same pins mean 1/2 and 1/4 (no SPREAD pin); PDN_UART sits where the TMC2209 has SPREAD", () => {
  const h = tmc(pulses(200, 500), 0.3, { drv: { model: "TMC2208" }, nets: { V5: ["U.5V", "D.VDD", "D.MS1"] } });
  assert.equal(h.D.mode, 2); near(h.M.steps, 100, 1e-6, "200 halves");
  const q = tmc(pulses(400, 250), 0.3, { drv: { model: "TMC2208" }, nets: { V5: ["U.5V", "D.VDD", "D.MS2"] } });
  assert.equal(q.D.mode, 4); near(q.M.steps, 100, 1e-6, "400 quarters");
  const p = L.LIB.stepdrv.pins({ params: { model: "TMC2208" } }), p9 = L.LIB.stepdrv.pins({ params: { model: "TMC2209" } });
  assert.equal(p.find(x => x.id === "MS3").t, "PDN"); assert.equal(p9.find(x => x.id === "MS3").t, "SPREAD"); assert.equal(p9.find(x => x.id === "RST").t, "PDN");
  assert.equal(p9.find(x => x.id === "VDD").t, "VIO"); assert.deepEqual(p9.filter(x => x.y === -100).map(x => x.id), ["DIAG", "VREF", "INDEX"]);
});

test("standstill: PDN_UART low lets the current fall to IHOLD 16/31 after about half a second; high keeps it", () => {
  // 8 eighths: back at a full step, both coils at 71 % of the limit
  const low = tmc(pulses(8, 500), 1.2);
  near(low.D.scale, 17 / 32, 1e-6, "IHOLD + 1 of 32"); near(low.M.cur, 0.7071 * 17 / 32, 4e-3, "the held coils' current");
  const early = tmc(pulses(8, 500), 0.4);
  near(early.D.scale, 1, 1e-9, "not yet: 2^20 clocks and TPOWERDOWN = 0.53 s");
  const high = tmc(pulses(8, 500), 1.2, { nets: { V5: ["U.5V", "D.VDD", "D.RST"] } });
  near(high.D.scale, 1, 1e-9, "PDN_UART high"); near(high.M.cur, 0.7071, 4e-3, "full current at standstill");
});

test("VREF sets the current when it is driven: 1 A a volt on the TMC2209, 0.93 A on the TMC2208, flat above 2.5 V", () => {
  const nets = { RF: ["R.+", "D.VREF"], "0": ["VS.-", "D.GNDM", "D.GND", "U.GND", "D.EN", "R.-"] };
  const a = tmc(pulses(4, 500), 0.2, { parts: { R: ["vdc", { v: 1.2 }] }, nets });
  near(a.D.ilim, 1.2, 2e-3, "1.2 V on VREF"); near(a.M.peak, 1.2, 0.01, "seen by the motor");
  const b = tmc(pulses(4, 500), 0.2, { drv: { model: "TMC2208" }, parts: { R: ["vdc", { v: 1.2 }] }, nets });
  near(b.D.ilim, 1.2 / 1.077, 3e-3, "TMC2208 (30 mΩ in its formula)");
  const c = tmc(pulses(4, 500), 0.2, { parts: { R: ["vdc", { v: 4 }] }, nets });
  near(c.D.ilim, 2.5, 1e-6, "full scale above 2.5 V");
  // left to the trimmer: the limit set in the inspector shows on the pin
  const d = tmc(pulses(4, 500), 0.2, { drv: { ilim: 0.8 }, nets: { RV: ["D.VREF"] } });
  near(d.end("RV"), 0.8, 0.01, "the trimmer's 0.8 V"); near(d.D.ilim, 0.8, 0.01, "and its current");
});

test("EN high lets the motor go; left open it is said; INDEX pulses every 4 full steps", () => {
  const en = tmc(pulses(50, 500), 0.2, { nets: { "0": ["VS.-", "D.GNDM", "D.GND", "U.GND"], V5: ["U.5V", "D.VDD", "D.EN"] } });
  assert.match(en.D.why, /EN is high/); assert.ok(!en.D.active && !en.M.driven);
  const open = tmc(pulses(8, 500), 0.1, { nets: { "0": ["VS.-", "D.GNDM", "D.GND", "U.GND"] } });
  assert.match(open.warn("D"), /EN is left open: the module has no pull resistor/); assert.ok(open.D.active, "read as low");
  // 1/8: 32 eighths a turn of the sine; 4 back from 45°: at 0, INDEX high
  const ix = tmc(pulses(4, 500, "LOW"), 0.1, { nets: { IX: ["D.INDEX"] } });
  assert.equal(ix.D.idx, 0); near(ix.end("IX"), 5, 0.05, "INDEX high at coil B's zero");
  const no = tmc(pulses(6, 500, "LOW"), 0.1, { nets: { IX: ["D.INDEX"] } });
  near(no.end("IX"), 0, 0.05, "low elsewhere");
});

test("footprints and the bill of materials", () => {
  const f = B.footprint("STEPDRV-19"); assert.equal(f.pads.length, 19);
  const ids = L.LIB.stepdrv.pins({ params: { model: "TMC2209" } }).map(p => p.id);
  assert.deepEqual(ids.filter(id => !f.pads.some(p => p.name === id)), [], "every pin has its pad");
  const opts = B.footprintOptions ? B.footprintOptions({ type: "stepdrv", params: { model: "TMC2208" } }) : null;
  if (opts) assert.equal(opts[0], "STEPDRV-19");
});

test("a short on an output: the bridges switch off, DIAG goes high until EN is cycled", () => {
  const r = tmc(pulses(8, 500), 0.05, { parts: { RX: ["resistor", { r: 0.01 }] }, nets: { A1: ["D.1A", "M.A+", "RX.1"], "0": ["VS.-", "D.GNDM", "D.GND", "U.GND", "D.EN", "RX.2"], DG: ["D.DIAG"] } });
  assert.ok(r.D.err && !r.D.active, "off"); assert.match(r.D.why, /short on an output/); near(r.end("DG"), 5, 0.05, "DIAG high");
  const ok = tmc(pulses(8, 500), 0.05, { nets: { DG: ["D.DIAG"] } });
  near(ok.end("DG"), 0, 0.05, "DIAG low when all is well");
});
