// Arduino libraries in the Code tab's Build: a header the sketch includes brings its library from the Arduino
// list (a library server of the test's own answers here), the Libraries section finds, adds, removes and updates.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { cad, check as verdict } from "./harness.mjs";
import { zip } from "../zip-make.mjs";

const check = (what, ok, got) => verdict(ok, ok || got === undefined ? what : `${what}: got ${got}`);
cad.on("dialog", d => d.accept().catch(() => {}));
await cad.bringToFront();
const pageErrors = []; cad.on("pageerror", e => pageErrors.push(String(e.message || e)));

// --- the library server: an index of five libraries and their files -------------------------------------------------
const H = "https://downloads.arduino.cc/libraries/", sha = b => createHash("sha256").update(b).digest("hex");
const BLINKER = v => zip({ [`Blinker-${v}/library.properties`]: `name=Blinker\nversion=${v}\ndepends=Helper\n`,
  [`Blinker-${v}/src/Blinker.h`]: "#include <Arduino.h>\n#include <Helper.h>\n#include \"twice.h\"\nclass Blinker { public: Blinker(uint8_t pin); void toggle(); private: uint8_t pin; bool on; };\n",
  [`Blinker-${v}/src/twice.h`]: "#include <stdint.h>\n#ifdef __cplusplus\nextern \"C\" {\n#endif\nint twice(int x);\n#ifdef __cplusplus\n}\n#endif\n",
  [`Blinker-${v}/src/Blinker.cpp`]: "#include \"Blinker.h\"\nBlinker::Blinker(uint8_t p) : pin(p), on(false) { pinMode(p, OUTPUT); }\nvoid Blinker::toggle() { on = !on; digitalWrite(pin, on ? HIGH : LOW); helper_note(twice(3)); }\n",
  [`Blinker-${v}/src/twice.c`]: "#include <stdbool.h>\n#include \"twice.h\"\nstatic bool flag;\nint twice(int x) { int new = x * 2; flag = !flag; return new; }\n" });
const FILES = { "x/Blinker-1.2.0.zip": BLINKER("1.2.0"), "x/Blinker-1.10.0.zip": BLINKER("1.10.0"),
  "x/Helper-0.1.0.zip": zip({ "Helper-0.1.0/Helper.h": "void helper_note(int n);\n", "Helper-0.1.0/Helper.cpp": "#include <Arduino.h>\n#include \"Helper.h\"\nvoid helper_note(int n) { Serial.println(n); }\n" }),
  "x/Forged-1.0.0.zip": zip({ "Forged-1.0.0/Forged.h": "// not what the list names\n" }) };
const entry = (name, version, file, more) => Object.assign({ name, version, author: "Test <t@example.com>", sentence: `${name} for the test`, architectures: ["avr"], types: ["Contributed"], url: H + file, checksum: "SHA-256:" + sha(FILES[file] || Buffer.from("")), size: (FILES[file] || []).length }, more || {});
const INDEX = { libraries: [entry("Blinker", "1.2.0", "x/Blinker-1.2.0.zip"), entry("Blinker", "1.10.0", "x/Blinker-1.10.0.zip"), entry("Helper", "0.1.0", "x/Helper-0.1.0.zip", { providesIncludes: ["Helper.h"] }),
  entry("Forged", "1.0.0", "x/Forged-1.0.0.zip", { checksum: "SHA-256:" + "0".repeat(64) }), entry("DHT sensor library", "1.4.7", "x/none.zip", { sentence: "Temperature and humidity sensors" }), entry("Blinker for ESP", "3.0.0", "x/none.zip", { architectures: ["esp32"] })] };
const served = []; let online = false;
await cad.context().route("https://downloads.arduino.cc/**", route => {
  const u = route.request().url(), f = u.slice(H.length); served.push(f);
  const cors = { "Access-Control-Allow-Origin": "*" };
  if (!online) return route.abort();
  if (f === "library_index.json.gz") return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: gzipSync(JSON.stringify(INDEX)) });
  if (FILES[f]) return route.fulfill({ status: 200, headers: cors, contentType: "application/zip", body: Buffer.from(FILES[f]) });
  return route.fulfill({ status: 404, headers: cors, body: "no such file" });
});

const board = (id, code, libs) => cad.evaluate(async ({ id, code, libs }) => {
  const C = TubeCAD, S = C.state; if (C.mcu().live.on) C.mcu().stopLive();
  S.comps = []; S.wires = []; S.blocks = [];
  const U = C.makeComp("mcu", { board: id, code }, 460, 340, 0); U.label = "A1"; if (libs) U.params.libs = libs; S.comps.push(U);
  S.topo = null; S.sel.comps.clear(); S.sel.comps.add(U.id); C.commit(); C.updateInspector(); C.mcu().open(U);
  await new Promise(r => setTimeout(r, 500));
}, { id, code, libs });
const pane = () => cad.evaluate(() => {
  const $ = id => document.getElementById(id), t = el => (el.hidden ? "" : el.innerText.replace(/\s+/g, " ").trim()), rows = id => ($(id).hidden ? [] : [...$(id).querySelectorAll("li")].map(li => li.innerText.replace(/\s+/g, " ").trim()));
  return { status: t($("cd-bd-status")), cls: $("cd-bd-status").className, added: t($("cd-bd-added")), sizes: t($("cd-bd-sizes")), errs: rows("cd-bd-errs"), open: $("cd-bd-libs").open, n: t($("cd-bd-lib-n")), own: rows("cd-bd-lib-own"), res: rows("cd-bd-lib-res"),
    st: t($("cd-bd-lib-st")), stCls: $("cd-bd-lib-st").className, foot: t($("cd-bd-lib-foot")), expanded: $("btn-cd-bd-libs").getAttribute("aria-expanded"), libs: (TubeCAD.state.comps[0].params.libs || []).map(l => `${l.n} ${l.v}`), focus: document.activeElement && document.activeElement.id };
});
const built = async () => { await cad.waitForFunction(() => { const b = document.getElementById("cd-build"); return b.getAttribute("aria-busy") === "false" && !/Building/.test(document.getElementById("btn-cd-bd-run").textContent); }, null, { timeout: 120000 }); await cad.waitForTimeout(150); return pane(); };
const find = async q => { await cad.fill("#cd-bd-lib-q", q); await cad.press("#cd-bd-lib-q", "Enter"); await cad.waitForFunction(() => !/Finding/.test(document.getElementById("btn-cd-bd-lib-find").textContent), null, { timeout: 30000 }); await cad.waitForTimeout(100); return pane(); };
const SKETCH = "#include <Blinker.h>\nBlinker led(13);\nvoid setup() { Serial.begin(9600); }\nvoid loop() { led.toggle(); delay(500); }\n";

// --- no connection: the list cannot be fetched, and the pane says so -------------------------------------------------
{
  await board("uno", SKETCH);
  await cad.evaluate(() => { const m = TubeCAD.mcu(); if (m.pins.open) m.togglePins(false); if (document.getElementById("cd-build").hidden) document.getElementById("btn-cd-build").click(); const a = document.getElementById("cd-bd-lib-auto"); if (!a.checked) a.click(); });
  await cad.click("#btn-cd-bd-libs");
  const p0 = await pane();
  check("Libraries opens its section in the Build pane, with the search field ready", p0.open && p0.expanded === "true" && p0.focus === "cd-bd-lib-q" && /none added/.test(p0.n), JSON.stringify(p0));
  const off = await find("blink");
  check("without a connection the search says the list could not be fetched, and what to do", /bad/.test(off.stCls) && /list of Arduino libraries could not be fetched.*Check the connection and find again/.test(off.st) && !off.res.length, off.st);
  await cad.click("#btn-cd-bd-run");
  const b = await built();
  check("and a build names the missing file and why its library was not fetched", /Line 1 .*Blinker\.h: no library of this sketch has this file\. The library that brings it could not be fetched/.test(b.errs[0] || ""), JSON.stringify(b.errs));
}

// --- a header the sketch includes brings its library, and that one's own -------------------------------------------------
{
  online = true;
  await cad.click("#btn-cd-bd-run");
  const p = await built();
  check("the build fetches the library of a missing #include and the library that one needs, and builds", /Built for the UNO R3 with Blinker, Helper/.test(p.status) && /ok/.test(p.cls) && /Program [\d,]+ of 32,256/.test(p.sizes) && !p.errs.length, `${p.status} | ${JSON.stringify(p.errs)}`);
  check("what was added is said, with the header it was added for", /Added to this sketch: Blinker 1\.10\.0 \(for Blinker\.h\), Helper 0\.1\.0 \(for Helper\.h\)/.test(p.added), p.added);
  check("the added libraries stay with the board (and so in the circuit's file), the newest version of each", p.libs.join(", ") === "Blinker 1.10.0, Helper 0.1.0" && /2 added/.test(p.n) && p.own.length === 2 && /Blinker 1\.10\.0 Remove/.test(p.own[0]), JSON.stringify([p.libs, p.own]));
  const before = served.length; await cad.click("#btn-cd-bd-run"); const again = await built();
  check("a second build asks the library server for nothing", /Built for the UNO R3/.test(again.status) && served.length === before, served.slice(before).join(", "));
}

// --- find, add, remove ------------------------------------------------------------------------------------------------
{
  const f = await find("blink");
  check("a search lists the libraries for AVR boards that match, one in the sketch marked so", f.res.length === 1 && /^Blinker 1\.10\.0 Test Blinker for the test Added$/.test(f.res[0]) && /5 libraries for AVR boards in the Arduino list of/.test(f.foot) === false && /4 libraries for AVR boards/.test(f.foot), JSON.stringify([f.res, f.foot]));
  const d = await find("humidity");
  check("a word of the description finds a library, with Add", d.res.length === 1 && /^DHT sensor library 1\.4\.7 .*Add$/.test(d.res[0]), JSON.stringify(d.res));
  const none = await find("zzzz");
  check("nothing found is said, with what to try", /warn/.test(none.stCls) && /No library of the Arduino list for AVR boards matches "zzzz"/.test(none.st), none.st);
  await cad.click('#cd-bd-lib-own [data-lib-rm="1"]');
  const r = await pane();
  check("Remove takes a library out of the sketch's build and says so; the last build is from before the change", r.libs.join(", ") === "Blinker 1.10.0" && /Helper is out of this sketch's build/.test(r.st) && /before your last change/.test(r.status), JSON.stringify([r.libs, r.st, r.status]));
  await cad.evaluate(() => { const a = document.getElementById("cd-bd-lib-auto"); if (a.checked) a.click(); });
  await cad.click("#btn-cd-bd-run");
  const e = await built();
  check("with the fetching switched off, a file a library misses is an error that names the library, its file and line", /Blinker: src\/Blinker\.h line 2: Helper\.h: no library of this sketch has this file$/.test(e.errs[0] || ""), JSON.stringify(e.errs));
  await cad.evaluate(() => { const a = document.getElementById("cd-bd-lib-auto"); if (!a.checked) a.click(); });
  const h = await find("helper");
  await cad.click('#cd-bd-lib-res [data-lib-add="0"]');
  const a = await pane();
  check("Add puts a found library into the sketch's build", h.res.length === 1 && a.libs.join(", ") === "Blinker 1.10.0, Helper 0.1.0" && /Helper 0\.1\.0 is in this sketch's build now/.test(a.st), JSON.stringify([a.libs, a.st]));
  await cad.click("#btn-cd-bd-run");
  check("and the sketch builds again", /Built for the UNO R3 with Blinker, Helper/.test((await built()).status));
}

// --- an older version in the file, a file that is not the list's -------------------------------------------------------
{
  const old = INDEX.libraries[0], helper = INDEX.libraries[2], pick = l => ({ n: l.name, v: l.version, u: l.url, k: l.checksum.replace("SHA-256:", "") });
  await board("uno", SKETCH, [pick(old), pick(helper)]);
  await cad.click("#btn-cd-bd-run");
  const b = await built();
  check("a circuit that names an older version builds with that version", /Built for the UNO R3 with Blinker, Helper/.test(b.status) && b.libs[0] === "Blinker 1.2.0" && served.includes("x/Blinker-1.2.0.zip"), JSON.stringify([b.status, b.libs]));
  const f = await find("blinker");
  check("the list offers the newer version", /Blinker 1\.2\.0 Update to 1\.10\.0 Remove/.test(f.own[0] || "") && /Added, 1\.2\.0/.test(f.res[0] || ""), JSON.stringify([f.own, f.res]));
  await cad.click('#cd-bd-lib-own [data-lib-up="0"]');
  const u = await pane();
  check("Update takes it", u.libs[0] === "Blinker 1.10.0" && /Blinker is version 1\.10\.0 now/.test(u.st), JSON.stringify([u.libs, u.st]));

  const forged = INDEX.libraries[3];
  await board("uno", "#include <Forged.h>\nvoid setup() {}\nvoid loop() {}\n", [pick(forged)]);
  await cad.click("#btn-cd-bd-run");
  const g = await built();
  check("a file that is not the one the Arduino list names is refused", /Forged 1\.0\.0 could not be fetched: the file is not the one the Arduino list names/.test(g.errs[0] || ""), JSON.stringify(g.errs));
}

// --- a board the build does not know has no Libraries ------------------------------------------------------------------
{
  await board("esp32", "void setup() {}\nvoid loop() {}\n");
  const v = await cad.evaluate(() => ({ btn: document.getElementById("btn-cd-bd-libs").hidden, box: document.getElementById("cd-bd-libs").hidden }));
  check("an ESP32, which Build does not compile for, shows no Libraries", v.btn && v.box, JSON.stringify(v));
  check("no script errors on the way", !pageErrors.length, pageErrors.join(" | "));
}
await cad.context().unroute("https://downloads.arduino.cc/**");
