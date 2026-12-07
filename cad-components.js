/* =============================================================================
   CAD COMPONENT LIBRARY
   Geometry (pins on a 10 px grid), schematic symbols, inspector fields and the
   mapping of each part to solver elements (see sim-engine.js).
   Depends on: tube-db.js (TUBE_DATABASE), sim-engine.js (TubeSimEngine)
   ============================================================================= */
(function (root) {
  "use strict";
  // the title block's Rev. field: "auto" shows the revision the sheet came from (File ▾ → Revisions…: r5, r5+ once changed since)
  const revOf = v => (/^\s*auto\s*$/i.test(String(v || "")) ? (root.CadRevLabel || "–") : v);

  // ---------------------------------------------------------------------------
  // Engineering-notation helpers: "4.7k" <-> 4700
  // ---------------------------------------------------------------------------
  const SI = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, meg: 1e6, G: 1e9 };
  function parseEng(text) {
    if (typeof text === "number") return text;
    const s = String(text).trim().replace(",", ".").replace(/\s+/g, "");
    const m = s.match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)(meg|[pnuµmkKMG])?/i);
    if (!m) return NaN;
    let v = parseFloat(m[1]);
    if (m[2]) {
      const key = m[2].toLowerCase() === "meg" ? "meg" : (m[2] === "M" ? "M" : (m[2] === "m" ? "m" : m[2]));
      v *= SI[key] !== undefined ? SI[key] : SI[key.toLowerCase()];
    }
    return v;
  }
  function fmtEng(v, unit, digits) {
    if (v === undefined || v === null || !isFinite(v)) return "—";
    // solver round-off (e.g. 4e-16 V) reads as zero; capacitance and inductance go down to pico
    if (Math.abs(v) < (unit === "F" || unit === "H" ? 1e-15 : 1e-9)) v = 0;
    const a = Math.abs(v);
    const steps = [[1e9, "G"], [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"]];
    if (a === 0) return "0" + (unit || "");
    for (const [f, p] of steps) {
      if (a >= f * 0.9995) {
        const n = v / f;
        const d = digits !== undefined ? digits : (Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 10 ? 1 : 2);
        return parseFloat(n.toFixed(d)) + p + (unit || "");
      }
    }
    return v.toExponential(2) + (unit || "");
  }

  // ---------------------------------------------------------------------------
  // Loudspeakers: typical drivers (look up your own driver's datasheet for exact values)
  // ---------------------------------------------------------------------------
  const SPEAKER_PRESETS = [
    { id: "g12-8", name: "12″ guitar speaker, 8 Ω (typical)", r: 8, re: 6.4, le: 0.5e-3, fs: 80, qms: 5.5, qes: 0.7 },
    { id: "g12-16", name: "12″ guitar speaker, 16 Ω (typical)", r: 16, re: 13.2, le: 1e-3, fs: 80, qms: 5.5, qes: 0.7 },
    { id: "g12-4", name: "12″ guitar speaker, 4 Ω (typical)", r: 4, re: 3.4, le: 0.25e-3, fs: 80, qms: 5.5, qes: 0.65 },
    { id: "g10-8", name: "10″ guitar speaker, 8 Ω (typical)", r: 8, re: 6.0, le: 0.4e-3, fs: 95, qms: 5, qes: 0.65 },
    { id: "hf8-8", name: "8″ full-range hi-fi, 8 Ω (typical)", r: 8, re: 6.2, le: 0.25e-3, fs: 50, qms: 3.5, qes: 0.45 },
    { id: "w10-8", name: "10″ hi-fi woofer, 8 Ω (typical)", r: 8, re: 5.8, le: 1.2e-3, fs: 30, qms: 4, qes: 0.4 },
    // named guitar speakers. Jensen's spec sheets give the full Thiele–Small set (free air, C12N and
    // P12N, 8 and 16 Ω); Celestion publishes only Fs 75 Hz and Re 6.7 / 13.1 Ω for the G12M
    // Greenback, so its Q and Le are the typical 12″ guitar values above
    { id: "c12n-8", name: "Jensen C12N, 8 Ω (12″, ceramic, 50 W)", r: 8, re: 6.05, le: 0.9e-3, fs: 113, qms: 7.52, qes: 1.18 },
    { id: "c12n-16", name: "Jensen C12N, 16 Ω (12″, ceramic, 50 W)", r: 16, re: 12.5, le: 1.55e-3, fs: 110, qms: 6.84, qes: 1.25 },
    { id: "p12n-8", name: "Jensen P12N, 8 Ω (12″, alnico, 50 W)", r: 8, re: 6.03, le: 0.87e-3, fs: 90, qms: 4.36, qes: 0.94 },
    { id: "p12n-16", name: "Jensen P12N, 16 Ω (12″, alnico, 50 W)", r: 16, re: 12, le: 1.05e-3, fs: 91, qms: 5.77, qes: 0.98 },
    { id: "g12m-8", name: "Celestion G12M Greenback, 8 Ω (12″, 25 W)", r: 8, re: 6.7, le: 0.5e-3, fs: 75, qms: 5.5, qes: 0.7 },
    { id: "g12m-16", name: "Celestion G12M Greenback, 16 Ω (12″, 25 W)", r: 16, re: 13.1, le: 1e-3, fs: 75, qms: 5.5, qes: 0.7 },
    // headphones: dynamic drivers, a small impedance peak at their resonance (the impedance
    // plots of typical models: 32 Ω portable, 250 Ω and 300 Ω studio / hi-fi, 600 Ω vintage)
    { id: "hp32", name: "Headphones, 32 Ω (portable, closed)", r: 32, re: 30, le: 20e-6, fs: 100, qms: 2, qes: 6 },
    { id: "hp250", name: "Headphones, 250 Ω (studio, closed)", r: 250, re: 240, le: 0.3e-3, fs: 80, qms: 1.5, qes: 3.2 },
    { id: "hp300", name: "Headphones, 300 Ω (hi-fi, open)", r: 300, re: 300, le: 0.5e-3, fs: 95, qms: 2, qes: 2.7 },
    { id: "hp600", name: "Headphones, 600 Ω (vintage studio)", r: 600, re: 580, le: 1e-3, fs: 80, qms: 1.5, qes: 4.5 }
  ];
  /** The electrical equivalent of a Thiele–Small driver: Re, Le in series, then Res ‖ Lces ‖ Ces */
  function speakerTS(p) {
    const re = Math.max(+p.re || 0.1, 0.05), fs = Math.max(+p.fs || 50, 1), qes = Math.max(+p.qes || 0.5, 0.01), qms = Math.max(+p.qms || 5, 0.01), w = 2 * Math.PI * fs;
    return { re, le: Math.max(+p.le || 0, 0), res: re * qms / qes, lces: re / (w * qes), ces: qes / (w * re) };
  }
  /** Impedance of a speaker at f: [|Z|, phase in degrees] */
  function speakerZ(p, f) {
    if (p.model !== "ts") return [Math.max(p.r, 0.1), 0];
    const m = speakerTS(p), w = 2 * Math.PI * f;
    // motional admittance Y = 1/Res + 1/(jωL) + jωC
    const yr = 1 / m.res, yi = w * m.ces - 1 / (w * m.lces), d = yr * yr + yi * yi;
    const zr = m.re + yr / d, zi = w * m.le - yi / d;
    return [Math.hypot(zr, zi), Math.atan2(zi, zr) * 180 / Math.PI];
  }

  // ---------------------------------------------------------------------------
  // Tube catalog from the shared database
  // ---------------------------------------------------------------------------
  // The "Socket" choices for a base: any socket (the generic footprint), then the shop's sockets,
  // the ones that solder into the board first, then those that sit on the chassis (wired)
  const SOCKET_MOUNT = { pcb: "PCB mount", chassis: "chassis mount", bottom: "under-chassis mount", panel: "panel mount" };
  function socketOptions(base) {
    const all = (root.TUBE_SOCKETS || []).filter(s => base && s.base === base);
    const row = s => [s.id, `${s.name || s.id}${s.gold ? ` / ${s.gold}` : ""} · ${s.mat}, ${SOCKET_MOUNT[s.mount]}${s.screw ? `, screws ${s.screw} mm` : ""}${s.cut ? `, cut-out Ø${s.cut}` : ""}${s.note ? ` (${s.note})` : ""}`];
    return [["", "Any socket (generic footprint)"],
      ...all.filter(s => s.body).map(s => [...row(s), "On the board: footprint and 3D model"]),
      ...all.filter(s => !s.body).map(s => [...row(s), "On the chassis or a panel: wired to the board"])];
  }
  function tubeByName(name) {
    return (root.TUBE_DATABASE || []).find(t => t.commonName === name) || null;
  }
  // A tube's cathode warm-up for the power-on transient (sim-engine.js cathodeWarm): the time
  // constant tau (s) of its cathode's temperature, from its heater power Ph = Vh · Ih and the
  // kind of cathode, rather than from a datasheet (which seldom gives one):
  //   directly heated filament (5U4G, 5Ц3С, 5Y3, 2A3, 300B, 845):  0.8 + 0.25 · Ih, 1–2 s
  //   standard indirectly heated (12AX7, 6V6, EL84):                4 + 1.2 · √Ph,  5–8 s
  //   heavy indirectly heated, a power tube or rectifier of 5 W of heater or more (EL34, KT88, 6L6GC):
  //                                                                 5 + 0.5 · Ph,   8–12 s
  //   slow-start rectifiers and dampers (GZ34 / 5AR4, 6Д22С):        5 + 0.5 · Ph,   10–15 s
  // (silicon diodes have no cathode: instant). A part's own warmTau (s, the inspector's Warm-up
  // time constant) overrides it. emit: the emission of the hot cathode (A), 12 times its rated
  // cathode (or rectified) current; peak: the rated peak current per anode (A), the handbook's or
  // about 3 times the rated DC current.
  function warmupClass(t) {
    const ph = (+t.vh || 6.3) * (+t.ih || 0.3);
    if (t.directlyHeated) return { cls: "directly heated filament", ph, tau: Math.min(2, Math.max(1, 0.8 + 0.25 * (+t.ih || 0.3))) };
    if (t.slowWarm) return { cls: "slow-start cathode", ph, tau: Math.min(15, Math.max(10, 5 + 0.5 * ph)) };
    if ((t.category === "power" || t.category === "rectifier") && ph >= 5) return { cls: "heavy indirectly heated cathode", ph, tau: Math.min(12, Math.max(8, 5 + 0.5 * ph)) };
    return { cls: "indirectly heated cathode", ph, tau: Math.min(8, Math.max(5, 4 + 1.2 * Math.sqrt(ph))) };
  }
  // A valve's hardware. Shields: the spring-loaded can that clips into a skirted B9A or B7G socket,
  // in the standard heights (1-3/4", 1-15/16", 2-3/8": 44, 49, 60 mm), the first that covers the
  // bulb. Retainers: a big or hot valve held in its socket (octal, magnoval, UX4, a noval power
  // valve), by a spring from the chassis or a clamp ring round the base. Top caps: the connector
  // for the anode (or a damper's cathode) on top: 9/16" (14.3 mm) on the big transmitting
  // valves (811A, 572B, 813), 1/4" on sweep tubes and the like (RF Parts' sizes)
  const SHIELD_H = [[44, '1-3/4"'], [49, '1-15/16"'], [60, '2-3/8"']];
  function tubeHardware(t) {
    const base = t && root.tubeSocketBase ? root.tubeSocketBase(t) : null, b = (t && t.bulb) || {};
    const cap = t && /top cap/i.test(t.socket || "") ? (/^(811A|813|572B)$/.test(t.commonName) ? '9/16"' : '1/4"') : null;
    const sh = (base === "B9A" || base === "B7G") && !cap ? SHIELD_H.find(([h]) => h >= (b.h || (base === "B9A" ? 49 : 44))) : null;
    const retainer = base === "OCTAL" || base === "B9D" || base === "UX4" || (!!t && t.category === "power" && base !== "B7G");
    return { base, cap, shield: sh ? sh[1] : null, shieldH: sh ? sh[0] : 0, retainer: !!retainer };
  }
  function tubeWarmup(t, c) {
    if (!t) return null;
    const dh = !!t.directlyHeated, ik = (+t.ikMax > 0 ? +t.ikMax : 50) / 1000, w = warmupClass(t), own = c && +c.params.warmTau;
    const bookPk = t.book && t.book.limits && +t.book.limits.i_peak_ma;
    return { tau: own > 0 ? own : Math.round(w.tau * 10) / 10, auto: Math.round(w.tau * 10) / 10, own: own > 0, cls: w.cls, ph: w.ph,
      emit: 12 * ik, rated: ik, peak: bookPk > 0 ? bookPk / 1000 : 3 * ik, peakFromBook: bookPk > 0, directly: dh };
  }
  // two diodes with their own cathodes (6AL5 / 6Х2П): each is a section, VL1.1 and VL1.2, as a dual triode's
  const twinDiode = t => !!(t && t.category === "rectifier" && t.pinout && t.pinout.some(p => p.sym === "K1") && t.pinout.some(p => p.sym === "K2"));
  // a single-anode rectifier (a TV damper diode, the 6Ц13П): one anode on its symbol, no second
  const halfWave = t => !!(t && t.category === "rectifier" && t.pinout && (!t.pinout.some(p => p.sym === "A2") || twinDiode(t)));
  function tubeKind(t) {
    if (!t) return "triode";
    if (t.category === "rectifier") return "rectifier";
    return t.koren.Pentode ? "pentode" : "triode";
  }

  // ---------------------------------------------------------------------------
  // Real power transformers: Hammond 300 series, from each part's drawing
  // (hammfg.com/files/parts/pdf/<model>.pdf). All have two 120 V primaries
  // tapped at 100 / 110 / 120 V, a centre-tapped HV winding with a 50 V bias
  // tap, and heater windings (listed, not simulated).
  //   [rated V per HV half under load, rated mA, no-load V across the whole HV
  //    winding and from the centre tap to the bias tap (120 V on one primary,
  //    60 Hz), max excitation mA at 120 V 60 Hz, DCR of the two primaries and of
  //    the whole HV winding (Ω, 20 °C), heaters]
  // ---------------------------------------------------------------------------
  const HAMMOND = {
    "369AX": [125, 115, 270.4, 50.06, 80, 19.45, 21.36, 86.39, "6.3 V CT 2 A"],
    "369BX": [150, 86, 322.6, 50.06, 80, 19.45, 21.36, 129.9, "6.3 V CT 2 A"],
    "369EX": [190, 75, 417.7, 50.06, 80, 19.45, 21.36, 264.5, "6.3 V CT 2.5 A"],
    "369JX": [250, 69, 549.7, 50.06, 80, 19.45, 21.36, 353.4, "6.3 V CT 2.5 A"],
    "370AX": [240, 58, 520.1, 50.06, 80, 19.45, 21.36, 333.2, "6.3 V CT 2.5 A"],
    "370BX": [275, 58, 601.4, 49.96, 71, 18.26, 19.62, 434.8, "5 V CT 2 A, 6.3 V CT 2 A"],
    "370CX": [275, 75, 608.8, 50.0, 77, 14.39, 15.81, 361.3, "6.3 V CT 0.6 A, 6.3 V CT 2.5 A"],
    "370DX": [275, 104, 605.3, 50.02, 85, 11.97, 12.94, 232.8, "5 V CT 2 A, 6.3 V CT 3 A"],
    "370EX": [275, 144, 595.2, 50.06, 236.4, 5.843, 6.294, 138.1, "5 V CT 3 A, 6.3 V CT 4 A"],
    "370FX": [275, 173, 586.3, 50.13, 132, 4.541, 4.902, 106.0, "5 V CT 3 A, 6.3 V CT 5 A"],
    "370HX": [275, 230, 581.8, 51.84, 221, 3.075, 3.328, 71.2, "5 V CT 3 A, 6.3 V CT 6 A"],
    "370JX": [250, 161, 520.6, 52.44, 208, 3.124, 3.382, 64.46, "5 V CT 3 A, 6.3 V CT 6 A"],
    "370KX": [250, 322, 528.0, 52.8, 232, 2.501, 2.726, 42.43, "5 V CT 6 A, 6.3 V CT 6 A"],
    "370LX": [275, 460, 574.1, 52.35, 387, 1.118, 1.247, 26.81, "5 V CT 6 A, 6.3 V CT 9 A"],
    "372BX": [300, 115, 646.3, 50.12, 128.4, 7.915, 8.652, 208.8, "5 V CT 2 A, 6.3 V CT 3 A"],
    "372DX": [300, 144, 648.0, 50.06, 236.4, 5.843, 6.294, 121.4, "5 V CT 3 A, 6.3 V CT 4 A"],
    "372FX": [300, 173, 641.0, 50.13, 132, 4.541, 4.902, 116.4, "5 V CT 3 A, 6.3 V CT 5 A"],
    "372HX": [300, 230, 650.8, 50.0, 253.2, 3.652, 3.968, 77.16, "5 V CT 3 A, 6.3 V CT 6 A"],
    "372JX": [300, 288, 629.2, 52.17, 86.4, 1.957, 2.141, 49.74, "5 V CT 4 A, 6.3 V CT 8 A"],
    "373BX": [350, 201, 740.6, 52.19, 150, 3.687, 4.007, 89.1, "5 V CT 3 A, 6.3 V CT 5 A"],
    "373DX": [350, 104, 760.5, 50.03, 151.2, 7.533, 8.099, 229.7, "5 V CT 2 A, 6.3 V CT 3 A"],
    "373EX": [325, 345, 679.5, 52.6, 294, 1.505, 1.66, 42.11, "5 V CT 6 A, 6.3 V CT 9 A"],
    "373FX": [325, 460, 676.7, 52.46, 400, 1.05, 1.137, 28.6, "5 V CT 6 A, 6.3 V CT 9 A"],
    "374AX": [360, 138, 775.2, 50.06, 236.4, 5.843, 6.294, 146.5, "5 V CT 3 A, 6.3 V CT 3.5 A"],
    "374BX": [375, 201, 794.7, 53.34, 160, 3.8, 4.2, 104.0, "5 V CT 3 A, 6.3 V CT 6 A"]
  };
  // Real single-ended output transformers: Hammond 125SE "universal" series, from
  // each part's drawing (hammfg.com/files/parts/pdf/<model>.pdf). One primary
  // (BRN B+, BLU anode) and a secondary BLK (0) with taps ORG / GRN / YEL / WHT:
  // the tap sets the turns ratio, so the reflected impedance follows the load
  // (e.g. GRN: 8 Ω -> 10 kΩ, 4 Ω -> 5 kΩ).
  //   [rated W, max DC mA, primary DCR Ω, primary inductance H (1 kHz, 1 V),
  //    secondary DCR mΩ BLK–ORG, –GRN, –YEL, –WHT]
  const HAMMOND_SE = {
    "125ASE": [3, 25, 242, 5.0, 272, 366, 500, 700],
    "125BSE": [5, 45, 354, 4.5, 300, 400, 570, 798],
    "125CSE": [8, 60, 200, 9.28, 232, 312, 428, 595],
    "125DSE": [10, 70, 126.5, 4.48, 238, 315, 438, 600],
    "125ESE": [15, 80, 103, 5.43, 167, 225, 297, 412],
    "125FSE": [20, 90, 105, 6.41, 141, 186, 251, 342],
    "125GSE": [25, 100, 53.2, 8.23, 127, 165, 217, 294]
  };
  // turns ratio of each tap: the load (Ω) it is rated for on the 10 kΩ primary
  const SE_TAPS = { ORG: 4, GRN: 8, YEL: 16, WHT: 32 };
  // what the 125SE drawings leave out: the leakage that puts 15 kHz 1 dB down from a 5 kΩ source into
  // 5 kΩ (optDerive.llk), and a typical winding capacitance
  const SE125 = { llk: 54e-3, cw: 200e-12 };
  const OUTPUT_TX = {};
  Object.entries(HAMMOND_SE).forEach(([k, [w, ma, rp, lp, ...rs]]) => {
    OUTPUT_TX[k] = { name: "Hammond " + k, w, ma, rp, lp, rs: { ORG: rs[0] / 1000, GRN: rs[1] / 1000, YEL: rs[2] / 1000, WHT: rs[3] / 1000 } };
  });
  const POWER_TX = {};
  Object.entries(HAMMOND).forEach(([k, [v, ma, nlv, nlvBias, iex, rp1, rp2, rhv, heaters]]) => {
    POWER_TX[k] = { name: "Hammond " + k, ma, rated: `${v}-0-${v} V ${ma} mA`, nlv: nlv / 2, nlvBias, vRef: 120, iex: iex / 1000, rp1, rp2, rHalf: rhv / 2, heaters,
      taps: [100, 110, 120, 200, 220, 230, 240], series: "300", ct: true, bias: { v: 50, nlv: nlvBias, r: null, est: false }, aux: null, note: "" };
  });
  // Hammond 290 / 291 guitar-amp power transformers (replacements for the classic amps' own), from
  // each part's drawing. Unlike the 300 series their primaries differ: one 120 V (or 117 V) winding,
  // two 120 V windings (series 240 V, parallel 120 V), or one winding tapped 100 … 240 V; the HV is
  // centre-tapped or a single winding (bridge); some have a bias tap on one HV half, some a separate
  // bias / auxiliary winding. Values at the drawing's reference primary voltage (vRef), 60 Hz:
  //   pri: R of the one primary | ["dual", R1, R2(, R of 100 V tap)] | [[tap V, R from the common], …]
  //   hv: [rated V (per half if CT, else the whole winding), rated mA, no-load V of the whole winding,
  //        DCR of the whole winding Ω, centre-tapped]
  //   bias: [rated V from the centre tap, no-load V (null: not on the drawing), DCR of the tap's part (null)]
  //   aux: [rated V, rated mA, no-load V, DCR Ω, centre-tapped]
  //   iex: max excitation mA at vRef. Some 291s are the 290s' twins (the same drawing values).
  const HAMMOND_GTR = {
    "290AX": { pri: 3.927, hv: [325, 100, 702.4, 277.1, true], iex: 184, heaters: "6.3 V CT 2.25 A, 5 V 3 A", note: "also 275 V taps (not drawn)" },
    "290BX": { pri: 3.261, hv: [330, 138, 701.89, 112.5, true], bias: [50, null, null], iex: 216, heaters: "6.3 V 3 A, 5 V 3 A" },
    "290CX": { pri: 1.539, hv: [325, 207, 714.2, 83.99, true], bias: [50, 53.01, null], iex: 258, heaters: "5 V 3 A, 6.3 V CT 4.5 A" },
    "290DX": { pri: 1.262, hv: [325, 230, 712.3, 70.27, true], bias: [50, 53.01, null], iex: 282, heaters: "5 V 3 A, 6.3 V CT 4 A" },
    "290EX": { pri: 1.291, hv: [330, 275, 686.2, 35.64, true], bias: [53, 55.21, 2.877], iex: 700, heaters: "6.4 V CT 4 A" },
    "290FX": { pri: 0.785, hv: [320, 518, 665.26, 20.82, true], bias: [60, null, null], iex: 500, heaters: "6.5 V 5.5 A" },
    "290GX": { pri: [[120, 4.015], [220, 7.361], [240, 8.03]], hv: [345, 150, 705.03, 91.5, true], iex: 473, heaters: "6.3 V CT 5 A", note: "primary tap resistances estimated in proportion to the whole primary's" },
    "290HX": { pri: [[120, 2.415], [220, 4.428], [240, 4.830]], hv: [175, 420, 370.3, 21.08, true], aux: [98, 50, 104.5, 52.17, false], iex: 200, heaters: "6.3 V CT 7 A", note: "primary tap resistances estimated in proportion to the whole primary's" },
    "290JX": { pri: ["dual", 2.178, 2.488], hv: [360, 450, 374.6, 14.24, false], aux: [43, 250, 45.08, 4.232, true], iex: 200, heaters: "6.3 V CT 8 A" },
    "290KX": { pri: ["dual", 3.36, 3.80], hv: [332, 300, 345, 20.1, false], aux: [41, 100, 43.46, 12.0, true], iex: 193, heaters: "6.6 V CT 4 A" },
    "290LX": { pri: ["dual", 3.42, 3.92], hv: [300, 230, 659.26, 77.8, true], iex: 220, heaters: "5 V 2 A, 6.3 V CT 4 A" },
    "290MX": { pri: ["dual", 3.810, 4.251], hv: [275, 230, 617.45, 79.6, true], iex: 225.6, heaters: "5 V 3 A, 6.3 V CT 6 A" },
    "290NX": { pri: [[100, 1.200], [120, 1.450], [220, 4.860], [230, 5.205], [240, 5.550]], vRef: 240, hv: [290, 265, 591.4, 68.30, true], iex: 212, heaters: "5 V 3.42 A, 6.3 V CT 6.8 A", note: "thermal fuse in the primary; 230 V tap resistance interpolated" },
    "290PX": { pri: ["dual", 6.784, 8.055], hv: [305, 120, 669, 236.863, true], iex: 142, heaters: "5.1 V CT 3 A, 6.66 V CT 4 A" },
    "290QX": { pri: ["dual", 7.903, 9.569], hv: [325, 270, 353.7, 49.11, false], aux: [25, 60, 27.27, 17.71, false], iex: 131, heaters: "6.3 V 3.1 A" },
    "290RX": { pri: 0.510, hv: [168.5, 1100, 350.8, 5.865, true], aux: [54, 250, 56.22, 3.760, false], iex: 304, heaters: "6.4 V 3 A" },
    "290SX": { pri: ["dual", 1.340, 1.240, 1.100], hv: [165, 1500, 348.7, 4.720, true], aux: [53, 750, 55.85, 1.680, false], iex: 306, heaters: "6.3 V 3.75 A" },
    "290TX": { pri: 1.180, hv: [348, 500, 747.9, 46.16, true], bias: [52, 57.85, 6.140], iex: 237, heaters: "6.5 V 2 A, 5 V 2 A" },
    "290UX": { pri: 4.140, vRef: 117, hv: [319, 120, 331.3, 44.94, false], aux: [39, 250, 40.95, 4.800, false], iex: 200, heaters: "6.6 V 3.75 A" },
    "290VX": { pri: 1.520, vRef: 117, hv: [342, 500, 355.7, 10.34, false], aux: [52, 250, 55.12, 4.750, true], iex: 291, heaters: "6.3 V 3.75 A" },
    "290WX": { pri: 22.92, hv: [237, 50, 255.9, 182.8, false], iex: 78, heaters: "6.6 V CT 1.05 A" },
    "290XX": { pri: 4.708, vRef: 117, hv: [260, 170, 284.3, 52.17, false], aux: [20, 100, 21.20, 4.154, false], iex: 275, heaters: "6.3 V 3 A" },
    "291AX": { pri: 4.892, hv: [325, 81, 698.6, 333.2, true], iex: 175, heaters: "6.3 V CT 2 A, 5 V 3 A" },
    "291BX": { pri: 3.261, hv: [330, 138, 701.89, 112.5, true], bias: [50, null, null], iex: 216, heaters: "6.3 V 3 A, 5 V 3 A" },
    "291CX": { pri: 1.539, hv: [325, 207, 715.18, 83.99, true], bias: [50, null, null], iex: 258, heaters: "5 V 3 A, 6.3 V CT 4 A" },
    "291DX": { pri: 1.262, hv: [325, 230, 712.29, 70.27, true], bias: [50, null, null], iex: 282, heaters: "5 V 3 A, 6.3 V CT 4 A" },
    "291EX": { pri: 1.415, hv: [330, 276, 688.70, 40.13, true], bias: [53, null, null], iex: 398, heaters: "6.5 V 3.15 A" },
    "291FX": { pri: 0.785, hv: [320, 518, 665.26, 20.82, true], bias: [60, null, null], iex: 500, heaters: "6.5 V 5.5 A" },
    "291GX": { pri: 0.987, hv: [390, 200, 820.4, 81.22, true], iex: 367.2, heaters: "5 V 4 A, 6.3 V CT 8 A" },
    "291HX": { pri: [[100, 2.966], [115, 3.409], [230, 9.114]], vRef: 115, hv: [320, 300, 337.5, 31.98, false], aux: [24, 300, 25.39, 2.574, true], iex: 168, heaters: "6.3 V CT 3 A" },
    "291JX": { pri: 1.443, hv: [320, 500, 331.7, 11.76, false], aux: [60, 20, 62.31, 9.421, false], iex: 370, heaters: "6.65 V CT 2.5 A" },
    "291KX": { pri: [[100, 1.262], [120, 1.513], [220, 4.458], [230, 4.666], [240, 4.862]], vRef: 240, hv: [345, 150, 707.1, 51.54, true], iex: 210, heaters: "5 V 2 A, 6.3 V CT 5 A" },
    "291LX": { pri: 2.895, hv: [350, 100, 747.8, 265.1, true], iex: 200, heaters: "6.3 V CT 3 A, 5 V 3 A" }
  };
  Object.entries(HAMMOND_GTR).forEach(([k, g]) => {
    const [v, ma, nlvW, rW, ct] = g.hv, nlv = ct ? nlvW / 2 : nlvW;
    const taps = typeof g.pri === "number" ? [g.vRef || 120] : g.pri[0] === "dual" ? (g.pri.length > 3 ? [100, 120, 240] : [120, 240]) : g.pri.map(t => t[0]);
    const bias = g.bias ? { v: g.bias[0], nlv: g.bias[1] || g.bias[0] * nlv / v, r: g.bias[2], est: !g.bias[1] } : null;
    POWER_TX[k] = { name: "Hammond " + k, series: k.slice(0, 3), ma, rated: ct ? `${v}-0-${v} V ${ma} mA` : `${v} V ${ma} mA (no centre tap)`, nlv, nlvBias: bias ? bias.nlv : null, bias,
      vRef: g.vRef || 120, iex: g.iex / 1000, rHalf: ct ? rW / 2 : rW, ct, heaters: g.heaters, taps, pri: g.pri,
      aux: g.aux ? { v: g.aux[0], ma: g.aux[1], nlv: g.aux[2], r: g.aux[3], ct: g.aux[4] } : null, note: g.note || "" };
  });
  // Antek toroidal tube power transformers (AS-05T…, AS-05TC…, AS-1T…, AS-2T…, AS-4T…), from each
  // part's test sheet (antekinc.com/content/<model>.pdf): two 115 V primaries (in series on 230 V, in
  // parallel on 115 V), tested at 120 V 60 Hz with the primaries in parallel:
  //   [rated V (per winding), rated A (AC, per winding), two HV windings (CT in series), no-load V of
  //    one winding, open-circuit primary A at 120 V, primary coil DCR Ω, HV coil DCR Ω, heaters, or
  //    instead of the DCRs the short-circuit test [W, A] (sheets without a DCR test: the copper loss
  //    split evenly between primary and secondary)]
  // An AS-05T's single HV winding has a tap (e.g. 220 V on the 240 V one) that is not drawn.
  const ANTEK = {
    "AS-05T120": [120, 0.2, false, 124, 0.008, null, null, "6.3 V 2 A, 6.3 V 2 A", [5.6, 0.46]],
    "AS-05T160": [160, 0.15, false, 166, 0.006, null, null, "6.3 V 2 A, 6.3 V 2 A", [5.8, 0.46], 140],
    "AS-05T200": [200, 0.13, false, 207, 0.006, null, null, "6.3 V 2 A, 6.3 V 2 A", [5.9, 0.48], 180],
    "AS-05T240": [240, 0.1, false, 249, 0.009, null, null, "6.3 V 2 A, 6.3 V 2 A", [5.9, 0.47], 220],
    "AS-05T280": [280, 0.09, false, 290, 0.006, null, null, "6.3 V 2 A, 6.3 V 2 A", [5.7, 0.46], 260],
    "AS-05T320": [320, 0.08, false, 330, 0.006, null, null, "6.3 V 2 A, 6.3 V 2 A", [6.4, 0.47], 300],
    "AS-05TC200": [200, 0.1, true, 207, 0.01, 22, 91, "6.3 V 2 A, 6.3 V (5 V tap) 2 A"],
    "AS-05TC250": [250, 0.07, true, 259, 0.01, 22, 136, "6.3 V 3 A, 6.3 V (5 V tap) 3 A"],
    "AS-05TC300": [300, 0.055, true, 310, 0.01, 22, 235, "6.3 V 2 A, 6.3 V (5 V tap) 2 A"],
    "AS-1T150": [150, 0.33, true, 157, 0.02, 7, 18, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-1T175": [175, 0.28, true, 178, 0.02, 7, 22, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-1T200": [200, 0.25, true, 203, 0.02, 7, 30, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-1T230": [230, 0.22, true, 233, 0.02, 7, 42, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-1T250": [250, 0.2, true, 257, 0.02, 6.8, 50, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-1T275": [275, 0.18, true, 284, 0.015, null, null, "6.3 V 3 A, 6.3 V 3 A", [6.6, 0.89]],
    "AS-1T300": [300, 0.17, true, 310, 0.02, 6.8, 107, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-1T350": [350, 0.12, true, 360, 0.02, 6.8, 128, "6.3 V 3 A, 6.3 V 3 A"],
    "AS-2T300": [300, 0.33, true, 303, 0.02, 4.3, 56, "6.3 V 4 A, 6.3 V 4 A"],
    "AS-2T350": [350, 0.25, true, 353, 0.02, 4.3, 72, "6.3 V 4 A, 6.3 V 4 A"],
    "AS-4T360": [360, 0.55, true, 365, 0.04, 1.9, 22, "6.3 V 4 A, 6.3 V 4 A"]
  };
  Object.entries(ANTEK).forEach(([k, [v, a, two, nlv1, ioc, rp, rs, heaters, sc, tap]]) => {
    // a sheet without DCRs: the short-circuit test's copper loss (primary-referred, primaries in parallel), half each side
    let rPri = rp, rHv = rs;
    if (!rp) { const req = sc[0] / (sc[1] * sc[1]), n = nlv1 / 120; rPri = req; rHv = req / 2 * n * n * (two ? 2 : 1); }
    const ma = Math.round(a * 1000);
    POWER_TX[k] = { name: "Antek " + k, series: "Antek", toroid: true, ma, rated: two ? `${v}-0-${v} V ${ma} mA AC (two ${v} V windings in series)` : `${v} V ${ma} mA AC (one winding${tap ? `, ${tap} V tap not drawn` : ""})`,
      nlv: nlv1, nlvBias: null, bias: null, vRef: 120, iex: ioc, rHalf: rHv, ct: two, heaters, taps: [120, 240], pri: ["dual", rPri, rPri], aux: null,
      note: `toroidal; ratings are AC: with a capacitor-input rectifier draw about 60 % of it as DC${rp ? "" : "; DCRs from the short-circuit test (not on its sheet)"}` };
  });
  // The transformer for a primary tap: two 120 V windings in series on a
  // 200-240 V tap (both at tap/2), in parallel on 100-120 V. Winding "turns" are
  // volts at no load: tap volts on the primary give nlv on each HV half.
  // Magnetizing inductance from the maximum excitation current (a lower bound).
  // A 290 / 291 primary: the tap in use (the nearest one the model has), its resistance; magnetizing
  // inductance from the excitation current at the drawing's primary voltage, scaled by the turns in use.
  const nearestTap = (m, t) => m.taps.reduce((a, b) => (Math.abs(b - t) < Math.abs(a - t) ? b : a));
  function powerTx(model, tap) {
    const m = POWER_TX[model] || POWER_TX["373BX"];
    const base = { m, nlv: m.nlv, nlvBias: m.nlvBias, rHalf: m.rHalf, ct: m.ct, bias: m.bias, aux: m.aux };
    if (m.series === "300") {
      const t = +tap || 230, series = t > 150;
      const f = (series ? t / 2 : t) / m.vRef;                      // fraction of each 120 V winding in use
      const rPri = series ? (m.rp1 + m.rp2) * f : (m.rp1 * f * m.rp2 * f) / (m.rp1 * f + m.rp2 * f);
      const l120 = m.vRef / (2 * Math.PI * 60 * m.iex);             // one full 120 V winding
      const lPri = l120 * Math.pow(series ? 2 * f : f, 2);
      return { ...base, tap: t, series, rPri, lPri };
    }
    const t = nearestTap(m, +tap || 120), p = m.pri;
    let rPri, series = false;
    if (typeof p === "number") rPri = p;
    else if (p[0] === "dual") {
      if (t === 100) rPri = p[3];                                    // the 100 V tap of the first winding alone
      else if (t > 150) { rPri = p[1] + p[2]; series = true; } else rPri = p[1] * p[2] / (p[1] + p[2]);
    } else rPri = p.find(q => q[0] === t)[1];
    const lPri = m.vRef / (2 * Math.PI * 60 * m.iex) * Math.pow(t / m.vRef, 2);
    return { ...base, tap: t, series, rPri, lPri };
  }

  // ---------------------------------------------------------------------------
  // Real filter chokes: Hammond 193 (open frame, four mounting slots) and 159 (channel
  // frame) series, from each part's drawing or page (hammfg.com/files/parts/pdf/<model>.pdf):
  //   [inductance H (at the rated DC current), rated DC current A, DCR Ω (20 °C), max DC volts to the core]
  // The core is gapped: the inductance holds to about the rated current, then falls. Hammond's one
  // published sweep (159ZJ: 11 mH unloaded, 10 mH at the rated 5 A, 4.5 mH at 10 A) is met by a soft
  // saturation (sim-engine coreFlux, p 4) that puts the rated current at half the knee: the slope there
  // is 0.927 of the unloaded inductance, 0.42 at twice the rating.
  // ---------------------------------------------------------------------------
  const CHOKES = {
    "193A": [200, 0.030, 2000, 600], "193B": [12, 0.100, 145.4, 600], "193C": [20, 0.100, 184.0, 800], "193D": [8, 0.150, 77.05, 600],
    "193G": [10, 0.150, 102.5, 800], "193H": [5, 0.200, 65.0, 600], "193J": [10, 0.200, 79.0, 600], "193K": [2.6, 0.300, 19.28, 800],
    "193M": [10, 0.300, 63.0, 800], "193P": [5, 0.500, 28.02, 600], "193Q": [10, 0.500, 57, 1000], "193S": [1, 1.0, 6.00, 1000],
    "193T": [0.05, 2.0, 0.670, 600], "193U": [0.2, 2.0, 1.60, 300], "193V": [0.15, 3.0, 1.00, 600],
    "159M": [15, 0.100, 256, 500], "159P": [10, 0.125, 145.9, 500], "159Q": [7, 0.150, 100.2, 500], "159R": [6, 0.200, 150, 500],
    "159S": [4, 0.225, 60.60, 500], "159T": [2.5, 0.300, 40.17, 500], "159V": [1.5, 0.500, 27, 500], "159Y": [0.6, 0.750, 10.40, 500],
    "159ZA": [0.3, 1.0, 6, 500], "159ZB": [0.32, 0.600, 7.8, 400], "159ZC": [0.060, 2.0, 0.700, 500], "159ZE": [0.028, 3.0, 0.430, 500],
    "159ZG": [0.015, 4.0, 0.200, 500], "159ZJ": [0.010, 5.0, 0.160, 0]
  };
  const CHOKE_TX = {};
  Object.entries(CHOKES).forEach(([k, [l, i, dcr, v]]) => { CHOKE_TX[k] = { name: "Hammond " + k, series: k.slice(0, 3), l, i, dcr, v }; });
  const CHOKE_KEYS = ["l", "dcr", "imax", "vmax"];
  // a choke's catalogue entry and the fields set away from it (an "(edited)" part)
  function chokeModel(c) {
    const m = CHOKE_TX[c.params.model]; if (!m) return null;
    const d = { l: m.l, dcr: m.dcr, imax: m.i, vmax: m.v };
    return { ...m, id: c.params.model, edited: CHOKE_KEYS.filter(k => Math.abs((+c.params[k] || 0) - d[k]) > 1e-9 * Math.max(1, Math.abs(d[k]))) };
  }
  // the gapped core of a choke rated for imax amps (see CHOKES): unloaded inductance and knee
  const CHOKE_KNEE = 0.5, CHOKE_AIR = 0.05;
  function chokeCore(l, imax) {
    const lp = l / ((1 - CHOKE_AIR) * Math.pow(1 + Math.pow(CHOKE_KNEE, 4), -1.25) + CHOKE_AIR);
    return { lp, sat: { ls: lp * imax / CHOKE_KNEE, p: 4, air: CHOKE_AIR } };
  }
  // the choke's slope inductance at a DC current i (A)
  function chokeAt(l, imax, i) {
    if (!(+imax > 0)) return l;
    const { lp, sat } = chokeCore(l, imax), x = lp * Math.abs(i) / sat.ls, q = 1 + Math.pow(x, sat.p);
    return lp * ((1 - sat.air) * Math.pow(q, -1 / sat.p) / q + sat.air);
  }

  // ---------------------------------------------------------------------------
  // Heater (filament) transformers: Hammond 166 (one 115 V primary, 60 Hz; 166M6 and 166M12
  // 117 V 50/60 Hz) and 266 (two 117 V primaries for 117 or 234 V, 50/60 Hz, and two secondaries
  // in series for the centre-tapped voltage or in parallel for half of it at twice the current).
  // Ratings from each part's page (hammfg.com/files/parts/pdf/<model>.pdf):
  //   [primary V, secondary V (C.T.), rated A, VA, and where the drawing gives them: no-load
  //    secondary V, primary DCR Ω, secondary DCR Ω, max excitation mA]
  // Hammond gives no-load volts and resistances only on the drawings of 166F6, 166E12, 166M12 and
  // 266M6; for the others the regulation is fitted to those (22.7·VA^−0.163 %: 20.7 % at 1.9 VA,
  // 12.6 % at 38 VA) and the excitation current to 0.022·VA^0.35 A, both marked as estimates.
  // ---------------------------------------------------------------------------
  const HEATER_TX = {
    "166F6": [115, 6.3, 0.3, 1.89, 7.604, 340.9, 1.690, 26.4], "166J6": [115, 6.3, 1, 6.3], "166L6": [115, 6.3, 2, 12.6], "166M6": [117, 6.3, 3, 18.9],
    "166N6": [115, 6.3, 4, 25.2], "166Q6": [115, 6.3, 6, 37.8], "166S6": [115, 6.3, 10, 63],
    "166E12": [115, 12, 0.15, 1.8, 14.46, 340.9, 6.422, 27.6], "166J12": [115, 12.6, 1, 12.6], "166L12": [115, 12.6, 2.5, 31.5],
    "166M12": [117, 12.6, 3, 37.8, 14.19, 13.81, 0.205, 79], "166N12": [115, 12.6, 4, 50.4], "166Q12": [115, 12.6, 6, 75.6],
    "166J5": [115, 5, 1, 5], "166L5": [115, 5, 2, 10], "166R5": [115, 5, 8, 40],
    "166L2": [115, 2.5, 2.5, 6.25], "166M2": [115, 2.5, 3, 7.5], "166Q2": [115, 2.5, 6, 15],
    "166M10": [115, 10, 3, 30], "166N10": [115, 10, 4, 40],
    "266F6": [234, 6.3, 0.3, 1.89], "266J6": [234, 6.3, 1, 6.3], "266L6": [234, 6.3, 2, 12.6],
    "266M6": [234, 6.3, 3, 18.9, 7.304, 129.11, 0.157, 50], "266S6": [234, 6.3, 10, 63],
    "266J12": [234, 12.6, 1, 12.6], "266K12": [234, 12.6, 1.5, 18.9], "266L12": [234, 12.6, 2.5, 31.5], "266M12": [234, 12.6, 3, 38], "266N12": [234, 12.6, 4, 50.4]
  };
  // the model for a part: windings' no-load volts, the resistances (primary, secondary) and the
  // magnetizing inductance, for the primary in use (a 266 on 117 V has its two primaries in parallel)
  function heaterTx(model, tap, wiring) {
    const k = HEATER_TX[model] ? model : "266L6", [vp, vs, ia, va, nlv0, rp0, rs0, iex0] = HEATER_TX[k], dual = k.startsWith("266");
    const measured = nlv0 > 0, reg = measured ? nlv0 / vs - 1 : 0.227 * Math.pow(va, -0.163);
    const nlv = vs * (1 + reg), rTot = (nlv - vs) / ia;                       // referred to the whole secondary, rated load
    // split as the drawing's resistances share it (half and half when not given)
    let rs = rTot / 2, rpRef = rTot / 2;
    if (measured) { const rpr = rp0 * Math.pow(nlv / vp, 2); rs = rTot * rs0 / (rs0 + rpr); rpRef = rTot - rs; }
    const v = dual && +tap < 150 ? 117 : vp, par = dual && wiring === "par";
    const rp = rpRef * Math.pow(vp / nlv, 2) * (dual && v === 117 ? 0.25 : 1);   // two 117 V halves in parallel: a quarter
    // the excitation current as measured on 115–117 V (a 266's primaries in parallel); on 234 V in series it halves
    const iex = (iex0 > 0 ? iex0 / 1000 : 0.022 * Math.pow(va, 0.35)) * (dual && v !== 117 ? 0.5 : 1);
    // the secondary's turns (open volts) a little above the no-load reading: the magnetizing current's
    // drop in the primary's resistance takes that back off at no load
    const x = v / iex, open = (par ? nlv / 2 : nlv) * Math.hypot(rp, x) / x;
    return { id: k, dual, vp: v, vs: par ? vs / 2 : vs, ia: par ? 2 * ia : ia, va, nlv: par ? nlv / 2 : nlv, open, rs: par ? rs / 4 : rs, rp, lp: v / (2 * Math.PI * 60 * iex),
      ct: !par, measured, reg, iex };
  }

  // a heater transformer's rms secondary current from its terminals' waves: what the winding's open
  // voltage (the primary's, stepped down) loses across its resistance (the magnetizing current left out)
  function heaterTxCurrent(h, p1, p2, s1, s2) {
    if (!p1 || !p2 || !s1 || !s2) return null;
    const n = h.open / h.vp, rt = h.rs + h.rp * n * n; let q = 0;
    for (let k = 0; k < p1.length; k++) { const i = ((p1[k] - p2[k]) * n - (s1[k] - s2[k])) / rt; q += i * i; }
    return Math.sqrt(q / p1.length);
  }

  // Soviet unified mains transformers, 50 Hz, primary wired for 220 V (catalogue «Параметры
  // трансформаторов», after the OST/GOST tables of the unified ТН, ТАН and ТПП series): each winding's
  // rated voltage under rated load and its current, terminals as numbered on the part.
  //   TN  (накальные, heater): [VA, I of each winding]. ТН1–ТН11: 7-8 6.3 V, 9-10-11 5 / 6.3 V;
  //       ТН12–ТН29 add 12-13-14 5 / 6.3 V; ТН30–ТН61: 7-8 and 9-10 6.3 V, 11-12-13 and 14-15-16 5 / 6.3 V
  //   TAN (анодно-накальные, anode + heater): [VA, V1, V2, V3, V4, I1, I2, I3, I4], each a pair of equal
  //       windings: 7-8 and 9-10 V1, 11-12 and 13-14 V2, 15-16 and 17-18 V3, 19-21 and 22-24 V4 (6.3 V)
  //   TPP (питания полупроводниковых, low voltage): [VA, V of 11-12, 13-14, 15-16, 17-18, 19-20, 21-22, I of each]
  // Left out: ТН15 and ТН17 (their rows don't add up to the rated power in the scan); ТАН27's currents
  // are printed ten times too small (0.035, 0.029: taken as 0.35, 0.29, which then add up to its 60 W).
  // The catalogue gives no resistances or no-load voltages: the regulation is the Hammond heater
  // transformers' fit by size (heaterTx), split half and half between primary and secondaries, and
  // the magnetizing current as theirs (estimated, and the info says so).
  const SOV_TX = {
    TN: { "TN1": [8.8, 0.6, 0.8], "TN2": [13.3, 0.1, 2], "TN3": [13.3, 0.25, 1.8], "TN4": [20, 1.65, 1.65], "TN5": [30, 0.48, 4.3], "TN6": [41, 0.43, 6], "TN7": [42, 3.3, 3.3], "TN8": [58, 4.6, 4.6], "TN9": [58, 0.5, 8.6], "TN10": [77, 6, 6], "TN11": [98, 7.8, 7.8], "TN12": [8.7, 0.37, 0.51, 0.51], "TN13": [13.3, 0.71, 0.71, 0.71], "TN14": [20, 1.4, 0.92, 0.92], "TN18": [30, 3.3, 0.8, 0.8], "TN19": [30, 0.8, 1.75, 2.4], "TN20": [41, 0.9, 2.8, 2.8], "TN21": [41, 0.9, 1, 4.5], "TN22": [41.5, 3.8, 1.4, 1.4], "TN23": [58, 1.4, 3.9, 3.9], "TN24": [58, 6.3, 1.4, 1.4], "TN25": [58, 5.6, 1.8, 1.8], "TN26": [58, 1.6, 2.7, 7.8], "TN27": [77, 0.73, 3.7, 7.8], "TN28": [77, 1.8, 4.8, 5.7], "TN29": [98, 2.2, 4.5, 9.1], "TN30": [13.3, 0.55, 0.55, 0.55, 0.55], "TN31": [20, 2.8, 0.13, 0.13, 0.13], "TN32": [20, 0.65, 0.65, 1, 1], "TN33": [20, 0.2, 1, 1, 1], "TN34": [30, 2.4, 0.8, 0.8, 0.8], "TN35": [30, 1, 2, 0.8, 0.85], "TN36": [30, 1.2, 1.2, 1.2, 1.2], "TN37": [41, 4, 0.85, 0.8, 0.85], "TN38": [41, 0.85, 2.8, 1.4, 1.4], "TN39": [41, 0.8, 0.8, 2.4, 2.4], "TN40": [41, 2.8, 1.2, 1.2, 1.2], "TN41": [58, 0.6, 1.3, 2.9, 4.4], "TN42": [58, 1.4, 2.6, 2.6, 2.6], "TN43": [58, 4.7, 1.5, 1.5, 1.5], "TN44": [58, 0.86, 2.16, 3, 3], "TN45": [58, 2.64, 2.16, 0.95, 0.95], "TN46": [58, 2.3, 2.3, 2.3, 2.3], "TN47": [58, 0.92, 3.5, 2.4, 2.4], "TN48": [58, 2.4, 4.8, 1, 1], "TN50": [77, 1.6, 5.6, 2.5, 2.5], "TN51": [77, 1.5, 1.5, 4.7, 4.7], "TN52": [77, 0.45, 5.9, 3, 3], "TN53": [98, 0.82, 3.2, 5.7, 5.7], "TN54": [98, 2.2, 4.45, 4.45, 4.45], "TN55": [98, 0.76, 0.76, 7, 7], "TN56": [98, 5.4, 3.4, 3.4, 3.4], "TN57": [98, 1.64, 3, 5.5, 5.5], "TN58": [122, 2.7, 5.5, 5.5, 5.5], "TN59": [122, 1.8, 4.3, 6.6, 6.6], "TN60": [152, 5.9, 5.9, 6.1, 6.1], "TN61": [190, 6.1, 8, 8, 8] },
    TAN: { "TAN1": [36, 28, 28, 6.3, 6.3, 0.24, 0.19, 0.24, 0.8], "TAN2": [36, 56, 40, 16, 6.3, 0.095, 0.14, 0.14, 0.8], "TAN3": [36, 56, 56, 12.6, 6.3, 0.104, 0.104, 0.104, 0.8], "TAN4": [36, 80, 80, 20, 6.3, 0.075, 0.07, 0.075, 0.8], "TAN5": [36, 80, 56, 24, 6.3, 0.07, 0.095, 0.095, 0.8], "TAN6": [36, 125, 112, 13, 6.3, 0.055, 0.048, 0.055, 0.8], "TAN7": [36, 180, 112, 20, 6.3, 0.036, 0.05, 0.05, 0.8], "TAN8": [36, 160, 140, 20, 6.3, 0.04, 0.04, 0.04, 0.8], "TAN9": [36, 315, 125, 25, 6.3, 0.025, 0.035, 0.035, 0.8], "TAN10": [36, 200, 180, 20, 6.3, 0.032, 0.032, 0.032, 0.8], "TAN11": [36, 250, 224, 26, 6.3, 0.026, 0.026, 0.026, 0.8], "TAN12": [36, 224, 125, 25, 6.3, 0.032, 0.04, 0.04, 0.8], "TAN13": [50, 28, 28, 6.3, 6.3, 0.34, 0.25, 0.34, 1.05], "TAN14": [50, 56, 40, 16, 6.3, 0.14, 0.185, 0.185, 1.05], "TAN15": [50, 56, 56, 12.6, 6.3, 0.15, 0.14, 0.15, 1.05], "TAN16": [50, 80, 56, 24, 6.3, 0.09, 0.15, 0.15, 1.05], "TAN17": [50, 80, 80, 20, 6.3, 0.12, 0.08, 0.12, 1.05], "TAN18": [50, 125, 112, 13, 6.3, 0.08, 0.063, 0.08, 1.05], "TAN19": [50, 180, 112, 20, 6.3, 0.056, 0.06, 0.06, 1.05], "TAN20": [50, 160, 140, 20, 6.3, 0.053, 0.06, 0.06, 1.05], "TAN21": [50, 200, 180, 20, 6.3, 0.047, 0.045, 0.047, 1.05], "TAN22": [50, 224, 125, 25, 6.3, 0.043, 0.057, 0.057, 1.05], "TAN23": [50, 315, 125, 25, 6.3, 0.035, 0.05, 0.05, 1.05], "TAN24": [50, 250, 224, 26, 6.3, 0.035, 0.038, 0.038, 1.05], "TAN25": [50, 315, 280, 35, 6.3, 0.028, 0.03, 0.03, 1.05], "TAN26": [50, 355, 200, 25, 6.3, 0.03, 0.034, 0.034, 1.05], "TAN27": [60, 28, 28, 6.3, 6.3, 0.35, 0.29, 0.35, 1.6], "TAN28": [60, 56, 40, 16, 6.3, 0.16, 0.2, 0.2, 1.6], "TAN29": [60, 56, 56, 12.6, 6.3, 0.175, 0.145, 0.175, 1.6], "TAN30": [60, 80, 56, 24, 6.3, 0.1, 0.15, 0.15, 1.6], "TAN31": [60, 80, 80, 20, 6.3, 0.1, 0.1, 0.12, 1.6], "TAN32": [60, 125, 112, 13, 6.3, 0.087, 0.073, 0.087, 1.6], "TAN33": [60, 180, 112, 20, 6.3, 0.063, 0.065, 0.065, 1.6], "TAN34": [60, 160, 140, 20, 6.3, 0.065, 0.06, 0.065, 1.6], "TAN35": [60, 224, 125, 25, 6.3, 0.045, 0.065, 0.065, 1.6], "TAN36": [60, 200, 180, 20, 6.3, 0.05, 0.05, 0.05, 1.6], "TAN37": [60, 250, 224, 26, 6.3, 0.04, 0.04, 0.04, 1.6], "TAN38": [60, 315, 125, 25, 6.3, 0.043, 0.04, 0.043, 1.6], "TAN39": [60, 315, 280, 35, 6.3, 0.032, 0.032, 0.032, 1.6], "TAN40": [60, 355, 200, 25, 6.3, 0.029, 0.043, 0.043, 1.6], "TAN41": [78, 28, 28, 6.3, 6.3, 0.475, 0.375, 0.475, 1.9], "TAN42": [78, 56, 40, 16, 6.3, 0.21, 0.27, 0.27, 1.9], "TAN43": [78, 56, 56, 12.6, 6.3, 0.23, 0.2, 0.23, 1.9], "TAN44": [78, 80, 56, 24, 6.3, 0.14, 0.2, 0.2, 1.9], "TAN45": [78, 80, 80, 20, 6.3, 0.16, 0.14, 0.16, 1.9], "TAN46": [78, 125, 112, 13, 6.3, 0.118, 0.096, 0.118, 1.9], "TAN47": [78, 180, 112, 20, 6.3, 0.088, 0.083, 0.088, 1.9], "TAN48": [78, 160, 140, 20, 6.3, 0.084, 0.084, 0.084, 1.9], "TAN49": [78, 224, 125, 25, 6.3, 0.062, 0.085, 0.085, 1.9], "TAN50": [78, 200, 180, 20, 6.3, 0.065, 0.07, 0.07, 1.9], "TAN51": [78, 250, 224, 26, 6.3, 0.054, 0.054, 0.054, 1.9], "TAN52": [78, 315, 125, 25, 6.3, 0.043, 0.09, 0.09, 1.9], "TAN53": [78, 315, 280, 35, 6.3, 0.043, 0.043, 0.043, 1.9], "TAN54": [78, 355, 200, 25, 6.3, 0.035, 0.064, 0.064, 1.9], "TAN55": [100, 28, 28, 6.3, 6.3, 0.605, 0.485, 0.605, 2.45], "TAN56": [100, 56, 40, 16, 6.3, 0.29, 0.33, 0.33, 2.45], "TAN57": [100, 56, 56, 12.6, 6.3, 0.3, 0.25, 0.3, 2.45], "TAN58": [100, 80, 56, 24, 6.3, 0.195, 0.24, 0.24, 2.45], "TAN59": [100, 80, 80, 20, 6.3, 0.2, 0.18, 0.2, 2.45], "TAN60": [100, 125, 112, 13, 6.3, 0.15, 0.125, 0.15, 2.45], "TAN61": [100, 180, 112, 20, 6.3, 0.1, 0.125, 0.125, 2.45], "TAN62": [100, 160, 140, 20, 6.3, 0.11, 0.105, 0.105, 2.45], "TAN63": [100, 224, 125, 25, 6.3, 0.08, 0.11, 0.11, 2.45], "TAN64": [100, 200, 180, 20, 6.3, 0.083, 0.09, 0.09, 2.45], "TAN65": [100, 250, 224, 26, 6.3, 0.065, 0.073, 0.073, 2.45], "TAN66": [100, 315, 125, 25, 6.3, 0.055, 0.115, 0.115, 2.45], "TAN67": [100, 315, 280, 35, 6.3, 0.045, 0.065, 0.065, 2.45], "TAN68": [100, 355, 200, 25, 6.3, 0.053, 0.07, 0.07, 2.45], "TAN69": [122, 28, 28, 6.3, 6.3, 0.68, 0.11, 0.71, 2.8], "TAN70": [122, 56, 40, 16, 6.3, 0.3, 0.47, 0.47, 2.8], "TAN71": [122, 56, 56, 12.6, 6.3, 0.295, 0.39, 0.39, 2.8], "TAN72": [122, 80, 56, 24, 6.3, 0.21, 0.33, 0.33, 2.8], "TAN73": [122, 80, 80, 20, 6.3, 0.24, 0.24, 0.24, 2.8], "TAN74": [122, 125, 112, 13, 6.3, 0.18, 0.165, 0.18, 2.8], "TAN75": [122, 180, 112, 20, 6.3, 0.13, 0.15, 0.15, 2.8], "TAN76": [122, 160, 140, 20, 6.3, 0.13, 0.14, 0.14, 2.8], "TAN77": [122, 224, 125, 25, 6.3, 0.1, 0.13, 0.13, 2.8], "TAN78": [122, 200, 180, 20, 6.3, 0.105, 0.11, 0.11, 2.8], "TAN79": [122, 250, 224, 26, 6.3, 0.085, 0.088, 0.088, 2.8], "TAN80": [122, 315, 125, 25, 6.3, 0.07, 0.14, 0.14, 2.8], "TAN81": [122, 315, 280, 35, 6.3, 0.065, 0.072, 0.072, 2.8], "TAN82": [122, 355, 200, 25, 6.3, 0.065, 0.09, 0.09, 2.8], "TAN104": [153, 28, 28, 6.3, 6.3, 0.89, 0.9, 0.9, 3.3], "TAN105": [153, 56, 40, 16, 6.3, 0.47, 0.525, 0.525, 3.3], "TAN106": [153, 56, 56, 12.6, 6.3, 0.4, 0.49, 0.49, 3.3], "TAN107": [153, 80, 56, 24, 6.3, 0.29, 0.41, 0.41, 3.3], "TAN108": [153, 80, 80, 20, 6.3, 0.26, 0.35, 0.35, 3.3], "TAN109": [153, 125, 112, 13, 6.3, 0.23, 0.215, 0.23, 3.3], "TAN110": [153, 180, 112, 20, 6.3, 0.17, 0.19, 0.19, 3.3], "TAN111": [153, 160, 140, 20, 6.3, 0.17, 0.18, 0.18, 3.3], "TAN112": [153, 224, 125, 25, 6.3, 0.12, 0.19, 0.19, 3.3], "TAN113": [153, 200, 180, 20, 6.3, 0.14, 0.14, 0.14, 3.3], "TAN114": [153, 250, 224, 26, 6.3, 0.11, 0.115, 0.115, 3.3], "TAN115": [153, 315, 125, 25, 6.3, 0.087, 0.19, 0.19, 3.3], "TAN116": [153, 315, 280, 35, 6.3, 0.085, 0.092, 0.092, 3.3], "TAN117": [153, 355, 200, 25, 6.3, 0.08, 0.125, 0.125, 3.3], "TAN118": [190, 125, 112, 13, 6.3, 0.26, 0.28, 0.28, 4.35], "TAN119": [190, 180, 112, 20, 6.3, 0.21, 0.22, 0.22, 4.35], "TAN120": [190, 160, 140, 20, 6.3, 0.205, 0.218, 0.218, 4.35], "TAN121": [190, 224, 125, 25, 6.3, 0.175, 0.19, 0.19, 4.35], "TAN122": [190, 200, 180, 20, 6.3, 0.163, 0.175, 0.175, 4.35], "TAN123": [190, 250, 224, 26, 6.3, 0.13, 0.14, 0.14, 4.35], "TAN124": [190, 315, 125, 25, 6.3, 0.14, 0.155, 0.155, 4.35], "TAN125": [280, 125, 112, 13, 6.3, 0.42, 0.42, 0.42, 5], "TAN126": [280, 180, 112, 20, 6.3, 0.335, 0.37, 0.37, 5], "TAN127": [280, 160, 140, 20, 6.3, 0.335, 0.325, 0.335, 5], "TAN128": [280, 224, 125, 25, 6.3, 0.31, 0.24, 0.31, 5], "TAN129": [280, 200, 180, 20, 6.3, 0.27, 0.255, 0.27, 5], "TAN130": [280, 315, 280, 35, 6.3, 0.165, 0.18, 0.18, 5], "TAN131": [280, 250, 224, 25, 6.3, 0.21, 0.215, 0.215, 5], "TAN132": [280, 315, 125, 25, 6.3, 0.215, 0.255, 0.255, 5], "TAN133": [280, 355, 200, 25, 6.3, 0.16, 0.22, 0.22, 5], "TAN134": [440, 200, 180, 20, 6.3, 0.4, 0.4, 0.4, 10], "TAN135": [440, 250, 224, 26, 6.3, 0.32, 0.32, 0.32, 10], "TAN136": [440, 280, 315, 35, 6.3, 0.24, 0.265, 0.265, 10], "TAN137": [440, 315, 125, 25, 6.3, 0.4, 0.2, 0.4, 10], "TAN138": [440, 355, 200, 25, 6.3, 0.285, 0.25, 0.285, 10] },
    TPP: { "TPP48": [14, 12.6, 12.6, 12.6, 12.6, 1.4, 1.4, 0.27], "TPP67": [26, 45, 45, 45, 45, 30, 30, 0.12], "TPP88": [14, 6.3, 6.3, 9, 9, 0.7, 1, 0.434], "TPP201": [1.6, 1.25, 1.25, 1.25, 1.25, 0.35, 0.35, 0.29], "TPP202": [1.6, 1.24, 1.24, 2.48, 2.48, 0.65, 0.65, 0.188], "TPP203": [1.6, 2.53, 2.53, 2.51, 2.51, 0.65, 0.65, 0.146], "TPP204": [1.6, 2.5, 2.5, 5, 5, 1.3, 1.3, 0.094], "TPP205": [1.6, 2.5, 2.5, 10, 10, 0.65, 0.65, 0.063], "TPP206": [1.6, 5, 5, 5, 5, 1.32, 1.32, 0.073], "TPP207": [1.6, 5, 5, 20, 20, 1.3, 1.3, 0.031], "TPP208": [1.6, 10, 10, 10, 10, 2.6, 2.6, 0.037], "TPP209": [1.6, 10, 10, 20, 20, 5, 5, 0.024], "TPP210": [3.25, 1.26, 1.26, 1.25, 1.25, 0.35, 0.35, 0.57], "TPP211": [3.25, 1.25, 1.25, 2.48, 2.48, 0.35, 0.35, 0.395], "TPP212": [3.25, 1.26, 1.26, 2.48, 2.48, 0.65, 0.65, 0.37], "TPP213": [3.25, 2.52, 2.52, 2.5, 2.5, 0.65, 0.6, 0.288], "TPP214": [3.25, 4, 4, 6.3, 6.3, 0.74, 0.73, 0.147], "TPP215": [3.25, 5, 5, 10, 10, 1.3, 1.3, 0.1], "TPP216": [3.25, 10, 10, 10, 10, 2.6, 2.6, 0.072], "TPP217": [3.25, 10, 10, 20, 20, 2.64, 2.64, 0.05], "TPP218": [3.25, 10, 10, 20, 20, 5, 5, 0.047], "TPP219": [5.5, 1.26, 1.26, 1.25, 1.25, 0.35, 0.35, 0.965], "TPP220": [5.5, 2.53, 2.52, 2.51, 2.5, 0.66, 0.66, 0.485], "TPP221": [5.5, 2.48, 2.47, 5, 5, 1.32, 1.32, 0.31], "TPP222": [5.5, 2.48, 2.48, 10, 10, 0.66, 0.67, 0.21], "TPP223": [5.5, 5, 5, 5, 5, 1.25, 1.25, 0.244], "TPP224": [5.5, 5, 5, 10, 10, 2.62, 2.61, 0.156], "TPP225": [5.5, 10, 10, 20, 20, 2.57, 2.57, 0.084], "TPP226": [5.5, 20, 20, 20, 20, 3.98, 3.96, 0.063], "TPP227": [9, 1.25, 1.25, 1.24, 1.24, 0.35, 0.35, 1.57], "TPP228": [9, 1.25, 1.25, 2.51, 2.5, 0.67, 0.67, 1.02], "TPP229": [9, 2.54, 2.54, 2.52, 2.52, 0.68, 0.67, 0.795], "TPP230": [9, 2.49, 2.48, 5, 5, 0.66, 0.66, 0.55], "TPP231": [9, 2.5, 2.5, 10, 10, 2.6, 2.6, 0.293], "TPP232": [9, 5.04, 5.04, 10, 10, 2.63, 2.63, 0.255], "TPP233": [9, 5, 5, 20, 20, 1.3, 1.3, 0.17], "TPP234": [9, 10, 10, 10, 10, 2.55, 2.55, 0.2], "TPP235": [9, 10, 10, 20, 20, 2.57, 2.57, 0.138], "TPP236": [9, 10, 10, 20, 20, 5, 5, 0.128], "TPP237": [14.5, 4.97, 4.97, 10, 10, 1.3, 1.29, 0.445], "TPP238": [9, 20, 20, 20, 20, 4, 4, 0.102], "TPP239": [14.5, 1.24, 1.24, 1.23, 1.23, 0.34, 0.34, 2.55], "TPP240": [14.5, 1.24, 1.24, 2.5, 2.49, 0.34, 0.34, 1.77], "TPP241": [14.5, 2.5, 2.5, 2.5, 2.5, 0.62, 0.62, 1.28], "TPP242": [14.5, 2.47, 2.46, 5, 4.96, 1.29, 1.28, 0.825], "TPP243": [14.5, 2.49, 2.46, 10, 10, 0.67, 0.68, 0.552], "TPP244": [14.5, 3.95, 3.95, 6.27, 6.27, 0.74, 0.73, 0.655], "TPP245": [14.5, 5.05, 5.05, 10, 10, 2.61, 2.61, 0.415], "TPP246": [14.5, 4.97, 4.97, 20, 20, 5.04, 5.04, 0.242], "TPP247": [14.5, 10, 9.98, 20, 20, 2.59, 2.58, 0.223], "TPP248": [14.5, 20, 20, 20, 20, 4, 4, 0.165], "TPP249": [22, 1.25, 1.25, 2.53, 2.51, 0.35, 0.35, 2.56], "TPP250": [22, 2.51, 2.5, 5.05, 5, 0.63, 0.63, 1.35], "TPP251": [22, 2.5, 2.5, 9.95, 10, 2.58, 2.58, 0.73], "TPP252": [22, 5.05, 5.05, 5.03, 5.03, 1.32, 1.32, 0.97], "TPP253": [22, 5.05, 5.02, 10, 10, 2.59, 2.58, 0.61], "TPP254": [31, 2.5, 2.5, 5, 5, 1.34, 1.34, 1.76], "TPP255": [31, 2.5, 2.5, 10, 10, 0.72, 0.72, 1.18], "TPP256": [31, 4, 4, 6.3, 6.3, 0.72, 0.72, 1.4], "TPP257": [31, 5, 5, 5, 5, 1.35, 1.35, 1.37], "TPP258": [31, 5, 5, 10, 10, 2.6, 2.6, 0.88], "TPP259": [31, 5, 5, 20, 20, 1.34, 1.34, 0.59], "TPP260": [31, 10, 10, 10, 10, 2.5, 2.5, 0.69], "TPP261": [31, 10, 10, 20, 20, 2.6, 2.6, 0.475], "TPP262": [31, 20, 20, 20, 20, 4.1, 4.1, 0.352], "TPP263": [57, 1.28, 1.27, 1.26, 1.26, 0.36, 0.36, 10], "TPP264": [57, 2.48, 2.47, 2.45, 2.45, 0.7, 0.7, 5.05], "TPP265": [57, 2.47, 2.45, 5, 4.97, 0.69, 0.69, 3.5], "TPP266": [57, 2.48, 2.48, 10, 10, 2.57, 2.57, 1.89], "TPP267": [57, 5, 4.98, 4.97, 4.95, 1.31, 1.31, 2.52], "TPP268": [57, 4.98, 4.94, 10, 9.85, 2.57, 2.55, 1.62], "TPP269": [57, 4.98, 4.98, 20, 20, 1.34, 1.34, 1.08], "TPP270": [57, 10, 10, 10, 10, 2.59, 2.58, 1.26], "TPP271": [57, 9.95, 10, 20, 20, 4.97, 4.95, 0.815], "TPP272": [72, 2.49, 2.48, 5, 5, 1.35, 1.35, 4.1], "TPP273": [72, 1.25, 1.25, 1.25, 1.25, 0.42, 0.42, 12], "TPP274": [72, 1.25, 1.25, 2.5, 2.5, 0.46, 0.46, 8.8], "TPP275": [72, 2.51, 2.51, 2.51, 2.5, 0.68, 0.68, 5.35], "TPP276": [72, 2.5, 2.5, 10, 10, 0.71, 0.71, 2.73], "TPP277": [72, 5, 5, 5, 5, 1.36, 1.35, 3.2], "TPP278": [72, 5, 5, 10, 10, 1.35, 1.35, 2.2], "TPP279": [72, 5, 5, 20, 20, 5, 5, 1.2], "TPP280": [72, 10, 10, 9.93, 9.93, 2.64, 2.64, 1.6], "TPP281": [72, 10, 10, 20, 20, 2.62, 2.62, 1.1], "TPP282": [72, 20, 20, 20, 20, 4, 4, 0.815], "TPP283": [90, 1.25, 1.25, 2.48, 2.48, 0.62, 0.62, 10.2], "TPP284": [90, 2.47, 2.46, 5, 4.98, 0.61, 0.61, 5.5], "TPP285": [90, 2.5, 2.5, 9.95, 9.95, 2.61, 2.61, 2.98], "TPP286": [90, 3.92, 3.91, 6.36, 6.34, 0.75, 0.75, 4.1], "TPP287": [90, 5, 5, 10, 10, 2.63, 2.63, 2.55], "TPP288": [90, 5, 5, 20, 20, 1.33, 1.32, 1.7], "TPP289": [90, 10, 10, 20, 20, 5, 5, 1.29], "TPP290": [110, 1.25, 1.25, 2.5, 2.5, 0.62, 0.62, 12.5], "TPP291": [110, 2.5, 2.5, 5, 5, 1.42, 1.42, 6.25], "TPP292": [110, 2.5, 2.5, 10, 10, 0.62, 0.62, 4.08], "TPP293": [110, 4.06, 4.06, 6.32, 6.32, 0.62, 0.62, 4.95], "TPP294": [110, 5, 5, 5, 5, 1.46, 1.46, 4.85], "TPP295": [110, 5, 5, 20, 20, 5, 5, 1.84], "TPP296": [110, 10, 10, 10, 10, 2.65, 2.65, 2.44], "TPP297": [110, 9.93, 9.93, 20, 20, 5.05, 5.05, 1.53], "TPP298": [135, 1.25, 1.25, 1.25, 1.25, 0.31, 0.31, 24], "TPP299": [135, 1.25, 1.25, 2.49, 2.49, 0.31, 0.31, 16.7], "TPP300": [135, 2.5, 2.5, 2.49, 2.49, 0.63, 0.63, 12], "TPP301": [135, 2.48, 2.48, 4.98, 4.98, 0.62, 0.62, 8.3], "TPP302": [135, 2.46, 2.46, 9.9, 9.9, 2.45, 2.45, 4.5], "TPP303": [135, 4.95, 4.95, 4.93, 4.93, 1.56, 1.56, 6], "TPP304": [135, 4.92, 4.92, 10, 10, 2.45, 2.45, 3.86], "TPP305": [135, 19.8, 19.8, 19.8, 19.8, 4, 4, 1.53], "TPP306": [135, 4.95, 4.95, 20, 20, 1.55, 1.55, 2.56], "TPP307": [135, 10, 10, 10, 10, 2.49, 2.49, 3], "TPP308": [135, 10, 10, 20, 20, 2.48, 2.48, 2.07], "TPP309": [160, 1.28, 1.28, 2.56, 2.56, 0.64, 0.64, 18.2], "TPP310": [160, 2.53, 2.53, 5.05, 5.05, 1.28, 1.28, 9.15], "TPP311": [160, 2.5, 2.5, 10, 10, 2.5, 2.5, 5.35], "TPP312": [160, 10.1, 10.1, 20.2, 20.2, 5.05, 5.05, 2.29], "TPP313": [160, 4.1, 4.1, 6.3, 6.3, 0.63, 0.63, 7.25], "TPP314": [160, 5, 5, 10, 10, 1.28, 1.28, 4.92], "TPP315": [160, 5.05, 5.05, 20.2, 20.2, 5.05, 5.05, 2.67], "TPP316": [200, 1.25, 1.25, 2.5, 2.5, 0.31, 0.31, 25.6], "TPP317": [200, 2.5, 2.5, 2.49, 2.49, 0.62, 0.62, 18.6], "TPP318": [200, 2.48, 2.48, 5, 5, 0.62, 0.62, 12.9], "TPP319": [200, 2.5, 2.5, 10, 10, 0.63, 0.63, 8], "TPP320": [200, 5, 5, 5, 5, 1.25, 1.25, 9.3], "TPP321": [200, 5, 5, 20, 20, 1.26, 1.26, 4], "TPP322": [200, 10, 10, 20, 20, 2.48, 2.48, 3.2], "TPP323": [200, 20, 20, 20, 20, 4.07, 4.07, 2.4] }
  };
  const SOV_TX_NAME = { TN: "ТН", TAN: "ТАН", TPP: "ТПП" };
  // a model's family and windings: [{ pins: ["7", "8"] or ["9", "10", "11"] (tapped), v: [V to each tap], i }]
  function sovTx(model) {
    const fam = /^TAN/.test(model) ? "TAN" : /^TPP/.test(model) ? "TPP" : "TN", tab = SOV_TX[fam];
    const key = tab[model] ? model : fam === "TN" ? "TN46" : Object.keys(tab)[0], d = tab[key], no = +key.replace(/\D+/, "");
    const w = [], W = (pins, v, i) => w.push({ pins, v: [].concat(v), i });
    if (fam === "TN") {
      if (no <= 29) { W(["7", "8"], 6.3, d[1]); W(["9", "10", "11"], [5, 6.3], d[2]); if (no >= 12) W(["12", "13", "14"], [5, 6.3], d[3]); }
      else { W(["7", "8"], 6.3, d[1]); W(["9", "10"], 6.3, d[2]); W(["11", "12", "13"], [5, 6.3], d[3]); W(["14", "15", "16"], [5, 6.3], d[4]); }
    } else if (fam === "TAN") {
      [["7", "8"], ["9", "10"], ["11", "12"], ["13", "14"], ["15", "16"], ["17", "18"], ["19", "21"], ["22", "24"]].forEach((p, k) => W(p, d[1 + (k >> 1)], d[5 + (k >> 1)]));
    } else [["11", "12"], ["13", "14"], ["15", "16"], ["17", "18"], ["19", "20"], ["21", "22"]].forEach((p, k) => W(p, d[1 + k], d[7]));
    const va = d[0], vp = 220, reg = 0.227 * Math.pow(va, -0.163), iex = 0.022 * Math.pow(va, 0.35) * 115 / vp;
    w.forEach(x => { const vt = x.v[x.v.length - 1]; x.r = reg / 2 * vt / x.i; x.open = x.v.map(v => v * (1 + reg)); x.share = vt * x.i / va; });
    return { id: key, fam, name: `${SOV_TX_NAME[fam]}${no}-127/220-50`, va, vp, reg, rp: reg / 2 * vp * vp / (va * (1 + reg) * (1 + reg)), lp: vp / (2 * Math.PI * 50 * iex), windings: w };
  }
  // the pins down the right side: each winding's terminals 20 apart, 20 between windings
  function sovTxGeom(m) {
    let y = 0; const pins = [];
    m.windings.forEach(w => { w.pins.forEach((p, k) => pins.push({ id: p, y: y + 20 * k, w })); y += 20 * (w.pins.length - 1) + 20; });
    const h = Math.max(60, y - 20), top = -Math.round(h / 40) * 20;
    pins.forEach(p => { p.y += top; });
    return { pins, top, bottom: top + h };
  }
  // a winding's rms current from the primary's and its own terminals' waves: the open voltage it would
  // have (the primary's, stepped by the turns) less what it has, over its resistance and the primary's as
  // it sees it when every winding carries the same share of its rating
  function sovTxCurrent(m, w, p1, p2, a, b) {
    if (!p1 || !p2 || !a || !b) return null;
    const n = w.open[w.open.length - 1] / m.vp, rt = w.r + m.rp * n * n / w.share; let q = 0;   // the others loaded in step with it
    for (let k = 0; k < p1.length; k++) { const i = ((p1[k] - p2[k]) * n - (a[k] - b[k])) / rt; q += i * i; }
    return Math.sqrt(q / p1.length);
  }

  // ---------------------------------------------------------------------------
  // Drawing sheet (IEC 61082-1: ISO 5457 frame with a reference grid, ISO 7200
  // title block). 4 drawing units per millimetre; landscape sheets.
  // ---------------------------------------------------------------------------
  const MM = 4;
  const SHEETS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
  function sheetGeom(c) {
    const [lw, lh] = SHEETS[c.params.size] || SHEETS.A2, portrait = c.params.orient === "portrait";
    const wmm = portrait ? lh : lw, hmm = portrait ? lw : lh;
    const W = wmm * MM, H = hmm * MM, L = 20 * MM, M = 10 * MM;            // filing margin left, 10 mm elsewhere
    const fx1 = L, fy1 = M, fx2 = W - M, fy2 = H - M;                        // drawing frame
    const cols = Math.max(2, Math.round((fx2 - fx1) / (50 * MM))), rows = Math.max(2, Math.round((fy2 - fy1) / (50 * MM)));
    const tbW = Math.min(180 * MM, fx2 - fx1), tbH = 36 * MM;                // title block, max 180 mm wide
    return { W, H, fx1, fy1, fx2, fy2, cols, rows, tb: { x1: fx2 - tbW, y1: fy2 - tbH, x2: fx2, y2: fy2 } };
  }

  // ---------------------------------------------------------------------------
  // Drawing helpers (local coordinates, already rotated by the caller)
  // ---------------------------------------------------------------------------
  // the lit LEDs' colours (r,g,b)
  const LED_GLOW = { red: "255,69,58", yellow: "255,214,10", green: "48,209,88", blue: "64,156,255" };
  // the glow of a neon (orange), a gas regulator (violet) and a magic eye's target (green)
  const GAS_GLOW = { neon: "255,112,40", gasreg: "190,120,255", eye: "90,255,160", hg: "120,170,255", vfd: "80,255,210" };
  const COL = { body: "#58a6ff", bodySel: "#00e5ff", tube: "#e6edf3", hot: "#ff7b72", text: "#e6edf3", value: "#79c0ff", fill: "#0d1420" };
  // Microcontroller boards (mcu-boards.js): the drawing's box and pins of a board. The analogue and
  // control pins on the left, the digital ones on the right, the supplies on top, ground below
  const MCU_BLINK = "// Blink: the on-board LED, a second on, a second off\nvoid setup() {\n  pinMode(LED_BUILTIN, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(LED_BUILTIN, HIGH);\n  delay(1000);\n  digitalWrite(LED_BUILTIN, LOW);\n  delay(1000);\n}\n";
  // quartz crystals: the frequency, the case, the capacitance between the leads and the load capacitors to use
  const CRYSTALS = {
    "32k768": { name: "32.768 kHz", f: 32768, pkg: "watch crystal, 3 × 8 mm cylinder", c0: 1.5e-12, cl: "12 pF", fp: "XTAL-3X8" },
    "4M": { name: "4 MHz", f: 4e6, pkg: "HC-49S", c0: 4e-12, cl: "22 pF", fp: "XTAL-HC49S" }, "8M": { name: "8 MHz", f: 8e6, pkg: "HC-49S", c0: 4e-12, cl: "22 pF", fp: "XTAL-HC49S" },
    "12M": { name: "12 MHz", f: 12e6, pkg: "HC-49S", c0: 4e-12, cl: "22 pF", fp: "XTAL-HC49S" }, "16M": { name: "16 MHz", f: 16e6, pkg: "HC-49S", c0: 4e-12, cl: "22 pF", fp: "XTAL-HC49S" },
    "20M": { name: "20 MHz", f: 20e6, pkg: "HC-49S", c0: 4e-12, cl: "22 pF", fp: "XTAL-HC49S" }
  };
  const mcuBoard = c => root.McuBoards.get(c && c.params ? c.params.board : c);
  const mcuGeomCache = new Map();
  function mcuGeom(B) {
    if (mcuGeomCache.has(B.id)) return mcuGeomCache.get(B.id);
    const S = B.sym, rst = S.rst, W = B.power, E = B.elec, pwm = k => B.pwm[k] || (B.aw && B.aw.pins && B.aw.pins.includes(k));
    // a bare chip: each pin's number on its case, said with the pin and drawn at it
    const no = id => (B.pinNo && B.pinNo[id] !== undefined ? B.pinNo[id] : null), nos = (id, t) => (no(id) === null ? t : `${t} (${B.portOf && B.portOf[id] ? B.portOf[id] + ", " : ""}pin${/,/.test(no(id)) ? "s" : ""} ${String(no(id)).replace(", ", " and ")} of the case)`);
    const by = k => B.pin(k), P = (id, x, y, side, label, name) => ({ id, x, y, side, label, name: nos(id, name), no: no(id) });
    const io = k => { const q = by(k); return [k, q.label, q.note ? `${q.label.replace(/^~/, "")}: ${q.note.charAt(0).toLowerCase()}${q.note.slice(1)}` : q.label.replace(/^~/, "") + (pwm(k) ? " (PWM)" : q.adc !== undefined ? " (analogue input)" : "")]; };
    const left = [[rst, rst, B.bare ? `RESET: low restarts the sketch (the chip pulls it up with about ${Math.round(B.bare.rst / 1000)} kΩ; 10 kΩ to VCC keeps noise off it)` : rst === "RESET" ? "RESET: low restarts the sketch (pulled up on the board)" : `${rst}: low holds the chip in reset (pulled up on the board)`]];
    if (S.aref) left.push(["AREF", "AREF", B.arch === "avr" ? "AREF: the analogue reference, for analogReference(EXTERNAL)" : "AREF: the analogue reference, for analogReference(AR_EXTERNAL)"]);
    if (S.rst === "RESET" || S.gap) left.push(null);
    S.left.forEach(k => left.push(k ? io(k) : null));
    // the crystal's two pins
    if (S.more) { left.push(null); S.more.forEach(k => left.push([k, k, `${k}: the ${B.bare.xtal / 1e6} MHz crystal goes between XTAL1 and XTAL2, with 22 pF from each to ground`])); }
    const right = S.right.map(k => (k ? io(k) : null));
    // a bare chip keeps the first row free for its clock, written under its name
    if (B.bare) { left.unshift(null); right.unshift(null); }
    const n = Math.max(left.length, right.length), y0 = -10 * Math.floor(n / 2), top = y0 - 20, bot = y0 + 10 * n;
    const pins = [];
    left.forEach((q, k) => { if (q) pins.push(P(q[0], -60, y0 + 10 * k, "l", q[1], q[2])); });
    right.forEach((q, k) => { if (q) pins.push(P(q[0], 60, y0 + 10 * k, "r", q[1], q[2])); });
    // the supplies on top: what each pin is on this board
    const regOf = id => W.regs.find(r => r.out === id), fedBy = id => W.regs.find(r => r.in === id);
    const sup = id => {
      const r = regOf(id), f = fedBy(id);
      if (B.bare) return id === W.vcc ? `${id}: the chip's supply, ${B.bare.vmin} to ${B.bare.vmax} V fed in here, with 100 nF to ground close to the pin` : `${id}: the supply of the analogue inputs: join it to VCC`;
      if (W.vin && W.vin.pin === id && f && f.ext) return `${id}: the board's supply input, ${W.vin.min} to ${W.vin.max} V, through its ${f.v} V regulator`;
      if (W.link && W.link.to === id) return `${id}: the board's supply, from USB through a diode, or ${W.vin.min} to ${W.vin.max} V fed in here; the input of the ${f.v} V regulator`;
      if (id === W.vcc) return W.usbTo === id ? `${id}: the chip's supply, from USB or the regulator (or ${E.vcc} V fed in here)` : r ? `${id}: the chip's supply, from the board's regulator${r.ext ? ` (or ${E.vcc} V fed in here)` : ""}` : `${id}: the module's supply, ${E.vcc} V fed in here (it takes up to 0.5 A in bursts)`;
      if (W.usbTo === id) return `${id}: the USB supply${W.link ? "" : ` (or 5 V fed in here)`}${f ? `, the input of the ${f.v} V regulator` : ""}`;
      return `${id}: ${r.v} V out, ${r.small ? "a few tens of mA" : `${Math.round(r.max * 1000)} mA`} at most`;
    };
    const xs = W.rails.length === 1 ? [0] : W.rails.length === 2 ? (B.bare ? [-20, 20] : [-10, 10]) : [-20, 0, 20];
    W.rails.forEach((id, k) => pins.push(P(id, xs[k], top - 10, "t", id, sup(id))));
    pins.push(P("GND", 0, bot + 10, "b", "GND", "GND: ground"));
    const g = { box: [-40, top, 40, bot], bbox: [-60, top - 10, 60, bot + 10], pins, rst };
    mcuGeomCache.set(B.id, g);
    return g;
  }
  // Display modules (sim-lcd.js): the module as a box, its glass showing the picture of the last run,
  // the header's pins along the bottom in the module's own order
  const lcdModel = c => (root.TubeLcd ? root.TubeLcd.MODELS[c && c.params ? c.params.model : c] || root.TubeLcd.MODELS["1602"] : null);
  const lcdPinIds = c => root.TubeLcd.pinsOf(lcdModel(c), c.params || {});
  function lcdGeom(c) {
    const m = lcdModel(c), ids = lcdPinIds(c), n = ids.length, x0 = -Math.floor((n - 1) / 2) * 10;
    const sw = m.kind === "char" ? m.cols * 7 : m.w, sh = m.kind === "char" ? m.rows * 12 : m.h;
    const span = [x0, x0 + (n - 1) * 10], hw = Math.ceil(Math.max(sw / 2 + 10, -span[0] + 10, span[1] + 10) / 10) * 10, h = Math.ceil((sh + 40) / 20) * 20;
    const top = -h / 2, bot = h / 2;
    const pins = ids.map((id, k) => ({ id, x: x0 + 10 * k, y: bot + 10, name: `${k + 1} ${root.TubeLcd.PIN_NAMES[id] || id}` }));
    return { box: [-hw, top, hw, bot], bbox: [-hw, top, hw, bot + 10], screen: [-sw / 2, top + 9, sw, sh], pins, m };
  }
  function line(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.stroke(); }

  // filled arrowhead with its tip at (x, y), pointing along (dx, dy)
  // behavioural-source expressions (the engine's B element: nodes are indices into its nodes list,
  // i into its ctl list), built without a parser: exp by powers of e, so no function table is needed
  const BX = {
    n: v => ({ k: "n", v }), v: (a, b) => ({ k: "v", a, b }), i: n => ({ k: "i", n }), q: (c, a, b) => ({ k: "?", c, a, b }),
    op: (op, a, b) => ({ k: "b", op, a, b }),
    add: (a, b) => BX.op("+", a, b), sub: (a, b) => BX.op("-", a, b), mul: (...x) => x.reduce((a, b) => BX.op("*", a, b)), div: (a, b) => BX.op("/", a, b),
    exp: x => BX.op("**", BX.n(Math.E), x),
    // 1 / (1 + e^−x): 0 → 1 as x goes from below 0 to above it
    sig: x => BX.div(BX.n(1), BX.add(BX.n(1), BX.exp(BX.mul(BX.n(-1), x)))),
    // tanh(x) = 1 − 2 / (1 + e^2x)
    tanh: x => BX.sub(BX.n(1), BX.div(BX.n(2), BX.add(BX.n(1), BX.exp(BX.mul(BX.n(2), x))))),
    gt: (a, b) => BX.op(">", a, b)
  };
  // an expression's node indices moved up by k (the element's own two nodes come first)
  function shiftAst(t, k) {
    if (!t || typeof t !== "object") return t;
    if (t.k === "v") return { k: "v", a: t.a + k, b: t.b + k };
    const o = {}; for (const key in t) o[key] = Array.isArray(t[key]) ? t[key].map(x => shiftAst(x, k)) : (t[key] && typeof t[key] === "object" ? shiftAst(t[key], k) : t[key]); return o;
  }
  // an IC drawn as a box: each lead from its pin to the box's edge, the pin's short name (pin.t) inside
  function icPins(ctx, c, b, slant) {
    const def = c && LIB[c.type], pins = def ? def.pins(c) : [];
    ctx.font = "7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textBaseline = "middle";
    // names along the top or bottom wider than their pins' spacing (AGNDL, AGNDR): every other one a row further in
    const inner = new Set(), [bx0, by0, bx1, by1] = b;
    [ps => ps.filter(p => p.y < by0 && p.x >= bx0 && p.x <= bx1), ps => ps.filter(p => p.y > by1 && p.x >= bx0 && p.x <= bx1)].forEach(pick => {
      const row = pick(pins).filter(p => p.t).sort((a, b2) => a.x - b2.x);
      if (row.some((p, i) => i && (String(p.t).length + String(row[i - 1].t).length) * 2.1 > p.x - row[i - 1].x - 1.5)) row.forEach((p, i) => i % 2 && inner.add(p));
    });
    pins.forEach(p => {
      const [x0, y0, x1, y1] = b;
      if (p.x < x0) { line(ctx, [p.x, p.y, x0, p.y]); ctx.textAlign = "left"; if (p.t) ctx.fillText(p.t, x0 + 3, p.y); }
      else if (p.x > x1) { line(ctx, [p.x, p.y, x1, p.y]); ctx.textAlign = "right"; if (p.t) ctx.fillText(p.t, x1 - 3, p.y); }
      else if (p.y < y0) { const e = slant ? y0 + (y1 - y0) / 2 * ((p.x - x0) / (x1 - x0)) : y0; line(ctx, [p.x, p.y, p.x, e]); ctx.textAlign = "center"; if (p.t) ctx.fillText(p.t, p.x, e + (inner.has(p) ? 13 : 6)); }
      else if (p.y > y1) { const e = slant ? y1 - (y1 - y0) / 2 * ((p.x - x0) / (x1 - x0)) : y1; line(ctx, [p.x, p.y, p.x, e]); ctx.textAlign = "center"; if (p.t) ctx.fillText(p.t, p.x, e - (inner.has(p) ? 13 : 6)); }
    });
  }
  function icBox(ctx, c, b, title) {
    ctx.fillStyle = COL.fill; ctx.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); ctx.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
    icPins(ctx, c, b, false);
    ctx.font = "bold 8px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(title, 0, 0);
  }
  function arrowHead(ctx, x, y, dx, dy, len, half) {
    const l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - ux * len - uy * half, y - uy * len + ux * half); ctx.lineTo(x - ux * len + uy * half, y - uy * len - ux * half); ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle; ctx.fill();
  }
  // IEC 60617 S00687 / S00688 transistor with envelope: base bar, collector and emitter at
  // an angle, the emitter arrow pointing out (NPN) or in (PNP)
  function drawBjt(ctx, c, pol) {
    ctx.beginPath(); ctx.arc(3, 0, 19, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
    line(ctx, [-30, 0, -8, 0]);
    ctx.lineWidth = 3; line(ctx, [-8, -11, -8, 11]); ctx.lineWidth = 2;
    line(ctx, [-8, -5, 10, -15, 10, -30]);
    line(ctx, [-8, 5, 10, 15, 10, 30]);
    if (pol > 0) arrowHead(ctx, 8, 13.9, 18, 10, 7, 3.5);
    else arrowHead(ctx, -5, 6.7, -18, -10, 7, 3.5);
  }
  // IEC 60617 S00706-S00709 insulated-gate FET with envelope: gate lead on the source side,
  // channel broken (enhancement) or solid (depletion), substrate arrow in (N) or out (P), tied to the source
  // (bulk: a four-terminal MOSFET, its substrate lead out to the right instead of tied to the source)
  function drawMos(ctx, c, pol, bulk) {
    const m = MOSFETS[c.params.model] || {}, depletion = pol > 0 ? m.vto < 0 : m.vto > 0;
    ctx.beginPath(); ctx.arc(3, 0, 19, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
    line(ctx, [-30, 10, -11, 10]); line(ctx, [-11, -10, -11, 10]);
    ctx.lineWidth = 2.5;
    if (depletion) line(ctx, [-5, -12, -5, 12]);
    else { line(ctx, [-5, -12, -5, -6]); line(ctx, [-5, -3, -5, 3]); line(ctx, [-5, 6, -5, 12]); }
    ctx.lineWidth = 2;
    line(ctx, [-5, -9, 10, -9, 10, -30]);
    line(ctx, [-5, 9, 10, 9, 10, 30]);
    if (bulk) line(ctx, [-5, 0, 30, 0]); else line(ctx, [-5, 0, 10, 0, 10, 9]);
    if (pol > 0) arrowHead(ctx, -4, 0, -1, 0, 7, 3.5); else arrowHead(ctx, 9, 0, 1, 0, 7, 3.5);
  }

  // IEC 60617 S00700 / S00701 junction FET with envelope: the channel a solid bar, drain and source
  // leads off its ends, the gate at its middle with the arrow pointing in (N) or out (P)
  function drawJfet(ctx, c, pol) {
    ctx.beginPath(); ctx.arc(3, 0, 19, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
    line(ctx, [-30, 0, -5, 0]);
    ctx.lineWidth = 2.5; line(ctx, [-5, -12, -5, 12]); ctx.lineWidth = 2;
    line(ctx, [-5, -9, 10, -9, 10, -30]);
    line(ctx, [-5, 9, 10, 9, 10, 30]);
    if (pol > 0) arrowHead(ctx, -6, 0, 1, 0, 7, 3.5); else arrowHead(ctx, -20, 0, -1, 0, 7, 3.5);
  }
  // a three-terminal regulator: the box with IN, OUT and ADJ / GND marked at their pins, the
  // marks upright however the part is turned
  function drawReg(ctx, c, third) {
    const m = third ? { adj: third === "ADJ" } : REGS[c.params.model] || REGS.LM317, turn = -((c.rot || 0) & 3) * Math.PI / 2;
    ctx.fillStyle = COL.fill; ctx.fillRect(-30, -20, 60, 40); ctx.strokeRect(-30, -20, 60, 40);
    line(ctx, [-40, 0, -30, 0]); line(ctx, [30, 0, 40, 0]); line(ctx, [0, 20, 0, 30]);
    ctx.font = "8px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    [["IN", -21, 0], ["OUT", 19, 0], [m.adj ? "ADJ" : "GND", 0, 12]].forEach(([t, x, y]) => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.fillText(t, 0, 0); ctx.restore(); });
  }
  // IEC 60617 S00661 breakdown diode, cathode up, with the reference input (a TL431)
  // (a fixed one, the LM4040, without it)
  function drawShunt(ctx, fixed) {
    line(ctx, [0, -30, 0, -7]); line(ctx, [0, 7, 0, 30]);
    ctx.beginPath(); ctx.moveTo(-8, 7); ctx.lineTo(0, -7); ctx.lineTo(8, 7); ctx.closePath(); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
    line(ctx, [-8, -7, 8, -7]); line(ctx, [-11, -3, -8, -7]); line(ctx, [8, -7, 11, -11]);
    if (!fixed) line(ctx, [-30, 0, -4, 0]);
  }

  // a controlled source: the diamond of a dependent source on the output pins (+ / − for a
  // voltage, the arrow of the current for a current), the control pins on the left, marked + and −
  function drawControlled(ctx, current) {
    line(ctx, [10, -30, 10, -14]); line(ctx, [10, 14, 10, 30]);
    line(ctx, [-30, -20, -16, -20]); line(ctx, [-30, 20, -16, 20]);
    ctx.beginPath(); ctx.moveTo(10, -14); ctx.lineTo(24, 0); ctx.lineTo(10, 14); ctx.lineTo(-4, 0); ctx.closePath(); ctx.stroke();
    if (current) { line(ctx, [10, 8, 10, -6]); line(ctx, [6, -2, 10, -8, 14, -2]); }
    else { line(ctx, [7, -6, 13, -6]); line(ctx, [10, -9, 10, -3]); line(ctx, [7, 6, 13, 6]); }
    ctx.fillStyle = COL.text; ctx.font = "9px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText("+", -22, -13); ctx.fillText("−", -22, 13);
    ctx.textBaseline = "alphabetic";
  }
  const DRAW = {
    resistor(ctx, c) {
      line(ctx, [-30, 0, -15, 0]); line(ctx, [15, 0, 30, 0]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-15, -6, 30, 12); ctx.strokeRect(-15, -6, 30, 12);
      // rated power marked inside the body (ГОСТ 2.728-74): 0.125 W //, 0.25 W /, 0.5 W —,
      // 1 W |, 2 W ||, above that the watts in Roman numerals (III, V, X, XX)
      const w = +c.params.w, X = x => { line(ctx, [x - 3, -4, x + 3, 4]); line(ctx, [x - 3, 4, x + 3, -4]); };
      if (!w) return;
      ctx.save(); ctx.lineWidth = 1.4;
      if (w === 0.125) { line(ctx, [-6, 4, -2, -4]); line(ctx, [2, 4, 6, -4]); }
      else if (w === 0.25) line(ctx, [-2, 4, 2, -4]);
      else if (w === 0.5) line(ctx, [-8, 0, 8, 0]);
      else if (w === 1) line(ctx, [0, -4, 0, 4]);
      else if (w === 2) { line(ctx, [-3, -4, -3, 4]); line(ctx, [3, -4, 3, 4]); }
      else if (w === 3) { line(ctx, [-5, -4, -5, 4]); line(ctx, [0, -4, 0, 4]); line(ctx, [5, -4, 5, 4]); }
      else if (w === 5) line(ctx, [-4, -4, 0, 4, 4, -4]);
      else if (w === 10) X(0);
      else if (w === 20) { X(-4); X(4); }
      ctx.restore();
    },
    attn(ctx, c) {
      // a resistor with a wiper and the step marks along it: a switched (stepped) control
      line(ctx, [-30, 0, -15, 0]); line(ctx, [15, 0, 30, 0]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-15, -6, 30, 12); ctx.strokeRect(-15, -6, 30, 12);
      for (let k = 0; k < 6; k++) line(ctx, [-12.5 + k * 5, 6, -12.5 + k * 5, 3]);
      const wx = -15 + 30 * (Math.round(+c.params.step || 1) - 1) / 23;
      line(ctx, [0, -20, 0, -14, wx, -14, wx, -7]);
      ctx.beginPath(); ctx.moveTo(wx - 3, -11); ctx.lineTo(wx, -7); ctx.lineTo(wx + 3, -11); ctx.stroke();
    },
    pot(ctx, c) {
      line(ctx, [-30, 0, -15, 0]); line(ctx, [15, 0, 30, 0]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-15, -6, 30, 12); ctx.strokeRect(-15, -6, 30, 12);
      const wx = -15 + 30 * (c.params.pos !== undefined ? c.params.pos : 0.5);
      line(ctx, [0, -20, 0, -14, wx, -14, wx, -7]);
      ctx.beginPath(); ctx.moveTo(wx - 3, -11); ctx.lineTo(wx, -7); ctx.lineTo(wx + 3, -11); ctx.stroke();
      if (c.params.sw === "spst") {
        // the switch under the track, linked to the knob (dashed): closed once it leaves the end
        const on = c.params.pos > 0.03;
        line(ctx, [-10, 20, -6, 20]); line(ctx, [6, 20, 10, 20]);
        line(ctx, on ? [-6, 20, 6, 19] : [-6, 20, 5, 13]);
        ctx.save(); ctx.setLineDash([2, 2]); line(ctx, [0, on ? 19.5 : 16.5, 0, 6]); ctx.restore();
      }
    },
    capacitor(ctx) {
      line(ctx, [-20, 0, -4, 0]); line(ctx, [4, 0, 20, 0]);
      ctx.lineWidth = 2.5; line(ctx, [-4, -11, -4, 11]); line(ctx, [4, -11, 4, 11]);
    },
    electrolytic(ctx) {
      // IEC 60617 S00571 polarized capacitor: two plates, "+" at the positive one
      line(ctx, [-20, 0, -4, 0]); line(ctx, [4, 0, 20, 0]);
      ctx.lineWidth = 2.5; line(ctx, [-4, -11, -4, 11]); line(ctx, [4, -11, 4, 11]);
      ctx.lineWidth = 1.2; line(ctx, [-14, -10, -8, -10]); line(ctx, [-11, -13, -11, -7]);
    },
    capcan(ctx, c) {
      // a polarized capacitor (IEC 60617 S00571) per section, their minus plates on one bus to the
      // common minus pin, framed by a dashed line: one can
      const n = (CANCAPS[c && c.params.model] || { cs: [0, 0] }).cs.length;
      for (let k = 0; k < n; k++) {
        const y = 24 * k;
        line(ctx, [-20, y, -4, y]); line(ctx, [4, y, 12, y]);
        ctx.lineWidth = 2.5; line(ctx, [-4, y - 9, -4, y + 9]); line(ctx, [4, y - 9, 4, y + 9]);
        ctx.lineWidth = 1.2; line(ctx, [-13, y - 8, -8, y - 8]); line(ctx, [-10.5, y - 10.5, -10.5, y - 5.5]);
      }
      line(ctx, [12, 0, 12, 24 * (n - 1)]); line(ctx, [12, 0, 20, 0]);
      ctx.save(); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; ctx.strokeRect(-16, -12, 32, 24 * (n - 1) + 24); ctx.restore();
    },
    inductor(ctx) {
      line(ctx, [-30, 0, -20, 0]); line(ctx, [20, 0, 30, 0]);
      // IEC 60617 S00585 inductor with magnetic core: one line parallel to the winding
      ctx.beginPath(); for (let i = 0; i < 4; i++) ctx.arc(-15 + i * 10, 0, 5, Math.PI, 0); ctx.stroke();
      line(ctx, [-20, -9, 20, -9]);
    },
    cmchoke(ctx) {
      // IEC 60617 S00585 twice: two windings on one core (the two core lines between them), the
      // dots at the start of each winding
      line(ctx, [-30, -10, -20, -10]); line(ctx, [20, -10, 30, -10]); line(ctx, [-30, 10, -20, 10]); line(ctx, [20, 10, 30, 10]);
      ctx.beginPath(); for (let i = 0; i < 4; i++) ctx.arc(-15 + i * 10, -10, 5, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 4; i++) ctx.arc(-15 + i * 10, 10, 5, 0, Math.PI); ctx.stroke();
      line(ctx, [-20, -2, 20, -2]); line(ctx, [-20, 2, 20, 2]);
      ctx.fillStyle = ctx.strokeStyle; [-16, 16].forEach(y => { ctx.beginPath(); ctx.arc(-22, y, 1.6, 0, 2 * Math.PI); ctx.fill(); });
    },
    speaker(ctx) {
      line(ctx, [0, -20, 0, -8, -4, -8]); line(ctx, [0, 20, 0, 8, -4, 8]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-4, -8, 8, 16); ctx.strokeRect(-4, -8, 8, 16);
      ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(14, -16); ctx.lineTo(14, 16); ctx.lineTo(4, 8); ctx.stroke();
    },
    diode(ctx, c) {
      line(ctx, [-20, 0, -7, 0]); line(ctx, [7, 0, 20, 0]);
      ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, 0); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      line(ctx, [7, -8, 7, 8]);
      // IEC 60617 S00657 Schottky diode: the cathode bar hooked at both ends
      const d = c && c.type === "diode" && DIODES[c.params.model];
      if (d && (d.kind === "schottky" || d.kind === "sic")) { line(ctx, [7, -8, 11, -8, 11, -5]); line(ctx, [7, 8, 3, 8, 3, 5]); }
    },
    bridge(ctx, c) {
      // four diodes on a diamond, all pointing to + (right); the pin marks upright however it is turned
      const turn = -((c && c.rot || 0) & 3) * Math.PI / 2;
      line(ctx, [0, -30, 0, -20]); line(ctx, [0, 20, 0, 30]); line(ctx, [-30, 0, -20, 0]); line(ctx, [20, 0, 30, 0]);
      ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(20, 0); ctx.lineTo(0, 20); ctx.lineTo(-20, 0); ctx.closePath(); ctx.stroke();
      // a small diode on each side, along the side, anode to cathode toward +
      const dio = (x1, y1, x2, y2) => {
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, ux = (x2 - x1) / Math.hypot(x2 - x1, y2 - y1), uy = (y2 - y1) / Math.hypot(x2 - x1, y2 - y1), px = -uy, py = ux, s = 4;
        ctx.beginPath(); ctx.moveTo(mx - ux * s + px * s, my - uy * s + py * s); ctx.lineTo(mx + ux * s, my + uy * s); ctx.lineTo(mx - ux * s - px * s, my - uy * s - py * s); ctx.closePath(); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
        line(ctx, [mx + ux * s + px * s, my + uy * s + py * s, mx + ux * s - px * s, my + uy * s - py * s]);
      };
      dio(0, -20, 20, 0); dio(0, 20, 20, 0); dio(-20, 0, 0, -20); dio(-20, 0, 0, 20);
      ctx.font = "9px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      [["+", 25, -6], ["−", -25, -6], ["~", 6, -25], ["~", 6, 25]].forEach(([t, x, y]) => { ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.fillText(t, 0, 0); ctx.restore(); });
    },
    // IEC 60617 S00665-like current-regulator diode: a diode whose bar carries a constant-current mark
    crd(ctx) {
      line(ctx, [-20, 0, -7, 0]); line(ctx, [7, 0, 20, 0]);
      ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, 0); ctx.lineTo(-7, 8); ctx.closePath(); ctx.stroke();
      line(ctx, [7, -8, 7, 8]); line(ctx, [11, -8, 11, 8]);
    },
    // a current source IC: the current-source circle (arrow V+ to V−) with the R pin
    ccsic(ctx) {
      line(ctx, [0, -30, 0, -12]); line(ctx, [0, 12, 0, 30]); line(ctx, [-30, 10, -14, 10, -10, 6]);
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, 2 * Math.PI); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      line(ctx, [0, -7, 0, 7]); arrowHead(ctx, 0, 8, 0, 1, 5, 2.5);
      ctx.font = "8px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("V+", 4, -20); ctx.fillText("V−", 4, 20); ctx.fillText("R", -26, 4);
    },
    optocoupler(ctx, c) { drawOpto(ctx, c, false); },
    // the audio ICs of 3.280.0: a box with each pin's name inside by its lead (the LM13700's OTA a triangle)
    ota(ctx, c) {
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.moveTo(-30, -35); ctx.lineTo(30, 0); ctx.lineTo(-30, 35); ctx.closePath(); ctx.fill(); ctx.stroke();
      icPins(ctx, c, [-30, -35, 30, 35], true);
      ctx.save(); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(-8, 0, 6, 0, 2 * Math.PI); ctx.stroke(); ctx.beginPath(); ctx.arc(-2, 0, 6, 0, 2 * Math.PI); ctx.stroke(); ctx.restore();
    },
    diffrx(ctx, c) { icBox(ctx, c, [-30, -30, 30, 30], "RX"); },
    micpre(ctx, c) { icBox(ctx, c, [-30, -30, 30, 30], "MIC"); },
    classd(ctx, c) { icBox(ctx, c, [-30, -30, 30, 30], "CLASS D"); },
    // a motor driver IC: its type written up the middle, clear of the pin names
    mdrv(ctx, c) {
      const m = mdrvOf(c), k = MOTOR_DRIVERS[c.params.model] ? c.params.model : "DRV8833";
      icBox(ctx, c, mdrvGeom(m).box, "");
      ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(k, 0, 0); ctx.restore();
    },
    gdrv(ctx, c) {
      const k = GATE_DRIVERS[c.params.model] ? c.params.model : "UCC27524";
      icBox(ctx, c, mdrvGeom(gdrvOf(c)).box, "");
      ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(k, 0, 0); ctx.restore();
    },
    darl(ctx, c) {
      const k = DARLINGTONS[c.params.model] ? c.params.model : "ULN2003A";
      icBox(ctx, c, mdrvGeom(darlOf(c)).box, "");
      ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(k, 0, 0); ctx.restore();
    },
    bldcdrv(ctx, c) {
      const k = BLDC_DRIVERS[c.params.model] ? c.params.model : "DRV10983";
      icBox(ctx, c, mdrvGeom(bldcDrvOf(c)).box, "");
      ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(k, 0, 0); ctx.restore();
    },
    // (a box taller than the pins' rows: the sense pins' names on top and bottom stay clear of the outputs')
    balout(ctx, c) { icBox(ctx, c, [-30, -34, 30, 34], "DRV"); },
    vca(ctx, c) { icBox(ctx, c, [-30, -30, 30, 30], "VCA"); },
    bargraph(ctx, c) { icBox(ctx, c, [-40, -60, 40, 60], (c && c.params.model) || "LM3915"); },
    // a charge-pump inverter: its box, the pump capacitor's pins on top, the output marked −V
    chargepump(ctx) {
      ctx.fillStyle = COL.fill; ctx.fillRect(-30, -20, 60, 40); ctx.strokeRect(-30, -20, 60, 40);
      line(ctx, [-40, 0, -30, 0]); line(ctx, [30, 0, 40, 0]); line(ctx, [0, 20, 0, 30]); line(ctx, [-15, -30, -15, -20]); line(ctx, [15, -30, 15, -20]);
      ctx.font = "8px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("V+", -21, 0); ctx.fillText("−V", 21, 0); ctx.fillText("GND", 0, 13); ctx.fillText("C+", -15, -13); ctx.fillText("C−", 15, -13);
    },
    zener(ctx) {
      DRAW.diode(ctx);
      // IEC 60617 S00661 breakdown diode: the cathode bar bent at its ends
      line(ctx, [3, -11, 7, -8]); line(ctx, [7, 8, 11, 11]);
    },
    led(ctx, c) {
      // lit by its simulated current (c._lit, 0 to 1, set while the sheet is drawn): the triangle
      // filled with its colour
      const lit = c && c._lit, col = LED_GLOW[c && c.params.color] || LED_GLOW.red;
      DRAW.diode(ctx);
      if (lit > 0) {
        ctx.beginPath(); ctx.moveTo(-7, -8); ctx.lineTo(7, 0); ctx.lineTo(-7, 8); ctx.closePath();
        ctx.fillStyle = `rgba(${col},${(0.25 + 0.75 * lit).toFixed(3)})`; ctx.fill(); ctx.stroke();
      }
      // IEC 60617 S00641 light-emitting diode: two arrows pointing away
      ctx.lineWidth = 1.3;
      [[0, -9], [7, -7]].forEach(([x, y]) => {
        line(ctx, [x, y, x + 7, y - 9]);
        ctx.beginPath(); ctx.moveTo(x + 7, y - 9); ctx.lineTo(x + 2.6, y - 7.2); ctx.lineTo(x + 6, y - 4.6); ctx.closePath(); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
      });
    },
    opamp(ctx, c) {
      // IEC 60617 S01240 amplifier: the qualifying triangle and ∞ (an operational amplifier),
      // the inputs marked + and −
      ctx.fillStyle = COL.fill; ctx.fillRect(-30, -30, 60, 60); ctx.strokeRect(-30, -30, 60, 60);
      line(ctx, [-40, -10, -30, -10]); line(ctx, [-40, 10, -30, 10]); line(ctx, [30, 0, 40, 0]); line(ctx, [0, -40, 0, -30]); line(ctx, [0, 30, 0, 40]);
      if ((OPAMPS[c.params.model] || {}).cc === 0) { line(ctx, [-20, -40, -20, -30]); line(ctx, [20, -40, 20, -30]); }
      ctx.save(); ctx.lineWidth = 1.5; line(ctx, [-6, -22, 6, -16, -6, -10, -6, -22]); ctx.restore();
      ctx.font = "12px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("∞", 8, -16); ctx.fillText("−", -26, -10); ctx.fillText("+", -26, 10);
      ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText("V+", 9, -24); ctx.fillText("V−", 9, 24);
    },
    // a power amplifier IC: the op-amp's box (S01240, a triangle without ∞: a fixed-purpose
    // amplifier), with the extra pins of the LM386 (gain 1, 8; bypass) and the LM3886 (GND, mute)
    chipamp(ctx, c) {
      ctx.fillStyle = COL.fill; ctx.fillRect(-30, -30, 60, 60); ctx.strokeRect(-30, -30, 60, 60);
      line(ctx, [-40, -10, -30, -10]); line(ctx, [-40, 10, -30, 10]); line(ctx, [30, 0, 40, 0]); line(ctx, [0, -40, 0, -30]); line(ctx, [0, 30, 0, 40]);
      const k = c && c.params.model;
      if (k === "LM386") { line(ctx, [-20, -40, -20, -30]); line(ctx, [20, -40, 20, -30]); line(ctx, [20, 30, 20, 40]); }
      if (k === "LM3886" || k === "TDA7265" || MW15(k)) { line(ctx, [-20, 30, -20, 40]); line(ctx, [20, 30, 20, 40]); }
      if (MW15(k)) { line(ctx, [-20, -40, -20, -30]); line(ctx, [20, -40, 20, -30]); }
      ctx.save(); ctx.lineWidth = 1.5; line(ctx, [-6, -22, 6, -16, -6, -10, -6, -22]); ctx.restore();
      ctx.font = "12px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("−", -26, -10); ctx.fillText("+", -26, 10);
      ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "center";
      ctx.fillText("V+", 9, -24);
      if (k === "LM3886" || k === "TDA7265") { ctx.fillText("V−", 0, 23); ctx.fillText("GND", -18, 23); ctx.fillText("MUTE", 19, 23); }
      else if (MW15(k)) { ctx.fillText("V−", 0, 23); ctx.fillText("GND", -18, 23); ctx.fillText("BST", 19, 23); ctx.fillText("MUTE", -16, -23); ctx.fillText("STBY", 18, -16); }
      else ctx.fillText(SINGLE(k) ? "GND" : "V−", 9, 24);
      if (k === "LM386") { ctx.fillText("G", -20, -24); ctx.fillText("G", 20, -24); ctx.fillText("BYP", 20, 16); }
      ctx.fillText("PWR", 14, 2);
    },
    npn(ctx, c) { drawBjt(ctx, c, 1); },
    pnp(ctx, c) { drawBjt(ctx, c, -1); },
    nmos(ctx, c) { drawMos(ctx, c, 1); },
    njf(ctx, c) { drawJfet(ctx, c, 1); },
    pjf(ctx, c) { drawJfet(ctx, c, -1); },
    reg: drawReg,
    tl431: (ctx, c) => drawShunt(ctx, c && (SHUNTS[c.params.model] || {}).fixed),
    pmos(ctx, c) { drawMos(ctx, c, -1); },
    switch(ctx, c) {
      // IEC 60617 change-over contact: common on the left, fixed contacts A (top)
      // and B (bottom) as line ends with a seat; the blade rests on the closed one
      line(ctx, [-30, 0, -12, 0]); line(ctx, [8, -10, 30, -10]); line(ctx, [8, 10, 30, 10]);
      line(ctx, [8, -10, 8, -6]); line(ctx, [8, 10, 8, 6]);
      line(ctx, [-12, 0, 8, c.params.pos === "B" ? 6 : -6]);
      ctx.font = "8px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center";
      ctx.fillText("A", 22, -13); ctx.fillText("B", 22, 19);
    },
    // an on–off contact (IEC 60617 S00227 make contact): a toggle's lever, or a push button's
    // actuator (S00253) over a contact that makes (NO) or breaks (NC) as it is pushed
    spst(ctx, c) {
      const shut = (c.params.pos === "on") !== (c.params.kind === "nc");
      line(ctx, [-30, 0, -12, 0]); line(ctx, [12, 0, 30, 0]);
      if (c.params.kind === "toggle" || c.params.kind === "standby") { line(ctx, [-12, 0, 12, shut ? -2 : -11]); line(ctx, [12, 0, 12, -4]); if (c.params.kind === "standby") { ctx.font = "7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.fillText("STBY", 0, 8); } }
      else {
        const nc = c.params.kind === "nc", y = shut ? (nc ? 0 : -1.5) : (nc ? -10 : -7), yb = nc ? (c.params.pos === "on" ? -10 : -3) : (c.params.pos === "on" ? -3 : -10);
        line(ctx, [-12, y, 12, y]); line(ctx, [-12, 0, -12, y]); line(ctx, [12, 0, 12, nc ? 4 : y]);
        if (nc) line(ctx, [12, 4, 12, 0]);
        ctx.save(); ctx.setLineDash([2, 2]); line(ctx, [0, y, 0, yb - 4]); ctx.restore(); line(ctx, [-5, yb - 4, 5, yb - 4]); line(ctx, [-5, yb - 4, -5, yb - 6]); line(ctx, [5, yb - 4, 5, yb - 6]);
      }
    },
    // a rotary selector: the wiper from the common to the way it is set to, each way a contact on an arc
    rotary(ctx, c) {
      const n = rotaryWays(c), on = Math.min(Math.max(Math.round(+c.params.pos) || 1, 1), n);
      line(ctx, [-30, 0, -14, 0]);
      ctx.beginPath(); ctx.arc(-14, 0, 2.5, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
      for (let k = 1; k <= n; k++) {
        const y = 10 * (2 * k - n - 1);
        line(ctx, [8, y, 30, y]); ctx.beginPath(); ctx.arc(8, y, 1.8, 0, Math.PI * 2); ctx.stroke();
        if (k === on) { ctx.save(); ctx.lineWidth = 2.4; line(ctx, [-14, 0, 6, y]); ctx.restore(); }
      }
      ctx.font = "7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      for (let k = 1; k <= n; k++) ctx.fillText(String(k), 18, 10 * (2 * k - n - 1) - 5);
      ctx.textBaseline = "alphabetic";
    },
    // a 3PDT footswitch: three change-over contacts (as the Switch's) one above the other, linked by
    // the dashed line of one actuator, a foot-operated push (IEC 60617 S00256) on top
    footsw(ctx, c) {
      const b = c.params.pos === "B";
      for (const y of [-30, 0, 30]) {
        line(ctx, [-30, y, -12, y]); line(ctx, [8, y - 10, 30, y - 10]); line(ctx, [8, y + 10, 30, y + 10]);
        line(ctx, [8, y - 10, 8, y - 6]); line(ctx, [8, y + 10, 8, y + 6]);
        line(ctx, [-12, y, 8, y + (b ? 6 : -6)]);
      }
      ctx.save(); ctx.setLineDash([2, 2]); ctx.lineWidth = 1; line(ctx, [-2, -42, -2, 33]); ctx.restore();
      line(ctx, [-8, -42, 4, -42]); line(ctx, [-8, -42, -8, -39]);
    },
    // a mains switch: two make contacts on one lever (dashed), and a lit rocker's neon across the
    // switched side
    mainssw(ctx, c) {
      const on = c.params.pos === "on";
      for (const y of [-20, 20]) { line(ctx, [-30, y, -10, y]); line(ctx, [10, y, 30, y]); line(ctx, [-10, y, 10, on ? y - 2 : y - 10]); line(ctx, [10, y, 10, y - 4]); }
      ctx.save(); ctx.setLineDash([2, 2]); ctx.lineWidth = 1; line(ctx, [0, -16, 0, 16]); ctx.restore();
      if (c.params.kind !== "toggle") {
        line(ctx, [20, -20, 20, -7]); line(ctx, [20, 7, 20, 20]);
        const lit = on && c._lit;
        ctx.beginPath(); ctx.arc(20, 0, 6, 0, Math.PI * 2);
        if (lit) { ctx.fillStyle = `rgba(${GAS_GLOW.neon},0.8)`; ctx.fill(); }
        ctx.stroke(); line(ctx, [17, -3, 17, 3]); line(ctx, [23, -3, 23, 3]);
      }
    },
    // a thermal delay relay: the heater (a resistor's box with the heat sign, IEC 60617 S00305 with
    // a thermal relay's mark) and its normally open contact, linked by the dashed line
    delayrelay(ctx, c) {
      const on = !!(c && c._on);
      line(ctx, [-20, -30, -20, -12]); line(ctx, [-20, 12, -20, 30]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-28, -12, 16, 24); ctx.strokeRect(-28, -12, 16, 24);
      line(ctx, [-28, -4, -24, -4, -24, 4, -16, 4, -16, -4, -12, -4]);
      line(ctx, [20, -30, 20, -10]); line(ctx, [20, 30, 20, 10]); line(ctx, [16, -10, 20, -10]);
      line(ctx, [20, 10, on ? 20 : 13, on ? -9 : -7]);
      ctx.save(); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; line(ctx, [-12, 0, on ? 20 : 16, 0]); ctx.restore();
    },
    // a reverb tank: the channel (a long box), a spring's coil between the two transducers' coils
    reverb(ctx) {
      line(ctx, [-40, -10, -30, -10]); line(ctx, [-40, 10, -30, 10]); line(ctx, [30, -10, 40, -10]); line(ctx, [30, 10, 40, 10]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-30, -16, 60, 32); ctx.strokeRect(-30, -16, 60, 32);
      for (const x of [-24, 18]) { ctx.strokeRect(x, -10, 6, 20); line(ctx, [x + (x < 0 ? -6 : 12), -10, x + (x < 0 ? 0 : 6), -10]); line(ctx, [x + (x < 0 ? -6 : 12), 10, x + (x < 0 ? 0 : 6), 10]); }
      ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-18, 0);
      for (let k = 0; k <= 18; k++) ctx.lineTo(-18 + k * 2, k % 2 ? -4 : 4);
      ctx.lineTo(18, 0); ctx.stroke();
    },
    // a load box: a resistor's box with the heat sign, and the speaker output's tap
    loadbox(ctx, c) {
      line(ctx, [-30, -20, -10, -20, -10, -14]); line(ctx, [-30, 20, -10, 20, -10, 14]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-16, -14, 12, 28); ctx.strokeRect(-16, -14, 12, 28);
      if (c && c.params.kind !== "resistive") { ctx.beginPath(); ctx.arc(-10, -4, 3, Math.PI, 0); ctx.arc(-10, 2, 3, Math.PI, 0); ctx.stroke(); }
      line(ctx, [-2, -10, 2, -6, -2, -2, 2, 2]);
      if (c && c.params.att !== "off") { line(ctx, [-4, -2, 12, -2, 12, -20, 30, -20]); arrowHead(ctx, -4, -2, -1, 0, 4, 2); line(ctx, [-10, 20, 30, 20]); }
      else { ctx.save(); ctx.setLineDash([2, 2]); ctx.lineWidth = 1; line(ctx, [20, -20, 30, -20]); line(ctx, [20, 20, 30, 20]); ctx.restore(); }
    },
    // a variac (IEC 60617 S00843, an autotransformer with an adjustable tap): one winding, the wiper
    variac(ctx) {
      line(ctx, [-30, -20, -6, -20, -6, -16]); line(ctx, [-30, 20, -6, 20, -6, 16]);
      ctx.beginPath(); for (let k = 0; k < 4; k++) ctx.arc(-6, -12 + k * 8, 4, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      line(ctx, [30, -20, 10, -20, 10, -4]); line(ctx, [10, -4, 0, -4]); arrowHead(ctx, -1, -4, -1, 0, 4, 2);
      line(ctx, [-18, 14, 6, -14]); arrowHead(ctx, 7, -15, 1, -1.2, 4, 2);
    },
    // a bias probe: the 1 Ω resistor in the cathode lead, a meter (mA) across it
    biasprobe(ctx) {
      line(ctx, [-30, -10, -18, -10]); line(ctx, [-30, 10, -18, 10]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-22, -6, 8, 12); ctx.strokeRect(-22, -6, 8, 12); line(ctx, [-18, -10, -18, -6]); line(ctx, [-18, 6, -18, 10]);
      line(ctx, [-18, -10, 2, -10, 2, -7]); line(ctx, [-18, 10, 2, 10, 2, 7]);
      ctx.beginPath(); ctx.arc(2, 0, 7, 0, Math.PI * 2); ctx.stroke();
      ctx.font = "6px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("mA", 2, 0); ctx.textBaseline = "alphabetic";
      line(ctx, [30, -10, 18, -10]); ctx.beginPath(); ctx.arc(18, -10, 1.8, 0, Math.PI * 2); ctx.stroke();
    },
    // a relay (IEC 60617 S00305 coil, S00229 change-over contacts) with the contacts linked to the
    // coil by a dashed line; drawn at rest, or pulled in when the simulation has it so (c._on)
    relay(ctx, c) {
      const m = RELAYS[c.params.model] || RELAYS["G5LE-1"], on = !!(c && c._on);
      line(ctx, [-20, -30, -20, -10]); line(ctx, [-20, 10, -20, 30]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-28, -10, 16, 20); ctx.strokeRect(-28, -10, 16, 20);
      for (let k = 1; k <= m.poles; k++) {
        const x = 30 * k - 10;
        line(ctx, [x, 30, x, 10]); line(ctx, [x - 10, -30, x - 10, -10]); line(ctx, [x + 10, -30, x + 10, -10]);
        line(ctx, [x - 10, -10, x - 6, -10]);
        line(ctx, [x, 10, on ? x + 10 : x - 7, on ? -9 : -9]);
      }
      ctx.save(); ctx.setLineDash([3, 3]); ctx.lineWidth = 1; line(ctx, [-12, 0, 30 * m.poles - 10 + (on ? 5 : -3), 0]); ctx.restore();
    },
    // a vactrol (IEC 60617 S00658 optocoupler): the LED on the left, the photoresistor on the right,
    // light arrows between them, in one case; the LED fills with its colour by its current (c._lit)
    vactrol(ctx, c) {
      ctx.save(); ctx.lineWidth = 1; ctx.strokeRect(-24, -22, 48, 44); ctx.restore();
      line(ctx, [-30, -10, -14, -10, -14, -6]); line(ctx, [-30, 10, -14, 10, -14, 6]);
      const lit = c && c._lit;
      ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(-8, -6); ctx.lineTo(-14, 5); ctx.closePath();
      if (lit > 0) { ctx.fillStyle = `rgba(${LED_GLOW.red},${(0.25 + 0.75 * lit).toFixed(3)})`; ctx.fill(); }
      ctx.stroke(); line(ctx, [-20, 5, -8, 5]);
      line(ctx, [30, -10, 14, -10, 14, -9]); line(ctx, [30, 10, 14, 10, 14, 9]);
      ctx.fillStyle = COL.fill; ctx.fillRect(10, -9, 8, 18); ctx.strokeRect(10, -9, 8, 18);
      ctx.lineWidth = 1.2;
      [-4, 3].forEach(y => { line(ctx, [-5, y, 6, y]); arrowHead(ctx, 8, y, 1, 0, 4, 2); });
    },
    // a guitar pickup: the bobbin with its six pole pieces, a coil winding round it
    pickup(ctx) {
      line(ctx, [0, -30, 0, -16]); line(ctx, [0, 16, 0, 30]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-9, -16, 18, 32); ctx.strokeRect(-9, -16, 18, 32);
      ctx.fillStyle = ctx.strokeStyle;
      for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.arc(0, -12.5 + k * 5, 1.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.lineWidth = 1; line(ctx, [-12, -10, 12, -8]); line(ctx, [-12, 8, 12, 10]);
    },
    // a phono cartridge: the record (a disc with its label) and the stylus on it
    phono(ctx) {
      line(ctx, [0, -30, 0, -14]); line(ctx, [0, 14, 0, 30]);
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 9, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 2; line(ctx, [16, -16, 6, 6]); line(ctx, [6, 6, 4, 9]);
    },
    note(ctx, c) {
      ctx.fillStyle = c._sel ? COL.bodySel : COL.text; ctx.font = `${+c.params.size || 12}px ui-monospace, monospace`;
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.fillText(c.params.text || "", 0, 0);
    },
    frame(ctx, c) {
      const g = sheetGeom(c), p = c.params, z = 5 * MM;                     // reference-grid band 5 mm
      ctx.save();
      ctx.strokeStyle = c._sel ? COL.bodySel : "#8b949e"; ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 0.7; ctx.strokeRect(0, 0, g.W, g.H);                  // trimmed sheet
      ctx.lineWidth = 2.8; ctx.strokeRect(g.fx1, g.fy1, g.fx2 - g.fx1, g.fy2 - g.fy1);   // frame, 0.7 mm
      ctx.lineWidth = 0.7; ctx.strokeRect(g.fx1 + z, g.fy1 + z, g.fx2 - g.fx1 - 2 * z, g.fy2 - g.fy1 - 2 * z);
      ctx.font = `${3.5 * MM}px ui-monospace, monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const cw = (g.fx2 - g.fx1) / g.cols, rh = (g.fy2 - g.fy1) / g.rows;
      for (let i = 0; i < g.cols; i++) {
        const x = g.fx1 + (i + 0.5) * cw;
        if (i) { line(ctx, [g.fx1 + i * cw, g.fy1, g.fx1 + i * cw, g.fy1 + z]); line(ctx, [g.fx1 + i * cw, g.fy2 - z, g.fx1 + i * cw, g.fy2]); }
        ctx.fillText(String(i + 1), x, g.fy1 + z / 2); ctx.fillText(String(i + 1), x, g.fy2 - z / 2);
      }
      for (let j = 0; j < g.rows; j++) {
        const y = g.fy1 + (j + 0.5) * rh, ch = "ABCDEFGHJKLMNPRSTUVWXYZ"[j] || "?";   // I and O are not used
        if (j) { line(ctx, [g.fx1, g.fy1 + j * rh, g.fx1 + z, g.fy1 + j * rh]); line(ctx, [g.fx2 - z, g.fy1 + j * rh, g.fx2, g.fy1 + j * rh]); }
        ctx.fillText(ch, g.fx1 + z / 2, y); ctx.fillText(ch, g.fx2 - z / 2, y);
      }
      // title block (ISO 7200): identification and descriptive fields
      const t = g.tb, X = v => t.x1 + v * MM, Y = v => t.y1 + v * MM;
      ctx.fillStyle = COL.fill; ctx.fillRect(t.x1, t.y1, t.x2 - t.x1, t.y2 - t.y1);
      ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2.8; ctx.strokeRect(t.x1, t.y1, t.x2 - t.x1, t.y2 - t.y1); ctx.lineWidth = 0.7;
      [[0, 9, 180, 9], [0, 18, 180, 18], [0, 27, 110, 27], [110, 0, 110, 36], [145, 18, 145, 36], [55, 27, 55, 36], [70, 0, 70, 18], [145, 0, 145, 9]].forEach(([a, b, c2, d]) => line(ctx, [X(a), Y(b), X(c2), Y(d)]));
      // each field: a small caption and its value, shrunk to fit the field width (w mm)
      const field = (x, y, w, label, val, size) => {
        ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillStyle = "#8b949e"; ctx.font = `${2 * MM}px ui-monospace, monospace`; ctx.fillText(label, X(x + 1), Y(y + 0.8));
        let h = (size || 3.5) * MM; ctx.font = `${h}px ui-monospace, monospace`;
        const tw = ctx.measureText(val || "").width, room = (w - 2) * MM;
        ctx.fillStyle = COL.text;
        if (tw > room && h * room / tw < 2.2 * MM) {
          // too long for one line at a readable size: two or three lines, words kept whole
          const words = String(val).split(/\s+/), at = h / 2.2 / MM;
          let lines = [String(val)];
          for (const n of [2, 3]) {
            const per = tw / n; lines = [""];
            words.forEach(wd => { const cur = lines[lines.length - 1]; if (cur && ctx.measureText(cur + " " + wd).width > per * 1.15 && lines.length < n) lines.push(wd); else lines[lines.length - 1] = cur ? cur + " " + wd : wd; });
            if (Math.max(...lines.map(l => ctx.measureText(l).width)) * at <= room * 1.0001 || n === 3) break;
          }
          const lh = Math.min(h, 5.2 * MM / lines.length, h * room / Math.max(...lines.map(l => ctx.measureText(l).width)));
          ctx.font = `${lh}px ui-monospace, monospace`;
          lines.forEach((l, i) => ctx.fillText(l, X(x + 1), Y(y + 3.3) + i * lh));
          return;
        }
        if (tw > room) { h = Math.max(1.6 * MM, h * room / tw); ctx.font = `${h}px ui-monospace, monospace`; }
        ctx.fillText(val || "", X(x + 1), Y(y + 3.4 + ((size || 3.5) - h / MM) / 2));
      };
      field(0, 0, 70, "Responsible department", p.dept); field(70, 0, 40, "Technical reference", p.reference);
      field(110, 0, 35, "Document type", p.doctype); field(145, 0, 35, "Document status", p.status);
      field(0, 9, 70, "Created by", p.creator); field(70, 9, 40, "Approved by", p.approver); field(110, 9, 70, "Legal owner", p.owner);
      field(0, 18, 110, "Title", p.title, 5); field(110, 18, 35, "Identification number", p.docno, 4.2); field(145, 18, 35, "Rev.", revOf(p.rev));
      field(0, 27, 55, "Date of issue", p.date); field(55, 27, 55, "Lang.", p.lang); field(110, 27, 35, "Sheet", p.sheet); field(145, 27, 35, "Standards", "IEC 61082", 2.6);
      ctx.restore();
    },
    // hierarchical sheet port: where a wire leaves its sheet for the sheet symbol's pin of the
    // same name on the sheet above. The flag says which way the signal goes (into the sheet's
    // circuit, out of it, both ways, a supply); the name is drawn upright by the app
    hport(ctx, c) {
      line(ctx, [0, 0, 6, 0]);
      const d = c.params.dir;
      if (d === "in") line(ctx, [6, 0, 12, -6, 26, -6, 26, 6, 12, 6, 6, 0]);
      else if (d === "out") line(ctx, [6, -6, 20, -6, 26, 0, 20, 6, 6, 6, 6, -6]);
      else if (d === "pwr") { ctx.strokeRect(6, -6, 20, 12); line(ctx, [10, -6, 10, 6]); }
      else line(ctx, [6, 0, 12, -6, 20, -6, 26, 0, 20, 6, 12, 6, 6, 0]);
    },
    // hierarchical sheet symbol: a box standing for a sheet below, its ports as pins on its edge
    sheetsym(ctx, c) {
      const p = c.params, w = +p.w || 160, h = +p.h || 100;
      ctx.save();
      ctx.fillStyle = "rgba(121,192,255,0.06)"; ctx.fillRect(0, 0, w, h);
      ctx.lineWidth = Math.max(ctx.lineWidth, 2); ctx.strokeRect(0, 0, w, h);
      ctx.restore();
      ctx.save();
      ctx.font = "9px ui-monospace, Menlo, monospace"; ctx.textBaseline = "middle"; ctx.fillStyle = COL.value;
      (p.pins || []).forEach(q => {
        const a = +q.a || 0, at = q.s === "R" ? [w, a] : q.s === "T" ? [a, 0] : q.s === "B" ? [a, h] : [0, a];
        // a small flag inside the edge for each pin, its name beside it
        const inward = q.s === "R" ? [-1, 0] : q.s === "T" ? [0, 1] : q.s === "B" ? [0, -1] : [1, 0];
        line(ctx, [at[0], at[1], at[0] + inward[0] * 6, at[1] + inward[1] * 6]);
        if (q.s === "L" || q.s === "R") { ctx.textAlign = q.s === "L" ? "left" : "right"; ctx.fillText(q.n, at[0] + inward[0] * 9, at[1]); }
        else { ctx.textAlign = "center"; ctx.fillText(q.n, at[0], at[1] + inward[1] * 12); }
      });
      ctx.restore();
    },
    // sheet connector (interruption point, IEC 61082-1 6.4): conductor end with an open
    // arrow; the signal name and the cross-reference are drawn upright by the app
    offsheet(ctx) {
      line(ctx, [0, 0, 8, 0]); line(ctx, [8, -6, 20, 0, 8, 6, 8, -6]);
    },
    // net label (a local label, KiCad's "label"): names the wire it sits on, joining every label
    // of that name on the same sheet; the app draws its tick and name upright (cad-app.js drawComp)
    // bus: its segments thick (relative to the part's point); its name is drawn upright by the app
    bus(ctx, c) {
      ctx.save(); ctx.lineWidth = Math.max(ctx.lineWidth * 2.6, 4); ctx.lineCap = "round"; ctx.lineJoin = "round";
      (c.params.segs || []).forEach(s => line(ctx, s));
      // bus entries brought from KiCad (diagonals to the wires' ends); the app draws its own at wires that end on the bus
      ctx.lineWidth = Math.max(ctx.lineWidth / 2.6, 1.5); (c.params.entries || []).forEach(s => line(ctx, s));
      if (c.id === "pal-thumb") { ctx.lineWidth = 1.5; [10, 30, 50].forEach(x => line(ctx, [x, 0, x + 8, -8, x + 8, -18])); }
      ctx.restore();
    },
    netlabel(ctx, c) {
      // on the sheet the app draws it (upright whatever the turn); a picture of the part (the parts
      // panel) shows its tick and name
      if (!c || c.id !== "pal-thumb") return;
      line(ctx, [0, 0, 0, -4]);
      ctx.save(); ctx.font = "bold 11px ui-monospace, Menlo, monospace"; ctx.fillStyle = COL.text; ctx.textAlign = "left";
      ctx.fillText(String(c.params.name || ""), 3, -5); ctx.restore();
    },
    // jack socket: the sleeve's long contact, the tip's spring (and the ring's), the switch contact
    // under the tip that rests on it until a plug goes in; the body on the plug's side
    jack(ctx, c) {
      const j = JACKS[c.params.kind] || JACKS["TS-SW"];
      if (j.at) {
        // a chassis socket: its body with the kind written in, a lead to each pin; the DC socket's
        // switch drawn as the jack's is, resting on the sleeve with no plug
        const ys = j.pins.map(id => j.at[id][0]);
        ctx.fillStyle = COL.fill; ctx.fillRect(-12, -28, 26, 56); ctx.strokeRect(-12, -28, 26, 56);
        j.pins.forEach((id, i) => { if (id !== "SW") line(ctx, [-30, ys[i], -12, ys[i]]); });
        ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        j.pins.forEach((id, i) => { if (id !== "SW") ctx.fillText(id.replace("-", "−"), -10, ys[i]); });
        ctx.save(); ctx.translate(8, 0); ctx.rotate(-Math.PI / 2); ctx.textAlign = "center"; ctx.font = "bold 8px ui-monospace, monospace"; ctx.fillText(j.tag, 0, 0); ctx.restore();
        if (j.sw === "S") { const shut = c.params.plug !== "in"; line(ctx, [-30, -10, -20, -10, -20, 0, shut ? -20 : -14, shut ? 20 : 12]); }
        ctx.textBaseline = "alphabetic";
        return;
      }
      ctx.fillStyle = COL.fill; ctx.fillRect(4, -28, 10, 56); ctx.strokeRect(4, -28, 10, 56);
      line(ctx, [-30, 20, 4, 20]);
      line(ctx, [-30, -20, -4, -20, 0, -24, 4, -20]);
      if (j.pins.includes("R")) line(ctx, [-30, 0, -4, 0, 0, -4, 4, 0]);
      if (j.pins.includes("SW")) {
        const shut = c.params.plug !== "in";
        line(ctx, [-30, -10, -10, -10, -10, shut ? -19 : -14]);
        if (!shut) { ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("plug", 9, 34); }
      }
    },
    // IEC inlet: a box with the three contacts, protective earth marked
    iec(ctx) {
      ctx.fillStyle = COL.fill; ctx.fillRect(-12, -28, 30, 56); ctx.strokeRect(-12, -28, 30, 56);
      line(ctx, [-30, -20, -12, -20]); line(ctx, [-30, 0, -12, 0]); line(ctx, [-30, 20, -12, 20]);
      ctx.fillStyle = COL.value; ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("L", -8, -20); ctx.fillText("N", -8, 0);
      line(ctx, [-8, 20, -2, 20]); line(ctx, [-2, 15, -2, 25]); line(ctx, [0, 17, 0, 23]); line(ctx, [2, 19, 2, 21]);
      ctx.textBaseline = "alphabetic";
    },
    // terminal block: a terminal circle per way (IEC 60617 S00017), the outside wire's stub beyond it
    terminal(ctx, c) {
      const n = LIB.terminal.pins(c).length;
      ctx.strokeRect(-8, -8, 12, 20 * (n - 1) + 16);
      for (let i = 0; i < n; i++) { line(ctx, [-30, i * 20, -5, i * 20]); ctx.beginPath(); ctx.arc(-2, i * 20, 3, 0, Math.PI * 2); ctx.stroke(); line(ctx, [1, i * 20, 12, i * 20]); }
    },
    header(ctx, c) {
      const n = LIB.header.pins(c).length;
      ctx.strokeRect(-8, -8, 12, 20 * (n - 1) + 16);
      for (let i = 0; i < n; i++) { line(ctx, [-30, i * 20, -5, i * 20]); ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(-5, i * 20 - 2.5, 6, 5); line(ctx, [1, i * 20, 12, i * 20]); }
    },
    // XT power connector: the housing with its chamfered − end; pins (male) or sockets (female), + and − marked
    xt(ctx, c) {
      const male = (XTS[c.params.model] || {}).g !== "F";
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.moveTo(-10, -9); ctx.lineTo(14, -9); ctx.lineTo(14, 23); ctx.lineTo(10, 29); ctx.lineTo(-6, 29); ctx.lineTo(-10, 23); ctx.closePath(); ctx.fill(); ctx.stroke();
      for (const y of [0, 20]) {
        line(ctx, [-30, y, male ? -4 : -3, y]);
        if (male) { ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(-4, y - 2, 9, 4); }
        else { ctx.beginPath(); ctx.arc(1, y, 4, Math.PI / 2, Math.PI * 1.5); ctx.stroke(); }
      }
      ctx.fillStyle = COL.value; ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("+", 10, 0); ctx.fillText("−", 10, 20); ctx.textBaseline = "alphabetic";
    },
    // a Molex header: the housing, a pin per contact numbered as Molex numbers them (a dual row's second row on the right)
    molex(ctx, c) {
      const pins = LIB.molex.pins(c), dual = pins.some(p => p.x > 0), rows = Math.max(...pins.map(p => p.y)) / 20 + 1, x1 = dual ? -14 : -8, x2 = dual ? 14 : 8;
      ctx.fillStyle = COL.fill; ctx.fillRect(x1, -9, x2 - x1, 20 * (rows - 1) + 18); ctx.strokeRect(x1, -9, x2 - x1, 20 * (rows - 1) + 18);
      ctx.font = "7px ui-monospace, monospace"; ctx.textBaseline = "middle";
      pins.forEach(p => {
        const s = p.x < 0 ? -1 : 1;
        line(ctx, [p.x, p.y, s * (Math.abs(x1) + 1), p.y]); ctx.fillStyle = ctx.strokeStyle; ctx.fillRect(s > 0 ? x2 - 5 : x1 - 1, p.y - 2, 6, 4);
        ctx.fillStyle = COL.value; ctx.textAlign = s < 0 ? "left" : "right"; ctx.fillText(p.id, s * (Math.abs(x1) - 7), p.y);
      });
      ctx.textBaseline = "alphabetic";
    },
    faston(ctx) {
      line(ctx, [-20, 0, -6, 0]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-6, -4, 16, 8); ctx.strokeRect(-6, -4, 16, 8);
      ctx.beginPath(); ctx.arc(4, 0, 1.5, 0, Math.PI * 2); ctx.stroke();
    },
    // IEC 60617 S00362 fuse: the body with the fuse wire through it
    fuse(ctx, c) {
      line(ctx, [-30, 0, -15, 0]); line(ctx, [15, 0, 30, 0]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-15, -6, 30, 12); ctx.strokeRect(-15, -6, 30, 12);
      line(ctx, [-15, 0, 15, 0]);
      // a thermal fuse: the temperature mark (IEC 60617 S00228's θ) beside it
      if (c && c.params && c.params.speed === "TF") { ctx.font = "8px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.fillText("θ", 0, -9); }
    },
    // IEC 60617 S00566 resistor with inherent variability: the slanted line with its foot, "−t°"
    // (an NTC thermistor) or "U" (a voltage-dependent resistor)
    ntc(ctx) {
      DRAW.resistor(ctx, { params: {} });
      line(ctx, [-18, 10, -12, 10, 12, -10]);
      ctx.fillStyle = COL.value; ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.fillText("−t°", -6, 18);
    },
    // a temperature sensor (NTC): the resistor with the bent line of a non-linear one, and its −t°
    thermistor(ctx) { DRAW.ntc(ctx); },
    // a rotary encoder with its push switch: the knob with its mark (turned as its detents count), the
    // contacts A and B round the common C on the left, the switch's two pins on the right
    encoder(ctx, c) {
      const p = (c && c.params) || {}, n = +p.detents || 20, a = (c && c._encPos !== undefined ? c._encPos : +p.pos || 0) * 2 * Math.PI / n - Math.PI / 2, down = c && (c._down !== undefined ? c._down : p.down === "yes");
      [-20, 0, 20].forEach(y => line(ctx, [-30, y, -18, y])); [-20, 20].forEach(y => line(ctx, [18, y, 30, y]));
      ctx.fillStyle = COL.fill; ctx.fillRect(-18, -27, 36, 54); ctx.strokeRect(-18, -27, 36, 54);
      ctx.beginPath(); ctx.arc(2, 0, 11, 0, Math.PI * 2); ctx.stroke();
      line(ctx, [2 + 5 * Math.cos(a), 5 * Math.sin(a), 2 + 11 * Math.cos(a), 11 * Math.sin(a)]);
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(2, 0, 3, 0, Math.PI * 2); if (down) { ctx.fillStyle = COL.value; ctx.fill(); } ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left";
      ctx.fillText("A", -16, -17.5); ctx.fillText("C", -16, -3); ctx.fillText("B", -16, 22.5);
      ctx.textAlign = "right"; ctx.fillText("S1", 16, -17.5); ctx.fillText("S2", 16, 22.5);
    },
    // a hobby servo: its case, the horn at its angle (0° left, 90° up, 180° right) over the half-circle
    // of its travel, the three leads: signal, supply, ground
    chip(ctx, c) { const g = busChipGeom(c), m = busChip(c); icBox(ctx, c, g.box, ""); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(m.bus, m.right.length ? 0 : 8, 0); },
    servo(ctx, c) {
      const p = (c && c.params) || {}, ang = c && c._ang !== undefined && c._ang !== null ? c._ang : isFinite(+p.angle) ? +p.angle : 90, th = Math.PI * (1 - ang / 180);
      [-20, 0, 20].forEach(y => line(ctx, [-30, y, -18, y]));
      ctx.fillStyle = COL.fill; ctx.fillRect(-18, -27, 36, 54); ctx.strokeRect(-18, -27, 36, 54);
      const cont = !!servoModel(c).cont;
      ctx.lineWidth = 1; ctx.beginPath(); if (cont) ctx.arc(4, 0, 13, 0, Math.PI * 2); else ctx.arc(4, 4, 13, Math.PI, 0); ctx.stroke();
      const hy = cont ? 0 : 4;
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(4, hy, 3, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 3; line(ctx, [4 + 3 * Math.cos(th), hy - 3 * Math.sin(th), 4 + 12 * Math.cos(th), hy - 12 * Math.sin(th)]); ctx.lineWidth = 2;
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left";
      ctx.fillText("S", -16, -17.5); ctx.fillText("+", -16, 2.5); ctx.fillText("−", -16, 22.5);
      ctx.textAlign = "center"; ctx.fillText(cont ? "360°" : `${Math.round(ang)}°`, 4, 21);
    },
    // a DC motor: a circle with M, a mark on its rim that turns with the shaft (c._ang, degrees)
    dcmotor(ctx, c) {
      const ang = c && c._ang !== undefined && c._ang !== null ? c._ang : 0, th = (ang - 90) * Math.PI / 180;
      line(ctx, [-30, -10, -8, -10, -4, -6]); line(ctx, [-30, 10, -8, 10, -4, 6]);
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.arc(14, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "bold 13px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("M", 14, 1);
      ctx.lineWidth = 3; line(ctx, [14 + 13 * Math.cos(th), 13 * Math.sin(th), 14 + 19 * Math.cos(th), 19 * Math.sin(th)]); ctx.lineWidth = 2;
      ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.fillText("+", -28, -16); ctx.fillText("−", -28, 16);
    },
    // an AC motor: a circle with M and "~", its leads, a mark on its rim (c._ang)
    acmotor(ctx, c) {
      const three = acPins(c).length === 3, ang = c && c._ang !== undefined && c._ang !== null ? c._ang : 0, th = (ang - 90) * Math.PI / 180;
      if (three) { line(ctx, [-30, -20, -10, -20, -6, -14]); line(ctx, [-30, 0, -6, 0]); line(ctx, [-30, 20, -10, 20, -6, 14]); }
      else { line(ctx, [-30, -10, -8, -10, -4, -6]); line(ctx, [-30, 10, -8, 10, -4, 6]); }
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.arc(14, 0, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "bold 12px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("M", 14, -3);
      ctx.lineWidth = 1.5; ctx.beginPath(); for (let k = 0; k <= 16; k++) { const x = 7 + 14 * k / 16, y = 8 - 3 * Math.sin(k / 16 * 2 * Math.PI); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke();
      ctx.lineWidth = 3; line(ctx, [14 + 13 * Math.cos(th), 13 * Math.sin(th), 14 + 19 * Math.cos(th), 19 * Math.sin(th)]); ctx.lineWidth = 2;
      if (three) { ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.fillText("C", -28, -25); ctx.fillText("M", -28, -5); ctx.fillText("A", -28, 15); }
    },
    // a solenoid: its coil and the plunger, drawn pulled in as far as the simulation has it (c._pos, 0 out … 1 in)
    solenoid(ctx, c) {
      const pos = c && c._pos !== undefined && c._pos !== null ? c._pos : 0;
      line(ctx, [-30, -10, -10, -10, -10, -14]); line(ctx, [-30, 10, -10, 10, -10, 14]);
      ctx.lineWidth = 1.5; ctx.beginPath(); for (let k = 0; k < 4; k++) ctx.arc(-10, -10.5 + k * 7 + 3.5, 3.5, -Math.PI / 2, Math.PI / 2); ctx.stroke(); ctx.lineWidth = 2;
      ctx.fillStyle = COL.fill; ctx.fillRect(-4, -16, 22, 32); ctx.strokeRect(-4, -16, 22, 32);
      const px = 6 + 14 * (1 - pos);
      ctx.fillStyle = COL.value; ctx.fillRect(px - 8, -5, 26, 10); ctx.strokeRect(px - 8, -5, 26, 10);
      line(ctx, [px + 18, 0, px + 22, 0]);
    },
    // a brushless motor: a circle with "BLDC", three phase leads and the Hall leads, a mark on its rim (c._ang)
    bldc(ctx, c) {
      const ids = bldcPins(c), n = ids.length, ang = c && c._ang !== undefined && c._ang !== null ? c._ang : 0, th = (ang - 90) * Math.PI / 180, R = Math.min(22, n * 10 - 2), cx = 18;
      ids.forEach((id, i) => { const y = -(n - 1) * 10 + i * 20; line(ctx, [-30, y, -6, y]); });
      if (n > 3) { ctx.fillStyle = COL.fill; ctx.fillRect(-6, -(n * 10), 50, n * 20); ctx.strokeRect(-6, -(n * 10), 50, n * 20); }
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.arc(cx, n > 3 ? -30 : 0, n > 3 ? 18 : R, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const cy = n > 3 ? -30 : 0, rr = n > 3 ? 18 : R;
      ctx.fillStyle = COL.value; ctx.font = "bold 9px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("BLDC", cx, cy + 1);
      ctx.lineWidth = 3; line(ctx, [cx + (rr - 6) * Math.cos(th), cy + (rr - 6) * Math.sin(th), cx + (rr - 1) * Math.cos(th), cy + (rr - 1) * Math.sin(th)]); ctx.lineWidth = 2;
      ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left";
      ids.forEach((id, i) => ctx.fillText(id.replace("-", "−"), n > 3 ? -4 : -28, -(n - 1) * 10 + i * 20 + (n > 3 ? 0 : -5)));
    },
    // an optical encoder: its round body, the slotted disc turned to where the run or the hand has it (c._encPos
    // cycles, or params.pos), its five leads
    optenc(ctx, c) {
      const p = (c && c.params) || {}, n = +p.ppr || 600, pos = c && c._encPos !== undefined ? c._encPos : +p.pos || 0, a0 = pos / n * 2 * Math.PI - Math.PI / 2, cx = 14;
      [-40, -20, 0, 20, 40].forEach(y => line(ctx, [-30, y, -14, y]));
      ctx.fillStyle = COL.fill; ctx.fillRect(-14, -44, 50, 88); ctx.strokeRect(-14, -44, 50, 88);
      ctx.beginPath(); ctx.arc(cx, 0, 19, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 1;
      for (let k = 0; k < 16; k++) { const a = a0 + k * Math.PI / 8; line(ctx, [cx + 13 * Math.cos(a), 13 * Math.sin(a), cx + 17 * Math.cos(a), 17 * Math.sin(a)]); }
      ctx.beginPath(); ctx.arc(cx, 0, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 3; line(ctx, [cx + 5 * Math.cos(a0), 5 * Math.sin(a0), cx + 11 * Math.cos(a0), 11 * Math.sin(a0)]); ctx.lineWidth = 2;
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      [["+", -40], ["0V", -20], ["A", 0], ["B", 20], ["Z", 40]].forEach(([t, y]) => ctx.fillText(t, -12, y - 5));
    },
    // a gear motor with an encoder: the motor's circle (its mark turning, c._ang), the encoder's box behind it
    encmotor(ctx, c) {
      const ang = c && c._ang !== undefined && c._ang !== null ? c._ang : 0, th = (ang - 90) * Math.PI / 180;
      line(ctx, [-30, -50, -8, -50, -8, -46]); line(ctx, [-30, -30, -8, -30, -8, -34]);
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.arc(14, -40, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "bold 13px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("M", 14, -39);
      ctx.lineWidth = 3; line(ctx, [14 + 12 * Math.cos(th), -40 + 12 * Math.sin(th), 14 + 17 * Math.cos(th), -40 + 17 * Math.sin(th)]); ctx.lineWidth = 2;
      [-10, 10, 30, 50].forEach(y => line(ctx, [-30, y, -8, y]));
      ctx.fillStyle = COL.fill; ctx.fillRect(-8, -18, 44, 76); ctx.strokeRect(-8, -18, 44, 76);
      ctx.setLineDash([3, 3]); line(ctx, [14, -22, 14, -18]); ctx.setLineDash([]);
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left";
      [["VCC", -10], ["GND", 10], ["A", 30], ["B", 50]].forEach(([t, y]) => ctx.fillText(t, -6, y));
      ctx.textAlign = "center"; ctx.fillText("ENC", 22, 20);
      ctx.textAlign = "left"; ctx.fillText("+", -28, -56); ctx.fillText("−", -28, -24);
    },
    // a fan: its frame, the hub and seven blades turned to where the simulation has them (c._ang), its leads
    fan(ctx, c) {
      const ids = fanPins(c), n = ids.length, ang = c && c._ang !== undefined && c._ang !== null ? c._ang : 0, cx = 18, R = 20;
      ids.forEach((id, i) => { const y = -(n - 1) * 10 + i * 20; line(ctx, [-30, y, -6, y]); });
      ctx.fillStyle = COL.fill; ctx.fillRect(-6, -24, 48, 48); ctx.strokeRect(-6, -24, 48, 48);
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, 0, R, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 7; k++) {
        const a = (ang + k * 360 / 7) * Math.PI / 180, b = a + 0.7;
        ctx.beginPath(); ctx.moveTo(cx + 5 * Math.cos(a), 5 * Math.sin(a)); ctx.quadraticCurveTo(cx + 15 * Math.cos(a + 0.2), 15 * Math.sin(a + 0.2), cx + 18 * Math.cos(b), 18 * Math.sin(b)); ctx.stroke();
      }
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, 0, 5, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      const sh = { "V+": "+", GND: "−", TACH: "T", PWM: "P" };
      ids.forEach((id, i) => ctx.fillText(sh[id], -28, -(n - 1) * 10 + i * 20 - 5));
    },
    // a motorised pot: its track or two, the wipers at the place the simulation has them (c._pos), the motor
    // under them, joined to the wipers by the shaft (dashed)
    motorpot(ctx, c) {
      const two = +c.params.gangs !== 1, pos = c && c._pos !== undefined && c._pos !== null ? c._pos : +c.params.pos || 0, ym = two ? 50 : 10;
      const track = y => {
        line(ctx, [-30, y, -15, y]); line(ctx, [15, y, 30, y]);
        ctx.fillStyle = COL.fill; ctx.fillRect(-15, y - 6, 30, 12); ctx.strokeRect(-15, y - 6, 30, 12);
        const wx = -15 + 30 * pos;
        line(ctx, [0, y - 20, 0, y - 14, wx, y - 14, wx, y - 7]);
        ctx.beginPath(); ctx.moveTo(wx - 3, y - 11); ctx.lineTo(wx, y - 7); ctx.lineTo(wx + 3, y - 11); ctx.stroke();
      };
      track(-30); if (two) track(10);
      line(ctx, [-30, ym, -9, ym]); line(ctx, [9, ym, 30, ym]);
      ctx.fillStyle = COL.fill; ctx.beginPath(); ctx.arc(0, ym, 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "bold 9px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("M", 0, ym + 0.5);
      ctx.font = "7px ui-monospace, monospace"; ctx.fillText("+", -24, ym - 6); ctx.fillText("−", 24, ym - 6);
      ctx.save(); ctx.setLineDash([2, 2]); ctx.lineWidth = 1; line(ctx, [20, ym - 9, 20, -24]); ctx.restore();
    },
    l298n(ctx, c) { icBox(ctx, c, [-28, -70, 28, 70], ""); ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("L298N", 0, 0); ctx.restore(); },
    // a stepper motor: its case seen from the shaft, the rotor's mark at its angle (the simulation's, c._ang
    // in degrees), its leads with their names
    stepper(ctx, c) {
      const ids = stepperPins(c), n = ids.length, hh = n * 10 + 4, ang = c && c._ang !== undefined && c._ang !== null ? c._ang : 0, th = (ang - 90) * Math.PI / 180;
      ctx.fillStyle = COL.fill; ctx.fillRect(-18, -hh, 62, 2 * hh); ctx.strokeRect(-18, -hh, 62, 2 * hh);
      ids.forEach((id, i) => line(ctx, [-30, -(n - 1) * 10 + i * 20, -18, -(n - 1) * 10 + i * 20]));
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(18, 0, 19, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; line(ctx, [18 + 17 * Math.cos(a), 17 * Math.sin(a), 18 + 19 * Math.cos(a), 19 * Math.sin(a)]); }
      ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(18, 0, 4, 0, Math.PI * 2); ctx.stroke();
      ctx.lineWidth = 3; line(ctx, [18 + 4 * Math.cos(th), 4 * Math.sin(th), 18 + 15 * Math.cos(th), 15 * Math.sin(th)]); ctx.lineWidth = 2;
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ids.forEach((id, i) => ctx.fillText(id.replace("-", "−"), -16, -(n - 1) * 10 + i * 20));
    },
    uln2003(ctx, c) { icBox(ctx, c, [-28, -60, 28, 60], ""); ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("ULN2003", 0, 0); ctx.restore(); },
    stepdrv(ctx, c) { icBox(ctx, c, [-30, stepdrvModel(c).tmc ? -90 : -80, 30, 80], ""); ctx.save(); ctx.rotate(-Math.PI / 2); ctx.font = "bold 7px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(stepdrvModel(c).name, 0, stepdrvModel(c).tmc ? 9 : 0); ctx.restore(); },   // (a TMC's name right of the middle: SPREAD is long)
    // a Hall current sensor: the current's path through it on the left (a thick line with its arrow), the
    // supply, the output and ground on the right
    acs712(ctx, c) {
      [-20, 20].forEach(y => line(ctx, [-30, y, -18, y])); [-20, 0, 20].forEach(y => line(ctx, [18, y, 30, y]));
      ctx.fillStyle = COL.fill; ctx.fillRect(-18, -27, 36, 54); ctx.strokeRect(-18, -27, 36, 54);
      ctx.lineWidth = 3; line(ctx, [-18, -20, -9, -20, -9, 20, -18, 20]); ctx.lineWidth = 2;
      arrowHead(ctx, -9, 6, 0, 1, 6, 3);
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "right";
      ctx.fillText("VCC", 16, -17.5); ctx.fillText("OUT", 16, 2.5); ctx.fillText("GND", 16, 22.5);
      ctx.textAlign = "left"; ctx.fillText("+", -6, -17.5); ctx.fillText("−", -6, 22.5);
    },
    // an infrared receiver module: the case with its lens toward the light (filled while a burst is seen),
    // the two arrows of the light coming in, the three leads
    irrecv(ctx, c) {
      [-20, 0, 20].forEach(y => line(ctx, [-30, y, -18, y]));
      ctx.fillStyle = COL.fill; ctx.fillRect(-18, -27, 30, 54); ctx.strokeRect(-18, -27, 30, 54);
      ctx.beginPath(); ctx.arc(12, 0, 9, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fillStyle = c && c._lit ? COL.value : COL.fill; ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1; [-9, 3].forEach(y => { line(ctx, [36, y - 6, 26, y]); line(ctx, [26, y, 29.5, y - 0.2]); line(ctx, [26, y, 28, y - 3.2]); }); ctx.lineWidth = 2;
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textAlign = "left";
      ctx.fillText("OUT", -16, -17.5); ctx.fillText("GND", -16, 2.5); ctx.fillText("VS", -16, 22.5);
    },
    // a remote control handset: its body, the infrared LED's window at the top, its keys (the one held is filled)
    irremote(ctx, c) {
      const g = irGeom(c), keys = irKeys(c), down = c && (c._key !== undefined ? c._key : c.params.down), plan = c && c.params.key;
      ctx.fillStyle = COL.fill; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-22, g.top, 44, g.h, 5); else ctx.rect(-22, g.top, 44, g.h);
      ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, g.top, 4, Math.PI, 0); ctx.stroke();
      ctx.font = `${keys.length === 1 ? 7 : 5}px ui-monospace, monospace`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      keys.forEach(k => {
        const y = k.y;
        ctx.fillStyle = k.name === down ? COL.value : COL.fill; ctx.fillRect(k.x, y, k.w, k.h);
        ctx.lineWidth = k.name === plan ? 1.6 : 0.7; ctx.strokeRect(k.x, y, k.w, k.h);
        // a long name (Source, Power) a size smaller, inside its key
        const fs = Math.min(keys.length === 1 ? 7 : 5, (k.w - 1) / (0.6 * String(k.name).length));
        ctx.font = `${+fs.toFixed(2)}px ui-monospace, monospace`;
        ctx.fillStyle = k.name === down ? COL.fill : COL.value; ctx.fillText(k.name, k.x + k.w / 2, y + k.h / 2 + 0.5);
      });
      ctx.textBaseline = "alphabetic"; ctx.lineWidth = 2;
    },
    // IEC 60617 S01015 buzzer: the dome on its flat base, its leads; sounding (c._lit): the waves over it
    crystal(ctx) {
      // IEC 60617 piezoelectric crystal: a plate between two electrodes
      line(ctx, [-20, 0, -7, 0]); line(ctx, [7, 0, 20, 0]); line(ctx, [-7, -8, -7, 8]); line(ctx, [7, -8, 7, 8]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-3.5, -10, 7, 20); ctx.strokeRect(-3.5, -10, 7, 20);
    },
    buzzer(ctx, c) {
      line(ctx, [-20, 0, -11.5, 0]); line(ctx, [11.5, 0, 20, 0]);
      ctx.beginPath(); ctx.arc(0, 6, 13, Math.PI, 0); ctx.closePath(); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.value; ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("+", -16, -4);
      if (c && c._lit) { ctx.lineWidth = 1.2; [17, 21].forEach(r => { ctx.beginPath(); ctx.arc(0, 6, r, Math.PI * 1.3, Math.PI * 1.7); ctx.stroke(); }); }
    },
    mov(ctx) {
      DRAW.resistor(ctx, { params: {} });
      line(ctx, [-18, 10, -12, 10, 12, -10]);
      ctx.fillStyle = COL.value; ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "left"; ctx.fillText("U", -2, 18);
    },
    // power rail (a one-pin supply, the usual VCC arrow): a stem with an arrowhead;
    // the rail's name and voltage are drawn upright by the app beyond the tip
    rail(ctx) {
      line(ctx, [0, 0, 0, -16]); line(ctx, [-5, -10, 0, -16, 5, -10]);
    },
    ground(ctx) {
      line(ctx, [0, 0, 0, 8]); line(ctx, [-12, 8, 12, 8]); line(ctx, [-7, 13, 7, 13]); line(ctx, [-2, 18, 2, 18]);
    },
    vdc(ctx, c) {
      // IEC 60617 S00898 cell: the long thin plate is the positive pole, the short thick one
      // the negative. A negative voltage (bias supply) puts the long plate at the "-" pin.
      const s = c && +c.params.v < 0 ? -1 : 1;
      line(ctx, [0, -30, 0, -4]); line(ctx, [0, 4, 0, 30]);
      line(ctx, [-14, -4 * s, 14, -4 * s]);
      ctx.save(); ctx.lineWidth = 4; line(ctx, [-7, 4 * s, 7, 4 * s]); ctx.restore();
      ctx.lineWidth = 1.2; line(ctx, [8, -12 * s, 14, -12 * s]); line(ctx, [11, -12 * s - 3, 11, -12 * s + 3]);
    },
    timer555(ctx) {
      // an IC box (IEC 60617 binary logic element outline) with the pin functions inside and the
      // pin numbers on the leads
      ctx.fillStyle = COL.fill; ctx.fillRect(-30, -40, 60, 80); ctx.strokeRect(-30, -40, 60, 80);
      line(ctx, [-20, -50, -20, -40]); line(ctx, [20, -50, 20, -40]); line(ctx, [-20, 40, -20, 50]); line(ctx, [20, 40, 20, 50]);
      line(ctx, [-50, -20, -30, -20]); line(ctx, [-50, 0, -30, 0]); line(ctx, [-50, 20, -30, 20]); line(ctx, [30, 0, 50, 0]);
      ctx.fillStyle = COL.value; ctx.font = "7px ui-monospace, monospace"; ctx.textBaseline = "middle";
      ctx.textAlign = "center"; ctx.fillText("RST", -20, -34); ctx.fillText("VCC", 20, -34); ctx.fillText("CV", -20, 34); ctx.fillText("GND", 20, 34);
      ctx.textAlign = "left"; ctx.fillText("DIS", -27, -20); ctx.fillText("THR", -27, 0); ctx.fillText("TRG", -27, 20);
      ctx.textAlign = "right"; ctx.fillText("OUT", 27, 0);
      ctx.fillStyle = COL.text;
      ctx.textAlign = "left"; ctx.fillText("4", -17, -46); ctx.fillText("8", 23, -46); ctx.fillText("5", -17, 46); ctx.fillText("1", 23, 46);
      ctx.textAlign = "center"; ctx.fillText("7", -40, -25); ctx.fillText("6", -40, -5); ctx.fillText("2", -40, 15); ctx.fillText("3", 40, -5);
      ctx.font = "bold 9px ui-monospace, monospace"; ctx.fillText("555", 8, -14);
      ctx.textBaseline = "alphabetic";
    },
    logic(ctx, c) {
      // IEC 60617-12 rectangular logic symbols: the function's sign inside, a bubble where a pin
      // is active low (an inverting output, PRE and CLR, a counter clocked on its falling edge)
      const m = logicIc(c), G = logicGeom(m), [x0, y0, x1, y1] = G.box, ids = logicPinIds(m);
      ctx.fillStyle = COL.fill; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      const bubbled = new Set(m.kind === "nand" || m.kind === "nor" || m.kind === "inverter" ? ["Y"] : m.kind === "dff" ? (m.lowSR ? ["PRE", "CLR", "QN"] : ["QN"]) : m.kind === "counter" ? ["CP"] : m.kind === "shreg" ? m.low || [] : []);
      const bub = (x, y) => { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke(); };
      G.pins.forEach(p => {
        const ex = p.side === "l" ? x0 : p.side === "r" ? x1 : p.x, ey = p.side === "t" ? y0 : p.side === "b" ? y1 : p.y;
        const b = bubbled.has(p.id), dx = Math.sign(p.x - ex) * 3, dy = Math.sign(p.y - ey) * 3;
        line(ctx, [p.x, p.y, b ? ex + 2 * dx : ex, b ? ey + 2 * dy : ey]);
        if (b) bub(ex + dx, ey + dy);
      });
      ctx.fillStyle = COL.value; ctx.textBaseline = "middle";
      const sign = { nand: "&", and: "&", nor: "≥1", or: "≥1", xor: "=1", inverter: "1" }[m.kind];
      if (sign) {
        ctx.font = "bold 11px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText(sign, 0, m.schmitt ? -6 : 0);
        if (m.schmitt) { ctx.lineWidth = 1; line(ctx, [-6, 9, 2, 9, 2, 3, 6, 3]); line(ctx, [-2, 9, -2, 3, 6, 3]); }
      } else {
        ctx.font = "7px ui-monospace, monospace";
        const lab = m.kind === "shreg" ? { Q7N: "Q̄7", QSN: "Q'S", STR: "STB", SERIN: "SER", SEROUT: "SO", SRCLR: "CLR", ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => ["DRAIN" + i, "D" + i + "◇"])) } : { D: "D", CLK: "C1", S: "S", R: "R", PRE: "S", CLR: "R", Q: "Q", QN: "Q̄", CP: "+", MR: m.kind === "sr595" ? "R" : "CT=0", CE: "EN", RST: "R", CO: "CO", DS: "1D", SHCP: "C1/→", STCP: "C2", OE: "EN3", Q7S: "Q7S" };
        G.pins.forEach(p => {
          if (p.id === "VCC" || p.id === "GND") return;
          const t = lab[p.id] || p.id;
          if (p.side === "l") { ctx.textAlign = "left"; ctx.fillText(t, x0 + 3 + (/^(CLK|CP|SHCP|STCP|SRCK|RCK)$/.test(p.id) ? 6 : 0), p.y); }
          else if (p.side === "r") { ctx.textAlign = "right"; ctx.fillText(t, x1 - 3, p.y); }
          else { ctx.textAlign = "center"; ctx.fillText(t, p.x, p.side === "t" ? y0 + 6 : y1 - 6); }
          // a clock input: the dynamic-input triangle
          if (/^(CLK|CP|SHCP|STCP|SRCK|RCK)$/.test(p.id)) { ctx.lineWidth = 1; line(ctx, [x0, p.y - 3, x0 + 5, p.y, x0, p.y + 3]); }
        });
        ctx.font = "bold 8px ui-monospace, monospace"; ctx.textAlign = "center";
        const head = m.kind === "dff" ? "" : m.kind === "johnson" ? "CTR DIV10" : m.kind === "sr595" ? "SRG8" : m.kind === "shreg" ? (m.head || (m.chip === "4015" ? "SRG4" : "SRG8")) : `CTR${m.bits}`;
        if (head) ctx.fillText(head, 0, y0 + 7);
      }
      // the supplies' names left of their leads (the pin numbers go on the right)
      ctx.fillStyle = COL.text; ctx.font = "6px ui-monospace, monospace"; ctx.textAlign = "right";
      ctx.fillText(m.fam === "cd" ? "VDD" : "VCC", G.pins.find(p => p.id === "VCC").x - 2, y0 - 4); ctx.fillText(m.fam === "cd" ? "VSS" : "GND", G.pins.find(p => p.id === "GND").x - 2, y1 + 4);
      ctx.textBaseline = "alphabetic";
      void ids;
    },
    lcd(ctx, c) {
      // a display module: its board, the glass with what the last run left on it (sim-lcd.js), the header's pins
      if (!root.TubeLcd) return;
      const G = lcdGeom(c), [x0, y0, x1, y1] = G.box, [sx, sy, sw, sh] = G.screen, m = G.m, p = c.params || {};
      ctx.fillStyle = m.oled ? "#0b1220" : "#0f3d24"; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.save();
      ctx.fillStyle = "#11161d"; ctx.fillRect(sx - 3, sy - 3, sw + 6, sh + 6);
      root.TubeLcd.draw(ctx, c._lcd || null, sx, sy, sw, sh, { model: m.id, backlight: m.kind === "char" ? p.backlight || "blue" : m.oled ? "" : m.ctl === "pcd8544" ? "pcd" : m.ctl === "st7920" ? "blue" : "yg", time: c._lcdTime || 0 });
      ctx.restore();
      G.pins.forEach(q => line(ctx, [q.x, q.y, q.x, y1]));
      // the pins' names as the module prints them, reading upward from the header (as the MCU boards' are drawn)
      ctx.save(); ctx.fillStyle = m.oled ? COL.value : "#d7f5e3"; ctx.font = "7px ui-monospace, monospace"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
      G.pins.forEach(q => { ctx.save(); ctx.translate(q.x, y1 - 3); ctx.rotate(-Math.PI / 2); ctx.fillText(q.id, 0, 0.5); ctx.restore(); });
      ctx.restore();
      ctx.textBaseline = "alphabetic";
    },
    mcu(ctx, c) {
      // a board as a box: its name on top, every pin's name as printed on the board, the on-board LED
      const B = mcuBoard(c), G = mcuGeom(B), [x0, y0, x1, y1] = G.box;
      ctx.fillStyle = COL.fill; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      G.pins.forEach(p => line(ctx, [p.x, p.y, p.side === "l" ? x0 : p.side === "r" ? x1 : p.x, p.side === "t" ? y0 : p.side === "b" ? y1 : p.y]));
      ctx.textBaseline = "middle"; ctx.font = "7px ui-monospace, monospace"; ctx.fillStyle = COL.value;
      G.pins.forEach(p => {
        if (p.side === "l") { ctx.textAlign = "left"; ctx.fillText(p.label, x0 + 3, p.y); }
        else if (p.side === "r") { ctx.textAlign = "right"; ctx.fillText(p.label, x1 - 3, p.y); }
      });
      ctx.fillStyle = COL.text; ctx.font = "6px ui-monospace, monospace"; ctx.textAlign = "right";
      G.pins.forEach(p => { if (p.side === "t") ctx.fillText(p.label, p.x - 2, y0 - 5); else if (p.side === "b") ctx.fillText(p.label, p.x - 2, y1 + 5); });
      // a bare chip: the pins' numbers on the case, over each pin's line
      if (B.pinNo) {
        ctx.font = "5px ui-monospace, monospace";
        G.pins.forEach(p => {
          if (p.no === null) return;
          if (p.side === "l") { ctx.textAlign = "right"; ctx.fillText(p.no, x0 - 2, p.y - 4); }
          else if (p.side === "r") { ctx.textAlign = "left"; ctx.fillText(p.no, x1 + 2, p.y - 4); }
          else { ctx.textAlign = "left"; ctx.fillText(p.no, p.x + 2, p.side === "t" ? y0 - 5 : y1 + 5); }
        });
      }
      ctx.font = "bold 8px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillStyle = COL.value;
      ctx.fillText(B.short, 0, y0 + 8);
      // a bare chip: its clock under the name
      if (B.bare) { ctx.font = "5.5px ui-monospace, monospace"; ctx.fillStyle = COL.text; ctx.fillText(`${B.fcpu / 1e6} MHz ${B.bare.xtal ? "crystal" : "internal"}`, 0, y0 + 16); }
      // Run live and Animate: a dot on each pin the sketch uses (driven high red, low blue, an input grey,
      // ringed when its pull resistor is on), a PWM pin a bar filled to its duty
      const dots = root.McuState ? root.McuState.pins(c.id) : null;
      if (dots) {
        ctx.save(); ctx.lineWidth = 0.8;
        G.pins.forEach(p => {
          const q = dots[p.id]; if (!q) return;
          const hor = p.side === "l" || p.side === "r", cx = hor ? (p.side === "l" ? x0 - 4 : x1 + 4) : p.x, cy = hor ? p.y : (p.side === "t" ? y0 - 4 : y1 + 4);
          if (q.pwm) {
            const w = hor ? 7 : 3, h = hor ? 3 : 7, bx = cx - w / 2, by = cy - h / 2;
            ctx.fillStyle = "#1e88e5"; ctx.fillRect(bx, by, w, h); ctx.fillStyle = "#e53935";
            if (hor) ctx.fillRect(bx, by, w * q.v, h); else ctx.fillRect(bx, by + h * (1 - q.v), w, h * q.v);
          } else {
            ctx.beginPath(); ctx.arc(cx, cy, 2, 0, Math.PI * 2);
            ctx.fillStyle = !q.on ? "#9e9e9e" : q.v >= 0.5 ? "#e53935" : "#1e88e5"; ctx.fill();
            if (q.pull) { ctx.strokeStyle = COL.text; ctx.stroke(); }
          }
        });
        ctx.restore();
      }
      // the on-board LED (L on an Arduino, GPIO 2 here): lit as the last simulation left it
      const led = B.lamp, on = led && root.McuState ? root.McuState.level(c.id, led, B.ledLow) : 0;
      if (led) {
        ctx.save(); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, y1 - 8, 3, 0, Math.PI * 2);
        if (on > 0) { ctx.fillStyle = `rgba(255, 179, 0, ${Math.min(1, 0.25 + 0.75 * on)})`; ctx.shadowColor = "#ffb300"; ctx.shadowBlur = 8 * on; ctx.fill(); }
        ctx.stroke(); ctx.restore();
      }
      ctx.textBaseline = "alphabetic";
    },
    logicsrc(ctx, c) {
      // IEC 60617 generator (square with G) qualified with a pulse train
      line(ctx, [0, -30, 0, -14]); line(ctx, [0, 14, 0, 30]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-14, -14, 28, 28); ctx.strokeRect(-14, -14, 28, 28);
      ctx.fillStyle = ctx.strokeStyle; ctx.font = "bold 11px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("G", 0, -1);
      ctx.lineWidth = 1.2;
      if (c && c.params.wave === "pattern") line(ctx, [-9, 9, -6, 9, -6, 4, -2, 4, -2, 9, 1, 9, 1, 4, 8, 4]);
      else line(ctx, [-9, 9, -6, 9, -6, 4, -2, 4, -2, 9, 2, 9, 2, 4, 6, 4, 6, 9, 9, 9]);
    },
    isrc(ctx) {
      // a circle with the arrow of the current's direction, from the - pin to the + pin
      line(ctx, [0, -30, 0, -14]); line(ctx, [0, 14, 0, 30]);
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
      line(ctx, [0, 8, 0, -6]); line(ctx, [-4, -2, 0, -8, 4, -2]);
    },
    vcvs(ctx) { drawControlled(ctx, false); },
    vccs(ctx) { drawControlled(ctx, true); },
    siggen(ctx) {
      // IEC 60617 static generator (square with G), qualified with a sine for alternating output
      line(ctx, [0, -30, 0, -14]); line(ctx, [0, 14, 0, 30]);
      ctx.fillStyle = COL.fill; ctx.fillRect(-14, -14, 28, 28); ctx.strokeRect(-14, -14, 28, 28);
      ctx.fillStyle = ctx.strokeStyle; ctx.font = "bold 11px ui-monospace, monospace"; ctx.textAlign = "center"; ctx.fillText("G", 0, 1);
      ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = 0; i <= 16; i++) { const x = -6 + i * 0.75, y = 8 - 2.5 * Math.sin(i / 16 * Math.PI * 2); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
    },
    ptx_cat(ctx, c) {
      // primary (left), iron core, centre-tapped HV secondary (right)
      ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.arc(-12, -30 + 5 + i * 10, 5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 8; i++) ctx.arc(12, -40 + 5 + i * 10, 5, Math.PI * 1.5, Math.PI / 2, true); ctx.stroke();
      const m = powerTx(c.params.model).m, on = c.params.bias === "yes", aux = on && m.aux;
      line(ctx, [0, -42, 0, aux ? 82 : 42]);
      line(ctx, [-40, -30, -12, -30]); line(ctx, [-40, 30, -12, 30]);
      line(ctx, [12, -40, 40, -40]); line(ctx, [12, 40, 40, 40]);
      if (m.ct) line(ctx, [12, 0, 40, 0]);
      if (on && m.bias) line(ctx, [12, -20, 40, -20]);
      if (aux) {   // the separate bias winding, below the HV
        ctx.beginPath(); for (let i = 0; i < 2; i++) ctx.arc(12, 60 + 5 + i * 10, 5, Math.PI * 1.5, Math.PI / 2, true); ctx.stroke();
        line(ctx, [12, 60, 40, 60]); line(ctx, [12, 80, 40, 80]);
      }
    },
    mains(ctx) {
      // IEC 60617 voltage source with the qualifying symbol for alternating current
      line(ctx, [0, -30, 0, -14]); line(ctx, [0, 14, 0, 30]);
      ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i <= 20; i++) { const x = -8 + i * 0.8, y = -4 * Math.sin(i / 20 * Math.PI * 2); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
    },
    ptx(ctx) {
      // AC source + secondary with centre tap; pins on the right
      ctx.beginPath(); ctx.arc(-26, 0, 12, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i <= 16; i++) { const x = -33 + i * 0.9, y = -4 * Math.sin(i / 16 * Math.PI * 2); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
      line(ctx, [-26, -12, -26, -30, -13, -30]); line(ctx, [-26, 12, -26, 30, -13, 30]);
      ctx.beginPath(); for (let i = 0; i < 4; i++) ctx.arc(-13, -30 + 7.5 + i * 15, 7.5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      line(ctx, [-2, -40, -2, 40]);
      ctx.beginPath(); for (let i = 0; i < 8; i++) ctx.arc(6, -40 + 5 + i * 10, 5, Math.PI * 1.5, Math.PI / 2, true); ctx.stroke();
      line(ctx, [6, -40, 20, -40]); line(ctx, [6, 0, 20, 0]); line(ctx, [6, 40, 20, 40]);
    },
    opt_cat(ctx, c) { DRAW.opt_se(ctx, c); },
    opt_se(ctx) {
      ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.arc(-12, -30 + 5 + i * 10, 5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.arc(12, -30 + 5 + i * 10, 5, Math.PI * 1.5, Math.PI / 2, true); ctx.stroke();
      line(ctx, [0, -32, 0, 32]);
      line(ctx, [-40, -30, -12, -30]); line(ctx, [-40, 30, -12, 30]); line(ctx, [12, -30, 40, -30]); line(ctx, [12, 30, 40, 30]);
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(-20, -24, 2, 0, Math.PI * 2); ctx.arc(20, -24, 2, 0, Math.PI * 2); ctx.fill();
    },
    htx(ctx, c) {
      DRAW.opt_se(ctx);
      if (c && heaterTx(c.params.model, c.params.tap, c.params.wiring).ct) line(ctx, [12, 0, 40, 0]);
    },
    // a Soviet unified transformer: the 220 V primary on the left, every secondary down the right as its
    // own coil (a tapped heater winding with its tap lead), its rated voltage beside it
    sovtx(ctx, c) {
      const m = sovTx(c ? c.params.model : "TN46"), g = sovTxGeom(m);
      ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.arc(-12, -30 + 5 + i * 10, 5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      line(ctx, [-40, -30, -12, -30]); line(ctx, [-40, 30, -12, 30]);
      line(ctx, [-2, Math.min(-32, g.top - 2), -2, Math.max(32, g.bottom + 2)]); line(ctx, [2, Math.min(-32, g.top - 2), 2, Math.max(32, g.bottom + 2)]);
      ctx.font = "7px ui-monospace, monospace"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
      m.windings.forEach(w => {
        const ps = g.pins.filter(p => p.w === w), y1 = ps[0].y, y2 = ps[ps.length - 1].y, n = Math.max(2, Math.round((y2 - y1) / 10)), st = (y2 - y1) / n;
        ctx.beginPath(); for (let i = 0; i < n; i++) ctx.arc(12, y1 + st / 2 + i * st, st / 2, Math.PI * 1.5, Math.PI / 2, true); ctx.stroke();
        ps.forEach(p => line(ctx, [12, p.y, 40, p.y]));
        ctx.fillStyle = ctx.strokeStyle; ctx.fillText(w.v.map(v => String(v)).join("/") + "V", 28, (y1 + y2) / 2);
      });
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(-20, -24, 2, 0, Math.PI * 2); ctx.fill();
    },
    itx(ctx, c) {
      DRAW.opt_se(ctx);
      if (c && c.params.ct === "yes") line(ctx, [12, 0, 40, 0]);
    },
    gasreg(ctx, c) {
      // a cold-cathode tube: the envelope with the dot of its gas fill, the anode plate above,
      // the cold cathode (an open cylinder) below; lit by its current (c._lit), the envelope glows violet
      const lit = c && c._lit;
      ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2);
      if (lit > 0) { ctx.fillStyle = `rgba(${GAS_GLOW.gasreg},${(0.2 + 0.6 * lit).toFixed(3)})`; ctx.fill(); }
      ctx.stroke();
      line(ctx, [0, -30, 0, -8]); line(ctx, [-8, -8, 8, -8]);
      line(ctx, [0, 30, 0, 12]); ctx.beginPath(); ctx.arc(0, 6, 6, 0, Math.PI); ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(11, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    },
    // a neon lamp (IEC 60617 S01102 glow lamp): the envelope, two electrodes facing each other and
    // the dot of the gas fill; lit by its current (c._lit) it glows orange round the electrodes
    neon(ctx, c) {
      const lit = c && c._lit;
      line(ctx, [-20, 0, -5, 0]); line(ctx, [20, 0, 5, 0]);
      if (lit > 0) {
        // its orange light round the bulb, wider with the current
        const R = 13 + 14 * Math.sqrt(Math.min(1, lit)), halo = ctx.createRadialGradient(0, 0, 9, 0, 0, R);
        halo.addColorStop(0, `rgba(${GAS_GLOW.neon},${(0.5 * Math.sqrt(Math.min(1, lit))).toFixed(3)})`); halo.addColorStop(1, `rgba(${GAS_GLOW.neon},0)`);
        ctx.save(); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2);
      if (lit > 0) { ctx.fillStyle = `rgba(${GAS_GLOW.neon},${(0.25 + 0.75 * lit).toFixed(3)})`; ctx.fill(); }
      ctx.stroke();
      ctx.save(); ctx.lineWidth = 2.2; line(ctx, [-5, -6, -5, 6]); line(ctx, [5, -6, 5, 6]);
      // the glow sits on the electrodes
      if (lit > 0) { ctx.strokeStyle = `rgba(255,190,120,${Math.min(1, 0.3 + lit).toFixed(3)})`; ctx.shadowColor = `rgba(${GAS_GLOW.neon},1)`; ctx.shadowBlur = 4 + 8 * lit; line(ctx, [-5, -6, -5, 6]); line(ctx, [5, -6, 5, 6]); }
      ctx.restore();
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(0, 7, 1.6, 0, Math.PI * 2); ctx.fill();
    },
    // a mercury-vapour rectifier: the envelope with the dot of its gas fill, the anodes above, the
    // directly heated filament (the cathode) below; the vapour glows blue with the current (c._lit)
    // and the filament with its heat (c._heat)
    hgrect(ctx, c) {
      const m = HGRECTS[c && c.params.model] || HGRECTS["83"], lit = c && c._lit, heat = c && c._heat;
      ctx.beginPath(); ctx.arc(0, -8, 26, Math.PI, 2 * Math.PI); ctx.lineTo(26, 14); ctx.arc(0, 14, 26, 0, Math.PI); ctx.closePath();
      ctx.fillStyle = COL.fill; ctx.fill();
      if (lit > 0) { ctx.save(); ctx.fillStyle = `rgba(${GAS_GLOW.hg},${(0.2 + 0.65 * lit).toFixed(3)})`; ctx.shadowColor = `rgba(${GAS_GLOW.hg},0.9)`; ctx.shadowBlur = 6 + 14 * lit; ctx.fill(); ctx.restore(); }
      ctx.stroke();
      if (m.full) { line(ctx, [-24, -16, -14, -16]); line(ctx, [-20, -16, -20, -50]); line(ctx, [14, -16, 24, -16]); line(ctx, [20, -16, 20, -50]); }
      else { line(ctx, [-10, -18, 10, -18]); line(ctx, [0, -18, 0, -50]); }
      if (heat > 0) { ctx.save(); ctx.strokeStyle = `rgba(255,${Math.round(120 + 110 * heat)},${Math.round(60 * heat)},${(0.35 + 0.65 * heat).toFixed(3)})`; ctx.shadowColor = "rgba(255,200,60,0.95)"; ctx.shadowBlur = 8 + 12 * heat; ctx.lineWidth = 3.2; line(ctx, [-8, 44, -8, 36, 0, 26, 8, 36, 8, 44]); ctx.restore(); }
      line(ctx, [0, 50, 0, 44, -8, 44, -8, 36, 0, 26, 8, 36, 8, 44, 0, 44]);
      ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(14, 8, 2.2, 0, Math.PI * 2); ctx.fill();
    },
    // an incandescent lamp (IEC 60617 S00965): a circle with a cross; lit (c._lit, 0 to about 1.3)
    // it glows from dull red to warm white
    // the light spills round the bulb as a halo, wider and brighter with it, and the filament (the
    // cross) shines hotter than the glass, from dull red to near white
    lamp(ctx, c) {
      const lit = c && c._lit;
      line(ctx, [-20, 0, -11, 0]); line(ctx, [20, 0, 11, 0]);
      const on = lit > 0.003, t = on ? Math.min(1, lit) : 0, s = Math.sqrt(t);
      const g = Math.round(90 + 150 * t), b = Math.round(30 + 170 * Math.max(0, t - 0.5) * 2);
      if (on) {
        const R = 13 + 18 * s, halo = ctx.createRadialGradient(0, 0, 9, 0, 0, R);
        halo.addColorStop(0, `rgba(255,${g},${b},${(0.55 * s).toFixed(3)})`); halo.addColorStop(1, `rgba(255,${g},${b},0)`);
        ctx.save(); ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2);
      if (on) { ctx.save(); ctx.fillStyle = `rgba(255,${g},${b},${(0.3 + 0.7 * Math.min(1, Math.sqrt(lit))).toFixed(3)})`; ctx.shadowColor = `rgba(255,${g},${b},0.95)`; ctx.shadowBlur = 4 + 18 * t; ctx.fill(); ctx.restore(); }
      ctx.stroke();
      line(ctx, [-7.8, -7.8, 7.8, 7.8]); line(ctx, [-7.8, 7.8, 7.8, -7.8]);
      if (on) {
        const fg = Math.round(150 + 105 * t), fb = Math.round(60 + 195 * Math.max(0, t - 0.4) / 0.6);
        ctx.save(); ctx.globalAlpha = Math.min(1, 0.4 + 1.5 * t); ctx.strokeStyle = `rgb(255,${fg},${fb})`; ctx.shadowColor = `rgba(255,${fg},${fb},1)`; ctx.shadowBlur = 5 + 10 * t; ctx.lineWidth = 2.4;
        line(ctx, [-7.8, -7.8, 7.8, 7.8]); line(ctx, [-7.8, 7.8, 7.8, -7.8]); ctx.restore();
      }
    },
    // a battery (IEC 60617 S00898 multi-cell): long (+) and short plates, the dashes between
    battery(ctx) {
      line(ctx, [0, -30, 0, -8]); line(ctx, [0, 30, 0, 8]);
      ctx.save(); ctx.lineWidth = 2; line(ctx, [-12, -8, 12, -8]); line(ctx, [-12, 4, 12, 4]); ctx.lineWidth = 4; line(ctx, [-6, -2, 6, -2]); line(ctx, [-6, 8, 6, 8]); ctx.restore();
      ctx.font = "9px sans-serif"; ctx.fillStyle = ctx.strokeStyle; ctx.textAlign = "left"; ctx.fillText("+", 9, -12);
    },
    // a panel meter: the face with its scale arc and the needle (c._needle, 0 to 1 of the travel,
    // a little past it when pinned), the unit below the arc; a VU meter's red zone past 0 VU
    meter(ctx, c) {
      const p = (c && c.params) || {}, kind = p.kind || "a", n = c && c._needle !== undefined ? c._needle : 0;
      line(ctx, [-30, 0, -24, 0]); line(ctx, [30, 0, 24, 0]);
      ctx.fillStyle = kind === "vu" ? "#2a2414" : COL.fill; ctx.fillRect(-24, -20, 48, 34); ctx.strokeRect(-24, -20, 48, 34);
      const cx = 0, cy = 10, R = 22, a0 = -Math.PI * 0.78, a1 = -Math.PI * 0.22;
      ctx.save(); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
      if (kind === "vu") { ctx.strokeStyle = "#f05050"; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(cx, cy, R, a0 + (a1 - a0) * 0.708, a1); ctx.stroke(); }
      ctx.restore();
      ctx.font = "8px sans-serif"; ctx.fillStyle = kind === "vu" ? "#e9d9a8" : ctx.strokeStyle; ctx.textAlign = "center";
      ctx.fillText(kind === "vu" ? "VU" : kind === "v" ? "V" : (/u$/.test(p.fs) ? "µA" : /m$/.test(p.fs) ? "mA" : "A"), 0, 8);
      const a = a0 + (a1 - a0) * Math.min(1.06, Math.max(-0.04, n));
      ctx.save(); ctx.strokeStyle = kind === "vu" ? "#ffb347" : "#ff6b6b"; ctx.lineWidth = 1.4; line(ctx, [cx, cy, cx + (R + 2) * Math.cos(a), cy + (R + 2) * Math.sin(a)]); ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, 2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
    },
    // a nixie tube: the envelope, the anode mesh above, the cathodes' leads below and the digit
    // that glows (c._digit 0–9 and c._lit its brightness), the other digits faint behind it
    // A top-viewing tube (read through its dome) is drawn round, a side-viewing one as its tall
    // bulb on its side; decimal points (c._dl, c._dr: their brightness) sit low beside the digit
    nixie(ctx, c) {
      const m = (c && NIXIES[c.params.model]) || NIXIES["IN-14"], top = m.view === "top", dps = m.dp || "";
      ctx.beginPath();
      if (top) ctx.arc(0, 2, 30, 0, Math.PI * 2);
      else if (ctx.roundRect) ctx.roundRect(-48, -30, 96, 62, 14); else ctx.rect(-48, -30, 96, 62);
      ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      line(ctx, [0, -40, 0, top ? -28 : -24]); ctx.save(); ctx.setLineDash([2, 2]); line(ctx, [-16, -24, 16, -24]); ctx.restore();
      for (let k = 0; k < 10; k++) line(ctx, [-45 + 10 * k, 40, -45 + 10 * k, top ? Math.min(40, 2 + Math.sqrt(Math.max(0, 900 - (-45 + 10 * k) ** 2))) : 32]);
      if (dps.includes("L")) line(ctx, [-50, 10, top ? -28 : -48, 10]);
      if (dps.includes("R")) line(ctx, [50, 10, top ? 28 : 48, 10]);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = `${top ? 30 : 34}px ui-monospace, monospace`; ctx.fillStyle = "rgba(160,170,180,0.18)"; ctx.fillText("8", 0, 4);
      const dot = (x, a) => { ctx.beginPath(); ctx.arc(x, 15, 2.2, 0, Math.PI * 2); if (a > 0) { ctx.save(); ctx.fillStyle = `rgba(${GAS_GLOW.neon},${(0.35 + 0.65 * a).toFixed(3)})`; ctx.shadowColor = `rgba(${GAS_GLOW.neon},0.95)`; ctx.shadowBlur = 6 + 6 * a; ctx.fill(); ctx.restore(); } else { ctx.fillStyle = "rgba(160,170,180,0.25)"; ctx.fill(); } };
      if (dps.includes("L")) dot(-13, (c && c._dl) || 0);
      if (dps.includes("R")) dot(13, (c && c._dr) || 0);
      const d = c && c._digit, lit = c && c._lit;
      if (d !== undefined && d !== null && lit > 0) {
        ctx.save(); ctx.fillStyle = `rgba(${GAS_GLOW.neon},${(0.35 + 0.65 * lit).toFixed(3)})`; ctx.shadowColor = `rgba(${GAS_GLOW.neon},0.95)`; ctx.shadowBlur = 10 + 10 * lit; ctx.fillText(String(d), 0, 4); ctx.restore();
      }
      ctx.textBaseline = "alphabetic";
    },
    // a VFD: its bulb, the digits as seven segments and a point (the service digit of an ИВ-18 a bar,
    // a minus and a point), faint, the lit ones glowing green from c._vfd [digit][segment] 0–1;
    // the leads from the anodes above and from the grids and the filament below
    vfd(ctx, c) {
      const m = VFDS[c && c.params.model] || VFDS["IV-11"], G = vfdGeom(m), hw = G.hw, lit = c && c._vfd;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(-hw + 4, -38, 2 * hw - 8, 76, 16); else ctx.rect(-hw + 4, -38, 2 * hw - 8, 76);
      ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      G.pins.forEach(p => line(ctx, [p.x, p.y, p.x, p.y < 0 ? -38 : 38]));
      const n = G.grids, cw = Math.min(30, (2 * hw - 20) / n), w = cw * 0.55, h = Math.min(40, w * 1.7), x0 = -cw * n / 2 + cw / 2, y0 = -2;
      const segLines = (cx, k) => {
        const l = cx - w / 2, r = cx + w / 2, t = y0 - h / 2, b = y0 + h / 2, mid = y0;
        if (m.svc && k === m.digits) return [[cx, t + 4, cx, b - 4], [l, mid, r, mid], null];
        return [[l, t, r, t], [r, t, r, mid], [r, mid, r, b], [l, b, r, b], [l, mid, l, b], [l, t, l, mid], [l, mid, r, mid], null];
      };
      ctx.save(); ctx.lineCap = "round";
      for (let k = 0; k < n; k++) {
        const cx = x0 + cw * k, ls = segLines(cx, k), lv = (lit && lit[k]) || [];
        ls.forEach((sg, j) => {
          const a = lv[j] || 0, dot = !sg;
          ctx.lineWidth = dot ? 1 : 2.4;
          ctx.strokeStyle = a > 0 ? `rgba(${GAS_GLOW.vfd},${(0.35 + 0.65 * a).toFixed(3)})` : "rgba(160,170,180,0.22)";
          ctx.fillStyle = ctx.strokeStyle; ctx.shadowColor = `rgba(${GAS_GLOW.vfd},0.9)`; ctx.shadowBlur = a > 0 ? 4 + 6 * a : 0;
          if (dot) { ctx.beginPath(); ctx.arc(cx + w / 2 + 3, y0 + h / 2, 1.8, 0, Math.PI * 2); ctx.fill(); } else line(ctx, sg);
        });
      }
      ctx.restore();
    },
    // a magic eye: in its envelope the target, a disc whose green fan lights round the cathode's
    // cap but for the shadow (opening upwards, 90° wide at most), and below it the triode: plate,
    // grid (dashed) and cathode. c._eye { shadow 0–1, glow 0–1 } is set while the sheet is drawn
    // from the simulation; without one the fan is drawn as an outline, its shadow at 90°
    eye(ctx, c) {
      const e = c && c._eye, cx = 0, cy = -9, r = 15;
      ctx.beginPath(); ctx.arc(0, 2, 28, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
      line(ctx, [0, -40, 0, -26]); line(ctx, [0, 40, 0, 28]); line(ctx, [-8, 28, 8, 28]);
      line(ctx, [-30, 20, -10, 20]); ctx.save(); ctx.setLineDash([3, 2.5]); line(ctx, [-10, 20, 10, 20]); ctx.restore();
      const m = EYES[c && c.params.model] || {};
      // a dual eye: two plates side by side, the second's lead to the left
      if (m.sec2) { line(ctx, [1, 10, 8, 10]); line(ctx, [8, 10, 30, 10]); line(ctx, [-8, 10, -1, 10]); line(ctx, [-30, 10, -8, 10]); }
      else { line(ctx, [-8, 10, 8, 10]); line(ctx, [8, 10, 30, 10]); }
      if (m.kind === "bar") {
        // a bar indicator (EM84): two green bars growing towards each other, the shadow between them
        const gap = 3 + 22 * (e ? e.shadow : 1), bw = (34 - gap) / 2, y0 = -14, h = 8;
        [[-17, bw], [17 - bw, bw]].forEach(([x, w]) => {
          ctx.beginPath(); ctx.rect(x, y0, w, h);
          if (e && e.glow > 0) { ctx.fillStyle = `rgba(${GAS_GLOW.eye},${(0.25 + 0.75 * e.glow).toFixed(3)})`; ctx.fill(); }
          ctx.stroke();
        });
        return;
      }
      const sh = (e ? e.shadow : 1) * Math.PI / 2, a0 = -Math.PI / 2 + sh / 2, a1 = 3 * Math.PI / 2 - sh / 2;
      // (a dual eye: its second shadow at the bottom, so two sectors of light, left and right)
      const sh2 = m.sec2 ? (e ? e.shadow2 || 0 : 1) * Math.PI / 2 : -1;
      const fans = sh2 >= 0 ? [[a0, Math.PI / 2 - sh2 / 2], [Math.PI / 2 + sh2 / 2, a1]] : [[a0, a1]];
      fans.forEach(([s0, s1]) => {
        if (!(s1 > s0)) return;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, s0, s1); ctx.closePath();
        if (e && e.glow > 0) { ctx.fillStyle = `rgba(${GAS_GLOW.eye},${(0.25 + 0.75 * e.glow).toFixed(3)})`; ctx.fill(); }
        ctx.stroke();
      });
      ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fillStyle = COL.fill; ctx.fill(); ctx.stroke();
    },
    opt_pp(ctx) {
      ctx.beginPath(); for (let i = 0; i < 8; i++) ctx.arc(-12, -40 + 5 + i * 10, 5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 6; i++) ctx.arc(12, -30 + 5 + i * 10, 5, Math.PI * 1.5, Math.PI / 2, true); ctx.stroke();
      line(ctx, [0, -42, 0, 42]);
      line(ctx, [-40, -40, -12, -40]); line(ctx, [-40, 40, -12, 40]); line(ctx, [-40, 0, -12, 0]);
      line(ctx, [-40, -20, -12, -20]); line(ctx, [-40, 20, -12, 20]);
      line(ctx, [12, -30, 40, -30]); line(ctx, [12, 30, 40, 30]);
    },
    tube(ctx, c) {
      // IEC 60617: envelope S00063 (capsule), anode S00703, grids S00705 (dashed),
      // indirectly heated cathode S00696 (a hook with its lead down) and its
      // heater S00698 (an inner arc whose leads leave the envelope, not wired here);
      // pentode as S00746 with the suppressor grid tied to the cathode inside
      const t = tubeByName(c.params.tube), kind = tubeKind(t), conn = c.params.connection || kind;
      ctx.strokeStyle = c._sel ? COL.bodySel : COL.tube;
      ctx.fillStyle = COL.fill;
      ctx.beginPath(); ctx.arc(0, -8, 26, Math.PI, 2 * Math.PI); ctx.lineTo(26, 14); ctx.arc(0, 14, 26, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.6;
      // the heater's glow (c._heat, 0 cold to 1 hot, set while the sheet is drawn): dull red to
      // orange, a directly heated filament brighter and yellower; drawn under the lines
      const heat = c._heat > 0 ? c._heat : 0;
      const glow = (pts, dh) => {
        if (!heat) return;
        ctx.save();
        const g = Math.round((dh ? 120 : 70) + (dh ? 110 : 90) * heat), a = (0.35 + 0.65 * heat).toFixed(3);
        ctx.strokeStyle = `rgba(255,${g},${dh ? Math.round(60 * heat) : 30},${a})`; ctx.shadowColor = `rgba(255,${g},40,0.95)`;
        ctx.shadowBlur = (dh ? 8 : 5) + (dh ? 12 : 8) * heat; ctx.lineWidth = dh ? 3.2 : 2.6; ctx.lineCap = "round";
        if (typeof pts === "function") pts(); else line(ctx, pts);
        ctx.restore();
      };
      const cathode = () => {
        if (t && t.pinout && t.pinout.some(p => /^F/.test(p.sym)) && !t.pinout.some(p => /^K/.test(p.sym))) {
          // directly heated (IEC 60617): the filament is the cathode, its two legs joined at the K terminal
          glow([-8, 44, -8, 36, 0, 26, 8, 36, 8, 44], true);
          line(ctx, [0, 50, 0, 44, -8, 44, -8, 36, 0, 26, 8, 36, 8, 44, 0, 44]);
          return;
        }
        glow(() => { ctx.beginPath(); ctx.moveTo(6.5, 44); ctx.lineTo(6.5, 32); ctx.arc(10, 32, 3.5, Math.PI, 2 * Math.PI); ctx.lineTo(13.5, 44); ctx.stroke(); }, false);
        ctx.beginPath(); ctx.moveTo(0, 50); ctx.lineTo(0, 24); ctx.arc(8, 24, 8, Math.PI, 2 * Math.PI); ctx.lineTo(16, 27); ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(6.5, 46); ctx.lineTo(6.5, 32); ctx.arc(10, 32, 3.5, Math.PI, 2 * Math.PI); ctx.lineTo(13.5, 46); ctx.stroke();
        ctx.lineWidth = 1.6;
      };
      if (kind === "rectifier") {
        if (halfWave(t)) { line(ctx, [-6, -16, 6, -16]); line(ctx, [0, -16, 0, -50]); cathode(); return; }
        line(ctx, [-24, -16, -14, -16]); line(ctx, [-20, -16, -20, -50]);
        line(ctx, [14, -16, 24, -16]); line(ctx, [20, -16, 20, -50]);
        cathode();
        return;
      }
      if (c._hot > 0) { ctx.save(); ctx.fillStyle = `rgba(255,${Math.round(60 + 60 * c._hot)},40,${(0.55 + 0.45 * c._hot).toFixed(3)})`; ctx.shadowColor = "rgba(255,80,40,0.9)"; ctx.shadowBlur = 8 + 10 * c._hot; ctx.fillRect(-13, -25, 26, 6); ctx.restore(); }
      line(ctx, [-12, -22, 12, -22]); line(ctx, [0, -22, 0, -50]);       // anode
      cathode();
      ctx.setLineDash([3, 3]);
      if (conn === "pentode") {
        line(ctx, [-15, 0, 15, 0]);                        // G1
        line(ctx, [-15, -10, 15, -10]);                    // G2
        line(ctx, [-15, 10, 15, 10]);                      // G3
        ctx.setLineDash([]);
        line(ctx, [-50, 0, -15, 0]);
        line(ctx, [15, -10, 50, -10]);
        line(ctx, [15, 10, 18, 10, 18, 24, 16, 26]);       // G3 to the cathode
      } else {
        line(ctx, [-15, 0, 15, 0]);
        ctx.setLineDash([]);
        line(ctx, [-50, 0, -15, 0]);
      }
      ctx.setLineDash([]);
    },
    // a part that runs a SPICE model (spice-net.js): the symbol picked for it, else a box with
    // the model's pin names inside
    spice(ctx, c) {
      const sy = SPICE_SYMS[c.params.sym];
      if (sy && sy.bulk) { drawMos(ctx, { params: {} }, sy.bulk, true); return; }
      if (sy && sy.own) { sy.own.draw(ctx, c); return; }
      if (sy) { DRAW[sy.type](ctx, { type: "spice", params: {}, rot: c.rot, label: c.label }); return; }
      const g = spiceBox(c), up = (t, x, y) => { ctx.save(); ctx.translate(x, y); if ((c.rot & 3) === 1 || (c.rot & 3) === 2) ctx.rotate(Math.PI); ctx.fillText(t, 0, 0); ctx.restore(); };
      ctx.fillStyle = COL.fill; ctx.fillRect(-g.hw, -g.hh, 2 * g.hw, 2 * g.hh); ctx.strokeRect(-g.hw, -g.hh, 2 * g.hw, 2 * g.hh);
      ctx.font = "7px ui-monospace, monospace"; ctx.textBaseline = "middle";
      const flipped = (c.rot & 3) === 1 || (c.rot & 3) === 2;
      g.pins.forEach(p => {
        const left = p.x < 0;
        line(ctx, [p.x, p.y, left ? -g.hw : g.hw, p.y]);
        ctx.fillStyle = COL.value; ctx.textAlign = left !== flipped ? "left" : "right";
        up(String(p.name).slice(0, g.chars), left ? -g.hw + 3 : g.hw - 3, p.y);
      });
      ctx.textBaseline = "alphabetic";
    },
    // a part imported from KiCad that the app has no part of its own for: the symbol as KiCad draws
    // it (params.sym, kicad-import.js symData), its leads, pin names and numbers
    // a library part (part-lib.js): the unit's own drawing, drawn the same way
    part(ctx, c) { DRAW.kicad(ctx, c, partSym(c)); },
    kicad(ctx, c, own) {
      const sym = own || c.params.sym || { g: [], pins: [] }, up = t => { ctx.save(); ctx.translate(t[0], t[1]); if ((c.rot & 3) === 1 || (c.rot & 3) === 2) ctx.rotate(Math.PI); ctx.fillText(t[2], 0, 0); ctx.restore(); };
      (sym.g || []).forEach(s => {
        if (s[0] === "p") {
          ctx.beginPath(); ctx.moveTo(s[2], s[3]); for (let i = 4; i + 1 < s.length; i += 2) ctx.lineTo(s[i], s[i + 1]);
          if (s[1]) { ctx.fillStyle = s[1] === 1 ? ctx.strokeStyle : COL.fill; ctx.fill(); }
          ctx.stroke();
        } else if (s[0] === "c") { ctx.beginPath(); ctx.arc(s[2], s[3], s[4], 0, Math.PI * 2); if (s[1]) { ctx.fillStyle = s[1] === 1 ? ctx.strokeStyle : COL.fill; ctx.fill(); } ctx.stroke(); }
      });
      ctx.fillStyle = COL.value; ctx.textBaseline = "middle";
      (sym.g || []).forEach(s => { if (s[0] === "t") { ctx.font = `${Math.max(7, Math.min(14, Math.round(s[3])))}px ui-monospace, monospace`; ctx.textAlign = "center"; up([s[1], s[2], s[4]]); } });
      (sym.pins || []).forEach(p => {
        if (p.h) return;
        const a = (p.a || 0) * Math.PI / 180, dx = Math.round(Math.cos(a)), dy = -Math.round(Math.sin(a)), ex = p.x + dx * p.l, ey = p.y + dy * p.l;
        line(ctx, [p.x, p.y, ex, ey]);
        ctx.font = "8px ui-monospace, monospace";
        if (sym.pm && p.num && p.l >= 8) { ctx.fillStyle = "#8b949e"; ctx.textAlign = "center"; up([p.x + dx * p.l / 2 + (dy ? 6 : 0), p.y + dy * p.l / 2 - (dx ? 6 : 0), p.num]); }
        if (sym.pn !== undefined && sym.pn > 0 && p.name) {
          ctx.fillStyle = COL.value;
          const flipped = (c.rot & 3) === 1 || (c.rot & 3) === 2, right = dx > 0 || (!dx && dy > 0);
          if (dx) { ctx.textAlign = (right !== flipped) ? "left" : "right"; up([ex + dx * (sym.pn + 2), ey, p.name]); }
          else { ctx.save(); ctx.translate(ex, ey + dy * (sym.pn + 2)); ctx.rotate(-Math.PI / 2 + (flipped ? Math.PI : 0)); ctx.textAlign = (dy > 0) !== flipped ? "right" : "left"; ctx.fillText(p.name, 0, 0); ctx.restore(); }
        }
      });
    },
    scope(ctx) {
      ctx.fillStyle = "#101824"; ctx.fillRect(-70, -45, 140, 90); ctx.strokeRect(-70, -45, 140, 90);
      line(ctx, [-80, -30, -70, -30]); line(ctx, [-80, -10, -70, -10]); line(ctx, [-80, 30, -70, 30]);
    }
  };

  // ---------------------------------------------------------------------------
  // Semiconductors used around tube amplifiers: current sources and cascodes
  // (MPSA42/92, MJE340/350, DN2540, LND150), regulators and followers (IRF820,
  // IRF840, IRF9640), bias and protection (zeners, LEDs), small-signal helpers.
  // BJTs: Gummel-Poon parameters (is A, bf, br, vaf V, ikf A) from the widely
  // distributed SPICE models where one exists (2N2222A, 2N3904, 2N3906,
  // 2N2907A; the 2N3904's BF taken from 416 to 300, as the distributed model
  // read 360 at 10 mA, over the datasheet's 300 maximum); the others are set to
  // the datasheet's typical gain at the usual operating current. MOSFETs: threshold vto (V; negative for depletion
  // N-channel parts) and kp (A/V²) through two points of the datasheet's typical
  // transfer curve at 25 °C (drain current against VGS), so the part conducts at
  // the gate voltage a real one does (the small ones, with no curve: vto at the
  // middle of the VGS(th) range, kp from gfs at the test current, gfs²/2Id;
  // depletion parts from Idss). Ratings:
  // v (Vceo / Vds max), i (A), p (W at 25 °C case for power parts, free air else).
  // cbe/cbc, cgs/cgd: junction and gate capacitances (F) for the transient: cbc the
  // datasheet's Cob, cgd its Crss and cgs Ciss − Crss.
  // ---------------------------------------------------------------------------
  const pf = 1e-12;
  // base-emitter (diffusion) capacitance of a germanium part: gm / 2π fT at the working current ic
  const geCbe = (ft, ic) => ic / 0.025852 / (2 * Math.PI * ft);
  const BJTS = {
    "2N2222A": { pol: 1, is: 14.34e-15, bf: 255.9, br: 6.092, vaf: 74.03, ikf: 0.2847, cbe: 25 * pf, cbc: 8 * pf, v: 40, i: 0.8, p: 0.5, pkg: "TO-18", use: "general purpose" },
    "2N3904": { pol: 1, is: 6.734e-15, bf: 300, br: 0.7371, vaf: 74.03, ikf: 0.06678, cbe: 8 * pf, cbc: 4 * pf, v: 40, i: 0.2, p: 0.625, pkg: "TO-92", use: "small signal" },
    "BC107": { pol: 1, is: 7e-15, bf: 200, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 45, i: 0.2, p: 0.3, pkg: "TO-18", use: "small signal (vintage)" },
    "BC547B": { pol: 1, is: 7e-15, bf: 290, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 45, i: 0.1, p: 0.625, pkg: "TO-92", use: "small signal, low noise" },
    // the 65 V and the high-gain (C group) members of the family: same die, other selection
    "BC546B": { pol: 1, is: 7e-15, bf: 290, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 65, i: 0.1, p: 0.625, pkg: "TO-92", use: "small signal, 65 V (input pairs on ±30 V rails)" },
    "BC549C": { pol: 1, is: 7e-15, bf: 520, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 30, i: 0.1, p: 0.5, pkg: "TO-92", use: "small signal, low noise, high gain" },
    "BC550C": { pol: 1, is: 7e-15, bf: 520, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 3.5 * pf, v: 45, i: 0.1, p: 0.5, pkg: "TO-92", use: "small signal, low noise (NF 1.4 dB), high gain, 45 V" },
    "2SC2240": { pol: 1, is: 7e-15, bf: 300, br: 7, vaf: 100, ikf: 0.1, cbe: 10 * pf, cbc: 3 * pf, v: 120, i: 0.1, p: 0.3, pkg: "TO-92", use: "low noise, 120 V, GR grade (hFE 200–400)" },
    "2N5551": { pol: 1, is: 2.5e-15, bf: 150, br: 3.2, vaf: 100, ikf: 0.35, cbe: 18 * pf, cbc: 5 * pf, v: 160, i: 0.6, p: 0.625, pkg: "TO-92", use: "high voltage, 160 V, small signal" },
    "BD139": { pol: 1, is: 1.3e-13, bf: 150, br: 5, vaf: 100, ikf: 1, rb: 2.52, re: 0.046, cbe: 100 * pf, cbc: 30 * pf, v: 80, i: 1.5, p: 12.5, pkg: "TO-126", use: "driver, regulator pass" },
    "MPSA42": { pol: 1, is: 1e-14, bf: 120, br: 5, vaf: 200, ikf: 0.1, cbe: 50 * pf, cbc: 3 * pf, v: 300, i: 0.5, p: 0.625, pkg: "TO-92", use: "high voltage, CCS / cascode" },
    "MJE340": { pol: 1, is: 1e-13, bf: 100, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 15 * pf, v: 300, i: 0.5, p: 20, pkg: "TO-126", use: "high voltage, CCS / follower" },
    "KSC3503": { pol: 1, is: 2e-14, bf: 90, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, cbc: 2.6 * pf, v: 300, i: 0.1, p: 7, pkg: "TO-126", use: "high voltage, 300 V, low Cob (D grade, hFE 60–120)" },
    "THAT340 NPN": { pol: 1, is: 1e-14, bf: 100, br: 5, vaf: 100, ikf: 0.02, rb: 30, cbe: 10 * pf, cbc: 3 * pf, v: 36, i: 0.02, p: 0.1, pkg: "SO-14 array", use: "matched array: one NPN of a THAT340 (2 NPN + 2 PNP)" },
    "2N2907A": { pol: -1, is: 650.6e-18, bf: 231.7, br: 3.563, vaf: 115.7, ikf: 1.079, cbe: 30 * pf, cbc: 8 * pf, v: 60, i: 0.6, p: 0.4, pkg: "TO-18", use: "general purpose" },
    "2N3906": { pol: -1, is: 1.41e-15, bf: 180.7, br: 4.977, vaf: 18.7, ikf: 0.08, cbe: 10 * pf, cbc: 4.5 * pf, v: 40, i: 0.2, p: 0.625, pkg: "TO-92", use: "small signal" },
    "BC177": { pol: -1, is: 1e-14, bf: 150, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 6 * pf, v: 45, i: 0.2, p: 0.3, pkg: "TO-18", use: "small signal (vintage)" },
    "BC557B": { pol: -1, is: 1e-14, bf: 250, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 6 * pf, v: 45, i: 0.1, p: 0.625, pkg: "TO-92", use: "small signal, low noise" },
    "BC556B": { pol: -1, is: 1e-14, bf: 250, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 6 * pf, v: 65, i: 0.1, p: 0.625, pkg: "TO-92", use: "small signal, 65 V" },
    "BC559C": { pol: -1, is: 1e-14, bf: 500, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 2.5 * pf, v: 30, i: 0.1, p: 0.625, pkg: "TO-92", use: "small signal, low noise, high gain" },
    "BC560C": { pol: -1, is: 1e-14, bf: 500, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 2.5 * pf, v: 45, i: 0.1, p: 0.5, pkg: "TO-92", use: "small signal, low noise, high gain, 45 V" },
    "2SA970": { pol: -1, is: 1e-14, bf: 300, br: 7, vaf: 80, ikf: 0.1, cbe: 12 * pf, cbc: 4 * pf, v: 120, i: 0.1, p: 0.3, pkg: "TO-92", use: "low noise, 120 V, GR grade (hFE 200–400), 2SC2240 pair" },
    "2N5401": { pol: -1, is: 2e-14, bf: 120, br: 3.5, vaf: 100, ikf: 0.18, cbe: 20 * pf, cbc: 5 * pf, v: 150, i: 0.6, p: 0.625, pkg: "TO-92", use: "high voltage, 150 V, 2N5551 pair" },
    "DMMT5401": { pol: -1, is: 2e-14, bf: 120, br: 3.5, vaf: 100, ikf: 0.18, cbe: 20 * pf, cbc: 5 * pf, v: 150, i: 0.2, p: 0.15, pkg: "SOT-26 array", use: "matched pair: one PNP of a DMMT5401 (2 % hFE / VBE)" },
    "BD140": { pol: -1, is: 2.3e-13, bf: 150, br: 5, vaf: 100, ikf: 1, re: 0.067, cbe: 100 * pf, cbc: 40 * pf, v: 80, i: 1.5, p: 12.5, pkg: "TO-126", use: "driver, regulator pass" },
    "MPSA92": { pol: -1, is: 1e-14, bf: 100, br: 5, vaf: 200, ikf: 0.1, cbe: 50 * pf, cbc: 6 * pf, v: 300, i: 0.5, p: 0.625, pkg: "TO-92", use: "high voltage, CCS / cascode" },
    "MJE350": { pol: -1, is: 1e-13, bf: 100, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 20 * pf, v: 300, i: 0.5, p: 20, pkg: "TO-126", use: "high voltage, CCS / follower" },
    // 3.341.0 (from the datasheet figures Andrey sent): BF469/BF470, BF871/BF872 hFE twice the 50 minimum at 25 mA, 20 V;
    // 2SC2547/2SA1084 the middle of grade E at 1 mA, 6 V
    "BF469": { is: 2e-14, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, pol: 1, cbc: 1.8 * pf, v: 250, i: 0.05, p: 10, bf: 112, pkg: "TO-126", use: "high voltage 250 V, video / class A VAS, Cre 1.8 pF, BF470 pair" },
    "BF470": { is: 2e-14, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, pol: -1, cbc: 1.8 * pf, v: 250, i: 0.05, p: 10, bf: 112, pkg: "TO-126", use: "high voltage 250 V, video / class A VAS, Cre 1.8 pF, BF469 pair" },
    "BF871": { is: 2e-14, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, pol: 1, cbc: 2 * pf, v: 300, i: 0.05, p: 5, bf: 112, pkg: "TO-126", use: "high voltage 300 V, video / VAS, TO-202 (a TO-126 pattern), BF872 pair" },
    "BF872": { is: 2e-14, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, pol: -1, cbc: 2 * pf, v: 300, i: 0.05, p: 5, bf: 112, pkg: "TO-126", use: "high voltage 300 V, video / VAS, TO-202 (a TO-126 pattern), BF871 pair" },
    "2SC2547": { is: 7e-15, br: 7, vaf: 100, ikf: 0.1, cbe: 10 * pf, pol: 1, cbc: 2.3 * pf, v: 90, i: 0.1, p: 0.4, bf: 542, pkg: "TO-92", use: "ultra-low noise audio input (NF 0.5 dB), E grade (hFE 400–800), 2SA1084 pair (Hitachi)" },
    "2SA1084": { is: 1e-14, br: 7, vaf: 80, ikf: 0.1, cbe: 12 * pf, pol: -1, cbc: 3.2 * pf, v: 90, i: 0.1, p: 0.4, bf: 535, pkg: "TO-92", use: "ultra-low noise audio input, E grade (hFE 400–800), 2SC2547 pair (Hitachi)" },
    "KSA1381": { pol: -1, is: 2e-14, bf: 150, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, cbc: 3.1 * pf, v: 300, i: 0.1, p: 7, pkg: "TO-126", use: "high voltage, 300 V, low Cob (E grade, hFE 100–200), KSC3503 pair" },
    "THAT340 PNP": { pol: -1, is: 1e-14, bf: 75, br: 5, vaf: 60, ikf: 0.02, rb: 25, cbe: 10 * pf, cbc: 4 * pf, v: 36, i: 0.02, p: 0.1, pkg: "SO-14 array", use: "matched array: one PNP of a THAT340 (2 NPN + 2 PNP)" },
    // drivers and power output, as complementary pairs. Fitted to the datasheets: BF the mid-current
    // hFE, IKF where it has fallen to about half, IS from VBE(on), CBC the output capacitance Cob.
    // rb, re (Ω): base and emitter resistance, so VBE rises with the current as a real part's does.
    // IS, RB and RE are fitted (least squares) to the datasheet's typical VBE(on) curve at 25 °C
    // (VBE(sat) at IC/IB = 10 where that is all it gives: MJ15003/MJ15004, 2SB649A); the model
    // follows it within 0.03 V for most parts, 0.07 V at worst (MJL21194's curve has a step at
    // 1.5 A). A large RB stands for the base drive the gain's fall at high current asks for.
    // TIP41C / TIP42C, MJL21194 / MJL21193: BF and IKF follow the typical hFE curve (TIP41C 95 at
    // 0.3 A, 70 at 1 A, 40 at 3 A; MJL21193 85 at 0.1 A falling to 45 at 5 A).
    "2SD669A": { pol: 1, is: 2.8e-12, bf: 160, br: 5, vaf: 150, ikf: 0.8, cbe: 150 * pf, cbc: 14 * pf, v: 160, i: 1.5, p: 20, pkg: "TO-126", use: "driver, VAS" },
    "2SC4793": { pol: 1, is: 9.5e-13, bf: 200, br: 5, vaf: 150, ikf: 0.5, re: 0.008, cbe: 150 * pf, cbc: 20 * pf, v: 230, i: 1, p: 20, pkg: "TO-220F", use: "driver, VAS" },
    "MJE15032": { pol: 1, is: 9.4e-13, bf: 100, br: 4, vaf: 150, ikf: 2, rb: 0.04, re: 0.016, cbe: 400 * pf, cbc: 100 * pf, v: 250, i: 8, p: 50, pkg: "TO-220", use: "driver, small power output" },
    // TIP35C / TIP36C: BF and IKF follow the typical hFE curve (NPN 250 at 0.2 A, 110 at 5 A, 45 at
    // 15 A; PNP 200 at 1 A, 92 at 5 A, 38 at 15 A); the sheet gives no VBE curve, only 2 V max at 15 A
    "TIP35C": { pol: 1, is: 3e-12, bf: 264, br: 4, vaf: 100, ikf: 3, rb: 0.5, re: 0.02, cbe: 2000 * pf, cbc: 500 * pf, v: 100, i: 25, p: 125, pkg: "TO-247", use: "power output, class A" },
    // MJL4281A / MJL4302A: fitted to the typical VBE(on) and hFE curves at 5 V (onsemi MJL4281A/D)
    "MJL4281A": { pol: 1, is: 1.0125e-11, bf: 165, br: 4, vaf: 100, ikf: 6, rb: 1, re: 0.02, cbe: 1500 * pf, cbc: 600 * pf, v: 350, i: 15, p: 230, pkg: "TO-264", use: "power output, 350 V, high gain" },
    // TIP142 / TIP147, TIP122 / TIP127 Darlingtons (onsemi): one junction with NF = 2 as the КТ827 / КТ972
    // (VBE two diode drops: 1.9 V at 10 A against the sheet's 3 V max), BF set for an hFE of twice the
    // sheet's 1000 minimum at its test point (5 A, 4 V; 3 A, 3 V): the sheets give no typical curve
    "TIP142": { pol: 1, is: 5e-11, bf: 3140, nf: 2, br: 4, vaf: 100, ikf: 8, rb: 2, re: 0.05, cbe: 3000 * pf, cbc: 300 * pf, v: 100, i: 10, p: 125, pkg: "TO-247", use: "Darlington power output, 100 V 10 A, TIP147 pair" },
    "TIP147": { pol: -1, is: 5e-11, bf: 3120, nf: 2, br: 4, vaf: 80, ikf: 8, rb: 2, re: 0.05, cbe: 3000 * pf, cbc: 400 * pf, v: 100, i: 10, p: 125, pkg: "TO-247", use: "Darlington power output, 100 V 10 A, TIP142 pair" },
    "TIP122": { pol: 1, is: 2e-11, bf: 3430, nf: 2, br: 4, vaf: 100, ikf: 4, rb: 4, re: 0.05, cbe: 1000 * pf, cbc: 200 * pf, v: 100, i: 5, p: 65, pkg: "TO-220", use: "Darlington, 100 V 5 A: relay and motor drivers, small outputs, TIP127 pair" },
    "TIP127": { pol: -1, is: 2e-11, bf: 3410, nf: 2, br: 4, vaf: 80, ikf: 4, rb: 4, re: 0.05, cbe: 1000 * pf, cbc: 300 * pf, v: 100, i: 5, p: 65, pkg: "TO-220", use: "Darlington, 100 V 5 A, TIP122 pair" },
    "TIP41C": { pol: 1, is: 2.1e-12, bf: 115, br: 4, vaf: 100, ikf: 1.6, rb: 1.07, re: 0.055, cbe: 500 * pf, cbc: 100 * pf, v: 100, i: 6, p: 65, pkg: "TO-220", use: "power output, regulator" },
    "2SC5200": { pol: 1, is: 2e-12, bf: 110, br: 4, vaf: 100, ikf: 5, rb: 0.14, re: 0.018, cbe: 1500 * pf, cbc: 200 * pf, v: 230, i: 15, p: 150, pkg: "TO-264", use: "power output (Toshiba)" },
    "MJL3281A": { pol: 1, is: 2.7e-12, bf: 115, br: 4, vaf: 100, ikf: 20, rb: 3, cbe: 1500 * pf, cbc: 400 * pf, v: 260, i: 15, p: 200, pkg: "TO-264", use: "power output, linear hFE" },
    "MJL21194": { pol: 1, is: 1.7e-12, bf: 65, br: 3, vaf: 100, ikf: 20, re: 0.067, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 200, pkg: "TO-264", use: "power output" },
    "MJ15003": { pol: 1, is: 9.4e-13, bf: 70, br: 3, vaf: 100, ikf: 8, rb: 0.34, cbe: 2000 * pf, cbc: 1000 * pf, v: 140, i: 20, p: 250, pkg: "TO-3", use: "power output (TO-3)" },
    "MJ15024": { pol: 1, is: 1.3e-12, bf: 50, br: 3, vaf: 120, ikf: 5, rb: 0.2, re: 0.019, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 250, pkg: "TO-3", use: "power output (TO-3)" },
    "2N3055": { pol: 1, is: 3.9e-12, bf: 50, br: 3, vaf: 50, ikf: 3, rb: 0.81, re: 0.021, cbe: 1500 * pf, cbc: 500 * pf, v: 60, i: 15, p: 115, pkg: "TO-3", use: "power output, regulator (vintage)" },
    "2SB649A": { pol: -1, is: 3.6e-13, bf: 160, br: 5, vaf: 100, ikf: 0.8, re: 0.24, cbe: 150 * pf, cbc: 27 * pf, v: 160, i: 1.5, p: 20, pkg: "TO-126", use: "driver, VAS" },
    "2SA1837": { pol: -1, is: 4.5e-13, bf: 200, br: 5, vaf: 100, ikf: 0.5, rb: 1.17, re: 0.002, cbe: 150 * pf, cbc: 30 * pf, v: 230, i: 1, p: 20, pkg: "TO-220F", use: "driver, VAS" },
    "MJE15033": { pol: -1, is: 7.7e-13, bf: 100, br: 4, vaf: 120, ikf: 2, rb: 0.4, cbe: 400 * pf, cbc: 150 * pf, v: 250, i: 8, p: 50, pkg: "TO-220", use: "driver, small power output" },
    "TIP36C": { pol: -1, is: 3e-12, bf: 220, br: 4, vaf: 80, ikf: 3, rb: 0.5, re: 0.02, cbe: 2000 * pf, cbc: 600 * pf, v: 100, i: 25, p: 125, pkg: "TO-247", use: "power output, class A" },
    "MJL4302A": { pol: -1, is: 5.85e-12, bf: 117, br: 4, vaf: 80, ikf: 12, rb: 1.6, re: 0.02, cbe: 1500 * pf, cbc: 600 * pf, v: 350, i: 15, p: 230, pkg: "TO-264", use: "power output, 350 V, high gain" },
    "TIP42C": { pol: -1, is: 2.1e-12, bf: 115, br: 4, vaf: 80, ikf: 1.6, rb: 1.08, re: 0.055, cbe: 500 * pf, cbc: 150 * pf, v: 100, i: 6, p: 65, pkg: "TO-220", use: "power output, regulator" },
    "2SA1943": { pol: -1, is: 2.3e-12, bf: 110, br: 4, vaf: 80, ikf: 5, rb: 1.52, cbe: 1500 * pf, cbc: 360 * pf, v: 230, i: 15, p: 150, pkg: "TO-264", use: "power output (Toshiba)" },
    "MJL1302A": { pol: -1, is: 4.1e-12, bf: 115, br: 4, vaf: 80, ikf: 12, rb: 2.44, cbe: 1500 * pf, cbc: 600 * pf, v: 260, i: 15, p: 200, pkg: "TO-264", use: "power output, linear hFE" },
    "MJL21193": { pol: -1, is: 2.4e-11, bf: 85, br: 3, vaf: 80, ikf: 4.5, rb: 2.55, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 200, pkg: "TO-264", use: "power output" },
    "MJ15004": { pol: -1, is: 3.1e-12, bf: 70, br: 3, vaf: 80, ikf: 8, re: 0.059, cbe: 2000 * pf, cbc: 1000 * pf, v: 140, i: 20, p: 250, pkg: "TO-3", use: "power output (TO-3)" },
    "MJ15025": { pol: -1, is: 3.3e-12, bf: 50, br: 3, vaf: 100, ikf: 5, rb: 2.04, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 250, pkg: "TO-3", use: "power output (TO-3)" },
    "MJ2955": { pol: -1, is: 3e-12, bf: 50, br: 3, vaf: 50, ikf: 3, rb: 0.23, re: 0.094, cbe: 1500 * pf, cbc: 700 * pf, v: 60, i: 15, p: 115, pkg: "TO-3", use: "power output, regulator (vintage)" },
    // 3.332.0: more small-signal parts (onsemi, Diotec, Toshiba, Sanyo, Diodes Inc. sheets), fitted the same
    // way: IS to the typical VBE, BF and IKF to the typical hFE (the middle of the grade where only limits are given)
    "BC337-25": { pol: 1, is: 3.54e-14, bf: 286, br: 7, vaf: 100, ikf: 0.5, re: 0.219, cbe: 40 * pf, cbc: 12 * pf, v: 45, i: 0.8, p: 0.625, pkg: "TO-92", use: "general purpose, 800 mA (hFE group -25: 160–400)" },
    "BC639": { pol: 1, is: 1.1e-13, bf: 109, br: 5, vaf: 100, ikf: 1, re: 0.163, cbe: 80 * pf, cbc: 10 * pf, v: 80, i: 1, p: 1, pkg: "TO-92", use: "driver, 80 V 1 A, small output stages" },
    "2N4401": { pol: 1, is: 2.42e-14, bf: 145, br: 4, vaf: 90, ikf: 1, re: 0.35, cbe: 30 * pf, cbc: 6.5 * pf, v: 40, i: 0.6, p: 0.625, pkg: "TO-92", use: "general purpose, switching, 600 mA" },
    "PN2222A": { pol: 1, is: 3.2e-14, bf: 163, br: 6, vaf: 74, ikf: 0.5, re: 0.401, cbe: 25 * pf, cbc: 8 * pf, v: 40, i: 0.6, p: 0.625, pkg: "TO-92", use: "general purpose (2N2222A in TO-92, C-B-E)" },
    "MPSA18": { pol: 1, is: 7.98e-14, bf: 852, br: 7, vaf: 100, ikf: 16, cbe: 10 * pf, cbc: 5.6 * pf, v: 45, i: 0.2, p: 0.625, pkg: "TO-92", use: "low noise, very high gain (hFE 500–1500)" },
    "KSC1845": { pol: 1, is: 1.16e-13, bf: 404, br: 7, vaf: 100, ikf: 16, cbe: 6 * pf, cbc: 1.6 * pf, v: 120, i: 0.05, p: 0.5, pkg: "TO-92", use: "low noise, 120 V (2SC1845; F grade, hFE 300–600)" },
    "2SC1815": { pol: 1, is: 5.11e-14, bf: 283, br: 6, vaf: 100, ikf: 0.06, cbe: 8 * pf, cbc: 2 * pf, v: 50, i: 0.15, p: 0.4, pkg: "TO-92", use: "general purpose, low noise (GR grade, hFE 200–400)" },
    "2SC2705": { pol: 1, is: 3.81e-14, bf: 165, br: 6, vaf: 150, ikf: 0.25, cbe: 8 * pf, cbc: 1.8 * pf, v: 150, i: 0.05, p: 0.8, pkg: "TO-92", use: "high voltage, low Cob (1.8 pF), 150 V (Y grade, hFE 120–240)" },
    "2SC2911": { pol: 1, is: 3.81e-14, bf: 196, br: 5, vaf: 150, ikf: 0.25, cbe: 20 * pf, cbc: 3 * pf, v: 160, i: 0.14, p: 10, pkg: "TO-126", use: "high voltage pre-driver, 160 V, low Cob (S rank, hFE 140–280)" },
    "ZTX450": { pol: 1, is: 7.67e-14, bf: 197, br: 5, vaf: 100, ikf: 0.25, re: 0.14, cbe: 60 * pf, cbc: 15 * pf, v: 45, i: 1, p: 1, pkg: "TO-92", use: "medium power, 1 A, E-Line (fits a TO-92 footprint)" },
    "ZTX458": { pol: 1, is: 1.46e-14, bf: 158, br: 4, vaf: 300, ikf: 0.25, cbe: 30 * pf, cbc: 5 * pf, v: 400, i: 0.3, p: 1, pkg: "TO-92", use: "high voltage, 400 V, E-Line (CCS, cascode)" },
    "BC327-25": { pol: -1, is: 3.53e-14, bf: 277, br: 7, vaf: 60, ikf: 0.5, re: 0.219, cbe: 40 * pf, cbc: 12 * pf, v: 45, i: 0.8, p: 0.625, pkg: "TO-92", use: "general purpose, 800 mA (-25 group), BC337 pair" },
    "BC640": { pol: -1, is: 1.08e-13, bf: 153, br: 5, vaf: 80, ikf: 1, re: 0.201, cbe: 80 * pf, cbc: 9 * pf, v: 80, i: 0.5, p: 0.625, pkg: "TO-92", use: "driver, 80 V, BC639 pair" },
    "2N4403": { pol: -1, is: 2.5e-14, bf: 190, br: 4, vaf: 60, ikf: 0.25, re: 0.373, cbe: 30 * pf, cbc: 8.5 * pf, v: 40, i: 0.6, p: 0.625, pkg: "TO-92", use: "general purpose, switching, 2N4401 pair" },
    "KSA992": { pol: -1, is: 5.3e-14, bf: 396, br: 7, vaf: 80, ikf: 8, cbe: 6 * pf, cbc: 2 * pf, v: 120, i: 0.05, p: 0.5, pkg: "TO-92", use: "low noise, 120 V (2SA992; F grade), KSC1845 pair" },
    "2SA1145": { pol: -1, is: 3.75e-14, bf: 162, br: 6, vaf: 100, ikf: 0.25, cbe: 8 * pf, cbc: 2.5 * pf, v: 150, i: 0.05, p: 0.8, pkg: "TO-92", use: "high voltage, low Cob, 150 V (Y grade), 2SC2705 pair" },
    "2SA1209": { pol: -1, is: 3.75e-14, bf: 193, br: 5, vaf: 100, ikf: 0.25, cbe: 20 * pf, cbc: 4 * pf, v: 160, i: 0.14, p: 10, pkg: "TO-126", use: "high voltage pre-driver, 160 V (S rank), 2SC2911 pair" },
    "ZTX550": { pol: -1, is: 7.5e-14, bf: 191, br: 5, vaf: 80, ikf: 0.25, re: 0.141, cbe: 60 * pf, cbc: 15 * pf, v: 45, i: 1, p: 1, pkg: "TO-92", use: "medium power, 1 A, E-Line, ZTX450 pair" },
    "ZTX558": { pol: -1, is: 1.68e-14, bf: 179, br: 4, vaf: 200, ikf: 0.12, cbe: 30 * pf, cbc: 5 * pf, v: 400, i: 0.2, p: 1, pkg: "TO-92", use: "high voltage, 400 V, E-Line, ZTX458 pair" },
    // 3.332.0 drivers and power pairs: IS, RB, RE least-squares fitted to the typical 25 °C VBE(on) curve and
    // BF, IKF to the typical hFE curve read off each sheet (TIP3055/TIP2955: no VBE curve, the 2N3055's / MJ2955's
    // stands in; 2SC3298B: its complement 2SA1306B's curves). MJ21193/MJ21194 are the TO-3 MJL21193/MJL21194.
    "2SC3298B": { pol: 1, is: 4.73e-12, bf: 129, br: 4, vaf: 100, ikf: 1.2, rb: 5, re: 0.038, cbe: 150 * pf, cbc: 25 * pf, v: 200, i: 1.5, p: 20, pkg: "TO-220F", use: "driver, 200 V, 1.5 A, 2SA1306B pair" },
    "MJE15034": { pol: 1, is: 2.66e-12, bf: 191, br: 4, vaf: 150, ikf: 0.7, rb: 2.09, re: 0.0259, cbe: 300 * pf, cbc: 50 * pf, v: 350, i: 4, p: 50, pkg: "TO-220", use: "driver, 350 V (class A, high-voltage drivers)" },
    "TIP31C": { pol: 1, is: 2.25e-12, bf: 143, br: 4, vaf: 100, ikf: 0.7, rb: 4.16, re: 0.0437, cbe: 300 * pf, cbc: 60 * pf, v: 100, i: 3, p: 40, pkg: "TO-220", use: "general power, 3 A, regulator, small output" },
    "BD711": { pol: 1, is: 6.28e-12, bf: 271, br: 4, vaf: 100, ikf: 1, rb: 3.48, re: 0.0353, cbe: 1000 * pf, cbc: 150 * pf, v: 100, i: 12, p: 75, pkg: "TO-220", use: "power output, 12 A, 75 W" },
    "BD911": { pol: 1, is: 3.99e-12, bf: 322, br: 4, vaf: 100, ikf: 0.7, rb: 2.71, re: 0.0318, cbe: 1000 * pf, cbc: 150 * pf, v: 100, i: 15, p: 90, pkg: "TO-220", use: "power output, 15 A, 90 W" },
    "TIP3055": { pol: 1, is: 3.26e-12, bf: 131, br: 4, vaf: 50, ikf: 1.2, rb: 1.04, re: 0.0175, cbe: 1500 * pf, cbc: 500 * pf, v: 60, i: 15, p: 90, pkg: "TO-247", use: "power output, regulator (2N3055 in plastic)" },
    "NJW0281": { pol: 1, is: 7.73e-13, bf: 119, br: 4, vaf: 100, ikf: 18, rb: 1.54, re: 0.0146, cbe: 1500 * pf, cbc: 400 * pf, v: 250, i: 15, p: 150, pkg: "TO-3P", use: "power output, linear hFE (TO-3P)" },
    "2SC3281": { pol: 1, is: 9.18e-13, bf: 94.4, br: 4, vaf: 100, ikf: 18, rb: 1.29, re: 0.0158, cbe: 1500 * pf, cbc: 270 * pf, v: 200, i: 15, p: 150, pkg: "TO-264", use: "power output (Toshiba, vintage 100 W amps)" },
    "2SC5242": { pol: 1, is: 3.77e-12, bf: 95.1, br: 4, vaf: 100, ikf: 15, rb: 0.805, re: 0.0104, cbe: 1500 * pf, cbc: 200 * pf, v: 230, i: 15, p: 130, pkg: "TO-3P", use: "power output (Toshiba, TO-3P)" },
    "MJ21196": { pol: 1, is: 5e-14, bf: 48.2, br: 4, vaf: 100, ikf: 10, re: 0.03, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 250, pkg: "TO-3", use: "power output (TO-3), wide SOA, MJ21195 pair" },
    "2SA1306B": { pol: -1, is: 4.81e-12, bf: 131, br: 4, vaf: 80, ikf: 1, rb: 5, re: 0.0348, cbe: 150 * pf, cbc: 30 * pf, v: 200, i: 1.5, p: 20, pkg: "TO-220F", use: "driver, 200 V, 1.5 A" },
    "MJE15035": { pol: -1, is: 7.94e-13, bf: 273, br: 4, vaf: 120, ikf: 0.7, rb: 3.47, re: 0.0333, cbe: 300 * pf, cbc: 80 * pf, v: 350, i: 4, p: 50, pkg: "TO-220", use: "driver, 350 V, MJE15034 pair" },
    "TIP32C": { pol: -1, is: 2.25e-12, bf: 142, br: 4, vaf: 80, ikf: 0.7, rb: 4.16, re: 0.0435, cbe: 300 * pf, cbc: 80 * pf, v: 100, i: 3, p: 40, pkg: "TO-220", use: "general power, 3 A, TIP31C pair" },
    "BD712": { pol: -1, is: 2.33e-12, bf: 166, br: 4, vaf: 80, ikf: 1.2, rb: 2.88, re: 0.0424, cbe: 1000 * pf, cbc: 250 * pf, v: 100, i: 12, p: 75, pkg: "TO-220", use: "power output, 12 A, BD711 pair" },
    "BD912": { pol: -1, is: 2.51e-13, bf: 168, br: 4, vaf: 80, ikf: 1.2, rb: 2.73, re: 0.0419, cbe: 1000 * pf, cbc: 250 * pf, v: 100, i: 15, p: 90, pkg: "TO-220", use: "power output, 15 A, BD911 pair" },
    "TIP2955": { pol: -1, is: 5.52e-13, bf: 122, br: 4, vaf: 50, ikf: 1.5, rb: 1.78, re: 0.0333, cbe: 1500 * pf, cbc: 700 * pf, v: 60, i: 15, p: 90, pkg: "TO-247", use: "power output, regulator, TIP3055 pair" },
    "NJW0302": { pol: -1, is: 1.69e-12, bf: 116, br: 4, vaf: 80, ikf: 6, rb: 1.49, re: 0.0153, cbe: 1500 * pf, cbc: 400 * pf, v: 250, i: 15, p: 150, pkg: "TO-3P", use: "power output, linear hFE (TO-3P), NJW0281 pair" },
    "2SA1302": { pol: -1, is: 1.12e-11, bf: 107, br: 4, vaf: 80, ikf: 18, rb: 1.92, re: 0.0201, cbe: 1500 * pf, cbc: 470 * pf, v: 200, i: 15, p: 150, pkg: "TO-264", use: "power output (Toshiba), 2SC3281 pair" },
    "2SA1962": { pol: -1, is: 4.16e-12, bf: 107, br: 4, vaf: 80, ikf: 4.5, rb: 0.938, re: 0.0165, cbe: 1500 * pf, cbc: 360 * pf, v: 230, i: 15, p: 130, pkg: "TO-3P", use: "power output (Toshiba, TO-3P), 2SC5242 pair" },
    "MJ21195": { pol: -1, is: 7.2e-13, bf: 105, br: 4, vaf: 80, ikf: 3.5, rb: 1.53, re: 0.0262, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 250, pkg: "TO-3", use: "power output (TO-3), wide SOA" },
    "MJ21194": { pol: 1, is: 1.7e-12, bf: 65, br: 3, vaf: 100, ikf: 20, re: 0.067, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 250, pkg: "TO-3", use: "power output (TO-3; MJL21194 die)" },
    "MJ21193": { pol: -1, is: 2.4e-11, bf: 85, br: 3, vaf: 80, ikf: 4.5, rb: 2.55, cbe: 2000 * pf, cbc: 500 * pf, v: 250, i: 16, p: 250, pkg: "TO-3", use: "power output (TO-3; MJL21193 die)" },
    // USSR silicon (reference-book data: h21э range at its test point, ratings, Cк). The books give no
    // typical curves, so each type takes the model of its electrical analogue in this table (IS, RB,
    // RE, IKF, VAF: КТ3102 ← BC547B, КТ815 ← BD139, КТ819 ← TIP41C, КТ819ГМ ← 2N3055 …) and BF
    // set so the small-signal h21э at the book's test point sits at the middle of the range (the
    // geometric mean; twice the minimum where only a minimum is given). The Darlingtons (КТ972/973,
    // КТ827/825) are one junction with NF = 2, so VBE is two diode drops and BF the product gain.
    // USSR types are written in Latin letters (KT3102EM = КТ3102ЕМ).
    "KT315G": { pol: 1, is: 6.73e-15, bf: 121, br: 0.737, vaf: 74, ikf: 0.0668, cbe: 8 * pf, cbc: 5 * pf, v: 35, i: 0.1, p: 0.15, pkg: "KT-13", use: "КТ315Г, small signal, flat КТ-13 case (USSR)" },
    "KT361G": { pol: -1, is: 1.41e-15, bf: 89.9, br: 4.98, vaf: 18.7, ikf: 0.08, cbe: 10 * pf, cbc: 5 * pf, v: 35, i: 0.05, p: 0.15, pkg: "KT-13", use: "КТ361Г, small signal, КТ315Г pair, flat КТ-13 case (USSR)" },
    "KT3102BM": { pol: 1, is: 7e-15, bf: 307, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 50, i: 0.1, p: 0.25, pkg: "TO-92", use: "КТ3102БМ, small signal, 50 V (USSR)" },
    "KT3102EM": { pol: 1, is: 7e-15, bf: 614, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 50, i: 0.1, p: 0.25, pkg: "TO-92", use: "КТ3102ЕМ, low noise (NF 4 dB), high gain (USSR)" },
    "KT3107B": { pol: -1, is: 1e-14, bf: 155, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 6 * pf, v: 45, i: 0.1, p: 0.3, pkg: "TO-92", use: "КТ3107Б, small signal, 45 V, КТ3102БМ pair (USSR)" },
    "KT3107L": { pol: -1, is: 1e-14, bf: 526, br: 10, vaf: 50, ikf: 0.1, cbe: 10 * pf, cbc: 2.5 * pf, v: 20, i: 0.1, p: 0.3, pkg: "TO-92", use: "КТ3107Л, low noise (NF 4 dB), high gain, КТ3102ЕМ pair (USSR)" },
    "KT342BM": { pol: 1, is: 7e-15, bf: 307, br: 7.5, vaf: 63, ikf: 0.1, cbe: 9 * pf, cbc: 4.5 * pf, v: 30, i: 0.05, p: 0.25, pkg: "TO-92", use: "КТ342БМ, small signal, high gain (USSR)" },
    "KT502E": { pol: -1, is: 1e-14, bf: 67.8, br: 10, vaf: 50, ikf: 0.3, cbe: 10 * pf, cbc: 15 * pf, v: 80, i: 0.15, p: 0.35, pkg: "TO-92", use: "КТ502Е, 80 V, 150 mA, КТ503Е pair (USSR)" },
    "KT503E": { pol: 1, is: 7e-15, bf: 69, br: 7.5, vaf: 63, ikf: 0.3, cbe: 9 * pf, cbc: 15 * pf, v: 80, i: 0.15, p: 0.35, pkg: "TO-92", use: "КТ503Е, 80 V, 150 mA, КТ502Е pair (USSR)" },
    "KT3117A1": { pol: 1, is: 1.43e-14, bf: 197, br: 6.09, vaf: 74, ikf: 0.285, cbe: 25 * pf, cbc: 8 * pf, v: 60, i: 0.4, p: 0.5, pkg: "TO-92", use: "КТ3117А-1, 60 V, 400 mA switching / driver (USSR)" },
    "KT940A": { pol: 1, is: 1e-13, bf: 56.9, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 5 * pf, v: 300, i: 0.1, p: 10, pkg: "TO-126", use: "КТ940А, high voltage 300 V, video / CCS (USSR)" },
    "KT9115A": { pol: -1, is: 1e-13, bf: 56.9, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 5 * pf, v: 300, i: 0.1, p: 10, pkg: "TO-126", use: "КТ9115А, high voltage 300 V, КТ940А pair (USSR)" },
    "KT969A": { pol: 1, is: 2e-14, bf: 138, br: 4, vaf: 200, ikf: 0.1, cbe: 30 * pf, cbc: 1.8 * pf, v: 300, i: 0.1, p: 6, pkg: "TO-126", use: "КТ969А, high voltage 300 V, low Ck 1.8 pF (USSR)" },
    "KT604BM": { pol: 1, is: 1e-13, bf: 55.7, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 7 * pf, v: 300, i: 0.2, p: 3, pkg: "TO-126", use: "КТ604БМ, high voltage 300 V (USSR)" },
    "KT605BM": { pol: 1, is: 1e-13, bf: 55.7, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 7 * pf, v: 300, i: 0.1, p: 0.4, pkg: "TO-126", use: "КТ605БМ, high voltage 300 V (USSR)" },
    "KT611BM": { pol: 1, is: 1e-13, bf: 55.7, br: 4, vaf: 200, ikf: 0.3, cbe: 100 * pf, cbc: 5 * pf, v: 200, i: 0.1, p: 3, pkg: "TO-126", use: "КТ611БМ, high voltage 200 V (USSR)" },
    "KT815G": { pol: 1, is: 1.3e-13, bf: 76.8, br: 5, vaf: 100, ikf: 1, rb: 2.52, re: 0.046, cbe: 100 * pf, cbc: 50 * pf, v: 100, i: 1.5, p: 10, pkg: "TO-126", use: "КТ815Г, driver, КТ814Г pair (USSR)" },
    "KT814G": { pol: -1, is: 2.3e-13, bf: 76.8, br: 5, vaf: 100, ikf: 1, re: 0.067, cbe: 100 * pf, cbc: 50 * pf, v: 100, i: 1.5, p: 10, pkg: "TO-126", use: "КТ814Г, driver, КТ815Г pair (USSR)" },
    "KT817G": { pol: 1, is: 1.3e-13, bf: 98.4, br: 5, vaf: 100, ikf: 2, rb: 2.52, re: 0.046, cbe: 100 * pf, cbc: 50 * pf, v: 100, i: 3, p: 25, pkg: "TO-126", use: "КТ817Г, driver / small output, КТ816Г pair (USSR)" },
    "KT816G": { pol: -1, is: 2.3e-13, bf: 98.4, br: 5, vaf: 100, ikf: 2, re: 0.067, cbe: 100 * pf, cbc: 50 * pf, v: 100, i: 3, p: 25, pkg: "TO-126", use: "КТ816Г, driver / small output, КТ817Г pair (USSR)" },
    "KT961B": { pol: 1, is: 1.3e-13, bf: 129, br: 5, vaf: 100, ikf: 1, rb: 2.52, re: 0.046, cbe: 100 * pf, cbc: 40 * pf, v: 80, i: 1.5, p: 12.5, pkg: "TO-126", use: "КТ961Б, driver, 50 MHz (USSR)" },
    "KT639D": { pol: -1, is: 2.3e-13, bf: 129, br: 5, vaf: 100, ikf: 1, re: 0.067, cbe: 100 * pf, cbc: 40 * pf, v: 60, i: 1.5, p: 12.5, pkg: "TO-126", use: "КТ639Д, driver, КТ961 pair (USSR)" },
    "KT972A": { pol: 1, is: 1.2e-11, bf: 2450, nf: 2, br: 4, vaf: 100, ikf: 3, rb: 10, re: 0.05, cbe: 300 * pf, cbc: 30 * pf, v: 60, i: 4, p: 8, pkg: "TO-126", use: "КТ972А, Darlington, КТ973А pair (USSR)" },
    "KT973A": { pol: -1, is: 1.2e-11, bf: 2430, nf: 2, br: 4, vaf: 80, ikf: 3, rb: 10, re: 0.05, cbe: 300 * pf, cbc: 30 * pf, v: 60, i: 4, p: 8, pkg: "TO-126", use: "КТ973А, Darlington, КТ972А pair (USSR)" },
    "KT819G": { pol: 1, is: 2.1e-12, bf: 144, br: 4, vaf: 100, ikf: 1.6, rb: 1.07, re: 0.055, cbe: 500 * pf, cbc: 300 * pf, v: 100, i: 10, p: 60, pkg: "TO-220", use: "КТ819Г, power output, КТ818Г pair (USSR)" },
    "KT818G": { pol: -1, is: 2.1e-12, bf: 144, br: 4, vaf: 80, ikf: 1.6, rb: 1.08, re: 0.055, cbe: 500 * pf, cbc: 300 * pf, v: 90, i: 10, p: 60, pkg: "TO-220", use: "КТ818Г, power output, КТ819Г pair (USSR)" },
    "KT819GM": { pol: 1, is: 3.9e-12, bf: 90.6, br: 3, vaf: 50, ikf: 3, rb: 0.81, re: 0.021, cbe: 1500 * pf, cbc: 500 * pf, v: 100, i: 15, p: 100, pkg: "TO-3", use: "КТ819ГМ, power output, metal case, КТ818ГМ pair (USSR)" },
    "KT818GM": { pol: -1, is: 3e-12, bf: 92.4, br: 3, vaf: 50, ikf: 3, rb: 0.23, re: 0.094, cbe: 1500 * pf, cbc: 500 * pf, v: 90, i: 15, p: 100, pkg: "TO-3", use: "КТ818ГМ, power output, metal case, КТ819ГМ pair (USSR)" },
    "KT805A": { pol: 1, is: 3.9e-12, bf: 53.9, br: 3, vaf: 50, ikf: 3, rb: 0.81, re: 0.021, cbe: 1500 * pf, cbc: 300 * pf, v: 160, i: 5, p: 30, pkg: "TO-3", use: "КТ805А, power, 160 V (UКЭR), round flange case (USSR)" },
    "KT808A": { pol: 1, is: 3.9e-12, bf: 104, br: 3, vaf: 50, ikf: 3, rb: 0.81, re: 0.021, cbe: 1500 * pf, cbc: 400 * pf, v: 120, i: 10, p: 50, pkg: "TO-3", use: "КТ808А, power, 120 V, round flange case (USSR)" },
    "KT803A": { pol: 1, is: 3.9e-12, bf: 85.6, br: 3, vaf: 50, ikf: 3, rb: 0.81, re: 0.021, cbe: 1500 * pf, cbc: 200 * pf, v: 60, i: 10, p: 60, pkg: "TO-3", use: "КТ803А, power, 60 V, round flange case (USSR)" },
    "KT812B": { pol: 1, is: 3e-12, bf: 39.6, br: 3, vaf: 200, ikf: 4, rb: 0.3, re: 0.05, cbe: 1000 * pf, cbc: 80 * pf, v: 300, i: 8, p: 50, pkg: "TO-3", use: "КТ812Б, high voltage power switch, 300 V (USSR)" },
    "KT838A": { pol: 1, is: 3e-12, bf: 35.2, br: 3, vaf: 300, ikf: 2, rb: 0.5, re: 0.1, cbe: 1000 * pf, cbc: 150 * pf, v: 1500, i: 5, p: 12.5, pkg: "TO-3", use: "КТ838А, 1500 V line output switch (USSR)" },
    "KT827A": { pol: 1, is: 5e-11, bf: 8470, nf: 2, br: 4, vaf: 100, ikf: 15, rb: 2, re: 0.05, cbe: 3000 * pf, cbc: 300 * pf, v: 100, i: 20, p: 125, pkg: "TO-3", use: "КТ827А, Darlington power output, КТ825Г pair (USSR)" },
    "KT825G": { pol: -1, is: 5e-11, bf: 3030, nf: 2, br: 4, vaf: 80, ikf: 15, rb: 2, re: 0.05, cbe: 3000 * pf, cbc: 500 * pf, v: 90, i: 20, p: 125, pkg: "TO-3", use: "КТ825Г, Darlington power output, КТ827А pair (USSR)" },
    // germanium, alloy junction. IS sets VBE at about a third of silicon's (0.15–0.25 V at 1 mA
    // for the small ones, 0.3–0.4 V at the rated current for the power ones), and the reverse
    // leakage it brings is of the µA order Ge parts have. BF: the middle of the datasheet's hFE
    // range; IKF where hFE has fallen to about half; VAF low, as in alloy parts. CBE from the
    // transit frequency at a typical working current (gm / 2π fT: 1 mA small-signal, 20 mA the
    // AC1xx output pairs, 0.2–0.3 A the power ones), so the Miller roll-off of the old parts shows
    // in the response. v: the datasheet's VCE max (USSR: Uкэ max), i: IC max, p: Ptot at 25 °C.
    // The USSR parts' gain is the reference books' small-signal h21э (dIC/dIB at the test point);
    // the static IC/IB reads higher by the leakage the base current carries.
    // USSR types are written in Latin letters (MP39B = МП39Б).
    // icbo: typical collector-base leakage at 25 °C (about a third of the datasheet's maximum);
    // it doubles every 10 °C (see bjtAt). The power parts leak the most.
    // USSR
    "MP39B": { ge: 1, icbo: 5e-06, pol: -1, is: 3e-7, bf: 40, br: 5, vaf: 30, ikf: 0.05, cbe: geCbe(0.5e6, 1e-3), cbc: 50 * pf, v: 15, i: 0.02, p: 0.15, pkg: "MP", use: "МП39Б, germanium small signal (USSR)" },
    "MP40A": { ge: 1, icbo: 5e-06, pol: -1, is: 3e-7, bf: 30, br: 5, vaf: 30, ikf: 0.05, cbe: geCbe(1e6, 1e-3), cbc: 50 * pf, v: 30, i: 0.02, p: 0.15, pkg: "MP", use: "МП40А, germanium small signal, 30 V (USSR)" },
    "MP41A": { ge: 1, icbo: 5e-06, pol: -1, is: 3e-7, bf: 70, br: 5, vaf: 30, ikf: 0.05, cbe: geCbe(1e6, 1e-3), cbc: 50 * pf, v: 15, i: 0.02, p: 0.15, pkg: "MP", use: "МП41А, germanium low noise, high gain (USSR)" },
    "MP42B": { ge: 1, icbo: 5e-06, pol: -1, is: 3e-7, bf: 80, br: 5, vaf: 30, ikf: 0.15, cbe: geCbe(1e6, 1e-3), cbc: 50 * pf, v: 15, i: 0.15, p: 0.2, pkg: "MP", use: "МП42Б, germanium switching, fuzz (USSR)" },
    "MP25B": { ge: 1, icbo: 1.5e-05, pol: -1, is: 4e-7, bf: 40, br: 5, vaf: 40, ikf: 0.2, cbe: geCbe(0.5e6, 1e-3), cbc: 20 * pf, v: 40, i: 0.15, p: 0.2, pkg: "MP", use: "МП25Б, germanium 40 V (USSR)" },
    "MP26B": { ge: 1, icbo: 1.5e-05, pol: -1, is: 4e-7, bf: 35, br: 5, vaf: 50, ikf: 0.2, cbe: geCbe(0.5e6, 1e-3), cbc: 15 * pf, v: 70, i: 0.15, p: 0.2, pkg: "MP", use: "МП26Б, germanium 70 V (USSR)" },
    "MP38A": { ge: 1, icbo: 5e-06, pol: 1, is: 3e-7, bf: 65, br: 5, vaf: 30, ikf: 0.05, cbe: geCbe(2e6, 1e-3), cbc: 50 * pf, v: 15, i: 0.02, p: 0.15, pkg: "MP", use: "МП38А, germanium NPN small signal (USSR)" },
    "GT402G": { ge: 1, icbo: 1e-05, pol: -1, is: 5e-7, bf: 100, br: 5, vaf: 40, ikf: 0.6, cbe: geCbe(1e6, 20e-3), cbc: 60 * pf, v: 40, i: 0.5, p: 0.6, pkg: "TO-1", use: "ГТ402Г, germanium driver / output, pairs with GT404G (USSR)" },
    "GT404G": { ge: 1, icbo: 1e-05, pol: 1, is: 5e-7, bf: 100, br: 5, vaf: 40, ikf: 0.6, cbe: geCbe(1e6, 20e-3), cbc: 60 * pf, v: 40, i: 0.5, p: 0.6, pkg: "TO-1", use: "ГТ404Г, germanium driver / output, pairs with GT402G (USSR)" },
    "P213B": { ge: 1, icbo: 0.0003, pol: -1, is: 2e-6, bf: 60, br: 3, vaf: 40, ikf: 3, cbe: geCbe(0.2e6, 0.3), cbc: 800 * pf, v: 45, i: 5, p: 10, pkg: "TO-3", use: "П213Б, germanium power output (USSR)" },
    "MP20B": { ge: 1, icbo: 0.000015, pol: -1, is: 3e-7, bf: 125, br: 5, vaf: 30, ikf: 0.3, cbe: 4100 * pf, cbc: 50 * pf, v: 30, i: 0.3, p: 0.15, pkg: "MP", use: "МП20Б, germanium switching / driver (USSR)" },
    "MP21D": { ge: 1, icbo: 0.000015, pol: -1, is: 3e-7, bf: 108, br: 5, vaf: 30, ikf: 0.3, cbe: 3080 * pf, cbc: 50 * pf, v: 60, i: 0.3, p: 0.15, pkg: "MP", use: "МП21Д, germanium 60 V switching / driver (USSR)" },
    "P27A": { ge: 1, icbo: 0.000001, pol: -1, is: 2e-7, bf: 54.6, br: 5, vaf: 30, ikf: 0.01, cbe: 3080 * pf, cbc: 50 * pf, v: 5, i: 0.006, p: 0.03, pkg: "MP", use: "П27А, germanium low noise (NF 5 dB) preamp (USSR)" },
    "P401": { ge: 1, icbo: 0.000003, pol: -1, is: 3e-7, bf: 77.1, br: 5, vaf: 30, ikf: 0.03, cbe: 1030 * pf, cbc: 10 * pf, v: 10, i: 0.02, p: 0.1, pkg: "MP", use: "П401, germanium RF, 30 MHz (USSR)" },
    "GT403B": { ge: 1, icbo: 0.000015, pol: -1, is: 0.000001, bf: 91.4, br: 5, vaf: 40, ikf: 1, cbe: 879000 * pf, cbc: 100 * pf, v: 45, i: 1.25, p: 4, pkg: "TO-5", use: "ГТ403Б, germanium driver / output (USSR)" },
    "GT703G": { ge: 1, icbo: 0.00015, pol: -1, is: 0.000002, bf: 71.7, br: 5, vaf: 40, ikf: 3, cbe: 2640000 * pf, cbc: 300 * pf, v: 30, i: 3.5, p: 15, pkg: "TO-3", use: "ГТ703Г, germanium power output (USSR)" },
    "GT806V": { ge: 1, icbo: 0.0005, pol: -1, is: 0.00002, bf: 64.3, br: 5, vaf: 40, ikf: 8, cbe: 616000 * pf, cbc: 500 * pf, v: 120, i: 15, p: 30, pkg: "TO-3", use: "ГТ806В, germanium fast power switch, 120 V (USSR)" },
    "GT905A": { ge: 1, icbo: 0.0001, pol: -1, is: 0.000005, bf: 148, br: 5, vaf: 40, ikf: 3, cbe: 30800 * pf, cbc: 150 * pf, v: 75, i: 3, p: 6, pkg: "TO-3", use: "ГТ905А, germanium fast power switch, 60 MHz (USSR)" },
    "P201AE": { ge: 1, icbo: 0.0001, pol: -1, is: 0.000001, bf: 78.3, br: 5, vaf: 40, ikf: 1.5, cbe: 6160000 * pf, cbc: 300 * pf, v: 45, i: 1.5, p: 10, pkg: "TO-3", use: "П201АЭ, germanium power (USSR)" },
    "P210A": { ge: 1, icbo: 0.0025, pol: -1, is: 0.00001, bf: 63.5, br: 5, vaf: 40, ikf: 8, cbe: 18500000 * pf, cbc: 1000 * pf, v: 65, i: 12, p: 60, pkg: "TO-3", use: "П210А, germanium high-current power (USSR)" },
    "P214A": { ge: 1, icbo: 0.0003, pol: -1, is: 0.000002, bf: 86.8, br: 5, vaf: 40, ikf: 3, cbe: 9230000 * pf, cbc: 800 * pf, v: 60, i: 5, p: 10, pkg: "TO-3", use: "П214А, germanium power (USSR)" },
    "P215": { ge: 1, icbo: 0.0003, pol: -1, is: 0.000002, bf: 54.9, br: 5, vaf: 40, ikf: 3, cbe: 9230000 * pf, cbc: 800 * pf, v: 80, i: 5, p: 10, pkg: "TO-3", use: "П215, germanium power, 80 V (USSR)" },
    "P217A": { ge: 1, icbo: 0.0005, pol: -1, is: 0.000003, bf: 42.2, br: 5, vaf: 40, ikf: 5, cbe: 9230000 * pf, cbc: 1000 * pf, v: 60, i: 7.5, p: 30, pkg: "TO-3", use: "П217А, germanium power (USSR)" },
    // 3.341.0 (from the reference figures Andrey sent): h21э the middle of the suffix's range at the book's test point
    // (Uк 5 V, Iэ 1 mA; ГТ308 Uк 1 V, Iэ 10 mA), fгр from Cbe; МП101/МП111–МП116 silicon alloy (2N3904's junction)
    "GT308B": { ge: 1, icbo: 0.000003, pol: -1, is: 1e-7, br: 5, vaf: 30, ikf: 0.05, cbe: 513 * pf, cbc: 8 * pf, v: 15, i: 0.05, p: 0.15, bf: 104, pkg: "TO-18", use: "ГТ308Б, germanium RF / fast switch, 120 MHz (USSR)" },
    "GT308V": { ge: 1, icbo: 0.000003, pol: -1, is: 1e-7, br: 5, vaf: 30, ikf: 0.05, cbe: 513 * pf, cbc: 8 * pf, v: 15, i: 0.05, p: 0.15, bf: 147, pkg: "TO-18", use: "ГТ308В, germanium RF, low noise (NF ≤ 8 dB), 120 MHz (USSR)" },
    "GT322A": { ge: 1, icbo: 0.000004, pol: -1, is: 5e-8, br: 5, vaf: 30, ikf: 0.01, cbe: 76.95 * pf, cbc: 1.8 * pf, v: 10, i: 0.01, p: 0.05, bf: 55.5, pkg: "TO-18", use: "ГТ322А, germanium RF / IF, low noise (NF ≤ 4 dB), 4th lead the shield (USSR)" },
    "GT322B": { ge: 1, icbo: 0.000004, pol: -1, is: 5e-8, br: 5, vaf: 30, ikf: 0.01, cbe: 76.95 * pf, cbc: 1.8 * pf, v: 6, i: 0.01, p: 0.05, bf: 78.5, pkg: "TO-18", use: "ГТ322Б, germanium IF, low noise, UКЭR only 6 V (USSR)" },
    "P13B": { ge: 1, icbo: 0.000015, pol: -1, is: 3e-7, br: 5, vaf: 30, ikf: 0.02, cbe: 6156 * pf, cbc: 50 * pf, v: 15, i: 0.02, p: 0.15, bf: 32.4, pkg: "MP", use: "П13Б, germanium audio, low noise (USSR)" },
    "P14B": { ge: 1, icbo: 0.000015, pol: -1, is: 3e-7, br: 5, vaf: 30, ikf: 0.02, cbe: 6156 * pf, cbc: 50 * pf, v: 30, i: 0.02, p: 0.15, bf: 39.7, pkg: "MP", use: "П14Б, germanium audio driver, 30 V (USSR)" },
    "P15A": { ge: 1, icbo: 0.000015, pol: -1, is: 3e-7, br: 5, vaf: 30, ikf: 0.02, cbe: 3078 * pf, cbc: 50 * pf, v: 15, i: 0.02, p: 0.15, bf: 66.2, pkg: "MP", use: "П15А, germanium audio, high gain (USSR)" },
    "P16B": { ge: 1, icbo: 0.000015, pol: -1, is: 3e-7, br: 5, vaf: 30, ikf: 0.1, cbe: 3078 * pf, cbc: 50 * pf, v: 15, i: 0.05, p: 0.2, bf: 68, pkg: "MP", use: "П16Б, germanium switching / driver, 300 mA pulses (USSR)" },
    "MP101B": { is: 6.734e-15, br: 0.7371, vaf: 30, ikf: 0.05, cbe: 12310 * pf, pol: 1, cbc: 40 * pf, v: 20, i: 0.02, p: 0.15, bf: 23.5, pkg: "MP", use: "МП101Б, silicon alloy, low leakage, 20 V (USSR)" },
    "MP111B": { is: 6.734e-15, br: 0.7371, vaf: 30, ikf: 0.05, cbe: 6156 * pf, pol: 1, cbc: 40 * pf, v: 20, i: 0.02, p: 0.15, bf: 23.5, pkg: "MP", use: "МП111Б, silicon alloy, 20 V (USSR)" },
    "MP113A": { is: 6.734e-15, br: 0.7371, vaf: 30, ikf: 0.05, cbe: 5130 * pf, pol: 1, cbc: 40 * pf, v: 10, i: 0.02, p: 0.15, bf: 54.9, pkg: "MP", use: "МП113А, silicon alloy, high gain, 10 V (USSR)" },
    "MP114": { is: 6.734e-15, br: 0.7371, vaf: 60, ikf: 0.05, cbe: 61560 * pf, pol: 1, cbc: 40 * pf, v: 60, i: 0.01, p: 0.15, bf: 15.9, pkg: "MP", use: "МП114, silicon alloy, high voltage 60 V, low gain (USSR)" },
    "MP115": { is: 6.734e-15, br: 0.7371, vaf: 40, ikf: 0.05, cbe: 61560 * pf, pol: 1, cbc: 40 * pf, v: 30, i: 0.01, p: 0.15, bf: 18.8, pkg: "MP", use: "МП115, silicon alloy, 30 V (USSR)" },
    "MP116": { is: 6.734e-15, br: 0.7371, vaf: 30, ikf: 0.05, cbe: 12310 * pf, pol: 1, cbc: 40 * pf, v: 15, i: 0.01, p: 0.15, bf: 35, pkg: "MP", use: "МП116, silicon alloy, high gain, 15 V (USSR)" },
    // Western
    "AC127": { ge: 1, icbo: 3e-06, pol: 1, is: 4e-7, bf: 120, br: 5, vaf: 30, ikf: 0.6, cbe: geCbe(1.5e6, 20e-3), cbc: 60 * pf, v: 12, i: 0.5, p: 0.34, pkg: "TO-1", use: "germanium audio output, pairs with AC128" },
    "AC128": { ge: 1, icbo: 4e-06, pol: -1, is: 5e-7, bf: 95, br: 5, vaf: 30, ikf: 4, cbe: geCbe(1.5e6, 20e-3), cbc: 100 * pf, v: 16, i: 1, p: 0.26, pkg: "TO-1", use: "germanium audio output, Fuzz Face" },
    "AC187": { ge: 1, icbo: 5e-06, pol: 1, is: 5e-7, bf: 200, br: 5, vaf: 30, ikf: 1.2, cbe: geCbe(1e6, 20e-3), cbc: 80 * pf, v: 15, i: 2, p: 0.8, pkg: "TO-1", use: "germanium complementary output, pairs with AC188" },
    "AC188": { ge: 1, icbo: 5e-06, pol: -1, is: 5e-7, bf: 200, br: 5, vaf: 30, ikf: 1.2, cbe: geCbe(1e6, 20e-3), cbc: 100 * pf, v: 15, i: 2, p: 0.8, pkg: "TO-1", use: "germanium complementary output, pairs with AC187" },
    "OC71": { ge: 1, icbo: 5e-06, pol: -1, is: 2e-7, bf: 50, br: 5, vaf: 20, ikf: 0.03, cbe: geCbe(0.4e6, 1e-3), cbc: 40 * pf, v: 20, i: 0.01, p: 0.125, pkg: "glass", use: "germanium small signal (Mullard: black glass, inline leads, red dot at C), Tone Bender" },
    "NKT275": { ge: 1, icbo: 5e-06, pol: -1, is: 3e-7, bf: 100, br: 5, vaf: 25, ikf: 0.05, cbe: geCbe(1e6, 1e-3), cbc: 30 * pf, v: 18, i: 0.1, p: 0.15, pkg: "TO-1", use: "germanium small signal (Newmarket), Fuzz Face" },
    "2N404": { ge: 1, icbo: 2e-06, pol: -1, is: 2e-7, bf: 60, br: 5, vaf: 40, ikf: 0.1, cbe: geCbe(4e6, 1e-3), cbc: 20 * pf, v: 24, i: 0.1, p: 0.15, pkg: "TO-5", use: "germanium general purpose (RCA), Tone Bender" },
    "AD149": { ge: 1, icbo: 0.0001, pol: -1, is: 1e-6, bf: 70, br: 3, vaf: 40, ikf: 3, cbe: geCbe(0.3e6, 0.2), cbc: 600 * pf, v: 30, i: 3.5, p: 32, pkg: "TO-3", use: "germanium power output (Philips)" },
    "AD161": { ge: 1, icbo: 1e-05, pol: 1, is: 3e-5, bf: 150, br: 4, vaf: 40, ikf: 1.5, cbe: geCbe(1.5e6, 0.2), cbc: 150 * pf, v: 20, i: 3, p: 4, pkg: "SOT-9", use: "germanium complementary output, pairs with AD162" },
    "AD162": { ge: 1, icbo: 1e-05, pol: -1, is: 3e-5, bf: 150, br: 4, vaf: 40, ikf: 1.5, cbe: geCbe(1.5e6, 0.2), cbc: 200 * pf, v: 20, i: 3, p: 6, pkg: "SOT-9", use: "germanium complementary output, pairs with AD161" }
  };
  const MOSFETS = {
    "2N7000": { pol: 1, vto: 2.1, kp: 0.26, lambda: 0.01, cgs: 20 * pf, cgd: 5 * pf, v: 60, i: 0.2, p: 0.4, pkg: "TO-92", use: "small signal switch" },
    "BS170": { pol: 1, vto: 2.1, kp: 0.1, lambda: 0.01, cgs: 20 * pf, cgd: 5 * pf, v: 60, i: 0.5, p: 0.83, pkg: "TO-92", use: "small signal switch" },
    "IRF510": { pol: 1, vto: 3.7, kp: 1.16, lambda: 0.005, cgs: 160 * pf, cgd: 20 * pf, v: 100, i: 5.6, p: 43, pkg: "TO-220", use: "follower, regulator" },
    "IRF540": { pol: 1, vto: 3.25, kp: 9, lambda: 0.005, cgs: 1580 * pf, cgd: 120 * pf, v: 100, i: 28, p: 150, pkg: "TO-220", use: "power output, follower" },
    "IRF820": { pol: 1, vto: 3.76, kp: 1.25, lambda: 0.002, cgs: 323 * pf, cgd: 37 * pf, v: 500, i: 2.5, p: 50, pkg: "TO-220", use: "HV regulator, gyrator, follower" },
    "IRF840": { pol: 1, vto: 3.7, kp: 5, lambda: 0.002, cgs: 1180 * pf, cgd: 120 * pf, v: 500, i: 8, p: 125, pkg: "TO-220", use: "HV regulator, follower" },
    "2SK3767": { pol: 1, vto: 3.71, kp: 1.35, lambda: 0.005, cgs: 290 * pf, cgd: 30 * pf, v: 600, i: 2, p: 25, pkg: "TO-220F", use: "600 V, shunt regulator / mu-follower" },
    "IRFBG30": { pol: 1, vto: 3, kp: 0.95, lambda: 0.002, cgs: 954 * pf, cgd: 26 * pf, v: 1000, i: 3.1, p: 125, pkg: "TO-220", use: "1000 V, HV regulator / follower" },
    "IXTP01N100D": { pol: 1, vto: -3.75, kp: 0.1125, lambda: 0.002, cgs: 117 * pf, cgd: 3 * pf, v: 1000, i: 0.1, p: 25, pkg: "TO-220", use: "depletion, 1000 V, CCS / cascode" },
    "IXCP10M45S": { pol: 1, vto: -3.45, kp: 0.135, lambda: 0.01, cgs: 117 * pf, cgd: 3 * pf, v: 450, i: 0.1, p: 40, pkg: "TO-220", use: "current regulator, 450 V, 2–100 mA set by a resistor" },
    "DN2540": { pol: 1, vto: -1.5, kp: 0.28, lambda: 0.002, cgs: 190 * pf, cgd: 1 * pf, v: 400, i: 0.5, p: 15, pkg: "TO-220", use: "depletion, CCS / cascode" },
    "LND150": { pol: 1, vto: -2.0, kp: 0.001, lambda: 0.005, cgs: 7 * pf, cgd: 0.5 * pf, v: 500, i: 0.03, p: 0.74, pkg: "TO-92", use: "depletion, low-current CCS" },
    "BS250": { pol: -1, vto: -2.25, kp: 0.056, lambda: 0.01, cgs: 12 * pf, cgd: 3 * pf, v: 45, i: 0.23, p: 0.83, pkg: "TO-92", use: "small signal switch" },
    "IRF9540": { pol: -1, vto: -2.8, kp: 4.2, lambda: 0.005, cgs: 1260 * pf, cgd: 140 * pf, v: 100, i: 19, p: 150, pkg: "TO-220", use: "power output, follower" },
    "IRF9610": { pol: -1, vto: -3.85, kp: 0.5, lambda: 0.003, cgs: 155 * pf, cgd: 15 * pf, v: 200, i: 1.8, p: 20, pkg: "TO-220", use: "HV CCS, follower" },
    "IRF9640": { pol: -1, vto: -3.47, kp: 3.9, lambda: 0.003, cgs: 1120 * pf, cgd: 81 * pf, v: 200, i: 11, p: 125, pkg: "TO-220", use: "HV regulator, CCS" },
    // power output; the lateral pairs (2SK1058/2SJ162, ECX10N20/ECX10P20) start conducting near
    // 0.1 V (0.1 A at 0.55 V) and have a lower gfs, about 1.4 S at 3 A
    "IRFP240": { pol: 1, vto: 3.9, kp: 5, lambda: 0.003, cgs: 1170 * pf, cgd: 130 * pf, v: 200, i: 20, p: 150, pkg: "TO-247", use: "power output" },
    "IRFP250": { pol: 1, vto: 3.9, kp: 10, lambda: 0.003, cgs: 2550 * pf, cgd: 250 * pf, v: 200, i: 30, p: 190, pkg: "TO-247", use: "power output, high current" },
    "IRFP460": { pol: 1, vto: 3.6, kp: 12, lambda: 0.002, cgs: 3850 * pf, cgd: 350 * pf, v: 500, i: 20, p: 280, pkg: "TO-247", use: "HV follower, regulator, SE output" },
    "2SK1058": { pol: 1, vto: 0.05, kp: 0.32, lambda: 0.01, cgs: 590 * pf, cgd: 10 * pf, v: 160, i: 7, p: 100, pkg: "TO-3P", use: "lateral power output (Hitachi)" },
    "ECX10N20": { pol: 1, vto: 0.05, kp: 0.32, lambda: 0.01, cgs: 500 * pf, cgd: 10 * pf, v: 200, i: 8, p: 125, pkg: "TO-247", use: "lateral power output (Exicon)" },
    "IRFP9240": { pol: -1, vto: -3.55, kp: 3.65, lambda: 0.003, cgs: 1120 * pf, cgd: 81 * pf, v: 200, i: 12, p: 150, pkg: "TO-247", use: "power output" },
    "2SJ162": { pol: -1, vto: -0.05, kp: 0.32, lambda: 0.01, cgs: 860 * pf, cgd: 40 * pf, v: 160, i: 7, p: 100, pkg: "TO-3P", use: "lateral power output (Hitachi)" },
    "ECX10P20": { pol: -1, vto: -0.05, kp: 0.32, lambda: 0.01, cgs: 700 * pf, cgd: 10 * pf, v: 200, i: 8, p: 125, pkg: "TO-247", use: "lateral power output (Exicon)" },
    // 3.334.0: fitted to the makers' typical transfer curves (25 °C) within 0.25 V; the square law runs
    // high at large currents for the low-voltage AO3400 / IRLZ44 (their rDS(on) comes out low)
    "IRF530": { pol: 1, vto: 3.67, kp: 2.81, lambda: 0.005, cgs: 610 * pf, cgd: 60 * pf, v: 100, i: 14, p: 88, pkg: "TO-220", use: "power output, switch (Vishay)" },
    "IRF9530": { pol: -1, vto: -2.97, kp: 2.24, lambda: 0.005, cgs: 767 * pf, cgd: 93 * pf, v: 100, i: 12, p: 88, pkg: "TO-220", use: "power output, IRF530 complement (Vishay)" },
    "IRF610": { pol: 1, vto: 3.94, kp: 0.585, lambda: 0.002, cgs: 125 * pf, cgd: 15 * pf, v: 200, i: 3.3, p: 36, pkg: "TO-220", use: "200 V follower, CCS, regulator (Vishay)" },
    "IRF740": { pol: 1, vto: 3.99, kp: 4.63, lambda: 0.002, cgs: 1280 * pf, cgd: 120 * pf, v: 400, i: 10, p: 125, pkg: "TO-220", use: "400 V regulator, SE output, follower (Vishay)" },
    "IRF830": { pol: 1, vto: 4.04, kp: 2.11, lambda: 0.002, cgs: 542 * pf, cgd: 68 * pf, v: 500, i: 4.5, p: 74, pkg: "TO-220", use: "500 V regulator, mu-follower, CCS (Vishay)" },
    "IRFBC40": { pol: 1, vto: 3.92, kp: 5, lambda: 0.002, cgs: 1270 * pf, cgd: 30 * pf, v: 600, i: 6.2, p: 125, pkg: "TO-220", use: "600 V regulator, follower (Vishay)" },
    "IRFBE30": { pol: 1, vto: 4.16, kp: 2.56, lambda: 0.002, cgs: 1110 * pf, cgd: 190 * pf, v: 800, i: 4.1, p: 125, pkg: "TO-220", use: "800 V regulator, follower (Vishay)" },
    "IRFZ44": { pol: 1, vto: 3.1, kp: 10.4, lambda: 0.005, cgs: 1730 * pf, cgd: 170 * pf, v: 60, i: 50, p: 150, pkg: "TO-220", use: "low-voltage switch, heater regulator (Vishay)" },
    "IRLZ44": { pol: 1, vto: 1.85, kp: 28.7, lambda: 0.005, cgs: 3100 * pf, cgd: 200 * pf, v: 60, i: 50, p: 150, pkg: "TO-220", use: "logic-level switch, 5 V gate drive (Vishay)" },
    "IRFP140": { pol: 1, vto: 3.12, kp: 5.85, lambda: 0.005, cgs: 1590 * pf, cgd: 110 * pf, v: 100, i: 31, p: 180, pkg: "TO-247", use: "power output (Vishay)" },
    "IRFP9140": { pol: -1, vto: -2.98, kp: 3.91, lambda: 0.005, cgs: 1260 * pf, cgd: 140 * pf, v: 100, i: 21, p: 180, pkg: "TO-247", use: "power output, IRFP140 complement (Vishay)" },
    "STP5NK100Z": { pol: 1, vto: 4.77, kp: 6.1, lambda: 0.002, cgs: 1132.7 * pf, cgd: 21.3 * pf, v: 1000, i: 3.5, p: 125, pkg: "TO-220", use: "1000 V regulator, CCS, follower (ST)" },
    "STF3N80K5": { pol: 1, vto: 5.11, kp: 0.455, lambda: 0.002, cgs: 129.4 * pf, cgd: 0.6 * pf, v: 800, i: 2.5, p: 20, pkg: "TO-220F", use: "800 V, very low Crss: mu-follower, CCS (ST)" },
    "AO3400": { pol: 1, vto: 1.4, kp: 86.8, lambda: 0.005, cgs: 580 * pf, cgd: 50 * pf, v: 30, i: 5.8, p: 1.4, pkg: "SOT-23", use: "logic-level switch, SMD (Alpha & Omega)" },
    "BSS138": { pol: 1, vto: 1.46, kp: 0.979, lambda: 0.005, cgs: 21 * pf, cgd: 6 * pf, v: 50, i: 0.22, p: 0.36, pkg: "SOT-23", use: "logic-level small switch, level shifter, SMD (onsemi)" },
    "C2M0280120D": { pol: 1, vto: 5.12, kp: 0.411, lambda: 0.002, cgs: 263 * pf, cgd: 4 * pf, v: 1200, i: 10, p: 69.4, pkg: "TO-247", use: "SiC 1200 V, HV regulator / follower (Wolfspeed)" },
    "2SK3878": { pol: 1, vto: 3.88, kp: 6.91, lambda: 0.002, cgs: 2155 * pf, cgd: 45 * pf, v: 900, i: 9, p: 150, pkg: "TO-3P", use: "900 V regulator, follower (Toshiba)" },
    // USSR (rudatasheet.ru tables): КП707В1 takes the curve of its listed analogue IRFBE30, the others the
    // middle of the threshold range and a gain that meets the table's S; Ciss, Crss the tables' maxima
    "KP501A": { pol: 1, vto: 2, kp: 0.1, lambda: 0.002, cgs: 9 * pf, cgd: 1 * pf, v: 240, i: 0.18, p: 0.5, pkg: "TO-92", use: "КП501А (USSR), 240 V small switch, KT-26 (ZVN2120)" },
    "KP505A": { pol: 1, vto: 1.4, kp: 0.5, lambda: 0.005, cgs: 250 * pf, cgd: 30 * pf, v: 50, i: 1.4, p: 1, pkg: "TO-92", use: "КП505А (USSR), logic-level switch, KT-26 (BSS295; capacitances estimated)" },
    "KP707V1": { pol: 1, vto: 4.16, kp: 2.56, lambda: 0.002, cgs: 2505 * pf, cgd: 95 * pf, v: 800, i: 3, p: 55, pkg: "TO-220", use: "КП707В1 (USSR), 800 V regulator, follower (IRFBE30)" },
    "KP809A1": { pol: 1, vto: 3.25, kp: 3, lambda: 0.002, cgs: 2780 * pf, cgd: 220 * pf, v: 400, i: 9.6, p: 50, pkg: "TO-3P", use: "КП809А1 (USSR), 400 V power, TO-218 (BUZ323)" },
    // 3.341.0 (from the Toshiba / Renesas / Semelab / onsemi / IXYS figures Andrey sent): kp from the typical gfs at its
    // current, vto from the middle of the threshold range (Toshiba: Y grade, VGS at 1 mA); the laterals vto 0 (VGS(off)
    // is at 100 mA); depletion IXTP…D2 IDSS from gfs at IDSS. Ciss − Crss and Crss
    "2SK2013": { pol: 1, vto: 2.05, kp: 0.817, lambda: 0.003, cgs: 165 * pf, cgd: 45 * pf, v: 180, i: 1, p: 25, pkg: "TO-220F", use: "high voltage class A driver / VAS, Y grade (Toshiba), 2SJ313 pair" },
    "2SK1530": { pol: 1, vto: 2.08, kp: 4.17, lambda: 0.003, cgs: 800 * pf, cgd: 100 * pf, v: 200, i: 12, p: 150, pkg: "TO-3P", use: "vertical audio power output, Y grade (Toshiba), 2SJ201 pair" },
    "2SJ201": { pol: -1, vto: -2.08, kp: 4.17, lambda: 0.003, cgs: 1270 * pf, cgd: 230 * pf, v: 200, i: 12, p: 150, pkg: "TO-3P", use: "vertical audio power output, Y grade (Toshiba), 2SK1530 pair" },
    "2SK2221": { pol: 1, vto: 0, kp: 0.26, lambda: 0.01, cgs: 585 * pf, cgd: 15 * pf, v: 200, i: 8, p: 100, pkg: "TO-3P", use: "lateral power output (Renesas), gate protection diodes, 2SJ352 pair" },
    "2SJ352": { pol: -1, vto: 0, kp: 0.26, lambda: 0.01, cgs: 780 * pf, cgd: 20 * pf, v: 200, i: 8, p: 100, pkg: "TO-3P", use: "lateral power output (Renesas), gate protection diodes, 2SK2221 pair" },
    "BUZ900": { pol: 1, vto: 0, kp: 0.167, lambda: 0.01, cgs: 585 * pf, cgd: 15 * pf, v: 160, i: 8, p: 125, pkg: "TO-3", use: "lateral power output, TO-3 (Semelab), BUZ905 pair" },
    "BUZ905": { pol: -1, vto: 0, kp: 0.167, lambda: 0.01, cgs: 880 * pf, cgd: 20 * pf, v: 160, i: 8, p: 125, pkg: "TO-3", use: "lateral power output, TO-3 (Semelab), BUZ900 pair" },
    "FQP30N06": { pol: 1, vto: 3, kp: 7, lambda: 0.005, cgs: 725 * pf, cgd: 75 * pf, v: 60, i: 30, p: 79, pkg: "TO-220", use: "planar DMOS, low-voltage class A (onsemi), FQP27P06 pair" },
    "FQP27P06": { pol: -1, vto: -3, kp: 4.48, lambda: 0.005, cgs: 955 * pf, cgd: 145 * pf, v: 60, i: 27, p: 120, pkg: "TO-220", use: "planar DMOS, low-voltage class A (onsemi), FQP30N06 pair" },
    "FQA28N15": { pol: 1, vto: 3, kp: 17.3, lambda: 0.003, cgs: 1560 * pf, cgd: 90 * pf, v: 150, i: 28, p: 200, pkg: "TO-3P", use: "planar DMOS, high-power class A (onsemi), FQA36P15 pair" },
    "FQA36P15": { pol: -1, vto: -3, kp: 12.25, lambda: 0.003, cgs: 2220 * pf, cgd: 180 * pf, v: 150, i: 36, p: 290, pkg: "TO-3P", use: "planar DMOS, high-power class A (onsemi), FQA28N15 pair" },
    "IXTP16N25L2": { pol: 1, vto: 3.5, kp: 1.69, lambda: 0.003, cgs: 1385 * pf, cgd: 45 * pf, v: 250, i: 16, p: 150, pkg: "TO-220", use: "Linear L2: extended forward-bias SOA for linear amps (IXYS)" },
    "IXTP3N50D2": { pol: 1, vto: -3, kp: 0.8, lambda: 0.002, cgs: 802 * pf, cgd: 18 * pf, v: 500, i: 3, p: 100, pkg: "TO-220", use: "depletion, 500 V: HV active load, CCS, cascode (IDSS ≥ 3 A, IXYS)" },
    "IXTP08N50D2": { pol: 1, vto: -3, kp: 0.25, lambda: 0.002, cgs: 252 * pf, cgd: 8 * pf, v: 500, i: 0.8, p: 30, pkg: "TO-220", use: "depletion, 500 V: HV CCS, cascode (IDSS ≥ 0.8 A, IXYS)" }
  };
  // zener: breakdown bv (V) at the test current izt (A), dynamic resistance zzt (Ω), power p (W):
  // the 1 W 1N47xxA series and some 5 W 1N53xxB
  const ZENERS = {
    "1N4728A": { bv: 3.3, izt: 0.076, zzt: 10, p: 1 }, "1N4729A": { bv: 3.6, izt: 0.069, zzt: 10, p: 1 }, "1N4730A": { bv: 3.9, izt: 0.064, zzt: 9, p: 1 }, "1N4731A": { bv: 4.3, izt: 0.058, zzt: 9, p: 1 },
    "1N4732A": { bv: 4.7, izt: 0.053, zzt: 8, p: 1 }, "1N4733A": { bv: 5.1, izt: 0.049, zzt: 7, p: 1 }, "1N4734A": { bv: 5.6, izt: 0.045, zzt: 5, p: 1 }, "1N4735A": { bv: 6.2, izt: 0.041, zzt: 2, p: 1 },
    "1N4736A": { bv: 6.8, izt: 0.037, zzt: 3.5, p: 1 }, "1N4737A": { bv: 7.5, izt: 0.034, zzt: 4, p: 1 }, "1N4738A": { bv: 8.2, izt: 0.031, zzt: 4.5, p: 1 }, "1N4739A": { bv: 9.1, izt: 0.028, zzt: 5, p: 1 },
    "1N4740A": { bv: 10, izt: 0.025, zzt: 7, p: 1 }, "1N4741A": { bv: 11, izt: 0.023, zzt: 8, p: 1 }, "1N4742A": { bv: 12, izt: 0.021, zzt: 9, p: 1 }, "1N4743A": { bv: 13, izt: 0.019, zzt: 10, p: 1 },
    "1N4744A": { bv: 15, izt: 0.017, zzt: 14, p: 1 }, "1N4745A": { bv: 16, izt: 0.0155, zzt: 16, p: 1 }, "1N4746A": { bv: 18, izt: 0.014, zzt: 20, p: 1 }, "1N4747A": { bv: 20, izt: 0.0125, zzt: 22, p: 1 },
    "1N4748A": { bv: 22, izt: 0.0115, zzt: 23, p: 1 }, "1N4749A": { bv: 24, izt: 0.0105, zzt: 25, p: 1 }, "1N4750A": { bv: 27, izt: 0.0095, zzt: 35, p: 1 }, "1N4751A": { bv: 30, izt: 0.0085, zzt: 40, p: 1 },
    "1N4752A": { bv: 33, izt: 0.0075, zzt: 45, p: 1 }, "1N4753A": { bv: 36, izt: 0.007, zzt: 50, p: 1 }, "1N4754A": { bv: 39, izt: 0.0065, zzt: 60, p: 1 }, "1N4755A": { bv: 43, izt: 0.006, zzt: 70, p: 1 },
    "1N4756A": { bv: 47, izt: 0.0055, zzt: 80, p: 1 }, "1N4757A": { bv: 51, izt: 0.005, zzt: 95, p: 1 }, "1N4758A": { bv: 56, izt: 0.0045, zzt: 110, p: 1 }, "1N4759A": { bv: 62, izt: 0.004, zzt: 125, p: 1 },
    "1N4760A": { bv: 68, izt: 0.0037, zzt: 150, p: 1 }, "1N4761A": { bv: 75, izt: 0.0033, zzt: 175, p: 1 }, "1N4762A": { bv: 82, izt: 0.003, zzt: 200, p: 1 }, "1N4763A": { bv: 91, izt: 0.0028, zzt: 250, p: 1 },
    "1N4764A": { bv: 100, izt: 0.0025, zzt: 350, p: 1 },
    "1N5349B": { bv: 12, izt: 0.1, zzt: 2.5, p: 5 }, "1N5352B": { bv: 15, izt: 0.075, zzt: 2.5, p: 5 }, "1N5359B": { bv: 24, izt: 0.05, zzt: 3.5, p: 5 }, "1N5363B": { bv: 30, izt: 0.04, zzt: 8, p: 5 },
    "1N5378B": { bv: 100, izt: 0.012, zzt: 90, p: 5 }, "1N5388B": { bv: 200, izt: 0.005, zzt: 480, p: 5 },
    // 3.331.0: the 0.5 W BZX55C (Vishay) and 1N52xxB (onsemi) series and the 1.3 W BZX85C (Vishay): nominal voltage,
    // test current and dynamic resistance from the makers' tables; Vishay SMBJ 600 W TVS in SMB (VBR the middle of
    // its range at IT, the slope (VC − VBR)/IPP)
    "BZX55C2V4": { bv: 2.4, izt: 0.005, zzt: 85, p: 0.5 }, "BZX55C2V7": { bv: 2.7, izt: 0.005, zzt: 85, p: 0.5 }, "BZX55C3V0": { bv: 3, izt: 0.005, zzt: 85, p: 0.5 }, "BZX55C3V3": { bv: 3.3, izt: 0.005, zzt: 85, p: 0.5 },
    "BZX55C3V6": { bv: 3.6, izt: 0.005, zzt: 85, p: 0.5 }, "BZX55C3V9": { bv: 3.9, izt: 0.005, zzt: 85, p: 0.5 }, "BZX55C4V3": { bv: 4.3, izt: 0.005, zzt: 75, p: 0.5 }, "BZX55C4V7": { bv: 4.7, izt: 0.005, zzt: 60, p: 0.5 },
    "BZX55C5V1": { bv: 5.1, izt: 0.005, zzt: 35, p: 0.5 }, "BZX55C5V6": { bv: 5.6, izt: 0.005, zzt: 25, p: 0.5 }, "BZX55C6V2": { bv: 6.2, izt: 0.005, zzt: 10, p: 0.5 }, "BZX55C6V8": { bv: 6.8, izt: 0.005, zzt: 8, p: 0.5 },
    "BZX55C7V5": { bv: 7.5, izt: 0.005, zzt: 7, p: 0.5 }, "BZX55C8V2": { bv: 8.2, izt: 0.005, zzt: 7, p: 0.5 }, "BZX55C9V1": { bv: 9.1, izt: 0.005, zzt: 10, p: 0.5 }, "BZX55C10": { bv: 10, izt: 0.005, zzt: 15, p: 0.5 },
    "BZX55C11": { bv: 11, izt: 0.005, zzt: 20, p: 0.5 }, "BZX55C12": { bv: 12, izt: 0.005, zzt: 20, p: 0.5 }, "BZX55C13": { bv: 13, izt: 0.005, zzt: 26, p: 0.5 }, "BZX55C15": { bv: 15, izt: 0.005, zzt: 30, p: 0.5 },
    "BZX55C16": { bv: 16, izt: 0.005, zzt: 40, p: 0.5 }, "BZX55C18": { bv: 18, izt: 0.005, zzt: 50, p: 0.5 }, "BZX55C20": { bv: 20, izt: 0.005, zzt: 55, p: 0.5 }, "BZX55C22": { bv: 22, izt: 0.005, zzt: 55, p: 0.5 },
    "BZX55C24": { bv: 24, izt: 0.005, zzt: 80, p: 0.5 }, "BZX55C27": { bv: 27, izt: 0.005, zzt: 80, p: 0.5 }, "BZX55C30": { bv: 30, izt: 0.005, zzt: 80, p: 0.5 }, "BZX55C33": { bv: 33, izt: 0.005, zzt: 80, p: 0.5 },
    "BZX55C36": { bv: 36, izt: 0.005, zzt: 80, p: 0.5 }, "BZX55C39": { bv: 39, izt: 0.0025, zzt: 90, p: 0.5 }, "BZX55C43": { bv: 43, izt: 0.0025, zzt: 90, p: 0.5 }, "BZX55C47": { bv: 47, izt: 0.0025, zzt: 110, p: 0.5 },
    "BZX55C51": { bv: 51, izt: 0.0025, zzt: 125, p: 0.5 }, "BZX55C56": { bv: 56, izt: 0.0025, zzt: 135, p: 0.5 }, "BZX55C62": { bv: 62, izt: 0.0025, zzt: 150, p: 0.5 }, "BZX55C68": { bv: 68, izt: 0.0025, zzt: 200, p: 0.5 },
    "BZX55C75": { bv: 75, izt: 0.0025, zzt: 250, p: 0.5 }, "BZX85C3V3": { bv: 3.3, izt: 0.08, zzt: 20, p: 1.3 }, "BZX85C3V6": { bv: 3.6, izt: 0.06, zzt: 20, p: 1.3 }, "BZX85C3V9": { bv: 3.9, izt: 0.06, zzt: 15, p: 1.3 },
    "BZX85C4V3": { bv: 4.3, izt: 0.05, zzt: 13, p: 1.3 }, "BZX85C4V7": { bv: 4.7, izt: 0.045, zzt: 13, p: 1.3 }, "BZX85C5V1": { bv: 5.1, izt: 0.045, zzt: 10, p: 1.3 }, "BZX85C5V6": { bv: 5.6, izt: 0.045, zzt: 7, p: 1.3 },
    "BZX85C6V2": { bv: 6.2, izt: 0.035, zzt: 4, p: 1.3 }, "BZX85C6V8": { bv: 6.8, izt: 0.035, zzt: 3.5, p: 1.3 }, "BZX85C7V5": { bv: 7.5, izt: 0.035, zzt: 3, p: 1.3 }, "BZX85C8V2": { bv: 8.2, izt: 0.025, zzt: 5, p: 1.3 },
    "BZX85C9V1": { bv: 9.1, izt: 0.025, zzt: 5, p: 1.3 }, "BZX85C10": { bv: 10, izt: 0.025, zzt: 7, p: 1.3 }, "BZX85C11": { bv: 11, izt: 0.02, zzt: 8, p: 1.3 }, "BZX85C12": { bv: 12, izt: 0.02, zzt: 9, p: 1.3 },
    "BZX85C13": { bv: 13, izt: 0.02, zzt: 10, p: 1.3 }, "BZX85C15": { bv: 15, izt: 0.015, zzt: 15, p: 1.3 }, "BZX85C16": { bv: 16, izt: 0.015, zzt: 15, p: 1.3 }, "BZX85C18": { bv: 18, izt: 0.015, zzt: 20, p: 1.3 },
    "BZX85C20": { bv: 20, izt: 0.01, zzt: 24, p: 1.3 }, "BZX85C22": { bv: 22, izt: 0.01, zzt: 25, p: 1.3 }, "BZX85C24": { bv: 24, izt: 0.01, zzt: 25, p: 1.3 }, "BZX85C27": { bv: 27, izt: 0.008, zzt: 30, p: 1.3 },
    "BZX85C30": { bv: 30, izt: 0.008, zzt: 30, p: 1.3 }, "BZX85C33": { bv: 33, izt: 0.008, zzt: 35, p: 1.3 }, "BZX85C36": { bv: 36, izt: 0.008, zzt: 40, p: 1.3 }, "BZX85C39": { bv: 39, izt: 0.006, zzt: 50, p: 1.3 },
    "BZX85C43": { bv: 43, izt: 0.006, zzt: 50, p: 1.3 }, "BZX85C47": { bv: 47, izt: 0.004, zzt: 90, p: 1.3 }, "BZX85C51": { bv: 51, izt: 0.004, zzt: 115, p: 1.3 }, "BZX85C56": { bv: 56, izt: 0.004, zzt: 120, p: 1.3 },
    "BZX85C62": { bv: 62, izt: 0.004, zzt: 125, p: 1.3 }, "BZX85C68": { bv: 68, izt: 0.004, zzt: 130, p: 1.3 }, "BZX85C75": { bv: 75, izt: 0.004, zzt: 135, p: 1.3 }, "1N5221B": { bv: 2.4, izt: 0.02, zzt: 30, p: 0.5 },
    "1N5222B": { bv: 2.5, izt: 0.02, zzt: 30, p: 0.5 }, "1N5223B": { bv: 2.7, izt: 0.02, zzt: 30, p: 0.5 }, "1N5225B": { bv: 3, izt: 0.02, zzt: 29, p: 0.5 }, "1N5226B": { bv: 3.3, izt: 0.02, zzt: 28, p: 0.5 },
    "1N5227B": { bv: 3.6, izt: 0.02, zzt: 24, p: 0.5 }, "1N5228B": { bv: 3.9, izt: 0.02, zzt: 23, p: 0.5 }, "1N5229B": { bv: 4.3, izt: 0.02, zzt: 22, p: 0.5 }, "1N5230B": { bv: 4.7, izt: 0.02, zzt: 19, p: 0.5 },
    "1N5231B": { bv: 5.1, izt: 0.02, zzt: 17, p: 0.5 }, "1N5232B": { bv: 5.6, izt: 0.02, zzt: 11, p: 0.5 }, "1N5233B": { bv: 6, izt: 0.02, zzt: 7, p: 0.5 }, "1N5234B": { bv: 6.2, izt: 0.02, zzt: 7, p: 0.5 },
    "1N5235B": { bv: 6.8, izt: 0.02, zzt: 5, p: 0.5 }, "1N5236B": { bv: 7.5, izt: 0.02, zzt: 6, p: 0.5 }, "1N5237B": { bv: 8.2, izt: 0.02, zzt: 8, p: 0.5 }, "1N5238B": { bv: 8.7, izt: 0.02, zzt: 8, p: 0.5 },
    "1N5239B": { bv: 9.1, izt: 0.02, zzt: 10, p: 0.5 }, "1N5240B": { bv: 10, izt: 0.02, zzt: 17, p: 0.5 }, "1N5241B": { bv: 11, izt: 0.02, zzt: 22, p: 0.5 }, "1N5242B": { bv: 12, izt: 0.02, zzt: 30, p: 0.5 },
    "1N5243B": { bv: 13, izt: 0.0095, zzt: 13, p: 0.5 }, "1N5244B": { bv: 14, izt: 0.009, zzt: 15, p: 0.5 }, "1N5245B": { bv: 15, izt: 0.0085, zzt: 16, p: 0.5 }, "1N5246B": { bv: 16, izt: 0.0078, zzt: 17, p: 0.5 },
    "1N5247B": { bv: 17, izt: 0.0074, zzt: 19, p: 0.5 }, "1N5248B": { bv: 18, izt: 0.007, zzt: 21, p: 0.5 }, "1N5249B": { bv: 19, izt: 0.0066, zzt: 23, p: 0.5 }, "1N5250B": { bv: 20, izt: 0.0062, zzt: 25, p: 0.5 },
    "1N5251B": { bv: 22, izt: 0.0056, zzt: 29, p: 0.5 }, "1N5252B": { bv: 24, izt: 0.0052, zzt: 33, p: 0.5 },
    // 3.341.0: BZX79-C (500 mW, ±5 %), the BZX55's test currents and slopes (2 mA above 24 V)
    "BZX79C2V4": { bv: 2.4, izt: 0.005, zzt: 85, p: 0.5 }, "BZX79C2V7": { bv: 2.7, izt: 0.005, zzt: 85, p: 0.5 }, "BZX79C3V0": { bv: 3, izt: 0.005, zzt: 85, p: 0.5 }, "BZX79C3V3": { bv: 3.3, izt: 0.005, zzt: 85, p: 0.5 },
    "BZX79C3V6": { bv: 3.6, izt: 0.005, zzt: 85, p: 0.5 }, "BZX79C3V9": { bv: 3.9, izt: 0.005, zzt: 85, p: 0.5 }, "BZX79C4V3": { bv: 4.3, izt: 0.005, zzt: 75, p: 0.5 }, "BZX79C4V7": { bv: 4.7, izt: 0.005, zzt: 60, p: 0.5 },
    "BZX79C5V1": { bv: 5.1, izt: 0.005, zzt: 35, p: 0.5 }, "BZX79C5V6": { bv: 5.6, izt: 0.005, zzt: 25, p: 0.5 }, "BZX79C6V2": { bv: 6.2, izt: 0.005, zzt: 10, p: 0.5 }, "BZX79C6V8": { bv: 6.8, izt: 0.005, zzt: 8, p: 0.5 },
    "BZX79C7V5": { bv: 7.5, izt: 0.005, zzt: 7, p: 0.5 }, "BZX79C8V2": { bv: 8.2, izt: 0.005, zzt: 7, p: 0.5 }, "BZX79C9V1": { bv: 9.1, izt: 0.005, zzt: 10, p: 0.5 }, "BZX79C10": { bv: 10, izt: 0.005, zzt: 15, p: 0.5 },
    "BZX79C11": { bv: 11, izt: 0.005, zzt: 20, p: 0.5 }, "BZX79C12": { bv: 12, izt: 0.005, zzt: 20, p: 0.5 }, "BZX79C13": { bv: 13, izt: 0.005, zzt: 26, p: 0.5 }, "BZX79C15": { bv: 15, izt: 0.005, zzt: 30, p: 0.5 },
    "BZX79C16": { bv: 16, izt: 0.005, zzt: 40, p: 0.5 }, "BZX79C18": { bv: 18, izt: 0.005, zzt: 50, p: 0.5 }, "BZX79C20": { bv: 20, izt: 0.005, zzt: 55, p: 0.5 }, "BZX79C22": { bv: 22, izt: 0.005, zzt: 55, p: 0.5 },
    "BZX79C24": { bv: 24, izt: 0.005, zzt: 80, p: 0.5 }, "BZX79C27": { bv: 27, izt: 0.002, zzt: 80, p: 0.5 }, "BZX79C30": { bv: 30, izt: 0.002, zzt: 80, p: 0.5 }, "BZX79C33": { bv: 33, izt: 0.002, zzt: 80, p: 0.5 },
    "BZX79C36": { bv: 36, izt: 0.002, zzt: 80, p: 0.5 }, "BZX79C39": { bv: 39, izt: 0.002, zzt: 90, p: 0.5 }, "BZX79C43": { bv: 43, izt: 0.002, zzt: 90, p: 0.5 }, "BZX79C47": { bv: 47, izt: 0.002, zzt: 110, p: 0.5 },
    "BZX79C51": { bv: 51, izt: 0.002, zzt: 125, p: 0.5 }, "BZX79C56": { bv: 56, izt: 0.002, zzt: 135, p: 0.5 }, "BZX79C62": { bv: 62, izt: 0.002, zzt: 150, p: 0.5 }, "BZX79C68": { bv: 68, izt: 0.002, zzt: 200, p: 0.5 },
    "BZX79C75": { bv: 75, izt: 0.002, zzt: 250, p: 0.5 },
    "SMBJ5.0A": { bv: 6.735, izt: 0.01, zzt: 0.0378, p: 5, tvs: 1, vwm: 5, vc: 9.2, ipp: 65.2, ppk: 600, pkg: "SMB" }, "SMBJ12A": { bv: 14, izt: 0.001, zzt: 0.1954, p: 5, tvs: 1, vwm: 12, vc: 19.9, ipp: 30.2, ppk: 600, pkg: "SMB" },
    "SMBJ15A": { bv: 17.6, izt: 0.001, zzt: 0.2764, p: 5, tvs: 1, vwm: 15, vc: 24.4, ipp: 24.6, ppk: 600, pkg: "SMB" }, "SMBJ18A": { bv: 21.05, izt: 0.001, zzt: 0.3976, p: 5, tvs: 1, vwm: 18, vc: 29.2, ipp: 20.5, ppk: 600, pkg: "SMB" },
    "SMBJ24A": { bv: 28.1, izt: 0.001, zzt: 0.7013, p: 5, tvs: 1, vwm: 24, vc: 38.9, ipp: 15.4, ppk: 600, pkg: "SMB" }, "SMBJ33A": { bv: 38.65, izt: 0.001, zzt: 1.2965, p: 5, tvs: 1, vwm: 33, vc: 53.3, ipp: 11.3, ppk: 600, pkg: "SMB" },
    "SMBJ48A": { bv: 56.1, izt: 0.001, zzt: 2.7308, p: 5, tvs: 1, vwm: 48, vc: 77.4, ipp: 7.8, ppk: 600, pkg: "SMB" }, "SMBJ58A": { bv: 67.8, izt: 0.001, zzt: 4.0312, p: 5, tvs: 1, vwm: 58, vc: 93.6, ipp: 6.4, ppk: 600, pkg: "SMB" },
    "SMBJ100A": { bv: 117, izt: 0.001, zzt: 12.1622, p: 5, tvs: 1, vwm: 100, vc: 162, ipp: 3.7, ppk: 600, pkg: "SMB" }, "SMBJ150A": { bv: 176, izt: 0.001, zzt: 26.8, p: 5, tvs: 1, vwm: 150, vc: 243, ipp: 2.5, ppk: 600, pkg: "SMB" },
    "SMBJ188A": { bv: 220, izt: 0.001, zzt: 54, p: 5, tvs: 1, vwm: 188, vc: 328, ipp: 2, ppk: 600, pkg: "SMB" },
    // TVS diodes (Vishay P6KE / 1.5KE, unidirectional "A" types): bv the middle of the VBR range at
    // the test current IT, zzt the clamp's slope (VC at IPPM − VBR) / IPPM, p the steady 5 / 6.5 W
    // (lead at 75 °C); vwm the stand-off voltage, vc the clamp at ipp (10/1000 µs), ppk the peak pulse power
    "P6KE6.8A": { bv: 6.8, izt: 0.01, zzt: 0.065, p: 5, tvs: 1, vwm: 5.8, vc: 10.5, ipp: 57.1, ppk: 600 }, "P6KE10A": { bv: 10, izt: 0.001, zzt: 0.11, p: 5, tvs: 1, vwm: 8.55, vc: 14.5, ipp: 41.4, ppk: 600 },
    "P6KE15A": { bv: 15.05, izt: 0.001, zzt: 0.22, p: 5, tvs: 1, vwm: 12.8, vc: 21.2, ipp: 28.3, ppk: 600 }, "P6KE18A": { bv: 18, izt: 0.001, zzt: 0.3, p: 5, tvs: 1, vwm: 15.3, vc: 25.2, ipp: 23.8, ppk: 600 },
    "P6KE24A": { bv: 24, izt: 0.001, zzt: 0.51, p: 5, tvs: 1, vwm: 20.5, vc: 33.2, ipp: 18.1, ppk: 600 }, "P6KE33A": { bv: 33.05, izt: 0.001, zzt: 0.97, p: 5, tvs: 1, vwm: 28.2, vc: 45.7, ipp: 13.1, ppk: 600 },
    "P6KE47A": { bv: 47.05, izt: 0.001, zzt: 1.91, p: 5, tvs: 1, vwm: 40.2, vc: 64.8, ipp: 9.3, ppk: 600 }, "P6KE100A": { bv: 100, izt: 0.001, zzt: 8.4, p: 5, tvs: 1, vwm: 85.5, vc: 137, ipp: 4.4, ppk: 600 },
    "P6KE200A": { bv: 200, izt: 0.001, zzt: 33.6, p: 5, tvs: 1, vwm: 171, vc: 274, ipp: 2.2, ppk: 600 }, "P6KE400A": { bv: 400, izt: 0.001, zzt: 134, p: 5, tvs: 1, vwm: 342, vc: 548, ipp: 1.1, ppk: 600 },
    "1.5KE15A": { bv: 15.05, izt: 0.001, zzt: 0.087, p: 6.5, tvs: 1, vwm: 12.8, vc: 21.2, ipp: 70.8, ppk: 1500 }, "1.5KE33A": { bv: 33.05, izt: 0.001, zzt: 0.39, p: 6.5, tvs: 1, vwm: 28.2, vc: 45.7, ipp: 32.8, ppk: 1500 },
    "1.5KE47A": { bv: 47.05, izt: 0.001, zzt: 0.77, p: 6.5, tvs: 1, vwm: 40.2, vc: 64.8, ipp: 23.1, ppk: 1500 }, "1.5KE100A": { bv: 100, izt: 0.001, zzt: 3.4, p: 6.5, tvs: 1, vwm: 85.5, vc: 137, ipp: 10.9, ppk: 1500 },
    "1.5KE200A": { bv: 200, izt: 0.001, zzt: 13.5, p: 6.5, tvs: 1, vwm: 171, vc: 274, ipp: 5.5, ppk: 1500 }, "1.5KE400A": { bv: 400, izt: 0.001, zzt: 54.8, p: 6.5, tvs: 1, vwm: 342, vc: 548, ipp: 2.7, ppk: 1500 },
    // 3.341.0: 5KP (5 kW, 10/1000 µs, P600), the same VBR and clamp as the SMBJ of its stand-off; IPP = 5000 W / VC
    "5KP5.0A": { bv: 6.735, izt: 0.01, zzt: 0.00454, p: 8, tvs: 1, vwm: 5, vc: 9.2, ipp: 543.5, ppk: 5000, pkg: "R-6" }, "5KP12A": { bv: 14, izt: 0.001, zzt: 0.02348, p: 8, tvs: 1, vwm: 12, vc: 19.9, ipp: 251.3, ppk: 5000, pkg: "R-6" },
    "5KP15A": { bv: 17.6, izt: 0.001, zzt: 0.03319, p: 8, tvs: 1, vwm: 15, vc: 24.4, ipp: 204.9, ppk: 5000, pkg: "R-6" }, "5KP18A": { bv: 21.05, izt: 0.001, zzt: 0.04761, p: 8, tvs: 1, vwm: 18, vc: 29.2, ipp: 171.2, ppk: 5000, pkg: "R-6" },
    "5KP24A": { bv: 28.1, izt: 0.001, zzt: 0.08405, p: 8, tvs: 1, vwm: 24, vc: 38.9, ipp: 128.5, ppk: 5000, pkg: "R-6" }, "5KP33A": { bv: 38.65, izt: 0.001, zzt: 0.15618, p: 8, tvs: 1, vwm: 33, vc: 53.3, ipp: 93.8, ppk: 5000, pkg: "R-6" },
    "5KP48A": { bv: 56.1, izt: 0.001, zzt: 0.32972, p: 8, tvs: 1, vwm: 48, vc: 77.4, ipp: 64.6, ppk: 5000, pkg: "R-6" }, "5KP58A": { bv: 67.8, izt: 0.001, zzt: 0.48315, p: 8, tvs: 1, vwm: 58, vc: 93.6, ipp: 53.4, ppk: 5000, pkg: "R-6" },
    "5KP100A": { bv: 117, izt: 0.001, zzt: 1.45631, p: 8, tvs: 1, vwm: 100, vc: 162, ipp: 30.9, ppk: 5000, pkg: "R-6" }, "5KP150A": { bv: 176, izt: 0.001, zzt: 3.25243, p: 8, tvs: 1, vwm: 150, vc: 243, ipp: 20.6, ppk: 5000, pkg: "R-6" },
    "5KP188A": { bv: 220, izt: 0.001, zzt: 7.10526, p: 8, tvs: 1, vwm: 188, vc: 328, ipp: 15.2, ppk: 5000, pkg: "R-6" }
  };
  // rectifier and signal diodes: saturation current is (A) and emission coefficient n fitted to the
  // datasheet's forward voltage, series resistance rs (Ω), transit time tt (s: the stored charge
  // tt·I that gives the reverse recovery; tt = trr / 0.45, so the datasheet's trr test, 0.5 A
  // forward, 1 A reverse, to 0.25 A, measures its trr; a 1N4148 from 10 mA to 10 mA, tt = trr / ln 2;
  // Schottky and SiC diodes store none), junction capacitance cj (F, at a few volts reverse),
  // the ratings v (VRRM) and i (average forward current, A), the package and the kind
  const DIODES = {
    "1N4001": { kind: "rectifier", is: 7e-9, n: 1.8, rs: 0.05, tt: 4.3e-6, cj: 15e-12, v: 50, i: 1, pkg: "DO-41", use: "1 A rectifier, 50 V" },
    "1N4004": { kind: "rectifier", is: 7e-9, n: 1.8, rs: 0.05, tt: 4.3e-6, cj: 15e-12, v: 400, i: 1, pkg: "DO-41", use: "1 A rectifier, 400 V" },
    "1N4007": { kind: "rectifier", is: 7e-9, n: 1.8, rs: 0.05, tt: 4.3e-6, cj: 15e-12, v: 1000, i: 1, pkg: "DO-41", use: "1 A rectifier, 1000 V" },
    "1N5404": { kind: "rectifier", is: 2.5e-8, n: 1.8, rs: 0.02, tt: 4.3e-6, cj: 30e-12, v: 400, i: 3, pkg: "DO-201AD", use: "3 A rectifier, 400 V" },
    "1N5408": { kind: "rectifier", is: 2.5e-8, n: 1.8, rs: 0.02, tt: 4.3e-6, cj: 30e-12, v: 1000, i: 3, pkg: "DO-201AD", use: "3 A rectifier, 1000 V" },
    "UF4007": { kind: "fast", is: 1.3e-8, n: 2.2, rs: 0.24, tt: 1.67e-7, cj: 17e-12, v: 1000, i: 1, pkg: "DO-41", use: "ultrafast 1 A, 1000 V, 75 ns", trr: 75e-9 },
    "UF5408": { kind: "fast", is: 4.9e-8, n: 2.2, rs: 0.108, tt: 1.67e-7, cj: 36e-12, v: 1000, i: 3, pkg: "DO-201AD", use: "ultrafast 3 A, 1000 V, 75 ns", trr: 75e-9 },
    "MUR160": { kind: "fast", is: 1e-9, n: 1.7, rs: 0.1, tt: 1.11e-7, cj: 10e-12, v: 600, i: 1, pkg: "DO-41", use: "ultrafast 1 A, 600 V, 50 ns", trr: 50e-9 },
    "MUR460": { kind: "fast", is: 4e-9, n: 1.7, rs: 0.04, tt: 1.67e-7, cj: 30e-12, v: 600, i: 4, pkg: "DO-201AD", use: "ultrafast 4 A, 600 V, 75 ns", trr: 75e-9 },
    "HER108": { kind: "fast", is: 1e-8, n: 2, rs: 0.2, tt: 1.67e-7, cj: 10e-12, v: 1000, i: 1, pkg: "DO-41", use: "high-efficiency 1 A, 1000 V, 75 ns", trr: 75e-9 },
    "FR107": { kind: "fast", is: 1e-8, n: 1.85, rs: 0.1, tt: 1.11e-6, cj: 12e-12, v: 1000, i: 1, pkg: "DO-41", use: "fast recovery 1 A, 1000 V, 500 ns", trr: 500e-9 },
    "1N4148": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 5.8e-9, cj: 2e-12, v: 100, i: 0.15, pkg: "DO-35", use: "small signal, 4 ns", trr: 4e-9 },
    "BAT85": { kind: "schottky", is: 7.5e-9, n: 1.05, rs: 2, tt: 0, cj: 10e-12, v: 30, i: 0.2, pkg: "DO-35", use: "small-signal Schottky, 30 V" },
    "1N5817": { kind: "schottky", is: 3e-6, n: 1.1, rs: 0.07, tt: 0, cj: 125e-12, v: 20, i: 1, pkg: "DO-41", use: "Schottky 1 A, 20 V" },
    "1N5819": { kind: "schottky", is: 1.3e-6, n: 1.1, rs: 0.07, tt: 0, cj: 110e-12, v: 40, i: 1, pkg: "DO-41", use: "Schottky 1 A, 40 V" },
    "1N5822": { kind: "schottky", is: 5e-6, n: 1.1, rs: 0.025, tt: 0, cj: 250e-12, v: 40, i: 3, pkg: "DO-201AD", use: "Schottky 3 A, 40 V" },
    "SB1100": { kind: "schottky", is: 3e-8, n: 1.2, rs: 0.1, tt: 0, cj: 80e-12, v: 100, i: 1, pkg: "DO-41", use: "Schottky 1 A, 100 V" },
    "C3D02060A": { kind: "sic", is: 5e-14, n: 1.3, rs: 0.22, tt: 0, cj: 20e-12, v: 600, i: 2, pkg: "TO-220-2", use: "SiC Schottky 2 A, 600 V, no recovery" },
    "C3D04060A": { kind: "sic", is: 1e-13, n: 1.3, rs: 0.12, tt: 0, cj: 35e-12, v: 600, i: 4, pkg: "TO-220-2", use: "SiC Schottky 4 A, 600 V, no recovery" },
    "C4D02120A": { kind: "sic", is: 2e-14, n: 1.3, rs: 0.22, tt: 0, cj: 20e-12, v: 1200, i: 2, pkg: "TO-220-2", use: "SiC Schottky 2 A, 1200 V, no recovery" },
    "HFA08TB60": { kind: "fast", is: 1.2e-10, n: 1.8, rs: 0.03, tt: 4e-8, cj: 10e-12, v: 600, i: 8, pkg: "TO-220-2", use: "HEXFRED hyperfast 8 A, 600 V, 18 ns, soft recovery", trr: 18e-9 },
    "BYV26E": { kind: "fast", is: 1e-9, n: 2.4, rs: 0.3, tt: 1.67e-7, cj: 20e-12, v: 1000, i: 1, pkg: "SOD-57", use: "fast avalanche 1 A, 1000 V, 75 ns", trr: 75e-9 },
    // 3.331.0: more signal, Schottky, fast, SiC and germanium diodes from their datasheets (Soviet types from the
    // handbook tables at rudatasheet.ru); VF fitted to the sheet's maximum at its test current (90 % of it), signal
    // diodes on the 1N4148's curve, germanium point-contact ones through a 0.3 V at 1 mA point
    "1N914": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 5.77e-9, cj: 4e-12, v: 100, i: 0.2, pkg: "DO-35", use: "small signal, 4 ns (the 1N4148's older twin)", trr: 4e-9 },
    "LL4148": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 5.77e-9, cj: 4e-12, v: 100, i: 0.15, pkg: "MINIMELF", use: "small signal, MiniMELF (SOD-80) glass SMD, 4 ns", trr: 4e-9 },
    "BAS16": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 8.66e-9, cj: 2e-12, v: 100, i: 0.2, pkg: "SOT-23", use: "small signal, SOT-23, 6 ns", trr: 6e-9 },
    "MMBD4148": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 5.77e-9, cj: 4e-12, v: 100, i: 0.2, pkg: "SOT-23", use: "small signal, SOT-23, 4 ns (1N4148 die)", trr: 4e-9 },
    "BAV21": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 7.21e-8, cj: 1.5e-12, v: 250, i: 0.25, pkg: "DO-35", use: "high-voltage small signal, 250 V, 50 ns", trr: 5e-8 },
    "BAT41": { kind: "schottky", is: 8.28e-10, n: 1.1, rs: 1.76, tt: 0, cj: 2e-12, v: 100, i: 0.1, pkg: "DO-35", use: "small-signal Schottky, 100 V" },
    "BAT46": { kind: "schottky", is: 4.39e-8, n: 1.1, rs: 1.83, tt: 0, cj: 6e-12, v: 100, i: 0.15, pkg: "DO-35", use: "small-signal Schottky, 100 V, 0.45 V at 10 mA" },
    "BAT54": { kind: "schottky", is: 3.79e-8, n: 1.1, rs: 0.502, tt: 0, cj: 1e-11, v: 30, i: 0.2, pkg: "SOT-23", use: "small-signal Schottky, SOT-23, 30 V" },
    "1N5711": { kind: "schottky", is: 6.97e-9, n: 1.1, rs: 32.4, tt: 0, cj: 2e-12, v: 70, i: 0.015, pkg: "DO-35", use: "RF/detector Schottky, 70 V, 0.41 V at 1 mA" },
    "SS14": { kind: "schottky", is: 0.00000437, n: 1.1, rs: 0.099, tt: 0, cj: 1.1e-10, v: 40, i: 1, pkg: "SMA", use: "Schottky 1 A, 40 V, SMA" },
    "SS34": { kind: "schottky", is: 0.0000131, n: 1.1, rs: 0.033, tt: 0, cj: 2.5e-10, v: 40, i: 3, pkg: "SMC", use: "Schottky 3 A, 40 V, SMC" },
    "MBR1045": { kind: "schottky", is: 0.0000873, n: 1.1, rs: 0.0203, tt: 0, cj: 6e-10, v: 45, i: 10, pkg: "TO-220-2", use: "Schottky 10 A, 45 V, TO-220AC" },
    "UF4004": { kind: "fast", is: 3.3e-8, n: 1.9, rs: 0.0538, tt: 1.11e-7, cj: 1.7e-11, v: 400, i: 1, pkg: "DO-41", use: "ultrafast 1 A, 400 V, 50 ns", trr: 5e-8 },
    "FR207": { kind: "fast", is: 6.59e-8, n: 1.9, rs: 0.162, tt: 0.00000111, cj: 2.5e-11, v: 1000, i: 2, pkg: "DO-15", use: "fast recovery 2 A, 1000 V, 500 ns, DO-15", trr: 5e-7 },
    "FR307": { kind: "fast", is: 9.89e-8, n: 1.9, rs: 0.108, tt: 0.00000111, cj: 4e-11, v: 1000, i: 3, pkg: "DO-201AD", use: "fast recovery 3 A, 1000 V, 500 ns", trr: 5e-7 },
    "6A10": { kind: "rectifier", is: 1.51e-7, n: 1.8, rs: 0.0143, tt: 0.0000043, cj: 7e-11, v: 1000, i: 6, pkg: "R-6", use: "6 A rectifier, 1000 V, R-6" },
    "10A10": { kind: "rectifier", is: 2.51e-7, n: 1.8, rs: 0.00857, tt: 0.0000043, cj: 1e-10, v: 1000, i: 10, pkg: "R-6", use: "10 A rectifier, 1000 V, R-6" },
    "MUR860": { kind: "fast", is: 2.64e-7, n: 1.9, rs: 0.063, tt: 1.33e-7, cj: 4e-11, v: 600, i: 8, pkg: "TO-220-2", use: "ultrafast 8 A, 600 V, 60 ns, TO-220AC", trr: 6e-8 },
    "MUR1560": { kind: "fast", is: 4.95e-7, n: 1.9, rs: 0.0336, tt: 1.33e-7, cj: 7e-11, v: 600, i: 15, pkg: "TO-220-2", use: "ultrafast 15 A, 600 V, 60 ns, TO-220AC", trr: 6e-8 },
    "RHRP860": { kind: "fast", is: 2.64e-7, n: 1.9, rs: 0.13, tt: 6.67e-8, cj: 2.5e-11, v: 600, i: 8, pkg: "TO-220-2", use: "hyperfast 8 A, 600 V, 30 ns, TO-220AC", trr: 3e-8 },
    "STTH8R06": { kind: "fast", is: 2.64e-7, n: 1.9, rs: 0.22, tt: 5.56e-8, cj: 3e-11, v: 600, i: 8, pkg: "TO-220-2", use: "Turbo 2 ultrafast 8 A, 600 V, 25 ns", trr: 2.5e-8 },
    "C3D10060A": { kind: "sic", is: 1.04e-12, n: 1.3, rs: 0.0615, tt: 0, cj: 5.6e-11, v: 600, i: 10, pkg: "TO-220-2", use: "SiC Schottky 10 A, 600 V, no recovery" },
    "IDH08G65C6": { kind: "sic", is: 8.3e-13, n: 1.3, rs: 0.0263, tt: 0, cj: 4e-11, v: 650, i: 8, pkg: "TO-220-2", use: "CoolSiC Schottky 8 A, 650 V, no recovery" },
    "КД522Б": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 5.77e-9, cj: 4e-12, v: 50, i: 0.1, pkg: "DO-35", use: "Soviet small signal, 50 V, 100 mA, 4 ns (1N4148 type)", trr: 4e-9 },
    "КД521А": { kind: "signal", is: 2.5e-9, n: 1.75, rs: 0.05, tt: 5.77e-9, cj: 4e-12, v: 75, i: 0.05, pkg: "DO-35", use: "Soviet small signal, 75 V, 50 mA (1N914A type)", trr: 4e-9 },
    "Д226Б": { kind: "rectifier", is: 7.54e-9, n: 1.8, rs: 0.286, tt: 0.0000043, cj: 1.5e-11, v: 200, i: 0.3, pkg: "DO-41", use: "Soviet alloyed rectifier, 200 V, 300 mA, metal-glass" },
    "КД105Б": { kind: "rectifier", is: 7.54e-9, n: 1.8, rs: 0.286, tt: 0.0000043, cj: 1.5e-11, v: 400, i: 0.3, pkg: "DO-41", use: "Soviet rectifier, 400 V, 300 mA" },
    "КД209А": { kind: "rectifier", is: 1.76e-8, n: 1.8, rs: 0.122, tt: 0.0000043, cj: 1.5e-11, v: 400, i: 0.7, pkg: "DO-41", use: "Soviet rectifier, 400 V, 700 mA" },
    "КД226Г": { kind: "fast", is: 5.61e-8, n: 1.9, rs: 0.243, tt: 5.56e-7, cj: 2.5e-11, v: 600, i: 1.7, pkg: "DO-15", use: "Soviet fast rectifier, 600 V, 1.7 A, 250 ns", trr: 2.5e-7 },
    "КД202Р": { kind: "rectifier", is: 1.44e-7, n: 1.8, rs: 0.0004, tt: 0.0000043, cj: 1e-10, v: 600, i: 5, pkg: "stud", use: "Soviet stud rectifier, 600 V, 5 A, on the chassis" },
    "КД213А": { kind: "fast", is: 3.3e-7, n: 1.9, rs: 0.00538, tt: 6.67e-7, cj: 5.5e-10, v: 200, i: 10, pkg: "stud", use: "Soviet fast rectifier, 200 V, 10 A, 300 ns, on a heatsink", trr: 3e-7 },
    "Д9Б": { kind: "germanium", is: 1.54e-7, n: 1.3, rs: 5.04, tt: 2.22e-7, cj: 1e-12, v: 10, i: 0.04, pkg: "DO-35", use: "Soviet germanium point-contact, 10 V, 40 mA (detector)", trr: 1e-7 },
    "Д9Е": { kind: "germanium", is: 2.19e-7, n: 1.3, rs: 16.7, tt: 2.22e-7, cj: 1e-12, v: 30, i: 0.02, pkg: "DO-35", use: "Soviet germanium point-contact, 30 V, 20 mA (detector)", trr: 1e-7 },
    "Д2В": { kind: "germanium", is: 9.4e-7, n: 1.3, rs: 65.8, tt: 0.00000667, cj: 2e-13, v: 30, i: 0.025, pkg: "DO-35", use: "Soviet germanium point-contact, 30 V, 25 mA (detector)", trr: 0.000003 },
    "Д7Ж": { kind: "germanium", is: 0.0000346, n: 1.3, rs: 0.484, tt: 0.000001, cj: 3e-11, v: 400, i: 0.3, pkg: "DO-41", use: "Soviet germanium alloyed rectifier, 400 V, 300 mA" },
    // 3.341.0 (the figures Andrey sent): VF 90 % of the maximum at its current; germanium point contact through 0.3 V at
    // 1 mA (1N60 0.28 V) with the series resistance of its soft knee
    "HFA15TB60": { kind: "fast", is: 4.97e-11, n: 1.8, rs: 0.02, tt: 4.22e-8, cj: 2e-11, v: 600, i: 15, pkg: "TO-220-2", use: "HEXFRED ultrafast soft recovery 15 A, 600 V, 19 ns", trr: 1.9e-8 },
    "HFA25TB60": { kind: "fast", is: 8.29e-11, n: 1.8, rs: 0.012, tt: 5.11e-8, cj: 3e-11, v: 600, i: 25, pkg: "TO-220-2", use: "HEXFRED ultrafast soft recovery 25 A, 600 V, 23 ns", trr: 2.3e-8 },
    "BYW29-200": { kind: "fast", is: 4.58e-8, n: 1.6, rs: 0.02, tt: 5.56e-8, cj: 4.5e-11, v: 200, i: 8, pkg: "TO-220-2", use: "ultrafast epitaxial 8 A, 200 V, 25 ns: quiet audio supplies", trr: 2.5e-8 },
    "BY228": { kind: "rectifier", is: 2.71e-10, n: 1.8, rs: 0.05, tt: 0.0000043, cj: 3e-11, v: 1500, i: 3, pkg: "DO-201AD", use: "controlled-recovery damper 3 A, 1500 V (SOD-64): HV supplies, snubbers" },
    "BY255": { kind: "rectifier", is: 1.2e-8, n: 1.8, rs: 0.03, tt: 0.0000043, cj: 3e-11, v: 1300, i: 3, pkg: "DO-201AD", use: "avalanche rectifier 3 A, 1300 V" },
    "SB560": { kind: "schottky", is: 4.03e-8, n: 1.1, rs: 0.02, tt: 0, cj: 3e-10, v: 60, i: 5, pkg: "DO-201AD", use: "Schottky 5 A, 60 V: low-voltage rails, DC heaters" },
    "MBR20100CT": { kind: "schottky", is: 5.76e-9, n: 1.1, rs: 0.025, tt: 0, cj: 4e-10, v: 100, i: 10, pkg: "TO-220-2", use: "Schottky 10 A, 100 V: one leg of the dual (common cathode; pin 3 the other anode)" },
    "BAV99": { kind: "signal", is: 2.23e-10, n: 1.75, rs: 0.6, tt: 5.77e-9, cj: 1.5e-12, v: 70, i: 0.2, pkg: "SOT-23", use: "small signal, SOT-23: one of its two diodes (pin 1 anode, pin 3 cathode), 4 ns", trr: 4e-9 },
    "BAX16": { kind: "signal", is: 1.67e-11, n: 1.75, rs: 1.5, tt: 1.73e-7, cj: 5e-12, v: 150, i: 0.2, pkg: "DO-35", use: "high-voltage small signal, 150 V, 120 ns", trr: 1.2e-7 },
    "1N34A": { kind: "germanium", is: 8.4e-7, n: 1.3, rs: 62, tt: 2.22e-7, cj: 1e-12, v: 60, i: 0.05, pkg: "DO-35", use: "germanium point contact, 60 V, 50 mA: AM detector, SWR bridge", trr: 1e-7 },
    "1N60": { kind: "germanium", is: 0.00000152, n: 1.3, rs: 62, tt: 2.22e-7, cj: 1e-12, v: 40, i: 0.05, pkg: "DO-35", use: "germanium point contact, 40 V: AM / video detector", trr: 1e-7 },
    "OA90": { kind: "germanium", is: 0.00000908, n: 1.3, rs: 142, tt: 2.22e-7, cj: 1e-12, v: 30, i: 0.01, pkg: "DO-35", use: "germanium point contact (Mullard), 30 V, 10 mA: video / AM detector", trr: 1e-7 },
    "OA91": { kind: "germanium", is: 5.71e-7, n: 1.3, rs: 49, tt: 2.22e-7, cj: 1.2e-12, v: 115, i: 0.05, pkg: "DO-35", use: "germanium point contact (Mullard), 115 V: AGC, limiter", trr: 1e-7 },
    "AA119": { kind: "germanium", is: 3.34e-7, n: 1.3, rs: 31, tt: 2.22e-7, cj: 1e-12, v: 45, i: 0.035, pkg: "DO-35", use: "germanium point contact, 45 V: FM ratio detector, discriminator", trr: 1e-7 },
  };
  // the Model list's groups, by the diode's kind
  const DIODE_GROUPS = { rectifier: "Rectifiers", fast: "Fast and ultrafast rectifiers", signal: "Small-signal diodes", schottky: "Schottky diodes", sic: "Silicon carbide (SiC) Schottky", germanium: "Germanium diodes" };
  // bridge rectifiers: four diodes of one model (the parameters as DIODES), the ratings of the bridge
  // (v: VRRM per diode, i: average output current), the package (DIP-4, an inline SIL-4, or a
  // chassis-mounted KBPC with Faston tabs) and its pin order, pad 1 first
  const BRIDGES = {
    "DF04M": { is: 7e-9, n: 1.8, rs: 0.05, tt: 4.3e-6, v: 400, i: 1, pkg: "DIP-4", order: ["+", "-", "AC2", "AC1"], use: "1 A, 400 V, DIP-4" },
    "DF10M": { is: 7e-9, n: 1.8, rs: 0.05, tt: 4.3e-6, v: 1000, i: 1, pkg: "DIP-4", order: ["+", "-", "AC2", "AC1"], use: "1 A, 1000 V, DIP-4" },
    "B250C2300-1500A": { is: 1.5e-8, n: 1.8, rs: 0.03, tt: 4.3e-6, v: 600, i: 1.5, pkg: "SIL-4", order: ["-", "AC1", "AC2", "+"], use: "1.5 A (2.3 A on a heatsink), 600 V, inline" },
    "KBPC2510": { is: 2e-7, n: 1.8, rs: 0.008, tt: 1e-5, v: 1000, i: 25, pkg: "KBPC", order: ["+", "AC1", "-", "AC2"], use: "25 A, 1000 V, chassis mount, Faston" },
    "KBPC3510": { is: 2.5e-7, n: 1.8, rs: 0.006, tt: 1e-5, v: 1000, i: 35, pkg: "KBPC", order: ["+", "AC1", "-", "AC2"], use: "35 A, 1000 V, chassis mount, Faston" },
    "W04G": { is: 1e-8, n: 1.8, rs: 0.05, tt: 4.3e-6, v: 400, i: 1.5, pkg: "WOB", order: ["+", "AC1", "-", "AC2"], use: "1.5 A, 400 V, round (WOB)" },
    "W10G": { is: 1e-8, n: 1.8, rs: 0.05, tt: 4.3e-6, v: 1000, i: 1.5, pkg: "WOB", order: ["+", "AC1", "-", "AC2"], use: "1.5 A, 1000 V, round (WOB)" },
    "GBU4J": { is: 3e-8, n: 1.8, rs: 0.02, tt: 4.3e-6, v: 600, i: 4, pkg: "GBU", order: ["+", "AC1", "AC2", "-"], use: "4 A, 600 V, flat inline (GBU)" },
    "GBU8K": { is: 6e-8, n: 1.8, rs: 0.012, tt: 4.3e-6, v: 800, i: 8, pkg: "GBU", order: ["+", "AC1", "AC2", "-"], use: "8 A, 800 V, flat inline (GBU), on a heatsink" },
    "KBU8K": { is: 1e-7, n: 1.8, rs: 0.008, tt: 4.3e-6, v: 800, i: 8, pkg: "KBU", order: ["+", "AC1", "AC2", "-"], use: "8 A, 800 V, inline (KBU), on a heatsink" }
  };
  // Temperature sensors: NTC thermistors by their resistance at 25 °C and their B constant (25/50 °C or 25/85 °C,
  // the makers' figures): R(T) = R25·exp(B·(1/T − 1/298.15 K)). delta: the dissipation constant in still
  // air (mW/°C): the power that warms the bead by one degree
  const NTC_SENSORS = {
    "10k B3950": { r25: 10e3, b: 3950, delta: 2, use: "the usual epoxy bead (MF52-103, 3D printers, sensor kits)" },
    "10k B3435": { r25: 10e3, b: 3435, delta: 2, use: "waterproof probes, Vishay NTCLE100E3103 is B3977: check yours" },
    "10k B3380": { r25: 10e3, b: 3380, delta: 1, use: "Murata NCP18XH103 (SMD 0603)" },
    "100k B3950": { r25: 100e3, b: 3950, delta: 2, use: "hot ends and heated beds, to 300 °C in glass" },
    "47k B3950": { r25: 47e3, b: 3950, delta: 2, use: "MF52-473" },
    "5k B3470": { r25: 5e3, b: 3470, delta: 2, use: "MF52-502, air conditioners" },
    "2.2k B3500": { r25: 2.2e3, b: 3500, delta: 2, use: "heatsink sensors in amplifiers" }
  };
  const ntcSensor = c => NTC_SENSORS[c && c.params ? c.params.model : c] || NTC_SENSORS["10k B3950"];
  const ntcSensorR = (m, tc) => m.r25 * Math.exp(m.b * (1 / (273.15 + (isFinite(+tc) ? +tc : 25)) - 1 / 298.15));
  // Hobby servos: currents at 5 V (idle, turning without load, stalled) as commonly measured (the makers give only
  // the MG996R's: 10 mA idle, 500–900 mA running, 2.5 A stalled at 6 V), speed in °/s at 4.8 V from the
  // data sheets (0.1 s/60°: 600 °/s), the supply range, and the pulse widths of its two ends
  const SERVOS = {
    SG90: { idle: 0.006, run: 0.22, stall: 0.65, speed: 600, vmin: 3, vmax: 6, usMin: 500, usMax: 2400, span: 180, use: "micro servo 9 g, 1.8 kg·cm, plastic gears" },
    MG90S: { idle: 0.006, run: 0.25, stall: 0.7, speed: 600, vmin: 4.8, vmax: 6, usMin: 500, usMax: 2400, span: 180, use: "micro servo 13 g, 1.8 kg·cm, metal gears" },
    MG996R: { idle: 0.01, run: 0.5, stall: 2.5, speed: 353, vmin: 4.8, vmax: 7.2, usMin: 500, usMax: 2500, span: 180, use: "standard servo 55 g, 9.4 kg·cm, metal gears" },
    S3003: { idle: 0.008, run: 0.3, stall: 1.2, speed: 261, vmin: 4.8, vmax: 6, usMin: 500, usMax: 2400, span: 180, use: "Futaba standard servo 37 g, 3.2 kg·cm" },
    DS3218: { idle: 0.01, run: 0.6, stall: 1.8, speed: 375, vmin: 4.8, vmax: 6.8, usMin: 500, usMax: 2500, span: 180, use: "standard servo 60 g, 18–21 kg·cm, metal gears, 180°" },
    // continuous rotation: speed in °/s at full speed (FS90R: 110 turns a minute at 4.8 V), cont: the neutral pulse
    // (stopped), the dead band either side of it, and how far from neutral full speed is reached (µs)
    FS90R: { idle: 0.006, run: 0.2, stall: 0.55, speed: 660, vmin: 4.8, vmax: 6, usMin: 700, usMax: 2300, span: 360, cont: { neutral: 1500, dead: 45, full: 800 }, use: "Feetech micro servo 9 g, continuous rotation, 110 turns a minute" },
    "SG90-360": { idle: 0.006, run: 0.22, stall: 0.65, speed: 720, vmin: 4.8, vmax: 6, usMin: 500, usMax: 2500, span: 360, cont: { neutral: 1500, dead: 30, full: 600 }, use: "micro servo 9 g, continuous rotation, about 120 turns a minute (typical figures)" }
  };
  // Infrared remote controls: the protocol, the address, and each key's command (rows as the handset has them;
  // null: no key there). The cheap NEC handsets sold with Arduino kits, and two TV remotes
  const IR_REMOTES = {
    car: { name: "21-key Car MP3 (NEC)", proto: "nec", addr: 0x00, rows: [[["CH−", 0x45], ["CH", 0x46], ["CH+", 0x47]], [["|◀◀", 0x44], ["▶▶|", 0x40], ["▶||", 0x43]], [["−", 0x07], ["+", 0x15], ["EQ", 0x09]],
      [["0", 0x16], ["100+", 0x19], ["200+", 0x0D]], [["1", 0x0C], ["2", 0x18], ["3", 0x5E]], [["4", 0x08], ["5", 0x1C], ["6", 0x5A]], [["7", 0x42], ["8", 0x52], ["9", 0x4A]]] },
    k17: { name: "17-key with arrows (NEC)", proto: "nec", addr: 0x00, rows: [[["1", 0x45], ["2", 0x46], ["3", 0x47]], [["4", 0x44], ["5", 0x40], ["6", 0x43]], [["7", 0x07], ["8", 0x15], ["9", 0x09]],
      [["*", 0x16], ["0", 0x19], ["#", 0x0D]], [null, ["▲", 0x18], null], [["◀", 0x08], ["OK", 0x1C], ["▶", 0x5A]], [null, ["▼", 0x52], null]] },
    samsung: { name: "Samsung TV", proto: "samsung", addr: 0x07, rows: [[["Power", 0x02], ["Source", 0x01], ["Mute", 0x0F]], [["1", 0x04], ["2", 0x05], ["3", 0x06]], [["4", 0x08], ["5", 0x09], ["6", 0x0A]],
      [["7", 0x0C], ["8", 0x0D], ["9", 0x0E]], [["Vol+", 0x07], ["0", 0x11], ["Ch+", 0x12]], [["Vol−", 0x0B], null, ["Ch−", 0x10]]] },
    sony: { name: "Sony TV (SIRC, 12 bits)", proto: "sony", addr: 1, rows: [[["Power", 21], ["Input", 37], ["Mute", 20]], [["1", 0], ["2", 1], ["3", 2]], [["4", 3], ["5", 4], ["6", 5]],
      [["7", 6], ["8", 7], ["9", 8]], [["Vol+", 18], ["0", 9], ["Ch+", 16]], [["Vol−", 19], null, ["Ch−", 17]]] },
    custom: { name: "One key of your own (NEC)", proto: "nec", addr: 0, rows: [[["Send", 0]]] }
  };
  const irRemote = c => IR_REMOTES[c && c.params ? c.params.model : c] || IR_REMOTES.car;
  const irHex = (v, n) => "0x" + (+v || 0).toString(16).toUpperCase().padStart(n || 2, "0");
  // a handset's keys, each with its place on the drawing: { name, cmd, x, y, w, h } (the body from -22 to 22)
  function irKeys(c) {
    const m = irRemote(c), one = m.rows.length === 1, out = [];
    m.rows.forEach((row, r) => row.forEach((k, q) => { if (k) out.push(one ? { name: k[0], cmd: +c.params.cmd || 0, x: -15, y: -6, w: 30, h: 14 } : { name: k[0], cmd: k[1], x: -19 + q * 13, y: -m.rows.length * 6 + 5 + r * 12, w: 12, h: 10 }); }));
    return out;
  }
  const irGeom = c => { const n = irRemote(c).rows.length, h = Math.max(n * 12 + 22, 50); return { h, top: -h / 2 }; };
  // what a key sends: { proto, addr, cmd, name }
  function irCode(c, name) {
    const m = irRemote(c), k = irKeys(c).find(q => q.name === name); if (!k) return null;
    return { proto: m.proto, addr: c.params.model === "custom" ? Math.max(0, Math.min(65535, Math.round(+c.params.addr || 0))) : m.addr, cmd: k.cmd & 0xff, name: k.name };
  }
  // Stepper motors: uni (five wires: two centre-tapped windings, A and C on one, B and D on the other, the
  // taps joined at COM), r (Ω a coil, for a unipolar one each half), i0 (rated A a coil), v (rated V, where the
  // motor is driven by its voltage), per (full steps a turn at the shaft), top (full steps a second at most,
  // without load), acc (full steps/s² without load: from rest it follows about √(2·acc) steps a second, and turns round at once from √(acc/2))
  const STEPPERS = {
    "28BYJ-48": { uni: true, r: 50, i0: 0.1, v: 5, per: 2048, top: 550, acc: 700000, use: "5 V geared motor, five wires, 2048 steps a turn", wires: "blue, pink, yellow, orange; red the coils' middle" },
    "28BYJ-48-12V": { uni: true, r: 200, i0: 0.06, v: 12, per: 2048, top: 550, acc: 700000, use: "12 V geared motor, five wires, 2048 steps a turn", wires: "blue, pink, yellow, orange; red the coils' middle" },
    "17HS4401": { r: 1.5, i0: 1.7, per: 200, top: 3000, acc: 1200000, use: "NEMA 17, 1.7 A, 1.5 Ω, 200 steps a turn", wires: "black and green one coil, red and blue the other" },
    "17HS4023": { r: 4, i0: 0.7, per: 200, top: 2500, acc: 1300000, use: "NEMA 17 slim, 0.7 A, 4 Ω, 200 steps a turn", wires: "black and green one coil, red and blue the other" },
    "42BYGHW208": { r: 30, i0: 0.4, v: 12, per: 200, top: 1000, acc: 900000, use: "NEMA 17, 12 V, 0.4 A, 30 Ω, 200 steps a turn", wires: "black and green one coil, red and blue the other" },
    // StepperOnline's data sheets (current, resistance, inductance, holding torque, rotor inertia); acc from half the
    // holding torque over the rotor's inertia, top from the inductance (on about 24 V; the NEMA 34 on 60 V)
    "8HS11-0204S": { r: 24, i0: 0.2, v: 4.8, per: 200, top: 3000, acc: 890000, use: "NEMA 8, 0.2 A, 24 Ω, 1.4 N·cm", wires: "black and green one coil, red and blue the other" },
    "11HS20-0674S": { r: 9.2, i0: 0.67, per: 200, top: 3500, acc: 1060000, use: "NEMA 11, 0.67 A, 9.2 Ω, 12 N·cm", wires: "black and green one coil, red and blue the other" },
    "14HS13-0804S": { r: 6.8, i0: 0.8, per: 200, top: 1750, acc: 2000000, use: "NEMA 14, 0.8 A, 6.8 Ω, 18 N·cm", wires: "black and green one coil, red and blue the other" },
    "17HS19-2004S1": { r: 1.6, i0: 2, per: 200, top: 2300, acc: 1140000, use: "NEMA 17, 2 A, 1.6 Ω, 59 N·cm (the common 3D-printer motor)", wires: "black and green one coil, red and blue the other" },
    "23HS22-2804S": { r: 0.9, i0: 2.8, per: 200, top: 1900, acc: 640000, use: "NEMA 23, 2.8 A, 0.9 Ω, 1.2 N·m", wires: "black and green one coil, red and blue the other" },
    "23HS45-4204S": { r: 0.88, i0: 4.2, per: 200, top: 1000, acc: 600000, use: "NEMA 23, 4.2 A, 0.88 Ω, 3 N·m", wires: "black and green one coil, red and blue the other" },
    "34HS59-5004S": { r: 1, i0: 5, per: 200, top: 600, acc: 575000, use: "NEMA 34, 5 A, 1 Ω, 13 N·m", wires: "black and green one coil, red and blue the other" },
    // NMB PM15S-020: the 15 mm tin-can motor of a CD/DVD drive's sled (18° a step); 35BYJ46: 7.5° behind a 1:85 gearbox
    "PM15S-020": { r: 30, i0: 0.167, v: 5, per: 20, top: 800, acc: 100000, use: "15 mm micro stepper (CD/DVD sled), 5 V, 30 Ω, 20 steps a turn", wires: "four wires, two to a coil" },
    "35BYJ46-12V": { uni: true, r: 130, i0: 0.092, v: 12, per: 4080, top: 550, acc: 700000, use: "12 V geared motor (35BYJ46-13), five wires, 4080 steps a turn", wires: "four coil ends and the red middle" }
  };
  const stepperModel = c => STEPPERS[c && c.params ? c.params.model : c] || STEPPERS["28BYJ-48"];
  const stepperPins = c => (stepperModel(c).uni ? ["A", "B", "C", "D", "COM"] : ["A+", "A-", "B+", "B-"]);
  // STEP/DIR driver modules (Pololu's layout, 16 pins): the names on the board by pin id; vref: volts on the
  // trimmer for each ampere of the limit
  const STEPDRVS = {
    A4988: { name: "A4988", vm: [8, 35], imax: 2, cool: 1, micro: 16, vref: 0.544, t: { MS1: "MS1", MS2: "MS2", MS3: "MS3", "1A": "1A", "1B": "1B", "2A": "2A", "2B": "2B", VDD: "VDD" } },
    DRV8825: { name: "DRV8825", vm: [8.2, 45], imax: 2.5, cool: 1.5, micro: 32, vref: 0.5, t: { MS1: "M0", MS2: "M1", MS3: "M2", "1A": "A1", "1B": "A2", "2A": "B1", "2B": "B2", VDD: "FLT" } },
    // Trinamic/ADI TMC2208 and TMC2209 on the SilentStepStick-style module (0.11 Ω sense resistors, Watterott v2 pinout):
    // IRMS = 325 mV / (0.11 + 0.03 or 0.02 Ω) / √2 × VREF / 2.5 V, so the peak is 0.93 A or 1 A a volt of VREF.
    // vm: the modules' ratings (the chips: 5.5–36 V, 5.5–29 V); imax: peak (2208: 2 A; 2209: 2.5 A at VREF 2.5 V, the chip 2.8 A)
    TMC2208: { name: "TMC2208", vm: [5.5, 35], imax: 2.0, cool: 1.7, rms: 1.2, micro: 16, vref: 1.077, tmc: true, t: { MS3: "PDN", RST: "NC", SLP: "NC", "1A": "M1A", "1B": "M1B", "2A": "M2A", "2B": "M2B", VDD: "VIO" } },
    TMC2209: { name: "TMC2209", vm: [5.5, 28], imax: 2.5, cool: 2.0, rms: 1.4, micro: 64, vref: 1.0, tmc: true, t: { MS3: "SPREAD", RST: "PDN", SLP: "NC", "1A": "M1A", "1B": "M1B", "2A": "M2A", "2B": "M2B", VDD: "VIO" } }
  };
  const stepdrvModel = c => STEPDRVS[c && c.params ? c.params.model : c] || STEPDRVS.A4988;
  // brushed DC motors: v (rated V), r (winding, Ω), i0 (A with a free shaft at v), n (the motor's own turns a
  // minute with a free shaft at v), ratio (gearbox), tm (s: how fast it comes up to speed)
  const DCMOTORS = {
    "TT-6V": { v: 6, r: 4, i0: 0.16, n: 9600, ratio: 48, tm: 0.05, use: "yellow TT gear motor 1:48, 3–6 V, 200 turns a minute" },
    "N20-6V": { v: 6, r: 9, i0: 0.04, n: 30000, ratio: 100, tm: 0.03, use: "N20 micro gear motor 1:100, 6 V, 300 turns a minute" },
    "130-3V": { v: 3, r: 1.4, i0: 0.2, n: 12000, ratio: 1, tm: 0.03, use: "130-size toy motor, 1.5–3 V, 12 000 turns a minute" },
    "JGA25-12V": { v: 12, r: 5.5, i0: 0.1, n: 5964, ratio: 21.3, tm: 0.04, use: "JGA25-370 gear motor 1:21, 12 V, 280 turns a minute" },
    "RS385-12V": { v: 12, r: 2.4, i0: 0.3, n: 12000, ratio: 1, tm: 0.04, use: "RS-385 motor, 12 V, 12 000 turns a minute, 5 A stalled" },
    "FAN-80-12V": { v: 12, r: 30, i0: 0.12, n: 2600, ratio: 1, tm: 0.4, use: "80 mm case fan, 12 V, 0.12 A, 2600 turns a minute (seen from its two wires)" },
    // Mabuchi's data sheets (r = rated V / stalled A), Transmotec's 12 V 775, Constar's coreless 8520, a JGB37-520
    // as sold (seller's figures), Precision Microdrives' vibration motors (r from the starting current)
    "FF-180SH-2.4V": { v: 2.4, r: 0.63, i0: 0.13, n: 7700, ratio: 1, tm: 0.02, use: "Mabuchi FF-180SH-2657, 2.4 V, 7700 turns a minute" },
    "RE-280RA-3V": { v: 3, r: 0.64, i0: 0.16, n: 9200, ratio: 1, tm: 0.03, use: "Mabuchi RE-280RA-2865, 3 V, 9200 turns a minute" },
    "RF-370CA-12V": { v: 12, r: 11.3, i0: 0.026, n: 5600, ratio: 1, tm: 0.03, use: "Mabuchi RF-370CA-15370, 12 V, 5600 turns a minute" },
    "RS-540SH-12V": { v: 12, r: 0.32, i0: 0.95, n: 17500, ratio: 1, tm: 0.03, use: "Mabuchi RS-540SH-5045, 12 V, 17 500 turns a minute, 37 A stalled" },
    "RS-550PC-12V": { v: 12, r: 0.17, i0: 1.15, n: 18200, ratio: 1, tm: 0.03, use: "Mabuchi RS-550PC-7527, 12 V, 18 200 turns a minute, 70 A stalled" },
    "RS-555PC-12V": { v: 12, r: 1.21, i0: 0.17, n: 4800, ratio: 1, tm: 0.03, use: "Mabuchi RS-555PC-3550, 12 V, 4800 turns a minute" },
    "775-12V": { v: 12, r: 0.084, i0: 2.8, n: 21000, ratio: 1, tm: 0.04, use: "Transmotec 775-9009F, 12 V, 21 000 turns a minute, 144 A stalled" },
    "8520-3V": { v: 3, r: 0.83, i0: 0.09, n: 23650, ratio: 1, tm: 0.0042, use: "Constar 8520 coreless (small drones), 3 V, 23 650 turns a minute" },
    "JGB37-520-12V": { v: 12, r: 10, i0: 0.06, n: 5992, ratio: 56, tm: 0.04, use: "JGB37-520 gear motor 1:56, 12 V, 107 turns a minute (seller's figures)" },
    "VIB-1027-3V": { v: 3, r: 28, i0: 0.058, n: 12200, ratio: 1, tm: 0.03, use: "coin vibration motor 10 × 2.7 mm (PMD 310-103), 3 V, 58 mA" },
    "VIB-304-3V": { v: 3, r: 35, i0: 0.076, n: 11000, ratio: 1, tm: 0.01, use: "cylinder vibration motor 4 mm (PMD 304-10C), 3 V, 76 mA" }
  };
  const dcMotor = c => DCMOTORS[c && c.params ? c.params.model : c] || DCMOTORS["TT-6V"];
  // small AC motors: kind (shaded: shaded-pole, one winding; psc: capacitor-run, main and auxiliary windings with
  // a run capacitor cap (F) between M and A; sync: permanent-magnet synchronous, two windings and a phase
  // capacitor, or sync1: one winding that starts by itself), v (rated V rms), f (Hz), i (A rms), p (W taken), rpm
  // (at the output shaft), pp (pole pairs), ratio (gearbox), j (s to come up to speed)
  const ACMOTORS = {
    "A2123-HBT": { kind: "shaded", v: 230, f: 50, i: 0.14, p: 23, rpm: 2700, pp: 1, ratio: 1, j: 1.5, shade: 0.35, use: "Sunon 120 mm AC fan (shaded-pole), 230 V 50 Hz, 23 W, 2700 turns a minute" },
    "M4Q045-BD01-01": { kind: "shaded", v: 230, f: 50, i: 0.19, p: 29, rpm: 1300, pp: 2, ratio: 1, j: 0.4, shade: 0.4, use: "ebm-papst shaded-pole motor, 230 V 50 Hz, 29 W, 1300 turns a minute" },
    "PSC-230V-25W": { kind: "psc", v: 230, f: 50, i: 0.2, p: 40, rpm: 1350, pp: 2, ratio: 1, j: 0.8, cap: 2e-6, use: "capacitor-run motor (typical figures), 230 V 50 Hz, 25 W, 1350 turns a minute, 2 µF" },
    "PSC-115V-60Hz": { kind: "psc", v: 115, f: 60, i: 0.35, p: 38, rpm: 1600, pp: 2, ratio: 1, j: 0.8, cap: 5e-6, use: "capacitor-run motor (typical figures), 115 V 60 Hz, 25 W, 1600 turns a minute, 5 µF" },
    "9904-111-31813": { kind: "sync", v: 110, f: 50, i: 0.018, p: 1.8, rpm: 250, pp: 12, ratio: 1, j: 0.05, cap: 0.22e-6, use: "Premotec 24-pole synchronous turntable motor, 110 V (220 V with 6.8 kΩ), 250 turns a minute at 50 Hz" },
    "49TYJ-220V": { kind: "sync1", v: 220, f: 50, i: 0.02, p: 4, rpm: 5, pp: 12, ratio: 50, j: 0.05, shade: 0.5, use: "49TYJ geared synchronous motor, 220 V 50 Hz, 4 W, 5 turns a minute (seller's figures)" }
  };
  const acMotor = c => ACMOTORS[c && c.params ? c.params.model : c] || ACMOTORS["A2123-HBT"];
  const acPins = c => (/^(psc|sync)$/.test(acMotor(c).kind) ? ["C", "M", "A"] : ["1", "2"]);
  // its circuit, out of the rated figures: a winding's resistance r1 and magnetising inductance lm, the rotor branch
  // r2 and x2 (at the rated slip it takes the rated power), the rated torque at the output shaft
  function acNet(m) {
    const two = /^(psc|sync)$/.test(m.kind), iw = two ? m.i / 1.3 : m.i, pw = two ? m.p / 2 : m.p, z = m.v / iw, pf = Math.min(0.95, pw / (m.v * iw));
    const r1 = 0.35 * z * pf, qv = m.v * iw * Math.sqrt(1 - pf * pf), vx = m.v - iw * r1, lm = vx * vx / (qv * 2 * Math.PI * m.f);
    const ws = 2 * Math.PI * m.f / m.pp, sync = /^sync/.test(m.kind), sr = sync ? 0 : Math.max(0.02, 1 - m.rpm * m.ratio / (60 * m.f / m.pp));
    const pag = pw - iw * iw * r1, gr = pag / (vx * vx), x2 = 0.15 * 2 * Math.PI * m.f * lm;
    let disc = sr * sr - 4 * gr * gr * sr * sr * x2 * x2; const x2u = disc > 0 ? x2 : 0.4 / (2 * gr);
    disc = Math.max(0, sr * sr - 4 * gr * gr * sr * sr * x2u * x2u);
    const r2 = sync ? 1 : (sr + Math.sqrt(disc)) / (2 * gr);
    const eta = m.kind === "shaded" ? (m.shade || 0.35) + (1 - (m.shade || 0.35)) * (1 - sr) : 0.8, tr = sync ? 0.3 * m.p / ws * m.ratio : eta * pag * (two ? 2 : 1) / ws * m.ratio;
    return { two, r1, lm, r2, x2: x2u, tr, gs: sync ? gr : 0, ws };
  }

  // brushless DC motors: v (rated V), rpm (rated speed), t (rated torque, N·m), i (rated A), rll and lll (line to
  // line Ω and H), kt (N·m/A, as the maker gives it: two phases conducting), pp (pole pairs), j (rotor inertia,
  // kg·m²), i0 (A without load at v), hall (Hall sensors for the driver)
  const BLDCS = {
    "42BLF01": { v: 24, rpm: 4000, t: 0.063, i: 1.9, rll: 1.8, lll: 0.54e-3, kt: 0.035, pp: 4, j: 24e-7, i0: 0.3, hall: true, use: "NEMA 17 size, 24 V, 26 W, 4000 turns a minute, Hall sensors" },
    "FL42BLS02": { v: 24, rpm: 4000, t: 0.125, i: 3.45, rll: 0.8, lll: 1.2e-3, kt: 0.0366, pp: 4, j: 48e-7, i0: 0.5, hall: true, use: "Fulling, NEMA 17 size, 24 V, 52 W, 4000 turns a minute, Hall sensors" },
    "57BLF02": { v: 24, rpm: 3000, t: 0.4, i: 6.67, rll: 0.3, lll: 0.42e-3, kt: 0.06, pp: 4, j: 170e-7, i0: 0.8, hall: true, use: "NEMA 23 size, 24 V, 125 W, 3000 turns a minute, Hall sensors" },
    "57BL03": { v: 24, rpm: 3000, t: 0.165, i: 2.75, rll: 0.9, lll: 1.3e-3, kt: 0.06, pp: 2, j: 58e-7, i0: 0.4, hall: true, use: "NEMA 23 size, 24 V, 52 W, 3000 turns a minute, Hall sensors" },
    "A2212-1000KV": { v: 11.1, rpm: 10000, t: 0.08, i: 10, rll: 0.09, lll: 30e-6, kt: 0.0095, pp: 7, j: 30e-7, i0: 0.5, hall: false, use: "outrunner for drones and planes, 1000 turns a minute a volt, 3S LiPo, no sensors" },
    "GBM2804H-100T": { v: 10, rpm: 1500, t: 0.03, i: 0.8, rll: 10, lll: 2e-3, kt: 0.06, pp: 7, j: 12e-7, i0: 0.07, hall: false, use: "gimbal motor, 10 Ω, slow and smooth, no sensors" }
  };
  const bldcModel = c => BLDCS[c && c.params ? c.params.model : c] || BLDCS["42BLF01"];
  const bldcPins = c => (bldcModel(c).hall ? ["U", "V", "W", "H+", "H-", "HU", "HV", "HW"] : ["U", "V", "W"]);
  // in the circuit: ke a phase (V per rad/s, half the line-to-line kt), R and L a phase, the friction (resistor across
  // the speed node) from the no-load current, the load from the rated torque
  const bldcNet = (m, load) => { const ke = m.kt / 2, w0 = m.v / (2 * ke) * 0.95; return { ke, r: m.rll / 2, l: m.lll / 2, rf: w0 / Math.max(1e-6, m.kt * m.i0), tl: (+load || 0) * m.t, w0 }; };

  // gear motors with a Hall encoder on the motor's own shaft (the same fields as DCMOTORS, ppr: cycles of A a turn
  // of the motor, before the gearbox)
  const ENCMOTORS = {
    "N20-6V-ENC": Object.assign({}, DCMOTORS["N20-6V"], { ppr: 7, use: "N20 1:100 with a Hall encoder, 7 cycles a motor turn, 6 V, 300 turns a minute" }),
    "JGA25-12V-ENC": Object.assign({}, DCMOTORS["JGA25-12V"], { ppr: 11, use: "JGA25-370 1:21 with a Hall encoder, 11 cycles a motor turn, 12 V, 280 turns a minute" }),
    "N20-12V-ENC": { v: 12, r: 17, i0: 0.06, n: 30000, ratio: 30, tm: 0.03, ppr: 7, use: "N20 1:30 with a Hall encoder (SparkFun), 7 cycles a motor turn, 12 V, 1000 turns a minute" },
    "37GB-12V-ENC": { v: 12, r: 4.1, i0: 0.13, n: 9968, ratio: 56, tm: 0.05, ppr: 11, use: "37 mm (520 class) 1:56 with a Hall encoder, 11 cycles a motor turn, 12 V, 178 turns a minute" }
  };
  const encMotor = c => ENCMOTORS[c && c.params ? c.params.model : c] || ENCMOTORS["JGA25-12V-ENC"];

  // PC fans (a brushless motor with its driver inside): size (mm), v (rated V), i (A at full speed), rpm (at v),
  // min (turns a minute at the lowest PWM duty, 20 %), vstart (V it starts from rest at), tm (s to come up to
  // speed: about a third of the way in tm), wires (2: supply only, 3: with tach, 4: with tach and PWM), stop0
  // (stops at 0 % duty), air (m³/h), noise (dB(A))
  const FANS = {
    "NF-A4x10-5V": { size: 40, v: 5, i: 0.044, rpm: 4500, vstart: 4, tm: 0.3, wires: 3, air: 8.2, use: "Noctua 40 mm, 5 V, 4500 turns a minute" },
    "NF-A4x10-FLX": { size: 40, v: 12, i: 0.022, rpm: 4500, vstart: 8, tm: 0.3, wires: 3, air: 8.2, use: "Noctua 40 mm, 12 V, 4500 turns a minute" },
    "NF-A6x25-PWM": { size: 60, v: 12, i: 0.06, rpm: 3000, min: 700, vstart: 7, tm: 0.45, wires: 4, stop0: true, air: 29.2, use: "Noctua 60 mm, 12 V, PWM" },
    "NF-A8-PWM": { size: 80, v: 12, i: 0.06, rpm: 2200, min: 400, vstart: 7, tm: 0.55, wires: 4, stop0: true, air: 55.5, use: "Noctua 80 mm, 12 V, PWM" },
    "NF-A9-PWM": { size: 92, v: 12, i: 0.09, rpm: 2000, min: 500, vstart: 7, tm: 0.6, wires: 4, stop0: true, air: 78.9, use: "Noctua 92 mm, 12 V, PWM" },
    "NF-A12x25-PWM": { size: 120, v: 12, i: 0.1, rpm: 2000, min: 460, vstart: 7, tm: 0.8, wires: 4, stop0: true, air: 102.1, use: "Noctua 120 mm, 12 V, PWM" },
    "NF-A14-PWM": { size: 140, v: 12, i: 0.1, rpm: 1500, min: 300, vstart: 7, tm: 0.9, wires: 4, stop0: true, air: 140.2, use: "Noctua 140 mm, 12 V, PWM" },
    "MF40101V1-1000U-G99": { size: 40, v: 12, i: 0.051, rpm: 7000, vstart: 4.5, tm: 0.3, wires: 3, air: 13.6, noise: 27.3, use: "Sunon 40 mm, 12 V, 7000 turns a minute, tach" },
    "EFB0412HHD": { size: 40, v: 12, i: 0.1, rpm: 8200, vstart: 5, tm: 0.3, wires: 3, air: 16, noise: 30.5, use: "Delta 40 × 20 mm, 12 V, 8200 turns a minute, tach" },
    "AFB0812SH": { size: 80, v: 12, i: 0.34, rpm: 4000, vstart: 4, tm: 0.6, wires: 3, air: 79.2, noise: 40, use: "Delta 80 mm, 12 V, 0.34 A, 4000 turns a minute, tach" }
  };
  const fanModel = c => FANS[c && c.params ? c.params.model : c] || FANS["NF-A4x10-FLX"];
  const fanPins = c => ["V+", "GND", "TACH", "PWM"].slice(0, fanModel(c).wires);

  // what a motor is in the circuit: k (V for each rad/s), the capacitor that stands for its inertia, and across
  // it its friction: a part that grows with the speed (a resistor, rf) and a part that does not (a current, ic:
  // most of a small motor's friction, and its load: a share of the stall torque). The steady part is why a
  // motor does not start on short pulses
  const dcMotorNet = (m, load) => { const e0 = m.v - m.i0 * m.r, k = e0 / (m.n * Math.PI / 30); return { k, e0, c: m.tm / m.r, rf: e0 / (0.3 * m.i0), ic: 0.7 * m.i0 + (+load || 0) * m.v / m.r }; };
  const dcMotorEls = (id, a, x, b, m, q) => [{ id: id + "#r", kind: "R", nodes: [a, x], r: m.r }, { id: id + "#j", kind: "C", nodes: [x, b], c: q.c }, { id: id + "#f", kind: "R", nodes: [x, b], r: q.rf },
    { id: id + "#fc", kind: "B", nodes: [x, b], out: "i", ast: BX.mul(BX.n(q.ic), BX.tanh(BX.mul(BX.n(1 / (0.03 * q.e0)), BX.v(0, 1)))), internal: true }, { id: id + "#lk", kind: "R", nodes: [b, 0], r: 1e9, internal: true }];
  // the motor of a motorised potentiometer (Alps RK168 and the like): 4.5 V, about 100 mA, most of it friction
  const POTMOTOR = { v: 4.5, r: 20, i0: 0.1, n: 6000, ratio: 1, tm: 0.02 };
  // Allegro ACS712 Hall current sensors: the range (A), the sensitivity at 5 V (V/A)
  const ACS712 = { "05B": { range: 5, sens: 0.185 }, "20A": { range: 20, sens: 0.100 }, "30A": { range: 30, sens: 0.066 } };
  const acsModel = c => ACS712[c && c.params ? c.params.model : c] || ACS712["05B"];
  // optical incremental encoders (Omron E6B2-C): supply range (V), current (A, at most), the highest output
  // frequency (Hz), pull: its own pull-up on each output (Ω; none: open collector)
  const OPTENCS = {
    "E6B2-CWZ6C": { vmin: 5, vmax: 24, idd: 0.08, fmax: 100e3, use: "Omron, NPN open collector, 5–24 V" },
    "E6B2-CWZ3E": { vmin: 5, vmax: 12, idd: 0.1, fmax: 100e3, pull: 2000, use: "Omron, voltage output (2 kΩ pull-ups), 5–12 V" }
  };
  const optEnc = c => OPTENCS[c && c.params ? c.params.model : c] || OPTENCS["E6B2-CWZ6C"];
  // solenoids: v (rated V), r (coil Ω), l (H, plunger out), ipull / irel (A it pulls in at / lets go under), tin / tout
  // (s to travel), stroke (mm), duty (share of the time it may be on)
  const SOLENOIDS = {
    "JF-0530B-12V": { v: 12, r: 40, l: 0.04, ipull: 0.2, irel: 0.06, tin: 0.015, tout: 0.02, stroke: 10, duty: 1, use: "push-pull, 12 V, 0.3 A, 10 mm stroke, about 5 N (sellers' figures)" },
    "JF-0530B-6V": { v: 6, r: 5.5, l: 0.006, ipull: 0.7, irel: 0.2, tin: 0.015, tout: 0.02, stroke: 10, duty: 0.5, use: "push-pull, 6 V, 1.1 A, 10 mm stroke (sellers' figures)" }
  };
  const solenoidModel = c => SOLENOIDS[c && c.params ? c.params.model : c] || SOLENOIDS["JF-0530B-12V"];
  const servoModel = c => SERVOS[c && c.params ? c.params.model : c] || SERVOS.SG90;
  // Buzzers. Active ones hold their own oscillator: DC in, a tone out (v, i: rated voltage and current,
  // vmin: where it starts, f: its tone). Passive ones are a coil (r, l) or a piezo disc (c) and sound at
  // the frequency they are driven with, loudest near f0
  const BUZZERS = {
    active5: { name: "Active buzzer 5 V", pn: "TMB12A05", active: true, v: 5, i: 0.03, vmin: 3.5, vmax: 8, f: 2300, use: "sounds on DC: 30 mA, 2.3 kHz, 85 dB" },
    active3: { name: "Active buzzer 3 V", pn: "TMB12A03", active: true, v: 3, i: 0.03, vmin: 2, vmax: 5, f: 2300, use: "sounds on DC: 30 mA, 2.3 kHz" },
    active12: { name: "Active buzzer 12 V", pn: "TMB12A12", active: true, v: 12, i: 0.03, vmin: 8, vmax: 15, f: 2300, use: "sounds on DC: 30 mA, 2.3 kHz" },
    passive16: { name: "Passive buzzer 16 Ω", pn: "magnetic, 12 mm", r: 16, l: 1.5e-3, f0: 2048, use: "the kits' one: needs tone(), and a transistor or 100 Ω in series" },
    passive42: { name: "Passive buzzer 42 Ω", pn: "CEM-1203(42)", r: 42, l: 3e-3, f0: 2048, use: "3.5 V, 35 mA, needs tone()" },
    piezo: { name: "Piezo disc 27 mm", pn: "piezo element", c: 20e-9, f0: 4600, use: "20 nF: needs tone(), takes almost no current" }
  };
  const buzzerModel = c => BUZZERS[c && c.params ? c.params.kind : c] || BUZZERS.active5;
  // chips a sketch talks to over a bus (sim-chips.js runs them): the drawing's pins by side, the pins'
  // numbers on the package (or on the breakout module's header), the footprint
  // open: pins that may stay unwired (an unused input or channel, a module's address pin with its own resistor)
  const BUS_CHIPS = {
    DS18B20: { name: "DS18B20 thermometer (1-Wire)", gnd: "GND", vdd: "VDD", left: ["DQ"], right: [], top: ["VDD"], bottom: ["GND"], w: 30, num: { GND: 1, DQ: 2, VDD: 3 }, fp: "TO-92-GDV", pkg: "TO-92", bus: "1-Wire",
      names: { DQ: "data (1-Wire), with 4.7 kΩ to the supply", VDD: "supply, 3.0–5.5 V", GND: "ground" } },
    MCP4725: { name: "MCP4725 DAC module (I²C)", gnd: "GND", vdd: "VDD", left: ["SCL", "SDA", "A0"], right: ["OUT"], top: ["VDD"], bottom: ["GND"], w: 40, num: { VDD: 1, GND: 2, SCL: 3, SDA: 4, A0: 5, OUT: 6 }, fp: "SIP-6", pkg: "module, 6-pin header", bus: "I²C", module: true, open: ["A0"],
      names: { OUT: "output, 0 … VDD", A0: "address bit: high adds 1 (open: low)", VDD: "supply and reference, 2.7–5.5 V" } },
    ADS1115: { name: "ADS1115 ADC module (I²C)", gnd: "GND", vdd: "VDD", left: ["A0", "A1", "A2", "A3"], right: ["SCL", "SDA", "ADDR", "ALRT"], top: ["VDD"], bottom: ["GND"], w: 40, num: { VDD: 1, GND: 2, SCL: 3, SDA: 4, ADDR: 5, ALRT: 6, A0: 7, A1: 8, A2: 9, A3: 10 }, fp: "SIP-10", pkg: "module, 10-pin header", bus: "I²C", module: true, open: ["A0", "A1", "A2", "A3", "ADDR", "ALRT"],
      names: { ADDR: "address: to GND 0x48, VDD 0x49, SDA 0x4A, SCL 0x4B", ALRT: "alert / ready (not simulated)", A0: "input 0", A1: "input 1", A2: "input 2", A3: "input 3", VDD: "supply, 2.0–5.5 V" } },
    INA219: { name: "INA219 current monitor module (I²C)", gnd: "GND", vdd: "VCC", left: ["VIN+", "VIN-"], right: ["SCL", "SDA"], top: ["VCC"], bottom: ["GND"], w: 40, num: { VCC: 1, GND: 2, SCL: 3, SDA: 4, "VIN-": 5, "VIN+": 6 }, fp: "SIP-6", pkg: "module, 6-pin header", bus: "I²C", module: true,
      names: { "VIN+": "from the supply (the shunt's high side)", "VIN-": "to the load; the bus voltage is read here", VCC: "supply, 3.0–5.5 V" } },
    PT2258: { name: "PT2258 6-channel volume control (I²C)", gnd: "GND", vdd: "VCC", left: ["IN1", "IN2", "IN3", "IN4", "IN5", "IN6", "SCL", "SDA"], right: ["OUT1", "OUT2", "OUT3", "OUT4", "OUT5", "OUT6", "CODE1", "CODE2"], top: ["VCC", "REF"], bottom: ["GND", "DGND"], w: 40,
      num: { IN1: 1, IN2: 2, IN3: 3, CODE2: 4, DGND: 5, SCL: 6, SDA: 7, IN4: 8, IN5: 9, IN6: 10, OUT6: 11, OUT5: 12, OUT4: 13, GND: 14, REF: 15, VCC: 16, CODE1: 17, OUT3: 18, OUT2: 19, OUT1: 20 }, fp: "DIP-20", pkg: "DIP-20", bus: "I²C", open: ["IN1", "IN2", "IN3", "IN4", "IN5", "IN6", "OUT1", "OUT2", "OUT3", "OUT4", "OUT5", "OUT6"],
      names: { REF: "half the supply: 10 µF to ground", CODE1: "address bit (to VCC: 1)", CODE2: "address bit (to VCC: 1)", VCC: "supply, 5–10 V (9 V typical)", DGND: "digital ground" } },
    PGA2311: { name: "PGA2311 stereo volume control (SPI)", gnd: "DGND", vdd: "VD+", left: ["VINL", "VINR", "CS", "SCLK", "SDI", "MUTE", "ZCEN"], right: ["VOUTL", "VOUTR", "SDO"], top: ["VA+", "VD+"], bottom: ["VA-", "AGNDL", "AGNDR", "DGND"], w: 40,
      num: { ZCEN: 1, CS: 2, SDI: 3, "VD+": 4, DGND: 5, SCLK: 6, SDO: 7, MUTE: 8, VINR: 9, AGNDR: 10, VOUTR: 11, "VA+": 12, "VA-": 13, VOUTL: 14, AGNDL: 15, VINL: 16 }, fp: "DIP-16", pkg: "DIP-16", bus: "SPI", open: ["SDO"],
      names: { ZCEN: "zero-crossing enable (high: changes wait for a zero crossing)", MUTE: "mute, active low (open: not muted)", SDO: "data out to the next chip (not simulated)", "VA+": "analogue supply, +5 V", "VA-": "analogue supply, −5 V", "VD+": "digital supply, +5 V", CS: "chip select, active low" } },
    AS5600: { name: "AS5600 magnetic angle sensor module (I²C)", gnd: "GND", vdd: "VCC", left: ["SCL", "SDA", "DIR"], right: ["OUT", "GPO"], top: ["VCC"], bottom: ["GND"], w: 40, num: { VCC: 1, OUT: 2, GND: 3, DIR: 4, SCL: 5, SDA: 6, GPO: 7 }, fp: "SIP-7", pkg: "module, 7-pin header", bus: "I²C", module: true, open: ["OUT", "GPO", "DIR"],
      names: { OUT: "analogue output: 0 … VCC over a turn", GPO: "programming pin (leave open)", DIR: "direction: low (or open) the angle grows clockwise, high anticlockwise", VCC: "supply, 3.3 V or 5 V" } },
    MCP4131: { name: "MCP4131 digital potentiometer (SPI)", gnd: "VSS", vdd: "VDD", left: ["CS", "SCK", "SDI"], right: ["P0A", "P0W", "P0B"], top: ["VDD"], bottom: ["VSS"], w: 40, num: { CS: 1, SCK: 2, SDI: 3, VSS: 4, P0A: 5, P0W: 6, P0B: 7, VDD: 8 }, fp: "DIP-8", pkg: "DIP-8", bus: "SPI", open: ["P0A", "P0W", "P0B"],
      names: { SDI: "data in (SDI/SDO: reading back is not simulated)", P0A: "terminal A (step 128)", P0W: "wiper", P0B: "terminal B (step 0)", VDD: "supply, 1.8–5.5 V", CS: "chip select, active low" } }
  };
  const busChip = c => BUS_CHIPS[c && c.params ? c.params.model : c] || BUS_CHIPS.DS18B20;
  // its pins on the drawing: left and right 20 apart, the supplies on top, the grounds below
  function busChipGeom(c) {
    const m = busChip(c), n = Math.max(m.left.length, m.right.length, 1), hh = n * 10 + 10, w = m.w, pins = [];
    const col = (list, x) => list.forEach((id, i) => pins.push({ id, x, y: -(list.length - 1) * 10 + i * 20, t: id.replace("-", "−"), name: (m.names && m.names[id]) || id }));
    col(m.left, -w - 10); col(m.right, w + 10);
    const row = (list, y) => list.forEach((id, i) => pins.push({ id, x: -(list.length - 1) * 10 + i * 20, y, t: id.replace("-", "−"), name: (m.names && m.names[id]) || (id === m.gnd ? "ground" : id) }));
    row(m.top, -hh - 10); row(m.bottom, hh + 10);
    return { box: [-w, -hh, w, hh], bbox: [-w - 10, -hh - 10, w + 10, hh + 10], pins };
  }
  // Inrush current limiters (NTC thermistors, Ametherm SL series): the cold resistance r25 (Ω) and
  // the largest steady current imax (A); r100 and r50 the makers' resistance when self-heated at
  // 100 % and 50 % of imax, from which ntcLaw() gives R = k·I^−n; the disc's diameter d and
  // largest thickness w, its lead pitch p and lead diameter (mm), straight leads (Vishay datasheets)
  const NTCS = {
    "SL10 5R003": { r25: 5, imax: 3, r100: 0.5, r50: 0.7, d: 10, w: 4, p: 5.1, lead: 0.5, use: "5 Ω, 3 A" },
    "SL22 10005": { r25: 10, imax: 5, r100: 0.18, r50: 0.44, d: 22, w: 5, p: 7.8, lead: 1, use: "10 Ω, 5 A" },
    "SL22 2R510": { r25: 2.5, imax: 10, r100: 0.04, r50: 0.1, d: 22, w: 6, p: 7.8, lead: 1, use: "2.5 Ω, 10 A" },
    "SL22 5R012": { r25: 5, imax: 12, r100: 0.05, r50: 0.12, d: 22, w: 6, p: 7.8, lead: 1, use: "5 Ω, 12 A" },
    "SL32 10015": { r25: 10, imax: 15, r100: 0.05, r50: 0.11, d: 31, w: 6, p: 7.8, lead: 1, use: "10 Ω, 15 A" },
    // Amphenol Thermometrics (GE) CL series: the makers' table of resistance under load at 50 % and 100 % of
    // the largest current; their sheet gives no lead pitch, 7.5 mm is the usual one for a Ø 20 mm disc
    "CL-11": { r25: 0.7, imax: 12, r100: 0.03, r50: 0.06, d: 19.56, w: 5.59, p: 7.5, lead: 1, use: "0.7 Ω, 12 A (Amphenol Thermometrics)" },
    "CL-21": { r25: 1.3, imax: 8, r100: 0.04, r50: 0.11, d: 13.97, w: 5.33, p: 7.5, lead: 1, use: "1.3 Ω, 8 A (Amphenol Thermometrics)" },
    "CL-30": { r25: 2.5, imax: 8, r100: 0.06, r50: 0.14, d: 19.56, w: 5.59, p: 7.5, lead: 1, use: "2.5 Ω, 8 A (Amphenol Thermometrics)" },
    "CL-40": { r25: 5, imax: 6, r100: 0.11, r50: 0.27, d: 19.56, w: 5.59, p: 7.5, lead: 1, use: "5 Ω, 6 A (Amphenol Thermometrics)" },
    "CL-50": { r25: 7, imax: 5, r100: 0.17, r50: 0.4, d: 19.56, w: 6.6, p: 7.5, lead: 1, use: "7 Ω, 5 A (Amphenol Thermometrics)" },
    "CL-60": { r25: 10, imax: 5, r100: 0.18, r50: 0.44, d: 19.56, w: 5.59, p: 7.5, lead: 1, use: "10 Ω, 5 A (Amphenol Thermometrics)" },
    "CL-70": { r25: 16, imax: 4, r100: 0.27, r50: 0.65, d: 19.56, w: 5.59, p: 7.5, lead: 1, use: "16 Ω, 4 A (Amphenol Thermometrics)" },
    "CL-80": { r25: 47, imax: 3, r100: 0.49, r50: 1.2, d: 19.56, w: 5.59, p: 7.5, lead: 1, use: "47 Ω, 3 A (Amphenol Thermometrics)" },
    "CL-90": { r25: 120, imax: 2, r100: 1.18, r50: 3.04, d: 23.62, w: 5.59, p: 7.5, lead: 1, use: "120 Ω, 2 A (Amphenol Thermometrics)" }
  };
  const ntcLaw = m => { const n = Math.log(m.r50 / m.r100) / Math.LN2; return { r25: m.r25, n, k: m.r100 * Math.pow(m.imax, n) }; };
  // Metal oxide varistors (TDK SIOV StandarD): the largest continuous voltages vrms and vdc, the
  // varistor voltage v1ma at 1 mA, the clamping voltage vc at the surge current ic (8/20 µs), the
  // typical capacitance at 1 kHz, the disc's diameter d and largest thickness w, its lead pitch p and
  // lead diameter (mm)
  const MOVS = {
    "S10K150": { vrms: 150, vdc: 200, v1ma: 240, vc: 395, ic: 25, c: 430e-12, d: 12, w: 4.4, p: 7.5, lead: 0.8, use: "for 120 V mains, Ø 10 mm" },
    "S07K275": { vrms: 275, vdc: 350, v1ma: 430, vc: 710, ic: 10, c: 110e-12, d: 9, w: 4.4, p: 5, lead: 0.6, use: "for 230 V mains, Ø 7 mm" },
    "S10K275": { vrms: 275, vdc: 350, v1ma: 430, vc: 710, ic: 25, c: 220e-12, d: 12, w: 5.0, p: 7.5, lead: 0.8, use: "for 230 V mains, Ø 10 mm" },
    "S14K275": { vrms: 275, vdc: 350, v1ma: 430, vc: 710, ic: 50, c: 440e-12, d: 15.5, w: 5.0, p: 7.5, lead: 0.8, use: "for 230 V mains, Ø 14 mm" },
    "S20K275": { vrms: 275, vdc: 350, v1ma: 430, vc: 710, ic: 100, c: 850e-12, d: 21.5, w: 5.4, p: 10, lead: 1, use: "for 230 V mains, Ø 20 mm" },
    "S14K385": { vrms: 385, vdc: 505, v1ma: 620, vc: 1025, ic: 50, c: 315e-12, d: 15.5, w: 5.9, p: 7.5, lead: 0.8, use: "for 230 V mains with margin, Ø 14 mm" }
  };
  // a varistor's curve as two opposed junctions: I = 1 mA at v1ma, rising α ≈ 35-fold per decade of
  // voltage around it (the slope nVt = v1ma/35), and a series resistance that brings the clamp
  // voltage at ic to vc
  const movModel = m => { const nvt = m.v1ma / 35, n = nvt / 0.025852, is = 1e-3 * Math.exp(-m.v1ma / nvt); return { n, is, rs: Math.max((m.vc - m.v1ma - nvt * Math.log(m.ic / 1e-3)) / m.ic, 0.01) }; };
  // Mains common-mode chokes, Schaffner RN series (datasheet "Common-mode Chokes RN series"): rated
  // current ln (A, at 40 °C), inductance per winding (mH) and resistance per winding (mΩ), both
  // measured at 10 kHz; the leakage (stray) inductance is typically 1 % of L. 300 V AC, DC to 400 Hz.
  // Windings 1-2 and 3-4, dotted at 1 and 3. Housings: pin spacing a (along a winding) and b
  // (between the windings), body l × w, height h, pin diameter (mm)
  const CMCHOKES = {
    "RN112-0.8-02-10M": { a: 0.8, l: 10e-3, r: 0.38, h: "RN112" },
    "RN112-1.2-02-6M8": { a: 1.2, l: 6.8e-3, r: 0.25, h: "RN112" },
    "RN114-1-02-15M": { a: 1, l: 15e-3, r: 0.37, h: "RN114" },
    "RN114-2-02-4M2": { a: 2, l: 4.2e-3, r: 0.1, h: "RN114" },
    "RN122-1-02-18M": { a: 1, l: 18e-3, r: 0.63, h: "RN122" },
    "RN122-2-02-6M8": { a: 2, l: 6.8e-3, r: 0.156, h: "RN122" },
    "RN122-4-02-3M3": { a: 4, l: 3.3e-3, r: 0.046, h: "RN122" },
    "RN142-1-02-33M": { a: 1, l: 33e-3, r: 0.81, h: "RN142" },
    "RN142-2-02-6M8": { a: 2, l: 6.8e-3, r: 0.192, h: "RN142" },
    "RN142-4-02-3M3": { a: 4, l: 3.3e-3, r: 0.067, h: "RN142" },
    "RN142-6-02-1M8": { a: 6, l: 1.8e-3, r: 0.02, h: "RN142" },
    "RN152-4-02-6M8": { a: 4, l: 6.8e-3, r: 0.087, h: "RN152" },
    "RN152-10-02-1M8": { a: 10, l: 1.8e-3, r: 0.014, h: "RN152" }
  };
  const CMC_HOUSINGS = {
    RN112: { a: 15, b: 10, h: 12.6, l: 17.7, w: 17.1, pin: 0.8 },
    RN114: { a: 20.1, b: 12.5, h: 13.2, l: 22.5, w: 21.5, pin: 0.8 },
    RN122: { a: 25, b: 15, h: 16.5, l: 28, w: 27, pin: 0.8 },
    RN142: { a: 30, b: 20, h: 19.7, l: 33.1, w: 32.5, pin: 0.8 },
    RN152: { a: 40, b: 15, h: 25, l: 43, w: 41.8, pin: 1.2 }
  };
  // Fuses, 5 × 20 mm (and 6.3 × 32 mm) glass cartridges: the ratings offered, and the nominal cold
  // resistance of each (Littelfuse 218 time-lag datasheet; log-log between ratings off the table)
  const FUSE_RATINGS = [0.1, 0.125, 0.16, 0.2, 0.25, 0.315, 0.4, 0.5, 0.63, 0.8, 1, 1.25, 1.6, 2, 2.5, 3.15, 4, 5, 6.3, 8, 10];
  function fuseCold(a) {
    const P = [[0.1, 8.95], [0.125, 4.41], [0.16, 2.44], [0.2, 1.6], [0.25, 1.05], [0.315, 0.848], [0.4, 0.535], [0.5, 0.37], [0.63, 0.275],
      [0.8, 0.073], [1, 0.055], [1.25, 0.042], [1.6, 0.032], [2, 0.029], [2.5, 0.022], [3.15, 0.017], [4, 0.013], [5, 0.01], [6.3, 0.0075], [8, 0.0059], [10, 0.0045]];
    a = Math.min(Math.max(+a || 1, P[0][0]), P[P.length - 1][0]);
    let k = 0; while (k < P.length - 2 && a > P[k + 1][0]) k++;
    const [[a0, r0], [a1, r1]] = [P[k], P[k + 1]];
    return Math.exp(Math.log(r0) + (Math.log(r1) - Math.log(r0)) * Math.log(a / a0) / Math.log(a1 / a0));
  }
  // jacks: their pins (tip +, ring R, sleeve −, the tip's switch contact SW that touches the tip
  // while no plug is in) and size
  const JACKS = {
    "TS-SW": { pins: ["+", "-", "SW"], size: "6.35", use: "6.35 mm mono, switched (guitar input)" },
    "TS": { pins: ["+", "-"], size: "6.35", use: "6.35 mm mono (speaker, line)" },
    "TRS": { pins: ["+", "R", "-"], size: "6.35", use: "6.35 mm stereo (headphones)" },
    "TRS-3.5": { pins: ["+", "R", "-"], size: "3.5", use: "3.5 mm stereo" },
    "RCA": { pins: ["+", "-"], size: "RCA", use: "RCA (phono) socket" },
    // the other sockets on a chassis: at lists each pin's place on the symbol and its name, tag the
    // word drawn in the box; mpn and rating from the makers' pages. XLR (IEC 61076-2-103, AES14):
    // pin 1 the shield, 2 hot, 3 cold; Neutrik DLX D-size solder-cup receptacles, 16 A 50 V a contact.
    // speakON NL4MPXX (the NL4MP's successor): poles 1+ 1− 2+ 2−, 25 A rms a contact. The 2.1 mm DC
    // socket of guitar pedals: the plug's centre pin (C, negative by the pedal convention), its
    // sleeve S, and the switch contact SW that rests on the sleeve with no plug in (it cuts the
    // battery's − when a plug goes in). Binding posts and banana sockets: a red and a black, 19 mm
    // (3/4") apart, so a dual banana plug fits
    "XLR-F": { pins: ["1", "2", "3"], size: "XLR", tag: "XLR", mpn: "Neutrik NC3FD-LX", rating: "16 A, 50 V", use: "XLR female, 3 pole (balanced input)",
      at: { 2: [-20, "pin 2, hot (+)"], 3: [0, "pin 3, cold (−)"], 1: [20, "pin 1, shield (ground)"] } },
    "XLR-M": { pins: ["1", "2", "3"], size: "XLR", tag: "XLR", mpn: "Neutrik NC3MD-LX", rating: "16 A, 50 V", use: "XLR male, 3 pole (balanced output)",
      at: { 2: [-20, "pin 2, hot (+)"], 3: [0, "pin 3, cold (−)"], 1: [20, "pin 1, shield (ground)"] } },
    "NL4": { pins: ["1+", "1-", "2+", "2-"], size: "NL4", tag: "NL4", mpn: "Neutrik NL4MPXX", rating: "25 A rms, 250 V", use: "speakON NL4, 4 pole (speaker output)",
      at: { "1+": [-20, "pole 1+ (speaker +)"], "1-": [-10, "pole 1− (speaker −)"], "2+": [10, "pole 2+ (second speaker or bi-amp)"], "2-": [20, "pole 2−"] } },
    "DC21": { pins: ["C", "S", "SW"], size: "2.1", tag: "DC", sw: "S", mpn: "", rating: "", use: "2.1 mm DC socket, switched (pedal power)",
      at: { C: [-20, "centre pin (− on pedals)"], SW: [-10, "switch (on the sleeve with no plug)"], S: [20, "sleeve (+ on pedals)"] } },
    "POSTS": { pins: ["+", "-"], size: "posts", tag: "+ −", mpn: "", rating: "", use: "5-way binding posts, red and black (speaker output)",
      at: { "+": [-20, "red post"], "-": [20, "black post"] } },
    "BANANA": { pins: ["+", "-"], size: "4 mm", tag: "4 mm", mpn: "", rating: "", use: "4 mm banana sockets, red and black",
      at: { "+": [-20, "red socket"], "-": [20, "black socket"] } }
  };
  JACKS["TS-SW"].sw = "+";
  // Amass XT power connectors (drone and RC batteries, chargers, ESCs; Amass catalogue and spec
  // sheets): series, M (male: pins) or F (female: sockets), mount (pw: right-angle on the board,
  // pb: upright on the board, v: the cable connector's solder cups pushed into the board, cable: on
  // a lead), current (A, ΔT < 85 K), voltage (V DC), the order code. Both contacts carry the
  // signs moulded on the housing; − is the contact at the chamfered end.
  const XTS = {
    "XT30PW-M": { s: "XT30", g: "M", mount: "pw", a: 20, v: 500, mpn: "XT30PW-M30.G.Y", use: "XT30 male, right-angle PCB" },
    "XT30PW-F": { s: "XT30", g: "F", mount: "pw", a: 20, v: 500, mpn: "XT30PW-F30.G.Y", use: "XT30 female, right-angle PCB" },
    "XT30UPB-M": { s: "XT30", g: "M", mount: "pb", a: 20, v: 500, mpn: "XT30UPB-M30.G.Y", use: "XT30 male, vertical PCB" },
    "XT30UPB-F": { s: "XT30", g: "F", mount: "pb", a: 20, v: 500, mpn: "XT30UPB-F30.G.Y", use: "XT30 female, vertical PCB" },
    "XT30U-M": { s: "XT30", g: "M", mount: "cable", a: 20, v: 500, mpn: "XT30U-M.G.Y", use: "XT30 male, on a lead (16 AWG)" },
    "XT30U-F": { s: "XT30", g: "F", mount: "cable", a: 20, v: 500, mpn: "XT30U-F.G.Y", use: "XT30 female, on a lead (16 AWG)" },
    "XT60PW-M": { s: "XT60", g: "M", mount: "pw", a: 35, v: 500, mpn: "XT60PW-M30.G.Y", use: "XT60 male, right-angle PCB" },
    "XT60PW-F": { s: "XT60", g: "F", mount: "pw", a: 35, v: 500, mpn: "XT60PW-F30.G.Y", use: "XT60 female, right-angle PCB" },
    "XT60-M": { s: "XT60", g: "M", mount: "v", a: 35, v: 500, mpn: "XT60-M.G.Y", use: "XT60 male, solder cups (lead or upright in the board)" },
    "XT60-F": { s: "XT60", g: "F", mount: "v", a: 35, v: 500, mpn: "XT60-F.G.Y", use: "XT60 female, solder cups (lead or upright in the board)" },
    "XT90PW-M": { s: "XT90", g: "M", mount: "pw", a: 45, v: 150, mpn: "XT90PW-M30.G.Y", use: "XT90 male, right-angle PCB" },
    "XT90PW-F": { s: "XT90", g: "F", mount: "pw", a: 45, v: 150, mpn: "XT90PW-F30.G.Y", use: "XT90 female, right-angle PCB" },
    "XT90H-M": { s: "XT90", g: "M", mount: "cable", a: 45, v: 500, mpn: "XT90H-M.G.Y", use: "XT90 male, on a lead (10 AWG)" },
    "XT90H-F": { s: "XT90", g: "F", mount: "cable", a: 45, v: 500, mpn: "XT90H-F.G.Y", use: "XT90 female, on a lead (10 AWG)" },
    "XT90S-F": { s: "XT90", g: "F", mount: "cable", a: 45, v: 500, mpn: "XT90S-F.G.Y", use: "XT90-S female, anti-spark, on a lead (10 AWG)", spark: true }
  };
  // Molex wire-to-board headers, one part per family (Molex's catalogue; the part numbers, pin counts and
  // heights checked against DigiKey's listings, 2026-12): name, the footprint family (board-core.js MOLEX_FP),
  // pitch (mm), rows (2: Molex numbers row by row, 1 … n/2 then n/2 + 1 … n), the pin counts made vertical (v)
  // and right-angle (ra), the current per pin (A, Molex's maximum with the thickest wire the crimp takes) and
  // voltage, the header's order number (Molex's 10-digit number; dashed: the old catalogue's form); derate: the
  // current per pin with every pin loaded, by pin count, where Molex prints one (Mini-Fit Jr.: catalogue page K-18,
  // 16 AWG, 9 A 2–3 circuits, 8 A 4–6, 7 A 7–10, 6 A 12–24; the same contacts in both mounts)
  const MOLEX_RANGE = (a, b, s) => Array.from({ length: Math.floor((b - a) / (s || 1)) + 1 }, (_, i) => a + i * (s || 1));
  const MOLEX_P2 = n => String(n).padStart(2, "0");
  const MOLEX = {
    kk254: { name: "KK 254", fp: "KK254", pitch: 2.54, rows: 1, v: MOLEX_RANGE(2, 16), ra: [...MOLEX_RANGE(2, 18), 20], a: 4, volts: 250,
      pn: (n, ra) => (ra ? `0022053${MOLEX_P2(n)}1` : `0022272${MOLEX_P2(n)}1`), series: ra => (ra ? "7478" : "6410"), use: "2.54 mm, signal and low current: fans, LEDs, pots, switches, sensors" },
    minifit: { name: "Mini-Fit Jr.", fp: "MINIFIT", pitch: 4.2, rows: 2, v: MOLEX_RANGE(2, 24, 2), ra: MOLEX_RANGE(2, 24, 2), a: 9, volts: 600, derate: n => (n <= 3 ? 9 : n <= 6 ? 8 : n <= 10 ? 7 : 6),
      pn: (n, ra) => (ra ? `0039300${MOLEX_P2(n)}0` : `0039281${MOLEX_P2(n)}3`), series: ra => (ra ? "5569" : "5566"), use: "4.2 mm, power: heaters, supply rails, transformer leads (the ATX connector's family)" },
    microfit: { name: "Micro-Fit 3.0", fp: "MICROFIT", pitch: 3, rows: 2, v: MOLEX_RANGE(2, 24, 2), ra: MOLEX_RANGE(2, 24, 2), a: 8.5, volts: 600,
      pn: (n, ra) => `043045${MOLEX_P2(n)}${ra ? "00" : "12"}`, series: () => "43045", use: "3 mm, compact power: supplies, motors, boards wired together" },
    kk396: { name: "KK 396", fp: "KK396", pitch: 3.96, rows: 1, v: MOLEX_RANGE(2, 18), ra: MOLEX_RANGE(2, 18), a: 7, volts: 250,
      pn: (n, ra) => `00266${ra ? "05" : "04"}${MOLEX_P2(n)}0`, series: ra => (ra ? "41792" : "41791"), use: "3.96 mm, power in a single row: heaters, mains to a board, speaker leads" },
    picoblade: { name: "PicoBlade", fp: "PICOBLADE", pitch: 1.25, rows: 1, v: MOLEX_RANGE(2, 15), ra: MOLEX_RANGE(2, 15), a: 1, volts: 125,
      pn: (n, ra) => `05304${ra ? "8" : "7"}${MOLEX_P2(n)}10`, series: ra => (ra ? "53048" : "53047"), use: "1.25 mm, miniature signal: displays, encoders, small sensors" },
    sl: { name: "SL", fp: "SL", pitch: 2.54, rows: 1, v: MOLEX_RANGE(2, 25), ra: MOLEX_RANGE(2, 25).filter(n => n !== 21), a: 3, volts: 250,
      pn: (n, ra) => `0705${ra ? "5" : "4"}3${String(n - 1).padStart(4, "0")}`, series: ra => (ra ? "70553" : "70543"), use: "2.54 mm, latched signal: a lead that must not shake loose" },
    // Mega-Fit: tin, black; vertical 76829-00nn (SD-76829-0100 p. 4), right-angle 76825-00nn (SD-76825-0100 p. 4);
    // 23.5 A a contact, 600 V (Molex's product summary for 76829-0004, p. 2)
    megafit: { name: "Mega-Fit", fp: "MEGAFIT", pitch: 5.7, rows: 2, v: MOLEX_RANGE(2, 12, 2), ra: MOLEX_RANGE(2, 12, 2), a: 23.5, volts: 600,
      pn: (n, ra) => `07682${ra ? "5" : "9"}00${MOLEX_P2(n)}`, series: ra => (ra ? "76825" : "76829"), use: "5.7 mm, high current: big supplies, heater banks, solid-state output stages" },
    // Ultra-Fit: the dual-row vertical header with kinked pins, tin, black, 172298-11nn (SD-172298-1000 p. 3); 14 A, 600 V
    // (Molex's Ultra-Fit flyer 987651-1008 p. 2). Vertical only: the dual-row right-angle 172316 is obsolete at DigiKey (2026-12)
    ultrafit: { name: "Ultra-Fit", fp: "ULTRAFIT", pitch: 3.5, rows: 2, v: MOLEX_RANGE(4, 16, 2), ra: [], a: 14, volts: 600,
      pn: n => `17229811${MOLEX_P2(n)}`, series: () => "172298", use: "3.5 mm, compact power between Micro-Fit and Mega-Fit (vertical only)" },
    // Milli-Grid: shrouded, dual side slots, 0.38 µm gold, black; vertical 87831-nn20 (SD-87831-0001), right-angle 87833-nn20
    // (SD-87833-0001), 4–50 circuits; 2 A a contact, 125 V (Molex's product summaries). Numbered in pairs across the rows
    // (zig: 1 and 2 in the first column, as an IDC header)
    milligrid: { name: "Milli-Grid", fp: "MILLIGRID", pitch: 2, rows: 2, zig: true, v: MOLEX_RANGE(4, 50, 2), ra: MOLEX_RANGE(4, 50, 2), a: 2, volts: 125,
      pn: (n, ra) => `08783${ra ? "3" : "1"}${MOLEX_P2(n)}20`, series: ra => (ra ? "87833" : "87831"), use: "2 mm, dense signal wiring: control boards, front panels" },
    // C-Grid III: shrouded, polarized, tin over nickel, black; straight 90130-11nn, right-angle 90130-31nn (style, plating 1,
    // circuits: SDA-90130 rev CA6), 6–68 circuits; 3 A a contact, 350 V (Molex's product summary for 90130-1112).
    // Numbered in pairs across the rows (zig)
    cgrid3: { name: "C-Grid III", fp: "CGRID3", pitch: 2.54, rows: 2, zig: true, v: MOLEX_RANGE(6, 68, 2), ra: MOLEX_RANGE(6, 68, 2), a: 3, volts: 350,
      pn: (n, ra) => `090130${ra ? "3" : "1"}1${MOLEX_P2(n)}`, series: ra => (ra ? "90130-31" : "90130-11"), use: "2.54 mm, latched dual-row signal: control and display boards" }
  };
  // a right-angle one only where the family makes it (Ultra-Fit: vertical only)
  const molexRA = p => !!(p && p.mount === "ra" && (MOLEX[p.family] || MOLEX.kk254).ra.length);
  // the pin count a Molex part has: the one set, else the nearest its family makes in that mount
  const molexPins = p => {
    const m = MOLEX[p && p.family] || MOLEX.kk254, list = m[molexRA(p) ? "ra" : "v"], n = +(p && p.pins) || 4;
    return list.includes(n) ? n : list.reduce((b, k) => (Math.abs(k - n) < Math.abs(b - n) ? k : b), list[0]);
  };
  // the current a pin of that header carries with all of them loaded (Molex's derating), else the family's rating
  const molexAmps = (m, n) => (m.derate ? m.derate(n) : m.a);
  // JFETs, SPICE NJF / PJF level 1: pinch-off vto (V, the gate-source voltage at which the channel
  // closes: negative N-channel, positive P-channel), beta (A/V², so IDSS = beta·vto²), lambda,
  // gate junction saturation current is (A), cgs / cgd (F) the datasheet's Ciss − Crss and Crss.
  // vto and beta from the datasheets' typical IDSS and transconductance at IDSS (gfs = 2·IDSS / |vto|):
  // the grades (2SK170 BL, 2SK30A Y) as named. v: V(BR)GSS, i: the current rating (A, the gate's forward current IGF), p: Ptot.
  const JFETS = {
    "J201": { pol: 1, vto: -0.8, beta: 1.0e-3, lambda: 2.25e-3, is: 1.1e-13, cgs: 4 * pf, cgd: 1.5 * pf, v: 40, i: 0.05, p: 0.35, pkg: "TO-92", use: "low-IDSS preamp, booster (IDSS 0.2–1 mA)" },
    "J113": { pol: 1, vto: -1.6, beta: 3.5e-3, lambda: 4e-3, is: 2e-13, cgs: 4 * pf, cgd: 3 * pf, v: 35, i: 0.05, p: 0.625, pkg: "TO-92", use: "switch, mute, current source (IDSS ≥ 2 mA)" },
    "J310": { pol: 1, vto: -4.0, beta: 2.5e-3, lambda: 3e-3, is: 2e-13, cgs: 4.3 * pf, cgd: 1.8 * pf, v: 25, i: 0.01, p: 0.35, pkg: "TO-92", use: "VHF, buffer, cascode (IDSS 24–60 mA)" },
    "2N5457": { pol: 1, vto: -2.0, beta: 0.75e-3, lambda: 2.3e-3, is: 1.8e-13, cgs: 3 * pf, cgd: 1.5 * pf, v: 25, i: 0.01, p: 0.31, pkg: "TO-92", use: "general audio, buffer (IDSS 1–5 mA)" },
    "MPF102": { pol: 1, vto: -2.5, beta: 1.0e-3, lambda: 2e-3, is: 3e-13, cgs: 4 * pf, cgd: 3 * pf, v: 25, i: 0.01, p: 0.35, pkg: "TO-92", use: "general audio, RF (IDSS 2–20 mA)" },
    "2SK170": { pol: 1, vto: -0.82, beta: 13.4e-3, lambda: 1.5e-3, is: 1e-12, cgs: 24 * pf, cgd: 6 * pf, v: 40, i: 0.01, p: 0.4, pkg: "TO-92", use: "low-noise MC / mic / phono input, BL (IDSS 6–12 mA)" },
    "LSK170B": { pol: 1, vto: -0.82, beta: 13.4e-3, lambda: 1.5e-3, is: 1e-12, cgs: 20 * pf, cgd: 5 * pf, v: 40, i: 0.01, p: 0.4, pkg: "TO-92", use: "low-noise input, 2SK170 replacement (IDSS 6–12 mA)" },
    "2SK30A": { pol: 1, vto: -2.0, beta: 0.5e-3, lambda: 5e-3, is: 1e-13, cgs: 5.6 * pf, cgd: 2.6 * pf, v: 50, i: 0.01, p: 0.1, pkg: "TO-92", use: "general audio, Y (IDSS 1.2–3 mA)" },
    "J175": { pol: -1, vto: 4.0, beta: 1.5e-3, lambda: 4e-3, is: 2e-13, cgs: 15 * pf, cgd: 5.5 * pf, v: 30, i: 0.05, p: 0.35, pkg: "TO-92", use: "P-channel switch, current source (IDSS 7–60 mA)" },
    "2N5460": { pol: -1, vto: 1.8, beta: 0.75e-3, lambda: 3e-3, is: 1.5e-13, cgs: 4 * pf, cgd: 1 * pf, v: 40, i: 0.01, p: 0.31, pkg: "TO-92", use: "P-channel general purpose (IDSS 1–5 mA)" },
    "2SJ74": { pol: -1, vto: 0.82, beta: 13.4e-3, lambda: 2e-3, is: 1e-12, cgs: 73 * pf, cgd: 32 * pf, v: 25, i: 0.01, p: 0.4, pkg: "TO-92", use: "low-noise, 2SK170 complement, BL (IDSS 6–12 mA)" },
    // 3.334.0: onsemi 2N5458, J111 / J112 (rDS(on) ≤ 30 / 50 Ω: IDSS high enough for it), BF245A/B/C (by
    // their VGS at 200 µA), BF256B (process 50, BF245's capacitances); Central 2N3819
    "2N5458": { pol: 1, vto: -3.5, beta: 0.49e-3, lambda: 2.3e-3, is: 1.8e-13, cgs: 3 * pf, cgd: 1.5 * pf, v: 25, i: 0.01, p: 0.31, pkg: "TO-92", use: "general audio, buffer (IDSS 2–9 mA)" },
    "J111": { pol: 1, vto: -6, beta: 3.3e-3, lambda: 4e-3, is: 2e-13, cgs: 5 * pf, cgd: 5 * pf, v: 35, i: 0.05, p: 0.35, pkg: "TO-92", use: "switch, mute, chopper (IDSS ≥ 20 mA, rDS(on) ≤ 30 Ω)" },
    "J112": { pol: 1, vto: -2.5, beta: 6.4e-3, lambda: 4e-3, is: 2e-13, cgs: 5 * pf, cgd: 5 * pf, v: 35, i: 0.05, p: 0.35, pkg: "TO-92", use: "switch, mute, chopper (IDSS ≥ 5 mA, rDS(on) ≤ 50 Ω)" },
    "BF245A": { pol: 1, vto: -1.7, beta: 1.38e-3, lambda: 3e-3, is: 2e-13, cgs: 2.3 * pf, cgd: 0.7 * pf, v: 30, i: 0.01, p: 0.35, pkg: "TO-92", use: "VHF, buffer, A grade (IDSS 2–6.5 mA)" },
    "BF245B": { pol: 1, vto: -3.1, beta: 1.04e-3, lambda: 3e-3, is: 2e-13, cgs: 2.3 * pf, cgd: 0.7 * pf, v: 30, i: 0.01, p: 0.35, pkg: "TO-92", use: "VHF, buffer, B grade (IDSS 6–15 mA)" },
    "BF245C": { pol: 1, vto: -5.9, beta: 0.52e-3, lambda: 3e-3, is: 2e-13, cgs: 2.3 * pf, cgd: 0.7 * pf, v: 30, i: 0.01, p: 0.35, pkg: "TO-92", use: "VHF, buffer, C grade (IDSS 12–25 mA)" },
    "BF256B": { pol: 1, vto: -3, beta: 1.06e-3, lambda: 3e-3, is: 2e-13, cgs: 2.3 * pf, cgd: 0.7 * pf, v: 30, i: 0.01, p: 0.35, pkg: "TO-92", use: "VHF, buffer (IDSS 6–13 mA)" },
    "2N3819": { pol: 1, vto: -3.5, beta: 0.82e-3, lambda: 4e-3, is: 2e-13, cgs: 4 * pf, cgd: 4 * pf, v: 25, i: 0.01, p: 0.36, pkg: "TO-92", use: "general purpose, RF (IDSS 2–20 mA)" },
    // USSR (rudatasheet.ru reference tables): pinch-off in the middle of the grade's range, IDSS = S·|vto|/2
    // from the middle of its transconductance S, inside the IDSS limits; Ciss, Crss the maxima;
    // v the gate-source maximum (КП103: drain-source), i the drain current
    "KP303V": { pol: 1, vto: -2.5, beta: 0.7e-3, lambda: 3e-3, is: 2e-13, cgs: 4 * pf, cgd: 2 * pf, v: 30, i: 0.02, p: 0.2, pkg: "TO-18", use: "КП303В (USSR), low-noise input (IDSS ≤ 5 mA)" },
    "KP303E": { pol: 1, vto: -4, beta: 0.75e-3, lambda: 3e-3, is: 2e-13, cgs: 4 * pf, cgd: 2 * pf, v: 30, i: 0.02, p: 0.2, pkg: "TO-18", use: "КП303Е (USSR), RF, buffer (IDSS ≤ 20 mA)" },
    "KP302A": { pol: 1, vto: -3, beta: 1.42e-3, lambda: 3e-3, is: 3e-13, cgs: 12 * pf, cgd: 8 * pf, v: 10, i: 0.024, p: 0.3, pkg: "TO-18", use: "КП302А (USSR), wideband, low-noise (IDSS ≤ 24 mA)" },
    "KP302B": { pol: 1, vto: -4.5, beta: 1.17e-3, lambda: 3e-3, is: 3e-13, cgs: 12 * pf, cgd: 8 * pf, v: 10, i: 0.043, p: 0.3, pkg: "TO-18", use: "КП302Б (USSR), switch, current source (IDSS ≤ 43 mA, rси ≤ 150 Ω)" },
    "KP307B": { pol: 1, vto: -2.5, beta: 1.5e-3, lambda: 3e-3, is: 2e-13, cgs: 3.5 * pf, cgd: 1.5 * pf, v: 27, i: 0.025, p: 0.25, pkg: "TO-18", use: "КП307Б (USSR), low-noise input (IDSS ≤ 15 mA)" },
    "KP307D": { pol: 1, vto: -3.5, beta: 1.29e-3, lambda: 3e-3, is: 2e-13, cgs: 3.5 * pf, cgd: 1.5 * pf, v: 27, i: 0.025, p: 0.25, pkg: "TO-18", use: "КП307Д (USSR), VHF, buffer (IDSS 8–24 mA)" },
    "KP307E": { pol: 1, vto: -1.2, beta: 2.08e-3, lambda: 3e-3, is: 2e-13, cgs: 3.5 * pf, cgd: 1.5 * pf, v: 27, i: 0.025, p: 0.25, pkg: "TO-18", use: "КП307Е (USSR), low-noise input (IDSS ≤ 5 mA)" },
    "KP103ZH": { pol: -1, vto: 1.2, beta: 0.63e-3, lambda: 5e-3, is: 2e-13, cgs: 12 * pf, cgd: 8 * pf, v: 10, i: 0.004, p: 0.012, pkg: "TO-18", use: "КП103Ж (USSR), P-channel low-noise (IDSS 0.35–3.8 mA)" },
    "KP103L": { pol: -1, vto: 3.5, beta: 0.37e-3, lambda: 5e-3, is: 2e-13, cgs: 12 * pf, cgd: 8 * pf, v: 12, i: 0.007, p: 0.066, pkg: "TO-18", use: "КП103Л (USSR), P-channel low-noise (IDSS 1.8–6.6 mA)" },
    "KP103M": { pol: -1, vto: 4.5, beta: 0.32e-3, lambda: 5e-3, is: 2e-13, cgs: 12 * pf, cgd: 8 * pf, v: 10, i: 0.012, p: 0.12, pkg: "TO-18", use: "КП103М (USSR), P-channel low-noise (IDSS 3–12 mA)" },
    // 3.341.0 (from the Toshiba / Linear Systems / NXP figures Andrey sent): each grade's middle IDSS (geometric) and
    // VGS(off) = 2·IDSS / |Yfs| from its typical Yfs at VGS = 0 (LSK389 and BF862: Yfs at 2 mA and 10 mA give β);
    // Ciss − Crss and Crss. The LSK389 is a matched dual: one half here, two parts for the pair. s: the turn-on rounded
    // over 10 mV, not the default 50 (their pinch-off is near half a volt, so the default would show at their bias)
    "2SK117-Y": { pol: 1, vto: -0.42, beta: 10.7e-3, lambda: 3e-3, is: 2e-13, cgs: 10 * pf, cgd: 3 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "low-noise audio input (NF 1 dB), Y (IDSS 1.2–3 mA)" },
    "2SK117-GR": { pol: 1, vto: -0.548, beta: 13.7e-3, lambda: 3e-3, is: 2e-13, cgs: 10 * pf, cgd: 3 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "low-noise audio input (NF 1 dB), GR (IDSS 2.6–6.5 mA)" },
    "2SK117-BL": { pol: 1, vto: -0.833, beta: 13.2e-3, lambda: 3e-3, is: 2e-13, cgs: 10 * pf, cgd: 3 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "low-noise audio input (NF 1 dB), BL (IDSS 6–14 mA)" },
    "2SK209-GR": { pol: 1, vto: -0.548, beta: 13.7e-3, lambda: 3e-3, is: 2e-13, cgs: 10 * pf, cgd: 3 * pf, v: 50, i: 0.01, p: 0.2, s: 0.01, pkg: "SOT-23", use: "the 2SK117 in SMD (SOT-23), GR (IDSS 2.6–6.5 mA)" },
    "2SK209-BL": { pol: 1, vto: -0.833, beta: 13.2e-3, lambda: 3e-3, is: 2e-13, cgs: 10 * pf, cgd: 3 * pf, v: 50, i: 0.01, p: 0.2, s: 0.01, pkg: "SOT-23", use: "the 2SK117 in SMD (SOT-23), BL (IDSS 6–14 mA)" },
    "2SK369-GR": { pol: 1, vto: -0.447, beta: 35.4e-3, lambda: 3e-3, is: 1e-12, cgs: 50 * pf, cgd: 15 * pf, v: 40, i: 0.01, p: 0.4, s: 0.01, pkg: "TO-92", use: "ultra-low noise MC / phono input (0.7 nV/√Hz), GR (IDSS 5–10 mA)" },
    "2SK369-BL": { pol: 1, vto: -0.566, beta: 35.3e-3, lambda: 3e-3, is: 1e-12, cgs: 50 * pf, cgd: 15 * pf, v: 40, i: 0.01, p: 0.4, s: 0.01, pkg: "TO-92", use: "ultra-low noise MC / phono input (0.7 nV/√Hz), BL (IDSS 8–16 mA)" },
    "2SK369-V": { pol: 1, vto: -0.761, beta: 35.4e-3, lambda: 3e-3, is: 1e-12, cgs: 50 * pf, cgd: 15 * pf, v: 40, i: 0.01, p: 0.4, s: 0.01, pkg: "TO-92", use: "ultra-low noise MC / phono input (0.7 nV/√Hz), V (IDSS 14–30 mA)" },
    "2SK246-GR": { pol: 1, vto: -3.3, beta: 0.377e-3, lambda: 3e-3, is: 2e-13, cgs: 6.8 * pf, cgd: 2.2 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "general purpose, CCS, cascode, GR (IDSS 2.6–6.5 mA), 2SJ103 pair" },
    "2SK246-BL": { pol: 1, vto: -5.6, beta: 0.292e-3, lambda: 3e-3, is: 2e-13, cgs: 6.8 * pf, cgd: 2.2 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "general purpose, CCS, cascode, BL (IDSS 6–14 mA), 2SJ103 pair" },
    "2SJ103-GR": { pol: -1, vto: 2.06, beta: 0.97e-3, lambda: 3e-3, is: 2e-13, cgs: 14.4 * pf, cgd: 3.6 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "P-channel general purpose, GR (IDSS 2.6–6.5 mA), 2SK246 pair" },
    "2SJ103-BL": { pol: -1, vto: 3.07, beta: 0.97e-3, lambda: 3e-3, is: 2e-13, cgs: 14.4 * pf, cgd: 3.6 * pf, v: 50, i: 0.01, p: 0.3, s: 0.01, pkg: "TO-92", use: "P-channel general purpose, BL (IDSS 6–14 mA), 2SK246 pair" },
    "LSK389A": { pol: 1, vto: -0.41, beta: 24.5e-3, lambda: 3e-3, is: 1e-12, cgs: 20 * pf, cgd: 5 * pf, v: 40, i: 0.01, p: 0.2, s: 0.01, pkg: "SOIC-8 dual", use: "low-noise matched dual (1.3 nV/√Hz), one half, A (IDSS 2.6–6.5 mA)" },
    "LSK389B": { pol: 1, vto: -0.589, beta: 24.5e-3, lambda: 3e-3, is: 1e-12, cgs: 20 * pf, cgd: 5 * pf, v: 40, i: 0.01, p: 0.2, s: 0.01, pkg: "SOIC-8 dual", use: "low-noise matched dual (1.3 nV/√Hz), one half, B (IDSS 6–12 mA)" },
    "LSK389C": { pol: 1, vto: -0.76, beta: 24.5e-3, lambda: 3e-3, is: 1e-12, cgs: 20 * pf, cgd: 5 * pf, v: 40, i: 0.01, p: 0.2, s: 0.01, pkg: "SOIC-8 dual", use: "low-noise matched dual (1.3 nV/√Hz), one half, C (IDSS 10–20 mA)" },
    "LSK389D": { pol: 1, vto: -0.96, beta: 24.5e-3, lambda: 3e-3, is: 1e-12, cgs: 20 * pf, cgd: 5 * pf, v: 40, i: 0.01, p: 0.2, s: 0.01, pkg: "SOIC-8 dual", use: "low-noise matched dual (1.3 nV/√Hz), one half, D (IDSS 17–30 mA)" },
    "BF862": { pol: 1, vto: -0.56, beta: 50.6e-3, lambda: 3e-3, is: 1e-12, cgs: 8.1 * pf, cgd: 1.9 * pf, v: 20, i: 0.01, p: 0.25, s: 0.01, pkg: "SOT-23", use: "0.8 nV/√Hz with Ciss 10 pF, SMD (IDSS 10–25 mA, 20 V max)" }
  };
  // Three-terminal regulators (Semi.reg): adj (LM317 family: vref between OUT and ADJ, iadj out of
  // ADJ, iq the minimum load, which flows to OUT) or fixed (78xx: vref = the output, iq to GND);
  // pol −1 the negative ones. g: the error amplifier's transconductance (A/V, the output resistance
  // is 1/g); ilim: short-circuit current; vdo + vsat·atanh(I/ilim): the dropout at a current I.
  // line: the line regulation, V of output per V of input (1.25e-4: an LM317's 0.01 %/V; the ripple
  // rejection, about 66 dB, 78 dB with ADJ bypassed). vmax: the input-output (adj) or input (fixed)
  // maximum; p: Ptot on a heatsink (TO-220, 25 °C case).
  const REGS = {
    "LM317": { adj: 1, pol: 1, vref: 1.25, iadj: 50e-6, iq: 3.5e-3, line: 1.25e-4, g: 200, ilim: 2.2, vdo: 1.45, vsat: 0.5, vmax: 40, p: 15, pkg: "TO-220", use: "adjustable positive, 1.2–37 V, 1.5 A" },
    "LM317L": { adj: 1, pol: 1, vref: 1.25, iadj: 50e-6, iq: 1.5e-3, line: 1.25e-4, g: 200, ilim: 0.2, vdo: 1.2, vsat: 0.4, vmax: 40, p: 0.625, pkg: "TO-92", use: "adjustable positive, 100 mA" },
    "LM338": { adj: 1, pol: 1, vref: 1.25, iadj: 45e-6, iq: 3.5e-3, line: 1.25e-4, g: 500, ilim: 8, vdo: 1.4, vsat: 0.6, vmax: 35, p: 25, pkg: "TO-220", use: "adjustable positive, 5 A (DC heaters)" },
    "LM337": { adj: 1, pol: -1, vref: 1.25, iadj: 65e-6, iq: 2.5e-3, line: 1.25e-4, g: 200, ilim: 2.2, vdo: 1.45, vsat: 0.5, vmax: 40, p: 15, pkg: "TO-220", use: "adjustable negative, −1.2 to −37 V, 1.5 A" },
    "LM1084": { adj: 1, pol: 1, vref: 1.25, iadj: 55e-6, iq: 5e-3, line: 1.875e-4, g: 500, ilim: 8, vdo: 0.9, vsat: 0.55, vmax: 29, p: 45, pkg: "TO-220", use: "adjustable low dropout, 5 A (1.3 V at 5 A)" },
    "LT1083": { adj: 1, pol: 1, vref: 1.25, iadj: 55e-6, iq: 5e-3, line: 1.875e-4, g: 500, ilim: 9.5, vdo: 1.0, vsat: 0.4, vmax: 30, p: 60, pkg: "TO-247", use: "adjustable low dropout, 7.5 A (1.3 V at 7.5 A): DC heaters, big low-voltage rails" },
    "LT1085": { adj: 1, pol: 1, vref: 1.25, iadj: 55e-6, iq: 5e-3, line: 1.875e-4, g: 400, ilim: 4, vdo: 1.0, vsat: 0.3, vmax: 30, p: 35, pkg: "TO-220", use: "adjustable low dropout, 3 A (1.3 V at 3 A)" },
    "TL783": { adj: 1, pol: 1, vref: 1.27, iadj: 83e-6, iq: 6e-3, line: 1.27e-5, g: 300, ilim: 0.9, vdo: 4.4, vsat: 8.3, vmax: 125, p: 40, pkg: "TO-220", use: "high voltage adjustable, 1.25–125 V, 700 mA" },
    "LR8": { adj: 1, pol: 1, vref: 1.2, iadj: 10e-6, iq: 0.5e-3, line: 1.2e-5, g: 20, ilim: 0.02, vdo: 11, vsat: 1, vmax: 450, p: 0.74, pkg: "TO-92", use: "high voltage adjustable, 1.2–440 V from up to 450 V, 10 mA" },
    // SET-pin regulators: SET sources iadj into one resistor to ground and OUT follows SET (vref 0)
    "LT3080": { adj: 1, pol: 1, vref: 0, iadj: 10e-6, iq: 0.3e-3, line: 3e-6, g: 100, ilim: 1.4, vdo: 1.15, vsat: 0.19, vmax: 36, p: 7, pkg: "SOT-223", use: "SET-pin LDO, 0–36 V, 1.1 A, Vout = 10 µA × Rset" },
    "LT3045": { adj: 1, pol: 1, vref: 0, iadj: 100e-6, iq: 0, line: 1e-6, g: 200, ilim: 0.7, vdo: 0.2, vsat: 0.06, vmax: 20, p: 1.5, pkg: "MSOP-12", use: "ultra-low-noise SET-pin LDO, 0–15 V, 500 mA, Vout = 100 µA × Rset" },
    "7805": { adj: 0, pol: 1, vref: 5, iq: 5e-3, line: 3e-4, g: 100, ilim: 2.2, vdo: 1.7, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed +5 V, 1.5 A" },
    "7809": { adj: 0, pol: 1, vref: 9, iq: 5e-3, line: 3e-4, g: 100, ilim: 2.2, vdo: 1.7, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed +9 V, 1.5 A" },
    "7812": { adj: 0, pol: 1, vref: 12, iq: 5e-3, line: 3e-4, g: 100, ilim: 2.2, vdo: 1.7, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed +12 V, 1.5 A" },
    "7815": { adj: 0, pol: 1, vref: 15, iq: 5e-3, line: 3e-4, g: 100, ilim: 2.2, vdo: 1.7, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed +15 V, 1.5 A" },
    "7824": { adj: 0, pol: 1, vref: 24, iq: 5e-3, line: 3e-4, g: 100, ilim: 2.2, vdo: 1.7, vsat: 0.4, vmax: 40, p: 15, pkg: "TO-220", use: "fixed +24 V, 1.5 A" },
    "78L05": { adj: 0, pol: 1, vref: 5, iq: 3e-3, line: 1e-3, g: 50, ilim: 0.14, vdo: 1.4, vsat: 0.3, vmax: 30, p: 0.625, pkg: "TO-92", use: "fixed +5 V, 100 mA" },
    "78L12": { adj: 0, pol: 1, vref: 12, iq: 3e-3, line: 1e-3, g: 50, ilim: 0.14, vdo: 1.4, vsat: 0.3, vmax: 35, p: 0.625, pkg: "TO-92", use: "fixed +12 V, 100 mA" },
    "7905": { adj: 0, pol: -1, vref: 5, iq: 3e-3, line: 3e-4, g: 100, ilim: 2.1, vdo: 1.1, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed −5 V, 1.5 A" },
    "7912": { adj: 0, pol: -1, vref: 12, iq: 3e-3, line: 3e-4, g: 100, ilim: 2.1, vdo: 1.1, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed −12 V, 1.5 A" },
    "7915": { adj: 0, pol: -1, vref: 15, iq: 3e-3, line: 3e-4, g: 100, ilim: 2.1, vdo: 1.1, vsat: 0.4, vmax: 35, p: 15, pkg: "TO-220", use: "fixed −15 V, 1.5 A" },
    // 3.341.0 (TI REF50xx, SBOS410O): precision series references, VIN to 18 V, 0.8 mA, ±10 mA (sourcing modelled),
    // 1 ppm/V line, 20 ppm/mA load, 25 mA short circuit, 0.2 V dropout; SOIC-8: VIN 2, GND 4, VOUT 6
    "REF5020": { adj: 0, pol: 1, vref: 2.048, iq: 0.8e-3, line: 2.048e-06, g: 24.41, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 102400, pkg: "SOIC-8", ref: 1, use: "precision reference 2.048 V, 0.05 %, 3 ppm/°C, ±10 mA" },
    "REF5025": { adj: 0, pol: 1, vref: 2.5, iq: 0.8e-3, line: 2.5e-06, g: 20.0, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 125000, pkg: "SOIC-8", ref: 1, use: "precision reference 2.5 V, 0.05 %, 3 ppm/°C, ±10 mA" },
    "REF5030": { adj: 0, pol: 1, vref: 3.0, iq: 0.8e-3, line: 3e-06, g: 16.67, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 150000, pkg: "SOIC-8", ref: 1, use: "precision reference 3 V, 0.05 %, 3 ppm/°C, ±10 mA" },
    "REF5040": { adj: 0, pol: 1, vref: 4.096, iq: 0.8e-3, line: 4.096e-06, g: 12.21, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 204800, pkg: "SOIC-8", ref: 1, use: "precision reference 4.096 V, 0.05 %, 3 ppm/°C, ±10 mA" },
    "REF5045": { adj: 0, pol: 1, vref: 4.5, iq: 0.8e-3, line: 4.5e-06, g: 11.11, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 225000, pkg: "SOIC-8", ref: 1, use: "precision reference 4.5 V, 0.05 %, 3 ppm/°C, ±10 mA" },
    "REF5050": { adj: 0, pol: 1, vref: 5.0, iq: 0.8e-3, line: 5e-06, g: 10.0, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 250000, pkg: "SOIC-8", ref: 1, use: "precision reference 5 V, 0.05 %, 3 ppm/°C, ±10 mA" },
    "REF5010": { adj: 0, pol: 1, vref: 10.0, iq: 0.8e-3, line: 1e-05, g: 5.0, ilim: 0.025, vdo: 0.2, vsat: 0.05, vmax: 18, p: 0.5, rdiv: 500000, pkg: "SOIC-8", ref: 1, use: "precision reference 10 V, 0.05 %, 3 ppm/°C, ±10 mA" }
  };
  // the engine's model of a regulator; a fixed one's internal divider draws about 1 mA
  const regModel = m => ({ adj: m.adj, pol: m.pol, vref: m.vref, line: m.line, iadj: m.iadj || 0, iq: m.iq, g: m.g, ilim: m.ilim, vdo: m.vdo, vsat: m.vsat, rdiv: m.rdiv || m.vref / 1e-3 });
  // Shunt references (Semi.shunt): vref (REF − A in regulation), gm (A/V, 1/gm the datasheet's
  // dynamic impedance |zKA|), imax: the cathode's current limit, rref: REF's bias (Iref at vref),
  // roff: K–A leakage off, v: the cathode's maximum, p: Ptot.
  // Heatsinks (3.337.0 → 3.338.0), the makers' thermal resistance to still air (75 °C rise for Aavid's).
  // kind "board": stands on the board behind a TO-220's tab (soldered pins or clipped), w across the
  // tab, d behind it, h its height (mm); "chassis": an extrusion the transistor is bolted to, w × h its
  // profile, l the length. src: Aavid's sheets (577202B, 529802B, 530002B); Fischer's tables (SK 104, SK 95)
  // and, where Fischer prints only a curve, its value by length as RS / Conrad list it (SK 08, SK 31, SK 85, SK 92)
  const HEATSINKS = {
    "577202B00000G": { maker: "Aavid", kind: "board", rth: 24.4, w: 13.2, d: 12.7, h: 19.05, use: "slim clip-on channel, TO-220" },
    "529802B02500G": { maker: "Aavid", kind: "board", rth: 3.7, w: 41.9, d: 25.4, h: 38.1, use: "radial fins, solder pins, TO-220" },
    "530002B02500G": { maker: "Aavid", kind: "board", rth: 2.6, w: 41.9, d: 25.4, h: 63.5, use: "radial fins, solder pins, TO-220, tall" },
    "SK 95 25": { maker: "Fischer", kind: "board", rth: 36, w: 12.6, d: 6.5, h: 25, use: "small finger, TO-220" },
    "SK 104 25,4": { maker: "Fischer", kind: "board", rth: 14, w: 34.9, d: 12.7, h: 25.4, use: "PCB extrusion, solder pins, TO-220" },
    "SK 104 38,1": { maker: "Fischer", kind: "board", rth: 11, w: 34.9, d: 12.7, h: 38.1, use: "PCB extrusion, solder pins, TO-220" },
    "SK 104 50,8": { maker: "Fischer", kind: "board", rth: 9, w: 34.9, d: 12.7, h: 50.8, use: "PCB extrusion, solder pins, TO-220" },
    "SK 104 63,5": { maker: "Fischer", kind: "board", rth: 8, w: 34.9, d: 12.7, h: 63.5, use: "PCB extrusion, solder pins, TO-220" },
    "SK 31 50": { maker: "Fischer", kind: "chassis", rth: 6.8, w: 50, h: 12, l: 50, use: "flat 50 × 12 mm profile, 50 mm" },
    "SK 08 50": { maker: "Fischer", kind: "chassis", rth: 2.3, w: 88, h: 35, l: 50, use: "88 × 35 mm profile, 50 mm" },
    "SK 92 50": { maker: "Fischer", kind: "chassis", rth: 1.75, w: 100, h: 40, l: 50, use: "100 × 40 mm profile, 50 mm" },
    "SK 92 75": { maker: "Fischer", kind: "chassis", rth: 1.25, w: 100, h: 40, l: 75, use: "100 × 40 mm profile, 75 mm" },
    "SK 92 100": { maker: "Fischer", kind: "chassis", rth: 1.0, w: 100, h: 40, l: 100, use: "100 × 40 mm profile, 100 mm" },
    "SK 85 37,5": { maker: "Fischer", kind: "chassis", rth: 1.35, w: 160, h: 40, l: 37.5, use: "160 × 40 mm profile, 37.5 mm" },
    "SK 85 50": { maker: "Fischer", kind: "chassis", rth: 1.3, w: 160, h: 40, l: 50, use: "160 × 40 mm profile, 50 mm" },
    "SK 85 75": { maker: "Fischer", kind: "chassis", rth: 1.1, w: 160, h: 40, l: 75, use: "160 × 40 mm profile, 75 mm" },
    "SK 85 100": { maker: "Fischer", kind: "chassis", rth: 0.9, w: 160, h: 40, l: 100, use: "160 × 40 mm profile, 100 mm" }
  };
  // a transistor's Cooling (params.thermal): the values as saved since 3.208.0, in plain words; parts given the same
  // heatsink number share one heatsink (their heat adds up on it)
  const COOLING = [["", "Fixed temperature (no self-heating)"], ["air", "Free air, heats itself"], ["hs1", "On heatsink 1"], ["hs2", "On heatsink 2"], ["hs3", "On heatsink 3"], ["hs4", "On heatsink 4"]];
  // the Heatsink lists (schematic and board): grouped board-standing and chassis, the best first in each, the
  // part number and °C/W in the label (the use in the hint)
  const heatsinkOptions = own => [["", own]].concat(Object.keys(HEATSINKS).sort((a, b) => HEATSINKS[a].rth - HEATSINKS[b].rth)
    .map(k => [k, `${HEATSINKS[k].maker} ${k} · ${HEATSINKS[k].rth} °C/W`, HEATSINKS[k].kind === "board" ? "Stands on the board" : "Chassis extrusion (bolted to the chassis)"]));
  // the largest heatsink thermal resistance that keeps the junction at tj (°C) with p (W) at ta: less the junction
  // to case and the 0.5 °C/W insulating pad
  const heatsinkNeeded = (p, rjc, ta, tj) => (p > 0 ? (tj - ta) / p - rjc - 0.5 : Infinity);
  const heatsinkLabel = k => { const m = HEATSINKS[k]; return m ? `${m.maker} ${k} · ${m.rth} °C/W, ${m.use}` : k; };
  // a transistor's heatsink to the air (°C/W): its catalogue heatsink's, else the Heatsink Rth field's, else 1.5
  const hsRsa = p => (HEATSINKS[p.hsm] ? HEATSINKS[p.hsm].rth : isFinite(p.hsr) && p.hsr > 0 ? +p.hsr : 1.5);
  const SHUNTS = {
    "TL431": { vref: 2.495, gm: 5, imax: 0.15, rref: 1.25e6, roff: 3.6e8, v: 36, p: 0.77, pkg: "TO-92", use: "adjustable shunt reference, 2.5–36 V, 1–100 mA" },
    // 3.337.0: TI LM4040 fixed references (two leads, K and A): fixed the voltage at 100 µA, zz the
    // dynamic impedance, iop the most it is specified for (15 mA; 25 mA absolute), izmin the least it needs (45 µA typical)
    "LM4040-2.0": { fixed: 2.048, vref: 2.048, zz: 0.3, gm: 3.333, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 3.048, p: 0.306, pkg: "SOT-23 / TO-92", use: "2.048 V fixed shunt reference (two-terminal), 45 µA–15 mA" },
    "LM4040-2.5": { fixed: 2.5, vref: 2.5, zz: 0.3, gm: 3.333, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 3.5, p: 0.306, pkg: "SOT-23 / TO-92", use: "2.5 V fixed shunt reference (two-terminal), 45 µA–15 mA" },
    "LM4040-3.0": { fixed: 3.0, vref: 3.0, zz: 0.4, gm: 2.5, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 4.0, p: 0.306, pkg: "SOT-23 / TO-92", use: "3 V fixed shunt reference (two-terminal), 45 µA–15 mA" },
    "LM4040-4.1": { fixed: 4.096, vref: 4.096, zz: 0.5, gm: 2.0, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 5.096, p: 0.306, pkg: "SOT-23 / TO-92", use: "4.096 V fixed shunt reference (two-terminal), 45 µA–15 mA" },
    "LM4040-5.0": { fixed: 5.0, vref: 5.0, zz: 0.5, gm: 2.0, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 6.0, p: 0.306, pkg: "SOT-23 / TO-92", use: "5 V fixed shunt reference (two-terminal), 45 µA–15 mA" },
    "LM4040-8.2": { fixed: 8.192, vref: 8.192, zz: 0.6, gm: 1.667, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 9.192, p: 0.306, pkg: "SOT-23 / TO-92", use: "8.192 V fixed shunt reference (two-terminal), 45 µA–15 mA" },
    "LM4040-10": { fixed: 10.0, vref: 10.0, zz: 0.7, gm: 1.429, imax: 0.025, iop: 15e-3, izmin: 45e-6, rref: 1e12, roff: 1e10, v: 11.0, p: 0.306, pkg: "SOT-23 / TO-92", use: "10 V fixed shunt reference (two-terminal), 45 µA–15 mA" }
  };
  // Current-regulator diodes (CRD: a JFET with its gate tied to its source, one case): the regulator
  // current i at the test voltage vt, the limiting (knee) voltage vk at which it has 0.8·i, the peak
  // operating voltage pov, the dynamic impedance zd (Ω), Ptot, capacitance. The model is that JFET:
  // pinch-off at vk/(1 − √0.2) (the square law's knee), beta from i, lambda from zd; reversed, the
  // gate–drain junction conducts like a diode (as the datasheets say: about 0.8 V)
  const CRDS = {
    J505: { i: 1e-3, vt: 25, vk: 0.9, pov: 50, zd: 2e6, p: 0.35, cj: 2.2e-12, maker: "Vishay / Linear Systems", pkg: "TO-92-2", use: "1.0 mA (0.8–1.2), 50 V" },
    "E-102": { i: 1e-3, vt: 10, vk: 1.7, pov: 100, zd: 1.8e6, p: 0.3, cj: 3e-12, maker: "Semitec", pkg: "DO-35", use: "1.0 mA (0.88–1.32), 100 V" }
  };
  const crdModel = m => { const v = m.vk / (1 - Math.sqrt(0.2)), lambda = 1 / (m.zd * m.i); return { vto: -v, beta: m.i / (v * v * (1 + lambda * m.vt)), lambda }; };
  // Three-terminal current source ICs (TI LM334): the sense voltage between R and V− that sets the
  // current (Iset = vref / Rset at 25 °C, rising tc per °C), the V+ to V− range, the current maximum
  const CCS_ICS = {
    LM334: { vref: 0.0677, tc: 0.00336, vmin: 1, vmax: 40, imax: 10e-3, p: 0.4, pkg: "TO-92", use: "adjustable current source, 1 µA–10 mA, 1–40 V" }
  };
  // Switched-capacitor voltage inverters (Renesas ICL7660, TI LM2662), DIP-8: the output source
  // resistance at the datasheet's capacitors (10 µF; 47 µF), the oscillator, the supply current
  // with no load, the supply range (LV open) and the largest output current
  const CHARGE_PUMPS = {
    ICL7660: { rout: 55, fosc: 10e3, iq: 170e-6, vmin: 3, vmax: 10, imax: 20e-3, cap: 10e-6, maker: "Renesas", use: "−V from 3–10 V, 55 Ω, 20 mA" },
    LM2662: { rout: 3.5, fosc: 20e3, iq: 1.3e-3, vmin: 3.5, vmax: 5.5, imax: 0.2, cap: 47e-6, maker: "TI", use: "−V from 3.5–5.5 V, 3.5 Ω, 200 mA" }
  };
  // Audio ICs of 3.280.0. The LM13700 dual OTA (TI): gm = IABC / (2 VT), 9600 µS at 500 µA, IABC up
  // to 2 mA, the output to within 0.8 / 0.6 V of the rails, the input bias current IABC / 1250, the
  // supply current 2.6 × IABC a channel, ±18 V
  const OTAS = { LM13700: { iabcMax: 2e-3, ib: 1 / 1250, iq: 2.6, dhi: 0.8, dlo: 0.6, vmax: 36, buf: 20e-3, use: "dual OTA, linearizing diodes, Darlington buffers" } };
  // THAT Corp. balanced line receivers (1240 series): the four resistors round the op-amp (R1 = R3
  // from the inputs, R2 = R4 to Sense / Ref: gain R2 / R1; ZIN differential 2 × R1, common mode
  // R1 + R2 = 18 kΩ), the op-amp's 12 V/µs, 8.6 MHz at 0 dB, the swing 2 V from the rails
  const DIFF_RX = {
    THAT1240: { r1: 9e3, r2: 9e3, db: 0, use: "0 dB" },
    THAT1243: { r1: 10.5e3, r2: 7.43e3, db: -3, use: "−3 dB" },
    THAT1246: { r1: 12e3, r2: 6e3, db: -6, use: "−6 dB (+6 dB with the inputs and Ref/Sense swapped)" }
  };
  const DIFF_RX_AMP = { a0: 1e5, gbw: 17e6, sr: 12e6, rin: 1e9, ib: 0, ro: 1, isc: 25e-3, isk: 25e-3, dhi: 2, dlo: 2, iq: 2e-3, cc: 10e-12 };
  // Microphone preamplifiers (3.337.0, TI and THAT datasheets): the three-op-amp instrumentation
  // amplifier inside. Each input amplifier has rf from its output to its RG pin, so the input stage's
  // gain is 1 + 2·rf/RG; the difference stage (rd in, ka·rd feedback, its Ref leg the same) takes ka of it:
  // G = ka·(1 + 2·rf/RG): INA217 / THAT1510 1 + 10k/RG, INA163 1 + 6k/RG, THAT1512 0.5 + 5k/RG.
  // gbwIn sets the input stage's bandwidth at high gain (the datasheet's at G = 100; THAT's, near
  // constant with gain, held to 100 MHz here), gbwOut the difference stage's (the G = 1 bandwidth);
  // ib each input's bias current, rin the differential input resistance, iq the whole chip's supply current.
  // pins: package pins by symbol pin (SNS: the INA163's output sense, pin 8, tied to VO)
  const MIC_PRE = {
    INA217: { rf: 5e3, rd: 10e3, ka: 1, gbwIn: 80e6, gbwOut: 6.8e6, sr: 15e6, ib: 2e-6, rin: 60e6, ro: 10, isc: 60e-3, dhi: 1.8, dlo: 1.8, iq: 10e-3, vmin: 9, vmax: 36, pkg: "DIP-8",
      pins: { RG1: "1", "IN-": "2", "IN+": "3", "V-": "4", REF: "5", OUT: "6", "V+": "7", RG2: "8" }, maker: "TI", use: "mic preamp, G = 1 + 10 kΩ/RG, 1.3 nV/√Hz (SSM2017 replacement)" },
    INA163: { rf: 3e3, rd: 10e3, ka: 1, gbwIn: 80e6, gbwOut: 6.8e6, sr: 15e6, ib: 2e-6, rin: 60e6, ro: 10, isc: 60e-3, dhi: 1.8, dlo: 1.8, iq: 10e-3, vmin: 9, vmax: 36, pkg: "SO-14",
      pins: { RG1: "3", "IN-": "4", "IN+": "5", "V-": "6", SNS: "8", OUT: "9", REF: "10", "V+": "11", RG2: "12" }, maker: "TI", use: "mic preamp, G = 1 + 6 kΩ/RG, 1 nV/√Hz, SO-14" },
    THAT1510: { rf: 5e3, rd: 5e3, ka: 1, gbwIn: 100e6, gbwOut: 30e6, sr: 19e6, ib: 4.8e-6, rin: 32e6, ro: 10, isc: 35e-3, dhi: 1.7, dlo: 1.7, iq: 6e-3, vmin: 10, vmax: 40, pkg: "DIP-8",
      pins: { RG1: "1", "IN-": "2", "IN+": "3", "V-": "4", REF: "5", OUT: "6", "V+": "7", RG2: "8" }, maker: "THAT Corp.", use: "mic preamp, G = 1 + 10 kΩ/RG (SSM2019's), 1 nV/√Hz" },
    THAT1512: { rf: 5e3, rd: 10e3, ka: 0.5, gbwIn: 100e6, gbwOut: 16.5e6, sr: 19e6, ib: 4.8e-6, rin: 37e6, ro: 10, isc: 35e-3, dhi: 1.7, dlo: 1.7, iq: 6e-3, vmin: 10, vmax: 40, pkg: "DIP-8",
      pins: { RG1: "1", "IN-": "2", "IN+": "3", "V-": "4", REF: "5", OUT: "6", "V+": "7", RG2: "8" }, maker: "THAT Corp.", use: "mic preamp, G = 0.5 + 5 kΩ/RG, quieter at low gain" }
  };
  // Class-D amplifier ICs (Texas Instruments), two BTL channels each: the engine's CLASSD half bridges (sim-engine.js).
  //   gains: the BTL gain choices, dB (rin: each input's resistance at that gain); inv: the output in antiphase to the
  //   input (TPA325x); rds: each output transistor, Ω; ilim: overcurrent limit, A; uvlo: PVCC undervoltage, V; uvdd: VDD
  //   (gate supply) undervoltage, V, where it has one; iq: PVCC idle current, idd: VDD's, A; fsw: switching frequencies, Hz;
  //   pins / pins2: channel 1 (.1) and 2 (.2); pkg the board footprint
  // pdmax: an estimate of what one channel may dissipate (W) with the PowerPAD on a heatsink (or, pad down, on a large copper area)
  const CLASSD_AMPS = {
    TPA3116D2: { pdmax: 6, gains: [20, 26, 32, 36], rin: { 20: 60e3, 26: 30e3, 32: 15e3, 36: 9e3 }, rds: 0.12, ilim: 7.5, uvlo: 4.2, iq: 0.032, fsw: [400e3, 500e3, 600e3, 1e6, 1.2e6], dmin: 0.03, dmax: 0.97,
      vmin: 4.5, vmax: 26, pkg: "HTSSOP-32", pout: "2 × 50 W into 4 Ω from 21 V (10 % THD), 2 × 30 W into 8 Ω from 24 V", pd: "DAD, the PowerPAD up for a heatsink on top",
      pins: { "IN+": "10", "IN-": "11", "OUT+": "23", "OUT-": "21", PVCC: "17,18,19,31,32", GND: "9,22,25,28" },
      pins2: { "IN+": "4", "IN-": "5", "OUT+": "29", "OUT-": "27", PVCC: "17,18,19,31,32", GND: "9,22,25,28" }, use: "class D, 2 × 50 W, 4.5–26 V" },
    TPA3118D2: { pdmax: 4, gains: [20, 26, 32, 36], rin: { 20: 60e3, 26: 30e3, 32: 15e3, 36: 9e3 }, rds: 0.12, ilim: 7.5, uvlo: 4.2, iq: 0.032, fsw: [400e3, 500e3, 600e3, 1e6, 1.2e6], dmin: 0.03, dmax: 0.97,
      vmin: 4.5, vmax: 26, pkg: "HTSSOP-32-EP", pout: "2 × 30 W into 8 Ω from 24 V (10 % THD)", pd: "DAP, the PowerPAD down: soldered to the board's ground copper",
      pins: { "IN+": "10", "IN-": "11", "OUT+": "23", "OUT-": "21", PVCC: "17,18,19,31,32", GND: "9,22,25,28,33" },
      pins2: { "IN+": "4", "IN-": "5", "OUT+": "29", "OUT-": "27", PVCC: "17,18,19,31,32", GND: "9,22,25,28,33" }, use: "class D, 2 × 30 W, 4.5–26 V, pad down" },
    TPA3255: { pdmax: 20, gains: [21.5], rin: { 21.5: 20e3 }, inv: true, rds: 0.085, ilim: 17, uvlo: 14.5, uvdd: 8.7, iq: 0.02, idd: 0.12, fsw: [450e3, 500e3, 600e3], dmin: 0.03, dmax: 0.97,
      vmin: 18, vmax: 53.5, pkg: "HTSSOP-44", pout: "2 × 315 W into 4 Ω from 51 V (10 % THD)", pd: "DDV, the PowerPAD up for a heatsink on top", vdd: true,
      pins: { "IN+": "5", "IN-": "6", "OUT+": "39,40", "OUT-": "35", PVCC: "29,30,31,36,37,38", GND: "12,13,25,26,33,34,41,42", VDD: "1,2,22" },
      pins2: { "IN+": "16", "IN-": "17", "OUT+": "32", "OUT-": "27,28", PVCC: "29,30,31,36,37,38", GND: "12,13,25,26,33,34,41,42", VDD: "1,2,22" }, use: "class D, 2 × 315 W, 18–53.5 V" },
    TPA3251: { pdmax: 12, gains: [20], rin: { 20: 24e3 }, inv: true, rds: 0.06, ilim: 14, uvlo: 10, uvdd: 9.5, iq: 0.02, idd: 0.12, fsw: [600e3, 500e3, 450e3], dmin: 0.03, dmax: 0.97,
      vmin: 12, vmax: 38, pkg: "HTSSOP-44", pout: "2 × 175 W into 4 Ω from 36 V (10 % THD)", pd: "DDV, the PowerPAD up for a heatsink on top", vdd: true,
      pins: { "IN+": "5", "IN-": "6", "OUT+": "39,40", "OUT-": "35", PVCC: "29,30,31,36,37,38", GND: "12,13,25,26,33,34,41,42", VDD: "1,2,22" },
      pins2: { "IN+": "16", "IN-": "17", "OUT+": "32", "OUT-": "27,28", PVCC: "29,30,31,36,37,38", GND: "12,13,25,26,33,34,41,42", VDD: "1,2,22" }, use: "class D, 2 × 175 W, 12–38 V" }
  };
  const classdOf = c => CLASSD_AMPS[c.params.model] || CLASSD_AMPS.TPA3116D2;
  // Motor driver ICs: DC motor bridges (sim-chips.js "MDRV" sets each output high, low or open from the inputs as the
  // maker's truth table does, and stamps the output transistors). From the makers' datasheets (2026-12):
  //   pins: [id, label, side (l r t b), package pin numbers, what it is]; pkg / smd: the board footprints (THT, SMD)
  //   logic: whose truth table; vs: the motor supply pin; vlog: a logic supply pin (with vlogMin), else the chip makes its own
  //   vil / vih: input thresholds, V (rel: shares of the logic supply); rpd: inputs' pull-downs, Ω (sleep: the sleep pin's)
  //   hs / ls: an output transistor on, { r: Ω, vd: V for the bipolar ones' saturation knee } (typical, 25 °C)
  //   imax: continuous current an output stands, A; ipk: its peak; ocp: overcurrent trip, A (retry after tRetry s, or
  //   latched until the input is toggled: latch); chop: current regulation ("sense": a bridge's sense pin to 0.2 V,
  //   "ilim": 64 kV / R on the ILIM pin), toff its off time; cs: current-sense output pin and its ratio k
  //   uv / uvOn: undervoltage off and on again (motor supply, or vlog with uvLog); ov: overvoltage
  //   iq: supply current running, A (iqLog: the logic supply's); isleep: asleep; rth: junction to air, K/W (rthc: to the case,
  //   where it goes on a heatsink); tsd: thermal shutdown, °C; tpd: input to output delay, s; dead: dead time, s; fpwm: top PWM rate
  const MOTOR_DRIVERS = {
    L293D: { maker: "Texas Instruments", sheet: "SLRS008D (2016)", use: "quad half-H, 4.5–36 V, 0.6 A, diodes inside", pkg: "DIP-16", smd: null, logic: "l293",
      pins: [["EN12", "1,2EN", "l", "1", "enable of drivers 1 and 2: high runs them, low leaves 1Y and 2Y open"], ["A1", "1A", "l", "2", "input of driver 1: 1Y follows it"], ["A2", "2A", "l", "7", "input of driver 2"],
        ["EN34", "3,4EN", "l", "9", "enable of drivers 3 and 4"], ["A3", "3A", "l", "10", "input of driver 3"], ["A4", "4A", "l", "15", "input of driver 4"],
        ["Y1", "1Y", "r", "3", "output 1"], ["Y2", "2Y", "r", "6", "output 2"], ["Y3", "3Y", "r", "11", "output 3"], ["Y4", "4Y", "r", "14", "output 4"],
        ["VCC1", "VCC1", "t", "16", "logic supply, 4.5–7 V (5 V)"], ["VCC2", "VCC2", "t", "8", "motor supply, VCC1 to 36 V"], ["GND", "GND", "b", "4,5,12,13", "ground and heatsink: solder all four pins to a ground copper area"]],
      vs: "VCC2", vlog: "VCC1", vlogMin: 4.5, vil: 1.5, vih: 2.3, hs: { r: 0.67, vd: 1.0 }, ls: { r: 0.5, vd: 0.9 }, imax: 0.6, ipk: 1.2, vmax: 36, uv: 4.5,
      iq: 0.008, iqLog: 0.02, rth: 36.4, tsd: 150, tpd: 800e-9, fpwm: 5e3, diodes: "inside (1.3 V at 0.6 A)" },
    L298: { maker: "STMicroelectronics", sheet: "DS0218 rev 5 (2023)", use: "dual full bridge, to 46 V, 2 A a bridge, Multiwatt15", pkg: "TO-220-15S", smd: null, logic: "l298",
      pins: [["ENA", "ENA", "l", "6", "enable of bridge A: high runs it, low leaves OUT1 and OUT2 open (PWM here sets the speed)"], ["IN1", "IN1", "l", "5", "bridge A: high puts OUT1 on VS, low on SENSE A"], ["IN2", "IN2", "l", "7", "bridge A: OUT2"],
        ["ENB", "ENB", "l", "11", "enable of bridge B"], ["IN3", "IN3", "l", "10", "bridge B: OUT3"], ["IN4", "IN4", "l", "12", "bridge B: OUT4"],
        ["OUT1", "OUT1", "r", "2", "bridge A output"], ["OUT2", "OUT2", "r", "3", "bridge A output"], ["OUT3", "OUT3", "r", "13", "bridge B output"], ["OUT4", "OUT4", "r", "14", "bridge B output"],
        ["VS", "VS", "t", "4", "motor supply, to 46 V (100 nF to ground at the pin)"], ["VSS", "VSS", "t", "9", "logic supply, 4.5–7 V (100 nF to ground)"],
        ["SENA", "SENSE A", "b", "1", "bridge A's lower transistors' emitters: to ground, or through a sense resistor (to 2 V)"], ["GND", "GND", "b", "8", "ground (the tab)"], ["SENB", "SENSE B", "b", "15", "bridge B's sense"]],
      vs: "VS", vlog: "VSS", vlogMin: 4.5, vil: 1.5, vih: 2.3, hs: { r: 0.65, vd: 0.7 }, ls: { r: 0.5, vd: 0.7 }, imax: 2, ipk: 3, vmax: 46, uv: 4.8,
      sense: { OUT1: "SENA", OUT2: "SENA", OUT3: "SENB", OUT4: "SENB" }, iq: 0.03, iqLog: 0.015, rth: 35, rthc: 3, tsd: 130, tpd: 2e-6, fpwm: 25e3, diodes: "none: four fast diodes from each output to VS and to ground are needed" },
    L6203: { maker: "STMicroelectronics", sheet: "L6201/L6202/L6203 (2003)", use: "DMOS full bridge, 12–48 V, 4 A, Multiwatt11", pkg: "TO-220-11S", smd: null, logic: "l6203",
      pins: [["IN1", "IN1", "l", "5", "high puts OUT1 on VS, low on SENSE"], ["IN2", "IN2", "l", "7", "OUT2"], ["EN", "ENABLE", "l", "11", "high runs the bridge, low turns every transistor off"],
        ["OUT1", "OUT1", "r", "3", "output 1"], ["OUT2", "OUT2", "r", "1", "output 2"],
        ["VS", "VS", "t", "2", "motor supply, 12–48 V"], ["BOOT1", "BOOT1", "t", "4", "bootstrap: 15 nF to OUT1"], ["BOOT2", "BOOT2", "t", "8", "bootstrap: 15 nF to OUT2"], ["VREF", "VREF", "t", "9", "the chip's own 13.5 V: 220 nF to ground"],
        ["SENSE", "SENSE", "b", "10", "the lower transistors' sources: to ground, or through a sense resistor"], ["GND", "GND", "b", "6", "ground (the tab)"]],
      vs: "VS", vil: 0.8, vih: 2.0, hs: { r: 0.3 }, ls: { r: 0.3 }, imax: 4, ipk: 5, vmax: 48, vmin: 12, uv: 8,
      sense: { OUT1: "SENSE", OUT2: "SENSE" }, iq: 0.01, rth: 35, rthc: 3, tsd: 150, tpd: 400e-9, dead: 100e-9, fpwm: 100e3, diodes: "the DMOS body diodes (1.35 V at 3 A)" },
    TB6612FNG: { maker: "Toshiba", sheet: "TB6612FNG datasheet (2012-11-01)", use: "dual bridge, 2.5–13.5 V, 1.2 A a bridge, SSOP-24", pkg: null, smd: "SSOP-24", logic: "tb6612",
      pins: [["AIN1", "AIN1", "l", "21", "bridge A input 1"], ["AIN2", "AIN2", "l", "22", "bridge A input 2"], ["PWMA", "PWMA", "l", "23", "bridge A PWM: high drives, low brakes (the speed)"],
        ["BIN1", "BIN1", "l", "17", "bridge B input 1"], ["BIN2", "BIN2", "l", "16", "bridge B input 2"], ["PWMB", "PWMB", "l", "15", "bridge B PWM"], ["STBY", "STBY", "l", "19", "standby when low: every output open, 1 µA"],
        ["AO1", "AO1", "r", "1,2", "bridge A output 1"], ["AO2", "AO2", "r", "5,6", "bridge A output 2"], ["BO1", "BO1", "r", "11,12", "bridge B output 1"], ["BO2", "BO2", "r", "7,8", "bridge B output 2"],
        ["VM", "VM", "t", "13,14,24", "motor supply, 2.5–13.5 V"], ["VCC", "VCC", "t", "20", "logic supply, 2.7–5.5 V"], ["GND", "GND", "b", "3,4,9,10,18", "ground (PGND1, PGND2 and GND)"]],
      vs: "VM", vlog: "VCC", vlogMin: 2.2, uvLog: 1.9, rel: true, vil: 0.3, vih: 0.7, rpd: 200e3, hs: { r: 0.25 }, ls: { r: 0.25 }, imax: 1.2, ipk: 3.2, vmax: 13.5, uv: 2.5,
      iq: 0, iqLog: 1.3e-3, isleep: 1e-6, rth: 160, tsd: 175, tpd: 300e-9, dead: 230e-9, fpwm: 100e3, diodes: "inside (1 V at 1 A)" },
    DRV8833: { maker: "Texas Instruments", sheet: "SLVSAR1E (2015)", use: "dual bridge, 2.7–10.8 V, 1.5 A a bridge, PowerPAD", pkg: null, smd: "HTSSOP-16-EP", logic: "in2", sleep: "nSLEEP", fault: "nFAULT",
      pins: [["AIN1", "AIN1", "l", "16", "bridge A: AOUT1"], ["AIN2", "AIN2", "l", "15", "bridge A: AOUT2"], ["BIN1", "BIN1", "l", "9", "bridge B: BOUT1"], ["BIN2", "BIN2", "l", "10", "bridge B: BOUT2"], ["nSLEEP", "nSLEEP", "l", "1", "low: asleep, every output open (1.6 µA)"],
        ["AOUT1", "AOUT1", "r", "2", "bridge A output 1"], ["AOUT2", "AOUT2", "r", "4", "bridge A output 2"], ["BOUT1", "BOUT1", "r", "7", "bridge B output 1"], ["BOUT2", "BOUT2", "r", "5", "bridge B output 2"], ["nFAULT", "nFAULT", "r", "8", "open drain, low on overcurrent, overheating or undervoltage"],
        ["VM", "VM", "t", "12", "motor supply, 2.7–10.8 V (10 µF)"], ["VCP", "VCP", "t", "11", "charge pump: 10 nF to VM"], ["VINT", "VINT", "t", "14", "internal supply: 2.2 µF to ground"],
        ["AISEN", "AISEN", "b", "3", "bridge A's return: to ground, or a sense resistor (the current is held to 0.2 V across it)"], ["BISEN", "BISEN", "b", "6", "bridge B's return"], ["GND", "GND", "b", "13,17", "ground and the PowerPAD"]],
      vs: "VM", vil: 0.7, vih: 2.0, sleepVil: 0.5, sleepVih: 2.5, rpd: 150e3, rpdSleep: 500e3, hs: { r: 0.2 }, ls: { r: 0.16 }, imax: 1.5, ipk: 2, vmax: 10.8, uv: 2.6, uvOn: 2.7,
      ocp: 3.3, tRetry: 1.35e-3, chop: "sense", vtrip: 0.2, toff: 20e-6, sense: { AOUT1: "AISEN", AOUT2: "AISEN", BOUT1: "BISEN", BOUT2: "BISEN" },
      iq: 1.7e-3, isleep: 1.6e-6, rth: 40.5, tsd: 160, tpd: 1.1e-6, dead: 450e-9, fpwm: 50e3, diodes: "the FETs' body diodes" },
    DRV8871: { maker: "Texas Instruments", sheet: "SLVSCY9B (2016)", use: "bridge, 6.5–45 V, 3.6 A peak, current limit, PowerPAD", pkg: null, smd: "HSOP-8-EP", logic: "in2",
      pins: [["IN1", "IN1", "l", "3", "high puts OUT1 on VM (both low a millisecond: asleep)"], ["IN2", "IN2", "l", "2", "OUT2"], ["ILIM", "ILIM", "l", "4", "a resistor to ground sets the current limit: 64 kV / R (15 kΩ or more)"],
        ["OUT1", "OUT1", "r", "6", "output 1"], ["OUT2", "OUT2", "r", "8", "output 2"],
        ["VM", "VM", "t", "5", "motor supply, 6.5–45 V (0.1 µF and bulk)"], ["GND", "GND", "b", "1,7,9", "ground, power ground and the PowerPAD"]],
      vs: "VM", vil: 0.5, vih: 1.5, rpd: 100e3, hs: { r: 0.307 }, ls: { r: 0.258 }, imax: 2, ipk: 3.6, vmax: 45, uv: 6.1, uvOn: 6.3,
      ocp: 4.5, tRetry: 3e-3, chop: "ilim", toff: 25e-6, iq: 3e-3, isleep: 10e-6, tsleep: 1e-3, rth: 41.1, tsd: 175, tpd: 0.7e-6, dead: 220e-9, fpwm: 200e3, diodes: "the FETs' body diodes (0.8 V at 1 A)" },
    BTS7960B: { maker: "Infineon", sheet: "BTS 7960 Rev 1.1 (2004)", use: "half bridge, 5.5–27.5 V, 43 A limit, TO-263-7", pkg: null, smd: "TO-263-7", logic: "bts", half: true,
      pins: [["IN", "IN", "l", "2", "high: the upper switch on (OUT to VS), low: the lower one (OUT to GND)"], ["INH", "INH", "l", "3", "low: asleep, both switches off (7 µA)"], ["SR", "SR", "l", "5", "slew rate: a resistor to ground (0 to 51 kΩ) slows the switching"],
        ["OUT", "OUT", "r", "4,8", "output (pin 4 and the tab)"], ["IS", "IS", "r", "6", "current sense: the upper switch's current / 8500 (a resistor to ground), 4.5 mA on a fault"],
        ["VS", "VS", "t", "7", "supply, 5.5–27.5 V (470 nF at the pin)"], ["GND", "GND", "b", "1", "ground"]],
      vs: "VS", vil: 1.4, vih: 1.6, vihInh: 1.75, rpd: 175e3, hs: { r: 0.007 }, ls: { r: 0.009 }, imax: 40, ipk: 60, vmax: 27.5, uv: 5.4, uvOn: 5.5, ov: 28.8,
      ilimHs: 60, ilimLs: 43, tcl: 115e-6, cs: "IS", k: 8500, ifault: 4.5e-3, iq: 2e-3, isleep: 7e-6, rth: 35, rthc: 1.0, tsd: 175, tpd: 3e-6, fpwm: 25e3, diodes: "the switches' body diodes (0.8 V at 9 A), freewheeling is active" },
    "VNH2SP30-E": { maker: "STMicroelectronics", sheet: "DocID10832 Rev 10 (2017)", use: "full bridge, 5.5–16 V, 30 A, MultiPowerSO-30", pkg: null, smd: "MPSO-30", logic: "vnh",
      pins: [["INA", "INA", "l", "5", "high: OUTA to VCC, low: OUTA to ground"], ["INB", "INB", "l", "11", "OUTB"], ["PWM", "PWM", "l", "8", "low turns both lower switches off (the speed, to 20 kHz)"],
        ["ENA", "ENA/DIAGA", "l", "6", "open drain: pull up (3.3 kΩ) to run half A; the chip pulls it low on a fault"], ["ENB", "ENB/DIAGB", "l", "10", "half B's enable and fault"],
        ["OUTA", "OUTA", "r", "1,25,30,32", "output A (three pins and its slug)"], ["OUTB", "OUTB", "r", "15,16,21,33", "output B"], ["CS", "CS", "r", "9", "current sense: the output current / 11370 into a resistor to ground"],
        ["VCC", "VCC", "t", "3,13,23,31", "supply, 5.5–16 V (three pins and the large slug)"], ["GND", "GND", "b", "18,19,20,26,27,28", "GNDA and GNDB: join them"]],
      vs: "VCC", vil: 1.25, vih: 3.25, rpd: 0, hs: { r: 0.014 }, ls: { r: 0.005 }, imax: 30, ipk: 50, vmax: 16, uv: 5.5, uvOn: 5.5, ov: 19,
      ilimHs: 50, latch: true, cs: "CS", k: 11370, iq: 5e-3, isleep: 12e-6, rth: 30, rthc: 1.5, tsd: 175, tpd: 10e-6, fpwm: 20e3, ens: true, diodes: "the switches' body diodes (0.8 V at 15 A)" },
    "VNH5019A-E": { maker: "STMicroelectronics", sheet: "DocID15701 Rev 11 (2017)", use: "full bridge, 5.5–24 V, 30 A, 3 V logic, MultiPowerSO-30", pkg: null, smd: "MPSO-30", logic: "vnh",
      pins: [["INA", "INA", "l", "4", "high: OUTA to VCC, low: OUTA to ground"], ["INB", "INB", "l", "10", "OUTB"], ["PWM", "PWM", "l", "7", "low turns both lower switches off (the speed, to 20 kHz)"],
        ["ENA", "ENA/DIAGA", "l", "5", "open drain: pull up (3.3 kΩ) to run half A; the chip pulls it low on a fault"], ["ENB", "ENB/DIAGB", "l", "9", "half B's enable and fault"], ["CSDIS", "CS_DIS", "l", "6", "high turns the current sense off"],
        ["OUTA", "OUTA", "r", "1,25,30,32", "output A (three pins and its slug)"], ["OUTB", "OUTB", "r", "15,16,21,33", "output B"], ["CS", "CS", "r", "8", "current sense: the output current / 7000 into a resistor to ground"],
        ["VCC", "VCC", "t", "3,13,23,31", "supply, 5.5–24 V (three pins and the large slug)"], ["VBAT", "VBAT", "t", "12", "battery side of the reverse-battery MOSFET (or join it to VCC)"], ["CP", "CP", "t", "11", "charge pump to that MOSFET's gate"],
        ["GND", "GND", "b", "18,19,20,26,27,28", "GNDA and GNDB: join them"]],
      vs: "VCC", vil: 0.9, vih: 2.1, rpd: 0, hs: { r: 0.012 }, ls: { r: 0.006 }, imax: 30, ipk: 50, vmax: 24, uv: 4.5, uvOn: 5.0, ov: 27,
      ilimHs: 50, ilimLs: 115, latch: true, cs: "CS", csDis: "CSDIS", k: 7000, iq: 4e-3, isleep: 10e-6, rth: 30, rthc: 1.7, tsd: 175, tpd: 10e-6, fpwm: 20e3, ens: true, diodes: "the switches' body diodes (0.6 V at 15 A, hot)" }
  };
  const mdrvOf = c => MOTOR_DRIVERS[c && c.params && c.params.model] || MOTOR_DRIVERS.DRV8833;
  // the symbol: inputs down the left, outputs down the right (20 apart), supplies along the top, grounds and sense along the bottom
  function mdrvGeom(m) {
    const side = s => m.pins.filter(p => p[2] === s), L = side("l"), R = side("r"), T = side("t"), Bm = side("b");
    const rows = Math.max(L.length, R.length), cols = Math.max(T.length, Bm.length, 3);
    const lab = list => Math.max(0, ...list.map(p => p[1].length)) * 4.3 + 11, hh = rows * 10 + 10, hw = Math.ceil(Math.max(40, cols * 10 + 10, lab(L), lab(R)) / 10) * 10, pins = [];
    const col = (list, y, s) => list.forEach((p, i) => pins.push({ id: p[0], x: (i - (list.length - 1) / 2) * 20, y, t: p[1], name: `${p[1]} (${p[4]})`, side: s }));
    L.forEach((p, i) => pins.push({ id: p[0], x: -hw - 10, y: -hh + 20 + i * 20, t: p[1], name: `${p[1]} (${p[4]})`, side: "l" }));
    R.forEach((p, i) => pins.push({ id: p[0], x: hw + 10, y: -hh + 20 + i * 20, t: p[1], name: `${p[1]} (${p[4]})`, side: "r" }));
    col(T, -hh - 10, "t"); col(Bm, hh + 10, "b");
    return { pins, box: [-hw, -hh, hw, hh], bbox: [-hw - 10, -hh - 10, hw + 10, hh + 10] };
  }
  // sensorless BLDC drivers (TI DRV10983, SLVSCP6H 2020): pins [id, label, side, package pins, hint]; the EEPROM's
  // defaults (Table 8) decoded in sim-chips.js drv10983(). Package: HTSSOP-24 PowerPAD (TI PWP), the pad pin 25, ground
  const BLDC_DRIVERS = {
    DRV10983: { maker: "Texas Instruments", sheet: "SLVSCP6H (2020)", use: "sensorless BLDC driver, 8–28 V, 2 A (3 A peak), sine drive, I²C", smd: "HTSSOP-24-EP", rth: 36.1,
      pins: [["SPEED", "SPEED", "l", "13", "speed command: 0.1 to 3 V (analogue), or a PWM duty"], ["DIR", "DIR", "l", "14", "direction: low U-V-W, high U-W-V"], ["SCL", "SCL", "l", "10", "I²C clock (4.7 kΩ to 3.3 V)"], ["SDA", "SDA", "l", "11", "I²C data, address 0x52 (4.7 kΩ to 3.3 V)"],
        ["FG", "FG", "l", "12", "speed output, open drain: a pulse an electrical turn"], ["V3P3", "V3P3", "l", "9", "3.3 V LDO out (1 µF; up to 5 mA for pull-ups)"], ["V1P8", "V1P8", "l", "7", "1.8 V core (1 µF, no load)"],
        ["U", "U", "r", "17,18", "motor phase U"], ["V", "V", "r", "19,20", "motor phase V"], ["W", "W", "r", "21,22", "motor phase W"], ["SW", "SW", "r", "4", "regulator switch: 47 µH (buck) or 39 Ω (linear) to VREG"], ["VREG", "VREG", "r", "6", "regulator output and sense, 5 V or 3.3 V (10 µF)"],
        ["VCC", "VCC", "t", "23,24", "supply 8 to 28 V (10 µF)"], ["VCP", "VCP", "t", "1", "charge pump out (1 µF to VCC)"], ["CPP", "CPP", "t", "2", "charge pump capacitor (0.1 µF to CPN)"], ["CPN", "CPN", "t", "3", "charge pump capacitor"],
        ["GND", "GND", "b", "8,25", "ground and the thermal pad"], ["PGND", "PGND", "b", "15,16", "power ground"], ["SWGND", "SWGND", "b", "5", "regulator ground"]] }
  };
  const bldcDrvOf = c => BLDC_DRIVERS[c && c.params && c.params.model] || BLDC_DRIVERS.DRV10983;
  // Darlington driver arrays: each channel built from its transistors as the makers' schematics draw them, the
  // transistors fitted to the typical curves. ULN2003A (TI SLRS027T) and ULN2803A (TI SLRS049E): 2.7 kΩ input,
  // 7.2 kΩ and 3 kΩ base–emitter resistors, VCE(sat) 0.9 / 1.0 / 1.2 V (2803A 1.3 V) at 100 / 200 / 350 mA, a clamp
  // diode to COM (VF 1.7 V at 350 mA). UDN2981A (Allegro 29310 rev T): a source driver, the output drop 1.6 / 1.7 /
  // 1.8 V at 100 / 225 / 350 mA, input current 140 µA at 2.4 V and 310 µA at 3.85 V, the clamp diode from ground.
  // pins [id, label, side, package pins, hint]
  const darlCh = (n, inP, outP) => Array.from({ length: n }, (_, i) => [[`IN${i + 1}`, `IN${i + 1}`, "l", String(inP(i)), `input ${i + 1}: high turns output ${i + 1} on`], [`OUT${i + 1}`, `OUT${i + 1}`, "r", String(outP(i)), ""]]);
  const darlPins = (n, inP, outP, extra, src) => {
    const ch = darlCh(n, inP, outP);
    ch.forEach(([, o], i) => { o[4] = src ? `output ${i + 1}: switches the load to VS while IN${i + 1} is high` : `output ${i + 1}: an open collector that sinks the load's current to ground while IN${i + 1} is high`; });
    return [...ch.map(c => c[0]), ...ch.map(c => c[1]), ...extra];
  };
  const DARLINGTONS = {
    ULN2003A: { maker: "Texas Instruments", sheet: "SLRS027T (2024)", use: "7 Darlington sinks, 50 V, 500 mA, clamp diodes", n: 7, pkg: "DIP-16", smd: "SOIC-16",
      pins: darlPins(7, i => i + 1, i => 16 - i, [["COM", "COM", "t", "9", "the clamp diodes' common cathode: to the load's supply when it is inductive (relay, motor, solenoid)"], ["GND", "E", "b", "8", "the emitters: ground"]]),
      rin: 2700, rbe1: 7200, rbe2: 3000, is1: 1e-14, is2: 3e-14, bf: 100, re: 1.0, vmax: 50, imax: 0.5, itot: 2.5, rth: 67, vsat: [0.9, 1.0, 1.2], ton: 0.25e-6, toff: 0.25e-6 },
    ULN2803A: { maker: "Texas Instruments", sheet: "SLRS049E (2017)", use: "8 Darlington sinks, 50 V, 500 mA, clamp diodes", n: 8, pkg: "DIP-18", smd: "SOIC-18W",
      pins: darlPins(8, i => i + 1, i => 18 - i, [["COM", "COM", "t", "10", "the clamp diodes' common cathode: to the load's supply when it is inductive"], ["GND", "GND", "b", "9", "the emitters: ground"]]),
      rin: 2700, rbe1: 7200, rbe2: 3000, is1: 1e-14, is2: 3e-14, bf: 100, re: 1.3, vmax: 50, imax: 0.5, itot: 2.5, rth: 63, vsat: [0.9, 1.0, 1.3], ton: 0.25e-6, toff: 0.25e-6 },
    UDN2981A: { maker: "Allegro MicroSystems", sheet: "29310 rev T (last time buy)", use: "8 source drivers, 50 V, −500 mA, clamp diodes", n: 8, pkg: "DIP-18", smd: "SOIC-18W", src: true,
      pins: darlPins(8, i => i + 1, i => 18 - i, [["VS", "VS", "t", "9", "the supply the outputs switch to, 5 to 50 V"], ["GND", "GND", "b", "10", "ground; the clamp diodes' anodes"]], true),
      rin: 7700, vmax: 50, imax: 0.5, itot: 2.5, rth: 65, drop: [1.6, 1.7, 1.8], ton: 0.3e-6, toff: 2e-6 }
  };
  const darlOf = c => DARLINGTONS[c && c.params && c.params.model] || DARLINGTONS.ULN2003A;
  // MOSFET/IGBT gate drivers, from the makers' datasheets (typical values): pins [id, label, side, package pins, hint];
  // ins: each input's thresholds (vih/vil in volts, or rel: shares of VDD over VSS), its pull (pd/pu ohms to GND/VDD);
  // uv: the undervoltage lockouts (the supply pair, rising and falling thresholds); outs: each output's rails, its
  // pull-up and pull-down resistances, its logic (f over its inputs and lockouts) and the turn-on/turn-off delays
  // TC4427 (Microchip DS20001422G): RO 7 Ω at 18 V, tD1 20 ns, tD2 40 ns, VIH 2.4 / VIL 0.8 V, IQ 1 mA (inputs high), RθJA 125 (PDIP) / 155 (SOIC)
  // UCC27524 (TI SLUSFA9, D/DGN die): ROL 0.6 Ω, the hybrid pull-up 5 Ω with its N-channel boost giving 5 A peak (1.5 Ω here),
  //   tD 17 ns, VIN 2.0 / 1.0 V, EN 2.0 / 1.0 V (pulled up), UVLO 4.1 / 3.8 V, RθJA 126.4 (SOIC-8)
  // IR2104 (IR PD60046): IO+ 210 mA / IO− 360 mA short-circuit at 15 V (71 Ω / 42 Ω), ton 680 / toff 150 ns (dead time
  //   520 ns falls out of the two), VIH 3 / VIL 0.8 V, VCCUV 8.9 / 8.2 V, IQCC 150 µA, IQBS 30 µA, RθJA 125 (PDIP) / 200 (SOIC)
  const GATE_DRIVERS = {
    TC4427: { maker: "Microchip", sheet: "DS20001422G", use: "dual low-side driver, non-inverting, 4.5–18 V, 1.5 A", pkg: "DIP-8", smd: "SOIC-8", rth: 125, vmax: 18,
      pins: [["INA", "INA", "l", "2", "input A: high drives OUTA to VDD (TTL/CMOS levels)"], ["INB", "INB", "l", "4", "input B"], ["OUTA", "OUTA", "r", "7", "output A: to the gate (through a few ohms)"], ["OUTB", "OUTB", "r", "5", "output B"],
        ["VDD", "VDD", "t", "6", "supply 4.5–18 V (1 µF + 0.1 µF at the pins)"], ["GND", "GND", "b", "3", "ground"]],
      vdd: "VDD", gnd: "GND", iq: 1e-3, ins: { INA: { vih: 1.7, vil: 1.3 }, INB: { vih: 1.7, vil: 1.3 } }, uv: [],
      outs: [{ id: "OUTA", hi: "VDD", lo: "GND", roh: 7, rol: 7, ins: ["INA"], f: a => a, ton: 20e-9, toff: 40e-9 }, { id: "OUTB", hi: "VDD", lo: "GND", roh: 7, rol: 7, ins: ["INB"], f: a => a, ton: 20e-9, toff: 40e-9 }] },
    UCC27524: { maker: "Texas Instruments", sheet: "SLUSFA9 (2024)", use: "dual low-side driver, 5 A, enables, 4.5–18 V", pkg: null, smd: "SOIC-8", rth: 126.4, vmax: 18,
      pins: [["INA", "INA", "l", "2", "input A: high drives OUTA (pulled low inside)"], ["ENA", "ENA", "l", "1", "enable A: low holds OUTA low (pulled high inside: may float)"], ["INB", "INB", "l", "4", "input B"], ["ENB", "ENB", "l", "8", "enable B"],
        ["OUTA", "OUTA", "r", "7", "output A"], ["OUTB", "OUTB", "r", "5", "output B"], ["VDD", "VDD", "t", "6", "supply 4.5–18 V"], ["GND", "GND", "b", "3", "ground"]],
      vdd: "VDD", gnd: "GND", iq: 0.6e-3, ins: { INA: { vih: 2.0, vil: 1.0, pd: 200e3 }, INB: { vih: 2.0, vil: 1.0, pd: 200e3 }, ENA: { vih: 2.0, vil: 1.0, pu: 200e3 }, ENB: { vih: 2.0, vil: 1.0, pu: 200e3 } },
      uv: [{ id: "uv", p: "VDD", n: "GND", on: 4.1, off: 3.8 }],
      outs: [{ id: "OUTA", hi: "VDD", lo: "GND", roh: 1.5, rol: 0.6, ins: ["INA", "ENA", "uv"], f: (a, e, u) => a && e && u, ton: 17e-9, toff: 17e-9 },
        { id: "OUTB", hi: "VDD", lo: "GND", roh: 1.5, rol: 0.6, ins: ["INB", "ENB", "uv"], f: (a, e, u) => a && e && u, ton: 17e-9, toff: 17e-9 }] },
    IR2104: { maker: "International Rectifier (Infineon)", sheet: "PD60046", use: "half-bridge driver, 600 V, one input, fixed dead time", pkg: "DIP-8", smd: "SOIC-8", rth: 125, vmax: 20,
      pins: [["IN", "IN", "l", "2", "input: high turns HO on, low turns LO on (in phase with HO; pulled down)"], ["SD", "SD", "l", "3", "shutdown, active low: low turns both outputs off (pulled down: tie it high to run)"],
        ["HO", "HO", "r", "7", "high-side gate output (between VB and VS)"], ["VS", "VS", "r", "6", "high-side return: the half bridge's midpoint"], ["LO", "LO", "r", "5", "low-side gate output"],
        ["VCC", "VCC", "t", "1", "supply 10–20 V"], ["VB", "VB", "t", "8", "high-side floating supply: bootstrap capacitor to VS, diode from VCC"], ["COM", "COM", "b", "4", "ground (logic and low side)"]],
      vdd: "VCC", gnd: "COM", iq: 150e-6, iqbs: 30e-6, vb: "VB", vs: "VS", ins: { IN: { vih: 3, vil: 0.8, pd: 1.7e6 }, SD: { vih: 3, vil: 0.8, pd: 1.7e6 } },
      uv: [{ id: "uv", p: "VCC", n: "COM", on: 8.9, off: 8.2 }],
      outs: [{ id: "HO", hi: "VB", lo: "VS", roh: 71, rol: 42, ins: ["IN", "SD", "uv"], f: (a, s, u) => a && s && u, ton: 680e-9, toff: 150e-9 },
        { id: "LO", hi: "VCC", lo: "COM", roh: 71, rol: 42, ins: ["IN", "SD", "uv"], f: (a, s, u) => !a && s && u, ton: 680e-9, toff: 150e-9 }] }
  };
  // IR2110 (Infineon PD60147 rev V): IO± 2.5 A short-circuit at 15 V (6 Ω), ton 120 / toff 94 ns, CMOS Schmitt inputs
  // at about 0.63 / 0.4 of VDD over VSS (Fig. 12B/13B), pulled down (IIN+ 20 µA at 15 V), SD high turns both off,
  // VCCUV 8.5 / 8.2 V, VBSUV 8.6 / 8.2 V, IQCC 180 µA, IQBS 125 µA, IQDD 15 µA, RθJA 75 (PDIP-14). The SOIC-16's pins differ: DIP only here
  GATE_DRIVERS.IR2110 = { maker: "International Rectifier (Infineon)", sheet: "PD60147 rev V", use: "high- and low-side driver, 500 V, 2.5 A, separate logic supply", pkg: "DIP-14", smd: null, rth: 75, vmax: 20,
    pins: [["HIN", "HIN", "l", "10", "high-side input: high turns HO on (pulled down; thresholds 0.63 / 0.4 of VDD)"], ["LIN", "LIN", "l", "12", "low-side input: high turns LO on"], ["SD", "SD", "l", "11", "shutdown: high turns both outputs off (pulled down)"],
      ["HO", "HO", "r", "7", "high-side gate output (between VB and VS)"], ["VS", "VS", "r", "5", "high-side return: the half bridge's midpoint"], ["LO", "LO", "r", "1", "low-side gate output"],
      ["VDD", "VDD", "t", "9", "logic supply 3.3–20 V over VSS: the logic's own supply"], ["VCC", "VCC", "t", "3", "low-side supply 10–20 V"], ["VB", "VB", "t", "6", "high-side floating supply: bootstrap capacitor to VS"],
      ["VSS", "VSS", "b", "13", "logic ground"], ["COM", "COM", "b", "2", "low-side return (power ground)"]],
    vdd: "VCC", gnd: "COM", vlog: "VDD", vss: "VSS", iq: 180e-6, iqbs: 125e-6, iqdd: 15e-6, vb: "VB", vs: "VS",
    ins: { HIN: { rel: [0.63, 0.4], pd: 750e3 }, LIN: { rel: [0.63, 0.4], pd: 750e3 }, SD: { rel: [0.63, 0.4], pd: 750e3 } },
    uv: [{ id: "uv", p: "VCC", n: "COM", on: 8.5, off: 8.2 }, { id: "uvb", p: "VB", n: "VS", on: 8.6, off: 8.2 }],
    outs: [{ id: "HO", hi: "VB", lo: "VS", roh: 6, rol: 6, ins: ["HIN", "SD", "uv", "uvb"], f: (a, s, u, b) => a && !s && u && b, ton: 120e-9, toff: 94e-9 },
      { id: "LO", hi: "VCC", lo: "COM", roh: 6, rol: 6, ins: ["LIN", "SD", "uv"], f: (a, s, u) => a && !s && u, ton: 120e-9, toff: 94e-9 }] };
  const gdrvOf = c => GATE_DRIVERS[c && c.params && c.params.model] || GATE_DRIVERS.UCC27524;
  // its EEPROM bytes for a motor: Rm (phase to centre, LSB 9.67 mΩ) and Kt (line-to-line V per electrical Hz, × 1090)
  // as value[3:0] << shift[6:4]; the speed input (SpdCtrlMd) and the regulator's voltage (VregSel)
  const drvCode = x => { let n = Math.max(0, Math.round(x)), sh = 0; while (n > 15 && sh < 7) { sh++; n = Math.round(x / (1 << sh)); } return (sh << 4) | Math.min(15, n); };
  function drv10983Eeprom(p) {
    const ee = [0x4a, 0x4e, 0x2a, 0x00, 0x98, 0xe4, 0x7a, 0xf4, 0x69, 0xb9, 0xad, 0x0c], mot = BLDCS[p.motor];
    if (mot) {
      ee[0] = drvCode(mot.rll / 2 / 0.00967); ee[1] = drvCode(mot.kt * 2 * Math.PI / mot.pp * 1090);
      // the advance: mode 1 (tadv = tSETTING × (U − BEMF)/U) with tSETTING = L/R of the motor
      ee[2] = 0x80 | drvCode(mot.lll / mot.rll / 2.5e-6);
      // the current limits: the acceleration limit at its rated current (2.4 A at most, under the chip's 3 A peak), the lock limit at 1.5 × that or more
      const sw = Math.min(12, Math.max(1, Math.round(mot.i / 0.2))), hw = Math.min(7, Math.max(0, Math.ceil(1.5 * mot.i / 0.4) - 1));
      ee[8] = (sw << 4) | (hw << 1) | (ee[8] & 1);
      // the open-loop start current: the largest of 0.2/0.4/0.8/1.6 A within 85 % of its rated current
      const ol = [0.2, 0.4, 0.8, 1.6].reduce((k, a, j) => (a <= 0.85 * mot.i ? j : k), 0);
      ee[4] = (ol << 6) | (ee[4] & 0x3f);
    }
    if (p.speed === "pwm") ee[11] |= 2;
    if (p.vreg === "5") ee[10] &= ~4;
    return ee;
  }
  const classdGain = c => { const m = classdOf(c), g = +c.params.gain; return m.gains.includes(g) ? g : m.gains.includes(26) ? 26 : m.gains[0]; };
  const classdFsw = c => { const m = classdOf(c), f = +c.params.fsw; return m.fsw.includes(f) ? f : m.fsw[0]; };
  // THAT1646 OutSmarts balanced line driver: +6 dB from its input to the differential output, 25 Ω
  // in each output (50 Ω balanced), the outputs floating (the common-mode current servoed to zero,
  // so a grounded output doubles the other); 5 kΩ input, 15 V/µs, 70 mA, swing VCC − 2.2 / VEE + 2.25
  const BAL_DRV_AMP = { a0: 1e5, gbw: 20e6, sr: 15e6, rin: 1e9, ib: 0, ro: 1, isc: 70e-3, isk: 70e-3, dhi: 2.2, dlo: 2.25, iq: 2.45e-3, cc: 10e-12 };
  // THAT 2180 Blackmer VCAs (A/B/C: the same but for the THD grade): the output current the input
  // current times 10^((EC+ − EC−) / 20 / 6.1 mV), V− four diode drops (2.85 V) below GND fed by ISET
  const VCAS = { THAT2180: { mvdb: 6.1e-3, vneg: 2.85, iq: 2.4e-3, imax: 1.5e-3, vmax: 36, use: "Blackmer VCA, 6.1 mV/dB, SIP-8" } };
  // LED bar-graph drivers (TI LM3915: 3 dB steps, 30 dB; LM3916: the VU scale): the thresholds in dB
  // under the top of the divider (RHI), its resistance, the 1.25 V reference, LED current 10 × the
  // reference's load, 75 µA from REF ADJ, the standby current
  const BARGRAPHS = {
    LM3915: { db: [-27, -24, -21, -18, -15, -12, -9, -6, -3, 0], rdiv: 28e3, use: "3 dB steps, 30 dB range" },
    LM3916: { db: [-23, -13, -10, -8, -6, -4, -3, -2, -1, 0], rdiv: 12e3, use: "VU meter: −20 … +3 dB" }
  };
  // Phototransistor optocouplers (Sharp PC817, DIP-4): the infrared LED's vf at 20 mA, the current
  // transfer ratio range (IC/IF at IF 5 mA, VCE 5 V) of each rank, the output's BVCEO, IC max and
  // Ptot, rise/fall time (VCE 2 V, IC 2 mA, RL 100 Ω), isolation
  const OPTOS = {
    PC817: { vf: 1.2, ctr: [0.5, 6], vceo: 35, ic: 0.05, p: 0.15, tr: 4e-6, tf: 3e-6, viso: 5000, use: "any rank, CTR 50–600 %" },
    PC817A: { vf: 1.2, ctr: [0.8, 1.6], vceo: 35, ic: 0.05, p: 0.15, tr: 4e-6, tf: 3e-6, viso: 5000, use: "rank A, CTR 80–160 %" },
    PC817B: { vf: 1.2, ctr: [1.3, 2.6], vceo: 35, ic: 0.05, p: 0.15, tr: 4e-6, tf: 3e-6, viso: 5000, use: "rank B, CTR 130–260 %" },
    PC817C: { vf: 1.2, ctr: [2, 4], vceo: 35, ic: 0.05, p: 0.15, tr: 4e-6, tf: 3e-6, viso: 5000, use: "rank C, CTR 200–400 %" },
    PC817D: { vf: 1.2, ctr: [3, 6], vceo: 35, ic: 0.05, p: 0.15, tr: 4e-6, tf: 3e-6, viso: 5000, use: "rank D, CTR 300–600 %" }
  };
  const optoCtr = m => Math.sqrt(m.ctr[0] * m.ctr[1]);
  // LEDs, as used for cathode bias: forward voltage vf at 10 mA (emission coefficient 2), max current i (A)
  const LEDS = { red: { vf: 1.8, i: 0.02 }, yellow: { vf: 2.0, i: 0.02 }, green: { vf: 2.1, i: 0.02 }, blue: { vf: 3.0, i: 0.02 } };
  // the junction's share: the part's 5 Ω series resistance drops the other 50 mV at 10 mA
  const ledIs = vf => 0.01 / Math.exp((vf - 0.05) / (2 * 0.025852));
  // Op-amps, typical values from the makers' datasheets (TI, onsemi): open-loop gain a0 (V/V),
  // gain-bandwidth gbw (Hz), slew rate sr (V/s), input resistance rin (Ω), input bias current ib
  // (A, > 0 into the pins: NPN inputs, < 0 out of them: PNP), open-loop output resistance ro (Ω),
  // short-circuit current sourcing isc / sinking isk (A), output swing: within dhi of V+ and dlo
  // of V− with no load (V), supply current iq per amplifier (A), vmax: the largest V+ − V−.
  // units: amplifiers in the package (DIP-8 or DIP-14). cc: the internal Miller capacitor;
  // the LM301 has none and takes its own between pins 1 and 8 (30 pF: unity-gain stable).
  // Glow-discharge voltage regulators (sim-engine.js GLOW): maintaining voltage vm, striking
  // voltage vs (the datasheet's minimum supply for a sure start), regulation r (the rise over the
  // current range, per ampere), current range imin–imax, extinction iext; pins A 5, K 2 in both
  // bases (RCA data: B7G 0A2/0B2 also A on 1, K on 4 and 7, 3 and 6 internal, not to be used;
  // octal: a jumper 3–7 that can break the supply when the tube is pulled)
  const GASREGS = {
    "0A2": { vm: 150, vs: 185, r: 80, imin: 5e-3, imax: 30e-3, iext: 2e-3, socket: "B7G", use: "150 V, miniature" },
    "0B2": { vm: 108, vs: 133, r: 40, imin: 5e-3, imax: 30e-3, iext: 2e-3, socket: "B7G", use: "108 V, miniature" },
    "0A3": { vm: 75, vs: 105, r: 140, imin: 5e-3, imax: 40e-3, iext: 2e-3, socket: "OCTAL", use: "75 V, octal (VR75)" },
    "0C3": { vm: 108, vs: 133, r: 57, imin: 5e-3, imax: 40e-3, iext: 2e-3, socket: "OCTAL", use: "108 V, octal (VR105)" },
    "0D3": { vm: 153, vs: 185, r: 115, imin: 5e-3, imax: 40e-3, iext: 2e-3, socket: "OCTAL", use: "153 V, octal (VR150)" }
  };
  // interstage and input transformers: typical values for each use (fill in your transformer's
  // datasheet values over them). ratio: secondary to primary turns
  const ITX_PRESETS = [
    { id: "is11", name: "Interstage 1:1, gapped for 10 mA", ratio: 1, lp: 40, dcrp: 400, dcrs: 450, llk: 15e-3, cs: 150e-12, idc: 10e-3, ct: "no" },
    { id: "is12ct", name: "Interstage 1:2 centre-tapped, gapped for 15 mA (SE driver to push-pull grids)", ratio: 2, lp: 30, dcrp: 300, dcrs: 1200, llk: 20e-3, cs: 120e-12, idc: 15e-3, ct: "yes" },
    { id: "is11pp", name: "Interstage 1:1 centre-tapped, ungapped (push-pull driver)", ratio: 1, lp: 150, dcrp: 600, dcrs: 650, llk: 25e-3, cs: 150e-12, idc: 0, ct: "yes" },
    { id: "mic10", name: "Microphone input 1:10 (150 Ω : 15 kΩ)", ratio: 10, lp: 8, dcrp: 20, dcrs: 2500, llk: 0.5e-3, cs: 50e-12, idc: 0, ct: "no" },
    { id: "mc10", name: "Moving-coil step-up 1:10 (40 Ω : 4 kΩ)", ratio: 10, lp: 2, dcrp: 3, dcrs: 300, llk: 0.1e-3, cs: 80e-12, idc: 0, ct: "no" },
    { id: "line11", name: "Line input 1:1 (10 kΩ : 10 kΩ)", ratio: 1, lp: 20, dcrp: 50, dcrs: 60, llk: 2e-3, cs: 100e-12, idc: 0, ct: "no" },
    // Lundahl parts, from their datasheets (lundahltransformers.com/wp-content/uploads/datasheets/<n>.pdf): turns
    // ratio, inductance, DC current and the winding table's resistances in the named connection. Lundahl gives no
    // leakage or capacitance (and no inductance for the LL1538): those are typical values that keep the
    // datasheet's band (the leakage resonating with the capacitance at about twice its top, the LL1538's
    // inductance 0.3 dB down at 10 Hz from 200 Ω and its own 22 Ω), and the info says so.
    { id: "ll1538", name: "Lundahl LL1538 microphone input 1:5 (primaries in parallel)", ratio: 5, lp: 13, dcrp: 22, dcrs: 1760, llk: 0.5e-3, cs: 50e-12, idc: 0, ct: "no",
      src: "LL1538: 1+1 : 5, 44 Ω per primary (two in parallel), 880 Ω per secondary half, 10 Hz – 100 kHz ±0.3 dB from 200 Ω, unterminated; inductance, leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1660s", name: "Lundahl LL1660/10mA single-ended interstage 1:1.125 (Alt S)", ratio: 1.125, lp: 130, dcrp: 1110, dcrs: 1250, llk: 31e-3, cs: 100e-12, idc: 10e-3, ct: "no",
      src: "LL1660/10mA Alt S: 4 : 4.5, 130 H gapped for 10 mA, 25 Hz – 40 kHz ±1 dB from 14 kΩ, primaries 2 × 315 + 2 × 240 Ω in series, secondaries 2 × 625 Ω; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1660v", name: "Lundahl LL1660/10mA single-ended to push-pull grids 1:1.78 CT (Alt V)", ratio: 1.778, lp: 42, dcrp: 312, dcrs: 1110, llk: 22e-3, cs: 100e-12, idc: 18e-3, ct: "yes",
      src: "LL1660/10mA Alt V: 2.25 : 2 + 2, 42 H gapped for 18 mA, 25 Hz – 30 kHz ±1 dB from 3.5 kΩ, primary the two 625 Ω sections in parallel, secondary 2 × 315 + 2 × 240 Ω; leakage and capacitance typical (not on the datasheet)" },
    // Lundahl moving-coil step-ups (3.336.0), each connection its own kind. The datasheets give the turns, the copper
    // resistances and the band; LL9206, LL9226 and LL1678 also the primary's no-load impedance at 50 Hz (its
    // inductance). For the others the inductance is set by the printed −1 dB bass corner from the printed source
    // (L = 1.965 R / 2πf), and for all the leakage resonates with a typical 50 pF secondary at twice the top.
    { id: "ll1931s", name: "Lundahl LL1931 MC step-up 1:8 (amorphous, serial-serial)", ratio: 8, lp: 1.68, dcrp: 3.6, dcrs: 210, llk: 0.000198, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1931: 1+1 : 8+8, 1.8 Ω per primary, 105 Ω per secondary, 10 Hz – 100 kHz ±1 dB from 50 Ω (serial, secondaries open); inductance (from that 10 Hz corner), leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1931p", name: "Lundahl LL1931 MC step-up 1:16 (amorphous, parallel-serial)", ratio: 16, lp: 0.419, dcrp: 0.9, dcrs: 210, llk: 4.95e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1931 parallel-serial: primaries in parallel (0.9 Ω), secondaries in series (210 Ω); inductance a quarter of the serial connection's; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1933s", name: "Lundahl LL1933 MC step-up 1:8 (nickel core, serial-serial)", ratio: 8, lp: 2.07, dcrp: 3, dcrs: 170, llk: 0.000198, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1933: 1+1 : 8+8, 1.5 Ω per primary, 85 Ω per secondary, 8 Hz – 100 kHz ±1 dB from 50 Ω (serial); inductance (from the 8 Hz corner), leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1933p", name: "Lundahl LL1933 MC step-up 1:16 (nickel core, parallel-serial)", ratio: 16, lp: 0.518, dcrp: 0.75, dcrs: 170, llk: 4.95e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1933 parallel-serial: 0.75 Ω : 170 Ω; inductance a quarter of the serial connection's; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1941s", name: "Lundahl LL1941 MC step-up 1:16 (amorphous, serial-serial)", ratio: 16, lp: 0.363, dcrp: 1.6, dcrs: 210, llk: 4.95e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1941: 1+1 : 16+16, 0.8 Ω per primary, 105 Ω per secondary, 10 Hz – 100 kHz ±1 dB from 10 Ω (serial); inductance (from the 10 Hz corner), leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1941p", name: "Lundahl LL1941 MC step-up 1:32 (amorphous, parallel-serial)", ratio: 32, lp: 0.0907, dcrp: 0.4, dcrs: 210, llk: 1.24e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1941 parallel-serial: 0.4 Ω : 210 Ω; inductance a quarter of the serial connection's; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1943s", name: "Lundahl LL1943 MC step-up 1:16 (nickel core, serial-serial)", ratio: 16, lp: 0.453, dcrp: 1.6, dcrs: 170, llk: 4.95e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1943: 1+1 : 16+16, 0.8 Ω per primary, 85 Ω per secondary, 8 Hz – 100 kHz ±1 dB from 10 Ω (serial); inductance (from the 8 Hz corner), leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1943p", name: "Lundahl LL1943 MC step-up 1:32 (nickel core, parallel-serial)", ratio: 32, lp: 0.113, dcrp: 0.4, dcrs: 170, llk: 1.24e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1943 parallel-serial: 0.4 Ω : 170 Ω; inductance a quarter of the serial connection's; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll9206a", name: "Lundahl LL9206 MC step-up 1:5 (alt A, 400 Ω cartridge)", ratio: 5, lp: 25.5, dcrp: 40, dcrs: 790, llk: 0.00203, cs: 5e-11, idc: 0, ct: "no",
      src: "LL9206 alt A: 1+1+1+1 : 10+10 connected 1:5, 40 Ω / 790 Ω; primary no-load impedance 8 kΩ at 50 Hz all in series (25.5 H, here all of it); 10 Hz – 90 kHz ±1.5 dB from 50 Ω into 100 kΩ; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll9206c", name: "Lundahl LL9206 MC step-up 1:10 (alt C, 100 Ω cartridge)", ratio: 10, lp: 6.37, dcrp: 10, dcrs: 790, llk: 0.000507, cs: 5e-11, idc: 0, ct: "no",
      src: "LL9206 alt C: 1+1+1+1 : 10+10 connected 1:10, 10 Ω / 790 Ω; primary no-load impedance 8 kΩ at 50 Hz all in series (25.5 H, here 1/4 of it); 10 Hz – 90 kHz ±1.5 dB from 50 Ω into 100 kΩ; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll9206e", name: "Lundahl LL9206 MC step-up 1:20 (alt E, 25 Ω cartridge)", ratio: 20, lp: 1.59, dcrp: 2.5, dcrs: 790, llk: 0.000127, cs: 5e-11, idc: 0, ct: "no",
      src: "LL9206 alt E: 1+1+1+1 : 10+10 connected 1:20, 2.5 Ω / 790 Ω; primary no-load impedance 8 kΩ at 50 Hz all in series (25.5 H, here 1/16 of it); 10 Hz – 90 kHz ±1.5 dB from 50 Ω into 100 kΩ; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll9226a", name: "Lundahl LL9226 MC step-up 1:5 (alt A, cartridge < 100 Ω)", ratio: 5, lp: 9.55, dcrp: 20, dcrs: 260, llk: 0.00203, cs: 5e-11, idc: 0, ct: "no",
      src: "LL9226 alt A: 1+1+1+1 : 10+10 connected 1:5, 20 Ω / 260 Ω; primary no-load impedance 3 kΩ at 50 Hz all in series (9.5 H, here all of it); 10 Hz – 50 kHz ±1 dB from 50 Ω into 100 kΩ; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll9226c", name: "Lundahl LL9226 MC step-up 1:10 (alt C, cartridge < 50 Ω)", ratio: 10, lp: 2.39, dcrp: 5, dcrs: 260, llk: 0.000507, cs: 5e-11, idc: 0, ct: "no",
      src: "LL9226 alt C: 1+1+1+1 : 10+10 connected 1:10, 5 Ω / 260 Ω; primary no-load impedance 3 kΩ at 50 Hz all in series (9.5 H, here 1/4 of it); 10 Hz – 50 kHz ±1 dB from 50 Ω into 100 kΩ; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll9226e", name: "Lundahl LL9226 MC step-up 1:20 (alt E, cartridge < 25 Ω)", ratio: 20, lp: 0.597, dcrp: 1, dcrs: 260, llk: 0.000127, cs: 5e-11, idc: 0, ct: "no",
      src: "LL9226 alt E: 1+1+1+1 : 10+10 connected 1:20, 1 Ω / 260 Ω; primary no-load impedance 3 kΩ at 50 Hz all in series (9.5 H, here 1/16 of it); 10 Hz – 50 kHz ±1 dB from 50 Ω into 100 kΩ; leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1678a", name: "Lundahl LL1678 MC step-up 1:8 (alt A, 150 Ω cartridge)", ratio: 8, lp: 25.5, dcrp: 18, dcrs: 750, llk: 0.000792, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1678 alt A: 1+1+1+1 : 16+16 connected 1:8, 18 Ω / 750 Ω; primary no-load impedance 8 kΩ at 50 Hz all in series (25.5 H, here all of it); leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1678c", name: "Lundahl LL1678 MC step-up 1:16 (alt C, 25 Ω cartridge)", ratio: 16, lp: 6.37, dcrp: 4.5, dcrs: 790, llk: 0.000198, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1678 alt C: 1+1+1+1 : 16+16 connected 1:16, 4.5 Ω / 790 Ω; primary no-load impedance 8 kΩ at 50 Hz all in series (25.5 H, here 1/4 of it); leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1678e", name: "Lundahl LL1678 MC step-up 1:32 (alt E, 10 Ω cartridge)", ratio: 32, lp: 1.59, dcrp: 1.1, dcrs: 790, llk: 4.95e-5, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1678 alt E: 1+1+1+1 : 16+16 connected 1:32, 1.1 Ω / 790 Ω; primary no-load impedance 8 kΩ at 50 Hz all in series (25.5 H, here 1/16 of it); leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1961s", name: "Lundahl LL1961 MC step-up 1:3.2 (serial-serial)", ratio: 3.2, lp: 0.323, dcrp: 2.4, dcrs: 12.8, llk: 0.00124, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1961: 1+1 : 3.2+3.2, 1.2 Ω per primary, 6.4 Ω per secondary, −1 dB at 12 Hz (source not stated: 10 Ω taken); inductance from that corner, leakage and capacitance typical (not on the datasheet)" },
    { id: "ll1961p", name: "Lundahl LL1961 MC step-up 1:6.4 (parallel-serial)", ratio: 6.4, lp: 0.0808, dcrp: 0.6, dcrs: 12.8, llk: 0.000309, cs: 5e-11, idc: 0, ct: "no",
      src: "LL1961 parallel-serial: 0.6 Ω : 12.8 Ω; inductance a quarter of the serial connection's; leakage and capacitance typical (not on the datasheet)" }
  ];
  const ITX_KEYS = ["ratio", "lp", "dcrp", "dcrs", "llk", "cs", "idc", "ct"];
  const ITX_FIELD_NAMES = { ratio: "turns ratio", lp: "primary inductance", dcrp: "primary DCR", dcrs: "secondary DCR", llk: "leakage", cs: "winding capacitance", idc: "DC rating", ct: "centre tap" };
  // the interstage's kind: the one picked (params.preset, kept when a value is typed over it), else the one whose values it has
  function itxKind(c) {
    if (c.params.preset === "custom") return null;
    const same = (a, b) => (typeof a === "string" ? a === b : Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)));
    const edited = p => ITX_KEYS.filter(k => !same(p[k], c.params[k]));
    const p = ITX_PRESETS.find(q => q.id === c.params.preset) || ITX_PRESETS.find(q => !edited(q).length);
    return p ? Object.assign({ edited: edited(p) }, p) : null;
  }
  const itxPreset = id => { const p = ITX_PRESETS.find(q => q.id === id); return Object.assign({ preset: id }, ...ITX_KEYS.map(k => ({ [k]: p[k] }))); };
  // Output transformers from the makers' data, for the generic single-ended and push-pull parts'
  // Model field (a model fills in the fields; type your own over them). Hammond values are from each
  // part's drawing (hammfg.com/files/parts/pdf/<model>.pdf); the 1627–1640SEA inductance and DC
  // rating are Hammond's catalogue figures. Edcor publishes only power, impedance, DC rating,
  // the ±1 dB band and the insertion loss (edcorusa.com), so the rest is worked out from those
  // (optDerive). Leakage given as measured at 60 Hz, 10 V; the newer drawings' 1 kHz, 1 V figures
  // (1650E 337 mH, 1620A 550 mH) would put the treble 1 dB down at 2–4 kHz, against the 30 kHz
  // they are sold for, and are not used.
  //   single-ended: [maker, primary Ω, W, max DC mA, Lp H, leakage H (0: from the band),
  //                  primary DCR Ω, secondary DCR Ω on the 8 Ω tap (0: from the loss), −1 dB band Hz, Hz, insertion loss dB]
  //   push-pull:    [maker, plate-to-plate Ω, W, Lp H of one half, leakage H of one half (0: from the band),
  //                  DCR of one half Ω, secondary DCR Ω for 8 Ω, band Hz, Hz, insertion loss dB]
  // A push-pull half's inductance and leakage are what Hammond measures (B+ to one plate); the whole
  // primary has four times the inductance (the halves are coupled) and twice the leakage. The 16xx
  // secondaries are given for 4 and 16 Ω; their 8 Ω value is taken between the two.
  const OPT_SE_DATA = {
    "1627SEA": ["Hammond", 2500, 30, 160, 20, 0, 77.5, 0.517, 20, 20000],
    "1628SEA": ["Hammond", 5000, 30, 120, 48, 0, 171, 0.514, 20, 20000],
    "1629SEA": ["Hammond", 6500, 30, 100, 55, 0, 197, 0.517, 20, 20000],
    "1640SEA": ["Hammond", 1250, 30, 200, 14, 0, 28, 0.520, 20, 20000],
    // small guitar amps' single-ended replacements; no DC rating on the drawings (0: the rated power's)
    "1750A": ["Hammond", 25000, 3.5, 0, 31.0, 0, 1065, 0.966, 70, 15000],
    "1750B": ["Hammond", 5482, 10, 0, 6.54, 0, 254.6, 0.420, 70, 10000],
    "1750C": ["Hammond", 5000, 5, 50, 14.25, 54.28e-3, 255.84, 0.295, 70, 15000, 0, 3.2],
    "XSE15-5K": ["Edcor", 5000, 15, 100, 0, 0, 0, 0, 70, 18000, 0.5],
    "GXSE15-5K": ["Edcor", 5000, 15, 100, 0, 0, 0, 0, 40, 18000, 0.5],
    "CXSE25-3K": ["Edcor", 3000, 25, 200, 0, 0, 0, 0, 20, 20000, 0.5],
    "CXSE25-5K": ["Edcor", 5000, 25, 200, 0, 0, 0, 0, 20, 20000, 0.5]
  };
  const OPT_PP_DATA = {
    "1608": ["Hammond", 8000, 10, 174, 11.8e-3, 101.7, 0.42, 30, 30000],
    "1609": ["Hammond", 10000, 10, 255, 14.6e-3, 113.7, 0.42, 30, 30000],
    "1615": ["Hammond", 5000, 15, 139, 6.6e-3, 89.5, 0.23, 30, 30000],
    "1620": ["Hammond", 6600, 20, 212, 9.2e-3, 70.0, 0.39, 30, 30000],
    "1645": ["Hammond", 5000, 30, 180, 5.0e-3, 82.7, 0.34, 30, 30000],
    "1650F": ["Hammond", 7600, 25, 285, 10.4e-3, 105, 0.24, 30, 30000],
    "1650H": ["Hammond", 6600, 40, 245, 10.6e-3, 72.5, 0.21, 30, 30000],
    "1650K": ["Hammond", 3400, 50, 225, 5.98e-3, 37.3, 0.37, 30, 30000],
    "1650N": ["Hammond", 4300, 60, 134, 7.72e-3, 41.3, 0.29, 30, 30000],
    "1650P": ["Hammond", 6600, 60, 305, 11.8e-3, 80.3, 0.29, 30, 30000],
    "1650R": ["Hammond", 5000, 100, 320, 10.84e-3, 50.6, 0.35, 30, 30000],
    "1650T": ["Hammond", 1900, 120, 124, 4.3e-3, 23.6, 0.29, 30, 30000],
    "1650W": ["Hammond", 1900, 280, 122, 3.56e-3, 17.1, 0.19, 30, 30000],
    // a guitar amp's replacement (Fender Deluxe style, 2 × 6V6): the drawing gives the whole primary,
    // 21.4 H and 13.54 mH, so a half is a quarter and a half of them
    "1750H": ["Hammond", 6600, 20, 5.35, 6.77e-3, 214, 0.41, 70, 15000],
    // the other 1750 guitar-amp replacements, the same way (whole-primary figures: a half is a quarter of the
    // inductance and half the leakage; 1750G, 1750P, 1750S, 1750X and 1750Z measured at 50–400 Hz and 10–240 V,
    // 1750X's from its excitation current). Leakage 0 where the drawing's 1 kHz, 1 V figure would miss the band
    // it is sold for (1750E, 1750J, 1750Z) or none is given (1750G, 1750X); a last entry is the secondary's
    // impedance for its DCR when the part has no 8 Ω tap
    "1750D": ["Hammond", 2350, 100, 2.55, 0.00283, 33.96, 0.69, 70, 15000],
    "1750E": ["Hammond", 8500, 15, 6, 0, 150, 0.45, 70, 10000],
    "1750F": ["Hammond", 6950, 15, 0.9975, 0.003515, 97.36, 0.409, 70, 15000],
    "1750G": ["Hammond", 3800, 50, 31.83, 0, 47.81, 0.25, 50, 12000, 0, 16],
    "1750J": ["Hammond", 4000, 40, 4.95, 0, 92.5, 0.4, 70, 15000, 0, 4],
    "1750K": ["Hammond", 4000, 50, 3.125, 0.00167, 44.72, 0.18, 70, 15000, 0, 2],
    "1750L": ["Hammond", 4200, 60, 1.63, 0.002465, 49.3, 0.17, 70, 15000, 0, 4],
    "1750M": ["Hammond", 4200, 50, 1.4, 0.004015, 34, 0.355, 70, 15000],
    "1750N": ["Hammond", 3200, 50, 4.575, 0.006705, 42.44, 0.77, 50, 12000, 0, 4],
    "1750P": ["Hammond", 3400, 50, 5.6625, 0.00515, 41.09, 0.506, 50, 12000],
    "1750Q": ["Hammond", 7371, 50, 9.5, 0.009935, 42.44, 0.58, 70, 15000, 0, 16],
    "1750R": ["Hammond", 2000, 100, 1.21, 0.005685, 12.86, 0.222, 50, 12000, 0, 16],
    "1750S": ["Hammond", 5100, 25, 14.1, 0.005685, 190, 0.751, 50, 12000],
    "1750T": ["Hammond", 4000, 30, 3.8, 0.002305, 57, 0.52, 70, 15000, 0, 16],
    "1750U": ["Hammond", 1700, 100, 2.2125, 0.003985, 15.96, 0.32, 50, 12000, 0, 16],
    "1750V": ["Hammond", 4000, 30, 1.575, 0.00257, 70.34, 0.72, 70, 15000, 0, 16],
    "1750W": ["Hammond", 2000, 100, 0.625, 0.000655, 11.4, 0.41, 70, 15000, 0, 4],
    "1750X": ["Hammond", 1700, 100, 1.5925, 0, 16.31, 0.17, 50, 12000],
    "1750Y": ["Hammond", 6200, 15, 3.65, 0.00702, 144.5, 0.48, 70, 15000],
    "1750Z": ["Hammond", 10000, 20, 41, 0, 630.1, 0.706, 70, 15000],
    "XPP15-8K": ["Edcor", 8000, 15, 0, 0, 0, 0, 70, 18000, 1],
    "GXPP15-8K": ["Edcor", 8000, 15, 0, 0, 0, 0, 40, 18000, 1],
    "CXPP25-6.6K": ["Edcor", 6600, 25, 0, 0, 0, 0, 20, 20000, 1],
    "CXPP30-6.6K": ["Edcor", 6600, 30, 0, 0, 0, 0, 20, 20000, 1],
    "CXPP50-5K": ["Edcor", 5000, 50, 0, 0, 0, 0, 20, 20000, 1]
  };
  // What a missing value would be for a transformer that just meets its band and loss, driven from a
  // source of its own impedance into its rated load: the primary inductance 1 dB down at the low end
  // (its reactance 0.98 Z across Z/2), the leakage 1 dB down at the top (1.02 Z in series with 2 Z),
  // and the insertion loss split evenly between the windings. A real part is usually better.
  const optDerive = {
    lp: (z, flo) => 0.983 * z / (2 * Math.PI * flo),
    llk: (z, fhi) => 1.0176 * z / (2 * Math.PI * fhi),
    dcr: (z, loss) => z * (Math.pow(10, loss / 20) - 1) / 2
  };
  // each model as the generic part's fields (zs 8 Ω; cw a typical winding capacitance, which no maker gives)
  const OPT_SE = {}, OPT_PP = {};
  Object.entries(OPT_SE_DATA).forEach(([k, [maker, zp, w, ma, lp, llk, dcrp, dcrs, flo, fhi, loss, zs = 8]]) => {
    const est = [];
    // a class-A stage's quiescent current for its rated power (P = I² Zp / 2)
    if (!ma) { ma = Math.round(1000 * Math.sqrt(2 * w / zp)); est.push("DC rating"); }
    if (!lp) { lp = optDerive.lp(zp, flo); est.push("primary inductance"); }
    if (!llk) { llk = optDerive.llk(zp, fhi); est.push("leakage"); }
    if (!dcrp) { dcrp = optDerive.dcr(zp, loss); dcrs = dcrp * 8 / zp; est.push("winding resistances"); }
    OPT_SE[k] = { name: `${maker} ${k}`, maker, w, ma, flo, fhi, est,
      p: { zp, zs, lp: +lp.toPrecision(3), llk: +llk.toPrecision(3), cw: 200e-12, dcrp: +dcrp.toPrecision(3), dcrs: +dcrs.toPrecision(3), idc: ma / 1000, pw: w, flo } };
  });
  Object.entries(OPT_PP_DATA).forEach(([k, [maker, zaa, w, lh, llkh, dcrh, dcrs, flo, fhi, loss, zs = 8]]) => {
    const est = [];
    let lp = 4 * lh, llk = 2 * llkh;
    if (!lh) { lp = optDerive.lp(zaa, flo); est.push("primary inductance"); }
    if (!llkh) { llk = optDerive.llk(zaa, fhi); est.push("leakage"); }
    if (!dcrh) { const r = optDerive.dcr(zaa, loss); dcrh = r / 2; dcrs = r * 8 / zaa; est.push("winding resistances"); }
    OPT_PP[k] = { name: `${maker} ${k}`, maker, w, flo, fhi, est,
      p: { zaa, zs, lp: +lp.toPrecision(3), llk: +llk.toPrecision(3), cw: 300e-12, tap: 40, dcrp: +dcrh.toPrecision(4), dcrs: +dcrs.toPrecision(3), pw: w, flo } };
  });
  // the fields a model sets, and those that must match for the part to show the model's name (the
  // secondary impedance and its resistance may be changed: another tap of the same transformer)
  const OPT_KEYS = { opt_se: ["zp", "lp", "llk", "dcrp", "idc", "pw", "flo"], opt_pp: ["zaa", "lp", "llk", "tap", "dcrp", "pw", "flo"] };
  // The part's model: the one picked in the Model list (kept in params.model, so the type stays
  // shown when a value is typed over it: edited lists those values), else, for a part saved before
  // that, the model whose values it has. "custom": the user's own values, no model.
  const OPT_UNITS = { lp: "H", llk: "H", tap: "%", idc: "A", pw: "W", flo: "Hz" };
  const OPT_FIELD_NAMES = { zp: "primary impedance", zaa: "plate-to-plate impedance", lp: "primary inductance", llk: "leakage", tap: "UL tap", dcrp: "primary DCR", idc: "DC rating", pw: "rated power", flo: "full-power frequency" };
  function optModel(c) {
    const cat = c.type === "opt_pp" ? OPT_PP : c.type === "opt_se" ? OPT_SE : null;
    if (!cat || c.params.model === "custom") return null;
    const keys = OPT_KEYS[c.type], same = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
    const edited = id => keys.filter(f => !same(+cat[id].p[f], +c.params[f]));
    const k = Object.prototype.hasOwnProperty.call(cat, c.params.model) ? c.params.model : Object.keys(cat).find(id => !edited(id).length);
    return k ? Object.assign({ id: k, edited: edited(k) }, cat[k]) : null;
  }
  // the Model list of an output transformer: its own model marked "(edited)" when values were typed over it
  function optOptions(c, cat, desc) {
    const m = optModel(c);
    return [["custom", "Custom (your datasheet values)"]].concat(Object.entries(cat).map(([k, x]) => [k, `${x.name}${m && m.id === k && m.edited.length ? " (edited)" : ""} · ${desc(x)}`]));
  }
  const optPick = (c, v, cat) => { const m = cat[v]; if (m) Object.assign(c.params, m.p, { model: v }); else c.params.model = "custom"; };
  // The core's knee (sim-engine.js coreFlux): at the rated power and the lowest frequency of the band,
  // on top of the flux of the rated DC (single-ended), the core stands at 75 % of the knee, where its
  // magnetising current is 10 % above the straight line (a few % distortion in the primary current).
  // twice the voltage, or the same voltage at half the frequency, and it saturates.
  // z: the primary's impedance for that power; pw 0 or flo 0: no saturation (a linear core).
  // core: its material's hysteresis (sim-engine.js coreLam), the plays' widest half-width as a share
  // of the knee's magnetising current: GOSS silicon steel 8 %, nickel (permalloy) 1.5 %, amorphous or
  // nanocrystalline 2 %; a gapped single-ended core 40 % of that (the gap shears the loop); 30 % of the
  // flux through the plays (a swing too small to move them sees 70 % of Lp, as a core's initial
  // permeability is below its working one). "" (files from before 3.210): no hysteresis. A push-pull
  // core of GOSS from a 3 kΩ source: about 0.2 % THD at 20 Hz, 0.07 % at 50 Hz, nothing at 1 kHz.
  const CORE_HYS = { si: 0.08, ni: 0.015, amo: 0.02 };
  const CORE_OPTIONS = [["", "Ideal (no hysteresis)"], ["si", "Silicon steel (GOSS)"], ["ni", "Nickel (permalloy)"], ["amo", "Amorphous / nanocrystalline"]];
  function optSat(lp, z, pw, flo, idc, core) {
    if (!(+pw > 0 && +flo > 0)) return undefined;
    const lac = Math.sqrt(2 * pw * z) / (2 * Math.PI * flo), ldc = lp * Math.max(+idc || 0, 0), ls = (lac + ldc) / 0.75, sat = { ls, p: 4, air: 0.01 };
    if (CORE_HYS[core]) sat.hys = { w: 0.3, h: CORE_HYS[core] * (+idc > 0 ? 0.4 : 1) * ls / lp };
    return sat;
  }
  // the inspector's line for the generic output transformers: where the bass and the treble go, and the core
  function optInfo(c) {
    const p = c.params, pp = c.type === "opt_pp", z = Math.max(+(pp ? p.zaa : p.zp) || 1, 1), m = optModel(c);
    const lp = +p.lp || 0, llk = +p.llk || 0, cw = +p.cw || 0, f = v => (v >= 1000 ? (v / 1000).toPrecision(3) + " kHz" : v.toPrecision(3) + " Hz");
    let t = m ? `${m.name}: ${m.w} W${m.ma ? `, ${m.ma} mA DC max` : ""}, ±1 dB ${f(m.flo)}–${f(m.fhi)} at full power. ` : "Custom transformer: your own values (pick a Model to fill in a real part's). ";
    if (m && m.edited.length) t += `Your values in place of the datasheet's: ${m.edited.map(k => `${OPT_FIELD_NAMES[k]} ${fmtEng(+p[k], OPT_UNITS[k] || "Ω")} (datasheet ${fmtEng(+m.p[k], OPT_UNITS[k] || "Ω")})`).join(", ")}. `;
    t += `From a source of ${fmtEng(z, "Ω")} into its rated load the bass is 3 dB down at ${f(z / 2 / (2 * Math.PI * Math.max(lp, 1e-9)))} (primary inductance), ` +
      `the treble at ${f(2 * z / (2 * Math.PI * Math.max(llk, 1e-12)))} (leakage)`;
    t += cw > 0 && llk > 0 ? `, and the leakage resonates with the winding capacitance at ${f(1 / (2 * Math.PI * Math.sqrt(llk * cw)))}. ` : ". ";
    if (+p.pw > 0 && +p.flo > 0) t += `The core takes ${fmtEng(+p.pw, "W")} down to ${f(+p.flo)}${pp ? "" : ` with ${fmtEng(+p.idc || 0, "A")} DC`}; below that the power it passes before saturating falls with the square of the frequency, and past it the bass distorts and the primary current peaks${pp ? ". DC out of balance between the halves shifts the core towards saturation" : ""}. `;
    else t += "Rated power 0: the core never saturates. ";
    if (m && m.est.length) t += m.maker === "Hammond" ? `Not on the drawing, or out of keeping with the band the part is sold for, so worked out from the band and the rated power: ${m.est.join(", ")}. ` : `Not given by ${m.maker}, worked out from the band and the insertion loss: ${m.est.join(", ")}. `;
    if (m) t += "Winding capacitance: typical (no maker gives it).";
    return t.trim();
  }
  // Guitar pickups (pickup part): the coil's EMF behind its DC resistance r and inductance l, its own
  // capacitance c across the output. Typical values of each kind (measure yours and type them over):
  // amp, a typical peak EMF for a firm strum
  const PICKUPS = [
    { id: "strat", name: "Single coil, Strat-style", r: 6e3, l: 2.4, c: 110e-12, amp: 0.15 },
    { id: "tele", name: "Single coil, Telecaster bridge", r: 7e3, l: 3, c: 120e-12, amp: 0.2 },
    { id: "p90", name: "P-90 (fat single coil)", r: 8e3, l: 7, c: 130e-12, amp: 0.3 },
    { id: "paf", name: "Humbucker, PAF-style", r: 8e3, l: 4.4, c: 150e-12, amp: 0.3 },
    { id: "hot", name: "Humbucker, high output", r: 16e3, l: 8, c: 200e-12, amp: 0.6 }
  ];
  const PICKUP_KEYS = ["r", "l", "c", "amp"];
  // Phono cartridges (phono part): mv, the output at 1 kHz and 5 cm/s (rms); r and l, the coil's
  // resistance and inductance. A moving coil's inductance is tens of µH, of no account at audio
  const CARTRIDGES = [
    { id: "mm", name: "Moving magnet, typical", mv: 5e-3, r: 1e3, l: 0.5 },
    { id: "2m-red", name: "Ortofon 2M Red (MM)", mv: 5.5e-3, r: 1.3e3, l: 0.63 },
    { id: "homc", name: "Moving coil, high output", mv: 2e-3, r: 150, l: 100e-6 },
    { id: "dl103", name: "Denon DL-103 (MC, low output)", mv: 0.3e-3, r: 40, l: 30e-6 }
  ];
  const CARTRIDGE_KEYS = ["mv", "r", "l"];
  // the RIAA recording curve (IEC 60098), as cut on a record: zeros at 3180 µs and 75 µs, a pole at
  // 318 µs, and the 3.18 µs pole that keeps the treble finite; unity at 1 kHz
  const RIAA_T = [3180e-6, 318e-6, 75e-6, 3.18e-6];
  const riaaGain = f => { const w = 2 * Math.PI * f, m = t => Math.hypot(1, w * t); return m(RIAA_T[0]) * m(RIAA_T[2]) / (m(RIAA_T[1]) * m(RIAA_T[3])); };
  const riaaRec = f => riaaGain(f) / riaaGain(1000);
  // Relays (relay part): poles; coil power pw (W, so its resistance is V²/pw); must-operate and
  // must-release voltages as shares of the rated coil voltage; operate time (max); contact
  // resistance (max); release time (max, the coil cut off with nothing across it). The coil's
  // inductance is set so that its current reaches must-operate in 60 % of the operate time (the
  // armature's travel takes the rest); the armature lets go after the release time (sim-engine ARM)
  const RELAYS = {
    "G5LE-1": { poles: 1, pw: 0.4, op: 0.75, rel: 0.1, top: 10e-3, trel: 5e-3, ron: 0.1, use: "SPDT power relay, 10 A at 250 V AC" },
    "G5V-2": { poles: 2, pw: 0.5, op: 0.75, rel: 0.05, top: 7e-3, trel: 3e-3, ron: 0.05, use: "DPDT signal relay, 2 A at 30 V DC" },
    // small signal relays for input selectors and muting. r: the coil's resistance at each rated
    // voltage (the makers' coil tables, 23 °C / 20 °C), which sets its power. Omron G6K-2P (through
    // hole; G6K-2F/2G the SMD ones): 237 / 1,315 / 5,220 Ω, must operate 80 %, release 10 %, 3 ms /
    // 3 ms max, 100 mΩ, 1 A switched, 2 A carried. Panasonic TQ2: 178 / 1,028 / 2,880 Ω, pick-up
    // 75 %, drop-out 10 %, 3 ms / 3 ms max, 50 mΩ, 1 A 30 V DC switched, gold-clad contacts
    "G6K-2": { poles: 2, r: { 5: 237, 12: 1315, 24: 5220 }, op: 0.8, rel: 0.1, top: 3e-3, trel: 3e-3, ron: 0.1, maker: "Omron", order: v => `G6K-2P DC${v}`, use: "DPDT signal relay, 1 A at 30 V DC, 10 × 6.5 mm" },
    "TQ2": { poles: 2, r: { 5: 178, 12: 1028, 24: 2880 }, op: 0.75, rel: 0.1, top: 3e-3, trel: 3e-3, ron: 0.05, maker: "Panasonic", order: v => `TQ2-${v}V`, use: "DPDT signal relay, 1 A at 30 V DC, gold-clad contacts" }
  };
  // thermal delay relays (Amperite: 115 V heater, NO contact, the delay in seconds in the type;
  // heater about 2 W, contacts 3 A at 115 V AC; octal base: heater 2–3, contact 5–7)
  const DELAY_RELAYS = {
    "115NO30": { vh: 115, ph: 2, t: 30, contacts: "3 A at 115 V AC", use: "115 V heater, normally open, 30 s" },
    "115NO60": { vh: 115, ph: 2, t: 60, contacts: "3 A at 115 V AC", use: "115 V heater, normally open, 60 s (mercury rectifiers)" }
  };
  // spring reverb tanks, by the Accutronics / Belton part number (Amplified Parts' "Spring reverb
  // tanks explained", from the Accutronics documents): the type (length, springs), the input and
  // output coils' impedance at 1 kHz by letter, their DC resistance, the decay time
  const REVERB = {
    types: { "1": { springs: 2, len: 235, name: "short, 2 springs" }, "4": { springs: 2, len: 425, name: "long, 2 springs" }, "8": { springs: 3, len: 235, name: "short, 3 springs" }, "9": { springs: 3, len: 425, name: "long, 3 springs" } },
    zin2: { A: 8, B: 150, C: 200, D: 250, E: 600, F: 1475 }, zin3: { A: 10, B: 190, C: 240, D: 310, E: 800, F: 1925 },
    rin: { A: 1, B: 25, C: 30, D: 35, E: 60, F: 200 },
    zout2: { A: 500, B: 2250, C: 10000 }, zout3: { A: 600, B: 2575, C: 12000 }, rout: { A: 40, B: 215, C: 800 },
    decay: { "1": "1.2–2 s (short)", "2": "1.75–3 s (medium)", "3": "2.75–4 s (long)" },
    conn: { A: "input and output grounded", B: "input grounded, output insulated", C: "input insulated, output grounded", D: "input and output insulated" },
    mount: { A: "horizontal, open side up", B: "horizontal, open side down", C: "vertical, connectors up", D: "vertical, connectors down", E: "on end, input up", F: "on end, output up" },
    width: 111, height: 33
  };
  // a tank's coils and drive from its part number: L from the 1 kHz impedance and the DC resistance;
  // the rated drive the same power in every input (28 mA rms into the 8 Ω coil, 6.5 mA into 150 Ω:
  // Accutronics' figures); the output about 2 mV rms at that drive into a 2250 Ω coil, rising with
  // the square root of the output coil's impedance (more turns), within the makers' 1–5 mV
  function reverbModel(p) {
    const t = REVERB.types[p.type] ? p.type : "4", three = REVERB.types[t].springs === 3;
    const zi = (three ? REVERB.zin3 : REVERB.zin2)[p.input] || 8, ri = REVERB.rin[p.input] || 1;
    const zo = (three ? REVERB.zout3 : REVERB.zout2)[p.output] || 2250, ro = REVERB.rout[p.output] || 215, w = 2 * Math.PI * 1000;
    const idrive = 0.028 * Math.sqrt(8 / zi), out = 2e-3 * Math.sqrt(zo / (three ? 2575 : 2250));
    return { t, three, zi, ri, li: Math.sqrt(Math.max(zi * zi - ri * ri, 0)) / w, zo, ro, lo: Math.sqrt(Math.max(zo * zo - ro * ro, 0)) / w, idrive, k: out / idrive,
      code: `${t}${p.input || "A"}${p.output || "B"}${p.decay || "3"}${p.conn || "C"}1${p.mount || "B"}` };
  }
  // a load box's speaker: a typical 12″ guitar cab (the 12″ preset, its resonance raised to 100 Hz by
  // a closed back, the voice coil's inductance the Jensen C12N's, 0.9 mH at 8 Ω), scaled to the impedance
  const loadboxTS = z => ({ r: z, re: 0.8 * z, le: 0.1125e-3 * z, fs: 100, qms: 5.5, qes: 0.7 });
  // a variac's winding resistance: about 2 % of the mains voltage dropped at the rated current
  const variacR = p => 0.02 * (+p.mains || 230) / (+p.a || 2);
  const relayCoil = (m, v) => { const r = (m.r && m.r[v]) || v * v / m.pw; return { r, pw: v * v / r, l: r * 0.6 * m.top / Math.log(1 / (1 - m.op)) }; };
  // Vactrols (LED and CdS cell in one light-tight case; sim-engine.js LDR): the cell's typical
  // resistance at 1 mA and 10 mA of LED current, its dark resistance (10 s after), the turn-on
  // time (to 63 % of the final conductance) and turn-off time (to 100 kΩ from 10 mA)
  const VACTROLS = {
    VTL5C3: { r1: 10e3, r10: 1e3, rdark: 10e6, ton: 2.5e-3, toff: 35e-3, use: "tremolo, compressors" },
    VTL5C1: { r1: 20e3, r10: 600, rdark: 50e6, ton: 2.5e-3, toff: 35e-3, use: "channel switching, wide range" },
    // a photo-FET coupler (onsemi H11F1M): an infrared LED (vf 1.25 V at 10 mA) and a bilateral FET
    // channel, ≤ 200 Ω at 16 mA, 300 MΩ dark; it follows the LED in tens of µs (no CdS memory)
    H11F1: { r1: 30e3, r10: 300, rdark: 300e6, ton: 25e-6, toff: 25e-6, vf: 1.25, maker: "onsemi", fet: 1, use: "photo-FET, fast: switching, AGC, ±30 V" }
  };
  // the engine's model: gamma from the two points; the time constants from the datasheet times
  function vactrolModel(m) {
    const gamma = Math.log10(m.r1 / m.r10);
    return { rs: 1, r10: m.r10, gamma, rdark: m.rdark, ton: m.ton / -Math.log(1 - Math.pow(0.63, 1 / gamma)), toff: m.toff / (Math.log(1e5 / m.r10) / gamma) };
  }
  // Neon indicator lamps (sim-engine.js GLOW, one each way: a neon glows on either polarity):
  // typical striking voltage vs (DC), maintaining voltage vm at the design current i, the
  // rise r per ampere above vm, extinction current iext; rser: the series resistor for 230 V
  // mains at about the design current (the makers' tables)
  const NEONS = {
    "NE-2": { vs: 75, vm: 59, r: 8e3, i: 0.5e-3, iext: 30e-6, rser: 330e3, use: "standard brightness, the classic indicator" },
    "NE-2H": { vs: 110, vm: 65, r: 3e3, i: 1.9e-3, iext: 0.1e-3, rser: 100e3, use: "high brightness" },
    "ИН-3": { vs: 85, vm: 60, r: 6e3, i: 0.5e-3, iext: 30e-6, rser: 330e3, use: "IN-3, Soviet indicator" },
    // NE-51 / NE-51H: miniature bayonet (BA9s) lamps for a panel holder, wired from the board. NE-51: the
    // GE glow lamp sheet's family figures (breakdown 60–90 V, maintaining 59 V at 0.3 mA); NE-51H:
    // VCC's 95 V AC / 135 V DC largest breakdown at its 1.2 mA design current (maintaining voltage typical)
    "NE-51": { vs: 74, vm: 59, r: 10e3, i: 0.3e-3, iext: 30e-6, rser: 560e3, use: "bayonet base for a panel holder, standard brightness" },
    "NE-51H": { vs: 110, vm: 70, r: 3e3, i: 1.2e-3, iext: 0.1e-3, rser: 150e3, use: "bayonet base for a panel holder, high brightness" }
  };
  // Electron-ray tuning indicators ("magic eyes"): the triode (Koren's mu, kg, kp, kvb, x, fitted
  // to the plate current through the ray-control resistor rl at no grid bias and the grid bias
  // that closes the shadow, ec0), the target (a diode of perveance perv: it from the target
  // voltage vt), and the shadow: 90° with the triode's plate (the ray-control electrode) span·vt
  // below the target, closed (0°) with it at the target. pins: the base's pin numbers
  const EYES = {
    "6E5": { mu: 35, kg: 1443, kp: 800, kvb: 100, x: 1.4, perv: 4.5e-3 / Math.pow(250, 1.5), vt: 250, it: 4.5e-3, rl: 1e6, ip0: 0.24e-3, ec0: -8, span: 0.96, base: "UX6", pins: { P: "2", G: "3", T: "4", K: "5" }, heater: "pins 1 and 6", use: "sharp cutoff, closes at −8 V" },
    "6E5C": { mu: 35, kg: 1443, kp: 800, kvb: 100, x: 1.4, perv: 4.5e-3 / Math.pow(250, 1.5), vt: 250, it: 4.5e-3, rl: 1e6, ip0: 0.24e-3, ec0: -8, span: 0.96, base: "OCTAL", pins: { P: "3", G: "5", T: "4", K: "8" }, heater: "pins 2 and 7", use: "6Е5С, octal, closes at −8 V" },
    "6U5": { mu: 12, kg: 100.2e3, kp: 500, kvb: 100, x: 1.4, perv: 4e-3 / Math.pow(250, 1.5), vt: 250, it: 4e-3, rl: 1e6, ip0: 0.19e-3, ec0: -22, span: 0.76, base: "UX6", pins: { P: "2", G: "3", T: "4", K: "5" }, heater: "pins 1 and 6", use: "remote cutoff, closes at −22 V" },
    // noval eyes. shade: the shadow (0–1 of the full pattern) against the triode's plate at vt,
    // [plate V, shadow] in order, straight between them and held past the ends (scaled with the
    // target's voltage). kind "bar": two green bars with the shadow between them, len mm long.
    // EM84 (Philips 1959/1962): Vb = target 250 V, 470 kΩ, 0 V: 0.45 mA, 21 mm shadow, −22 V:
    // 0.06 mA, bars meet; target 1.0–1.8 mA; the deflector D (pin 7) joined to the plate (pin 9).
    // 6Е3П: the Soviet EM84, interchangeable (radiomuseum.org)
    "EM84": { mu: 10, kg: 28840, kp: 200, kvb: 300, x: 1.4, perv: 1.8e-3 / Math.pow(250, 1.5), vt: 250, it: 1.8e-3, rl: 470e3, ip0: 0.45e-3, ec0: -22, kind: "bar", len: 21, shade: [[38.1, 1], [221.8, 0]], base: "B9A", pins: { G: "1", K: "3", T: "6", P: "7,9" }, heater: "pins 4 and 5", ih: 0.21, use: "bar indicator, bars meet at −22 V" },
    "6E3P": { mu: 10, kg: 28840, kp: 200, kvb: 300, x: 1.4, perv: 1.8e-3 / Math.pow(250, 1.5), vt: 250, it: 1.8e-3, rl: 470e3, ip0: 0.45e-3, ec0: -22, kind: "bar", len: 21, shade: [[38.1, 1], [221.8, 0]], base: "B9A", pins: { G: "1", K: "3", T: "6", P: "7,9" }, heater: "pins 4 and 5", ih: 0.27, use: "6Е3П, Soviet EM84" },
    // 6Е1П (the Soviet EM80 kind; datasheet): µ 24, the triode fitted to its averaged anode curves;
    // target 250 V up to 4 mA, plate through 0.5 MΩ; its shadow widens as the grid goes negative:
    // about 7° at 0 V, 33° at −5 V, 50° at −10 V, 55° at −15 V (the datasheet's curve), cut off at −15 ± 5 V
    "6E1P": { mu: 24, kg: 2884, kp: 50, kvb: 300, x: 1.3, perv: 4e-3 / Math.pow(250, 1.5), vt: 250, it: 4e-3, rl: 0.5e6, ip0: 0.47e-3, ec0: -15, kind: "fan", shade: [[16.7, 7 / 90], [131, 50 / 90], [170, 55 / 90]], base: "B9A", pins: { G: "1", K: "2", T: "3,8,9", P: "7" }, heater: "pins 4 and 5", ih: 0.3, use: "6Е1П, noval fan, shadow widens to 55° at −15 V" },
    // EM87 (Philips 1969): bars like the EM84's; plate and deflector (pins 9, 7) through 100 kΩ from
    // 250 V: 2.0 mA and 21 mm of shadow at 0 V, 0.5 mA and the bars meeting at −10 V, 0.2 mA and
    // overlapping at −15 V; screen 1.0–2.0 mA. The triode fitted to those three points
    "EM87": { mu: 20, kg: 3614, kp: 100, kvb: 100, x: 1.4, perv: 1.8e-3 / Math.pow(250, 1.5), vt: 250, it: 1.8e-3, rl: 100e3, ip0: 2e-3, ec0: -10, kind: "bar", len: 21, shade: [[50, 1], [189.3, 0]], base: "B9A", pins: { G: "1", K: "3", T: "6", P: "7,9" }, heater: "pins 4 and 5", ih: 0.3, use: "bar indicator, bars meet at −10 V" },
    // EM34 (Mazda-Belvu 1968): two triodes on one grid, two shadows opposite each other. Each plate
    // through 1 MΩ from 250 V; target 0.75 mA (0.2 mA at 100 V); both shadows 90° at 0 V, the
    // sensitive one (anode 1) down to 5° at −5 V, the other (anode 2) at −16 V; at 100 V they close
    // at −2.5 V and −8 V. µ 45 and 14 set those cutoffs (estimated, the sheet gives no plate curves);
    // shade per section from the model's plate voltages at those points. kind "fan2": shadow 1 at the
    // top of the fan, shadow 2 at the bottom
    "EM34": { mu: 45, kg: 40929, kp: 200, kvb: 300, x: 1.4, perv: 0.75e-3 / Math.pow(250, 1.5), vt: 250, it: 0.75e-3, rl: 1e6, ip0: 0.15e-3, ec0: -5, kind: "fan2", shade: [[100, 1], [219.7, 5 / 90], [235.5, 0]],
      sec2: { mu: 14, kg: 209103, kp: 200, kvb: 300, x: 1.4, ec0: -16, shade: [[100, 1], [235.7, 5 / 90], [249, 0]] },
      base: "OCTAL", pins: { P: "3", P2: "6", G: "4", T: "5", K: "8" }, heater: "pins 2 and 7", ih: 0.2, use: "dual sensitivity, shadows close at −5 V and −16 V" }
  };
  // A tube's anode, cooled by radiation: P = k·(T⁴ − T0⁴), at about 400 °C at its rated dissipation
  // inside a chassis at 40 °C. It glows dull red from the Draper point (525 °C, about twice the
  // rating), cherry red by 750 °C. It warms with a time constant tau (s), longer for a bigger
  // tube: about 15 s at 1 W, half a minute at 20 W. Returns { t °C, glow 0–1, tau }
  const ANODE = { t0: 313.15, tr: 673.15, red: 798.15, full: 1023.15 };
  function anodeTemp(pa, paMax) {
    const k = paMax / (Math.pow(ANODE.tr, 4) - Math.pow(ANODE.t0, 4)), T = Math.pow(Math.max(pa, 0) / k + Math.pow(ANODE.t0, 4), 0.25);
    return { t: T - 273.15, glow: Math.min(1, Math.max(0, (T - ANODE.red) / (ANODE.full - ANODE.red))), tau: 15 * Math.pow(Math.max(paMax, 0.1), 0.25) };
  }
  // the shadow of an eye, 0 (closed) to 1 (90°), and its target's glow, 0 to 1, from the target's
  // and the ray-control electrode's voltages over the cathode
  // (a dual eye, EM34: vp2 its second plate, and shadow2 the second shadow)
  function eyeShadow(m, vt, vp, vp2) {
    if (!(vt > 1)) return m.sec2 ? { shadow: 0, shadow2: 0, glow: 0 } : { shadow: 0, glow: 0 };
    const glow = Math.min(1, Math.sqrt(m.perv * Math.pow(vt, 1.5) / m.it));
    const shaded = (q, vp) => {
      const v = vp * m.vt / vt;
      let sh = v <= q[0][0] ? q[0][1] : q[q.length - 1][1];
      for (let i = 1; i < q.length; i++) if (v >= q[i - 1][0] && v <= q[i][0]) { const u = (v - q[i - 1][0]) / (q[i][0] - q[i - 1][0]); sh = q[i - 1][1] + u * (q[i][1] - q[i - 1][1]); break; }
      return Math.min(1, Math.max(0, sh));
    };
    if (m.sec2) return { shadow: shaded(m.shade, vp), shadow2: isFinite(vp2) ? shaded(m.sec2.shade, vp2) : 0, glow };
    if (m.shade) return { shadow: shaded(m.shade, vp), glow };
    return { shadow: Math.min(1, Math.max(0, (vt - vp) / (m.span * vt))), glow };
  }
  // how an eye's shadow reads: degrees of its fan, or mm between its bars
  const eyeShadowText = (m, s, s2) => (m.kind === "bar" ? `${(m.len * s).toFixed(1)} mm between the bars` : m.sec2 ? `${Math.round(90 * s)}° (anode 1), ${Math.round(90 * (s2 || 0))}° (anode 2)` : `${Math.round(90 * s)}°`);
  // Mercury-vapour rectifiers (hgrect part): once its vapour ionises an anode conducts with a near
  // constant arc drop of about 15 V whatever the current (the GLOW element: strikes at vs, holds vm
  // plus r·i, out below iext), and blocks the other way. 83: full-wave, 5 V 3 A filament, 225 mA DC,
  // 1400 V peak inverse, 0.675 A peak per plate; 866A: half-wave, anode on the top cap, 2.5 V 5 A
  // filament, 250 mA, 5000 V (RCA TT-3). The filament must heat for 30 s before the plates get their
  // voltage, or the arc pits the cathode. Under Animate the vapour glows blue with the current.
  const HGRECTS = {
    "83": { full: true, vf: 5, ihf: 3, vs: 20, vm: 14, r: 2, iext: 1e-3, idc: 0.225, ipk: 0.675, piv: 1400, pins: { A1: "2", A2: "3", K: "1,4" }, use: "full-wave, 225 mA" },
    "866A": { full: false, vf: 2.5, ihf: 5, vs: 20, vm: 14, r: 2, iext: 1e-3, idc: 0.25, ipk: 0, piv: 5000, cap: true, pins: { A1: "cap", K: "1,4" }, use: "half-wave, high voltage, 250 mA" }
  };
  // Incandescent lamps (lamp part): the tungsten's resistance climbs with its temperature, so the
  // filament draws what its rating says at its rated voltage and far less cold. With P = I²R
  // radiated as T⁴ and R ∝ T^1.2, R = Rhot·(I/Irated)^0.857 at its rms current (a lamp's few tens of
  // ms are long beside an audio cycle), never under its cold resistance (about Rhot/12, Rhot/15 for
  // a mains bulb). Its light goes as about V^3.4: drawn from dull red to warm white.
  // tau: the filament's thermal time constant (s), about: a thin filament heats and cools in a few
  // tens of ms, a mains bulb's in about a tenth of a second. It sets how its light follows a slow
  // signal (a lamp a 555 flashes) and how little it flickers on 100 Hz
  const LAMPS = {
    "47": { v: 6.3, i: 0.15, cold: 1 / 12, tau: 0.05, base: "BA9s", use: "#47 pilot lamp, 6.3 V 0.15 A" },
    "44": { v: 6.3, i: 0.25, cold: 1 / 12, tau: 0.06, base: "BA9s", use: "#44 pilot lamp, 6.3 V 0.25 A" },
    "1869": { v: 10, i: 0.014, cold: 1 / 10, tau: 0.02, base: "T1¾ wire leads", use: "#1869, 10 V 14 mA, wire leads" },
    "327": { v: 28, i: 0.04, cold: 1 / 10, tau: 0.03, base: "T1¾ flanged", use: "#327, 28 V 40 mA" },
    "60W": { v: 230, i: 60 / 230, cold: 1 / 15, tau: 0.1, base: "E27", use: "60 W 230 V bulb (dim-bulb tester)" },
    "60W-120": { v: 120, i: 0.5, cold: 1 / 15, tau: 0.1, base: "E26", use: "60 W 120 V bulb (dim-bulb tester)" }
  };
  const lampLaw = m => { const rh = m.v / m.i, n = -0.857; return { rh, r25: rh * m.cold, k: rh / Math.pow(m.i, -n), n }; };
  // the light of a lamp, 0 dark to 1 at its rating (a little over 1 above it), from its voltage
  const lampGlow = (m, v) => Math.min(1.3, Math.pow(Math.max(0, Math.abs(v)) / m.v, 3.4));
  // ...and from the power its filament holds (its heat, the power averaged over its time constant):
  // on the hot law V ∝ I^1.857, so P ∝ V^1.54 and the light ∝ V^3.4 ∝ P^2.21
  const lampGlowP = (m, p) => Math.min(1.3, Math.pow(Math.max(0, p) / (m.v * m.i), 3.4 / (1 + 1 / 1.857)));
  // the filament's heat through one period of a cycle (s), from its power at n even instants:
  // the first-order lag (tau) in its periodic steady state, so a lamp a slow 555 flashes blinks,
  // fading in and out, where one on 100 Hz or an audio signal holds nearly steady
  function lampHeat(m, p, period) {
    const n = p.length, h = period / n, tau = m.tau || 0.05;
    const b = -Math.expm1(-h / tau), a = 1 - b, one = -Math.expm1(-period / tau);   // 1 − a^n
    let x = 0; for (let k = 0; k < n; k++) x = a * x + b * p[k];
    x = one > 1e-9 ? x / one : p.reduce((s, v) => s + v, 0) / n;
    const out = new Float64Array(n);
    for (let k = 0; k < n; k++) { x = a * x + b * p[k]; out[k] = x; }
    return out;
  }
  // Batteries (battery part): cells in series, each an open-circuit voltage by its charge left
  // (typical discharge curves at light load) behind an internal resistance that grows as it runs
  // down (doubles near empty for alkaline). mah: capacity at light load
  const CELL_OCV = {
    alk: [[0, 1.0], [0.05, 1.1], [0.2, 1.2], [0.5, 1.3], [0.9, 1.45], [1, 1.58]],
    li: [[0, 3.0], [0.05, 3.4], [0.2, 3.6], [0.5, 3.7], [0.9, 4.05], [1, 4.2]],
    pb: [[0, 1.93], [0.5, 2.03], [1, 2.13]],
    // a lithium coin cell (Li-MnO2): flat near 3 V, then a quick fall
    coin: [[0, 2.0], [0.05, 2.5], [0.2, 2.8], [0.5, 2.9], [0.9, 3.0], [1, 3.2]]
  };
  const BATTERIES = {
    "PP3": { cells: 6, chem: "alk", ri: 1.7, mah: 550, use: "9 V PP3 alkaline" },
    "AA": { cells: 1, chem: "alk", ri: 0.15, mah: 2500, use: "1.5 V AA alkaline cell" },
    "2xAA": { cells: 2, chem: "alk", ri: 0.3, mah: 2500, use: "3 V, 2 × AA" },
    "3xAA": { cells: 3, chem: "alk", ri: 0.45, mah: 2500, use: "4.5 V, 3 × AA" },
    "4xAA": { cells: 4, chem: "alk", ri: 0.6, mah: 2500, use: "6 V, 4 × AA" },
    "6xAA": { cells: 6, chem: "alk", ri: 0.9, mah: 2500, use: "9 V, 6 × AA" },
    "8xAA": { cells: 8, chem: "alk", ri: 1.2, mah: 2500, use: "12 V, 8 × AA" },
    "2xAAA": { cells: 2, chem: "alk", ri: 0.5, mah: 1100, use: "3 V, 2 × AAA" },
    "3xAAA": { cells: 3, chem: "alk", ri: 0.75, mah: 1100, use: "4.5 V, 3 × AAA" },
    "CR2032": { cells: 1, chem: "coin", ri: 15, mah: 220, use: "3 V CR2032 lithium coin cell" },
    "LiPo1000": { cells: 1, chem: "li", ri: 0.12, mah: 1000, use: "3.7 V LiPo, 1000 mAh" },
    "18650": { cells: 1, chem: "li", ri: 0.05, mah: 3000, use: "3.7 V Li-ion 18650" },
    "2S18650": { cells: 2, chem: "li", ri: 0.1, mah: 3000, use: "7.4 V, 2 × 18650" },
    "3S18650": { cells: 3, chem: "li", ri: 0.15, mah: 3000, use: "11.1 V, 3 × 18650" },
    "SLA12": { cells: 6, chem: "pb", ri: 0.025, mah: 7000, use: "12 V 7 Ah sealed lead-acid" }
  };
  function batteryState(m, charge) {
    const q = Math.min(1, Math.max(0, +charge)), t = CELL_OCV[m.chem];
    let v = t[0][1];
    for (let i = 1; i < t.length; i++) if (q <= t[i][0]) { const u = (q - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); v = t[i - 1][1] + u * (t[i][1] - t[i - 1][1]); break; }
    return { emf: v * m.cells, ri: m.ri * (1 + (m.chem === "alk" ? 2 : 1) * Math.pow(1 - q, 3)), mah: m.mah * q };
  }
  // Panel meters (meter part). A moving-coil movement reads the average current through its coil
  // (rcoil), full scale fs; as a voltmeter the multiplier puts fs volts on 1 mA. A VU meter (IEC
  // 60268-17): 3.9 kΩ with its 3.6 kΩ build-out (7.5 kΩ across the line), a full-wave rectified,
  // average-reading movement scaled to rms, 0 VU at +4 dBu (1.228 V) or 0 dBu, +3 VU at full
  // travel; the needle reaches 99 % in 300 ms with 1–1.5 % overshoot
  const METER_FS = { "50u": 50e-6, "100u": 100e-6, "200u": 200e-6, "500u": 500e-6, "1m": 1e-3, "10m": 10e-3, "100m": 100e-3, "1": 1, "10V": 10, "30V": 30, "100V": 100, "300V": 300, "500V": 500 };
  const METER_RCOIL = { "50u": 2000, "100u": 1000, "200u": 500, "500u": 200, "1m": 100, "10m": 5, "100m": 0.5, "1": 0.05 };
  function meterModel(p) {
    if (p.kind === "vu") return { kind: "vu", r: 7500, vref: (p.ref === "0" ? 0.775 : 1.228) * Math.pow(10, 3 / 20) };
    const fs = METER_FS[p.fs] || 1e-3;
    if (p.kind === "v") return { kind: "v", r: fs / 1e-3, ifs: 1e-3, fs };
    return { kind: "a", r: METER_RCOIL[p.fs] || 100, ifs: fs, fs };
  }
  // Nixie tubes (nixie part): ten cold cathodes shaped as digits round one anode mesh. Each glows
  // (the GLOW element) when its cathode is pulled low enough to strike; the lit one is the cathode
  // carrying the current. vs: strikes; vm + r·i: burns at current i (the rated one); iext: goes out.
  // h: digit height (mm); view: read through the top (dome) or the side; dp: decimal points left /
  // right (DL, DR pins); leads: pins into a socket or flying wires; src: where the data comes from.
  // Soviet tubes from tec.org.ru's product pages and ru.wikipedia's table (no burning voltage given:
  // 150 V taken); Philips, RFT, Lorenz and Burroughs from their data sheets
  // (/mnt/project-files/parts-batches/data-nixies.txt)
  const NIXIES = {
    "IN-1": { vs: 200, vm: 90, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 17, view: "top", leads: "pins", use: "ИН-1, top view, 17 mm", src: "rudatasheet.ru (Soviet handbook data), tec.org.ru: strikes ≤ 200 V, burns ≤ 100 V, 2.5–3 mA" },
    "IN-2": { vs: 200, vm: 94, r: 4000, iext: 0.3e-3, i: 1.5e-3, h: 9, view: "top", leads: "pins", use: "ИН-2, top view, 9 mm", src: "rudatasheet.ru (Soviet handbook data), tec.org.ru: strikes ≤ 200 V, burns ≤ 100 V, 1.5–2 mA" },
    "IN-4": { vs: 170, vm: 145, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 17, view: "top", leads: "pins", use: "ИН-4, top view, 17 mm", src: "tec.org.ru, ru.wikipedia: strikes ≤ 170 V, burns about 160 V (155 V taken), 2.5–3 mA" },
    "IN-8": { vs: 170, vm: 140, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 18, view: "side", leads: "pins", use: "ИН-8, side view, 18 mm", src: "rudatasheet.ru (Soviet handbook data): strikes ≤ 170 V, burns ≤ 150 V, 2.5–3.5 mA" },
    "IN-8-2": { vs: 170, vm: 140, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 18, view: "side", dp: "L", leads: "wire", use: "ИН-8-2, side view, 18 mm, comma", src: "rudatasheet.ru (Soviet handbook data): strikes ≤ 170 V, burns ≤ 150 V, 2.5–3.5 mA, comma 0.3–0.7 mA" },
    "IN-12A": { vs: 170, vm: 140, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 18, view: "top", leads: "pins", use: "ИН-12А, top view, 18 mm", src: "rudatasheet.ru (Soviet handbook data), tec.org.ru: strikes ≤ 170 V, burns ≤ 150 V, 2–3.5 mA" },
    "IN-12B": { vs: 170, vm: 140, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 18, view: "top", dp: "R", leads: "pins", use: "ИН-12Б, top view, 18 mm, comma", src: "rudatasheet.ru (Soviet handbook data), tec.org.ru: strikes ≤ 170 V, burns ≤ 150 V, 2–3.5 mA, comma 0.3–0.7 mA" },
    "IN-14": { vs: 170, vm: 140, r: 4000, iext: 0.3e-3, i: 2.5e-3, h: 18, view: "side", dp: "LR", leads: "wire", use: "ИН-14, side view, 18 mm, two commas", src: "rudatasheet.ru (Soviet handbook data): strikes ≤ 170 V, burns 115–170 V (150 V taken), 2–3.5 mA, commas ≤ 0.7 mA" },
    "IN-16": { vs: 170, vm: 132, r: 4000, iext: 0.3e-3, i: 2e-3, h: 13, view: "side", dp: "LR", leads: "wire", use: "ИН-16, side view, 13 mm, two commas", src: "rudatasheet.ru (Soviet handbook data), tec.org.ru: strikes ≤ 170 V, goes out ≤ 115 V (burns about 140 V taken), 1.5–3.5 mA" },
    "IN-17": { vs: 170, vm: 134, r: 4000, iext: 0.3e-3, i: 1.5e-3, h: 9, view: "top", leads: "wire", use: "ИН-17, top view, 9 mm", src: "rudatasheet.ru (Soviet handbook data): strikes ≤ 170 V, burns ≥ 105 V (140 V taken), 1.5–2 mA" },
    "IN-18": { vs: 170, vm: 130, r: 4000, iext: 0.3e-3, i: 5e-3, h: 40, view: "side", leads: "pins", use: "ИН-18, side view, 40 mm", src: "rudatasheet.ru (Soviet handbook data), tec.org.ru: strikes ≤ 170 V, burns ≤ 150 V, 4–7 mA" },
    "ZM1000": { vs: 170, vm: 125, r: 6000, iext: 0.3e-3, i: 0.0025, h: 14, view: "side", dp: "L", leads: "wire", use: "Philips, side view, 14 mm, point", src: "Philips data 1970 (Vm = 125 V + 6 V/mA)" },
    "ZM1040": { vs: 170, vm: 126, r: 3333, iext: 0.3e-3, i: 0.0045, h: 30, view: "side", leads: "pins", use: "Philips, side view, 30 mm", src: "Philips data 1970 (136 V at 3 mA, 146 V at 6 mA)" },
    "ZM1080": { vs: 170, vm: 128, r: 6000, iext: 0.3e-3, i: 0.002, h: 13, view: "side", leads: "wire", use: "Philips, side view, 13 mm", src: "Philips data 1970 (140 V at 2 mA)" },
    "Z560M": { vs: 145, vm: 128, r: 4000, iext: 0.3e-3, i: 0.00175, h: 15.5, view: "top", leads: "pins", use: "RFT, top view, 15.5 mm", src: "RFT catalogue (strike 145 V, burning 135 V)" },
    "Z566M": { vs: 150, vm: 131, r: 2000, iext: 0.3e-3, i: 0.0045, h: 30, view: "side", leads: "pins", use: "RFT, side view, 30 mm", src: "RFT catalogue (strike 150 V, burning 140 V)" },
    "Z568M": { vs: 150, vm: 129, r: 2000, iext: 0.3e-3, i: 0.0055, h: 50, view: "side", leads: "pins", use: "RFT, side view, 50 mm", src: "RFT catalogue (strike 150 V, burning 140 V)" },
    "Z570M": { vs: 150, vm: 132, r: 4000, iext: 0.3e-3, i: 0.002, h: 13, view: "side", leads: "wire", use: "RFT, side view, 13 mm", src: "RFT catalogue (strike 150 V, burning 140 V)" },
    "Z573M": { vs: 150, vm: 132, r: 4000, iext: 0.3e-3, i: 0.002, h: 13, view: "side", dp: "R", leads: "wire", use: "RFT, side view, 13 mm, point right", src: "RFT catalogue (strike 150 V, burning 140 V)" },
    "Z574M": { vs: 150, vm: 132, r: 4000, iext: 0.3e-3, i: 0.002, h: 13, view: "side", dp: "L", leads: "wire", use: "RFT, side view, 13 mm, point left", src: "RFT catalogue (strike 150 V, burning 140 V)" },
    "Z590M": { vs: 150, vm: 134, r: 4000, iext: 0.3e-3, i: 0.0015, h: 10, view: "side", dp: "LR", leads: "wire", use: "RFT, side view, 10 mm, two points", src: "RFT catalogue (strike 150 V, burning 140 V)" },
    "GN-4": { vs: 170, vm: 132, r: 4000, iext: 0.3e-3, i: 0.002, h: 15.5, view: "top", leads: "pins", use: "Lorenz / Burroughs, top view, 15.5 mm", src: "Lorenz data 1964 (170 V through 15 kΩ: 2 mA)" },
    "B5991": { vs: 170, vm: 135, r: 4000, iext: 0.3e-3, i: 0.00225, h: 15.3, view: "top", leads: "pins", use: "Burroughs, top view, 15.3 mm", src: "Burroughs data (strike 170 V, 1.5–3 mA)" }
  };
  // Vacuum fluorescent displays (vfd part): a directly heated filament (the cathode), a grid (mesh)
  // over each digit and the segment anodes coated with phosphor; a segment glows green where its
  // anode and its digit's grid are both positive. Each segment of each digit is a triode (plate = its
  // anode, grid = its digit's grid, cathode = the filament's middle), µ 20 so a grid at the cathode
  // blanks its digit (multiplexing); iseg at va on anode and grid; each grid draws ig at va.
  // ИВ-11 (handbook): 1.5 ± 0.15 V 100 mA filament, anodes and grid 25–30 V static (50–70 V pulsed),
  // ≤ 0.8 mA a segment, 3.5–5 mA all anodes, grid 12–17 mA; pins 1, 11 cathode, 2 grid, 3–10 anodes
  // (from its table of digits: a 6, b 5, c 3, d 10, e 9, f 8, g 7, point 4). ИВ-18 (type 1, data
  // sheet): eight digits and a service one, multiplexed (duty 1/10): 5 V 85 mA filament, anodes and
  // grids 50 V pulsed, 45 mA all anodes (about 0.6 mA a segment), ≤ 1.3 mA a segment, 10 mA two grids;
  // pins 1, 13 cathode; a 12, b 10, c 4, d 3, e 5, f 11, g 9, point 2 shared by digits 1–8; the
  // service digit's bar 6, minus 7, point 8; grids 1–9 on pins 15, 22, 16, 21, 17, 20, 19, 18, 14
  const VFDS = {
    "IV-11": { digits: 1, svc: false, vf: 1.5, if: 0.1, va: 27.5, iseg: 0.6e-3, ig: 14.5e-3, h: 21, mux: false,
      pins: { F1: "1", F2: "11", G1: "2", a: "6", b: "5", c: "3", d: "10", e: "9", f: "8", g: "7", p: "4" }, use: "ИВ-11, one digit and a point, 1.5 V filament", src: "ИВ-11 handbook sheet" },
    "IV-18": { digits: 8, svc: true, vf: 5, if: 0.085, va: 50, iseg: 0.6e-3, ig: 5e-3, h: 10.5, mux: true,
      pins: { F1: "1", F2: "13", a: "12", b: "10", c: "4", d: "3", e: "5", f: "11", g: "9", p: "2", s1: "6", s2: "7", s3: "8", G1: "15", G2: "22", G3: "16", G4: "21", G5: "17", G6: "20", G7: "19", G8: "18", G9: "14" }, use: "ИВ-18, eight digits and a service one, multiplexed, 5 V filament", src: "ИВ-18 data sheet (type 1)" }
  };
  const VFD_SEGS = ["a", "b", "c", "d", "e", "f", "g", "p"], VFD_SVC = ["s1", "s2", "s3"];
  // a VFD's pins: the segment anodes along the top, the grids and then the filament along the bottom
  function vfdGeom(m) {
    const grids = m.digits + (m.svc ? 1 : 0), top = VFD_SEGS.concat(m.svc ? VFD_SVC : []), bot = Array.from({ length: grids }, (_, k) => "G" + (k + 1)).concat(["F1", "F2"]);
    const hw = 10 * Math.ceil(Math.max(top.length, bot.length) / 2) + 10, x0 = n => -10 * Math.floor(n / 2);
    const name = { a: "segment a (top)", b: "segment b", c: "segment c", d: "segment d (bottom)", e: "segment e", f: "segment f", g: "segment g (middle)", p: "decimal point", s1: "service bar", s2: "service minus", s3: "service point", F1: "filament (cathode)", F2: "filament (cathode)" };
    return { hw, grids, pins: top.map((id, k) => ({ id, x: x0(top.length) + 10 * k, y: -50, name: name[id] })).concat(bot.map((id, k) => ({ id, x: x0(bot.length) + 10 * k, y: 50, name: name[id] || `grid of digit ${k + 1}${m.svc && k === grids - 1 ? " (service)" : ""}` }))) };
  }
  // the segments of digit k (0-based) of a VFD: a–g and the point, the service digit its own three
  const vfdSegs = (m, k) => (m.svc && k === m.digits ? VFD_SVC : VFD_SEGS);
  // the triode of one segment, sized to iseg with anode and grid at va (Koren, as the tube triodes)
  const vfdTriode = m => ({ mu: 20, kp: 50, kvb: 1, x: 1.5, kg: 2 * Math.pow(m.va * (1 + 1 / 20), 1.5) / m.iseg });
  // how bright each segment is, 0–1, from the pins' voltages over the cathode (v: pin → V, the
  // filament's middle at 0): [digit][segment index] (a segment glows from about 2.5 V, full at iseg)
  function vfdLit(m, v) {
    const t = vfdTriode(m), sp = u => (u > 30 ? u : Math.log1p(Math.exp(u)));
    const ip = (va, vg) => (va > 0 ? 2 * Math.pow(va / t.kp * sp(t.kp * (1 / t.mu + vg / Math.sqrt(t.kvb + va * va))), t.x) / t.kg : 0);
    const grids = m.digits + (m.svc ? 1 : 0);
    return Array.from({ length: grids }, (_, k) => vfdSegs(m, k).map(s => { const a = v[s], g = v["G" + (k + 1)]; if (!isFinite(a) || !isFinite(g)) return 0; const i = ip(a, g); return i > m.iseg * 0.02 ? Math.min(1, Math.sqrt(i / m.iseg)) : 0; }));
  }
  const OPAMPS = {
    "LM741": { units: 1, a0: 200e3, gbw: 1e6, sr: 0.5e6, rin: 2e6, ib: 80e-9, ro: 150, isc: 25e-3, isk: 25e-3, dhi: 1, dlo: 1, iq: 1.7e-3, vmax: 36, cc: 30e-12, input: "bipolar (NPN)", use: "the classic general-purpose op-amp" },
    "LM301A": { units: 1, a0: 160e3, gbw: 1e6, sr: 0.5e6, rin: 2e6, ib: 70e-9, ro: 150, isc: 25e-3, isk: 25e-3, dhi: 1, dlo: 1, iq: 1.8e-3, vmax: 36, cc: 0, input: "bipolar (NPN)", use: "externally compensated, 30 pF between pins 1 and 8" },
    "TL071": { units: 1, a0: 200e3, gbw: 3e6, sr: 13e6, rin: 1e12, ib: 30e-12, ro: 200, isc: 25e-3, isk: 25e-3, dhi: 1.3, dlo: 1.3, iq: 1.4e-3, vmax: 36, cc: 10e-12, input: "JFET", use: "low-noise JFET input, audio" },
    "TL072": { units: 2, a0: 200e3, gbw: 3e6, sr: 13e6, rin: 1e12, ib: 30e-12, ro: 200, isc: 25e-3, isk: 25e-3, dhi: 1.3, dlo: 1.3, iq: 1.4e-3, vmax: 36, cc: 10e-12, input: "JFET", use: "dual low-noise JFET input, audio" },
    "TL074": { units: 4, a0: 200e3, gbw: 3e6, sr: 13e6, rin: 1e12, ib: 30e-12, ro: 200, isc: 25e-3, isk: 25e-3, dhi: 1.3, dlo: 1.3, iq: 1.4e-3, vmax: 36, cc: 10e-12, input: "JFET", use: "quad low-noise JFET input, audio" },
    "NE5532": { units: 2, a0: 100e3, gbw: 10e6, sr: 9e6, rin: 300e3, ib: 200e-9, ro: 50, isc: 38e-3, isk: 38e-3, dhi: 1.5, dlo: 1.5, iq: 4e-3, vmax: 44, cc: 10e-12, input: "bipolar (NPN)", use: "dual low-noise bipolar, drives 600 Ω" },
    "OPA134": { units: 1, a0: 1e6, gbw: 8e6, sr: 20e6, rin: 1e13, ib: 5e-12, ro: 50, isc: 40e-3, isk: 40e-3, dhi: 1, dlo: 1, iq: 4e-3, vmax: 36, cc: 10e-12, input: "FET", use: "low-distortion FET input, audio" },
    "OPA2134": { units: 2, a0: 1e6, gbw: 8e6, sr: 20e6, rin: 1e13, ib: 5e-12, ro: 50, isc: 40e-3, isk: 40e-3, dhi: 1, dlo: 1, iq: 4e-3, vmax: 36, cc: 10e-12, input: "FET", use: "dual low-distortion FET input, audio" },
    "LM4562": { units: 2, a0: 1e7, gbw: 55e6, sr: 20e6, rin: 30e3, ib: 10e-9, ro: 50, isc: 53e-3, isk: 42e-3, dhi: 1.4, dlo: 1.4, iq: 5e-3, vmax: 34, cc: 10e-12, input: "bipolar (NPN)", use: "dual ultra-low distortion bipolar, audio" },
    "NE5534": { units: 1, a0: 100e3, gbw: 10e6, sr: 13e6, rin: 100e3, ib: 500e-9, ro: 50, isc: 38e-3, isk: 38e-3, dhi: 2, dlo: 2, iq: 4e-3, vmax: 44, cc: 10e-12, input: "bipolar (NPN)", use: "single low-noise bipolar, drives 600 Ω (stable from a gain of 3; 22 pF on pins 5–8 for unity)" },
    "LM833": { units: 2, a0: 316e3, gbw: 16e6, sr: 7e6, rin: 175e3, ib: 300e-9, ro: 37, isc: 29e-3, isk: 37e-3, dhi: 0.9, dlo: 0.4, iq: 2.05e-3, vmax: 36, cc: 10e-12, input: "bipolar (NPN)", use: "dual low-noise audio, 16 MHz" },
    "RC4558": { units: 2, a0: 830e3, gbw: 4e6, sr: 2.2e6, rin: 5e6, ib: 80e-9, ro: 30, isc: 25e-3, isk: 25e-3, dhi: 1, dlo: 1, iq: 1.25e-3, vmax: 36, cc: 10e-12, input: "bipolar (NPN)", use: "dual, the JRC4558 of overdrive pedals" },
    "OPA1612": { units: 2, a0: 3.16e6, gbw: 40e6, sr: 27e6, rin: 20e3, ib: 60e-9, ro: 20, isc: 55e-3, isk: 62e-3, dhi: 0.6, dlo: 0.6, iq: 3.6e-3, vmax: 40, cc: 10e-12, input: "bipolar (NPN)", use: "dual 1.1 nV/√Hz bipolar, audio" },
    "OPA1656": { units: 2, a0: 3.16e7, gbw: 20e6, sr: 24e6, rin: 1e13, ib: 10e-12, ro: 26, isc: 100e-3, isk: 100e-3, dhi: 0.25, dlo: 0.25, iq: 3.9e-3, vmax: 40, cc: 10e-12, input: "CMOS", use: "dual low-distortion CMOS, rail-to-rail output, 100 mA" },
    // 3.337.0 (TI and National datasheets): the OPA627 as made now (OPA627B, SOIC-8; the old TO-99 can: 16 MHz, 55 V/µs),
    // OPA604 / OPA2604 (one datasheet for both), the LME49720 (the LM4562's die); iq is per amplifier
    "OPA627": { units: 1, a0: 3.16e6, gbw: 45e6, sr: 150e6, rin: 1e13, ib: 1e-12, ro: 13.5, isc: 45e-3, isk: 45e-3, dhi: 2, dlo: 2, iq: 7e-3, vmax: 36, cc: 10e-12, input: "Difet (JFET)", use: "single precision Difet, 45 MHz, 150 V/µs, audio" },
    "OPA1642": { units: 2, a0: 2e6, gbw: 11e6, sr: 20e6, rin: 1e13, ib: 2e-12, ro: 30, isc: 36e-3, isk: 30e-3, dhi: 0.3, dlo: 0.3, iq: 1.8e-3, vmax: 36, cc: 10e-12, input: "JFET", use: "dual JFET audio, rail-to-rail output, 1.8 mA" },
    "OPA2156": { units: 2, a0: 5e7, gbw: 25e6, sr: 40e6, rin: 1e8, ib: 5e-12, ro: 25, isc: 100e-3, isk: 100e-3, dhi: 0.2, dlo: 0.2, iq: 4.4e-3, vmax: 36, cc: 10e-12, input: "CMOS", use: "dual 25 MHz CMOS, rail-to-rail output, 100 mA" },
    "LME49720": { units: 2, a0: 1e7, gbw: 55e6, sr: 20e6, rin: 30e3, ib: 10e-9, ro: 50, isc: 53e-3, isk: 42e-3, dhi: 1, dlo: 1, iq: 5e-3, vmax: 34, cc: 10e-12, input: "bipolar (NPN)", use: "dual ultra-low distortion bipolar, the LM4562's die" },
    "OPA604": { units: 1, a0: 1e5, gbw: 20e6, sr: 25e6, rin: 1e12, ib: 50e-12, ro: 25, isc: 40e-3, isk: 40e-3, dhi: 2, dlo: 2, iq: 5.3e-3, vmax: 48, cc: 10e-12, input: "FET", use: "single FET audio, ±24 V, drives 600 Ω" },
    "OPA2604": { units: 2, a0: 1e5, gbw: 20e6, sr: 25e6, rin: 1e12, ib: 50e-12, ro: 25, isc: 40e-3, isk: 40e-3, dhi: 2, dlo: 2, iq: 5.3e-3, vmax: 48, cc: 10e-12, input: "FET", use: "dual FET audio, ±24 V, drives 600 Ω" },
    // 3.341.0 (Philips TDA1308): a dual CMOS headphone driver in the dual op-amp's pins, 3–7 V; the swing into 32 Ω
    // (0.75–4.25 V from 5 V) from ro 12 Ω and 80 mA
    "TDA1308": { units: 2, a0: 3162, gbw: 5.5e6, sr: 5e6, rin: 1e12, ib: 10e-12, ro: 12, isc: 80e-3, isk: 80e-3, dhi: 0.1, dlo: 0.1, iq: 1.5e-3, vmax: 7, cc: 10e-12, input: "CMOS", use: "dual headphone driver, 3–7 V, 60 mW into 32 Ω" },
    "LM324": { units: 4, a0: 100e3, gbw: 1.2e6, sr: 0.5e6, rin: 2e6, ib: -20e-9, ro: 100, isc: 40e-3, isk: 20e-3, dhi: 1.5, dlo: 0.02, iq: 0.25e-3, vmax: 32, cc: 10e-12, input: "bipolar (PNP), down to V−", use: "quad, single supply: inputs and output reach V−" }
  };
  // the pins of each amplifier in its package: IN+, IN−, OUT and the supply (pins 1 and 8 of an
  // LM301A carry its compensation)
  const OPAMP_PINS = {
    1: [{ "+": 3, "-": 2, OUT: 6 }],
    2: [{ "+": 3, "-": 2, OUT: 1 }, { "+": 5, "-": 6, OUT: 7 }],
    4: [{ "+": 3, "-": 2, OUT: 1 }, { "+": 5, "-": 6, OUT: 7 }, { "+": 10, "-": 9, OUT: 8 }, { "+": 12, "-": 13, OUT: 14 }]
  };
  const rotaryWays = c => Math.min(Math.max(Math.round(+c.params.ways) || 4, 2), 12);
  const CONTROLLED_PINS = () => [{ id: "+", x: 10, y: -30, name: "out +" }, { id: "-", x: 10, y: 30, name: "out −" }, { id: "C+", x: -30, y: -20, name: "control +" }, { id: "C-", x: -30, y: 20, name: "control −" }];
  const OPAMP_SUPPLY = { 1: { "V+": 7, "V-": 4 }, 2: { "V+": 8, "V-": 4 }, 4: { "V+": 4, "V-": 11 } };
  // Power amplifier ICs, the op-amp macromodel with the datasheets' values (TI, ST): as OPAMPS,
  // plus pmax the package's dissipation (W, on a heatsink), vmin the least supply, gmin the
  // least closed-loop gain it is stable at, pins: package pin numbers by symbol pin, and pout a
  // typical output. The LM386 has its gain network inside: 50 kΩ from each input to ground, the
  // output biased at half the supply from pin 7, the gain 20 (2 × 15 kΩ / 1.5 kΩ) or 200 with
  // pins 1 and 8 bypassed. The LM3886's mute (pin 8) lets it play once 0.5 mA is drawn from it
  // (it sits 2.6 V below GND, pin 7): a resistor to V−.
  const CHIPAMPS = {
    "LM386": { a0: 1e5, gbw: 6e6, sr: 2e6, rin: 1e12, ib: 0, ro: 1, isc: 0.5, isk: 0.5, dhi: 1, dlo: 0.6, iq: 4e-3, vmax: 12, vmin: 4, cc: 10e-12, pmax: 1.25, gmin: 20, pkg: "DIP-8",
      pins: { "+": "3", "-": "2", OUT: "5", "V+": "6", "V-": "4", G1: "1", G8: "8", BYP: "7" }, pout: "0.3 W into 8 Ω from 6 V, 0.7 W from 9 V", use: "low-voltage, gain 20–200, battery amps and headphones" },
    "TDA2050": { a0: 1e4, gbw: 3e6, sr: 8e6, rin: 500e3, ib: 0.1e-6, ro: 0.2, isc: 4, isk: 4, dhi: 2.5, dlo: 2.5, iq: 55e-3, vmax: 50, vmin: 9, cc: 10e-12, pmax: 25, gmin: 16, pkg: "TO-220-5",
      pins: { "+": "1", "-": "2", "V-": "3", OUT: "4", "V+": "5" }, pout: "about 25 W into 4 Ω from ±18 V", use: "32 W hi-fi, Pentawatt" },
    // 3.341.0 (ST TDA2003A, Doc 018796): single supply, the output biased inside at 0.48 of it (6.9 V from 14.4 V)
    "TDA2003A": { a0: 1e5, gbw: 10e6, sr: 8e6, rin: 1e6, ib: 0.5e-6, ro: 0.2, isc: 3.5, isk: 3.5, dhi: 0.8, dlo: 0.8, iq: 44e-3, vmax: 18, vmin: 8, cc: 10e-12, pmax: 20, gmin: 10, pkg: "TO-220-5",
      pins: { "+": "1", "-": "2", "V-": "3", OUT: "4", "V+": "5" }, pout: "6 W into 4 Ω, 10 W into 2 Ω from 14.4 V at 10 % THD", use: "10 W car radio, single 8–18 V supply, Pentawatt" },
    "LM3886": { a0: 5.6e5, gbw: 8e6, sr: 19e6, rin: 1e6, ib: 0.2e-6, ro: 0.1, isc: 11.5, isk: 11.5, dhi: 3.2, dlo: 3.2, iq: 50e-3, vmax: 84, vmin: 20, cc: 10e-12, pmax: 125, gmin: 10, pkg: "TO-220-11",
      pins: { "V+": "1,5", OUT: "3", "V-": "4", GND: "7", MUTE: "8", "-": "9", "+": "10" }, pout: "68 W into 4 Ω, 38 W into 8 Ω from ±28 V", use: "68 W, mute, overture series" },
    "LM1875": { a0: 3.16e4, gbw: 5.5e6, sr: 8e6, rin: 1e6, ib: 0.2e-6, ro: 0.2, isc: 4, isk: 4, dhi: 3, dlo: 3, iq: 70e-3, vmax: 60, vmin: 16, cc: 10e-12, pmax: 25, gmin: 10, pkg: "TO-220-5",
      pins: { "+": "1", "-": "2", "V-": "3", OUT: "4", "V+": "5" }, pout: "25 W into 8 Ω from ±25 V at 1 % THD", use: "20 W hi-fi, the TDA2050's pinout" },
    "TDA7293": { a0: 1e4, gbw: 3e6, sr: 10e6, rin: 100e3, ib: 0.3e-6, ro: 0.1, isc: 6.5, isk: 6.5, dhi: 3, dlo: 3, iq: 50e-3, vmax: 100, vmin: 24, cc: 10e-12, pmax: 50, gmin: 20, pkg: "Multiwatt15",
      pins: { GND: "1,4", "-": "2", "+": "3", BOOT: "6", "V+": "7,13", "V-": "8,15", STBY: "9", MUTE: "10", OUT: "14" }, pout: "80 W into 4 Ω from ±29 V at 1 % THD, 100 W at 10 %", use: "100 W DMOS, mute and standby, Multiwatt15" },
    // 3.337.0 (ST): the TDA7294, the TDA7293's 80 V sibling (same Multiwatt15 pins, mute and stand-by); the TDA7265,
    // two amplifiers in a Multiwatt11 (DA1.1 pins 10, 11, 2; DA1.2 pins 8, 7, 4), one MUTE/STAND-BY pin (5) referred to +VS
    "TDA7294": { a0: 1e4, gbw: 3e6, sr: 10e6, rin: 100e3, ib: 0.3e-6, ro: 0.1, isc: 10, isk: 10, dhi: 2.5, dlo: 2.5, iq: 30e-3, vmax: 80, vmin: 20, cc: 10e-12, pmax: 50, gmin: 16, pkg: "Multiwatt15",
      pins: { GND: "1,4", "-": "2", "+": "3", BOOT: "6", "V+": "7,13", "V-": "8,15", STBY: "9", MUTE: "10", OUT: "14" }, pout: "70 W into 8 Ω from ±35 V, 70 W into 4 Ω from ±27 V at 0.5 % THD", use: "70 W DMOS, mute and standby, Multiwatt15" },
    "TDA7265": { a0: 1e4, gbw: 3e6, sr: 10e6, rin: 20e3, ib: 0.5e-6, ro: 0.1, isc: 4.5, isk: 4.5, dhi: 1.9, dlo: 1.9, iq: 40e-3, vmax: 50, vmin: 10, cc: 10e-12, pmax: 30, gmin: 20, pkg: "Multiwatt11",
      pins: { "+": "11", "-": "10", OUT: "2", "V+": "3", "V-": "1,6", GND: "9", MUTE: "5" }, pins2: { "+": "7", "-": "8", OUT: "4", "V+": "3", "V-": "1,6", GND: "9", MUTE: "5" },
      pout: "25 W + 25 W into 8 Ω from ±20 V at 10 % THD, 20 W + 20 W at 1 %", use: "stereo 2 × 25 W, mute and standby, Multiwatt11" },
    "TPA6120A2": { a0: 1e5, gbw: 80e6, sr: 1300e6, rin: 300e3, ib: 2e-6, ro: 0.5, isc: 0.7, isk: 0.7, dhi: 2.5, dlo: 2.8, iq: 11.5e-3, vmax: 33, vmin: 10, cc: 10e-12, pmax: 2.8, gmin: 1, pkg: "HSOP-20 PowerPAD",
      pins: { "V-": "1", OUT: "2", "V+": "3", "+": "4", "-": "5" }, pins2: { "-": "16", "+": "17", "V+": "18", OUT: "19", "V-": "20" },
      pout: "12.5 V peak into 25 Ω from ±15 V, 700 mA", use: "dual current-feedback headphone amplifier, 1300 V/µs" }
  };
  // a TPA6120A2 holds two amplifiers: DA1.1 the left (pins 1–5), DA1.2 the right (16–20); so does a TDA7265.
  // MW15: the Multiwatt15 chips with mute and stand-by pins (TDA7293, TDA7294)
  const MW15 = k => k === "TDA7293" || k === "TDA7294";
  // the single-supply chips: V− is their ground
  const SINGLE = k => k === "LM386" || k === "TDA2003A";
  const chipampPins = c => { const m = CHIPAMPS[c.params.model] || CHIPAMPS.LM386; return m.pins2 && /\.2$/.test(c.label || "") ? m.pins2 : m.pins; };
  // ---------------------------------------------------------------------------
  // Logic ICs, 74HC and CD4000B: their logic runs in the logic simulator (sim-digital.js) in the
  // Transient tab; their pins are analogue. Each input reads high above a share of the supply and
  // low below another (th: a little hysteresis; st: a Schmitt trigger's), with the input's
  // capacitance and the clamp diodes to the rails; each output swings rail to rail behind its
  // output resistance in the family's transition time, its current from VCC or into GND. The
  // delays are the datasheets' typical ones at 5 V (74HC, NXP) and 10 V (CD4000B, TI); the other
  // analyses hold the state the logic has at the start.
  //   units: each unit's package pins, in its symbol's pin order (inputs, then outputs); pkg: pins
  // ---------------------------------------------------------------------------
  const LOGIC_FAMS = {
    hc: { name: "74HC", vmin: 2, vmax: 6, th: [0.47, 0.53], st: [0.31, 0.53], rout: 50, tt: 7e-9, cin: 3.5e-12 },
    cd: { name: "CD4000B", vmin: 3, vmax: 18, th: [0.47, 0.53], st: [0.39, 0.59], rout: 300, tt: 50e-9, cin: 5e-12 },
    // the TPIC power shift registers' 5 V CMOS logic (TI: SER OUT 0.3 V at 4 mA, so about 75 Ω)
    tpic: { name: "TPIC power logic", vmin: 4.5, vmax: 5.5, th: [0.47, 0.53], st: [0.47, 0.53], rout: 75, tt: 20e-9, cin: 5e-12 }
  };
  const LG2 = [[1, 2, 3], [4, 5, 6], [9, 10, 8], [12, 13, 11]], LG2N = [[2, 3, 1], [5, 6, 4], [8, 9, 10], [11, 12, 13]], LG2C = [[1, 2, 3], [5, 6, 4], [8, 9, 10], [12, 13, 11]], LINV = [[1, 2], [3, 4], [5, 6], [9, 8], [11, 10], [13, 12]];
  const LCTR12 = [[10, 11, 9, 7, 6, 5, 3, 2, 4, 13, 12, 14, 15, 1]];
  const LOGIC_ICS = {
    "74HC00": { fam: "hc", kind: "nand", units: LG2, pkg: 14, tpd: 7e-9, use: "quad 2-input NAND" },
    "74HC02": { fam: "hc", kind: "nor", units: LG2N, pkg: 14, tpd: 7e-9, use: "quad 2-input NOR" },
    "74HC04": { fam: "hc", kind: "inverter", units: LINV, pkg: 14, tpd: 7e-9, use: "hex inverter" },
    "74HC08": { fam: "hc", kind: "and", units: LG2, pkg: 14, tpd: 7e-9, use: "quad 2-input AND" },
    "74HC14": { fam: "hc", kind: "inverter", schmitt: true, units: LINV, pkg: 14, tpd: 12e-9, use: "hex Schmitt-trigger inverter" },
    "74HC32": { fam: "hc", kind: "or", units: LG2, pkg: 14, tpd: 7e-9, use: "quad 2-input OR" },
    "74HC86": { fam: "hc", kind: "xor", units: LG2, pkg: 14, tpd: 11e-9, use: "quad 2-input XOR" },
    "74HC74": { fam: "hc", kind: "dff", lowSR: true, units: [[2, 3, 4, 1, 5, 6], [12, 11, 10, 13, 9, 8]], pkg: 14, tpd: 14e-9, use: "dual D flip-flop, preset and clear" },
    "74HC393": { fam: "hc", kind: "counter", bits: 4, units: [[1, 2, 3, 4, 5, 6], [13, 12, 11, 10, 9, 8]], pkg: 14, tpd: 11e-9, stage: 6e-9, use: "dual 4-bit binary ripple counter" },
    "74HC4040": { fam: "hc", kind: "counter", bits: 12, units: LCTR12, pkg: 16, tpd: 14e-9, stage: 8e-9, use: "12-stage binary ripple counter" },
    // tpd: SHCP to Q7S and STCP to Qn, 16 and 17 ns typical at 4.5 V (Nexperia 74HC595 data sheet, rev. 2021): 17 ns taken for both
    "74HC595": { fam: "hc", kind: "sr595", units: [[14, 11, 12, 10, 13, 15, 1, 2, 3, 4, 5, 6, 7, 9]], pkg: 16, tpd: 17e-9, use: "8-bit shift register with output latches, 3-state" },
    // shift registers (kind "shreg", sim-digital.js shreg; pins in SHREG_IO's order). tpd: typical, 74HC at 4.5 V
    // (Nexperia data sheets: 74HC164 rev. 11 CP to Qn 15 ns; 74HC165 rev. 6 CP or CE to Q7 19 ns, PL 18 ns;
    // 74HC166 rev. 6 CP to Q7 18 ns; 74HC299 rev. 7 CP to Q0, Q7 24 ns), CD4000B at 10 V (TI: CD4021B 80 ns,
    // CD4015B 80 ns from its delay curve at 50 pF; CD4094B clock to QS 125, to Q'S 110, to the parallel
    // outputs 195, strobe 145, output enable 60 ns)
    "74HC164": { fam: "hc", kind: "shreg", chip: "164", units: [[1, 2, 8, 9, 3, 4, 5, 6, 10, 11, 12, 13]], pkg: 14, tpd: 15e-9, low: ["MR"], use: "8-bit serial-in, parallel-out shift register" },
    "74HC165": { fam: "hc", kind: "shreg", chip: "165", units: [[10, 2, 15, 1, 11, 12, 13, 14, 3, 4, 5, 6, 9, 7]], pkg: 16, tpd: 19e-9, low: ["CE", "PL", "Q7N"], use: "8-bit parallel-in, serial-out shift register (reads buttons)" },
    "74HC166": { fam: "hc", kind: "shreg", chip: "166", units: [[1, 7, 6, 15, 9, 2, 3, 4, 5, 10, 11, 12, 14, 13]], pkg: 16, tpd: 18e-9, low: ["CE", "PE", "MR"], use: "8-bit parallel-in, serial-out shift register, synchronous load" },
    "74HC299": { fam: "hc", kind: "shreg", chip: "299", units: [[11, 18, 12, 1, 19, 9, 2, 3, 7, 13, 6, 14, 5, 15, 4, 16, 8, 17]], pkg: 20, tpd: 24e-9, low: ["MR", "OE1", "OE2"], use: "8-bit universal shift register, both ways, 3-state I/O" },
    // 3-state buffers and the bus transceiver (kind "shreg" for their table-driven pins and logic: sim-digital.js shreg by
    // chip). TI data sheets, typical at 4.5 V and 50 pF: SN74HC125 (SCLS104F) tpd 14 ns, ten 16, tdis 17; SN74HC244
    // (SCLS130I) 13, 15, 15; SN74HC541 (SCLS305E) 12, 17, 18; SN74HC245 (SCLS131) 15, 23, 25. edelay: the mean of ten and tdis
    "74HC125": { fam: "hc", kind: "shreg", chip: "125", units: [[1, 2, 3], [4, 5, 6], [10, 9, 8], [13, 12, 11]], pkg: 14, tpd: 14e-9, edelay: 16.5e-9, low: ["OE"], head: "EN", what: "3-state buffer", use: "quad 3-state buffer, each with its own OE (low: on)" },
    "74HC244": { fam: "hc", kind: "shreg", chip: "244", units: [[1, 2, 4, 6, 8, 19, 11, 13, 15, 17, 18, 16, 14, 12, 9, 7, 5, 3]], pkg: 20, tpd: 13e-9, edelay: 15e-9, low: ["1OE", "2OE"], head: "BUF", what: "octal buffer", use: "octal 3-state buffer, two groups of four (1OE, 2OE)" },
    "74HC541": { fam: "hc", kind: "shreg", chip: "541", units: [[1, 19, 2, 3, 4, 5, 6, 7, 8, 9, 18, 17, 16, 15, 14, 13, 12, 11]], pkg: 20, tpd: 12e-9, edelay: 17.5e-9, low: ["OE1", "OE2"], head: "BUF", what: "octal buffer", use: "octal 3-state buffer, inputs and outputs on opposite sides" },
    "74HC245": { fam: "hc", kind: "shreg", chip: "245", units: [[1, 19, 2, 3, 4, 5, 6, 7, 8, 9, 18, 17, 16, 15, 14, 13, 12, 11]], pkg: 20, tpd: 15e-9, edelay: 24e-9, low: ["OE"], head: "BUS", what: "bus transceiver", use: "octal bus transceiver, both ways (DIR), 3-state" },
    // power shift registers: a 74HC595's logic with open-drain DMOS outputs (TI TPIC6B595 SLIS032D, TPIC6C595
    // SLIS061D): rDS(on) typical at 100 mA (6B: 4.2 Ω at 100 mA, 5.5 Ω at 350 mA; 6C: 6.5 Ω at 50 mA, 6.8 Ω at 100 mA),
    // the clamp V(BR)DSX (6B 50 V min; 6C 37 V typ), G to the drains (6B tPLH 150 / tPHL 90 ns, 6C 80 / 50 ns: edelay
    // their mean), the drains' rise time (6B 200 ns, 6C 100 ns), SRCK to SER OUT 15 ns (6C; taken for both)
    "TPIC6B595": { fam: "tpic", kind: "shreg", chip: "6B595", units: [[3, 13, 8, 12, 9, 4, 5, 6, 7, 14, 15, 16, 17, 18]], pkg: 20, vccPin: "2", gndPin: "10,11,19", tpd: 15e-9, pdelay: 150e-9, edelay: 120e-9, ttd: 200e-9,
      rds: 4.5, vclamp: 50, imax: 0.15, ipk: 0.5, low: ["SRCLR", "G"], head: "SRG8", what: "power shift register", use: "8-bit power shift register, open-drain 50 V 150 mA outputs" },
    "TPIC6C595": { fam: "tpic", kind: "shreg", chip: "6C595", units: [[2, 15, 7, 10, 8, 3, 4, 5, 6, 11, 12, 13, 14, 9]], pkg: 16, vccPin: "1", gndPin: "16", tpd: 15e-9, pdelay: 80e-9, edelay: 65e-9, ttd: 100e-9,
      rds: 6.6, vclamp: 37, imax: 0.1, ipk: 0.25, low: ["CLR", "G"], head: "SRG8", what: "power shift register", use: "8-bit power shift register, open-drain 33 V 100 mA outputs" },
    "CD4001": { fam: "cd", kind: "nor", units: LG2C, pkg: 14, tpd: 60e-9, use: "quad 2-input NOR" },
    "CD4011": { fam: "cd", kind: "nand", units: LG2C, pkg: 14, tpd: 60e-9, use: "quad 2-input NAND" },
    "CD4013": { fam: "cd", kind: "dff", units: [[5, 3, 6, 4, 1, 2], [9, 11, 8, 10, 13, 12]], pkg: 14, tpd: 65e-9, use: "dual D flip-flop, set and reset" },
    "CD4017": { fam: "cd", kind: "johnson", units: [[14, 13, 15, 3, 2, 4, 7, 10, 1, 5, 6, 9, 11, 12]], pkg: 16, tpd: 130e-9, use: "decade counter, 10 decoded outputs" },
    "CD4015": { fam: "cd", kind: "shreg", chip: "4015", units: [[7, 9, 6, 5, 4, 3, 10], [15, 1, 14, 13, 12, 11, 2]], pkg: 16, tpd: 80e-9, use: "dual 4-stage serial-in, parallel-out shift register" },
    "CD4021": { fam: "cd", kind: "shreg", chip: "4021", units: [[11, 10, 9, 7, 6, 5, 4, 13, 14, 15, 1, 2, 12, 3]], pkg: 16, tpd: 80e-9, use: "8-stage parallel-in, serial-out shift register (reads buttons)" },
    "CD4094": { fam: "cd", kind: "shreg", chip: "4094", units: [[2, 3, 1, 15, 4, 5, 6, 7, 14, 13, 12, 11, 9, 10]], pkg: 16, tpd: 125e-9, pdelay: 195e-9, sdelay: 145e-9, edelay: 60e-9, ndelay: 110e-9, use: "8-stage shift-and-store register, 3-state outputs" },
    "CD4040": { fam: "cd", kind: "counter", bits: 12, units: LCTR12, pkg: 16, tpd: 90e-9, stage: 40e-9, use: "12-stage binary ripple counter" },
    "CD4069": { fam: "cd", kind: "inverter", units: LINV, pkg: 14, tpd: 30e-9, use: "hex inverter" },
    "CD4070": { fam: "cd", kind: "xor", units: LG2C, pkg: 14, tpd: 70e-9, use: "quad 2-input XOR" },
    "CD4093": { fam: "cd", kind: "nand", schmitt: true, units: LG2C, pkg: 14, tpd: 90e-9, use: "quad 2-input Schmitt-trigger NAND" },
    "CD40106": { fam: "cd", kind: "inverter", schmitt: true, units: LINV, pkg: 14, tpd: 70e-9, use: "hex Schmitt-trigger inverter" }
  };
  const logicIc = c => LOGIC_ICS[c.params.model] || LOGIC_ICS["74HC00"];
  // the unit of a package from the designation suffix: DD1.3 is the third gate
  const logicUnit = c => { const m = logicIc(c), k = +((/\.(\d+)$/.exec(c.label || "") || [])[1] || 1); return k >= 1 && k <= m.units.length ? k : 1; };
  // a unit's pins: its inputs and outputs (ids), as the units' package pins list them
  function logicPinIds(m) {
    switch (m.kind) {
      case "inverter": return { ins: ["A"], outs: ["Y"] };
      case "dff": return { ins: ["D", "CLK", m.lowSR ? "PRE" : "S", m.lowSR ? "CLR" : "R"], outs: ["Q", "QN"] };
      case "counter": return { ins: ["CP", "MR"], outs: Array.from({ length: m.bits }, (_, i) => "Q" + i) };
      case "johnson": return { ins: ["CLK", "CE", "RST"], outs: Array.from({ length: 10 }, (_, i) => "Q" + i).concat("CO") };
      case "sr595": return { ins: ["DS", "SHCP", "STCP", "MR", "OE"], outs: Array.from({ length: 8 }, (_, i) => "Q" + i).concat("Q7S") };
      case "shreg": return SHREG_IO[m.chip];
      default: return { ins: ["A", "B"], outs: ["Y"] };
    }
  }
  // the shift registers' pins, inputs then outputs (sim-digital.js shreg reads them in this order); io: pins
  // that are both (the 74HC299's I/O pins: drawn once, with the outputs)
  const seq = (pre, n, from) => Array.from({ length: n }, (_, i) => pre + (i + (from || 0)));
  const SHREG_IO = {
    164: { ins: ["DSA", "DSB", "CP", "MR"], outs: seq("Q", 8) },
    165: { ins: ["DS", "CP", "CE", "PL", ...seq("D", 8)], outs: ["Q7", "Q7N"] },
    166: { ins: ["DS", "CP", "CE", "PE", "MR", ...seq("D", 8)], outs: ["Q7"] },
    4021: { ins: ["SER", "CLK", "PS", ...seq("PI", 8, 1)], outs: ["Q6", "Q7", "Q8"] },
    4015: { ins: ["DATA", "CLK", "RST"], outs: seq("Q", 4, 1) },
    4094: { ins: ["DATA", "CLK", "STR", "OE"], outs: [...seq("Q", 8, 1), "QS", "QSN"] },
    299: { ins: ["DSR", "DSL", "CP", "S0", "S1", "MR", "OE1", "OE2", ...seq("IO", 8)], outs: [...seq("IO", 8), "Q0", "Q7"], io: seq("IO", 8) },
    125: { ins: ["OE", "A"], outs: ["Y"] },
    244: { ins: ["1OE", ...seq("1A", 4, 1), "2OE", ...seq("2A", 4, 1)], outs: [...seq("1Y", 4, 1), ...seq("2Y", 4, 1)] },
    541: { ins: ["OE1", "OE2", ...seq("A", 8, 1)], outs: seq("Y", 8, 1) },
    // the A port down the left, the B port down the right (right: the pins drawn on the right)
    245: { ins: ["DIR", "OE", ...seq("A", 8, 1), ...seq("B", 8, 1)], outs: [...seq("A", 8, 1), ...seq("B", 8, 1)], io: [...seq("A", 8, 1), ...seq("B", 8, 1)], right: seq("B", 8, 1) },
    // od: the open-drain outputs
    "6B595": { ins: ["SERIN", "SRCK", "SRCLR", "RCK", "G"], outs: [...seq("DRAIN", 8), "SEROUT"], od: seq("DRAIN", 8) },
    "6C595": { ins: ["SERIN", "SRCK", "CLR", "RCK", "G"], outs: [...seq("DRAIN", 8), "SEROUT"], od: seq("DRAIN", 8) }
  };
  // what each shift register does and how a sketch drives it (the inspector's info)
  const SHREG_INFO = {
    164: "Each rising edge of CP shifts the stages up one (Q0 to Q1 … Q6 to Q7) and takes DSA AND DSB into Q0: tie one of them high and feed the other. It has no output latch, so the outputs ripple while a byte goes in; MR low clears all eight. shiftOut(data, clock, MSBFIRST, value) leaves the first bit sent on Q7.",
    165: "PL low copies D0–D7 into the stages at once; with PL high each rising edge of CP (CE low) shifts them toward Q7 and takes DS into the first. Reading eight buttons: pulse PL low, then shiftIn(data, clock, MSBFIRST) gets D7 first. Chain chips by taking Q7 into the next chip's DS. Q̄7 is Q7 inverted.",
    166: "On a rising edge of CP (CE low) PE low copies D0–D7 into the stages, PE high shifts them toward Q7 with DS into the first: the load waits for the clock (the 74HC165 loads at once). MR low clears it. Reading buttons: PE low, one clock, PE high, then shiftIn() gets D7 first.",
    299: "S1 and S0 choose what a rising edge of CP does: 00 hold, 01 shift right (DSR into Q0, toward Q7), 10 shift left (DSL into Q7, toward Q0), 11 load the levels on the I/O pins. The I/O pins drive the stages' outputs while OE1 and OE2 are low and the mode is not 11; MR low clears it. Q0 and Q7 always drive, for chaining both ways.",
    4015: "Two 4-stage registers in one package (DD1.1 is register A, DD1.2 register B): each rising clock edge shifts its stages up one with DATA into Q1; RST high clears them. Q4 into the next register's DATA makes an 8-stage one.",
    4021: "PS high copies PI-1…PI-8 into the stages at once; with PS low each rising edge of CLOCK shifts them toward stage 8 with SERIAL IN into stage 1. Only stages 6, 7 and 8 come out. Reading buttons: pulse PS high, then shiftIn(data, clock, MSBFIRST) gets PI-8 first.",
    125: "Y follows A while OE is low; OE high lets Y go (3-state), so several outputs can share one wire: enable one at a time. Each of the four buffers has its own OE: DD1.1 … DD1.4 share the DIP-14.",
    244: "1Y1–1Y4 follow 1A1–1A4 while 1OE is low, 2Y1–2Y4 follow 2A1–2A4 while 2OE is low; an OE high lets its four outputs go (3-state). It buffers a bus, or drives LEDs and long wires from a sketch board's pins (about 25 mA each at most).",
    541: "Y1–Y8 follow A1–A8 while both OE1 and OE2 are low; either high lets all eight go (3-state). The inputs sit on one side and the outputs on the other, which makes it easy to lay out on a board.",
    245: "DIR high sends A1–A8 out on B1–B8, DIR low sends B1–B8 out on A1–A8; OE high turns both ports off (3-state, the A and B pins then only read). Change DIR while OE is high, so the two ports never drive each other.",
    "6B595": "A 74HC595 with power outputs: each rising edge of SRCK shifts SER IN into stage 0 and the stages up one (SRCLR low clears them); a rising edge of RCK copies them into the output register. While G is low, a 1 in the register switches its DRAIN on: an open-drain DMOS transistor that sinks the load's current to ground (a lamp, relay, solenoid or LED string on its own supply up to 50 V, 150 mA each continuous, 500 mA pulsed); G high turns all eight off. A clamp at 50 V inside takes an inductive load's kick. SER OUT (the last stage) feeds the next chip's SER IN. shiftOut(data, clock, MSBFIRST, value) between two edges of RCK fills it; the first bit sent ends on DRAIN7.",
    "6C595": "A 74HC595 with power outputs: each rising edge of SRCK shifts SER IN into stage 0 and the stages up one (CLR low clears them); a rising edge of RCK copies them into the output register. While G is low, a 1 in the register switches its DRAIN on: an open-drain DMOS transistor that sinks the load's current to ground (up to 33 V, 100 mA each continuous, 250 mA pulsed); G high turns all eight off. A clamp at 37 V inside takes an inductive load's kick. SER OUT feeds the next chip's SER IN. shiftOut(data, clock, MSBFIRST, value) between two edges of RCK fills it; the first bit sent ends on DRAIN7.",
    4094: "Each rising clock edge shifts DATA into stage 1 and the stages up one; while STROBE is high the outputs Q1–Q8 follow the stages, while it is low they hold, so a sketch shifts a byte in with STROBE low and pulses it high. OE high turns Q1–Q8 on, low lets them go. QS (the last stage, changing on the rising edge) feeds the next chip's DATA; Q'S changes on the falling edge, for chips clocked slowly."
  };
  // a pin's name where a shift register's differs from the common one (an active-low MR, a CD4000's CLK)
  const SHREG_NAMES = {
    DSA: "serial data in A (ANDed with B)", DSB: "serial data in B (ANDed with A)", DS: "serial data in", SER: "serial data in", DATA: "serial data in",
    CP: "clock (shifts on its rising edge)", CLK: "clock (shifts on its rising edge)", MR: "master reset (low clears)", CE: "clock enable (low: the clock runs)",
    PL: "parallel load (low: D0–D7 go in at once)", PE: "parallel enable (low: D0–D7 go in on the clock)", PS: "parallel/serial (high: PI-1…PI-8 go in at once)",
    RST: "reset (high clears)", STR: "strobe (high: the outputs follow the stages, low: they hold)", OE: "output enable (high: Q1–Q8 on, low: they let go)",
    Q7N: "serial out, inverted (Q̄7)", QS: "serial out QS (last stage, on the rising clock), to the next chip's DATA", QSN: "serial out Q'S (last stage, on the falling clock), for slow clocks",
    DSR: "serial data in, shifting right (into Q0)", DSL: "serial data in, shifting left (into Q7)", S0: "mode select S0", S1: "mode select S1 (S1 S0: 00 hold, 01 right, 10 left, 11 load)",
    OE1: "output enable 1 (low: I/O pins drive)", OE2: "output enable 2 (low: I/O pins drive)"
  };
  // pin names of the buffers and the TPIC chips (by chip)
  const BUF_NAMES = {
    OE: "output enable (low: on, high: 3-state)", "1OE": "output enable of 1Y1–1Y4 (low: on)", "2OE": "output enable of 2Y1–2Y4 (low: on)", OE1: "output enable 1 (both low: outputs on)", OE2: "output enable 2 (both low: outputs on)",
    DIR: "direction (high: A to B, low: B to A)", SERIN: "serial data in", SRCK: "shift register clock (shifts on its rising edge)", SRCLR: "shift register clear (low clears)", CLR: "shift register clear (low clears)",
    RCK: "register clock (the outputs change on its rising edge)", G: "output enable (low: the drains follow the register; high: all off)", SEROUT: "serial data out, to the next chip's SER IN"
  };
  const bufPinName = (m, id) => BUF_NAMES[id] || (/^DRAIN\d$/.test(id) ? `open-drain output ${id.slice(5)}: sinks up to ${Math.round(m.imax * 1000)} mA to ground` : /^\d?A\d$/.test(id) ? (m.chip === "245" ? `port A${id.slice(-1)}: in, or out when DIR is low` : `input ${id}`)
    : /^B\d$/.test(id) ? `port B${id.slice(1)}: in, or out when DIR is high` : /^\d?Y\d?$/.test(id) ? `output ${id} (3-state)` : /^A$/.test(id) ? "input A" : "");
  const isBufChip = m => m.kind === "shreg" && /^(125|244|541|245|6B595|6C595)$/.test(m.chip);
  const LOGIC_PIN_NAMES = { A: "input A", B: "input B", Y: "output", D: "data", CLK: "clock", S: "set (high)", R: "reset (high)", PRE: "preset (low)", CLR: "clear (low)", Q: "output Q", QN: "output Q̄",
    CP: "clock (counts on its falling edge)", MR: "master reset (high)", CE: "clock enable (low)", RST: "reset (high)", CO: "carry out (high for counts 0–4)",
    DS: "serial data in", SHCP: "shift clock (shifts on its rising edge)", STCP: "storage clock, the latch (outputs change on its rising edge)", OE: "output enable (low: outputs on)", Q7S: "serial data out, to the next chip's DS" };
  // a unit's symbol: its box and its pins ({ id, x, y, name, side })
  function logicGeom(m) {
    const ids = logicPinIds(m), P = (id, x, y, side) => ({ id, x, y, side, name: (isBufChip(m) && bufPinName(m, id)) || (m.kind === "shreg" && (SHREG_NAMES[id] || (/^(Q0|Q7)$/.test(id) && /^(165|166|299)$/.test(m.chip) ? "serial out " + id : ""))) || LOGIC_PIN_NAMES[id] || (/^Q\d+$/.test(id) ? "output " + id : /^IO\d+$/.test(id) ? "parallel data in or 3-state out " + id.slice(2) : /^(D|PI)\d+$/.test(id) ? "parallel data in " + id : id) });
    const vdd = m.fam === "cd" ? "VDD" : "VCC", vss = m.fam === "cd" ? "VSS" : "GND";
    const sup = (y0, y1, x) => [Object.assign(P("VCC", x || 0, y0, "t"), { name: `supply (${vdd})` }), Object.assign(P("GND", x || 0, y1, "b"), { name: `ground (${vss})` })];
    switch (m.kind) {
      case "inverter": return { box: [-15, -20, 15, 20], bbox: [-30, -30, 30, 30], pins: [P("A", -30, 0, "l"), P("Y", 30, 0, "r"), ...sup(-30, 30)] };
      case "dff": return { box: [-25, -30, 25, 30], bbox: [-40, -40, 40, 40], pins: [P("D", -40, -20, "l"), P("CLK", -40, 0, "l"), P(ids.ins[2], -10, -40, "t"), P(ids.ins[3], -10, 40, "b"), P("Q", 40, -20, "r"), P("QN", 40, 20, "r"), ...sup(-40, 40, 10)] };
      case "counter": case "johnson": case "sr595": {
        // the outputs start a row down: the top row holds the CTR heading
        const n = ids.outs.length, top = -10 * Math.floor(n / 2) - 20, bot = top + 10 * (n + 2);
        const ys = ids.ins.length === 2 ? [-10, 10] : ids.ins.length === 5 ? [-40, -20, 0, 20, 40] : [-10, 0, 10], left = ids.ins.map((id, k) => P(id, -40, ys[k], "l"));
        return { box: [-25, top, 25, bot], bbox: [-40, top - 10, 40, bot + 10], pins: [...left, ...ids.outs.map((id, i) => P(id, 40, top + 10 * (i + 2), "r")), ...sup(top - 10, bot + 10)] };
      }
      case "shreg": {
        // the inputs down the left, the outputs (with the 299's I/O pins) down the right, a row each, under the SRG heading
        // (the 74HC245: its A port on the left with DIR and OE, its B port on the right)
        const io = ids.io || [], rt = ids.right || ids.outs, left = ids.ins.filter(id => !io.includes(id)).concat(ids.right ? ids.outs.filter(id => !rt.includes(id)) : []);
        const rows = Math.max(left.length, rt.length), top = -10 * Math.floor(rows / 2) - 20, bot = top + 10 * (rows + 2);
        return { box: [-25, top, 25, bot], bbox: [-40, top - 10, 40, bot + 10], pins: [...left.map((id, i) => P(id, -40, top + 10 * (i + 2), "l")), ...rt.map((id, i) => P(id, 40, top + 10 * (i + 2), "r")), ...sup(top - 10, bot + 10)] };
      }
      default: return { box: [-15, -20, 15, 20], bbox: [-30, -30, 30, 30], pins: [P("A", -30, -10, "l"), P("B", -30, 10, "l"), P("Y", 30, 0, "r"), ...sup(-30, 30)] };
    }
  }
  // a unit's symbol pins in package order (the units' lists): inputs, then the outputs not also inputs
  const logicPinOrder = m => { const ids = logicPinIds(m), io = ids.io || []; return ids.ins.filter(id => !io.includes(id)).concat(ids.outs); };
  // the package pin of each symbol pin of unit k (1…), supplies included
  function logicPinNumbers(m, k) {
    const u = m.units[k - 1] || m.units[0], out = {};
    logicPinOrder(m).forEach((id, i) => { out[id] = String(u[i]); });
    out.VCC = m.vccPin || String(m.pkg); out.GND = m.gndPin || String(m.pkg / 2);
    return out;
  }

  // a unit as an XSPICE subcircuit for the SPICE export (ngspice): pins ins…, outs…, VCC, GND. Each
  // input read against the rails through ngspice's hyst model (the two thresholds) into an
  // adc_bridge, the logic as d_ models (a ripple counter as toggle flip-flops, the 4017 as a
  // five-stage Johnson ring and its decoding gates), each output a dac_bridge scaled to the rails
  // behind the output resistance. The output's current comes from GND here, not from VCC
  // a shift register's logic for the SPICE export, as XSPICE models: a D flip-flop per stage, gates in front of
  // each for the load or the mode, an asynchronous load as each stage's set and reset. Returns the enable net
  // of each 3-state output ({ id: net })
  function shregSpice(m, name, L, g, z) {
    const dl = id => "d_" + id, q = id => "q_" + id, d = g(m.tpd), ff = `${name}_ff`, A = (k, ins, out, model) => L.push(`Ag_${k} [${ins.join(" ")}] ${out} ${name}_${model}`), tri = {};
    const buf = (from, id) => L.push(`Ab_${id} ${from} ${q(id)} ${name}_buf`);
    const stage = (i, data, clk, set, rst) => L.push(`Ag_s${i} ${data} ${clk} ${set || "NULL"} ${rst || "NULL"} sg${i} NULL ${ff}`);
    const prev = (i, first) => (i ? "sg" + (i - 1) : first);
    switch (m.chip) {
      case "164":
        A("in", [dl("DSA"), dl("DSB")], "sin", "and");
        for (let i = 0; i < 8; i++) { stage(i, prev(i, "sin"), dl("CP"), null, "~" + dl("MR")); buf("sg" + i, "Q" + i); }
        break;
      case "165": case "4021": {
        // the asynchronous load: each stage set (its input high) or reset (low) while the load is on
        const c165 = m.chip === "165", ld = c165 ? "~" + dl("PL") : dl("PS"), ser = dl(c165 ? "DS" : "SER"), par = i => dl(c165 ? "D" + i : "PI" + (i + 1));
        let ck = dl("CLK");
        if (c165) { A("ck", [dl("CP"), dl("CE")], "ck", "or"); ck = "ck"; }
        for (let i = 0; i < 8; i++) { A("ld" + i, [ld, par(i)], "ls" + i, "and"); A("lr" + i, [ld, "~" + par(i)], "lr" + i, "and"); stage(i, prev(i, ser), ck, "ls" + i, "lr" + i); }
        if (c165) { buf("sg7", "Q7"); L.push(`Ai_q7n sg7 ${q("Q7N")} ${name}_inv`); } else { buf("sg5", "Q6"); buf("sg6", "Q7"); buf("sg7", "Q8"); }
        break;
      }
      case "166":
        A("ck", [dl("CP"), dl("CE")], "ck", "or");
        for (let i = 0; i < 8; i++) { A("sh" + i, [dl("PE"), prev(i, dl("DS"))], "sh" + i, "and"); A("pl" + i, ["~" + dl("PE"), dl("D" + i)], "pl" + i, "and"); A("dn" + i, ["sh" + i, "pl" + i], "dn" + i, "or"); stage(i, "dn" + i, "ck", null, "~" + dl("MR")); }
        buf("sg7", "Q7");
        break;
      case "4015":
        for (let i = 0; i < 4; i++) { stage(i, prev(i, dl("DATA")), dl("CLK"), null, dl("RST")); buf("sg" + i, "Q" + (i + 1)); }
        break;
      case "4094":
        // the stages give QS in the clock's time; the latch adds the rest of the parallel outputs' delay, its
        // enable the strobe's; Q'S takes the last stage on the falling clock
        for (let i = 0; i < 8; i++) {
          stage(i, prev(i, dl("DATA")), dl("CLK"));
          L.push(`Ag_l${i} sg${i} ${dl("STR")} NULL NULL ${q("Q" + (i + 1))} NULL ${name}_lat`);
          tri["Q" + (i + 1)] = "en";
        }
        buf("sg7", "QS");
        L.push(`Ag_qsn sg7 ~${dl("CLK")} NULL NULL ${q("QSN")} NULL ${name}_ffn`, `Ab_en ${dl("OE")} en ${name}_en`);
        L.push(`.model ${name}_lat d_dlatch(data_delay=${g(m.pdelay - m.tpd)} enable_delay=${g(m.sdelay)} set_delay=${z} reset_delay=${z} ic=0 rise_delay=${z} fall_delay=${z})`,
          `.model ${name}_ffn d_dff(clk_delay=${g(m.ndelay)} ic=0 rise_delay=${z} fall_delay=${z})`, `.model ${name}_en d_buffer(rise_delay=${g(m.edelay)} fall_delay=${g(m.edelay)})`);
        break;
      case "299":
        // S1 S0 picks each stage's input: itself (00), the stage below or DSR (01), the stage above or DSL (10), its I/O pin (11)
        for (let i = 0; i < 8; i++) {
          A("h" + i, ["~" + dl("S1"), "~" + dl("S0"), "sg" + i], "h" + i, "and");
          A("r" + i, ["~" + dl("S1"), dl("S0"), i ? "sg" + (i - 1) : dl("DSR")], "r" + i, "and");
          A("l" + i, [dl("S1"), "~" + dl("S0"), i < 7 ? "sg" + (i + 1) : dl("DSL")], "l" + i, "and");
          A("p" + i, [dl("S1"), dl("S0"), dl("IO" + i)], "p" + i, "and");
          A("n" + i, ["h" + i, "r" + i, "l" + i, "p" + i], "n" + i, "or");
          stage(i, "n" + i, dl("CP"), null, "~" + dl("MR"));
          buf("sg" + i, "IO" + i); tri["IO" + i] = "en";
        }
        buf("sg0", "Q0"); buf("sg7", "Q7");
        A("ld", [dl("S0"), dl("S1")], "ld", "and"); A("en0", ["~" + dl("OE1"), "~" + dl("OE2"), "~ld"], "en0", "and"); L.push(`Ab_en en0 en ${name}_en`);
        L.push(`.model ${name}_en d_buffer(rise_delay=${d} fall_delay=${d})`);
        break;
      case "125": case "244": case "541": case "245": {
        // a buffer's data path in tpd (bd), each enable in the mean of ten and tdis (ed)
        const bd = (from, id) => L.push(`Ab_${id} ${from} ${q(id)} ${name}_bd`), en = (net, ins) => { A("e" + net, ins, net + "0", "and"); L.push(`Ax_${net} ${net}0 ${net} ${name}_ed`); };
        if (m.chip === "125") { bd(dl("A"), "Y"); L.push(`Ax_en ~${dl("OE")} en ${name}_ed`); tri.Y = "en"; }
        if (m.chip === "244") for (const gq of [1, 2]) { L.push(`Ax_en${gq} ~${dl(gq + "OE")} en${gq} ${name}_ed`); for (let i = 1; i <= 4; i++) { bd(dl(`${gq}A${i}`), `${gq}Y${i}`); tri[`${gq}Y${i}`] = "en" + gq; } }
        if (m.chip === "541") { en("en", ["~" + dl("OE1"), "~" + dl("OE2")]); for (let i = 1; i <= 8; i++) { bd(dl("A" + i), "Y" + i); tri["Y" + i] = "en"; } }
        if (m.chip === "245") {
          en("eb", ["~" + dl("OE"), dl("DIR")]); en("ea", ["~" + dl("OE"), "~" + dl("DIR")]);
          for (let i = 1; i <= 8; i++) { bd(dl("A" + i), "B" + i); tri["B" + i] = "eb"; bd(dl("B" + i), "A" + i); tri["A" + i] = "ea"; }
        }
        L.push(`.model ${name}_bd d_buffer(rise_delay=${d} fall_delay=${d})`, `.model ${name}_ed d_buffer(rise_delay=${g(m.edelay)} fall_delay=${g(m.edelay)})`);
        break;
      }
      case "6B595": case "6C595": {
        // the stages (SRCK, cleared by CLR low), the output register (RCK: the rest of RCK's delay after the enable's),
        // each drain's enable = its bit AND NOT G in the enable's delay; the drains' level is always low (zero)
        const clr = dl(m.chip === "6B595" ? "SRCLR" : "CLR");
        L.push(`Ag_zero zero ${name}_zero`, `.model ${name}_zero d_pulldown`);
        for (let i = 0; i < 8; i++) {
          stage(i, prev(i, dl("SERIN")), dl("SRCK"), null, "~" + clr);
          L.push(`Ag_r${i} sg${i} ${dl("RCK")} NULL NULL rg${i} NULL ${name}_rg`);
          A("e" + i, ["rg" + i, "~" + dl("G")], "e" + i + "0", "and"); L.push(`Ax_${i} e${i}0 en${i} ${name}_ed`, `Ab_DRAIN${i} zero ${q("DRAIN" + i)} ${name}_buf`);
          tri["DRAIN" + i] = "en" + i;
        }
        buf("sg7", "SEROUT");
        L.push(`.model ${name}_rg d_dff(clk_delay=${g(Math.max(m.pdelay - m.edelay, 1e-12))} ic=0 rise_delay=${z} fall_delay=${z})`, `.model ${name}_ed d_buffer(rise_delay=${g(m.edelay)} fall_delay=${g(m.edelay)})`);
        break;
      }
    }
    L.push(`.model ${ff} d_dff(clk_delay=${d} set_delay=${d} reset_delay=${d} ic=0 rise_delay=${z} fall_delay=${z})`, `.model ${name}_buf d_buffer(rise_delay=${z} fall_delay=${z})`,
      `.model ${name}_inv d_inverter(rise_delay=${z} fall_delay=${z})`, `.model ${name}_and d_and(rise_delay=${z} fall_delay=${z})`, `.model ${name}_or d_or(rise_delay=${z} fall_delay=${z})`);
    return tri;
  }

  function logicSpice(model, name) {
    const m = LOGIC_ICS[model] || LOGIC_ICS["74HC00"], F = LOGIC_FAMS[m.fam], { ins, outs } = logicPinIds(m), th = m.schmitt ? F.st : F.th, g = v => +(+v).toPrecision(6), d = g(m.tpd), z = 1e-12;
    const L = [`.subckt ${name} ${logicPinOrder(m).join(" ")} VCC GND`, `* ${model} (${m.use}), one unit; thresholds ${th[0]} and ${th[1]} of the supply`];
    L.push(`.model ${name}_hy hyst(in_low=${g((th[0] + th[1]) / 2 - 1e-5)} in_high=${g((th[0] + th[1]) / 2 + 1e-5)} hyst=${g((th[1] - th[0]) / 2)} out_lower_limit=0 out_upper_limit=1 input_domain=0.001 fraction=TRUE)`,
      `.model ${name}_ad adc_bridge(in_low=0.5 in_high=0.5 rise_delay=${z} fall_delay=${z})`, `.model ${name}_da dac_bridge(out_low=0 out_high=1 out_undef=0.5 t_rise=${g(F.tt)} t_fall=${g(F.tt)})`);
    ins.forEach(id => L.push(`Bn_${id} n_${id} 0 V=(V(${id})-V(GND))/max(V(VCC)-V(GND),1e-3)`, `Ah_${id} n_${id} h_${id} ${name}_hy`, `Aa_${id} [h_${id}] [d_${id}] ${name}_ad`,
      `C_${id} ${id} GND ${g(F.cin)}`, `Dl_${id} GND ${id} ${name}_cl`, `Dh_${id} ${id} VCC ${name}_cl`));
    L.push(`.model ${name}_cl D(IS=1e-15 N=1)`);
    const dl = id => "d_" + id;
    let q = dl, tri = {};
    switch (m.kind) {
      case "shreg": tri = shregSpice(m, name, L, g, z); q = id => "q_" + id; break;
      case "dff": {
        const inv = m.lowSR ? "~" : "";
        L.push(`Ag ${dl("D")} ${dl("CLK")} ${inv}${dl(ins[2])} ${inv}${dl(ins[3])} ${q("Q")} ${q("QN")} ${name}_ff`, `.model ${name}_ff d_dff(clk_delay=${d} set_delay=${d} reset_delay=${d} ic=0 rise_delay=${z} fall_delay=${z})`);
        break;
      }
      case "counter":
        L.push(`Ag_one one ${name}_one`, `.model ${name}_one d_pullup`);
        outs.forEach((id, i) => L.push(`Ag${i} one ${i ? "~" + q(outs[i - 1]) : "~" + dl("CP")} NULL ${dl("MR")} ${q(id)} NULL ${name}_t${i ? 1 : 0}`));
        L.push(`.model ${name}_t0 d_tff(clk_delay=${d} reset_delay=${d} ic=0 rise_delay=${z} fall_delay=${z})`, `.model ${name}_t1 d_tff(clk_delay=${g(m.stage)} reset_delay=${d} ic=0 rise_delay=${z} fall_delay=${z})`);
        break;
      case "johnson":
        L.push(`Ag_ck [${dl("CLK")} ~${dl("CE")}] ck ${name}_and`);
        for (let i = 0; i < 5; i++) L.push(`Ag_s${i} ${i ? "s" + (i - 1) : "~s4"} ck NULL ${dl("RST")} s${i} NULL ${name}_ff`);
        [["~s0", "~s4"], ["s0", "~s1"], ["s1", "~s2"], ["s2", "~s3"], ["s3", "~s4"], ["s0", "s4"], ["~s0", "s1"], ["~s1", "s2"], ["~s2", "s3"], ["~s3", "s4"]].forEach((ab, i) => L.push(`Ag_q${i} [${ab.join(" ")}] ${q("Q" + i)} ${name}_and`));
        L.push(`Ag_co ~s4 ${q("CO")} ${name}_buf`, `.model ${name}_ff d_dff(clk_delay=${g(m.tpd - 2 * z)} reset_delay=${g(m.tpd - 2 * z)} ic=0 rise_delay=${z} fall_delay=${z})`,
          `.model ${name}_and d_and(rise_delay=${z} fall_delay=${z})`, `.model ${name}_buf d_buffer(rise_delay=${z} fall_delay=${z})`);
        break;
      case "sr595":
        // sixteen flip-flops: the shift stages (cleared by MR low) and the output latches. OE is not in this
        // model: ngspice's dac_bridge cannot let go of its node, so the outputs are always driven here
        L.push(`* OE is not modelled in this export: the outputs are always driven`);
        for (let i = 0; i < 8; i++) L.push(`Ag_s${i} ${i ? "s" + (i - 1) : dl("DS")} ${dl("SHCP")} NULL ~${dl("MR")} s${i} NULL ${name}_ff`, `Ag_t${i} s${i} ${dl("STCP")} NULL NULL ${q("Q" + i)} NULL ${name}_ff`);
        L.push(`Ag_q7s s7 ${q("Q7S")} ${name}_buf`, `.model ${name}_ff d_dff(clk_delay=${d} reset_delay=${d} ic=0 rise_delay=${z} fall_delay=${z})`, `.model ${name}_buf d_buffer(rise_delay=${z} fall_delay=${z})`);
        break;
      case "inverter": L.push(`Ag ${dl("A")} ${q("Y")} ${name}_g`, `.model ${name}_g d_inverter(rise_delay=${d} fall_delay=${d})`); break;
      default: L.push(`Ag [${dl("A")} ${dl("B")}] ${q("Y")} ${name}_g`, `.model ${name}_g d_${m.kind}(rise_delay=${d} fall_delay=${d})`);
    }
    const od = logicPinIds(m).od || [];
    outs.forEach(id => L.push(`Ao_${id} [${q(id)}] [s_${id}] ${name}_da`, `Bo_${id} m_${id} GND V=V(s_${id})*(V(VCC)-V(GND))`, `Ro_${id} m_${id} ${tri[id] ? "x_" + id : id} ${od.includes(id) ? m.rds : F.rout}`));
    // an open-drain output's body diode and clamp
    od.forEach(id => L.push(`Db_${id} GND ${id} ${name}_bd1`));
    if (od.length) L.push(`.model ${name}_bd1 D(IS=1e-12 N=1.2 BV=${m.vclamp} IBV=1e-3)`);
    // a 3-state output: a switch after its resistance, closed while its enable is high
    const ens = [...new Set(Object.values(tri))];
    ens.forEach(e => L.push(`Ae_${e} [${e}] [v_${e}] ${name}_de`));
    Object.keys(tri).forEach(id => L.push(`S_${id} x_${id} ${id} v_${tri[id]} 0 ${name}_sw`));
    if (ens.length) L.push(`.model ${name}_de dac_bridge(out_low=0 out_high=1 out_undef=0 t_rise=1e-10 t_fall=1e-10)`, `.model ${name}_sw sw(vt=0.5 ron=1e-3 roff=1e12)`);
    L.push(`.ends ${name}`);
    return L;
  }

  // the amplifier of a dual or quad from the designation suffix: DA1.2 is the second one
  const opampUnit = c => { const m = OPAMPS[c.params.model] || OPAMPS.TL071, k = +((/\.(\d+)$/.exec(c.label || "") || [])[1] || 1); return k >= 1 && k <= m.units ? k : 1; };
  // the engine's macromodel (sim-engine.js Semi.opamp) from the datasheet values: stage two has a
  // gain of 1000, stage one the rest; with the Miller capacitor Cc, gm1 = 2π·GBW·Cc and i1 = SR·Cc.
  // Above 3 MHz stage two's gm grows with the GBW, so its pole stays as far above it
  function opampModel(m) {
    const cc = m.cc || 30e-12, gm1 = 2 * Math.PI * m.gbw * cc, k = Math.max(1, m.gbw / 3e6), gm2 = 2e-3 * k, r2 = 5e5 / k;
    return { gm1, i1: m.sr * cc, r1: m.a0 / (gm1 * gm2 * r2), gm2, i2: 2e-3 * k, r2, rin: m.rin, ib: m.ib, ro: m.ro, isc: m.isc, isk: m.isk, dhi: m.dhi, dlo: m.dlo, iq: m.iq };
  }
  // the catalog of a transistor part type, and which types are transistors (FETs: Vds, Id, Vgs)
  // A bus's members from its name, as KiCad reads them: D[0..7] → D0 … D7 (D[7..0] counts down),
  // {SDA SCL} → SDA, SCL, a prefix before braces names each member PRE.SDA, members of a group may be
  // vectors themselves ({D[0..3] CLK}); a plain name is a bus of one. Upper and lower case kept.
  function busMembers(name) {
    const t = String(name || "").trim();
    const vec = s => { const m = /^(.*?)\[(\d+)\.\.(\d+)\]$/.exec(s.trim()); if (!m) return s.trim() ? [s.trim()] : []; const a = +m[2], b = +m[3], out = []; if (Math.abs(a - b) > 255) return []; for (let k = a; a <= b ? k <= b : k >= b; k += a <= b ? 1 : -1) out.push(m[1] + k); return out; };
    const g = /^([^{}]*)\{([^{}]*)\}$/.exec(t);
    if (g) { const pre = g[1].trim(); return g[2].split(/[\s,]+/).filter(Boolean).flatMap(vec).map(m => (pre ? pre + "." : "") + m); }
    return vec(t);
  }
  const isBusName = n => busMembers(n).length > 1 || /\[\d+\.\.\d+\]|\{.*\}/.test(String(n || ""));
  const isTransistor = t => /^(npn|pnp|nmos|pmos|njf|pjf)$/.test(t), isFet = t => /^(nmos|pmos|njf|pjf)$/.test(t);
  const semiTable = t => (t === "npn" || t === "pnp" ? BJTS : t === "njf" || t === "pjf" ? JFETS : MOSFETS);
  const semiRating = m => `${m.v} V, ${m.i} A, ${m.p} W, ${m.pkg}`;
  // the Type list of a transistor; a third element sorts the entry under a heading (Silicon / Germanium)
  // BJTs: germanium apart; silicon by size: small signal (TO-92, TO-18, arrays), drivers (TO-126,
  // small TO-220, under 30 W), power; the Soviet silicon parts under their own heading
  const bjtGroup = (k, m) => m.ge ? "Germanium" : /\(USSR\)/.test(m.use || "") ? "Silicon, USSR" : /^(TO-92|TO-18|TO-5|KT-13|SO|SOT)/.test(m.pkg || "TO-92") ? "Silicon, small signal" : m.p < 30 ? "Silicon, drivers" : "Silicon, power";
  const semiOptions = (tab, pol) => () => Object.entries(tab).filter(([, m]) => m.pol === pol).map(([k, m]) => [k, `${k} · ${m.v} V ${m.i} A ${m.p} W · ${m.use}`, tab === BJTS ? bjtGroup(k, m) : undefined]);
  // Mirror (M), for every part that can be rotated: the inspector field is added by the CAD
  // (cad-app.js), so new parts get it without listing it here
  const FLIP_FIELD = { key: "flip", label: "Mirror (M)", kind: "select", options: [["no", "No"], ["yes", "Mirrored left–right"]] };
  // A transistor's model at junction temperature t (°C; the data are at 25 °C), as SPICE scales
  // it: IS ∝ (T/T0)³·exp(Eg/k·(1/T0 − 1/T)) with Eg 0.67 eV germanium, 1.11 eV silicon, so VBE
  // falls about 2 mV/°C; BF and BR ∝ (T/T0)^1.5; vt = kT/q. Germanium leakage doubles every 10 °C.
  const T0 = 298.15, K_Q = 8.617333e-5;
  function bjtAt(m, t) {
    const T = (isFinite(t) ? t : 25) + 273.15, r = T / T0, eg = m.ge ? 0.67 : 1.11;
    return Object.assign({}, m, { is: m.is * Math.pow(r, 3) * Math.exp(eg / K_Q * (298.15 / 300.15) * (1 / T0 - 1 / T)), bf: m.bf * Math.pow(r, 1.5), br: (m.br || 1) * Math.pow(r, 1.5),
      vt: 0.025852 * r,   // the simulator's kT/q at 25 °C, scaled (it is SPICE's at 27 °C: the band gap's term on that scale too)
      icbo: m.icbo ? m.icbo * Math.pow(2, (T - T0) / 10) : 0, t: T - 273.15 });
  }
  // A BJT's thermal path for self-heating (the engine's therm): junction→case rjc and case→air rca
  // (°C/W), case heat capacity cc (J/K), from its package and Ptot. A power part's Ptot is at a 25 °C
  // case, so rjc = (Tjmax − 25)/Ptot and the case meets the air through its package's free-air
  // resistance; a small part's Ptot is in free air, the whole path, about a third of it inside.
  // Tjmax: 150 °C silicon, 90 °C germanium.
  const PKG_RJA = { "TO-126": 100, "TO-220": 62.5, "TO-220F": 62.5, "TO-247": 40, "TO-3P": 40, "TO-264": 35, "TO-3": 35, "TO-1": 35, "SOT-9": 60 };
  const PKG_CC = { "TO-92": 0.1, "TO-18": 0.1, "TO-5": 0.2, "TO-126": 0.5, "TO-220": 1, "TO-220F": 1, "TO-247": 2, "TO-3P": 2, "TO-264": 3, "TO-3": 5, "TO-1": 5, "SOT-9": 1 };
  function bjtThermal(m) {
    const tjmax = m.ge ? 90 : 150, rth = (tjmax - 25) / Math.max(m.p || 0.5, 0.05), rja = PKG_RJA[m.pkg];
    const cc = PKG_CC[m.pkg] || 0.2;
    if (rja && m.p > 1) return { rjc: rth, rca: Math.max(rja - rth, 5), cc, tjmax };
    return { rjc: rth / 3, rca: rth * 2 / 3, cc, tjmax };
  }
  // BJT and MOSFET parts: same pins (C/D up, B/G left, E/S down) for both polarities
  function bjtPart(pol) {
    const def = pol > 0 ? "2N3904" : "2N3906";
    return {
      name: pol > 0 ? "NPN transistor" : "PNP transistor", prefix: "VT", group: "Semiconductors", bbox: [-30, -30, 22, 30],
      defaults: { model: def },
      pins: () => [{ id: "C", x: 10, y: -30, name: "collector" }, { id: "B", x: -30, y: 0, name: "base" }, { id: "E", x: 10, y: 30, name: "emitter" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: semiOptions(BJTS, pol), wide: true },
        // junction temperature: the ambient, or warmer for a part that runs hot or sits by a tube;
        // with self-heating, the air around it
        { key: "temp", label: "Temperature", unit: "°C", kind: "number", min: -40, max: 150, dflt: 25 },
        // self-heating: the junction runs at the temperature its own dissipation gives, in free air
        // or on a heatsink that every part set to the same heatsink shares (a VBE multiplier with its outputs)
        { key: "thermal", label: "Cooling", kind: "select", options: COOLING },
        { key: "hsm", label: "Heatsink", kind: "select", wide: true, options: () => heatsinkOptions("Own value (Heatsink Rth)"), when: c => /^hs/.test(c.params.thermal || "") },
        { key: "hsr", label: "Heatsink Rth", unit: "°C/W", kind: "number", min: 0.05, max: 100, dflt: 1.5, when: c => /^hs/.test(c.params.thermal || "") && !HEATSINKS[c.params.hsm] }],
      info: c => { const m = BJTS[c.params.model] || BJTS[def], t = isFinite(c.params.temp) ? c.params.temp : 25, a = bjtAt(m, t);
        const th = c.params.thermal ? bjtThermal(m) : null, cool = th ? (c.params.thermal === "air" ? `, self-heating in free air (Rth j-c ${+th.rjc.toFixed(1)} °C/W, case to air ${+th.rca.toFixed(0)} °C/W)` : `, self-heating on heatsink ${c.params.thermal.slice(2)} (Rth j-c ${+th.rjc.toFixed(2)} °C/W, 0.5 °C/W insulator, heatsink ${HEATSINKS[c.params.hsm] ? `${HEATSINKS[c.params.hsm].maker} ${c.params.hsm}, ` : ""}${hsRsa(c.params)} °C/W)`) + `, Tj max ${th.tjmax} °C` : "";
        return `${c.params.model} (${m.use}): Vceo ${m.v} V, Ic ${m.i} A, Ptot ${m.p} W, ${m.pkg}. Model: Gummel-Poon${m.ge ? " (germanium)" : ""} at ${t} °C${th ? " ambient" + cool : ""}, hFE ≈ ${Math.round(a.bf)}, Early voltage ${Math.round(m.vaf)} V${m.rb || m.re ? `, base resistance ${m.rb || 0} Ω, emitter resistance ${fmtEng(m.re || 0, "Ω")}` : ""}${m.ge ? `, leakage ICBO ${fmtEng(a.icbo, "A", 2)} (${fmtEng(m.icbo, "A", 2)} at 25 °C, doubling every 10 °C)` : ""}.`; },
      build: (c, net, alloc, out) => {
        const m = bjtAt(Object.assign({}, BJTS[c.params.model] || BJTS[def], { pol }), c.params.temp);
        // base and emitter resistance: the junctions sit on inner nodes behind them, the capacitances too
        const b = m.rb ? alloc() : net("B"), e = m.re ? alloc() : net("E");
        out.push(Object.assign({ id: c.id, kind: "BJT", nodes: [net("C"), b, e], model: { pol, is: m.is, bf: m.bf, br: m.br, vaf: m.vaf, ikf: m.ikf, nf: m.nf || 1, vt: m.vt, icbo: m.icbo, t: m.t, ge: m.ge ? 1 : 0, rb: m.rb || 0, re: m.re || 0 } },
          m.rb || m.re ? { ext: [net("C"), net("B"), net("E")] } : {}, c.params.thermal ? bjtTherm(c, BJTS[c.params.model] || BJTS[def], pol) : {}));
        if (m.rb) out.push({ id: c.id + "#rb", kind: "R", nodes: [net("B"), b], r: m.rb });
        if (m.re) out.push({ id: c.id + "#re", kind: "R", nodes: [e, net("E")], r: m.re });
        out.push({ id: c.id + "#cbe", kind: "C", nodes: [b, e], c: m.cbe }, { id: c.id + "#cbc", kind: "C", nodes: [b, net("C")], c: m.cbc });
      }
    };
  }
  // the engine's self-heating fields for a BJT: its model at 25 °C (model0) and its thermal path (therm)
  function bjtTherm(c, base, pol) {
    const m0 = bjtAt(Object.assign({}, base, { pol }), 25), th = bjtThermal(base), ta = isFinite(c.params.temp) ? +c.params.temp : 25, hs = c.params.thermal;
    return { model0: { pol, is: m0.is, bf: m0.bf, br: m0.br, vaf: m0.vaf, ikf: m0.ikf, nf: m0.nf || 1, vt: m0.vt, icbo: m0.icbo, t: 25, ge: m0.ge ? 1 : 0, rb: m0.rb || 0, re: m0.re || 0 },
      therm: { ta, rjc: th.rjc, rca: th.rca, cc: th.cc, tjmax: th.tjmax, sink: /^hs/.test(hs) ? hs : "", rsa: hsRsa(c.params), cs: 100 } };
  }
  function mosPart(pol) {
    const def = pol > 0 ? "IRF820" : "IRF9610";
    return {
      name: pol > 0 ? "N-channel MOSFET" : "P-channel MOSFET", prefix: "VT", group: "Semiconductors", bbox: [-30, -30, 22, 30],
      defaults: { model: def },
      pins: () => [{ id: "D", x: 10, y: -30, name: "drain" }, { id: "G", x: -30, y: 10, name: "gate" }, { id: "S", x: 10, y: 30, name: "source" }],
      value: c => c.params.model,
      // (the simulation has no self-heating for a MOSFET: its heatsink is for the board's thermal map and 3D view)
      fields: [{ key: "model", label: "Type", kind: "select", options: semiOptions(MOSFETS, pol), wide: true },
        { key: "hsm", label: "Heatsink", kind: "select", wide: true, options: () => heatsinkOptions("None (or pick one on the board)"), when: c => /^TO-(126|220|247|3P|264)/.test((MOSFETS[c.params.model] || {}).pkg || "") }],
      info: c => { const m = MOSFETS[c.params.model] || MOSFETS[def]; return `${c.params.model} (${m.use}): Vds ${m.v} V, Id ${m.i} A, Ptot ${m.p} W, ${m.pkg}. Model: square law, ${m.vto < 0 === pol > 0 ? "depletion, Vgs(off)" : "threshold"} ${m.vto} V, Kp ${m.kp} A/V²; body diode included.`; },
      build: (c, net, alloc, out) => {
        const m = MOSFETS[c.params.model] || MOSFETS[def], d = net("D"), g = net("G"), s = net("S");
        out.push({ id: c.id, kind: "MOS", nodes: [d, g, s], model: { pol, vto: m.vto, kp: m.kp, lambda: m.lambda } });
        out.push({ id: c.id + "#body", kind: "D", nodes: pol > 0 ? [s, d] : [d, s], is: 1e-12, n: 1.5 });
        out.push({ id: c.id + "#cgs", kind: "C", nodes: [g, s], c: m.cgs }, { id: c.id + "#cgd", kind: "C", nodes: [g, d], c: m.cgd });
      }
    };
  }

  // a comparator: the op-amp's box with the step of a comparator in place of ∞ (IEC 60617 S01248);
  // gnd: the emitter of its open-collector output on a pin of its own (an LM311)
  function drawComp(ctx, c, gnd) {
    ctx.fillStyle = COL.fill; ctx.fillRect(-30, -30, 60, 60); ctx.strokeRect(-30, -30, 60, 60);
    line(ctx, [-40, -10, -30, -10]); line(ctx, [-40, 10, -30, 10]); line(ctx, [30, 0, 40, 0]); line(ctx, [0, -40, 0, -30]); line(ctx, [0, 30, 0, 40]);
    if (gnd) line(ctx, [20, 30, 20, 40]);
    ctx.save(); ctx.lineWidth = 1.5; line(ctx, [-6, -22, 6, -16, -6, -10, -6, -22]); line(ctx, [10, -11, 15, -11, 15, -21, 20, -21]); ctx.restore();
    ctx.font = "12px ui-monospace, monospace"; ctx.fillStyle = COL.value; ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.fillText("−", -26, -10); ctx.fillText("+", -26, 10);
    ctx.font = "8px ui-monospace, monospace"; ctx.textAlign = "center";
    ctx.fillText("V+", -10, -24); ctx.fillText("V−", -10, 24);
    if (gnd) { ctx.font = "7px ui-monospace, monospace"; ctx.fillText("E", 20, 24); }
  }
  // an optocoupler (IEC 60617 S00691): the LED on the left, the phototransistor on the right, light
  // arrows between them, in one case; base: the transistor's base on a pin of its own (a 4N25)
  function drawOpto(ctx, c, base) {
    ctx.save(); ctx.lineWidth = 1; ctx.strokeRect(-24, -22, 48, 44); ctx.restore();
    line(ctx, [-30, -10, -14, -10, -14, -6]); line(ctx, [-30, 10, -14, 10, -14, 6]);
    ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(-8, -6); ctx.lineTo(-14, 5); ctx.closePath(); ctx.stroke(); line(ctx, [-20, 5, -8, 5]);
    ctx.save(); ctx.lineWidth = 2.5; line(ctx, [8, -8, 8, 8]); ctx.restore();
    line(ctx, [30, -10, 18, -10, 8, -3]); line(ctx, [8, 3, 18, 10, 30, 10]);
    arrowHead(ctx, 18, 10, 10, 7, 5, 2.5);
    if (base) line(ctx, [8, 0, 2, 0, 2, -16, 10, -16, 10, -30]);
    ctx.lineWidth = 1.2;
    [-4, 3].forEach(y => { line(ctx, [-5, y, base ? -1 : 3, y]); arrowHead(ctx, base ? 1 : 5, y, 1, 0, 4, 2); });
  }

  // SPICE parts (LIB.spice): the symbols one can take, each with the pins of the part it is drawn
  // as, in the order models usually list them; "box" is a rectangle with every pin of the model
  const COMP_PINS = [{ id: "-", x: -40, y: -10, name: "inverting input" }, { id: "+", x: -40, y: 10, name: "non-inverting input" }, { id: "OUT", x: 40, y: 0, name: "output" },
    { id: "V+", x: 0, y: -40, name: "positive supply" }, { id: "V-", x: 0, y: 40, name: "negative supply" }, { id: "E", x: 20, y: 40, name: "output's emitter (its ground)" }];
  const OPTO_PINS = [{ id: "A", x: -30, y: -10, name: "LED anode" }, { id: "K", x: -30, y: 10, name: "LED cathode" }, { id: "C", x: 30, y: -10, name: "collector" }, { id: "E", x: 30, y: 10, name: "emitter" }, { id: "B", x: 10, y: -30, name: "base" }];
  const SPICE_SYMS = {
    opamp: { type: "opamp", name: "Op-amp", pins: ["+", "-", "V+", "V-", "OUT"], prefix: "DA" },
    npn: { type: "npn", name: "NPN transistor", pins: ["C", "B", "E"], prefix: "VT" }, pnp: { type: "pnp", name: "PNP transistor", pins: ["C", "B", "E"], prefix: "VT" },
    nmos: { type: "nmos", name: "N-channel MOSFET", pins: ["D", "G", "S"], prefix: "VT" }, pmos: { type: "pmos", name: "P-channel MOSFET", pins: ["D", "G", "S"], prefix: "VT" },
    // four terminals (a BSIM model's IC transistor): the bulk on its own pin
    nmos4: { type: "nmos", name: "N-channel MOSFET with bulk", pins: ["D", "G", "S", "B"], prefix: "VT", bulk: 1 }, pmos4: { type: "pmos", name: "P-channel MOSFET with bulk", pins: ["D", "G", "S", "B"], prefix: "VT", bulk: -1 },
    njf: { type: "njf", name: "N-channel JFET", pins: ["D", "G", "S"], prefix: "VT" }, pjf: { type: "pjf", name: "P-channel JFET", pins: ["D", "G", "S"], prefix: "VT" },
    diode: { type: "diode", name: "Diode", pins: ["A", "K"], prefix: "VD" }, zener: { type: "zener", name: "Zener diode", pins: ["A", "K"], prefix: "VD" },
    // the parts below have a drawing of their own (own: its box, its pins, how it is drawn); erc: whose pin roles they take (cad-erc.js)
    // a three-terminal regulator: G its ground, or its ADJ pin (params.adj)
    reg: { type: "reg", name: "Voltage regulator (3 pins)", pins: ["I", "G", "O"], prefix: "DA", erc: "reg",
      own: { bbox: [-40, -20, 40, 30], pins: [{ id: "I", x: -40, y: 0, name: "input" }, { id: "O", x: 40, y: 0, name: "output" }, { id: "G", x: 0, y: 30, name: "ground or adjust" }], draw: (ctx, c) => drawReg(ctx, c, c.params.adj ? "ADJ" : "GND") } },
    shunt: { type: "tl431", name: "Shunt reference (TL431 kind)", pins: ["K", "A", "R"], prefix: "DA" },
    comp: { type: "opamp", name: "Comparator", pins: ["+", "-", "V+", "V-", "OUT"], prefix: "DA", erc: "opamp",
      own: { bbox: [-40, -40, 40, 40], pins: COMP_PINS.slice(0, 5), draw: (ctx, c) => drawComp(ctx, c, false) } },
    comp6: { type: "opamp", name: "Comparator with the output's emitter pin", pins: ["+", "-", "V+", "V-", "OUT", "E"], prefix: "DA", erc: "opamp",
      own: { bbox: [-40, -40, 40, 40], pins: COMP_PINS, draw: (ctx, c) => drawComp(ctx, c, true) } },
    opto: { type: "vactrol", name: "Optocoupler", pins: ["A", "K", "C", "E"], prefix: "U", erc: "npn",
      own: { bbox: [-30, -24, 30, 24], pins: OPTO_PINS.slice(0, 4), draw: (ctx, c) => drawOpto(ctx, c, false) } },
    optob: { type: "vactrol", name: "Optocoupler with a base pin", pins: ["A", "K", "C", "E", "B"], prefix: "U", erc: "npn",
      own: { bbox: [-30, -30, 30, 24], pins: OPTO_PINS, draw: (ctx, c) => drawOpto(ctx, c, true) } }
  };
  // the symbol a lone device model takes (SpiceNet's kinds)
  const SPICE_KIND_SYM = { d: "diode", npn: "npn", pnp: "pnp", nmos: "nmos", pmos: "pmos", vdmos: "nmos", njf: "njf", pjf: "pjf" };
  // the box of a SPICE part: its pins down the left side, then down the right, and its size
  // the drawing of a library part's unit (params.syms, part-lib.js)
  const NO_SYM = { g: [], pins: [], box: [-20, -20, 20, 20] };
  function partSym(c) { const p = (c && c.params) || {}, list = p.syms || []; return list[Math.min(Math.max((+p.unit || 1) - 1, 0), Math.max(list.length - 1, 0))] || NO_SYM; }
  function spiceBox(c) {
    const names = (c && c.params.pinNames) || [], n = names.length, nl = Math.ceil(n / 2), nr = n - nl, rows = Math.max(nl, nr, 1);
    const len = names.reduce((m, s) => Math.max(m, String(s).length), 2), chars = Math.min(len, 9), hw = Math.max(30, Math.ceil((chars * 4.3 + 8) / 10) * 10), hh = rows * 10;
    const y = (i, k) => (i - (k - 1) / 2) * 20;
    return { hw, hh, chars, pins: names.map((nm, i) => (i < nl ? { id: String(i + 1), x: -hw - 20, y: y(i, nl), name: nm } : { id: String(i + 1), x: hw + 20, y: y(i - nl, nr), name: nm })) };
  }
  // the engine's elements of a SPICE part, or the error its model gives
  // a library part's unit and the model: { map (the model's pins on the package's pins, for this unit), pack
  // (one model for the whole package) }, or null when this unit has no share of it (part-lib.js unitMaps)
  function partModel(c) {
    const p = c.params; if (!p.text) return null;
    if (!((p.syms || []).length > 1) || !root.PartLib) return { map: p.map || [], pack: false };
    const um = root.PartLib.unitMaps({ units: p.syms, spice: { text: p.text, sub: p.sub, map: p.map || [] } }), map = um && um.maps[+p.unit || 1];
    return map ? { map, pack: um.pack } : null;
  }
  // A SPICE part's transistors: "lone" for a lone NPN or PNP model (it can heat itself), "sub" for a
  // subcircuit with transistors in it (they follow its Temperature), else null
  function spiceBjt(c) {
    const p = c.params, SN = root.SpiceNet;
    if (!p.text || !SN || (p.syms || []).length > 1) return null;
    try { const f = SN.flat(p.text, p.sub); return f.kind === "npn" || f.kind === "pnp" ? "lone" : f.els.some(e => e.kind === "BJT") ? "sub" : null; } catch (e) { return null; }
  }
  // the fields that set a SPICE part's transistors' temperature, and a lone one's cooling (its
  // package and Ptot give its thermal path, as the CAD's own transistors' do)
  // A SPICE or library part in a package (one added by its part number, or with a footprint of its
  // own): its junction for the board's thermal map, { ptot, rjc, tjmax, src }: what its fields say
  // (Add part… fills them from DigiKey or the package's typical values), the rest typical for the package
  function junctionData(c) {
    const p = c && c.params, N = root.PartNo; if (!p || !N || !N.typicalThermal) return null;
    const fp = (p.part && (p.part.fp || p.part.pkg)) || (p.fp && p.fp.name) || "", typ = N.typicalThermal(fp);
    const own = k => (isFinite(p[k]) && p[k] !== "" && p[k] !== null && +p[k] > 0 ? +p[k] : undefined);
    if (!typ && own("rjc") === undefined) return null;
    const t = typ || { ptot: 1, rjc: 50, tjmax: 150 };
    return { ptot: own("ptot") ?? t.ptot, rjc: own("rjc") ?? t.rjc, tjmax: own("tjmax") ?? t.tjmax, src: p.tsrc || (own("rjc") !== undefined ? "" : t.src || "") };
  }
  const SPICE_THERM_FIELDS = [
    { key: "temp", label: "Temperature", unit: "°C", kind: "number", min: -40, max: 150, dflt: 25, when: c => !!spiceBjt(c) },
    { key: "thermal", label: "Cooling", kind: "select", options: COOLING, when: c => spiceBjt(c) === "lone" },
    { key: "tpkg", label: "Case", kind: "select", options: [["TO-92", "TO-92"], ["TO-18", "TO-18"], ["TO-5", "TO-5"], ["TO-126", "TO-126"], ["TO-220", "TO-220"], ["TO-220F", "TO-220F"], ["TO-247", "TO-247"], ["TO-3P", "TO-3P"], ["TO-264", "TO-264"], ["TO-3", "TO-3"], ["TO-1", "TO-1"], ["MP", "MP"], ["SOT-9", "SOT-9"]], when: c => spiceBjt(c) === "lone" && !!c.params.thermal },
    { key: "ptot", label: "Ptot", unit: "W", kind: "number", typed: "tsrc", min: 0.01, max: 1000, dflt: c => (junctionData(c) || {}).ptot || 0.625, when: c => spiceBjt(c) === "lone" && !!c.params.thermal || !!junctionData(c) },
    { key: "rjc", label: "Rθjc", unit: "°C/W", kind: "number", typed: "tsrc", min: 0.05, max: 500, dflt: c => (junctionData(c) || {}).rjc, when: c => !!junctionData(c) },
    { key: "tjmax", label: "Tjmax", unit: "°C", kind: "number", typed: "tsrc", min: 85, max: 250, dflt: c => (junctionData(c) || {}).tjmax, when: c => !!junctionData(c) },
    { key: "hsm", label: "Heatsink", kind: "select", wide: true, options: () => heatsinkOptions("Own value (Heatsink Rth)"), when: c => spiceBjt(c) === "lone" && /^hs/.test(c.params.thermal || "") },
    { key: "hsr", label: "Heatsink Rth", unit: "°C/W", kind: "number", min: 0.05, max: 100, dflt: 1.5, when: c => spiceBjt(c) === "lone" && /^hs/.test(c.params.thermal || "") && !HEATSINKS[c.params.hsm] }];
  // SN.build's temperature and self-heating for a SPICE part (nothing when it is at 25 °C and fixed)
  function spiceTherm(c) {
    const p = c.params, kind = spiceBjt(c); if (!kind) return {};
    const ta = isFinite(p.temp) && p.temp !== "" && p.temp !== null ? +p.temp : 25, o = {};
    if (ta !== 25) o.temp = ta;
    if (kind === "lone" && p.thermal) {
      // a germanium model (EG under 0.8 eV) takes germanium's 90 °C junction limit, as the built-in parts do
      let ge = false; try { const b = root.SpiceNet.flat(p.text, p.sub).els.find(e => e.kind === "BJT"); ge = !!(b && b.tdata && b.tdata.eg < 0.8); } catch (e) { /* no model: silicon */ }
      const th = bjtThermal({ p: isFinite(p.ptot) && +p.ptot > 0 ? +p.ptot : 0.625, pkg: p.tpkg || "TO-92", ge });
      o.temp = ta; o.therm = { ta, rjc: th.rjc, rca: th.rca, cc: th.cc, tjmax: th.tjmax, sink: /^hs/.test(p.thermal) ? p.thermal : "", rsa: hsRsa(p), cs: 100 };
    }
    return o;
  }
  function spiceElements(c, net, alloc, out, pinMap) {
    const p = c.params, SN = root.SpiceNet;
    if (!p.text || !SN) return null;
    try {
      const f = SN.flat(p.text, p.sub), map = pinMap || p.map || [], open = [];
      // a pin on no net (not mapped, or on a unit of the package that is not on the sheet) is left open
      const nodes = f.pins.map((_, i) => { const m = map[i]; if (m === "0") return 0; const at = m ? net(m) : undefined; if (at !== undefined) return at; const k = alloc(); open.push(k); return k; });
      const first = out.length;
      SN.build(Object.assign({ text: p.text, sub: p.sub }, spiceTherm(c)), nodes, alloc, c.id, out);
      // for the SPICE export, which writes the part as one line and its model as it came
      if (out[first]) out[first].xref = { id: c.id, nodes, sub: f.name, kind: f.kind, open };
      // a pin left open: a gigohm to ground, so that its node is never floating
      open.forEach((k, i) => out.push({ id: `${c.id}#open${i}`, kind: "R", nodes: [k, 0], r: 1e9, internal: true }));
      return null;
    } catch (e) { return e.message || String(e); }
  }

  // JFET parts: drain up, gate left, source down. The channel is the engine's square-law FET
  // (SPICE's JFET is the same law: KP = 2·BETA), the gate a junction diode to each end
  function jfetPart(pol) {
    const def = pol > 0 ? "2N5457" : "2N5460";
    return {
      name: pol > 0 ? "N-channel JFET" : "P-channel JFET", prefix: "VT", group: "Semiconductors", bbox: [-30, -30, 22, 30],
      defaults: { model: def },
      pins: () => [{ id: "D", x: 10, y: -30, name: "drain" }, { id: "G", x: -30, y: 0, name: "gate" }, { id: "S", x: 10, y: 30, name: "source" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: semiOptions(JFETS, pol), wide: true }],
      info: c => { const m = JFETS[c.params.model] || JFETS[def], idss = m.beta * m.vto * m.vto; return `${c.params.model} (${m.use}): V(BR)GSS ${m.v} V, Ptot ${m.p} W, ${m.pkg}. Model: SPICE JFET, IDSS ${fmtEng(idss, "A", 2)}, Vgs(off) ${m.vto} V, gfs ${fmtEng(2 * idss / Math.abs(m.vto), "S", 2)} at IDSS, gate junctions included (the gate conducts above about ${pol > 0 ? "+" : "−"}0.5 V). Real parts spread widely: IDSS and Vgs(off) vary several times between samples of one type.`; },
      build: (c, net, alloc, out) => {
        const m = JFETS[c.params.model] || JFETS[def], d = net("D"), g = net("G"), s = net("S");
        out.push({ id: c.id, kind: "MOS", nodes: [d, g, s], model: Object.assign({ pol, vto: m.vto, kp: 2 * m.beta, lambda: m.lambda, jf: { beta: m.beta, is: m.is } }, m.s ? { s: m.s } : {}) });
        // the gate junctions (exported inside the SPICE JFET, so internal there)
        out.push({ id: c.id + "#gs", kind: "D", nodes: pol > 0 ? [g, s] : [s, g], is: m.is, n: 1, internal: true }, { id: c.id + "#gd", kind: "D", nodes: pol > 0 ? [g, d] : [d, g], is: m.is, n: 1, internal: true });
        out.push({ id: c.id + "#cgs", kind: "C", nodes: [g, s], c: m.cgs }, { id: c.id + "#cgd", kind: "C", nodes: [g, d], c: m.cgd });
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Library
  //   pins(c): [{ id, x, y, name }]           local coords, multiples of 10
  //   bbox: [x1, y1, x2, y2]                   local, for hit testing/selection
  //   fields: inspector rows { key, label, unit, kind: "eng"|"number"|"select"|"range", options }
  //   build(c, net, alloc, out): push solver elements; net(pinId) -> node index
  // ---------------------------------------------------------------------------
  // a capacitor's voltage rating: Checks warns from 80 % of it; left unset, the BOM picks one from the simulation
  // JJ Electronic TC / TE aluminium electrolytics (JJ's "TC, TE series" sheet, table 1): capacitance
  // per section (µF), rated volts, can Ø × length (mm), the largest tan δ at 100 Hz and the AC
  // (ripple) current per section at 100 Hz and 70 °C (mA); 1000 h at 70 °C. TE: snap-in, two pins 10 mm
  // apart (drawing 1); TC 309 / 509: solder lugs 14 mm apart, held by a clamp (drawing 2); TC 529 and
  // TC 549: twist-lug multi-section cans with one common minus (drawings 3, 4). ESR = tan δ / (2π·100·C)
  const JJ_CAPS = [
    ["TE 030", [47], 385, 22, 42, 0.15, [250]], ["TE 030", [100], 385, 22, 42, 0.15, [450]], ["TE 030", [150], 385, 25, 42, 0.15, [540]],
    ["TE 030", [220], 385, 30, 50, 0.15, [650]], ["TE 030", [330], 385, 30, 50, 0.15, [800]],
    ["TC 309", [350], 385, 35, 50, 0.18, [830]], ["TC 309", [550], 385, 35, 68, 0.18, [1000]], ["TC 309", [800], 385, 35, 88, 0.18, [1200]],
    ["TE 050", [47], 500, 22, 42, 0.18, [160]], ["TE 050", [68], 500, 22, 42, 0.18, [210]], ["TE 050", [100], 500, 25, 42, 0.18, [300]], ["TE 050", [200], 500, 30, 50, 0.18, [500]],
    ["TC 509", [250], 500, 35, 68, 0.25, [600]], ["TC 509", [250], 500, 35, 88, 0.25, [650]], ["TC 509", [250], 500, 35, 114, 0.25, [1000]],
    ["TC 509", [500], 500, 35, 88, 0.25, [1000]], ["TC 509", [800], 500, 40, 90, 0.25, [1000]],
    ["TC 529", [16, 16], 500, 35, 50, 0.2, [100, 100]], ["TC 529", [32, 32], 500, 35, 50, 0.2, [150, 150]], ["TC 529", [50, 50], 500, 35, 50, 0.2, [200, 200]],
    ["TC 529", [100, 100], 500, 35, 68, 0.2, [410, 410]], ["TC 549", [40, 20, 20, 20], 500, 40, 50, 0.2, [160, 80, 80, 80]]
  ];
  const ECAPS = {}, CANCAPS = {};
  JJ_CAPS.forEach(([series, cs, v, d, l, tand, iac]) => {
    const m = { maker: "JJ", series, cs: cs.map(u => u / 1e6), v, d, l, tand, iac: iac.map(i => i / 1000), temp: 70, life: 1000,
      mount: series.startsWith("TE") ? "snapin" : cs.length > 1 ? "can" : "clamp", esr: cs.map(u => tand / (2 * Math.PI * 100 * u / 1e6)) };
    const key = `JJ ${series} ${cs.join("+")}µF ${v}V${series === "TC 509" && cs[0] === 250 ? ` ${d}x${l}` : ""}`;
    (cs.length > 1 ? CANCAPS : ECAPS)[key] = m;
  });
  // Catalogue film, paper and ceramic capacitors for the capacitor part's Model list: kind x2 (KEMET R46,
  // class X2, 310 V AC 50/60 Hz, ≤ 630 V DC recommended, tan δ ≤ 0.001 at 1 kHz; KEMET's sheet F3095,
  // table 1: thickness T, height H, length L, lead spacing S in mm), y2 (Vishay VY2 ceramic discs,
  // class Y2 300 V AC (and X1 440 V AC), Y5U, body Ø and T 5.0 mm, made with 5 to 12.5 mm leads: the
  // 7.5 mm ones here; Vishay doc 28535) and oil (Jensen aluminium foil paper-in-oil, axial in an
  // aluminium tube, Ø × L mm from Jensen's 2000 catalogue, tan δ < 0.008 at 1 kHz)
  const FILMCAPS = {};
  [[0.01, 4, 9, 13, 10], [0.022, 4, 9, 13, 10], [0.047, 5, 11, 13, 10], [0.1, 6, 12, 13, 10], [0.1, 5, 11, 18, 15], [0.22, 7.5, 13.5, 18, 15], [0.47, 10, 16, 18, 15], [1.0, 10, 18.5, 26.5, 22.5], [2.2, 13, 25, 32, 27.5]]
    .forEach(([u, t, h, l, sp]) => { FILMCAPS[`KEMET R46 X2 ${u}µF S${sp}`] = { kind: "x2", c: +(u * 1e-6).toPrecision(6), vac: 310, vdc: 630, w: t, h, l, pitch: sp, tand: 0.001 }; });
  [[1000, 7.5], [2200, 9], [3300, 10.5], [4700, 12.5], [10000, 16]]
    .forEach(([pf, d]) => { FILMCAPS[`Vishay VY2 Y2 ${pf >= 10000 ? "10nF" : pf / 1000 + "nF"}`] = { kind: "y2", c: pf * 1e-12, vac: 300, vdc: 0, d, w: 5, pitch: 7.5, tand: 0.025 }; });
  [[0.01, 630, 9, 21], [0.022, 630, 11, 21], [0.047, 630, 14, 33], [0.1, 630, 16, 33], [0.22, 630, 19, 52], [0.47, 630, 25, 52], [1.0, 630, 30, 71],
    [0.01, 1000, 11, 23], [0.047, 1000, 14, 33], [0.1, 1000, 16, 43], [0.22, 1000, 22, 45], [0.47, 1000, 25, 71]]
    .forEach(([u, v, d, l]) => { FILMCAPS[`Jensen PIO ${u}µF ${v}V`] = { kind: "oil", c: +(u * 1e-6).toPrecision(6), vac: 0, vdc: v, d, l, tand: 0.008 }; });
  // Power resistors for the resistor part's Body field: Yageo SQP cement resistors (Yageo's SQP / NSP sheet,
  // V.5 2026: power at 40 °C (SQP15A up: at 25 °C), largest working voltage, body L × W × H mm, lead Ø)
  // and Vishay Dale RH aluminium-housed chassis-mount wirewounds (doc 30201: power on the stated
  // aluminium heat sink and in free air at 25 °C, largest working voltage, length D and width B
  // over the housing, mm). An RH mounts on the chassis: the board gets wire pads
  const RES_BODIES = {
    SQP300: { maker: "Yageo", kind: "cement", w: 3, vmax: 350, l: 22, d: 8, h: 8, lead: 0.8 },
    SQP500: { maker: "Yageo", kind: "cement", w: 5, vmax: 350, l: 22, d: 9.5, h: 9, lead: 0.8 },
    SQP700: { maker: "Yageo", kind: "cement", w: 7, vmax: 500, l: 35, d: 9.5, h: 9, lead: 0.8 },
    SQP10A: { maker: "Yageo", kind: "cement", w: 10, vmax: 500, l: 48, d: 9.5, h: 9, lead: 0.8 },
    SQP15A: { maker: "Yageo", kind: "cement", w: 15, vmax: 500, l: 48, d: 12.5, h: 12.5, lead: 0.8 },
    SQP20A: { maker: "Yageo", kind: "cement", w: 20, vmax: 500, l: 60, d: 12.5, h: 12.5, lead: 0.8 },
    "RH-5": { maker: "Vishay Dale", kind: "housed", w: 7.5, wAir: 4.5, vmax: 160, l: 28.58, d: 12.45, h: 8.48 },
    "RH-10": { maker: "Vishay Dale", kind: "housed", w: 12.5, wAir: 7.5, vmax: 265, l: 34.93, d: 15.88, h: 10.67 },
    "RH-25": { maker: "Vishay Dale", kind: "housed", w: 25, wAir: 12.5, vmax: 550, l: 49.23, d: 19.84, h: 13.97 },
    "RH-50": { maker: "Vishay Dale", kind: "housed", w: 50, wAir: 20, vmax: 1250, l: 70.64, d: 21.44, h: 16 }
  };
  const resBodyW = p => { const b = RES_BODIES[p.body]; return !b ? null : b.kind === "housed" && p.mount === "air" ? b.wAir : b.w; };
  // Bourns 3296 trimmer (3/8" square, 25 turns, cermet; Bourns 3296 sheet): 0.5 W at 70 °C (0 W at 125 °C),
  // 300 V at most, the standard values and their resistance codes; 3296W: top adjust, pins in a row
  const TRIM_3296 = { w: 0.5, vmax: 300, turns: 25, values: [10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3, 10e3, 20e3, 25e3, 50e3, 100e3, 200e3, 250e3, 500e3, 1e6, 2e6] };
  const resCode = r => { const e = Math.floor(Math.log10(r)) - 1, m = Math.round(r / Math.pow(10, e)); return `${m}${e}`; };
  // A stepped attenuator: Allo's 24-step ladder (10 kΩ, log), each step a series resistor Rx from IN to OUT
  // and a shunt Ry from OUT to ground, from Allo's resistor table (E192, 0.1 %; step 1 is mute). Other
  // totals scale the table
  const ATTN_STEPS = [[10000, 0], [10000, 2], [10000, 4.02], [10000, 6.98], [10000, 13], [10000, 22.1], [10000, 40.2], [9880, 70.6], [9880, 113], [9880, 178], [9760, 252], [9650, 357],
    [9530, 499], [9310, 706], [8980, 1000], [8560, 1420], [7960, 2000], [7500, 2520], [6810, 3160], [6040, 3970], [4990, 4990], [3700, 6340], [2050, 7960], [0, 10000]];
  const ATTN_DB = [-Infinity, -74, -67.9, -63.1, -57.7, -53.1, -48, -43, -38.9, -35, -32, -29, -26.1, -23, -20, -16.9, -13.9, -12, -10, -8, -6, -4, -2, 0];
  // the ripple current through a capacitor over the captured cycle, from the voltage across it (i = C·dv/dt;
  // the ESR's own share of that voltage adds a few per cent at most)
  function capRipple(wa, wb, c, dt) {
    if (!wa || !wb || !(dt > 0) || wa.length < 3) return null;
    let s = 0; const n = wa.length;
    for (let k = 1; k < n; k++) { const i = c * ((wa[k] - wb[k]) - (wa[k - 1] - wb[k - 1])) / dt; s += i * i; }
    return Math.sqrt(s / (n - 1));
  }
  const capRatingField = list => ({ key: "v", label: "Voltage rating", kind: "select", options: [["", "Not set (the BOM picks one)"]].concat(list.map(v => [String(v), v + " V"])) });
  // the signal generator's waveforms: sine, square and triangle repeat at its frequency; pulse
  // (SPICE's PULSE), PWL, exponential (EXP) and FM (SFFM) are time waveforms for the engine (srcAt)
  const GEN_PERIODIC = c => !["pulse", "pwl", "exp"].includes(c.params.wave);
  const GEN_LEVELS = c => c.params.wave === "pulse" || c.params.wave === "exp";
  // "0 0, 1m 5, 2m 0": time and value pairs (engineering notation), times never going back; null if not
  function pwlPoints(text) {
    const tk = String(text || "").split(/[\s,;]+/).filter(Boolean).map(parseEng);
    if (tk.length < 2 || tk.length % 2 || tk.some(v => !isFinite(v))) return null;
    for (let i = 2; i < tk.length; i += 2) if (tk[i] < tk[i - 2]) return null;
    return tk;
  }
  function genWave(p) {
    const n = (v, d) => (isFinite(+v) ? +v : d);
    switch (p.wave) {
      case "pulse": return { type: "pulse", v1: n(p.vlo, 0), v2: n(p.vhi, 1), td: Math.max(0, n(p.td, 0)), tr: Math.max(0, n(p.tr, 0)), tf: Math.max(0, n(p.tf, 0)), pw: Math.max(0, n(p.pw, 0)), per: Math.max(0, n(p.per, 0)) };
      case "exp": return { type: "exp", v1: n(p.vlo, 0), v2: n(p.vhi, 1), td1: Math.max(0, n(p.td, 0)), tau1: Math.max(0, n(p.tau1, 0)), td2: Math.max(0, n(p.td2, 0)), tau2: Math.max(0, n(p.tau2, 0)) };
      case "pwl": { const pts = pwlPoints(p.pwl) || [0, 0]; return { type: "pwl", pts, r: p.pwlrep === "yes" && pts.length > 2 ? pts[0] : -1 }; }
      case "fm": return { type: "sffm", vo: n(p.offset, 0), va: n(p.amp, 1), fc: Math.max(0, n(p.freq, 1000)), mdi: Math.max(0, n(p.mdi, 0)), fs: Math.max(0, n(p.fm, 0)) };
    }
    return null;
  }
  function genFreq(p) {
    if (p.wave === "pulse") return p.per > 0 ? 1 / p.per : 0;
    if (p.wave === "exp") return 0;
    if (p.wave === "pwl") { const w = genWave(p), n = w.pts.length; return w.r >= 0 && w.pts[n - 2] > w.r ? 1 / (w.pts[n - 2] - w.r) : 0; }
    return +p.freq || 0;
  }

  const LIB = {
    resistor: {
      name: "Resistor", prefix: "R", group: "Passive", bbox: [-30, -10, 30, 10],
      defaults: { r: 100e3, w: "" },
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      // the rating is marked in the body; the text repeats it from 1 W up (small ones are the usual default)
      value: c => fmtEng(c.params.r, "Ω") + (+c.params.w >= 1 ? " " + (+c.params.w) + "W" : ""),
      fields: [{ key: "r", label: "Resistance", unit: "Ω", kind: "eng" },
        { key: "w", label: "Power rating", kind: "select", options: [["", "Not specified"], ["0.125", "0.125 W"], ["0.25", "0.25 W"], ["0.5", "0.5 W"], ["1", "1 W"], ["2", "2 W"], ["3", "3 W"], ["4.5", "4.5 W"], ["5", "5 W"], ["7", "7 W"], ["7.5", "7.5 W"], ["10", "10 W"], ["12.5", "12.5 W"], ["15", "15 W"], ["20", "20 W"], ["25", "25 W"], ["50", "50 W"]] },
        { key: "body", label: "Body (power resistors)", kind: "select", wide: true,
          options: () => [["", "Usual (film or wirewound by the rating)"]].concat(Object.entries(RES_BODIES).map(([k, b]) => [k, b.kind === "cement" ? `${b.maker} ${k} cement, ${b.w} W, ${b.l} × ${b.d} mm` : `${b.maker} ${k} aluminium housed, ${b.w} W on a heat sink (${b.wAir} W in free air)`])),
          apply: (c, v) => { c.params.body = v; const w = resBodyW(c.params); if (w !== null) c.params.w = String(w); } },
        { key: "mount", label: "Mounting (aluminium housed)", kind: "select", when: c => (RES_BODIES[c.params.body] || {}).kind === "housed",
          options: [["sink", "Bolted to the chassis or a heat sink (the maker's test sink)"], ["air", "In free air"]],
          apply: (c, v) => { c.params.mount = v; const w = resBodyW(c.params); if (w !== null) c.params.w = String(w); } }],
      info: c => {
        const b = RES_BODIES[c.params.body]; if (!b) return "";
        return b.kind === "cement" ? `${b.maker} ${c.params.body}: a wirewound (or film, high values) element in a ceramic case filled with cement, ${b.w} W at 40 °C, ${b.vmax} V at most, ${b.l} × ${b.d} × ${b.h} mm on axial leads (Yageo SQP sheet). Lift it a few mm off the board: it runs at well over 100 °C at full power.`
          : `${b.maker} ${c.params.body}: wirewound in an aluminium housing for bolting to the chassis, ${b.w} W on the maker's aluminium test sink, ${b.wAir} W in free air at 25 °C, ${b.vmax} V at most, ${b.l} × ${b.d} mm over the housing (Vishay doc 30201). Cathode resistors of power stages, dummy loads, bleeders. The board gets wire pads.`;
      },
      build: (c, net, alloc, out) => out.push({ id: c.id, kind: "R", nodes: [net("1"), net("2")], r: Math.max(c.params.r, 1e-3) })
    },
    pot: {
      // sections named R1.1, R1.2 are one dual-gang (stereo) pot and turn together; sw "spst" adds the
      // on–off switch of a switched pot (S1, S2), on once the knob leaves its anticlockwise end
      name: "Potentiometer", prefix: "R", group: "Passive", bbox: c => (c && c.params.sw === "spst" ? [-30, -22, 30, 22] : [-30, -22, 30, 10]),
      defaults: { r: 1e6, pos: 0.5, taper: "lin" },
      pins: c => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }, { id: "W", x: 0, y: -20, name: "wiper" }]
        .concat(c && c.params.sw === "spst" ? [{ id: "S1", x: -10, y: 20, name: "switch" }, { id: "S2", x: 10, y: 20, name: "switch" }] : []),
      value: c => fmtEng(c.params.r, "Ω") + " " + Math.round(c.params.pos * 100) + "%",
      fields: [
        { key: "r", label: "Total resistance", unit: "Ω", kind: "eng" },
        { key: "taper", label: "Taper", kind: "select", options: [["lin", "Linear"], ["log", "Audio (log)"], ["rlog", "Reverse log (anti-log)"]] },
        { key: "sw", label: "Switch", kind: "select", options: [["", "None"], ["spst", "On–off switch at the start (switched pot)"]] },
        { key: "body", label: "Body", kind: "select", wide: true, options: [["", "Panel pot (board or chassis)"], ["3296W", "Trimmer Bourns 3296W, 25 turns, top adjust"]],
          apply: (c, v) => { c.params.body = v; if (v === "3296W") { c.params.taper = "lin"; c.params.sw = ""; } } },
        { key: "pos", label: "Wiper position", kind: "range", min: 0, max: 1, step: 0.01, format: v => Math.round(v * 100) + "%" }
      ],
      partNo: c => (c.params.body === "3296W" && TRIM_3296.values.some(v => Math.abs(v - +c.params.r) < 1e-6 * v) ? `3296W-1-${resCode(+c.params.r)}LF` : ""),
      info: c => `${c.params.taper === "log" ? "Audio (log) taper: about 10 % of the track at half travel, for volume." : c.params.taper === "rlog" ? "Reverse log taper: about 90 % of the track at half travel (the mirror of audio taper), for a control that turns the other way." : "Linear taper."} ` +
        (c.params.body === "3296W" ? `Bourns 3296W multi-turn trimmer: 25 turns end to end for bias and hum adjustment, ${TRIM_3296.w} W at 70 °C, ${TRIM_3296.vmax} V at most, cermet, linear; ${TRIM_3296.values.some(v => Math.abs(v - +c.params.r) < 1e-6 * v) ? `order 3296W-1-${resCode(+c.params.r)}LF` : "not a standard value (10 Ω, 20, 50, 100 … 1 MΩ, 2 MΩ): Bourns makes the 1-2-5 values and 25k, 250k"}. Checks compare its power and voltage with those. ` : "") +
        `Name two pots R1.1 and R1.2 and they are one dual-gang (stereo) pot: they turn together, on the sheet and in the inspector.${c.params.sw === "spst" ? " The switch (S1–S2) closes as the knob leaves its anticlockwise end (above 3 %), as on a radio's volume-and-power knob." : ""} Under Animate drag its wiper or use the wheel over it.`,
      build: (c, net, alloc, out) => {
        let f = c.params.pos;
        if (c.params.taper === "log") f = (Math.pow(10, 2 * f) - 1) / 99;   // ~10% at mid travel
        else if (c.params.taper === "rlog") f = 1 - (Math.pow(10, 2 * (1 - f)) - 1) / 99;   // ~90% at mid travel
        const r = Math.max(c.params.r, 1);
        out.push({ id: c.id + "#a", kind: "R", nodes: [net("1"), net("W")], r: Math.max(r * f, 0.1) });
        out.push({ id: c.id + "#b", kind: "R", nodes: [net("W"), net("2")], r: Math.max(r * (1 - f), 0.1) });
        if (c.params.sw === "spst") out.push({ id: c.id + "#sw", kind: "R", nodes: [net("S1"), net("S2")], r: c.params.pos > 0.03 ? 0.01 : 1e9 });
      }
    },    attn: {
      // a stepped attenuator, one channel: IN, OUT and its ground; at each step a series Rx (IN–OUT) and a
      // shunt Ry (OUT–GND) from the table, so the input sees about the total at every step
      name: "Stepped attenuator (24 steps)", prefix: "R", group: "Passive", bbox: [-30, -22, 30, 10],
      defaults: { r: 10e3, step: 21 },
      pins: () => [{ id: "IN", x: -30, y: 0, name: "input" }, { id: "GND", x: 30, y: 0, name: "ground" }, { id: "OUT", x: 0, y: -20, name: "output" }],
      value: c => `${fmtEng(+c.params.r, "Ω")} ${Math.round(+c.params.step)}/24`,
      fields: [
        { key: "r", label: "Total resistance", kind: "select", options: [["10000", "10 kΩ (Allo's table)"], ["25000", "25 kΩ (the table scaled)"], ["50000", "50 kΩ (the table scaled)"], ["100000", "100 kΩ (the table scaled)"]] },
        { key: "step", label: "Step", kind: "range", min: 1, max: 24, step: 1, format: v => `${Math.round(v)}: ${Math.round(v) === 1 ? "mute" : ATTN_DB[Math.round(v) - 1].toFixed(1) + " dB"}` }
      ],
      info: c => { const k = Math.min(24, Math.max(1, Math.round(+c.params.step))), [rx, ry] = ATTN_STEPS[k - 1], f = +c.params.r / 10000; return `A 24-step ladder attenuator (Allo's 10 kΩ log table, 0.1 % E192 resistors; other totals scale it). Step ${k}: ${k === 1 ? "mute" : ATTN_DB[k - 1].toFixed(1) + " dB"} into a high impedance, Rx ${fmtEng(rx * f, "Ω")} from IN to OUT, Ry ${fmtEng(ry * f, "Ω")} from OUT to ground. Each channel is one part (two for stereo); it mounts on the panel and the board gets wire pads.`; },
      build: (c, net, alloc, out) => {
        const k = Math.min(24, Math.max(1, Math.round(+c.params.step))), [rx, ry] = ATTN_STEPS[k - 1], f = Math.max(+c.params.r || 10000, 1) / 10000;
        out.push({ id: c.id + "#x", kind: "R", nodes: [net("IN"), net("OUT")], r: Math.max(rx * f, 1e-3) });
        out.push({ id: c.id + "#y", kind: "R", nodes: [net("OUT"), net("GND")], r: Math.max(ry * f, 1e-3) });
      }
    },

    capacitor: {
      name: "Capacitor", prefix: "C", group: "Passive", bbox: [-20, -12, 20, 12],
      defaults: { c: 0.1e-6, v: "" },
      pins: () => [{ id: "1", x: -20, y: 0 }, { id: "2", x: 20, y: 0 }],
      value: c => fmtEng(c.params.c, "F") + (+c.params.v ? " " + c.params.v + "V" : ""),
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true,
          options: () => [["", "Custom (your values)"]].concat(Object.entries(FILMCAPS).map(([k, m]) => [k, k + (m.kind === "x2" ? ` · ${m.l}×${m.w}×${m.h} mm` : m.kind === "y2" ? ` · disc Ø${m.d} mm` : ` · axial Ø${m.d}×${m.l} mm`)])),
          get: c => (FILMCAPS[c.params.model] ? c.params.model : ""),
          apply: (c, v) => { const m = FILMCAPS[v]; if (m) Object.assign(c.params, { model: v, c: m.c, v: m.vdc ? String(m.vdc) : "", vac: m.vac || "" }); else { c.params.model = ""; c.params.vac = ""; } } },
        { key: "c", label: "Capacitance", unit: "F", kind: "eng" }, capRatingField([50, 63, 100, 160, 250, 400, 630, 1000, 1600, 2000, 3000]),
        { key: "vac", label: "AC rating, rms (X / Y safety class; empty: none)", unit: "V", kind: "eng" }],
      info: c => {
        const m = FILMCAPS[c.params.model];
        if (!m) return "";
        if (m.kind === "x2") return `${c.params.model}: KEMET R46, class X2 metallised polypropylene, ${m.vac} V AC 50/60 Hz (up to ${m.vdc} V DC), ${m.l} × ${m.w} × ${m.h} mm on ${m.pitch} mm leads, tan δ ≤ ${m.tand} at 1 kHz. Across the mains line (live to neutral), after the fuse: when it fails it fails open, never as a short to earth. Checks compare the rms voltage across it with ${m.vac} V.`;
        if (m.kind === "y2") return `${c.params.model}: Vishay VY2 ceramic disc, class Y2 ${m.vac} V AC (X1 440 V AC), Ø${m.d} × ${m.w} mm on 7.5 mm leads. From a mains line to the protective earth (chassis): a Y capacitor is made never to fail short, so it cannot put the mains on the chassis; keep it small (a few nF), since its current flows into the earth. Checks compare the rms voltage across it with ${m.vac} V.`;
        return `${c.params.model}: Jensen aluminium foil, paper in oil, ${m.vdc} V DC, axial Ø${m.d} × ${m.l} mm in an aluminium tube, tan δ under ${m.tand} at 1 kHz. A coupling capacitor; the board gets the axial pattern it fits on, or wire pads when it is too long.`;
      },
      partNo: c => { const m = FILMCAPS[c.params.model]; return m && Math.abs(+c.params.c - m.c) < 1e-15 ? c.params.model : ""; },
      build: (c, net, alloc, out) => out.push({ id: c.id, kind: "C", nodes: [net("1"), net("2")], c: Math.max(c.params.c, 1e-15) })
    },
    electrolytic: {
      name: "Electrolytic cap", prefix: "C", group: "Passive", bbox: [-20, -12, 20, 12],
      defaults: { c: 47e-6, v: "", temp: 105, life: 2000 },
      pins: () => [{ id: "+", x: -20, y: 0 }, { id: "-", x: 20, y: 0 }],
      value: c => fmtEng(c.params.c, "F") + (+c.params.v ? " " + c.params.v + "V" : ""),
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true,
          options: () => [["", "Custom (your values)"]].concat(Object.entries(ECAPS).map(([k, m]) => [k, `${k} · ${m.mount === "snapin" ? "snap-in" : "clamp, solder lugs"} Ø${m.d}×${m.l} · ${Math.round(m.iac[0] * 1000)} mA`])),
          get: c => (ECAPS[c.params.model] ? c.params.model : ""),
          apply: (c, v) => { const m = ECAPS[v]; if (m) Object.assign(c.params, { model: v, c: m.cs[0], v: String(m.v), esr: +m.esr[0].toPrecision(3), irip: m.iac[0], temp: m.temp, life: m.life }); else c.params.model = ""; } },
        { key: "c", label: "Capacitance", unit: "F", kind: "eng" }, capRatingField([6.3, 10, 16, 25, 35, 50, 63, 100, 160, 200, 250, 350, 385, 400, 450, 500, 550]),
        { key: "esr", label: "ESR at 100 Hz (empty: none)", unit: "Ω", kind: "eng" },
        { key: "irip", label: "Ripple current rating, rms at 100 Hz (empty: not checked)", unit: "A", kind: "eng" },
        { key: "temp", label: "Rated temperature", unit: "°C", kind: "number", min: 60, max: 200, dflt: 105 },
        { key: "life", label: "Life at that temperature", unit: "h", kind: "number", min: 100, max: 100000, dflt: 2000 }],
      info: c => {
        const m = ECAPS[c.params.model], p = c.params;
        let t = m ? `${c.params.model}: ${m.mount === "snapin" ? "snap-in, two pins 10 mm apart" : "solder lugs 14 mm apart, held by a clamp on the chassis"}, Ø${m.d} × ${m.l} mm, tan δ ${m.tand} at 100 Hz (ESR ${fmtEng(m.esr[0], "Ω")}), ${Math.round(m.iac[0] * 1000)} mA ripple at 100 Hz and ${m.temp} °C, ${m.life} h (JJ's TC / TE sheet). ` : "";
        t += +p.irip > 0 ? `Checks compare the ripple current through it (C·dv/dt over the simulated cycle) with ${fmtEng(+p.irip, "A")}: past it the capacitor heats and dries out.` : "Give it a ripple current rating (or pick a Model) and Checks compare the ripple current through it with it.";
        return t;
      },
      partNo: c => { const m = ECAPS[c.params.model]; return m && Math.abs(+c.params.c - m.cs[0]) < 1e-9 && +c.params.v === m.v ? c.params.model : ""; },
      build: (c, net, alloc, out) => {
        const esr = +c.params.esr || 0, mid = esr > 0 ? alloc() : net("-");
        out.push({ id: c.id, kind: "C", nodes: [net("+"), mid], c: Math.max(c.params.c, 1e-15) });
        if (esr > 0) out.push({ id: c.id + "#esr", kind: "R", nodes: [mid, net("-")], r: esr });
      }
    },
    capcan: {
      name: "Can capacitor (multi-section)", prefix: "C", group: "Passive", bbox: c => [-20, -12, 20, 12 + 24 * ((CANCAPS[c && c.params.model] || { cs: [0, 0] }).cs.length - 1)],
      defaults: { model: "JJ TC 529 50+50µF 500V" },
      // each section a capacitor from its + pin to the common minus, the sections stacked downwards
      pins: c => { const n = (CANCAPS[c.params.model] || CANCAPS["JJ TC 529 50+50µF 500V"]).cs.length; return [{ id: "-", x: 20, y: 0, name: "common minus (the can)" }].concat(Array.from({ length: n }, (_, k) => ({ id: "+" + (k + 1), x: -20, y: 24 * k, name: "section " + (k + 1) }))); },
      value: c => { const m = CANCAPS[c.params.model] || CANCAPS["JJ TC 529 50+50µF 500V"]; return m.cs.map(x => Math.round(x * 1e6)).join("+") + "µF " + m.v + "V"; },
      fields: [{ key: "model", label: "Model", kind: "select", wide: true, options: () => Object.entries(CANCAPS).map(([k, m]) => [k, `${k} · Ø${m.d}×${m.l} · ${m.iac.map(i => Math.round(i * 1000)).join("+")} mA`]) }],
      info: c => { const m = CANCAPS[c.params.model] || CANCAPS["JJ TC 529 50+50µF 500V"]; return `${c.params.model}: ${m.cs.length} sections in one Ø${m.d} × ${m.l} mm can with a common minus (the can, twist lugs on the chassis), ${m.v} V, tan δ ${m.tand} at 100 Hz (ESR ${m.esr.map(e => fmtEng(e, "Ω")).join(", ")}), ripple ${m.iac.map(i => Math.round(i * 1000)).join(" + ")} mA at 100 Hz and ${m.temp} °C, ${m.life} h (JJ's TC / TE sheet). Checks watch each section's voltage and ripple current.`; },
      partNo: c => (CANCAPS[c.params.model] ? c.params.model : ""),
      build: (c, net, alloc, out) => {
        const m = CANCAPS[c.params.model] || CANCAPS["JJ TC 529 50+50µF 500V"];
        m.cs.forEach((cv, k) => { const mid = alloc(); out.push({ id: c.id + "#c" + (k + 1), kind: "C", nodes: [net("+" + (k + 1)), mid], c: cv }); out.push({ id: c.id + "#esr" + (k + 1), kind: "R", nodes: [mid, net("-")], r: m.esr[k] }); });
      }
    },
    inductor: {
      name: "Inductor / choke", prefix: "L", group: "Passive", bbox: [-30, -12, 30, 6],
      defaults: { l: 5, dcr: 100 },
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      value: c => fmtEng(c.params.l, "H") + (+c.params.imax > 0 ? " " + fmtEng(+c.params.imax, "A") : ""),
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true,
          options: c => { const m = chokeModel(c); return [["", "Custom (your values)"]].concat(Object.entries(CHOKE_TX).map(([k, x]) => [k, `${x.name} · ${fmtEng(x.l, "H")} ${fmtEng(x.i, "A")} ${fmtEng(x.dcr, "Ω")}${m && m.id === k && m.edited.length ? " (edited)" : ""}`])); },
          get: c => (CHOKE_TX[c.params.model] ? c.params.model : ""),
          apply: (c, v) => { const m = CHOKE_TX[v]; if (m) { Object.assign(c.params, { model: v, l: m.l, dcr: m.dcr, imax: m.i, vmax: m.v }); } else c.params.model = ""; } },
        { key: "l", label: "Inductance (at the rated current)", unit: "H", kind: "eng" }, { key: "dcr", label: "DC resistance", unit: "Ω", kind: "eng" },
        { key: "imax", label: "Rated DC current (empty: never saturates)", unit: "A", kind: "eng" },
        { key: "vmax", label: "Insulation, max DC to the core", unit: "V", kind: "eng" }],
      info: c => {
        const p = c.params, m = chokeModel(c), im = +p.imax || 0;
        let t = m ? `${m.name}: ${fmtEng(m.l, "H")} at ${fmtEng(m.i, "A")} DC, ${fmtEng(m.dcr, "Ω")}${m.v ? `, ${m.v} V DC max to the core` : ""} (${m.series === "193" ? "open frame, four mounting slots" : "channel frame"}, chassis mount, leads)${m.edited.length ? `; your own ${m.edited.map(k => ({ l: "inductance", dcr: "DC resistance", imax: "rated current", vmax: "insulation" })[k]).join(", ")}` : ""}. ` : "Custom choke: your own values (pick a Model to fill in a Hammond 193 or 159). ";
        t += im > 0 ? `Gapped core: the inductance holds near ${fmtEng(+p.l, "H")} up to the rated ${fmtEng(im, "A")} (${fmtEng(chokeAt(+p.l, im, 0), "H")} unloaded), then falls: ${fmtEng(chokeAt(+p.l, im, 1.5 * im), "H")} at 1.5×, ${fmtEng(chokeAt(+p.l, im, 2 * im), "H")} at twice the rating, so the ripple it lets through rises. Simulated with that saturation.`
          : "No current rating: an ideal inductor that never saturates.";
        return t;
      },
      partNo: c => (CHOKE_TX[c.params.model] && !(chokeModel(c) || {}).edited.length ? c.params.model : ""),
      build: (c, net, alloc, out) => {
        const p = c.params, mid = alloc(), l = Math.max(+p.l || 0, 1e-9), im = +p.imax || 0;
        out.push({ id: c.id + "#dcr", kind: "R", nodes: [net("1"), mid], r: Math.max(+p.dcr || 0, 1e-3) });
        if (im > 0) { const k = chokeCore(l, im); out.push({ id: c.id, kind: "XFMR", nodes: [], lp: k.lp, k: 1, primaryTurns: 1, sat: k.sat, windings: [{ a: mid, b: net("2"), turns: 1 }] }); }
        else out.push({ id: c.id, kind: "L", nodes: [mid, net("2")], l });
      }
    },
    switch: {
      name: "Switch (changeover)", prefix: "SA", group: "Switches & relays", bbox: [-30, -20, 30, 20],
      defaults: { pos: "A" },
      flip: c => (c.params.pos === "B" ? "A" : "B"),
      pins: () => [{ id: "C", x: -30, y: 0, name: "common" }, { id: "A", x: 30, y: -10, name: "throw A" }, { id: "B", x: 30, y: 10, name: "throw B" }],
      value: c => "→ " + c.params.pos,
      fields: [{ key: "pos", label: "Position", kind: "select", options: [["A", "A (upper throw)"], ["B", "B (lower throw)"]] }],
      // the closed contact is 10 mΩ; the open one 10 GΩ, so a node left on it never floats
      build: (c, net, alloc, out) => {
        // each throw keeps its element whichever is closed, so a flip is two new values (Run live takes those in)
        const on = c.params.pos === "B" ? "B" : "A";
        out.push({ id: c.id + "#on", kind: "R", nodes: [net("C"), net("A")], r: on === "A" ? 0.01 : 1e10 });
        out.push({ id: c.id + "#off", kind: "R", nodes: [net("C"), net("B")], r: on === "B" ? 0.01 : 1e10 });
      }
    },
    // an on–off switch: a toggle, or a push button that makes (NO) or breaks (NC) while pressed.
    // pos "on" / "off" is the toggle's position or whether the button is held down
    spst: {
      name: "Switch (on–off)", prefix: "SA", group: "Switches & relays", bbox: [-30, -16, 30, 8],
      defaults: { kind: "toggle", pos: "off" },
      flip: c => (c.params.pos === "on" ? "off" : "on"),
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      value: c => (c.params.kind === "standby" ? (c.params.pos === "on" ? "play" : "standby") : c.params.kind === "toggle" ? (c.params.pos === "on" ? "on" : "off") : c.params.pos === "on" ? "pressed" : "released"),
      fields: [{ key: "kind", label: "Kind", kind: "select", options: [["toggle", "Toggle (stays where it is put)"], ["standby", "Standby toggle (breaks the B+)"], ["no", "Push button, normally open (makes while pressed)"], ["nc", "Push button, normally closed (breaks while pressed)"]], wide: true },
        { key: "pos", label: "Position", kind: "select", options: c => (c.params.kind === "standby" ? [["off", "Standby (open)"], ["on", "Play (closed)"]] : c.params.kind === "toggle" ? [["off", "Off (open)"], ["on", "On (closed)"]] : [["off", "Released"], ["on", "Pressed"]]) }],
      // closed 10 mΩ, open 10 GΩ (as the changeover switch)
      build: (c, net, alloc, out) => { const shut = (c.params.pos === "on") !== (c.params.kind === "nc"); out.push({ id: c.id, kind: "R", nodes: [net("1"), net("2")], r: shut ? 0.01 : 1e10 }); }
    },
    // a rotary selector, one pole of n ways: the common C to way pos. Sections of one switch (SA1.1,
    // SA1.2: a 2-pole selector) turn together
    rotary: {
      name: "Rotary switch", prefix: "SA", group: "Switches & relays",
      bbox: c => { const n = rotaryWays(c); return [-30, -10 * (n - 1) - 12, 30, 10 * (n - 1) + 8]; },
      defaults: { ways: 4, pos: "1" },
      flip: c => String(+c.params.pos % rotaryWays(c) + 1),
      pins: c => { const n = rotaryWays(c); return [{ id: "C", x: -30, y: 0, name: "common (wiper)" }].concat(Array.from({ length: n }, (_, k) => ({ id: String(k + 1), x: 30, y: 10 * (2 * k - n + 1), name: "way " + (k + 1) }))); },
      value: c => `${rotaryWays(c)} ways → ${c.params.pos}`,
      fields: [{ key: "ways", label: "Ways", kind: "select", options: [2, 3, 4, 5, 6, 8, 10, 12].map(n => [String(n), n + " ways"]) },
        { key: "pos", label: "Position", kind: "select", options: c => Array.from({ length: rotaryWays(c) }, (_, k) => [String(k + 1), "Way " + (k + 1)]) }],
      build: (c, net, alloc, out) => {
        const n = rotaryWays(c), on = Math.min(Math.max(Math.round(+c.params.pos) || 1, 1), n);
        for (let k = 1; k <= n; k++) out.push({ id: k === on ? c.id : c.id + "#" + k, kind: "R", nodes: [net("C"), net(String(k))], r: k === on ? 0.01 : 1e10 });
      }
    },
    // a 3PDT footswitch (latching, the guitar pedal's stomp switch): three changeover poles that move
    // together, common kC to kA (bypass: the switch's off) or kB (effect on). Its nine solder lugs
    // sit in a 3 × 3 grid, each pole a column with the common in the middle row
    footsw: {
      name: "Footswitch 3PDT", prefix: "SA", group: "Switches & relays", bbox: [-30, -44, 30, 44],
      defaults: { pos: "A" },
      flip: c => (c.params.pos === "B" ? "A" : "B"),
      pins: () => [1, 2, 3].flatMap(k => { const y = (k - 2) * 30; return [{ id: k + "C", x: -30, y, name: `pole ${k} common` }, { id: k + "A", x: 30, y: y - 10, name: `pole ${k} bypass side (A)` }, { id: k + "B", x: 30, y: y + 10, name: `pole ${k} effect side (B)` }]; }),
      // the lugs as they are numbered looking at them: 1 2 3 / 4 5 6 / 7 8 9, the commons 4 5 6
      pinNumbers: () => ({ "1A": "1", "2A": "2", "3A": "3", "1C": "4", "2C": "5", "3C": "6", "1B": "7", "2B": "8", "3B": "9" }),
      value: c => (c.params.pos === "B" ? "on (B)" : "bypass (A)"),
      fields: [{ key: "pos", label: "Position", kind: "select", options: [["A", "A: bypass (off)"], ["B", "B: effect on"]] }],
      info: () => "A latching 3PDT stomp switch: each press moves all three poles from A to B and back. True bypass: pole 1 takes the input jack to the effect's input (B) or straight to pole 2 (A), pole 2 takes the output jack from the effect's output (B) or that bypass wire (A), pole 3 lights the LED (B) or grounds the effect's input (A, so it stays quiet). Lugs 1–9 as seen from below, 4 5 6 the commons. Double-click it on the sheet to stomp.",
      build: (c, net, alloc, out) => {
        const on = c.params.pos === "B" ? "B" : "A", off = on === "A" ? "B" : "A";
        for (const k of [1, 2, 3]) {
          out.push({ id: k === 1 ? c.id : c.id + "#" + k, kind: "R", nodes: [net(k + "C"), net(k + on)], r: 0.01 });
          out.push({ id: c.id + "#" + k + "off", kind: "R", nodes: [net(k + "C"), net(k + off)], r: 1e10 });
        }
      }
    },
    // the mains switch on the back panel: both poles (line and neutral) switched, a lit rocker's
    // neon (with its built-in resistor) across the switched side
    mainssw: {
      name: "Mains switch", prefix: "SA", group: "Switches & relays", bbox: [-30, -30, 30, 30],
      defaults: { kind: "rocker", pos: "on", mains: "230" },
      flip: c => (c.params.pos === "on" ? "off" : "on"),
      pins: () => [{ id: "L1", x: -30, y: -20, name: "line in" }, { id: "L2", x: 30, y: -20, name: "line out (switched)" }, { id: "N1", x: -30, y: 20, name: "neutral in" }, { id: "N2", x: 30, y: 20, name: "neutral out (switched)" }],
      value: c => (c.params.pos === "on" ? "on" : "off"),
      fields: [{ key: "kind", label: "Kind", kind: "select", wide: true, options: [["rocker", "Lit rocker, DPST, neon (10 A 250 V AC)"], ["toggle", "Toggle, DPST, no lamp (6 A 250 V AC)"]] },
        { key: "mains", label: "Lamp for", kind: "select", options: [["230", "230 V mains"], ["120", "120 V mains"]], when: c => c.params.kind !== "toggle" },
        { key: "pos", label: "Position", kind: "select", options: [["off", "Off"], ["on", "On"]] }],
      info: c => `A double-pole mains switch: it breaks line and neutral both, so nothing in the amp stays live when it is off even with a reversed plug. ${c.params.kind === "toggle" ? "A toggle without a lamp, 6 A at 250 V AC (a typical rating; check yours)." : `A lit rocker: a neon with its resistor inside (about ${c.params.mains === "120" ? "100 kΩ" : "330 kΩ"} for ${c.params.mains} V) glows while it is on. 10 A at 250 V AC (a typical rating; check yours).`} Checks compares the current through it with that rating. Put the mains fuse before it, on the line. Double-click it on the sheet to switch.`,
      build: (c, net, alloc, out) => {
        const on = c.params.pos === "on";
        out.push({ id: c.id, kind: "R", nodes: [net("L1"), net("L2")], r: on ? 0.01 : 1e10 }, { id: c.id + "#n", kind: "R", nodes: [net("N1"), net("N2")], r: on ? 0.01 : 1e10 });
        if (c.params.kind !== "toggle") {
          const m = NEONS["NE-2"], mid = alloc(), mid2 = alloc(), g = { vm: m.vm, vs: m.vs, r: m.r, iext: m.iext };
          out.push({ id: c.id + "#lamp", kind: "GLOW", nodes: [net("L2"), mid], model: g }, { id: c.id + "#lamprev", kind: "GLOW", nodes: [mid, net("L2")], model: g });
          out.push({ id: c.id + "#rl", kind: "R", nodes: [mid, mid2], r: c.params.mains === "120" ? 100e3 : 330e3 }, { id: c.id + "#rs", kind: "R", nodes: [mid2, net("N2")], r: 100 });
        }
      }
    },
    // a thermal delay relay (Amperite style, in a glass envelope on an octal base): a heater (pins 2,
    // 3) warms a bimetal strip that closes its contact (5, 7) after the delay. Simulated as heat:
    // the heater's power warms a thermal node (1 V per watt) with the time constant that reaches
    // pull-in (half the rated power's rise) at the rated delay; it opens again when cooled below 45 %
    delayrelay: {
      name: "Delay relay (thermal)", prefix: "K", group: "Switches & relays", bbox: [-30, -30, 30, 30],
      defaults: { model: "115NO30" },
      pins: () => [{ id: "H1", x: -20, y: -30, name: "heater" }, { id: "H2", x: -20, y: 30, name: "heater" }, { id: "C1", x: 20, y: -30, name: "contact" }, { id: "C2", x: 20, y: 30, name: "contact" }],
      pinNumbers: () => ({ H1: "2", H2: "3", C1: "5", C2: "7" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(DELAY_RELAYS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = DELAY_RELAYS[c.params.model] || DELAY_RELAYS["115NO30"];
        return `Amperite ${c.params.model}: ${m.use}. A ${m.vh} V heater (about ${m.ph} W, AC or DC) bends a bimetal strip that closes the contact ${m.t} s after power comes on (normally open, ${m.contacts}); it plugs into an octal socket (heater pins 2 and 3, contact 5 and 7). ` +
          "Put the contact in the B+ line (or across a soft-start resistor): the heaters warm before the anodes get their voltage. Simulated by the heater's power, so the delay is shorter on a higher voltage. It needs time to cool when the amp is switched off: switched on again soon, the delay is short. Run the power-on scope to see it.";
      },
      build: (c, net, alloc, out) => {
        const m = DELAY_RELAYS[c.params.model] || DELAY_RELAYS["115NO30"], r = m.vh * m.vh / m.ph, th = alloc(), nc = alloc(), h2 = net("H2");
        // τ such that the rise to half the rated power's (1 V a watt) takes the rated delay: 1 − e^(−t/τ) = 1/2
        const tau = m.t / Math.LN2, cth = tau;   // R_th = 1 Ω (1 V per watt), C_th = τ
        out.push({ id: c.id + "#h", kind: "R", nodes: [net("H1"), h2], r });
        // the heat: P = V²/R into the thermal node, returned to H2 (so no current leaves the circuit)
        out.push({ id: c.id + "#p", kind: "B", nodes: [h2, th, net("H1"), h2], out: "i", ast: BX.div(BX.mul(BX.v(2, 3), BX.v(2, 3)), BX.n(r)) });
        out.push({ id: c.id + "#rth", kind: "R", nodes: [th, h2], r: 1 }, { id: c.id + "#cth", kind: "C", nodes: [th, h2], c: cth });
        out.push({ id: c.id, kind: "RELAY", nodes: [th, h2, net("C1"), nc, net("C2")], model: { von: m.ph / 2, voff: m.ph * 0.45, ron: 0.05, roff: 1e10, tau: 0 } });
      }
    },
    // a spring reverb tank (Accutronics / Belton numbering): the input coil (its DC resistance and
    // inductance), the springs as a band-pass from the input coil's current to the output coil's EMF
    // (no echoes: a steady-state run would need seconds of them), then the output coil
    reverb: {
      name: "Reverb tank", prefix: "E", group: "Passive", bbox: [-40, -20, 40, 20],
      defaults: { type: "4", input: "A", output: "B", decay: "3", conn: "C", mount: "B" },
      pins: () => [{ id: "IN", x: -40, y: -10, name: "input (drive)" }, { id: "IN-", x: -40, y: 10, name: "input return" }, { id: "OUT", x: 40, y: -10, name: "output (recovery)" }, { id: "OUT-", x: 40, y: 10, name: "output return" }],
      value: c => reverbModel(c.params).code,
      partNo: c => reverbModel(c.params).code,
      fields: [
        { key: "type", label: "Tank", kind: "select", options: () => Object.entries(REVERB.types).map(([k, t]) => [k, `Type ${k} · ${t.name}`]) },
        { key: "input", label: "Input coil", kind: "select", options: c => Object.keys(REVERB.rin).map(k => [k, `${k} · ${fmtEng((REVERB.types[c.params.type] || {}).springs === 3 ? REVERB.zin3[k] : REVERB.zin2[k], "Ω")}`]) },
        { key: "output", label: "Output coil", kind: "select", options: c => Object.keys(REVERB.rout).map(k => [k, `${k} · ${fmtEng((REVERB.types[c.params.type] || {}).springs === 3 ? REVERB.zout3[k] : REVERB.zout2[k], "Ω")}`]) },
        { key: "decay", label: "Decay", kind: "select", options: () => Object.entries(REVERB.decay).map(([k, t]) => [k, `${k} · ${t}`]) },
        { key: "conn", label: "Connectors", kind: "select", options: () => Object.entries(REVERB.conn).map(([k, t]) => [k, `${k} · ${t}`]), wide: true },
        { key: "mount", label: "Mounting", kind: "select", options: () => Object.entries(REVERB.mount).map(([k, t]) => [k, `${k} · ${t}`]), wide: true }
      ],
      info: c => {
        const m = reverbModel(c.params), t = REVERB.types[m.t];
        return `Spring reverb tank ${m.code} (Accutronics / Belton numbering): type ${m.t}, ${t.name}, ${t.len} × ${REVERB.width} × ${REVERB.height} mm; input coil ${fmtEng(m.zi, "Ω")} at 1 kHz (${fmtEng(m.ri, "Ω")} DC, so ${fmtEng(m.li, "H")}), output coil ${fmtEng(m.zo, "Ω")} (${fmtEng(m.ro, "Ω")} DC, ${fmtEng(m.lo, "H")}); decay ${REVERB.decay[c.params.decay] || ""}; ${REVERB.conn[c.params.conn] || ""}; mounted ${REVERB.mount[c.params.mount] || ""}. ` +
          `Drive the input coil with a current (a valve through a transformer, or an op-amp through a resistor more than 5 times the coil's impedance), about ${fmtEng(m.idrive, "A")} rms and no DC. The recovery stage gets about ${fmtEng(m.k * m.idrive, "V")} rms at that drive (the makers say 1 to 5 mV): give it a flat preamp with a high input impedance. ` +
          "Simulated: both coils, and the springs as a band-pass (about 100 Hz to 4 kHz, typical of a tank) with that gain, so levels, the drive stage's load and the recovery stage's gain come out right. Not simulated: the echoes and their decay, which need seconds of time; an insulated connector (D, or the side the letter says) lets the coil float.";
      },
      build: (c, net, alloc, out) => {
        const m = reverbModel(c.params), i1 = alloc(), i2 = alloc(), ref = net("OUT-"), a = alloc(), b = alloc(), d = alloc(), e = alloc(), f = alloc(), g = alloc();
        out.push({ id: c.id + "#ri", kind: "R", nodes: [net("IN"), i1], r: m.ri }, { id: c.id + "#li", kind: "L", nodes: [i1, i2], l: m.li });
        out.push({ id: c.id + "#is", kind: "V", nodes: [i2, net("IN-")], v: 0 });
        out.push({ id: c.id + "#k", kind: "B", nodes: [a, ref], out: "v", ast: BX.mul(BX.i(0), BX.n(m.k)), ctl: [c.id + "#is"] });
        // the springs' band: a first-order high-pass at 100 Hz and low-pass at 4 kHz, buffered
        out.push({ id: c.id + "#ch", kind: "C", nodes: [a, b], c: 1 / (2 * Math.PI * 100 * 1e3) }, { id: c.id + "#rh", kind: "R", nodes: [b, ref], r: 1e3 });
        out.push({ id: c.id + "#b1", kind: "B", nodes: [d, ref, b, ref], out: "v", ast: BX.v(2, 3) });
        out.push({ id: c.id + "#rl", kind: "R", nodes: [d, e], r: 1e3 }, { id: c.id + "#cl", kind: "C", nodes: [e, ref], c: 1 / (2 * Math.PI * 4000 * 1e3) });
        out.push({ id: c.id + "#b2", kind: "B", nodes: [f, ref, e, ref], out: "v", ast: BX.v(2, 3) });
        out.push({ id: c.id + "#ro", kind: "R", nodes: [f, g], r: m.ro }, { id: c.id + "#lo", kind: "L", nodes: [g, net("OUT")], l: m.lo });
        out.push({ id: c.id + "#gi", kind: "R", nodes: [net("IN-"), 0], r: 1e9 }, { id: c.id + "#go", kind: "R", nodes: [ref, 0], r: 1e9 });
      }
    },
    // a load box: the amp's load at full power, a resistor or a speaker's impedance (the Thiele–Small
    // network of a typical 12″ guitar cab), with a speaker output at a lower level (an attenuator):
    // a tap as an autotransformer's, so the speaker's load comes back to the amp divided by a²
    loadbox: {
      name: "Load box / attenuator", prefix: "RL", group: "Instruments", bbox: [-30, -30, 30, 30],
      defaults: { kind: "reactive", z: "8", pw: "100", att: "off" },
      pins: () => [{ id: "+", x: -30, y: -20, name: "from the amp +" }, { id: "-", x: -30, y: 20, name: "from the amp −" }, { id: "S+", x: 30, y: -20, name: "to the speaker +" }, { id: "S-", x: 30, y: 20, name: "to the speaker −" }],
      value: c => `${c.params.z} Ω ${c.params.pw} W`,
      fields: [
        { key: "kind", label: "Load", kind: "select", options: [["reactive", "Reactive (a speaker's impedance)"], ["resistive", "Resistive (dummy load)"]] },
        { key: "z", label: "Impedance", kind: "select", options: [["4", "4 Ω"], ["8", "8 Ω"], ["16", "16 Ω"]] },
        { key: "pw", label: "Rated power", kind: "select", options: [["50", "50 W"], ["100", "100 W"], ["150", "150 W"], ["200", "200 W"]] },
        { key: "att", label: "Speaker output", kind: "select", options: [["off", "Off (load only)"], ["-6", "−6 dB"], ["-12", "−12 dB"], ["-20", "−20 dB"], ["-30", "−30 dB"]] }
      ],
      info: c => {
        const z = +c.params.z || 8, p = loadboxTS(z);
        return (c.params.kind === "resistive" ? `A ${z} Ω dummy load, ${c.params.pw} W: a resistor, so the amp sees the same load at every frequency (cleaner than into a speaker, which rises at its resonance and in the treble). `
          : `A ${z} Ω reactive load, ${c.params.pw} W: it takes a speaker's impedance (a 12″ guitar cab: ${fmtEng(p.re, "Ω")} and ${fmtEng(p.le, "H")} of voice coil, a resonance at ${p.fs} Hz rising to about ${fmtEng(speakerZ(Object.assign({ model: "ts" }, p), p.fs)[0], "Ω")}), so the output stage works as it does into a cab: the bass bump and the treble rise come through. `) +
          "Never run a valve amp without a load: an open output transformer's flyback arcs and kills it. " + (c.params.att === "off" ? "The speaker pins are off." : `The speaker pins give the amp's voltage ${c.params.att} dB down, through a tap (an attenuator), so a speaker plays quieter while the amp runs flat out.`) +
          " The readout, the power sweep (Analyze ▾) and Checks take the power into it as into a speaker; Checks compares it with the rating. Test gear: it is not on the board or in the bill.";
      },
      build: (c, net, alloc, out) => {
        const p = c.params, z = +p.z || 8, P = net("+"), M = net("-");
        if (p.kind === "resistive") out.push({ id: c.id + "#r", kind: "R", nodes: [P, M], r: z });
        else {
          const m = speakerTS(loadboxTS(z)), n1 = alloc(), n2 = alloc();
          out.push({ id: c.id + "#re", kind: "R", nodes: [P, n1], r: m.re }, { id: c.id + "#le", kind: "L", nodes: [n1, n2], l: m.le });
          out.push({ id: c.id + "#res", kind: "R", nodes: [n2, M], r: m.res }, { id: c.id + "#lces", kind: "L", nodes: [n2, M], l: m.lces }, { id: c.id + "#ces", kind: "C", nodes: [n2, M], c: m.ces });
        }
        const sp = net("S+"), sm = net("S-");
        if (p.att === "off") { out.push({ id: c.id + "#s", kind: "R", nodes: [sp, sm], r: 1e9 }, { id: c.id + "#sg", kind: "R", nodes: [sm, M], r: 1e9 }); return; }
        const a = Math.pow(10, (+p.att || -20) / 20), x = alloc(), y = alloc();
        out.push({ id: c.id + "#t", kind: "B", nodes: [x, sm, P, M], out: "v", ast: BX.mul(BX.n(a), BX.v(2, 3)) });
        out.push({ id: c.id + "#is", kind: "V", nodes: [x, y], v: 0 }, { id: c.id + "#rs", kind: "R", nodes: [y, sp], r: 0.05 });
        out.push({ id: c.id + "#tr", kind: "B", nodes: [P, M], out: "i", ast: BX.mul(BX.i(0), BX.n(a)), ctl: [c.id + "#is"] });
        out.push({ id: c.id + "#sg", kind: "R", nodes: [sm, M], r: 1e9 });
      }
    },
    // a variac (a variable autotransformer): its output a set fraction of the mains, the load's
    // current reflected into the mains by the same ratio, a winding resistance in the output
    variac: {
      name: "Variac", prefix: "T", group: "Instruments", bbox: [-30, -30, 30, 30],
      defaults: { set: 100, mains: "230", a: "2" },
      pins: () => [{ id: "L", x: -30, y: -20, name: "mains line in" }, { id: "N", x: -30, y: 20, name: "neutral (in and out)" }, { id: "O", x: 30, y: -20, name: "output (wiper)" }],
      value: c => `${Math.round((+c.params.set || 0) / 100 * (+c.params.mains || 230))} V`,
      fields: [
        { key: "set", label: "Output, % of the mains", kind: "number", min: 0, max: 117 },
        { key: "mains", label: "Mains", kind: "select", options: [["230", "230 V (0–260 V out)"], ["120", "120 V (0–140 V out)"]] },
        { key: "a", label: "Rated current", kind: "select", options: [["1", "1 A"], ["2", "2 A"], ["5", "5 A"], ["10", "10 A"]] }
      ],
      info: c => {
        const v = +c.params.mains || 230, a = +c.params.a || 2, s = +c.params.set || 0;
        return `A variable autotransformer: ${s} % of the ${v} V mains, ${Math.round(s / 100 * v)} V, at up to ${a} A. Wire L and N from the mains part, and the transformer's primary from O and N. ` +
          "Bring a new or repaired amp up slowly: start near 25 %, watch the heaters glow and the currents, then raise it step by step (with a dim-bulb lamp in series for the first switch-on). Run the power-on scope at each setting. " +
          `Simulated as an ideal ratio with a winding resistance of ${fmtEng(variacR(c.params), "Ω")} in the output (about 2 % drop at full current, a typical value). It is not isolated: the output is tied to the mains. Test gear: it is not on the board or in the bill.`;
      },
      build: (c, net, alloc, out) => {
        const r = Math.max(0, Math.min(1.17, (+c.params.set || 0) / 100)), L = net("L"), N = net("N"), x = alloc(), y = alloc();
        out.push({ id: c.id + "#t", kind: "B", nodes: [x, N, L, N], out: "v", ast: BX.mul(BX.n(r), BX.v(2, 3)) });
        out.push({ id: c.id + "#is", kind: "V", nodes: [x, y], v: 0 }, { id: c.id + "#rw", kind: "R", nodes: [y, net("O")], r: variacR(c.params) });
        out.push({ id: c.id + "#tr", kind: "B", nodes: [L, N], out: "i", ast: BX.mul(BX.i(0), BX.n(r)), ctl: [c.id + "#is"] });
        out.push({ id: c.id + "#m", kind: "R", nodes: [L, N], r: 1e6 });
      }
    },
    // a bias probe: the valve plugs into it, it into the socket; the cathode lead through a 1 Ω
    // resistor (1 mV per mA), the anode's voltage brought out to a second meter
    biasprobe: {
      name: "Bias probe", prefix: "PA", group: "Instruments", bbox: [-30, -24, 30, 24],
      defaults: { base: "octal" },
      pins: () => [{ id: "K", x: -30, y: -10, name: "valve's cathode" }, { id: "G", x: -30, y: 10, name: "socket's cathode pin (to the cathode circuit)" }, { id: "A", x: 30, y: -10, name: "anode (sense)" }],
      value: () => "1 Ω",
      fields: [{ key: "base", label: "Socket", kind: "select", options: [["octal", "Octal (6L6, EL34, KT88, 6V6)"], ["b9a", "Noval (EL84, 6P14P)"]] }],
      info: () => "A bias probe, as builders set bias on the bench: it goes between the power valve and its socket, the cathode lead through a 1 Ω resistor (1 mV on the meter is 1 mA), the anode brought out to a second meter. " +
        "Wire K to the valve's cathode, G to where the cathode went (ground, or the cathode resistor), A to the anode. The readout gives the cathode current, the anode-to-cathode voltage and the anode dissipation from them. " +
        "The cathode current includes the screen's (5 to 10 % of it in a pentode or beam tetrode), so the anode's dissipation is a little lower than the figure. Test gear: it is not on the board or in the bill.",
      build: (c, net, alloc, out) => {
        out.push({ id: c.id + "#r", kind: "R", nodes: [net("K"), net("G")], r: 1 }, { id: c.id + "#a", kind: "R", nodes: [net("A"), net("G")], r: 1e9 });
      }
    },
    // a relay: the coil (A1–A2: its resistance, then its inductance) and the contacts of each pole,
    // COM 11 to NC 12 at rest and to NO 14 pulled in (21, 22, 24 the second pole), as EN 50005 numbers them
    relay: {
      name: "Relay", prefix: "K", group: "Switches & relays",
      bbox: c => [-30, -30, (RELAYS[c.params.model] || RELAYS["G5LE-1"]).poles > 1 ? 60 : 30, 30],
      defaults: { model: "G5LE-1", v: "12" },
      pins: c => {
        const m = RELAYS[c.params.model] || RELAYS["G5LE-1"], pins = [{ id: "A1", x: -20, y: -30, name: "coil +" }, { id: "A2", x: -20, y: 30, name: "coil −" }];
        for (let k = 1; k <= m.poles; k++) { const x = 30 * k - 10; pins.push({ id: k + "1", x, y: 30, name: `common (pole ${k})` }, { id: k + "2", x: x - 10, y: -30, name: `normally closed (pole ${k})` }, { id: k + "4", x: x + 10, y: -30, name: `normally open (pole ${k})` }); }
        return pins;
      },
      value: c => `${c.params.model} ${c.params.v} V`,
      // which of its elements a pin belongs to (build below): the coil's resistance, its inductance, the contacts
      pinEl: pid => (pid === "A1" ? "#r" : pid === "A2" ? "#l" : ""),
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(RELAYS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true },
        { key: "v", label: "Coil voltage", kind: "select", options: [["5", "5 V DC"], ["12", "12 V DC"], ["24", "24 V DC"]] }],
      info: c => {
        const m = RELAYS[c.params.model] || RELAYS["G5LE-1"], v = +c.params.v || 12, k = relayCoil(m, v);
        return `${m.maker || "Omron"} ${c.params.model}, ${m.use}. Coil ${v} V: ${fmtEng(k.r, "Ω")}, ${fmtEng(v / k.r, "A")} (${fmtEng(k.pw, "W")}); it pulls in at ${fmtEng(m.op * v, "V")} (${m.op * 100} %) and drops out below ${fmtEng(m.rel * v, "V")} (${m.rel * 100} %), operate time ${fmtEng(m.top, "s")}, release time ${fmtEng(m.trel, "s")} max. ` +
          `Contacts ${fmtEng(m.ron, "Ω")} closed. Simulated: the coil's resistance and inductance (${fmtEng(k.l, "H")}, so its current builds up as a real coil's does), the armature letting go its release time after the current is cut, and the contacts switching with it. Put a diode across the coil when a transistor drives it: the inductance kicks back when it lets go.`;
      },
      build: (c, net, alloc, out) => {
        const m = RELAYS[c.params.model] || RELAYS["G5LE-1"], k = relayCoil(m, +c.params.v || 12), mid = alloc(), nodes = [net("A1"), mid];
        out.push({ id: c.id + "#r", kind: "R", nodes: [net("A1"), mid], r: k.r });
        out.push({ id: c.id + "#l", kind: "L", nodes: [mid, net("A2")], l: k.l });
        for (let p = 1; p <= m.poles; p++) nodes.push(net(p + "1"), net(p + "2"), net(p + "4"));
        const v = +c.params.v || 12;
        out.push({ id: c.id, kind: "RELAY", nodes, model: { von: m.op * v, voff: m.rel * v, ron: m.ron, roff: 1e10, tau: m.trel / Math.log(1 / m.rel) } });
      }
    },
    // a vactrol: an LED (A, K) lighting a CdS cell (1, 2) in one sealed case (sim-engine.js LDR)
    vactrol: {
      name: "Vactrol (LED + LDR)", prefix: "U", group: "Semiconductors", bbox: [-30, -24, 30, 24],
      defaults: { model: "VTL5C3" },
      pins: () => [{ id: "A", x: -30, y: -10, name: "LED anode" }, { id: "K", x: -30, y: 10, name: "LED cathode" }, { id: "1", x: 30, y: -10, name: "cell" }, { id: "2", x: 30, y: 10, name: "cell" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(VACTROLS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => {
        if (VACTROLS[c.params.model] && VACTROLS[c.params.model].fet) { const f = VACTROLS[c.params.model]; return `${c.params.model} (${f.maker}): an infrared LED (about ${f.vf} V) facing a photo-FET, a resistor to the signal of either polarity: ${fmtEng(f.r10, "Ω")} with 10 mA in the LED, ${fmtEng(f.r1, "Ω")} with 1 mA, ${fmtEng(f.rdark, "Ω")} dark (the datasheet guarantees ≤ 200 Ω at 16 mA; the curve between is typical). It follows the LED in about ${fmtEng(f.ton, "s")}, so unlike a vactrol it has no lag to smooth a tremolo. Keep the signal within ±30 V and the LED under 60 mA. Distortion stays low while the signal across it is under about 100 mV.`; }
        const m = VACTROLS[c.params.model] || VACTROLS.VTL5C3;
        return `${c.params.model} (Excelitas / Xvive): the cell is ${fmtEng(m.r1, "Ω")} with 1 mA in the LED and ${fmtEng(m.r10, "Ω")} with 10 mA (typical; parts spread widely), ${fmtEng(m.rdark, "Ω")} dark. It follows the light in ${fmtEng(m.ton, "s")} brightening and ${fmtEng(m.toff, "s")} dimming (to 100 kΩ): ` +
          "that lag is what makes a vactrol tremolo throb smoothly. The LED is a red one, about 1.7 V; keep it under 40 mA. The cell is a resistor to the signal: no distortion, at any level up to its rating.";
      },
      build: (c, net, alloc, out) => {
        const m = VACTROLS[c.params.model] || VACTROLS.VTL5C3, d = vactrolModel(m), a = alloc(), k = alloc();
        out.push({ id: c.id + "#led", kind: "D", nodes: [net("A"), a], is: ledIs(m.vf || LEDS.red.vf), n: 2 });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [a, k], r: 5 }, { id: c.id + "#sense", kind: "R", nodes: [k, net("K")], r: d.rs });
        out.push({ id: c.id, kind: "LDR", nodes: [net("1"), net("2"), k, net("K")], model: d });
      }
    },
    // A loudspeaker: an ideal resistor, or its Thiele–Small electrical model: the voice
    // coil (Re, Le) in series with the motional impedance, a parallel R‖L‖C resonant at fs:
    //   Res = Re·Qms/Qes, Lces = Re / (2π·fs·Qes), Ces = Qes / (2π·fs·Re)
    // Old circuits keep the resistor (the default); a speaker placed now starts as a typical driver.
    speaker: {
      name: "Speaker", prefix: "BA", group: "Passive", bbox: [-6, -20, 16, 20],
      defaults: { r: 8, model: "res", re: 6.4, le: 0.5e-3, fs: 80, qms: 5.5, qes: 0.7 },
      newDefaults: { model: "ts" },
      pins: () => [{ id: "+", x: 0, y: -20 }, { id: "-", x: 0, y: 20 }],
      value: c => fmtEng(c.params.r, "Ω") + (c.params.model === "ts" ? ` · fs ${fmtEng(c.params.fs, "Hz")}` : ""),
      fields: [
        { key: "model", label: "Model", kind: "select", options: [["ts", "Loudspeaker (Thiele–Small)"], ["res", "Resistor (ideal load)"]] },
        { key: "r", label: "Nominal impedance", unit: "Ω", kind: "eng" },
        { key: "preset", label: "Driver", kind: "select", when: c => c.params.model === "ts", options: () => [["custom", "Your datasheet values"]].concat(SPEAKER_PRESETS.map(p => [p.id, p.name])),
          get: c => (SPEAKER_PRESETS.find(p => ["r", "re", "le", "fs", "qms", "qes"].every(k => Math.abs(p[k] - c.params[k]) <= 1e-9 * Math.max(1, Math.abs(p[k])))) || { id: "custom" }).id,
          apply: (c, v) => { const p = SPEAKER_PRESETS.find(q => q.id === v); if (p) ["r", "re", "le", "fs", "qms", "qes"].forEach(k => { c.params[k] = p[k]; }); } },
        { key: "re", label: "Re (voice coil, DC)", unit: "Ω", kind: "eng", when: c => c.params.model === "ts" },
        { key: "le", label: "Le (voice coil)", unit: "H", kind: "eng", when: c => c.params.model === "ts" },
        { key: "fs", label: "fs (resonance)", unit: "Hz", kind: "eng", when: c => c.params.model === "ts" },
        { key: "qms", label: "Qms", kind: "number", min: 0.1, max: 100, when: c => c.params.model === "ts" },
        { key: "qes", label: "Qes", kind: "number", min: 0.05, max: 20, when: c => c.params.model === "ts" }
      ],
      build: (c, net, alloc, out) => {
        const p = c.params;
        if (p.model !== "ts") { out.push({ id: c.id, kind: "R", nodes: [net("+"), net("-")], r: Math.max(p.r, 0.1) }); return; }
        const m = speakerTS(p), n1 = alloc(), n2 = alloc();
        out.push({ id: c.id + "#re", kind: "R", nodes: [net("+"), n1], r: m.re });
        if (m.le > 0) out.push({ id: c.id + "#le", kind: "L", nodes: [n1, n2], l: m.le }); else out.push({ id: c.id + "#le", kind: "R", nodes: [n1, n2], r: 1e-6 });
        out.push({ id: c.id + "#res", kind: "R", nodes: [n2, net("-")], r: m.res }, { id: c.id + "#lces", kind: "L", nodes: [n2, net("-")], l: m.lces }, { id: c.id + "#ces", kind: "C", nodes: [n2, net("-")], c: m.ces });
      }
    },
    opt_se: {
      name: "Output transformer, single-ended", prefix: "T", group: "Transformers", bbox: [-40, -34, 40, 34],
      defaults: { zp: 5000, zs: 8, lp: 20, llk: 15e-3, cw: 200e-12, dcrp: 150, dcrs: 0.5, idc: 0.1, pw: 10, flo: 40 },
      // a new transformer's core: silicon steel with its hysteresis (files from before have none)
      newDefaults: { core: "si" },
      pins: () => [{ id: "P1", x: -40, y: -30, name: "primary (B+)" }, { id: "P2", x: -40, y: 30, name: "primary (anode)" }, { id: "S1", x: 40, y: -30 }, { id: "S2", x: 40, y: 30 }],
      value: c => { const m = optModel(c); return (m ? m.id + " " : "") + fmtEng(c.params.zp, "") + ":" + fmtEng(c.params.zs, "Ω"); },
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true, options: c => optOptions(c, OPT_SE, m => `${fmtEng(m.p.zp, "Ω")}, ${m.w} W, ${m.ma} mA`),
          get: c => (optModel(c) || { id: "custom" }).id,
          apply: (c, v) => optPick(c, v, OPT_SE) },
        { key: "zp", label: "Primary impedance", unit: "Ω", kind: "eng" },
        { key: "zs", label: "Secondary impedance", unit: "Ω", kind: "eng" },
        { key: "lp", label: "Primary inductance", unit: "H", kind: "eng" },
        { key: "llk", label: "Leakage inductance", unit: "H", kind: "eng" },
        { key: "cw", label: "Winding capacitance", unit: "F", kind: "eng" },
        { key: "dcrp", label: "Primary DCR", unit: "Ω", kind: "eng" },
        { key: "dcrs", label: "Secondary DCR", unit: "Ω", kind: "eng" },
        { key: "idc", label: "Max DC current", unit: "A", kind: "eng" },
        { key: "pw", label: "Rated power (0: core never saturates)", unit: "W", kind: "eng" },
        { key: "flo", label: "Full power down to", unit: "Hz", kind: "eng" },
        { key: "core", label: "Core material", kind: "select", options: CORE_OPTIONS }
      ],
      info: c => optInfo(c),
      build: (c, net, alloc, out) => {
        const p = c.params, zp = Math.max(+p.zp || 1, 1), n = Math.sqrt(zp / Math.max(+p.zs || 0.01, 0.01)), lp = Math.max(+p.lp || 0, 1e-3);
        const a = alloc(), s = alloc();
        out.push({ id: c.id + "#rp", kind: "R", nodes: [net("P1"), a], r: Math.max(+p.dcrp || 0, 1e-3) });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("S1"), s], r: Math.max(+p.dcrs || 0, 1e-3) });
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp, k: 1, primaryTurns: 1, sat: optSat(lp, zp, +p.pw, +p.flo, +p.idc, p.core),
          windings: [{ a: a, b: net("P2"), turns: 1, leak: Math.max(+p.llk || 0, 1e-6 * lp) }, { a: s, b: net("S2"), turns: 1 / n }] });
        if (+p.cw > 0) out.push({ id: c.id + "#cw", kind: "C", nodes: [net("P1"), net("P2")], c: +p.cw });
      }
    },
    itx: {
      name: "Interstage / input transformer", prefix: "T", group: "Transformers", bbox: [-40, -34, 40, 34],
      defaults: itxPreset("is11"),
      pins: c => [{ id: "P1", x: -40, y: -30, name: "primary (start, dot)" }, { id: "P2", x: -40, y: 30, name: "primary (end)" }, { id: "S1", x: 40, y: -30, name: "secondary (start, dot)" },
        ...(c.params.ct === "yes" ? [{ id: "SC", x: 40, y: 0, name: "secondary centre tap" }] : []), { id: "S2", x: 40, y: 30, name: "secondary (end)" }],
      value: c => "1:" + fmtEng(c.params.ratio, "") + (c.params.ct === "yes" ? " CT" : ""),
      fields: [
        { key: "preset", label: "Kind", kind: "select", wide: true, options: c => { const m = itxKind(c); return [["custom", "Custom (your datasheet values)"]].concat(ITX_PRESETS.map(p => [p.id, p.name + (m && m.id === p.id && m.edited.length ? " (edited)" : "")])); },
          get: c => (itxKind(c) || { id: "custom" }).id,
          apply: (c, v) => { const p = ITX_PRESETS.find(q => q.id === v); if (p) { ITX_KEYS.forEach(k => { c.params[k] = p[k]; }); c.params.preset = v; } else c.params.preset = "custom"; } },
        { key: "ratio", label: "Turns ratio, secondary : primary (1 : n)", unit: "", kind: "eng" },
        { key: "ct", label: "Secondary centre tap", kind: "select", options: [["no", "No"], ["yes", "Yes (SC pin)"]] },
        { key: "lp", label: "Primary inductance", unit: "H", kind: "eng" },
        { key: "llk", label: "Leakage inductance (primary)", unit: "H", kind: "eng" },
        { key: "cs", label: "Secondary winding capacitance", unit: "F", kind: "eng" },
        { key: "dcrp", label: "Primary DCR", unit: "Ω", kind: "eng" },
        { key: "dcrs", label: "Secondary DCR", unit: "Ω", kind: "eng" },
        { key: "idc", label: "Primary DC rating (0: ungapped)", unit: "A", kind: "eng" }
      ],
      info: c => {
        const p = c.params, n = +p.ratio || 1, m = itxKind(c);
        return (m ? `${m.name}${m.edited.length ? ", with your own " + m.edited.map(k => ITX_FIELD_NAMES[k]).join(", ") : ""}. ` : "Custom: your own values. ") + `A small-signal transformer, 1:${fmtEng(n, "")}${p.ct === "yes" ? " with a centre-tapped secondary (SC) for a push-pull pair's grids" : ""}. ` +
          `It steps the voltage up ${fmtEng(n, "")} times and the impedance ${fmtEng(n * n, "")} times. The bass falls where the primary inductance (${fmtEng(p.lp, "H")}) meets the source resistance; ` +
          `the treble where the leakage inductance (${fmtEng(p.llk, "H")}) resonates with the secondary's capacitance (${fmtEng(p.cs, "F")}, ${fmtEng(p.cs * n * n, "F")} seen at the primary): ` +
          `load the secondary to damp that peak. ${+p.idc > 0 ? `Gapped for ${fmtEng(p.idc, "A")} of DC in the primary (the driver's idle current, parafeed not needed).` : "Ungapped: keep DC out of the primary (parafeed through a capacitor, or a push-pull driver)."} ` +
          "Not modelled: core saturation and losses (Checks warn when the DC exceeds the rating)." + (m && m.src ? ` Datasheet: ${m.src}.` : "");
      },
      build: (c, net, alloc, out) => {
        const p = c.params, n = Math.max(+p.ratio || 1, 1e-3), lp = Math.max(+p.lp || 1, 1e-3), k = Math.min(0.99999, Math.sqrt(Math.max(0, 1 - Math.max(+p.llk || 0, 0) / lp)));
        const a = alloc(), s = alloc(), ct = p.ct === "yes", s2 = ct ? alloc() : 0, rs = Math.max(+p.dcrs || 0, 1e-3);
        out.push({ id: c.id + "#rp", kind: "R", nodes: [net("P1"), a], r: Math.max(+p.dcrp || 0, 1e-3) });
        // a centre-tapped secondary: half its resistance in each half, so the two grids see the same
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("S1"), s], r: ct ? rs / 2 : rs });
        if (ct) out.push({ id: c.id + "#rs2", kind: "R", nodes: [s2, net("S2")], r: rs / 2 });
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp, k, primaryTurns: 1,
          windings: ct ? [{ a, b: net("P2"), turns: 1 }, { a: s, b: net("SC"), turns: n / 2 }, { a: net("SC"), b: s2, turns: n / 2 }]
            : [{ a, b: net("P2"), turns: 1 }, { a: s, b: net("S2"), turns: n }] });
        if (+p.cs > 0) out.push({ id: c.id + "#cs", kind: "C", nodes: [net("S1"), net("S2")], c: +p.cs });
      }
    },
    gasreg: {
      // ГОСТ 2.747: a gas-discharge voltage regulator (стабилитрон тлеющего разряда), VL like any tube
      name: "Gas voltage regulator", prefix: "VL", group: "Tubes", bbox: [-20, -30, 20, 30],
      defaults: { model: "0A2" },
      pins: () => [{ id: "A", x: 0, y: -30, name: "anode" }, { id: "K", x: 0, y: 30, name: "cathode" }],
      pinNumbers: () => ({ A: "5", K: "2" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(GASREGS).map(([k, m]) => [k, `${k} · ${m.vm} V, ${m.imin * 1000}–${m.imax * 1000} mA · ${m.use}`]) },
        { key: "sock", label: "Tube socket", kind: "select", wide: true, shared: true, options: c => socketOptions((GASREGS[c.params.model] || {}).socket || "B7G") }],
      info: c => {
        const m = GASREGS[c.params.model] || GASREGS["0A2"];
        return `${c.params.model}: a glow-discharge regulator holding about ${m.vm} V across it at ${m.imin * 1000}–${m.imax * 1000} mA (it rises ${(m.r * (m.imax - m.imin)).toFixed(1)} V over that range). ` +
          `Feed it through a resistor from a supply that reaches its striking voltage (${m.vs} V) at power-on: until then it is dark and passes nothing. Below about ${m.iext * 1000} mA it goes out. ` +
          `Keep the capacitance across it at 0.1 µF or less: more makes it oscillate (relax). Pins: anode 5, cathode 2 (${m.socket === "B7G" ? "miniature B7G" : "octal"} socket).`;
      },
      build: (c, net, alloc, out) => {
        const m = GASREGS[c.params.model] || GASREGS["0A2"];
        out.push({ id: c.id, kind: "GLOW", nodes: [net("A"), net("K")], model: { vm: m.vm, vs: m.vs, r: m.r, iext: m.iext } });
      }
    },
    neon: {
      // HL: an indicator lamp (ГОСТ 2.732). Two glow discharges back to back, as a neon lights
      // on either polarity (on AC both electrodes glow); a 100 Ω sense resistor carries its current
      name: "Neon lamp", prefix: "HL", group: "Gas-discharge tubes", bbox: [-20, -12, 20, 12],
      defaults: { model: "NE-2" },
      pins: () => [{ id: "A", x: -20, y: 0, name: "electrode" }, { id: "K", x: 20, y: 0, name: "electrode" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(NEONS).map(([k, m]) => [k, `${k} · strikes at ${m.vs} V, ${fmtEng(m.i, "A")} · ${m.use}`]) }],
      info: c => {
        const m = NEONS[c.params.model] || NEONS["NE-2"];
        return `${c.params.model} (${m.use}): dark until about ${m.vs} V across it, then it holds about ${m.vm} V and glows orange, brighter with its current (${fmtEng(m.i, "A")} design). ` +
          `It needs a series resistor: ${fmtEng(m.rser, "Ω")} on 230 V mains, about (supply − ${m.vm} V) / ${fmtEng(m.i, "A")} on DC. Below about ${fmtEng(m.iext, "A")} it goes out. ` +
          "Either way round: on AC it lights on both half-cycles. With a capacitor across it, fed through a large resistor, it flashes (a relaxation oscillator).";
      },
      build: (c, net, alloc, out) => {
        const m = NEONS[c.params.model] || NEONS["NE-2"], mid = alloc(), g = { vm: m.vm, vs: m.vs, r: m.r, iext: m.iext };
        out.push({ id: c.id, kind: "GLOW", nodes: [net("A"), mid], model: g }, { id: c.id + "#rev", kind: "GLOW", nodes: [mid, net("A")], model: g });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [mid, net("K")], r: 100 });
      }
    },
    eye: {
      // a tuning indicator (электронно-световой индикатор), VL like any tube: the target (T) with
      // its fan of green light, the triode's plate (P, inside also the ray-control electrode),
      // its grid (G) and the cathode (K). The heater is not drawn, as on the other tubes
      name: "Magic eye (tuning indicator)", prefix: "VL", group: "Gas-discharge tubes", bbox: [-30, -40, 30, 40],
      defaults: { model: "6E5" },
      pins: c => [{ id: "T", x: 0, y: -40, name: "target" }, { id: "P", x: 30, y: 10, name: (EYES[c && c.params.model] || {}).sec2 ? "triode plate 1 (sensitive)" : "triode plate" }, { id: "G", x: -30, y: 20, name: "grid" }, { id: "K", x: 0, y: 40, name: "cathode" },
        ...((EYES[c && c.params.model] || {}).sec2 ? [{ id: "P2", x: -30, y: 10, name: "triode plate 2" }] : [])],
      pinNumbers: c => Object.assign({}, (EYES[c.params.model] || EYES["6E5"]).pins),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(EYES).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = EYES[c.params.model] || EYES["6E5"];
        const how = m.sec2
          ? `Two triodes share the grid, each plate (P and P2) through ${fmtEng(m.rl, "Ω")} from the target's supply, and each draws one of the two shadows opposite each other: both open to 90° with the grid at the cathode; as the grid goes negative the shadow of anode 1 closes first, by about ${m.ec0} V, so a weak station shows, and the other by about ${m.sec2.ec0} V, so a strong one is not out of range. `
          : m.kind === "bar"
          ? `With the grid at the cathode the plate sits low and the two green bars stand ${m.len} mm apart; as the grid goes negative (the AGC of a tuned radio, a rectified signal for a recording level meter) the plate rises and the bars grow until they meet at about ${m.ec0} V. The deflector (pin 7) is joined to the plate (pin 9), as the datasheet runs it. `
          : m.shade && m.shade[m.shade.length - 1][1] > m.shade[0][1]
            ? `With the grid at the cathode the shadow is a narrow ${Math.round(90 * m.shade[0][1])}°; as the grid goes negative it widens, to about ${Math.round(90 * m.shade[m.shade.length - 1][1])}° near cutoff (${m.ec0} V), as the datasheet's curve. `
            : `With the grid at the cathode the plate sits low and the shadow opens to 90°; as the grid goes negative (the AGC of a tuned radio, a rectified signal for a level meter) the plate rises towards the target and the shadow closes, shut at about ${m.ec0} V. `;
        return `${c.params.model} (${m.use}): the target at ${m.vt} V draws about ${fmtEng(m.it, "A")} and glows green; the triode's plate goes to the same supply through ${fmtEng(m.rl, "Ω")}. ` + how +
          `Under Animate the eye moves with its grid. Pins: target ${m.pins.T}, plate ${m.pins.P}${m.pins.P2 ? `, plate 2 ${m.pins.P2}` : ""}, grid ${m.pins.G}, cathode ${m.pins.K}, heater ${m.heater} (6.3 V, ${m.ih || 0.3} A), ${m.base === "OCTAL" ? "octal" : m.base === "B9A" ? "noval (B9A)" : "6-pin"} base.`;
      },
      build: (c, net, alloc, out) => {
        const m = EYES[c.params.model] || EYES["6E5"];
        out.push({ id: c.id, kind: "TRIODE", nodes: [net("P"), net("G"), net("K")], model: { mu: m.mu, kg: m.kg, kp: m.kp, kvb: m.kvb, x: m.x } });
        out.push({ id: c.id + "#t", kind: "VDIODE", nodes: [net("T"), net("K")], perveance: m.perv, part: "target" });
        // a dual eye's second triode, on the same grid and cathode
        if (m.sec2) out.push({ id: c.id + "#2", kind: "TRIODE", nodes: [net("P2"), net("G"), net("K")], model: { mu: m.sec2.mu, kg: m.sec2.kg, kp: m.sec2.kp, kvb: m.sec2.kvb, x: m.sec2.x } });
      }
    },
    hgrect: {
      // VL like any tube: a mercury-vapour rectifier, its anodes (A1, A2 on a full-wave one) and its
      // directly heated filament K (B+ is taken from it, as from a 5U4G's)
      name: "Mercury-vapour rectifier", prefix: "VL", group: "Tubes", bbox: [-30, -50, 30, 50],
      defaults: { model: "83" },
      pins: c => ((HGRECTS[c.params.model] || HGRECTS["83"]).full
        ? [{ id: "A1", x: -20, y: -50, name: "anode 1" }, { id: "A2", x: 20, y: -50, name: "anode 2" }, { id: "K", x: 0, y: 50, name: "filament (cathode)" }]
        : [{ id: "A1", x: 0, y: -50, name: "anode (top cap)" }, { id: "K", x: 0, y: 50, name: "filament (cathode)" }]),
      pinNumbers: c => Object.assign({}, (HGRECTS[c.params.model] || HGRECTS["83"]).pins),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(HGRECTS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = HGRECTS[c.params.model] || HGRECTS["83"];
        return `${c.params.model} (${m.use}): once the mercury vapour strikes (about ${m.vs} V) an anode conducts with an almost constant drop of about 15 V whatever the current, so the supply stays stiff under load where a vacuum rectifier sags; reversed it blocks up to ${m.piv} V peak. ` +
          `${m.vf} V ${m.ihf} A filament: heat it 30 s before the anodes get their voltage (a delay relay or a standby switch), and keep the tube upright. ${m.full ? "Pins: anodes 2 and 3, filament 1 and 4 (UX4)." : "Anode on the top cap, filament pins 1 and 4 (UX4)."} ` +
          `Checks compare its DC current with ${fmtEng(m.idc, "A")}${m.ipk ? `, its peak with ${fmtEng(m.ipk, "A")} a plate` : ""} and its peak inverse voltage with ${m.piv} V. Under Animate the vapour glows blue with each conduction pulse.`;
      },
      build: (c, net, alloc, out) => {
        const m = HGRECTS[c.params.model] || HGRECTS["83"], g = { vm: m.vm, vs: m.vs, r: m.r, iext: m.iext };
        out.push({ id: c.id, kind: "GLOW", nodes: [net("A1"), net("K")], model: g });
        if (m.full) out.push({ id: c.id + "#2", kind: "GLOW", nodes: [net("A2"), net("K")], model: g });
      }
    },
    lamp: {
      // HL (ГОСТ 2.732): an incandescent lamp, its filament's resistance by its current (LAMPS)
      name: "Incandescent lamp", prefix: "HL", group: "Gas-discharge tubes", bbox: [-20, -12, 20, 12],
      defaults: { model: "47" },
      pins: () => [{ id: "1", x: -20, y: 0, name: "1" }, { id: "2", x: 20, y: 0, name: "2" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(LAMPS).map(([k, m]) => [k, m.use]) }],
      info: c => {
        const m = LAMPS[c.params.model] || LAMPS["47"], l = lampLaw(m);
        return `${m.use}: ${fmtEng(l.rh, "Ω")} hot at its rated ${m.v} V, about ${fmtEng(l.r25, "Ω")} cold, so it draws several times its current at switch-on. In between its resistance follows its rms current (R ∝ I^0.857, from the filament's radiation and tungsten's resistance), which is what makes a lamp a soft current limiter: in series with the mains as a dim-bulb tester, in series with a tweeter, or as a pilot light dimmed on a lower heater voltage. It glows from dull red to warm white with its voltage (light about V^3.4); under Animate it follows its current with its filament's heat (about ${Math.round(m.tau * 1000)} ms), so a lamp a slow 555 drives blinks. Base: ${m.base}.`;
      },
      build: (c, net, alloc, out) => {
        const m = LAMPS[c.params.model] || LAMPS["47"], l = lampLaw(m);
        out.push({ id: c.id, kind: "R", nodes: [net("1"), net("2")], r: l.rh, ntc: { r25: l.r25, k: l.k, n: l.n } });
      }
    },
    battery: {
      // GB (ГОСТ 2.710): cells in series behind their internal resistance (BATTERIES, batteryState)
      name: "Battery", prefix: "GB", group: "Sources", bbox: [-14, -30, 14, 30],
      defaults: { model: "PP3", charge: 1 },
      pins: () => [{ id: "+", x: 0, y: -30, name: "+" }, { id: "-", x: 0, y: 30, name: "−" }],
      value: c => { const m = BATTERIES[c.params.model] || BATTERIES.PP3, b = batteryState(m, c.params.charge); return `${b.emf.toFixed(1)}V ${Math.round(c.params.charge * 100)}%`; },
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(BATTERIES).map(([k, m]) => [k, m.use]) },
        { key: "charge", label: "Charge left", kind: "select", options: [[1, "100 % (new)"], [0.75, "75 %"], [0.5, "50 %"], [0.25, "25 %"], [0.1, "10 %"], [0.03, "3 % (nearly flat)"]] }],
      info: c => {
        const m = BATTERIES[c.params.model] || BATTERIES.PP3, b = batteryState(m, c.params.charge);
        return `${m.use}: ${b.emf.toFixed(2)} V open-circuit at ${Math.round(c.params.charge * 100)} % charge, ${fmtEng(b.ri, "Ω")} inside (it grows as the battery runs down), so the voltage sags with the load. About ${Math.round(m.mah)} mAh new at a light load. Lower Charge left to hear a pedal or preamp on a tired battery.`;
      },
      build: (c, net, alloc, out) => {
        const m = BATTERIES[c.params.model] || BATTERIES.PP3, b = batteryState(m, c.params.charge), mid = alloc();
        out.push({ id: c.id, kind: "V", nodes: [mid, net("-")], v: b.emf });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("+"), mid], r: Math.max(b.ri, 1e-3) });
      }
    },
    meter: {
      // PA / PV (ГОСТ 2.710): a panel meter, a moving-coil movement in series (an ammeter) or with its
      // multiplier across (a voltmeter), or a VU meter across a line (meterModel)
      name: "Panel meter", prefix: "PA", prefixFor: c => (c.params.kind === "a" ? "PA" : "PV"), group: "Instruments", bbox: [-30, -20, 30, 14],
      defaults: { kind: "a", fs: "1m", ref: "4" },
      pins: () => [{ id: "+", x: -30, y: 0, name: "+" }, { id: "-", x: 30, y: 0, name: "−" }],
      value: c => (c.params.kind === "vu" ? `VU ${c.params.ref === "0" ? "0" : "+4"} dBu` : c.params.kind === "v" ? `${fmtEng(METER_FS[c.params.fs] || 10, "V")} FS` : `${fmtEng(METER_FS[c.params.fs] || 1e-3, "A")} FS`),
      fields: [{ key: "kind", label: "Kind", kind: "select", wide: true, options: [["a", "Ammeter: moving coil in series"], ["v", "Voltmeter: moving coil with its multiplier (1 mA)"], ["vu", "VU meter across a line (IEC 60268-17)"]] },
        { key: "fs", label: "Full scale", kind: "select", options: c => (c.params.kind === "v" ? ["10V", "30V", "100V", "300V", "500V"] : ["50u", "100u", "200u", "500u", "1m", "10m", "100m", "1"]).map(k => [k, fmtEng(METER_FS[k], c.params.kind === "v" ? "V" : "A")]), when: c => c.params.kind !== "vu" },
        { key: "ref", label: "0 VU at", kind: "select", options: [["4", "+4 dBu (1.228 V, studio)"], ["0", "0 dBu (0.775 V)"]], when: c => c.params.kind === "vu" }],
      info: c => {
        const m = meterModel(c.params);
        if (m.kind === "vu") return `A VU meter: 7.5 kΩ across the line (its 3.9 kΩ and the 3.6 kΩ build-out), reading the rectified average scaled to rms, 0 VU at ${c.params.ref === "0" ? "0 dBu (0.775 V)" : "+4 dBu (1.228 V)"} and +3 VU at full travel; the needle takes 300 ms to reach a step (99 %), with a slight overshoot. Under Animate it swings with the music's level and to a new reading as you turn a knob.`;
        return `A moving-coil panel meter, ${m.kind === "v" ? `${fmtEng(m.fs, "V")} full scale: a 1 mA movement with its multiplier, ${fmtEng(m.r, "Ω")} in all (1 kΩ/V), across what it measures` : `${fmtEng(m.fs, "A")} full scale, its coil ${fmtEng(m.r, "Ω")}, in series with what it measures`}. It reads the average current (on AC the needle sits at the average, as a real one does unless it has a rectifier). Under Animate the needle moves to each new reading with a meter's damping and swings with a slow cycle (a 555 metronome); past full scale it pins, which Checks report.`;
      },
      build: (c, net, alloc, out) => out.push({ id: c.id, kind: "R", nodes: [net("+"), net("-")], r: meterModel(c.params).r })
    },
    nixie: {
      // HG (ГОСТ 2.710): a nixie tube, its anode and the ten digit cathodes (NIXIES)
      name: "Nixie tube", prefix: "HG", group: "Gas-discharge tubes", bbox: [-50, -40, 50, 40],
      defaults: { model: "IN-14" },
      pins: c => { const dp = ((NIXIES[c.params.model] || NIXIES["IN-14"]).dp) || "";
        return [{ id: "A", x: 0, y: -40, name: "anode" }, ...Array.from({ length: 10 }, (_, k) => ({ id: "K" + k, x: -45 + 10 * k, y: 40, name: "cathode " + k })),
          ...(dp.includes("L") ? [{ id: "DL", x: -50, y: 10, name: "decimal point, left" }] : []), ...(dp.includes("R") ? [{ id: "DR", x: 50, y: 10, name: "decimal point, right" }] : [])]; },
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(NIXIES).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = NIXIES[c.params.model] || NIXIES["IN-14"];
        const burn = m.vm + m.r * m.i, ra = v => Math.round((v - burn) / m.i / 1000);
        const dp = m.dp === "LR" ? " Decimal points left and right (DL, DR)." : m.dp === "L" ? " A decimal point left of the digit (DL)." : m.dp === "R" ? " A decimal point right of the digit (DR)." : "";
        return `${c.params.model} (${m.use}): ${m.h} mm digits, ${m.view === "top" ? "read through the top of the bulb" : "read through the side of the bulb"}.${dp} The anode goes to ${Math.max(170, m.vs)} V or more through a resistor (about ${ra(200)} kΩ from 200 V, ${ra(250)} kΩ from 250 V for ${fmtEng(m.i, "A")}); pull one cathode down (a switch, a К155ИД1 / 74141 driver, a high-voltage transistor) and its digit strikes at about ${m.vs} V and burns at about ${Math.round(burn)} V, going out below ${fmtEng(m.iext, "A")}. ` +
          `The digit with the current glows orange on the sheet, settled and under Animate${m.dp ? ", and so does a decimal point" : ""}; with a rotary selector on the cathodes a click under Animate steps the digit. ${m.leads === "pins" ? "It plugs into a socket: wire the socket to the board." : "The tube has flying leads: wire it to the board."} Data: ${m.src}.`;
      },
      build: (c, net, alloc, out) => {
        const m = NIXIES[c.params.model] || NIXIES["IN-14"], g = { vm: m.vm, vs: m.vs, r: m.r, iext: m.iext };
        for (let k = 0; k < 10; k++) out.push({ id: k ? c.id + "#" + k : c.id, kind: "GLOW", nodes: [net("A"), net("K" + k)], model: g });
        // a decimal point: a small cathode of its own, lit like a digit (its resistor, often 100 kΩ or more, sets its smaller current)
        // (a point burns on far less current than a digit: it goes out below 50 µA, not the digit's 0.3 mA)
        for (const d of m.dp || "") if (net("D" + d) !== undefined) out.push({ id: c.id + "#d" + d, kind: "GLOW", nodes: [net("A"), net("D" + d)], model: Object.assign({}, g, { iext: 0.05e-3 }) });
      }
    },
    vfd: {
      // HG (ГОСТ 2.710): a vacuum fluorescent display (VFDS): filament, grids, segment anodes
      name: "VFD (vacuum fluorescent display)", prefix: "HG", group: "Gas-discharge tubes",
      bbox: c => { const hw = vfdGeom(VFDS[c && c.params.model] || VFDS["IV-11"]).hw; return [-hw, -50, hw, 50]; },
      defaults: { model: "IV-11" },
      pins: c => vfdGeom(VFDS[c && c.params.model] || VFDS["IV-11"]).pins,
      pinNumbers: c => Object.assign({}, (VFDS[c.params.model] || VFDS["IV-11"]).pins),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(VFDS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = VFDS[c.params.model] || VFDS["IV-11"], seg = fmtEng(m.iseg, "A");
        return `${c.params.model} (${m.use}): ${m.h} mm digits glowing green. Heat the filament F1–F2 with ${m.vf} V, ${fmtEng(m.if, "A")} (it is the cathode: tie one end, or a centre tap, to the ground of the anode supply). ` +
          (m.mux
            ? `Multiplexed: the segment anodes are shared by all the digits; drive one grid (G1–G${m.digits}, G${m.digits + 1} the service digit) at a time to ${m.va} V with the segments of that digit at ${m.va} V too, the other grids at 0 V or below; each segment then draws about ${seg}, each grid about ${fmtEng(m.ig, "A")}. `
            : `Put the grid G1 and the segment anodes you want lit at ${m.va} V (25–30 V); each lit segment draws about ${seg}, the grid about ${fmtEng(m.ig, "A")}; a segment at 0 V, or the grid at 0 V, stays dark. `) +
          `The segments glow on the sheet, settled and under Animate (a multiplexed display scans its digits under Animate; settled, each digit shows as bright as its share of the time). Its leads are flexible: wire it to the board. Data: ${m.src}.`;
      },
      build: (c, net, alloc, out) => {
        const m = VFDS[c.params.model] || VFDS["IV-11"], t = vfdTriode(m), mid = alloc(), rf = m.vf / m.if / 2;
        out.push({ id: c.id + "#f1", kind: "R", nodes: [net("F1"), mid], r: rf }, { id: c.id + "#f2", kind: "R", nodes: [mid, net("F2")], r: rf });
        for (let k = 0; k < m.digits + (m.svc ? 1 : 0); k++) {
          const g = net("G" + (k + 1)); if (g === undefined) continue;
          out.push({ id: `${c.id}#g${k + 1}`, kind: "VDIODE", nodes: [g, mid], perveance: m.ig / Math.pow(m.va, 1.5), part: "grid" });
          for (const s of vfdSegs(m, k)) { const a = net(s); if (a !== undefined) out.push({ id: `${c.id}#${k + 1}${s}`, kind: "TRIODE", nodes: [a, g, mid], model: t }); }
        }
      }
    },
    opt_cat: {
      name: "Output transformer, single-ended (Hammond 125SE)", prefix: "T", group: "Transformers", bbox: [-40, -34, 40, 34],
      defaults: { model: "125ESE", tap: "GRN" },
      // a new transformer's core: silicon steel with its hysteresis (files from before have none)
      newDefaults: { core: "si" },
      pins: () => [{ id: "P1", x: -40, y: -30, name: "primary BRN (B+)" }, { id: "P2", x: -40, y: 30, name: "primary BLU (anode)" },
        { id: "S1", x: 40, y: -30, name: "secondary tap" }, { id: "S2", x: 40, y: 30, name: "secondary BLK (0)" }],
      value: c => `${c.params.model} ${c.params.tap}`,
      fields: [
        { key: "model", label: "Model", kind: "select", options: () => Object.entries(OUTPUT_TX).map(([k, m]) => [k, `${k} · ${m.w} W, ${m.ma} mA`]), wide: true },
        { key: "tap", label: "Secondary tap", kind: "select", options: Object.entries(SE_TAPS).map(([t, z]) => [t, `${t}: ${z} Ω → 10k, ${z / 2} Ω → 5k`]), wide: true },
        { key: "core", label: "Core material", kind: "select", options: CORE_OPTIONS }
      ],
      info: c => {
        const m = OUTPUT_TX[c.params.model] || OUTPUT_TX["125ESE"], z = SE_TAPS[c.params.tap] || 8;
        return `${m.name}, universal single-ended: ${m.w} W, ${m.ma} mA DC max, 100 Hz–15 kHz. ` +
          `Primary BRN (B+) – BLU (anode) ${m.rp} Ω, ${m.lp} H; secondary BLK – ${c.params.tap} ${(m.rs[c.params.tap] * 1000).toFixed(0)} mΩ. ` +
          `Turns ratio ${Math.sqrt(10000 / z).toFixed(1)}:1, so the primary sees 10 kΩ with ${z} Ω, 5 kΩ with ${z / 2} Ω, 2.5 kΩ with ${z / 4} Ω on the secondary. ` +
          `Leakage ${fmtEng(SE125.llk, "H")} (not on the drawing: 1 dB down at 15 kHz from 5 kΩ) and ${fmtEng(SE125.cw, "F")} across the primary (typical). ` +
          `The core saturates past ${m.w} W at 100 Hz with ${m.ma} mA DC (5 kΩ): below 100 Hz at full power the bass distorts, as on the real part.`;
      },
      build: (c, net, alloc, out) => {
        const m = OUTPUT_TX[c.params.model] || OUTPUT_TX["125ESE"], z = SE_TAPS[c.params.tap] || 8, n = Math.sqrt(10000 / z);
        const a = alloc(), s = alloc();
        out.push({ id: c.id + "#rp", kind: "R", nodes: [net("P1"), a], r: m.rp });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("S1"), s], r: Math.max(m.rs[c.params.tap] || 0.2, 1e-3) });
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp: m.lp, k: 1, primaryTurns: 1, sat: optSat(m.lp, 5000, m.w, 100, m.ma / 1000, c.params.core),
          windings: [{ a: a, b: net("P2"), turns: 1, leak: SE125.llk }, { a: s, b: net("S2"), turns: 1 / n }] });
        out.push({ id: c.id + "#cw", kind: "C", nodes: [net("P1"), net("P2")], c: SE125.cw });
      }
    },
    opt_pp: {
      name: "Output transformer, push-pull / UL", prefix: "T", group: "Transformers", bbox: [-40, -44, 40, 44],
      defaults: { zaa: 8000, zs: 8, lp: 30, llk: 20e-3, cw: 300e-12, tap: 43, dcrp: 120, dcrs: 0.4, pw: 30, flo: 30 },
      // a new transformer's core: silicon steel with its hysteresis (files from before have none)
      newDefaults: { core: "si" },
      pins: () => [
        { id: "P1", x: -40, y: -40, name: "anode 1" }, { id: "U1", x: -40, y: -20, name: "UL tap 1" }, { id: "CT", x: -40, y: 0, name: "centre tap (B+)" },
        { id: "U2", x: -40, y: 20, name: "UL tap 2" }, { id: "P2", x: -40, y: 40, name: "anode 2" }, { id: "S1", x: 40, y: -30 }, { id: "S2", x: 40, y: 30 }],
      value: c => { const m = optModel(c); return (m ? m.id + " " : "") + fmtEng(c.params.zaa, "") + ":" + fmtEng(c.params.zs, "Ω"); },
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true, options: c => optOptions(c, OPT_PP, m => `${fmtEng(m.p.zaa, "Ω")}, ${m.w} W`),
          get: c => (optModel(c) || { id: "custom" }).id,
          apply: (c, v) => optPick(c, v, OPT_PP) },
        { key: "zaa", label: "Plate-to-plate Z", unit: "Ω", kind: "eng" },
        { key: "zs", label: "Secondary impedance", unit: "Ω", kind: "eng" },
        { key: "lp", label: "Primary inductance (plate to plate)", unit: "H", kind: "eng" },
        { key: "llk", label: "Leakage inductance (plate to plate)", unit: "H", kind: "eng" },
        { key: "cw", label: "Winding capacitance (plate to plate)", unit: "F", kind: "eng" },
        { key: "tap", label: "UL tap (% of half)", unit: "%", kind: "number", min: 5, max: 95 },
        { key: "dcrp", label: "DCR per half", unit: "Ω", kind: "eng" },
        { key: "dcrs", label: "Secondary DCR", unit: "Ω", kind: "eng" },
        { key: "pw", label: "Rated power (0: core never saturates)", unit: "W", kind: "eng" },
        { key: "flo", label: "Full power down to", unit: "Hz", kind: "eng" },
        { key: "core", label: "Core material", kind: "select", options: CORE_OPTIONS }
      ],
      info: c => optInfo(c),
      build: (c, net, alloc, out) => {
        const p = c.params, zaa = Math.max(+p.zaa || 1, 1), n = Math.sqrt(zaa / Math.max(+p.zs || 0.01, 0.01)), lp = Math.max(+p.lp || 0, 1e-3);
        const t = Math.min(Math.max(+p.tap || 0, 5), 95) / 100, lk = Math.max(+p.llk || 0, 1e-6 * lp) / 2;   // each half's leakage, shared by its two sections
        const a1 = alloc(), a2 = alloc(), s = alloc();
        out.push({ id: c.id + "#r1", kind: "R", nodes: [net("P1"), a1], r: Math.max(+p.dcrp || 0, 1e-3) });
        out.push({ id: c.id + "#r2", kind: "R", nodes: [net("P2"), a2], r: Math.max(+p.dcrp || 0, 1e-3) });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("S1"), s], r: Math.max(+p.dcrs || 0, 1e-3) });
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp, k: 1, primaryTurns: 1, sat: optSat(lp, zaa, +p.pw, +p.flo, 0, p.core),
          windings: [
            { a: a1, b: net("U1"), turns: 0.5 * (1 - t), leak: lk * (1 - t) }, { a: net("U1"), b: net("CT"), turns: 0.5 * t, leak: lk * t },
            { a: net("CT"), b: net("U2"), turns: 0.5 * t, leak: lk * t }, { a: net("U2"), b: a2, turns: 0.5 * (1 - t), leak: lk * (1 - t) },
            { a: s, b: net("S2"), turns: 1 / n }] });
        if (+p.cw > 0) out.push({ id: c.id + "#cw", kind: "C", nodes: [net("P1"), net("P2")], c: +p.cw });
      }
    },
    ptx: {
      name: "Power transformer with mains (generic)", prefix: "T", group: "Transformers", bbox: [-40, -44, 20, 44],
      defaults: { vrms: 300, freq: 50, rw: 60 },
      pins: () => [{ id: "HT1", x: 20, y: -40 }, { id: "CT", x: 20, y: 0, name: "centre tap" }, { id: "HT2", x: 20, y: 40 }],
      value: c => c.params.vrms + "-0-" + c.params.vrms + "V",
      fields: [
        { key: "vrms", label: "Voltage per half", unit: "Vrms", kind: "number", min: 1 },
        { key: "freq", label: "Mains frequency", kind: "select", options: [["50", "50 Hz"], ["60", "60 Hz"]] },
        { key: "rw", label: "Winding resistance (half)", unit: "Ω", kind: "eng" }
      ],
      build: (c, net, alloc, out) => {
        const p = c.params, vpk = p.vrms * Math.SQRT2, f = parseFloat(p.freq) || 50;
        const n1 = alloc(), n2 = alloc();
        out.push({ id: c.id + "#rw1", kind: "R", nodes: [net("HT1"), n1], r: Math.max(p.rw, 1e-3) });
        out.push({ id: c.id + "#rw2", kind: "R", nodes: [net("HT2"), n2], r: Math.max(p.rw, 1e-3) });
        // DC operating point starts with both ends at peak so reservoir caps begin charged
        out.push({ id: c.id + "#a", kind: "VSRC", nodes: [n1, net("CT")], wave: "sine", freq: f, amp: vpk, dcValue: 0.95 * vpk });
        out.push({ id: c.id + "#b", kind: "VSRC", nodes: [net("CT"), n2], wave: "sine", freq: f, amp: vpk, dcValue: -0.95 * vpk });
      }
    },
    ptx_cat: {
      name: "Power transformer (Hammond 290 / 291 / 300, Antek)", prefix: "T", group: "Transformers",
      bbox: c => (c && powerTx(c.params.model).aux && c.params.bias === "yes" ? [-40, -44, 40, 84] : [-40, -44, 40, 44]),
      defaults: { model: "373BX", tap: "230", bias: "no" },
      // primary on the left (wire an AC mains source to it), HV winding on the right (no CT pin on a
      // single-winding HV); the bias tap B on the HT1 half, or a separate winding X1 X2 below
      pins: c => {
        const m = powerTx(c.params.model).m, on = c.params.bias === "yes";
        const p = [{ id: "P1", x: -40, y: -30, name: "primary" }, { id: "P2", x: -40, y: 30, name: "primary" }, { id: "HT1", x: 40, y: -40 }];
        if (m.ct) p.push({ id: "CT", x: 40, y: 0, name: "centre tap" });
        p.push({ id: "HT2", x: 40, y: 40 });
        if (on && m.bias) p.push({ id: "B", x: 40, y: -20, name: "bias tap" });
        if (on && m.aux) p.push({ id: "X1", x: 40, y: 60, name: "bias winding" }, { id: "X2", x: 40, y: 80, name: "bias winding" });
        return p;
      },
      value: c => `${c.params.model} ${powerTx(c.params.model, c.params.tap).tap}V`,
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true, options: () => Object.entries(POWER_TX).map(([k, m]) => [k, `${k} · ${m.rated}`]),
          // a tap the new model lacks moves to its nearest one
          apply: (c, v) => { c.params.model = v; const m = POWER_TX[v]; if (m && !m.taps.includes(+c.params.tap)) c.params.tap = String(nearestTap(m, +c.params.tap || 120)); if (m && !m.bias && !m.aux) c.params.bias = "no"; } },
        { key: "tap", label: "Primary tap", kind: "select", wide: true, options: c => {
          const m = POWER_TX[c.params.model] || POWER_TX["373BX"], dual = m.series === "300" || (Array.isArray(m.pri) && m.pri[0] === "dual");
          return m.taps.map(t => [String(t), t + " V" + (!dual ? "" : t === 100 && m.series !== "300" ? " (100 V tap of one primary)" : t > 150 ? " (primaries in series)" : " (primaries in parallel)")]);
        } },
        { key: "bias", label: "Bias tap pin", kind: "select", options: c => {
          const m = POWER_TX[c.params.model] || POWER_TX["373BX"];
          if (m.bias) return [["no", "Hidden"], ["yes", `Shown (≈${m.bias.v} V tap)`]];
          if (m.aux) return [["no", "Hidden"], ["yes", `Shown (${m.aux.v} V winding, X1 X2)`]];
          return [["no", "None on this model"]];
        } }
      ],
      info: c => {
        const h = powerTx(c.params.model, c.params.tap), m = h.m, half = m.ct ? "per HV half" : "on the HV winding";
        const extra = m.bias ? `${m.bias.v} V bias tap${m.bias.est ? " (no-load volts estimated)" : ""}` : m.aux ? `separate ${m.aux.v} V${m.aux.ct ? " CT" : ""} ${m.aux.ma} mA bias winding (no-load ${m.aux.nlv} V${m.aux.ct ? ", centre tap not drawn" : ""})` : "no bias tap";
        const mains = m.taps.every(t => t < 150) ? ` It has a ${m.taps.join(" / ")} V primary only: on 230 V mains it needs a step-down transformer.` : "";
        return `${m.name}: ${m.rated} under load, ${extra}, heaters ${m.heaters} (not simulated). ` +
          `${h.tap} V on the primary gives ${h.nlv.toFixed(1)} V ${half} at no load${m.ct ? ` (${(h.nlv * 2).toFixed(1)} V CT)` : " (for a bridge rectifier)"}. ` +
          `DCR ${(h.rHalf).toFixed(1)} Ω ${m.ct ? "per half" : ""}, primary ${h.rPri.toFixed(2)} Ω; magnetizing ${h.lPri.toFixed(1)} H. ${m.note ? m.note[0].toUpperCase() + m.note.slice(1) + ". " : ""}Wire an AC mains source to the primary.${mains}`;
      },
      partNo: c => (POWER_TX[c.params.model] ? c.params.model : ""),
      build: (c, net, alloc, out) => {
        const h = powerTx(c.params.model, c.params.tap), on = c.params.bias === "yes", bias = on && h.bias, aux = on && h.aux;
        const pa = alloc(), h1 = alloc();
        out.push({ id: c.id + "#rp", kind: "R", nodes: [net("P1"), pa], r: Math.max(h.rPri, 1e-3) });
        const windings = [{ a: pa, b: net("P2"), turns: h.tap }];
        // a single HV winding: one winding HT1 -> HT2 (its "half" is the whole)
        const mid = h.ct ? net("CT") : null;
        if (bias) {   // the bias tap sits on the HT1 half, a few tens of volts from the centre tap: HT1 -> B -> CT
          const fb = h.nlvBias / h.nlv, bb = alloc(), rb = h.bias.r !== null && h.bias.r !== undefined ? Math.min(h.bias.r, h.rHalf) : h.rHalf * fb;
          out.push({ id: c.id + "#r1", kind: "R", nodes: [net("HT1"), h1], r: Math.max(h.rHalf - rb, 1e-3) });
          windings.push({ a: h1, b: net("B"), turns: h.nlv - h.nlvBias });
          out.push({ id: c.id + "#rb", kind: "R", nodes: [net("B"), bb], r: Math.max(rb, 1e-3) });
          windings.push({ a: bb, b: mid, turns: h.nlvBias });
        } else {
          out.push({ id: c.id + "#r1", kind: "R", nodes: [net("HT1"), h1], r: Math.max(h.rHalf, 1e-3) });
          windings.push({ a: h1, b: h.ct ? mid : net("HT2"), turns: h.nlv });
        }
        if (h.ct) {
          const h2 = alloc();
          out.push({ id: c.id + "#r2", kind: "R", nodes: [net("HT2"), h2], r: h.rHalf });
          windings.push({ a: mid, b: h2, turns: h.nlv });
        }
        if (aux) {
          const xa = alloc();
          out.push({ id: c.id + "#rx", kind: "R", nodes: [net("X1"), xa], r: Math.max(h.aux.r, 1e-3) });
          windings.push({ a: xa, b: net("X2"), turns: h.aux.nlv });
        }
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp: h.lPri, k: 0.999, primaryTurns: h.tap, windings });
      }
    },
    htx: {
      // a heater (filament) transformer: the primary on the left (wire an AC mains source to it), the
      // low-voltage secondary on the right with its centre tap (a 266 in parallel has none)
      name: "Heater transformer (Hammond 166 / 266)", prefix: "T", group: "Transformers", bbox: [-40, -34, 40, 34],
      defaults: { model: "266L6", tap: "234", wiring: "ser" },
      pins: c => [{ id: "P1", x: -40, y: -30, name: "primary" }, { id: "P2", x: -40, y: 30, name: "primary" }, { id: "S1", x: 40, y: -30, name: "secondary" },
        ...(heaterTx(c.params.model, c.params.tap, c.params.wiring).ct ? [{ id: "CT", x: 40, y: 0, name: "centre tap" }] : []), { id: "S2", x: 40, y: 30, name: "secondary" }],
      value: c => { const h = heaterTx(c.params.model, c.params.tap, c.params.wiring); return `${h.id} ${h.vs}V${h.ct ? " CT" : ""} ${h.ia}A`; },
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true, options: () => Object.entries(HEATER_TX).map(([k, [vp, vs, ia]]) => [k, `${k} · ${vs} V CT ${ia} A · ${k.startsWith("266") ? "117/234 V primary" : vp + " V primary"}`]) },
        { key: "tap", label: "Primary", kind: "select", wide: true, options: c => (String(c.params.model).startsWith("266") ? [["234", "234 V (primaries in series)"], ["117", "117 V (primaries in parallel)"]] : [[String((HEATER_TX[c.params.model] || [115])[0]), (HEATER_TX[c.params.model] || [115])[0] + " V (one primary)"]]) },
        { key: "wiring", label: "Secondaries", kind: "select", wide: true, options: c => (String(c.params.model).startsWith("266") ? [["ser", "In series: full voltage, centre tap"], ["par", "In parallel: half the voltage, twice the current"]] : [["ser", "One winding, centre-tapped"]]) }
      ],
      info: c => {
        const h = heaterTx(c.params.model, c.params.tap, c.params.wiring);
        return `Hammond ${h.id}: ${h.vs} V${h.ct ? " C.T." : ""} at ${h.ia} A (${h.va} VA) from a ${h.vp} V primary${h.dual ? "" : `, 60 Hz${h.id === "166M6" || h.id === "166M12" ? " (50/60 Hz)" : ""}: on 230 V mains it needs the 266 series or a step-down`}. ` +
          `No load ${h.nlv.toFixed(2)} V (${Math.round(h.reg * 100)} % regulation)${h.measured ? ", from Hammond's drawing" : ", estimated: Hammond gives no-load volts only on some drawings, so this is fitted to theirs by size"}. ` +
          `Winding resistance ${fmtEng(h.rs, "Ω")} secondary, ${fmtEng(h.rp, "Ω")} primary; magnetizing ${fmtEng(h.lp, "H")}. Chassis mount, flying leads. ` +
          "The centre tap (or a hum-balance pot) goes to ground or to an elevation voltage; a DC heater supply rectifies it.";
      },
      partNo: c => (HEATER_TX[c.params.model] ? c.params.model : ""),
      build: (c, net, alloc, out) => {
        const h = heaterTx(c.params.model, c.params.tap, c.params.wiring), pa = alloc(), a = alloc(), b = alloc();
        out.push({ id: c.id + "#rp", kind: "R", nodes: [net("P1"), pa], r: Math.max(h.rp, 1e-3) });
        out.push({ id: c.id + "#r1", kind: "R", nodes: [net("S1"), a], r: Math.max(h.rs / 2, 1e-4) });
        out.push({ id: c.id + "#r2", kind: "R", nodes: [b, net("S2")], r: Math.max(h.rs / 2, 1e-4) });
        const sec = h.ct ? [{ a, b: net("CT"), turns: h.open / 2 }, { a: net("CT"), b, turns: h.open / 2 }] : [{ a, b, turns: h.open }];
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp: h.lp, k: 0.999, primaryTurns: h.vp, windings: [{ a: pa, b: net("P2"), turns: h.vp }, ...sec] });
      }
    },
    sovtx: {
      // a Soviet unified mains transformer (ТН, ТАН, ТПП): the primary on the left, as wired for 220 V
      // mains; every secondary down the right with the part's own terminal numbers
      name: "Soviet mains transformer (ТН / ТАН / ТПП)", prefix: "T", group: "Transformers",
      bbox: c => { const g = sovTxGeom(sovTx(c ? c.params.model : "TN46")); return [-40, Math.min(-34, g.top - 4), 40, Math.max(34, g.bottom + 4)]; },
      defaults: { model: "TN46" },
      pins: c => [{ id: "P1", x: -40, y: -30, name: "primary" }, { id: "P2", x: -40, y: 30, name: "primary" },
        ...sovTxGeom(sovTx(c.params.model)).pins.map(p => ({ id: p.id, x: 40, y: p.y, name: `terminal ${p.id} (${p.w.pins.join("-")}, ${p.w.v.join(" / ")} V)` }))],
      value: c => sovTx(c.params.model).name.replace(/-127\/220-50$/, ""),
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true, options: () => Object.entries(SOV_TX).flatMap(([fam, tab]) => Object.keys(tab).map(k => {
          const m = sovTx(k), v = [...new Set(m.windings.map(w => w.v.join("/")))];
          return [k, `${m.name.replace(/-127\/220-50$/, "")} · ${m.va} W · ${v.join(", ")} V`];
        })) }
      ],
      info: c => {
        const m = sovTx(c.params.model), list = m.windings.map(w => `${w.pins.join("-")} ${w.v.join(" / ")} V ${w.i} A`).join(", ");
        return `${m.name}, ${m.va} W, primary wired for 220 V (the 127 V connection is not modelled): ${list}. Voltages are at the rated load of every winding. ` +
          `The catalogue gives no resistances or no-load voltages: ${Math.round(m.reg * 100)} % regulation is estimated by size (as the Hammond heater transformers), ` +
          `winding resistances follow from it (primary ${fmtEng(m.rp, "Ω")}), magnetizing ${fmtEng(m.lp, "H")} (estimated). Chassis mount, solder tags. Wire an AC mains source to the primary.` +
          (m.fam === "TAN" ? " The 6.3 V windings' taps (20, 23) are not drawn." : "");
      },
      partNo: c => sovTx(c.params.model).name,
      build: (c, net, alloc, out) => {
        const m = sovTx(c.params.model), pa = alloc();
        out.push({ id: c.id + "#rp", kind: "R", nodes: [net("P1"), pa], r: Math.max(m.rp, 1e-3) });
        const windings = [{ a: pa, b: net("P2"), turns: m.vp }];
        m.windings.forEach((w, k) => {
          const vt = w.v[w.v.length - 1], a = alloc(), b = alloc();
          if (w.pins.length === 2) {
            out.push({ id: c.id + "#r" + k + "a", kind: "R", nodes: [net(w.pins[0]), a], r: Math.max(w.r / 2, 1e-4) });
            out.push({ id: c.id + "#r" + k + "b", kind: "R", nodes: [b, net(w.pins[1])], r: Math.max(w.r / 2, 1e-4) });
            windings.push({ a, b, turns: w.open[0] });
          } else {   // tapped: first terminal to the tap carries v[0], the tap to the last the rest
            out.push({ id: c.id + "#r" + k + "a", kind: "R", nodes: [net(w.pins[0]), a], r: Math.max(w.r * w.v[0] / vt, 1e-4) });
            out.push({ id: c.id + "#r" + k + "b", kind: "R", nodes: [b, net(w.pins[2])], r: Math.max(w.r * (vt - w.v[0]) / vt, 1e-4) });
            windings.push({ a, b: net(w.pins[1]), turns: w.open[0] }, { a: net(w.pins[1]), b, turns: w.open[1] - w.open[0] });
          }
        });
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp: m.lp, k: 0.999, primaryTurns: m.vp, windings });
      }
    },
    mains: {
      name: "AC mains", prefix: "G", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: { vrms: 230, freq: "50", rs: 0.5 },
      pins: () => [{ id: "L", x: 0, y: -30, name: "line" }, { id: "N", x: 0, y: 30, name: "neutral" }],
      value: c => c.params.vrms + "V " + c.params.freq + "Hz",
      fields: [
        { key: "vrms", label: "Voltage", unit: "Vrms", kind: "number", min: 1, max: 480 },
        { key: "freq", label: "Frequency", kind: "select", options: [["50", "50 Hz"], ["60", "60 Hz"]] },
        { key: "rs", label: "Source resistance", unit: "Ω", kind: "eng" }
      ],
      info: () => "Feeds a power transformer's primary. The neutral is earthed, as in TN mains (bonded to ground inside the part), so the primary circuit needs no ground symbol.",
      build: (c, net, alloc, out) => {
        const p = c.params, mid = alloc();
        // starts at the voltage peak (cosine): a transformer then draws no inrush and settles at once
        out.push({ id: c.id, kind: "VSRC", nodes: [mid, net("N")], wave: "sine", freq: parseFloat(p.freq) || 50, amp: p.vrms * Math.SQRT2, phase: 90, acMains: true });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("L"), mid], r: Math.max(p.rs, 1e-3) });
        // neutral solidly earthed: a primary tied to ground only weakly leaves its common-mode
        // voltage ill-conditioned, and Newton then wobbles at round-off level
        out.push({ id: c.id + "#earth", kind: "R", nodes: [net("N"), 0], r: 1 });
      }
    },
    tube: {
      // letter code VL (electrovacuum device, ГОСТ 2.710), rectifier tubes included
      name: "Vacuum tube", prefix: "VL", group: "Tubes", bbox: [-50, -50, 50, 50],
      defaults: { tube: "12AX7", connection: "triode" },
      pins: c => {
        const t = tubeByName(c.params.tube), kind = tubeKind(t);
        if (kind === "rectifier") return halfWave(t) ? [{ id: "A1", x: 0, y: -50, name: "anode" }, { id: "K", x: 0, y: 50, name: "cathode" }]
          : [{ id: "A1", x: -20, y: -50, name: "anode 1" }, { id: "A2", x: 20, y: -50, name: "anode 2" }, { id: "K", x: 0, y: 50, name: "cathode" }];
        if ((c.params.connection || kind) === "pentode") return [{ id: "A", x: 0, y: -50, name: "anode" }, { id: "G1", x: -50, y: 0, name: "control grid" }, { id: "G2", x: 50, y: -10, name: "screen grid" }, { id: "K", x: 0, y: 50, name: "cathode" }];
        return [{ id: "A", x: 0, y: -50, name: "anode" }, { id: "G", x: -50, y: 0, name: "grid" }, { id: "K", x: 0, y: 50, name: "cathode" }];
      },
      // Pin numbers per symbol terminal, from the tube's pinout: { A, G, G1, G2, K, A1, A2, H }.
      // A dual tube's section comes from the designation suffix (VL1.2 → section 2).
      pinNumbers: c => {
        const t = tubeByName(c.params.tube);
        if (!t || !t.pinout || !t.pinout.length) return {};
        const kind = tubeKind(t), po = t.pinout, has = s => po.some(p => p.sym === s);
        const sec = (/\.(\d+)$/.exec(c.label || "") || [])[1] === "2" ? 2 : 1, q = sec === 2 ? "\"" : "'";
        const tp = has("AT") ? (/-P$/.test(t.commonName) ? "P" : "T") : null;
        const twin = kind !== "rectifier" && !tp && has("A1") && has("A2");
        const pick = cands => { for (const s of cands) { const n = po.filter(p => p.sym === s).map(p => p.pin); if (n.length) return n; } return []; };
        const filament = po.filter(p => p.isHeater && /^(F|K_H)/.test(p.sym)).map(p => p.pin);
        const heater = po.filter(p => p.isHeater).map(p => p.pin);
        const cap = /top cap/.test(t.socket) ? ["cap"] : [];
        const out = {};
        let k = pick(tp ? ["K" + tp] : twin || twinDiode(t) ? ["K" + sec, "K", "K_H"] : ["K", "K_H"]);
        if (!k.length) k = filament.length ? filament : heater;
        if (kind === "rectifier") {
          out.A1 = pick(twinDiode(t) ? ["A" + sec] : ["A1", "A"]); if (!out.A1.length) out.A1 = cap;
          if (!halfWave(t)) out.A2 = pick(["A2"]);
        } else {
          out.A = pick(tp ? ["A" + tp] : twin ? ["A" + sec] : ["A"]); if (!out.A.length) out.A = cap;
          out.G = pick(tp === "T" ? ["GT"] : twin ? ["G" + sec, "G1" + q] : ["G", "G1"]);
          out.G1 = pick(["G1" + q, "G1"]);
          out.G2 = pick(["G2" + q, "G2"]);
          // the symbol ties the suppressor grid (beam plates) to the cathode, and a triode-connected
          // pentode's screen to its anode: their pins join those nets on the board
          if (tp !== "T") k = k.concat(pick(["G3"]));
          if (kind === "pentode" && (c.params.connection || kind) === "triode") out.A = out.A.concat(out.G2);
        }
        out.K = k;
        if (heater.some(p => !k.includes(p))) out.H = heater;
        for (const key in out) out[key] = out[key].join(",");
        return out;
      },
      value: c => c.params.tube + (tubeKind(tubeByName(c.params.tube)) === "pentode" && c.params.connection === "triode" ? " (triode)" : ""),
      fields: [
        { key: "tube", label: "Tube type", kind: "tube" },
        // the real socket (tube-db.js TUBE_SOCKETS): its footprint and 3D model on the board, its number on the BOM
        { key: "sock", label: "Tube socket", kind: "select", wide: true, shared: true, options: c => socketOptions(root.tubeSocketBase ? root.tubeSocketBase(tubeByName(c.params.tube)) : null),
          when: c => !!(root.tubeSocketBase && root.tubeSocketBase(tubeByName(c.params.tube))) },
        { key: "connection", label: "Model", kind: "select", options: [["pentode", "Pentode / beam (A G1 G2 K)"], ["triode", "Triode-connected (A G K)"]], when: c => tubeKind(tubeByName(c.params.tube)) === "pentode" },
        // its hardware, for the BOM and the board's 3D: a shield over a small valve, a retainer
        // holding a big one in its socket, the top cap's connector (tubeHardware)
        { key: "shield", label: "Tube shield", kind: "select", shared: true, options: c => [["", "None"], ["yes", `Shield, ${tubeHardware(tubeByName(c.params.tube)).shield || ""} (skirted socket)`]],
          when: c => !!tubeHardware(tubeByName(c.params.tube)).shield },
        { key: "retainer", label: "Retainer", kind: "select", shared: true, options: [["", "None"], ["spring", "Spring retainer (on the chassis)"], ["clamp", "Clamp ring (round the base)"]],
          when: c => !!tubeHardware(tubeByName(c.params.tube)).retainer },
        { key: "capc", label: "Top cap", kind: "select", shared: true, options: c => [["", `Connector, ${tubeHardware(tubeByName(c.params.tube)).cap} cap`], ["no", "No connector (lead soldered to the cap)"]],
          when: c => !!tubeHardware(tubeByName(c.params.tube)).cap },
        // the heater's DC potential, for the heater-to-cathode check: 0 V for a grounded heater or
        // centre tap, more for a heater raised to protect cathode followers and stacked stages
        { key: "heaterV", label: "Heater DC potential", unit: "V", kind: "number", min: -1000, max: 1000, dflt: 0,
          when: c => { const t = tubeByName(c.params.tube); return !!t && !t.directlyHeated && !!t.limits && !!(t.limits.vhk || t.limits.vhkNeg); } },
        // the cathode's warm-up time constant in the power-on run: 0 for the one from its heater
        { key: "warmTau", label: "Warm-up time constant", unit: "s", kind: "number", min: 0, max: 60, dflt: 0 }
      ],
      build: (c, net, alloc, out) => {
        const t = tubeByName(c.params.tube);
        if (!t) return;
        const kind = tubeKind(t), w = tubeWarmup(t, c), heat = { tau: w.tau, emit: w.emit };   // the power-on transient's cathode warm-up
        if (kind === "rectifier") {
          const P = (root.TubeSimEngine.RECTIFIER_PERVEANCE[t.commonName]) || 1e-3;
          out.push({ id: c.id, part: "a1", kind: "VDIODE", nodes: [net("A1"), net("K")], perveance: P, heat });
          const C = t.caps && t.caps.rectifier;
          if (C) out.push({ id: c.id + "#cak1", kind: "C", nodes: [net("A1"), net("K")], c: C.cak });
          if (halfWave(t)) return;
          out.push({ id: c.id, part: "a2", kind: "VDIODE", nodes: [net("A2"), net("K")], perveance: P, heat });
          if (C) out.push({ id: c.id + "#cak2", kind: "C", nodes: [net("A2"), net("K")], c: C.cak });
        } else if ((c.params.connection || kind) === "pentode" && t.koren.Pentode) {
          out.push({ id: c.id, kind: "PENTODE", nodes: [net("A"), net("G1"), net("G2"), net("K")], model: t.koren.Pentode, heat });
          // interelectrode capacitances (tube-db.js TUBE_CAPS): input to the cathode, output from it
          const C = t.caps && t.caps.pentode;
          if (C) out.push({ id: c.id + "#cin", kind: "C", nodes: [net("G1"), net("K")], c: C.cin }, { id: c.id + "#cga", kind: "C", nodes: [net("G1"), net("A")], c: C.cga }, { id: c.id + "#cout", kind: "C", nodes: [net("A"), net("K")], c: C.cout });
        } else {
          out.push({ id: c.id, kind: "TRIODE", nodes: [net("A"), net("G"), net("K")], model: t.koren.Triode || t.koren.Pentode, heat });
          const C = t.caps && t.caps.triode;
          if (C) out.push({ id: c.id + "#cgk", kind: "C", nodes: [net("G"), net("K")], c: C.cgk }, { id: c.id + "#cga", kind: "C", nodes: [net("G"), net("A")], c: C.cga }, { id: c.id + "#cak", kind: "C", nodes: [net("A"), net("K")], c: C.cak });
        }
      }
    },
    diode: {
      name: "Silicon diode", prefix: "VD", group: "Semiconductors", bbox: [-20, -9, 20, 9],
      defaults: { model: "1N4007" },
      pins: () => [{ id: "A", x: -20, y: 0, name: "anode" }, { id: "K", x: 20, y: 0, name: "cathode" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", options: () => Object.entries(DIODES).map(([k, d]) => [k, `${k} · ${d.use}`, DIODE_GROUPS[d.kind] || "Diodes"]), wide: true }],
      info: c => {
        const d = DIODES[c.params.model] || DIODES["1N4007"];
        const rec = d.tt ? `stored charge ${fmtEng(d.tt, "s")} × I (reverse recovery${d.trr ? ` ${fmtEng(d.trr, "s")}` : ""})` : "no stored charge (no reverse recovery)";
        return `${c.params.model}: ${d.use}, ${d.pkg}. VRRM ${d.v} V, ${d.i} A average. Modelled: the forward curve (Is ${d.is}, n ${d.n}, Rs ${d.rs} Ω), ${rec}, ${fmtEng(d.cj, "F")} junction capacitance. Reverse breakdown is not simulated: Checks compares the peak reverse voltage with VRRM.`;
      },
      build: (c, net, alloc, out) => {
        const m = DIODES[c.params.model] || DIODES["1N4007"], mid = alloc();
        out.push({ id: c.id, kind: "D", nodes: [net("A"), mid], is: m.is, n: m.n, tt: m.tt || 0, cj: m.cj || 0 });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [mid, net("K")], r: m.rs });
        // the junction capacitance (exported inside the SPICE diode model as CJO, so internal there)
        if (m.cj) out.push({ id: c.id + "#cj", kind: "C", nodes: [net("A"), net("K")], c: m.cj, internal: true });
      }
    },
    bridge: {
      name: "Bridge rectifier", prefix: "VD", group: "Semiconductors", bbox: [-30, -30, 30, 30],
      defaults: { model: "DF10M" },
      pins: () => [{ id: "AC1", x: 0, y: -30, name: "AC input 1" }, { id: "+", x: 30, y: 0, name: "+ output" }, { id: "AC2", x: 0, y: 30, name: "AC input 2" }, { id: "-", x: -30, y: 0, name: "− output" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", options: () => Object.entries(BRIDGES).map(([k, b]) => [k, `${k} · ${b.use}`]), wide: true }],
      info: c => { const b = BRIDGES[c.params.model] || BRIDGES.DF10M; return `${c.params.model}: ${b.use}. Four diodes, each VRRM ${b.v} V; ${b.i} A average out of the bridge. Each diode modelled like a silicon rectifier (stored charge ${fmtEng(b.tt, "s")} × I). Checks compares the peak voltage across the bridge with VRRM.`; },
      // the four diodes: AC1 → +, AC2 → +, − → AC1, − → AC2
      build: (c, net, alloc, out) => {
        const b = BRIDGES[c.params.model] || BRIDGES.DF10M;
        [["AC1", "+"], ["AC2", "+"], ["-", "AC1"], ["-", "AC2"]].forEach(([a, k], i) => {
          const mid = alloc();
          out.push({ id: `${c.id}#d${i + 1}`, kind: "D", nodes: [net(a), mid], is: b.is, n: b.n, tt: b.tt });
          out.push({ id: `${c.id}#r${i + 1}`, kind: "R", nodes: [mid, net(k)], r: b.rs });
        });
      }
    },
    zener: {
      name: "Zener diode", prefix: "VD", group: "Semiconductors", bbox: [-20, -10, 20, 10],
      defaults: { model: "1N4742A" },
      pins: () => [{ id: "A", x: -20, y: 0, name: "anode" }, { id: "K", x: 20, y: 0, name: "cathode" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(ZENERS).map(([k, z]) => [k, z.tvs ? `${k} · TVS ${z.vwm} V stand-off, ${z.ppk} W peak` : `${k} · ${z.bv} V ${z.p} W`, z.tvs ? "TVS (transient suppressors)" : `Zener diodes ${z.p} W`]), wide: true }],
      info: c => { const z = ZENERS[c.params.model] || ZENERS["1N4742A"]; if (z.tvs) return `${c.params.model} (Vishay): a transient voltage suppressor. It stands off ${z.vwm} V (leaking only µA below that), breaks down at ${z.bv} V (${fmtEng(z.izt, "A")}) and clamps a ${z.ppk} W 10/1000 µs surge: ${z.vc} V at ${z.ipp} A. Steady power ${z.p} W. Modelled: the breakdown and the clamp's slope (${fmtEng(z.zzt, "Ω")}), forward a silicon diode. Put it across the rail it protects, cathode to +; the surge's energy is not tracked, only its voltage and current.`; return `${c.params.model}: ${z.bv} V at ${z.izt * 1000} mA, ${z.zzt} Ω dynamic resistance, ${z.p} W. Conducts forward like a silicon diode; reverse current flows above the zener voltage.`; },
      // forward junction A -> K; breakdown path K -> rz -> junction -> offset -> A, which together
      // drop bv at izt with zzt dynamic resistance
      build: (c, net, alloc, out) => {
        const z = ZENERS[c.params.model] || ZENERS["1N4742A"], a = net("A"), k = net("K"), m1 = alloc(), m2 = alloc();
        const isb = 1e-14, vj = 0.025852 * Math.log(z.izt / isb), rz = z.tvs ? z.zzt : Math.max(z.zzt - 0.025852 / z.izt, 0.1);
        out.push({ id: c.id, kind: "D", nodes: [a, k], is: 2.5e-9, n: 1.75 });
        out.push({ id: c.id + "#zz", kind: "R", nodes: [k, m1], r: rz });
        out.push({ id: c.id + "#bd", kind: "D", nodes: [m1, m2], is: isb, n: 1 });
        out.push({ id: c.id + "#bv", kind: "V", nodes: [m2, a], v: z.bv - vj - z.izt * rz });
      }
    },
    // a current-regulator diode: holds its current from the knee voltage up to its rating
    crd: {
      name: "Current-regulator diode", prefix: "VD", group: "Semiconductors", bbox: [-20, -10, 20, 10],
      defaults: { model: "J505" },
      pins: () => [{ id: "A", x: -20, y: 0, name: "anode" }, { id: "K", x: 20, y: 0, name: "cathode" }],
      // the band (pad 1) on the cathode
      pinNumbers: () => ({ K: "1", A: "2" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(CRDS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = CRDS[c.params.model] || CRDS.J505; return `${c.params.model} (${m.maker}), ${m.pkg}: passes ${fmtEng(m.i, "A")} (at ${m.vt} V) from anode to cathode whatever the voltage, from its knee (${m.vk} V for 80 % of the current) up to ${m.pov} V; ${fmtEng(m.zd, "Ω")} dynamic impedance, ${m.p} W. Modelled as the JFET inside it (gate tied to source), so it rounds off below the knee and conducts like a diode reversed (about 0.8 V). The current drifts with temperature (a few tenths of a % per °C).`; },
      build: (c, net, alloc, out) => {
        const m = CRDS[c.params.model] || CRDS.J505, j = crdModel(m), a = net("A"), k = net("K");
        out.push({ id: c.id, kind: "MOS", nodes: [a, k, k], model: { pol: 1, vto: j.vto, kp: 2 * j.beta, lambda: j.lambda, jf: { beta: j.beta, is: 1e-14 } } });
        out.push({ id: c.id + "#gd", kind: "D", nodes: [k, a], is: 1e-14, n: 1, internal: true }, { id: c.id + "#c", kind: "C", nodes: [a, k], c: m.cj });
      }
    },
    // a three-terminal current source IC: Iset = vref / Rset (Rset from R to V−) flows into V+ and out of V−
    ccsic: {
      name: "Current source IC (LM334)", prefix: "DA", group: "Integrated circuits", bbox: [-30, -30, 14, 30],
      defaults: { model: "LM334" },
      pins: () => [{ id: "P", x: 0, y: -30, name: "V+" }, { id: "R", x: -30, y: 10, name: "R (set resistor to V−)" }, { id: "M", x: 0, y: 30, name: "V−" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(CCS_ICS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true },
        { key: "temp", label: "Temperature", unit: "°C", kind: "number", min: 0, max: 70, dflt: 25 }],
      info: c => { const m = CCS_ICS[c.params.model] || CCS_ICS.LM334, t = isFinite(c.params.temp) ? +c.params.temp : 25; return `${c.params.model} (TI), ${m.pkg}: a current source between V+ and V−. A resistor from R to V− sets it: I = ${(m.vref * 1000 * (1 + m.tc * (t - 25))).toFixed(1)} mV / Rset at ${t} °C (68 Ω for 1 mA, 680 Ω for 100 µA), up to ${fmtEng(m.imax, "A")}. It needs ${m.vmin} V across it and stands ${m.vmax} V. The current rises ${(m.tc * 100).toFixed(2)} %/°C (proportional to absolute temperature): set Temperature for a warm chassis. Modelled: the sense voltage, the compliance, ${((m.vref * 1e-4) * 1e3).toFixed(4)} mV/V line regulation. Not modelled: reverse polarity (it blocks up to 20 V).`; },
      build: (c, net, alloc, out) => {
        const m = CCS_ICS[c.params.model] || CCS_ICS.LM334, t = isFinite(c.params.temp) ? +c.params.temp : 25, v = m.vref * (1 + m.tc * (t - 25));
        out.push({ id: c.id, kind: "REG", nodes: [net("P"), net("R"), net("M")], model: { adj: 1, pol: 1, vref: v, line: v * 2e-4, iadj: 0, iq: 0, g: 20, ilim: m.imax * 1.5, vdo: 0.8, vsat: 0.1, rdiv: 1e9 } });
      }
    },
    // a charge-pump voltage inverter, averaged over its switching: OUT is −(V+ − GND) behind the
    // output resistance, and V+ supplies the load's current (as the pump does, cycle by cycle) and
    // its own. The pump capacitor between CAP+ and CAP− carries no current in this model.
    chargepump: {
      name: "Charge-pump inverter", prefix: "DA", group: "Integrated circuits", bbox: [-40, -30, 40, 30],
      defaults: { model: "ICL7660" },
      pins: () => [{ id: "V+", x: -40, y: 0, name: "V+ (pin 8)" }, { id: "OUT", x: 40, y: 0, name: "VOUT, −V (pin 5)" }, { id: "GND", x: 0, y: 30, name: "GND (pin 3)" },
        { id: "CP", x: -15, y: -30, name: "CAP+ (pin 2)" }, { id: "CM", x: 15, y: -30, name: "CAP− (pin 4)" }],
      pinNumbers: () => ({ "V+": "8", OUT: "5", GND: "3", CP: "2", CM: "4" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(CHARGE_PUMPS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = CHARGE_PUMPS[c.params.model] || CHARGE_PUMPS.ICL7660; return `${c.params.model} (${m.maker}), DIP-8: a switched-capacitor inverter, ${fmtEng(m.fosc, "Hz")} oscillator. It makes −V from a ${m.vmin}–${m.vmax} V supply: ${fmtEng(m.cap, "F")} from CAP+ (pin 2) to CAP− (pin 4), ${fmtEng(m.cap, "F")} from VOUT (pin 5) to GND (pin 3), the electrolytics' + to GND and CAP+. It behaves as −V+ behind ${m.rout} Ω (the datasheet's output resistance with those capacitors), so it drops ${fmtEng(m.rout * m.imax, "V", 2)} at its ${fmtEng(m.imax, "A")} maximum; its own current ${fmtEng(m.iq, "A")}. Pins 1, 6 (LV) and 7 (OSC) stay open above 3.5 V. Modelled: the averaged output and the supply current; not modelled: the ripple at the switching frequency, the doubler connection, smaller capacitors (they raise the output resistance by about 1/(f·C)).`; },
      build: (c, net, alloc, out) => {
        const m = CHARGE_PUMPS[c.params.model] || CHARGE_PUMPS.ICL7660, mid = alloc(), g = net("GND");
        out.push({ id: c.id, kind: "E", nodes: [mid, g, g, net("V+")], gain: 1 });
        out.push({ id: c.id + "#ro", kind: "R", nodes: [mid, net("OUT")], r: m.rout });
        // the load's current, drawn from V+ to GND; the chip's own current a resistor at 5 V
        out.push({ id: c.id + "#in", kind: "G", nodes: [net("V+"), g, net("OUT"), mid], gm: 1 / m.rout });
        out.push({ id: c.id + "#iq", kind: "R", nodes: [net("V+"), g], r: 5 / m.iq });
        out.push({ id: c.id + "#cp", kind: "R", nodes: [net("CP"), g], r: 1e7 }, { id: c.id + "#cm", kind: "R", nodes: [net("CM"), g], r: 1e7 }, { id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9 });
      }
    },
    // LM13700: one of its two OTAs (DA1.1, DA1.2 share the DIP-16), its linearizing diodes and its
    // Darlington buffer. The output current IABC·tanh(Vd / 2VT) (gm = IABC / 2VT), cut off as the
    // output nears a rail; IABC flows into its pin down two diodes to V−
    ota: {
      name: "OTA (LM13700)", prefix: "DA", group: "Integrated circuits", bbox: [-50, -50, 50, 50],
      defaults: { model: "LM13700" },
      pins: () => [{ id: "+", x: -50, y: -20, name: "non-inverting input", t: "+" }, { id: "-", x: -50, y: 20, name: "inverting input", t: "−" },
        { id: "DB", x: -50, y: 0, name: "diode bias", t: "D" }, { id: "IABC", x: -20, y: -50, name: "amplifier bias input (IABC)", t: "I" },
        { id: "OUT", x: 50, y: 0, name: "output (current)" }, { id: "BIN", x: 0, y: 50, name: "buffer input", t: "B" }, { id: "BOUT", x: 20, y: 50, name: "buffer output", t: "E" },
        { id: "V+", x: 0, y: -50, name: "V+ (pin 11)", t: "+" }, { id: "V-", x: -20, y: 50, name: "V− (pin 6)", t: "−" }],
      pinNumbers: c => (/\.2$/.test(c.label || "") ? { IABC: "16", DB: "15", "+": "14", "-": "13", OUT: "12", BIN: "10", BOUT: "9", "V+": "11", "V-": "6" }
        : { IABC: "1", DB: "2", "+": "3", "-": "4", OUT: "5", BIN: "7", BOUT: "8", "V+": "11", "V-": "6" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(OTAS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const u = /\.2$/.test(c.label || "") ? 2 : 1; return `LM13700 (TI), DIP-16: an operational transconductance amplifier, its output a current IABC × tanh(Vd / 2VT), so gm = 19.2 × IABC (9.6 mS at 500 µA), set by the current into IABC (a resistor from V+, up to 2 mA; the pin sits about 1.2 V above V−). Keep the inputs within ±30 mV, or a few hundred mV with the linearizing diodes: feed DB a current (a resistor from V+) and the inputs through resistors with a few hundred ohms to ground. OUT is a current: load it with a resistor, or a capacitor for a filter; it swings to within 0.8 V of V+ and 0.6 V of V−. The Darlington buffer (BIN, BOUT; collector at V+) follows OUT about 1.4 V down; give BOUT a resistor to V−. Amplifier ${u} of 2: pins ${u === 2 ? "16, 15, 14, 13, 12, 10, 9" : "1, 2, 3, 4, 5, 7, 8"} (IABC, DB, +, −, OUT, BIN, BOUT); name them DA1.1 and DA1.2 to share a package. Not modelled: offset, the input resistance's change with IABC.`; },
      build: (c, net, alloc, out) => {
        const m = OTAS.LM13700, a = alloc(), b = alloc(), vp = net("V+"), vn = net("V-"), o = net("OUT"), VT = 0.025852;
        // IABC: sensed in a 0 V source, then two diodes to V− (1.2 V at 500 µA)
        out.push({ id: c.id + "#iabc", kind: "V", nodes: [net("IABC"), a], v: 0 });
        out.push({ id: c.id + "#q1", kind: "D", nodes: [a, b], is: 4e-14, n: 1 }, { id: c.id + "#q2", kind: "D", nodes: [b, vn], is: 4e-14, n: 1 });
        // the linearizing diodes, anodes at DB
        out.push({ id: c.id + "#d1", kind: "D", nodes: [net("DB"), net("+")], is: 1e-14, n: 1 }, { id: c.id + "#d2", kind: "D", nodes: [net("DB"), net("-")], is: 1e-14, n: 1 });
        // nodes of the expressions: 0 +, 1 −, 2 OUT, 3 V+, 4 V−
        const N = [net("+"), net("-"), o, vp, vn], ia = BX.q(BX.gt(BX.i(0), BX.n(0)), BX.i(0), BX.n(0)), t = BX.tanh(BX.mul(BX.n(1 / (2 * VT)), BX.v(0, 1)));
        const src = BX.mul(ia, BX.q(BX.gt(t, BX.n(0)), t, BX.n(0)), BX.sig(BX.mul(BX.n(20), BX.sub(BX.sub(BX.v(3, 2), BX.n(m.dhi)), BX.n(0)))));
        const snk = BX.mul(ia, BX.q(BX.gt(t, BX.n(0)), BX.n(0), BX.mul(BX.n(-1), t)), BX.sig(BX.mul(BX.n(20), BX.sub(BX.v(2, 4), BX.n(m.dlo)))));
        const ctl = [c.id + "#iabc"], B = (id, a2, b2, ast) => ({ id: c.id + id, kind: "B", nodes: [a2, b2].concat(N), out: "i", ast: shiftAst(ast, 2), ctl });
        out.push(B("", vp, o, src), B("#snk", o, vn, snk));
        // the input bias currents and the channel's own supply current
        out.push(B("#ibp", net("+"), vn, BX.mul(BX.n(m.ib), ia)), B("#ibn", net("-"), vn, BX.mul(BX.n(m.ib), ia)), B("#iq", vp, vn, BX.mul(BX.n(m.iq), ia)));
        // the Darlington buffer, collectors at V+
        const q = bjtAt({ pol: 1, is: 1e-14, bf: 100, br: 1, vaf: 100, ikf: 0.1 }, 25), e1 = alloc(), mdl = { pol: 1, is: q.is, bf: q.bf, br: q.br, vaf: q.vaf, ikf: q.ikf, nf: 1, vt: q.vt, rb: 0, re: 0 };
        out.push({ id: c.id + "#b1", kind: "BJT", nodes: [vp, net("BIN"), e1], model: mdl }, { id: c.id + "#b2", kind: "BJT", nodes: [vp, e1, net("BOUT")], model: mdl });
        out.push({ id: c.id + "#le", kind: "R", nodes: [e1, vn], r: 1e6 }, { id: c.id + "#lp", kind: "R", nodes: [vp, 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vn, 0], r: 1e9 });
      }
    },
    // microphone preamplifier (INA217, INA163, THAT1510/1512): the gain resistor between RG1 and RG2
    classd: {
      // DA: a class-D amplifier IC, one BTL channel a section (DA1.1, DA1.2), drawn as a box
      name: "Class-D amplifier IC", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "TPA3116D2", gain: 26, fsw: 400e3 },
      pins: c => {
        const m = classdOf(c), p = [{ id: "IN+", x: -40, y: -10, name: "In+ (positive input)", t: "In+" }, { id: "IN-", x: -40, y: 10, name: "In− (negative input)", t: "In−" },
          { id: "OUT+", x: 40, y: -10, name: "Out+ (positive output)", t: "Out+" }, { id: "OUT-", x: 40, y: 10, name: "Out− (negative output)", t: "Out−" },
          { id: "PVCC", x: 0, y: -40, name: "PVCC (power supply)", t: "PVCC" }, { id: "GND", x: 0, y: 40, name: "GND", t: "GND" }];
        if (m.vdd) p.push({ id: "VDD", x: -20, y: -40, name: "VDD (12 V gate and logic supply)", t: "VDD" });
        return p;
      },
      pinNumbers: c => Object.assign({}, /\.2$/.test(c.label || "") ? classdOf(c).pins2 : classdOf(c).pins),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(CLASSD_AMPS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "gain", label: "Gain", kind: "select", options: c => classdOf(c).gains.map(g => [g, `${g} dB`]), dflt: 26 },
        { key: "fsw", label: "Switching frequency", kind: "select", options: c => classdOf(c).fsw.map(f => [f, `${f / 1e3} kHz`]), dflt: 400e3 },
        { key: "hsm", label: "Heatsink", kind: "select", wide: true, options: () => heatsinkOptions("None (or pick one on the board)") }],
      info: c => {
        const k = CLASSD_AMPS[c.params.model] ? c.params.model : "TPA3116D2", m = classdOf(c), g = classdGain(c), base = c.label && c.label.includes(".") ? c.label.slice(0, c.label.lastIndexOf(".")) : c.label || "DA1";
        return `${k} (Texas Instruments), ${m.pkg} (${m.pd}): ${m.pout}. PVCC ${m.vmin}–${m.vmax} V${m.vdd ? ", VDD 12 V for the gates and logic" : ""}. Two BTL channels: name them ${base}.1 and ${base}.2; both share the supply pins. ` +
          `Gain ${g} dB${m.gains.length > 1 ? " (the GAIN/SLV pin's divider on the board: 20, 26, 32 or 36 dB)" : ""}${m.inv ? ", inverting" : ""}, each input ${fmtEng(m.rin[g], "Ω")} (feed it through 1 µF or more). ` +
          `Each output switches between PVCC and GND through ${fmtEng(m.rds, "Ω")} at ${classdFsw(c) / 1e3} kHz: put the datasheet's LC filter after it (10 µH and 680 nF per side for 4–8 Ω), the speaker across the two filtered outputs, never an output to ground. ` +
          `Modelled: the average of the switching everywhere (operating point, the signal runs, Bode, noise) and the real switching in the Transient tab; the clipping (shortest pulse ${Math.round(m.dmin * 100)} %), the overcurrent limit (${m.ilim} A), the undervoltage shutdown (PVCC below ${m.uvlo} V${m.uvdd ? `, VDD below ${m.uvdd} V` : ""}), the body diodes, the supply current. ` +
          `Not modelled: the bootstrap capacitors, GVDD and the mode pins (wire them on the board as the datasheet does), dead time, the thermal and DC protection, the spread spectrum.`;
      },
      build: (c, net, alloc, out) => {
        const m = classdOf(c), g = Math.pow(10, classdGain(c) / 20), sgn = m.inv ? -1 : 1, nodes = o => [net("IN+"), net("IN-"), net(o), net("PVCC"), net("GND")].concat(m.vdd ? [net("VDD")] : []);
        const model = s => ({ s, g, rds: m.rds, ilim: m.ilim, uvlo: m.uvlo, uvdd: m.uvdd || 0, iq: m.iq / 4, idd: (m.idd || 0) / 4, fsw: classdFsw(c), dmin: m.dmin, dmax: m.dmax });
        out.push({ id: c.id, part: "p", kind: "CLASSD", nodes: nodes("OUT+"), model: model(sgn) }, { id: c.id + "#n", part: "n", kind: "CLASSD", nodes: nodes("OUT-"), model: model(-sgn) });
        const rin = m.rin[classdGain(c)];
        out.push({ id: c.id + "#rip", kind: "R", nodes: [net("IN+"), net("GND")], r: rin }, { id: c.id + "#rin", kind: "R", nodes: [net("IN-"), net("GND")], r: rin });
        out.push({ id: c.id + "#lp", kind: "R", nodes: [net("PVCC"), 0], r: 1e9 }, { id: c.id + "#lg", kind: "R", nodes: [net("GND"), 0], r: 1e9 });
        if (m.vdd) out.push({ id: c.id + "#ld", kind: "R", nodes: [net("VDD"), 0], r: 1e9 });
      }
    },
    micpre: {
      name: "Microphone preamplifier", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "INA217" },
      pins: c => {
        const p = [{ id: "IN-", x: -40, y: -20, name: "In− (inverting input)", t: "In−" }, { id: "IN+", x: -40, y: 20, name: "In+ (non-inverting input)", t: "In+" },
          { id: "RG1", x: -40, y: -10, name: "RG1 (gain resistor)", t: "RG" }, { id: "RG2", x: -40, y: 10, name: "RG2 (gain resistor)", t: "RG" },
          { id: "OUT", x: 40, y: 0, name: "Out", t: "Out" }, { id: "REF", x: 20, y: 40, name: "Ref", t: "Ref" }, { id: "V+", x: -10, y: -40, name: "V+", t: "V+" }, { id: "V-", x: -10, y: 40, name: "V−", t: "V−" }];
        if (c.params.model === "INA163") p.push({ id: "SNS", x: 20, y: -40, name: "Sense (pin 8, to Out)", t: "Sns" });
        return p.map(q => { const n = (MIC_PRE[c.params.model] || MIC_PRE.INA217).pins[q.id]; return n && q.id !== "SNS" ? Object.assign(q, { name: `${q.name} (pin ${n})` }) : q; });
      },
      pinNumbers: c => Object.assign({}, (MIC_PRE[c.params.model] || MIC_PRE.INA217).pins),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(MIC_PRE).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => {
        const k = MIC_PRE[c.params.model] ? c.params.model : "INA217", m = MIC_PRE[k], eq = m.ka === 1 ? `1 + ${fmtEng(2 * m.rf, "Ω")}/RG` : `${m.ka} + ${fmtEng(2 * m.rf * m.ka, "Ω")}/RG`;
        return `${k} (${m.maker}), ${m.pkg}: ${m.use}. The gain is ${eq} with RG between RG1 and RG2 (open: ${m.ka === 1 ? "0 dB" : "−6 dB"}; ${fmtEng(2 * m.rf * m.ka / (100 - m.ka), "Ω")} for 40 dB, ${fmtEng(2 * m.rf * m.ka / (1000 - m.ka), "Ω")} for 60 dB), set with a resistor or a reverse-log pot; put a large capacitor (1000 µF or more) in series with RG so the input offset is not amplified at DC. ` +
          `The microphone into In+ and In− (each input needs a DC path: 2.2–10 kΩ to ground; phantom power through 6.81 kΩ and 47 µF blocking capacitors with protection diodes), Ref to ground${k === "INA163" ? ", Sense (pin 8) to Out (pin 9)" : ""}. Supply ±${m.vmin / 2}–±${m.vmax / 2} V, ${fmtEng(m.iq, "A")}; the output to within ${m.dhi} V of the rails, ${m.sr / 1e6} V/µs, ±${fmtEng(m.isc, "A")}; input bias ${fmtEng(m.ib, "A")} each. ` +
          `Modelled: three op-amps and the trimmed resistors, the gain, bandwidth, swing and slew; not modelled: noise (the Noise tab uses the resistors'), the input protection diodes.`;
      },
      build: (c, net, alloc, out) => {
        const m = MIC_PRE[c.params.model] || MIC_PRE.INA217, vp = net("V+"), vn = net("V-"), o1 = alloc(), o2 = alloc(), pp = alloc(), nn = alloc();
        const amp = (id, A, inp, inn, o) => { const a1 = alloc(), a2 = alloc(); out.push({ id: c.id + id, kind: "OPAMP", nodes: [inp, inn, o, vp, vn, a1, a2], model: opampModel(A) }, { id: c.id + id + "cc", kind: "C", nodes: [a1, a2], c: A.cc }, { id: c.id + id + "c1", kind: "C", nodes: [a1, vn], c: 1e-12 }, { id: c.id + id + "c2", kind: "C", nodes: [a2, vn], c: 3e-12 }); };
        const IN = { a0: 1e6, gbw: m.gbwIn, sr: m.sr * 4, rin: m.rin, ib: m.ib, ro: 10, isc: 20e-3, isk: 20e-3, dhi: m.dhi, dlo: m.dlo, iq: m.iq / 4, cc: 10e-12 };
        const OUTA = { a0: 1e5, gbw: m.gbwOut, sr: m.sr, rin: 1e9, ib: 0, ro: m.ro, isc: m.isc, isk: m.isc, dhi: m.dhi, dlo: m.dlo, iq: m.iq / 2, cc: 10e-12 };
        // the input stage: each amplifier follows its input at its RG pin, rf back from its output
        amp("", IN, net("IN+"), net("RG1"), o1); amp("#a2", IN, net("IN-"), net("RG2"), o2);
        out.push({ id: c.id + "#rf1", kind: "R", nodes: [o1, net("RG1")], r: m.rf }, { id: c.id + "#rf2", kind: "R", nodes: [o2, net("RG2")], r: m.rf });
        // the difference stage: (o1 − o2)·ka over Ref (the INA163's feedback from its Sense pin)
        const fb = m.pins.SNS ? net("SNS") : net("OUT");
        out.push({ id: c.id + "#r1", kind: "R", nodes: [o2, nn], r: m.rd }, { id: c.id + "#r2", kind: "R", nodes: [nn, fb], r: m.rd * m.ka },
          { id: c.id + "#r3", kind: "R", nodes: [o1, pp], r: m.rd }, { id: c.id + "#r4", kind: "R", nodes: [pp, net("REF")], r: m.rd * m.ka });
        amp("#a3", OUTA, pp, nn, net("OUT"));
        if (m.pins.SNS) out.push({ id: c.id + "#ls", kind: "R", nodes: [net("SNS"), net("OUT")], r: 1e6 });
        out.push({ id: c.id + "#lp", kind: "R", nodes: [vp, 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vn, 0], r: 1e9 });
      }
    },
    // THAT 1240-series balanced line receiver: the op-amp and its four resistors, as the datasheet's diagram
    diffrx: {
      name: "Balanced line receiver", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "THAT1240" },
      pins: () => [{ id: "IN-", x: -40, y: -10, name: "In− (pin 2)", t: "In−" }, { id: "IN+", x: -40, y: 10, name: "In+ (pin 3)", t: "In+" }, { id: "OUT", x: 40, y: 0, name: "Vout (pin 6)", t: "Out" },
        { id: "SNS", x: 20, y: -40, name: "Sense (pin 5)", t: "Sns" }, { id: "REF", x: 20, y: 40, name: "Ref (pin 1)", t: "Ref" }, { id: "V+", x: -10, y: -40, name: "Vcc (pin 7)", t: "V+" }, { id: "V-", x: -10, y: 40, name: "Vee (pin 4)", t: "V−" }],
      pinNumbers: () => ({ REF: "1", "IN-": "2", "IN+": "3", "V-": "4", SNS: "5", OUT: "6", "V+": "7" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(DIFF_RX).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = DIFF_RX[c.params.model] || DIFF_RX.THAT1240; return `${c.params.model} (THAT Corp.), DIP-8: a balanced line receiver, gain ${m.db} dB (R2/R1 = ${fmtEng(m.r2, "Ω")} / ${fmtEng(m.r1, "Ω")}, laser-trimmed for 90 dB of common-mode rejection). Signal into In+ and In−, Sense (pin 5) to Out, Ref (pin 1) to ground; input impedance ${fmtEng(2 * m.r1, "Ω")} differential, 18 kΩ each to ground. Supply ±3 to ±18 V, the output to within 2 V of the rails, 12 V/µs, ±25 mA. Pin-compatible with the INA134 and SSM2141.`; },
      build: (c, net, alloc, out) => {
        const m = DIFF_RX[c.params.model] || DIFF_RX.THAT1240, pp = alloc(), nn = alloc(), n1 = alloc(), n2 = alloc(), vn = net("V-");
        out.push({ id: c.id + "#r1", kind: "R", nodes: [net("IN-"), nn], r: m.r1 }, { id: c.id + "#r2", kind: "R", nodes: [nn, net("SNS")], r: m.r2 },
          { id: c.id + "#r3", kind: "R", nodes: [net("IN+"), pp], r: m.r1 }, { id: c.id + "#r4", kind: "R", nodes: [pp, net("REF")], r: m.r2 });
        out.push({ id: c.id, kind: "OPAMP", nodes: [pp, nn, net("OUT"), net("V+"), vn, n1, n2], model: opampModel(DIFF_RX_AMP) });
        out.push({ id: c.id + "#cc", kind: "C", nodes: [n1, n2], c: DIFF_RX_AMP.cc }, { id: c.id + "#c1", kind: "C", nodes: [n1, vn], c: 1e-12 }, { id: c.id + "#c2", kind: "C", nodes: [n2, vn], c: 3e-12 });
        out.push({ id: c.id + "#lp", kind: "R", nodes: [net("V+"), 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vn, 0], r: 1e9 }, { id: c.id + "#ls", kind: "R", nodes: [net("SNS"), net("OUT")], r: 1e6 });
      }
    },
    // THAT1646 OutSmarts balanced driver: one amplifier sets Out+ − Out− = 2 × In behind 25 Ω each
    // (the sense pins, tied to the outputs, only carry the feedback in the chip: here 1 MΩ), the other holds the outputs' common-mode current at zero, so the pair floats
    balout: {
      name: "Balanced line driver", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "THAT1646" },
      pins: () => [{ id: "IN", x: -40, y: 0, name: "In (pin 4)", t: "In" }, { id: "GND", x: -20, y: 40, name: "Gnd (pin 3)", t: "G" },
        { id: "OUT+", x: 40, y: -20, name: "Out+ (pin 8)", t: "O+" }, { id: "OUT-", x: 40, y: 20, name: "Out− (pin 1)", t: "O−" },
        { id: "SNS+", x: 20, y: -40, name: "Sense+ (pin 7)", t: "S+" }, { id: "SNS-", x: 20, y: 40, name: "Sense− (pin 2)", t: "S−" },
        { id: "V+", x: -10, y: -40, name: "Vcc (pin 6)", t: "V+" }, { id: "V-", x: 0, y: 40, name: "Vee (pin 5)", t: "V−" }],
      pinNumbers: () => ({ "OUT-": "1", "SNS-": "2", GND: "3", IN: "4", "V-": "5", "V+": "6", "SNS+": "7", "OUT+": "8" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: [["THAT1646", "THAT1646 · OutSmarts balanced line driver, +6 dB"]], wide: true }],
      info: () => "THAT1646 (THAT Corp.), DIP-8: a balanced line driver with floating outputs (OutSmarts): +6 dB from In to the difference of Out+ and Out−, 25 Ω in each output (50 Ω balanced, so 5.3 dB into 600 Ω). Tie each Sense pin to its output (or through 10 µF for less DC offset). Driving a single-ended input, ground Out−: Out+ then carries the whole 6 dB, as a transformer would. ±4 to ±18 V, 15 V/µs, 70 mA, the outputs to within 2.2 V of the rails; 5 kΩ input.",
      build: (c, net, alloc, out) => {
        const A = BAL_DRV_AMP, vp = net("V+"), vn = net("V-"), g = net("GND"), x = alloc(), y = alloc(), e2 = alloc(), p = alloc(), n = alloc(), q = alloc(), r = alloc();
        const amp = (id, inp, inn, o) => { const a1 = alloc(), a2 = alloc(); out.push({ id: c.id + id, kind: "OPAMP", nodes: [inp, inn, o, vp, vn, a1, a2], model: opampModel(A) }, { id: c.id + id + "cc", kind: "C", nodes: [a1, a2], c: A.cc }, { id: c.id + id + "c1", kind: "C", nodes: [a1, vn], c: 1e-12 }, { id: c.id + id + "c2", kind: "C", nodes: [a2, vn], c: 3e-12 }); };
        // 2 × In over Gnd; the input's 5 kΩ
        out.push({ id: c.id + "#e2", kind: "E", nodes: [e2, g, net("IN"), g], gain: 2 }, { id: c.id + "#rin", kind: "R", nodes: [net("IN"), g], r: 5e3 });
        // the difference amplifier: its outputs (inside the 25 Ω) X / 2 against (Y + 2 In) / 2, so the
        // 50 Ω stays in series with the load, as the datasheet's 5.3 dB into 600 Ω shows
        out.push({ id: c.id + "#ra", kind: "R", nodes: [x, n], r: 10e3 }, { id: c.id + "#rb", kind: "R", nodes: [n, g], r: 10e3 },
          { id: c.id + "#rc", kind: "R", nodes: [y, p], r: 10e3 }, { id: c.id + "#rd", kind: "R", nodes: [p, e2], r: 10e3 });
        amp("", p, n, x);
        // the common-mode servo: the outputs' mean against the inside nodes' mean (equal: no common-mode current)
        out.push({ id: c.id + "#re", kind: "R", nodes: [net("OUT+"), q], r: 10e3 }, { id: c.id + "#rf", kind: "R", nodes: [net("OUT-"), q], r: 10e3 },
          { id: c.id + "#rg", kind: "R", nodes: [x, r], r: 10e3 }, { id: c.id + "#rh", kind: "R", nodes: [y, r], r: 10e3 });
        amp("#cm", q, r, y);
        out.push({ id: c.id + "#zo+", kind: "R", nodes: [x, net("OUT+")], r: 25 }, { id: c.id + "#zo-", kind: "R", nodes: [y, net("OUT-")], r: 25 });
        out.push({ id: c.id + "#s+", kind: "R", nodes: [net("SNS+"), net("OUT+")], r: 1e6 }, { id: c.id + "#s-", kind: "R", nodes: [net("SNS-"), net("OUT-")], r: 1e6 },
          { id: c.id + "#lp", kind: "R", nodes: [vp, 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vn, 0], r: 1e9 }, { id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9 });
      }
    },
    // THAT 2180 VCA: IN a virtual ground (its current sensed), the output a current into OUT, the
    // input's times the gain the control pins set
    vca: {
      name: "VCA (THAT 2180)", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "THAT2180" },
      pins: () => [{ id: "IN", x: -40, y: 0, name: "Input (pin 1, a virtual ground)", t: "In" }, { id: "OUT", x: 40, y: 0, name: "Output (pin 8, a current)", t: "Out" },
        { id: "ECP", x: -20, y: 40, name: "EC+ (pin 2)", t: "E+" }, { id: "ECM", x: 0, y: 40, name: "EC− (pin 3)", t: "E−" }, { id: "GND", x: 20, y: 40, name: "Gnd (pin 6)", t: "G" },
        { id: "V+", x: -10, y: -40, name: "V+ (pin 7)", t: "V+" }, { id: "V-", x: 10, y: -40, name: "V− (pin 5, fed by ISET)", t: "V−" }],
      pinNumbers: () => ({ IN: "1", ECP: "2", ECM: "3", "V-": "5", GND: "6", "V+": "7", OUT: "8" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(VCAS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: () => "THAT 2180 (A, B, C: the same but for the distortion grade), SIP-8: a Blackmer voltage-controlled amplifier working in currents. A resistor (20 kΩ) brings the signal into In, a virtual ground; Out gives that current times the gain into the virtual ground of an op-amp, whose feedback resistor (20 kΩ) turns it back into a voltage, in phase. Gain in dB = (EC+ − EC−) / 6.1 mV: +6.1 mV on EC+ (pin 2) is +1 dB, on EC− (pin 3) −1 dB. Feed V− (pin 5) from the negative rail through a resistor setting ISET (about 2.4 mA: 5.1 kΩ from −15 V); the pin sits 2.85 V below Gnd. Leave pin 4 (Sym) open. Not modelled: the gain's drift with temperature (it scales with absolute temperature), the ISET limit on the signal current (Checks warns above 1.5 mA rms).",
      build: (c, net, alloc, out) => {
        const m = VCAS.THAT2180, g = net("GND");
        out.push({ id: c.id + "#in", kind: "V", nodes: [net("IN"), g], v: 0 });
        const N = [net("ECP"), net("ECM")], gain = BX.op("**", BX.n(10), BX.mul(BX.n(1 / (20 * m.mvdb)), BX.v(2, 3)));
        out.push({ id: c.id, kind: "B", nodes: [net("OUT"), g].concat(N), out: "i", ast: BX.mul(BX.i(0), gain), ctl: [c.id + "#in"] });
        out.push({ id: c.id + "#vneg", kind: "V", nodes: [g, net("V-")], v: m.vneg }, { id: c.id + "#iq", kind: "R", nodes: [net("V+"), g], r: 15 / m.iq });
        out.push({ id: c.id + "#ep", kind: "R", nodes: [net("ECP"), g], r: 1e7 }, { id: c.id + "#em", kind: "R", nodes: [net("ECM"), g], r: 1e7 }, { id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9 });
      }
    },
    // LM3915 / LM3916 LED bar-graph drivers: ten comparators on a divider from RLO to RHI, each sinking
    // the LED current (10 × the reference's load) into its LED pin once the signal passes its step;
    // dot mode lights only the highest. The 1.25 V reference from REF OUT over REF ADJ.
    bargraph: {
      name: "LED bar-graph driver", prefix: "DA", group: "Integrated circuits", bbox: [-50, -70, 50, 70],
      defaults: { model: "LM3915" },
      pins: () => [{ id: "SIG", x: -50, y: -40, name: "Signal (pin 5)", t: "SIG" }, { id: "RHI", x: -50, y: -20, name: "RHI (pin 6, top of the divider)", t: "RHI" },
        { id: "RLO", x: -50, y: 0, name: "RLO (pin 4, bottom of the divider)", t: "RLO" }, { id: "REFOUT", x: -50, y: 20, name: "REF OUT (pin 7)", t: "REF" }, { id: "REFADJ", x: -50, y: 40, name: "REF ADJ (pin 8)", t: "ADJ" },
        { id: "V+", x: 0, y: -70, name: "V+ (pin 3)", t: "V+" }, { id: "V-", x: 0, y: 70, name: "V− (pin 2)", t: "V−" }, { id: "MODE", x: -20, y: 70, name: "MODE (pin 9): to V+ for a bar, open for a dot", t: "M" }]
        .concat(Array.from({ length: 10 }, (_, k) => ({ id: "L" + (k + 1), x: 50, y: 45 - 10 * k, name: `LED ${k + 1} (pin ${k ? 19 - k : 1})`, t: "L" + (k + 1) }))),
      pinNumbers: () => Object.assign({ "V-": "2", "V+": "3", RLO: "4", SIG: "5", RHI: "6", REFOUT: "7", REFADJ: "8", MODE: "9" }, ...Array.from({ length: 10 }, (_, k) => ({ ["L" + (k + 1)]: String(k ? 19 - k : 1) }))),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(BARGRAPHS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = BARGRAPHS[c.params.model] || BARGRAPHS.LM3915; return `${c.params.model} (TI), DIP-18: drives ten LEDs, ${m.use}: the steps are ${m.db.map(d => d + " dB").join(", ")} under the voltage at RHI (pin 6; RLO, pin 4, to ground). The 1.25 V reference sits between REF OUT (7) and REF ADJ (8): a resistor R1 between them, R2 from REF ADJ to ground give 1.25 × (1 + R2/R1) V, tie REF OUT to RHI for that full scale. Each LED's current is about 10 × the reference's load: 12.5 V / R1 (1.2 kΩ for 10 mA). LEDs from V+ (or their own supply) into pins 1 and 10–18 (LED 1 lowest on pin 1). MODE (pin 9) to V+ lights a bar, open a dot. Supply 3–25 V; give the signal (pin 5) a resistor and a rectifier for audio: it reads the instantaneous voltage. Its standby current 2.4 mA.`; },
      build: (c, net, alloc, out) => {
        const m = BARGRAPHS[c.params.model] || BARGRAPHS.LM3915, vp = net("V+"), vn = net("V-"), k = alloc();
        // the reference: REF OUT = REF ADJ + 1.25 V, its current from V+; REF ADJ gives 75 µA
        const ro = alloc();
        out.push({ id: c.id + "#vr", kind: "V", nodes: [k, 0], v: 1.25 }, { id: c.id + "#ea", kind: "E", nodes: [ro, k, net("REFADJ"), 0], gain: 1 });
        // the reference's load current, sensed in a 0 V source on its way out of REF OUT
        out.push({ id: c.id + "#ref", kind: "V", nodes: [ro, net("REFOUT")], v: 0 });
        out.push({ id: c.id + "#adj", kind: "I", nodes: [vp, net("REFADJ")], i: 75e-6 });
        out.push({ id: c.id + "#div", kind: "R", nodes: [net("RHI"), net("RLO")], r: m.rdiv }, { id: c.id + "#iq", kind: "R", nodes: [vp, vn], r: 5 / 2.4e-3 });
        out.push({ id: c.id + "#mode", kind: "R", nodes: [net("MODE"), vn], r: 100e3 }, { id: c.id + "#lp", kind: "R", nodes: [vp, 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vn, 0], r: 1e9 });
        // expression nodes: 0 SIG, 1 RHI, 2 RLO, 3 V+, 4 V−, 5 MODE, 6 the LED pin
        const iref = BX.q(BX.gt(BX.i(0), BX.n(0)), BX.i(0), BX.n(0));
        const on = d => BX.sig(BX.mul(BX.n(2000), BX.sub(BX.v(0, 2), BX.mul(BX.v(1, 2), BX.n(Math.pow(10, d / 20))))));
        const bar = BX.sig(BX.mul(BX.n(20), BX.sub(BX.v(5, 4), BX.sub(BX.v(3, 4), BX.n(0.5)))));
        for (let j = 0; j < 10; j++) {
          const s = on(m.db[j]), lit = j < 9 ? BX.add(BX.mul(bar, s), BX.mul(BX.sub(BX.n(1), bar), s, BX.sub(BX.n(1), on(m.db[j + 1])))) : s;
          const ast = BX.mul(BX.n(10), iref, lit, BX.sub(BX.n(1), BX.exp(BX.mul(BX.n(-1 / 0.1), BX.v(6, 4)))));
          const led = net("L" + (j + 1));
          out.push({ id: c.id + "#l" + (j + 1), kind: "B", nodes: [led, vn, net("SIG"), net("RHI"), net("RLO"), vp, vn, net("MODE"), led], out: "i", ast: shiftAst(ast, 2), ctl: [c.id + "#ref"] });
        }
        out.push({ id: c.id + "#sig", kind: "R", nodes: [net("SIG"), vn], r: 1e8 });
      }
    },
    // a phototransistor optocoupler: the LED's current, sensed in a 1 Ω resistor, drives the
    // output transistor's base (a current from its collector, the photodiode), so IC = CTR·IF
    // until the transistor saturates
    optocoupler: {
      name: "Optocoupler (phototransistor)", prefix: "U", group: "Semiconductors", bbox: [-30, -24, 30, 24],
      defaults: { model: "PC817B" },
      pins: () => [{ id: "A", x: -30, y: -10, name: "LED anode" }, { id: "K", x: -30, y: 10, name: "LED cathode" }, { id: "C", x: 30, y: -10, name: "collector" }, { id: "E", x: 30, y: 10, name: "emitter" }],
      // the DIP-4: 1 anode, 2 cathode, 3 emitter, 4 collector
      pinNumbers: () => ({ A: "1", K: "2", E: "3", C: "4" }),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: () => Object.entries(OPTOS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = OPTOS[c.params.model] || OPTOS.PC817B; return `${c.params.model} (Sharp), DIP-4: an infrared LED (${m.vf} V at 20 mA, 50 mA max) and a phototransistor, ${m.viso} V rms between them. The collector current is the LED current times the CTR, ${Math.round(m.ctr[0] * 100)}–${Math.round(m.ctr[1] * 100)} % (the model takes ${Math.round(optoCtr(m) * 100)} %), until the transistor saturates (about 0.1 V). VCEO ${m.vceo} V, ${fmtEng(m.ic, "A")}, ${m.p} W. Slow: about ${fmtEng(m.tr, "s")} rise, ${fmtEng(m.tf, "s")} fall into 100 Ω, slower with a larger load resistor; driven into saturation it stays on for tens of microseconds after the LED goes dark (a serial line through it works up to about 9600 baud).`; },
      build: (c, net, alloc, out) => {
        const m = OPTOS[c.params.model] || OPTOS.PC817B, a = alloc(), b = alloc(), bf = 300, q = bjtAt({ pol: 1, is: 1e-14, bf, br: 1, vaf: 100, ikf: 0.5 }, 25);
        out.push({ id: c.id + "#led", kind: "D", nodes: [net("A"), a], is: 0.02 / Math.exp(m.vf / (2 * 0.025852)), n: 2 });
        out.push({ id: c.id + "#sense", kind: "R", nodes: [a, net("K")], r: 1 });
        // the photocurrent into the base, a little over CTR·IF/bf: the base–emitter leak (rbe, which also
        // makes the CTR fall at small LED currents, as the datasheet's curve does) takes its share at IF 5 mA
        const ctr = optoCtr(m), rbe = 3e5, ib5 = ctr * 5e-3 / bf;
        out.push({ id: c.id + "#ph", kind: "G", nodes: [net("C"), b, a, net("K")], gm: (ib5 + 0.71 / rbe) / 5e-3 });
        // the base's transit time (what makes the edges slow) and, saturated, the charge that keeps the transistor
        // on after the light is gone (tr: the storage time, tens of microseconds when it is driven hard)
        out.push({ id: c.id, kind: "BJT", nodes: [net("C"), b, net("E")], tf: 4.5e-9, tr: 20e-6, model: { pol: 1, is: q.is, bf: q.bf, br: q.br, vaf: q.vaf, ikf: q.ikf, nf: 1, vt: q.vt, rb: 0, re: 0 } });
        // the junctions' capacitances; with the transit time fitted to the datasheet's 4 µs rise and 3 µs fall
        // at VCE 2 V, IC 2 mA, RL 100 Ω, and to its curve against the load (about 30 and 20 µs at 10 kΩ)
        out.push({ id: c.id + "#cbe", kind: "C", nodes: [b, net("E")], c: 60e-12 }, { id: c.id + "#cbc", kind: "C", nodes: [b, net("C")], c: 5e-12 }, { id: c.id + "#rbe", kind: "R", nodes: [b, net("E")], r: rbe });
      }
    },
    led: {
      name: "LED", prefix: "HL", group: "Semiconductors", bbox: [-20, -20, 20, 9],
      defaults: { color: "red" },
      pins: () => [{ id: "A", x: -20, y: 0, name: "anode" }, { id: "K", x: 20, y: 0, name: "cathode" }],
      value: c => c.params.color + " LED",
      fields: [{ key: "color", label: "Colour", kind: "select", options: () => Object.entries(LEDS).map(([k, l]) => [k, `${k[0].toUpperCase() + k.slice(1)} · ${l.vf} V at 10 mA`]) }],
      info: c => { const l = LEDS[c.params.color] || LEDS.red; return `${l.vf} V at 10 mA, ${l.i * 1000} mA max. In the cathode of a triode it is a low-impedance bias source (no bypass capacitor needed).`; },
      build: (c, net, alloc, out) => {
        const l = LEDS[c.params.color] || LEDS.red, mid = alloc();
        out.push({ id: c.id, kind: "D", nodes: [net("A"), mid], is: ledIs(l.vf), n: 2 });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [mid, net("K")], r: 5 });
      }
    },
    npn: bjtPart(1),
    pnp: bjtPart(-1),
    nmos: mosPart(1),
    pmos: mosPart(-1),
    njf: jfetPart(1),
    pjf: jfetPart(-1),
    reg: {
      // DA: an analogue IC (ГОСТ 2.710). Pins I, O and A (ADJ) or G (GND), as on the package
      name: "Voltage regulator", prefix: "DA", group: "Integrated circuits", bbox: [-40, -20, 40, 30],
      defaults: { model: "LM317" },
      pins: c => [{ id: "I", x: -40, y: 0, name: "input" }, { id: "O", x: 40, y: 0, name: "output" },
        (REGS[c.params.model] || REGS.LM317).adj ? { id: "A", x: 0, y: 30, name: "adjust" } : { id: "G", x: 0, y: 30, name: "ground" }],
      // an SOIC-8 reference (REF50xx) by its pins: VIN 2, GND 4, VOUT 6; the others by their package drawing
      pinNumbers: c => ((REGS[c.params.model] || {}).ref ? { I: "2", G: "4", O: "6" } : null),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true,
        options: () => Object.entries(REGS).map(([k, m]) => [k, `${k} · ${m.use} · ${m.pkg}`, m.adj ? (m.pol > 0 ? "Adjustable, positive" : "Adjustable, negative") : m.pol > 0 ? "Fixed, positive" : "Fixed, negative"]) }],
      info: c => {
        const m = REGS[c.params.model] || REGS.LM317, sg = m.pol > 0 ? "" : "−";
        return `${c.params.model} (${m.use}), ${m.pkg}. ` + (m.adj
          ? `OUT sits ${sg}${m.vref} V from ADJ: with R1 from OUT to ADJ and R2 from ADJ to ground, Vout = ${sg}${m.vref} V × (1 + R2/R1) + ${fmtEng(m.iadj, "A")} × R2. It needs ${fmtEng(m.iq, "A")} of load or more (R1 = 240 Ω takes 5 mA), or the output creeps up. `
          : m.ref ? `A precision reference: holds VOUT (pin 6) at ${m.vref} V from GND (pin 4) with VIN (pin 2) from ${m.vref < 2.5 ? 2.7 : +(m.vref + 0.2).toFixed(2)} to ${m.vmax} V, drawing ${fmtEng(m.iq, "A")}; up to 10 mA out. Put 1–50 µF on VOUT (it is stable with any of them) and 0.1 µF on VIN; TRIM/NR (pin 5) 1 µF to ground lowers the noise, TEMP (pin 3) gives 575 mV + 2.64 mV/°C. Pins 1, 7 and 8 stay open. `
          : `Holds OUT at ${sg}${m.vref} V from GND, drawing ${fmtEng(m.iq, "A")} into GND. `)
          + `Modelled: the error amplifier (output resistance ${fmtEng(1 / m.g, "Ω")}), the line regulation (ripple rejection about ${Math.round(-20 * Math.log10(m.line / m.vref * (m.adj ? 4 : 1)))} dB${m.adj ? " at 5 V out, more with ADJ bypassed by 10 µF" : ""}), the current limit (${fmtEng(m.ilim, "A")}), the dropout (${m.vdo} V and more with current: keep IN at least ${(m.vdo + 0.7).toFixed(1)} V beyond OUT), and the input-output maximum of ${m.vmax} V. Not modelled: the ripple rejection falling at high frequencies, the thermal shutdown.`;
      },
      build: (c, net, alloc, out) => {
        const m = REGS[c.params.model] || REGS.LM317;
        out.push({ id: c.id, kind: "REG", nodes: [net("I"), net("O"), net(m.adj ? "A" : "G")], model: regModel(m) });
      }
    },
    tl431: {
      name: "Shunt reference (TL431)", prefix: "DA", group: "Integrated circuits", bbox: [-30, -30, 14, 30],
      defaults: { model: "TL431" },
      pins: c => [{ id: "K", x: 0, y: -30, name: "cathode" }, { id: "A", x: 0, y: 30, name: "anode" }].concat((SHUNTS[c.params.model] || {}).fixed ? [] : [{ id: "R", x: -30, y: 0, name: "reference" }]),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(SHUNTS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = SHUNTS[c.params.model] || SHUNTS.TL431;
        if (m.fixed) return `${c.params.model} (TI LM4040, ${m.use}), ${m.pkg}: a ${m.fixed} V reference with two leads, cathode and anode, wired like a zener: a resistor from the supply to K, A to ground, the load across it. Keep ${fmtEng(m.izmin, "A")} to ${fmtEng(m.iop, "A")} in it (the resistor's current less the load's); dynamic impedance ${m.zz} Ω, A grade 0.1 %, D grade 1 %. Stable with any capacitor across it, none needed. TO-92 pins: 1 (leave open or tie to A), 2 K, 3 A; SOT-23: 1 K, 2 A, 3 open. Modelled: the voltage, its dynamic impedance, the current it needs; not modelled: the tolerance and drift.`;
        return `${c.params.model} (${m.use}), ${m.pkg}. The cathode sinks whatever current holds REF at ${m.vref} V above the anode: REF tied to K, it is a ${m.vref} V zener; with R1 from K to REF and R2 from REF to A, Vka = ${m.vref} V × (1 + R1/R2). Modelled: the reference, the gain (dynamic impedance ${fmtEng(1 / m.gm, "Ω")}), REF's bias current (${fmtEng(m.vref / m.rref, "A")}), the current limit, the cathode's ${m.v} V maximum. Keep at least 1 mA in the cathode for it to regulate. Not modelled: its frequency response (a TL431 can oscillate with some capacitive loads).`; },
      build: (c, net, alloc, out) => {
        const m = SHUNTS[c.params.model] || SHUNTS.TL431;
        if (m.fixed) {
          // a 1.225 V core behind a divider (20 µA in it) inside: the core's gain scaled so K–A shows zz
          const r = alloc(), r2 = 1.225 / 20e-6, r1 = (m.fixed / 1.225 - 1) * r2;
          out.push({ id: c.id + "#r1", kind: "R", nodes: [net("K"), r], r: r1, internal: true }, { id: c.id + "#r2", kind: "R", nodes: [r, net("A")], r: r2, internal: true });
          out.push({ id: c.id, kind: "SHUNT", nodes: [net("K"), net("A"), r], model: { vref: 1.225, gm: (r1 + r2) / r2 / m.zz, imax: m.imax, rref: m.rref, roff: m.roff } });
          return;
        }
        out.push({ id: c.id, kind: "SHUNT", nodes: [net("K"), net("A"), net("R")], model: { vref: m.vref, gm: m.gm, imax: m.imax, rref: m.rref, roff: m.roff } });
      }
    },
    opamp: {
      // DA: analogue integrated circuit (ГОСТ 2.710). The sections of a dual or quad (DA1.1 …
      // DA1.4) are one package, as a dual triode's are
      name: "Op-amp", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "TL071" },
      pins: c => {
        const p = [{ id: "-", x: -40, y: -10, name: "inverting input" }, { id: "+", x: -40, y: 10, name: "non-inverting input" }, { id: "OUT", x: 40, y: 0, name: "output" },
          { id: "V+", x: 0, y: -40, name: "positive supply" }, { id: "V-", x: 0, y: 40, name: "negative supply" }];
        if ((OPAMPS[c.params.model] || {}).cc === 0) p.push({ id: "1", x: -20, y: -40, name: "compensation (pin 1)" }, { id: "8", x: 20, y: -40, name: "compensation (pin 8)" });
        return p;
      },
      // the package's pin numbers beside the leads, as drawPinNumbers in cad-app.js writes a tube's
      pinSpots: [["-", -36, -10, 0, -1], ["+", -36, 10, 0, 1], ["OUT", 36, 0, 0, -1], ["V+", 0, -36, 1, 0], ["V-", 0, 36, 1, 0], ["1", -20, -36, -1, 0], ["8", 20, -36, 1, 0]],
      pinNumbers: c => {
        const m = OPAMPS[c.params.model] || OPAMPS.TL071, out = Object.assign({}, OPAMP_PINS[m.units][opampUnit(c) - 1], OPAMP_SUPPLY[m.units]);
        if (m.cc === 0) { out["1"] = 1; out["8"] = 8; }
        for (const k in out) out[k] = String(out[k]);
        return out;
      },
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true,
        options: () => Object.entries(OPAMPS).map(([k, m]) => [k, `${k} · ${fmtEng(m.gbw, "Hz")} · ${m.sr / 1e6} V/µs · ${m.use}`, m.units === 1 ? "Single" : m.units === 2 ? "Dual" : "Quad"]) }],
      info: c => {
        const m = OPAMPS[c.params.model] || OPAMPS.TL071, u = opampUnit(c), pins = Object.assign({}, OPAMP_PINS[m.units][u - 1], OPAMP_SUPPLY[m.units]);
        return `${c.params.model} (${m.use}): gain ${Math.round(20 * Math.log10(m.a0))} dB, gain-bandwidth ${fmtEng(m.gbw, "Hz")}, slew rate ${m.sr / 1e6} V/µs${m.cc === 0 ? " with 30 pF" : ""}, ${m.input} inputs (bias ${Math.abs(m.ib) < 1e-9 ? Math.abs(m.ib) * 1e12 + " pA" : fmtEng(Math.abs(m.ib), "A")}), output to within ${m.dhi} V of V+ and ${m.dlo} V of V−, short-circuit current ${fmtEng(m.isc, "A")}, supply up to ${m.vmax} V (±${m.vmax / 2} V), ${fmtEng(m.iq, "A")} per amplifier. `
          + (m.units > 1 ? `Amplifier ${u} of ${m.units} in a DIP-${m.units === 2 ? 8 : 14}: pins ${pins["+"]} (+), ${pins["-"]} (−), ${pins.OUT} (out); name the amplifiers of one package ${c.label && c.label.includes(".") ? c.label.slice(0, c.label.lastIndexOf(".")) : c.label || "DA1"}.1 … .${m.units} to put them in one package. ` : "")
          + `Supply pins ${pins["V+"]} (V+) and ${pins["V-"]} (V−) must be wired${m.units > 1 ? " on every amplifier, to the same rails" : ""}.`
          + (m.cc === 0 ? " Without a capacitor between pins 1 and 8 it is uncompensated and oscillates at low gain: 30 pF makes it unity-gain stable (1 MHz, 0.5 V/µs), 3 pF is enough from a gain of 10 up and is ten times faster." : "");
      },
      build: (c, net, alloc, out) => {
        const m = OPAMPS[c.params.model] || OPAMPS.TL071, ext = m.cc === 0, vneg = net("V-");
        // N1, N2: the ends of the Miller capacitor; an LM301A brings them out on pins 1 and 8
        const n1 = ext ? net("1") : alloc(), n2 = ext ? net("8") : alloc();
        out.push({ id: c.id, kind: "OPAMP", nodes: [net("+"), net("-"), net("OUT"), net("V+"), vneg, n1, n2], model: opampModel(m) });
        // the LM301A's own stray Miller capacitance, about 1 pF: uncompensated it slews some 15 V/µs
        out.push({ id: c.id + "#cc", kind: "C", nodes: [n1, n2], c: ext ? 1e-12 : m.cc });
        // 1 GΩ from each supply pin to ground (the board's leakage, nanoamperes): an amplifier left
        // unwired would otherwise float as a whole, its level set by round-off alone
        out.push({ id: c.id + "#lp", kind: "R", nodes: [net("V+"), 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vneg, 0], r: 1e9 });
        // the stray capacitance of both nodes: the second pole, well above the gain-bandwidth
        out.push({ id: c.id + "#c1", kind: "C", nodes: [n1, vneg], c: 1e-12 }, { id: c.id + "#c2", kind: "C", nodes: [n2, vneg], c: 3e-12 });
      }
    },
    vdc: {
      name: "DC supply", prefix: "G", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: { v: 300, rs: 0 },
      pins: () => [{ id: "+", x: 0, y: -30 }, { id: "-", x: 0, y: 30 }],
      value: c => fmtEng(c.params.v, "V"),
      // one part for B+ and bias rails: the voltage is kept signed in params.v; the inspector
      // shows its size and a polarity switch that flips the sign
      fields: [
        { key: "pol", label: "Polarity", kind: "select", options: [["+", "Positive (B+, a positive rail)"], ["-", "Negative (grid bias, a negative rail)"]],
          get: c => (+c.params.v < 0 ? "-" : "+"), apply: (c, s) => { c.params.v = (s === "-" ? -1 : 1) * Math.abs(+c.params.v || 0); } },
        { key: "v", label: "Voltage", unit: "V", kind: "eng", magnitude: true },
        { key: "rs", label: "Internal resistance", unit: "Ω", kind: "eng" }],
      info: c => (+c.params.v < 0
        ? "A negative supply: the pin by the + mark (the long plate) goes to ground, the other is the bias rail, " + fmtEng(c.params.v, "V") + ". "
        : "The + pin is the rail, the - pin goes to ground. ")
        + (c.params.rs > 0 ? "It sags under load by its internal resistance." : "Internal resistance 0: an ideal regulated supply that never sags."),
      build: (c, net, alloc, out) => {
        if (c.params.rs > 0) {
          const mid = alloc();
          out.push({ id: c.id, kind: "V", nodes: [mid, net("-")], v: c.params.v });
          out.push({ id: c.id + "#rs", kind: "R", nodes: [net("+"), mid], r: c.params.rs });
        } else out.push({ id: c.id, kind: "V", nodes: [net("+"), net("-")], v: c.params.v });
      }
    },
    siggen: {
      name: "Signal generator", prefix: "G", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: { wave: "sine", freq: 1000, amp: 1, offset: 0, phase: 0, rs: 50, vlo: 0, vhi: 1, td: 0, tr: 1e-6, tf: 1e-6, pw: 0.5e-3, per: 1e-3, tau1: 1e-4, td2: 1e-3, tau2: 1e-4, pwl: "0 0, 1m 1, 2m 0", pwlrep: "no", mdi: 5, fm: 100 },
      pins: () => [{ id: "+", x: 0, y: -30, name: "output" }, { id: "-", x: 0, y: 30, name: "common" }],
      value: c => {
        const p = c.params;
        if (p.wave === "pulse") return `${fmtEng(p.vlo, "V")}…${fmtEng(p.vhi, "V")}` + (p.per > 0 ? " " + fmtEng(1 / p.per, "Hz") : "");
        if (p.wave === "exp") return `exp ${fmtEng(p.vlo, "V")}…${fmtEng(p.vhi, "V")}`;
        if (p.wave === "pwl") return "PWL";
        return fmtEng(p.amp, "Vpk") + " " + fmtEng(p.freq, "Hz") + (p.wave === "fm" ? " FM" : "");
      },
      fields: [
        { kind: "heading", label: "Signal" },
        { key: "wave", label: "Waveform", kind: "select", options: [["sine", "Sine"], ["square", "Square"], ["triangle", "Triangle"], ["pulse", "Pulse"], ["pwl", "Piecewise linear (PWL)"], ["exp", "Exponential"], ["fm", "FM (frequency modulated)"]] },
        { key: "freq", label: "Frequency", unit: "Hz", kind: "eng", when: c => GEN_PERIODIC(c) },
        { key: "phase", label: "Phase", kind: "select", options: [["0", "0°"], ["90", "90°"], ["180", "180° (inverted)"], ["270", "270°"]], when: c => GEN_PERIODIC(c) && c.params.wave !== "fm" },
        { key: "mdi", label: "Modulation index", kind: "number", min: 0, max: 1000, dflt: 5, when: c => c.params.wave === "fm" },
        { key: "fm", label: "Modulation frequency", unit: "Hz", kind: "eng", when: c => c.params.wave === "fm" },
        // pulse and exponential: SPICE's PULSE and EXP, their levels and times
        { key: "vlo", label: "Initial level", unit: "V", kind: "eng", signed: true, zero: true, when: c => GEN_LEVELS(c) },
        { key: "vhi", label: "Pulsed level", unit: "V", kind: "eng", signed: true, zero: true, when: c => c.params.wave === "pulse" },
        { key: "vhi", label: "Final level", unit: "V", kind: "eng", signed: true, zero: true, when: c => c.params.wave === "exp" },
        { key: "td", label: "Delay", unit: "s", kind: "eng", zero: true, when: c => GEN_LEVELS(c) },
        { key: "tr", label: "Rise time", unit: "s", kind: "eng", zero: true, when: c => c.params.wave === "pulse" },
        { key: "tf", label: "Fall time", unit: "s", kind: "eng", zero: true, when: c => c.params.wave === "pulse" },
        { key: "pw", label: "Pulse width", unit: "s", kind: "eng", when: c => c.params.wave === "pulse" },
        { key: "per", label: "Period", unit: "s", kind: "eng", zero: true, placeholder: "0 = once", when: c => c.params.wave === "pulse" },
        { key: "tau1", label: "Rise time constant", unit: "s", kind: "eng", when: c => c.params.wave === "exp" },
        { key: "td2", label: "Fall delay", unit: "s", kind: "eng", zero: true, when: c => c.params.wave === "exp" },
        { key: "tau2", label: "Fall time constant", unit: "s", kind: "eng", when: c => c.params.wave === "exp" },
        { key: "pwl", label: "Points (time value, …)", kind: "text", wide: true, placeholder: "0 0, 1m 5, 2m 0", check: v => !!pwlPoints(v), when: c => c.params.wave === "pwl" },
        { key: "pwlrep", label: "Repeat", kind: "select", options: [["no", "No: hold the last value"], ["yes", "Yes: start again"]], when: c => c.params.wave === "pwl" },
        { kind: "heading", label: "Level", when: c => GEN_PERIODIC(c) },
        { key: "amp", label: "Amplitude", unit: "Vpk", kind: "eng", when: c => GEN_PERIODIC(c) },
        // the same amplitude as RMS and as dBV (0 dBV = 1 Vrms), using the waveform's crest factor
        { key: "amp", label: "Amplitude", unit: "Vrms", kind: "level", as: "rms", when: c => GEN_PERIODIC(c) },
        { key: "amp", label: "Level", unit: "dBV", kind: "level", as: "dbv", when: c => GEN_PERIODIC(c) },
        { key: "offset", label: "DC offset", unit: "V", kind: "eng", when: c => GEN_PERIODIC(c) },
        { kind: "heading", label: "Output" },
        { key: "rs", label: "Output impedance", unit: "Ω", kind: "eng" }
      ],
      info: c => (GEN_PERIODIC(c) || (c.params.wave === "pulse" && c.params.per > 0)
        ? "The + pin carries the signal, the - pin is its common (ground). The simulation window and the instruments follow its frequency."
        : "The + pin carries the signal, the - pin is its common (ground). A one-off waveform: see it with Analyze ▾ Transient, which runs from the start for as long as you set."),
      // the time waveform (sim-engine srcAt) of a pulse, PWL, exponential or FM generator; null for sine, square, triangle
      wave: c => genWave(c.params),
      // the frequency the steady state and the instruments follow (0: none, a one-off waveform)
      freqOf: c => genFreq(c.params),
      build: (c, net, alloc, out) => {
        const p = c.params, mid = alloc(), tw = genWave(p), f = genFreq(p);
        const el = { id: c.id, kind: "VSRC", nodes: [mid, net("-")], wave: p.wave, freq: f > 0 ? Math.max(f, 0.1) : 0, amp: p.amp, offset: p.offset || 0, phase: parseFloat(p.phase) || 0 };
        if (tw) {
          el.tw = tw;
          // the steady state's period and the operating point's value (the waveform at 0)
          if (tw.type !== "sffm") { el.amp = (+p.vhi - +p.vlo) / 2 || 1e-9; el.offset = 0; }
          el.dcValue = root.TubeSimEngine ? root.TubeSimEngine.srcAt(tw, 0) : tw.type === "pwl" ? tw.pts[1] || 0 : tw.v1 !== undefined ? tw.v1 : tw.vo || 0;
          if (tw.type === "pwl") el.amp = 1;
        }
        out.push(el);
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("+"), mid], r: Math.max(p.rs, 1e-3) });
      }
    },
    // a guitar pickup: the strings' EMF (a generator, the simulation follows its frequency) behind the
    // coil's resistance and inductance, its own capacitance across it, and the cable's
    pickup: {
      name: "Guitar pickup", prefix: "BM", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: Object.assign({ preset: "strat", wave: "sine", freq: 110, cable: 0 }, ...PICKUP_KEYS.map(k => ({ [k]: PICKUPS[0][k] }))),
      pins: () => [{ id: "+", x: 0, y: -30, name: "hot" }, { id: "-", x: 0, y: 30, name: "ground" }],
      value: c => `${fmtEng(c.params.l, "H")} ${fmtEng(c.params.r, "Ω")}`,
      fields: [
        { key: "preset", label: "Pickup", kind: "select", wide: true, options: () => [["custom", "Your measured values"]].concat(PICKUPS.map(p => [p.id, p.name])),
          get: c => (PICKUPS.find(p => PICKUP_KEYS.every(k => Math.abs(p[k] - c.params[k]) <= 1e-9 * Math.max(1, Math.abs(p[k])))) || { id: "custom" }).id,
          apply: (c, v) => { const p = PICKUPS.find(q => q.id === v); if (p) PICKUP_KEYS.forEach(k => { c.params[k] = p[k]; }); } },
        { key: "r", label: "DC resistance", unit: "Ω", kind: "eng" },
        { key: "l", label: "Inductance", unit: "H", kind: "eng" },
        { key: "c", label: "Self-capacitance", unit: "F", kind: "eng" },
        { key: "cable", label: "Cable", kind: "select", options: [["0", "None (draw your own)"], ["300e-12", "3 m, about 300 pF"], ["600e-12", "6 m, about 600 pF"]] },
        { kind: "heading", label: "Signal" },
        { key: "wave", label: "Waveform", kind: "select", options: [["sine", "Sine"], ["square", "Square"], ["triangle", "Triangle"]] },
        { key: "freq", label: "Frequency", unit: "Hz", kind: "eng" },
        { key: "amp", label: "EMF (peak)", unit: "Vpk", kind: "eng" }
      ],
      info: c => { const p = c.params, ct = +p.c + (+p.cable || 0); return `The pickup's coil: its EMF behind ${fmtEng(p.r, "Ω")} and ${fmtEng(p.l, "H")}, ${fmtEng(p.c, "F")} across it${+p.cable ? ` and ${fmtEng(+p.cable, "F")} of cable` : ""}. Into a high-impedance input it peaks at about ${fmtEng(1 / (2 * Math.PI * Math.sqrt(p.l * ct)), "Hz")}, which is what an amp's input, the guitar's pots and the cable shape. The values are typical of the kind: measure yours (DC resistance with a meter, inductance with an LCR meter at 120 Hz or 1 kHz).`; },
      build: (c, net, alloc, out) => {
        const p = c.params, e = alloc(), m = alloc();
        out.push({ id: c.id, kind: "VSRC", nodes: [e, net("-")], wave: p.wave, freq: Math.max(+p.freq || 110, 0.1), amp: +p.amp || 0, offset: 0, phase: 0 });
        out.push({ id: c.id + "#r", kind: "R", nodes: [e, m], r: Math.max(+p.r || 0, 1e-3) });
        out.push({ id: c.id + "#l", kind: "L", nodes: [m, net("+")], l: Math.max(+p.l || 0, 1e-9) });
        const ct = (+p.c || 0) + (+p.cable || 0);
        if (ct > 0) out.push({ id: c.id + "#c", kind: "C", nodes: [net("+"), net("-")], c: ct });
      }
    },
    // a phono cartridge playing a record: a tone at the set level (at 1 kHz), cut with the RIAA
    // curve (a passive network of two lead–lag stages, each buffered by an ideal amplifier, unity at
    // 1 kHz) so that a correct RIAA preamp plays it flat; or a flat test signal. Then the coil
    phono: {
      name: "Phono cartridge", prefix: "BS", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: Object.assign({ preset: "mm", freq: 1000, record: "riaa", cable: "150e-12" }, ...CARTRIDGE_KEYS.map(k => ({ [k]: CARTRIDGES[0][k] }))),
      pins: () => [{ id: "+", x: 0, y: -30, name: "hot" }, { id: "-", x: 0, y: 30, name: "ground" }],
      value: c => `${fmtEng(c.params.mv, "V")} ${fmtEng(c.params.freq, "Hz")}`,
      fields: [
        { key: "preset", label: "Cartridge", kind: "select", wide: true, options: () => [["custom", "Your datasheet values"]].concat(CARTRIDGES.map(p => [p.id, p.name])),
          get: c => (CARTRIDGES.find(p => CARTRIDGE_KEYS.every(k => Math.abs(p[k] - c.params[k]) <= 1e-9 * Math.max(1, Math.abs(p[k])))) || { id: "custom" }).id,
          apply: (c, v) => { const p = CARTRIDGES.find(q => q.id === v); if (p) CARTRIDGE_KEYS.forEach(k => { c.params[k] = p[k]; }); } },
        { key: "mv", label: "Output at 1 kHz, 5 cm/s (rms)", unit: "V", kind: "eng" },
        { key: "r", label: "Coil resistance", unit: "Ω", kind: "eng" },
        { key: "l", label: "Coil inductance", unit: "H", kind: "eng" },
        { key: "cable", label: "Tonearm cable", kind: "select", options: [["0", "None (draw your own)"], ["150e-12", "About 150 pF"], ["300e-12", "About 300 pF"]] },
        { kind: "heading", label: "Signal" },
        { key: "record", label: "Signal", kind: "select", options: [["riaa", "A record: cut with the RIAA curve"], ["flat", "Flat (constant velocity, a test signal)"]], wide: true },
        { key: "freq", label: "Frequency", unit: "Hz", kind: "eng" }
      ],
      info: c => {
        const p = c.params, g = p.record === "riaa" ? riaaRec(+p.freq || 1000) : 1;
        return `A tone at ${fmtEng(p.freq, "Hz")}: ${fmtEng(p.mv * g, "V")} rms from the cartridge${p.record === "riaa" ? ` (the RIAA cut ${(20 * Math.log10(g)).toFixed(1)} dB from 1 kHz)` : ""}, behind its ${fmtEng(p.r, "Ω")} and ${fmtEng(p.l, "H")}. ` +
          (p.record === "riaa" ? "Cut as on a record, so a correct RIAA stage plays it flat: sweep it with the Bode plotter, and the preamp's output should be level within a fraction of a dB from 20 Hz to 20 kHz. " : "") +
          "Load a moving magnet with 47 kΩ and 100–300 pF in all (its treble depends on it); a moving coil with 100 Ω or more, or a step-up transformer.";
      },
      build: (c, net, alloc, out) => {
        const p = c.params, g = net("-"), src = alloc();
        out.push({ id: c.id, kind: "VSRC", nodes: [src, g], wave: "sine", freq: Math.max(+p.freq || 1000, 0.1), amp: (+p.mv || 0) * Math.SQRT2, offset: 0, phase: 0 });
        let o = src;
        if (p.record === "riaa") {
          // stage 1: 9k ‖ C into 1k (zero 3180 µs, pole 318 µs); stage 2: 10k ‖ C into R (zero 75 µs, pole 3.18 µs)
          const T = RIAA_T, r2 = 1e4 * T[3] / (T[2] - T[3]), a = alloc(), b = alloc(), d = alloc(), e = alloc();
          const k = 0.1 * r2 / (1e4 + r2), h = riaaGain(1000);
          out.push({ id: c.id + "#r1", kind: "R", nodes: [src, a], r: 9e3 }, { id: c.id + "#c1", kind: "C", nodes: [src, a], c: T[0] / 9e3 }, { id: c.id + "#r2", kind: "R", nodes: [a, g], r: 1e3 },
            { id: c.id + "#e1", kind: "E", nodes: [b, g, a, g], gain: 1 },
            { id: c.id + "#r3", kind: "R", nodes: [b, d], r: 1e4 }, { id: c.id + "#c3", kind: "C", nodes: [b, d], c: T[2] / 1e4 }, { id: c.id + "#r4", kind: "R", nodes: [d, g], r: r2 },
            { id: c.id + "#e2", kind: "E", nodes: [e, g, d, g], gain: 1 / (k * h) });
          o = e;
        }
        const m = alloc();
        out.push({ id: c.id + "#r", kind: "R", nodes: [o, m], r: Math.max(+p.r || 0, 1e-3) });
        out.push({ id: c.id + "#l", kind: "L", nodes: [m, net("+")], l: Math.max(+p.l || 0, 1e-9) });
        if (+p.cable > 0) out.push({ id: c.id + "#c", kind: "C", nodes: [net("+"), g], c: +p.cable });
      }
    },
    isrc: {
      // a Norton source: an ideal current in parallel with an output resistance, which also
      // keeps a node fed only by the source (behind a capacitor, say) solvable
      name: "Current source", prefix: "G", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: { i: 0.01, rout: 10e6 },
      pins: () => [{ id: "+", x: 0, y: -30, name: "out" }, { id: "-", x: 0, y: 30, name: "in" }],
      value: c => fmtEng(c.params.i, "A"),
      fields: [{ key: "i", label: "Current", unit: "A", kind: "eng" }, { key: "rout", label: "Output resistance", unit: "Ω", kind: "eng" }],
      info: () => "A constant DC current, flowing in at the - pin and out at the + pin (the arrow). A quick stand-in for a transistor current source: a plate load, a long-tail or cathode current sink. It holds its current at any voltage, so check the voltage across it is one a real current source could stand.",
      build: (c, net, alloc, out) => {
        out.push({ id: c.id, kind: "I", nodes: [net("-"), net("+")], i: c.params.i });
        out.push({ id: c.id + "#ro", kind: "R", nodes: [net("+"), net("-")], r: Math.max(c.params.rout, 1e3) });
      }
    },
    // controlled sources (SPICE E and G): ideal building blocks for a behavioural model, the
    // control pins draw nothing
    vcvs: {
      name: "Voltage-controlled voltage source", prefix: "E", group: "Sources", bbox: [-30, -30, 26, 30],
      defaults: { gain: 10 },
      pins: CONTROLLED_PINS,
      value: c => "×" + fmtEng(c.params.gain, ""),
      fields: [{ key: "gain", label: "Gain", unit: "V/V", kind: "eng" }],
      info: () => "An ideal amplifier: the voltage between its output pins is the gain times the voltage between its control pins (+ and − on the left), at any load. The control pins draw no current. SPICE's E source: for a block diagram, a behavioural model or a stand-in for a stage you have not designed yet.",
      build: (c, net, alloc, out) => { out.push({ id: c.id, kind: "E", nodes: [net("+"), net("-"), net("C+"), net("C-")], gain: +c.params.gain || 0 }); }
    },
    vccs: {
      name: "Voltage-controlled current source", prefix: "G", group: "Sources", bbox: [-30, -30, 26, 30],
      defaults: { gm: 1e-3, rout: 10e6 },
      pins: CONTROLLED_PINS,
      value: c => fmtEng(c.params.gm, "S"),
      fields: [{ key: "gm", label: "Transconductance", unit: "S", kind: "eng" }, { key: "rout", label: "Output resistance", unit: "Ω", kind: "eng" }],
      info: () => "An ideal transconductor: the current out of its + pin (the arrow) is gm times the voltage between its control pins, at any voltage across it, with the output resistance in parallel. The control pins draw no current. SPICE's G source: an ideal tube or transistor (gm and ra), an OTA, a behavioural model.",
      build: (c, net, alloc, out) => {
        out.push({ id: c.id, kind: "G", nodes: [net("-"), net("+"), net("C+"), net("C-")], gm: +c.params.gm || 0 });
        out.push({ id: c.id + "#ro", kind: "R", nodes: [net("+"), net("-")], r: Math.max(c.params.rout, 1) });
      }
    },
    chipamp: {
      // DA: an analogue IC (ГОСТ 2.710), drawn as the op-amp it is inside; the LM386 brings its
      // gain pins (1, 8) and bypass (7) out, the LM3886 its GND (7) and mute (8)
      name: "Power amplifier IC", prefix: "DA", group: "Integrated circuits", bbox: [-40, -40, 40, 40],
      defaults: { model: "LM386" },
      pins: c => {
        const p = [{ id: "-", x: -40, y: -10, name: "inverting input" }, { id: "+", x: -40, y: 10, name: "non-inverting input" }, { id: "OUT", x: 40, y: 0, name: "output" },
          { id: "V+", x: 0, y: -40, name: "positive supply" }, { id: "V-", x: 0, y: 40, name: SINGLE(c.params.model) ? "ground" : "negative supply" }];
        if (c.params.model === "LM386") p.push({ id: "G1", x: -20, y: -40, name: "gain (pin 1)" }, { id: "G8", x: 20, y: -40, name: "gain (pin 8)" }, { id: "BYP", x: 20, y: 40, name: "bypass (pin 7)" });
        if (c.params.model === "LM3886") p.push({ id: "GND", x: -20, y: 40, name: "ground (pin 7)" }, { id: "MUTE", x: 20, y: 40, name: "mute (pin 8)" });
        if (c.params.model === "TDA7265") p.push({ id: "GND", x: -20, y: 40, name: "ground (pin 9)" }, { id: "MUTE", x: 20, y: 40, name: "mute / stand-by (pin 5)" });
        if (MW15(c.params.model)) p.push({ id: "GND", x: -20, y: 40, name: "ground (pins 1, 4)" }, { id: "BOOT", x: 20, y: 40, name: "bootstrap (pin 6)" }, { id: "MUTE", x: -20, y: -40, name: "mute (pin 10)" }, { id: "STBY", x: 20, y: -40, name: "standby (pin 9)" });
        return p;
      },
      // (on the Multiwatt15 chips the supply pins' two numbers sit, a size smaller, between their lead and STBY's or BOOT's,
      // crossing neither; the TDA7265's V− the same between V− and MUTE)
      pinSpots: c => [["-", -36, -10, 0, -1], ["+", -36, 10, 0, 1], ["OUT", 36, 0, 0, -1], ...(MW15(c.params.model) ? [["V+", 10, -36, 0, 0, 7], ["V-", 10, 36, 0, 0, 7]] : c.params.model === "TDA7265" ? [["V+", 0, -36, 1, 0], ["V-", 10, 36, 0, 0]] : [["V+", 0, -36, 1, 0], ["V-", 0, 36, 1, 0]]), ["G1", -20, -36, -1, 0], ["G8", 20, -36, 1, 0], ["BYP", 20, 36, 1, 0], ["GND", -20, 36, -1, 0], MW15(c.params.model) ? ["MUTE", -20, -36, -1, 0] : ["MUTE", 20, 36, 1, 0], ["BOOT", 20, 36, 1, 0], ["STBY", 20, -36, 1, 0]],
      pinNumbers: c => Object.assign({}, chipampPins(c)),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(CHIPAMPS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        // (no self-heating in the simulation: for the board's thermal map and 3D view)
        { key: "hsm", label: "Heatsink", kind: "select", wide: true, options: () => heatsinkOptions("None (or pick one on the board)") }],
      info: c => {
        const m = CHIPAMPS[c.params.model] || CHIPAMPS.LM386, k = c.params.model;
        const base = `${k} (${m.use}), ${m.pkg}: ${m.pout}. Supply ${m.vmin}–${m.vmax} V${SINGLE(k) ? "" : ` (±${m.vmin / 2}–±${m.vmax / 2} V)`}, ${fmtEng(m.iq, "A")} quiescent, output current limit ${fmtEng(m.isc, "A")}, up to ${m.pmax} W dissipated ${k === "LM386" ? "(DIP-8, in still air)" : "on a heatsink"}. `;
        if (k === "LM386") return base + "Inside: 50 kΩ from each input to ground and the output biased at half the supply (pin 7: 10 µF to ground there quietens the supply's ripple). The gain is 20 with pins 1 and 8 open, 200 with 10 µF between them; a resistor in series with that capacitor sets it in between. Take the output through a capacitor (220 µF or more) to the speaker, and put 0.05 µF + 10 Ω from the output to ground (the Zobel) against oscillation.";
        if (k === "TDA2003A") return base + "Inside: the non-inverting input over 150 kΩ to a bias at 0.48 of the supply, so the output sits near half of it. Wire it as the datasheet does: the signal through 10 µF to pin 1; 220 Ω from OUT to pin 2 and 2.2 Ω + 470 µF from pin 2 to ground (gain 100, 40 dB); the speaker through 1000 µF; 0.1 µF + 1 Ω from OUT to ground (the Boucherot cell). The tab is on ground (pin 3). Not modelled: the load-dump and thermal protection.";
        if (k === "TPA6120A2") return base + `A current-feedback amplifier: the feedback resistor sets its speed, so keep it near the datasheet's 1 kΩ (OUT to IN−) and set the gain with the resistor from IN− to ground; no capacitor across the feedback resistor. Two amplifiers in one package: name them ${c.label && c.label.includes(".") ? c.label.slice(0, c.label.lastIndexOf(".")) : c.label || "DA1"}.1 (left: pins 1–5) and .2 (right: pins 16–20); both channels' supplies must be wired, to the same rails, and the PowerPAD soldered to a copper area. Modelled as a voltage-feedback amplifier of the same speed and output; not modelled: the bandwidth's dependence on the feedback resistor.`;
        if (k === "TDA7265") return base + `Two amplifiers in one package: name them ${c.label && c.label.includes(".") ? c.label.slice(0, c.label.lastIndexOf(".")) : c.label || "DA1"}.1 (IN+ 11, IN− 10, OUT 2) and .2 (IN+ 7, IN− 8, OUT 4); they share +VS (3), −VS (1 and the tab, 6), GND (9) and MUTE/STAND-BY (5). Wire each non-inverting with a gain of 20 or more (the datasheet's 30 dB: 30 kΩ from OUT to IN−, 1 kΩ and 22 µF to ground), and 4.7 Ω + 0.1 µF from each output to ground. Pin 5 sets the state against +VS: within 2.5 V of +VS stand-by, 2.5–6 V below it muted, more than 6 V below it playing (tie it to GND, or through 10 kΩ with a capacitor for a soft turn-on). Not modelled: the mute fade, the thermal protection; Checks warns while it is muted.`;
        if (MW15(k)) return base + "Wire it as a non-inverting amplifier with a gain of " + (k === "TDA7294" ? "16 or more (24 dB)" : "20 or more (26 dB)") + ": 22 kΩ from OUT to IN−, 680 Ω and 22 µF from IN− to ground. It plays once MUTE (pin 10) and STAND-BY (pin 9) are above 3.5 V over its GND (pins 1 and 4): a resistor from a 5 V or so rail, with a capacitor to ground for a slow, quiet turn-on. 22 µF from BOOTSTRAP (pin 6) to OUT; pin 5 (clip detector, open drain) and pins 11, 12 (for paralleled slaves) can stay open. The tab is on V− (pin 8). Not modelled: the bootstrap (the swing is the datasheet's with it), the mute and standby fade, the thermal protection; Checks warns while it is muted.";
        return base + `Wire it as a non-inverting amplifier with a gain of ${m.gmin} or more (it is not stable lower): feedback from OUT to IN−, a resistor and capacitor from IN− to ground. ` +
          (k === "LM3886" ? "Draw 0.5 mA or more from the mute pin (8), or it stays silent: 10 kΩ to V− from ±28 V. Pin 7 goes to ground. Not modelled: the mute itself (the simulation plays regardless; Checks warns), the SPiKe protection, the thermal shutdown." : "Not modelled: the thermal shutdown.");
      },
      build: (c, net, alloc, out) => {
        const m = CHIPAMPS[c.params.model] || CHIPAMPS.LM386, n1 = alloc(), n2 = alloc(), vneg = net("V-");
        const amp = (inp, inn) => {
          out.push({ id: c.id, kind: "OPAMP", nodes: [inp, inn, net("OUT"), net("V+"), vneg, n1, n2], model: opampModel(m) });
          out.push({ id: c.id + "#cc", kind: "C", nodes: [n1, n2], c: m.cc }, { id: c.id + "#c1", kind: "C", nodes: [n1, vneg], c: 1e-12 }, { id: c.id + "#c2", kind: "C", nodes: [n2, vneg], c: 3e-12 });
          out.push({ id: c.id + "#lp", kind: "R", nodes: [net("V+"), 0], r: 1e9 }, { id: c.id + "#ln", kind: "R", nodes: [vneg, 0], r: 1e9 });
        };
        if (c.params.model === "TDA2003A") {
          // IN+ over 150 kΩ to the bias, 0.479 of the supply (6.9 V of 14.4 V) through 52.1k / 47.9k
          const b = alloc();
          out.push({ id: c.id + "#rb1", kind: "R", nodes: [net("V+"), b], r: 52.1e3 }, { id: c.id + "#rb2", kind: "R", nodes: [b, vneg], r: 47.9e3 }, { id: c.id + "#ri", kind: "R", nodes: [net("+"), b], r: 150e3 });
        }
        if (c.params.model === "LM386") {
          // the input pins over 50 kΩ to ground; the difference, raised on the bias (pin 7, half of
          // V+ through 2 × 50 kΩ), drives the amplifier, whose feedback (28.36 kΩ to pin 1, 1.35 kΩ
          // on to pin 8, 142.5 Ω to the bias) makes the datasheet's gains: 20, or 200 with pins 1 and 8 bypassed
          const p = alloc(), byp = net("BYP");
          out.push({ id: c.id + "#rip", kind: "R", nodes: [net("+"), vneg], r: 50e3 }, { id: c.id + "#rin", kind: "R", nodes: [net("-"), vneg], r: 50e3 });
          out.push({ id: c.id + "#rb1", kind: "R", nodes: [net("V+"), byp], r: 50e3 }, { id: c.id + "#rb2", kind: "R", nodes: [byp, vneg], r: 50e3 });
          out.push({ id: c.id + "#e", kind: "E", nodes: [p, byp, net("+"), net("-")], gain: 1 });
          out.push({ id: c.id + "#rf", kind: "R", nodes: [net("OUT"), net("G1")], r: 28357.5 }, { id: c.id + "#rg1", kind: "R", nodes: [net("G1"), net("G8")], r: 1350 }, { id: c.id + "#rg2", kind: "R", nodes: [net("G8"), byp], r: 142.5 });
          amp(p, net("G1"));
          return;
        }
        amp(net("+"), net("-"));
        if (c.params.model === "LM3886") {
          // the mute pin 2.6 V below GND through 1 kΩ: the current drawn from it reads as #mute's
          const g = net("GND"), mid = alloc();
          out.push({ id: c.id + "#mute", kind: "V", nodes: [g, mid], v: 2.6 }, { id: c.id + "#rm", kind: "R", nodes: [mid, net("MUTE")], r: 1e3 });
          out.push({ id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9 });
        }
        if (c.params.model === "TDA7265") {
          // pin 5 over 100 kΩ to +VS (left open: stand-by, as the chip is)
          out.push({ id: c.id + "#rmu", kind: "R", nodes: [net("MUTE"), net("V+")], r: 100e3 }, { id: c.id + "#lg", kind: "R", nodes: [net("GND"), 0], r: 1e9 });
        }
        if (MW15(c.params.model)) {
          // the mute and standby inputs over 100 kΩ to GND (low, muted, when left open); the bootstrap pin over 100 kΩ to V+
          const g = net("GND");
          out.push({ id: c.id + "#rmu", kind: "R", nodes: [net("MUTE"), g], r: 100e3 }, { id: c.id + "#rsb", kind: "R", nodes: [net("STBY"), g], r: 100e3 },
            { id: c.id + "#rbs", kind: "R", nodes: [net("BOOT"), net("V+")], r: 100e3 }, { id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9 });
        }
      }
    },
    timer555: {
      // pins in pin-number order (the board's DIP-8 pads and wire pads follow it)
      name: "NE555 timer", prefix: "DA", group: "Integrated circuits", bbox: [-50, -50, 50, 50],
      defaults: { model: "NE555" },
      pins: () => [{ id: "1", x: 20, y: 50, name: "GND" }, { id: "2", x: -50, y: 20, name: "TRIG (trigger)" }, { id: "3", x: 50, y: 0, name: "OUT (output)" },
        { id: "4", x: -20, y: -50, name: "RESET" }, { id: "5", x: -20, y: 50, name: "CV (control voltage)" }, { id: "6", x: -50, y: 0, name: "THR (threshold)" },
        { id: "7", x: -50, y: -20, name: "DIS (discharge)" }, { id: "8", x: 20, y: -50, name: "VCC" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", options: [["NE555", "NE555 · bipolar timer, 4.5–16 V, DIP-8"]], wide: true }],
      info: () => "Bipolar 555 timer, pins as on the DIP-8 package. Modelled: the 5k–5k–5k divider (CV at ⅔ VCC), the trigger (⅓ VCC) and threshold (⅔ VCC) comparators, the latch, reset below 0.7 V, the output (high: VCC − 1.4 V less 3 Ω, sourcing only; low: 8 Ω, about 120 mA at most), the discharge transistor (12 Ω), and the chip's own supply current (about 3 mA at 5 V, 10 mA at 15 V). RESET has a weak pull-up, so left open it reads high. Free-running with no source to follow, it sets the simulation's cycle: the run finds its period, however slow.",
      build: (c, net, alloc, out) => {
        const p = id => net(id), lo = alloc();
        // the latch and the transistors; nodes GND, TRIG, OUT, RESET, CV, THR, DIS, VCC and the divider's lower tap
        out.push({ id: c.id, kind: "TIMER555", nodes: [p("1"), p("2"), p("3"), p("4"), p("5"), p("6"), p("7"), p("8"), lo] });
        // inside the chip (internal: not exported as parts of the circuit)
        out.push({ id: c.id + "#div1", kind: "R", nodes: [p("8"), p("5")], r: 5e3, internal: true }, { id: c.id + "#div2", kind: "R", nodes: [p("5"), lo], r: 5e3, internal: true },
          { id: c.id + "#div3", kind: "R", nodes: [lo, p("1")], r: 5e3, internal: true },
          { id: c.id + "#iq", kind: "R", nodes: [p("8"), p("1")], r: 1.7e3, internal: true },     // supply current
          { id: c.id + "#rst", kind: "R", nodes: [p("8"), p("4")], r: 33e3, internal: true });   // reset pin: 0.4 mA out of it pulled to 0 V from 15 V
      }
    },
    // a logic IC's unit (DD1.1 … DD1.4 are the gates of one package, as an op-amp's amplifiers are)
    logic: {
      name: "Logic IC", prefix: "DD", group: "Integrated circuits",
      defaults: { model: "74HC00" },
      bbox: c => logicGeom(logicIc(c)).bbox,
      pins: c => logicGeom(logicIc(c)).pins.map(p => ({ id: p.id, x: p.x, y: p.y, name: p.name, side: p.side })),
      // (a side's pins 10 apart, a counter's outputs: their numbers a size smaller, clear of the next lead up)
      pinSpots: c => { const ps = logicGeom(logicIc(c)).pins, tight = p => ps.some(q => q !== p && q.side === p.side && Math.abs(q.y - p.y) === 10) ? 7 : 9;
        return ps.map(p => p.side === "l" ? [p.id, p.x + 4, p.y, 0, -1, tight(p)] : p.side === "r" ? [p.id, p.x - 4, p.y, 0, -1, tight(p)] : p.side === "t" ? [p.id, p.x, p.y + 4, 1, 0] : [p.id, p.x, p.y - 4, 1, 0]); },
      pinNumbers: c => logicPinNumbers(logicIc(c), logicUnit(c)),
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(LOGIC_ICS).map(([k, m]) => [k, `${k} · ${m.use}`, LOGIC_FAMS[m.fam].name]) }],
      info: c => {
        const m = logicIc(c), F = LOGIC_FAMS[m.fam], u = logicUnit(c), n = m.units.length, nums = logicPinNumbers(m, u), base = c.label && c.label.includes(".") ? c.label.slice(0, c.label.lastIndexOf(".")) : c.label || "DD1";
        const what = { nand: "NAND gate", nor: "NOR gate", and: "AND gate", or: "OR gate", xor: "XOR gate", inverter: "inverter", dff: "D flip-flop", counter: "counter", johnson: "counter", sr595: "shift register", shreg: m.what || "shift register" }[m.kind];
        return `${c.params.model} (${m.use}), ${F.name}, DIP-${m.pkg}: supply ${F.vmin}–${F.vmax} V on pins ${nums.VCC} and ${nums.GND}. `
          + (n > 1 ? `This is ${what} ${u} of ${n}: name the others ${base}.1 … .${n} to put them in one package, and wire the supply on each. ` : "")
          + `Its logic runs in Analyze ▾ Transient (logic simulator, delays ${fmtEng(m.tpd, "s")}${m.stage ? `, ${fmtEng(m.stage, "s")} more per stage` : ""}); the other analyses hold the state it starts in. `
          + `Inputs switch at ${m.schmitt ? `${Math.round(F.st[1] * 100)} % of the supply rising and ${Math.round(F.st[0] * 100)} % falling (Schmitt trigger)` : "half the supply"}, with ${fmtEng(F.cin, "F")} and clamp diodes to the rails; outputs swing rail to rail through ${F.rout} Ω in ${fmtEng(F.tt, "s")}. `
          + (m.kind === "dff" ? (m.lowSR ? "PRE and CLR are active low: tie them high when not used. " : "S and R are active high: tie them low when not used. ") : "")
          + (m.kind === "counter" ? "It counts on the clock's falling edge; MR high clears it. " : "")
          + (m.kind === "johnson" ? "It counts on the clock's rising edge while CE is low; RST high returns it to Q0. " : "")
          + (m.kind === "sr595" ? "A sketch fills it with shiftOut(data, clock, MSBFIRST, value) between digitalWrite(latch, LOW) and digitalWrite(latch, HIGH): DS is the data pin, SHCP the clock, STCP the latch; the first bit sent ends on Q7. MR (low clears the shift stages) goes to the supply and OE (low: outputs on, high: they let go) to ground when not used; Q7S feeds the next chip's DS. Each output gives or takes up to 6 mA at 5 V within the logic levels, 35 mA at most, 70 mA for the chip. "
            : "")
          + (m.kind === "shreg" ? SHREG_INFO[m.chip] + " " : "")
          + "Unused inputs must go to a rail: a CMOS input left open floats.";
      },
      build: (c, net, alloc, out) => {
        const m = logicIc(c), F = LOGIC_FAMS[m.fam], { ins, outs } = logicPinIds(m), g = net("GND"), v = net("VCC"), key = id => c.id + "#" + id, th = m.schmitt ? F.st : F.th;
        // an I/O pin's output has a logic net of its own: the pin's level comes back in through its input
        const okey = id => (ins.includes(id) ? key(id) + "~o" : key(id));
        // the pins: an input read against the rails, an output driven between them
        ins.forEach(id => {
          const n = net(id);
          out.push({ id: c.id + "#in" + id, kind: "ADC", nodes: [n, g, v], out: key(id), p: { lo: th[0], hi: th[1], hyst: true, rise: 0, fall: 0 }, internal: true });
          out.push({ id: c.id + "#ci" + id, kind: "C", nodes: [n, g], c: F.cin, internal: true });
          out.push({ id: c.id + "#dl" + id, kind: "D", nodes: [g, n], is: 1e-15, n: 1, internal: true }, { id: c.id + "#dh" + id, kind: "D", nodes: [n, v], is: 1e-15, n: 1, internal: true });
        });
        const od = logicPinIds(m).od || [];
        outs.forEach(id => {
          const mid = alloc();
          if (od.includes(id)) {
            // an open-drain DMOS output: on, its rDS(on) to ground; off, open; the body diode from ground and the
            // clamp (an avalanche at V(BR)DSX) that takes an inductive load's kick
            const k = net(id), m1 = alloc(), m2 = alloc();
            out.push({ id: c.id + "#o" + id, kind: "DAC", nodes: [mid, g, v], in: okey(id), p: { trise: m.ttd, tfall: m.ttd, tri: true }, internal: true },
              { id: c.id + "#ro" + id, kind: "R", nodes: [mid, k], r: m.rds, internal: true },
              { id: c.id + "#bd" + id, kind: "D", nodes: [g, k], is: 1e-12, n: 1.2, internal: true },
              { id: c.id + "#cz" + id, kind: "R", nodes: [k, m1], r: 2, internal: true }, { id: c.id + "#cd" + id, kind: "D", nodes: [m1, m2], is: 1e-14, n: 1, internal: true },
              { id: c.id + "#cv" + id, kind: "V", nodes: [m2, g], v: m.vclamp - 0.6, internal: true }, { id: c.id + "#lk" + id, kind: "R", nodes: [k, g], r: 50e6, internal: true });
            return;
          }
          const tri = (m.kind === "sr595" && id !== "Q7S") || (m.chip === "4094" && /^Q\d$/.test(id)) || /^IO\d$/.test(id) || (isBufChip(m) && !od.length);
          out.push({ id: c.id + "#o" + id, kind: "DAC", nodes: [mid, g, v], in: okey(id), p: tri ? { trise: F.tt, tfall: F.tt, tri: true } : { trise: F.tt, tfall: F.tt }, internal: true });
          out.push({ id: c.id + "#ro" + id, kind: "R", nodes: [mid, net(id)], r: F.rout, internal: true });
        });
        const d = m.tpd;
        if (m.kind === "dff") out.push({ id: c.id, kind: "DIG", type: "dff", in: ins.map(key), out: outs.map(key), inv: { in: [false, false, !!m.lowSR, !!m.lowSR], out: [false, false] }, p: { clk_delay: d, set_delay: d, reset_delay: d, rise_delay: 0, fall_delay: 0, ic: 0 } });
        else if (m.kind === "counter") out.push({ id: c.id, kind: "DIG", type: "counter", in: ins.map(key), out: outs.map(key), p: { delay: d, stage: m.stage, reset_delay: d, edge: "fall" } });
        else if (m.kind === "johnson") out.push({ id: c.id, kind: "DIG", type: "johnson", in: ins.map(key), out: outs.map(key), p: { delay: d } });
        else if (m.kind === "shreg") out.push({ id: c.id, kind: "DIG", type: "shreg", in: ins.map(key), out: outs.map(okey), p: { chip: m.chip, delay: d, pdelay: m.pdelay, sdelay: m.sdelay, edelay: m.edelay, ndelay: m.ndelay } });
        else if (m.kind === "sr595") out.push({ id: c.id, kind: "DIG", type: "sr595", in: ins.map(key), out: outs.map(key), inv: { in: [false, false, false, true, true], out: outs.map(() => false) }, p: { delay: d } });
        else out.push({ id: c.id, kind: "DIG", type: m.kind, in: ins.map(key), out: outs.map(key), p: { rise_delay: d, fall_delay: d } });
        // a gigohm from each supply pin to ground: a unit left unwired does not float
        out.push({ id: c.id + "#lv", kind: "R", nodes: [v, 0], r: 1e9, internal: true }, { id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9, internal: true });
      }
    },
    // a logic source: a clock or a bit pattern (the logic simulator's), at set levels behind its
    // output resistance: what a microcontroller's pin or a pulse generator gives a circuit
    logicsrc: {
      name: "Logic source", prefix: "G", group: "Sources", bbox: [-16, -30, 16, 30],
      defaults: { wave: "clock", freq: 1000, duty: 50, td: 0, bits: "10110010", tbit: 1e-3, rep: "yes", vlo: 0, vhi: 5, tr: 10e-9, rs: 50 },
      pins: () => [{ id: "+", x: 0, y: -30, name: "output" }, { id: "-", x: 0, y: 30, name: "common" }],
      value: c => (c.params.wave === "clock" ? `${fmtEng(c.params.freq, "Hz")} ${fmtEng(c.params.vhi, "V")}` : `${String(c.params.bits || "").slice(0, 8)}${String(c.params.bits || "").length > 8 ? "…" : ""}`),
      fields: [
        { key: "wave", label: "Output", kind: "select", options: [["clock", "Clock"], ["pattern", "Bit pattern"]] },
        { key: "freq", label: "Frequency", unit: "Hz", kind: "eng", when: c => c.params.wave === "clock" },
        { key: "duty", label: "Duty cycle", unit: "%", kind: "number", min: 1, max: 99, dflt: 50, when: c => c.params.wave === "clock" },
        { key: "bits", label: "Bits (0, 1, x)", kind: "text", wide: true, placeholder: "10110010", check: v => /^[01xX]+$/.test(String(v).replace(/[\s_]/g, "")), when: c => c.params.wave === "pattern" },
        { key: "tbit", label: "Bit time", unit: "s", kind: "eng", when: c => c.params.wave === "pattern" },
        { key: "rep", label: "Repeat", kind: "select", options: [["yes", "Yes: start again"], ["no", "No: hold the last bit"]], when: c => c.params.wave === "pattern" },
        { key: "td", label: "Delay", unit: "s", kind: "eng", zero: true },
        { key: "vlo", label: "Low level", unit: "V", kind: "eng", signed: true, zero: true },
        { key: "vhi", label: "High level", unit: "V", kind: "eng", signed: true, zero: true },
        { key: "tr", label: "Rise and fall time", unit: "s", kind: "eng" },
        { key: "rs", label: "Output resistance", unit: "Ω", kind: "eng" }],
      info: c => (c.params.wave === "clock"
        ? `A clock of ${fmtEng(c.params.freq, "Hz")}, high ${Math.round(+c.params.duty || 50)} % of each period, from the delay on.`
        : "The bits one after another, a bit time each, from the delay on (x: undefined, half way between the levels).")
        + " The + pin is the output, the - pin its common. It plays in Analyze ▾ Transient (low before the delay); the other analyses hold its level at the start.",
      build: (c, net, alloc, out) => {
        const p = c.params, mid = alloc(), k = c.id + "#d", t = Math.max(+p.tr || 0, 1e-12);
        if (p.wave === "pattern") out.push({ id: c.id + "#gen", kind: "DIG", type: "pattern", in: [], out: [k], p: { bits: String(p.bits || "0").replace(/[\s_]/g, "").toLowerCase(), tbit: Math.max(+p.tbit || 1e-3, 1e-12), delay: Math.max(+p.td || 0, 0), repeat: p.rep !== "no" }, internal: true });
        else { const f = Math.max(+p.freq || 1, 1e-6); out.push({ id: c.id + "#gen", kind: "DIG", type: "clock", in: [], out: [k], p: { period: 1 / f, duty: Math.min(0.99, Math.max(0.01, (+p.duty || 50) / 100)), delay: Math.max(+p.td || 0, 0) }, internal: true }); }
        out.push({ id: c.id, kind: "DAC", nodes: [mid, net("-")], in: k, p: { lo: +p.vlo || 0, hi: +p.vhi || 0, trise: t, tfall: t } });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("+"), mid], r: Math.max(+p.rs || 0, 1e-3) });
      }
    },
    // a display module (sim-lcd.js): a character LCD (HD44780, on its 16-pin header or an I²C backpack),
    // a graphic LCD (ST7920, KS0108, PCD8544) or an OLED (SSD1306, SH1106); its controller reads its pins
    lcd: {
      name: "Display module (LCD, OLED)", prefix: "HG", group: "Displays",
      defaults: { model: "1602", iface: "par", backlight: "blue", addr: "27" },
      bbox: c => lcdGeom(c).bbox,
      pins: c => lcdGeom(c).pins.map(p => ({ id: p.id, x: p.x, y: p.y, name: p.name })),
      value: c => { const m = lcdModel(c); return m.kind === "char" ? `LCD ${m.title}${c.params.iface === "i2c" ? " I²C" : ""}` : m.title; },
      fields: [
        { key: "model", label: "Model", kind: "select", wide: true, options: () => root.TubeLcd.ORDER.map(k => { const m = root.TubeLcd.MODELS[k]; return [k, m.kind === "char" ? `Character LCD ${m.title} · ${m.use}` : `${m.title} · ${m.use}`]; }) },
        { key: "iface", label: "Interface", kind: "select", wide: true, options: [["par", "16-pin header (4-bit or 8-bit bus)"], ["i2c", "I²C backpack (PCF8574): SDA, SCL"]], when: c => lcdModel(c).kind === "char" },
        { key: "addr", label: "I²C address", kind: "select", wide: true, options: c => (lcdModel(c).kind === "char" ? [["27", "0x27 (PCF8574, A0–A2 open)"], ["20", "0x20 (PCF8574, A0–A2 bridged)"], ["3f", "0x3F (PCF8574A, A0–A2 open)"], ["38", "0x38 (PCF8574A, A0–A2 bridged)"]] : [["3c", "0x3C (SA0 low, as sold)"], ["3d", "0x3D (SA0 high)"]]),
          when: c => (lcdModel(c).kind === "char" && c.params.iface === "i2c") || !!lcdModel(c).oled },
        { key: "backlight", label: "Backlight", kind: "select", wide: true, options: () => [["blue", "Blue, white letters (white LED, own 100 Ω)"], ["yg", "Yellow-green (LED 4.2 V, needs a series resistor)"], ["none", "None (reflective)"]], when: c => lcdModel(c).kind === "char" }],
      info: c => {
        const m = lcdModel(c), p = c.params, i2c = m.kind === "char" && p.iface === "i2c";
        const run = " What it shows is drawn on its glass: after Simulate, the picture the sketch has made when it first waits in loop(); after a Transient run, the last picture, and under Animate the run played back in real time. Its controller is read from its pins as the real one reads them, so it works from a sketch (LiquidCrystal, LiquidCrystal_I2C, Adafruit_SSD1306, Adafruit_PCD8544, U8g2) or from logic.";
        if (m.kind === "char") {
          const bl = (p.backlight || "blue") === "blue" ? "The blue module's white backlight has its own 100 Ω: A to +5 V and K to ground light it (about 18 mA)." : p.backlight === "yg" ? `The yellow-green backlight is LEDs of about 4.2 V and ${Math.round(m.blYg * 1000)} mA with no resistor of their own: feed A from 5 V through ${Math.round(0.8 / m.blYg)} Ω or more.` : "No backlight: A and K are left open.";
          const addr = { 27: "0x27", 20: "0x20", "3f": "0x3F", 38: "0x38" }[p.addr || "27"] || "0x27";
          return `Character LCD ${m.title}, HD44780-compatible (${m.use}), 5×8 dots, the ROM's own font (A00: ASCII with ¥ for \\, arrows at 7E and 7F, katakana from A0, ° at DF) and 8 characters of your own (createChar). VDD 4.5–5.5 V, about 1.5 mA. ` +
            (i2c ? `On an I²C backpack (PCF8574) at ${addr}: GND, VCC (5 V), SDA, SCL, with 4.7 kΩ pull-ups and the contrast trimmer on the backpack; P3 switches the backlight (lcd.backlight()). Use LiquidCrystal_I2C lcd(${addr}, ${m.cols}, ${m.rows}). `
              : `Contrast: the liquid crystal sees VDD − V0, best about 4.7 V: V0 to ground through about 1 kΩ, or a 10 kΩ pot from VDD to ground with its wiper on V0 (V0 has about 10 kΩ of the module's bias divider to VDD; left open, nothing shows). RS, R/W and DB0–DB7 have pull-ups of about 40 kΩ (125 µA); tie R/W to ground to only write. ${bl} `) +
            "Timing: E latches the bus as it falls; each instruction or character takes 37 µs and clear or home 1.52 ms, and a write while the controller is busy is lost (Checks say so). A module still in one-line mode after power-up shows a row of blocks when the contrast is high." + run;
        }
        if (m.ctl === "st7920") return `128×64 graphic LCD with an ST7920 (2.7–5.5 V, about 2 mA): a text mode of 4 lines of 16 characters and a graphic RAM shown over it. PSB high (left open: the module's pull-up) takes the parallel bus RS, R/W, E, DB0–DB7; PSB low the 3-wire serial bus: CS on RS (high while sending), SID on R/W, SCLK on E (U8g2's ST7920 SW_SPI). RST low resets it. V0 open leaves the module's own contrast trimmer; wired, V0 sets the LCD voltage (best about 4.6 V). The blue backlight on BLA and BLK has its own resistor (about 30 mA from 5 V). Each instruction takes 72 µs, clear 1.6 ms. VOUT (the voltage doubler) is not modelled.` + run;
        if (m.ctl === "ks0108") return `128×64 graphic LCD with two KS0108 controllers, each driving a 64×64 half: CS1 the left one, CS2 the right one (both select on ${m.csHigh ? "high" : "low"} on this module). D/I 0 instruction, 1 data; E latches the bus as it falls; RST low resets. VDD 4.75–5.25 V, about 2.5 mA. Contrast: VDD − V0 about 9.5 V, from the module's own −10 V on VEE: a 10–20 kΩ pot from VEE to ground (or VDD) with its wiper on V0; left open, nothing shows. Backlight A, K: LEDs of 4.2 V, ${m.csHigh ? "its own resistor from 5 V" : "about 160 mA: feed A through a resistor"}.` + run;
        if (m.ctl === "pcd8544") return "84×48 graphic LCD (Nokia 5110 module) with a PCD8544: VCC 2.7–3.3 V (7 V the absolute maximum), 240 µA, logic at its own supply (5 V on its pins needs a level shifter or 10 kΩ series resistors). SPI: CE low while a byte is sent, D/C 0 command 1 data, DIN read as CLK rises, up to 4 MHz. RST must pulse low after power-up, or it ignores everything. Contrast by command: VLCD = 3.06 V + 0.06 V × Vop (setContrast). BL high lights its four white LEDs through the module's resistors." + run;
        const addr = (p.addr || "3c") === "3d" ? "0x3D" : "0x3C";
        return `${m.title}: ${m.w}×${m.h} OLED on I²C at ${addr} (GND, VCC 3.3–5 V through the module's 3.3 V regulator, SCL, SDA with 4.7 kΩ pull-ups to 3.3 V). ${m.ctl === "sh1106" ? "The SH1106 keeps 132 columns of memory and shows columns 2–129; it has page addressing only, so a sketch written for the SSD1306 draws a garbled picture: use U8G2_SH1106_128X64_NONAME_F_HW_I2C or Adafruit_SH1106G. Its DC-DC converter is on from reset." : "The panel lights only once the charge pump is switched on (8D 14: begin(SSD1306_SWITCHCAPVCC, 0x3C)); 128×32 modules want COM pins 02, 128×64 ones 12, or every other line goes missing."} Current: about 11.5 mA for the panel plus 11.6 mA at all dots lit (17.3 mA at half, the UG-2864HSWEG01 figures).` + run;
      },
      build: (c, net, alloc, out, ctx) => {
        const m = lcdModel(c), p = c.params, ids = lcdPinIds(c), wired = id => net(id) !== undefined && (!ctx || !ctx.wired || ctx.wired(id)), in_ = id => ({ id: c.id + "#" + id, internal: true });
        const gK = ids.includes("VSS") ? "VSS" : "GND", vK = ids.includes("VDD") ? "VDD" : "VCC", g = net(gK), v = net(vK);
        if (g === undefined || v === undefined) return;
        out.push(Object.assign(in_("lg"), { kind: "R", nodes: [g, 0], r: 1e9 }), Object.assign(in_("lv"), { kind: "R", nodes: [v, g], r: 10e6 }));
        const R = (id, a, b, r) => out.push(Object.assign(in_(id), { kind: "R", nodes: [a, b], r }));
        const led = (id, a, k, sp) => { if (!sp || a === undefined || k === undefined) return; const nvt = (sp.vf > 3.5 ? 4 : 2) * 0.025852, mid = alloc(); out.push(Object.assign(in_(id), { kind: "D", nodes: [a, mid], is: sp.i / Math.exp(sp.vf / nvt), n: nvt / 0.025852 })); R(id + "r", mid, k, Math.max(sp.r || 0, 0.5)); };
        const sp = root.TubeLcd.blSpec(m, p), i2c = m.kind === "char" ? p.iface === "i2c" : !!m.oled;
        // the inputs: the HD44780's pull-up MOS (125 µA: about 40 kΩ), the others' leakage
        ids.forEach(id => {
          if (id === gK || id === vK || !wired(id)) return;
          if (m.kind === "char" && !i2c && /^(RS|RW|D\d)$/.test(id)) R("pu" + id, net(id), v, 40e3);
          else if (!/^(A|K|BLA|BLK|BL|V0|VEE|VOUT|NC|SDA|SCL)$/.test(id)) R("lk" + id, net(id), g, 10e6);
        });
        if (m.kind === "char" && !i2c) {
          // V0 into the module's bias divider (about 10 kΩ to VDD); the backlight
          if (wired("V0")) R("v0", net("V0"), v, 10e3);
          led("bl", net("A"), net("K"), sp);
        }
        if (m.kind === "char" && i2c) { R("pus", net("SDA"), v, 4.7e3); R("puc", net("SCL"), v, 4.7e3); }
        if (m.ctl === "st7920") { if (wired("V0")) R("v0", net("V0"), g, 100e3); led("bl", net("BLA"), net("BLK"), sp); }
        if (m.ctl === "ks0108") {
          // the module's own −10 V (VEE: twice VDD below ground, behind 1 kΩ), V0 into the bias divider
          const mid = alloc(); out.push(Object.assign(in_("vee"), { kind: "E", nodes: [mid, g, v, g], gain: -2 })); if (net("VEE") !== undefined) R("veer", mid, net("VEE"), 1e3); else R("veer", mid, g, 1e6);
          if (wired("V0")) R("v0", net("V0"), v, 20e3);
          led("bl", net("A"), net("K"), sp);
        }
        if (m.ctl === "pcd8544") led("bl", net("BL"), g, sp);
        if (m.oled) {
          // the module's 3.3 V regulator (662K) and the I²C pull-ups to its output
          const o = alloc();
          out.push(Object.assign(in_("ldo"), { kind: "REG", nodes: [v, o, g], model: regModel({ adj: 0, pol: 1, vref: 3.3, iq: 1e-4, line: 3e-4, g: 100, ilim: 0.2, vdo: 0.25, vsat: 0.2 }) }));
          R("ldol", o, g, 100e3); R("pus", net("SDA"), o, 4.7e3); R("puc", net("SCL"), o, 4.7e3);
        }
        const keys = ids.filter(id => id !== gK && id !== vK && net(id) !== undefined);
        out.push({ id: c.id, kind: "DISP", model: m.id, opt: { iface: p.iface, addr: p.addr, backlight: p.backlight }, nodes: [g, v, ...keys.map(k => net(k))], keys, wired: keys.map(k => wired(k)) });
      }
    },
    // a microcontroller board with its sketch (mcu-boards.js, mcu-sketch.js): the pins as the board
    // prints them, the sketch run by the simulation (sim-digital.js MCU)
    mcu: {
      name: "Microcontroller board", prefix: "A", group: "Microcontroller boards",
      defaults: { board: "uno", power: "usb", code: MCU_BLINK },
      bbox: c => mcuGeom(mcuBoard(c)).bbox,
      pins: c => mcuGeom(mcuBoard(c)).pins.map(p => ({ id: p.id, x: p.x, y: p.y, name: p.name })),
      value: c => mcuBoard(c).chip,
      partNo: c => mcuBoard(c).mpn,
      fields: [
        { key: "name", label: "Name", kind: "text", wide: true, placeholder: "what this board does (Protection, Display…)" },
        { key: "board", label: "Board", kind: "select", wide: true, options: () => root.McuBoards.list.map(b => [b.id, b.bare ? b.name : `${b.name} · ${b.chip}, ${b.elec.vcc} V`, b.group]) },
        { key: "power", label: "Powered from", kind: "select", wide: true, get: c => (mcuBoard(c).power.usb ? c.params.power : "ext"),
          options: c => { const W = mcuBoard(c).power, own = `The circuit (${W.rails.filter(r => r !== "VBUS" && !(W.aux || []).includes(r) && (r === W.vcc || !W.regs.some(q => q.out === r))).join(" or ")} pin)`; return W.usb ? [["usb", "USB (5 V from the computer)"], ["ext", own]] : [["ext", own]]; } },
        { key: "code", label: "Sketch", kind: "code", wide: true }],
      info: c => {
        const B = mcuBoard(c), E = B.elec, W = B.power, A = B.arch, mA = v => Math.round(v * 1000);
        const names = l => l.map(k => B.pinName(k).replace(/^(D|IO|GP)(?=\d)/, "")), list = l => (l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}` : l[0]);
        const strap = B.pins.filter(q => q.strap).map(q => q.key), inOnly = B.pins.filter(q => !q.out && !q.analogOnly).map(q => q.key);
        let adc, pwm, more = "";
        if (A === "avr") {
          const slow = Object.keys(B.pwm).filter(k => !B.pwm[k].fast), fast = Object.keys(B.pwm).filter(k => B.pwm[k].fast);
          adc = `analogRead() gives 0 to 1023 over 0 to ${E.vcc} V (or AREF)`;
          pwm = !slow.length ? `analogWrite() is ${Math.round(B.pwm[fast[0]].f)} Hz PWM on ${list(names(fast))}` : `analogWrite() is ${Math.round(B.pwm[slow[0]].f)} Hz PWM on pins ${list(names(slow))} and ${Math.round(B.pwm[fast[0]].f)} Hz on ${list(names(fast))}`;
          if (B.tiny) { adc = `analogRead() gives 0 to 1023 over 0 to the supply on PB2 (A1), PB4 (A2) and PB3 (A3)`; more = "In the sketch pin n is PBn (ATTinyCore's numbers). Serial is the core's software port, TX on PB0 and RX on PB1; Wire takes PB0 (SDA) and PB2 (SCL); attachInterrupt(0, …) is PB2. 512 bytes of EEPROM. "; }
          if (B.bare) more += `A bare chip: no regulator, no USB and no LED. It wants 100 nF from VCC to ground at its pins${B.tiny ? "" : ", AVCC joined to VCC"}, and 10 kΩ from RESET to VCC is usual. ${B.bare.xtal ? `Its clock is a ${B.bare.xtal / 1e6} MHz crystal between XTAL1 and XTAL2 with 22 pF from each to ground (Passive › Crystal): without it the sketch does not start. ` : `Its clock is the chip's own ${B.fcpu / 1e6} MHz oscillator, a few percent off: fine for delay(), loose for long times and fast serial. `}The sketch goes in through a programmer (USBasp, or an Arduino as ISP) on RESET, ${B.tiny ? "PB0, PB1 and PB2" : "D11, D12 and D13"}, with ${B.bare.core} in the Arduino IDE. `;
        } else if (A === "esp32") {
          adc = `analogRead() gives 0 to 4095 over about ${B.adc.att[3][0] || 0} to ${B.adc.att[3][1]} V (11 dB attenuation)`;
          pwm = "PWM is ledcAttach() and ledcWrite()" + (B.dac.length ? `, GPIO ${list(names(B.dac))} have a DAC (dacWrite)` : "");
          more = (inOnly.length ? `GPIO ${list(names(inOnly))} are inputs only; ` : "") + `GPIO ${list(names(strap))} set the chip's start-up mode, so keep loads off them at reset. Wi-Fi joins a made-up network: the page of a web-server sketch shows in the Code tab (Web page). Bluetooth calls answer but send nothing. `;
        } else if (A === "esp8266") {
          adc = "analogRead(A0) gives 0 to 1023 over 0 to 3.2 V, the board's only analogue input";
          pwm = "analogWrite() is 1 kHz PWM on any pin, 0 to 255 (analogWriteRange, analogWriteFreq)";
          more = "D3, D4 and D8 set the chip's start-up mode (the board holds them with its own resistors): keep loads off them at reset. Wi-Fi joins a made-up network: the page of a web-server sketch shows in the Code tab (Web page). ";
        } else if (A === "rp2040") {
          adc = "analogRead() gives 0 to 1023 over 0 to 3.3 V on GP26 to GP28 (analogReadResolution(12) for 0 to 4095)";
          pwm = "analogWrite() is 1 kHz PWM on any pin, 0 to 255 (analogWriteRange, analogWriteFreq)";
          more = "The sketch is the one of the Arduino core for the Pico (Earle Philhower's). ";
        } else {
          adc = "analogRead() gives 0 to 1023 over 0 to 5 V (analogReadResolution(14) for 0 to 16383)";
          pwm = `analogWrite() is 490 Hz PWM on pins ${list(names(B.aw.pins))}, and a true analogue voltage on A0, its DAC`;
        }
        const vin = W.vin ? W.rails.filter(r => r === W.vin.pin).map(r => `Feed ${r} with ${W.vin.min} to ${W.vin.max} V`)[0] : null;
        const er = W.regs.find(r => r.ext);
        const feed = B.bare ? `Feed its VCC pin with ${B.bare.vmin} to ${B.bare.vmax} V (this entry takes ${E.vcc} V). ` : !W.usb && !W.regs.length ? `Feed its ${W.vcc} pin with ${E.vcc} V. ` : vin ? `${vin}${er ? `, or the ${er.out} pin with ${er.v} V` : ""}. ` : `Without USB, feed its ${W.usbTo} pin with 5 V. `;
        return `${B.name} (${B.chip}): ${E.vcc} V pins, ${mA(E.pinRated)} mA a pin${E.pinMax > E.pinRated ? ` (${mA(E.pinMax)} mA is its limit)` : ""}${E.total ? `, ${mA(E.total)} mA for all pins together` : ""}. `
          + "Its sketch runs in Analyze ▾ Transient, on the simulation's own clock: delay(), millis(), the pins, analogRead() of the circuit's voltages, PWM and Serial. The other analyses hold the pins as the sketch has them when it first waits in loop(), a PWM pin at its average. "
          + `${adc}, ${pwm}. ${feed}${more}`
          + (E.vcc < 4 ? `A pin stands ${(E.vcc + E.vmax).toFixed(1)} V at most: 5 V on a pin damages the chip. ` : "")
          + "Display libraries run as the real ones do (Wire, LiquidCrystal, LiquidCrystal_I2C, Adafruit_SSD1306, Adafruit_SH1106G, Adafruit_PCD8544, U8g2), driving the display parts pin by pin. Not modelled: interrupts, timers set by hand, servos (they come in a later version). Modelled: each pin's output resistance, pull-up, thresholds and protection diodes, the regulators, the chip's own current, interrupts at the pin's threshold" + (A === "esp32" ? ", the timers" : B.ports ? ", the timers and port registers" : "") + ", Servo and EEPROM" + (B.low ? ", sleep (the current asleep, the watchdog, waking)" : "") + ". Not modelled: the libraries for displays and sensors (they come in a later version)"
          + (A === "avr" && !B.ports ? `, the ${B.chip}'s registers (those of the ATmega328P and the ATtiny85 are)` : "") + (W.link ? "; the buck-boost converter is taken as a low-drop regulator, so below 3.4 V on VSYS the simulation gives less than the real board" : "") + ".";
      },
      build: (c, net, alloc, out, ctx) => {
        const B = mcuBoard(c), G = mcuGeom(B), P = B.power, E = B.elec, wired = id => !ctx || !ctx.wired || ctx.wired(id), in_ = id => ({ id: c.id + "#" + id, internal: true });
        const g = net("GND"), vcc = net(P.vcc);
        // a gigohm to ground: a board left unwired does not float
        out.push(Object.assign(in_("lg"), { kind: "R", nodes: [g, 0], r: 1e9 }));
        P.leak.forEach(id => out.push(Object.assign(in_(id === "5V" ? "l5" : "l" + id), { kind: "R", nodes: [net(id), g], r: 1e6 })));
        // USB: 5 V (less a diode on the boards that have one) behind the cable and the fuse
        if (P.usb && c.params.power !== "ext") { const u = alloc(); out.push(Object.assign(in_("usb"), { kind: "V", nodes: [u, g], v: P.usb }), Object.assign(in_("usbr"), { kind: "R", nodes: [u, net(P.usbTo)], r: P.usbR })); }
        // a Schottky diode from the USB supply to the board's own (the Pico's VBUS to VSYS)
        if (P.link) out.push(Object.assign(in_(P.link.id), { kind: "D", nodes: [net(P.link.from), net(P.link.to)], is: 1e-6, n: 1.05 }));
        const reg = (id, i, o, r) => out.push(Object.assign(in_(id), { kind: "REG", nodes: [i, o, g], model: regModel({ adj: 0, pol: 1, vref: r.v, iq: r.iq ? r.iq / 2 : 5e-3, rdiv: r.iq ? r.v / (r.iq / 2) : 0, line: 3e-4, g: 100, ilim: r.max * 1.3, vdo: r.drop, vsat: 0.3 }) }));
        // each regulator with the capacitor the board has at its output (1 µF taken): with it the output follows its
        // input in time when the supply comes up from nothing, and the solver is not asked for a jump
        P.regs.forEach(r => { if (!r.ext || (net(r.in) !== undefined && wired(r.in))) { reg(r.id, net(r.in), net(r.out), r); out.push(Object.assign(in_(r.id + "c"), { kind: "C", nodes: [net(r.out), g], c: 1e-6 })); } });
        // the chip's own current, the reset pull-up
        out.push(Object.assign(in_("iq"), { kind: "R", nodes: [vcc, g], r: E.vcc / E.idle }));
        const rst = net(G.rst), aref = net("AREF");
        out.push(Object.assign(in_("rst"), { kind: "R", nodes: [vcc, rst], r: B.bare ? B.bare.rst : 10e3 }));
        // a bare chip: AVCC and VCC meet inside through a few ohms; the crystal's pins have only their own picofarads
        (P.aux || []).forEach(id => out.push(Object.assign(in_("a" + id), { kind: "R", nodes: [vcc, net(id)], r: 10 })));
        const xt = B.sym.more ? B.sym.more.map(id => net(id)) : null;
        if (xt) xt.forEach((n, k) => out.push(Object.assign(in_("x" + k), { kind: "R", nodes: [n, g], r: 1e9 }), Object.assign(in_("xc" + k), { kind: "C", nodes: [n, g], c: 8e-12 })));
        // the board's own resistors on its pins (start-up levels, an input divider)
        (B.ext || []).forEach(x => { if (net(x.a) !== undefined && wired(x.a)) out.push(Object.assign(in_(x.id), { kind: "R", nodes: [net(x.a), x.b === "VCC" ? vcc : g], r: x.r })); });
        // the pins' protection diodes, to the supply and to ground through a few ohms each way
        const ch = alloc(), cl = alloc();
        out.push(Object.assign(in_("ch"), { kind: "R", nodes: [ch, vcc], r: 5 }), Object.assign(in_("cl"), { kind: "R", nodes: [cl, g], r: 5 }));
        const keys = B.pins.map(q => q.key).filter(k => net(k) !== undefined);
        keys.forEach(k => { if (wired(k)) out.push(Object.assign(in_("dh" + k), { kind: "D", nodes: [net(k), ch], is: 1e-14, n: 1 }), Object.assign(in_("dl" + k), { kind: "D", nodes: [cl, net(k)], is: 1e-14, n: 1 })); });
        // exact AVR mode (mcu-avr.js): the board runs its built program; stale: the sketch has changed since it was built;
        // auto: without a program of the sketch as it is now, the interpreter runs the sketch (sim-digital.js)
        const avr = typeof McuAvr !== "undefined" && McuAvr.can(B.id) && McuAvr.wants(c.params) && !McuAvr.hold.has(c.id) ? McuAvr : null;
        const exact = avr ? { exact: true, auto: true, hex: c.params.hex || "", sym: c.params.sym || {}, dbg: c.params.dbg || null, stale: !!c.params.hex && c.params.hexFor !== avr.key(B.id, String(c.params.code || ""), c.params.libs) } : null;
        out.push({ ...exact, id: c.id, name: c.label || "", kind: "MCU", board: B.id, code: String(c.params.code || ""), nodes: [g, vcc, rst, aref === undefined ? g : aref, ...keys.map(k => net(k))], keys, wired: keys.map(k => wired(k)), has: { reset: wired(G.rst), aref: aref !== undefined && wired("AREF"), aux: (P.aux || []).filter(id => !wired(id)) }, xtal: xt });
      }
    },
    note: {
      name: "Text note", prefix: "", group: "Document", noLabel: true, noRotate: true,
      bbox: c => { const h = +c.params.size || 12, w = Math.max(20, String(c.params.text || "").length * h * 0.62); return [0, -h, w, 3]; },
      defaults: { text: "Note", size: "12" },
      pins: () => [],
      value: () => "",
      fields: [{ key: "text", label: "Text", kind: "text" }, { key: "size", label: "Text height", kind: "select", options: [["10", "2.5 mm"], ["12", "3 mm"], ["14", "3.5 mm"], ["20", "5 mm"]] }],
      build: () => {}
    },
    frame: {
      name: "Drawing frame + title block", prefix: "", group: "Document", noLabel: true, noRotate: true,
      bbox: c => { const g = sheetGeom(c); return [0, 0, g.W, g.H]; },
      // only the frame lines and the title block pick it up, so parts inside stay clickable
      hit: (c, x, y) => {
        const g = sheetGeom(c), lx = x - c.x, ly = y - c.y, t = 6 * MM, tb = g.tb;
        const inTb = lx >= tb.x1 && lx <= tb.x2 && ly >= tb.y1 && ly <= tb.y2;
        const nearFrame = lx >= g.fx1 - t && lx <= g.fx2 + t && ly >= g.fy1 - t && ly <= g.fy2 + t &&
          !(lx > g.fx1 + t && lx < g.fx2 - t && ly > g.fy1 + t && ly < g.fy2 - t);
        return inTb || nearFrame;
      },
      defaults: { locked: "yes", size: "A2", orient: "landscape", title: "", docno: "", rev: "A", sheet: "1/1", date: "", creator: "", approver: "", owner: "", dept: "", reference: "", doctype: "Circuit diagram", status: "Released", lang: "en" },
      pins: () => [],
      value: c => c.params.size + (c.params.orient === "portrait" ? " portrait" : ""),
      fields: [
        { key: "locked", label: "Position", kind: "select", options: [["yes", "Locked (cannot be moved or deleted)"], ["no", "Unlocked"]], wide: true },
        { key: "size", label: "Sheet size", kind: "select", options: Object.keys(SHEETS).map(k => [k, `${k} (${SHEETS[k][0]} × ${SHEETS[k][1]} mm)`]) },
        { key: "orient", label: "Orientation", kind: "select", options: [["landscape", "Landscape"], ["portrait", "Portrait"]] },
        { key: "title", label: "Title", kind: "text" }, { key: "docno", label: "Identification number", kind: "text" },
        { key: "rev", label: "Revision", kind: "text" }, { key: "sheet", label: "Sheet", kind: "text" }, { key: "date", label: "Date of issue", kind: "text" },
        { key: "creator", label: "Created by", kind: "text" }, { key: "approver", label: "Approved by", kind: "text" }, { key: "owner", label: "Legal owner", kind: "text" },
        { key: "dept", label: "Responsible department", kind: "text" }, { key: "reference", label: "Technical reference", kind: "text" },
        { key: "doctype", label: "Document type", kind: "text" }, { key: "status", label: "Document status", kind: "text" }, { key: "lang", label: "Language", kind: "text" }
      ],
      info: c => { const g = sheetGeom(c); return `IEC 61082-1 sheet: ISO 5457 frame with a ${g.cols} × ${g.rows} reference grid (columns 1–${g.cols}, rows A–${"ABCDEFGHJKLMNPRSTUVWXYZ"[g.rows - 1]}) and an ISO 7200 title block. Scale: 4 drawing units per mm (a resistor body is 7.5 × 3 mm).`; },
      build: () => {}
    },
    ground: {
      name: "Ground", prefix: "GND", group: "Ground & connectors", bbox: [-12, -2, 12, 20], noLabel: true,
      defaults: {},
      pins: () => [{ id: "G", x: 0, y: 0 }],
      value: () => "",
      fields: [],
      build: () => {}
    },
    rail: {
      name: "Power rail", prefix: "", group: "Sources", noLabel: true, bbox: [-8, -30, 8, 2],
      defaults: { name: "VCC", v: 9, shown: "" },
      pins: () => [{ id: "1", x: 0, y: 0 }],
      value: c => String(c.params.shown || "").trim() || fmtEng(c.params.v, "V"),
      fields: [{ key: "name", label: "Rail name", kind: "text" }, { key: "v", label: "Voltage", unit: "V", kind: "eng" },
        { key: "shown", label: "Shown as", kind: "text" }],
      info: () => "An ideal DC supply from its pin to ground, with no ground symbol of its own to wire. Every rail and sheet connector with the same name is one net, so the supply can be drawn wherever it is needed.",
      // one ideal source per net: the CAD's netlist keeps the first rail of each net (buildNetlist)
      build: (c, net, alloc, out) => { if (net("1") !== 0) out.push({ id: c.id, kind: "V", nodes: [net("1"), 0], v: +c.params.v || 0 }); }
    },
    // Hierarchy (cad-hier.js): a port on a sheet below, and the symbol of that sheet on the sheet
    // above. Neither is simulated: the CAD joins each port to the pin of its name on its sheet's
    // symbol (computeTopology), one instance at a time
    hport: {
      name: "Sheet port", prefix: "", group: "Ground & connectors", noLabel: true,
      bbox: c => [0, -10, 30 + 7 * String(c.params.name || "").length, 10],
      defaults: { name: "IN", dir: "in", side: "auto" },
      pins: () => [{ id: "1", x: 0, y: 0 }],
      value: c => c.params.name || "",
      fields: [{ key: "name", label: "Port name", kind: "text" }, { key: "dir", label: "Signal", kind: "select", options: [["in", "Into this sheet"], ["out", "Out of this sheet"], ["bi", "Both ways"], ["pwr", "Supply"]] },
        { key: "side", label: "On the symbol", kind: "select", options: [["auto", "Auto (in: left, out: right)"], ["L", "Left side"], ["R", "Right side"], ["T", "Top"], ["B", "Bottom"]] }],
      info: () => "A port of a hierarchical sheet: the wire here joins the pin of the same name on this sheet's symbol on the sheet above, separately for each instance (the left and right channels stay apart). Every port is a pin of the symbol; the side it sits on follows the signal's direction unless set.",
      build: () => {}
    },
    sheetsym: {
      name: "Hierarchical sheet", prefix: "", group: "Ground & connectors", noLabel: true, noRotate: true,
      bbox: c => [-4, -16, (+c.params.w || 160) + 4, (+c.params.h || 100) + 16],
      defaults: { def: "", inst: "", name: "", title: "", w: 160, h: 100, pins: [] },
      pins: c => { const w = +c.params.w || 160, h = +c.params.h || 100; return (c.params.pins || []).map(q => ({ id: q.n, name: q.n, x: q.s === "R" ? w : q.s === "L" ? 0 : +q.a, y: q.s === "T" ? 0 : q.s === "B" ? h : +q.a })); },
      value: c => c.params.title || c.params.name || "",
      fields: [{ key: "title", label: "Instance name", kind: "text" }],
      info: () => "A sheet below this one, drawn as a box: its ports are the pins on the edge. Double-click it (or Open sheet) to step in; Alt+Backspace steps back out. Each symbol is one instance with parts and designators of its own; what you change on any instance's sheet (values, parts, wires) changes on every instance.",
      build: () => {}
    },
    offsheet: {
      name: "Sheet connector", prefix: "", group: "Ground & connectors", noLabel: true,
      // the arrow plus room for the name beyond its tip (for picking)
      bbox: c => [0, -10, 26 + 7 * String(c.params.name || "").length, 10],
      defaults: { name: "+B" },
      pins: () => [{ id: "1", x: 0, y: 0 }],
      value: c => c.params.name || "",
      fields: [{ key: "name", label: "Signal name", kind: "text" }],
      info: () => "Joins every sheet connector with the same signal name, on any sheet, as if wired. Use it to carry a supply rail or a signal to another sheet; the cross-reference next to it gives the sheet and grid zone of its partners (IEC 61082-1).",
      build: () => {}
    },
    // Bus: a group of signals drawn as one thick line, named after its members (D[0..7], {L R GND}).
    // It joins nothing by itself: its members join by net labels of their names on the wires that
    // leave it (on one sheet, labels of one name are one net anyway); a sheet port or a sheet
    // symbol's pin with a bus name carries every member to the other sheet (computeTopology).
    // segs: [[x1, y1, x2, y2]] relative to the part's point; drawn with the Bus tool.
    bus: {
      name: "Bus", prefix: "", group: "Ground & connectors", noLabel: true, noRotate: true, noMirror: true,
      bbox: c => {
        const s = c.params.segs || [], xs = s.flatMap(q => [q[0], q[2]]), ys = s.flatMap(q => [q[1], q[3]]);
        if (!xs.length) return [-4, -4, 4, 4];
        const x1 = Math.min(...xs), y1 = Math.min(...ys), L = 8 + 7 * String(c.params.name || "").length;
        return [x1 - 4, y1 - 16, Math.max(Math.max(...xs) + 4, x1 + L), Math.max(...ys) + 4];
      },
      // on its line (within 5 units) or on its name, not anywhere in the box round an L-shaped bus
      hit: (c, x, y) => {
        const d = (q) => { const ax = c.x + q[0], ay = c.y + q[1], bx = c.x + q[2], by = c.y + q[3], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0; return Math.hypot(x - ax - t * dx, y - ay - t * dy); };
        const s = c.params.segs || []; if (s.some(q => d(q) <= 5)) return true;
        const f = s[0]; if (!f) return false; const nx = c.x + Math.min(f[0], f[2]), ny = c.y + Math.min(f[1], f[3]);
        return x >= nx && x <= nx + 8 + 7 * String(c.params.name || "").length && y >= ny - 16 && y <= ny;
      },
      defaults: { name: "D[0..7]", segs: [[0, 0, 100, 0]] },
      pins: () => [],
      value: c => c.params.name || "",
      fields: [{ key: "name", label: "Bus name", kind: "text" }],
      info: () => "A group of signals drawn as one line. Its name says which: D[0..7] for D0 to D7, {L R GND} for a list. A wire that ends on the bus gets its entry drawn; give the wire a net label with a member's name (right-click the bus → Take a signal does both). On one sheet labels of one name are one net anyway; a Sheet port and its sheet symbol's pin named like the bus carry every member to the other sheet.",
      build: () => {}
    },
    // Net label: names a net on its own sheet (frame). Every label of the same name on that
    // sheet (and, on a hierarchical instance's sheet, that instance only) is one net, as if
    // wired (computeTopology in cad-app.js). It does not join a sheet connector or power rail
    // of the same name on purpose (KiCad's rule): those reach every sheet, a label only its own.
    netlabel: {
      name: "Net label", prefix: "", group: "Ground & connectors", noLabel: true, noMirror: true,
      // the name is drawn upright above the point whichever way the label turns (left of it when
      // turned to face left): the box before turning that ends up round it
      bbox: c => { const L = 6 + 7 * Math.max(2, String(c.params.name || "").length); return [[-2, -14, L, 4], [-14, -L, 4, 2], [-2, -4, L, 14], [-4, -2, 14, L]][c.rot & 3]; },
      defaults: { name: "NET1" },
      pins: () => [{ id: "1", x: 0, y: 0 }],
      value: c => c.params.name || "",
      fields: [{ key: "name", label: "Net name", kind: "text" }],
      info: () => "Names the wire it sits on. Every net label with the same name on this sheet is one net, as if wired, and the name is the net's name everywhere: the probe, the board, the design rules and the exports. A label reaches only its own sheet; use a Sheet connector to reach other sheets. Double-click a wire to label it; L places one.",
      build: () => {}
    },
    // Physical connectors: where wires from off the board land. They join their pins to nothing
    // else (a jack's switch excepted), so they cost the simulation nothing; on the board they are
    // pads in the maker's pattern.
    jack: {
      name: "Jack socket", prefix: "XS", group: "Ground & connectors", bbox: [-30, -30, 14, 30],
      defaults: { kind: "TS-SW", plug: "out" },
      pins: c => {
        const j = JACKS[c.params.kind] || JACKS["TS-SW"], at = j.at || { "+": [-20, "tip"], R: [0, "ring"], "-": [20, "sleeve"], SW: [-10, "tip switch (closed with no plug)"] };
        return j.pins.map(id => ({ id, x: -30, y: at[id][0], name: at[id][1] }));
      },
      value: c => { const j = JACKS[c.params.kind] || JACKS["TS-SW"]; return j.at ? j.tag === "DC" ? "DC 2.1 mm" : j.tag === "+ −" ? "posts" : j.size === "XLR" ? c.params.kind : j.size : j.size === "RCA" ? "RCA" : j.size + " mm"; },
      fields: [{ key: "kind", label: "Kind", kind: "select", options: () => Object.entries(JACKS).map(([k, j]) => [k, j.use]), wide: true },
        { key: "plug", label: "Plug", kind: "select", options: [["out", "Nothing plugged in"], ["in", "A plug in"]], when: c => !!(JACKS[c.params.kind] || {}).sw }],
      partNo: c => (JACKS[c.params.kind] || {}).mpn || "",
      info: c => {
        const k = c.params.kind, j = JACKS[k] || JACKS["TS-SW"], dbl = " The Plug field opens it; double-click the socket to plug in or pull out.";
        if (k === "TS-SW") return "Tip +, sleeve −, and the tip's switch contact SW, which rests on the tip while nothing is plugged in (wire SW to ground and an open input is shorted, so it stays quiet)." + dbl;
        if (k === "DC21") return "A 2.1 mm DC power socket as on guitar pedals: centre pin C (negative on pedals, the Boss convention: check the adapter), sleeve S (positive), and the switch contact SW that rests on the sleeve while nothing is plugged in. Wire the battery's + to the sleeve's supply and its − to SW and ground through the switch: plugging the adapter in disconnects the battery." + dbl;
        if (k === "XLR-F" || k === "XLR-M") return `${j.mpn}, ${j.use}: pin 2 hot (+), pin 3 cold (−), pin 1 the cable's shield (to the chassis at the input or output; AES48). ${j.rating} a contact. It joins the wires from its plug to the circuit; nothing of it is simulated.`;
        if (k === "NL4") return `${j.mpn}, ${j.use}: 1+ and 1− carry the speaker (a speakON cable's usual pair), 2+ and 2− a second speaker or the other band of a bi-amped cabinet. ${j.rating} a contact; it locks, and no contact is touchable, so it is the safe speaker socket for high power. Nothing of it is simulated.`;
        if (j.at) return `${j.use}: they take ${k === "BANANA" ? "4 mm banana plugs" : "bare wire, spade lugs or 4 mm banana plugs"}, 19 mm (3/4") apart for a dual plug. They join the wires to the circuit; nothing of them is simulated.`;
        return "Tip +, ring R (stereo), sleeve −. It joins the wires from its plug to the circuit; nothing of it is simulated.";
      },
      build: (c, net, alloc, out) => {
        const j = JACKS[c.params.kind] || JACKS["TS-SW"];
        if (!j.sw) return;
        // the switch contact: 10 mΩ to the tip (the DC socket's sleeve) with no plug, open (10 GΩ, so
        // it never floats) with one
        out.push({ id: c.id + "#sw", kind: "R", nodes: [net(j.sw), net("SW")], r: c.params.plug === "in" ? 1e10 : 0.01 });
      }
    },
    iec: {
      name: "IEC mains inlet", prefix: "XP", group: "Ground & connectors", bbox: [-30, -30, 24, 30],
      defaults: {},
      pins: () => [{ id: "L", x: -30, y: -20, name: "line" }, { id: "N", x: -30, y: 0, name: "neutral" }, { id: "PE", x: -30, y: 20, name: "protective earth" }],
      value: () => "C14",
      fields: [],
      info: () => "IEC 60320 C14 inlet, chassis mounted: line, neutral and protective earth, wired to the board by their Faston tabs. Feed it from the AC mains part; PE goes to the chassis (and ground) for safety.",
      build: () => {}
    },
    xt: {
      name: "Power connector (XT)", prefix: "XP", prefixFor: c => ((XTS[c.params.model] || {}).g === "F" ? "XS" : "XP"), group: "Ground & connectors", bbox: [-30, -12, 22, 32],
      defaults: { model: "XT60PW-M" },
      pins: () => [{ id: "+", x: -30, y: 0, name: "plus" }, { id: "-", x: -30, y: 20, name: "minus" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", options: () => Object.entries(XTS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      partNo: c => (XTS[c.params.model] || {}).mpn || "",
      info: c => {
        const m = XTS[c.params.model] || XTS["XT60PW-M"], how = { cable: "On a lead, wired to the board's pads.", v: "Its solder cups go straight into the board, or it sits on a lead.", pb: "Soldered to the board, standing up.", pw: "Soldered to the board, lying flat with its mouth at the board's edge." }[m.mount];
        return `Amass ${c.params.model}: ${m.use}, ${m.a} A, ${m.v} V DC. ${m.g === "M" ? `Male: its pins go into an ${m.s} female.` : `Female: its sockets take an ${m.s} male.`}` +
          (m.spark ? " Anti-spark: a resistor in the connector precharges the load's capacitors before the main contacts meet." : "") +
          ` + and − are moulded on the housing; − is the contact at its chamfered end. ${how} Nothing of it is simulated.`;
      },
      build: () => {}
    },
    terminal: {
      name: "Terminal block", prefix: "XT", group: "Ground & connectors",
      bbox: c => [-30, -10, 14, 20 * Math.max(2, +c.params.ways || 2) - 10],
      defaults: { ways: 2, pitch: "5.08" },
      pins: c => Array.from({ length: Math.min(Math.max(+c.params.ways || 2, 2), 8) }, (_, i) => ({ id: String(i + 1), x: -30, y: i * 20 })),
      value: c => `${c.params.ways}-way ${c.params.pitch} mm`,
      fields: [{ key: "ways", label: "Ways", kind: "select", options: [2, 3, 4, 5, 6, 8].map(n => [n, n + " ways"]) },
        { key: "pitch", label: "Pitch", kind: "select", options: [["5.08", "5.08 mm (to 250 V, 10 A)"], ["7.5", "7.5 mm (mains, HT)"]] }],
      info: () => "A screw terminal block on the board (Phoenix MKDS style): each way joins its wire from off the board to the circuit.",
      build: () => {}
    },
    header: {
      name: "Pin header", prefix: "XP", group: "Ground & connectors",
      bbox: c => [-30, -10, 14, 20 * Math.max(2, +c.params.ways || 2) - 10],
      defaults: { ways: 3 },
      pins: c => Array.from({ length: Math.min(Math.max(+c.params.ways || 2, 2), 10) }, (_, i) => ({ id: String(i + 1), x: -30, y: i * 20 })),
      value: c => `1×${c.params.ways}`,
      fields: [{ key: "ways", label: "Pins", kind: "select", options: [2, 3, 4, 5, 6, 8, 10].map(n => [n, `1 × ${n}, 2.54 mm`]) }],
      info: () => "A straight 2.54 mm pin header for a plug-on lead (heater, LED, pot or switch wiring); signal currents, 3 A at most per pin.",
      build: () => {}
    },
    // a Molex header on the board: one part per family, its pins and mount picked in the inspector
    molex: {
      name: "Molex connector", prefix: "XP", group: "Ground & connectors",
      bbox: c => { const m = MOLEX[c.params.family] || MOLEX.kk254, n = molexPins(c.params), rows = m.rows; return rows === 2 ? [-30, -10, 30, 20 * (n / 2 - 1) + 10] : [-30, -10, 14, 20 * (n - 1) + 10]; },
      defaults: { family: "kk254", pins: 4, mount: "v" },
      pins: c => {
        const m = MOLEX[c.params.family] || MOLEX.kk254, n = molexPins(c.params), cols = n / m.rows;
        if (m.zig) return Array.from({ length: n }, (_, i) => ({ id: String(i + 1), x: i % 2 ? 30 : -30, y: Math.floor(i / 2) * 20 }));
        return Array.from({ length: n }, (_, i) => (m.rows === 2 && i >= cols ? { id: String(i + 1), x: 30, y: (i - cols) * 20 } : { id: String(i + 1), x: -30, y: i * 20 }));
      },
      value: c => { const m = MOLEX[c.params.family] || MOLEX.kk254, n = molexPins(c.params); return `${m.name} ${m.rows === 2 ? `2×${n / 2}` : `1×${n}`}${molexRA(c.params) ? " RA" : ""}`; },
      fields: [{ key: "family", label: "Family", kind: "select", wide: true, options: () => Object.entries(MOLEX).map(([k, m]) => [k, `${m.name} · ${m.pitch} mm, ${m.a} A`]) },
        { key: "pins", label: "Pins", kind: "select", options: c => { const m = MOLEX[c.params.family] || MOLEX.kk254; return m[molexRA(c.params) ? "ra" : "v"].map(n => [n, m.rows === 2 ? `${n} (2 × ${n / 2})` : String(n)]); } },
        { key: "mount", label: "Mount", kind: "select", wide: true, options: c => [["v", "Vertical"]].concat((MOLEX[c.params.family] || MOLEX.kk254).ra.length ? [["ra", "Right-angle (flat on the board, mouth to its edge)"]] : []) }],
      partNo: c => { const m = MOLEX[c.params.family] || MOLEX.kk254; return m.pn(molexPins(c.params), molexRA(c.params)); },
      info: c => {
        const m = MOLEX[c.params.family] || MOLEX.kk254, n = molexPins(c.params), ra = molexRA(c.params);
        return `Molex ${m.name} header, ${m.series(ra)} series, part number ${m.pn(n, ra)}: ${m.rows === 2 ? `2 × ${n / 2}` : `1 × ${n}`} pins at ${m.pitch} mm, ${ra ? "right-angle (it lies on the board, its mouth to the front: put it at the board's edge)" : "vertical (the lead plugs in from above)"}. ` +
          `Up to ${m.a} A a pin, ${m.volts} V (Molex's rating with the thickest wire the crimp takes; less with thinner wire or every pin loaded${m.derate ? `: ${molexAmps(m, n)} A a pin with all ${n} loaded, Molex's derating` : ""}). Its lead's housing is the ${m.name} receptacle with crimped terminals. ` +
          (m.zig ? `Pins numbered as Molex does, in pairs across the rows: odd pins (1, 3 … ${n - 1}) on the left of the symbol, even pins (2, 4 … ${n}) on the right. ` : m.rows === 2 ? `Pins numbered as Molex does, row by row: 1 … ${n / 2} on the left of the symbol, ${n / 2 + 1} … ${n} on the right (the row on the latch's side). ` : "") +
          (c.params.family === "picoblade" ? "Its 0.5 mm holes are under Board Design's default 0.6 mm minimum drill: lower the rule to 0.5 mm if your maker drills that small (most do). " : "") +
          (c.params.mount === "ra" && !ra ? `Molex no longer makes a right-angle ${m.name} header (obsolete at DigiKey): this one is vertical. ` : "") +
          `${+c.params.pins !== n ? `${m.name} ${ra ? "right-angle" : "vertical"} headers come with ${m[ra ? "ra" : "v"].join(", ")} pins: this one has ${n}. ` : ""}Nothing of it is simulated.`;
      },
      build: () => {}
    },
    faston: {
      name: "Faston tab", prefix: "XT", group: "Ground & connectors", bbox: [-20, -8, 14, 8],
      defaults: { size: "6.3" },
      pins: () => [{ id: "1", x: -20, y: 0 }],
      value: c => c.params.size + " mm",
      fields: [{ key: "size", label: "Tab", kind: "select", options: [["6.3", "6.3 mm (0.250\"), Keystone 1287"], ["4.8", "4.8 mm (0.187\"), Keystone 1285"]] }],
      info: () => "A board-mounted quick-connect tab for one wire: mains, a heater, the speaker or a chassis ground lead.",
      build: () => {}
    },
    fuse: {
      name: "Fuse", prefix: "FU", group: "Passive", bbox: c => (c && c.params && c.params.speed === "TF" ? [-30, -16, 30, 8] : [-30, -8, 30, 8]),
      defaults: { a: 1, speed: "T", size: "5x20" },
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      value: c => (c.params.speed === "TF" ? `${c.params.tc || 130} °C ${fmtEng(+c.params.a, "A")}` : `${c.params.speed}${fmtEng(+c.params.a, "A")}`),
      fields: [{ key: "a", label: "Rating", kind: "select", options: FUSE_RATINGS.map(a => [a, fmtEng(a, "A")]) },
        { key: "speed", label: "Kind", kind: "select", wide: true, options: [["T", "T, time-lag (mains, inrush)"], ["F", "F, fast-acting (HT, outputs)"], ["TF", "Thermal fuse (opens when too hot: a transformer's winding)"]] },
        { key: "tc", label: "Opens at", kind: "select", options: [[102, "102 °C"], [115, "115 °C"], [130, "130 °C"], [145, "145 °C"]], when: c => c.params.speed === "TF" },
        { key: "size", label: "Size", kind: "select", options: [["5x20", "5 × 20 mm"], ["6.3x32", "6.3 × 32 mm"], ["TR5", "TR5 subminiature"]], when: c => c.params.speed !== "TF" },
        { key: "holder", label: "Holder", kind: "select", wide: true, options: [["", "Clips on the board"], ["panel", "Panel holder on the chassis (wired)"]], when: c => c.params.speed !== "TF" && c.params.size !== "TR5" }],
      info: c => (c.params.speed === "TF"
        ? `A thermal fuse (thermal cutoff) that opens for good at ${c.params.tc || 130} °C: it sits against or inside a transformer's winding, under its wrapping, and cuts the primary if the transformer overheats (a shorted secondary, a blocked vent) before its insulation fails; ${fmtEng(+c.params.a, "A")} at 250 V AC. Pick its temperature from the transformer maker's data: above the winding's hottest normal temperature, below its insulation's class (130 °C for class B). Simulated as a closed contact, ${fmtEng(fuseCold(c.params.a), "Ω")}; Checks compares its rms current with its rating.`
        : `A ${c.params.speed === "F" ? "fast-acting" : "time-lag"} ${fmtEng(+c.params.a, "A")} fuse${c.params.holder === "panel" ? " in a panel holder on the chassis (wired to the board: put line on the holder's end contact, so the fuse's cap is dead when it is pulled)" : ""}, simulated as its typical cold resistance, ${fmtEng(fuseCold(c.params.a), "Ω")}. Checks compares its rms current with the rating: run a fuse at 75 % of it or less.`),
      build: (c, net, alloc, out) => out.push({ id: c.id, kind: "R", nodes: [net("1"), net("2")], r: fuseCold(c.params.a) })
    },
    ntc: {
      name: "Inrush limiter (NTC)", prefix: "RK", group: "Passive", bbox: [-30, -12, 30, 19],
      defaults: { model: "SL22 10005" },
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", options: () => Object.entries(NTCS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = NTCS[c.params.model] || NTCS["SL22 10005"]; return `${c.params.model}: ${fmtEng(m.r25, "Ω")} cold, ${m.imax} A at most, ${m.r100} Ω hot at ${m.imax} A. Simulated at its self-heated resistance for the current through it (R = k·I^−n from the maker's figures), so the settled supply sees it hot; the power-on transient starts it cold.`; },
      build: (c, net, alloc, out) => { const m = NTCS[c.params.model] || NTCS["SL22 10005"]; out.push({ id: c.id, kind: "R", nodes: [net("1"), net("2")], r: m.r25, ntc: ntcLaw(m) }); }
    },
    // a temperature sensor: an NTC thermistor at the temperature set for it
    thermistor: {
      name: "Temperature sensor (NTC)", prefix: "RK", group: "Sensors & actuators", bbox: [-30, -12, 30, 20],
      defaults: { model: "10k B3950", temp: 25 },
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      value: c => `${fmtEng(ntcSensorR(ntcSensor(c), c.params.temp), "Ω", 3)} at ${+c.params.temp || 0} °C`,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(NTC_SENSORS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "temp", label: "Temperature", unit: "°C", kind: "number", min: -55, max: 300, dflt: 25, signed: true, zero: true }],
      info: c => {
        const m = ntcSensor(c), t = isFinite(+c.params.temp) ? +c.params.temp : 25;
        return `NTC thermistor ${fmtEng(m.r25, "Ω")} at 25 °C, B = ${m.b} K: ${fmtEng(ntcSensorR(m, t), "Ω", 3)} at ${t} °C (${fmtEng(ntcSensorR(m, 0), "Ω", 3)} at 0 °C, ${fmtEng(ntcSensorR(m, 100), "Ω", 3)} at 100 °C). `
          + `Set the temperature here, or sweep it in Analyze ▾ → Parameter sweep. For a board: the sensor from the analogue pin to ground and ${fmtEng(m.r25, "Ω")} from the pin to the supply; then `
          + `float r = ${m.r25.toExponential().replace("e+", "e")} * v / (1023.0 - v); float t = 1.0 / (log(r / ${m.r25.toExponential().replace("e+", "e")}) / ${m.b}.0 + 1.0 / 298.15) - 273.15; with v = analogRead(pin) gives °C (4095.0 on an ESP32). `
          + `It warms itself by about a degree for each ${m.delta} mW in still air: keep its current low.`;
      },
      build: (c, net, alloc, out) => { out.push({ id: c.id, kind: "R", nodes: [net("1"), net("2")], r: ntcSensorR(ntcSensor(c), c.params.temp) }); }
    },
    // a rotary encoder (EC11 and the KY-040 module's): two contacts in quadrature to a common, a detent per
    // full cycle, and the knob's push switch. It turns by itself in a run as set here (the logic simulator
    // plays its contacts), and by hand in Run live
    encoder: {
      name: "Rotary encoder", prefix: "SA", group: "Sensors & actuators", bbox: [-30, -30, 30, 30],
      defaults: { detents: 20, motion: "none", rate: 10, count: 5, start: 0.1, press: 0, bounce: 0, pos: 0, down: "no" },
      pins: () => [{ id: "A", x: -30, y: -20, name: "contact A (CLK on a module)" }, { id: "C", x: -30, y: 0, name: "common (to ground)" }, { id: "B", x: -30, y: 20, name: "contact B (DT on a module)" },
        { id: "S1", x: 30, y: -20, name: "push switch (SW on a module)" }, { id: "S2", x: 30, y: 20, name: "push switch (to ground)" }],
      value: c => (c.params.motion === "none" ? `${c.params.detents} detents` : `${c.params.count} ${c.params.motion === "cw" ? "right" : c.params.motion === "ccw" ? "left" : "right, then left"}`),
      fields: [
        { key: "detents", label: "Detents a turn", kind: "select", options: [[12, "12 (PEC11R)"], [18, "18 (PEC11R)"], [20, "20 (EC11, KY-040)"], [24, "24 (EC12, PEC11R)"], [30, "30 (EC11 30/15)"]] },
        { key: "motion", label: "In a run it turns", kind: "select", wide: true, options: [["none", "Not at all (turn it by hand in Run live)"], ["cw", "Clockwise (to the right)"], ["ccw", "Anticlockwise (to the left)"], ["both", "Clockwise, then back"]] },
        { key: "count", label: "Detents", kind: "number", min: 1, max: 1000, dflt: 5, when: c => c.params.motion !== "none" },
        { key: "rate", label: "Speed (detents a second)", kind: "number", min: 0.1, max: 500, dflt: 10, when: c => c.params.motion !== "none" },
        { key: "start", label: "Starts at", unit: "s", kind: "eng", zero: true, when: c => c.params.motion !== "none" },
        { key: "press", label: "Knob pressed at (0: never)", unit: "s", kind: "eng", zero: true },
        { key: "bounce", label: "Contact bounce", kind: "select", wide: true, options: [[0, "None (ideal contacts)"], [0.001, "1 ms (a new encoder)"], [0.005, "5 ms (a worn one)"]] },
        { key: "down", label: "Knob now", kind: "select", options: [["no", "Released"], ["yes", "Pressed"]] }],
      info: c => "An incremental encoder with a push switch (Alps EC11, the KY-040 module's): A and B close to the common C one after the other, a quarter of a detent apart, A first when turned clockwise; at rest in a detent both are open. "
        + "Wire C to ground and A, B to two pins with INPUT_PULLUP (the KY-040 has its own 10 kΩ pull-ups), S1 to a pin and S2 to ground. A sketch counts on A's falling edge: B still high means clockwise. "
        + (c.params.motion === "none" ? "In a Transient run it stands still unless you set how it turns here; " : `In a run it turns ${c.params.count} detents at ${c.params.rate} a second from ${fmtEng(+c.params.start || 0, "s")}; `)
        + "in Analyze ▾ → Code → ▶ Run live a click on the right half of the knob turns it one detent clockwise, on the left half anticlockwise, the mouse wheel turns it too, and the middle presses the knob while the mouse button is held. "
        + "With contact bounce each change chatters for a moment, as real contacts do: a sketch without debouncing then miscounts (10 nF from A and B to ground, or a few milliseconds of waiting, cure it). Contacts: 10 mA at 5 V at most.",
      build: (c, net, alloc, out) => {
        const p = c.params, key = k => c.id + "#" + k;
        out.push({ id: c.id, kind: "DIG", type: "encoder", in: [], out: [key("a"), key("b"), key("s")], p: { motion: p.motion, rate: +p.rate || 10, count: +p.count || 0, start: +p.start || 0, press: +p.press || 0, hold: 0.1, bounce: +p.bounce || 0, down: p.down === "yes" }, live: { pos: +p.pos || 0, down: p.down === "yes" } });
        // each contact: a switch the logic closes (0.1 Ω closed, open otherwise)
        [["a", "A", "C"], ["b", "B", "C"], ["s", "S1", "S2"]].forEach(([k, x, y]) => {
          const mid = alloc();
          out.push({ id: c.id + "#k" + k, kind: "DAC", nodes: [mid, net(y), net(y)], in: key(k), p: { sw: true, trise: 0, tfall: 0 }, internal: true }, { id: c.id + "#r" + k, kind: "R", nodes: [mid, net(x)], r: 0.1, internal: true });
        });
      }
    },
    // an optical incremental encoder (Omron E6B2): A and B in quadrature, Z once a turn, each an NPN output to 0 V
    // (open collector, or with its own pull-up to the supply: "voltage output"); turned in a run as set here, by
    // hand in Run live (sim-digital.js "encoder" with p.ppr: a cycle of A and B is one "detent")
    optenc: {
      name: "Optical encoder", prefix: "SA", group: "Sensors & actuators", bbox: [-30, -48, 40, 46],
      defaults: { model: "E6B2-CWZ6C", ppr: 600, motion: "none", turns: 2, rate: 1, start: 0.01, pos: 0 },
      pins: () => [{ id: "V+", x: -30, y: -40, name: "supply + (brown wire)" }, { id: "GND", x: -30, y: -20, name: "0 V (blue wire)" }, { id: "A", x: -30, y: 0, name: "output A (black wire)" },
        { id: "B", x: -30, y: 20, name: "output B (white wire): a quarter of a cycle after A when it turns clockwise" }, { id: "Z", x: -30, y: 40, name: "index Z (orange wire): once a turn" }],
      value: c => `${c.params.model} ${c.params.ppr} P/R`,
      fields: [
        { key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(OPTENCS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "ppr", label: "Pulses a turn", kind: "select", options: [[100, "100"], [200, "200"], [360, "360"], [500, "500"], [600, "600"], [1000, "1000"], [1024, "1024"], [2000, "2000"]] },
        { key: "motion", label: "In a run it turns", kind: "select", wide: true, options: [["none", "Not at all (turn it by hand in Run live)"], ["cw", "Clockwise (to the right)"], ["ccw", "Anticlockwise (to the left)"], ["both", "Clockwise, then back"]] },
        { key: "turns", label: "Turns", kind: "number", min: 0.01, max: 1000, dflt: 2, when: c => c.params.motion !== "none" },
        { key: "rate", label: "Speed (turns a second)", kind: "number", min: 0.01, max: 100, dflt: 1, when: c => c.params.motion !== "none" },
        { key: "start", label: "Starts at", unit: "s", kind: "eng", zero: true, when: c => c.params.motion !== "none" }],
      info: c => {
        const m = optEnc(c), n = +c.params.ppr || 600;
        return `${c.params.model} (${m.use}): ${n} cycles of A and B a turn (${4 * n} edges counted both ways on both), Z once a turn; ${m.vmin}–${m.vmax} V, up to ${fmtEng(m.idd, "A")}; it follows up to ${fmtEng(m.fmax, "Hz")} on each output (${Math.round(m.fmax / n * 60)} turns a minute at ${n} pulses). `
          + (m.pull ? `Its outputs have their own ${fmtEng(m.pull, "Ω")} pull-ups to its supply: on 12–24 V their high is too high for a board's pin, so put a divider or an optocoupler between. ` : "Its outputs are NPN open collectors: pull each up (1–10 kΩ to the board's 5 V or 3.3 V, or INPUT_PULLUP) and they go low while their transistor conducts; the encoder itself can run from 5 V. ")
          + (c.params.motion === "none" ? "In a Transient run it stands still unless you set how it turns here; " : `In a run it turns ${c.params.turns} turns at ${c.params.rate} a second from ${fmtEng(+c.params.start || 0, "s")}; `)
          + `in Analyze ▾ → Code → ▶ Run live a click on its right half turns it clockwise by ${Math.max(1, Math.round(n / 24))} cycles (a 24th of a turn), on its left half back, and the mouse wheel turns it too. A sketch counts A's and B's changes in interrupts (an Uno has two: pins 2 and 3) and zeroes its count on Z. Its disc turns in the drawing.`;
      },
      build: (c, net, alloc, out) => {
        const m = optEnc(c), p = c.params, n = Math.max(1, Math.round(+p.ppr || 600)), key = k => c.id + "#" + k;
        out.push({ id: c.id, kind: "DIG", type: "encoder", in: [], out: [key("a"), key("b"), key("z")], p: { motion: p.motion, rate: (+p.rate || 1) * n, count: Math.round((+p.turns || 0) * n), start: +p.start || 0, press: 0, hold: 0.1, bounce: 0, down: false, ppr: n, liveRate: 400 }, live: { pos: Math.round(+p.pos || 0), down: false } });
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("V+"), net("GND")], r: 12 / (m.idd / 2), internal: true });
        [["a", "A"], ["b", "B"], ["z", "Z"]].forEach(([k, x]) => {
          const mid = alloc();
          out.push({ id: c.id + "#k" + k, kind: "DAC", nodes: [mid, net("GND"), net("GND")], in: key(k), p: { sw: true, trise: 0, tfall: 0 }, internal: true }, { id: c.id + "#r" + k, kind: "R", nodes: [mid, net(x)], r: 20, internal: true });
          out.push({ id: c.id + "#u" + k, kind: "R", nodes: [net("V+"), net(x)], r: m.pull || 1e9, internal: true });
        });
      }
    },
    // Allegro ACS712 (the blue module with a screw terminal): the current runs from IP+ to IP− through 1.2 mΩ,
    // isolated from the rest; OUT is half the supply plus the sensitivity times the current (ratiometric: both
    // follow the supply), limited a little inside the rails, behind the chip's 1.7 kΩ and the filter capacitor
    acs712: {
      name: "Current sensor (ACS712)", prefix: "DA", group: "Sensors & actuators", bbox: [-30, -30, 30, 30],
      defaults: { model: "05B", cf: 1e-9, zero: 0 },
      pins: () => [{ id: "IP+", x: -30, y: -20, name: "current in (from the supply)" }, { id: "IP-", x: -30, y: 20, name: "current out (to the load)" },
        { id: "VCC", x: 30, y: -20, name: "supply, 5 V" }, { id: "OUT", x: 30, y: 0, name: "output: half the supply at no current" }, { id: "GND", x: 30, y: 20, name: "ground" }],
      value: c => `ACS712-${c.params.model} ±${acsModel(c).range} A`,
      fields: [{ key: "model", label: "Range", kind: "select", wide: true, options: Object.entries(ACS712).map(([k, m]) => [k, `ACS712-${k} · ±${m.range} A · ${m.sens * 1000} mV/A`]) },
        { key: "cf", label: "Filter capacitor", unit: "F", kind: "eng" },
        { key: "zero", label: "Zero error", unit: "mV", kind: "number", min: -40, max: 40, dflt: 0, signed: true, zero: true }],
      info: c => {
        const m = acsModel(c), cf = +c.params.cf > 0 ? +c.params.cf : 1e-9;
        return `Hall-effect current sensor ACS712-${c.params.model}, on its usual module: the current to measure runs from IP+ to IP− through 1.2 mΩ of copper, isolated from the sketch's side (2.1 kV). `
          + `OUT sits at half the supply with no current and moves ${m.sens * 1000} mV for each ampere at 5 V, up for a current from IP+ to IP−, down for the other way; it works to ±${m.range} A and for AC as well as DC. `
          + `Both the middle and the sensitivity follow the supply, so a sketch that reads OUT against the same 5 V needs no reference: amps = (analogRead(pin) − 512) × 5.0 / 1024 / ${m.sens} on a 5 V board. One step of a 10-bit converter is then ${(5 / 1024 / m.sens * 1000).toFixed(0)} mA: average many readings, and read the zero once at start with no current. `
          + `The filter capacitor (${fmtEng(cf, "F")} on the module) with the chip's 1.7 kΩ sets the bandwidth, ${fmtEng(1 / (2 * Math.PI * 1700 * cf), "Hz", 2)}: a larger one quiets the reading. It needs 5 V (4.5 to 5.5 V) and draws 10 mA; for a 3.3 V board divide OUT down (10 kΩ and 20 kΩ). `
          + "Zero error shifts the output's middle, as a real one's can be off by up to 40 mV: a sketch that takes its zero at start takes it out. Not simulated: its noise (about 20 mV peak to peak at 1 nF), stray magnetic fields and drift with temperature.";
      },
      build: (c, net, alloc, out) => {
        const m = acsModel(c), g = net("GND"), v = net("VCC"), a = alloc(), raw = alloc(), f = alloc(), buf = alloc(), cf = +c.params.cf > 0 ? +c.params.cf : 1e-9, z = (+c.params.zero || 0) * 1e-3;
        out.push({ id: c.id + "#is", kind: "V", nodes: [net("IP+"), a], v: 0 }, { id: c.id + "#rp", kind: "R", nodes: [a, net("IP-")], r: 1.2e-3 }, { id: c.id + "#iso", kind: "R", nodes: [net("IP-"), g], r: 1e9, internal: true });
        // x = sensitivity × current × supply / 5, kept within 0.3 V of each rail
        const x = BX.mul(BX.i(0), BX.n(m.sens / 5), BX.v(2, 3)), top = BX.sub(BX.mul(BX.n(0.5), BX.v(2, 3)), BX.n(0.3));
        const lim = BX.q(BX.gt(x, top), top, BX.q(BX.gt(BX.mul(BX.n(-1), top), x), BX.mul(BX.n(-1), top), x));
        out.push({ id: c.id + "#b", kind: "B", nodes: [raw, g, v, g], out: "v", ast: BX.add(BX.add(BX.mul(BX.n(0.5), BX.v(2, 3)), BX.n(z)), lim), ctl: [c.id + "#is"], internal: true });
        out.push({ id: c.id + "#rf", kind: "R", nodes: [raw, f], r: 1700, internal: true }, { id: c.id + "#cf", kind: "C", nodes: [f, g], c: cf, internal: true });
        out.push({ id: c.id + "#o", kind: "B", nodes: [buf, g, f, g], out: "v", ast: BX.v(2, 3), internal: true }, { id: c.id + "#ro", kind: "R", nodes: [buf, net("OUT")], r: 1, internal: true });
        out.push({ id: c.id + "#q", kind: "R", nodes: [v, g], r: 500, internal: true });
      }
    },
    // a brushed DC motor: its winding's resistance in series with a capacitor that stands for the rotor's
    // inertia (its voltage is the voltage the turning makes) and a resistor across that for friction and load
    dcmotor: {
      name: "DC motor", prefix: "M", group: "Sensors & actuators", bbox: [-30, -24, 36, 24],
      defaults: { model: "TT-6V", load: "0" },
      pins: () => [{ id: "M+", x: -30, y: -10, name: "plus: with plus here it turns clockwise" }, { id: "M-", x: -30, y: 10, name: "minus" }],
      value: c => (DCMOTORS[c.params.model] ? c.params.model : "TT-6V"),
      fields: [{ key: "model", label: "Motor", kind: "select", wide: true, options: () => Object.entries(DCMOTORS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "load", label: "Load on the shaft", kind: "select", wide: true, options: [["0", "None (free shaft)"], ["0.15", "Light (a small robot on the floor)"], ["0.4", "Heavy"]] }],
      info: c => {
        const m = dcMotor(c), q = dcMotorNet(m, c.params.load);
        return `${DCMOTORS[c.params.model] ? c.params.model : "TT-6V"} (${m.use}): winding ${m.r} Ω. On ${m.v} V with a free shaft it takes ${fmtEng(m.i0, "A", 2)} and turns at ${Math.round(m.n / m.ratio)} turns a minute${m.ratio > 1 ? " at the gearbox's shaft" : ""}; held still (and for an instant at every start) it takes ${fmtEng(m.v / m.r, "A", 2)}. `
          + `Its speed follows its voltage, its current the load: it comes up to speed in about ${Math.round(m.tm * 3000)} ms. Swap the two wires and it turns the other way. `
          + "A board's pin cannot drive it: use a transistor with a diode across the motor for one direction, or an H-bridge (Sensors & actuators › L298N motor driver) for both, with the speed set by analogWrite() on the bridge's enable pin. Give it its own supply: its starting current pulls a board's 5 V pin down. "
          + `Here it is its winding's resistance in series with a ${fmtEng(q.c, "F", 2)} capacitor that stands for the rotor's inertia: the capacitor's voltage is the voltage its turning makes. The winding's inductance and the brushes' noise are not simulated. The mark on its rim turns in Run live.`;
      },
      build: (c, net, alloc, out) => {
        const m = dcMotor(c), q = dcMotorNet(m, c.params.load), x = alloc();
        out.push(...dcMotorEls(c.id, net("M+"), x, net("M-"), m, q));
        out.push({ id: c.id, kind: "DISP", chip: "MOTOR", model: "MOTOR", opt: { k: q.k, ratio: m.ratio, r: m.r, v0: m.v }, nodes: [0, 0, net("M+"), x, net("M-")], keys: ["M+", "X", "M-"], wired: [true, true, true] });
      }
    },
    // a small AC motor on the mains (sim-chips.js ACMOTOR): one winding (shaded-pole, a self-starting synchronous
    // one) or two with a common (capacitor-run, a turntable's synchronous motor)
    acmotor: {
      name: "AC motor", prefix: "M", group: "Sensors & actuators",
      bbox: c => (acPins(c).length === 3 ? [-30, -30, 44, 30] : [-30, -24, 44, 24]),
      defaults: { model: "A2123-HBT", load: "0" },
      pins: c => (acPins(c).length === 3 ? [{ id: "C", x: -30, y: -20, name: "common of the two windings: to the line's neutral" }, { id: "M", x: -30, y: 0, name: "main winding: to the line" }, { id: "A", x: -30, y: 20, name: "auxiliary winding: through the capacitor from M" }]
        : [{ id: "1", x: -30, y: -10, name: "winding" }, { id: "2", x: -30, y: 10, name: "winding" }]),
      value: c => (ACMOTORS[c.params.model] ? c.params.model : "A2123-HBT"),
      fields: [{ key: "model", label: "Motor", kind: "select", wide: true, options: () => Object.entries(ACMOTORS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "load", label: "Load on the shaft", kind: "select", wide: true, options: c => (acMotor(c).kind === "shaded" ? [["0", "None (free shaft)"], ["0.5", "Half its fan or pump (half the torque at rated speed)"], ["1", "Its fan or pump (rated torque at rated speed)"]] : [["0", "None (free shaft)"], ["0.5", "Half its rated torque"], ["1", "Its rated torque"]]) }],
      info: c => {
        const m = acMotor(c), id = ACMOTORS[c.params.model] ? c.params.model : "A2123-HBT", q = acNet(m), sync = 60 * m.f / m.pp / m.ratio;
        const how = { shaded: "A shaded-pole motor: one winding, and copper rings round part of each pole that delay its flux, so the field turns a little and the rotor starts by itself, always the same way. Weak and wasteful, but simple and quiet: fans, pumps, small blowers. ",
          psc: `A capacitor-run (PSC) motor: a main winding and an auxiliary one, with a run capacitor (${fmtEng(m.cap, "F")}, a film motor capacitor for ${m.v > 150 ? 450 : 250} V AC) between M and A. The line goes to C and M; the capacitor makes the auxiliary winding's current lead, so the field turns. Swap the capacitor to the other winding's end and it turns the other way. Without it, it only hums. `,
          sync: `A synchronous motor (a permanent-magnet rotor) with two windings: it turns exactly in step with the mains, ${Math.round(sync)} turns a minute at ${m.f} Hz (a turntable's platter speed comes from the pulley, not the voltage). The capacitor (${fmtEng(m.cap, "F")}) between M and A makes the second winding's current lead; a turntable feeds it from a regulated or a filtered supply, and a series resistor drops the voltage to quieten it. `,
          sync1: "A small geared synchronous motor with one winding: it starts by itself and turns in step with the mains (its direction may be either way at a start unless it has a ratchet). " }[m.kind];
        return `${id} (${m.use}): ${m.v} V ${m.f} Hz, ${fmtEng(m.i, "A", 2)}, ${m.p} W taken, ${m.rpm} turns a minute${m.ratio > 1 ? ` at the gearbox's shaft (1:${m.ratio})` : ""}; the field turns at ${Math.round(60 * m.f / m.pp)} turns a minute (${2 * m.pp} poles). ` + how
          + `In the simulation each winding is ${fmtEng(q.r1, "Ω", 3)} and ${fmtEng(q.lm, "H", 3)}, with the rotor beside that inductance as a resistance that grows as the rotor comes up to speed (an induction motor's slip; a synchronous one locks in step); the torque comes from the power the rotor takes and how much of the field turns. Feed it from the Mains part or an AC source. Its shaft turns in the drawing.`;
      },
      build: (c, net, alloc, out) => {
        const m = acMotor(c), q = acNet(m), two = q.two, cm = two ? net("C") : net("2"), wm = two ? net("M") : net("1"), xm = alloc(), keys = two ? ["C", "M", "A", "xM", "xA"] : ["1", "C", "xM"], nodes = [];
        out.push({ id: c.id + "#r1", kind: "R", nodes: [wm, xm], r: q.r1 }, { id: c.id + "#lm", kind: "L", nodes: [xm, cm], l: q.lm });
        let xa = null;
        if (two) { xa = alloc(); out.push({ id: c.id + "#ra", kind: "R", nodes: [net("A"), xa], r: 1.3 * q.r1 }, { id: c.id + "#la", kind: "L", nodes: [xa, cm], l: q.lm }); }
        (two ? ["C", "M", "A"] : ["1", "2"]).forEach(k => out.push({ id: c.id + "#lk" + k, kind: "R", nodes: [net(k), 0], r: 1e9, internal: true }));
        if (two) nodes.push(cm, wm, net("A"), xm, xa); else nodes.push(wm, cm, xm);
        out.push({ id: c.id, kind: "DISP", chip: "ACMOTOR", model: "ACMOTOR", opt: { f: m.f, pp: m.pp, r1: q.r1, r2: q.r2, x2: q.x2, tr: q.tr, j: m.j, shade: m.shade || 0, fan: m.kind === "shaded", wr: m.rpm * m.ratio * Math.PI / 30, sync: /^sync/.test(m.kind), gs: q.gs, two, v: m.v, ratio: m.ratio, load: +c.params.load || 0 }, nodes: [0, 0, ...nodes], keys, wired: keys.map(() => true) });
      }
    },
    // a push-pull solenoid: its coil (resistance and inductance) and the plunger (sim-chips.js SOLENOID)
    solenoid: {
      name: "Solenoid", prefix: "YA", group: "Sensors & actuators", bbox: [-30, -24, 40, 24],
      defaults: { model: "JF-0530B-12V" },
      pins: () => [{ id: "1", x: -30, y: -10, name: "coil" }, { id: "2", x: -30, y: 10, name: "coil" }],
      value: c => (SOLENOIDS[c.params.model] ? c.params.model : "JF-0530B-12V"),
      fields: [{ key: "model", label: "Solenoid", kind: "select", wide: true, options: () => Object.entries(SOLENOIDS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = solenoidModel(c), id = SOLENOIDS[c.params.model] ? c.params.model : "JF-0530B-12V";
        return `${id} (${m.use}): coil ${m.r} Ω (${fmtEng(m.v / m.r, "A", 2)} on ${m.v} V), stroke ${m.stroke} mm, it pulls in from about ${fmtEng(m.ipull, "A", 2)} and lets go under ${fmtEng(m.irel, "A", 2)}, in about ${Math.round(m.tin * 1000)} ms. Rated for ${Math.round(m.duty * 100)} % of the time on: `
          + (m.duty < 1 ? "on longer it overheats, so drop its current once it has pulled in (PWM, or a resistor switched in series). " : "it may stay on. ")
          + "Switch it with a transistor or a MOSFET and put a diode across it (or a diode and a zener for a faster release): its inductance kicks back when it is switched off. In the simulation it is its resistance and inductance, and the plunger moves with the current; it moves in the drawing.";
      },
      build: (c, net, alloc, out) => {
        const m = solenoidModel(c), x = alloc();
        out.push({ id: c.id + "#r", kind: "R", nodes: [net("1"), x], r: m.r }, { id: c.id + "#l", kind: "L", nodes: [x, net("2")], l: m.l });
        out.push({ id: c.id, kind: "DISP", chip: "SOLENOID", model: "SOLENOID", opt: { r: m.r, ipull: m.ipull, irel: m.irel, tin: m.tin, tout: m.tout, duty: m.duty }, nodes: [0, 0, net("1"), x, net("2")], keys: ["1", "x", "2"], wired: [true, true, true] });
      }
    },
    // a brushless DC motor: three phases in star, and on a Hall motor its sensors' five wires (sim-chips.js BLDC)
    bldc: {
      name: "Brushless motor (BLDC)", prefix: "M", group: "Sensors & actuators",
      bbox: c => { const n = bldcPins(c).length; return [-30, -(n * 10 + 4), 44, n * 10 + 4]; },
      defaults: { model: "42BLF01", load: "0" },
      pins: c => { const ids = bldcPins(c), n = ids.length, nm = { U: "phase U (yellow wire)", V: "phase V (green wire)", W: "phase W (blue wire)", "H+": "Hall supply + (red, 5 V)", "H-": "Hall ground (black)", HU: "Hall sensor U, open collector (yellow)", HV: "Hall sensor V, open collector (green)", HW: "Hall sensor W, open collector (blue)" };
        return ids.map((id, i) => ({ id, x: -30, y: -(n - 1) * 10 + i * 20, name: nm[id] })); },
      value: c => (BLDCS[c.params.model] ? c.params.model : "42BLF01"),
      fields: [{ key: "model", label: "Motor", kind: "select", wide: true, options: () => Object.entries(BLDCS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "load", label: "Load on the shaft", kind: "select", wide: true, options: [["0", "None (free shaft)"], ["0.5", "Half its rated torque"], ["1", "Its rated torque"]] }],
      info: c => {
        const m = bldcModel(c), id = BLDCS[c.params.model] ? c.params.model : "42BLF01", q = bldcNet(m, 0);
        return `${id} (${m.use}): ${m.v} V, ${m.rpm} turns a minute and ${m.t} N·m at ${m.i} A rated; ${m.rll} Ω and ${fmtEng(m.lll, "H", 2)} line to line, torque constant ${m.kt} N·m/A, ${m.pp} pole pairs (${m.pp} electrical turns a turn of the shaft). `
          + "It has no brushes: a driver must switch its three phases in turn as the rotor goes round (six steps a turn of the field, two phases on at a time), "
          + (m.hall ? "told where the rotor is by its three Hall sensors, which want 5 V on H+ and pull-ups (4.7–10 kΩ) on HU, HV and HW: each goes low for half an electrical turn, 120° after the one before. " : "finding where the rotor is from the back-EMF of the phase that is off (an ESC does that), so it has no sensor wires. ")
          + "Connected straight to a DC supply it does not turn: it only jerks to a place and holds. "
          + `In the simulation each phase is ${q.r} Ω and ${fmtEng(q.l, "H", 2)} to the star point and makes a back-EMF of the trapezoid's shape (flat for 120° each way), ${fmtEng(m.kt / 2 * 1000 * Math.PI / 30, "V", 3)} a phase for each 1000 turns a minute; the rotor has its inertia and friction, and the load set here. Its shaft turns in the drawing.`;
      },
      build: (c, net, alloc, out) => {
        const m = bldcModel(c), q = bldcNet(m, c.params.load), N = alloc(), W = alloc(), ids = bldcPins(c), A = {};
        ["U", "V", "W"].forEach(k => { A[k] = alloc(); out.push({ id: c.id + "#l" + k, kind: "L", nodes: [net(k), A[k]], l: q.l }, { id: c.id + "#r" + k, kind: "R", nodes: [A[k], N], r: q.r }); });
        out.push({ id: c.id + "#j", kind: "C", nodes: [W, 0], c: m.j }, { id: c.id + "#f", kind: "R", nodes: [W, 0], r: q.rf }, { id: c.id + "#ln", kind: "R", nodes: [N, 0], r: 1e8, internal: true });
        if (q.tl > 0) out.push({ id: c.id + "#tl", kind: "B", nodes: [W, 0], out: "i", ast: BX.mul(BX.n(q.tl), BX.tanh(BX.mul(BX.n(2), BX.v(0, 1)))), internal: true });
        ids.forEach(k => out.push({ id: c.id + "#lk" + k, kind: "R", nodes: [net(k), 0], r: 1e9, internal: true }));
        const keys = [...ids, "aU", "aV", "aW", "N", "Wm"], nodes = [...ids.map(k => net(k)), A.U, A.V, A.W, N, W];
        out.push({ id: c.id, kind: "DISP", chip: "BLDC", model: "BLDC", opt: { ke: q.ke, r: q.r, pp: m.pp, hall: !!m.hall, imax: m.i }, nodes: [0, 0, ...nodes], keys, wired: keys.map(() => true) });
      }
    },
    // a gear motor with a Hall encoder: the motor of "dcmotor", and the encoder's board on the motor's back with its
    // two sensors (sim-chips.js MOTOR, opt.enc)
    encmotor: {
      name: "Gear motor with encoder", prefix: "M", group: "Sensors & actuators", bbox: [-30, -60, 44, 60],
      defaults: { model: "JGA25-12V-ENC", load: "0" },
      pins: () => [{ id: "M+", x: -30, y: -50, name: "motor + (red wire, M1): with plus here it turns clockwise" }, { id: "M-", x: -30, y: -30, name: "motor − (white or black wire, M2)" },
        { id: "VCC", x: -30, y: -10, name: "encoder supply, 3.3–5 V (blue wire)" }, { id: "GND", x: -30, y: 10, name: "encoder ground (green or black wire)" },
        { id: "A", x: -30, y: 30, name: "encoder output A (yellow wire, C1): pulled up on the board, low half of each cycle" }, { id: "B", x: -30, y: 50, name: "encoder output B (white wire, C2): a quarter of a cycle after A when it turns clockwise" }],
      value: c => (ENCMOTORS[c.params.model] ? c.params.model : "JGA25-12V-ENC"),
      fields: [{ key: "model", label: "Motor", kind: "select", wide: true, options: () => Object.entries(ENCMOTORS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "load", label: "Load on the shaft", kind: "select", wide: true, options: [["0", "None (free shaft)"], ["0.15", "Light (a small robot on the floor)"], ["0.4", "Heavy"]] }],
      info: c => {
        const m = encMotor(c), id = ENCMOTORS[c.params.model] ? c.params.model : "JGA25-12V-ENC", per = m.ppr * m.ratio;
        return `${id} (${m.use}): winding ${m.r} Ω, ${m.v} V, ${fmtEng(m.i0, "A", 2)} with a free shaft, ${Math.round(m.n / m.ratio)} turns a minute at the gearbox's shaft, ${fmtEng(m.v / m.r, "A", 2)} stalled. `
          + `Its encoder sits on the motor's own shaft: ${m.ppr} cycles of A and B for each turn of the motor, so ${Math.round(per * 10) / 10} cycles (${Math.round(per * 40) / 10} edges of A and B together) for a turn of the output shaft. `
          + "Wire VCC to the board's 5 V (or 3.3 V), GND to ground, A and B to two interrupt pins (2 and 3 on an Uno); the outputs have their pull-ups on the encoder's board. Count on A's change: B equal to A means one way, different the other. "
          + "Drive the motor from an H-bridge (L298N) on its own supply, never from a board's pin. In the simulation the motor is that of the DC motor part, and the encoder's outputs switch as its shaft turns; the mark on its rim turns in Run live.";
      },
      build: (c, net, alloc, out) => {
        const m = encMotor(c), q = dcMotorNet(m, c.params.load), x = alloc();
        out.push(...dcMotorEls(c.id, net("M+"), x, net("M-"), m, q));
        ["VCC", "GND", "A", "B"].forEach(k => out.push({ id: c.id + "#lk" + k, kind: "R", nodes: [net(k), 0], r: 1e9, internal: true }));
        out.push({ id: c.id, kind: "DISP", chip: "MOTOR", model: "MOTOR", opt: { k: q.k, ratio: m.ratio, r: m.r, v0: m.v, enc: { ppr: m.ppr } }, nodes: [0, 0, net("M+"), x, net("M-"), net("VCC"), net("GND"), net("A"), net("B")], keys: ["M+", "X", "M-", "VCC", "GND", "A", "B"], wired: [true, true, true, true, true, true, true] });
      }
    },
    // a PC fan: two wires (supply), three (and tach), four (and PWM); its driver inside (sim-chips.js FAN)
    fan: {
      name: "Fan", prefix: "M", group: "Sensors & actuators",
      bbox: c => { const n = fanPins(c).length; return [-30, -Math.max(26, n * 10 + 4), 44, Math.max(26, n * 10 + 4)]; },
      defaults: { model: "NF-A4x10-FLX" },
      pins: c => { const ids = fanPins(c), n = ids.length, nm = { "V+": "supply plus (yellow or red wire, pin 2 of the fan plug)", GND: "ground (black wire, pin 1)", TACH: "tach, open collector: low twice a turn (green wire, pin 3)", PWM: "speed control, PWM at 25 kHz; left open: full speed (blue wire, pin 4)" };
        return ids.map((id, i) => ({ id, x: -30, y: -(n - 1) * 10 + i * 20, name: nm[id] })); },
      value: c => (FANS[c.params.model] ? c.params.model : "NF-A4x10-FLX"),
      fields: [{ key: "model", label: "Fan", kind: "select", wide: true, options: () => Object.entries(FANS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = fanModel(c), id = FANS[c.params.model] ? c.params.model : "NF-A4x10-FLX";
        return `${id} (${m.use}): ${m.size} mm, ${m.v} V, ${fmtEng(m.i, "A", 2)} and ${m.rpm} turns a minute at full speed${m.air ? `, ${m.air} m³/h, ${m.noise} dB(A)` : ""}. Inside is a brushless motor with its own driver: it runs one way only, and its speed follows its voltage from about ${m.vstart} V up. `
          + (m.wires >= 3 ? "The tach wire is an open collector that goes low twice a turn: pull it up (10 kΩ to the board's 5 V or 3.3 V, or INPUT_PULLUP) and count its falls: turns a minute = pulses a second × 30. " : "")
          + (m.wires === 4 ? `The PWM wire sets its speed by the duty of a 25 kHz signal (Intel's 4-wire fan spec): ${m.min} turns a minute at 20 % or less${m.stop0 ? ", stopped at 0 %" : ""}, full speed at 100 %, and full speed when it is left open (the fan pulls it up itself). Drive it from an open-collector transistor or straight from a pin; an Arduino Uno's timer 1 makes 25 kHz with ICR1 = 320. ` : "To slow it down lower its voltage (a transistor or a buck converter): PWM on its supply makes a 3-wire fan's tach unreadable. ")
          + `It takes up to about ${fmtEng(1.4 * m.i, "A", 2)} while it speeds up, and comes to speed in about ${(m.tm * 3).toFixed(1)} s. Here it is its supply current (more as it turns faster), its tach and its PWM input; its blades turn in Run live.`;
      },
      build: (c, net, alloc, out) => {
        const m = fanModel(c), ids = fanPins(c);
        ids.forEach(k => out.push({ id: c.id + "#lk" + k, kind: "R", nodes: [net(k), 0], r: 1e9, internal: true }));
        if (m.wires === 4) {
          // the fan's own pull-up on PWM: 10 kΩ to its 5 V (its supply while that is under 5 V)
          const p5 = alloc();
          out.push({ id: c.id + "#p5", kind: "B", nodes: [p5, net("GND"), net("V+"), net("GND")], out: "v", ast: BX.q(BX.gt(BX.v(2, 3), BX.n(5)), BX.n(5), BX.q(BX.gt(BX.n(0), BX.v(2, 3)), BX.n(0), BX.v(2, 3))), internal: true },
            { id: c.id + "#pu", kind: "R", nodes: [p5, net("PWM")], r: 10e3, internal: true });
        }
        out.push({ id: c.id, kind: "DISP", chip: "FAN", model: "FAN", opt: { v: m.v, i: m.i, rpm: m.rpm, min: m.min, vstart: m.vstart, tm: m.tm, stop0: !!m.stop0, tach: m.wires >= 3, pwm: m.wires === 4 }, nodes: [0, 0, ...ids.map(k => net(k))], keys: ids.slice(), wired: ids.map(() => true) });
      }
    },
    // a motorised potentiometer (Alps RK168 and the like): one or two tracks on one shaft and a small motor
    // that turns it through a slipping clutch, so the knob can also be turned by hand
    motorpot: {
      name: "Motorised potentiometer", prefix: "R", group: "Sensors & actuators", bbox: c => (c && +c.params.gangs === 1 ? [-30, -52, 30, 22] : [-30, -52, 30, 62]),
      defaults: { r: 100e3, taper: "log", gangs: 2, pos: 0.3, travel: 10 },
      pins: c => {
        const two = !c || +c.params.gangs !== 1, ym = two ? 50 : 10;
        return [{ id: "1", x: -30, y: -30, name: "track's start (the anticlockwise end)" }, { id: "2", x: 30, y: -30, name: "track's end (the clockwise end)" }, { id: "W", x: 0, y: -50, name: "wiper" },
          ...(two ? [{ id: "1b", x: -30, y: 10, name: "second track's start" }, { id: "2b", x: 30, y: 10, name: "second track's end" }, { id: "Wb", x: 0, y: -10, name: "second wiper" }] : []),
          { id: "M+", x: -30, y: ym, name: "motor plus: with plus here it turns clockwise (up)" }, { id: "M-", x: 30, y: ym, name: "motor minus" }];
      },
      value: c => `${fmtEng(c.params.r, "Ω")} ${Math.round((c._pos !== undefined && c._pos !== null ? c._pos : +c.params.pos || 0) * 100)}%`,
      fields: [
        { key: "r", label: "Total resistance", unit: "Ω", kind: "eng" },
        { key: "taper", label: "Taper", kind: "select", options: [["log", "Audio (log)"], ["lin", "Linear"]] },
        { key: "gangs", label: "Tracks", kind: "select", options: [[2, "Two (stereo)"], [1, "One"]], apply: (c, v) => { c.params.gangs = +v === 1 ? 1 : 2; } },
        { key: "pos", label: "Position at the start", kind: "range", min: 0, max: 1, step: 0.01, format: v => Math.round(v * 100) + "%" },
        { key: "travel", label: "End to end at 4.5 V", unit: "s", kind: "number", min: 2, max: 60, dflt: 10 }
      ],
      info: c => `A potentiometer with a motor on its shaft (Alps RK168 and the like), the volume control of an amplifier with a remote: ${+c.params.gangs === 1 ? "one track" : "two tracks on one shaft"}, ${c.params.taper === "lin" ? "linear" : "audio (log) taper: about 10 % of the track at half travel"}. `
        + `The motor is made for 4.5 V and takes about 100 mA; plus on M+ turns it clockwise (the wiper towards pin 2), plus on M− back, end to end in about ${+c.params.travel || 10} s at 4.5 V and slower on less. A slipping clutch sits between motor and shaft: at an end stop the motor turns on and nothing breaks, and the knob can always be turned by hand. `
        + "Drive it from an H-bridge (Sensors & actuators › L298N motor driver; a bridge loses about 2 V, so 7 V in gives the motor its 4.5 V), never from a board's pins. A sketch that must know where the knob stands reads a wiper: on a stereo pot of an amplifier both tracks carry sound, so most remotes only run the motor while a key is held. "
        + "In a run the wipers move with the motor, and the drawing and the percentage follow; Position at the start is where a run begins. The motor's inductance and noise are not simulated.",
      build: (c, net, alloc, out) => {
        const m = POTMOTOR, q = dcMotorNet(m, 0), x = alloc(), two = +c.params.gangs !== 1, keys = ["M+", "X", "M-", "1", "W", "2"].concat(two ? ["1b", "Wb", "2b"] : []);
        out.push(...dcMotorEls(c.id, net("M+"), x, net("M-"), m, q));
        ["1", "W", "2"].concat(two ? ["1b", "Wb", "2b"] : []).forEach(k => out.push({ id: c.id + "#l" + k, kind: "R", nodes: [net(k), 0], r: 1e10, internal: true }));
        out.push({ id: c.id, kind: "DISP", chip: "MOTOR", model: "MOTOR", opt: { k: q.k, ratio: 1, r: m.r, v0: m.v, pot: { r: Math.max(+c.params.r || 100e3, 1), taper: c.params.taper === "lin" ? "lin" : "log", gangs: two ? 2 : 1, pos: Math.max(0, Math.min(1, +c.params.pos || 0)), e0: q.e0, travel: Math.max(1, +c.params.travel || 10) } },
          nodes: [0, 0, net("M+"), x, ...keys.slice(2).map(k => net(k))], keys, wired: keys.map(() => true) });
      }
    },
    // the L298N motor driver module (the red board with the heatsink): two full bridges; the model in
    // sim-chips.js sets each output by its input and its bridge's enable; here the module's 5 V regulator,
    // and what it takes at rest
    l298n: {
      name: "L298N motor driver", prefix: "DA", group: "Sensors & actuators", bbox: [-40, -74, 40, 74],
      defaults: { reg: "on" },
      pins: () => [...[["ENA", "enable of bridge A: high runs it; PWM here sets the speed (a jumper holds it high when nothing is wired)"], ["IN1", "bridge A: high puts OUT1 on the supply, low on ground"], ["IN2", "bridge A: high puts OUT2 on the supply, low on ground"], ["IN3", "bridge B: OUT3"], ["IN4", "bridge B: OUT4"], ["ENB", "enable of bridge B (a jumper holds it high when nothing is wired)"]].map(([id, name], i) => ({ id, x: -40, y: -50 + i * 20, t: id, name })),
        ...[["OUT1", "OUT1", "bridge A, to the motor"], ["OUT2", "OUT2", "bridge A, to the motor"], ["VS", "12V", "motor supply plus, 5 to 35 V (to 12 V with the regulator's jumper on)"], ["GND", "GND", "ground: the supply's minus and the sketch board's ground"], ["5V", "5V", "5 V out from the module's regulator (jumper on), or its logic supply in (jumper off)"], ["OUT3", "OUT3", "bridge B, to the motor"], ["OUT4", "OUT4", "bridge B, to the motor"]].map(([id, t, name], i) => ({ id, x: 40, y: -60 + i * 20, t, name }))],
      value: () => "L298N",
      fields: [{ key: "reg", label: "5 V regulator jumper", kind: "select", wide: true, options: [["on", "On: the module makes its own 5 V (supply 7 to 12 V)"], ["off", "Off: feed the 5V pin from the board (supply over 12 V)"]] }],
      info: c => "The L298N motor driver module: two full bridges for two DC motors or one two-coil stepper, 5 to 35 V, 2 A a bridge. IN1 and IN2 set the two ends of motor A (OUT1, OUT2): one high and one low runs it one way, swapped the other way, both the same brakes it; ENA high runs the bridge, low lets the motor coast, and analogWrite() on ENA sets the speed. IN3, IN4 and ENB do the same for motor B. The module's jumpers hold ENA and ENB high: leave the pins open for full speed. "
        + "The chip is an old bipolar one: about 2 V of the supply stays in it at 1 A (1.2 V even with no load), so a 6 V motor wants 8 V in, and it runs hot above 1 A. "
        + (c.params.reg === "off" ? "With the regulator's jumper off the 5V pin is the logic supply: wire it to the board's 5 V pin. " : "With the regulator's jumper on (as sold) the module makes its own 5 V from a supply of 7 to 12 V and the 5V pin is an output that can feed the sketch board; over 12 V take the jumper off. ")
        + "Join GND to the sketch board's ground. For a stepper: Stepper motor(200, IN1, IN2, IN3, IN4); with one coil on OUT1 and OUT2 and the other on OUT3 and OUT4. The chip's switching times and its heat are not simulated.",
      build: (c, net, alloc, out, ctx) => {
        const g = net("GND"), vs = net("VS"), v5 = net("5V"), reg = c.params.reg !== "off";
        if (g === undefined) return;
        const wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k)), R = (k, a, b, r) => out.push({ id: c.id + "#" + k, kind: "R", nodes: [a, b], r, internal: true });
        const INS = ["ENA", "IN1", "IN2", "IN3", "IN4", "ENB"], OUTS = ["OUT1", "OUT2", "OUT3", "OUT4"];
        R("lg", g, 0, 1e9); R("qs", vs, g, 800); R("q5", v5, g, 140);
        INS.forEach(k => R("pi" + k, net(k), g, 1e6));
        if (reg) {
          // the 78M05: 5 V once the supply is 7 V, 2 V under the supply below that
          const raw = alloc(), head = BX.sub(BX.v(2, 3), BX.n(2));
          out.push({ id: c.id + "#reg", kind: "B", nodes: [raw, g, vs, g], out: "v", ast: BX.q(BX.gt(head, BX.n(5)), BX.n(5), BX.q(BX.gt(head, BX.n(0)), head, BX.n(0))), internal: true });
          R("ro", raw, v5, 1);
        }
        OUTS.forEach(k => R("lo" + k, net(k), g, 10e6));
        const keys = [...INS, ...OUTS, "VS", "5V"];
        out.push({ id: c.id, kind: "DISP", chip: "L298N", model: "L298N", opt: { open: INS.filter(k => !wired(k)), reg }, nodes: [g, g, ...keys.map(k => net(k))], keys, wired: keys.map(k => wired(k)) });
      }
    },
    // a motor driver IC (L293D, L298, L6203, TB6612FNG, DRV8833, DRV8871, BTS7960B, VNH2SP30-E, VNH5019A-E): the model in
    // sim-chips.js ("MDRV") sets each output by the truth table; here the pins, the inputs' pull-downs and the reference
    // node the chip's own currents are drawn from
    mdrv: {
      name: "Motor driver IC", prefix: "DA", group: "Integrated circuits",
      defaults: { model: "DRV8833" },
      bbox: c => mdrvGeom(mdrvOf(c)).bbox,
      pins: c => mdrvGeom(mdrvOf(c)).pins.map(p => ({ id: p.id, x: p.x, y: p.y, t: p.t, name: p.name, side: p.side })),
      pinNumbers: c => Object.fromEntries(mdrvOf(c).pins.map(p => [p[0], p[3]])),
      value: c => (MOTOR_DRIVERS[c.params.model] ? c.params.model : "DRV8833"),
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(MOTOR_DRIVERS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const k = MOTOR_DRIVERS[c.params.model] ? c.params.model : "DRV8833", m = mdrvOf(c), lim = [];
        if (m.ocp) lim.push(`an overcurrent trip at ${m.ocp} A (off for ${m.tRetry * 1e3} ms, then it tries again)`);
        if (m.ilimHs) lim.push(m.logic === "bts" ? `a current limit at ${m.ilimHs} A (upper) and ${m.ilimLs} A (lower): the other switch takes over for ${Math.round(m.tcl * 1e6)} µs` : `the upper switches limited at ${m.ilimHs} A${m.ilimLs ? `, the lower ones off past ${m.ilimLs} A` : ""}: the half bridge latches off until its input toggles`);
        if (m.chop === "sense") lim.push(`current regulation: a sense resistor on ${Object.values(m.sense).filter((x, i, a) => a.indexOf(x) === i).join(" / ")} holds the current to 0.2 V / R (the bridge brakes ${Math.round(m.toff * 1e6)} µs)`);
        if (m.chop === "ilim") lim.push(`current regulation set by the ILIM resistor: 64 kV / R (the bridge brakes ${Math.round(m.toff * 1e6)} µs)`);
        if (m.cs) lim.push(`current sense on ${m.cs}: the upper switch's current / ${m.k}`);
        const tt = { l293: "Each driver's output follows its input while its enable pair is high; with the enable low it is open. Two drivers make a bridge: one input high and the other low runs a motor, both the same brakes it, the enable low lets it coast.",
          l298: "IN1 and IN2 set OUT1 and OUT2 while ENA is high: one high and one low runs the motor, both the same brakes it, ENA low lets it coast (PWM on ENA sets the speed). IN3, IN4 and ENB do the same for bridge B.",
          l6203: "IN1 and IN2 set OUT1 and OUT2 while ENABLE is high: one high and one low runs the motor, both the same brakes it, ENABLE low turns every transistor off.",
          tb6612: "Per bridge: IN1 high and IN2 low runs it one way (CW), the other way round CCW, both high brakes, both low stops (outputs open); with the inputs set, PWM high drives and low brakes, so PWM sets the speed. STBY low opens every output.",
          in2: m.sleep ? "Per bridge: xIN1 high and xIN2 low runs it forward, swapped in reverse, both high brakes (slow decay), both low coasts (outputs open). PWM on one input sets the speed. nSLEEP low puts it to sleep." : "IN1 high and IN2 low runs it forward, swapped in reverse, both high brakes, both low coasts (outputs open) and after a millisecond it sleeps. PWM on one input sets the speed.",
          bts: "One half bridge: INH high wakes it, then IN high turns the upper switch on (OUT to VS) and low the lower one. Two of them make a full bridge for one motor.",
          vnh: "INA and INB set each half: high to VCC, low to ground (both high or both low brakes). PWM low turns the lower switches off, so PWM sets the speed. ENA/DIAGA and ENB/DIAGB must be pulled up to run; the chip pulls them low on a fault." }[m.logic];
        return `${k} (${m.maker}, ${m.sheet}): ${m.use}. ${tt} ` +
          `Each transistor ${m.hs.vd ? `drops about ${(m.hs.vd + m.hs.r * m.imax / 2).toFixed(1)} V at ${m.imax / 2} A (bipolar)` : `${fmtEng(m.hs.r, "Ω")} upper, ${fmtEng(m.ls.r, "Ω")} lower`}; ${m.imax} A an output for long, ${m.ipk} A peak. Diodes: ${m.diodes}. ` +
          `Modelled: the truth table${m.sleep || m.tsleep || m.logic === "bts" || m.logic === "tb6612" ? ", sleep" : ""}, the undervoltage lockout (${m.uv} V)${m.ov ? `, the overvoltage lockout (${m.ov} V)` : ""}${lim.length ? ", " + lim.join(", ") : ""}, the supply current, and the junction temperature its losses make in still air (${m.rth} K/W, shutdown at ${m.tsd} °C: it warns). ` +
          `Not modelled: switching times (${fmtEng(m.tpd, "s")} delay${m.dead ? `, ${fmtEng(m.dead, "s")} dead time` : ""}; PWM up to ${fmtEng(m.fpwm, "Hz")}), the charge pump and bootstrap pins, the thermal shutdown itself.`;
      },
      build: (c, net, alloc, out, ctx) => {
        const m = mdrvOf(c), g = net("GND");
        if (g === undefined) return;
        const wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k)), R = (k, a, b, r) => { if (a !== undefined && b !== undefined) out.push({ id: c.id + "#" + k, kind: "R", nodes: [a, b], r, internal: true }); };
        const ids = m.pins.map(p => p[0]).filter(k => k !== "GND"), side = k => (m.pins.find(p => p[0] === k) || [])[2];
        R("lg", g, 0, 1e9);
        // inputs: their pull-downs (the sleep pin's own), the rest a leak; outputs and the other pins a leak
        ids.forEach(k => R("p" + k, net(k), g, side(k) === "l" && m.rpd && k !== "ILIM" && k !== "SR" ? (k === m.sleep && m.rpdSleep ? m.rpdSleep : m.rpd) : 10e6));
        // the chip's own 1 V reference node: the ILIM and fault currents and the L6203's VREF come from it
        const ref = alloc(); out.push({ id: c.id + "#ref", kind: "V", nodes: [ref, g], v: 1, internal: true });
        const keys = [...ids, "REF"], nodes = keys.map(k => (k === "REF" ? ref : net(k)));
        const s = { logic: m.logic, vs: m.vs, vlog: m.vlog, vlogMin: m.vlogMin, uvLog: m.uvLog, rel: m.rel, vil: m.vil, vih: m.vih, vihInh: m.vihInh, sleepVil: m.sleepVil, sleepVih: m.sleepVih, sleep: m.sleep, fault: m.fault,
          hs: m.hs, ls: m.ls, imax: m.imax, ipk: m.ipk, vmax: m.vmax, vmin: m.vmin, uv: m.uv, uvOn: m.uvOn, ov: m.ov, ocp: m.ocp, tRetry: m.tRetry, chop: m.chop, vtrip: m.vtrip, toff: m.toff, sense: m.sense,
          ilimHs: m.ilimHs, ilimLs: m.ilimLs, tcl: m.tcl, latch: m.latch, cs: m.cs, csDis: m.csDis, k: m.k, ifault: m.ifault, iq: m.iq, iqLog: m.iqLog, isleep: m.isleep, tsleep: m.tsleep, rth: m.rth, rthc: m.rthc, tsd: m.tsd };
        out.push({ id: c.id, kind: "DISP", chip: "MDRV", model: "MDRV", opt: { s, open: ids.filter(k => side(k) === "l" && !wired(k)) }, nodes: [g, g, ...nodes], keys, wired: keys.map(k => k === "REF" || wired(k)) });
      }
    },
    // a MOSFET/IGBT gate driver (TC4427, UCC27524, IR2104, IR2110): each input read with its thresholds (CMOS
    // Schmitt inputs as shares of the logic supply), the undervoltage lockouts, each output's logic with its turn-on
    // and turn-off delays, and its output stage as a pull-up and a pull-down switch behind their resistances
    gdrv: {
      name: "Gate driver IC", prefix: "DA", group: "Integrated circuits",
      defaults: { model: "UCC27524" },
      bbox: c => mdrvGeom(gdrvOf(c)).bbox,
      pins: c => mdrvGeom(gdrvOf(c)).pins.map(p => ({ id: p.id, x: p.x, y: p.y, t: p.t, name: p.name, side: p.side })),
      pinNumbers: c => Object.fromEntries(gdrvOf(c).pins.map(p => [p[0], p[3]])),
      value: c => (GATE_DRIVERS[c.params.model] ? c.params.model : "UCC27524"),
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(GATE_DRIVERS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const k = GATE_DRIVERS[c.params.model] ? c.params.model : "UCC27524", m = gdrvOf(c), o0 = m.outs[0];
        const how = { TC4427: "Each output follows its input: high puts VDD on the gate, low pulls it to ground.",
          UCC27524: "Each output follows its input while its enable is high (the enables float high); both outputs stay low until VDD passes the lockout.",
          IR2104: "One input runs a half bridge: IN high turns HO on (the upper MOSFET), low turns LO on, with a dead time between the two (the turn-on delay is longer than the turn-off). SD low turns both off. HO swings between VB and VS: a bootstrap capacitor from VB to VS, charged through a diode from VCC while LO is on, feeds it.",
          IR2110: "Two inputs, HIN for HO and LIN for LO (no dead time of its own: the controller gives it); SD high turns both off. Its logic runs from its own supply VDD over VSS (3.3–20 V), so drive it from the controller's supply: the inputs switch at about 0.63 and 0.4 of VDD. HO swings between VB and VS from a bootstrap capacitor." }[k];
        const uv = m.uv.length ? ` Undervoltage lockout: ${m.uv.map(u => `${u.p}–${u.n} on at ${u.on} V, off below ${u.off} V`).join("; ")} (outputs low).` : "";
        return `${k} (${m.maker}, ${m.sheet}): ${m.use}. ${how}${uv} ` +
          `Output stage: ${fmtEng(o0.roh, "Ω")} up, ${fmtEng(o0.rol, "Ω")} down (from the datasheet's peak currents), delays ${fmtEng(o0.ton, "s")} on, ${fmtEng(o0.toff, "s")} off. ` +
          `Modelled: the thresholds, pulls, lockouts, delays and output resistances, the supply currents. The gate's charging current and the driver's losses come from the circuit; the readout gives the junction temperature (${m.rth} K/W). Not modelled: input filters, the IR parts' dV/dt limits.`;
      },
      build: (c, net, alloc, out, ctx) => {
        const m = gdrvOf(c), g = net(m.gnd);
        if (g === undefined) return;
        const id = c.id, wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k)), key = k => `${id}#k${k}`;
        const R = (k, a, b, r) => { if (a !== undefined && b !== undefined && a !== b) out.push({ id: `${id}#${k}`, kind: "R", nodes: [a, b], r, internal: true }); };
        const D = (k, a, b) => out.push({ id: `${id}#${k}`, kind: "D", nodes: [a, b], is: 1e-14, n: 1, internal: true });
        R("lg", g, 0, 1e9);
        m.pins.forEach(p => { if (p[0] !== m.gnd) R("lk" + p[0], net(p[0]), g, 10e6); });
        const vdd = net(m.vdd), vlog = net(m.vlog || m.vdd), vss = net(m.vss || m.gnd);
        R("iq", vdd, g, 12 / m.iq); if (m.vb) R("iqb", net(m.vb), net(m.vs), 12 / m.iqbs); if (m.vlog) R("iqd", vlog, vss, 5 / m.iqdd);
        Object.entries(m.ins).forEach(([k, q]) => {
          const n = net(k); if (n === undefined) return;
          if (q.pd) R("pd" + k, n, vss, q.pd); if (q.pu) R("pu" + k, n, vlog, q.pu);
          if (q.rel) { if (vlog !== undefined) out.push({ id: `${id}#in${k}`, kind: "ADC", nodes: [n, vss, vlog], out: key(k), p: { lo: q.rel[1], hi: q.rel[0], hyst: true, rise: 0, fall: 0 }, internal: true }); }
          else out.push({ id: `${id}#in${k}`, kind: "ADC", nodes: [n], out: key(k), p: { lo: q.vil, hi: q.vih, hyst: true, rise: 0, fall: 0 }, internal: true });
        });
        // each lockout reads its supply pair through a unity-gain copy to ground
        m.uv.forEach(u => {
          const a = net(u.p), b = net(u.n); if (a === undefined || b === undefined) return;
          const e = alloc();
          out.push({ id: `${id}#e${u.id}`, kind: "E", nodes: [e, 0, a, b], gain: 1, internal: true }, { id: `${id}#r${u.id}`, kind: "R", nodes: [e, 0], r: 1e6, internal: true },
            { id: `${id}#in${u.id}`, kind: "ADC", nodes: [e], out: key(u.id), p: { lo: u.off, hi: u.on, hyst: true, rise: 0, fall: 0 }, internal: true });
        });
        m.outs.forEach(o => {
          const on = net(o.id), hi = net(o.hi), lo = net(o.lo);
          if (on === undefined || hi === undefined || lo === undefined || !wired(o.id)) return;
          const n = o.ins.length, table = Array.from({ length: 1 << n }, (_, ix) => (o.f(...o.ins.map((_, b) => !!((ix >> b) & 1))) ? "1" : "0")).join("");
          const m1 = alloc(), m2 = alloc();
          out.push({ id: `${id}#f${o.id}`, kind: "DIG", type: "lut", in: o.ins.map(key), out: [key(o.id)], p: { table_values: table, rise_delay: o.ton, fall_delay: o.toff }, internal: true },
            { id: `${id}#u${o.id}`, kind: "DIG", type: "open_e", in: [key(o.id)], out: [key(o.id + "u")], p: { rise_delay: 1e-12, fall_delay: 1e-12, open_delay: 1e-12 }, internal: true },
            { id: `${id}#d${o.id}`, kind: "DIG", type: "open_c", in: [key(o.id)], out: [key(o.id + "d")], p: { rise_delay: 1e-12, fall_delay: 1e-12, open_delay: 1e-12 }, internal: true },
            { id: `${id}#pu${o.id}`, kind: "DAC", nodes: [m1, lo, hi], in: key(o.id + "u"), p: { trise: 5e-9, tfall: 5e-9, tri: true }, internal: true },
            { id: `${id}#pd${o.id}`, kind: "DAC", nodes: [m2, lo, hi], in: key(o.id + "d"), p: { trise: 5e-9, tfall: 5e-9, tri: true }, internal: true });
          R("rh" + o.id, m1, on, o.roh); R("rl" + o.id, m2, on, o.rol);
          D("ch" + o.id, on, hi); D("cl" + o.id, lo, on);
        });
      }
    },
    // a Darlington driver array (ULN2003A, ULN2803A, UDN2981A): each wired channel built from its transistors and
    // resistors as the maker draws it (the values fitted to the typical saturation and input curves), its clamp diode
    // and the output's leak; a channel whose output is not wired is left out
    darl: {
      name: "Darlington driver array", prefix: "DA", group: "Integrated circuits",
      defaults: { model: "ULN2003A" },
      bbox: c => mdrvGeom(darlOf(c)).bbox,
      pins: c => mdrvGeom(darlOf(c)).pins.map(p => ({ id: p.id, x: p.x, y: p.y, t: p.t, name: p.name, side: p.side })),
      pinNumbers: c => Object.fromEntries(darlOf(c).pins.map(p => [p[0], p[3]])),
      value: c => (DARLINGTONS[c.params.model] ? c.params.model : "ULN2003A"),
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(DARLINGTONS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const k = DARLINGTONS[c.params.model] ? c.params.model : "ULN2003A", m = darlOf(c);
        const how = m.src ? `Each input taken high (2.4 V or more; it draws about 140 µA at 2.4 V and 310 µA at 3.85 V) switches its output to VS through a PNP and a Darlington: the load goes from the output to ground, and about ${m.drop[0]} V is lost at 100 mA, ${m.drop[2]} V at 350 mA. A diode from ground to each output takes an inductive load's kick.`
          : `Each input taken high (from 5 V or 3.3 V logic: it draws about 1 mA at 3.85 V through its ${fmtEng(m.rin, "Ω")} resistor) turns its Darlington on and the output sinks the load's current to ground with about ${m.vsat[0]} V left at 100 mA, ${m.vsat[1]} V at 200 mA and ${m.vsat[2]} V at 350 mA. Each output has a diode to COM: wire COM to the supply of a relay, solenoid or motor and the diode takes the coil's kick.`;
        return `${k} (${m.maker}, ${m.sheet}): ${m.use}. ${how} ` +
          `Outputs may be joined for more current. Up to ${m.imax * 1000} mA an output, ${m.vmax} V off; the package's limit is its losses: ${m.rth} K/W in still air (${m.pkg}${m.smd ? `, also ${m.smd}` : ""}). ` +
          `Modelled: each channel's transistors (saturation, input current, gain), the clamp diodes, leakage. The readout adds the losses and the junction temperature. Not modelled: switching times (on ${fmtEng(m.ton, "s")}, off ${fmtEng(m.toff, "s")}), the thermal limit itself.`;
      },
      build: (c, net, alloc, out, ctx) => {
        const m = darlOf(c), g = net("GND");
        if (g === undefined) return;
        const id = c.id, wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k));
        const R = (k, a, b, r) => out.push({ id: `${id}#${k}`, kind: "R", nodes: [a, b], r, internal: true });
        const Q = (k, n, mdl) => out.push({ id: `${id}#${k}`, kind: "BJT", nodes: n, model: Object.assign({ br: 1, vaf: 100, nf: 1, rb: 0, re: 0 }, mdl), internal: true });
        const D = (k, a, b, is, n) => out.push({ id: `${id}#${k}`, kind: "D", nodes: [a, b], is, n, internal: true });
        R("lg", g, 0, 1e9);
        const top = m.src ? net("VS") : net("COM");
        if (top !== undefined) R("lt", top, g, 10e6);
        for (let i = 1; i <= m.n; i++) {
          const o = net("OUT" + i); let inn = net("IN" + i);
          if (inn !== undefined) R("li" + i, inn, g, 10e6);
          if (o === undefined || !wired("OUT" + i)) continue;
          if (inn === undefined) inn = alloc();
          R("lo" + i, o, g, 10e6);
          if (!m.src) {
            // ULN: input resistor, Q1 driving Q2, the base–emitter resistors, Q2's emitter resistance to E
            const b1 = alloc(), b2 = alloc(), e2 = alloc();
            R("ri" + i, inn, b1, m.rin); R("rb" + i, b1, b2, m.rbe1); R("rc" + i, b2, e2, m.rbe2); R("re" + i, e2, g, m.re);
            Q("qa" + i, [o, b1, b2], { pol: 1, is: m.is1, bf: m.bf, ikf: 0.3 }); Q("qb" + i, [o, b2, e2], { pol: 1, is: m.is2, bf: m.bf, ikf: 1.5 });
            // the clamp diode to COM (1.7 V at 350 mA) and the substrate diode from E
            if (top !== undefined) { const d = alloc(); D("dc" + i, o, d, 1e-11, 1.5); R("rd" + i, d, top, 2.2); }
            D("ds" + i, g, o, 1e-14, 1);
          } else if (top !== undefined) {
            // UDN: input stage (limited by its second transistor), the PNP level shift, the Darlington to the output
            const b0 = alloc(), e0 = alloc(), pb = alloc(), db = alloc(), b2 = alloc(), e2 = alloc();
            R("ri" + i, inn, b0, m.rin); R("r0" + i, e0, g, 1500); R("rp" + i, top, pb, 20000); R("rb" + i, db, b2, 7200); R("re" + i, e2, o, 0.7); R("rc" + i, b2, o, 3000);
            Q("qa" + i, [pb, b0, e0], { pol: 1, is: 1e-15, bf: 100, ikf: 0.05 }); Q("ql" + i, [b0, e0, g], { pol: 1, is: 1e-15, bf: 100, ikf: 0.05 });
            Q("qp" + i, [db, pb, top], { pol: -1, is: 1e-14, bf: 50, ikf: 0.1 });
            Q("q1" + i, [top, db, b2], { pol: 1, is: 1e-14, bf: 100, ikf: 0.3 }); Q("q2" + i, [top, b2, e2], { pol: 1, is: 3e-15, bf: 100, ikf: 1.5 });
            const d = alloc(); D("dc" + i, g, d, 1e-11, 1.5); R("rd" + i, d, o, 2.2);
          }
        }
      }
    },
    // a sensorless BLDC driver IC (DRV10983): the model in sim-chips.js drives U, V, W from its start sequence and its
    // back-EMF estimate; here the pins, leaks and the 1 V reference node its regulators are stamped from
    bldcdrv: {
      name: "BLDC motor driver IC", prefix: "DA", group: "Integrated circuits",
      defaults: { model: "DRV10983", motor: "", speed: "analog", reg: "buck", vreg: "3.3" },
      bbox: c => mdrvGeom(bldcDrvOf(c)).bbox,
      pins: c => mdrvGeom(bldcDrvOf(c)).pins.map(p => ({ id: p.id, x: p.x, y: p.y, t: p.t, name: p.name, side: p.side })),
      pinNumbers: c => Object.fromEntries(bldcDrvOf(c).pins.map(p => [p[0], p[3]])),
      value: c => (BLDC_DRIVERS[c.params.model] ? c.params.model : "DRV10983"),
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(BLDC_DRIVERS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "motor", label: "EEPROM set for", kind: "select", wide: true, options: () => [["", "Its factory EEPROM (Rm 1.54 Ω, Kt 205 mV/Hz)"], ...Object.entries(BLDCS).map(([k, m]) => [k, `${k} (Rm ${fmtEng(m.rll / 2, "Ω", 2)}, Kt ${Math.round(m.kt * 2 * Math.PI / m.pp * 1000)} mV/Hz)`])] },
        { key: "speed", label: "SPEED input", kind: "select", options: [["analog", "Analogue (0.1–3 V)"], ["pwm", "PWM duty"]] },
        { key: "reg", label: "Regulator", kind: "select", options: [["buck", "Buck (47 µH on SW)"], ["linear", "Linear (39 Ω on SW)"]] },
        { key: "vreg", label: "VREG", kind: "select", options: [["3.3", "3.3 V (factory)"], ["5", "5 V"]] }],
      info: c => {
        const p = c.params, mot = BLDCS[p.motor], ee = drv10983Eeprom(p);
        return "TI DRV10983 (SLVSCP6H): a three-phase BLDC motor driver without Hall sensors. It drives the motor with sine-shaped voltages (quiet: the line-to-line voltage is a sine, one phase at a time held at ground) and finds the rotor from the back-EMF it estimates out of its own phase currents, the motor's resistance Rm and its back-EMF constant Kt, both kept in its EEPROM. "
          + `Here the EEPROM is ${mot ? `set for the ${p.motor}: Rm ${fmtEng(mot.rll / 2, "Ω", 3)} (half its line-to-line resistance), Kt ${Math.round(mot.kt * 2 * Math.PI / mot.pp * 1000)} mV/Hz (its line-to-line back-EMF a hertz of electrical speed), the advance in mode 1 (tadv = tSETTING × (U − BEMF)/U, tSETTING ${Math.round(mot.lll / mot.rll * 1e6)} µs = its L/R: none unloaded, more with the current), the acceleration current limit at its ${Math.min(mot.i, 2.4)} A (2.4 A at most), the lock limit at 1.5 × that (3.2 A at most) and the open-loop start current at the largest step within 85 % of it` : "as it leaves the factory: Rm 1.54 Ω, Kt 205 mV/Hz. Set it for the motor (the field above): the motor will not run well on another motor's values"}; 0x20–0x2B: ${ee.map(x => x.toString(16).toUpperCase().padStart(2, "0")).join(" ")}. `
          + "Start (factory settings): it finds the rotor (inductive sense, IPD), turns the field in open loop at 0.8 A, speeding up at 4.5 Hz/s + 3.3 Hz/s², and at 12 Hz electrical hands over to closed loop. The speed command sets the drive's amplitude, not the speed: SPEED 0.1 V to 3 V (analogue, 0 to 100 %) or a PWM duty (1 to 100 kHz), or SpdCtrl over I²C; under 0.1 V (30 mV) it stops and goes to standby. DIR picks the direction. "
          + "Limits (factory): the acceleration current limit 1.2 A (it holds the drive under Rm × 1.2 A + the back-EMF), the lock detection current limit 2 A, overcurrent 3–4 A, 2 A continuous; a locked or lost motor stops it for 5 s, then it tries again. FG gives a pulse an electrical turn (open drain: a pull-up to V3P3). "
          + "Its own supply: a regulator on SW (47 µH and 10 µF for buck, 5 V or 3.3 V for up to 100 mA outside; or 39 Ω for linear, inside use only), V3P3 (5 mA) and V1P8 (1 µF each), the charge pump (0.1 µF CPP–CPN, 1 µF VCP–VCC). I²C at 0x52: the speed, period, Kt, current, supply and fault registers, and the EEPROM image (SIdata, then enProgKey 0xB6 and eeWrite with VCC at 22 V or more). "
          + "Simulated: the start sequence (IPD as a short align: the inductive sense itself is not simulated), the back-EMF estimate and the drive angle with its advance, the speed command, the current limits, the lock detects, standby, FG, UVLO (7.1 V), the junction temperature (36 °C/W) and thermal shutdown, the regulators (averaged) and the registers. Not simulated: the PWM switching (25 kHz), dead time, ISD, reverse drive and brake starts.";
      },
      build: (c, net, alloc, out, ctx) => {
        const m = bldcDrvOf(c), g = net("GND"), vcc = net("VCC");
        if (g === undefined || vcc === undefined) return;
        const wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k)), R = (k, a, b, r) => { if (a !== undefined && b !== undefined) out.push({ id: c.id + "#" + k, kind: "R", nodes: [a, b], r, internal: true }); };
        const ids = m.pins.map(p => p[0]).filter(k => k !== "GND" && k !== "VCC");
        R("lg", g, 0, 1e9); R("lv", vcc, g, 10e6);
        // PGND and SWGND joined to GND under the pad; SPEED's pull-down (55 kΩ), the other pins a leak
        ["PGND", "SWGND"].forEach(k => { if (wired(k)) R("j" + k, net(k), g, 1e-3); });
        ids.forEach(k => { if (k !== "PGND" && k !== "SWGND") R("p" + k, net(k), g, k === "SPEED" ? 55e3 : 10e6); });
        const ref = alloc(); out.push({ id: c.id + "#ref", kind: "V", nodes: [ref, g], v: 1, internal: true });
        const keys = [...ids.filter(k => k !== "PGND" && k !== "SWGND"), "REF"], nodes = keys.map(k => (k === "REF" ? ref : net(k)));
        const unwired = [];
        if (!wired("SW") || !wired("VREG")) unwired.push("SW and VREG want the regulator's part between them (47 µH for buck, 39 Ω for linear) and 10 µF on VREG: without it the chip has no supply of its own");
        if (!wired("CPP") || !wired("CPN")) unwired.push("CPP and CPN want their 0.1 µF capacitor: the charge pump drives the upper switches");
        out.push({ id: c.id, kind: "DISP", chip: "DRV10983", model: "DRV10983", opt: { ee: drv10983Eeprom(c.params), linear: c.params.reg === "linear", unwired: unwired.length ? unwired : null, serial: c.label || c.id }, nodes: [g, vcc, ...nodes], keys, wired: keys.map(k => k === "REF" || wired(k)) });
      }
    },
    // a stepper motor: each coil a resistor in the circuit (no inductance: its current follows its voltage at
    // once), and a model that reads the coils' currents and turns the rotor after their field (sim-chips.js)
    stepper: {
      name: "Stepper motor", prefix: "M", group: "Sensors & actuators",
      bbox: c => { const n = stepperPins(c).length; return [-30, -(n * 10 + 4), 44, n * 10 + 4]; },
      defaults: { model: "28BYJ-48" },
      pins: c => { const m = stepperModel(c), ids = stepperPins(c), n = ids.length, col = { A: "blue", B: "pink", C: "yellow", D: "orange", COM: "red", "A+": "black", "A-": "green", "B+": "red", "B-": "blue" };
        return ids.map((id, i) => ({ id, x: -30, y: -(n - 1) * 10 + i * 20, name: id === "COM" ? "the coils' middle (red wire): to the motor supply's plus" : `coil ${m.uni ? id : id[0]} (${col[id]} wire)` })); },
      value: c => (STEPPERS[c.params.model] ? c.params.model : "28BYJ-48"),
      fields: [{ key: "model", label: "Motor", kind: "select", wide: true, options: () => Object.entries(STEPPERS).map(([k, m]) => [k, `${k} · ${m.use}`]) }],
      info: c => {
        const m = stepperModel(c), id = STEPPERS[c.params.model] ? c.params.model : "28BYJ-48";
        const speed = `Without load it turns at up to about ${m.top} full steps a second (${Math.round(m.top * 60 / m.per * 10) / 10} turns a minute) and follows about ${Math.round(Math.min(m.top, 0.97 * Math.sqrt(2 * m.acc)) / 10) * 10} from rest; stepped faster it loses steps, and the inspector and the Checks say so. `;
        const sim = "The mark in the drawing turns with the rotor in Run live and stands where a Transient run left it; the inspector counts its steps from where it was first energised. Its coils are plain resistors here: their inductance, the load's torque and resonance are not simulated, so the speeds are those of a free shaft.";
        if (m.uni) return `${id} (${m.use}): two centre-tapped windings, each half ${m.r} Ω, for ${m.v} V (${fmtEng(m.v / m.r, "A", 2)} a coil). Wires: ${m.wires}. The red wire goes to the motor supply's plus, and a driver pulls the four others to ground in turn: a ULN2003 board does it from four pins (Sensors & actuators › ULN2003 driver board). `
          + "Inside is a 32-step motor behind a gearbox of about 64:1: 2048 full steps (4096 half steps) for a turn of the shaft. In a sketch: #include <Stepper.h>, Stepper motor(2048, 8, 10, 9, 11); with IN1–IN4 on pins 8–11 (the middle two swapped: the library's order is coil A, C, B, D), motor.setSpeed(10); motor.step(2048); or AccelStepper motor(AccelStepper::HALF4WIRE, 8, 10, 9, 11); for half steps and ramps. "
          + speed + `It takes its current from the motor supply all the time it is energised, about ${fmtEng(2 * (m.v - 0.9) / m.r, "A", 2)} with two coils on: more than a board's 5 V pin should feed for long, so give it its own supply with the grounds joined. ` + sim;
        return `${id} (${m.use}): two coils of ${m.r} Ω, rated ${m.i0} A each. Wires: ${m.wires} (A+ A− and B+ B− here). `
          + (m.v ? `Its coils take their rated current at ${m.v} V, so an H-bridge (L298N) on a ${m.v} V supply drives it directly; a STEP/DIR driver works too. ` : `Its coils take their rated current at only ${fmtEng(m.i0 * m.r, "V", 2)}: it needs a driver that limits the current (A4988, DRV8825 on 12 V or 24 V, set to ${m.i0} A or less). Straight on 12 V a coil would carry ${fmtEng(12 / m.r, "A", 2)}. `)
          + "200 full steps for a turn (1.8° each); a driver's microsteps divide each further. In a sketch: AccelStepper motor(AccelStepper::DRIVER, stepPin, dirPin); motor.setMaxSpeed(1000); motor.setAcceleration(500); motor.moveTo(200); and motor.run() in loop(). "
          + speed + sim;
      },
      build: (c, net, alloc, out) => {
        const m = stepperModel(c), ids = stepperPins(c), R = (k, a, b, r, int) => out.push(Object.assign({ id: c.id + "#" + k, kind: "R", nodes: [a, b], r }, int ? { internal: true } : {}));
        if (m.uni) ["A", "B", "C", "D"].forEach(k => R("r" + k, net("COM"), net(k), m.r));
        else { R("rA", net("A+"), net("A-"), m.r); R("rB", net("B+"), net("B-"), m.r); }
        ids.forEach(k => R("lk" + k, net(k), 0, 1e9, true));
        out.push({ id: c.id, kind: "DISP", chip: "STEPPER", model: "STEPPER", opt: { uni: !!m.uni, r: m.r, i0: m.i0, per: m.per, top: m.top, acc: m.acc }, nodes: [0, 0, ...ids.map(k => net(k))], keys: ids.slice(), wired: ids.map(() => true) });
      }
    },
    // the ULN2003 board sold with the 28BYJ-48: four of the chip's Darlington switches, each pulling its output
    // to ground while its input is high (about 0.9 V left across it), a diode from each output to the supply
    uln2003: {
      name: "ULN2003 driver board", prefix: "DA", group: "Sensors & actuators", bbox: [-40, -60, 40, 60],
      defaults: {},
      pins: () => [...["IN1", "IN2", "IN3", "IN4"].map((id, i) => ({ id, x: -40, y: -50 + i * 20, t: id, name: `input ${i + 1}: high switches output ${"ABCD"[i]} to ground` })),
        { id: "+", x: -40, y: 30, t: "+", name: "motor supply plus, 5 to 12 V" }, { id: "-", x: -40, y: 50, t: "−", name: "ground (joined to the sketch board's ground)" },
        ...["A", "B", "C", "D"].map((id, i) => ({ id, x: 40, y: -40 + i * 20, t: id, name: `output ${id}: to the motor's ${["blue", "pink", "yellow", "orange"][i]} wire` })),
        { id: "COM", x: 40, y: 40, t: "COM", name: "the motor's red wire: the supply's plus" }],
      value: () => "ULN2003",
      fields: [],
      info: () => "The small driver board sold with the 28BYJ-48 motor: four Darlington switches of a ULN2003A. An input (IN1–IN4) taken high by a board's pin switches its output (A–D) to ground, with about 0.9 V left across the switch; each output has a diode to the supply that takes the coil's kick. "
        + "Wire + and − to the motor's supply (5 V for the 5 V motor, up to 12 V; the − also to the sketch board's ground), IN1–IN4 to four pins, and the motor's five wires to A, B, C, D and COM (its red wire; COM is the supply's plus). A 3.3 V board drives the inputs as well: they switch at about 1.5 V and take about 1 mA. "
        + "Each switch carries up to 500 mA. The board's four red lamps (one for each output) are not drawn. It suits any small load switched to ground: relays, lamps, a unipolar stepper.",
      build: (c, net, alloc, out, ctx) => {
        const g = net("-"), vp = net("+"), wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k));
        out.push({ id: c.id + "#lg", kind: "R", nodes: [g, 0], r: 1e9, internal: true }, { id: c.id + "#rc", kind: "R", nodes: [vp, net("COM")], r: 1e-3, internal: true }, { id: c.id + "#q", kind: "R", nodes: [vp, g], r: 1e6, internal: true });
        ["A", "B", "C", "D"].forEach((o, i) => {
          const inn = net("IN" + (i + 1)), on = net(o), key = c.id + "#k" + o, mid = alloc(), m2 = alloc();
          out.push({ id: c.id + "#ri" + o, kind: "R", nodes: [inn, g], r: 3900, internal: true });
          if (wired("IN" + (i + 1))) out.push({ id: c.id + "#in" + o, kind: "ADC", nodes: [inn, g], out: key, p: { lo: 1.0, hi: 1.7, hyst: true, rise: 0, fall: 0 }, internal: true },
            { id: c.id + "#sw" + o, kind: "DAC", nodes: [mid, g, g], in: key, p: { sw: true, trise: 0, tfall: 0 }, internal: true },
            { id: c.id + "#d" + o, kind: "D", nodes: [on, m2], is: 1e-14, n: 1, internal: true }, { id: c.id + "#rs" + o, kind: "R", nodes: [m2, mid], r: 1.5, internal: true });
          out.push({ id: c.id + "#f" + o, kind: "D", nodes: [on, net("COM")], is: 1e-12, n: 1.5, internal: true }, { id: c.id + "#lo" + o, kind: "R", nodes: [on, g], r: 10e6, internal: true });
        });
      }
    },
    // a STEP/DIR stepper driver module (Pololu's A4988 or DRV8825 carrier, a TMC2208 or TMC2209 SilentStepStick): its
    // translator and its two bridges are a model in sim-chips.js; here its pins' pull resistors as the module has them
    stepdrv: {
      name: "Stepper driver (A4988, DRV8825, TMC2208, TMC2209)", prefix: "DA", group: "Sensors & actuators", bbox: c => (stepdrvModel(c).tmc ? [-40, -100, 40, 80] : [-40, -80, 40, 80]),
      defaults: { model: "A4988", ilim: 1 },
      pins: c => {
        const m = stepdrvModel(c), drv = m === STEPDRVS.DRV8825, tmc = !!m.tmc, t209 = m.name === "TMC2209", t = id => m.t[id] || id;
        const L = tmc
          ? [["EN", "enable: low switches the outputs on, high lets the motor go (no pull resistor on the module)"], ["MS1", "step size, bit 1 (pulled down)"], ["MS2", "step size, bit 2 (pulled down)"],
            ["MS3", t209 ? "SPREAD: low (or open) the quiet stealthChop chopper, high spreadCycle" : "PDN_UART: low (or open) lowers the current at standstill, high keeps it (the module's jumper picks this pin)"],
            ["RST", t209 ? "PDN_UART: low (or open) lowers the current at standstill, high keeps it (the module's jumper picks this pin)" : "not connected (the other place of the module's PDN_UART jumper)"],
            ["SLP", t209 ? "not connected (the other place of the module's PDN_UART jumper)" : "not connected"], ["STEP", "each rising edge is one step"], ["DIR", "direction"]]
          : [["EN", "enable: low (or open) switches the outputs on"], ["MS1", "step size, bit 1"], ["MS2", "step size, bit 2"], ["MS3", "step size, bit 3"], ["RST", drv ? "reset: high to run (wire it to the logic supply)" : "reset: high to run (join it to SLP)"], ["SLP", drv ? "sleep: high to run (wire it to the logic supply)" : "sleep: high to run (pulled up on the module)"], ["STEP", "each rising edge is one step"], ["DIR", "direction"]];
        const R = [["VMOT", `motor supply, ${m.vm[0]} to ${m.vm[1]} V (100 µF across it)`], ["GNDM", "motor supply ground"], ["2B", "coil 2"], ["2A", "coil 2"], ["1A", "coil 1"], ["1B", "coil 1"], ["VDD", drv ? "fault output (not simulated): leave it open" : tmc ? "logic supply VIO, 3 to 5.25 V" : "logic supply, 3 to 5.5 V"], ["GND", "logic ground"]];
        const T = tmc ? [["DIAG", -20, "error output: high after a short or overheating, until EN goes high"], ["VREF", 0, "current setting: the trimmer's wiper (peak current = VREF × " + fmtEng(1 / m.vref, "A", 3) + "/V up to 2.5 V); drive it to set the current from a DAC"], ["INDEX", 20, "a pulse every 4 full steps (coil B's current crossing zero upwards)"]] : [];
        return [...L.map(([id, name], i) => ({ id, x: -40, y: -70 + i * 20, t: t(id), name })), ...R.map(([id, name], i) => ({ id, x: 40, y: -70 + i * 20, t: id === "GNDM" ? "GND" : t(id), name })), ...T.map(([id, x, name]) => ({ id, x, y: -100, t: id, name }))];
      },
      value: c => `${stepdrvModel(c).name} ${fmtEng(Math.max(0.02, +c.params.ilim || 1), "A", 2)}`,
      fields: [{ key: "model", label: "Module", kind: "select", wide: true, options: [["A4988", "A4988 · 8–35 V, 1 A (2 A cooled), to 1/16 step"], ["DRV8825", "DRV8825 · 8.2–45 V, 1.5 A (2.2 A cooled), to 1/32 step"], ["TMC2208", "TMC2208 · 5.5–35 V, 1.2 A RMS, to 1/16 step, silent"], ["TMC2209", "TMC2209 · 5.5–28 V, 2 A RMS, to 1/64 step, silent"]] },
        { key: "ilim", label: "Current limit", unit: "A", kind: "number", min: 0.05, max: 2.5, dflt: 1 }],
      info: c => {
        const m = stepdrvModel(c), drv = m === STEPDRVS.DRV8825, i = Math.max(0.02, +c.params.ilim || 1);
        if (m.tmc) {
          const t209 = m.name === "TMC2209";
          return `${m.name} silent stepper driver module (Trinamic, now Analog Devices; the SilentStepStick layout of Watterott, BIGTREETECH and others): each rising edge on STEP moves the motor one step in the direction DIR gives, as an A4988 does, and it fits the same sockets. Inside, every step is cut into 256 microsteps (MicroPlyer) and the default stealthChop chopper drives the coils with almost no noise. Motor supply ${m.vm[0]} to ${m.vm[1]} V on VMOT with 100 µF across it; logic supply VIO 3 to 5.25 V (the chip itself runs from VMOT: give it VMOT before VIO). `
            + `Current limit: here the peak in a coil; ${fmtEng(i, "A", 2)} is ${fmtEng(i / Math.SQRT2, "A", 2)} RMS and ${fmtEng(i * m.vref, "V", 3)} on VREF (with the module's 0.11 Ω sense resistors: IRMS = 325 mV ÷ (0.11 + ${t209 ? "0.02" : "0.03"}) Ω ÷ √2 × VREF ÷ 2.5 V; above 2.5 V on VREF the current stays at its full scale). It is rated ${m.rms} A RMS (${t209 ? "2 A RMS for short times, 2.8 A peak" : "1.4 A RMS for short times, 2 A peak"}); from about 1 A RMS it wants a heatsink. VREF may also be driven from a DAC or a divider: then that voltage sets the current. `
            + (t209 ? "Step size by MS1, MS2 (open: low, pulled down): both low 1/8, MS1 high 1/32, MS2 high 1/64, both high 1/16; there is no full-step setting. SPREAD high picks the spreadCycle chopper (stronger at speed, louder); low or open stealthChop. "
              : "Step size by MS1, MS2 (open: low, pulled down): both low 1/8, MS1 high 1/2, MS2 high 1/4, both high 1/16; there is no full-step setting. ")
            + `PDN_UART (${t209 ? "the pin under SPREAD" : "the fourth pin"}, as the module's jumper picks): low or open lets the current fall to about half (IHOLD 16 of 31) once the motor has stood still for about half a second, which keeps it cooler; high keeps the full current. The same pin speaks UART to set everything else (the registers are not simulated). EN low switches the outputs on; high lets the motor go and clears an error. `
            + "DIAG goes high after a short on an output (it then stops: take EN high and low again) or overheating (143 °C); INDEX gives a pulse every 4 full steps. In a sketch: AccelStepper motor(AccelStepper::DRIVER, stepPin, dirPin); as for an A4988 (pulses of 100 ns or more). "
            + `Here the outputs are a steady voltage that puts the wanted current through the coil found between them: the chopping, the stealthChop and spreadCycle waveforms, StallGuard and the 1/256 interpolation between steps are not simulated (the current moves by the step size set).`;
        }
        return `${m.name} stepper driver module: each rising edge on STEP moves the motor one step in the direction DIR gives, so a sketch needs two pins. It holds the coils' current at the limit set here by chopping the motor supply (${m.vm[0]} to ${m.vm[1]} V on VMOT, with 100 µF across it), which lets a low-resistance motor run from 12 V or 24 V. `
          + `Current limit: the module's trimmer; ${fmtEng(i, "A", 2)} here is ${fmtEng(i * m.vref, "V", 3)} on it (${drv ? "the limit is twice the trimmer's voltage" : "limit = trimmer's voltage ÷ 0.544 with the usual 68 mΩ sense resistors"}). Set it to the motor's rated current or less; above ${m.cool} A the chip wants a heatsink and moving air. In full steps both coils carry 71 % of it. `
          + (drv ? "Step size by M0, M1, M2 (open: low): none high is full steps, M0 half, M1 quarter, M0 and M1 eighth, M2 sixteenth, and M2 with another 1/32. RST and SLP must both be high: wire them to the board's 3.3 V or 5 V pin. It has no logic supply pin: its logic runs from VMOT, and the pin in that place is FAULT. "
            : "Step size by MS1, MS2, MS3 (open: low): none high is full steps, MS1 half, MS2 quarter, MS1 and MS2 eighth, all three sixteenth. RST floats: join it to SLP beside it, which the module pulls high. VDD is the logic supply, 3 to 5.5 V: the sketch board's own. ")
          + "EN low (or open) switches the outputs on; high lets the motor go. The coils go to 1A, 1B and 2A, 2B: never unplug a motor while the driver is powered. In a sketch: AccelStepper motor(AccelStepper::DRIVER, stepPin, dirPin); or STEP pulses of your own (a few microseconds wide). "
          + "Here the outputs are a steady voltage that puts the wanted current through the coil found between them: the chopping itself, the decay modes and the heat are not simulated.";
      },
      build: (c, net, alloc, out, ctx) => {
        const m = stepdrvModel(c), drv = m === STEPDRVS.DRV8825, tmc = !!m.tmc, id = m.name;
        const wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k)), R = (k, a, b, r) => out.push({ id: c.id + "#" + k, kind: "R", nodes: [a, b], r, internal: true });
        const g = wired("GND") || !wired("GNDM") ? net("GND") : net("GNDM"), vm = net("VMOT"), v = drv ? vm : net("VDD");
        if (g === undefined || v === undefined) return;
        if (net("GND") !== undefined && net("GNDM") !== undefined && net("GND") !== net("GNDM")) R("gg", net("GND"), net("GNDM"), 1e-3);
        R("lg", g, 0, 1e9); R("lv", v, g, 10e6); if (!drv) R("lm", vm, g, 10e6); else R("lf", net("VDD"), g, 1e9);
        const dig = ["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"], outs = ["1A", "1B", "2A", "2B"], top = tmc ? ["DIAG", "VREF", "INDEX"] : [];
        // the module's own pull resistors (a TMC22xx: MS1, MS2, SPREAD and PDN_UART pulled down inside, EN, STEP, DIR not)
        dig.forEach(k => {
          if (tmc) R("pd" + k, net(k), g, k === "MS1" || k === "MS2" || k === "MS3" || (k === "RST" && m.name === "TMC2209") ? 100e3 : 1e9);
          else if (!drv && k === "SLP") R("pu" + k, net(k), v, 100e3);
          else R("pd" + k, net(k), g, drv ? (k === "RST" || k === "SLP" ? 1e6 : 100e3) : k === "MS2" ? 50e3 : k === "RST" || k === "STEP" || k === "DIR" ? 1e9 : 100e3);
        });
        top.forEach(k => R("l" + k, net(k), g, 1e9));
        const ids = [...dig, ...outs, ...(drv ? [] : ["VMOT"]), ...top], keys = ids.slice(), nodes = ids.map(k => net(k)), wd = ids.map(k => wired(k));
        out.push({ id: c.id, kind: "DISP", chip: id, model: id, opt: { ilim: Math.max(0.02, +c.params.ilim || 1), open: dig.filter(k => !wired(k)), serial: c.label || c.id, vref: m.vref, vrefWired: tmc && wired("VREF") }, nodes: [g, v, ...nodes], keys, wired: wd });
      }
    },
    // an infrared receiver module (VS1838B, TSOP38238, the KY-022 board): its output stage pulls OUT low while
    // it sees a burst of the 38 kHz carrier. What it sees comes from the remote controls on the sheet (irremote):
    // the logic simulator plays the frames' edges; the carrier itself is not simulated
    irrecv: {
      name: "IR receiver", prefix: "DA", group: "Sensors & actuators", bbox: [-30, -30, 38, 30],
      defaults: { model: "VS1838B" },
      pins: () => [{ id: "OUT", x: -30, y: -20, name: "output, low while a burst is seen" }, { id: "GND", x: -30, y: 0, name: "ground" }, { id: "VS", x: -30, y: 20, name: "supply, 2.5 to 5.5 V" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", options: [["VS1838B", "VS1838B"], ["TSOP38238", "TSOP38238 (Vishay)"], ["KY-022", "KY-022 module"]] }],
      info: () => "An infrared receiver for remote controls: lens, 38 kHz filter and demodulator in one case. OUT rests high through its own pull-up (about 33 kΩ to VS) and goes low for as long as a burst of the carrier lasts, so a sketch sees the remote's marks as lows. "
        + "Wire VS to 5 V or 3.3 V, GND to ground and OUT to any pin: the IRremote library reads it (IrReceiver.begin(pin); then IrReceiver.decode() in loop()). All three models have the leads in this order seen from the lens: OUT, GND, VS. "
        + "It receives what the remote controls on the sheet send (Sensors & actuators › Remote control): the key set in a remote's fields at its time in a Transient run, or the key you click in Analyze ▾ → Code → ▶ Run live. "
        + "A real one wants 100 Ω in its supply lead and 4.7 µF across it when the supply is noisy, and loses range under sunlight or beside a switching lamp; those are not simulated.",
      build: (c, net, alloc, out, ctx) => {
        const key = c.id + "#o", mid = alloc(), rem = ((ctx && ctx.comps) || []).filter(k => k.type === "irremote");
        const sends = rem.map(k => { const q = k.params.key ? irCode(k, k.params.key) : null; return q ? Object.assign(q, { at: Math.max(0, +k.params.at || 0), hold: Math.max(0, +k.params.hold || 0) }) : null; }).filter(Boolean);
        out.push({ id: c.id, kind: "DIG", type: "irrecv", in: [], out: [key], p: { sends }, live: { ir: rem.map(k => (k.params.down ? irCode(k, k.params.down) : null)) } });
        // the output transistor: a switch to ground the logic closes; the pull-up; what the module draws
        out.push({ id: c.id + "#k", kind: "DAC", nodes: [mid, net("GND"), net("GND")], in: key, p: { sw: true, trise: 0, tfall: 0 }, internal: true }, { id: c.id + "#r", kind: "R", nodes: [mid, net("OUT")], r: 30, internal: true },
          { id: c.id + "#pu", kind: "R", nodes: [net("OUT"), net("VS")], r: 33e3, internal: true }, { id: c.id + "#q", kind: "R", nodes: [net("VS"), net("GND")], r: 12e3, internal: true });
      }
    },
    // a remote control handset, pointed at every receiver on the sheet. No pins: it is not part of the circuit
    // or of its board. One key can be set to be pressed in a run; in Run live its keys are clicked
    irremote: {
      name: "Remote control", prefix: "", group: "Sensors & actuators", noLabel: true, noRotate: true,
      bbox: c => { const g = irGeom(c); return [-22, g.top - 4, 22, g.top + g.h]; },
      defaults: { model: "car", key: "", at: 0.1, hold: 0, addr: 0, cmd: 0x45, down: "" },
      pins: () => [],
      value: c => { const q = c.params.key ? irCode(c, c.params.key) : null; return q ? `${q.name} at ${fmtEng(+c.params.at || 0, "s")}` : ""; },
      fields: [
        { key: "model", label: "Remote", kind: "select", wide: true, options: Object.entries(IR_REMOTES).map(([k, m]) => [k, m.name]) },
        { key: "addr", label: "Address (0 to 65535)", kind: "number", min: 0, max: 65535, dflt: 0, when: c => c.params.model === "custom" },
        { key: "cmd", label: "Command (0 to 255)", kind: "number", min: 0, max: 255, dflt: 69, when: c => c.params.model === "custom" },
        { key: "key", label: "Key pressed in a run", kind: "select", wide: true, options: c => [["", "None (click the keys in Run live)"]].concat(irKeys(c).map(k => [k.name, `${k.name} · ${irRemote(c).proto === "sony" ? k.cmd : irHex(k.cmd)}`])) },
        { key: "at", label: "Pressed at", unit: "s", kind: "eng", zero: true, when: c => !!c.params.key },
        { key: "hold", label: "Held for (0: a short press)", unit: "s", kind: "eng", zero: true, when: c => !!c.params.key }],
      info: c => {
        const m = irRemote(c), a = c.params.model === "custom" ? Math.round(+c.params.addr || 0) : m.addr;
        return "A remote control handset pointed at the IR receivers on the sheet: every receiver sees what it sends. It has no pins and is not part of the circuit, its board or its bill of materials. "
          + (m.proto === "sony" ? `It speaks Sony SIRC with 12 bits: device ${a}, and each key's command (Power is 21). A key is sent three times, 45 ms apart, and goes on while it is held. `
            : m.proto === "samsung" ? `It speaks the Samsung protocol: address ${irHex(a)}, and each key's command (Power is 0x02). A key held sends its frame again every 108 ms. `
              : `It speaks NEC: address ${irHex(a, a > 255 ? 4 : 2)}, and each key's command${c.params.model === "custom" ? ` (${irHex(c.params.cmd)} here)` : ""}. A key held sends the short repeat code every 110 ms: IRremote marks it as a repeat. `)
          + "Set a key and its time here and a Transient run or ▶ Run presses it by itself (its key is drawn with a heavy border). In Analyze ▾ → Code → ▶ Run live click a key: it is held for as long as the mouse button is. "
          + "The key list shows each key's command, the number IrReceiver.decodedIRData.command gives a sketch.";
      },
      build: () => {}
    },
    // a hobby servo: the signal pin's pulses read by the logic simulator, which turns the horn at the
    // servo's speed and switches its running current on while it turns
    servo: {
      name: "Servo", prefix: "M", group: "Sensors & actuators", bbox: [-30, -30, 30, 30],
      defaults: { model: "SG90", angle: 90 },
      pins: () => [{ id: "SIG", x: -30, y: -20, name: "signal (orange or yellow wire)" }, { id: "V+", x: -30, y: 0, name: "supply (red wire)" }, { id: "GND", x: -30, y: 20, name: "ground (brown or black wire)" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Type", kind: "select", wide: true, options: () => Object.entries(SERVOS).map(([k, m]) => [k, `${k} · ${m.use}`]) },
        { key: "angle", label: "Starts at", unit: "°", kind: "number", min: 0, max: 180, dflt: 90, zero: true, when: c => !servoModel(c).cont }],
      info: c => {
        const m = servoModel(c);
        if (m.cont) return `${c.params.model} (${m.use}): ${m.vmin}–${m.vmax} V. It turns round and round: a pulse of ${m.cont.neutral} µs every 20 ms stops it (within ±${m.cont.dead} µs), shorter pulses turn it one way and longer ones the other, faster the further from ${m.cont.neutral} µs, at full speed (${Math.round(m.speed / 6)} turns a minute) from ${m.cont.neutral - m.cont.full} µs and ${m.cont.neutral + m.cont.full} µs. `
          + `It takes about ${fmtEng(m.idle, "A")} at rest, ${fmtEng(m.run, "A")} while it turns and up to ${fmtEng(m.stall, "A")} stalled (typical figures): give it its own supply (grounds joined). In a sketch: #include <Servo.h>, Servo s; s.attach(9); s.write(90) stops it, s.write(0) and s.write(180) turn it at full speed either way (or s.writeMicroseconds(1300)). `
          + "A real one's stop point drifts a little: its trimmer sets it. The horn in the drawing turns after a Transient run or in Run live; without pulses it stops.";
        return `${c.params.model} (${m.use}): ${m.vmin}–${m.vmax} V, a pulse of ${m.usMin} µs to ${m.usMax} µs every 20 ms turns it from 0° to ${m.span}° (1.5 ms: about the middle), at ${m.speed}°/s at 4.8 V without load. `
          + `It takes about ${fmtEng(m.idle, "A")} at rest, ${fmtEng(m.run, "A")} while it turns and up to ${fmtEng(m.stall, "A")} stalled (typical figures). That is more than a board's 5 V pin or USB gives without sagging: a servo that resets the board wants its own supply (grounds joined) and a few hundred µF across it. `
          + "In a sketch: #include <Servo.h>, Servo s; s.attach(9); s.write(90); (ESP32Servo.h on an ESP32). The horn in the drawing shows where it stands after a Transient run or in Run live, and the inspector its pulse; the supply's current rises while it turns. Without pulses it lets go and stays.";
      },
      build: (c, net, alloc, out) => {
        const m = servoModel(c), g = net("GND"), v = net("V+"), sg = net("SIG"), key = k => c.id + "#" + k, mid = alloc();
        out.push({ id: c.id + "#in", kind: "ADC", nodes: [sg, g, v], out: key("sig"), p: { lo: 0.25, hi: 0.45, hyst: true, rise: 0, fall: 0 }, internal: true },
          { id: c.id + "#rin", kind: "R", nodes: [sg, g], r: 100e3, internal: true }, { id: c.id + "#rs", kind: "R", nodes: [v, g], r: 5 / m.idle, internal: true },
          { id: c.id, kind: "DIG", type: "servo", in: [key("sig")], out: [key("mv")], p: { speed: m.speed, usMin: m.usMin, usMax: m.usMax, span: m.span, cont: m.cont || null, rest: isFinite(+c.params.angle) ? +c.params.angle : 90 } },
          { id: c.id + "#km", kind: "DAC", nodes: [mid, g, g], in: key("mv"), p: { sw: true, trise: 0, tfall: 0 }, internal: true }, { id: c.id + "#rm", kind: "R", nodes: [v, mid], r: 5 / (m.run - m.idle), internal: true });
      }
    },
    // a quartz crystal: the clock of a bare microcontroller, between its XTAL1 and XTAL2 pins. The simulation
    // does not run the oscillation: the chip takes the crystal's frequency (sim-digital.js); to the circuit the
    // crystal is the few picofarads between its leads
    crystal: {
      name: "Crystal", prefix: "BQ", group: "Passive", bbox: [-20, -12, 20, 12],
      defaults: { f: "16M" },
      pins: () => [{ id: "1", x: -20, y: 0, name: "lead 1" }, { id: "2", x: 20, y: 0, name: "lead 2" }],
      value: c => (CRYSTALS[c.params.f] || CRYSTALS["16M"]).name,
      fields: [{ key: "f", label: "Frequency", kind: "select", wide: true, options: () => Object.entries(CRYSTALS).map(([k, m]) => [k, `${m.name} · ${m.pkg}`]) }],
      info: c => {
        const m = CRYSTALS[c.params.f] || CRYSTALS["16M"];
        return `Quartz crystal, ${m.name} (${m.pkg}): the clock of a bare microcontroller. Put it between the chip's XTAL1 and XTAL2 pins, close to them, with a capacitor of ${m.cl} from each pin to ground. The simulation does not run the oscillation itself: the chip takes this frequency as its clock, and the sketch's times follow it.`;
      },
      build: (c, net, alloc, out) => {
        const m = CRYSTALS[c.params.f] || CRYSTALS["16M"];
        out.push({ id: c.id, kind: "C", nodes: [net("1"), net("2")], c: m.c0, xtal: m.f }, { id: c.id + "#rp", kind: "R", nodes: [net("1"), net("2")], r: 1e9, internal: true });
      }
    },
    // a buzzer: an active one (its own oscillator: a load that starts at its voltage), a passive magnetic
    // one (a coil) or a piezo disc (a capacitor)
    buzzer: {
      name: "Buzzer", prefix: "HA", group: "Sensors & actuators", bbox: [-20, -16, 20, 10],
      defaults: { kind: "active5" },
      pins: () => [{ id: "+", x: -20, y: 0, name: "plus (the longer lead)" }, { id: "-", x: 20, y: 0, name: "minus" }],
      value: c => buzzerModel(c).name,
      fields: [{ key: "kind", label: "Type", kind: "select", wide: true, options: () => Object.entries(BUZZERS).map(([k, m]) => [k, `${m.name} · ${m.use}`]) }],
      info: c => {
        const m = buzzerModel(c);
        if (m.active) return `${m.name} (${m.pn}): its own oscillator sounds at ${fmtEng(m.f, "Hz")} whenever it has ${m.vmin}–${m.vmax} V across it, plus to the + lead; it takes about ${fmtEng(m.i, "A")} at ${m.v} V. digitalWrite(pin, HIGH) is enough: tone() is not needed and only makes it rattle. `
          + (m.v <= 5 ? "30 mA is over what a board's pin should give for long (20 mA on an UNO, 12 mA on an ESP32): switch it with a transistor." : "Switch it with a transistor.");
        if (m.c) return `${m.name}: a piezo disc of about ${fmtEng(m.c, "F")}, loudest near ${fmtEng(m.f0, "Hz")}. It sounds at the frequency it is driven with: tone(pin, ${m.f0}); straight from a pin, no resistor needed (a few milliamperes on the edges). Driven with DC it only clicks.`;
        return `${m.name} (${m.pn}): a coil of ${m.r} Ω and a diaphragm, loudest near ${fmtEng(m.f0, "Hz")}. It sounds at the frequency it is driven with: tone(pin, ${m.f0}); driven with DC it only clicks and wastes current. Straight on a 5 V pin it would draw ${fmtEng(5 / (m.r + 25), "A", 2)}, far over the pin's limit: put 100 Ω or more in series, or an NPN transistor with a diode across the buzzer.`;
      },
      build: (c, net, alloc, out) => {
        const m = buzzerModel(c), a = net("+"), k = net("-"), mid = alloc();
        // the sense resistor #rs carries the buzzer's current (Run live reads it: the buzzer sounds)
        // an active one: nothing below the voltage it starts at (a diode law reaching 1 mA there), its rated current at its rated voltage
        if (m.active) { const m2 = alloc(), n = m.vmin / (25 * 0.025852); out.push({ id: c.id, kind: "D", nodes: [a, m2], is: 1e-3 / Math.exp(25), n }, { id: c.id + "#rl", kind: "R", nodes: [m2, mid], r: Math.max(1, (m.v - m.vmin * (1 + Math.log(m.i / 1e-3) / 25)) / m.i - 1), internal: true }); }
        else if (m.c) out.push({ id: c.id, kind: "C", nodes: [a, mid], c: m.c }, { id: c.id + "#rp", kind: "R", nodes: [a, mid], r: 10e6, internal: true });
        else { const m2 = alloc(); out.push({ id: c.id, kind: "R", nodes: [a, m2], r: m.r - 1 }, { id: c.id + "#l", kind: "L", nodes: [m2, mid], l: m.l, internal: true }); }
        out.push({ id: c.id + "#rs", kind: "R", nodes: [mid, k], r: 1, internal: true });
      }
    },
    // a chip a sketch talks to over I²C, SPI or 1-Wire (sim-chips.js): it reads its pins as the real one does
    chip: {
      name: "Bus chip", prefix: "DA", group: "Sensors & actuators",
      defaults: { model: "DS18B20", temp: 25, addr: "", r: "103", shunt: 0.1 },
      bbox: c => busChipGeom(c).bbox,
      pins: c => busChipGeom(c).pins.map(p => ({ id: p.id, x: p.x, y: p.y, name: p.name, t: p.t })),
      pinNumbers: c => Object.fromEntries(Object.entries(busChip(c).num).map(([k, v]) => [k, String(v)])),
      value: c => (busChip(c) === BUS_CHIPS[c.params.model] ? c.params.model : "DS18B20") + (c.params.model === "MCP4131" ? "-" + (c.params.r || "103") : ""),
      fields: [{ key: "model", label: "Chip", kind: "select", wide: true, options: () => Object.entries(BUS_CHIPS).map(([k, m]) => [k, m.name]) },
        { key: "temp", label: "Temperature", unit: "°C", kind: "number", min: -55, max: 125, dflt: 25, zero: true, when: c => c.params.model === "DS18B20" },
        { key: "addr", label: "I²C address", kind: "select", wide: true, when: c => c.params.model === "MCP4725" || c.params.model === "INA219",
          options: c => (c.params.model === "MCP4725" ? [["", "0x60 (0x61 with A0 high): most modules"], ["62", "0x62 (0x63 with A0 high): Adafruit's, the library's default"]] : [["", "0x40 (A0, A1 open)"], ["41", "0x41 (A0 bridged)"], ["44", "0x44 (A1 bridged)"], ["45", "0x45 (both bridged)"]]) },
        { key: "r", label: "Resistance", kind: "select", wide: true, options: () => [["502", "5 kΩ (MCP4131-502)"], ["103", "10 kΩ (MCP4131-103)"], ["503", "50 kΩ (MCP4131-503)"], ["104", "100 kΩ (MCP4131-104)"]], when: c => c.params.model === "MCP4131" },
        { key: "shunt", label: "Shunt", unit: "Ω", kind: "number", min: 0.001, max: 100, dflt: 0.1, when: c => c.params.model === "INA219" },
        { key: "angle", label: "Magnet at", unit: "°", kind: "number", min: 0, max: 360, dflt: 0, zero: true, when: c => c.params.model === "AS5600" },
        { key: "spin", label: "Magnet turns (turns a second)", kind: "number", min: -50, max: 50, dflt: 0, zero: true, when: c => c.params.model === "AS5600" },
        { key: "magnet", label: "Magnet", kind: "select", wide: true, when: c => c.params.model === "AS5600", options: [["ok", "In place (6 mm disc, 1–3 mm away)"], ["weak", "Too far (too weak)"], ["strong", "Too close (too strong)"], ["none", "No magnet"]] }],
      info: c => {
        const id = c.params.model, run = " What the sketch has set shows in the inspector after Simulate (the sketch run to its first wait in loop()) or a Transient run, and the Checks say what the chip noticed on its pins.";
        switch (id) {
          case "MCP4725": return "12-bit DAC on I²C, on its usual 6-pin module (with 10 kΩ pull-ups on SDA and SCL): the output is VDD × code / 4096, so the supply is its reference, behind about 1 Ω, settling in 6 µs. VDD 2.7–5.5 V, 0.2 mA. A0 high adds one to the address. In a sketch: #include <Adafruit_MCP4725.h>, dac.begin(0x60), dac.setVoltage(2048, false) for half the supply. The output is a real voltage in the circuit: load it, filter it, feed a bias from it." + run;
          case "ADS1115": return "16-bit ADC on I²C, on its usual 10-pin module (with 10 kΩ pull-ups): four inputs read against ground or in pairs (0−1, 0−3, 1−3, 2−3), through a gain amplifier with ranges from ±6.144 V to ±0.256 V (setGain: GAIN_TWOTHIRDS … GAIN_SIXTEEN), 8 to 860 readings a second. One count is the range / 32768 (0.1875 mV at ±6.144 V). VDD 2.0–5.5 V, 0.15 mA; an input must stay between ground and VDD whatever the range. The address follows where ADDR is wired: GND 0x48, VDD 0x49, SDA 0x4A, SCL 0x4B. In a sketch: #include <Adafruit_ADS1X15.h>, Adafruit_ADS1115 ads; ads.begin(); ads.readADC_SingleEnded(0); ads.computeVolts(counts). ALRT is not simulated." + run;
          case "INA219": return `Current and power monitor on I²C, on its usual module with a ${fmtEng(+c.params.shunt > 0 ? +c.params.shunt : 0.1, "Ω")} shunt between VIN+ and VIN−: wire it into the positive lead (VIN+ from the supply, VIN− to the load, the grounds joined). It reads the shunt's drop in 10 µV steps up to ±320 mV (±3.2 A with 0.1 Ω) and the bus voltage at VIN− in 4 mV steps up to 26 V. VCC 3.0–5.5 V, 0.7 mA. In a sketch: #include <Adafruit_INA219.h>, Adafruit_INA219 ina; ina.begin(); ina.getBusVoltage_V(), ina.getCurrent_mA(), ina.getPower_mW(). The library's calibrations assume the 0.1 Ω shunt: with another one, scale the current yourself.` + run;
          case "PT2258": return "Six-channel electronic volume control on I²C: each channel 0 to −79 dB in 1 dB steps (a master setting for all six plus one for each), and a mute of about 95 dB. Supply 5–10 V (9 V typical), 10 mA. The signals ride on REF, half the supply (10 µF from REF to ground): couple every input and output through a capacitor. Inputs are 33 kΩ, outputs 600 Ω, at most 2.5 V rms on 9 V. Address by CODE1 and CODE2 (to VCC: 1): 0x40 with both low, 0x44 with CODE1, 0x42 with CODE2, 0x46 with both (in Wire's 7-bit form; the datasheet's 0x80, 0x88, 0x84, 0x8C). Its bus pins read low under 2.4 V and high over 3.0 V. In a sketch, with Wire: wait 200 ms after power-up, send 0xC0 to clear it, then a volume as two bytes in one transmission: 0xD0 + tens and 0xE0 + units of the attenuation for all channels (0x80/0x90 channel 1, 0x40/0x50 channel 2, 0x00/0x10 channel 3, 0x20/0x30 channel 4, 0x60/0x70 channel 5, 0xA0/0xB0 channel 6); 0xF9 mutes, 0xF8 unmutes. The gain set acts on the signal in the Transient run and in the AC analysis (Bode) alike." + run;
          case "PGA2311": return "Stereo audio volume control on SPI: gain from +31.5 dB down to −95.5 dB in 0.5 dB steps, and mute. Each write is 16 bits while CS is low, the right channel's byte first, then the left's: N = 0 mutes, N = 1…255 gives 31.5 − 0.5 × (255 − N) dB, so 192 is 0 dB. Analogue supplies +5 V and −5 V (VA+, VA−), digital +5 V (VD+); inputs 10 kΩ, outputs swing to within 1.25 V of the analogue supplies (about 2.6 V rms). MUTE low mutes (the outputs then 10 kΩ to ground); it comes up muted until written. In a sketch: SPI.begin(); digitalWrite(CS, LOW); SPI.transfer(right); SPI.transfer(left); digitalWrite(CS, HIGH). The gain set acts on the signal in the Transient run and in the AC analysis (Bode) alike. SDO (the chain to a next chip) is not simulated." + run;
          case "AS5600": return "Contactless 12-bit angle sensor (ams AS5600) on its usual module: a diametrically magnetised disc magnet over the chip turns with the shaft, and the chip reads its angle, 0 to 4095 a turn (0.088°). I²C at address 0x36 (fixed): RAW ANGLE at 0x0C–0x0D, ANGLE (scaled by ZPOS, MPOS or MANG) at 0x0E–0x0F, STATUS at 0x0B (MD: magnet detected, ML: too weak, MH: too strong), AGC at 0x1A, MAGNITUDE at 0x1B–0x1C. "
            + "OUT gives the angle as a voltage, 0 to VCC over a turn (its default, OUTS = 00; the PWM output is not simulated). DIR low (or open, it has a pull-down on most modules) makes the angle grow clockwise. VCC 3.3 V or 5 V, 6.5 mA. In a sketch: #include <AS5600.h> (Rob Tillaart), AS5600 as5600; Wire.begin(); as5600.begin(); as5600.readAngle(); or read two bytes from 0x0C with Wire. "
            + "Set where the magnet stands, and how fast it turns in a run, here; in Run live the mouse wheel over it turns the magnet by 15°." + run;
          case "MCP4131": return `Digital potentiometer on SPI: ${fmtEng({ 502: 5e3, 103: 10e3, 503: 50e3, 104: 100e3 }[c.params.r || "103"] || 10e3, "Ω")} between P0A and P0B in 128 steps (129 wiper positions, 0 at B, 128 at A), the wiper's own resistance about 75 Ω; it starts at mid-scale (64). VDD 1.8–5.5 V. The resistor's pins must stay between VSS and VDD, so audio through it needs a bias of half the supply, and 2.5 mA is its limit. A write is 16 bits with CS low: 0x00, then the step (SPI.transfer(0); SPI.transfer(64)); 0x04 alone steps up, 0x08 down. It is a real resistor in the circuit: a divider, a gain setting, a bias trim. Reading back over SDO is not simulated.` + run;
          default: return `DS18B20 thermometer on the 1-Wire bus: −55 to +125 °C, ±0.5 °C from −10 to +85 °C, 9 to 12 bits (0.0625 °C at 12 bits, a conversion then takes 750 ms). VDD 3.0–5.5 V; the data line needs 4.7 kΩ to the supply, and several sensors share one pin (each has its own 64-bit code). It reads the temperature set here (${isFinite(+c.params.temp) ? +c.params.temp : 25} °C). In a sketch: #include <OneWire.h> and <DallasTemperature.h>, OneWire bus(2); DallasTemperature sensors(&bus); sensors.begin(); sensors.requestTemperatures(); sensors.getTempCByIndex(0). A reading of −127 means no sensor answered; 85 means it was read before a conversion finished. Parasite power (VDD to ground) is not simulated.` + run;
        }
      },
      build: (c, net, alloc, out, ctx) => {
        const m = busChip(c), id = BUS_CHIPS[c.params.model] ? c.params.model : "DS18B20", p = c.params, g = net(m.gnd), v = net(m.vdd);
        if (g === undefined || v === undefined) return;
        const wired = k => net(k) !== undefined && (!ctx || !ctx.wired || ctx.wired(k)), R = (k, a, b, r) => out.push({ id: c.id + "#" + k, kind: "R", nodes: [a, b], r, internal: true });
        R("lg", g, 0, 1e9); R("lv", v, g, 10e6);
        const ids = busChipGeom(c).pins.map(q => q.id).filter(k => k !== m.gnd && k !== m.vdd && net(k) !== undefined);
        ids.forEach(k => R("lk" + k, net(k), g, k === "SDA" || k === "SCL" || k === "DQ" ? 100e6 : 1e9));
        // a breakout module's own pull-ups
        if (m.module) { if (wired("SDA")) R("pus", net("SDA"), v, 10e3); if (wired("SCL")) R("puc", net("SCL"), v, 10e3); }
        const keys = ids.slice(), nodes = ids.map(k => net(k)), wd = ids.map(k => wired(k));
        if (id === "MCP4131") { keys.push("_tap"); nodes.push(alloc()); wd.push(true); }
        // the ADS1115's address follows where ADDR is wired
        const same = (a, b) => wired(a) && net(a) === net(b);
        const addr = id === "ADS1115" ? (same("ADDR", "VDD") ? "vdd" : same("ADDR", "SDA") ? "sda" : same("ADDR", "SCL") ? "scl" : "gnd") : p.addr || "";
        if (id === "AS5600" && wired("DIR")) R("pdd", net("DIR"), g, 10e3);
        const el = { id: c.id, kind: "DISP", chip: id, model: id, opt: { temp: +p.temp, addr: addr || (id === "MCP4725" ? "60" : "40"), r: p.r || "103", shunt: +p.shunt, serial: c.label || c.id }, nodes: [g, v, ...nodes], keys, wired: wd };
        // the AS5600's magnet: where it stands, how fast it turns, turned by hand in Run live (live.pos: degrees)
        if (id === "AS5600") { Object.assign(el.opt, { angle: +p.angle || 0, spin: +p.spin || 0, magnet: p.magnet || "ok" }); el.live = { pos: Math.round(+p.pos || 0), down: false }; }
        out.push(el);
      }
    },
    mov: {
      name: "Varistor (MOV)", prefix: "RU", group: "Passive", bbox: [-30, -12, 30, 19],
      defaults: { model: "S10K275" },
      pins: () => [{ id: "1", x: -30, y: 0 }, { id: "2", x: 30, y: 0 }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", options: () => Object.entries(MOVS).map(([k, m]) => [k, `${k} · ${m.use}`]), wide: true }],
      info: c => { const m = MOVS[c.params.model] || MOVS.S10K275; return `${c.params.model}: ${m.vrms} V AC (${m.vdc} V DC) continuous, ${m.v1ma} V at 1 mA, clamps at ${m.vc} V with ${m.ic} A, ${fmtEng(m.c, "F")}. Across the mains after the fuse it takes the surges; Checks compares the voltage across it with its continuous rating.`; },
      // two opposed junctions in series with the bulk resistance, and the disc's capacitance
      build: (c, net, alloc, out) => {
        const m = MOVS[c.params.model] || MOVS.S10K275, d = movModel(m), mid = alloc();
        out.push({ id: c.id + "#rs", kind: "R", nodes: [net("1"), mid], r: d.rs });
        out.push({ id: c.id, kind: "D", nodes: [mid, net("2")], is: d.is, n: d.n });
        out.push({ id: c.id + "#r", kind: "D", nodes: [net("2"), mid], is: d.is, n: d.n });
        out.push({ id: c.id + "#c", kind: "C", nodes: [net("1"), net("2")], c: m.c });
      }
    },
    cmchoke: {
      name: "Mains common-mode choke", prefix: "L", group: "Passive", bbox: [-30, -20, 30, 20],
      defaults: { model: "RN122-2-02-6M8" },
      pins: () => [{ id: "1", x: -30, y: -10, name: "winding A in" }, { id: "2", x: 30, y: -10, name: "winding A out" }, { id: "3", x: -30, y: 10, name: "winding B in" }, { id: "4", x: 30, y: 10, name: "winding B out" }],
      value: c => c.params.model,
      fields: [{ key: "model", label: "Model", kind: "select", wide: true, options: () => Object.entries(CMCHOKES).map(([k, m]) => [k, `${k} · ${fmtEng(m.l, "H")} ${fmtEng(m.a, "A")}`]) }],
      info: c => { const m = CMCHOKES[c.params.model] || CMCHOKES["RN122-2-02-6M8"]; return `Schaffner ${c.params.model}: two windings of ${fmtEng(m.l, "H")} on one ring core, ${fmtEng(m.r, "Ω")} each, ${m.a} A rated, 300 V AC. Put live through 1–2 and neutral through 3–4 (dots at 1 and 3): the mains current flows in opposite directions, its fields cancel and it sees only the DC resistance and the 1 % leakage inductance (${fmtEng(m.l / 100, "H")}); noise on both lines together (common mode) meets the full ${fmtEng(m.l, "H")}. Use it with an X capacitor across the line and Y capacitors to earth.`; },
      partNo: c => c.params.model,
      build: (c, net, alloc, out) => {
        const m = CMCHOKES[c.params.model] || CMCHOKES["RN122-2-02-6M8"], a = alloc(), b = alloc();
        out.push({ id: c.id + "#r1", kind: "R", nodes: [net("1"), a], r: m.r });
        out.push({ id: c.id + "#r3", kind: "R", nodes: [net("3"), b], r: m.r });
        // one core, two equal windings; the stray inductance 1 % of L: k = √(1 − 0.01)
        out.push({ id: c.id, kind: "XFMR", nodes: [], lp: m.l, k: Math.sqrt(0.99), primaryTurns: 1, windings: [{ a, b: net("2"), turns: 1 }, { a: b, b: net("4"), turns: 1 }] });
      }
    },
    // A part that runs a SPICE model as written: a maker's .SUBCKT (an op-amp, a regulator, a power
    // MOSFET) or a lone .MODEL (spice-net.js turns it into the simulator's own elements). params:
    // name; text (the model), sub (which subcircuit or model in it); pinNames (the model's pins);
    // sym (SPICE_SYMS, else a box); map (per model pin: the symbol's pin it is, "0" ground, "" open)
    spice: {
      name: "SPICE part", prefix: "DA", prefixFor: c => (SPICE_SYMS[c.params.sym] || {}).prefix || "DA", group: "Integrated circuits",
      bbox: c => { const sy = c && SPICE_SYMS[c.params.sym]; if (sy && sy.bulk) return [-30, -30, 30, 30]; if (sy && sy.own) return sy.own.bbox.slice(); if (sy) { const b = LIB[sy.type].bbox; return typeof b === "function" ? b() : b; } const g = spiceBox(c); return [-g.hw - 20, -g.hh, g.hw + 20, g.hh]; },
      defaults: { name: "", text: "", sub: "", sym: "box", pinNames: ["1", "2", "3", "4"], map: ["1", "2", "3", "4"], pkg: "" },
      pins: c => { const sy = c && SPICE_SYMS[c.params.sym]; return sy && sy.own ? sy.own.pins.map(p => ({ ...p })) : sy ? LIB[sy.type].pins({ params: {} }).filter(p => sy.pins.includes(p.id)).concat(sy.bulk ? [{ id: "B", x: 30, y: 0, name: "bulk" }] : []) : spiceBox(c).pins; },
      // the pads behind the pins: a box's in the model's pin order, 1 up
      pinNumbers: c => {
        const sym = c.params.sym;
        // an op-amp: the single op-amp's 8-pin case; a diode: the band's pad first; a transistor: the
        // footprint's own letters (null: board-core.js matches the pads by name)
        if (sym === "opamp") return { "+": "3", "-": "2", "V+": "7", "V-": "4", OUT: "6" };
        if (sym === "diode" || sym === "zener") return { K: "1", A: "2" };
        // a comparator: the LM311's 8-pin case; an optocoupler: a DIP-4 (PC817), with a base pin a DIP-6 (4N25)
        if (sym === "comp" || sym === "comp6") return { "+": "2", "-": "3", "V+": "8", "V-": "4", OUT: "7", E: "1" };
        if (sym === "opto") return { A: "1", K: "2", E: "3", C: "4" };
        if (sym === "optob") return { A: "1", K: "2", E: "4", C: "5", B: "6" };
        if (SPICE_SYMS[sym]) return null;
        // a box: its pins on the pads in the model's order, unless Add part… was told the package's pads (params.pads)
        const pads = Array.isArray(c.params.pads) ? c.params.pads : [];
        return Object.fromEntries((c.params.pinNames || []).map((_, i) => [String(i + 1), String(pads[i] || i + 1)]));
      },
      value: c => c.params.name || c.params.sub || "no model",
      fields: [{ key: "model", label: "Model", kind: "spice", wide: true }].concat(SPICE_THERM_FIELDS),
      info: c => {
        const p = c.params, SN = root.SpiceNet;
        if (!p.text) return "No model yet: press Model… and paste or open a SPICE model (a .SUBCKT or a .MODEL from a maker's file). It is simulated as written.";
        try {
          const f = SN.flat(p.text, p.sub);
          const bsim = f.els.filter(e => e.kind === "BSIM").map(e => e.model.ver);
          return `SPICE ${f.kind === "subckt" ? "subcircuit" : "model"} ${f.name}, simulated as written: ${f.els.length} element${f.els.length === 1 ? "" : "s"} on ${f.nNodes - 1} nodes. `
            + (bsim.length ? `Its MOSFETs run Berkeley's BSIM${[...new Set(bsim)].join(" and BSIM")} model, as ngspice does. ` : "")
            + (f.warnings.length ? f.warnings.join(". ") + "." : "");
        } catch (e) { return `The model cannot be simulated: ${e.message}. The part is left out of the simulation.`; }
      },
      build: (c, net, alloc, out) => { spiceElements(c, net, alloc, out); }
    },
    // A part of the user's library (part-lib.js, cad-library.js): data, not code. It carries its
    // drawing (params.syms, one per unit of the package), its footprint (params.fp) and, when it has
    // one, a SPICE model (text, sub, map: the model's pins on the part's pins), simulated as written
    part: {
      name: "Library part", prefix: "U", prefixFor: c => (c.params && c.params.prefix) || "U", group: "My library",
      bbox: c => (c && partSym(c).box) || [-20, -20, 20, 20],
      defaults: { name: "", value: "", desc: "", prefix: "U", lib: "", unit: 1, units: 1, syms: [], fp: null, text: "", sub: "", map: [] },
      pins: c => (c ? partSym(c).pins || [] : []).map(p => ({ id: p.id, x: p.x, y: p.y, name: p.name || "pin " + (p.num || p.id) })),
      pinNumbers: c => Object.fromEntries((partSym(c).pins || []).map(p => [p.id, p.num || p.id])),
      value: c => c.params.value || c.params.name || "",
      fields: [{ key: "value", label: "Value", kind: "text" },
        { key: "unit", label: "Unit of the package", kind: "select", options: c => (c.params.syms || []).map((u, i) => [String(i + 1), `${String.fromCharCode(65 + i % 26)} (${(u.pins || []).length} pin${(u.pins || []).length === 1 ? "" : "s"})`]), when: c => (c.params.syms || []).length > 1 },
        { key: "model", label: "SPICE model", kind: "spice", wide: true, when: c => (c.params.syms || []).length <= 1 }].concat(SPICE_THERM_FIELDS),
      info: c => {
        const p = c.params, SN = root.SpiceNet, fp = p.fp ? `Footprint ${p.fp.name} (${p.fp.pads.length} pads).` : "No footprint of its own: the board gives it a row of pads; set one in the parts library.";
        const head = `${p.name || "A part"} from your parts library${p.desc ? ": " + p.desc : ""}. ${p.rating ? `Rated ${p.rating}. ` : ""}${fp} `;
        const many = (p.syms || []).length > 1, units = many ? "The units of one package share the designator (DA1.1, DA1.2). " : "";
        const m = partModel(c);
        if (many && !p.text) return head + units + "The part has no SPICE model, so it is left out of the simulation: set one in the parts library.";
        if (many && !m) return head + units + "This unit has no share of the model: the other units are simulated and take this one's pins (the supply) from here.";
        if (!p.text) return head + "It has no SPICE model, so it is left out of the simulation: press Model… to give it one.";
        if (many) { try { const f = SN.flat(p.text, p.sub); return head + units + (m.pack ? `The whole package is simulated by its SPICE ${f.kind === "subckt" ? "subcircuit" : "model"} ${f.name}; put all its units on the sheet. ` : `This unit is simulated by its SPICE ${f.kind === "subckt" ? "subcircuit" : "model"} ${f.name}, with the pins it needs from the package's other units (the supply): put those on the sheet too. `) + (f.warnings.length ? f.warnings.join(". ") + "." : ""); } catch (e) { return head + `The model cannot be simulated: ${e.message}. The part is left out of the simulation.`; } }
        try { const f = SN.flat(p.text, p.sub); return head + `Simulated by its SPICE ${f.kind === "subckt" ? "subcircuit" : "model"} ${f.name} as written. ` + (f.warnings.length ? f.warnings.join(". ") + "." : ""); }
        catch (e) { return head + `The model cannot be simulated: ${e.message}. The part is left out of the simulation.`; }
      },
      // a unit of a package: its own instance of the model (net() reaches the pins of the package's other
      // units on the sheet: the supply), or, for a model of the whole package, the first unit's alone
      model: partModel,
      build: (c, net, alloc, out, ctx) => { const m = partModel(c); if (!m || (m.pack && ctx && !ctx.first)) return; spiceElements(c, net, alloc, out, m.map); }
    },
    // A part imported from KiCad (File ▾ → Open… a .kicad_sch) that the app has no part of its own
    // for: it keeps KiCad's drawing and pins (params.sym) and its footprint on the board, joins its
    // nets, and is left out of the simulation
    kicad: {
      name: "Imported part (KiCad)", prefix: "U", group: "Imported",
      bbox: c => (c && c.params.sym && c.params.sym.box) || [-20, -20, 20, 20],
      defaults: { value: "", footprint: "", lib: "", desc: "" },
      pins: c => ((c && c.params.sym && c.params.sym.pins) || []).map(p => ({ id: p.id, x: p.x, y: p.y, name: p.name || "pin " + p.num })),
      // the pads behind the pins: KiCad's pin numbers
      pinNumbers: c => Object.fromEntries(((c.params.sym && c.params.sym.pins) || []).map(p => [p.id, p.num || p.id])),
      value: c => c.params.value || "",
      fields: [{ key: "value", label: "Value", kind: "text" }, { key: "footprint", label: "Footprint (KiCad)", kind: "text", wide: true }, { key: "lib", label: "Symbol (KiCad)", kind: "text", wide: true }],
      info: c => (c && c.params.from === "LTspice"
        ? "Imported from LTspice as a box with its pins: the app has no part of its own for it (an LTspice IC or a controlled source), so it joins its nets on the sheet and on the board but is left out of the simulation. Replace it with a part from the panel, or a SPICE part with its model, to simulate it."
        : "Imported from KiCad as drawn there: the app has no part of its own for it, so it joins its nets on the sheet and on the board but is left out of the simulation. Replace it with a part from the panel to simulate it."),
      build: () => {}
    },
    scope: {
      // its screen stays upright (no rotation), but it mirrors: the inputs then come in on the right
      name: "Oscilloscope", prefix: "P", group: "Instruments", bbox: [-80, -45, 70, 45], noRotate: true, mirror: true,
      defaults: { ch1: "auto", ch2: "auto", time: "auto", coupling1: "dc", coupling2: "dc", probe: "10x" },
      pins: () => [{ id: "CH1", x: -80, y: -30 }, { id: "CH2", x: -80, y: -10 }, { id: "COM", x: -80, y: 30, name: "common" }],
      value: () => "",
      fields: [
        { key: "ch1", label: "CH1 volts/div", kind: "select", options: [["auto", "Auto"], ["0.01", "10 mV"], ["0.1", "100 mV"], ["0.5", "0.5 V"], ["1", "1 V"], ["5", "5 V"], ["10", "10 V"], ["50", "50 V"], ["100", "100 V"]] },
        { key: "coupling1", label: "CH1 coupling", kind: "select", options: [["dc", "DC"], ["ac", "AC"]] },
        { key: "ch2", label: "CH2 volts/div", kind: "select", options: [["auto", "Auto"], ["0.01", "10 mV"], ["0.1", "100 mV"], ["0.5", "0.5 V"], ["1", "1 V"], ["5", "5 V"], ["10", "10 V"], ["50", "50 V"], ["100", "100 V"]] },
        { key: "coupling2", label: "CH2 coupling", kind: "select", options: [["dc", "DC"], ["ac", "AC"]] },
        { key: "probe", label: "Probes", kind: "select", options: [["10x", "10× (10 MΩ load)"], ["1x", "1× (1 MΩ load)"]] },
        { key: "time", label: "Time/div", kind: "select", options: [["auto", "Auto (2 cycles)"], ["0.0001", "0.1 ms"], ["0.0002", "0.2 ms"], ["0.0005", "0.5 ms"], ["0.001", "1 ms"], ["0.002", "2 ms"], ["0.005", "5 ms"]] }
      ],
      build: (c, net, alloc, out) => {
        // the probes load the circuit like a real scope: 10 MΩ with 10× probes, 1 MΩ direct
        const rin = c.params.probe === "1x" ? 1e6 : 10e6;
        out.push({ id: c.id + "#in1", kind: "R", nodes: [net("CH1"), net("COM")], r: rin });
        out.push({ id: c.id + "#in2", kind: "R", nodes: [net("CH2"), net("COM")], r: rin });
      }
    }
  };

  // Palette layout
  const PALETTE = [
    { group: "Passive", items: [["resistor"], ["pot"], ["pot", { r: 10e3, pos: 0.5, taper: "lin", body: "3296W" }, "Trimmer 10 kΩ, multi-turn (Bourns 3296W)"], ["attn"], ["capacitor"], ["electrolytic"], ["inductor"], ["speaker"],
      ["speaker", (({ r, re, le, fs, qms, qes }) => ({ model: "ts", r, re, le, fs, qms, qes }))(SPEAKER_PRESETS.find(p => p.id === "hp300")), "Headphones (300 Ω)"],
      { sub: "Chokes: Hammond catalog" }, ["inductor", { model: "193J", l: 10, dcr: 79, imax: 0.2, vmax: 600 }, "Choke 10 H 200 mA (193J)"], ["inductor", { model: "159P", l: 10, dcr: 145.9, imax: 0.125, vmax: 500 }, "Choke 10 H 125 mA (159P)"],
      { sub: "Guitar amp: reverb and speakers" }, ["reverb", null, "Reverb tank 4AB3C1B (long, 8 Ω in)"], ["reverb", { type: "8", input: "E", output: "B", decay: "2", conn: "C", mount: "B" }, "Reverb tank 8EB2C1B (short, 800 Ω in)"],
      ...["c12n-8", "p12n-8", "g12m-8"].map(id => { const q = SPEAKER_PRESETS.find(p => p.id === id); return ["speaker", { model: "ts", r: q.r, re: q.re, le: q.le, fs: q.fs, qms: q.qms, qes: q.qes }, q.name.replace(/ \(.*/, "")]; }),
      { sub: "Capacitors: catalogue" }, ["capcan", null, "Can capacitor 50+50 µF 500 V (JJ)"], ["capacitor", { model: "Jensen PIO 0.1µF 630V", c: 0.1e-6, v: "630" }, "Oil capacitor 0.1 µF 630 V (Jensen)"], ["electrolytic", { model: "JJ TE 050 100µF 500V", c: 100e-6, v: "500", esr: 2.86, irip: 0.3, temp: 70, life: 1000 }, "Snap-in 100 µF 500 V (JJ TE)"],
      { sub: "Protection" }, ["fuse"], ["fuse", { speed: "TF", a: 2, tc: 130 }, "Thermal fuse (transformer)"], ["ntc"], ["ntc", { model: "CL-60" }, "Inrush limiter CL-60 (10 Ω, 5 A)"], ["mov"], ["cmchoke"],
      ["capacitor", { model: "KEMET R46 X2 0.1µF S15", c: 0.1e-6, v: "630", vac: 310 }, "X2 capacitor 0.1 µF (across the mains)"], ["capacitor", { model: "Vishay VY2 Y2 2.2nF", c: 2.2e-9, v: "", vac: 300 }, "Y2 capacitor 2.2 nF (mains to earth)"], ["crystal", null, "Crystal 16 MHz"], ["crystal", { f: "8M" }, "Crystal 8 MHz"], ["crystal", { f: "32k768" }, "Watch crystal 32.768 kHz"]] },
    { group: "Switches & relays", items: [["switch"], ["spst", null, "Toggle switch (on–off)"], ["spst", { kind: "no" }, "Push button (normally open)"], ["spst", { kind: "nc" }, "Push button (normally closed)"], ["rotary", null, "Rotary selector, 1 pole"],
      ["footsw", null, "Footswitch 3PDT (pedal true bypass)"], ["mainssw", null, "Mains rocker, lit (DPST)"], ["spst", { kind: "standby", pos: "on" }, "Standby switch"],
      { sub: "Relays" }, ["relay", null, "Relay G5LE-1 (SPDT, power)"], ["relay", { model: "G5V-2" }, "Relay G5V-2 (DPDT, signal)"], ["relay", { model: "G6K-2", v: "5" }, "Relay G6K-2 (DPDT, small signal)"], ["relay", { model: "TQ2", v: "5" }, "Relay TQ2 (DPDT, small signal)"],
      ["delayrelay", null, "Delay relay 115NO30 (thermal, B+ delay)"],
      { sub: "Optocouplers" }, ["vactrol", null, "Vactrol VTL5C3 (LED + LDR)"], ["vactrol", { model: "VTL5C1" }, "Vactrol VTL5C1"], ["optocoupler", null, "Optocoupler PC817"], ["vactrol", { model: "H11F1" }, "Photo-FET H11F1"]] },
    { group: "Transformers", items: [
      { sub: "Generic: set the values yourself" },
      ["opt_se", null, "Output, single-ended"], ["opt_pp", null, "Output, push-pull / UL"], ["ptx", null, "Power, with mains"],
      ["itx", null, "Interstage 1:1"], ["itx", itxPreset("is12ct"), "Interstage 1:2 CT (to push-pull)"], ["itx", itxPreset("mic10"), "Input, microphone 1:10"], ["itx", itxPreset("mc10"), "Input, moving-coil step-up"],
      { sub: "Manufactured: Hammond catalog" },
      ["opt_cat", null, "Output 125SE"], ["ptx_cat", null, "Power 300"], ["ptx_cat", { model: "291KX" }, "Power 291KX, guitar amp"], ["ptx_cat", { model: "AS-1T250", tap: "240" }, "Power Antek AS-1T250, toroidal"], ["itx", itxPreset("ll1660v"), "Interstage LL1660 (Lundahl), SE to PP"], ["itx", itxPreset("ll1538"), "Mic input LL1538 (Lundahl)"],
      ["htx", null, "Heater 6.3 V CT 2 A (266L6)"], ["htx", { model: "266L12" }, "Heater 12.6 V CT 2.5 A (266L12)"], ["sovtx", null, "Heater ТН46 (USSR), 4 × 6.3 V"], ["sovtx", { model: "TAN28" }, "Anode-heater ТАН28 (USSR)"], ["sovtx", { model: "TPP259" }, "Low-voltage ТПП259 (USSR)"]] },
    { group: "Sources", items: [
      { sub: "DC supplies" },
      ["vdc"], ["rail"], ["isrc"], ["battery", null, "Battery 9 V (PP3)"], ["battery", { model: "8xAA" }, "Battery 12 V (8 × AA)"], ["battery", { model: "18650" }, "Li-ion cell 18650"],
      { sub: "AC sources" },
      ["siggen"], ["mains"],
      { sub: "Logic" }, ["logicsrc", null, "Clock or bit pattern"],
      { sub: "Instruments and records" }, ["pickup", null, "Guitar pickup, single coil"], ["pickup", { preset: "paf", r: 8e3, l: 4.4, c: 150e-12, amp: 0.3 }, "Guitar pickup, humbucker"], ["phono", null, "Phono cartridge, moving magnet"], ["phono", { preset: "dl103", mv: 0.3e-3, r: 40, l: 30e-6 }, "Phono cartridge, moving coil"],
      { sub: "Controlled sources" }, ["vcvs", null, "Voltage-controlled voltage (E)"], ["vccs", null, "Voltage-controlled current (G)"]] },
    { group: "Ground & connectors", items: [["ground"], ["netlabel"], ["offsheet"], ["sheetsym", null, "Hierarchical sheet"], ["hport", null, "Sheet port (hierarchy)"],
      { sub: "Connectors" }, ["jack", null, "Jack, 6.35 mm switched"], ["jack", { kind: "RCA" }, "RCA socket"], ["jack", { kind: "XLR-F" }, "XLR female (input)"], ["jack", { kind: "XLR-M" }, "XLR male (output)"],
      ["jack", { kind: "NL4" }, "speakON NL4"], ["jack", { kind: "POSTS" }, "Binding posts (speaker)"], ["jack", { kind: "BANANA" }, "Banana sockets 4 mm"], ["jack", { kind: "DC21" }, "DC socket 2.1 mm (pedal)"],
      ["iec"], ["terminal"], ["header"], ["faston"],
      { sub: "Power connectors (XT)" }, ["xt", { model: "XT30PW-M" }, "XT30 male, PCB"], ["xt", { model: "XT30PW-F" }, "XT30 female, PCB"], ["xt", null, "XT60 male, PCB"], ["xt", { model: "XT60PW-F" }, "XT60 female, PCB"],
      ["xt", { model: "XT90PW-M" }, "XT90 male, PCB"], ["xt", { model: "XT90PW-F" }, "XT90 female, PCB"], ["xt", { model: "XT90S-F" }, "XT90-S female, anti-spark"],
      { sub: "Molex connectors" }, ["molex", null, "Molex KK 254 (2.54 mm)"], ["molex", { family: "minifit" }, "Molex Mini-Fit Jr. (4.2 mm)"], ["molex", { family: "microfit" }, "Molex Micro-Fit 3.0 (3 mm)"],
      ["molex", { family: "kk396" }, "Molex KK 396 (3.96 mm)"], ["molex", { family: "picoblade" }, "Molex PicoBlade (1.25 mm)"], ["molex", { family: "sl" }, "Molex SL (2.54 mm, latched)"],
      ["molex", { family: "megafit" }, "Molex Mega-Fit (5.7 mm)"], ["molex", { family: "ultrafit" }, "Molex Ultra-Fit (3.5 mm)"],
      ["molex", { family: "milligrid" }, "Molex Milli-Grid (2 mm)"], ["molex", { family: "cgrid3" }, "Molex C-Grid III (2.54 mm)"]] },
    { group: "Semiconductors", items: [["diode"], ["diode", { model: "UF4007" }, "Diode, ultrafast"], ["diode", { model: "1N5819" }, "Diode, Schottky"], ["diode", { model: "C3D02060A" }, "Diode, SiC Schottky"], ["diode", { model: "1N4148" }, "Diode, small signal"], ["diode", { model: "Д9Б" }, "Diode, germanium"], ["diode", { model: "MUR860" }, "Diode, ultrafast TO-220"], ["bridge"], ["zener"], ["zener", { model: "P6KE400A" }, "TVS diode (transient suppressor)"], ["crd", null, "Current-regulator diode"], ["led"],
      { sub: "Transistors" }, ["npn"], ["pnp"], ["npn", { model: "MJE340" }, "NPN, high voltage"], ["pnp", { model: "MJE350" }, "PNP, high voltage"],
      ["npn", { model: "2N5551" }, "NPN, 160 V"], ["npn", { model: "KSC3503" }, "NPN, 300 V, low Cob"],
      ["nmos", null, "N-MOSFET"], ["nmos", { model: "DN2540" }, "N-MOSFET, depletion"], ["nmos", { model: "IXTP01N100D" }, "N-MOSFET, depletion, 1000 V"], ["nmos", { model: "IXCP10M45S" }, "Current regulator IXCP10M45S"], ["pmos", null, "P-MOSFET"], ["nmos", { model: "2SK1530" }, "N-MOSFET, audio output"], ["pmos", { model: "2SJ201" }, "P-MOSFET, audio output"],
      ["njf", null, "N-JFET"], ["njf", { model: "2SK170" }, "N-JFET, low noise"], ["njf", { model: "2SK369-BL" }, "N-JFET, MC input"], ["pjf", null, "P-JFET"],
      // every germanium transistor of BJTS, under its own heading at the bottom of the transistors
      { sub: "Germanium transistors" },
      ["pnp", { model: "AC128" }, "PNP, Fuzz Face"], ["npn", { model: "AC127" }, "NPN, AC128 pair"],
      ["pnp", { model: "AC188" }, "PNP, output pair"], ["npn", { model: "AC187" }, "NPN, output pair"],
      ["pnp", { model: "OC71" }, "PNP, Tone Bender"], ["pnp", { model: "NKT275" }, "PNP, Fuzz Face"], ["pnp", { model: "2N404" }, "PNP, general use"],
      ["pnp", { model: "AD162" }, "PNP, power"], ["npn", { model: "AD161" }, "NPN, power"], ["pnp", { model: "AD149" }, "PNP, power, TO-3"],
      ["pnp", { model: "MP39B" }, "PNP, small signal"], ["pnp", { model: "MP40A" }, "PNP, 30 V"], ["pnp", { model: "MP41A" }, "PNP, low noise"],
      ["pnp", { model: "MP42B" }, "PNP, fuzz, switch"], ["pnp", { model: "MP25B" }, "PNP, 40 V"], ["pnp", { model: "MP26B" }, "PNP, 70 V"], ["npn", { model: "MP38A" }, "NPN, small signal"],
      ["pnp", { model: "GT402G" }, "PNP, driver"], ["npn", { model: "GT404G" }, "NPN, driver"], ["pnp", { model: "P213B" }, "PNP, power, TO-3"],
      ["pnp", { model: "MP20B" }, "PNP, switch, driver"], ["pnp", { model: "MP21D" }, "PNP, 60 V"], ["pnp", { model: "P27A" }, "PNP, low noise"], ["pnp", { model: "P401" }, "PNP, RF"], ["pnp", { model: "GT308B" }, "PNP, RF"], ["pnp", { model: "GT308V" }, "PNP, RF, 120 MHz"], ["pnp", { model: "GT322A" }, "PNP, low noise"], ["pnp", { model: "GT322B" }, "PNP, RF"],
      ["pnp", { model: "P13B" }, "PNP, small signal"], ["pnp", { model: "P14B" }, "PNP, 30 V"], ["pnp", { model: "P15A" }, "PNP, audio"], ["pnp", { model: "P16B" }, "PNP, switch, driver"],
      ["pnp", { model: "GT403B" }, "PNP, driver, output"], ["pnp", { model: "GT703G" }, "PNP, power"], ["pnp", { model: "GT806V" }, "PNP, fast power, 120 V"], ["pnp", { model: "GT905A" }, "PNP, fast power"],
      ["pnp", { model: "P201AE" }, "PNP, power"], ["pnp", { model: "P210A" }, "PNP, power, 12 A"], ["pnp", { model: "P214A" }, "PNP, power"], ["pnp", { model: "P215" }, "PNP, power, 80 V"], ["pnp", { model: "P217A" }, "PNP, power, 7.5 A"]] },
    { group: "Sensors & actuators", items: [["chip", { model: "DS18B20" }, "DS18B20 thermometer (1-Wire)"], ["chip", { model: "INA219" }, "INA219 current monitor (I²C)"], ["chip", { model: "ADS1115" }, "ADS1115 16-bit ADC (I²C)"], ["chip", { model: "MCP4725" }, "MCP4725 DAC (I²C)"], ["chip", { model: "AS5600" }, "AS5600 magnetic angle sensor (I²C)"],
      ["chip", { model: "PGA2311" }, "PGA2311 stereo volume control (SPI)"], ["chip", { model: "PT2258" }, "PT2258 6-channel volume control (I²C)"], ["chip", { model: "MCP4131" }, "MCP4131 digital potentiometer (SPI)"],
      ["encoder", null, "Rotary encoder with push switch"], ["optenc", null, "Optical encoder 600 P/R with index"], ["thermistor", null, "NTC temperature sensor 10 kΩ"], ["thermistor", { model: "100k B3950" }, "NTC temperature sensor 100 kΩ"],
      ["acs712", null, "ACS712 current sensor ±5 A"], ["acs712", { model: "20A" }, "ACS712 current sensor ±20 A"], ["acs712", { model: "30A" }, "ACS712 current sensor ±30 A"],
      ["stepper", null, "Stepper motor 28BYJ-48 (5 V, geared)"], ["uln2003", null, "ULN2003 driver board"], ["stepper", { model: "17HS4401" }, "Stepper motor NEMA 17, 1.7 A"], ["stepper", { model: "42BYGHW208" }, "Stepper motor NEMA 17, 12 V"],
      ["stepdrv", null, "Stepper driver A4988"], ["stepdrv", { model: "DRV8825" }, "Stepper driver DRV8825"], ["stepdrv", { model: "TMC2208" }, "Stepper driver TMC2208"], ["stepdrv", { model: "TMC2209" }, "Stepper driver TMC2209"],
      ["dcmotor", null, "DC gear motor TT, 3–6 V"], ["dcmotor", { model: "JGA25-12V" }, "DC gear motor 12 V"], ["encmotor", null, "Gear motor with encoder 12 V"], ["bldc", null, "Brushless motor 24 V with Hall sensors"], ["bldc", { model: "A2212-1000KV" }, "Brushless outrunner A2212"], ["acmotor", null, "AC motor, shaded-pole 230 V"], ["acmotor", { model: "PSC-230V-25W" }, "AC motor, capacitor-run 230 V"], ["acmotor", { model: "9904-111-31813" }, "Synchronous turntable motor"], ["solenoid", null, "Solenoid 12 V, push-pull"], ["fan", null, "Fan 40 mm, 12 V, tach"], ["fan", { model: "NF-A12x25-PWM" }, "Fan 120 mm, 4-wire PWM"], ["l298n", null, "L298N motor driver"], ["motorpot", null, "Motorised potentiometer (stereo)"],
      ["irrecv", null, "IR receiver VS1838B"], ["irrecv", { model: "TSOP38238" }, "IR receiver TSOP38238"], ["irremote", null, "Remote control, 21 keys (NEC)"], ["irremote", { model: "k17" }, "Remote control, 17 keys (NEC)"],
      ["irremote", { model: "samsung" }, "Remote control, Samsung TV"], ["irremote", { model: "sony" }, "Remote control, Sony TV"],
      ["servo", null, "Servo SG90 (micro)"], ["servo", { model: "MG996R" }, "Servo MG996R (standard)"], ["servo", { model: "FS90R" }, "Servo FS90R (continuous rotation)"],
      ["buzzer", null, "Active buzzer 5 V"], ["buzzer", { kind: "passive16" }, "Passive buzzer 16 Ω"], ["buzzer", { kind: "piezo" }, "Piezo disc"]] },
    { group: "Displays", items: [["lcd", null, "LCD 16×2 (HD44780)"], ["lcd", { iface: "i2c" }, "LCD 16×2 with I²C backpack"], ["lcd", { model: "1601" }, "LCD 16×1"], ["lcd", { model: "0802" }, "LCD 8×2"], ["lcd", { model: "2002" }, "LCD 20×2"], ["lcd", { model: "2402" }, "LCD 24×2"], ["lcd", { model: "4002" }, "LCD 40×2"], ["lcd", { model: "2004" }, "LCD 20×4"], ["lcd", { model: "2004", iface: "i2c" }, "LCD 20×4 with I²C backpack"],
      ["lcd", { model: "ST7920" }, "Graphic LCD 128×64 (ST7920)"], ["lcd", { model: "KS0108" }, "Graphic LCD 128×64 (KS0108)"], ["lcd", { model: "GDM12864H" }, "Graphic LCD 128×64 (KS0108, GDM12864H)"], ["lcd", { model: "PCD8544" }, "Nokia 5110 LCD 84×48 (PCD8544)"],
      ["lcd", { model: "SSD1306-64" }, "OLED 0.96\" 128×64 (SSD1306)"], ["lcd", { model: "SSD1306-32" }, "OLED 0.91\" 128×32 (SSD1306)"], ["lcd", { model: "SH1106" }, "OLED 1.3\" 128×64 (SH1106)"]] },
    { group: "Microcontroller boards", items: (root.McuBoards ? root.McuBoards.list : []).map(b => ["mcu", b.id === "uno" ? null : { board: b.id }, b.name]) },
    { group: "Integrated circuits", items: [
      { sub: "Op-amps" },
      ["opamp", { model: "TL071" }, "TL071 (JFET)"], ["opamp", { model: "TL072" }, "TL072 (dual JFET)"], ["opamp", { model: "TL074" }, "TL074 (quad JFET)"],
      ["opamp", { model: "LM741" }, "LM741"], ["opamp", { model: "LM301A" }, "LM301A (external comp.)"], ["opamp", { model: "LM324" }, "LM324 (quad, single supply)"], ["opamp", { model: "NE5532" }, "NE5532 (dual, low noise)"], ["opamp", { model: "OPA2134" }, "OPA2134 (dual FET, audio)"], ["opamp", { model: "LM4562" }, "LM4562 (dual, audio)"],
      ["opamp", { model: "NE5534" }, "NE5534 (low noise)"], ["opamp", { model: "RC4558" }, "RC4558 (dual, pedals)"], ["opamp", { model: "OPA1656" }, "OPA1656 (dual CMOS, audio)"],
      ["opamp", { model: "OPA627" }, "OPA627 (Difet, audio)"], ["opamp", { model: "OPA1642" }, "OPA1642 (dual JFET, audio)"], ["opamp", { model: "OPA2156" }, "OPA2156 (dual CMOS, 25 MHz)"], ["opamp", { model: "LME49720" }, "LME49720 (dual, audio)"], ["opamp", { model: "OPA604" }, "OPA604 (FET, ±24 V)"], ["opamp", { model: "OPA2604" }, "OPA2604 (dual FET, ±24 V)"], ["opamp", { model: "TDA1308" }, "TDA1308 (dual, headphones)"],
      { sub: "Power amplifiers" }, ["chipamp", null, "LM386 (low voltage, 0.5 W)"], ["chipamp", { model: "TDA2050" }, "TDA2050 (32 W)"], ["chipamp", { model: "TDA2003A" }, "TDA2003A (10 W, single supply)"], ["chipamp", { model: "LM1875" }, "LM1875 (25 W)"], ["chipamp", { model: "LM3886" }, "LM3886 (68 W)"],
      ["chipamp", { model: "TDA7293" }, "TDA7293 (100 W)"], ["chipamp", { model: "TDA7294" }, "TDA7294 (70 W)"], ["chipamp", { model: "TDA7265" }, "TDA7265 (stereo 2 × 25 W)"], ["chipamp", { model: "TPA6120A2" }, "TPA6120A2 (headphones)"],
      { sub: "Class-D amplifiers" }, ["classd", null, "TPA3116D2 (2 × 50 W class D)"], ["classd", { model: "TPA3118D2" }, "TPA3118D2 (2 × 30 W class D)"], ["classd", { model: "TPA3255", gain: 21.5, fsw: 450e3 }, "TPA3255 (2 × 315 W class D)"], ["classd", { model: "TPA3251", gain: 20, fsw: 600e3 }, "TPA3251 (2 × 175 W class D)"],
      { sub: "Audio ICs" }, ["ota", null, "LM13700 OTA"], ["vca", null, "THAT 2180 VCA"], ["micpre", null, "INA217 mic preamp"], ["micpre", { model: "INA163" }, "INA163 mic preamp"], ["micpre", { model: "THAT1510" }, "THAT1510 mic preamp"], ["micpre", { model: "THAT1512" }, "THAT1512 mic preamp"], ["diffrx", null, "THAT1240 line receiver"], ["diffrx", { model: "THAT1246" }, "THAT1246 line receiver, −6 dB"],
      ["balout", null, "THAT1646 line driver"], ["bargraph", null, "LM3915 LED bar graph"], ["bargraph", { model: "LM3916" }, "LM3916 VU bar graph"],
      { sub: "Motor drivers" }, ["mdrv", { model: "L293D" }, "L293D quad half-H"], ["mdrv", { model: "L298" }, "L298 dual bridge, 2 A"], ["mdrv", { model: "L6203" }, "L6203 DMOS bridge, 4 A"],
      ["mdrv", { model: "TB6612FNG" }, "TB6612FNG dual bridge"], ["mdrv", { model: "DRV8833" }, "DRV8833 dual bridge"], ["mdrv", { model: "DRV8871" }, "DRV8871 bridge, 3.6 A"],
      ["mdrv", { model: "BTS7960B" }, "BTS7960B half bridge, 43 A"], ["mdrv", { model: "VNH2SP30-E" }, "VNH2SP30-E bridge, 30 A"], ["mdrv", { model: "VNH5019A-E" }, "VNH5019A-E bridge, 30 A"],
      ["bldcdrv", { model: "DRV10983" }, "DRV10983 sensorless BLDC driver"],
      { sub: "Gate drivers" }, ["gdrv", { model: "TC4427" }, "TC4427 dual low-side gate driver"], ["gdrv", { model: "UCC27524" }, "UCC27524 dual 5 A gate driver"], ["gdrv", { model: "IR2104" }, "IR2104 half-bridge gate driver"], ["gdrv", { model: "IR2110" }, "IR2110 high- and low-side gate driver"],
      { sub: "Driver arrays" }, ["darl", { model: "ULN2003A" }, "ULN2003A 7 Darlington sinks"], ["darl", { model: "ULN2803A" }, "ULN2803A 8 Darlington sinks"], ["darl", { model: "UDN2981A" }, "UDN2981A 8 source drivers"],
      ["logic", { model: "TPIC6B595" }, "TPIC6B595 power shift register"], ["logic", { model: "TPIC6C595" }, "TPIC6C595 power shift register"],
      { sub: "Timers" }, ["timer555", null, "NE555 timer"],
      { sub: "Logic" }, ["logic", { model: "74HC00" }, "74HC00 quad NAND"], ["logic", { model: "74HC04" }, "74HC04 hex inverter"], ["logic", { model: "74HC14" }, "74HC14 Schmitt inverter"],
      ["logic", { model: "74HC74" }, "74HC74 dual D flip-flop"], ["logic", { model: "74HC393" }, "74HC393 dual 4-bit counter"], ["logic", { model: "74HC4040" }, "74HC4040 12-bit counter"], ["logic", { model: "74HC595" }, "74HC595 shift register"], ["logic", { model: "74HC164" }, "74HC164 shift register, serial in"], ["logic", { model: "74HC165" }, "74HC165 shift register, parallel in"], ["logic", { model: "74HC166" }, "74HC166 shift register, parallel in"], ["logic", { model: "74HC299" }, "74HC299 universal shift register"],
      ["logic", { model: "CD4011" }, "CD4011 quad NAND"], ["logic", { model: "CD4013" }, "CD4013 dual D flip-flop"], ["logic", { model: "CD4017" }, "CD4017 decade counter"], ["logic", { model: "CD40106" }, "CD40106 Schmitt inverter"], ["logic", { model: "CD4015" }, "CD4015 dual 4-stage shift register"], ["logic", { model: "CD4021" }, "CD4021 shift register, parallel in"], ["logic", { model: "CD4094" }, "CD4094 shift-and-store register"],
      ["logic", { model: "74HC125" }, "74HC125 quad 3-state buffer"], ["logic", { model: "74HC244" }, "74HC244 octal buffer"], ["logic", { model: "74HC541" }, "74HC541 octal buffer"], ["logic", { model: "74HC245" }, "74HC245 bus transceiver"],
      { sub: "Regulators" }, ["reg", { model: "LM317" }, "LM317 adjustable"], ["reg", { model: "LM337" }, "LM337 adjustable, negative"],
      ["reg", { model: "7812" }, "78xx fixed"], ["reg", { model: "7912" }, "79xx fixed, negative"],
      ["chargepump", null, "ICL7660 charge-pump inverter"], ["chargepump", { model: "LM2662" }, "LM2662 charge-pump inverter"], ["reg", { model: "TL783" }, "TL783 high voltage, 125 V"], ["reg", { model: "LR8" }, "LR8 high voltage, 450 V"], ["reg", { model: "LM1084" }, "LM1084 low dropout, 5 A"], ["reg", { model: "LT1083" }, "LT1083 low dropout, 7.5 A"], ["reg", { model: "LT3045" }, "LT3045 ultra-low noise"], ["reg", { model: "REF5025" }, "REF5025 precision reference 2.5 V"], ["ccsic", null, "LM334 current source"], ["tl431", null, "TL431 shunt reference"], ["tl431", { model: "LM4040-2.5" }, "LM4040 2.5 V reference"], ["tl431", { model: "LM4040-5.0" }, "LM4040 5 V reference"], ["tl431", { model: "LM4040-10" }, "LM4040 10 V reference"],
      { sub: "Any part with a SPICE model" }, ["spice", null, "SPICE part (a maker's model)"]] },
    { group: "Gas-discharge tubes", items: [["gasreg", null, "Voltage regulator 0A2 (150 V)"], ["gasreg", { model: "0B2" }, "Voltage regulator 0B2 (108 V)"], ["gasreg", { model: "0D3" }, "Voltage regulator 0D3 (153 V, octal)"],
      { sub: "Indicators" }, ["neon", null, "Neon lamp NE-2"], ["neon", { model: "NE-2H" }, "Neon lamp NE-2H (bright)"], ["neon", { model: "NE-51" }, "Neon lamp NE-51 (bayonet)"], ["eye", null, "Magic eye 6E5"], ["eye", { model: "6U5" }, "Magic eye 6U5 (remote cutoff)"],
      ["eye", { model: "EM84" }, "Magic eye EM84 (bar)"], ["eye", { model: "6E1P" }, "Magic eye 6E1P (noval fan)"], ["eye", { model: "EM87" }, "Magic eye EM87 (bar)"], ["eye", { model: "EM34" }, "Magic eye EM34 (two shadows)"],
      ["nixie", null, "Nixie tube IN-14"], ["nixie", { model: "IN-12A" }, "Nixie tube IN-12A (top view)"], ["nixie", { model: "IN-18" }, "Nixie tube IN-18 (40 mm)"], ["nixie", { model: "ZM1000" }, "Nixie tube ZM1000 (with point)"], ["nixie", { model: "B5991" }, "Nixie tube B5991 (top view)"],
      ["vfd", null, "VFD IV-11 (one digit)"], ["vfd", { model: "IV-18" }, "VFD IV-18 (eight digits)"], ["lamp", null, "Pilot lamp #47 (6.3 V)"], ["lamp", { model: "60W" }, "Bulb 60 W 230 V (dim-bulb)"],
      { sub: "Rectifiers" }, ["hgrect", null, "Mercury-vapour rectifier 83"], ["hgrect", { model: "866A" }, "Mercury-vapour rectifier 866A"]] },
    { group: "Instruments", items: [["scope"], ["meter", null, "Panel meter (moving coil)"], ["meter", { kind: "vu" }, "VU meter"],
      { sub: "Test gear" }, ["biasprobe", null, "Bias probe (1 Ω cathode)"], ["loadbox", null, "Load box, reactive 8 Ω"], ["loadbox", { kind: "resistive" }, "Dummy load, 8 Ω"], ["loadbox", { att: "-20" }, "Attenuator (−20 dB to the speaker)"],
      ["variac", null, "Variac (230 V)"], ["variac", { mains: "120" }, "Variac (120 V)"], ["lamp", { model: "60W" }, "Dim-bulb lamp 60 W 230 V"], ["lamp", { model: "60W-120" }, "Dim-bulb lamp 60 W 120 V"]] },
    { group: "Document", items: [["frame"], ["note"]] }
  ];

  // ---------------------------------------------------------------------------
  // What the CAD's inspector shows for a part, besides its fields:
  //   info(c)       a line of text under the fields (in the LIB entries above)
  //   panel(c, R)   an element under that (the loudspeaker's impedance plot, the scope's windows)
  //   readout(c, R) HTML of the live values under "Operating point", after each simulation
  // R is the CAD's view of the last simulation result for part c:
  //   R.r (the result), R.kv(label, value, cls) and R.note(text, cls) (rows and lines of the
  //   inspector), R.vAcross(pinA, pinB) (DC volts), R.pAvg(pinA, pinB, ohms), R.netDC(net),
  //   R.pinNet(pin), R.pinCurrent(pin), R.tubeData(), R.tubeLimits(), R.limitRows(),
  //   R.resistorPower(), R.speakerPower(), R.signalFreq(), R.otDcCurrent(), R.scopeChannels(),
  //   R.wave(pin) (the pin's voltage over the capture), R.stats(array). A new part gets its readout here and needs no change in cad-app.js.
  // ---------------------------------------------------------------------------
  const UI = {
    tube: {
      info: c => {
        const t = tubeByName(c.params.tube);
        if (!t) return "";
        if (t.custom && t.custom.source === "datasheet") return `From a datasheet · Koren model ${t.custom.fit ? `fitted to ${t.custom.fit.points} plate-curve points (R² ${t.custom.fit.r2})` : `of the ${t.custom.like}`} · Va max ${t.vaMax} V · Pa max ${t.paMax} W · heater ${t.vh} V / ${t.ih} A`;
        return t.custom
          ? `Imported SPICE model ${t.custom.sub}${t.custom.like ? ` · socket, pinout and heater of the ${t.custom.like}` : ""} · Va max ${t.vaMax} V · Pa max ${t.paMax} W`
          : `${t.nameWestern} · ${t.nameGost} · Va max ${t.vaMax} V · Pa max ${t.paMax} W · heater ${t.vh} V / ${t.ih} A · cathode warm-up τ ≈ ${tubeWarmup(t, c).tau} s (${tubeWarmup(t, c).own ? "set in the inspector" : `${tubeWarmup(t).cls}, heater ${Math.round(tubeWarmup(t).ph * 10) / 10} W`}; in the oscilloscope's Power-on run)`;
      },
      readout: (c, R) => {
        const d = R.tubeData(), kv = R.kv;
        if (!d) return R.note("No data.");
        if (d.kind === "rectifier")
          return (d.a2 ? kv("Anode 1 current", fmtEng(d.a1 ? d.a1.i : 0, "A")) + kv("Anode 2 current", fmtEng(d.a2.i, "A")) : kv("Anode current", fmtEng(d.a1 ? d.a1.i : 0, "A"))) + R.limitRows()
            + R.note("Anode currents are averages over the settled cycle; the peak is drawn while the reservoir capacitor charges.");
        const dc = d.dc, pa = dc.vak * dc.ia, over = pa > d.paMax;
        let h = kv("Va (anode–cathode)", fmtEng(dc.vak, "V", 1), dc.vak > d.vaMax ? "bad" : "");
        h += kv(d.kind === "pentode" ? "Vg1k (bias)" : "Vgk (bias)", fmtEng(dc.vgk, "V", 2), dc.vgk > 0 ? "warn" : "");
        if (d.kind === "pentode") { const l = R.tubeLimits().find(o => o.key === "Vg2k"); h += kv("Vg2k (screen)", fmtEng(dc.vg2k, "V", 1) + (l ? ` · ${Math.round(l.share * 100)}% of ${l.lim}` : ""), l && l.share > 1 ? "bad" : ""); }
        h += kv("Ia (anode current)", fmtEng(dc.ia, "A", 2));
        if (d.kind === "pentode") h += kv("Ig2 (screen current)", fmtEng(dc.ig2, "A", 2));
        if (dc.ig > 1e-9) h += kv("Ig (grid current)", fmtEng(dc.ig, "A", 2), dc.ig > 1e-6 ? "warn" : "");
        h += kv("Pa (dissipation)", `${fmtEng(pa, "W", 2)} · ${Math.round(pa / d.paMax * 100)}% of ${d.paMax} W`, over ? "bad" : (pa > 0.85 * d.paMax ? "warn" : ""));
        h += R.limitRows();
        if (d.metrics) {
          h += `<div class="insp-sub">With signal</div>`;
          h += kv("Plate swing", fmtEng(d.metrics.vakPP, "Vpp", 1)) + kv("Grid swing", fmtEng(d.metrics.vgkPP, "Vpp", 2));
          if (d.metrics.gain) h += kv("Plate/grid gain", d.metrics.gain.toFixed(1) + "×");
          if (d.metrics.thd !== null) h += kv("THD at plate", d.metrics.thd.toFixed(2) + " %", d.metrics.thd > 5 ? "warn" : "");
          h += kv("Average Pa", fmtEng(d.metrics.pAvg, "W", 2), d.metrics.pAvg > d.paMax ? "bad" : "");
        }
        // the anode's temperature from its (average) dissipation, reached after a few time constants
        const th = anodeTemp(d.metrics ? d.metrics.pAvg : pa, d.paMax);
        h += kv("Anode temperature", `about ${Math.round(th.t / 10) * 10} °C${th.glow > 0 ? " · glowing red" : ""}`, th.glow > 0 ? "bad" : th.t > 450 ? "warn" : "");
        h += R.note(`The anode warms to it over a couple of minutes (time constant about ${Math.round(th.tau)} s). From about 525 °C, twice its rated dissipation, it glows red (red-plating), drawn so on the sheet.`);
        if (dc.vgk > 0) h += R.note("Grid is positive: grid current flows.", "warn");
        return h;
      }
    },
    resistor: {
      readout: (c, R) => {
        const v = R.vAcross("1", "2"), p = R.resistorPower(), w = +c.params.w;
        // rated: share of the rating (over 60 % runs hot: derate about 2×); unrated: flag above 1 W
        return R.kv("Voltage (DC)", fmtEng(v, "V", 2)) + R.kv("Current (DC)", fmtEng(v / c.params.r, "A", 2))
          + (w ? R.kv("Power (avg)", `${fmtEng(p, "W", 2)} · ${Math.round(p / w * 100)}% of ${w} W`, p > w ? "bad" : p > 0.6 * w ? "warn" : "")
               : R.kv("Power (avg)", fmtEng(p, "W", 2), p > 1 ? "warn" : ""));
      }
    },
    thermistor: {
      readout: (c, R) => {
        const m = ntcSensor(c), r = ntcSensorR(m, c.params.temp), v = R.vAcross("1", "2");
        if (v === null) return R.note("No data.");
        const pw = v * v / r, rise = pw * 1000 / m.delta;
        return R.kv("Resistance now", `${fmtEng(r, "Ω", 3)} at ${+c.params.temp || 0} °C`) + R.kv("Voltage across", fmtEng(Math.abs(v), "V", 3))
          + R.kv("Self-heating", `${fmtEng(pw, "W", 2)} · about ${rise < 0.05 ? "0" : rise.toFixed(1)} °C`, rise > 1 ? "bad" : rise > 0.3 ? "warn" : "")
          + (rise > 0.3 ? R.note(`It warms itself by ${rise.toFixed(1)} °C and reads that much too high: a larger resistor with it, or power the divider only while it is read.`, "warn") : "");
      }
    },
    chip: {
      readout: (c, R) => {
        const d = R.chip && R.chip(), v = R.vAcross(busChip(c).vdd, busChip(c).gnd);
        let h = v === null ? "" : R.kv("Supply", fmtEng(v, "V", 3));
        if (!d) return h + R.note("What the sketch sets in it shows after Simulate or a Transient run.");
        const f = d.final || {}, db = x => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x).toFixed(Number.isInteger(x) ? 0 : 1)} dB`;
        if (!d.power) return h + R.note("Not powered in the run.", "warn");
        switch (d.chip) {
          case "DS18B20": h += R.kv("Temperature set", `${f.set} °C`) + R.kv("Last conversion", f.converted ? `${f.temp.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")} °C at ${f.bits} bits` : "none yet (it reads 85 °C until the first one)", f.converted ? "" : "warn") + R.kv("Bus resets seen", String(f.resets)); break;
          case "MCP4725": h += R.kv("Code", `${f.code} of 4095`) + R.kv("Output", f.pd ? "powered down" : fmtEng(f.out, "V", 4)); break;
          case "AS5600": h += R.kv("Magnet", `${f.deg.toFixed(2)}° · RAW ANGLE ${f.raw}${f.angle !== f.raw ? ` · ANGLE ${f.angle}` : ""}`) + R.kv("Status", f.md ? (f.ml ? "magnet too weak" : f.mh ? "magnet too strong" : "magnet detected") : "no magnet", f.md && !f.ml && !f.mh ? "" : "warn") + R.kv("OUT", fmtEng(f.out, "V", 4)) + R.kv("Read by the sketch", `${f.reads} times`); break;
          case "ADS1115": h += R.kv("Range", `±${f.range} V`) + R.kv("Last reading", f.reads ? `${f.counts} counts · ${fmtEng(f.volts, "V", 5)} (${["A0−A1", "A0−A3", "A1−A3", "A2−A3", "A0", "A1", "A2", "A3"][f.mux]})` : "none yet") + R.kv("Readings", String(f.reads)); break;
          case "INA219": h += R.kv("Bus voltage", fmtEng(f.vbus, "V", 4)) + R.kv("Shunt", `${fmtEng(f.vshunt, "V", 3)} across ${fmtEng(f.shunt, "Ω")}`) + R.kv("Current", fmtEng(f.amps, "A", 3)) + R.kv("Power", fmtEng(f.amps * f.vbus, "W", 3)) + R.kv("Read by the sketch", `${f.reads} time${f.reads === 1 ? "" : "s"}`); break;
          case "PT2258": h += R.kv("All channels", f.mute ? "muted" : db(-f.master)) + R.kv("Each channel", f.att.map(a => db(-a)).join(" · ")) + (f.cleared ? "" : R.note("Not cleared yet (0xC0): it has no settings of its own after power-up.", "warn")); break;
          case "PGA2311": h += R.kv("Left", f.mute ? "muted (MUTE low)" : f.dB[1] === null ? "muted (0)" : `${db(f.dB[1])} (N = ${f.n[1]})`) + R.kv("Right", f.mute ? "muted (MUTE low)" : f.dB[0] === null ? "muted (0)" : `${db(f.dB[0])} (N = ${f.n[0]})`) + R.kv("Writes", String(f.frames)); break;
          case "MCP4131": h += R.kv("Wiper", `step ${f.n} of 128`) + R.kv("W to B", fmtEng(f.rwb, "Ω", 3)) + R.kv("A to W", fmtEng(f.raw, "Ω", 3)) + R.kv("Writes", String(f.frames)); break;
        }
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    servo: {
      readout: (c, R) => {
        const m = servoModel(c), q = R.part && R.part(), v = R.vAcross("V+", "GND");
        let h = v === null ? "" : R.kv("Supply", fmtEng(v, "V", 3), v > m.vmax + 0.05 ? "bad" : v < m.vmin - 0.05 ? "warn" : "");
        if (v !== null && v > m.vmax + 0.05) h += R.note(`Over its ${m.vmax} V: the motor and the electronics overheat.`, "bad");
        if (!q) return h + R.note("Its place and its pulses show after a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        if (m.cont) h += R.kv("Shaft", `${q.moving ? `turning ${q.to > q.angle ? "clockwise" : "anticlockwise"} at ${Math.round(Math.abs(q.to - q.angle) / 6)} turns a minute` : q.on ? "stopped (neutral pulse)" : "stopped (no pulses)"} · ${(q.angle / 360).toFixed(2)} turns in all`);
        else h += R.kv("Horn", `${q.angle.toFixed(1)}°${q.moving ? ` · turning to ${q.to.toFixed(1)}°` : q.on ? "" : " · not held (no pulses)"}`);
        if (q.pulses) h += R.kv("Last pulse", `${Math.round(q.us)} µs` + (q.period ? ` · every ${fmtEng(q.period, "s", 3)} (${fmtEng(1 / q.period, "Hz", 3)})` : ""), q.period && (q.period < 0.004 || q.period > 0.05) ? "warn" : "");
        else h += R.note("No pulse reached its signal pin in the run.", "warn");
        if (q.period && q.period < 0.004) h += R.note("Pulses come more often than every 4 ms: an analogue servo overheats or jitters above about 50–100 Hz. analogWrite() is not a servo signal: use the Servo library.", "warn");
        q.notes.forEach(n => { h += R.note(`${n[0].toUpperCase()}${n.slice(1)}.`, "warn"); });
        return h;
      }
    },
    dcmotor: {
      readout: (c, R) => {
        const m = dcMotor(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its speed shows after Simulate, a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        const rpm = Math.round(f.rpm), still = Math.abs(f.rpm) < 0.5;
        let h = R.kv("Speed", still ? "at rest" : `${Math.abs(rpm)} turns a minute ${rpm > 0 ? "clockwise" : "anticlockwise"}${m.ratio > 1 ? ` (the motor itself ${Math.abs(Math.round(f.rpm * m.ratio))})` : ""}`)
          + R.kv("Voltage across it", fmtEng(f.v, "V", 3), Math.abs(f.v) > 1.5 * m.v + 0.2 ? "bad" : "")
          + R.kv("Current", `${fmtEng(Math.abs(f.i), "A", 2)} now · ${fmtEng(f.peak, "A", 2)} at most · ${fmtEng(m.v / m.r, "A", 2)} stalled on ${m.v} V`)
          + R.kv("Turned", `${f.turns > 0 ? "+" : ""}${Math.abs(f.turns) >= 100 ? Math.round(f.turns) : f.turns.toFixed(1)} turns`);
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    acmotor: {
      readout: (c, R) => {
        const m = acMotor(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its speed shows after a Transient run (Analyze ▾ → Transient) of the mains feeding it, or in Run live.");
        const rpm = Math.round(f.rpm), still = Math.abs(f.rpm) < 0.5;
        let h = R.kv("Speed", still ? "at rest" : `${Math.abs(rpm)} turns a minute ${rpm > 0 ? "clockwise" : "anticlockwise"}${/^sync/.test(m.kind) ? (f.locked ? " · in step with the mains" : " · not in step") : ` · slip ${(f.slip * 100).toFixed(1)} %`}`)
          + R.kv("Supply", `${fmtEng(f.vrms, "V", 3)} rms at ${fmtEng(f.f, "Hz", 3)} · ${fmtEng(f.irms, "A", 2)} rms in the main winding`, f.vrms > 1.15 * m.v ? "bad" : "")
          + R.kv("Field", `${Math.round(Math.abs(f.eta) * 100)} % of it turns`, Math.abs(f.eta) < 0.05 ? "warn" : "");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    solenoid: {
      readout: (c, R) => {
        const m = solenoidModel(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its plunger shows after Simulate, a Transient run or in Run live.");
        let h = R.kv("Plunger", f.held ? "pulled in" : f.pos > 0 ? `moving (${Math.round(f.pos * 100)} % in)` : "out (released)") + R.kv("Coil current", `${fmtEng(Math.abs(f.i), "A", 2)} now · ${fmtEng(f.peak, "A", 2)} at most · pulls in at ${fmtEng(m.ipull, "A", 2)}`);
        if (f.pulls) h += R.kv("Pulled in", `${f.pulls} time${f.pulls === 1 ? "" : "s"} in the run`);
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    bldc: {
      readout: (c, R) => {
        const m = bldcModel(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its speed shows after Simulate, a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        const rpm = Math.round(f.rpm), still = Math.abs(f.rpm) < 0.5;
        let h = R.kv("Speed", still ? "at rest" : `${Math.abs(rpm)} turns a minute ${rpm > 0 ? "clockwise" : "anticlockwise"} · field at ${fmtEng(f.eHz, "Hz", 3)}`)
          + R.kv("Phase currents", `U ${fmtEng(f.i[0], "A", 2)} · V ${fmtEng(f.i[1], "A", 2)} · W ${fmtEng(f.i[2], "A", 2)} · ${fmtEng(f.peak, "A", 2)} at most (rated ${m.i} A)`, f.peak > 1.5 * m.i ? "warn" : "")
          + R.kv("Turned", `${f.turns > 0 ? "+" : ""}${Math.abs(f.turns) >= 100 ? Math.round(f.turns) : f.turns.toFixed(2)} turns`);
        if (m.hall) h += R.kv("Hall sensors", `U ${f.hall[0] ? "low" : "off"} · V ${f.hall[1] ? "low" : "off"} · W ${f.hall[2] ? "low" : "off"}`);
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    optenc: {
      readout: (c, R) => {
        const q = R.part && R.part(), n = +c.params.ppr || 600, v = R.vAcross("V+", "GND"), m = optEnc(c);
        let h = v === null ? "" : R.kv("Supply", fmtEng(v, "V", 3), v > m.vmax + 0.5 ? "bad" : v < m.vmin - 0.3 ? "warn" : "");
        if (!q) return h;
        return h + R.kv("Turned in the run", `${q.pos > 0 ? "+" : ""}${q.pos} cycles (${(q.pos / n).toFixed(3)} turns, ${(q.pos / n * 360).toFixed(1)}°)`) + R.kv("Index pulses", String(q.index || 0))
          + R.kv("Outputs now", `A ${q.a ? "low" : "off"} · B ${q.b ? "low" : "off"} · Z ${q.s ? "low" : "off"}`);
      }
    },
    encmotor: {
      readout: (c, R) => {
        const m = encMotor(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its speed and count show after Simulate, a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        const rpm = Math.round(f.rpm), still = Math.abs(f.rpm) < 0.5;
        let h = R.kv("Speed", still ? "at rest" : `${Math.abs(rpm)} turns a minute ${rpm > 0 ? "clockwise" : "anticlockwise"} (the motor itself ${Math.abs(Math.round(f.rpm * m.ratio))})`)
          + R.kv("Current", `${fmtEng(Math.abs(f.i), "A", 2)} now · ${fmtEng(f.peak, "A", 2)} at most · ${fmtEng(m.v / m.r, "A", 2)} stalled on ${m.v} V`)
          + R.kv("Turned", `${f.turns > 0 ? "+" : ""}${Math.abs(f.turns) >= 100 ? Math.round(f.turns) : f.turns.toFixed(2)} turns`);
        if (f.enc) h += R.kv("Encoder", f.enc.on ? `${f.enc.count > 0 ? "+" : ""}${f.enc.count} edges (×4 counting) · A at ${fmtEng(f.enc.hz, "Hz", 3)}` : "not powered: its VCC is under 3 V", f.enc.on ? "" : "warn");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    fan: {
      readout: (c, R) => {
        const m = fanModel(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its speed shows after Simulate, a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        let h = R.kv("Speed", f.rpm < 1 ? "at rest" : `${Math.round(f.rpm)} turns a minute${Math.abs(f.target - f.rpm) > 0.03 * m.rpm ? ` · going to ${Math.round(f.target)}` : ""}`)
          + R.kv("Supply", `${fmtEng(f.v, "V", 3)} · ${fmtEng(f.i, "A", 2)} now · ${fmtEng(f.peak, "A", 2)} at most`, f.v > 1.2 * m.v + 0.3 ? "bad" : "");
        if (f.duty !== null) h += R.kv("PWM duty", `${Math.round(f.duty * 100)} %`);
        if (m.wires >= 3) h += R.kv("Tach", f.rpm < 1 ? "no pulses" : `${fmtEng(f.hz, "Hz", 3)} (two pulses a turn) · ${f.pulses} pulses in the run`);
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    motorpot: {
      readout: (c, R) => {
        const d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Where the knob stands shows after Simulate, a Transient run or in Run live.");
        const pos = f.pos === null ? +c.params.pos || 0 : f.pos, law = c.params.taper === "lin" ? pos : (Math.pow(10, 2 * pos) - 1) / 99, r = Math.max(+c.params.r || 100e3, 1), run = Math.abs(f.rpm) > 60;
        let h = R.kv("Knob", `${(pos * 100).toFixed(1)} % of its travel`) + R.kv("Pin 1 to wiper", `${fmtEng(r * law, "Ω", 3)} of ${fmtEng(r, "Ω", 3)}`)
          + R.kv("Motor", run ? `${f.slip ? "turning against the end stop: the clutch slips" : f.rpm > 0 ? "turning clockwise (up)" : "turning anticlockwise (down)"} · ${fmtEng(f.v, "V", 2)} · ${fmtEng(Math.abs(f.i), "A", 2)}` : "at rest", run && f.slip ? "warn" : "");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    bldcdrv: {
      readout: (c, R) => {
        const d = R.chip && R.chip(), f = d && d.final, vcc = R.vAcross("VCC", "GND");
        let h = vcc === null ? "" : R.kv("Supply VCC", fmtEng(vcc, "V", 3), vcc > 28 ? "bad" : vcc < 8 ? "warn" : "");
        if (!f) return h + R.note("What it does shows after Simulate, a Transient run or in Run live.");
        const ph = { wait: "stopped", brake: "braking", align: "finding the rotor (align)", open: "open-loop start", closed: "running (closed loop)", lock: "locked out" }[f.phase] || f.phase;
        h += R.kv("State", ph, f.phase === "lock" ? "bad" : "") + R.kv("Speed command", `${Math.round(f.cmd * 100)} % · drive ${Math.round(f.duty * 100)} %`);
        if (f.phase === "open" || f.phase === "closed") h += R.kv("Speed", `${fmtEng(Math.abs(f.f), "Hz", 3)} electrical (${Math.round(Math.abs(f.f) * 60)} turns a minute ÷ pole pairs)`) + R.kv("Phase current", `${fmtEng(Math.max(...f.i.map(Math.abs)), "A", 2)} · peak ${fmtEng(f.ipk, "A", 2)}`);
        if (f.phase === "lock") h += R.kv("Restart in", fmtEng(f.lockFor, "s", 2));
        h += R.kv("EEPROM", `Rm ${fmtEng(f.rm, "Ω", 3)}, Kt ${Math.round(f.kt * 1000)} mV/Hz, hand-off ${fmtEng(f.thr, "Hz", 2)}`) + R.kv("Junction", `${Math.round(f.tj)} °C (${f.pd.toFixed(2)} W)`, f.tj > 125 ? "warn" : "");
        if (f.why) h += R.note(`${f.why[0].toUpperCase()}${f.why.slice(1)}.`, f.phase === "lock" ? "warn" : "");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    gdrv: {
      readout: (c, R) => {
        const m = gdrvOf(c), vd = R.vAcross(m.vdd, m.gnd);
        let h = vd === null ? "" : R.kv(`Supply ${m.vdd}`, fmtEng(vd, "V", 3), vd > m.vmax ? "bad" : m.uv[0] && vd < m.uv[0].on ? "warn" : "");
        if (m.vb) { const vb = R.vAcross(m.vb, m.vs); if (vb !== null) h += R.kv("Bootstrap VB–VS", fmtEng(vb, "V", 3), vb > m.vmax ? "bad" : m.uv[1] && vb < m.uv[1].on ? "warn" : ""); }
        if (m.vlog) { const vl = R.vAcross(m.vlog, m.vss); if (vl !== null) h += R.kv(`Logic ${m.vlog}`, fmtEng(vl, "V", 3), vl < 3 ? "warn" : ""); }
        if (vd === null) return h + R.note("Its outputs show after Simulate, a Transient run or in Run live.");
        if (m.uv[0] && vd < m.uv[0].off) h += R.note(`${m.vdd} is under its ${m.uv[0].on} V lockout: the outputs stay low.`, "warn");
        m.outs.forEach(o => { const v = R.vAcross(o.id, o.lo), s = R.vAcross(o.hi, o.lo); if (v !== null && s !== null) h += R.kv(o.id, `${fmtEng(v, "V", 3)} over ${o.lo} (${s > 1 && v > s / 2 ? "high" : "low"})`); });
        const i = R.pinCurrent(m.vdd), pd = i === null ? 0 : Math.max(0, i * vd), tj = 25 + pd * m.rth;
        h += R.kv("Losses", `${fmtEng(pd, "W", 2)} from ${m.vdd} · junction about ${Math.round(tj)} °C`, tj > 150 ? "bad" : tj > 125 ? "warn" : "");
        return h;
      }
    },
    darl: {
      readout: (c, R) => {
        const m = darlOf(c), top = m.src ? "VS" : "COM", vt = R.vAcross(top, "GND");
        let h = vt === null ? "" : R.kv(m.src ? "Supply VS" : "COM", fmtEng(vt, "V", 3), vt > m.vmax ? "bad" : "");
        let pd = 0, any = false, rows = "";
        for (let i = 1; i <= m.n; i++) {
          const ip = R.pinCurrent("OUT" + i), vin = R.vAcross("IN" + i, "GND"), iin = R.pinCurrent("IN" + i);
          if (vin !== null && iin !== null) pd += Math.max(0, vin * iin);
          if (ip === null) continue;
          const io = m.src ? -ip : ip, v = m.src ? R.vAcross("VS", "OUT" + i) : R.vAcross("OUT" + i, "GND");
          if (v === null) continue;
          any = true;
          if (io > 1e-3) { pd += io * v; rows += R.kv(`OUT${i}`, `on · ${fmtEng(io, "A", 3)} · ${fmtEng(v, "V", 3)} ${m.src ? "dropped" : "left across it"}`, io > m.imax ? "bad" : ""); }
          else if (io < -1e-3) rows += R.kv(`OUT${i}`, `clamp diode carrying ${fmtEng(-io, "A", 2)}`);
          if (!m.src && v > m.vmax) rows += R.kv(`OUT${i}`, `${fmtEng(v, "V", 3)}: over ${m.vmax} V`, "bad");
        }
        if (!any) return h + R.note("Its outputs' currents show after Simulate, a Transient run or in Run live.");
        h += rows || R.kv("Outputs", "all off");
        const tj = 25 + pd * m.rth;
        h += R.kv("Losses", `${fmtEng(pd, "W", 2)} · junction about ${Math.round(tj)} °C in still air`, tj > 150 ? "bad" : tj > 125 ? "warn" : "");
        if (tj > 125) h += R.note(`Too warm: ${m.rth} K/W allows about ${((125 - 25) / m.rth).toFixed(1)} W for all outputs together. Use fewer outputs on at once, lower duty, or split the load.`, "warn");
        return h;
      }
    },
    mdrv: {
      readout: (c, R) => {
        const m = mdrvOf(c), d = R.chip && R.chip(), f = d && d.final, vs = R.vAcross(m.vs, "GND"), vl = m.vlog ? R.vAcross(m.vlog, "GND") : null;
        let h = (vs === null ? "" : R.kv(`Supply ${m.vs}`, fmtEng(vs, "V", 3), vs > m.vmax ? "bad" : vs < m.uv ? "warn" : "")) + (vl === null ? "" : R.kv(`Logic ${m.vlog}`, fmtEng(vl, "V", 3), vl < (m.vlogMin || 0) ? "warn" : ""));
        if (!f) return h + R.note("What its bridges do shows after Simulate, a Transient run or in Run live.");
        const word = { forward: "forward", reverse: "reverse", brake: "brake (both outputs the same)", coast: "coasting (outputs open)", half: "one output open", high: "high (to the supply)", low: "low (to ground)", off: "off" };
        f.bridges.forEach(b => {
          h += R.kv(b.outs.length > 1 ? `${b.outs.join(" · ")}` : b.outs[0], `${word[b.mode] || b.mode} · ${fmtEng(b.i, "A", 2)}${b.peak > b.i * 1.05 ? ` (peak ${fmtEng(b.peak, "A", 2)})` : ""}${b.pwm && b.duty !== null ? ` · ${b.en} high ${Math.round(b.duty * 100)} % of the time (PWM)` : ""}`, b.peak > m.ipk ? "bad" : b.i > m.imax ? "warn" : "");
        });
        if (f.sleep) h += R.kv("State", "asleep");
        if (f.fault) h += R.kv("Fault", "yes: an output is off or limited", "warn");
        if (f.chops) h += R.kv("Current regulation", `${f.chops} times${f.itrip ? ` · trip ${fmtEng(f.itrip, "A", 2)}` : ""}`);
        h += R.kv("Losses", `${fmtEng(f.pd, "W", 2)} · junction about ${Math.round(f.tj)} °C in still air`, f.tj > m.tsd ? "bad" : f.tj > m.tsd - 25 ? "warn" : "");
        if (f.why) h += R.note(`${f.why[0].toUpperCase()}${f.why.slice(1)}.`, "warn");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    l298n: {
      readout: (c, R) => {
        const d = R.chip && R.chip(), f = d && d.final, vs = R.vAcross("VS", "GND"), v5 = R.vAcross("5V", "GND");
        let h = (vs === null ? "" : R.kv("Motor supply", fmtEng(vs, "V", 3), vs > 35 ? "bad" : "")) + (v5 === null ? "" : R.kv("Logic 5 V", fmtEng(v5, "V", 3), v5 < 4 ? "warn" : ""));
        if (!f) return h + R.note("What its bridges do shows after Simulate, a Transient run or in Run live.");
        const br = (name, q, o1, o2) => R.kv(`Bridge ${name}`, q.mode === "off" ? "off" : q.mode === "coast" ? `not enabled: the motor coasts${q.pwm ? ` (enabled ${Math.round(q.duty * 100)} % of the time)` : ""}`
          : `${q.mode === "brake" ? `brake (${o1} and ${o2} both ${q.a ? "high" : "low"})` : q.mode === "forward" ? `${o1} high, ${o2} low` : `${o1} low, ${o2} high`} · ${fmtEng(q.i, "A", 2)}${q.pwm ? ` · enabled ${Math.round(q.duty * 100)} % of the time (PWM)` : q.jumper ? " · enabled by its jumper" : ""}`, q.peak > 2 ? "bad" : "");
        h += br("A", f.A, "OUT1", "OUT2") + br("B", f.B, "OUT3", "OUT4");
        if (f.why) h += R.note(`${f.why[0].toUpperCase()}${f.why.slice(1)}.`, "warn");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    stepper: {
      readout: (c, R) => {
        const m = stepperModel(c), d = R.chip && R.chip(), f = d && d.final;
        if (!f) return R.note("Its place shows after Simulate, a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        if (!f.driven) return R.note("No current has run in its coils: it has not moved.", "warn");
        const st = Math.round(f.steps * 100) / 100, turn = f.steps / f.per;
        let h = R.kv("Position", `${st > 0 ? "+" : ""}${st} steps · ${(turn * 360).toFixed(1)}°${Math.abs(turn) >= 1 ? ` (${turn.toFixed(2)} turns)` : ""}`)
          + R.kv("Rotor", f.moving ? `turning at ${Math.round(Math.abs(f.speed))} steps/s (${(Math.abs(f.speed) * 60 / f.per).toFixed(1)} turns a minute)` : f.holding ? "held by its coils" : "free (no current)")
          + R.kv("Coil current", `${fmtEng(f.cur, "A", 2)} now · ${fmtEng(f.peak, "A", 2)} at most · rated ${fmtEng(m.i0, "A", 2)}`, f.peak > 1.3 * m.i0 ? "bad" : "");
        if (f.lost) h += R.kv("Steps lost", String(f.lost), "bad");
        d.warnings.forEach(w => { h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    stepdrv: {
      readout: (c, R) => {
        const m = stepdrvModel(c), drv = m === STEPDRVS.DRV8825, d = R.chip && R.chip(), f = d && d.final, vm = R.vAcross("VMOT", "GND");
        let h = vm === null ? "" : R.kv("Motor supply", fmtEng(vm, "V", 3), vm > m.vm[1] ? "bad" : vm < m.vm[0] * 0.9 ? "warn" : "");
        if (!d) return h + R.note("What it does shows after Simulate, a Transient run or in Run live.");
        if (!d.power || !f) return h + R.note(drv ? `Not powered: its logic runs from VMOT and wants ${m.vm[0]} V or more.` : "Not powered: wire VDD to the sketch board's 5 V or 3.3 V pin.", "warn");
        const fs = Math.round(f.steps * 1000) / 1000;
        h += R.kv("Step size", f.mode === 1 ? "full step" : `1/${f.mode} step`) + R.kv("Steps taken", `${f.pulses} pulses · ${fs > 0 ? "+" : ""}${fs} full steps`)
          + R.kv("Outputs", f.active ? `on · ${fmtEng(f.ia, "A", 2)} and ${fmtEng(f.ib, "A", 2)} (limit ${fmtEng(f.ilim, "A", 2)})` : "off", f.active ? "" : "warn");
        if (m.tmc && f.active) h += R.kv("At standstill", f.scale < 0.999 ? `current lowered to ${Math.round(f.scale * 100)} % (PDN_UART low)` : "full current");
        if (m.tmc && f.err) h += R.kv("DIAG", "high: a short on an output", "bad");
        if (f.why) h += R.note(`${f.why}.`, "warn");
        if (f.active && (f.open[0] || f.open[1])) h += R.note(`No coil between ${f.open[0] ? `${m.t["1A"]} and ${m.t["1B"]}` : `${m.t["2A"]} and ${m.t["2B"]}`}: each of the motor's coils goes to one pair of outputs.`, "warn");
        else if (f.active && f.sat) h += R.note(`The motor supply cannot push ${fmtEng(f.ilim, "A", 2)} through coils of ${fmtEng(Math.max(f.r[0], f.r[1]), "Ω", 2)}: the current stays under the limit. That is fine for a motor made for this voltage.`);
        d.warnings.forEach(w => { if (w !== f.why) h += R.note(`${w[0].toUpperCase()}${w.slice(1)}.`, "warn"); });
        return h;
      }
    },
    uln2003: {
      readout: (c, R) => {
        const v = R.vAcross("+", "-"); if (v === null) return R.note("No data.");
        const on = ["A", "B", "C", "D"].filter((o, i) => { const vi = R.vAcross("IN" + (i + 1), "-"); return vi !== null && vi > 1.7; });
        return R.kv("Supply", fmtEng(v, "V", 3), v > 12.5 ? "warn" : "") + R.kv("Outputs switched to ground", on.length ? on.join(", ") : "none")
          + (v < 1 ? R.note("No supply on + and −: the motor's red wire gets its plus from here.", "warn") : "");
      }
    },
    acs712: {
      readout: (c, R) => {
        const m = acsModel(c), vcc = R.vAcross("VCC", "GND"), vo = R.vAcross("OUT", "GND"), vs = R.vAcross("IP+", "IP-");
        if (vcc === null || vo === null || vs === null) return R.note("No data.");
        const i = vs / 1.2e-3;
        let h = R.kv("Supply", fmtEng(vcc, "V", 3), vcc > 5.6 ? "bad" : vcc < 4.4 ? "warn" : "") + R.kv("Current (IP+ to IP−)", fmtEng(i, "A", 3), Math.abs(i) > m.range ? "bad" : "") + R.kv("Output", `${fmtEng(vo, "V", 4)} · zero at ${fmtEng(vcc / 2 + (+c.params.zero || 0) * 1e-3, "V", 4)}`);
        if (vcc < 4.4) h += R.note("It needs 4.5 to 5.5 V: on a 3.3 V board feed it from the 5 V (VIN, VBUS) pin and divide its output down.", "warn");
        if (Math.abs(i) > m.range) h += R.note(`Over its ±${m.range} A range: the output has stopped at its limit and the reading is too low. Above ${m.range * 2} A for long the part overheats.`, "bad");
        return h;
      }
    },
    irrecv: {
      readout: (c, R) => {
        const q = R.part && R.part(), v = R.vAcross("VS", "GND");
        let h = v === null ? "" : R.kv("Supply", fmtEng(v, "V", 3), v > 5.6 ? "bad" : v < 2.4 ? "warn" : "");
        if (v !== null && v < 2.4) h += R.note("Under 2.5 V it does not work: wire VS to the board's 5 V or 3.3 V pin.", "warn");
        if (!q) return h + R.note("What it received shows after a Transient run (Analyze ▾ → Transient, or ▶ Run in the Code window) or in Run live.");
        h += R.kv("Frames received", String(q.frames)) + R.kv("Output now", q.low ? "low (a burst)" : "high (idle)");
        if (q.last) h += R.kv("Last frame", `${q.last.name ? q.last.name + " · " : ""}${{ nec: "NEC", samsung: "Samsung", sony: "Sony" }[q.last.proto]} ${q.last.proto === "sony" ? `device ${q.last.addr}, command ${q.last.cmd}` : `address ${irHex(q.last.addr, q.last.addr > 255 ? 4 : 2)}, command ${irHex(q.last.cmd)}`}${q.last.repeat ? " (repeat)" : ""}`);
        else h += R.note("No remote control sent anything in the run: put a Remote control on the sheet and set its key, or click its keys in Run live.");
        return h;
      }
    },
    encoder: {
      readout: (c, R) => { const q = R.part && R.part(); return q ? R.kv("Turned in the run", `${q.pos > 0 ? "+" : ""}${q.pos} detent${Math.abs(q.pos) === 1 ? "" : "s"}`) + R.kv("Contacts now", `A ${q.a ? "closed" : "open"} · B ${q.b ? "closed" : "open"} · knob ${q.s ? "pressed" : "released"}`) : ""; }
    },
    buzzer: {
      readout: (c, R) => {
        const m = buzzerModel(c), v = R.vAcross("+", "-");
        if (v === null) return R.note("No data.");
        const w = R.wave("+"), w2 = R.wave("-"), tr = R.r.tran;
        let f = null, vpp = 0;
        if (w && w2 && tr && w.length > 2) {
          const d = Array.from(w, (x, i) => x - w2[i]), lo = Math.min(...d), hi = Math.max(...d), mid = (lo + hi) / 2, up = [];
          vpp = hi - lo;
          if (vpp > 0.5) for (let i = 0; i + 1 < d.length; i++) if (d[i] < mid && d[i + 1] >= mid) up.push(i + (mid - d[i]) / (d[i + 1] - d[i]));
          if (up.length >= 2) f = 1 / ((up[up.length - 1] - up[0]) / (up.length - 1) * tr.dt);
        }
        const i = R.pinCurrent("+");
        let h = R.kv("Voltage across", f ? `${fmtEng(vpp, "V", 2)} peak to peak` : fmtEng(v, "V", 3));
        if (i !== null && i !== undefined) h += R.kv("Current", fmtEng(Math.abs(i), "A", 2));
        if (m.active) {
          const on = v >= m.vmin;
          h += R.kv("Sound", on ? `sounds at ${fmtEng(m.f, "Hz")}` : "silent", v > m.vmax ? "bad" : "");
          if (v < -0.5) h += R.note("It is connected backwards: plus goes to its + lead.", "warn");
          else if (!on && v > 0.5) h += R.note(`${fmtEng(v, "V", 2)} is under the ${m.vmin} V it starts at.`, "warn");
          if (v > m.vmax) h += R.note(`Over its ${m.vmax} V maximum.`, "bad");
        } else {
          h += R.kv("Sound", f ? `sounds at ${fmtEng(f, "Hz", 3)}` : "silent (no tone on it)");
          if (!f && Math.abs(v) > 0.5 && !m.c) h += R.note(`DC through its coil: ${fmtEng(Math.abs(v) / m.r, "A", 2)} wasted and no sound. Drive it with tone().`, "warn");
        }
        return h;
      }
    },
    pot: { readout: (c, R) => R.kv("Wiper DC", fmtEng(R.netDC(R.pinNet("W")), "V", 2)) },
    capacitor: { readout: (c, R) => R.kv("DC voltage across", fmtEng(R.vAcross("1", "2"), "V", 1)) },
    electrolytic: {
      readout: (c, R) => {
        const v = R.vAcross("+", "-"), ir = +c.params.irip || 0, ri = R.r && R.r.tran ? capRipple(R.wave("+"), R.wave("-"), +c.params.c, R.r.tran.dt) : null;
        return R.kv("DC voltage across", fmtEng(v, "V", 1), v < -0.5 ? "bad" : "") + (v < -0.5 ? R.note("Reverse-biased electrolytic.", "warn") : "")
          + (ri !== null && ri > 1e-6 ? R.kv("Ripple current (rms)", fmtEng(ri, "A", 2) + (ir > 0 ? ` · ${Math.round(ri / ir * 100)}% of ${fmtEng(ir, "A")}` : ""), ir > 0 && ri > ir ? "bad" : ir > 0 && ri > 0.8 * ir ? "warn" : "") : "");
      }
    },
    capcan: {
      readout: (c, R) => {
        const m = CANCAPS[c.params.model]; if (!m) return R.note("No data.");
        return m.cs.map((cv, k) => {
          const pin = "+" + (k + 1), v = R.vAcross(pin, "-"), ri = R.r && R.r.tran ? capRipple(R.wave(pin), R.wave("-"), cv, R.r.tran.dt) : null;
          return R.kv(`Section ${k + 1} (${Math.round(cv * 1e6)} µF)`, fmtEng(v, "V", 1) + (ri !== null && ri > 1e-6 ? ` · ripple ${fmtEng(ri, "A", 2)} rms, ${Math.round(ri / m.iac[k] * 100)}%` : ""), (v !== null && (v > m.v || v < -0.5)) || (ri !== null && ri > m.iac[k]) ? "bad" : "");
        }).join("");
      }
    },
    switch: { info: () => "Double-click the switch on the sheet to flip it. Sections named like SF1.1 and SF1.2 are one switch and flip together." },
    spst: { info: c => (c.params.kind === "standby" ? "A standby switch: it opens the B+ so the heaters stay warm while the anodes get nothing. Most toggles are rated 250 V AC and far less on DC, and opening a loaded HT line draws an arc: put it in the power transformer's centre tap (AC, before the rectifier) or use a switch rated for the DC. Checks warns when it sits on more than 250 V DC. Double-click it on the sheet to flip it." : c.params.kind === "toggle" ? "Double-click the switch on the sheet to flip it." : "Double-click the button on the sheet to press it (it stays pressed until you double-click again). ") + " Sections named like SA1.1 and SA1.2 are one switch and move together (a DPST)." },
    rotary: { info: () => "Double-click the switch on the sheet to turn it to the next way. Sections named like SA1.1 and SA1.2 are the poles of one selector and turn together." },
    relay: {
      readout: (c, R) => {
        const d = R.r.dc.devices[c.id], q = d && d.main ? d.main.q : null, m = RELAYS[c.params.model] || RELAYS["G5LE-1"], v = +c.params.v || 12, k = relayCoil(m, v), vc = R.vAcross("A1", "A2");
        return R.kv("Contacts", q === null ? "—" : q > 0.99 ? "pulled in (COM to NO)" : q < 0.01 ? "at rest (COM to NC)" : `pulled in ${Math.round(q * 100)} % of the time`, q !== null && q > 0.01 && q < 0.99 ? "warn" : "")
          + R.kv("Coil voltage (DC)", fmtEng(vc, "V", 2), Math.abs(vc) > 1.3 * v ? "bad" : "") + R.kv("Coil current", fmtEng(vc / k.r, "A", 2))
          // AC on the coil (a DC relay fed from a winding, or a ripply supply): it lets go near each zero crossing
          + (() => {
            const va = R.vRms("A1", "A2"), ac = va !== null && isFinite(va) && va > 0.05 * v;
            return (ac ? R.kv("Coil voltage (AC rms)", fmtEng(va, "V", 2), va > Math.abs(vc) ? "warn" : "") : "")
              + (ac && va > Math.abs(vc) ? R.note(q !== null && q > 0.01 && q < 0.99 ? "AC on a DC coil: its current falls below must-release near each zero crossing for longer than the armature's release time, so the contacts chatter. Feed the coil from rectified, smoothed DC. Animate shows the contacts moving."
                : "AC on a DC coil: the armature holds through the zero crossings (its release time is longer than they last) but buzzes at twice the frequency. Feed the coil from rectified, smoothed DC.", "warn") : "");
          })();
      }
    },
    vactrol: {
      readout: (c, R) => {
        const d = R.r.dc.devices[c.id], i = R.pinCurrent("A"), m = d && d.main;
        let h = R.kv("LED current", fmtEng(i, "A", 2), i > 0.04 ? "bad" : "") + R.kv("Cell resistance", m ? fmtEng(m.r, "Ω", 3) : "—") + (m && R.r.dcAveraged ? R.note("Averages over the settled cycle.") : "");
        // an LFO or pulses on the LED (a tremolo, a compressor): the cell over the cycle, its swing from the run's trace
        const s = R.sig.on && (R.sig.dev() || {}).main, is = R.sig.pinCurrent("A"), tr = R.r.tran && R.r.tran.devices[c.id];
        if (s && m && (R.sig.differs(s.r, m.r) || R.sig.differs(is, i, 1e-5))) {
          h += R.kv("LED current with signal (avg)", fmtEng(is, "A", 2), is > 0.04 ? "bad" : "") + R.kv("Cell with signal (avg)", fmtEng(s.r, "Ω", 3));
          if (tr && tr.r) { let lo = Infinity, hi = 0; for (const v of tr.r) { if (v < lo) lo = v; if (v > hi) hi = v; } h += R.kv("Cell swing", `${fmtEng(lo, "Ω", 3)} to ${fmtEng(hi, "Ω", 3)}`); }
        }
        return h;
      }
    },
    pickup: { readout: (c, R) => R.kv("Signal at the pins", fmtEng((R.stats(R.wave("+")) || {}).rmsAC, "Vrms", 3)) },
    phono: { readout: (c, R) => R.kv("Signal at the pins", fmtEng((R.stats(R.wave("+")) || {}).rmsAC, "Vrms", 3)) },
    reverb: {
      readout: (c, R) => {
        const m = reverbModel(c.params), f = R.signalFreq() || 1000, z = Math.hypot(m.ri, 2 * Math.PI * f * m.li), v = R.vRms("IN", "IN-"), i = v === null ? null : v / z;
        let h = R.kv("Drive current (rms)", i === null ? "—" : `${fmtEng(i, "A", 3)} · ${Math.round(i / m.idrive * 100)} % of the rated ${fmtEng(m.idrive, "A")}`, i !== null && i > 1.25 * m.idrive ? "warn" : "");
        h += R.kv("Recovery signal (rms)", fmtEng(R.vRms("OUT", "OUT-"), "V", 3));
        const idc = R.pinCurrent("IN");
        if (idc !== null && Math.abs(idc) > 0.1 * m.idrive) h += R.note(`${fmtEng(Math.abs(idc), "A", 2)} DC flows in the input coil: it pre-saturates the core. Couple the drive through a capacitor or a transformer.`, "warn");
        return h;
      }
    },
    loadbox: {
      readout: (c, R) => {
        const z = +c.params.z || 8, v = R.vRms("+", "-"), sp = R.speakerPower(), p = sp ? sp.p : v === null ? null : v * v / z, pw = +c.params.pw || 100;
        let h = R.kv("Power into it", p === null ? "—" : `${fmtEng(p, "W", 3)} · ${Math.round(p / pw * 100)} % of ${pw} W`, p !== null && p > pw ? "bad" : "") + R.kv("Voltage", fmtEng(v, "Vrms", 3));
        if (c.params.att !== "off") h += R.kv("To the speaker", fmtEng(R.vRms("S+", "S-"), "Vrms", 3));
        return h;
      }
    },
    variac: {
      readout: (c, R) => R.kv("Output (rms)", fmtEng(R.vRms("O", "N"), "V", 3)) + R.kv("Mains in (rms)", fmtEng(R.vRms("L", "N"), "V", 3))
    },
    biasprobe: {
      readout: (c, R) => {
        const ik = R.vAcross("K", "G"), vak = R.vAcross("A", "K");
        let h = R.kv("Cathode current (1 mV = 1 mA)", fmtEng(ik, "A", 3)) + R.kv("Anode to cathode", fmtEng(vak, "V", 3));
        if (ik !== null && vak !== null) h += R.kv("Anode dissipation (about)", fmtEng(Math.abs(ik * vak), "W", 3));
        return h;
      }
    },
    inductor: {
      readout: (c, R) => {
        const v = R.vAcross("1", "2"), i = v === null ? null : v / Math.max(+c.params.dcr || 0, 1e-3), im = +c.params.imax || 0, vm = +c.params.vmax || 0;
        let h = R.kv("DC current", fmtEng(i, "A", 2) + (im > 0 && i !== null ? ` · ${Math.round(Math.abs(i) / im * 100)}% of ${fmtEng(im, "A")}` : ""), im > 0 && i !== null && Math.abs(i) > im ? "bad" : im > 0 && i !== null && Math.abs(i) > 0.9 * im ? "warn" : "") + R.kv("DC drop", fmtEng(v, "V", 2));
        if (im > 0 && i !== null) h += R.kv("Inductance at that current", fmtEng(chokeAt(+c.params.l, im, i), "H", 3));
        if (vm > 0) { const top = Math.max(Math.abs(R.netDC(R.pinNet("1")) || 0), Math.abs(R.netDC(R.pinNet("2")) || 0)); h += R.kv("Highest DC to ground", `${fmtEng(top, "V", 1)} · ${Math.round(top / vm * 100)}% of ${vm} V`, top > vm ? "bad" : ""); }
        return h;
      }
    },
    htx: {
      readout: (c, R) => {
        const h = heaterTx(c.params.model, c.params.tap, c.params.wiring), vs = R.vRms("S1", "S2"), vp = R.vRms("P1", "P2"), is = heaterTxCurrent(h, R.wave("P1"), R.wave("P2"), R.wave("S1"), R.wave("S2"));
        let t = R.kv("Primary (rms)", fmtEng(vp, "V", 3), vp !== null && vp > 1.1 * h.vp ? "bad" : "") + R.kv("Secondary (rms)", fmtEng(vs, "V", 3) + ` · rated ${h.vs} V`, vs !== null && vs > 1.08 * h.vs && is !== null && is > 0.5 * h.ia ? "warn" : "");
        if (is !== null) t += R.kv("Secondary current (rms)", `${fmtEng(is, "A", 3)} · ${Math.round(is / h.ia * 100)}% of ${h.ia} A`, is > h.ia ? "bad" : is > 0.9 * h.ia ? "warn" : "");
        if (vp !== null && vp > 1.1 * h.vp) t += R.note(`The primary is rated ${h.vp} V: ${fmtEng(vp, "V", 3)} overloads it (it saturates and burns).`, "warn");
        return t;
      }
    },
    sovtx: {
      readout: (c, R) => {
        const m = sovTx(c.params.model), vp = R.vRms("P1", "P2"), p1 = R.wave("P1"), p2 = R.wave("P2");
        let t = R.kv("Primary (rms)", fmtEng(vp, "V", 3) + " · rated 220 V", vp !== null && vp > 1.1 * m.vp ? "bad" : "");
        m.windings.forEach(w => {
          const a = w.pins[0], b = w.pins[w.pins.length - 1], v = R.vRms(a, b), vt = w.v[w.v.length - 1], i = sovTxCurrent(m, w, p1, p2, R.wave(a), R.wave(b));
          t += R.kv(`${a}-${b} (rms)`, `${fmtEng(v, "V", 3)} · rated ${vt} V` + (i !== null ? ` · ${fmtEng(i, "A", 2)}, ${Math.round(i / w.i * 100)}% of ${w.i} A` : ""), i !== null && i > w.i * 1.02 ? "bad" : i !== null && i > 0.9 * w.i ? "warn" : "");
        });
        if (vp !== null && vp > 1.1 * m.vp) t += R.note(`The primary is wired for 220 V: ${fmtEng(vp, "V", 3)} overloads it (it saturates and burns).`, "warn");
        return t;
      }
    },
    speaker: {
      panel: (c, R) => (c.params.model === "ts" ? speakerPlot(c) : null),
      readout: (c, R) => {
        const sp = R.speakerPower(), f = R.signalFreq();
        let h = sp ? R.kv("Output power", fmtEng(sp.p, "W", 2)) + R.kv("Voltage", fmtEng(sp.vrms, "Vrms", 2))
                   : R.kv("Output power", fmtEng(R.pAvg("+", "-", c.params.r), "W", 2));
        if (c.params.model === "ts" && f) { const [z, ph] = speakerZ(c.params, f); h += R.kv(`Impedance at ${fmtEng(f, "Hz")}`, `${fmtEng(z, "Ω", 3)} · ${ph >= 0 ? "+" : ""}${ph.toFixed(0)}°`); }
        return h;
      }
    },
    fuse: {
      readout: (c, R) => {
        const s = R.seriesPart(); if (!s) return R.note("No data.");
        const share = s.i / (+c.params.a || 1);
        return R.kv("Current (rms)", fmtEng(s.i, "A", 2) + ` · ${Math.round(share * 100)}%`, share > 1 ? "bad" : share > 0.75 ? "warn" : "") + R.kv("Drop (rms)", fmtEng(s.i * s.r, "V", 2));
      }
    },
    ntc: {
      readout: (c, R) => {
        const s = R.seriesPart(), m = NTCS[c.params.model]; if (!s || !m) return R.note("No data.");
        return R.kv("Current (rms)", fmtEng(s.i, "A", 2) + ` · ${Math.round(s.i / m.imax * 100)}%`, s.i > m.imax ? "bad" : "") + R.kv("Resistance, hot", fmtEng(s.r, "Ω", 2)) + R.kv("Dissipation", fmtEng(s.p, "W", 2))
          + (s.i < 0.1 * m.imax ? R.note(`Under a tenth of its ${m.imax} A it barely warms: it stays near ${fmtEng(m.r25, "Ω")} and wastes power. A smaller part suits this current.`, "warn") : "");
      }
    },
    mov: {
      readout: (c, R) => {
        const m = MOVS[c.params.model], v = R.vRms("1", "2"), w = R.wave("1"), x = R.wave("2");
        if (!m || v === null) return R.note("No data.");
        let pk = 0; if (w && x) for (let k = 0; k < w.length; k++) pk = Math.max(pk, Math.abs(w[k] - x[k]));
        return R.kv("Voltage across (rms)", fmtEng(v, "V", 1) + ` · ${Math.round(v / m.vrms * 100)}% of ${m.vrms} V`, v > m.vrms ? "bad" : "") + (pk ? R.kv("Peak", fmtEng(pk, "V", 1), pk > m.v1ma ? "bad" : "") : "");
      }
    },
    isrc: {
      readout: (c, R) => {
        const v = R.vAcross("+", "-");
        return R.kv("Voltage across (+ to -)", fmtEng(v, "V", 2), v !== null && v > 0 ? "warn" : "") + R.kv("Dissipation", fmtEng(v !== null ? -v * c.params.i : null, "W", 2))
          + (v !== null && v > 0 ? R.note("The + pin is above the - pin: the source drives current uphill and delivers power, which a transistor current source cannot.", "warn") : "");
      }
    },
    vcvs: {
      readout: (c, R) => {
        const d = (R.r.dc.devices[c.id] || {}).main;
        return R.kv("Control (C+ to C−)", fmtEng(R.vAcross("C+", "C-"), "V", 3)) + R.kv("Output (+ to −)", fmtEng(R.vAcross("+", "-"), "V", 3))
          + R.kv("Output current", fmtEng(d ? -d.i : null, "A", 3));
      }
    },
    vccs: {
      readout: (c, R) => {
        const d = (R.r.dc.devices[c.id] || {}).main;
        return R.kv("Control (C+ to C−)", fmtEng(R.vAcross("C+", "C-"), "V", 3)) + R.kv("Output current (out of +)", fmtEng(d ? d.i : null, "A", 3))
          + R.kv("Voltage across (+ to −)", fmtEng(R.vAcross("+", "-"), "V", 3));
      }
    },
    timer555: {
      readout: (c, R) => {
        const dev = R.r.dc.devices[c.id], d = dev && dev.main;
        if (!d) return R.note("No data.");
        let h = R.kv("Supply (VCC–GND)", fmtEng(d.vcc, "V", 2), d.vcc > 16 ? "bad" : d.vcc < 4.5 ? "warn" : "");
        // frequency and duty cycle from the output's edges over the captured window (a mid-level crossing)
        const tr = R.r.tran, w = tr && tr.nodes[R.pinNet("3")];
        let f = null, duty = null;
        if (w && w.length > 2) {
          let lo = Infinity, hi = -Infinity; for (const v of w) { if (v < lo) lo = v; if (v > hi) hi = v; }
          const mid = (lo + hi) / 2, at = i => i + (mid - w[i]) / (w[i + 1] - w[i]), up = [], dn = [];
          if (hi - lo > 0.5) for (let i = 0; i + 1 < w.length; i++) { if (w[i] < mid && w[i + 1] >= mid) up.push(at(i)); else if (w[i] >= mid && w[i + 1] < mid) dn.push(at(i)); }
          // the last cycles (the first may still be the start)
          if (up.length >= 2) {
            const k = up.length >= 3 ? 1 : 0, T = (up[up.length - 1] - up[k]) / (up.length - 1 - k), u0 = up[up.length - 2], d0 = dn.find(x => x > u0);
            f = 1 / (T * tr.dt); if (d0 !== undefined && d0 < up[up.length - 1]) duty = (d0 - u0) / (up[up.length - 1] - u0);
          }
        }
        if (f) h += R.kv("Output frequency", fmtEng(f, "Hz", 3)) + (duty !== null ? R.kv("Duty cycle (high)", (duty * 100).toFixed(1) + " %") : "");
        else {
          // at rest (a one-shot waiting, a latch): the output's state and load
          h += R.kv("Output", `${d.q ? "high" : "low"} · ${fmtEng(d.vout, "V", 2)}`);
          h += R.kv("Output current", fmtEng(d.iout, "A", 2), Math.abs(d.iout) > 0.2 ? "bad" : Math.abs(d.iout) > 0.1 ? "warn" : "");
          h += R.kv("Dissipation", `${fmtEng(d.pd, "W", 2)} · ${Math.round(d.pd / 0.6 * 100)}% of 0.6 W`, d.pd > 0.6 ? "bad" : d.pd > 0.4 ? "warn" : "");
        }
        if (!f) h += R.note("No full cycle in the simulation window (or a one-shot at rest): the oscilloscope's power-on run shows slower timing.");
        return h;
      }
    },
    rail: {
      readout: (c, R) => {
        // the net's one source may be another rail of the same name
        const dev = R.railDevice(), i = dev && dev.main ? -dev.main.i : null, v = R.netDC(R.pinNet("1"));
        return R.kv("Rail voltage", fmtEng(v, "V", 3)) + R.kv("Current supplied", fmtEng(i, "A", 2)) + R.kv("Power", fmtEng(i !== null && v !== null ? i * v : null, "W", 2));
      }
    },
    vdc: {
      readout: (c, R) => {
        const dev = R.r.dc.devices[c.id], i = dev && dev.main ? -dev.main.i : null;
        return R.kv("Current supplied", fmtEng(i, "A", 2)) + R.kv("Power", fmtEng(i !== null ? i * c.params.v : null, "W", 2));
      }
    },
    scope: {
      // this scope's channels in the instrument windows
      panel: c => {
        const open = document.createElement("div"); open.className = "insp-open";
        open.innerHTML = `<div class="insp-sub">Open in</div><div class="insp-actions">${[["oscilloscope.html", "Oscilloscope", "Full oscilloscope: cursors, X-Y, power-on run"], ["spectrum_analyzer.html", "Spectrum", "Spectrum analyzer: harmonics and THD"], ["bode.html", "Bode", "Bode plotter: gain and phase against frequency"]].map(([f, t, tip]) => `<button class="btn link" data-win="${f}" title="${tip}">${t} ↗</button>`).join("")}</div>`;
        open.querySelectorAll("[data-win]").forEach(b => b.addEventListener("click", () => ToolWindows.open(b.dataset.win, { scope: c.id })));
        return open;
      },
      readout: (c, R) => {
        const ch = R.scopeChannels();
        if (!ch) return R.note("No transient data (add a signal generator).");
        return [["CH1", ch.ch1], ["CH2", ch.ch2]].map(([n, a]) => {
          if (!a) return R.kv(n, "not connected");
          const s = R.stats(a); return R.kv(n, `${fmtEng(s.pp, "Vpp", 2)} · avg ${fmtEng(s.mean, "V", 2)}`);
        }).join("");
      }
    }
  };
  // transistors: the four kinds share one readout
  const semiReadout = (c, R) => {
    const dev = R.r.dc.devices[c.id], d = dev && dev.main, m = semiTable(c.type)[c.params.model], kv = R.kv;
    if (!d || !m) return R.note("No data.");
    const bip = !isFet(c.type), jf = c.type === "njf" || c.type === "pjf", vMain = bip ? d.vce : d.vds, iMain = bip ? d.ic : d.id;
    let h = kv(bip ? "Vce" : "Vds", fmtEng(vMain, "V", 2), Math.abs(vMain) > m.v ? "bad" : Math.abs(vMain) > 0.8 * m.v ? "warn" : "");
    h += kv(bip ? "Vbe" : "Vgs", fmtEng(bip ? d.vbe : d.vgs, "V", 3));
    h += kv(bip ? "Ic" : "Id", fmtEng(iMain, "A", 2), Math.abs(iMain) > m.i ? "bad" : "");
    if (bip) h += kv("Ib", fmtEng(d.ib, "A", 2)) + kv("hFE (Ic/Ib)", Math.abs(d.ib) > 1e-12 ? (d.ic / d.ib).toFixed(0) : "—");
    // germanium: the leakage at the part's temperature, and how much of Ic it makes up ((hFE + 1)·ICBO)
    if (bip && m.ge) { const a = bjtAt(m, c.params.temp), iceo = (a.bf + 1) * a.icbo; h += kv(`Leakage at ${+a.t.toFixed(1)} °C`, `ICBO ${fmtEng(a.icbo, "A", 2)} · ×hFE ≈ ${fmtEng(iceo, "A", 2)}`, Math.abs(d.ic) > 0 && iceo > 0.5 * Math.abs(d.ic) ? "warn" : ""); }
    h += kv("Dissipation", `${fmtEng(d.pd, "W", 2)} · ${Math.round(d.pd / m.p * 100)}% of ${m.p} W`, d.pd > m.p ? "bad" : d.pd > 0.6 * m.p ? "warn" : "");
    h += sigPowerRow(c, R, d.pd, m.p);
    if (bip && d.vce < 0.3 && d.ic > 1e-6) h += R.note("Saturated (Vce below 0.3 V).", "warn");
    if (jf) { const idss = m.beta * m.vto * m.vto; h += kv("Id / IDSS", `${Math.round(Math.abs(iMain) / idss * 100)}% of ${fmtEng(idss, "A", 2)}`); if (d.vgs > 0.4) h += R.note("The gate is forward-biased: it conducts and draws current.", "warn"); }
    if (!bip && Math.abs(iMain) < 1e-6) h += R.note(jf ? "Off: Vgs beyond the pinch-off." : "Off: Vgs below the threshold.");
    // self-heating: the junction's temperature from its own dissipation, its heatsink's, and with the signal on
    const th = bip && R.r.thermal && R.r.thermal[c.id];
    if (th) {
      const tjmax = m.ge ? 90 : 150, lvl = t => (t > tjmax ? "bad" : t > tjmax - 25 ? "warn" : "");
      const idle = th.tjIdle !== undefined ? th.tjIdle : th.tj;
      h += kv("Junction (idle)", `${idle.toFixed(1)} °C`, lvl(idle));
      if (Math.abs(th.tjAvg - idle) > 0.5) h += kv("Junction (signal)", `${th.tjAvg.toFixed(1)} °C at ${fmtEng(th.pAvg, "W", 2)} average`, lvl(th.tjAvg));
      if (th.sink) {
        h += kv("Heatsink", `${th.sink.slice(2)}${HEATSINKS[c.params.hsm] ? ` (${HEATSINKS[c.params.hsm].maker} ${c.params.hsm})` : ""}: ${th.ts.toFixed(1)} °C`);
        // what it takes to stay 25 °C under Tj max at this dissipation
        const need = heatsinkNeeded(Math.max(th.pAvg || 0, th.p || 0), bjtThermal(m).rjc, isFinite(c.params.temp) ? +c.params.temp : 25, tjmax - 25);
        if (need < hsRsa(c.params)) h += R.note(need > 0 ? `For Tj ≤ ${tjmax - 25} °C this needs a heatsink of ${need.toFixed(1)} °C/W or less (it has ${hsRsa(c.params)}).` : `Too much heat for any heatsink: the junction alone runs past ${tjmax - 25} °C.`, need > 0 ? "warn" : "bad");
      }
    } else if (m.p > 2) {
      // how big a heatsink this dissipation needs (Cooling → On heatsink n works it out in the simulation)
      const need = heatsinkNeeded(d.pd, bjtThermal(m).rjc, 25, 125);
      h += R.note(d.pd > 0.5 && need < 60 ? `At ${fmtEng(d.pd, "W", 2)}: a heatsink of ${need > 0 ? need.toFixed(1) + " °C/W or less" : "— too much heat for any"} keeps the junction under 125 °C${bip ? "; set Cooling → On heatsink to simulate it" : ""}.` : `Rated ${m.p} W with the case at 25 °C: needs a heatsink well before that.`);
    }
    return h;
  };
  ["npn", "pnp", "nmos", "pmos", "njf", "pjf"].forEach(t => { UI[t] = { readout: semiReadout }; });
  // a part's dissipation averaged over the signal's cycle, as a row when the signal moves it (a
  // class-B output transistor idles cool and heats with the signal); pmax: its rating, for the colour
  function sigPowerRow(c, R, pd, pmax, id) {
    if (!R.sig || !R.sig.on) return "";
    const s = (R.sig.dev(id) || {}).main, p = s && s.pd;
    if (p === undefined || p === null || !R.sig.differs(p, pd, 1e-3)) return "";
    return R.kv("Dissipation with signal (avg)", fmtEng(p, "W", 2) + (pmax ? ` · ${Math.round(p / pmax * 100)}% of ${pmax} W` : ""), pmax && p > pmax ? "bad" : pmax && p > 0.6 * pmax ? "warn" : "");
  }
  // a SPICE part that is a lone NPN or PNP model: its operating point, and its junction's temperature
  // when it heats itself (nothing for other SPICE parts)
  const spiceReadout = (c, R) => {
    if (spiceBjt(c) !== "lone") return "";
    const id = c.id + "#q1", d = (R.r.dc.devices[id] || {}).main, kv = R.kv;
    if (!d) return "";
    let h = kv("Vce", fmtEng(d.vce, "V", 2)) + kv("Vbe", fmtEng(d.vbe, "V", 3)) + kv("Ic", fmtEng(d.ic, "A", 2)) + kv("Ib", fmtEng(d.ib, "A", 2));
    const p = c.params, ptot = c.params.thermal && +p.ptot > 0 ? +p.ptot : 0;
    h += kv("Dissipation", fmtEng(d.pd, "W", 2) + (ptot ? ` · ${Math.round(d.pd / ptot * 100)}% of ${ptot} W` : ""), ptot && d.pd > ptot ? "bad" : "");
    const th = R.r.thermal && R.r.thermal[id];
    if (th) {
      const idle = th.tjIdle !== undefined ? th.tjIdle : th.tj, lvl = t => (t > 150 ? "bad" : t > 125 ? "warn" : "");
      h += kv("Junction (idle)", `${idle.toFixed(1)} °C`, lvl(idle));
      if (Math.abs(th.tjAvg - idle) > 0.5) h += kv("Junction (signal)", `${th.tjAvg.toFixed(1)} °C at ${fmtEng(th.pAvg, "W", 2)} average`, lvl(th.tjAvg));
      if (th.sink) h += kv("Heatsink", `${th.sink.slice(2)}: ${th.ts.toFixed(1)} °C`);
    }
    return h;
  };
  UI.spice = { readout: spiceReadout }; UI.part = { readout: spiceReadout };
  // op-amps: the output and how close it runs to its limits, the input difference, the package's heat
  UI.opamp = {
    readout: (c, R) => {
      const dev = R.r.dc.devices[c.id], d = dev && dev.main, m = (c.type === "chipamp" ? CHIPAMPS : OPAMPS)[c.params.model], kv = R.kv;
      if (!d || !m) return R.note("No data.");
      // the clip trace: how far past its output limit the amplifier is driven at each sample
      const w = R.wave("OUT"), tr = R.r.tran && R.r.tran.devices[c.id], clipped = tr ? tr.i.some(v => Math.abs(v) > 0.05) : Math.abs(d.clip) > 0.05, stuck = Math.abs(d.clip) > 0.05;
      let h = kv("Supply (V+ − V−)", fmtEng(d.vs, "V", 2), d.vs > m.vmax ? "bad" : d.vs < 2 ? "warn" : "");
      h += kv("Output (DC)", fmtEng(d.vout, "V", 2), stuck ? "warn" : "") + kv("Output current", fmtEng(d.iout, "A", 2), Math.abs(d.iout) > 0.8 * (d.iout > 0 ? m.isc : m.isk) ? "warn" : "");
      h += kv("IN+ − IN−", fmtEng(d.vd, "V", 2));
      if (w) { const s = R.stats(w); h += kv("Output swing", `${fmtEng(s.pp, "Vpp", 2)} · ${fmtEng(s.min, "V", 2)} to ${fmtEng(s.max, "V", 2)}`, clipped ? "warn" : ""); }
      if (clipped && !stuck) h += R.note(`The output reaches its limit (${m.dhi} V below V+, ${m.dlo} V above V−, less the drop across its ${m.ro} Ω output resistance): it clips.`, "warn");
      h += kv("Dissipation", fmtEng(d.pd, "W", 2) + (m.pmax ? ` · ${m.pmax} W max` : ""), m.pmax && d.pd > m.pmax ? "bad" : "");
      h += sigPowerRow(c, R, d.pd, m.pmax);
      if (stuck) h += R.note("The output sits at its limit: no negative feedback, or the inputs are outside what the circuit can follow.", "warn");
      if (d.vs < 2) h += R.note("No supply: wire V+ and V− to the rails.", "warn");
      return h;
    }
  };
  UI.chipamp = UI.opamp;
  // class-D ICs: PVCC against its range and undervoltage limit, each half bridge's duty cycle and current, the channel's heat
  UI.classd = {
    readout: (c, R) => {
      const m = classdOf(c), dp = (R.r.dc.devices[c.id] || {}).main, dn = (R.r.dc.devices[c.id + "#n"] || {}).main, kv = R.kv;
      if (!dp || !dn) return R.note("No data.");
      let h = kv("PVCC", fmtEng(dp.vs, "V", 3), dp.vs > m.vmax ? "bad" : dp.vs < m.vmin ? "warn" : "");
      if (m.vdd) { const v = R.vAcross("VDD", "GND"); if (v !== null) h += kv("VDD", fmtEng(v, "V", 3), v < m.uvdd ? "warn" : ""); }
      h += kv("State", dp.on ? `on · ${classdFsw(c) / 1e3} kHz · ${classdGain(c)} dB` : "off (undervoltage)", dp.on ? "" : "warn");
      h += kv("Duty cycle OUT+ · OUT−", `${(dp.d * 100).toFixed(1)} % · ${(dn.d * 100).toFixed(1)} %`);
      h += kv("Output current (DC)", fmtEng(dp.iout, "A", 2), Math.abs(dp.iout) > 0.8 * m.ilim ? "warn" : "");
      const wp = R.wave("OUT+"), wn = R.wave("OUT-");
      if (wp && wn) { const d = wp.map((v, i) => v - wn[i]), st = R.stats(d), lim = (m.dmax - m.dmin) * dp.vs; h += kv("Output swing (BTL, before the filter)", fmtEng(st.pp, "Vpp", 2), st.pp > 0.97 * 2 * lim ? "warn" : ""); }
      const pd = dp.pd + dn.pd, s = R.sig && R.sig.on ? [(R.sig.dev(c.id) || {}).main, (R.sig.dev(c.id + "#n") || {}).main] : [];
      h += kv("Dissipation (this channel)", fmtEng(pd, "W", 2) + ` · ${m.pdmax} W max`, pd > m.pdmax ? "bad" : "");
      if (s[0] && s[1] && R.sig.differs(s[0].pd + s[1].pd, pd, 1e-3)) { const p = s[0].pd + s[1].pd; h += kv("Dissipation with signal (avg)", fmtEng(p, "W", 2), p > m.pdmax ? "bad" : p > 0.6 * m.pdmax ? "warn" : ""); }
      if (!dp.on) h += R.note(`Off: PVCC must be over ${m.uvlo} V${m.uvdd ? ` and VDD over ${m.uvdd} V` : ""}.`, "warn");
      return h;
    }
  };
  // regulators: input, output and the headroom between them; the chip's heat
  UI.reg = {
    readout: (c, R) => {
      const dev = R.r.dc.devices[c.id], d = dev && dev.main, m = REGS[c.params.model], kv = R.kv;
      if (!d || !m) return R.note("No data.");
      const drop = d.vio < m.vdo + 0.5, hot = d.pd > (m.pkg === "TO-92" ? 0.6 : 2);
      let h = kv(m.adj ? "Output (OUT − ADJ)" : "Output (OUT − GND)", fmtEng(d.vout * m.pol, "V", 3));
      h += kv("Headroom (IN − OUT)", fmtEng(d.vio, "V", 2), d.vio > m.vmax ? "bad" : drop ? "warn" : "");
      h += kv("Output current", fmtEng(d.iout, "A", 2), d.iout > 0.9 * m.ilim ? "warn" : "");
      h += kv("Dissipation", fmtEng(d.pd, "W", 2), d.pd > m.p ? "bad" : hot ? "warn" : "");
      h += sigPowerRow(c, R, d.pd, m.p);
      if (drop) h += R.note(`In dropout: the input is too close to the output to regulate (it needs about ${(m.vdo + 0.5).toFixed(1)} V or more; ripple troughs count).`, "warn");
      if (m.adj && d.iout < m.iq) h += R.note(`Below the minimum load (${fmtEng(m.iq, "A")}): the output rises. Lower R1 or add a load.`, "warn");
      if (hot) h += R.note(m.pkg === "TO-92" ? "A TO-92 manages about 0.6 W in still air." : "Above about 2 W a TO-220 needs a heatsink.", hot && d.pd > m.p ? "bad" : "");
      return h;
    }
  };
  UI.gasreg = {
    readout: (c, R) => {
      const d0 = (R.r.dc.devices[c.id] || {}).main, m = GASREGS[c.params.model];
      if (!d0 || !m) return R.note("No data.");
      // with a signal (or pulses) on it, as it is over the cycle: lit part of the time
      const d = (R.sig.on && (R.sig.dev() || {}).main) || d0, part = d.q > 0.005 && d.q < 0.995;
      let h = R.kv("State", part ? `lit ${Math.round(d.q * 100)} % of the time` : d.q > 0.5 ? "lit (regulating)" : "dark", d.q > 0.995 ? "" : "warn") + R.kv("Voltage (A − K)", fmtEng(d.vd, "V", 3));
      h += R.kv("Current", fmtEng(d.i, "A", 2) + ` · range ${m.imin * 1000}–${m.imax * 1000} mA`, d.q && (d.i > m.imax ? "bad" : d.i < m.imin ? "warn" : ""));
      if (part) h += R.note(`It strikes and goes out within the cycle: it only regulates while lit. Animate shows it flicker.`, "warn");
      else if (!(d.q > 0.5)) h += R.note(`Dark: it strikes at ${m.vs} V and goes out below ${m.iext * 1000} mA.`, "warn");
      return h;
    }
  };
  UI.neon = {
    readout: (c, R) => {
      const a = (R.r.dc.devices[c.id] || {}).main, b = (R.r.dc.devices[c.id + "#rev"] || {}).main, m = NEONS[c.params.model] || NEONS["NE-2"];
      if (!a || !b) return R.note("No data.");
      const lit = a.q > 0 || b.q > 0, i = R.pinCurrent("A");
      if (R.r.dcAveraged) return R.kv("Voltage (rms)", fmtEng(R.vRms("A", "K"), "V", 3)) + R.note(lit ? "Lit over the settled cycle (on AC on both half-cycles): Animate shows it." : `Dark: it strikes at about ${m.vs} V.`, lit ? "" : "warn");
      // a signal (or pulses) on it: lit while the peaks pass its striking voltage, either way round
      const sa = R.sig.on && (R.sig.dev() || {}).main, sb = R.sig.on && (R.sig.dev(c.id + "#rev") || {}).main;
      if (sa && sb && sa.q + sb.q > 0.005 && R.sig.differs(sa.q + sb.q, (a.q || 0) + (b.q || 0), 0.005)) {
        const q = Math.min(1, sa.q + sb.q), ia = Math.abs(sa.i || 0) + Math.abs(sb.i || 0);
        return R.kv("State", q > 0.995 ? "lit" : `lit ${Math.round(q * 100)} % of the time`, q > 0.995 ? "" : "warn") + R.kv("Voltage (rms)", fmtEng(R.vRms("A", "K"), "V", 3))
          + R.kv("Current (avg)", fmtEng(ia, "A", 2) + ` · design ${fmtEng(m.i, "A")}`, ia > 2 * m.i ? "bad" : "")
          + R.note(`With the signal on it strikes on the peaks (above about ${m.vs} V) and goes out between them: it flickers (Animate shows it). At rest, with no signal, it is ${lit ? "lit" : "dark"}.`);
      }
      let h = R.kv("State", lit ? "lit" : "dark", lit ? "" : "warn") + R.kv("Voltage", fmtEng(R.vAcross("A", "K"), "V", 3));
      h += R.kv("Current", fmtEng(Math.abs(i), "A", 2) + ` · design ${fmtEng(m.i, "A")}`, Math.abs(i) > 2 * m.i ? "bad" : "");
      if (!lit) h += R.note(`Dark: it strikes at about ${m.vs} V.`, "warn");
      return h;
    }
  };
  UI.hgrect = {
    readout: (c, R) => {
      const m = HGRECTS[c.params.model] || HGRECTS["83"], ik = R.pinCurrent("K");
      if (ik === null) return R.note("No data.");
      return R.kv("DC out", fmtEng(Math.abs(ik), "A", 3) + ` · rating ${fmtEng(m.idc, "A")}`, Math.abs(ik) > m.idc ? "bad" : "") + R.kv("Arc drop", "about 15 V") + R.note(`Heat the ${m.vf} V filament 30 s before the anodes get their voltage.`);
    }
  };
  UI.lamp = {
    readout: (c, R) => {
      const m = LAMPS[c.params.model] || LAMPS["47"], e = R.r.ntc && R.r.ntc[c.id];
      if (!e) return R.note("No data.");
      const v = e.i * e.r;
      return R.kv("Voltage (rms)", fmtEng(v, "V", 3), v > 1.1 * m.v ? "bad" : "") + R.kv("Current (rms)", fmtEng(e.i, "A", 3)) + R.kv("Filament", `${fmtEng(e.r, "Ω", 3)} (cold ${fmtEng(lampLaw(m).r25, "Ω", 2)})`) + R.kv("Light", `${Math.round(100 * Math.min(1.3, lampGlow(m, v)))} % of rated`);
    }
  };
  UI.battery = {
    readout: (c, R) => {
      // the drain with the signal on (a class-B stage draws more with it): the runtime from that
      const m = BATTERIES[c.params.model] || BATTERIES.PP3, b = batteryState(m, c.params.charge), v = R.vAcross("+", "-"), i = R.sig.pinCurrent("-"), i0 = R.pinCurrent("-");
      if (v === null || i === null) return R.note("No data.");
      const load = Math.max(0, i);
      return R.kv("Terminal voltage", fmtEng(v, "V", 3) + ` (${b.emf.toFixed(2)} V open)`) + R.kv("Load current", fmtEng(load, "A", 3)) +
        (load > 1e-6 ? R.kv("Runs for about", (() => { const h = b.mah / 1000 / load; return h >= 48 ? `${Math.round(h / 24)} days` : h >= 1 ? `${h.toFixed(1)} h` : `${Math.round(h * 60)} min`; })()) : "") +
        (R.sig.on && R.sig.differs(i, i0, 1e-5) ? R.note(`The load current is the average with the signal on (${fmtEng(Math.max(0, i0 || 0), "A", 3)} at rest).`) : "") +
        R.note("The runtime is a light-load estimate from the charge left; heavy loads get less from a cell.");
    }
  };
  UI.meter = {
    readout: (c, R) => {
      const m = meterModel(c.params);
      if (m.kind === "vu") {
        const v = R.vRms("+", "-");
        if (v === null) return R.note("No data.");
        const vu = 20 * Math.log10(Math.max(v, 1e-9) / (m.vref / Math.pow(10, 3 / 20)));
        return R.kv("Reading", `${vu >= 0 ? "+" : ""}${vu.toFixed(1)} VU`, vu > 3 ? "bad" : "") + R.kv("Line (rms)", fmtEng(v, "V", 3));
      }
      // a moving coil reads the average current: with a signal on, over its cycle (a rectifier meter)
      const i0 = R.pinCurrent("+"), i = R.sig.pinCurrent("+");
      if (i === null) return R.note("No data.");
      const x = i / m.ifs, fmtR = v => (m.kind === "v" ? fmtEng(v / m.ifs * m.fs, "V", 3) : fmtEng(v, "A", 3));
      return R.kv("Reading", `${fmtR(i)} · ${Math.round(x * 100)} % of full scale`, x > 1.05 || x < -0.03 ? "bad" : "")
        + (R.sig.on && R.sig.differs(i, i0, 0.005 * m.ifs) ? R.note(`The average over the signal's cycle, as the needle settles to it (with no signal it reads ${fmtR(i0 || 0)}).`) : "");
    }
  };
  UI.nixie = {
    readout: (c, R) => {
      const m = NIXIES[c.params.model] || NIXIES["IN-14"], cur = Array.from({ length: 10 }, (_, k) => -(R.sig.pinCurrent("K" + k) || 0));
      let k = 0; cur.forEach((v, j) => { if (v > cur[k]) k = j; });
      return cur[k] > m.iext ? R.kv("Lit digit", String(k)) + R.kv("Current", fmtEng(cur[k], "A", 2) + ` · about ${fmtEng(m.i, "A")} wanted`, cur[k] > 2 * m.i ? "bad" : "") : R.note(`Dark: pull a cathode down and give the anode ${m.vs} V or more to strike.`, "warn");
    }
  };
  UI.vfd = {
    // what it shows: each digit's lit segments (as the sheet's settled view), and the filament
    readout: (c, R) => {
      const m = VFDS[c.params.model] || VFDS["IV-11"], vf = R.vAcross("F1", "F2");
      const v = {}; vfdGeom(m).pins.forEach(p => { if (p.id[0] !== "F") { const a = R.vAcross(p.id, "F1"), b = R.vAcross(p.id, "F2"); if (a !== null && b !== null) v[p.id] = (a + b) / 2; } });
      const lit = vfdLit(m, v), names = k => vfdSegs(m, k).map(s => (s === "p" ? "point" : s === "s1" ? "bar" : s === "s2" ? "minus" : s === "s3" ? "point" : s));
      const rows = lit.map((r, k) => { const on = names(k).filter((_, i) => r[i] > 0.3); return on.length ? `${m.svc && k === m.digits ? "service" : "digit " + (k + 1)}: ${on.join(" ")}` : null; }).filter(Boolean);
      return R.kv("Filament", vf === null ? "—" : fmtEng(Math.abs(vf), "V", 3), vf !== null && Math.abs(vf) > 1.1 * m.vf ? "bad" : "") +
        (rows.length ? R.kv("Lit", rows.join("; ")) : R.note(`Dark: put a grid and the segments you want at about ${m.va} V over the filament.`, "warn"));
    }
  };
  UI.eye = {
    readout: (c, R) => {
      // with a signal on (a rectified audio level on its grid): the averages over the cycle, as the eye follows them
      const V = R.sig.on ? R.sig.vAcross : R.vAcross, m = EYES[c.params.model] || EYES["6E5"], vt = V("T", "K"), vp = V("P", "K"), vg = V("G", "K");
      if (vt === null || vp === null) return R.note("No data.");
      const e = eyeShadow(m, vt, vp, m.sec2 ? V("P2", "K") : undefined), moved = R.sig.on && R.sig.differs(vp, R.vAcross("P", "K"), 0.5);
      return R.kv("Target", fmtEng(vt, "V", 3), vt > 1.1 * m.vt ? "bad" : "") + R.kv("Triode plate", fmtEng(vp, "V", 3)) + R.kv("Grid", fmtEng(vg, "V", 3)) +
        R.kv("Shadow", `${eyeShadowText(m, e.shadow, e.shadow2)}${m.shade ? "" : e.shadow > 0.98 ? " (fully open)" : e.shadow < 0.02 ? " (closed)" : ""}`) + (R.r.dcAveraged || moved ? R.note("Averages over the settled cycle: Animate shows it moving.") : "");
    }
  };
  UI.tl431 = {
    readout: (c, R) => {
      const dev = R.r.dc.devices[c.id], d = dev && dev.main, m = SHUNTS[c.params.model], kv = R.kv;
      if (!d || !m) return R.note("No data.");
      let h = kv("Cathode (K − A)", fmtEng(d.vka, "V", 3), d.vka > m.v ? "bad" : "") + (m.fixed ? "" : kv("REF − A", fmtEng(d.vref, "V", 4)));
      h += kv("Cathode current", fmtEng(d.ik, "A", 2), m.fixed ? (d.ik > m.iop ? "bad" : d.ik < m.izmin ? "warn" : "") : d.ik > m.imax * 0.66 ? "warn" : "");
      if (m.fixed) { h += kv("Dissipation", fmtEng(d.pd, "W", 2), d.pd > m.p ? "bad" : ""); if (d.ik < m.izmin) h += R.note(`Less than ${fmtEng(m.izmin, "A")} in it: below the current it needs to hold ${m.fixed} V.`, "warn"); return h; }
      h += kv("Dissipation", fmtEng(d.pd, "W", 2), d.pd > m.p ? "bad" : d.pd > 0.6 * m.p ? "warn" : "");
      h += sigPowerRow(c, R, d.pd, m.p);
      if (d.ik < 1e-3 && d.vref > m.vref - 0.05) h += R.note("Less than 1 mA in the cathode: below the current it needs to regulate.", "warn");
      return h;
    }
  };
  // the power all of a part's elements take in, from an element-state lookup (dev(id) → { main, … }):
  // a zener's diodes, its dynamic resistance and its breakdown source together
  function partPower(c, dev) {
    const r = dev(c.id); if (!r) return null;
    let p = 0; const add = d => { Object.values(d || {}).forEach(s => { if (s && typeof s.pd === "number") p += s.pd; }); };
    add(r); ["#zz", "#bd", "#bv"].forEach(k => add(dev(c.id + k)));
    return p;
  }
  // diodes: voltage and current; a zener's dissipation, an LED's maximum current
  const diodeReadout = (c, R) => {
    const v = R.vAcross("A", "K"), i = R.pinCurrent("A"), is = R.sig.pinCurrent("A"), moved = R.sig.on && R.sig.differs(is, i, 1e-6);
    let h = R.kv("Voltage (A–K)", fmtEng(v, "V", 3)) + R.kv("Current (A→K)", fmtEng(i, "A", 2));
    // with the signal on: its average current (a clipper, a rectifier, an LED blinking on pulses)
    if (moved) h += R.kv("Current with signal (avg)", fmtEng(is, "A", 2));
    if (c.type === "zener") {
      const z = ZENERS[c.params.model], p = Math.abs(v * i);
      if (z) h += R.kv("Dissipation", `${fmtEng(p, "W", 2)} · ${Math.round(p / z.p * 100)}% of ${z.p} W`, p > z.p ? "bad" : p > 0.6 * z.p ? "warn" : "");
      const ps = R.sig.on ? partPower(c, R.sig.dev) : null;
      if (z && ps !== null && R.sig.differs(ps, p, 1e-3)) h += R.kv("Dissipation with signal (avg)", `${fmtEng(ps, "W", 2)} · ${Math.round(ps / z.p * 100)}% of ${z.p} W`, ps > z.p ? "bad" : ps > 0.6 * z.p ? "warn" : "");
    }
    if (c.type === "led") { const l = LEDS[c.params.color], im = Math.max(i || 0, moved ? is : 0); if (l && im > l.i) h += R.note(`Above the ${l.i * 1000} mA maximum.`, "warn"); }
    return h;
  };
  ["diode", "zener", "led"].forEach(t => { UI[t] = { readout: diodeReadout }; });
  // a bridge: its DC output, the current it delivers, the peak reverse voltage on its diodes
  UI.bridge = {
    readout: (c, R) => {
      const b = BRIDGES[c.params.model], v = R.vAcross("+", "-"), i = R.pinCurrent("+"), wp = R.wave("+"), wm = R.wave("-");
      let piv = v; if (wp && wm) { piv = 0; for (let k = 0; k < wp.length; k++) piv = Math.max(piv, wp[k] - wm[k]); }
      let h = R.kv("Output (+ to −)", fmtEng(v, "V", 3)) + R.kv("Output current", fmtEng(i === null ? null : -i, "A", 2), b && i !== null && -i > b.i ? "bad" : "");
      if (piv !== null && b) h += R.kv("Peak reverse voltage", `${fmtEng(piv, "V", 3)} · ${Math.round(piv / b.v * 100)}% of ${b.v} V`, piv > b.v ? "bad" : piv > 0.8 * b.v ? "warn" : "");
      return h;
    }
  };
  // output transformers: the secondary's voltage; a catalog part's primary current against its rating
  const otReadout = (c, R) => {
    let h = "";
    if (c.type === "opt_cat") {
      const i = R.otDcCurrent(), m = OUTPUT_TX[c.params.model];
      if (i !== null && m) h += R.kv("Primary DC current", `${fmtEng(i, "A", 2)} · ${Math.round(i * 1000 / m.ma * 100)}% of ${m.ma} mA`, i * 1000 > m.ma ? "bad" : i * 1000 > 0.9 * m.ma ? "warn" : "");
    }
    if (c.type === "opt_se" && +c.params.idc > 0) {
      const i = R.otDcCurrent(), ma = +c.params.idc * 1000;
      if (i !== null) h += R.kv("Primary DC current", `${fmtEng(i, "A", 2)} · ${Math.round(i * 1000 / ma * 100)}% of ${fmtEng(+c.params.idc, "A")}`, i * 1000 > ma ? "bad" : i * 1000 > 0.9 * ma ? "warn" : "");
    }
    // the core's flux at its peak over the window, against the knee (sim-engine.js coreFlux)
    const tr = R.r.tran && R.r.tran.devices[c.id];
    if (tr) {
      let pk = 0; for (let k = 0; k < tr.i.length; k++) pk = Math.max(pk, Math.abs(tr.i[k]));
      h += R.kv("Core flux, peak", `${Math.round(pk * 100)}% of saturation`, pk > 0.95 ? "bad" : pk > 0.8 ? "warn" : "");
      if (pk > 0.95) h += R.note("The core saturates: the bass distorts and the primary current peaks. Less power at this frequency, less DC (or DC in balance), or a bigger transformer.", "warn");
    }
    return h + R.kv("Secondary", fmtEng(Math.sqrt(R.pAvg("S1", "S2", 1)), "Vrms", 2));
  };
  ["opt_se", "opt_cat", "opt_pp"].forEach(t => { UI[t] = { readout: otReadout }; });
  Object.keys(UI).forEach(t => Object.keys(UI[t]).forEach(k => { if (!LIB[t][k]) LIB[t][k] = UI[t][k]; }));
  // a loudspeaker's impedance (solid) and phase (dotted) from 10 Hz to 20 kHz, the nominal value dashed
  function speakerPlot(c) {
    const wrap = document.createElement("div"); wrap.className = "spk-plot";
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 150; cv.id = "spk-plot"; wrap.appendChild(cv);
    const x = cv.getContext("2d"), W = cv.width, H = cv.height, L = 30, Rm = 28, T = 8, B = 18, f1 = 10, f2 = 20000;
    const pts = Array.from({ length: 161 }, (_, i) => { const f = f1 * Math.pow(f2 / f1, i / 160); return [f, ...speakerZ(c.params, f)]; });
    const zmax = Math.max(...pts.map(p => p[1])) * 1.1, X = f => L + (W - L - Rm) * Math.log(f / f1) / Math.log(f2 / f1), Y = z => H - B - (H - B - T) * z / zmax, P = ph => T + (H - B - T) * (90 - ph) / 180;
    x.fillStyle = "#0b0f14"; x.fillRect(0, 0, W, H); x.font = "9px ui-monospace, monospace";
    [10, 100, 1000, 10000].forEach(f => { x.strokeStyle = "#1b2430"; x.beginPath(); x.moveTo(X(f), T); x.lineTo(X(f), H - B); x.stroke(); x.fillStyle = "#6e7781"; x.fillText(f >= 1000 ? f / 1000 + "k" : String(f), X(f) - 6, H - 5); });
    [0, 0.5, 1].forEach(k => { const z = zmax / 1.1 * k; x.fillStyle = "#6e7781"; x.fillText(z.toFixed(0), 3, Y(z) + 3); });
    x.font = "9px sans-serif"; x.fillText("|Z| Ω", L + 3, T + 8); x.font = "9px ui-monospace, monospace";
    ["+90°", "0°", "−90°"].forEach((t, k) => { x.fillStyle = "#6e7781"; x.fillText(t, W - Rm + 3, T + (H - B - T) * k / 2 + 3); });
    x.strokeStyle = "#8b949e"; x.setLineDash([4, 3]); x.beginPath(); x.moveTo(L, Y(c.params.r)); x.lineTo(W - Rm, Y(c.params.r)); x.stroke(); x.setLineDash([]);
    x.strokeStyle = "#ffd54f"; x.lineWidth = 1.5; x.beginPath(); pts.forEach(([f, z], i) => (i ? x.lineTo(X(f), Y(z)) : x.moveTo(X(f), Y(z)))); x.stroke();
    x.strokeStyle = "#58a6ff"; x.lineWidth = 1; x.setLineDash([2, 2]); x.beginPath(); pts.forEach(([f, , ph], i) => (i ? x.lineTo(X(f), P(ph)) : x.moveTo(X(f), P(ph)))); x.stroke(); x.setLineDash([]);
    // the resonance peak near fs, and the lowest point between it and the voice coil's rise
    const fs = c.params.fs, near = pts.filter(p => p[0] > fs / 3 && p[0] < fs * 3), peak = (near.length ? near : pts).reduce((a, p) => (p[1] > a[1] ? p : a));
    const above = pts.filter(p => p[0] > peak[0] && p[0] < 10000), dip = above.reduce((a, p) => (p[1] < a[1] ? p : a), above[0] || peak);
    const ph = pts.reduce((a, p) => (Math.abs(p[2]) > Math.abs(a) ? p[2] : a), 0);
    const note = document.createElement("p"); note.className = "insp-help";
    note.textContent = `Impedance (yellow) and phase (blue): ${peak[1].toFixed(0)} Ω at ${peak[0].toFixed(0)} Hz, ${dip[1].toFixed(1)} Ω at ${dip[0] >= 1000 ? (dip[0] / 1000).toFixed(1) + " kHz" : dip[0].toFixed(0) + " Hz"} at the lowest above it, phase up to ${ph >= 0 ? "+" : ""}${ph.toFixed(0)}°. The tube sees this through the output transformer.`;
    wrap.appendChild(note);
    return wrap;
  }

  // a packaged SPICE or library part's info ends with its junction, for the board's thermal map
  ["spice", "part"].forEach(k => {
    const info = LIB[k].info, fm = v => (v >= 10 ? String(Math.round(v)) : String(+(+v).toPrecision(3)));
    LIB[k].info = c => { const t = info(c), j = junctionData(c); return j ? `${String(t).trim()} Junction for the board's thermal map: Ptot ${fm(j.ptot)} W, Rθjc ${fm(j.rjc)} °C/W, Tjmax ${Math.round(j.tjmax)} °C${j.src ? ` (${j.src})` : " (as typed)"}.` : t; };
  });
  // Pin numbers beside the leads, as the sheet writes them. Tubes: outside the envelope (IEC 61082-1 terminal
  // designations); a part with pinSpots of its own (op-amps, chip amps, logic) brings them in the same form:
  // [terminal, point on its lead, side to write on, size (a smaller one for a long number between two leads)]
  // in symbol coordinates. Gives each text at its place on the sheet relative to the part, turned and mirrored
  // (flip -1) like the part, with its alignment (vertical: written up the page, the alignment along the text): what
  // drawPinNumbers in cad-app.js writes and the symbol test checks.
  const TUBE_PIN_SPOTS = [["A", 0, -40, 1, 0], ["A1", -20, -40, -1, 0], ["A2", 20, -40, 1, 0],
    ["G", -40, 0, 0, 1], ["G1", -40, 0, 0, 1], ["G2", 40, -10, 0, -1], ["K", 0, 44, -1, 0], ["H", 10, 47, 0, 1]];
  const turn = (x, y, rot) => [[x, y], [-y, x], [-x, -y], [y, -x]][rot & 3];
  function pinLabels(c, flip, ids) {
    const def = LIB[c.type], nums = (def.pinNumbers && def.pinNumbers(c)) || {}, f = flip || 1, out = [];
    const spots = (typeof def.pinSpots === "function" ? def.pinSpots(c) : def.pinSpots) || (c.type === "tube" ? TUBE_PIN_SPOTS : []);
    for (const [id, x, y, nx, ny, size] of spots) {
      if (!nums[id] || (ids && !ids.has(id) && id !== "H")) continue;
      const [px, py] = turn(f * x, y, c.rot || 0), [dx, dy] = turn(f * nx, ny, c.rot || 0);
      // a small number written over its lead, the part turned a quarter: the leads now stand 10 apart side by side,
      // too close for a level number, so it is written up the lead (turned −90°, centred on it, beside it)
      if (size && ny && !nx && dx) { out.push({ id, text: String(nums[id]), size, x: px + dx * 3, y: py, align: "center", baseline: dx > 0 ? "top" : "bottom", vertical: true }); continue; }
      out.push({ id, text: String(nums[id]), size: size || 9, x: px + dx * 4, y: py + dy * 3, align: dx > 0 ? "left" : dx < 0 ? "right" : "center", baseline: dy > 0 ? "top" : dy < 0 ? "bottom" : "middle" });
    }
    return out;
  }
  root.CadLib = { GATE_DRIVERS, gdrvOf, DARLINGTONS, darlOf, MOTOR_DRIVERS, mdrvOf, mdrvGeom, BLDC_DRIVERS, bldcDrvOf, drv10983Eeprom, SOLENOIDS, solenoidModel, ACMOTORS, acMotor, acPins, acNet, BLDCS, bldcModel, bldcPins, bldcNet, OPTENCS, optEnc, ENCMOTORS, encMotor, FANS, fanModel, fanPins, MOLEX, molexPins, molexRA, molexAmps, MIC_PRE, CLASSD_AMPS, pinLabels, HEATSINKS, heatsinkLabel, heatsinkOptions, heatsinkNeeded, COOLING, hsRsa, CRYSTALS, DCMOTORS, dcMotor, STEPPERS, stepperModel, stepperPins, STEPDRVS, stepdrvModel, ACS712, acsModel, IR_REMOTES, irRemote, irKeys, irCode, irGeom, BUS_CHIPS, busChip, busChipGeom, lcdGeom, lcdModel, mcuGeom, mcuBoard, MCU_BLINK, junctionData, busMembers, isBusName, LOGIC_ICS, LOGIC_FAMS, logicGeom, logicPinIds, logicPinOrder, logicSpice, partSym, SPICE_SYMS, SPICE_KIND_SYM, spiceBox, spiceElements, socketOptions, anodeTemp, CHIPAMPS, NEONS, EYES, eyeShadow, eyeShadowText, HGRECTS, LAMPS, lampLaw, lampGlow, lampGlowP, lampHeat, BATTERIES, batteryState, METER_FS, meterModel, NIXIES, VFDS, vfdGeom, vfdSegs, vfdLit, PICKUPS, CARTRIDGES, RIAA_T, riaaRec, RELAYS, relayCoil, DELAY_RELAYS, REVERB, reverbModel, loadboxTS, variacR, VACTROLS, vactrolModel, CRDS, crdModel, CCS_ICS, CHARGE_PUMPS, OTAS, DIFF_RX, VCAS, BARGRAPHS, BX, OPTOS, optoCtr, GASREGS, ITX_PRESETS, DIODES, BRIDGES, NTCS, ntcLaw, NTC_SENSORS, ntcSensor, ntcSensorR, SERVOS, servoModel, BUZZERS, buzzerModel, MOVS, movModel, ECAPS, CANCAPS, FILMCAPS, RES_BODIES, TRIM_3296, ATTN_STEPS, ATTN_DB, capRipple, CMCHOKES, CMC_HOUSINGS, FUSE_RATINGS, fuseCold, JACKS, XTS, JFETS, REGS, regModel, SHUNTS, semiTable, isFet, isTransistor, bjtAt, SPEAKER_PRESETS, speakerTS, speakerZ, FLIP_FIELD, LIB, DRAW, COL, PALETTE, SHEETS, sheetGeom, MM, POWER_TX, powerTx, CHOKE_TX, chokeModel, chokeAt, HEATER_TX, heaterTx, heaterTxCurrent, SOV_TX, sovTx, sovTxGeom, sovTxCurrent, OUTPUT_TX, OPT_SE, OPT_PP, optModel, BJTS, MOSFETS, ZENERS, LEDS, OPAMPS, opampModel, semiRating, parseEng, fmtEng, pwlPoints, genWave, genFreq, tubeByName, tubeKind, tubeWarmup, tubeHardware };
})(globalThis);
