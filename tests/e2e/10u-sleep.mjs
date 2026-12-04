// Sleep: a sketch that puts its chip to sleep, the supply current asleep in the Transient run, the Serial
// monitor's Sleep line with the battery's life, deep sleep on an ESP32 and an ESP8266, the examples.
import { cad, check } from "./harness.mjs";

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
// a new sheet: the board A1 and what is given: parts [[label, type, params, x, y]], nets { NAME: ["label.pin"] } ("0" = ground)
const build = (board, parts, nets) => cad.evaluate(async ({ board, parts, nets }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const put = (label, type, params, x, y, rot) => { const c = C.makeComp(type, params || {}, x, y, rot || 0); c.label = label; S.comps.push(c); return c; };
  const U = put("A1", "mcu", { board }, 460, 340);
  (parts || []).forEach(q => put(...q));
  Object.entries(nets).forEach(([net, pins]) => pins.forEach(ref => {
    const [label, pin] = ref.split("."), c = S.comps.find(k => k.label === label), p = C.compPins(c).find(q => q.id === pin);
    const dx = p.x - c.x, dy = p.y - c.y, hor = Math.abs(dx) >= Math.abs(dy), ex = p.x + (hor ? Math.sign(dx) * 20 : 0), ey = p.y + (hor ? 0 : Math.sign(dy) * 20);
    C.addSegment(p.x, p.y, ex, ey);
    S.comps.push(net === "0" ? C.makeComp("ground", {}, ex, ey, 0) : C.makeComp("netlabel", { name: net }, ex, ey, hor ? (dx > 0 ? 0 : 2) : (dy < 0 ? 1 : 3)));
  }));
  C.normalizeWires(); S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); S.view.scale = 0.9; S.view.ox = 30; S.view.oy = 10; C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 700));
}, { board, parts, nets });
const setCode = code => cad.evaluate(async code => { const ta = document.getElementById("cd-text"); ta.value = code; ta.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 900)); return TubeCAD.mcu().check().filter(p => p.kind === "err").map(p => p.msg); }, code);
async function run(stop) {
  await cad.fill("#cd-stop", String(stop)); await cad.dispatchEvent("#cd-stop", "change");
  await cad.click("#btn-cd-run");
  await cad.waitForFunction(() => { const S = TubeCAD.state; return S.tran && !S.tran.job && TubeCAD.mcu().state.run && !TubeCAD.mcu().state.stale; }, null, { timeout: 120000 });
  await cad.waitForTimeout(400);
  return cad.evaluate(() => { const r = TubeCAD.mcu().state.run; return { note: document.getElementById("cd-serial-note").innerText, serial: r.serial.map(q => q.s).join(""), power: r.power, warnings: r.warnings, events: r.events.map(e => e.s), error: r.error }; });
}
const mean = (expr, a, b) => cad.evaluate(({ expr, a, b }) => { const t = TubeCAD.state.tran.result.t, v = TubeCAD.mcu().trace(expr); let s = 0, d = 0; for (let i = 1; i < t.length; i++) if (t[i - 1] >= a && t[i] <= b) { s += (v.y[i] + v.y[i - 1]) / 2 * (t[i] - t[i - 1]); d += t[i] - t[i - 1]; } return s / d; }, { expr, a, b });

// --- an ATtiny85 on a coin cell: the example sketch, its current asleep and the cell's life -------------------
{
  await build("attiny85_1", [["GB1", "battery", { model: "CR2032", charge: 1 }, 160, 340], ["R1", "resistor", { r: 1000 }, 760, 300], ["HL1", "led", {}, 860, 300]],
    { VB: ["GB1.+", "A1.VCC"], 0: ["GB1.-", "A1.GND", "HL1.K"], L: ["A1.D0", "R1.1"], M: ["R1.2", "HL1.A"] });
  const ex = await cad.evaluate(() => [...document.getElementById("cd-example").options].map(o => o.value));
  check(ex.includes("sleeptiny") && !ex.includes("sleep") && !ex.includes("deepsleep"), `the ATtiny85 is offered its own sleep example (${ex.filter(x => /sleep/.test(x))})`);
  await cad.click("#btn-cd-sketch").then(() => cad.selectOption("#cd-example", "sleeptiny")); await cad.waitForTimeout(900);
  const errs = await cad.evaluate(() => TubeCAD.mcu().check().filter(p => p.kind === "err").map(p => p.msg));
  const r = await run(7);
  check(!errs.length && !r.error && r.power && r.power.starts.length === 4 && r.power.t.down > 6.8, `the example runs: 20 ms awake, 2 s asleep, four sleeps in 7 s (${r.power ? r.power.starts.length : 0}, ${errs}${r.error ? r.error.msg : ""})`);
  const asleep = -(await mean("I(GB1)", 0.5, 1.5)), flash = await cad.evaluate(() => { const t = TubeCAD.state.tran.result.t, v = TubeCAD.mcu().trace("I(GB1)"); let m = 0; for (let i = 0; i < t.length; i++) if (t[i] > 2 && t[i] < 2.1) m = Math.max(m, -v.y[i]); return m; });
  check(asleep > 3.5e-6 && asleep < 5e-6 && flash > 1e-3, `the cell gives ${(asleep * 1e6).toFixed(1)} µA while the chip sleeps (0.1 µA and the watchdog's 4) and ${(flash * 1e3).toFixed(1)} mA in the flash`);
  check(/Sleep: 98\.\d % of the time \(power-down\)\. The board takes 4\.1 µA asleep, 0\.45 mA awake, [\d.]+ µA on average\./.test(r.note), `the Serial monitor's Sleep line gives the share and the currents (${r.note.split("\n").find(l => /^Sleep/.test(l))})`);
  const life = /GB1 \(3 V CR2032 lithium coin cell, 220 mAh left\): (\d+) µA on average over 3 sleeps, about (\d+) months\./.exec(r.note);
  check(life && +life[1] > 15 && +life[1] < 35 && Math.abs(+life[2] - 220 / (+life[1] * 1e-3) / 24 / 30.4) <= 1, `and the battery's life from its own average current over whole cycles (${life ? life[0] : r.note})`);
  // the converter left on in sleep is told, and seen in the current
  await setCode(`#include <avr/sleep.h>
ISR(WDT_vect) {}
void setup() { WDTCR = (1 << WDIE) | (1 << WDP2) | (1 << WDP1); set_sleep_mode(SLEEP_MODE_PWR_DOWN); }
void loop() { sleep_mode(); }`);
  const on = await run(2.5), ion = -(await mean("I(GB1)", 0.3, 0.9));
  check(on.warnings.some(w => /slept with its converter on/.test(w)) && ion > 1.2e-4 && ion < 1.6e-4, `with the converter and the detector left on the chip takes ${(ion * 1e6).toFixed(0)} µA asleep, and a note says how to switch the converter off`);
}

// --- a Pro Mini on three AA cells with LowPower: the board's lamp and regulator do not sleep ----------------
{
  await build("promini3", [["GB1", "battery", { model: "3xAA", charge: 1 }, 160, 340]], { VB: ["GB1.+", "A1.RAW"], 0: ["GB1.-", "A1.GND"] });
  const errs = await setCode(`#include <LowPower.h>
void setup() { Serial.begin(9600); }
void loop() { Serial.println(millis()); Serial.flush(); LowPower.powerDown(SLEEP_1S, ADC_OFF, BOD_OFF); }`);
  const r = await run(4.5), i = -(await mean("I(GB1)", 0.3, 0.9));
  check(!errs.length && !r.error && r.serial.trim().split("\n").length === 5 && +r.serial.trim().split("\n")[4] < 60, `LowPower.powerDown() sleeps a second at a time; millis() stands still asleep (${r.serial.trim().split("\n").join(" ")})`);
  check(i > 0.9e-3 && i < 1.1e-3 && /Asleep, 0\.9 mA of it goes to the board's other parts/.test(r.note) && /GB1 \(4\.5 V, 3 × AA, 2500 mAh left\): 1(\.\d+)? mA on average over 4 sleeps, about \d+ (days|months)\./.test(r.note), `the board takes ${(i * 1e3).toFixed(2)} mA asleep, nearly all of it its lamp and regulator, and the note says so (${r.note.split("\n").slice(-2).join(" | ")})`);
}

// --- an ESP32 in deep sleep: it starts again, with its RTC variable kept --------------------------------------
{
  await build("esp32", [], { 0: ["A1.GND"] });
  await cad.click("#btn-cd-sketch").then(() => cad.selectOption("#cd-example", "deepsleep")); await cad.waitForTimeout(900);
  await setCode((await cad.inputValue("#cd-text")).replace("5 * 1000000ULL", "1 * 1000000ULL"));
  const r = await run(4.2);
  check(!r.error && /start 1, woken by power\n/.test(r.serial) && /start 3, woken by the timer\n/.test(r.serial) && r.events.filter(e => e === "wake").length === 3, `the deep sleep example starts again after every second asleep with its count kept (${r.serial.trim().split("\n").join(" | ")})`);
  check(/the chip woke from deep sleep 3 times \(the sketch starts again from setup\(\) each time\)/.test(r.note) && /Sleep: \d+\.\d % of the time \(deep sleep\)\. The board takes 5 mA asleep, 50 mA awake/.test(r.note), `the note counts the wakes and gives the DevKit's 5 mA asleep (${r.note.split("\n").find(l => /^Sleep/.test(l))})`);
}

// --- an ESP8266: deep sleep wakes only with D0 joined to RST ----------------------------------------------------
{
  await build("d1mini", [], { 0: ["A1.GND"] });
  await setCode("void setup() { Serial.begin(115200); Serial.println(\"up\"); delay(20); ESP.deepSleep(1e6); }\nvoid loop() {}");
  const a = await run(2.5);
  check(a.serial === "up\n" && a.warnings.some(w => /join D0 to RST/.test(w)), `without the wire the D1 mini sleeps for ever and says why (${a.warnings.join("; ")})`);
  await build("d1mini", [], { 0: ["A1.GND"], W: ["A1.D0", "A1.RST"] });
  await setCode("void setup() { Serial.begin(115200); Serial.println(\"up\"); delay(20); ESP.deepSleep(1e6); }\nvoid loop() {}");
  const b = await run(4.2);
  check(b.serial === "up\nup\nup\nup\n" && !b.warnings.some(w => /RST/.test(w)) && b.events.filter(e => e === "wake").length === 3 && /woke from deep sleep 3 times/.test(b.note), `with D0 joined to RST it starts again every second (${b.events})`);
}

// --- a watchdog reset on an UNO; the sleep example is offered to the ATmega328P boards --------------------------
{
  await build("uno", [], { 0: ["A1.GND"] });
  const ex = await cad.evaluate(() => [...document.getElementById("cd-example").options].map(o => o.value));
  check(ex.includes("sleep") && !ex.includes("sleeptiny") && !ex.includes("deepsleep"), "the UNO is offered the watchdog sleep example");
  await setCode(`#include <avr/wdt.h>
void setup() { Serial.begin(9600); Serial.println(MCUSR & (1 << WDRF) ? "watchdog" : "power"); MCUSR = 0; wdt_enable(WDTO_500MS); }
void loop() { delay(200); Serial.print("."); if (millis() < 500) wdt_reset(); }`);
  const r = await run(2.2);
  check(/^power\n\.+watchdog\n/.test(r.serial) && r.events.includes("watchdog") && /the watchdog restarted the board \d times?/.test(r.note), `a watchdog not reset in time restarts the sketch, and MCUSR says so (${r.serial.replace(/\n/g, " ")})`);
  // in Russian the Sleep line is translated
  await cad.click("#btn-cd-sketch").then(() => cad.selectOption("#cd-example", "sleep")); await cad.waitForTimeout(900);
  await setCode((await cad.inputValue("#cd-text")).replace("(1 << WDIE) | (1 << WDP3) | (1 << WDP0)", "(1 << WDIE) | (1 << WDP2) | (1 << WDP1)"));
  const s = await run(3.4);
  check(!s.error && /Sleep: \d+\.\d % of the time \(power-down\)\. The board takes 34 mA asleep, 45 mA awake/.test(s.note) && /^0: \d+\n1: \d+\n2: \d+/.test(s.serial), `the sleep example on an UNO: the chip sleeps, the board's USB chip and lamp do not (${s.note.split("\n").find(l => /^Sleep/.test(l))})`);
}
