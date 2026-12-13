/* What each picture of the manual shows. A scene opens the app, does what a person would and saves
   stills or moving pictures through media.mjs. Run: node tests/help/media.mjs [scene …] (see run.mjs). */
import { CURSOR, openApp, closeApp, still, anim, badge, unbadge, ring, around, rect, example, settle, toScreen, pinAt, partAt, frameParts } from "./media.mjs";

const R = (pg, en, ru) => (pg.lang === "ru" ? ru : en);
/** Zooms so the whole circuit fills the sheet view (the frame and title block left out). */
const fitAll = (pg, fill = 0.86) => pg.evaluate(fill => { const S = TubeCAD.state; return S.comps.filter(c => c.type !== "frame" && c.type !== "note").map(c => c.label).filter(Boolean); }, fill).then(l => frameParts(pg, l, fill));
const mid = r => [r.x + r.width / 2, r.y + r.height / 2];

/** An empty sheet at 150 %, the view's origin in the middle. */
async function blank(pg, scale = 1.5) {
  await pg.evaluate(scale => { const S = TubeCAD.state; S.comps = []; S.wires = []; TubeCAD.commit(); const r = document.getElementById("cad").getBoundingClientRect(); S.view = { scale, ox: r.width / 2, oy: r.height / 2 }; TubeCAD.redraw(); }, scale);
  await pg.waitForTimeout(300);
}
/** Clicks a palette part found by typing `q` in the parts search, then the sheet at sheet point (x, y). */
async function placeFromPalette(pg, rec, q, x, y, hold = 4) {
  await rec.press("#pal-search", 2);
  await pg.fill("#pal-search", ""); await rec.type(q, 1);
  await pg.waitForTimeout(250); await rec.frame(2);
  await rec.press(".pal-item:visible", 3);
  const [sx, sy] = await toScreen(pg, x, y);
  await rec.click(sx, sy, hold);
}
const cadClip = { x: 0, y: 0, width: 1160, height: 720 };

export const SCENES = {
  // ---- 1. the CAD window ------------------------------------------------------------------
  async "cad-screen"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "13-");
    await fitAll(pg);
    await badge(pg, [["#btn-file", 1, "c", 0, 30], ["#palette", 2, "r", 2, 300], ["#stage", 3, "c", 0, -150], ["#inspector", 4, "c", 0, -40], ["footer", 5, "c", 0, 0]]);
    await pg.waitForTimeout(200);
    await still(pg, "cad-screen");
    await closeApp(pg);
  },
  // ---- 2. first amplifier -------------------------------------------------------------------
  async "qs-place"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await blank(pg);
    await anim(pg, "qs-place", cadClip, async rec => {
      await rec.frame(4);
      await placeFromPalette(pg, rec, "12AX7", -60, -20, 6);
      await placeFromPalette(pg, rec, R(pg, "Resistor", "Резистор"), 140, -120, 8);
      await rec.key("Escape", 2);
    }, { poster: -1 });
    await closeApp(pg);
  },
  async "start-gallery"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang, start: true });
    await pg.evaluate(() => TubeCAD.openStart()); await pg.waitForTimeout(1500);
    await still(pg, "start-gallery");
    await closeApp(pg);
  },
  async toolbar(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang, width: 1600 });
    await example(pg, "03-");
    const c = await around(pg, ["header"], 0);
    await badge(pg, [["#btn-doc-sch", 1, "b", 14, 10], ["#btn-file", 2, "b", 0, 10], ["#btn-undo", 3, "b", 14, 10], ["#btn-tool-select", 4, "b", 0, 10], ["#btn-zoom-out", 5, "b", 0, 10], ["#btn-sim", 6, "b", 0, 10], ["#btn-analyze", 7, "b", 0, 10], ["#btn-help", 8, "b", -14, 10]]);
    await still(pg, "toolbar", { x: 0, y: 0, width: 1600, height: Math.round(c.height + 26) });
    await closeApp(pg);
  },
  async menus(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang, width: 1700 });
    await example(pg, "03-");
    for (const [btn, menu, name] of [["#btn-file", "#file-menu", "menu-file"], ["#btn-view", "#view-menu", "menu-view"], ["#btn-edit", "#edit-menu", "menu-edit"], ["#btn-analyze", "#analyze-menu", "menu-analyze"], ["#btn-ai", "#ai-menu", "menu-ai"], ["#btn-help", "#help-menu", "menu-help"]]) {
      await pg.click(btn); await pg.waitForTimeout(300);
      await still(pg, name, await around(pg, [btn, menu + " > .menu-list"], 10));
      await pg.keyboard.press("Escape"); await pg.waitForTimeout(200);
    }
    await closeApp(pg);
  },
  async "palette-preview"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "03-");
    await pg.fill("#pal-search", "EL84"); await pg.waitForTimeout(400);
    await pg.hover(".pal-item:visible:has-text(\"EL84\")"); await pg.waitForTimeout(500);
    await still(pg, "palette-preview", await around(pg, ["#palette"], 0));
    await closeApp(pg);
  },
  async "inspector-tube"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "03-");
    await frameParts(pg, ["VL1", "R1", "R2", "R3", "C1", "G1"], 0.7);
    const vl = await partAt(pg, "VL1");
    await anim(pg, "inspector-tube", { x: 380, y: 44, width: 1060, height: 830 }, async rec => {
      await rec.frame(4);
      await rec.click(vl[0], vl[1], 10);
      const lab = pg.locator("#inspector .has-hint").nth(3);
      const r = await lab.boundingBox();
      if (r) { await rec.move(r.x + 20, r.y + r.height / 2); await pg.waitForTimeout(700); await rec.frame(16); }
    }, { w: 1200 });
    await closeApp(pg);
  },
  async "wire-draw"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await blank(pg, 1.8);
    await pg.click("#pal-search"); await pg.fill("#pal-search", "12AX7"); await pg.waitForTimeout(300); await pg.click(".pal-item:visible");
    let [x, y] = await toScreen(pg, 40, 0); await pg.mouse.click(x, y);
    await pg.fill("#pal-search", R(pg, "Resistor", "Резистор")); await pg.waitForTimeout(300); await pg.click(".pal-item:visible");
    [x, y] = await toScreen(pg, -140, -100); await pg.mouse.click(x, y); await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
    const a = await pinAt(pg, "R1", "2"), g = await pinAt(pg, "VL1", "G");
    await anim(pg, "wire-draw", { x: 240, y: 44, width: 920, height: 640 }, async rec => {
      await rec.frame(3);
      await rec.press("#btn-tool-wire", 3);
      await rec.click(a[0], a[1], 3);
      await rec.move(a[0] + 40, g[1], 10); await rec.frame(3);
      await rec.click(g[0], g[1], 8);
      await rec.key("Escape", 6);
    });
    await closeApp(pg);
  },
  async "place-edit"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await blank(pg, 1.8);
    await anim(pg, "place-edit", { x: 0, y: 44, width: 1160, height: 640 }, async rec => {
      await rec.frame(3);
      await placeFromPalette(pg, rec, R(pg, "Capacitor", "Конденсатор"), -100, -40, 3);
      await rec.key("Escape", 3);
      const c = await partAt(pg, "C1");
      await rec.click(c[0], c[1], 4);
      await rec.key("Space", 5); await rec.key("Space", 5);
      await rec.move(c[0], c[1], 3);
      await rec.drag(c[0] + 160, c[1] + 60, 14);
      await rec.frame(6);
    });
    await closeApp(pg);
  },
  async "dock-panel"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "14-");
    await anim(pg, "dock-panel", null, async rec => {
      await rec.frame(3);
      await rec.key("b", 8, 600);
      await rec.press('.dock-tab[data-tab="checks"]', 8);
      await rec.press("#btn-dock-max", 8);
      await rec.press("#btn-dock-max", 6);
      await rec.press("#btn-dock-side", 10);
    }, { w: 1200 });
    await closeApp(pg);
  },
  async probe(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "03-");
    await fitAll(pg, 0.8);
    const pts = [];
    for (const [l, p] of [["VL1", "A"], ["VL1", "K"], ["VL1", "G"]]) { const q = await pinAt(pg, l, p); if (q) pts.push(q); }
    await anim(pg, "probe", { x: 240, y: 44, width: 920, height: 680 }, async rec => {
      await rec.frame(3);
      await rec.key("p", 3);
      for (const q of pts) { await rec.move(q[0] + 2, q[1] + 2, 10); await pg.waitForTimeout(400); await rec.frame(10); }
      await rec.key("Escape", 3);
    });
    await closeApp(pg);
  },
  async checks(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "13-");
    // a plate resistor far too small: the tube is driven past its ratings
    await pg.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(c => c.label === "R5"); c.params.r = 75; TubeCAD.commit(); });
    await settle(pg, 1200);
    await pg.keyboard.press("b"); await pg.waitForTimeout(300);
    await pg.click('.dock-tab[data-tab="checks"]'); await pg.waitForTimeout(600);
    await fitAll(pg, 0.9); await pg.waitForTimeout(300);
    await still(pg, "checks");
    await closeApp(pg);
  },
  // ---- 6. analyses in the panel under the sheet ---------------------------------------------
  async "an-tolerance"(lang) { await analysis(lang, "an-tolerance", "14-", "tolerance", "#btn-tol-run", 180000); },
  async "an-power"(lang) { await analysis(lang, "an-power", "14-", "power", "#btn-pw-run", 60000); },
  async "an-noise"(lang) { await analysis(lang, "an-noise", "14-", "noise", "#btn-nz-run", 30000); },
  async "an-sweep"(lang) { await analysis(lang, "an-sweep", "03-", "sweep", "#btn-sw-run", 40000); },
  async "an-transient"(lang) { await analysis(lang, "an-transient", "08-", "transient", "#btn-tr-run", 40000); },
  async "an-listen"(lang) { await analysis(lang, "an-listen", "15-", "listen", "#btn-ls-run", 120000); },
  async "an-code"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "26-");
    await pg.evaluate(() => { const U = TubeCAD.state.comps.find(c => c.type === "mcu"); if (U) TubeCAD.mcu().open(U); }); await pg.waitForTimeout(800);
    await pg.click("#btn-cd-run").catch(() => {}); await pg.waitForTimeout(6000);
    await fitAll(pg, 0.5); await pg.waitForTimeout(300);
    await still(pg, "an-code");
    await closeApp(pg);
  },
  // ---- 10. instruments --------------------------------------------------------------------
  async "inst-scope"(lang) { await instrument(lang, "inst-scope", "oscilloscope.html", "14-"); },
  async "inst-spectrum"(lang) { await instrument(lang, "inst-spectrum", "spectrum_analyzer.html", "14-"); },
  async "inst-bode"(lang) { await instrument(lang, "inst-bode", "bode.html", "14-", 6000); },
  async "inst-tracer"(lang) { await instrument(lang, "inst-tracer", "index.html", "14-"); },
  // ---- 11. the board ----------------------------------------------------------------------
  async "board-screen"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await badge(bd, [[[300, 46], 1], [[205, 104], 2], [[690, 165], 3], [[1215, 62], 4], [[1230, 664], 5]]);
    await still(bd, "board-screen");
    await closeApp(pg);
  },
  async "board-drag"(lang) {
    const { pg, bd } = await board(lang, "13-");
    const a = await boardPart(bd, "R4");
    await anim(bd, "board-drag", { x: 220, y: 44, width: 920, height: 680 }, async rec => {
      await rec.frame(3);
      await rec.move(a[0], a[1]);
      await rec.drag(a[0] + 50, a[1] - 110, 14); await rec.frame(6);
      await rec.key("Space", 6); await rec.key("Control+z", 2); await rec.key("Control+z", 6);
    });
    await closeApp(pg);
  },
  async "board-autoroute"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await bd.evaluate(() => BoardApp.unroute()); await bd.waitForTimeout(800);
    await anim(bd, "board-autoroute", { x: 220, y: 0, width: 1220, height: 900 }, async rec => {
      await rec.frame(8);
      await rec.press("#btn-autoroute", 2);
      await rec.wait(9000, 250);
      await rec.frame(10);
    }, { w: 1100, fps: 6 });
    await closeApp(pg);
  },
  async "board-design"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await anim(bd, "board-design", null, async rec => {
      await rec.frame(6);
      await rec.press("#btn-route", 3);
      await rec.press("#btn-rearrange", 2);
      await rec.wait(30000, 400);
      await rec.frame(10);
    }, { w: 1100, fps: 5 });
    await closeApp(pg);
  },
  async "board-rules"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await bd.evaluate(() => BoardApp.openRules()); await bd.waitForTimeout(800);
    await still(bd, "board-rules");
    await closeApp(pg);
  },
  async "board-thermal"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await bd.click("#btn-view"); await bd.waitForTimeout(200); await bd.click("#btn-thermal2d"); await bd.waitForTimeout(6000); await bd.keyboard.press("Escape"); await bd.mouse.click(700, 880); await bd.waitForTimeout(400);
    await still(bd, "board-thermal");
    await closeApp(pg);
  },
  async "board-3d"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await bd.click("#btn-view"); await bd.waitForTimeout(200); await bd.click("#btn-3d"); await bd.waitForTimeout(6000);
    await still(bd, "board-3d");
    const g = await rect(bd, "#gl3d"), c = mid(g);
    await anim(bd, "board-3d-orbit", { x: Math.round(g.x), y: Math.round(g.y) - 40, width: Math.round(g.width), height: Math.round(g.height) + 40 }, async rec => {
      await rec.frame(4);
      await rec.move(c[0], c[1]);
      await rec.drag(c[0] + 260, c[1] - 40, 30); await rec.frame(4);
      await rec.drag(c[0] - 60, c[1] + 60, 24); await rec.frame(6);
    }, { w: 1100 });
    const th = bd.locator("button:visible", { hasText: /^\s*(Thermal|Тепло)/ }).first();
    if (await th.count()) { await th.click(); await bd.waitForTimeout(8000); await still(bd, "board-3d-thermal"); }
    await closeApp(pg);
  },
  async "board-export"(lang) {
    const { pg, bd } = await board(lang, "13-");
    const b = bd.locator("button", { hasText: /^(Export|Экспорт)/ }).first();
    await b.click(); await bd.waitForTimeout(400);
    const m = await bd.evaluate(() => { const l = [...document.querySelectorAll(".menu-list")].find(e => e.offsetParent); return l && JSON.stringify(l.getBoundingClientRect()); });
    const r = JSON.parse(m), bb = await b.boundingBox();
    await still(bd, "board-export", { x: Math.round(Math.min(r.x, bb.x) - 10), y: 0, width: Math.round(Math.max(r.right, bb.x + bb.width) - Math.min(r.x, bb.x) + 20), height: Math.round(r.bottom + 10) });
    await closeApp(pg);
  },

  // ---- dialogs and windows ------------------------------------------------------------------
  async dialogs(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "13-");
    for (const [btn, item, name] of [["#btn-view", "#menu-settings", "dlg-settings"], ["#btn-ai", "#menu-ai-settings", "dlg-ai-settings"], ["#btn-ai", "#menu-ai-design", "dlg-ai-design"],
      ["#btn-file", "#btn-export", "dlg-export"], ["#btn-file", "#btn-print", "dlg-print"], ["#btn-file", "#btn-new", "dlg-new"], ["#btn-file", "#btn-vaults", "dlg-vaults"], ["#btn-help", "#menu-help-keys", "dlg-keys"], ["#btn-file", "#btn-share", "dlg-share"]]) {
      await pg.click(btn); await pg.waitForTimeout(200); await pg.click(item); await pg.waitForTimeout(1500);
      const box = await modalBox(pg);
      if (box) await still(pg, name, box); else console.log(`  ${name}: no dialog`);
      await pg.keyboard.press("Escape"); await pg.waitForTimeout(300);
      await pg.evaluate(() => document.querySelectorAll(".modal").forEach(m => { m.hidden = true; }));
    }
    await closeApp(pg);
  },
  async "add-part"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await blank(pg);
    await pg.locator("#palette button", { hasText: /Add part|Добавить деталь/ }).first().click(); await pg.waitForTimeout(800);
    await anim(pg, "add-part", { x: 150, y: 110, width: 1140, height: 640 }, async rec => {
      await rec.frame(4);
      await rec.type("TL072CP", 1); await rec.frame(3);
      await rec.key("Enter", 1, 100);
      await rec.wait(6000, 300);
      await rec.frame(10);
      await rec.frame(8);
    }, { fps: 6 });
    await closeApp(pg);
  },
  async "parts-library"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await blank(pg);
    await pg.locator("#palette button", { hasText: /Parts library|Библиотека деталей/ }).first().click(); await pg.waitForTimeout(1500);
    await still(pg, "parts-library", await modalBox(pg));
    await closeApp(pg);
  },
  async "window-tabs"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang, tabs: true });
    await example(pg, "14-");
    await pg.evaluate(() => ToolWindows.open("oscilloscope.html")); await pg.waitForTimeout(3000);
    await pg.evaluate(() => ToolWindows.open("bode.html")); await pg.waitForTimeout(3000);
    await pg.evaluate(() => ToolWindows.open("board.html")); await pg.waitForTimeout(5000);
    await anim(pg, "window-tabs", null, async rec => {
      await rec.frame(6);
      const n = (await pg.$$(".wt-tab .wt-lbl")).length;
      for (const t of [0, 2, 3, 1]) {
        if (t >= n) continue;
        const b = (await pg.$$(".wt-tab .wt-lbl"))[t]; const r = b && await b.boundingBox(); if (!r) continue;
        await rec.click(r.x + r.width / 2, r.y + r.height / 2, 10, { wait: 900 });
      }
    }, { w: 1200, fps: 6 });
    await closeApp(pg);
  },
  async animate(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "13-");
    await fitAll(pg, 0.9);
    await pg.click("#btn-anim"); await pg.waitForTimeout(800);
    await anim(pg, "animate", { x: 240, y: 44, width: 920, height: 680 }, async rec => { await rec.wait(6000, 125); }, { fps: 8 });
    await closeApp(pg);
  },
  async language(lang) {
    if (lang !== "en") return;
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "13-");
    await anim(pg, "language", { x: 0, y: 0, width: 1440, height: 420 }, async rec => {
      await rec.frame(6);
      await rec.press("#btn-lang", 14, { wait: 800 });
      await rec.press("#btn-lang", 10, { wait: 800 });
    }, { w: 1200, fps: 6 });
    await closeApp(pg);
  },
  async "scope-markers"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "14-");
    const [w] = await Promise.all([pg.context().waitForEvent("page"), pg.evaluate(() => ToolWindows.open("oscilloscope.html"))]);
    await w.setViewportSize({ width: 1440, height: 900 }); await w.waitForTimeout(4000); await w.evaluate(CURSOR); w.lang = lang;
    const cv = await w.evaluate(() => { const c = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0]; return JSON.stringify(c.getBoundingClientRect()); });
    const r = JSON.parse(cv);
    // the peaks of the sine: about a quarter and three quarters of a period in
    await anim(w, "scope-markers", { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) + 40 }, async rec => {
      await rec.frame(4);
      await rec.click(r.x + r.width * 0.21, r.y + r.height * 0.18, 8);
      await rec.click(r.x + r.width * 0.71, r.y + r.height * 0.18, 16);
    }, { w: 1000 });
    const pw = w.locator("button", { hasText: /^(Power-on|Включение)/ }).first();
    if (await pw.count()) { await pw.click(); await w.waitForTimeout(800); await w.click("#btn-run"); await w.waitForTimeout(2500); await w.waitForFunction(() => !/■|Stop|Стоп/.test(document.getElementById("btn-run").textContent), null, { timeout: 120000 }).catch(() => {}); await w.waitForTimeout(1500); await still(w, "scope-poweron"); }
    await closeApp(pg);
  },

  async "blocks"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "07-");
    await pg.click("#btn-edit"); await pg.waitForTimeout(200);
    await pg.locator("#edit-menu .menu-item", { hasText: /^(Blocks…|Блоки…)/ }).first().click(); await pg.waitForTimeout(1200);
    const box = await modalBox(pg); if (box) await still(pg, "blocks", box);
    await closeApp(pg);
  },
  async sheets(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "07-");
    await pg.evaluate(() => TubeCAD.fitView()); await pg.waitForTimeout(600);
    const bb = JSON.parse(await pg.evaluate(() => { const S = TubeCAD.state, v = S.view, r = document.getElementById("cad").getBoundingClientRect(); const fr = S.comps.filter(c => c.type === "frame"); const xs = [], ys = []; fr.forEach(c => { const b = TubeCAD.frames ? null : null; xs.push(c.x); ys.push(c.y); }); let y0 = Infinity, y1 = -Infinity; S.comps.forEach(c => { const y = r.top + c.y * v.scale + v.oy; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); return JSON.stringify({ y0, y1 }); }));
    const top = Math.max(44, Math.round(bb.y0 - 120)), bot = Math.min(870, Math.round(bb.y1 + 120));
    await still(pg, "sheets", { x: 240, y: top, width: 920, height: bot - top });
    await closeApp(pg);
  },
  async "ai-pane"(lang) {
    const pg = await openApp("circuit_sandbox.html", { lang });
    await example(pg, "13-");
    await pg.click("#btn-ai"); await pg.click("#menu-ai-chat"); await pg.waitForTimeout(1000);
    await still(pg, "ai-pane", await around(pg, ["#bom"], 2));
    await closeApp(pg);
  },
  async "board-tools"(lang) {
    const { pg, bd } = await board(lang, "13-");
    await bd.click("#btn-cons"); await bd.waitForTimeout(400);
    const m = await bd.evaluate(() => { const l = [...document.querySelectorAll(".menu-list, [role=menu]")].find(e => e.getBoundingClientRect().width > 0); return l && JSON.stringify(l.getBoundingClientRect()); });
    if (m) { const r = JSON.parse(m); await still(bd, "board-construct", { x: Math.max(0, Math.round(r.x - 60)), y: 0, width: Math.round(r.width + 120), height: Math.round(r.bottom + 10) }); }
    await bd.keyboard.press("Escape"); await bd.mouse.click(700, 880); await bd.waitForTimeout(300);
    await bd.click("#btn-cons"); await bd.waitForTimeout(200); await bd.click("#btn-sketch"); await bd.waitForTimeout(1500);
    await still(bd, "board-sketch");
    await closeApp(pg);
  },

};

/** A tab of the panel under the sheet, run (with `run` pressed) until it settles. */
async function analysis(lang, name, ex, tab, run, ms) {
  const pg = await openApp("circuit_sandbox.html", { lang });
  await example(pg, ex);
  await pg.keyboard.press("b"); await pg.waitForTimeout(300);
  await pg.click(`.dock-tab[data-tab="${tab}"]`); await pg.waitForTimeout(500);
  await pg.click("#btn-dock-max"); await pg.waitForTimeout(400);
  if (run) {
    await pg.click(run);
    const t0 = Date.now();
    await pg.waitForTimeout(1500);
    // the run button reads Run again when it is done
    await pg.waitForFunction(sel => !/Stop|Стоп/.test(document.querySelector(sel).textContent), run, { timeout: ms }).catch(() => console.log(`  ${name}: still running after ${Date.now() - t0} ms`));
    await pg.waitForTimeout(800);
  }
  await still(pg, name);
  await closeApp(pg);
}
/** An instrument's own window on example `ex`. */
async function instrument(lang, name, page, ex, wait = 4000) {
  const pg = await openApp("circuit_sandbox.html", { lang });
  await example(pg, ex);
  const [w] = await Promise.all([pg.context().waitForEvent("page"), pg.evaluate(p => ToolWindows.open(p), page)]);
  await w.setViewportSize({ width: 1440, height: 900 });
  await w.waitForLoadState("load"); await w.waitForTimeout(wait);
  w.lang = lang;
  await still(w, name);
  await closeApp(pg);
}
/** The Board window of example `ex`, 1440 × 900. */
async function board(lang, ex) {
  const pg = await openApp("circuit_sandbox.html", { lang });
  await example(pg, ex);
  const [bd] = await Promise.all([pg.context().waitForEvent("page"), pg.click("#btn-doc-board")]);
  await bd.setViewportSize({ width: 1440, height: 900 });
  await bd.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 20000 });
  await bd.waitForTimeout(1500);
  await bd.evaluate(CURSOR);
  bd.lang = lang;
  return { pg, bd };
}
/** Where a board part (by designator) is on the screen. */
const boardPart = (bd, ref) => bd.evaluate(ref => {
  const p = Object.values(BoardApp.state.board.parts).find(p => p.ref === ref), r = document.getElementById("pcb").getBoundingClientRect(), [x, y] = BoardApp.toScreen(p.x, p.y);
  return [r.left + x, r.top + y];
}, ref);

/** The box of the dialog on screen. */
async function modalBox(pg) {
  const j = await pg.evaluate(() => { const m = [...document.querySelectorAll(".modal")].find(m => !m.hidden && m.getBoundingClientRect().width > 0); if (!m) return null; const b = m.firstElementChild.getBoundingClientRect(); return JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height }); });
  if (!j) return null;
  const b = JSON.parse(j), vp = pg.viewportSize();
  const x = Math.max(0, Math.round(b.x - 12)), y = Math.max(0, Math.round(b.y - 12));
  return { x, y, width: Math.min(vp.width - x, Math.round(b.width + 24)), height: Math.min(vp.height - y, Math.round(b.height + 24)) };
}
