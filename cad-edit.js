/* AI ▾ → Edit by command…: a change to the circuit on the sheet said in words ("replace the 12AX7s with
   12AT7s and re-bias", "add a 100 kΩ grid stopper on V2", "make the supply choke-input"), made in place.
   The AI answers with a list of edits against the circuit's designators and nets: set a value, delete a
   part, move a pin to another net, add parts with the nets of their pins. The CAD checks each edit and
   makes them on the sheet as one step to undo, keeping the drawing as it is: changed and added parts are
   selected (the diff), deleted parts take their dangling wires with them, and an added part's pins end in
   stubs to ground or a sheet connector named after its net, as Design from a description draws them. An
   existing net with no name gets a connector of its name at one of its pins. Then the circuit is
   simulated and the Checks compared. */
(function (root) {
  "use strict";
  // cad: what this part of the CAD needs from cad-app.js; returns what cad-app.js uses of it
  function CadEdit(cad) {
    const { S, addSegment, circuitIssues, commit, compBBox, compPins, makeComp, measurements, normalizeWires, render, restore, runSim, selectParts, setStatus, topo, whenSimulated } = cad;
    const LIB = root.CadLib.LIB, A = root.AiCircuit;
    const E = S.edit = { busy: false };
    const $ = id => document.getElementById(id);
    const key = (x, y) => x + "," + y;
    const STUB = 20, GAP = 80;
    let ai = null;

    const SYSTEM = "You edit the circuit on the sheet of Tube Amp CAD, a tube and transistor amplifier CAD, as the user asks, changing as little as you can. "
      + "You get the circuit: each part's designator, its values as key=value and the net of each pin (GND is ground; other nets by their names, or N1, N2 … when unnamed). "
      + "Answer with JSON only:\n"
      + '{"summary": "what you changed and why, with the numbers you expect", "edits": ['
      + '{"op": "set", "part": "R10", "field": "r", "value": "1.2k"}, '
      + '{"op": "delete", "part": "C7"}, '
      + '{"op": "connect", "part": "R4", "pin": "2", "net": "N5"}, '
      + '{"op": "add", "ref": "R20", "type": "resistor", "values": {"r": "1k"}, "pins": {"1": "N3", "2": "G2"}}], "test": true}\n'
      + "Rules:\n"
      + "- set changes one value of a part (the keys listed with it; a tube's type is the field tube, a transistor's the field model).\n"
      + "- connect moves one pin of a part to another net (disconnecting it from its own).\n"
      + "- add puts a new part in: type and values as in the library below; pins maps EVERY pin id to a net: an existing net by its name, GND, or a new name for a new net (new nets join every pin that names them).\n"
      + "- To put a part in series (a grid stopper), move the pin it goes in front of to a new net with connect and add the part between the old net and the new one.\n"
      + "- Re-bias when a change moves the operating point: give the new cathode or bias resistor value as a set.\n"
      + "- test: true when the change is to reach something that has to be measured (a gain, a bandwidth, a distortion, hum, stability, a frequency, harmonics, a start-up) and always when the circuit makes its own signal (an oscillator, a transmitter: the steady-state simulation leaves it at rest). The CAD then makes the edits and asks you to measure the result. Leave it out for a plain change (a value, a part swapped as asked).\n"
      + "- When the request names something to improve, you may measure the circuit as it is before you edit it.\n"
      + "- Every tube and transistor must stay within its ratings; use parts from the library only. Do not touch parts the request does not need.\n";
    function system() {
      return SYSTEM + "\n# The part library (type: name. Pins. Values)\n" + A.catalogue({ skip: ["rail", "offsheet", "netlabel", "bus", "ground"] })
        + "\n\n# Tubes in the library (name, kind, max anode voltage, max anode dissipation)\n" + A.tubeList()
        + (root.AiSkill ? root.AiSkill.pack("edit", S.comps) : "")
        + (ai.tools() ? "\n\n" + ai.tools().testPrompt() : "");
    }

    // ---- the sheet's geometry: where a stub may go ----
    const onSeg = (w, x, y) => (w.x1 === w.x2 ? x === w.x1 && y >= Math.min(w.y1, w.y2) && y <= Math.max(w.y1, w.y2) : y === w.y1 && x >= Math.min(w.x1, w.x2) && x <= Math.max(w.x1, w.x2));
    function pinPoints() { const m = new Map(); S.comps.forEach(c => compPins(c).forEach(p => { const k = key(p.x, p.y); if (!m.has(k)) m.set(k, []); m.get(k).push({ c, p }); })); return m; }
    // a stub from (x, y) in direction (dx, dy): free when nothing but the start touches it
    // (along: a wire that runs from the start the same way may lie under it)
    function free(x, y, dx, dy, len, pins, along) {
      for (let s = 5; s <= len; s += 5) {   // (some drawings have wires off the 10 grid)
        const px = x + dx * s, py = y + dy * s;
        if (pins.has(key(px, py))) return false;
        if (S.wires.some(w => onSeg(w, px, py) && !(along && onSeg(w, x, y)))) return false;
      }
      return true;
    }
    // a pin's way out: away from its part's middle
    function outward(c, p) { const vx = p.x - c.x, vy = p.y - c.y; return Math.abs(vx) >= Math.abs(vy) && vx !== 0 ? [Math.sign(vx), 0] : [0, vy < 0 ? -1 : 1]; }
    // the end of a stub (ground hangs down; a connector points along the stub), added to the sheet
    function attach(px, py, dx, dy, net, added, len) {
      len = len === undefined ? STUB : len;
      const ex = px + dx * len, ey = py + dy * len;
      if (len) addSegment(px, py, ex, ey);
      if (net === "GND") {
        let gx = ex, gy = ey;
        if (dx || dy < 0) { addSegment(ex, ey, ex, ey + STUB); gy = ey + STUB; }
        added.push(put("ground", {}, gx, gy, 0));
      } else {
        const rot = dx > 0 ? 0 : dx < 0 ? 2 : dy > 0 ? 1 : 3;
        added.push(put(markOf(net), { name: net }, ex, ey, rot));
      }
    }
    // a moved pin's stub to ground or a connector: outward when nothing is in the way, else another way out,
    // else the symbol sits on the pin itself. A stub that ran into a wire next to the pin joined the two
    // nets the edit was to part.
    function attachClear(c, p, net, added) {
      const pins = pinPoints(), out = outward(c, p);
      for (const [dx, dy] of [out].concat([[1, 0], [-1, 0], [0, 1], [0, -1]].filter(d => (d[0] !== out[0] || d[1] !== out[1]) && (d[0] !== -out[0] || d[1] !== -out[1])))) {
        if (!free(p.x, p.y, dx, dy, STUB, pins)) continue;
        // (ground hangs from the end of a stub that does not run down)
        if (net === "GND" && dy <= 0 && !free(p.x + dx * STUB, p.y + dy * STUB, 0, dy < 0 ? -1 : 1, STUB, pins)) continue;
        attach(p.x, p.y, dx, dy, net, added); return;
      }
      attach(p.x, p.y, 0, 1, net, added, 0);
    }
    let fresh = [];   // the sheet connectors this edit put on the sheet (wired up or taken away after it)
    function put(type, params, x, y, rot, label) {
      const c = makeComp(type, params, x, y, rot);
      if (label !== undefined) c.label = label;
      S.comps.push(c);
      if (type === "offsheet" || type === "netlabel") fresh.push(c);
      return c;
    }

    // ---- the nets by name ----
    function nets() {
      const T = topo(), byName = new Map(), names = ai.netNames();
      names.forEach((n, id) => byName.set(String(n).toUpperCase(), id));
      return { T, names, byName, moved: new Set() };   // moved: the pins (part:pin) the edit has taken off their nets
    }
    // the net a part's pin is on: as before the edit, and none once the edit has moved the pin
    const netOf = (N, c, p) => { const k = c.id + ":" + p.id; return N.moved.has(k) ? undefined : N.T.pinNet.get(k); };
    // the mark that carries a net's name to another place: a net label where the net has net labels on the
    // sheet (they join each other, not a connector), else a sheet connector
    const markOf = net => { const u = String(net).toUpperCase(), on = t => S.comps.some(c => t.includes(c.type) && String(c.params.name || "").toUpperCase() === u); return !on(["offsheet", "rail"]) && on(["netlabel"]) ? "netlabel" : "offsheet"; };
    const hasConnector = u => S.comps.some(c => (c.type === "offsheet" || c.type === "rail") && String(c.params.name || "").toUpperCase() === u);
    // a net the new pins can join by a connector's name: an existing net without one gets a connector at a free pin
    function ensureName(net, N, added, log) {
      const u = String(net).toUpperCase();
      // (ground with no symbol on the sheet, a bare Arduino's GND pin: it gets one, or the new pins would
      // hang on a ground of their own)
      if ((u === "GND" ? S.comps.some(c => c.type === "ground") : hasConnector(u) || markOf(u) === "netlabel") || !N.byName.has(u)) return;
      const id = N.byName.get(u), pins = pinPoints();
      const on = S.comps.filter(c => LIB[c.type] && !["ground", "offsheet", "rail", "netlabel", "frame", "note"].includes(c.type)).flatMap(c => compPins(c).filter(p => netOf(N, c, p) === id).map(p => ({ c, p })));
      // every pin of it moved or deleted: the name is free, for a new net of the added parts
      if (!on.length) { N.byName.delete(u); return; }
      // a free stub from one of its pins: outward first, then the other ways, then longer
      const DIRS = [[1, 0], [-1, 0], [0, -1], [0, 1]];
      for (const along of [false, true]) for (const len of [STUB, 2 * STUB, 3 * STUB]) for (const { c, p } of on) {
        const out = outward(c, p);
        for (const [dx, dy] of [out].concat(DIRS.filter(d => d[0] !== out[0] || d[1] !== out[1]))) {
          if (!free(p.x, p.y, dx, dy, len, pins, along)) continue;
          attach(p.x, p.y, dx, dy, net, added, len); log.push(`net ${net}: a connector of its name at ${ai.refOf(c)} pin ${p.id}`);
          return;
        }
      }
      // no room anywhere: the connector sits on a pin itself (joined all the same)
      const { c, p } = on[0], [dx, dy] = outward(c, p);
      attach(p.x, p.y, dx, dy, net, added, 0); log.push(`net ${net}: a connector of its name on ${ai.refOf(c)} pin ${p.id}`);
    }

    // ---- the edits ----
    function find(ref) { return S.comps.find(k => ai.refOf(k) === String(ref) || k.label === String(ref)); }
    // a deleted part's wires that lead nowhere now go too (and a ground or connector at their end)
    function prune(points) {
      const frontier = [...points];
      while (frontier.length) {
        const k = frontier.pop(), [x, y] = k.split(",").map(Number), pins = pinPoints();
        const at = S.wires.filter(w => key(w.x1, w.y1) === k || key(w.x2, w.y2) === k), here = pins.get(k) || [];
        const ends = here.filter(h => ["ground", "offsheet", "rail", "netlabel"].includes(h.c.type));
        if (at.length === 0 && ends.length && ends.length === here.length) { S.comps = S.comps.filter(c => !ends.some(h => h.c === c)); continue; }
        if (at.length !== 1 || here.length) continue;
        const w = at[0]; if (S.wires.some(o => o !== w && onSeg(o, x, y))) continue;
        S.wires = S.wires.filter(o => o !== w);
        frontier.push(key(w.x1, w.y1) === k ? key(w.x2, w.y2) : key(w.x1, w.y1));
      }
    }
    function remove(c) {
      const pts = compPins(c).map(p => key(p.x, p.y));
      S.comps = S.comps.filter(k => k !== c);
      prune(pts);
    }
    // a pin off its net: the one wire it ends, or the connector sitting on it
    function unhook(c, p) {
      const k = key(p.x, p.y), at = S.wires.filter(w => key(w.x1, w.y1) === k || key(w.x2, w.y2) === k), others = (pinPoints().get(k) || []).filter(h => h.c !== c);
      if (others.some(h => !["ground", "offsheet", "rail", "netlabel"].includes(h.c.type))) return "it touches another part's pin";
      if (at.length > 1) return "wires meet at it";
      if (S.wires.some(w => onSeg(w, p.x, p.y) && key(w.x1, w.y1) !== k && key(w.x2, w.y2) !== k)) return "a wire runs through it";
      others.forEach(h => { S.comps = S.comps.filter(x => x !== h.c); });
      if (at.length) { const w = at[0]; S.wires = S.wires.filter(o => o !== w); prune([key(w.x1, w.y1) === k ? key(w.x2, w.y2) : key(w.x1, w.y1)]); }
      return null;
    }

    // the answer's edits, checked; then made on the sheet: { done: [text], skipped: [text], touched: [id] }
    function make(j) {
      const list = Array.isArray(j && j.edits) ? j.edits : [], done = [], skipped = [], touched = new Set(), log = [];
      fresh = [];
      const N = nets(), order = { delete: 0, set: 1, connect: 2, add: 3 };
      const sorted = list.map((e, i) => ({ e, i })).sort((a, b) => (order[a.e.op] ?? 9) - (order[b.e.op] ?? 9) || a.i - b.i).map(x => x.e);
      const adds = [], moved = new Map();   // moved: the pins the edit put on a net ("part:pin" → its name)
      sorted.forEach(e => {
        const op = String(e.op || "");
        if (op === "set") {
          const f = ai.check({ part: e.part, field: e.field, value: e.value });
          if (f.error) { skipped.push(`${e.part} ${e.field} → ${e.value}: ${f.error}`); return; }
          const c = S.comps.find(x => x.id === f.id), r = A.setValue(c, String(e.field), e.value);
          if (!r.ok) { skipped.push(`${e.part}: ${r.error}`); return; }
          const long = v => /\n/.test(String(v)) || String(v).length > 80;          // a sketch: not twice in the answer
          done.push(`${e.part} ${f.label.toLowerCase()} ${long(f.from) || long(f.to) ? "changed" : `${f.from} → ${f.to}`}`); touched.add(c.id);
        } else if (op === "delete") {
          const c = find(e.part); if (!c || !LIB[c.type]) { skipped.push(`delete ${e.part}: there is no such part`); return; }
          remove(c); done.push(`${e.part} deleted`);
        } else if (op === "connect") {
          const c = find(e.part); if (!c) { skipped.push(`connect ${e.part}: there is no such part`); return; }
          const p = compPins(c).find(q => String(q.id) === String(e.pin)); if (!p) { skipped.push(`${e.part} has no pin ${e.pin} (its pins: ${compPins(c).map(q => q.id).join(" ")})`); return; }
          const net = root.AiDesign.isGnd(e.net) ? "GND" : String(e.net || "").trim();
          if (!net) { skipped.push(`connect ${e.part} pin ${e.pin}: no net`); return; }
          const why = unhook(c, p); if (why) { skipped.push(`${e.part} pin ${e.pin} not moved: ${why}`); return; }
          N.moved.add(c.id + ":" + p.id);
          const added = [];
          ensureName(net, N, added, log);
          attachClear(c, p, net, added);
          moved.set(c.id + ":" + p.id, net);
          done.push(`${e.part} pin ${e.pin} → ${net}`); touched.add(c.id);
        } else if (op === "add") adds.push(e);
        else skipped.push(`an edit the CAD does not know: ${JSON.stringify(e).slice(0, 80)}`);
      });
      if (adds.length) {
        const checked = root.AiDesign.check({ parts: adds.map(e => ({ ref: e.ref, type: e.type, values: e.values, pins: e.pins })) }, { lone: false });
        checked.problems.forEach(p => skipped.push(p));
        const ok = checked.parts.filter(p => Object.keys(p.pins).length);
        // the nets they join: an existing one needs a connector of its name
        const want = new Set(); ok.forEach(p => Object.values(p.pins).forEach(n => want.add(n)));
        const added = [];
        want.forEach(n => ensureName(n, N, added, log));
        if (ok.length) {
          // drawn as a person draws (wires between the new parts); a net that is on the sheet already,
          // or that only one new pin is on, ends in a connector of its name at each pin
          const uses = new Map(); ok.forEach(p => Object.values(p.pins).forEach(n => uses.set(n, (uses.get(n) || 0) + 1)));
          // (a new net a moved pin already waits on, with a connector of its name, is on the sheet too)
          const onSheet = new Set(fresh.map(c => String(c.params.name).toUpperCase()));
          const out = root.AiDesign.layout({ parts: ok, rails: new Map() }, { external: new Set([...want].filter(n => { const u = String(n).toUpperCase(); return u !== "GND" && (N.byName.has(u) || onSheet.has(u) || uses.get(n) < 2); })) });
          const xs = out.comps.map(o => o.x).concat(out.wires.flatMap(w => [w.x1, w.x2])), ys = out.comps.map(o => o.y).concat(out.wires.flatMap(w => [w.y1, w.y2]));
          const [ox, oy] = room(Math.min(...xs) - 60, Math.min(...ys) - 30, Math.max(...xs) + 60, Math.max(...ys) + 30, anchorOf(want, N));
          const labels = new Set(S.comps.map(c => c.label));
          const marks = new Map([...want].map(n => [n, markOf(n)]));
          out.comps.forEach(o => {
            const c = put(o.type === "offsheet" ? marks.get(o.params.name) || o.type : o.type, o.params, o.x + ox, o.y + oy, o.rot, o.label && !labels.has(o.label) ? o.label : undefined);
            c.params = Object.assign({}, LIB[o.type].defaults, o.params);
            if (LIB[o.type] && !["ground", "offsheet", "rail"].includes(o.type)) { touched.add(c.id); Object.entries(ok.find(p => p.ref === o.label).pins).forEach(([k, n]) => moved.set(c.id + ":" + k, n)); done.push(`${c.label || o.label} ${LIB[o.type].name} added: ${Object.entries(ok.find(p => p.ref === o.label).pins).map(([k, n]) => `${k}=${n}`).join(" ")}`); }
          });
          out.wires.forEach(w => addSegment(w.x1 + ox, w.y1 + oy, w.x2 + ox, w.y2 + oy));
        }
      }
      normalizeWires();   // (a pin or a wire's end in the middle of a wire joins it: the nets read below see it)
      tidy(log);
      normalizeWires();
      skipped.push(...misjoined(N, moved));
      return { done, skipped, touched: [...touched], log };
    }

    // the sheet against the netlist the edits ask for: nets that touch and should not, and nets in pieces
    // (sent back to the AI and listed, so a drawing slip never passes for a finished edit)
    function misjoined(N, moved) {
      S.topo = null;
      const T = topo(), want = new Map(), is = new Map(), out = [];
      const idOf = new Map(); N.names.forEach((n, id) => { const u = String(n).toUpperCase(); if (!idOf.has(u)) idOf.set(u, id); });
      const label = u => (typeof u === "number" ? String(N.names.get(u) || "with no name") : u);
      S.comps.forEach(c => {
        if (!LIB[c.type] || DOC.has(c.type)) return;
        compPins(c).forEach(p => {
          const k = c.id + ":" + p.id, now = T.pinNet.get(k), n = moved.get(k), old = N.T.pinNet.get(k);
          if (now === undefined || (n === undefined && old === undefined)) return;
          const u = n === undefined ? old : idOf.get(String(n).toUpperCase()) ?? String(n), at = `${ai.refOf(c)} pin ${p.id}`;
          if (!want.has(u)) want.set(u, new Map());
          if (!want.get(u).has(now)) want.get(u).set(now, at);
          if (!is.has(now)) is.set(now, new Map());
          if (!is.get(now).has(u)) is.get(now).set(u, at);
        });
      });
      is.forEach(us => { if (us.size > 1) out.push(`the nets ${[...us.keys()].map(label).join(" and ")} touch on the sheet (at ${[...us.values()].join(" and ")}) and should be apart`); });
      want.forEach((at, u) => { if (at.size > 1) out.push(`the net ${label(u)} is in ${at.size} pieces on the sheet (at ${[...at.values()].join(", ")})`); });
      return out;
    }

    // ---- where the new parts go, and wires instead of connectors ----
    // the middle of what the new parts join: the pins on the sheet on those nets, and the connectors
    // of their names this edit put down (a pin moved to a new net); null when they join nothing there
    function anchorOf(nets, N) {
      const pts = [];
      nets.forEach(net => {
        const u = String(net).toUpperCase(); if (u === "GND") return;
        const id = N.byName.get(u);
        if (id !== undefined) S.comps.forEach(c => { if (!LIB[c.type] || DOC.has(c.type)) return; compPins(c).forEach(p => { if (netOf(N, c, p) === id) pts.push([p.x, p.y]); }); });
        fresh.forEach(c => { if (String(c.params.name).toUpperCase() === u) pts.push([c.x, c.y]); });
      });
      if (!pts.length) return null;
      return { x: pts.reduce((a, q) => a + q[0], 0) / pts.length, y: pts.reduce((a, q) => a + q[1], 0) / pts.length };
    }
    const DOC = new Set(["ground", "offsheet", "rail", "netlabel", "frame", "note", "bus"]);
    // which pins share a net: "part:pin" → a key of its net (the parts' pins only), to check that a wire
    // put in place of two connectors joins nothing else
    function partition() {
      S.topo = null;
      const T = topo(), first = new Map(), out = new Map();
      S.comps.forEach(c => { if (!LIB[c.type] || DOC.has(c.type)) return; compPins(c).forEach(p => { const n = T.pinNet.get(c.id + ":" + p.id); if (n === undefined) return; const k = c.id + ":" + p.id; if (!first.has(n)) first.set(n, k); out.set(k, first.get(n)); }); });
      return out;
    }
    const same = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
    // a wire's way from a connector's pin to another point of its net: level and upright legs (an L, or
    // a short step out of the pin first), clear of parts, pins and other wires
    function wayTo(c, from, out, to, pins) {
      const legs = [[from, [to[0], from[1]], to], [from, [from[0], to[1]], to]];
      const st = [from[0] + out[0] * 20, from[1] + out[1] * 20];
      legs.push([from, st, [to[0], st[1]], to], [from, st, [st[0], to[1]], to]);
      const boxes = S.comps.filter(k => LIB[k.type] && !DOC.has(k.type)).map(k => compBBox(k));
      // (and off the parts' names and values)
      const texts = S.comps.filter(k => k.label && LIB[k.type] && !DOC.has(k.type)).map(k => { const t = root.SchLayout.shape({ type: k.type, params: k.params, ref: k.label }, k.rot, k.params.flip === "yes").text; return t && { x1: k.x + t[0], y1: k.y + t[1], x2: k.x + t[2], y2: k.y + t[3] }; }).filter(Boolean);
      boxes.push(...texts);
      // (nor over or right along a ground: a wire under a ground's bars reads as joined to it)
      S.comps.filter(k => k.type === "ground").forEach(k => { const b = compBBox(k); boxes.push({ x1: b.x1 - 5, y1: b.y1 - 5, x2: b.x2 + 5, y2: b.y2 + 5 }); });
      const blocked = (x, y) => pins.has(key(x, y)) || S.wires.some(w => onSeg(w, x, y)) || boxes.some(b => x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2);
      for (const path of legs) {
        const pts = path.filter((q, i) => i === 0 || q[0] !== path[i - 1][0] || q[1] !== path[i - 1][1]);
        let ok = pts.length >= 2;
        for (let i = 1; ok && i < pts.length; i++) {
          const [x1, y1] = pts[i - 1], [x2, y2] = pts[i], n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) / 10, sx = Math.sign(x2 - x1) * 10, sy = Math.sign(y2 - y1) * 10;
          if (x1 !== x2 && y1 !== y2) { ok = false; break; }
          for (let t = 1; t <= n && ok; t++) { const x = x1 + sx * t, y = y1 + sy * t; if (!(i === pts.length - 1 && t === n) && blocked(x, y)) ok = false; }
        }
        if (ok) return pts;
      }
      return null;
    }
    // each connector this edit put down: a wire to the nearest other point of its net instead, when a
    // clean short one fits and joins nothing else; then a connector whose name no other part on the sheet
    // has (its partner is wired now) goes, with its stub
    function tidy(log) {
      const before = partition();
      let wired = 0;
      fresh.slice().forEach(c => {
        if (!S.comps.includes(c)) return;
        const pins = pinPoints(), here = key(c.x, c.y);
        // the connector's stub: the wire from a part's pin to it (none when it sits on the pin)
        const stub = S.wires.find(w => key(w.x1, w.y1) === here || key(w.x2, w.y2) === here);
        const from = stub ? (key(stub.x1, stub.y1) === here ? [stub.x2, stub.y2] : [stub.x1, stub.y1]) : [c.x, c.y];
        const own = (pins.get(key(from[0], from[1])) || []).find(h => h.c !== c && !DOC.has(h.c.type));
        if (!own) return;
        const out = outward(own.c, own.p);
        // the other points of its net: pins of parts on it and the ends of its wires
        S.topo = null;
        const T = topo(), net = T.pinNet.get(own.c.id + ":" + own.p.id);
        const targets = [];
        S.comps.forEach(k => { if (!LIB[k.type] || DOC.has(k.type) || k === own.c) return; compPins(k).forEach(p => { if (T.pinNet.get(k.id + ":" + p.id) === net) targets.push([p.x, p.y]); }); });
        S.wires.forEach(w => { if (w === stub || T.wireNet.get(w.id) !== net) return; targets.push([w.x1, w.y1], [w.x2, w.y2]); });
        targets.sort((a, b) => (Math.abs(a[0] - from[0]) + Math.abs(a[1] - from[1])) - (Math.abs(b[0] - from[0]) + Math.abs(b[1] - from[1])));
        const saved = { comps: S.comps.slice(), wires: S.wires.slice() };
        // (its partner was wired to it meanwhile: the connector alone goes, a second wire would close a loop)
        S.comps = saved.comps.filter(k => k !== c); S.wires = saved.wires.filter(w => w !== stub); S.topo = null;
        if (same(before, partition())) return;
        S.comps = saved.comps.slice(); S.wires = saved.wires.slice();
        for (const to of targets.slice(0, 12)) {
          if (Math.abs(to[0] - from[0]) + Math.abs(to[1] - from[1]) > 400 || (to[0] === from[0] && to[1] === from[1])) continue;
          // the connector and its stub off the sheet while the way is looked for
          S.comps = saved.comps.filter(k => k !== c); S.wires = saved.wires.filter(w => w !== stub);
          const way = wayTo(c, from, out, to, pinPoints());
          if (way) {
            for (let i = 1; i < way.length; i++) addSegment(way[i - 1][0], way[i - 1][1], way[i][0], way[i][1]);
            if (same(before, partition())) { wired++; return; }
          }
          S.comps = saved.comps.slice(); S.wires = saved.wires.slice();
        }
        S.comps = saved.comps; S.wires = saved.wires;
      });
      // connectors left without a partner of their name (a net label of the same name is none: it joins labels only)
      const names = new Map();
      const nameKey = k => (k.type === "netlabel" ? "label " : "") + String(k.params.name).toUpperCase();
      S.comps.forEach(k => { if (["offsheet", "rail", "netlabel"].includes(k.type) && k.params.name) { const u = nameKey(k); names.set(u, (names.get(u) || 0) + 1); } });
      fresh.forEach(c => { if (S.comps.includes(c) && names.get(nameKey(c)) === 1) { const b = partition(); const saved = { comps: S.comps.slice(), wires: S.wires.slice() }; remove(c); if (!same(b, partition())) { S.comps = saved.comps; S.wires = saved.wires; } } });
      S.topo = null;
      if (wired) log.push(`${wired} connection${wired === 1 ? "" : "s"} wired straight to ${wired === 1 ? "its" : "their"} net instead of a sheet connector`);
    }

    // where the new parts go: the first empty place on the sheet's frame (clear of the parts, the wires and
    // the title block), scanning from the top left; else to the right of the drawing, level with its top.
    // (x1, y1, x2, y2): the block as laid out, with room for the connectors' names; returns the shift
    function room(x1, y1, x2, y2, anchor) {
      const snap = v => Math.round(v / 10) * 10, w = x2 - x1, h = y2 - y1, range = (a, b) => { const o = []; for (let v = a; v <= b; v += 20) o.push(v); return o; };
      const boxes = S.comps.filter(c => c.type !== "frame" && LIB[c.type]).map(c => compBBox(c))
        .concat(S.wires.map(q => ({ x1: Math.min(q.x1, q.x2), y1: Math.min(q.y1, q.y2), x2: Math.max(q.x1, q.x2), y2: Math.max(q.y1, q.y2) })));
      const f = S.comps.find(c => c.type === "frame");
      if (f) {
        const g = root.CadLib.sheetGeom(f);
        boxes.push({ x1: f.x + g.tb.x1, y1: f.y + g.tb.y1, x2: f.x + g.tb.x2, y2: f.y + g.tb.y2 });
        const ax1 = f.x + g.fx1 + 20, ay1 = f.y + g.fy1 + 20, ax2 = f.x + g.fx2 - 20, ay2 = f.y + g.fy2 - 20;
        const hit = (bx, by) => boxes.some(b => b.x1 - 10 < bx + w && b.x2 + 10 > bx && b.y1 - 10 < by + h && b.y2 + 10 > by);
        if (anchor) {
          // the free place nearest to what the new parts join, ring by ring outward
          const cx = snap(anchor.x - w / 2), cy = snap(anchor.y - h / 2);
          for (let r = 0; r <= 3000; r += 20) {
            let best = null, bd = Infinity;
            for (let dx = -r; dx <= r; dx += 20) for (const dy of (Math.abs(dx) === r ? range(-r, r) : [-r, r])) {
              const bx = cx + dx, by = cy + dy;
              if (bx < ax1 || by < ay1 || bx + w > ax2 || by + h > ay2 || hit(bx, by)) continue;
              const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = [bx, by]; }
            }
            if (best) return [snap(best[0] - x1), snap(best[1] - y1)];
          }
        }
        for (let by = snap(ay1); by + h <= ay2; by += 20) for (let bx = snap(ax1); bx + w <= ax2; bx += 20) if (!hit(bx, by)) return [snap(bx - x1), snap(by - y1)];
      }
      const bb = boxes.reduce((b, q) => ({ x2: Math.max(b.x2, q.x2), y1: Math.min(b.y1, q.y1) }), { x2: -Infinity, y1: Infinity });
      return isFinite(bb.x2) ? [snap(bb.x2 + GAP - x1), snap(bb.y1 - y1)] : [0, 0];
    }

    // what comes out, before and after: the speakers' power and the oscilloscopes' channel 2, so an edit that
    // silences the circuit (a pot wired backwards) shows in the answer, where the Checks see nothing wrong
    // (channel 1 where a scope has only that one connected)
    const outputs = () => {
      const all = new Map(measurements().map(m => [m.label, m]));
      return new Map([...all].filter(([l]) => / (output|CH2 AC)$/.test(l) || (/ CH1 AC$/.test(l) && !all.has(l.replace("CH1", "CH2")))));
    };
    function outputChange(a, b) {
      const f = m => root.CadLib.fmtEng(m.v, m.unit, 3), out = [];
      a.forEach((m, label) => { const n = b.get(label); if (n && Math.abs(n.v - m.v) > 0.02 * Math.max(Math.abs(m.v), Math.abs(n.v))) out.push(`${label} ${f(m)} → ${f(n)}`); });
      return out;
    }

    // the outputs that had a signal before the edit and have next to none after it
    function silenced(a, b) {
      const f = m => root.CadLib.fmtEng(m.v, m.unit, 3), out = [];
      a.forEach((m, label) => { const n = b.get(label); if (Math.abs(m.v) > 1e-4 && (!n || Math.abs(n.v) < (m.unit === "W" ? 1e-4 : 0.01) * Math.abs(m.v))) out.push(`${label} ${f(m)} → ${n ? f(n) : "nothing"}`); });
      return out;
    }
    const ROUNDS = 2;                                             // how often an edit goes back to be corrected

    // a problem without its readings ("R5 dissipates 1.2 W"), so one whose figure moved is not listed as new
    const kindOf = i => String(i).replace(/(?<![A-Za-z'\d.])\d+(\.\d+)?/g, "#");

    // opts.asked: the assistant was asked for the change in the AI tab (the question is in the log already)
    async function run(text, opts) {
      opts = opts || {};
      text = String(text || "").trim();
      if (!text || E.busy || !ai) return;
      ai.show();
      if (!S.comps.some(c => LIB[c.type] && c.type !== "frame" && c.type !== "note")) { ai.add({ kind: "note", text: "The sheet is empty: Design from a description draws a new circuit." }); ai.render(); return; }
      if (!(root.AiClient && root.AiClient.ready(root.AiClient.load()))) { ai.add({ kind: "note", text: "Edit by command needs an AI key: add one in AI settings…" }); ai.render(); setStatus("warn", "Edit by command needs an AI key"); return; }
      E.busy = true;
      if (!opts.asked) ai.add({ kind: "user", text: `Edit: ${text}`, prompt: `Edit: ${text}` });
      try {
        const before = circuitIssues(), outBefore = outputs(), known = new Set(before.map(kindOf));
        const msgs = [{ role: "user", text: `The circuit on the sheet now:\n${ai.describe(true)}\n\nThe change: ${text}` }];
        const ask = async what => {
          const { text: answer } = await ai.converse({ system: system(), messages: msgs, maxTokens: 16000, what, live: true,
            next: "Go by these readings: run more if you need to, or answer with the JSON of edits.", cut: "Answer with the JSON of edits, from what you have." });
          msgs.push({ role: "assistant", text: answer });
          const j = root.AiClient.extractJson(answer);
          if (!j || !Array.isArray(j.edits)) throw new Error("The answer has no list of edits.");
          return j;
        };
        // the edits on the sheet, simulated: what is wrong now that was not before
        const apply = async j => {
          const r = make(j);
          if (!r.done.length) return { r };
          commit(); render();
          selectParts(r.touched);
          if (!S.sim.live) runSim("live");
          await whenSimulated();
          const after = circuitIssues(), now = outputs();
          return { r, after, added: after.filter(i => !known.has(kindOf(i))), outs: outputChange(outBefore, now), dead: silenced(outBefore, now), at: S.hIndex, snap: S.history[S.hIndex] };
        };
        const j = await ask("Edit");
        let cur = await apply(j);
        const r = cur.r;
        if (!r.done.length) { ai.add({ kind: "answer", text: `${j.summary || ""}\n\nNothing was changed: ${r.skipped.join("; ") || "no edits"}.` }); setStatus("warn", "Edit: nothing changed"); return; }

        // an edit that adds problems, silences the output or could not all be made goes back to the AI with
        // what the CAD measured, for more edits; the best state is kept, all of it one undo step
        const bad = q => q.added.length + q.dead.length + q.r.skipped.length;
        const all = { done: r.done.slice(), log: r.log.slice(), touched: new Set(r.touched) }, notes = [];
        const keep = q => Object.assign({}, q, { done: all.done.length, log: all.log.length });
        let best = keep(cur), round = 0;
        let test = j.test === true && !!ai.tools();
        const most = ROUNDS + (test ? 1 : 0);
        while ((bad(cur) || test) && round < most) {
          round++;
          const what = [cur.added.length ? `${cur.added.length} new problem${cur.added.length === 1 ? "" : "s"} in the Checks` : "", cur.dead.length ? "no signal at the output any more" : "", cur.r.skipped.length ? `${cur.r.skipped.length} edit${cur.r.skipped.length === 1 ? "" : "s"} left out` : ""].filter(Boolean).join(", ");
          ai.add({ kind: "note", text: what ? `Correction ${round}: ${what}, sent back to the AI.` : "The edit is made. The AI now measures the result with the instruments." });
          msgs.push({ role: "user", text: `The CAD made your edits${cur.r.skipped.length ? ", except some," : ""} and simulated the circuit.\n`
            + (cur.r.skipped.length ? `\nLeft out, with the reason:\n${cur.r.skipped.map(t => "- " + t).join("\n")}\n` : "")
            + (cur.added.length ? `\nProblems the Checks list now that they did not before the change:\n${cur.added.map(t => "- " + t).join("\n")}\n` : "")
            + (cur.dead.length ? `\nThe output is gone: ${cur.dead.join("; ")}.\n` : "")
            + `\nThe circuit on the sheet now:\n${ai.describe(true)}\n\n` + (what
              ? "Put this right with more edits to the circuit as it is now, in the same JSON; keep the change asked for and touch nothing else. If what is listed is what the change is meant to do, or no edit can put it right, answer with an empty list of edits and say why in the summary."
              : "Now measure with the instruments whether the change does what was asked. If a reading is not right, answer with more edits to the circuit as it is now, in the same JSON (test true to measure again). If it is, answer with an empty list of edits and the measured figures in the summary; name what still falls short, if anything does.") });
          let c = null;
          try { c = await ask(what ? `Edit · correction ${round}` : "Edit · test"); } catch (e) { notes.push(!what ? "The test was not finished: the edit stays as it is." : e.quiet ? "The correction was stopped: the edit is as the AI first made it." : `The correction failed (${e.message}).`); break; }
          test = c.test === true && !!ai.tools();
          if (!c.edits.length) { if (c.summary) notes.push(c.summary); break; }
          // the sheet changed by hand meanwhile: it is the user's now
          if (S.hIndex !== cur.at || S.history[S.hIndex] !== cur.snap) { notes.push("The circuit was changed while the AI worked on a correction, so the correction was left out."); break; }
          // (made over the edit before it: one step in the undo history for the whole of it)
          const at = S.hIndex; S.hIndex = at - 1;
          const next = await apply(c);
          if (!next.r.done.length) { S.hIndex = at; notes.push(`A correction could not be made: ${next.r.skipped.join("; ") || "no edits"}.`); break; }
          cur = next;
          all.done.push(...cur.r.done); all.log.push(...cur.r.log); cur.r.touched.forEach(t => all.touched.add(t));
          if (bad(cur) <= bad(best)) { best = keep(cur); if (c.summary) notes.push(`**Correction ${round}:** ${c.summary}`); }
        }
        if (best.snap !== cur.snap) {
          // a correction that made it worse: the better state goes back on the sheet
          S.history[S.hIndex] = best.snap; restore(best.snap);
          if (!S.sim.live) runSim("live");
          await whenSimulated();
          notes.push("The last correction came out worse, so the better version is back on the sheet.");
        }
        const done = all.done.slice(0, best.done), log = all.log.slice(0, best.log), skipped = best.r.skipped, after = best.after, added = best.added, outs = best.outs;
        if (round) selectParts([...all.touched].filter(id => S.comps.some(c => c.id === id)));
        ai.add({ kind: "answer", text: `${j.summary || ""}${notes.length ? "\n\n" + notes.join("\n\n") : ""}\n\n**Changed** (selected on the sheet):\n${done.map(t => "- " + t).join("\n")}`
          + (skipped.length ? `\n\n**Left out:**\n${skipped.map(t => "- " + t).join("\n")}` : "")
          + (log.length ? `\n\n${log.map(t => "- " + t).join("\n")}` : "")
          + `\n\nSimulated: the Checks list ${after.length} problem${after.length === 1 ? "" : "s"} (${before.length} before)${added.length ? ". New since the edit:\n" + added.slice(0, 8).map(i => "- " + i).join("\n") + "\n\n" : ". "}${outs.length ? "At the output: " + outs.join("; ") + ". " : ""}Ctrl+Z takes the whole edit back.` });
        setStatus(skipped.length || added.length ? "warn" : "ok", `Edit: ${done.length} change${done.length === 1 ? "" : "s"} made${skipped.length ? `, ${skipped.length} left out` : ""}. Ctrl+Z takes it back.`);
      } catch (e) { ai.fail(e); }
      finally { E.busy = false; ai.render(); }
    }

    const EXAMPLES = ["Replace the 12AX7s with 12AT7s and re-bias them", "Add a 1 kΩ grid stopper in front of each output tube's grid", "Bypass the first stage's cathode resistor with 22 µF", "Lower the gain of the input stage by about 6 dB"];
    function open() {
      const m = $("edit-modal"); if (!m) return;
      m.hidden = false;
      $("edit-chips").innerHTML = EXAMPLES.map(t => `<button class="btn ai-chip" type="button">${A.esc(t)}</button>`).join("");
      setTimeout(() => $("edit-text").focus(), 0);
    }
    function go() {
      const t = $("edit-text").value; if (!t.trim()) { $("edit-text").focus(); return; }
      $("edit-modal").hidden = true;
      run(t);
    }
    function init(aiApi) {
      ai = aiApi;
      if (ai.setEditor) ai.setEditor((text, o) => run(text, o));
      const bind = (id, fn) => { const el = $(id); if (el) el.addEventListener("click", fn); };
      bind("menu-ai-edit", open); bind("btn-ai-edit", open);
      bind("btn-edit-go", go); bind("btn-edit-cancel", () => { $("edit-modal").hidden = true; });
      const chips = $("edit-chips"); if (chips) chips.addEventListener("click", e => { const b = e.target.closest(".ai-chip"); if (b) { $("edit-text").value = b.textContent; $("edit-text").focus(); } });
      const m = $("edit-modal"); if (m) m.addEventListener("keydown", e => { if (e.key === "Escape") m.hidden = true; else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); });
    }
    return { init, open, run, make };
  }
  root.CadEdit = CadEdit;
})(window);
