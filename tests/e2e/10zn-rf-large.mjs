// RF design R4: the large-signal tests in the RF tab on a diode limiter (47 Ω into two 1N4148s, between two
// RF ports): the power sweep (gain, P1dB, chart), the two-tone test (IM3, OIP3) and the oscillator test's
// answer when nothing oscillates; the S-parameter controls hide while a large-signal test is picked.
import { readFileSync } from "node:fs";
import { cad, check } from "./harness.mjs";

await cad.bringToFront();
await cad.evaluate(t => TubeCAD.openText(t, "limiter.json"), readFileSync(new URL("../fixtures/rf/limiter.json", import.meta.url), "utf8"));
await cad.click("#btn-analyze"); await cad.click("#btn-rf"); await cad.keyboard.press("Escape");
const run = async () => { await cad.click("#btn-rf-run"); await cad.waitForFunction(() => !TubeCAD.state.rf.job && (TubeCAD.state.rf.ls || TubeCAD.state.rf.lsError), null, { timeout: 120000 }); };
const setLs = async (k, v) => { await cad.fill(`#rf-pane [data-rf-ls="${k}"]`, String(v)); await cad.dispatchEvent(`#rf-pane [data-rf-ls="${k}"]`, "change"); };

await cad.selectOption("#rf-test", "sweep");
check(await cad.evaluate(() => document.getElementById("rf-from").closest(".rf-sp").hidden && !document.getElementById("btn-rf-run").hidden), "a large-signal test hides the sweep's From/To/Points, ▶ Run stays");
await setLs("f", "10M"); await setLs("from", -30); await setLs("to", 15); await setLs("step", 1);
await run();
const sw = await cad.evaluate(() => { const r = TubeCAD.state.rf.ls; return r && { err: TubeCAD.state.rf.lsError, gain: r.gain, p1: r.p1db, n: r.rows.length, cards: document.querySelectorAll("#rf-pane .pw-card").length, lines: document.querySelectorAll("#rf-pane svg polyline").length, dot: !!document.querySelector("#rf-pane .rf-p1") }; });
// 47 Ω in series into 50 Ω: Vout/emf = 50/147, gain = 20·log(2·50/147) = −3.35 dB
check(sw && Math.abs(sw.gain + 3.35) < 0.3, `power sweep: small-signal gain of the limiter about −3.35 dB (${sw && sw.gain && sw.gain.toFixed(2)})`);
check(sw && sw.p1 && sw.p1.in > 5 && sw.p1.in < 14, `the diodes compress it: P1dB in ${sw && sw.p1 && sw.p1.in.toFixed(1)} dBm`);
check(sw && sw.n === 46 && sw.cards >= 3 && sw.lines >= 4 && sw.dot, `46 levels, cards, Pout/gain/harmonic lines and the P1dB dot (${JSON.stringify(sw && { n: sw.n, c: sw.cards, l: sw.lines })})`);

await cad.selectOption("#rf-test", "twotone");
await setLs("f", "10M"); await setLs("df", "100k"); await setLs("dbm", 0);
await run();
const tt = await cad.evaluate(() => { const r = TubeCAD.state.rf.ls; return r && { err: TubeCAD.state.rf.lsError, im3: r.im3, oip3: r.oip3, s3: r.slope3, txt: document.getElementById("rf-pane").textContent }; });
check(tt && !tt.err && tt.im3 < -20 && tt.oip3 > 0 && tt.oip3 < 30, `two-tone: IM3 ${tt && tt.im3 && tt.im3.toFixed(1)} dBc, OIP3 ${tt && tt.oip3 && tt.oip3.toFixed(1)} dBm, IM3 slope ${tt && tt.s3 && tt.s3.toFixed(2)}`);
check(tt && /OIP3/.test(tt.txt) && /IIP3/.test(tt.txt), "two-tone cards show OIP3 and IIP3");
// unbiased diodes are exponential, not cubic: the IM3 slope is well above 3 and the tab says the intercept is unsure
check(tt && tt.s3 > 3.5 && /The IM3 slope is/.test(tt.txt), `an IM3 slope far from 3 (${tt && tt.s3 && tt.s3.toFixed(2)}) gets the note`);

await cad.selectOption("#rf-test", "osc");
await setLs("tStop", "2u");
await run();
check(/does not oscillate/.test(await cad.textContent("#rf-pane")), "the oscillator test on a limiter says it does not oscillate");

await cad.selectOption("#rf-test", "sp");
check(await cad.evaluate(() => !document.getElementById("rf-from").closest(".rf-sp").hidden), "back on S-parameters the sweep controls show again");
