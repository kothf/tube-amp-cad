// Test scripts in the Code tab: Test script opens a panel beside the sketch; its lines press a button at
// a time and say what must follow, Run test plays them in one run from the start and marks every check.
import { cad, check } from "./harness.mjs";

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const setCode = code => cad.evaluate(async code => { const ta = document.getElementById("cd-text"); ta.value = code; ta.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 900)); return TubeCAD.mcu().check().filter(p => p.kind === "err").length; }, code);
const seen = () => cad.evaluate(() => { const T = TubeCAD.mcu().test, $ = id => document.getElementById(id);
  return { open: !$("cd-test").hidden, pressed: $("btn-cd-test").getAttribute("aria-pressed"), button: $("btn-cd-test").textContent, status: $("cd-test-status").hidden ? "" : $("cd-test-status").textContent, rows: T.rows || [], tRun: T.tRun,
    errs: [...document.querySelectorAll("#cd-test-errs li")].map(li => li.textContent.replace(/\s+/g, " ").trim()), serialBox: !$("cd-ser-box").hidden, start: !$("btn-cd-test-start").hidden && !$("cd-test-help").hidden,
    shown: [...document.querySelectorAll("#cd-test-out li")].map(li => `${li.className === "ok" ? "✓" : li.className === "bad" ? "✗" : "·"} ${li.querySelector(".cd-t-text").textContent}${li.querySelector(".cd-t-got") ? " → " + li.querySelector(".cd-t-got").textContent : ""}`) }; });
async function test(script) {
  await cad.fill("#cd-test-text", script);
  await cad.click("#btn-cd-test-run");
  await cad.waitForFunction(() => { const T = TubeCAD.mcu().test; return !T.pending && (T.rows || T.error || T.errors.length); }, null, { timeout: 120000 });
  await cad.waitForTimeout(300);
  return seen();
}
{
  // a button on D2 arms a timer: the LED on D13 lights 0.3 s after the press
  const ids = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
    S.comps = []; S.wires = [];
    const U = C.makeComp("mcu", { board: "uno" }, 300, 300, 0), B = C.makeComp("spst", { kind: "no" }, 60, 400, 0), R = C.makeComp("resistor", { r: 330 }, 620, 300, 0), L = C.makeComp("led", {}, 760, 300, 0);
    U.label = "U1"; B.label = "SB1"; R.label = "R1"; L.label = "HL1"; S.comps.push(U, B, R, L);
    const stub = (c, id, net) => { const p = C.compPins(c).find(q => q.id === id), dx = p.x - c.x, dy = p.y - c.y, xs = C.compPins(c).map(q => q.x), hor = (c === U && (p.x === Math.min(...xs) || p.x === Math.max(...xs))) || Math.abs(dx) >= Math.abs(dy);
      const ex = p.x + (hor ? Math.sign(dx) * 20 : 0), ey = p.y + (hor ? 0 : Math.sign(dy) * 20); C.addSegment(p.x, p.y, ex, ey);
      S.comps.push(net === "0" ? C.makeComp("ground", {}, ex, ey, 0) : C.makeComp("netlabel", { name: net }, ex, ey, hor ? (dx > 0 ? 0 : 2) : (dy < 0 ? 1 : 3))); };
    stub(U, "GND", "0"); stub(B, "2", "0"); stub(L, "K", "0"); stub(U, "D2", "KEY"); stub(B, "1", "KEY"); stub(U, "D13", "LED"); stub(R, "1", "LED"); stub(R, "2", "LA"); stub(L, "A", "LA");
    C.commit(); C.fitView(); C.mcu().open(U); await new Promise(r => setTimeout(r, 600));
    return { U: U.id, B: B.id };
  });
  const n = await setCode(`const int BUTTON = 2, LED = 13;
unsigned long pressedAt = 0;
bool armed = false;
void setup() {
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
}
void loop() {
  if (!armed && digitalRead(BUTTON) == LOW) { armed = true; pressedAt = millis(); Serial.println("Armed"); }
  if (armed && millis() - pressedAt >= 300) digitalWrite(LED, HIGH);
}
`);
  check(!n, "a sketch that lights an LED 0.3 s after a button has no errors");

  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-test")); await cad.waitForTimeout(200);
  const a = await seen();
  check(a.open && a.pressed === "true" && !a.serialBox && a.start && !a.rows.length, "Test script opens the panel in the monitor's place, with a short guide and Write a starter while the script is empty");
  await cad.click("#btn-cd-test-start"); await cad.waitForTimeout(200);
  const st = await cad.inputValue("#cd-test-text");
  check(/^at 1 s: press SB1 for 0\.2 s$/m.test(st) && /^# by 2 s: expect HL1 lit$/m.test(st) && /^# by 2 s: expect serial "/m.test(st), "the starter presses this circuit's button and names its LED and Serial as checks to switch on");

  const before = await cad.evaluate(id => JSON.stringify(TubeCAD.state.comps.find(c => c.id === id).params), ids.B);
  const p = await test(`# the LED waits 0.3 s after the press
at 0.1 s: expect HL1 dark
at 0.2 s: press SB1 for 0.1 s
by 0.25 s: expect serial "Armed"
at 0.45 s: expect HL1 dark
at 0.55 s: expect HL1 lit
at 0.55 s: expect D13 high
at 0.55 s: expect V(LED) > 4 V
`);
  check(p.rows.length === 7 && p.rows.filter(q => q.kind === "expect").every(q => q.ok === true) && p.rows.filter(q => q.kind === "expect").length === 6, `the script runs and all six checks pass (${p.shown.join(" | ")})`);
  check(/^All 6 checks passed, in a run of 550 ms$/.test(p.status) && p.button === "Test script" && p.shown.length === 7 && p.shown[1].startsWith("·"), `the status says so: "${p.status}"; the press is listed as a step between the checks`);
  const kept = await cad.evaluate(ids => { const S = TubeCAD.state, U = S.comps.find(c => c.id === ids.U), B = S.comps.find(c => c.id === ids.B); return { script: U.params.test, B: JSON.stringify(B.params), live: TubeCAD.mcu().live.on }; }, ids);
  check(/press SB1 for 0\.1 s/.test(kept.script) && kept.B === before && !kept.live, "the script is kept with the board, and the button on the sheet is as it was after the run");

  // a check that cannot hold: the verdict says what was there and when it came true
  const f = await test(`at 0.2 s: press SB1 for 0.1 s
at 0.3 s: expect HL1 lit
by 0.4 s: expect serial "Relay on"
at 0.6 s: expect HL1 lit
`);
  const bad = f.rows.filter(q => q.ok === false);
  check(bad.length === 2 && bad[0].line === 2 && bad[1].line === 3 && /^2 of 3 checks failed, in a run of /.test(f.status) && f.button === "Test script · 2", `two of three fail and the button counts them: "${f.status}"`);
  check(/dark; as expected only from 5\d\d(\.\d)? ms/.test(f.shown[1]) && f.shown[1].startsWith("✗") && f.shown[3].startsWith("✓"), `a failed line says what was there and when it came true (${f.shown[1]})`);
  await cad.click("#cd-test-out li.bad .cd-t-row"); await cad.waitForTimeout(300);
  const z = await cad.evaluate(id => { const T = TubeCAD.state.tran, v = T.view, shown = !document.getElementById("tr-pane").hidden && document.getElementById("tr-pane").offsetParent !== null; TubeCAD.mcu().open(TubeCAD.state.comps.find(c => c.id === id)); return { v: v ? [v[0], v[1]] : null, shown }; }, ids.U);
  await cad.waitForTimeout(300);
  check(z.shown && z.v && z.v[0] < 0.501 && z.v[1] > 0.501 && z.v[1] - z.v[0] < 0.1, `a click on a failed verdict shows the moment it came true in the Transient tab (${z.v ? z.v.map(x => x.toFixed(2)).join(" to ") : "no zoom"} s)`);

  // mistakes are listed with their lines before anything runs
  const e = await test(`at 0.2 s: push SB1
at 0.3 s: expect K9 on
in a while: expect HL1 lit
at 0.4 s: expect HL1 lit
`);
  check(e.errs.length === 3 && !e.rows.length && /Line 1 "push" is not a step/.test(e.errs[0]) && /Line 2 Nothing called K9/.test(e.errs[1]) && /Line 3 /.test(e.errs[2]), `two unknown steps and an unknown part are listed by line, and nothing runs (${e.errs.join(" | ")})`);

  await cad.click("#btn-cd-test-close"); await cad.waitForTimeout(150);
  const c = await seen();
  check(!c.open && c.pressed === "false" && c.serialBox, "Close brings the serial monitor back");
}
