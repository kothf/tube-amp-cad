/**
 * Digital audio ICs (cad-components.js "daudio"): pins on their footprints' pads, the I²S link between them (clocks,
 * master, format), the PCM1808 ADC's full scale and high-pass, the PCM5102A's 2.1 Vrms output, soft mute and charge
 * pump, the TDA1543's output currents and bias, and the CS8416 receiver's input select and outputs, against their
 * sheets (node --test).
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
function dc(parts, nets) { const nl = netlist(parts, nets), r = E.simulate(nl, {}); assert.ok(r.ok, r.error); r.v = k => r.dc.nodes[nl.map.get(k)]; r.nl = nl; return r; }
const R = r => ["resistor", { r }], C = c => ["capacitor", { c }];
const rms = (a, from = 0) => { const x = Array.from(a).slice(from); const m = x.reduce((s, v) => s + v, 0) / x.length; return Math.sqrt(x.reduce((s, v) => s + (v - m) * (v - m), 0) / x.length); };
const peak = (a, from = 0) => Math.max(...Array.from(a).slice(from).map(Math.abs));

// a PCM1808 (master, 512 fS unless md says otherwise) into a PCM5102A, a sine of amp volts peak on the ADC's left input
function chain(amp, o = {}) {
  const parts = { V5: ["vdc", { v: 5 }], V3: ["vdc", { v: 3.3 }], SG: ["siggen", { wave: "sine", freq: 1000, amp, rs: 1 }], CI: C(10e-6), ADC: ["daudio", { model: "PCM1808", fs: 48000 }], DAC: ["daudio", { model: "PCM5102A" }],
    RM: R(10e3), CR: C(10e-6), CF: C(2.2e-6), CN: C(2.2e-6), RL: R(10e3) };
  const nets = { "0": ["V5.-", "V3.-", "SG.-", "ADC.AGND", "ADC.DGND", "DAC.AGND", "DAC.DGND", "DAC.CPGND", "CN.2", "RL.2", "DAC.SCK", "CR.2"],
    P5: ["V5.+", "ADC.VCC"], P3: ["V3.+", "ADC.VDD", "DAC.AVDD", "DAC.CPVDD", "DAC.DVDD", "RM.1"], S: ["SG.+", "CI.1"], IN: ["CI.2", "ADC.VINL"],
    MD: ["ADC.MD0", "RM.2"], VR: ["ADC.VREF", "CR.1"], BCK: ["ADC.BCK", "DAC.BCK"], LRCK: ["ADC.LRCK", "DAC.LRCK"], D: ["ADC.DOUT", "DAC.DIN"], CPP: ["DAC.CAPP", "CF.1"], CPM: ["DAC.CAPM", "CF.2"], VN: ["DAC.VNEG", "CN.1"], OUT: ["DAC.OUTL", "RL.1"], XS: ["DAC.XSMT"] };
  nets.XS.push(o.mute ? "V3.-" : "V3.+"); if (o.mute) nets.XS.pop(), nets["0"].push("DAC.XSMT"); else nets.P3.push("DAC.XSMT"), delete nets.XS;
  if (o.mute) delete nets.XS;
  if (o.edit) o.edit(parts, nets);
  return [parts, nets];
}

test("every digital audio IC: pins on the grid, each pad of the footprint used once", () => {
  for (const model of Object.keys(L.DAUDIO)) {
    const def = L.LIB.daudio, c = { type: "daudio", params: { model }, label: "U1" }, pins = def.pins(c);
    pins.forEach(p => assert.ok(p.x % 10 === 0 && p.y % 10 === 0, `${model} pin ${p.id} on the grid`));
    const name = B.fpOptions({ type: "daudio", members: [{ params: c.params, pins }] })[0], f = name && B.footprint(name);
    assert.ok(f, `${model}: footprint ${name}`);
    const used = pins.flatMap(p => String(def.pinNumbers(c)[p.id]).split(","));
    assert.deepEqual(used.slice().sort(), f.pads.map(q => String(q.num)).sort(), `${model}: pads ${name}`);
  }
});

test("PCM1808 → PCM5102A: full scale 0.6·VCC p-p in gives 2.1 Vrms out", () => {
  const r = tran(...chain(1.0), 0.02, { dtMax: 2e-5 });
  const k = r.t.findIndex(t => t > 0.01), out = r.v("OUT");
  // 1 V peak of 1.5 V full scale: 2.97 × 2/3 = 1.98 V peak
  near(peak(out, k), 2.1 * Math.SQRT2 / 1.5, 0.05, "output peak");
  near(r.v("VN")[r.v("VN").length - 1], -3.3, 0.05, "VNEG");
});

test("PCM5102A: XSMT low mutes; without the charge pump's capacitor the negative half is cut", () => {
  let r = tran(...chain(1.0, { mute: true }), 0.01, { dtMax: 2e-5 });
  assert.ok(peak(r.v("OUT"), r.t.findIndex(t => t > 0.005)) < 0.01, "muted");
  r = tran(...chain(1.0, { edit: (p, n) => { delete p.CF; n.CPP = ["DAC.CAPP"]; delete n.CPM; } }), 0.01, { dtMax: 2e-5 });
  const k = r.t.findIndex(t => t > 0.005), o = Array.from(r.v("OUT")).slice(k);
  assert.ok(Math.min(...o) > -0.3 && Math.max(...o) > 1.8, `half wave: ${Math.min(...o)} … ${Math.max(...o)}`);
});

test("the I²S link: shared clocks, one master, the same format", () => {
  const out = e => { const r = tran(...chain(1.0, { edit: e }), 0.006, { dtMax: 2e-5 }); return peak(r.v("OUT"), r.t.findIndex(t => t > 0.003)); };
  assert.ok(out(() => {}) > 1.8, "linked");
  // the ADC a slave: nobody drives the clocks
  assert.ok(out((p, n) => { n.MD = ["ADC.MD0"]; n["0"].push("RM.2"); }) < 0.01, "no master");
  // the word clocks apart
  assert.ok(out((p, n) => { n.LRCK = ["ADC.LRCK"]; n.LR2 = ["DAC.LRCK"]; }) < 0.01, "LRCK not shared");
  // the DAC left-justified, the ADC I²S
  assert.ok(out((p, n) => { n.P3.push("DAC.FMT"); }) < 0.01, "formats differ");
  // both left-justified
  assert.ok(out((p, n) => { n.P3.push("DAC.FMT", "ADC.FMT"); }) > 1.8, "both left-justified");
  // the order the parts are built in does not matter
  assert.ok(out((p) => { const a = p.ADC; delete p.ADC; p.ADC = a; }) > 1.8, "DAC built first");
});

test("daudioLinks says why a DAC is silent", () => {
  const nl = netlist(...chain(1.0, { edit: (p, n) => { n.MD = ["ADC.MD0"]; n["0"].push("RM.2"); } }));
  const l = L.daudioLinks(nl.comps, nl.netOf);
  assert.equal(l.DAC.judge.ok, false); assert.match(l.DAC.judge.why, /master/);
  assert.equal(l.DAC.src.id, "ADC");
  const nl2 = netlist(...chain(1.0));
  assert.equal(L.daudioLinks(nl2.comps, nl2.netOf).DAC.judge.ok, true);
  assert.equal(L.daudioLinks(nl2.comps, nl2.netOf).ADC.role.src.ratio, 512);
});

test("PCM1808: inputs clip at full scale, DC is removed by its high-pass", () => {
  const r = tran(...chain(2.0), 0.01, { dtMax: 2e-5 });
  near(peak(r.v("OUT"), r.t.findIndex(t => t > 0.005)), 2.1 * Math.SQRT2, 0.05, "clipped at full scale");
  const d = dc(...chain(1.0, { edit: (p, n) => { delete p.CI; n.S.push("ADC.VINL"); delete n.IN; p.SG = ["vdc", { v: 3.5 }]; n.S = ["SG.+", "ADC.VINL"]; } }));
  near(d.v("OUT"), 0, 0.01, "no DC out at a DC input");
});

test("TDA1543: 1.15 mA at silence ± 1.15 mA, bias twice VREF's current", () => {
  const parts = { V5: ["vdc", { v: 5 }], V3: ["vdc", { v: 3.3 }], SG: ["siggen", { wave: "sine", freq: 1000, amp: 0.75, rs: 1 }], CI: C(10e-6), CR: C(10e-6), ADC: ["daudio", { model: "PCM1808" }], DAC: ["daudio", { model: "TDA1543" }], RM: R(10e3), RI: R(1000) };
  const nets = { "0": ["V5.-", "V3.-", "SG.-", "ADC.AGND", "ADC.DGND", "DAC.GND", "CR.2"], P5: ["V5.+", "ADC.VCC", "DAC.VDD", "RI.1"], P3: ["V3.+", "ADC.VDD", "RM.1"], S: ["SG.+", "CI.1"], IN: ["CI.2", "ADC.VINL"], VR: ["ADC.VREF", "CR.1"],
    MD: ["ADC.MD0", "RM.2"], BCK: ["ADC.BCK", "DAC.BCK"], LRCK: ["ADC.LRCK", "DAC.WS"], D: ["ADC.DOUT", "DAC.DATA"], OUT: ["DAC.AOL", "RI.2"] };
  let r = dc(parts, nets);
  near(5 - r.v("OUT"), 1.15, 0.01, "1.15 V across 1 kΩ at silence");
  r = tran(parts, nets, 0.006, { dtMax: 2e-5 });
  const o = Array.from(r.v("OUT")).slice(r.t.findIndex(t => t > 0.003));
  near(Math.max(...o) - Math.min(...o), 2.3 * 0.5, 0.03, "half scale swings 1.15 mA p-p");
  parts.RB = R(2200); nets.REF = ["DAC.VREF", "RB.1"]; nets["0"].push("RB.2");
  near(5 - dc(parts, nets).v("OUT"), 1.15 + 2 * 2.2 / 2200 * 1000, 0.03, "bias added");
});

test("CS8416: the selected input's stream, RERR low when locked, 96KHZ", () => {
  const mk = (o = {}) => {
    const parts = { V3: ["vdc", { v: 3.3 }], RX: ["daudio", { model: "CS8416", tone: 1000, level: -6, fs: o.fs || 48000 }], DAC: ["daudio", { model: "PCM5102A" }], RC: R(47e3), RA: R(47e3), RCC: R(47e3), RS: R(47e3), CF: C(2.2e-6), CN: C(2.2e-6), RL: R(10e3), CIN: C(100e-9) };
    const nets = { "0": ["V3.-", "RX.AGND", "RX.DGND", "DAC.AGND", "DAC.DGND", "DAC.CPGND", "DAC.SCK", "RA.2", "RS.2", "CN.2", "RL.2", "RX.RXSEL1"], P3: ["V3.+", "RX.VA", "RX.VD", "RX.VL", "RX.RST", "DAC.AVDD", "DAC.CPVDD", "DAC.DVDD", "DAC.XSMT", "RC.1", "RCC.1"],
      RCB: ["RX.RCBL", "RC.2"], AU: ["RX.AUDIO", "RA.1"], CC: ["RX.C", "RCC.2"], SD: ["RX.SDOUT", "RS.1", "DAC.DIN"], BCK: ["RX.OSCLK", "DAC.BCK"], LR: ["RX.OLRCK", "DAC.LRCK"], CPP: ["DAC.CAPP", "CF.1"], CPM: ["DAC.CAPM", "CF.2"], VN: ["DAC.VNEG", "CN.1"], OUT: ["DAC.OUTL", "RL.1"], COAX: ["RX.RXP1", "CIN.1"], E: ["RX.RERR"], H: ["RX.96KHZ"] };
    nets[o.sel1 ? "P3" : "0"].push("RX.RXSEL0");
    return [parts, nets];
  };
  let r = tran(...mk({ sel1: true }), 0.004, { dtMax: 2e-5 });
  const k = r.t.findIndex(t => t > 0.002);
  near(peak(r.v("OUT"), k), 2.1 * Math.SQRT2 / 2, 0.05, "−6 dBFS");
  near(r.v("E")[r.t.length - 1], 0, 0.05, "RERR low"); near(r.v("H")[r.t.length - 1], 0, 0.05, "96KHZ low at 48 kHz");
  r = tran(...mk({ sel1: false }), 0.004, { dtMax: 2e-5 });
  assert.ok(peak(r.v("OUT"), k) < 0.01, "RXP0 open: no lock");
  near(r.v("E")[r.t.length - 1], 3.3, 0.05, "RERR high");
  r = tran(...mk({ sel1: true, fs: 96000 }), 0.002, { dtMax: 2e-5 });
  near(r.v("H")[r.t.length - 1], 3.3, 0.05, "96KHZ high");
});

test("MUSES72320: attenuation and gain written over three wires, with its op-amps; the chip address; mute at power-up", () => {
  const CH = globalThis.TubeChips;
  // 16 bits, MSB first: data D15–D8, register D7–D4, D3 = 0, address D2–D0
  const sk = frames => `#include <SPI.h>\nvoid w(unsigned int v) { digitalWrite(10, LOW); SPI.transfer(v >> 8); SPI.transfer(v & 255); digitalWrite(10, HIGH); }\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); ${frames.map(f => `w(${f});`).join(" ")} }\nvoid loop() {}`;
  const parts = (frames, adr) => ({ U: ["mcu", { board: "uno", code: sk(frames) }], D: ["chip", { model: "MUSES72320" }], G: ["siggen", { freq: 1000, amp: 1, rs: 50 }], VP: ["vdc", { v: 15 }], VN: ["vdc", { v: 15 }],
    AL: ["opamp", { model: "OPA1642" }], AR: ["opamp", { model: "OPA1642" }], RL: R(47e3), RR: R(47e3), RD: R(10e3), ...(adr ? { RA: R(10e3) } : {}) });
  const nets = adr => ({ "0": ["U.GND", "D.DREF", "D.LREF", "D.RREF", "G.-", "VP.-", "VN.+", "RL.2", "RR.2"].concat(adr ? [] : []), V5: ["U.5V", "RD.1"].concat(adr ? ["RA.1"] : []), DV: ["RD.2", "D.DVDD"], AP: ["VP.+", "D.V+", "AL.V+", "AR.V+"], AN: ["VN.-", "D.V-", "AL.V-", "AR.V-"],
    LA: ["U.D10", "D.LATCH"], CK: ["U.D13", "D.CLOCK"], DA: ["U.D11", "D.DATA"], IN: ["G.+", "D.INL", "D.INR"], LP: ["D.LP", "AL.+"], LM: ["D.LM", "AL.-"], OL: ["D.OUTL", "AL.OUT", "RL.1"], RP: ["D.RP", "AR.+"], RM: ["D.RM", "AR.-"], OR: ["D.OUTR", "AR.OUT", "RR.1"], ...(adr ? { A0: ["RA.2", "D.ADR0"] } : {}) });
  const go = (frames, adr) => { const nl = netlist(parts(frames, adr), nets(adr)), r = E.transient(nl, { tStop: 0.012, timeLimit: 60 }); assert.ok(r.ok, r.error); r.v = k => r.nodes[nl.map.get(k)]; return r; };
  const g = (r, k) => rms(r.v(k), r.t.findIndex(t => t > 0.006)) / rms(r.v("IN"), r.t.findIndex(t => t > 0.006));
  // L −20 dB (data 0x10 + 40 = 0x38), R 0 dB with +6 dB gain (12 × 0.5 dB)
  let r = go([0x3800, 0x1020, 0x0c30]);
  near(20 * Math.log10(g(r, "OL")), -20, 0.1, "left −20 dB");
  near(20 * Math.log10(g(r, "OR")), 6, 0.1, "right 0 dB att, +6 dB gain");
  assert.deepEqual(r.disp.D.final.att, [-20, 0]); assert.deepEqual(r.disp.D.warnings, []);
  // nothing written: muted
  r = go([]); assert.ok(g(r, "OL") < 1e-4, "muted at power-up");
  // linked (D15 in register 4): a left write sets both; frames for another address are ignored
  r = go([0x8040, 0x2400]); near(20 * Math.log10(g(r, "OR")), -10, 0.1, "linked: right follows left");
  r = go([0x1001], true); near(20 * Math.log10(g(r, "OL")), 0, 0.1, "ADR0 high: address 1");
  r = go([0x1000], true); assert.ok(g(r, "OL") < 1e-4, "address 0 frame not taken by chip 1");
  void CH;
});

test("the AC analysis sees through the link: PCM1808 → PCM5102A gain 2.97 / 1.5", () => {
  const nl = netlist(...chain(1.0)), ac = E.acSweep(nl, { fStart: 1000, fStop: 1000, perDecade: 1, inputs: [{ id: "SG", mag: 1 }] });
  assert.ok(ac.ok, ac.error);
  const mag = k => Math.hypot(ac.re[nl.map.get(k)][0], ac.im[nl.map.get(k)][0]);
  near(mag("OUT") / mag("IN"), 2.1 * Math.SQRT2 / 1.5, 0.01, "gain at 1 kHz");
});

// batch 10b: a PCM1808 master into an ES9038Q2M or an AK4493 (DAC's own supply and pins set by dac())
function chainTo(model, amp, dac, o = {}) {
  const parts = { V5: ["vdc", { v: 5 }], V3: ["vdc", { v: 3.3 }], SG: ["siggen", { wave: "sine", freq: 1000, amp, rs: 1 }], CI: C(10e-6), ADC: ["daudio", { model: "PCM1808", fs: 48000 }], DAC: ["daudio", { model }], RM: R(10e3), CR: C(10e-6) };
  const nets = { "0": ["V5.-", "V3.-", "SG.-", "ADC.AGND", "ADC.DGND", "CR.2"], P5: ["V5.+", "ADC.VCC"], P3: ["V3.+", "ADC.VDD", "RM.1"], S: ["SG.+", "CI.1"], IN: ["CI.2", "ADC.VINL"],
    MD: ["ADC.MD0", "RM.2"], VR: ["ADC.VREF", "CR.1"], BCK: ["ADC.BCK"], LRCK: ["ADC.LRCK"], D: ["ADC.DOUT"] };
  dac(parts, nets);
  if (o.edit) o.edit(parts, nets);
  return [parts, nets];
}
const es = (parts, nets) => {
  parts.CK = R(1e3); parts.CD = C(4.7e-6);
  nets["0"].push("DAC.AGND_L", "DAC.AGND_R", "DAC.DGND", "DAC.RT1", "CK.2", "CD.2");
  nets.P3.push("DAC.AVCC_L", "DAC.AVCC_R", "DAC.VCCA", "DAC.DVCC", "DAC.RESETB");
  nets.BCK.push("DAC.DATA_CLK"); nets.LRCK.push("DAC.DATA1"); nets.D.push("DAC.DATA2"); nets.XI = ["DAC.XI", "CK.1"]; nets.DV = ["DAC.DVDD", "CD.1"];
  nets.OL = ["DAC.DACL"]; nets.OLB = ["DAC.DACLB"];
};
const ak = (parts, nets) => {
  parts.CK = R(1e3); parts.CD = C(1e-6); parts.CML = C(10e-6);
  nets["0"].push("DAC.AVSS", "DAC.DVSS", "DAC.VSSL", "DAC.VSSR", "DAC.VREFLL", "DAC.VREFLR", "DAC.NC", "CK.2", "CD.2", "CML.2", "DAC.DIF2", "DAC.SMUTE", "DAC.SD", "DAC.SLOW", "DAC.SSLOW", "DAC.DEM0", "DAC.INV", "DAC.ACKS");
  nets.P3.push("DAC.AVDD", "DAC.TVDD", "DAC.PDN", "DAC.PSN", "DAC.DIF0", "DAC.DIF1");
  nets.P5.push("DAC.VDDL", "DAC.VDDR", "DAC.VREFHL", "DAC.VREFHR");
  nets.BCK.push("DAC.BICK"); nets.LRCK.push("DAC.LRCK"); nets.D.push("DAC.SDATA"); nets.MC = ["DAC.MCLK", "CK.1"]; nets.DV = ["DAC.DVDD", "CD.1"]; nets.VCM = ["DAC.VCML", "CML.1"];
  nets.OL = ["DAC.AOUTLP"]; nets.OLB = ["DAC.AOUTLN"];
};
const move = (nets, ref, to) => { Object.values(nets).forEach(l => { const i = l.indexOf(ref); if (i >= 0) l.splice(i, 1); }); (nets[to] = nets[to] || []).push(ref); };

test("ES9038Q2M: each pin AVCC/2 ± 0.453 × AVCC at full scale behind 774 Ω; silent without XI; at ground in reset", () => {
  let r = tran(...chainTo("ES9038Q2M", 1.0, es), 0.012, { dtMax: 2e-5 });
  let k = r.t.findIndex(t => t > 0.006), d = Array.from(r.v("OL")).map((v, i) => v - r.v("OLB")[i]);
  near(peak(d, k), 2 * 0.453 * 3.3 / 1.5, 0.04, "differential peak at 2/3 of full scale");
  near(r.v("OL").slice(k).reduce((s, v) => s + v, 0) / (r.t.length - k), 1.65, 0.02, "centred on AVCC/2");
  near(r.v("DV")[r.v("DV").length - 1], 1.2, 0.02, "DVDD");
  // 774 Ω across the pair: the two pins' 774 Ω and the load make a third of the open voltage
  r = tran(...chainTo("ES9038Q2M", 1.0, es, { edit: (p, n) => { p.RLD = R(774); n.OL.push("RLD.1"); n.OLB.push("RLD.2"); } }), 0.012, { dtMax: 2e-5 });
  k = r.t.findIndex(t => t > 0.006); d = Array.from(r.v("OL")).map((v, i) => v - r.v("OLB")[i]);
  near(peak(d, k), 2 * 0.453 * 3.3 / 1.5 / 3, 0.02, "loaded by 774 Ω");
  const nl = netlist(...chainTo("ES9038Q2M", 1.0, es, { edit: (p, n) => { delete n.XI; delete p.CK; } }));
  const j = L.daudioLinks(nl.comps, nl.netOf).DAC.judge; assert.equal(j.ok, false); assert.match(j.why, /XI/);
  r = tran(...chainTo("ES9038Q2M", 1.0, es, { edit: (p, n) => move(n, "DAC.RESETB", "0") }), 0.004, { dtMax: 2e-5 });
  assert.ok(peak(r.v("OL"), r.t.findIndex(t => t > 0.002)) < 0.01, "in reset the outputs sit at ground");
});

test("AK4493: 2.8 V peak across the pair at full scale (VREF 5 V) around VCML; DIF pins pick the format; PSN low waits for a controller", () => {
  // DIF2-0 = 011: I²S, as the PCM1808 sends
  let r = tran(...chainTo("AK4493", 1.0, ak), 0.012, { dtMax: 2e-5 });
  let k = r.t.findIndex(t => t > 0.006), d = Array.from(r.v("OL")).map((v, i) => v - r.v("OLB")[i]);
  near(peak(d, k), 2.8 / 1.5, 0.04, "differential peak at 2/3 of full scale");
  near(r.v("VCM")[r.v("VCM").length - 1], 2.5, 0.02, "VCML");
  near(r.v("DV")[r.v("DV").length - 1], 1.8, 0.02, "DVDD from its regulator");
  let nl = netlist(...chainTo("AK4493", 1.0, ak, { edit: (p, n) => move(n, "DAC.DIF0", "0") }));
  let l = L.daudioLinks(nl.comps, nl.netOf).DAC; assert.equal(l.role.rx.fmt, "lj"); assert.match(l.judge.why, /formats differ/);
  nl = netlist(...chainTo("AK4493", 1.0, ak, { edit: (p, n) => move(n, "DAC.PSN", "0") }));
  l = L.daudioLinks(nl.comps, nl.netOf).DAC; assert.equal(l.judge.ok, false); assert.match(l.judge.why, /PSN/);
  r = tran(...chainTo("AK4493", 1.0, ak, { edit: (p, n) => move(n, "DAC.SMUTE", "P3") }), 0.006, { dtMax: 2e-5 });
  k = r.t.findIndex(t => t > 0.003); d = Array.from(r.v("OL")).map((v, i) => v - r.v("OLB")[i]);
  assert.ok(peak(d, k) < 0.01, "SMUTE high mutes");
});

// an ADAU1701 with its datasheet's parts: 18 kΩ + 47 µF into ADC0, 18 kΩ on ADC_RES, a PNP regulator for DVDD,
// CM / FILTA / FILTD capacitors, a clock on MCLKI; its serial out into a PCM5102A
function adau(o = {}) {
  const parts = { V3: ["vdc", { v: 3.3 }], SG: ["siggen", { wave: "sine", freq: 1000, amp: o.amp || 2 * Math.SQRT2, rs: 1 }], CI: C(47e-6), RI: R(18e3), RR: R(18e3), Q: ["pnp", { model: "BC327-25" }], RBE: R(1e3), CDV: C(10e-6), CCM: C(47e-6), CFA: C(10e-6), CFD: C(10e-6), CK: R(1e3),
    DSP: ["daudio", Object.assign({ model: "ADAU1701" }, o.p || {})], DAC: ["daudio", { model: "PCM5102A" }], CF: C(2.2e-6), CN: C(2.2e-6), RL: R(10e3), RO: R(10e3) };
  const nets = { "0": ["V3.-", "SG.-", "RR.2", "CDV.2", "CCM.2", "CFA.2", "CFD.2", "CK.2", "DSP.AGND", "DSP.DGND", "DSP.PGND", "DSP.RSVD", "DSP.SELFBOOT", "DAC.AGND", "DAC.DGND", "DAC.CPGND", "DAC.SCK", "CN.2", "RL.2", "RO.2"],
    P3: ["V3.+", "Q.E", "RBE.1", "DSP.AVDD", "DSP.PVDD", "DSP.IOVDD", "DSP.RESET", "DAC.AVDD", "DAC.CPVDD", "DAC.DVDD", "DAC.XSMT"], S: ["SG.+", "RI.1"], RI: ["RI.2", "CI.1"], IN: ["CI.2", "DSP.ADC0"], RES: ["DSP.ADC_RES", "RR.1"],
    B: ["Q.B", "RBE.2", "DSP.VDRIVE"], DV: ["Q.C", "CDV.1", "DSP.DVDD"], CM: ["DSP.CM", "CCM.1"], FA: ["DSP.FILTA", "CFA.1"], FD: ["DSP.FILTD", "CFD.1"], MC: ["DSP.MCLKI", "CK.1"],
    V0: ["DSP.VOUT0", "RO.1"], V2: ["DSP.VOUT2"], BCK: ["DSP.MP11", "DAC.BCK"], LRCK: ["DSP.MP10", "DAC.LRCK"], D: ["DSP.MP6", "DAC.DIN"], CPP: ["DAC.CAPP", "CF.1"], CPM: ["DAC.CAPM", "CF.2"], VN: ["DAC.VNEG", "CN.1"], OUT: ["DAC.OUTL", "RL.1"] };
  if (o.edit) o.edit(parts, nets);
  return [parts, nets];
}

test("ADAU1701: 2 Vrms through 18 kΩ is full scale; 0.9 Vrms out of the DACs (inverted) and full scale on its serial out; the PNP regulator holds 1.8 V", () => {
  const r = tran(...adau({ amp: 1.0 * Math.SQRT2 }), 0.03, { dtMax: 2e-5 });
  const k = r.t.findIndex(t => t > 0.02), v0 = Array.from(r.v("V0")).slice(k), s = Array.from(r.v("S")).slice(k), ac = a => { const m = a.reduce((x, v) => x + v, 0) / a.length; return Math.max(...a.map(v => Math.abs(v - m))); };
  near(r.v("DV")[r.v("DV").length - 1], 1.8, 0.03, "DVDD");
  near(r.v("CM")[r.v("CM").length - 1], 1.5, 0.01, "CM");
  near(ac(v0), 0.45 * Math.SQRT2, 0.02, "VOUT0 at half scale (1 Vrms in): 0.45 Vrms");
  near(ac(Array.from(r.v("V2")).slice(k)), 0.45 * Math.SQRT2, 0.02, "VOUT2 carries ADC0 too");
  // inverted: VOUT0 falls while the input rises
  const c = v0.reduce((a, v, i) => a + (v - 1.5) * s[i], 0); assert.ok(c < 0, "inverted");
  near(peak(r.v("OUT"), k), 2.1 * Math.SQRT2 / 2, 0.05, "the PCM5102A on its serial out: half of 2.1 Vrms");
});

test("ADAU1701: no program, a slave serial port or no ADC_RES: silent, and why", () => {
  let nl = netlist(...adau({ p: { prog: "none" } }));
  let l = L.daudioLinks(nl.comps, nl.netOf).DAC; assert.equal(l.judge.ok, false); assert.match(l.judge.why, /program/);
  let r = tran(...adau({ p: { prog: "none" } }), 0.01, { dtMax: 2e-5 });
  let v0 = Array.from(r.v("V0")).slice(r.t.findIndex(t => t > 0.005)); assert.ok(Math.max(...v0) - Math.min(...v0) < 2e-3, "muted");
  nl = netlist(...adau({ p: { port: "slave" } }));
  l = L.daudioLinks(nl.comps, nl.netOf).DAC; assert.match(l.judge.why, /master/);
  r = tran(...adau({ edit: (p, n) => { delete p.RR; delete n.RES; n["0"].splice(n["0"].indexOf("RR.2"), 1); } }), 0.01, { dtMax: 2e-5 });
  v0 = Array.from(r.v("V0")).slice(r.t.findIndex(t => t > 0.005)); assert.ok(Math.max(...v0) - Math.min(...v0) < 2e-3, `no ADC_RES: nothing (${Math.max(...v0) - Math.min(...v0)})`);
});

test("ADAU1701 boot ROM flow: a PCM1808 on serial in 0 comes out of VOUT0 and serial out 0", () => {
  const [parts, nets] = adau({ p: { prog: "rom" }, amp: 0 });
  Object.assign(parts, { V5: ["vdc", { v: 5 }], SG2: ["siggen", { wave: "sine", freq: 1000, amp: 1.0, rs: 1 }], CI2: C(10e-6), ADC: ["daudio", { model: "PCM1808", fs: 48000 }], RM: R(10e3), CR: C(10e-6) });
  nets["0"].push("V5.-", "SG2.-", "ADC.AGND", "ADC.DGND", "CR.2"); nets.P5 = ["V5.+", "ADC.VCC"]; nets.P3.push("ADC.VDD", "RM.1");
  Object.assign(nets, { S2: ["SG2.+", "CI2.1"], IN2: ["CI2.2", "ADC.VINL"], MD: ["ADC.MD0", "RM.2"], VR: ["ADC.VREF", "CR.1"], IB: ["ADC.BCK", "DSP.MP5"], IL: ["ADC.LRCK", "DSP.MP4"], ID: ["ADC.DOUT", "DSP.MP1"] });
  const r = tran(parts, nets, 0.012, { dtMax: 2e-5 }), k = r.t.findIndex(t => t > 0.006);
  const v0 = Array.from(r.v("V0")).slice(k);
  near(Math.max(...v0) - Math.min(...v0), 2 * 0.9 * Math.SQRT2 / 1.5, 0.04, "VOUT0 at 2/3 of full scale");
  near(peak(r.v("OUT"), k), 2.1 * Math.SQRT2 / 1.5, 0.05, "through serial out 0 into the PCM5102A");
});
