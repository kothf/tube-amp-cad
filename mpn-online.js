/* Parts search: a part number looked up in DigiKey's product database, from the page itself
   (DigiKey's API answers browser pages). It needs the user's own free API credentials
   (developer.digikey.com: an app with Product Information, its Client ID and Client Secret),
   kept in this browser's storage only. What DigiKey says (package, size, height, lead spacing,
   ratings) goes through PartNo.fromSpecs into the part's saved record (params.part), with its
   price breaks and DigiKey's own number for the BOM's prices and order files, so the circuit file keeps it and nothing is looked up again until the number changes. */
(function (root) {
  "use strict";
  // DigiKey's short description ("CAP FILM 0.1UF 5% 400VDC RADIAL"); some products carry a garbled one
  // ("100NF4 5%V"): then its detailed description ("0.1 µF Film Capacitor 200V 400V Polyester, …")
  const dkDesc = d => (d ? (/^[A-Z]{2,}\b/.test(d.ProductDescription || "") ? d.ProductDescription : d.DetailedDescription || d.ProductDescription || "") : "");
  const KEY = "tubecad_digikey", API = "https://api.digikey.com";
  let token = null;            // { value, until }
  const store = { get() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } },
    set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} } };
  // the currency DigiKey quotes prices in, and the DigiKey site that sells in it
  const CURRENCIES = { USD: "US", EUR: "DE", GBP: "UK", CAD: "CA", AUD: "AU", CHF: "CH", SEK: "SE", PLN: "PL", JPY: "JP", CNY: "CN" };
  const config = () => { const c = store.get(); return { clientId: c.clientId || "", clientSecret: c.clientSecret || "", currency: CURRENCIES[c.currency] ? c.currency : "USD" }; };
  const ready = () => { const c = config(); return !!(c.clientId && c.clientSecret); };
  function setConfig(clientId, clientSecret, currency) {
    store.set({ clientId: String(clientId || "").trim(), clientSecret: String(clientSecret || "").trim(), currency: CURRENCIES[currency] ? currency : config().currency }); token = null;
  }

  async function getToken(f) {
    if (token && token.until > Date.now() + 30e3) return token.value;
    const c = config();
    if (!c.clientId || !c.clientSecret) throw new Error("No DigiKey API key yet: BOM ▸ options ▾ ▸ DigiKey key and currency… sets it");
    const r = await f(API + "/v1/oauth2/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, grant_type: "client_credentials" }).toString() });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 400 ? "DigiKey refused the key: check the Client ID and Secret" : `DigiKey sign-in failed (${r.status})`);
    const j = await r.json();
    token = { value: j.access_token, until: Date.now() + (+j.expires_in || 600) * 1000 };
    return token.value;
  }
  async function call(f, path, opts) {
    const t = await getToken(f), c = config();
    const r = await f(API + path, { ...(opts || {}), headers: { Authorization: "Bearer " + t, "X-DIGIKEY-Client-Id": c.clientId, "X-DIGIKEY-Locale-Site": CURRENCIES[c.currency], "X-DIGIKEY-Locale-Language": "en", "X-DIGIKEY-Locale-Currency": c.currency, Accept: "application/json", ...((opts && opts.headers) || {}) } });
    if (r.status === 404) return null;
    if (r.status === 429) throw new Error("DigiKey's daily limit is reached: try again tomorrow");
    if (!r.ok) throw new Error(`DigiKey answered ${r.status}`);
    return r.json();
  }
  // the product: its details by the number, else the keyword search's exact match
  async function product(partno, f) {
    f = f || root.fetch.bind(root);
    const no = root.PartNo.norm(partno), q = String(partno).trim();
    const d = await call(f, `/products/v4/search/${encodeURIComponent(q)}/productdetails`);
    if (d && d.Product) return d.Product;
    const s = await call(f, "/products/v4/search/keyword", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ Keywords: q, Limit: 10, Offset: 0 }) });
    const list = s ? [...(s.ExactMatches || []), ...(s.Products || [])] : [];
    return list.find(p => root.PartNo.norm(p.ManufacturerProductNumber) === no) || list.find(p => root.PartNo.norm(p.ManufacturerProductNumber).startsWith(no)) || null;
  }
  /** DigiKey's product -> the specs PartNo.fromSpecs reads */
  function specsOf(p) {
    const par = {};
    (p.Parameters || []).forEach(x => { if (x && x.ParameterText) par[x.ParameterText] = x.ValueText; });
    const pick = re => { const k = Object.keys(par).find(n => re.test(n)); return k ? par[k] : ""; };
    return { source: "DigiKey", maker: (p.Manufacturer && p.Manufacturer.Name) || "", series: p.Series && p.Series.Name && p.Series.Name !== "-" ? p.Series.Name : "", mpn: p.ManufacturerProductNumber || "",
      pkg: pick(/^Package \/ Case$/i), device: pick(/^Supplier Device Package$/i), size: pick(/^Size \/ Dimension$/i), height: pick(/^Height/i), lead: pick(/^Lead Spacing$/i),
      mount: pick(/^Mounting Type$/i), power: pick(/^Power \(Watts\)$|^Power$/i), pmax: pick(/^Power - Max$|^Power Dissipation \(Max\)$|^Power - Rated$/i), rth: pick(/^Thermal Resistance/i), voltage: pick(/^Voltage - Rated$|^Voltage Rating - DC$|^Voltage - Rated DC/i) || pick(/^Voltage Rating(?! - AC)/i), capacitance: pick(/^Capacitance$/i), temp: pick(/^Operating Temperature$/i), life: pick(/^Lifetime @ Temp/i),
      // the maker's datasheet (DigiKey sometimes writes it without the scheme: //www.ti.com/…)
      datasheet: /^(https?:)?\/\//i.test(p.DatasheetUrl || "") ? String(p.DatasheetUrl).replace(/^\/\//, "https://") : "" };
  }
  /** DigiKey's prices for the product: the packaging sold in the smallest amounts (cut tape, bulk,
      tube; not full reels, nor Digi-Reel with its reeling fee), its price breaks [[qty, unit price]],
      the least one can buy, DigiKey's own number for it (what its cart and BOM upload take) and
      the stock. null when DigiKey gives no price (a part not sold any more). */
  // DigiKey leaves the stock out for some parts: null (not given), not none
  const stockOf = q => (q === undefined || q === null ? null : +q || 0);
  function pricingOf(p, currency) {
    const brk = list => (list || []).map(b => [+b.BreakQuantity, +b.UnitPrice]).filter(([q, u]) => q > 0 && u > 0).sort((a, b) => a[0] - b[0]);
    const vars = (p.ProductVariations || []).map(v => ({ v, breaks: brk(v.StandardPricing), pack: (v.PackageType && v.PackageType.Name) || "" })).filter(x => x.breaks.length);
    const rank = x => (/digi-reel/i.test(x.pack) ? 1 : 0);
    vars.sort((a, b) => a.breaks[0][0] - b.breaks[0][0] || rank(a) - rank(b) || a.breaks[0][1] - b.breaks[0][1]);
    const best = vars[0], at = new Date().toISOString().slice(0, 10), cur = currency || config().currency;
    if (best) {
      const v = best.v;
      return { cur, breaks: best.breaks, moq: Math.max(+v.MinimumOrderQuantity || 0, best.breaks[0][0]), dk: v.DigiKeyProductNumber || "", pack: best.pack,
        stock: stockOf(v.QuantityAvailableforPackageType ?? p.QuantityAvailable), at };
    }
    if (+p.UnitPrice > 0) return { cur, breaks: [[1, +p.UnitPrice]], moq: 1, dk: "", pack: "", stock: stockOf(p.QuantityAvailable), at };
    return null;
  }
  /** Look up part c (a schematic component, or several sharing a number): its params.part becomes
      what DigiKey says. Returns the PartNo result; throws with a message for the user. */
  async function lookUp(comps, f) {
    comps = [].concat(comps);
    const c = comps[0], no = root.PartNo.norm(c.params.partno);
    if (!no) throw new Error("Type the part number first");
    const p = await product(c.params.partno, f);
    if (!p) throw new Error(`DigiKey doesn't list ${c.params.partno}`);
    return apply(comps, p);
  }
  /** DigiKey's keyword search: up to 50 products for the words (Find part numbers in the BOM, bom-find.js) */
  async function search(keywords, f, opts) {
    f = f || root.fetch.bind(root); opts = opts || {};
    const body = { Keywords: String(keywords), Limit: Math.min(50, opts.limit || 50), Offset: 0 };
    // in stock only (DigiKey's own filter): the parts one can order now
    if (opts.inStock) body.FilterOptionsRequest = { SearchOptions: ["InStock"] };
    const s = await call(f, "/products/v4/search/keyword", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!s) return [];
    const seen = new Set();
    return [...(s.ExactMatches || []), ...(s.Products || [])].filter(p => p && !seen.has(p.ManufacturerProductNumber) && seen.add(p.ManufacturerProductNumber));
  }
  /** Product p (from Look up or a search) becomes the record of parts comps: their number, package, size, price, stock and lifecycle */
  function apply(comps, p, setNo) {
    comps = [].concat(comps);
    const c = comps[0];
    if (setNo && p.ManufacturerProductNumber) comps.forEach(k => { k.params.partno = p.ManufacturerProductNumber; });
    const no = root.PartNo.norm(c.params.partno);
    const specs = specsOf(p), r = root.PartNo.fromSpecs(specs, c.type, c.params);
    const rec = root.PartNo.record(no, r, { source: "DigiKey", url: p.ProductUrl || "", specs });
    if (!r.known) rec.text = r.text;
    // its price, and DigiKey's short description (for the order file)
    const price = pricingOf(p);
    if (price) rec.price = price;
    const d = dkDesc(p.Description);
    if (d) rec.desc = String(d);
    // its lifecycle (Active, Not For New Designs, Obsolete…) for the BOM's status
    const st = p.ProductStatus && (p.ProductStatus.Status || p.ProductStatus);
    if (st && typeof st === "string") rec.status = st;
    comps.forEach(k => { k.params.part = JSON.parse(JSON.stringify(rec)); });
    // an electrolytic: its rated temperature and life go into its fields, for the board's thermal map
    if (c.type === "electrolytic") { const cr = root.PartNo.capRating(specs); comps.forEach(k => { if (cr.temp) k.params.temp = cr.temp; if (cr.life) k.params.life = cr.life; }); }
    // a SPICE or library part (a semiconductor added by its number): the maker's junction data for the
    // board's thermal map, unless its fields were typed in by hand
    if (c.type === "spice" || c.type === "part") {
      const k0 = c.params, fp = (k0.part && (k0.part.fp || k0.part.pkg)) || (k0.fp && k0.fp.name) || "", j = root.PartNo.thermal(specs, fp), typ = root.PartNo.typicalThermal(fp);
      const own = k0.rjc !== undefined && !/^(DigiKey|typical)/.test(k0.tsrc || "");
      if (j && !own) comps.forEach(k => { k.params.ptot = j.ptot || (typ && typ.ptot) || k.params.ptot; k.params.rjc = j.rjc || (typ && typ.rjc) || k.params.rjc; k.params.tjmax = j.tjmax; k.params.tsrc = "DigiKey"; });
    }
    return r;
  }
  root.PartSearch = { ready, config, setConfig, lookUp, search, apply, product, specsOf, pricingOf, desc: dkDesc, CURRENCIES, KEY };

  // ---- Mouser: its Search API (api.mouser.com, answers a page on any site) with the user's own free
  // key (mouser.com → My Mouser → APIs). Used for the Mouser number of the part a line names: its
  // stock and price at the quantity bought. Mouser allows 30 searches a minute: one each 2.1 s. ----
  const MKEY = "tubecad_mouser", MAPI = "https://api.mouser.com/api/v1";
  let mLast = 0;
  const mKey = () => { try { return localStorage.getItem(MKEY) || ""; } catch (e) { return ""; } };
  // "$0.10", "0,10 €", "1.234,50 kr": the number in it
  function money(t) {
    let x = String(t || "").replace(/[^\d.,]/g, "");
    if (x.includes(",") && x.includes(".")) x = x.lastIndexOf(",") > x.lastIndexOf(".") ? x.replace(/\./g, "").replace(",", ".") : x.replace(/,/g, "");
    else if (x.includes(",")) x = /,\d{3}$/.test(x) && !/^0,/.test(x) ? x.replace(/,/g, "") : x.replace(",", ".");
    return +x || 0;
  }
  /** One Mouser part -> what the BOM keeps: { no, mpn, maker, stock, unit (at qty), cur, min, mult, breaks, url, desc, status, at } */
  function mouserRec(p, qty) {
    const breaks = (p.PriceBreaks || []).map(b => [+b.Quantity, money(b.Price), b.Currency]).filter(b => b[0] > 0 && b[1] > 0).sort((a, b) => a[0] - b[0]);
    const min = Math.max(+p.Min || 1, breaks.length ? breaks[0][0] : 1), buy = Math.max(qty || 1, min);
    const br = breaks.filter(b => b[0] <= buy).pop() || breaks[0];
    const st = p.AvailabilityInStock !== undefined && p.AvailabilityInStock !== null ? +p.AvailabilityInStock || 0 : /(\d[\d,.]*)\s+In Stock/i.test(p.Availability || "") ? +RegExp.$1.replace(/[,.]/g, "") : null;
    return { no: p.MouserPartNumber, mpn: p.ManufacturerPartNumber || "", maker: p.Manufacturer || "", stock: st, unit: br ? br[1] : 0, cur: (br && br[2]) || "USD", min, mult: +p.Mult || 1,
      breaks: breaks.map(b => [b[0], b[1]]), url: p.ProductDetailUrl || "", desc: p.Description || "", status: p.LifecycleStatus || "", at: new Date().toISOString().slice(0, 10) };
  }
  const nrm = s => String(s || "").toUpperCase().replace(/[\s\-./_,()]+/g, "");
  const MouserSearch = {
    KEY: MKEY,
    key: mKey,
    ready: () => !!mKey(),
    setKey(k) { try { if (k) localStorage.setItem(MKEY, String(k).trim()); else localStorage.removeItem(MKEY); } catch (e) {} },
    money, rec: mouserRec,
    /** Mouser's parts for a maker's number (exact), [] when none; throws with a message for the user */
    async byNumber(mpn, opts) {
      opts = opts || {};
      const f = opts.fetch || root.fetch.bind(root), key = opts.key || mKey();
      if (!key) throw new Error("No Mouser key: BOM ▸ options ▾ ▸ Mouser key… sets it");
      const wait = opts.wait !== undefined ? opts.wait : 2100, now = Date.now();
      if (wait && now - mLast < wait) await new Promise(r => setTimeout(r, wait - (now - mLast)));
      mLast = Date.now();
      const r = await f(`${MAPI}/search/partnumber?apiKey=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ SearchByPartRequest: { mouserPartNumber: String(mpn), partSearchOptions: "Exact" } }) });
      const j = await r.json().catch(() => ({}));
      const err = (j.Errors || [])[0];
      if (err) throw new Error(/key|identifier/i.test(err.PropertyName + err.Message) ? "Mouser refused the key: check it in BOM ▸ options ▾ ▸ Mouser key…" : /limit|exceed/i.test(err.Message) ? "Mouser's search limit is reached (30 a minute, 1,000 a day)" : `Mouser: ${err.Message}`);
      if (!r.ok) throw new Error(`Mouser answered ${r.status}`);
      return (j.SearchResults && j.SearchResults.Parts) || [];
    },
    /** Mouser's parts for keywords (a line's value, rating and kind: "47k ohm 2W through hole resistor"),
        in stock first; throws with a message for the user */
    async byKeyword(keyword, opts) {
      opts = opts || {};
      const f = opts.fetch || root.fetch.bind(root), key = opts.key || mKey();
      if (!key) throw new Error("No Mouser key: BOM ▸ options ▾ ▸ Mouser key… sets it");
      const wait = opts.wait !== undefined ? opts.wait : 2100, now = Date.now();
      if (wait && now - mLast < wait) await new Promise(r => setTimeout(r, wait - (now - mLast)));
      mLast = Date.now();
      const r = await f(`${MAPI}/search/keyword?apiKey=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ SearchByKeywordRequest: { keyword, records: 50, startingRecord: 0, searchOptions: "InStock", searchWithYourSignUpLanguage: "false" } }) });
      const j = await r.json().catch(() => ({}));
      const err = (j.Errors || [])[0];
      if (err) throw new Error(/key|identifier/i.test(err.PropertyName + err.Message) ? "Mouser refused the key: check it in BOM ▸ options ▾ ▸ Mouser key…" : /limit|exceed/i.test(err.Message) ? "Mouser's search limit is reached (30 a minute, 1,000 a day)" : `Mouser: ${err.Message}`);
      if (!r.ok) throw new Error(`Mouser answered ${r.status}`);
      return ((j.SearchResults && j.SearchResults.Parts) || []).filter(p => p && p.MouserPartNumber && !/^N\/?A$/i.test(p.MouserPartNumber));
    },
    /** the best Mouser part that is exactly mpn: in stock for qty first, then the lower price at qty */
    pick(parts, mpn, qty) {
      const n = nrm(mpn);
      const ok = (parts || []).filter(p => p && p.MouserPartNumber && !/^N\/?A$/i.test(p.MouserPartNumber) && nrm(p.ManufacturerPartNumber) === n).map(p => mouserRec(p, qty));
      ok.sort((a, b) => ((b.stock || 0) >= qty) - ((a.stock || 0) >= qty) || (a.unit || 1e9) * Math.max(qty, a.min) - (b.unit || 1e9) * Math.max(qty, b.min));
      return ok[0] || null;
    }
  };
  root.MouserSearch = MouserSearch;
})(typeof window !== "undefined" ? window : globalThis);
