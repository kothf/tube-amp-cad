// Every gallery example opens with no Checks warnings (wiring, ratings, ERC), and a pin left open on
// purpose is marked with the no-connect X: it silences "Unconnected pins", warns when it is wired after
// all, survives undo, KiCad export and import, and the empty sheet's counts leave out the title frame
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(() => { window.confirm = () => true; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); });
  const n = await cad.evaluate(() => TubeCAD.EXAMPLES.length);
  const dirty = [];
  for (let i = 0; i < n; i++) {
    const r = await cad.evaluate(async i => {
      const C = TubeCAD, ex = C.EXAMPLES[i];
      await C.openExample(ex);
      await new Promise(q => setTimeout(q, 150));
      for (let k = 0; k < 600 && C.state.sim.busy; k++) await new Promise(q => setTimeout(q, 100));
      return { file: ex.file, issues: C.circuitIssues() };
    }, i);
    if (r.issues.length) dirty.push(`${r.file}: ${r.issues.join(" | ")}`);
  }
  check(dirty.length === 0, `all ${n} gallery examples open with no Checks warnings${dirty.length ? `: ${dirty.slice(0, 3).join(" ;; ")}` : ""}`);

  // example 12 leaves the 555's discharge pin open, marked not connected
  const ex12 = await cad.evaluate(async () => {
    const C = TubeCAD; await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("12-")));
    const da = C.state.comps.find(c => c.label === "DA1");
    const marked = da.params.nc;
    // clear the mark: the open pin is reported again
    da.params.nc = ""; C.commit();
    const open = C.circuitIssues().join(" | ");
    C.undo();
    const back = C.state.comps.find(c => c.label === "DA1").params.nc;
    const files = await C.kicadFiles(), sch = Object.entries(files).filter(([k]) => /\.kicad_sch$/.test(k)).map(([, v]) => String(v)).join("\n");
    return { marked, open, back, nc: (sch.match(/\(no_connect \(at /g) || []).length, issues: C.circuitIssues().join(" | ") };
  });
  check(ex12.marked === "7" && /Unconnected pins: DA1\.7/.test(ex12.open) && ex12.back === "7" && ex12.issues === "", `example 12's open discharge pin is marked not connected; without the mark it is an unconnected pin, undo brings the mark back (${JSON.stringify(ex12).slice(0, 160)})`);
  check(ex12.nc === 1, `the KiCad export writes one no_connect flag for it (${ex12.nc})`);

  // a mark on a pin that is wired is a warning of its own
  const wired = await cad.evaluate(() => {
    const C = TubeCAD, da = C.state.comps.find(c => c.label === "DA1");
    da.params.nc = "7,8"; C.commit();
    const t = C.circuitIssues().join(" | ");
    C.undo(); return t;
  });
  check(/Pins marked not connected but wired: DA1\.8/.test(wired), `a pin marked not connected that is wired is reported (${wired.slice(0, 120)})`);

  // KiCad export → import keeps the mark
  const round = await cad.evaluate(async () => {
    const C = TubeCAD, files = await C.kicadFiles(), text = {};
    Object.entries(files).forEach(([k, v]) => { if (/\.kicad_(sch|pro)$/.test(k)) text[k] = String(v); });
    const res = KicadImport.importProject(text);
    const da = res.design.comps.find(c => c.label === "DA1" || (c.type === "timer555"));
    return da ? da.params.nc || "" : "none";
  });
  check(round === "7", `a KiCad no_connect flag on a pin marks it again when the project is opened (${round})`);

  // the empty sheet: no parts, no nets, nothing to renumber
  const empty = await cad.evaluate(async () => {
    const C = TubeCAD; C.newCircuit(true); await new Promise(q => setTimeout(q, 200));
    C.state.sel.comps.clear(); C.state.sel.wires.clear(); C.updateInspector();
    const row = [...document.querySelectorAll(".insp-kv, .kv, div")].find(d => /^Parts · wires · nets/.test(d.textContent || "") && d.children.length <= 3);
    const rb = document.getElementById("btn-renumber");
    return { text: row ? row.textContent : "", hidden: !rb || rb.hidden || rb.offsetParent === null };
  });
  check(/0 · 0 · 0/.test(empty.text) && empty.hidden, `an empty sheet shows 0 parts, wires and nets and no Renumber button (${empty.text}, hidden ${empty.hidden})`);
}
