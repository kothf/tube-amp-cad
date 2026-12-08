// RF design R5: the board's routed RF track back in the simulation (RF tab → Board lines). A 100 Ω load at the end
// of a routed 50 Ω track (an RF class) seen from port 1: without the switch it is 100 Ω at every frequency; with it,
// the track is a line of its routed length, so at its quarter wave the port sees Z0²/100 = 25 Ω.
import { readFileSync } from "node:fs";
import { cad, check } from "./harness.mjs";

await cad.bringToFront();
await cad.evaluate(t => TubeCAD.openText(t, "line-load.json"), readFileSync(new URL("../fixtures/rf/line-load.json", import.meta.url), "utf8"));
// a 4-layer board (50 Ω is a 0.36 mm track over 0.21 mm prepreg), the parts placed, one bent track from the SMA to R1
const b = await cad.evaluate(() => {
  const B = BoardCore, H = BoardHs, nl = TubeCAD.boardNetlist(), board = B.newBoard();
  Object.assign(board.stackup, { layers: 4, inner: [{ type: "plane", net: "GND" }, { type: "signal" }], diel: [0.2104, 1.065, 0.2104], er: 4.4 });
  B.sync(board, nl);
  const M = B.model(board, nl), ant = M.pads.filter(p => p.netName === "ANT"), w = H.widthFor(board, "F.Cu", 50);
  const [a, c] = ant; board.tracks.push({ layer: "F.Cu", w: +w.toFixed(4), pts: [[a.x, a.y], [c.x, a.y], [c.x, c.y]] });
  board.rules = B.normaliseRules({ ...board.rules, classes: [{ name: "RF", track: w, clearance: 0.3, z0: 50, line: "microstrip" }], netClass: { ANT: "RF" } });
  TubeCAD.storeBoard(board);
  const r = H.rfLines(board, nl);
  return { pads: ant.length, lines: r.lines.map(l => ({ len: l.len, z0: l.z0, td: l.td })), skipped: r.skipped };
});
check(b.pads === 2 && b.lines.length === 1, `the routed ANT track is one line (${JSON.stringify(b)})`);
const L = b.lines[0], fq = 1 / (4 * L.td);   // a quarter wave
// (the RF tab may be open already from the test before: the menu item toggles it)
if (!(await cad.isVisible("#rf-test"))) { await cad.click("#btn-analyze"); await cad.click("#btn-rf"); await cad.keyboard.press("Escape"); }
await cad.selectOption("#rf-test", "sp");
const setIn = async (id, v) => { await cad.fill(id, String(v)); await cad.dispatchEvent(id, "change"); };
await setIn("#rf-from", (fq / 2).toExponential(4)); await setIn("#rf-to", (fq * 1.5).toExponential(4)); await setIn("#rf-points", 201);
await cad.selectOption("#rf-scale", "lin");
const zAt = async () => {
  await cad.click("#btn-rf-run"); await cad.waitForFunction(() => !TubeCAD.state.rf.job && (TubeCAD.state.rf.res || TubeCAD.state.rf.error), null, { timeout: 60000 });
  return cad.evaluate(f => { TubeCAD.state.rf.marker = f; TubeCAD.rf.render(); const m = TubeCAD.rf.markerData(); return { f: m.f, z: m.zin[0], err: TubeCAD.state.rf.error, note: (document.querySelector("#rf-pane .rf-board") || {}).textContent || "" }; }, fq);
};
if (await cad.isChecked("#rf-board")) await cad.click("#rf-board");
const off = await zAt();
check(Math.abs(off.z[0] - 100) < 0.5 && Math.abs(off.z[1]) < 0.5, `Board lines off: the port sees the 100 Ω load (${off.z.map(v => v.toFixed(2)).join(", ")} Ω)`);
await cad.click("#rf-board");
const on = await zAt();
// the exact line at the marker's frequency
const bl = 2 * Math.PI * on.f * L.td, t = Math.tan(bl), den = [50, 100 * t], num = [100, 50 * t];
const zr = 50 * (num[0] * den[0] + num[1] * den[1]) / (den[0] ** 2 + den[1] ** 2), zi = 50 * (num[1] * den[0] - num[0] * den[1]) / (den[0] ** 2 + den[1] ** 2);
check(Math.abs(on.z[0] - zr) < 0.05 * Math.abs(zr) + 0.5 && Math.abs(on.z[1] - zi) < 0.05 * Math.abs(zr) + 0.5 && Math.abs(on.z[0] - 25) < 2, `Board lines on: the quarter-wave track turns 100 Ω into about 25 Ω at ${(on.f / 1e9).toFixed(3)} GHz (${on.z.map(v => v.toFixed(2)).join(", ")} vs ${zr.toFixed(2)}, ${zi.toFixed(2)})`);
check(/Board lines: ANT \d+\.\d mm, 5\d\.\d Ω/.test(on.note), `the tab names the line it used (${on.note})`);
await cad.click("#rf-board");
