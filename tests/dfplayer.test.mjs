/**
 * DFPlayer Mini (3.375.0): the DFRobotDFPlayerMini library's frames and ACKs over SoftwareSerial, card online after the
 * card is read, play / volume / queries, track finished, BUSY, the speaker outputs following the track's tone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "sim-digital.js", "sim-engine.js", "cad-components.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));

function netlist(parts, nets) {
  const map = new Map(); let n = 1;
  Object.entries(nets).forEach(([name, pins]) => { const id = name === "0" ? 0 : n++; map.set(name, id); pins.forEach(r => map.set(r, id)); });
  const els = [], alloc = () => n++;
  const comps = Object.entries(parts).map(([key, [type, params]]) => ({ id: key, type, label: key, params: Object.assign({}, L.LIB[type].defaults, params), x: 0, y: 0, rot: 0 }));
  comps.forEach(c => {
    const def = L.LIB[c.type], own = new Map();
    def.pins(c).forEach(p => { if (!map.has(c.id + "." + p.id)) own.set(p.id, alloc()); });
    def.build(c, pid => (map.has(c.id + "." + pid) ? map.get(c.id + "." + pid) : own.get(pid)), alloc, els, { wired: pid => map.has(c.id + "." + pid), comps });
  });
  return { nodeCount: n, elements: els, map };
}
function run(parts, nets, tStop, o = {}) {
  const nl = netlist(parts, nets), r = E.transient(nl, Object.assign({ tStop }, o));
  assert.ok(r.ok, r.error);
  Object.values(r.mcu || {}).forEach(m => { assert.ok(!m.error, m.error && (m.error.msg || m.error)); assert.deepEqual(m.errors, [], "the sketch builds"); });
  const mc = Object.values(r.mcu || {})[0];
  r.lines = mc ? mc.serial.filter(x => !x.port).map(x => x.s).join("").trim().split(/\r?\n/).map(s => s.trim()) : [];
  r.wave = name => r.nodes[nl.map.get(name)];
  return r;
}
const wire = (extra = {}) => Object.assign({ "0": ["U.GND", "P.GND"], V: ["U.5V", "P.VCC"], A: ["U.D10", "P.TX"], B: ["U.D11", "P.RX"] }, extra);

test("DFPlayer: begin() sees the card, play/volume/queries answer, the track finishes, BUSY follows", () => {
  const code = `#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>
SoftwareSerial mp3(10, 11);
DFRobotDFPlayerMini player;
void setup() {
  Serial.begin(115200); mp3.begin(9600);
  Serial.println(player.begin(mp3, false) ? "online" : "fail");
  Serial.println(millis() / 100);
  player.volume(20);
  Serial.println(player.readVolume());
  Serial.println(player.readFileCounts());
  player.play(2);
  Serial.println(player.readState());
}
void loop() {
  if (player.available()) { Serial.print(player.readType()); Serial.print(" "); Serial.println(player.read()); }
}`;
  const r = run({ U: ["mcu", { board: "uno", code }], P: ["chip", { model: "DFPLAYER", tracks: "440/1, 660/0.3", boot: 300 }] }, wire({ BZ: ["P.BUSY"] }), 1.0);
  assert.equal(r.lines[0], "online", r.lines.join(" | "));
  assert.equal(r.lines[1], "5", "begin() waited for the card (0.3 s) and 200 ms more");
  assert.deepEqual(r.lines.slice(2, 5), ["20", "2", "513"], "volume, files on the card, playing from the card: " + r.lines.join(" | "));
  assert.ok(r.lines.includes("5 2"), "track 2 finished: " + r.lines.join(" | "));
  const d = r.disp.P.final;
  assert.equal(d.vol, 20); assert.equal(d.playing, false); assert.equal(d.bad, 0);
  // BUSY: low while track 2 played (0.3 s), high after
  const bz = r.wave("BZ"), t = r.t, at = x => bz[t.findIndex(v => v >= x)];
  const tp = d.heard.find(h => h.cmd === 3).t;
  assert.ok(at(tp + 0.1) < 0.5 && at(tp + 0.34) > 2, `BUSY ${at(tp + 0.1)} then ${at(tp + 0.34)}`);
});

test("DFPlayer with ACK on (the library's default): each command waits out the 500 ms time-out, so a query reads the message before", () => {
  const code = `#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>
SoftwareSerial mp3(10, 11);
DFRobotDFPlayerMini player;
void setup() {
  Serial.begin(115200); mp3.begin(9600);
  player.begin(mp3);
  player.volume(20);
  unsigned long t = millis();
  Serial.println(player.readVolume());
  Serial.println(millis() - t >= 500);
  Serial.println(player.readFileCounts());
}
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], P: ["chip", { model: "DFPLAYER", tracks: "440/1, 660/0.3", boot: 100 }] }, wire(), 0.95);
  assert.deepEqual(r.lines, ["0", "1", "20"], "time-out (0), then the volume's late answer: " + r.lines.join(" | "));
});

test("DFPlayer: the speaker gets the track's tone at the volume set; IO2 short press = next track", () => {
  const code = `#include <SoftwareSerial.h>
#include <DFRobotDFPlayerMini.h>
SoftwareSerial mp3(10, 11);
DFRobotDFPlayerMini player;
void setup() { mp3.begin(9600); player.begin(mp3, false, false); player.volume(30); player.play(1); delay(60); pinMode(7, OUTPUT); digitalWrite(7, LOW); delay(50); pinMode(7, INPUT); }
void loop() {}`;
  const r = run({ U: ["mcu", { board: "uno", code }], P: ["chip", { model: "DFPLAYER", tracks: "1000/0.5, 2000/0.5", boot: 0 }], SP: ["resistor", { r: 8 }] },
    wire({ S1: ["P.SPK1", "SP.1"], S2: ["P.SPK2", "SP.2"], K: ["U.D7", "P.IO2"] }), 0.2, { maxStep: 2e-5 });
  const s1 = r.wave("S1"), s2 = r.wave("S2"), t = r.t;
  const span = (a, b) => { let pk = 0, mid = 0, k = 0, zc = 0; t.forEach((x, i) => { if (x > a && x < b) { const v = s1[i] - s2[i]; pk = Math.max(pk, Math.abs(v)); mid += (s1[i] + s2[i]) / 2; k++; if ((s1[i - 1] - s2[i - 1]) * v < 0) zc++; } }); return { pk, mid: mid / k, f: zc / 2 / (b - a) }; };
  const a = span(0.04, 0.06), b = span(0.16, 0.19);
  near(a.mid, 2.5, 0.1, "each side at VCC/2");
  near(a.pk, 4.5 * 8 / 8.6, 0.15, "the bridge swing at volume 30 into 8 Ω");
  near(a.f, 1000, 60, "track 1's tone");
  near(b.f, 2000, 100, "track 2's tone after the IO2 press");
  assert.equal(r.disp.P.final.track, 2);
});
function near(a, b, tol, msg) { assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} ±${tol}`); }
