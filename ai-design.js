/* The design assistant's drawing (no DOM, Node-testable): a circuit the model describes as a
   netlist (parts with values, the net each pin is on, the block each part belongs to) turned
   into a schematic the CAD can simulate, drawn as a person draws one (sch-layout.js): parts in
   signal order joined by real wires, supplies as rail symbols, one ground line, labels only
   where a wire would run far. */
(function (root) {
  "use strict";
  const L = () => root.CadLib;
  const GRID = 10;
  const isGnd = n => /^(gnd|ground|0|0v|com)$/i.test(String(n).trim());

  // design: { parts: [{ ref, type, values: { key: value }, pins: { pinId: net } }], rails?: { net: volts } }
  // → { parts: [{ ref, type, params, pins: { id: net } }], rails: Map(net → volts), problems: [text] }
  // (a net's name that would be a part's designation)
  const PARTLIKE = /^(A|B|BR|BT|C|D|DS|DA|DD|E|F|FU|G|HG|HL|IC|J|K|L|LED|LS|M|Q|R|RT|RV|S|SA|SW|T|U|V|VD|VL|VS|VT|W|X|Y|Z)\d+$/i;
  // opts.lone === false: a net with one pin is fine (parts added to a drawing join nets on the sheet)
  function check(design, opts) {
    const LIB = L().LIB, problems = [], parts = [], rails = new Map(), A = root.AiCircuit;
    const list = Array.isArray(design && design.parts) ? design.parts : [];
    const refs = new Set();
    list.forEach((p, k) => {
      const type = String(p.type || "").trim(), ref = String(p.ref || p.label || `X${k + 1}`).trim();
      const def = LIB[type];
      if (!def || type === "frame" || type === "note") { problems.push(`${ref}: no part type "${type}" in the library`); return; }
      const pins = Object.assign({}, p.pins || {});
      // a supply rail: a source named after its net, drawn wherever the net is used
      if (type === "rail" || type === "offsheet" || type === "ground") {
        const net = String(Object.values(pins)[0] || (p.values && p.values.name) || "").trim();
        if (type === "rail") { const v = L().parseEng(String((p.values || {}).v)); if (net && isFinite(v)) rails.set(net, v); else problems.push(`${ref}: a power rail needs a net and a voltage`); }
        return;
      }
      if (refs.has(ref)) { problems.push(`${ref} is used twice: the second one is left out`); return; }
      refs.add(ref);
      const c = { type, params: Object.assign({}, def.defaults, def.newDefaults || {}) };
      if (type === "tube") c.params.connection = "triode";
      if ((p.values || {}).connection !== undefined) c.params.connection = String(p.values.connection) === "pentode" ? "pentode" : "triode";
      // in passes, for a value that is there only with a kind or a model named after it
      let left = Object.entries(p.values || {}).filter(([key]) => key !== "connection"), errs = new Map();
      for (let n = left.length + 1; left.length && n > left.length;) {
        n = left.length; errs = new Map();
        left = left.filter(([key, val]) => { const r = A.setValue(c, key, val); if (!r.ok) errs.set(key, r.error); return !r.ok; });
      }
      // (a value of the part that its kind does not use, a toroid's catalogue Q, changes nothing)
      const unused = key => (def.fields || []).some(f => f.key === key) && !A.fields(c).some(f => f.key === key);
      left.forEach(([key]) => { if (!unused(key)) problems.push(`${ref}: ${errs.get(key)}`); });
      // a pentode's own connection follows its tube unless the model asked for triode
      if (type === "tube" && (p.values || {}).connection === undefined) c.params.connection = L().tubeKind(L().tubeByName(c.params.tube)) === "pentode" ? "pentode" : "triode";
      const ids = (typeof def.pins === "function" ? def.pins(c) : def.pins).map(q => q.id);
      // a pentode's control grid is G1, a triode's G: either name is taken for the other
      if (type === "tube" && ids.includes("G1") && pins.G !== undefined && pins.G1 === undefined) { pins.G1 = pins.G; delete pins.G; }
      if (type === "tube" && ids.includes("G") && pins.G1 !== undefined && pins.G === undefined) { pins.G = pins.G1; delete pins.G1; }
      const nc = new Set();
      Object.keys(pins).forEach(id => { if (!ids.includes(id)) { problems.push(`${ref} has no pin ${id} (its pins: ${ids.join(" ")})`); delete pins[id]; } });
      // a pin left unused on purpose (a transformer's centre tap, a spare contact): "NC", not drawn
      ids.forEach(id => { if (/^(nc|n\/c|none|unused|-)$/i.test(String(pins[id] === undefined || pins[id] === null ? "" : pins[id]).trim())) { delete pins[id]; nc.add(id); } });
      ids.forEach(id => { if (nc.has(id)) return; if (pins[id] === undefined || pins[id] === null || String(pins[id]).trim() === "") { if (!(type === "opamp" && (id === "1" || id === "8")) && type !== "scope" && type !== "mcu") problems.push(`${ref} pin ${id} is not connected`); delete pins[id]; } else pins[id] = isGnd(pins[id]) ? "GND" : String(pins[id]).trim(); });
      // the pins left open on purpose are marked so, as the CAD marks them (an X, and the Checks pass them)
      if (nc.size) c.params.nc = [...nc].join(",");
      parts.push(Object.assign({ ref, type, params: c.params, pins }, p.block ? { block: String(p.block).slice(0, 40) } : {}));
    });
    Object.entries((design && design.rails) || {}).forEach(([net, v]) => { const x = L().parseEng(String(v)); if (isFinite(x)) rails.set(String(net), x); });
    // a net named like a part ("D4", "R1") reads in the drawing as a part that is missing: it takes
    // the name of a pin it is on ("V3-G1"), a valve's, a transistor's or a chip's before others
    // (not when parts are added to a drawing: their nets are the drawing's)
    if (!opts || opts.lone !== false) {
      const all = new Set(parts.flatMap(p => Object.values(p.pins))), to = new Map();
      const plain = p => /^(resistor|capacitor|electrolytic|inductor|pot|siggen|scope|ground|speaker)$/.test(p.type);
      parts.slice().sort((a, b) => plain(a) - plain(b)).forEach(p => Object.entries(p.pins).forEach(([id, net]) => {
        if (to.has(net) || rails.has(net) || !PARTLIKE.test(net)) return;
        const n = `${p.ref}-${id}`; if (all.has(n)) return;
        all.add(n); to.set(net, n);
      }));
      parts.forEach(p => Object.keys(p.pins).forEach(id => { if (to.has(p.pins[id])) p.pins[id] = to.get(p.pins[id]); }));
    }
    // a net only one pin is on joins nothing: a misspelt net name, or a pin meant to be left open (NC)
    const on = new Map();
    parts.forEach(p => Object.entries(p.pins).forEach(([id, net]) => { if (!on.has(net)) on.set(net, []); on.get(net).push(`${p.ref} pin ${id}`); }));
    if (!opts || opts.lone !== false) on.forEach((list, net) => { if (list.length === 1 && net !== "GND" && !rails.has(net)) problems.push(`net ${net} is only on ${list[0]}, so it joins nothing: put the pin on the net it belongs to, or "NC" if it is left open on purpose`); });
    return { parts, rails, problems };
  }

  // the schematic: { comps: [{ type, params, x, y, rot, label }], wires: [{ x1, y1, x2, y2 }], frame: { size, orient } }
  // drawn the way a person draws one (sch-layout.js): parts in signal order joined by wires,
  // ground and supplies as symbols, labels only for long connections; opts.prev: the places of
  // a drawing in progress (the parts drawn so far stay where they are); opts.external: nets already
  // on the sheet (parts added to a drawing), each pin on one ends in a sheet connector of its name
  function layout(checked, opts) {
    opts = opts || {};
    const out = root.SchLayout.draw(checked, { prev: opts.prev, effort: opts.effort, external: opts.external, library: opts.library, learned: opts.learned });
    // (out.places: where each part went, for the next drawing of a design in progress)
    // the extent: parts, their text and the wires
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const grow = (a, b, c, d) => { x1 = Math.min(x1, a); y1 = Math.min(y1, b); x2 = Math.max(x2, c); y2 = Math.max(y2, d); };
    out.comps.forEach(c => {
      const def = L().LIB[c.type];
      if (c.type === "netlabel") { const b = L().netEnd(c.params.name, c.rot).box; grow(c.x + b[0], c.y + Math.min(b[1], -16), c.x + b[2], c.y + b[3]); return; }
      if (c.type === "rail") { grow(c.x - 40, c.y - 50, c.x + 40, c.y + 50); return; }
      const s = root.SchLayout.shape({ type: c.type, params: c.params, ref: c.label || "" }, c.rot, c.params.flip === "yes");
      grow(c.x + s.box[0], c.y + s.box[1], c.x + s.box[2], c.y + s.box[3]);
      if (s.text) grow(c.x + s.text[0], c.y + s.text[1], c.x + s.text[2], c.y + s.text[3]);
      if (c.type === "scope") grow(c.x - 90, c.y - 70, c.x + 80, c.y + 50);
      void def;
    });
    out.wires.forEach(w => grow(Math.min(w.x1, w.x2), Math.min(w.y1, w.y2), Math.max(w.x1, w.x2), Math.max(w.y1, w.y2)));
    if (!isFinite(x1)) { x1 = y1 = 0; x2 = y2 = 100; }
    const W = x2 - x1, H = y2 - y1;
    // the sheet: the smallest frame the drawing fits in, landscape, above the title block
    const g = L().sheetGeom, sizes = ["A3", "A2", "A1", "A0"];
    let size = sizes[sizes.length - 1], geo = null;
    for (const s of sizes) { const G = g({ params: { size: s, orient: "landscape" } }); if (W + 80 <= G.fx2 - G.fx1 && H + 80 <= G.tb.y1 - G.fy1) { size = s; geo = G; break; } }
    geo = geo || g({ params: { size, orient: "landscape" } });
    const snap = v => Math.round(v / GRID) * GRID;
    // centred across the sheet, near its top
    const dx = snap(geo.fx1 + Math.max(40, (geo.fx2 - geo.fx1 - W) / 2) - x1), dy = snap(geo.fy1 + Math.max(40, Math.min(120, (geo.tb.y1 - geo.fy1 - H) / 2)) - y1);
    out.comps.forEach(c => { c.x += dx; c.y += dy; });
    out.wires.forEach(w => { w.x1 += dx; w.x2 += dx; w.y1 += dy; w.y2 += dy; });
    out.frame = { size, orient: "landscape", title: String(opts.title || "").slice(0, 80) };
    return out;
  }

  // the prompt's rules for a design, with the library: what the model must answer
  function rules() {
    return "Answer with JSON only, no prose around it:\n"
      + '{"title": "short title", "rails": {"B+": 300}, '
      + '"parts": [{"ref": "R1", "type": "resistor", "block": "Input stage", "values": {"r": "100k", "w": "0.5"}, "pins": {"1": "IN", "2": "GND"}}], '
      + '"targets": {"power_w": 4, "thd_pct": 5, "gain_db": 30, "osc_hz": 1000000, "osc_net": "ANT", "am_pct": 50, "harmonics_db": 30}, '
      + '"summary": "what you designed and the key numbers you expect (B+, bias, gain, power)"}\n'
      + "Rules:\n"
      + "- targets: only what the request asks for in numbers: power_w (the output power into the load, at thd_pct % THD; 5 when no THD is named) and gain_db (from the generator to the output). The CAD measures them with a power sweep and sends a miss back. Leave targets out when none of them applies.\n"
      + "- targets for a circuit that makes its own signal (an oscillator, a timer, a multivibrator, a radio transmitter, a tone or function generator): ALWAYS give osc_hz, the frequency it is to run at (yours when the request names none), and osc_net, the net its signal comes out on. The CAD runs it over time and tells you whether it starts, at what frequency and level: the steady-state simulation and the Checks leave an oscillator at rest and do not show it. "
      + "Add am_pct when an audio signal modulates its amplitude (the depth you aim at with the generator's level), and harmonics_db for a radio transmitter's antenna (how far below the carrier every harmonic is to be: 30 or more, which takes a low-pass filter at the output, not a tank alone). A sketch's outputs (a microcontroller) are no osc_net.\n"
      + "- Keep the keys in this order (title, rails, parts, targets, summary) and the parts in signal order, input first: the CAD draws each part on the sheet as soon as it arrives.\n"
      + "- type is one of the library's part types below; values use only that type's value keys, with SI prefixes (100k, 47u, 2.2M) or one of the listed options; a tube's values are {\"tube\": \"EL84\"} plus \"connection\": \"triode\" for a pentode wired as a triode.\n"
      + "- pins maps EVERY pin id of the part to a net name (a microcontroller board: only the pins it uses). Pins on the same net are connected. GND is ground. A pin left unused on purpose (a transformer's centre tap, a spare relay contact) is \"NC\": it is drawn unconnected. Use short net names that say what the net is (IN, G1, A1, K1, OUT, FB, B+, B2): a net between parts far apart on the drawing (a feedback loop, a probe) is shown as two labels with its name.\n"
      + "- Name a net after what it carries (\"GRID_TOP\", \"BIAS_FEED\", \"FEEDBACK\"), never like a part (\"D4\", \"R1\", \"K2\"): the names of long connections are written in the drawing.\n"
      + "- block names the functional block a part belongs to (\"Input stage\", \"Driver\", \"Phase splitter\", \"Output stage\", \"Power supply\"). List the parts block by block, in signal order. The CAD draws it as a person would: the blocks left to right, each stage in a column (the load above the tube or transistor, the cathode or emitter parts below it), joined by wires, supplies as rail symbols on top and one ground line along the bottom. Do not add net labels, rails or ground symbols as parts.\n"
      + "- A DC supply is a net listed in rails with its voltage (an ideal source to ground, e.g. \"B+\": 300); use rails for every supply voltage instead of drawing a mains supply unless a supply is asked for.\n"
      + "- Put a signal generator (siggen) at the input of an amplifier, filter or other circuit that takes a signal, with its + pin on the input net and - on GND, at a realistic level (amp is the peak in volts), and the load at the output (a speaker for a power amplifier, an antenna for a radio transmitter or receiver, a resistor or the next stage's grid resistor for a preamp). Add an oscilloscope (scope, pins CH1 CH2 COM) with CH1 on the input, CH2 on the output and COM on GND. A circuit that makes its own signal or switches things (a timer, an oscillator, a supply, a controller) gets no generator; the scope then watches its output.\n"
      + "- A microcontroller board (mcu) runs the Arduino sketch in its code value: write the whole sketch (setup and loop, the pins it uses) for what the circuit must do.\n"
      + "- One tube part is one tube section: a 12AX7 with both triodes used is two parts (refs V1.1 and V1.2). Heaters are not drawn.\n"
      + "- Every tube and transistor must stay within its ratings; use parts from the library only (the tube list below).\n"
      + "- Prefer proven textbook topologies and standard values (E12/E24).";
  }

  // a design while it is being written: the title, the rails and the parts complete so far, read
  // from the start of the JSON (the rest may be cut anywhere: in a string, a number, a part)
  function partial(text) {
    text = String(text || "");
    const out = { title: "", rails: {}, parts: [] };
    const start = text.indexOf("{"); if (start < 0) return out;
    const stack = [];        // "{" or "[" with the key it is the value of, at depth 1
    let inStr = false, esc = false, strAt = -1, key = null, expectKey = false, lastStr = null, valAt = -1;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') {
          inStr = false;
          if (stack.length === 1) {
            let s = null; try { s = JSON.parse(text.slice(strAt, i + 1)); } catch (e) { s = null; }
            if (expectKey) { lastStr = s; } else if (key === "title" && typeof s === "string") out.title = s;
          }
        }
        continue;
      }
      if (ch === '"') { inStr = true; strAt = i; continue; }
      if (ch === "{" || ch === "[") {
        stack.push({ ch, key: stack.length === 1 ? key : null, at: i });
        if (stack.length === 1) expectKey = true;
        if (stack.length === 3 && stack[1].key === "parts" && stack[1].ch === "[" && ch === "{") valAt = i;
        continue;
      }
      if (ch === "}" || ch === "]") {
        const top = stack.pop(); if (!top) break;
        if (stack.length === 2 && stack[1].key === "parts" && top.ch === "{" && valAt >= 0) {
          try { out.parts.push(JSON.parse(text.slice(valAt, i + 1))); } catch (e) { /* not a part */ }
          valAt = -1;
        } else if (stack.length === 1 && top.key === "rails" && top.ch === "{") {
          try { out.rails = JSON.parse(text.slice(top.at, i + 1)) || {}; } catch (e) { /* not rails */ }
        }
        if (!stack.length) { out.done = true; break; }
        continue;
      }
      if (stack.length === 1) {
        if (ch === ":" && expectKey) { key = lastStr; expectKey = false; }
        else if (ch === ",") expectKey = true;
      }
    }
    return out;
  }

  // an answer read: { j, checked }; an answer with no JSON in it (cut at the length limit, or prose)
  // comes back as a problem to send to the model, like a part the library does not have
  const CUT = /\(The answer was cut short at its length limit\.\)\s*$/;
  function read(text) {
    let j = null;
    try { j = root.AiClient.extractJson(String(text || "").replace(CUT, "")); } catch (e) { j = null; }
    if (j && typeof j === "object") return { j, checked: check(j) };
    return { j: {}, checked: { parts: [], rails: new Map(), problems: [CUT.test(String(text || ""))
      ? "The answer was cut off at the length limit before its JSON ended. Write the JSON only, with no prose before it, short values and a summary of a few sentences."
      : "The answer has no JSON object in it. Answer with the JSON object only."], noJson: true } };
  }

  root.AiDesign = { check, layout, rules, isGnd, partial, read };
})(typeof window !== "undefined" ? window : globalThis);
