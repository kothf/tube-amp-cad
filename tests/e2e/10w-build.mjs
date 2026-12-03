// Build: the sketch compiled for the real board with avr-gcc in the browser (the Code tab's Build pane), its
// sizes, the compiler's errors with their lines, the .hex file, and what Upload says where it cannot go on.
import { cad, check as verdict } from "./harness.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${got}`);

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const board = (id, code) => cad.evaluate(async ({ id, code }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const U = C.makeComp("mcu", { board: id, code }, 460, 340, 0); U.label = "A1"; S.comps.push(U);
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 500));
}, { id, code });
const pane = () => cad.evaluate(() => {
  const $ = id => document.getElementById(id), t = el => (el.hidden ? "" : el.innerText.replace(/\s+/g, " ").trim());
  return { open: !$("cd-build").hidden, serial: !$("cd-ser-box").hidden, pressed: $("btn-cd-build").getAttribute("aria-pressed"), board: $("cd-bd-board").textContent, status: t($("cd-bd-status")), cls: $("cd-bd-status").className,
    sizes: t($("cd-bd-sizes")), errs: [...$("cd-bd-errs").querySelectorAll("li")].map(li => li.innerText.replace(/\s+/g, " ").trim()), help: t($("cd-bd-help")), up: t($("cd-bd-up-status")), old: !$("cd-bd-old-wrap").hidden, busy: $("cd-build").getAttribute("aria-busy") };
});
const built = async () => { await cad.waitForFunction(() => { const b = document.getElementById("cd-build"); return b.getAttribute("aria-busy") === "false" && !/Building|Fetching/.test(document.getElementById("cd-bd-status").textContent); }, null, { timeout: 120000 }); await cad.waitForTimeout(150); return pane(); };
const BLINK = "const int LED = 13;\nvoid setup() {\n  pinMode(LED, OUTPUT);\n  Serial.begin(9600);\n}\nvoid loop() {\n  digitalWrite(LED, HIGH); delay(500);\n  digitalWrite(LED, LOW); delay(500);\n  report();\n}\nvoid report() { Serial.println(millis()); }\n";
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));

// --- a UNO: the pane, a build, the sizes -----------------------------------------------------------------------
{
  await board("uno", BLINK);
  // the panes other parts of the run may have left open
  await cad.evaluate(() => { const m = TubeCAD.mcu(); if (m.pins.open) m.togglePins(false); });
  await cad.click("#btn-cd-build");
  const p0 = await pane();
  check("Build opens its pane in the serial monitor's place, for the board in the editor", p0.open && !p0.serial && p0.pressed === "true" && /A1 · Arduino UNO R3/.test(p0.board) && /avr-gcc/.test(p0.help), JSON.stringify(p0));
  await cad.click("#btn-cd-bd-run");
  const p = await built();
  const m = /Program ([\d,]+) of 32,256 bytes \((\d+) %\) Variables ([\d,]+) of 2,048 bytes \((\d+) %\), ([\d,]+) left for the stack/.exec(p.sizes) || [];
  const flash = +(m[1] || "0").replace(/,/g, ""), ram = +(m[3] || "0").replace(/,/g, "");
  check("a UNO's blink with a serial line builds: the program's and the variables' sizes against the chip's", /Built for the UNO R3/.test(p.status) && /ok/.test(p.cls) && flash > 1500 && flash < 4000 && ram > 100 && ram < 400 && !p.errs.length, `${p.status} | ${p.sizes}`);
  // a function used above its definition needs the prototype the IDE writes: report() is called in loop()
  check("a function called above its definition builds, as in the Arduino IDE", flash > 0, "report() is defined after loop()");

  const [dl] = await Promise.all([cad.waitForEvent("download"), cad.click("#btn-cd-bd-hex")]);
  const path = await dl.path(), { readFileSync } = await import("node:fs"), hex = readFileSync(path, "utf8");
  const img = await cad.evaluate(h => { const i = McuFlash.parseHex(h); return { start: i.start, size: i.size, first: [...i.data.slice(0, 2)] }; }, hex);
  check("Save .hex gives an Intel HEX file of that program, starting with the jump to the start-up code", /\.hex$/.test(dl.suggestedFilename()) && img.start === 0 && img.size === flash && img.first[0] === 0x0c && img.first[1] === 0x94 && /Saved .*\.hex/.test((await pane()).up), `${dl.suggestedFilename()} ${JSON.stringify(img)}`);

  await cad.fill("#cd-text", BLINK + "// more\n"); await cad.waitForTimeout(900);
  const st = await pane();
  check("after an edit the result says it is from before the change", /before your last change/.test(st.status) && /warn/.test(st.cls), st.status);
}

// --- the compiler's errors: with their lines, a click goes there -------------------------------------------------
{
  await cad.fill("#cd-text", "void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {\n  blink(3);\n}\n"); await cad.waitForTimeout(300);
  await cad.click("#btn-cd-bd-run");
  const p = await built();
  check("a missing ; and an unknown function come back as the compiler's errors with their lines", /2 errors: the sketch does not build/.test(p.status) && /bad/.test(p.cls) && /Line 3 .*expected ';'/.test(p.errs[0] || "") && /Line 5 .*'blink' was not declared/.test(p.errs[1] || "") && !p.sizes, JSON.stringify(p.errs));
  await cad.click("#cd-bd-errs li:nth-child(2) button");
  const sel = await cad.evaluate(() => { const ta = document.getElementById("cd-text"); return ta.value.slice(ta.selectionStart, ta.selectionEnd); });
  check("a click on an error selects its line in the sketch", sel.trim() === "blink(3);", sel);

  await cad.fill("#cd-text", "#include <Adafruit_NeoPixel.h>\nvoid setup() {}\nvoid loop() {}\n"); await cad.waitForTimeout(300);
  // with the library look-up off (10x-libs has it on, against a library server of its own)
  await cad.evaluate(() => { const b = document.getElementById("cd-bd-lib-auto"); if (b.checked) b.click(); });
  await cad.click("#btn-cd-bd-run");
  const q = await built();
  check("a header no library of the sketch has is named, at its line", /Line 1 .*Adafruit_NeoPixel\.h: no library of this sketch has this file$/.test(q.errs[0] || ""), JSON.stringify(q.errs));
  await cad.evaluate(() => { const b = document.getElementById("cd-bd-lib-auto"); if (!b.checked) b.click(); });

  await cad.fill("#cd-text", "void later();\nvoid setup() { later(); }\nvoid loop() {}\n"); await cad.waitForTimeout(300);
  await cad.click("#btn-cd-bd-run");
  const r = await built();
  check("a function declared and never written is the linker's error in plain words", /later.* is used in setup\(\) but defined nowhere/.test(r.errs[0] || ""), JSON.stringify(r.errs));

  await cad.fill("#cd-text", "char big[3000];\nvoid setup() { big[0] = 1; Serial.begin(9600); Serial.println(big); }\nvoid loop() {}\n"); await cad.waitForTimeout(300);
  await cad.click("#btn-cd-bd-run");
  const s = await built();
  check("variables larger than the chip's memory fail the build with both numbers", /does not fit/.test(s.status) && /variables take 3,?\d{3} bytes and the chip has 2048/.test(s.errs[0] || ""), `${s.status} | ${JSON.stringify(s.errs)}`);
}

// --- libraries and other boards ------------------------------------------------------------------------------
{
  await board("nano", "#include <Wire.h>\n#include <Servo.h>\n#include <EEPROM.h>\nServo arm;\nvoid setup() {\n  Wire.begin(); arm.attach(9);\n  arm.write(EEPROM.read(0));\n}\nvoid loop() {\n  Wire.beginTransmission(0x48); Wire.write(0); Wire.endTransmission();\n  delay(100);\n}\n");
  await cad.click("#btn-cd-bd-run");
  const p = await built();
  check("a Nano sketch with Wire, Servo and EEPROM builds with those libraries; the old-bootloader choice is offered", /Built for the Nano with Wire, Servo, EEPROM/.test(p.status) && /of 30,720 bytes/.test(p.sizes) && p.old, `${p.status} | ${p.sizes}`);

  await board("mega", "void setup() { Serial1.begin(9600); Serial.begin(115200); }\nvoid loop() { if (Serial1.available()) Serial.write(Serial1.read()); }\n");
  await cad.click("#btn-cd-bd-run");
  const m = await built();
  check("a Mega 2560 sketch with Serial1 builds against the Mega's flash and memory", /Built for the Mega 2560/.test(m.status) && /of 253,952 bytes/.test(m.sizes) && /of 8,192 bytes/.test(m.sizes) && !m.old, `${m.status} | ${m.sizes}`);
  await cad.click("#btn-cd-bd-up");
  await cad.waitForTimeout(300);
  const u = await pane();
  check("Upload for a Mega says what it speaks so far and the way out", /bootloader of the UNO, the Nano and the Pro Mini so far.*Save \.hex/.test(u.up), u.up);

  await board("leonardo", "#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);\nvoid setup() { lcd.begin(16, 2); lcd.print(\"hello\"); }\nvoid loop() { lcd.setCursor(0, 1); lcd.print(millis() / 1000); }\n");
  await cad.click("#btn-cd-bd-run");
  const l = await built();
  check("a Leonardo sketch with LiquidCrystal builds with the board's USB core", /Built for the Leonardo with LiquidCrystal/.test(l.status) && /of 28,672 bytes/.test(l.sizes), `${l.status} | ${l.sizes}`);

  await board("esp32", "void setup() {}\nvoid loop() {}\n");
  const e = await pane();
  await cad.click("#btn-cd-bd-run"); await cad.waitForTimeout(300);
  const e2 = await pane();
  check("on an ESP32 the pane says which boards Build is for and what to do instead", e.open && /boards with an AVR chip.*For the ESP32.*Save sketch/.test(e.status) && e2.status === e.status && e2.busy === "false", e.status);
}

// --- Upload without a port ---------------------------------------------------------------------------------
{
  await board("uno", BLINK);
  await cad.evaluate(() => { window.__serial = navigator.serial; Object.defineProperty(navigator, "serial", { configurable: true, value: { requestPort: () => Promise.reject(Object.assign(new Error("No port selected by the user."), { name: "NotFoundError" })) } }); });
  await cad.click("#btn-cd-bd-up");
  await cad.waitForFunction(() => !document.getElementById("cd-bd-up-status").hidden, null, { timeout: 120000 });
  const u = await pane();
  check("Upload builds first; with the port dialog closed nothing is written, and it says so", /Built for the UNO R3/.test(u.status) && /No port was chosen: nothing was written/.test(u.up), `${u.status} | ${u.up}`);

  // a board on the port: the upload talks to a bootloader written here (as in tests/mcu-flash.test.mjs), page by page
  const flashed = await cad.evaluate(async () => {
    const S = McuFlash.STK, flash = new Uint8Array(32768).fill(0xff); let inq = [], out = [], addr = 0, boot = false, wake = null;
    const answer = (...b) => { out.push(...b); if (wake) wake(); };
    const eat = () => { for (;;) { if (!inq.length) return; const c = inq[0], need = c === S.LOAD_ADDR ? 4 : c === S.PROG_PAGE ? (inq.length >= 4 ? 5 + ((inq[1] << 8) | inq[2]) : 1e9) : c === S.READ_PAGE ? 5 : 2; if (inq.length < need) return; const m = inq.splice(0, need); if (!boot) continue;
      if (c === S.GET_SYNC || c === S.ENTER || c === S.LEAVE) answer(S.INSYNC, S.OK); else if (c === S.READ_SIGN) answer(S.INSYNC, 0x1e, 0x95, 0x0f, S.OK); else if (c === S.LOAD_ADDR) { addr = (m[1] | (m[2] << 8)) * 2; answer(S.INSYNC, S.OK); }
      else if (c === S.PROG_PAGE) { const n = (m[1] << 8) | m[2]; for (let i = 0; i < n; i++) flash[addr + i] = m[4 + i]; answer(S.INSYNC, S.OK); } else if (c === S.READ_PAGE) { const n = (m[1] << 8) | m[2]; answer(S.INSYNC, ...flash.subarray(addr, addr + n), S.OK); } } };
    const port = { baud: 0, async open(o) { port.baud = o.baudRate; }, async close() {}, async setSignals(s) { if (s.dataTerminalReady) { boot = true; inq = []; out = []; } },
      readable: { getReader: () => ({ async read() { while (!out.length) await new Promise(r => { wake = r; setTimeout(r, 20); }); return { value: Uint8Array.from(out.splice(0)), done: false }; }, async cancel() {}, releaseLock() {} }) },
      writable: { getWriter: () => ({ async write(b) { inq.push(...b); eat(); }, releaseLock() {} }) } };
    Object.defineProperty(navigator, "serial", { configurable: true, value: { requestPort: async () => port } });
    document.getElementById("btn-cd-bd-up").click();
    for (let i = 0; i < 400 && !/Uploaded|does not|stopped|could not/.test(document.getElementById("cd-bd-up-status").textContent); i++) await new Promise(r => setTimeout(r, 50));
    let used = 0; for (let i = 0; i < flash.length; i++) if (flash[i] !== 0xff) used = i + 1;
    return { text: document.getElementById("cd-bd-up-status").textContent, used, baud: port.baud, first: [flash[0], flash[1]] };
  });
  const sz = +(/Program ([\d,]+) of/.exec((await pane()).sizes) || [0, "0"])[1].replace(/,/g, "");
  check("with a UNO on the port the program is written page by page at 115200 baud and read back", /Uploaded and read back: [\d,]+ bytes/.test(flashed.text) && flashed.baud === 115200 && Math.abs(flashed.used - sz) <= 1 && flashed.first[0] === 0x0c, JSON.stringify(flashed) + " size " + sz);
  await cad.evaluate(() => { Object.defineProperty(navigator, "serial", { configurable: true, value: window.__serial }); });
}

await cad.click("#btn-cd-bd-close");
const end = await pane();
check("Serial monitor closes Build; nothing in the page threw", !end.open && end.serial && end.pressed === "false" && !pageErrors.length, pageErrors.join(" | "));
