// The pin planner of the Code window: the Pins button opens the board's pins in place of the serial monitor (what
// each can do, what is wired to it, what the sketch uses it for); a sketch that asks a pin for what it cannot do,
// or two things for one timer, gets a conflict in the planner, a note under the editor and a count on the button;
// a click on a conflict goes to its line; Find a free pin offers pins and writes the chosen one at the caret.
import { cad, check } from "./harness.mjs";

const yes = d => d.accept().catch(() => {});
cad.on("dialog", yes);
await cad.bringToFront();
const setCode = code => cad.evaluate(async code => {
  const C = TubeCAD, ta = document.getElementById("cd-text");
  ta.value = code; ta.dispatchEvent(new Event("input", { bubbles: true }));
  await new Promise(r => setTimeout(r, 900));
  return C.mcu().check().map(p => p.msg);
}, code);
const panel = () => cad.evaluate(() => {
  const $ = id => document.getElementById(id), box = $("cd-pins");
  return { open: !box.hidden, serial: !$("cd-ser-box").hidden, ai: !$("cd-ai").hidden, btn: $("btn-cd-pins").textContent, pressed: $("btn-cd-pins").getAttribute("aria-pressed"), status: $("cd-pn-status").textContent, statusClass: $("cd-pn-status").className,
    issues: [...document.querySelectorAll("#cd-pn-issues .cd-prob")].map(b => b.textContent), rows: [...document.querySelectorAll("#cd-pn-rows tr")].map(tr => [...tr.children].map(td => td.textContent.trim()).join(" | ")),
    found: $("cd-pn-found").textContent, chips: [...document.querySelectorAll("#cd-pn-found button.cd-pn-chip")].map(b => b.textContent), problems: [...document.querySelectorAll("#cd-problems .cd-prob")].map(b => b.textContent), focus: document.activeElement && document.activeElement.id };
});
{
  // the bias monitor (example 22): a Nano with two analogue inputs, an I²C display and a warning LED
  const was = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
    await C.openExample(C.EXAMPLES.find(x => x.file.startsWith("22-"))); await new Promise(r => setTimeout(r, 600));
    const U = S.comps.find(c => c.type === "mcu"); C.mcu().open(U); await new Promise(r => setTimeout(r, 500));
    return { code: U.params.code, hidden: document.getElementById("cd-pins").hidden };
  });
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-pins")); await cad.waitForTimeout(300);
  let p = await panel();
  check(was.hidden && p.open && !p.serial && p.pressed === "true" && p.focus === "cd-pn-job", `the Pins button opens the planner in place of the serial monitor, the focus in it (${p.focus})`);
  check(/^No conflicts found · 7 pins in use of 22$/.test(p.status) && /ok/.test(p.statusClass) && p.btn === "Pins" && p.issues.length === 0, `the bias monitor has no conflicts: "${p.status}"`);
  const a4 = p.rows.find(r => /^A4 /.test(r)), a0 = p.rows.find(r => /^A0 /.test(r));
  check(p.rows.length === 7 && /ADC, SDA \| DS1 \(SDA\) \| I²C data \(SDA\)/.test(a4 || "") && /ADC \| R3, C1 \(SENSE1\) \| analogue input/.test(a0 || ""), `each pin in use with what it can do, what is wired and its use: ${a4}; ${a0}`);
  await cad.check("#cd-pn-all"); await cad.waitForTimeout(150);
  p = await panel();
  const d9 = p.rows.find(r => /^D9 /.test(r));
  check(p.rows.length === 22 && /PWM, timer 1 \| — \| —/.test(d9 || ""), `Show every pin lists all 22 with what each can do (${d9})`);
  await cad.uncheck("#cd-pn-all");

  // a servo and analogWrite() on timer 1, and a pull-up asked of A6, which has none
  const probs = await setCode(`#include <Servo.h>
Servo flap;
void setup() {
  flap.attach(4);
  pinMode(A6, INPUT_PULLUP);
}
void loop() {
  analogWrite(9, 128);
  delay(20);
}
`);
  p = await panel();
  check(/^Pins · [2-9]$/.test(p.btn) && /^2 conflicts/.test(p.status) && /bad/.test(p.statusClass), `conflicts are counted on the button and in the planner: "${p.btn}", "${p.status.slice(0, 60)}"`);
  check(p.issues.some(t => /^Conflictline 8analogWrite\(\) on D9 does not work while a servo is attached: the Servo library takes timer 1/.test(t)) && p.issues.some(t => /^Conflict.*A6 is an analogue input only|^Conflict.*A6 has no pull-up/.test(t)),
    `the planner names them: ${p.issues.filter(t => /^Conflict/.test(t)).map(t => t.slice(0, 70)).join(" / ")}`);
  check(probs.some(m => /analogWrite\(\) on D9 does not work while a servo/.test(m)) && p.problems.some(t => /^Noteline 8analogWrite\(\) on D9/.test(t)), `and they are notes under the editor (${probs.length} there)`);
  check(p.rows.some(r => /^D9 Conflict \|/.test(r)) && p.rows.some(r => /^A0 Note \|.*R3, C1/.test(r)), `the rows carry the mark in words: ${p.rows.filter(r => /Conflict|Note|Check/.test(r)).map(r => r.split(" |")[0]).join(", ")}`);
  await cad.evaluate(() => [...document.querySelectorAll("#cd-pn-issues .cd-prob")].find(b => /line 8/.test(b.textContent)).click());
  const sel = await cad.evaluate(() => { const ta = document.getElementById("cd-text"); return ta.value.slice(ta.selectionStart, ta.selectionEnd); });
  check(sel.trim() === "analogWrite(9, 128);", `a click on the conflict selects its line in the sketch ("${sel.trim()}")`);

  // a free pin for the PWM: the ones on timers nothing took, the chosen one written at the caret
  await cad.selectOption("#cd-pn-job", "pwm"); await cad.waitForTimeout(150);
  p = await panel();
  check(p.chips.slice(0, 2).join() === "D5,D6" && /With a catch:.*D10.*timer 1 is taken/.test(p.found), `Find a free pin for a PWM output offers ${p.chips.join(", ")} (${p.found.replace(/\s+/g, " ").slice(0, 90)})`);
  await cad.evaluate(() => { const ta = document.getElementById("cd-text"), i = ta.value.indexOf("9, 128"); ta.focus(); ta.setSelectionRange(i, i + 1); });
  await cad.click("#cd-pn-found button.cd-pn-chip"); await cad.waitForTimeout(900);
  const after = await cad.evaluate(() => ({ code: document.getElementById("cd-text").value, part: TubeCAD.state.comps.find(c => c.type === "mcu").params.code }));
  p = await panel();
  check(/analogWrite\(5, 128\)/.test(after.code) && after.part === after.code && !p.issues.some(t => /servo is attached/.test(t)) && /^1 conflict/.test(p.status), `a click on D5 writes 5 at the caret and the timer conflict is gone ("${p.status.slice(0, 50)}")`);

  // an ESP32 with Wi-Fi reading ADC2, and a strapping pin in the wiring
  const esp = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state, U = S.comps.find(c => c.type === "mcu"), P = window.McuPins, B = window.McuBoards.get("esp32");
    const code = "#include <WiFi.h>\nvoid setup() { pinMode(12, OUTPUT); }\nvoid loop() { digitalWrite(12, analogRead(4) > 2000); delay(100); }\n";
    const plan = P.plan(B, new Map([["IO12", { net: "RELAY", parts: ["R1", "VT1"] }], ["IO4", { net: "TEMP", parts: ["RK1"] }]]), code);
    return { bad: plan.issues.filter(q => q.level === "bad").map(q => q.msg), warn: plan.issues.filter(q => q.level === "warn").map(q => q.msg), free: P.find(plan, "ain").filter(x => x.ok).map(x => x.name), id: U.id };
  });
  check(esp.bad.length === 1 && /analogRead\(\) on IO4 fails while Wi-Fi runs/.test(esp.bad[0]) && esp.warn.some(m => /IO12 is read as the chip leaves reset and has to be low/.test(m)) && esp.free.join() === "IO32,IO33,IO34,IO35,VP,VN",
    `ESP32: ADC2 with Wi-Fi is a conflict, the wired strapping pin a thing to check, the free analogue inputs are ADC1's (${esp.free.join(", ")})`);

  // the AI helper and the planner share the side: one closes the other; the button closes the planner again
  await cad.evaluate(() => TubeCAD.mcu().aiOpen("explain")); await cad.waitForTimeout(200);
  p = await panel();
  const aiSide = p.ai && !p.open && p.pressed === "false";
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-pins")); await cad.waitForTimeout(200);
  p = await panel();
  const back = p.open && !p.ai;
  await cad.click("#btn-cd-pn-close"); await cad.waitForTimeout(200);
  p = await panel();
  check(aiSide && back && !p.open && p.serial && p.focus === "btn-cd-tools", `the AI helper takes the planner's place and back; Serial monitor closes it, the focus back on the button (${p.focus})`);

  // the wiring changes under the open planner: it follows
  await setCode(was.code);
  await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-pins")); await cad.waitForTimeout(200);
  const follow = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state, U = S.comps.find(c => c.type === "mcu"), pin = C.compPins(U).find(q => q.id === "D4");
    const on = w => (Math.abs(w.x1 - pin.x) < 1 && Math.abs(w.y1 - pin.y) < 1) || (Math.abs(w.x2 - pin.x) < 1 && Math.abs(w.y2 - pin.y) < 1);
    const n = S.wires.length; S.wires = S.wires.filter(w => !on(w)); C.commit(); await new Promise(r => setTimeout(r, 400));
    return { cut: n - S.wires.length, issues: [...document.querySelectorAll("#cd-pn-issues .cd-prob")].map(b => b.textContent), status: document.getElementById("cd-pn-status").textContent };
  });
  check(follow.cut >= 1 && follow.issues.some(t => /^Check.*the sketch uses D4 \(output\), but nothing is wired to it/.test(t)), `with D4's wire taken off, the open planner says the sketch uses a pin nothing is wired to ("${follow.status.slice(0, 50)}")`);
  await cad.keyboard.press("Control+z"); await cad.waitForTimeout(300);
  await cad.click("#btn-cd-pn-close");
}
cad.off("dialog", yes);
