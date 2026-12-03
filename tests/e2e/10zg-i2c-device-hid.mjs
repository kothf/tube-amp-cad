// A board as another board's I2C device and a Leonardo as a USB keyboard and mouse (mcu-avr.js, sim-digital.js,
// cad-mcu.js), with the built programs: a UNO writes to a second UNO at address 8 and reads its answer; what a
// Leonardo sends as a keyboard and a mouse is listed under the serial monitor.
import { browser, U, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
const cx = await browser.newContext({ viewport: { width: 1500, height: 900 }, exact: true });
const cad = await cx.newPage();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
const MASTER = "#include <Wire.h>\nvoid setup() {\n  Wire.begin();\n  Serial.begin(9600);\n  delay(20);\n  Wire.beginTransmission(8);\n  Wire.write(\"x is \");\n  Wire.write(42);\n  Serial.println(Wire.endTransmission());\n  Wire.beginTransmission(9);\n  Wire.write(1);\n  Serial.println(Wire.endTransmission());\n  delay(5);\n  Wire.requestFrom(8, 6);\n  while (Wire.available()) Serial.print((char)Wire.read());\n  Serial.println();\n}\nvoid loop() {\n}\n";
const DEVICE = "#include <Wire.h>\nvoid got(int n) {\n  while (Wire.available() > 1) Serial.print((char)Wire.read());\n  Serial.println(Wire.read());\n}\nvoid asked() {\n  Wire.write(\"hello \");\n}\nvoid setup() {\n  Wire.begin(8);\n  Wire.onReceive(got);\n  Wire.onRequest(asked);\n  Serial.begin(9600);\n}\nvoid loop() {\n  delay(100);\n}\n";
const HID = "#include <HID.h>\nstatic void keys(byte mods, byte k) {\n  byte r[8] = { mods, 0, k, 0, 0, 0, 0, 0 };\n  HID().SendReport(2, r, 8);\n  byte z[8] = { 0 };\n  HID().SendReport(2, z, 8);\n}\nstatic void mouse(byte b, int8_t x, int8_t y, int8_t w) {\n  byte r[4] = { b, (byte)x, (byte)y, (byte)w };\n  HID().SendReport(1, r, 4);\n}\nvoid setup() {\n  HID();\n  delay(100);\n  keys(2, 0x0b); keys(0, 0x0c); keys(0, 0x28);\n  keys(1, 0x06);\n  mouse(0, 40, -10, 0); mouse(1, 0, 0, 0); mouse(0, 0, 0, 0);\n}\nvoid loop() {\n}\n";
const put = (boards, pulls) => cad.evaluate(async ({ boards, pulls }) => {
  const C = TubeCAD, S = C.state;
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const mk = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const made = boards.map((b, i) => { const A = mk("mcu", { board: b.board, code: b.code }, 300 + 700 * i, 300, "A" + (i + 1)); join(A, "GND", "0"); (b.pins || []).forEach(([pid, net]) => join(A, pid, net)); return A; });
  if (pulls) {
    const v = mk("vdc", { v: 5 }, 300, 760, "V1"); join(v, "+", "P5"); join(v, "-", "0");
    pulls.forEach((net, i) => { const r = mk("resistor", { r: 4700 }, 700 + 200 * i, 760, "R" + (i + 1)); join(r, "1", "P5"); join(r, "2", net); });
  }
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(made[0].id); C.commit(); C.fitView(); C.mcu().open(made[0]);
  await new Promise(q => setTimeout(q, 800));
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-ai-close"].forEach(b => { const e = document.getElementById(b); if (e && e.getClientRects().length) e.click(); });
  return made.map(m => m.id);
}, { boards, pulls });
const ran = () => cad.waitForFunction(() => { const T = TubeCAD.state.tran; return !T.job && (T.result || T.error) && !/building/.test(document.getElementById("status-sim").textContent); }, null, { timeout: 240000 });
const runIt = async t => { await cad.fill("#cd-stop", String(t)); await cad.press("#cd-stop", "Tab"); await cad.click("#btn-cd-run"); await ran(); await cad.waitForTimeout(300); };
const printed = id => cad.evaluate(id => { const r = TubeCAD.state.tran.result; return r && r.mcu && r.mcu[id] ? r.mcu[id].serial.map(q => q.s).join("") : null; }, id);

// -- a UNO talks to a second UNO at address 8
const [a1, a2] = await put([{ board: "uno", code: MASTER, pins: [["A4", "SDA"], ["A5", "SCL"]] }, { board: "uno", code: DEVICE, pins: [["A4", "SDA"], ["A5", "SCL"]] }], ["SDA", "SCL"]);
await runIt(0.12);
const m = await printed(a1), d = await printed(a2);
check("the device's onReceive() gets what the first board wrote", d === "x is 42\r\n", d);
check("the write is acknowledged (0), an address nobody has is not (2), and requestFrom() reads what onRequest() wrote", m === "0\r\n2\r\nhello \r\n", m);
const warns = await cad.evaluate(id => TubeCAD.state.tran.result.mcu[id].warnings, a1);
check("no warning about the bus", !warns.some(w => /I2C|SDA|SCL|answers/.test(w)), warns);

// -- a Leonardo as a keyboard and a mouse
await put([{ board: "leonardo", code: HID }]);
await runIt(0.3);
const hid = await cad.evaluate(() => { const b = document.getElementById("cd-hid"); return { shown: !b.hidden && b.getClientRects().length > 0, text: document.getElementById("cd-hid-log").textContent, head: b.querySelector("b").textContent, note: document.getElementById("cd-serial-note").textContent }; });
check("what the board typed and did with the mouse is listed under the serial monitor", hid.shown && hid.text === "Keyboard: Hi[Enter]\nKeyboard: [Ctrl+C]\nMouse: moved 40 right, 10 up\nMouse: left click", hid);
check("the monitor does not say that nothing was printed", !/printed nothing|prints nothing/.test(hid.note), hid.note);
await cad.evaluate(() => window.I18n.set("ru")); await cad.waitForTimeout(400);
const ru = await cad.evaluate(() => document.querySelector("#cd-hid b").textContent);
check("the heading is translated", ru === "Как клавиатура и мышь USB", ru);
await cad.evaluate(() => window.I18n.set("en"));
// a board with no keyboard in its sketch shows no such list
await put([{ board: "uno", code: "void setup() { Serial.begin(9600); Serial.println(1); }\nvoid loop() {}\n" }]);
await runIt(0.05);
check("a sketch that is no keyboard shows no list", await cad.evaluate(() => document.getElementById("cd-hid").hidden));
check("no errors on the page", !pageErrors.length, pageErrors);
await cx.close();
