/**
 * KiCad's own libraries for Add part… (kicad-online.js, addpart-core.js kicadMap): the index read,
 * a part number's symbols, a symbol that extends another downloaded with its parent, the
 * footprints its filters allow, GitLab's limit said in words, and a model's pins put on KiCad's.
 * The downloads come from the tests' own fixtures (tests/fixtures/kicad), not from the network.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runInThisContext } from "node:vm";

globalThis.window = globalThis;
for (const f of ["tube-db.js", "spice-net.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "kicad-import.js", "part-lib.js", "board-core.js", "spice-find.js", "kicad-online.js", "addpart-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const K = globalThis.KicadOnline, C = globalThis.AddPartCore;
const SHA = "1".repeat(40), FSHA = "2".repeat(40);
const IX = K.read({ symbols: { project: "kicad/libraries/kicad-symbols", commit: SHA, libs: ["Test_BJT", "Amplifier_Operational"], names: "KTEST\t0\tTest NPN\nKBASE\t0\tTest base\nKTEST2\t0\t\nNE5532\t1\tDual op-amp" },
  footprints: { project: "kicad/libraries/kicad-footprints", commit: FSHA, libs: ["Test_Pkg", "Package_DIP", "Package_SO"], names: "0\tKT-3_Inline\n0\tKTW-3_Wide\n0\tKT-4_Inline\n1\tDIP-8_W7.62mm\n1\tDIP-8_W7.62mm_Socket\n1\tDIP-14_W7.62mm\n2\tSOIC-8_3.9x4.9mm_P1.27mm\n2\tTSSOP-8_3x3mm_P0.65mm" } });
const asked = [];
let status = 200;
globalThis.fetch = async url => {
  asked.push(decodeURIComponent(url));
  if (status !== 200) return { ok: false, status, text: async () => "" };
  const path = decodeURIComponent(/files\/([^?]+)\/raw/.exec(url)[1]).split("/").pop(), f = new URL(`./fixtures/kicad/${path}`, import.meta.url);
  return existsSync(f) ? { ok: true, status: 200, text: async () => readFileSync(f, "utf8") } : { ok: false, status: 404, text: async () => "" };
};

test("the index: names by part number, footprints as Lib:Name, kinds by library", () => {
  assert.equal(IX.names.get("KTEST").lib, "Test_BJT");
  assert.ok(IX.fps.includes("Package_SO:SOIC-8_3.9x4.9mm_P1.27mm"));
  assert.deepEqual(K.candidates(IX, "ktest").map(c => `${c.name}:${c.why}`), ["KTEST:exact", "KTEST2:starts"]);
  assert.deepEqual(K.candidates(IX, "NE5532P").map(c => c.name), ["NE5532"]);
  assert.equal(K.catOf("Transistor_BJT"), "bjt"); assert.equal(K.catOf("Transistor_FET"), "fet"); assert.equal(K.catOf("Valve"), "tube");
  assert.equal(K.catOf("Amplifier_Operational"), "ic"); assert.equal(K.catOf("Diode"), "diode"); assert.equal(K.catOf("Device"), "passive");
  assert.match(K.symUrl(IX, "Test_BJT", "KTEST"), new RegExp(`^https://gitlab\\.com/api/v4/projects/kicad%2Flibraries%2Fkicad-symbols/repository/files/Test_BJT\\.kicad_symdir%2FKTEST\\.kicad_sym/raw\\?ref=${SHA}$`));
  assert.match(K.fpUrl(IX, "Test_Pkg:KTW-3_Wide"), /kicad-footprints\/repository\/files\/Test_Pkg\.pretty%2FKTW-3_Wide\.kicad_mod\/raw\?ref=2{40}$/);
});

test("a symbol that extends another: both downloaded, drawn by the parent, its own name and footprint", async () => {
  K.reset(); asked.length = 0;
  const g = await K.getPart(IX, { name: "KTEST", lib: "Test_BJT" });
  assert.deepEqual(asked.map(u => /files\/(.+)\/raw/.exec(u)[1]), ["Test_BJT.kicad_symdir/KTEST.kicad_sym", "Test_BJT.kicad_symdir/KBASE.kicad_sym"]);
  assert.equal(g.part.name, "KTEST"); assert.equal(g.part.prefix, "VT");
  assert.deepEqual(g.part.units[0].pins.map(p => `${p.num}${p.name}`), ["1C", "2B", "3E"]);
  assert.equal(g.footprint, "Test_Pkg:KT-3_Inline"); assert.equal(g.part.datasheet, "https://example.com/ktest.pdf");
  // the footprint it names first, then those its filters allow with as many pads as it has pins
  assert.deepEqual(K.footprintsFor(IX, g.part), ["Test_Pkg:KT-3_Inline", "Test_Pkg:KTW-3_Wide"]);
  const f = await K.getFootprint(IX, "Test_Pkg:KTW-3_Wide");
  assert.equal(f.name, "KTW-3_Wide"); assert.deepEqual(f.pads.map(p => p.num), ["1", "2", "3"]);
  assert.ok(Math.abs(f.pads[2].x - f.pads[0].x - 5.08) < 1e-6);
  // asked again: kept, not downloaded twice
  asked.length = 0; await K.getPart(IX, { name: "KTEST", lib: "Test_BJT" }); assert.equal(asked.length, 0);
});

test("an op-amp's filters: DIP-8 first, SOIC-8 next, other pin counts left out; GitLab's limit said in words", async () => {
  const part = { fpHint: "", filters: "SOIC*3.9x4.9mm*P1.27mm* DIP*W7.62mm* TSSOP*3x3mm*P0.65mm*", units: [{ pins: "12345678".split("").map(n => ({ id: n, num: n })) }] };
  assert.deepEqual(K.footprintsFor(IX, part), ["Package_DIP:DIP-8_W7.62mm", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm", "Package_SO:TSSOP-8_3x3mm_P0.65mm"]);
  K.reset(); status = 429;
  await assert.rejects(K.getPart(IX, { name: "KTEST", lib: "Test_BJT" }), /limiting downloads.*wait a minute/);
  status = 200;
  await assert.rejects(K.getPart(IX, { name: "KTEST2", lib: "Test_BJT" }), /could not be downloaded \(404\)/);
});

test("a model's pins on KiCad's: by name, a regulator's VI/VO, an op-amp's unnamed output on its unit", () => {
  const P = (id, name, unit) => ({ id, num: id, name, unit: unit || 1 });
  assert.deepEqual(C.kicadMap([P("1", "C"), P("2", "B"), P("3", "E")], { pins: ["c", "b", "e"], roles: ["C", "B", "E"] }), ["1", "2", "3"]);
  assert.deepEqual(C.kicadMap([P("1", "G"), P("2", "D"), P("3", "S")], { pins: ["10", "20", "30"], roles: ["D", "G", "S"] }), ["2", "1", "3"]);
  assert.deepEqual(C.kicadMap([P("1", "ADJ"), P("2", "VO"), P("3", "VI")], { pins: ["1", "2", "3"], roles: ["I", "G", "O"] }), ["3", "1", "2"]);
  // a dual op-amp: amplifier A (1 out, 2 −, 3 +), B (7, 6, 5), the supply (8 V+, 4 V−); the model's in the usual order
  const amp = [P("1", "~", 1), P("2", "-", 1), P("3", "+", 1), P("7", "~", 2), P("6", "-", 2), P("5", "+", 2), P("8", "V+", 3), P("4", "V-", 3)];
  assert.deepEqual(C.kicadMap(amp, { pins: ["1", "2", "3", "4", "5"], roles: ["+", "-", "V+", "V-", "OUT"] }), ["3", "2", "8", "4", "1"]);
  // names it cannot place stay empty, for the user to set
  assert.deepEqual(C.kicadMap([P("1", "X"), P("2", "Y")], { pins: ["a", "b"] }), ["", ""]);
});

test("a KiCad candidate: its badge, and the kind filter by its library", () => {
  const c = { name: "KTEST", kind: "kicad", kicad: { lib: "Test_BJT", cat: "bjt" } };
  assert.equal(C.provenance(c).id, "kicad");
  assert.ok(C.fits(c, "bjt") && C.fits(c, "auto") && !C.fits(c, "fet"));
});

test("a part with no model (a connector): KiCad names checked, 1xN headers counted, its own badge", () => {
  const ix = K.read({ symbols: { project: "s", commit: SHA, libs: ["Connector_Generic"], names: "Conn_01x03\t0\tGeneric connector" },
    footprints: { project: "f", commit: FSHA, libs: ["Connector_Molex", "Connector_PinHeader_2.54mm"], names: "0\tMolex_KK-254_AE-6410-03A_1x03_P2.54mm_Vertical\n1\tPinHeader_1x03_P2.54mm_Vertical\n1\tPinHeader_2x03_P2.54mm_Vertical\n1\tPinHeader_1x04_P2.54mm_Vertical" } });
  assert.deepEqual(K.symbolOf(ix, "Connector_Generic:Conn_01x03"), { name: "Conn_01x03", lib: "Connector_Generic" });
  assert.equal(K.symbolOf(ix, "Device:Conn_01x03"), null); assert.equal(K.symbolOf(ix, "nonsense"), null);
  assert.ok(K.hasFootprint(ix, "Connector_Molex:Molex_KK-254_AE-6410-03A_1x03_P2.54mm_Vertical") && !K.hasFootprint(ix, "Connector_Molex:Nope"));
  const part = { name: "Conn_01x03", filters: "Connector*:*_1x??_*", units: [{ pins: [{ id: "1", num: "1" }, { id: "2", num: "2" }, { id: "3", num: "3" }] }], fp: {} };
  const got = K.footprintsFor(ix, part);
  assert.ok(got.includes("Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical") && !got.some(f => /2x03|1x04/.test(f)), got.join());
  const c = { name: "22-23-2031", kind: "aipart", ai: { name: "22-23-2031" }, kicad: { lib: "", cat: "passive" } };
  assert.equal(C.provenance(c).label, "AI pinout · verify");
  const r = C.aiRead({ name: "22-23-2031", kind: "connector", kicad_symbol: "Connector_Generic:Conn_01x03", kicad_footprint: "bad name; rm", packages: [{ case: "KK-254", pins: [{ pad: 1, name: "1" }] }] }, "22-23-2031");
  assert.equal(r.kicadSymbol, "Connector_Generic:Conn_01x03"); assert.equal(r.kicadFootprint, "");
});

test("a filter with another pin count than the symbol (74LS90: DIP?12* for pins up to 14): DIP-14 offered, not DIP-12", () => {
  const part = { name: "74LS90", filters: "DIP?12*", units: [{ pins: [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 14].map(n => ({ id: String(n), num: String(n) })) }] };
  assert.deepEqual(K.footprintsFor(IX, part), ["Package_DIP:DIP-14_W7.62mm"]);
});
