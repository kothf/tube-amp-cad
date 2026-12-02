// Sketch from circuit in the Code window: the From circuit button writes a sketch for what is wired to the board's
// pins (a constant and a pinMode for each, the modules' libraries, the inputs printed), the sketch that was there
// comes back with one press, the written sketch has no problems and no pin conflict, and it runs with the circuit:
// what it prints is what the circuit holds on its inputs.
import { cad, check } from "./harness.mjs";

const yes = d => d.accept().catch(() => {});
cad.on("dialog", yes);
await cad.bringToFront();
const open = prefix => cad.evaluate(async prefix => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  await C.openExample(C.EXAMPLES.find(x => x.file.startsWith(prefix))); await new Promise(r => setTimeout(r, 600));
  const U = S.comps.find(c => c.type === "mcu"); C.mcu().open(U); await new Promise(r => setTimeout(r, 500));
  return U.params.code;
}, prefix);
const state = () => cad.evaluate(() => {
  const C = TubeCAD, $ = id => document.getElementById(id), U = C.mcu().current(), plan = C.mcu().pinPlan(U);
  return { code: U.params.code, text: $("cd-text").value, undo: $("cd-undo").textContent, status: $("status-sim").textContent, problems: C.mcu().check().map(p => `${p.kind}: ${p.msg}`), bad: plan.bad, sketch: plan.sketch, title: $("btn-cd-skel").title };
});
const run = stop => cad.evaluate(async stop => {
  const C = TubeCAD, S = C.state, U = C.mcu().current();
  const st = document.getElementById("cd-stop"); st.value = String(stop); st.dispatchEvent(new Event("change"));
  C.mcu().runSketch(); await new Promise(r => setTimeout(r, 300));
  const t0 = performance.now();
  while (S.tran.job && performance.now() - t0 < 120000) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 300));
  const res = S.tran.result; if (!res) return { error: S.tran.error || "no result" };
  return { lines: ((res.mcu[U.id] || {}).serial || []).map(q => String(q.s)).join("").split(/\r?\n/).filter(Boolean), raw: ((res.mcu[U.id] || {}).serial || []).map(q => q.s).join("") };
}, stop);
{
  // the fan control (example 23): a Nano, an NTC divider on A0, a fan behind a MOSFET on pin 9
  const was = await open("23-");
  await cad.click("#btn-cd-skel"); await cad.waitForTimeout(700);
  let s = await state();
  check(s.code !== was && s.code === s.text && /^\/\/ A1, Arduino Nano: written from the circuit\./.test(s.code), `From circuit writes a sketch in place of the one there: "${s.code.split("\n")[0].slice(0, 60)}…"`);
  check(/const int MOTOR = 9; +\/\/ motor M1 through R2 and VT1 \(on: HIGH\)/.test(s.code) && /const int TEMP = A0; +\/\/ temperature sensor RK1 with R1/.test(s.code), "the fan behind its transistor and the sensor's divider are told apart, each with its constant");
  check(/float celsius = 1\.0 \/ \(log\(tempRaw \/ \(1023\.0 - tempRaw\)\) \/ 3950\.0/.test(s.code) && /\/\/ +analogWrite\(MOTOR, 128\);/.test(s.code), "the temperature is worked out from the parts' values; how the fan is switched stands as a comment");
  check(/^Sketch written from the circuit: 2 wired pins\. ?Bring my sketch back$/.test(s.undo.trim()), `what was done is said under the editor, with the way back: "${s.undo.trim()}"`);
  check(!s.problems.some(p => /^err/.test(p)) && s.sketch === "ok" && s.bad === 0, `the written sketch has no errors and no pin conflict (${s.problems.length} notes)`);
  const r = await run("1.2");
  const temps = (r.lines || []).map(l => /^celsius=(-?[\d.]+)$/.exec(l)).filter(Boolean).map(m => +m[1]);
  check(temps.length >= 2 && temps.every(t => Math.abs(t - 55) < 1.5), `run with the circuit it prints the sensor's temperature, 55 °C as set in the part: ${(r.lines || []).slice(0, 3).join(", ") || r.error}`);
  await cad.click("#cd-undo button[data-act=undo]"); await cad.waitForTimeout(400);
  s = await state();
  check(s.code === was && s.undo.trim() === "", "Bring my sketch back puts the old sketch back");
}
{
  // the relay input selector (example 25): an encoder with its switch, three relays behind transistors
  await open("25-");
  await cad.click("#btn-cd-skel"); await cad.waitForTimeout(700);
  const s = await state();
  check(/attachInterrupt\(digitalPinToInterrupt\(ENCA\), onTurn, FALLING\);/.test(s.code) && /pinMode\(SW, INPUT_PULLUP\);/.test(s.code) && ["SEL1", "SEL2", "SEL3"].every(n => new RegExp(`pinMode\\(${n}, OUTPUT\\);`).test(s.code)),
    "the net names are the constants: the encoder on its interrupt pin, its switch with the pull-up, three relay outputs");
  check(!s.problems.some(p => /^err/.test(p)) && s.bad === 0 && /6 wired pins/.test(s.undo), `six pins, no errors, no conflict: "${s.undo.trim().slice(0, 60)}"`);
  const r = await run("0.8");
  check((r.lines || []).some(l => /^turned=-?\d+ pressed=0$/.test(l)), `it runs and prints the encoder: ${(r.lines || []).slice(0, 2).join(", ") || r.error}`);
}
{
  // a board with nothing wired: nothing is written, and the reason is said
  const r = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const U = C.makeComp("mcu", {}, 400, 300, 0); S.comps.push(U); C.commit(); C.mcu().open(U); await new Promise(r => setTimeout(r, 400));
    const was = U.params.code; document.getElementById("btn-cd-skel").click(); await new Promise(r => setTimeout(r, 300));
    return { same: U.params.code === was, status: document.getElementById("status-sim").textContent };
  });
  check(r.same && /nothing is wired to its pins yet\. Wire the parts to the board first/.test(r.status), `with nothing wired the sketch stays and the status says why: "${r.status.slice(0, 80)}"`);
}
