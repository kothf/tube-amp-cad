// The Code tab's tidy toolbar (Sketch ▾, Tools ▾) and the serial monitor of the real board (Web Serial), against
// a port written here that prints as a board would.
import { cad, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${typeof got === "string" ? got : JSON.stringify(got)}`);
cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
const SKETCH = "void setup() { Serial.begin(115200); }\nvoid loop() { Serial.println(analogRead(A0)); delay(200); }\n";
await cad.evaluate(async code => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const U = C.makeComp("mcu", { board: "uno", code }, 460, 340, 0); U.label = "A1"; S.comps.push(U);
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 500));
}, SKETCH);

// --- a lone board on USB runs as it stands: the cable's ground is the circuit's -----------------------------------
{
  await cad.waitForFunction(() => TubeCAD.state.sim.result && !TubeCAD.state.sim.busy, null, { timeout: 30000 }).catch(() => {});
  const g = await cad.evaluate(() => ({ ground: TubeCAD.state.comps.some(c => c.type === "ground"), has: TubeCAD.topo().hasGround, ok: !!(TubeCAD.state.sim.result && TubeCAD.state.sim.result.ok), err: TubeCAD.state.sim.error }));
  check("a UNO alone on the sheet, fed from USB, simulates with no ground symbol", !g.ground && g.has && g.ok && !g.err, g);
  await cad.fill("#cd-stop", "1"); await cad.press("#cd-stop", "Tab"); await cad.click("#btn-cd-run");
  await cad.waitForFunction(() => /\d+\r?\n/.test(document.getElementById("cd-serial").textContent), null, { timeout: 120000 }).catch(() => {});
  const ser = await cad.evaluate(() => document.getElementById("cd-serial").textContent);
  check("and Run sketch runs it: the sketch prints", /^\d+\r?\n\d+/.test(ser), ser.slice(0, 40));
  // fed from the circuit instead, the board has no supply and no ground: the old message stands
  const ext = await cad.evaluate(async () => { const C = TubeCAD, U = C.state.comps.find(c => c.type === "mcu"); U.params.power = "ext"; C.state.topo = null; const has = C.topo().hasGround; delete U.params.power; C.state.topo = null; C.commit(); return has; });
  check("a board fed from the circuit still needs a ground symbol", ext === false, ext);
}

// --- the toolbar: two ways in front, the rest in two menus -------------------------------------------------------
{
  const t = await cad.evaluate(() => {
    const vis = id => { const el = document.getElementById(id); return !!(el && el.offsetWidth); };
    const row = [...document.querySelectorAll('.bom-tools[data-for="code"] > *')].filter(el => el.offsetWidth).map(el => el.id || el.textContent.trim().slice(0, 12));
    return { row, shown: ["btn-cd-run", "btn-cd-live", "btn-cd-upload", "btn-cd-ai", "btn-cd-sketch", "btn-cd-tools"].every(vis), tucked: ["btn-cd-pins", "btn-cd-module", "btn-cd-test", "btn-cd-build", "btn-cd-open", "btn-cd-save", "cd-example", "cd-exact"].every(id => !vis(id)) };
  });
  check("Run, Run live, Upload…, AI, Sketch and Tools are in front; the other eight controls are in the two menus", t.shown && t.tucked && t.row[0] === "btn-cd-run", t);
  await cad.click("#btn-cd-tools");
  const open = await cad.evaluate(() => [...document.querySelectorAll("#cd-tools-menu .menu-item")].filter(el => el.offsetWidth).map(el => el.textContent.trim()));
  check("Tools ▾ lists Pins, Module…, Test script and Build", /^Pins( · \d+)?\|Module…\|Test script\|Build$/.test(open.join("|")), open);
  await cad.click("#btn-cd-pins"); await cad.waitForTimeout(250);
  const p = await cad.evaluate(() => ({ pins: !document.getElementById("cd-pins").hidden, menu: document.querySelector("#cd-tools-menu .menu-list").hidden, mark: document.getElementById("btn-cd-tools").classList.contains("active"), tick: document.getElementById("btn-cd-pins").classList.contains("active") }));
  check("a tool opens from the menu, the menu shuts, and Tools ▾ shows that one of its tools is open", p.pins && p.menu && p.mark && p.tick, p);
  await cad.click("#btn-cd-tools"); await cad.click("#btn-cd-pins"); await cad.waitForTimeout(200);
  await cad.click("#btn-cd-sketch");
  await cad.selectOption("#cd-example", "fade"); await cad.waitForTimeout(400);
  const e = await cad.evaluate(() => ({ menu: document.querySelector("#cd-sketch-menu .menu-list").hidden, code: /Fade/.test(document.getElementById("cd-text").value) }));
  check("Sketch ▾ holds the examples: one is put in and the menu shuts", e.menu && e.code, e);
  await cad.evaluate(code => { const C = TubeCAD, U = C.state.comps.find(c => c.type === "mcu"); U.params.code = code; C.mcu().open(U); }, SKETCH);
  await cad.waitForTimeout(300);
}

// --- the real board's serial monitor -----------------------------------------------------------------------------
{
  // a port that prints a number five times a second once it is open, and keeps what is written to it
  await cad.evaluate(() => {
    const mk = () => {
      let wake = null, out = [], timer = 0, n = 0; const port = { opens: [], got: "", closed: 0,
        getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x0043 }),
        async open(o) { port.opens.push(o.baudRate); out = []; timer = setInterval(() => { out.push(...new TextEncoder().encode(`${500 + (n++ % 7)}\r\n`)); if (wake) wake(); }, 60); },
        async close() { clearInterval(timer); port.closed++; },
        readable: { getReader: () => { let off = false; return { async read() { while (!out.length && !off) await new Promise(r => { wake = r; setTimeout(r, 30); }); if (off) return { done: true }; return { value: Uint8Array.from(out.splice(0)), done: false }; }, async cancel() { off = true; if (wake) wake(); }, releaseLock() {} }; } },
        writable: { getWriter: () => ({ async write(b) { port.got += new TextDecoder().decode(b); }, releaseLock() {} }) } };
      return port;
    };
    const p = window.__rb = mk(); window.__realSerial = navigator.serial;
    Object.defineProperty(navigator, "serial", { configurable: true, value: { getPorts: async () => [p], requestPort: async () => p, addEventListener() {} } });
  });
  await cad.evaluate(() => TubeCAD.mcu().open(TubeCAD.state.comps.find(c => c.type === "mcu"))); await cad.waitForTimeout(300);
  const mon = () => cad.evaluate(() => { const $ = id => document.getElementById(id); return { text: $("cd-serial").textContent, note: $("cd-serial-note").textContent, pressed: $("btn-cd-real").getAttribute("aria-pressed"), shown: !!$("btn-cd-real").offsetWidth, baud: $("cd-baud").textContent, send: !$("cd-send").disabled, hint: $("cd-send-hint").textContent, speed: !$("cd-real-baud").hidden }; });
  let m = await mon();
  check("the serial monitor offers Real board, off at first", m.shown && m.pressed === "false" && !m.speed, m);
  await cad.click("#btn-cd-real");
  await cad.waitForFunction(() => /50\d\r?\n50\d/.test(document.getElementById("cd-serial").textContent), null, { timeout: 15000 });
  m = await mon();
  const o = await cad.evaluate(() => window.__rb.opens);
  check("Real board opens the known port at the speed of the sketch's Serial.begin() and shows what the board prints", o.join() === "115200" && /^50\d/.test(m.text) && m.pressed === "true" && /115200 baud/.test(m.baud), { o, text: m.text.slice(0, 30), baud: m.baud });
  check("the note names the board and the speed, and says how to get the simulation back", /The real board: Arduino UNO R3, at 115,200 baud\. Press Real board again for the simulation's output/.test(m.note), m.note);
  check("what is typed goes to the real board", m.send && /real board/.test(m.hint), m);
  await cad.fill("#cd-send", "hello"); await cad.press("#cd-send", "Enter"); await cad.waitForTimeout(200);
  check("the line typed reached the port, with its line ending", await cad.evaluate(() => window.__rb.got) === "hello\n", await cad.evaluate(() => window.__rb.got));
  // the plotter draws the real board's numbers
  await cad.click("#btn-cd-plot"); await cad.waitForTimeout(600);
  const pl = await cad.evaluate(() => ({ chart: !document.getElementById("cd-plot-chart").hidden, keys: document.querySelectorAll("#cd-plot-legend button").length }));
  check("the plotter draws the real board's numbers", pl.chart && pl.keys >= 1, pl);
  await cad.click("#btn-cd-plot"); await cad.waitForTimeout(200);
  // another speed: the port is opened again
  await cad.selectOption("#cd-real-baud", "9600"); await cad.waitForTimeout(600);
  const o2 = await cad.evaluate(() => ({ opens: window.__rb.opens, closed: window.__rb.closed }));
  check("another speed closes the port and opens it again at that speed", o2.opens.join() === "115200,9600" && o2.closed === 1, o2);
  // off: the simulation's output is back
  await cad.click("#btn-cd-real"); await cad.waitForTimeout(400);
  m = await mon();
  const c2 = await cad.evaluate(() => window.__rb.closed);
  check("Real board again closes the port and the simulation's monitor is back", m.pressed === "false" && c2 === 2 && !/real board/i.test(m.note) && !m.send, { m, c2 });
  await cad.evaluate(() => Object.defineProperty(navigator, "serial", { configurable: true, value: window.__realSerial }));
}
// --- what a first walk through the Blink example showed ----------------------------------------------------------
{
  await cad.evaluate(() => TubeCAD.openStart()); await cad.waitForSelector('.start-card[data-example^="26-"]');
  await cad.click('.start-card[data-example^="26-"]');
  await cad.waitForFunction(() => { const t = document.getElementById("cd-text"); return t && t.offsetWidth && /LED_BUILTIN/.test(t.value); }, null, { timeout: 15000 }).catch(() => {});
  const g = await cad.evaluate(() => ({ code: !!document.getElementById("cd-text").offsetWidth && /LED_BUILTIN/.test(document.getElementById("cd-text").value), insp: document.getElementById("inspector") ? document.getElementById("inspector").innerText : document.body.innerText }));
  check("the gallery's Blink opens with its sketch in view (the Code tab)", g.code, g.code);
  check("a board alone on USB has no 'Unconnected pins: GND' in the checks", !/Unconnected pins/.test(g.insp), (/Unconnected[^\n]*/.exec(g.insp) || [""])[0]);
  // the menus by keyboard
  await cad.focus("#btn-cd-tools"); await cad.keyboard.press("Enter"); await cad.keyboard.press("ArrowDown");
  const k1 = await cad.evaluate(() => document.activeElement.id); await cad.keyboard.press("ArrowDown");
  const k2 = await cad.evaluate(() => document.activeElement.id); await cad.keyboard.press("ArrowUp"); await cad.keyboard.press("ArrowUp");
  const k3 = await cad.evaluate(() => document.activeElement.id); await cad.keyboard.press("Escape");
  const k4 = await cad.evaluate(() => ({ id: document.activeElement.id, shut: document.querySelector("#cd-tools-menu .menu-list").hidden }));
  check("↓ and ↑ walk Tools ▾ (round the ends), Esc shuts it with the focus on its button", k1 === "btn-cd-pins" && k2 === "btn-cd-module" && k3 === "cd-exact" && k4.shut && k4.id === "btn-cd-tools", [k1, k2, k3, JSON.stringify(k4)].join(" "));
  // the upload's status never moves the buttons before it
  const xs = () => cad.evaluate(() => ["btn-cd-ai", "btn-cd-sketch", "btn-cd-tools"].map(id => Math.round(document.getElementById(id).getBoundingClientRect().left)).join());
  const x0 = await xs();
  await cad.evaluate(() => { const c = document.getElementById("cd-up-chip"); c.hidden = false; c.textContent = "Uploaded and read back: 1,026 bytes"; });
  const x1 = await xs(); await cad.evaluate(() => { const c = document.getElementById("cd-up-chip"); c.hidden = true; c.textContent = ""; });
  check("the upload's status sits after the last button: nothing shifts when it appears", x0 === x1, `${x0} | ${x1}`);
  // Real board with a sketch that has no Serial.begin()
  await cad.evaluate(() => { const wire = () => ({ opens: [], async open() {}, async close() {}, getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x0043 }), readable: { getReader: () => { let off = false; return { async read() { while (!off) await new Promise(r => setTimeout(r, 30)); return { done: true }; }, async cancel() { off = true; }, releaseLock() {} }; } }, writable: { getWriter: () => ({ async write() {}, releaseLock() {} }) } }); const p = wire(); window.__realSerial = navigator.serial; Object.defineProperty(navigator, "serial", { configurable: true, value: { getPorts: async () => [p], requestPort: async () => p, addEventListener() {} } }); });
  await cad.click("#btn-cd-real"); await cad.waitForFunction(() => /real board/i.test(document.getElementById("cd-serial-note").textContent) && !/Opening/.test(document.getElementById("cd-serial-note").textContent), null, { timeout: 8000 }).catch(() => {});
  const note = await cad.evaluate(() => document.getElementById("cd-serial-note").textContent);
  check("Real board on a sketch with no Serial.begin() says why nothing arrives", /this sketch has no Serial\.begin\(\), so a board running it prints nothing/.test(note), note);
  await cad.click("#btn-cd-real"); await cad.waitForTimeout(300);
  await cad.evaluate(() => Object.defineProperty(navigator, "serial", { configurable: true, value: window.__realSerial }));
}
check("nothing in the page threw", !pageErrors.length, pageErrors.join(" | "));
