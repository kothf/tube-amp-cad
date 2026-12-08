/**
 * Every transistor in the library against its datasheet (cad-components.js BJTS, MOSFETS, JFETS;
 * board-core.js PINOUT): the gain at the datasheet's test points, VBE(on) under its maximum, the
 * ratings, the MOSFETs' typical transfer curve, the JFETs' IDSS, cut-off and on-resistance, the
 * capacitances and the pin order (node --test).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "board-core.js"]) runInThisContext(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"), { filename: f });
const E = globalThis.TubeSimEngine, L = globalThis.CadLib, B = globalThis.BoardCore;
E.loadWasm(readFileSync(new URL("../sim-solver.wasm", import.meta.url)));
const pf = 1e-12;

// a BJT with its collector at vce and its base driven by a voltage: { ic, ib } at a base voltage
function bjtAt(k, vce, vb) {
  const pol = L.BJTS[k].pol, els = [{ id: "vc", kind: "V", nodes: [1, 0], v: pol * vce }, { id: "vb", kind: "V", nodes: [2, 0], v: pol * vb }];
  let n = 3;
  L.LIB[pol > 0 ? "npn" : "pnp"].build({ id: "q", params: { model: k } }, pid => ({ C: 1, B: 2, E: 0 })[pid], () => n++, els);
  return E.simulate({ nodeCount: n, elements: els }).dc.devices.q.main;
}
// the base voltage that gives ic; the static gain IC/IB there and the small-signal one dIC/dIB
function bjtPoint(k, ic, vce) {
  // the upper bound walked up from below: at a low VCE a too-high base voltage forward-biases the
  // collector junction and IC falls again, so a plain bisection over 0–4 V could miss the point
  let lo = 0, hi = 0.3;
  while (hi < 4 && bjtAt(k, vce, hi).ic < ic) { lo = hi; hi += 0.05; }
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (bjtAt(k, vce, m).ic < ic) lo = m; else hi = m; }
  const q = bjtAt(k, vce, lo), q2 = bjtAt(k, vce, lo + 1e-4);
  return { vbe: lo, hfe: q.ic / q.ib, h21: (q2.ic - q.ic) / (q2.ib - q.ib) };
}
// a MOSFET or JFET with its drain at vds: the drain current at a gate voltage, and the gate voltage for id
function fetAt(k, vds, vg) {
  const m = L.MOSFETS[k] || L.JFETS[k], pol = m.pol, type = L.JFETS[k] ? (pol > 0 ? "njf" : "pjf") : (pol > 0 ? "nmos" : "pmos");
  const els = [{ id: "vd", kind: "V", nodes: [1, 0], v: pol * vds }, { id: "vg", kind: "V", nodes: [2, 0], v: pol * vg }];
  let n = 3;
  L.LIB[type].build({ id: "q", params: { model: k } }, pid => ({ D: 1, G: 2, S: 0 })[pid], () => n++, els);
  const r = E.simulate({ nodeCount: n, elements: els }), c = r.dc.currents;
  for (let j = 0; j < c.length; j += 3) if (c[j] === "vd") return Math.abs(c[j + 2]);
  return NaN;
}
function vgsFor(k, id, vds) {
  let lo = -20, hi = 20;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (fetAt(k, vds, m) < id) lo = m; else hi = m; }
  return lo;
}

// The datasheets (maker in brackets). hfe: [IC A, VCE V, min, max] (max null: none given), the static
// IC/IB, or with "h21" the small-signal gain the USSR reference books give; vbe: [IC A, VCE V, max V];
// v (VCEO), i (IC max), p (Ptot), cob (Cob, pF, the typical or the maximum), pins (pad 1 first).
const BJT_DATA = {
  "2N2222A": { hfe: [[0.15, 10, 100, 300], [0.01, 10, 75, null]], v: 40, i: 0.8, p: 0.5, pins: "EBC" },   // Central, onsemi
  "2N3904": { hfe: [[0.01, 1, 100, 300], [0.1, 1, 30, null]], v: 40, i: 0.2, p: 0.625, pins: "EBC" },  // onsemi
  "BC107": { hfe: [[0.002, 5, 110, 450]], vbe: [0.002, 5, 0.7], v: 45, i: 0.2, p: 0.3, pins: "EBC" },  // Central
  "BC547B": { hfe: [[0.002, 5, 200, 450]], vbe: [0.002, 5, 0.7], v: 45, i: 0.1, p: 0.625, pins: "CBE" },  // onsemi
  "BC546B": { hfe: [[0.002, 5, 200, 450]], vbe: [0.002, 5, 0.7], v: 65, i: 0.1, p: 0.625, cob: 4.5, pins: "CBE" },  // onsemi BC546/D
  "BC549C": { hfe: [[0.002, 5, 420, 800]], vbe: [0.002, 5, 0.7], v: 30, i: 0.1, p: 0.5, cob: 6, pins: "CBE" },  // onsemi BC550/D
  "BD139": { hfe: [[0.15, 2, 40, 250], [0.5, 2, 25, null]], vbe: [0.5, 2, 1.0], v: 80, i: 1.5, p: 12.5, pins: "ECB" },  // onsemi
  "MPSA42": { hfe: [[0.01, 10, 40, null], [0.03, 10, 40, null]], v: 300, i: 0.5, p: 0.625, pins: "EBC" },  // onsemi
  "MJE340": { hfe: [[0.05, 10, 30, 240]], v: 300, i: 0.5, p: 20, pins: "ECB" },  // onsemi
  "2N2907A": { hfe: [[0.15, 10, 100, 300], [0.5, 10, 50, null]], v: 60, i: 0.6, p: 0.4, pins: "EBC" },  // onsemi
  "2N3906": { hfe: [[0.01, 1, 100, 300], [0.05, 1, 60, null], [0.1, 1, 30, null]], v: 40, i: 0.2, p: 0.625, pins: "EBC" },  // onsemi
  "BC177": { hfe: [[0.002, 5, 120, 460]], vbe: [0.002, 5, 0.75], v: 45, i: 0.2, p: 0.3, pins: "EBC" },  // CDIL
  "BC557B": { hfe: [[0.002, 5, 180, 460]], vbe: [0.002, 5, 0.7], v: 45, i: 0.1, p: 0.625, pins: "CBE" },  // onsemi
  "BC556B": { hfe: [[0.002, 5, 180, 460]], vbe: [0.002, 5, 0.7], v: 65, i: 0.1, p: 0.625, cob: 6, pins: "CBE" },  // onsemi BC556B/D
  "BC559C": { hfe: [[0.002, 5, 380, 800]], vbe: [0.002, 5, 0.7], v: 30, i: 0.1, p: 0.625, cob: 2.5, pins: "CBE" },  // onsemi BC559/D
  "BD140": { hfe: [[0.15, 2, 40, 250], [0.5, 2, 25, null]], vbe: [0.5, 2, 1.0], v: 80, i: 1.5, p: 12.5, pins: "ECB" },  // onsemi
  "MPSA92": { hfe: [[0.01, 10, 40, null], [0.03, 10, 25, null]], v: 300, i: 0.5, p: 0.625, pins: "EBC" },  // onsemi
  "MJE350": { hfe: [[0.05, 10, 30, 240]], v: 300, i: 0.5, p: 20, pins: "ECB" },  // onsemi
  "2N5551": { hfe: [[0.01, 5, 80, 250], [0.05, 5, 30, null]], v: 160, i: 0.6, p: 0.625, cob: 6, pins: "EBC" },  // onsemi
  "2N5401": { hfe: [[0.01, 5, 60, 240], [0.05, 5, 50, null]], v: 150, i: 0.6, p: 0.625, cob: 6, pins: "EBC" },  // onsemi 2N5401/D
  "DMMT5401": { hfe: [[0.01, 5, 60, 240], [0.05, 5, 50, null]], v: 150, cob: 6 },  // Diodes Inc. DS30437 (a pair: wired)
  "BC550C": { hfe: [[0.002, 5, 420, 800]], vbe: [0.002, 5, 0.7], v: 45, i: 0.1, p: 0.5, cob: 6, pins: "CBE" },  // onsemi BC550/D
  "BC560C": { hfe: [[0.002, 5, 380, 800]], vbe: [0.002, 5, 0.7], v: 45, i: 0.1, p: 0.5, pins: "CBE" },  // onsemi
  "2SC2240": { hfe: [[0.002, 6, 200, 400]], v: 120, i: 0.1, p: 0.3, cob: 3, pins: "ECB" },  // Toshiba, GR
  "2SA970": { hfe: [[0.002, 6, 200, 400]], v: 120, i: 0.1, p: 0.3, cob: 4, pins: "ECB" },  // Toshiba, GR
  "KSC3503": { hfe: [[0.01, 10, 60, 120]], v: 300, i: 0.1, p: 7, cob: 2.6, pins: "ECB" },  // onsemi KSC3503/D, D grade
  "KSA1381": { hfe: [[0.01, 10, 100, 200]], v: 300, i: 0.1, p: 7, cob: 3.1, pins: "ECB" },  // onsemi KSA1381/D, E grade
  "THAT340 NPN": { v: 36 },  // THAT Corporation 300 series
  "THAT340 PNP": { v: 36 },
  "2SD669A": { hfe: [[0.15, 5, 60, 200], [0.5, 5, 30, null]], vbe: [0.15, 5, 1.5], v: 160, i: 1.5, p: 20, cob: 14, pins: "ECB" },  // Hitachi
  "2SB649A": { hfe: [[0.15, 5, 60, 200], [0.5, 5, 30, null]], vbe: [0.15, 5, 1.5], v: 160, i: 1.5, p: 20, cob: 27, pins: "ECB" },  // Hitachi
  "2SC4793": { hfe: [[0.1, 5, 100, 320]], vbe: [0.5, 5, 1.0], v: 230, i: 1, p: 20, cob: 20, pins: "BCE" },  // Toshiba
  "2SA1837": { hfe: [[0.1, 5, 100, 320]], vbe: [0.5, 5, 1.0], v: 230, i: 1, p: 20, cob: 30, pins: "BCE" },  // Toshiba
  "MJE15032": { hfe: [[0.5, 2, 70, null], [1, 2, 50, null], [2, 2, 10, null]], vbe: [1, 5, 1.0], v: 250, i: 8, p: 50, pins: "BCE" },  // onsemi
  "MJE15033": { hfe: [[0.5, 2, 70, null], [1, 2, 50, null], [2, 2, 10, null]], vbe: [1, 5, 1.0], v: 250, i: 8, p: 50, pins: "BCE" },  // onsemi
  "TIP41C": { hfe: [[0.3, 4, 30, null], [3, 4, 15, 75]], vbe: [6, 4, 2.0], v: 100, i: 6, p: 65, pins: "BCE" },  // onsemi
  "TIP42C": { hfe: [[0.3, 4, 30, null], [3, 4, 15, 75]], vbe: [6, 4, 2.0], v: 100, i: 6, p: 65, pins: "BCE" },  // onsemi
  "TIP35C": { hfe: [[1.5, 4, 25, null], [15, 4, 15, 75]], vbe: [15, 4, 2.0], v: 100, i: 25, p: 125, pins: "BCE" },  // onsemi TIP35/D
  "TIP36C": { hfe: [[1.5, 4, 25, null], [15, 4, 15, 75]], vbe: [15, 4, 2.0], v: 100, i: 25, p: 125, pins: "BCE" },  // onsemi TIP35/D
  "MJL4281A": { hfe: [[0.1, 5, 80, 250], [1, 5, 80, 250], [3, 5, 80, 250], [5, 5, 80, 250], [8, 5, 50, null], [15, 5, 10, null]], vbe: [8, 5, 1.5], v: 350, i: 15, p: 230, cob: 600, pins: "BCE" },  // onsemi MJL4281A/D
  "MJL4302A": { hfe: [[0.1, 5, 80, 250], [1, 5, 80, 250], [3, 5, 80, 250], [5, 5, 80, 250], [8, 5, 50, null], [15, 5, 10, null]], vbe: [8, 5, 1.5], v: 350, i: 15, p: 230, cob: 600, pins: "BCE" },  // onsemi MJL4281A/D
  "2SC5200": { hfe: [[1, 5, 80, 160], [7, 5, 35, null]], v: 230, i: 15, p: 150, cob: 200, pins: "BCE" },  // Toshiba
  "2SA1943": { hfe: [[1, 5, 80, 160], [7, 5, 35, null]], v: 230, i: 15, p: 150, cob: 360, pins: "BCE" },  // Toshiba
  "MJL3281A": { hfe: [[0.5, 5, 75, 150], [1, 5, 75, 150], [3, 5, 75, 150], [5, 5, 75, 150], [8, 5, 45, null]], v: 260, i: 15, p: 200, cob: 600, pins: "BCE" },  // onsemi
  "MJL1302A": { hfe: [[0.5, 5, 75, 150], [1, 5, 75, 150], [3, 5, 75, 150], [5, 5, 75, 150], [8, 5, 45, null]], v: 260, i: 15, p: 200, cob: 600, pins: "BCE" },  // onsemi
  "MJL21194": { hfe: [[8, 5, 25, 75]], vbe: [8, 5, 2.2], v: 250, i: 16, p: 200, cob: 500, pins: "BCE" },  // onsemi
  "MJL21193": { hfe: [[8, 5, 25, 75]], vbe: [8, 5, 2.2], v: 250, i: 16, p: 200, cob: 500, pins: "BCE" },  // onsemi
  "MJ15003": { hfe: [[5, 2, 25, 150]], vbe: [5, 2, 2.0], v: 140, i: 20, p: 250, cob: 1000, pins: "BEC" },  // onsemi
  "MJ15004": { hfe: [[5, 2, 25, 150]], vbe: [5, 2, 2.0], v: 140, i: 20, p: 250, cob: 1000, pins: "BEC" },  // onsemi
  "MJ15024": { hfe: [[8, 4, 15, 60]], vbe: [8, 4, 2.2], v: 250, i: 16, p: 250, cob: 500, pins: "BEC" },  // onsemi
  "MJ15025": { hfe: [[8, 4, 15, 60]], vbe: [8, 4, 2.2], v: 250, i: 16, p: 250, cob: 600, pins: "BEC" },  // onsemi
  "2N3055": { hfe: [[4, 4, 20, 70]], vbe: [4, 4, 1.5], v: 60, i: 15, p: 115, pins: "BEC" },  // onsemi
  "MJ2955": { hfe: [[4, 4, 20, 70]], vbe: [4, 4, 1.5], v: 60, i: 15, p: 115, pins: "BEC" },  // onsemi
  // 3.332.0
  "BC337-25": { hfe: [[0.1, 1, 160, 400], [0.3, 1, 100, null]], vbe: [0.3, 1, 1.2], v: 45, i: 0.8, p: 0.625, cob: 12, pins: "CBE" },  // Diotec BC337, -25 group,
  "BC639": { hfe: [[0.005, 2, 25, null], [0.15, 2, 40, 160], [0.5, 2, 25, null]], vbe: [0.5, 2, 1.0], v: 80, i: 1, p: 1, pins: "ECB" },  // onsemi (Fairchild) BC635/637/639,
  "2N4401": { hfe: [[0.0001, 1, 20, null], [0.001, 1, 40, null], [0.01, 1, 80, null], [0.15, 1, 100, 300], [0.5, 2, 40, null]], v: 40, i: 0.6, p: 0.625, cob: 6.5, pins: "EBC" },  // onsemi 2N4401/D,
  "PN2222A": { hfe: [[0.0001, 10, 35, null], [0.001, 10, 50, null], [0.01, 10, 75, null], [0.15, 10, 100, 300], [0.15, 1, 50, null], [0.5, 10, 40, null]], v: 40, i: 0.6, p: 0.625, cob: 8, pins: "CBE" },  // onsemi P2N2222A/D,
  "MPSA18": { hfe: [[0.00001, 5, 400, null], [0.0001, 5, 500, null], [0.001, 5, 500, null], [0.01, 5, 500, 1500]], vbe: [0.001, 5, 0.7], v: 45, i: 0.2, p: 0.625, cob: 6.5, pins: "EBC" },  // onsemi MPSA18/D,
  "KSC1845": { hfe: [[0.0001, 6, 150, null], [0.001, 6, 300, 600]], vbe: [0.001, 6, 0.65], v: 120, i: 0.05, p: 0.5, cob: 2.5, pins: "ECB" },  // onsemi KSC1845/D, F grade,
  "2SC1815": { hfe: [[0.002, 6, 200, 400], [0.15, 6, 25, null]], v: 50, i: 0.15, p: 0.4, cob: 3.5, pins: "ECB" },  // Toshiba 2SC1815, GR grade,
  "2SC2705": { hfe: [[0.01, 5, 120, 240]], vbe: [0.01, 5, 0.8], v: 150, i: 0.05, p: 0.8, cob: 1.8, pins: "ECB" },  // Toshiba 2SC2705, Y grade,
  "2SC2911": { hfe: [[0.01, 5, 140, 280]], v: 160, i: 0.14, p: 10, cob: 3, pins: "ECB" },  // Sanyo 2SA1209/2SC2911 (ENN779D), S rank,
  "ZTX450": { hfe: [[0.15, 10, 100, 300], [1, 10, 15, null]], v: 45, i: 1, p: 1, cob: 15, pins: "ECB" },  // Diodes Inc. ZTX450/451,
  "ZTX458": { hfe: [[0.001, 10, 100, null], [0.05, 10, 100, 300]], vbe: [0.05, 10, 0.9], v: 400, i: 0.3, p: 1, cob: 5, pins: "ECB" },  // Zetex ZTX458 issue 2,
  "BC327-25": { hfe: [[0.1, 1, 160, 400], [0.3, 1, 100, null]], vbe: [0.3, 1, 1.2], v: 45, i: 0.8, p: 0.625, cob: 12, pins: "CBE" },  // onsemi BC327/D, -25 group,
  "BC640": { hfe: [[0.005, 2, 25, null], [0.15, 2, 100, 250], [0.5, 2, 25, null]], vbe: [0.5, 2, 1.0], v: 80, i: 0.5, p: 0.625, cob: 9, pins: "ECB" },  // onsemi BC640/D,
  "2N4403": { hfe: [[0.0001, 1, 30, null], [0.001, 1, 60, null], [0.01, 1, 100, null], [0.15, 2, 100, 300], [0.5, 2, 20, null]], v: 40, i: 0.6, p: 0.625, cob: 8.5, pins: "EBC" },  // onsemi 2N4403/D,
  "KSA992": { hfe: [[0.0001, 6, 150, null], [0.001, 6, 300, 600]], vbe: [0.001, 6, 0.65], v: 120, i: 0.05, p: 0.5, cob: 3, pins: "ECB" },  // onsemi KSA992/D, F grade,
  "2SA1145": { hfe: [[0.01, 5, 120, 240]], vbe: [0.01, 5, 0.8], v: 150, i: 0.05, p: 0.8, cob: 2.5, pins: "ECB" },  // Toshiba 2SA1145, Y grade,
  "2SA1209": { hfe: [[0.01, 5, 140, 280]], v: 160, i: 0.14, p: 10, cob: 4, pins: "ECB" },  // Sanyo ENN779D, S rank,
  "ZTX550": { hfe: [[0.15, 10, 100, 300], [1, 10, 15, null]], v: 45, i: 1, p: 1, pins: "ECB" },  // Diodes Inc. ZTX550/551,
  "ZTX558": { hfe: [[0.05, 10, 100, 300]], vbe: [0.05, 10, 0.9], v: 400, i: 0.2, p: 1, cob: 5, pins: "ECB" },  // Diodes Inc. ZTX558,
  "2SC3298B": { hfe: [[0.1, 5, 70, 240]], vbe: [0.5, 5, 1.0], v: 200, i: 1.5, p: 20, cob: 25, pins: "BCE" },  // SavantIC 2SC3298/A/B (Toshiba's sheet not found),
  "MJE15034": { hfe: [[0.1, 5, 100, null], [0.5, 5, 100, null], [1, 5, 50, null], [2, 5, 10, null]], vbe: [1, 5, 1.0], v: 350, i: 4, p: 50, pins: "BCE" },  // onsemi MJE15034/D,
  "TIP31C": { hfe: [[1, 4, 25, null], [3, 4, 10, 50]], vbe: [3, 4, 1.8], v: 100, i: 3, p: 40, pins: "BCE" },  // onsemi TIP31/D,
  "BD711": { hfe: [[0.5, 2, 40, 400], [4, 4, 15, null]], vbe: [4, 4, 1.5], v: 100, i: 12, p: 75, pins: "BCE" },  // ST BD707/709/711,
  "BD911": { hfe: [[0.5, 4, 40, 250], [5, 4, 15, 150], [10, 4, 5, null]], vbe: [5, 4, 1.5], v: 100, i: 15, p: 90, pins: "BCE" },  // ST BD909/911,
  "TIP3055": { hfe: [[4, 4, 20, 70], [10, 4, 5, null]], vbe: [4, 4, 1.8], v: 60, i: 15, p: 90, pins: "BCE" },  // onsemi TIP3055/D,
  "NJW0281": { hfe: [[0.5, 5, 75, 150], [1, 5, 75, 150], [3, 5, 75, 150]], vbe: [5, 5, 1.2], v: 250, i: 15, p: 150, cob: 400, pins: "BCE" },  // onsemi NJW0281G/D,
  "2SC3281": { hfe: [[1, 5, 55, 160], [8, 5, 35, null]], vbe: [8, 5, 1.5], v: 200, i: 15, p: 150, cob: 270, pins: "BCE" },  // Toshiba 2SC3281,
  "2SC5242": { hfe: [[1, 5, 55, 160], [7, 5, 35, null]], vbe: [7, 5, 1.5], v: 230, i: 15, p: 130, cob: 200, pins: "BCE" },  // Toshiba 2SC5242,
  "MJ21196": { hfe: [[8, 5, 25, 75], [16, 5, 8, null]], vbe: [8, 5, 2.2], v: 250, i: 16, p: 250, cob: 500, pins: "BEC" },  // onsemi MJ21195/D,
  "2SA1306B": { hfe: [[0.1, 5, 70, 240]], vbe: [0.5, 5, 1.0], v: 200, i: 1.5, p: 20, cob: 30, pins: "BCE" },  // Toshiba 2SA1306B,
  "MJE15035": { hfe: [[0.1, 5, 100, null], [0.5, 5, 100, null], [1, 5, 50, null], [2, 5, 10, null]], vbe: [1, 5, 1.0], v: 350, i: 4, p: 50, pins: "BCE" },  // onsemi MJE15034/D,
  "TIP32C": { hfe: [[1, 4, 25, null], [3, 4, 10, 50]], vbe: [3, 4, 1.8], v: 100, i: 3, p: 40, pins: "BCE" },  // onsemi TIP31/D,
  "BD712": { hfe: [[0.5, 2, 40, 400], [4, 4, 15, null]], vbe: [4, 4, 1.5], v: 100, i: 12, p: 75, pins: "BCE" },  // ST BD708/712,
  "BD912": { hfe: [[0.5, 4, 40, 250], [5, 4, 15, 150], [10, 4, 5, null]], vbe: [5, 4, 1.5], v: 100, i: 15, p: 90, pins: "BCE" },  // ST BD910/912,
  "TIP2955": { hfe: [[4, 4, 20, 70], [10, 4, 5, null]], vbe: [4, 4, 1.8], v: 60, i: 15, p: 90, pins: "BCE" },  // onsemi TIP3055/D,
  "NJW0302": { hfe: [[0.5, 5, 75, 150], [1, 5, 75, 150], [3, 5, 75, 150]], vbe: [5, 5, 1.2], v: 250, i: 15, p: 150, cob: 400, pins: "BCE" },  // onsemi NJW0281G/D,
  "2SA1302": { hfe: [[1, 5, 55, 160], [8, 5, 35, null]], vbe: [8, 5, 1.5], v: 200, i: 15, p: 150, cob: 470, pins: "BCE" },  // Toshiba 2SA1302,
  "2SA1962": { hfe: [[1, 5, 55, 160], [7, 5, 35, null]], vbe: [7, 5, 1.5], v: 230, i: 15, p: 130, cob: 360, pins: "BCE" },  // Toshiba 2SA1962,
  "MJ21195": { hfe: [[8, 5, 25, 75], [16, 5, 8, null]], vbe: [8, 5, 2.2], v: 250, i: 16, p: 250, cob: 500, pins: "BEC" },  // onsemi MJ21195/D,
  "MJ21193": { hfe: [[8, 5, 25, 75]], vbe: [8, 5, 2.2], v: 250, i: 16, p: 250, cob: 500, pins: "BEC" },  // onsemi MJ21193/D,
  "MJ21194": { hfe: [[8, 5, 25, 75]], vbe: [8, 5, 2.2], v: 250, i: 16, p: 250, cob: 500, pins: "BEC" },  // onsemi MJ21193/D,
  // USSR silicon: the reference books (rudatasheet.ru, 5v.ru): h21э at the book's test point
  "KT315G": { h21: [[0.001, 10, 50, 350]], v: 35, i: 0.1, p: 0.15, cob: 7, pins: "BCE" },
  "KT361G": { h21: [[0.001, 10, 50, 350]], v: 35, i: 0.05, p: 0.15, cob: 7 },
  "KT3102BM": { h21: [[0.002, 5, 200, 500]], v: 50, i: 0.1, p: 0.25, cob: 6, pins: "CBE" },
  "KT3102EM": { h21: [[0.002, 5, 400, 1000]], v: 50, i: 0.1, p: 0.25, cob: 6, pins: "CBE" },
  "KT3107B": { h21: [[0.002, 5, 120, 220]], v: 45, i: 0.1, p: 0.3, cob: 7 },
  "KT3107L": { h21: [[0.002, 5, 380, 800]], v: 20, i: 0.1, p: 0.3, cob: 7 },
  "KT342BM": { h21: [[0.002, 5, 200, 500]], v: 30, i: 0.05, p: 0.25, pins: "CBE" },
  "KT502E": { h21: [[0.01, 5, 40, 120]], v: 80, i: 0.15, p: 0.35, cob: 20, pins: "CBE" },
  "KT503E": { h21: [[0.01, 5, 40, 120]], v: 80, i: 0.15, p: 0.35, cob: 20, pins: "CBE" },
  "KT3117A1": { h21: [[0.2, 5, 40, 200]], v: 60, i: 0.4, p: 0.5, cob: 10, pins: "CBE" },
  "KT940A": { h21: [[0.03, 10, 25, null]], v: 300, i: 0.1, p: 10, pins: "ECB" },
  "KT9115A": { h21: [[0.03, 10, 25, null]], v: 300, i: 0.1, p: 10, cob: 5.5, pins: "ECB" },
  "KT969A": { h21: [[0.015, 10, 50, 250]], v: 300, i: 0.1, p: 6, cob: 1.8, pins: "ECB" },
  "KT604BM": { h21: [[0.02, 40, 30, 120]], v: 300, i: 0.2, p: 3, cob: 7, pins: "ECB" },
  "KT605BM": { h21: [[0.02, 40, 30, 120]], v: 300, i: 0.1, p: 0.4, cob: 7, pins: "ECB" },
  "KT611BM": { h21: [[0.02, 40, 30, 120]], v: 200, i: 0.1, p: 3, cob: 5, pins: "ECB" },
  "KT815G": { h21: [[0.15, 2, 30, null]], v: 100, i: 1.5, p: 10, cob: 60, pins: "ECB" },
  "KT814G": { h21: [[0.15, 2, 30, null]], v: 100, i: 1.5, p: 10, cob: 60, pins: "ECB" },
  "KT817G": { h21: [[1, 2, 25, null]], v: 100, i: 3, p: 25, cob: 60, pins: "ECB" },
  "KT816G": { h21: [[1, 2, 25, null]], v: 100, i: 3, p: 25, cob: 60, pins: "ECB" },
  "KT961B": { h21: [[0.15, 2, 63, 160]], v: 80, i: 1.5, p: 12.5, pins: "ECB" },
  "KT639D": { h21: [[0.15, 2, 63, 160]], v: 60, i: 1.5, p: 12.5, cob: 50, pins: "ECB" },
  "KT972A": { h21: [[1, 3, 750, null]], v: 60, i: 4, p: 8, pins: "ECB" },
  "KT973A": { h21: [[1, 3, 750, null]], v: 60, i: 4, p: 8, pins: "ECB" },
  "KT819G": { h21: [[5, 5, 12, null]], v: 100, i: 10, p: 60, cob: 1000, pins: "ECB" },
  "KT818G": { h21: [[5, 5, 12, null]], v: 90, i: 10, p: 60, cob: 1000, pins: "ECB" },
  "KT819GM": { h21: [[5, 5, 12, null]], v: 100, i: 15, p: 100, cob: 1000, pins: "BEC" },
  "KT818GM": { h21: [[5, 5, 12, null]], v: 90, i: 15, p: 100, cob: 1000, pins: "BEC" },
  "KT805A": { h21: [[2, 10, 15, null]], v: 160, i: 5, p: 30 },
  "KT808A": { h21: [[6, 3, 10, 50]], v: 120, i: 10, p: 50, cob: 500 },
  "KT803A": { h21: [[5, 10, 10, 70]], v: 60, i: 10, p: 60, cob: 250 },
  "KT812B": { h21: [[8, 2.5, 4, null]], v: 300, i: 8, p: 50, cob: 100 },
  "KT838A": { h21: [[3.5, 5, 4, null]], v: 1500, i: 5, p: 12.5, cob: 170 },
  // onsemi Darlingtons: hFE min 1000 (no typical curve), VBE(on) max 3 V at 10 A / 2.5 V at 3 A
  "TIP142": { hfe: [[5, 4, 1000, null]], vbe: [10, 4, 3.0], v: 100, i: 10, p: 125, pins: "BCE" },
  "TIP147": { hfe: [[5, 4, 1000, null]], vbe: [10, 4, 3.0], v: 100, i: 10, p: 125, pins: "BCE" },
  "TIP122": { hfe: [[3, 3, 1000, null]], vbe: [3, 3, 2.5], v: 100, i: 5, p: 65, pins: "BCE" },
  "TIP127": { hfe: [[3, 3, 1000, null]], vbe: [3, 3, 2.5], v: 100, i: 5, p: 65, pins: "BCE" },
  "KT827A": { h21: [[10, 3, 750, 18000]], v: 100, i: 20, p: 125, cob: 400, pins: "BEC" },
  "KT825G": { h21: [[10, 10, 750, null]], v: 90, i: 20, p: 125, cob: 600, pins: "BEC" },
  // germanium: the USSR reference tables (h21э small-signal), Valvo, Siemens, Telefunken, Central
  "MP39B": { h21: [[0.001, 5, 20, 60]], v: 15, i: 0.02, p: 0.15, cob: 50 },
  "MP40A": { h21: [[0.001, 5, 20, 40]], v: 30, i: 0.02, p: 0.15, cob: 50 },
  "MP41A": { h21: [[0.001, 5, 50, 100]], v: 15, i: 0.02, p: 0.15, cob: 50 },
  "MP42B": { h21: [[0.01, 1, 58, 100]], v: 15, i: 0.15, p: 0.2 },
  "MP25B": { h21: [[0.0025, 20, 30, 80]], v: 40, p: 0.2, cob: 20 },
  "MP26B": { h21: [[0.0015, 35, 30, 80]], v: 70, p: 0.2, cob: 15 },
  "MP38A": { h21: [[0.001, 5, 45, 100]], v: 15, i: 0.02, p: 0.15 },
  "GT402G": { h21: [[0.003, 1, 60, 150]], v: 40, i: 0.5, p: 0.6 },
  "GT404G": { h21: [[0.003, 1, 60, 150]], v: 40, i: 0.5, p: 0.6 },
  "P213B": { h21: [[0.2, 5, 40, null]], v: 45, i: 5, p: 10 },
  "MP20B": { h21: [[0.025, 5, 80, 200]], v: 30, i: 0.3, p: 0.15 },
  "MP21D": { h21: [[0.025, 5, 60, 200]], v: 60, i: 0.3, p: 0.15 },
  "P27A": { h21: [[0.0005, 5, 20, 170]], v: 5, i: 0.006, p: 0.03 },
  "P401": { h21: [[0.005, 5, 16, 300]], v: 10, i: 0.02, p: 0.1, cob: 15 },
  "GT403B": { h21: [[0.1, 5, 50, 150]], v: 45, i: 1.25, p: 4 },
  "GT703G": { h21: [[0.05, 1, 50, 100]], v: 30, i: 3.5, p: 15 },
  "GT806V": { hfe: [[10, 3, 10, 100]], v: 120, i: 15, p: 30 },
  "GT905A": { h21: [[3, 5, 35, 100]], v: 75, i: 3, p: 6, cob: 200 },
  "P201AE": { h21: [[0.2, 10, 40, null]], v: 45, i: 1.5, p: 10 },
  "P210A": { h21: [[5, 2, 15, null]], v: 65, i: 12, p: 60 },
  "P214A": { h21: [[0.2, 5, 50, 150]], v: 60, i: 5, p: 10 },
  "P215": { h21: [[0.2, 5, 20, 150]], v: 80, i: 5, p: 10 },
  "P217A": { h21: [[1, 5, 20, 60]], v: 60, i: 7.5, p: 30 },
  // 3.341.0 (the reference figures Andrey sent): h21э at the book's test point
  "GT308B": { h21: [[0.01, 1.3, 50, 120]], v: 15, i: 0.05, p: 0.15, cob: 8 }, "GT308V": { h21: [[0.01, 1.3, 80, 150]], v: 15, i: 0.05, p: 0.15, cob: 8 },
  "GT322A": { h21: [[0.001, 5, 30, 100]], v: 10, i: 0.01, p: 0.05, cob: 1.8 }, "GT322B": { h21: [[0.001, 5, 50, 120]], v: 6, i: 0.01, p: 0.05, cob: 1.8 },
  "P13B": { h21: [[0.001, 5, 20, 60]], v: 15, i: 0.02, p: 0.15 }, "P14B": { h21: [[0.001, 5, 30, 60]], v: 30, i: 0.02, p: 0.15 },
  "P15A": { h21: [[0.001, 5, 50, 100]], v: 15, i: 0.02, p: 0.15 }, "P16B": { h21: [[0.001, 5, 50, 120]], v: 15, i: 0.05, p: 0.2 },
  "MP101B": { h21: [[0.001, 5, 15, 45]], v: 20, i: 0.02, p: 0.15 }, "MP111B": { h21: [[0.001, 5, 15, 45]], v: 20, i: 0.02, p: 0.15 },
  "MP113A": { h21: [[0.001, 5, 35, 105]], v: 10, i: 0.02, p: 0.15 }, "MP114": { h21: [[0.001, 5, 9, 30]], v: 60, i: 0.01, p: 0.15 },
  "MP115": { h21: [[0.001, 5, 9, 45]], v: 30, i: 0.01, p: 0.15 }, "MP116": { h21: [[0.001, 5, 15, 100]], v: 15, i: 0.01, p: 0.15 },
  // RF transistors (3.37x): hFE at the makers' test points, ratings, feedback capacitance; BF199 from the CDIL sheet,
  // 2SC3357 from the AiT sheet (hFE 60–300 at 20 mA, 10 V; Cre 0.65 pF), the others from the makers' typical data
  "BF199": { hfe: [[0.007, 10, 40, null]], vbe: [0.007, 10, 0.9], v: 25, i: 0.1, p: 0.35, cob: 0.35, pins: "BEC" },
  "2SC3357": { hfe: [[0.02, 10, 60, 300]], v: 12, i: 0.1, p: 1.2, cob: 0.65 },
  "BFR92A": { hfe: [[0.014, 10, 65, 150]], v: 15, i: 0.025, p: 0.3, cob: 0.5 }, "BFR93A": { hfe: [[0.03, 5, 65, 150]], v: 12, i: 0.035, p: 0.3, cob: 0.7 },
  "2N3866": { hfe: [[0.05, 5, 10, 200]], v: 30, i: 0.4, p: 1, cob: 3, pins: "EBC" }, "2N5109": { hfe: [[0.05, 15, 40, 120]], v: 20, i: 0.4, p: 1, cob: 3.5, pins: "EBC" },
  // 3.341.0: BF469/470, BF871/872 (hFE ≥ 50 at 25 mA, 20 V; Cre), Hitachi 2SC2547/2SA1084 grade E (400–800)
  "BF469": { hfe: [[0.025, 20, 50, null]], v: 250, i: 0.05, p: 10, cob: 1.8, pins: "ECB" }, "BF470": { hfe: [[0.025, 20, 50, null]], v: 250, i: 0.05, p: 10, cob: 1.8, pins: "ECB" },
  "BF871": { hfe: [[0.025, 20, 50, null]], v: 300, i: 0.05, p: 5, cob: 2, pins: "ECB" }, "BF872": { hfe: [[0.025, 20, 50, null]], v: 300, i: 0.05, p: 5, cob: 2, pins: "ECB" },
  "2SC2547": { hfe: [[0.001, 6, 400, 800]], v: 90, i: 0.1, p: 0.4, cob: 2.3, pins: "ECB" }, "2SA1084": { hfe: [[0.001, 6, 400, 800]], v: 90, i: 0.1, p: 0.4, cob: 3.2, pins: "ECB" },
  "AC127": { hfe: [[0.5, 1, 50, null]], v: 12, i: 0.5, p: 0.34 },
  "AC128": { hfe: [[0.3, 1, 63, 117], [1, 1, 56, 104]], v: 16, i: 1 },   // typical 90 at 0.3 A, 80 at 1 A, ±30 %
  "AC187": { hfe: [[0.3, 1, 100, 500]], v: 15 },
  "AC188": { hfe: [[0.3, 1, 100, 500]], v: 15 },
  "OC71": { hfe: [[0.001, 5, 30, null]], v: 20, i: 0.01, p: 0.125 },
  "NKT275": {},   // no maker's sheet survives (Newmarket; the AC125 stands in for it)
  "2N404": { v: 24, i: 0.1, p: 0.15, pins: "EBC" },
  "AD149": { hfe: [[1, 2, 30, 100], [3, 2, 20, 85]], v: 30, i: 3.5 },
  "AD161": { hfe: [[0.05, 1, 50, 350], [0.5, 1, 50, 350]], vbeR: [[0.005, 1, 0.1, 0.14], [0.05, 1, 0, 0.3], [0.5, 1, 0, 0.65], [2, 1, 0, 1.3]], v: 20, i: 3, p: 4 },
  "AD162": { hfe: [[0.05, 1, 50, 350], [0.5, 1, 50, 350]], vbeR: [[0.005, 1, 0.1, 0.14], [0.05, 1, 0, 0.3], [0.5, 1, 0, 0.65], [2, 1, 0, 1.3]], v: 20, i: 3, p: 6 }
};

test("every BJT in the library has its datasheet here", () => {
  assert.deepEqual(Object.keys(L.BJTS).sort(), Object.keys(BJT_DATA).sort());
});

for (const [k, d] of Object.entries(BJT_DATA)) {
  test(`${k}: gain, VBE, ratings, Cob and pins against the datasheet`, () => {
    const m = L.BJTS[k];
    for (const [ic, vce, lo, hi] of d.hfe || []) {
      const h = bjtPoint(k, ic, vce).hfe;
      assert.ok(h >= lo && (hi == null || h <= hi), `${k} hFE at ${ic} A, ${vce} V: ${h.toFixed(1)}, datasheet ${lo}–${hi ?? "…"}`);
    }
    for (const [ic, vce, lo, hi] of d.h21 || []) {
      const h = bjtPoint(k, ic, vce).h21;
      assert.ok(h >= lo && (hi == null || h <= hi), `${k} h21e at ${ic} A, ${vce} V: ${h.toFixed(1)}, datasheet ${lo}–${hi ?? "…"}`);
    }
    if (d.vbe) { const [ic, vce, max] = d.vbe, v = bjtPoint(k, ic, vce).vbe; assert.ok(v <= max, `${k} VBE at ${ic} A: ${v.toFixed(3)} V, datasheet max ${max} V`); }
    for (const [ic, vce, lo, hi] of d.vbeR || []) { const v = bjtPoint(k, ic, vce).vbe; assert.ok(v >= lo && v <= hi, `${k} VBE at ${ic} A: ${v.toFixed(3)} V, datasheet ${lo}–${hi} V`); }
    for (const f of ["v", "i", "p"]) if (d[f] != null) assert.equal(m[f], d[f], `${k} ${f}`);
    if (d.cob != null) assert.ok(m.cbc <= d.cob * pf * 1.001, `${k} CBC ${m.cbc / pf} pF, datasheet Cob ${d.cob} pF`);
    if (d.pins) assert.equal(B.PINOUT[k][0], d.pins, `${k} pin order`);
  });
}

// the typical VBE curves at 25 °C the drivers' and power parts' IS, RB and RE are fitted to:
// [VCE of the VBE(on) curve, or "sat" for VBE(sat) at IC/IB = 10, [[IC A, VBE V] …]]
const VBE_CURVES = {
  // 3.332.0 (read off the sheets' typical curves)
  "2SC3298B": [5, [[0.1, 0.63], [0.2, 0.65], [0.4, 0.68], [0.6, 0.716], [1, 0.81]]],
  "MJE15034": [5, [[0.01, 0.56], [0.1, 0.613], [0.3, 0.667], [0.5, 0.71], [1, 0.8], [2, 0.9], [3, 0.98]]],
  "TIP31C": [2, [[0.01, 0.53], [0.03, 0.58], [0.1, 0.64], [0.3, 0.73], [0.6, 0.79], [1, 0.86], [2, 1.03]]],
  "BD711": [4, [[0.1, 0.6], [0.5, 0.68], [1, 0.74], [2, 0.86], [3, 1], [5, 1.3]]],
  "BD911": [4, [[0.1, 0.61], [0.5, 0.68], [1, 0.75], [2, 0.87], [3, 1], [5, 1.25]]],
  "TIP3055": [4, [[0.1, 0.62], [0.3, 0.66], [1, 0.73], [2, 0.8], [3, 0.87], [5, 1.05], [7, 1.25]]],
  "NJW0281": [5, [[0.01, 0.57], [0.1, 0.64], [1, 0.75], [3, 0.87], [5, 0.945], [8, 1.05], [10, 1.12]]],
  "2SC3281": [5, [[1, 0.72], [2, 0.8], [4, 0.88], [8, 1.05], [12, 1.28]]],
  "2SC5242": [5, [[1, 0.68], [2, 0.73], [4, 0.81], [8, 0.935], [12, 1.07]]],
  "MJ21196": [5, [[0.1, 0.67], [0.3, 0.73], [1, 0.83], [2, 0.93], [5, 1.07], [10, 1.15]]],
  "2SA1306B": [5, [[0.1, 0.63], [0.2, 0.65], [0.4, 0.68], [0.6, 0.716], [1, 0.81]]],
  "MJE15035": [5, [[0.01, 0.585], [0.1, 0.657], [0.3, 0.7], [0.5, 0.744], [1, 0.83], [2, 0.97], [3, 1.055]]],
  "TIP32C": [2, [[0.01, 0.53], [0.03, 0.58], [0.1, 0.64], [0.3, 0.73], [0.6, 0.79], [1, 0.86], [2, 1.03]]],
  "BD712": [4, [[0.1, 0.61], [1, 0.77], [2, 0.92], [3, 1.08], [5, 1.41]]],
  "BD912": [4, [[0.1, 0.66], [1, 0.82], [2, 0.98], [3, 1.14], [5, 1.43]]],
  "TIP2955": [4, [[0.1, 0.63], [0.3, 0.7], [1, 0.79], [2, 0.92], [3, 1.03], [5, 1.32], [7, 1.55]]],
  "NJW0302": [5, [[0.01, 0.57], [0.1, 0.64], [1, 0.74], [3, 0.84], [5, 0.94], [8, 1.13]]],
  "2SA1302": [5, [[1, 0.68], [2, 0.75], [4, 0.83], [8, 1.04], [12, 1.37]]],
  "2SA1962": [5, [[1, 0.7], [2, 0.75], [4, 0.85], [8, 1.065], [12, 1.36]]],
  "MJ21195": [5, [[0.1, 0.65], [0.5, 0.7], [1, 0.75], [2, 0.86], [3, 0.93], [5, 1.12], [8, 1.38], [10, 1.6]]],
  "MJ21194": [5, [[0.2, .62], [1, .70], [2, .90], [3, 1.0], [5, 1.15], [8, 1.3], [10, 1.4]]],
  "MJ21193": [5, [[0.2, .61], [1, .68], [3, .80], [5, .95], [8, 1.35], [10, 1.6]]],
  "2N3055": [4, [[0.1, .62], [0.3, .66], [1, .73], [2, .80], [3, .87], [5, 1.05], [7, 1.25]]],
  "MJ2955": [4, [[0.1, .63], [0.3, .70], [1, .79], [2, .92], [3, 1.03], [5, 1.32], [7, 1.55]]],
  "TIP41C": [4, [[0.1, .63], [0.3, .69], [1, .79], [2, .89], [4, 1.1], [6, 1.38]]],
  "TIP42C": [4, [[0.1, .63], [0.3, .69], [1, .79], [2, .89], [4, 1.1], [6, 1.38]]],
  "MJL4281A": [5, [[0.01, .532], [0.1, .595], [1, .68], [2, .733], [3, .772], [5, .872], [8, 1.06], [10, 1.13], [15, 1.30]]],
  "MJL4302A": [5, [[0.01, .578], [0.1, .619], [1, .701], [2, .76], [3, .801], [5, .876], [8, 1.04], [10, 1.23]]],
  "MJL21194": [5, [[0.2, .62], [1, .70], [2, .90], [3, 1.0], [5, 1.15], [8, 1.3], [10, 1.4]]],
  "MJL21193": [5, [[0.2, .61], [1, .68], [3, .80], [5, .95], [8, 1.35], [10, 1.6]]],
  "MJL3281A": [5, [[0.1, .64], [1, .72], [3, .82], [5, .90], [8, 1.0], [10, 1.08], [15, 1.45]]],
  "MJL1302A": [5, [[0.1, .62], [1, .70], [3, .80], [5, .88], [8, 1.0], [10, 1.07], [15, 1.45]]],
  "MJ15003": ["sat", [[0.1, .67], [1, .77], [3, .86], [5, .93], [10, 1.13], [15, 1.33]]],
  "MJ15004": ["sat", [[0.1, .65], [1, .78], [3, .90], [5, 1.02], [7, 1.25]]],
  "MJ15024": [4, [[0.15, .68], [1, .72], [2, .77], [3, .82], [5, .92], [8, 1.03], [10, 1.1], [14, 1.3]]],
  "MJ15025": [4, [[0.1, .68], [1, .73], [2, .82], [3, .88], [5, 1.08], [8, 1.6]]],
  "MJE15032": [5, [[0.1, .66], [1, .74], [3, .82], [8, .96]]],
  "MJE15033": [5, [[0.1, .66], [1, .74], [3, .80], [8, .97]]],
  "2SC5200": [5, [[2, .76], [5, .86], [10, 1.0], [15, 1.15]]],
  "2SA1943": [5, [[4, .88], [8, 1.0], [12, 1.25], [15, 1.6]]],
  "2SC4793": [5, [[0.1, .66], [0.5, .72], [1, .75]]],
  "2SA1837": [5, [[0.1, .68], [0.5, .74], [1, .78]]],
  "2SD669A": [5, [[0.001, .53], [0.01, .57], [0.1, .61], [0.5, .68]]],
  "2SB649A": ["sat", [[0.001, .56], [0.01, .63], [0.1, .735], [0.3, .82], [1, 1.03]]],
  "BD139": [2, [[0.001, .59], [0.01, .65], [0.1, .71], [0.5, .80], [1, .86], [1.4, .92]]],
  "BD140": [5, [[0.0025, .60], [0.01, .62], [0.1, .70], [0.5, .79], [1, .84], [1.5, .88]]]
};
// VBE with the base driven by a current IC/10 and the collector by a source: the VCE where IC flows
function vbeSat(k, ic) {
  const pol = L.BJTS[k].pol, run = vc => { const els = [{ id: "vc", kind: "V", nodes: [1, 0], v: pol * vc }, { id: "ib", kind: "I", nodes: [0, 2], i: pol * ic / 10 }];
    let n = 3; L.LIB[pol > 0 ? "npn" : "pnp"].build({ id: "q", params: { model: k } }, pid => ({ C: 1, B: 2, E: 0 })[pid], () => n++, els);
    const r = E.simulate({ nodeCount: n, elements: els }); return { ic: r.dc.devices.q.main.ic, vb: pol * r.dc.nodes[2] }; };
  let lo = 0, hi = 5;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (run(m).ic < ic) lo = m; else hi = m; }
  return run(lo).vb;
}

for (const [k, [vce, pts]] of Object.entries(VBE_CURVES)) {
  test(`${k}: VBE follows the datasheet's typical curve from ${pts[0][0]} A to ${pts[pts.length - 1][0]} A`, () => {
    for (const [ic, typ] of pts) {
      const v = vce === "sat" ? vbeSat(k, ic) : bjtPoint(k, ic, vce).vbe;
      assert.ok(Math.abs(v - typ) <= 0.075, `${k} VBE${vce === "sat" ? "(sat)" : ""} at ${ic} A: ${v.toFixed(3)} V, typical ${typ} V`);
    }
  });
}

// MOSFETs: VGS at drain currents read off the typical transfer curve (25 °C, the datasheet's VDS),
// within 0.3 V; v (VDSS), i (ID at 25 °C), p; cgs = Ciss − Crss and cgd = Crss (pF, typical); pins
const MOS_DATA = {
  "2N7000": { v: 60, i: 0.2, p: 0.4, pins: "SGD" },  // onsemi
  "BS170": { v: 60, i: 0.5, p: 0.83, pins: "DGS" },   // onsemi
  "BS250": { v: 45, i: 0.23, p: 0.83, cgs: 12, cgd: 3, pins: "DGS" },  // Vishay
  "IRF510": { curve: [[0.39, 4.5], [1, 5], [3, 6]], vds: 50, v: 100, i: 5.6, p: 43, pins: "GDS" },  // Vishay
  "IRF540": { curve: [[2.5, 4], [17, 5.2]], vds: 50, v: 100, i: 28, p: 150, pins: "GDS" },
  "IRF820": { curve: [[0.27, 4.5], [1, 5], [1.9, 5.5]], vds: 50, v: 500, i: 2.5, p: 50, cgs: 323, cgd: 37, pins: "GDS" },
  "IRF840": { curve: [[1.34, 4.5], [4.2, 5], [7.6, 5.5]], vds: 50, v: 500, i: 8, p: 125, pins: "GDS" },
  "IRF9540": { curve: [[3, 4], [11, 5.1]], vds: 50, v: 100, i: 19, p: 150, cgs: 1260, cgd: 140, pins: "GDS" },
  "IRF9610": { curve: [[0.48, 5.23], [0.96, 5.7], [1.92, 6.6]], vds: 50, v: 200, i: 1.8, p: 20, cgs: 155, cgd: 15, pins: "GDS" },
  "IRF9640": { curve: [[1, 4.18], [6.6, 5.3], [11.8, 6]], vds: 50, v: 200, i: 11, p: 125, cgs: 1120, cgd: 81, pins: "GDS" },
  "IRFP240": { curve: [[0.84, 4.5], [12, 6]], vds: 50, v: 200, i: 20, p: 150, cgs: 1170, cgd: 130, pins: "GDS" },
  "IRFP250": { curve: [[1.75, 4.5], [5.7, 5], [22, 6]], vds: 50, v: 200, i: 30, p: 190, cgs: 2550, cgd: 250, pins: "GDS" },
  "IRFP460": { curve: [[1, 4], [4.2, 4.5], [12, 5]], vds: 50, v: 500, i: 20, p: 280, cgs: 3850, cgd: 350, pins: "GDS" },
  "IRFP9240": { curve: [[1.66, 4.5], [4.5, 5], [11, 6]], vds: 50, v: 200, i: 12, p: 150, cgs: 1120, cgd: 81, pins: "GDS" },
  "DN2540": { idss: [0.15, null], v: 400, i: 0.5, p: 15, cgd: 1, pins: "GDS" },   // Supertex: IDSS ≥ 150 mA (typ 310)
  "LND150": { idss: [0.001, 0.003], v: 500, i: 0.03, p: 0.74, pins: "SGD" },     // Supertex
  // lateral pairs (Renesas, Exicon): 0.1 A at 0.55 V, 0.8 A at 1.85 V (VDS 10 V), within 0.4 V
  "2SK1058": { curve: [[0.1, 0.55], [0.8, 1.85]], vds: 10, tol: 0.4, v: 160, i: 7, p: 100, cgs: 590, cgd: 10, pins: "GSD" },
  "2SJ162": { curve: [[0.1, 0.55], [0.8, 1.85]], vds: 10, tol: 0.4, v: 160, i: 7, p: 100, cgs: 860, cgd: 40, pins: "GSD" },
  // Toshiba 2SK3767: ID–VDS curves at 20 V (0.4 A at 4.5 V, 1.2 A at 5 V, 1.6 A at 5.25 V); Ciss 320, Crss 30
  "2SK3767": { curve: [[0.4, 4.5], [1.2, 5], [1.6, 5.25]], vds: 20, v: 600, i: 2, p: 25, cgs: 290, cgd: 30, pins: "GDS" },
  "IRFBG30": { v: 1000, i: 3.1, p: 125, pins: "GDS" },   // Vishay
  "IXTP01N100D": { idss: [0.25, null], v: 1000, i: 0.1, p: 25, cgs: 117, cgd: 3, pins: "GDS" },  // IXYS 98809A: ID(on) ≥ 250 mA, Ciss 120, Crss 3
  // IXYS DS98704 Fig. 4: plateau current against VGS
  "IXCP10M45S": { curve: [[0.012, -3], [0.12, -2], [0.4, -1]], vds: 10, v: 450, i: 0.1, p: 40, pins: "GDS" },
  "ECX10N20": { v: 200, i: 8, p: 125, cgd: 10, pins: "GSD" },
  "ECX10P20": { v: 200, i: 8, p: 125, cgd: 10, pins: "GSD" },
  // 3.334.0 (Vishay, ST, Alpha & Omega, onsemi, Wolfspeed, Toshiba): typical transfer curves at 25 °C
  "IRF530": { curve: [[1.2, 4.5], [3.1, 5], [9.5, 6]], vds: 50, v: 100, i: 14, p: 88, cgs: 610, cgd: 60, pins: "GDS" },
  "IRF9530": { curve: [[1.5, 4], [5.6, 5], [13, 6]], vds: 50, v: 100, i: 12, p: 88, cgs: 767, cgd: 93, pins: "GDS" },
  "IRF610": { curve: [[0.115, 4.5], [0.32, 5], [1.37, 6]], vds: 50, v: 200, i: 3.3, p: 36, cgs: 125, cgd: 15, pins: "GDS" },
  "IRF740": { curve: [[0.77, 4.5], [2.2, 5], [10.5, 6]], vds: 50, v: 400, i: 10, p: 125, cgs: 1280, cgd: 120, pins: "GDS" },
  "IRF830": { curve: [[0.32, 4.5], [0.81, 5], [5, 6]], vds: 50, v: 500, i: 4.5, p: 74, cgs: 542, cgd: 68, pins: "GDS" },
  "IRFBC40": { curve: [[1.0, 4.5], [3.4, 5], [13, 6]], vds: 100, v: 600, i: 6.2, p: 125, cgs: 1270, cgd: 30, pins: "GDS" },
  "IRFBE30": { curve: [[0.22, 4.5], [1.0, 5], [5.2, 6]], vds: 100, v: 800, i: 4.1, p: 125, cgs: 1110, cgd: 190, pins: "GDS" },
  "IRFZ44": { curve: [[11, 4.5], [22, 5], [49, 6]], vds: 25, v: 60, i: 50, p: 150, cgs: 1730, cgd: 170, pins: "GDS" },
  "IRLZ44": { curve: [[6.9, 2.5], [21.5, 3]], vds: 25, v: 60, i: 50, p: 150, cgs: 3100, cgd: 200, pins: "GDS" },
  "IRFP140": { curve: [[6.4, 4.5], [14, 5], [29, 6]], vds: 50, v: 100, i: 31, p: 180, cgs: 1590, cgd: 110, pins: "GDS" },
  "IRFP9140": { curve: [[5.4, 4.5], [10.5, 5], [22, 6]], vds: 50, v: 100, i: 21, p: 180, cgs: 1260, cgd: 140, pins: "GDS" },
  "STP5NK100Z": { curve: [[0.3, 5.0], [1.4, 5.5], [4.9, 6.0]], vds: 25, v: 1000, i: 3.5, p: 125, cgs: 1133, cgd: 21, pins: "GDS" },
  "STF3N80K5": { curve: [[0.19, 6], [0.82, 7], [2.0, 8]], vds: 20, v: 800, i: 2.5, p: 20, cgs: 129, cgd: 1, pins: "GDS" },
  "AO3400": { curve: [[0.44, 1.5], [4, 1.7], [7.1, 1.8]], vds: 5, v: 30, i: 5.8, p: 1.4, cgs: 580, cgd: 50, pins: "GSD" },
  "BSS138": { curve: [[0.15, 2.0], [0.29, 2.2], [0.5, 2.45]], vds: 10, v: 50, i: 0.22, p: 0.36, cgs: 21, cgd: 6, pins: "GSD" },
  "C2M0280120D": { curve: [[1.95, 8], [4.6, 10], [8, 11]], vds: 20, v: 1200, i: 10, p: 69.4, cgs: 263, cgd: 4, pins: "GDS" },
  "2SK3878": { curve: [[1.4, 4.5], [4.4, 5], [9.6, 5.5]], vds: 20, v: 900, i: 9, p: 150, cgs: 2155, cgd: 45, pins: "GDS" },
  // USSR: threshold (VGS at 1 mA, VDS 10 V) in Uпор, transconductance S ≥ the table's at its current (VDS 20 V), rDS(on) at 10 V
  "KP501A": { vth: [1, 3], gfs: [0.1, 0.1], v: 240, i: 0.18, p: 0.5, pins: "GDS" },
  "KP505A": { vth: [0.8, 2], gfs: [0.5, 0.5], rds: 0.3, v: 50, i: 1.4, p: 1, pins: "SDG" },
  "KP707V1": { curve: [[0.22, 4.5], [1.0, 5], [5.2, 6]], vds: 100, vth: [2, 5], gfs: [1.6, 3], rds: 3, v: 800, i: 3, p: 55, cgd: 95, pins: "SDG" },
  "KP809A1": { vth: [1.5, 5], gfs: [1.5, 3], rds: 0.3, v: 400, i: 9.6, p: 50, cgd: 220, pins: "GDS" },
  // 3.341.0 (the figures Andrey sent): threshold (VGS at 1 mA) inside the grade's range, gfs at the sheet's current
  // (the laterals: VGS at 100 mA inside the VGS(off) range), depletion IDSS; Ciss − Crss, Crss
  "2SK2013": { vth: [1.4, 2.8], gfs: [0.6, 0.3], v: 180, i: 1, p: 25, cgs: 165, cgd: 45, pins: "GDS" },
  "2SK1530": { vth: [1.4, 2.8], gfs: [4.5, 3], v: 200, i: 12, p: 150, cgs: 800, cgd: 100, pins: "GDS" },
  "2SJ201": { v: 200, i: 12, p: 150, cgs: 1270, cgd: 230, pins: "GDS" },
  "2SK2221": { curve: [[0.1, 0.8]], vds: 10, tol: 0.65, gfs: [1, 3], v: 200, i: 8, p: 100, cgs: 585, cgd: 15, pins: "GDS" },
  "2SJ352": { v: 200, i: 8, p: 100, cgs: 780, cgd: 20, pins: "GDS" },
  "BUZ900": { curve: [[0.1, 0.8]], vds: 10, tol: 0.7, gfs: [0.7, 3], v: 160, i: 8, p: 125, cgs: 585, cgd: 15, pins: "GSD" },
  "BUZ905": { v: 160, i: 8, p: 125, cgs: 880, cgd: 20, pins: "GSD" },
  "FQP30N06": { vth: [2, 4], gfs: [13, 16], v: 60, i: 30, p: 79, cgs: 725, cgd: 75, pins: "GDS" },
  "FQP27P06": { v: 60, i: 27, p: 120, cgs: 955, cgd: 145, pins: "GDS" },
  "FQA28N15": { vth: [2, 4], gfs: [20, 14], v: 150, i: 28, p: 200, cgs: 1560, cgd: 90, pins: "GDS" },
  "FQA36P15": { v: 150, i: 36, p: 290, cgs: 2220, cgd: 180, pins: "GDS" },
  "IXTP16N25L2": { vth: [2.5, 4.5], gfs: [4.5, 8], v: 250, i: 16, p: 150, cgs: 1385, cgd: 45, pins: "GDS" },
  "IXTP3N50D2": { idss: [3, null], v: 500, i: 3, p: 100, cgs: 802, cgd: 18, pins: "GDS" },
  "IXTP08N50D2": { idss: [0.8, null], v: 500, i: 0.8, p: 30, cgs: 252, cgd: 8, pins: "GDS" }
};

test("every MOSFET in the library has its datasheet here", () => {
  assert.deepEqual(Object.keys(L.MOSFETS).sort(), Object.keys(MOS_DATA).sort());
});

for (const [k, d] of Object.entries(MOS_DATA)) {
  test(`${k}: transfer curve, ratings, capacitances and pins against the datasheet`, () => {
    const m = L.MOSFETS[k];
    for (const [id, vgs] of d.curve || []) {
      const v = vgsFor(k, id, d.vds);
      assert.ok(Math.abs(v - vgs) <= (d.tol || 0.3), `${k} VGS at ${id} A: ${v.toFixed(2)} V, datasheet curve ${vgs} V`);
    }
    if (d.vth) { const v = vgsFor(k, 1e-3, 10); assert.ok(v >= d.vth[0] && v <= d.vth[1], `${k} VGS at 1 mA ${v.toFixed(2)} V, threshold ${d.vth}`); }
    if (d.gfs) { const v = vgsFor(k, d.gfs[1], 20), g = (fetAt(k, 20, v + 0.01) - fetAt(k, 20, v)) / 0.01; assert.ok(g >= d.gfs[0], `${k} gfs ${g.toFixed(2)} S at ${d.gfs[1]} A`); }
    if (d.rds) { const r = 0.1 / fetAt(k, 0.1, 10); assert.ok(r <= d.rds, `${k} rDS(on) ${r.toFixed(3)} Ω at 10 V`); }
    if (d.idss) { const i = fetAt(k, 25, 0); assert.ok(i >= d.idss[0] && (d.idss[1] == null || i <= d.idss[1]), `${k} IDSS ${(i * 1e3).toFixed(1)} mA`); }
    for (const f of ["v", "i", "p"]) assert.equal(m[f], d[f], `${k} ${f}`);
    if (d.cgs != null) assert.equal(Math.round(m.cgs / pf), d.cgs, `${k} cgs`);
    if (d.cgd != null) assert.equal(Math.round(m.cgd / pf), d.cgd, `${k} cgd`);
    assert.equal(B.PINOUT[k][0], d.pins, `${k} pin order`);
  });
}

// JFETs: IDSS range (A), VGS(off) range (V, magnitude), rds(on) maximum (Ω), ratings, capacitances, pins
const JFET_DATA = {
  "J201": { idss: [0.2e-3, 1e-3], voff: [0.3, 1.5], v: 40, pins: "DSG" },  // Central, Fairchild
  "J113": { idss: [2e-3, null], voff: [0.5, 3], rds: 100, v: 35, cgs: 4, cgd: 3, pins: "DSG" },  // Vishay, onsemi
  "2N4416": { idss: [5e-3, 15e-3], voff: [2.5, 6], v: 30, cgs: 3.2, cgd: 0.8, pins: "SDG" },  // Ciss 4 pF − Crss 0.8 pF (Vishay / Central class)
  "J310": { idss: [24e-3, 60e-3], voff: [2, 6.5], v: 25, cgs: 4.3, cgd: 1.8, pins: "DSG" },  // onsemi
  "2N5457": { idss: [1e-3, 5e-3], voff: [0.5, 6], v: 25, pins: "DSG" },  // onsemi
  "MPF102": { idss: [2e-3, 20e-3], voff: [0, 8], v: 25, p: 0.35, pins: "DSG" },  // onsemi
  "2SK170": { idss: [6e-3, 12e-3], voff: [0.2, 1.5], v: 40, pins: "DGS" },  // Toshiba, BL
  "LSK170B": { idss: [6e-3, 12e-3], voff: [0.2, 2], v: 40, pins: "DGS" },  // Linear Systems
  "2SK30A": { idss: [1.2e-3, 3e-3], voff: [0.4, 5], v: 50, pins: "SGD" },  // Toshiba, Y
  "J175": { idss: [7e-3, 70e-3], voff: [3, 6], rds: 125, v: 30, cgs: 15, pins: "DGS" },  // Vishay, onsemi
  "2N5460": { idss: [1e-3, 5e-3], voff: [0.75, 6], v: 40, cgd: 1, pins: "SDG" },  // onsemi
  "2SJ74": { idss: [6e-3, 12e-3], voff: [0.15, 2], v: 25, cgs: 73, pins: "DGS" },  // Toshiba, BL
  "2N5458": { idss: [2e-3, 9e-3], voff: [1, 7], v: 25, p: 0.31, cgs: 3, cgd: 1.5, pins: "DSG" },  // onsemi: Ciss 4.5, Crss 1.5
  "J111": { idss: [20e-3, null], voff: [3, 10], rds: 30, v: 35, p: 0.35, cgs: 5, cgd: 5, pins: "DSG" },  // onsemi
  "J112": { idss: [5e-3, null], voff: [1, 5], rds: 50, v: 35, p: 0.35, cgs: 5, cgd: 5, pins: "DSG" },  // onsemi
  "BF245A": { idss: [2e-3, 6.5e-3], vgs: [0.4, 2.2], voff: [0.5, 8], v: 30, p: 0.35, cgs: 2.3, cgd: 0.7, pins: "GSD" },  // onsemi: Ciss 3, Crss 0.7
  "BF245B": { idss: [6e-3, 15e-3], vgs: [1.6, 3.8], voff: [0.5, 8], v: 30, p: 0.35, pins: "GSD" },  // onsemi
  "BF245C": { idss: [12e-3, 25e-3], vgs: [3.2, 7.5], voff: [0.5, 8], v: 30, p: 0.35, pins: "GSD" },  // onsemi
  "BF256B": { idss: [6e-3, 13e-3], vgs: [0.5, 7.5], voff: [0.5, 8], gfs: 4.5e-3, v: 30, p: 0.35, pins: "GSD" },  // onsemi
  "2N3819": { idss: [2e-3, 20e-3], vgs: [0.5, 7.5], voff: [0, 8], gfs: [2e-3, 6.5e-3], v: 25, p: 0.36, cgs: 4, cgd: 4, pins: "DGS" },  // Central: Ciss ≤ 8, Crss ≤ 4
  // USSR reference tables (rudatasheet.ru): Uотс, Iс нач, S at 10 V (КП302 7 V, КП103 5 V)
  "KP303V": { idss: [0, 5e-3], voff: [1, 4], gfs: [2e-3, 5e-3], v: 30, p: 0.2, pins: "SDG" },
  "KP303E": { idss: [0, 20e-3], voff: [0, 8], gfs: [4e-3, null], v: 30, p: 0.2, pins: "SDG" },
  "KP302A": { idss: [0, 24e-3], voff: [1, 5], gfs: [5e-3, 12e-3], v: 10, p: 0.3, pins: "SDG" },
  "KP302B": { idss: [0, 43e-3], voff: [2.5, 7], gfs: [7e-3, 14e-3], rds: 150, v: 10, p: 0.3, pins: "SDG" },
  "KP307B": { idss: [0, 15e-3], voff: [1, 5], gfs: [5e-3, 10e-3], v: 27, p: 0.25, pins: "SDG" },
  "KP307D": { idss: [8e-3, 24e-3], voff: [1.5, 6], gfs: [6e-3, 12e-3], v: 27, p: 0.25, pins: "SDG" },
  "KP307E": { idss: [0, 5e-3], voff: [0, 2.5], gfs: [3e-3, 8e-3], v: 27, p: 0.25, pins: "SDG" },
  "KP103ZH": { idss: [0.35e-3, 3.8e-3], voff: [0.5, 2.2], gfs: [0.5e-3, 2.8e-3], v: 10, p: 0.012, pins: "SDG" },
  "KP103L": { idss: [1.8e-3, 6.6e-3], voff: [2, 6], gfs: [1.8e-3, 3.8e-3], v: 12, p: 0.066, pins: "SDG" },
  "KP103M": { idss: [3e-3, 12e-3], voff: [2.8, 7], gfs: [1.3e-3, 4.4e-3], v: 10, p: 0.12, pins: "SDG" },
  // 3.341.0 (Toshiba / Linear Systems / NXP figures Andrey sent): the grade's IDSS, VGS(off), Yfs at VGS = 0 within 25 %
  "2SK117-Y": { idss: [1.2e-3, 3e-3], voff: [0.2, 1.5], gfs: [6.8e-3, 11.3e-3], v: 50, p: 0.3, cgs: 10, cgd: 3, pins: "DGS" },
  "2SK117-GR": { idss: [2.6e-3, 6.5e-3], voff: [0.2, 1.5], gfs: [11.3e-3, 18.8e-3], v: 50, p: 0.3, cgs: 10, cgd: 3, pins: "DGS" },
  "2SK117-BL": { idss: [6e-3, 14e-3], voff: [0.2, 1.5], gfs: [16.5e-3, 27.5e-3], v: 50, p: 0.3, cgs: 10, cgd: 3, pins: "DGS" },
  "2SK209-GR": { idss: [2.6e-3, 6.5e-3], voff: [0.2, 1.5], gfs: [11.3e-3, 18.8e-3], v: 50, p: 0.2, pins: "DSG" },
  "2SK209-BL": { idss: [6e-3, 14e-3], voff: [0.2, 1.5], gfs: [16.5e-3, 27.5e-3], v: 50, p: 0.2, pins: "DSG" },
  "2SK369-GR": { idss: [5e-3, 10e-3], voff: [0.3, 1.2], gfs: [20e-3, null], v: 40, p: 0.4, cgs: 50, cgd: 15, pins: "DGS" },
  "2SK369-BL": { idss: [8e-3, 16e-3], voff: [0.3, 1.2], gfs: [30e-3, 50e-3], v: 40, p: 0.4, cgs: 50, cgd: 15, pins: "DGS" },
  "2SK369-V": { idss: [14e-3, 30e-3], voff: [0.3, 1.2], gfs: [20e-3, null], v: 40, p: 0.4, pins: "DGS" },
  "2SK246-GR": { idss: [2.6e-3, 6.5e-3], voff: [0.7, 6], gfs: [1.5e-3, 3.5e-3], v: 50, p: 0.3, cgs: 6.8, cgd: 2.2, pins: "DGS" },
  "2SK246-BL": { idss: [6e-3, 14e-3], voff: [0.7, 6], gfs: [1.5e-3, 3.5e-3], v: 50, p: 0.3, pins: "DGS" },
  "2SJ103-GR": { idss: [2.6e-3, 6.5e-3], voff: [0.3, 6], gfs: [3e-3, 5e-3], v: 50, p: 0.3, cgs: 14.4, cgd: 3.6, pins: "DGS" },
  "2SJ103-BL": { idss: [6e-3, 14e-3], voff: [0.3, 6], gfs: [1.5e-3, null], v: 50, p: 0.3, pins: "DGS" },
  "LSK389A": { idss: [2.6e-3, 6.5e-3], voff: [0.3, 2.4], v: 40, cgs: 20, cgd: 5, pins: "DSG" },
  "LSK389B": { idss: [6e-3, 12e-3], voff: [0.3, 2.4], v: 40, pins: "DSG" },
  "LSK389C": { idss: [10e-3, 20e-3], voff: [0.3, 2.4], v: 40, pins: "DSG" },
  "LSK389D": { idss: [17e-3, 30e-3], voff: [0.3, 2.4], v: 40, pins: "DSG" },
  "BF862": { idss: [10e-3, 25e-3], voff: [0.3, 1.2], v: 20, p: 0.25, cgs: 8.1, cgd: 1.9, pins: "DSG" }
};

test("every JFET in the library has its datasheet here", () => {
  assert.deepEqual(Object.keys(L.JFETS).sort(), Object.keys(JFET_DATA).sort());
});

for (const [k, d] of Object.entries(JFET_DATA)) {
  test(`${k}: IDSS, cut-off, on-resistance, ratings and pins against the datasheet`, () => {
    const m = L.JFETS[k], idss = fetAt(k, 15, 0), voff = Math.abs(m.vto), rds = 0.05 / fetAt(k, 0.05, 0);
    assert.ok(idss >= d.idss[0] && (d.idss[1] == null || idss <= d.idss[1]), `${k} IDSS ${(idss * 1e3).toFixed(2)} mA`);
    assert.ok(voff >= d.voff[0] && voff <= d.voff[1], `${k} VGS(off) ${voff} V`);
    if (d.rds) assert.ok(rds <= d.rds, `${k} rds(on) ${rds.toFixed(0)} Ω, datasheet max ${d.rds} Ω`);
    // VGS at 200 µA (VDS 15 V) inside its range; the forward transfer admittance at VGS = 0 (VDS 10 V)
    if (d.vgs) { let lo = 0, hi = voff; for (let i = 0; i < 40; i++) { const g = (lo + hi) / 2; if (fetAt(k, 15, -g) > 200e-6) lo = g; else hi = g; } assert.ok(lo >= d.vgs[0] && lo <= d.vgs[1], `${k} VGS at 200 µA ${lo.toFixed(2)} V`); }
    if (d.gfs) { const [g0, g1] = Array.isArray(d.gfs) ? d.gfs : [d.gfs, null], g = (fetAt(k, 10, 0) - fetAt(k, 10, -0.01)) / 0.01; assert.ok(g >= g0 && (g1 == null || g <= g1), `${k} gfs ${(g * 1e3).toFixed(2)} mS`); }
    for (const f of ["v", "p"]) if (d[f] != null) assert.equal(m[f], d[f], `${k} ${f}`);
    if (d.cgs != null) assert.equal(+(m.cgs / pf).toFixed(2), d.cgs, `${k} cgs`);
    if (d.cgd != null) assert.equal(+(m.cgd / pf).toFixed(2), d.cgd, `${k} cgd`);
    assert.equal(B.PINOUT[k][0], d.pins, `${k} pin order`);
  });
}

test("metal cans are drawn from the top: pin 1 at the right, the tab beside it at the lower right", () => {
  for (const name of ["TO-18-EBC", "TO-1-EBC", "TO-5-EBC", "MP-EBC"]) {
    const fp = B.footprint(name), p = n => fp.pads.find(q => q.num === n || q.num === String(n));
    assert.ok(p(1).x > 0 && p(3).x < 0 && p(2).y < 0, `${name}: pad 1 right, pad 2 at the top, pad 3 left`);
    const tab = fp.silk.find(s => s.t === "line");
    assert.ok(tab.x1 > 0 && tab.y1 > 0, `${name}: the tab mark at the lower right`);
  }
});
