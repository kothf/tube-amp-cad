/* The CAD's bill of materials panel under the schematic (B): the simulated stress per part
   (Sim. max), the table with its part-number cells, prices (DigiKey's, or the user's own) for
   the number of boards, the TXT / CSV / XLSX / PDF exports and the DigiKey / LCSC order files
   (bom.js builds and writes the lists). */
(function (root) {
  "use strict";
  // cad: what this part of the CAD needs from cad-app.js; returns what cad-app.js uses of it
  root.CadBom = function (cad) {
    const { S, baseName, bind, cmds, renderChecks, renderTolerance, commit, fmtEng, frames, netDC, otDcCurrent, pinCurrent: dcPinCurrent, pinNetOf, sigDevice, sigPinCurrent, render, resistorPower, seriesPart, setStatus, speakerPower, tubeByName, tubeData, tubeLimits, updateInspector, vRmsAcross, waveOf } = cad;
    const BOM_KEY = "tubecad_bom";
    // what a BOM action did stays in the status bar a while: the simulation that follows does not wipe it
    const say = (kind, text) => setStatus(kind, text, undefined, 8000);
    const bomOpts = { open: false, tab: "bom", sockets: true, bench: false, height: 0, boards: 1, filter: "all", sort: "refs", dir: "asc" };   // open, tab: the panel under the sheet and its tab
    try { Object.assign(bomOpts, JSON.parse(localStorage.getItem(BOM_KEY)) || {}); } catch (e) {}
    // what "best" means when Find ranks the parts it found (BOM options ▾ → Best part)
    if (root.BomFind) BomFind.setPrefer(bomOpts.prefer);
    const saveBomOpts = () => { try { localStorage.setItem(BOM_KEY, JSON.stringify(bomOpts)); } catch (e) {} };
    // column widths and shop columns set in another window of the app are taken over here, so this
    // window's next save does not put the old ones back
    try { window.addEventListener("storage", e => { if (e.key !== BOM_KEY || !e.newValue) return; try { const o = JSON.parse(e.newValue) || {}; bomOpts.widths = o.widths; bomOpts.cols = o.cols; if (typeof applyWidths === "function") applyWidths(); } catch (er) {} }); } catch (e) {}
    let bomStale = false, bomSelShown = "", bomSelAt = null;
    let sizing = false;   // a column's edge is being dragged in the BOM
    // a click on the sheet shows its selection in the BOM again
    const clearBomShown = () => { bomSelShown = ""; };
    // simulated worst case of a part, for the BOM's Sim. max column: dissipation of resistors,
    // pots, transistors and zeners (against their ratings), capacitor peak voltage, LED current, a
    // diode's peak inverse voltage and current, a tube's most-used rating, a choke's and a
    // transformer's DC current, a speaker's power. v orders the parts of one BOM line.
    const DIODE_RATE = CadLib.DIODES;
    const share = (x, m) => (m > 0 ? ` · ${Math.round(x / m * 100)}%` : "");
    // the worse of a pin's DC current and its average with the signal on (a rectifier or an LED driven by
    // the signal carries nothing at its operating point); likewise a part's dissipation
    function pinCurrent(c, pid) {
      const a = dcPinCurrent(c, pid), b = sigPinCurrent(c, pid);
      return a === null ? b : b === null ? a : Math.abs(b) > Math.abs(a) ? b : a;
    }
    function partStress(c) {
      const r = S.sim.result;
      if (!r) return null;
      if (c.type === "pot") {
        const half = sfx => (S.sim.netlist.elements.find(e => e.id === c.id + sfx) || {}).r, [ra, rb] = [half("#a"), half("#b")];
        if (!(ra > 0 && rb > 0)) return null;
        const w1 = waveOf(c, "1"), ww = waveOf(c, "W"), w2 = waveOf(c, "2");
        let p;
        if (w1 && ww && w2) { p = 0; for (let i = 0; i < w1.length; i++) p += (w1[i] - ww[i]) ** 2 / ra + (ww[i] - w2[i]) ** 2 / rb; p /= w1.length; }
        else { const [a, w, b] = ["1", "W", "2"].map(q => netDC(pinNetOf(c, q))); if ([a, w, b].includes(null)) return null; p = (a - w) ** 2 / ra + (w - b) ** 2 / rb; }
        return { v: p, text: fmtEng(p, "W") };
      }
      if (c.type === "diode") {
        const wa = waveOf(c, "A"), wk = waveOf(c, "K"), tr = r.tran && r.tran.devices[c.id], iav = pinCurrent(c, "A"), m = DIODE_RATE[c.params.model];
        let piv = null, ipk = null;
        if (wa && wk) { piv = 0; for (let i = 0; i < wa.length; i++) piv = Math.max(piv, wk[i] - wa[i]); }
        if (tr) { ipk = 0; for (const x of tr.i) ipk = Math.max(ipk, x); }
        if (piv === null && iav === null) return null;
        const parts = [piv !== null ? `PIV ${fmtEng(piv, "V")}` : "", iav !== null ? `${fmtEng(Math.abs(iav), "A")} avg` : "", ipk !== null ? `${fmtEng(ipk, "A")} pk` : ""].filter(Boolean);
        return { v: piv || 0, load: m ? Math.max((piv || 0) / m.v, Math.abs(iav || 0) / m.i) : null, text: parts.join(" · "), warn: !!m && ((piv || 0) > m.v || Math.abs(iav || 0) > m.i), note: m && (piv || 0) > m.v ? "over its PIV" : "over its current" };
      }
      if (c.type === "bridge") {
        const wp = waveOf(c, "+"), wm = waveOf(c, "-"), i = pinCurrent(c, "+"), m = CadLib.BRIDGES[c.params.model];
        let piv = null; if (wp && wm) { piv = 0; for (let k = 0; k < wp.length; k++) piv = Math.max(piv, wp[k] - wm[k]); }
        if (piv === null && i === null) return null;
        const parts = [piv !== null ? `PIV ${fmtEng(piv, "V")}` : "", i !== null ? `${fmtEng(Math.abs(i), "A")} avg` : ""].filter(Boolean);
        return { v: piv || 0, load: m ? Math.max((piv || 0) / m.v, Math.abs(i || 0) / m.i) : null, text: parts.join(" · "), warn: !!m && ((piv || 0) > m.v || Math.abs(i || 0) > m.i), note: m && (piv || 0) > m.v ? "over its PIV" : "over its current" };
      }
      if (c.type === "fuse" || c.type === "ntc") {
        const sp = seriesPart(c), lim = c.type === "fuse" ? +c.params.a : (CadLib.NTCS[c.params.model] || {}).imax;
        return sp ? { v: sp.i, load: lim > 0 ? sp.i / lim : null, text: `${fmtEng(sp.i, "A")} rms${share(sp.i, lim)}`, warn: sp.i > (c.type === "fuse" ? 0.75 : 1) * lim, note: c.type === "fuse" ? "over 75 % of its rating" : "over its current" } : null;
      }
      if (c.type === "neon") {
        const i = pinCurrent(c, "A"), m = CadLib.NEONS[c.params.model];
        return i === null ? null : { v: Math.abs(i), text: `${fmtEng(Math.abs(i), "A")}${m ? share(Math.abs(i), m.i) : ""}`, warn: !!m && Math.abs(i) > 2 * m.i, note: "over twice its design current" };
      }
      if (c.type === "gasreg") {
        const i = pinCurrent(c, "A"), m = CadLib.GASREGS[c.params.model];
        return i === null ? null : { v: i, load: m ? i / m.imax : null, text: `${fmtEng(i, "A")}${m ? share(i, m.imax) : ""}`, warn: !!m && (i > m.imax || i < m.imin), note: m && i < m.imin ? "under its regulating current" : "over its current" };
      }
      // a vactrol: its LED's current against the 40 mA it is rated for
      if (c.type === "vactrol") {
        const i = pinCurrent(c, "A");
        return i === null ? null : { v: i, load: i / 0.04, text: `LED ${fmtEng(i, "A")}${share(i, 0.04)}`, warn: i > 0.04, note: "over its LED's current" };
      }
      if (c.type === "itx") {
        const i = pinCurrent(c, "P1"), lim = +c.params.idc || 0;
        return i === null ? null : { v: Math.abs(i), load: lim ? Math.abs(i) / lim : null, text: `${fmtEng(Math.abs(i), "A")} DC${lim ? share(Math.abs(i), lim) : ""}`, warn: lim ? Math.abs(i) > lim : Math.abs(i) > 0.5e-3, note: "DC over the core's rating" };
      }
      if (c.type === "mov") {
        const v = vRmsAcross(c, "1", "2"), m = CadLib.MOVS[c.params.model];
        return v === null ? null : { v, load: m ? v / m.vrms : null, text: `${fmtEng(v, "V")} rms${m ? share(v, m.vrms) : ""}`, warn: !!m && v > m.vrms };
      }
      if (c.type === "tube") {
        // its most-used rating: the largest share of any limit (Pa, Pg2, Ik, Vhk, PIV …)
        const rows = tubeLimits(c), d = tubeData(c), t = tubeByName(c.params.tube);
        if (d && d.kind !== "rectifier" && t && t.paMax > 0 && d.dc) { const pa = d.metrics ? d.metrics.pAvg : d.dc.vak * d.dc.ia; rows.push({ label: "Pa", value: fmtEng(pa, "W"), share: pa / t.paMax, text: "" }); }
        if (!rows.length) return null;
        const top = rows.reduce((a, b) => (b.share > a.share ? b : a));
        return { v: top.share, load: top.share, text: `${top.label.replace(/ \(.*\)$/, "")} ${top.value} · ${Math.round(top.share * 100)}%`, warn: top.share > 1 };
      }
      if (c.type === "inductor") {
        const v = netDC(pinNetOf(c, "1")), w = netDC(pinNetOf(c, "2")); if (v === null || w === null) return null;
        const i = Math.abs(v - w) / Math.max(c.params.dcr, 1e-3);
        return { v: i, text: `${fmtEng(i, "A")} DC` };
      }
      if (c.type === "mcu") {
        // a microcontroller board: the busiest pin against its rating, all pins together, a pin beyond the
        // supply, the supply itself and what is taken from USB (the pins as the sketch holds them at DC)
        const B = McuBoards.get(c.params.board), E = B.elec, P = B.power, at = id => netDC(pinNetOf(c, id)), g = at("GND"), vccRaw = at(P.vcc);
        if (g === null || vccRaw === null) return null;
        const vcc = vccRaw - g, notes = [];
        let worst = null, total = 0, over = null;
        B.pins.forEach(q => {
          if (q.onboard) return;
          const i = pinCurrent(c, q.key), v = at(q.key);
          if (i !== null && Math.abs(i) > 1e-7) { total += Math.abs(i); if (!worst || Math.abs(i) > worst.i) worst = { k: B.pinName(q.key), i: Math.abs(i) }; }
          if (v !== null && (v - g > vcc + E.vmax || v - g < -E.vmax) && (!over || Math.abs(v - g) > Math.abs(over.v))) over = { k: B.pinName(q.key), v: v - g };
        });
        if (over) notes.push(`${over.k} is at ${fmtEng(over.v, "V")}, beyond the chip's ${fmtEng(vcc, "V", 2)} supply: its protection diode conducts (a pin stands ${fmtEng(E.vcc + E.vmax, "V")} at most)`);
        if (worst && worst.i > E.pinMax) notes.push(`${worst.k} carries ${fmtEng(worst.i, "A")}, over the ${E.pinMax * 1000} mA a pin stands: add a series resistor or a transistor`);
        else if (worst && worst.i > E.pinRated) notes.push(`${worst.k} carries ${fmtEng(worst.i, "A")}, over the ${E.pinRated * 1000} mA a pin is rated for`);
        if (E.total && total > E.total) notes.push(`all pins together carry ${fmtEng(total, "A")}, over the chip's ${E.total * 1000} mA`);
        // a bare chip takes any supply in its range; outside it, or far from the supply this entry is for, a note
        if (B.bare && vcc > 1 && (vcc > B.bare.vmax || vcc < B.bare.vmin)) notes.push(vcc > B.bare.vmax ? `its supply is ${fmtEng(vcc, "V", 3)}, over the ${B.bare.vmax} V the chip stands` : `its supply is ${fmtEng(vcc, "V", 3)}, under the ${B.bare.vmin} V the chip needs at ${B.fcpu / 1e6} MHz`);
        else if (vcc > 1 && (vcc > E.vcc * 1.1 || vcc < E.vcc * 0.9)) notes.push(B.bare ? `its supply is ${fmtEng(vcc, "V", 3)}; this entry of the chip is for ${E.vcc} V (the pins' strength and the code's voltages are taken at ${E.vcc} V)` : `its supply is ${fmtEng(vcc, "V", 3)}, not ${E.vcc} V`);
        const feeds = P.rails.filter(r => r !== "VBUS" && !(P.aux || []).includes(r) && (r === P.vcc || !P.regs.some(q => q.out === r)));
        const boot = S.sim.result && S.sim.result.mcu && (S.sim.result.mcu[c.id] || {}).boot;
        if (boot) notes.push(`the sketch does not start: ${boot}`);
        const doubt = S.sim.result && S.sim.result.mcu && (S.sim.result.mcu[c.id] || {}).doubt;
        if (doubt) notes.push(`the sketch may not start: ${doubt}`);
        if (vcc <= 1) notes.push(`it has no supply: ${P.usb ? "power it from USB, or " : ""}feed its ${feeds.join(" or ")} pin`);
        const vin = P.vin ? at(P.vin.pin) : null;
        if (vin !== null && vin - g > 1 && (vin - g < P.vin.min || vin - g > P.vin.max)) notes.push(`${P.vin.pin} is ${fmtEng(vin - g, "V", 3)}: the regulator wants ${P.vin.min} to ${P.vin.max} V`);
        // what USB gives: what leaves the board by its supply pins, and the chip's own current
        let usb = 0;
        if (P.usb && c.params.power !== "ext") { const i0 = pinCurrent(c, P.usbTo); if (i0 !== null) usb = Math.max(0, P.rails.reduce((q, r) => { const i = r === P.usbTo ? i0 : pinCurrent(c, r); return q - (i === null ? 0 : r === P.usbTo ? i : Math.min(0, i)); }, 0)) + E.idle; }
        if (usb > P.usbMax) notes.push(`it takes ${fmtEng(usb, "A")} from USB, over the ${P.usbMax * 1000} mA a USB port gives`);
        return { v: worst ? worst.i : 0, text: `${worst ? `${worst.k} ${fmtEng(worst.i, "A")} · ` : ""}pins ${fmtEng(total, "A")}${E.total ? share(total, E.total) : ""}`, warn: notes.length > 0, note: notes.join("; ") };
      }
      if (c.type === "speaker") {
        const sp = speakerPower(c); return sp ? { v: sp.p, text: fmtEng(sp.p, "W") } : null;
      }
      if (c.type === "opt_se" || c.type === "opt_cat" || c.type === "opt_pp") {
        const m = c.type === "opt_cat" ? CadLib.OUTPUT_TX[c.params.model] : c.type === "opt_se" && +c.params.idc > 0 ? { ma: +c.params.idc * 1000 } : null, dc = (a, b, rr) => { const va = netDC(pinNetOf(c, a)), vb = netDC(pinNetOf(c, b)); return va === null || vb === null ? null : Math.abs(va - vb) / rr; };
        const i = c.type === "opt_cat" ? (otDcCurrent(c) === null ? null : Math.abs(otDcCurrent(c))) : c.type === "opt_se" ? dc("P1", "P2", Math.max(c.params.dcrp, 1e-3)) : Math.max(dc("P1", "CT", Math.max(c.params.dcrp, 1e-3)) || 0, dc("CT", "P2", Math.max(c.params.dcrp, 1e-3)) || 0);
        if (i === null) return null;
        return { v: i, load: m ? i * 1000 / m.ma : null, text: `${fmtEng(i, "A")} DC${c.type === "opt_pp" ? " per half" : ""}${m ? share(i * 1000, m.ma) : ""}`, warn: !!m && i * 1000 > m.ma };
      }
      if (c.type === "ptx" || c.type === "ptx_cat") {
        // a single HV winding (no centre tap) carries no DC of its own to read
        if (c.type === "ptx_cat" && !CadLib.powerTx(c.params.model).ct) return null;
        const i = pinCurrent(c, "CT"); if (i === null) return null;
        const m = c.type === "ptx_cat" ? CadLib.POWER_TX[c.params.model] : null, a = Math.abs(i);
        return { v: a, load: m ? a * 1000 / m.ma : null, text: `HT ${fmtEng(a, "A")} DC${m ? share(a * 1000, m.ma) : ""}`, warn: !!m && a * 1000 > m.ma };
      }
      if (c.type === "resistor") {
        const p = resistorPower(c);
        return p === null ? null : { v: p, load: +c.params.w > 0 ? p / +c.params.w : null, text: fmtEng(p, "W"), warn: +c.params.w > 0 && p > +c.params.w };
      }
      if (c.type === "capacitor" || c.type === "electrolytic") {
        const [a, b] = c.type === "capacitor" ? ["1", "2"] : ["+", "-"], wa = waveOf(c, a), wb = waveOf(c, b);
        const va = netDC(pinNetOf(c, a)), vb = netDC(pinNetOf(c, b));
        let v = null;
        if (wa && wb) { v = 0; for (let i = 0; i < wa.length; i++) v = Math.max(v, Math.abs(wa[i] - wb[i])); }
        else if (va !== null && vb !== null) v = Math.abs(va - vb);
        if (v === null) return null;
        const reversed = c.type === "electrolytic" && va !== null && vb !== null && va - vb < -1;
        return { v, load: +c.params.v > 0 ? v / +c.params.v : null, text: fmtEng(v, "V"), warn: reversed, note: "reversed" };
      }
      if (CadLib.isTransistor(c.type) || c.type === "reg" || c.type === "tl431") {
        const d = (S.sim.result.dc.devices[c.id] || {}).main, m = (c.type === "reg" ? CadLib.REGS : c.type === "tl431" ? CadLib.SHUNTS : CadLib.semiTable(c.type))[c.params.model];
        const ds = (sigDevice(c.id) || {}).main, pd = d ? Math.max(d.pd, ds && isFinite(ds.pd) ? ds.pd : -Infinity) : 0;
        return d && m ? { v: pd, load: m.p > 0 ? pd / m.p : null, text: fmtEng(pd, "W"), warn: pd > m.p } : null;
      }
      if (c.type === "zener" || c.type === "led") {
        const i = pinCurrent(c, "A"), va = netDC(pinNetOf(c, "A")), vk = netDC(pinNetOf(c, "K"));
        if (i === null || va === null || vk === null) return null;
        if (c.type === "led") { const l = CadLib.LEDS[c.params.color]; return { v: Math.abs(i), load: l ? Math.abs(i) / l.i : null, text: fmtEng(Math.abs(i), "A"), warn: !!l && i > l.i }; }
        const z = CadLib.ZENERS[c.params.model], p = Math.abs((va - vk) * i);
        return { v: p, load: z && z.p ? p / z.p : null, text: fmtEng(p, "W"), warn: !!z && p > z.p };
      }
      return null;
    }
    function bomData() {
      const f = frames()[0], p = f ? f.params : {};
      // the values of the last simulation, taken when it finished: an edit since does not mix the
      // new part values with the old voltages
      const boards = Math.max(1, Math.round(+bomOpts.boards || 1)), currency = window.PartSearch ? PartSearch.config().currency : "USD";
      return { boards, rows: BomLib.build(S.comps, { sockets: bomOpts.sockets, bench: bomOpts.bench, board: S.board, boards, currency, stress: c => (S.sim.stress && S.sim.stress.get(c.id)) || null }),
        title: p.title || "", docno: p.docno || "", rev: p.rev || "", date: p.date || new Date().toISOString().slice(0, 10) };
    }
    const esc = t => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    // ---- the table's state: lines opened, what Find part numbers found, the filter and the order ----
    const lineKey = r => r.ids.join("+") || "s:" + r.desc + r.value + r.rating;
    const opened = new Set(), found = new Map();       // found: line key -> { cands: [...], skip, kw, lc: LCSC's { cands, kw, none, err } }
    let finding = null;                                 // { stop, done, of } while Find part numbers runs
    // LCSC's best for a line with no LCSC number yet: that very part when JLCPCB stocks it (it ranks
    // first), else a part of the same value and ratings by another maker (marked so in the LCSC cell)
    const lcBest = r => { const f = found.get(lineKey(r)), c = !r.lcsc && f && f.lc && f.lc.cands && f.lc.cands[0]; return c || null; };
    const usd = v => BomLib.money(v, "USD", true);
    // the quick filters above the table; each counts its lines
    const FILTERS = [
      ["all", "All", () => true, "Every line of the bill"],
      ["nopn", "No part number", r => !r.partno && !r.socket, "Lines with no maker's part number yet: Find part numbers fills them"],
      ["over", "Over rating", r => r.warn || r.load > 1, "Parts the simulation puts over a rating"],
      ["noprice", "No price", r => r.unitPrice === null && (!r.socket || !!r.partno), "Lines with no price: Find part numbers or Update prices and stock fetch DigiKey's, or type your own"],
      ["stock", "Stock / lifecycle", r => stockIssue(r), "Parts DigiKey has too few of for your boards, or that are no longer made (Not For New Designs, Obsolete)"],
      // shown once LCSC numbers are in use or were searched for: before that it would count every line
      ["nolcsc", "No LCSC #", r => !r.lcsc && !r.socket, "Lines with no LCSC number yet, for JLCPCB's assembly and the LCSC order: Find part numbers looks them up in JLCPCB's stock",
        rows => rows.some(r => r.lcsc) || [...found.values()].some(f => f && f.lc)]
    ];
    const stockIssue = r => !!(r.mpn && r.mpn.source === "DigiKey" && ((r.status && r.status !== "Active") || (r.stock !== null && r.stock < r.need)));
    // a line's state, shown as a chip in its part-number cell: [class, text, hint]
    function lineState(r) {
      if (r.socket) return null;
      const f = found.get(lineKey(r));
      // no number: the empty cell says so; a chip only when Find found parts, or could not search
      if (!r.partno) return f && f.cands && f.cands.length ? ["sug", "suggested", "Find part numbers found parts that fit: Use takes the best, ▸ shows all"] : f && (f.skip || f.none || (f.lc && f.lc.none)) ? ["none", f.skip ? "not searched" : "nothing found", f.skip || `Nothing found that fits${f.kw ? ` “${f.kw}”` : ""}`] : null;
      if (!(r.mpn && r.mpn.source === "DigiKey")) return ["typed", "not checked", "Typed, not looked up on DigiKey: Look up checks it and brings its price and stock"];
      if (r.status && r.status !== "Active") return ["bad", r.status, `DigiKey lists this part as ${r.status}: look for a replacement (▸ → Find others)`];
      if (r.stock !== null && r.stock < r.need) return ["bad", r.stock ? `${r.stock} in stock` : "out of stock", `DigiKey has ${r.stock} of the ${r.need} needed`];
      return ["ok", r.stock !== null ? `${r.stock.toLocaleString("en-US")} in stock` : "found", "Found on DigiKey, in production" + (r.stock !== null ? `, ${r.stock} in stock` : "")];
    }
    // the load bar: the simulated worst case against the part's rating (1 = at its rating)
    function loadCell(r) {
      if (!r.sim) return `<td class="bom-load muted"></td>`;
      const ld = r.load, pct = ld ? Math.round(ld * 100) : null, cls = r.warn || ld > 1 ? "over" : ld > 0.8 ? "high" : "fine";
      const bar = ld ? `<span class="bom-bar-l ${cls}" aria-hidden="true"><i style="width:${Math.min(100, pct)}%"></i></span>` : "";
      const tip = `Simulated worst case: ${r.sim}${pct !== null ? ` (${pct} % of its rating)` : ""}`;
      return `<td class="bom-load${r.warn ? " warn" : ""}" title="${esc(tip)}">${bar}<span class="mono">${esc(r.sim.replace(/ \(.*\)$/, ""))}</span>${pct !== null ? ` <small class="${cls}">${pct}%</small>` : ""}</td>`;
    }
    // the part-number cell: the number (edited in place), its state, the maker and package, and what Find found
    function pnCell(r, i) {
      if (r.socket) return `<td class="bom-pn">${r.partno ? `<span class="mono">${esc(r.partno)}</span> <a class="bom-src" href="${esc(r.url)}" target="_blank" rel="noopener" title="The socket's page at its shop (pick it in the valve's Tube socket field)">shop ↗</a>` : `<small class="muted" title="Pick the real socket in the valve's Tube socket field: its footprint and 3D model go to the board, its number here">no socket picked</small>`}</td>`;
      const st = lineState(r), m = r.mpn, online = m && m.source === "DigiKey", f = found.get(lineKey(r)), best = !r.partno && f && f.cands && f.cands[0];
      const meta = [];
      if (m && (m.known || m.text)) meta.push(`<span class="${m.warn && m.warn.length ? "warn" : ""}">${esc(PartNo.describe(m))}${(m.warn || []).map(w => ` · ⚠ ${esc(w)}`).join("")}</span>`);
      if (best) meta.push(`<span class="bom-sugg${best.bad ? " warn" : ""}" title="${esc(best.why.map(w => (w[0] ? "✓ " : "⚠ ") + w[1]).join("\n") + (best.bad ? "\nUse all best leaves this line: check the part, then Use it or type another" : ""))}">${best.bad ? "⚠ " : ""}→ <b class="mono">${esc(best.f.mpn)}</b> ${esc(best.f.maker)}${best.cost ? " · " + esc(BomLib.money(best.cost.unit, best.price.cur, true)) : ""}</span>`);
      // one action beside the state: look the number up, take the suggestion, or search
      const act = online ? ""
        : r.partno ? `<button class="btn link bom-look" data-look="${i}" title="Look this number up on DigiKey: its package, size and lead spacing go to the board and the 3D model; its price, stock and lifecycle to the BOM. Saved with the circuit">Look up</button>`
        : best ? `<button class="btn link" data-use="${i}" title="Use this part: its number, package, price and stock go in Part number (the shop columns keep their own; Undo takes it back)">Use</button>`
        : !finding && !unsold(r) && !(f && (f.skip || f.none)) ? `<button class="btn link" data-find="${i}" title="Search the shops (DigiKey, Mouser, LCSC) for parts that fit this line">Find</button>` : "";
      // the stock is in the DigiKey # column when it shows: no second chip for it here
      const chip = st && !(st[0] === "ok" && (bomOpts.cols || {}).dk !== false) ? `<span class="bom-chip ${st[0]}" title="${esc(st[2])}">${esc(st[1])}</span>` : "";
      // this line's search results can go (the numbers on it stay)
      const clr = f && !finding && (f.cands || f.lc || f.mo || f.none) ? `<button class="btn link bom-clr" data-clear="${i}" title="Clear this line's search results (the numbers on it stay)" aria-label="Clear the search results of ${esc(r.refs)}">✕</button>` : "";
      return `<td class="bom-pn"><div class="bom-pn-top"><input type="text" value="${esc(r.partno)}" spellcheck="false" placeholder="maker's part no." aria-label="Part number for ${esc(r.refs)}" title="The maker's part number (or your order number), saved with the circuit. A number the app knows sets the part's board footprint and 3D body">${chip}${act}${clr}</div>${meta.length ? `<div class="bom-meta">${meta.join(" ")}</div>` : ""}</td>`;
    }
    // A shop's own number for the line (DigiKey #, Mouser #, LCSC #), typed or found: what the shop
    // said about it (stock, price at the quantity), a link to its page, and what Find found for it.
    function shopCell(r, i, k) {
      if (r.socket) return `<td class="bom-shop"></td>`;
      const f = found.get(lineKey(r)), m = r.mpn, meta = [];
      let val = "", ph = "—", sugg = null, rec = null, link = "", name = "", search = "";
      if (k === "dk") {
        name = "DigiKey"; val = r.dkOwn ? r.dk : ""; ph = r.dk || "—";
        const dk = m && m.source === "DigiKey" && m.price;
        if (dk) rec = { stock: dk.stock, unit: r.offer && r.offer.dk ? r.offer.dk.unit : null, cur: dk.cur };
        if (m && m.source === "DigiKey" && m.url) link = m.url;
        const best = !r.partno && f && f.cands && f.cands[0], pr = best && best.price;
        if (best && pr && pr.dk) sugg = { no: pr.dk, unit: best.cost && best.cost.unit, cur: pr.cur, use: `data-use="${i}"`, bad: best.bad && badWhy(best.why) };
      } else if (k === "mouser") {
        name = "Mouser"; val = r.mouser;
        if (r.mo) { rec = { stock: r.mo.stock, unit: r.mo.unit, cur: r.mo.cur }; link = r.mo.url; }
        const mo = !r.mouser && f && f.mo && f.mo.cand;
        if (mo) sugg = { no: mo.no, unit: mo.unit, cur: mo.cur, use: `data-usemo="${i}"`, tip: `${mo.mpn} ${mo.maker}` + (mo.why ? "\n" + mo.why.map(w => (w[0] ? "✓ " : "⚠ ") + w[1]).join("\n") : ""), alt: r.partno && norm(mo.mpn) !== norm(r.partno) ? mo.mpn : "", bad: mo.bad && badWhy(mo.why) };
        else if (!r.mouser && f && f.mo && f.mo.none) meta.push(`<small class="muted" title="${esc(f.mo.kw ? `Mouser has nothing in stock that fits “${f.mo.kw}”` : `Mouser does not list ${f.mo.mpn}`)}">not at Mouser</small>`);
      } else {
        name = "LCSC"; val = r.lcsc;
        if (r.lc) {
          rec = { stock: r.lc.stock, unit: r.lc.unit, cur: "USD", basic: r.lc.basic }; link = r.lc.url;
          // JLCPCB did not stock the very part: the LCSC # is another maker's part of the same value
          if (r.partno && r.lc.mpn && norm(r.lc.mpn) !== norm(r.partno)) meta.push(`<small class="warn" title="${esc(`The LCSC # is ${r.lc.mpn}, not the Part number ${r.partno}: JLCPCB does not stock that one, so this is a part of the same value by another maker`)}">⚠ another maker than the part number</small>`);
        }
        else if (r.lcsc) link = `https://www.lcsc.com/product-detail/${encodeURIComponent(r.lcsc)}.html`;
        const lb = lcBest(r);
        if (lb) sugg = { no: lb.f.lcsc, unit: lb.cost && lb.cost.unit, cur: "USD", use: `data-uselc="${i}"`, tip: lb.why.map(w => (w[0] ? "✓ " : "⚠ ") + w[1]).join("\n"), alt: r.partno && !lb.same ? lb.f.mpn : "", bad: lb.bad && badWhy(lb.why) };
        else if (!r.lcsc && f && f.lc && f.lc.err) meta.push(`<small class="muted" title="${esc("LCSC search failed: " + f.lc.err)}">search failed</small>`);
        // JLCPCB stocks little through-hole: LCSC's own catalogue, searched for the line in a new tab
        else if (!r.lcsc && f && f.lc && f.lc.none) meta.push(lcLinkOf(r) ? `<small class="muted">not at JLCPCB · <a class="bom-src" href="${esc(lcLinkOf(r))}" target="_blank" rel="noopener" title="JLCPCB has nothing in stock that fits. LCSC itself sells far more (most through-hole parts): this opens its search for the line in a new tab; type the C number you pick into the box">lcsc.com ↗</a></small>` : `<small class="muted" title="JLCPCB has nothing in stock that fits">not at JLCPCB</small>`);
        // not searched yet (or the search failed): search LCSC for this line alone
        // (beside the box, where the shop link goes, so the line keeps its height)
        if (!r.lcsc && !lb && !finding && !unsold(r) && (!f || !f.lc || f.lc.err)) link = "", search = `<button class="btn link bom-lcsearch" data-find="${i}" title="Search JLCPCB's stock (LCSC) for this line: the very part, else one of the same value and ratings">${f && f.lc && f.lc.err ? "Retry" : "Search"}</button>`;
      }
      const money = (v, cur) => (v > 0 ? BomLib.money(v, cur || "USD", true) : "");
      if (rec) {
        const low = rec.stock !== null && rec.stock !== undefined && rec.stock < r.need;
        meta.push(`<small class="${low ? "bad" : "muted"}">${rec.stock === null || rec.stock === undefined ? "stock not given" : rec.stock ? `${rec.stock.toLocaleString("en-US")} in stock` : "out of stock"}${rec.unit ? " · " + esc(money(rec.unit, rec.cur)) : ""}${rec.basic ? " · basic" : ""}</small>`);
      }
      // JLCPCB does not stock the very part: the suggestion is another maker's of the same value and ratings
      if (sugg && sugg.alt) meta.push(`<small class="muted" title="${esc(`JLCPCB does not stock ${r.partno}; ${sugg.alt} has the same value and ratings`)}">≈ ${esc(sugg.alt)}, another maker</small>`);
      // a suggestion sits in the empty box (greyed) with its Use beside it; its price under it: two lines a row at most
      let useBtn = "";
      if (sugg && !val) {
        ph = "";
        useBtn = `<span class="bom-sugg-no mono" title="${esc(sugg.tip || `${name}'s best part for the line`)}">→ ${esc(sugg.no)}</span>` + (k === "dk" ? "" : `<button class="btn link" ${sugg.use} title="Put ${esc(sugg.no)} on the line as its ${name} # (Undo takes it back)">Use</button>`);
        // the best found does not quite fit (another package, lead pitch, a reel only…): said, and Use all best leaves it
        meta.push(sugg.bad ? `<small class="bom-sugg warn" title="${esc((sugg.tip || "") + "\nUse all best leaves this line: check the part, then Use it or type another")}">⚠ <span>${esc(sugg.bad)}</span></small>` : `<small class="bom-sugg" title="${esc(sugg.tip || "")}">suggested${sugg.unit ? " · " + esc(money(sugg.unit, sugg.cur)) : ""}</small>`);
      }
      const go = link ? `<a class="bom-src" href="${esc(link)}" target="_blank" rel="noopener" title="The part's page at ${name}">↗</a>` : "";
      const tip = k === "dk" ? "DigiKey's own number for the part (what its cart and BOM Manager take): from Look up or Find part numbers, or typed in. Saved with the circuit"
        : k === "mouser" ? "Mouser's own number for the part (what its cart and BOM tool take): from Find part numbers (with your Mouser key), or typed in. Saved with the circuit"
          : "JLCPCB's stock number of the part, the same at LCSC (C25804): from Find part numbers, or typed in from jlcpcb.com/parts or lcsc.com. The LCSC order and JLCPCB's assembly take it. Saved with the circuit";
      const dk = k === "dk" ? "dkpn" : k;
      // buy the line here: the line's price and total come from this shop only, and its order file takes it
      const on = r.shop === k, off = r.offer && r.offer[k];
      const pickTip = on ? (r.shopPicked ? `Bought from ${name}: the line's price and total are ${name}'s, and it goes in the ${name} order file. Click again to let the BOM choose (the first shop with a price)` : `Bought from ${name}, the first shop with a price for this line. Pick another shop's circle to buy it there`)
        : `Buy this line from ${name}${off ? ` (${money(off.unit, off.cur)} each, ${money(off.cost, off.cur)} for ${off.buy})` : ": no price from it yet, the line stays unpriced until Find part numbers or Update prices brings one"}`;
      // only where the shop has a number or a price for the line (or it is the picked one)
      const can = on || off || (k === "dk" ? r.dk : k === "mouser" ? r.mouser : r.lcsc);
      const pick = !can ? "" : `<input type="radio" class="bom-pick" name="bom-shop-${i}" data-pick="${k}" ${on ? "checked" : ""} aria-label="${esc(`Buy ${r.refs} from ${name}`)}" title="${esc(pickTip)}">`;
      return `<td class="bom-shop${on ? (r.shopPicked ? " picked" : " picked auto") : ""}"><div class="bom-pn-top">${pick}<input type="text" class="bom-${k}" data-k="${dk}" value="${esc(val)}" placeholder="${esc(ph)}"${useBtn ? ' data-sugg="1"' : ""} spellcheck="false" aria-label="${name} number for ${esc(r.refs)}" title="${esc(tip)}">${useBtn}${go}${search}</div>${meta.length ? `<div class="bom-meta">${meta.join(" ")}</div>` : ""}</td>`;
    }
    // The Unit price cell takes the user's own price (white); without one it shows DigiKey's at the
    // quantity bought (grey), its price breaks in the hint. Line total: that price times what is bought.
    function priceCells(r) {
      const dk = r.mpn && r.mpn.price, money = (v, unit) => BomLib.money(v, dk ? dk.cur : r.cur, unit);
      const breaks = dk ? dk.breaks.map(([q, u]) => `${q}+: ${money(u, true)}`).join(", ") : "";
      const tip = (dk ? `DigiKey ${dk.dk || ""}${dk.pack ? ", " + dk.pack : ""}, ${dk.at}: ${breaks}${dk.stock === null || dk.stock === undefined ? "; stock not given" : dk.stock ? `; ${dk.stock} in stock` : "; none in stock"}. ` : "") + "Type your own unit price to use it instead; clear it to go back to the price of the shop the line is bought from (its circle in the shop columns)";
      const ph = r.priceSrc && r.priceSrc !== "own" ? r.price : "—";
      const inp = r.socket && !r.partno ? "" : `<input type="text" class="bom-price" data-k="price" value="${r.own ? esc(r.own) : ""}" spellcheck="false" inputmode="decimal" placeholder="${esc(ph)}" title="${esc(tip)}" aria-label="Unit price for ${esc(r.refs)}">`;
      const SN = { dk: "DigiKey", mouser: "Mouser", lcsc: "LCSC" }, sn = SN[r.shop] || "";
      const more = r.unitPrice !== null && r.buy > r.need ? ` title="${esc(`${r.need} needed; ${r.buy} is the least ${r.priceSrc === "own" ? "bought" : r.priceSrc || "the shop"} sells`)}"` : "";
      // where the price comes from: the shop the line is bought from (or your own price); a picked shop with no price says so
      const src = r.socket && !r.partno ? "" : r.priceSrc === "own" ? `<small class="bom-psrc muted">your price</small>` : r.priceSrc ? `<small class="bom-psrc muted">${esc(r.priceSrc)}</small>` : sn ? `<small class="bom-psrc bad" title="${esc(`${sn} has given no price for this line: Find part numbers or Update prices, or type a price`)}">no ${esc(sn)} price</small>` : "";
      return `<td class="bom-pr">${inp}${src}</td><td class="n mono"${more}>${esc(r.total)}${more ? " *" : ""}</td>`;
    }
    // The total row under the lines: under each shop's column what the lines bought there cost, under
    // Line total the whole bill. Every line counts once, at its own shop's price (all the lines, not
    // only the ones the filter shows)
    function totalRow(bom, cols) {
      const st = BomLib.shopTotals(bom.rows), all = BomLib.totals(bom.rows), n = Math.max(1, +bom.boards || 1);
      const SN = { dk: "DigiKey", mouser: "Mouser", lcsc: "LCSC" }, unp = u => (u ? ` <span class="bad">${u} unpriced</span>` : "");
      const cell = ([k]) => {
        if (k === "refs") return `<td class="k-refs"><b>Total</b> <button class="btn link bom-choose" data-choose="1" title="Choose the shop for every line: cheapest per line, the lowest bill with shipping, or one shop only. Shows each choice's total first; Undo takes it back">Choose shops…</button></td>`;
        if (k === "qty") return `<td class="n k-qty">${bom.rows.reduce((a, r) => a + r.qty, 0)}</td>`;
        if (k === "part") return `<td class="k-part muted">${n === 1 ? "1 board" : `${n} boards`}</td>`;
        if (SN[k]) { const t = st[k]; return `<td class="k-${k} bom-sub" title="${esc(`${t.lines} line${t.lines === 1 ? " is" : "s are"} bought from ${SN[k]}${t.text ? `: ${t.text}` : ""}${t.unpriced ? `; ${t.unpriced} of them without a price` : ""}`)}">${t.lines ? `<b class="mono">${esc(t.text || "—")}</b><div class="muted">${t.lines} line${t.lines === 1 ? "" : "s"}${unp(t.unpriced)}</div>` : `<span class="muted">—</span>`}</td>`; }
        if (k === "total") return `<td class="n mono k-total"><b>${esc(all.text || "—")}</b>${all.unpriced ? `<div class="bad">${all.unpriced} unpriced</div>` : ""}</td>`;
        // the empty cells take their column's classes, so a narrow panel hides them with it
        return `<td class="k-${k}${k === "price" ? " bom-pr" : k === "load" ? " bom-load" : ""}"></td>`;
      };
      return `<tfoot><tr class="bom-total"><td class="bom-x"></td>${cols.map(cell).join("")}</tr></tfoot>`;
    }
    // a line no shop's search can find (valves, speakers, boards, chassis parts): no Find or Search on it
    const unsold = r => !!(r.socket || (root.BomFind && BomFind.query(r).skip));
    // a shop's column says where its key goes, while there is none
    const noKey = k => (k === "dk" && root.PartSearch && !PartSearch.ready()) || (k === "mouser" && root.MouserSearch && !MouserSearch.ready());
    // the line has something at the shop: its number, a price, a suggestion, or the shop is picked
    function shopHas(r, k) {
      if (r.socket) return false;
      if (r.shop === k || (r.offer && r.offer[k]) || (k === "dk" ? r.dk : k === "mouser" ? r.mouser : r.lcsc)) return true;
      const f = found.get(lineKey(r));
      return !!(f && (k === "dk" ? !r.partno && f.cands && f.cands.length : k === "mouser" ? f.mo && f.mo.cand : lcBest(r)));
    }
    // LCSC's own search page for a line (its whole catalogue): for what JLCPCB does not stock
    const lcLinkOf = r => { const q = BomFind.query(r); return BomFind.lcscLink(q, r.partno || ""); };
    // a Mouser candidate's record, as the Mouser # column keeps it (with the reasons it was picked)
    const moRec = c => Object.assign({}, c.rec, { why: c.why, bad: !!c.bad });
    // why the best found does not quite fit: its first warning ("TO-126, the board has SOT-223")
    const badWhy = why => { const w = (why || []).find(x => !x[0] && !/stock|Active|no price|few left/i.test(x[1])) || (why || []).find(x => !x[0]); return w ? w[1] : "check it"; };
    // "best" changed (BOM options ▾ → Best part): every line's parts found, in the new order
    function setPrefer(p) {
      bomOpts.prefer = BomFind.setPrefer(p); saveBomOpts();
      found.forEach(f => {
        if (!f) return;
        BomFind.rescore(f.cands);
        if (f.lc && f.lc.cands) BomFind.rescore(f.lc.cands);
        if (f.mo && f.mo.cands && f.mo.cands.length) { BomFind.rescore(f.mo.cands); f.mo.cand = moRec(f.mo.cands[0]); }
      });
      renderBom();
      const P = { balanced: "balanced: in production, in stock, then the price", price: "the cheapest of the parts in stock", stock: "the deepest stock (lines you can buy again later)", basic: "JLCPCB basic parts first (no loading fee at assembly)" };
      say("ok", `Best part now means ${P[bomOpts.prefer]}${found.size ? ": the parts found are in the new order" : ""}`);
    }
    // ---- Choose shops: which shop each line is bought from, for the lowest bill ----
    // what each shop would sell the line for: its own number on the line (with the shop's price), else the
    // best part Find found there. Only shops with enough in stock (or stock not said) count.
    // a best part that does not quite fit (⚠ on the line) is no offer until the user takes it
    function offersOf(r) {
      const f = found.get(lineKey(r)) || {}, out = {}, enough = st => st === null || st === undefined || st >= r.need;
      if (r.offer.dk && enough(r.stock)) out.dk = { cost: r.offer.dk.cost, cur: r.offer.dk.cur, unit: r.offer.dk.unit, own: true };
      else if (!r.partno && f.cands && f.cands[0] && !f.cands[0].bad && f.cands[0].cost && enough(f.cands[0].f.stock)) { const c = f.cands[0]; out.dk = { cost: c.cost.cost, cur: c.price.cur, unit: c.cost.unit, cand: c, no: c.f.mpn }; }
      if (r.offer.mouser && enough(r.mo && r.mo.stock)) out.mouser = { cost: r.offer.mouser.cost, cur: r.offer.mouser.cur, unit: r.offer.mouser.unit, own: true };
      else if (!r.mouser && f.mo && f.mo.cand && !f.mo.cand.bad && +f.mo.cand.unit > 0 && enough(f.mo.cand.stock)) { const m = f.mo.cand, buy = Math.max(r.need, +m.min || 0); out.mouser = { cost: m.unit * buy, cur: m.cur || "USD", unit: m.unit, cand: m, no: m.no }; }
      if (r.offer.lcsc && enough(r.lc && r.lc.stock)) out.lcsc = { cost: r.offer.lcsc.cost, cur: "USD", unit: r.offer.lcsc.unit, own: true };
      else { const lb = lcBest(r); if (lb && !lb.bad && lb.cost && lb.f.stock !== null && lb.f.stock >= r.need) out.lcsc = { cost: lb.cost.cost, cur: "USD", unit: lb.cost.unit, cand: lb, no: lb.f.lcsc }; }
      return out;
    }
    const SHIP0 = { dk: { cost: 0, free: 0, min: 0 }, mouser: { cost: 0, free: 0, min: 0 }, lcsc: { cost: 0, free: 0, min: 0 } };
    const shipOf = () => { const s = bomOpts.ship || {}; return { dk: Object.assign({}, SHIP0.dk, s.dk), mouser: Object.assign({}, SHIP0.mouser, s.mouser), lcsc: Object.assign({}, SHIP0.lcsc, s.lcsc) }; };
    const SHOPN = { dk: "DigiKey", mouser: "Mouser", lcsc: "LCSC" };
    const PLANS = [["cheapest", "Cheapest per line", "Each line from the shop that sells it for less (shipping not weighed)"], ["fewest", "Lowest bill with shipping", "The set of shops with the lowest bill, shipping and minimum orders counted: usually fewer shops"], ["dk", "DigiKey only", ""], ["mouser", "Mouser only", ""], ["lcsc", "LCSC only", ""]];
    function openShopsDialog() {
      const m = document.getElementById("shops-modal");
      if (!m) return;
      // lines no shop's search sells (valves, sockets, chassis parts) count only with a number typed on them
      const bom = bomData(), rows = bom.rows.filter(r => !unsold(r) || r.partno || r.lcsc || r.mouser || r.dk), unsoldN = bom.rows.length - rows.length;
      const keepBox = document.getElementById("shops-keep"), body = document.getElementById("shops-plans"), note = document.getElementById("shops-note");
      if (bomOpts.shopsKeep === undefined) bomOpts.shopsKeep = true;
      keepBox.checked = !!bomOpts.shopsKeep;
      let mode = bomOpts.shopsPlan || "fewest", plans = {};
      // the shipping fields: what each shop charges, typed once (kept in this browser)
      const ship = shipOf();
      m.querySelectorAll("[data-ship]").forEach(inp => { const [k, f] = inp.dataset.ship.split("."); inp.value = ship[k][f] || ""; });
      const lines = () => rows.map(r => ({ key: lineKey(r), keep: keepBox.checked && r.shopPicked ? r.shop : "", offers: offersOf(r), r }));
      const draw = () => {
        const L = lines(), sh = shipOf(), money = (v, c) => BomLib.money(v, c);
        plans = {};
        PLANS.forEach(([k]) => { plans[k] = BomLib.planShops(L, sh, k); });
        const none = L.filter(l => !Object.keys(l.offers).length).length;
        const hasShip = ["dk", "mouser", "lcsc"].some(k => sh[k].cost > 0 || sh[k].min > 0);
        if (!PLANS.some(([k]) => plans[k].covered)) mode = mode || "fewest";
        body.innerHTML = PLANS.map(([k, t, tip]) => {
          const p = plans[k], used = Object.keys(p.shops), dis = !p.covered;
          // a choice that cannot buy anything says why
          const why = dis ? (noKey(k) ? `no ${SHOPN[k]} key: add it in BOM options ▾` : SHOPN[k] ? `no ${SHOPN[k]} prices yet: Find part numbers` : "no prices yet: Find part numbers") : "";
          const per = dis ? `<small class="muted">${esc(why)}</small>` : esc(used.map(s => `${SHOPN[s]} ${p.shops[s].lines}`).join(" · "));
          const shipT = used.reduce((a, s) => a + p.shops[s].ship + p.shops[s].topUp, 0);
          return `<tr class="${k === mode ? "on" : ""}${dis ? " dis" : ""}" title="${esc(tip)}"><td><input type="radio" name="shops-plan" value="${k}" id="shops-p-${k}" ${k === mode ? "checked" : ""} ${dis ? "disabled" : ""}></td>
            <td><label for="shops-p-${k}">${esc(t)}</label>${k === "fewest" && !hasShip ? `<br><small class="muted">type shipping below to compare</small>` : ""}</td><td>${per}</td>
            <td class="n mono">${dis ? "—" : esc(money(p.total - shipT, p.cur))}</td><td class="n mono">${dis || !shipT ? `<span class="muted">—</span>` : esc(money(shipT, p.cur))}</td>
            <td class="n mono">${dis ? "—" : p.missing.length ? `<span title="${esc(`Not the whole bill: ${p.missing.length} line${p.missing.length === 1 ? " this choice cannot buy is" : "s this choice cannot buy are"} not in it`)}">${esc(money(p.total, p.cur))}</span><br><small class="warn">without ${p.missing.length} line${p.missing.length === 1 ? "" : "s"}</small>` : `<b>${esc(money(p.total, p.cur))}</b>`}</td>
            <td class="n">${p.missing.length ? `<span class="warn" title="No price with enough stock at this choice's shops: these lines stay as they are">${p.missing.length} line${p.missing.length === 1 ? "" : "s"}</span>` : `<span class="muted">none</span>`}</td></tr>`;
        }).join("");
        const choose = k => { mode = k; bomOpts.shopsPlan = mode; saveBomOpts(); draw(); const b = document.getElementById("shops-p-" + k); if (b) b.focus(); };
        body.querySelectorAll('input[name="shops-plan"]').forEach(b => b.addEventListener("change", () => choose(b.value)));
        // a click anywhere on a choice's row picks it
        body.querySelectorAll("tr:not(.dis)").forEach(tr => tr.addEventListener("click", e => { const b = tr.querySelector("input"); if (b && e.target !== b && b.value !== mode) choose(b.value); }));
        const p0 = plans.cheapest, sk = p0.skipped;
        note.innerHTML = [
          `${L.length} line${L.length === 1 ? "" : "s"}: each shop counts with its own number on the line, else the best part Find part numbers found there, if it has enough in stock.`,
          none ? `<span class="warn">${none} line${none === 1 ? " has" : "s have"} no price at any shop</span>: Find part numbers first (or type the numbers); ${none === 1 ? "it stays" : "they stay"} as ${none === 1 ? "it is" : "they are"}.` : "",
          unsoldN ? `${unsoldN} line${unsoldN === 1 ? "" : "s"} no shop's search sells (valves, sockets, chassis parts) ${unsoldN === 1 ? "is" : "are"} left out.` : "",
          sk ? `<span class="warn">${sk} price${sk === 1 ? " is" : "s are"} in another currency than ${esc(p0.cur)}, not compared</span>: set DigiKey's currency to ${esc(p0.cur)} (BOM options ▾ → DigiKey key and currency…).` : ""
        ].filter(Boolean).join(" ");
        const ap = document.getElementById("btn-shops-apply"), p = plans[mode];
        ap.disabled = !p || !p.covered;
        ap.textContent = p && p.covered ? `Apply: ${money(p.total, p.cur)}` : "Apply";
      };
      keepBox.onchange = () => { bomOpts.shopsKeep = keepBox.checked; saveBomOpts(); draw(); };
      m.querySelectorAll("[data-ship]").forEach(inp => { inp.oninput = () => { const [k, f] = inp.dataset.ship.split("."), s = Object.assign({}, bomOpts.ship); s[k] = Object.assign({}, SHIP0[k], s[k], { [f]: Math.max(0, +inp.value || 0) }); bomOpts.ship = s; saveBomOpts(); draw(); }; });
      draw();
      // closed, the focus goes back where it was (the Total row's button or the options menu)
      const back = document.activeElement, close = () => { m.hidden = true; m.onkeydown = null; if (back && back.isConnected && back.focus) back.focus(); };
      document.getElementById("btn-shops-cancel").onclick = close;
      document.getElementById("btn-shops-apply").onclick = () => { const p = plans[mode]; close(); applyPlan(lines(), p, PLANS.find(x => x[0] === mode)[1]); };
      m.onkeydown = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
      m.hidden = false;
      const first = body.querySelector('input[name="shops-plan"]:checked') || body.querySelector('input[name="shops-plan"]:not([disabled])');
      if (first) first.focus();
    }
    // the plan on the parts: each line's shop picked, and the shop's number put in its column when it came from Find
    function applyPlan(L, p, name) {
      let n = 0;
      L.forEach(l => {
        const k = p.pick[l.key];
        if (!k) return;
        const comps = S.comps.filter(c => l.r.ids.includes(c.id)), o = l.offers[k];
        if (!comps.length || !o) return;
        if (o.cand && k === "dk" && window.PartSearch) { PartSearch.apply(comps, o.cand.prod, true); comps.forEach(c => { delete c.params.dkpn; }); }
        if (o.cand && k === "lcsc") { const lc = o.cand, rec = { no: lc.f.lcsc, mpn: lc.f.mpn, stock: lc.f.stock, unit: lc.f.price, basic: lc.f.basic, url: lc.f.url, at: new Date().toISOString().slice(0, 10) }; comps.forEach(c => { c.params.lcsc = lc.f.lcsc; c.params.lcscRec = Object.assign({}, rec); }); }
        if (o.cand && k === "mouser") { const rec = Object.assign({}, o.cand); delete rec.why; comps.forEach(c => { c.params.mouser = rec.no; c.params.mouserRec = Object.assign({}, rec); }); }
        comps.forEach(c => { c.params.shop = k; });
        n++;
      });
      if (!n) return;
      commit(); renderBom(); updateInspector();
      const used = Object.keys(p.shops).map(k => `${SHOPN[k]} ${p.shops[k].lines}`).join(", ");
      say(p.missing.length ? "warn" : "ok", `${name}: ${n} line${n === 1 ? "" : "s"} bought from ${used}, ${BomLib.money(p.total, p.cur)} with shipping${p.missing.length ? `; ${p.missing.length} line${p.missing.length === 1 ? "" : "s"} left as ${p.missing.length === 1 ? "it was" : "they were"} (no shop with a price and stock)` : ""} (Undo takes it back)`);
    }
    // The shops side by side in a line's details: each one's number (on the line, or the best Find found),
    // stock and price for all the boards, the cheapest marked; Buy here picks the shop for the line
    function compareShops(r, i, f) {
      if (r.socket) return "";
      const need = r.need, money = (v, cur) => BomLib.money(v, cur, true), money2 = (v, cur) => BomLib.money(v, cur);
      const lb = lcBest(r), best = !r.partno && f && f.cands && f.cands[0], mo = !r.mouser && f && f.mo && f.mo.cand;
      const rowsOf = [
        ["dk", r.offer.dk ? { no: r.dk || r.partno, stock: r.mpn && r.mpn.price ? r.mpn.price.stock : null, at: r.offer.dk, on: true } : best && best.cost ? { no: best.f.mpn, stock: best.f.stock, at: { unit: best.cost.unit, cost: best.cost.cost, buy: best.cost.buy, cur: best.price.cur }, sugg: true } : null],
        ["mouser", r.offer.mouser ? { no: r.mouser, stock: r.mo ? r.mo.stock : null, at: r.offer.mouser, on: true } : mo && mo.unit ? { no: mo.no, stock: mo.stock, at: { unit: mo.unit, buy: Math.max(need, mo.min || 1), cost: mo.unit * Math.max(need, mo.min || 1), cur: mo.cur }, sugg: true } : null],
        ["lcsc", r.offer.lcsc ? { no: r.lcsc, stock: r.lc ? r.lc.stock : null, at: r.offer.lcsc, on: true } : lb && lb.cost ? { no: lb.f.lcsc, stock: lb.f.stock, at: { unit: lb.cost.unit, cost: lb.cost.cost, buy: lb.cost.buy, cur: "USD" }, sugg: true } : null]
      ].filter(x => x[1]);
      if (rowsOf.length < 2) return "";
      // the cheapest for the boards, among the shops in the same currency as the line's own
      const cur0 = rowsOf[0][1].at.cur, same = rowsOf.every(([, x]) => x.at.cur === cur0);
      const low = same ? Math.min(...rowsOf.map(([, x]) => x.at.cost)) : null;
      const tr = rowsOf.map(([k, x]) => {
        const lowSt = x.stock !== null && x.stock !== undefined && x.stock < need, cheap = low !== null && x.at.cost === low;
        return `<tr class="${r.shop === k ? "on" : ""}"><td>${SHOPN[k]}</td><td class="mono">${esc(x.no || "")}${x.sugg ? ` <small class="muted" title="Found, not on the line yet: Use puts it on">found</small>` : ""}</td>
          <td class="${lowSt ? "bad" : ""}">${x.stock === null || x.stock === undefined ? "<span class=\"muted\">not given</span>" : x.stock.toLocaleString("en-US")}</td>
          <td class="mono">${esc(money(x.at.unit, x.at.cur))}</td><td class="mono">${esc(money2(x.at.cost, x.at.cur))}${x.at.buy > need ? ` <small class="muted" title="${esc(`${need} needed; ${x.at.buy} is the least it sells`)}">× ${x.at.buy}</small>` : ""}${cheap ? ` <small class="ok">lowest</small>` : ""}</td>
          <td>${r.shop === k ? `<small class="muted">${r.shopPicked ? "bought here" : "bought here (the first shop with a price)"}</small>` : x.on ? `<button class="btn link" data-buy="${i}" data-shop="${k}" title="Buy this line from ${SHOPN[k]}: its price and order file (Undo takes it back)">Buy here</button>` : ""}</td></tr>`;
      }).join("");
      return `<div class="bom-cands bom-cmp"><div class="bom-cands-h">The shops side by side <small class="muted">(for ${need} part${need === 1 ? "" : "s"}: all the boards${same ? "" : "; prices in different currencies"})</small></div><table class="bom-cmp-t" aria-label="${esc(`Shops for ${r.refs}: number, stock and price`)}"><thead><tr><th>Shop</th><th>Number</th><th>Stock</th><th>Unit</th><th>For the boards</th><th></th></tr></thead><tbody>${tr}</tbody></table></div>`;
    }
    // the line opened (▸): LCSC number, package, DigiKey's data and price breaks, and the candidates Find found
    function detailRow(r, i, span) {
      const m = r.mpn, dk = m && m.price, f = found.get(lineKey(r)), money = (v, cur) => BomLib.money(v, cur, true);
      const facts = [];
      if (r.socket) facts.push(["Socket", esc(r.rating)]);
      facts.push(["Schematic", esc([r.desc, r.value, r.rating].filter(Boolean).join(" · "))]);
      if (r.sim) facts.push(["Simulated", `<span class="${r.warn ? "warn" : ""}">${esc(r.sim)}</span>`]);
      if (m && (m.known || m.text)) facts.push(["Package", `<span class="${m.warn && m.warn.length ? "warn" : ""}">${esc(PartNo.describe(m))}${(m.warn || []).map(w => `<br>⚠ ${esc(w)}`).join("")}</span>`]);
      if (m && m.desc) facts.push(["DigiKey says", esc(m.desc)]);
      if (r.status) facts.push(["Lifecycle", `<span class="${r.status === "Active" ? "" : "warn"}">${esc(r.status)}</span>`]);
      if (dk) facts.push(["Price breaks", esc(dk.breaks.map(([q, u]) => `${q}+ ${money(u, dk.cur)}`).join(" · ")) + (dk.dk ? ` <small class="muted">(${esc(dk.dk)}${dk.pack ? ", " + esc(dk.pack) : ""}, ${esc(dk.at)})</small>` : "")]);
      if (m && m.datasheet) facts.push(["Datasheet", `<a class="bom-src" href="${esc(m.datasheet)}" target="_blank" rel="noopener">PDF ↗</a>`]);
      let cands = compareShops(r, i, f);
      if (f && f.cands && f.cands.length) {
        cands += `<div class="bom-cands"><div class="bom-cands-h">Parts that fit, best first <small class="muted">(DigiKey, searched for “${esc(f.kw)}”)</small></div>` + f.cands.map((c, k) => `<div class="bom-cand${norm(c.f.mpn) === norm(r.partno) ? " used" : ""}">
          <span class="mono"><b>${esc(c.f.mpn)}</b></span> <span>${esc(c.f.maker)}</span>
          <span class="mono">${c.cost ? esc(money(c.cost.unit, c.price.cur)) + " × " + c.cost.buy : "no price"}</span>
          <span class="bom-why">${c.why.map(w => `<span class="${w[0] ? "ok" : "bad"}">${w[0] ? "✓" : "⚠"} ${esc(w[1])}</span>`).join("")}</span>
          ${c.f.url ? `<a class="bom-src" href="${esc(c.f.url)}" target="_blank" rel="noopener">DigiKey ↗</a>` : ""}
          ${norm(c.f.mpn) === norm(r.partno) ? `<small class="muted" title="This part is the line's Part number">in use: Part number</small>` : `<button class="btn" data-use="${i}" data-k2="${k}" title="Use this part on the line (Undo takes it back)">Use</button>`}</div>`).join("") + "</div>";
      } else if (f && f.skip) cands += `<div class="bom-cands muted">${esc(f.skip)}</div>`;
      else if (f && f.none) cands += `<div class="bom-cands muted">DigiKey found nothing that fits “${esc(f.kw)}”: type the number, or change the part's value or rating.</div>`;
      const lc = f && f.lc;
      if (lc && lc.cands && lc.cands.length) {
        cands += `<div class="bom-cands bom-lccands"><div class="bom-cands-h">At LCSC, in stock at JLCPCB <small class="muted">(jlcsearch, searched for “${esc(lc.kw)}”; LCSC numbers serve the LCSC order and JLCPCB's assembly)</small></div>` + lc.cands.map((c, k) => `<div class="bom-cand${c.f.lcsc === r.lcsc ? " used" : ""}">
          <span class="mono"><b>${esc(c.f.lcsc)}</b></span> <span class="mono">${esc(c.f.mpn)}</span>
          <span class="mono">${c.cost ? esc(usd(c.cost.unit)) : "no price"}</span>
          <span class="bom-why">${c.why.map(w => `<span class="${w[0] ? "ok" : "bad"}">${w[0] ? "✓" : "⚠"} ${esc(w[1])}</span>`).join("")}</span>
          <a class="bom-src" href="${esc(c.f.url)}" target="_blank" rel="noopener">LCSC ↗</a>
          ${c.f.lcsc === r.lcsc ? `<small class="muted" title="This part's number is the line's LCSC #">in use: LCSC #</small>` : `<button class="btn" data-uselc="${i}" data-k2="${k}" title="Put this LCSC number on the line${r.partno ? "" : ", with its maker's number"} (Undo takes it back)">Use</button>`}</div>`).join("") + "</div>";
      } else if (lc && (lc.none || lc.err)) cands += `<div class="bom-cands muted">${lc.err ? `LCSC search failed: ${esc(lc.err)}` : `JLCPCB has nothing in stock that fits${lc.kw ? ` “${esc(lc.kw)}”` : ""}: LCSC itself sells far more (most through-hole parts), ${lcLinkOf(r) ? `<a class="bom-src" href="${esc(lcLinkOf(r))}" target="_blank" rel="noopener" title="LCSC's own search for this line, in a new tab: type the C number you pick into the LCSC # box">search lcsc.com ↗</a>` : "search lcsc.com"} and type its C number.`}</div>`;
      // LCSC rows JLCPCB has none of now: LCSC's own catalogue is a click away
      else if (lc && lc.cands && !lc.cands.some(c => c.f.stock >= r.need) && lcLinkOf(r)) cands += `<div class="bom-cands muted">JLCPCB has none of these in stock now: <a class="bom-src" href="${esc(lcLinkOf(r))}" target="_blank" rel="noopener" title="LCSC's own search for this line, in a new tab">search lcsc.com ↗</a> for more.</div>`;
      const mo = f && f.mo;
      if (mo && mo.cands && mo.cands.length) {
        cands += `<div class="bom-cands bom-mocands"><div class="bom-cands-h">At Mouser, best first <small class="muted">(searched for “${esc(mo.kw)}”)</small></div>` + mo.cands.map((c, k) => `<div class="bom-cand${c.rec.no === r.mouser ? " used" : ""}">
          <span class="mono"><b>${esc(c.rec.no)}</b></span> <span class="mono">${esc(c.f.mpn)}</span> <span>${esc(c.f.maker)}</span>
          <span class="mono">${+c.rec.unit > 0 ? esc(money(c.rec.unit, c.rec.cur)) + " × " + Math.max(r.need, +c.rec.min || 0) : "no price"}</span>
          <span class="bom-why">${c.why.map(w => `<span class="${w[0] ? "ok" : "bad"}">${w[0] ? "✓" : "⚠"} ${esc(w[1])}</span>`).join("")}</span>
          ${c.rec.url ? `<a class="bom-src" href="${esc(c.rec.url)}" target="_blank" rel="noopener">Mouser ↗</a>` : ""}
          ${c.rec.no === r.mouser ? `<small class="muted" title="This part's number is the line's Mouser #">in use: Mouser #</small>` : `<button class="btn" data-usemo="${i}" data-k2="${k}" title="Put this Mouser number on the line (Undo takes it back)">Use</button>`}</div>`).join("") + "</div>";
      } else if (mo && mo.none && mo.kw) cands += `<div class="bom-cands muted">Mouser has nothing in stock that fits “${esc(mo.kw)}”.</div>`;
      const acts = r.socket ? "" : `<div class="bom-acts"><button class="btn" data-find="${i}" title="Search DigiKey and LCSC (JLCPCB's stock) for parts that fit this line: its value, the ratings it needs and the board's package">${r.partno ? "Find others" : f ? "Search again" : "Find part numbers"}</button>${r.partno && !(m && m.source === "DigiKey") ? ` <button class="btn" data-look="${i}" title="Look this number up on DigiKey">Look up</button>` : ""}</div>`;
      return `<tr class="bom-detail" data-d="${i}"><td></td><td colspan="${span - 1}"><dl class="bom-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>${acts}${cands}</td></tr>`;
    }
    const norm = s => String(s || "").toUpperCase().replace(/[\s\-./_]+/g, "");
    // Look up: one line's parts, or every line with a number not looked up yet. Without a key the
    // key dialog opens first.
    async function lookUp(rows) {
      if (!window.PartSearch) return;
      if (!PartSearch.ready()) { openKeyDialog(() => lookUp(rows)); return; }
      let ok = 0; const bad = [];
      for (const r of rows) {
        const comps = S.comps.filter(c => r.ids.includes(c.id));
        if (!comps.length) continue;
        setStatus("busy", `Looking up ${r.partno} on DigiKey…`);
        try { await PartSearch.lookUp(comps); ok++; } catch (e) { bad.push(`${r.partno}: ${e.message}`); if (/key|limit|sign-in/i.test(e.message)) break; }
      }
      commit(); renderBom(); updateInspector();
      setStatus(bad.length ? "warn" : "ok", bad.length ? bad.join("; ") : `Found ${ok} part${ok === 1 ? "" : "s"} on DigiKey: their package and size go to Board Design`);
    }
    // Find part numbers (bom-find.js): each line without a number (or the ones given) searched on
    // DigiKey by its value, the ratings it needs and its board package, in stock first; then LCSC
    // (JLCPCB's stock, through jlcsearch, no key) for its LCSC number: the very part DigiKey's best or
    // the line's own number names, else parts that fit. Without a DigiKey key only LCSC is searched.
    // What was found stays with the line until the circuit changes it.
    async function findParts(rows) {
      if (!window.BomFind) return;
      if (finding) return;
      const dk = !!(window.PartSearch && PartSearch.ready()), mk = !!(window.MouserSearch && MouserSearch.ready());
      rows = rows || bomData().rows.filter(r => !r.socket && (!r.partno || !r.lcsc || (mk && !r.mouser)));
      if (!rows.length) { setStatus("ok", "Every line has a part number and an LCSC number: ▸ → Find others on a line looks for alternatives"); return; }
      finding = { stop: false, done: 0, of: rows.length };
      renderBom();
      // LCSC: a line whose search fails does not stop the others; three failures in a row (the service is down) do
      let fits = 0, lcFits = 0, moFits = 0, skipped = 0, err = "", lcErr = "", moErr = "", lcFails = 0, lcRun = 0;
      for (const r of rows) {
        if (finding.stop) break;
        const q = BomFind.query(r), key = lineKey(r), was = found.get(key) || {};
        if (q.skip && !r.partno) { found.set(key, { skip: `Not searched: ${q.skip}` }); skipped++; finding.done++; renderBom(); continue; }
        const got = { lc: null };
        if (!r.partno && dk && !q.skip) {
          setStatus("busy", `Searching DigiKey for ${r.refs} (${finding.done + 1} of ${finding.of})…`);
          try {
            let cands = BomFind.rank(await PartSearch.search(q.keywords, null, { inStock: true }), q, r.need);
            if (!cands.length) cands = BomFind.rank(await PartSearch.search(q.keywords), q, r.need);
            Object.assign(got, cands.length ? { cands: cands.slice(0, 5), kw: q.keywords } : { none: true, kw: q.keywords });
            if (cands.length) fits++;
          } catch (e) { err = e.message; if (/key|limit|sign-in/i.test(e.message)) { found.set(key, Object.assign(was, got)); break; } }
        } else if (was.cands && !r.partno) Object.assign(got, { cands: was.cands, kw: was.kw });
        if (!r.lcsc && lcRun < 3) {
          setStatus("busy", `Searching LCSC for ${r.refs} (${finding.done + 1} of ${finding.of})…`);
          // by the line's own value, kind, rating and package; its part number (only one you typed or took
          // with Use, never a suggestion) is looked for as well, and comes first when JLCPCB has it
          got.lc = await BomFind.lcscSearch(q.skip ? null : q, r.need, r.partno || "");
          if (got.lc.err) { lcErr = lcErr || got.lc.err; lcFails++; lcRun++; } else lcRun = 0;
          if (got.lc.cands && got.lc.cands.length) lcFits++;
          if (!dk && !r.partno && !(got.lc.cands && got.lc.cands.length)) got.none = true;
        } else if (was.lc) got.lc = was.lc;
        // Mouser (with the user's key): the line's own part number exactly (one you typed or took with
        // Use), else by the line's own words (value, rating, kind), ranked like DigiKey's
        if (mk && !r.mouser && !moErr && (r.partno || !q.skip)) {
          setStatus("busy", `Searching Mouser for ${r.refs} (${finding.done + 1} of ${finding.of})…`);
          try {
            const own = r.partno ? MouserSearch.pick(await MouserSearch.byNumber(r.partno), r.partno, r.need) : null;
            if (own) got.mo = { cand: own, mpn: r.partno };
            else if (!q.skip) {
              const kw = BomFind.mouserKeywords(q), list = kw ? BomFind.rankMouser(await MouserSearch.byKeyword(kw), q, r.need, r.partno || "") : [];
              const fit = list.filter(c => c.rec).slice(0, 5);
              got.mo = fit.length ? { cand: moRec(fit[0]), cands: fit, kw, mpn: r.partno || "" } : { none: true, kw, mpn: r.partno || "" };
            } else got.mo = { none: true, mpn: r.partno };
            if (got.mo.cand) moFits++;
          } catch (e) { moErr = e.message; }
        }
        found.set(key, got);
        finding.done++; renderBom();
      }
      const stopped = finding.stop; finding = null; renderBom();
      const n = rows.length, s = n === 1 ? "" : "s";
      // short: what each shop found, what no shop sells, the next step
      const msg = `${stopped ? "Stopped. " : ""}Found for ${n} line${s}: ${[dk ? `DigiKey ${fits}` : "", mk ? `Mouser ${moFits}` : "", `LCSC ${lcFits}`].filter(Boolean).join(" · ")}${skipped ? `; ${skipped} no shop sells (valves, boards, chassis parts)` : ""}. Use all best takes the best of each` + (dk ? "" : ". Add your DigiKey key (BOM options ▾) to search DigiKey too");
      say(err || lcErr || moErr ? "warn" : "ok", err ? `Find part numbers stopped: ${err}` : lcErr ? `${msg}. LCSC search failed (${lcFails} line${lcFails === 1 ? "" : "s"}${lcRun >= 3 ? ", then stopped" : ""}): ${lcErr}` : moErr ? `${msg}. Mouser search failed: ${moErr}` : msg);
    }
    // found parts go on their lines: [line, DigiKey's candidate or null, LCSC's or null]. DigiKey's
    // brings the number, package, price, stock and lifecycle; LCSC's the LCSC number (and the maker's
    // number on a line with none). One Undo step for all.
    function useParts(list, left) {
      let n = 0, nl = 0, nm = 0;
      list.forEach(([r, c, lc, mo]) => {
        const comps = S.comps.filter(k => r.ids.includes(k.id));
        if (!comps.length) return;
        if (c && window.PartSearch) { PartSearch.apply(comps, c.prod, true); comps.forEach(k => { delete k.params.dkpn; }); n++; }
        if (lc) {
          // what LCSC said, kept for the line's stock and price, and the maker's number it stands for
          const rec = { no: lc.f.lcsc, mpn: lc.f.mpn, stock: lc.f.stock, unit: lc.f.price, basic: lc.f.basic, url: lc.f.url, at: new Date().toISOString().slice(0, 10) };
          comps.forEach(k => { k.params.lcsc = lc.f.lcsc; k.params.lcscRec = Object.assign({}, rec); }); nl++;
        }
        // each shop's number goes in its own column: the Part number only ever takes the part Use picked in it
        if (mo) { const rec = Object.assign({}, mo); delete rec.why; delete rec.bad; comps.forEach(k => { k.params.mouser = mo.no; k.params.mouserRec = Object.assign({}, rec); }); nm++; }
      });
      const wait = left ? `${left} suggestion${left === 1 ? "" : "s"} left for you to check (⚠ on the line: another package, lead pitch or a reel)` : "";
      if (!n && !nl && !nm) { if (wait) say("warn", wait); return; }
      commit(); renderBom(); updateInspector();
      const both = n + nl + nm === 1 ? "it" : "them";
      say(left ? "warn" : "ok", [n ? `${n} part number${n === 1 ? "" : "s"} put on the BOM from DigiKey, with their package, price and stock` : "", nm ? `${nm} Mouser number${nm === 1 ? "" : "s"}` : "", nl ? `${nl} LCSC number${nl === 1 ? "" : "s"} (for the LCSC order and JLCPCB's assembly)` : ""].filter(Boolean).join("; ") + ` (Undo takes ${both} back)` + (wait ? `; ${wait}` : ""));
    }
    function openMouserDialog() {
      const m = document.getElementById("mo-modal"), inp = document.getElementById("mo-key");
      inp.value = MouserSearch.key(); m.hidden = false; inp.focus();
      document.getElementById("btn-mo-save").onclick = () => { MouserSearch.setKey(inp.value); m.hidden = true; renderBom(); setStatus("ok", MouserSearch.ready() ? "Mouser key saved: Find part numbers now fills the Mouser # column" : "No Mouser key: Find part numbers skips Mouser"); };
      document.getElementById("btn-mo-cancel").onclick = () => { m.hidden = true; };
    }
    function openKeyDialog(then) {
      const m = document.getElementById("dk-modal"), c = PartSearch.config(), cur = document.getElementById("dk-cur");
      document.getElementById("dk-id").value = c.clientId; document.getElementById("dk-secret").value = c.clientSecret;
      if (cur) cur.value = c.currency;
      m.hidden = false; document.getElementById("dk-id").focus();
      document.getElementById("btn-dk-save").onclick = () => { PartSearch.setConfig(document.getElementById("dk-id").value, document.getElementById("dk-secret").value, cur ? cur.value : undefined); m.hidden = true; renderBom(); if (then && PartSearch.ready()) then(); };
      document.getElementById("btn-dk-cancel").onclick = () => { m.hidden = true; };
    }
    // the columns of the table on screen (the exports keep BomLib.COLUMNS): key, title, hint, sort value
    const VIEW = [
      ["refs", "Designators", "The parts on this line, as on the schematic", null],
      ["qty", "Qty", "How many on one board", r => r.qty],
      ["part", "Part", "Value, kind and rating; a capacitor's voltage rating is the first standard one at or above 1.25 × its simulated peak voltage", r => r.desc + " " + r.value],
      ["load", "Load", "Simulated worst case against the part's rating: dissipation, peak voltage, current. Green under 80 %, amber to 100 %, red over", r => (r.load || (r.sim ? 0 : -1))],
      ["partno", "Part number", "The maker's part number, its state (not checked, in stock, obsolete…) and what it says the part is: package, size, lead spacing. Board Design takes this footprint", r => r.partno || "￿"],
      ["dk", "DigiKey #", "DigiKey's own number for the part, its stock and price: the DigiKey order file takes it", r => r.dk || "￿"],
      ["mouser", "Mouser #", "Mouser's own number for the part, its stock and price: the Mouser order file takes it", r => r.mouser || "￿"],
      ["lcsc", "LCSC #", "JLCPCB's stock number (the same at LCSC), its stock and price: the LCSC order file and JLCPCB's assembly take it", r => r.lcsc || "￿"],
      ["price", "Unit price", "The price of one part at the quantity bought for all the boards, from the shop the line is bought from (the circle in the DigiKey #, Mouser # and LCSC # columns; not picked: the first shop with a price), or your own typed in (saved with the circuit). One shop per line: no other shop's price stands in", r => (r.unitPrice === null ? Infinity : r.unitPrice)],
      ["total", "Line total", "Unit price × the quantity bought: the line's parts times the boards, or the shop's minimum order when that is more (marked *). The total row adds up each shop's lines and the whole bill", r => (r.lineCost === null ? Infinity : r.lineCost)]
    ];
    // the shops' columns can be hidden (options menu); every column's width can be dragged (its
    // header's right edge), remembered in this browser; a double-click there sets it back
    const shownCols = () => VIEW.filter(v => !["dk", "mouser", "lcsc"].includes(v[0]) || (bomOpts.cols || {})[v[0]] !== false);
    function applyWidths() {
      let st = document.getElementById("bom-widths");
      if (!st) { st = document.createElement("style"); st.id = "bom-widths"; document.head.appendChild(st); }
      const w = bomOpts.widths || {};
      st.textContent = Object.keys(w).filter(k => w[k] > 0).map(k => `#bom-table .k-${k} { width: ${w[k]}px; min-width: ${w[k]}px; max-width: ${w[k]}px; overflow: hidden; }`).join("\n");
    }
    function bindResize(table) {
      table.querySelectorAll(".bom-rs").forEach(h => {
        const k = h.dataset.rs, th = h.closest("th");
        h.addEventListener("click", e => e.stopPropagation());
        h.addEventListener("dblclick", e => { e.stopPropagation(); if (bomOpts.widths) delete bomOpts.widths[k]; saveBomOpts(); applyWidths(); });
        h.addEventListener("pointerdown", e => {
          e.preventDefault(); e.stopPropagation();
          const x0 = e.clientX, w0 = th.getBoundingClientRect().width;
          h.setPointerCapture(e.pointerId); th.classList.add("sizing"); sizing = true;
          // each step is saved at once, so the width is kept however the drag ends
          const move = ev => { bomOpts.widths = Object.assign({}, bomOpts.widths, { [k]: Math.round(Math.max(36, Math.min(900, w0 + ev.clientX - x0))) }); applyWidths(); saveBomOpts(); };
          let done = false;
          const up = () => { if (done) return; done = true; sizing = false; h.removeEventListener("pointermove", move); th.classList.remove("sizing"); saveBomOpts(); if (bomStale) setTimeout(renderBom, 0); };
          // lostpointercapture also ends a drag whose table was rebuilt under it (a simulation finishing)
          h.addEventListener("pointermove", move); ["pointerup", "pointercancel", "lostpointercapture"].forEach(t => h.addEventListener(t, up, { once: true }));
        });
        // the keyboard: ← → by 10 px
        h.addEventListener("keydown", e => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault(); const w0 = th.getBoundingClientRect().width; bomOpts.widths = Object.assign({}, bomOpts.widths, { [k]: Math.round(Math.max(36, w0 + (e.key === "ArrowRight" ? 10 : -10))) }); saveBomOpts(); applyWidths(); });
      });
    }
    function renderBom() {
      const host = document.getElementById("bom");
      if (!host || host.hidden || bomOpts.tab !== "bom") return;
      // don't rebuild under a part number being typed; catch up when it loses focus
      const a = document.activeElement;
      if (a && a.tagName === "INPUT" && a.type !== "radio" && host.contains(a) && a.closest("#bom-table")) { bomStale = true; return; }
      // nor under a column's edge being dragged (a simulation ending would take the handle away mid-drag)
      if (sizing) { bomStale = true; return; }
      bomStale = false;
      const bom = bomData(), table = document.getElementById("bom-table");
      const parts = bom.rows.reduce((n, r) => n + r.qty, 0);
      // a line whose number was typed since drops what Find found for it
      bom.rows.forEach(r => { const f = found.get(lineKey(r)); if (f && f.cands && r.partno && !f.cands.some(c => norm(c.f.mpn) === norm(r.partno))) found.delete(lineKey(r)); });
      // short notes, so the dock's head keeps its width (and its lines) while a simulation runs
      const cnt = document.getElementById("bom-count"), simNote = !S.sim.result ? ["not simulated", "Simulate for the Load column"] : S.sim.busy || S.sim.pending ? ["simulating…", "Load shows the last simulation; a new one is running"] : null;
      const tot = BomLib.totals(bom.rows), money = tot.text ? ` · ${tot.text}` + (bom.boards > 1 ? ` for ${bom.boards} boards` : "") + (tot.unpriced ? ` (${tot.unpriced} unpriced)` : "") : "";
      const own = bom.rows.filter(r => !r.socket), numbered = own.filter(r => r.partno).length;
      cnt.textContent = bom.rows.length ? `${bom.rows.length} lines · ${parts} parts · ${numbered} of ${own.length} with part numbers` + money + (simNote ? " · " + simNote[0] : "") : "";
      cnt.title = bom.rows.length ? [`${numbered} of ${own.length} lines have a maker's part number`, simNote ? simNote[1] : "", tot.text ? `What the parts cost for ${bom.boards} board${bom.boards === 1 ? "" : "s"}, at the quantity bought` + (tot.unpriced ? `; ${tot.unpriced} line${tot.unpriced === 1 ? " has" : "s have"} no price yet (Find part numbers, or type a price)` : "") : ""].filter(Boolean).join(". ") : "";
      // the bar above the table: filter chips with their counts, the search box, Find's progress and Use all best
      const bar = document.getElementById("bom-bar"), chips = document.getElementById("bom-chips");
      if (bar) bar.hidden = !bom.rows.length;
      if (chips) {
        if (!FILTERS.some(x => x[0] === bomOpts.filter)) bomOpts.filter = "all";
        chips.innerHTML = FILTERS.map(([k, t, fn, tip, show]) => { const n = bom.rows.filter(fn).length; return k !== "all" && bomOpts.filter !== k && (!n || (show && !show(bom.rows))) ? "" : `<button class="bom-fchip${bomOpts.filter === k ? " on" : ""}${k !== "all" && n ? " " + k : ""}" data-f="${k}" aria-pressed="${bomOpts.filter === k}" title="${esc(tip)}">${t} <span class="n">${n}</span></button>`; }).join("");
        chips.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { bomOpts.filter = b.dataset.f; saveBomOpts(); renderBom(); }));
      }
      const fb = document.getElementById("bom-findbar");
      if (fb) {
        const ready = bom.rows.filter(r => { const f = found.get(lineKey(r)) || {}; return (!r.partno && f.cands) || lcBest(r) || (!r.mouser && f.mo && f.mo.cand); });
        const any = [...found.values()].some(f => f && (f.cands || f.lc || f.mo || f.none || f.skip));
        fb.innerHTML = finding ? `<span class="spin" aria-hidden="true"></span> Searching: ${finding.done} of ${finding.of} <button class="btn" id="btn-bom-stop" title="Stop searching; what was found so far stays">Stop</button>`
          : (ready.length ? `<button class="btn primary" id="btn-bom-useall" title="Put the best part found on each of these lines, each shop's in its own column: DigiKey's in Part number (with its package, price and stock), Mouser's in Mouser #, LCSC's in LCSC # (one Undo takes them all back)">Use all best (${ready.length})</button>` : "")
            + (any ? ` <button class="btn" id="btn-bom-clear" title="Clear what Find part numbers found on every line: the suggestions go, the numbers already on the lines stay">Clear results</button>` : "");
        const sb = document.getElementById("btn-bom-stop"); if (sb) sb.onclick = () => { if (finding) finding.stop = true; };
        const ub = document.getElementById("btn-bom-useall"); if (ub) ub.onclick = () => {
          // a best part that does not quite fit (another package, lead pitch, sold by the reel…) waits for the user
          let left = 0; const ok = c => (c && c.bad ? (left++, null) : c || null);
          const list = ready.map(r => { const f = found.get(lineKey(r)); return [r, ok(!r.partno && (f.cands || [])[0]), ok(lcBest(r)), ok(!r.mouser && f.mo ? f.mo.cand : null)]; });
          useParts(list, left);
        };
        const cb = document.getElementById("btn-bom-clear"); if (cb) cb.onclick = () => { found.clear(); renderBom(); say("ok", "Search results cleared: the numbers on the lines stay (Find part numbers searches again)"); };
      }
      const fbtn = document.getElementById("btn-bom-find"); if (fbtn) fbtn.disabled = !!finding || !bom.rows.length;
      if (!bom.rows.length) { table.innerHTML = `<tbody><tr><td class="bom-empty">No parts yet. Place resistors, capacitors, tubes, transformers… and they are listed here, with their part numbers, prices and the simulated load on each.</td></tr></tbody>`; return; }
      // filter, search, order
      const fl = FILTERS.find(x => x[0] === bomOpts.filter), qs = (document.getElementById("bom-search") || {}).value || "", words = qs.toLowerCase().split(/\s+/).filter(Boolean);
      const hay = r => [r.refs, r.refList.join(" "), r.desc, r.value, r.rating, r.partno, r.lcsc, r.dk, r.mouser, r.maker, r.mpn ? PartNo.describe(r.mpn) : ""].join(" ").toLowerCase();
      let rows = bom.rows.map((r, i) => ({ r, i })).filter(({ r }) => fl[2](r) && words.every(w => hay(r).includes(w)));
      const so = VIEW.find(v => v[0] === bomOpts.sort) || VIEW[0], dir = bomOpts.dir === "desc" ? -1 : 1;
      if (so[3]) rows.sort((x, y) => { const p = so[3](x.r), q = so[3](y.r); return (p < q ? -1 : p > q ? 1 : x.i - y.i) * dir; });
      else if (dir < 0) rows.reverse();
      const cols = shownCols(), span = cols.length + 1;
      // a shop with no key whose column is empty (no number, suggestion or price on any line) steps aside first on a
      // narrow panel; LCSC needs no key, so its column stays for typing a number
      ["dk", "mouser"].forEach(k => table.classList.toggle("no-" + k, noKey(k) && !bom.rows.some(r => shopHas(r, k))));
      // the header's hint shows as the app's own tooltip (no title too: two tips at once)
      const head = `<thead><tr><th class="bom-x" aria-label="Open" data-hint=""></th>${cols.map(([k, t, tip]) => { const on = so[0] === k, as = on ? (dir > 0 ? "ascending" : "descending") : "none"; return `<th class="c-${k} k-${k}${["qty", "price", "total"].includes(k) ? " n" : ""}" aria-sort="${as}" data-hint="${esc(tip)}" data-hint-title="${esc(t)}"><button class="bom-sort${on ? " on" : ""}" data-sort="${k}">${t}${on ? `<span aria-hidden="true">${dir > 0 ? " ▲" : " ▼"}</span>` : ""}</button>${noKey(k) ? ` <button class="btn link bom-addkey" data-addkey="${k}" title="${esc(`Find part numbers searches ${k === "dk" ? "DigiKey" : "Mouser"} with your own free key: add it here`)}">add key</button>` : ""}<span class="bom-rs" data-rs="${k}" role="separator" aria-orientation="vertical" aria-label="Width of ${esc(t)}" tabindex="0"></span></th>`; }).join("")}</tr></thead>`;
      if (!rows.length) {
        table.innerHTML = head + `<tbody><tr><td class="bom-empty" colspan="${span}">No lines ${words.length ? `match “${esc(qs)}”` : ""}${words.length && fl[0] !== "all" ? " and " : ""}${fl[0] !== "all" ? `are in “${esc(fl[1])}”` : ""}. <button class="btn link" id="btn-bom-reset">Show all lines</button></td></tr></tbody>`;
        document.getElementById("btn-bom-reset").onclick = () => { bomOpts.filter = "all"; saveBomOpts(); const s = document.getElementById("bom-search"); if (s) s.value = ""; renderBom(); };
      } else {
        table.innerHTML = head + "<tbody>" + rows.map(({ r, i }) => {
          const k = lineKey(r), open = opened.has(k);
          return `<tr data-i="${i}" class="${r.ids.some(id => S.sel.comps.has(id)) ? "sel" : ""}${open ? " open" : ""}">
          <td class="bom-x"><button class="bom-exp" data-exp="${i}" aria-expanded="${open}" title="${open ? "Close the line's details" : "Open the line's details: LCSC number, package, price breaks, lifecycle and the parts Find found"}">${open ? "▾" : "▸"}</button></td>
          <td class="mono bom-refs">${esc(r.refs || (r.refList ? "for " + BomLib.compressRefs(r.refList.slice().sort(BomLib.refCmp)) : ""))}</td><td class="n">${r.qty}</td>
          <td class="bom-part" title="${esc([r.desc, r.value, r.rating].filter(Boolean).join(" · "))}"><b class="mono">${esc(r.value || r.desc)}</b><div class="bom-rating">${esc([r.value ? r.desc : "", r.rating].filter(Boolean).join(" · "))}</div></td>
          ${loadCell(r)}${pnCell(r, i)}${cols.filter(v => ["dk", "mouser", "lcsc"].includes(v[0])).map(v => shopCell(r, i, v[0])).join("")}${priceCells(r)}</tr>` + (open ? detailRow(r, i, span) : "");
        }).join("") + "</tbody>" + totalRow(bom, cols);
      }
      // each cell gets its column's class, for the widths
      table.querySelectorAll("tbody tr[data-i]").forEach(tr => [...tr.children].forEach((td, j) => { if (j && cols[j - 1]) td.classList.add("k-" + cols[j - 1][0]); }));
      applyWidths(); bindResize(table);
      table.querySelectorAll("[data-sort]").forEach(b => b.addEventListener("click", () => { const k = b.dataset.sort; if (bomOpts.sort === k || (!bomOpts.sort && k === "refs")) bomOpts.dir = bomOpts.dir === "desc" ? "asc" : "desc"; else { bomOpts.sort = k; bomOpts.dir = k === "load" || k === "total" || k === "price" ? "desc" : "asc"; } saveBomOpts(); renderBom(); }));
      table.querySelectorAll("[data-exp]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const k = lineKey(bom.rows[+b.dataset.exp]); if (opened.has(k)) opened.delete(k); else opened.add(k); renderBom(); }));
      table.querySelectorAll("[data-look]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); lookUp([bom.rows[+b.dataset.look]]); }));
      table.querySelectorAll("[data-find]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const r = bom.rows[+b.dataset.find]; opened.add(lineKey(r)); findParts([r]); }));
      table.querySelectorAll("[data-use]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const r = bom.rows[+b.dataset.use], f = found.get(lineKey(r)), c = f && f.cands ? f.cands[+(b.dataset.k2 || 0)] : null; if (c) useParts([[r, c, null, null]]); }));
      // the shops side by side: Buy here picks the line's shop
      table.querySelectorAll("[data-buy]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const r = bom.rows[+b.dataset.buy], k = b.dataset.shop; S.comps.forEach(c => { if (r.ids.includes(c.id)) c.params.shop = k; }); commit(); renderBom(); setStatus("ok", `${r.refs} bought from ${SHOPN[k]} (Undo takes it back)`); }));
      table.querySelectorAll("[data-addkey]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); if (b.dataset.addkey === "dk") openKeyDialog(); else openMouserDialog(); }));
      table.querySelectorAll("[data-choose]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); openShopsDialog(); }));
      table.querySelectorAll("[data-clear]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); found.delete(lineKey(bom.rows[+b.dataset.clear])); renderBom(); }));
      table.querySelectorAll("[data-usemo]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const r = bom.rows[+b.dataset.usemo], f = found.get(lineKey(r)); const c = f && f.mo ? (b.dataset.k2 !== undefined && f.mo.cands ? moRec(f.mo.cands[+b.dataset.k2]) : f.mo.cand) : null; if (c) useParts([[r, null, null, c]]); }));
      // the shop a line is bought from: the circle picks it for every part of the line; the picked one clicked again goes back to the first shop with a price
      table.querySelectorAll("input.bom-pick").forEach(b => {
        b.addEventListener("click", e => {
          e.stopPropagation();
          const r = bom.rows[+b.closest("tr").dataset.i], k = b.dataset.pick, clear = r.shopPicked && r.shop === k;
          S.comps.forEach(c => { if (r.ids.includes(c.id)) { if (clear) delete c.params.shop; else c.params.shop = k; } });
          commit();
        });
      });
      table.querySelectorAll("[data-uselc]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); const r = bom.rows[+b.dataset.uselc], f = found.get(lineKey(r)), c = f && f.lc && f.lc.cands ? f.lc.cands[+(b.dataset.k2 || 0)] : null; if (c) useParts([[r, null, c]]); }));
      // not looked up yet, looked up before prices were kept, or prices older than a week
      const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const all = document.getElementById("btn-bom-lookall"), todo = bom.rows.filter(r => r.partno && !r.socket && !(r.mpn && r.mpn.source === "DigiKey" && r.mpn.price && r.mpn.price.at >= week));
      if (all) { all.disabled = !todo.length; all.onclick = () => lookUp(todo); }
      // the table's header sits under the bar above it
      const box = table.parentElement;
      if (bar) table.style.setProperty("--bar-h", (bar.hidden ? 0 : bar.offsetHeight) + "px");
      // a new selection on the sheet scrolls its line into view and flashes it; the bar and the
      // header stick at the top, so the room for lines starts under them
      const sel = [...S.sel.comps].sort().join(), first = table.querySelector("tbody tr.sel");
      const barH = bar && !bar.hidden ? bar.offsetHeight : 0, headH = table.querySelector("thead") ? table.querySelector("thead").offsetHeight : 0;
      // the total row sticks at the foot: the room for lines ends above it (when there is room for both)
      const footH = table.querySelector("tfoot") && box.clientHeight - barH - headH - table.querySelector("tfoot").offsetHeight >= 40 ? table.querySelector("tfoot").offsetHeight : 0;
      const at = tr => barH + tr.offsetTop;      // the line's top in the scrolled box
      if (sel !== bomSelShown) {
        bomSelShown = sel;
        if (first) {
          const y = at(first), room = box.clientHeight - barH - headH - footH;
          if (y - barH - headH < box.scrollTop || y + first.offsetHeight > box.scrollTop + box.clientHeight - footH) box.scrollTop = Math.max(0, y - barH - headH - Math.max(0, room - first.offsetHeight) / 2);
          table.querySelectorAll("tbody tr.sel").forEach(tr => tr.classList.add("flash"));
          bomSelAt = { y: y - box.scrollTop, top: box.scrollTop };
        } else bomSelAt = null;
      } else if (first && bomSelAt && box.scrollTop === bomSelAt.top) {
        // lines above changed height (a new sim result): keep the selected line where it was, unless the list was scrolled since
        box.scrollTop = Math.max(0, at(first) - bomSelAt.y);
        bomSelAt.top = box.scrollTop;
      }
      table.querySelectorAll("tbody tr[data-i]").forEach(tr => {
        const r = bom.rows[+tr.dataset.i];
        tr.addEventListener("click", e => {
          if (e.target.tagName === "INPUT" || e.target.closest("a, button")) return;
          // select the line's parts on the sheet (a socket line selects its tubes)
          const ids = r.socket ? S.comps.filter(c => c.type === "tube" && r.refList.includes(String(c.label || "").replace(/\.\d+$/, ""))).map(c => c.id) : r.ids;
          S.sel.comps = new Set(ids); S.sel.wires.clear(); updateInspector(); render();
        });
      });
      table.querySelectorAll("tbody tr").forEach(tr => {
        const r = bom.rows[+(tr.dataset.i || tr.dataset.d)];
        tr.querySelectorAll("input:not(.bom-pick)").forEach(inp => {
          const k = inp.dataset.k || "partno";
          // a price: a number ("0,12" and "$0.12" too); cleared, or 0, goes back to DigiKey's
          const norm = v => (k === "lcsc" ? v.toUpperCase() : k === "dkpn" || k === "mouser" ? v.toUpperCase() : k === "price" ? (+v.replace(",", ".").replace(/[^\d.eE+-]/g, "") > 0 ? +v.replace(",", ".").replace(/[^\d.eE+-]/g, "") : "") : v);
          inp.addEventListener("change", () => { const v = norm(inp.value.trim()); S.comps.forEach(c => { if (r.ids.includes(c.id)) { if (v) c.params[k] = v; else if (k === "lcsc" || k === "price" || k === "dkpn" || k === "mouser") delete c.params[k]; else c.params[k] = ""; } }); bomStale = false; inp.blur(); commit(); });
          inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); else if (e.key === "Escape") { inp.value = k === "price" ? (r.own || "") : k === "dkpn" ? (r.dkOwn ? r.dk : "") : r[k]; inp.blur(); } });
          inp.addEventListener("blur", () => { if (bomStale) setTimeout(renderBom, 0); });
          inp.addEventListener("click", e => e.stopPropagation());
        });
      });
    }
    // The panel under the sheet has tabs: the bill of materials, the Checks (renderChecks in
    // cad-app.js) and the tolerance runs (cad-tolerance.js). showDock(tab) opens it on a tab, showDock(null) closes it. toggleBom(on, tab):
    // B and the View menu's ticks; a tab that is already showing closes the panel, another tab
    // is brought forward.
    let dock = null;
    function showDock(tab) {
      const host = document.getElementById("bom");
      // in a window of its own: shutting it puts it back (shut); a tab asked for brings the window up
      if (dock && dock.isOut()) { if (!tab) { dock.dockBack(false); return; } }
      bomOpts.open = !!tab; if (tab) bomOpts.tab = tab; saveBomOpts();
      host.hidden = !bomOpts.open; bomSelShown = "";
      host.querySelectorAll("[data-tab]").forEach(t => {
        const on = t.dataset.tab === bomOpts.tab;
        t.classList.toggle("active", on); t.setAttribute("aria-selected", String(on));
        document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
      });
      host.querySelectorAll(".bom-tools").forEach(el => { el.hidden = !el.dataset.for.split(" ").includes(bomOpts.tab); });
      if (dock) { dock.title(); if (dock.isOut()) dock.focus(); }
      cmds.sync(); renderBom(); renderChecks(); renderTolerance(); render();
    }
    function toggleBom(on, tab = "bom") {
      const showing = bomOpts.open && bomOpts.tab === tab;
      showDock((on === undefined ? !showing : on) ? tab : null);
    }
    function exportBom(fmt) {
      const bom = bomData(), name = baseName() + "-BOM." + fmt;
      const [data, type] = fmt === "txt" ? [BomLib.toTxt(bom), "text/plain;charset=utf-8"] : fmt === "csv" ? [BomLib.toCsv(bom), "text/csv;charset=utf-8"]
        : fmt === "xlsx" ? [BomLib.toXlsx(bom), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"] : [BomLib.toPdf(bom), "application/pdf"];
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("ok", `Saved ${name} (${bom.rows.length} lines, ${bom.rows.reduce((n, r) => n + r.qty, 0)} parts)`);
      return data;
    }
    // the order file for DigiKey's BOM Manager or LCSC's BOM Tool: the lines to buy for all the boards
    function exportOrder(shop) {
      const bom = bomData(), o = BomLib.toOrderCsv(bom, shop), Shop = shop === "lcsc" ? "LCSC" : shop === "mouser" ? "Mouser" : "DigiKey", name = `${baseName()}-order-${Shop}.csv`;
      if (!o.lines && o.other && o.other.length) { setStatus("warn", `No line is bought from ${shop === "lcsc" ? "LCSC" : shop === "mouser" ? "Mouser" : "DigiKey"}: pick it with the circle in its column`); return o; }
      if (!o.lines) { setStatus("warn", shop === "lcsc" ? "Nothing to order from LCSC yet: type part numbers or LCSC numbers in the BOM" : shop === "mouser" ? "Nothing to order from Mouser yet: type part numbers or Mouser numbers in the BOM" : "Nothing to order from DigiKey yet: type part numbers in the BOM (Look up adds DigiKey's own numbers)"); return o; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([o.csv], { type: "text/csv;charset=utf-8" }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const left = (o.other && o.other.length ? `; ${o.other.length} line${o.other.length === 1 ? " is" : "s are"} bought from another shop` : "") + (o.left.length ? `; left out, no number: ${o.left.join(", ")}` : "");
      setStatus(o.left.length ? "warn" : "ok", `Saved ${name}: ${o.lines} line${o.lines === 1 ? "" : "s"} for ${bom.boards} board${bom.boards === 1 ? "" : "s"}, upload it at ${shop === "lcsc" ? "lcsc.com/bom" : shop === "mouser" ? "mouser.com/bom" : "digikey.com/bom"}${left}`);
      return o;
    }
    function initBom() {
      const host = document.getElementById("bom"), center = document.getElementById("center");
      const setH = h => { bomOpts.height = h; host.style.setProperty("--bom-h", h + "px"); };
      if (bomOpts.height) setH(bomOpts.height);
      // the shops' columns, and the widths back to their own
      ["dk", "mouser", "lcsc"].forEach(k => { const el = document.getElementById("bom-col-" + k); if (!el) return; el.checked = (bomOpts.cols || {})[k] !== false; el.addEventListener("change", () => { bomOpts.cols = Object.assign({}, bomOpts.cols, { [k]: el.checked }); saveBomOpts(); renderBom(); }); });
      bind("btn-bom-widths", () => { bomOpts.widths = {}; saveBomOpts(); applyWidths(); });
      bind("btn-bom-mokey", () => openMouserDialog());
      bind("btn-bom-shops", () => openShopsDialog());
      // what "best" means when Find ranks parts: one of four, ticked in the menu
      host.querySelectorAll('input[name="bom-prefer"]').forEach(el => { el.checked = el.value === (bomOpts.prefer || "balanced"); el.addEventListener("change", () => { if (el.checked) setPrefer(el.value); }); });
      ["sockets", "bench"].forEach(k => { const el = document.getElementById("bom-" + k); el.checked = bomOpts[k]; el.addEventListener("change", () => { bomOpts[k] = el.checked; saveBomOpts(); renderBom(); }); });
      host.querySelectorAll("[data-bom]").forEach(b => b.addEventListener("click", () => exportBom(b.dataset.bom)));
      host.querySelectorAll("[data-order]").forEach(b => b.addEventListener("click", () => exportOrder(b.dataset.order)));
      const nb = document.getElementById("bom-boards");
      if (nb) { nb.value = bomOpts.boards || 1; nb.addEventListener("change", () => { bomOpts.boards = Math.max(1, Math.min(100000, Math.round(+nb.value || 1))); nb.value = bomOpts.boards; saveBomOpts(); renderBom(); }); }
      bind("btn-bom-dkkey", () => window.PartSearch && openKeyDialog());
      bind("btn-bom-find", () => findParts());
      // the search box filters as it is typed; Esc clears it
      const sb = document.getElementById("bom-search");
      if (sb) { sb.addEventListener("input", () => renderBom()); sb.addEventListener("keydown", e => { if (e.key === "Escape" && sb.value) { sb.value = ""; renderBom(); e.stopPropagation(); } }); }
      // the Export ▾ and options ⚙ menus of the BOM's tools
      if (root.UiKit) host.querySelectorAll('.bom-tools[data-for="bom"]').forEach(t => UiKit.menus(t));
      cmds.bind("btn-bom", "bom"); bind("btn-bom-menu", () => toggleBom(true)); bind("btn-bom-close", () => showDock(null));
      host.querySelectorAll("[data-tab]").forEach(t => t.addEventListener("click", () => { dock.tabClicked(); showDock(t.dataset.tab); }));
      // where the panel sits: under or beside the sheet, shrunk, grown, in a window of its own (cad-dock.js)
      dock = CadDock({ host, center, opts: bomOpts, save: saveBomOpts, render, key: e => cmds.key(e), setStatus, i18n: root.I18n, hints: root.Hints, onShut: () => showDock(null) });
      dock.init();
      if (bomOpts.open) showDock(bomOpts.tab); else showDock(null);
    }
    return { dock: () => dock, openShopsDialog, setPrefer, offersOf, bomData, bomOpts, clearBomShown, exportBom, exportOrder, initBom, lookUp, findParts, useParts, found: () => found, openKeyDialog, partStress, renderBom, toggleBom };
  };
})(window);
