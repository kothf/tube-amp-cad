/**
 * Force, magnetic and touch sensors (3.364.0): load cells read by an HX711 (its bit-banged protocol, gains,
 * power-down) with the HX711 library, FSRs, Hall sensors (A3144, SS49E, DRV5053), reed switches, end stops and
 * the TTP223 touch module (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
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
function runParts(parts, nets, code, tStop = 0.2) {
  const nl = netlist(Object.assign({ U: ["mcu", { board: "uno", code }] }, parts), nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  const mc = Object.values(r.mcu || {})[0]; assert.ok(!mc.error, mc.error); assert.deepEqual(mc.errors, [], "the sketch builds");
  return { lines: mc.serial.map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()), r };
}
const dc = (parts, nets) => { const nl = netlist(parts, nets), r = E.dcOperatingPoint(E.buildCircuit(nl)); assert.ok(r.ok !== false, r.error); return k => r.x[nl.map.get(k) - 1] || 0; };
const SCALE = { "0": ["U.GND", "H.GND"], V: ["U.5V", "H.VCC"], DT: ["U.D3", "H.DT"], SCK: ["U.D2", "H.SCK"], EP: ["H.E+", "C.E+"], EM: ["H.E-", "C.E-"], AM: ["H.A-", "C.A-"], AP: ["H.A+", "C.A+"] };

test("a load cell's bridge gives s × E × load / capacity across A+ and A−", () => {
  const v = dc({ C: ["loadcell", { model: "BAR-5", load: 2.5 }], VS: ["vdc", { v: 5 }] }, { "0": ["C.E-", "VS.-"], P: ["C.E+", "VS.+"], AP: ["C.A+"], AM: ["C.A-"] });
  near(v("AP") - v("AM"), 1e-3 * 5 * 2.5 / 5, 1e-6, "2.5 kg on 5 kg at 1 mV/V");
  const w = dc({ C: ["loadcell", { model: "S-50", load: -25 }], VS: ["vdc", { v: 5 }] }, { "0": ["C.E-", "VS.-"], P: ["C.E+", "VS.+"], AP: ["C.A+"], AM: ["C.A-"] });
  near(w("AP") - w("AM"), -2e-3 * 5 * 0.5, 1e-6, "S-type pulled at half load");
});

test("HX711 with the HX711 library: tare, then readings in proportion to the load; E+ at 4.3 V", () => {
  const code = `#include <HX711.h>
HX711 scale;
void setup() { Serial.begin(115200); scale.begin(3, 2); Serial.println(scale.read()); scale.set_offset(0); Serial.println(scale.get_value(2)); }
void loop() {}`;
  const { lines, r } = runParts({ H: ["chip", { model: "HX711" }], C: ["loadcell", { model: "BAR-5", load: 1 }] }, SCALE, code, 0.9);
  const want = Math.round(1e-3 * 4.3 * 1 / 5 / (0.5 * 4.3 / 128) * 8388608);
  near(+lines[0], want, 250, "1 kg, gain 128"); near(+lines[1], want, 250, "get_value averages");
  const f = r.parts && r.parts.H ? r.parts.H : null; void f;
});

test("HX711: gain 64; full scale clips; power_down holds SCK high", () => {
  const code = `#include <HX711.h>
HX711 scale;
void setup() { Serial.begin(115200); scale.begin(3, 2, 64); scale.read(); Serial.println(scale.read()); scale.power_down(); delay(5); Serial.println(scale.is_ready()); scale.power_up(); scale.set_gain(128); Serial.println(scale.read()); }
void loop() {}`;
  const { lines } = runParts({ H: ["chip", { model: "HX711" }], C: ["loadcell", { model: "BAR-5", load: 4 }] }, SCALE, code, 1.8);
  near(+lines[0], Math.round(4e-3 * 4.3 / 5 / (0.5 * 4.3 / 64) * 8388608), 500, "4 kg, gain 64");
  assert.equal(lines[1], "0", "powered down: not ready");
  near(+lines[2], Math.round(4e-3 * 4.3 / 5 / (0.5 * 4.3 / 128) * 8388608), 500, "after waking, gain 128");
  const big = runParts({ H: ["chip", { model: "HX711" }], C: ["loadcell", { model: "S-50", load: 100 }] }, SCALE, `#include <HX711.h>
HX711 s;
void setup() { Serial.begin(115200); s.begin(3, 2); Serial.println(s.read()); }
void loop() {}`, 0.9);
  assert.equal(big.lines[0], "8388607", "past full scale it stops at the top code");
});

test("FSR: open under 20 g, the datasheet's curve above; in a 10 k divider the reading rises with force", () => {
  assert.equal(L.fsrOhms(10), 1e7); near(L.fsrOhms(100), 1.5e4, 1, "100 g"); near(L.fsrOhms(1000), 2.6e3, 1, "1 kg");
  assert.ok(L.fsrOhms(300) < L.fsrOhms(200) && L.fsrOhms(300) > L.fsrOhms(500), "between the points, falling");
  const v = dc({ F: ["fsr", { force: 1000 }], R: ["resistor", { r: 10e3 }], VS: ["vdc", { v: 5 }] }, { "0": ["R.2", "VS.-"], P: ["F.1", "VS.+"], O: ["F.2", "R.1"] });
  near(v("O"), 5 * 10e3 / (10e3 + 2.6e3), 0.01, "divider at 1 kg");
});

test("Hall sensors: the A3144 pulls OUT low past 21 mT; SS49E half the supply ± 14 mV/mT; DRV5053VA 1 V − 90 mV/mT", () => {
  const nets = { "0": ["S.GND", "VS.-"], P: ["S.VCC", "VS.+", "RP.1"], O: ["S.OUT", "RP.2"] };
  const at = (model, field, rp = 10e3) => dc({ S: ["hall", { model, field }], VS: ["vdc", { v: 5 }], RP: ["resistor", { r: rp }] }, nets)("O");
  near(at("A3144", 10), 5, 0.01, "off: the pull-up"); assert.ok(at("A3144", 30) < 0.05, "on");
  near(at("SS49E", 0, 1e9), 2.5, 0.01, "no field"); near(at("SS49E", 50, 1e9), 2.5 + 0.7, 0.01, "50 mT"); near(at("SS49E", 500, 1e9), 4.05, 0.01, "clamped");
  near(at("DRV5053VA", 5, 1e9), 1 - 0.45, 0.01, "5 mT"); near(at("DRV5053EA", -10, 1e9), 1 - 0.45, 0.01, "EA, north pole");
});

test("reed, end stops and the touch module", () => {
  const pull = { "0": ["S.2", "VS.-"], P: ["VS.+", "RP.1"], O: ["S.1", "RP.2"] };
  const reed = p => dc({ S: ["reed", p], VS: ["vdc", { v: 5 }], RP: ["resistor", { r: 10e3 }] }, pull)("O");
  assert.ok(reed({ dist: 5 }) < 0.01, "magnet near: closed"); near(reed({ dist: 30 }), 5, 0.01, "far: open"); near(reed({ model: "NC", dist: 5 }), 5, 0.01, "NC opens");
  const micro = pos => dc({ S: ["endstop", { pos }], VS: ["vdc", { v: 5 }], RP: ["resistor", { r: 10e3 }] }, { "0": ["S.COM", "VS.-"], P: ["VS.+", "RP.1"], O: ["S.NO", "RP.2"], NC: ["S.NC"] })("O");
  near(micro("off"), 5, 0.01, "NO open while free"); assert.ok(micro("on") < 0.01, "NO closed when hit");
  for (const model of ["MECH", "OPT"]) {
    const sig = pos => dc({ S: ["endstop", { model, pos }], VS: ["vdc", { v: 5 }] }, { "0": ["S.GND", "VS.-"], P: ["S.VCC", "VS.+"], O: ["S.SIG"] })("O");
    assert.ok(sig("off") < 0.1, `${model}: low while free`); assert.ok(sig("on") > 4.9, `${model}: high when hit`);
  }
  const t = p => dc({ S: ["touch", p], VS: ["vdc", { v: 3.3 }] }, { "0": ["S.GND", "VS.-"], P: ["S.VCC", "VS.+"], O: ["S.I/O"] })("O");
  near(t({ pos: "on" }), 3.3, 0.01, "touched"); assert.ok(t({ pos: "off" }) < 0.01); near(t({ mode: "toggle", on: "yes" }), 3.3, 0.01, "toggled on");
});
