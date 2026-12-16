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

  root.BomFind = { query, rank, facts, num, mountOf, ohmsText, capText, wattText };
})(typeof window !== "undefined" ? window : globalThis);
