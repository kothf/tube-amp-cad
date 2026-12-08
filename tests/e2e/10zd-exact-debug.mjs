// The debugger on a board that runs its built program (exact AVR mode: mcu-build.js debugInfo, mcu-avr.js, cad-mcu.js),
// in a context with the app's own settings: a breakpoint stops the program, the variables are read from the
// chip's memory, the steps, the calls from the stack, the watch list, Continue, Pause in a delay, and the
// interpreter's debugger for a board set to the sketch.
import { browser, U, check as verdict } from "./harness.mjs";
const cx = await browser.newContext({ viewport: { width: 1500, height: 900 }, exact: true });
const cad = await cx.newPage(); await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const CODE = `struct Pt { int x; int y; };
int count = 0;
char name[8] = "abc";
float level = 0.5;
Pt pt = {3, 4};

int twice(int v) {
  int r = v * 2;
  Serial.println(r);
  return r;
}

void setup() {
  Serial.begin(9600); Serial.println(name);
  pinMode(13, OUTPUT); pt.y = twice(2);
}

void loop() {
  count++;
  digitalWrite(13, count & 1);
  pt.x = twice(count);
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


// ---- breakpoints before the run; the program is built at Run live and the board runs it ----
let s = await st();
check("a new UNO runs its built program, and has no debugger bar before Run live", !s.bar && s.vars === null && await cad.evaluate(() => document.getElementById("cd-exact").value === "1"), s);
await gut(21);
s = await st();
check("a click on line 21's number sets its breakpoint", s.bp.join() === "21", s);
await cad.click("#btn-cd-live");
await cad.waitForFunction(() => /^Stopped at line 21 /.test(document.getElementById("cd-dbg-status").textContent) && !!document.querySelector("#cd-gutter span.stop"), null, { timeout: 240000 }); await cad.waitForTimeout(300);
s = await st();
const exact = () => cad.evaluate(id => { const c = TubeCAD.state.comps.find(q => q.id === id); return { hex: (c.params.hex || "").length, dbg: !!(c.params.dbg && c.params.dbg.lines.length), choice: c.params.exact === undefined ? "none" : String(c.params.exact), held: McuAvr.hold.has(id) }; }, ids.U);
let x = await exact();
check("the board runs its built program, with the compiler's map of it, and is not handed to the interpreter", x.hex > 2000 && x.dbg && x.choice === "none" && !x.held, x);
check("the built program stops before line 21: the bar says where and when, the line is marked, Continue is offered", s.bar && /^Stopped at line 21 in loop\(\) · \d+\.\d{3} s$/.test(s.status) && s.stop.join() === "21" && /pt\.x = twice\(count\);/.test(s.hl[0] || "") && /Continue/.test(s.go), s);
check("the variables open at the first stop: the globals with their values and types, read from the chip's memory", s.expanded === "true" && /Global/.test(s.vars || "") && /count 1 int/.test(s.vars) && /name "abc" char\[8\]/.test(s.vars) && /level 0\.5 float/.test(s.vars) && /pt \{x: 3, y: 4\} Pt/.test(s.vars), s.vars);
check("the line before lit the LED, and it shows at the stop", s.led > 1e-3, s.led);
const t0 = s.t; await cad.waitForTimeout(600); s = await st();
check("the circuit's time stands while the program does", s.t === t0 && s.on, [t0, s.t]);

// ---- the steps ----
await cad.click("#btn-cd-dbg-into"); s = await stopped(7);
check("Step into goes into twice(): its parameter shows, and the chain of calls read from the stack", /In twice\(\) \| v 1 int/.test(s.vars) && /Calls \| twice\(\) called at line 21 \| loop\(\)/.test(s.vars), s.vars);
await cad.keyboard.press("F11"); s = await stopped(8);
await cad.keyboard.press("F10"); s = await stopped(9);
check("F11 and F10 step on through the function: the local r has its value", /r 2 int/.test(s.vars), s.vars);
await cad.keyboard.press("Shift+F11"); s = await stopped(22);
check("Shift+F11 steps out to the line after the call: the result is in pt.x", /pt \{x: 2, y: 4\} Pt/.test(s.vars) && !/Calls/.test(s.vars), s.vars);
await cad.click("#btn-cd-dbg-over"); s = await stopped(23);
check("Step over runs the next line, and the value it changed is marked", /level 0\.75 float/.test(s.vars) && s.chg.includes("level"), [s.vars, s.chg]);
check("the stops took a few milliseconds of the circuit's time", s.t - t0 < 0.02, s.t - t0);

// ---- the watch list ----
await cad.fill("#cd-dbg-expr", "name[1]"); await cad.click("#btn-cd-dbg-add");
await cad.fill("#cd-dbg-expr", "pt.y"); await cad.press("#cd-dbg-expr", "Enter");
s = await st();
check("a watched array item and a struct's field stay on top of the list", /^Watch \| name\[1\] .*✕ \| pt\.y 4 ✕/.test(s.vars), s.vars);

// ---- Continue to the next round, Pause in the delay ----
await cad.keyboard.press("F8"); s = await stopped(21);
check("Continue runs to the breakpoint in the next round: 200 ms of the circuit's time later, count is 2", s.t - t0 > 0.2 && s.t - t0 < 0.23 && /count 2 int/.test(s.vars), [s.t - t0, s.vars]);
await gut(21);
await cad.keyboard.press("F8"); await cad.waitForTimeout(1200); s = await st();
check("with the breakpoint off the program runs on", /^Running/.test(s.status) && s.t - t0 > 0.5 && !s.stop.length, s);
// Pause takes hold where the chip's current slice ends: in the delay() nearly always (a slice there is at most 5 ms),
// but the digitalWrite() of line 20 also ends one (a pin changed), so about one pause in forty lands on line 20.
// Both are where the program is: a pause off the delay is continued and asked again.
const paused = [];
for (let k = 0; k < 6; k++) {
  if (k) { await cad.keyboard.press("F8"); await cad.waitForFunction(() => /^Running/.test(document.getElementById("cd-dbg-status").textContent), null, { timeout: 30000 }); await cad.waitForTimeout(150 + 70 * k); }
  await cad.keyboard.press("F8");
  await cad.waitForFunction(() => /^Paused at line/.test(document.getElementById("cd-dbg-status").textContent), null, { timeout: 30000 }); await cad.waitForTimeout(300);
  s = await st(); paused.push(s.status);
  if (/^Paused at line 23 /.test(s.status)) break;
}
check("every pause stops on a line of loop(), where the program is", paused.every(x => /^Paused at line (19|20|21|22|23) in loop\(\)/.test(x)), paused);
check("Pause stops the program where it is: in the delay(), the bar names the line that waits", /^Paused at line 23 in loop\(\)/.test(s.status), paused);
const tp = s.t; await cad.waitForTimeout(500); s = await st();
check("the circuit's time stands at a pause", s.t === tp, [tp, s.t]);
await cad.click("#btn-cd-dbg-over");
await cad.waitForFunction(() => /^Stopped at line/.test(document.getElementById("cd-dbg-status").textContent), null, { timeout: 30000 }); await cad.waitForTimeout(300); s = await st();
check("Step over from the pause ends the delay and stops at the next line the sketch begins, in the next round", /^Stopped at line 19 in loop\(\)/.test(s.status), s.status);

// ---- the interpreter's debugger is still there for a board set to the sketch ----
await cad.click("#btn-cd-live"); await cad.waitForTimeout(500);
await cad.click("#btn-cd-tools").then(() => cad.selectOption("#cd-exact", ""));
await gut(8);
await cad.click("#btn-cd-live"); s = await stopped(8);
x = await exact();
check("the same sketch in the interpreter stops at its own line 8, with the local in reach", x.choice === "false" && x.hex === 0 && /In twice\(\) \| v 2 int/.test(s.vars), [x, s.vars]);
await cad.click("#btn-cd-live"); await cad.waitForTimeout(400);
check("no errors on the page", !pageErrors.length, pageErrors);
await cx.close();
