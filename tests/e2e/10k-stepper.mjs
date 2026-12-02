// Stepper motors in the CAD: an Arduino UNO R3 steps a NEMA 17 through an A4988 module with the AccelStepper
// example: two turns with a ramp, the place printed; the inspectors of the motor and the driver follow; with the
// current limit turned down and no ramp the motor loses steps and the Checks say so; the BOM and the board know
// the parts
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
    const code = C.mcu().examples.find(x => x.id === "a4988").code;
    const U = add("mcu", { code }, 300, 460, "A1"), DR = add("stepdrv", { model: "A4988", ilim: 1 }, 700, 180, "DA1"), M = add("stepper", { model: "17HS4401" }, 940, 180, "M1"), VM = add("vdc", { v: 12 }, 1100, 400, "G1"), XG = add("resistor", { r: 0.001 }, 700, 380, "R1");
    add("ground", {}, 760, 400); C.addSegment(C.compPins(XG).find(p => p.id === "2").x, 380, 760, 380); C.addSegment(760, 380, 760, 400);
    [[U, "GND", "GNDN"], [DR, "GND", "GNDN"], [DR, "GNDM", "GNDN"], [XG, "1", "GNDN"], [VM, "-", "GNDN"], [VM, "+", "VMOT"], [DR, "VMOT", "VMOT"], [U, "5V", "VCC"], [DR, "VDD", "VCC"], [DR, "RST", "RS"], [DR, "SLP", "RS"],
      [U, "D3", "STEP"], [DR, "STEP", "STEP"], [U, "D2", "DIR"], [DR, "DIR", "DIR"], [DR, "1A", "C1A"], [M, "A+", "C1A"], [DR, "1B", "C1B"], [M, "A-", "C1B"], [DR, "2A", "C2A"], [M, "B+", "C2A"], [DR, "2B", "C2B"], [M, "B-", "C2B"]].forEach(([c, id, n]) => to(c, id, n));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    const leaf = re => [...document.querySelectorAll("#palette *")].filter(e => !e.children.length && re.test(e.textContent.trim())).length;
    return { ids: { U: U.id, DR: DR.id, M: M.id }, problems: C.mcu().check().map(p => p.msg), issues: C.circuitIssues().map(String),
      pal: [leaf(/^Stepper motor 28BYJ-48/), leaf(/^ULN2003 driver board$/), leaf(/^Stepper motor NEMA 17/), leaf(/^Stepper driver (A4988|DRV8825)$/)],
      offered: ["Stepper motor 28BYJ-48: a turn there and back", "A4988 driver: a NEMA 17 with ramps (AccelStepper)"].every(n => [...document.querySelectorAll("#cd-example option")].some(o => o.textContent.includes(n))) };
  });
  check(built.problems.length === 0, `the A4988 example has no problems (${built.problems.join("; ") || "none"})`);
  check(built.issues.length === 0, `the Checks have nothing against the circuit, EN and MS1–MS3 left open as on the bench (${built.issues.join("; ") || "nothing"})`);
  check(built.pal[0] >= 1 && built.pal[1] >= 1 && built.pal[2] >= 2 && built.pal[3] >= 2 && built.offered, `the palette offers the motors, the ULN2003 board and the two drivers, the Code window both examples (${built.pal.join(", ")}, ${built.offered})`);

  const runIt = stop => cad.evaluate(async ({ ids, stop }) => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = String(stop); st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    if (!S.tran.result) return { error: S.tran.error || "no result" };
    const insp = async id => { S.sel.comps.clear(); S.sel.comps.add(id); C.updateInspector && C.updateInspector(); await new Promise(r => setTimeout(r, 200)); return document.getElementById("inspector").textContent.replace(/\s+/g, " "); };
    return { ser: document.getElementById("cd-serial").textContent.trim(), motor: await insp(ids.M), driver: await insp(ids.DR), issues: C.circuitIssues().map(String), ang: S.comps.find(c => c.id === ids.M)._ang };
  }, { ids: built.ids, stop });
  // 400 steps at 1000 steps a second with ramps of 2000 steps/s²: 0.5 s up and down and 0.4 s between is over 0.9 s
  const run = await runIt(0.95), first = run.error ? "" : run.ser.split("\n")[0].trim();
  check(!run.error && first === "400", `the sketch brings the motor to 400 steps and prints it (${run.error || first})`);
  check(!run.error && /Position\s*\+(3[89]\d|400)(\.\d+)? steps/.test(run.motor) && !/Steps lost/.test(run.motor), `the motor's inspector shows its position and no lost steps (${(/Position.{0,90}/.exec(run.motor || "") || ["nothing"])[0]})`);
  check(!run.error && /Step size\s*full step/.test(run.driver) && /Outputs\s*on · -?707(\.\d+)? ?mA and -?707(\.\d+)? ?mA \(limit 1 ?A\)/.test(run.driver), `the driver's inspector shows full steps and both coils at 71 % of the limit (${(/Step size ?(full|1).{0,110}/.exec(run.driver || "") || ["nothing"])[0]})`);
  check(!run.error && !run.issues.some(x => /M1|DA1/.test(x)), `the Checks have nothing against them after the run (${(run.issues || []).join("; ") || "nothing"})`);

  // no ramp to speak of and the limit at 0.4 A: 1000 steps a second from rest is more than the motor follows
  await cad.evaluate(ids => { const C = TubeCAD, S = C.state, U = S.comps.find(c => c.id === ids.U); S.comps.find(c => c.id === ids.DR).params.ilim = 0.4; U.params.code = U.params.code.replace("setAcceleration(2000)", "setAcceleration(1000000)"); C.commit(); C.mcu().open(U); }, built.ids);
  await cad.waitForTimeout(400);
  const lost = await runIt(0.3);
  check(!lost.error && /Steps lost\s*\d+/.test(lost.motor) && lost.issues.some(x => /M1 \(17HS4401\): it lost steps: from rest it follows about \d+ full steps a second at most with this current in its coils/.test(x)),
    `stepped at once with a low current limit it loses steps, and the Checks say how fast it can follow (${lost.error || (lost.issues.find(x => /lost steps/.test(x)) || "nothing").slice(0, 150)})`);

  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(q => `${q.desc} ${q.value}`).join("; "));
  check(/Stepper motor 17HS4401/.test(bom) && /Stepper driver module A4988/.test(bom), `the BOM lists the motor and the module (${bom})`);
  const fp = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`));
  check(fp.includes("DA1 STEPDRV-16") && fp.includes("M1 HEADER-1x4"), `on the board: the module's two rows of eight and the motor's lead on a 4-pin header (${fp.join(", ")})`);
}
