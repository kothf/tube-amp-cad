/* =============================================================================
   Add part…: a part by its maker's part number, in three stages (the FRS of 2026-12-12):
   1 Search: the number, the kind of part (found by itself, or told), online libraries only or with
     the AI of the user's own key as well, and whether that AI is set up.
   2 Pick: the candidates with where each comes from (built in, the maker's model, a community
     library, written by the AI) and a datasheet link; the default package and any others to bundle.
   3 Check and save: the symbol with its pins, the SPICE model (to read, edit and test: it must read
     and find a DC operating point before it is saved), and which pin is on which pad in every
     package; then Save to My library (one part, all its packages; placed at once) or place it only.
   The model is found by spice-find.js in the public KiCad-Spice-Library and downloaded; the drawing
   follows from what the model is (spice-find.js recognise; else a box with the model's pins); the
   app's own parts and tubes come first. addpart-core.js has the parts without the DOM.
   Depends on: spice-find.js, spice-net.js, cad-components.js, board-core.js, mpn.js, part-lib.js,
   addpart-core.js; ai-client.js and ai-datasheet.js for the AI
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
    T.concat(ownTables(L)).forEach(([tab, type]) => Object.keys(L[tab] || {}).forEach(k => { const K = k.toUpperCase(); if (tries.some(s => fits(K, s)) && L.LIB[type(L[tab][k])] && (!best || K.length > best.key.length || (K === q && best.key.toUpperCase() !== q))) best = { key: k, type: type(L[tab][k]), params: { model: k } }; }));
    if (!best && /^(NE|LM|SE|SA|NA|TLC|ICM|LMC)?7?555/.test(q) && L.LIB.timer555) best = { key: "NE555", type: "timer555", params: { model: "NE555" } };
    if (best) best.what = L.LIB[best.type].name;
    return best;
  }

  // Resistor → resistor, LED stays LED
  const lowerWord = w => String(w || "").replace(/^[A-Z](?=[a-z])/, ch => ch.toLowerCase());
  // a passive's value as the inspector writes it (10 kΩ, 100 nF)
  function ownValue(own) {
    const L = root.CadLib, d = L && L.LIB[own.type];
    try { return d && d.value ? d.value({ type: own.type, params: Object.assign({}, d.defaults, own.params) }) : ""; } catch (e) { return ""; }
  }
  /** The app's other parts sold by a part number (relays, logic ICs, motor drivers, connectors, …):
      [table, type] for each part type whose default model is a key of one of CadLib's tables
      (the semiconductors' own tables are looked in above, by polarity) */
  const SEMI_TABLES = ["BJTS", "MOSFETS", "JFETS", "REGS", "SHUNTS", "DIODES", "ZENERS", "OPAMPS", "CHIPAMPS", "BRIDGES"];
  let owned = null;
  function ownTables(L) {
    if (owned) return owned;
    owned = [];
    const tabs = Object.keys(L).filter(k => /^[A-Z][A-Z0-9_]+$/.test(k) && !SEMI_TABLES.includes(k) && L[k] && typeof L[k] === "object" && !Array.isArray(L[k]));
    Object.keys(L.LIB || {}).forEach(type => {
      const d = L.LIB[type].defaults, m = d && d.model;
      if (typeof m !== "string" || m.length < 3) return;
      const tab = tabs.find(k => { const v = L[k][m]; return v && typeof v === "object" && !Array.isArray(v); });
      if (!tab) return;
      const had = owned.find(([t]) => t === tab);
      // one table for several types (SCR, triac, diac): the entry's own kind says which
      if (had) had.types.push(type); else { const e = [tab, m => (e.types.length > 1 && e.types.includes(m.kind) ? m.kind : e.types[0])]; e.types = [type]; owned.push(e); }
    });
    return owned;
  }
  /** The numbers of the app's own parts that builtin() looks in */
  function builtinNames() {
    const L = root.CadLib; if (!L) return [];
    return SEMI_TABLES.concat(ownTables(L).map(([t]) => t)).flatMap(t => Object.keys(L[t] || {}));
  }

  function CadAddPart(o) {
    // o: { thumb(type, params, w, h, big), place(type, params, more), library (CadLibrary), setStatus(kind, text), pasteModel(), index (url of spice-index.json),
    //      symbol(params) (a SPICE part's drawing for My library), openLibrary(), aiSettings(), palette() (the parts panel drawn again) }
    const F = root.SpiceFind, SN = root.SpiceNet, C = root.AddPartCore, $ = id => document.getElementById(id);
    const MODE_KEY = "tubecad_addpart_mode";
    let st = null;
    const aiCfg = () => (root.AiClient ? root.AiClient.load() : null);
    const aiReady = () => { const c = aiCfg(); return !!(c && root.AiClient.ready(c)); };
    const aiWho = () => { const c = aiCfg(); return c ? root.AiClient.who(c) : "the AI"; };
    const useAi = () => !!st && !st.forModel && $("addpart-mode").value === "ai" && aiReady();

    function build() {
      const m = document.createElement("div"); m.className = "modal"; m.id = "addpart-modal"; m.hidden = true;
      m.innerHTML = `<div class="modal-box addpart" role="dialog" aria-modal="true" aria-labelledby="addpart-title">
        <div class="addpart-head"><div class="insp-title" id="addpart-title">Add a part</div><button type="button" class="addpart-pill" id="addpart-ai"></button></div>
        <ol class="addpart-steps" id="addpart-steps" aria-label="Stages"><li>Search</li><li>Pick</li><li>Check and save</li></ol>
        <form class="addpart-row" id="addpart-form">
          <input type="text" id="addpart-pn" placeholder="6N23P, ECC88, DN2540N5-G, 1N4007, TL072CP…" autocomplete="off" spellcheck="false" maxlength="40" aria-label="Part number">
          <select id="addpart-cat" aria-label="Kind of part" title="What kind of part it is: found by itself (Any kind), or told, so only parts of that kind are offered">${C.CATEGORIES.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join("")}</select>
          <select id="addpart-mode" aria-label="Where to look" title="AI + online: the public libraries, and your AI (AI settings) for what they lack: aliases, the pinout of every package, the datasheet's ratings, a model written from the datasheet. Online libraries only: no AI, nothing sent to it."><option value="ai">AI + online</option><option value="online">Online libraries only</option></select>
          <button class="btn active" id="addpart-find" type="submit" title="Look the number up (Enter)">Find</button>
        </form>
        <div id="addpart-msg" class="insp-help" role="status" aria-live="polite"></div>
        <div id="addpart-body"></div>
        <div class="modal-actions"><button class="btn" id="addpart-paste" title="For a part the libraries do not have: paste or open the maker's SPICE model yourself">I have the model file…</button><button class="btn" id="addpart-blank" title="Draw the symbol and footprint yourself in Parts library… (New part…)">Draw a part yourself…</button><span class="addpart-gap"></span><button class="btn" id="addpart-cancel">Cancel</button><button class="btn" id="addpart-ok" disabled title="Put it on the sheet as a SPICE part, without keeping it in My library">Place without saving</button><button class="btn active" id="addpart-save" disabled title="Keep it in My library with every package ticked, and place it">Save to My library</button></div>
      </div>`;
      document.body.appendChild(m);
      m.addEventListener("mousedown", e => { if (e.target === m) close(); });
      m.addEventListener("keydown", e => {
        if (e.key === "Escape") { e.stopPropagation(); if (st && st.edit) { st.edit = false; render(); return; } close(); return; }
        // Tab goes round the dialog's own controls, not out to the page behind it
        if (e.key !== "Tab") return;
        const all = [...m.querySelectorAll("input, select, button, summary, textarea, a[href], [tabindex]")].filter(x => !x.disabled && x.offsetWidth > 0 && x.tabIndex >= 0);
        if (!all.length) return;
        const first = all[0], last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
      $("addpart-cancel").onclick = close;
      $("addpart-form").onsubmit = e => { e.preventDefault(); find(); };
      // a new number typed while the last one is still being looked up: Find takes it at once
      $("addpart-pn").addEventListener("input", () => { $("addpart-find").disabled = false; });
      $("addpart-cat").onchange = () => { if (st && st.pn) find(); };
      $("addpart-mode").onchange = () => { try { localStorage.setItem(MODE_KEY, $("addpart-mode").value); } catch (e) { /* private mode */ } pill(); if (st && st.model) render(); };
      $("addpart-ai").onclick = () => { if (o.aiSettings) o.aiSettings(); };
      $("addpart-ok").onclick = () => done(false);
      $("addpart-save").onclick = () => done(true);
      $("addpart-paste").onclick = () => { from = null; close(); o.pasteModel(); };
      $("addpart-blank").onclick = () => { from = null; close(); if (o.openLibrary) o.openLibrary(); o.setStatus("ok", "Parts library: press New part… to draw a symbol, then Draw… for its footprint."); };
      // back from AI settings: the pill and the choice follow
      m.addEventListener("focusin", () => pill());
    }
    // the AI's state at the top right: ready (and which), or the way to set it up
    function pill() {
      const b = $("addpart-ai"); if (!b) return;
      const ok = aiReady(), sel = $("addpart-mode");
      b.className = "addpart-pill " + (ok ? "ok" : "off");
      b.textContent = ok ? `AI ready: ${aiWho()}` : "Set up AI ⚙";
      b.title = ok ? `${root.AiClient.label(aiCfg())}, your own key: asked only in “AI + online”. Click to change it.` : "No AI key yet: the libraries are searched without it. Click to add your Claude, ChatGPT or Gemini key, or a local model (AI settings).";
      sel.options[0].disabled = !ok; sel.options[0].textContent = ok ? "AI + online" : "AI + online (set up AI first)";
      if (!ok && sel.value === "ai") sel.value = "online";
      b.hidden = !!(st && st.forModel);
    }
    function stage(n) { const ol = $("addpart-steps"); if (!ol) return; [...ol.children].forEach((li, i) => { li.className = i + 1 < n ? "done" : i + 1 === n ? "on" : ""; if (i + 1 === n) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); }); }
    // kind "busy": a spinner beside the text, and Find greyed out until the answer comes (or the number is changed)
    const say = (kind, text) => {
      const el = $("addpart-msg"), busy = kind === "busy"; el.className = "insp-help" + (kind ? " " + kind : ""); el.textContent = text || "";
      $("addpart-find").disabled = busy; $("addpart-body").setAttribute("aria-busy", busy ? "true" : "false");
    };
    let from = null;   // what had the focus before the dialog opened (+ Add part…): it gets it back
    function close() { const m = $("addpart-modal"); if (m) m.hidden = true; if (st && st.ctl) try { st.ctl.abort(); } catch (e) { /* gone */ } st = null; if (from && from.isConnected && from.focus) from.focus(); from = null; }
    // opts.forModel(model): only the model is wanted, for a part of the user's library that has none
    // ({ text, sub, name, pins }); the drawing and the package stay the part's own
    function open(pn, opts) {
      if (!$("addpart-modal")) build();
      if ($("addpart-modal").hidden) from = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
      const forModel = opts && typeof opts.forModel === "function" ? opts.forModel : null;
      st = { pn: "", list: [], model: null, busy: 0, forModel, alts: {}, cat: "auto" };
      $("addpart-title").textContent = forModel ? `A SPICE model for ${pn}` : "Add a part";
      $("addpart-ok").textContent = forModel ? "Use this model" : "Place without saving";
      $("addpart-paste").hidden = $("addpart-blank").hidden = !!forModel; $("addpart-save").hidden = !!forModel;
      $("addpart-cat").value = "auto"; $("addpart-cat").options[0].textContent = "Any kind";
      let saved = ""; try { saved = localStorage.getItem(MODE_KEY) || ""; } catch (e) { /* private mode */ }
      $("addpart-mode").value = saved === "online" ? "online" : "ai";
      pill(); $("addpart-mode").hidden = !!forModel; $("addpart-cat").hidden = !!forModel;
      $("addpart-pn").value = pn || ""; $("addpart-ok").disabled = $("addpart-save").disabled = true; say("", "");
      intro(); stage(1);
      document.body.appendChild($("addpart-modal")); $("addpart-modal").hidden = false;
      $("addpart-pn").focus();
      if (pn) return find();
      return Promise.resolve();
    }
    function intro() {
      $("addpart-body").innerHTML = `<div class="insp-help addpart-intro"><span>Type the maker's part number, an alias or a tube's name (Soviet names in either alphabet).</span> <details class="addpart-more" id="addpart-about"><summary>How it works</summary><span class="insp-help">The app's own parts and tubes come first. Other numbers are looked up in the public KiCad SPICE library and their model downloaded, so the part is simulated as its maker describes it; the app works out what it is and which pin is which. With your AI (AI + online) it also finds aliases, the pinout of every package and the datasheet's ratings, and writes a model from the datasheet when none is published, marked AI fitted. Pick the packages to bundle, check the pins and the model, then save it to My library.</span></details></div>`;
    }
    async function find() {
      const pn = $("addpart-pn").value.trim(), mine = ++st.busy;
      st.pn = pn; st.list = []; st.model = null; st.ai = null; st.chk = null; st.edit = false; st.alts = {}; st.cat = $("addpart-cat").value;
      $("addpart-body").innerHTML = ""; $("addpart-ok").disabled = $("addpart-save").disabled = true; $("addpart-cat").options[0].textContent = "Any kind"; stage(1);
      if (pn.length < 2 || (pn.length < 3 && !C.tubesFor(pn).length)) { say("warn", "Type at least three characters of the part number."); return; }
      say("busy", "Looking it up…");
      const pas = st.forModel ? null : C.passiveOf(pn), own = st.forModel ? null : builtin(pn) || (pas && root.CadLib && { key: String(pn).trim().toUpperCase(), type: pas.type, params: pas.params, what: root.CadLib.LIB[pas.type].name, from: "number", maker: pas.maker, size: pas.size }), tubes = st.forModel ? [] : C.tubesFor(pn);
      let ix = null, kix = null, failed = "";
      const KO = st.forModel ? null : root.KicadOnline;
      // the SPICE models' list and KiCad's own symbols, read together
      const [a, b] = await Promise.allSettled([F.load(o.index), KO ? KO.load(o.kicadIndex) : Promise.resolve(null)]);
      if (a.status === "fulfilled") ix = a.value; else failed = a.reason && a.reason.message;
      if (b.status === "fulfilled") kix = b.value;
      if (!st || mine !== st.busy) return;
      st.ix = ix; st.kix = kix;
      const list = tubes.map(t => ({ name: t.tube.commonName, kind: "tube", tube: t.tube, why: t.why === "exact" ? "exact" : "base", file: "" }))
        .concat(own ? [{ name: own.key, kind: "own", own, why: own.from || own.key.toUpperCase() === F.norm(pn) ? "exact" : "base", file: "" }] : [])
        .concat(ix ? F.candidates(ix, pn, 12) : [])
        // KiCad's own symbol and footprints (with the model found for it); a tube is the app's own
        .concat(kix ? KO.candidates(kix, pn, 3).map(k => ({ name: k.name, kind: "kicad", kicad: { lib: k.lib, desc: k.desc, cat: KO.catOf(k.lib) }, why: k.why, file: "" })).filter(k => k.kicad.cat !== "tube") : []);
      st.list = C.rank(list.filter(c => C.fits(c, st.cat)), pn);
      if (!st.list.length) {
        if (useAi()) { say("busy", `Not in the libraries: asking ${aiWho()}…`); await askAi(true, mine); return; }
        if (!ix && !(own || tubes.length)) { say("warn", `⚠ The list of models could not be read (${failed}). Check the connection and try again.`); return; }
        // close names, in case of a slip of the keys (TL72, 2N39O4): one press looks the right one up
        const close = F.near((ix ? [...ix.names.keys()] : []).concat(builtinNames()), pn, 6);
        const kind = st.cat !== "auto" ? ` of that kind (${(C.CATEGORIES.find(c => c[0] === st.cat) || [])[1]})` : "";
        say("warn", `No model of ${pn}${kind} in the library.${close.length ? "" : " The part number may be spelled differently there (try it without its last letters)."} ${st.forModel ? " If you have the maker's model file, cancel and press Model… to paste it." : aiReady() ? " Choose AI + online to have your AI look for it, or press “I have the model file…”." : " If you have the maker's model file, press “I have the model file…”; with an AI key (Set up AI) the AI can look for it too."}`);
        if (close.length) {
          $("addpart-body").innerHTML = `<div class="addpart-near" id="addpart-near"><span class="insp-help">Did you mean</span>${close.map(n => `<button type="button" class="btn addpart-nearbtn">${esc(n)}</button>`).join("")}</div>`;
          $("addpart-body").querySelectorAll(".addpart-nearbtn").forEach(b => { b.onclick = () => { $("addpart-pn").value = b.textContent; find(); }; });
        }
        return;
      }
      dkLookUp(pn);
      await take(0);
      // a model that can't be read (a PSpice digital one, a lossy line): the next candidates are tried, and the reason kept
      const bad = () => st && st.pn === pn && !st.model && !st.need && /⚠/.test($("addpart-msg").textContent);
      if (bad()) {
        const why = $("addpart-msg").textContent.replace(/^⚠\s*/, "").replace(/ Another of the list may work\.$/, "");
        for (let i = 1; i < Math.min(st.list.length, 4) && bad(); i++) await take(i);
        const got = st && st.pn === pn && st.model && st.list[st.k];
        if (got) say("ok", `${why} Showing ${got.kind === "kicad" ? `KiCad's ${got.name}, drawn and on the board but not simulated,` : got.name} instead.`);
      }
      // the AI for what the libraries can't say: a box's pins, pins the app could not tell apart
      if (st && st.pn === pn && useAi() && st.model && st.model.text && (st.sym === "box" || st.how === "ask")) askAi(false);
    }
    // ---- the AI ----
    // alone: nothing found in the libraries, the AI's answer is all there is
    async function askAi(alone, mine) {
      if (!st || !aiReady()) return;
      const at = st, pn = st.pn, who = aiWho();
      const ctl = typeof AbortController === "function" ? new AbortController() : null; st.ctl = ctl;
      st.ai = { busy: true, t0: Date.now() }; if (!alone) render();
      const timer = setTimeout(() => { if (ctl) ctl.abort(); }, 120000);
      const stale = () => !st || st !== at || st.pn !== pn || (mine !== undefined && alone && mine !== st.busy);
      try {
        // the AI searches the web first (the maker's datasheet and model), where its service can
        const cfg = aiCfg(), web = !!(root.AiClient.canWeb && root.AiClient.canWeb(cfg));
        let found = null;
        const text = await root.AiClient.chat(cfg, { system: C.AI_SYSTEM, messages: [{ role: "user", text: C.aiPrompt(pn, at.cat, web) }], maxTokens: 8000, web, onSources: s => { found = s; } }, null, ctl && ctl.signal);
        if (stale()) return;
        const r = C.aiRead(root.AiClient.extractJson(text), pn);
        st.ai = { res: r, web, sources: (found || []).slice(0, 12) };
        // the names it gives: models in the libraries under another name, and tubes
        // (the same part under its other names first, then the AI's own model of it, then the equivalents)
        const more = [], have = n => st.list.concat(more).some(x => x.name.toUpperCase() === n.toUpperCase());
        const named = (list, why) => list.forEach(a => {
          C.tubesFor(a).forEach(t => { if (!have(t.tube.commonName)) more.push({ name: t.tube.commonName, kind: "tube", tube: t.tube, why, via: a, file: "" }); });
          if (st.ix) F.candidates(st.ix, a, 3).filter(c => c.why !== "starts").forEach(c => { if (!have(c.name)) more.push(Object.assign({}, c, { why, via: a })); });
        });
        named(r.aliases, "alias");
        // a passive, an LED, a crystal, a fuse: the app's own part at the AI's value (simulated), its number for the board
        const mine2 = C.ownFromAi(r, root.CadLib);
        if (mine2 && root.CadLib.LIB[mine2.type]) more.push({ name: r.name, kind: "own", own: { key: r.name, type: mine2.type, params: mine2.params, what: root.CadLib.LIB[mine2.type].name, from: "ai" }, why: "ai", file: "" });
        else if (r.tube) more.push({ name: r.name, kind: "aitube", ai: r, why: "ai", file: "" });
        else if (r.spice) more.push({ name: r.name, kind: "ai", ai: r, why: "ai", file: "" });
        // no model and no tube, but pins: a part drawn and on the board, not simulated (a connector)
        else if (r.known && (r.packages.some(p => p.pins.length) || r.kicadSymbol)) more.push({ name: r.name, kind: "aipart", ai: r, why: "ai", file: "", kicad: { lib: "", desc: r.desc, cat: /connector|switch|other/.test(r.kind) || !r.kind ? "passive" : C.kindOf(r.kind) } });
        named(r.equivalents, "equiv");
        // one list, best match first; the candidate being looked at stays the one picked
        const was = st.list[st.k];
        st.list = C.rank(st.list.concat(more.filter(c => C.fits(c, st.cat))), pn);
        if (was) st.k = Math.max(0, st.list.indexOf(was));
        if (alone) {
          if (!st.list.length) { say("warn", `${who} found no ${pn}${r.notes ? `: ${r.notes}` : "."} Check the number, or press “I have the model file…”.`); render(); return; }
          dkLookUp(pn);
          await take(0);
          if (st && st.pn === pn && st.model && st.model.text) { aiPackages(); if (st.sym === "box") fillPadsFromAi(); render(); }
          return;
        }
        // a KiCad part with no model yet takes the AI's
        if (st.model && st.model.kicad && !st.model.kicad.spice) {
          const km = await kicadModel(st.list[st.k].name, st.busy);
          if (st && st.model && st.model.kicad && km) { st.model.kicad.spice = km.m; st.model.kicad.from = km.from; st.kmap = kmapOf(st.model.kicad.part, km.m); st.chk = null; }
          render(); return;
        }
        // a box whose pads were not set by hand: the AI's pinout puts them; a transistor's packages and pin orders as the AI gives them
        if (st.model && st.sym === "box") fillPadsFromAi();
        if (st.model && st.model.text && !st.pkgSet) aiPackages();
        render();
      } catch (e) {
        if (stale()) return;
        const msg = e && e.name === "AbortError" ? `${who} did not answer in 2 minutes` : (e && e.message) || String(e);
        st.ai = { err: msg, status: (e && e.status) || 0 };
        if (alone) { say("warn", `⚠ ${msg}. The libraries have no ${pn}: press Try again, or “I have the model file…”.`); renderAiOnly(); }
        else render();
      } finally { clearTimeout(timer); if (st === at) st.ctl = null; }
    }
    // nothing but the AI's failure to show: the way to try again
    function renderAiOnly() { $("addpart-body").innerHTML = aiBox(); bindAi(); }
    function aiPkgFor(sel) {
      const r = st.ai && st.ai.res; if (!r || !r.packages.length) return null;
      const want = String(sel.id).toUpperCase();
      return r.packages.find(p => C.caseName(p.case) === want || C.caseName(p.case).startsWith(want) || want.startsWith(C.caseName(p.case))) || null;
    }
    // the packages the AI names that the board has, its first as the default, each in the pin order the AI
    // gives (pad 1 first); only while the user has not chosen packages himself
    function aiPackages() {
      const r = st.ai && st.ai.res, fam = FAMILY[st.sym]; if (!r || !r.packages.length || multi()) return;
      const packs = packages().map(p => p.id), got = [];
      r.packages.forEach(a => {
        const id = packs.find(k => k === C.caseName(a.case)) || packs.find(k => C.caseName(a.case).startsWith(k) && /^(DIP|SOIC)/.test(k) === false && k.length > 3);
        if (!id || got.some(g => g.id === id)) return;
        let order = null;
        if (fam) {
          const letters = a.pins.slice().sort((x, y) => (+x.pad || 0) - (+y.pad || 0)).map(q => C.pinWord(q.name)).join("");
          order = ordersOf(id).includes(letters) ? letters : null;
        }
        got.push({ id, order });
      });
      if (!got.length) return;
      st.pkg = got[0].id; st.order = got[0].order; st.pads = null; st.padsSet = false; st.alts = {};
      got.slice(1).forEach(g => { st.alts[g.id] = { on: true, order: g.order }; });
      st.pkgAi = true;
    }
    function fillPadsFromAi() {
      const sel = pkgSels(); let changed = false;
      sel.forEach(s => {
        if (s.set) return;
        const p = C.padsFromAi(st.model.pins, aiPkgFor(s) || (s.def ? st.ai.res.packages[0] : null)); if (!p) return;
        const n = padCountOf(s.id); if (!n) return;
        const pads = p.map(x => (+x >= 1 && +x <= n ? String(x) : ""));
        if (s.def) { st.pads = pads; st.padsAi = true; } else { st.alts[s.id].pads = pads; st.alts[s.id].ai = true; }
        changed = true;
      });
      return changed;
    }
    function aiBox() {
      const a = st.ai; if (!a) return useAi() || st.forModel || !st.model || st.model.own || st.model.tube ? "" : aiReady() ? "" : "";
      if (a.busy) return `<div class="addpart-ai busy" id="addpart-aibox"><span class="addpart-spin"></span> ${esc(aiWho())} is ${root.AiClient.canWeb && root.AiClient.canWeb(aiCfg()) ? "searching the web for the datasheet and the maker's model, then reading " : "reading "}the aliases, the pinout of every package and the ratings…</div>`;
      if (a.err) return `<div class="addpart-ai warn" id="addpart-aibox">⚠ ${esc(a.err)} <button class="btn" type="button" id="addpart-airetry">Try again</button>${a.status === 401 || a.status === 403 ? ` <button class="btn" type="button" id="addpart-aiset">AI settings…</button>` : ""}</div>`;
      const r = a.res, R = r.ratings, f = v => +(+v).toPrecision(3);
      const rating = [isFinite(R.v) ? `${f(R.v)} V` : "", isFinite(R.i) ? `${f(R.i)} A` : "", isFinite(R.p) ? `${f(R.p)} W` : ""].filter(Boolean).join(", ");
      return `<div class="addpart-ai" id="addpart-aibox"><span><b>${esc(aiWho())} says</b>${r.desc ? `: ${esc(r.desc)}` : ""}${r.maker ? ` (${esc(r.maker)})` : ""}.${rating ? ` Rated ${esc(rating)}.` : ""}</span>
        ${r.aliases.length ? `<span>Also sold as ${esc(r.aliases.join(", "))}.</span>` : ""}${r.equivalents.length ? `<span>Equivalents: ${esc(r.equivalents.join(", "))}.</span>` : ""}
        ${r.packages.length ? `<span>Packages: ${r.packages.map(p => `${esc(p.label)}${p.pins.length ? ` (${p.pins.map(q => `${esc(q.pad)} ${esc(q.name)}`).join(", ")})` : ""}`).join("; ")}.</span>` : ""}
        ${r.datasheet ? `<a class="addpart-ds" href="${esc(r.datasheet)}" target="_blank" rel="noopener noreferrer">Datasheet ↗</a>` : ""}
        ${r.notes ? `<span class="muted">${esc(r.notes)}</span>` : ""}${r.problems.length ? `<span class="warn">${esc(r.problems.join(". "))}.</span>` : ""}
        ${a.sources && a.sources.length ? `<span class="addpart-src" id="addpart-src">Pages it read: ${a.sources.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.url)}">${esc(x.title)} ↗</a>`).join(" · ")}</span>` : ""}
        <span class="muted">${a.web ? (a.sources && a.sources.length ? "From the pages above: check the datasheet before you build." : "It searched the web but cites no page: check the datasheet.") : "From what the AI knows of the datasheet (this service cannot search the web): check it there."}</span></div>`;
    }
    function bindAi() {
      if ($("addpart-airetry")) $("addpart-airetry").onclick = () => { const alone = !st.model; if (alone) say("busy", `Asking ${aiWho()}…`); askAi(alone, st.busy); };
      if ($("addpart-aiset")) $("addpart-aiset").onclick = () => { if (o.aiSettings) o.aiSettings(); };
      if ($("addpart-askai")) $("addpart-askai").onclick = () => askAi(false);
    }

    // the maker's junction data from DigiKey (with the user's key): Ptot, Rθjc, Tjmax; the dialog shows
    // them and the part takes them (else the package's typical values)
    function dkLookUp(pn) {
      const S = root.PartSearch, N = root.PartNo; st.dk = null;
      if (!S || !S.ready() || !N || !N.thermal) return;
      const at = st;
      S.product(pn).then(p => { if (st !== at || st.pn !== pn) return; st.dk = p ? S.specsOf(p) : false; if (st.model && st.model.text) render(); })
        .catch(() => { if (st === at && st.pn === pn) { st.dk = false; if (st.model && st.model.text) render(); } });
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
    // the datasheet: the maker's own PDF when DigiKey (with the user's key) or the AI gave its address, else DigiKey's search for the number, whose product page links it
    function dsUrl(name) {
      const r = st.ai && st.ai.res;
      if (st.dk && st.dk.datasheet && (!name || name === st.pn)) return [st.dk.datasheet, `${st.pn}: the maker's datasheet (address from DigiKey)`];
      if (r && r.datasheet && (!name || name === st.pn || name === r.name)) return [r.datasheet, `${name || st.pn}: the datasheet's address as the AI gave it`];
      const n = name || st.pn;
      return [`https://www.digikey.com/en/products/result?keywords=${encodeURIComponent(n)}`, `DigiKey's search for ${n}: its product page has the datasheet`];
    }
    function dsLink(name, short) { const [url, title] = dsUrl(name); return `<a class="addpart-ds" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(title)}">${short ? "Datasheet ↗" : "Open the datasheet ↗"}</a>`; }
    function junctionLine() {
      const j = junction(); if (!j) return "";
      const fm = v => (v >= 10 ? String(Math.round(v)) : String(+(+v).toPrecision(3)));
      const why = st.dk === null && root.PartSearch && root.PartSearch.ready() ? " Asking DigiKey…" : j.src === (root.PartNo.typicalThermal(fpName()) || {}).src && !(root.PartSearch && root.PartSearch.ready()) ? " With a DigiKey key (BOM ▸ options ▾ ▸ DigiKey key and currency…) the maker's values are taken." : "";
      return `<details class="addpart-more" id="addpart-details"><summary>Thermal data</summary><p class="insp-help" id="addpart-junction" title="For the board's thermal map: the die inside the package is sized to Rθjc and the junction is checked against Tjmax. The part's fields keep them; type the datasheet's values over them if they differ.">Junction: Ptot ${fm(j.ptot)} W, Rθjc ${fm(j.rjc)} °C/W, Tjmax ${Math.round(j.tjmax)} °C (${esc(j.src)}).${why}</p></details>`;
    }
    // a tube the AI described (none of the app's): a custom tube, its model the similar tube's fitted
    // to nothing, with the AI's Koren numbers where it gave them; marked as the AI's
    function aiTube(r) {
      const A = root.AiDatasheet, T = r.tube || {}, kind = /pent|tetrode|beam/.test(r.kind) ? "pentode" : "triode";
      const j = { name: r.name, kind, type: r.desc || (kind === "pentode" ? "Pentode" : "Triode"), socket: T.socket, pinCount: T.pinCount, heater: T.heater, ratings: T.ratings, pinout: T.pinout, curves: { points: [] }, similar: (r.equivalents || [])[0] || "", notes: r.notes };
      const t = A.read(j); A.model(t);
      const K = T.koren || {}, n = v => (isFinite(+v) && +v > 0 ? +(+v).toPrecision(5) : NaN);
      if (kind === "triode" && t.tube.koren.Triode) {
        const k = t.tube.koren.Triode, set = { mu: n(K.mu), kg: n(K.kg1 !== undefined ? K.kg1 : K.kg), kp: n(K.kp), kvb: n(K.kvb), x: n(K.ex !== undefined ? K.ex : K.x) };
        Object.entries(set).forEach(([key, v]) => { if (isFinite(v)) k[key] = v; });
      }
      if (kind === "triode" && Object.keys(K).length) t.problems = t.problems.filter(x => !/plate-curve points/.test(x));
      t.tube.type = t.tube.type.replace(/ \(from a datasheet\)$/, "") + " (AI fitted)"; t.tube.origin = "AI fitted"; t.tube.custom.source = "ai";
      if ((root.TUBE_DATABASE || []).some(u => !u.custom && u.commonName.toLowerCase() === t.tube.commonName.toLowerCase())) { const nm = t.tube.commonName + "-AI"; t.tube.commonName = t.tube.nameGost = t.tube.nameWestern = nm; }
      return t;
    }
    // download candidate k and show what it is; given: the model already in hand (a value set, the text edited, the AI's)
    async function take(k, given, keep) {
      const c = st.list[k], mine = ++st.busy; st.k = k; st.model = null; st.need = null; st.chk = null; st.edit = false; $("addpart-ok").disabled = $("addpart-save").disabled = true;
      if (c.own) { st.model = { own: c.own }; st.sym = null; st.amps = 1; st.pkg = null; st.order = null; say("", ""); render(); return; }
      if (c.tube) { st.model = { tube: c.tube }; st.sym = null; st.pkg = null; say("", ""); render(); return; }
      if (c.kind === "aitube") { try { st.model = { aitube: aiTube(c.ai) }; } catch (e) { say("warn", `⚠ ${c.name}: ${e.message}`); render(); return; } st.sym = null; st.pkg = null; say("", ""); render(); return; }
      if (c.kind === "kicad") { await takeKicad(c, mine); return; }
      if (c.kind === "aipart") { await takeAiPart(c, mine); return; }
      if (c.kind === "ai" && !given) given = aiModel(c);
      say("busy", given ? `Looking at the model of ${c.name}…` : `Downloading the model of ${c.name}…`);
      let m;
      try {
        if (given instanceof Error) throw given;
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
      if (!keep) { st.amps = st.sym === "opamp" || st.sym === "comp" ? usualAmps(st.pn, st.sym === "comp") : 1; st.pkg = null; st.order = null; st.pads = null; st.padsSet = false; st.alts = {}; st.pkgSet = false; st.pkgAi = false; }
      if (st.ai && st.ai.res && st.sym === "box") fillPadsFromAi();
      say("", ""); render();
    }
    // ---- KiCad's own symbol and footprints ----
    // the symbol, the footprints its filters allow (as many pads as pins) and a model for it: the
    // SPICE library's by the same name, else the AI's; each model pin on a symbol pin by name
    async function takeKicad(c, mine) {
      const KO = root.KicadOnline, kix = st.kix;
      say("busy", `Downloading ${c.name}'s symbol and footprints from KiCad's libraries…`);
      let g, ids, fps = {};
      try {
        g = await KO.getPart(kix, { name: c.name, lib: c.kicad.lib });
        ids = KO.footprintsFor(kix, g.part, 5);
        const got = await Promise.allSettled(ids.map(id => KO.getFootprint(kix, id)));
        got.forEach((r, i) => { if (r.status === "fulfilled") fps[ids[i]] = r.value; });
        ids = ids.filter(id => fps[id]);
      } catch (e) { if (st && mine === st.busy) { say("warn", `⚠ ${c.name}: ${e.message}.`); render(); } return; }
      if (!st || mine !== st.busy) return;
      const m = await kicadModel(c.name, mine);
      if (!st || mine !== st.busy) return;
      st.model = { kicad: { part: g.part, fps, ids, spice: m ? m.m : null, from: m ? m.from : null } };
      st.kpkg = ids[0] || ""; st.kalts = {}; st.sym = null; st.pkg = null;
      st.kmap = m ? kmapOf(g.part, m.m) : [];
      say("", ""); render();
    }
    // a part with no SPICE model (a connector, a switch) as the AI describes it: KiCad's symbol and
    // footprint where it names them (else a box with its pins), the footprints KiCad's filters allow
    async function takeAiPart(c, mine) {
      const KO = root.KicadOnline, kix = st.kix, r = c.ai, pk = r.packages.find(p => p.pins.length) || null;
      say("busy", `Making ${c.name} from ${aiWho()}'s pinout…`);
      let part = null, ids = [], fps = {};
      const sym = kix && KO.symbolOf(kix, r.kicadSymbol);
      if (sym) { try { part = (await KO.getPart(kix, sym)).part; part.src = `KiCad: ${sym.lib}`; } catch (e) { part = null; } }
      if (!st || mine !== st.busy) return;
      if (!part) {
        if (!pk) { say("warn", `⚠ ${aiWho()} gives no pins for ${c.name}: draw it yourself (Draw a part yourself…).`); render(); return; }
        const line = /connector|switch|other/.test(r.kind);
        part = { id: "", name: r.name, prefix: line ? "X" : "DA", desc: r.desc, keywords: "", datasheet: r.datasheet, units: [root.PartLib.boxSymbol(pk.pins.map(q => ({ num: q.pad, name: q.name === q.pad ? "" : q.name, side: line ? "left" : undefined })))], fp: "", fpHint: "", filters: "", src: `Add part (${aiWho()})` };
      } else { part.name = r.name; if (r.desc) part.desc = r.desc; if (r.datasheet) part.datasheet = r.datasheet; }
      if (kix) {
        ids = (KO.hasFootprint(kix, r.kicadFootprint) ? [r.kicadFootprint] : []).concat(KO.footprintsFor(kix, part, 5)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 5);
        const got = await Promise.allSettled(ids.map(id => KO.getFootprint(kix, id)));
        got.forEach((g, i) => { if (g.status === "fulfilled") fps[ids[i]] = g.value; });
        ids = ids.filter(id => fps[id]);
      }
      if (!st || mine !== st.busy) return;
      st.model = { kicad: { part, fps, ids, spice: null, from: null } };
      st.kpkg = ids[0] || ""; st.kalts = {}; st.sym = null; st.pkg = null; st.kmap = [];
      say("", ""); render();
    }
    // a model for a KiCad part: { m, from (the candidate it came from) } or null
    async function kicadModel(name, mine) {
      const pick = st.ix ? F.candidates(st.ix, name, 4).filter(x => x.why !== "starts") : [];
      for (const x of pick) {
        try { const m = await F.get(st.ix, x); if (!st || mine !== st.busy) return null; if (missingParam(m)) continue; m.is = F.recognise(m, st.pn); return { m, from: x }; } catch (e) { /* the next */ }
      }
      const r = st.ai && st.ai.res;
      if (r && r.spice) { const a = { name: r.name, kind: "ai", ai: r, why: "ai", file: "" }, m = aiModel(a); if (!(m instanceof Error)) { try { m.is = F.recognise(m, st.pn); return { m, from: a }; } catch (e) { return null; } } }
      return null;
    }
    // every pin of a part's units: [{ id, num, name, unit }]
    const kpins = part => part.units.flatMap((u, k) => u.pins.map(p => ({ id: p.id, num: String(p.num || p.id), name: p.name || "", unit: k + 1 })));
    function kmapOf(part, m) {
      const roles = m.is && m.is.sym !== "box" && m.is.how !== "ask" ? m.is.map : null;
      return C.kicadMap(kpins(part), { pins: m.pins.map(String), roles });
    }
    // the model's own check: the drawing the app finds for it, in its test circuit
    function kcheck() {
      const k = st.model.kicad, m = k.spice; if (!m) return null;
      const sym = m.is && m.is.how !== "ask" ? m.is.sym : "box";
      const p = { name: m.sub, text: m.text, sub: m.sub, sym, pinNames: m.pins.slice(), map: sym === "box" ? m.pins.map((_, i) => String(i + 1)) : m.is.map.slice() };
      const key = JSON.stringify([p.text, p.sub, p.sym, p.map]);
      if (!st.chk || st.chk.key !== key) st.chk = Object.assign(sym === "box" ? { ok: true, ms: 0, text: "The model reads; a part of this kind has no test circuit, so its operating point is found when you simulate.", volts: {}, warnings: [] } : C.sanity(p), { key });
      return st.chk;
    }
    // a library footprint as a small picture: pads (numbered), silkscreen
    function libFpSvg(f) {
      if (!f || !f.pads || !f.pads.length) return "";
      const xs = f.pads.flatMap(p => [p.x - p.w / 2, p.x + p.w / 2]), ys = f.pads.flatMap(p => [p.y - p.h / 2, p.y + p.h / 2]);
      (f.silk || []).forEach(g => { if (g.t === "line") { xs.push(g.x1, g.x2); ys.push(g.y1, g.y2); } else if (g.t === "circle") { xs.push(g.x - g.r, g.x + g.r); ys.push(g.y - g.r, g.y + g.r); } });
      const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys), w = Math.max(x2 - x1, 1), h = Math.max(y2 - y1, 1), s = Math.max(w, h) / 60;
      const pads = f.pads.map(p => (p.shape === "rect" ? `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" class="${p.smd ? "smd" : "pad"}"/>` : `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.w / 2}" ry="${p.h / 2}" class="${p.smd ? "smd" : "pad"}"/>`) + (p.drill ? `<circle cx="${p.x}" cy="${p.y}" r="${p.drill / 2}" class="drill"/>` : "")
        + `<text x="${p.x}" y="${p.y + Math.min(p.w, p.h) * 0.18}" font-size="${Math.min(p.w, p.h) * 0.55}" text-anchor="middle" class="num">${esc(p.num)}</text>`).join("");
      const silk = (f.silk || []).map(g => (g.t === "line" ? `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>` : g.t === "circle" ? `<circle cx="${g.x}" cy="${g.y}" r="${g.r}"/>` : "")).join("");
      return `<svg class="addpart-fp" id="addpart-fp" viewBox="${x1 - s * 4} ${y1 - s * 4} ${w + s * 8} ${h + s * 8}" role="img" aria-label="Footprint ${esc(f.name)}, seen from the top"><g class="silk" stroke-width="${s}">${silk}</g>${pads}</svg>`;
    }
    const kfpName = id => String(id).split(":")[1] || String(id);
    // the KiCad packages chosen: the default, then the others ticked
    const ksels = () => { const k = st.model.kicad; return [st.kpkg].concat(k.ids.filter(id => id !== st.kpkg && st.kalts[id])).filter(id => k.fps[id]); };
    // a symbol pin's pad missing from a footprint
    const padMissing = (f, pins) => { const have = new Set(f.pads.map(p => String(p.num))); return [...new Set(pins.map(p => p.num))].filter(n => !have.has(n)); };
    function renderKicad(cands) {
      const host = $("addpart-body"), c = st.list[st.k], k = st.model.kicad, part = k.part, m = k.spice, pins = kpins(part), sels = ksels();
      stage(3);
      if (st.cat === "auto") $("addpart-cat").options[0].textContent = `Any kind (found: ${(C.CATEGORIES.find(q => q[0] === c.kicad.cat) || [])[1]})`;
      const tmp = { parts: [part], footprints: Object.fromEntries(Object.entries(k.fps).map(([id, f]) => [kfpName(id), f])) };
      const shown = Object.assign({}, part, { fp: kfpName(st.kpkg) }), prm = root.PartLib.params(tmp, shown, 1);
      const chk = kcheck(), pv = C.provenance(c), mpv = k.from ? C.provenance(st.edited ? Object.assign({}, k.from, { edited: true }) : k.from) : null;
      const used = st.kmap.filter(Boolean), dupe = used.find((x, i) => used.indexOf(x) !== i), unset = m ? m.pins.findIndex((_, i) => !st.kmap[i]) : -1;
      const miss = st.kpkg ? padMissing(k.fps[st.kpkg], pins) : [];
      const others = k.ids.filter(id => id !== st.kpkg);
      const pkgs = k.ids.length ? `<div class="addpart-sec" id="addpart-pkgs"><div class="addpart-h">Packages <span class="muted">from KiCad's footprint library</span></div>
          <label class="addpart-f"><span>Default package</span><select id="addpart-pkg">${k.ids.map(id => `<option value="${esc(id)}">${esc(kfpName(id))}</option>`).join("")}</select></label>
          ${others.length ? `<div class="addpart-alts" id="addpart-alts" title="Bundled with the part in My library: a placed part can change to any of them in its inspector (Package), and the board offers them"><span class="insp-help">Also bundle:</span>${others.map(id => `<span class="addpart-alt"><label><input type="checkbox" data-pkg="${esc(id)}"${st.kalts[id] ? " checked" : ""}> ${esc(kfpName(id))}</label></span>`).join("")}</div>` : ""}</div>`
        : `<p class="insp-help warn" id="addpart-nofp">KiCad's library has no footprint this symbol's filters allow with ${pins.length} pads. Save it and draw one in Parts library… (Draw… under Footprint).</p>`;
      const modelSel = i => `<select class="addpart-node-s" data-pin="${esc(pins[i].id)}" aria-label="SPICE node of pin ${esc(pins[i].num)}"><option value="">—</option>${m.pins.map((q, j) => { const nm = String(q).toUpperCase(), role = m.is && m.is.how !== "ask" && m.is.sym !== "box" ? m.is.map[j] : ""; return `<option value="${j}"${st.kmap[j] === pins[i].id ? " selected" : ""}>${j + 1}${nm !== String(j + 1) ? ` ${esc(nm)}` : ""}${role && role !== nm ? ` (${esc(role)})` : ""}</option>`; }).join("")}</select>`;
      const rows = pins.map((p, i) => {
        const node = m ? modelSel(i) : "—";
        const cells = sels.map(id => { const has = k.fps[id].pads.some(q => String(q.num) === p.num); return `<td class="${has ? "" : "addpart-red"}">${has ? esc(p.num) : "no pad"}</td>`; }).join("");
        return `<tr><td>${part.units.length > 1 ? `${String.fromCharCode(64 + p.unit)} · ` : ""}${esc(p.num)}${p.name && p.name !== "~" ? ` <span class="muted">${esc(p.name)}</span>` : ""}</td><td>${node}</td>${cells}</tr>`;
      }).join("");
      const askAiBtn = !m && !st.ai && useAi() ? `<button class="btn" type="button" id="addpart-askai" title="Ask ${esc(aiWho())} for a model of ${esc(c.name)} (it searches the web for the maker's model first)">Ask ${esc(aiWho())} for a model</button>` : "";
      host.innerHTML = `<div class="addpart-left">${cands}${pkgs}${aiBox()}${askAiBtn}</div>
        <div class="addpart-right">
          <div class="addpart-sec" id="addpart-pane-sym"><div class="addpart-h">Symbol <span class="addpart-badge ${pv.id}" title="${esc(pv.title)}">${esc(pv.label)}</span></div>
            <div class="addpart-found"><img id="addpart-pic" alt="" src="${o.thumb("part", prm, 150, 110, true)}">${libFpSvg(k.fps[st.kpkg])}
            <div><b>${esc(part.name)}</b><span>${esc(part.desc || c.kicad.desc)}</span>${part.units.length > 1 ? `<span>${part.units.length} units, placed together</span>` : ""}<span class="muted">${esc(part.src || "")}</span>${part.datasheet ? `<a class="addpart-ds" href="${esc(part.datasheet)}" target="_blank" rel="noopener noreferrer">Datasheet ↗</a>` : dsLink()}</div></div></div>
          <div class="addpart-sec" id="addpart-pane-spice"><div class="addpart-h">SPICE model ${m ? `<span class="muted">${esc(m.sub)}</span>${mpv ? ` <span class="addpart-badge ${mpv.id}" title="${esc(mpv.title)}">${esc(mpv.label)}</span>` : ""}` : ""}</div>
            ${m ? `<pre class="addpart-code" id="addpart-code">${codeHtml(m.text)}</pre><div class="addpart-bar"><button class="btn" type="button" id="addpart-check" title="Read the model and find its DC operating point in a small test circuit for its kind of part">Check operating point</button></div>
              <p class="insp-help ${chk.ok ? "addpart-okline" : "warn"}" id="addpart-chk">${chk.ok ? "✓ " : "⚠ "}${esc(chk.text)}${chk.warnings.length ? ` ${esc(chk.warnings.slice(0, 3).join(". "))}.` : ""}</p>
              <p class="insp-help muted">${esc(k.from && k.from.file ? sourceOf(k.from) : k.from && k.from.ai ? `Written by ${aiWho()}${k.from.ai.spice && k.from.ai.spice.basis ? `: ${k.from.ai.spice.basis}` : ""}` : "")}</p>`
              : c.kind === "aipart" ? `<p class="insp-help" id="addpart-nomodel">${esc(c.name)} needs no SPICE model (${esc(c.ai.kind || "a part")}): it is drawn and goes on the board, but is not simulated. ${part.src && /^KiCad/.test(part.src) ? "The symbol is KiCad's" : "The symbol is a box with the AI's pins"}${k.ids.length && k.ids[0] === c.ai.kicadFootprint ? ", the footprint the one the AI names" : ""}: check the pins against the datasheet.</p>`
              : `<p class="insp-help warn" id="addpart-nomodel">No SPICE model of ${esc(c.name)} was found: the part is drawn and goes on the board, but it is not simulated.${useAi() ? "" : " With AI + online your AI can look for one."}</p>`}</div>
          <div class="addpart-sec" id="addpart-pins"><div class="addpart-h">Pins and pads</div>
            <table class="addpart-matrix" id="addpart-matrix"><tr><th>Symbol pin</th><th>SPICE node</th>${sels.map((id, i) => `<th title="${esc(id)}">${esc(kfpName(id))}${i ? "" : " · default"}</th>`).join("")}</tr>${rows}</table>
            ${dupe ? `<p class="insp-help warn" id="addpart-pinbad">Two pins of the model are on the same symbol pin: one node, one pin.</p>` : unset >= 0 ? `<p class="insp-help warn" id="addpart-pinbad">Give pin ${unset + 1} (${esc(String(m.pins[unset]).toUpperCase())}) of the model a symbol pin.</p>` : m ? `<p class="insp-help">The model's pins are put on the symbol's by name: check them against the datasheet.</p>` : ""}
            ${miss.length ? `<p class="insp-help warn" id="addpart-padbad">${esc(kfpName(st.kpkg))} has no pad ${esc(miss.join(", "))}: choose another package.</p>` : ""}</div></div>`;
      bindCands(); bindAi();
      host.querySelectorAll(".addpart-node-s").forEach(sel => { sel.onchange = () => { const pin = sel.dataset.pin; st.kmap = st.kmap.map(x => (x === pin ? "" : x)); if (sel.value !== "") st.kmap[+sel.value] = pin; render(); }; });
      host.querySelectorAll("#addpart-alts input[type=checkbox]").forEach(cb => { cb.onchange = () => { st.kalts[cb.dataset.pkg] = cb.checked; render(); }; });
      if ($("addpart-pkg")) { $("addpart-pkg").value = st.kpkg; $("addpart-pkg").onchange = () => { delete st.kalts[$("addpart-pkg").value]; st.kpkg = $("addpart-pkg").value; render(); }; }
      if ($("addpart-check")) $("addpart-check").onclick = () => { st.chk = null; render(); };
      $("addpart-ok").hidden = true;
      $("addpart-save").textContent = "Save to My library";
      const blocked = !!dupe || unset >= 0 || miss.length > 0 || (m && !chk.ok);
      $("addpart-save").disabled = blocked;
      $("addpart-save").title = m && !chk.ok ? "The model must read and find an operating point before it is saved (see the SPICE model)" : "Keep it in My library with every package ticked, and place it";
    }
    // into My library: KiCad's drawing, the model on its pins, the footprints chosen (a pin's number is its pad)
    function doneKicad() {
      const c = st.list[st.k], k = st.model.kicad, part = JSON.parse(JSON.stringify(k.part)), pn = st.pn, r = st.ai && st.ai.res, lib = o.library.get();
      const fps = {}, pkgs = ksels().map(id => {
        const f = JSON.parse(JSON.stringify(k.fps[id])), same = (a, b) => JSON.stringify(a.pads) === JSON.stringify(b.pads);
        let name = kfpName(id); for (let n = 2; lib.footprints[name] && !same(lib.footprints[name], f); n++) name = `${kfpName(id)}-${n}`;
        f.name = name; fps[name] = f;
        const pads = {}; kpins(part).forEach(p => { pads[p.id] = p.num; });
        return { id: kfpName(id), label: kfpName(id), fp: name, pads };
      });
      part.pkgs = pkgs; part.pkg = pkgs.length ? pkgs[0].id : ""; part.fp = pkgs.length ? pkgs[0].fp : "";
      if (k.spice) part.spice = { text: k.spice.text, sub: k.spice.sub, map: st.kmap.slice() };
      part.keywords = [part.keywords, pn].concat(r ? r.aliases : []).filter(Boolean).join(" ");
      part.provenance = c.kind === "aipart" ? "ai" : "kicad"; part.set = { partno: pn };
      if (!part.datasheet && r && r.datasheet) part.datasheet = r.datasheet;
      const was = lib.parts.some(q => q.name.toLowerCase() === part.name.toLowerCase());
      // all its units are placed together, stacked as the sheet stacks them
      const id = o.library.addPart(part, fps);
      close(); o.place("part", Object.assign(o.library.paramsOf(id, 1), { partno: pn }));
      o.setStatus("ok", `${c.name} ${was ? "replaces the one" : "is"} in My library with ${/^KiCad/.test(part.src || "") ? "KiCad's symbol" : "a box symbol"}${pkgs.length ? ` and ${pkgs.length > 1 ? `${pkgs.length} footprints` : "footprint"}` : ""}${k.spice ? "" : " (no model: not simulated)"}; click where it goes.`);
    }
    // the AI's model text as a model: its first subcircuit or model, its pins in the order the AI gave
    function aiModel(c) {
      try {
        const s = C.sanitize(c.ai.spice.code), items = SN.list(s.text);
        if (!items.length) return new Error("the AI's model has no .SUBCKT or .MODEL that the app can read");
        const it = items.find(x => x.kind === "subckt") || items[0], m = F.cut(s.text, it.name);
        if (m.kind === "subckt" && c.ai.spice.order.length === m.pins.length && !m.hint) m.hint = c.ai.spice.order.join(" ");
        return Object.assign(m, { file: "" });
      } catch (e) { return e; }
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
    function ordersOf(pkg) {
      const fam = FAMILY[st.sym], B = root.BoardCore; if (!fam) return [];
      if (pkg === "SOT-23" && CASES[fam].smd) return [CASES[fam].smd];
      return CASES[fam].orders.filter(ord => B.footprint(`${pkg}-${ord}`));
    }
    const orders = () => ordersOf(st.pkg);
    const fpOf = s => (FAMILY[st.sym] ? `${s.id}-${s.order}` : s.id);
    function fpName() { return fpOf({ id: st.pkg, order: st.order }); }
    // the packages chosen: the default first, then the others ticked ({ id, order, pads, def, set })
    function pkgSels() {
      const out = st.pkg ? [{ id: st.pkg, order: st.order, pads: st.pads, def: true, set: st.padsSet }] : [];
      Object.entries(st.alts || {}).forEach(([id, a]) => { if (a.on && id !== st.pkg) out.push({ id, order: a.order, pads: a.pads, def: false, set: a.set }); });
      return out;
    }
    const pkgLabel = s => { const fam = FAMILY[st.sym]; return fam ? `${s.id}, ${String(s.order || "").split("").join(" ")}` : (DIODE_NAMES[s.id] || s.id).replace(/^WIRE-(\d+)$/, "Wire pads ($1)"); };
    // what goes on the sheet: a SPICE part's params, in the default package or in sel's
    function spiceParams(sel) {
      const m = st.model, S = root.CadLib.SPICE_SYMS[st.sym], N = root.PartNo, name = st.list[st.k].name, s = sel || { id: st.pkg, order: st.order, pads: st.pads };
      const p = { name, text: m.text, sub: m.sub, sym: st.sym, pinNames: S ? m.pins.slice() : m.pins.map(x => String(x).toUpperCase()), map: S ? st.map.slice() : m.pins.map((_, i) => String(i + 1)) };
      p.partno = st.pn; if (st.sym === "reg" && st.adj) p.adj = true;
      if (padCountOf(s.id) && s.pads && s.pads.some((x, i) => x !== String(i + 1))) p.pads = s.pads.slice();
      const j = junction(); if (j) { p.ptot = j.ptot; p.rjc = j.rjc; p.tjmax = j.tjmax; p.tsrc = j.src; }
      if (N && s.id) p.part = { no: N.norm(st.pn), maker: "", text: FAMILY[st.sym] ? s.id : (DIODE_NAMES[s.id] || s.id).replace(/^WIRE-(\d+)$/, "wire pads").replace(/ \(.*$/, "").replace(/,.*$/, ""), fp: fpOf(s), source: "Add part" };
      return p;
    }
    const sourceOf = c => (c.file ? "Model from " + c.file.split("/").slice(1, 3).filter(x => !/^(Manufacturer|uncategorized)$/i.test(x)).join(" / ") : c.ai ? `Written by ${aiWho()}` : "");
    const multi = () => (st.sym === "opamp" || st.sym === "comp") && st.amps > 1;
    // ---- the candidates (stage 2) ----
    function candRows() {
      if (!st.list.length) return "";
      const kindText = x => (x.kind === "aipart" ? `no model needed${x.ai.desc ? `: ${x.ai.desc}` : ""}` : x.kicad ? `symbol + footprints${x.kicad.desc ? `: ${x.kicad.desc}` : ""}` : x.tube ? `${x.tube.type}` : x.own ? (x.own.from ? `the app's ${lowerWord(x.own.what)}, ${ownValue(x.own)}` : "built into the app") : x.kind === "aitube" ? "tube, Koren model" : x.ai ? "model written from the datasheet" : `${F.KINDS[x.kind] || "model"}${x.kind === "X" && x.pins ? `, ${x.pins} pins` : ""}`);
      return `<div class="addpart-sec"><div class="addpart-h">Candidates</div><div class="addpart-cands" role="radiogroup" aria-label="Candidates" id="addpart-cands">${st.list.map((x, i) => {
        const pv = C.provenance(i === st.k && st.edited ? Object.assign({}, x, { edited: true }) : x);
        return `<label class="addpart-cand${i === st.k ? " on" : ""}"><input type="radio" name="addpart-cand" value="${i}"${i === st.k ? " checked" : ""}><span class="addpart-cn"><b>${esc(x.name)}</b>${x.why === "alias" ? `<span class="muted">as ${esc(x.via || "an alias")}</span>` : x.why === "equiv" ? `<span class="muted">equivalent</span>` : x.why !== "exact" && x.why !== "ai" && !x.ai ? `<span class="muted">near ${esc(st.pn)}</span>` : ""}</span><span class="addpart-ck">${esc(kindText(x))}</span><span class="addpart-badge ${pv.id}" title="${esc(pv.title)}">${esc(pv.label)}</span>${x.file ? `<span class="muted addpart-src" title="${esc(x.file)}">${esc(sourceOf(x).replace(/^Model from /, ""))}</span>` : ""}${x.own || x.tube ? "" : dsLink(x.ai ? x.ai.name : x.name, true)}</label>`;
      }).join("")}</div></div>`;
    }
    // the packages: the default one, and others to bundle with it in My library
    function pkgRows(packs, fam, ords, amps) {
      if (!packs.length) return amps || "";
      const others = packs.filter(p => p.id !== st.pkg && !/^WIRE-/.test(p.id));
      const words = fam ? st.order.split("").map(l => CASES[fam].words[l]).join(", ") : "";
      return `<div class="addpart-sec" id="addpart-pkgs"><div class="addpart-h">Packages</div>${amps || ""}${st.pkgAi ? `<p class="insp-help" id="addpart-pkgai">The packages and pin orders ${esc(aiWho())} gives: check them against the datasheet.</p>` : ""}
        <label class="addpart-f"><span>Default package</span><select id="addpart-pkg">${packs.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select></label>
        ${fam && ords.length > 1 ? `<label class="addpart-f" title="Hold the part with its marking facing you and its legs down: the pins from left to right. The usual order for this kind of number is offered; the datasheet has the last word."><span>Pins, left to right</span><select id="addpart-order">${ords.map(x => `<option value="${x}">${x.split("").join(" ")}</option>`).join("")}</select></label><p class="insp-help addpart-check">${esc(words)}: check this against the datasheet, makers differ.</p>` : ""}
        ${others.length && !st.forModel ? `<div class="addpart-alts" id="addpart-alts" title="Bundled with the part in My library: a placed part can change to any of them in its inspector (Package), and the board offers them"><span class="insp-help">Also bundle:</span>${others.map(p => {
          const a = st.alts[p.id] || {}, os = fam ? ordersOf(p.id) : [];
          return `<span class="addpart-alt"><label><input type="checkbox" data-pkg="${esc(p.id)}"${a.on ? " checked" : ""}> ${esc(p.name)}</label>${fam && a.on && os.length > 1 ? `<select class="addpart-altorder" data-pkg="${esc(p.id)}" aria-label="${esc(p.id)} pins, left to right">${os.map(x => `<option value="${x}"${x === a.order ? " selected" : ""}>${x.split("").join(" ")}</option>`).join("")}</select>` : ""}</span>`;
        }).join("")}</div>` : ""}</div>`;
    }
    // ---- stage 3: symbol, model, pins and pads ----
    function fpSvg(name) {
      const B = root.BoardCore, f = name && B.footprint(name); if (!f || !f.pads || !f.pads.length) return "";
      const xs = f.pads.flatMap(p => [p.x - p.w / 2, p.x + p.w / 2]), ys = f.pads.flatMap(p => [p.y - p.h / 2, p.y + p.h / 2]);
      (f.silk || []).forEach(g => { if (g.t === "line") { xs.push(g.x1, g.x2); ys.push(g.y1, g.y2); } else if (g.t === "circle") { xs.push(g.x - g.r, g.x + g.r); ys.push(g.y - g.r, g.y + g.r); } else if (g.t === "rect") { xs.push(g.x, g.x + g.w); ys.push(g.y, g.y + g.h); } });
      const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys), w = Math.max(x2 - x1, 1), h = Math.max(y2 - y1, 1), s = Math.max(w, h) / 60;
      const pads = f.pads.map(p => (p.shape === "rect" ? `<rect x="${p.x - p.w / 2}" y="${p.y - p.h / 2}" width="${p.w}" height="${p.h}" class="${p.smd ? "smd" : "pad"}"/>` : `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.w / 2}" ry="${p.h / 2}" class="${p.smd ? "smd" : "pad"}"/>`) + (p.drill ? `<circle cx="${p.x}" cy="${p.y}" r="${p.drill / 2}" class="drill"/>` : "")
        + `<text x="${p.x}" y="${p.y + Math.min(p.w, p.h) * 0.18}" font-size="${Math.min(p.w, p.h) * 0.55}" text-anchor="middle" class="num">${esc(p.num)}</text>`).join("");
      const silk = (f.silk || []).map(g => (g.t === "line" ? `<line x1="${g.x1}" y1="${g.y1}" x2="${g.x2}" y2="${g.y2}"/>` : g.t === "circle" ? `<circle cx="${g.x}" cy="${g.y}" r="${g.r}"/>` : g.t === "rect" ? `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}"/>` : "")).join("");
      return `<svg class="addpart-fp" id="addpart-fp" viewBox="${x1 - s * 4} ${y1 - s * 4} ${w + s * 8} ${h + s * 8}" role="img" aria-label="Footprint ${esc(name)}, seen from the top"><g class="silk" stroke-width="${s}">${silk}</g>${pads}</svg>`;
    }
    function codeHtml(text) {
      return String(text || "").split(/\r?\n/).slice(0, 400).map(l => {
        if (/^\s*\*/.test(l)) return `<span class="c">${esc(l)}</span>`;
        const cut = l.indexOf(";"), body = cut >= 0 ? l.slice(0, cut) : l, rest = cut >= 0 ? `<span class="c">${esc(l.slice(cut))}</span>` : "";
        return esc(body).replace(/(\b[A-Za-z_][\w]*)(\s*=)/g, '<span class="p">$1</span>$2').replace(/^(\s*)(\.\w+)/, '$1<span class="k">$2</span>') + rest;
      }).join("\n");
    }
    // the quick check: kept until the model, its drawing or its pins change
    function check() {
      const p = spiceParams(), key = JSON.stringify([p.text, p.sub, p.sym, p.map, p.adj]);
      if (!st.chk || st.chk.key !== key) st.chk = Object.assign(C.sanity(p), { key });
      return st.chk;
    }
    // the pads each drawing pin is on in a package
    function padsIn(s) {
      if (multi()) {
        // a dual or quad: unit A's pins as the library part numbers them
        const made = root.PartLib.opampPackage("x", st.amps, /^SOIC/.test(s.id) ? "soic" : "dip", { text: "x", sub: "x", order: st.map.slice() }, st.sym === "comp");
        const out = {}; st.map.forEach((id, i) => { const pad = made.part.spice.map[i]; if (id && pad) out[id] = [pad]; });
        return out;
      }
      return C.padsOf(spiceParams(s), fpOf(s));
    }
    function padCountOf(id) { const f = st.sym === "box" && id && !/^WIRE-/.test(id) && root.BoardCore.footprint(id); return f ? f.pads.length : 0; }
    function padsBadOf(pads, id) {
      if (!padCountOf(id) || !pads) return "";
      const i = pads.findIndex((x, k) => !x || pads.indexOf(x) !== k);
      return i < 0 ? "" : !pads[i] ? "Give every pin of the model a pad: this package has too few, choose a bigger one." : `Pad ${pads[i]} is given to two pins of the model: one pad, one pin.`;
    }
    function padsBad() {
      const bad = padsBadOf(st.pads, st.pkg); if (bad) return bad;
      for (const s of pkgSels().filter(x => !x.def)) { const b = padsBadOf(s.pads, s.id); if (b) return `${s.id}: ${b}`; }
      return "";
    }
    // a pin of the symbol given to two pins of the model, or to none
    function pinsBad(S) { return S.pins.find(id => st.map.filter(x => x === id).length !== 1) || ""; }
    // which pin of the model is which, for the parts where that had to be found
    const HOW = {
      names: "The pins are taken from the names in the maker's model.",
      probe: "The model was tried in a test circuit every way round to find which pin is which.",
      usual: "The pins are taken in the usual order of makers' models: non-inverting input, inverting input, V+, V−, output.",
      set: "The pins as you set them.",
      ask: "⚠ The app could not tell which pin of the model is which. Set them here from the model's note or the datasheet."
    };
    // the matrix: each pin of the model, the symbol's pin it is, and its pad in every package chosen
    function matrix(S) {
      const m = st.model, sels = pkgSels(), own = S && (S.own || st.sym === "shunt"), box = st.sym === "box";
      const names = S ? Object.fromEntries(root.CadLib.LIB.spice.pins({ params: { sym: st.sym } }).map(p => [p.id, p.name || p.id])) : {};
      sels.forEach(s => { if (!box || !padCountOf(s.id)) return; if (!s.pads || s.pads.length !== m.pins.length || s.pads.some(x => +x > padCountOf(s.id))) { const n = padCountOf(s.id), p = m.pins.map((_, i) => (i < n ? String(i + 1) : "")); if (s.def) st.pads = p; else st.alts[s.id].pads = p; s.pads = p; } });
      const pads = sels.map(s => (box && padCountOf(s.id) ? null : padsIn(s)));
      const head = `<tr><th>Model pin</th><th>Symbol pin</th>${sels.map(s => `<th title="${esc(fpOf(s))}">${esc(pkgLabel(s))}${s.def ? " · default" : ""}${aiTag(s)}</th>`).join("")}</tr>`;
      const rows = m.pins.map((p, i) => {
        const pin = box ? String(i + 1) : st.map[i] || "";
        const sym = own ? `<select class="addpart-pin-s" aria-label="Pin ${i + 1} of the model">${S.pins.map(id => `<option value="${esc(id)}"${id === st.map[i] ? " selected" : ""}>${esc(id)} · ${esc(names[id])}</option>`).join("")}<option value=""${!st.map[i] ? " selected" : ""}>Not connected</option></select>`
          : box ? `${esc(String(p).toUpperCase())}` : pin ? `${esc(pin)} · ${esc(names[pin] || "")}` : `<span class="addpart-amber">not connected</span>`;
        const cells = sels.map((s, k) => {
          if (box && padCountOf(s.id)) {
            const n = padCountOf(s.id), v = (s.pads || [])[i] || "", dup = v && s.pads.filter(x => x === v).length > 1;
            return `<td class="${!v || dup ? "addpart-red" : ""}"><select class="${s.def ? "addpart-pad-s" : "addpart-altpad"}" data-pkg="${esc(s.id)}" data-i="${i}" aria-label="Pad of model pin ${i + 1} in ${esc(s.id)}">${Array.from({ length: n }, (_, q) => `<option value="${q + 1}"${String(q + 1) === v ? " selected" : ""}>Pad ${q + 1}</option>`).join("")}<option value=""${!v ? " selected" : ""}>No pad</option></select></td>`;
          }
          const list = pin && pads[k] ? pads[k][pin] : null;
          return `<td class="${pin && !list && !/^WIRE-/.test(s.id) ? "addpart-red" : ""}">${list ? esc(list.join(", ")) : pin ? "no pad" : "—"}</td>`;
        }).join("");
        return `<tr><td>${i + 1}${String(p) !== String(i + 1) ? ` <span class="muted">${esc(p)}</span>` : ""}</td><td>${sym}</td>${cells}</tr>`;
      }).join("");
      return `<table class="addpart-matrix" id="addpart-matrix">${head}${rows}</table>`;
    }
    // the AI's word on a package's pinout: agrees, differs (where), or nothing to say
    function aiTag(s) {
      const a = aiPkgFor(s); if (!a || !a.pins.length || st.sym === "box") return "";
      const d = C.aiDisagrees(a, padsIn(s));
      return d.length ? ` <span class="addpart-amber" title="${esc(`${aiWho()}'s pinout of ${a.label}: ${d.map(x => `pad ${x.pad} is ${x.ai}, here ${x.app}`).join("; ")}. Check the datasheet and change the pin order if the AI is right.`)}">⚠ AI differs</span>` : ` <span class="addpart-ok" title="${esc(`${aiWho()}'s pinout of ${a.label} agrees`)}">✓ AI</span>`;
    }
    function render() {
      if (!st) return;
      const host = $("addpart-body"), c = st.list[st.k], m = st.model;
      const cands = candRows();
      host.classList.toggle("addpart-grid", !!(m && (m.text || m.own || m.tube || m.aitube || m.kicad)));
      if (!m) {
        stage(st.list.length ? 2 : 1);
        host.innerHTML = cands + needRows() + aiBox();
        bindCands(); bindAi();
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
      $("addpart-save").hidden = !!st.forModel; $("addpart-ok").hidden = false;
      if (m.kicad) { renderKicad(cands); return; }
      if (m.own || m.tube) {
        stage(3);
        const t = m.tube, type = t ? "tube" : m.own.type, prm = t ? { tube: t.commonName } : m.own.params;
        if (st.cat === "auto") $("addpart-cat").options[0].textContent = `Any kind (found: ${(C.CATEGORIES.find(q => q[0] === (t ? "tube" : C.kindOf(m.own.type))) || [])[1]})`;
        host.innerHTML = `<div class="addpart-left">${cands}</div><div class="addpart-right"><div class="addpart-found"><img id="addpart-pic" alt="" src="${o.thumb(type, prm, 150, 110, true)}">
          <div><b>${esc(c.name)}</b><span>${esc(t ? t.type : m.own.what)}</span>${t ? `<span>${esc([t.nameGost, t.nameWestern].filter(Boolean).join(" · "))}</span>` : c.why !== "exact" && c.why !== "ai" ? `<span>the nearest to ${esc(st.pn)}</span>` : ""}${(() => { const pv = C.provenance(c); return `<span class="addpart-badge ${pv.id}" title="${esc(pv.title)}">${esc(pv.label)}</span>`; })()}</div></div>
        <p class="insp-help" id="addpart-own">${!t && m.own.from ? `The app's own ${esc(lowerWord(m.own.what))} (${esc(ownValue(m.own))}), ${m.own.from === "ai" ? `as ${esc(aiWho())} gives it: check it against the datasheet` : `as the number says (${esc(m.own.maker)}${m.own.size ? ` ${esc(m.own.size)}` : ""})`}. It is simulated like any part. The part number goes with it to the BOM${m.own.from === "number" ? ", and the board takes its footprint from it" : ""}.` : t ? `The app has this tube built in: its Koren model, ratings and pinout (${esc(t.socket || "")}) come with it, and its socket is chosen on the board.` : "The app has this part built in: its model and pinout are checked against the datasheet. Its package is chosen on the board, where the usual one is already taken."}${st.list.length > 1 ? " The other candidates are on the left, if you prefer one of them." : ""}</p>${aiBox()}</div>`;
        bindCands(); bindAi();
        $("addpart-ok").textContent = "Place on the sheet"; $("addpart-ok").disabled = false; $("addpart-ok").classList.add("active");
        $("addpart-save").hidden = true; return;
      }
      if (m.aitube) {
        stage(3);
        const t = m.aitube.tube, k = t.koren.Triode || t.koren.Pentode || {};
        if (st.cat === "auto") $("addpart-cat").options[0].textContent = "Any kind (found: Vacuum tube)";
        // the model's sanity: the anode current at a usual point, finite and in reason
        let ia = NaN; const va = Math.round((t.vaMax || 250) * 0.8), Kr = root.TubeSimEngine && root.TubeSimEngine.Koren;
        try { ia = Kr ? (t.koren.Triode ? Kr.triodeIa(va, 0, t.koren.Triode) : Kr.pentodeIa(va, 0, va, t.koren.Pentode)) * 1000 : NaN; } catch (e) { ia = NaN; }
        const iaOk = isFinite(ia) && ia > 0 && ia < 5000;
        host.innerHTML = `<div class="addpart-left">${cands}</div><div class="addpart-right"><div class="addpart-found"><div><b>${esc(t.commonName)}</b><span>${esc(t.type)}</span><span>${esc(t.socket || "")}${t.pinCount ? `, ${t.pinCount} pins` : ""}</span><span class="addpart-badge ai">AI fitted · verify curve</span></div></div>
          <div class="addpart-sec"><div class="addpart-h">Pinout</div><p class="insp-help">${t.pinout.map(p => `${p.pin} ${esc(p.sym)}`).join(" · ") || "—"}</p></div>
          <div class="addpart-sec"><div class="addpart-h">Koren model</div><pre class="addpart-code">${esc(Object.entries(k).map(([a, b]) => `${a} = ${b}`).join("\n"))}</pre>
          <p class="insp-help ${iaOk ? "addpart-okline" : "warn"}" id="addpart-chk">${iaOk ? `✓ The model works: ${+ia.toPrecision(3)} mA of anode current at ${va} V with the grid at 0 V.` : "⚠ The model gives no sensible anode current: check its numbers."}</p>
          <p class="insp-help warn">Written by ${esc(aiWho())} from what it knows of the datasheet${t.custom.like ? `, on the ${esc(t.custom.like)}'s model` : ""}: not checked against the plate curves. Open it in the curve tracer, or import the datasheet (AI ▾ → Tube from a datasheet…) to fit it to the curves.</p>
          ${m.aitube.problems.length ? `<p class="insp-help warn">${esc(m.aitube.problems.join(". "))}.</p>` : ""}</div>${aiBox()}</div>`;
        bindCands(); bindAi();
        $("addpart-ok").hidden = true; $("addpart-save").hidden = false; $("addpart-save").textContent = "Add to the tube library"; $("addpart-save").disabled = !iaOk; return;
      }
      $("addpart-ok").textContent = st.forModel ? "Use this model" : "Place without saving"; $("addpart-ok").classList.toggle("active", !!st.forModel);
      $("addpart-save").textContent = "Save to My library";
      if (st.forModel) {
        stage(3);
        host.innerHTML = `<div class="addpart-left">${cands}</div><div class="addpart-right"><div class="addpart-found"><div><b>${esc(c.name)}</b><span>${esc(F.KINDS[c.kind] || "SPICE model")}, ${m.pins.length} pin${m.pins.length === 1 ? "" : "s"}</span>${c.why !== "exact" ? `<span>the nearest to ${esc(st.pn)}</span>` : ""}<span class="muted" title="${esc(c.file)}">${esc(sourceOf(c))}</span></div></div>
          <p class="insp-help" id="addpart-formodel">Next, each pin of the model is given to a pin of your part, by name where they match: check them against the datasheet. ${dsLink()}</p></div>`;
        bindCands();
        $("addpart-ok").disabled = false; return;
      }
      stage(3);
      const packs = packages();
      if (!st.pkg || !packs.some(p => p.id === st.pkg)) { const u = usualCase(st.pn, FAMILY[st.sym] || st.sym); st.pkg = packs.some(p => p.id === u) ? u : packs.length ? packs[0].id : null; }
      const fam = FAMILY[st.sym], ords = orders();
      if (fam && !ords.includes(st.order)) st.order = ords.includes(usualOrder(st.pn, fam, st.pkg)) ? usualOrder(st.pn, fam, st.pkg) : ords[0];
      Object.entries(st.alts).forEach(([id, a]) => { if (!packs.some(p => p.id === id)) delete st.alts[id]; else if (fam && a.on && !ordersOf(id).includes(a.order)) a.order = ordersOf(id).includes(usualOrder(st.pn, fam, id)) ? usualOrder(st.pn, fam, id) : ordersOf(id)[0]; });
      const S = root.CadLib.SPICE_SYMS[st.sym], what = S ? S.name : `A box with the model's ${m.pins.length} pins`;
      if (st.cat === "auto") $("addpart-cat").options[0].textContent = `Any kind (found: ${(C.CATEGORIES.find(q => q[0] === C.kindOf(st.sym)) || [])[1]})`;
      const pv = C.provenance(st.edited ? Object.assign({}, c, { edited: true }) : c), chk = check(), bad = S && pinsBad(S), pbad = padsBad();
      const names = S ? Object.fromEntries(root.CadLib.LIB.spice.pins({ params: { sym: st.sym } }).map(p => [p.id, p.name || p.id])) : {};
      const symPins = S ? S.pins.map(id => `${esc(id)} ${esc(names[id] || "")}`).join(" · ") : m.pins.map((p, i) => (String(p) === String(i + 1) ? `${i + 1}` : `${i + 1} ${esc(String(p).toUpperCase())}`)).join(" · ");
      const howLine = S && (S.own || st.sym === "shunt") && HOW[st.how] ? `<p class="insp-help${st.how === "ask" ? " warn" : ""}" id="addpart-how">${esc(HOW[st.how])}${st.how === "usual" && st.sym === "comp6" ? " The sixth is the emitter of the output transistor (its ground)." : ""}${st.sym === "comp" || st.sym === "comp6" ? " A comparator's output is usually an open collector: it needs a resistor to the supply." : ""}</p>` : "";
      const askAiBtn = !st.ai && useAi() ? `<button class="btn" type="button" id="addpart-askai" title="Ask ${esc(aiWho())} for the pinout of every package, the aliases and the ratings, to check what the app found">Ask ${esc(aiWho())} to check</button>` : "";
      const amps = `${st.sym === "comp" ? `<label class="addpart-f" title="How many comparators the package holds: an LM311 one, an LM393 two, an LM339 four"><span>Comparators in the package</span><select id="addpart-amps"><option value="1">One</option><option value="2">Two (dual)</option><option value="4">Four (quad)</option></select></label>` : ""}
          ${st.sym === "opamp" ? `<label class="addpart-f" title="How many amplifiers the package holds: a TL071 one, a TL072 two, a TL074 four"><span>Amplifiers in the package</span><select id="addpart-amps"><option value="1">One</option><option value="2">Two (dual)</option><option value="4">Four (quad)</option></select></label>` : ""}`;
      host.innerHTML = `<div class="addpart-left">${cands}
          ${pkgRows(packs, fam, ords, amps)}
          ${junctionLine()}
          ${aiBox()}${askAiBtn}</div>
        <div class="addpart-right">
          <div class="addpart-sec" id="addpart-pane-sym"><div class="addpart-h">Symbol <span class="addpart-badge ${pv.id}" title="${esc(pv.title)}">${esc(pv.label)}</span></div>
            <div class="addpart-found"><img id="addpart-pic" alt="" src="${o.thumb("spice", spiceParams(), 150, 110, true)}">${fpSvg(fpName())}
            <div><b>${esc(c.name)}</b><span>${esc(what)}</span>${c.why !== "exact" && !c.ai ? `<span>the nearest to ${esc(st.pn)}</span>` : ""}<span class="muted" title="${esc(c.file || "")}">${esc(sourceOf(c))}</span>${dsLink()}</div></div>
            <p class="insp-help addpart-sympins">Pins: ${symPins}</p></div>
          <div class="addpart-sec" id="addpart-pane-spice"><div class="addpart-h">SPICE model <span class="muted">${esc(m.sub)}, ${m.kind === "subckt" ? "subcircuit" : ".MODEL"}</span></div>
            ${st.edit ? `<textarea id="addpart-text" class="addpart-code" spellcheck="false" aria-label="The model's text">${esc(m.text)}</textarea><div class="addpart-bar"><button class="btn active" type="button" id="addpart-apply">Use this text</button><button class="btn" type="button" id="addpart-editno">Cancel</button></div>`
              : `<pre class="addpart-code" id="addpart-code">${codeHtml(m.text)}</pre><div class="addpart-bar"><button class="btn" type="button" id="addpart-edit" title="Change the model's text: a parameter, a node; it is read again and checked">Edit</button><button class="btn" type="button" id="addpart-check" title="Read the model and find its DC operating point in a small test circuit for its kind of part">Check operating point</button></div>`}
            <p class="insp-help ${chk.ok ? "addpart-okline" : "warn"}" id="addpart-chk">${chk.ok ? "✓ " : "⚠ "}${esc(chk.text)}${chk.warnings.length ? ` ${esc(chk.warnings.slice(0, 3).join(". "))}.` : ""}</p>
            ${c.ai && c.ai.spice && c.ai.spice.basis ? `<p class="insp-help muted">The AI: ${esc(c.ai.spice.basis)}</p>` : ""}</div>
          <div class="addpart-sec" id="addpart-pins"><div class="addpart-h">Pins and pads</div>
            ${howLine}${m.hint ? `<p class="insp-help addpart-note">The model's note: ${esc(String(m.hint).replace(/[|\s]+/g, " ").trim().slice(0, 220))}</p>` : ""}
            ${matrix(S)}
            ${st.how === "ask" && S && !bad ? `<button class="btn" type="button" id="addpart-pinsok">These pins are right</button>` : ""}
            ${bad ? `<p class="insp-help warn" id="addpart-pinbad">Give ${esc(bad)} (${esc(names[bad])}) to one pin of the model, and to one only.</p>` : ""}
            ${pbad ? `<p class="insp-help warn" id="addpart-padbad">${esc(pbad)}</p>` : ""}
            ${st.sym === "box" && !st.padsSet ? `<p class="insp-help">${st.padsAi ? `The pads are put as ${esc(aiWho())}'s pinout has them: check them against the datasheet.` : "Put each pin of the model on its pad from the datasheet's pinout: the model's order is rarely the package's. Pads not chosen stay unconnected (an op-amp's offset pins, an unused pin)."}</p>` : ""}
            ${multi() ? `<p class="insp-help">It goes into your parts library and its ${st.amps} ${st.sym === "comp" ? "comparators" : "amplifiers"} and supply pins are placed together (DA1.1 … DA1.${st.amps + 1}).</p>` : ""}
          </div></div>`;
      bindCands(); bindAi();
      host.querySelectorAll(".addpart-pad-s").forEach(sel => { sel.onchange = () => { st.pads[+sel.dataset.i] = sel.value; st.padsSet = true; render(); }; });
      host.querySelectorAll(".addpart-altpad").forEach(sel => { sel.onchange = () => { const a = st.alts[sel.dataset.pkg]; a.pads[+sel.dataset.i] = sel.value; a.set = true; render(); }; });
      host.querySelectorAll(".addpart-pin-s").forEach((sel, i) => { sel.onchange = () => { st.map[i] = sel.value; st.how = "set"; render(); }; });
      host.querySelectorAll("#addpart-alts input[type=checkbox]").forEach(cb => { cb.onchange = () => { st.pkgSet = true; const id = cb.dataset.pkg; st.alts[id] = Object.assign(st.alts[id] || {}, { on: cb.checked }); if (cb.checked && st.ai && st.ai.res && st.sym === "box") fillPadsFromAi(); render(); }; });
      host.querySelectorAll(".addpart-altorder").forEach(sel => { sel.onchange = () => { st.alts[sel.dataset.pkg].order = sel.value; render(); }; });
      if ($("addpart-pinsok")) $("addpart-pinsok").onclick = () => { st.how = "set"; render(); };
      if ($("addpart-amps")) { $("addpart-amps").value = String(st.amps); $("addpart-amps").onchange = () => { st.amps = +$("addpart-amps").value; st.pkg = null; st.alts = {}; render(); }; }
      if ($("addpart-pkg")) { $("addpart-pkg").value = st.pkg; $("addpart-pkg").onchange = () => { st.pkgSet = true; const was = st.pkg; st.pkg = $("addpart-pkg").value; st.order = null; st.pads = null; st.padsSet = false; if (st.alts[st.pkg]) delete st.alts[st.pkg]; if (was && st.alts[was]) delete st.alts[was]; if (st.ai && st.ai.res && st.sym === "box") fillPadsFromAi(); render(); }; }
      if ($("addpart-order")) { $("addpart-order").value = st.order; $("addpart-order").onchange = () => { st.pkgSet = true; st.order = $("addpart-order").value; render(); }; }
      if ($("addpart-check")) $("addpart-check").onclick = () => { st.chk = null; render(); const el = $("addpart-chk"); if (el) el.focus && el.setAttribute("tabindex", "-1"); };
      if ($("addpart-edit")) $("addpart-edit").onclick = () => { st.edit = true; render(); const t = $("addpart-text"); if (t) t.focus(); };
      if ($("addpart-editno")) $("addpart-editno").onclick = () => { st.edit = false; render(); };
      if ($("addpart-apply")) $("addpart-apply").onclick = applyText;
      const blocked = !!bad || st.how === "ask" || !!pbad;
      // a dual or quad is a part of the library by nature: saved, not placed alone
      $("addpart-ok").hidden = multi();
      $("addpart-ok").disabled = blocked || st.edit;
      $("addpart-save").disabled = blocked || st.edit || !chk.ok;
      $("addpart-save").title = !chk.ok ? "The model must read and find an operating point before it is saved (see the SPICE model)" : "Keep it in My library with every package ticked, and place it";
    }
    function bindCands() {
      const host = $("addpart-body");
      host.querySelectorAll("#addpart-cands input[type=radio]").forEach(r => { r.onchange = () => { if (r.checked) { st.edited = false; take(+r.value); } }; });
    }
    // the model's text as typed: made safe, read again, its pins and drawing found again; the packages stay
    function applyText() {
      const raw = $("addpart-text").value, s = C.sanitize(raw);
      try {
        const items = SN.list(s.text); if (!items.length) throw new Error("no .SUBCKT or .MODEL in the text");
        const it = items.find(x => x.name.toUpperCase() === String(st.model.sub).toUpperCase()) || items[0], m = Object.assign(F.cut(s.text, it.name), { file: st.model.file || "", url: st.model.url });
        st.edited = true;
        take(st.k, m, true).then(() => { if (s.removed.length) say("warn", `${s.removed.length} line${s.removed.length === 1 ? " was" : "s were"} taken out: file includes, control blocks and shell commands are not kept.`); });
      } catch (e) { say("warn", `⚠ The text cannot be read: ${e.message}.`); }
    }
    function done(save) {
      if (!st || !st.model) return;
      from = null;   // placing goes on over the sheet: the focus stays off the panel, so R, Space and Esc reach it
      const m = st.model, c = st.list[st.k], name = c.name, pn = st.pn, st0 = st.sym;
      if (st.forModel) { const cb = st.forModel, r = { text: m.text, sub: m.sub, name, pins: m.pins.slice(), roles: st.sym !== "box" && st.map ? st.map.slice() : null }; close(); cb(r); return; }
      if (m.kicad) { if (save) doneKicad(); return; }
      if (m.own) { const prm = Object.assign({}, m.own.params, { partno: pn }); close(); o.place(m.own.type, prm); o.setStatus("ok", `${name}: click where it goes.`); return; }
      if (m.tube) { close(); o.place("tube", { tube: m.tube.commonName }); o.setStatus("ok", `${m.tube.commonName}: click where it goes.`); return; }
      if (m.aitube) {
        const t = m.aitube.tube;
        try { root.SpiceModel.add(t); } catch (e) { say("warn", `⚠ ${e.message}`); return; }
        if (o.palette) o.palette();
        close(); o.place("tube", { tube: t.commonName });
        o.setStatus("ok", `${t.commonName} is in the tube library (AI fitted: check it in the curve tracer); click where it goes.`); return;
      }
      const j = junction(), therm = j ? { ptot: j.ptot, rjc: j.rjc, tjmax: j.tjmax, tsrc: j.src } : {};
      const r = st.ai && st.ai.res, pv = C.provenance(st.edited ? Object.assign({}, c, { edited: true }) : c).id;
      const keywords = [pn].concat(r ? r.aliases : []).filter((v, i, a) => a.indexOf(v) === i).join(" ");
      if (multi()) {
        // a dual or quad: a library part of several units, all of them placed at once; DIP and SOIC number their pins alike
        const sels = pkgSels(), kind = s => (/^SOIC/.test(s.id) ? "soic" : "dip");
        const made = root.PartLib.opampPackage(name, st.amps, kind(sels[0]), { text: m.text, sub: m.sub, order: st.map.slice() }, st.sym === "comp");
        const fps = { [made.fp.name]: made.fp };
        if (sels.length > 1) {
          const ids = made.part.units.flatMap(u => u.pins.map(p => p.id)), same = Object.fromEntries(ids.map(id => [id, id]));
          made.part.pkgs = sels.map((s, i) => { const f = i ? root.PartLib.opampPackage(name, st.amps, kind(s), null, st.sym === "comp").fp : made.fp; fps[f.name] = f; return { id: s.id, label: f.title || s.id, fp: f.name, pads: same }; });
          made.part.pkg = made.part.pkgs[0].id;
        }
        made.part.keywords = keywords; made.part.provenance = pv; if (r && r.datasheet) made.part.datasheet = r.datasheet;
        const id = o.library.addPart(made.part, fps), units = st.amps + 1, prm = u => Object.assign(o.library.paramsOf(id, u), { partno: pn }, therm);
        const more = []; for (let u = 2; u <= units; u++) more.push({ params: prm(u), dx: u === units ? 200 : 0, dy: u === units ? 0 : (u - 1) * 120 });
        close(); o.place("part", prm(1), more);
        o.setStatus("ok", `${name}: click where its ${st0 === "comp" ? "comparators" : "amplifiers"} go; it is in My library now.`);
        return;
      }
      const p = spiceParams();
      if (!save) { close(); o.place("spice", p); o.setStatus("ok", `${name}${p.part ? ` in ${p.part.text}` : ""}: click where it goes.`); return; }
      // into My library: the CAD's drawing, the model on its pins, every package chosen with the pads its pins are on
      const S = root.CadLib.SPICE_SYMS[st.sym], B = root.BoardCore;
      let sym = S ? o.symbol && o.symbol(p) : null;
      if (!sym) sym = root.PartLib.boxSymbol(m.pins.map((q, i) => ({ num: String(i + 1), name: String(q).toUpperCase() })));
      if (!S) sym.pins.forEach((q, i) => { q.id = String(i + 1); });
      const pkgs = pkgSels().map(s => {
        const fpn = fpOf(s), f = B.footprint(fpn); if (!f) return null;
        const silk = [];
        (f.silk || []).forEach(t => {
          if (t.t === "line") silk.push({ t: "line", x1: t.x1, y1: t.y1, x2: t.x2, y2: t.y2 });
          else if (t.t === "circle") silk.push({ t: "circle", x: t.x, y: t.y, r: t.r });
          else if (t.t === "rect") silk.push({ t: "line", x1: t.x, y1: t.y, x2: t.x + t.w, y2: t.y }, { t: "line", x1: t.x + t.w, y1: t.y, x2: t.x + t.w, y2: t.y + t.h }, { t: "line", x1: t.x + t.w, y1: t.y + t.h, x2: t.x, y2: t.y + t.h }, { t: "line", x1: t.x, y1: t.y + t.h, x2: t.x, y2: t.y });
        });
        const fp = { name: fpn, title: `${f.title || fpn}`, pads: f.pads.map(q => Object.assign({ num: String(q.num), name: String(q.num), x: q.x, y: q.y, shape: q.shape, w: q.w, h: q.h, drill: q.drill || 0 }, q.smd ? { smd: true } : {})), silk, holes: (f.holes || []).map(h => ({ x: h.x, y: h.y, d: h.d })), box: [0, 0, 0, 0] };
        root.PartLib.fpTidy(fp); fp.body3d = { shape: "pkg", pkg: fpn, x: 0, y: 0, z: 0, rot: 0 };
        return { id: s.id, label: pkgLabel(s), fp, pads: padsIn(s) };
      }).filter(Boolean);
      const map = S ? st.map.slice() : m.pins.map((_, i) => String(i + 1));
      const R = r ? r.ratings : null, rate = R ? [isFinite(R.v) ? `${+R.v.toPrecision(3)} V` : "", isFinite(R.i) ? `${+R.i.toPrecision(3)} A` : "", isFinite(R.p) ? `${+R.p.toPrecision(3)} W` : ""].filter(Boolean).join(", ") : "";
      const made = C.libraryPart({ name, desc: (r && r.desc) || (S ? S.name : `${m.pins.length}-pin part`), prefix: S ? S.prefix : "DA", keywords, datasheet: (st.dk && st.dk.datasheet) || (r && r.datasheet) || "", rating: rate,
        set: Object.assign({ partno: pn }, therm), sym, spice: { text: m.text, sub: m.sub, map }, pkgs, def: 0, src: c.ai ? `Add part (${aiWho()})` : c.file ? `Add part: ${c.file.split("/").slice(1, 3).join(" / ")}` : "Add part", provenance: pv }, o.library.get());
      const was = o.library.get().parts.some(q => q.name.toLowerCase() === String(name).toLowerCase());
      const id = o.library.addPart(made.part, made.fps);
      close(); o.place("part", Object.assign(o.library.paramsOf(id, 1), { partno: pn }));
      o.setStatus("ok", `${name} ${was ? "replaces the one" : "is"} in My library${pkgs.length > 1 ? ` with ${pkgs.length} packages (${pkgs.map(k => k.id).join(", ")}): change it in its inspector's Package` : ""}; click where it goes.`);
    }
    return { open, close, find, askAi: () => askAi(false), state: () => st, params: () => (st && st.model && st.model.text ? spiceParams() : null) };
  }
  root.CadAddPart = CadAddPart;
  root.CadAddPart.usualOrder = usualOrder; root.CadAddPart.usualAmps = usualAmps; root.CadAddPart.usualCase = usualCase; root.CadAddPart.builtin = builtin;
})(typeof window !== "undefined" ? window : globalThis);
