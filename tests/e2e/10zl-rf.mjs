// RF analysis: the RF tab on a 30 MHz 7-pole low-pass filter between two RF ports (tests/fixtures/rf):
// Analyze ▾ → RF analysis, the sweep, the cards and the chart, the marker, every view, the Touchstone
// export read back, and the SPICE export's port sources.
import { readFileSync } from "node:fs";
import { cad, check } from "./harness.mjs";

await cad.bringToFront();
await cad.evaluate(t => TubeCAD.openText(t, "lpf-30mhz.json"), readFileSync(new URL("../fixtures/rf/lpf-30mhz.json", import.meta.url), "utf8"));
await cad.click("#btn-analyze"); await cad.click("#btn-rf"); await cad.keyboard.press("Escape");
check(await cad.evaluate(() => !document.getElementById("rf-pane").hidden && document.getElementById("btn-rf").getAttribute("aria-checked") === "true"), "Analyze ▾ → RF analysis opens the RF tab, ticked");
const setIn = async (id, v) => { await cad.fill(id, String(v)); await cad.dispatchEvent(id, "change"); };
await setIn("#rf-from", "1M"); await setIn("#rf-to", "100M"); await setIn("#rf-points", 100);
await cad.selectOption("#rf-scale", "lin");
await cad.click("#btn-rf-run");
await cad.waitForFunction(() => TubeCAD.state.rf.res || TubeCAD.state.rf.error, null, { timeout: 60000 });
const r = await cad.evaluate(() => { const R = TubeCAD.state.rf, m = TubeCAD.rf.markerData(); return { err: R.error, n: R.res && R.res.f.length, N: R.res && R.res.N, lin: R.res && Math.abs((R.res.f[2] - R.res.f[1]) - (R.res.f[1] - R.res.f[0])) < 1, s21: m && m.s[1][0].db, f: m && m.f, cards: document.querySelectorAll("#rf-pane .pw-card").length, lines: document.querySelectorAll("#rf-pane svg polyline").length, nf: m && m.nf }; });
check(!r.err && r.n === 100 && r.N === 2 && r.lin, `100 points, linear, two ports (${JSON.stringify(r).slice(0, 120)})`);
check(r.cards >= 6 && r.lines === 4, `cards and the four S-parameter traces drawn (${r.cards} cards, ${r.lines} traces)`);
// a click at the left end of the chart moves the marker into the passband: under 0.11 dB of loss (0.1 dB ripple)
await cad.evaluate(() => { const h = document.querySelector("#rf-pane .rf-hit"), b = h.getBoundingClientRect(); h.dispatchEvent(new MouseEvent("click", { clientX: b.left + b.width * 0.1, clientY: b.top + 10, bubbles: true })); });
const m2 = await cad.evaluate(() => { const m = TubeCAD.rf.markerData(); return { f: m.f, s21: m.s[1][0].db, nf: m.nf, txt: document.querySelector("#rf-pane .rf-at").textContent }; });
check(m2.f > 5e6 && m2.f < 20e6 && m2.s21 > -0.11 && m2.s21 <= 0 && /At the marker/.test(m2.txt), `the marker moves to ${(m2.f / 1e6).toFixed(1)} MHz: |S21| ${m2.s21.toFixed(3)} dB`);
check(m2.nf >= 0 && m2.nf < 0.05, `the near-lossless filter adds almost no noise in its passband (NF ${m2.nf.toFixed(3)} dB)`);
for (const v of ["phase", "vswr", "z", "delay", "stab", "nf"]) {
  await cad.selectOption("#rf-view", v);
  const ok = await cad.evaluate(() => document.querySelectorAll("#rf-pane svg polyline").length > 0);
  check(ok, `Show → ${v} draws its chart`);
}
// Touchstone: the .s2p downloads and reads back as the run
const [dl] = await Promise.all([cad.waitForEvent("download"), cad.click("#btn-rf-export").then(() => cad.click('[data-rf-export="snp"]'))]);
const text = readFileSync(await dl.path(), "utf8");
const back = await cad.evaluate(t => { const b = RfMath.parseTouchstone(t, 2), R = TubeCAD.state.rf.res; let worst = 0; R.f.forEach((f, k) => { for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) worst = Math.max(worst, Math.abs(b.re[i][j][k] - R.sp.re[i][j][k]), Math.abs(b.im[i][j][k] - R.sp.im[i][j][k])); }); return { n: b.freqs.length, worst }; }, text);
check(/\.s2p$/.test(dl.suggestedFilename()) && back.n === 100 && back.worst < 1e-7, `Export → Touchstone saves ${dl.suggestedFilename()}, read back within ${back.worst.toExponential(1)}`);
const spice = await cad.evaluate(() => TubeCAD.spiceNetlist());
check(/portnum 1 z0 50/.test(spice) && /portnum 2 z0 50/.test(spice) && !/RP\d_z0|#z0/.test(spice), "the SPICE export writes the ports as ngspice port sources (their Z0 inside)");
// no port: the tab says what to do
await cad.evaluate(() => { const S = TubeCAD.state; S.comps = S.comps.filter(c => c.type !== "rfport"); TubeCAD.commit(); });
await cad.click("#btn-rf-run");
await cad.waitForTimeout(300);
check(/No RF ports/.test(await cad.textContent("#rf-pane")), "without RF ports the tab says to place them");
await cad.evaluate(() => TubeCAD.toggleBom(false));
