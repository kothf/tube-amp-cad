/**
 * ACS712 Hall current sensor (cad-components.js "acs712"): the output against the data sheet's law (half the
 * supply plus the sensitivity times the current, ratiometric, limited inside the rails), its isolated current
 * path, the filter's bandwidth, and sketches that read it: DC, both directions, AC rms (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`);

// parts { key: [type, params] }, nets { name: ["key.pin", …] } ("0" is ground)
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
function run(parts, nets, tStop, opts) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop }, opts));
  assert.ok(r.ok, r.error);
  r.v = name => r.nodes[nl.map.get(name)];
  r.end = name => { const y = r.v(name); return y[y.length - 1]; };
  r.lines = Object.values(r.mcu || {}).map(m => m.serial.map(x => x.s).join("").trim().split(/\r?\n/))[0] || [];
  return r;
}
// a supply VL (volts, negative: turned round) drives RL through the sensor; the sensor on its own 5 V
const bench = (model, vl, rl, extra, vcc) => run({ VL: ["vdc", { v: Math.abs(vl) }], RL: ["resistor", { r: rl }], VS: ["vdc", { v: vcc || 5 }], S: ["acs712", Object.assign({ model }, extra)] },
  { "0": [vl < 0 ? "VL.+" : "VL.-", "RL.2", "VS.-", "S.GND"], P: [vl < 0 ? "VL.-" : "VL.+", "S.IP+"], Q: ["S.IP-", "RL.1"], V5: ["VS.+", "S.VCC"], O: ["S.OUT"] }, 1e-3);

test("the output is half the supply plus the sensitivity times the current, for the three ranges", () => {
  near(bench("05B", 12, 6).end("O"), 2.5 + 0.185 * 2, 1e-3, "5 A part at 2 A");
  near(bench("05B", -12, 6).end("O"), 2.5 - 0.185 * 2, 1e-3, "5 A part at −2 A");
  near(bench("20A", 12, 1).end("O"), 2.5 + 0.100 * 12 / 1.0012, 1e-3, "20 A part at 12 A");
  near(bench("30A", 12, 0.5).end("O"), 2.5 + 0.066 * 12 / 0.5012, 1e-3, "30 A part at 24 A");
  near(bench("05B", 12, 1e6).end("O"), 2.5, 1e-4, "no current: the middle");
});

test("ratiometric, a zero error, and the limit inside the rails", () => {
  near(bench("05B", 12, 6, {}, 4.5).end("O"), 2.25 + 0.185 * 2 * 0.9, 1e-3, "at 4.5 V the middle and the sensitivity are both 0.9 of theirs");
  near(bench("05B", 12, 1e6, { zero: 25 }).end("O"), 2.525, 1e-4, "25 mV zero error");
  near(bench("05B", 12, 1).end("O"), 4.7, 1e-3, "12 A through the 5 A part: stopped 0.3 V under the supply");
  near(bench("05B", -12, 1).end("O"), 0.3, 1e-3, "and 0.3 V over ground the other way");
});

test("the current path is 1.2 mΩ and takes nothing from the measured circuit", () => {
  const r = bench("20A", 12, 1);
  near(r.end("P") - r.end("Q"), 12 / 1.0012 * 1.2e-3, 2e-5, "voltage across IP+ and IP−");
  near(r.end("Q"), 12 / 1.0012, 1e-3, "the load keeps its voltage");
  // the measured circuit floats 300 V over the sensor's ground: the output does not notice
  const f = run({ VL: ["vdc", { v: 12 }], RL: ["resistor", { r: 6 }], HV: ["vdc", { v: 300 }], VS: ["vdc", { v: 5 }], S: ["acs712", {}] },
    { "0": ["HV.-", "VS.-", "S.GND"], H: ["HV.+", "VL.-", "RL.2"], P: ["VL.+", "S.IP+"], Q: ["S.IP-", "RL.1"], V5: ["VS.+", "S.VCC"], O: ["S.OUT"] }, 1e-3);
  near(f.end("O"), 2.87, 1e-3, "2 A at 300 V above ground");
  near(f.end("Q"), 312, 0.01, "the load's potential");
});

test("the filter capacitor sets how fast the output follows", () => {
  // 100 nF with 1.7 kΩ: 170 µs. A 2 A step through the 5 A part
  const step = cf => { const r = run({ VL: ["siggen", { wave: "pulse", vlo: 0, vhi: 12, td: 1e-3, tr: 1e-6, tf: 1e-6, pw: 1, per: 2, rs: 0 }], RL: ["resistor", { r: 6 }], VS: ["vdc", { v: 5 }], S: ["acs712", { cf }] },
    { "0": ["VL.-", "RL.2", "VS.-", "S.GND"], P: ["VL.+", "S.IP+"], Q: ["S.IP-", "RL.1"], V5: ["VS.+", "S.VCC"], O: ["S.OUT"] }, 3e-3, { maxStep: 5e-6 });
    const y = r.v("O"), at = t => { let i = 0; while (r.t[i] < t) i++; return y[i]; }; return at; };
  const slow = step(100e-9), fast = step(1e-9);
  near(slow(1e-3 + 170e-6) - 2.5, 0.37 * (1 - Math.exp(-1)), 0.01, "after one time constant: 63 %");
  near(slow(2.9e-3), 2.87, 2e-3, "settled");
  near(fast(1e-3 + 20e-6), 2.87, 2e-3, "with 1 nF it is there in 20 µs");
});

const SKETCH = (sens, extra) => `const float SENS = ${sens};\nfloat zero = 512.0;\nfloat readOut() { long sum = 0; for (int k = 0; k < 64; k++) sum += analogRead(A0); return sum / 64.0; }\nvoid setup() { Serial.begin(9600); ${extra || ""} }\nvoid loop() { float amps = (readOut() - zero) * 5.0 / 1024.0 / SENS; Serial.print(amps, 2); Serial.println(" A"); delay(20); }`;
const wired = (model, vl, rl, code, extra) => run({ U: ["mcu", { board: "uno", code }], VL: ["vdc", { v: Math.abs(vl) }], RL: ["resistor", { r: rl }], S: ["acs712", Object.assign({ model }, extra)] },
  { "0": [vl < 0 ? "VL.+" : "VL.-", "RL.2", "U.GND", "S.GND"], P: [vl < 0 ? "VL.-" : "VL.+", "S.IP+"], Q: ["S.IP-", "RL.1"], V5: ["U.5V", "S.VCC"], O: ["S.OUT", "U.A0"] }, 0.06);

test("a sketch on an UNO reads the current, both ways, within a step of the converter", () => {
  const amps = r => parseFloat(r.lines[r.lines.length - 1]);
  near(amps(wired("05B", 12, 6, SKETCH(0.185))), 2, 0.03, "2 A on the 5 A part");
  near(amps(wired("05B", -12, 4, SKETCH(0.185))), -3, 0.03, "−3 A");
  near(amps(wired("20A", 12, 1, SKETCH("0.100"))), 11.99, 0.06, "12 A on the 20 A part");
  near(amps(wired("30A", 24, 1, SKETCH(0.066))), 23.97, 0.09, "24 A on the 30 A part");
});

test("the shipped example reads 2 A", () => {
  const src = readFileSync(new URL("../cad-mcu.js", import.meta.url), "utf8"), m = /\{ id: "acs712", [^`]*`([^`]*)`/.exec(src);
  assert.ok(m, "the example is in cad-mcu.js");
  const code = m[1].replace("delay(500)", "delay(20)");
  const r = wired("05B", 12, 6, code);
  near(parseFloat(r.lines[r.lines.length - 1]), 2, 0.03, "the example's reading");
});

test("AC: the rms of a 50 Hz current from samples over whole periods", () => {
  const code = `const float SENS = 0.185;\nvoid setup() { Serial.begin(115200); }\nvoid loop() {\n  unsigned long t0 = micros(); double sum = 0; long n = 0;\n  while (micros() - t0 < 40000UL) { float a = (analogRead(A0) - 512) * 5.0 / 1024.0 / SENS; sum += a * a; n++; }\n  Serial.println(sqrt(sum / n), 2);\n}`;
  const r = run({ U: ["mcu", { board: "uno", code }], VL: ["siggen", { wave: "sine", amp: 12 * Math.SQRT2, freq: 50, rs: 0 }], RL: ["resistor", { r: 4 }], S: ["acs712", {}] },
    { "0": ["VL.-", "RL.2", "U.GND", "S.GND"], P: ["VL.+", "S.IP+"], Q: ["S.IP-", "RL.1"], V5: ["U.5V", "S.VCC"], O: ["S.OUT", "U.A0"] }, 0.09);
  assert.ok(r.lines.length >= 2, "two measurements in 90 ms");
  near(parseFloat(r.lines[1]), 3, 0.05, "3 A rms");
});

const uno = code => ["mcu", { board: "uno", code }];
const AC = { "0": ["VL.-", "RL.2", "U.GND", "S.GND"], P: ["VL.+", "S.IP+"], Q: ["S.IP-", "RL.1"], V5: ["U.5V", "S.VCC"], O: ["S.OUT", "U.A0"] };
const mains = { VL: ["siggen", { wave: "sine", amp: 12 * Math.SQRT2, freq: 50, rs: 0 }], RL: ["resistor", { r: 4 }], S: ["acs712", {}] };

test("Rob Tillaart's ACS712 library: DC with its midpoint of 511, AC three ways, the mains frequency", () => {
  const T = body => `#include "ACS712.h"\nACS712 ACS(A0, 5.0, 1023, 185);\nvoid setup() { Serial.begin(115200); Serial.println(ACS.getMidPoint()); }\nvoid loop() { ${body} }`;
  const dc = wired("05B", 12, 4, T("Serial.println(ACS.mA_DC(20), 1); delay(20);"));
  assert.equal(dc.lines[0], "511");
  // 2.9991 A is 3.0548 V: 625 of 1024; (625 − 511) × 5000 / 1023 / 0.185, as the real library reckons
  near(parseFloat(dc.lines[1]), (625 - 511) * 5000 / 1023 / 0.185, 1, "mA_DC");
  const ac = run(Object.assign({ U: uno(T('Serial.print(ACS.mA_AC()); Serial.print(" "); Serial.print(ACS.mA_AC_sampling(50, 2)); Serial.print(" "); Serial.print(ACS.mA_peak2peak()); Serial.print(" "); Serial.println(ACS.detectFrequency(40), 1);')) }, mains), AC, 0.45);
  const [a, s, pp, f] = ac.lines[1].split(" ").map(Number);
  near(a, 3000, 30, "mA_AC from the peaks"); near(s, 3000, 30, "mA_AC_sampling"); near(pp, 8485, 60, "peak to peak"); near(f, 50, 0.5, "detectFrequency");
});

test("rkoptev's ACS712 library: calibrate() takes the zero error out, DC and AC", () => {
  const code = `#include <ACS712.h>\nACS712 sensor(ACS712_05B, A0);\nvoid setup() { Serial.begin(9600); pinMode(7, OUTPUT); Serial.println(sensor.calibrate()); digitalWrite(7, HIGH); delay(5); }\nvoid loop() { Serial.println(sensor.getCurrentDC(), 2); delay(20); }`;
  // the load is switched on by pin 7 after the calibration through an IRF540
  const r = run({ U: uno(code), VL: ["vdc", { v: 12 }], RL: ["resistor", { r: 6 }], Q: ["nmos", { model: "IRF540" }], RG: ["resistor", { r: 100 }], S: ["acs712", { zero: 30 }] },
    { "0": ["VL.-", "Q.S", "U.GND", "S.GND"], P: ["VL.+", "S.IP+"], L: ["S.IP-", "RL.1"], D: ["RL.2", "Q.D"], G7: ["U.D7", "RG.1"], G: ["RG.2", "Q.G"], V5: ["U.5V", "S.VCC"], O: ["S.OUT", "U.A0"] }, 0.06);
  assert.equal(r.lines[0], "518");     // 2.53 V of 5 V
  near(parseFloat(r.lines[r.lines.length - 1]), 2, 0.05, "2 A with the 30 mV zero error calibrated out");
  const ac = run(Object.assign({ U: uno(`#include <ACS712.h>\nACS712 sensor(ACS712_05B, A0);\nvoid setup() { Serial.begin(9600); }\nvoid loop() { float I = sensor.getCurrentAC(); Serial.println(String("I = ") + I + " A"); }`) }, mains), AC, 0.07);
  near(parseFloat(ac.lines[1].split(" ")[2]), 3, 0.03, "getCurrentAC");
});

test("on the board, in the bill and in the rules check", () => {
  const fp = B.footprint("ACS712-MOD"); assert.ok(fp && fp.pads.length === 5, "the module's footprint");
  assert.deepEqual(fp.pads.map(p => p.name).sort(), ["GND", "IP+", "IP-", "OUT", "VCC"]);
  const m = L.LIB.acs712; assert.equal(m.value({ params: { model: "30A" } }), "ACS712-30A ±30 A");
  assert.match(m.info({ params: Object.assign({}, m.defaults) }), /185 mV for each ampere/);
});

test("a changeover switch keeps its two elements when flipped, so Run live can change it over", () => {
  const els = pos => { const out = []; L.LIB.switch.build({ id: "S", params: { pos } }, p => ({ C: 1, A: 2, B: 3 })[p], () => 9, out); return out.map(e => [e.id, e.nodes.join("-"), e.r]); };
  assert.deepEqual(els("A"), [["S#on", "1-2", 0.01], ["S#off", "1-3", 1e10]]);
  assert.deepEqual(els("B"), [["S#on", "1-2", 1e10], ["S#off", "1-3", 0.01]]);
});
