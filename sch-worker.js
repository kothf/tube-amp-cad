/* The AI drawings' layout (sch-layout.js through ai-design.js) off the page's thread: a big design
   takes seconds to place and wire, and the page stays alive meanwhile (cad-design.js asks it; it
   falls back to drawing on the page where workers cannot run). In: { id, checked, opts } with the
   learned library in opts.library (the user's drawings live in the page's storage); out: { id, out }
   or { id, error }. */
"use strict";
self.window = self;
const Q = self.location.search;   // same ?v= as the page, so caches never mix versions
importScripts("tube-db.js" + Q, "sim-engine.js" + Q, "mcu-boards.js" + Q, "sim-lcd.js" + Q, "cad-components.js" + Q, "ai-circuit.js" + Q, "sch-learn.js" + Q, "sch-motifs.js" + Q, "sch-layout.js" + Q, "ai-design.js" + Q);
self.onmessage = e => {
  const { id, checked, opts } = e.data || {};
  try { self.postMessage({ id, out: self.AiDesign.layout(checked, opts || {}) }); }
  catch (err) { self.postMessage({ id, error: String((err && err.message) || err) }); }
};
