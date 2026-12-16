// File ▾ → Build report: one PDF with the summary (checks, power, signal, frequency response, the
// tubes' operating points, every part's load), then the sheets and the bill of materials
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(async () => { window.confirm = () => true; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); await TubeCAD.openExample(TubeCAD.EXAMPLES.find(e => e.file.startsWith("14-"))); });
  const r = await cad.evaluate(async () => {
    const r = await TubeCAD.report.build(), txt = new TextDecoder("latin1").decode(r.bytes);
    const d = r.data;
    return { pages: r.pages, text: r.textPages, sheets: TubeCAD.frames().length, head: txt.slice(0, 8), has: ["BUILD REPORT", "CHECKS", "POWER", "FREQUENCY RESPONSE", "TUBES: OPERATING POINT", "EVERY PART AGAINST ITS RATINGS", "BILL OF MATERIALS"].filter(s => !txt.includes(`(${s}`)),
      issues: d.issues.length, tubes: d.tubes.map(t => `${t.name}:${t.tube}:${Math.round(t.pa / t.paMax * 100)}`), sig: d.signal.map(s => ({ name: s.name, thd: s.thd, g: s.fr && s.fr.g1k, lo: s.fr && s.fr.lo, hi: s.fr && s.fr.hi })), loads: d.loads.length, out: d.totals && d.totals.out };
  });
  check(r.head === "%PDF-1.4" && r.pages > r.text + r.sheets && r.text >= 1, `a PDF of ${r.pages} pages: ${r.text} of report, ${r.sheets} sheet(s), then the BOM`);
  check(!r.has.length, `it has every section (missing: ${r.has.join(", ") || "none"})`);
  const s = r.sig[0] || {};
  check(r.issues === 0 && r.tubes.length === 4 && r.tubes.some(t => /EL84/.test(t)) && r.out > 5 && s.thd > 0.1 && s.thd < 5 && s.g > 20 && s.lo > 5 && s.lo < 40 && s.hi > 50e3,
    `example 14: no issues, four tube sections, ${r.out.toFixed(1)} W out, ${s.name} THD ${s.thd && s.thd.toFixed(2)} %, ${s.g && s.g.toFixed(1)} dB at 1 kHz, −3 dB at ${s.lo && s.lo.toFixed(1)} Hz and ${s.hi && Math.round(s.hi)} Hz (${r.tubes.join(" ")})`);
  check(r.loads >= 15, `every part's load is listed (${r.loads} rows)`);
  // the same circuit gives the same report (only the date could differ)
  const same = await cad.evaluate(async () => { const a = await TubeCAD.report.build(), b = await TubeCAD.report.build(); return a.bytes.length === b.bytes.length && a.bytes.every((v, i) => v === b.bytes[i]); });
  check(same, "built twice, the report is byte for byte the same");
  const [dl] = await Promise.all([cad.waitForEvent("download", { timeout: 60000 }), cad.evaluate(() => { document.getElementById("btn-report").click(); })]);
  check(/-build-report\.pdf$/.test(dl.suggestedFilename()), `File ▾ → Build report… saves ${dl.suggestedFilename()}`);
  // an empty sheet: nothing to report
  const empty = await cad.evaluate(async () => { TubeCAD.newCircuit({ title: "" }); const r = await TubeCAD.report.build(); return r === null; });
  check(empty, "an empty sheet makes no report");
}
