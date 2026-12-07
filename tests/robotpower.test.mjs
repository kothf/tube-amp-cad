/**
 * Robot power (3.367.0): Li-ion chargers (TP4056 module with and without its DW01A protection, MCP73831,
 * IP5306 power bank), DC-DC converter modules (LM2596, MP1584, XL4015, MT3608, XL6009) and LiPo packs (node --test).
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
  comps.forEach(c => { const def = L.LIB[c.type], own = new Map(); def.pins(c).forEach(p => { if (!map.has(c.id + "." + p.id)) own.set(p.id, alloc()); }); def.build(c, pid => (map.has(c.id + "." + pid) ? map.get(c.id + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(c.id + "." + pid), comps }); });
  return { nodeCount: n, elements: els, map };
}
const dc = (parts, nets) => { const nl = netlist(parts, nets), r = E.dcOperatingPoint(E.buildCircuit(nl)); assert.ok(r.ok !== false, r.error); return k => r.x[nl.map.get(k) - 1] || 0; };
const cell = q => ["battery", { model: "18650", charge: q }];
test("chargers: CC/CV, R PROG, trickle, protection, MCP73831 STAT, IP5306 boost and charge; DC-DC modules", () => {
// TP4056 into a cell, sensed through 0.1 ohm
const tp = (params, B, extra={}) => dc({ U: ["charger", Object.assign({ model: "TP4056" }, params)], S: ["vdc", { v: 5 }], RS: ["resistor", { r: 0.1 }], B }, Object.assign({ "0": ["S.-", "U.IN-", "B.-"], IN: ["S.+", "U.IN+"], BP: ["U.B+", "RS.1"], BC: ["RS.2", "B.+"] }, extra.nets || {}));
  let v = tp({}, cell(0.5)); near((v("BP")-v("BC"))/0.1, 1, 0.01, "CC 1 A");
v = tp({ prog: "2k" }, cell(0.5)); near((v("BP")-v("BC"))/0.1, 0.58, 0.01, "2k 0.58 A");
v = tp({}, cell(1)); near((v("BP")-v("BC"))/0.1, 0, 0.01, "full: none");
v = tp({}, ["resistor", { r: 1 }], { nets: { "0": ["S.-", "U.IN-", "B.2"], BC: ["RS.2", "B.1"] } }); near((v("BP")-v("BC"))/0.1, 0.1, 0.01, "trickle");
// protection
const prot = vb => dc({ U: ["charger", { model: "TP4056" }], B: ["vdc", { v: vb }], RL: ["resistor", { r: 10 }] }, { "0": ["U.IN-", "B.-"], BP: ["U.B+", "B.+"], O: ["U.OUT+", "RL.1"], OM: ["U.OUT-", "RL.2"] });
v = prot(3.7); near((v("O")-v("OM"))/10, 0.37, 0.01, "load on at 3.7");
v = prot(2.2); near((v("O")-v("OM"))/10, 0, 0.005, "cut at 2.2");
v = prot(4.5); near((v("O")-v("OM"))/10, 0, 0.005, "cut at 4.5");
// MCP73831
const mcp = (q, vin=5) => dc({ U: ["charger", { model: "MCP73831" }], S: ["vdc", { v: vin }], RP: ["resistor", { r: 2000 }], RS: ["resistor", { r: 0.1 }], B: cell(q), RU: ["resistor", { r: 1000 }] }, { "0": ["S.-", "U.VSS", "B.-", "RP.2"], IN: ["S.+", "U.VDD", "RU.1"], P: ["U.PROG", "RP.1"], BP: ["U.VBAT", "RS.1"], BC: ["RS.2", "B.+"], ST: ["U.STAT", "RU.2"] });
v = mcp(0.5); near((v("BP")-v("BC"))/0.1, 0.5, 0.01, "mcp 500 mA"); near(v("ST"), 0.24, 0.3, "STAT low");
v = mcp(1); near((v("BP")-v("BC"))/0.1, 0, 0.01, "mcp done"); near(v("ST"), 5, 0.1, "STAT high");
// IP5306
const ip = (vin, q, rl) => dc({ U: ["charger", { model: "IP5306" }], S: ["vdc", { v: vin }], RI: ["resistor", { r: 0.1 }], RS: ["resistor", { r: 0.01 }], B: cell(q), RL: ["resistor", { r: rl }] }, { "0": ["S.-", "U.GND", "B.-", "RL.2"], IN: ["S.+", "RI.1"], I2: ["RI.2", "U.IN+"], BP: ["U.B+", "RS.1"], BC: ["RS.2", "B.+"], O: ["U.OUT+", "RL.1"] });
v = ip(0, 0.5, 10); near(v("O"), 5.1, 0.05, "ip boost 5.1"); near((v("BC")-v("BP"))/0.01, 5.1*0.51/(0.9*v("BC")), 0.03, "ip cell draw");
v = ip(5, 0.5, 1e6); near((v("BP")-v("BC"))/0.01, 2.1, 0.02, "ip charge 2.1"); near((v("IN")-v("I2"))/0.1, 2.1*v("BP")/(0.9*v("I2")), 0.05, "ip input");
// DC-DC
const dd = (model, vin, vout, rl) => dc({ U: ["dcdc", { model, vout }], S: ["vdc", { v: vin }], RI: ["resistor", { r: 0.01 }], RL: ["resistor", { r: rl }] }, { "0": ["S.-", "U.IN-", "RL.2"], IN: ["S.+", "RI.1"], I2: ["RI.2", "U.IN+"], O: ["U.OUT+", "RL.1"] });
v = dd("LM2596", 12, 5, 5); near(v("O"), 5, 0.03, "buck 5V"); near((v("IN")-v("I2"))/0.01, 5*v("O")/5/(0.85*12)+0.005, 0.005, "buck Iin");
v = dd("LM2596", 5.5, 5, 5); near(v("O"), 4.0, 0.05, "buck dropout");
v = dd("MT3608", 5, 12, 120); near(v("O"), 12, 0.03, "boost 12"); near((v("IN")-v("I2"))/0.01, 1.2/(0.88*5)+0.001, 0.003, "boost Iin");
v = dd("MT3608", 9, 5, 120); near(v("O"), 8.6, 0.05, "boost passes vin-0.4");
v = dd("XL6009", 9, 12, 12); near(v("O"), 12, 0.05, "bb");
});

test("a 3S LiPo through an LM2596 to 5 V runs in a transient, and the modules' footprints fit their pins", () => {
  const nl = netlist({ B: ["battery", { model: "LiPo3S2200" }], U: ["dcdc", { model: "LM2596", vout: 5 }], RL: ["resistor", { r: 10 }], C: ["capacitor", { c: 100e-6 }] }, { "0": ["B.-", "U.IN-", "RL.2", "C.2"], P: ["B.+", "U.IN+"], O: ["U.OUT+", "RL.1", "C.1"] });
  const r = E.transient(nl, { tStop: 0.01 }); assert.ok(r.ok, r.error);
  const w = r.nodes[nl.map.get("O")]; near(w[w.length - 1], 5, 0.1, "5 V out at the end");
  for (const [type, model] of [["charger", "TP4056"], ["charger", "TP4056-bare"], ["charger", "MCP73831"], ["charger", "IP5306"], ["dcdc", "LM2596"]]) {
    const c = { id: "X", type, params: Object.assign({}, L.LIB[type].defaults, { model }), x: 0, y: 0, rot: 0 };
    const pins = L.LIB[type].pins(c); assert.equal(new Set(pins.map(p => p.id)).size, pins.length, model);
    pins.forEach(p => assert.equal((p.x % 10 + 10) % 10, 0, `${model} ${p.id} on the grid`));
  }
});
