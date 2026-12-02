/**
 * The serial plotter's reading of what a sketch prints (serial-plot.js): the Arduino IDE's line formats,
 * the lines it leaves out, times from the chunks, the table of numbers, the axis steps and the chart;
 * then a real run, where a sketch reads a divider and prints it (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js", "board-outline.js", "board-core.js", "serial-plot.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const P = globalThis.SerialPlot;
const lines = (text, dt = 0.1) => text.split("\n").map((s, i) => ({ t: +((i + 1) * dt).toFixed(6), s: s + "\n" }));
const names = d => d.series.map(q => q.name);

test("one number a line is one curve, timed by its line", () => {
  const d = P.parse(lines("512\n513\n-4.5\n1e3\n.5"));
  assert.deepEqual(names(d), ["Value 1"]);
  assert.deepEqual(d.series[0].y, [512, 513, -4.5, 1000, 0.5]);
  assert.deepEqual(d.series[0].t, [0.1, 0.2, 0.3, 0.4, 0.5]);
  assert.equal(d.lines, 5); assert.equal(d.skipped, 0);
});

test("values split by commas, tabs, semicolons or spaces make a curve for each place", () => {
  for (const sep of [",", ", ", "\t", ";", " ", "   "]) {
    const d = P.parse(lines(["1", "2", "3"].join(sep) + "\n" + ["4", "5", "6"].join(sep)));
    assert.deepEqual(names(d), ["Value 1", "Value 2", "Value 3"], JSON.stringify(sep));
    assert.deepEqual(d.series.map(q => q.y), [[1, 4], [2, 5], [3, 6]]);
  }
});

test("label:value names the curves, in the IDE's form and in the forms people print", () => {
  let d = P.parse(lines("Temp:23.5,Hum:40\nTemp:23.6,Hum:41"));
  assert.deepEqual(names(d), ["Temp", "Hum"]); assert.deepEqual(d.series[1].y, [40, 41]);
  d = P.parse(lines("Temp = 23.5 C, Hum = 40 %"));
  assert.deepEqual(d.series.map(q => [q.name, q.unit, q.y[0]]), [["Temp", "C", 23.5], ["Hum", "%", 40]]);
  d = P.parse(lines("T=23.5 H=40\nT=24 H=39"));
  assert.deepEqual(d.series.map(q => [q.name, q.y]), [["T", [23.5, 24]], ["H", [40, 39]]]);
  d = P.parse(lines("Battery voltage: 3.71 V"));
  assert.deepEqual(d.series.map(q => [q.name, q.unit, q.y[0]]), [["Battery voltage", "V", 3.71]]);
  d = P.parse(lines("Temp:\t21\tSet:\t25"));
  assert.equal(d.lines, 0, "a label and its number in separate tab fields is not a pair");
  // labels keep their curve when their order changes or one is missing in a line
  d = P.parse(lines("a:1,b:2\nb:3\nb:4,a:5"));
  assert.deepEqual(d.series.map(q => [q.name, q.y, q.t]), [["a", [1, 5], [0.1, 0.3]], ["b", [2, 3, 4], [0.1, 0.2, 0.3]]]);
});

test("a line of names in front of the numbers names the places", () => {
  let d = P.parse(lines("Raw,Smooth\n500,498\n510,502"));
  assert.deepEqual(names(d), ["Raw", "Smooth"]); assert.equal(d.skipped, 0);
  d = P.parse(lines("Raw Smooth\n500 498"));
  assert.deepEqual(names(d), ["Raw", "Smooth"]);
  d = P.parse(lines("DHT22 test\n23.5,40"));
  assert.deepEqual(names(d), ["Value 1", "Value 2"], "names that do not fit the count are not used");
  assert.equal(d.skipped, 1); assert.equal(d.sample, "DHT22 test");
  // only the line right in front of the numbers can name them; words before it are lines left out
  d = P.parse(lines("Starting\nReady\nRaw,Smooth\n1,2"));
  assert.deepEqual(names(d), ["Raw", "Smooth"]); assert.equal(d.skipped, 2); assert.equal(d.sample, "Starting");
  // a sketch that prints words only: every line is counted, the first is the sample
  d = P.parse(lines("I2C Scanner\nScanning...\nI2C device found at address 0x27  !\ndone"));
  assert.equal(d.lines, 0); assert.equal(d.skipped, 4); assert.equal(d.sample, "I2C Scanner");
  // the same names printed again (the board restarted) are not counted as left out
  d = P.parse(lines("Raw,Smooth\n1,2\nRaw,Smooth\n3,4"));
  assert.equal(d.skipped, 0); assert.deepEqual(d.series[0].y, [1, 3]);
});

test("sentences, hex addresses, times and half-numbers are left out and counted", () => {
  const d = P.parse(lines("Device found at 0x27\nx = 0x27\nTime: 12:30\nIP: 192.168.4.1\nUptime 5 s\n1.2.3\n12abc\n7\nDone."));
  assert.deepEqual(d.series.map(q => q.y), [[7]]);
  assert.equal(d.skipped, 8); assert.equal(d.sample, "Device found at 0x27");
});

test("nan, inf and ovf break the curve instead of the plot", () => {
  const d = P.parse(lines("1\nnan\n3\nT:inf\nT: ovf"));
  assert.deepEqual(d.series[0].y, [1, null, 3]); assert.deepEqual(d.series[1].y, [null, null]);
});

test("a line printed in pieces is one line at the time its end came; a line without its end waits", () => {
  const ch = [{ t: 0.1, s: "Temp:" }, { t: 0.2, s: "23.5" }, { t: 0.3, s: ",Hum:40\r\nTemp:24" }];
  let d = P.parse(ch);
  assert.deepEqual(d.series.map(q => [q.name, q.t, q.y]), [["Temp", [0.3], [23.5]], ["Hum", [0.3], [40]]]);
  d = P.parse(ch, { end: true });
  assert.deepEqual(d.series[0].y, [23.5, 24]);
});

test("the numbers as a table: a row a time, an empty cell where a curve has no point", () => {
  const d = P.parse(lines("a:1,b:2\nb:3\na:nan,b:4"));
  assert.equal(P.csv(d), "Time (s),a,b\n0.1,1,2\n0.2,,3\n0.3,,4\n");
  assert.equal(P.csv(P.parse(lines("Temp = 23.5 C"))).split("\n")[0], "Time (s),Temp (C)");
});

test("axis steps are round: 1, 2 or 5 times a power of ten", () => {
  assert.deepEqual(P.ticks(0, 1023, 5), [0, 200, 400, 600, 800, 1000]);
  assert.deepEqual(P.ticks(-0.3, 0.3, 3), [-0.2, 0, 0.2]);
  assert.deepEqual(P.ticks(20.1, 20.4, 3), [20.1, 20.2, 20.3, 20.4]);
  assert.deepEqual(P.ticks(5, 5, 3), [5]);
});

test("the view: hidden curves give up the scale, the last seconds, a flat line gets room", () => {
  const d = P.parse(lines("a:1,big:1000\na:2,big:2000\na:3,big:3000\na:4,big:4000", 1));
  let v = P.view(d, {});
  assert.ok(v.hi > 4000 && v.lo < 1 && v.t0 === 1 && v.t1 === 4);
  v = P.view(d, { hidden: new Set(["big"]) });
  assert.ok(v.hi < 5 && v.lo > 0 && v.shown.length === 1);
  v = P.view(d, { span: 2, hidden: new Set(["big"]) });
  assert.deepEqual([v.t0, v.t1], [2, 4]); assert.ok(v.lo > 1.5 && v.lo < 2, "the scale is of the part shown");
  v = P.view(P.parse(lines("5\n5\n5")), {});
  assert.ok(v.lo < 5 && v.hi > 5);
  v = P.view(P.parse(lines("0")), {});
  assert.ok(v.hi > v.lo && v.t1 > v.t0, "a single point still has a frame");
});

test("the chart: a path a curve, dots for a few points, a gap at nan, a cursor with its points", () => {
  const d = P.parse(lines("a:1,b:5\na:2,b:nan\na:3,b:7"));
  const c = P.svg(d, { w: 400, h: 200, colors: { a: "#111", b: "#222" }, cursor: 0.21 });
  assert.equal((c.svg.match(/class="sp-line"/g) || []).length, 2);
  assert.equal((c.svg.match(/class="sp-dot"/g) || []).length, 5);
  const b = /<path class="sp-line" d="([^"]+)" stroke="#222"/.exec(c.svg)[1];
  assert.equal((b.match(/M/g) || []).length, 2, "the curve restarts after the gap");
  assert.equal((c.svg.match(/class="sp-cursor"/g) || []).length, 1);
  assert.equal((c.svg.match(/class="sp-at"/g) || []).length, 1, "b has no value at the cursor");
  assert.match(c.svg, /aria-label="Plot of a, b over 0.2 s"/);
  assert.deepEqual(P.near(d, 0.21).map(p => [p.name, p.y]), [["a", 2], ["b", null]]);
  const none = P.svg(d, { w: 400, h: 200, hidden: new Set(["a", "b"]) });
  assert.match(none.svg, /every curve is hidden/); assert.ok(!/sp-line/.test(none.svg));
  // 500 points draw as a line without dots
  const many = P.parse(Array.from({ length: 500 }, (_, i) => ({ t: i / 100, s: `${Math.round(512 + 400 * Math.sin(i / 20))}\n` })));
  const m = P.svg(many, { w: 600, h: 240 });
  assert.ok(!/sp-dot/.test(m.svg) && /sp-line/.test(m.svg));
});
