/**
 * The AI code helper's own work (mcu-ai.js): the wiring told pin by pin, what the model is given, the five
 * requests, reading an answer, and the line difference shown before a change goes in (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["mcu-boards.js", "mcu-sketch.js", "mcu-complete.js", "mcu-ai.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const B = globalThis.McuBoards, A = globalThis.McuAi, K = globalThis.McuSketch;

const PARTS = [
  { ref: "A1", kind: "Microcontroller board", value: "ATmega328P", pins: [{ id: "D7", net: "RELAY" }, { id: "A0", net: "SENSE" }, { id: "D2", net: "BTN" }, { id: "D13", net: "N5" }, { id: "GND", net: "GND" }] },
  { ref: "R1", kind: "Resistor", value: "1 kΩ", pins: [{ id: "1", net: "RELAY" }, { id: "2", net: "N1" }] },
  { ref: "VT1", kind: "NPN transistor", value: "2N3904", pins: [{ id: "B", net: "N1" }, { id: "C", net: "N2" }, { id: "E", net: "GND" }] },
  { ref: "K1", kind: "Relay", value: "G5LE-1 12 V", pins: [{ id: "A1", net: "12V" }, { id: "A2", net: "N2" }, { id: "11", net: "N3" }, { id: "14", net: "N4" }] },
  { ref: "R5", kind: "Resistor", value: "100 kΩ", pins: [{ id: "1", net: "B+" }, { id: "2", net: "SENSE" }] },
  { ref: "R6", kind: "Resistor", value: "10 kΩ", pins: [{ id: "1", net: "SENSE" }, { id: "2", net: "GND" }] },
  { ref: "SB1", kind: "Push button", value: "", pins: [{ id: "1", net: "BTN" }, { id: "2", net: "GND" }] },
  { ref: "HL1", kind: "LED", value: "red", pins: [{ id: "A", net: "N5" }, { id: "K", net: "N6" }] },
  { ref: "R2", kind: "Resistor", value: "330 Ω", pins: [{ id: "1", net: "N6" }, { id: "2", net: "GND" }] }];
const PINS = [{ key: "D7", name: "D7", net: "RELAY" }, { key: "A0", name: "A0", net: "SENSE" }, { key: "D2", name: "D2", net: "BTN" }, { key: "D13", name: "D13", net: "N5" }];

test("the wiring is told pin by pin, a two-pin part followed to what is behind it", () => {
  const w = A.wiring("A1", PINS, PARTS, new Set(["12V", "B+"]));
  assert.deepEqual(w, [
    "D7 (net RELAY): R1 1 kΩ (Resistor) → VT1 2N3904 pin B (NPN transistor) [its pin C: K1 G5LE-1 12 V pin A2; pin E: GND] (net N1)",
    "A0 (net SENSE): R5 100 kΩ (Resistor) → B+; R6 10 kΩ (Resistor) → GND",
    "D2 (net BTN): SB1 Push button → GND",
    "D13 (net N5): HL1 red (LED) → R2 330 Ω (Resistor) (net N6)"]);
  assert.deepEqual(A.wiring("A1", [{ key: "D4", name: "D4", net: "LONE" }], PARTS), ["D4 (net LONE): nothing else on this net"]);
  // two boards on one line name each other's pin
  const two = A.wiring("A1", [{ key: "D1", name: "D1/TX", net: "LINE" }], [{ ref: "A1", kind: "b", value: "", pins: [{ id: "D1", net: "LINE" }] }, { ref: "A2", kind: "Microcontroller board", value: "ESP32", pins: [{ id: "RX", net: "LINE" }, { id: "GND", net: "GND" }, { id: "3V3", net: "3V3" }] }]);
  assert.deepEqual(two, ["D1/TX (net LINE): A2 ESP32 pin RX (Microcontroller board)"]);
});

test("what the model is given: the board's limits, the constants, the wiring, the sketch and what the app found", () => {
  const uno = B.get("uno"), code = "void setup() {}\nvoid loop() {}\n";
  const ctx = A.context({ ref: "A1", board: uno, power: "powered from USB", wiring: A.wiring("A1", PINS, PARTS, new Set(["12V", "B+"])), rails: ["12V: 12.0 V", "B+: 310 V"], code,
    consts: globalThis.McuComplete.netConsts(uno, PINS, code), problems: [{ kind: "warn", line: 3, msg: "x is never used" }], run: "it ran for 3 s; loop() ran 290 times", serial: "boot\n", checks: ["A1: A0 is at 28.2 V, beyond the chip's 5.00 V supply"] });
  for (const piece of ["Board: A1, Arduino UNO R3 (ATmega328P), 5 V logic, powered from USB.", "A pin drives 20 mA at most (40 mA absolute). int is 16 bits.", "PWM (analogWrite) only on: D3, D5, D6, D9, D10, D11.", "analogRead on: A0, A1, A2, A3, A4, A5; 10 bits over 0 to about 5 V.",
    "const int RELAY = 7;", "const int SENSE = A0;", "- D7 (net RELAY): R1 1 kΩ (Resistor) → VT1 2N3904 pin B", "Supplies: 12V: 12.0 V; B+: 310 V.", "```cpp\nvoid setup() {}\nvoid loop() {}\n```", "- note line 3: x is never used", "The last run: it ran for 3 s", "boot", "- A1: A0 is at 28.2 V"]) assert.ok(ctx.includes(piece), piece + "\n---\n" + ctx);
  const esp = A.context({ ref: "A2", board: B.get("esp32"), power: "fed from its 5V pin", wiring: [], code: "" });
  assert.ok(esp.includes("3.3 V logic") && esp.includes("int is 32 bits") && esp.includes("- nothing yet: no pin is wired") && esp.includes("no problems found."));
  assert.ok(/analogRead on: .*IO34.*12 bits over 0 to about 3\.[12] V/.test(esp), esp);
  assert.ok(!/PWM \(analogWrite\) only/.test(esp), "every output pin of an ESP32 has PWM");
});

test("the five requests say what is asked, in the interface's language", () => {
  const ctx = "CTX";
  const w = A.request("write", ctx, { text: "close the relay 30 s after power-up", lang: "en" });
  assert.equal(w.system, A.SYSTEM); assert.equal(w.messages.length, 1); assert.equal(w.messages[0].role, "user");
  assert.ok(w.messages[0].text.startsWith("CTX\n\nWrite the sketch") && w.messages[0].text.includes("close the relay 30 s after power-up") && w.messages[0].text.endsWith("Answer in English."));
  assert.ok(A.request("change", ctx, { text: "debounce the button", lang: "ru" }).messages[0].text.includes("Answer in Russian"));
  assert.ok(A.request("explain", ctx, {}).messages[0].text.includes("Do not rewrite it"));
  assert.ok(A.request("explain", ctx, { selection: "digitalWrite(7, HIGH);" }).messages[0].text.includes("Explain these lines") );
  assert.ok(A.request("fix", ctx, {}).messages[0].text.includes("If nothing is reported"));
  assert.ok(A.request("fix", ctx, { failed: "A1: D7 carries 45 mA" }).messages[0].text.includes("after your change and this came back:\nA1: D7 carries 45 mA"));
  assert.ok(A.request("check", ctx, {}).messages[0].text.includes("No mismatches found."));
  assert.throws(() => A.request("dance", ctx, {}));
  assert.deepEqual(Object.keys(A.ACTIONS), ["write", "explain", "fix", "check", "change"]);
});

test("Write code on a wired board: the starting sketch and what the app recognised go to the model; the description may be left out", () => {
  const uno = B.get("uno");
  const ctx = A.context({ ref: "A1", board: uno, power: "powered from USB", wiring: ["D13 (net LED): R1 330 Ω → D1 LED"], code: "", exact: true,
    found: ["D13: LED D1 through R1, lit by HIGH", "display LCD1 at 0x27: LiquidCrystal_I2C library"], unknown: ["D4 (net X): J1"], skeleton: "#include <LiquidCrystal_I2C.h>\nLiquidCrystal_I2C lcd(0x27, 16, 2);\nvoid setup() {}\nvoid loop() {}\n" });
  assert.ok(ctx.includes("What the app recognised on the pins") && ctx.includes("- display LCD1 at 0x27: LiquidCrystal_I2C library") && ctx.includes("could not name a use for: D4 (net X): J1"));
  assert.ok(ctx.includes("built with the Arduino IDE's compiler") && ctx.includes("A starting sketch the app wrote from this wiring") && ctx.includes("LiquidCrystal_I2C lcd(0x27, 16, 2);"));
  assert.ok(ctx.indexOf("A starting sketch") < ctx.indexOf("The sketch now:"));
  const plain = A.context({ ref: "A1", board: uno, power: "powered from USB", wiring: [], code: "", exact: false });
  assert.ok(plain.includes("the app's own interpreter reads it") && !plain.includes("A starting sketch") && !plain.includes("recognised on the pins"));
  const r = A.request("write", ctx, { exact: true, wired: true, lang: "en" }), t = r.messages[0].text;
  assert.ok(t.includes("Write the complete, working sketch for this circuit, from its wiring") && t.includes("The user gave no description") && t.includes("keep its pin constants, libraries, objects and set-up lines"));
  assert.ok(r.system.includes("built by the real compiler for this chip") && !r.system.includes("other libraries do not run here") && !r.system.includes("%LIBS%"));
  const d = A.request("write", ctx, { text: "a doorbell", wired: true, lang: "en" });
  assert.ok(d.messages[0].text.includes("What the circuit should do: a doorbell") && !d.messages[0].text.includes("gave no description"));
  assert.ok(d.system.includes("other libraries do not run here") && !A.ACTIONS.circuit && /Leave this empty/.test(A.ACTIONS.write.askWired) && !/Leave this empty/.test(A.ACTIONS.write.ask));
});

test("an answer is read into its words and its sketch; a fragment is not taken for a sketch", () => {
  const full = "It waits 30 s, then closes the relay.\n- uses millis()\n\n```cpp\nconst int RELAY = 7;\nvoid setup() { pinMode(RELAY, OUTPUT); }\nvoid loop() { if (millis() > 30000) digitalWrite(RELAY, HIGH); }\n```\nThat is all.";
  const p = A.parse(full);
  assert.equal(p.code, "const int RELAY = 7;\nvoid setup() { pinMode(RELAY, OUTPUT); }\nvoid loop() { if (millis() > 30000) digitalWrite(RELAY, HIGH); }\n");
  assert.equal(p.notes, "It waits 30 s, then closes the relay.\n- uses millis()\n\nThat is all."); assert.ok(!p.fragment && !p.cut);
  assert.ok(K.compile(p.code, B.get("uno")).ok);
  const frag = A.parse("Change this line:\n```cpp\ndelay(30000);\n```");
  assert.equal(frag.code, null); assert.ok(frag.fragment); assert.ok(frag.notes.includes("delay(30000);"), "a fragment stays in the words");
  assert.equal(A.parse("No mismatches found.").code, null); assert.equal(A.parse("No mismatches found.").notes, "No mismatches found.");
  const two = A.parse("```cpp\nint x;\n```\nthen\n```\nvoid setup(){}\nvoid loop(){}\n```");
  assert.equal(two.code, "void setup(){}\nvoid loop(){}\n", "the block with setup() and loop() is the sketch, tagged or not");
  assert.ok(A.parse("Here:\n```cpp\nvoid setup(){}\nvoid loop(){ dela").cut, "an answer cut off inside its code says so");
  assert.equal(A.parse("Here:\n```cpp\nvoid setup(){}\nvoid loop(){ dela").code, null);
});

test("the difference shows what goes in and what comes out, with its lines numbered", () => {
  const a = "// Blink\nvoid setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(1000);\n  digitalWrite(13, LOW);\n  delay(1000);\n}\n";
  const b = "// Blink\nconst int LED = 13;\nvoid setup() {\n  pinMode(LED, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(LED, HIGH);\n  delay(1000);\n  digitalWrite(LED, LOW);\n  delay(1000);\n}\n";
  const d = A.diff(a, b);
  assert.deepEqual(A.stats(d), { added: 4, removed: 3 });
  assert.equal(d.filter(r => r.t !== "-").map(r => r.s).join("\n") + "\n", b, "the kept and added lines are the new sketch");
  assert.equal(d.filter(r => r.t !== "+").map(r => r.s).join("\n") + "\n", a, "the kept and removed lines are the old one");
  assert.deepEqual(d.slice(0, 3).map(r => [r.t, r.a, r.b]), [[" ", 1, 1], ["+", undefined, 2], [" ", 2, 3]]);
  assert.deepEqual(A.stats(A.diff(a, a)), { added: 0, removed: 0 });
  // a long sketch with one change: the rest is folded away
  const long = Array.from({ length: 200 }, (_, i) => `int v${i} = ${i};`).join("\n"), long2 = long.replace("int v100 = 100;", "int v100 = 7;");
  const h = A.hunks(A.diff(long, long2));
  assert.deepEqual(h.map(r => (r.gap ? `gap ${r.gap}` : r.t + r.s)), ["gap 98", " int v98 = 98;", " int v99 = 99;", "-int v100 = 100;", "+int v100 = 7;", " int v101 = 101;", " int v102 = 102;", "gap 97"]);
  assert.deepEqual(A.stats(A.diff("", "void setup(){}\nvoid loop(){}\n")), { added: 2, removed: 1 });
});
