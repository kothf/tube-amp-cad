// Zoomed out, the voltage and current stickers grow to stay readable (Settings → Readouts zoomed out)
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(async () => {
    window.confirm = () => true; const C = TubeCAD;
    await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("14-")));
    await C.runSim(); await new Promise(q => setTimeout(q, 500));
    C.state.showVolts = true; C.state.showAmps = true; C.fitView(); C.redraw();
  });
  const rep = mode => cad.evaluate(m => { CadSettings.set("readouts", m); const r = TubeCAD.stickerReport(); return { scale: TubeCAD.state.view.scale, grow: r.grow, shown: r.shown, count: r.count, px: r.shownPx }; }, mode);
  const grow = await rep("grow"), sheet = await rep("sheet");
  check(sheet.grow === 1 && sheet.shown === sheet.count, `Sheet size: every sticker at the sheet's size (${sheet.count}, ${sheet.px.toFixed(1)} px high on screen at ${Math.round(sheet.scale * 100)} %)`);
  check(grow.grow > 1 && grow.px >= 10 && grow.shown > 0 && grow.shown <= grow.count, `Grow: zoomed out to ${Math.round(grow.scale * 100)} % the stickers are drawn ${grow.grow.toFixed(2)}× (${grow.px.toFixed(1)} px high), ${grow.shown} of ${grow.count} shown without covering each other`);
  // zoomed in they are the sheet's size again, all of them
  const near = await cad.evaluate(() => { const C = TubeCAD, v = C.state.view; v.scale = 1.5; C.redraw(); const r = C.stickerReport(); return { grow: r.grow, shown: r.shown, count: r.count }; });
  check(near.grow === 1 && near.shown === near.count, `zoomed in to 150 % every sticker shows at the sheet's size (${near.shown} of ${near.count})`);
  // the setting is kept and shown in the Settings window
  await cad.evaluate(() => CadSettings.openDialog());
  check(await cad.evaluate(() => document.getElementById("set-readouts").value) === "sheet", "Settings shows Readouts zoomed out: Sheet size");
  await cad.selectOption("#set-readouts", "grow");
  check(await cad.evaluate(() => CadSettings.get("readouts")) === "grow", "picking Grow there sets it back");
  await cad.evaluate(() => CadSettings.close());
}
