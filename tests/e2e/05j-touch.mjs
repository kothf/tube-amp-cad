// Fingers on the schematic (cad-touch.js): one drags the view or the part under it, two pinch to zoom,
// a tap selects and reads, a long press opens the part's menu
import { browser, check, U } from "./harness.mjs";

if (browser.browserType().name() === "chromium") {
  const tc = await browser.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  await tc.addInitScript(() => { localStorage.setItem("tubecad_tabs", "0"); localStorage.setItem("tubecad_start", "0"); });
  const p = await tc.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message)); p.on("dialog", d => d.accept());
  await p.goto(U("circuit_sandbox.html")); await p.waitForFunction(() => window.TubeCAD);
  await p.evaluate(async () => { const C = TubeCAD; await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("14-"))); await C.runSim(); });
  await p.waitForTimeout(500);
  const cdp = await tc.newCDPSession(p);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const view = () => p.evaluate(() => ({ ...TubeCAD.state.view }));
  const box = await p.locator("#cad").boundingBox();
  check(await p.evaluate(() => getComputedStyle(document.getElementById("cad")).touchAction) === "none", "the sheet takes the fingers itself (touch-action none): the page does not scroll or zoom under it");

  // one finger on empty sheet pans
  const ex = box.x + 20, ey = box.y + box.height - 20, v0 = await view();
  await touch("touchStart", [[ex, ey]]); for (let i = 1; i <= 5; i++) await touch("touchMove", [[ex + 20 * i, ey - 10 * i]]); await touch("touchEnd", []);
  const v1 = await view();
  check(Math.round(v1.ox - v0.ox) === 100 && Math.round(v1.oy - v0.oy) === -50 && v1.scale === v0.scale, `one finger on empty sheet moves the view with it (${Math.round(v1.ox - v0.ox)}, ${Math.round(v1.oy - v0.oy)} px)`);

  // two fingers pinch
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await touch("touchStart", [[cx - 50, cy], [cx + 50, cy]]); for (let i = 1; i <= 5; i++) await touch("touchMove", [[cx - 50 - 10 * i, cy], [cx + 50 + 10 * i, cy]]); await touch("touchEnd", []);
  const v2 = await view();
  check(Math.abs(v2.scale / v1.scale - 2) < 0.02, `two fingers spread from 100 to 200 px zoom in 2× (${(v2.scale / v1.scale).toFixed(2)}×)`);

  // a tap on a tube selects it
  const at = () => p.evaluate(() => { const C = TubeCAD, k = C.state.comps.find(c => c.type === "tube"), v = C.state.view, r = document.getElementById("cad").parentElement.getBoundingClientRect(); return { id: k.id, xy: [r.left + k.x * v.scale + v.ox, r.top + k.y * v.scale + v.oy], pos: [k.x, k.y] }; });
  const t = await at();
  await touch("touchStart", [t.xy]); await touch("touchEnd", []);
  check(await p.evaluate(id => TubeCAD.state.sel.comps.has(id) && TubeCAD.state.sel.comps.size === 1, t.id), "a tap on a part selects it");

  // a finger on the part drags it
  await touch("touchStart", [t.xy]); for (let i = 1; i <= 5; i++) await touch("touchMove", [[t.xy[0] + 12 * i, t.xy[1]]]); await touch("touchEnd", []);
  const moved = (await at()).pos;
  check(moved[0] > t.pos[0] && moved[1] === t.pos[1], `a finger on a part drags it (${t.pos} → ${moved})`);
  await p.evaluate(() => TubeCAD.undo());

  // a tap on a wire reads it in the status bar
  // the longest horizontal wire whose middle is on the sheet in view (not under the legend or a panel)
  const wireAt = () => p.evaluate(() => {
    const C = TubeCAD, v = C.state.view, cv = document.getElementById("cad"), r = cv.parentElement.getBoundingClientRect();
    const at = w => [r.left + (w.x1 + w.x2) / 2 * v.scale + v.ox, r.top + w.y1 * v.scale + v.oy];
    const w = C.state.wires.filter(w => w.y1 === w.y2 && document.elementFromPoint(...at(w)) === cv).sort((a, b) => Math.abs(b.x2 - b.x1) - Math.abs(a.x2 - a.x1))[0];
    return at(w);
  });
  let w = await wireAt();
  await touch("touchStart", [w]); await touch("touchEnd", []);
  const hover = await p.evaluate(() => document.getElementById("status-hover").textContent);
  check(/V/.test(hover) && await p.evaluate(() => TubeCAD.state.sel.wires.size === 1), `a tap on a wire selects it and reads its node in the status bar (${hover.slice(0, 60)})`);

  // a long press opens the part's menu; the next touch closes it
  const t2 = await at();
  await touch("touchStart", [t2.xy]); await p.waitForTimeout(700); await touch("touchEnd", []);
  const menu = await p.evaluate(() => { const m = document.querySelector(".menu-list.ctx"); return m ? m.innerText : ""; });
  check(/Rotate/.test(menu), `a long press opens the part's menu (${menu.split("\n").slice(0, 3).join(" | ")})`);
  await touch("touchStart", [[ex, ey]]); await touch("touchEnd", []);
  check(await p.evaluate(() => !document.querySelector(".menu-list.ctx")), "a touch elsewhere on the sheet closes it");

  // a double tap is a double click: on a wire it puts a net label there
  w = await wireAt();
  const n0 = await p.evaluate(() => TubeCAD.state.comps.filter(c => c.type === "netlabel").length + (TubeCAD.state.placing ? 100 : 0));
  await touch("touchStart", [w]); await touch("touchEnd", []); await p.waitForTimeout(80);
  await touch("touchStart", [w]); await touch("touchEnd", []); await p.waitForTimeout(200);
  const n1 = await p.evaluate(() => TubeCAD.state.comps.filter(c => c.type === "netlabel").length + (TubeCAD.state.placing ? 100 : 0) + (document.querySelector("input:focus") ? 1000 : 0));
  check(n1 !== n0, `a double tap on a wire acts as a double click: the net label starts (${n0} → ${n1})`);
  check(errs.length === 0, `no page errors with touch (${errs.slice(0, 2).join(" | ")})`);
  await tc.close();
}
