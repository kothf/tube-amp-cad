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

  // values no part can have: named, and nothing is simulated until they are put right
  const val = copy(), rs = val.comps.filter(c => c.type === "resistor"); rs[0].params.r = "abc"; rs[1].params.r = -100; rs[2].params.r = "4.7k";
  await open(val);
  const v = await cad.evaluate(async id => { await TubeCAD.runSim(); const S = TubeCAD.state; return { err: S.sim.error || "", res: !!S.sim.result, checks: TubeCAD.circuitIssues().join(" "), k: S.comps.find(c => c.id === id).params.r }; }, rs[2].id);
  check(v.err.includes(`${rs[0].label}: Resistance “abc” is not a number`) && v.err.includes(`${rs[1].label}: Resistance cannot be negative`) && !v.res, `a value that is no number and a negative resistance are named with their parts (${v.err})`);
  check(v.checks.includes("“abc” is not a number") && v.checks.includes("cannot be negative"), "Checks names them too");
  check(v.k === 4700, `a number written as text is read as the number (${v.k})`);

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
  const lost = (await open(bad)).st;
  check(/its board is damaged\. Left out: the footprint of .+; 1 track; 1 via; 2 holes; 1 text; the board's size/.test(lost), `opening it says what was left out of the board (${lost})`);
  const bd = await ctx.newPage(); bd.on("pageerror", e => errors.push(`damaged board: ${e.message}`));
  const cadId = await cad.evaluate(() => TubeCAD.cadId || "");
  await bd.goto(U("board.html") + (cadId ? `?cad=${encodeURIComponent(cadId)}` : ""));
  await bd.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 15000 });
  const s = await bd.evaluate(() => { const B = BoardApp.state.board; return { parts: Object.values(B.parts).every(p => Number.isFinite(p.x)), w: B.outline.w, h: B.outline.h, holes: B.holes.length, clr: B.rules.clearance > 0, files: Object.keys(BoardApp.fabFiles()).length }; });
  check(s.parts && s.w > 0 && s.w <= 2000 && s.h > 0 && s.holes === 0 && s.clr && s.files > 3, `a damaged board opens without what cannot be read, and its fabrication files still come out (${JSON.stringify(s)})`);
  const note = await bd.evaluate(() => (BoardApp.state.drc || []).filter(d => d.kind === "damaged").map(d => d.msg).join());
  check(/Left out: .*1 track/.test(note), `the board's rule check lists it too (${note})`);
  // Board setup: a size no board has
  await bd.evaluate(() => BoardApp.openSetup()); await bd.fill('#setup-modal [data-o="w"]', "1e9"); await bd.click("#setup-apply");
  check(await bd.isVisible("#setup-modal") && await bd.evaluate(() => document.querySelector('#setup-modal [data-o="w"]').classList.contains("invalid")), "Board setup refuses a board a million metres wide, the field marked");
  await bd.keyboard.press("Escape"); await bd.close();

  // share links that lost their text; a KiCad project with nothing in it
  for (const h of ["#c=", "#c=%00%ff", "#c=abc"]) {
    const pg = await ctx.newPage(); pg.on("pageerror", e => errors.push(`link ${h}: ${e.message}`));
    await pg.goto(U("circuit_sandbox.html") + h); await pg.waitForFunction(() => window.TubeCAD, null, { timeout: 15000 });
    const said = await pg.waitForFunction(() => /shared link.*(damaged|cut short)/.test(document.getElementById("status-sim").textContent), null, { timeout: 5000 }).then(() => true, () => false);
    check(said, `a share link cut to ${h} says that it is damaged`); await pg.close();
  }
  const kicad = await cad.evaluate(async () => { const asked = []; window.confirm = t => { asked.push(t); return false; }; const n = TubeCAD.state.comps.length; await TubeCAD.openKicad([new File(['(kicad_sch (version 20230121) (generator eeschema) (paper "A4") (lib_symbols))'], "bare.kicad_sch")]); window.confirm = () => true; return { asked, same: TubeCAD.state.comps.length === n }; });
  check(kicad.asked.length === 1 && /bare is empty: it has no parts/.test(kicad.asked[0]) && kicad.same, `an empty KiCad schematic is said to be empty before it opens (${kicad.asked[0]})`);

  // the browser's storage refuses the circuit: said once
  const warned = await cad.evaluate(async () => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new DOMException("full", "QuotaExceededError"); }; TubeCAD.commit(); await new Promise(q => setTimeout(q, 700)); const t = document.getElementById("status-sim").textContent; Storage.prototype.setItem = o; TubeCAD.commit(); return t; });
  check(/storage is full or blocked/.test(warned), `a full browser storage is said, not swallowed (${warned})`);

  await cad.evaluate(async () => { const C = TubeCAD; await C.openExample(C.EXAMPLES.find(e => e.file.startsWith("01-"))); await C.runSim(); });
}
