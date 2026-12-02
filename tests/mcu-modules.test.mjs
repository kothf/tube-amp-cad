/**
 * The ready-made modules (mcu-modules.js): every drawing has the nets its list says, its parts are parts the
 * app has, and the pins a module takes on a board come out of the pin planner (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

globalThis.window = globalThis;
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "mcu-sketch.js", "sim-lcd.js", "sim-chips.js", "mcu-libs.js", "cad-components.js", "mcu-pins.js", "mcu-modules.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const M = globalThis.McuModules, L = globalThis.CadLib, B = globalThis.McuBoards, P = globalThis.McuPins;

// a part's pins on the sheet, as cad-app.js places them (mirrored left to right first, then turned)
const rot = (x, y, r) => [[x, y], [-y, x], [-x, -y], [y, -x]][r & 3];
function pinsOf(type, params, x, y, r) {
  const c = { type, params: Object.assign({}, L.LIB[type].defaults, params), x, y, rot: r || 0 }, d = L.LIB[type];
  const f = c.params.flip === "yes" ? -1 : 1;
  return (typeof d.pins === "function" ? d.pins(c) : d.pins).map(p => { const [px, py] = rot(f * p.x, p.y, c.rot); return { id: p.id, x: x + px, y: y + py }; });
}
// the nets of a drawing: wire ends and pins at one point are joined
function netsOf(m) {
  const parent = new Map(), find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
  const add = k => { if (!parent.has(k)) parent.set(k, k); return k; }, join = (a, b) => parent.set(find(add(a)), find(add(b)));
  const at = (x, y) => add(x + "," + y);
  const d = M.def(m, (type, params, x, y, r) => pinsOf(type, params, x, y, r).map(p => [p.x, p.y]));
  d.wires.forEach(w => join(at(w.x1, w.y1), at(w.x2, w.y2)));
  return { d, net: (x, y) => find(at(x, y)) };
}

test("ten modules, each in a known group, with a name, a description and a line for the sketch", () => {
  assert.equal(M.MODULES.length, 10);
  assert.equal(new Set(M.MODULES.map(m => m.id)).size, 10);
  M.MODULES.forEach(m => {
    assert.ok(M.GROUPS.includes(m.group), m.id);
    assert.ok(m.name.length > 8 && m.about.length > 40 && m.use.length > 20, m.id);
    assert.ok(m.ports.some(p => !M.isSupply(p)), `${m.id} has a signal pin`);
    m.ports.filter(p => !M.isSupply(p)).forEach(p => { assert.match(p.net, /^[A-Z][A-Z0-9_]*$/, `${m.id}.${p.name}: a net name a sketch can use as a constant`); assert.ok(M.JOB[p.role], `${m.id}.${p.name}: role`); });
  });
});

test("every part of every module is a part the app has, with the pins the list names", () => {
  M.MODULES.forEach(m => m.parts.forEach(([ref, type, params, pins, x, y, r]) => {
    assert.ok(L.LIB[type], `${m.id} ${ref}: ${type}`);
    const ids = pinsOf(type, params, x, y, r).map(p => p.id);
    assert.deepEqual(Object.keys(pins).sort(), ids.slice().sort(), `${m.id} ${ref}`);
    if (params.model) { const table = { npn: L.BJTS, pnp: L.BJTS, nmos: L.MOSFETS, relay: L.RELAYS, optocoupler: L.OPTOS }[type]; if (table) assert.ok(table[params.model], `${m.id} ${ref}: ${params.model}`); }
  }));
});

test("each drawing has exactly the nets its list says: nothing open, nothing shorted", () => {
  M.MODULES.forEach(m => {
    const { net } = netsOf(m), name = new Map(), root = new Map();
    const say = (n, want, what) => {
      if (want === "GND" || m.ports.filter(p => p.name === want).length > 1) { /* one net through its symbols, or its connectors of one name */ } else if (root.has(want)) assert.equal(n, root.get(want), `${m.id}: ${what} is not on ${want}`); else root.set(want, n);
      if (name.has(n)) assert.equal(name.get(n), want, `${m.id}: ${what} (${want}) is joined to ${name.get(n)}`); else name.set(n, want);
    };
    (m.gnd || []).forEach(([x, y]) => say(net(x, y), "GND", "a ground symbol"));
    m.ports.forEach(p => say(net(p.at[0], p.at[1]), p.name, `connector ${p.name}`));
    m.parts.forEach(([ref, type, params, pins, x, y, r]) => pinsOf(type, params, x, y, r).forEach(q => { if (pins[q.id] !== null) say(net(q.x, q.y), pins[q.id], `${ref}.${q.id}`); }));
    // every piece of GND reaches a ground symbol
    const grounded = new Set((m.gnd || []).map(([x, y]) => net(x, y)));
    name.forEach((want, n) => { if (want === "GND") assert.ok(grounded.has(n), `${m.id}: a GND pin without a ground symbol`); });
  });
});

test("a wire is cut where another ends on it, and the joints of three ends are a preview's dots", () => {
  const d = M.def(M.get("button"), (type, params, x, y, r) => pinsOf(type, params, x, y, r).map(p => [p.x, p.y]));
  assert.ok(d.dots.length >= 1);
  d.wires.forEach(w => assert.ok(w.x1 === w.x2 || w.y1 === w.y2, "straight"));
  assert.equal(d.comps.filter(c => c.type === "offsheet").map(c => c.m).join(), "p0,p1");
  assert.equal(d.id, "module-button"); assert.equal(d.name, "Push button module");
});

const planOf = (id, code, wired) => P.plan(B.get(id), wired || new Map(), code || "void setup() {}\nvoid loop() {}\n");

test("on an UNO the relay board gets 5V and a free output pin; a pin taken by the circuit or the sketch is not offered", () => {
  const rows = M.plan(M.get("relay1"), B.get("uno"), planOf("uno"));
  assert.deepEqual(rows.map(r => [r.port.name, r.kind, r.pin]), [["VCC", "supply", "5V"], ["IN", "pick", "D4"]]);
  const wired = new Map([["D4", { net: "LED", parts: ["HL1"] }]]);
  const rows2 = M.plan(M.get("relay1"), B.get("uno"), planOf("uno", "void setup() { pinMode(7, OUTPUT); }\nvoid loop() { digitalWrite(7, HIGH); }\n", wired));
  assert.ok(!rows2[1].options.some(o => o.key === "D4" || o.key === "D7"));
  assert.equal(rows2[1].pin, "D8");
  assert.deepEqual(M.problems(rows2), []);
});

test("several pins of one module never get the same board pin, and a choice made by hand is kept", () => {
  const m = M.get("encoder"), rows = M.plan(m, B.get("uno"), planOf("uno"));
  const picks = rows.filter(r => r.kind === "pick").map(r => r.pin);
  assert.equal(new Set(picks).size, 3);
  assert.equal(rows.find(r => r.port.name === "CLK").pin, "D2", "the clock goes to an interrupt pin");
  assert.equal(rows.find(r => r.port.name === "VCC").pin, "5V");
  const again = M.plan(m, B.get("uno"), planOf("uno"), new Map([[0, "D2"], [3, ""]]));
  assert.equal(again[0].pin, "D2"); assert.equal(again[3].pin, "");
  const bad = M.problems(M.plan(m, B.get("uno"), planOf("uno"), new Map([[0, "D5"], [1, "D5"]])));
  assert.equal(bad.length, 1); assert.match(bad[0].msg, /SW.*cannot share D5/);
});

test("a joystick's axes go to analogue inputs and its supply to the board's own logic voltage", () => {
  const rows = M.plan(M.get("joystick"), B.get("esp32"), planOf("esp32"));
  assert.equal(rows[0].pin, "3V3");
  rows.slice(1, 3).forEach(r => assert.ok(B.get("esp32").pin(r.pin).adc !== undefined, r.pin));
  assert.equal(M.plan(M.get("relay1"), B.get("esp32"), planOf("esp32"))[0].pin, "5V");
  assert.equal(M.supplyPin({ role: "5v" }, B.get("pico")).pin, "VBUS");
  assert.equal(M.supplyPin({ role: "5v" }, B.get("promini5")).pin, "VCC");
  assert.equal(M.supplyPin({ role: "5v" }, B.get("wroom32e")).pin, "");
  assert.equal(M.supplyPin({ role: "vcc" }, B.get("promini3")).pin, "VCC");
});

test("the LCD keypad shield sits on its own pins, only on boards with an UNO's headers, and not on pins in use", () => {
  const m = M.get("lcdkeypad");
  assert.ok(M.fits(m, B.get("uno")).ok && M.fits(m, B.get("mega")).ok);
  assert.match(M.fits(m, B.get("esp32")).why, /shield plugs on an UNO/);
  assert.ok(M.fits(M.get("relay1"), B.get("esp32")).ok);
  const rows = M.plan(m, B.get("uno"), planOf("uno"));
  assert.deepEqual(rows.filter(r => r.kind === "fixed").map(r => r.pin), ["A0", "D7", "D6", "D5", "D4", "D9", "D8"]);
  assert.deepEqual(M.problems(rows), []);
  const busy = M.problems(M.plan(m, B.get("uno"), planOf("uno", "", new Map([["D8", { net: "X", parts: ["R1"] }]]))));
  assert.equal(busy.length, 1); assert.match(busy[0].msg, /D8 is already in use \(R1\)/);
});
