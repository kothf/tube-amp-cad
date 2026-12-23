// The designators' letters (IEEE 315), the old ones a saved circuit may carry, and the marks of wires that go on elsewhere
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
["sim-engine", "tube-db", "semi-models", "cad-components", "board-core", "designators"].forEach(f => { try { require(`../${f}.js`); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; } });
const L = globalThis.CadLib, D = globalThis.Designators;

test("no part has a letter code of the old set", () => {
  for (const [type, def] of Object.entries(L.LIB)) if (def.prefix) assert.ok(!D.OLD[def.prefix], `${type}: ${def.prefix}`);
  assert.deepEqual(["tube", "npn", "diode", "led", "opamp", "speaker", "pot", "fuse"].map(t => L.LIB[t].prefix), ["V", "Q", "D", "D", "U", "LS", "RV", "F"]);
});

test("old designators: numbers kept, sections together, a clash takes the next free number", () => {
  const c = (type, label) => ({ type, label, params: {} });
  const map = D.plan([c("tube", "VL1.1"), c("tube", "VL1.2"), c("npn", "VT3"), c("diode", "VD1"), c("led", "HL1"), c("diode", "D2"), c("resistor", "R1")]);
  assert.deepEqual([...map], [["VL1", "V1"], ["VT3", "Q3"], ["VD1", "D1"], ["HL1", "D3"]]);
  const v = c("tube", "VL1.2"); D.relabel(v, map); assert.equal(v.label, "V1.2");
  assert.equal(D.inText("VL1.1's cathode, VL12 and XVL1 stay; VT3-B", map), "V1.1's cathode, VL12 and XVL1 stay; Q3-B");
  assert.equal(D.inComments("x = HL1; // HL1 lights\n", map), "x = HL1; // D3 lights\n");
  assert.equal(D.plan([c("tube", "V1"), c("npn", "Q1")]).size, 0);
});

test("a supply has one mark and a wire that goes on has another, whichever part draws them", () => {
  for (const n of ["+5V", "+12V", "-15V", "B+", "VCC", "3V3"]) assert.ok(L.netEnd(n, 3).open, n);
  for (const n of ["OUT", "SENSE", "D4", "FB L"]) assert.ok(!L.netEnd(n, 0).open, n);
  // room for the other end's place under a signal's name, none for a supply's
  assert.equal(L.connBox("OUT", 0)[3], L.netEnd("OUT", 0).box[3] + 12);
  assert.deepEqual(L.connBox("B+", 3), L.netEnd("B+", 3).box);
});

test("the examples: present designators everywhere, supplies named with their sign and drawn upright", () => {
  const dir = new URL("../examples/", import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
    assert.equal(d.version, 3, f); assert.equal(D.plan(d.comps).size, 0, f);
    d.comps.filter(c => c.type === "offsheet" || c.type === "netlabel").forEach(c => {
      assert.ok(!/^\d+V$/.test(c.params.name), `${f}: ${c.params.name}`);
      if (/^\+/.test(c.params.name)) assert.equal(c.rot, 3, `${f}: ${c.params.name}`);
      // VIN reads as a supply (an input signal is IN)
      assert.notEqual(c.params.name, "VIN", f);
    });
    // a potentiometer is RV, motorised or not
    d.comps.filter(c => /pot$/.test(c.type)).forEach(c => assert.match(c.label, /^RV\d/, `${f}: ${c.label}`));
  }
});
