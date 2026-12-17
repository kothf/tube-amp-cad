/* Find part numbers: the BOM's automatic part search, done the way the distributors' own BOM tools
   (DigiKey's BOM Manager, Mouser's BOM Tool, LCSC's BOM Tool) match a line they have no number for.
   BomFind.query(line) turns a BOM line into a parametric query: its kind, value, the ratings it
   needs (a capacitor's voltage rating over the simulated peak, a resistor's power derated from
   the simulated dissipation), the mounting and size its board footprint names, and the keywords
   for DigiKey's search. BomFind.rank(products, q, need) reads each product DigiKey returns
   (its Parameters), drops the ones that do not fit (another value, too low a rating, another
   package) and orders the rest the way those tools do: in production (Active) first, enough
   stock for the quantity bought, the price at that quantity, then a rating no bigger than
   needed (a smaller, cheaper body). Each candidate carries the reasons, shown to the user.
   No tables of parts: everything comes from the user's own DigiKey key (mpn-online.js).
   BomFind.lcscFind(line, qty) does the same for the line's LCSC number, in JLCPCB's parts library
   through jlcsearch (no key): lcscQuery, lcscFetch and lcscRank below. */
(function (root) {
  "use strict";
  // ---- numbers in DigiKey's words: "100 kOhms", "0.1 µF", "0.25W, 1/4W", "400VDC", "±1%" ----
  const SI = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };
  function num(text, unit) {
    const s = String(text || "");
    if (unit === "W") {
      const f = /(\d+)\s*\/\s*(\d+)\s*W/i.exec(s), d = /(?<![\d./])([\d.]+)\s*(m?)W\b/i.exec(s);
      if (d) return +d[1] * (d[2] ? 1e-3 : 1);
      return f ? +f[1] / +f[2] : null;
    }
    const re = unit === "Ω" ? /([\d.]+)\s*([pnuµμmkKMG]?)\s*(?:Ohms?|Ω)/i : unit === "F" ? /([\d.]+)\s*([pnuµμm]?)F\b/ : unit === "V" ? /([\d.]+)\s*(k?)V/ : unit === "%" ? /([\d.]+)\s*%/ : null;
    const m = re && re.exec(s);
    if (!m) return null;
    return +m[1] * (m[2] ? SI[m[2]] || (m[2] === "k" ? 1e3 : 1) : 1);
  }
  const close = (a, b, tol) => a > 0 && b > 0 && Math.abs(a / b - 1) <= (tol || 0.01);
  const norm = s => String(s || "").toUpperCase().replace(/[\s\-./_,()]+/g, "");
  const trim0 = x => String(+(+x).toPrecision(3));
  // 100000 -> "100K", 1500 -> "1.5K", 1e6 -> "1M": DigiKey's own way in its descriptions
  const ohmsText = r => (r >= 1e6 ? trim0(r / 1e6) + "M" : r >= 1e3 ? trim0(r / 1e3) + "K" : trim0(r));
  // 1e-7 -> "0.1UF", 4.7e-11 -> "47PF": as DigiKey writes capacitances
  const capText = c => (c < 1e-9 ? trim0(c * 1e12) + "PF" : trim0(c * 1e6) + "UF");
  const wattText = w => (w >= 1 ? trim0(w) + "W" : `1/${Math.round(1 / w)}W`);
  const RES_W = [0.125, 0.25, 0.5, 1, 2, 3, 5, 7, 10];
  const V_STEPS = [6.3, 10, 16, 25, 35, 50, 63, 100, 160, 200, 250, 350, 400, 450, 500, 550, 630, 1000, 1250, 1600, 2000, 3000];

  // what the board footprint says about the mounting: "smd" with an inch code, or a through-hole package
  function mountOf(fp, smd) {
    const n = String(fp || "");
    if (smd) { const m = /^(\d{4})$/.exec(smd); return { mount: "smd", size: m ? m[1] : "", pkg: m ? "" : smd }; }
    if (!n) return { mount: "", size: "", pkg: "" };
    const pk = /^(TO-?92|TO-?220|TO-?247|TO-?3P|TO-?126|TO-?3|DIP-?\d+|DO-?41|DO-?201)/i.exec(n);
    return { mount: "tht", size: "", pkg: pk ? pk[1].toUpperCase().replace(/^(TO|DIP|DO)-?/, "$1-") : "", axial: /^AXIAL/i.test(n), radial: /^(RADIAL|CP-|DISC|BOX|FILM)/i.test(n) };
  }
  const HAMMOND_LIKE = /^(Hammond|Antek|Amass|Bourns|Omron|Neutrik|Schaffner|Triad|Edcor)\s+([A-Za-z0-9][\w\-./]*)/i;
  const PN_LIKE = /^(?=.*\d)[A-Z0-9][A-Z0-9\-./]{2,}$/i;
  // kinds DigiKey does not sell, or that have no number to search by
  const SKIP = new Set(["tube", "speaker", "mcu", "lcd", "spice", "part", "frame"]);

  /** A BOM line -> { kind, keywords, need } or { skip: "why" }.
      line: { type, params (of its first part), value, rating, fp (board footprint), smd (its SMD
      package), pw (the simulated dissipation of its worst part, W), vpk (simulated peak volts) } */
  function query(line) {
    const t = line.type, p = line.params || {}, mt = mountOf(line.fp, line.smd);
    if (line.socket) return { skip: "pick the socket in the valve's Tube socket field" };
    if (t === "resistor") {
      if (!(+p.r > 0)) return { skip: "no resistance" };
      if (p.body) return { skip: "a chassis-mount resistor: type its number" };
      // the rating: what the schematic asks for, else twice the simulated dissipation (the usual derating), at least 1/4 W through-hole
      const sim = +line.pw > 0 ? 2 * line.pw : 0, need = Math.max(+p.w || 0, sim), w = RES_W.find(x => x >= need - 1e-9) || RES_W[RES_W.length - 1];
      const wTht = Math.max(w, mt.mount === "smd" ? 0 : 0.25);
      const kw = `RES ${ohmsText(+p.r)} OHM ${mt.mount === "smd" ? mt.size || "SMD" : wattText(wTht) + " AXIAL"}`;
      return { kind: "resistor", keywords: kw, need: { r: +p.r, w: need || 0, mount: mt.mount || "tht", size: mt.size } };
    }
    if (t === "capacitor" || t === "electrolytic") {
      if (!(+p.c > 0)) return { skip: "no capacitance" };
      // the voltage: the part's own, else the BOM's rating (the first standard one over 1.25 × the simulated peak)
      const v = +p.v || num(line.rating, "V") || 0, alu = t === "electrolytic", smd = mt.mount === "smd";
      const cer = !alu && (smd || +p.c < 1e-9);
      const family = alu ? "CAP ALUM" : cer ? "CAP CER" : "CAP FILM";
      const kw = [family, capText(+p.c), v ? trim0(V_STEPS.find(x => x >= v - 1e-9) || v) + "V" : "", smd ? mt.size || "SMD" : "RADIAL"].filter(Boolean).join(" ");
      return { kind: alu ? "electrolytic" : cer ? "ceramic" : "film", keywords: kw, need: { c: +p.c, v, mount: mt.mount || "tht", size: mt.size } };
    }
    if (t === "pot") {
      if (!(+p.r > 0)) return { skip: "no resistance" };
      if (p.body === "3296W") return { kind: "part", keywords: "3296W-1-" + ohmsCode(+p.r), need: { model: "3296W1" + ohmsCode(+p.r) } };
      // "POT 100K OHM LOG" finds digital pots first; these words find panel-mount rotary pots (checked on DigiKey)
      return { kind: "pot", keywords: `ROTARY POTENTIOMETER ${ohmsText(+p.r)} ${p.taper === "log" ? "LOG" : "LINEAR"} PANEL MOUNT`, need: { r: +p.r, taper: p.taper === "log" ? "log" : "lin" } };
    }
    if (SKIP.has(t)) return { skip: t === "tube" ? "DigiKey sells no valves: type the number of your supplier" : "type its number" };
    // a part named by its maker and number (Hammond 125ESE), or by its number alone (1N4007, BC547, LM317T)
    const v = String(line.value || "").trim(), h = HAMMOND_LIKE.exec(v);
    if (h) return { kind: "part", keywords: `${h[1]} ${h[2]}`, need: { model: h[2], maker: h[1], pkg: mt.pkg } };
    const mount = mt.mount || "tht";
    if (PN_LIKE.test(v)) return { kind: "part", keywords: v, need: { model: v, pkg: mt.pkg, mount } };
    return { skip: "no value or number to search by: type its number" };
  }
  // Bourns' resistance code: 100 kΩ -> "104"
  function ohmsCode(r) { const e = Math.floor(Math.log10(r)) - 1; return String(Math.round(r / 10 ** e)).padStart(2, "0") + Math.max(e, 0); }

  // ---- reading DigiKey's product ----
  function facts(prod) {
    const par = {};
    (prod.Parameters || []).forEach(x => { if (x && x.ParameterText && x.ValueText && x.ValueText !== "-") par[x.ParameterText] = String(x.ValueText); });
    // the category, top to leaf: "Resistors › Through Hole Resistors"
    const cats = []; for (let k = prod.Category; k && cats.length < 6; k = (k.ChildCategories || [])[0]) if (k.Name) cats.push(k.Name);
    const pick = re => { const k = Object.keys(par).find(n => re.test(n)); return k ? par[k] : ""; };
    const pkg = pick(/^Package \/ Case$/i), dev = pick(/^Supplier Device Package$/i), mount = pick(/^Mounting Type$/i);
    const status = String((prod.ProductStatus && (prod.ProductStatus.Status || prod.ProductStatus)) || "");
    return {
      mpn: prod.ManufacturerProductNumber || "", maker: (prod.Manufacturer && prod.Manufacturer.Name) || "",
      r: num(pick(/^Resistance$/i), "Ω"), c: num(pick(/^Capacitance$/i), "F"),
      w: num(pick(/^Power \(Watts\)$|^Power$|^Power - Max$/i), "W"),
      // a film capacitor has DC and AC ratings: the DC one
      v: num(pick(/^Voltage - Rated$|^Voltage Rating - DC$|^Voltage - Rated DC/i) || pick(/^Voltage Rating(?! - AC)/i), "V"),
      tol: num(pick(/^Tolerance$/i), "%"), taper: pick(/^Taper$/i), temp: pick(/^Operating Temperature$/i),
      // the mounting: its own parameter, else the category's name (Through Hole Resistors, Chip Resistor - Surface Mount) or an axial / radial case
      mount: /surface/i.test(mount) ? "smd" : /through|chassis|panel|wire/i.test(mount) ? "tht" : /surface mount|chip resistor/i.test(cats.join(" ")) ? "smd" : /through hole/i.test(cats.join(" ")) || /^(axial|radial)/i.test(pkg) ? "tht" : "",
      size: (/\b(0201|0402|0603|0805|1206|1210|1812|2010|2512)\b/.exec(pkg + " " + dev) || [])[1] || "",
      pkg: [pkg, dev].filter(Boolean).join(" / "), status: status === "Active" || !status ? status || "Active" : status,
      // DigiKey leaves the stock out for some parts: unknown, not none
      stock: prod.QuantityAvailable === undefined || prod.QuantityAvailable === null ? null : +prod.QuantityAvailable || 0, desc: (prod.Description && (prod.Description.ProductDescription || prod.Description.DetailedDescription)) || "",
      category: cats.join(" › "), url: prod.ProductUrl || "", marketplace: !!prod.MarketPlace
    };
  }
  const CATS = { resistor: /Resistors/i, electrolytic: /Aluminum Electrolytic|Aluminum - Polymer/i, film: /Film Capacitors/i, ceramic: /Ceramic Capacitors/i, pot: /Rotary Potentiometers|Rheostats|Slide Potentiometers/i };
  const LIFE = { Active: 40, "Not For New Designs": 15, "Last Time Buy": 8, Preliminary: 20 };
  // the part's package against what the board has: "TO-92" in "TO-226-3, TO-92-3 (TO-226AA)"
  const pkgMatch = (want, have) => !want || norm(have).includes(norm(want));

  /** DigiKey's products -> the candidates that fit, best first: [{ prod, f, score, price, why: [[ok, text]…] }].
      need: how many are bought (for the stock and the price at that quantity). Products that do not fit are left out. */
  function rank(products, q, qty) {
    if (!q || q.skip) return [];
    const n = q.need, out = [], pricing = root.PartSearch && root.PartSearch.pricingOf, at = root.BomLib && root.BomLib.priceAt;
    const L = root.CadLib, f3 = (x, u) => (L && L.fmtEng ? L.fmtEng(x, u) : trim0(x) + " " + u);
    (products || []).forEach(prod => {
      const f = facts(prod), why = [];
      if (f.marketplace) return;
      // the right kind of part: DigiKey's words also find trimmers for a resistor, digital pots for a pot
      const cat = CATS[q.kind];
      if (cat && f.category && !cat.test(f.category)) return;
      if (q.kind === "resistor" && /potentiometer|trimmer|array|network|accessor/i.test(f.category)) return;
      if (q.kind === "resistor") {
        if (!close(f.r, n.r)) return; why.push([true, f3(f.r, "Ω")]);
        if (f.w !== null && n.w && f.w < n.w - 1e-9) return;
        if (f.w !== null) why.push([true, n.w ? `${wattText(f.w).replace("1/1W", "1W")} ≥ ${f3(n.w, "W")} needed` : wattText(f.w)]);
        if (n.mount && f.mount && f.mount !== n.mount) return;
        if (n.size && f.size && f.size !== n.size) return;
        if (n.mount === "smd" && n.size && !f.size) return;
        why.push([true, n.mount === "smd" ? `${f.size || "SMD"}, as on the board` : "through-hole"]);
        // the line has a maker's number LCSC does not list: this is another maker's part of the same value
        if (n.partno) why.push([false, `not ${n.partno}: the same value, another maker`]);
      } else if (q.kind === "electrolytic" || q.kind === "film" || q.kind === "ceramic") {
        if (!close(f.c, n.c)) return; why.push([true, f3(f.c, "F")]);
        if (n.v && f.v !== null && f.v < n.v - 1e-9) return;
        if (f.v !== null) why.push([true, n.v ? `${trim0(f.v)} V ≥ ${trim0(n.v)} V needed` : `${trim0(f.v)} V`]);
        if (n.mount && f.mount && f.mount !== n.mount) return;
        if (n.size && f.size && f.size !== n.size) return;
        if (q.kind === "electrolytic" && /105|125|130|150/.test(f.temp)) why.push([true, "105 °C or more"]);
      } else if (q.kind === "pot") {
        if (!close(f.r, n.r)) return; why.push([true, f3(f.r, "Ω")]);
        // the taper exactly: "Reverse Logarithmic" is not a volume pot's
        if (f.taper && !(n.taper === "log" ? /^(Logarithmic|Audio)$/i : /^Linear$/i).test(f.taper.trim())) return;
        if (f.taper) why.push([true, f.taper]);
      } else {
        // by its number: the maker's number starts with it (BC547 -> BC547BTA, IRF540N -> IRF540NPBF)
        const m = norm(n.model);
        if (!norm(f.mpn).startsWith(m)) return;
        if (n.maker && !new RegExp(n.maker, "i").test(f.maker)) return;
        why.push([true, norm(f.mpn) === m ? "the same number" : `${f.mpn} is a ${n.model}`]);
        if (n.pkg) { if (!pkgMatch(n.pkg, f.pkg)) why.push([false, `${f.pkg || "another package"}, the board has ${n.pkg}`]); else why.push([true, `${n.pkg}, as on the board`]); }
        else if (n.mount && f.mount && f.mount !== n.mount) why.push([false, f.mount === "smd" ? "surface-mount" : "through-hole"]);
      }
      const price = pricing ? pricing(prod) : null, cost = price && at ? at(price, qty) : null;
      why.push([f.status === "Active", f.status === "Active" ? "Active (in production)" : f.status]);
      const st = f.stock;
      why.push([st !== null && st >= qty, st === null ? "stock not given" : st >= qty ? `${st.toLocaleString("en-US")} in stock` : st ? `only ${st} in stock` : "none in stock"]);
      let score = (LIFE[f.status] || 0) + (st === null ? 8 : st >= qty ? 30 : st > 0 ? 10 : 0);
      // a deep stock: the line can be bought again for the next boards (up to 5 points)
      if (st > qty) score += Math.min(5, Math.log10(st / Math.max(qty, 1)));
      if (n.pkg && !pkgMatch(n.pkg, f.pkg)) score -= 25;
      else if (!n.pkg && n.mount && f.mount && f.mount !== n.mount) score -= 25;
      // no bigger than needed: an over-rated part is bigger and dearer
      if (n.v && f.v > 2 * n.v) score -= 4;
      if (n.w && f.w > 4 * n.w && f.w > 0.5) score -= 4;
      if (q.kind === "resistor" && f.tol !== null && f.tol <= 1) score += 3;
      if (q.kind === "electrolytic" && /105|125|130|150/.test(f.temp)) score += 3;
      if (q.kind === "part" && norm(f.mpn) === norm(n.model)) score += 4;
      out.push({ prod, f, score, price, cost, why });
    });
    // the price at the quantity bought, against the cheapest that fits: up to 20 points
    const cheapest = Math.min(...out.map(c => (c.cost ? c.cost.cost : Infinity)));
    out.forEach(c => {
      if (c.cost && isFinite(cheapest)) c.score += 20 * cheapest / c.cost.cost; else c.why.push([false, "no price"]);
      // sold only by the reel or in a big lot: many more than the boards need
      if (c.cost && c.cost.buy > Math.max(10, 5 * qty)) { c.score -= 15; c.why.push([false, `sold from ${c.cost.buy.toLocaleString("en-US")}`]); }
    });
    out.sort((a, b) => b.score - a.score || (a.cost ? a.cost.cost : 1e9) - (b.cost ? b.cost.cost : 1e9));
    return out;
  }

  // ---- LCSC numbers: JLCPCB's parts library, through jlcsearch.tscircuit.com (free, no key, it
  // answers browser pages). It lists what JLCPCB stocks for its assembly, so a line is searched by
  // its maker's number first (the very part), else by its value, rating and package the way LCSC
  // writes them ("100kΩ", "47uF", "450V", "250mW"; a through-hole part's package is "插件…").
  // The answers are read the same way as DigiKey's: the parts that do not fit are dropped, the rest
  // ranked: a JLCPCB basic part first (no setup fee for its assembly), then preferred, stock, price.
  const JLC = "https://jlcsearch.tscircuit.com";
  const lcOhms = r => (r >= 1e6 ? trim0(r / 1e6) + "MΩ" : r >= 1e3 ? trim0(r / 1e3) + "kΩ" : trim0(r) + "Ω");
  const lcCap = c => (c < 1e-9 ? trim0(c * 1e12) + "pF" : c < 1e-6 ? trim0(c * 1e9) + "nF" : trim0(c * 1e6) + "uF");
  // a number standing alone in LCSC's description: "470kΩ", "47uF", "450V", "250mW" (not "160mΩ@100kHz" nor "4.5V~5.5V")
  function lnum(desc, unit) {
    const re = unit === "Ω" ? /(?:^|\s)([\d.]+)([mkKMG]?)Ω(?=\s|$)/ : unit === "F" ? /(?:^|\s)([\d.]+)([pnuµμm]?)F(?=\s|$)/ : unit === "V" ? /(?:^|\s)([\d.]+)(k?)V(?=\s|$)/ : unit === "W" ? /(?:^|\s)([\d.]+)(m?)W(?=\s|$)/ : null;
    const m = re && re.exec(String(desc || ""));
    return m ? +m[1] * (m[2] ? SI[m[2]] : 1) : null;
  }
  // a row of jlcsearch (its general search or its resistor / capacitor lists) -> what the ranking reads
  function lcFacts(x) {
    let attrs = "";
    try { attrs = Object.values(JSON.parse(x.attributes || "{}")).filter(v => typeof v === "string").join(" "); } catch (e) { attrs = ""; }
    const d = String(x.description || "") + " " + attrs, pkg = String(x.package || "");
    const size = (/^(0201|0402|0603|0805|1206|1210|1812|2010|2512)$/.exec(pkg) || [])[1] || "";
    const tht = /^插件|^TO-|^DIP|^DO-(?!214)|^HC-49|^螺栓/i.test(pkg), smd = !tht && (!!size || /^SMD|^SO|^SOT|^SOD|^SMA|^SMB|^SMC|^DO-214|^QFN|^DFN|^TSSOP|^MSOP|^CASE-|^\d{4}$/i.test(pkg) || x.is_surface_mount === true);
    const stock = x.stock === undefined || x.stock === null ? (x.in_stock === false ? 0 : null) : +x.stock || 0;
    return {
      lcsc: "C" + x.lcsc, mpn: String(x.mfr || ""), pkg: pkg.replace(/^插件/, "THT").replace(/^螺栓安装/, "screw mount"), desc: d.trim(),
      r: +x.resistance > 0 ? +x.resistance : lnum(d, "Ω"), c: +x.capacitance_farads > 0 ? +x.capacitance_farads : lnum(d, "F"),
      v: +x.voltage_rating > 0 ? +x.voltage_rating : lnum(d, "V"), w: lnum(d, "W"),
      mount: tht ? "tht" : smd ? "smd" : "", size, basic: !!x.is_basic, preferred: !!x.is_preferred, stock,
      price: +(x.price !== undefined ? x.price : x.price1) > 0 ? +(x.price !== undefined ? x.price : x.price1) : null,
      url: "https://www.lcsc.com/product-detail/C" + x.lcsc + ".html"
    };
  }
  const enc = s => encodeURIComponent(s);
  /** A BOM line -> the jlcsearch searches to try in turn, each with the kind of part it looks for:
      { steps: [{ path, kind, words }], need } or { skip }. A line with a maker's number is searched
      by that number first (the very part), then by its value like a line without one. */
  function lcscQuery(line) {
    if (line.socket) return { skip: "pick the socket in the valve's Tube socket field" };
    const pn = String(line.partno || "").trim(), p = line.params || {}, mt = mountOf(line.fp, line.smd), q = query(line), steps = [];
    if (pn) steps.push({ path: `/api/search?limit=50&q=${enc(pn)}`, kind: "number", words: pn });
    const n = q.skip ? {} : q.need;
    if (q.skip) { /* nothing by value */ } else if (q.kind === "resistor") {
      if (n.mount === "smd" && n.size) steps.push({ path: `/resistors/list.json?resistance=${+p.r}&package=${n.size}`, kind: "resistor", words: `${lcOhms(+p.r)} ${n.size}` });
      else { const w = `Through Hole Resistors ${lcOhms(+p.r)}`; steps.push({ path: `/api/search?limit=100&q=${enc(w)}`, kind: "resistor", words: w }); }
    } else if (q.kind === "electrolytic" || q.kind === "film" || q.kind === "ceramic") {
      if (q.kind === "ceramic" && n.mount === "smd" && n.size) steps.push({ path: `/capacitors/list.json?capacitance=${+p.c}&package=${n.size}`, kind: "ceramic", words: `${lcCap(+p.c)} ${n.size}` });
      else {
        // the standard rating at or above the one needed, then the next one up (LCSC's search wants the words as written)
        const i = n.v ? V_STEPS.findIndex(x => x >= n.v - 1e-9) : -1, vs = i < 0 ? [""] : [V_STEPS[i], V_STEPS[i + 1]].filter(Boolean).map(x => trim0(x) + "V");
        const fam = q.kind === "electrolytic" ? " Aluminum Electrolytic Capacitors" : q.kind === "ceramic" ? " Multilayer Ceramic Capacitors MLCC - Leaded" : "";
        vs.forEach(v => { const w = [lcCap(+p.c), v].filter(Boolean).join(" ") + fam; steps.push({ path: `/api/search?limit=100&q=${enc(w)}`, kind: q.kind, words: w }); });
      }
    } else if (q.kind === "part" && !n.maker && norm(n.model) !== norm(pn)) {
      // a part by its number alone (1N4007, TL072): the parts whose number starts with it, in the board's package
      steps.push({ path: `/api/search?limit=50&q=${enc(n.model)}`, kind: "part", words: n.model });
    }
    if (!steps.length) return { skip: q.kind === "pot" ? "LCSC's search can't tell a panel pot's taper or shaft: type its LCSC number" : q.skip ? q.skip.replace(/^DigiKey sells/, "LCSC sells") : "type its LCSC number" };
    return { steps, need: { ...n, model: n.model || pn, pkg: mt.pkg || n.pkg || "", mount: n.mount || mt.mount || "", partno: pn } };
  }
  // the same package by another name: SO-8, SOP-8 and SOIC-8; TO-92 in "TO-92-3"
  const pkgKey = s => norm(s).replace(/^(SOIC|SOP|SO)(\d+)/, "SOIC$2").replace(/^PDIP/, "DIP");
  const pkgSame = (want, have) => pkgKey(have).startsWith(pkgKey(want)) || norm(have).includes(norm(want));
  const LC_KIND = { resistor: /Resistor/i, electrolytic: /Aluminum Electrolytic|Aluminum - Polymer/i, ceramic: /Ceramic|MLCC/i, film: /Film|CBB|Polypropylene|Polyester/i };
  const LC_NOT = { resistor: /Potentiometer|Network|Array|Fuse|Thermistor|Varistor|Inductor|Power Module/i, film: /Safety|X1|X2|Y1|Y2/, ceramic: /Feed Through|Safety/i, electrolytic: /Horn-Type|Snap/i };
  /** jlcsearch's rows for one search (step) of query q -> the LCSC parts that fit the line, best first: [{ f, score, why }] */
  function lcscRank(rows, q, qty, step) {
    if (!q || q.skip) return [];
    step = step || q.steps[0];
    const n = step.kind === "number" ? { model: q.need.partno, pkg: q.need.pkg, mount: q.need.mount } : q.need, kind = step.kind, out = [], L = root.CadLib, f3 = (x, u) => (L && L.fmtEng ? L.fmtEng(x, u) : trim0(x) + " " + u);
    qty = Math.max(1, qty || 1);
    (rows || []).forEach(x => {
      const f = lcFacts(x), why = [];
      let score = 0;
      if (kind === "number" || kind === "part") {
        const m = norm(n.model), have = norm(f.mpn);
        // the number itself; by a value alone, its variants too (TL072 -> TL072CDT)
        if (kind === "number" ? have !== m : !have.startsWith(m) || /\(/.test(f.mpn)) return;
        // a part of that name in another mounting is another part (1N4007 at LCSC is also an SMA diode)
        if (n.mount && f.mount && f.mount !== n.mount) return;
        why.push([true, have === m ? "the same number" : `${f.mpn} is a ${n.model}`]);
        if (n.pkg) { if (pkgSame(n.pkg, f.pkg)) why.push([true, `${n.pkg}, as on the board`]); else { why.push([false, `${f.pkg || "another package"}, the board has ${n.pkg}`]); score -= 25; } }
        if (have === m) score += 10;
      } else {
        if (!LC_KIND[kind].test(f.desc) || (LC_NOT[kind] && LC_NOT[kind].test(f.desc))) return;
        if (n.mount && f.mount && f.mount !== n.mount) return;
        if (n.mount && !f.mount) return;
        if (n.size && f.size !== n.size) return;
        if (kind === "resistor") {
          if (!close(f.r, n.r)) return; why.push([true, f3(f.r, "Ω")]);
          if (n.w && f.w !== null && f.w < n.w - 1e-9) return;
          if (f.w !== null) why.push([true, n.w ? `${f3(f.w, "W")} ≥ ${f3(n.w, "W")} needed` : f3(f.w, "W")]);
          if (n.w && f.w > 4 * n.w && f.w > 0.5) score -= 4;
        } else {
          if (!close(f.c, n.c)) return; why.push([true, f3(f.c, "F")]);
          if (n.v && f.v !== null && f.v < n.v - 1e-9) return;
          if (f.v !== null) why.push([true, n.v ? `${trim0(f.v)} V ≥ ${trim0(n.v)} V needed` : `${trim0(f.v)} V`]);
          else if (n.v) { why.push([false, "voltage not given"]); score -= 20; }
          if (n.v && f.v > 2 * n.v) score -= 4;
          // Y5V and Z5U ceramics lose most of their value with voltage and heat
          if (kind === "ceramic" && /\b(Y5V|Z5U)\b/.test(f.desc)) { score -= 8; why.push([false, "Y5V / Z5U: loses most of its value under voltage"]); }
        }
        why.push([true, n.mount === "smd" ? `${f.size || "SMD"}, as on the board` : "through-hole"]);
        // the line has a maker's number LCSC does not list: this is another maker's part of the same value
        if (n.partno) why.push([false, `not ${n.partno}: the same value, another maker`]);
      }
      // JLCPCB's basic parts are on its machines all the time: no setup fee for its assembly
      if (f.basic) { score += 25; why.push([true, "JLCPCB basic part (no setup fee)"]); }
      else if (f.preferred) { score += 12; why.push([true, "JLCPCB preferred part"]); }
      const st = f.stock;
      why.push([st !== null && st >= qty, st === null ? "stock not given" : st >= qty ? `${st.toLocaleString("en-US")} in stock` : st ? `only ${st} in stock` : "none in stock"]);
      score += st === null ? 5 : st >= qty ? 30 : st > 0 ? 10 : 0;
      // a deep stock: the line can be bought again for the next boards (up to 10 points)
      if (st > qty) score += Math.min(10, 2 * Math.log10(st / qty));
      out.push({ f, score, why });
    });
    // the price of what the boards need, against the cheapest; a few cents either way hardly count
    const cost = c => c.f.price * qty + 0.05, cheapest = Math.min(...out.map(c => (c.f.price ? cost(c) : Infinity)));
    out.forEach(c => { if (c.f.price && isFinite(cheapest)) c.score += 20 * cheapest / cost(c); else c.why.push([false, "no price"]); });
    out.sort((a, b) => b.score - a.score || (a.f.price || 1e9) - (b.f.price || 1e9));
    return out;
  }
  /** jlcsearch's answer to one path; its database is busy now and then (503): asked again, up to 4 times */
  async function lcscFetch(path, f, wait) {
    f = f || root.fetch.bind(root);
    wait = wait || (ms => new Promise(res => setTimeout(res, ms)));
    for (let k = 0; ; k++) {
      let r;
      try { r = await f(JLC + path, { headers: { Accept: "application/json" } }); } catch (e) { if (k >= 3) throw new Error("LCSC's search (jlcsearch.tscircuit.com) can't be reached"); await wait(800 * 2 ** k); continue; }
      if (r.ok) { const j = await r.json(); return j.components || Object.values(j).find(Array.isArray) || []; }
      if ((r.status === 503 || r.status === 429 || r.status >= 500) && k < 3) { await wait(800 * 2 ** k); continue; }
      throw new Error(`LCSC's search answered ${r.status}`);
    }
  }
  /** One line searched: its searches tried in turn until parts fit -> { cands, words } */
  async function lcscFind(line, qty, f, wait) {
    const q = lcscQuery(line);
    if (q.skip) return { skip: q.skip };
    for (const step of q.steps) {
      const cands = lcscRank(await lcscFetch(step.path, f, wait), q, qty, step);
      if (cands.length) return { cands, words: step.words, by: step.kind };
    }
    return { cands: [], words: q.steps.map(s => s.words).join("”, “") };
  }

  root.BomFind = { query, rank, facts, num, mountOf, ohmsText, capText, wattText, lcscQuery, lcscRank, lcscFind, lcscFetch, lcFacts, lnum, lcOhms, lcCap, JLC };
})(typeof window !== "undefined" ? window : globalThis);
