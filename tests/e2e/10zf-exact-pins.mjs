// The pin planner and the notes of a board that runs its built program (mcu-avr.js uses(), mcu-pins.js, cad-mcu.js):
// before the build the Pins panel says what it waits for, after it the last column is what the program does (a
// register through its address, a library's pins), with the lines; a conflict and a stack close to the variables
// are notes under the editor.
import { browser, U, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
const cx = await browser.newContext({ viewport: { width: 1500, height: 900 }, exact: true });
const cad = await cx.newPage();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
// code the interpreter cannot read (a register through its address), and a library with pins of its own
const CODE = "#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);\nvoid setup() {\n  *(volatile uint8_t *)0x2A |= _BV(6);\n  lcd.begin(16, 2);\n  pinMode(A1, INPUT_PULLUP);\n}\nvoid loop() {\n  if (!digitalRead(A1)) *(volatile uint8_t *)0x2B ^= _BV(6);\n  delay(100);\n}\n";
const put = code => cad.evaluate(async code => {
  const C = TubeCAD, S = C.state;
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const mk = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const A = mk("mcu", { board: "uno", code }, 300, 300, "A1"), r = mk("resistor", { r: 330 }, 760, 140, "R1"), l = mk("led", { color: "red" }, 960, 140, "HL1");
  join(A, "D6", "L6"); join(A, "GND", "0"); join(r, "1", "L6"); join(r, "2", "LA"); join(l, "A", "LA"); join(l, "K", "0");
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(A.id); C.commit(); C.fitView(); C.mcu().open(A);
  await new Promise(q => setTimeout(q, 800));
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-ai-close"].forEach(b => { const e = document.getElementById(b); if (e && e.getClientRects().length) e.click(); });
  return A.id;
}, code);
const pins = () => cad.evaluate(() => {
  const $ = x => document.getElementById(x);
  return { status: $("cd-pn-status").textContent, btn: $("btn-cd-pins").textContent, issues: [...document.querySelectorAll("#cd-pn-issues .cd-prob")].map(b => b.textContent),
    rows: Object.fromEntries([...document.querySelectorAll("#cd-pn-rows tr[data-key]")].map(tr => [tr.dataset.key, { wired: tr.children[2].textContent, sketch: tr.children[3].textContent, line: (tr.querySelector("[data-line]") || { dataset: {} }).dataset.line || "" }])),
    problems: [...document.querySelectorAll("#cd-problems .cd-prob")].map(b => b.textContent) };
});
const ran = () => cad.waitForFunction(() => { const T = TubeCAD.state.tran; return !T.job && (T.result || T.error) && !/building/.test(document.getElementById("status-sim").textContent); }, null, { timeout: 240000 });
const runIt = async () => { await cad.fill("#cd-stop", "0.05"); await cad.press("#cd-stop", "Tab"); await cad.click("#btn-cd-run"); await ran(); await cad.waitForTimeout(300); };

await put(CODE);
if (!(await cad.evaluate(() => !document.getElementById("cd-pins").hidden))) await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-pins"));
let p = await pins();
check("before the build the panel shows the wiring and says what it waits for", /only the wiring is shown until the sketch is built/.test(p.status) && p.rows.D6 && /R1/.test(p.rows.D6.wired) && p.rows.D6.sketch === "—", p);

await runIt();
if (!(await cad.evaluate(() => !document.getElementById("cd-pins").hidden))) await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-pins"));
p = await pins();
check("after the build the last column is what the program does: the register written through its address, on its line", /the last column is what the built program does/.test(p.status) && p.rows.D6 && p.rows.D6.sketch === "output" && p.rows.D6.line === "4", { status: p.status, d6: p.rows.D6 });
check("the library's pins are listed as its own, the pull-up input on its line", ["D12", "D11", "D5", "D4", "D3", "D2"].every(k => p.rows[k] && p.rows[k].sketch === "a library's pin") && p.rows.A1 && p.rows.A1.sketch === "input with pull-up" && p.rows.A1.line === "6", p.rows);
check("the pins the program uses with nothing wired are things to check; the wired pin is not said to be untouched", p.issues.some(t => /the sketch uses D12 \(a library's pin\), but nothing is wired to it/.test(t)) && !p.issues.some(t => /D6.*never touches/.test(t)), p.issues);
await cad.click("#cd-pn-rows tr[data-key='D6'] [data-line]");
const caret = await cad.evaluate(() => { const ta = document.getElementById("cd-text"); return ta.value.slice(0, ta.selectionStart).split("\n").length; });
check("a click on the pin's job goes to its line", caret === 4, caret);

// a conflict the program shows (a servo's pin written with analogWrite()), and a stack close to the variables
await put("#include <Servo.h>\nServo s;\nchar big[1850];\nvoid deep(byte n) {\n  volatile char pad[20];\n  pad[0] = n;\n  if (n) deep(n - 1);\n  big[n] = pad[0];\n}\nvoid setup() {\n  s.attach(9);\n  big[0] = 1;\n}\nvoid loop() {\n  analogWrite(9, 100);\n  deep(3);\n  delay(20);\n}\n");
await runIt();
p = await pins();
check("a conflict of the built program is a note under the editor", p.problems.some(t => /D9 drives a servo and is also written with analogWrite\(\)/.test(t)), p.problems);
check("a stack that comes close to the variables is a note as well", p.problems.some(t => /the stack (came within \d+ bytes of|ran into) the sketch's variables/.test(t)), p.problems);

// Russian
await cad.evaluate(() => window.I18n.set("ru")); await cad.waitForTimeout(400);
const ru = await pins();
check("the panel's new words are translated", /последний столбец показывает, что делает собранная программа/.test(ru.status) && ru.problems.some(t => /стек/.test(t)), { status: ru.status, problems: ru.problems });
await cad.evaluate(() => window.I18n.set("en"));
check("no errors on the page", !pageErrors.length, pageErrors);
await cx.close();
