/* Symbols as the sheet draws them (3.338.0), for every part in the library, so a part added later is checked too:
   - the pin numbers beside the leads (valves, op-amps, chip amps, logic; each model, both units of a dual, turned
     four ways and mirrored) run over no other pin's lead and no other number (CadLib.pinLabels lays them out);
   - every parts-panel item, in each of its models, draws inside its selection box (what a click picks and the
     labels keep clear of), and no two of its texts overlap (node --test). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";
import { variants } from "./library-parts.mjs";
for (const f of ["tube-db.js", "sim-engine.js", "spice-model.js", "spice-net.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const L = globalThis.CadLib;
const turn = (x, y, rot) => [[x, y], [-y, x], [-x, -y], [y, -x]][rot & 3];
// a monospace digit is 0.6 em wide; the digits' ink about 0.7 em tall
const box = t => {
  const w = t.text.length * 0.6 * t.size, h = 0.7 * t.size;
  // written up the page: centred along the lead, beside it (baseline top: to the right)
  if (t.vertical) { const x0 = t.baseline === "top" ? t.x + 0.1 * t.size : t.x - h - 0.1 * t.size; return { x0, x1: x0 + h, y0: t.y - w / 2, y1: t.y + w / 2 }; }
  const x0 = t.align === "left" ? t.x : t.align === "right" ? t.x - w : t.x - w / 2;
  const y0 = t.baseline === "top" ? t.y + 0.1 * t.size : t.baseline === "bottom" ? t.y - h - 0.1 * t.size : t.y - h / 2;
  return { x0, y0, x1: x0 + w, y1: y0 + h };
};
const hit = (a, b, m) => a.x0 < b.x1 - m && b.x0 < a.x1 - m && a.y0 < b.y1 - m && b.y0 < a.y1 - m;
// a lead: from the pin's end 10 units in toward the body, along the side it leaves from (0.5 either side of its line)
// (a pin that says which side it leaves from, as a logic IC's do, runs straight in from that side: on a tall
// symbol a left-hand pin far down sits further from the middle in y than in x)
const lead = (x, y, dir) => (dir ? { x0: Math.min(x, x - 10 * dir[0]) - (dir[0] ? 0 : 0.5), x1: Math.max(x, x - 10 * dir[0]) + (dir[0] ? 0 : 0.5), y0: Math.min(y, y - 10 * dir[1]) - (dir[1] ? 0 : 0.5), y1: Math.max(y, y - 10 * dir[1]) + (dir[1] ? 0 : 0.5) }
  : Math.abs(y) >= Math.abs(x)
  ? { x0: x - 0.5, x1: x + 0.5, y0: Math.min(y, y - Math.sign(y) * 10), y1: Math.max(y, y - Math.sign(y) * 10) }
  : { y0: y - 0.5, y1: y + 0.5, x0: Math.min(x, x - Math.sign(x) * 10), x1: Math.max(x, x - Math.sign(x) * 10) });

function clashes(c) {
  const def = L.LIB[c.type], pins = def.pins(c), out = [];
  for (const flip of [1, -1]) for (let rot = 0; rot < 4; rot++) {
    const cc = Object.assign({}, c, { rot }), labels = L.pinLabels(cc, flip, new Set(pins.map(p => p.id))).map(t => ({ t, b: box(t) }));
    const SIDE = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };
    const leads = pins.map(p => { const [x, y] = turn(flip * p.x, p.y, rot), s = SIDE[p.side], dir = s && turn(flip * s[0], s[1], rot); return { id: p.id, b: lead(x, y, dir) }; });
    const where = `${c.params.model || c.params.tube} ${c.label}${rot ? " turned " + rot * 90 + "°" : ""}${flip < 0 ? " mirrored" : ""}`;
    labels.forEach((a, i) => {
      labels.slice(i + 1).forEach(b => hit(a.b, b.b, 0.3) && out.push(`${where}: ${a.t.id} "${a.t.text}" over ${b.t.id} "${b.t.text}"`));
      leads.forEach(l => l.id !== a.t.id && hit(a.b, l.b, 0.2) && out.push(`${where}: ${a.t.id} "${a.t.text}" over the ${l.id} lead`));
    });
  }
  return out;
}
const comp = (type, params, label) => ({ type, label, x: 0, y: 0, rot: 0, params: Object.assign({}, L.LIB[type].defaults, params) });
const report = (what, bad) => assert.equal(bad.length, 0, `${what}: ${bad.length} clashes\n${[...new Set(bad)].slice(0, 40).join("\n")}`);

test("op-amps: no pin number over a lead or another number, both units, four turns, mirrored", () => {
  const bad = [];
  for (const [k, m] of Object.entries(L.OPAMPS)) for (const lab of (m.units || 1) > 1 ? ["DA1.1", "DA1.2"] : ["DA1"]) bad.push(...clashes(comp("opamp", { model: k }, lab)));
  report("op-amps", bad);
});
test("chip amps: no pin number over a lead or another number", () => {
  const bad = [];
  for (const [k, m] of Object.entries(L.CHIPAMPS)) for (const lab of m.pins2 ? ["DA1.1", "DA1.2"] : ["DA1"]) bad.push(...clashes(comp("chipamp", { model: k }, lab)));
  report("chip amps", bad);
});
test("logic: no pin number over a lead or another number", () => {
  const bad = [];
  for (const k of Object.keys(L.LOGIC_ICS)) bad.push(...clashes(comp("logic", { model: k }, "DD1")));
  report("logic", bad);
});
test("valves: no pin number over a lead or another number, every valve and its connections", () => {
  const bad = [], names = globalThis.TUBE_DATABASE.map(t => t.commonName).filter(n => L.tubeByName(n));
  assert.ok(names.length > 150, `${names.length} valves`);
  for (const name of names) for (const connection of ["triode", "pentode"]) for (const label of ["VL1", "VL1.2"]) bad.push(...clashes(comp("tube", { tube: name, connection }, label)));
  report("valves", bad);
});

// a recording canvas: transforms tracked, every point a path or text touches kept in symbol coordinates
function recorder() {
  let m = [1, 0, 0, 1, 0, 0]; const stack = [], pts = [], texts = [];
  const T = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const mul = (a, b, c, d, e, f) => { m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; };
  let path = [];
  const st = { font: "10px sans-serif", textAlign: "start", textBaseline: "alphabetic", lineWidth: 1, fillStyle: "", strokeStyle: "", globalAlpha: 1 };
  const fs = () => +(/(\d+(?:\.\d+)?)px/.exec(st.font) || [0, 10])[1];
  const api = {
    save() { stack.push([m.slice(), Object.assign({}, st)]); }, restore() { const s = stack.pop(); if (s) { m = s[0]; Object.assign(st, s[1]); } },
    translate(x, y) { mul(1, 0, 0, 1, x, y); }, scale(x, y) { mul(x, 0, 0, y, 0, 0); }, rotate(a) { const c = Math.cos(a), s = Math.sin(a); mul(c, s, -s, c, 0, 0); },
    transform(a, b, c, d, e, f) { mul(a, b, c, d, e, f); }, setTransform(a, b, c, d, e, f) { m = [a, b, c, d, e, f]; }, resetTransform() { m = [1, 0, 0, 1, 0, 0]; },
    beginPath() { path = []; }, moveTo(x, y) { path.push(T(x, y)); }, lineTo(x, y) { path.push(T(x, y)); }, closePath() {},
    quadraticCurveTo(a, b, x, y) { path.push(T(a, b), T(x, y)); }, bezierCurveTo(a, b, c, d, x, y) { path.push(T(a, b), T(c, d), T(x, y)); },
    rect(x, y, w, h) { path.push(T(x, y), T(x + w, y + h), T(x + w, y), T(x, y + h)); },
    arc(x, y, r, a0, a1, ccw) { for (let k = 0; k <= 16; k++) { let a1n = a1; if (!ccw && a1n < a0) a1n += 2 * Math.PI; if (ccw && a1n > a0) a1n -= 2 * Math.PI; const a = a0 + (a1n - a0) * k / 16; path.push(T(x + r * Math.cos(a), y + r * Math.sin(a))); } },
    ellipse(x, y, rx, ry, rot, a0, a1) { for (let k = 0; k <= 16; k++) { const a = a0 + (a1 - a0) * k / 16; path.push(T(x + rx * Math.cos(a), y + ry * Math.sin(a))); } },
    arcTo(x1, y1, x2, y2) { path.push(T(x1, y1), T(x2, y2)); }, roundRect(x, y, w, h) { api.rect(x, y, w, h); },
    stroke() { pts.push(...path); }, fill() { pts.push(...path); }, clip() {},
    fillRect(x, y, w, h) { pts.push(T(x, y), T(x + w, y + h), T(x + w, y), T(x, y + h)); }, strokeRect(x, y, w, h) { api.fillRect(x, y, w, h); }, clearRect() {},
    measureText(t) { return { width: String(t).length * 0.6 * fs(), actualBoundingBoxAscent: 0.7 * fs(), actualBoundingBoxDescent: 0.2 * fs() }; },
    fillText(t, x, y) { t = String(t); if (!t.trim()) return; const w = t.length * 0.6 * fs(), h = 0.7 * fs(), a = st.textAlign, b = st.textBaseline;
      const x0 = a === "left" || a === "start" ? x : a === "right" || a === "end" ? x - w : x - w / 2;
      const y0 = b === "top" || b === "hanging" ? y + 0.1 * fs() : b === "middle" ? y - h / 2 : y - h;
      const c = [T(x0, y0), T(x0 + w, y0 + h), T(x0 + w, y0), T(x0, y0 + h)]; texts.push({ t, c }); pts.push(...c); },
    strokeText(t, x, y) { api.fillText(t, x, y); }, setLineDash() {}, getLineDash() { return []; },
    createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; }, drawImage() {}, getImageData() { return { data: [] }; }, putImageData() {},
  };
  const ctx = new Proxy(st, { get: (o, k) => (k in api ? api[k] : o[k]), set: (o, k, v) => { o[k] = v; return true; } });
  return { ctx, pts, texts };
}

const drawn = (() => {
  const out = [];
  for (const it of variants(L)) {
    const def = L.LIB[it.type], c = { id: "x", type: it.type, label: (def.prefix || "X") + "1", x: 0, y: 0, rot: 0, params: it.params }, r = recorder();
    let err = null; try { L.DRAW[it.type](r.ctx, c); } catch (e) { err = e.message; }
    out.push({ it, c, def, r, err });
  }
  return out;
})();

test("every parts-panel item and model draws without an error, inside its selection box", () => {
  assert.ok(drawn.length > 1400, `${drawn.length} symbols drawn`);
  const bad = [];
  for (const { it, c, def, r, err } of drawn) {
    if (err) { bad.push(`${it.what}: drawing threw ${err}`); continue; }
    const b = typeof def.bbox === "function" ? def.bbox(c) : def.bbox, out = r.pts.filter(p => !(p[0] >= b[0] - 2 && p[0] <= b[2] + 2 && p[1] >= b[1] - 2 && p[1] <= b[3] + 2));
    if (out.length) { const xs = r.pts.map(p => p[0]), ys = r.pts.map(p => p[1]); bad.push(`${it.what}: drawn over ${Math.min(...xs).toFixed(0)},${Math.min(...ys).toFixed(0)} … ${Math.max(...xs).toFixed(0)},${Math.max(...ys).toFixed(0)}, its box ${b.join(",")}`); }
  }
  report("symbols", bad);
});

test("no two texts of a symbol overlap (pin names, marks, keys, title block)", () => {
  const bad = [];
  for (const { it, r, err } of drawn) {
    if (err) continue;
    const bx = r.texts.map(t => ({ t: t.t, x0: Math.min(...t.c.map(p => p[0])), x1: Math.max(...t.c.map(p => p[0])), y0: Math.min(...t.c.map(p => p[1])), y1: Math.max(...t.c.map(p => p[1])) }));
    bx.forEach((a, i) => bx.slice(i + 1).forEach(q => hit(a, q, 1) && bad.push(`${it.what}: "${a.t}" over "${q.t}"`)));
  }
  report("symbol texts", bad);
});
