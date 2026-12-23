// Tube ratings, SPICE tube models and the loudspeaker, the examples in the File menu
import { U, cad, check, ctx, missing, open } from "./harness.mjs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { tracer } from "./02-instruments.mjs";

// --- No bias finder: no marking, no target fields, no menu item (it was removed as confusing) ---
check(await cad.evaluate(() => !document.getElementById("btn-bias") && !CadLib.LIB.tube.fields.some(f => /^bias/.test(f.key)) && !("job" in TubeCAD.state.bias)), "the bias finder is gone: no Bias markers item, no bias target on tubes");
// --- Tube ratings beyond Va and Pa ----------------------------------------------------------------
{
  // an EL84 with fixed bias through a 1 MΩ grid leak (0.3 MΩ allowed) and its screen on 300 V with
  // the anode pulled down by its load; a 12AT7 cathode follower with its cathode near 150 V (90 V allowed)
  await cad.evaluate(() => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id), wire = (a, b, h) => C.lRoute(a.x, a.y, b.x, b.y, h !== false).forEach(q => C.addSegment(...q));
    const gnd = (p, x, y) => { const g = add("ground", {}, x ?? p.x, y ?? p.y + 40); wire(p, pin(g, "G"), false); };
    const sup = (x, y) => { const b = add("vdc", { v: 300 }, x, y); gnd(pin(b, "-")); return pin(b, "+"); };
    const V1 = add("tube", { tube: "EL84", connection: "pentode" }, 400, 300), RL = add("resistor", { r: 3000, w: 50 }, 400, 160, 1);
    const RG = add("resistor", { r: 1e6 }, 300, 380, 1), VN = add("vdc", { v: -9 }, 220, 480);
    wire(sup(560, 60), pin(RL, "1"), true); wire(pin(RL, "2"), pin(V1, "A")); wire(sup(600, 240), pin(V1, "G2"), true);
    gnd(pin(V1, "K")); wire(pin(RG, "1"), pin(V1, "G1")); wire(pin(RG, "2"), pin(VN, "+")); gnd(pin(VN, "-"));
    const V2 = add("tube", { tube: "12AT7" }, 900, 300), R1 = add("resistor", { r: 1e6 }, 820, 180, 1), R2 = add("resistor", { r: 1e6 }, 820, 420, 1), RK = add("resistor", { r: 47e3 }, 900, 440, 1);
    wire(sup(1060, 120), pin(V2, "A"), true); wire(sup(700, 60), pin(R1, "1"), true); wire(pin(R1, "2"), pin(V2, "G")); wire(pin(R2, "1"), pin(V2, "G")); gnd(pin(R2, "2"));
    wire(pin(V2, "K"), pin(RK, "1")); gnd(pin(RK, "2"));
    S.sel.comps.clear(); S.sel.wires.clear(); C.setLive(true); C.commit(); C.fitView();
  });
  await cad.waitForFunction(() => { const S = TubeCAD.state; return S.sim.result && !S.sim.busy && !S.sim.pending && S.comps.length > 10; }, null, { timeout: 60000 });
  await cad.waitForTimeout(500);
  const sum = await cad.evaluate(() => { TubeCAD.state.sel.comps.clear(); TubeCAD.updateInspector(); return document.getElementById("inspector").textContent; });
  check(/V1 has 1MΩ in its grid circuit, more than the 300kΩ allowed with fixed bias/.test(sum), `the checks flag the EL84's 1 MΩ grid leak with fixed bias (0.3 MΩ allowed)`);
  check(/V2(\.1)? has its cathode 1\d\dV above the heater, more than the 90V allowed/.test(sum), `the checks flag the 12AT7 follower's cathode above the grounded heater`);
  const el84 = await cad.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(k => k.params.tube === "EL84"); S.sel.comps.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector(); return document.getElementById("inspector").textContent; });
  const pg2 = (/Pg2 \(screen dissipation\)([\d.]+)(m?)W(?: · )?(\d+)% of 2W/.exec(el84) || []);
  check(pg2.length && /Ik \(cathode current\)/.test(el84) && /Grid circuit R \(fixed bias\)1MΩ(?: · )?333% of 300kΩ/.test(el84), `the EL84's inspector shows Pg2 (${pg2[1]}${pg2[2]} W, ${pg2[3]} % of 2 W), Ik and the grid circuit resistance against their ratings`);
  // a raised heater clears the follower
  const seq = await cad.evaluate(() => TubeCAD.state.sim.seq);
  await cad.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(k => k.params.tube === "12AT7"); S.sel.comps.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector(); });
  const hv = cad.locator("#inspector label.row", { hasText: "Heater DC potential" }).locator("input");
  await hv.fill("100"); await hv.press("Enter");
  await cad.waitForFunction(seq => { const S = TubeCAD.state; return S.sim.seq > seq && S.sim.result && !S.sim.busy && !S.sim.pending; }, seq, { timeout: 60000 });
  const raised = await cad.evaluate(() => { TubeCAD.state.sel.comps.clear(); TubeCAD.updateInspector(); return document.getElementById("inspector").textContent; });
  check(!/V2(\.1)? has its/.test(raised) && /V1 has 1MΩ/.test(raised), "with the heater raised to 100 V the follower's Vhk is within its rating");
}

check(missing.length === 0, `every asset loads${missing.length ? `: ${missing.slice(0, 3).join(", ")}` : ""}`);
// --- SPICE tube models (import dialog) and the loudspeaker model ----------------------------
{
  const KOREN = (await readFile(new URL("../spice.test.mjs", import.meta.url), "utf8")).match(/const KOREN_12AX7 = `([\s\S]*?)`;/)[1];
  await cad.bringToFront();
  // the 12AX7 stage again, then its tube swapped for Koren's own published model, pasted into the dialog
  const v1 = await cad.evaluate(() => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id), wire = (a, b, h) => C.lRoute(a.x, a.y, b.x, b.y, h !== false).forEach(q => C.addSegment(...q));
    const gnd = (p, x, y) => { const g = add("ground", {}, x ?? p.x, y ?? p.y + 40); wire(p, pin(g, "G"), false); };
    const V1 = add("tube", { tube: "12AX7" }, 400, 300), Ra = add("resistor", { r: 100e3 }, 400, 160, 1), B = add("vdc", { v: 250 }, 560, 120);
    const Rk = add("resistor", { r: 1500 }, 400, 420, 1), Ck = add("electrolytic", { c: 47e-6 }, 470, 420, 1), Rg = add("resistor", { r: 1e6 }, 300, 380, 1), Cin = add("capacitor", { c: 0.1e-6 }, 250, 300);
    const G = add("siggen", { amp: 0.5, freq: 1000 }, 180, 360), Co = add("capacitor", { c: 0.1e-6 }, 500, 220), RL = add("resistor", { r: 470e3 }, 580, 290, 1);
    wire(pin(B, "+"), pin(Ra, "1"), true); gnd(pin(B, "-")); wire(pin(Ra, "2"), pin(V1, "A"));
    wire(pin(V1, "K"), pin(Rk, "1")); wire(pin(Rk, "1"), pin(Ck, "+"), true); gnd(pin(Rk, "2")); gnd(pin(Ck, "-"));
    wire(pin(Cin, "2"), pin(V1, "G")); wire(pin(Rg, "1"), { x: 300, y: 300 }); gnd(pin(Rg, "2"));
    wire(pin(G, "+"), pin(Cin, "1"), false); gnd(pin(G, "-")); wire(pin(V1, "A"), pin(Co, "1"), false); wire(pin(Co, "2"), pin(RL, "1")); gnd(pin(RL, "2"));
    S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(V1.id); C.commit(); C.updateInspector();
    return V1.id;
  });
  await cad.click("#btn-import-spice");
  await cad.fill("#spimp-text", KOREN);
  await cad.waitForFunction(() => !document.getElementById("spimp-add").disabled, null, { timeout: 5000 }).catch(() => {});
  const dlg = await cad.evaluate(() => ({ roles: [...document.querySelectorAll("#spimp-pins select")].map(s => s.value), name: document.getElementById("spimp-name").value, like: document.getElementById("spimp-like").value, est: document.getElementById("spimp-est").textContent }));
  const mu = +((/µ ([\d.]+)/.exec(dlg.est) || [])[1]);
  check(dlg.roles.join(",") === "A,G,K" && dlg.name === "12AX7 (SPICE)" && dlg.like === "12AX7" && mu > 85 && mu < 105, `Import SPICE model: Koren's 12AX7 file is read, its pins P G K from the comment, like the 12AX7, curves drawn (µ ${mu})`);
  const seq0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
  await cad.click("#spimp-add");
  await cad.waitForFunction(s0 => TubeCAD.state.sim.seq !== s0 && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, seq0, { timeout: 20000 }).catch(() => {});
  const run = await cad.evaluate(id => { const c = TubeCAD.state.comps.find(k => k.id === id), d = TubeCAD.tubeData(c); return { tube: c.params.tube, err: TubeCAD.state.sim.error, vak: d && d.dc.vak, gain: d && d.metrics && d.metrics.gain }; }, v1);
  check(run.tube === "12AX7 (SPICE)" && !run.err && run.vak > 120 && run.vak < 220 && run.gain > 40 && run.gain < 90, `the stage simulates with the imported model (Va ${run.vak && run.vak.toFixed(1)} V, gain ${run.gain && run.gain.toFixed(1)}×)`);
  const file = await cad.evaluate(() => JSON.parse(TubeCAD.circuitJSON())), net = await cad.evaluate(() => TubeCAD.spiceNetlist());
  check(file.tubes && file.tubes.length === 1 && /\.SUBCKT 12AX7 1 2 3/.test(file.tubes[0].custom.text) && file.tubes[0].socket === "Noval B9A", "the circuit file carries the imported model (and its socket), so it opens on any computer");
  check(/\* imported model 12AX7/.test(net) && /^X\S+ \S+ \S+ \S+ 12AX7$/m.test(net) && /G1 1 3 VALUE=/.test(net), "the SPICE netlist export includes the imported subcircuit as written, wired by its pin roles");
  check(await cad.evaluate(() => /Imported SPICE model 12AX7/.test(document.getElementById("inspector").textContent)), "the tube's inspector says it runs an imported model");
  await cad.reload(); await cad.waitForFunction(() => window.TubeCAD && TubeCAD.state.comps.length > 5);
  check(await cad.evaluate(() => TubeCAD.state.comps.some(c => c.params.tube === "12AX7 (SPICE)") && TUBE_DATABASE.some(t => t.commonName === "12AX7 (SPICE)" && t.custom)), "after a reload the imported tube is still in the list (kept in the browser)");

  // the curve tracer, open since earlier, learns the imported tube from the CAD and shows its model
  if (!tracer.isClosed()) {
    await cad.evaluate(() => { const S = TubeCAD.state, c = S.comps.find(k => k.params.tube === "12AX7 (SPICE)"); S.sel.comps.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector(); TubeCAD.runSim("full"); });
    await tracer.waitForFunction(() => /Imported SPICE model/.test(document.getElementById("hud").textContent), null, { timeout: 15000 }).catch(() => {});
    check(await tracer.evaluate(() => /Imported SPICE model/.test(document.getElementById("hud").textContent) && /12AX7 \(SPICE\)/.test(document.getElementById("plot-title").textContent)), "the curve tracer shows the imported tube and its model");
  }
  // the loudspeaker: a speaker placed now is a typical 8 Ω guitar driver, with its impedance curve
  const spk = await cad.evaluate(() => { const C = TubeCAD, S = C.state, c = C.makeComp("speaker", {}, 900, 300, 0); S.comps.push(c); S.sel.comps.clear(); S.sel.wires.clear(); S.sel.comps.add(c.id); C.commit(); C.updateInspector(); return c.id; });
  const sp1 = await cad.evaluate(() => ({ plot: !!document.querySelector("#inspector #spk-plot"), note: (document.querySelector("#inspector .spk-plot p") || {}).textContent || "", driver: [...document.querySelectorAll("#inspector .row")].find(r => /Driver/.test(r.textContent)).querySelector("select").value }));
  check(sp1.plot && sp1.driver === "g12-8" && /56 Ω at 81 Hz/.test(sp1.note), `a new speaker is a Thiele–Small driver with its impedance curve (${sp1.note.slice(0, 60)}…)`);
  await cad.locator("#inspector .row", { hasText: "Model" }).locator("select").selectOption("res");
  const sp2 = await cad.evaluate(id => ({ plot: !!document.querySelector("#inspector #spk-plot"), kinds: (() => { const n = TubeCAD.buildNetlist().elements.filter(e => e.id.startsWith(id)); return n.map(e => e.kind).join(""); })() }), spk);
  check(!sp2.plot && sp2.kinds === "R", "set to Resistor it is an ideal 8 Ω load again (as in circuits saved before)");
}
// --- Examples (File ▾ → Gallery…) -----------------------------------------------------------
{
  await cad.bringToFront();
  const before = await cad.evaluate(() => TubeCAD.state.comps.length);
  const items = await cad.evaluate(() => TubeCAD.EXAMPLES.map(e => e.title));
  check(items.length === 32 && items.some(t => /Gubin three-tube amplifier/.test(t)) && items.some(t => /Gubin stereo amplifier with 5Ц4С supply/.test(t)) && items.some(t => /12AX7: plate resistor vs current source/.test(t)), `the gallery has the ${items.length} example circuits`);
  await cad.click("#btn-file"); await cad.click("#btn-start");
  cad.once("dialog", d => d.accept().catch(() => {}));
  const seq0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
  await cad.click('.start-card[data-example^="03-"]');
  await cad.waitForFunction(s0 => TubeCAD.state.sim.seq !== s0 && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, seq0, { timeout: 30000 }).catch(() => {});
  const ex = await cad.evaluate(() => { const S = TubeCAD.state, f = S.comps.find(c => c.type === "frame"); return { docno: f && f.params.docno, n: S.comps.length, err: S.sim.error, title: document.title, tag: document.getElementById("cur-file").textContent, tagTip: document.getElementById("cur-file").title, status: document.getElementById("status") ? document.getElementById("status").textContent : "" }; });
  check(ex.docno === "VAL-03" && ex.n === 31 && !ex.err && !/03-12ax7/.test(ex.title), `the example opens (VAL-03, ${ex.n} parts), simulates, and stays untitled so Save asks for a new name`);
  check(/^12AX7/.test(ex.tag) && !/•/.test(ex.tag) && /^12AX7/.test(ex.title) && /^VAL-03 · 12AX7/.test(ex.tagTip), `the toolbar names the example by its title block (${ex.tag}), not "Untitled", and does not mark it as changed`);
  check(await cad.evaluate(() => { const e = TubeCAD.recent().list()[0]; return e && e.kind === "example" && /^03-/.test(e.file) && document.querySelector('#recent-list [data-recent^="x03-"] kbd').textContent === "example"; }), "the example goes to the top of File ▾ → Recent files");
  await cad.keyboard.press("Control+z");
  check(await cad.evaluate(n => TubeCAD.state.comps.length === n, before), "Ctrl+Z brings back the circuit that was on the sheet");
  // every example opens and simulates without an error
  const res = [];
  for (const e of await cad.evaluate(() => TubeCAD.EXAMPLES.map(x => x.file))) {
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(f => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file === f)), e);
    await cad.waitForFunction(s0 => TubeCAD.state.sim.seq !== s0 && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, s0, { timeout: 60000 }).catch(() => {});
    res.push(await cad.evaluate(f => ({ f, ok: !!TubeCAD.state.sim.result && TubeCAD.state.sim.result.ok && !TubeCAD.state.sim.error, parts: TubeCAD.state.comps.length }), e));
  }
  check(res.length === 32 && res.every(r => r.ok && (r.parts > 15 || /^26-/.test(r.f))), `all 32 examples open and simulate: ${res.map(r => `${r.f.slice(0, 2)} ${r.ok ? "ok" : "FAILED"}`).join(", ")}`);
  check(await cad.evaluate(() => TubeCAD.state.sim.result && TubeCAD.state.sim.result.solver === "wasm"), "the simulation worker solves with WebAssembly");
  if (!tracer.isClosed()) {
    // a transistor in the circuit on the curve tracer: its operating point lies on the tracer's own curve
    // (the same model), and the simulated load line runs through it
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^01-/.test(x.file))));
    await cad.waitForFunction(s0 => TubeCAD.state.sim.seq !== s0 && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, s0, { timeout: 60000 }).catch(() => {});
    await tracer.bringToFront();
    await tracer.waitForFunction(() => (TubeTracer.state.circuit.transistors || []).length === 1, null, { timeout: 15000 }).catch(() => {});
    await tracer.locator("#circuit-tubes .list-item", { hasText: "Q1" }).click();
    const q = await tracer.evaluate(() => { const d = TubeTracer.current(), dc = d.circuit.dc; return { title: document.getElementById("plot-title").textContent, dc, on: TubeTracer.iaOf(dc.vce, dc.ib), traj: d.circuit.traj && d.circuit.traj.v.length, link: document.getElementById("link-status").textContent }; });
    check(/^2N3904 · NPN · Q1 in circuit/.test(q.title) && /1 transistor/.test(q.link), `the curve tracer lists the circuit's transistor and shows it ("${q.title}")`);
    check(Math.abs(q.on - q.dc.ic) < 1e-3 * q.dc.ic && q.traj > 100, `the simulated Q point (VCE ${q.dc.vce.toFixed(2)} V, IC ${(q.dc.ic * 1e3).toFixed(3)} mA at IB ${(q.dc.ib * 1e6).toFixed(2)} µA) lies on the tracer's IB curve (${(q.on * 1e3).toFixed(3)} mA), with a ${q.traj}-point load line`);
    const legend = await tracer.evaluate(() => [...document.querySelectorAll("#legend span")].map(x => x.textContent).join(" | "));
    check(/Collector curves/.test(legend) && /Curve at circuit bias IB/.test(legend) && /Simulated load line/.test(legend) && /Operating point Q/.test(legend), `the legend names the transistor plot's lines (${legend})`);
    await tracer.click("#semi-modes button[data-m=transfer]");
    const tq = await tracer.evaluate(() => { const p = TubeTracer.plot(), q = p.q; let best = Infinity; for (const c of p.curve) best = Math.min(best, Math.abs(c[0] - q.vc) < 2e-3 ? Math.abs(c[1] - q.i) / q.i : Infinity); return { vFix: p.vFix, v: q.v, err: best }; });
    check(Math.abs(tq.vFix - tq.v) < 1e-9 && tq.err < 0.05, `on the IC–VBE plot the transfer curve is drawn at the operating point's VCE and passes through Q (${(tq.err * 100).toFixed(1)} %)`);
    await tracer.click("#semi-modes button[data-m=output]");
  }
  {
    // the MOSFET amplifier keeps its bias under signal: the gate-to-gate spread averaged over the transient stays
    // at its DC value (a diode feeding the bootstrap capacitor pumped it from 6.2 to 8.3 V, 4 A through both MOSFETs)
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => x.file.startsWith("05-"))));
    await cad.waitForFunction(() => !TubeCAD.state.sim.busy, null, { timeout: 60000 }).catch(() => {});
    const s0 = await cad.evaluate(() => { const s = TubeCAD.state.sim.seq; TubeCAD.runSim("full"); return s; });
    await cad.waitForFunction(s0 => TubeCAD.state.sim.seq !== s0 && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, s0, { timeout: 120000 }).catch(() => {});
    const b = await cad.evaluate(() => {
      const S = TubeCAD.state, r = S.sim.result, T = S.sim.topo || TubeCAD.topo(), by = l => S.comps.find(c => c.label === l);
      const net = l => T.pinNet.get(by(l).id + ":G"), avg = w => w.reduce((a, v) => a + v, 0) / w.length;
      if (!r || !r.tran) return null;
      return { dc: r.dc.nodes[net("Q3")] - r.dc.nodes[net("Q4")], tran: avg(r.tran.nodes[net("Q3")]) - avg(r.tran.nodes[net("Q4")]), id: r.dc.devices[by("Q3").id].main.id };
    });
    check(b && Math.abs(b.tran - b.dc) < 0.3 && b.id > 0.015 && b.id < 0.05, `10 W MOSFET amplifier: idle ${b && (b.id * 1000).toFixed(0)} mA, gate spread ${b && b.dc.toFixed(2)} V at DC and ${b && b.tran.toFixed(2)} V under signal`);
  }
  {
    // the flashing-LED example has no source to follow: the simulation finds the 555's own period, the scope
    // shows its square wave, and Animate runs the wire animation over that cycle in real time, the LED blinking
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /flashing-led/.test(x.file))));
    // a run of the MOSFET amplifier before it may still finish after the example opened: wait for a result of the 555's own circuit
    await cad.waitForFunction(s0 => { const m = TubeCAD.state.sim; return m.seq !== s0 && !m.busy && !m.pending && m.result && m.topo === TubeCAD.topo(); }, s0, { timeout: 60000 }).catch(() => {});
    const osc = await cad.evaluate(() => { const S = TubeCAD.state, tr = S.sim.result.tran, out = TubeCAD.topo().pinNet.get(S.comps.find(c => c.type === "timer555").id + ":3"), w = tr.nodes[out];
      let lo = Infinity, hi = -Infinity; for (const v of w) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return { f: tr.fBase, lo, hi }; });
    check(Math.abs(osc.f - 1.53) < 0.06 && osc.hi - osc.lo > 6, `flashing-LED example: the 555 runs freely at ${osc.f.toFixed(3)} Hz (1.53 Hz by the formula), OUT ${osc.lo.toFixed(2)} to ${osc.hi.toFixed(2)} V`);
    // the animation runs on the page's animation frames, which a background tab does not get (02's instrument windows opened after the CAD)
    await cad.bringToFront();
    await cad.click("#btn-anim");
    const blink = await cad.evaluate(async () => {
      const led = TubeCAD.state.comps.find(c => c.type === "led"), seen = [];
      for (let k = 0; k < 15; k++) { seen.push(TubeCAD.ledLevel(led)); await new Promise(r => setTimeout(r, 100)); }
      const a = TubeCAD.anim();
      return { on: Math.max(...seen), off: Math.min(...seen), wires: a.data ? a.data.wires.size : 0, power: !!a.power };
    });
    await cad.click("#btn-anim");
    check(blink.on > 0.5 && blink.off === 0 && blink.wires > 5 && !blink.power, `flashing-LED example: Animate runs ${blink.wires} wires over the 555's cycle and the LED blinks (brightness ${blink.off} to ${blink.on && blink.on.toFixed(2)})`);
  }
  {
    // the Gubin amplifier under Animate: the heaters glow once simulated and start cold when Animate switches the amp on;
    // the sheet is its front panel: dragging the volume pot's wiper turns it (a new run, one undo step), a click flips S1
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^06-/.test(x.file))));
    await cad.waitForFunction(s0 => { const m = TubeCAD.state.sim; return m.seq !== s0 && !m.busy && !m.pending && m.result; }, s0, { timeout: 60000 }).catch(() => {});
    await cad.bringToFront();
    const hot = await cad.evaluate(() => TubeCAD.state.comps.filter(c => c.type === "tube").map(c => TubeCAD.heaterLevel(c)));
    await cad.click("#btn-anim");
    const cold = await cad.evaluate(() => TubeCAD.state.comps.filter(c => c.type === "tube").map(c => TubeCAD.heaterLevel(c)));
    check(hot.length >= 2 && hot.every(v => v === 1) && cold.every(v => v < 0.2), `heaters glow once simulated (${hot.join(", ")}) and start cold when Animate switches the amp on (${cold.map(v => v.toFixed(2)).join(", ")})`);
    const at = l => cad.evaluate(l => { const S = TubeCAD.state, c = S.comps.find(k => k.label === l), r = document.getElementById("cad").getBoundingClientRect(); return { x: r.left + c.x * S.view.scale + S.view.ox, y: r.top + c.y * S.view.scale + S.view.oy, s: S.view.scale, rot: c.rot & 3, flip: c.params.flip === "yes" ? -1 : 1, pos: c.params.pos, id: c.id }; }, l);
    const pot = await at("RV1"), h0 = await cad.evaluate(() => TubeCAD.state.hIndex), q0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    // the wiper runs along the body's local x, which a turned pot carries down the sheet
    const ux = [1, 0, -1, 0][pot.rot] * pot.flip, uy = [0, 1, 0, -1][pot.rot] * pot.flip;
    await cad.mouse.move(pot.x - 10 * pot.s * ux, pot.y - 10 * pot.s * uy); await cad.mouse.down();
    await cad.mouse.move(pot.x + 6 * pot.s * ux, pot.y + 6 * pot.s * uy, { steps: 6 }); await cad.mouse.up();
    await cad.waitForTimeout(400);
    const knob = await cad.evaluate(([id, h0, q0]) => { const S = TubeCAD.state, c = S.comps.find(k => k.id === id); return { pos: c.params.pos, steps: S.hIndex - h0, runs: S.sim.seq - q0, still: S.comps.find(k => k.id === id).x }; }, [pot.id, h0, q0]);
    const sw = await at("S1.1");
    await cad.mouse.click(sw.x, sw.y); await cad.waitForTimeout(200);
    const flipped = await cad.evaluate(id => TubeCAD.state.comps.find(k => k.id === id).params.pos, sw.id);
    await cad.click("#btn-anim");
    check(Math.abs(knob.pos - 0.7) < 0.07 && knob.steps === 1 && knob.runs >= 1 && flipped !== sw.pos, `Animate front panel: dragging RV1's wiper turns it to ${Math.round(knob.pos * 100)} % (${knob.runs} runs, ${knob.steps} undo step), a click flips S1.1 (${sw.pos} → ${flipped})`);
  }  {
    // the new indicator parts on a sheet of their own: a battery lighting a pilot lamp, a nixie with its digit 4 pulled down,
    // a 1 mA meter at half scale, an EM84 with its grid at the cathode; their glow, digit, needle and bars from the simulation
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    await cad.evaluate(() => {
      const T = TubeCAD, S = T.state;
      S.comps = []; S.wires = [];
      const put = (type, params, x, y) => { const c = T.makeComp(type, params || {}, x, y, 0); S.comps.push(c); return c; };
      const pin = (c, id) => T.compPins(c).find(q => q.id === id);
      const wire = (a, pa, z, pz) => { const A = pin(a, pa), Z = pin(z, pz); T.lRoute(A.x, A.y, Z.x, Z.y, true).forEach(q => T.addSegment(...q)); };
      const gnd = (c, id) => { const P = pin(c, id), g = put("ground", {}, P.x, P.y + 40); wire(c, id, g, T.compPins(g)[0].id); };
      const bat = put("battery", { model: "4xAA" }, 100, 300), lamp = put("lamp", { model: "47" }, 200, 200); wire(bat, "+", lamp, "1"); gnd(bat, "-"); gnd(lamp, "2");
      const v = put("vdc", { v: 220 }, 400, 300), r = put("resistor", { r: 22e3 }, 500, 200), n = put("nixie", {}, 700, 300); wire(v, "+", r, "1"); wire(r, "2", n, "A"); gnd(v, "-"); gnd(n, "K4");
      const v2 = put("vdc", { v: 0.05 }, 1000, 300), m = put("meter", { kind: "a", fs: "1m" }, 1100, 200); wire(v2, "+", m, "+"); gnd(v2, "-"); gnd(m, "-");
      // an ИВ-11 showing a 1 (segments b and c and the grid at 27.5 V, the filament on 1.5 V)
      const d = put("vfd", {}, 900, 600), rail = (id, name, v) => { const P = pin(d, id); put("rail", { name, v }, P.x, P.y); };
      rail("F2", "VF", 1.5); gnd(d, "F1"); ["G1", "b", "c"].forEach(p => rail(p, "VA", 27.5));
      T.commit();
    });
    await cad.waitForFunction(s0 => { const m = TubeCAD.state.sim; return m.seq !== s0 && !m.busy && !m.pending && m.result; }, s0, { timeout: 60000 }).catch(() => {});
    const got = await cad.evaluate(() => {
      const S = TubeCAD.state, by = t => S.comps.find(c => c.type === t);
      return { lamp: TubeCAD.lampLevel(by("lamp")), nixie: TubeCAD.nixieLevel(by("nixie")), vfd: TubeCAD.vfdLevel(by("vfd")), meter: TubeCAD.meterReading(by("meter")), issues: TubeCAD.circuitIssues() };
    });
    const segs = got.vfd && got.vfd[0].map(x => (x > 0.5 ? 1 : 0)).join("");
    check(got.lamp > 0.5 && got.lamp < 1.3 && got.nixie && got.nixie.digit === 4 && got.nixie.lit > 0.5 && Math.abs(got.meter - 0.5) < 0.01 && segs === "01100000",
      `new indicators: a pilot lamp on 4 × AA lit ${got.lamp && got.lamp.toFixed(2)}, the nixie shows ${got.nixie && got.nixie.digit}, the 1 mA meter reads ${got.meter && got.meter.toFixed(3)} of full scale, the ИВ-11 lights segments ${segs} (b, c: a 1)`);
  }
  {
    // a lamp flashed by a 2 Hz pulse: lit steadily on the sheet (its average), under Animate it blinks
    // with its filament's lag (dark late in the off half, lit late in the on half)
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    await cad.evaluate(() => {
      const T = TubeCAD, S = T.state;
      S.comps = []; S.wires = [];
      const put = (type, params, x, y) => { const c = T.makeComp(type, params || {}, x, y, 0); S.comps.push(c); return c; };
      const pin = (c, id) => T.compPins(c).find(q => q.id === id);
      const wire = (a, pa, z, pz) => { const A = pin(a, pa), Z = pin(z, pz); T.lRoute(A.x, A.y, Z.x, Z.y, true).forEach(q => T.addSegment(...q)); };
      const gnd = (c, id) => { const P = pin(c, id), g = put("ground", {}, P.x, P.y + 40); wire(c, id, g, T.compPins(g)[0].id); };
      const g = put("siggen", { wave: "pulse", vlo: 0, vhi: 10, per: 0.5, pw: 0.25, tr: 1e-4, tf: 1e-4, rs: 1 }, 100, 300), l = put("lamp", { model: "1869" }, 200, 200);
      wire(g, "+", l, "1"); gnd(g, "-"); gnd(l, "2");
      T.commit();
    });
    await cad.waitForFunction(s0 => { const m = TubeCAD.state.sim; return m.seq !== s0 && !m.busy && !m.pending && m.result; }, s0, { timeout: 60000 }).catch(() => {});
    const got = await cad.evaluate(() => {
      const T = TubeCAD, S = T.state, l = S.comps.find(c => c.type === "lamp"), still = T.lampLevel(l);
      T.setAnim(true);
      const at = ph => { S.anim.phase = ph; return T.lampLevel(l); };
      const r = { still, lit: Math.max(at(0.4), at(0.9)), dark: Math.min(at(0.4), at(0.9)), lamps: !!(T.anim().data && T.anim().data.lamps.size) };
      T.setAnim(false);
      return r;
    });
    check(got.lamps && got.still > 0.05 && got.lit > 0.7 && got.dark < 0.02,
      `a lamp flashed at 2 Hz: ${got.still && got.still.toFixed(2)} settled, under Animate ${got.lit && got.lit.toFixed(2)} lit and ${got.dark && got.dark.toFixed(3)} dark`);
  }
  {
    // View ▾ → Settings… → Part animations off: the lit lamp is drawn plain (its middle dark), on again: lit
    const glow = () => cad.evaluate(() => {
      const T = TubeCAD, S = T.state, l = S.comps.find(c => c.type === "lamp"), cv = document.getElementById("cad"), k = cv.width / cv.getBoundingClientRect().width;
      S.view = { scale: 2, ox: 300 - 2 * l.x, oy: 200 - 2 * l.y }; T.setAnim(false);   // setAnim draws the sheet
      return new Promise(res => setTimeout(() => { const p = cv.getContext("2d").getImageData(Math.round(300 * k), Math.round(192 * k), 1, 1).data; res(p[0] + p[1] + p[2]); }, 300));
    });
    const lit = await glow();
    await cad.click("#btn-view"); await cad.click("#menu-settings");
    const shown = await cad.isVisible("#settings-modal");
    await cad.uncheck("#set-animations");
    const plain = await glow(), stored = await cad.evaluate(() => localStorage.getItem(CadSettings.KEY));
    await cad.check("#set-animations"); await cad.click("#btn-settings-close");
    const back = await glow();
    check(shown && lit > 400 && plain < 200 && back > 400 && /"animations":false/.test(stored) && await cad.evaluate(() => CadSettings.animations()),
      `Settings → Part animations: the lit lamp ${lit} bright, ${plain} with animations off (kept: ${stored}), ${back} on again`);
  }
  {
    // Settings → AI → Design knowledge in AI prompts: the AI features' prompts carry the design knowledge, or not
    await cad.click("#btn-view"); await cad.click("#menu-settings");
    const on = await cad.isChecked("#set-ai-knowledge"), withIt = await cad.evaluate(() => window.AiSkill.pack("review", [{ type: "tube" }]).length);
    await cad.uncheck("#set-ai-knowledge");
    const off = await cad.evaluate(() => [window.AiSkill.pack("review", [{ type: "tube" }]).length, CadSettings.get("aiKnowledge")]);
    await cad.check("#set-ai-knowledge"); await cad.click("#btn-settings-close");
    check(on && withIt > 10000 && off[0] === 0 && off[1] === false && await cad.evaluate(() => CadSettings.get("aiKnowledge")), `Settings → Design knowledge in AI prompts: ${withIt} characters of design knowledge in a review's prompt, none when off`);
  }
  {
    // Settings → New circuits, Animate speed, Live time limit, Board units: new parts and sheets take them, placed ones keep theirs
    await cad.click("#btn-view"); await cad.click("#menu-settings");
    await cad.fill("#set-author", "A. Tester"); await cad.selectOption("#set-mains", "120/60"); await cad.selectOption("#set-size", "A4");
    await cad.selectOption("#set-anim-s", "5"); await cad.selectOption("#set-live-s", "5"); await cad.selectOption("#set-units", "mil");
    await cad.click("#btn-settings-close");
    const got = await cad.evaluate(() => {
      const T = TubeCAD, mk = (t, p) => T.makeComp(t, p || {}, 0, 0, 0).params, m = mk("mains"), x = mk("ptx"), h = mk("ptx_cat"), f = mk("frame"), kept = mk("mains", { vrms: 230, freq: "50" });
      const r = [m.vrms, m.freq, x.freq, h.tap, f.creator, kept.vrms, CadSettings.animSeconds(), CadSettings.liveMs(), localStorage.getItem("tubecad_munits")];
      // back to the defaults for the parts after this one
      localStorage.removeItem(CadSettings.KEY); localStorage.removeItem("tubecad_munits");
      Object.entries(CadSettings.DEFAULTS).forEach(([k, v]) => CadSettings.set(k, v));
      return r;
    });
    check(JSON.stringify(got) === JSON.stringify([120, "60", 60, "120", "A. Tester", 230, 5, 5000, "mil"]),
      `Settings → new parts: mains ${got[0]} V ${got[1]} Hz, transformer ${got[2]} Hz, Hammond tap ${got[3]}, title block by ${got[4]}, a part given 230 V keeps ${got[5]}; Animate ${got[6]} s, Live ${got[7]} ms, board units ${got[8]}`);
  }

  {
    // the Gubin supply: a 5Ц4С at 115 mA is within its 125 mA (2 × 62 mA per anode), and its peak anode current is checked against 375 mA
    const s0 = await cad.evaluate(() => TubeCAD.state.sim.seq);
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^07-/.test(x.file))));
    await cad.waitForFunction(s0 => TubeCAD.state.sim.seq !== s0 && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, s0, { timeout: 60000 }).catch(() => {});
    const t = await cad.evaluate(() => { const S = TubeCAD.state, v = S.comps.find(c => c.label === "V1"); S.sel.comps.clear(); S.sel.comps.add(v.id); TubeCAD.updateInspector(); return document.getElementById("inspector").innerText; });
    const rect = (t.match(/Rectified current\s+([\d.]+mA)\s+(\d+)% of 125mA/) || []), pk = (t.match(/Peak anode current\s+([\d.]+mA)\s+(\d+)% of 375mA/) || []);
    const circuitChecks = await cad.evaluate(() => { TubeCAD.state.sel.comps.clear(); TubeCAD.updateInspector(); const t = document.getElementById("inspector").innerText; return t.slice(t.indexOf("CHECKS"), t.indexOf("Renumber")); });
    check(/No problems found/i.test(circuitChecks) && pk[2] <= 100, `Gubin example: no warnings in the circuit's checks (the 5Ц4С's peak anode current ${pk[1]} is within 375 mA)${/No problems/i.test(circuitChecks) ? "" : ": " + circuitChecks.replace(/\s+/g, " ")}`);
    // KiCad export (File ▾ → Export KiCad project): a sheet per drawing frame under a root sheet, the
    // board and its libraries; every symbol pin is a pad of its footprint and every pad with a net has a pin
    const kc = await cad.evaluate(() => {
      const files = TubeCAD.kicadFiles(), names = Object.keys(files), balanced = t => { let d = 0; for (const ch of t.replace(/"(?:[^"\\]|\\.)*"/g, "")) { if (ch === "(") d++; else if (ch === ")" && --d < 0) return false; } return d === 0; };
      const sch = names.filter(n => /\.kicad_sch$/.test(n)), pcb = files[names.find(n => /\.kicad_pcb$/.test(n))] || "";
      const pins = {}, libPins = {};
      sch.forEach(n => {
        const t = files[n], lib = t.slice(t.indexOf("(lib_symbols"), t.indexOf("\n  )\n"));
        lib.split(/\n {4}\(symbol "TubeAmpCAD:/).slice(1).forEach(b => { libPins[b.slice(0, b.indexOf('"'))] = [...b.matchAll(/\(number "([^"]*)"/g)].map(m => m[1]); });
        t.split("\n  (symbol (lib_id ").slice(1).forEach(b => { const lib = /^"TubeAmpCAD:([^"]*)"/.exec(b)[1], ref = /\(reference "([^"]*)"\)/.exec(b)[1]; if (!/^#/.test(ref)) pins[ref] = libPins[lib]; });
      });
      const pads = {};
      pcb.split("\n  (footprint ").slice(1).forEach(b => { const ref = /\(fp_text reference "([^"]*)"/.exec(b)[1]; if (/^H\d+$/.test(ref)) return; pads[ref] = [...b.matchAll(/\(pad "([^"]+)" [^\n]*?\(net \d+ /g)].map(m => m[1]); });
      const bad = Object.keys(pads).filter(r => !pins[r] || pads[r].some(p => !pins[r].includes(p))).concat(Object.keys(pins).filter(r => pads[r] && pins[r].some(p => !pads[r].includes(p) && !/\./.test(p))));
      return { names, balanced: names.filter(n => !/\.kicad_pro$|\.kicad_dru$/.test(n)).every(n => balanced(files[n])), sheets: sch.length, parts: Object.keys(pads).length, bad, pro: JSON.parse(files[names.find(n => /\.kicad_pro$/.test(n))]) };
    });
    check(kc.balanced && kc.sheets === 4 && kc.parts > 30 && !kc.bad.length && kc.names.some(n => /^TubeAmpCAD\.pretty\/SOCKET-B9A\.kicad_mod$/.test(n)) && kc.names.includes("fp-lib-table") && kc.names.includes("sym-lib-table") && kc.pro.net_settings.classes.length === 3,
      `KiCad export of the Gubin example: ${kc.sheets} schematic files (a root and three sheets), ${kc.parts} footprints whose pads match their symbols' pins${kc.bad.length ? " (not: " + kc.bad.join(", ") + ")" : ""}, footprint and symbol libraries, net classes`);
    await cad.evaluate(() => { const S = TubeCAD.state, v = S.comps.find(c => c.label === "V1"); S.sel.comps.clear(); S.sel.comps.add(v.id); TubeCAD.updateInspector(); });
    // Animate picks DC or AC by the node's voltage over the whole capture: the 50 Hz mains is AC, even though it barely moves in one 1 kHz signal cycle
    const mainsModes = await cad.evaluate(() => {
      const S = TubeCAD.state, d = TubeCAD.anim().data, m = S.comps.find(c => c.type === "mains"); if (!d || !m) return null;
      const pins = new Set(TubeCAD.compPins(m).map(p => p.x + "," + p.y));
      return S.wires.filter(w => pins.has(w.x1 + "," + w.y1) || pins.has(w.x2 + "," + w.y2)).map(w => d.wires.get(w.id) && d.wires.get(w.id).mode);
    });
    check(mainsModes && mainsModes.length && mainsModes.every(x => x === "ac"), `Animate: the mains wires carry AC dots (${mainsModes && mainsModes.join(", ")})`);
    // one current, one kind of dots: the wires at the two ends of every two-pin part agree (R12, from the speaker to the
    // cathode, joins a node that is mostly DC to one that is mostly AC), and AC dots move alike on both
    const twoEnds = await cad.evaluate(() => {
      const S = TubeCAD.state, d = TubeCAD.anim().data, out = [];
      S.comps.forEach(c => {
        const ps = TubeCAD.compPins(c); if (ps.length !== 2) return;
        const at = ps.map(p => S.wires.filter(w => (w.x1 === p.x && w.y1 === p.y) || (w.x2 === p.x && w.y2 === p.y)));
        const a = at.map(l => l.length === 1 && d.wires.get(l[0].id)); if (!a[0] || !a[1]) return;
        // the current into the part at one end comes out at the other: the same share of its peak at every frame
        const inTo = k => { const w = at[k][0], s = w.x2 === ps[k].x && w.y2 === ps[k].y ? 1 : -1; return a[k].ac.map(v => s * v / a[k].pk); };
        const p = inTo(0), q = inTo(1);
        out.push({ ref: c.label, modes: a.map(x => x.mode), alike: a[0].mode === "dc" || p.every((v, j) => Math.abs(v + q[j]) < 0.05) });
      });
      return out;
    });
    const unlike = twoEnds.filter(x => x.modes[0] !== x.modes[1] || !x.alike), r12 = twoEnds.find(x => x.ref === "R12");
    check(twoEnds.length > 5 && r12 && r12.modes[0] === "ac" && !unlike.length, `Animate: the same dots on both sides of ${twoEnds.length} two-pin parts, R12 ${r12 && r12.modes.join(" and ")}${unlike.length ? " (not: " + unlike.map(x => x.ref).join(", ") + ")" : ""}`);
    check(rect[2] > 75 && rect[2] < 100 && pk[1], `Gubin example: the 5Ц4С delivers ${rect[1]} (${rect[2]} % of 125 mA, not of the per-anode 62 mA); peak anode current ${pk[1]} (${pk[2]} % of 375 mA)`);
    // the BOM's Sim. max: worked out when the simulation finishes, with the BOM closed; every kind of part has one
    const bomRows = await cad.evaluate(() => { const S = TubeCAD.state; return { open: !document.getElementById("bom").hidden, rows: TubeCAD.bomData().rows.map(r => [r.refs, r.sim]) }; });
    // a capacitor's voltage rating: the first standard one at or above 1.25 × its simulated peak
    const capRows = await cad.evaluate(() => TubeCAD.bomData().rows.filter(r => /^Capacitor/.test(r.desc)).map(r => ({ refs: r.refs, rating: r.rating, sim: r.sim })));
    const vOf = t => { const m = /^([\d.]+)(m|k)?V/.exec(t) || []; return m[1] * (m[2] === "k" ? 1000 : m[2] === "m" ? 1e-3 : 1); };
    check(capRows.length && capRows.every(r => /^\d+(\.\d+)? V$/.test(r.rating) && parseFloat(r.rating) >= 1.25 * vOf(r.sim) - 1e-6),
      `BOM rating column: every capacitor has a standard voltage rating at or above 1.25 × its peak: ${capRows.map(r => r.refs + " " + r.sim + " → " + r.rating).join("; ")}`);
    const std = await cad.evaluate(() => [["electrolytic", 300], ["electrolytic", 10], ["capacitor", 30], ["capacitor", 400], ["electrolytic", 500], ["capacitor", 2600]].map(([t, v]) => BomLib.capRating(t, v)).join("|"));
    check(std === "400 V|16 V|50 V|630 V|2 × 450 V in series|2 × 3000 V in series", `standard capacitor voltages: ${std}`);
    const simOf = ref => (bomRows.rows.find(([refs]) => refs.split(/[,-]/).map(x => x.trim()).includes(ref)) || [])[1] || "";
    check(!bomRows.open && /W$/.test(simOf("LS1")) && /A DC$/.test(simOf("L1")) && /^HT .*A DC · \d+%$/.test(simOf("T1")) && /A DC · \d+%$/.test(simOf("T2")) && /%$/.test(simOf("V1")) && /%$/.test(simOf("V3")) && /W$/.test(simOf("R1")) && /V$/.test(simOf("C1")),
      `BOM Sim. max for every kind of part, with the BOM closed: LS1 ${simOf("LS1")}, L1 ${simOf("L1")}, T1 ${simOf("T1")}, T2 ${simOf("T2")}, V1 ${simOf("V1")}, V3 ${simOf("V3")}`);
    // an edit waits for its simulation: the column keeps the last run's values (not the new part value with the old voltages)
    const kept = await cad.evaluate(async () => { const S = TubeCAD.state, r3 = S.comps.find(c => c.label === "R3"), get = () => TubeCAD.bomData().rows.find(r => r.refs === "R3").sim, before = get(); r3.params.r = 470; TubeCAD.commit(); const right = get(); const s0 = S.sim.seq;
      while (!(S.sim.seq > s0 && !S.sim.busy && !S.sim.pending && S.sim.result)) await new Promise(r => setTimeout(r, 50)); const after = get(); r3.params.r = 330; TubeCAD.commit(); const s1 = S.sim.seq;
      while (!(S.sim.seq > s1 && !S.sim.busy && !S.sim.pending && S.sim.result)) await new Promise(r => setTimeout(r, 50)); return { before, right, after }; });
    check(kept.right === kept.before && kept.after !== kept.before, `after an edit the BOM keeps the last run's Sim. max (R3 ${kept.right}) until the new run gives ${kept.after}`);
    await cad.waitForFunction(() => { const S = TubeCAD.state; return !S.sim.busy && !S.sim.pending && S.sim.result; }, null, { timeout: 60000 });
    // its board: every part placed, everything routed, no rule violations
    const bw = await open("board-07", "board.html");
    await bw.waitForFunction(() => window.BoardApp && BoardApp.state.model && BoardApp.state.board.tracks.length > 50, null, { timeout: 15000 }).catch(() => {});
    await bw.waitForTimeout(500);
    // (the layout's rules: the thermal map's notes on this hot board, the cathode resistors at 107 °C, are a finding of their own and not counted here)
    const bs = await bw.evaluate(() => { const S = BoardApp.state; return { parts: S.model.parts.length, placed: Object.keys(S.board.parts).length, tracks: S.board.tracks.length, vias: S.board.vias.length, un: S.conn.unrouted, drc: S.drc.filter(d => d.kind !== "thermal").map(d => d.kind + ": " + d.msg) }; });
    check(bs.parts === 42 && bs.un === 0 && !bs.drc.length, `Gubin example's board: ${bs.parts} parts, ${bs.tracks} tracks, ${bs.vias} vias, ${bs.un} to route, ${bs.drc.length ? bs.drc.join("; ") : "no rule violations"}`);
    // Print (Ctrl+P): the ticked pages, presets for the print set and toner transfer, 1:1 on A4/A3
    await bw.evaluate(() => { window.__printed = []; PdfExport.print = (b, o) => { let t = ""; for (const x of b) t += String.fromCharCode(x); window.__printed.push({ pages: (t.match(/\/Type \/Page\b/g) || []).length, name: o.name }); return "dialog"; }; });
    await bw.evaluate(() => document.activeElement && document.activeElement.blur());
    await bw.keyboard.press("Control+p");
    await bw.click('[data-pset="toner"]');
    const bpd = await bw.evaluate(() => ({ open: !document.getElementById("print-modal").hidden, sum: document.getElementById("print-summary").textContent, ticked: [...document.querySelectorAll("#print-pages [data-pg]:checked")].map(x => x.dataset.pg).join() }));
    await bw.click("#print-ok");
    await bw.keyboard.press("Control+p"); await bw.click('[data-pset="print"]'); await bw.uncheck('#print-pages [data-pg="drill"]'); await bw.check('#print-pages [data-pg="toner-F"]'); await bw.click("#print-ok");
    const bpr = await bw.evaluate(() => ({ printed: window.__printed, sel: BoardApp.printSel().join(), msg: document.getElementById("st-msg").textContent }));
    check(bpd.open && bpd.ticked === "toner-F,toner-B" && /2 pages, A[34] .*scale 1:1/.test(bpd.sum) && bpr.printed.length === 2 && bpr.printed[0].pages === 2 && bpr.printed[1].pages === 4 && bpr.sel === "assembly,F.Cu,B.Cu,toner-F" && /Actual size/.test(bpr.msg),
      `board Print: toner transfer ${bpr.printed[0] && bpr.printed[0].pages} pages ("${bpd.sum}"), a picked set of ${bpr.printed[1] && bpr.printed[1].pages} (${bpr.sel})`);
    // Auto-route with no Freerouting answering: the board's own grid router routes (the button says so); the
    // Freerouting… dialog (Route ▾) says why none answers. With one (here a stand-in on its address that sends
    // back the tracks of a net taken off the board) the routes come back in one step, which Ctrl+Z takes back
    const ownBtn = await bw.evaluate(() => { const b = document.getElementById("btn-autoroute"); return { off: b.classList.contains("off"), title: b.title }; });
    const og0 = await bw.evaluate(() => { const S = BoardApp.state, n = S.board.tracks.find(t => t.net && t.net !== "GND").net;
      S.board.tracks = S.board.tracks.filter(t => t.net !== n); BoardApp.commit(); return { n, un: S.conn.unrouted, h: S.hIndex }; });
    // (what the status line says while it runs: the grid router's passes)
    await bw.evaluate(() => { window.__steps = []; new MutationObserver(() => window.__steps.push(document.getElementById("st-step").textContent)).observe(document.getElementById("st-step"), { childList: true, characterData: true, subtree: true }); });
    await bw.click("#btn-autoroute");
    await bw.waitForFunction(() => !BoardApp.router.busy && /routed|failed/.test(document.getElementById("st-msg").textContent), null, { timeout: 60000 }).catch(() => {});
    const steps = await bw.evaluate(() => window.__steps);
    check(steps.some(t => /grid router · pass \d+ · (\d+ crossings? to sort out|no crossings)/.test(t)) && await bw.evaluate(() => document.getElementById("st-prog").hidden),
      `while it routes, the status line follows the grid router's passes ("${(steps.find(t => /pass/.test(t)) || steps[steps.length - 1] || "").slice(0, 80)}"), and the bar goes when it ends`);
    const og1 = await bw.evaluate(() => ({ msg: document.getElementById("st-msg").textContent, un: BoardApp.state.conn.unrouted, drc: BoardApp.state.drc.filter(d => d.kind !== "thermal").map(d => d.msg), h: BoardApp.state.hIndex }));
    check(!ownBtn.off && /own grid router/.test(ownBtn.title) && og0.un > 0 && og1.un === 0 && !og1.drc.length && /own grid router/.test(og1.msg) && og1.h === og0.h + 1,
      `Auto-route with no Freerouting: the board's own grid router routes ${og0.n} again ("${og1.msg.slice(0, 90)}…", ${og1.un} to route, ${og1.drc.length ? og1.drc.join("; ") : "no rule violations"})`);
    await bw.keyboard.press("Control+z"); await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    const back = await bw.evaluate(() => BoardApp.state.conn.unrouted === 0 && !document.getElementById("btn-autoroute").classList.contains("off"));
    // the dialog with no Freerouting: it says why, and the window keeps its width (a long status message once widened it)
    await bw.click("#btn-route"); await bw.click("#btn-router"); await bw.waitForSelector("#router-modal:not([hidden])", { timeout: 8000 }).catch(() => {});
    const nf = await bw.evaluate(() => ({ w: document.body.scrollWidth, iw: innerWidth, open: !document.getElementById("router-modal").hidden, why: document.getElementById("router-state").textContent }));
    await bw.click("#router-cancel");
    check(nf.open && nf.w <= nf.iw && /No answer/.test(nf.why), `Route ▾ → Freerouting… with none running says why ("${nf.why.slice(0, 40)}…"); the window stays ${nf.w} px wide`);
    // one that answers without allowing this page (no cors_origins) is told apart from none
    // (a real server: a routed request does not go through the browser's CORS check)
    const bare = createServer((req, res) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ status: "OK" })); }).listen(0, "127.0.0.1");
    await new Promise(r => bare.once("listening", r));
    const pr = await bw.evaluate(u => BoardRoute.probe(u, 3000), `http://127.0.0.1:${bare.address().port}`);
    bare.close();
    check(!pr.ok && pr.why === "cors", `Freerouting started without this page in cors_origins is reported as such (${pr.why})`);
    const off = await bw.evaluate(() => { const S = BoardApp.state, n = S.board.tracks.find(t => t.net && t.net !== "GND").net, gone = S.board.tracks.filter(t => t.net === n);
      S.board.tracks = S.board.tracks.filter(t => t.net !== n); BoardApp.commit(); return { n, gone, un: S.conn.unrouted }; });
    const um = v => Math.round(v * 1e4), sesNet = off.n.replace(/[^A-Za-z0-9.+]/g, "");
    const ses = `(session b (routes (resolution um 10) (network_out (net "${sesNet}" ${off.gone.map(t => `(wire (path ${t.layer} ${um(t.w)} ${t.pts.map(([x, y]) => `${um(x)} ${um(-y)}`).join(" ")}))`).join(" ")}))))`;
    let posted = null;
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
    await ctx.route("http://127.0.0.1:37864/**", async (route, req) => {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (/system\/status/.test(req.url())) return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ status: "OK" }) });
      posted = { body: JSON.parse(req.postData()), host: req.headers()["freerouting-environment-host"] };
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ status: "COMPLETED", unrouted_connections: 0, clearance_violations: 0, duration_seconds: 0.1, outputs: { SES: ses } }) });
    });
    // Freerouting ticked in its dialog (Route ▾ → Freerouting…): it routes first
    await bw.click("#btn-route"); await bw.click("#btn-router"); await bw.check("#router-use-fr"); await bw.fill("#router-addr", "127.0.0.1:37864"); await bw.click("#router-save");
    await bw.waitForFunction(() => BoardApp.router.up, null, { timeout: 10000 }).catch(() => {});
    await bw.click("#btn-autoroute");
    await bw.waitForFunction(() => !BoardApp.router.busy && /routed|failed|not running/.test(document.getElementById("st-msg").textContent), null, { timeout: 60000 }).catch(() => {});
    const ar = await bw.evaluate(() => ({ msg: document.getElementById("st-msg").textContent, un: BoardApp.state.conn.unrouted, drc: BoardApp.state.drc.filter(d => d.kind !== "thermal").map(d => d.msg), tracks: BoardApp.state.board.tracks.length }));
    check(back && off.un > 0 && posted && /^\(pcb /.test(posted.body.file_content) && posted.body.file_content.includes(`(net "${sesNet}" (pins`) && /^TubeAmpCAD\//.test(posted.host) && ar.un === 0 && !ar.drc.length && /routed/.test(ar.msg),
      `Auto-route: with Freerouting it sends the board as DSN and adds the ${off.gone.length} tracks of ${off.n} it sends back ("${ar.msg}", ${ar.un} to route, ${ar.drc.length ? ar.drc.join("; ") : "no rule violations"})`);
    await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    check(await bw.evaluate(u => BoardApp.state.conn.unrouted === u, off.un), "Ctrl+Z takes the whole auto-route back");
    await bw.keyboard.press("Control+y"); await bw.waitForTimeout(200);
    // deleting one track of a route takes the rest of it that would hang loose too (no stubs left), one step for Ctrl+Z
    const dr0 = await bw.evaluate(() => { const b = BoardApp.state.board, on = (p, v) => Math.hypot(p[0] - v.x, p[1] - v.y) < 1e-3;
      BoardApp.state.sel = { kind: "track", i: b.tracks.findIndex(t => b.vias.some(v => on(t.pts[0], v) || on(t.pts[t.pts.length - 1], v))) }; return { t: b.tracks.length, v: b.vias.length }; });
    await bw.locator("#pcb").focus().catch(() => {}); await bw.keyboard.press("Delete"); await bw.waitForTimeout(200);
    const dr1 = await bw.evaluate(() => ({ t: BoardApp.state.board.tracks.length, v: BoardApp.state.board.vias.length, loose: BoardApp.state.drc.filter(d => d.kind === "dangling").length, msg: document.getElementById("st-msg").textContent }));
    await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    const dr2 = await bw.evaluate(() => BoardApp.state.board.tracks.length);
    check(dr1.t < dr0.t - 1 && dr1.loose === 0 && dr2 === dr0.t, `deleting a track leaves no loose stubs of its route (${dr0.t - dr1.t} tracks and ${dr0.v - dr1.v} vias gone: "${dr1.msg}"); Ctrl+Z brings them back`);
    // a part moved after routing: Auto-route first clears the copper left where it was (loose ends, shorts, clearances)
    const ms0 = await bw.evaluate(() => { const S = BoardApp.state, k = S.model.parts.find(g => g.ref === "R1").key; S.board.parts[k].x += 8; S.board.parts[k].y += 4; BoardApp.commit(); return { t: S.board.tracks.length, bad: S.drc.filter(d => ["dangling", "short", "clearance"].includes(d.kind)).length }; });
    const ms1 = await bw.evaluate(() => { const S = BoardApp.state, n = BoardApp.clearStale(); BoardApp.commit(); return { n, bad: S.drc.filter(d => ["dangling", "short", "clearance"].includes(d.kind)).map(d => d.msg), un: S.conn.unrouted }; });
    await bw.keyboard.press("Control+z"); await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    check(ms0.bad > 0 && ms1.n > 0 && !ms1.bad.length && ms1.un > 0 && await bw.evaluate(t => BoardApp.state.board.tracks.length === t, ms0.t),
      `after R1 moves, ${ms0.bad} loose ends/clearance messages; before routing, ${ms1.n} pieces of old copper go and none is left (${ms1.un} connections to route)`);
    // Unroute: every track and via goes (a locked one stays), one step back with Ctrl+Z
    const ur0 = await bw.evaluate(() => { const b = BoardApp.state.board; b.tracks[0].locked = true; BoardApp.commit(); return { t: b.tracks.length, v: b.vias.length, un: BoardApp.state.conn.unrouted }; });
    await bw.click("#btn-route"); await bw.click("#btn-unroute"); await bw.waitForTimeout(200);
    const ur1 = await bw.evaluate(() => { const b = BoardApp.state.board; return { t: b.tracks.length, v: b.vias.length, un: BoardApp.state.conn.unrouted, msg: document.getElementById("st-msg").textContent }; });
    await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    const ur2 = await bw.evaluate(() => { const b = BoardApp.state.board; b.tracks[0].locked = false; BoardApp.commit(); return { t: b.tracks.length, v: b.vias.length }; });
    check(ur0.t > 1 && ur1.t === 1 && ur1.v === 0 && ur1.un > ur0.un && /locked kept/.test(ur1.msg) && ur2.t === ur0.t && ur2.v === ur0.v,
      `Unroute removes ${ur0.t - 1} tracks and ${ur0.v} vias, keeps the locked one ("${ur1.msg}"); Ctrl+Z brings them back`);
    // Finish routing (Route ▾): with a Freerouting that routes nothing, the grid finisher still joins what a track
    // can reach within the rules, and every round after makes nothing better, so each is undone: no part moved,
    // one step to undo; the Auto-route button reads Stop while it runs
    await ctx.unroute("http://127.0.0.1:37864/**");
    let nPosts = 0;
    await ctx.route("http://127.0.0.1:37864/**", async (route, req) => {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      if (/system\/status/.test(req.url())) return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ status: "OK" }) });
      nPosts++; await new Promise(r => setTimeout(r, 150));
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ status: "COMPLETED", unrouted_connections: 0, clearance_violations: 0, duration_seconds: 0.1, outputs: { SES: "(session b (routes (resolution um 10) (network_out)))" } }) });
    });
    const rn0 = await bw.evaluate(() => { const S = BoardApp.state, nets = [...new Set(S.board.tracks.map(t => t.net).filter(n => n && n !== "GND" && !/^HTR/.test(n)))].slice(0, 2);
      S.board.tracks = S.board.tracks.filter(t => !nets.includes(t.net)); BoardApp.commit(); return { un: S.conn.unrouted, parts: JSON.stringify(S.board.parts), tracks: S.board.tracks.length, h: S.hIndex, bad: S.drc.filter(d => d.kind !== "thermal").length }; });
    await bw.click("#btn-route"); await bw.click("#btn-nudge");
    await bw.waitForFunction(() => BoardApp.router.busy, null, { timeout: 5000 }).catch(() => {});
    const stopLbl = await bw.evaluate(() => document.querySelector("#btn-autoroute .lbl").textContent), progOn = await bw.evaluate(() => !document.getElementById("st-prog").hidden && /^Finish routing/.test(document.getElementById("st-step").textContent));
    await bw.waitForFunction(() => !BoardApp.router.busy, null, { timeout: 120000 }).catch(() => {});
    const rn1 = await bw.evaluate(() => { const S = BoardApp.state; return { un: S.conn.unrouted, parts: JSON.stringify(S.board.parts), tracks: S.board.tracks.length, h: S.hIndex, bad: S.drc.filter(d => d.kind !== "thermal").length, msg: document.getElementById("st-msg").textContent, lbl: document.querySelector("#btn-autoroute .lbl").textContent, progOff: document.getElementById("st-prog").hidden }; });
    check(progOn && rn1.progOff, "the status line shows a progress bar (step, stage, clock) while Finish routing runs, and hides it after");
    check(rn0.un > 0 && stopLbl === "Stop" && rn1.lbl === "Auto-route" && nPosts >= 1 && rn1.un < rn0.un && rn1.tracks > rn0.tracks && rn1.bad <= rn0.bad && rn1.parts === rn0.parts && rn1.h === rn0.h + 1 && (rn1.un ? nPosts >= 3 && /still open after 4 rounds: no part moved/.test(rn1.msg) : /^Everything routed/.test(rn1.msg)),
      `Finish routing with a router that finds nothing: ${nPosts} passes; the grid joins ${rn0.un - rn1.un} of ${rn0.un} open connections with ${rn1.tracks - rn0.tracks} tracks and no new rule message; every round (two over the whole board) undone, no part moved, one step to undo ("${rn1.msg}"); the button read ${stopLbl} meanwhile`);
    await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    // Route ▾ → Design from scratch: every unlocked part but the panel ones laid out again (nine layouts, turns chosen), the best
    // three routed (here by a router that finds nothing, so the grid finishers route); the best stays, the board as it was
    // included; one step to undo. Six resistors off ground and the heaters move, everything else is locked (one
    // step to undo), so the router has a few connections to lay per layout instead of the whole board
    await bw.evaluate(() => { const S = BoardApp.state, P = S.board.parts, busy = n => !n || n === "GND" || /^HTR/.test(n);
      const free = S.model.parts.filter(g => g.fp && g.type === "resistor" && P[g.key] && !P[g.key].locked && !S.model.pads.some(p => p.part === g.key && busy(p.netName))).slice(0, 6).map(g => g.key);
      const nets = new Set(S.model.pads.filter(p => free.includes(p.part)).map(p => p.netName));
      S.model.parts.forEach(g => { if (P[g.key] && !free.includes(g.key)) P[g.key].locked = true; });
      S.board.tracks.concat(S.board.vias).forEach(o => { if (!nets.has(o.net)) o.locked = true; }); BoardApp.commit(); });
    const ra0 = await bw.evaluate(() => { const S = BoardApp.state; return { parts: JSON.stringify(S.board.parts), h: S.hIndex, un: S.conn.unrouted, panel: JSON.stringify(S.model.parts.filter(g => ["pot", "jack", "terminal", "header", "switch", "iec", "fuse"].includes(g.type)).map(g => S.board.parts[g.key])) }; });
    nPosts = 0;
    await bw.click("#btn-route"); await bw.click("#btn-rearrange");
    await bw.waitForFunction(() => BoardApp.router.busy, null, { timeout: 5000 }).catch(() => {});
    await bw.waitForFunction(() => !BoardApp.router.busy, null, { timeout: 400000 }).catch(() => {});
    const ra1 = await bw.evaluate(() => { const S = BoardApp.state; return { parts: JSON.stringify(S.board.parts), h: S.hIndex, un: S.conn.unrouted, bad: S.drc.filter(d => ["clearance", "short", "courtyard", "edge"].includes(d.kind)).map(d => d.msg), msg: document.getElementById("st-msg").textContent, panel: JSON.stringify(S.model.parts.filter(g => ["pot", "jack", "terminal", "header", "switch", "iec", "fuse"].includes(g.type)).map(g => S.board.parts[g.key])) }; });
    const raOk = /^Designed the board: \d+ parts? placed \(best of 9 layouts, [3-6] routed/.test(ra1.msg) ? ra1.parts !== ra0.parts && ra1.h === ra0.h + 1 && ra1.un <= ra0.un : /^Made 9 layouts, routed [3-6]: none routed better/.test(ra1.msg) && ra1.parts === ra0.parts;
    check(raOk && nPosts >= 3 && ra1.panel === ra0.panel && !ra1.bad.length, `Design from scratch: ${nPosts} routing passes over three of nine layouts; "${ra1.msg.slice(0, 120)}"; panel parts stay, no clearance, courtyard or edge message`);
    if (ra1.h === ra0.h + 1) { await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200); }
    check(await bw.evaluate(p => JSON.stringify(BoardApp.state.board.parts) === p, ra0.parts), "Ctrl+Z puts every part back where it was before Design from scratch");
    await bw.keyboard.press("Control+z"); await bw.waitForTimeout(200);
    // Route ▾ → Freerouting…: an address typed as an IP gets the default port; both start commands name this page's address
    await bw.click("#btn-route"); await bw.click("#btn-router");
    const cmds = await bw.evaluate(() => [document.getElementById("router-cmd-java").textContent, document.getElementById("router-cmd-docker").textContent]);
    await bw.fill("#router-addr", "192.168.1.20"); await bw.click("#router-save");
    const addr = await bw.evaluate(() => [BoardApp.router.url, document.getElementById("router-modal").hidden]);
    check(addr[0] === "http://192.168.1.20:37864" && addr[1] && cmds.every(c => c.includes(`cors_origins=${new URL(U("")).origin}`)) && /docker run .*0\.0\.0\.0:37864/.test(cmds[1]),
      `the Freerouting dialog keeps another computer's address (${addr[0]}) and shows the Java and Docker commands for this page`);
    await bw.evaluate(() => { localStorage.removeItem("tubecad_router_url"); BoardApp.router.url = BoardRoute.DEFAULT_URL; });
    await ctx.unroute("http://127.0.0.1:37864/**");
    // the site's own Freerouting (on aerocat.tech; here this page's origin + /freerouting): its login answers a
    // redirect, told as "sign in"; the dialog offers it beside an address of your own, which stays
    const srv = new URL(U("")).origin + "/freerouting";
    await ctx.route(srv + "/**", route => route.fulfill({ status: 302, headers: { location: "https://login.invalid/" }, body: "" }));
    const so = await bw.evaluate(async s => { BoardApp.router.server = s; return (await BoardRoute.probe(s, 3000)).why; }, srv);
    await bw.click("#btn-route"); await bw.click("#btn-router");
    const own = await bw.evaluate(() => ({ where: !document.getElementById("router-where").hidden, own: document.getElementById("router-use-own").checked, addr: !document.getElementById("router-own").hidden }));
    await bw.check("#router-use-server");
    const sv = await bw.evaluate(() => ({ addr: document.getElementById("router-own").hidden, help: document.getElementById("router-own-help").hidden, signin: document.getElementById("router-signin").getAttribute("href") }));
    await bw.click("#router-test"); await bw.waitForFunction(() => /sign in/.test(document.getElementById("router-state").textContent), null, { timeout: 8000 }).catch(() => {});
    const st = await bw.evaluate(() => document.getElementById("router-state").textContent);
    await bw.click("#router-save");
    const saved = await bw.evaluate(() => [BoardApp.router.url, localStorage.getItem("tubecad_router_url")]);
    check(so === "signin" && own.where && own.own && own.addr && sv.addr && sv.help && sv.signin === srv + "/v1/system/status" && /sign in/.test(st) && saved[0] === srv && saved[1] === srv,
      `the site's Freerouting server: a login redirect reads as sign in ("${st.slice(0, 60)}…"); the dialog offers it beside your own address and keeps the choice (${saved[0]})`);
    await bw.evaluate(() => { localStorage.removeItem("tubecad_router_url"); BoardApp.router.url = BoardRoute.DEFAULT_URL; BoardApp.router.server = null; });
    await ctx.unroute(srv + "/**");
    // the server page (Status ↗ in the dialog): what a Freerouting says about itself, in words, and the routes this browser sent
    const fr = "http://127.0.0.1:37864";
    let prof = null;
    await ctx.route(fr + "/**", async (route, req) => {
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const u = new URL(req.url()).pathname, j = body => route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
      if (u === "/v1/system/status") return j({ status: "OK", cpu_load: 0.3, ram_used: 24, ram_available: 6, storage_available: 148845, session_count: 2 });
      if (u === "/v1/system/environment") return j({ freerouting_version: "2.5.0", app_started_at: new Date(Date.now() - 3 * 3600e3).toISOString(), java: "25.0.2", host: "Linux", architecture: "amd64" });
      // Freerouting 2.5 refuses a listing that does not name the calling tool (Freerouting-Environment-Host)
      if (u === "/v1/sessions/list") { if (!/^TubeAmpCAD\//.test(req.headers()["freerouting-environment-host"] || "")) return route.fulfill({ status: 400, headers: cors, body: "The 'Freerouting-Environment-Host' request header is required." });
        prof = req.headers()["freerouting-profile-id"]; return j([{ id: "s1" }, { id: "s2" }]); }
      if (u === "/v1/jobs/list/s1") return j([{ id: "j1", name: "amp-07", state: "COMPLETED", created_at: "2026-10-28T08:00:00Z", started_at: "2026-10-28T08:00:01Z", finished_at: "2026-10-28T08:00:08Z" }]);
      if (u === "/v1/jobs/list/s2") return j([{ id: "j2", name: "amp-02", state: "RUNNING", created_at: "2026-10-28T09:00:00Z" }]);
      return route.fulfill({ status: 404, body: "" });
    });
    await bw.click("#btn-route"); await bw.click("#btn-router");
    const stHref = await bw.evaluate(() => document.getElementById("router-status").getAttribute("href"));
    await bw.click("#router-cancel");
    const sp = await open("frstatus", stHref);
    await sp.waitForFunction(() => document.querySelectorAll("#jobs tr").length === 3 && /2\.5\.0/.test(document.getElementById("env").textContent), null, { timeout: 15000 }).catch(() => {});
    const sv2 = await sp.evaluate(() => ({ say: document.getElementById("say").textContent, pill: document.getElementById("pill").textContent, cpu: document.getElementById("cpu").textContent, ram: document.getElementById("ram").textContent, disk: document.getElementById("disk").textContent,
      env: document.getElementById("env").textContent, jobs: [...document.querySelectorAll("#jobs tr")].map(r => r.textContent), limits: document.getElementById("limits-card").hidden, w: document.body.scrollWidth, iw: innerWidth }));
    await sp.close();
    await ctx.unroute(fr + "/**");
    check(/url=http%3A%2F%2F127\.0\.0\.1%3A37864/.test(stHref) && /is up and idle/.test(sv2.say) && sv2.pill === "Up · idle" && sv2.cpu === "0.3 %" && sv2.ram === "24 MB of 30 MB" && sv2.disk === "145 GB" && /Freerouting2\.5\.0/.test(sv2.env) && /Running since.*\(3 h\)/.test(sv2.env)
      && sv2.jobs.length === 3 && /amp-02running/.test(sv2.jobs[1]) && /amp-07completed7\.0 s/.test(sv2.jobs[2]) && sv2.limits && prof && sv2.w <= sv2.iw,
      `Freerouting server page: "${sv2.say}"; CPU ${sv2.cpu}, memory ${sv2.ram}, disk ${sv2.disk}; ${sv2.jobs.length - 1} routes of this browser listed, newest first`);
    // a mounting hole made plated in the inspector, on GND: a ring the bottom pour joins, still no violations
    const [hx, hy] = await bw.evaluate(() => { const h = BoardApp.state.board.holes[3]; BoardApp.fit(); return BoardApp.toScreen(h.x, h.y); });
    const pcb = await bw.locator("#pcb").boundingBox();
    await bw.mouse.click(pcb.x + hx, pcb.y + hy);
    const sel = bw.locator("#inspector select").filter({ has: bw.locator("option[value=yes]") }).filter({ hasText: "Plated" });
    await sel.selectOption("yes");
    await bw.locator("#inspector select").filter({ hasText: "None (the screw only)" }).selectOption("GND");
    await bw.waitForTimeout(300);
    const ph = await bw.evaluate(() => { const S = BoardApp.state, h = S.board.holes[3], it = S.conn.items.find(x => x.kind === "hole" && x.hi === 3); return { h, net: it && S.model.names[it.net], drc: S.drc.filter(d => d.kind !== "thermal").map(d => d.msg), insp: document.getElementById("inspector").innerText }; });
    check(ph.h.plated && ph.h.net === "GND" && ph.net === "GND" && !ph.drc.length && /Ring Ø/.test(ph.insp), `the hole inspector makes a mounting hole plated on GND: a Ø ${ph.h.pad || 6} mm ring the GND pour joins (${ph.net}), ${ph.drc.length ? ph.drc.join("; ") : "no rule violations"}`);
    await bw.close();
    await cad.evaluate(() => { TubeCAD.state.sel.comps.clear(); TubeCAD.updateInspector(); });
  }
}
// --- SPICE export of a mains supply, a neon and a square wave: lines ngspice reads, as the engine runs ---
{
  const sp = await cad.evaluate(() => {
    const C = TubeCAD, S = C.state; S.comps = []; S.wires = [];
    const add = (type, params, x, y, rot) => { const c = C.makeComp(type, params, x, y, rot || 0); S.comps.push(c); return c; };
    const pin = (c, id) => C.compPins(c).find(p => p.id === id), wire = (a, b, h) => C.lRoute(a.x, a.y, b.x, b.y, h !== false).forEach(q => C.addSegment(...q));
    const gnd = p => { const g = add("ground", {}, p.x, p.y + 40); wire(p, pin(g, "G"), false); };
    const G = add("mains", { vrms: 230 }, 200, 300), T = add("ptx_cat", { model: "373BX", tap: "240" }, 400, 300);
    const D1 = add("diode", { model: "UF4007" }, 560, 200), D2 = add("diode", { model: "1N4007" }, 560, 400), CB = add("electrolytic", { c: 47e-6 }, 700, 340, 1), RL = add("resistor", { r: 5000 }, 800, 340, 1);
    const NE = add("neon", {}, 200, 520, 1), RN = add("resistor", { r: 330e3 }, 300, 460), SQ = add("siggen", { wave: "square", amp: 1, freq: 1000 }, 1000, 300), RS = add("resistor", { r: 1000 }, 1100, 240);
    wire(pin(G, "L"), pin(T, "P1")); wire(pin(G, "N"), pin(T, "P2")); gnd(pin(G, "N")); gnd(pin(T, "CT"));
    wire(pin(T, "HT1"), pin(D1, "A")); wire(pin(T, "HT2"), pin(D2, "A")); wire(pin(D1, "K"), pin(CB, "+")); wire(pin(D2, "K"), pin(CB, "+")); wire(pin(CB, "+"), pin(RL, "1")); gnd(pin(CB, "-")); gnd(pin(RL, "2"));
    wire(pin(G, "L"), pin(RN, "1")); wire(pin(RN, "2"), pin(NE, "A")); gnd(pin(NE, "K"));
    wire(pin(SQ, "+"), pin(RS, "1")); gnd(pin(RS, "2")); gnd(pin(SQ, "-"));
    S.sel.comps.clear(); S.sel.wires.clear(); C.commit();
    return C.spiceNetlist();
  });
  const ks = sp.match(/^K\S*( \S+)+$/gm) || [];
  check(/^V\S+ \S+ \S+ DC 0 SIN\(0 325\.\d+ 50 0 0 90\)$/m.test(sp) && ks.length >= 3 && ks.every(k => k.trim().split(" ").length === 4) && /^B\S+ .*I=.*ln\(1\+exp/m.test(sp) && /^B\S+ .*V=.*max\(-1,min\(1,50\*\(2\/pi\)\*asin\(sin/m.test(sp) && !/\bif\(/.test(sp),
    `SPICE export: the mains as a sine from its peak with its DC start (${(sp.match(/^V\S+ .*SIN.*$/m) || [""])[0]}), the transformer's coupling pairwise (${ks.length} K lines), the neon a B source, the square wave as the simulator makes it`);
  // ngspice, where it is installed, reads it and runs it
  const { execFileSync } = await import("node:child_process");
  let ng = null; try { execFileSync("ngspice", ["-v"], { stdio: "ignore" }); ng = true; } catch { ng = false; }
  if (ng) {
    const out = execFileSync("ngspice", ["-b"], { input: sp.replace(/^\.end\s*$/m, ".control\nrun\nprint mean(v(" + /^RRL?\S* (\S+) 0 5000$/m.exec(sp)?.[1] + "))\n.endc\n.end"), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
    check(!/error/i.test(out), "ngspice runs the exported supply without an error");
  }
}

// ---------------------------------------------------------------------------
// KiCad import (File ▾ → Open KiCad project…): the Gubin example's own KiCad export, picked in
// the file dialog, comes back as the same circuit with its board; the dialog says what came
// ---------------------------------------------------------------------------
{
  cad.once("dialog", d => d.accept().catch(() => {}));
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^07-/.test(x.file))));
  await cad.waitForFunction(() => TubeCAD.state.comps.some(c => c.label === "V1") && TubeCAD.state.board, null, { timeout: 30000 });
  const snap = () => cad.evaluate(() => {
    const S = TubeCAD.state;
    return { comps: S.comps.map(c => [c.type, c.x, c.y, c.rot, c.label, JSON.stringify(c.params)].join("|")).sort(), wires: S.wires.length,
      parts: Object.values(S.board.parts).map(p => [p.ref, p.fp, p.x, p.y, p.rot || 0, p.side || "F"].join("|")).sort(), vias: S.board.vias.length, zones: (S.board.zones || []).length, holes: (S.board.holes || []).length, outline: [S.board.outline.w, S.board.outline.h].join("×") };
  });
  const before = await snap();
  const files = await cad.evaluate(() => { const f = TubeCAD.kicadFiles(); return Object.keys(f).filter(n => /\.kicad_(sch|pcb|pro)$/.test(n)).map(n => ({ name: n, text: f[n] })); });
  const dialogs = []; const onDialog = d => { dialogs.push(d.message()); d.accept(); }; cad.on("dialog", onDialog);
  await cad.click("#btn-file"); await cad.click("#btn-kicad-open");
  await cad.setInputFiles("#kicad-input", files.map(f => ({ name: f.name, mimeType: "text/plain", buffer: Buffer.from(f.text, "utf8") })));
  await cad.waitForSelector("#kicad-modal:not([hidden])", { timeout: 30000 }).catch(() => {});
  const said = await cad.evaluate(() => { const m = document.getElementById("kicad-modal"); return m && !m.hidden ? { text: m.innerText.replace(/\s+/g, " "), board: !document.getElementById("kicad-board").hidden } : null; });
  await cad.click("#kicad-ok").catch(() => {});
  const after = await snap(), lost = before.comps.filter(x => !after.comps.includes(x)), extra = after.comps.filter(x => !before.comps.includes(x)), moved = before.parts.filter(x => !after.parts.includes(x));
  check(said && /KiCad project opened/.test(said.text) && /Sheets 3/.test(said.text) && said.board,
    `File ▾ → Open KiCad project… with the Gubin example's own export (${files.length} files): the list of what came (${said ? said.text.slice(0, 120) : "no dialog"}…) and Show the board`);
  check(!lost.length && !extra.length && after.wires === before.wires, `it comes back as the circuit it was: ${after.comps.length} parts and frames in place with their values, ${after.wires} wires${lost.length || extra.length ? ` (lost ${lost.slice(0, 2).join("; ")}; new ${extra.slice(0, 2).join("; ")})` : ""}`);
  check(!moved.length && after.parts.length === before.parts.length && after.vias === before.vias && after.zones === before.zones && after.holes === before.holes && after.outline === before.outline,
    `and its board: ${after.parts.length} footprints where they were (the heater terminals the board adds too), ${after.vias} vias, the pour, ${after.holes} holes, ${after.outline} mm${moved.length ? " (not: " + moved.slice(0, 3).join("; ") + ")" : ""}`);
  // a symbol the app has no part for stays as KiCad draws it, with its pins, and is listed in the inspector as an imported part
  const kept = await cad.evaluate(() => {
    const P = '(pin passive line (at X 0 A) (length 2.54) (name "N" (effects (font (size 1.27 1.27)))) (number "M" (effects (font (size 1.27 1.27)))))';
    const pin = (x, a, n, m) => P.replace("X", x).replace("A", a).replace("N", n).replace("M", m);
    const sch = `(kicad_sch (version 20230121) (generator eeschema) (uuid 11111111-0000-0000-0000-000000000001) (paper "A4")
      (lib_symbols (symbol "my:RELAYX" (in_bom yes) (on_board yes) (property "Reference" "K" (at 0 5 0)) (property "Value" "RELAYX" (at 0 -5 0))
        (symbol "RELAYX_0_1" (rectangle (start -5.08 2.54) (end 5.08 -2.54) (stroke (width 0.254) (type default)) (fill (type none))))
        (symbol "RELAYX_1_1" ${pin(-7.62, 0, "COIL", 1)} ${pin(7.62, 180, "NO", 2)})))
      (symbol (lib_id "my:RELAYX") (at 101.6 50.8 0) (unit 1) (in_bom yes) (on_board yes) (uuid 11111111-0000-0000-0000-000000000002)
        (property "Reference" "K1" (at 101.6 44 0)) (property "Value" "RELAYX" (at 101.6 57 0)) (property "Footprint" "my:RelayX" (at 0 0 0))
        (pin "1" (uuid 11111111-0000-0000-0000-000000000003)) (pin "2" (uuid 11111111-0000-0000-0000-000000000004))
        (instances (project "x" (path "/11111111-0000-0000-0000-000000000001" (reference "K1") (unit 1)))))
      (sheet_instances (path "/" (page "1"))))`;
    return TubeCAD.openKicad([new File([sch], "x.kicad_sch")]).then(res => {
      const S = TubeCAD.state, c = S.comps.find(c => c.label === "K1"); if (!c) return null;
      S.sel.comps.clear(); S.sel.comps.add(c.id); TubeCAD.updateInspector();
      const m = document.getElementById("kicad-modal"), text = m.innerText.replace(/\s+/g, " "); m.hidden = true;
      return { type: c.type, pins: c.params.sym.pins.map(p => p.num + " " + p.name).join(", "), insp: document.getElementById("inspector").innerText.replace(/\s+/g, " ").slice(0, 200), kept: res.report.kept, text, bom: JSON.stringify(TubeCAD.bomData()).includes("RELAYX") };
    });
  });
  check(kept && kept.type === "kicad" && kept.pins === "1 COIL, 2 NO" && kept.kept === 1 && /Imported part \(KiCad\)/.test(kept.insp) && /Kept as drawn in KiCad 1/.test(kept.text) && kept.bom,
    `a symbol the app has no part for is kept as KiCad draws it: an imported part with its pins (${kept && kept.pins}), in the inspector and the bill of materials`);
  cad.off("dialog", onDialog);
}
