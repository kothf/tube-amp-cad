/**
 * DRV10983 sensorless BLDC driver (cad-components.js "bldcdrv", BLDC_DRIVERS, drv10983Eeprom; the model in
 * sim-chips.js "DRV10983"): the EEPROM bytes for a motor, the start (align, open loop, hand-off), closed-loop speed
 * against the command, a load, the lock detects, standby, the undervoltage lockout, FG, the regulator and I²C (node --test).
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
function run(parts, nets, tStop) {
  const nl = netlist(parts, nets), r = E.transient(nl, { tStop });
  assert.ok(r.ok, r.error);
  r.v = name => r.nodes[nl.map.get(name)];
  r.end = name => { const y = r.v(name); return y[y.length - 1]; };
  r.D = r.disp.D.final; r.warn = (r.disp.D.warnings || []).join(" // ");
  // FG's frequency over the last stretch: falling edges a second
  r.fgHz = (t0, t1) => { const y = r.v("FG"); let n = 0; for (let k = 1; k < y.length; k++) if (r.t[k] > t0 && r.t[k] <= t1 && y[k - 1] > 1.6 && y[k] <= 1.6) n++; return n / (t1 - t0); };
  return r;
}
// the datasheet's typical circuit: 24 V, the buck (47 µH, 10 µF), the charge pump, FG pulled up to V3P3, a motor on U V W
function circuit({ vcc = 24, speed = 1.6, motor = "42BLF01", set = motor, load = "0", noMotor = false, extra = {}, nets = {} } = {}) {
  const parts = Object.assign({ VS: ["vdc", { v: vcc }], VSP: ["vdc", { v: speed }], D: ["bldcdrv", { motor: set }], LS: ["inductor", { l: 47e-6 }], CR: ["capacitor", { c: 10e-6 }],
    CP: ["capacitor", { c: 0.1e-6 }], RF: ["resistor", { r: 4.7e3 }] }, noMotor ? {} : { M: ["bldc", { model: motor, load }] }, extra);
  const n = { "0": ["VS.-", "VSP.-", "D.GND", "CR.2"].concat(noMotor ? [] : ["M.H-"]), P: ["VS.+", "D.VCC"], SP: ["VSP.+", "D.SPEED"], SW: ["D.SW", "LS.1"], VR: ["D.VREG", "LS.2", "CR.1"].concat(noMotor ? [] : ["M.H+"]),
    C1: ["D.CPP", "CP.1"], C2: ["D.CPN", "CP.2"], V33: ["D.V3P3", "RF.1"], FG: ["D.FG", "RF.2"] };
  if (!noMotor) Object.assign(n, { U: ["D.U", "M.U"], V: ["D.V", "M.V"], W: ["D.W", "M.W"] });
  Object.entries(nets).forEach(([k, pins]) => { n[k] = (n[k] || []).concat(pins); });
  return { parts, nets: n };
}
const go = (o, T) => { const c = circuit(o); return run(c.parts, c.nets, T); };

test("DRV10983: every pin has a pad of its HTSSOP-24 footprint (the thermal pad is GND)", () => {
  const pads = new Set(B.footprint("HTSSOP-24-EP").pads.map(p => String(p.num)));
  assert.equal(pads.size, 25);
  L.BLDC_DRIVERS.DRV10983.pins.forEach(([id, , , nums]) => nums.split(",").forEach(n => assert.ok(pads.has(n), `${id} pin ${n} is a pad`)));
});

test("DRV10983: the EEPROM set for a motor: Rm, Kt, the advance (mode 1, L/R), the current limits and the start current", () => {
  const f = L.drv10983Eeprom({ motor: "", speed: "analog", vreg: "3.3" });
  assert.deepEqual(f, [0x4a, 0x4e, 0x2a, 0x00, 0x98, 0xe4, 0x7a, 0xf4, 0x69, 0xb9, 0xad, 0x0c]);
  const ee = L.drv10983Eeprom({ motor: "42BLF01", speed: "pwm", vreg: "5" });
  const val = b => (b & 15) << ((b >> 4) & 7);
  near(val(ee[0]) * 0.00967, 0.9, 0.04, "Rm is half the 1.8 Ω line to line (to its code's step)");
  near(val(ee[1]) / 1090, 0.035 * 2 * Math.PI / 4, 0.003, "Kt in V per electrical Hz");
  assert.ok(ee[2] & 0x80, "advance mode 1");
  near(val(ee[2] & 0x7f) * 2.5e-6, 0.54e-3 / 1.8, 40e-6, "tSETTING is L/R");
  near((ee[8] >> 4) * 0.2, 1.8, 0.11, "acceleration limit at its 1.9 A");
  near((((ee[8] >> 1) & 7) + 1) * 0.4, 3.2, 0.01, "lock limit 1.5 × that or more");
  assert.equal(ee[4] >> 6, 3, "open-loop current 1.6 A");
  assert.ok(ee[11] & 2, "SPEED as PWM"); assert.ok(!(ee[10] & 4), "VREG 5 V");
});

test("DRV10983: starts the 42BLF01 sensorless, hands over to closed loop and runs at the motor's own speed; FG counts it", () => {
  const r = go({ speed: 1.6 }, 4);
  assert.equal(r.D.phase, "closed", r.D.why);
  assert.equal(r.D.fault, 0);
  const m = r.disp.M.final;
  near(r.D.f, m.eHz, 0.02 * m.eHz, "its speed estimate is the motor's electrical speed");
  near(r.D.e, r.D.kt * r.D.f, 0.05 * r.D.e, "the back-EMF it sees is Kt × speed");
  near(r.D.duty, (1.6 - 0.1) / (0.9 * 3.2 - 0.1), 0.02, "the amplitude follows SPEED (0.1 V to 0.9 × V3P3)");
  near(r.fgHz(3.5, 4), m.eHz, 0.05 * m.eHz, "FG: a pulse an electrical turn");
  near(r.end("VR"), 3.3, 0.1, "VREG");
  near(r.end("V33"), 3.2, 0.05, "V3P3: VREG − 0.1 V");
  assert.equal(r.warn, "");
});

test("DRV10983: half the speed command, about half the speed; a load lowers it and takes more current", () => {
  const a = go({ speed: 1.6 }, 4), b = go({ speed: 0.8 }, 4), c = go({ speed: 1.6, load: "0.5" }, 4);
  const ratio = b.disp.M.final.eHz / a.disp.M.final.eHz, uRatio = b.D.U / a.D.U;
  near(ratio, uRatio, 0.06, "speed in proportion to the drive's amplitude");
  assert.equal(c.D.phase, "closed", c.D.why);
  assert.ok(c.disp.M.final.eHz < a.disp.M.final.eHz * 0.98, "the loaded motor is slower");
  const rmsOf = r => Math.sqrt(r.D.i.reduce((s, i) => s + i * i, 0) / 3);
  assert.ok(rmsOf(c) > 2 * rmsOf(a), `more current under load (${rmsOf(c).toFixed(2)} A vs ${rmsOf(a).toFixed(2)} A)`);
});

test("DRV10983: at its full rated torque from rest the 1.6 A start is not enough: open-loop stuck lock, retried after 5 s", () => {
  const r = go({ speed: 2, load: "1" }, 2.5);
  assert.equal(r.D.phase, "lock");
  assert.ok(r.D.fault & 16, "Lock4 in FaultCode");
  assert.match(r.D.why, /open-loop stuck/);
  assert.ok(r.D.lockFor > 3 && r.D.lockFor <= 5, `it tries again 5 s after the lock (${r.D.lockFor.toFixed(2)} s to go)`);
  assert.ok(r.end("FG") > 3, "FG stays high");
});

test("DRV10983: on its factory EEPROM (another motor's Rm and Kt) the 42BLF01 does not start: a lock", () => {
  const r = go({ speed: 2, load: "0.5", set: "" }, 2.5);
  assert.equal(r.D.phase, "lock");
  assert.ok(r.D.fault !== 0, "FaultCode");
});

test("DRV10983: no motor on its outputs: the no-motor lock (under 140 mA after the hand-off)", () => {
  const r = go({ speed: 1.6, noMotor: true }, 2.5);
  assert.ok(r.D.fault & (8 | 16), `a lock (fault ${r.D.fault})`);
  assert.equal(r.D.phase, "lock");
});

test("DRV10983: SPEED at zero stops it and it goes to standby; under 7.1 V it stays off", () => {
  const s = go({ speed: 0 }, 0.05);
  assert.equal(s.D.on, false); assert.equal(s.D.stby, true);
  assert.match(s.D.why, /standby/);
  const u = go({ vcc: 6.5 }, 0.05);
  assert.equal(u.D.on, false);
  assert.match(u.D.why, /7\.1 V/);
});

test("DRV10983: I²C at 0x52: supply, the EEPROM shadow, SIdata guards it, OverRide runs it from SpdCtrl", () => {
  const code = `#include <Wire.h>
byte rd(byte a) { Wire.beginTransmission(0x52); Wire.write(a); Wire.endTransmission(); Wire.requestFrom(0x52, 1); return Wire.read(); }
void wr(byte a, byte v) { Wire.beginTransmission(0x52); Wire.write(a); Wire.write(v); Wire.endTransmission(); }
void setup() { Serial.begin(115200); Wire.begin(); delay(5);
  Serial.println(rd(0x1A)); Serial.println(rd(0x20), HEX); Serial.println(rd(0x22), HEX);
  wr(0x24, 0x18); Serial.println(rd(0x24), HEX);
  wr(0x03, 0x40); wr(0x24, 0x18); Serial.println(rd(0x24), HEX);
  wr(0x01, 0x80); wr(0x00, 0xFF); delay(5); Serial.println(rd(0x1B)); wr(0x01, 0x81); wr(0x00, 0xFF); delay(5); Serial.println(rd(0x1B)); }
void loop() {}`;
  const r = go({ speed: 0, set: "42BLF01", extra: { U: ["mcu", { board: "uno", code }], RA: ["resistor", { r: 4700 }], RB: ["resistor", { r: 4700 }] },
    nets: { "0": ["U.GND"], V33: ["RA.1", "RB.1"], SDA: ["U.A4", "D.SDA", "RA.2"], SCL: ["U.A5", "D.SCL", "RB.2"] } }, 0.08);
  const out = Object.values(r.mcu)[0].serial.map(x => x.s).join("").trim().split(/\s+/);
  const ee = L.drv10983Eeprom({ motor: "42BLF01", speed: "analog", vreg: "3.3" });
  near(+out[0], 24 * 256 / 30, 2, "SupplyVoltage × 30 / 256");
  assert.equal(out[1], ee[0].toString(16).toUpperCase());
  assert.equal(out[2], ee[2].toString(16).toUpperCase());
  assert.equal(out[3], ee[4].toString(16).toUpperCase(), "without SIdata the write is refused");
  assert.match(r.warn, /without SIdata/);
  assert.equal(out[4], "18", "with SIdata it is taken");
  near(+out[5], 127, 1, "SpdCtrl[7:0] = 0xFF alone is 255/511");
  near(+out[6], 255, 1, "with SpdCtrl[8] (buffered until [7:0] is written) full speed");
});
