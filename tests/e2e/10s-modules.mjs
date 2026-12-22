// Ready-made modules in the Code tab: Module… opens a window with the modules and the board pins each would
// take; Place on the sheet puts the module down as a block, wired to the board by named connectors.
import { cad, check } from "./harness.mjs";

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const win = () => cad.evaluate(() => { const $ = id => document.getElementById(id), box = $("module-modal"), cv = $("mod-preview");
  let ink = 0; if (cv && cv.width) { const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; for (let i = 3; i < d.length; i += 4 * 97) if (d[i]) ink++; }
  return { open: !box.hidden, board: $("mod-board").textContent, picked: (box.querySelector(".mod-item[aria-selected='true']") || {}).textContent || "", items: box.querySelectorAll(".mod-item").length, focus: document.activeElement ? (document.activeElement.id || document.activeElement.className || document.activeElement.textContent) : "",
    name: ($("mod-name") || {}).textContent || "", rows: [...box.querySelectorAll(".mod-pins tbody tr")].map(tr => { const s = tr.querySelector("select"); return `${tr.querySelector("th").textContent}=${s ? s.value : tr.querySelector("td").textContent.trim()}`; }),
    invalid: [...box.querySelectorAll(".mod-pin[aria-invalid='true']")].map(s => s.dataset.i), sum: $("mod-sum") && !$("mod-sum").hidden ? $("mod-sum").textContent : "", block: (box.querySelector(".mod-block") || {}).textContent || "", canPlace: !$("btn-mod-place").disabled, ink }; });
const sheet = () => cad.evaluate(() => { const C = TubeCAD, S = C.state, T = C.topo(), U = S.comps.find(c => c.type === "mcu");
  const conns = S.comps.filter(c => c.type === "offsheet").map(c => ({ name: c.params.name, mine: !!c.block, net: T.pinNet.get(c.id + ":1") }));
  const on = pin => { const n = T.pinNet.get(U.id + ":" + pin); return [...new Set(conns.filter(k => k.net === n).map(k => k.name))].join("+"); };
  return { conns, on: Object.fromEntries(["5V", "3V3", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "D9", "A0"].map(p => [p, on(p)])), grounded: T.hasGround && T.pinNet.get(U.id + ":GND") === 0, blocks: S.blocks.map(b => b.id), copies: new Set(S.comps.filter(c => c.block).map(c => c.block.i)).size,
    status: document.getElementById("status-sim").textContent, placing: !!S.placingBlock, labels: S.comps.filter(c => c.block && c.label).map(c => c.label) }; });
// a click on the sheet at a point of the drawing
const clickAt = async (wx, wy) => { const p = await cad.evaluate(([wx, wy]) => { const v = TubeCAD.state.view, r = document.getElementById("cad").getBoundingClientRect(); return [r.left + wx * v.scale + v.ox, r.top + wy * v.scale + v.oy]; }, [wx, wy]); await cad.mouse.move(p[0], p[1]); await cad.mouse.click(p[0], p[1]); await cad.waitForTimeout(350); };
const setCode = code => cad.evaluate(async code => { const ta = document.getElementById("cd-text"); ta.value = code; ta.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 900)); return TubeCAD.mcu().check().filter(p => p.level === "error").length; }, code);
async function test(script) {
  if (await cad.evaluate(() => document.getElementById("cd-test").hidden)) { await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-test")); await cad.waitForTimeout(200); }
  await cad.fill("#cd-test-text", script);
  await cad.click("#btn-cd-test-run");
  await cad.waitForFunction(() => { const T = TubeCAD.mcu().test; return !T.pending && (T.rows || T.error || T.errors.length); }, null, { timeout: 120000 });
  await cad.waitForTimeout(300);
  return cad.evaluate(() => { const T = TubeCAD.mcu().test; return T.rows ? [...document.querySelectorAll("#cd-test-out li")].map(li => (li.className === "ok" ? "pass" : li.className === "bad" ? "fail:" + (li.querySelector(".cd-t-got") ? li.querySelector(".cd-t-got").textContent : "") : "note")).join(",") : (T.error || T.errors.join("; ")); });
}
const start = board => cad.evaluate(async board => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const U = C.makeComp("mcu", { board }, 200, 300, 0); U.label = "U1"; S.comps.push(U);
  C.commit(); S.view.scale = 1; S.view.ox = 60; S.view.oy = 20; C.mcu().open(U); await new Promise(r => setTimeout(r, 600));
}, board);

{
  await start("uno");
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-module")); await cad.waitForTimeout(250);
  const a = await win();
  check(a.open && /U1 \(Arduino UNO R3\)/.test(a.board) && a.items === 10 && a.picked === "Relay module, 1 channel" && /mod-item/.test(a.focus), "Module… opens the window for this board, the first module picked and focused");
  check(a.rows.join() === "VCC=5V,IN=D4,GND=GND" && a.canPlace && a.ink > 20, "the relay board's pins: 5V for its coil, a free output for IN, and its drawing in the preview");
  await cad.keyboard.press("ArrowDown"); await cad.waitForTimeout(150);
  const b = await win();
  check(b.picked === "MOSFET switch module" && /MOSFET/.test(b.name) && /^SIG=D(3|5|6|9|10|11),GND=GND$/.test(b.rows.join()), "arrow down picks the next module; a PWM pin is offered for the MOSFET's gate");
  // two pins of the encoder on one board pin: said at the field when Place is pressed, nothing placed
  await cad.evaluate(() => TubeCAD.modules().pick("encoder")); await cad.waitForTimeout(150);
  const e0 = await win();
  check(e0.rows.join() === "SW=D4,CLK=D2,VCC=5V,DT=D7,GND=GND" || new Set(e0.rows.slice(0, 4).map(r => r.split("=")[1])).size === 4, "the encoder's three signals get three different pins, the clock an interrupt pin");
  check(e0.rows[1] === "CLK=D2", "CLK is put on D2");
  await cad.selectOption("#mod-pin-3", "D2"); await cad.waitForTimeout(150);
  await cad.click("#btn-mod-place"); await cad.waitForTimeout(200);
  const e1 = await win(), s1 = await sheet();
  check(e1.open && !s1.placing && /DT and CLK cannot share D2/.test(e1.sum) && e1.invalid.includes("3") && e1.focus === "mod-pin-3", "DT on the clock's pin: Place says so at the field and stays in the window");
  await cad.keyboard.press("Escape"); await cad.waitForTimeout(150);
  const e2 = await win();
  check(!e2.open && e2.focus === "btn-cd-tools", "Esc closes the window and the focus is back on Tools ▾ (which holds Module…)");
}
{
  // the relay board placed: wired by name, its sketch switches the relay in a test
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-module")); await cad.waitForTimeout(200);
  await cad.evaluate(() => TubeCAD.modules().pick("relay1")); await cad.waitForTimeout(150);
  await cad.click("#btn-mod-place"); await cad.waitForTimeout(200);
  const p = await sheet(), w = await win();
  check(!w.open && p.placing && p.blocks.join() === "module-relay1", "Place on the sheet closes the window and the module follows the pointer");
  await clickAt(800, 300);
  const s = await sheet();
  check(!s.placing && s.copies === 1 && s.on.D4 === "RELAY" && s.on["5V"] === "+5V" && s.grounded, "one click puts it down: RELAY on D4, 5V on the board's 5V pin, the board's GND grounded");
  check(s.conns.filter(k => k.mine).map(k => k.name).sort().join() === "+5V,RELAY" && s.labels.includes("K1") && s.labels.includes("U1") === false, "the module's own connectors carry the nets' names");
  const told = await cad.evaluate(() => document.getElementById("cd-undo").textContent);
  check(/Relay module, 1 channel” is wired to U1: RELAY on D4; supply from 5V\. Write the pin names/.test(told), "the Code tab says what went where, with a button for the pin names: " + told.slice(0, 90));
  await cad.click("#cd-undo [data-act='consts']"); await cad.waitForTimeout(300);
  const code = await cad.evaluate(() => document.getElementById("cd-text").value);
  check(/const int RELAY = 4;/.test(code), "Write the pin names puts const int RELAY = 4; into the sketch");
  await setCode("const int RELAY = 4;\nvoid setup() {\n  digitalWrite(RELAY, HIGH);\n  pinMode(RELAY, OUTPUT);\n}\nvoid loop() {\n  delay(300);\n  digitalWrite(RELAY, LOW);\n  delay(300);\n  digitalWrite(RELAY, HIGH);\n}\n");
  const run = await test("at 0.2 s: expect K1 off\nat 0.5 s: expect K1 on\nat 0.8 s: expect K1 off\n");
  check(run === "pass,pass,pass", "the sketch pulls IN low and the relay of the module pulls in, then lets go: " + run);
  // a second relay board: the next free pin, a name of its own, the 5V connector that is there already
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-module")); await cad.waitForTimeout(250);
  const w2 = await win();
  check(w2.rows.join() === "VCC=5V,IN=D7,GND=GND" || /^VCC=5V,IN=D(?!4)\d+,GND=GND$/.test(w2.rows.join()), "a second relay board is offered another pin, not D4: " + w2.rows.join());
  const pin2 = w2.rows[1].split("=")[1];
  await cad.evaluate(() => { const v = TubeCAD.state.view; v.scale = 0.5; v.ox = 40; v.oy = 10; });
  await cad.click("#btn-mod-place"); await cad.waitForTimeout(200); await clickAt(800, 760);
  const s2 = await sheet();
  check(s2.copies === 2 && s2.on[pin2] === "RELAY_2" && s2.on.D4 === "RELAY" && s2.conns.filter(k => !k.mine && k.name === "+5V").length === 1 && s2.labels.includes("K2"), "the second copy is K2 on RELAY_2; 5V keeps its one connector on the board");
}
{
  // the LCD keypad shield: its own pins, so not while one of them is in use, and not on an ESP32
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-module")); await cad.waitForTimeout(200);
  await cad.evaluate(() => TubeCAD.modules().pick("lcdkeypad")); await cad.waitForTimeout(200);
  const a = await win();
  check(/D[47] is already in use/.test(a.rows.length ? await cad.evaluate(() => document.querySelector("#module-modal .mod-err").textContent) : "") && /cannot go on while its pins are in use/.test(a.sum) && !a.canPlace, "with the relay on D4 the shield cannot go on: the row and the summary say why, Place is off");
  await cad.keyboard.press("Escape");
  await start("uno");
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-module")); await cad.waitForTimeout(200);
  await cad.evaluate(() => TubeCAD.modules().pick("lcdkeypad")); await cad.waitForTimeout(200);
  const b = await win();
  check(b.canPlace && b.rows.length === 9 && b.rows[0] === "+5V=5V" && b.rows[1] === "A0=A0" && b.rows[7] === "D8=D8" && !b.sum, "on a bare UNO the shield's fixed pins are listed, its 5V once, and it can be placed: " + b.rows.join());
  await cad.click("#btn-mod-place"); await cad.waitForTimeout(200); await clickAt(900, 400);
  const s = await sheet();
  check(s.on.A0 === "KEYS" && s.on.D8 === "LCD_RS" && s.on.D9 === "LCD_E" && s.on.D4 === "LCD_D4" && s.on.D7 === "LCD_D7" && s.on["5V"] === "+5V", "placed: KEYS on A0, LCD_RS on D8, LCD_E on D9, LCD_D4…D7 on D4…D7");
  await setCode("#include <LiquidCrystal.h>\nLiquidCrystal lcd(8, 9, 4, 5, 6, 7);\nvoid setup() {\n  lcd.begin(16, 2);\n  lcd.print(\"Keys:\");\n  Serial.begin(9600);\n}\nvoid loop() {\n  Serial.println(analogRead(A0));\n  delay(100);\n}\n");
  const lcd = { rows: await test("at 0.25 s: press S3 for 0.3 s\nat 0.2 s: expect V(KEYS) > 4.9 V\nat 0.45 s: expect V(KEYS) > 1.5 V\nat 0.45 s: expect V(KEYS) < 1.7 V\nby 0.6 s: expect serial \"1023\"\n") };
  check(lcd.rows === "note,pass,pass,pass,pass", "a LiquidCrystal sketch runs on it; DOWN held puts about 1.6 V on A0 through the ladder: " + lcd.rows);
  await start("esp32");
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-module")); await cad.waitForTimeout(200);
  await cad.evaluate(() => TubeCAD.modules().pick("lcdkeypad")); await cad.waitForTimeout(200);
  const c = await win();
  check(/A shield plugs on an UNO's headers/.test(c.block) && !c.canPlace && !c.rows.length, "on an ESP32 the shield says it does not fit and cannot be placed");
  await cad.evaluate(() => TubeCAD.modules().pick("joystick")); await cad.waitForTimeout(200);
  const j = await win();
  check(j.canPlace && /^VCC=3V3/.test(j.rows[0]) && /^VRX=IO\d+$/.test(j.rows[1]) && /^SW=IO\d+$/.test(j.rows[3]), "a joystick on the ESP32: fed from 3V3, its axes on analogue pins: " + j.rows.join());
  await cad.click("#btn-mod-cancel");
}
