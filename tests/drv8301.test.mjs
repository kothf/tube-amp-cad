/**
 * DRV8301 three-phase gate driver (cad-components.js "gdrv" model DRV8301, drv8301Extra): the gate stages' delays and
 * dead time, 6- and 3-PWM modes, the lockouts and nFAULT, GVDD/AVDD/DVDD and the bootstrap trickle, the VDS
 * overcurrent modes, the shunt amplifiers, the averaged buck with soft start, current limit and PWRGD, the HTSSOP-56
 * footprint (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "bom.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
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
function tran(parts, nets, tStop, maxStep) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop, maxStep });
  assert.ok(r.ok, r.error);
  r.v = (k, x = tStop) => { const y = r.nodes[nl.map.get(k)]; let j = 1; while (j < r.t.length - 1 && r.t[j] < x) j++; return y[j]; };
  r.cross = (k, level, up, t0 = 0) => { const y = r.nodes[nl.map.get(k)]; for (let j = 1; j < r.t.length; j++) if (r.t[j] > t0 && (up ? y[j - 1] < level && y[j] >= level : y[j - 1] > level && y[j] <= level)) return r.t[j]; return null; };
  return r;
}
const vdc = v => ["vdc", { v }], R = r => ["resistor", { r }], C = c => ["capacitor", { c }];
const pulse = (vhi, td, pw, per) => ["siggen", { wave: "pulse", vlo: 0, vhi, td, tr: 1e-9, tf: 1e-9, pw, per, rs: 1 }];
const NS = 1e-9, US = 1e-6;

test("DRV8301: every pin on the grid with a pad of the HTSSOP-56 PowerPAD (0.5 mm pitch, pad 57 ground)", () => {
  const c = { type: "gdrv", params: { model: "DRV8301" }, label: "DA1" }, pins = L.LIB.gdrv.pins(c), nums = L.LIB.gdrv.pinNumbers(c);
  assert.equal(pins.length, 55, "56 pins less the doubled PH and PVDD2, plus the pad");
  const fp = B.footprint("HTSSOP-56-EP"), pads = new Set(fp.pads.map(q => q.num));
  assert.equal(fp.pads.length, 57);
  pins.forEach(p => { assert.equal(Math.abs(p.x % 10), 0, p.id); assert.equal(Math.abs(p.y % 10), 0, p.id); String(nums[p.id]).split(",").forEach(u => assert.ok(pads.has(u), `${p.id} ${u}`)); });
  const all = Object.values(nums).flatMap(u => String(u).split(",")).sort((a, b) => a - b);
  assert.deepEqual(all, Array.from({ length: 57 }, (_, i) => String(i + 1)), "every package pin used once");
  const y = fp.pads.filter(q => q.num === "1" || q.num === "2").map(q => q.y);
  near(Math.abs(y[1] - y[0]), 0.5, 1e-9, "pitch");
});

// half bridge A into 2 nF gates; SH_A on its own source (24 V − VDS for the overcurrent tests, else ground)
function bridge(params, { inh, inl, sh = 0, en = 3.3, pv = 24, tStop = 12 * US } = {}) {
  const parts = { V: vdc(pv), VE: vdc(en), V3: vdc(3.3), VS: vdc(sh), H: inh || pulse(3.3, 2 * US, 3 * US, 10 * US), Lo: inl || pulse(3.3, 5.5 * US, 3 * US, 10 * US),
    D: ["gdrv", Object.assign({ model: "DRV8301" }, params)], CG: C(2.2e-6), CB: C(100e-9), RH: R(10), CH: C(2e-9), RL: R(10), CL: C(2e-9), RF: R(10e3), RO: R(10e3) };
  const nets = { "0": ["V.-", "VE.-", "V3.-", "VS.-", "H.-", "Lo.-", "D.GND", "D.AGND", "CG.2", "CL.2", "D.DTC", "D.SL_A"], P: ["V.+", "D.PVDD1"], E: ["VE.+", "D.EN_GATE"], L3: ["V3.+", "RF.1", "RO.1"],
    SH: ["VS.+", "D.SH_A", "CB.2", "CH.2"], I1: ["H.+", "D.INH_A"], I2: ["Lo.+", "D.INL_A"], GV: ["D.GVDD", "CG.1"], BS: ["D.BST_A", "CB.1"],
    GH: ["D.GH_A", "RH.1"], gh: ["RH.2", "CH.1"], GL: ["D.GL_A", "RL.1"], gl: ["RL.2", "CL.1"], F: ["RF.2", "D.nFAULT"], O: ["RO.2", "D.nOCTW"], AV: ["D.AVDD"], DV: ["D.DVDD"] };
  return tran(parts, nets, tStop, 10 * NS);
}

test("DRV8301 6-PWM: GH and GL follow INH and INL, 45 ns plus the DTC dead time (47 kΩ: 191 ns) on, 45 ns off; GVDD 11 V, AVDD 6.5 V, DVDD 3.3 V, bootstrap kept up", () => {
  const r = bridge({ dtc: "47", ocm: "off" });
  near(r.v("GV", 1.9 * US), 11, 0.05, "GVDD"); near(r.v("AV", 1.9 * US), 6.5, 0.05, "AVDD"); near(r.v("DV", 1.9 * US), 3.3, 0.05, "DVDD");
  near(r.v("BS", 1.9 * US), 10.7, 0.3, "bootstrap over SH (trickle charge)");
  near(r.cross("GH", 5, true) - 2 * US, 45 * NS + 191 * NS, 12 * NS, "GH on: propagation + dead time");
  near(r.cross("GH", 5, false, 3 * US) - 5 * US, 45 * NS, 12 * NS, "GH off");
  near(r.cross("GL", 5, true, 5 * US) - 5.5 * US, 45 * NS + 191 * NS, 12 * NS, "GL on");
  assert.ok(r.v("gh", 4 * US) > 10 && r.v("gl", 4 * US) < 0.1, "INH high: upper on");
  assert.ok(r.v("gl", 7 * US) > 10.9 && r.v("gh", 7 * US) < 0.1, "INL high: lower on");
  assert.ok(r.v("F", 4 * US) > 3.2 && r.v("O", 4 * US) > 3.2, "no flags");
  // both inputs high: both off
  const b = bridge({ ocm: "off" }, { inh: vdc(3.3), inl: vdc(3.3), tStop: 2 * US });
  assert.ok(b.v("gh") < 0.1 && b.v("gl") < 0.1, "INH and INL high: both off");
});

test("DRV8301 3-PWM: INH alone, the lower gate its complement; EN_GATE low holds every gate low", () => {
  const r = bridge({ pwm: "3", ocm: "off" }, { inl: vdc(0) });
  assert.ok(r.v("gl", 1.5 * US) > 10.9 && r.v("gh", 1.5 * US) < 0.1, "INH low: lower on");
  assert.ok(r.v("gh", 4 * US) > 10 && r.v("gl", 4 * US) < 0.1, "INH high: upper on");
  const off = bridge({ pwm: "3", ocm: "off" }, { inl: vdc(0), en: 0, tStop: 4 * US });
  assert.ok(off.v("gh") < 0.1 && off.v("gl") < 0.1 && off.v("GV") < 0.5, "EN_GATE low: off, GVDD down");
});

test("DRV8301 lockout: PVDD1 at 5.5 V keeps the gates low and nFAULT low", () => {
  const r = bridge({ ocm: "off" }, { pv: 5.5, tStop: 4 * US });
  assert.ok(r.v("gh", 3.5 * US) < 0.1 && r.v("gl", 3.5 * US) < 0.1, "gates low");
  assert.ok(r.v("F", 3.5 * US) < 0.4, "nFAULT low");
});

test("DRV8301 overcurrent at OC_ADJ_SET 0 (0.060 V): VDS 0.05 V runs on; 0.10 V for 1.5 µs: cycle by cycle off until the next cycle, report only stays on, latch shut down holds nFAULT low", () => {
  const H = pulse(3.3, 1 * US, 4 * US, 10 * US), opts = sh => ({ inh: H, inl: vdc(0), sh, tStop: 12 * US });
  const ok = bridge({ ocm: "cbc" }, opts(23.95));
  assert.ok(ok.v("gh", 4.5 * US) - 23.95 > 9, "below the level: on to the end of the pulse");
  assert.ok(ok.v("O", 4.5 * US) > 3.2, "no warning");
  const cbc = bridge({ ocm: "cbc" }, opts(23.9));
  near(cbc.cross("GH", 23.9 + 5, false, 1.5 * US) - 1 * US, 1.5 * US + 45 * NS, 0.05 * US, "turned off 1.5 µs after its input went high (Toc), 45 ns to the gate");
  assert.ok(cbc.v("O", 3 * US) < 0.4, "nOCTW low meanwhile");
  assert.ok(cbc.v("gh", 11.5 * US) - 23.9 > 9, "on again in the next cycle (until it trips again)");
  assert.ok(cbc.v("F", 3 * US) > 3.2, "nFAULT stays high");
  const rep = bridge({ ocm: "report" }, opts(23.9));
  assert.ok(rep.v("gh", 4.5 * US) - 23.9 > 9 && rep.v("O", 4.5 * US) < 0.4, "report only: on, nOCTW low");
  const lat = bridge({ ocm: "latch" }, opts(23.9));
  assert.ok(lat.v("gh", 11.5 * US) - 23.9 < 0.5 && lat.v("F", 11.5 * US) < 0.4, "latched off, nFAULT low");
  const hi = bridge({ ocm: "cbc", oc: "8" }, opts(23.9));
  assert.ok(hi.v("gh", 4.5 * US) - 23.9 > 9, "OC_ADJ_SET 8 (0.155 V): 0.10 V is fine");
});

// the amplifiers from sources on SN/SP; REF 3.3 V
function amp(params, sn, cal = 0) {
  const parts = { V: vdc(24), V3: vdc(3.3), VN: sn, VC: vdc(cal), D: ["gdrv", Object.assign({ model: "DRV8301" }, params)] };
  const nets = { "0": ["V.-", "V3.-", "VN.-", "VC.-", "D.GND", "D.AGND", "D.SP1"], P: ["V.+", "D.PVDD1"], L3: ["V3.+", "D.EN_GATE", "D.REF"], N: ["VN.+", "D.SN1"], CAL: ["VC.+", "D.DC_CAL"], SO: ["D.SO1"] };
  return tran(parts, nets, 4 * US, 5 * NS);
}
test("DRV8301 shunt amplifier: SO = REF/2 − G·(SN − SP), clipped at the rails; DC_CAL gives REF/2; settles in about 300 ns at G 10", () => {
  near(amp({}, vdc(0.05)).v("SO"), 1.65 - 0.5, 0.005, "G 10, 50 mV");
  near(amp({}, vdc(-0.1)).v("SO"), 1.65 + 1.0, 0.005, "G 10, −100 mV");
  near(amp({ gain: "40" }, vdc(0.02)).v("SO"), 1.65 - 0.8, 0.005, "G 40");
  near(amp({ gain: "80" }, vdc(0.05)).v("SO"), 0.05, 0.01, "clipped low");
  near(amp({}, vdc(0.05), 3.3).v("SO"), 1.65, 0.005, "DC_CAL");
  const r = amp({}, pulse(0.1, 1 * US, 5 * US, 10 * US));
  const t1 = r.cross("SO", 1.65 - 0.99 * 1, false, 1 * US);
  near(t1 - 1 * US, 300 * NS, 60 * NS, "1 % settling of a 1 V step");
});

// the buck: 24 V in (stepped on at 50 µs), 22 µH, 47 µF, 31.6k/10k (3.33 V), load, SS 1 nF
function buck(rl, pv = 24) {
  const parts = { V: ["siggen", { wave: "pulse", vlo: 0, vhi: pv, td: 50 * US, tr: 10 * US, tf: 1 * US, pw: 1, per: 2, rs: 0.01 }], V3: vdc(3.3), D: ["gdrv", { model: "DRV8301" }], L1: ["inductor", { l: 22e-6, dcr: 0.05 }], CO: C(47e-6),
    DS: ["diode", { model: "1N5819" }], RT: R(31.6e3), RB: R(10e3), RL: R(rl), CS: C(1e-9), CBK: C(100e-9), RPG: R(10e3), RRT: R(200e3) };
  const nets = { "0": ["V.-", "V3.-", "D.GND", "D.AGND", "CO.2", "DS.A", "RB.2", "RL.2", "CS.2", "RRT.2"], P: ["V.+", "D.PVDD1", "D.PVDD2"], PH: ["D.PH", "L1.1", "DS.K", "CBK.1"], BK: ["D.BST_BK", "CBK.2"],
    O: ["L1.2", "CO.1", "RT.1", "RL.1"], FB: ["RT.2", "RB.1", "D.VSENSE"], SS: ["D.SS_TR", "CS.1"], PG: ["D.PWRGD", "RPG.1"], L3: ["V3.+", "RPG.2"], RT: ["D.RT_CLK", "RRT.1"] };
  return tran(parts, nets, 1.2e-3, 2 * US);
}
test("DRV8301 buck: soft start in about 0.4 ms (1 nF, 2 µA to 0.8 V), 3.33 V out, PWRGD high once in regulation; 2.7 A limit holds a 1 Ω load under", () => {
  const r = buck(33);
  near(r.v("O", 1.2e-3), 3.33, 0.02, "regulated");
  assert.ok(r.v("O", 0.25e-3) < 2.5 && r.v("O", 0.25e-3) > 1, "still rising with SS_TR at 0.25 ms");
  assert.ok(r.v("PG", 0.25e-3) < 0.1 && r.v("PG", 1.2e-3) > 3.2, "PWRGD low, then high");
  assert.ok(Math.max(...[0.4, 0.5, 0.6].map(t => r.v("O", t * 1e-3))) < 3.33 * 1.05, "overshoot under 5 %");
  const lim = buck(1);
  near(lim.v("O"), 2.7 * 1 + 0, 0.15, "2.7 A into 1 Ω");
  assert.ok(lim.v("PG") < 0.1, "PWRGD low in current limit");
});
