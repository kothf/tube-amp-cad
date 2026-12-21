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
   No tables of parts: everything comes from the user's own DigiKey key (mpn-online.js). */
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
  // a part's value against the line's: exact (a 68.1 kΩ is not a 68 kΩ, a 0.022 µF is a 22 nF)
  const same = (a, b) => close(a, b, 0.001);
  // the power a through-hole resistor's maker number says, when its words do not: CF1/2…, MFR-25 (¼ W),
  // MFR50 (½ W), MFR100 / MFR1W (1 W), PR02 (2 W), KNP2W, FMP300 (3 W), RSMF2, CFR-25, SFR25 (0.4 W)
  function mpnWatts(mpn) {
    const m = String(mpn || "").toUpperCase();
    let x = /(?:^|[^\d])(\d)\/(\d)\s*W/.exec(m) || /^(?:CF|CFM|MF|RN)(\d)\/(\d)/.exec(m); if (x) return +x[1] / +x[2];
    x = /^(?:MFR|CFR|MOR|RSF|FMP|RSMF|CF|MF|MOF|CFM)-?(\d+(?:\.\d+)?)W/.exec(m) || /(?:^|[^A-Z\d])(\d+(?:\.\d+)?)W(?:S|SJ|SF|SFT|J|F)?(?:[^A-Z\d]|$)/.exec(m) || /^KNP-?(\d+)W/.exec(m); if (x) return +x[1];
    x = /^(?:MFR|CFR|MOR|SFR|CFM)-?(12|25|50|100|200|300|500)(?!\d)/.exec(m); if (x) return { 12: 0.125, 25: 0.25, 50: 0.5, 100: 1, 200: 2, 300: 3, 500: 5 }[x[1]];
    x = /^(?:FMP|RSF|MOS|RSMF|KNP)(\d{3})(?!\d)/.exec(m); if (x) return +x[1] / 100;
    x = /^RSMF(\d)(?!\d)/.exec(m) || /^PR0(\d)/.exec(m); if (x) return +x[1];
    return null;
  }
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
    // a capacitor's lead pitch: DISC-5.08, BOX-15, RADIAL-D10-P5
    const pt = /^(?:DISC|BOX|FILM)-([\d.]+)/i.exec(n) || /-P([\d.]+)/i.exec(n);
    return { mount: "tht", size: "", pkg: pk ? pk[1].toUpperCase().replace(/^(TO|DIP|DO)-?/, "$1-") : "", axial: /^AXIAL/i.test(n), radial: /^(RADIAL|CP-|DISC|BOX|FILM)/i.test(n), pitch: pt ? +pt[1] : 0 };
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
      return { kind: alu ? "electrolytic" : cer ? "ceramic" : "film", keywords: kw, need: { c: +p.c, v, mount: mt.mount || "tht", size: mt.size, pitch: mt.pitch || 0 } };
    }
    if (t === "pot") {
      if (!(+p.r > 0)) return { skip: "no resistance" };
      // a surface-mount trimmer (the TC33 footprint): Bourns' TC33X by its number, not a panel pot
      if (mt.mount === "smd") return { kind: "part", keywords: `TC33X-2-${ohmsCode(+p.r)}E`, need: { model: "TC33X2" + ohmsCode(+p.r), mount: "smd" } };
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
    // DigiKey names the pots' parameter "Resistance (Ohms)" with no unit in the value ("1M")
    const rt = pick(/^Resistance( \(Ohms\))?$/i), vt = pick(/^Voltage - Rated$|^Voltage Rating - DC$|^Voltage - Rated DC/i) || pick(/^Voltage Rating(?! - AC)/i);
    return {
      mpn: prod.ManufacturerProductNumber || "", maker: (prod.Manufacturer && prod.Manufacturer.Name) || "",
      r: num(/ohm|Ω/i.test(rt) ? rt : rt && rt + " Ohms", "Ω"), c: num(pick(/^Capacitance$/i), "F"),
      w: num(pick(/^Power \(Watts\)$|^Power$|^Power - Max$/i), "W"),
      // a film capacitor has DC and AC ratings: the DC one
      pitch: (/([\d.]+)\s*mm/.exec(pick(/^Lead Spacing$/i)) || [])[1] ? +/([\d.]+)\s*mm/.exec(pick(/^Lead Spacing$/i))[1] : 0,
      v: num(vt, "V"), vac: (/VAC/i.test(vt) && !/VDC/i.test(vt)) || /Safety/i.test(pick(/^Applications$/i)) || /\b[XY][12]\b/.test(pick(/^Ratings$/i)), dielectric: pick(/^Temperature Coefficient$/i),
      tol: num(pick(/^Tolerance$/i), "%"), taper: pick(/^Taper$/i), temp: pick(/^Operating Temperature$/i),
      // the mounting: its own parameter, else the category's name (Through Hole Resistors, Chip Resistor - Surface Mount) or an axial / radial case
      mount: /surface/i.test(mount) ? "smd" : /through|chassis|panel|wire/i.test(mount) ? "tht" : /surface mount|chip resistor/i.test(cats.join(" ")) ? "smd" : /through hole/i.test(cats.join(" ")) || /^(axial|radial)/i.test(pkg) ? "tht" : "",
      size: (/\b(0201|0402|0603|0805|1206|1210|1812|2010|2512)\b/.exec(pkg + " " + dev) || [])[1] || "",
      pkg: [pkg, dev].filter((x, k, a) => x && (k === 0 || norm(x) !== norm(a[0]))).join(" / "), status: status === "Active" || !status ? status || "Active" : status,
      // DigiKey leaves the stock out for some parts: unknown, not none
      stock: prod.QuantityAvailable === undefined || prod.QuantityAvailable === null ? null : +prod.QuantityAvailable || 0, desc: (root.PartSearch && root.PartSearch.desc ? root.PartSearch.desc(prod.Description) : prod.Description && (prod.Description.ProductDescription || prod.Description.DetailedDescription)) || "",
      category: cats.join(" › "), url: prod.ProductUrl || "", marketplace: !!prod.MarketPlace
    };
  }
  const CATS = { resistor: /Resistors/i, electrolytic: /Aluminum Electrolytic|Aluminum - Polymer/i, film: /Film Capacitors/i, ceramic: /Ceramic Capacitors/i, pot: /Rotary Potentiometers|Rheostats|Slide Potentiometers/i };
  const TRIMMER = /^(3006|3266|3296|3299|3306|3313|3314|3362|3386|3590|3540|RM06|TC33|PV[23GZ]|PVZ|ST-?4|SM-?4)/i;
  const LIFE = { Active: 40, "Not For New Designs": 15, "Last Time Buy": 8, Preliminary: 20 };
  // what "best" means (the BOM's options): the points for the price (against the cheapest that fits),
  // for a deep stock and for a JLCPCB basic part. Lifecycle, enough stock and the package count the same in all.
  const PREFER = {
    balanced: { price: 20, deep: 5, basic: 5 },
    price: { price: 60, deep: 0, basic: 5 },
    stock: { price: 5, deep: 25, basic: 5 },
    basic: { price: 20, deep: 5, basic: 45 }
  };
  let prefer = "balanced";
  function setPrefer(p) { prefer = PREFER[p] ? p : "balanced"; return prefer; }
  // a candidate's score from its parts, by what "best" means now
  const scoreOf = (sc, p) => { const W = PREFER[p || prefer] || PREFER.balanced; return sc.base + W.price * sc.pr + W.deep * sc.deep / 5 + W.basic * (sc.basic ? 1 : sc.pref ? 0.6 : 0); };
  /** Sort candidates again after "best" changed: the same parts, in the new order (a part named by the line stays first) */
  function rescore(cands, p) {
    if (!cands || !cands.length) return cands;
    cands.forEach(c => { if (c.sc) c.score = scoreOf(c.sc, p); });
    // a part of another package, lead pitch or mounting, or with its power or voltage unsaid: last in every order
    return cands.sort((a, b) => (!!a.bad - !!b.bad) || b.score - a.score || (a.cost ? a.cost.cost : 1e9) - (b.cost ? b.cost.cost : 1e9));
  }
  // the part's package against what the board has: "TO-92" in "TO-226-3, TO-92-3 (TO-226AA)"
  // SO-8, SOP-8 and SOIC-8 are one package; PDIP-8 is a DIP-8
  const pkgKey = p => norm(p).replace(/^(SOIC|SOP|SO)(?=\d)/, "SO").replace(/(SOIC|SOP)(\d)/g, "SO$2").replace(/PDIP/g, "DIP");
  const pkgMatch = (want, have) => !want || pkgKey(have).includes(pkgKey(want));

  /** DigiKey's products -> the candidates that fit, best first: [{ prod, f, score, price, why: [[ok, text]…] }].
      need: how many are bought (for the stock and the price at that quantity). Products that do not fit are left out. */
  function rank(products, q, qty, how) {
    if (!q || q.skip) return [];
    how = how || {};
    const n = q.need, out = [], read = how.facts || facts, cats = how.cats || CATS;
    const pricing = how.price || (root.PartSearch && root.PartSearch.pricingOf), at = how.at || (root.BomLib && root.BomLib.priceAt);
    const L = root.CadLib, f3 = (x, u) => (L && L.fmtEng ? L.fmtEng(x, u) : trim0(x) + " " + u);
    (products || []).forEach(prod => {
      const f = read(prod), why = [];
      if (!f || f.marketplace) return;
      // the right kind of part: DigiKey's words also find trimmers for a resistor, digital pots for a pot
      const cat = cats[q.kind];
      if (cat && f.category && !cat.test(f.category)) return;
      // LCSC's words also find safety (X2, Y2) caps for a film line, feed-through ones for a ceramic
      if (how.not && how.not[q.kind] && how.not[q.kind].test(f.category)) return;
      if (q.kind === "resistor" && /potentiometer|trimmer|array|network|accessor/i.test(f.category)) return;
      if (q.kind === "pot" && /digital|trimmer/i.test(f.category)) return;
      if (q.kind === "resistor") {
        if (!same(f.r, n.r)) return; why.push([true, f3(f.r, "Ω")]);
        if (f.w === null && f.mpn) f.w = mpnWatts(f.mpn);
        if (f.w !== null && n.w && f.w < n.w - 1e-9) return;
        if (f.w !== null) why.push([true, n.w ? `${wattText(f.w).replace("1/1W", "1W")} ≥ ${f3(n.w, "W")} needed` : wattText(f.w)]);
        if (n.mount && f.mount && f.mount !== n.mount) return;
        if (n.size && f.size && f.size !== n.size) return;
        if (n.mount === "smd" && n.size && !f.size) return;
        why.push([true, n.mount === "smd" ? `${f.size || "SMD"}, as on the board` : "through-hole"]);
      } else if (q.kind === "electrolytic" || q.kind === "film" || q.kind === "ceramic") {
        if (!same(f.c, n.c)) return; why.push([true, f3(f.c, "F")]);
        // a safety capacitor (rated in VAC only: X1, X2, Y1, Y2) is not a coupling or decoupling one
        if (f.vac) return;
        if (n.v && f.v !== null && f.v < n.v - 1e-9) return;
        if (f.v !== null) why.push([true, n.v ? `${trim0(f.v)} V ≥ ${trim0(n.v)} V needed` : `${trim0(f.v)} V`]);
        if (n.mount && f.mount && f.mount !== n.mount) return;
        if (n.size && f.size && f.size !== n.size) return;
        if (q.kind === "electrolytic" && /105|125|130|150/.test(f.temp)) why.push([true, "105 °C or more"]);
        if (n.pitch && f.pitch) why.push(Math.abs(f.pitch - n.pitch) <= 0.15 ? [true, `${trim0(f.pitch)} mm lead pitch, as on the board`] : [false, `${trim0(f.pitch)} mm lead pitch, the board has ${trim0(n.pitch)} mm`]);
      } else if (q.kind === "pot") {
        if (!same(f.r, n.r)) return; why.push([true, f3(f.r, "Ω")]);
        // the taper exactly: "Reverse Logarithmic" is not a volume pot's
        if (f.taper && !(n.taper === "log" ? /^(Logarithmic|Audio)$/i : /^Linear$/i).test(f.taper.trim())) return;
        // LCSC's words: no taper said is no volume pot; trimmers (3296, 3362…) and multi-turn pots are not panel pots
        if (f.status === null && ((n.taper === "log" && !f.taper) || TRIMMER.test(f.mpn))) return;
        if (f.taper) why.push([true, f.taper]);
      } else {
        // by its number: the maker's number starts with it (BC547 -> BC547BTA, IRF540N -> IRF540NPBF)
        const m = norm(n.model);
        if (!norm(f.mpn).startsWith(m)) return;
        if (n.maker && f.maker && !new RegExp(n.maker, "i").test(f.maker)) return;
        why.push([true, norm(f.mpn) === m ? "the same number" : `${f.mpn} is a ${n.model}`]);
        if (n.pkg) { if (!pkgMatch(n.pkg, f.pkg)) why.push([false, `${f.pkg || "another package"}, the board has ${n.pkg}`]); else why.push([true, `${n.pkg}, as on the board`]); }
        else if (n.mount && f.mount && f.mount !== n.mount) why.push([false, f.mount === "smd" ? "surface-mount" : "through-hole"]);
      }
      const price = pricing ? pricing(prod) : null, cost = price && at ? at(price, qty) : null;
      // LCSC gives no lifecycle: what JLCPCB stocks is on sale
      if (f.status !== null) why.push([f.status === "Active", f.status === "Active" ? "Active (in production)" : f.status]);
      if (f.basic) why.push([true, "JLCPCB basic part (no loading fee)"]);
      const st = f.stock;
      // JLCPCB's list by value says in stock without the count
      why.push([st !== null && st >= qty, st === null ? (f.lcsc ? "JLCPCB has none in stock now (LCSC may: see its page)" : "stock not given") : st >= qty ? `${st.toLocaleString("en-US")} in stock` : st ? `only ${st} in stock` : "none in stock"]);
      let score = (f.status === null ? 35 : LIFE[f.status] || 0) + (st === null ? 8 : st >= qty ? 30 : st > 0 ? 10 : 0);
      // just enough in stock: gone by the time the order goes in
      if (st !== null && st >= qty && st < 3 * qty) { score -= 10; why.push([false, "few left"]); }
      // a deep stock: the line can be bought again for the next boards (0…5, weighed by what "best" means)
      const deep = st > qty ? Math.min(5, Math.log10(st / Math.max(qty, 1))) : 0;
      // another package or mounting than the board's: offered, but last in every ranking
      let bad = false;
      if (n.pkg && !pkgMatch(n.pkg, f.pkg)) { score -= 25; bad = true; }
      else if (!n.pkg && n.mount && f.mount && f.mount !== n.mount) { score -= 25; bad = true; }
      // no bigger than needed: an over-rated part is bigger and dearer
      if (n.v && f.v > 2 * n.v) score -= 4;
      if (n.w && f.w > 4 * n.w && f.w > 0.5) score -= 4;
      if (q.kind === "resistor" && f.tol !== null && f.tol <= 1) score += 3;
      if (q.kind === "electrolytic" && /105|125|130|150/.test(f.temp)) score += 3;
      if (n.pitch && f.pitch) score += Math.abs(f.pitch - n.pitch) <= 0.15 ? 6 : -12;
      // a Y5V or Z5U ceramic keeps a fraction of its value under voltage and over temperature
      if (q.kind === "ceramic" && /\b(Y5V|Z5U)\b/.test((f.desc || "") + " " + (f.temp || ""))) { score -= 8; why.push([false, "Y5V / Z5U: loses most of its value under voltage"]); }
      // a small ceramic in the signal path: C0G (NP0) keeps its value; Y5P / Y5R / Y5S / X7R discs drift with voltage and heat
      else if (q.kind === "ceramic" && n.c < 1e-9) {
        const dz = (f.desc || "") + " " + (f.dielectric || "");
        if (/\b(C0G|NP0|COG|NPO)\b/i.test(dz)) { score += 4; why.push([true, "C0G (NP0): keeps its value"]); }
        else if (/\b(Y5[PRSTU]|X7R|X5R|Z5[PRSTV]|Y5E)\b/i.test(dz)) { score -= 4; why.push([false, "not C0G: its value drifts with voltage and heat"]); }
      }
      // a resistor whose power neither its words nor its number say: a through-hole line over ½ W needs it said
      if (q.kind === "resistor" && f.w === null && n.w > 0.5) { score -= 20; bad = true; why.push([false, "power not given: check its datasheet"]); }
      if (n.pitch && f.pitch && Math.abs(f.pitch - n.pitch) > 0.15) bad = true;
      // a capacitor whose voltage its words do not say: a line over 50 V needs it said
      if ((q.kind === "electrolytic" || q.kind === "film" || q.kind === "ceramic") && f.v === null && n.v > 50) { score -= 20; bad = true; why.push([false, "voltage not given: check its datasheet"]); }
      if (q.kind === "part" && norm(f.mpn) === norm(n.model)) score += 4;
      // the very part the line (or DigiKey's best) names
      if (n.same && norm(f.mpn) === norm(n.same)) { score += 60; why.unshift([true, "the same part as " + n.same]); }
      out.push({ prod, f, score, price, cost, why, bad, sc: { base: 0, pr: 0, deep, basic: !!f.basic, pref: !!f.preferred } });
    });
    // the price at the quantity bought, against the cheapest that fits (0…1, weighed by what "best" means)
    const cheapest = Math.min(...out.map(c => (c.cost ? c.cost.cost : Infinity)));
    out.forEach(c => {
      if (c.cost && isFinite(cheapest)) c.sc.pr = cheapest / c.cost.cost; else c.why.push([false, "no price"]);
      // sold only by the reel or in a big lot: many more than the boards need
      if (c.cost && c.cost.buy > Math.max(10, 5 * qty)) { c.score -= 15; c.why.push([false, `sold from ${c.cost.buy.toLocaleString("en-US")}`]); }
      // a reel (thousands for a few boards): offered, but never "best" over a part sold by the piece
      if (c.cost && c.cost.buy > Math.max(100, 20 * qty)) c.bad = true;
      c.sc.base = c.score;
    });
    return rescore(out, how.prefer);
  }

  // ---- LCSC (JLCPCB's stock, the same C numbers) through jlcsearch, an open search of the parts
  // JLCPCB has in stock (jlcsearch.tscircuit.com). It answers a page on any site; no key. ----
  const JLC = "https://jlcsearch.tscircuit.com";
  // the value as LCSC writes it, for the search words: 100kΩ -> "100k", 4.7kΩ -> "4.7k", 100nF, 47uF, 470pF
  const ohmsWord = r => (r >= 1e6 ? trim0(r / 1e6) + "M" : r >= 1e3 ? trim0(r / 1e3) + "k" : trim0(r));
  const capWord = c => (c < 1e-9 ? trim0(c * 1e12) + "pF" : c < 1e-6 ? trim0(c * 1e9) + "nF" : trim0(c * 1e6) + "uF");
  const SIZES = /^(0201|0402|0603|0805|1206|1210|1812|2010|2512)$/;
  // through-hole resistor bodies as JLCPCB names them, by the power they take: [W, [packages]]
  // (the names JLCPCB's makers use; a body one size up takes more power and still fits most layouts)
  const THT_BODIES = [[0.25, ["D2.3xL6.5mm", "D2.7xL6.2mm", "D2.4xL6.3mm", "D2.2xL6.5mm"]], [0.5, ["D3.2xL9mm", "D3.5xL9.5mm", "D3.3xL9mm"]], [1, ["D4xL11.5mm", "D4.5xL11.5mm", "D4.5xL11mm"]], [2, ["D5xL15.5mm", "D5.5xL16mm"]], [3, ["D6xL17.5mm"]], [1e9, []]];
  const thtBodies = w => { const i = THT_BODIES.findIndex(([x]) => (w || 0.25) <= x + 1e-9); return THT_BODIES[i][1].concat((THT_BODIES[i + 1] || [0, []])[1].slice(0, 1)); };
  /** The jlcsearch searches for a line, from its own fields (value, kind, rating, the board's package):
      [{ path, params, kw }]. Their answers are put together and ranked as one. mpn: the line's own
      part number (one you typed or took with Use), looked for as well: JLCPCB's very part comes first. */
  function lcscQueries(q, mpn) {
    const out = [], n = (q && q.need) || {}, add = (path, params, kw) => out.push({ path, params, kw: kw || params.q || "" });
    if (mpn) add("api/search", { q: mpn, limit: 50 });
    if (!q || q.skip) return out;
    const v = n.v ? trim0(V_STEPS.find(x => x >= n.v - 1e-9) || n.v) + "V" : "";
    if (q.kind === "resistor") {
      if (n.mount === "smd" && n.size) add("resistors/list.json", { resistance: n.r, package: n.size }, `${ohmsWord(n.r)}Ω ${n.size}`);
      else {
        add("api/search", { q: `${ohmsWord(n.r)} ${n.mount === "smd" ? "Chip Resistor" : "Through Hole Resistors"}`, limit: 100 });
        // through-hole by value: the words find few (2 for "47k Through Hole Resistors"). JLCPCB's list
        // by value takes an exact package: the body sizes of the rating needed, and plain "插件" (1 W…50 W)
        if (n.mount !== "smd") {
          thtBodies(n.w).forEach(pk => add("resistors/list.json", { resistance: n.r, package: "插件," + pk }, `${ohmsWord(n.r)}Ω ${pk}`));
          add("resistors/list.json", { resistance: n.r, package: "插件" }, `${ohmsWord(n.r)}Ω through-hole`);
        }
      }
    } else if (q.kind === "ceramic" && n.mount === "smd" && n.size) add("capacitors/list.json", { capacitance: n.c, package: n.size }, `${capWord(n.c)} ${n.size}`);
    else if ((q.kind === "film" || q.kind === "ceramic") && n.mount !== "smd") {
      // leaded film and ceramic capacitors: the words find few (none for "100nF 400V"); JLCPCB's list by
      // value takes an exact package, its lead pitch: each pitch such a part comes in, the board's first
      const pitches = q.kind === "film" ? ["5mm", "7.5mm", "10mm", "15mm", "22.5mm", "27.5mm"] : ["5mm", "2.54mm", "7.5mm", "10mm"];
      const own = n.pitch ? trim0(n.pitch) + "mm" : "";
      (own ? [own].concat(pitches.filter(x => Math.abs(parseFloat(x) - n.pitch) > 0.15)) : pitches)
        .forEach(pt => add("capacitors/list.json", { capacitance: n.c, package: "插件,P=" + pt }, `${capWord(n.c)} leaded, every lead pitch`));
      if (v) add("api/search", { q: `${capWord(n.c)} ${v}`, limit: 100 });
    } else if (q.kind === "ceramic" || q.kind === "film" || q.kind === "electrolytic") {
      const fam = q.kind === "electrolytic" ? "Aluminum Electrolytic" : q.kind === "film" ? "Film" : "Ceramic";
      if (v) add("api/search", { q: `${capWord(n.c)} ${v}`, limit: 100 });
      add("api/search", { q: `${capWord(n.c)} ${fam}`, limit: 100 });
    } else if (q.kind === "pot") add("api/search", { q: `${ohmsWord(n.r)} Potentiometers`, limit: 100 });
    else if (q.kind === "part" && n.model && norm(n.model) !== norm(mpn)) add("api/search", { q: n.model, limit: 100 });
    return out;
  }
  /** LCSC's own search page for a line (its whole catalogue, more than JLCPCB stocks): opened in a new tab */
  function lcscLink(q, mpn) {
    const n = (q && q.need) || {}, w = n.w ? " " + wattText(n.w).replace("1/1W", "1W").split(",")[0] : "";
    const words = mpn || (!q || q.skip ? "" : q.kind === "resistor" ? `${ohmsWord(n.r)}Ω${w} ${n.mount === "smd" ? (n.size || "") + " chip resistor" : "through hole resistor"}`
      : q.kind === "electrolytic" || q.kind === "film" || q.kind === "ceramic" ? `${capWord(n.c)}${n.v ? " " + trim0(V_STEPS.find(x => x >= n.v - 1e-9) || n.v) + "V" : ""} ${q.kind === "electrolytic" ? "aluminum electrolytic" : q.kind === "film" ? "film capacitor" : "ceramic capacitor"}${n.mount === "smd" ? "" : " through hole"}`
      : q.kind === "pot" ? `${ohmsWord(n.r)}Ω ${n.taper === "log" ? "log" : "linear"} potentiometer` : n.model || "");
    return words.trim() ? "https://www.lcsc.com/search?q=" + encodeURIComponent(words.trim().replace(/\s+/g, " ")) : "";
  }
  // a jlcsearch row read like DigiKey's product: its words carry the value and ratings
  // ("100kΩ 250V 250mW Metal Film Resistor ±1% 插件,D2.7xL6.2mm Through Hole Resistors ROHS")
  function lcscFacts(row) {
    if (!row || !row.lcsc) return null;
    const d = String(row.description || ""), pkg = String(row.package || "");
    // the category: the words after the package, before ROHS
    const cat = (pkg && d.includes(pkg) ? d.slice(d.lastIndexOf(pkg) + pkg.length) : d).replace(/\bROHS\b/i, "").trim();
    const tht = /^(插件|Plugin|DO-?41|DO-?201|DO-?15|TO-?220|TO-?247|TO-?3P|TO-?92|TO-?126|DIP|SIP|HC-49)/i.test(pkg) || /Leaded|Through Hole/i.test(cat);
    const taper = /Logarithmic|Audio taper/i.test(d) ? "Logarithmic" : /\bLinear\b/i.test(d) && !/digital/i.test(cat) ? "Linear" : "";
    const lc = "C" + String(row.lcsc).replace(/^C/i, "");
    return {
      mpn: String(row.mfr || ""), maker: "", lcsc: lc,
      r: num(d, "Ω") || (+row.resistance > 0 ? +row.resistance : null), c: num(d, "F") || (+row.capacitance_farads > 0 ? +row.capacitance_farads : null),
      w: num(d, "W") || (+row.power_watts > 0 ? +row.power_watts / (+row.power_watts >= 50 ? 1000 : 1) : null),
      v: num(d.replace(/[\d.]+V@/g, ""), "V") || (+row.voltage_rating > 0 ? +row.voltage_rating : null), tol: num(d, "%"), taper, temp: d,
      // a safety capacitor: X1 / X2 / Y1 / Y2, or rated in AC only
      vac: /Safety Capacitors|\b[XY][12]\b/.test(d) || /"Ratings":"[XY][12]"|"Voltage\(AC\)"/.test(typeof row.attributes === "string" ? row.attributes : JSON.stringify(row.attributes || "")),
      dielectric: String(row.temperature_coefficient || ""), pitch: /P=([\d.]+)mm/.test(pkg) ? +/P=([\d.]+)mm/.exec(pkg)[1] : 0,
      mount: tht ? "tht" : pkg ? "smd" : "", size: SIZES.test(pkg) ? pkg : "", pkg: pkg.replace(/^插件,?/, "through-hole ").trim(),
      status: null, stock: row.stock === undefined || row.stock === null ? null : +row.stock || 0,
      price: +(row.price !== undefined ? row.price : row.price1) || 0, basic: !!row.is_basic, preferred: !!row.is_preferred,
      desc: d, category: cat || d, url: `https://www.lcsc.com/product-detail/${lc}.html`, nodata: !d
    };
  }
  const LCSC_CATS = { resistor: /Resistor/i, electrolytic: /Aluminum Electrolytic|Polymer/i, film: /Film|\(CBB\)|Polyester|Polypropylene/i, ceramic: /Ceramic|MLCC/i, pot: /Potentiometer/i };
  const lcscHow = {
    facts: row => { const f = lcscFacts(row); return f && f.nodata ? null : f; },
    cats: LCSC_CATS,
    not: { resistor: /Fuse|Thermistor|Varistor|Inductor/i, film: /Safety|\b[XY][12]\b/i, ceramic: /Feed ?Through|Safety|\b[XY][12]\b/i },
    // jlcsearch gives one unit price (USD, from the first price break)
    price: row => { const f = lcscFacts(row); return f && f.price ? { cur: "USD", lcsc: true, unit: f.price } : null; },
    at: (p, qty) => ({ unit: p.unit, cost: p.unit * qty, buy: qty })
  };
  /** jlcsearch's rows -> candidates, best first (as rank). The part named mpn (the line's own number
      or DigiKey's best) comes first when JLCPCB has it, even with no words to read. */
  function rankLcsc(rows, q, qty, mpn, need) {
    // the board's mounting and package: at LCSC "1N4007" is also an SMA diode, the board's DO-41 takes the DO-41 one
    const nd = need || (q && q.need) || {};
    const same = (rows || []).filter(r => mpn && norm(r.mfr) === norm(mpn)).map(row => {
      const f = lcscFacts(row), cost = f.price ? lcscHow.at({ unit: f.price }, qty) : null;
      const why = [[true, "the same part as " + mpn], [f.stock !== null && f.stock >= qty, f.stock >= qty ? `${f.stock.toLocaleString("en-US")} at JLCPCB` : `only ${f.stock} at JLCPCB`]];
      let score = 1000 + (f.stock >= qty ? 30 : 0), bad = false;
      if (nd.mount && f.mount && f.mount !== nd.mount) { score -= 500; bad = true; why.push([false, `${f.pkg || (f.mount === "smd" ? "surface-mount" : "through-hole")}, the board has ${nd.pkg || (nd.mount === "smd" ? "a surface-mount footprint" : "a through-hole footprint")}`]); }
      else if (nd.pkg && f.pkg) { if (pkgMatch(nd.pkg, f.pkg)) { score += 20; why.push([true, `${f.pkg}, as on the board`]); } else { score -= 25; why.push([false, `${f.pkg}, the board has ${nd.pkg}`]); } }
      if (f.basic) { score += 5; why.push([true, "JLCPCB basic part (no loading fee)"]); }
      return { prod: row, f, same: true, score, price: f.price ? { cur: "USD", unit: f.price } : null, cost, why, bad };
    }).sort((a, b) => (a.bad - b.bad) || b.score - a.score);
    const q2 = q && !q.skip ? Object.assign({}, q, { need: Object.assign({}, q.need, { same: mpn || "" }) }) : null;
    const rest = q2 ? rank((rows || []).filter(r => !(mpn && norm(r.mfr) === norm(mpn))), q2, qty, lcscHow) : [];
    // a line with its own number that JLCPCB does not stock: these are another maker's parts of the same value
    rest.forEach(c => { if (mpn && norm(c.f.mpn) === norm(mpn)) c.same = true; else if (mpn) c.why.unshift([false, `not ${mpn}: the same value, another maker`]); });
    return same.concat(rest);
  }
  /** Search JLCPCB's stock for a line: { cands, kw } (cands best first, up to 5) or { none, kw } or { err }. */
  async function lcscSearch(q, qty, mpn, opts) {
    const get = (opts && opts.fetch) || (root.fetch && root.fetch.bind(root));
    const list = lcscQueries(q, mpn);
    if (!list.length) return { skip: q && q.skip };
    let lastErr = "", kw = "", fails = 0;
    const all = [], seen = new Set(), kws = [];
    for (const s of list) {
      kw = s.kw;
      const u = JLC + "/" + s.path + "?" + Object.entries(s.params).map(([k, v]) => k + "=" + encodeURIComponent(v)).join("&");
      let rows = null;
      // jlcsearch answers "Database temporarily busy" (503) now and then: up to 3 more tries, waiting longer each time
      const wait = (opts && opts.wait) || (ms => new Promise(res => setTimeout(res, ms)));
      for (let t = 0; t < 4 && !rows; t++) {
        if (t) await wait(800 * 2 ** (t - 1));
        try {
          const r = await get(u), j = await r.json().catch(() => ({}));
          // a search jlcsearch refuses as too vague ("Invalid search": "2.5H", "10 W") finds nothing; the next one is tried
          if (j.error_code === "invalid_search" || /invalid search/i.test(String(j.error || ""))) { rows = []; break; }
          if (!r.ok || j.error) { lastErr = (j.error && (j.error.message || j.error)) || `jlcsearch answered ${r.status}`; if (r.status >= 400 && r.status < 500 && r.status !== 429) break; continue; }
          rows = j.components || j.resistors || j.capacitors || [];
        } catch (e) { lastErr = e.message || String(e); }
      }
      if (!rows) { fails++; continue; }
      if (!(mpn && s.params.q === mpn)) kws.push(s.kw);
      rows.forEach(row => { const k = String(row.lcsc); if (!seen.has(k)) { seen.add(k); all.push(row); } });
    }
    // every search failed: say why; else rank what they found together
    if (fails === list.length) return { err: String(lastErr || "no answer"), kw };
    kw = [...new Set(kws)].join(" · ") || kw;
    const cands = rankLcsc(all, q && !q.skip ? q : null, qty, mpn, q && !q.skip ? q.need : null);
    return cands.length ? { cands: cands.slice(0, 5), kw } : { none: true, kw };
  }

  // ---- Mouser, searched by the line's own words (with the user's key): its parts read from their
  // description and category ("Metal Film Resistors - Through Hole 1/4W 47K OHM 1%") ----
  /** Mouser's keywords for a line: its value, rating and kind */
  function mouserKeywords(q) {
    if (!q || q.skip) return "";
    const n = q.need || {}, tht = n.mount !== "smd", sz = n.size ? " " + n.size : "";
    // the rating bought, as in DigiKey's words: the standard step at or over the need, at least 1/4 W through-hole
    // (the need itself is twice the simulated heat: "1/1562546W" finds nothing)
    const wr = RES_W.find(x => x >= (n.w || 0) - 1e-9) || RES_W[RES_W.length - 1], w = tht ? " " + wattText(Math.max(wr, 0.25)).replace("1/1W", "1W") : "";
    if (q.kind === "resistor") return `${ohmsWord(n.r)} ohm${w} ${tht ? "through hole" : "SMD" + sz} resistor`;
    if (q.kind === "electrolytic") return `${capWord(n.c)}${n.v ? " " + trim0(n.v) + "V" : ""} aluminum electrolytic ${tht ? "radial" : "SMD"}`;
    if (q.kind === "film") return `${capWord(n.c)}${n.v ? " " + trim0(n.v) + "V" : ""} film capacitor`;
    if (q.kind === "ceramic") return `${capWord(n.c)}${n.v ? " " + trim0(n.v) + "V" : ""} ceramic capacitor${tht ? " leaded" : sz || " SMD"}`;
    if (q.kind === "pot") return `${ohmsWord(n.r)} ohm ${n.taper === "log" ? "audio taper" : "linear"} rotary potentiometer`;
    // a part by its number: DigiKey's words, with the maker's name ("Hammond 1608": "1608" alone finds every
    // 1608-size part) and the number as its maker writes it ("3296W-1-104", "TC33X-2-202E")
    return q.keywords || (n.maker && n.model ? `${n.maker} ${n.model}` : n.model || "");
  }
  const MULT = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, "": 1 };
  function mouserFacts(p) {
    if (!p || !p.MouserPartNumber) return null;
    const d = String(p.Description || ""), cat = String(p.Category || ""), t = cat + " " + d;
    const ohm = /(\d+(?:\.\d+)?)\s*([kKM]|m(?=ohm|Ω))?\s*(?:ohms?\b|Ω)/i.exec(d), ohm2 = !ohm && /\b(\d+(?:\.\d+)?)([kKM]?)\s*(?:OHM|Ohm)/.exec(d);
    const o = ohm || ohm2, r = o ? +o[1] * (MULT[o[2] || ""] || 1) : null;
    const wm = /(\d+\/\d+|\d+(?:\.\d+)?)\s*(m?)W(?:atts?)?\b/i.exec(d), w = wm ? (wm[1].includes("/") ? +wm[1].split("/")[0] / +wm[1].split("/")[1] : +wm[1]) * (wm[2] ? 1e-3 : 1) : null;
    const cm = /(\d+(?:\.\d+)?)\s*([pnuµ])F\b/i.exec(d), c = cm ? +cm[1] * MULT[cm[2].toLowerCase() === "µ" ? "µ" : cm[2].toLowerCase()] : null;
    const vm = /(\d+(?:\.\d+)?)\s*(k?)(?:V(?:olts?|DC|dc)?|volts?)\b/.exec(d.replace(/\d+(?:\.\d+)?\s*k?V\s*AC\b/g, "")), v = vm ? +vm[1] * (vm[2] ? 1e3 : 1) : null;
    const vac = !vm && /\d\s*k?V\s*AC\b|VAC\b/.test(d);
    const tm = /±?\s*(\d+(?:\.\d+)?)\s*%/.exec(d);
    const mount = /Through Hole|Radial|Axial|Leaded|Panel Mount|PC Pin|Ceramic Disc/i.test(t) ? "tht" : /SMD|SMT|Surface Mount|Chip/i.test(t) ? "smd" : "";
    const size = (/\b(0201|0402|0603|0805|1206|1210|1812|2010|2512)\b/.exec(d) || [])[1] || "";
    const st = p.AvailabilityInStock !== undefined && p.AvailabilityInStock !== null ? +p.AvailabilityInStock || 0 : /(\d[\d,.]*)\s+In Stock/i.test(p.Availability || "") ? +RegExp.$1.replace(/[,.]/g, "") : null;
    const life = String(p.LifecycleStatus || "");
    return {
      mpn: String(p.ManufacturerPartNumber || ""), maker: String(p.Manufacturer || ""), mouser: p.MouserPartNumber,
      r, c, w, v, vac, tol: tm ? +tm[1] : null, pitch: /(\d+(?:\.\d+)?)\s*(?:mm\s*)?LS\b/i.test(d) ? +/(\d+(?:\.\d+)?)\s*(?:mm\s*)?LS\b/i.exec(d)[1] : 0, taper: /\bRev(?:erse|\.)?\s*(?:Audio|Log)/i.test(d) ? "Reverse Logarithmic" : /\bAudio|Log/i.test(d) ? "Logarithmic" : /\bLinear\b/i.test(d) ? "Linear" : "", temp: d,
      mount, size, pkg: "", status: /obsolete|end of life|eol/i.test(life) ? "Obsolete" : /not recommended/i.test(life) ? "Not For New Designs" : null,
      stock: st, desc: d, category: cat || d, url: p.ProductDetailUrl || ""
    };
  }
  const mouserHow = {
    facts: mouserFacts,
    cats: { resistor: /Resistors/i, electrolytic: /Alumin(?:i)?um Electrolytic|Alumin(?:i)?um Organic Polymer/i, film: /Film Capacitors/i, ceramic: /Ceramic (?:Disc )?Capacitors|MLCC/i, pot: /Potentiometers/i },
    not: { resistor: /Fuse|Thermistor|Varistor|Inductor|Current Sense/i, film: /Safety|\b[XY][12]\b/i, ceramic: /Safety|\b[XY][12]\b/i },
    price: p => { const rec = root.MouserSearch ? root.MouserSearch.rec(p, 1) : null; return rec && rec.breaks.length ? { cur: rec.cur, breaks: rec.breaks, moq: rec.min, mouser: true } : null; }
  };
  /** Mouser's parts for a line -> candidates, best first (as rank), each with its Mouser record */
  function rankMouser(parts, q, qty, mpn) {
    const q2 = q && !q.skip ? Object.assign({}, q, { need: Object.assign({}, q.need, { same: mpn || "" }) }) : null;
    return rank(parts, q2, qty, mouserHow).map(c => Object.assign(c, { rec: root.MouserSearch ? root.MouserSearch.rec(c.prod, qty) : null }));
  }

  root.BomFind = { PREFER, setPrefer, prefer: () => prefer, rescore, lcscLink, mpnWatts, query, rank, facts, num, mountOf, ohmsText, capText, wattText, mouserKeywords, mouserFacts, rankMouser, lcscQueries, lcscFacts, rankLcsc, lcscSearch, JLC };
})(typeof window !== "undefined" ? window : globalThis);
