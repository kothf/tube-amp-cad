// Infrared remote control in the CAD: an Arduino UNO R3 with an IR receiver on pin 2 and a 21-key handset
// beside it. The key set in the handset's fields is pressed in a run and the IRremote sketch prints it; under
// Run live a click on a key sends it; the inspector, the Checks, the BOM and the board know the two parts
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
    const code = C.mcu().examples.find(x => x.id === "irremote").code;
    const U = add("mcu", { code }, 300, 440, "A1"), RX = add("irrecv", {}, 640, 160, "DA1"), K = add("irremote", { model: "car", key: "+", at: 0.05, hold: 0.25 }, 820, 160), XG = add("resistor", { r: 0.001 }, 640, 300, "R1");
    add("ground", {}, 700, 320); C.addSegment(C.compPins(XG).find(p => p.id === "2").x, 300, 700, 300); C.addSegment(700, 300, 700, 320);
    [[U, "GND", "GNDN"], [RX, "GND", "GNDN"], [XG, "1", "GNDN"], [U, "5V", "VCC"], [RX, "VS", "VCC"], [U, "D2", "IR"], [RX, "OUT", "IR"]].forEach(([c, id, n]) => to(c, id, n));
    S.sel.comps.clear(); C.commit(); C.fitView(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 900));
    return { ids: { U: U.id, RX: RX.id, K: K.id }, problems: C.mcu().check().map(p => p.msg), issues: C.circuitIssues().map(String), pal: [...document.querySelectorAll("#palette *")].filter(e => !e.children.length && /^(IR receiver VS1838B|Remote control, 21 keys \(NEC\))$/.test(e.textContent.trim())).length };
  });
  check(built.problems.length === 0, `the IR remote example has no problems (${built.problems.join("; ") || "none"})`);
  check(!built.issues.some(x => /DA1|remote/i.test(x)), `the Checks have nothing against the receiver or the handset (${built.issues.join("; ") || "nothing"})`);
  check(built.pal >= 2, `the palette offers the receiver and the handset (${built.pal})`);

  const run = await cad.evaluate(async ({ RX }) => {
    const C = TubeCAD, S = C.state, st = document.getElementById("cd-stop"); st.value = "0.45"; st.dispatchEvent(new Event("change"));
    C.mcu().runSketch();
    await new Promise(r => setTimeout(r, 200));
    while (S.tran.job) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    if (!S.tran.result) return { error: S.tran.error || "no result" };
    S.sel.comps.clear(); S.sel.comps.add(RX); C.updateInspector && C.updateInspector();
    await new Promise(r => setTimeout(r, 200));
    return { ser: document.getElementById("cd-serial").textContent, insp: document.getElementById("inspector").textContent.replace(/\s+/g, " ") };
  }, built.ids);
  const vols = run.error ? [] : (run.ser.match(/Volume \d+/g) || []);
  check(!run.error && /Protocol=NEC Address=0x0, Command=0x15, Raw-Data=0xEA15FF00, 32 bits, LSB first/.test(run.ser), `the handset's + key, pressed at 50 ms, is decoded by IRremote (${run.error || run.ser.split("\n")[1]})`);
  check(vols.join() === "Volume 11,Volume 12,Volume 13", `held for 0.25 s it repeats twice and the volume steps three times (${vols.join(", ")})`);
  check(!run.error && /Frames received\s*3/.test(run.insp) && /Last frame\s*\+ · NEC address 0x00, command 0x15 \(repeat\)/.test(run.insp), `the receiver's inspector shows the frames and the last one (${(/Frames received.{0,90}/.exec(run.insp || "") || [""])[0]})`);

  // Run live: the EQ key clicked on the handset
  await cad.click("#btn-cd-live");
  await cad.waitForFunction(() => TubeCAD.mcu().live.on && /Ready/.test(document.getElementById("cd-serial").textContent), null, { timeout: 30000 });
  const pos = await cad.evaluate(id => { const C = TubeCAD, c = C.state.comps.find(k => k.id === id), r = document.querySelector("canvas").getBoundingClientRect(), v = C.state.view, k = CadLib.irKeys(c).find(q => q.name === "EQ"); return { x: r.left + (c.x + k.x + k.w / 2) * v.scale + v.ox, y: r.top + (c.y + k.y + k.h / 2) * v.scale + v.oy }; }, built.ids.K);
  await cad.mouse.move(pos.x, pos.y); await cad.mouse.down(); await cad.waitForTimeout(80); await cad.mouse.up();
  const live = await cad.waitForFunction(() => /Command=0x9,[^\n]*\s+Volume \d+ \(muted\)/.test(document.getElementById("cd-serial").textContent), null, { timeout: 30000 }).then(() => true, () => false);
  check(live, `under Run live a click on the handset's EQ key reaches the sketch (${(await cad.evaluate(() => document.getElementById("cd-serial").textContent)).trim().split("\n").slice(-1)[0]})`);
  await cad.evaluate(() => TubeCAD.mcu().stopLive());

  // the BOM and the board: the receiver is a part, the handset is not
  const bom = await cad.evaluate(() => TubeCAD.bomData().rows.map(q => `${q.desc} ${q.value}`).join("; "));
  check(/Infrared receiver VS1838B/.test(bom) && !/Remote/i.test(bom), `the BOM lists the receiver and not the handset (${bom})`);
  const fp = await cad.evaluate(() => BoardCore.physicalParts(TubeCAD.boardNetlist()).map(g => `${g.ref} ${g.defaultFp}`));
  check(fp.includes("DA1 IR-RX") && fp.length === 3, `on the board: the receiver on its 3-pin pattern, no handset (${fp.join(", ")})`);
  // a handset alone has nothing to send to
  const alone = await cad.evaluate(id => { const C = TubeCAD, S = C.state; S.comps = S.comps.filter(c => c.id !== id); C.commit(); return C.circuitIssues().map(String).filter(x => /remote control/i.test(x)).join(); }, built.ids.RX);
  check(/no IR receiver to see it/.test(alone), `a handset with no receiver on the sheet is named in the Checks (${alone || "nothing"})`);
}
