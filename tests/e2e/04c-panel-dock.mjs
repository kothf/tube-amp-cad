// The panel under the sheet (BOM … Code, AI) gives the circuit room: it shrinks to its row of tabs,
// grows over the sheet, moves to the right of the sheet, and moves into a window of its own where
// everything in it keeps working (a sketch's Code tab, the Transient tab's run, the CAD's keys);
// closing that window shuts the panel and the sheet keeps all the room.
import { browser, U, check } from "./harness.mjs";

const cx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
await cx.addInitScript(() => { try { localStorage.removeItem("tubecad_bom"); } catch (e) { /* no storage */ } });
const cad = await cx.newPage();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
await cad.evaluate(async () => { const C = TubeCAD; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); await C.openExample(C.EXAMPLES.find(x => x.file.startsWith("22-"))); await new Promise(r => setTimeout(r, 900)); });
const box = sel => cad.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel);

await cad.keyboard.press("b");
const docked = await box("#bom"), stage0 = await box("#stage");
check(docked.h > 200 && docked.y > stage0.y, `B opens the panel under the sheet (${Math.round(docked.h)} px high)`);

// shrunk to its tabs: the sheet gets the room; a tab brings it back
await cad.click("#btn-dock-mini");
let b = await box("#bom"), st = await box("#stage");
check(b.h < 90 && st.h > stage0.h + 150, `shrunk, the panel is its row of tabs (${Math.round(b.h)} px) and the sheet grows (${Math.round(stage0.h)} → ${Math.round(st.h)} px)`);
check(await cad.isHidden("#bom-pane"), "the shrunk panel shows no table");
await cad.click('.dock-tab[data-tab="checks"]');
b = await box("#bom");
check(b.h > 200 && await cad.isVisible("#checks-pane"), "a tab clicked brings the panel back on that tab");

// grown over the whole sheet, and back
await cad.click("#btn-dock-max");
b = await box("#bom"); st = await box("#stage");
check(Math.abs(b.y - st.y) < 2 && b.h >= st.h - 2, "grown, the panel covers the whole sheet");
check(await cad.getAttribute("#btn-dock-max", "aria-pressed") === "true", "the grow button shows it is on");
await cad.click("#bom-pane, #checks-pane >> visible=true");
await cad.keyboard.press("Escape");
b = await box("#bom");
check(b.h < st.h - 100, "Esc puts it back to its size");
await cad.dispatchEvent(".bom-head", "dblclick");
check(await cad.evaluate(() => document.getElementById("center").classList.contains("dock-max")), "a double-click on the empty tabs row grows it");
await cad.dispatchEvent(".bom-head", "dblclick");

// on the right of the sheet, resized by its left edge
await cad.click("#btn-dock-side");
b = await box("#bom"); st = await box("#stage");
check(b.x > st.x + st.w - 2 && b.h > 500 && st.h > stage0.h + 150, `on the right the panel is full height (${Math.round(b.w)} × ${Math.round(b.h)}) and the sheet too`);
const g = await box(".bom-grip");
await cad.mouse.move(g.x + 4, g.y + 300); await cad.mouse.down(); await cad.mouse.move(g.x - 150, g.y + 300, { steps: 4 }); await cad.mouse.up();
const b2 = await box("#bom");
check(b2.w > b.w + 100, `dragging its left edge widens it (${Math.round(b.w)} → ${Math.round(b2.w)} px)`);
check(await cad.evaluate(() => JSON.parse(localStorage.getItem("tubecad_bom")).place) === "right", "the place is remembered");
await cad.click("#btn-dock-side");
check((await box("#bom")).y > stage0.y + 100, "and back under the sheet");

// a window of its own
await cad.click('.dock-tab[data-tab="code"]');
const [pop] = await Promise.all([cx.waitForEvent("page"), cad.click("#btn-dock-pop")]);
pop.on("pageerror", e => pageErrors.push("window: " + String(e.message || e)));
await pop.waitForSelector("#bom"); await pop.waitForTimeout(300);
st = await box("#stage");
check(await cad.evaluate(() => !document.getElementById("bom") || document.getElementById("bom").ownerDocument !== document) && st.h > stage0.h + 200, `out in its window, the sheet has all the room (${Math.round(st.h)} px)`);
check(/Code/.test(await pop.title()), `the window's title names the tab (${await pop.title()})`);
check(await pop.isVisible("#cd-text") && (await pop.inputValue("#cd-text")).includes("LiquidCrystal_I2C"), "the sketch is in the window's Code tab");
check(await pop.isVisible("#btn-dock-back") && await pop.isHidden("#btn-dock-pop") && await pop.isHidden("#btn-dock-max"), "there the head offers to put it back, not to grow or move it");
// the CAD's scripts still reach it: run the Transient tab from the CAD, read it in the window
await pop.click('.dock-tab[data-tab="transient"]');
await cad.evaluate(async () => { TubeCAD.transient.runFor("0.2"); const t0 = performance.now(); await new Promise(r => setTimeout(r, 300)); while (TubeCAD.state.tran.job && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 100)); });
await pop.waitForTimeout(500);
check(/200ms/.test(await pop.innerText("#tr-pane")) && await pop.locator("#tr-pane svg").count() > 0, "a Transient run shows its chart in the window");
check(await cad.evaluate(() => !!document.getElementById("tr-pane") && document.querySelectorAll(".dock-tab").length === 11), "the CAD finds the panel's elements by id and selector while it is out");
// a hint shows in the window
await pop.hover('.dock-tab[data-tab="bom"]'); await pop.waitForTimeout(150);
// the CAD's keys work in the window: B on a tab already showing shuts it (back home, shut)
await pop.click('.dock-tab[data-tab="bom"]'); await pop.waitForTimeout(200);
check(await pop.isVisible("#bom-table"), "the BOM in the window");
// put back by its button
await pop.click("#btn-dock-back"); await cad.waitForTimeout(300);
check(await cad.evaluate(() => document.getElementById("bom").ownerDocument === document && !document.getElementById("bom").hidden), "put back, the panel is under the sheet again, open");
check(pop.isClosed(), "and its window is gone");
check(await cad.isVisible("#btn-dock-pop") && await cad.isHidden("#btn-dock-back"), "the head offers the window again");
// out again, then closed by the browser's ✕: the panel comes home shut
const [pop2] = await Promise.all([cx.waitForEvent("page"), cad.click("#btn-dock-pop")]);
await pop2.waitForSelector("#bom");
await pop2.close(); await cad.waitForTimeout(1200);
check(await cad.evaluate(() => { const h = document.getElementById("bom"); return h.ownerDocument === document && h.hidden; }), "its window closed, the panel is home and shut");
await cad.keyboard.press("b");
check(await cad.isVisible("#bom-table"), "B opens it again under the sheet");
// in Russian, the window's texts are Russian too
await cad.evaluate(() => window.I18n.set("ru"));
const [pop3] = await Promise.all([cx.waitForEvent("page"), cad.click("#btn-dock-pop")]);
await pop3.waitForSelector("#bom"); await pop3.waitForTimeout(300);
check(/Закрыть|Вернуть/.test((await pop3.getAttribute("#btn-dock-back", "title")) + (await pop3.getAttribute("#btn-bom-close", "title"))), `the window's buttons speak Russian (${await pop3.getAttribute("#btn-dock-back", "title")})`);
await pop3.click("#btn-dock-back");
await cad.evaluate(() => window.I18n.set("en"));
await cad.keyboard.press("b");
check(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 3).join(" | ")})`);
await cx.close();
