// Run live (cad-mcu.js): a board's sketch running on with the circuit, a push button held on the sheet, a pot
// turned, a line typed to the sketch, the plot's live window, the run stopped by a change; a PWM pin as a
// square wave in the steady state; a strapping pin that keeps an ESP32 from starting
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const CODE = "const int BTN = 2;\nvoid setup() { Serial.begin(9600); pinMode(13, OUTPUT); pinMode(9, OUTPUT); pinMode(BTN, INPUT_PULLUP); }\nvoid loop() {\n  digitalWrite(13, digitalRead(BTN) == LOW);\n  analogWrite(9, analogRead(A0) / 4);\n  if (Serial.available()) { String s = Serial.readStringUntil('\\n'); Serial.print(\"got \"); Serial.println(s); }\n  delay(10);\n}";
  const ids = await cad.evaluate(async code => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const U = C.makeComp("mcu", { board: "uno", code }, 300, 300, 0); S.comps.push(U);
    const put = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
    const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x, p.y, 0)); };
    const lab = (pid, name) => { const p = C.compPins(U).find(q => q.id === pid), dx = p.x < U.x ? -20 : 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp("netlabel", { name }, p.x + dx, p.y, 0)); };
    lab("D13", "L13"); lab("D9", "P9"); lab("D2", "BTN"); lab("A0", "POT"); lab("5V", "V5");
    const g = C.compPins(U).find(q => q.id === "GND"); C.addSegment(g.x, g.y, g.x, g.y + 20); S.comps.push(C.makeComp("ground", {}, g.x, g.y + 20, 0));
    const led = (y, net, name) => { const r = put("resistor", { r: 330 }, 700, y, "R" + name), l = put("led", { color: "red" }, 820, y, "L" + name); join(r, "1", net); join(l, "K", "0"); const a = C.compPins(r)[1], b = C.compPins(l).find(q => q.id === "A"); C.addSegment(a.x, a.y, b.x, b.y); return l; };
    const l1 = led(100, "L13", "1"), l2 = led(200, "P9", "2");
    const sw = put("spst", { kind: "no", pos: "off" }, 700, 300, "SB1"); join(sw, "1", "BTN"); join(sw, "2", "0");
    const pot = put("pot", { r: 10e3, pos: 0.25 }, 700, 420, "RP1"); join(pot, "1", "V5"); join(pot, "2", "0"); join(pot, "W", "POT");
    S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 1200));
    const i = C.circuitIssues();
    return { U: U.id, sw: sw.id, pot: pot.id, l1: l1.id, l2: l2.id, issues: (i.issues || i).map(String), f: S.sim.result && S.sim.result.tran ? S.sim.result.tran.fBase : 0, dots: !!McuState.pins(U.id) };
  }, CODE);
  // the steady state: the PWM on pin 9 sets the cycle (490 Hz), so Animate shows it switching
  check(!ids.issues.length && Math.abs(ids.f - 490.196) < 0.01 && !ids.dots, `a PWM pin plays as a square wave in the steady state (a ${ids.f.toFixed(1)} Hz cycle, checks: ${ids.issues.join(" | ") || "none"}); no pin dots outside Animate and Run live`);
  const before = await cad.evaluate(() => ({ send: document.getElementById("cd-send").disabled, hint: document.getElementById("cd-send-hint").textContent, live: document.getElementById("btn-cd-live").textContent }));
  check(before.send && /Run live/.test(before.hint) && /Run live/.test(before.live), `before a live run the Send line is off and says when it works (${before.hint})`);

  const snap = () => cad.evaluate(ids => { const C = TubeCAD, L = C.mcu().live, S = C.state; return { on: L.on, t: L.t, led1: S.live.leds.get(ids.l1), led2: S.live.leds.get(ids.l2), lamp: McuState.level(ids.U, "D13"), dots: McuState.pins(ids.U), ser: document.getElementById("cd-serial").textContent,
    note: document.getElementById("cd-serial-note").textContent, btn: document.getElementById("btn-cd-live").textContent, pressed: document.getElementById("btn-cd-live").getAttribute("aria-pressed"), send: document.getElementById("cd-send").disabled, status: document.querySelector("#status-text, .status-text, #status") ? document.querySelector("#status-text, .status-text, #status").textContent : "" }; }, ids);
  const until = async (f, ms = 15000) => { const t0 = Date.now(); let s = await snap(); while (!f(s) && Date.now() - t0 < ms) { await cad.waitForTimeout(100); s = await snap(); } return s; };
  await cad.click("#btn-cd-live");
  let s = await until(q => q.on && q.t > 0.3 && q.led2 > 1e-3);
  check(s.on && /Stop live/.test(s.btn) && s.pressed === "true" && !s.send && /^Live: \d/.test(s.note), `Run live starts and says so: the button is ■ Stop live, the Send line is on (${s.note.slice(0, 40)}…)`);
  check(s.led1 < 1e-4 && s.lamp === 0 && s.led2 > 4e-3 && s.led2 < 8e-3 && s.dots && s.dots.D9 && s.dots.D9.pwm && Math.abs(s.dots.D9.v - 0.75) < 0.02 && s.dots.D2 && s.dots.D2.pull, `the LED on the PWM pin glows by its average current (${(s.led2 * 1000).toFixed(1)} mA at ${s.dots && s.dots.D9 ? Math.round(s.dots.D9.v * 100) : "?"} % duty), the pins show their state`);

  // the push button is held while the mouse button is, and lets go with it
  const pos = await cad.evaluate(id => { const C = TubeCAD, c = C.state.comps.find(k => k.id === id), r = document.querySelector("canvas").getBoundingClientRect(), v = C.state.view; return { x: r.left + c.x * v.scale + v.ox, y: r.top + c.y * v.scale + v.oy }; }, ids.sw);
  await cad.mouse.move(pos.x, pos.y); await cad.mouse.down();
  s = await until(q => q.led1 > 5e-3);
  const held = await cad.evaluate(id => TubeCAD.state.comps.find(k => k.id === id).params.pos, ids.sw);
  check(s.on && s.led1 > 5e-3 && s.lamp === 1 && held === "on", `holding the push button on the sheet lights the LED on pin 13 (${(s.led1 * 1000).toFixed(1)} mA) and the board's own`);
  await cad.mouse.up();
  s = await until(q => q.led1 < 1e-4);
  const let_go = await cad.evaluate(id => TubeCAD.state.comps.find(k => k.id === id).params.pos, ids.sw);
  check(s.on && s.led1 < 1e-4 && s.lamp === 0 && let_go === "off", "letting go releases it: the LED goes out, the run goes on");

  // the pot turned: the PWM's duty follows
  await cad.evaluate(id => { const C = TubeCAD; C.state.comps.find(k => k.id === id).params.pos = 0.75; C.commit(); }, ids.pot);
  s = await until(q => q.dots && q.dots.D9 && Math.abs(q.dots.D9.v - 0.25) < 0.02 && q.led2 < 3e-3);
  check(s.on && s.dots.D9 && Math.abs(s.dots.D9.v - 0.25) < 0.02 && s.led2 > 1e-3 && s.led2 < 3e-3, `turning the pot changes the duty in the running circuit (${Math.round(s.dots.D9.v * 100)} %, ${(s.led2 * 1000).toFixed(1)} mA)`);

  // a line typed to the sketch
  await cad.fill("#cd-send", "hello"); await cad.press("#cd-send", "Enter");
  s = await until(q => /got hello/.test(q.ser));
  const sent = await cad.evaluate(() => ({ v: document.getElementById("cd-send").value, focus: document.activeElement.id }));
  check(/got hello\n/.test(s.ser) && sent.v === "" && sent.focus === "cd-send", `a line typed in the serial monitor reaches the sketch (${JSON.stringify(s.ser.trim())}); the field is cleared and keeps the focus`);

  // the Transient tab draws the last seconds; its Run button stops the live run
  await cad.evaluate(() => { const b = [...document.querySelectorAll(".bom-tab, [data-tab]")].find(q => q.textContent.trim() === "Transient"); if (b) b.click(); });
  await cad.waitForTimeout(900);
  const plot = await cad.evaluate(() => ({ note: (document.querySelector("#tr-pane .tol-note") || {}).textContent || "", btn: document.getElementById("btn-tr-run").textContent, live: !!(TubeCAD.state.tran.result && TubeCAD.state.tran.result.live), chips: [...document.querySelectorAll("#tr-pane .tr-chip")].map(c => c.textContent.trim()), charts: document.querySelectorAll("#tr-pane svg").length }));
  check(plot.live && /^Run live: the last/.test(plot.note) && /Stop live/.test(plot.btn) && plot.charts > 0 && plot.chips.some(c => /D\(A1:D9\)/.test(c)), `the Transient tab draws the run as it goes (${plot.note.slice(0, 44)}…), with the pins the sketch drives (${plot.chips.join(", ")})`);
  await cad.click("#btn-tr-run");
  await cad.waitForTimeout(400);
  const stopped = await cad.evaluate(() => { const C = TubeCAD, r = C.state.tran.result; return { on: C.mcu().live.on, live: r && r.live, pts: r ? r.t.length : 0, btn: document.getElementById("btn-tr-run").textContent, leds: C.state.live.leds.size, y: C.transient.evalTrace("V(P9)").y ? 1 : 0 }; });
  check(!stopped.on && stopped.live === false && stopped.pts > 100 && /Run/.test(stopped.btn) && !/Stop/.test(stopped.btn) && stopped.leds === 0 && stopped.y, `■ Stop live there stops it; the last window stays as a run to zoom and measure (${stopped.pts} points)`);

  // a change to the sketch while it runs stops the run, and says why
  await cad.evaluate(() => { const b = [...document.querySelectorAll(".bom-tab, [data-tab]")].find(q => q.textContent.trim() === "Code"); if (b) b.click(); });
  await cad.click("#btn-cd-live");
  await until(q => q.on && q.t > 0.1);
  const why = await cad.evaluate(async id => { const C = TubeCAD, c = C.state.comps.find(k => k.id === id); c.params.code = c.params.code.replace("delay(10)", "delay(20)"); C.commit(); await new Promise(r => setTimeout(r, 300)); return { on: C.mcu().live.on, status: document.getElementById("cd-serial-note").textContent.match(/Run live stopped at [\d.]+ s: [^.]*\./) }; }, ids.U);
  check(!why.on && why.status && /sketch changed/.test(why.status[0]), `a change to the sketch stops the live run and says why (${why.status ? why.status[0] : "no status"})`);

  // an ESP32 whose IO12 is pulled up: the board does not start, the Checks and the serial monitor say why
  const boot = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const U = C.makeComp("mcu", { board: "esp32", code: "void setup(){ Serial.begin(115200); Serial.println(\"up\"); }\nvoid loop(){ delay(10); }" }, 300, 300, 0); S.comps.push(U);
    const pin = id => C.compPins(U).find(q => q.id === id), lab = (p, name) => { const dx = p.x < U.x ? -20 : 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp("netlabel", { name }, p.x + dx, p.y, 0)); };
    const g = pin("GND"); C.addSegment(g.x, g.y, g.x, g.y + 20); S.comps.push(C.makeComp("ground", {}, g.x, g.y + 20, 0));
    lab(pin("IO12"), "S12"); lab(pin("3V3"), "V3");
    const R = C.makeComp("resistor", { r: 10e3 }, 700, 200, 0); R.label = "R1"; S.comps.push(R);
    [["1", "S12"], ["2", "V3"]].forEach(([pid, name]) => { const p = C.compPins(R).find(q => q.id === pid); S.comps.push(C.makeComp("netlabel", { name }, p.x, p.y, 0)); });
    S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 1200));
    const i = C.circuitIssues(), st = S.sim.stress && S.sim.stress.get(U.id);
    document.getElementById("cd-stop").value = "20m"; document.getElementById("cd-stop").dispatchEvent(new Event("change"));
    C.mcu().runSketch(); await new Promise(r => setTimeout(r, 200)); while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    return { issues: (i.issues || i).map(String), stress: st ? st.note || "" : "", note: document.getElementById("cd-serial-note").textContent, ser: document.getElementById("cd-serial").textContent };
  });
  check(/does not start: IO12 is high \(2\.7\d V\) while the chip starts/.test(boot.stress + boot.issues.join(" ")) && /The board did not start its sketch: IO12 is high/.test(boot.note) && boot.ser === "", `an ESP32 with IO12 pulled up does not start: the Checks and the serial monitor say why (${boot.note.slice(0, 70)}…)`);
}
