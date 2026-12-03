// Arduino libraries for the Code tab's Build: the index, the .zip reader, a library's layout, and a build with
// a library of C++, C and assembly sources that is fetched because the sketch includes its header.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { zip } from "./zip-make.mjs";
import { McuBuild, manifest, env } from "./mcu-build-env.mjs";

runInThisContext(readFileSync(new URL("../mcu-liblist.js", import.meta.url), "utf8"), { filename: "mcu-liblist.js" });
const L = globalThis.McuLibList, enc = s => new TextEncoder().encode(s);

const INDEX = { libraries: [
  { name: "Blinker", version: "1.2.0", author: "A <a@b.c>", sentence: "Blinks a LED", architectures: ["avr"], url: "https://downloads.arduino.cc/libraries/x/Blinker-1.2.0.zip", checksum: "SHA-256:aa", size: 10, types: ["Contributed"] },
  { name: "Blinker", version: "1.10.0", author: "A <a@b.c>", sentence: "Blinks a LED", architectures: ["avr"], url: "https://downloads.arduino.cc/libraries/x/Blinker-1.10.0.zip", checksum: "SHA-256:bb", size: 11, types: ["Contributed"], dependencies: [{ name: "Helper" }] },
  { name: "Blinker", version: "1.10.0-beta", architectures: ["avr"], url: "u", checksum: "SHA-256:cc" },
  { name: "Helper", version: "0.1.0", sentence: "Helps", architectures: ["*"], url: "https://downloads.arduino.cc/libraries/x/Helper-0.1.0.zip", checksum: "SHA-256:dd", providesIncludes: ["Helper.h"], types: ["Arduino"] },
  { name: "Blinker for ESP", version: "9.0.0", sentence: "Blinks on another chip", architectures: ["esp32"], url: "u", checksum: "SHA-256:ee" },
  { name: "DHT sensor library", version: "1.4.7", sentence: "Temperature and humidity", architectures: ["*"], url: "u", checksum: "SHA-256:ff" },
  { name: "DHT kxn", version: "3.0.0", sentence: "DHT too", architectures: ["*"], url: "u", checksum: "SHA-256:11", providesIncludes: ["DHT.h"] }
] };

test("the index is kept as the newest version of every library an AVR board can use", () => {
  const list = L.compact(INDEX);
  assert.deepEqual(list.map(l => l.n), ["Blinker", "DHT kxn", "DHT sensor library", "Helper"]);
  const b = list[0]; assert.equal(b.v, "1.10.0"); assert.equal(b.k, "bb"); assert.equal(b.a, "A"); assert.deepEqual(b.d, ["Helper"]);
  assert.ok(L.cmp("1.10.0", "1.9.9") > 0); assert.ok(L.cmp("1.0.0", "1.0.0-beta") > 0); assert.equal(L.cmp("2.0", "2.0.0"), 0);
});

test("search matches every word, the name before the description", () => {
  const list = L.compact(INDEX);
  assert.deepEqual(L.search(list, "blink").map(l => l.n), ["Blinker"]);
  assert.equal(L.search(list, "dht")[0].n, "DHT sensor library");            // the one everybody means comes first
  assert.deepEqual(L.search(list, "humidity temperature").map(l => l.n), ["DHT sensor library"]);
  assert.deepEqual(L.search(list, "nothing-like-this"), []); assert.deepEqual(L.search(list, "  "), []);
});

test("a header leads to its library: the well-known ones by the table, others by name or the index's list", () => {
  const list = L.compact(INDEX);
  assert.equal(L.forHeader(list, "DHT.h")[0].n, "DHT sensor library");
  assert.equal(L.forHeader(list, "Helper.h")[0].n, "Helper");
  assert.equal(L.forHeader(list, "Blinker.h")[0].n, "Blinker");
  assert.deepEqual(L.forHeader(list, "Unknown.h"), []);
});

test("a .zip is read, deflated and stored entries alike, and a damaged one is refused", async () => {
  const long = "// a long file\n" + "int x;\n".repeat(200), z = zip({ "Lib-1.0/a.h": long, "Lib-1.0/b.txt": "short" }), f = await L.unzip(z);
  assert.equal(new TextDecoder().decode(f["Lib-1.0/a.h"]), long); assert.equal(new TextDecoder().decode(f["Lib-1.0/b.txt"]), "short");
  await assert.rejects(() => L.unzip(new Uint8Array(100)), /not a \.zip/);
  assert.equal(await L.sha256(enc("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(new TextDecoder().decode(await L.gunzip(new Uint8Array(gzipSync("hello")))), "hello");
});

test("a library's folder is laid out as the Arduino build takes it", async () => {
  const modern = L.layout(await L.unzip(zip({ "M-2.0/library.properties": "name=Modern Lib\nversion=2.0.1\ndepends=Helper (>=0.1), Other\n", "M-2.0/src/M.h": "//", "M-2.0/src/M.cpp": "//", "M-2.0/src/sub/n.c": "//", "M-2.0/src/sub/n.h": "//", "M-2.0/examples/E/E.ino": "//", "M-2.0/extras/x.cpp": "//" })));
  assert.equal(modern.name, "Modern Lib"); assert.equal(modern.version, "2.0.1"); assert.deepEqual(modern.depends, ["Helper", "Other"]);
  assert.deepEqual(modern.include, ["src"]); assert.deepEqual(modern.sources, ["src/M.cpp", "src/sub/n.c"]); assert.deepEqual(modern.headers.sort(), ["M.h", "sub/n.h"]);
  const old = L.layout(await L.unzip(zip({ "Old/Old.h": "//", "Old/Old.cpp": "//", "Old/utility/u.c": "//", "Old/util/reg.h": "//", "Old/examples/E/E.ino": "//", "Old/examples/E/extra.cpp": "//" })));
  assert.deepEqual(old.include, [""]); assert.deepEqual(old.own, ["utility"]); assert.deepEqual(old.sources, ["Old.cpp", "utility/u.c"]);
  assert.ok(old.headers.includes("util/reg.h")); assert.ok(old.files["util/reg.h"]); assert.ok(!Object.keys(old.files).some(p => p.startsWith("examples")));
});

// a library of C++, C (with C's own words and bool) and assembly, and one it needs
const BLINKER = { "Blinker-1.10.0/library.properties": "name=Blinker\nversion=1.10.0\ndepends=Helper\n",
  "Blinker-1.10.0/src/Blinker.h": "#include <Arduino.h>\n#include <Helper.h>\n#include \"twice.h\"\nclass Blinker { public: Blinker(uint8_t pin); void toggle(); private: uint8_t pin; bool on; };\n",
  "Blinker-1.10.0/src/twice.h": "#include <stdint.h>\n#ifdef __cplusplus\nextern \"C\" {\n#endif\nint twice(int x);\nuint8_t addtwo(uint8_t a, uint8_t b);\n#ifdef __cplusplus\n}\n#endif\n",
  "Blinker-1.10.0/src/Blinker.cpp": "#include \"Blinker.h\"\nBlinker::Blinker(uint8_t p) : pin(p), on(false) { pinMode(p, OUTPUT); }\nvoid Blinker::toggle() { on = !on; digitalWrite(pin, on ? HIGH : LOW); helper_note(twice(addtwo(1, 2))); }\n",
  "Blinker-1.10.0/src/twice.c": "#include <stdbool.h>\n#include <stdlib.h>\n#include \"twice.h\"\nstatic bool flag;\nint twice(int x) { char *p = malloc(2); int new = x * 2; flag = !flag; free(p); return new; }\n",
  "Blinker-1.10.0/src/add.S": "#include <avr/io.h>\n.section .text\n.global addtwo\naddtwo:\n  add r24, r22\n  out _SFR_IO_ADDR(GPIOR0), r24\n  ret\n",
  "Blinker-1.10.0/examples/Blink/Blink.ino": "#include <Blinker.h>\nBlinker led(13);\nvoid setup() {}\nvoid loop() { led.toggle(); delay(500); }\n" };
const HELPER = { "Helper-0.1.0/Helper.h": "void helper_note(int n);\n", "Helper-0.1.0/Helper.cpp": "#include <Arduino.h>\n#include \"Helper.h\"\nvoid helper_note(int n) { Serial.println(n); }\n" };
const lay = async (files, e) => { const l = L.layout(await L.unzip(zip(files))); l.name = e.n; l.version = e.v; return l; };

test("a sketch that includes a library's header gets the library, and what the library needs, by itself", async () => {
  const list = L.compact(INDEX), fetched = [], steps = [];
  const fetch = async e => { fetched.push(e.n); return lay(e.n === "Blinker" ? BLINKER : HELPER, e); };
  const sketch = "#include <Blinker.h>\nBlinker led(13);\nvoid setup() { Serial.begin(9600); }\nvoid loop() { led.toggle(); delay(500); }\n";
  const r = await L.buildWith({ code: sketch, target: "uno", manifest, env, libs: [], build: McuBuild.build, find: L.finder(async () => list, fetch), onStep: s => steps.push(s.step) });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.added.map(a => `${a.name} ${a.version} for ${a.header}`), ["Blinker 1.10.0 for Blinker.h", "Helper 0.1.0 for Helper.h"]);
  assert.deepEqual(fetched, ["Blinker", "Helper"]); assert.deepEqual(r.libs, ["Blinker", "Helper"]);
  assert.ok(steps.includes("find") && steps.includes("add") && steps.includes("library"));
  assert.ok(r.flash > 1500 && r.flash < 4000, String(r.flash)); assert.match(r.hex, /^:10000000/);
  // the second build takes the libraries' objects from the cache: the compiler runs for the sketch only
  let runs = 0; const counted = Object.assign({}, env, { run: (tool, ...a) => { if (tool === "cc1plus") runs++; return env.run(tool, ...a); } });
  const again = await McuBuild.build({ code: sketch, target: "uno", manifest, env: counted, libs: r.all });
  assert.equal(again.ok, true); assert.equal(again.hex, r.hex); assert.equal(runs, 1);
});

test("without the look-up, and for a header nobody has, the build says which file is missing", async () => {
  const off = await L.buildWith({ code: "#include <Blinker.h>\nvoid setup(){}\nvoid loop(){}\n", target: "uno", manifest, env, libs: [], build: McuBuild.build, find: null });
  assert.equal(off.ok, false); assert.equal(off.errors[0].missing, "Blinker.h"); assert.equal(off.errors[0].line, 1); assert.match(off.errors[0].text, /^Blinker\.h: no library of this sketch has this file$/);
  const none = await L.buildWith({ code: "#include <NoSuchThing.h>\nvoid setup(){}\nvoid loop(){}\n", target: "uno", manifest, env, libs: [], build: McuBuild.build, find: L.finder(async () => L.compact(INDEX), async () => { throw new Error("never asked"); }) });
  assert.equal(none.ok, false); assert.match(none.errors[0].text, /NoSuchThing\.h: no library of this sketch has this file, and no library of the Arduino list is known to bring it/);
});

test("an error inside a library names the library, its file and the line", async () => {
  const bad = await lay({ "Bad-1/Bad.h": "void bad();\n", "Bad-1/Bad.cpp": "#include \"Bad.h\"\nvoid bad() { int x = ; }\n" }, { n: "Bad", v: "1.0.0" });
  const r = await McuBuild.build({ code: "#include <Bad.h>\nvoid setup(){ bad(); }\nvoid loop(){}\n", target: "uno", manifest, env, libs: [bad] });
  assert.equal(r.ok, false); assert.equal(r.errors[0].lib, "Bad"); assert.match(r.errors[0].text, /^Bad: Bad\.cpp line 2: expected primary-expression/);
  const c = await lay({ "C-1/C.h": "int c(void);\n", "C-1/C.c": "struct P { int a, b; };\nint c(void) { struct P p = { .b = 2, .a = 1 }; return p.a; }\n" }, { n: "CLib", v: "1.0.0" });
  const rc = await McuBuild.build({ code: "extern \"C\" {\n#include <C.h>\n}\nvoid setup(){ c(); }\nvoid loop(){}\n", target: "uno", manifest, env, libs: [c] });
  assert.equal(rc.ok, false); assert.match(rc.errors.map(e => e.text).join(" "), /a C file: the compiler in the browser reads C as C\+\+/);
  const mix = await lay({ "X-1/X.h": "class X { public: int v; };\nint x(void);\n", "X-1/x.c": "#include \"X.h\"\nint x(void) { return 1; }\n" }, { n: "Mixed", v: "1.0.0" });
  const rm = await McuBuild.build({ code: "#include <X.h>\nvoid setup(){}\nvoid loop(){}\n", target: "uno", manifest, env, libs: [mix] });
  assert.equal(rm.ok, false); assert.match(rm.errors[0].text, /^Mixed: X\.h line 1: "class" is C\+\+, and this file is read from a C file/);
});

test("the compiler's own functions that stop it in the browser are given as their one instruction", async () => {
  const r = await McuBuild.build({ code: "void setup(){ __builtin_avr_cli(); __builtin_avr_wdr(); __builtin_avr_sei(); }\nvoid loop(){ __builtin_avr_sleep(); }\n", target: "uno", manifest, env });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test("Keyboard's part of the Arduino core (HID) is built in for the boards with USB", async () => {
  assert.ok(manifest.libraries.HID && manifest.libraries.HID.headers.includes("HID.h"));
  const kb = await lay({ "K-1/src/K.h": "#include <HID.h>\nvoid press();\n", "K-1/src/K.cpp": "#include \"K.h\"\nstatic const uint8_t d[] PROGMEM = { 0x05, 0x01 };\nvoid press() { static HIDSubDescriptor node(d, sizeof(d)); HID().AppendDescriptor(&node); uint8_t k[8] = { 0 }; HID().SendReport(2, k, 8); }\n" }, { n: "K", v: "1.0.0" });
  const r = await McuBuild.build({ code: "#include <K.h>\nvoid setup(){ press(); }\nvoid loop(){}\n", target: "leonardo", manifest, env, libs: [kb] });
  assert.equal(r.ok, true, JSON.stringify(r.errors)); assert.deepEqual(r.libs, ["HID", "K"]);
});
