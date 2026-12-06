// Motors and encoders in the CAD: the palette offers them; an Arduino UNO R3 reads an AS5600 over I²C and drives a
// 4-wire PWM fan's speed with analogWrite; the inspectors follow; every new motor and encoder sits on one sheet
// with no clash; the BOM and the board know them
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const built = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state;
    if (C.mcu().live.on) C.mcu().stopLive();
    S.comps = []; S.wires = [];
    const add = (type, params, x, y, label) => { const c = C.makeComp(type, params, x, y, 0); if (label) c.label = label; S.comps.push(c); return c; };
    const to = (c, id, net) => {
      const p = C.compPins(c).find(q => q.id === id), xs = C.compPins(c).map(q => q.x), side = c.type !== "mcu" || p.x === Math.min(...xs) || p.x === Math.max(...xs), dx = side ? Math.sign(p.x - c.x) || 1 : 0, dy = side ? 0 : Math.sign(p.y - c.y) || 1;
      C.addSegment(p.x, p.y, p.x + dx * 20, p.y + dy * 20); S.comps.push(C.makeComp("netlabel", { name: net }, p.x + dx * 20, p.y + dy * 20, dx > 0 ? 0 : dx < 0 ? 2 : dy > 0 ? 1 : 3));
    };
    const code = `#include <Wire.h>
void setup() { Serial.begin(9600); Wire.begin(); pinMode(9, OUTPUT); analogWrite(9, 128);
  Wire.beginTransmission(0x36); Wire.write(0x0B); Wire.endTransmission(); Wire.requestFrom(0x36, 1); Serial.println(Wire.read(), HEX); }
void loop() {}`;
    const U = add("mcu", { code }, 300, 480, "A1"), AS = add("chip", { model: "AS5600", angle: 90 }, 700, 200, "DA1"), F = add("fan", { model: "NF-A12x25-PWM" }, 940, 120, "M1"), VM = add("vdc", { v: 12 }, 1120, 420, "G1"), XG = add("resistor", { r: 0.001 }, 700, 400, "R1");
    add("ground", {}, 760, 420); C.addSegment(C.compPins(XG).find(p => p.id === "2").x, 400, 760, 400); C.addSegment(760, 400, 760, 420);
    [[U, "GND", "GNDN"], [XG, "1", "GNDN"], [VM, "-", "GNDN"], [VM, "+", "VM"], [F, "V+", "VM"], [F, "GND", "GNDN"], [U, "D9", "PWM"], [F, "PWM", "PWM"],
      [U, "5V", "VCC"], [AS, "VCC", "VCC"], [AS, "GND", "GNDN"], [U, "A4", "SDA"], [AS, "SDA", "SDA"], [U, "A5", "SCL"], [AS, "SCL", "SCL"]].forEach(([c, id, n]) => to(c, id, n));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    const leaf = re => [...document.querySelectorAll("#palette *")].filter(e => !e.children.length && re.test(e.textContent.trim())).length;
    return { ids: { U: U.id, AS: AS.id, F: F.id }, problems: C.mcu().check().map(p => p.msg), issues: C.circuitIssues().map(String),
      pal: [/^AS5600/, /^Optical encoder/, /^Gear motor with encoder/, /^Brushless/, /^AC motor/, /^Synchronous/, /^Solenoid/, /^Fan /, /^Servo FS90R/].map(leaf) };
  });
  check(built.problems.length === 0, `the sketch has no problems (${built.problems.join("; ") || "none"})`);
  check(built.issues.length === 0, `the Checks have nothing against the circuit, the fan's tach and the AS5600's OUT left open (${built.issues.join("; ") || "nothing"})`);
  check(built.pal.every(n => n >= 1), `the palette offers the AS5600, encoders, motors, solenoid, fans and the FS90R (${built.pal.join(", ")})`);

  const run = await cad.evaluate(async ids => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = "1.5"; st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    if (!S.tran.result) return { error: S.tran.error || "no result" };
    const insp = async id => { S.sel.comps.clear(); S.sel.comps.add(id); C.updateInspector && C.updateInspector(); await new Promise(r => setTimeout(r, 200)); return document.getElementById("inspector").textContent.replace(/\s+/g, " "); };
    return { ser: document.getElementById("cd-serial").textContent.trim(), fan: await insp(ids.F), as: await insp(ids.AS) };
  }, built.ids);
  check(!run.error && run.ser.split("\n")[0].trim() === "20", `the sketch reads the AS5600's STATUS: magnet in place (${run.error || run.ser.split("\n")[0]})`);
  check(!run.error && /PWM duty\s*50 %/.test(run.fan) && /Speed\s*\d+ turns a minute/.test(run.fan), `the fan's inspector shows its speed and the 50 % duty (${(/Speed.{0,120}/.exec(run.fan || "") || ["nothing"])[0]})`);

  // every new motor and encoder on one sheet: symbols drawn inside their boxes, the BOM and the board
  const all = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state;
    S.comps = []; S.wires = [];
    [["fan", {}], ["fan", { model: "NF-A12x25-PWM" }], ["encmotor", {}], ["optenc", {}], ["bldc", {}], ["bldc", { model: "A2212-1000KV" }], ["acmotor", {}], ["acmotor", { model: "PSC-230V-25W" }], ["acmotor", { model: "9904-111-31813" }],
      ["solenoid", {}], ["chip", { model: "AS5600" }], ["servo", { model: "FS90R" }]].forEach(([t, p], i) => S.comps.push(C.makeComp(t, p, 200 + (i % 4) * 220, 200 + Math.floor(i / 4) * 200, 0)));
    C.commit(); C.fitView();
    await new Promise(r => setTimeout(r, 300));
    return { bom: TubeCAD.bomData().rows.map(q => `${q.desc} ${q.value}`).join("; "), fp: BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`) };
  });
  if (process.env.SHOT) await cad.screenshot({ path: process.env.SHOT });
  check(["Fan", "AC motor", "Solenoid", "AS5600", "A2123-HBT", "E6B2"].every(w => all.bom.includes(w)), `the BOM lists them (${all.bom.slice(0, 300)})`);
  check(all.fp.length >= 11 && all.fp.every(x => !/undefined/.test(x)), `each has a footprint on the board (${all.fp.join(", ")})`);
}
