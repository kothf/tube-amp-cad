// The amplifier-control projects of the gallery (examples 21 to 25): each opens from its own group, passes the
// Checks and the pin rules, and its sketch does in a run what its notes say: the soft start's relays close in turn
// and the speaker relay opens on DC, the bias monitor reads both currents, the fan runs at its speed for the
// heatsink's temperature, the handset turns the motorised pot, the encoder steps through the inputs. Design from
// scratch lays out a board that carries an Arduino and a display (the worker knows those parts).
import { cad, check, open } from "./harness.mjs";

const yes = d => d.accept().catch(() => {});
cad.on("dialog", yes);
await cad.bringToFront();
{
  const g = await cad.evaluate(async () => {
    const C = TubeCAD; if (C.mcu().live.on) C.mcu().stopLive();
    C.openStart(); await new Promise(r => setTimeout(r, 300));
    const heads = [...document.querySelectorAll("#start-gallery .start-group")], h = heads.find(x => /Arduino/.test(x.textContent)), grid = h && h.nextElementSibling;
    const cards = grid ? [...grid.querySelectorAll(".start-card")] : [];
    cards.forEach(c => { c.querySelector("img").loading = "eager"; });   // lazy pictures, far down the gallery
    await Promise.all(cards.map(c => { const i = c.querySelector("img"); return i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 5000); }); }));
    const out = { group: h ? h.textContent : "", titles: cards.map(c => c.querySelector("b").textContent), drawn: cards.filter(c => c.querySelector("img").naturalWidth > 0).length, last: heads.length && heads[heads.length - 1] === h };
    document.getElementById("start-modal").hidden || document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    return out;
  });
  await cad.keyboard.press("Escape");
  check(g.titles.length === 6 && g.drawn === 6 && /^Blink/.test(g.titles[0]) && /^Soft start/.test(g.titles[1]) && /^Relay input selector/.test(g.titles[5]),
    `the gallery's group "${g.group}" has the five projects with their pictures: ${g.titles.join("; ")}`);
}
// one run of the example's sketch from the Code window: what was printed and when, and how the parts ended
const runExample = (prefix, stop) => cad.evaluate(async ({ prefix, stop }) => {
  const C = TubeCAD, S = C.state;
  await C.openExample(C.EXAMPLES.find(x => x.file.startsWith(prefix)));
  await new Promise(r => setTimeout(r, 600));
  const U = S.comps.find(c => c.type === "mcu");
  C.mcu().open(U); await new Promise(r => setTimeout(r, 500));
  const before = { problems: C.mcu().check().map(p => p.msg), issues: C.circuitIssues().map(String), erc: C.erc().map(i => i.text), board: !!S.board && Object.keys(S.board.parts).length };
  const st = document.getElementById("cd-stop"); st.value = String(stop); st.dispatchEvent(new Event("change"));
  C.mcu().runSketch();
  await new Promise(r => setTimeout(r, 300));
  const t0 = performance.now();
  while (S.tran.job && performance.now() - t0 < 180000) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 300));
  const res = S.tran.result; if (!res) return { ...before, error: S.tran.error || "no result" };
  const lines = ((res.mcu[U.id] || {}).serial || []).map(q => ({ t: q.t, s: String(q.s).trim() }));
  const fin = {}; S.comps.forEach(c => { const q = res.disp && res.disp[c.id]; if (q && c.label) fin[c.label] = q.final; });
  return { ...before, lines, fin, text: document.getElementById("cd-serial").textContent };
}, { prefix, stop });
const clean = r => !r.error && !r.problems.length && !r.issues.length && !r.erc.length && r.board > 5;
const said = r => (r.problems || []).concat(r.issues || [], r.erc || [], r.error || []).join(" | ").slice(0, 200) || "nothing";
const at = (r, re) => { const q = (r.lines || []).find(l => re.test(l.s)); return q ? q.t : NaN; };
{
  const r = await runExample("21-", 7);
  check(clean(r), `soft start and speaker protection opens with its board, and the Checks, the pin rules and the sketch's check say nothing (${said(r)})`);
  const a = at(r, /limiter bridged/), b = at(r, /speaker on/), c = at(r, /DC at the output: speaker off/);
  check(Math.abs(a - 2) < 0.05 && Math.abs(b - 3.5) < 0.05 && c > 6.1 && c < 6.3 && r.lines.length === 3,
    `its sketch bridges the limiter at ${a.toFixed(2)} s, connects the speaker at ${b.toFixed(2)} s and opens it ${((c - 6) * 1000).toFixed(0)} ms after 20 V of DC comes at 6 s`);
}
{
  const r = await runExample("22-", 2);
  check(clean(r), `the bias monitor opens clean (${said(r)})`);
  check(r.lines.length >= 2 && r.lines.every(l => l.s === "62.0 mA, 51.0 mA: check the bias") && r.fin.DS1 && r.fin.DS1.power,
    `its sketch reads the two cathode currents and warns of the mismatch: ${r.lines.length ? r.lines[0].s : r.text}`);
}
{
  const r = await runExample("23-", 2);
  check(clean(r), `the fan control opens clean (${said(r)})`);
  const m = r.fin.M1 || {};
  check(r.lines.length >= 3 && r.lines.every(l => l.s === "55.1 C, fan 72 %") && m.rpm > 1850 && m.rpm < 2250 && m.peak < 0.5,
    `its sketch reads 55 °C and runs the fan at 72 %: ${Math.round(m.rpm)} turns a minute, ${(m.peak * 1000).toFixed(0)} mA at most (${r.lines.map(l => l.s).join("; ")})`);
}
{
  const r = await runExample("24-", 3.5);
  check(clean(r), `the motorised volume pot opens clean (${said(r)})`);
  const up = at(r, /volume up/), stop = at(r, /^stop$/), p = (r.fin.RV1 || {}).pos;
  check(up > 1.3 && up < 1.45 && stop > 2.8 && stop < 3.1 && p > 0.42 && p < 0.5 && r.lines.length === 2,
    `the handset's + held from 1.3 s for 1.5 s turns the knob from 30 % to ${(p * 100).toFixed(0)} % (up at ${up.toFixed(2)} s, stop at ${stop.toFixed(2)} s)`);
}
{
  const r = await runExample("25-", 2);
  check(clean(r), `the input selector opens clean, its relays' unused throws left open (${said(r)})`);
  check(r.lines.map(l => l.s).join(",") === "input 1,input 2,input 3" && Math.abs(r.lines[1].t - 0.52) < 0.05 && Math.abs(r.lines[2].t - 1.02) < 0.05,
    `two clicks of the encoder step through the inputs: ${r.lines.map(l => `${l.s} at ${l.t.toFixed(2)} s`).join(", ")}`);
  // a changeover contact with only its pole wired is still named
  const un = await cad.evaluate(() => {
    const C = TubeCAD, S = C.state, K = S.comps.find(c => c.type === "relay" && c.label === "K1"), p = C.compPins(K).find(q => q.id === "14");
    const w = S.wires.filter(q => (q.x1 === p.x && q.y1 === p.y) || (q.x2 === p.x && q.y2 === p.y));
    S.wires = S.wires.filter(q => !w.includes(q)); C.commit();
    return C.circuitIssues().map(String).filter(s => /Unconnected/.test(s)).join(" ");
  });
  check(/K1\.1[24]/.test(un), `with the wire taken off K1's working contact the Checks name it (${un.slice(0, 80) || "nothing said"})`);
  await cad.keyboard.press("Control+z");
}
{
  // Design from scratch on the bias monitor's board: an Arduino Nano and a display among the parts
  await cad.evaluate(async () => { const C = TubeCAD; await C.openExample(C.EXAMPLES.find(x => x.file.startsWith("22-"))); });
  await cad.waitForTimeout(600);
  const bw = await open("board-ampctl", "board.html");
  bw.on("dialog", yes);
  await bw.waitForFunction(() => window.BoardApp && BoardApp.state.model && BoardApp.state.model.parts.length === 13 && Object.keys(BoardApp.state.board.parts).length === 13, null, { timeout: 30000 }).catch(() => {});
  const r = await bw.evaluate(async () => {
    const S = BoardApp.state, was = JSON.stringify(S.board.parts);
    const out = await BoardApp.rearrange();
    for (let k = 0; k < 600 && BoardApp.router.busy; k++) await new Promise(q => setTimeout(q, 100));
    const NOTES = ["unplaced", "check", "class", "silk", "dangling", "stopper", "coupling", "heat", "support"];
    return { out, moved: JSON.stringify(S.board.parts) !== was, un: S.conn.unrouted, drc: S.drc.filter(d => !NOTES.includes(d.kind)).length, status: (document.getElementById("status-msg") || document.body).textContent.slice(0, 0) };
  });
  check(r.out && r.out.made >= 6 && r.out.left === 0 && r.un === 0 && r.drc === 0,
    `Design from scratch lays out the board with the Arduino and the display: ${r.out ? `${r.out.made} layouts, ${r.out.tried} routed` : "no answer"}, ${r.un} open, ${r.drc} violations`);
  await bw.close();
}
cad.off("dialog", yes);
