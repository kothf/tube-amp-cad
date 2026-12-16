// A board belongs to one CAD tab and one circuit: two CAD tabs open at once keep their own boards,
// a board save still on its way when another circuit opens is dropped, a board window brought up
// by another CAD tab takes that tab's circuit, and browser storage keeps a circuit with its own board
import { U, browser, check, errors } from "./harness.mjs";

const A = "13-2a3-single-ended-1627sea.json", B = "14-el84-push-pull-ultralinear-1608.json";
const refs = b => (b ? Object.values(b.parts || {}).map(p => p.ref).sort().join(",") : "");
const sigOf = async (page, f) => refs(JSON.parse(await page.evaluate(async f => (await fetch("examples/" + f)).text(), f)).board);
const openFile = (p, f) => p.evaluate(async f => { const t = await (await fetch("examples/" + f)).text(); return TubeCAD.openText(t, f, null); }, f);
const cadBoard = p => p.evaluate(() => { const b = TubeCAD.state.board; return b ? Object.values(b.parts || {}).map(x => x.ref).sort().join(",") : ""; });
const boardIn = fr => fr.evaluate(() => { const b = BoardApp.state.board; return b ? Object.values(b.parts || {}).map(x => x.ref).sort().join(",") : ""; });
async function cadPage(c, name) {
  const p = await c.newPage();
  p.on("pageerror", e => errors.push(`${name}: ${e.message}`));
  p.on("dialog", d => d.accept());
  await p.goto(U("circuit_sandbox.html")); await p.waitForFunction(() => window.TubeCAD && ToolWindows.tabs);
  return p;
}
async function showBoard(p) {
  await p.click('#win-tabs .wt-tab[data-file="board.html"]');
  await p.waitForFunction(() => { const f = document.getElementById("board-tab"); return f && f.contentWindow.BoardApp && f.contentWindow.BoardApp.state.model; }, null, { timeout: 15000 });
  await p.waitForTimeout(400);
  return p.frames().find(f => /board\.html/.test(f.url()));
}

{
  const c = await browser.newContext({ viewport: { width: 1400, height: 860 }, tabs: true });
  const p1 = await cadPage(c, "pairing cad 1");
  const sa = await sigOf(p1, A), sb = await sigOf(p1, B);
  await openFile(p1, A);
  const f1 = await showBoard(p1);
  await p1.click('#win-tabs .wt-tab[data-file="circuit_sandbox.html"]');
  const p2 = await cadPage(c, "pairing cad 2");
  const ids = await Promise.all([p1, p2].map(p => p.evaluate(() => ToolWindows.cadId)));
  await openFile(p2, B);
  const f2 = await showBoard(p2);
  await p1.waitForTimeout(500);
  const r1 = { b1: await boardIn(f1), c1: await cadBoard(p1), b2: await boardIn(f2), c2: await cadBoard(p2) };
  check(ids[0] && ids[1] && ids[0] !== ids[1] && r1.b1 === sa && r1.c1 === sa && r1.b2 === sb && r1.c2 === sb,
    `two CAD tabs keep their own boards: tab 1 shows ${A.slice(0, 2)}'s board, tab 2 ${B.slice(0, 2)}'s (ids ${ids.join("/")}, ${JSON.stringify({ b1: r1.b1 === sa, c1: r1.c1 === sa, b2: r1.b2 === sb, c2: r1.c2 === sb })})`);

  // the 3D view open while another circuit is opened: it shows the new circuit's board at once
  await p1.click('#win-tabs .wt-tab[data-file="board.html"]');
  await f1.evaluate(() => { BoardApp.open3D(); const v = BoardApp.viewer(); const set = v.setScene.bind(v); window.__scenes = []; v.setScene = (solids, ...r) => { window.__scenes.push([...new Set(solids.map(x => x.ref).filter(Boolean))].sort().join(",")); return set(solids, ...r); }; });
  const v3a = await f1.evaluate(() => !!BoardApp.viewer());
  await openFile(p1, B);
  await f1.waitForFunction(() => window.__scenes.length > 0, null, { timeout: 5000 }).catch(() => {});
  await p1.waitForTimeout(300);
  const v3 = await f1.evaluate(() => ({ open: !document.getElementById("view3d").hidden, last: window.__scenes[window.__scenes.length - 1] || "", parts: Object.values(BoardApp.state.board.parts).map(x => x.ref) }));
  check(v3a && v3.open && v3.last && v3.parts.every(r => v3.last.split(",").includes(r)) && v3.last.split(",").includes("R12"),
    `the 3D view open in the board shows the newly opened circuit's board (${v3.last.slice(0, 60)})`);
  await f1.evaluate(() => BoardApp.close3D());
  await p1.click('#win-tabs .wt-tab[data-file="circuit_sandbox.html"]');
  await openFile(p1, A); await p1.waitForTimeout(400);

  // a save of the board of the circuit before, still on its way when the next circuit opened: dropped
  await openFile(p1, A); await p1.waitForTimeout(400);
  const late = await f1.evaluate(() => { const S = BoardApp.state; return { type: "BOARD_SAVE", id: "late", cad: S.cadId, gen: S.gen, doc: JSON.parse(JSON.stringify(S.board)) }; });
  await openFile(p1, B);
  await p1.evaluate(m => new BroadcastChannel("tube_cad_v2").postMessage(m), late);
  await p1.waitForTimeout(300);
  const c1 = await cadBoard(p1);
  // a save for the circuit on the sheet is kept
  const now = await f1.evaluate(() => { const S = BoardApp.state; return { type: "BOARD_SAVE", id: "now", cad: S.cadId, gen: S.gen, doc: JSON.parse(JSON.stringify(S.board)) }; });
  now.doc.parts[Object.keys(now.doc.parts)[0]].x += 1.27;
  await p1.evaluate(m => new BroadcastChannel("tube_cad_v2").postMessage(m), now);
  await p1.waitForTimeout(300);
  const moved = await p1.evaluate(k => TubeCAD.state.board.parts[k].x, Object.keys(now.doc.parts)[0]);
  check(c1 === sb && await boardIn(f1) === sb && Math.abs(moved - now.doc.parts[Object.keys(now.doc.parts)[0]].x) < 1e-9,
    `a late board save of the circuit before is dropped, the open circuit keeps its own board; a save for it is kept (${c1 === sb}, ${moved})`);

  // a circuit opened while the board routes: the board takes it once the routing has stopped
  await f1.evaluate(() => { BoardApp.router.busy = true; });
  await openFile(p1, A); await p1.waitForTimeout(400);
  const during = await boardIn(f1), stopAsked = await f1.evaluate(() => BoardApp.router.stop);
  await f1.evaluate(() => { BoardApp.router.busy = false; BoardApp.router.stop = false; });
  await p1.waitForTimeout(600);
  const after = await boardIn(f1);
  check(during === sb && stopAsked && after === sa && await cadBoard(p1) === sa,
    `a circuit opened while the board routes stops the routing, and its board comes once it has stopped (${during === sb}, ${stopAsked}, ${after === sa})`);

  // browser storage: the circuit and the board stored last are the same tab's, so a reload pairs them
  await p2.evaluate(() => TubeCAD.commit()); await p2.waitForTimeout(100);
  await p1.evaluate(() => TubeCAD.commit()); await p1.waitForTimeout(100);
  const stored = await p1.evaluate(() => { const b = JSON.parse(localStorage.getItem("tubecad_board_v1")); return { refs: Object.values(b.parts).map(x => x.ref).sort().join(","), a: localStorage.getItem("tubecad_board_owner"), c: localStorage.getItem("tubecad_circuit_owner") }; });
  // File ▾ → Close project: the circuit and its board close together, the start screen comes up
  await p1.click('#win-tabs .wt-tab[data-file="board.html"]'); await p1.waitForTimeout(200);
  await f1.evaluate(() => BoardApp.open3D());
  await p1.evaluate(() => TubeCAD.closeProject());
  await p1.waitForTimeout(500);
  const closed = await p1.evaluate(() => ({ comps: TubeCAD.state.comps.map(c => c.type).join(), wires: TubeCAD.state.wires.length, board: TubeCAD.state.board, tab: ToolWindows.tabs.active(), start: !document.getElementById("start-modal").hidden, item: !!document.getElementById("btn-close-project") }));
  const bClosed = await f1.evaluate(() => ({ parts: Object.keys(BoardApp.state.board.parts).length, v3: !document.getElementById("view3d").hidden }));
  check(closed.item && closed.comps === "frame" && !closed.wires && closed.board === null && closed.tab === "circuit_sandbox.html" && closed.start && bClosed.parts === 0 && !bClosed.v3,
    `File ▾ → Close project empties the sheet and the board, closes the 3D view, goes back to the Schematic tab and shows the start screen (${JSON.stringify(closed)} ${JSON.stringify(bClosed)})`);
  await p1.evaluate(() => { document.getElementById("start-modal").hidden = true; });
  const other = await boardIn(f2);
  check(other === sb, `closing the project in one CAD tab leaves the other tab's board as it is (${other === sb})`);
  await openFile(p1, A); await p1.waitForTimeout(300);
  await p1.evaluate(() => TubeCAD.commit()); await p1.waitForTimeout(100);

  const p3 = await cadPage(c, "pairing cad 3");
  const restored = await cadBoard(p3);
  check(stored.refs === sa && stored.a === stored.c && restored === sa,
    `browser storage keeps the circuit edited last with its own board, also when another CAD tab stored its board after (${stored.refs === sa}, ${stored.a}, ${restored === sa})`);
  await c.close();
}

{
  // window tabs off: board windows of their own
  const c = await browser.newContext({ viewport: { width: 1400, height: 860 } });
  const p1 = await c.newPage(), p2 = await c.newPage();
  for (const [p, n] of [[p1, "w1"], [p2, "w2"]]) { p.on("pageerror", e => errors.push(`pairing ${n}: ${e.message}`)); p.on("dialog", d => d.accept()); await p.goto(U("circuit_sandbox.html")); await p.waitForFunction(() => window.TubeCAD); }
  const sa = await sigOf(p1, A), sb = await sigOf(p1, B);
  await openFile(p1, A); await openFile(p2, B);
  const [bw] = await Promise.all([c.waitForEvent("page"), p1.evaluate(() => { ToolWindows.open("board.html"); })]);
  bw.on("pageerror", e => errors.push(`pairing board window: ${e.message}`));
  await bw.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 15000 }); await bw.waitForTimeout(400);
  const first = await boardIn(bw), url1 = bw.url();
  // tab 2 (a tab of its own, not opened by tab 1) opens a board window of its own, on its circuit
  const [bw2] = await Promise.all([c.waitForEvent("page"), p2.evaluate(() => { ToolWindows.open("board.html"); })]);
  bw2.on("pageerror", e => errors.push(`pairing board window 2: ${e.message}`));
  await bw2.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 15000 }); await bw2.waitForTimeout(400);
  const second = await boardIn(bw2), firstNow = await boardIn(bw);
  check(first === sa && /[?&]cad=/.test(url1) && second === sb && firstNow === sa && await cadBoard(p1) === sa && await cadBoard(p2) === sb,
    `with window tabs off each CAD tab has its own board window on its own circuit (${first === sa}, ${second === sb}, ${firstNow === sa})`);
  // a board window that another CAD tab brings up (BOARD_LINK, as when the window's name finds it) takes that tab's circuit
  const cad2 = await p2.evaluate(() => ToolWindows.cadId);
  await p2.evaluate(cad => new BroadcastChannel("tube_cad_v2").postMessage({ type: "BOARD_LINK", cad, target: "tube_board" }), cad2);
  await bw.waitForFunction(sb => Object.values(BoardApp.state.board.parts).map(x => x.ref).sort().join(",") === sb, sb, { timeout: 5000 }).catch(() => {});
  const linked = await boardIn(bw);
  // tab 1 edits its circuit: that window, now tab 2's, does not follow it
  await p1.evaluate(() => TubeCAD.commit()); await p1.waitForTimeout(600);
  const still = await boardIn(bw);
  check(linked === sb && still === sb && await bw.evaluate(() => BoardApp.state.cadId) === cad2 && /cad=/.test(bw.url()) && bw.url().includes(cad2) && await cadBoard(p1) === sa,
    `a board window brought up by another CAD tab takes that tab's circuit and no longer follows the first tab (${linked === sb}, ${still === sb})`);
  // Close project with tabs off: the board windows of that CAD tab close too (both are tab 2's now)
  const gone = Promise.all([bw, bw2].map(w => w.waitForEvent("close", { timeout: 5000 }).then(() => true).catch(() => false)));
  await p2.evaluate(() => TubeCAD.closeProject());
  check((await gone).every(Boolean) && await p2.evaluate(() => TubeCAD.state.board === null) && await cadBoard(p1) === sa,
    "with window tabs off, Close project closes the CAD tab's own board windows and leaves the other tab's circuit and board");
  await c.close();
}
