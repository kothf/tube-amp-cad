/**
 * Code completion for the sketch editor and the pin constants a circuit offers (mcu-complete.js): what is offered
 * at a caret on each kind of board, that every offered function runs on that board, and the constants named after
 * the nets (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["mcu-boards.js", "mcu-sketch.js", "mcu-complete.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.McuBoards, K = globalThis.McuSketch, C = globalThis.McuComplete;
// the list at the "|" of a sketch
const at = (board, text, nets, opts) => { const pos = text.indexOf("|"), code = text.replace("|", ""); return { code, pos, res: C.list(B.get(board), code, pos, nets || [], opts) }; };
const labels = r => (r.res ? r.res.items.map(i => i.label) : []);
const put = (r, label) => { const it = r.res.items.find(i => i.label === label); assert.ok(it, `${label} is offered`); const o = C.apply(r.code, r.res, it); return o.code.slice(0, o.caret) + "|" + o.code.slice(o.caret); };

test("the Arduino functions complete from two letters, with their arguments shown and the caret between the brackets", () => {
  const r = at("uno", "void setup() {\n  digi|\n}\nvoid loop() {}");
  assert.deepEqual(labels(r).slice(0, 3), ["digitalRead", "digitalWrite", "digitalPinToInterrupt"]);
  assert.equal(r.res.items[1].detail, "digitalWrite(pin, value)");
  assert.equal(put(r, "digitalWrite"), "void setup() {\n  digitalWrite(|)\n}\nvoid loop() {}");
  assert.equal(put(at("uno", "void loop() { unsigned long t = mil| }"), "millis"), "void loop() { unsigned long t = millis()| }", "no arguments: the caret goes past the brackets");
  assert.equal(put(at("uno", "void loop() { digi|(13); }"), "digitalRead"), "void loop() { digitalRead|(13); }", "brackets already there stay");
  assert.equal(at("uno", "void loop() { d| }").res, null, "one letter does not open the list");
  assert.ok(labels(at("uno", "void loop() { d| }", [], { forced: true })).includes("delay"), "Ctrl+Space does");
  assert.ok(labels(at("uno", "void loop() { | }", [], { forced: true })).length > 10);
});

test("nothing is offered inside a comment, a text or a number", () => {
  for (const t of ["// digi|\nvoid loop(){}", "/* digi| */ void loop(){}", "void loop(){ Serial.println(\"digi|\"); }", "void loop(){ int x = 0xAB|; }", "void loop(){ char c = 'de|'; }"]) assert.equal(at("uno", t, [], { forced: true }).res, null, t);
  assert.ok(at("uno", "void loop(){ Serial.println(\"a\"); digi| }").res, "after a closed text it is code again");
});

test("every function the list offers is one the runtime has; the chip-specific ones only on their chips", () => {
  for (const b of B.list) {
    const names = K.names(b).fns.filter(f => C.fits(f, b));
    assert.ok(names.length > 80, b.id);
    for (const f of Object.keys(C.DOCS)) {
      if (!C.fits(f, b)) continue;
      assert.ok(K.names(b).fns.includes(f), `${f} is one of the runtime's`);
    }
  }
  // the chip-specific ones: a call compiles where it is offered
  const calls = { ledcAttach: "ledcAttach(5, 5000, 8);", dacWrite: "dacWrite(25, 10);", analogWriteFreq: "analogWriteFreq(1000);", analogReadResolution: "analogReadResolution(12);", tone: "tone(8, 440);", analogSetAttenuation: "analogSetAttenuation(ADC_11db);" };
  for (const b of B.list) for (const [f, call] of Object.entries(calls)) {
    const ok = K.compile(`void setup(){ ${call} }\nvoid loop(){}`, b).ok;
    if (C.fits(f, b)) assert.ok(ok, `${f} is offered on ${b.id} and compiles`);
  }
  assert.ok(!labels(at("uno", "void setup(){ ledc| }")).length && labels(at("esp32", "void setup(){ ledc| }")).includes("ledcAttach"));
});

test("after a dot: Serial's functions, a String's, a library object's", () => {
  const s = at("uno", "void setup(){ Serial.| }");
  assert.deepEqual(labels(s).slice(0, 4), ["end", "peek", "read", "begin"].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)));
  assert.equal(put(at("uno", "void setup(){ Serial.pr| }"), "println"), "void setup(){ Serial.println(|) }");
  assert.deepEqual(labels(at("uno", "#include <Servo.h>\nServo arm;\nvoid setup(){ arm.wr| }")), ["write", "writeMicroseconds"]);
  assert.ok(labels(at("uno", "String line;\nvoid loop(){ line.to| }")).includes("toInt"));
  assert.ok(labels(at("esp32", "#include <Preferences.h>\nPreferences prefs;\nvoid setup(){ prefs.get| }")).includes("getInt"));
  assert.equal(at("uno", "void setup(){ thing.| }").res, null, "an unknown object: nothing to offer");
  // every Serial function offered compiles
  for (const m of Object.keys(C.SERIAL)) { const a = C.SERIAL[m][0]; assert.ok(K.compile(`void setup(){ Serial.begin(9600); Serial.${m}(${m === "begin" ? "9600" : a === "" ? "" : a === "value" || a === "byte" || a === "milliseconds" ? "65" : a === "format, …" ? "\"%d\", 1" : a}); }\nvoid loop(){}`, B.get("uno")).ok, `Serial.${m}`); }
});

test("the sketch's own names, the board's pin names, snippets and headers", () => {
  const code = "const int relayPin = 7;\nint counter;\nvoid pulse(int ms) { }\n#define LIMIT 10\nvoid loop() { | }";
  assert.deepEqual(labels(at("uno", code.replace("|", "rel|"))), ["relayPin"]);
  assert.equal(put(at("uno", code.replace("|", "pul|")), "pulse").split("\n")[4], "void loop() { pulse(|) }");
  assert.ok(labels(at("uno", code.replace("|", "LIM|"))).includes("LIMIT") && labels(at("uno", code.replace("|", "cou|"))).includes("counter"));
  assert.equal(labels(at("uno", "void loop(){ LED| }"))[0], "LED_BUILTIN");
  assert.equal(at("uno", "void loop(){ LED| }").res.items[0].detail, "pin 13");
  assert.ok(labels(at("nodemcu", "void loop(){ D| }", [], { forced: true })).includes("D5") && !labels(at("uno", "void loop(){ D| }", [], { forced: true })).includes("D5"));
  assert.ok(labels(at("uno", "void loop(){ A| }", [], { forced: true })).includes("A0"));
  assert.ok(labels(at("uno", "void loop(){ TCC| }")).includes("TCCR1A"), "a register once its capitals are typed");
  assert.equal(put(at("uno", "void loop() {\n  for|\n}"), "for"), "void loop() {\n  for (int i = 0; i < |; i++) {\n    \n  }\n}", "a snippet keeps the line's indent");
  assert.equal(labels(at("uno", "#include <Ser|"))[0], "Servo.h");
  assert.ok(labels(at("esp32", "#include <|")).includes("Preferences.h") && labels(at("esp32", "#include <|")).includes("WiFi.h"));
});

test("pin constants from the nets: named after the net, the pin as the sketch writes it", () => {
  const uno = B.get("uno"), nets = [{ key: "D7", net: "RELAY" }, { key: "A0", net: "bias sense" }, { key: "D9", net: "B+" }, { key: "D3", net: "5V_OK" }, { key: "D4", net: "delay" }, { key: "D5", net: "TWIN" }, { key: "D6", net: "TWIN" }];
  const list = C.netConsts(uno, nets, "");
  assert.deepEqual(list.map(o => o.line), ["const int RELAY = 7;", "const int BIAS_SENSE = A0;", "const int BP = 9;", "const int N5V_OK = 3;", "const int DELAY = 4;"], "TWIN is on two pins: no constant");
  assert.equal(C.netConsts(uno, [{ key: "D13", net: "HIGH" }], "")[0].name, "PIN_HIGH", "one of Arduino's own names gets a prefix");
  assert.equal(C.netConsts(B.get("nodemcu"), [{ key: "D5", net: "BTN" }], "")[0].line, "const int BTN = D5;");
  assert.equal(C.netConsts(B.get("esp32"), [{ key: "IO18", net: "FAN" }], "")[0].line, "const int FAN = 18;");
  assert.equal(C.netConsts(B.get("pico"), [{ key: "GP15", net: "LED" }], "")[0].line, "const int LED = 15;");
  // each line compiles and reads the right pin
  for (const o of list) assert.ok(K.compile(`${o.line}\nvoid setup(){ pinMode(${o.name}, OUTPUT); }\nvoid loop(){}`, uno).ok, o.line);
  // typed in the editor: the net's name writes its constant; once declared it is an ordinary name
  const r = at("uno", "REL|\nvoid setup() {}\nvoid loop() {}", nets);
  assert.equal(r.res.items[0].label, "RELAY"); assert.equal(r.res.items[0].detail, "const int RELAY = 7;");
  assert.equal(put(r, "RELAY"), "const int RELAY = 7;|\nvoid setup() {}\nvoid loop() {}");
  const r2 = at("uno", "const int RELAY = 7;\nvoid setup() { pinMode(REL|, OUTPUT); }\nvoid loop() {}", nets);
  assert.equal(put(r2, "RELAY").split("\n")[1], "void setup() { pinMode(RELAY|, OUTPUT); }"); assert.equal(r2.res.items[0].detail, "net RELAY on D7");
});

test("a constant that disagrees with the wiring is found; Insert writes the missing ones under the header", () => {
  const uno = B.get("uno"), nets = [{ key: "D7", net: "RELAY" }, { key: "A0", net: "SENSE" }, { key: "D13", net: "LED" }];
  const code = "// Soft start\n#include <Servo.h>\n\nconst int RELAY = 8;   // wrong pin\n#define SENSE A0\nvoid setup() { pinMode(RELAY, OUTPUT); }\nvoid loop() {}\n";
  const list = C.netConsts(uno, nets, code);
  assert.deepEqual(list.map(o => [o.name, o.declared, o.mismatch, o.at]), [["RELAY", true, "8", 4], ["SENSE", true, null, 5], ["LED", false, null, 0]]);
  assert.equal(C.netConsts(uno, [{ key: "D13", net: "LED" }], "const int LED = LED_BUILTIN;\nvoid setup(){}\nvoid loop(){}")[0].mismatch, null, "LED_BUILTIN is pin 13");
  assert.equal(C.netConsts(uno, [{ key: "D7", net: "RELAY" }], "// const int RELAY = 8;\nvoid setup(){}\nvoid loop(){}")[0].declared, false, "a comment is not a declaration");
  const out = C.insertConsts(code, list);
  assert.equal(out.fixed, 1); assert.ok(out.code.includes("const int RELAY = 7;   // wrong pin"), "the constant that disagreed is set to the wiring, its comment kept");
  assert.equal(C.insertConsts("#define SENSE A1  // bias\nvoid setup(){}\nvoid loop(){}", C.netConsts(uno, [{ key: "A0", net: "SENSE" }], "#define SENSE A1  // bias\nvoid setup(){}\nvoid loop(){}")).code.split("\n")[0], "#define SENSE A0  // bias");
  assert.equal(out.added, 1); assert.equal(out.code.split("\n").slice(0, 5).join("\n"), "// Soft start\n#include <Servo.h>\n\nconst int LED = 13;         // net LED\n");
  assert.ok(K.compile(out.code, uno).ok);
  const bare = C.insertConsts("void setup() {}\nvoid loop() {}", C.netConsts(uno, nets, "void setup() {}\nvoid loop() {}"));
  assert.equal(bare.code, "const int RELAY = 7;        // net RELAY\nconst int SENSE = A0;       // net SENSE\nconst int LED = 13;         // net LED\n\nvoid setup() {}\nvoid loop() {}");
  assert.equal(C.insertConsts(bare.code, C.netConsts(uno, nets, bare.code)).added, 0, "a second press adds nothing");
});

test("the other serial ports are offered where the board has them, with their pins", () => {
  const mega = at("mega", "void setup() { Ser| }\nvoid loop() {}"), uno = at("uno", "void setup() { Ser| }\nvoid loop() {}"), leo = at("leonardo", "void setup() { Ser| }\nvoid loop() {}");
  assert.deepEqual(mega.res.items.filter(i => /^Serial/.test(i.label)).map(i => i.label), ["Serial", "Serial1", "Serial2", "Serial3"]);
  assert.match(mega.res.items.find(i => i.label === "Serial1").detail, /D19 \(RX\) and D18 \(TX\)/);
  assert.deepEqual(uno.res.items.filter(i => /^Serial/.test(i.label)).map(i => i.label), ["Serial"]);
  assert.match(leo.res.items.find(i => i.label === "Serial").detail, /USB/);
  const m = at("mega", "void setup() { Serial2.pri| }\nvoid loop() {}");
  assert.ok(m.res.items.some(i => i.label === "println" && /^Serial2\.println/.test(i.detail)));
  const u2 = at("uno", "void setup() { Serial2.pri| }\nvoid loop() {}").res;
  assert.ok(!u2 || !u2.items.some(i => i.label === "println"), "the UNO has no Serial2");
});
