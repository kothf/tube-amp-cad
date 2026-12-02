// The ACS712 current sensor in the CAD: an Arduino UNO R3 reads the current a 12 V supply drives through 6 Ω.
// The example sketch prints 2 A; the inspector shows the current and the output; with 0.5 Ω the part is over its
// range and says so; the BOM and the board know the module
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
    const code = C.mcu().examples.find(x => x.id === "acs712").code.replace("delay(500)", "delay(50)");
    const U = add("mcu", { code }, 300, 440, "A1"), SN = add("acs712", {}, 640, 160, "DA1"), VL = add("vdc", { v: 12 }, 860, 160, "G1"), RL = add("resistor", { r: 6, w: "25" }, 860, 320, "R2"), XG = add("resistor", { r: 0.001 }, 640, 320, "R1");
    add("ground", {}, 700, 340); C.addSegment(C.compPins(XG).find(p => p.id === "2").x, 320, 700, 320); C.addSegment(700, 320, 700, 340);
    [[U, "GND", "GNDN"], [SN, "GND", "GNDN"], [XG, "1", "GNDN"], [VL, "-", "GNDN"], [RL, "2", "GNDN"], [U, "5V", "VCC"], [SN, "VCC", "VCC"], [U, "A0", "SENSE"], [SN, "OUT", "SENSE"], [VL, "+", "SUP"], [SN, "IP+", "SUP"], [SN, "IP-", "LOAD"], [RL, "1", "LOAD"]].forEach(([c, id, n]) => to(c, id, n));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    return { ids: { U: U.id, SN: SN.id, RL: RL.id }, problems: C.mcu().check().map(p => p.msg), issues: C.circuitIssues().map(String), pal: [...document.querySelectorAll("#palette *")].filter(e => !e.children.length && /^ACS712 current sensor ±(5|20|30) A$/.test(e.textContent.trim())).length,
      offered: [...document.querySelectorAll("#cd-example option")].some(o => /ACS712: measure a current/.test(o.textContent)) };
  });
  check(built.problems.length === 0, `the ACS712 example has no problems (${built.problems.join("; ") || "none"})`);
  check(!built.issues.some(x => /DA1/.test(x)), `the Checks have nothing against the sensor (${built.issues.join("; ") || "nothing"})`);
  check(built.pal >= 3 && built.offered, `the palette offers the three ranges and the Code window the example (${built.pal}, ${built.offered})`);

  const runIt = () => cad.evaluate(async ({ SN }) => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = "0.15"; st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    if (!S.tran.result) return { error: S.tran.error || "no result" };
    S.sel.comps.clear(); S.sel.comps.add(SN); C.updateInspector && C.updateInspector();
    await new Promise(r => setTimeout(r, 200));
    return { ser: document.getElementById("cd-serial").textContent.trim(), insp: document.getElementById("inspector").textContent.replace(/\s+/g, " ") };
  }, built.ids);
  const run = await runIt(), last = run.error ? "" : run.ser.split("\n").slice(-1)[0];
  check(!run.error && Math.abs(parseFloat(last) - 2) <= 0.03 && / A$/.test(last), `the sketch reads the 2 A through the sensor (${run.error || last})`);
  check(!run.error && /Current \(IP\+ to IP−\)\s*2(\.00)?\s*A/.test(run.insp) && /Output\s*2\.8[5-7]\d*\s*V · zero at 2\.(48|49|5)\d*\s*V/.test(run.insp), `the inspector shows the current, the output and its zero (${(/Supply.{0,120}/.exec(run.insp || "") || [""])[0]})`);

  // 0.5 Ω: 24 A through the 5 A part
  await cad.evaluate(id => { const C = TubeCAD; C.state.comps.find(c => c.id === id).params.r = 0.5; C.commit(); }, built.ids.RL);
  const over = await runIt(), lastO = over.error ? "" : over.ser.split("\n").slice(-1)[0];
  check(!over.error && /Over its ±5 A range/.test(over.insp), `over its range the inspector says so (${over.error || (/Over its.{0,60}/.exec(over.insp) || ["nothing"])[0]})`);
  check(!over.error && Math.abs(parseFloat(lastO) - 11.89) < 0.06, `and the sketch reads the limit, 11.9 A, not the 24 A that flow (${lastO})`);

  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(q => `${q.desc} ${q.value}`).join("; "));
  check(/Current sensor module ACS712-05B/.test(bom), `the BOM lists the module (${bom})`);
  const fp = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`));
  check(fp.includes("DA1 ACS712-MOD"), `on the board: the module's footprint (${fp.join(", ")})`);
}
