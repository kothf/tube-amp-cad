// Exact AVR mode (mcu-avr.js, cad-mcu.js): the Code tab's choice of what the simulation runs on a board. The built
// program is made by the compiler in the browser, kept in the part, and run by the AVR emulator: Blink's edges at
// the chip's own times, a rebuild after an edit, a sketch that does not build, boards without the
// mode, Russian.
import { cad, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const CODE = "void setup() {\n  Serial.begin(9600);\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(100);\n  digitalWrite(13, LOW);\n  delay(100);\n  Serial.println(millis());\n}\n";
const ids = await cad.evaluate(async code => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  S.comps = []; S.wires = []; S.blocks = [];
  const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const U = put("mcu", { board: "uno", code }, 300, 300, "A1"), r = put("resistor", { r: 330 }, 760, 140, "R1"), l = put("led", { color: "red" }, 960, 140, "HL1");
  const E = put("mcu", { board: "esp32", code: "void setup() {}\nvoid loop() {}\n" }, 300, 900, "A2");
  join(U, "D13", "L13"); join(U, "GND", "0"); join(r, "1", "L13"); join(r, "2", "LA"); join(l, "A", "LA"); join(l, "K", "0"); join(E, "GND", "0");
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.fitView(); C.mcu().open(U);
  await new Promise(q => setTimeout(q, 800));
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-pn-close", "btn-cd-ai-close"].forEach(id => { const b = document.getElementById(id); if (b && b.getClientRects().length) b.click(); });
  return { U: U.id, E: E.id };
}, CODE);
const st = () => cad.evaluate(id => {
  const $ = x => document.getElementById(x), vis = el => !!el && !el.hidden && el.getClientRects().length > 0, c = TubeCAD.state.comps.find(q => q.id === id), T = TubeCAD.state.tran;
  const run = T && T.result && T.result.mcu ? T.result.mcu[id] : null, d = T && T.result ? (T.result.digital || []).find(q => q.name === id + "#D13") : null;
  return { shown: !$("cd-exact-wrap").hidden && vis($("btn-cd-tools")), value: $("cd-exact").value, label: $("cd-exact-wrap").firstChild.textContent.trim(), options: [...$("cd-exact").options].map(o => o.textContent), main: $("status-sim").textContent, status: $("cd-status").textContent,
    problems: [...document.querySelectorAll("#cd-problems .cd-prob")].map(b => b.textContent), exact: !!c.params.exact, hex: (c.params.hex || "").length, fresh: !!c.params.hex && c.params.hexFor === McuAvr.key(c.params.board, c.params.code, c.params.libs),
    run: run ? { exact: run.exact, stale: run.stale, error: run.error, serial: run.serial.map(q => q.s).join(""), warnings: run.warnings } : null, edges: d ? [...d.t].filter((t, i) => i > 0 && d.v[i] < 2).map(t => +t.toFixed(5)) : null,
    build: vis($("cd-build")), bp: document.querySelectorAll("#cd-gutter span.bp").length, serialShown: $("cd-serial").textContent };
}, ids.U);
// every line the status bar shows, kept: the Live simulation started by the same change writes its own
// ("Simulating: 0 %") over a line at once, so a look at the bar can miss the one waited for
await cad.evaluate(() => { const el = document.getElementById("status-sim"); window.__said = [el.textContent]; new MutationObserver(() => window.__said.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true }); });
const forget = () => cad.evaluate(() => { window.__said = []; });
const saidLine = async re => (await cad.waitForFunction(r => window.__said.find(t => new RegExp(r).test(t)) || false, re.source, { timeout: 240000 })).jsonValue();
const ran = () => cad.waitForFunction(() => { const T = TubeCAD.state.tran; return !T.job && (T.result || T.error) && !/building/.test(document.getElementById("status-sim").textContent); }, null, { timeout: 240000 });

let s = await st();
check("the Code tab of a UNO offers what the simulation runs: the sketch (the default) or the built program", s.shown && s.value === "" && s.label === "Simulation runs" && s.options.join("|") === "The sketch (interpreter)|The built program (exact AVR)", s);

// ---- the choice builds the sketch and keeps the program in the part ----
await forget(); await cad.click("#btn-cd-tools").then(() => cad.selectOption("#cd-exact", "1"));
const chosen = await saidLine(/runs its built program|does not build|could not run/);
s = await st(); s.main = chosen;
check("choosing the built program builds the sketch with the compiler, and says so with the program's size", /^A1 runs its built program \(exact AVR\): [\d,]+ bytes, built just now$/.test(s.main), s.main);
check("the program is kept in the part, for the sketch as it is now", s.exact && s.hex > 2000 && s.fresh, { exact: s.exact, hex: s.hex, fresh: s.fresh });
check("the tab's status says what runs", /^Runs the built program \(exact AVR\)/.test(s.status) && !s.problems.length, { status: s.status, problems: s.problems });

// ---- the run: the emulator plays the program with the circuit ----
await cad.fill("#cd-stop", "0.45"); await cad.press("#cd-stop", "Tab");
await cad.click("#btn-cd-run"); await ran();
s = await st();
check("Run sketch runs the built program in the emulator", s.run && s.run.exact === true && !s.run.stale && !s.run.error, s.run);
const gapsOf = e => (e || []).filter(t => t > 1e-3).map((t, i, a) => (i ? +(t - a[i - 1]).toFixed(5) : 0)).slice(1);
const gaps = gapsOf(s.edges);
check("Blink's edges come at the chip's own times: 100 ms and what its calls take (the print of millis() some 0.2 ms)", gaps.length >= 3 && gaps.every(g => g > 0.1 && g < 0.1004) && gaps.some(g => g > 0.10005), { edges: s.edges, gaps });
check("Serial prints millis() as the chip counts it", /^(199|200|201)\r\n(399|400|401)\r\n/.test(s.run.serial), s.run.serial);

// ---- an edit: the program is behind the sketch until the next run builds it ----
await cad.evaluate(() => { const ta = document.getElementById("cd-text"); ta.focus(); ta.value = ta.value.replace(/delay\(100\)/g, "delay(50)"); ta.dispatchEvent(new Event("input", { bubbles: true })); });
await cad.waitForTimeout(1200);
s = await st();
check("after an edit the tab notes that the program is older than the sketch", s.problems.some(p => /The sketch has changed since its program was built: a run from this tab builds it again first/.test(p)) && !s.fresh, s.problems);
await cad.evaluate(() => { window.__was = TubeCAD.state.tran.result; });
await cad.click("#btn-cd-run");
await cad.waitForFunction(() => { const T = TubeCAD.state.tran; return !T.job && T.result && T.result !== window.__was; }, null, { timeout: 240000 });
s = await st();
const gaps2 = gapsOf(s.edges);
check("Run sketch builds it again first: the edges are 50 ms apart now", s.fresh && s.run && s.run.exact && !s.run.stale && gaps2.length >= 6 && gaps2.every(g => g > 0.05 && g < 0.0504), { fresh: s.fresh, gaps2, main: s.main });

// ---- a sketch that does not build ----
await cad.evaluate(() => { const ta = document.getElementById("cd-text"); ta.focus(); ta.value = ta.value.replace("pinMode(13, OUTPUT);", "pinMode(13, OUTPUT)\n  nothing();"); ta.dispatchEvent(new Event("input", { bubbles: true })); });
await cad.waitForTimeout(1200);
await forget(); await cad.click("#btn-cd-run");
const refused = await saidLine(/A1: the sketch does not build/);
s = await st(); s.main = refused;
check("a sketch the compiler refuses does not run: the status says so and the Build pane opens with the compiler's errors", /^A1: the sketch does not build, so its board has no program to run: see the Build pane$/.test(s.main) && s.build, { main: s.main, build: s.build });
check("the tab lists the compiler's errors with their lines", s.problems.some(p => /^Error\s*line \d+/.test(p)) && /error.*: the sketch does not build$/.test(s.status), { problems: s.problems, status: s.status });
await cad.evaluate(() => { const ta = document.getElementById("cd-text"); ta.focus(); ta.value = ta.value.replace("pinMode(13, OUTPUT)\n  nothing();", "pinMode(13, OUTPUT);"); ta.dispatchEvent(new Event("input", { bubbles: true })); const b = document.getElementById("btn-cd-bd-close"); if (b && b.getClientRects().length) b.click(); });
await cad.waitForTimeout(1200);

// ---- breakpoints (the debugger itself: 10zd-exact-debug) ----
await cad.locator("#cd-gutter > span:nth-child(6)").dispatchEvent("mousedown");
s = await st();
check("a click on a line's number sets a breakpoint, and the board still runs its built program", s.bp === 1 && /^Breakpoint on line \d+/.test(s.main) && s.value === "1" && /^Runs the built program \(exact AVR\)/.test(s.status), { bp: s.bp, main: s.main, value: s.value, status: s.status });
await cad.locator("#cd-gutter > span.bp").dispatchEvent("mousedown");
s = await st();
check("the breakpoint taken off", s.bp === 0 && /^Breakpoint taken off line \d+$/.test(s.main), { bp: s.bp, main: s.main });

// ---- Russian, a board without the mode, back to the interpreter ----
await cad.evaluate(() => { window.I18n.set("ru"); }); await cad.waitForTimeout(300);
const ru = await cad.evaluate(() => ({ label: document.getElementById("cd-exact-wrap").firstChild.textContent.trim(), options: [...document.getElementById("cd-exact").options].map(o => o.textContent), title: document.getElementById("cd-exact-wrap").title }));
check("the choice is in Russian with the interface", /[а-я]/i.test(ru.label) && ru.options.every(o => /[а-я]/i.test(o)) && /[а-я]/i.test(ru.title) && !/The sketch|Simulation runs/.test(ru.label + ru.options.join()), ru);
await cad.evaluate(() => { window.I18n.set("en"); }); await cad.waitForTimeout(300);
await cad.evaluate(id => { const S = TubeCAD.state; S.sel.comps.clear(); S.sel.comps.add(id); TubeCAD.mcu().open(S.comps.find(q => q.id === id)); }, ids.E); await cad.waitForTimeout(400);
const esp = await cad.evaluate(() => { const w = document.getElementById("cd-exact-wrap"); return { hidden: w.hidden, rects: w.getClientRects().length, tab: (document.querySelector(".cd-tab.active") || { textContent: "" }).textContent }; });
check("an ESP32 has no such choice: it always runs its sketch", /A2/.test(esp.tab) && (esp.hidden || !esp.rects), esp);
await cad.evaluate(id => { const S = TubeCAD.state; S.sel.comps.clear(); S.sel.comps.add(id); TubeCAD.mcu().open(S.comps.find(q => q.id === id)); }, ids.U); await cad.waitForTimeout(400);
const said = await cad.evaluate(() => { const x = document.getElementById("cd-exact"); x.value = ""; x.dispatchEvent(new Event("change", { bubbles: true })); return document.getElementById("status-sim").textContent; });
await cad.waitForTimeout(400);
s = await st();
check("back to the sketch: the interpreter runs it again, and the program leaves the part", !s.exact && s.hex === 0 && /^A1 runs its sketch in the interpreter again$/.test(said) && /^Ready to run/.test(s.status), { exact: s.exact, hex: s.hex, said, status: s.status });
check("no errors on the page", pageErrors.length === 0, pageErrors);
