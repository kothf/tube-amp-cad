// Damaged, hand-edited and hostile files: refused with a reason, or opened without what cannot be read;
// the circuit on the sheet is never lost, and text from a file never runs as HTML
import { cad, check, ctx, errors, U } from "./harness.mjs";

{
  await cad.bringToFront();
  await cad.evaluate(async () => { window.confirm = () => true; const C = TubeCAD; await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("01-"))); await C.runSim(); });
  const open = d => cad.evaluate(async t => { TubeCAD.openText(t, "damaged.json"); await new Promise(q => setTimeout(q, 60)); return { n: TubeCAD.state.comps.length, wires: TubeCAD.state.wires.length, ids: new Set(TubeCAD.state.comps.map(c => c.id)).size, st: document.getElementById("status-sim").textContent }; }, typeof d === "string" ? d : JSON.stringify(d));
  const src = JSON.parse(await cad.evaluate(() => TubeCAD.circuitJSON())), copy = () => JSON.parse(JSON.stringify(src)), n = src.comps.length;

  const nullWire = copy(); nullWire.wires.push(null);
  const proto = copy(); proto.comps[0].type = "constructor";
  const noPlace = copy(); delete noPlace.comps[0].x;
  await cad.waitForTimeout(500);
  for (const [what, d] of [["a wire that is null", nullWire], ["a part of no known type", proto], ["a part without a place", noPlace], ["half a file", JSON.stringify(src).slice(0, 400)]]) {
    const r = await open(d);
    check(r.n === n && /Could not open|damaged/.test(r.st), `a file with ${what} is refused with a reason and the circuit stays (${r.st})`);
  }
  const noId = copy(); delete noId.comps[0].id; noId.comps[2].id = noId.comps[1].id;
  const got = await open(noId);
  check(got.n === n && got.ids === n, `parts without an id, or with one used twice, get ids of their own (${got.ids} ids for ${got.n} parts)`);

  // names from a file are text
  const evil = copy(), r1 = evil.comps.find(c => c.type === "resistor"), r2 = evil.comps.filter(c => c.type === "resistor")[1];
  r1.label = r2.label = '<img src=x onerror="window.__ran=1">';
  await open(evil);
  await cad.evaluate(id => { const S = TubeCAD.state; S.sel.comps.clear(); S.sel.comps.add(id); TubeCAD.updateInspector(); document.getElementById("btn-checks").click(); }, r1.id);
  await cad.waitForTimeout(200);
  const ran = await cad.evaluate(() => ({ ran: window.__ran, img: document.querySelectorAll('img[src="x"]').length, checks: TubeCAD.circuitIssues().join(" ") }));
  check(!ran.ran && ran.img === 0, "a part's name with HTML in it is shown as text in the inspector and in Checks, and runs nothing");
  check(/Designators used by more than one part/.test(ran.checks), "Checks names a designator that two parts carry");
  check(await cad.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.includes("script-src-attr 'none'")), "the page forbids handlers written into HTML");

  // a board with parts, tracks, holes and rules that are no such thing
  const bad = copy(); bad.board = bad.board || {}; const b = bad.board, first = Object.keys(b.parts)[0];
  b.parts[first] = { ...b.parts[first], x: "left" }; b.tracks.push({ layer: "F.Cu", w: 1, pts: [[1, 1], null] }); b.holes = [null, { x: 5 }]; b.vias = [null]; b.texts = [{ x: 1, y: 1 }]; b.outline = { w: 1e9, h: -4, r: "x" }; b.rules = { clearance: null };
  await open(bad);
  const bd = await ctx.newPage(); bd.on("pageerror", e => errors.push(`damaged board: ${e.message}`));
  const cadId = await cad.evaluate(() => TubeCAD.cadId || "");
  await bd.goto(U("board.html") + (cadId ? `?cad=${encodeURIComponent(cadId)}` : ""));
  await bd.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 15000 });
  const s = await bd.evaluate(() => { const B = BoardApp.state.board; return { parts: Object.values(B.parts).every(p => Number.isFinite(p.x)), w: B.outline.w, h: B.outline.h, holes: B.holes.length, clr: B.rules.clearance > 0, files: Object.keys(BoardApp.fabFiles()).length }; });
  check(s.parts && s.w > 0 && s.w <= 2000 && s.h > 0 && s.holes === 0 && s.clr && s.files > 3, `a damaged board opens without what cannot be read, and its fabrication files still come out (${JSON.stringify(s)})`);
  // Board setup: a size no board has
  await bd.evaluate(() => BoardApp.openSetup()); await bd.fill('#setup-modal [data-o="w"]', "1e9"); await bd.click("#setup-apply");
  check(await bd.isVisible("#setup-modal") && await bd.evaluate(() => document.querySelector('#setup-modal [data-o="w"]').classList.contains("invalid")), "Board setup refuses a board a million metres wide, the field marked");
  await bd.keyboard.press("Escape"); await bd.close();

  // the browser's storage refuses the circuit: said once
  const warned = await cad.evaluate(async () => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); }; TubeCAD.commit(); await new Promise(q => setTimeout(q, 700)); const t = document.getElementById("status-sim").textContent; Storage.prototype.setItem = o; TubeCAD.commit(); return t; });
  check(/storage is full or blocked/.test(warned), `a full browser storage is said, not swallowed (${warned})`);

  await cad.evaluate(async () => { const C = TubeCAD; await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("01-"))); await C.runSim(); });
}
