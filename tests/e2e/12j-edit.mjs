// AI ▾ → Edit by command…: the AI's edits (set, connect, add, delete) made in place on the drawing as one
// step to undo, checked against the parts (a stand-in for the provider: no network, no real key)
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const sent = [];
  let answer = "";
  await cad.route("https://api.anthropic.com/**", async route => {
    sent.push(JSON.parse(route.request().postData() || "{}"));
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text: typeof answer === "function" ? answer(sent.length) : answer }], stop_reason: "end_turn" }) });
  });
  cad.once("dialog", d => d.accept().catch(() => {}));
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^06-/.test(x.file))));
  await cad.waitForFunction(() => TubeCAD.state.comps.some(k => k.label === "V2") && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, null, { timeout: 60000 });
  await cad.evaluate(() => { localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-ant-test" } })); TubeCAD.state.ai.log = []; TubeCAD.ai.render(); });
  const g = await cad.evaluate(() => { const T = TubeCAD.topo(), c = TubeCAD.state.comps.find(c => c.label === "V2"); return TubeCAD.ai.netNames().get(T.pinNet.get(c.id + ":G1")); });
  const n0 = await cad.evaluate(() => ({ comps: TubeCAD.state.comps.length, wires: TubeCAD.state.wires.length }));
  // (what the CAD sends back for correction gets an empty list of edits here; the corrections have their own checks below)
  const once = first => n => (n === 1 ? first : JSON.stringify({ summary: "Nothing to put right.", edits: [] }));
  answer = once(JSON.stringify({ summary: "A grid stopper on V2, re-biased.", edits: [
    { op: "connect", part: "V2", pin: "G1", net: "VL2G" },
    { op: "add", ref: "R50", type: "resistor", values: { r: "1k" }, pins: { 1: g, 2: "VL2G" } },
    { op: "set", part: "R10", field: "r", value: "1.2k" },
    { op: "delete", part: "C5'" },
    { op: "set", part: "R99", field: "r", value: "1k" }] }));
  await cad.click("#btn-ai"); await cad.click("#menu-ai-edit");
  await cad.fill("#edit-text", "Add a 1 kΩ grid stopper in front of V2 and re-bias it");
  await cad.click("#btn-edit-go");
  await cad.waitForFunction(() => /Ctrl\+Z takes the whole edit back/.test(document.getElementById("ai-log").innerText), null, { timeout: 60000 });
  const p = JSON.stringify(sent[0]);
  check(/The circuit on the sheet now/.test(p) && /grid stopper in front of V2/.test(p) && /connect moves one pin/.test(p), "the AI gets the circuit with its nets, the change asked for and the edits it can make");
  const r = await cad.evaluate(() => {
    const S = TubeCAD.state, T = TubeCAD.topo(), by = l => S.comps.find(c => c.label === l), net = (l, pin) => T.pinNet.get(by(l).id + ":" + pin);
    return { r50: !!by("R50"), stop: net("R50", "2") === net("V2", "G1"), old: net("R50", "1") === net("V1.1", "A"), apart: net("V2", "G1") !== net("V1.1", "A"), r10: by("R10").params.r, c5: !!by("C5'"), sel: [...S.sel.comps].map(id => S.comps.find(c => c.id === id).label).sort().join(), log: document.getElementById("ai-log").innerText };
  });
  check(r.r50 && r.stop && r.old && r.apart && r.r10 === 1200 && !r.c5, `the edits are made: R50 between V1.1's anode and V2's grid, R10 1.2 kΩ, C5' deleted (${JSON.stringify({ r50: r.r50, stop: r.stop, old: r.old, apart: r.apart, r10: r.r10 })})`);
  const near = await cad.evaluate(() => { const S = TubeCAD.state, by = l => S.comps.find(c => c.label === l), a = by("R50"), b = by("V2"), far = S.comps.filter(c => c.label && c !== a).reduce((m, c) => Math.max(m, Math.hypot(c.x - a.x, c.y - a.y)), 0); return { d: Math.round(Math.hypot(a.x - b.x, a.y - b.y)), far: Math.round(far) }; });
  check(near.d < 400, `the new part goes next to what it joins: R50 is ${near.d} units from V2 (the farthest part is ${near.far})`);
  check(r.sel === "R10,R50,V2" && /there is no part R99/.test(r.log) && /Checks list \d+ problems? \(\d+ before\)/.test(r.log), `what changed is selected (${r.sel}); an edit of a part that does not exist is left out; the Checks are compared`);
  await cad.evaluate(() => TubeCAD.undo());
  const n1 = await cad.evaluate(() => ({ comps: TubeCAD.state.comps.length, wires: TubeCAD.state.wires.length, r50: TubeCAD.state.comps.some(c => c.label === "R50"), c5: TubeCAD.state.comps.some(c => c.label === "C5'"), r10: TubeCAD.state.comps.find(c => c.label === "R10").params.r }));
  // (the undo history is capped, so its index is not compared: a long run before this part fills it)
  check(n1.comps === n0.comps && n1.wires === n0.wires && !n1.r50 && n1.c5 && n1.r10 === 1500, `one Undo takes the whole edit back (${JSON.stringify(n1)} vs ${JSON.stringify(n0)})`);
  // asked in the AI tab: the assistant hands the change to Edit by command, made in place (the drawing stays)
  sent.length = 0;
  const pos0 = await cad.evaluate(() => Object.fromEntries(TubeCAD.state.comps.filter(c => c.label).map(c => [c.label, c.x + "," + c.y])));
  answer = n => (n === 1 ? "[[EDIT]] Change R10 to 1.2 kΩ" : JSON.stringify({ summary: "R10 1.2k.", edits: [{ op: "set", part: "R10", field: "r", value: "1.2k" }] }));
  await cad.evaluate(() => TubeCAD.ai.ask("Make R10 1.2k"));
  await cad.waitForFunction(() => /Ctrl\+Z takes the whole edit back/.test(document.getElementById("ai-log").innerText) && !TubeCAD.state.sim.busy, null, { timeout: 60000 });
  const a = await cad.evaluate(pos0 => { const S = TubeCAD.state; return { r10: S.comps.find(c => c.label === "R10").params.r, moved: S.comps.filter(c => c.label && pos0[c.label] && pos0[c.label] !== c.x + "," + c.y).length, n: Object.keys(pos0).length, log: /Changing the circuit on the sheet/.test(document.getElementById("ai-log").innerText) }; }, pos0);
  check(sent.length === 2 && a.r10 === 1200 && a.moved === 0 && a.log, `a change asked of the assistant is made on the sheet in place: R10 1.2 kΩ, ${a.moved} of ${a.n} parts moved`);
  // a pin moved to a new net that several added parts share (example 30: a cathode follower before the output capacitor)
  const recent = await cad.evaluate(() => localStorage.getItem("tubecad_recent"));   // the examples opened here stay out of File › Recent files, which later parts search
  const open = async re => {
    cad.once("dialog", d => d.accept().catch(() => {}));   // the edited circuit is replaced
    await cad.evaluate(src => { TubeCAD.state.ai.log = []; return TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => new RegExp(src).test(x.file))); }, re);
    await cad.waitForFunction(() => { const S = TubeCAD.state; return !S.sim.busy && S.sim.result && S.topo && S.sim.topo === S.topo; }, null, { timeout: 60000 });
  };
  const names = pins => cad.evaluate(pins => { const T = TubeCAD.topo(), N = TubeCAD.ai.netNames(); return pins.map(([l, p]) => N.get(T.pinNet.get(TubeCAD.state.comps.find(c => c.label === l).id + ":" + p))); }, pins);
  const edited = async (text, edits) => {
    sent.length = 0; answer = typeof edits === "function" ? edits : once(JSON.stringify({ summary: text, edits }));
    await cad.evaluate(t => { TubeCAD.state.ai.log = []; TubeCAD.ai.render(); return TubeCAD.edit.run(t); }, text);
    await cad.waitForFunction(() => /Ctrl\+Z takes the whole edit back/.test(document.getElementById("ai-log").innerText) && !TubeCAD.state.sim.busy, null, { timeout: 60000 });
    return cad.evaluate(() => document.getElementById("ai-log").innerText);
  };
  await open("^30-");
  const [out] = await names([["C1", "1"]]);
  const log1 = await edited("Add a cathode follower", [
    { op: "add", ref: "R91", type: "resistor", values: { r: "470" }, pins: { 1: out, 2: "CFG" } },
    { op: "add", ref: "V9", type: "tube", values: { tube: "6922" }, pins: { A: "B+", G: "CFG", K: "CFK" } },
    { op: "add", ref: "R92", type: "resistor", values: { r: "22k", w: "5" }, pins: { 1: "CFK", 2: "GND" } },
    { op: "connect", part: "C1", pin: "1", net: "CFK" }]);
  const j = await cad.evaluate(() => { const T = TubeCAD.topo(), net = (l, p) => T.pinNet.get(TubeCAD.state.comps.find(c => c.label === l).id + ":" + p); return net("C1", "1") === net("V9", "K") && net("C1", "1") === net("R92", "1"); });
  check(j && !/Unconnected pins/.test(log1), `a pin moved to a new net of two added parts is joined to them (${j}; ${(log1.match(/Unconnected pins[^\n]*/) || ["no loose pins"])[0]})`);

  // a volume pot put in after the generator, whose pin moves off the net the pot's wiper goes to (example 13)
  await open("^13-");
  const [gn] = await names([["G1", "+"]]);
  const log3 = await edited("Add a volume pot", [
    { op: "connect", part: "G1", pin: "+", net: "GEN" },
    { op: "add", ref: "RV9", type: "pot", values: { r: "100k", pos: "1" }, pins: { 1: "GND", 2: "GEN", W: gn } }]);
  const v = await cad.evaluate(() => { const T = TubeCAD.topo(), net = (l, p) => T.pinNet.get(TubeCAD.state.comps.find(c => c.label === l).id + ":" + p); return { top: net("RV9", "2") === net("G1", "+"), wiper: net("RV9", "W") === net("V1.1", "G"), apart: net("G1", "+") !== net("V1.1", "G") }; });
  check(v.top && v.wiper && v.apart && !/→ 0/.test(log3), `a pin moved off a net does not take that net's name with it: the pot sits between the generator and the grid (${JSON.stringify(v)})`);

  // the output shorted down by an edit: the answer says what the output did; no connector is left without a partner
  await open("^28-");
  const log2 = await edited("Load the output", [{ op: "add", ref: "R93", type: "resistor", values: { r: "100" }, pins: { 1: "OUT", 2: "GND" } }]);
  check(!/without a partner/.test(log2) && /At the output: .+→/.test(log2), `an added load leaves no connector without a partner, and the answer gives the output before and after (${(log2.match(/At the output:[^\n]*/) || ["none"])[0].slice(0, 90)})`);
  // an edit that silences the output goes back to the AI with what the CAD measured; its correction and the edit are one undo step
  await open("^28-");
  const h0 = await cad.evaluate(() => JSON.stringify(TubeCAD.state.comps.map(c => [c.label, c.params])));
  const reply = (summary, edits) => JSON.stringify({ summary, edits });
  const log4 = await edited("Add a load", n => (n === 1 ? reply("A load.", [{ op: "add", ref: "R93", type: "resistor", values: { r: "0.001" }, pins: { 1: "OUT", 2: "GND" } }]) : reply("The load was a short: 10 kΩ now.", [{ op: "set", part: "R93", field: "r", value: "10k" }])));
  const back = JSON.stringify(sent[1] || {});
  check(sent.length === 2 && /The output is gone/.test(back) && sent[1].messages.length === 3 && /Correction 1: .*no signal at the output/.test(log4) && /10 kΩ now/.test(log4) && await cad.evaluate(() => TubeCAD.state.comps.find(c => c.label === "R93").params.r) === 10000,
    `an edit that kills the output is sent back once and put right (${sent.length} requests; ${(log4.match(/Correction 1:[^\n]*/) || ["no correction"])[0]})`);
  await cad.evaluate(() => TubeCAD.undo());
  check(await cad.evaluate(() => JSON.stringify(TubeCAD.state.comps.map(c => [c.label, c.params]))) === h0, "one Undo takes back the edit and its correction");
  // a correction that makes it worse is not kept
  await open("^28-");
  const log5 = await edited("Load the output", n => (n === 1 ? reply("A load.", [{ op: "add", ref: "R93", type: "resistor", values: { r: "10k" }, pins: { 1: "OUT", 2: "GND" } }, { op: "set", part: "R99", field: "r", value: "1k" }])
    : reply("Shorted.", [{ op: "set", part: "R93", field: "r", value: "0.001" }, { op: "delete", part: "R98" }])));
  const kept = await cad.evaluate(() => TubeCAD.state.comps.find(c => c.label === "R93").params.r);
  check(sent.length === 3 && kept === 10000 && /came out worse/.test(log5), `after two corrections that make it worse the first edit is back on the sheet (${sent.length} requests, R93 ${kept} Ω)`);
  // two connectors of one net (at a new part and at a pin of the board): one wire joins them, not two that close a loop
  await open("^26-");
  await edited("Add a button on D2", [{ op: "connect", part: "A1", pin: "GND", net: "GND" }, { op: "connect", part: "A1", pin: "D2", net: "BTN" }, { op: "add", ref: "SW1", type: "spst", values: { kind: "no", pos: "off" }, pins: { 1: "BTN", 2: "GND" } }]);
  const loop = await cad.evaluate(() => {
    const S = TubeCAD.state, T = TubeCAD.topo(), net = (l, p) => T.pinNet.get(S.comps.find(c => c.label === l).id + ":" + p);
    const w = S.wires.filter(q => T.wireNet.get(q.id) === net("SW1", "1")), pts = new Set(w.flatMap(q => [q.x1 + "," + q.y1, q.x2 + "," + q.y2]));
    const t = S.comps.filter(c => c.label === "SW1").map(c => window.SchLayout.shape({ type: c.type, params: c.params, ref: c.label }, c.rot, false).text.map((v, i) => v + (i & 1 ? c.y : c.x)))[0];
    return { joined: net("SW1", "1") === net("A1", "D2"), wires: w.length, points: pts.size, over: S.wires.some(q => Math.max(q.x1, q.x2) > t[0] && Math.min(q.x1, q.x2) < t[2] && Math.max(q.y1, q.y2) > t[1] && Math.min(q.y1, q.y2) < t[3]) };
  });
  check(loop.joined && loop.wires < loop.points && !loop.over, `a new button is joined by one wire, off its name (${JSON.stringify(loop)})`);
  // the sheet has the nets the edits ask for, on every example: a pin moved to a new net with a resistor back to its
  // old one leaves the old net, which stays whole (a stub into a wire next to the pin used to join the two again)
  const files = await cad.evaluate(() => TubeCAD.EXAMPLES.map(x => x.file));
  const nets = { n: 0, bad: [], left: 0 };
  for (const f of files) {
    await open("^" + f.slice(0, 3));
    const r = await cad.evaluate(() => {
      const S = TubeCAD.state, snap = JSON.stringify([S.comps, S.wires]), out = { n: 0, bad: [], left: 0 }, DOC = ["ground", "offsheet", "rail", "netlabel", "frame", "note", "bus"];
      const back = () => { [S.comps, S.wires] = JSON.parse(snap); S.topo = null; };
      const parts = () => { S.topo = null; const T = TubeCAD.topo(), m = new Map(); S.comps.forEach(c => { if (c.label && c.label !== "R991" && !DOC.includes(c.type)) TubeCAD.compPins(c).forEach(p => { const n = T.pinNet.get(c.id + ":" + p.id); if (n !== undefined) m.set(c.label + " " + c.id + " " + p.id, n); }); }); return m; };
      const groups = (m, but) => { const g = new Map(); m.forEach((n, k) => { if (k !== but) { if (!g.has(n)) g.set(n, []); g.get(n).push(k); } }); return [...g.values()].map(v => v.sort().join("|")).sort().join("\n"); };
      const m0 = parts(), N = TubeCAD.ai.netNames(), pins = [...m0.keys()], step = Math.max(1, Math.floor(pins.length / 12));
      for (let i = 0; i < pins.length; i += step) {
        const [label, , pin] = pins[i].split(" ");
        const r = TubeCAD.edit.make({ edits: [{ op: "connect", part: label, pin, net: "ZNEW" }, { op: "add", ref: "R991", type: "resistor", values: { r: "10" }, pins: { 1: "ZNEW", 2: N.get(m0.get(pins[i])) } }] });
        if (r.skipped.length) out.left++;
        else {
          out.n++;
          const m = parts(), T = TubeCAD.topo(), R = S.comps.find(c => c.label === "R991"), at = p => T.pinNet.get(R.id + ":" + p), alone = ![...m0].some(([k, n]) => k !== pins[i] && n === m0.get(pins[i]));
          if (groups(m0, pins[i]) !== groups(m, pins[i]) || at(1) !== m.get(pins[i]) || at(1) === at(2) || (!alone && ![...m].some(([k, n]) => k !== pins[i] && n === at(2)))) out.bad.push(pins[i]);
        }
        back();
      }
      return out;
    });
    nets.n += r.n; nets.left += r.left; nets.bad.push(...r.bad.map(b => f.slice(0, 2) + ": " + b));
  }
  check(nets.n > 250 && !nets.bad.length && nets.left < nets.n / 10, `a resistor put in series with a pin gives the nets asked for on every example (${nets.n} edits, ${nets.bad.length} with wrong nets${nets.bad.length ? ": " + nets.bad.slice(0, 6).join(", ") : ""}, ${nets.left} left out with a reason)`);
  // ground on a sheet with no ground symbol (an Arduino's GND pin alone): the moved pin joins that pin
  await open("^26-");
  await edited("Ground D10", [{ op: "connect", part: "A1", pin: "D10", net: "GND" }]);
  check(await cad.evaluate(() => { const T = TubeCAD.topo(), a = TubeCAD.state.comps.find(c => c.label === "A1"); return T.pinNet.get(a.id + ":D10") === T.pinNet.get(a.id + ":GND"); }), "a pin moved to ground joins the Arduino's GND pin on a sheet with no ground symbol");
  await cad.evaluate(r => { if (r === null) localStorage.removeItem("tubecad_recent"); else localStorage.setItem("tubecad_recent", r);
    const kept = new Set((JSON.parse(r || "[]")).map(e => e.id));
    document.querySelectorAll("[data-recent]").forEach(b => { if (!kept.has(b.dataset.recent)) b.remove(); }); }, recent);
  await cad.evaluate(() => localStorage.removeItem("tubecad_ai"));
  await cad.unrouteAll({ behavior: "ignoreErrors" });
}
