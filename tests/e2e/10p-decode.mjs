// Logic analyser decode in the Transient tab: after a board's run + Decode… offers the buses its sketch used,
// each decoder lists what went over its lines (the I²C transfers to the display's address, the text printed
// on Serial), draws its lanes from the pins' own edges, a row zooms the charts to its transfer, a decoder
// with no lines says what to pick, and a second board address that nobody answers is marked.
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
{
  const code = await cad.evaluate(async () => {
    const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
    await C.openExample(C.EXAMPLES.find(x => x.file.startsWith("22-"))); await new Promise(r => setTimeout(r, 600));
    const U = S.comps.find(c => c.type === "mcu"); C.mcu().open(U); await new Promise(r => setTimeout(r, 400));
    S.tran.decs.length = 0;
    return U.params.code;
  });
  check(/LiquidCrystal_I2C/.test(code) && /Serial\.begin\(9600\)/.test(code), "example 22's sketch drives an I²C display and prints on Serial at 9600 baud");
  const err = await run(2);
  check(!err, `the board runs for 2 s${err ? ` (${err})` : ""}`);
  await cad.click("#btn-analyze"); await cad.click("#btn-transient"); await cad.keyboard.press("Escape");
  await cad.evaluate(() => TubeCAD.transient.render());
  const offers = await cad.evaluate(() => [...document.querySelectorAll("#tr-dec-add optgroup")].map(g => [g.label, [...g.children].map(o => o.textContent)]));
  check(offers.length === 2 && offers[0][0] === "In this run" && /^I²C of A1 \(A4, A5\)$/.test(offers[0][1][0]) && /^Serial of A1 \(.*TX.*, 9600 baud\)$/.test(offers[0][1][1]) && offers[1][1].join() === "I²C…,SPI…,Serial…,1-Wire…",
    `+ Decode… offers the buses of the run and each decoder by hand (${JSON.stringify(offers)})`);

  // I²C: every transfer goes to the display's backpack at 0x27 and is answered; the lanes are the pins' own edges
  await cad.selectOption("#tr-dec-add", "o0");
  const i2c = await cad.evaluate(() => {
    const el = document.querySelector("#tr-pane .tr-dec"), d = TubeCAD.transient.decoded(TubeCAD.state.tran.decs[0]), r = TubeCAD.state.tran.result;
    const scl = r.digital.find(x => /#A5$/.test(x.name));
    return { name: el.querySelector(".tr-dec-name").textContent, info: el.querySelector(".tr-info").textContent, rows: [...el.querySelectorAll(".tr-dec-row")].map(q => q.textContent), lanes: el.querySelectorAll("svg .tr-lane").length,
      frames: d.frames.length, all: d.frames.every(f => f.addr === 0x27 && !f.read && f.ack && !f.bad), edges: scl.t.length, more: (el.querySelector(".tr-dec-all") || {}).textContent, lines: [...el.querySelectorAll(".tr-dec-line")].map(q => q.value) };
  });
  check(i2c.name === "I²C" && i2c.lines.join() === "D(A1:A5),D(A1:A4)" && i2c.lanes === 2, `the I²C decoder comes with its lines picked and a lane for each (${i2c.lines.join(", ")}; ${i2c.lanes} lanes)`);
  check(i2c.frames > 100 && i2c.all && i2c.edges > 18 * i2c.frames, `${i2c.frames} transfers, every one a write to 0x27 that is answered; SCL has ${i2c.edges} recorded edges (nine clocks a byte)`);
  check(i2c.rows.length === 12 && /0x27 write: [0-9A-F]{2}$/.test(i2c.rows[0]) && i2c.info.startsWith(`${i2c.frames} transfers`) && i2c.more === `Show all ${i2c.frames}`, `the table lists the first twelve ("${i2c.rows[0]}") under "${i2c.info}", with ${i2c.more}`);

  // a row zooms every chart to its transfer; there the single bytes are drawn as boxes with the address first
  await cad.click("#tr-pane .tr-dec-row:nth-child(2)");
  const zoom = await cad.evaluate(() => {
    const T = TubeCAD.state.tran, el = document.querySelector("#tr-pane .tr-dec"), row = el.querySelector(".tr-dec-row");
    return { view: T.view, t0: +row.dataset.t0, t1: +row.dataset.t1, rows: el.querySelectorAll(".tr-dec-row").length, boxes: [...el.querySelectorAll("svg .tr-dec-box text")].map(q => q.textContent), marks: [...el.querySelectorAll("svg .tr-dec-mark text")].map(q => q.textContent), ticks: new Set([...el.querySelectorAll("svg text.ax[text-anchor=middle]")].map(q => q.textContent)).size, n: el.querySelectorAll("svg text.ax[text-anchor=middle]").length };
  });
  check(zoom.view && zoom.view[0] < zoom.t0 && zoom.view[1] > zoom.t1 && zoom.view[1] - zoom.view[0] < 3 * (zoom.t1 - zoom.t0) && zoom.rows >= 1 && zoom.rows <= 3, `a click on a row zooms to its transfer (${zoom.view ? ((zoom.view[1] - zoom.view[0]) * 1e6).toFixed(0) : "?"} µs shown, ${zoom.rows} row(s) in it)`);
  check(zoom.boxes[0] === "27 W" && /^[0-9A-F]{2}$/.test(zoom.boxes[1]) && zoom.marks.slice(0, 2).join() === "S,P", `zoomed in, the bytes are boxes between the start and the stop: ${zoom.marks[0]} ${zoom.boxes.join(" ")} ${zoom.marks[1]}`);
  check(zoom.ticks === zoom.n && zoom.n >= 4, `every line of the time axis has a label of its own this deep in (${zoom.n} labels, ${zoom.ticks} different)`);
  await cad.click("#btn-tr-all");

  // Serial: the lines decoded from the TX pin are the lines the serial monitor shows
  await cad.selectOption("#tr-dec-add", "o1");
  const ser = await cad.evaluate(() => {
    const C = TubeCAD, T = C.state.tran, U = C.mcu().current(), d = C.transient.decoded(T.decs[1]);
    const mon = ((T.result.mcu[U.id] || {}).serial || []).map(q => q.s).join("").split(/\r?\n/).filter(Boolean);
    return { got: d.frames.map(f => f.text), mon, baud: document.querySelector("#tr-pane .tr-dec-baud").value, n: document.querySelectorAll("#tr-pane .tr-dec").length };
  });
  check(ser.n === 2 && ser.baud === "9600" && ser.got.length >= 1 && ser.got.join("|") === ser.mon.slice(0, ser.got.length).join("|") && ser.mon.length - ser.got.length <= 1, `Serial at ${ser.baud} baud decodes to the serial monitor's lines ("${ser.got[0]}", ${ser.got.length} of ${ser.mon.length})`);
  // with the baud field empty the rate is found from the line
  await cad.fill("#tr-pane .tr-dec-baud", ""); await cad.press("#tr-pane .tr-dec-baud", "Tab");
  const auto = await cad.evaluate(() => { const d = TubeCAD.transient.decoded(TubeCAD.state.tran.decs[1]); return { baud: d.baud, n: d.frames.length, info: document.querySelectorAll("#tr-pane .tr-dec")[1].querySelector(".tr-info").textContent }; });
  check(auto.baud === 9600 && auto.n === ser.got.length && /9600 baud$/.test(auto.info), `with the baud field empty the rate is found from the shortest pulse (${auto.info})`);
  await cad.fill("#tr-pane .tr-dec-baud", "7"); await cad.press("#tr-pane .tr-dec-baud", "Tab");
  check(await cad.evaluate(() => document.querySelector("#tr-pane .tr-dec-baud").classList.contains("bad") && !TubeCAD.state.tran.decs[1].o.baud), "a baud rate that is none is marked and not taken");

  // a decoder added by hand has no lines yet and says what to pick; picking them decodes
  await cad.selectOption("#tr-dec-add", "onewire");
  const hand = await cad.evaluate(() => { const el = document.querySelectorAll("#tr-pane .tr-dec")[2]; return { msg: el.querySelector(".tr-err").textContent, svg: !!el.querySelector("svg"), opts: [...el.querySelectorAll(".tr-dec-line optgroup")].map(g => g.label) }; });
  check(/^Pick Data: a pin of the board, a logic net, or a net by its voltage$/.test(hand.msg) && !hand.svg && hand.opts.join() === "Pins and logic nets,Nets (by their voltage)", `a 1-Wire decoder with no line says "${hand.msg}"`);
  await cad.selectOption('#tr-pane .tr-dec[data-k="2"] .tr-dec-line', "D(A1:A4)");
  const none = await cad.evaluate(() => { const el = document.querySelectorAll("#tr-pane .tr-dec")[2]; return { text: el.textContent, svg: !!el.querySelector("svg .tr-lane") }; });
  check(none.svg && /Nothing was read on this line in this run: no reset pulse\./.test(none.text), "pointed at the I²C data line it draws the lane and says there is no reset pulse on it");
  await cad.click('#tr-pane .tr-dec[data-k="2"] .tr-dec-x');
  check(await cad.evaluate(() => TubeCAD.state.tran.decs.length === 2 && document.querySelectorAll("#tr-pane .tr-dec").length === 2), "× removes a decoder");

  // CSV: a row per transfer
  const csv = await cad.evaluate(() => { const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {}; try { return TubeCAD.transient.decodeCsv(0); } finally { HTMLAnchorElement.prototype.click = c; } });
  check(csv.split("\n")[0] === "time,read" && csv.trim().split("\n").length === i2c.frames + 1 && /^[\d.e-]+,"0x27 write: [0-9A-F]{2}"$/.test(csv.split("\n")[1]), `CSV saves the ${i2c.frames} transfers ("${csv.split("\n")[1]}")`);

  // the logic pane draws a pin from its own record: a path with the transfer's edges, not the run's time points
  await cad.evaluate(() => { TubeCAD.transient.setTraces(["D(A1:A5)"]); });
  if (!(await cad.evaluate(() => !!TubeCAD.state.tran.panes[0].logic))) await cad.click('#tr-pane .tr-logic-b[data-p="0"]');   // (a board's pins come as lanes by themselves)
  await cad.click("#tr-pane .tr-dec-row:nth-child(2)");
  const pane = await cad.evaluate(() => { const p = document.querySelector('#tr-pane svg.tr-logic[data-pane="0"] path.tr-lane'); return p ? (p.getAttribute("d").match(/V/g) || []).length : -1; });
  check(pane >= 36, `the logic pane shows the clock of one transfer edge by edge (${pane} edges drawn)`);
  await cad.click('#tr-pane .tr-logic-b[data-p="0"]'); await cad.click("#btn-tr-all");

  // an address with no chip: the transfer is marked, in words and in the count
  await cad.evaluate(() => { const C = TubeCAD, U = C.mcu().current(); U.params.code = U.params.code.replace(/void loop\(\)\s*\{/, "void loop() {\n  Wire.beginTransmission(0x51); Wire.endTransmission();"); });
  const err2 = await run(1.2);
  const bad = await cad.evaluate(() => { TubeCAD.transient.render(); const el = document.querySelector("#tr-pane .tr-dec"), d = TubeCAD.transient.decoded(TubeCAD.state.tran.decs[0]), f = d.frames.find(q => q.bad); return { n: d.frames.filter(q => q.bad).length, text: f && f.text, info: el.querySelector(".tr-info").textContent }; });
  check(!err2 && bad.n >= 1 && bad.text === "0x51 write (no answer)" && new RegExp(`, ${bad.n} with an error`).test(bad.info), `an address with no chip on the bus: "${bad.text}", counted in "${bad.info}"`);
  await cad.evaluate(() => { TubeCAD.state.tran.decs.length = 0; TubeCAD.transient.render(); });
}
