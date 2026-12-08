// Board Design
import { cad, check, ctx, errors, open } from "./harness.mjs";
import { readFile } from "node:fs/promises";

// --- Board Design ------------------------------------------------------------------
{
  // the Schematic | Board switch at the left of the toolbar opens the board
  const [bd] = await Promise.all([ctx.waitForEvent("page"), cad.click("#btn-doc-board")]);
  bd.on("pageerror", e => errors.push(`board: ${e.message}`));
  await bd.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 10000 });
  const sw = await bd.evaluate(() => [document.getElementById("btn-doc-board").getAttribute("aria-current"), document.getElementById("btn-cad").getAttribute("aria-current"), document.querySelector(".doc-switch").getBoundingClientRect().left < 80]);
  check(sw[0] === "page" && !sw[1] && sw[2] && await cad.getAttribute("#btn-doc-sch", "aria-current") === "page", "both windows carry the Schematic | Board switch at the left, the window you are in lit");
  // back and forth: each button finds the window already open, no third window
  const nPages = ctx.pages().length;
  for (let i = 0; i < 3; i++) { await bd.click("#btn-cad"); await cad.click("#btn-doc-board"); }
  await bd.waitForTimeout(200);
  check(ctx.pages().length === nPages && await bd.evaluate(() => !document.getElementById("win-note")), `Schematic and Board, back and forth three times, bring the open windows up instead of opening new ones (${ctx.pages().length} pages)`);
  // the instruments carry the same switch, neither button lit; their Board brings up the Board window
  {
    const [bp] = await Promise.all([ctx.waitForEvent("page"), cad.evaluate(() => { ToolWindows.open("bode.html"); })]);
    await bp.waitForSelector("#btn-board");
    const isw = await bp.evaluate(() => [...document.querySelectorAll(".doc-switch .btn")].map(b => b.id + (b.getAttribute("aria-current") ? "*" : "")).join(" "));
    const n = ctx.pages().length;
    await bp.click("#btn-board"); await bd.waitForTimeout(200);
    check(isw === "btn-cad btn-board" && ctx.pages().length === n, `the Bode plotter has the Schematic | Board switch (${isw}, neither lit); its Board finds the open Board window (${ctx.pages().length} pages)`);
    await bp.close();
  }
  // narrow: Text, Hole, Keep-out and Measure fold into More tools and the toolbar stays one row
  await bd.setViewportSize({ width: 1040, height: 900 }); await bd.waitForTimeout(100);
  const row = await bd.evaluate(() => { const h = document.querySelector("header"); return { h: h.getBoundingClientRect().height, more: !!document.getElementById("btn-tool-more").offsetParent, text: !!document.querySelector('header .tools > [data-tool="text"]').offsetParent}; });
  await bd.click("#btn-tool-more"); await bd.click('.tool-more .menu-item[data-tool="measure"]');
  const picked = await bd.evaluate(() => [BoardApp.state.tool, document.getElementById("btn-tool-more").classList.contains("active")]);
  await bd.keyboard.press("Escape");
  check(row.h < 50 && row.more && !row.text && picked[0] === "measure" && picked[1], `at 1040 px the Board toolbar is one row (${Math.round(row.h)} px) with More tools, which picks Measure and lights up (${picked})`);
  await bd.setViewportSize({ width: 1500, height: 900 });
  // a Board window left open from an older release is reloaded when Board brings it up
  check(/[?&]v=/.test(bd.url()), `the Board window's address carries the release stamp, so a browser cannot serve an old cached page (${bd.url().split("/").pop()})`);
  await bd.evaluate(() => { ToolWindows.version = "0.0.1"; window.__oldPage = true; });
  await cad.click("#btn-doc-board");
  await bd.waitForFunction(() => !window.__oldPage && window.BoardApp && BoardApp.state.model, null, { timeout: 10000 }).catch(() => {});
  const relV = await cad.evaluate(() => ToolWindows.version);
  check(await bd.evaluate(v => !window.__oldPage && ToolWindows.version === v && !!BoardApp.state.model, relV) && ctx.pages().length === nPages, "a Board window from an older release is reloaded (new toolbar) when Board brings it up, still one window");
  // cross-probing a net: wires of one net selected in the schematic light it up on the board, and a net highlighted on the board selects its wires
  const xpWire = await cad.evaluate(() => { const S = TubeCAD.state, T = TubeCAD.topo(), w = S.wires.find(w => T.wireNet.get(w.id) > 0); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.wires.add(w.id); TubeCAD.updateInspector(); return T.wireNet.get(w.id); });
  await bd.waitForFunction(n => BoardApp.state.netHL === n, xpWire, { timeout: 3000 }).catch(() => {});
  const xpA = await bd.evaluate(() => BoardApp.state.netHL);
  await cad.evaluate(() => { TubeCAD.state.sel.wires.clear(); TubeCAD.updateInspector(); }); await bd.waitForTimeout(200);
  const xpB = await bd.evaluate(() => BoardApp.state.netHL);
  const xpNet = await bd.evaluate(n => { const k = Object.keys(BoardApp.state.model.names).map(Number).find(x => x > 0 && x !== n); BoardApp.highlightNet(k); return k; }, xpWire);
  await cad.waitForFunction(() => TubeCAD.state.sel.wires.size > 0, null, { timeout: 3000 }).catch(() => {});
  const xpCw = await cad.evaluate(() => { const T = TubeCAD.topo(); return [...new Set([...TubeCAD.state.sel.wires].map(id => T.wireNet.get(id)))]; });
  await bd.evaluate(() => BoardApp.highlightNet(null)); await cad.evaluate(() => { TubeCAD.state.sel.wires.clear(); TubeCAD.updateInspector(); });
  check(xpA === xpWire && xpB === null && xpCw.length === 1 && xpCw[0] === xpNet, `nets cross-probe: a wire selected in the schematic highlights net ${xpWire} on the board (cleared with it); net ${xpNet} highlighted on the board selects its wires (${xpCw})`);
  const bh = await bd.evaluate(() => [document.querySelector("header").getBoundingClientRect().height, document.querySelector("header").scrollWidth <= innerWidth]);
  check(bh[0] < 50 && bh[1], `the Board toolbar fits one row (${Math.round(bh[0])} px high, nothing cut off)`);
  const m0 = await bd.evaluate(() => { const S = BoardApp.state; return { parts: S.model.parts.map(g => `${g.ref}:${g.fp.name}`), unplaced: S.drc.filter(d => d.kind === "unplaced").length, status: document.getElementById("status").textContent,
    anode: (S.model.pads.find(p => p.ref === "VL1" && p.num === "6") || {}).netName, cathode: (S.model.pads.find(p => p.ref === "VL1" && p.num === "8") || {}).netName,
    heater: ["4", "5", "9"].map(n => (S.model.pads.find(p => p.ref === "VL1" && p.num === n) || {}).netName).join(), supply: S.model.pads.filter(p => p.ref === "XH1").map(p => p.netName).join() }; });
  check(m0.heater === "HTR6.3_A,HTR6.3_A,HTR6.3_B" && m0.supply === "HTR6.3_A,HTR6.3_B", `the 12AX7's heater gets copper: pins 4 + 5 and 9 on the 6.3 V heater nets, fed from the heater supply XH1 (${m0.heater}; XH1 ${m0.supply})`);
  check(m0.parts.length === 10 && m0.parts.includes("XH1:TERM-5.08-2") && m0.parts.includes("VL1:SOCKET-B9A") && m0.parts.includes("VT1:TO-126-ECB") && m0.parts.includes("VD1:DIODE-10.16") && m0.parts.includes("HL1:LED-5MM") && m0.parts.includes("G1:TERM-5.08-2") && /Linked to CAD/.test(m0.status),
    `the Board window takes the schematic's parts with footprints (${m0.parts.join(", ")})`);
  check(m0.unplaced === 10 && m0.anode && m0.anode !== m0.cathode, `new parts wait below the board; the 12AX7's pins carry the schematic's nets (anode ${m0.anode}, cathode ${m0.cathode})`);
  await cad.waitForFunction(() => TubeCAD.state.board && Object.keys(TubeCAD.state.board.parts).length === 10, null, { timeout: 5000 }).catch(() => {});
  check(await cad.evaluate(() => !!TubeCAD.state.board && Object.keys(TubeCAD.state.board.parts).length === 10), "the CAD keeps the board with the circuit");
  // place everything, then put R1 straight above the anode pin (6), so the track drops onto it clear of the other pins
  await bd.click("#btn-arrange");
  await bd.evaluate(() => { const S = BoardApp.state; S.board.outline.h = 160; const k = r => S.model.parts.find(g => g.ref === r).key; Object.assign(S.board.parts[k("VL1")], { x: 70, y: 130, rot: 0 }); const p6 = BoardCore.footprint("SOCKET-B9A").pads[5]; Object.assign(S.board.parts[k("R1")], { x: 70 + p6.x - 5.08, y: 100, rot: 0 }); BoardApp.commit(); BoardApp.fit(); });
  await bd.waitForTimeout(150);
  const before = await bd.evaluate(() => ({ un: BoardApp.state.conn.unrouted, placed: BoardApp.state.drc.filter(d => d.kind === "unplaced").length }));
  // route R1 pad 2 to the anode (pin 6) with the mouse: X, click, click
  const cv = await bd.locator("#pcb").boundingBox(), sp = (ref, num) => bd.evaluate(([ref, num]) => { const p = BoardApp.state.model.pads.find(q => q.ref === ref && q.num === num); return BoardApp.toScreen(p.x, p.y); }, [ref, num]);
  const a = await sp("R1", "2"), b = await sp("VL1", "6");
  await bd.locator("#pcb").focus(); await bd.keyboard.press("x");
  await bd.mouse.click(cv.x + a[0], cv.y + a[1]); await bd.mouse.move(cv.x + b[0], cv.y + b[1], { steps: 4 }); await bd.mouse.click(cv.x + b[0], cv.y + b[1]);
  await bd.waitForTimeout(150);
  const after = await bd.evaluate(() => { const S = BoardApp.state, it = S.conn.items.find(x => x.kind === "track"); return { un: S.conn.unrouted, tracks: S.board.tracks.length, net: it && S.model.names[it.net], shorts: S.conn.shorts.length }; });
  // a 2 mm HV track into a 2 mm pad needs no teardrop; at 0.8 mm it gets one at each end
  // W while routing steps the width; the HUD by the pointer shows net, width, layer and length
  {
    const r0 = await sp("R1", "1"); await bd.click('[data-tool="route"]'); await bd.mouse.click(cv.x + r0[0], cv.y + r0[1]); await bd.mouse.move(cv.x + r0[0] + 40, cv.y + r0[1] + 5, { steps: 3 });
    const w0 = await bd.evaluate(() => BoardApp.state.route && BoardApp.state.route.w); await bd.keyboard.press("w");
    const w1 = await bd.evaluate(() => BoardApp.state.route && BoardApp.state.route.w), hud = await bd.evaluate(() => { const h = document.getElementById("hud"); return h.hidden ? "" : h.textContent; });
    check(w0 && w1 && w1 !== w0 && w1 >= await bd.evaluate(() => BoardApp.state.board.rules.minTrack) && hud.includes(`${w1} mm`) && /mm ·|mm$/.test(hud), `W changes the track width while routing (${w0} → ${w1} mm); the card at the pointer shows it ("${hud.split("W width")[0].trim()}")`);
    // a layer picked while the track is under way is the track's layer: before the first corner it just moves over, no via
    await bd.selectOption("#layer", "B.Cu");
    const ly = await bd.evaluate(() => [BoardApp.state.route && BoardApp.state.route.layer, BoardApp.state.board.vias.length]);
    await bd.selectOption("#layer", "F.Cu");
    check(ly[0] === "B.Cu" && ly[1] === 0 && await bd.evaluate(() => BoardApp.state.route.layer) === "F.Cu", `picking Bottom copper while routing puts the track being placed on the bottom (${ly[0]}, ${ly[1]} vias), so it is drawn blue, not in the top's red`);
    // the bend follows the pointer: off the corner along the axis, then out to a diagonal spot: straight
    // first; back to the corner and off at 45° to the same spot: the diagonal first; / sets it by hand
    const posture = async (dx, dy) => {
      await bd.mouse.move(cv.x + r0[0], cv.y + r0[1], { steps: 2 }); await bd.mouse.move(cv.x + r0[0] + dx, cv.y + r0[1] + dy, { steps: 4 });
      await bd.mouse.move(cv.x + r0[0] + 120, cv.y + r0[1] + 60, { steps: 6 });
      return bd.evaluate(() => BoardApp.state.route.flip);
    };
    const pAxis = await posture(25, 0), pDiag = await posture(18, 18);
    await bd.keyboard.press("/"); await bd.mouse.move(cv.x + r0[0] + 125, cv.y + r0[1] + 62, { steps: 2 });
    const pHand = await bd.evaluate(() => BoardApp.state.route.flip);
    check(pAxis === false && pDiag === true && pHand === false, `the bend follows the way the pointer leaves the corner, as in KiCad (along the axis: straight first ${pAxis === false}; at 45°: diagonal first ${pDiag === true}); / turns it by hand and keeps it (${pHand === false})`);
    await bd.keyboard.press("Escape"); await bd.keyboard.press("Escape"); await bd.keyboard.press("s");
  }
  const tears = await bd.evaluate(() => { const S = BoardApp.state, t = S.board.tracks[0], w0 = t.w; t.w = 2; BoardApp.analyse(); const n0 = S.fills.filter(f => f.tear).length; t.w = 0.8; BoardApp.analyse(); const n1 = S.fills.filter(f => f.tear).length; t.w = w0; BoardApp.analyse(); return [n0, n1]; });
  check(tears[1] >= 1 && tears[1] > tears[0], `teardrops join a narrow track to its pads (${tears[1]} at 0.8 mm, ${tears[0]} for the 2 mm track)`);
  // dragging the board's corner handle taller moves everything down: the teardrops go with their track while the mouse is held
  const tearAt = () => bd.evaluate(() => { const S = BoardApp.state, f = S.fills.find(x => x.tear); return f ? [S.board.outline.h, S.board.tracks[f.ti].pts[0][1], Math.min(...f.pts.map(p => p[1])), Math.min(...f.ops[0].pts.map(p => p[1]))] : null; });
  const hd = await bd.evaluate(() => { const S = BoardApp.state; S.board.tracks[0].w = 0.8; BoardApp.analyse(); return BoardApp.toScreen(S.board.outline.w, 0); });
  const t0 = await tearAt();
  await bd.mouse.move(cv.x + hd[0], cv.y + hd[1]); await bd.mouse.down(); await bd.mouse.move(cv.x + hd[0], cv.y + hd[1] - 40, { steps: 4 });
  const t1 = await tearAt(); await bd.mouse.up(); await bd.keyboard.press("Control+z");
  await bd.evaluate(() => { const S = BoardApp.state; S.board.tracks[0].w = 2; BoardApp.analyse(); });
  const dT = t0 && t1 && t1[1] - t0[1];
  check(t0 && t1 && t1[0] > t0[0] + 1 && Math.abs(t1[2] - t0[2] - dT) < 1e-3 && Math.abs(t1[3] - t0[3] - dT) < 1e-3, `while the board outline is dragged taller (${t0 && t0[0]} → ${t1 && t1[0]} mm) a teardrop moves with its track (${t0 && (t1[2] - t0[2]).toFixed(2)} vs ${dT && dT.toFixed(2)} mm), no copper left behind`);
  check(before.placed === 0 && after.tracks >= 1 && after.un === before.un - 1 && after.net === m0.anode && !after.shorts, `routing a track with the mouse joins R1 to the anode on ${after.net}: ${before.un} → ${after.un} connections to route${after.tracks ? "" : " — " + await bd.textContent("#st-msg")}`);
  await cad.waitForFunction(() => TubeCAD.state.board && TubeCAD.state.board.tracks.length >= 1, null, { timeout: 5000 }).catch(() => {});
  check(await cad.evaluate(() => TubeCAD.state.board.tracks.length >= 1 && JSON.parse(localStorage.getItem("tubecad_board_v1")).tracks.length >= 1), "the track is saved with the circuit (CAD and browser storage)");
  // a track from the anode to the grid is a short; undo takes it away
  await bd.evaluate(() => { const S = BoardApp.state, p6 = S.model.pads.find(p => p.ref === "VL1" && p.num === "6"), p7 = S.model.pads.find(p => p.ref === "VL1" && p.num === "7"); S.board.tracks.push({ layer: "B.Cu", w: 1, pts: [[p6.x, p6.y], [p7.x, p7.y]] }); BoardApp.commit(); });
  const shortTxt = await bd.textContent("#drc");
  await bd.keyboard.press("Control+z"); await bd.waitForTimeout(100);
  check(/Short between/.test(shortTxt) && await bd.evaluate(() => BoardApp.state.conn.shorts.length === 0 && BoardApp.state.board.tracks.length === 1), "a track joining two nets is reported as a short; Ctrl+Z removes it");
  // the board survives a reload of its window (it comes back from the CAD)
  await bd.waitForTimeout(500);
  await bd.reload(); await bd.waitForFunction(() => window.BoardApp && BoardApp.state.model, null, { timeout: 10000 });
  check(await bd.evaluate(() => BoardApp.state.board.tracks.length === 1 && BoardApp.state.drc.filter(d => d.kind === "unplaced").length === 0), "reopening the Board window brings the layout back from the CAD");
  // export: the board drawing as SVG
  await bd.click("#btn-export");
  const [dl] = await Promise.all([bd.waitForEvent("download"), bd.click("#ex-svg")]);
  const svg = (await readFile(await dl.path())).toString();
  check(/<svg[^>]+width="[\d.]+mm"/.test(svg) && /<polyline/.test(svg) && (svg.match(/<circle/g) || []).length > 20, `the board exports as an SVG drawing at 1:1 mm (${dl.suggestedFilename()})`);
  // a new part in the schematic: the board offers it
  await cad.evaluate(() => { const S = TubeCAD.state, c = TubeCAD.makeComp("resistor", { r: 1e3 }, 1200, 700, 0); c.label = "R9"; S.comps.push(c); TubeCAD.commit(); });
  await bd.waitForFunction(() => !document.getElementById("banner").hidden, null, { timeout: 5000 }).catch(() => {});
  const ban = await bd.textContent("#banner-text");
  await bd.click("#banner-sync");
  check(/1 new part \(R9\)/.test(ban) && await bd.evaluate(() => BoardApp.state.model.parts.some(g => g.ref === "R9") && document.getElementById("banner").hidden), `a part added in the schematic is offered and brought in by Update ("${ban.trim()}")`);
  await cad.evaluate(() => { const S = TubeCAD.state; S.comps = S.comps.filter(c => c.label !== "R9"); TubeCAD.commit(); });
  await bd.waitForTimeout(400); await bd.evaluate(() => BoardApp.syncNow());

  // Design rules window: the nets with their classes; B+ (300 V) is HV automatically, a class set by hand sticks
  await bd.click("#btn-board"); await bd.click("#btn-rules");
  const nets = await bd.evaluate(() => [...document.querySelectorAll("#rules-nets tr")].map(tr => [...tr.cells].map(c => { const i = c.querySelector("input"); return i ? i.value || i.placeholder : c.textContent.trim(); })));
  const rail = nets.find(r => /^300 V$/.test(r[2]));
  check(await bd.isVisible("#rules-modal") && rail && /Auto \(HV\)/.test(rail[3]) && rail[4] === "1" && rail[5] === "2", `Design rules lists every net with its class: the 300 V rail is HV automatically (${rail && rail.join(" | ")})`);
  await bd.fill('#rules-modal [data-r="clearance"]', "0.8"); await bd.press('#rules-modal [data-r="clearance"]', "Tab");
  const anodeSel = bd.locator("#rules-nets select").filter({ has: bd.locator("option") }).nth(1);
  const netNameSet = await anodeSel.getAttribute("data-net");
  await anodeSel.selectOption("HV");
  await bd.click("#rules-apply");
  const rr = await bd.evaluate(n => ({ c: BoardApp.state.board.rules.clearance, cls: BoardApp.state.board.rules.netClass[n] }), netNameSet);
  check(!(await bd.isVisible("#rules-modal")) && rr.c === 0.8 && rr.cls === "HV", `Apply keeps the edited clearance (0.8 mm) and the class set by hand (${netNameSet} → HV)`);
  await cad.waitForFunction(n => TubeCAD.state.board.rules.clearance === 0.8 && TubeCAD.state.board.rules.netClass[n] === "HV", netNameSet, { timeout: 5000 }).catch(() => {});
  check(await cad.evaluate(() => TubeCAD.state.board.rules.clearance === 0.8), "the rules are saved with the board in the circuit");
  // a class of your own (+ Add class), a net given to it, a clearance between it and Signal, a net's own width
  await bd.click("#btn-board"); await bd.click("#btn-rules"); await bd.click("#rules-add-class");
  await bd.fill('#rules-classes input[data-k="clearance"]', "0.3"); await bd.press('#rules-classes input[data-k="clearance"]', "Tab");
  await bd.locator(`#rules-nets select[data-net="${netNameSet}"]`).selectOption("Class 1");
  const pairIn = bd.locator('#rules-matrix input[data-pair="Class 1|Signal"]');
  await pairIn.fill("0.25"); await pairIn.press("Tab");
  const ownW = bd.locator(`#rules-nets input[data-own="track"][data-net="${netNameSet}"]`);
  await ownW.fill("0.7"); await ownW.press("Tab");
  const cnt = await bd.evaluate(() => [...document.querySelectorAll("#rules-classes tr")].map(tr => tr.cells[7].textContent.trim()));
  // an RF class: a Z0 sets its width for the top layer; CPWG takes the clearance as the gap to the pour (then undone)
  const w0 = await bd.inputValue('#rules-classes input[data-ci="0"][data-k="track"]');
  await bd.fill('#rules-classes input[data-k="z0"]', "50"); await bd.press('#rules-classes input[data-k="z0"]', "Tab");
  await bd.locator('#rules-classes select[data-k="line"]').selectOption("cpwg");
  const rfw = await bd.evaluate(() => ({ shown: +document.querySelector('#rules-classes input[data-ci="0"][data-k="track"]').value, want: BoardHs.lineWidth(BoardApp.state.board, "F.Cu", 50, { type: "cpwg", s: 0.3 }) }));
  check(Math.abs(rfw.shown - rfw.want) < 0.001, `an RF class's Z0 of 50 Ω as CPWG with 0.3 mm gaps sets its width to ${rfw.shown} mm (${rfw.want && rfw.want.toFixed(3)})`);
  await bd.fill('#rules-classes input[data-k="z0"]', ""); await bd.press('#rules-classes input[data-k="z0"]', "Tab");
  await bd.fill('#rules-classes input[data-ci="0"][data-k="track"]', w0); await bd.press('#rules-classes input[data-ci="0"][data-k="track"]', "Tab");
  await bd.click("#rules-apply");
  const ur = await bd.evaluate(n => { const R = BoardApp.state.board.rules; return { cls: R.classes.map(c => c.name + ":" + c.clearance).join(), net: R.netClass[n], m: R.matrix["Class 1|Signal"], own: (R.netRule[n] || {}).track }; }, netNameSet);
  check(ur.cls === "Class 1:0.3" && ur.net === "Class 1" && ur.m === 0.25 && ur.own === 0.7 && cnt[3] === "1", `Design rules: a class of your own with a net in it, a clearance between classes and a net's own width (${JSON.stringify(ur)}, nets per class ${cnt.join("/")})`);

  // Board setup: size, rounded corners, a mounting hole in each corner
  await bd.click("#btn-board"); await bd.click("#btn-setup");
  await bd.fill('#setup-modal [data-o="w"]', "120"); await bd.fill('#setup-modal [data-o="h"]', "90"); await bd.fill('#setup-modal [data-o="r"]', "4");
  await bd.click("#holes-corners"); await bd.click("#setup-apply");
  const su = await bd.evaluate(() => ({ o: BoardApp.state.board.outline, holes: BoardApp.state.board.holes.map(h => [h.x, h.y, h.d]) }));
  check(su.o.w === 120 && su.o.h === 90 && su.o.r === 4 && su.holes.length === 4 && su.holes[3][0] === 115 && su.holes[3][2] === 3.2, `Board setup: 120 × 90 mm, 4 mm corners, four M3 holes 5 mm in (${JSON.stringify(su.holes)})`);
  // 4 layers: inner 1 a GND plane (its pour made), inner 2 a signal layer in the layer picker; back to 2 layers
  await bd.click("#btn-board"); await bd.click("#btn-setup"); await bd.selectOption("#setup-layers", "4");
  const inner = await bd.evaluate(() => [...document.querySelectorAll("#setup-inner select[data-in]")].map(s => s.value));
  await bd.click("#setup-apply");
  const l4 = await bd.evaluate(() => { const b = BoardApp.state.board; return { n: b.stackup.layers, plane: b.zones.filter(z => z.plane).map(z => z.layer + ":" + z.net).join(), pick: [...document.querySelectorAll("#layer option")].map(o => o.value).join(), panel: [...document.querySelectorAll("#layers .layer")].map(r => r.dataset.l).filter(l => /^In/.test(l)).join() }; });
  check(inner.join() === "plane,signal" && l4.n === 4 && l4.plane === "In1.Cu:GND" && l4.pick === "F.Cu,In2.Cu,B.Cu" && l4.panel === "In1.Cu,In2.Cu", `Board setup → 4 layers: a GND plane on inner 1, inner 2 routable (${JSON.stringify(l4)})`);
  await bd.click("#btn-board"); await bd.click("#btn-setup"); await bd.selectOption("#setup-layers", "2"); await bd.click("#setup-apply");
  check(await bd.evaluate(() => BoardApp.state.board.stackup.layers === 2 && !BoardApp.state.board.zones.some(z => /^In/.test(z.layer))), "back to 2 layers: the inner plane goes with its layer");

  // tools with the mouse: via, text, hole, measure; the corner handle resizes the board
  const at = (x, y) => bd.evaluate(([x, y]) => BoardApp.toScreen(x, y), [x, y]).then(([sx, sy]) => [cv.x + sx, cv.y + sy]);
  await bd.evaluate(() => BoardApp.fit()); await bd.waitForTimeout(100);
  const cv2 = await bd.locator("#pcb").boundingBox(); Object.assign(cv, cv2);
  const count = () => bd.evaluate(() => { const b = BoardApp.state.board; return [b.vias.length, b.texts.length, b.holes.length]; });
  const n0 = await count();
  await bd.click('[data-tool="via"]'); let p = await at(60, 20); await bd.mouse.click(p[0], p[1]);
  await bd.click('[data-tool="hole"]'); p = await at(60, 45); await bd.mouse.click(p[0], p[1]);
  await bd.click('[data-tool="text"]'); p = await at(60, 70); await bd.mouse.click(p[0], p[1]);
  await bd.fill("#inspector input", "TUBE AMP"); await bd.press("#inspector input", "Enter");
  const n1 = await count(), txt = await bd.evaluate(() => BoardApp.state.board.texts.slice(-1)[0]);
  check(n1[0] === n0[0] + 1 && n1[1] === n0[1] + 1 && n1[2] === n0[2] + 1 && txt.text === "TUBE AMP" && txt.layer === "F.SilkS", `the Via, Hole and Text tools place a via, a mounting hole and a silkscreen text ("${txt.text}")`);
  // grid points (1.27 mm): 30 × 40 grid steps = 38.1 × 50.8 mm, 63.5 mm apart
  await bd.click('[data-tool="measure"]'); p = await at(12.7, 12.7); await bd.mouse.click(p[0], p[1]); p = await at(50.8, 63.5); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
  const meas = await bd.evaluate(() => BoardApp.state.measured);
  check(meas && Math.abs(meas.d - 63.5) < 0.01 && /Measure: Distance 63\.5 mm/.test(await bd.textContent("#st-msg")), `Measure reads the distance between two clicks, snapped to the grid (${meas && meas.d.toFixed(2)} mm for 38.1 × 50.8)`);
  // the ruler sticks: near a corner hole's centre, then near the board's corner (not on the grid)
  p = await at(5.6, 5.4); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]); p = await at(119.5, 89.6); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
  const stuck = await bd.evaluate(() => BoardApp.state.measured);
  check(stuck && Math.abs(stuck.d - Math.hypot(115, 85)) < 0.01 && stuck.from === "hole Ø3.2" && stuck.to === "board corner" && /hole Ø3\.2 → board corner/.test(await bd.textContent("#st-msg")),
    `Measure sticks to a hole's centre and the board's corner (${stuck && stuck.d.toFixed(2)} mm, ${stuck && stuck.from} → ${stuck && stuck.to}); Shift measures on the grid only`);
  // smart measure: the via placed above (60, 20) to the hole (60, 45): pitch 25 mm; C: edge to edge;
  // the card shows it, Enter pins it, mil units, Del takes the pin off
  // (at the via and the hole as placed on the grid: (60, 45) itself is the board's centre)
  const [vx, hx] = await bd.evaluate(() => { const b = BoardApp.state.board; return [b.vias[b.vias.length - 1], b.holes[b.holes.length - 1]].map(o => [o.x, o.y]); });
  p = await at(vx[0], vx[1]); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]); await bd.waitForTimeout(60);
  const one = await bd.evaluate(() => ({ m: BoardApp.state.measured, card: document.getElementById("mcard").textContent }));
  p = await at(hx[0], hx[1]); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]); await bd.waitForTimeout(60);
  const pitch = await bd.evaluate(() => ({ m: BoardApp.state.measured, card: document.getElementById("mcard").textContent, shown: !document.getElementById("mcard").hidden }));
  await bd.keyboard.press("c"); await bd.waitForTimeout(50);
  const edge = await bd.evaluate(() => { const S = BoardApp.state, v = S.board.vias[S.board.vias.length - 1], h = S.board.holes[S.board.holes.length - 1];
    return { ...S.measured, want: Math.hypot(v.x - h.x, v.y - h.y), wantEdge: Math.hypot(v.x - h.x, v.y - h.y) - v.pad / 2 - h.d / 2 }; });
  check(/Via/.test(one.card) && /Annular ring/.test(one.card) && pitch.shown && pitch.m.title === "Pitch (centre to centre)" && Math.abs(pitch.m.value - edge.want) < 1e-6 && /Drill wall to wall/.test(pitch.card) && edge.mode === "min" && Math.abs(edge.value - edge.wantEdge) < 1e-6,
    `smart measure: a via's size and ring on one click; via to hole is a ${pitch.m.value.toFixed(2)} mm pitch, C switches to edge to edge (${edge.value.toFixed(3)} mm)${edge.mode === "min" ? "" : " " + JSON.stringify({ pitch: pitch.m, edge, one: one.m })}`);
  await bd.keyboard.press("Enter"); await bd.selectOption('#mcard select[data-mc="units"]', "mil"); await bd.waitForTimeout(50);
  const pinned = await bd.evaluate(() => ({ n: BoardApp.state.pins.length, card: document.getElementById("mcard").textContent }));
  await bd.locator("#pcb").focus(); await bd.keyboard.press("Delete");
  const unpinned = await bd.evaluate(() => BoardApp.state.pins.length);
  await bd.selectOption('#mcard select[data-mc="units"]', "mm").catch(() => {});
  await bd.evaluate(() => { BoardApp.state.mUnits = "mm"; BoardApp.state.mMode = "centre"; try { localStorage.removeItem("tubecad_munits"); } catch (e) { /* none */ } });
  check(pinned.n === 1 && /Pinned/.test(pinned.card) && /mil/.test(pinned.card) && unpinned === 0, `Enter pins the measurement, the units switch to mil (${pinned.card.match(/[\d.]+ mil/)}), Del takes the pin off`);
  // the drawing sheet round the board (smallest that fits: A4 for 120 × 90), grid and axes from the keyboard (Russian layout too)
  const sheet = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return s && { size: s.size, x: s.x, y: s.y, w: s.w, type: s.params.doctype }; });
  const ruKey = (key, code) => bd.evaluate(([key, code]) => window.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true })), [key, code]);
  await ruKey("п", "KeyG"); const gs1 = await bd.evaluate(() => BoardApp.state.gridStyle);
  await ruKey("ф", "KeyA"); const ax1 = await bd.evaluate(() => BoardApp.state.axes);
  await ruKey("п", "KeyG"); await ruKey("п", "KeyG"); await ruKey("ф", "KeyA");
  const back = await bd.evaluate(() => [BoardApp.state.gridStyle, BoardApp.state.axes, document.querySelector("[data-gs].active").dataset.gs]);
  check(sheet && sheet.size === "A4" && sheet.x < 0 && sheet.y < 0 && sheet.w === 297 && sheet.type === "PCB layout" && gs1 === "dots" && ax1 === false && back.join() === "lines,true,lines",
    `the board lies on an ${sheet && sheet.size} sheet with frame and title block; G cycles the grid (lines → dots → off), A toggles the X / Y axes`);
  await bd.click("#btn-board"); await bd.click("#btn-setup"); await bd.selectOption("#sheet-size", "A3"); await bd.selectOption("#sheet-orient", "portrait"); await bd.click("#setup-apply");
  const sh3 = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return [s.size, s.w, s.h]; });
  await cad.waitForFunction(() => TubeCAD.state.board.sheet && TubeCAD.state.board.sheet.size === "A3", null, { timeout: 4000 }).catch(() => {});
  check(sh3.join() === "A3,297,420" && await cad.evaluate(() => TubeCAD.state.board.sheet.orient === "portrait"), `Board setup sets the sheet (A3 portrait, ${sh3[1]} × ${sh3[2]} mm), saved with the circuit`);
  await bd.evaluate(() => { BoardApp.state.board.sheet = { size: "auto", orient: "landscape" }; BoardApp.commit(); BoardApp.fit(); }); await bd.waitForTimeout(100);
  await bd.click('[data-tool="select"]');
  // the origin is the board's bottom-left corner, Y up: the status bar reads 0, 0 there and 0, 90 at the top-left corner
  const posAt = async (x, y) => { const q = await at(x, y); await bd.mouse.move(q[0], q[1]); return (await bd.textContent("#st-pos")).trim(); };
  const st0 = await posAt(0, 90), st1 = await posAt(0, 0);
  const xy = t => (t.match(/^x (-?[\d.]+) {2}y (-?[\d.]+) mm/) || []).slice(1).map(Number), tol = Math.max(0.2, await bd.evaluate(() => 1.5 / BoardApp.state.view.scale)), near = (t, x, y) => { const [a, b] = xy(t); return Math.abs(a - x) < tol && Math.abs(b - y) < tol; };
  check(near(st0, 0, 0) && near(st1, 0, 90), `the origin is the bottom-left corner, Y up ("${st0}" there, "${st1}" at the top left)`);
  // the sheet format from the toolbar; Lock sheet keeps it in place while the board grows
  await bd.click("#btn-view"); await bd.selectOption("#sheet-pick", "A3 landscape"); await bd.click("#btn-sheet-lock");
  check(await bd.isVisible("#view-menu .menu-list") && await bd.getAttribute("#btn-sheet-lock", "aria-checked") === "true", "View ▾ stays open while its ticks change; Lock sheet shows its tick");
  await bd.keyboard.press("Escape");
  const shA = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return { size: s.size, x: s.x, y: s.y, locked: s.locked }; });
  const holeA = await bd.evaluate(() => BoardApp.state.board.holes.find(h => h.x === 5 && h.y === 85));
  // the corner handle (top right) resizes the board; the origin stays where it is
  const hc = await at(120, 0), to = await at(130, -10), sOrigin = await at(0, 90);
  await bd.mouse.move(hc[0], hc[1]); await bd.mouse.down(); await bd.mouse.move(to[0], to[1], { steps: 4 }); await bd.mouse.up();
  const o2 = await bd.evaluate(() => BoardApp.state.board.outline), sOrigin2 = await at(0, o2.h);
  const shB = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return { size: s.size, x: s.x, y: s.y, locked: s.locked }; });
  const holeB = await bd.evaluate(() => BoardApp.state.board.holes.find(h => h.x === 5 && Math.abs(h.y - (BoardApp.state.board.outline.h - 5)) < 1e-6));
  check(Math.abs(o2.w - 130) < 1.3 && Math.abs(o2.h - 100) < 1.3 && Math.hypot(sOrigin2[0] - sOrigin[0], sOrigin2[1] - sOrigin[1]) < 0.5 && holeA && holeB,
    `dragging the board's top-right handle resizes it (${o2.w} × ${o2.h} mm); the origin and the bottom-left hole stay put on the screen`);
  check(shA.size === "A3" && shA.locked && shB.size === "A3" && shB.locked && shB.x === shA.x && Math.abs(shB.y - (shA.y + o2.h - 90)) < 1e-6,
    `the toolbar picks an A3 sheet; locked, it keeps its size and place relative to the origin while the board grows (y ${shA.y} → ${shB.y} in the document)`);
  await bd.click("#btn-view"); await bd.selectOption("#sheet-pick", "A1 portrait"); await bd.keyboard.press("Escape");
  const shC = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return [s.size, s.orient, s.w, s.locked, document.getElementById("btn-sheet-lock").classList.contains("active")]; });
  await cad.waitForFunction(() => TubeCAD.state.board.sheet && TubeCAD.state.board.sheet.size === "A1" && TubeCAD.state.board.sheet.locked, null, { timeout: 4000 }).catch(() => {});
  check(shC.join() === "A1,portrait,594,true,true" && await cad.evaluate(() => TubeCAD.state.board.sheet.locked === true), `a locked sheet takes a new format (${shC.slice(0, 3).join(" ")}) and stays locked; saved with the circuit`);
  await bd.click("#btn-view"); await bd.click("#btn-sheet-lock"); await bd.keyboard.press("Escape");
  check(await bd.evaluate(() => !BoardApp.state.board.sheet.locked && !BoardApp.sheetPlace().locked), "Lock sheet again unlocks it: the sheet follows the board");
  // drag the board's edge: the board moves on the sheet (the sheet stays still on the screen and gets locked)
  const on0 = await bd.evaluate(() => BoardApp.onSheet()), shS0 = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return BoardApp.toScreen(s.x, s.y); });
  const oh = await bd.evaluate(() => BoardApp.state.board.outline.h), e0 = await at(0, oh / 2), e1 = await at(25.4, oh / 2 - 12.7);
  await bd.mouse.move(e0[0], e0[1]); await bd.mouse.down(); await bd.mouse.move(e1[0], e1[1], { steps: 5 }); await bd.mouse.up();
  const on1 = await bd.evaluate(() => BoardApp.onSheet()), shS1 = await bd.evaluate(() => { const s = BoardApp.sheetPlace(); return BoardApp.toScreen(s.x, s.y); });
  check(Math.abs(on1[0] - on0[0] - 25.4) < 1e-6 && Math.abs(on1[1] - on0[1] - 12.7) < 1e-6 && Math.hypot(shS1[0] - shS0[0], shS1[1] - shS0[1]) < 0.5 && await bd.evaluate(() => BoardApp.state.board.sheet.locked),
    `dragging the board's edge moves it on the sheet (origin ${on0.join(", ")} → ${on1.join(", ")} mm from the sheet's corner); the sheet stays still and is locked`);
  await bd.evaluate(() => BoardApp.moveOnSheet(40, 30)); const on2 = await bd.evaluate(() => BoardApp.onSheet());
  await bd.evaluate(() => BoardApp.centreOnSheet()); const on3 = await bd.evaluate(() => BoardApp.onSheet());
  check(on2.join() === "40,30" && on3.join() === on0.join(), `the board inspector sets the position on the sheet (40, 30) and centres it again (${on3.join(", ")})`);
  await bd.evaluate(() => { BoardApp.state.board.sheet = { size: "auto", orient: "landscape" }; BoardApp.commit(); BoardApp.fit(); });

  // layers: "only" shows one layer alone (again: all), clicking a copper layer's name makes it active
  await bd.locator('.layer[data-l="B.Cu"] .solo').click();
  const solo = await bd.evaluate(() => Object.entries(BoardApp.state.show).filter(([, v]) => v).map(([k]) => k).join(","));
  await bd.locator('.layer[data-l="B.Cu"] .solo').click();
  const all = await bd.evaluate(() => Object.values(BoardApp.state.show).every(Boolean));
  await bd.locator('.layer[data-l="F.Cu"] .nm').click();
  check(solo === "B.Cu" && all && await bd.evaluate(() => BoardApp.state.layer === "F.Cu" && document.getElementById("layer").value === "F.Cu") && await bd.locator('.layer.active[data-l="F.Cu"]').count() === 1,
    "Layers: \"only\" shows a single layer and again all; clicking a copper layer makes it the active one");

  // cross-probing: a part picked in the board's list is selected in the schematic, and back
  await bd.locator('#parts .item', { hasText: "R2" }).first().click();
  await cad.waitForFunction(() => { const S = TubeCAD.state, c = S.comps.find(x => x.label === "R2"); return c && S.sel.comps.has(c.id) && S.sel.comps.size === 1; }, null, { timeout: 4000 }).catch(() => {});
  const xp1 = await cad.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(x => x.label === "R2"); return S.sel.comps.has(c.id) && S.sel.comps.size === 1; });
  await cad.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(x => x.label === "R3"); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector(); });
  await bd.waitForFunction(() => { const S = BoardApp.state; return S.sel && S.sel.kind === "part" && S.board.parts[S.sel.key].ref === "R3"; }, null, { timeout: 4000 }).catch(() => {});
  const xp2 = await bd.evaluate(() => { const S = BoardApp.state; return !!(S.sel && S.sel.kind === "part" && S.board.parts[S.sel.key].ref === "R3"); });
  check(xp1 && xp2, `cross-probing: R2 picked on the board is selected in the schematic (${xp1}); R3 selected in the schematic is selected on the board (${xp2})`);

  // a GND plane over the bottom layer, from the board inspector: it fills and joins every GND pad
  await bd.locator("#pcb").focus(); await bd.keyboard.press("Escape"); await bd.keyboard.press("Escape");
  const gndBefore = await bd.evaluate(() => BoardApp.state.conn.rats.filter(r => BoardApp.state.model.names[r.net] === "GND").length);
  await bd.locator("#inspector button", { hasText: "plane (bottom)" }).click();
  const gp = await bd.evaluate(() => { const S = BoardApp.state; return { zones: S.board.zones.length, net: S.board.zones[0] && S.board.zones[0].net, fills: S.fills.filter(f => !f.tear).length, ops: (S.fills.find(f => !f.tear) || { ops: [] }).ops.length, gnd: S.conn.rats.filter(r => S.model.names[r.net] === "GND" && [[r.x1, r.y1], [r.x2, r.y2]].every(([x, y]) => x > 0 && y > 0 && x < S.board.outline.w && y < S.board.outline.h)).length }; });
  check(gp.zones === 1 && gp.net === "GND" && gp.fills === 1 && gp.ops > 5 && gndBefore > 0 && gp.gnd === 0, `the GND plane button pours the bottom layer and joins every GND pad on the board (GND links to route there: ${gndBefore} → ${gp.gnd})`);
  await cad.waitForFunction(() => (TubeCAD.state.board.zones || []).length === 1, null, { timeout: 4000 }).catch(() => {});
  check(await cad.evaluate(() => (TubeCAD.state.board.zones || []).length === 1), "the pour is saved with the circuit");
  // with a whole-board pour the board's edge still moves the board on the sheet (twice); the pour is picked just inside it
  await bd.locator("#pcb").focus(); await bd.keyboard.press("Escape"); await bd.evaluate(() => BoardApp.fit()); await bd.waitForTimeout(100);
  const onP0 = await bd.evaluate(() => BoardApp.onSheet());
  for (let k = 0; k < 2; k++) {
    const hh = await bd.evaluate(() => BoardApp.state.board.outline.h), g0 = await at(0, hh / 2 + 3);
    await bd.mouse.move(g0[0] - 2, g0[1]); await bd.mouse.down(); await bd.mouse.move(g0[0] + 30, g0[1], { steps: 4 }); await bd.mouse.up();
  }
  const onP1 = await bd.evaluate(() => BoardApp.onSheet());
  const zIn = await bd.evaluate(() => { const [sx, sy] = BoardApp.toScreen(0.5, BoardApp.state.board.outline.h / 2 + 3); return [sx + 1, sy]; });
  await bd.mouse.click(cv.x + zIn[0], cv.y + zIn[1]);
  const zSel = await bd.evaluate(() => BoardApp.state.sel && BoardApp.state.sel.kind);
  check(onP1[0] > onP0[0] + 5 && zSel === "zone", `with a GND plane the board's edge still drags the board, again and again (origin x ${onP0[0]} → ${onP1[0]} mm); the plane's outline is picked just inside the edge (${zSel})`);
  // a click on the poured copper itself (nothing else under the pointer) picks the plane too; Del deletes it, Ctrl+Z brings it back
  {
    await bd.keyboard.press("Escape");
    const zc = await bd.evaluate(() => { const [sx, sy] = BoardApp.toScreen(12, BoardApp.state.board.outline.h - 2.5); return [sx, sy]; });
    await bd.mouse.click(cv.x + zc[0], cv.y + zc[1]);
    const zk = await bd.evaluate(() => BoardApp.state.sel && BoardApp.state.sel.kind);
    await bd.keyboard.press("Delete"); const z0 = await bd.evaluate(() => BoardApp.state.board.zones.length);
    await bd.keyboard.press("Control+z"); const z1 = await bd.evaluate(() => BoardApp.state.board.zones.length);
    check(zk === "zone" && z0 === 0 && z1 === 1, `a click inside the GND plane selects it (${zk}), Del deletes it (${z0} left), Ctrl+Z brings it back (${z1})`);
  }
  await bd.evaluate(() => BoardApp.centreOnSheet()); await bd.keyboard.press("Escape");

  // the pour is a shape: the + in the middle of an edge, dragged, adds a corner; a double-click on a corner takes it
  // away; "Round the parts" outlines every part on the board and the pour still shorts nothing
  {
    await bd.evaluate(() => { const S = BoardApp.state; S.sel = { kind: "zone", i: 0 }; BoardApp.commit(); BoardApp.fit(); }); await bd.waitForTimeout(150);
    const zp = await bd.evaluate(() => BoardApp.state.board.zones[0].pts.map(p => p.slice()));
    const mid = await at((zp[0][0] + zp[1][0]) / 2, (zp[0][1] + zp[1][1]) / 2 + 0.3), down = await at((zp[0][0] + zp[1][0]) / 2, (zp[0][1] + zp[1][1]) / 2 + 15);
    await bd.mouse.move(mid[0], mid[1]); await bd.mouse.down(); await bd.mouse.move(down[0], down[1], { steps: 5 }); await bd.mouse.up();
    const z1 = await bd.evaluate(() => BoardApp.state.board.zones[0].pts.map(p => p.slice()));
    const nc = await at(z1[1][0], z1[1][1]); await bd.mouse.dblclick(nc[0], nc[1]);
    const z2 = await bd.evaluate(() => BoardApp.state.board.zones[0].pts.length);
    check(zp.length === 4 && z1.length === 5 && Math.abs(z1[1][1] - zp[0][1] - 15) < 1.3 && z2 === 4, `a pour's outline takes a new corner from the + on an edge (${zp.length} → ${z1.length} corners, dragged 15 mm in) and loses it to a double-click (${z2})`);
    await bd.locator("#inspector button", { hasText: "Round the parts" }).click();
    const zr = await bd.evaluate(() => { const S = BoardApp.state, o = S.board.outline, P = BoardCore.zonePoly(S.board, S.board.zones[0]);
      const on = S.model.parts.filter(g => g.place && g.place.x > 0 && g.place.x < o.w && g.place.y > 0 && g.place.y < o.h);
      return { n: S.board.zones[0].pts.length, shorts: S.conn.shorts.length, parts: on.length, inside: on.filter(g => BoardCore.pip(g.place.x, g.place.y, P)).length }; });
    check(zr.n >= 4 && zr.parts > 0 && zr.inside === zr.parts && zr.shorts === 0, `"Round the parts" outlines the ${zr.parts} parts on the board (${zr.n} corners, ${zr.inside} inside); the pour keeps clear of the other nets (${zr.shorts} shorts)`);
    await bd.locator("#inspector button", { hasText: "Board rectangle" }).click();
    await bd.keyboard.press("Escape");
  }

  // Nets tab: click a net to highlight it, again to turn it off
  await bd.click('[data-tab="nets"]');
  const nNets = await bd.locator("#nets .net").count();
  await bd.locator("#nets .net").first().click();
  const hl1 = await bd.evaluate(() => BoardApp.state.netHL);
  await bd.locator("#nets .net").first().click();
  const hl2 = await bd.evaluate(() => BoardApp.state.netHL);
  check(nNets > 3 && hl1 !== null && hl2 === null && await bd.isVisible("#nets") && !(await bd.isVisible("#parts")), `the Nets tab lists ${nNets} nets; a click highlights one (${hl1}) and a second click turns it off`);
  await bd.click('[data-tab="parts"]');

  // routing onto a pad of another net is refused (too close); Shift+click places it anyway
  await bd.evaluate(() => BoardApp.fit()); await bd.waitForTimeout(100);
  Object.assign(cv, await bd.locator("#pcb").boundingBox());
  const pr = await bd.evaluate(() => { const S = BoardApp.state, a = S.model.pads.find(p => p.ref === "R2" && p.net !== null), c = S.model.pads.find(p => p.part !== a.part && p.net !== null && p.net !== a.net && p.netName !== "GND"); return [BoardApp.toScreen(a.x, a.y), BoardApp.toScreen(c.x, c.y)]; });
  const nT0 = await bd.evaluate(() => BoardApp.state.board.tracks.length);
  await bd.locator("#pcb").focus(); await bd.keyboard.press("x");
  await bd.mouse.click(cv.x + pr[0][0], cv.y + pr[0][1]); await bd.mouse.move(cv.x + pr[1][0], cv.y + pr[1][1], { steps: 5 }); await bd.mouse.click(cv.x + pr[1][0], cv.y + pr[1][1]);
  const refused = await bd.evaluate(() => BoardApp.state.board.tracks.length), why = await bd.textContent("#st-msg");
  await bd.keyboard.down("Shift"); await bd.mouse.click(cv.x + pr[1][0], cv.y + pr[1][1]); await bd.keyboard.up("Shift");
  const forced = await bd.evaluate(() => ({ n: BoardApp.state.board.tracks.length, short: BoardApp.state.conn.shorts.length }));
  check(refused === nT0 && /Too close to/.test(why) && forced.n > nT0 && forced.short > 0, `a segment onto another net's pad is refused ("${why.slice(0, 60)}…"); Shift+click places it (and the check reports the short)`);
  await bd.keyboard.press("Escape"); await bd.keyboard.press("Control+z"); await bd.keyboard.press("Escape");

  // drag a track segment sideways: the next segment follows, the end gets a jog; U selects the whole track
  await bd.evaluate(() => { BoardApp.state.board.tracks.push({ layer: "F.Cu", w: 1, pts: [[20, 80], [32.7, 80], [32.7, 92.7]] }); BoardApp.commit(); });
  const ti = await bd.evaluate(() => BoardApp.state.board.tracks.length - 1);
  const s0 = await bd.evaluate(() => BoardApp.toScreen(26.35, 80)), s1 = await bd.evaluate(() => BoardApp.toScreen(26.35, 82.54));
  await bd.mouse.move(cv.x + s0[0], cv.y + s0[1]); await bd.mouse.down(); await bd.mouse.move(cv.x + s1[0], cv.y + s1[1], { steps: 4 }); await bd.mouse.up();
  const dragged = await bd.evaluate(i => BoardApp.state.board.tracks[i].pts, ti);
  const okDrag = dragged.length === 4 && Math.abs(dragged[1][0] - 20) < 1e-3 && Math.abs(dragged[1][1] - 82.54) < 1e-3 && Math.abs(dragged[2][0] - 32.7) < 1e-3 && Math.abs(dragged[2][1] - 82.54) < 1e-3;
  check(okDrag, `dragging a segment moves it 2.54 mm, the corner slides along the next segment and the start gets a jog (${JSON.stringify(dragged)})`);
  await bd.evaluate(i => { const S = BoardApp.state, t = S.board.tracks[i]; S.board.tracks.push({ layer: "F.Cu", w: 1, pts: [t.pts[3], [45.4, 92.7]] }); BoardApp.commit(); }, ti);
  await bd.mouse.move(cv.x + s1[0], cv.y + s1[1]); await bd.keyboard.press("u");
  const uSel = await bd.evaluate(() => BoardApp.state.sel);
  check(uSel && uSel.kind === "multi" && uSel.tracks.length === 2, `U selects the whole connected track (${uSel && uSel.tracks && uSel.tracks.length} pieces)`);
  await bd.keyboard.press("Delete");

  // several parts at once: a box from empty space selects R2 and R3; Align top; drag one, both move; R turns both; L locks them
  await bd.evaluate(() => { const S = BoardApp.state, k = r => S.model.parts.find(g => g.ref === r).key; Object.assign(S.board.parts[k("R2")], { x: 25.4, y: 87.63, rot: 0, side: "F" }); Object.assign(S.board.parts[k("R3")], { x: 45.72, y: 90.17, rot: 0, side: "F" }); S.sel = null; BoardApp.commit(); });
  const W = (x, y) => bd.evaluate(([x, y]) => BoardApp.toScreen(x, y), [x, y]).then(([a, b]) => [cv.x + a, cv.y + b]);
  let q0 = await W(12, 82), q1 = await W(58, 95);
  await bd.mouse.move(q0[0], q0[1]); await bd.mouse.down(); await bd.mouse.move(q1[0], q1[1], { steps: 6 }); await bd.mouse.up();
  const boxSel = await bd.evaluate(() => { const s = BoardApp.state.sel; return s && s.kind === "multi" ? s.parts.map(k => BoardApp.state.board.parts[k].ref).sort().join(",") : JSON.stringify(s); });
  check(boxSel === "R2,R3", `a box dragged over empty space selects the parts inside it (${boxSel})`);
  await bd.locator('#inspector [data-al="top"]').click();
  const tops = await bd.evaluate(() => { const S = BoardApp.state; return ["R2", "R3"].map(r => { const g = S.model.parts.find(x => x.ref === r), b = BoardCore.partBox(g); return +b.y1.toFixed(3); }); });
  check(tops[0] === tops[1], `Align top lines the two parts up (${tops.join(" = ")})`);
  const pos0 = await bd.evaluate(() => ["R2", "R3"].map(r => { const p = Object.values(BoardApp.state.board.parts).find(x => x.ref === r); return [p.x, p.y]; }));
  const r2c = await W(pos0[0][0], pos0[0][1]), r2d = await W(pos0[0][0] + 5.08, pos0[0][1]);
  await bd.mouse.move(r2c[0], r2c[1] - 1); await bd.mouse.down(); await bd.mouse.move(r2d[0], r2d[1] - 1, { steps: 5 }); await bd.mouse.up();
  const pos1 = await bd.evaluate(() => ["R2", "R3"].map(r => { const p = Object.values(BoardApp.state.board.parts).find(x => x.ref === r); return [p.x, p.y]; }));
  check(pos1.every((p, i) => Math.abs(p[0] - pos0[i][0] - 5.08) < 1e-3 && Math.abs(p[1] - pos0[i][1]) < 1e-3), `dragging one selected part moves the whole selection 5.08 mm (${JSON.stringify(pos1)})`);
  await bd.keyboard.press("Space");
  const rot = await bd.evaluate(() => ["R2", "R3"].map(r => Object.values(BoardApp.state.board.parts).find(x => x.ref === r).rot));
  check(rot[0] === 1 && rot[1] === 1, "Space turns the selection 90° (each part and their places about the middle)");
  await bd.keyboard.press("l");
  const before2 = await bd.evaluate(() => JSON.stringify(Object.values(BoardApp.state.board.parts).filter(x => /^R[23]$/.test(x.ref)).map(p => [p.x, p.y])));
  await bd.keyboard.press("ArrowRight");
  const r2now = await bd.evaluate(() => { const p = Object.values(BoardApp.state.board.parts).find(x => x.ref === "R2"); return BoardApp.toScreen(p.x, p.y); });
  await bd.mouse.move(cv.x + r2now[0], cv.y + r2now[1]); await bd.mouse.down(); await bd.mouse.move(cv.x + r2now[0] + 60, cv.y + r2now[1], { steps: 5 }); await bd.mouse.up();
  const after2 = await bd.evaluate(() => JSON.stringify(Object.values(BoardApp.state.board.parts).filter(x => /^R[23]$/.test(x.ref)).map(p => [p.x, p.y])));
  const lockedNow = await bd.evaluate(() => Object.values(BoardApp.state.board.parts).filter(x => /^R[23]$/.test(x.ref)).every(p => p.locked));
  check(lockedNow && before2 === after2 && /Locked/.test(await bd.textContent("#st-msg")), "L locks the selection: arrows and dragging leave it where it is");
  await bd.evaluate(() => { const S = BoardApp.state; S.sel = { kind: "multi", parts: S.model.parts.filter(g => /^R[23]$/.test(g.ref)).map(g => g.key), tracks: [], vias: [], texts: [], holes: [] }; });
  await bd.keyboard.press("l");
  check(await bd.evaluate(() => Object.values(BoardApp.state.board.parts).filter(x => /^R[23]$/.test(x.ref)).every(p => !p.locked)), "L again unlocks");
  {
    // Space while dragging a part turns it there; letting go commits the move and the turn as one undo step
    const part = () => bd.evaluate(() => { const p = Object.values(BoardApp.state.board.parts).find(x => x.ref === "R2"); return { x: p.x, y: p.y, rot: p.rot || 0 }; });
    await bd.keyboard.press("Escape");
    const p0 = await part(), a0 = await W(p0.x, p0.y), a1 = await W(p0.x + 5.08, p0.y);
    await bd.mouse.move(a0[0], a0[1] - 1); await bd.mouse.down(); await bd.mouse.move(a1[0], a1[1] - 1, { steps: 4 }); await bd.keyboard.press("Space"); await bd.mouse.up();
    const p1 = await part(); await bd.keyboard.press("Control+z"); const p2 = await part();
    check(p1.rot === ((p0.rot + 1) & 3) && Math.abs(p1.x - p0.x - 5.08) < 1e-3 && p2.rot === p0.rot && Math.abs(p2.x - p0.x) < 1e-3, `Space while dragging a part turns it; one Ctrl+Z takes back both (rot ${p0.rot} → ${p1.rot} → ${p2.rot})`);
  }
  {
    // Ctrl+click and Shift+click add to the selection; Shift+drag copies the selected vias and holes
    // (parts come from the schematic, so a part is not copied); Esc during a drag puts things back
    const o = await bd.evaluate(() => { const S = BoardApp.state, p = Object.values(S.board.parts).find(x => x.ref === "R2"); return [p.x, p.y]; });
    const vx = o[0], vy = o[1] - 6.35;
    await bd.evaluate(([vx, vy]) => { const S = BoardApp.state; S.board.vias.push({ x: vx, y: vy, drill: 0.8, pad: 1.6 }); S.board.holes.push({ x: vx + 10.16, y: vy, d: 3.2 }); S.sel = null; BoardApp.commit(); }, [vx, vy]);
    const n0 = await bd.evaluate(() => [BoardApp.state.board.vias.length, BoardApp.state.board.holes.length]);
    const v = await W(vx, vy), h = await W(vx + 10.16, vy), t = await W(vx + 5.08, vy - 5.08);
    await bd.keyboard.down("Control"); await bd.mouse.click(v[0], v[1]); await bd.keyboard.up("Control");
    await bd.keyboard.down("Shift"); await bd.mouse.click(h[0], h[1]); await bd.keyboard.up("Shift");
    const ms = await bd.evaluate(() => { const s = BoardApp.state.sel; return s && s.kind === "multi" ? `${s.vias.length}v ${s.holes.length}h` : JSON.stringify(s); });
    check(ms === "1v 1h", `Ctrl+click and Shift+click build a selection of a via and a hole (${ms})`);
    await bd.keyboard.down("Shift"); await bd.mouse.move(v[0], v[1]); await bd.mouse.down(); await bd.mouse.move(t[0], t[1], { steps: 6 }); await bd.mouse.up(); await bd.keyboard.up("Shift");
    const c = await bd.evaluate(() => { const S = BoardApp.state; return { v: S.board.vias.map(q => [q.x, q.y]), h: S.board.holes.map(q => [q.x, q.y]), sel: S.sel && S.sel.kind === "multi" ? S.sel.vias.concat(S.sel.holes) : [] }; });
    const nv = c.v[c.v.length - 1], nh = c.h[c.h.length - 1];
    check(c.v.length === n0[0] + 1 && c.h.length === n0[1] + 1 && c.v.some(q => Math.abs(q[0] - vx) < 1e-3 && Math.abs(q[1] - vy) < 1e-3) && Math.abs(nv[0] - vx - 5.08) < 1e-3 && Math.abs(nv[1] - vy + 5.08) < 1e-3 && Math.abs(nh[0] - vx - 15.24) < 1e-3 && c.sel.length === 2,
      `Shift+drag copies the selected via and hole and moves the copy; the originals stay (copy at ${nv.map(q => q.toFixed(2))})`);
    await bd.keyboard.press("Control+z");
    check(await bd.evaluate(() => BoardApp.state.board.vias.length) === n0[0], "one Ctrl+Z takes the copy back");
    // Shift+drag on a part alone: nothing is copied, the status line says why
    const r = await W(o[0], o[1]), r1 = await W(o[0] + 10, o[1] + 10), np = await bd.evaluate(() => Object.keys(BoardApp.state.board.parts).length);
    await bd.keyboard.press("Escape");
    await bd.keyboard.down("Shift"); await bd.mouse.move(r[0], r[1] - 1); await bd.mouse.down(); await bd.mouse.move(r1[0], r1[1], { steps: 4 }); await bd.mouse.up(); await bd.keyboard.up("Shift");
    check(await bd.evaluate(() => Object.keys(BoardApp.state.board.parts).length) === np && /schematic/.test(await bd.textContent("#st-msg")), "Shift+drag on a part copies nothing on the board and points to the schematic");
    // Esc while dragging the via puts it back
    await bd.mouse.move(v[0], v[1]); await bd.mouse.down(); await bd.mouse.move(t[0], t[1], { steps: 4 }); await bd.keyboard.press("Escape"); await bd.mouse.up();
    const back = await bd.evaluate(([vx, vy]) => BoardApp.state.board.vias.some(q => Math.abs(q.x - vx) < 1e-3 && Math.abs(q.y - vy) < 1e-3), [vx, vy]);
    check(back, "Esc while dragging a via puts it back");
    await bd.evaluate(() => { const S = BoardApp.state; S.board.vias.pop(); S.board.holes.pop(); S.sel = null; BoardApp.commit(); });
  }

  // star grounding from Design rules: the star point XG1 joins the board, the ground's ratsnest runs each return to it
  {
    await bd.keyboard.press("Escape");
    await bd.click("#btn-board"); await bd.click("#btn-rules"); await bd.selectOption("#rules-ground", "star"); await bd.click("#rules-apply");
    await bd.waitForTimeout(200);
    const st = await bd.evaluate(() => { const S = BoardApp.state; return { xg: S.model.parts.some(g => g.ref === "XG1" && g.fp.name === "STAR-M3"), star: S.gg && S.gg.star && S.gg.star.ref, groups: [...new Set(S.conn.rats.filter(r => r.net === 0).map(r => r.group))].sort().join(",") }; });
    check(st.xg && st.star === "XG1" && st.groups.length > 0, `Star point in Design rules adds the star terminal XG1; the ground's ratsnest runs each return to it (${st.groups})`);
    await bd.click("#btn-board"); await bd.click("#btn-rules"); await bd.selectOption("#rules-ground", "free"); await bd.click("#rules-apply");
    check(await bd.evaluate(() => !BoardApp.state.model.parts.some(g => g.ref === "XG1")), "Free ground takes XG1 off again");
  }
  // net names say what the net is
  {
    const nn = await bd.evaluate(() => Object.values(BoardApp.state.model.names));
    check(nn.some(n => /^VL1(\.\d)?-A$/.test(n)) && nn.some(n => /^VL1(\.\d)?-K$/.test(n)) && !nn.some(n => /^Net-\(/.test(n)), `nets are named for what they are (${nn.slice(0, 8).join(", ")} …)`);
  }

  // comfort: the find box, zoom keys and bar, the card at the pointer, the right-click menu, the side panels
  {
    await bd.keyboard.press("Escape"); await bd.evaluate(() => BoardApp.fit()); await bd.waitForTimeout(100);
    await bd.keyboard.press("Control+f"); const focused = await bd.evaluate(() => document.activeElement && document.activeElement.id);
    await bd.keyboard.type("VL1"); await bd.waitForTimeout(100);
    const found = await bd.evaluate(() => [...document.querySelectorAll("#parts .item span")].map(e => e.textContent));
    await bd.keyboard.press("Enter"); await bd.waitForTimeout(100);
    const picked = await bd.evaluate(() => { const S = BoardApp.state; return S.sel && S.sel.kind === "part" && S.model.parts.find(g => g.key === S.sel.key).ref; });
    check(focused === "find" && found[0] === "VL1" && found.length === 1 && picked === "VL1", `Ctrl+F finds a part (${found.join(", ")}); Enter selects it`);
    await bd.fill("#find", ""); await bd.locator("#find").press("Escape");
    // zoom keys and the zoom bar
    await bd.locator("#pcb").focus();
    const z0 = await bd.evaluate(() => BoardApp.state.view.scale); await bd.keyboard.press("Equal"); const z1 = await bd.evaluate(() => BoardApp.state.view.scale);
    await bd.click("#z-out"); const z2 = await bd.evaluate(() => BoardApp.state.view.scale);
    await bd.keyboard.press("z"); const z3 = await bd.evaluate(() => BoardApp.state.view.scale);
    check(Math.abs(z1 / z0 - 1.25) < 1e-6 && Math.abs(z2 / z1 - 0.8) < 1e-6 && z3 > z0 && /%$/.test(await bd.textContent("#z-pct")), `+ and the zoom bar zoom in and out; Z zooms to the selection (${z0.toFixed(1)} → ${z3.toFixed(1)} px/mm, ${await bd.textContent("#z-pct")})`);
    // the card at the pointer: a pad's net
    const cvz = await bd.locator("#pcb").boundingBox(), pad = await bd.evaluate(() => { const p = BoardApp.state.model.pads.find(q => q.ref === "VL1" && q.num === "6"); return [...BoardApp.toScreen(p.x, p.y), p.netName]; });
    await bd.mouse.move(cvz.x + pad[0], cvz.y + pad[1]); await bd.mouse.move(cvz.x + pad[0] + 1, cvz.y + pad[1]); await bd.waitForTimeout(600);
    const card = await bd.evaluate(() => { const h = document.getElementById("hud"); return h.hidden ? "" : h.textContent; });
    check(card.includes("VL1-6") && card.includes(pad[2]), `resting on a pad shows its net by the pointer ("${card}")`);
    // right-click the valve: Turn 90° from the menu
    const rot0 = await bd.evaluate(() => BoardApp.state.board.parts[BoardApp.state.model.parts.find(g => g.ref === "VL1").key].rot || 0);
    const body = await bd.evaluate(() => { const g = BoardApp.state.model.parts.find(x => x.ref === "VL1"); return BoardApp.toScreen(g.place.x, g.place.y + 7.5); });
    await bd.mouse.click(cvz.x + body[0], cvz.y + body[1], { button: "right" }); await bd.waitForTimeout(100);
    const menu = await bd.evaluate(() => [...document.querySelectorAll("#ctx .menu-item span")].map(e => e.textContent));
    await bd.locator("#ctx .menu-item", { hasText: "Turn 90°" }).click();
    const rot1 = await bd.evaluate(() => BoardApp.state.board.parts[BoardApp.state.model.parts.find(g => g.ref === "VL1").key].rot || 0);
    check(menu.includes("Turn 90°") && menu.includes("Lock") && rot1 === ((rot0 + 1) & 3) && await bd.evaluate(() => document.getElementById("ctx").hidden), `right-click on a part offers what fits it (${menu.join(", ")}); Turn 90° turns it`);
    await bd.keyboard.press("Control+z");
    // \ hides the side panels, again shows them
    await bd.locator("#pcb").focus(); await bd.keyboard.press("Backslash"); const bare = await bd.evaluate(() => [document.querySelector(".col.left").offsetParent === null, document.getElementById("pcb").clientWidth]);
    await bd.keyboard.press("Backslash"); const back2 = await bd.evaluate(() => [document.querySelector(".col.left").offsetParent !== null, document.getElementById("pcb").clientWidth]);
    await bd.evaluate(() => BoardApp.fit()); await bd.waitForTimeout(100);
    check(bare[0] && back2[0] && bare[1] > back2[1] + 300, `\\ hides the side panels for more board (${back2[1]} → ${bare[1]} px) and brings them back`);
  }

  // a keep-out drawn with the mouse (K, four corners, double-click); the check reports a track through it
  await bd.keyboard.press("Escape"); await bd.keyboard.press("k");
  for (const [x, y] of [[100, 60], [125, 60], [125, 80]]) { const q = await W(x, y); await bd.mouse.click(q[0], q[1]); }
  const qk = await W(100, 80); await bd.mouse.click(qk[0], qk[1]); await bd.mouse.dblclick(qk[0], qk[1]);
  const kos = await bd.evaluate(() => BoardApp.state.board.keepouts.map(k => k.pts.length));
  await bd.evaluate(() => { BoardApp.state.board.tracks.push({ layer: "B.Cu", w: 1, pts: [[95, 70], [128, 70]] }); BoardApp.commit(); });
  const koMsg = await bd.evaluate(() => BoardApp.state.drc.filter(d => d.kind === "keepout").map(d => d.msg).join("; "));
  check(kos.length === 1 && kos[0] === 4 && /runs through a keep-out area/.test(koMsg), `K draws a keep-out area (${kos.join(",")} corners); a track through it is reported (${koMsg})`);
  await bd.evaluate(() => { BoardApp.state.board.tracks.pop(); BoardApp.commit(); });
  // a rule area from the Board menu: its own clearance, no keep-out
  await bd.click("#btn-board"); await bd.locator('[data-tool="rulearea"]:visible').first().click();
  for (const [x, y] of [[20, 60], [45, 60], [45, 80]]) { const q = await W(x, y); await bd.mouse.click(q[0], q[1]); }
  const qr = await W(20, 80); await bd.mouse.click(qr[0], qr[1]); await bd.mouse.dblclick(qr[0], qr[1]);
  const ra = await bd.evaluate(() => { const k = BoardApp.state.board.keepouts[BoardApp.state.board.keepouts.length - 1]; return { rule: k.rule, tracks: k.tracks, title: document.querySelector("#inspector .insp-title").textContent }; });
  check(ra.rule && ra.rule.clearance > 0 && ra.tracks === false && /Rule area/.test(ra.title), `Draw a rule area: an area with its own clearance and width, shown in the inspector (${JSON.stringify(ra)})`);
  await bd.evaluate(() => { BoardApp.state.board.keepouts.pop(); BoardApp.commit(); });
  // push and shove: a track routed along beside another net's track pushes it aside; Backspace puts it back;
  // Shift+X turns it off, and then the same track is refused
  {
    // a pad with room to its right and below (no other copper there), and the other net with the smallest clearance to it
    const nets = await bd.evaluate(() => {
      const S = BoardApp.state, o = S.board.outline, items = S.conn.items;
      const free = (p, x1, y1, x2, y2) => x1 > 1 && y1 > 1 && x2 < o.w - 1 && y2 < o.h - 1 && !items.some(it => (it.kind !== "pad" || it.pad !== p) && [[it.s[0], it.s[1]], [it.s[2], it.s[3]], [(it.s[0] + it.s[2]) / 2, (it.s[1] + it.s[3]) / 2]].some(([x, y]) => x > x1 - it.r - 1 && x < x2 + it.r + 1 && y > y1 - it.r - 1 && y < y2 + it.r + 1));
      const p = S.model.pads.find(q => q.net !== null && S.board.parts[q.part] && free(q, q.x + 1.5, q.y - 3, q.x + 34, q.y + 18));
      if (!p) return null;
      let best = null; new Set(S.model.pads.map(q => q.net)).forEach(n => { if (n === null || n === p.net) return; const c = S.clr.need(p.net, n).c; if (!best || c < best.c) best = { n, c }; });
      return { x: p.x, y: p.y, ref: `${p.ref}-${p.num}`, nb: S.model.names[best.n], c: best.c };
    });
    if (!nets) check(false, "push and shove: no pad with room beside it on the test board");
    else {
    await bd.click('[data-tool="route"]'); const qa = await W(nets.x, nets.y); await bd.mouse.click(qa[0], qa[1]);
    const yB = await bd.evaluate(n => { const S = BoardApp.state, y = n.y + S.route.w / 2 + 0.25 + n.c * 0.5; S.board.tracks.push({ layer: S.route.layer, w: 0.5, pts: [[n.x + 3, n.y + 16], [n.x + 3, y], [n.x + 32, y], [n.x + 32, n.y + 16]], net: n.nb }); BoardApp.analyse(); return y; }, nets);
    const qb = await W(nets.x + 25, nets.y); await bd.mouse.move(qb[0], qb[1], { steps: 4 });
    const live = await bd.evaluate(() => ({ bad: BoardApp.routeCheck(), on: BoardApp.state.shoveOn }));
    await bd.mouse.click(qb[0], qb[1]);
    const pushed = await bd.evaluate(() => { const t = BoardApp.state.board.tracks[BoardApp.state.board.tracks.length - 1]; return { y: Math.max(...t.pts.filter(p => p[1] < t.pts[0][1] - 1).map(p => p[1])), st: document.getElementById("st-msg").textContent, drc: BoardApp.state.drc.filter(d => /clearance|too close/i.test(d.kind + d.msg)).length }; });
    await bd.keyboard.press("Backspace");
    const back = await bd.evaluate(() => { const t = BoardApp.state.board.tracks[BoardApp.state.board.tracks.length - 1]; return t.pts[1][1]; });
    await bd.keyboard.press("Shift+X"); await bd.mouse.move(qb[0] + 3, qb[1], { steps: 2 }); await bd.mouse.move(qb[0], qb[1], { steps: 2 });
    const off = await bd.evaluate(() => ({ bad: !!BoardApp.routeCheck(), on: BoardApp.state.shoveOn }));
    await bd.keyboard.press("Shift+X"); await bd.keyboard.press("Escape"); await bd.keyboard.press("s");
    check(live.on && !live.bad && pushed.y > yB + 0.1 && /Pushed a track aside/.test(pushed.st) && Math.abs(back - yB) < 1e-6 && !off.on && off.bad,
      `push and shove: routing from ${nets.ref} beside ${nets.nb}'s track pushes it aside (y ${yB.toFixed(3)} → ${pushed.y.toFixed(3)} mm, "${pushed.st}"); Backspace puts it back (${back.toFixed(3)}); Shift+X off refuses the track (${off.bad})`);
    await bd.evaluate(() => { const S = BoardApp.state; S.board.tracks.splice(-1, 1); BoardApp.commit(); });
    }
  }

  // impedance calculator: Z0 from the stack, and the width for 50 Ω; a differential pair in Design rules
  {
    await bd.click("#btn-board"); await bd.click("#btn-imp");
    await bd.fill("#imp-w", "0.3"); await bd.dispatchEvent("#imp-w", "input");
    const z1 = await bd.evaluate(() => document.getElementById("imp-out").textContent);
    await bd.fill("#imp-z0", "50"); await bd.click("#imp-fit-w");
    const fit = await bd.evaluate(() => ({ w: +document.getElementById("imp-w").value, out: document.getElementById("imp-out").textContent }));
    await bd.click("#imp-close");
    const z0 = s => +((s.match(/Z₀ ([\d.]+)/) || [])[1] || 0);
    check(z0(z1) > 60 && Math.abs(z0(fit.out) - 50) < 0.5 && fit.w > 2 && fit.w < 4, `Impedance calculator: 0.3 mm on the top of a 1.6 mm two-layer board is ${z0(z1)} Ω; 50 Ω needs ${fit.w} mm ("${fit.out.split("·")[0].trim()}")`);
    await bd.click("#btn-board"); await bd.click("#btn-rules"); await bd.click("#rules-add-pair");
    const opts = await bd.evaluate(() => [...document.querySelectorAll('#rules-pairs select[data-k="p"] option')].map(o => o.value).filter(Boolean));
    await bd.selectOption('#rules-pairs select[data-k="p"]', opts[0]); await bd.selectOption('#rules-pairs select[data-k="n"]', opts[1]);
    await bd.fill('#rules-pairs input[data-k="gap"]', "0.3"); await bd.dispatchEvent('#rules-pairs input[data-k="gap"]', "change"); await bd.waitForTimeout(50);
    const zd = await bd.evaluate(() => document.querySelector("#rules-pairs tr td:nth-child(6)").textContent);
    await bd.click("#rules-apply");
    const pairs = await bd.evaluate(() => BoardApp.state.board.rules.pairs);
    check(pairs.length === 1 && pairs[0].p === opts[0] && pairs[0].n === opts[1] && pairs[0].gap === 0.3 && /Ω/.test(zd), `Design rules: a differential pair (${JSON.stringify(pairs[0])}, Zdiff ${zd} on the top layer)`);
    await bd.evaluate(() => { BoardApp.state.board.rules.pairs = []; BoardApp.commit(); });
  }
  // a meander makes up a length group's target: a straight track out of a free pad, 6 mm more wanted
  {
    const mr = await bd.evaluate(() => {
      const S = BoardApp.state, o = S.board.outline, items = S.conn.items;
      const free = (p, x1, y1, x2, y2) => x1 > 1 && y1 > 1 && x2 < o.w - 1 && y2 < o.h - 1 && !items.some(it => (it.kind !== "pad" || it.pad !== p) && [[it.s[0], it.s[1]], [it.s[2], it.s[3]], [(it.s[0] + it.s[2]) / 2, (it.s[1] + it.s[3]) / 2]].some(([x, y]) => x > x1 - it.r - 1 && x < x2 + it.r + 1 && y > y1 - it.r - 1 && y < y2 + it.r + 1));
      const p = S.model.pads.find(q => q.net !== null && S.board.parts[q.part] && free(q, q.x + 1.5, q.y - 10, q.x + 34, q.y + 10));
      if (!p) return null;
      const name = S.model.names[p.net], len0 = BoardHs.netLengths(S.conn).get(p.net) || 0;
      S.board.tracks.push({ layer: "F.Cu", w: 0.3, pts: [[p.x, p.y], [p.x + 30, p.y]], net: name });
      S.board.rules.lengths = [{ name: "test", nets: [name], tol: 0.2, target: +(len0 + 36).toFixed(3) }]; BoardApp.commit();
      const ti = S.board.tracks.length - 1, before = BoardHs.netLengths(S.conn).get(p.net);
      BoardApp.addMeander(ti, 0);
      const after = BoardHs.netLengths(S.conn).get(p.net), st = document.getElementById("st-msg").textContent, pts = S.board.tracks[ti].pts.length;
      S.board.tracks.splice(ti, 1); S.board.rules.lengths = []; BoardApp.commit();
      return { before, after, target: len0 + 36, st, pts };
    });
    check(mr && Math.abs(mr.after - mr.target) < 0.05 && mr.pts > 2 && /Meander on/.test(mr.st), `Add a meander brings a net to its length group's target (${mr && mr.before.toFixed(2)} → ${mr && mr.after.toFixed(2)} mm of ${mr && mr.target.toFixed(2)}; "${mr && mr.st}")`);
  }

  // manufacturing outputs: the Gerber ZIP (the board is unfinished: confirm) and the print PDF
  bd.once("dialog", d => d.accept().catch(() => {}));
  await bd.click("#btn-export");
  const [zipDl] = await Promise.all([bd.waitForEvent("download"), bd.click("#ex-gerber")]);
  const zipBuf = await readFile(await zipDl.path());
  await bd.click("#btn-export");
  const [pdfDl] = await Promise.all([bd.waitForEvent("download"), bd.click("#ex-pdf")]);
  const pdfBuf = await readFile(await pdfDl.path());
  const zipNames = [...zipBuf.toString("latin1").matchAll(/[\w.-]+\.(?:gbr|drl|txt)/g)].map(m => m[0]);
  check(/gerbers\.zip$/.test(zipDl.suggestedFilename()) && zipBuf.slice(0, 2).toString() === "PK" && zipNames.some(n => /-B_Cu\.gbr$/.test(n)) && zipNames.some(n => /-PTH\.drl$/.test(n)) && /G36\*/.test(zipBuf.toString("latin1")),
    `Export → Gerber + drill files gives ${zipDl.suggestedFilename()} with the copper, mask, silkscreen, outline and drill files (the pour as a region)`);
  check(/-prints\.pdf$/.test(pdfDl.suggestedFilename()) && pdfBuf.slice(0, 4).toString() === "%PDF" && /\/Count 4/.test(pdfBuf.toString("latin1")), `Export → Print set gives a four-page PDF (${pdfDl.suggestedFilename()})`);
  // For the board maker…: JLCPCB's names, the check's lines show their spot, Use maker's limits, the ZIP
  {
    await bd.click("#btn-export"); await bd.click("#ex-maker");
    await bd.selectOption("#mk-maker", "jlcpcb");
    const ui = await bd.evaluate(() => ({ sum: document.getElementById("mk-sum").textContent, note: document.getElementById("mk-note").textContent, n: document.querySelectorAll("#mk-check .drc").length }));
    check(/JLCPCB, 2 layers: tracks and gaps from 0\.1 mm/.test(ui.sum) && /Protel/.test(ui.note), `For the board maker…: JLCPCB's limits for a 2-layer board and its file names (${ui.sum.slice(0, 90)}…)`);
    // a track thinner than JLCPCB makes: a line in the check that shows it on the board
    await bd.evaluate(() => { const S = BoardApp.state; S.board.tracks.push({ layer: "B.Cu", w: 0.05, pts: [[12, 12], [18, 12]] }); });
    await bd.selectOption("#mk-maker", "pcbway"); await bd.selectOption("#mk-maker", "jlcpcb");
    const before = await bd.evaluate(() => [BoardApp.state.view.ox, BoardApp.state.view.oy].join());
    const line = bd.locator("#mk-check .drc", { hasText: "Track 0.05 mm" });
    await line.click();
    const moved = await bd.evaluate(() => [BoardApp.state.view.ox, BoardApp.state.view.oy].join());
    check(await line.count() === 1 && moved !== before, "the check names a track thinner than JLCPCB makes, and its line shows the spot");
    await bd.evaluate(() => { const S = BoardApp.state; S.board.tracks.pop(); S.board.rules.clearance = 0.08; });
    await bd.selectOption("#mk-asm", "none");
    await bd.click("#mk-rules");
    check(await bd.evaluate(() => BoardApp.state.board.rules.clearance) === 0.1, "Use maker's limits raises a gap rule below JLCPCB's to 0.1 mm");
    await bd.evaluate(() => { BoardApp.state.board.rules.clearance = 0.4; BoardApp.analyse(); });
    bd.once("dialog", d => d.accept().catch(() => {}));
    const [mk] = await Promise.all([bd.waitForEvent("download"), bd.click("#mk-ok")]);
    const buf = await readFile(await mk.path()), names = [...buf.toString("latin1").matchAll(/[\w.-]+\.(?:GTL|GBL|GKO|drl|ipc|txt|pdf)/g)].map(m => m[0]);
    const ipc = await bd.evaluate(() => { const S = BoardApp.state, r = BoardMaker.readIpc356(BoardMaker.ipc356(S.board, S.model, {})); return [r.filter(x => x.ref !== "VIA").length, S.model.pads.filter(p => BoardFab.placedParts(S.board, S.model).has(p.part)).length]; });
    check(/-JLCPCB\.zip$/.test(mk.suggestedFilename()) && ["GTL", "GBL", "GKO", "ipc", "pdf"].every(e => names.some(n => n.endsWith("." + e))) && ipc[0] === ipc[1] && await bd.evaluate(() => BoardApp.state.board.fab.maker === "jlcpcb"),
      `Export ZIP: ${mk.suggestedFilename()} with Protel-named Gerbers, the drill files, the IPC-D-356 netlist (${ipc[0]} pads of ${ipc[1]}), the assembly PDF; the choice is kept with the board`);
  }
  // Panel: 2 × 2 copies with mouse bites, then this board's own Gerber ZIP added as a second board;
  // V-score refuses the mix; the panel ZIP holds the panel's files with the bites and tooling holes
  {
    await bd.click("#btn-export"); await bd.click("#ex-panel");
    await bd.waitForSelector("#panel-modal:not([hidden])");
    const p1 = await bd.evaluate(() => document.getElementById("panel-out").textContent);
    await bd.evaluate(async buf => { const files = await BoardPanel.unzip(new Uint8Array(buf)); BoardApp.panel.addFiles(files, "Copy"); }, [...zipBuf]);
    const p2 = await bd.evaluate(() => [BoardApp.state.board.panel.items.length, document.querySelectorAll("#panel-items tr[data-i]").length, document.getElementById("panel-out").textContent]);
    await bd.selectOption('#panel-items tr[data-i="1"] select', "1"); await bd.waitForTimeout(250);
    await bd.selectOption('#panel-modal [data-p="mode"]', "vscore"); await bd.waitForTimeout(250);
    const p3 = await bd.evaluate(() => [document.getElementById("panel-out").textContent, document.getElementById("panel-export").disabled]);
    await bd.selectOption('#panel-modal [data-p="mode"]', "bites"); await bd.waitForTimeout(250);
    bd.once("dialog", d => d.accept().catch(() => {}));
    const [pDl] = await Promise.all([bd.waitForEvent("download"), bd.click("#panel-export")]);
    const pText = (await readFile(await pDl.path())).toString("latin1");
    // the panel stays out of undo: Ctrl+Z after it does not take it away
    await bd.click("#panel-close");
    const kept = await bd.evaluate(() => { BoardApp.undo(); BoardApp.redo(); return BoardApp.state.board.panel.items.length; });
    check(/4 boards, \d+ tabs/.test(p1) && p2[0] === 2 && p2[1] === 2 && /5 boards/.test(p2[2]) && /cut through a board/.test(p3[0]) && p3[1] && /panel-gerbers\.zip$/.test(pDl.suggestedFilename()) && /-panel-Edge_Cuts\.gbr/.test(pText) && /MechanicalDrill,Breakout/.test(pText) && /MechanicalDrill,Tooling/.test(pText) && /FiducialPad,Panel/.test(pText) && kept === 2,
      `Export → Panel: 2 × 2 copies (${p1.split(".")[0]}), another board from its Gerber ZIP (${p2[2].split(".")[0]}), turned a quarter, V-score refuses the mix, and the panel ZIP has the edge, bites, tooling holes and fiducials (${pDl.suggestedFilename()}); undo leaves the panel alone`);
  }
  // KiCad: the board with its project, rules and footprints, as a ZIP (no question: it is finished there)
  await bd.click("#btn-export");
  const [kiDl] = await Promise.all([bd.waitForEvent("download"), bd.click("#ex-kicad")]);
  const kiText = (await readFile(await kiDl.path())).toString("utf8");
  check(/-kicad\.zip$/.test(kiDl.suggestedFilename()) && /\.kicad_pcb/.test(kiText) && /\(kicad_pcb \(version 20221018\)/.test(kiText) && /\.kicad_pro/.test(kiText) && /\.kicad_dru/.test(kiText) && /TubeAmpCAD\.pretty\/SOCKET-[\w-]+\.kicad_mod/.test(kiText) && /\(footprint "TubeAmpCAD:SOCKET-/.test(kiText),
    `Export → KiCad board gives ${kiDl.suggestedFilename()}: the .kicad_pcb, its project and rules, and the footprint library`);
  // 3D: the selected part turns in the inspector; the board in 3D (3 / Esc); STEP of board and parts
  await bd.locator('#parts .item', { hasText: "VL1" }).first().click();
  await bd.waitForTimeout(300);
  const gl = await bd.evaluate(() => !!document.createElement("canvas").getContext("webgl"));
  if (gl) {
    const pv1 = await bd.evaluate(() => { const v = BoardApp.preview(); return v && document.querySelector("#inspector .preview3d") ? { key: v.key, n: v.batches.length, glass: v.batches.some(b => b.k === "glass") } : null; });
    // a valve is offered the sockets of its own base: a real noval socket from the shop's list
    const real = await bd.evaluate(() => [...document.querySelector("#inspector select").options].map(o => o.value).find(v => /^SOCKET-B9A\./.test(v)));
    await bd.locator("#inspector select").first().selectOption(real);
    await bd.waitForTimeout(300);
    const pv2 = await bd.evaluate(() => BoardApp.preview() && BoardApp.preview().key);
    const others = await bd.evaluate(() => [...document.querySelector("#inspector select").options].map(o => o.value).filter(v => /^SOCKET-(B7G|B9D|OCTAL|UX4)/.test(v)));
    check(pv1 && pv1.n > 0 && pv1.glass && /SOCKET-B9A/.test(pv1.key) && real && pv2 && pv2.includes(real) && !others.length, `the inspector shows the part in 3D (${pv1 && pv1.key}) and follows a footprint change (${pv2}); no socket of another base offered (${others})`);
    await bd.keyboard.press("Control+z");
    await bd.click("#btn-view"); await bd.click("#btn-3d"); await bd.waitForTimeout(400);
    const v3 = await bd.evaluate(() => { const v = BoardApp.viewer(); return { shown: !document.getElementById("view3d").hidden, kinds: v ? [...new Set(v.batches.map(b => b.k))].sort().join(",") : "" }; });
    // in 3D the layout's editing tools are hidden; back in the layout they return
    const hid = await bd.evaluate(() => ["#btn-undo", '.tools [data-tool="route"]', "#layer", "#btn-autoroute"].map(q => document.querySelector(q).offsetParent === null));
    check(hid.every(Boolean), `the 3D view hides the editing tools (undo, tools, layer, auto-route): ${hid}`);
    await bd.click('[data-view="bottom"]'); await bd.locator("#gl3d").focus().catch(() => {}); await bd.keyboard.press("Escape");
    const back = await bd.evaluate(() => document.querySelector('.tools [data-tool="route"]').offsetParent !== null);
    check(v3.shown && v3.kinds === "bottom,glass,solid,top" && await bd.evaluate(() => document.getElementById("view3d").hidden) && back, `3D shows the board (textured top and bottom), the parts and the valves' glass (${v3.kinds}); Esc goes back to the layout`);
    // the thermal map: needs the simulation's dissipations; colours the view, shows its scale and the part's card; T switches it
    await cad.evaluate(() => TubeCAD.runSim("full"));
    await bd.waitForFunction(() => BoardApp.state.netlist && BoardApp.state.netlist.heat && Object.keys(BoardApp.state.netlist.heat).length > 0, null, { timeout: 30000 }).catch(() => {});
    const th = await bd.evaluate(() => {
      const S = BoardApp.state, heat = S.netlist.heat; BoardApp.open3D();
      S.netlist.heat = undefined; const refused = BoardApp.thermal(true) === false && document.getElementById("th-panel").hidden; S.netlist.heat = heat;
      const on = BoardApp.thermal(true), r = BoardApp.thermalResult() || {}, v = BoardApp.viewer(), hot = (r.parts || []).filter(p => p.t !== null).sort((a, b) => b.t - a.t)[0];
      return { refused, on, ok: r.ok, total: r.total, max: r.boardMax, amb: r.ambient, bal: r.balance, hot: hot && { ref: hot.ref, t: hot.t }, flat: v.flat, panel: !document.getElementById("th-panel").hidden, sum: document.getElementById("th-sum").textContent, active: document.getElementById("v3-thermal").classList.contains("active"), glass: v.batches.some(b => b.k === "glass") };
    });
    check(th.refused && th.on && th.ok && th.total > 0.5 && th.max > th.amb + 1 && th.max < 250 && Math.abs(th.bal) < 0.01 * th.total && th.hot && th.hot.t > th.max - 60 && th.panel && th.active && th.flat > 0 && !th.glass && /Heat on the board/.test(th.sum),
      `the thermal map asks for a simulation first, then colours the 3D view: ${th.total && th.total.toFixed(1)} W, board up to ${th.max && th.max.toFixed(0)} °C at ${th.amb} °C, hottest part ${th.hot && th.hot.ref} ${th.hot && th.hot.t.toFixed(0)} °C`);
    // the card of the part under the pointer; a warmer ambient is saved with the board and warms the map
    const spot = await bd.evaluate(() => { const v = BoardApp.viewer(), r = BoardApp.thermalResult(), rc = document.getElementById("gl3d").getBoundingClientRect(), boxes = r.parts.map(p => p.box && { x0: p.box.x0, x1: p.box.x1, y0: -p.box.y1, y1: -p.box.y0, z0: p.box.z0, z1: p.box.z1 }); v.view("top"); for (let y = 70; y < rc.height - 10; y += 5) for (let x = 260; x < rc.width - 10; x += 5) { const k = v.pick(x, y, boxes); if (k >= 0 && r.parts[k].p > 0) return { x: rc.left + x, y: rc.top + y, ref: r.parts[k].ref }; } return null; });
    if (spot) { await bd.mouse.move(spot.x, spot.y); await bd.mouse.move(spot.x + 1, spot.y + 1); await bd.waitForTimeout(150); }
    const card = await bd.evaluate(() => (document.getElementById("th-card").hidden ? "" : document.getElementById("th-card").innerText));
    check(spot && card.includes(spot.ref) && /Heat: /.test(card) && /°C/.test(card) && /Mounted: /.test(card), `hovering ${spot && spot.ref} in the thermal map shows its card (${card.replace(/\n/g, " | ").slice(0, 110)})`);
    await bd.evaluate(() => { const el = document.getElementById("th-amb"); el.value = "55"; el.onchange(); });
    await bd.waitForTimeout(700);
    const th2 = await bd.evaluate(() => ({ amb: BoardApp.state.board.thermal && BoardApp.state.board.thermal.ambient, max: BoardApp.thermalResult().boardMax }));
    await cad.waitForFunction(() => TubeCAD.state.board && TubeCAD.state.board.thermal && TubeCAD.state.board.thermal.ambient === 55, null, { timeout: 4000 }).catch(() => {});
    check(th2.amb === 55 && th2.max > th.max + 8 && await cad.evaluate(() => !!(TubeCAD.state.board.thermal && TubeCAD.state.board.thermal.ambient === 55)), `55 °C ambient is kept with the board and warms the map (board up to ${th2.max.toFixed(0)} °C)`);
    await bd.locator("#gl3d").focus().catch(() => {}); await bd.keyboard.press("t"); await bd.waitForTimeout(250);
    const off = await bd.evaluate(() => ({ panel: document.getElementById("th-panel").hidden, glass: BoardApp.viewer().batches.some(b => b.k === "glass"), flat: BoardApp.viewer().flat }));
    check(off.panel && off.glass && !off.flat, "T switches the thermal map off: the parts' own colours and the glass are back");
    // the board for MöbiusCAD: Export ▾ → MöbiusCAD assembly (ZIP) saves the folder: a part file per drawing (equal parts of one value share one),
    // the assembly linking them by path and SHA-256, and a thermal study with every part's heat and the board's copper map
    const [mzip] = await Promise.all([bd.waitForEvent("download"), bd.evaluate(() => document.getElementById("ex-mcad-zip").click())]);
    const mpk = await bd.evaluate(() => {
      const pk = BoardApp.mcadPack(), a = pk.asm, st = a.studies && a.studies[0], l = st && st.loads[0], r = BoardApp.thermalResult();
      const refs = new Set(a.components.slice(1).map(c => c.name)), shared = pk.parts.filter(p => p.refs.length > 1).length,
        valOf = ref => (BoardApp.state.model.parts.find(g => g.ref === ref) || {}).value || "", sameValue = pk.parts.every(p => p.refs.every(ref => valOf(ref) === valOf(p.refs[0])));
      return { name: pk.name, files: Object.keys(pk.files).length, comps: a.components.length, parts: Object.keys(a.parts).length, shared, sameValue,
        linked: Object.values(a.parts).every(p => pk.files[p.link.path] && p.link.hash === BoardMcad.sha256(pk.files[p.link.path])),
        heat: l ? l.parts.reduce((s, p) => s + p.p, 0) : 0, total: r ? r.parts.reduce((s, p) => s + p.p + p.heater, 0) : -1, onComps: l ? l.parts.every(p => p.comps.every(id => a.components.some(c => c.id === id))) && l.parts.filter(p => p.p > 0.05 && p.comps.length).length > 0 : false,
        map: !!(st && st.comps.c_board.board.map && st.comps.c_board.board.map.cov.length >= 2), placed: [...refs].every(ref => BoardApp.state.model.parts.some(g => g.ref === ref)), mats: Object.values(a.parts).every(p => Object.values(p.doc.bodies).every(b => b.material && b.material.k > 0)) };
    });
    check(mzip.suggestedFilename() === mpk.name + "-mobiuscad.zip" && mpk.files === mpk.parts + 1 && mpk.comps >= mpk.parts && mpk.sameValue && mpk.linked && mpk.placed && mpk.onComps && mpk.map && mpk.mats && Math.abs(mpk.heat - mpk.total) < 0.05,
      `Export ▾ → MöbiusCAD assembly (ZIP) saves ${mzip.suggestedFilename()}: ${mpk.comps} components from ${mpk.parts} part files (${mpk.shared} shared by equal parts of one value), every link's hash right, a thermal study of ${mpk.heat.toFixed(1)} W (map ${mpk.total.toFixed(1)} W) with the board's copper map ${JSON.stringify({ linked: mpk.linked, placed: mpk.placed, onComps: mpk.onComps, map: mpk.map, mats: mpk.mats })}`);
    await bd.evaluate(() => { BoardApp.thermal(false); delete BoardApp.state.board.thermal; BoardApp.commit(); BoardApp.close3D(); });
    // the map in the layout: View ▾ → Thermal overlay shows its scale; its findings join the check list, by the board's own limit
    const ov = await bd.evaluate(() => {
      const S = BoardApp.state; document.getElementById("btn-thermal2d").click();
      const r = BoardApp.thermalCheck(), box = document.getElementById("th2d"), base = S.drc.filter(d => d.kind === "thermal").length;
      S.board.rules.boardTmax = Math.floor(r.boardMax) - 5; BoardApp.commit(); BoardApp.thermalCheck();
      const notes = S.drc.filter(d => d.kind === "thermal"), heat = S.drc.filter(d => d.kind === "heat").length;
      const out = { on: document.getElementById("btn-thermal2d").classList.contains("active"), legend: !box.hidden && /Thermal overlay/.test(box.textContent) && box.textContent.includes(Math.round(r.boardMax) + " °C"), base, notes: notes.map(d => d.msg), heat,
        listed: [...document.querySelectorAll("#drc *")].some(el => /^The board reaches/.test(el.textContent)), max: r.boardMax, caps: r.parts.filter(p => p.life !== undefined).length };
      delete S.board.rules.boardTmax; S.board.rules.boardTmax = 105; document.getElementById("btn-thermal2d").click(); BoardApp.commit();
      return Object.assign(out, { off: box.hidden });
    });
    check(ov.on && ov.legend && ov.off && ov.heat === 0 && ov.notes.some(m => /^The board reaches \d+ °C/.test(m)) && ov.listed,
      `Thermal overlay shows its scale in the layout (board up to ${ov.max && ov.max.toFixed(0)} °C); with the limit under that, the check list says "${(ov.notes[0] || "").slice(0, 60)}…"`);
  } else check(true, "this browser has no WebGL here: the 3D checks are skipped");
  await bd.click("#btn-export");
  const [stepDl] = await Promise.all([bd.waitForEvent("download"), bd.click("#ex-step")]);
  const stepTxt = (await readFile(await stepDl.path())).toString("latin1");
  const nSolids = (stepTxt.match(/MANIFOLD_SOLID_BREP\(/g) || []).length;
  check(/\.step$/.test(stepDl.suggestedFilename()) && stepTxt.startsWith("ISO-10303-21;") && /AUTOMOTIVE_DESIGN/.test(stepTxt) && nSolids > 20 && /END-ISO-10303-21;\s*$/.test(stepTxt), `Export → 3D model (STEP) gives ${stepDl.suggestedFilename()} with ${nSolids} solids (AP214)`);
  // routing that joins up: a clean board with three parts of one net, routed with the mouse
  {
    const saved = await bd.evaluate(() => JSON.stringify(BoardApp.state.board));
    const ids = await bd.evaluate(() => {
      const S = BoardApp.state, c = {}, two = r => S.model.pads.filter(p => p.ref === r).length === 2;
      S.model.pads.forEach(p => { if (p.net !== null && p.netName !== "GND") (c[p.net] = c[p.net] || []).push(p); });
      const e = Object.values(c).find(l => l.length >= 2 && l.every(p => two(p.ref)) && new Set(l.map(p => p.ref)).size === l.length);
      if (!e) return null;
      S.board.tracks = []; S.board.vias = []; S.board.zones = []; S.board.keepouts = []; S.board.holes = []; S.board.texts = [];
      S.board.outline = { w: 200, h: 150, r: 0 };
      Object.values(S.board.parts).forEach((bp, n) => { bp.x = 10 + (n % 10) * 25; bp.y = 260 + Math.floor(n / 10) * 30; bp.rot = 0; bp.side = "F"; delete bp.locked; });
      // the first part placed off the 1.27 mm grid (as tube sockets' pins are), the second clear of it
      const [p, q] = e; Object.assign(S.board.parts[p.part], { x: 40.3, y: 30.2 }); Object.assign(S.board.parts[q.part], { x: 100, y: 60 });
      BoardApp.commit(); BoardApp.fit(); return [p.ref + "-" + p.num, q.ref + "-" + q.num];
    });
    if (!ids) check(false, "the test circuit has a net on two two-pin parts");
    else {
      Object.assign(cv, await bd.locator("#pcb").boundingBox());
      const padXY = id => bd.evaluate(id => { const p = BoardApp.state.model.pads.find(q => q.ref + "-" + q.num === id); return [p.x, p.y]; }, id);
      const [A, Bq] = [await padXY(ids[0]), await padXY(ids[1])];
      const click = async (x, y) => { const q = await at(x, y); await bd.mouse.move(q[0], q[1], { steps: 3 }); await bd.mouse.click(q[0], q[1]); await bd.waitForTimeout(40); };
      const tracks = () => bd.evaluate(() => BoardApp.state.board.tracks.map(t => t.pts));
      const un0 = await bd.evaluate(() => BoardApp.state.conn.unrouted);
      await bd.locator("#pcb").focus(); await bd.keyboard.press("x");
      // corners clicked a little off the pad's axis line up with it: no jog at the off-grid pad
      await click(A[0], A[1]); await click(A[0] + 0.4, A[1] - 12); await click(Bq[0] - 0.3, A[1] - 12); await click(Bq[0], Bq[1]);
      const t1 = await tracks(), un1 = await bd.evaluate(() => BoardApp.state.conn.unrouted);
      const ortho = t1.length === 1 && t1[0].every((p, k) => !k || Math.abs(p[0] - t1[0][k - 1][0]) < 1e-6 || Math.abs(p[1] - t1[0][k - 1][1]) < 1e-6);
      check(ortho && un1 === un0 - 1 && t1[0].length === 4, `a track from an off-grid pad runs straight out of it and into the other pad, no jogs (${JSON.stringify(t1[0])})`);
      // a second track from the middle of the first (off the grid) ends on it again: both joined, nothing left dangling
      const run = t1[0][1], mid = [(t1[0][1][0] + t1[0][2][0]) / 2 + 0.3, run[1] + 0.2];
      await click(mid[0], mid[1]); await click(mid[0], run[1] - 8); await click(mid[0] + 10, run[1] - 8); await click(mid[0] + 10.2, run[1] + 0.3);
      const t2 = await tracks(), st = await bd.evaluate(() => ({ route: !!BoardApp.state.route, dangling: BoardApp.state.drc.filter(d => d.kind === "dangling").length }));
      const on = p => Math.abs(p[1] - run[1]) < 1e-6 && p[0] > t1[0][1][0] && p[0] < t1[0][2][0];
      check(t2.length === 2 && on(t2[1][0]) && on(t2[1][t2[1].length - 1]) && !st.route && st.dangling === 0, `a route starts on a track and ends on a track exactly on their centre lines, and finishes there (${JSON.stringify(t2[1])})`);
      await bd.keyboard.press("Control+z");
      // a corner clicked on copper already joined to the route's start is a corner: ending there would join nothing
      const nT = (await tracks()).length;
      await click(Bq[0], Bq[1]); await click(mid[0], run[1]);
      const stay = await bd.evaluate(() => ({ open: !!BoardApp.state.route, n: BoardApp.state.route ? BoardApp.state.route.pts.length : 0 }));
      await bd.keyboard.press("Escape"); if ((await tracks()).length > nT) await bd.keyboard.press("Control+z");
      check(stay.open && stay.n >= 2 && (await tracks()).length === nT, `a route from a routed pad crosses its own track without ending there (${JSON.stringify(stay)})`);
      // V drops a via and goes on on the other layer; Esc right after it takes the unused via back
      const v0 = await bd.evaluate(() => BoardApp.state.board.vias.length);
      await click(Bq[0], Bq[1]); await click(Bq[0] + 8, Bq[1] + 8); await bd.keyboard.press("v");
      const mid1 = await bd.evaluate(() => ({ vias: BoardApp.state.board.vias.length, layer: BoardApp.state.route && BoardApp.state.route.layer }));
      // the route goes on from its own via on the other layer
      await click(Bq[0] + 16, Bq[1] + 8);
      const goes = await bd.evaluate(() => BoardApp.state.route && BoardApp.state.route.pts.length);
      await bd.keyboard.press("Backspace");
      await bd.keyboard.press("Escape");
      const end1 = await bd.evaluate(() => ({ vias: BoardApp.state.board.vias.length, tracks: BoardApp.state.board.tracks.length }));
      if (end1.tracks > nT) await bd.keyboard.press("Control+z");
      await bd.evaluate(() => BoardApp.setLayer("F.Cu"));
      check(mid1.vias === v0 + 1 && mid1.layer === "B.Cu" && goes >= 2 && end1.vias === v0, `V places a via and switches the route to B.Cu, the route goes on from its own via; Esc right after it removes the unused via (${JSON.stringify({ mid1, goes, end1 })})`);
      // dragging the second part: the track's end follows its pad, the connection holds
      await bd.keyboard.press("Escape"); await bd.keyboard.press("s");
      const body = await bd.evaluate(id => { const g = BoardApp.state.model.parts.find(g => g.ref === id.split("-")[0]); const b = g.fp.box; const p = BoardCore.place([(b[0] + b[2]) / 2, b[3] - 0.6], g.place); return p; }, ids[1]);
      const d0 = await at(body[0], body[1]), d1 = await at(body[0] + 6.35, body[1] + 6.35);
      await bd.mouse.move(d0[0], d0[1]); await bd.mouse.down(); await bd.mouse.move(d1[0], d1[1], { steps: 4 }); await bd.mouse.up(); await bd.waitForTimeout(100);
      const B2 = await padXY(ids[1]), t3 = await tracks(), un3 = await bd.evaluate(() => BoardApp.state.conn.unrouted);
      const end = t3[0][t3[0].length - 1];
      check(Math.hypot(B2[0] - Bq[0], B2[1] - Bq[1]) > 5 && Math.hypot(end[0] - B2[0], end[1] - B2[1]) < 1e-3 && un3 === un1, `moving a part takes the ends of its tracks along (pad ${Bq} → ${B2}); still connected`);
      // straight first would cross the part's own other pad: the diagonal-first way is taken by itself
      await bd.evaluate(() => { BoardApp.state.board.tracks = []; BoardApp.commit(); });
      const other = await bd.evaluate(id => { const [ref, num] = id.split("-"); const p = BoardApp.state.model.pads.find(q => q.ref === ref && q.num !== num); return [p.x, p.y]; }, ids[0]);
      const far = [A[0] + 2 * (other[0] - A[0]) + 12, A[1] + 12];
      await bd.locator("#pcb").focus(); await bd.keyboard.press("x"); await click(A[0], A[1]); const fq = await at(far[0], far[1]); await bd.mouse.move(fq[0], fq[1], { steps: 3 });
      const auto = await bd.evaluate(() => ({ bad: BoardApp.state.routeBad, msg: document.getElementById("st-msg").textContent }));
      await bd.keyboard.press("Escape");
      check(!auto.bad, `the route bends the other way round by itself when straight-first would pass the part's own other pad (${auto.bad ? auto.bad.what : "clear"})`);
    }
    await bd.evaluate(b => { BoardApp.state.board = JSON.parse(b); BoardApp.commit(); BoardApp.fit(); }, saved);
  }
  // SMD: the inspector's checkbox puts a resistor on its chip footprint, pads on the top copper only
  {
    await bd.evaluate(() => { const S = BoardApp.state, g = S.model.parts.find(x => x.type === "resistor"); S.sel = { kind: "part", key: g.key }; BoardApp.commit(); });
    const box = bd.locator("#inspector .row", { hasText: "SMD" }).locator("input[type=checkbox]");
    await box.check();
    const on = await bd.evaluate(() => { const S = BoardApp.state, g = S.model.parts.find(x => x.key === S.sel.key), pads = S.model.pads.filter(p => p.part === g.key);
      return { fp: g.fp.name, layers: [...new Set(pads.map(p => p.layers.join("+")))].join(), files: Object.keys(BoardApp.fabFiles()).filter(n => /Paste|pos\.csv/.test(n)).length, list: [...document.querySelectorAll("#inspector select")][0].options.length && [...[...document.querySelectorAll("#inspector select")][0].options].every(o => /^CHIP-/.test(o.value)) }; });
    check(/^CHIP-\d{4}$/.test(on.fp) && on.layers === "F.Cu" && on.files >= 2 && on.list, `SMD in the inspector: ${on.fp}, pads on ${on.layers}, the footprint list holds chips only, paste layer and placement file in the Gerbers`);
    await bd.locator("#inspector .row", { hasText: "SMD" }).locator("input[type=checkbox]").uncheck();
    const off = await bd.evaluate(() => { const S = BoardApp.state; return S.model.parts.find(x => x.key === S.sel.key).fp.name; });
    check(/^AXIAL-/.test(off), `unticked, it is back on its through-hole footprint (${off})`);
  }
  // vertical mounting: the inspector's Mounting stands a routed resistor up; its pads close in to the
  // worked-out pitch and the track ends on them follow (nothing unrouted); Shift+V lays it down again
  {
    const state = () => bd.evaluate(() => { const S = BoardApp.state, g = S.model.parts.find(x => x.key === S.sel.key), pads = S.model.pads.filter(p => p.part === g.key);
      const ends = S.board.tracks.reduce((n, t) => n + [t.pts[0], t.pts[t.pts.length - 1]].filter(e => pads.some(p => Math.hypot(p.x - e[0], p.y - e[1]) < 0.01)).length, 0);
      return { fp: g.fp.name, pitch: +Math.hypot(pads[1].x - pads[0].x, pads[1].y - pads[0].y).toFixed(3), ends, nets: pads.map(p => p.netName).join(), note: (document.getElementById("stand-note") || {}).textContent || "" }; });
    await bd.evaluate(() => { const S = BoardApp.state, g = S.model.parts.find(x => x.type === "resistor" && S.board.tracks.some(t => S.model.pads.some(p => p.part === x.key && Math.hypot(p.x - t.pts[0][0], p.y - t.pts[0][1]) < 0.01))); S.sel = { kind: "part", key: g.key }; BoardApp.commit(); });
    const h = await state();
    await bd.locator("#inspector .row", { hasText: "Mounting" }).locator("select").selectOption("V");
    const v = await state();
    check(/^AXIAL-V-D/.test(v.fp) && v.pitch < h.pitch && v.ends === h.ends && h.ends > 0 && v.nets === h.nets && /Standing: lead spacing [\d.]+ mm, height [\d.]+ mm/.test(v.note),
      `Mounting: Vertical stands the resistor up (${h.fp} ${h.pitch} mm → ${v.fp} ${v.pitch} mm), its ${v.ends} track ends follow the pads, nets ${v.nets}; "${v.note}"`);
    await bd.locator("#pcb").focus(); await bd.keyboard.press("Shift+V");
    const back = await state(), tool = await bd.evaluate(() => BoardApp.state.tool);
    check(back.fp === h.fp && back.pitch === h.pitch && back.ends === h.ends && tool !== "via", `Shift+V on the selected resistor lays it down again (${back.fp}, ${back.ends} track ends on its pads), not the via tool (${tool})`);
    await bd.evaluate(() => { BoardApp.state.sel = null; BoardApp.commit(); }); await bd.keyboard.press("Shift+V");
    check(await bd.evaluate(() => BoardApp.state.tool) === "via", "with nothing selected Shift+V is still the via tool");
    await bd.keyboard.press("Escape");
  }
  // construction geometry: offsets of two board edges typed in the HUD, a hole on their crossing
  // that follows the board when it is resized, nothing of it in the Gerbers, clear and undo
  {
    await bd.evaluate(() => { BoardApp.setTool("select"); BoardApp.state.sel = null; BoardApp.fit(); }); await bd.waitForTimeout(100);
    Object.assign(cv, await bd.locator("#pcb").boundingBox());
    const o = await bd.evaluate(() => ({ ...BoardApp.state.board.outline })), n0 = await bd.evaluate(() => BoardApp.state.board.construct.items.length);
    await bd.locator("#pcb").focus(); await bd.keyboard.press("o");
    let p = await at(o.w * 0.4, o.h); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
    await bd.keyboard.type("35"); await bd.keyboard.press("Backspace"); await bd.keyboard.press("Enter");   // a 3 typed goes into the box, not to the 3D view
    p = await at(o.w, o.h * 0.4); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
    await bd.keyboard.type("6"); await bd.keyboard.press("Enter");
    const items = await bd.evaluate(() => BoardApp.state.board.construct.items.slice(-2)), v3 = await bd.evaluate(() => document.getElementById("view3d").hidden);
    check(items.length === 2 && items[0].k === "offset" && items[0].d === 3 && items[0].of.k === 0 && items[1].d === 6 && items[1].of.k === 1 && v3, `Construct: O, a click on the bottom edge, 3 typed, Enter: an offset 3 mm in; the right edge 6 mm (${JSON.stringify(items.map(i => [i.of.k, i.d]))}), and typing 3 did not open the 3D view`);
    await bd.keyboard.press("h");
    p = await at(o.w - 6.3, o.h - 3.2); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
    const hole = await bd.evaluate(() => { const h = BoardApp.state.board.holes.slice(-1)[0]; return { x: h.x, y: h.y, t: h.at && h.at.ref.t, insp: document.getElementById("inspector").textContent }; });
    check(Math.abs(hole.x - (o.w - 6)) < 1e-6 && Math.abs(hole.y - (o.h - 3)) < 1e-6 && hole.t === "x" && /Tied to the construction/.test(hole.insp), `the hole tool sticks to the crossing of the two offsets and ties the hole to it (${hole.x}, ${hole.y}: ${hole.t})`);
    // a wider and taller board (Board setup): the offsets and the hole follow the bottom-right corner
    await bd.keyboard.press("Escape"); await bd.click("#btn-board"); await bd.click("#btn-setup");
    await bd.fill('#setup-modal [data-o="w"]', String(o.w + 20)); await bd.fill('#setup-modal [data-o="h"]', String(o.h + 10)); await bd.click("#setup-apply");
    const moved = await bd.evaluate(() => { const S = BoardApp.state, h = S.board.holes.find(q => q.at && q.at.ref.t === "x"); return { x: h.x, Y: S.board.outline.h - h.y, w: S.board.outline.w }; });
    check(Math.abs(moved.x - (o.w + 20 - 6)) < 1e-6 && Math.abs(moved.Y - 3) < 1e-6, `resized 20 mm wider and 10 mm taller, the hole is still 6 mm from the right edge and 3 mm above the bottom (${moved.x.toFixed(2)}, Y ${moved.Y.toFixed(2)})`);
    // the construction never reaches the manufacturing files; Clear keeps the holes where they are; Ctrl+Z brings it back
    const fab = await bd.evaluate(() => JSON.stringify(BoardApp.fabFiles()));
    await bd.click("#btn-cons"); await bd.click("#mi-cclear");
    const cleared = await bd.evaluate(() => ({ n: BoardApp.state.board.construct.items.length, tied: BoardApp.state.board.holes.filter(h => h.at).length }));
    const fab2 = await bd.evaluate(() => JSON.stringify(BoardApp.fabFiles()));
    await bd.locator("#pcb").focus(); await bd.keyboard.press("Control+z");
    const back = await bd.evaluate(() => BoardApp.state.board.construct.items.length);
    check(cleared.n === 0 && fab === fab2 && back === n0 + 2, `the Gerbers and drill files are the same with and without the construction; Clear removes it (${cleared.n} left, ${cleared.tied} holes tied) and Ctrl+Z brings back ${back}`);
    await bd.keyboard.press("Escape");
  }
  // driving dimensions: a resistor dimensioned from the board's bottom-left corner moves there (its
  // tracks following) and keeps that X when dragged; the value changed in the inspector; Align
  // horizontally; nothing of it in the Gerbers; Clear and undo
  {
    await bd.evaluate(() => { BoardApp.setTool("select"); BoardApp.state.sel = null; BoardApp.fit(); }); await bd.waitForTimeout(100);
    Object.assign(cv, await bd.locator("#pcb").boundingBox());
    const o = await bd.evaluate(() => ({ ...BoardApp.state.board.outline }));
    const rs = await bd.evaluate(() => { const S = BoardApp.state; return S.model.parts.filter(g => g.type === "resistor" && g.place && !S.board.parts[g.key].locked).slice(0, 2).map(g => ({ key: g.key, ref: g.ref, x: g.place.x, y: g.place.y })); });
    const un0 = await bd.evaluate(() => BoardApp.state.conn.unrouted);
    const part = k => bd.evaluate(k => { const S = BoardApp.state, p = S.board.parts[k]; return { x: p.x, y: p.y, un: S.conn.unrouted, dims: (S.board.dims || { items: [] }).items.length }; }, k);
    await bd.locator("#pcb").focus(); await bd.keyboard.press("d");
    const tb = await bd.evaluate(() => ({ tool: BoardApp.state.tool, btn: !!document.querySelector('header .tools > [data-tool="dim"]') }));
    let p = await at(0, o.h); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
    p = await at(rs[0].x, rs[0].y); await bd.mouse.move(p[0], p[1]); await bd.mouse.click(p[0], p[1]);
    p = await at(rs[0].x / 2, o.h + 6); await bd.mouse.move(p[0], p[1], { steps: 3 });
    const hud = await bd.evaluate(() => !document.getElementById("dhud").hidden && document.getElementById("dhud").textContent);
    await bd.keyboard.type("40"); await bd.keyboard.press("Enter");
    const d = await bd.evaluate(() => BoardApp.state.board.dims.items.slice(-1)[0]), a = await part(rs[0].key);
    const still = await bd.evaluate(() => BoardApp.state.tool);
    check(tb.tool === "dim" && tb.btn && still === "dim" && /Horizontal/.test(hud || "") && d && d.k === "dx" && d.v === 40 && d.a.t === "board" && d.b.t === "part" && Math.abs(a.x - 40) < 1e-6 && a.un === un0,
      `D (a toolbar button too), the board's corner, ${rs[0].ref}, placed below, 40 typed: a horizontal dimension and ${rs[0].ref} moves to X 40 (${a.x}), its tracks following (${a.un} to route, ${un0} before); the tool stays on (${still})`);
    // still in the tool: drag the value to move the dimension line, click it to type a new value in the box on it
    const lblAt = () => bd.evaluate(() => { const q = BoardApp.state.dboxes.slice(-1)[0]; return BoardApp.toScreen(q.box[0] + q.box[2] / 2, q.box[1] + q.box[3] / 2); });
    let L0 = await lblAt(); const o0 = d.o, Ls = L0.slice();
    await bd.mouse.move(cv.x + L0[0], cv.y + L0[1]); await bd.mouse.down(); await bd.mouse.move(cv.x + L0[0] + 70, cv.y + L0[1] - 40, { steps: 6 }); await bd.mouse.up();
    await bd.waitForTimeout(80); const s1 = await bd.evaluate(() => BoardApp.state.board.dims.items.slice(-1)[0].s), L1 = await lblAt();
    const o1 = await bd.evaluate(() => BoardApp.state.board.dims.items.slice(-1)[0].o), tool1 = await bd.evaluate(() => BoardApp.state.tool);
    L0 = await lblAt(); await bd.mouse.click(cv.x + L0[0], cv.y + L0[1]);
    const box = await bd.evaluate(() => { const h = document.getElementById("dmod"), i = h.querySelector("input"); return !h.hidden && i && document.activeElement === i ? i.value : null; });
    await bd.keyboard.press("Control+a"); await bd.keyboard.type("45"); await bd.keyboard.press("Enter");
    const v45 = await part(rs[0].key);
    check(Math.abs(o1 - o0) > 2 && s1 > 1 && Math.abs(L1[0] - Ls[0] - 70) < 3 && Math.abs(L1[1] - Ls[1] + 40) < 3 && tool1 === "dim" && box === "40.00" && Math.abs(v45.x - 45) < 1e-6 && v45.dims === 1,
      `in the Dimension tool a drag of the value up and to the right puts it there (offset ${o0} → ${o1}, along the line ${s1} mm; moved ${(L1[0] - Ls[0]).toFixed(0)}, ${(L1[1] - Ls[1]).toFixed(0)} px); a click opens the Modify box on it (${box}), 45 Enter moves ${rs[0].ref} to X 45 (${v45.x})`);
    await bd.keyboard.press("Escape"); const t2 = await bd.evaluate(() => BoardApp.state.tool);
    if (t2 !== "select") await bd.evaluate(() => BoardApp.setTool("select"));
    p = await at(a.x, a.y); await bd.mouse.move(p[0], p[1]); await bd.mouse.down(); await bd.mouse.move(p[0] + 40, p[1] + 30, { steps: 6 }); await bd.mouse.up();
    const dr = await part(rs[0].key);
    check(Math.abs(dr.x - 45) < 1e-6 && Math.abs(dr.y - a.y) > 1, `dragged, ${rs[0].ref} keeps X 45 (${dr.x}) and moves up or down freely (Y ${a.y} → ${dr.y})`);
    const lbl = await bd.evaluate(() => { const q = BoardApp.state.dboxes.slice(-1)[0]; return BoardApp.toScreen(q.box[0] + q.box[2] / 2, q.box[1] + q.box[3] / 2); });
    await bd.mouse.click(cv.x + lbl[0], cv.y + lbl[1]);
    check(t2 === "select", `Esc with nothing half-made leaves the Dimension tool (${t2})`);
    const insp = await bd.evaluate(() => BoardApp.state.sel && BoardApp.state.sel.kind === "dim" && document.getElementById("inspector").textContent);
    const inp = bd.locator("#inspector [data-dimval] input"); await inp.fill("50"); await inp.press("Enter");
    const v50 = await part(rs[0].key);
    check(/Horizontal dimension/.test(insp || "") && Math.abs(v50.x - 50) < 1e-6, `a click on its value selects it; 50 in the inspector moves ${rs[0].ref} to X 50 (${v50.x})`);
    await bd.evaluate(rs => { const S = BoardApp.state; S.sel = { kind: "multi", parts: rs.map(r => r.key), tracks: [], vias: [], texts: [], holes: [] }; BoardApp.commit(); }, rs);
    await bd.click("#btn-cons"); await bd.click('[data-dalign="hz"]');
    const al = await Promise.all(rs.map(r => part(r.key)));
    check(Math.abs(al[0].y - al[1].y) < 1e-6 && al[1].dims === 2, `Align horizontally: ${rs[1].ref} level with ${rs[0].ref} (Y ${al[1].y} = ${al[0].y}), ${al[1].dims} dimensions`);
    const fab = await bd.evaluate(() => JSON.stringify(BoardApp.fabFiles()));
    await bd.evaluate(() => { BoardApp.state.sel = null; BoardApp.commit(); });
    await bd.click("#btn-cons"); await bd.click("#mi-dclear");
    const fab2 = await bd.evaluate(() => JSON.stringify(BoardApp.fabFiles())), cl = await part(rs[0].key);
    await bd.locator("#pcb").focus(); await bd.keyboard.press("Control+z");
    const back = await part(rs[0].key);
    check(cl.dims === 0 && fab === fab2 && Math.abs(cl.x - 50) < 1e-6 && back.dims === 2, `the Gerbers are the same with and without the dimensions; Clear removes them (${cl.dims} left, ${rs[0].ref} stays at X ${cl.x}) and Ctrl+Z brings back ${back.dims}`);
    // Measure (Shift+D) between the board's top-left corner and a pad: Enter keeps it as a dimension
    await bd.keyboard.press("Escape"); await bd.keyboard.press("Shift+D");
    const pad = await bd.evaluate(k => { const q = BoardApp.state.model.pads.find(p => p.part === k); return [q.x, q.y]; }, rs[1].key);
    p = await at(0, 0); await bd.mouse.click(p[0], p[1]); p = await at(pad[0], pad[1]); await bd.mouse.click(p[0], p[1]);
    const mt = await bd.evaluate(() => BoardApp.state.tool);
    await bd.keyboard.press("Enter");
    const kept = await bd.evaluate(() => { const S = BoardApp.state, d = S.board.dims.items.slice(-1)[0]; return { n: S.board.dims.items.length, d, pins: S.pins.length }; });
    check(mt === "measure" && kept.n === back.dims + 1 && kept.d.a.t === "board" && kept.d.b.t === "pad" && kept.d.ref && kept.pins === 0, `Measure (Shift+D) from the board's corner to a pad, Enter: kept as a ${kept.d && kept.d.k} reference dimension (${kept.n} now), not a pin`);
    await bd.keyboard.press("Escape");
    // placed without typing: the Modify box pops up with the distance selected; 20 Enter sets it
    await bd.keyboard.press("d");
    p = await at(0, o.h); await bd.mouse.click(p[0], p[1]);
    const r0 = await part(rs[0].key);
    p = await at(r0.x, r0.y); await bd.mouse.click(p[0], p[1]);
    p = await at(r0.x + 8, (r0.y + o.h) / 2); await bd.mouse.move(p[0], p[1], { steps: 3 }); await bd.mouse.click(p[0], p[1]);
    await bd.waitForTimeout(50);
    const pop = await bd.evaluate(() => { const h = document.getElementById("dmod"), i = h.querySelector("input"); return !h.hidden && i && document.activeElement === i && i.selectionEnd - i.selectionStart === i.value.length ? i.value : null; });
    await bd.keyboard.type("20"); await bd.keyboard.press("Enter");
    const r20 = await part(rs[0].key), shut = await bd.evaluate(() => document.getElementById("dmod").hidden);
    check(pop !== null && Math.abs(o.h - r20.y - 20) < 1e-6 && shut, `placed without a value, the Modify box pops up (${pop} selected); 20 Enter puts ${rs[0].ref} 20 mm above the board's bottom edge (${(o.h - r20.y).toFixed(2)})`);
    await bd.keyboard.press("Escape");
  }
  // the outline sketch: a round cut-out drawn in the board, Finish, the Gerber outline file has it; Board setup makes the board round
  {
    await bd.keyboard.press("Escape");
    const o = await bd.evaluate(() => ({ ...BoardApp.state.board.outline }));
    const cuts = () => bd.evaluate(() => { const f = BoardApp.fabFiles(), k = Object.keys(f).find(n => /Edge_Cuts/.test(n)); return (f[k].match(/D02\*/g) || []).length; });
    const c0 = await cuts();
    await bd.click("#btn-cons"); await bd.click("#btn-sketch");
    const open = await bd.evaluate(() => ({ on: BoardApp.sketch.active(), bar: !document.getElementById("skbar").hidden, n: BoardApp.sketch.state().ents.length }));
    await bd.keyboard.press("c");
    let p = await at(o.w - 9, o.h / 2); await bd.mouse.click(p[0], p[1]);
    await bd.keyboard.type("5"); await bd.keyboard.press("Enter");
    const drawn = await bd.evaluate(() => { const s = BoardApp.sketch.state(); return { n: s.ents.length, c: s.ents.find(e => e.t === "C"), err: s.res.error || null }; });
    await bd.click("#sk-finish"); await bd.waitForTimeout(300);
    const done = await bd.evaluate(() => { const S = BoardApp.state, o = S.board.outline; return { on: BoardApp.sketch.active(), loops: o.shape ? o.shape.length : 0, w: o.w, h: o.h, area: o.shape ? BoardOutline.area(o) : 0 }; });
    const c1 = await cuts();
    check(open.on && open.bar && open.n === (o.r ? 8 : 4) && drawn.n === open.n + 1 && drawn.c && Math.abs(drawn.c.r - 2.5) < 1e-6 && !drawn.err && !done.on && done.loops === 2 && done.w === o.w && done.h === o.h && Math.abs(o.w * o.h - (4 - Math.PI) * (o.r || 0) ** 2 - done.area - Math.PI * 6.25) < 0.01 && c0 === 1 && c1 === 2,
      `Construct ▾ → Sketch the outline opens the sketch on the board's ${open.n} edges; a circle of diameter 5 typed inside is a cut-out after Finish (${done.loops} loops) and the Gerber outline file has ${c1} closed contours (was ${c0})`);
    await bd.keyboard.press("Control+z"); await bd.waitForTimeout(200);
    const un = await bd.evaluate(() => !BoardApp.state.board.outline.shape);
    await bd.evaluate(() => BoardApp.openSetup()); await bd.selectOption("#setup-shape", "round"); await bd.fill("#setup-dia", "90"); await bd.click("#setup-apply"); await bd.waitForTimeout(300);
    const rd = await bd.evaluate(() => { const o = BoardApp.state.board.outline; return { w: o.w, h: o.h, d: BoardOutline.describe(o), area: BoardOutline.area(o) }; });
    const c2 = await cuts();
    await bd.keyboard.press("Control+z"); await bd.waitForTimeout(200);
    const back = await bd.evaluate(() => ({ ...BoardApp.state.board.outline }));
    check(un && rd.w === 90 && rd.h === 90 && Math.abs(rd.area - Math.PI * 2025) < 0.01 && c2 === 1 && !back.shape && back.w === o.w && back.h === o.h, `Ctrl+Z takes the cut-out back; Board setup → Round, 90 gives a round board (${rd.d}); Ctrl+Z brings the ${back.w} × ${back.h} mm rectangle back`);
  }
  // the outline is dimensioned: two edges of the board give its width (the edge clicked second moves), a round board its diameter
  {
    await bd.keyboard.press("Escape"); await bd.keyboard.press("Escape");
    const o = await bd.evaluate(() => ({ ...BoardApp.state.board.outline })), n0 = await bd.evaluate(() => BoardApp.state.board.dims.items.length);
    // a height along the edges where the tool finds the edge itself (no pad, hole or middle mark near)
    const yy = await bd.evaluate(() => { const o = BoardApp.state.board.outline, ok = (x, y) => { const f = BoardApp.dimui.featureAt(x, y); return f && f.line && /edge/.test(f.name); }; for (let k = 1; k < 20; k++) { const y = o.h * k / 20; if (Math.abs(y - o.h / 2) > 8 && ok(0, y) && ok(o.w, y)) return y; } return null; });
    const p1 = await bd.evaluate(() => Object.values(BoardApp.state.board.parts).map(p => [p.x, p.y]));
    await bd.keyboard.press("d");
    let p = await at(0, yy); await bd.mouse.click(p[0], p[1]);
    p = await at(o.w, yy); await bd.mouse.click(p[0], p[1]);
    p = await at(o.w / 2, yy); await bd.mouse.move(p[0], p[1], { steps: 3 }); await bd.mouse.click(p[0], p[1]);
    await bd.waitForTimeout(80);
    const pop = await bd.evaluate(() => { const h = document.getElementById("dmod"), i = h.querySelector("input"); return !h.hidden && i ? i.value : null; });
    await bd.keyboard.type(String(o.w + 12)); await bd.keyboard.press("Enter"); await bd.waitForTimeout(200);
    const w1 = await bd.evaluate(() => { const S = BoardApp.state, d = S.board.dims.items.slice(-1)[0]; return { w: S.board.outline.w, h: S.board.outline.h, n: S.board.dims.items.length, k: d.k, ref: !!d.ref, parts: Object.values(S.board.parts).map(p => [p.x, p.y]) }; });
    check(yy !== null && pop !== null && Math.abs(+pop - o.w) < 0.01 && w1.n === n0 + 1 && !w1.ref && Math.abs(w1.w - o.w - 12) < 1e-6 && w1.h === o.h && JSON.stringify(w1.parts) === JSON.stringify(p1),
      `Dimension: the board's left edge, then its right edge reads the width (${pop}); ${o.w + 12} Enter makes the board ${w1.w} mm wide (was ${o.w}), the right edge moved and every part stayed`);
    // Board setup cannot give it another width while the dimension holds
    await bd.keyboard.press("Escape"); await bd.keyboard.press("Escape");
    await bd.evaluate(() => BoardApp.openSetup()); await bd.fill('#setup-modal input[data-o="w"]', String(o.w + 40)); await bd.click("#setup-apply"); await bd.waitForTimeout(300);
    const held = await bd.evaluate(() => BoardApp.state.board.outline.w);
    check(Math.abs(held - o.w - 12) < 1e-6, `the width dimension holds: Board setup asking for ${o.w + 40} mm leaves the board ${held} mm wide`);
    // a round board's diameter
    await bd.evaluate(() => { BoardApp.state.board.dims.items = []; BoardApp.applyOutline(BoardOutline.circleOutline(100), 0, 0); BoardApp.fit(); });
    await bd.waitForTimeout(200);
    await bd.keyboard.press("d");
    p = await at(50 + 50 * Math.cos(0.5), 50 + 50 * Math.sin(0.5)); await bd.mouse.click(p[0], p[1]);
    p = await at(70, 40); await bd.mouse.move(p[0], p[1], { steps: 3 }); await bd.mouse.click(p[0], p[1]);
    await bd.waitForTimeout(80);
    await bd.keyboard.type("80"); await bd.keyboard.press("Enter"); await bd.waitForTimeout(200);
    const rd = await bd.evaluate(() => { const S = BoardApp.state, o = S.board.outline, d = S.board.dims.items[0]; return { w: o.w, h: o.h, k: d && d.k, v: d && d.v, txt: BoardOutline.describe(o), cuts: Object.keys(BoardApp.fabFiles()).length }; });
    check(rd.k === "dia" && rd.v === 80 && rd.w === 80 && rd.h === 80 && rd.cuts > 0, `a click on a round board's edge dimensions its diameter: 80 Enter makes it ${rd.txt}`);
    await bd.keyboard.press("Escape"); await bd.keyboard.press("Escape");
  }
  await bd.close();
}

// two instances of a hierarchical sheet: Copy layout to other copies gives the second the
// first one's placement and tracks
{
  cad.once("dialog", d => d.accept().catch(() => {}));
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(e => e.file.startsWith("01"))));
  await cad.evaluate(() => {
    const S = TubeCAD.state; S.sel.comps.clear(); S.sel.wires.clear();
    S.comps.filter(c => ["R1", "R2", "R3", "R4", "VT1", "C1"].includes(c.label)).forEach(c => S.sel.comps.add(c.id));
    TubeCAD.hier.dropSymbol(TubeCAD.hier.makeFromSelection("CE"), 600, 900);
  });
  const bw = await open("board-replicate", "board.html");
  await bw.waitForFunction(() => window.BoardApp && BoardApp.state.model && BoardApp.state.model.parts.filter(g => g.members.every(m => m.block)).length >= 12, null, { timeout: 15000 });
  const rep = await bw.evaluate(async () => {
    const A = BoardApp, S = A.state;
    if (S.pendingSync) A.syncNow();
    const blk = S.model.parts.filter(g => g.members.every(m => m.block)), insts = [...new Set(blk.map(g => g.members[0].block.i))];
    const of = i => blk.filter(g => g.members[0].block.i === i), sig = g => g.members.map(m => m.block.m).sort().join();
    const one = of(insts[0]), two = of(insts[1]);
    one.forEach((g, k) => Object.assign(S.board.parts[g.key], { x: 150 + (k % 3) * 9, y: 150 + Math.floor(k / 3) * 14, rot: 1 }));   // clear of the example's own parts
    A.commit("test layout");
    // one track on a net of copy 1's own (R1 to its neighbour), drawn by hand
    const pads = S.model.pads.filter(p => one.some(g => g.key === p.part) && p.net !== null), local = pads.find(p => pads.some(q => q !== p && q.net === p.net && q.part !== p.part) && !S.model.pads.some(q => q.net === p.net && two.some(g => g.key === q.part)));
    const mate = local && pads.find(q => q !== local && q.net === local.net && q.part !== local.part);
    // round the other pads: out to the free lane between the columns, past every pad of the copy, across, back in to the second
    const yb = Math.max(...pads.map(p => p.y)) + 4, lane = x => x + 4.5;
    if (local && mate) { S.board.tracks.push({ layer: "B.Cu", w: 0.8, pts: [[local.x, local.y], [lane(local.x), local.y], [lane(local.x), yb], [lane(mate.x), yb], [lane(mate.x), mate.y], [mate.x, mate.y]] }); A.commit("track"); }
    S.sel = { kind: "multi", parts: one.map(g => g.key), tracks: [], vias: [], holes: [], texts: [], zones: [] };
    const nt = S.board.tracks.length;
    A.replicateLayout();
    const rel = list => { const b = list.map(g => [sig(g), S.board.parts[g.key]]).sort((a, c) => a[0] < c[0] ? -1 : 1), o = b[0][1]; return b.map(([k, p]) => [k, +(p.x - o.x).toFixed(3), +(p.y - o.y).toFixed(3), p.rot].join(":")).join(" "); };
    // the copy has the track too: from its twin of R1's pad to its twin of the neighbour's
    const twinPad = p => { const g = one.find(g => g.key === p.part), h = two.find(h => sig(h) === sig(g)); return S.model.pads.find(q => q.part === h.key && q.num === p.num); };
    const ta = local && twinPad(local), tb = mate && twinPad(mate), at = (p, q) => Math.hypot(p[0] - q.x, p[1] - q.y) < 0.01;
    const copied = !!(ta && tb) && S.board.tracks.some(t => at(t.pts[0], ta) && at(t.pts[t.pts.length - 1], tb));
    return { n: [one.length, two.length], same: rel(one) === rel(two), tracks: copied ? 1 : 0, had: !!(local && mate), nt };
  });
  check(rep.n[0] === rep.n[1] && rep.n[0] >= 6 && rep.same && rep.had && rep.tracks === 1, `Route ▾ → Copy layout to other copies: the second sheet instance takes the first one's placement and its track (${rep.n[0]} parts, ${rep.tracks} track)`);
  await bw.close();
}

// every example comes with its board placed, fully routed and within the rules (warnings aside)
const NOTES = ["unplaced", "check", "class", "silk", "dangling", "stopper", "coupling", "heat", "support"];   // notes, not rule violations, as the Board window counts them
{
  const bw = await open("board-examples", "board.html");
  await bw.waitForFunction(() => window.BoardApp);
  const res = [];
  for (const f of await cad.evaluate(() => TubeCAD.EXAMPLES.filter(x => !x.noBoard).map(x => x.file))) {
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(f => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file === f)), f);
    const want = await cad.evaluate(() => TubeCAD.state.board && JSON.stringify(Object.keys(TubeCAD.state.board.parts).sort()) + TubeCAD.state.board.tracks.length);
    if (!want) { res.push({ f, no: true }); continue; }
    await bw.waitForFunction(w => { const S = BoardApp.state; return S.model && S.conn && JSON.stringify(Object.keys(S.board.parts).sort()) + S.board.tracks.length === w; }, want, { timeout: 20000 }).catch(() => {});
    res.push({ f, ...await bw.evaluate(NOTES => { const S = BoardApp.state; return { parts: S.model.parts.length, placed: Object.keys(S.board.parts).length, un: S.conn.unrouted, drc: S.drc.filter(d => !NOTES.includes(d.kind)).length }; }, NOTES) });
  }
  const bad = res.filter(r => r.no || r.placed < r.parts || r.un || r.drc);
  check(res.length === 30 && !bad.length, `every example's board is placed and routed within the rules${bad.length ? `; not: ${bad.map(r => `${r.f.slice(0, 2)} ${r.no ? "no board" : `${r.placed}/${r.parts} placed, ${r.un} open, ${r.drc} violations`}`).join(", ")}` : ""}`);
  await bw.close();
}
