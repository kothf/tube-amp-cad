// The built program is what an Arduino board runs when nothing is chosen (mcu-avr.js wants/hold, cad-mcu.js,
// cad-settings.js), in a context with the app's own settings: the Code tab shows it, a run from another
// instrument before the first build is the interpreter's and says so, Run sketch builds and runs the program,
// Settings turn the default off, a board's own choice.
import { browser, U, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
const cx = await browser.newContext({ viewport: { width: 1500, height: 900 }, exact: true });
const cad = await cx.newPage();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
const CODE = "void setup() {\n  Serial.begin(9600);\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(100);\n  digitalWrite(13, LOW);\n  delay(100);\n  Serial.println(millis());\n}\n";
const id = await cad.evaluate(async code => {
  const C = TubeCAD, S = C.state;
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  S.comps = []; S.wires = []; S.blocks = [];
  const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const A = put("mcu", { board: "uno", code }, 300, 300, "A1"), r = put("resistor", { r: 330 }, 760, 140, "R1"), l = put("led", { color: "red" }, 960, 140, "HL1");
  join(A, "D13", "L13"); join(A, "GND", "0"); join(r, "1", "L13"); join(r, "2", "LA"); join(l, "A", "LA"); join(l, "K", "0");
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(A.id); C.commit(); C.fitView(); C.mcu().open(A);
  await new Promise(q => setTimeout(q, 800));
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-pn-close", "btn-cd-ai-close"].forEach(b => { const e = document.getElementById(b); if (e && e.getClientRects().length) e.click(); });
  return A.id;
}, CODE);
const st = () => cad.evaluate(id => {
  const $ = x => document.getElementById(x), c = TubeCAD.state.comps.find(q => q.id === id), T = TubeCAD.state.tran;
  const run = T && T.result && T.result.mcu ? T.result.mcu[id] : null, d = T && T.result ? (T.result.digital || []).find(q => q.name === id + "#D13") : null;
  return { value: $("cd-exact").value, main: $("status-sim").textContent, status: $("cd-status").textContent, problems: [...document.querySelectorAll("#cd-problems .cd-prob")].map(b => b.textContent),
    param: c.params.exact === undefined ? "none" : String(c.params.exact), hex: (c.params.hex || "").length, bp: document.querySelectorAll("#cd-gutter span.bp").length,
    run: run ? { exact: run.exact, error: run.error, warnings: run.warnings } : null, edges: d ? [...d.t].filter((t, i) => i > 0 && d.v[i] < 2).map(t => +t.toFixed(5)) : null };
}, id);
const ran = () => cad.waitForFunction(() => { const T = TubeCAD.state.tran; return !T.job && (T.result || T.error) && !/building/.test(document.getElementById("status-sim").textContent); }, null, { timeout: 240000 });

let s = await st();
check("a new UNO runs its built program: the Code tab shows it, and the part carries no choice of its own", s.value === "1" && s.param === "none" && s.hex === 0, s);
check("with no program yet, the tab says that a run from it builds one", s.problems.some(p => /The program is not built yet: a run from this tab builds it first/.test(p)), s.problems);

// a run from another instrument, before any build: the interpreter stands in, and says so
await cad.evaluate(() => { const C = TubeCAD; C.transient.setMode("tran"); C.transient.runFor("0.45"); }); await ran();
s = await st();
check("a transient run before the first build is the interpreter's, with a note", s.run && s.run.exact === false && !s.run.error && s.run.warnings.some(w => /the interpreter runs the sketch: its program is not built yet/.test(w)) && s.edges && s.edges.length >= 3, s.run);

// Run sketch builds the program and runs it
await cad.fill("#cd-stop", "0.45"); await cad.press("#cd-stop", "Tab");
await cad.click("#btn-cd-run"); await ran();
s = await st();
const gaps = (s.edges || []).slice(1).map((t, i) => +(t - s.edges[i]).toFixed(5)).filter(g => g > 0);
check("Run sketch builds the program and the emulator runs it: the edges are the chip's own", s.run && s.run.exact === true && !s.run.error && s.hex > 2000 && s.param === "none" && gaps.length >= 3 && gaps.every(g => g > 0.1 && g < 0.1003), { run: s.run, hex: s.hex, gaps });
check("the tab's status says what runs", /^Runs the built program \(exact AVR\)/.test(s.status), s.status);

// Settings turn the default off, and on again
await cad.evaluate(() => CadSettings.openDialog());
const row = await cad.evaluate(() => { const e = document.getElementById("set-mcu-exact"); return { checked: e.checked, text: e.closest("label").textContent.slice(0, 40), shown: e.getClientRects().length > 0 }; });
check("Settings have the switch, on by default", row.checked && row.shown && /^Arduino boards run their built program/.test(row.text), row);
await cad.click("#set-mcu-exact");
s = await st();
check("off: the board runs its sketch in the interpreter, with no mark in the part", s.value === "" && s.param === "none" && /^Ready to run/.test(s.status), s);
await cad.click("#set-mcu-exact");
s = await st();
check("on again: the built program", s.value === "1" && /^Runs the built program/.test(s.status), s);
await cad.evaluate(() => CadSettings.close());

// a board's own choice against the default is kept in the part
await cad.click("#btn-cd-tools").then(() => cad.selectOption("#cd-exact", ""));
s = await st();
check("The sketch, chosen for this board: kept in the part, the program leaves it", s.param === "false" && s.hex === 0 && /^A1 runs its sketch in the interpreter again$/.test(s.main), s);
await cad.click("#btn-cd-tools").then(() => cad.selectOption("#cd-exact", "1"));
await cad.waitForFunction(() => /built just now|runs its built program \(exact AVR\)$/.test(document.getElementById("status-sim").textContent), null, { timeout: 240000 });
s = await st();
check("back to the built program: the mark goes, the program is built", s.param === "none" && s.hex > 2000, s);
// the bare ATtiny85 has a build too (ATTinyCore): its program runs by default, Serial is its software port on PB0,
// and Upload says how a chip without a bootloader is written
const tid = await cad.evaluate(async () => {
  const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; S.blocks = [];
  const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const A = put("mcu", { board: "attiny85", code: "void setup() {\n  Serial.begin(9600);\n  pinMode(4, OUTPUT);\n  Serial.println(\"tiny\");\n}\nvoid loop() {\n  digitalWrite(4, HIGH);\n  delay(100);\n  digitalWrite(4, LOW);\n  delay(100);\n}\n" }, 300, 300, "A1");
  const v = put("vdc", { v: 5 }, 100, 300, "GB1"), r = put("resistor", { r: 330 }, 760, 140, "R1"), l = put("led", { color: "red" }, 960, 140, "HL1");
  join(A, "D4", "L1"); join(A, "GND", "0"); join(A, "VCC", "V5"); join(v, "+", "V5"); join(v, "-", "0"); join(r, "1", "L1"); join(r, "2", "LA"); join(l, "A", "LA"); join(l, "K", "0");
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(A.id); C.commit(); C.fitView(); C.mcu().open(A);
  await new Promise(q => setTimeout(q, 800));
  return A.id;
});
const pre = await cad.evaluate(() => ({ value: document.getElementById("cd-exact").value, off: document.getElementById("cd-exact").disabled }));
check("an ATtiny85 runs its built program by default as well", pre.value === "1" && !pre.off, pre);
await cad.fill("#cd-stop", "0.45"); await cad.press("#cd-stop", "Tab");
await cad.click("#btn-cd-run"); await ran();
const t = await cad.evaluate(id => { const T = TubeCAD.state.tran, m = T.result.mcu[id], d = T.result.digital.find(q => q.name === id + "#D4"); return { exact: m.exact, error: m.error, serial: m.serial.map(q => q.s).join(""), edges: [...d.t].filter((x, i) => i > 0 && d.v[i] < 2).map(x => +x.toFixed(5)), status: document.getElementById("cd-status").textContent, hex: (TubeCAD.state.comps.find(q => q.id === id).params.hex || "").length }; }, tid);
const tg = t.edges.slice(2).map((x, i) => +(x - t.edges[i + 1]).toFixed(5));   // (from the first HIGH on: before it the line is sent)
check("the ATtiny85's program is built and run: pin 4 every 100 ms by the chip's own clock, the monitor reads PB0's bits", t.exact === true && !t.error && t.hex > 1000 && tg.length >= 3 && tg.every(g => g > 0.0995 && g < 0.1015) && t.serial === "tiny\r\n" && /^Runs the built program \(exact AVR\)/.test(t.status), t);
await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-build")); await cad.waitForSelector("#btn-cd-bd-up", { state: "visible" });
await cad.click("#btn-cd-bd-up");
await cad.waitForFunction(() => !document.getElementById("cd-bd-up-status").hidden, null, { timeout: 60000 });
const up = await cad.evaluate(() => document.getElementById("cd-bd-up-status").textContent);
check("Upload for a chip with no bootloader says how to write it", /^(The ATtiny85.* has no bootloader: it is written through its SPI pins by a programmer\. Save \.hex.*avrdude -c usbasp -p attiny85 -U flash:w:sketch\.hex|This browser cannot reach a USB serial port)/.test(up), up);
check("no errors on the page", !pageErrors.length, pageErrors);
await cx.close();
