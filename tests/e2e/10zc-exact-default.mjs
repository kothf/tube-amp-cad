// The built program is what an Arduino board runs when nothing is chosen (mcu-avr.js wants/hold, cad-mcu.js,
// cad-settings.js), in a context with the app's own settings: the Code tab shows it, a run from another
// instrument before the first build is the interpreter's and says so, Run sketch builds and runs the program,
// a breakpoint hands the board to the interpreter and back, Settings turn the default off, a board's own choice.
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

// a breakpoint hands the board to the interpreter, where the debugger is; without it the program runs again
await cad.waitForTimeout(1200);   // (the Live run that follows the new program has had its say in the status bar)
await cad.locator("#cd-gutter > span:nth-child(6)").dispatchEvent("mousedown");
s = await st();
check("a breakpoint: the interpreter runs the sketch, and the choice stays", s.bp === 1 && s.value === "1" && /with a breakpoint the interpreter runs the sketch, not the built program$/.test(s.main) && /^Ready to run/.test(s.status), { bp: s.bp, value: s.value, main: s.main, status: s.status });
await cad.click("#btn-cd-run"); await ran();
s = await st();
check("the run with a breakpoint is the interpreter's (Run sketch does not stop at breakpoints)", s.run && s.run.exact === false && !s.run.error, s.run);
await cad.locator("#cd-gutter > span.bp").dispatchEvent("mousedown");
await cad.click("#btn-cd-run"); await ran();
s = await st();
check("the breakpoint off: the built program runs again, without a new build", s.bp === 0 && s.run && s.run.exact === true && !s.run.error, { bp: s.bp, run: s.run, main: s.main });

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
await cad.selectOption("#cd-exact", "");
s = await st();
check("The sketch, chosen for this board: kept in the part, the program leaves it", s.param === "false" && s.hex === 0 && /^A1 runs its sketch in the interpreter again$/.test(s.main), s);
await cad.selectOption("#cd-exact", "1");
await cad.waitForFunction(() => /built just now|runs its built program \(exact AVR\)$/.test(document.getElementById("status-sim").textContent), null, { timeout: 240000 });
s = await st();
check("back to the built program: the mark goes, the program is built", s.param === "none" && s.hex > 2000, s);
check("no errors on the page", !pageErrors.length, pageErrors);
await cx.close();
