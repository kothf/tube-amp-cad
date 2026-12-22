/**
 * The design assistant's side without a model (ai-design.js): a netlist answer checked against
 * the part library, and drawn so that every pin reaches its net through a ground, a rail or a
 * sheet connector of the net's name.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { runInThisContext } from "node:vm";

globalThis.window = globalThis;
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "ai-client.js", "ai-circuit.js", "sch-learn.js", "sch-motifs.js", "sch-layout.js", "ai-design.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const { AiDesign: D, CadLib, SchLayout, SchLearn, SchMotifs } = globalThis;

const stage = () => ({
  title: "12AX7 stage",
  parts: [
    { ref: "G1", type: "siggen", values: { amp: "0.1", freq: "1k" }, pins: { "+": "IN", "-": "GND" } },
    { ref: "C1", type: "capacitor", values: { c: "100n" }, pins: { 1: "IN", 2: "G" } },
    { ref: "R1", type: "resistor", values: { r: "1M" }, pins: { 1: "G", 2: "0" } },
    { ref: "VL1", type: "tube", values: { tube: "12ax7" }, pins: { A: "A", G1: "G", K: "K" } },
    { ref: "R2", type: "resistor", values: { r: "100k" }, pins: { 1: "B+", 2: "A" } },
    { ref: "R3", type: "resistor", values: { r: "1.5k" }, pins: { 1: "K", 2: "GND" } },
    { ref: "C2", type: "electrolytic", values: { c: "22u" }, pins: { "+": "K", "-": "GND" } },
    { ref: "PS", type: "rail", values: { v: "250" }, pins: { 1: "B+" } }
  ]
});

test("check: values set as the inspector does, G1 taken for a triode's G, rails folded into nets", () => {
  const c = D.check(stage());
  assert.deepEqual(c.problems, []);
  assert.equal(c.parts.length, 7);
  const vl = c.parts.find(p => p.ref === "VL1");
  assert.equal(vl.params.tube, "12AX7"); assert.equal(vl.params.connection, "triode");
  assert.deepEqual(vl.pins, { A: "A", G: "G", K: "K" });
  assert.equal(c.parts.find(p => p.ref === "R1").pins[2], "GND");
  assert.equal(c.rails.get("B+"), 250);
  assert.equal(c.parts.find(p => p.ref === "R3").params.r, 1500);
});

test("check: unknown parts, pins and values, open pins and doubled refs are reported", () => {
  const d = stage();
  d.parts.push({ ref: "X1", type: "flux-capacitor", pins: {} });
  d.parts.push({ ref: "R9", type: "resistor", values: { r: "lots" }, pins: { 1: "A", 3: "GND" } });
  d.parts.push({ ref: "R2", type: "resistor", values: { r: "1k" }, pins: { 1: "A", 2: "GND" } });
  const p = D.check(d).problems.join("\n");
  assert.match(p, /X1: no part type "flux-capacitor"/);
  assert.match(p, /R9 has no pin 3/);
  assert.match(p, /R9 pin 2 is not connected/);
  assert.match(p, /R9: .*lots/);
  assert.match(p, /R2 is used twice/);
});

// the nets of a drawing as the CAD reads them: wire ends and pins at one point join, a point on
// the middle of a wire joins it, grounds join, rails / sheet connectors / net labels join by name
function netsOf(out) {
  const par = new Map(), key = (x, y) => x + "," + y;
  const find = k => { if (!par.has(k)) par.set(k, k); while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
  const uni = (a, b) => par.set(find(a), find(b));
  const pts = [], pin = new Map();
  out.comps.forEach(c => { const s = SchLayout.shape({ type: c.type, params: c.params, ref: c.label || "" }, c.rot, c.params.flip === "yes"); s.pins.forEach(q => { const x = c.x + q.x, y = c.y + q.y; pts.push([x, y]); if (c.label) pin.set(c.label + "." + q.id, key(x, y)); }); });
  (out.wires || []).forEach(w => pts.push([w.x1, w.y1], [w.x2, w.y2]));
  (out.wires || []).forEach(w => { uni(key(w.x1, w.y1), key(w.x2, w.y2)); pts.forEach(([x, y]) => { const on = w.y1 === w.y2 ? y === w.y1 && x > Math.min(w.x1, w.x2) && x < Math.max(w.x1, w.x2) : x === w.x1 && y > Math.min(w.y1, w.y2) && y < Math.max(w.y1, w.y2); if (on) uni(key(x, y), key(w.x1, w.y1)); }); });
  const named = new Map();
  out.comps.forEach(c => { const n = c.type === "ground" ? "GND" : ["rail", "netlabel", "offsheet"].includes(c.type) ? c.params.name : null; if (n === null) return; const k = key(c.x, c.y); if (named.has(n)) uni(k, named.get(n)); else named.set(n, k); });
  return { of: ref => find(pin.get(ref)), named, find };
}
// the drawing joins exactly the pins the netlist joins
function sameNets(parts, out) {
  const N = netsOf(out), got = new Map(), seen = new Map(), errs = [];
  parts.forEach(p => Object.entries(p.pins).forEach(([id, n]) => { const k = N.of(p.ref + "." + id); if (!got.has(n)) got.set(n, k); else if (got.get(n) !== k) errs.push(`${p.ref}.${id} is not on ${n}`); }));
  got.forEach((k, n) => { if (seen.has(k)) errs.push(`${n} is joined to ${seen.get(k)}`); seen.set(k, n); });
  return errs;
}
const boxOf = c => { const s = SchLayout.shape({ type: c.type, params: c.params, ref: c.label || "" }, c.rot, c.params.flip === "yes"); return [c.x + s.box[0], c.y + s.box[1], c.x + s.box[2], c.y + s.box[3]]; };

test("layout: drawn as a person draws it: wires join the parts, rails on top, one ground line, no labels needed", () => {
  const c = D.check(stage()), out = D.layout(c, { title: "Test" });
  assert.equal(out.frame.size, "A3"); assert.equal(out.frame.title, "Test");
  assert.deepEqual(sameNets(c.parts, out), []);
  const parts = out.comps.filter(k => k.label);
  assert.equal(parts.length, 7);
  // real wires, no labels: a small stage has no far connections
  assert.equal(out.comps.filter(k => k.type === "netlabel" || k.type === "offsheet").length, 0);
  assert.ok(out.wires.length >= 8);
  // the signal runs left to right: the generator before the tube
  assert.ok(parts.find(k => k.label === "G1").x < parts.find(k => k.label === "VL1").x);
  // the anode load stands above the tube, the cathode resistor below it, both upright
  const vl = parts.find(k => k.label === "VL1"), r2 = parts.find(k => k.label === "R2"), r3 = parts.find(k => k.label === "R3");
  assert.ok(r2.y < vl.y && r3.y > vl.y && (r2.rot & 1) && (r3.rot & 1), "R2 over VL1, R3 under it, standing");
  // B+ as a rail symbol pointing up, with the voltage; the grounds on one line with one symbol
  const rails = out.comps.filter(k => k.type === "rail");
  assert.ok(rails.length >= 1 && rails.every(k => k.params.name === "B+" && k.params.v === 250 && k.rot === 0));
  assert.equal(out.comps.filter(k => k.type === "ground").length, 1);
  // every wire level or upright, none through a part
  out.wires.forEach(w => assert.ok(w.x1 === w.x2 || w.y1 === w.y2));
  parts.forEach(k => { const b = boxOf(k); out.wires.forEach(w => { const mx = (w.x1 + w.x2) / 2, my = (w.y1 + w.y2) / 2; assert.ok(!(mx > b[0] + 1 && mx < b[2] - 1 && my > b[1] + 1 && my < b[3] - 1), `a wire through ${k.label}`); }); });
});

test("layout: the examples' circuits redrawn from their netlists join the same pins, with few labels", () => {
  for (const f of ["01-2n3904-ce-unbypassed.json", "08-555-astable.json", "13-2a3-single-ended-1627sea.json", "14-el84-push-pull-ultralinear-1608.json"]) {
    const ex = JSON.parse(readFileSync(new URL("../examples/" + f, import.meta.url), "utf8"));
    // the example's own netlist: its drawing read as the CAD reads it
    const N = netsOf(ex), names = new Map(), rails = new Map();
    ex.comps.forEach(c => { if (c.type === "rail") { names.set(N.find(`${c.x},${c.y}`), c.params.name); rails.set(c.params.name, c.params.v); } });
    const gnd = N.named.has("GND") ? N.find(N.named.get("GND")) : null;
    const parts = ex.comps.filter(c => c.label && !["frame", "note", "ground", "rail", "offsheet", "netlabel"].includes(c.type)).map(c => {
      const s = SchLayout.shape({ type: c.type, params: c.params, ref: c.label }, c.rot, c.params.flip === "yes"), pins = {};
      s.pins.forEach(q => { const k = N.find(`${c.x + q.x},${c.y + q.y}`); pins[q.id] = k === gnd ? "GND" : names.get(k) || "N" + k; });
      const params = Object.assign({}, c.params); delete params.flip;
      return { ref: c.label, type: c.type, params, pins };
    });
    const out = D.layout({ parts, rails }, { title: f });
    assert.deepEqual(sameNets(parts, out), [], f);
    const labels = out.comps.filter(k => k.type === "netlabel").length;
    assert.ok(labels <= 6, `${f}: ${labels} labels`);
    // the same drawing every time
    assert.deepEqual(D.layout({ parts, rails }, { title: f }).wires, out.wires);
  }
});

test("partial: the parts complete so far, while the answer is written, cut anywhere", () => {
  const d = stage(); d.rails = { "B+": 250 }; d.summary = "one stage {with braces} and \"quotes\"";
  const full = "```json\n" + JSON.stringify({ title: 'A "q" stage', rails: d.rails, parts: d.parts, summary: d.summary }, null, 1) + "\n```";
  let last = -1;
  for (let n = 0; n <= full.length; n++) {
    const r = D.partial(full.slice(0, n));
    assert.ok(r.parts.length >= last, "parts only grow");
    last = r.parts.length;
    r.parts.forEach((p, k) => assert.deepEqual(p, d.parts[k]));
  }
  const r = D.partial(full);
  assert.equal(r.title, 'A "q" stage'); assert.deepEqual(r.rails, { "B+": 250 }); assert.equal(r.parts.length, d.parts.length); assert.ok(r.done);
  // drawn as it comes: the first parts already make a schematic
  const half = D.partial(full.slice(0, full.indexOf('"R2"')));
  const out = D.layout(D.check({ parts: half.parts, rails: half.rails }), { title: half.title });
  assert.ok(out.comps.some(c => c.label === "VL1") && !out.comps.some(c => c.label === "R2"));
  assert.deepEqual(D.partial("no json here").parts, []);
});

// drawing by example (sch-learn.js): the stages of hand-drawn circuits, copied onto the AI's
const exNetlist = f => {
  const ex = JSON.parse(readFileSync(new URL("../examples/" + f, import.meta.url), "utf8"));
  const N = netsOf(ex), names = new Map(), rails = new Map();
  ex.comps.forEach(c => { if (c.type === "rail") { names.set(N.find(`${c.x},${c.y}`), c.params.name); rails.set(c.params.name, c.params.v); } });
  const gnd = N.named.has("GND") ? N.find(N.named.get("GND")) : null;
  const parts = ex.comps.filter(c => c.label && !["frame", "note", "ground", "rail", "offsheet", "netlabel"].includes(c.type)).map(c => {
    const s = SchLayout.shape({ type: c.type, params: c.params, ref: c.label }, c.rot, c.params.flip === "yes"), pins = {};
    s.pins.forEach(q => { const k = N.find(`${c.x + q.x},${c.y + q.y}`); pins[q.id] = k === gnd ? "GND" : names.get(k) || "N" + k; });
    const params = Object.assign({}, c.params); delete params.flip;
    return { ref: c.label, type: c.type, params, pins };
  });
  return { ex, parts, rails };
};

test("learn: a hand-drawn stage kept in the device's own frame; the library is built from the examples", () => {
  const { ex } = exNetlist("13-2a3-single-ended-1627sea.json");
  const st = SchLearn.learn(ex);
  const tri = st.filter(m => m.key === "tube:A,G,K");
  assert.ok(tri.length >= 2);
  // the cathode resistor and its bypass capacitor stand under the cathode, going down
  const k = tri[0].sats.filter(q => q.pin === "K");
  assert.ok(k.length >= 2 && k.every(q => q.other === "gnd" && q.f[1] > q.n[1] && q.n[1] >= 50));
  assert.ok(Array.isArray(SchMotifs) && SchMotifs.length >= 60, "sch-motifs.js holds the learned stages");
  // a stage of a new circuit finds the drawn stage sharing most of its parts
  const m = SchLearn.match({ sats: [{ i: 7, pin: "K", near: "1", far: "2", other: "gnd", t: "resistor" }, { i: 8, pin: "K", near: "+", far: "-", other: "gnd", t: "electrolytic" }] }, "tube:A,G,K", SchMotifs);
  assert.ok(m && m.places.has(7) && m.places.has(8));
  // a redrawn circuit given as placed parts learns the same way
  const placed = [
    { type: "npn", x: 0, y: 0, pins: { C: "C", B: "B", E: "E" } },
    { type: "resistor", x: 10, y: 90, rot: 1, pins: { 1: "E", 2: "GND" } },
    { type: "resistor", x: 10, y: -90, rot: 1, pins: { 1: "V", 2: "C" } }];
  const got = SchLearn.learnPlaced(placed, { V: 12 });
  assert.equal(got.length, 1); assert.equal(got[0].sats.length, 2);
  assert.deepEqual(got[0].sats.find(q => q.pin === "E"), { pin: "E", t: "resistor", other: "gnd", n: [10, 60], f: [10, 120] });
});

test("layout: a push-pull pair drawn one over the other, mirrored; parts on supplies only stand aside", () => {
  const { parts, rails } = exNetlist("14-el84-push-pull-ultralinear-1608.json");
  const out = D.layout({ parts, rails }, { title: "pp" });
  assert.deepEqual(sameNets(parts, out), []);
  const v2 = out.comps.find(c => c.label === "VL2"), v3 = out.comps.find(c => c.label === "VL3");
  assert.equal(v2.x, v3.x);
  assert.notEqual(v2.rot, v3.rot);
  // the output transformer stands right of the output tubes, not pulled forward by the feedback loop
  assert.ok(out.comps.find(c => c.label === "T1").x > v2.x);
  // drawing without the learned stages still joins everything
  const plain = D.layout({ parts, rails }, { title: "pp", learned: false });
  assert.deepEqual(sameNets(parts, plain), []);
});

test("remember: the user's saved circuits join the library, kept in this browser; forget clears them", () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  try {
    const { ex } = exNetlist("02-2n3904-ce-bypassed.json");
    const before = SchLearn.library().length;
    assert.ok(SchLearn.remember(ex) > 0);
    assert.equal(SchLearn.userCount(), SchLearn.learn(ex).length);
    SchLearn.remember(ex);                                              // the same stages once
    assert.equal(SchLearn.library().length, before + SchLearn.userCount());
    SchLearn.forget();
    assert.equal(SchLearn.userCount(), 0);
  } finally { delete globalThis.localStorage; }
});

test("layout: an op-amp's text clear of its supply leads, a pot's text away from its wiper, held parts stay put", () => {
  const L = CadLib.LIB, P = t => Object.assign({}, L[t].defaults);
  for (const [rot, flip] of [[0, false], [2, true], [0, true]]) {
    const s = SchLayout.shape({ type: "opamp", params: P("opamp"), ref: "U1A" }, rot, flip);
    assert.ok(s.text[2] < 0 || s.text[0] > 0, "op-amp text beside the middle (V+ / V− leads)");
    assert.ok(s.text[3] <= s.box[1], "op-amp text above the body");
  }
  const turns = SchLayout.turnsOf({ type: "pot", params: P("pot") }, 3);
  turns.forEach(([rot, flip]) => {
    const s = SchLayout.shape({ type: "pot", params: P("pot"), ref: "VR1" }, rot, flip), w = s.pins.find(q => q.id === "W");
    if (w.x < -5) assert.ok(s.text[0] > 0, "text right of a pot whose wiper points left");
    if (w.x > 5) assert.ok(s.text[2] < 0, "text left of a pot whose wiper points right");
    if (w.y < -5) assert.ok(s.text[1] > 0, "text below a pot whose wiper points up");
  });
  assert.ok(turns.some(t => t[0] === 1) && turns.some(t => t[0] === 3), "a pot may stand");
  // opts.hold: the parts in opts.prev are drawn exactly there
  const parts = [
    { ref: "R1", type: "resistor", params: P("resistor"), pins: { 1: "IN", 2: "A" } },
    { ref: "C1", type: "capacitor", params: P("capacitor"), pins: { 1: "A", 2: "GND" } },
    { ref: "R2", type: "resistor", params: P("resistor"), pins: { 1: "A", 2: "B" } },
    { ref: "R3", type: "resistor", params: P("resistor"), pins: { 1: "B", 2: "GND" } }];
  const prev = { R1: { x: 100, y: 100, o: 0 }, C1: { x: 300, y: 200, o: 1 }, R2: { x: 400, y: 100, o: 0 }, R3: { x: 600, y: 200, o: 1 } };
  const out = SchLayout.draw({ parts, rails: new Map() }, { prev, hold: true, learned: false, library: [] });
  parts.forEach(p => { const c = out.comps.find(k => k.label === p.ref); assert.deepEqual([c.x, c.y], [prev[p.ref].x, prev[p.ref].y], p.ref + " held"); });
});

// as the AI answers them: net names as the CAD reads them off the examples' sheets (a +350V sheet
// connector, not a rail), which once put a ground symbol on R8''s +350V pin and left two nets of
// example 24 unjoined (no room for a wire or a label: now sheet connectors of the net's name)
test("layout: a ground or rail stub never lands on another net's pin, and a boxed-in net still ends in connectors", () => {
  for (const f of ["06-gubin-6n23p-6p14p.json", "24-motorised-volume-remote.json"]) {
    const j = JSON.parse(readFileSync(new URL("./fixtures/ai-design/" + f, import.meta.url), "utf8"));
    const c = D.check(j), out = D.layout(c, { title: f });
    assert.deepEqual(sameNets(c.parts, out), [], f);
  }
});

test("check: a net only one pin is on is a problem (a misspelt name), not when parts are added to a drawing", () => {
  const d = stage();
  d.parts.find(p => p.ref === "R4" || p.ref === "R3").pins[2] = "GNDD";
  assert.match(D.check(d).problems.join("\n"), /net GNDD is only on R3 pin 2/);
  assert.deepEqual(D.check(d, { lone: false }).problems, []);
  // rails and ground may have one pin
  assert.deepEqual(D.check(stage()).problems, []);
});

test("read: an answer cut at the length limit, or with no JSON, comes back as a problem to send back", () => {
  const ok = D.read("Here it is:\n```json\n" + JSON.stringify(stage()) + "\n```");
  assert.equal(ok.checked.parts.length, 7); assert.ok(!ok.checked.noJson);
  const cut = D.read(JSON.stringify(stage()).slice(0, 300) + "\n\n(The answer was cut short at its length limit.)");
  assert.ok(cut.checked.noJson); assert.match(cut.checked.problems[0], /cut off at the length limit/);
  const prose = D.read("I would use a 12AX7 with a 100k plate resistor.");
  assert.ok(prose.checked.noJson); assert.match(prose.checked.problems[0], /no JSON/);
});

test("values: a rating between the listed ones takes the next one up; a sketch is set as written", () => {
  const P = t => ({ type: t, params: Object.assign({}, CadLib.LIB[t].defaults) });
  const c = P("capacitor");
  assert.deepEqual(AiCircuit.setValue(c, "v", "16V"), { ok: true, value: "50" });
  assert.deepEqual(AiCircuit.setValue(c, "v", "63"), { ok: true, value: "63" });
  assert.equal(AiCircuit.setValue(c, "v", "5000").ok, false, "never a rating below the one asked for");
  const m = P("mcu"), code = "void setup() { pinMode(9, OUTPUT); }\nvoid loop() { digitalWrite(9, HIGH); }\n";
  assert.equal(AiCircuit.setValue(m, "code", code).ok, true); assert.equal(m.params.code, code);
});

// what no drawing may have: a label without its partner, a name over a name, a part, a pin number or a wire
test("faults: a lone label, a name over another and a wire across a name are found", () => {
  const lab = (name, x, y, rot = 0) => ({ type: "netlabel", params: { name }, x, y, rot }), w = (x1, y1, x2, y2) => ({ x1, y1, x2, y2 });
  const kinds = o => SchLayout.faults(o).map(f => `${f.kind}:${f.a}/${f.b}`);
  assert.deepEqual(kinds({ comps: [lab("FB", 100, 100), lab("FB", 300, 100, 2)], wires: [w(60, 100, 100, 100), w(300, 100, 340, 100)] }), []);
  assert.deepEqual(kinds({ comps: [lab("FB", 100, 100)], wires: [w(60, 100, 100, 100)] }), ["lone:FB/"]);
  assert.deepEqual(kinds({ comps: [lab("FB", 100, 100), lab("FB", 100, 105)], wires: [] }), ["text:FB/FB"]);
  assert.deepEqual(kinds({ comps: [lab("FB", 100, 100), lab("FB", 300, 100, 2)], wires: [w(120, 60, 120, 140)] }), ["text:FB/a wire"]);
});

test("layout: the circuits the models answered with are drawn without a lone label or a name over anything", () => {
  for (const f of ["06-gubin-6n23p-6p14p.json", "24-motorised-volume-remote.json"]) {
    const d = JSON.parse(readFileSync(new URL("fixtures/ai-design/" + f, import.meta.url), "utf8")), c = D.check(d.parts ? d : d.design || d);
    assert.ok(c.parts.length > 5, f);
    const out = D.layout(c, {});
    assert.deepEqual(SchLayout.faults(out), [], f);
    assert.deepEqual(sameNets(c.parts, out), [], f);
  }
});

test("the examples' net labels: arrows only where the net goes on, a name used once on its wire and not on a stub", () => {
  for (const f of readdirSync(new URL("../examples/", import.meta.url)).filter(f => /^\d.*\.json$/.test(f))) {
    const ex = JSON.parse(readFileSync(new URL("../examples/" + f, import.meta.url), "utf8")), labs = ex.comps.filter(c => c.type === "netlabel");
    labs.filter(c => labs.filter(k => k.params.name === c.params.name).length === 1).forEach(c => {
      const ends = ex.wires.filter(w => (w.x1 === c.x && w.y1 === c.y) || (w.x2 === c.x && w.y2 === c.y)).length;
      const along = ex.wires.some(w => (w.y1 === w.y2 && c.y === w.y1 && c.x > Math.min(w.x1, w.x2) && c.x < Math.max(w.x1, w.x2)) || (w.x1 === w.x2 && c.x === w.x1 && c.y > Math.min(w.y1, w.y2) && c.y < Math.max(w.y1, w.y2)));
      assert.ok(along || ends > 1, `${f}: ${c.params.name} stands at the end of a stub`);
    });
    SchLayout.faults(ex).filter(q => q.kind === "text" && labs.some(c => c.params.name === q.a)).forEach(q => assert.fail(`${f}: ${q.a} over ${q.b}`));
  }
});

test("check: a net named like a part takes a pin's name, but not when parts are added to a drawing", () => {
  const d = stage(); d.parts.forEach(p => Object.keys(p.pins).forEach(k => { if (p.pins[k] === "A") p.pins[k] = "D4"; }));
  const c = D.check(d), net = c.parts.find(p => p.ref === "VL1").pins.A;
  assert.equal(net, "VL1-A"); assert.equal(c.parts.find(p => p.ref === "R2").pins[2], net); assert.deepEqual(c.problems, []);
  assert.equal(D.check(d, { lone: false }).parts.find(p => p.ref === "VL1").pins.A, "D4");
});

test("check: a pin marked NC is marked on the part, so the Checks pass it", () => {
  const d = stage(); d.parts.push({ ref: "K1", type: "relay", pins: Object.fromEntries(CadLib.LIB.relay.pins({ type: "relay", params: { ...CadLib.LIB.relay.defaults } }).map((p, i) => [p.id, i < 2 ? "GND" : "NC"])) });
  const c = D.check(d), k = c.parts.find(p => p.ref === "K1");
  assert.deepEqual(c.problems, []); assert.ok(k.params.nc.split(",").length >= 2); assert.equal(Object.keys(k.pins).length, 2);
});

test("names on the sheet: an arrow points the way its wire ends; a supply's voltage is not said twice", () => {
  const right = CadLib.netEnd("FB", 0), left = CadLib.netEnd("FB", 2), up = CadLib.netEnd("FB", 3);
  assert.ok(right.tx > 0 && right.align === "left" && left.tx < 0 && left.align === "right" && up.ty < 0);
  for (const e of [right, left, up]) e.poly.forEach(([x, y]) => assert.ok(x >= e.box[0] && x <= e.box[2] && y >= e.box[1] && y <= e.box[3]));
  // a supply's name gets the rail symbol's open arrow, a signal's the filled one
  for (const n of ["5V", "+12V", "3V3", "-15V", "VCC", "B+", "B+2", "AVDD"]) assert.ok(CadLib.netEnd(n, 3).open, n);
  for (const n of ["SENSE", "OUT", "V1", "VREF", "VOUT", "BYPASS", "IN1", "HTRIM"]) assert.ok(!CadLib.netEnd(n, 3).open, n);
  const rail = (name, v) => CadLib.railNote({ type: "rail", params: { name, v } });
  assert.equal(rail("+12V", 12), ""); assert.match(rail("B+", 250), /250/);
});
