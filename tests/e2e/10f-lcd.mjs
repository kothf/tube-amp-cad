// Displays in the CAD: an Arduino UNO R3 and an LCD 16×2 on its I²C backpack. The operating point shows the
// sketch's text on the symbol, the Transient records the screen and Animate plays it back, the Checks name a
// wrong I²C address, and the BOM lists the module
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const SKETCH = '#include <Wire.h>\n#include <LiquidCrystal_I2C.h>\n\nLiquidCrystal_I2C lcd(0x27, 16, 2);\nint n = 0;\n\nvoid setup() {\n  lcd.init();\n  lcd.backlight();\n  lcd.print("Hello");\n}\n\nvoid loop() {\n  lcd.setCursor(0, 1);\n  lcd.print(n++);\n  delay(100);\n}\n';
  const built = await cad.evaluate(async code => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y) => { const c = C.makeComp(type, params, x, y, 0); S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id);
    const wire = (a, b, hFirst) => C.lRoute(a.x, a.y, b.x, b.y, hFirst !== false).forEach(s => C.addSegment(...s));
    const U = add("mcu", { code }, 300, 300), L = add("lcd", { iface: "i2c" }, 620, 280);
    const g = add("ground", {}, pin(U, "GND").x, pin(U, "GND").y + 40);
    wire(pin(U, "GND"), pin(g, "G"), false); wire(pin(L, "GND"), pin(g, "G"));
    wire(pin(U, "5V"), pin(L, "VCC")); wire(pin(U, "A4"), pin(L, "SDA")); wire(pin(U, "A5"), pin(L, "SCL"));
    S.sel.comps.clear(); S.sel.comps.add(L.id);
    C.commit(); C.fitView(); C.updateInspector();
    return { id: L.id, label: L.label, pins: C.compPins(L).map(p => p.id) };
  }, SKETCH);
  check(built.pins.join() === "GND,VCC,SDA,SCL", `an LCD 16×2 on its I²C backpack has the backpack's four pins (${built.pins})`);

  // the operating point: the screen as the sketch leaves it at its first wait in loop()
  const dc = await cad.evaluate(async ({ id }) => {
    const C = TubeCAD; await C.runSim(); await new Promise(r => setTimeout(r, 800));
    const c = C.state.comps.find(k => k.id === id), l = C.lcdLevel(c, false), s = l.snap;
    let n = 0; if (s) for (let i = 0; i < s.px.length; i++) for (let b = s.px[i]; b; b >>= 1) n += b & 1;
    const issues = C.circuitIssues(); return { err: C.state.sim.error, lit: n, bl: s && s.bl, power: s && s.power, issues: (issues.issues || issues).map(String) };
  }, built);
  check(!dc.err && dc.power && dc.bl > 0.5, `after Simulate the module is powered and its backlight on (${dc.bl})`);
  check(dc.lit > 60, `the symbol shows the text the sketch wrote (${dc.lit} dots lit: "Hello" and "0")`);
  check(!dc.issues.some(t => /HG1|LCD 16×2/.test(t)), `no display problems in the Checks (${dc.issues.filter(t => /LCD/.test(t)).join(" | ") || "none"})`);

  // a Transient run records the screen, frame by frame; Animate plays it back
  const tr = await cad.evaluate(async ({ id }) => {
    const C = TubeCAD; C.transient.setMode("tran"); C.transient.runFor("1.6"); await new Promise(r => setTimeout(r, 300));
    for (let k = 0; k < 600 && (C.state.tran.job || !C.state.tran.result); k++) await new Promise(r => setTimeout(r, 100));
    const d = C.state.tran.result && C.state.tran.result.disp && C.state.tran.result.disp[id];
    return { ok: !!d, frames: d ? d.frames.length : 0, warnings: d ? d.warnings : null };
  }, built);
  check(tr.ok && tr.frames > 3 && tr.warnings.length === 0, `the Transient records the screen as the count goes up (${tr.frames} frames, ${JSON.stringify(tr.warnings)})`);
  const anim = await cad.evaluate(async ({ id }) => {
    const C = TubeCAD; C.setAnim(true); await new Promise(r => setTimeout(r, 1200));
    const c = C.state.comps.find(k => k.id === id), l = C.lcdLevel(c, true); C.setAnim(false); return { time: l.time, has: !!l.snap };
  }, built);
  check(anim.has && anim.time > 0.3 && anim.time < 3.2, `under Animate the run plays back in real time (at ${anim.time.toFixed(2)} s of it)`);

  // the wrong address: the sketch talks to 0x3F, the backpack answers at 0x27
  const wrong = await cad.evaluate(async ({ id }) => {
    const C = TubeCAD, U = C.state.comps.find(k => k.type === "mcu"); U.params.code = U.params.code.replace("0x27", "0x3F"); C.commit();
    await C.runSim(); await new Promise(r => setTimeout(r, 800));
    const issues = C.circuitIssues(); return (issues.issues || issues).map(String).filter(t => /0x3F/.test(t));
  }, built);
  check(wrong.length === 1 && /0x27/.test(wrong[0]), `the Checks name the wrong I²C address (${wrong[0]})`);

  // the BOM
  const bom = await cad.evaluate(() => { const r = TubeCAD.bomData().rows.find(q => /Character LCD/.test(q.desc)); return r && [r.desc, r.value, r.notes || r.rating || ""]; });
  check(bom && /PCF8574 I²C backpack/.test(bom[0]) && bom[1] === "16×2", `the BOM lists the module (${bom})`);
}
