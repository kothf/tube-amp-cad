// DC motors in the CAD: an Arduino UNO R3 runs a TT gear motor through an L298N module with the built-in example:
// forward, slower, stop, back, each printed; the inspectors of the motor and the module follow; the same motor on
// 12 V gets the Checks' word; the motorised pot's knob is driven up by a bridge; the BOM and the board know the parts
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const built = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state;
    if (C.mcu().live.on) C.mcu().stopLive();
    S.comps = []; S.wires = [];
    const add = (type, params, x, y, label) => { const c = C.makeComp(type, params, x, y, 0); if (label) c.label = label; S.comps.push(c); return c; };
    const to = (c, id, net) => {
      const p = C.compPins(c).find(q => q.id === id), xs = C.compPins(c).map(q => q.x), side = c.type !== "mcu" || p.x === Math.min(...xs) || p.x === Math.max(...xs), dx = side ? Math.sign(p.x - c.x) || 1 : 0, dy = side ? 0 : Math.sign(p.y - c.y) || 1;
      C.addSegment(p.x, p.y, p.x + dx * 20, p.y + dy * 20); S.comps.push(C.makeComp("netlabel", { name: net }, p.x + dx * 20, p.y + dy * 20, dx > 0 ? 0 : dx < 0 ? 2 : dy > 0 ? 1 : 3));
    };
    const code = C.mcu().examples.find(x => x.id === "l298n").code;
    const U = add("mcu", { code }, 300, 480, "A1"), DR = add("l298n", {}, 700, 200, "DA1"), M = add("dcmotor", {}, 940, 120, "M1"), P = add("motorpot", { taper: "lin", pos: 0.2 }, 940, 300, "RP1"), VM = add("vdc", { v: 9 }, 1120, 420, "G1"), XG = add("resistor", { r: 0.001 }, 700, 400, "R1");
    add("ground", {}, 760, 420); C.addSegment(C.compPins(XG).find(p => p.id === "2").x, 400, 760, 400); C.addSegment(760, 400, 760, 420);
    [[U, "GND", "GNDN"], [DR, "GND", "GNDN"], [XG, "1", "GNDN"], [VM, "-", "GNDN"], [VM, "+", "VM"], [DR, "VS", "VM"], [U, "D9", "ENA"], [DR, "ENA", "ENA"], [U, "D8", "IN1"], [DR, "IN1", "IN1"], [U, "D7", "IN2"], [DR, "IN2", "IN2"],
      [DR, "OUT1", "OA1"], [M, "M+", "OA1"], [DR, "OUT2", "OA2"], [M, "M-", "OA2"],
      // (bridge B, its enable jumper on, turns the pot's knob up: IN3 on the board's 5 V, IN4 on ground)
      [U, "5V", "VCC"], [DR, "IN3", "VCC"], [DR, "IN4", "GNDN"], [DR, "OUT3", "OB1"], [P, "M+", "OB1"], [DR, "OUT4", "OB2"], [P, "M-", "OB2"],
      [P, "1", "GNDN"], [P, "2", "VCC"], [P, "W", "WIP"], [U, "A0", "WIP"], [P, "1b", "GNDN"], [P, "2b", "VCC"], [P, "Wb", "WIP2"], [U, "A1", "WIP2"]].forEach(([c, id, n]) => to(c, id, n));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    const leaf = re => [...document.querySelectorAll("#palette *")].filter(e => !e.children.length && re.test(e.textContent.trim())).length;
    return { ids: { U: U.id, DR: DR.id, M: M.id, P: P.id, VM: VM.id }, problems: C.mcu().check().map(p => p.msg), issues: C.circuitIssues().map(String),
      pal: [leaf(/^DC gear motor/), leaf(/^L298N motor driver$/), leaf(/^Motorised potentiometer \(stereo\)$/)],
      offered: ["L298N: a DC motor both ways, speed by PWM", "Motorised pot: the volume knob to a set place"].every(n => [...document.querySelectorAll("#cd-example option")].some(o => o.textContent.includes(n))) };
  });
  check(built.problems.length === 0, `the L298N example has no problems (${built.problems.join("; ") || "none"})`);
  check(built.issues.length === 0, `the Checks have nothing against the circuit, ENB left to its jumper (${built.issues.join("; ") || "nothing"})`);
  check(built.pal[0] >= 2 && built.pal[1] >= 1 && built.pal[2] >= 1 && built.offered, `the palette offers the motors, the L298N module and the motorised pot, the Code window both examples (${built.pal.join(", ")}, ${built.offered})`);

  const runIt = stop => cad.evaluate(async ({ ids, stop }) => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = String(stop); st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    if (!S.tran.result) return { error: S.tran.error || "no result" };
    const insp = async id => { S.sel.comps.clear(); S.sel.comps.add(id); C.updateInspector && C.updateInspector(); await new Promise(r => setTimeout(r, 200)); return document.getElementById("inspector").textContent.replace(/\s+/g, " "); };
    return { ser: document.getElementById("cd-serial").textContent.trim(), motor: await insp(ids.M), driver: await insp(ids.DR), pot: await insp(ids.P), issues: C.circuitIssues().map(String) };
  }, { ids: built.ids, stop });
  // forward for 0.6 s: 9 V less the bridge's 1.2 V and 0.9 Ω leaves a 6 V, 200-turn motor about 7.7 V, 259 turns
  const run = await runIt(0.55), speed = run.error ? 0 : +(/Speed\s*(\d+) turns a minute clockwise/.exec(run.motor) || [0, 0])[1];
  check(!run.error && run.ser.split("\n")[0].trim() === "forward", `the sketch starts the motor and prints it (${run.error || run.ser.split("\n")[0]})`);
  check(!run.error && speed > 245 && speed < 270, `the motor's inspector shows about 259 turns a minute clockwise (${(/Speed.{0,70}/.exec(run.motor || "") || ["nothing"])[0]})`);
  check(!run.error && /Motor supply\s*9(\.0+)? ?V/.test(run.driver) && /Bridge A\s*OUT1 high, OUT2 low/.test(run.driver), `the module's inspector shows its supply and bridge A forward (${(/Bridge A.{0,60}/.exec(run.driver || "") || ["nothing"])[0]})`);
  // bridge B has been on for the same 0.55 s: the knob at 10 s end to end on 4.5 V goes faster on 7.7 V
  const knob = run.error ? 0 : +(/Knob\s*([\d.]+) % of its travel/.exec(run.pot) || [0, 0])[1];
  check(!run.error && knob > 24 && knob < 36 && /Motor\s*turning clockwise \(up\)/.test(run.pot), `the pot's knob is driven up from 20 % (${(/Knob.{0,110}/.exec(run.pot || "") || ["nothing"])[0]})`);
  check(!run.error && run.issues.some(x => /RP1 \(motorised pot\): its motor has \d+\.\d V across it: it is made for 4\.5 V/.test(x)) && !run.issues.some(x => /M1|DA1/.test(x)),
    `the Checks say the pot's 4.5 V motor has too much across it, and nothing against the motor and the module (${(run.issues || []).join("; ").slice(0, 200) || "nothing"})`);

  const back = await runIt(2.35);
  check(!back.error && /Speed\s*\d+ turns a minute anticlockwise/.test(back.motor) && back.ser.split("\n").map(s => s.trim()).slice(0, 4).join(",") === "forward,slower,stop,back", `then slower, a stop and back, the motor anticlockwise (${back.error || (/Speed.{0,50}/.exec(back.motor) || ["nothing"])[0]})`);

  // the same 6 V motor on 12 V
  await cad.evaluate(ids => { const C = TubeCAD, S = C.state; S.comps.find(c => c.id === ids.VM).params.v = 12; C.commit(); }, built.ids);
  await cad.waitForTimeout(300);
  const hot = await runIt(0.5);
  check(!hot.error && hot.issues.some(x => /M1 \(TT-6V\): it has \d+\.\d V across it: it is a 6 V motor and wears out fast/.test(x)), `on 12 V the Checks name the 6 V motor (${hot.error || (hot.issues.find(x => /M1/.test(x)) || "nothing").slice(0, 150)})`);

  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(q => `${q.desc} ${q.value}`).join("; "));
  check(/DC motor/i.test(bom) && /L298N/.test(bom) && /otorised pot/.test(bom), `the BOM lists the motor, the module and the pot (${bom})`);
  const fp = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`));
  check(fp.includes("M1 TERM-5.08-2") && fp.some(x => /^DA1 WIRE-/.test(x)), `on the board: the motor on a two-way screw terminal, the module wired from the panel (${fp.join(", ")})`);
}
