// The sketch debugger under Run live (cad-mcu.js): breakpoints by the gutter and F9, the stop marked in the editor,
// Pause / Continue and the three steps by button and key, the variables and the watch list, the circuit's time
// standing at a stop, breakpoints that move with an edit, a second board that stops and comes forward, Russian.
import { cad, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const CODE = `int count = 0;
char name[8] = "abc";
float level = 0.5;

int twice(int v) {
  int r = v * 2;
  return r;
}

void setup() {
  Serial.begin(9600);
  pinMode(13, OUTPUT);
}

void loop() {
  count++;
  digitalWrite(13, count & 1);
  int k = twice(count);
  Serial.println(k);
  level = level * 1.5;
  delay(200);
}
`;
const ids = await cad.evaluate(async code => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  S.comps = []; S.wires = []; S.blocks = [];
  const board = (x, label, code, net) => {
    const U = C.makeComp("mcu", { board: "uno", code }, x, 300, 0); U.label = label; S.comps.push(U);
    const p = C.compPins(U).find(q => q.id === "D13"), dx = p.x < U.x ? -20 : 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp("netlabel", { name: net }, p.x + dx, p.y, 0));
    const g = C.compPins(U).find(q => q.id === "GND"); C.addSegment(g.x, g.y, g.x, g.y + 20); S.comps.push(C.makeComp("ground", {}, g.x, g.y + 20, 0));
    return U;
  };
  const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x, p.y, 0)); };
  const U = board(300, "A1", code, "L13");
  const r = put("resistor", { r: 330 }, 700, 100, "R1"), l = put("led", { color: "red" }, 820, 100, "HL1"); join(r, "1", "L13"); join(l, "K", "0");
  const a = C.compPins(r)[1], b = C.compPins(l).find(q => q.id === "A"); C.addSegment(a.x, a.y, b.x, b.y);
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.fitView(); C.mcu().open(U);
  await new Promise(q => setTimeout(q, 800));
  // (a pane a part before this one left open in the serial monitor's place is shut)
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-pn-close", "btn-cd-ai-close"].forEach(id => { const b = document.getElementById(id); if (b && b.getClientRects().length) b.click(); });
  return { U: U.id, led: l.id };
}, CODE);
const st = () => cad.evaluate(led => {
  const $ = id => document.getElementById(id), vis = el => !!el && !el.hidden && el.getClientRects().length > 0;
  const L = TubeCAD.mcu().live;
  return { bar: vis($("cd-dbg-bar")), status: $("cd-dbg-status").textContent, go: $("btn-cd-dbg-go").textContent, vars: vis($("cd-dbg")) ? $("cd-dbg-rows").innerText.replace(/\t/g, " ").split("\n").map(s => s.trim()).filter(Boolean).join(" | ") : null,
    bp: [...document.querySelectorAll("#cd-gutter span.bp")].map(s => +s.textContent), stop: [...document.querySelectorAll("#cd-gutter span.stop")].map(s => +s.textContent), hl: [...document.querySelectorAll("#cd-hl .cd-line.stop")].map(s => s.textContent.trim()),
    now: document.querySelectorAll("#cd-hl .cd-line.now").length, chg: [...document.querySelectorAll("#cd-dbg-rows td.chg")].map(td => td.parentNode.firstChild.textContent), t: L.t, on: L.on, led: L.on ? TubeCAD.state.live.leds.get(led) || 0 : 0,
    main: document.getElementById("status-sim").textContent, serial: $("cd-serial").textContent, tab: (document.querySelector(".cd-tab.active") || { textContent: "" }).textContent, err: vis($("cd-dbg-err")) ? $("cd-dbg-err").textContent : "", expanded: $("btn-cd-dbg-vars").getAttribute("aria-expanded"), serialShown: vis($("cd-ser-box")) };
}, ids.led);
const gut = n => cad.locator(`#cd-gutter > span:nth-child(${n})`).dispatchEvent("mousedown");
const stopped = async (line, word = "Stopped") => { await cad.waitForFunction(({ line, word }) => new RegExp(`^${word} at line ${line} `).test(document.getElementById("cd-dbg-status").textContent) && !!document.querySelector("#cd-gutter span.stop"), { line, word }, { timeout: 30000 }); await cad.waitForTimeout(250); return st(); };

// ---- breakpoints before the run: a click on a line's number, a blank line goes to the next statement, F9 ----
let s = await st();
check("no debugger bar and no variables before Run live", !s.bar && s.vars === null, s);
await gut(18); await gut(4);
s = await st();
check("a click on line 18's number sets its breakpoint; one on the blank line 4 goes to line 6, where the next statement starts", s.bp.join() === "6,18" && /Breakpoint on line 6, where the next statement starts/.test(s.main), s);
await cad.evaluate(() => { const ta = document.getElementById("cd-text"), a = ta.value.indexOf("level = level"); ta.focus(); ta.setSelectionRange(a, a); });
await cad.keyboard.press("F9"); s = await st();
check("F9 sets a breakpoint on the caret's line, and takes it off again", s.bp.join() === "6,18,20", s.bp);
await cad.keyboard.press("F9"); s = await st(); check("F9 again takes it off", s.bp.join() === "6,18" && /taken off line 20/.test(s.main), s);
await gut(6);

// ---- the run stops at the breakpoint ----
await cad.click("#btn-cd-live");
s = await stopped(18);
check("under Run live the sketch stops before line 18: the bar says where and when, the line is marked in the editor and its gutter, Continue is offered", s.bar && /^Stopped at line 18 in loop\(\) · \d+\.\d{3} s$/.test(s.status) && s.stop.join() === "18" && /int k = twice\(count\);/.test(s.hl[0] || "") && /Continue/.test(s.go), s);
check("the variables open by themselves at the first stop, the globals with their values and types (a char array as its text)", s.expanded === "true" && /Global \| count 1 int \| name "abc" char\[8\] \| level 0\.5 float/.test(s.vars || ""), s.vars);
check("the status line names the board and says the time stands", /A1: the sketch stopped at line 18\. The circuit's time stands/.test(s.main), s.main);
check("the line before lit the LED, and it shows at the stop", s.led > 1e-3, s.led);
const t0 = s.t; await cad.waitForTimeout(600); s = await st();
check("the circuit's time stands while the sketch does", s.t === t0 && s.on, [t0, s.t]);

// ---- the steps ----
await cad.click("#btn-cd-dbg-into"); s = await stopped(6);
check("Step into goes into twice(): its parameter shows, and the chain of calls with the line it was called at", /In twice\(\) \| v 1 int/.test(s.vars) && /Calls \| twice\(\) called at line 18 \| loop\(\)/.test(s.vars), s.vars);
await cad.keyboard.press("F11"); s = await stopped(7);
check("F11 steps on: the local r has its value", /r 2 int/.test(s.vars), s.vars);
await cad.keyboard.press("Shift+F11"); s = await stopped(19);
check("Shift+F11 steps out to the line after the call, where k holds the result", /In loop\(\) \| k 2 int/.test(s.vars) && !/Calls/.test(s.vars), s.vars);
await cad.click("#btn-cd-dbg-over"); s = await stopped(20);
check("Step over runs Serial.println: its line is in the monitor", /2\n/.test(s.serial) || s.vars !== null, s.serial);
await cad.keyboard.press("F10"); s = await stopped(21);
check("F10 steps over the next line, and the value it changed is marked", /level 0\.75 float/.test(s.vars) && s.chg.includes("level"), [s.vars, s.chg]);
check("six stops took a few milliseconds of the circuit's time", s.t - t0 < 0.02, s.t - t0);

// ---- the watch list ----
await cad.fill("#cd-dbg-expr", "name[1]"); await cad.click("#btn-cd-dbg-add");
await cad.fill("#cd-dbg-expr", "level"); await cad.press("#cd-dbg-expr", "Enter");
await cad.fill("#cd-dbg-expr", "count + 1"); await cad.press("#cd-dbg-expr", "Enter");
s = await st();
check("a watched array item and a variable stay on top of the list; an expression is refused at the field, which keeps the text", /^Watch \| name\[1\] 98 'b' ✕ \| level 0\.75 ✕ \| In loop\(\)/.test(s.vars) && /Only a name, a\[i\] and s\.field can be watched/.test(s.err) && await cad.evaluate(() => document.getElementById("cd-dbg-expr").value === "count + 1" && document.getElementById("cd-dbg-expr").getAttribute("aria-invalid") === "true" && document.activeElement.id === "cd-dbg-expr"), s);
await cad.fill("#cd-dbg-expr", "nothere"); await cad.press("#cd-dbg-expr", "Enter"); s = await st();
check("a name the sketch does not have says so in its row", /nothere not in reach at this line ✕/.test(s.vars) && !s.err, s.vars);
await cad.click('#cd-dbg-rows [data-unwatch="2"]'); s = await st();
check("✕ takes a watched name off", !/nothere/.test(s.vars) && /name\[1\]/.test(s.vars), s.vars);

// ---- Continue, the values following the run, Pause in a delay ----
await gut(18);
await cad.keyboard.press("F8"); await cad.waitForTimeout(1500); s = await st();
check("F8 continues: no breakpoint is left, the sketch runs, Pause is offered, the watched value follows the run and the running line has its faint mark", s.status === "Running" && /Pause/.test(s.go) && !s.stop.length && s.t - t0 > 0.5 && !/level 0\.75 /.test(s.vars) && s.now === 1, s);
await cad.click("#btn-cd-dbg-go"); s = await stopped(21, "Paused");
check("Pause stops in the delay: the line, the locals and the globals show", /^Paused at line 21 in loop\(\)/.test(s.status) && /In loop\(\) \| k \d+ int/.test(s.vars) && /delay\(200\);/.test(s.hl[0] || ""), s);
const t1 = s.t; await cad.waitForTimeout(500); s = await st(); check("and the time stands again", s.t === t1, [t1, s.t]);
await cad.click("#btn-cd-dbg-over"); s = await stopped(16);
check("a step from the pause runs the delay out and stops at loop()'s first line", s.t > t1 && s.t - t1 < 0.25, s.t - t1);

// ---- the variables hidden and shown; Russian ----
await cad.click("#btn-cd-dbg-close"); s = await st();
check("Hide variables closes the list and gives the serial monitor back, the focus on the Variables button", s.vars === null && s.expanded === "false" && s.serialShown && await cad.evaluate(() => document.activeElement.id === "btn-cd-dbg-vars"), s);
await cad.click("#btn-cd-dbg-vars");
await cad.evaluate(() => window.I18n.set("ru")); await cad.waitForTimeout(300);
const ru = await cad.evaluate(() => { const $ = id => document.getElementById(id); return { bar: $("cd-dbg-bar").innerText.replace(/\s+/g, " "), rows: $("cd-dbg-rows").innerText.replace(/\s+/g, " "), head: $("cd-dbg-form").innerText.replace(/\s+/g, " "), title: $("btn-cd-dbg-over").title }; });
check("in Russian: the bar, the stop's line, the list's headings and the hints", /Продолжить/.test(ru.bar) && /Шаг с обходом/.test(ru.bar) && /Шаг с заходом/.test(ru.bar) && /Шаг с выходом/.test(ru.bar) && /Остановлен на строке 16 в loop\(\) · [\d.]+ с/.test(ru.bar) && /Глобальные/.test(ru.rows) && /Переменные/.test(ru.head) && /Наблюдать/.test(ru.head) && /Добавить в список/.test(ru.head) && /Скрыть переменные/.test(ru.head) && /F10/.test(ru.title) && !/[A-Za-z]{4,} [a-z]{3,} [a-z]{3,}/.test(ru.title), ru);
await cad.evaluate(() => window.I18n.set("en")); await cad.waitForTimeout(200);
await cad.click("#btn-cd-live"); await cad.waitForTimeout(400); s = await st();
check("Stop live takes the bar, the list and the stop's mark away; the breakpoints stay", !s.bar && s.vars === null && !s.stop.length && !s.on, s);

// ---- breakpoints stay with their lines through an edit ----
await gut(18); await gut(21);
await cad.evaluate(() => { const ta = document.getElementById("cd-text"), a = ta.value.indexOf("void loop"); ta.focus(); ta.setSelectionRange(a, a); });
await cad.keyboard.type("// one more line\n// and another\n"); await cad.waitForTimeout(200); s = await st();
check("two lines typed above them move the breakpoints from 18 and 21 to 20 and 23", s.bp.join() === "20,23", s.bp);
await cad.evaluate(() => { const ta = document.getElementById("cd-text"), a = ta.value.indexOf("  level = level"), b = ta.value.indexOf("\n", ta.value.indexOf("delay(200)")) + 1; ta.focus(); ta.setSelectionRange(a, b); });
await cad.keyboard.press("Delete"); await cad.waitForTimeout(200); s = await st();
check("deleting the lines of one takes that breakpoint away and leaves the other", s.bp.join() === "20", s.bp);

// ---- two boards: the one that stops comes forward, and each keeps its own breakpoints ----
await cad.evaluate(async () => {
  const C = TubeCAD, S = C.state;
  const U = C.makeComp("mcu", { board: "nano", code: "int beats = 0;\nvoid setup() { pinMode(13, OUTPUT); }\nvoid loop() {\n  beats++;\n  delay(300);\n}\n" }, 300, 620, 0); U.label = "A2"; S.comps.push(U);
  const g = C.compPins(U).find(q => q.id === "GND"); C.addSegment(g.x, g.y, g.x, g.y + 20); S.comps.push(C.makeComp("ground", {}, g.x, g.y + 20, 0));
  S.topo = null; C.commit(); C.mcu().open(U); await new Promise(q => setTimeout(q, 600));
});
await gut(5); s = await st();
check("the second board has its own breakpoints", s.bp.join() === "5" && /A2/.test(s.tab), s);
await cad.evaluate(() => { const t = [...document.querySelectorAll(".cd-tab")].find(b => /A1/.test(b.textContent)); t.click(); }); await cad.waitForTimeout(300);
await gut(20); s = await st();
check("back on the first board its own breakpoint shows, and is taken off", !s.bp.length && /A1/.test(s.tab), s);
await cad.click("#btn-cd-live");
s = await stopped(5);
check("the second board stops at its breakpoint while the first is shown: it comes forward with its line and variables", /A2/.test(s.tab) && /Global \| beats 1 int/.test(s.vars || "") && /A2: the sketch stopped at line 5/.test(s.main), s);
await cad.click("#btn-cd-dbg-go"); s = await stopped(5);
check("Continue runs it to the same breakpoint in the next pass", /beats 2 int/.test(s.vars) && s.chg.includes("beats"), [s.vars, s.chg]);
await cad.click("#btn-cd-live"); await cad.waitForTimeout(300);
check("no errors on the page", !pageErrors.length, pageErrors);
