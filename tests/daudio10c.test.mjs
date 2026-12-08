/**
 * Digital audio parts, batch 10c (cad-components.js "daudio", sim-chips.js PGA2320): the PCM1794A's current outputs
 * (6.2 mA ∓ 3.9 mA), its format pins, MUTE, IREF; the WM8805 receiver in hardware mode (straps, UNLOCK, RX0); the
 * PCM2704 USB DAC (bus-powered rails, its output swing, unplugged); the PLR135 / PLT133 optical modules (light, supply
 * current) and the PGA2320 volume control on ±15 V, against their sheets (node --test).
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
  const own = new Map();
  comps.forEach(c => L.LIB[c.type].pins(c).forEach(p => { if (!map.has(c.id + "." + p.id)) own.set(c.id + "." + p.id, alloc()); }));
  const netOf = (q, pid) => (map.has(q.id + "." + pid) ? map.get(q.id + "." + pid) : own.get(q.id + "." + pid));
  comps.forEach(c => L.LIB[c.type].build(c, pid => netOf(c, pid), alloc, els, { wired: pid => map.has(c.id + "." + pid), comps, netOf }));
  return { nodeCount: n, elements: els, map, comps, netOf };
}
function tran(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop, timeLimit: 60 }, o));
  assert.ok(r.t, r.error); r.v = k => r.nodes[nl.map.get(k)]; r.nl = nl; return r;
}
const R = r => ["resistor", { r }], C = c => ["capacitor", { c }];
const from = (r, t0) => r.t.findIndex(t => t >= t0);
const span = (a, k) => { const x = Array.from(a).slice(k); return [Math.min(...x), Math.max(...x)]; };
const last = a => a[a.length - 1];

// an optical receiver → WM8805 (hardware mode, master, 16-bit I²S) → PCM1794A with each current output into 100 Ω
function chain(o = {}) {
  const parts = { V3: ["vdc", { v: 3.3 }], V5: ["vdc", { v: 5 }], OPT: ["daudio", { model: "PLR135", light: o.dark ? "dark" : "stream" }], RX: ["daudio", { model: "WM8805", tone: 1000, level: -6, fs: 48000 }],
    DAC: ["daudio", { model: "PCM1794A" }], RSD: R(10e3), RSC: R(10e3), RI: R(10e3), CX: C(22e-12), CV: C(10e-6), RLP: R(100), RLN: R(100), RRP: R(100), RRN: R(100) };
  const nets = { "0": ["V3.-", "V5.-", "OPT.GND", "RX.DGND", "RX.PGND", "DAC.DGND", "DAC.AGND1", "DAC.AGND2", "DAC.AGND3L", "DAC.AGND3R", "RSD.2", "RI.2", "CX.2", "CV.2", "RLP.2", "RLN.2", "RRP.2", "RRN.2"],
    P3: ["V3.+", "OPT.VCC", "RX.DVDD", "RX.PVDD", "RX.RESETB", "DAC.VDD", "DAC.RST", "RSC.1"], P5: ["V5.+", "DAC.VCC1", "DAC.VCC2L", "DAC.VCC2R"],
    S: ["OPT.VOUT", "RX.RX0"], HW: ["RX.SDIN", "RSD.1"], MS: ["RX.SCLK", "RSC.2"], X: ["RX.XIN", "CX.1"], IR: ["DAC.IREF", "RI.1"], VC: ["DAC.VCOML", "CV.1"],
    D: ["RX.DOUT", "DAC.DATA"], BCK: ["RX.BCLK", "DAC.BCK"], LR: ["RX.LRCLK", "DAC.LRCK"], MCK: ["RX.MCLK", "DAC.SCK"], U: ["RX.CSB"],
    LP: ["DAC.IOUTLP", "RLP.1"], LN: ["DAC.IOUTLN", "RLN.1"], RP: ["DAC.IOUTRP", "RRP.1"], RN: ["DAC.IOUTRN", "RRN.1"], Z: ["DAC.ZERO"] };
  if (o.edit) o.edit(parts, nets);
  return [parts, nets];
}

test("WM8805 → PCM1794A: each output sources 6.2 mA at silence, ±3.9 mA × the sample in opposite phase", () => {
  const r = tran(...chain(), 0.004, { dtMax: 2e-5 }), k = from(r, 0.001), x = 0.5;   // −6 dBFS
  const [lpLo, lpHi] = span(r.v("LP"), k), [lnLo, lnHi] = span(r.v("LN"), k);
  near((lpLo + lpHi) / 2 / 100, 6.2e-3, 0.05e-3, "IOUTL+ centre");
  near((lpHi - lpLo) / 2 / 100, 3.9e-3 * x, 0.06e-3, "IOUTL+ swing at −6 dBFS");
  near((lnHi - lnLo) / 2 / 100, 3.9e-3 * x, 0.06e-3, "IOUTL− swing");
  const i = r.v("LP").indexOf(lpHi);
  near(r.v("LN")[i], lnLo, 0.01, "IOUTL− at its low while IOUTL+ peaks");
  near((span(r.v("RP"), k)[1] - span(r.v("RP"), k)[0]) / 200, 3.9e-3 * x, 0.06e-3, "right channel");
  near(last(r.v("U")), 0, 0.05, "UNLOCK (CSB) low: locked");
  near(last(r.v("Z")), 0, 0.05, "ZERO low while it plays");
  const links = L.daudioLinks(r.nl.comps, r.nl.netOf);
  assert.ok(links.DAC.judge.ok, links.DAC.judge.why);
  assert.equal(links.RX.role.src.bits, 16);
});

test("PCM1794A: MUTE, the format pins, IREF and the system clock; no light on the fibre: unlocked", () => {
  const flat = (o, why) => {
    const r = tran(...chain(o), 0.003, { dtMax: 2e-5 }), [lo, hi] = span(r.v("LP"), from(r, 0.001));
    assert.ok(hi - lo < 1e-3, `${why}: no signal (${hi - lo} V)`);
    return { r, lo, links: L.daudioLinks(r.nl.comps, r.nl.netOf) };
  };
  let f = flat({ edit: (p, n) => n.P3.push("DAC.MUTE") }, "MUTE high");
  near(f.lo / 100, 6.2e-3, 0.05e-3, "MUTE: bipolar zero");
  f = flat({ edit: (p, n) => n.P3.push("DAC.FMT0") }, "left-justified against I²S");
  assert.match(f.links.DAC.judge.why, /formats differ/);
  f = flat({ edit: (p, n) => n.P3.push("DAC.CHSL", "DAC.FMT0", "DAC.FMT1") }, "external filter mode");
  assert.match(f.links.DAC.judge.why, /external digital filter/);
  f = flat({ edit: (p, n) => { delete n.MCK; } }, "no SCK");
  assert.match(f.links.DAC.judge.why, /system clock on SCK/);
  f = flat({ edit: (p, n) => { n["0"] = n["0"].filter(q => q !== "RI.2"); delete n.IR; } }, "IREF open");
  near(f.lo, 0, 1e-3, "IREF open: no current");
  f = flat({ dark: true }, "no light");
  near(last(f.r.v("U")), 3.3, 0.05, "UNLOCK high");
  assert.ok(f.links.RX.role.src.dark);
  // mono: MONO high, CHSL low: the left channel on both outputs; and the right channel still plays
  const r = tran(...chain({ edit: (p, n) => n.P3.push("DAC.MONO") }), 0.003, { dtMax: 2e-5 }), [lo, hi] = span(r.v("RP"), from(r, 0.001));
  near((hi - lo) / 200, 3.9e-3 * 0.5, 0.06e-3, "mono: the right DAC plays the left channel");
});

test("WM8805 straps: software mode waits; no crystal; the formats of AIF_CONF; slave without a master", () => {
  const role = edit => { const [p, n] = chain({ edit }), nl = netlist(p, n); return L.daudioLinks(nl.comps, nl.netOf); };
  assert.match(role((p, n) => { delete n.HW; n.P3.push("RX.SDIN"); }).DAC.judge.why, /software mode/);
  assert.match(role((p, n) => { n.X = ["RX.XIN"]; }).DAC.judge.why, /12 MHz/);
  assert.match(role((p, n) => { delete n.MS; n["0"].push("RX.SCLK"); }).DAC.judge.why, /no chip drives the clocks/);
  const fm = role((p, n) => { p.RG = R(10e3); n.P3.push("RG.1"); n.G0 = ["RX.GPO0", "RG.2"]; });
  assert.equal(fm.RX.role.src.fmt, "lj"); assert.equal(fm.RX.role.src.bits, 24);
});

// a PCM2704, bus-powered from VBUS (PSEL, TEST0, TEST1 high), its left output into 10 kΩ through 10 µF
function usb(o = {}) {
  const parts = { VB: ["vdc", { v: 5 }], U: ["daudio", { model: "PCM2704", tone: 1000, level: -6, fs: 48000 }], RDP: R(22), RDM: R(22), CX: C(22e-12), CO: C(10e-6), RL: R(10e3), CM: C(10e-6), CD: C(1e-6), CP: C(1e-6), CL: C(1e-6), CR: C(1e-6) };
  const nets = { "0": ["VB.-", "U.DGND", "U.PGND", "U.AGNDL", "U.AGNDR", "U.ZGND", "CX.2", "RL.2", "CM.2", "CD.2", "CP.2", "CL.2", "CR.2", "RDP.2", "RDM.2"], VBUS: ["VB.+", "U.VBUS", "U.PSEL"],
    VDD: ["U.VDD", "U.TEST0", "U.TEST1", "CD.1"], VCCP: ["U.VCCP", "CP.1"], VCCL: ["U.VCCL", "CL.1"], VCCR: ["U.VCCR", "CR.1"], DP: ["U.DP", "RDP.1"], DM: ["U.DM", "RDM.1"], X: ["U.XTI", "CX.1"],
    OL: ["U.VOUTL", "CO.1"], OUT: ["CO.2", "RL.1"], VC: ["U.VCOM", "CM.1"], SS: ["U.SSPND"] };
  if (o.edit) o.edit(parts, nets);
  return [parts, nets];
}

test("PCM2704: bus-powered rails of 3.35 V, 0.55 × VCCL p-p full scale around VCCP / 2; unplugged: silent, SSPND low", () => {
  let r = tran(...usb(), 0.02, { dtMax: 2e-5 });
  near(last(r.v("VDD")), 3.35, 0.03, "VDD from its regulator"); near(last(r.v("VCCL")), 3.35, 0.03, "VCCL");
  const k = from(r, 0.015), [lo, hi] = span(r.v("OL"), k);
  near((lo + hi) / 2, 3.35 / 2, 0.02, "centred on VCCP / 2");
  near((hi - lo) / 2, 0.55 * 3.35 / 2 * 0.5, 0.01, "−6 dBFS: 0.55 × VCCL p-p / 2");
  near(last(r.v("SS")), 3.35, 0.05, "SSPND high: playing");
  r = tran(...usb({ edit: (p, n) => { delete n.DP; delete n.DM; } }), 0.01, { dtMax: 2e-5 });
  const [a, b] = span(r.v("OL"), from(r, 0.005));
  assert.ok(b - a < 1e-3, "unplugged: silent"); near(last(r.v("SS")), 0, 0.05, "SSPND low");
  const nl = netlist(...usb({ edit: (p, n) => { n.VDD = n.VDD.filter(q => q !== "U.TEST1"); n["0"].push("U.TEST1"); } }));
  assert.match(L.daudioRole(nl.comps.find(c => c.id === "U"), q => nl.netOf(nl.comps.find(c => c.id === "U"), q), nl.comps, nl.netOf).usb.off, /TEST0 or TEST1/);
});

test("PLR135 and PLT133: the receiver's output with and without light, the supply currents", () => {
  const mk = light => [{ V: ["vdc", { v: 5 }], RXO: ["daudio", { model: "PLR135", light }], TX: ["daudio", { model: "PLT133" }], RL: R(100e3), RS: R(1), RT: R(1) },
    { "0": ["V.-", "RXO.GND", "TX.GND", "RL.2"], P: ["V.+", "RS.1", "RT.1"], A: ["RS.2", "RXO.VCC"], T: ["RT.2", "TX.VCC"], O: ["RXO.VOUT", "RL.1"] }];
  let r = tran(...mk("stream"), 1e-4);
  near(last(r.v("O")), 2.5, 0.01, "half VCC: the stream's average");
  near((last(r.v("P")) - last(r.v("A"))) / 1, 5 / (3 / 4e-3) + 2.5 / 100e3, 0.2e-3, "receiver supply current");
  near((last(r.v("P")) - last(r.v("T"))) / 1, 5.5e-3, 0.2e-3, "transmitter supply current 5.5 mA at 5 V");
  r = tran(...mk("dark"), 1e-4);
  near(last(r.v("O")), 0, 0.01, "no light: low");
});

test("footprints: SSOP-28 (TI DB0028A land), the optical socket, the PGA2320's wide SOIC-16", () => {
  const s = B.footprint("SSOP-28");
  assert.equal(s.pads.length, 28);
  near(s.pads[1].y - s.pads[0].y, 0.65, 1e-6, "pitch"); near(s.pads[27].x - s.pads[0].x, 7, 1e-6, "rows 7 mm apart");
  const o = B.footprint("OPT-T10");
  assert.deepEqual(o.pads.map(p => [+p.num, p.x, p.y]), [[1, -2.54, 0], [2, 0, 0], [3, 2.54, 0], [4, -2.54, -2.62], [5, 2.54, -2.62]]);
  const w = B.footprint("SOIC-16W");
  assert.equal(w.pads.length, 16); near(w.pads[15].x - w.pads[0].x, 9.3, 1e-6, "wide rows");
  const c = { type: "chip", params: { model: "PGA2320" } };
  assert.deepEqual(B.fpOptions({ type: "chip", members: [{ params: c.params, pins: L.LIB.chip.pins(c) }] }), ["SOIC-16W"]);
});
