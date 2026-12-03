// The Code tab with several boards (a tab per board, names, the outline on the sheet, the merged serial log, a
// sketch copied from another board, Serial from one board's TX to the other's RX), code completion, the pin
// constants named after the nets, and the AI code helper (its panel, what it sees, the change shown line by line,
// the run after a change is accepted)
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const TX = "void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(\"T=42\"); delay(100); }\n";
  const RX = "void setup() { Serial.begin(9600); pinMode(13, OUTPUT); }\nvoid loop() {\n  if (Serial.available()) { String s = Serial.readStringUntil('\\n'); if (s == \"T=42\") digitalWrite(13, HIGH); Serial.print(\"got \"); Serial.println(s); }\n}\n";
  const ids = await cad.evaluate(async ({ TX, RX }) => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = []; localStorage.removeItem("tubecad_code");
    const U1 = C.makeComp("mcu", { board: "uno", code: TX }, 300, 300, 0), U2 = C.makeComp("mcu", { board: "nano", code: RX, name: "Display" }, 900, 300, 0); U1.label = "A1"; U2.label = "A2"; S.comps.push(U1, U2);
    const lab = (U, pid, name) => { const p = C.compPins(U).find(q => q.id === pid), dx = p.x < U.x ? -20 : 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp("netlabel", { name }, p.x + dx, p.y, 0)); };
    lab(U1, "D1", "LINE"); lab(U2, "D0", "LINE"); lab(U1, "D7", "RELAY"); lab(U1, "A0", "bias sense"); lab(U2, "D13", "LAMP");
    [U1, U2].forEach(U => { const g = C.compPins(U).find(q => q.id === "GND"); C.addSegment(g.x, g.y, g.x, g.y + 20); S.comps.push(C.makeComp("ground", {}, g.x, g.y + 20, 0)); });
    const put = (type, par, x, y, l) => { const c = C.makeComp(type, par, x, y, 0); c.label = l; S.comps.push(c); return c; };
    const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x, p.y, 0)); };
    const r1 = put("resistor", { r: 1000 }, 620, 80, "R1"); join(r1, "1", "RELAY"); join(r1, "2", "0");
    const r2 = put("resistor", { r: 10e3 }, 620, 160, "R2"); join(r2, "1", "bias sense"); join(r2, "2", "0");
    const r3 = put("resistor", { r: 330 }, 1200, 80, "R3"), h = put("led", { color: "red" }, 1320, 80, "HL1"); join(r3, "1", "LAMP"); join(h, "K", "0"); { const a = C.compPins(r3)[1], b = C.compPins(h).find(q => q.id === "A"); C.addSegment(a.x, a.y, b.x, b.y); }
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U1);
    await new Promise(r => setTimeout(r, 900));
    return { U1: U1.id, U2: U2.id };
  }, { TX, RX });
  const tabs = () => cad.evaluate(() => [...document.querySelectorAll(".cd-tab")].map(t => t.textContent + (t.getAttribute("aria-selected") === "true" ? " *" : "")));
  let t = await tabs();
  check(t.length === 2 && t[0] === "A1 · Arduino UNO R3 *" && t[1] === "A2 · Display (Arduino Nano)", `two boards: a tab each, with the board's own name (${t.join(" | ")})`);
  check(await cad.evaluate(id => TubeCAD.mcu().editing() === id, ids.U1), "the board whose sketch is shown is outlined on the sheet");

  // ---- completion ----
  const ed = () => cad.evaluate(() => ({ v: document.getElementById("cd-text").value, open: !document.getElementById("cd-comp").hidden, items: [...document.querySelectorAll(".cd-ci")].map(l => l.querySelector(".cd-cl").textContent), sel: (document.querySelector('.cd-ci[aria-selected="true"] .cd-cd') || {}).textContent, doc: document.getElementById("cd-comp") && !document.getElementById("cd-comp").hidden ? document.getElementById("cd-comp-doc").textContent : "",
    act: document.getElementById("cd-text").getAttribute("aria-activedescendant"), exp: document.getElementById("cd-text").getAttribute("aria-expanded") }));
  await cad.click("#cd-text"); await cad.keyboard.press("Control+Home");
  await cad.keyboard.type("REL"); await cad.waitForTimeout(120);
  let e = await ed();
  check(e.open && e.items[0] === "RELAY" && e.sel === "const int RELAY = 7;" && e.exp === "true" && e.act === "cd-comp-0", `typing a net's name offers its pin constant (${e.items[0]}: ${e.sel})`);
  const box = await cad.evaluate(() => { const b = document.getElementById("cd-comp").getBoundingClientRect(), a = document.querySelector(".cd-area").getBoundingClientRect(); return { in: b.left >= a.left - 1 && b.right <= a.right + 1 && b.top >= a.top - 1 && b.bottom <= a.bottom + 1, below: b.top - a.top }; });
  check(box.in && box.below > 15 && box.below < 40, `the list opens under the caret, inside the editor (${box.below.toFixed(0)} px down)`);
  await cad.keyboard.press("Enter"); await cad.keyboard.press("Enter"); await cad.waitForTimeout(60);
  e = await ed();
  check(!e.open && e.v.startsWith("const int RELAY = 7;\nvoid setup()") && e.exp === "false", "Enter writes the constant; the list closes");
  await cad.keyboard.type("void pulse() { digi"); await cad.waitForTimeout(120);
  e = await ed();
  check(e.open && e.items.slice(0, 2).join() === "digitalRead,digitalWrite" && /digitalRead\(pin\)/.test(e.sel) && /Reads a pin/.test(e.doc), `the Arduino functions complete with their arguments and a line on what they do (${e.items.slice(0, 3).join(", ")}; ${e.doc})`);
  await cad.keyboard.press("ArrowDown"); await cad.keyboard.press("Tab"); await cad.keyboard.type("REL"); await cad.waitForTimeout(120);
  e = await ed();
  check(e.open && e.items[0] === "RELAY" && e.sel === "net RELAY on D7", "once declared, the constant is offered as the net's name");
  await cad.keyboard.press("Enter"); await cad.keyboard.type(", HIGH); }"); await cad.waitForTimeout(60);
  e = await ed();
  check(e.v.split("\n")[1].startsWith("void pulse() { digitalWrite(RELAY, HIGH); }void setup"), `Tab takes the chosen one, the caret between the brackets; the closing bracket is typed over, not doubled (${e.v.split("\n")[1].slice(0, 44)})`);
  await cad.keyboard.press("Enter"); await cad.keyboard.type("Serial."); await cad.waitForTimeout(120);
  e = await ed();
  check(e.open && e.items.includes("println") && e.items.includes("available"), "after Serial and a dot: its functions");
  await cad.keyboard.press("Escape"); await cad.waitForTimeout(40);
  e = await ed();
  const free = await cad.evaluate(() => document.getElementById("cd-text").dataset.free || "");
  check(!e.open && !free, "Esc closes the list and stays in the editor");
  await cad.keyboard.press("Control+Space"); await cad.waitForTimeout(80);
  check((await ed()).open, "Ctrl+Space opens it again");
  await cad.keyboard.press("Escape");
  for (let i = 0; i < 7; i++) await cad.keyboard.press("Backspace");
  await cad.keyboard.press("Backspace");

  // ---- pin names ----
  await cad.evaluate(() => TubeCAD.mcu().addConsts()); await cad.waitForTimeout(150);
  let v = await cad.evaluate(() => ({ v: document.getElementById("cd-text").value, undo: document.getElementById("cd-undo").textContent, st: document.getElementById("cd-status").textContent }));
  check(v.v.includes("const int BIAS_SENSE = A0;  // net bias sense\n") && (v.v.match(/const int RELAY/g) || []).length === 1 && v.v.includes("const int LINE = 1;") && /2 pin constants written/.test(v.undo), `writing the pin names adds the constants the sketch lacks, once each (${v.undo.trim()})`);
  await cad.evaluate(() => { const ta = document.getElementById("cd-text"); ta.value = ta.value.replace("const int RELAY = 7;", "const int RELAY = 8;"); ta.dispatchEvent(new Event("input")); });
  await cad.waitForTimeout(800);
  const prob = await cad.evaluate(() => [...document.querySelectorAll(".cd-prob")].map(p => p.textContent));
  check(prob.some(p => /RELAY is 8 here, but net RELAY is wired to D7 \(7\)/.test(p)), `a constant that disagrees with the wiring is pointed out (${prob.join(" | ").slice(0, 90)})`);
  await cad.evaluate(() => TubeCAD.mcu().addConsts()); await cad.waitForTimeout(700);
  v = await cad.evaluate(() => ({ v: document.getElementById("cd-text").value, undo: document.getElementById("cd-undo").textContent, prob: [...document.querySelectorAll(".cd-prob")].map(p => p.textContent).join(" | ") }));
  check(v.v.includes("const int RELAY = 7;") && /1 pin constant set to the wiring/.test(v.undo) && !/RELAY is/.test(v.prob), `writing the pin names sets that constant to the wiring, and the warning goes (${v.undo.trim()})`);
  await cad.evaluate(TX => { const ta = document.getElementById("cd-text"); ta.value = TX; ta.dispatchEvent(new Event("input")); }, TX);
  await cad.waitForTimeout(700);

  // a sketch broken and then mended just before the click on the other tab: the tab's error mark goes, the click still lands
  await cad.evaluate(() => { const ta = document.getElementById("cd-text"); ta.value = "void setup() { oops }\nvoid loop() {}\n"; ta.dispatchEvent(new Event("input")); ta.blur(); });
  await cad.waitForTimeout(200);
  check(/has errors/.test((await tabs())[0]), "a sketch with an error marks its tab");
  await cad.evaluate(TX => { const ta = document.getElementById("cd-text"); ta.focus(); ta.value = TX; ta.dispatchEvent(new Event("input")); }, TX);
  // ---- the second board: its tab, its place kept, a sketch copied ----
  await cad.evaluate(() => { const ta = document.getElementById("cd-text"); ta.focus(); ta.setSelectionRange(20, 20); });
  await cad.click(".cd-tab:nth-child(2)"); await cad.waitForTimeout(150);
  t = await tabs();
  const second = await cad.evaluate(id => ({ code: document.getElementById("cd-text").value, editing: TubeCAD.mcu().editing() === id, copy: [...document.querySelectorAll("#cd-example optgroup option")].map(o => o.textContent), who: !document.getElementById("cd-who").hidden }), ids.U2);
  check(/\*$/.test(t[1]) && /readStringUntil/.test(second.code) && second.editing, `a click on the other tab shows that board's sketch, and the outline moves to it (${t.join(" | ")}; ${second.code.slice(0, 30)}; ${second.editing})`);
  check(second.copy.length === 1 && /A1 · Arduino UNO R3/.test(second.copy[0]) && second.who, "the Example list offers the other board's sketch to copy; the serial monitor offers All boards");
  await cad.focus(".cd-tab.active"); await cad.keyboard.press("ArrowLeft"); await cad.waitForTimeout(120);
  const back = await cad.evaluate(() => ({ a: document.getElementById("cd-text").selectionStart, tab: document.activeElement.textContent }));
  check(back.a === 20 && /^A1/.test(back.tab), "the arrow keys move between the tabs; each sketch keeps its caret");
  // a double click on a board opens its sketch
  const at = await cad.evaluate(id => { const C = TubeCAD, c = C.state.comps.find(k => k.id === id), r = document.querySelector("canvas").getBoundingClientRect(), w = C.state.view; return { x: r.left + c.x * w.scale + w.ox, y: r.top + c.y * w.scale + w.oy }; }, ids.U2);
  await cad.mouse.dblclick(at.x, at.y); await cad.waitForTimeout(200);
  check(/\*$/.test((await tabs())[1]), "a double click on a board on the sheet opens its sketch");
  await cad.evaluate(() => { TubeCAD.mcu().state.id && 0; const c = TubeCAD.mcu().current(); c.params.code = "void setup() { broken }\nvoid loop() {}\n"; TubeCAD.commit(); });
  await cad.waitForTimeout(300);
  t = await tabs();
  check(/has errors/.test(t[1]) && !/has errors/.test(t[0]), `a board whose sketch has errors is marked on its tab (${t[1]})`);
  await cad.evaluate(RX => { const c = TubeCAD.mcu().current(); c.params.code = RX; TubeCAD.commit(); }, RX);
  await cad.waitForTimeout(300);

  // ---- both boards run; one prints, the other reads it ----
  await cad.evaluate(() => { const st = document.getElementById("cd-stop"); st.value = "350m"; st.dispatchEvent(new Event("change")); TubeCAD.mcu().runSketch(); });
  await cad.waitForFunction(() => !TubeCAD.state.tran.job && TubeCAD.mcu().state.run, null, { timeout: 60000 });
  await cad.waitForTimeout(200);
  let ser = await cad.evaluate(() => ({ text: document.getElementById("cd-serial").textContent, note: document.getElementById("cd-serial-note").textContent }));
  check(/^(got T=42\n){2,4}$/.test(ser.text) && /Its RX pin is wired to the TX pin of A1/.test(ser.note), `A1's TX on A2's RX: A2 reads what A1 prints (${ser.text.split("\n").length - 1} lines; ${ser.note.slice(0, 60)}…)`);
  await cad.selectOption("#cd-who", "all"); await cad.waitForTimeout(100);
  ser = await cad.evaluate(() => document.getElementById("cd-serial").textContent.split("\n").filter(Boolean));
  const order = ser.map(l => l.slice(0, 2)).join(" ");
  check(ser.some(l => l === "A1: T=42") && ser.some(l => l === "A2: got T=42") && /A1 A1 A2/.test(order) && ser.indexOf("A2: got T=42") > ser.indexOf("A1: T=42"), `All boards: one log in the order printed, each line with its board (${ser.slice(0, 4).join(" / ")})`);
  await cad.selectOption("#cd-who", "one");

  // ---- the AI helper ----
  const sent = [];
  const NEW = "const int LAMP = 13;\n\nvoid setup() {\n  Serial.begin(9600);\n  pinMode(LAMP, OUTPUT);\n}\n\nvoid loop() {\n  if (Serial.available()) {\n    String s = Serial.readStringUntil('\\n');\n    digitalWrite(LAMP, s == \"T=42\");\n    Serial.print(\"got \");\n    Serial.println(s);\n  }\n}\n";
  await cad.route("https://api.anthropic.com/**", async route => {
    const body = JSON.parse(route.request().postData() || "{}"), q = JSON.stringify(body); sent.push(q);
    const text = /Explain what this sketch does/.test(q) ? "It waits for a line on Serial and lights the lamp on pin 13 when the line is T=42."
      : /Change the sketch as asked/.test(q) ? "The lamp now follows the last line, and the pin has its net's name.\n\n```cpp\n" + NEW + "```\n"
        : /Check the sketch against the wiring/.test(q) ? "No mismatches found." : "ok";
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn" }) });
  });
  const ai = () => cad.evaluate(() => ({ open: !document.getElementById("cd-ai").hidden, ser: !document.getElementById("cd-ser-box").hidden, status: document.getElementById("cd-ai-status").textContent, out: document.getElementById("cd-ai-out").textContent, form: !document.getElementById("cd-ai-form").hidden,
    ask: document.getElementById("cd-ai-ask").textContent, need: document.getElementById("cd-ai-need").hidden ? "" : document.getElementById("cd-ai-need").textContent, focus: document.activeElement.id || document.activeElement.textContent, who: document.getElementById("cd-ai-who").textContent,
    add: document.querySelectorAll(".cd-dl.add").length, del: document.querySelectorAll(".cd-dl.del").length, code: document.getElementById("cd-text").value }));
  const pickAi = async act => { await cad.click("#btn-cd-ai"); await cad.click(`[data-ai-act="${act}"]`); await cad.waitForTimeout(150); };
  await cad.evaluate(() => localStorage.removeItem("tubecad_ai"));
  await pickAi("explain");
  let a = await ai();
  check(a.open && !a.ser && /uses your own AI key/.test(a.status) && a.who === "No API key" && sent.length === 0, "with no key the AI helper says what it needs and offers AI settings; nothing is sent");
  await cad.evaluate(() => localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-ant-test" } })));
  await pickAi("explain");
  await cad.waitForFunction(() => /lights the lamp/.test(document.getElementById("cd-ai-out").textContent), null, { timeout: 15000 });
  a = await ai();
  const q0 = sent[0] || "";
  check(/lights the lamp on pin 13/.test(a.out) && a.add === 0 && /Board: A2, Arduino Nano/.test(q0) && /D13 \(net LAMP\): R3 330/.test(q0) && /D0\/RX \(net LINE\): A1 /.test(q0) && /const int LAMP = 13;/.test(q0) && /Other boards on the sheet: A1 Arduino UNO R3/.test(q0) && /got T=42/.test(q0),
    "Explain: the model is given the board, what is on each pin, the net constants, the other board and the last run's output; its answer is shown as text");
  await cad.click("#cd-ai-seen summary"); await cad.waitForTimeout(80);
  const seen = await cad.evaluate(() => document.getElementById("cd-ai-ctx").textContent);
  check(/What is wired to the board's pins:\n- D0\/RX \(net LINE\)/.test(seen) && /The sketch now:/.test(seen), "What the AI sees shows exactly that text");
  await pickAi("change");
  a = await ai();
  check(a.form && a.ask === "What should change?" && a.focus === "cd-ai-text", "Change… asks what to change, the cursor in its box");
  await cad.click("#btn-cd-ai-go"); await cad.waitForTimeout(80);
  a = await ai();
  check(/Say what to change/.test(a.need) && sent.length === 1 && a.focus === "cd-ai-text", "an empty request is not sent: the box says what to type");
  await cad.fill("#cd-ai-text", "let the lamp follow the last line, and name the pin after its net");
  await cad.keyboard.press("Control+Enter");
  await cad.waitForSelector("[data-ai=accept]", { timeout: 15000 });
  a = await ai();
  check(a.add >= 8 && a.del >= 2 && /The lamp now follows/.test(a.out) && /\+\d+ −\d+ lines/.test(a.out) && !/const int LAMP/.test(a.code) && a.focus === "Accept changes", `the change is shown line by line (+${a.add} −${a.del}) before anything is touched; the cursor is on Accept changes`);
  await cad.click("[data-ai=accept]");
  await cad.waitForFunction(() => /ran once with the circuit: no error/.test(document.getElementById("cd-ai-out").textContent), null, { timeout: 60000 });
  a = await ai();
  check(a.code === NEW && /no error, no check raised/.test(a.out), "Accept puts the sketch in and runs it once with the circuit: no error, no check");
  await cad.click('[data-act="undo"]'); await cad.waitForTimeout(150);
  check((await ai()).code === RX, "Take them back restores the sketch as it was");
  await cad.click("#btn-cd-ai-close"); await cad.waitForTimeout(80);
  a = await ai();
  check(!a.open && a.ser && a.focus === "cd-text", "closing the helper brings the serial monitor back, the cursor in the editor");
  await cad.unroute("https://api.anthropic.com/**");
  await cad.evaluate(() => localStorage.removeItem("tubecad_ai"));
}
