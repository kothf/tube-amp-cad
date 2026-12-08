// RF design R6: the gallery's RF examples give what their sheets say. The LNA's S-parameters at 145 MHz, the
// low-pass filter's loss and its second-harmonic rejection, and the crystal oscillator's test: its frequency
// from two runs, its amplitude, the crystal's start-up margin, and the SPICE export with the motional arm.
import { cad, check } from "./harness.mjs";
import { readFileSync } from "node:fs";

await cad.bringToFront();
const open = async f => { cad.once("dialog", d => d.accept().catch(() => {})); await cad.evaluate(f => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file.startsWith(f))), f); await cad.waitForTimeout(400); };
if (!(await cad.isVisible("#rf-test"))) { await cad.click("#btn-analyze"); await cad.click("#btn-rf"); await cad.keyboard.press("Escape"); }
const setIn = async (id, v) => { await cad.fill(id, String(v)); await cad.dispatchEvent(id, "change"); };
const setLs = async (k, v) => { const s = `#rf-pane [data-rf-ls="${k}"]`; if (await cad.evaluate(s => document.querySelector(s).tagName === "SELECT", s)) await cad.selectOption(s, String(v)); else { await cad.fill(s, String(v)); await cad.dispatchEvent(s, "change"); } };
const spAt = async f => {
  await cad.click("#btn-rf-run"); await cad.waitForFunction(() => !TubeCAD.state.rf.job && (TubeCAD.state.rf.res || TubeCAD.state.rf.error), null, { timeout: 60000 });
  return cad.evaluate(f => { TubeCAD.state.rf.marker = f; const m = TubeCAD.rf.markerData(); return m && { f: m.f, s21: m.s[1][0].db, s11: m.s[0][0].db, s22: m.s[1][1].db, nf: m.nf, k: m.stab && m.stab.k }; }, f);
};
await cad.selectOption("#rf-test", "sp");
await setIn("#rf-from", "1M"); await setIn("#rf-to", "1G"); await setIn("#rf-points", 401); await cad.selectOption("#rf-scale", "log");

await open("28-");
const lna = await spAt(145e6);
check(lna && Math.abs(lna.s21 - 19.0) < 0.3 && lna.s11 < -12 && lna.s22 < -12 && Math.abs(lna.nf - 2.1) < 0.2 && lna.k > 1, `145 MHz LNA: S21 ${lna && lna.s21.toFixed(2)} dB, S11 ${lna && lna.s11.toFixed(1)}, S22 ${lna && lna.s22.toFixed(1)}, NF ${lna && lna.nf.toFixed(2)} dB, K ${lna && lna.k.toFixed(2)} at ${lna && (lna.f / 1e6).toFixed(1)} MHz, as its sheet says`);

const lsp = await cad.evaluate(() => TubeCAD.spiceNetlist());
check(/^\.model QN_BFR92A NPN\(.* TF=2\.97e-11/m.test(lsp), "the SPICE export gives the BFR92A its transit time (TF), so ngspice sees its fT");

await open("30-");
const lp = await spAt(29.7e6), h2 = await cad.evaluate(() => { TubeCAD.state.rf.marker = 56e6; return TubeCAD.rf.markerData().s[1][0].db; });
check(lp && lp.s21 > -1.2 && h2 < -50, `30 MHz low-pass: ${lp && lp.s21.toFixed(2)} dB at ${lp && (lp.f / 1e6).toFixed(1)} MHz, ${h2.toFixed(1)} dB at 56 MHz`);

await open("29-");
const sp = await cad.evaluate(() => TubeCAD.spiceNetlist());
check(/^L\S*_lm \S+ \S+ 0\.0158/m.test(sp) && /^C\S*_cm \S+ \S+ 1\.6e-14/m.test(sp), "the SPICE export writes the crystal's motional arm (Lm 15.8 mH, Cm 16 fF), not C0 alone");
await cad.selectOption("#rf-test", "osc");
await setLs("out", await cad.evaluate(() => [...document.querySelectorAll('#rf-pane [data-rf-ls="out"] option')].find(o => /OUT/.test(o.textContent)).value));
await setLs("tStop", "1.6m"); await setLs("pull", 0);
await cad.click("#btn-rf-run"); await cad.waitForFunction(() => !TubeCAD.state.rf.job && (TubeCAD.state.rf.ls || TubeCAD.state.rf.lsError), null, { timeout: 300000 });
const xo = await cad.evaluate(() => { const r = TubeCAD.state.rf.ls; return r && { err: TubeCAD.state.rf.lsError, f: r.f, amp: r.amp, x: r.xtal && r.xtal[0], rich: !!r.richardson, rr: r.richardson, txt: document.getElementById("rf-pane").textContent }; });
// ngspice (trapezoid, 0.1 ns steps) gives 10.00380 MHz and 2.62 V peak for this circuit
check(xo && !xo.err && Math.abs(xo.f / 10.0038e6 - 1) < 20e-6 && Math.abs(xo.amp - 2.62) < 0.1 && xo.rich, `10 MHz Pierce: ${xo && (xo.f / 1e6).toFixed(5)} MHz (ngspice 10.00380 at 0.1 ns), ${xo && xo.amp.toFixed(2)} V peak, from two runs ${xo && JSON.stringify(xo.rr)}, loop ${xo && xo.x && xo.x.f}`);
check(xo && xo.x && xo.x.starts && Math.abs(xo.x.margin - 7.7) < 0.3 && /small-signal loop/.test(xo.txt) && /Margin/.test(xo.txt), `the crystal's loop: −R ${xo && xo.x && (-xo.x.r).toFixed(0)} Ω, margin ${xo && xo.x && xo.x.margin.toFixed(1)}, shown in the tab`);
await cad.selectOption("#rf-test", "sp");

// SPICE export of the RF parts the field test found missing: the SA612's inside parts (example 31), a hyperabrupt
// varactor's law (BB910, M 0.963 > ngspice's 0.9 limit) and, with Board lines on, the routed RF track as a T element
await open("31-");
const mx = await cad.evaluate(() => TubeCAD.spiceNetlist());
check(/^B\S*_ma \S+ \S+ I=/m.test(mx) && /^Q\S*_q \S+ \S+ \S+ /m.test(mx), "the SPICE export writes the SA612's Gilbert cell and oscillator transistor (its pins were left open)");
cad.once("dialog", d => d.accept().catch(() => {}));
await cad.evaluate(t => TubeCAD.openText(t, "vco.json"), readFileSync(new URL("../fixtures/rf/vco-bb910.json", import.meta.url), "utf8"));
const vc = await cad.evaluate(() => TubeCAD.spiceNetlist());
check(/^C\S+_J \S+ \S+ C='.*pow\(1-V\([^)]*\)\/0\.7, 0\.963\)/m.test(vc) && !/CJO=8\.9e-11 M=0/.test(vc), "the SPICE export writes the BB910's junction law (M 0.963) as a behavioural capacitor, not a fixed CJO");
cad.once("dialog", d => d.accept().catch(() => {}));
await cad.evaluate(t => TubeCAD.openText(t, "wilkinson.json"), readFileSync(new URL("../fixtures/rf/wilkinson-1ghz.json", import.meta.url), "utf8"));
const tl = await cad.evaluate(() => { const S = TubeCAD.state; S.rf.opts.boardLines = true; S.rf.boardLines = null; const t = TubeCAD.spiceNetlist(); S.rf.opts.boardLines = false; S.rf.boardLines = null; return t; });
check((tl.match(/^Tboard_\S+ \S+ 0 \S+ 0 Z0=70\.7\d* TD=2\.5\d*e-10$/gm) || []).length === 2, "with Board lines on, the SPICE export writes the Wilkinson's two routed 70.7 Ω quarter-wave arms as T lines");
