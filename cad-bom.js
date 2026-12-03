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
    const bomOpts = { open: false, tab: "bom", sockets: true, bench: false, height: 0, boards: 1 };   // open, tab: the panel under the sheet and its tab
    try { Object.assign(bomOpts, JSON.parse(localStorage.getItem(BOM_KEY)) || {}); } catch (e) {}
    const saveBomOpts = () => { try { localStorage.setItem(BOM_KEY, JSON.stringify(bomOpts)); } catch (e) {} };
    let bomStale = false, bomSelShown = "", bomSelAt = null;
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
        return { v: piv || 0, text: parts.join(" · "), warn: !!m && ((piv || 0) > m.v || Math.abs(iav || 0) > m.i), note: m && (piv || 0) > m.v ? "over its PIV" : "over its current" };
      }
      if (c.type === "bridge") {
        const wp = waveOf(c, "+"), wm = waveOf(c, "-"), i = pinCurrent(c, "+"), m = CadLib.BRIDGES[c.params.model];
        let piv = null; if (wp && wm) { piv = 0; for (let k = 0; k < wp.length; k++) piv = Math.max(piv, wp[k] - wm[k]); }
        if (piv === null && i === null) return null;
        const parts = [piv !== null ? `PIV ${fmtEng(piv, "V")}` : "", i !== null ? `${fmtEng(Math.abs(i), "A")} avg` : ""].filter(Boolean);
        return { v: piv || 0, text: parts.join(" · "), warn: !!m && ((piv || 0) > m.v || Math.abs(i || 0) > m.i), note: m && (piv || 0) > m.v ? "over its PIV" : "over its current" };
      }
      if (c.type === "fuse" || c.type === "ntc") {
        const sp = seriesPart(c), lim = c.type === "fuse" ? +c.params.a : (CadLib.NTCS[c.params.model] || {}).imax;
        return sp ? { v: sp.i, text: `${fmtEng(sp.i, "A")} rms${share(sp.i, lim)}`, warn: sp.i > (c.type === "fuse" ? 0.75 : 1) * lim, note: c.type === "fuse" ? "over 75 % of its rating" : "over its current" } : null;
      }
      if (c.type === "neon") {
        const i = pinCurrent(c, "A"), m = CadLib.NEONS[c.params.model];
        return i === null ? null : { v: Math.abs(i), text: `${fmtEng(Math.abs(i), "A")}${m ? share(Math.abs(i), m.i) : ""}`, warn: !!m && Math.abs(i) > 2 * m.i, note: "over twice its design current" };
      }
      if (c.type === "gasreg") {
        const i = pinCurrent(c, "A"), m = CadLib.GASREGS[c.params.model];
        return i === null ? null : { v: i, text: `${fmtEng(i, "A")}${m ? share(i, m.imax) : ""}`, warn: !!m && (i > m.imax || i < m.imin), note: m && i < m.imin ? "under its regulating current" : "over its current" };
      }
      // a vactrol: its LED's current against the 40 mA it is rated for
      if (c.type === "vactrol") {
        const i = pinCurrent(c, "A");
        return i === null ? null : { v: i, text: `LED ${fmtEng(i, "A")}${share(i, 0.04)}`, warn: i > 0.04, note: "over its LED's current" };
      }
      if (c.type === "itx") {
        const i = pinCurrent(c, "P1"), lim = +c.params.idc || 0;
        return i === null ? null : { v: Math.abs(i), text: `${fmtEng(Math.abs(i), "A")} DC${lim ? share(Math.abs(i), lim) : ""}`, warn: lim ? Math.abs(i) > lim : Math.abs(i) > 0.5e-3, note: "DC over the core's rating" };
      }
      if (c.type === "mov") {
        const v = vRmsAcross(c, "1", "2"), m = CadLib.MOVS[c.params.model];
        return v === null ? null : { v, text: `${fmtEng(v, "V")} rms${m ? share(v, m.vrms) : ""}`, warn: !!m && v > m.vrms };
      }
      if (c.type === "tube") {
        // its most-used rating: the largest share of any limit (Pa, Pg2, Ik, Vhk, PIV …)
        const rows = tubeLimits(c), d = tubeData(c), t = tubeByName(c.params.tube);
        if (d && d.kind !== "rectifier" && t && t.paMax > 0 && d.dc) { const pa = d.metrics ? d.metrics.pAvg : d.dc.vak * d.dc.ia; rows.push({ label: "Pa", value: fmtEng(pa, "W"), share: pa / t.paMax, text: "" }); }
        if (!rows.length) return null;
        const top = rows.reduce((a, b) => (b.share > a.share ? b : a));
        return { v: top.share, text: `${top.label.replace(/ \(.*\)$/, "")} ${top.value} · ${Math.round(top.share * 100)}%`, warn: top.share > 1 };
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
        return { v: i, text: `${fmtEng(i, "A")} DC${c.type === "opt_pp" ? " per half" : ""}${m ? share(i * 1000, m.ma) : ""}`, warn: !!m && i * 1000 > m.ma };
      }
      if (c.type === "ptx" || c.type === "ptx_cat") {
        // a single HV winding (no centre tap) carries no DC of its own to read
        if (c.type === "ptx_cat" && !CadLib.powerTx(c.params.model).ct) return null;
        const i = pinCurrent(c, "CT"); if (i === null) return null;
        const m = c.type === "ptx_cat" ? CadLib.POWER_TX[c.params.model] : null, a = Math.abs(i);
        return { v: a, text: `HT ${fmtEng(a, "A")} DC${m ? share(a * 1000, m.ma) : ""}`, warn: !!m && a * 1000 > m.ma };
      }
      if (c.type === "resistor") {
        const p = resistorPower(c);
        return p === null ? null : { v: p, text: fmtEng(p, "W"), warn: +c.params.w > 0 && p > +c.params.w };
      }
      if (c.type === "capacitor" || c.type === "electrolytic") {
        const [a, b] = c.type === "capacitor" ? ["1", "2"] : ["+", "-"], wa = waveOf(c, a), wb = waveOf(c, b);
        const va = netDC(pinNetOf(c, a)), vb = netDC(pinNetOf(c, b));
        let v = null;
        if (wa && wb) { v = 0; for (let i = 0; i < wa.length; i++) v = Math.max(v, Math.abs(wa[i] - wb[i])); }
        else if (va !== null && vb !== null) v = Math.abs(va - vb);
        if (v === null) return null;
        const reversed = c.type === "electrolytic" && va !== null && vb !== null && va - vb < -1;
        return { v, text: fmtEng(v, "V"), warn: reversed, note: "reversed" };
      }
      if (CadLib.isTransistor(c.type) || c.type === "reg" || c.type === "tl431") {
        const d = (S.sim.result.dc.devices[c.id] || {}).main, m = (c.type === "reg" ? CadLib.REGS : c.type === "tl431" ? CadLib.SHUNTS : CadLib.semiTable(c.type))[c.params.model];
        const ds = (sigDevice(c.id) || {}).main, pd = d ? Math.max(d.pd, ds && isFinite(ds.pd) ? ds.pd : -Infinity) : 0;
        return d && m ? { v: pd, text: fmtEng(pd, "W"), warn: pd > m.p } : null;
      }
      if (c.type === "zener" || c.type === "led") {
        const i = pinCurrent(c, "A"), va = netDC(pinNetOf(c, "A")), vk = netDC(pinNetOf(c, "K"));
        if (i === null || va === null || vk === null) return null;
        if (c.type === "led") { const l = CadLib.LEDS[c.params.color]; return { v: Math.abs(i), text: fmtEng(Math.abs(i), "A"), warn: !!l && i > l.i }; }
        const z = CadLib.ZENERS[c.params.model], p = Math.abs((va - vk) * i);
        return { v: p, text: fmtEng(p, "W"), warn: !!z && p > z.p };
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
    // the Package cell: what the part number was recognised as (mpn.js), its disagreements in amber
    // and, for a line with a part number, Look up (DigiKey, mpn-online.js) or the link to what was found
    function pkgCell(r, i) {
      const m = r.mpn, online = m && m.source === "DigiKey";
      const tail = !r.partno || r.socket ? "" : online ? ` <a class="bom-src" href="${esc(m.url || "#")}" target="_blank" rel="noopener" title="What DigiKey says about this part">DigiKey ↗</a>`
        : ` <button class="btn bom-look" data-look="${i}" title="Look this number up on DigiKey: its package, size and lead spacing go to the board and the 3D model, saved with the circuit">Look up</button>`;
      if (!m) return `<td class="bom-pkg">${tail}</td>`;
      if (!m.known) return `<td class="bom-pkg muted">${esc(PartNo.describe(m))}${tail}</td>`;
      return `<td class="bom-pkg${m.warn.length ? " warn" : ""}">${esc(PartNo.describe(m))}${tail}${m.warn.map(w => `<br><small>⚠ ${esc(w)}</small>`).join("")}</td>`;
    }
    // The Unit price cell takes the user's own price (white); without one it shows DigiKey's at the
    // quantity bought (grey), its price breaks in the hint. Line total: that price times what is bought.
    function priceCells(r) {
      const dk = r.mpn && r.mpn.price, money = (v, unit) => BomLib.money(v, dk ? dk.cur : r.cur, unit);
      const breaks = dk ? dk.breaks.map(([q, u]) => `${q}+: ${money(u, true)}`).join(", ") : "";
      const tip = (dk ? `DigiKey ${dk.dk || ""}${dk.pack ? ", " + dk.pack : ""}, ${dk.at}: ${breaks}${dk.stock ? `; ${dk.stock} in stock` : "; none in stock"}. ` : "") + "Type your own unit price to use it instead; clear it to go back to DigiKey's";
      const ph = r.priceSrc === "DigiKey" ? r.price : "—";
      const inp = r.socket && !r.partno ? "" : `<input type="text" class="bom-price" data-k="price" value="${r.own ? esc(r.own) : ""}" spellcheck="false" inputmode="decimal" placeholder="${esc(ph)}" title="${esc(tip)}" aria-label="Unit price for ${esc(r.refs)}">`;
      const more = r.unitPrice !== null && r.buy > r.need ? ` title="${esc(`${r.need} needed; ${r.buy} is the least DigiKey sells`)}"` : "";
      return `<td class="bom-pr">${inp}</td><td class="n mono"${more}>${esc(r.total)}${more ? " *" : ""}</td>`;
    }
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
    function openKeyDialog(then) {
      const m = document.getElementById("dk-modal"), c = PartSearch.config(), cur = document.getElementById("dk-cur");
      document.getElementById("dk-id").value = c.clientId; document.getElementById("dk-secret").value = c.clientSecret;
      if (cur) cur.value = c.currency;
      m.hidden = false; document.getElementById("dk-id").focus();
      document.getElementById("btn-dk-save").onclick = () => { PartSearch.setConfig(document.getElementById("dk-id").value, document.getElementById("dk-secret").value, cur ? cur.value : undefined); m.hidden = true; renderBom(); if (then && PartSearch.ready()) then(); };
      document.getElementById("btn-dk-cancel").onclick = () => { m.hidden = true; };
    }
    function renderBom() {
      const host = document.getElementById("bom");
      if (!host || host.hidden || bomOpts.tab !== "bom") return;
      // don't rebuild under a part number being typed; catch up when it loses focus
      const a = document.activeElement;
      if (a && a.tagName === "INPUT" && host.contains(a) && a.closest("#bom-table")) { bomStale = true; return; }
      bomStale = false;
      const bom = bomData(), table = document.getElementById("bom-table");
      const parts = bom.rows.reduce((n, r) => n + r.qty, 0);
      // short notes, so the dock's head keeps its width (and its lines) while a simulation runs
      const cnt = document.getElementById("bom-count"), simNote = !S.sim.result ? ["not simulated", "Simulate for the Sim. max column"] : S.sim.busy || S.sim.pending ? ["simulating…", "Sim. max shows the last simulation; a new one is running"] : null;
      const tot = BomLib.totals(bom.rows), money = tot.text ? ` · ${tot.text}` + (bom.boards > 1 ? ` for ${bom.boards} boards` : "") + (tot.unpriced ? ` (${tot.unpriced} unpriced)` : "") : "";
      cnt.textContent = bom.rows.length ? `${bom.rows.length} lines · ${parts} parts` + money + (simNote ? " · " + simNote[0] : "") : "";
      cnt.title = bom.rows.length ? [simNote ? simNote[1] : "", tot.text ? `What the parts cost for ${bom.boards} board${bom.boards === 1 ? "" : "s"}, at the quantity bought` + (tot.unpriced ? `; ${tot.unpriced} line${tot.unpriced === 1 ? " has" : "s have"} no price yet (Look up all, or type a price)` : "") : ""].filter(Boolean).join(". ") : "";
      if (!bom.rows.length) { table.innerHTML = `<tbody><tr><td class="bom-empty">No parts yet. Place resistors, capacitors, tubes, transformers… and they are listed here.</td></tr></tbody>`; return; }
      const tip = { rating: "Ratings and data; a capacitor's voltage rating is the first standard one at or above 1.25 × its simulated peak voltage", sim: "Simulated worst case: dissipation (resistors, transistors, zeners), capacitor peak voltage, LED current", partno: "The manufacturer's part number (or your order number); saved with the circuit. A maker's number the app knows sets the part's board footprint, its silkscreen outline and its 3D body to the real part's size",
        lcsc: "JLCPCB's stock number of the part (C25804), from jlcpcb.com/parts or lcsc.com: the For the board maker… export puts it in JLCPCB's BOM so its assembly takes exactly that part. Saved with the circuit",
        pkg: "What the part number says the real part is: package, body size, lead spacing (Board Design takes this footprint), and where it disagrees with the schematic",
        price: "The price of one part at the quantity bought for all the boards: DigiKey's (grey, from Look up, with its price breaks in the cell's hint) or your own typed in (saved with the circuit)",
        total: "Unit price × the quantity bought: the line's parts times the boards, or DigiKey's minimum order when that is more (marked *)" };
      table.innerHTML = `<thead><tr>${BomLib.COLUMNS.map(c => `<th${tip[c.key] ? ` title="${tip[c.key]}"` : ""}>${c.title}</th>`).join("")}</tr></thead><tbody>` +
        bom.rows.map((r, i) => `<tr data-i="${i}"${r.ids.some(id => S.sel.comps.has(id)) ? ' class="sel"' : ""}>
          <td class="n">${r.item}</td><td class="n">${r.qty}</td><td class="mono">${esc(r.refs)}</td><td>${esc(r.desc)}</td><td class="mono">${esc(r.value)}</td>
          <td>${esc(r.rating)}</td><td class="mono${r.warn ? " warn" : ""}">${esc(r.sim)}</td>
          <td>${r.socket ? (r.partno ? `<span class="mono">${esc(r.partno)}</span> <a class="bom-src" href="${esc(r.url)}" target="_blank" rel="noopener" title="The socket's page at its shop (pick it in the valve's Tube socket field)">shop ↗</a>` : `<small class="muted" title="Pick the real socket in the valve's Tube socket field: its footprint and 3D model go to the board, its number here">no socket picked</small>`) : `<input type="text" value="${esc(r.partno)}" spellcheck="false" placeholder="maker's part no." aria-label="Part number for ${esc(r.refs)}">`}</td>
          <td>${r.socket ? "" : `<input type="text" class="bom-lcsc" data-k="lcsc" value="${esc(r.lcsc)}" spellcheck="false" placeholder="C…" aria-label="LCSC number for ${esc(r.refs)}">`}</td>${pkgCell(r, i)}${priceCells(r)}</tr>`).join("") + "</tbody>";
      table.querySelectorAll("[data-look]").forEach(b => b.addEventListener("click", e => { e.stopPropagation(); lookUp([bom.rows[+b.dataset.look]]); }));
      // not looked up yet, looked up before prices were kept, or prices older than a week
      const week = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
      const all = document.getElementById("btn-bom-lookall"), todo = bom.rows.filter(r => r.partno && !r.socket && !(r.mpn && r.mpn.source === "DigiKey" && r.mpn.price && r.mpn.price.at >= week));
      if (all) { all.disabled = !todo.length; all.onclick = () => lookUp(todo); }
      // a new selection on the sheet scrolls its line into view and flashes it
      const sel = [...S.sel.comps].sort().join(), first = table.querySelector("tbody tr.sel");
      if (sel !== bomSelShown) {
        bomSelShown = sel;
        if (first) {
          const box = table.parentElement, head = table.querySelector("thead").offsetHeight, top = first.offsetTop - head;
          if (top < box.scrollTop || first.offsetTop + first.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - (box.clientHeight - head - first.offsetHeight) / 2);
          table.querySelectorAll("tbody tr.sel").forEach(tr => tr.classList.add("flash"));
          bomSelAt = { y: first.offsetTop - box.scrollTop, top: box.scrollTop };
        } else bomSelAt = null;
      } else if (first && bomSelAt && table.parentElement.scrollTop === bomSelAt.top) {
        // lines above changed height (a new sim result): keep the selected line where it was, unless the list was scrolled since
        const box = table.parentElement;
        box.scrollTop = Math.max(0, first.offsetTop - bomSelAt.y);
        bomSelAt.top = box.scrollTop;
      }
      table.querySelectorAll("tbody tr").forEach(tr => {
        const r = bom.rows[+tr.dataset.i];
        tr.addEventListener("click", e => {
          if (e.target.tagName === "INPUT" || e.target.closest("a, button")) return;
          // select the line's parts on the sheet (a socket line selects its tubes)
          const ids = r.socket ? S.comps.filter(c => c.type === "tube" && r.refList.includes(String(c.label || "").replace(/\.\d+$/, ""))).map(c => c.id) : r.ids;
          S.sel.comps = new Set(ids); S.sel.wires.clear(); updateInspector(); render();
        });
        tr.querySelectorAll("input").forEach(inp => {
          const k = inp.dataset.k || "partno";
          // a price: a number ("0,12" and "$0.12" too); cleared, or 0, goes back to DigiKey's
          const norm = v => (k === "lcsc" ? v.toUpperCase() : k === "price" ? (+v.replace(",", ".").replace(/[^\d.eE+-]/g, "") > 0 ? +v.replace(",", ".").replace(/[^\d.eE+-]/g, "") : "") : v);
          inp.addEventListener("change", () => { const v = norm(inp.value.trim()); S.comps.forEach(c => { if (r.ids.includes(c.id)) { if (v) c.params[k] = v; else if (k === "lcsc" || k === "price") delete c.params[k]; else c.params[k] = ""; } }); bomStale = false; inp.blur(); commit(); });
          inp.addEventListener("keydown", e => { if (e.key === "Enter") inp.blur(); else if (e.key === "Escape") { inp.value = k === "price" ? (r.own || "") : r[k]; inp.blur(); } });
          inp.addEventListener("blur", () => { if (bomStale) setTimeout(renderBom, 0); });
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
      const bom = bomData(), o = BomLib.toOrderCsv(bom, shop), Shop = shop === "lcsc" ? "LCSC" : "DigiKey", name = `${baseName()}-order-${Shop}.csv`;
      if (!o.lines) { setStatus("warn", shop === "lcsc" ? "Nothing to order from LCSC yet: type part numbers or LCSC numbers in the BOM" : "Nothing to order from DigiKey yet: type part numbers in the BOM (Look up adds DigiKey's own numbers)"); return o; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([o.csv], { type: "text/csv;charset=utf-8" }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const left = o.left.length ? `; left out, no number: ${o.left.join(", ")}` : "";
      setStatus(o.left.length ? "warn" : "ok", `Saved ${name}: ${o.lines} line${o.lines === 1 ? "" : "s"} for ${bom.boards} board${bom.boards === 1 ? "" : "s"}, upload it at ${shop === "lcsc" ? "lcsc.com/bom" : "digikey.com/bom"}${left}`);
      return o;
    }
    function initBom() {
      const host = document.getElementById("bom"), center = document.getElementById("center");
      const setH = h => { bomOpts.height = h; host.style.setProperty("--bom-h", h + "px"); };
      if (bomOpts.height) setH(bomOpts.height);
      ["sockets", "bench"].forEach(k => { const el = document.getElementById("bom-" + k); el.checked = bomOpts[k]; el.addEventListener("change", () => { bomOpts[k] = el.checked; saveBomOpts(); renderBom(); }); });
      host.querySelectorAll("[data-bom]").forEach(b => b.addEventListener("click", () => exportBom(b.dataset.bom)));
      host.querySelectorAll("[data-order]").forEach(b => b.addEventListener("click", () => exportOrder(b.dataset.order)));
      const nb = document.getElementById("bom-boards");
      if (nb) { nb.value = bomOpts.boards || 1; nb.addEventListener("change", () => { bomOpts.boards = Math.max(1, Math.min(100000, Math.round(+nb.value || 1))); nb.value = bomOpts.boards; saveBomOpts(); renderBom(); }); }
      bind("btn-bom-dkkey", () => window.PartSearch && openKeyDialog());
      cmds.bind("btn-bom", "bom"); bind("btn-bom-menu", () => toggleBom(true)); bind("btn-bom-close", () => showDock(null));
      host.querySelectorAll("[data-tab]").forEach(t => t.addEventListener("click", () => { dock.tabClicked(); showDock(t.dataset.tab); }));
      // where the panel sits: under or beside the sheet, shrunk, grown, in a window of its own (cad-dock.js)
      dock = CadDock({ host, center, opts: bomOpts, save: saveBomOpts, render, key: e => cmds.key(e), setStatus, i18n: root.I18n, hints: root.Hints, onShut: () => showDock(null) });
      dock.init();
      if (bomOpts.open) showDock(bomOpts.tab); else showDock(null);
    }
    return { dock: () => dock, bomData, bomOpts, clearBomShown, exportBom, exportOrder, initBom, lookUp, openKeyDialog, partStress, renderBom, toggleBom };
  };
})(window);
