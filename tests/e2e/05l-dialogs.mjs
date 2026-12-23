// Dialogs hold the keyboard: named for screen readers, focus inside, the sheet and the board behind them
// untouched; and the inspector's number fields refuse what is no number
import { cad, check, ctx, errors, U } from "./harness.mjs";

{
  await cad.bringToFront();
  const sheet = () => cad.evaluate(() => TubeCAD.state.comps.map(c => c.type + c.rot).join());
  await cad.evaluate(async () => { window.confirm = () => true; const C = TubeCAD; await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("01-"))); await C.runSim(); });
  for (const id of ["btn-print", "menu-settings", "btn-spice", "btn-revisions", "menu-help-keys", "menu-ai-settings"]) {
    await cad.evaluate(() => { const S = TubeCAD.state; S.sel.comps.clear(); S.sel.comps.add(S.comps.find(c => c.type === "resistor").id); TubeCAD.updateInspector(); document.activeElement.blur(); });
    const before = await sheet();
    await cad.evaluate(i => document.getElementById(i).click(), id); await cad.waitForTimeout(200);
    const d = await cad.evaluate(() => { const m = [...document.querySelectorAll(".modal")].find(x => !x.hidden); if (!m) return null; const r = m.matches('[role="dialog"]') ? m : m.querySelector('[role="dialog"]'); const l = r && (r.getAttribute("aria-label") || (document.getElementById(r.getAttribute("aria-labelledby")) || {}).textContent); return { name: (l || "").trim(), inside: m.contains(document.activeElement) }; });
    const typing = await cad.evaluate(() => /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (!typing) for (const k of ["r", "Delete", "Control+z"]) await cad.keyboard.press(k);
    const same = before === await sheet();
    await cad.keyboard.press("Escape"); await cad.waitForTimeout(60);
    const left = await cad.evaluate(() => [...document.querySelectorAll(".modal")].filter(x => !x.hidden).length);
    check(d && d.name && d.inside && same && left === 0, `${id}: a dialog named “${d && d.name}”, focus in it, keys leave the circuit alone, Escape closes it`);
  }

  // the inspector: 4k7 is 4.7 k; what is no number is refused and the old value stays
  const rid = await cad.evaluate(() => { const c = TubeCAD.state.comps.find(x => x.type === "resistor"), S = TubeCAD.state; S.sel.comps.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector(); return c.id; });
  await cad.waitForTimeout(150);
  const field = cad.locator("#inspector .field, #inspector .row, #inspector label").filter({ hasText: /^Resistance/ }).locator("input").first();
  const type = async v => { await field.fill(v); await field.press("Enter"); await cad.waitForTimeout(80); return cad.evaluate(i => TubeCAD.state.comps.find(c => c.id === i).params, rid); };
  check((await type("4k7")).r === 4700, "4k7 typed in a value field is 4.7 kΩ");
  const kept = (await type("1/0")).r, st = await cad.textContent("#status-sim");
  check(kept === 4700 && /not a value for this field/.test(st), `1/0 is refused with a reason and the old value stays (${kept}; ${st.slice(0, 60)})`);

  // the board's windows the same (the PCB maker's and the router's once took no Escape)
  const bd = await ctx.newPage(); bd.on("pageerror", e => errors.push(`dialogs board: ${e.message}`));
  await bd.goto(U("board.html")); await bd.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 15000 });
  await bd.waitForFunction(() => Object.keys(BoardApp.state.board.parts).length > 2, null, { timeout: 5000 }); await bd.waitForTimeout(400);   // the CAD's board is in
  for (const open of ["openMaker", "#btn-router", "openRules"]) {
    await bd.evaluate(() => { const S = BoardApp.state; S.sel = { kind: "part", key: Object.keys(S.board.parts)[0] }; document.activeElement.blur(); });
    await bd.evaluate(o => (o[0] === "#" ? document.querySelector(o).click() : BoardApp[o]()), open); await bd.waitForTimeout(150);
    const J = () => bd.evaluate(() => JSON.stringify(BoardApp.state.board)), a = await J();   // (the maker window notes its choice in the board as it opens)
    const up = await bd.evaluate(() => [...document.querySelectorAll(".modal")].filter(m => !m.hidden).length);
    await bd.evaluate(() => { if (/INPUT|SELECT/.test(document.activeElement.tagName)) document.activeElement.blur(); });
    await bd.keyboard.press("r"); await bd.keyboard.press("Delete");
    const same = a === await J(); await bd.keyboard.press("Escape"); await bd.waitForTimeout(60);
    const left = await bd.evaluate(() => [...document.querySelectorAll(".modal")].filter(m => !m.hidden).length);
    check(up === 1 && same && left === 0, `Board, ${open}: keys leave the board alone, Escape closes the window (${up} open, ${same ? "untouched" : "CHANGED"}, ${left} left)`);
  }
  await bd.close();
}
