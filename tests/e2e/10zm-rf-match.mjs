// RF design R2: the Smith chart, the matching designer (L-networks, E24 values, the path on the chart, the
// parts placed on the sheet) on a 200 Ω ‖ 10 pF load, and the S-parameter block from a Touchstone file
// (the sample 3 dB pad, then a 6 dB pad opened from a .s2p).
import { readFileSync } from "node:fs";
import { cad, check } from "./harness.mjs";

await cad.bringToFront();
const open = async name => cad.evaluate(([t, n]) => TubeCAD.openText(t, n), [readFileSync(new URL("../fixtures/rf/" + name, import.meta.url), "utf8"), name]);
const run = async () => { await cad.click("#btn-rf-run"); await cad.waitForFunction(() => !TubeCAD.state.rf.job && (TubeCAD.state.rf.res || TubeCAD.state.rf.error), null, { timeout: 60000 }); };
const setIn = async (id, v) => { await cad.fill(id, String(v)); await cad.dispatchEvent(id, "change"); };

await open("match-200.json");
await cad.evaluate(() => TubeCAD.toggleBom(true));
await cad.click("#btn-analyze"); await cad.click("#btn-rf"); await cad.keyboard.press("Escape");
await setIn("#rf-from", "10M"); await setIn("#rf-to", "200M"); await setIn("#rf-points", 101);
await cad.selectOption("#rf-scale", "log");
await run();
await cad.evaluate(() => { TubeCAD.state.rf.marker = 100e6; TubeCAD.rf.render(); });
await cad.selectOption("#rf-view", "smith");
const sm = await cad.evaluate(() => ({ svg: !!document.querySelector("#rf-pane .rf-smith"), traces: document.querySelectorAll("#rf-pane .rf-smith polyline").length, mk: document.querySelectorAll("#rf-pane .rf-smith .rf-mk").length }));
check(sm.svg && sm.traces === 1 && sm.mk === 1, `Show → Smith chart draws S11 and the marker on the impedance grid (${JSON.stringify(sm)})`);
const md = await cad.evaluate(() => { const d = TubeCAD.rf.matchData(); return { n: d.sols.length, rl: d.sols.map(s => s.rl), zl: d.zl, parts: d.sols.map(s => s.parts.map(p => p.at + p.kind).join("+")) }; });
check(md.n === 2 && md.rl.every(v => v > 15), `two L-networks match ${md.zl.map(v => v.toFixed(1)).join(" ")} Ω to 50 Ω with E24 parts (${md.parts.join(", ")}; return loss ${md.rl.map(v => v.toFixed(1)).join(", ")} dB)`);
// exact values: a perfect match
await cad.click('#rf-pane [data-rf-m="e24"]');
const ex = await cad.evaluate(() => TubeCAD.rf.matchData().sols.map(s => s.rl));
check(ex.every(v => v > 60), `with exact values the match is perfect (return loss ${ex.map(v => (isFinite(v) ? v.toFixed(0) : "∞")).join(", ")} dB)`);
await cad.click('#rf-pane [data-rf-m="e24"]');
await cad.click('#rf-pane [data-rf-show="0"]');
check(await cad.evaluate(() => !!document.querySelector("#rf-pane .rf-smith .rf-match") && document.querySelector("#rf-pane tr.sel") !== null), "Show draws the network's path on the Smith chart and marks its row");
// Place: the parts on the sheet, wired as a ladder, selected
const before = await cad.evaluate(() => TubeCAD.state.comps.length);
const want = await cad.evaluate(() => TubeCAD.rf.matchData().sols[0].parts.map(p => ({ t: p.kind === "L" ? "inductor" : "capacitor", v: p.std })));
await cad.click('#rf-pane [data-rf-place="0"]');
const placed = await cad.evaluate(() => { const S = TubeCAD.state, sel = S.comps.filter(c => S.sel.comps.has(c.id)); return { n: S.comps.length, sel: sel.map(c => ({ t: c.type, v: c.type === "inductor" ? c.params.l : c.type === "capacitor" ? c.params.c : null })), wires: S.sel.wires.size }; });
check(placed.n === before + want.length + 1 && want.every(w => placed.sel.some(s => s.t === w.t && Math.abs(s.v / w.v - 1) < 1e-9)) && placed.sel.some(s => s.t === "ground") && placed.wires >= 3,
  `Place puts the ${want.map(w => w.t).join(" and ")} on the sheet with a ground, wired and selected (${placed.sel.length} parts, ${placed.wires} wires)`);
check(/Matching network placed.*wire its left end/.test(await cad.textContent("#status-sim")), "the status line says what to wire");

// S-parameter block: the sample 3 dB pad between two ports
await open("spblock.json");
await cad.selectOption("#rf-view", "db");
await run();
const s21 = await cad.evaluate(() => { TubeCAD.state.rf.marker = 100e6; return TubeCAD.rf.markerData().s[1][0].db; });
check(Math.abs(s21 + 3) < 0.01, `the S-parameter block's sample is a 3 dB pad (|S21| ${s21.toFixed(3)} dB)`);
const nf = await cad.evaluate(() => TubeCAD.rf.markerData().nf);
check(Math.abs(nf - 3) < 0.05, `its noise is that of its loss: NF ${nf.toFixed(3)} dB`);
// open a 6 dB pad from a .s2p through the inspector
await cad.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(k => k.type === "spblock"); S.sel.comps.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector(); });
const g = Math.pow(10, -6 / 20).toFixed(6);
await cad.setInputFiles("#touchstone-file", { name: "pad6.s2p", mimeType: "text/plain", buffer: Buffer.from(`# GHZ S MA R 50\n0.001 0 0 ${g} 0 ${g} 0 0 0\n10 0 0 ${g} 0 ${g} 0 0 0\n`) });
await cad.waitForFunction(() => TubeCAD.state.comps.find(k => k.type === "spblock").params.file === "pad6.s2p", null, { timeout: 5000 });
await run();
const s21b = await cad.evaluate(() => TubeCAD.rf.markerData().s[1][0].db);
check(Math.abs(s21b + 6) < 0.01, `Open .sNp… loads pad6.s2p: |S21| ${s21b.toFixed(3)} dB`);
const sp = await cad.evaluate(() => TubeCAD.spiceNetlist())
check(/S-parameter block \(pad6\.s2p\), not written/.test(sp) && /R\w+_open1 \S+ 0 1e9/.test(sp), "the SPICE export notes the block and leaves its ports open");
await cad.evaluate(() => TubeCAD.toggleBom(false));
