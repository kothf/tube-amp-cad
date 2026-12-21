// Find on the schematic (Ctrl+F): parts by designator, value and model, net names, on every sheet;
// Enter steps through the matches, each selected and brought on screen; Esc closes
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(async () => { window.confirm = () => true; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); await TubeCAD.openExample(TubeCAD.EXAMPLES.find(e => e.file.startsWith("07-"))); });
  await cad.waitForTimeout(800);
  await cad.mouse.click(700, 450);
  await cad.keyboard.press("Control+f");
  const st = () => cad.evaluate(() => { const S = TubeCAD.state, sel = [...S.sel.comps].map(id => S.comps.find(c => c.id === id)), c = sel[0];
    let on = false; if (c) { const cv = document.getElementById("cad"), x = c.x * S.view.scale + S.view.ox, y = c.y * S.view.scale + S.view.oy; on = x > 0 && y > 0 && x < cv.clientWidth && y < cv.clientHeight; }
    return { open: !document.getElementById("find-bar").hidden, focus: document.activeElement.id, count: document.getElementById("find-count").textContent, sel: sel.map(c => c.label).join(), on, sheet: document.getElementById("sheet-nav").value }; });
  let s = await st();
  check(s.open && s.focus === "find-input", "Ctrl+F opens the find bar with the focus in it");
  await cad.keyboard.type("6P14");
  s = await st();
  const first = s;
  check(s.count === "1 / 2" && /^VL\d$/.test(s.sel) && s.on, `a tube model finds both 6P14P and selects the first on screen (${s.count}, ${s.sel})`);
  await cad.keyboard.press("Enter"); s = await st();
  check(s.count === "2 / 2" && s.sel !== first.sel && s.on, `Enter goes to the next (${s.sel})`);
  await cad.keyboard.press("Shift+Enter"); s = await st();
  check(s.count === "1 / 2" && s.sel === first.sel, "Shift+Enter goes back");
  await cad.fill("#find-input", "+325V"); s = await st();
  check(/^1 \/ [2-9]$/.test(s.count), `a sheet connector's net name is found (${s.count})`);
  // a part on the last sheet: its sheet comes on screen
  const last = await cad.evaluate(() => { const S = TubeCAD.state, fs = S.comps.filter(c => c.type === "frame"); const f = fs.sort((a, b) => b.y - a.y || b.x - a.x)[0]; const fb = { x1: f.x, y1: f.y };
    const c = S.comps.filter(c => /^R\d+$/.test(c.label || "")).sort((a, b) => (b.y - a.y) || (b.x - a.x))[0]; return c.label; });
  await cad.fill("#find-input", last); s = await st();
  check(s.sel === last && s.on, `a designator on another sheet is selected and shown (${last}, sheet ${s.sheet})`);
  await cad.fill("#find-input", "zzqx"); s = await st();
  check(s.count === "no match", "text nothing has says no match");
  await cad.fill("#find-input", "R5"); await cad.keyboard.press("Escape"); s = await st();
  check(!s.open && s.sel === "R5", "Esc closes the bar and keeps the part selected");
  // Edit menu
  await cad.click("#btn-edit"); await cad.click("#menu-find"); s = await st();
  check(s.open, "Edit ▾ → Find… opens it");
  await cad.keyboard.press("Escape");
}
