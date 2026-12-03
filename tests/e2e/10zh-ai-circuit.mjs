// AI ▾ → Write code… on a wired board (was Write from the circuit…) (mcu-ai.js, cad-mcu.js): the model is given what the app recognised on the pins and
// the starting sketch written from the wiring; the description may be left empty; for a board that runs its built
// program the answer is judged by the real compiler, and one it refuses goes back once before it is shown.
import { browser, U, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
const cx = await browser.newContext({ viewport: { width: 1500, height: 900 }, exact: true });
const cad = await cx.newPage();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
// a UNO with nothing wired, then: an LED on D13 through 330 Ω to ground, a button from D2 to ground
const put = wired => cad.evaluate(async wired => {
  const C = TubeCAD, S = C.state;
  if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
  S.comps = []; S.wires = []; S.blocks = [];
  const mk = (type, par, x, y, lab) => { const c = C.makeComp(type, par, x, y, 0); c.label = lab; S.comps.push(c); return c; };
  const join = (c, pid, name) => { const p = C.compPins(c).find(q => q.id === pid), dx = (Math.sign(p.x - c.x) || 1) * 20; C.addSegment(p.x, p.y, p.x + dx, p.y); S.comps.push(C.makeComp(name === "0" ? "ground" : "netlabel", name === "0" ? {} : { name }, p.x + dx, p.y, 0)); };
  const A = mk("mcu", { board: "uno", code: "void setup() {\n}\n\nvoid loop() {\n}\n" }, 300, 300, "A1"); join(A, "GND", "0");
  if (wired) {
    join(A, "D13", "LAMP"); join(A, "D2", "KEY");
    const r = mk("resistor", { r: 330 }, 900, 300, "R1"), d = mk("led", {}, 1100, 300, "D1"), sw = mk("spst", {}, 900, 500, "SB1");
    const two = c => C.compPins(c).map(p => p.id);
    join(r, two(r)[0], "LAMP"); join(r, two(r)[1], "LA"); join(d, "A", "LA"); join(d, "K", "0"); join(sw, two(sw)[0], "KEY"); join(sw, two(sw)[1], "0");
  }
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(A.id); C.commit(); C.fitView(); C.mcu().open(A);
  await new Promise(q => setTimeout(q, 800));
  ["btn-cd-bd-close", "btn-cd-test-close", "btn-cd-ai-close"].forEach(b => { const e = document.getElementById(b); if (e && e.getClientRects().length) e.click(); });
  return A.id;
}, wired);
const BAD = "const int LAMP = 13;\nconst int KEY = 2;\n\nvoid setup() {\n  pinMode(LAMP, OUTPUT)\n  pinMode(KEY, INPUT_PULLUP);\n}\n\nvoid loop() {\n  digitalWrite(LAMP, digitalRead(KEY) == LOW);\n}\n";
const GOOD = BAD.replace("pinMode(LAMP, OUTPUT)\n", "pinMode(LAMP, OUTPUT);\n  Serial.begin(9600);\n  Serial.println(F(\"ready\"));\n");
const sent = [];
await cad.route("https://api.anthropic.com/**", async route => {
  const body = JSON.parse(route.request().postData() || "{}"), q = JSON.stringify(body); sent.push(body);
  const text = /the app's compiler refuses it/.test(q) ? "A semicolon was missing after the first pinMode().\n\n```cpp\n" + GOOD + "```\n" : "D1 (the LED on D13) is lit while SB1 (the button on D2) is held.\n\n```cpp\n" + BAD + "```\n";
  await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn" }) });
});
await cad.evaluate(() => localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-ant-test" } })));
const ai = () => cad.evaluate(() => ({ status: document.getElementById("cd-ai-status").textContent, out: document.getElementById("cd-ai-out").textContent, form: !document.getElementById("cd-ai-form").hidden, ask: document.getElementById("cd-ai-ask").textContent, go: document.getElementById("btn-cd-ai-go").textContent,
  need: document.getElementById("cd-ai-need").hidden ? "" : document.getElementById("cd-ai-need").textContent, focus: document.activeElement.id || document.activeElement.textContent, code: document.getElementById("cd-text").value }));
const pickAi = async act => { await cad.click("#btn-cd-ai"); await cad.click(`[data-ai-act="${act}"]`); await cad.waitForTimeout(150); };

// -- nothing wired: nothing is asked
await put(false);
await pickAi("write");
let a = await ai();
const one = await cad.evaluate(() => [...document.querySelectorAll("[data-ai-act]")].map(b => b.dataset.aiAct).join(" "));
check("AI ▾ has one item that writes a sketch", one === "write explain fix check change", one);
check("with nothing on the board's pins Write code… asks what the board should do, with no word of leaving it empty", a.form && a.ask === "What should the board do?" && sent.length === 0, a);
await cad.click("#btn-cd-ai-go"); await cad.waitForTimeout(150);
a = await ai();
check("and an empty description is not sent then: the helper says nothing is wired yet", /Nothing is wired to the board's pins yet/.test(a.need) && sent.length === 0, a);
await cad.click("#btn-cd-ai-close");

// -- the wired board: the description is optional
await put(true);
await pickAi("write");
a = await ai();
check("on a wired board Write code… says the description may be left empty, the cursor in its box", a.form && /Leave this empty/.test(a.ask) && a.go === "Write code" && a.focus === "cd-ai-text", a);
await cad.click("#btn-cd-ai-go");
await cad.waitForSelector("[data-ai=accept]", { timeout: 240000 });
a = await ai();
const q0 = sent[0] ? sent[0].messages.map(m => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n") : "", sys = sent[0] ? JSON.stringify(sent[0].system) : "";
check("the empty description is sent as it is: the model is told to work out what the circuit is for", sent.length >= 1 && /The user gave no description/.test(q0) && a.need === "", q0.slice(-400));
check("the model gets what the app recognised on the pins", /What the app recognised on the pins/.test(q0) && /D13: LED D1 through R1/.test(q0) && /D2: button SB1 to ground/.test(q0), (/recognised on the pins[^]{0,300}/.exec(q0) || [q0.slice(0, 300)])[0]);
check("and the starting sketch written from the wiring, with its pin constants", /A starting sketch the app wrote from this wiring/.test(q0) && /const int LAMP = 13;/.test(q0) && /INPUT_PULLUP/.test(q0), (/A starting sketch[^]{0,400}/.exec(q0) || [""])[0]);
check("for a board that runs its built program the rules allow libraries and the whole language", /built by the real compiler for this chip/.test(sys) && !/other libraries do not run here/.test(sys) && /built with the Arduino IDE's compiler/.test(q0), sys.slice(0, 300));
const q1 = sent[1] ? JSON.stringify(sent[1].messages) : "";
check("the first answer does not build, so it goes back once with the compiler's own error", sent.length === 2 && /the app's compiler refuses it/.test(q1) && /expected ';' before 'pinMode'|expected .;. before/.test(q1) && /did not compile/.test(a.out), q1.slice(0, 500) + " | " + a.out.slice(0, 300));
check("the second answer is shown line by line, nothing touched yet", /A semicolon was missing/.test(a.out) && !/Serial\.begin/.test(a.code) && a.focus === "Accept changes", a.out.slice(0, 200));
await cad.fill("#cd-stop", "50m"); await cad.press("#cd-stop", "Tab"); await cad.click("[data-ai=accept]");
await cad.waitForFunction(() => /ran once with the circuit|still raises/.test(document.getElementById("cd-ai-out").textContent), null, { timeout: 240000 });
a = await ai();
const ser = await cad.evaluate(() => document.getElementById("cd-serial").textContent);
check("Accept puts the sketch in, builds it and runs it once with the circuit", a.code === GOOD && /no error, no check raised/.test(a.out), a.out);
check("the built program ran: it printed its line", /ready/.test(ser), ser);

// -- a description is passed on; Russian interface
await pickAi("write");
await cad.fill("#cd-ai-text", "a lamp that stays on for 5 s after the button");
await cad.keyboard.press("Control+Enter");
// (the stand-in answers with the sketch that is already in: nothing to accept this time)
await cad.waitForFunction(() => /nothing to change/.test(document.getElementById("cd-ai-out").textContent), null, { timeout: 240000 });
const q2 = sent[2] ? JSON.stringify(sent[2].messages) : "";
check("a description, when given, is what the model is asked for", /What the circuit should do: a lamp that stays on for 5 s after the button/.test(q2) && !/gave no description/.test(q2), q2.slice(-300));
await cad.click("#btn-cd-ai-close");
await cad.evaluate(() => window.I18n.set("ru")); await cad.waitForTimeout(400);
const ru = await cad.evaluate(() => document.querySelector('[data-ai-act="write"]').textContent);
check("the menu item is translated", ru === "Написать код…", ru);
await cad.evaluate(() => window.I18n.set("en"));
await cad.unroute("https://api.anthropic.com/**");
await cad.evaluate(() => localStorage.removeItem("tubecad_ai"));
check("no errors on the page", !pageErrors.length, pageErrors);
await cx.close();
