// The serial plotter in the Code tab: Plotter in the serial monitor's head draws what a sketch prints as
// curves (labels name them, a legend key hides one, the arrow keys read a point out), a sketch that prints
// words gets a note in place of a chart, and the text comes back at a second press.
import { cad, check } from "./harness.mjs";

cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const run = stop => cad.evaluate(async stop => {
  const C = TubeCAD, S = C.state;
  const st = document.getElementById("cd-stop"); st.value = String(stop); st.dispatchEvent(new Event("change"));
  C.mcu().runSketch(); await new Promise(r => setTimeout(r, 300));
  const t0 = performance.now();
  while (S.tran.job && performance.now() - t0 < 120000) await new Promise(r => setTimeout(r, 100));
  await new Promise(r => setTimeout(r, 300));
  return S.tran.result ? null : S.tran.error || "no result";
}, stop);
const setCode = code => cad.evaluate(async code => { const ta = document.getElementById("cd-text"); ta.value = code; ta.dispatchEvent(new Event("input", { bubbles: true })); await new Promise(r => setTimeout(r, 900)); return TubeCAD.mcu().check().filter(p => p.kind === "err").length; }, code);
const seen = () => cad.evaluate(() => {
  const $ = id => document.getElementById(id), d = TubeCAD.mcu().plot.data;
  return { pressed: $("btn-cd-plot").getAttribute("aria-pressed"), chart: !$("cd-plot").hidden && !$("cd-plot-chart").hidden, text: !$("cd-serial").hidden, empty: $("cd-plot-empty").hidden ? "" : $("cd-plot-empty").textContent.replace(/\s+/g, " ").trim(),
    read: $("cd-plot-read").textContent, more: $("cd-plot-read").title, keys: [...document.querySelectorAll("#cd-plot-legend .sp-key")].map(k => `${k.children[1].textContent}=${k.children[2].textContent}${k.getAttribute("aria-pressed") === "true" ? "" : " (off)"}`),
    paths: document.querySelectorAll("#cd-plot-chart .sp-line").length, label: (document.querySelector("#cd-plot-chart svg") || { getAttribute: () => "" }).getAttribute("aria-label"),
    series: d ? d.series.map(q => ({ name: q.name, n: q.y.length, lo: Math.min(...q.y), hi: Math.max(...q.y), t1: q.t[q.t.length - 1] })) : [], span: !$("cd-plot-span").hidden, times: !$("cd-times-wrap").hidden, copy: $("btn-cd-copy").textContent,
    fits: $("cd-plot-chart").getBoundingClientRect().bottom <= $("cd-ser-box").getBoundingClientRect().bottom + $("cd-ser-box").scrollHeight - $("cd-ser-box").clientHeight + 1 };
});
{
  // a board that counts: a ramp and a square from it, printed with labels
  const errs = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
    S.comps = []; S.wires = []; const U = C.makeComp("mcu", { board: "uno" }, 300, 300, 0); S.comps.push(U);
    const g = C.compPins(U).find(q => q.id === "GND"); S.comps.push(C.makeComp("ground", {}, g.x, g.y, 0)); C.commit(); C.mcu().open(U);
    await new Promise(r => setTimeout(r, 500)); return 0;
  });
  const n = await setCode(`int n = 0;
void setup() {
  Serial.begin(115200);
  Serial.println("Counter demo");
}
void loop() {
  Serial.print("Ramp:");
  Serial.print(n % 20);
  Serial.print(",Square:");
  Serial.println((n / 10) % 2 ? 100 : 0);
  n++;
  delay(20);
}
`);
  check(!errs && !n, "a counting sketch with labelled prints has no errors");
  if (await cad.getAttribute("#btn-cd-plot", "aria-pressed") === "true") await cad.click("#btn-cd-plot");
  const err = await run(1);
  const t = await seen();
  check(!err && t.pressed === "false" && t.text && !t.chart && t.copy === "Copy output" && !t.span, `after the run the monitor shows the text, with Plotter not pressed${err ? ` (${err})` : ""}`);

  await cad.click("#btn-cd-plot"); await cad.waitForTimeout(200);
  const p = await seen(), R = p.series[0] || {}, Q = p.series[1] || {};
  check(p.pressed === "true" && p.chart && !p.text && p.span && !p.times && p.copy === "Copy numbers", "Plotter swaps the text for the chart, Time of each line for the time shown, Copy output for Copy numbers");
  check(p.series.length === 2 && R.name === "Ramp" && Q.name === "Square" && R.n > 40 && R.n === Q.n && R.lo === 0 && R.hi === 19 && Q.lo === 0 && Q.hi === 100, `two curves named by their labels, a point a line: Ramp 0 to 19, Square 0 to 100 (${R.n} points)`);
  check(p.paths === 2 && /^Plot of Ramp, Square over [\d.]+ s$/.test(p.label) && p.keys.length === 2 && /^Ramp=\d+$/.test(p.keys[0]) && /^Square=(0|100)$/.test(p.keys[1]), `the chart has a line for each and the legend their last values (${p.keys.join(", ")})`);
  check(new RegExp(`^${R.n} lines plotted, 0\\.00 to ${R.t1.toFixed(2)} s; 1 without numbers left out$`).test(p.read) && p.more === "The first line left out: “Counter demo”", `under it: "${p.read}" (its hint: ${p.more})`);
  check(p.fits, "the chart stays inside the monitor's box (which scrolls when the drawer is short)");

  // a key hides its curve; the scale then fits the other
  await cad.click("#cd-plot-legend .sp-key:nth-child(2)"); await cad.waitForTimeout(150);
  const h = await seen(), geo = await cad.evaluate(() => TubeCAD.mcu().plot.geo.hi);
  check(h.paths === 1 && / \(off\)$/.test(h.keys[1]) && /; 1 hidden$/.test(h.read) && geo < 25, `a click on Square's key hides it and the scale closes on Ramp (top ${geo.toFixed(1)})`);
  await cad.click("#cd-plot-legend .sp-key:nth-child(2)"); await cad.waitForTimeout(150);

  // the keyboard reads points out: End, then one back; Esc lets go
  await cad.focus("#cd-plot-chart"); await cad.keyboard.press("End");
  const k1 = await seen(); await cad.keyboard.press("ArrowLeft"); const k2 = await seen();
  const m1 = /^At ([\d.]+) s: Ramp (\d+) · Square (\d+)$/.exec(k1.read), m2 = /^At ([\d.]+) s: Ramp (\d+) · Square (\d+)$/.exec(k2.read);
  check(m1 && m2 && +m2[1] < +m1[1] && (+m2[2] + 1) % 20 === +m1[2] && await cad.evaluate(() => document.querySelectorAll("#cd-plot-chart .sp-cursor").length === 1), `End reads the last point, ← the one before ("${k1.read}", "${k2.read}")`);
  await cad.keyboard.press("Escape");
  check(/lines plotted/.test((await seen()).read) && await cad.evaluate(() => !document.querySelector("#cd-plot-chart .sp-cursor")), "Esc lets go of the point");

  // the pointer does the same
  const box = await (await cad.$("#cd-plot-chart")).boundingBox();
  await cad.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2); await cad.waitForTimeout(100);
  check(/^At [\d.]+ s: Ramp \d+ · Square \d+$/.test((await seen()).read), "the pointer over the chart reads the nearest point out");
  await cad.mouse.move(box.x - 300, box.y - 100); await cad.waitForTimeout(100);

  // the last 2 s of a 1 s run is all of it; the choice is kept
  const csv = await cad.evaluate(() => SerialPlot.csv(TubeCAD.mcu().plot.data).split("\n"));
  check(csv[0] === "Time (s),Ramp,Square" && csv.length === R.n + 2 && /^[\d.]+,0,0$/.test(csv[1]), `Copy numbers has a header and a row a line (${csv[0]} / ${csv[1]} …)`);

  // a sketch that prints words: a note in place of the chart
  await setCode(`void setup() {
  Serial.begin(9600);
  Serial.println("Hello");
  Serial.println("Device found at 0x27");
}
void loop() { }
`);
  const err2 = await run(0.2);
  const e = await seen();
  check(!err2 && !e.chart && !e.keys.length && /^No numbers to plot\. 2 lines printed in this run have no numbers the plotter can read \(the first: “Hello”\)\. The plotter draws lines such as these, each printed with Serial\.println\(\): 512 512,300 Temp:23\.5,Hum:40 How it works$/.test(e.empty), `words only: "${e.empty}"`);

  await cad.click("#btn-cd-plot"); await cad.waitForTimeout(150);
  const b = await seen();
  check(b.pressed === "false" && b.text && b.copy === "Copy output" && /Device found at 0x27/.test(await cad.textContent("#cd-serial")), "Plotter pressed again brings the text back");
  check(await cad.evaluate(() => JSON.parse(localStorage.getItem("tubecad_code")).plot === false), "the choice is kept for the next visit");
}
