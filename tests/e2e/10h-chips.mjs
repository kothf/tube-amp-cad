// Chips a sketch talks to over a bus, in the CAD: an Arduino UNO R3 with a DS18B20 on one wire, an INA219 on
// I²C and a PGA2311 volume control on SPI. The sketch reads the temperature and the current and sets the
// volume; the signal comes out at the gain set; the inspector, the Checks, the BOM and the board know the chips
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const SKETCH = `#include <SPI.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Adafruit_INA219.h>
OneWire bus(2); DallasTemperature sensors(&bus); Adafruit_INA219 ina(ADDR);
void vol(byte r, byte l) { digitalWrite(10, LOW); SPI.transfer(r); SPI.transfer(l); digitalWrite(10, HIGH); }
void setup() {
  Serial.begin(9600); pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin();
  vol(192, 180);
  sensors.begin(); sensors.setResolution(9); sensors.requestTemperatures();
  Serial.println(sensors.getTempCByIndex(0), 1);
  ina.begin(); Serial.println(ina.getCurrent_mA(), 0);
}
void loop() {}
`;
  const built = await cad.evaluate(async code => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y, label) => { const c = C.makeComp(type, params, x, y, 0); if (label) c.label = label; S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id);
    // each pin on a short stub to a net label (sideways for a pin on a part's side, up or down for one on its top or bottom)
    const to = (c, id, net) => {
      const p = pin(c, id), side = Math.abs(p.x - c.x) >= Math.abs(p.y - c.y), dx = side ? Math.sign(p.x - c.x) || 1 : 0, dy = side ? 0 : Math.sign(p.y - c.y) || 1;
      C.addSegment(p.x, p.y, p.x + dx * 20, p.y + dy * 20); S.comps.push(C.makeComp("netlabel", { name: net }, p.x + dx * 20, p.y + dy * 20, dx > 0 ? 0 : dx < 0 ? 2 : dy > 0 ? 1 : 3));
    };
    const U = add("mcu", { code: code.replace("ADDR", "0x40") }, 300, 420, "A1"), T = add("chip", { model: "DS18B20", temp: 21.5 }, 760, 160, "DA1"), I = add("chip", { model: "INA219" }, 980, 160, "DA2"),
      P = add("chip", { model: "PGA2311" }, 800, 460, "DA3"), RP = add("resistor", { r: 4700 }, 620, 160, "R1"), RL = add("resistor", { r: 24 }, 1180, 160, "R2"), RO = add("resistor", { r: 10000 }, 1040, 460, "R3"), RR = add("resistor", { r: 10000 }, 1040, 560, "R4"),
      V12 = add("vdc", { v: 12 }, 1180, 320, "G1"), VP = add("vdc", { v: 5 }, 560, 700, "G2"), VN = add("vdc", { v: 5 }, 680, 700, "G3"), G = add("siggen", { freq: 1000, amp: 1, rs: 50 }, 440, 700, "G4");
    const g = add("ground", {}, 300, 760); C.addSegment(300, 760, 300, 740); S.comps.push(C.makeComp("netlabel", { name: "GNDN" }, 300, 740, 1));
    [[U, "GND"], [T, "GND"], [I, "GND"], [P, "DGND"], [P, "AGNDL"], [P, "AGNDR"], [RL, "2"], [RO, "2"], [RR, "2"], [V12, "-"], [VP, "-"], [VN, "+"], [G, "-"]].forEach(([c, id]) => to(c, id, "GNDN"));
    [[U, "5V"], [T, "VDD"], [I, "VCC"], [P, "VD+"], [P, "MUTE"], [P, "ZCEN"], [RP, "1"]].forEach(([c, id]) => to(c, id, "VCC"));
    [[U, "D2", "DQ"], [T, "DQ", "DQ"], [RP, "2", "DQ"], [U, "A4", "SDA"], [I, "SDA", "SDA"], [U, "A5", "SCL"], [I, "SCL", "SCL"], [V12, "+", "P12"], [I, "VIN+", "P12"], [I, "VIN-", "LOAD"], [RL, "1", "LOAD"],
      [U, "D10", "CS"], [P, "CS", "CS"], [U, "D13", "SCK"], [P, "SCLK", "SCK"], [U, "D11", "MOSI"], [P, "SDI", "MOSI"], [VP, "+", "VAP"], [P, "VA+", "VAP"], [VN, "-", "VAN"], [P, "VA-", "VAN"],
      [G, "+", "SIG"], [P, "VINL", "SIG"], [P, "VINR", "SIG"], [P, "VOUTL", "OUTL"], [RO, "1", "OUTL"], [P, "VOUTR", "OUTR"], [RR, "1", "OUTR"]].forEach(([c, id, n]) => to(c, id, n));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    return { ids: { U: U.id, T: T.id, I: I.id, P: P.id }, problems: C.mcu().check().map(p => p.msg) };
  }, SKETCH);
  check(built.problems.length === 0, `the sketch with OneWire, DallasTemperature, Adafruit_INA219 and SPI has no problems (${built.problems.join("; ") || "none"})`);

  const runIt = () => cad.evaluate(async ({ P }) => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = "0.2"; st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    const res = S.tran.result; if (!res) return { error: S.tran.error || "no result" };
    const rms = e => { const v = C.transient.evalTrace(e), t = res.t; if (!v.y) return null; let m = 0, n = 0, s = 0; for (let i = 0; i < t.length; i++) if (t[i] >= 0.19) { m += v.y[i]; n++; } m /= n; for (let i = 0; i < t.length; i++) if (t[i] >= 0.19) s += (v.y[i] - m) ** 2; return Math.sqrt(s / n); };
    S.sel.comps.clear(); S.sel.comps.add(P); C.updateInspector && C.updateInspector();
    await new Promise(r => setTimeout(r, 200));
    return { ser: document.getElementById("cd-serial").textContent.trim().split(/\s+/).join(" "), in: rms("V(SIG)"), l: rms("V(OUTL)"), r: rms("V(OUTR)"), insp: document.getElementById("inspector").textContent, issues: C.circuitIssues().map(String) };
  }, built.ids);
  const run = await runIt();
  check(!run.error && run.ser === "21.5 498", `the sketch reads the DS18B20's 21.5 °C and the INA219's 498 mA through 24 Ω on 12 V (${run.error || run.ser})`);
  check(!run.error && Math.abs(run.r / run.in - 1) < 0.02 && Math.abs(run.l / run.in - 0.501) < 0.02, `the PGA2311 passes the signal at the gains written: right 0 dB, left −6 dB (${run.in && (run.r / run.in).toFixed(3)}, ${run.in && (run.l / run.in).toFixed(3)})`);
  check(!run.error && /−6 dB \(N = 180\)/.test(run.insp) && /0 dB \(N = 192\)/.test(run.insp), "the inspector shows the volume the sketch set on each channel");
  check(!run.error && !run.issues.some(x => /DA\d/.test(x) && !/^Unconnected pins: DA3\.SDO$/.test(x)), `the Checks have nothing against the chips but the PGA2311's unused data output (${run.issues.filter(x => /DA\d/.test(x)).join("; ") || "nothing"})`);

  // the sketch opens another address than the module's: the Checks say which
  await cad.evaluate(({ U, code }) => { const c = TubeCAD.state.comps.find(k => k.id === U); c.params.code = code.replace("ADDR", "0x41"); TubeCAD.commit(); TubeCAD.mcu().open(c); }, { U: built.ids.U, code: SKETCH });
  await cad.waitForTimeout(700);
  const wrong = await runIt();
  check(!wrong.error && wrong.issues.some(x => /DA2/.test(x) && /0x41/.test(x) && /0x40/.test(x)), `a sketch that opens 0x41 is told the INA219 answers at 0x40 (${wrong.issues.filter(x => /DA2/.test(x)).join("; ") || wrong.error || "nothing said"})`);

  // the BOM and the board
  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.filter(q => q.desc === "Integrated circuit").map(q => q.value).join());
  check(/DS18B20/.test(bom) && /INA219/.test(bom) && /PGA2311/.test(bom), `the BOM lists the three chips (${bom})`);
  const fp = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`));
  check(fp.includes("DA1 TO-92-GDV") && fp.includes("DA2 SIP-6") && fp.includes("DA3 DIP-16"), `on the board: the DS18B20 in TO-92, the INA219 module's 6-pin header, the PGA2311 in DIP-16 (${fp.filter(x => /^DA/.test(x)).join(", ")})`);
  const d20 = await cad.evaluate(() => { const f = BoardCore.footprint("DIP-20"); return f ? f.pads.length : 0; });
  check(d20 === 20, `the PT2258's DIP-20 pattern has its 20 pads (${d20})`);
}
