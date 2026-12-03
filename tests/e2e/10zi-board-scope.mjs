// A circuit with a board in the Transient tab and on the oscilloscope: the pins a sketch uses come as logic lanes
// (not as thin lines among the volts), nothing of one file's run stays when another is opened, and the scope's
// power-on run is the sketch's start: a channel on a bus pin shows the transfer's edges.
import { browser, U, check } from "./harness.mjs";

const cx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const cad = await cx.newPage();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));
cad.on("dialog", d => d.accept().catch(() => {}));
await cad.goto(U("circuit_sandbox.html")); await cad.waitForFunction(() => window.TubeCAD);
const open = p => cad.evaluate(async p => { const C = TubeCAD; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en"); await C.openExample(C.EXAMPLES.find(x => x.file.startsWith(p))); await new Promise(r => setTimeout(r, 900)); }, p);
const tran = stop => cad.evaluate(async stop => {
  const C = TubeCAD, S = C.state; C.transient.runFor(stop);
  const t0 = performance.now(); await new Promise(r => setTimeout(r, 200));
  while (S.tran.job && performance.now() - t0 < 120000) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 200));
  const T = S.tran;
  return { err: T.error, traces: (T.traces || []).map(q => q.expr), panes: T.panes.map(p => !!p.logic), where: (T.traces || []).map(q => q.pane), lanes: document.querySelectorAll("#tr-pane svg.tr-logic").length, text: document.getElementById("tr-pane").innerText.slice(0, 400) };
}, stop);

// the bias monitor: a Nano, a display on I²C, an LED on D4. The library waits a second before it starts the display
await open("22-");
await cad.click("#btn-analyze"); await cad.click("#btn-transient"); await cad.waitForTimeout(400);
check(/A board's sketch runs with the circuit/.test(await cad.innerText("#tr-pane")), "before a run the tab says that the board's sketch runs too");
check((await cad.inputValue("#tr-stop")) === "2", `with a board on the sheet the stop time nobody set begins at 2 s (${await cad.inputValue("#tr-stop")})`);
let r = await tran("2");
check(!r.err && ["D(A1:D4)", "D(A1:A4)", "D(A1:A5)"].every(e => r.traces.includes(e)), `a run plots the pins the sketch used: ${r.traces.join(", ") || r.err}`);
check(r.traces.every((e, k) => !/^D\(/.test(e) || r.panes[r.where[k]]) && r.lanes >= 1, `as logic lanes, in a logic pane (${r.panes.map(x => (x ? "logic" : "volts")).join(", ")})`);
check(!r.traces.includes("+12V"), "the supply rail alone is not left among them");
const edges = await cad.evaluate(() => { const r = TubeCAD.state.tran.result, id = TubeCAD.state.comps.find(c => c.type === "mcu").id; return (r.digital.find(d => d.name === id + "#A5") || { t: [] }).t.length; });
check(edges > 2000, `the clock line's lane has every edge of the display's start (${edges} edges)`);
// taken off, the lanes stay off on the next run
await cad.evaluate(() => TubeCAD.transient.setTraces(["S1"]));
r = await tran("0.05");
check(r.traces.join() === "S1", `lanes taken off do not come back by themselves (${r.traces.join(", ")})`);

// the oscilloscope on the bus: CH1 on SDA, CH2 on SCL
const sc = await cad.evaluate(async () => {
  const C = TubeCAD, S = C.state, pin = (c, id) => C.compPins(c).find(q => q.id === id);
  const s = C.makeComp("scope", {}, 900, 560, 0); S.comps.push(s);
  const lab = (q, name) => { const l = C.makeComp("netlabel", { name }, q.x, q.y, 0); S.comps.push(l); const lp = C.compPins(l)[0]; l.x += q.x - lp.x; l.y += q.y - lp.y; };
  lab(pin(s, "CH1"), "SDA"); lab(pin(s, "CH2"), "SCL");
  const com = pin(s, "COM"), g = C.makeComp("ground", {}, com.x, com.y + 40, 0); S.comps.push(g); const gp = C.compPins(g)[0]; C.lRoute(com.x, com.y, gp.x, gp.y, false).forEach(q => C.addSegment(...q));
  C.commit(); await new Promise(r => setTimeout(r, 1500));
  // what the oscilloscope hears
  const got = { sim: null, tr: null }, bc = new BroadcastChannel("tube_cad_v2");
  bc.onmessage = e => { const d = e.data || {}; if (d.type === "SIM_RESULT") got.sim = d; if (d.type === "TRANSIENT_RESULT") got.tr = d; };
  bc.postMessage({ type: "REQUEST_STATE" }); await new Promise(r => setTimeout(r, 600));
  bc.postMessage({ type: "RUN_TRANSIENT", id: 1, tStop: "auto", warmup: true, scenario: { kind: "cold" } });
  const t0 = performance.now(); while ((!got.tr || got.tr.running || !got.tr.board) && performance.now() - t0 < 120000) await new Promise(r => setTimeout(r, 100));
  bc.close();
  const t = got.tr || {}, me = (t.scopes || []).find(x => x.id === s.id) || {}, ch = k => { const c = me[k]; if (!c) return null; let lo = Infinity, hi = -Infinity, low = 0; for (let i = 0; i < c.min.length; i++) { if (c.min[i] < lo) lo = c.min[i]; if (c.max[i] > hi) hi = c.max[i]; if (c.max[i] < 1) low++; } return { n: c.min.length, lo, hi, low }; };
  return { board: !!(got.sim && got.sim.board), ok: t.ok, err: t.error, tStop: t.tStop, isBoard: t.board, dt: t.dt, ch1: ch("ch1"), ch2: ch("ch2"), status: document.getElementById("status-sim").textContent };
});
check(sc.board, "the CAD tells the instruments that the circuit has a board");
check(sc.ok && sc.isBoard && sc.tStop === 2, `the scope's power-on run is the sketch's start, 2 s on Auto: ${sc.status || sc.err}`);
check(sc.ch2 && sc.ch2.hi > 4.5 && sc.ch2.lo < 0.5, `SCL idles high and its clock pulses reach ground (${JSON.stringify(sc.ch2)})`);
check(sc.ch1 && sc.ch1.hi > 4.5 && sc.ch1.lo < 0.5 && sc.ch1.low > 100, `SDA carries the data, low for whole points of the record (${JSON.stringify(sc.ch1)})`);

// another file: nothing of this one's run, traces or panes stays
await open("23-");
const after = await cad.evaluate(() => { const T = TubeCAD.state.tran; return { result: !!T.result, traces: T.traces, panes: T.panes.length, text: document.getElementById("tr-pane").innerText.slice(0, 200) }; });
check(!after.result && after.traces === null && after.panes === 1 && !/c\d+_\d+/.test(after.text), `opening another circuit clears the last one's run (${after.text.slice(0, 60)}…)`);
check(pageErrors.length === 0, `no page errors (${pageErrors.join("; ")})`);
await cx.close();
