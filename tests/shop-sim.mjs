// Simulated DigiKey and Mouser search answers, for testing the BOM's Find part numbers without keys.
//
// The answers follow the shops' own published formats:
//  - DigiKey Product Information v4 (ProductSearch Api swagger, developer.digikey.com/node/2357/oas-download):
//    KeywordResponse { Products, ProductsCount, ExactMatches, FilterOptions, … }, Product { Description
//    { ProductDescription, DetailedDescription }, Manufacturer { Id, Name }, ManufacturerProductNumber,
//    UnitPrice, ProductUrl, DatasheetUrl, QuantityAvailable, ProductStatus { Id, Status }, Parameters
//    [{ ParameterId, ParameterText, ParameterType, ValueId, ValueText }], Category { …, ChildCategories },
//    ProductVariations [{ DigiKeyProductNumber, PackageType { Id, Name }, StandardPricing [{ BreakQuantity,
//    UnitPrice, TotalPrice }], MinimumOrderQuantity, QuantityAvailableforPackageType, MarketPlace, … }] }.
//    ProductDetails answers { Product }. Parameter names and values as in the saved real replies
//    (tests/fixtures/digikey).
//  - Mouser Search API v1 (swagger at api.mouser.com/api/docs/v1): SearchResponseRoot { Errors,
//    SearchResults { NumberOfResult, Parts [MouserPart { MouserPartNumber, ManufacturerPartNumber,
//    Manufacturer, Category, Description, Availability, AvailabilityInStock, Min, Mult, PriceBreaks
//    [{ Quantity, Price "$0.10", Currency }], ProductAttributes [{ AttributeName, AttributeValue }],
//    LifecycleStatus, ProductDetailUrl, ROHSStatus, … }] } }.
//
// The parts are made up (makers' real series, made-up stock and prices) and the same words always give
// the same answer. Each answer also holds what real searches return beside the right part: other values,
// lower ratings, surface-mount look-alikes, trimmers and digital pots, safety capacitors, parts sold
// only by the reel, parts out of stock and parts no longer made. node tests/shop-sim.mjs "<keywords>"
// prints both answers.

const SI = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, "": 1 };
const t3 = x => String(+(+x).toPrecision(3));
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ohmsDk = r => (r >= 1e6 ? t3(r / 1e6) + "M" : r >= 1e3 ? t3(r / 1e3) + "K" : t3(r));
const ohmsUnit = r => (r >= 1e6 ? t3(r / 1e6) + " MOhms" : r >= 1e3 ? t3(r / 1e3) + " kOhms" : t3(r) + " Ohms");
const ohmsMo = r => (r >= 1e6 ? t3(r / 1e6) + "M" : r >= 1e3 ? t3(r / 1e3) + "K" : t3(r));
const capUnit = c => (c < 1e-9 ? t3(c * 1e12) + " pF" : c < 1e-6 ? t3(c * 1e6) + " µF" : t3(c * 1e6) + " µF");
const capDk = c => (c < 1e-9 ? t3(c * 1e12) + "PF" : t3(c * 1e6) + "UF");
const capMo = c => (c < 1e-9 ? t3(c * 1e12) + "pF" : c < 1e-6 ? t3(c * 1e9) + "nF" : t3(c * 1e6) + "uF");
const wFrac = w => (w >= 1 ? t3(w) + "W" : `1/${Math.round(1 / w)}W`);
// the E24 neighbours of a value (what a search for 100K also finds: 102K, 10K, 1M)
const E24 = [1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1, 10];
const nextE24 = x => { const d = 10 ** Math.floor(Math.log10(x) + 1e-9), m = x / d, i = E24.findIndex(e => e > m + 1e-6); return +(E24[i] * d).toPrecision(3); };

/** what the words ask for: { kind, r, c, v, w, mount, size, taper, model, maker } */
export function parseNeed(words) {
  const s = String(words || "").trim(), u = s.toUpperCase();
  const num = (re, mul) => { const m = re.exec(s); return m ? +m[1] * (SI[m[2]] !== undefined ? SI[m[2]] : SI[m[2].toLowerCase()] || 1) * (mul || 1) : 0; };
  const size = (/\b(0201|0402|0603|0805|1206|1210|1812|2010|2512)\b/.exec(s) || [])[1] || "";
  const smd = !!size || /\bSMD\b|SURFACE/i.test(s);
  const watt = (() => { const m = /(\d+)\/(\d+)\s*W\b/i.exec(s) || /\b(\d+(?:\.\d+)?)\s*W\b/i.exec(s); return m ? (m[2] && /\//.test(m[0]) ? +m[1] / +m[2] : +m[1]) : 0; })();
  const volt = num(/\b(\d+(?:\.\d+)?)\s*()V\b/i);
  if (/^RES\b|\bohm\b.*resistor/i.test(s)) {
    const r = num(/(\d+(?:\.\d+)?)\s*([kKM]?)\s*OHM/i);
    return { kind: "resistor", r, w: watt || (smd ? 0.125 : 0.25), mount: smd ? "smd" : "tht", size };
  }
  if (/POTENTIOMETER/i.test(s)) {
    const r = num(/(\d+(?:\.\d+)?)\s*([kKM]?)\s*(?:OHM|\s(?:LOG|LIN|AUDIO))/i) || num(/POTENTIOMETER\s+(\d+(?:\.\d+)?)([kKM]?)/i);
    return { kind: "pot", r, taper: /LOG|AUDIO/i.test(s) ? "log" : "lin" };
  }
  if (/^CAP |capacitor|electrolytic/i.test(s)) {
    const c = num(/(\d+(?:\.\d+)?)\s*([pnuµ])F/i);
    const kind = /ALUM|electrolytic/i.test(s) ? "electrolytic" : /CER|ceramic/i.test(s) ? "ceramic" : "film";
    return { kind, c, v: volt, mount: smd ? "smd" : "tht", size };
  }
  const h = /^(Hammond|Antek|Amass|Bourns|Omron|Neutrik|Schaffner|Triad|Edcor)\s+(\S+)/i.exec(s);
  if (h) return { kind: "part", model: h[2].toUpperCase(), maker: h[1] };
  return { kind: "part", model: u.replace(/\s+/g, "") };
}

// ---- the made-up catalogue: the right parts and what a real search finds beside them ----
const RES_SERIES = [
  { maker: "YAGEO", w: 0.25, mpn: r => `MFR-25FRF52-${ohmsDk(r)}`, comp: "Metal Film", tol: 1, size: '0.094" Dia x 0.248" L (2.40mm x 6.30mm)', p: 0.10 },
  { maker: "Vishay Beyschlag/Draloric/BC Components", w: 0.4, mpn: r => `MBB02070C${String(Math.round(r)).padStart(4, "0").slice(0, 3)}${Math.floor(Math.log10(r)) - 2 >= 0 ? Math.floor(Math.log10(r)) - 2 : 0}FCT00`, comp: "Metal Film", tol: 1, size: '0.098" Dia x 0.248" L (2.50mm x 6.30mm)', p: 0.12 },
  { maker: "Stackpole Electronics Inc", w: 0.25, mpn: r => `CF14JT${ohmsDk(r)}0`, comp: "Carbon Film", tol: 5, size: '0.094" Dia x 0.248" L (2.40mm x 6.30mm)', p: 0.10 },
  { maker: "KOA Speer Electronics, Inc.", w: 0.5, mpn: r => `MF1/2DCT52R${ohmsDk(r)}1F`, comp: "Metal Film", tol: 1, size: '0.138" Dia x 0.354" L (3.50mm x 9.00mm)', p: 0.16 },
  { maker: "YAGEO", w: 0.5, mpn: r => `MFR-50FRF52-${ohmsDk(r)}`, comp: "Metal Film", tol: 1, size: '0.138" Dia x 0.354" L (3.50mm x 9.00mm)', p: 0.14 },
  { maker: "Vishay Beyschlag/Draloric/BC Components", w: 1, mpn: r => `PR01000101${ohmsDk(r).replace(".", "")}JR500`, comp: "Metal Film", tol: 5, size: '0.098" Dia x 0.256" L (2.50mm x 6.50mm)', p: 0.32 },
  { maker: "TE Connectivity Passive Product", w: 2, mpn: r => `ROX2SJ${ohmsDk(r)}`, comp: "Metal Oxide Film", tol: 5, size: '0.197" Dia x 0.472" L (5.00mm x 12.00mm)', p: 0.38 },
  { maker: "Vishay Beyschlag/Draloric/BC Components", w: 3, mpn: r => `PR03000203${ohmsDk(r).replace(".", "")}JAC00`, comp: "Metal Film", tol: 5, size: '0.217" Dia x 0.669" L (5.50mm x 17.00mm)', p: 0.58 },
  { maker: "Ohmite", w: 5, mpn: r => `45J${ohmsDk(r)}E`, comp: "Wirewound", tol: 5, size: '0.312" Dia x 0.875" L (7.92mm x 22.23mm)', p: 1.45 },
  { maker: "Ohmite", w: 10, mpn: r => `L10J${ohmsDk(r)}E`, comp: "Wirewound", tol: 5, size: '0.375" Dia x 1.781" L (9.53mm x 45.24mm)', p: 2.35 }
];
const SMD_RES = [
  { maker: "YAGEO", mpn: (r, sz) => `RC${sz}FR-07${ohmsDk(r)}L`, tol: 1, p: 0.10 },
  { maker: "Panasonic Electronic Components", mpn: (r, sz) => `ERJ-${{ "0402": "2", "0603": "3", "0805": "6", "1206": "8" }[sz] || "6"}ENF${ohmsDk(r).replace(".", "R")}V`, tol: 1, p: 0.10 },
  { maker: "Stackpole Electronics Inc", mpn: (r, sz) => `RMCF${sz}JT${ohmsDk(r)}`, tol: 5, p: 0.10 }
];
const SMD_W = { "0201": 0.05, "0402": 0.0625, "0603": 0.1, "0805": 0.125, "1206": 0.25, "1210": 0.5, "2010": 0.75, "2512": 1 };
const ALU_SERIES = [
  { maker: "Nichicon", ser: "UVR", mpn: (c, v) => `UVR${vCode(v)}${cCode(c)}MPD`, temp: "-40°C ~ 85°C", life: "2000 Hrs @ 85°C", p: 1 },
  { maker: "Nichicon", ser: "UCY", mpn: (c, v) => `UCY${vCode(v)}${cCode(c)}MHD`, temp: "-40°C ~ 105°C", life: "10000 Hrs @ 105°C", p: 1.5 },
  { maker: "Panasonic Electronic Components", ser: "ED", mpn: (c, v) => `EEU-ED${vCode(v)}${cCode(c)}`, temp: "-25°C ~ 105°C", life: "5000 Hrs @ 105°C", p: 1.3 },
  { maker: "Rubycon", ser: "BXC", mpn: (c, v) => `${t3(v)}BXC${t3(c * 1e6)}MEFC`, temp: "-40°C ~ 105°C", life: "10000 Hrs @ 105°C", p: 1.4 },
  { maker: "Chemi-Con", ser: "KMG", mpn: (c, v) => `EKMG${vCode(v, 3)}ELL${cCode(c)}M${c * 1e6 > 50 ? "L" : "J"}20S`, temp: "-40°C ~ 105°C", life: "2000 Hrs @ 105°C", p: 1.1 },
  { maker: "KEMET", ser: "ESK", mpn: (c, v) => `ESK${cCode(c)}M${vCode(v)}AH`, temp: "-40°C ~ 85°C", life: "2000 Hrs @ 85°C", p: 0.9 }
];
const vCode = (v, n) => { const m = { 6.3: "0J", 10: "1A", 16: "1C", 25: "1E", 35: "1V", 50: "1H", 63: "1J", 100: "2A", 160: "2C", 200: "2D", 250: "2E", 350: "2V", 400: "2G", 450: "2W", 500: "2H", 550: "2L" }[v] || "2H"; return n === 3 ? "5" + m : m; };
const cCode = c => { const p = c * 1e12, e = Math.floor(Math.log10(p)) - 1; return String(Math.round(p / 10 ** e)).padStart(2, "0") + e; };
const FILM_SERIES = [
  { maker: "KEMET", ser: "R82", diel: "Polyester, Metallized", mpn: (c, v, ls) => `R82${ls === 5 ? "D" : "E"}C${cCode(c)}${v >= 400 ? "Z" : "AA"}50K`, p: 0.35, max: 400 },
  { maker: "WIMA", ser: "MKS4", diel: "Polyester, Metallized", mpn: (c, v, ls) => `MKS4${v >= 630 ? "J" : v >= 400 ? "G" : "D"}0${cCode(c)}${ls > 10 ? "F" : "D"}00KSSD`, p: 0.55, max: 630 },
  { maker: "WIMA", ser: "MKP10", diel: "Polypropylene (PP), Metallized", mpn: (c, v) => `MKP1${v >= 630 ? "J" : "G"}0${cCode(c)}G00KSSD`, p: 1.2, max: 1000, big: true },
  { maker: "Vishay Beyschlag/Draloric/BC Components", ser: "MKT1820", diel: "Polyester, Metallized", mpn: (c, v) => `BFC2370${v >= 400 ? "G" : "E"}${cCode(c)}`, p: 0.42, max: 630 },
  { maker: "TDK Electronics Inc.", ser: "B32529", diel: "Polyester, Metallized", mpn: (c, v) => `B32529C${v >= 400 ? "6" : "0"}${cCode(c)}J`, p: 0.3, max: 400 }
];
const CER_THT = [
  { maker: "TDK Corporation", ser: "FG", diel: "C0G, NP0", mpn: (c, v) => `FG18C0G${v >= 500 ? "2J" : "1H"}${cCode(c)}JNT06`, p: 0.25, maxC: 10e-9 },
  { maker: "Vishay Beyschlag/Draloric/BC Components", ser: "K", diel: "X7R", mpn: c => `K${cCode(c)}K15X7RF5TL2`, p: 0.14, maxC: 1e-6 },
  { maker: "Murata Electronics", ser: "RDE", diel: "X7R", mpn: (c, v) => `RDER7${v >= 500 ? "2J" : "1H"}${cCode(c)}K2K1H03B`, p: 0.3, maxC: 4.7e-6 },
  { maker: "Vishay Beyschlag/Draloric/BC Components", ser: "561R", diel: "SL", mpn: c => `561R10TCCQ${cCode(c).slice(0, 2)}`, p: 0.4, maxC: 1e-9, v: 1000 },
  { maker: "KEMET", ser: "Goldmax", diel: "Y5V (F)", mpn: c => `C320C${cCode(c)}Z5U5TA`, p: 0.12, maxC: 1e-6 }
];
const POT_SERIES = [
  { maker: "Alpha (Taiwan)", mpn: (r, t) => `RV16AF-41-15R1-${t === "log" ? "A" : "B"}${ohmsDk(r)}`, p: 1.6, size: "16mm" },
  { maker: "Bourns Inc.", mpn: (r, t) => `PDB181-K420K-${cCode(r * 1e-12).slice(0, 3)}${t === "log" ? "A" : "B"}`, p: 1.95, size: "17mm" },
  { maker: "TT Electronics/BI", mpn: (r, t) => `P160KN-0QD15${t === "log" ? "A" : "B"}${ohmsDk(r)}`, p: 2.25, size: "16mm" },
  { maker: "Alps Alpine", mpn: (r, t) => `RK27112A00${t === "log" ? "A" : "B"}${ohmsDk(r)}`, p: 14.5, size: "27mm" },
  { maker: "CTS Electrocomponents", mpn: (r, t) => `450T328${t === "log" ? "S" : "F"}${cCode(r * 1e-12).slice(0, 3)}A1`, p: 3.4, size: "24mm" }
];
// parts asked for by their number: real number families (the number + makers' suffixes)
const FAMILIES = [
  [/^1N400[1-7]$/, { cat: ["Discrete Semiconductor Products", "Diodes", "Rectifiers", "Single Diodes"], mcat: "Rectifiers", desc: m => `DIODE STANDARD ${{ 1: 50, 2: 100, 3: 200, 4: 400, 5: 600, 6: 800, 7: 1000 }[m.slice(-1)]}V 1A DO41`, makers: [["onsemi", "", "DO-41"], ["Diodes Incorporated", "-T", "DO-41"], ["Vishay General Semiconductor - Diodes Division", "-E3/54", "DO-204AL, DO-41"], ["SMC Diode Solutions", "W", "SOD-123F", "smd"]], p: 0.1 }],
  [/^1N4148$/, { cat: ["Discrete Semiconductor Products", "Diodes", "Rectifiers", "Single Diodes"], mcat: "Diodes - General Purpose, Power, Switching", desc: () => "DIODE STANDARD 100V 200MA DO35", makers: [["onsemi", "", "DO-35"], ["Vishay General Semiconductor - Diodes Division", "-TAP", "DO-35"], ["Diodes Incorporated", "W-7-F", "SOD-123", "smd"]], p: 0.1 }],
  [/^BC5[45][6-9]/, { cat: ["Discrete Semiconductor Products", "Transistors", "Bipolar (BJT)", "Single Bipolar Transistors"], mcat: "Bipolar Transistors - BJT", desc: m => `TRANS NPN 45V 0.1A TO92`, makers: [["onsemi", "BTA", "TO-92-3"], ["onsemi", "CTA", "TO-92-3"], ["Central Semiconductor Corp", "B", "TO-92-3"], ["Nexperia USA Inc.", "B,215", "TO-236AB", "smd", "BC847"]], p: 0.18 }],
  [/^2N(3904|3906|2222A?|5551|5401)$/, { cat: ["Discrete Semiconductor Products", "Transistors", "Bipolar (BJT)", "Single Bipolar Transistors"], mcat: "Bipolar Transistors - BJT", desc: () => "TRANS NPN 40V 0.2A TO92", makers: [["onsemi", "BU", "TO-92-3"], ["onsemi", "TFR", "TO-92-3"], ["Central Semiconductor Corp", "", "TO-92-3"]], p: 0.2 }],
  [/^IRF\d{3,4}N?$/, { cat: ["Discrete Semiconductor Products", "Transistors", "FETs, MOSFETs", "Single FETs, MOSFETs"], mcat: "MOSFETs", desc: () => "MOSFET N-CH 100V 33A TO220AB", makers: [["Infineon Technologies", "PBF", "TO-220AB"], ["Vishay Siliconix", "PBF", "TO-220AB"], ["Infineon Technologies", "STRLPBF", "D2PAK", "smd"]], p: 1.4 }],
  [/^(LM317|LM337|LM7\d{3}|L78\d+|LM78\d+)/, { cat: ["Integrated Circuits (ICs)", "Power Management (PMIC)", "Voltage Regulators - Linear, Low Drop Out (LDO) Regulators"], mcat: "Linear Voltage Regulators", desc: () => "IC REG LINEAR POS ADJ 1.5A TO220-3", makers: [["Texas Instruments", "", "TO-220-3"], ["STMicroelectronics", "", "TO-220-3"], ["onsemi", "G", "TO-220-3"], ["Texas Instruments", "DCYR", "SOT-223-4", "smd"]], p: 0.9 }],
  [/^(NE5532|TL07[124]|LM358|OPA2134|NE555)/, { cat: ["Integrated Circuits (ICs)", "Linear", "Amplifiers", "Instrumentation, OP Amps, Buffer Amps"], mcat: "Operational Amplifiers - Op Amps", desc: () => "IC OPAMP GP 2 CIRCUIT 8DIP", makers: [["Texas Instruments", "P", "8-DIP"], ["Texas Instruments", "DR", "8-SOIC", "smd"], ["STMicroelectronics", "N", "8-DIP"]], p: 0.6 }],
  [/^BD1(3[5-9]|40)$/, { cat: ["Discrete Semiconductor Products", "Transistors", "Bipolar (BJT)", "Single Bipolar Transistors"], mcat: "Bipolar Transistors - BJT", desc: m => `TRANS ${/BD1(36|38|40)/.test(m) ? "PNP" : "NPN"} 80V 1.5A TO126`, makers: [["STMicroelectronics", "", "TO-126"], ["onsemi", "G", "TO-225AA"], ["Central Semiconductor Corp", "-16", "TO-126"]], p: 0.45 }],
  [/^MJL\d{4}A?$/, { cat: ["Discrete Semiconductor Products", "Transistors", "Bipolar (BJT)", "Single Bipolar Transistors"], mcat: "Bipolar Transistors - BJT", desc: () => "TRANS 350V 15A TO264", makers: [["onsemi", "G", "TO-264-3"]], p: 4.2 }],
  [/^TC33X-?2-?\d{3}E?$/, { cat: ["Potentiometers, Variable Resistors", "Trimmer Potentiometers"], mcat: "Trimmer Resistors - SMD", desc: m => { const c = m.replace(/^TC33X-?\d-?|E$/g, ""); return `TRIM ${ohmsDk(+c.slice(0, 2) * 10 ** +c[2])} OHM 0.1W J LEAD TOP`; }, base: m => m.replace(/^TC33X-?2-?(\d{3})E?$/, "TC33X-2-$1E"), makers: [["Bourns Inc.", "", "SMD, J-Lead", "smd"], ["Bourns Inc.", "", "SMD, J-Lead", "smd", null, "TC33X-1-"]], p: 0.35 }],
  [/^3296W-?1-?\d{3}/, { cat: ["Potentiometers, Variable Resistors", "Trimmer Potentiometers"], mcat: "Trimmer Resistors - Through Hole", desc: () => "TRIMMER 0.5W PC PIN TOP", base: m => m.replace(/^3296W-?1-?(\d{3}).*/, "3296W-1-$1"), makers: [["Bourns Inc.", "LF", "Rectangular - 3/8\"", ""], ["Bourns Inc.", "", "Rectangular - 3/8\"", ""]], p: 1.9 }],
  [/^(\d{3,4}[A-Z]{1,4}\d*|HAMMOND)/, { cat: ["Transformers", "Power Transformers"], mcat: "Power Transformers", desc: m => `XFRMR LAMINATED ${m}`, makers: [["Hammond Manufacturing", "", "Chassis Mount"]], p: 38 }]
];

function priceBreaks(unit, r, moq) {
  const b = [[1, 1], [10, 0.8], [100, 0.55], [500, 0.45], [1000, 0.36], [5000, 0.28]].filter(([q]) => q >= (moq || 1));
  const j = 0.85 + 0.3 * r();
  return (b.length ? b : [[moq, 0.3]]).map(([q, f]) => [q, +(unit * f * j).toPrecision(3)]);
}
function stockOf(r) { const x = r(); return x < 0.1 ? 0 : x < 0.18 ? Math.floor(r() * 40) + 1 : Math.floor(10 ** (2 + r() * 4)); }
function statusOf(r) { const x = r(); return x < 0.07 ? "Obsolete" : x < 0.13 ? "Not For New Designs" : x < 0.16 ? "Last Time Buy" : "Active"; }

/** the made-up parts for the words: [{ mpn, maker, cat:[…], mcat, desc, detail, params:{…}, mount, unit, stock, status, reelOnly }] */
export function catalogue(words) {
  const n = parseNeed(words), r = rng(hash(words)), out = [];
  const add = p => out.push(Object.assign({ stock: stockOf(r), status: statusOf(r) }, p));
  if (n.kind === "resistor" && n.r > 0) {
    if (n.mount === "smd") {
      const sz = n.size || "0805";
      SMD_RES.forEach(s => add({ mpn: s.mpn(n.r, sz), maker: s.maker, cat: ["Resistors", "Chip Resistor - Surface Mount"], mcat: "Thick Film Resistors - SMD", r: n.r, w: SMD_W[sz] || 0.125, tol: s.tol, pkg: `${sz} (${{ "0402": "1005", "0603": "1608", "0805": "2012", "1206": "3216" }[sz] || "2012"} Metric)`, dev: sz, mount: "smd", comp: "Thick Film", unit: s.p }));
      // the other sizes: what a search for "0805" finds as well
      add({ mpn: SMD_RES[0].mpn(n.r, sz === "0603" ? "0805" : "0603"), maker: "YAGEO", cat: ["Resistors", "Chip Resistor - Surface Mount"], mcat: "Thick Film Resistors - SMD", r: n.r, w: 0.1, tol: 1, pkg: "0603 (1608 Metric)", dev: "0603", mount: "smd", comp: "Thick Film", unit: 0.1 });
    } else {
      // every series at least as strong as needed, and one weaker (what the words also find)
      RES_SERIES.filter(s => s.w >= n.w - 1e-9).slice(0, 5).forEach(s => add({ mpn: s.mpn(n.r), maker: s.maker, cat: ["Resistors", "Through Hole Resistors"], mcat: `${s.comp} Resistors - Through Hole`, r: n.r, w: s.w, tol: s.tol, comp: s.comp, pkg: "Axial", dev: "Axial", size: s.size, mount: "tht", unit: s.p }));
      const weak = [...RES_SERIES].reverse().find(s => s.w < n.w - 1e-9);
      if (weak) add({ mpn: weak.mpn(n.r), maker: weak.maker, cat: ["Resistors", "Through Hole Resistors"], mcat: `${weak.comp} Resistors - Through Hole`, r: n.r, w: weak.w, tol: weak.tol, comp: weak.comp, pkg: "Axial", dev: "Axial", size: weak.size, mount: "tht", unit: weak.p });
      // a neighbouring value, a chip look-alike, a trimmer, one sold only by the reel
      const s0 = RES_SERIES.find(s => s.w >= n.w - 1e-9) || RES_SERIES[RES_SERIES.length - 1];
      add({ mpn: s0.mpn(nextE24(n.r)), maker: s0.maker, cat: ["Resistors", "Through Hole Resistors"], mcat: `${s0.comp} Resistors - Through Hole`, r: nextE24(n.r), w: s0.w, tol: s0.tol, comp: s0.comp, pkg: "Axial", dev: "Axial", size: s0.size, mount: "tht", unit: s0.p });
      add({ mpn: SMD_RES[0].mpn(n.r, "1206"), maker: "YAGEO", cat: ["Resistors", "Chip Resistor - Surface Mount"], mcat: "Thick Film Resistors - SMD", r: n.r, w: 0.25, tol: 1, comp: "Thick Film", pkg: "1206 (3216 Metric)", dev: "1206", mount: "smd", unit: 0.1 });
      add({ mpn: `3296W-1-${cCode(n.r * 1e-12).slice(0, 3)}LF`, maker: "Bourns Inc.", cat: ["Potentiometers, Variable Resistors", "Trimmer Potentiometers"], mcat: "Trimmer Resistors - Through Hole", r: n.r, w: 0.5, tol: 10, pkg: "Rectangular - 3/8\"", mount: "tht", unit: 1.9, trimmer: true });
      add({ mpn: s0.mpn(n.r) + "-TR", maker: s0.maker, cat: ["Resistors", "Through Hole Resistors"], mcat: `${s0.comp} Resistors - Through Hole`, r: n.r, w: s0.w, tol: s0.tol, comp: s0.comp, pkg: "Axial", dev: "Axial", size: s0.size, mount: "tht", unit: s0.p * 0.4, reelOnly: 5000 });
    }
  } else if (n.kind === "electrolytic" && n.c > 0) {
    const V = [6.3, 10, 16, 25, 35, 50, 63, 100, 160, 200, 250, 350, 400, 450, 500, 550];
    const v0 = V.find(x => x >= (n.v || 25) - 1e-9) || 550, v1 = V[V.indexOf(v0) + 1] || v0, vlo = V[V.indexOf(v0) - 1];
    const dia = d => { const cv = n.c * 1e6 * v0; return cv < 500 ? 5 : cv < 2000 ? 6.3 : cv < 5000 ? 8 : cv < 12000 ? 10 : cv < 30000 ? 12.5 : cv < 60000 ? 16 : cv < 150000 ? 18 : 22; };
    const ls = d => (d <= 5 ? 2 : d <= 6.3 ? 2.5 : d <= 8 ? 3.5 : d <= 10 ? 5 : d <= 18 ? 7.5 : 10);
    ALU_SERIES.forEach((s, i) => { const v = i % 3 === 2 ? v1 : v0, d = dia(); add({ mpn: s.mpn(n.c, v), maker: s.maker, ser: s.ser, cat: ["Capacitors", "Aluminum Electrolytic Capacitors"], mcat: n.mount === "smd" ? "Aluminum Electrolytic Capacitors - SMD" : "Aluminum Electrolytic Capacitors - Radial Leaded", c: n.c, v, tol: 20, temp: s.temp, life: s.life, ls: n.mount === "smd" ? 0 : ls(d), dia: d, pkg: n.mount === "smd" ? "Radial, Can - SMD" : "Radial, Can", mount: n.mount, unit: s.p * (0.15 + n.c * 1e6 * v / 30000) }); });
    if (vlo) add({ mpn: ALU_SERIES[0].mpn(n.c, vlo), maker: "Nichicon", ser: "UVR", cat: ["Capacitors", "Aluminum Electrolytic Capacitors"], mcat: "Aluminum Electrolytic Capacitors - Radial Leaded", c: n.c, v: vlo, tol: 20, temp: "-40°C ~ 85°C", life: "2000 Hrs @ 85°C", ls: ls(dia()), dia: dia(), pkg: "Radial, Can", mount: "tht", unit: 0.4 });
    add({ mpn: `EEE-FK${vCode(v0)}${cCode(n.c)}P`, maker: "Panasonic Electronic Components", ser: "FK", cat: ["Capacitors", "Aluminum Electrolytic Capacitors"], mcat: "Aluminum Electrolytic Capacitors - SMD", c: n.c, v: v0, tol: 20, temp: "-40°C ~ 105°C", life: "2000 Hrs @ 105°C", ls: 0, dia: dia(), pkg: "Radial, Can - SMD", mount: n.mount === "smd" ? "tht" : "smd", unit: 0.6 });
    add({ mpn: `16SEPC${t3(n.c * 1e6)}M`, maker: "Panasonic Electronic Components", ser: "OS-CON", cat: ["Capacitors", "Aluminum - Polymer Capacitors"], mcat: "Aluminum Organic Polymer Capacitors", c: n.c, v: 16, tol: 20, temp: "-55°C ~ 105°C", life: "5000 Hrs @ 105°C", ls: 2.5, dia: 8, pkg: "Radial, Can", mount: "tht", unit: 1.1 });
  } else if (n.kind === "film" && n.c > 0) {
    const ls = n.c <= 47e-9 ? 5 : n.c <= 220e-9 ? 7.5 : n.c <= 680e-9 ? 10 : n.c <= 2.2e-6 ? 15 : 22.5;
    FILM_SERIES.forEach(s => { if (s.max >= (n.v || 63)) add({ mpn: s.mpn(n.c, n.v || 63, ls), maker: s.maker, ser: s.ser, cat: ["Capacitors", "Film Capacitors"], mcat: "Film Capacitors", c: n.c, v: s.max >= 630 && (n.v || 63) > 400 ? 630 : Math.max(n.v || 63, 63), vac: Math.round((n.v || 63) / 2), diel: s.diel, tol: 10, ls: s.big ? ls * 1.5 : ls, pkg: "Radial", mount: "tht", unit: s.p * (1 + n.c * 1e6) }); });
    add({ mpn: `BFC2338${cCode(n.c)}`, maker: "Vishay Beyschlag/Draloric/BC Components", ser: "MKP338 2 X2", cat: ["Capacitors", "Film Capacitors"], mcat: "Safety Capacitors", c: n.c, vacOnly: 310, diel: "Polypropylene (PP), Metallized", tol: 20, ls: 15, pkg: "Radial", mount: "tht", unit: 0.45, safety: "X2" });
    add({ mpn: `ECW-F2${cCode(n.c)}JA`, maker: "Panasonic Electronic Components", ser: "ECW-F", cat: ["Capacitors", "Film Capacitors"], mcat: "Film Capacitors", c: n.c * 2.2, v: 250, vac: 160, diel: "Polypropylene (PP), Metallized", tol: 5, ls: 10, pkg: "Radial", mount: "tht", unit: 0.5 });
  } else if (n.kind === "ceramic" && n.c > 0) {
    if (n.mount === "smd") {
      const sz = n.size || "0805";
      [["Samsung Electro-Mechanics", `CL21B${cCode(n.c)}KBFNNNE`, "X7R", 50], ["Murata Electronics", `GRM21BR71H${cCode(n.c)}KA01L`, "X7R", 50], ["KEMET", `C${sz}C${cCode(n.c)}K5RACTU`, "X7R", 50], ["YAGEO", `CC${sz}ZRY5V9BB${cCode(n.c)}`, "Y5V (F)", 50]].forEach(([mk, mpn, d, v]) =>
        add({ mpn, maker: mk, cat: ["Capacitors", "Ceramic Capacitors"], mcat: "Multilayer Ceramic Capacitors MLCC - SMD/SMT", c: n.c, v: Math.max(v, n.v || 0), diel: n.c < 1e-9 ? "C0G, NP0" : d, tol: 10, pkg: `${sz} (${{ "0402": "1005", "0603": "1608", "0805": "2012", "1206": "3216" }[sz] || "2012"} Metric)`, mount: "smd", size: sz, unit: 0.1 }));
    } else {
      CER_THT.filter(s => n.c <= s.maxC).forEach(s => add({ mpn: s.mpn(n.c, n.v || 50), maker: s.maker, ser: s.ser, cat: ["Capacitors", "Ceramic Capacitors"], mcat: s.ser === "561R" || s.ser === "Goldmax" ? "Ceramic Disc Capacitors" : "Multilayer Ceramic Capacitors MLCC - Leaded", c: n.c, v: s.v || ((n.v || 50) > 100 ? 500 : (n.v || 50) > 50 ? 100 : 50), diel: s.diel, tol: s.ser === "Goldmax" ? 20 : 10, ls: s.ser === "561R" ? 7.5 : 5, pkg: s.ser === "561R" ? "Radial, Disc" : "Radial", mount: "tht", unit: s.p }));
      add({ mpn: `VY2${cCode(n.c)}K29Y5SQ63V0`, maker: "Vishay Beyschlag/Draloric/BC Components", ser: "VY2", cat: ["Capacitors", "Ceramic Capacitors"], mcat: "Safety Capacitors", c: n.c, vacOnly: 300, diel: "Y5S", tol: 10, ls: 7.5, pkg: "Radial, Disc", mount: "tht", unit: 0.35, safety: "X1, Y2" });
    }
  } else if (n.kind === "pot" && n.r > 0) {
    POT_SERIES.forEach(s => add({ mpn: s.mpn(n.r, n.taper), maker: s.maker, cat: ["Potentiometers, Variable Resistors", "Rotary Potentiometers, Rheostats"], mcat: "Potentiometers", r: n.r, taper: n.taper === "log" ? "Logarithmic" : "Linear", w: 0.05, tol: 20, mount: "tht", pkg: s.size, unit: s.p }));
    add({ mpn: POT_SERIES[0].mpn(n.r, n.taper === "log" ? "lin" : "log"), maker: POT_SERIES[0].maker, cat: ["Potentiometers, Variable Resistors", "Rotary Potentiometers, Rheostats"], mcat: "Potentiometers", r: n.r, taper: n.taper === "log" ? "Linear" : "Logarithmic", w: 0.05, tol: 20, mount: "tht", pkg: "16mm", unit: 1.6 });
    add({ mpn: `RV16AF-41-15R1-C${ohmsDk(n.r)}`, maker: "Alpha (Taiwan)", cat: ["Potentiometers, Variable Resistors", "Rotary Potentiometers, Rheostats"], mcat: "Potentiometers", r: n.r, taper: "Reverse Logarithmic", w: 0.05, tol: 20, mount: "tht", pkg: "16mm", unit: 1.6 });
    add({ mpn: `MCP4131-${ohmsDk(n.r).replace("K", "")}4E/P`, maker: "Microchip Technology", cat: ["Integrated Circuits (ICs)", "Data Acquisition", "Digital Potentiometers"], mcat: "Digital Potentiometer ICs", r: n.r, taper: "Linear", mount: "tht", pkg: "8-DIP", unit: 0.9, digital: true });
    add({ mpn: `3386P-1-${cCode(n.r * 1e-12).slice(0, 3)}LF`, maker: "Bourns Inc.", cat: ["Potentiometers, Variable Resistors", "Trimmer Potentiometers"], mcat: "Trimmer Resistors - Through Hole", r: n.r, taper: "Linear", mount: "tht", pkg: "Square - 0.375\"", unit: 1.1, trimmer: true });
  } else if (n.kind === "part" && n.model) {
    const m = n.model, fam = n.maker ? FAMILIES[FAMILIES.length - 1] : FAMILIES.slice(0, -1).find(([re]) => re.test(m));
    if (fam) {
      const F = fam[1];
      const m0 = F.base ? F.base(m) : m;
      F.makers.forEach(([mk, suf, pkg, smd, base, pre]) => add({ mpn: (pre ? m0.replace(/^[A-Z0-9]+-\d-/, pre) : base ? m0.replace(/^BC5\d\d/, base) : m0) + suf, maker: mk, cat: F.cat, mcat: F.mcat, desc: F.desc(m), pkg, dev: pkg, mount: smd ? "smd" : /Chassis/.test(pkg) ? "chassis" : "tht", unit: F.p * (0.8 + 0.4 * r()) }));
    }
  }
  return out;
}

// ---- DigiKey: the catalogue as KeywordResponse ----
function dkCategory(path) {
  let node = null;
  for (let i = path.length - 1; i >= 0; i--) node = { CategoryId: 1000 + hash(path[i]) % 9000, ParentId: 0, Name: path[i], ProductCount: 0, NewProductCount: 0, ImageUrl: "", SeoDescription: "", ChildCategories: node ? [node] : [] };
  return node;
}
const P = (t, v) => ({ ParameterId: hash(t) % 3000, ParameterText: t, ParameterType: "String", ValueId: String(hash(v) % 100000), ValueText: v });
const inch = mm => `${(mm / 25.4).toFixed(3).replace(/^0/, "")}"`;
function dkParams(p) {
  if (p.digital) return [P("Taper", "Linear"), P("Configuration", "Potentiometer"), P("Number of Taps", "129"), P("Resistance (Ohms)", ohmsDk(p.r).toLowerCase()), P("Interface", "SPI"), P("Mounting Type", "Through Hole"), P("Package / Case", p.pkg)];
  if (p.trimmer) return [P("Resistance", ohmsUnit(p.r)), P("Power (Watts)", "0.5W, 1/2W"), P("Tolerance", "±10%"), P("Adjustment Type", "Top Adjustment"), P("Mounting Type", "Through Hole"), P("Package / Case", p.pkg)];
  if (p.r && p.taper) return [P("Resistance (Ohms)", ohmsDk(p.r).toLowerCase()), P("Taper", p.taper), P("Tolerance", "±20%"), P("Power (Watts)", "0.05W, 1/20W"), P("Number of Turns", "1"), P("Actuator Type", "Round"), P("Mounting Type", "Panel Mount, Through Hole"), P("Size / Dimension", p.pkg + " Dia")];
  if (p.r) return [P("Resistance", ohmsUnit(p.r)), P("Tolerance", `±${p.tol}%`), P("Power (Watts)", p.w >= 1 ? `${t3(p.w)}W` : `${t3(p.w)}W, ${wFrac(p.w)}`), P("Composition", p.comp || "Metal Film"), P("Temperature Coefficient", "±100ppm/°C"), P("Operating Temperature", "-55°C ~ 155°C"), P("Package / Case", p.pkg), P("Supplier Device Package", p.dev || p.pkg)].concat(p.size ? [P("Size / Dimension", p.size)] : []);
  if (p.c && p.temp) return [P("Capacitance", capUnit(p.c)), P("Tolerance", "±20%"), P("Voltage - Rated", `${t3(p.v)} V`), P("Lifetime @ Temp.", p.life), P("Operating Temperature", p.temp), P("Polarization", "Polar"), P("Lead Spacing", p.ls ? `${inch(p.ls)} (${p.ls.toFixed(2)}mm)` : "-"), P("Size / Dimension", `${inch(p.dia)} Dia (${p.dia.toFixed(2)}mm)`), P("Mounting Type", p.mount === "smd" ? "Surface Mount" : "Through Hole"), P("Package / Case", p.pkg)];
  if (p.c && p.diel && /Poly/.test(p.diel)) return [P("Capacitance", capUnit(p.c)), P("Tolerance", `±${p.tol}%`)].concat(p.vacOnly ? [P("Voltage Rating - AC", `${p.vacOnly}V`), P("Voltage Rating - DC", "-"), P("Ratings", p.safety), P("Applications", "EMI, RFI Suppression")] : [P("Voltage Rating - AC", `${p.vac}V`), P("Voltage Rating - DC", `${t3(p.v)}V`), P("Applications", "General Purpose")]).concat([P("Dielectric Material", p.diel), P("Mounting Type", "Through Hole"), P("Package / Case", p.pkg), P("Lead Spacing", `${inch(p.ls)} (${p.ls.toFixed(2)}mm)`)]);
  if (p.c) return [P("Capacitance", capUnit(p.c)), P("Tolerance", `±${p.tol}%`), P("Voltage - Rated", p.vacOnly ? `${p.vacOnly}VAC` : `${t3(p.v)}V`), P("Temperature Coefficient", p.diel), P("Ratings", p.safety || "-"), P("Applications", p.safety ? "Safety" : "General Purpose"), P("Mounting Type", p.mount === "smd" ? "Surface Mount, MLCC" : "Through Hole"), P("Package / Case", p.pkg)].concat(p.ls ? [P("Lead Spacing", `${inch(p.ls)} (${p.ls.toFixed(2)}mm)`)] : []);
  return [P("Mounting Type", p.mount === "smd" ? "Surface Mount" : p.mount === "chassis" ? "Chassis Mount" : "Through Hole"), P("Package / Case", p.pkg), P("Supplier Device Package", p.dev || p.pkg)];
}
function dkShort(p) {
  if (p.digital) return `IC DGTL POT ${ohmsDk(p.r)} 129TAP 8DIP`;
  if (p.trimmer) return `TRIMMER ${ohmsDk(p.r)} OHM 0.5W PC PIN TOP`;
  if (p.r && p.taper) return `POT ${ohmsDk(p.r)} OHM 1/20W CARBON ${p.taper === "Linear" ? "LINEAR" : p.taper === "Logarithmic" ? "LOG" : "REV LOG"}`;
  if (p.r) return `RES ${ohmsDk(p.r)} OHM ${p.tol}% ${wFrac(p.w)} ${p.mount === "smd" ? p.dev : "AXIAL"}`;
  if (p.c && p.temp) return `CAP ALUM ${capDk(p.c)} 20% ${t3(p.v)}V ${p.mount === "smd" ? "SMD" : "RADIAL TH"}`;
  if (p.c && /Poly/.test(p.diel || "")) return p.vacOnly ? `CAP FILM ${capDk(p.c)} 20% 310VAC RADIAL` : `CAP FILM ${capDk(p.c)} ${p.tol}% ${t3(p.v)}VDC RADIAL`;
  if (p.c) return `CAP CER ${capDk(p.c)} ${p.vacOnly ? p.vacOnly + "VAC" : t3(p.v) + "V"} ${p.diel.split(",")[0]} ${p.mount === "smd" ? p.size : "RADIAL"}`;
  return p.desc || p.mpn;
}
function dkProduct(p, i) {
  const unit = p.reelOnly ? p.unit : p.unit, cut = priceBreaks(unit, rng(hash(p.mpn)), 1);
  const reel = priceBreaks(unit * 0.5, rng(hash(p.mpn + "R")), p.reelOnly || 2500);
  const slug = String(p.maker).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, "");
  const vars = [];
  const pre = 100 + (hash(p.maker) % 800);
  if (!p.reelOnly) vars.push({ DigiKeyProductNumber: `${pre}-${p.mpn}CT-ND`, PackageType: { Id: 2, Name: "Cut Tape (CT)" }, StandardPricing: cut.map(([q, u]) => ({ BreakQuantity: q, UnitPrice: u, TotalPrice: +(q * u).toFixed(2) })), MyPricing: [], MarketPlace: false, TariffActive: false, Supplier: { Id: hash(p.maker) % 5000, Name: p.maker }, QuantityAvailableforPackageType: p.stock, MaxQuantityForDistribution: 999999999, MinimumOrderQuantity: 1, StandardPackage: 1, DigiReelFee: 0 });
  vars.push({ DigiKeyProductNumber: `${pre}-${p.mpn}TR-ND`, PackageType: { Id: 1, Name: "Tape & Reel (TR)" }, StandardPricing: reel.map(([q, u]) => ({ BreakQuantity: q, UnitPrice: u, TotalPrice: +(q * u).toFixed(2) })), MyPricing: [], MarketPlace: false, TariffActive: false, Supplier: { Id: hash(p.maker) % 5000, Name: p.maker }, QuantityAvailableforPackageType: p.reelOnly ? p.stock : Math.floor(p.stock / 2), MaxQuantityForDistribution: 999999999, MinimumOrderQuantity: p.reelOnly || 2500, StandardPackage: p.reelOnly || 2500, DigiReelFee: 0 });
  const status = p.status, detail = dkDetail(p);
  return {
    Description: { ProductDescription: dkShort(p), DetailedDescription: detail },
    Manufacturer: { Id: hash(p.maker) % 5000, Name: p.maker }, ManufacturerProductNumber: p.mpn,
    UnitPrice: p.reelOnly ? reel[0][1] : cut[0][1], ProductUrl: `https://www.digikey.com/en/products/detail/${slug}/${encodeURIComponent(p.mpn)}/${1000000 + (hash(p.mpn) % 9000000)}`,
    DatasheetUrl: `https://example.invalid/datasheets/${encodeURIComponent(p.mpn)}.pdf`, PhotoUrl: "", ProductVariations: vars,
    QuantityAvailable: p.stock, ProductStatus: { Id: { Active: 0, "Not For New Designs": 1, "Last Time Buy": 2, Obsolete: 4 }[status] || 0, Status: status },
    BackOrderNotAllowed: false, NormallyStocking: p.stock > 0, Discontinued: status === "Obsolete", EndOfLife: status === "Obsolete", Ncnr: false, PrimaryVideoUrl: "",
    Parameters: dkParams(p), BaseProductNumber: { Id: 0, Name: p.mpn.slice(0, 6) }, Category: dkCategory(p.cat), DateLastBuyChance: null,
    ManufacturerLeadWeeks: String(6 + (i % 10)), ManufacturerPublicQuantity: 0, Series: { Id: hash(p.ser || "-") % 5000, Name: p.ser || "-" }, ShippingInfo: "", Classifications: { ReachStatus: "REACH Unaffected", RohsStatus: "ROHS3 Compliant", MoistureSensitivityLevel: "1  (Unlimited)", ExportControlClassNumber: "EAR99", HtsusCode: "8533.21.0030" }, OtherNames: []
  };
}
function dkDetail(p) {
  if (p.r && !p.taper && !p.trimmer && !p.digital) return `${ohmsUnit(p.r)} ±${p.tol}% ${t3(p.w)}W ${p.mount === "smd" ? "Chip Resistor " + p.dev + " " + (p.comp || "Thick Film") : "Through Hole Resistor Axial " + (p.comp || "Metal Film")}`;
  if (p.c && p.temp) return `${capUnit(p.c)} ${t3(p.v)} V Aluminum Electrolytic Capacitors ${p.pkg} ${p.life}`;
  if (p.c) return `${capUnit(p.c)} ${p.vacOnly ? p.vacOnly + "VAC" : t3(p.v) + "V"} ${/Poly/.test(p.diel || "") ? "Film Capacitor " + p.diel : "Ceramic Capacitor " + p.diel} ${p.pkg}`;
  return dkShort(p);
}
/** DigiKey KeywordSearch: body = { Keywords, Limit, Offset, FilterOptionsRequest? } -> KeywordResponse */
export function digikeyKeyword(body) {
  const kw = String(body && body.Keywords || ""), inStock = !!(body && body.FilterOptionsRequest && (body.FilterOptionsRequest.SearchOptions || []).includes("InStock"));
  let parts = catalogue(kw);
  if (inStock) parts = parts.filter(p => p.stock > 0);
  const prods = parts.map(dkProduct), up = kw.replace(/\s+/g, "").toUpperCase();
  const exact = prods.filter(p => p.ManufacturerProductNumber.toUpperCase() === up);
  const lim = Math.min(+((body && body.Limit) || 50), 50), off = +((body && body.Offset) || 0);
  return { Products: prods.filter(p => !exact.includes(p)).slice(off, off + lim), ProductsCount: prods.length, ExactMatches: exact, FilterOptions: { Manufacturers: [], Packaging: [], Status: [], Series: [], ParametricFilters: [], TopCategories: [], MarketPlaceFilters: [] }, SearchLocaleUsed: { Site: "US", Language: "en", Currency: "USD" }, AppliedParametricFiltersDto: [] };
}
/** DigiKey ProductDetails for a number: { Product } or null (404) */
export function digikeyDetails(pn) {
  const n = String(pn).toUpperCase().replace(/\s+/g, "");
  for (const base of [n, n.replace(/(BTA|CTA|PBF|-T|-E3\/54|G|BU|TFR)$/, "")]) {
    const hit = catalogue(base).map(dkProduct).find(p => p.ManufacturerProductNumber.toUpperCase() === n);
    if (hit) return { Product: hit };
  }
  return null;
}

// ---- Mouser: the catalogue as SearchResponseRoot ----
const moMaker = m => m.replace(/ (Inc\.?|Corporation|Electronics Inc\.?|Electronic Components|Technologies|Beyschlag\/Draloric\/BC Components|Passive Product)$/i, "").replace(/^Vishay.*/, "Vishay").replace(/^TDK.*/, "TDK").replace(/^Alpha \(Taiwan\)/, "Alpha").replace(/^Chemi-Con/, "Chemi-Con");
function moDesc(p) {
  if (p.digital) return `Digital Potentiometer ICs Single ${ohmsMo(p.r)} 129 taps SPI`;
  if (p.trimmer) return `Trimmer Resistors - Through Hole ${ohmsMo(p.r)} 10% 0.5W`;
  if (p.r && p.taper) return `Potentiometers ${p.pkg} ${ohmsMo(p.r)} ohm ${p.taper === "Logarithmic" ? "Audio" : p.taper === "Linear" ? "Linear" : "Rev Audio"} Taper`;
  if (p.r) return `${p.mcat} ${p.mount === "smd" ? p.dev + " " : ""}${wFrac(p.w)} ${ohmsMo(p.r)} ohm ${p.tol}%`;
  if (p.c && p.temp) return `${p.mcat} ${t3(p.v)}V ${capMo(p.c)} 20% ${p.dia}x${Math.round(p.dia * 2)}`;
  if (p.c && p.safety) return `Safety Capacitors ${capMo(p.c)} ${p.vacOnly}VAC ${p.safety} ${p.tol}%`;
  if (p.c && /Poly/.test(p.diel || "")) return `Film Capacitors ${t3(p.v)}V ${capMo(p.c)} ${p.tol}% LS=${t3(p.ls)}mm`;
  if (p.c) return `${p.mcat} ${t3(p.v)}V ${capMo(p.c)} ${p.diel.split(",")[0]} ${p.tol}%${p.size ? " " + p.size : ""}`;
  return `${p.mcat} ${p.desc || p.mpn}`;
}
function moPart(p) {
  const r = rng(hash(p.mpn + "mouser")), stock = r() < 0.15 ? 0 : Math.floor(p.stock * (0.3 + r())), breaks = priceBreaks(p.unit * (0.95 + 0.2 * r()), r, p.reelOnly || 1);
  const mk = moMaker(p.maker), pre = String(100 + (hash(mk) % 900));
  return {
    Availability: stock ? `${stock} In Stock` : "None", DataSheetUrl: `https://example.invalid/datasheets/${encodeURIComponent(p.mpn)}.pdf`, Description: moDesc(p), FactoryStock: "0", ImagePath: "",
    Category: p.mcat, LeadTime: `${7 + (hash(p.mpn) % 20)} Weeks`, LifecycleStatus: p.status === "Obsolete" ? "Obsolete" : p.status === "Not For New Designs" ? "Not Recommended for New Designs" : null, LifecycleDefinition: null,
    Manufacturer: mk, ManufacturerPartNumber: p.mpn, Min: String(p.reelOnly || 1), Mult: String(p.reelOnly || 1), MouserPartNumber: `${pre}-${p.mpn.replace(/[^A-Za-z0-9.\-/]/g, "")}`,
    ProductAttributes: [{ AttributeName: "Packaging", AttributeValue: p.reelOnly ? "Reel" : "Cut Tape" }, { AttributeName: "Standard Pack Qty", AttributeValue: String(p.reelOnly || 1000) }],
    PriceBreaks: breaks.map(([q, u]) => ({ Quantity: q, Price: "$" + (u < 1 ? u.toFixed(3).replace(/0$/, "") : u.toFixed(2)), Currency: "USD" })),
    AlternatePackagings: null, ProductDetailUrl: `https://www.mouser.com/ProductDetail/${encodeURIComponent(mk)}/${encodeURIComponent(p.mpn)}?qs=${hash(p.mpn).toString(36)}`,
    Reeling: !p.reelOnly && p.mount === "smd", ROHSStatus: "RoHS Compliant", SuggestedReplacement: "", MultiSimBlue: 0, IsDiscontinued: p.status === "Obsolete" ? "true" : "false",
    MouserProductCategory: p.mcat, ActualMfrName: mk, AvailableOnOrder: "0", AvailabilityInStock: stock ? String(stock) : null, AvailabilityOnOrder: [], InfoMessages: [], SalesMaximumOrderQty: null, RestrictionMessage: null, PID: String(hash(p.mpn) % 1e7)
  };
}
const moRoot = parts => ({ Errors: [], SearchResults: { NumberOfResult: parts.length, Parts: parts } });
/** Mouser search/keyword: body = { SearchByKeywordRequest: { keyword, records, startingRecord, searchOptions } } */
export function mouserKeyword(body) {
  const q = (body && body.SearchByKeywordRequest) || {};
  let parts = catalogue(q.keyword || "").map(moPart);
  if (/InStock/i.test(q.searchOptions || "")) parts = parts.filter(p => +p.AvailabilityInStock > 0);
  const off = +q.startingRecord || 0, n = Math.min(+q.records || 50, 50);
  return Object.assign(moRoot(parts.slice(off, off + n)), { SearchResults: { NumberOfResult: parts.length, Parts: parts.slice(off, off + n) } });
}
/** Mouser search/partnumber: body = { SearchByPartRequest: { mouserPartNumber, partSearchOptions } } */
export function mouserPartNumber(body) {
  const q = (body && body.SearchByPartRequest) || {}, n = String(q.mouserPartNumber || "").toUpperCase().replace(/\s+/g, "");
  const base = n.replace(/(BTA|CTA|PBF|-T|-E3\/54|G|BU|TFR)$/, "");
  const all = [...catalogue(n), ...(base !== n ? catalogue(base) : [])].map(moPart);
  const hit = all.filter(p => p.ManufacturerPartNumber.toUpperCase() === n || (!/Exact/i.test(q.partSearchOptions || "") && p.ManufacturerPartNumber.toUpperCase().startsWith(n)));
  return moRoot(hit);
}
/** an API error in Mouser's shape (a wrong key, the limit) */
export const mouserError = (msg, prop) => ({ Errors: [{ Id: 0, Code: "Invalid", Message: msg, ResourceKey: "", ResourceFormatString: "", ResourceFormatString2: "", PropertyName: prop || "" }], SearchResults: null });

/** Playwright: answer api.digikey.com and api.mouser.com from the simulator (log(shop, words, count) for each search) */
export async function routeShops(ctx, log) {
  const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
  const json = (route, o, status) => route.fulfill({ status: status || 200, contentType: "application/json", headers: H, body: JSON.stringify(o) });
  await ctx.route("https://api.digikey.com/**", async route => {
    const req = route.request(), u = req.url();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: H });
    if (u.endsWith("/v1/oauth2/token")) return json(route, { access_token: "sim", expires_in: 599, token_type: "Bearer" });
    if (u.includes("/products/v4/search/keyword")) { const b = JSON.parse(req.postData() || "{}"), a = digikeyKeyword(b); if (log) log("DigiKey", b.Keywords, a.Products.length + a.ExactMatches.length); return json(route, a); }
    const d = /\/products\/v4\/search\/([^/]+)\/productdetails/.exec(u);
    if (d) { const a = digikeyDetails(decodeURIComponent(d[1])); if (log) log("DigiKey details", decodeURIComponent(d[1]), a ? 1 : 0); return a ? json(route, a) : route.fulfill({ status: 404, headers: H, body: "" }); }
    return route.fulfill({ status: 404, headers: H, body: "" });
  });
  await ctx.route("https://api.mouser.com/**", async route => {
    const req = route.request(), u = req.url();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: H });
    const b = JSON.parse(req.postData() || "{}");
    if (u.includes("/search/keyword")) { const a = mouserKeyword(b); if (log) log("Mouser", b.SearchByKeywordRequest.keyword, a.SearchResults.Parts.length); return json(route, a); }
    if (u.includes("/search/partnumber")) { const a = mouserPartNumber(b); if (log) log("Mouser number", b.SearchByPartRequest.mouserPartNumber, a.SearchResults.Parts.length); return json(route, a); }
    return json(route, mouserError("Unknown request"), 400);
  });
}

if (process.argv[1] && process.argv[1].endsWith("shop-sim.mjs") && process.argv[2]) {
  const w = process.argv.slice(2).join(" ");
  const dk = digikeyKeyword({ Keywords: w, Limit: 50 }), mo = mouserKeyword({ SearchByKeywordRequest: { keyword: w, records: 50 } });
  console.log("need", parseNeed(w));
  [...dk.ExactMatches, ...dk.Products].forEach(p => console.log("DK ", p.ManufacturerProductNumber.padEnd(28), p.ProductStatus.Status.padEnd(20), String(p.QuantityAvailable).padStart(7), p.Description.ProductDescription));
  mo.SearchResults.Parts.forEach(p => console.log("MO ", p.MouserPartNumber.padEnd(28), String(p.AvailabilityInStock).padStart(7), p.PriceBreaks[0].Price.padStart(7), p.Description));
}
