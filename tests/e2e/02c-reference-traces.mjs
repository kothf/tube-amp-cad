// Reference traces: the Bode plotter, the spectrum analyzer and the oscilloscope keep what their
// screen shows, draw it dimmed under the live traces after a change, read measured files (REW,
// CSV) and save the screen as CSV
import { cad, check, open } from "./harness.mjs";

{
  await cad.bringToFront();
  const settle = () => cad.evaluate(async () => { await new Promise(q => setTimeout(q, 300)); for (let k = 0; k < 600 && TubeCAD.state.sim.busy; k++) await new Promise(q => setTimeout(q, 100)); });
  const sid = await cad.evaluate(async () => {
    window.confirm = () => true; if (window.I18n && window.I18n.lang !== "en") window.I18n.set("en");
    await TubeCAD.openExample(TubeCAD.EXAMPLES.find(e => e.file.startsWith("03-")));
    return TubeCAD.state.comps.find(c => c.type === "scope").id;
  });
  await settle();
  const win = async (name, url, obj) => { const p = await open(name, `${url}?scope=${sid}`); await p.evaluate(() => { localStorage.removeItem("tubecad_ref_bode"); localStorage.removeItem("tubecad_ref_spectrum"); localStorage.removeItem("tubecad_ref_scope"); }); await p.waitForFunction(o => window[o] && window[o].refs && window[o].refs(), obj); await p.waitForTimeout(2500); return p; };
  const bode = await win("bode-ref", "bode.html", "Bode"), spec = await win("spectrum-ref", "spectrum_analyzer.html", "Spectrum"), scope = await win("scope-ref", "oscilloscope.html", "Scope");
  for (const [p, o] of [[bode, "Bode"], [spec, "Spectrum"], [scope, "Scope"]]) { await p.evaluate(o => window[o].draw(), o); await p.click("#ref-keep"); }
  const kept = await Promise.all([bode, spec, scope].map(p => p.evaluate(() => document.querySelectorAll("#ref-list .ref-row").length)));
  check(kept.every(n => n === 1), `Keep as reference adds one reference in each window (${kept})`);
  // a change to the circuit: the first stage's anode resistor three times larger, so CH1's gain moves
  await cad.bringToFront();
  const what = await cad.evaluate(() => { const S = TubeCAD.state, r = S.comps.find(c => c.type === "resistor" && c.params.r >= 1e3 && c.params.r <= 3e3); r.params.r *= 3; TubeCAD.commit(); TubeCAD.runSim("live"); return r.label; });
  await settle(); await cad.waitForTimeout(3000);
  await bode.bringToFront(); await bode.evaluate(() => Bode.draw());
  const b = await bode.evaluate(() => ({ curves: Bode.refCurves().map(c => c.key), resp: document.getElementById("resp").innerText }));
  const d1 = /Δ vs Run \d\d:\d\d\s+([+−])([\d.]+) dB (at all frequencies|at [\d.]+k?Hz)\s+\+?−?([\d.]+) dB/.exec(b.resp);
  check(b.curves.join() === "ch1,ch2" && d1 && +d1[2] > 0.5 && +d1[4] < 0.05, `Bode: the kept CH1 and CH2 are drawn and the table gives CH1's change after ${what} (${(d1 || [b.resp.split("\n").pop()])[0]})`);
  await bode.evaluate(() => Bode.refs().load("* REW export\nFreq(Hz)  SPL(dB)  Phase(degrees)\n20, -1.0, 10\n100, -0.2, 2\n1000, 0, 0\n10000, -0.3, -5\n20000, -1.2, -12\n", "measured-amp.txt"));
  const m = await bode.evaluate(() => ({ list: document.getElementById("ref-list").innerText, resp: document.getElementById("resp").innerText, n: Bode.refCurves().length }));
  check(/measured-amp\s+Measured · 5 points, 20Hz – 20kHz · with phase/.test(m.list) && /Δ vs measured-amp\s+\+1\.\d\d dB at 20kHz/.test(m.resp) && m.n === 3,
    `Bode: a REW text file loads as a measured reference, matched at 1 kHz (${m.resp.split("\n").pop()})`);
  const csv = await bode.evaluate(() => Bode.csv());
  check(csv && /^Frequency \(Hz\),CH1 gain \(dB\),CH1 phase \(deg\),CH2 gain \(dB\),CH2 phase \(deg\)\n/.test(csv.text) && csv.text.split("\n").length > 100, `Bode: Save CSV writes frequency, gain and phase of each trace (${csv && csv.text.split("\n").length} lines)`);
  // the CSV reads back as a measured reference (one program's output is another's input)
  const back = await bode.evaluate(t => { Bode.refs().load(t, "frequency-response.csv"); return Bode.refs().list().map(r => r.name + ":" + r.f.length); }, csv.text);
  check(back.length === 3 && /^frequency-response:\d{3}$/.test(back[2]), `Bode: the saved CSV loads back (${back})`);
  await bode.click(".ref-del[data-i='0']");
  const left = await bode.evaluate(() => Bode.refs().list().map(r => r.name));
  check(left.length === 2 && left[0] === "measured-amp", `Bode: × removes one reference (${left})`);
  await bode.click("#ref-clear");
  check(await bode.evaluate(() => Bode.refs().list().length === 0 && !document.getElementById("ref-clear")), "Bode: Remove all references empties the list");

  await spec.bringToFront(); await spec.evaluate(() => Spectrum.draw());
  const s = await spec.evaluate(() => ({ lv: Spectrum.refLevels(), head: document.getElementById("harm-head").innerText, h2: [...document.querySelectorAll("#harm tr")][1].innerText }));
  check(s.lv.length === 1 && s.lv[0].pts.length >= 10 && /Ref/.test(s.head) && /^H2\s+2kHz\s+-[\d.]+ dBc\s+[\d.]+\s+-[\d.]+$/.test(s.h2.trim()), `Spectrum: the kept lines are drawn and the harmonic table has a Ref column (${s.h2.replace(/\s+/g, " ")})`);
  await spec.evaluate(() => Spectrum.refs().load("Frequency;Level\n1000;0\n2000;-55,5\n3000;-70\n", "analyzer.csv"));
  const s2 = await spec.evaluate(() => Spectrum.refLevels().map(r => r.kind + ":" + r.pts.length + ":" + (r.pts[1] || [])[1]));
  check(s2.join() === "sim:" + s.lv[0].pts.length + ":" + s.lv[0].pts[1][1] + ",file:3:-55.5", `Spectrum: a CSV with ';' and decimal commas loads (${s2})`);

  await scope.bringToFront();
  await scope.selectOption("#ch1-cpl", "ac"); await scope.selectOption("#ch2-cpl", "ac"); await scope.evaluate(() => Scope.draw());
  const sc = await scope.evaluate(() => ({ refs: Scope.refTraces().map(r => r.k + (r.off ? ":off" : "")), meas: document.getElementById("meas").innerText }));
  check(sc.refs.join() === "ch1,ch2", `Scope: the kept period of both channels is drawn on AC coupling (${sc.refs})`);
  await scope.selectOption("#ch1-cpl", "dc"); await scope.evaluate(() => Scope.draw());
  const off = await scope.evaluate(() => ({ refs: Scope.refTraces().map(r => r.k + (r.off ? ":off" : "")), meas: document.getElementById("meas").innerText }));
  check(off.refs[0] === "ch1:off" && /CH1 is off the screen: its DC level is -?[\d.]+V away\. Set CH1 Coupling to AC/.test(off.meas), `Scope: a DC-coupled reference off the screen says how far away it is (${off.meas.split("\n").pop()})`);
  const bad = await scope.evaluate(() => { Scope.refs().load("time,volts\nabc\n", "empty.csv"); return document.getElementById("ref-note").textContent; });
  check(/No numbers found/.test(bad), `Scope: a file with no numbers is refused with a note (${bad})`);
  await Promise.all([bode, spec, scope].map(p => p.close()));
  await cad.bringToFront(); await cad.evaluate(() => TubeCAD.undo());
}
