// Build (mcu-build.js): the sketch made into the compiler's C++, and built with the toolchain of avr/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInThisContext } from "node:vm";
import { McuBuild as B, build, manifest } from "./mcu-build-env.mjs";

runInThisContext(readFileSync(new URL("../mcu-flash.js", import.meta.url), "utf8"), { filename: "mcu-flash.js" });
const names = code => B.functions(code).map(f => f.proto);

test("every function of the sketch gets a prototype, as the Arduino IDE writes them", () => {
  assert.deepEqual(names("void setup() {\n}\nvoid loop() { blink(2); }\nvoid blink(int n) {\n}\n"), ["void setup();", "void loop();", "void blink(int n);"]);
  assert.deepEqual(names("unsigned long since(unsigned long t)\n{\n  return millis() - t;\n}\n"), ["unsigned long since(unsigned long t);"]);
  assert.deepEqual(names("static const char *name(byte k) { return \"\"; }\nString two(String a, const String &b) { return a + b; }\n"), ["static const char *name(byte k);", "String two(String a, const String &b);"]);
});

test("default values stay with the definition only", () => {
  assert.deepEqual(names("void beep(int ms = 100, int f = map(1, 2, 3, 4, 5)) {\n}\n"), ["void beep(int ms, int f);"]);
});

test("what is not a function of the sketch gets none", () => {
  const code = `#define TWICE(x) ((x) * 2)
struct Point { int x; int y; int sum() { return x + y; } };
class Led { public: Led(int p) : pin(p) {} void on() { digitalWrite(pin, HIGH); } int pin; };
int table[] = { 1, 2, 3 };
void Led::off() { digitalWrite(pin, LOW); }
// void ghost() {
const char text[] = "void fake() {";
ISR(TIMER1_COMPA_vect) { }
void setup() { if (table[0]) { for (;;) { } } }
void loop() {}
`;
  assert.deepEqual(names(code).filter(p => !/^ISR/.test(p)), ["void setup();", "void loop();"]);
});

test("the prototypes go before the first function, and the lines keep their numbers", () => {
  const p = B.prepare("#include <Wire.h>\nconst int LED = 13;\n\nvoid setup() {}\nvoid loop() { later(); }\nvoid later() {}\n");
  const lines = p.cpp.split("\n");
  assert.equal(lines[0], "#include <Arduino.h>"); assert.equal(lines[1], "#line 1 \"sketch.ino\"");
  assert.equal(lines[5], "void setup(); void loop(); void later();"); assert.equal(lines[6], "#line 4 \"sketch.ino\""); assert.equal(lines[7], "void setup() {}");
  assert.deepEqual(B.includes("#include <Wire.h>\n  #include \"Servo.h\"\n// #include <No.h>\n".replace("// #include <No.h>\n", "")), ["Wire.h", "Servo.h"]);
});

test("the files of avr/ are the ones the list names", () => {
  const sha = f => createHash("sha256").update(readFileSync(new URL("../avr/" + f, import.meta.url))).digest("hex");
  for (const p of Object.values(manifest.packs)) assert.equal(sha(p.file), p.sha256, p.file);
  for (const [f, t] of Object.entries(manifest.tools.files)) assert.equal(sha("tools/" + f), t.sha256, f);
  for (const id of Object.values(B.TARGET)) assert.ok(manifest.targets[id], id);
});

test("a UNO sketch builds into a program that starts with the reset vector and fits", async () => {
  const steps = [], r = await build("void setup() { pinMode(13, OUTPUT); Serial.begin(9600); }\nvoid loop() { digitalWrite(13, !digitalRead(13)); delay(500); tick(); }\nvoid tick() { Serial.println(millis()); }\n", "uno", s => steps.push(s.step));
  assert.ok(r.ok, JSON.stringify(r.errors)); assert.deepEqual(steps, ["fetch", "compile", "assemble", "link", "hex"]);
  const img = globalThis.McuFlash.parseHex(r.hex);
  assert.equal(img.start, 0); assert.equal(img.size, r.flash); assert.equal(img.data[1] & 0xf0, 0xc0);   // rjmp __ctors_end (the linker shortens the jumps that reach)
  assert.ok(r.flash > 1500 && r.flash < 4000, String(r.flash)); assert.ok(r.ram > 100 && r.ram < 400, String(r.ram));
  assert.equal(r.flashMax, 32256); assert.equal(r.ramMax, 2048); assert.equal(r.upload.protocol, "stk500v1");
});

test("the compiler's errors come with the sketch's own lines", async () => {
  const r = await build("// a comment\nvoid setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {\n  blink(3);\n}\n", "uno");
  assert.equal(r.ok, false);
  assert.deepEqual(r.errors.map(e => [e.line, e.kind]), [[4, "error"], [6, "error"]]);
  assert.match(r.errors[0].text, /expected ';' before '}' token/); assert.match(r.errors[1].text, /'blink' was not declared in this scope/);
});

test("a library's code is linked only when the sketch names its header", async () => {
  const plain = await build("void setup() {}\nvoid loop() {}\n", "uno"), wire = await build("#include <Wire.h>\nvoid setup() { Wire.begin(); }\nvoid loop() {}\n", "uno");
  assert.ok(plain.ok && wire.ok); assert.deepEqual(plain.libs, []); assert.deepEqual(wire.libs, ["Wire"]); assert.ok(wire.flash > plain.flash + 300);
  const none = await build("void setup() { Wire.begin(); }\nvoid loop() {}\n", "uno");
  assert.equal(none.ok, false); assert.match(none.errors[0].text, /'Wire' was not declared/);
});

test("what is missing or too large is said in plain words", async () => {
  const lib = await build("#include <FastLED.h>\nvoid setup() {}\nvoid loop() {}\n", "uno");
  assert.match(lib.errors[0].text, /^FastLED\.h: no library of this sketch has this file$/); assert.equal(lib.errors[0].line, 1); assert.equal(lib.errors[0].missing, "FastLED.h");
  const und = await build("int level(int);\nvoid setup() {}\nvoid loop() { level(2); }\n", "uno");
  assert.match(und.errors[0].text, /^level\(int\) is used in loop\(\) but defined nowhere/);
  const ram = await build("int big[1500];\nvoid setup() { big[3] = 1; }\nvoid loop() { big[4] += big[3]; }\n", "uno");
  assert.equal(ram.ok, false); assert.ok(ram.errors[0].fit); assert.match(ram.errors[0].text, /variables take 3\d{3} bytes and the chip has 2048/);
  const rom = await build("#include <avr/pgmspace.h>\nconst byte one[20000] PROGMEM = { 1 };\nconst byte two[20000] PROGMEM = { 2 };\nvoid setup() { Serial.begin(9600); for (unsigned i = 0; i < 20000; i++) { Serial.write(pgm_read_byte(one + i)); Serial.write(pgm_read_byte(two + i)); } }\nvoid loop() {}\n", "uno");
  assert.equal(rom.ok, false); assert.ok(rom.errors[0].fit); assert.match(rom.errors[0].text, /program is larger than the 32256 bytes the board holds/);
});

test("every board's target builds its own core: sizes and chips differ", async () => {
  const code = "void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(analogRead(A0)); delay(100); }\n", got = {};
  for (const id of Object.keys(manifest.targets)) { const r = await build(code, id); assert.ok(r.ok, id + " " + JSON.stringify(r.errors)); got[id] = r; }
  assert.equal(got.uno.flash, got.nano.flash); assert.ok(got.mega.flash > got.uno.flash); assert.ok(got.leonardo.flash > got.uno.flash + 1500);   // the Leonardo's USB serial
  assert.equal(got.mega.mcu, "atmega2560"); assert.equal(got.mega.ramMax, 8192); assert.equal(got.pro8.upload.speed, 57600); assert.equal(got.nano.upload.old, 57600);
});

test("the ATtiny85 builds with ATTinyCore and its own libraries; one that needs a faster clock says so", async () => {
  assert.equal(McuBuild.targetOf("attiny85"), "tiny8"); assert.equal(McuBuild.targetOf("attiny85_1"), "tiny1");
  assert.equal(manifest.targets.tiny8.core, "/core-tiny"); assert.equal(manifest.targets.tiny8.flash, 8192); assert.equal(manifest.targets.tiny8.upload, null);
  assert.ok(manifest.libsets.tiny.Wire.headers.includes("Wire.h") && manifest.libsets.tiny.tinyNeoPixel.headers.includes("tinyNeoPixel.h"));
  const wire = await build("#include <Wire.h>\n#include <SPI.h>\n#include <EEPROM.h>\n#include <SoftwareSerial.h>\nSoftwareSerial s(3, 4);\nvoid setup() { Wire.begin(); SPI.begin(); s.begin(9600); Serial.begin(9600); EEPROM.write(0, 1); }\nvoid loop() {}\n", "tiny8");
  assert.ok(wire.ok, JSON.stringify(wire.errors)); assert.deepEqual(wire.libs.sort(), ["EEPROM", "SPI", "SoftwareSerial", "Wire"]); assert.equal(wire.mcu, "attiny85"); assert.equal(wire.flashMax, 8192); assert.equal(wire.ramMax, 512);
  assert.ok(wire.dbg && wire.dbg.funcs.some(f => f.n === "setup"), "the debugger's map");
  const neo = "#include <tinyNeoPixel.h>\ntinyNeoPixel px(4, 0, NEO_GRB);\nvoid setup() { px.begin(); px.setPixelColor(0, 255, 0, 0); px.show(); }\nvoid loop() {}\n";
  assert.ok((await build(neo, "tiny8")).ok);
  const slow = await build(neo, "tiny1");
  assert.equal(slow.ok, false); assert.match(slow.errors[0].text, /^tinyNeoPixel is not built for this chip at 1 MHz/);
  const big = await build("#include <avr/pgmspace.h>\nconst byte one[9000] PROGMEM = { 1 };\nvoid setup() { for (unsigned i = 0; i < 9000; i++) PORTB = pgm_read_byte(one + i); }\nvoid loop() {}\n", "tiny8");
  assert.equal(big.ok, false); assert.ok(big.errors[0].fit);
});

test("the linker shortens the calls that reach (--relax), and the debugger's lines move with the code", async () => {
  // SPI.begin() is one call: its line is two bytes long when the call is the short one
  const r = await build("#include <Wire.h>\n#include <SPI.h>\nvoid setup() {\n  Serial.begin(9600);\n  Wire.begin();\n  SPI.begin();\n  tone(8, 440);\n}\nvoid loop() {\n}\n", "uno");
  assert.ok(r.ok, JSON.stringify(r.errors));
  const at = l => { const k = r.dbg.lines.findIndex((x, i) => i % 2 && x === l); return k < 0 ? -1 : r.dbg.lines[k - 1]; };
  const setup = r.dbg.funcs.find(f => f.n === "setup");
  assert.equal(setup.a, r.sym.setup); assert.equal(at(3), setup.a, "setup's first line is where setup starts");
  assert.equal(at(7) - at(6), 2, "the line with one call is one short call long");
  assert.ok(at(5) > at(3) && at(6) > at(5) && at(7) < setup.e && setup.e <= r.sym.loop, JSON.stringify(r.dbg.lines));
  assert.ok(r.flash < 5150, `with long calls this sketch is past 5150 bytes: ${r.flash}`);
});
