/* =============================================================================
   Add part…: a part by its maker's part number. Type the number, choose the package, place it.
   The model is found by spice-find.js in the public KiCad-Spice-Library and downloaded; the
   drawing follows from what the model is (an op-amp, a transistor, a diode, a regulator, a reference,
   a comparator, an optocoupler: spice-find.js recognise; else a box with the model's pins); the package goes to the board with the part (params.part, as a looked-up part
   number does). A dual or quad op-amp becomes a part of your library with a unit per amplifier
   (part-lib.js opampPackage) and all its units are placed together.
   Depends on: spice-find.js, spice-net.js, cad-components.js, board-core.js, mpn.js, part-lib.js
   ============================================================================= */
(function (root) {
  "use strict";
  const esc = t => String(t === undefined || t === null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  // transistor cases and the orders of their pins, pad 1 first (seen from the marking, left to right)
  const CASES = {
    bjt: { cases: ["TO-92", "TO-126", "TO-220", "TO-247", "TO-3P", "TO-264", "TO-18", "SOT-23"], orders: ["EBC", "ECB", "BCE", "CBE", "BEC"], smd: "BEC", words: { E: "emitter", B: "base", C: "collector" } },
    mos: { cases: ["TO-220", "TO-247", "TO-3P", "TO-264", "TO-92", "TO-126", "SOT-23"], orders: ["GDS", "SGD", "DGS", "GSD"], smd: "GSD", words: { G: "gate", D: "drain", S: "source" } },
    jfet: { cases: ["TO-92", "TO-18", "SOT-23"], orders: ["DSG", "DGS", "SGD", "GSD"], smd: "DSG", words: { G: "gate", D: "drain", S: "source" } },
    // a regulator's third pin is its ground or its ADJ; a tabbed case's tab is its middle pin
    reg: { cases: ["TO-220", "TO-92", "SOT-223", "DPAK", "D2PAK", "SOT-89"], orders: ["IGO", "OGI", "GIO", "GOI"], words: { I: "input", G: "ground or adjust", O: "output" } },
    shunt: { cases: ["TO-92", "SOT-23", "SOT-89"], orders: ["RAK", "KAR", "KRA"], smd: "KRA", words: { K: "cathode", A: "anode", R: "reference" } }
  };
  const FAMILY = { npn: "bjt", pnp: "bjt", nmos: "mos", pmos: "mos", njf: "jfet", pjf: "jfet", reg: "reg", shunt: "shunt" };
  /** The usual order of a transistor's pins in a case, from its number's family (to be checked against the datasheet) */
  function usualOrder(pn, family, pkg) {
    const n = String(pn || "").toUpperCase();
    if (family === "reg") {
      // 78xx: in, ground, out; 78Lxx: out, ground, in; 79xx: ground, in, out; an LM317 or a 1117: adjust, out, in; an LM337: adjust, in, out
      if (/7[89]\d\d|7[89][LMST]\d\d/.test(n)) return /79/.test(n) ? "GIO" : /78L/.test(n) && pkg === "TO-92" ? "OGI" : "IGO";
      return /337|137|237/.test(n) ? "GIO" : /294\d|295\d|293\d/.test(n) ? "IGO" : "GOI";
    }
    if (family === "shunt") return pkg === "SOT-23" ? "KRA" : "RAK";
    if (pkg === "SOT-23") return CASES[family].smd;
    if (family === "bjt") {
      if (/^TO-(220|247|3P|264)/.test(pkg)) return "BCE";
      if (pkg === "TO-126") return "ECB";
      if (pkg === "TO-92") return /^(BC|BF)\d/.test(n) ? "CBE" : /^(2S[ABCD]|KS[ACP]|KT[A-Z]?\d|S[89]0|C\d{3,4}|A\d{3,4})/.test(n) ? "ECB" : "EBC";
      return "EBC";
    }
    // a TO-92 MOSFET: a 2N7000's S G D; a BS170's D G S, and Zetex/Diodes' E-Line ZVN/ZVP too (ZVN2110A datasheet, p. 1)
    if (family === "mos") return pkg === "TO-92" ? (/^(BS\d|ZV[NP])/.test(n) ? "DGS" : "SGD") : "GDS";
    return "DSG";
  }
  /** The case a number's family usually comes in (the first offer; the user picks another if theirs differs) */
  function usualCase(pn, family) {
    const n = String(pn || "").toUpperCase();
    if (family === "diode") return /^(1N4148|1N914|1N4448|BA[STVWX]?\d|1N34|1N60|BZX|1N7\d\d|1N52\d\d)/.test(n) ? "DIODE-7.62" : /^(1N54\d\d|1N582\d|MUR4|UF54|FR30|SB[35]\d\d|MBR3|BY[25]\d\d)/.test(n) ? "DO-201AD" : "DIODE-10.16";
    if (family === "reg") return /7[89]L\d\d|317L|337L|2950|2936/.test(n) ? "TO-92" : /1117|1086|2937|LD\d|AMS|SPX/.test(n) ? "SOT-223" : "TO-220";
    if (family === "shunt") return "TO-92";
    if (family === "comp" || family === "comp6") return "DIP-8";
    if (/^(MMB|BC8[0-6]\d|BSS|2N7002|AO3|SI23|IRLML|FMM|BF8)/.test(n)) return "SOT-23";
    if (family === "bjt") {
      if (/^(2N2222|2N2907|2N2219|2N2905|2N2369|2N930|BC10[7-9]|BC17[7-9]|BCY\d)/.test(n)) return "TO-18";
      if (/^(MJL|2SC5200|2SA1943|2SC3281|2SA1302|2SC2922|2SA1216)/.test(n)) return "TO-264";
      if (/^(MJW|TIP3[56]|TIP14[0-7]|TIP29\d\d|2SC5242|2SA1962|NJW|BU[X]?\d|FJA)/.test(n)) return "TO-247";
      if (/^(BD1[3-8]\d|BD2[23]\d|BD43\d|BD67\d|BD68\d|MJE3[45]0|MJE1[78]\d|MJE2[04]\d|2SC2690|2SA1220|2SB649|2SD669|2SC3503|2SA1381|KSC3503|KSA1381|KSE3[45]0)/.test(n)) return "TO-126";
      if (/^(TIP|BD[2-9]\d\d|MJE|MJF|D4[45]H|2SC4793|2SA1837|BU\d|BDX|BDW|2N6[0-9]\d\d|2SC5171|2SA1930)/.test(n)) return "TO-220";
      return "TO-92";
    }
    if (family === "mos") {
      if (/^(2N700[01]|BS\d\d\d|VN\d|VP\d|ZV[NP]|LND|TN\d|TP\d|DN\d|LP0)/.test(n)) return "TO-92";
      if (/^(IRFP|IRGP|IXF[HKX]|IXT[HKQ]|FQA|FDA|STW|SPW|IPW|APT|2SK10[5-9]\d|2SJ16\d|2SK1530|2SJ201|FCH|STY)/.test(n)) return "TO-247";
      return "TO-220";
    }
    return "TO-92";
  }
  const DIODE_NAMES = { "DIODE-7.62": "DO-35, small glass (7.62 mm between holes)", "DIODE-10.16": "DO-41 (10.16 mm between holes)", "DIODE-12.7": "DO-41 or DO-15 (12.7 mm between holes)", "DIODE-15.24": "DO-15 (15.24 mm between holes)", "DIODE-20.32": "Large axial (20.32 mm between holes)", "DO-201AD": "DO-201AD, 3 A axial", "TO-220-KA": "TO-220, two leads", "MINIMELF": "MiniMELF" };
  /** How many amplifiers an op-amp's number usually means (the 072 of a TL072 a dual, the 074 a quad);
      comp: a comparator's (an LM393 a dual, an LM339 a quad) */
  function usualAmps(pn, comp) {
    const n = String(pn || "").toUpperCase();
    if (comp === true) return /(339|239|139|2901|3302|374|3704)(?!\d)/.test(n) ? 4 : /(393|293|193|2903|319|372|3702)(?!\d)/.test(n) ? 2 : 1;
    if (/(0[678]4|LM324|LM2902|LM348|4134|LM837|MC3340[34]|TLC27[47]4|OPA4\d|AD8[46]4|LMV?324|TS9[12]4)/.test(n)) return 4;
    if (/(0[678]2|553[23]|LM358|LM2904|LM833|1458|4558|4560|4580|2068|2114|4562|LME497[12]0|OPA2\d|AD8[26]2|AD712|LF353|LF412|TLC27[27]2|MC33078|LM4562|RC4559|OP2[27]5|LT1057|TS9[12]2)/.test(n)) return 2;
    return 1;
  }

  /** The app's own part of that number, if it has one: { key, type, params, what }. The ordering letters
      at the end of the number do not count (a 2N3904BU is the 2N3904, an LM7805CT the 7805). */
  function builtin(pn) {
    const L = root.CadLib, q = String(pn || "").toUpperCase().replace(/\s+/g, ""); if (!L || q.length < 3) return null;
    const T = [["BJTS", m => (m.pol > 0 ? "npn" : "pnp")], ["MOSFETS", m => (m.pol > 0 ? "nmos" : "pmos")], ["JFETS", m => (m.pol > 0 ? "njf" : "pjf")], ["REGS", () => "reg"], ["SHUNTS", () => "tl431"],
      ["DIODES", () => "diode"], ["ZENERS", () => "zener"], ["OPAMPS", () => "opamp"], ["CHIPAMPS", () => "chipamp"], ["BRIDGES", () => "bridge"]];
    const fits = (k, s) => s === k || (s.startsWith(k) && !/\d/.test(s[k.length])) || (k.startsWith(s) && /^[A-Z]{1,2}$/.test(k.slice(s.length)));
    const tries = [q].concat(/^(LM|L|MC|UA|KA|NJM|TS)(7[89]L?\d\d)/.test(q) ? [q.replace(/^(LM|L|MC|UA|KA|NJM|TS)/, "")] : []);
    let best = null;
    T.forEach(([tab, type]) => Object.keys(L[tab] || {}).forEach(k => { const K = k.toUpperCase(); if (tries.some(s => fits(K, s)) && L.LIB[type(L[tab][k])] && (!best || K.length > best.key.length || (K === q && best.key.toUpperCase() !== q))) best = { key: k, type: type(L[tab][k]), params: { model: k } }; }));
    if (!best && /^(NE|LM|SE|SA|NA|TLC|ICM|LMC)?7?555/.test(q) && L.LIB.timer555) best = { key: "NE555", type: "timer555", params: { model: "NE555" } };
    if (best) best.what = L.LIB[best.type].name;
    return best;
  }

  /** The numbers of the app's own parts that builtin() looks in */
  function builtinNames() {
    const L = root.CadLib; if (!L) return [];
    return ["BJTS", "MOSFETS", "JFETS", "REGS", "SHUNTS", "DIODES", "ZENERS", "OPAMPS", "CHIPAMPS", "BRIDGES"].flatMap(t => Object.keys(L[t] || {}));
  }

  function CadAddPart(o) {
    // o: { thumb(type, params, w, h, big), place(type, params, more), library (CadLibrary), setStatus(kind, text), pasteModel(), index (url of spice-index.json) }
    const F = root.SpiceFind, SN = root.SpiceNet, $ = id => document.getElementById(id);
    let st = null;

    function build() {
      const m = document.createElement("div"); m.className = "modal"; m.id = "addpart-modal"; m.hidden = true;
      m.innerHTML = `<div class="modal-box addpart">
        <div class="insp-title">Add a part</div>
        <div class="insp-help addpart-intro"><span>Type the maker's part number.</span> <details class="addpart-more" id="addpart-about"><summary>How it works</summary><span class="insp-help">Its SPICE model is looked up in the public KiCad SPICE library and downloaded, so the part is simulated as its maker describes it. The app works out what it is and which pin is which, offers the usual package and pin order, and places it with a symbol and a footprint.</span></details></div>
        <form class="addpart-row" id="addpart-form"><input type="text" id="addpart-pn" placeholder="TL072CP, 2N3904, IRF540, 1N4148…" autocomplete="off" spellcheck="false" maxlength="40" aria-label="Part number"><button class="btn active" id="addpart-find" type="submit" title="Look the number up (Enter)">Find</button></form>
        <div id="addpart-msg" class="insp-help" role="status" aria-live="polite"></div>
        <div id="addpart-body"></div>
        <div class="modal-actions"><button class="btn" id="addpart-paste" title="For a part the library does not have: paste or open the maker's SPICE model yourself">I have the model file…</button><span class="addpart-gap"></span><button class="btn" id="addpart-cancel">Cancel</button><button class="btn active" id="addpart-ok" disabled>Place on the sheet</button></div>
      </div>`;
      document.body.appendChild(m);
      m.addEventListener("mousedown", e => { if (e.target === m) close(); });
      m.addEventListener("keydown", e => {
        if (e.key === "Escape") { e.stopPropagation(); close(); return; }
        // Tab goes round the dialog's own controls, not out to the page behind it
        if (e.key !== "Tab") return;
        const all = [...m.querySelectorAll("input, select, button, summary, [tabindex]")].filter(x => !x.disabled && x.offsetWidth > 0 && x.tabIndex >= 0);
        if (!all.length) return;
        const first = all[0], last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      $("addpart-cancel").onclick = close;
      $("addpart-form").onsubmit = e => { e.preventDefault(); find(); };
      // a new number typed while the last one is still being looked up: Find takes it at once
      $("addpart-pn").addEventListener("input", () => { $("addpart-find").disabled = false; });
      $("addpart-ok").onclick = done;
      $("addpart-paste").onclick = () => { from = null; close(); o.pasteModel(); };
    }
    // kind "busy": a spinner beside the text, and Find greyed out until the answer comes (or the number is changed)
    const say = (kind, text) => {
      const el = $("addpart-msg"), busy = kind === "busy"; el.className = "insp-help" + (kind ? " " + kind : ""); el.textContent = text || "";
      $("addpart-find").disabled = busy; $("addpart-body").setAttribute("aria-busy", busy ? "true" : "false");
    };
    let from = null;   // what had the focus before the dialog opened (+ Add part…): it gets it back
    function close() { const m = $("addpart-modal"); if (m) m.hidden = true; st = null; if (from && from.isConnected && from.focus) from.focus(); from = null; }
    // opts.forModel(model): only the model is wanted, for a part of the user's library that has none
    // ({ text, sub, name, pins }); the drawing and the package stay the part's own
    function open(pn, opts) {
      if (!$("addpart-modal")) build();
      if ($("addpart-modal").hidden) from = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
      const forModel = opts && typeof opts.forModel === "function" ? opts.forModel : null;
      st = { pn: "", list: [], model: null, busy: 0, forModel };
      $("addpart-modal").querySelector(".insp-title").textContent = forModel ? `A SPICE model for ${pn}` : "Add a part";
      $("addpart-ok").textContent = forModel ? "Use this model" : "Place on the sheet";
      $("addpart-paste").hidden = !!forModel;
      $("addpart-pn").value = pn || ""; $("addpart-body").innerHTML = ""; $("addpart-ok").disabled = true; say("", "");
      document.body.appendChild($("addpart-modal")); $("addpart-modal").hidden = false;
      $("addpart-pn").focus();
      if (pn) return find();
      return Promise.resolve();
    }
    async function find() {
      const pn = $("addpart-pn").value.trim(), mine = ++st.busy;
      st.pn = pn; st.list = []; st.model = null; $("addpart-body").innerHTML = ""; $("addpart-ok").disabled = true;
      if (pn.length < 3) { say("warn", "Type at least three characters of the part number."); return; }
      say("busy", "Looking it up…");
      const own = builtin(pn);
      let ix = null, failed = "";
      try { ix = await F.load(o.index); } catch (e) { failed = e.message; }
      if (!st || mine !== st.busy) return;
      if (!ix && (!own || st.forModel)) { say("warn", `⚠ The list of models could not be read (${failed}). Check the connection and try again.`); return; }
      dkLookUp(pn);
      st.ix = ix; st.list = (own && !st.forModel ? [{ name: own.key, kind: "own", own, why: own.key.toUpperCase() === F.norm(pn) ? "exact" : "base", file: "" }] : []).concat(ix ? F.candidates(ix, pn, 12) : []);
      if (!st.list.length) {
        // close names, in case of a slip of the keys (TL72, 2N39O4): one press looks the right one up
        const close = F.near((ix ? [...ix.names.keys()] : []).concat(builtinNames()), pn, 6);
        say("warn", `No model of ${pn} in the library.${close.length ? "" : " The part number may be spelled differently there (try it without its last letters)."} ${st.forModel ? " If you have the maker's model file, cancel and press Model… to paste it." : " If you have the maker's model file, press “I have the model file…”."}`);
        if (close.length) {
          $("addpart-body").innerHTML = `<div class="addpart-near" id="addpart-near"><span class="insp-help">Did you mean</span>${close.map(n => `<button type="button" class="btn addpart-nearbtn">${esc(n)}</button>`).join("")}</div>`;
          $("addpart-body").querySelectorAll(".addpart-nearbtn").forEach(b => { b.onclick = () => { $("addpart-pn").value = b.textContent; find(); }; });
        }
        return;
      }
      await take(0);
    }
    // the maker's junction data from DigiKey (with the user's key): Ptot, Rθjc, Tjmax; the dialog shows
    // them and the part takes them (else the package's typical values)
    function dkLookUp(pn) {
      const S = root.PartSearch, N = root.PartNo; st.dk = null;
      if (!S || !S.ready() || !N || !N.thermal) return;
      const at = st;
      S.product(pn).then(p => { if (st !== at || st.pn !== pn) return; st.dk = p ? S.specsOf(p) : false; if (st.model && !st.model.own) render(); })
        .catch(() => { if (st === at && st.pn === pn) { st.dk = false; if (st.model && !st.model.own) render(); } });
    }
    /** The junction the part takes: { ptot, rjc, tjmax, src } from DigiKey's specs, what they leave out
        typical for the package; null for a package with no die in it */
    function junction() {
      const N = root.PartNo; if (!N || !N.typicalThermal || !st.pkg) return null;
      const fp = fpName(), typ = N.typicalThermal(fp), dk = st.dk ? N.thermal(st.dk, fp) : null;
      if (!typ && !dk) return null;
      const t = typ || {}, d = dk || {};
      return { ptot: d.ptot || t.ptot, rjc: d.rjc || t.rjc, tjmax: d.tjmax || t.tjmax || 150, src: dk ? "DigiKey" + (dk.ptot && dk.rjc ? "" : ", the rest " + (t.src || "typical")) : t.src };
    }
    // the datasheet beside the pin order: the maker's own PDF when DigiKey (with the user's key) gave its
    // address, else DigiKey's search for the number, whose product page links it
    function dsLink() {
      const url = st.dk && st.dk.datasheet ? st.dk.datasheet : `https://www.digikey.com/en/products/result?keywords=${encodeURIComponent(st.pn)}`;
      const title = st.dk && st.dk.datasheet ? `${st.pn}: the maker's datasheet (address from DigiKey)` : `DigiKey's search for ${st.pn}: its product page has the datasheet`;
      return `<a class="addpart-ds" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">Open the datasheet ↗</a>`;
    }
    function junctionLine() {
      const j = junction(); if (!j) return "";
      const fm = v => (v >= 10 ? String(Math.round(v)) : String(+(+v).toPrecision(3)));
      const why = st.dk === null && root.PartSearch && root.PartSearch.ready() ? " Asking DigiKey…" : j.src === (root.PartNo.typicalThermal(fpName()) || {}).src && !(root.PartSearch && root.PartSearch.ready()) ? " With a DigiKey key (BOM ▸ DigiKey key…) the maker's values are taken." : "";
      return `<details class="addpart-more" id="addpart-details"><summary>Thermal data</summary><p class="insp-help" id="addpart-junction" title="For the board's thermal map: the die inside the package is sized to Rθjc and the junction is checked against Tjmax. The part's fields keep them; type the datasheet's values over them if they differ.">Junction: Ptot ${fm(j.ptot)} W, Rθjc ${fm(j.rjc)} °C/W, Tjmax ${Math.round(j.tjmax)} °C (${esc(j.src)}).${why}</p></details>`;
    }
    // download candidate k and show what it is
    async function take(k, given) {
      const c = st.list[k], mine = ++st.busy; st.k = k; st.model = null; st.need = null; $("addpart-ok").disabled = true;
      if (c.own) { st.model = { own: c.own }; st.sym = null; st.amps = 1; st.pkg = null; st.order = null; say("", ""); render(); return; }
      say("busy", given ? `Looking at the model of ${c.name}…` : `Downloading the model of ${c.name}…`);
      let m;
      try {
        m = given || await F.get(st.ix, c);
        // a value the model leaves to the schematic (LTspice's PC817 takes its {Igain} from its symbol): asked for
        const open = missingParam(m);
        if (open) { if (st && mine === st.busy) { st.need = { m, name: open }; say("", ""); render(); } return; }
        // what it is and which pin is which: a regulator or an optocoupler is tried in a test circuit, which takes a moment
        if (m.kind === "subckt" && st && mine === st.busy) { say("busy", `Looking at the model of ${c.name}…`); await new Promise(r => setTimeout(r, 30)); }
        m.is = F.recognise(m, st ? st.pn : "");
      }
      catch (e) { if (st && mine === st.busy) { say("warn", `⚠ ${c.name}: ${e.message}.${st.list.length > 1 && !/no connection/.test(e.message) ? " Another of the list may work." : ""}`); render(); } return; }
      if (!st || mine !== st.busy) return;
      st.model = m; st.sym = m.is.sym; st.map = m.is.map.slice(); st.how = m.is.how; st.adj = !!m.is.adj;
      st.swap = (st.sym === "diode" || st.sym === "zener") && m.pins.length === 2 && !root.CadLib.SPICE_KIND_SYM[m.kind] && backwards(m, st.sym);
      if (st.swap) st.map.reverse();
      st.amps = st.sym === "opamp" || st.sym === "comp" ? usualAmps(st.pn, st.sym === "comp") : 1; st.pkg = null; st.order = null; st.pads = null;
      say("", ""); render();
    }
    // the parameter a model uses but does not set, or ""
    function missingParam(m) {
      try { SN.flat(m.text, m.sub); return ""; } catch (e) {
        const r = /unknown parameter (\S+)/.exec(e.message); if (!r) throw e;
        // as the model spells it (the reader lower-cases names): {Igain}, not igain
        const own = new RegExp(`\\b(${r[1].replace(/[^\w]/g, "")})\\b`, "i").exec(m.text); return own ? own[1] : r[1];
      }
    }
    // the model with a value of its own for that parameter: a .param line inside its subcircuit
    function withParam(m, name, val) {
      const lines = m.text.split(/\r?\n/), at = lines.findIndex(l => new RegExp(`^\\s*\\.subckt\\s+${m.sub.replace(/[^\w]/g, "\\$&")}\\b`, "i").test(l));
      let i = at + 1; while (i < lines.length && /^\s*\+/.test(lines[i])) i++;
      lines.splice(at < 0 ? 0 : i, 0, `.param ${name}=${val}`);
      return Object.assign({}, m, { text: lines.join("\n") });
    }
    function needRows() {
      const n = st.need; if (!n) return "";
      const opto = root.SpiceFind.family(st.pn, n.m) === "opto" && /gain/i.test(n.name);
      return `<div id="addpart-need"><p class="insp-help warn">The model uses a value it does not set: <b>${esc(n.name)}</b>. LTspice gives it on the part's symbol, so the model's file leaves it out.${opto ? " For an optocoupler it sets the current transfer ratio: LTspice's own symbols take about 0.7m to 2.5m for the usual grades (a CNY17-2 1.39m); the datasheet's CTR grade decides." : ""}</p>
        <form class="addpart-row" id="addpart-needform"><input type="text" id="addpart-needval" placeholder="${esc(n.name)} =" aria-label="${esc(n.name)}" autocomplete="off" spellcheck="false"><button class="btn active" type="submit">Use it</button></form></div>`;
    }
    // a diode written as a subcircuit: which of its two pins is the anode is found by trying it both ways
    // (a volt through 1 kΩ: the forward way drops less); true when the model's first pin is the cathode
    function backwards(m, sym) {
      const E = root.TubeSimEngine, def = root.CadLib.LIB.spice; if (!E || !E.simulate) return false;
      const drop = map => {
        try {
          const c = { id: "t", type: "spice", label: "VD0", params: { name: m.sub, text: m.text, sub: m.sub, sym: sym || "diode", pinNames: m.pins.slice(), map } }, els = [{ id: "v", kind: "V", nodes: [2, 0], v: 1 }, { id: "r", kind: "R", nodes: [2, 1], r: 1000 }];
          let n = 3; def.build(c, pin => (pin === "A" ? 1 : 0), () => n++, els);
          const r = E.simulate({ nodeCount: n, elements: els }, {}); return r && r.ok ? r.dc.nodes[1] : NaN;
        } catch (e) { return NaN; }
      };
      const f = drop(["A", "K"]), b = drop(["K", "A"]);
      return isFinite(f) && isFinite(b) && b < f - 0.05;
    }
    // the footprints the board has for a SPICE part of this drawing (through-hole first, then surface)
    function boardOptions(sym, pins) {
      const B = root.BoardCore, def = root.CadLib.LIB.spice, c = { params: { sym, pinNames: pins, map: [] } };
      const g = B.physicalParts({ parts: [{ id: "x", type: "spice", label: "X1", params: c.params, pins: def.pins(c).map(p => ({ id: p.id, net: "n" + p.id })) }] })[0];
      return g ? g.options.filter(n => B.footprint(n)) : [];
    }
    function packages() {
      const m = st.model, sym = st.sym, fam = FAMILY[sym], B = root.BoardCore;
      if (fam) return CASES[fam].cases.filter(k => CASES[fam].orders.some(ord => B.footprint(`${k}-${ord}`))).map(k => ({ id: k, name: k + (/^(SOT|DPAK|D2PAK)/.test(k) ? " (surface-mount)" : "") }));
      if (sym === "opamp" || sym === "comp" || sym === "comp6") return (st.amps >= 4 ? [["DIP-14", "DIP-14"], ["SOIC-14", "SOIC-14 (surface-mount)"]] : [["DIP-8", "DIP-8"], ["SOIC-8", "SOIC-8 (surface-mount)"]]).map(([id, name]) => ({ id, name }));
      return boardOptions(sym, m.pins).map(n => ({ id: n, name: /^WIRE-/.test(n) ? `Wire pads (${n.slice(5)})` : (DIODE_NAMES[n] || n) + (B.isSmd && B.isSmd(n) ? " (surface-mount)" : "") }));
    }
    function orders() {
      const fam = FAMILY[st.sym], B = root.BoardCore; if (!fam) return [];
      if (st.pkg === "SOT-23" && CASES[fam].smd) return [CASES[fam].smd];
      return CASES[fam].orders.filter(ord => B.footprint(`${st.pkg}-${ord}`));
    }
    function fpName() { return FAMILY[st.sym] ? `${st.pkg}-${st.order}` : st.pkg; }
    // what goes on the sheet: a SPICE part's params
    function spiceParams() {
      const m = st.model, S = root.CadLib.SPICE_SYMS[st.sym], N = root.PartNo, name = st.list[st.k].name;
      const p = { name, text: m.text, sub: m.sub, sym: st.sym, pinNames: S ? m.pins.slice() : m.pins.map(x => String(x).toUpperCase()), map: S ? st.map.slice() : m.pins.map((_, i) => String(i + 1)) };
      p.partno = st.pn; if (st.sym === "reg" && st.adj) p.adj = true;
      if (padCount() && st.pads && st.pads.some((x, i) => x !== String(i + 1))) p.pads = st.pads.slice();
      const j = junction(); if (j) { p.ptot = j.ptot; p.rjc = j.rjc; p.tjmax = j.tjmax; p.tsrc = j.src; }
      if (N && st.pkg) p.part = { no: N.norm(st.pn), maker: "", text: FAMILY[st.sym] ? st.pkg : (DIODE_NAMES[st.pkg] || st.pkg).replace(/^WIRE-(\d+)$/, "wire pads").replace(/ \(.*$/, "").replace(/,.*$/, ""), fp: fpName(), source: "Add part" };
      return p;
    }
    const sourceOf = c => "Model from " + c.file.split("/").slice(1, 3).filter(x => !/^(Manufacturer|uncategorized)$/i.test(x)).join(" / ");
    function render() {
      const host = $("addpart-body"), c = st.list[st.k], m = st.model;
      const pick = st.list.length > 1 ? `<label class="addpart-f"><span>Model</span><select id="addpart-cand">${st.list.map((x, i) => `<option value="${i}">${esc(x.name)} · ${x.own ? "built into the app" : esc(F.KINDS[x.kind] || "model")}${x.kind === "X" && x.pins ? `, ${x.pins} pins` : ""}</option>`).join("")}</select></label>` : "";
      if (!m) {
        host.innerHTML = pick + needRows();
        if (pick) { $("addpart-cand").value = String(st.k); $("addpart-cand").onchange = () => take(+$("addpart-cand").value); }
        if (st.need) {
          $("addpart-needval").focus();
          $("addpart-needform").onsubmit = e => {
            e.preventDefault(); const v = $("addpart-needval").value.trim();
            if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?[a-zµ]*$/i.test(v)) { say("warn", `Type a number for ${st.need.name}, as 1.5m or 0.0015.`); return; }
            take(st.k, withParam(st.need.m, st.need.name, v));
          };
        }
        return;
      }
      if (m.own) {
        host.innerHTML = `<div class="addpart-found"><img id="addpart-pic" alt="" src="${o.thumb(m.own.type, m.own.params, 150, 110, true)}">
          <div><b>${esc(c.name)}</b><span>${esc(m.own.what)}</span>${c.why !== "exact" ? `<span>the nearest to ${esc(st.pn)}</span>` : ""}<span class="muted">Built into the app</span></div></div>
        ${pick}
        <p class="insp-help" id="addpart-own">The app has this part built in: its model and pinout are checked against the datasheet. Its package is chosen on the board, where the usual one is already taken.${st.list.length > 1 ? " The maker's SPICE model is in the Model list, if you prefer it." : ""}</p>`;
        if (pick) { $("addpart-cand").value = String(st.k); $("addpart-cand").onchange = () => take(+$("addpart-cand").value); }
        $("addpart-ok").disabled = false; return;
      }
      if (st.forModel) {
        host.innerHTML = `<div class="addpart-found"><div><b>${esc(c.name)}</b><span>${esc(F.KINDS[c.kind] || "SPICE model")}, ${m.pins.length} pin${m.pins.length === 1 ? "" : "s"}</span>${c.why !== "exact" ? `<span>the nearest to ${esc(st.pn)}</span>` : ""}<span class="muted" title="${esc(c.file)}">${esc(sourceOf(c))}</span></div></div>
          ${pick}
          <p class="insp-help" id="addpart-formodel">Next, each pin of the model is given to a pin of your part, by name where they match: check them against the datasheet. ${dsLink()}</p>`;
        if (pick) { $("addpart-cand").value = String(st.k); $("addpart-cand").onchange = () => take(+$("addpart-cand").value); }
        $("addpart-ok").disabled = false; return;
      }
      const packs = packages();
      if (!st.pkg || !packs.some(p => p.id === st.pkg)) { const u = usualCase(st.pn, FAMILY[st.sym] || st.sym); st.pkg = packs.some(p => p.id === u) ? u : packs.length ? packs[0].id : null; }
      const fam = FAMILY[st.sym], ords = orders();
      if (fam && !ords.includes(st.order)) st.order = ords.includes(usualOrder(st.pn, fam, st.pkg)) ? usualOrder(st.pn, fam, st.pkg) : ords[0];
      const S = root.CadLib.SPICE_SYMS[st.sym], what = S ? S.name : `A box with the model's ${m.pins.length} pins`;
      // where the model comes from: the maker's or the collection's folder of the library (its "uncategorized" left out)
      const src = sourceOf(c);
      const words = fam ? st.order.split("").map(l => CASES[fam].words[l]).join(", ") : "";
      // the datasheet link goes beside the pin order; a part with none shown (an op-amp's usual DIP-8) has it under its name
      const pins = pinRows(S), dsTop = !fam && st.sym !== "box" && !pins;
      host.innerHTML = `<div class="addpart-found"><img id="addpart-pic" alt="" src="${o.thumb("spice", spiceParams(), 150, 110, true)}">
          <div><b>${esc(c.name)}</b><span>${esc(what)}</span>${c.why !== "exact" ? `<span>the nearest to ${esc(st.pn)}</span>` : ""}<span class="muted" title="${esc(c.file)}">${esc(src)}</span>${dsTop ? dsLink() : ""}</div></div>
        ${pick}
        ${st.sym === "comp" ? `<label class="addpart-f" title="How many comparators the package holds: an LM311 one, an LM393 two, an LM339 four"><span>Comparators in the package</span><select id="addpart-amps"><option value="1">One</option><option value="2">Two (dual)</option><option value="4">Four (quad)</option></select></label>` : ""}
        ${st.sym === "opamp" ? `<label class="addpart-f" title="How many amplifiers the package holds: a TL071 one, a TL072 two, a TL074 four"><span>Amplifiers in the package</span><select id="addpart-amps"><option value="1">One</option><option value="2">Two (dual)</option><option value="4">Four (quad)</option></select></label>` : ""}
        ${packs.length ? `<label class="addpart-f"><span>Package</span><select id="addpart-pkg">${packs.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>` : ""}
        ${fam && ords.length > 1 ? `<label class="addpart-f" title="Hold the part with its marking facing you and its legs down: the pins from left to right. The usual order for this kind of number is offered; the datasheet has the last word."><span>Pins, left to right</span><select id="addpart-order">${ords.map(x => `<option value="${x}">${x.split("").join(" ")}</option>`).join("")}</select></label><p class="insp-help addpart-check">${esc(words)}: check this against the datasheet, makers differ. ${dsLink()}</p>` : fam ? `<p class="insp-help addpart-check">${dsLink()}</p>` : ""}
        ${junctionLine()}
        ${pins}
        ${st.sym === "box" ? padRows() || `<p class="insp-help">The pads take the model's pins in the model's order, pad 1 first: check them against the datasheet's pinout. ${dsLink()}</p>` : ""}
        ${(st.sym === "opamp" || st.sym === "comp") && st.amps > 1 ? `<p class="insp-help">It goes into your parts library and its ${st.amps} ${st.sym === "comp" ? "comparators" : "amplifiers"} and supply pins are placed together (DA1.1 … DA1.${st.amps + 1}).</p>` : ""}`;
      host.querySelectorAll(".addpart-pad select").forEach((sel, i) => { sel.value = st.pads[i] || ""; sel.onchange = () => { st.pads[i] = sel.value; render(); }; });
      host.querySelectorAll(".addpart-pin select").forEach((sel, i) => { sel.value = st.map[i] || ""; sel.onchange = () => { st.map[i] = sel.value; st.how = "set"; render(); }; });
      const bad = S && pinsBad(S);
      if ($("addpart-pinsok")) $("addpart-pinsok").onclick = () => { st.how = "set"; render(); };
      if (pick) { $("addpart-cand").value = String(st.k); $("addpart-cand").onchange = () => take(+$("addpart-cand").value); }
      if ($("addpart-amps")) { $("addpart-amps").value = String(st.amps); $("addpart-amps").onchange = () => { st.amps = +$("addpart-amps").value; st.pkg = null; render(); }; }
      if ($("addpart-pkg")) { $("addpart-pkg").value = st.pkg; $("addpart-pkg").onchange = () => { st.pkg = $("addpart-pkg").value; st.order = null; st.pads = null; render(); }; }
      if ($("addpart-order")) { $("addpart-order").value = st.order; $("addpart-order").onchange = () => { st.order = $("addpart-order").value; render(); }; }
      $("addpart-ok").disabled = !!bad || st.how === "ask" || !!padsBad();
    }
    // a box's pins on the package's pads (params.pads): pad 1 up in the model's order to start with, as the
    // datasheet's pinout has them once set (an AD797's model starts with its + input, the package with its offset pin)
    function padCount() { const f = st.sym === "box" && st.pkg && !/^WIRE-/.test(st.pkg) && root.BoardCore.footprint(st.pkg); return f ? f.pads.length : 0; }
    function padsBad() {
      if (!padCount() || !st.pads) return "";
      const i = st.pads.findIndex((x, k) => !x || st.pads.indexOf(x) !== k);
      return i < 0 ? "" : !st.pads[i] ? "Give every pin of the model a pad: this package has too few, choose a bigger one." : `Pad ${st.pads[i]} is given to two pins of the model: one pad, one pin.`;
    }
    function padRows() {
      const m = st.model, n = padCount(); if (!n) return "";
      if (!st.pads || st.pads.length !== m.pins.length || st.pads.some(x => +x > n)) st.pads = m.pins.map((_, i) => (i < n ? String(i + 1) : ""));
      const bad = padsBad();
      return `<details class="addpart-pins" id="addpart-pads" open><summary>Pads of the package</summary>
        <p class="insp-help">Put each pin of the model on its pad from the datasheet's pinout: the model's order is rarely the package's. Pads not chosen stay unconnected (an op-amp's offset pins, an unused pin). ${dsLink()}</p>
        ${m.hint ? `<p class="insp-help addpart-note">The model's note: ${esc(String(m.hint).replace(/[|\s]+/g, " ").trim().slice(0, 220))}</p>` : ""}
        ${m.pins.map((p, i) => `<label class="addpart-f addpart-pad"><span>Pin ${i + 1} of the model${String(p) !== String(i + 1) ? ` (${esc(p)})` : ""}</span><select>${Array.from({ length: n }, (_, k) => `<option value="${k + 1}">Pad ${k + 1}</option>`).join("")}<option value="">No pad</option></select></label>`).join("")}
        ${bad ? `<p class="insp-help warn" id="addpart-padbad">${esc(bad)}</p>` : ""}</details>`;
    }
    // a pin of the symbol given to two pins of the model, or to none
    function pinsBad(S) { return S.pins.find(id => st.map.filter(x => x === id).length !== 1) || ""; }
    // which pin of the model is which, for the parts where that had to be found: how it was found, and the
    // pins themselves to check or set (open when the app could not tell)
    const HOW = {
      names: "The pins are taken from the names in the maker's model.",
      probe: "The model was tried in a test circuit every way round to find which pin is which.",
      usual: "The pins are taken in the usual order of makers' models: non-inverting input, inverting input, V+, V−, output.",
      set: "The pins as you set them.",
      ask: "⚠ The app could not tell which pin of the model is which. Set them here from the model's note or the datasheet."
    };
    function pinRows(S) {
      const m = st.model; if (!S || !S.own && st.sym !== "shunt" || !HOW[st.how]) return "";
      const names = Object.fromEntries(root.CadLib.LIB.spice.pins({ params: { sym: st.sym } }).map(p => [p.id, p.name || p.id])), bad = pinsBad(S);
      const comp = st.sym === "comp" || st.sym === "comp6" ? " A comparator's output is usually an open collector: it needs a resistor to the supply." : "";
      return `<details class="addpart-pins" id="addpart-pins"${st.how === "ask" || st.how === "set" ? " open" : ""}><summary>Pins of the model</summary>
        <p class="insp-help${st.how === "ask" ? " warn" : ""}" id="addpart-how">${esc(HOW[st.how])}${st.how === "usual" && st.sym === "comp6" ? " The sixth is the emitter of the output transistor (its ground)." : ""}${comp}</p>
        <p class="insp-help">${dsLink()}</p>
        ${m.hint ? `<p class="insp-help addpart-note">The model's note: ${esc(String(m.hint).replace(/[|\s]+/g, " ").trim().slice(0, 220))}</p>` : ""}
        ${m.pins.map((p, i) => `<label class="addpart-f addpart-pin"><span>Pin ${i + 1} of the model${String(p) !== String(i + 1) ? ` (${esc(p)})` : ""}</span><select>${S.pins.map(id => `<option value="${esc(id)}">${esc(id)} · ${esc(names[id])}</option>`).join("")}<option value="">Not connected</option></select></label>`).join("")}
        ${st.how === "ask" && !bad ? `<button class="btn" type="button" id="addpart-pinsok">These pins are right</button>` : ""}
        ${bad ? `<p class="insp-help warn" id="addpart-pinbad">Give ${esc(bad)} (${esc(names[bad])}) to one pin of the model, and to one only.</p>` : ""}</details>`;
    }
    function done() {
      if (!st || !st.model) return;
      from = null;   // placing goes on over the sheet: the focus stays off the panel, so R, Space and Esc reach it
      const m = st.model, name = st.list[st.k].name, pn = st.pn, st0 = st.sym;
      if (st.forModel) { const cb = st.forModel, r = { text: m.text, sub: m.sub, name, pins: m.pins.slice(), roles: st.sym !== "box" && st.map ? st.map.slice() : null }; close(); cb(r); return; }
      if (m.own) { const prm = Object.assign({}, m.own.params, { partno: pn }); close(); o.place(m.own.type, prm); o.setStatus("ok", `${name}: click where it goes.`); return; }
      if ((st.sym === "opamp" || st.sym === "comp") && st.amps > 1) {
        // a dual or quad: a library part of several units, all of them placed at once
        const made = root.PartLib.opampPackage(name, st.amps, /^SOIC/.test(st.pkg) ? "soic" : "dip", { text: m.text, sub: m.sub, order: st.map.slice() }, st.sym === "comp");
        const id = o.library.addPart(made.part, made.fp), units = st.amps + 1, j = junction(), prm = u => Object.assign(o.library.paramsOf(id, u), { partno: pn }, j ? { ptot: j.ptot, rjc: j.rjc, tjmax: j.tjmax, tsrc: j.src } : {});
        const more = []; for (let u = 2; u <= units; u++) more.push({ params: prm(u), dx: u === units ? 200 : 0, dy: u === units ? 0 : (u - 1) * 120 });
        close(); o.place("part", prm(1), more);
        o.setStatus("ok", `${name}: click where its ${st0 === "comp" ? "comparators" : "amplifiers"} go; it is in My library now.`);
        return;
      }
      const p = spiceParams();
      close(); o.place("spice", p);
      o.setStatus("ok", `${name}${p.part ? ` in ${p.part.text}` : ""}: click where it goes.`);
    }
    return { open, close, find, state: () => st, params: () => (st && st.model && !st.model.own ? spiceParams() : null) };
  }
  root.CadAddPart = CadAddPart;
  root.CadAddPart.usualOrder = usualOrder; root.CadAddPart.usualAmps = usualAmps; root.CadAddPart.usualCase = usualCase; root.CadAddPart.builtin = builtin;
})(typeof window !== "undefined" ? window : globalThis);
