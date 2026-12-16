// Power transformer budget: a catalogue transformer's inspector shows its HT load and each heater
// winding against what the tubes on the sheet draw; Checks warns when the HT winding or a heater
// voltage is over its rating, or when no winding has the voltage a tube's heater needs
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const settle = () => cad.evaluate(async () => { await new Promise(q => setTimeout(q, 300)); for (let k = 0; k < 600 && TubeCAD.state.sim.busy; k++) await new Promise(q => setTimeout(q, 100)); });
  await cad.evaluate(async () => { window.confirm = () => true; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); await TubeCAD.openExample(TubeCAD.EXAMPLES.find(e => e.file.startsWith("07-"))); });
  await settle();
  const r = await cad.evaluate(() => {
    const C = TubeCAD, S = C.state, t = S.comps.find(c => c.type === "ptx_cat");
    S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(t.id); C.updateInspector();
    return { text: (document.getElementById("insp-live") || document.body).innerText, issues: C.circuitIssues() };
  });
  const ht = /HT DC load\s+([\d.]+)mA\s+(\d+)% of 201 mA/.exec(r.text), h5 = /Heaters 5 V CT\s+2A of 3A · 1 tube/.test(r.text), h63 = /Heaters 6\.3 V CT\s+([\d.]+)A of 5A · 3 tubes/.exec(r.text), va = /Load, all windings\s+about ([\d.]+)VA\s+(\d+)% of/.exec(r.text);
  check(ht && +ht[1] > 60 && +ht[1] < 150 && h5 && h63 && +h63[1] > 1.5 && +h63[1] < 2.2 && va && +va[2] < 90 && r.issues.length === 0,
    `example 07's 373BX shows its HT load, the 5Ц4С on the 5 V winding, three tubes on 6.3 V and the total load (${(ht || [])[0]}; ${(h63 || [])[0]}; ${(va || [])[0]}; issues ${r.issues.length})`);
  // a smaller transformer: the HT winding is over its 58 mA, and it has no 5 V winding for the rectifier
  const small = await cad.evaluate(async () => {
    const C = TubeCAD, t = C.state.comps.find(c => c.type === "ptx_cat"); t.params.model = "370AX"; C.commit(); C.runSim("live");
    await new Promise(q => setTimeout(q, 300)); for (let k = 0; k < 600 && C.state.sim.busy; k++) await new Promise(q => setTimeout(q, 100));
    const out = C.circuitIssues().join(" | "); C.undo(); return out;
  });
  check(/T1 \(Hammond 370AX\) HT winding carries \d+ mA DC, more than its 58 mA rating/.test(small) && /No heater winding for 5V on the sheet's transformers: VL1 \(5Ts4S\) needs 2A/.test(small),
    `a 370AX: Checks names the overloaded HT winding and the missing 5 V winding (${small.slice(0, 220)})`);
}
