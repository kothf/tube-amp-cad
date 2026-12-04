// The bare chips: an ATmega328P or an ATtiny85 in its DIP case on the sheet, the pins numbered as on the case,
// the crystal the 16 MHz entry needs, the ATtiny85's registers in a sketch, the footprints and the parts list.
import { cad, check } from "./harness.mjs";

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
// a new sheet: the chip A1 with its supply GB1 (v volts), 100 nF and a LED with its resistor on a pin; more: [[label, type, params, x, y]],
// nets: { NAME: ["label.pin", …] } ("0" = ground), joined by net labels on short stubs
const build = (board, v, ledPin, more, nets) => cad.evaluate(async ({ board, v, ledPin, more, nets }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const put = (label, type, params, x, y, rot) => { const c = C.makeComp(type, params || {}, x, y, rot || 0); c.label = label; S.comps.push(c); return c; };
  const U = put("A1", "mcu", { board }, 460, 340);
  put("GB1", "vdc", { v }, 160, 420); put("C1", "capacitor", { c: 100e-9 }, 240, 240, 1); put("R2", "resistor", { r: 470 }, 760, 300); put("HL1", "led", { model: "Red 5mm" }, 860, 300);
  (more || []).forEach(q => put(...q));
  const all = Object.assign({ VCC: ["GB1.+", "C1.1", "A1.VCC"], 0: ["GB1.-", "C1.2", "A1.GND", "HL1.K"], LED: [`A1.${ledPin}`, "R2.1"], LA: ["R2.2", "HL1.A"] }, nets || {});
  Object.entries(all).forEach(([net, pins]) => (Array.isArray(pins) ? pins : []).forEach(ref => {
    const [label, pin] = ref.split("."), c = S.comps.find(k => k.label === label), p = C.compPins(c).find(q => q.id === pin);
    const dx = p.x - c.x, dy = p.y - c.y, hor = Math.abs(dx) >= Math.abs(dy), ex = p.x + (hor ? Math.sign(dx) * 20 : 0), ey = p.y + (hor ? 0 : Math.sign(dy) * 20);
    C.addSegment(p.x, p.y, ex, ey);
    S.comps.push(net === "0" ? C.makeComp("ground", {}, ex, ey, 0) : C.makeComp("netlabel", { name: net }, ex, ey, hor ? (dx > 0 ? 0 : 2) : (dy < 0 ? 1 : 3)));
  }));
  C.normalizeWires(); S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); S.view.scale = 0.9; S.view.ox = 30; S.view.oy = 10; C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 700));
}, { board, v, ledPin, more, nets });
const setCode = code => cad.evaluate(async code => { const ta = document.getElementById("cd-text"); ta.value = code; ta.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 900)); return TubeCAD.mcu().check().filter(p => p.kind === "err").map(p => p.msg); }, code);
async function test(script) {
  if (await cad.evaluate(() => document.getElementById("cd-test").hidden)) { await cad.click("#btn-cd-tools").then(() => cad.click("#btn-cd-test")); await cad.waitForTimeout(200); }
  await cad.fill("#cd-test-text", script);
  await cad.click("#btn-cd-test-run");
  await cad.waitForFunction(() => { const T = TubeCAD.mcu().test; return !T.pending && (T.rows || T.error || T.errors.length); }, null, { timeout: 120000 });
  await cad.waitForTimeout(300);
  return cad.evaluate(() => { const T = TubeCAD.mcu().test, $ = id => document.getElementById(id); return { marks: T.rows ? T.rows.map(q => (q.ok === null ? "·" : q.ok ? "✓" : "✗")).join("") : String(T.error || T.errors.join("; ")), note: $("cd-serial-note").textContent, serial: $("cd-serial").textContent }; });
}
const XTAL = [["BQ1", "crystal", { f: "16M" }, 200, 620], ["C2", "capacitor", { c: 22e-12 }, 120, 700, 1], ["C3", "capacitor", { c: 22e-12 }, 300, 700, 1]];
const XNETS = { VCC: ["GB1.+", "C1.1", "A1.VCC", "A1.AVCC"], X1: ["A1.XTAL1", "BQ1.1", "C2.1"], X2: ["A1.XTAL2", "BQ1.2", "C3.1"], 0: ["GB1.-", "C1.2", "A1.GND", "HL1.K", "C2.2", "C3.2"] };
const BLINK = "void setup() { pinMode(13, OUTPUT); Serial.begin(9600); Serial.println(\"up\"); }\nvoid loop() { digitalWrite(13, HIGH); delay(100); digitalWrite(13, LOW); delay(100); }\n";

{
  // the ATmega328P with its crystal: the drawing, the inspector, the run
  await build("atmega328p", 5, "D13", XTAL, XNETS);
  const d = await cad.evaluate(() => { const C = TubeCAD, U = C.mcu().current(), pins = C.compPins(U), sel = document.querySelector("#inspector select[data-key='board'], #insp select[data-key='board']") || [...document.querySelectorAll("select")].find(s => [...s.options].some(o => o.value === "attiny85"));
    return { pins: pins.length, d13: (pins.find(p => p.id === "D13") || {}).name, xt: (pins.find(p => p.id === "XTAL1") || {}).name, groups: sel ? [...sel.querySelectorAll("optgroup")].map(g => g.label) : [], chips: sel ? [...sel.options].filter(o => /^at(mega328p|tiny85)/.test(o.value)).map(o => o.textContent) : [],
      issues: (i => (i.issues || i).map(String))(C.circuitIssues()), value: CadLib.LIB.mcu.value(U), info: CadLib.LIB.mcu.info(U) }; });
  check(d.pins === 27 && /PB5, pin 19 of the case/.test(d.d13) && /16 MHz crystal goes between XTAL1 and XTAL2/.test(d.xt) && d.value === "ATmega328P", "the ATmega328P chip on the sheet: 27 pins, each with its number on the case, the crystal's two pins");
  check(d.groups.includes("Bare chips") && d.chips.length === 4 && d.chips[0] === "ATmega328P (16 MHz crystal, 5 V)" && d.chips[3] === "ATtiny85 (1 MHz internal, 3 V)", "the inspector's Board list has the four chip entries in their own group: " + d.chips.join(" | "));
  check(/A bare chip: no regulator, no USB and no LED/.test(d.info) && /Feed its VCC pin with 3.8 to 5.5 V/.test(d.info) && /MiniCore/.test(d.info) && !d.issues.length, "the inspector says what a bare chip wants around it; the circuit has no complaints");
  check((await setCode(BLINK)).length === 0, "the UNO's Blink compiles for the chip");
  const r = await test("at 0.05 s: expect HL1 lit\nat 0.15 s: expect HL1 dark\nby 0.1 s: expect serial \"up\"\n");
  check(r.marks === "✓✓✓", "with its 16 MHz crystal the chip runs the sketch: pin 13 blinks, Serial prints (" + r.marks + ")");
  // the crystal taken away
  await cad.evaluate(() => { const C = TubeCAD, S = C.state; S.comps = S.comps.filter(c => c.label !== "BQ1"); S.topo = null; C.commit(); });
  const n = await test("at 0.05 s: expect HL1 dark\nat 0.15 s: expect HL1 dark\n");
  check(n.marks === "✓✓" && /did not start its sketch: the chip has no clock: it is set for a 16 MHz crystal/.test(n.note) && n.serial === "", "without the crystal the sketch does not start, and the serial monitor says the chip has no clock");
  const st = await cad.evaluate(async () => { await new Promise(r => setTimeout(r, 500)); const S = TubeCAD.state, U = TubeCAD.mcu().current(), q = S.sim.stress && S.sim.stress.get(U.id); return q ? q.note || "" : ""; });
  check(/the sketch does not start: the chip has no clock/.test(st), "the Checks say so too");
}

{
  // the ATtiny85 on a 3 V cell: its registers and its pin-change interrupt, a button on PB3
  await build("attiny85_1", 3, "D0", [["SB1", "spst", { kind: "no" }, 760, 440]], { BTN: ["A1.D3", "SB1.1"], 0: ["GB1.-", "C1.2", "A1.GND", "HL1.K", "SB1.2"] });
  const d = await cad.evaluate(() => { const C = TubeCAD, U = C.mcu().current(), pins = C.compPins(U); return { pins: pins.map(p => p.id).join(), pb0: pins.find(p => p.id === "D0").name, value: CadLib.LIB.mcu.value(U) }; });
  check(d.pins === "RESET,D0,D1,D2,D3,D4,VCC,GND" && /^PB0: pin 0: PWM.*pin 5 of the case/.test(d.pb0) && d.value === "ATtiny85", "the ATtiny85 chip: its eight legs, PB0 named with its sketch number and its leg");
  const errs = await setCode("volatile bool hit = false;\nISR(PCINT0_vect) { if (!(PINB & (1 << PB3))) hit = true; }\nvoid setup() { DDRB |= (1 << PB0); PORTB |= (1 << PB3); GIMSK |= (1 << PCIE); PCMSK |= (1 << PCINT3); sei(); }\nvoid loop() { if (hit) { hit = false; PORTB ^= (1 << PB0); delay(50); } }\n");
  const r = await test("at 0.1 s: expect HL1 dark\nat 0.1 s: expect V(BTN) > 2.7 V\nat 0.2 s: press SB1 for 100 ms\nat 0.4 s: expect HL1 lit\nat 0.5 s: press SB1 for 100 ms\nat 0.7 s: expect HL1 dark\n");
  check(errs.length === 0 && r.marks === "✓✓·✓·✓", "a sketch with PORTB, GIMSK, PCMSK and ISR(PCINT0_vect) runs: each press toggles the LED (" + r.marks + " " + errs.join() + ")");
  const e = await setCode("void setup() { pinMode(13, OUTPUT); TCCR2A = 0; }\nvoid loop() {}\n");
  check(/TCCR2A: this register is not in the simulation \(the ATtiny85's port B, its timers 0 and 1/.test(e.join()), "timer 2's register is refused with what the ATtiny85 has");
  await setCode("void setup() { pinMode(0, OUTPUT); }\nvoid loop() { digitalWrite(0, HIGH); delay(100); digitalWrite(0, LOW); delay(100); }\n");
}

{
  // on the board and in the parts list
  await build("atmega328p", 5, "D13", XTAL.concat([["A2", "mcu", { board: "attiny85" }, 800, 620]]), Object.assign({}, XNETS, { VCC: XNETS.VCC.concat(["A2.VCC"]), 0: XNETS[0].concat(["A2.GND"]), LINK: ["A1.D2", "A2.D0"] }));
  const b = await cad.evaluate(() => { const rows = TubeCAD.bomData().rows.map(q => `${q.desc}: ${q.value}`), g = BoardCore.physicalParts(TubeCAD.boardNetlist()), of = l => (g.find(q => q.members.some(m => m.label === l)) || { options: [] }).options[0];
    const f = BoardCore.footprint("ATMEGA328P-DIP28"), t = BoardCore.footprint("ATTINY85-DIP8"), x = BoardCore.footprint("XTAL-HC49S");
    return { rows, fps: [of("A1"), of("A2"), of("BQ1")], d13: f.pads.find(p => p.name === "D13").num, gnd: f.pads.filter(p => p.name === "GND").map(p => p.num).join(), pb0: t.pads.find(p => p.name === "D0").num, pitch: +(x.pads[1].x - x.pads[0].x).toFixed(2) }; });
  check(b.rows.includes("Microcontroller: ATMEGA328P-PU") && b.rows.includes("Microcontroller: ATTINY85-20PU") && b.rows.includes("Quartz crystal: 16 MHz"), "the parts list names the two chips and the crystal");
  check(b.fps.join() === "ATMEGA328P-DIP28,ATTINY85-DIP8,XTAL-HC49S" && b.d13 === "19" && b.gnd === "8,22" && b.pb0 === "5" && b.pitch === 4.88, "on the board: DIP-28 and DIP-8 with each pad on its pin (pin 13 on leg 19, PB0 on leg 5), the crystal's HC-49S can");
}
