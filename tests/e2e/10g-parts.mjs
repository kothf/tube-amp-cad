// Parts for boards in the CAD: an Arduino UNO R3 with a rotary encoder, a servo, a 74HC595 and a buzzer. The
// encoder turns by itself in a run and by a click in Run live, the servo's horn follows the sketch, the shift
// register shows the byte, the Checks name a servo fed PWM, and the BOM and the board know the parts
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const SKETCH = `#include <Servo.h>
Servo arm;
volatile int count = 0; int shown = 0;
void onTurn() { if (digitalRead(3) == HIGH) count++; else count--; }
void show(byte v) { digitalWrite(8, LOW); shiftOut(11, 12, MSBFIRST, v); digitalWrite(8, HIGH); }
void setup() {
  pinMode(2, INPUT_PULLUP); pinMode(3, INPUT_PULLUP); pinMode(4, INPUT_PULLUP);
  pinMode(8, OUTPUT); pinMode(11, OUTPUT); pinMode(12, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(2), onTurn, FALLING);
  arm.attach(9); arm.write(0);
  Serial.begin(9600); show(0);
}
void loop() {
  noInterrupts(); int now = count; interrupts();
  if (now != shown) { shown = now; Serial.println(shown); arm.write(shown * 30); show(1 << shown); tone(6, 1000, 20); }
}
`;
  const built = await cad.evaluate(async code => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y, label) => { const c = C.makeComp(type, params, x, y, 0); if (label) c.label = label; S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id);
    // each pin on a short stub to a net label (ground: a ground symbol at the stub's end)
    const to = (c, id, net) => { const p = pin(c, id), dx = Math.sign(p.x - c.x) || 1, ex = p.x + dx * 20; C.addSegment(p.x, p.y, ex, p.y); S.comps.push(C.makeComp("netlabel", { name: net }, ex, p.y, dx > 0 ? 0 : 2)); };
    const U = add("mcu", { code }, 300, 400, "A1"), E = add("encoder", { motion: "cw", count: 3, rate: 20, start: 0.05 }, 760, 200, "SA1"), M = add("servo", {}, 760, 360, "M1"),
      D = add("logic", { model: "74HC595" }, 760, 560, "DD1"), H = add("buzzer", { kind: "piezo" }, 560, 760, "HA1"), V = add("rail", { name: "VCC", v: 5 }, 560, 120);
    const g = add("ground", {}, 480, 760); C.addSegment(480, 760, 480, 740); S.comps.push(C.makeComp("netlabel", { name: "GNDN" }, 480, 740, 1));
    [[U, "GND"], [E, "C"], [E, "S2"], [M, "GND"], [D, "GND"], [D, "OE"], [H, "-"]].forEach(([c, id]) => to(c, id, "GNDN"));
    [[U, "5V"], [M, "V+"], [D, "VCC"], [D, "MR"]].forEach(([c, id]) => to(c, id, "VCC")); { const p = C.compPins(V)[0]; C.addSegment(p.x, p.y, p.x, p.y - 20); S.comps.push(C.makeComp("netlabel", { name: "VCC" }, p.x, p.y - 20, 1)); }
    [[U, "D2", "ENA"], [E, "A", "ENA"], [U, "D3", "ENB"], [E, "B", "ENB"], [U, "D4", "ESW"], [E, "S1", "ESW"], [U, "D9", "SIG"], [M, "SIG", "SIG"], [U, "D11", "DAT"], [D, "DS", "DAT"], [U, "D12", "CLK"], [D, "SHCP", "CLK"],
      [U, "D8", "LAT"], [D, "STCP", "LAT"], [U, "D6", "BZ"], [H, "+", "BZ"]].forEach(([c, id, n]) => to(c, id, n));
    ["Q0", "Q1", "Q2", "Q3"].forEach(q => to(D, q, "L" + q));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    return { ids: { E: E.id, M: M.id, g: g.id }, problems: C.mcu().check().map(p => p.msg), pal: C.state.comps.length };
  }, SKETCH);
  check(built.problems.length === 0, `the sketch for the encoder, the servo and the 74HC595 has no problems (${built.problems.join("; ") || "none"})`);

  // a run: the encoder turns three detents clockwise by itself
  const run = await cad.evaluate(async ({ M }) => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = "0.5"; st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    const res = S.tran.result; if (!res) return { error: S.tran.error || "no result" };
    const q = ["LQ0", "LQ1", "LQ2", "LQ3"].map(e => { const v = C.transient.evalTrace(e); return v.y ? v.y[v.y.length - 1] > 2.5 : null; });
    const sv = S.partsTran && S.partsTran.parts[M];
    return { ser: document.getElementById("cd-serial").textContent.trim().split(/\s+/).join(" "), q, angle: sv && sv.angle, us: sv && sv.us, level: C.state.comps.find(c => c.id === M) ? S.partsTran.parts[M].track.length : 0, issues: C.circuitIssues().map(String) };
  }, built.ids);
  check(!run.error && run.ser === "1 2 3", `in a run the encoder turns three detents and the sketch counts them (${run.error || run.ser})`);
  check(!run.error && run.q.join() === "false,false,false,true", `the 74HC595 shows the last byte, 1 << 3, on Q3 (${run.q})`);
  // write(90): 544 + 90/180 × 1856 = 1472 µs, and this servo's 500 … 2400 µs span 180°
  check(!run.error && Math.abs(run.us - 1472) < 3 && Math.abs(run.angle - (1472 - 500) / 1900 * 180) < 0.5, `the servo's horn went where write(90) sends it (${run.angle && run.angle.toFixed(1)}°, pulse ${run.us && Math.round(run.us)} µs)`);
  check(!run.error && !run.issues.some(x => /M1|SA1|HA1/.test(x)), `the Checks have nothing against the parts (${run.issues.filter(x => /M1|SA1|HA1/.test(x)).join("; ") || "nothing"})`);

  // Run live: a click on the right half of the encoder's knob turns it a detent
  await cad.evaluate(({ E }) => { const c = TubeCAD.state.comps.find(k => k.id === E); c.params.motion = "none"; TubeCAD.commit(); }, built.ids);
  await cad.waitForTimeout(700);
  await cad.click("#btn-cd-live");
  await cad.waitForFunction(() => TubeCAD.mcu().live.on && TubeCAD.mcu().live.t > 0.2, null, { timeout: 30000 });
  const at = (dx, dy) => cad.evaluate(({ E, dx, dy }) => { const C = TubeCAD, c = C.state.comps.find(k => k.id === E), r = document.querySelector("canvas").getBoundingClientRect(), v = C.state.view; return { x: r.left + (c.x + dx) * v.scale + v.ox, y: r.top + (c.y + dy) * v.scale + v.oy }; }, { E: built.ids.E, dx, dy });
  const right = await at(12, 8), left = await at(-10, 8);
  await cad.mouse.click(right.x, right.y); await cad.waitForTimeout(300); await cad.mouse.click(right.x, right.y);
  await cad.waitForFunction(() => /1\s+2\s*$/.test(document.getElementById("cd-serial").textContent.trim()), null, { timeout: 15000 }).catch(() => {});
  await cad.mouse.click(left.x, left.y);
  await cad.waitForFunction(() => /1\s+2\s+1\s*$/.test(document.getElementById("cd-serial").textContent.trim()), null, { timeout: 15000 }).catch(() => {});
  const live = await cad.evaluate(({ M }) => ({ ser: document.getElementById("cd-serial").textContent.trim().split(/\s+/).join(" "), on: TubeCAD.mcu().live.on, servo: TubeCAD.state.live.parts.has(M) }), built.ids);
  check(live.on && live.ser === "1 2 1", `in Run live two clicks on the knob's right half and one on its left count 1 2 1 (${live.ser})`);
  check(live.servo, "Run live reports the servo's place as it goes");
  await cad.evaluate(() => TubeCAD.mcu().stopLive());

  // the BOM and the board
  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(q => q.desc));
  check(["Rotary encoder with push switch", "Servo", "Piezo element"].every(d => bom.includes(d)), `the BOM lists the encoder, the servo and the piezo (${bom.filter(d => /encoder|Servo|Piezo|Buzzer/.test(d)).join(", ")})`);
  const fp = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`));
  check(fp.includes("SA1 ENC-EC11") && fp.includes("M1 SERVO-HDR") && fp.some(x => /^DD1 DIP-16/.test(x)), `on the board: the encoder's EC11 pattern, the servo's 3-pin header, the 74HC595 in DIP-16 (${fp.filter(x => /SA1|M1|DD1|HA1/.test(x)).join(", ")})`);
  const pads = await cad.evaluate(() => { const f = BoardCore.footprint("ENC-EC11"); return f ? f.pads.map(p => p.name).join() : "none"; });
  check(pads === "A,C,B,S1,S2", `the EC11 footprint's pads carry the encoder's pins (${pads})`);
}
