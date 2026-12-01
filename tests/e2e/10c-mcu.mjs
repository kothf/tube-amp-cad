// Microcontroller boards in the CAD: an Arduino UNO R3 with its sketch driving an LED, the Code tab
// (editor, problems, examples, serial monitor), the run in the Transient tab, the checks, the board's
// footprint, BOM line and SPICE export; an ESP32-DevKitC's pins
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const SKETCH = "void setup() {\n  pinMode(13, OUTPUT);\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  digitalWrite(13, HIGH);\n  Serial.println(\"on\");\n  delay(100);\n  digitalWrite(13, LOW);\n  Serial.println(\"off\");\n  delay(100);\n}\n";
  const built = await cad.evaluate(async code => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y, rot, label) => { const c = C.makeComp(type, params, x, y, rot || 0); if (label) c.label = label; S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id);
    const wire = (a, b, hFirst) => C.lRoute(a.x, a.y, b.x, b.y, hFirst !== false).forEach(s => C.addSegment(...s));
    const gnd = p => { const g = add("ground", {}, p.x, p.y + 30); wire(p, pin(g, "G"), false); };
    const U = add("mcu", { code }, 400, 300, 0);
    gnd(pin(U, "GND"));
    const d = pin(U, "D13"), R = add("resistor", { r: 220 }, d.x + 60, d.y, 0), L = add("led", {}, d.x + 150, d.y, 0);
    wire(d, pin(R, "1")); wire(pin(R, "2"), pin(L, "A")); gnd(pin(L, "K"));
    S.sel.comps.clear(); S.sel.comps.add(U.id);
    C.commit(); C.fitView(); C.updateInspector();
    await new Promise(r => setTimeout(r, 1500));
    const issues = C.circuitIssues ? C.circuitIssues() : [];
    return { id: U.id, label: U.label, pins: C.compPins(U).map(p => p.id), issues: (issues.issues || issues).map(String), led: L.id, r: R.id };
  }, SKETCH);
  check(built.label === "A1" && built.pins.length === 26 && ["VIN", "5V", "3V3", "GND", "RESET", "AREF", "A0", "A5", "D0", "D13"].every(p => built.pins.includes(p)), `an Arduino UNO R3 is part ${built.label} with its ${built.pins.length} pins`);
  check(!built.issues.some(t => /Unconnected pins/.test(t)), `a board's unused pins are no wiring problem (${built.issues.join(" | ") || "no issues"})`);

  // the inspector: the board, how it is powered, the sketch and the way into the Code tab
  const insp = await cad.evaluate(() => ({ text: document.getElementById("inspector").textContent, btn: !!document.getElementById("btn-mcu-code") }));
  check(insp.btn && /Board/.test(insp.text) && /Powered from/.test(insp.text) && /12 lines/.test(insp.text), "the inspector shows the board, its supply and the sketch's length, with Edit code");
  await cad.click("#btn-mcu-code");
  await cad.waitForSelector("#cd-text");
  const tab = await cad.evaluate(() => ({ on: document.querySelector('.dock-tab[data-tab="code"]').classList.contains("active"), code: document.getElementById("cd-text").value, focus: document.activeElement.id,
    status: document.getElementById("cd-status").textContent, gutter: document.getElementById("cd-gutter").textContent.split("\n").length, board: document.getElementById("cd-board").selectedOptions[0].textContent, note: document.getElementById("cd-serial-note").textContent }));
  check(tab.on && tab.code.startsWith("void setup()") && tab.focus === "cd-text", "Edit code opens the Code tab on the sketch, the cursor in the editor");
  check(/Ready to run/.test(tab.status) && tab.gutter === 14 && /A1 · Arduino UNO R3/.test(tab.board), `the sketch is checked (${tab.status}), its lines numbered, its board named (${tab.board})`);
  check(/Nothing yet/.test(tab.note), "the serial monitor says what to do before the first run");

  // the steady simulation holds the pins as the sketch has them when it first waits: the LED is on
  const dc = await cad.evaluate(async ({ led }) => { const C = TubeCAD; await C.runSim(); await new Promise(r => setTimeout(r, 800)); const c = C.state.comps.find(k => k.id === led), i = C.pinCurrents() && C.pinCurrents().get(c.id + ":A"); return { i, err: C.state.sim.error }; }, built);
  check(!dc.err && dc.i > 0.010 && dc.i < 0.016, `at the operating point the sketch holds pin 13 high: ${(dc.i * 1000).toFixed(1)} mA in the LED`);

  // run for half a second: the serial output, the loop count, the pin among the traces
  await cad.fill("#cd-stop", "0.5"); await cad.dispatchEvent("#cd-stop", "change");
  await cad.click("#btn-cd-run");
  await cad.waitForFunction(() => !TubeCAD.state.tran.job && TubeCAD.state.tran.result, null, { timeout: 60000 });
  await cad.waitForTimeout(300);
  const ran = await cad.evaluate(() => ({ ser: document.getElementById("cd-serial").textContent, note: document.getElementById("cd-serial-note").textContent, baud: document.getElementById("cd-baud").textContent,
    traces: TubeCAD.transient.shown().map(q => q.expr), stop: TubeCAD.transient.opts.stop, d13: (() => { const q = TubeCAD.transient.shown().find(x => /D\(A1:D13\)/.test(x.expr)); return q && q.y ? [Math.min(...q.y), Math.max(...q.y)] : null; })() }));
  check(ran.ser === "on\noff\non\noff\non\n" && ran.baud === "9600 baud", `the serial monitor shows what the sketch printed in 0.5 s (${JSON.stringify(ran.ser)}, ${ran.baud})`);
  check(/loop\(\) ran 2 times/.test(ran.note) && ran.stop === "0.5", `the note counts loop()'s passes (${ran.note.slice(0, 40)}), Run for is the Transient's stop time`);
  check(ran.traces.includes("D(A1:D13)") && ran.d13 && ran.d13[0] === 0 && ran.d13[1] === 1, `the pin the sketch drove is plotted as a logic trace (${ran.traces.join(", ")})`);
  await cad.click("#cd-times"); 
  check(/^\[0\.000 s\] on\n\[0\.\d+ s\] off/.test(await cad.textContent("#cd-serial")), "Time of each line puts the simulation's time before every line");
  await cad.click("#cd-times");

  // a mistake: the line marked, the problem a link to it, nothing runs; the old output is called old
  await cad.fill("#cd-text", "void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() { }\n");
  await cad.waitForFunction(() => /error/.test(document.getElementById("cd-status").textContent));
  const bad = await cad.evaluate(() => ({ status: document.getElementById("cd-status").textContent, prob: document.querySelector(".cd-prob.err").textContent, mark: [...document.querySelectorAll("#cd-hl .cd-line.err")].length, gut: document.querySelector("#cd-gutter .err").textContent,
    stale: document.getElementById("cd-serial-note").textContent, kept: TubeCAD.state.comps.find(c => c.type === "mcu").params.code.includes("OUTPUT)\n}") }));
  check(/1 error/.test(bad.status) && /line 3/.test(bad.prob) && /expected ";"/.test(bad.prob) && bad.mark === 1 && bad.gut === "3", `a missing ; is reported in words with its line (${bad.prob})`);
  check(/before your last change/.test(bad.stale) && bad.kept, "the typed sketch is kept in the part, and the serial output says it is from the run before");
  await cad.click(".cd-prob.err");
  const sel = await cad.evaluate(() => { const t = document.getElementById("cd-text"); return [document.activeElement.id, t.value.slice(t.selectionStart, t.selectionEnd)]; });
  check(sel[0] === "cd-text" && sel[1] === "}", "a click on the problem selects its line in the editor");
  await cad.click("#btn-cd-run");
  const blocked = await cad.evaluate(() => ({ job: !!TubeCAD.state.tran.job, st: document.getElementById("status-sim").textContent }));
  check(!blocked.job && /error on line 3/.test(blocked.st), `Run sketch with an error runs nothing and says why (${blocked.st.slice(0, 60)})`);
  const issue = await cad.evaluate(() => { const r = TubeCAD.circuitIssues(); return (r.issues || r).map(String).find(t => /sketch has an error/.test(t)) || ""; });
  check(/A1 \(Arduino UNO R3\): its sketch has an error on line 3/.test(issue), "the Checks list the board whose sketch cannot run");

  // an example in the sketch's place, and the sketch back with one press
  await cad.selectOption("#cd-example", "fade");
  const ex = await cad.evaluate(() => ({ code: document.getElementById("cd-text").value, undo: document.getElementById("cd-undo").textContent, status: document.getElementById("cd-status").textContent }));
  check(/analogWrite\(LED, level\)/.test(ex.code) && /Bring my sketch back/.test(ex.undo) && /Ready to run/.test(ex.status), "an example replaces the sketch and offers the old one back");
  await cad.click('#cd-undo [data-act="undo"]');
  check((await cad.inputValue("#cd-text")).includes("pinMode(13, OUTPUT)\n}"), "Bring my sketch back restores it");
  // the keyboard: Tab indents, Esc then Tab leaves the editor
  await cad.evaluate(() => { const t = document.getElementById("cd-text"); t.focus(); t.setSelectionRange(0, 0); });
  await cad.keyboard.press("Tab");
  const tabbed = await cad.inputValue("#cd-text");
  await cad.keyboard.press("Escape"); await cad.keyboard.press("Tab");
  check(tabbed.startsWith("  void setup()") && await cad.evaluate(() => document.activeElement.id !== "cd-text"), "Tab indents in the editor; after Esc it moves on (no keyboard trap)");
  await cad.fill("#cd-text", SKETCH); await cad.waitForFunction(() => /Ready to run/.test(document.getElementById("cd-status").textContent));

  // too much current: the LED's resistor shorted to 10 Ω
  const hot = await cad.evaluate(async ({ r }) => { const C = TubeCAD; C.state.comps.find(k => k.id === r).params.r = 10; C.commit(); await C.runSim(); await new Promise(q => setTimeout(q, 800)); const res = C.circuitIssues(); return (res.issues || res).map(String).filter(t => /^A1/.test(t)); }, built);
  check(hot.some(t => /D13 carries .*mA, over the (20|40) mA/.test(t)), `a pin over its current is in the Checks (${hot.join(" | ")})`);
  await cad.evaluate(({ r }) => { TubeCAD.state.comps.find(k => k.id === r).params.r = 220; TubeCAD.commit(); }, built);

  // the BOM line, the board's footprint, the SPICE export
  const more = await cad.evaluate(() => {
    const C = TubeCAD, row = C.bomData().rows.find(r => /Microcontroller board/.test(r.desc)), sp = C.spiceNetlist();
    return { row: row && [row.desc, row.value, row.partno], spice: /microcontroller board \(Arduino UNO R3\)/.test(sp) };
  });
  check(more.row && more.row[1] === "Arduino UNO R3" && more.row[2] === "A000066", `the BOM lists the board with Arduino's order code (${more.row})`);
  check(more.spice, "the SPICE export names the board and leaves its pins open (the sketch runs here only)");

  // an ESP32-DevKitC: other pins, the same sketch tools
  const esp = await cad.evaluate(async ({ id }) => {
    const C = TubeCAD, c = C.state.comps.find(k => k.id === id); c.params.board = "esp32"; C.commit(); C.updateInspector(); C.mcu().render(); await new Promise(r => setTimeout(r, 200));
    return { pins: C.compPins(c).map(p => p.id), ex: [...document.getElementById("cd-example").options].map(o => o.value), info: document.getElementById("inspector").textContent };
  }, built);
  check(esp.pins.includes("IO25") && esp.pins.includes("EN") && !esp.pins.includes("D13") && esp.ex.includes("ledc") && !esp.ex.includes("fade") && /ESP32-WROOM-32E/.test(esp.info), `as an ESP32-DevKitC it has GPIO pins and its own examples (${esp.pins.length} pins)`);
  // every example sketch compiles for its boards (interrupts, timers, Servo and EEPROM among them)
  const exs = await cad.evaluate(() => TubeCAD.mcu().examples.filter(x => x.code).map(x => {
    const bad = McuBoards.list.filter(b => x.arch === "any" || x.arch === b.arch).map(b => McuSketch.compile(x.code, b)).filter(r => !r.ok);
    return { id: x.id, err: bad.length ? `line ${bad[0].errors[0].line}: ${bad[0].errors[0].msg}` : "" };
  }));
  check(exs.length >= 14 && exs.every(x => !x.err), `all ${exs.length} example sketches compile${exs.filter(x => x.err).map(x => `; ${x.id}: ${x.err}`).join("")}`);
  await cad.evaluate(() => { TubeCAD.toggleBom(false); });
}
