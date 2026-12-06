/* =============================================================================
   VACUUM TUBE DATABASE — single source of truth for every window
   (curve tracer, circuit CAD). Koren model parameters per operating mode,
   ratings and socket pinouts.
   ============================================================================= */
var TUBE_DATABASE = [
  // ---------------- Small Signal Soviet (GOST) ----------------
  {
    nameGost: "6Н2П / 6Н2П-ЕВ", nameWestern: "6N2P-EV / 6CC41", commonName: "6N2P-EV",
    type: "Dual High-Mu Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.34,
    book: {"source": "Katsnelson & Larionov 1981", "page": 140, "name": "6Н2П", "purpose": "LF voltage amplifier", "variants": ["6Н2П-ЕВ", "6Н2П-ЕР"], "analogs": ["6CC41"], "limits": {"va": 300, "vkh": 100, "ik": 10, "pa": 1.0, "rg": 0.5}, "nominal": {"va": 250, "vg": -1.5, "ia": 1.8, "gm": 2.25, "rp": 43.3}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.34 A (Katsnelson & Larionov p. 140).",
    hasPin9Shield: true,
    vaMax: 300, paMax: 1, ikMax: 10, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 102.5, kg: 1085, kp: 609.5, kvb: 455.9, x: 1.35 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 2, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6Н1П / 6Н1П-ВИ", nameWestern: "6N1P-VI", commonName: "6N1P-VI",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.6,
    book: {"source": "Katsnelson & Larionov 1981", "page": 137, "name": "6Н1П", "purpose": "LF voltage amplifier", "variants": ["6Н1П-ВИ", "6Н1П-ЕВ"], "limits": {"va": 300, "va_cutoff": 470, "vkh": 100, "ik": 25, "pa": 2.2, "rg": 1.0}, "nominal": {"va": 250, "vg": -4.5, "vg_from_rk": 600, "ia": 7.5, "gm": 4.5, "rp": 7.78}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.6 A (Katsnelson & Larionov p. 137).",
    hasPin9Shield: true,
    vaMax: 300, paMax: 2.2, ikMax: 25, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 36.95, kg: 872.5, kp: 378.4, kvb: 174.7, x: 1.43 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 2, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6Н23П / 6Н23П-ЕВ", nameWestern: "6N23P-EV / ECC88", commonName: "6N23P-EV",
    type: "Dual Frame-Grid Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.31,
    book: {"source": "Katsnelson & Larionov 1981", "page": 164, "name": "6Н23П", "purpose": "wideband HF amplifier, LF, pulse", "variants": ["6Н23П-ЕВ"], "analogs": ["ECC88"], "limits": {"va": 300, "va_cutoff": 470, "vkh": 150, "ik": 20, "pa": 2.0, "rg": 1.0}, "nominal": {"va": 90, "vg": -1.23, "vg_from_rk": 82, "ia": 15, "gm": 12.5, "rp": 2.6}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.31 A (Katsnelson & Larionov p. 164).",
    hasPin9Shield: true,
    vaMax: 300, paMax: 2, ikMax: 20, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 32.96, kg: 233.6, kp: 205.6, kvb: 161.1, x: 1.32 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6Н6П", nameWestern: "6N6P", commonName: "6N6P",
    type: "Dual Power Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.75,
    book: {"source": "Katsnelson & Larionov 1981", "page": 146, "name": "6Н6П", "purpose": "LF power amplifier, pulse", "variants": ["6Н6П-И"], "limits": {"va": 300, "va_cutoff": 450, "vkh": 200, "ik": 45, "pa": 4.8, "rg": 1.0}, "nominal": {"va": 120, "vg": -2, "ia": 30, "gm": 11, "rp": 1.82}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.75 A (Katsnelson & Larionov p. 146).",
    hasPin9Shield: true,
    vaMax: 300, paMax: 4.8, ikMax: 45, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 20.5, kg: 459, kp: 160.8, kvb: 107.6, x: 1.43 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 2, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6Н8С", nameWestern: "6N8S", commonName: "6N8S",
    type: "Dual Octal Triode", category: "small_signal", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.6,
    book: {"source": "Katsnelson & Larionov 1981", "page": 149, "name": "6Н8С", "purpose": "LF voltage amplifier, relaxation circuits", "limits": {"va": 330, "vkh": 100, "ik": 20, "pa": 2.75, "rg": 0.5}, "nominal": {"va": 250, "vg": -8, "ia": 9, "gm": 3, "rp": 7.17}},
    heaterWarning: "Heater pins 7 & 8: 6.3 V @ 0.6 A (Katsnelson & Larionov p. 149).",
    vaMax: 330, paMax: 2.75, ikMax: 20, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 22.4, kg: 1150, kp: 149.6, kvb: 1121, x: 1.32 } },
    pinout: [
      { pin: 1, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 2, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 5, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С45П", nameWestern: "6S45P", commonName: "6S45P",
    type: "Single High-Gm Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.44,
    book: {"source": "Katsnelson & Larionov 1981", "page": 117, "name": "6С45П-Е", "purpose": "HF voltage amplifier (wideband)", "limits": {"va": 150, "vkh": 100, "ik": 52, "pa": 7.8, "rg": 0.15}, "nominal": {"va": 150, "vg": -1.2, "vg_from_rk": 30, "ia": 40, "gm": 45, "rp": 1.16}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.44 A (Katsnelson & Larionov p. 117). Extremely high Gm (45mA/V). Requires grid stopper resistor to prevent VHF oscillation!",
    vaMax: 150, paMax: 7.8, ikMax: 52, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 57.11, kg: 89.47, kp: 449.1, kvb: 75.76, x: 1.64 } },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "G", role: "Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 8, sym: "G", role: "Grid", isGrid: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  // ---------------- Small Signal Western ----------------
  {
    nameGost: "12AX7 / ECC83", nameWestern: "12AX7 / ECC83 / 7025", commonName: "12AX7",
    type: "Dual High-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.15,
    heaterWarning: "Dual Heater: Pins 4-5 = 12.6V @ 0.15A. Pin 9 = Center Tap (Connect 4+5 to 6.3V, Pin 9 to 0V for 6.3V @ 0.3A).",
    hasPin9CenterTap: true,
    vaMax: 300, paMax: 1.0, ikMax: 8, vg2Max: 0,
    isFavorite: false,
    koren: { Triode: { mu: 121.4, kg: 694.4, kp: 511.6, kvb: 10140, x: 1.1 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true }, { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap (12.6V / 6.3V)", isHeater: true }
    ]
  },
  {
    nameGost: "12AU7 / ECC82", nameWestern: "12AU7 / ECC82 / 5814A", commonName: "12AU7",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.15,
    heaterWarning: "Dual Heater: 12.6V (4-5) or 6.3V (4+5 and 9).",
    hasPin9CenterTap: true,
    vaMax: 330, paMax: 2.75, ikMax: 20, vg2Max: 0,
    isFavorite: false,
    koren: { Triode: { mu: 22.02, kg: 1259, kp: 68.9, kvb: 493, x: 1.31 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true }, { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "6SN7-GT", nameWestern: "6SN7-GT / 5692", commonName: "6SN7GT",
    type: "Dual Octal Triode", category: "small_signal", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 0.60,
    heaterWarning: "Octal Pins 7 & 8: 6.3V @ 0.6A.",
    vaMax: 300, paMax: 2.5, ikMax: 20, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 22.01, kg: 1294, kp: 119.8, kvb: 1041, x: 1.32 } },
    pinout: [
      { pin: 1, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 2, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 5, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  // ---------------- Power Output Soviet (GOST) ----------------
  {
    nameGost: "6П14П", nameWestern: "6P14P / EL84", commonName: "6P14P",
    type: "Power Output Pentode", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.76,
    book: {"source": "Katsnelson & Larionov 1981", "page": 299, "name": "6П14П", "purpose": "LF output stages", "variants": ["6П14П-В", "6П14П-ЕВ", "6П14П-ЕР"], "analogs": ["EL84"], "limits": {"va": 300, "va_note": "400 V below 8 W", "vg2": 300, "vkh": 100, "ik": 65, "pa": 14, "pg2": 2.2, "rg": 1.0, "note": "EL84 column: Pa 12 W, Pg2 2 W"}, "nominal": {"va": 250, "vg2": 250, "vg": -6.36, "vg_from_rk": 120, "ia": 48, "gm": 11.3, "rp": 30, "ig2": 5}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.76 A (Katsnelson & Larionov p. 299). Envelope runs hot (>180°C) in Class A!",
    // 6П14П handbook limits: Pa 14 W, Pg2 2.2 W, Va 300 V above 8 W (400 V below), Ik 65 mA, Uk-h 100 V
    // (the Philips EL84 is rated 12 W)
    vaMax: 300, paMax: 14, ikMax: 65, vg2Max: 300,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 20.7, kg: 530.9, kp: 255.6, lam: 1191, x: 1.35, kg2: 2105 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 20.7, kg: 530.9, kp: 255.6, lam: 1191, x: 1.35, kg2: 2105 },
      Triode: { mu: 19.81, kg: 568.1, kp: 5825, kvb: 18.77, x: 1.47 }
    },
    pinout: [
      { pin: 2, sym: "G1", role: "Control grid", isGrid: true }, { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6П14П-ЕВ", nameWestern: "6P14P-EV (military, EL84 / 7189 Heavy Duty)", commonName: "6P14P-EV",
    type: "Power Output Pentode", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.76,
    heaterWarning: "Noval B9A. Pins 4 & 5: 6.3V @ 0.76A. Envelope runs hot (>180°C) in Class A!",
    // 6П14П-ЕВ handbook limits: Pa 14 W, Pg2 2 W, Va 300 V above 8 W (400 V below, 500 V cut off), Ik 65 mA, Uk-h 200 V
    vaMax: 400, paMax: 14.0, ikMax: 65, vg2Max: 300,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 20.7, kg: 530.9, kp: 255.6, lam: 1191, x: 1.35, kg2: 2105 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 20.7, kg: 530.9, kp: 255.6, lam: 1191, x: 1.35, kg2: 2105 },
      Triode: { mu: 19.81, kg: 568.1, kp: 5825, kvb: 18.77, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "Internal Connection" }, { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode & Grid 3", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "NC", role: "Internal Connection" },
      { pin: 7, sym: "A", role: "Plate / Anode", isPlate: true }, { pin: 8, sym: "NC", role: "Internal Connection" },
      { pin: 9, sym: "G2", role: "Screen Grid 2", isScreen: true }
    ]
  },
  // 6Ф3П = ECL82 / 6BM8: a triode and an output pentode in one bulb. The two sections
  // are separate entries, drawn as VL1.1 and VL1.2. Limits: Philips ECL82 (1960).
  {
    nameGost: "6Ф3П (пентод)", nameWestern: "6F3P-P pentode section / ECL82", commonName: "6F3P-P",
    type: "Triode-Pentode, Pentode Section", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.81,
    book: {"source": "Katsnelson & Larionov 1981", "page": 355, "name": "6Ф3П", "purpose": "LF amplifiers and TV vertical sweep: triode = LF preamp, pentode = LF output", "analogs": ["ECL82"], "limits": {"va": 275, "va_on": 300, "vg2": 250, "vkh": 100, "ik": 60, "pa": 8, "pg2": 2.5, "rg": 1.0, "rg_fixed": 0.5, "note": "ECL82: Ua 300 V, Pa 7 W, Pg2 1.8 W, Ik 50 mA"}, "nominal": {"va": 170, "vg2": 170, "vg": -11.5, "ia": 41, "gm": 7, "rp": 15}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.81 A (Katsnelson & Larionov p. 355).",
    vaMax: 275, paMax: 8, ikMax: 60, vg2Max: 250,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.801, kg: 1119, kp: 85.81, lam: 448.2, x: 1.36, kg2: 3160 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.801, kg: 1119, kp: 85.81, lam: 448.2, x: 1.36, kg2: 3160 },
      Triode: { mu: 8.046, kg: 1713, kp: 1783, kvb: 0.00001735, x: 1.62 }
    },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true }, { pin: 2, sym: "KP", role: "Pentode cathode", isCathode: true },
      { pin: 3, sym: "G1", role: "Pentode control grid", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 8, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 9, sym: "AT", role: "Triode anode", isPlate: true }
    ]
  },
  {
    nameGost: "6Ф3П (триод)", nameWestern: "6F3P-T triode section / ECL82", commonName: "6F3P-T",
    type: "Triode-Pentode, Triode Section", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.81,
    book: {"source": "Katsnelson & Larionov 1981", "page": 355, "name": "6Ф3П", "purpose": "LF amplifiers and TV vertical sweep: triode = LF preamp, pentode = LF output", "analogs": ["ECL82"], "limits": {"va": 250, "vkh": 100, "ik": 15, "pa": 1.0, "rg": 3.0, "rg_fixed": 1.0, "note": "ECL82: Ua 300 V, Pa 0.5 W"}, "nominal": {"va": 170, "vg": -1.5, "ia": 2.5, "gm": 2.5, "rp": 30.0}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.81 A (Katsnelson & Larionov p. 355).",
    vaMax: 250, paMax: 1, ikMax: 15, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 65.72, kg: 900.7, kp: 796.3, kvb: 526, x: 1.1 } },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true }, { pin: 2, sym: "KP", role: "Pentode cathode", isCathode: true },
      { pin: 3, sym: "G1", role: "Pentode control grid", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 8, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 9, sym: "AT", role: "Triode anode", isPlate: true }
    ]
  },
  {
    nameGost: "6П3С / 6П3С-Е", nameWestern: "6P3S-E", commonName: "6P3S-E",
    type: "Beam Power Tetrode", category: "power", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.9,
    book: {"source": "Katsnelson & Larionov 1981", "page": 295, "name": "6П3С", "purpose": "LF output stages (beam tetrode)", "variants": ["6П3С-Е"], "limits": {"va": 250, "vg2": 250, "vkh": 90, "vkh_neg": 200, "ik": 90, "pa": 20.5, "pg2": 2.0, "rg": 0.15}, "nominal": {"va": 250, "vg2": 250, "vg": -14, "ia": 72, "gm": 6, "rp": 25}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.9 A (Katsnelson & Larionov p. 295).",
    vaMax: 250, paMax: 20.5, ikMax: 90, vg2Max: 250,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.362, kg: 1551, kp: 49.43, lam: 1553, x: 1.39, kg2: 5757 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.362, kg: 1551, kp: 49.43, lam: 1553, x: 1.39, kg2: 5757 },
      Triode: { mu: 7.906, kg: 1824, kp: 57.81, kvb: 4.306e-16, x: 1.49 }
    },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "A", role: "Anode", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 5, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6П27С", nameWestern: "6P27S / EL34", commonName: "6P27S",
    type: "Power Output Pentode", category: "power", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 1.5,
    book: {"source": "Katsnelson & Larionov 1981", "page": 310, "name": "6П27С", "purpose": "LF output stages (beam tetrode)", "analogs": ["EL34"], "limits": {"va": 800, "va_on": 2000, "vg2": 425, "ik": 150, "pa": 27.5, "pg2": 8, "rg": 0.25, "rg_fixed": 0.05}, "nominal": {"va": 250, "vg2": 265, "vg": -13.5, "ia": 100, "gm": 11, "rp": 15}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 1.5 A (Katsnelson & Larionov p. 310).",
    vaMax: 800, paMax: 27.5, ikMax: 150, vg2Max: 425,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 10.4, kg: 763, kp: 70.34, lam: 1252, x: 1.39, kg2: 2634 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 10.4, kg: 763, kp: 70.34, lam: 1252, x: 1.39, kg2: 2634 },
      Triode: { mu: 9.796, kg: 903.9, kp: 85.8, kvb: 0.0000236, x: 1.51 }
    },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "A", role: "Anode", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 5, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "ГУ-50", nameWestern: "GU-50 (Transmitter Pentode)", commonName: "GU-50",
    type: "Power Beam Pentode", category: "power", origin: "Soviet", socket: "Glass, no base: 8 pins (GU-50 socket)", pinCount: 8,
    vh: 12.6, ih: 0.70,
    heaterWarning: "HEATER IS 12.6V @ 0.7A (pins 4 & 8)! Do NOT use 6.3V. Pin 7 is the internal screen: ground it.",
    vaMax: 1000, paMax: 40.0, ikMax: 230, vg2Max: 300,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 5.875, kg: 674.3, kp: 24.08, lam: 4241, x: 1.23, kg2: 674.3 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 5.875, kg: 674.3, kp: 24.08, lam: 4241, x: 1.23, kg2: 674.3 },
      Triode: { mu: 5.741, kg: 506, kp: 31.42, kvb: 6.897e-112, x: 1.27 }
    },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "G2", role: "Screen Grid", isScreen: true }, { pin: 4, sym: "H", role: "Heater 12.6V", isHeater: true },
      { pin: 5, sym: "G3", role: "Suppressor Grid" }, { pin: 6, sym: "A", role: "Plate", isPlate: true },
      { pin: 7, sym: "S", role: "Internal screen", isShield: true }, { pin: 8, sym: "H", role: "Heater 12.6V", isHeater: true }
    ]
  },
  {
    nameGost: "6С4С", nameWestern: "6S4S (2A3 Octal DHT)", commonName: "6S4S",
    type: "Directly Heated Power Triode", category: "power", origin: "Soviet", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.0,
    heaterWarning: "DIRECTLY HEATED: Filament IS Cathode! Requires isolated hum-balanced supply.",
    isDHT: true,
    vaMax: 360, paMax: 15.0, ikMax: 65, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 4.176, kg: 1243, kp: 66.96, kvb: 186.5, x: 1.34 } },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "F+", role: "Filament / Cathode (+)", isHeater: true, isCathode: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true }, { pin: 4, sym: "NC", role: "No Connection" },
      { pin: 5, sym: "G", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "F-", role: "Filament / Cathode (-)", isHeater: true, isCathode: true }, { pin: 8, sym: "NC", role: "No Connection" }
    ]
  },
  // ---------------- Power Output Western ----------------
  {
    nameGost: "EL84 / 6BQ5", nameWestern: "EL84 / 6BQ5 / 7189", commonName: "EL84",
    type: "Power Output Pentode", category: "power", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.76,
    heaterWarning: "Pins 4 & 5: 6.3V @ 0.76A.",
    vaMax: 300, paMax: 12.0, ikMax: 65, vg2Max: 300,
    isFavorite: true,
    koren: {
      Pentode: { vk: 31.41, ks: 1.077, mu: 19.1, kg: 531.3, kp: 255.8, lam: 1575, x: 1.37, kg2: 2001 },
      Ultralinear: { vk: 31.41, ks: 1.077, mu: 19.1, kg: 531.3, kp: 255.8, lam: 1575, x: 1.37, kg2: 2001 },
      Triode: { mu: 18.43, kg: 550.6, kp: 1260, kvb: 47.44, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode & G3", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "A", role: "Plate", isPlate: true }, { pin: 8, sym: "NC", role: "No Connection" },
      { pin: 9, sym: "G2", role: "Screen Grid", isScreen: true }
    ]
  },
  {
    nameGost: "EL34 / 6CA7", nameWestern: "EL34 / 6CA7", commonName: "EL34",
    type: "Power Output Pentode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.50,
    heaterWarning: "Heater draws 1.5A @ 6.3V (Pins 2 & 7).",
    vaMax: 800, paMax: 25.0, ikMax: 150, vg2Max: 425,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 11, kg: 555.5, kp: 43.98, lam: 1250, x: 1.35, kg2: 1348 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 11, kg: 555.5, kp: 43.98, lam: 1250, x: 1.35, kg2: 1348 },
      Triode: { mu: 10.34, kg: 618.3, kp: 47.78, kvb: 0.000008026, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "G3", role: "Suppressor Grid 3" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "KT88 / 6550", nameWestern: "KT88 / 6550A", commonName: "KT88",
    type: "Kinkless Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.60,
    heaterWarning: "High current: 1.6A @ 6.3V. Plate voltage up to 800V.",
    vaMax: 800, paMax: 42.0, ikMax: 230, vg2Max: 600,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.024, kg: 780.2, kp: 67.6, lam: 1851, x: 1.36, kg2: 4000 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.024, kg: 780.2, kp: 67.6, lam: 1851, x: 1.36, kg2: 4000 },
      Triode: { mu: 7.71, kg: 900.5, kp: 80.05, kvb: 0.00001537, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "Metal Base" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate (HV!)", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "300B", nameWestern: "300B (Western Electric Legend)", commonName: "300B",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 5.0, ih: 1.20,
    heaterWarning: "FILAMENT IS 5.0V @ 1.2A! Directly heated cathode. NEVER apply 6.3V!",
    isDHT: true,
    vaMax: 450, paMax: 40.0, ikMax: 100, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 3.988, kg: 1321, kp: 70.4, kvb: 160.1, x: 1.38 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament / Cathode (+)", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate (HV!)", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament / Cathode (-)", isHeater: true, isCathode: true }
    ]
  },
  // ---------------- Rectifiers ----------------
  {
    nameGost: "5Ц4С", nameWestern: "5Ts4S", commonName: "5Ts4S",
    type: "Full-Wave Vacuum Rectifier", category: "rectifier", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 5, ih: 2,
    book: {"source": "Katsnelson & Larionov 1981", "page": 73, "name": "5Ц4С", "purpose": "", "limits": {"v_inverse": 1350, "i_rect_ma": 62, "i_peak_ma": 375}, "test": {"ia_min": 300, "va": 50}, "rectified": {"ma_min": 122, "conditions": "Ua 500 V, Rn 4.7 kΩ, C 4 µF"}},
    heaterWarning: "Heater pins 2 & 8: 5 V @ 2 A; indirectly heated, the cathode joined to heater pin 8 inside, so pin 8 carries the B+ output (Katsnelson & Larionov p. 73).",
    // the book's 62 mA is per anode: the tube delivers 125 mA (its own test: 122 mA at 500 V into 4.7 kΩ),
    // as the other rectifiers here are rated, on the total
    vaMax: 500, paMax: 0, ikMax: 125, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 6, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 8, sym: "K_H", role: "Cathode / heater, B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "5Ц3С", nameWestern: "5Ts3S", commonName: "5Ts3S",
    type: "Heavy Full-Wave Rectifier", category: "rectifier", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 5, ih: 3,
    book: {"source": "Katsnelson & Larionov 1981", "page": 72, "name": "5Ц3С", "purpose": "", "limits": {"v_inverse": 1700, "i_rect_ma": 250, "i_peak_ma": 750}, "test": {"ia_min": 225, "va": 75}, "rectified": {"ma_min": 230, "conditions": "Ua 500 V, Rn 2 kΩ, C 4 µF"}},
    heaterWarning: "Filament pins 2 & 8: 5 V @ 3 A; the filament is the cathode, so pins 2 & 8 carry the B+ output (Katsnelson & Larionov p. 72). Directly heated.",
    vaMax: 500, paMax: 0, ikMax: 250, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 80, kp: 30, kvb: 8, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "F", role: "Filament", isHeater: true }, { pin: 4, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 6, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 8, sym: "F", role: "Filament", isHeater: true }
    ]
  },
  {
    nameGost: "5AR4 / GZ34", nameWestern: "5AR4 / GZ34 (High Efficiency)", commonName: "GZ34",
    type: "Full-Wave Indirectly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 1.9,
    heaterWarning: "5.0V @ 1.9A. Slow soft-start B+ ramp.",
    vaMax: 550, paMax: 0, ikMax: 250, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 65, kp: 25, kvb: 6, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "H", role: "Heater 5V", isHeater: true },
      { pin: 3, sym: "NC", role: "No Connection" }, { pin: 4, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "NC", role: "No Connection" }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "NC", role: "No Connection" }, { pin: 8, sym: "K_H", role: "Cathode / B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  // ---------------- Additional Small-Signal Soviet (GOST) ----------------
  {
    nameGost: "6Н9С", nameWestern: "6N9S", commonName: "6N9S",
    type: "Dual High-Mu Octal Triode", category: "small_signal", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 7 & 8: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 150).",
    book: {"source": "Katsnelson & Larionov 1981", "page": 150, "name": "6Н9С", "purpose": "LF voltage amplifier", "limits": {"va": 275, "vkh": 100, "pa": 1.1, "rg": 0.5}, "nominal": {"va": 250, "vg": -2, "ia": 2.3, "gm": 1.7, "rp": 41.2}},
    vaMax: 275, paMax: 1.1, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 70.03, kg: 1594, kp: 442.7, kvb: 509.3, x: 1.26 } },
    pinout: [
      { pin: 1, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 2, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 5, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н7С", nameWestern: "6N7S", commonName: "6N7S",
    type: "Dual Common-Cathode Triode", category: "small_signal", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.81, heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.81 A (Katsnelson & Larionov p. 148).",
    book: {"source": "Katsnelson & Larionov 1981", "page": 148, "name": "6Н7С", "purpose": "LF voltage amplifier", "limits": {"va": 300, "vkh": 100, "pa": 2.75, "pa_note": "5.5 W for the bulb"}, "nominal": {"va": 300, "vg": -6, "ia": 3.375, "gm": 1.7, "rp": 20.6}},
    vaMax: 300, paMax: 2.75, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 34.73, kg: 2184, kp: 806.2, kvb: 401, x: 1.34 } },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 4, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 5, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 6, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С3П", nameWestern: "6S3P", commonName: "6S3P",
    type: "Single High-Gm Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 87). Gm = 19.5 mA/V. Excellent phono input tube.",
    book: {"source": "Katsnelson & Larionov 1981", "page": 87, "name": "6С3П", "purpose": "HF voltage amplifier (grounded cathode)", "variants": ["6С3П-ЕВ", "6С3П-ДР"], "limits": {"va": 160, "va_cutoff": 330, "vg_neg": 100, "vkh": 100, "ik": 35, "pa": 3, "rg": 1.0}, "nominal": {"va": 150, "vg": -1.6, "vg_from_rk": 100, "ia": 16, "gm": 19.5, "rp": 2.56}},
    vaMax: 160, paMax: 3, ikMax: 35, vg2Max: 0,
    koren: { Triode: { mu: 53.7, kg: 164.5, kp: 476.6, kvb: 85.32, x: 1.51 } },
    pinout: [
      { pin: 2, sym: "G", role: "Grid", isGrid: true }, { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "K", role: "Cathode", isCathode: true }, { pin: 7, sym: "K", role: "Cathode", isCathode: true },
      { pin: 8, sym: "K", role: "Cathode", isCathode: true }, { pin: 9, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6С4П", nameWestern: "6S4P", commonName: "6S4P",
    type: "Single High-Gm Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 87). Gm = 19.5 mA/V. The 6S3P with a grounded-grid pinout: grid on pins 1, 2, 7 & 8, cathode on 3 & 6.",
    book: {"source": "Katsnelson & Larionov 1981", "page": 87, "name": "6С3П", "purpose": "HF voltage amplifier (grounded cathode)", "variants": ["6С3П-ЕВ", "6С3П-ДР"], "limits": {"va": 160, "va_cutoff": 330, "vg_neg": 100, "vkh": 100, "ik": 35, "pa": 3, "rg": 1.0}, "nominal": {"va": 150, "vg": -1.6, "vg_from_rk": 100, "ia": 16, "gm": 19.5, "rp": 2.56}},
    vaMax: 160, paMax: 3, ikMax: 35, vg2Max: 0,
    koren: { Triode: { mu: 53.7, kg: 164.5, kp: 476.6, kvb: 85.32, x: 1.51 } },
    pinout: [
      { pin: 1, sym: "G", role: "Grid", isGrid: true }, { pin: 2, sym: "G", role: "Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "G", role: "Grid", isGrid: true }, { pin: 8, sym: "G", role: "Grid", isGrid: true },
      { pin: 9, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6С19П", nameWestern: "6S19P", commonName: "6S19P",
    type: "Single Power Triode", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 1, heaterWarning: "Heater pins 4 & 5: 6.3 V @ 1 A (Katsnelson & Larionov p. 97). Internal Rp ~ 300 Ohms!",
    book: {"source": "Katsnelson & Larionov 1981", "page": 97, "name": "6С19П", "purpose": "series regulator in voltage stabilisers", "variants": ["6С19П-В", "6С19П-ВР"], "limits": {"va": 350, "va_on": 500, "vkh": 250, "ia": 140, "pa": 11, "pa_note": "11 W at Ua ≤ 200 V, 7 W above", "rg": 0.5}, "nominal": {"va": 110, "vg": -7, "ia": 95, "gm": 7.5, "rp": 0.4}},
    vaMax: 350, paMax: 11, ikMax: 140, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 3.649, kg: 5814, kp: 89.92, kvb: 79.57, x: 1.8 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "G", role: "Grid", isGrid: true },
      { pin: 3, sym: "A", role: "Anode", isPlate: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "G", role: "Grid", isGrid: true }, { pin: 8, sym: "A", role: "Anode", isPlate: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  // ---------------- Additional Small-Signal Western ----------------
  {
    nameGost: "12AT7 / ECC81", nameWestern: "12AT7 / ECC81 / 6201", commonName: "12AT7",
    type: "Dual High-Gm Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.15, heaterWarning: "Pins 4-5: 12.6V, Pin 9: Center tap for 6.3V.",
    hasPin9CenterTap: true,
    vaMax: 300, paMax: 2.5, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 65.76, kg: 407.2, kp: 568.4, kvb: 7675, x: 1.13 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true }, { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "12AY7", nameWestern: "12AY7 / 6072", commonName: "12AY7",
    type: "Dual Audio Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.15, heaterWarning: "Dual 12.6V / 6.3V heater system.",
    hasPin9CenterTap: true,
    vaMax: 300, paMax: 1.5, ikMax: 12, vg2Max: 0,
    koren: { Triode: { mu: 44.04, kg: 1411, kp: 266, kvb: 291.6, x: 1.23 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true }, { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "6SL7-GT", nameWestern: "6SL7-GT (High-Mu Octal)", commonName: "6SL7GT",
    type: "Dual High-Mu Octal Triode", category: "small_signal", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 0.30, heaterWarning: "Octal pins 7 & 8: 6.3V @ 0.3A.",
    vaMax: 300, paMax: 1.0, ikMax: 8, vg2Max: 0,
    koren: { Triode: { mu: 68.98, kg: 1624, kp: 442.1, kvb: 478.8, x: 1.22 } },
    pinout: [
      { pin: 1, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 2, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 3, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 4, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 5, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "WE417A / 5842", nameWestern: "WE417A / 5842 (Planar Triode)", commonName: "WE417A",
    type: "Single High-Gm Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.30, heaterWarning: "Heater pins 3 & 9: 6.3 V @ 0.3 A (RCA 5842, basing 9V). Western Electric gold grid planar triode.",
    vaMax: 200, paMax: 4.5, ikMax: 35, vg2Max: 0,
    koren: { Triode: { mu: 44.04, kg: 111.7, kp: 349.2, kvb: 100, x: 1.35 } },
    pinout: [
      { pin: 1, sym: "A", role: "Plate", isPlate: true }, { pin: 2, sym: "NC", role: "No connection" },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "G", role: "Grid", isGrid: true }, { pin: 6, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "G", role: "Grid", isGrid: true }, { pin: 8, sym: "G", role: "Grid", isGrid: true },
      { pin: 9, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  // ---------------- Additional Power Soviet (GOST) ----------------
  {
    nameGost: "6П1П", nameWestern: "6P1P", commonName: "6P1P",
    type: "Beam Power Tetrode", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.5, heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.5 A (Katsnelson & Larionov p. 293).",
    book: {"source": "Katsnelson & Larionov 1981", "page": 293, "name": "6П1П", "purpose": "LF output stages", "variants": ["6П1П-ЕВ"], "limits": {"va": 250, "vg2": 250, "vkh": 100, "ik": 70, "pa": 12, "pg2": 2.5, "rg": 0.5}, "nominal": {"va": 250, "vg2": 250, "vg": -12.5, "ia": 45, "gm": 4.9, "rp": 42.5}},
    vaMax: 250, paMax: 12, ikMax: 70, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 10.02, kg: 1565, kp: 133.8, lam: 1664, x: 1.36, kg2: 6014 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 10.02, kg: 1565, kp: 133.8, lam: 1664, x: 1.36, kg2: 6014 },
      Triode: { mu: 9.685, kg: 1713, kp: 8257, kvb: 13.95, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "G1", role: "Control grid", isGrid: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true },
      { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6П6С", nameWestern: "6P6S", commonName: "6P6S",
    type: "Beam Power Tetrode", category: "power", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.475, heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.475 A (Katsnelson & Larionov p. 296).",
    book: {"source": "Katsnelson & Larionov 1981", "page": 296, "name": "6П6С", "purpose": "LF output stages (beam tetrode)", "limits": {"va": 350, "vg2": 310, "vkh": 180, "pa": 13.2, "pg2": 2.2, "rg": 0.5, "rg_fixed": 0.1}, "nominal": {"va": 250, "vg2": 250, "vg": -12.5, "ia": 46, "gm": 4.1}},
    vaMax: 350, paMax: 13.2, ikMax: 0, vg2Max: 310,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 9.131, kg: 2137, kp: 52.56, lam: 2192, x: 1.4, kg2: 8535 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 9.131, kg: 2137, kp: 52.56, lam: 2192, x: 1.4, kg2: 8535 },
      Triode: { mu: 8.733, kg: 2362, kp: 60.27, kvb: 30.97, x: 1.48 }
    },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "A", role: "Anode", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 5, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6П45С", nameWestern: "6P45S (EL509 Heavy Beam Tetrode)", commonName: "6P45S",
    type: "Heavy Beam Tetrode", category: "power", origin: "Soviet", socket: "Magnoval B9D + anode top cap", pinCount: 9,
    vh: 6.3, ih: 2.50, heaterWarning: "HEAVY HEATER: 2.5A @ 6.3V. Anode top cap with up to 600V!",
    vaMax: 400, paMax: 35.0, ikMax: 500, vg2Max: 300,
    isFavorite: true,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 5.5, kg: 149.3, kp: 30, lam: 1454, x: 1.35, kg2: 596.8 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 5.5, kg: 149.3, kp: 30, lam: 1454, x: 1.35, kg2: 596.8 },
      Triode: { mu: 5.187, kg: 188.9, kp: 33.45, kvb: 19.2, x: 1.46 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 2, sym: "G3", role: "Beam plates" },
      { pin: 3, sym: "G2", role: "Screen Grid", isScreen: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 7, sym: "G3", role: "Beam plates" }, { pin: 8, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6П42С", nameWestern: "6P42S (TV line-output beam tetrode)", commonName: "6P42S",
    type: "Beam Power Tetrode", category: "power", origin: "Soviet", socket: "Magnoval B9D + anode top cap", pinCount: 9,
    vh: 6.3, ih: 2.1, heaterWarning: "HEAVY HEATER: pins 4 & 5, 6.3V @ 2.1A. Anode on the top cap. A TV line-output tube: the handbook gives pulse test points only, no audio operating point.",
    vaMax: 400, paMax: 35, ikMax: 500, vg2Max: 300,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 3.847, kg: 1843, kp: 28.87, lam: 1186, x: 1.8, kg2: 7095 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 3.847, kg: 1843, kp: 28.87, lam: 1186, x: 1.8, kg2: 7095 },
      Triode: { mu: 3.839, kg: 1405, kp: 30.73, kvb: 5.93e-8, x: 1.8 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode & beam plates", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 7, sym: "G2", role: "Screen Grid", isScreen: true }, { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true },
      { pin: 9, sym: "NC", role: "No Connection" }, { pin: "cap", sym: "A", role: "Anode (top cap)", isPlate: true }
    ]
  },
  {
    nameGost: "6П44С", nameWestern: "6P44S (TV line-output beam tetrode)", commonName: "6P44S",
    type: "Beam Power Tetrode", category: "power", origin: "Soviet", socket: "Noval B9A + anode top cap", pinCount: 9,
    vh: 6.3, ih: 1.35, heaterWarning: "Pins 4 & 5: 6.3V @ 1.35A. Anode on the top cap. A TV line-output tube: the handbook gives its test points at Ua 50 V, no audio operating point.",
    vaMax: 250, paMax: 21, ikMax: 250, vg2Max: 250,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 4.598, kg: 9816, kp: 44.19, lam: 1464, x: 1.8, kg2: 38550 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 4.598, kg: 9816, kp: 44.19, lam: 1464, x: 1.8, kg2: 38550 },
      Triode: { mu: 4.595, kg: 7680, kp: 46.38, kvb: 1.216e-11, x: 1.8 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode & beam plates", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 7, sym: "G2", role: "Screen Grid", isScreen: true }, { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true },
      { pin: 9, sym: "NC", role: "No Connection" }, { pin: "cap", sym: "A", role: "Anode (top cap)", isPlate: true }
    ]
  },
  {
    nameGost: "6С33С-В", nameWestern: "6S33S-V", commonName: "6S33S-V",
    type: "Giant Low-Rp Triode", category: "power", origin: "Soviet", socket: "Glass, no base (fig. 11С): 7 pins", pinCount: 7,
    vh: 12.6, ih: 3.2, heaterWarning: "Heater in two halves, pins 1 & 2 and 6 & 7: 12.6 V with the halves in series, 6.3 V in parallel (Katsnelson & Larionov p. 106). Internal Rp ~ 80 Ohms.",
    book: {"source": "Katsnelson & Larionov 1981", "page": 106, "name": "6С33С", "purpose": "series regulator in voltage stabilisers", "variants": ["6С33С-В", "6С33С-ВР"], "limits": {"va": 250, "va_note": "250 V above 30 W, 450 V up to 30 W, 600 V at switch-on", "vg_neg": 150, "vkh": 300, "ia": 600, "ia_note": "350 mA one cathode, 600 mA both", "pa": 60, "pa_note": "45 W one cathode, 60 W both", "rg": 0.2}, "nominal": {"va": 120, "vg": -18.9, "vg_from_rk": 35, "ia": 540, "gm": 39, "rp": 0.1}},
    vaMax: 250, paMax: 60, ikMax: 600, vg2Max: 0,
    isFavorite: true,
    koren: { Triode: { mu: 3.509, kg: 75.59, kp: 43.45, kvb: 52.33, x: 1.1 } },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "A", role: "Anode", isPlate: true },
      { pin: 5, sym: "G", role: "Grid", isGrid: true }, { pin: 6, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "ГМ-70", nameWestern: "GM-70 (Directly Heated Carbon Triode)", commonName: "GM-70",
    type: "Directly Heated Transmitter Triode", category: "power", origin: "Soviet", socket: "Special 4-pin (GM-70: 4 of 8 places on a 25 mm circle)", pinCount: 8,
    vh: 20.0, ih: 3.0, heaterWarning: "DANGER: High Voltage Plate up to 1000V! Filament is 20V @ 3.0A. Carbon graphite anode.",
    isDHT: true,
    vaMax: 1200, paMax: 125.0, ikMax: 200, vg2Max: 0,
    koren: { Triode: { mu: 6.171, kg: 1064, kp: 88.86, kvb: 220, x: 1.35 } },
    pinout: [
      { pin: 2, sym: "F+", role: "Filament (+)", isHeater: true, isCathode: true },
      { pin: 3, sym: "F-", role: "Filament (-)", isHeater: true, isCathode: true },
      { pin: 5, sym: "A", role: "Plate (1000V+)", isPlate: true },
      { pin: 7, sym: "G", role: "Control Grid", isGrid: true }
    ]
  },
  // ---------------- Additional Power Western ----------------
  {
    nameGost: "6V6-GT", nameWestern: "6V6-GT (Beam Power Tetrode)", commonName: "6V6GT",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 0.45, heaterWarning: "Octal Pins 2 & 7: 6.3V @ 0.45A.",
    vaMax: 350, paMax: 14.0, ikMax: 60, vg2Max: 310,
    koren: {
      Pentode: { vk: 37.51, ks: 0.5649, mu: 10.64, kg: 2783, kp: 28.12, lam: 2192, x: 1.57, kg2: 10780 },
      Ultralinear: { vk: 37.51, ks: 0.5649, mu: 10.64, kg: 2783, kp: 28.12, lam: 2192, x: 1.57, kg2: 10780 },
      Triode: { mu: 10.42, kg: 3086, kp: 28.16, kvb: 28.28, x: 1.66 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6L6-GC / 5881", nameWestern: "6L6-GC / 5881", commonName: "6L6GC",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 0.90, heaterWarning: "Octal pins 2 & 7: 6.3V @ 0.9A.",
    vaMax: 500, paMax: 30.0, ikMax: 110, vg2Max: 450,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.798, kg: 3006, kp: 27.43, lam: 1398, x: 1.63, kg2: 16720 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.798, kg: 3006, kp: 27.43, lam: 1398, x: 1.63, kg2: 16720 },
      Triode: { mu: 8.127, kg: 4486, kp: 27.81, kvb: 1.513e-21, x: 1.78 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate (HV!)", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "2A3", nameWestern: "2A3 (Directly Heated Triode)", commonName: "2A3",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 2.5, ih: 2.5, heaterWarning: "FILAMENT IS 2.5V @ 2.5A! Directly heated cathode. Requires high-current low-voltage supply.",
    isDHT: true,
    vaMax: 300, paMax: 15.0, ikMax: 70, vg2Max: 0,
    koren: { Triode: { mu: 4.181, kg: 1237, kp: 64.06, kvb: 181.2, x: 1.34 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament / Cathode (+)", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament / Cathode (-)", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "845", nameWestern: "845 (High-Voltage Power Triode)", commonName: "845",
    type: "Directly Heated Transmitter Triode", category: "power", origin: "Western", socket: "Jumbo 4-pin bayonet (RCA 4AZ)", pinCount: 4,
    vh: 10.0, ih: 3.25, heaterWarning: "DANGER: Plate voltage up to 1000V-1200V! Filament is 10.0V @ 3.25A.",
    isDHT: true,
    vaMax: 1250, paMax: 100.0, ikMax: 150, vg2Max: 0,
    koren: { Triode: { mu: 5.633, kg: 2715, kp: 62.12, kvb: 239.6, x: 1.36 } },
    pinout: [
      { pin: 1, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 2, sym: "F+", role: "Filament (+)", isHeater: true, isCathode: true },
      { pin: 3, sym: "A", role: "Plate (1000V+)", isPlate: true },
      { pin: 4, sym: "F-", role: "Filament (-)", isHeater: true, isCathode: true }
    ]
  },
  // ---------------- Additional Rectifiers ----------------
  {
    nameGost: "6Ц4П", nameWestern: "6Ts4P", commonName: "6Ts4P",
    type: "Full-Wave Miniature Rectifier", category: "rectifier", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.6, heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.6 A (Katsnelson & Larionov p. 75).",
    book: {"source": "Katsnelson & Larionov 1981", "page": 75, "name": "6Ц4П", "purpose": "", "variants": ["6Ц4П-ЕВ"], "limits": {"v_inverse": 1000, "vkh": 100, "vkh_neg": 400, "i_rect_ma": 75, "i_peak_ma": 300}, "test": {"ia_min": 150, "va": 50}, "rectified": {"ma_min": 75, "conditions": "Ua 350 V, Rn 5.2 kΩ, C 8 µF"}},
    vaMax: 500, paMax: 0, ikMax: 75, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 120, kp: 45, kvb: 12, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 3, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "A2", role: "Anode 2", isPlate: true }
    ]
  },
  {
    nameGost: "5U4-G", nameWestern: "5U4-G (Heavy Rectifier)", commonName: "5U4G",
    type: "Full-Wave Heavy Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 3.0, heaterWarning: "Directly heated: 5.0V @ 3.0A. B+ appears on filament pins 2 & 8.",
    vaMax: 500, paMax: 0, ikMax: 225, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 80, kp: 30, kvb: 8, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "F+", role: "Filament / B+ OUT", isHeater: true, isCathode: true },
      { pin: 3, sym: "NC", role: "No Connection" }, { pin: 4, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "NC", role: "No Connection" }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "NC", role: "No Connection" }, { pin: 8, sym: "F-", role: "Filament / B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  // ---------------- Katsnelson & Larionov 1981: further receiving tubes ----------------
  {
    nameGost: "5Ц8С", nameWestern: "5Ts8S", commonName: "5Ts8S",
    type: "Rectifier — ", category: "rectifier", origin: "Soviet", socket: "Glass, no base (fig. 9С): 5 pins", pinCount: 8,
    vh: 5, ih: 5,
    book: {"source": "Katsnelson & Larionov 1981", "page": 74, "name": "5Ц8С", "purpose": "", "limits": {"v_inverse": 1700, "i_rect_ma": 420, "i_peak_ma": 1200, "pa_w": 30, "note": "peak current printed as 1.2 мА, evidently 1.2 A"}, "test": {"ia_min": 300, "va": 75}, "rectified": {"ma_min": 400, "conditions": "Ua 500 V, Rn 1 kΩ, C 4 µF"}},
    heaterWarning: "Heater pins 1, 2 & 8: 5 V @ 5 A. Indirectly heated: the cathode is joined to heater pins 1 & 2, which carry the B+ output (datasheet; Katsnelson & Larionov p. 74).",
    vaMax: 500, paMax: 0, ikMax: 420, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "K_H", role: "Cathode / heater, B+ OUT", isHeater: true, isCathode: true }, { pin: 2, sym: "K_H", role: "Cathode / heater, B+ OUT", isHeater: true, isCathode: true },
      { pin: 4, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "5Ц9С", nameWestern: "5Ts9S", commonName: "5Ts9S",
    type: "Rectifier — ", category: "rectifier", origin: "Soviet", socket: "Glass, no base (fig. 8С): 5 pins", pinCount: 8,
    vh: 5, ih: 3,
    book: {"source": "Katsnelson & Larionov 1981", "page": 74, "name": "5Ц9С", "purpose": "", "limits": {"v_inverse": 1700, "i_rect_ma": 205, "i_peak_ma": 600, "pa_w": 12}, "test": {"ia_min": 180, "va": 75}, "rectified": {"ma_min": 190, "conditions": "Ua 500 V, Rn 22 kΩ (as printed), C 4 µF"}},
    heaterWarning: "Heater pins 1, 2 & 8: 5 V @ 3 A. Indirectly heated: the cathode is joined to heater pins 1 & 2, which carry the B+ output (datasheet; Katsnelson & Larionov p. 74).",
    vaMax: 500, paMax: 0, ikMax: 205, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "K_H", role: "Cathode / heater, B+ OUT", isHeater: true, isCathode: true }, { pin: 2, sym: "K_H", role: "Cathode / heater, B+ OUT", isHeater: true, isCathode: true },
      { pin: 4, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Ц5С", nameWestern: "6Ts5S / EZ35", commonName: "6Ts5S",
    type: "Rectifier — ", category: "rectifier", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.6,
    book: {"source": "Katsnelson & Larionov 1981", "page": 76, "name": "6Ц5С", "purpose": "", "analogs": ["EZ35"], "limits": {"v_inverse": 1100, "vkh_neg": 450, "i_rect_ma": 75}, "test": null, "rectified": {"ma_min": 70, "conditions": "Ua 400 V, Rn 5.7 kΩ, C 8 µF"}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.6 A (Katsnelson & Larionov p. 76).",
    vaMax: 500, paMax: 0, ikMax: 75, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Ц13П", nameWestern: "6Ts13P", commonName: "6Ts13P",
    type: "Rectifier — ", category: "rectifier", origin: "Soviet", socket: "Noval B9A + anode top cap", pinCount: 9,
    vh: 6.3, ih: 0.95,
    book: {"source": "Katsnelson & Larionov 1981", "page": 77, "name": "6Ц13П", "purpose": "", "limits": {"v_inverse": 1600, "i_rect_ma": 120, "i_peak_ma": 900, "pa_w": 8}, "test": {"ia_min": 70, "va": 20}, "rectified": {"ma_min": 120, "conditions": "Utr 650 V, Rn 5 kΩ, C 4 µF"}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.95 A; the cathode is joined to heater pin 5 (Katsnelson & Larionov p. 77). Anode on the top cap.",
    vaMax: 500, paMax: 0, ikMax: 120, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "K_H", role: "Cathode / heater, B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "6С1П", nameWestern: "6S1P", commonName: "6S1P",
    type: "Triode — HF voltage amplifier", category: "small_signal", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.15,
    book: {"source": "Katsnelson & Larionov 1981", "page": 81, "name": "6С1П", "purpose": "HF voltage amplifier", "limits": {"va": 275, "vkh": 90, "pa": 1.8}, "nominal": {"va": 250, "vg": -7, "ia": 6.1, "gm": 2.35, "rp": 11.6}},
    heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.15 A (Katsnelson & Larionov p. 81).",
    vaMax: 275, paMax: 1.8, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 25.02, kg: 1245, kp: 277.9, kvb: 347.3, x: 1.19 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "K", role: "Cathode", isCathode: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Anode", isPlate: true }, { pin: 6, sym: "G", role: "Grid", isGrid: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С2С", nameWestern: "6S2S", commonName: "6S2S",
    type: "Triode — LF voltage amplifier", category: "small_signal", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 0.3,
    book: {"source": "Katsnelson & Larionov 1981", "page": 85, "name": "6С2С", "purpose": "LF voltage amplifier", "limits": {"va": 330, "vg_max": 0, "vkh": 100, "ik": 20, "pa": 2.75}, "nominal": {"va": 250, "vg": -8, "ia": 9, "gm": 2.6, "rp": 7.88}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 85).",
    vaMax: 330, paMax: 2.75, ikMax: 20, vg2Max: 0,
    koren: { Triode: { mu: 20.07, kg: 1576, kp: 270.4, kvb: 309, x: 1.3 } },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "A", role: "Anode", isPlate: true },
      { pin: 5, sym: "G", role: "Grid", isGrid: true }, { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С3Б", nameWestern: "6S3B", commonName: "6S3B",
    type: "Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 5,
    vh: 6.3, ih: 0.15,
    book: {"source": "Katsnelson & Larionov 1981", "page": 86, "name": "6С3Б", "purpose": "LF voltage amplifier (subminiature)", "limits": {"va": 300, "vkh": 100, "ik": 12, "pa": 2.5}, "nominal": {"va": 270, "vg": -12.8, "vg_from_rk": 1500, "ia": 8.5, "gm": 2.2, "rp": 6.36}},
    heaterWarning: "Heater pins 2 & 3: 6.3 V @ 0.15 A (Katsnelson & Larionov p. 86).",
    vaMax: 300, paMax: 2.5, ikMax: 12, vg2Max: 0,
    koren: { Triode: { mu: 14.81, kg: 2715, kp: 239, kvb: 283, x: 1.44 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С6Б", nameWestern: "6S6B", commonName: "6S6B",
    type: "Triode — LF voltage amplifier, HF oscillator (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 5,
    vh: 6.3, ih: 0.2,
    book: {"source": "Katsnelson & Larionov 1981", "page": 91, "name": "6С6Б", "purpose": "LF voltage amplifier, HF oscillator (subminiature)", "limits": {"va": 250, "vkh": 150, "ik": 14, "pa": 1.4}, "nominal": {"va": 120, "vg": -1.98, "vg_from_rk": 220, "ia": 9, "gm": 5, "rp": 5.0}},
    heaterWarning: "Heater pins 2 & 3: 6.3 V @ 0.2 A (Katsnelson & Larionov p. 91).",
    vaMax: 250, paMax: 1.4, ikMax: 14, vg2Max: 0,
    koren: { Triode: { mu: 26.02, kg: 943.4, kp: 301.7, kvb: 263.6, x: 1.49 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С7Б", nameWestern: "6S7B", commonName: "6S7B",
    type: "Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 5,
    vh: 6.3, ih: 0.2,
    book: {"source": "Katsnelson & Larionov 1981", "page": 93, "name": "6С7Б", "purpose": "LF voltage amplifier (subminiature)", "limits": {"va": 300, "vkh": 150, "ik": 7, "pa": 1.45, "rg": 1.0}, "nominal": {"va": 250, "vg": -1.8, "vg_from_rk": 400, "ia": 4.5, "gm": 4.0, "rp": 16.2}},
    heaterWarning: "Heater pins 2 & 3: 6.3 V @ 0.2 A (Katsnelson & Larionov p. 93). The book drawing has no number on the grid lead; lead 4 is the only free lead of the 5-lead outline (fig. 3Б).",
    vaMax: 300, paMax: 1.45, ikMax: 7, vg2Max: 0,
    koren: { Triode: { mu: 70.64, kg: 1075, kp: 593.4, kvb: 278.6, x: 1.59 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С15П", nameWestern: "6S15P", commonName: "6S15P",
    type: "Triode — HF voltage amplifier", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.44,
    book: {"source": "Katsnelson & Larionov 1981", "page": 95, "name": "6С15П", "purpose": "HF voltage amplifier", "variants": ["6С15П-Е"], "limits": {"va": 150, "vkh": 100, "ik": 52, "pa": 7.8, "rg": 0.15}, "nominal": {"va": 150, "vg": -1.2, "vg_from_rk": 30, "ia": 40, "gm": 45, "rp": 1.16}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.44 A (Katsnelson & Larionov p. 95).",
    vaMax: 150, paMax: 7.8, ikMax: 52, vg2Max: 0,
    koren: { Triode: { mu: 57.01, kg: 90.38, kp: 494.6, kvb: 250.4, x: 1.65 } },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "G", role: "Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true },
      { pin: 8, sym: "G", role: "Grid", isGrid: true }, { pin: 9, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С31Б", nameWestern: "6S31B", commonName: "6S31B",
    type: "Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 8,
    vh: 6.3, ih: 0.22,
    book: {"source": "Katsnelson & Larionov 1981", "page": 103, "name": "6С31Б", "purpose": "LF voltage amplifier (subminiature)", "variants": ["6С31Б-Р", "6С31Б-ЕР"], "limits": {"va": 100, "va_note": "180 V at Pa < 1.25 W", "vkh": 200, "ik": 60, "pa": 2.5, "rg": 1.0}, "nominal": {"va": 50, "vg": 0, "ia": 40, "gm": 18, "rp": 0.944}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.22 A (Katsnelson & Larionov p. 103).",
    vaMax: 100, paMax: 2.5, ikMax: 60, vg2Max: 0,
    koren: { Triode: { mu: 17.82, kg: 197.8, kp: 252, kvb: 282.7, x: 1.33 } },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Anode", isPlate: true }, { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "G", role: "Grid", isGrid: true }
    ]
  },
  {
    nameGost: "6С32Б", nameWestern: "6S32B", commonName: "6S32B",
    type: "Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 10,
    vh: 6.3, ih: 0.165,
    book: {"source": "Katsnelson & Larionov 1981", "page": 105, "name": "6С32Б", "purpose": "LF voltage amplifier (subminiature)", "limits": {"va": 250, "vkh": 160, "ik": 10, "pa": 1.5, "rg": 2.0}, "nominal": {"va": 200, "vg": -0.998, "vg_from_rk": 285, "ia": 3.5, "gm": 3.5, "rp": 28.6}},
    heaterWarning: "Heater pins 10 & 5: 6.3 V @ 0.165 A (Katsnelson & Larionov p. 105).",
    vaMax: 250, paMax: 1.5, ikMax: 10, vg2Max: 0,
    koren: { Triode: { mu: 94.71, kg: 658.8, kp: 688.6, kvb: 337.1, x: 1.15 } },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 3, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 7, sym: "A", role: "Anode", isPlate: true },
      { pin: 10, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С34А", nameWestern: "6S34A", commonName: "6S34A",
    type: "Triode — LF voltage amplifier, HF oscillator (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 7,
    vh: 6.3, ih: 0.127,
    book: {"source": "Katsnelson & Larionov 1981", "page": 108, "name": "6С34А", "purpose": "LF voltage amplifier, HF oscillator (subminiature)", "variants": ["6С34А-В"], "limits": {"va": 200, "vkh": 150, "ik": 15, "pa": 1.1, "rg": 1.0}, "nominal": {"va": 100, "vg": -1.02, "vg_from_rk": 120, "ia": 8.5, "gm": 4.6, "rp": 5.43}},
    heaterWarning: "Heater pins 5 & 7: 6.3 V @ 0.127 A (Katsnelson & Larionov p. 108).",
    vaMax: 200, paMax: 1.1, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 26.1, kg: 1161, kp: 300.5, kvb: 264.3, x: 1.54 } },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 3, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С35А", nameWestern: "6S35A", commonName: "6S35A",
    type: "Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 7,
    vh: 6.3, ih: 0.127,
    book: {"source": "Katsnelson & Larionov 1981", "page": 110, "name": "6С35А", "purpose": "LF voltage amplifier (subminiature)", "variants": ["6С35А-В"], "limits": {"va": 300, "vkh": 150, "ik": 7, "pa": 0.9, "rg": 1.0}, "nominal": {"va": 200, "vg": -1.14, "vg_from_rk": 380, "ia": 3, "gm": 4, "rp": 17.5}},
    heaterWarning: "Heater pins 5 & 7: 6.3 V @ 0.127 A (Katsnelson & Larionov p. 110).",
    vaMax: 300, paMax: 0.9, ikMax: 7, vg2Max: 0,
    koren: { Triode: { mu: 81.61, kg: 1077, kp: 662.6, kvb: 250, x: 1.8 } },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 3, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С41С", nameWestern: "6S41S", commonName: "6S41S",
    type: "Triode — series regulator in voltage stabilisers", category: "power", origin: "Soviet", socket: "Glass, no base (fig. 7С): 7 pins", pinCount: 7,
    vh: 6.3, ih: 2.8,
    book: {"source": "Katsnelson & Larionov 1981", "page": 115, "name": "6С41С", "purpose": "series regulator in voltage stabilisers", "limits": {"va": 450, "va_on": 600, "vg_neg": 250, "vkh": 300, "ia": 310, "pa": 25, "rg": 0.2}, "nominal": {"va": 90, "vg": -9.6, "vg_from_rk": 40, "ia": 240, "gm": 19, "rp": 0.15}},
    heaterWarning: "Heater pins 1 & 7: 6.3 V @ 2.8 A (Katsnelson & Larionov p. 115).",
    vaMax: 450, paMax: 25, ikMax: 310, vg2Max: 0,
    koren: { Triode: { mu: 3.032, kg: 1076, kp: 167.1, kvb: 235.4, x: 1.62 } },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true }, { pin: 2, sym: "A", role: "Anode", isPlate: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "A", role: "Anode", isPlate: true },
      { pin: 5, sym: "G", role: "Grid", isGrid: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С46Г-В", nameWestern: "6S46G-V", commonName: "6S46G-V",
    type: "Triode — series regulator (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 11,
    vh: 6.3, ih: 0.5,
    book: {"source": "Katsnelson & Larionov 1981", "page": 119, "name": "6С46Г-В", "purpose": "series regulator (subminiature)", "limits": {"va": 250, "vkh": 150, "ik": 100, "pa": 4.5, "rg": 0.25}, "nominal": {"va": 42, "vg": -1, "ia": 60, "gm": 20, "rp": 0.35}},
    heaterWarning: "Heater pins 11 & 5: 6.3 V @ 0.5 A (Katsnelson & Larionov p. 119).",
    vaMax: 250, paMax: 4.5, ikMax: 100, vg2Max: 0,
    koren: { Triode: { mu: 7.552, kg: 388.1, kp: 192, kvb: 200.9, x: 1.61 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "G", role: "Grid", isGrid: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 9, sym: "K", role: "Cathode", isCathode: true },
      { pin: 10, sym: "G", role: "Grid", isGrid: true }, { pin: 11, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С51Н", nameWestern: "6S51N", commonName: "6S51N",
    type: "Triode — voltage amplifier, oscillator (nuvistor)", category: "small_signal", origin: "Soviet", socket: "Nuvistor", pinCount: 12,
    vh: 6.3, ih: 0.13,
    book: {"source": "Katsnelson & Larionov 1981", "page": 122, "name": "6С51Н", "purpose": "voltage amplifier, oscillator (nuvistor)", "variants": ["6С51Н-В"], "limits": {"va": 120, "vkh": 100, "ik": 15, "pa": 1.2, "rg": 1.0}, "nominal": {"va": 80, "vg": -1.3, "vg_from_rk": 130, "ia": 10, "gm": 11, "rp": 2.73}},
    heaterWarning: "Heater pins 10 & 12: 6.3 V @ 0.13 A (Katsnelson & Larionov p. 122).",
    vaMax: 120, paMax: 1.2, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 31.16, kg: 289.2, kp: 334.8, kvb: 232.8, x: 1.46 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "A", role: "Anode", isPlate: true },
      { pin: 3, sym: "A", role: "Anode", isPlate: true }, { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "G", role: "Grid", isGrid: true }, { pin: 6, sym: "G", role: "Grid", isGrid: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }, { pin: 10, sym: "H", role: "Heater", isHeater: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С52Н", nameWestern: "6S52N", commonName: "6S52N",
    type: "Triode — voltage amplifier, oscillator (nuvistor)", category: "small_signal", origin: "Soviet", socket: "Nuvistor", pinCount: 12,
    vh: 6.3, ih: 0.13,
    book: {"source": "Katsnelson & Larionov 1981", "page": 124, "name": "6С52Н", "purpose": "voltage amplifier, oscillator (nuvistor)", "variants": ["6С52Н-В"], "limits": {"va": 120, "vkh": 100, "ik": 15, "pa": 1.2, "rg": 1.0}, "nominal": {"va": 120, "vg": -1.04, "vg_from_rk": 130, "ia": 8, "gm": 10, "rp": 6.0}},
    heaterWarning: "Heater pins 10 & 12: 6.3 V @ 0.13 A (Katsnelson & Larionov p. 124).",
    vaMax: 120, paMax: 1.2, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 59.17, kg: 251.7, kp: 502.4, kvb: 334.8, x: 1.29 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "A", role: "Anode", isPlate: true },
      { pin: 3, sym: "A", role: "Anode", isPlate: true }, { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 5, sym: "G", role: "Grid", isGrid: true }, { pin: 6, sym: "G", role: "Grid", isGrid: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }, { pin: 10, sym: "H", role: "Heater", isHeater: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6С56П", nameWestern: "6S56P", commonName: "6S56P",
    type: "Triode — series regulator in voltage stabilisers", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 1,
    book: {"source": "Katsnelson & Larionov 1981", "page": 127, "name": "6С56П", "purpose": "series regulator in voltage stabilisers", "limits": {"va": 350, "va_note": "350 V up to 7 W, 200 V above 7 W, 700 V at switch-on", "vg_neg": 250, "vkh": 250, "ia": 140, "pa": 11, "rg": 0.5}, "nominal": {"va": 110, "vg": -7, "ia": 95, "gm": 8.5, "rp": 0.35}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 1 A (Katsnelson & Larionov p. 127).",
    vaMax: 350, paMax: 11, ikMax: 140, vg2Max: 0,
    koren: { Triode: { mu: 4.003, kg: 4595, kp: 167.8, kvb: 120.9, x: 1.8 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true }, { pin: 2, sym: "G", role: "Grid", isGrid: true },
      { pin: 3, sym: "A", role: "Anode", isPlate: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "G", role: "Grid", isGrid: true }, { pin: 8, sym: "A", role: "Anode", isPlate: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6С66П", nameWestern: "6S66P", commonName: "6S66P",
    type: "Triode — output stages, 0-20 MHz", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.9,
    book: {"source": "Katsnelson & Larionov 1981", "page": 136, "name": "6С66П", "purpose": "output stages, 0-20 MHz", "limits": {"va": 260, "va_cutoff": 500, "vg_neg": 100, "vkh": 500, "ik": 300, "pa": 16, "pa_note": "22 W for under 2 h, 16 W continuous", "rg": 0.1}, "nominal": {"va": 150, "vg": -9.0, "vg_from_rk": 120, "ia": 75, "gm": 24.5, "rp": 0.449}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.9 A (Katsnelson & Larionov p. 136).",
    vaMax: 260, paMax: 16, ikMax: 300, vg2Max: 0,
    koren: { Triode: { mu: 11.36, kg: 205.3, kp: 216.9, kvb: 269.8, x: 1.41 } },
    pinout: [
      { pin: 2, sym: "G", role: "Grid", isGrid: true }, { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6Н3П", nameWestern: "6N3P / 6CC42", commonName: "6N3P",
    type: "Double Triode — voltage amplifier, HF oscillator", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.35,
    book: {"source": "Katsnelson & Larionov 1981", "page": 142, "name": "6Н3П", "purpose": "voltage amplifier, HF oscillator", "variants": ["6Н3П-И", "6Н3П-Е", "6Н3П-ДР"], "analogs": ["6CC42"], "limits": {"va": 300, "vkh": 100, "ik": 18, "pa": 1.5, "rg": 1.0}, "nominal": {"va": 150, "vg": -2, "ia": 8.75, "gm": 5.9, "rp": 5.76}},
    heaterWarning: "Heater pins 1 & 9: 6.3 V @ 0.35 A (Katsnelson & Larionov p. 142).",
    vaMax: 300, paMax: 1.5, ikMax: 18, vg2Max: 0,
    koren: { Triode: { mu: 35.77, kg: 750.4, kp: 361.8, kvb: 267.1, x: 1.51 } },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true }, { pin: 2, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 3, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 4, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "S", role: "Internal shield", isShield: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 9, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н13С", nameWestern: "6N13S", commonName: "6N13S",
    type: "Double Triode — series regulator in voltage stabilisers", category: "power", origin: "Soviet", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 2.5,
    book: {"source": "Katsnelson & Larionov 1981", "page": 151, "name": "6Н13С", "purpose": "series regulator in voltage stabilisers", "limits": {"va": 250, "va_on": 500, "vkh": 300, "ia": 130, "pa": 13, "rg": 1.0}, "nominal": {"va": 90, "vg": -30, "ia": 80, "gm": 5.5, "rp": 0.46}},
    heaterWarning: "Heater pins 7 & 8: 6.3 V @ 2.5 A (Katsnelson & Larionov p. 151).",
    vaMax: 250, paMax: 13, ikMax: 130, vg2Max: 0,
    koren: { Triode: { mu: 2.378, kg: 714.9, kp: 165.2, kvb: 5104, x: 1.26 } },
    pinout: [
      { pin: 1, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 2, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 5, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н15П", nameWestern: "6N15P / ECC91 / 6CC31", commonName: "6N15P",
    type: "Double Triode — LF voltage amplifier, HF oscillator (common cathode)", category: "small_signal", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.45,
    book: {"source": "Katsnelson & Larionov 1981", "page": 154, "name": "6Н15П", "purpose": "LF voltage amplifier, HF oscillator (common cathode)", "analogs": ["ECC91", "6CC31"], "limits": {"va": 330, "vkh": 100, "pa": 1.6, "rg": 0.1}, "nominal": {"va": 100, "vg": -0.45, "vg_from_rk": 50, "ia": 9, "gm": 5.6, "rp": 6.79}},
    heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.45 A (Katsnelson & Larionov p. 154).",
    vaMax: 330, paMax: 1.6, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 38.46, kg: 632.6, kp: 378.2, kvb: 297.7, x: 1.36 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 2, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 6, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Н16Б", nameWestern: "6N16B", commonName: "6N16B",
    type: "Double Triode — LF voltage amplifier, HF oscillator (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 8,
    vh: 6.3, ih: 0.4,
    book: {"source": "Katsnelson & Larionov 1981", "page": 156, "name": "6Н16Б", "purpose": "LF voltage amplifier, HF oscillator (subminiature)", "variants": ["6Н16Б-В", "6Н16Б-ВИ", "6Н16Б-ВР", "6Н16Б-И", "6Н16Г-ВИР"], "limits": {"va": 200, "vkh": 150, "ik": 14, "pa": 0.9, "rg": 1.0}, "nominal": {"va": 100, "vg": -2.05, "vg_from_rk": 325, "ia": 6.3, "gm": 5, "rp": 5.0}},
    heaterWarning: "Heater pins 4 & 8: 6.3 V @ 0.4 A (Katsnelson & Larionov p. 156).",
    vaMax: 200, paMax: 0.9, ikMax: 14, vg2Max: 0,
    koren: { Triode: { mu: 26.07, kg: 755.4, kp: 304.2, kvb: 242.6, x: 1.47 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 2, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 3, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н17Б", nameWestern: "6N17B", commonName: "6N17B",
    type: "Double Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 8,
    vh: 6.3, ih: 0.4,
    book: {"source": "Katsnelson & Larionov 1981", "page": 158, "name": "6Н17Б", "purpose": "LF voltage amplifier (subminiature)", "variants": ["6Н17Б-В", "6Н17Б-ВР"], "limits": {"va": 250, "vkh": 150, "ik": 10, "pa": 0.9, "rg": 1.0}, "nominal": {"va": 200, "vg": -1.07, "vg_from_rk": 325, "ia": 3.3, "gm": 3.8, "rp": 19.7}},
    heaterWarning: "Heater pins 4 & 8: 6.3 V @ 0.4 A (Katsnelson & Larionov p. 158).",
    vaMax: 250, paMax: 0.9, ikMax: 10, vg2Max: 0,
    koren: { Triode: { mu: 81.34, kg: 1035, kp: 647.6, kvb: 272, x: 1.63 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 2, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 3, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н18Б", nameWestern: "6N18B", commonName: "6N18B",
    type: "Double Triode — LF voltage amplifier, HF oscillator (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 8,
    vh: 6.3, ih: 0.33,
    book: {"source": "Katsnelson & Larionov 1981", "page": 160, "name": "6Н18Б", "purpose": "LF voltage amplifier, HF oscillator (subminiature)", "variants": ["6Н18Б-В"], "limits": {"va": 200, "vkh": 150, "ik": 12, "pa": 0.9, "rg": 1.0}, "nominal": {"va": 100, "vg": -2.05, "vg_from_rk": 325, "ia": 6.3, "gm": 5, "rp": 4.6}},
    heaterWarning: "Heater pins 4 & 8: 6.3 V @ 0.33 A (Katsnelson & Larionov p. 160).",
    vaMax: 200, paMax: 0.9, ikMax: 12, vg2Max: 0,
    koren: { Triode: { mu: 24.95, kg: 940.9, kp: 294.2, kvb: 210.5, x: 1.6 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 2, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 3, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 7, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н21Б", nameWestern: "6N21B", commonName: "6N21B",
    type: "Double Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 10,
    vh: 6.3, ih: 0.395,
    book: {"source": "Katsnelson & Larionov 1981", "page": 162, "name": "6Н21Б", "purpose": "LF voltage amplifier (subminiature)", "limits": {"va": 250, "vkh": 200, "ik": 10, "pa": 1.0, "rg": 2.0}, "nominal": {"va": 200, "vg": -1.16, "vg_from_rk": 330, "ia": 3.5, "gm": 3.8, "rp": 21.6}},
    heaterWarning: "Heater pins 10 & 5: 6.3 V @ 0.395 A (Katsnelson & Larionov p. 162).",
    vaMax: 250, paMax: 1, ikMax: 10, vg2Max: 0,
    koren: { Triode: { mu: 83.62, kg: 768.5, kp: 658.1, kvb: 296.2, x: 1.38 } },
    pinout: [
      { pin: 1, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 2, sym: "S", role: "Internal shield", isShield: true },
      { pin: 3, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 4, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 8, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 9, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 10, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Н28Б-В", nameWestern: "6N28B-V", commonName: "6N28B-V",
    type: "Double Triode — LF voltage amplifier, oscillator (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 9,
    vh: 6.3, ih: 0.247,
    book: {"source": "Katsnelson & Larionov 1981", "page": 172, "name": "6Н28Б-В", "purpose": "LF voltage amplifier, oscillator (subminiature)", "limits": {"va": 150, "vkh": 150, "ik": 10, "pa": 0.9, "rg": 2.0}, "nominal": {"va": 50, "vg": -1, "ia": 7, "gm": 6.75, "rp": 3.26}},
    heaterWarning: "Heater pins 3 & 8: 6.3 V @ 0.247 A (Katsnelson & Larionov p. 172).",
    vaMax: 150, paMax: 0.9, ikMax: 10, vg2Max: 0,
    koren: { Triode: { mu: 22.19, kg: 410.7, kp: 282.2, kvb: 313.6, x: 1.34 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 2, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 5, sym: "S", role: "Internal shield", isShield: true }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true },
      { pin: 9, sym: "G2", role: "Grid 2", isGrid: true }
    ]
  },
  {
    nameGost: "6Н30П-ДР", nameWestern: "6N30P-DR", commonName: "6N30P-DR",
    type: "Double Triode — pulse circuits", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.825,
    book: {"source": "Katsnelson & Larionov 1981", "page": 174, "name": "6Н30П-ДР", "purpose": "pulse circuits", "limits": {"va": 250, "va_cutoff": 1050, "vkh": 400, "ik": 100, "pa": 4.0, "rg": 0.3}, "nominal": {"va": 80, "vg": -2.24, "vg_from_rk": 56, "ia": 40, "gm": 18, "rp": 0.833}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.825 A (Katsnelson & Larionov p. 174).",
    vaMax: 250, paMax: 4, ikMax: 100, vg2Max: 0,
    koren: { Triode: { mu: 15.26, kg: 237.9, kp: 240.1, kvb: 269.9, x: 1.4 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6Н33Б", nameWestern: "6N33B", commonName: "6N33B",
    type: "Double Triode — LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 10,
    vh: 6.3, ih: 0.395,
    book: {"source": "Katsnelson & Larionov 1981", "page": 178, "name": "6Н33Б", "purpose": "LF voltage amplifier (subminiature)", "limits": {"va": 200, "vkh": 200, "ik": 6, "pa": 1.0, "rg": 2.0}, "nominal": {"va": 100, "vg": -1.35, "vg_from_rk": 1500, "ia": 0.9, "gm": 2, "rp": 35.0}},
    heaterWarning: "Heater pins 10 & 5: 6.3 V @ 0.395 A (Katsnelson & Larionov p. 178).",
    vaMax: 200, paMax: 1, ikMax: 6, vg2Max: 0,
    koren: { Triode: { mu: 67.88, kg: 698.9, kp: 479.5, kvb: 5006, x: 1.28 } },
    pinout: [
      { pin: 1, sym: "K1", role: "Cathode 1", isCathode: true }, { pin: 2, sym: "S", role: "Internal shield", isShield: true },
      { pin: 3, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 4, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 8, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 9, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 10, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Э5П", nameWestern: "6E5P", commonName: "6E5P",
    type: "Pentode / Beam Tetrode — wideband HF output stages, pulse (6Э5П-И)", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.6,
    book: {"source": "Katsnelson & Larionov 1981", "page": 180, "name": "6Э5П", "purpose": "wideband HF output stages, pulse (6Э5П-И)", "variants": ["6Э5П-И"], "limits": {"va": 250, "va_cutoff": 470, "vg2": 250, "vkh": 100, "ik": 100, "pa": 8.3, "pg2": 2.3, "rg": 0.5}, "nominal": {"va": 150, "vg2": 150, "vg": -1.44, "vg_from_rk": 30, "ia": 43, "gm": 30.5, "rp": 8}},
    heaterWarning: "Heater pins 1 & 6: 6.3 V @ 0.6 A (Katsnelson & Larionov p. 180).",
    vaMax: 250, paMax: 8.3, ikMax: 100, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 45.4, kg: 199.1, kp: 236.5, lam: 200.3, x: 1.41, kg2: 388.9 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 45.4, kg: 199.1, kp: 236.5, lam: 200.3, x: 1.41, kg2: 388.9 },
      Triode: { mu: 40.96, kg: 188.1, kp: 139.1, kvb: 1.714e-30, x: 1.8 }
    },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true }, { pin: 2, sym: "A", role: "Anode", isPlate: true },
      { pin: 4, sym: "K", role: "Cathode", isCathode: true }, { pin: 5, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 6, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 9, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Э6П-Е", nameWestern: "6E6P-E", commonName: "6E6P-E",
    type: "Pentode / Beam Tetrode — wideband HF output stages", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.61,
    book: {"source": "Katsnelson & Larionov 1981", "page": 182, "name": "6Э6П-Е", "purpose": "wideband HF output stages", "variants": ["6Э6П-ДР"], "limits": {"va": 150, "va_cutoff": 285, "vg2": 150, "vkh": 100, "ik": 70, "pa": 8.25, "pg2": 2.1}, "nominal": {"va": 150, "vg2": 150, "vg": -1.62, "vg_from_rk": 30, "ia": 44, "gm": 29.5, "rp": 15, "ig2": 10}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.61 A (Katsnelson & Larionov p. 182).",
    vaMax: 150, paMax: 8.25, ikMax: 70, vg2Max: 150,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 41.77, kg: 154.8, kp: 226.1, lam: 523, x: 1.4, kg2: 259.5 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 41.77, kg: 154.8, kp: 226.1, lam: 523, x: 1.4, kg2: 259.5 },
      Triode: { mu: 50.04, kg: 97.82, kp: 104.7, kvb: 56.55, x: 1.56 }
    },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 8, sym: "S", role: "Internal shield", isShield: true },
      { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6Ж1П", nameWestern: "6Zh1P / EF95 / 6F32", commonName: "6Zh1P",
    type: "Pentode / Beam Tetrode — HF voltage amplifier", category: "small_signal", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.17,
    book: {"source": "Katsnelson & Larionov 1981", "page": 203, "name": "6Ж1П", "purpose": "HF voltage amplifier", "variants": ["6Ж1П-ЕВ", "6Ж1П-ЕР"], "analogs": ["EF95", "6F32"], "limits": {"va": 200, "va_cutoff": 225, "vg2": 150, "vkh": 120, "ik": 20, "pa": 1.8, "pg2": 0.55, "rg": 1.0}, "nominal": {"va": 120, "vg2": 120, "vg": -1.65, "vg_from_rk": 200, "ia": 7.35, "gm": 5.15, "rp": 300}},
    heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.17 A (Katsnelson & Larionov p. 203).",
    vaMax: 200, paMax: 1.8, ikMax: 20, vg2Max: 150,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 33.95, kg: 699.4, kp: 194.9, lam: 2859, x: 1.4, kg2: 3160 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 33.95, kg: 699.4, kp: 194.9, lam: 2859, x: 1.4, kg2: 3160 },
      Triode: { mu: 32.92, kg: 673.5, kp: 218.4, kvb: 0.00001659, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 2, sym: "K", role: "Cathode", isCathode: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Anode", isPlate: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Ж3П", nameWestern: "6Zh3P / EF96", commonName: "6Zh3P",
    type: "Pentode / Beam Tetrode — HF voltage amplifier (beam tetrode)", category: "small_signal", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.3,
    book: {"source": "Katsnelson & Larionov 1981", "page": 210, "name": "6Ж3П", "purpose": "HF voltage amplifier (beam tetrode)", "variants": ["6Ж3П-Е"], "analogs": ["EF96"], "limits": {"va": 330, "vg2": 165, "vkh": 100, "pa": 2.5, "pg2": 0.55, "rg": 0.1}, "nominal": {"va": 250, "vg2": 150, "vg": -1.8, "vg_from_rk": 200, "ia": 7, "gm": 5, "rp": 800, "ig2": 2}},
    heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 210).",
    vaMax: 330, paMax: 2.5, ikMax: 0, vg2Max: 165,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 41.2, kg: 721.8, kp: 237.2, lam: 5345, x: 1.4, kg2: 1178 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 41.2, kg: 721.8, kp: 237.2, lam: 5345, x: 1.4, kg2: 1178 },
      Triode: { mu: 40.09, kg: 580, kp: 27250000, kvb: 0.00002583, x: 1.42 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 2, sym: "K", role: "Cathode", isCathode: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Anode", isPlate: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Ж4", nameWestern: "6Zh4 / 6F10", commonName: "6Zh4",
    type: "Pentode / Beam Tetrode — HF and IF voltage amplifier (metal)", category: "small_signal", origin: "Soviet", socket: "Octal (metal envelope)", pinCount: 8,
    vh: 6.3, ih: 0.45,
    book: {"source": "Katsnelson & Larionov 1981", "page": 212, "name": "6Ж4", "purpose": "HF and IF voltage amplifier (metal)", "variants": ["6Ж4-В"], "analogs": ["6F10"], "limits": {"va": 330, "vg2": 165, "vkh": 100, "pa": 3.3, "pg2": 0.45, "rg": 0.5}, "nominal": {"va": 300, "vg2": 150, "vg": -1.99, "vg_from_rk": 160, "ia": 10.25, "gm": 9, "ig2": 2.2}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.45 A (Katsnelson & Larionov p. 212).",
    vaMax: 330, paMax: 3.3, ikMax: 0, vg2Max: 165,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 43.14, kg: 421.1, kp: 279.6, lam: 1500, x: 1.41, kg2: 794.6 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 43.14, kg: 421.1, kp: 279.6, lam: 1500, x: 1.41, kg2: 794.6 },
      Triode: { mu: 41.36, kg: 358, kp: 393.7, kvb: 19.62, x: 1.48 }
    },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true }, { pin: 3, sym: "G3", role: "Suppressor grid" },
      { pin: 4, sym: "G1", role: "Control grid", isGrid: true }, { pin: 5, sym: "K", role: "Cathode", isCathode: true },
      { pin: 6, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6Ж4П", nameWestern: "6Zh4P / EF94", commonName: "6Zh4P",
    type: "Pentode / Beam Tetrode — HF voltage amplifier", category: "small_signal", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.3,
    book: {"source": "Katsnelson & Larionov 1981", "page": 213, "name": "6Ж4П", "purpose": "HF voltage amplifier", "analogs": ["EF94"], "limits": {"va": 300, "vg2": 150, "vkh": 90, "ik": 20, "pa": 3.5, "pg2": 0.9, "rg": 0.5}, "nominal": {"va": 250, "vg2": 150, "vg": -1.05, "vg_from_rk": 68, "ia": 11, "gm": 5.2, "rp": 1000, "ig2": 4.5}},
    heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 213).",
    vaMax: 300, paMax: 3.5, ikMax: 20, vg2Max: 150,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 38.7, kg: 805.5, kp: 174.3, lam: 10720, x: 1.4, kg2: 947.8 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 38.7, kg: 805.5, kp: 174.3, lam: 10720, x: 1.4, kg2: 947.8 },
      Triode: { mu: 37.67, kg: 594.6, kp: 241.5, kvb: 0.000002731, x: 1.42 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 2, sym: "G3", role: "Suppressor grid" },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Anode", isPlate: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Ж5П", nameWestern: "6Zh5P / 6F36", commonName: "6Zh5P",
    type: "Pentode / Beam Tetrode — HF voltage amplifier", category: "small_signal", origin: "Soviet", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.45,
    book: {"source": "Katsnelson & Larionov 1981", "page": 216, "name": "6Ж5П", "purpose": "HF voltage amplifier", "analogs": ["6F36"], "limits": {"va": 300, "vg2": 150, "vkh": 100, "ik": 20, "pa": 3.6, "pg2": 0.5, "rg": 1.0}, "nominal": {"va": 300, "vg2": 120, "vg": -1.79, "vg_from_rk": 160, "ia": 10, "gm": 9}},
    heaterWarning: "Heater pins 3 & 4: 6.3 V @ 0.45 A (Katsnelson & Larionov p. 216). Book misprint: the drawing gives the heater as pins 4, 5, but pin 5 is the anode and pin 3 is unused; heater taken as pins 3, 4 as on 6Ж3П (same base).",
    vaMax: 300, paMax: 3.6, ikMax: 20, vg2Max: 150,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 36.98, kg: 416.2, kp: 236.5, lam: 1500, x: 1.4, kg2: 1688 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 36.98, kg: 416.2, kp: 236.5, lam: 1500, x: 1.4, kg2: 1688 },
      Triode: { mu: 35.33, kg: 404.9, kp: 278.6, kvb: 0.000006537, x: 1.48 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 2, sym: "G3", role: "Suppressor grid" },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Anode", isPlate: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6Ж9П", nameWestern: "6Zh9P / E180F", commonName: "6Zh9P",
    type: "Pentode / Beam Tetrode — wideband HF input stages (high gm)", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.3,
    book: {"source": "Katsnelson & Larionov 1981", "page": 220, "name": "6Ж9П", "purpose": "wideband HF input stages (high gm)", "variants": ["6Ж9П-Е"], "analogs": ["E180F"], "limits": {"va": 250, "va_cutoff": 285, "vg2": 160, "vkh": 100, "ik": 35, "pa": 3.0, "pg2": 0.75, "rg": 1.0}, "nominal": {"va": 150, "vg2": 150, "vg": -1.39, "vg_from_rk": 80, "ia": 15, "gm": 17.5, "rp": 150, "ig2": 2.4}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.3 A (Katsnelson & Larionov p. 220).",
    vaMax: 250, paMax: 3, ikMax: 35, vg2Max: 160,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 59.07, kg: 172.6, kp: 579.2, lam: 2213, x: 1.36, kg2: 504.4 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 59.07, kg: 172.6, kp: 579.2, lam: 2213, x: 1.36, kg2: 504.4 },
      Triode: { mu: 57.69, kg: 150.7, kp: 699.5, kvb: 0.0000213, x: 1.41 }
    },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 7, sym: "A", role: "Anode", isPlate: true },
      { pin: 8, sym: "G3", role: "Suppressor grid" }, { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6Ж32Б", nameWestern: "6Zh32B", commonName: "6Zh32B",
    type: "Pentode / Beam Tetrode — HF and LF voltage amplifier (subminiature)", category: "small_signal", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 10,
    vh: 6.3, ih: 0.165,
    book: {"source": "Katsnelson & Larionov 1981", "page": 235, "name": "6Ж32Б", "purpose": "HF and LF voltage amplifier (subminiature)", "limits": {"va": 250, "va_cutoff": 300, "vg2": 150, "vkh": 150, "ik": 10, "pa": 1.2, "pg2": 0.5, "rg": 1.0}, "nominal": {"va": 120, "vg2": 120, "vg": -1.48, "vg_from_rk": 200, "ia": 6, "gm": 6, "ig2": 1.4}},
    heaterWarning: "Heater pins 4 & 9: 6.3 V @ 0.165 A (Katsnelson & Larionov p. 235).",
    vaMax: 250, paMax: 1.2, ikMax: 10, vg2Max: 150,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 42.98, kg: 540.1, kp: 260, lam: 1500, x: 1.41, kg2: 1053 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 42.98, kg: 540.1, kp: 260, lam: 1500, x: 1.41, kg2: 1053 },
      Triode: { mu: 41.74, kg: 452.6, kp: 250.3, kvb: 7.686, x: 1.48 }
    },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "K", role: "Cathode", isCathode: true },
      { pin: 7, sym: "G1", role: "Control grid", isGrid: true }, { pin: 9, sym: "H", role: "Heater", isHeater: true },
      { pin: 10, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6Ж32П", nameWestern: "6Zh32P / EF86", commonName: "6Zh32P",
    type: "Pentode / Beam Tetrode — low-noise first stages of sound recording and reproduction", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.2,
    book: {"source": "Katsnelson & Larionov 1981", "page": 236, "name": "6Ж32П", "purpose": "low-noise first stages of sound recording and reproduction", "analogs": ["EF86"], "limits": {"va": 300, "vg2": 200, "vkh": 50, "ik": 6, "pa": 1.0, "pg2": 0.2, "rg": 3.0}, "nominal": {"va": 250, "vg2": 140, "vg": -2, "ia": 3, "gm": 1.8, "ig2": 0.6}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.2 A (Katsnelson & Larionov p. 236). Pins as EF86 (Mazda EF86 sheet): control grid 9, suppressor 8, internal shield 2 and 7.",
    vaMax: 300, paMax: 1, ikMax: 6, vg2Max: 200,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 33.26, kg: 2400, kp: 196, lam: 1500, x: 1.4, kg2: 5050 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 33.26, kg: 2400, kp: 196, lam: 1500, x: 1.4, kg2: 5050 },
      Triode: { mu: 31.59, kg: 2184, kp: 250.2, kvb: 8.243, x: 1.48 }
    },
    pinout: [
      { pin: 1, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 2, sym: "S", role: "Internal shield", isShield: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 7, sym: "S", role: "Internal shield", isShield: true }, { pin: 8, sym: "G3", role: "Suppressor grid" },
      { pin: 9, sym: "G1", role: "Control grid", isGrid: true }
    ]
  },
  {
    nameGost: "6П9", nameWestern: "6P9 / 6L10", commonName: "6P9",
    type: "Pentode / Beam Tetrode — wideband video output (metal)", category: "power", origin: "Soviet", socket: "Octal (metal envelope)", pinCount: 8,
    vh: 6.3, ih: 0.65,
    book: {"source": "Katsnelson & Larionov 1981", "page": 297, "name": "6П9", "purpose": "wideband video output (metal)", "analogs": ["6L10"], "limits": {"va": 330, "vg2": 330, "vkh": 100, "pa": 9, "pg2": 1.5, "rg": 0.75, "rg_fixed": 0.5}, "nominal": {"va": 300, "vg2": 150, "vg": -3, "ia": 30, "gm": 11.7, "ig2": 6.5}},
    heaterWarning: "Heater pins 2 & 7: 6.3 V @ 0.65 A (Katsnelson & Larionov p. 297).",
    vaMax: 330, paMax: 9, ikMax: 0, vg2Max: 330,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 23.39, kg: 443.5, kp: 148.4, lam: 1500, x: 1.38, kg2: 842.4 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 23.39, kg: 443.5, kp: 148.4, lam: 1500, x: 1.38, kg2: 842.4 },
      Triode: { mu: 21.98, kg: 440.5, kp: 198.5, kvb: 24.62, x: 1.49 }
    },
    pinout: [
      { pin: 1, sym: "G3", role: "Suppressor grid" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "S", role: "Internal shield", isShield: true }, { pin: 4, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 5, sym: "K", role: "Cathode", isCathode: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6П15П", nameWestern: "6P15P", commonName: "6P15P",
    type: "Pentode / Beam Tetrode — video output (TV)", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.76,
    book: {"source": "Katsnelson & Larionov 1981", "page": 302, "name": "6П15П", "purpose": "video output (TV)", "variants": ["6П15П-В", "6П15П-ЕВ", "6П15П-ЕР"], "limits": {"va": 330, "vg2": 330, "vkh": 100, "ik": 90, "pa": 12, "pg2": 1.5, "rg": 1.0}, "nominal": {"va": 300, "vg2": 150, "vg": -2.42, "vg_from_rk": 70, "ia": 30, "gm": 15, "rp": 100, "ig2": 4.5}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.76 A (Katsnelson & Larionov p. 302).",
    vaMax: 330, paMax: 12, ikMax: 90, vg2Max: 330,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 29.59, kg: 292.9, kp: 178.4, lam: 2700, x: 1.39, kg2: 863.6 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 29.59, kg: 292.9, kp: 178.4, lam: 2700, x: 1.39, kg2: 863.6 },
      Triode: { mu: 28.28, kg: 287.5, kp: 222, kvb: 74.27, x: 1.46 }
    },
    pinout: [
      { pin: 1, sym: "G3", role: "Suppressor grid / internal shield" }, { pin: 2, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G3", role: "Suppressor grid / internal shield" },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6П18П", nameWestern: "6P18P / EL82", commonName: "6P18P",
    type: "Pentode / Beam Tetrode — LF output (TV vertical)", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.76,
    book: {"source": "Katsnelson & Larionov 1981", "page": 304, "name": "6П18П", "purpose": "LF output (TV vertical)", "analogs": ["EL82"], "limits": {"va": 250, "vg2": 250, "vkh": 100, "ik": 75, "pa": 12, "pg2": 2.5, "rg": 1.0, "rg_fixed": 0.3}, "nominal": {"va": 180, "vg2": 180, "vg": -6.71, "vg_from_rk": 110, "ia": 53, "gm": 11, "ig2": 8}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.76 A (Katsnelson & Larionov p. 304).",
    vaMax: 250, paMax: 12, ikMax: 75, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 13.67, kg: 545.2, kp: 112.6, lam: 1500, x: 1.37, kg2: 1605 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 13.67, kg: 545.2, kp: 112.6, lam: 1500, x: 1.37, kg2: 1605 },
      Triode: { mu: 13.03, kg: 585.4, kp: 150.8, kvb: 36.97, x: 1.47 }
    },
    pinout: [
      { pin: 2, sym: "G1", role: "Control grid", isGrid: true }, { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6П25Б", nameWestern: "6P25B", commonName: "6P25B",
    type: "Pentode / Beam Tetrode — LF output (subminiature)", category: "power", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 7,
    vh: 6.3, ih: 0.45,
    book: {"source": "Katsnelson & Larionov 1981", "page": 309, "name": "6П25Б", "purpose": "LF output (subminiature)", "variants": ["6П25Б-В"], "limits": {"va": 170, "vg2": 160, "vkh": 150, "ik": 50, "pa": 4.1, "pg2": 0.55, "rg": 0.5}, "nominal": {"va": 110, "vg2": 110, "vg": -8, "ia": 30, "gm": 4.5}},
    heaterWarning: "Heater pins 3 & 6: 6.3 V @ 0.45 A (Katsnelson & Larionov p. 309).",
    vaMax: 170, paMax: 4.1, ikMax: 50, vg2Max: 160,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 6.471, kg: 1386, kp: 100, lam: 1500, x: 1.35, kg2: 6042 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 6.471, kg: 1386, kp: 100, lam: 1500, x: 1.35, kg2: 6042 },
      Triode: { mu: 6.302, kg: 1490, kp: 824200000, kvb: 0.000006523, x: 1.43 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 3, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "K", role: "Cathode", isCathode: true }, { pin: 5, sym: "A", role: "Anode", isPlate: true },
      { pin: 6, sym: "H", role: "Heater", isHeater: true }, { pin: 7, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6П30Б", nameWestern: "6P30B", commonName: "6P30B",
    type: "Pentode / Beam Tetrode — LF output (subminiature)", category: "power", origin: "Soviet", socket: "Subminiature, wire leads", pinCount: 8,
    vh: 6.3, ih: 0.395,
    book: {"source": "Katsnelson & Larionov 1981", "page": 311, "name": "6П30Б", "purpose": "LF output (subminiature)", "variants": ["6П30Б-Р", "6П30Б-ЕР"], "limits": {"va": 250, "vg2": 250, "vkh": 200, "ik": 60, "pa": 5.5, "pg2": 2, "rg": 1.0}, "nominal": {"va": 120, "vg2": 120, "vg": -12.0, "vg_from_rk": 330, "ia": 35, "gm": 4.45, "ig2": 1.3}},
    heaterWarning: "Heater pins 2 & 6: 6.3 V @ 0.395 A (Katsnelson & Larionov p. 311).",
    vaMax: 250, paMax: 5.5, ikMax: 60, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 5.308, kg: 1489, kp: 99.99, lam: 1500, x: 1.35, kg2: 19340 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 5.308, kg: 1489, kp: 99.99, lam: 1500, x: 1.35, kg2: 19340 },
      Triode: { mu: 5.156, kg: 1878, kp: 59140000000000000, kvb: 0.00001247, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 4, sym: "A", role: "Anode", isPlate: true },
      { pin: 6, sym: "H", role: "Heater", isHeater: true }, { pin: 7, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 8, sym: "G3", role: "Suppressor grid" }
    ]
  },
  {
    nameGost: "6П33П", nameWestern: "6P33P (like EL86, own pinout)", commonName: "6P33P",
    type: "Pentode / Beam Tetrode — LF output stages", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.9,
    book: {"source": "Katsnelson & Larionov 1981", "page": 315, "name": "6П33П", "purpose": "LF output stages", "analogs": ["EL86"], "limits": {"va": 250, "va_on": 550, "vg2": 200, "vkh": 100, "ik": 100, "pa": 12, "pa_note": "6 W in dynamic mode (EL86 4.5)", "pg2": 1.75, "rg": 1.0}, "nominal": {"va": 170, "vg2": 170, "vg": -12.5, "ia": 70, "gm": 10, "rp": 25}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.9 A (Katsnelson & Larionov p. 315). Not pin-compatible with EL86: control grid on 1 & 2, screen on 6 & 9.",
    vaMax: 250, paMax: 12, ikMax: 100, vg2Max: 200,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 7.749, kg: 660.1, kp: 100.7, lam: 1601, x: 1.35, kg2: 2720 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 7.749, kg: 660.1, kp: 100.7, lam: 1601, x: 1.35, kg2: 2720 },
      Triode: { mu: 7.514, kg: 715.8, kp: 169.9, kvb: 7.069, x: 1.43 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 2, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6П36С", nameWestern: "6P36S / EL500", commonName: "6P36S",
    type: "Pentode / Beam Tetrode — TV line output (beam tetrode, 110°)", category: "power", origin: "Soviet", socket: "Glass, no base (fig. 6С): 9 pins + anode top cap", pinCount: 9,
    vh: 6.3, ih: 2,
    book: {"source": "Katsnelson & Larionov 1981", "page": 319, "name": "6П36С", "purpose": "TV line output (beam tetrode, 110°)", "variants": ["6П36С-В"], "analogs": ["EL500"], "limits": {"va": 250, "va_on": 500, "vg2": 250, "vkh": 100, "ik": 250, "pa": 12, "pg2": 5, "rg": 0.5}, "nominal": {"va": 100, "vg2": 100, "vg": -7, "ia": 120, "gm": 14, "rp": 4.5}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 2 A (Katsnelson & Larionov p. 319). Anode on the top cap.",
    vaMax: 250, paMax: 12, ikMax: 250, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 5.381, kg: 530.7, kp: 100, lam: 578.5, x: 1.35, kg2: 1972 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 5.381, kg: 530.7, kp: 100, lam: 578.5, x: 1.35, kg2: 1972 },
      Triode: { mu: 5.098, kg: 784.9, kp: 4689000000000, kvb: 0.00002169, x: 1.56 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control grid", isGrid: true }, { pin: 2, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G2", role: "Screen grid", isScreen: true },
      { pin: 7, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 8, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "6П41С", nameWestern: "6P41S", commonName: "6P41S",
    type: "Pentode / Beam Tetrode — TV vertical and line output (beam tetrode)", category: "power", origin: "Soviet", socket: "Glass, no base (fig. 15С): 9 pins", pinCount: 9,
    vh: 6.3, ih: 1.1,
    book: {"source": "Katsnelson & Larionov 1981", "page": 325, "name": "6П41С", "purpose": "TV vertical and line output (beam tetrode)", "limits": {"va": 400, "vg2": 350, "vkh": 100, "ik": 100, "pa": 14, "pg2": 3}, "nominal": {"va": 190, "vg2": 190, "vg": -20.6, "vg_from_rk": 300, "ia": 66, "gm": 8.4, "rp": 12, "ig2": 2.7}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 1.1 A (Katsnelson & Larionov p. 325).",
    vaMax: 400, paMax: 14, ikMax: 100, vg2Max: 350,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 6.094, kg: 965.1, kp: 100.3, lam: 605.8, x: 1.35, kg2: 8982 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 6.094, kg: 965.1, kp: 100.3, lam: 605.8, x: 1.35, kg2: 8982 },
      Triode: { mu: 5.775, kg: 1490, kp: 2096, kvb: 8.302e-7, x: 1.56 }
    },
    pinout: [
      { pin: 1, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 2, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G1", role: "Control grid", isGrid: true },
      { pin: 7, sym: "G2", role: "Screen grid", isScreen: true }, { pin: 9, sym: "A", role: "Anode", isPlate: true }
    ]
  },
  {
    nameGost: "6П43П-Е", nameWestern: "6P43P-E", commonName: "6P43P-E",
    type: "Pentode / Beam Tetrode — TV vertical output", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.625,
    book: {"source": "Katsnelson & Larionov 1981", "page": 328, "name": "6П43П-Е", "purpose": "TV vertical output", "limits": {"va": 300, "va_on": 550, "vg2": 250, "vkh": 100, "ik": 75, "pa": 12, "pg2": 2, "rg": 2.2, "rg_fixed": 1.0}, "nominal": {"va": 185, "vg2": 185, "vg": -16.5, "vg_from_rk": 340, "ia": 45, "gm": 7.5, "ig2": 3.6}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.625 A (Katsnelson & Larionov p. 328).",
    vaMax: 300, paMax: 12, ikMax: 75, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 7.541, kg: 845.7, kp: 103.1, lam: 1500, x: 1.36, kg2: 4692 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 7.541, kg: 845.7, kp: 103.1, lam: 1500, x: 1.36, kg2: 4692 },
      Triode: { mu: 7.281, kg: 1000, kp: 3049, kvb: 5.578, x: 1.46 }
    },
    pinout: [
      { pin: 2, sym: "G1", role: "Control grid", isGrid: true }, { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true }, { pin: 9, sym: "G2", role: "Screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6Р5П", nameWestern: "6R5P", commonName: "6R5P",
    type: "Double Pentode / Beam Tetrode — LF output stages of two-channel and stereo amplifiers", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.55,
    book: {"source": "Katsnelson & Larionov 1981", "page": 336, "name": "6Р5П", "purpose": "LF output stages of two-channel and stereo amplifiers", "limits": {"va": 300, "va_cutoff": 550, "vg2": 300, "vkh": 100, "ik": 40, "pa": 8, "pg2": 3.5, "pg2_note": "3.5 W with signal, 1.75 W without", "rg": 1.2}, "nominal": {"va": 250, "vg2": 250, "vg": -9, "ia": 24, "gm": 6, "ig2": 6}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.55 A (Katsnelson & Larionov p. 336).",
    vaMax: 300, paMax: 8, ikMax: 40, vg2Max: 300,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 17.57, kg: 969.9, kp: 149.4, lam: 1500, x: 1.38, kg2: 1634 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 17.57, kg: 969.9, kp: 149.4, lam: 1500, x: 1.38, kg2: 1634 },
      Triode: { mu: 16.82, kg: 898.4, kp: 211.6, kvb: 13.32, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "G2'", role: "Screen grid, pentode 1", isScreen: true }, { pin: 2, sym: "G1'", role: "Control grid, pentode 1", isGrid: true },
      { pin: 3, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "G1\"", role: "Control grid, pentode 2", isGrid: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }, { pin: 8, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 9, sym: "G2\"", role: "Screen grid, pentode 2", isScreen: true }
    ]
  },
  {
    nameGost: "6Ф1П (триод)", nameWestern: "6F1P-T triode section / ECF80", commonName: "6F1P-T",
    type: "Triode-Pentode, Triode Section — HF oscillator/mixer, TV sweep", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.42,
    book: {"source": "Katsnelson & Larionov 1981", "page": 352, "name": "6Ф1П", "purpose": "HF oscillator/mixer, TV sweep", "analogs": ["ECF80"], "limits": {"va": 250, "vkh": 100, "ik": 14, "pa": 1.5, "rg": 0.5}, "nominal": {"va": 100, "vg": -2, "ia": 13, "gm": 5, "rp": 4.0}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.42 A (Katsnelson & Larionov p. 352).",
    vaMax: 250, paMax: 1.5, ikMax: 14, vg2Max: 0,
    koren: { Triode: { mu: 19.49, kg: 645, kp: 269.8, kvb: 359.1, x: 1.24 } },
    pinout: [
      { pin: 1, sym: "AT", role: "Triode anode", isPlate: true }, { pin: 2, sym: "G1", role: "Pentode control grid", isGrid: true },
      { pin: 3, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "KP", role: "Pentode cathode", isCathode: true }, { pin: 8, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 9, sym: "GT", role: "Triode grid", isGrid: true }
    ]
  },
  {
    nameGost: "6Ф1П (пентод)", nameWestern: "6F1P-P pentode section / ECF80", commonName: "6F1P-P",
    type: "Triode-Pentode, Pentode Section — HF oscillator/mixer, TV sweep", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.42,
    book: {"source": "Katsnelson & Larionov 1981", "page": 352, "name": "6Ф1П", "purpose": "HF oscillator/mixer, TV sweep", "analogs": ["ECF80"], "limits": {"va": 250, "vg2": 175, "pa": 2.5, "pg2": 0.7, "rg": 1.0}, "nominal": {"va": 170, "vg2": 170, "vg": -2, "ia": 10, "gm": 6.2, "rp": 400}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.42 A (Katsnelson & Larionov p. 352).",
    vaMax: 250, paMax: 2.5, ikMax: 0, vg2Max: 175,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 41.2, kg: 616.1, kp: 234.9, lam: 3938, x: 1.4, kg2: 2767 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 41.2, kg: 616.1, kp: 234.9, lam: 3938, x: 1.4, kg2: 2767 },
      Triode: { mu: 54.85, kg: 409.4, kp: 106.4, kvb: 2.193, x: 1.44 }
    },
    pinout: [
      { pin: 1, sym: "AT", role: "Triode anode", isPlate: true }, { pin: 2, sym: "G1", role: "Pentode control grid", isGrid: true },
      { pin: 3, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "KP", role: "Pentode cathode", isCathode: true }, { pin: 8, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 9, sym: "GT", role: "Triode grid", isGrid: true }
    ]
  },
  {
    nameGost: "6Ф4П (триод)", nameWestern: "6F4P-T triode section / ECL84", commonName: "6F4P-T",
    type: "Triode-Pentode, Triode Section — video output (pentode), LF preamp (triode)", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.72,
    book: {"source": "Katsnelson & Larionov 1981", "page": 358, "name": "6Ф4П", "purpose": "video output (pentode), LF preamp (triode)", "analogs": ["ECL84"], "limits": {"va": 250, "vkh": 150, "ik": 12, "pa": 1.0, "rg": 1.0}, "nominal": {"va": 200, "vg": -1.71, "vg_from_rk": 570, "ia": 3, "gm": 4, "rp": 16.2}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.72 A (Katsnelson & Larionov p. 358).",
    vaMax: 250, paMax: 1, ikMax: 12, vg2Max: 0,
    koren: { Triode: { mu: 71.3, kg: 778.7, kp: 629.2, kvb: 263.3, x: 1.55 } },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true }, { pin: 2, sym: "AT", role: "Triode anode", isPlate: true },
      { pin: 3, sym: "KT", role: "Triode cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "KP", role: "Pentode cathode", isCathode: true }, { pin: 8, sym: "G1", role: "Pentode control grid", isGrid: true },
      { pin: 9, sym: "G2", role: "Pentode screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6Ф4П (пентод)", nameWestern: "6F4P-P pentode section / ECL84", commonName: "6F4P-P",
    type: "Triode-Pentode, Pentode Section — video output (pentode), LF preamp (triode)", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.72,
    book: {"source": "Katsnelson & Larionov 1981", "page": 358, "name": "6Ф4П", "purpose": "video output (pentode), LF preamp (triode)", "analogs": ["ECL84"], "limits": {"va": 250, "vg2": 250, "ik": 40, "pa": 4, "pg2": 1.7, "rg": 1.0}, "nominal": {"va": 200, "vg2": 200, "vg": -2.97, "vg_from_rk": 140, "ia": 18, "gm": 10.4, "rp": 130, "ig2": 3.2}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.72 A (Katsnelson & Larionov p. 358).",
    vaMax: 250, paMax: 4, ikMax: 40, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 38.23, kg: 392.2, kp: 249.9, lam: 2149, x: 1.4, kg2: 982.9 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 38.23, kg: 392.2, kp: 249.9, lam: 2149, x: 1.4, kg2: 982.9 },
      Triode: { mu: 36.6, kg: 364, kp: 308.9, kvb: 0.00006657, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true }, { pin: 2, sym: "AT", role: "Triode anode", isPlate: true },
      { pin: 3, sym: "KT", role: "Triode cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "KP", role: "Pentode cathode", isCathode: true }, { pin: 8, sym: "G1", role: "Pentode control grid", isGrid: true },
      { pin: 9, sym: "G2", role: "Pentode screen grid", isScreen: true }
    ]
  },
  {
    nameGost: "6Ф5П (триод)", nameWestern: "6F5P-T triode section / ECL85", commonName: "6F5P-T",
    type: "Triode-Pentode, Triode Section — LF voltage amplifier (triode), TV vertical output (pentode)", category: "small_signal", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.925,
    book: {"source": "Katsnelson & Larionov 1981", "page": 360, "name": "6Ф5П", "purpose": "LF voltage amplifier (triode), TV vertical output (pentode)", "analogs": ["ECL85"], "limits": {"va": 250, "vkh": 100, "ik": 15, "pa": 0.5, "rg": 3.3, "rg_fixed": 1.0}, "nominal": {"va": 100, "vg": -0.832, "vg_from_rk": 160, "ia": 5.2, "gm": 7, "rp": 10.0}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.925 A (Katsnelson & Larionov p. 360).",
    vaMax: 250, paMax: 0.5, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 67.94, kg: 276.4, kp: 550.2, kvb: 3228, x: 1.18 } },
    pinout: [
      { pin: 1, sym: "AT", role: "Triode anode", isPlate: true }, { pin: 2, sym: "GT", role: "Triode grid", isGrid: true },
      { pin: 3, sym: "KT", role: "Triode cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 8, sym: "KP", role: "Pentode cathode", isCathode: true },
      { pin: 9, sym: "G1", role: "Pentode control grid", isGrid: true }
    ]
  },
  {
    nameGost: "6Ф5П (пентод)", nameWestern: "6F5P-P pentode section / ECL85", commonName: "6F5P-P",
    type: "Triode-Pentode, Pentode Section — LF voltage amplifier (triode), TV vertical output (pentode)", category: "power", origin: "Soviet", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.925,
    book: {"source": "Katsnelson & Larionov 1981", "page": 360, "name": "6Ф5П", "purpose": "LF voltage amplifier (triode), TV vertical output (pentode)", "analogs": ["ECL85"], "limits": {"va": 300, "vg2": 250, "ik": 75, "pa": 9, "pg2": 2, "rg": 2.2, "rg_fixed": 1.0}, "nominal": {"va": 185, "vg2": 185, "vg": -14.9, "vg_from_rk": 340, "ia": 41, "gm": 7.5, "ig2": 2.7}},
    heaterWarning: "Heater pins 4 & 5: 6.3 V @ 0.925 A (Katsnelson & Larionov p. 360).",
    vaMax: 300, paMax: 9, ikMax: 75, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.333, kg: 821.4, kp: 105.9, lam: 1500, x: 1.36, kg2: 5530 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.333, kg: 821.4, kp: 105.9, lam: 1500, x: 1.36, kg2: 5530 },
      Triode: { mu: 8.024, kg: 987.8, kp: 1777, kvb: 16.38, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "AT", role: "Triode anode", isPlate: true }, { pin: 2, sym: "GT", role: "Triode grid", isGrid: true },
      { pin: 3, sym: "KT", role: "Triode cathode", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 8, sym: "KP", role: "Pentode cathode", isCathode: true },
      { pin: 9, sym: "G1", role: "Pentode control grid", isGrid: true }
    ]
  },
  // ---------------- Western classics (batch added 3.104.0) ----------------
  {
    nameGost: "12BH7A", nameWestern: "12BH7A / 12BH7 (Medium-Mu Twin Triode)", commonName: "12BH7A",
    type: "Dual Medium-Mu Triode — driver and phase splitter", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.3,
    heaterWarning: "Dual Heater: 12.6V @ 0.3A (4-5) or 6.3V @ 0.6A (4+5 and 9).",
    hasPin9CenterTap: true,
    vaMax: 300, paMax: 3.5, ikMax: 20, vg2Max: 0,
    koren: { Triode: { mu: 17.43, kg: 1201, kp: 112.7, kvb: 406, x: 1.34 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true }, { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "6CG7", nameWestern: "6CG7 / 6FQ7 (noval 6SN7)", commonName: "6CG7",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.6,
    heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.6A. Pin 9 is the internal shield.",
    hasPin9Shield: true,
    vaMax: 330, paMax: 4, ikMax: 20, vg2Max: 0,
    koren: { Triode: { mu: 22.01, kg: 1294, kp: 119.8, kvb: 1041, x: 1.32 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true }, { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true }, { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6AS7G / 6080", nameWestern: "6AS7G / 6080 (Low-Mu Twin Power Triode)", commonName: "6AS7G",
    type: "Double Triode — series regulator, OTL output", category: "power", origin: "Western", socket: "Octal", pinCount: 8,
    vh: 6.3, ih: 2.5,
    heaterWarning: "Heater pins 7 & 8: 6.3V @ 2.5A.",
    vaMax: 250, paMax: 13, ikMax: 125, vg2Max: 0,
    koren: { Triode: { mu: 2.002, kg: 1399, kp: 165, kvb: 2076, x: 1.42 } },
    pinout: [
      { pin: 1, sym: "G2", role: "Grid 2", isGrid: true }, { pin: 2, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true }, { pin: 4, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 5, sym: "A1", role: "Anode 1", isPlate: true }, { pin: 6, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "KT66", nameWestern: "KT66 (Beam Power Tetrode)", commonName: "KT66",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.27, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.27A.",
    vaMax: 500, paMax: 25, ikMax: 150, vg2Max: 400,
    koren: {
      Pentode: { vk: 35.15, ks: 0.5634, mu: 8.073, kg: 1297, kp: 48.16, lam: 1665, x: 1.39, kg2: 4886 },
      Ultralinear: { vk: 35.15, ks: 0.5634, mu: 8.073, kg: 1297, kp: 48.16, lam: 1665, x: 1.39, kg2: 4886 },
      Triode: { mu: 7.665, kg: 1515, kp: 55.41, kvb: 17.34, x: 1.49 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate (HV!)", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "6AQ5A / EL90", nameWestern: "6AQ5A / EL90 (miniature 6V6)", commonName: "6AQ5A",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.45, heaterWarning: "Heater pins 3 & 4: 6.3V @ 0.45A. Pins 1 and 7 are both the control grid.",
    vaMax: 275, paMax: 12, ikMax: 55, vg2Max: 275,
    koren: {
      Pentode: { vk: 37.51, ks: 0.5649, mu: 10.64, kg: 2783, kp: 28.12, lam: 2192, x: 1.57, kg2: 10780 },
      Ultralinear: { vk: 37.51, ks: 0.5649, mu: 10.64, kg: 2783, kp: 28.12, lam: 2192, x: 1.57, kg2: 10780 },
      Triode: { mu: 10.42, kg: 3086, kp: 28.16, kvb: 28.28, x: 1.66 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 2, sym: "K", role: "Cathode & beam plates", isCathode: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Plate", isPlate: true }, { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 7, sym: "G1", role: "Control Grid (also pin 1)", isGrid: true }
    ]
  },
  {
    nameGost: "ECL82 (triode)", nameWestern: "ECL82 / 6BM8 triode section", commonName: "ECL82-T",
    type: "Triode-Pentode, Triode Section", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.78,
    heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.78A (shared with the pentode section).",
    vaMax: 300, paMax: 0.5, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 65.72, kg: 900.7, kp: 796.3, kvb: 526, x: 1.1 } },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true }, { pin: 2, sym: "KP", role: "Pentode cathode", isCathode: true },
      { pin: 3, sym: "G1", role: "Pentode control grid", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 8, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 9, sym: "AT", role: "Triode anode", isPlate: true }
    ]
  },
  {
    nameGost: "ECL82 (pentode)", nameWestern: "ECL82 / 6BM8 pentode section", commonName: "ECL82-P",
    type: "Triode-Pentode, Pentode Section", category: "power", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.78,
    heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.78A (shared with the triode section).",
    vaMax: 300, paMax: 7, ikMax: 50, vg2Max: 300,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.801, kg: 1119, kp: 85.81, lam: 448.2, x: 1.36, kg2: 3160 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.801, kg: 1119, kp: 85.81, lam: 448.2, x: 1.36, kg2: 3160 },
      Triode: { mu: 8.046, kg: 1713, kp: 1783, kvb: 0.00001735, x: 1.62 }
    },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true }, { pin: 2, sym: "KP", role: "Pentode cathode", isCathode: true },
      { pin: 3, sym: "G1", role: "Pentode control grid", isGrid: true }, { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "G2", role: "Pentode screen grid", isScreen: true }, { pin: 8, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 9, sym: "AT", role: "Triode anode", isPlate: true }
    ]
  },
  {
    nameGost: "211 / VT-4-C", nameWestern: "211 / VT-4-C / VT-4C (High-Voltage Power Triode)", commonName: "211",
    type: "Directly Heated Transmitter Triode", category: "power", origin: "Western", socket: "Jumbo 4-pin bayonet (RCA 4AZ)", pinCount: 4,
    vh: 10.0, ih: 3.25, heaterWarning: "DANGER: Plate voltage up to 1000V-1250V! Filament is 10.0V @ 3.25A.",
    isDHT: true,
    vaMax: 1250, paMax: 75, ikMax: 150, vg2Max: 0,
    koren: { Triode: { mu: 12.42, kg: 2234, kp: 112.4, kvb: 300, x: 1.35 } },
    pinout: [
      { pin: 1, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 2, sym: "F+", role: "Filament (+)", isHeater: true, isCathode: true },
      { pin: 3, sym: "A", role: "Plate (1000V+)", isPlate: true },
      { pin: 4, sym: "F-", role: "Filament (-)", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "5Y3GT", nameWestern: "5Y3GT (Full-Wave Rectifier)", commonName: "5Y3GT",
    type: "Full-Wave Directly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 2.0, heaterWarning: "Directly heated: 5.0V @ 2.0A. B+ appears on filament pins 2 & 8.",
    vaMax: 500, paMax: 0, ikMax: 125, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 80, kp: 30, kvb: 8, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "F+", role: "Filament / B+ OUT", isHeater: true, isCathode: true },
      { pin: 3, sym: "NC", role: "No Connection" }, { pin: 4, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 5, sym: "NC", role: "No Connection" }, { pin: 6, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 7, sym: "NC", role: "No Connection" }, { pin: 8, sym: "F-", role: "Filament / B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "EZ81 / 6CA4", nameWestern: "EZ81 / 6CA4 (Full-Wave Rectifier)", commonName: "EZ81",
    type: "Full-Wave Indirectly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 1.0, heaterWarning: "Heater pins 4 & 5: 6.3V @ 1.0A. The cathode (pin 3) carries B+.",
    vaMax: 500, paMax: 0, ikMax: 150, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 120, kp: 45, kvb: 12, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 3, sym: "K", role: "Cathode / B+ OUT", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A1", role: "Anode 1", isPlate: true }
    ]
  },
  {
    nameGost: "6X4 / EZ90", nameWestern: "6X4 / EZ90 (Miniature Full-Wave Rectifier)", commonName: "6X4",
    type: "Full-Wave Miniature Rectifier", category: "rectifier", origin: "Western", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.6, heaterWarning: "Heater pins 3 & 4: 6.3V @ 0.6A. The cathode (pin 7) carries B+.",
    vaMax: 500, paMax: 0, ikMax: 70, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 120, kp: 45, kvb: 12, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Anode 2", isPlate: true }, { pin: 3, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true }, { pin: 6, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 7, sym: "K", role: "Cathode / B+ OUT", isCathode: true }
    ]
  },
  // ---------------- batch added 3.273.0: each from its maker's datasheet (tests/datasheets.mjs names them) ----------------
  {
    nameGost: "KT120", nameWestern: "KT120 (Tung-Sol beam power tetrode)", commonName: "KT120",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.85, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.7-1.95A. HEAVY HEATER.",
    isFavorite: true,
    vaMax: 850, paMax: 60, ikMax: 250, vg2Max: 650,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 7.959, kg: 572.2, kp: 40, lam: 1851, x: 1.33, kg2: 2213 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 7.959, kg: 572.2, kp: 40, lam: 1851, x: 1.33, kg2: 2213 },
      Triode: { mu: 7.401, kg: 787.3, kp: 44.48, kvb: 78.3, x: 1.46 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "KT150", nameWestern: "KT150 (Tung-Sol beam power tetrode)", commonName: "KT150",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.85, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.7-2.0A. HEAVY HEATER.",
    vaMax: 850, paMax: 70, ikMax: 275, vg2Max: 650,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 7.966, kg: 542.8, kp: 31.13, lam: 1851, x: 1.33, kg2: 2005 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 7.966, kg: 542.8, kp: 31.13, lam: 1851, x: 1.33, kg2: 2005 },
      Triode: { mu: 7.466, kg: 730.3, kp: 32.11, kvb: 2.367, x: 1.46 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "KT77", nameWestern: "KT77 (GEC beam tetrode)", commonName: "KT77",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.4, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.4A. Pin 6 has no pin on the GEC valve.",
    vaMax: 800, paMax: 25, ikMax: 180, vg2Max: 600,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 11.5, kg: 698, kp: 67.6, lam: 2279, x: 1.35, kg2: 3429 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 11.5, kg: 698, kp: 67.6, lam: 2279, x: 1.35, kg2: 3429 },
      Triode: { mu: 11.03, kg: 763.9, kp: 75.61, kvb: 31.1, x: 1.42 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "EL86 / 6CW5", nameWestern: "EL86 / 6CW5 (low-voltage output pentode)", commonName: "EL86",
    type: "Output Pentode — low anode voltage, high current (OTL, series-connected stages)", category: "power", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.76, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.76A. Pins 1, 6 and 8 are internal connections: leave them free.",
    vaMax: 250, paMax: 12, ikMax: 100, vg2Max: 250,
    koren: {
      Pentode: { vk: 34.38, ks: 1.214, mu: 8.047, kg: 600.1, kp: 93.59, lam: 1668, x: 1.37, kg2: 3811 },
      Ultralinear: { vk: 34.38, ks: 1.214, mu: 8.047, kg: 600.1, kp: 93.59, lam: 1668, x: 1.37, kg2: 3811 },
      Triode: { mu: 7.765, kg: 708.3, kp: 126.2, kvb: 27.87, x: 1.47 }
    },
    pinout: [
      { pin: 1, sym: "IC", role: "Internal connection: leave free" },
      { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode & suppressor", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "IC", role: "Internal connection: leave free" },
      { pin: 7, sym: "A", role: "Plate", isPlate: true },
      { pin: 8, sym: "IC", role: "Internal connection: leave free" },
      { pin: 9, sym: "G2", role: "Screen Grid", isScreen: true }
    ]
  },
  {
    nameGost: "6HJ5", nameWestern: "6HJ5 (Compactron beam power tube)", commonName: "6HJ5",
    type: "Beam Power Tube — TV line output (sweep tube)", category: "power", origin: "Western", socket: "Compactron 12-pin (duodecar E12-70)", pinCount: 12,
    vh: 6.3, ih: 2.25, heaterWarning: "HEAVY HEATER: pins 1 & 12, 6.3V @ 2.25A. Pins 6 and 8: do not use.",
    vaMax: 770, paMax: 24, ikMax: 280, vg2Max: 220,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 4.155, kg: 840, kp: 61.88, lam: 276.2, x: 1.33, kg2: 4146 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 4.155, kg: 840, kp: 61.88, lam: 276.2, x: 1.33, kg2: 4146 },
      Triode: { mu: 3.809, kg: 1770, kp: 1654000000000, kvb: 0.000001982, x: 1.66 }
    },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true },
      { pin: 2, sym: "K", role: "Cathode", isCathode: true },
      { pin: 3, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "G3", role: "Beam plates" },
      { pin: 5, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "A", role: "Plate", isPlate: true },
      { pin: 8, sym: "NC", role: "No Connection" },
      { pin: 9, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 10, sym: "G3", role: "Beam plates" },
      { pin: 11, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6KD6", nameWestern: "6KD6 (Compactron beam power tube)", commonName: "6KD6",
    type: "Beam Power Tube — TV line output (sweep tube)", category: "power", origin: "Western", socket: "Compactron 12-pin (duodecar E12-70) + anode top cap", pinCount: 12,
    vh: 6.3, ih: 2.85, heaterWarning: "HEAVY HEATER: pins 1 & 12, 6.3V @ 2.85A. Anode on the top cap. Pin 7: do not use.",
    vaMax: 990, paMax: 33, ikMax: 400, vg2Max: 200,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 3.981, kg: 341.7, kp: 20.65, lam: 460.5, x: 1.33, kg2: 4471 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 3.981, kg: 341.7, kp: 20.65, lam: 460.5, x: 1.33, kg2: 4471 },
      Triode: { mu: 3.539, kg: 724.6, kp: 21.43, kvb: 62.42, x: 1.58 }
    },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true },
      { pin: 2, sym: "K", role: "Cathode", isCathode: true },
      { pin: 3, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 4, sym: "G3", role: "Beam plates" },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "NC", role: "No Connection" },
      { pin: 8, sym: "NC", role: "No Connection" },
      { pin: 9, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 10, sym: "G3", role: "Beam plates" },
      { pin: 11, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },  {
    nameGost: "6LF6", nameWestern: "6LF6 (Compactron beam power tube)", commonName: "6LF6",
    type: "Beam Power Tube — TV line output (sweep tube)", category: "power", origin: "Western", socket: "Compactron 12-pin (duodecar E12-74) + anode top cap", pinCount: 12,
    vh: 6.3, ih: 2.0, heaterWarning: "HEAVY HEATER: pins 1 & 12, 6.3V @ 2.0A. Anode on the top cap. Pins 6, 7 and 8: do not use.",
    vaMax: 990, paMax: 40, ikMax: 1400, vg2Max: 275,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 3.981, kg: 269.6, kp: 20.65, lam: 460.5, x: 1.33, kg2: 3040 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 3.981, kg: 269.6, kp: 20.65, lam: 460.5, x: 1.33, kg2: 3040 },
      Triode: { mu: 3.539, kg: 571.6, kp: 21.43, kvb: 62.42, x: 1.58 }
    },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true },
      { pin: 2, sym: "K", role: "Cathode", isCathode: true },
      { pin: 3, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 4, sym: "G3", role: "Beam plates" },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "IC", role: "Internal connection: leave free" },
      { pin: 8, sym: "NC", role: "No Connection" },
      { pin: 9, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 10, sym: "G3", role: "Beam plates" },
      { pin: 11, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },

  {
    nameGost: "7591", nameWestern: "7591 / 7591A (beam power tube)", commonName: "7591",
    type: "Beam Power Tube", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 0.8, heaterWarning: "Octal pins 2 & 7: 6.3V @ 0.8A. The screen is on pins 4 and 8, the control grid on pin 6: NOT the 6L6 pinout.",
    vaMax: 550, paMax: 19, ikMax: 85, vg2Max: 440,
    koren: {
      Pentode: { vk: 41.22, ks: 1.5, mu: 16.85, kg: 663, kp: 148.8, lam: 1441, x: 1.36, kg2: 2044 },
      Ultralinear: { vk: 41.22, ks: 1.5, mu: 16.85, kg: 663, kp: 148.8, lam: 1441, x: 1.36, kg2: 2044 },
      Triode: { mu: 16.03, kg: 729.2, kp: 190.7, kvb: 37.1, x: 1.48 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "K", role: "Cathode & suppressor", isCathode: true },
      { pin: 6, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "G2", role: "Screen Grid", isScreen: true }
    ]
  },
  {
    nameGost: "7868", nameWestern: "7868 (novar 7591)", commonName: "7868",
    type: "Beam Power Tube", category: "power", origin: "Western", socket: "Novar B9E (9 pins on a 17.45 mm circle)", pinCount: 9,
    vh: 6.3, ih: 0.8, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.8A. Novar base: wider than noval. Pin 8 is an internal connection.",
    vaMax: 550, paMax: 19, ikMax: 90, vg2Max: 440,
    koren: {
      Pentode: { vk: 41.22, ks: 1.5, mu: 16.85, kg: 663, kp: 148.8, lam: 1441, x: 1.36, kg2: 2044 },
      Ultralinear: { vk: 41.22, ks: 1.5, mu: 16.85, kg: 663, kp: 148.8, lam: 1441, x: 1.36, kg2: 2044 },
      Triode: { mu: 16.03, kg: 729.2, kp: 190.7, kvb: 37.1, x: 1.48 }
    },
    pinout: [
      { pin: 1, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode & suppressor", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 8, sym: "IC", role: "Internal connection: leave free" },
      { pin: 9, sym: "A", role: "Plate", isPlate: true }
    ]
  },
  {
    nameGost: "6973", nameWestern: "6973 (beam power tube)", commonName: "6973",
    type: "Beam Power Tube", category: "power", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.45, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.45A. NOT the EL84 pinout.",
    vaMax: 440, paMax: 12, ikMax: 0, vg2Max: 330,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 8.982, kg: 1629, kp: 141.6, lam: 3046, x: 1.38, kg2: 8915 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 8.982, kg: 1629, kp: 141.6, lam: 3046, x: 1.38, kg2: 8915 },
      Triode: { mu: 8.782, kg: 1780, kp: 213.1, kvb: 12.67, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 2, sym: "NC", role: "No Connection" },
      { pin: 3, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "K", role: "Cathode & beam plates", isCathode: true },
      { pin: 8, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 9, sym: "A", role: "Plate", isPlate: true }
    ]
  },
  {
    nameGost: "ECL86 (triode)", nameWestern: "ECL86 / 6GW8 triode section", commonName: "ECL86-T",
    type: "Triode-Pentode, Triode Section", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.66, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.66A (shared with the pentode section).",
    vaMax: 300, paMax: 0.5, ikMax: 4, vg2Max: 0,
    koren: { Triode: { mu: 103.1, kg: 1166, kp: 616, kvb: 12600, x: 1.31 } },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true },
      { pin: 2, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 3, sym: "G2", role: "Pentode screen grid", isScreen: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "KP", role: "Pentode cathode, suppressor & shield", isCathode: true },
      { pin: 8, sym: "G1", role: "Pentode control grid", isGrid: true },
      { pin: 9, sym: "AT", role: "Triode anode", isPlate: true }
    ]
  },
  {
    nameGost: "ECL86 (pentode)", nameWestern: "ECL86 / 6GW8 pentode section", commonName: "ECL86-P",
    type: "Triode-Pentode, Pentode Section", category: "power", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.66, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.66A (shared with the triode section).",
    vaMax: 300, paMax: 9, ikMax: 55, vg2Max: 300,
    koren: {
      Pentode: { vk: 31.82, ks: 1.5, mu: 21.07, kg: 558.5, kp: 270.4, lam: 1479, x: 1.36, kg2: 1432 },
      Ultralinear: { vk: 31.82, ks: 1.5, mu: 21.07, kg: 558.5, kp: 270.4, lam: 1479, x: 1.36, kg2: 1432 },
      Triode: { mu: 20.37, kg: 538, kp: 440, kvb: 16.78, x: 1.46 }
    },
    pinout: [
      { pin: 1, sym: "GT", role: "Triode grid", isGrid: true },
      { pin: 2, sym: "KT", role: "Triode cathode", isCathode: true },
      { pin: 3, sym: "G2", role: "Pentode screen grid", isScreen: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "AP", role: "Pentode anode", isPlate: true },
      { pin: 7, sym: "KP", role: "Pentode cathode, suppressor & shield", isCathode: true },
      { pin: 8, sym: "G1", role: "Pentode control grid", isGrid: true },
      { pin: 9, sym: "AT", role: "Triode anode", isPlate: true }
    ]
  },
  {
    nameGost: "12DW7 (µ 100)", nameWestern: "12DW7 / ECC832 / 7247, µ 100 section (as 12AX7)", commonName: "12DW7-H",
    type: "Dissimilar Twin Triode, High-Mu Section (pins 6, 7, 8)", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.15, heaterWarning: "Dual Heater: 12.6V @ 0.15A (4-5) or 6.3V @ 0.3A (4+5 and 9). The µ 100 section is on pins 6, 7, 8: use it as section 1 (VL1.1) with 12DW7-L as section 2.",
    hasPin9CenterTap: true,
    vaMax: 330, paMax: 1.2, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 120.3, kg: 706.5, kp: 516.9, kvb: 10100, x: 1.1 } },
    pinout: [
      { pin: 1, sym: "A'", role: "Plate, µ 17 section", isPlate: true },
      { pin: 2, sym: "G'", role: "Grid, µ 17 section", isGrid: true },
      { pin: 3, sym: "K'", role: "Cathode, µ 17 section", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "A", role: "Plate, µ 100 section", isPlate: true },
      { pin: 7, sym: "G", role: "Grid, µ 100 section", isGrid: true },
      { pin: 8, sym: "K", role: "Cathode, µ 100 section", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "12DW7 (µ 17)", nameWestern: "12DW7 / ECC832 / 7247, µ 17 section (as 12AU7)", commonName: "12DW7-L",
    type: "Dissimilar Twin Triode, Medium-Mu Section (pins 1, 2, 3)", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.15, heaterWarning: "Dual Heater: 12.6V @ 0.15A (4-5) or 6.3V @ 0.3A (4+5 and 9). The µ 17 section is on pins 1, 2, 3: use it as section 2 (VL1.2) with 12DW7-H as section 1.",
    hasPin9CenterTap: true,
    vaMax: 330, paMax: 3.3, ikMax: 22, vg2Max: 0,
    koren: { Triode: { mu: 22.09, kg: 1257, kp: 68.66, kvb: 576.6, x: 1.31 } },
    pinout: [
      { pin: 1, sym: "A", role: "Plate, µ 17 section", isPlate: true },
      { pin: 2, sym: "G", role: "Grid, µ 17 section", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode, µ 17 section", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "A'", role: "Plate, µ 100 section", isPlate: true },
      { pin: 7, sym: "G'", role: "Grid, µ 100 section", isGrid: true },
      { pin: 8, sym: "K'", role: "Cathode, µ 100 section", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "5751", nameWestern: "5751 (low-noise high-mu twin triode)", commonName: "5751",
    type: "Dual High-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.175, heaterWarning: "Dual Heater: 12.6V @ 0.175A (4-5) or 6.3V @ 0.35A (4+5 and 9).",
    hasPin9CenterTap: true,
    vaMax: 330, paMax: 0.8, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 78.57, kg: 1173, kp: 419.2, kvb: 11340, x: 1.29 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "12AV7", nameWestern: "12AV7 / 5965 (medium-mu twin triode)", commonName: "12AV7",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.225, heaterWarning: "Dual Heater: 12.6V @ 0.225A (4-5) or 6.3V @ 0.45A (4+5 and 9).",
    hasPin9CenterTap: true,
    vaMax: 300, paMax: 2.7, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 47.86, kg: 307.3, kp: 132.9, kvb: 2979, x: 1.25 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "6922 / E88CC", nameWestern: "6922 / E88CC (special-quality twin triode)", commonName: "6922",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.3A. Pin 9 is the internal shield.",
    hasPin9Shield: true,
    vaMax: 220, paMax: 1.5, ikMax: 20, vg2Max: 0,
    koren: { Triode: { mu: 33.4, kg: 230.4, kp: 205.9, kvb: 166.5, x: 1.31 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "S", role: "Internal shield", isShield: true }
    ]
  },
  {
    nameGost: "6SJ7", nameWestern: "6SJ7 / 6SJ7-GT (sharp-cutoff pentode)", commonName: "6SJ7",
    type: "Sharp-Cutoff Pentode — voltage amplifier", category: "small_signal", origin: "Western", socket: "Octal (metal envelope)", pinCount: 8,
    vh: 6.3, ih: 0.3, heaterWarning: "Octal pins 2 & 7: 6.3V @ 0.3A. Pin 1 is the metal shell (the GT's base sleeve): ground it.",
    vaMax: 300, paMax: 2.5, ikMax: 0, vg2Max: 125,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 18.85, kg: 2115, kp: 144.7, lam: 8582, x: 1.32, kg2: 3609 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 18.85, kg: 2115, kp: 144.7, lam: 8582, x: 1.32, kg2: 3609 },
      Triode: { mu: 18.71, kg: 1634, kp: 180.1, kvb: 10.92, x: 1.32 }
    },
    pinout: [
      { pin: 1, sym: "S", role: "Internal shield", isShield: true },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "G3", role: "Suppressor grid" },
      { pin: 4, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 5, sym: "K", role: "Cathode", isCathode: true },
      { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "A", role: "Plate", isPlate: true }
    ]
  },
  {
    nameGost: "EF184 / 6EJ7", nameWestern: "EF184 / 6EJ7 (frame-grid pentode)", commonName: "EF184",
    type: "Frame-Grid Sharp-Cutoff Pentode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.3A. Cathode on pins 1 and 3.",
    vaMax: 250, paMax: 2.5, ikMax: 25, vg2Max: 250,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 60.61, kg: 164.3, kp: 569.8, lam: 3616, x: 1.38, kg2: 179.3 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 60.61, kg: 164.3, kp: 569.8, lam: 3616, x: 1.38, kg2: 179.3 },
      Triode: { mu: 59.56, kg: 115.6, kp: 764, kvb: 11.31, x: 1.42 }
    },
    pinout: [
      { pin: 1, sym: "K", role: "Cathode", isCathode: true },
      { pin: 2, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "K", role: "Cathode", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "S", role: "Internal shield", isShield: true },
      { pin: 7, sym: "A", role: "Plate", isPlate: true },
      { pin: 8, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 9, sym: "G3", role: "Suppressor grid" }
    ]
  },
  {
    nameGost: "6AU6 / EF94", nameWestern: "6AU6 / EF94 (sharp-cutoff pentode)", commonName: "6AU6",
    type: "Sharp-Cutoff Pentode — voltage amplifier", category: "small_signal", origin: "Western", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 3 & 4: 6.3V @ 0.3A. Pin 2 is the suppressor and shield.",
    vaMax: 300, paMax: 3, ikMax: 0, vg2Max: 150,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 38.09, kg: 688.4, kp: 244.4, lam: 31640, x: 1.26, kg2: 864.8 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 38.09, kg: 688.4, kp: 244.4, lam: 31640, x: 1.26, kg2: 864.8 },
      Triode: { mu: 37.44, kg: 504.5, kp: 346.6, kvb: 14.7, x: 1.26 }
    },
    pinout: [
      { pin: 1, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 2, sym: "G3", role: "Suppressor grid & internal shield" },
      { pin: 3, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Plate", isPlate: true },
      { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 7, sym: "K", role: "Cathode", isCathode: true }
    ]
  },
  {
    nameGost: "45", nameWestern: "45 (Directly Heated Triode)", commonName: "45",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 2.5, ih: 1.5, heaterWarning: "DHT: Filament 2.5V @ 1.5A. Hum-balance pot required with AC filament.",
    isDHT: true,
    vaMax: 275, paMax: 10, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 3.602, kg: 3112, kp: 34.95, kvb: 176.7, x: 1.32 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "PX4", nameWestern: "PX4 (Marconi / Osram Directly Heated Triode)", commonName: "PX4",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "British B4 4-pin", pinCount: 4,
    vh: 4, ih: 1, heaterWarning: "DHT: Filament 4.0V @ 1.0A. British 4-pin base (anode pin 1, grid pin 2, filament pins 3 & 4).",
    isDHT: true,
    vaMax: 250, paMax: 12, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 4.965, kg: 1422, kp: 23.94, kvb: 190.5, x: 1.2 } },
    pinout: [
      { pin: 1, sym: "A", role: "Plate", isPlate: true },
      { pin: 2, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "801A", nameWestern: "801A / VT-62 (Directly Heated Transmitter Triode)", commonName: "801A",
    type: "Directly Heated Transmitter Triode", category: "power", origin: "Western", socket: "Western Electric 4-pin bayonet", pinCount: 4,
    vh: 7.5, ih: 1.25, heaterWarning: "DHT: thoriated filament 7.5V @ 1.25A. Plate up to 600V!",
    isDHT: true,
    vaMax: 600, paMax: 20, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 7.925, kg: 3330, kp: 115.2, kvb: 315.9, x: 1.29 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "10Y", nameWestern: "10Y / VT-25 (Directly Heated Triode)", commonName: "10Y",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 7.5, ih: 1.25, heaterWarning: "DHT: thoriated filament 7.5V @ 1.25A.",
    isDHT: true,
    vaMax: 450, paMax: 15, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 7.925, kg: 3330, kp: 115.2, kvb: 315.9, x: 1.29 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "811A", nameWestern: "811A (Zero-Bias Transmitter Triode)", commonName: "811A",
    type: "Directly Heated High-Mu Transmitter Triode — class B", category: "power", origin: "Western", socket: "UX4 4-pin (bayonet) + anode top cap", pinCount: 4,
    vh: 6.3, ih: 4, heaterWarning: "DANGER: plate on the top cap, up to 1250V! Thoriated filament 6.3V @ 4A. Pin 2: do not use.",
    isDHT: true,
    vaMax: 1250, paMax: 45, ikMax: 175, vg2Max: 0,
    koren: { Triode: { mu: 163.6, kg: 695, kp: 886.2, kvb: 2981, x: 1.1 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "NC", role: "No Connection" },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "813", nameWestern: "813 (Beam Power Transmitter Tube)", commonName: "813",
    type: "Directly Heated Beam Power Transmitter Tube", category: "power", origin: "Western", socket: "Giant 7-pin bayonet (RCA 5BA) + anode top cap", pinCount: 7,
    vh: 10, ih: 5, heaterWarning: "DANGER: plate on the top cap, up to 2250V! Thoriated filament 10V @ 5A.",
    isDHT: true,
    vaMax: 2250, paMax: 100, ikMax: 180, vg2Max: 1100,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 7.586, kg: 2885, kp: 152.8, lam: 1851, x: 1.26, kg2: 6588 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 7.586, kg: 2885, kp: 152.8, lam: 1851, x: 1.26, kg2: 6588 },
      Triode: { mu: 7.133, kg: 5560, kp: 852000, kvb: 0.00005326, x: 1.5 }
    },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "NC", role: "No Connection" },
      { pin: 3, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 4, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 5, sym: "G3", role: "Beam plates & internal shield" },
      { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "ГУ-29", nameWestern: "GU-29 / 829B (Twin Beam Power Tetrode)", commonName: "GU-29",
    type: "Twin Beam Power Tetrode — push-pull in one bulb", category: "power", origin: "Soviet", socket: "Septar 7-pin, glass (no base) + two anode top leads", pinCount: 7,
    vh: 12.6, ih: 1.125, heaterWarning: "Heater 12.6V @ 1.125A across pins 1 & 7 (centre tap pin 5: 6.3V @ 2.25A). Both anodes are leads on top of the bulb, up to 750V! One cathode and one screen for both halves.",
    vaMax: 750, paMax: 20, ikMax: 125, vg2Max: 225,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 9.701, kg: 308.4, kp: 278.4, lam: 7623, x: 1.1, kg2: 1446 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 9.701, kg: 308.4, kp: 278.4, lam: 7623, x: 1.1, kg2: 1446 },
      Triode: { mu: 9.649, kg: 287.3, kp: 332.9, kvb: 0.7407, x: 1.12 }
    },
    pinout: [
      { pin: 1, sym: "H", role: "Heater", isHeater: true },
      { pin: 2, sym: "G1\"", role: "Control grid, tetrode 2", isGrid: true },
      { pin: 3, sym: "G2", role: "Screen grid (both tetrodes)", isScreen: true },
      { pin: 4, sym: "K", role: "Cathode & beam plates", isCathode: true },
      { pin: 5, sym: "CT", role: "Heater Center Tap", isHeater: true },
      { pin: 6, sym: "G1'", role: "Control grid, tetrode 1", isGrid: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: "cap1", sym: "A1", role: "Anode 1 (top lead)", isPlate: true },
      { pin: "cap2", sym: "A2", role: "Anode 2 (top lead)", isPlate: true }
    ]
  },
  {
    nameGost: "6CW4", nameWestern: "6CW4 (High-Mu Nuvistor Triode)", commonName: "6CW4",
    type: "Triode — high-mu nuvistor", category: "small_signal", origin: "Western", socket: "Nuvistor", pinCount: 12,
    vh: 6.3, ih: 0.135, heaterWarning: "Heater pins 10 & 12: 6.3V @ 0.135A.",
    vaMax: 135, paMax: 1.5, ikMax: 15, vg2Max: 0,
    koren: { Triode: { mu: 64.23, kg: 224.8, kp: 383.2, kvb: 404.8, x: 1.23 } },
    pinout: [
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 8, sym: "K", role: "Cathode", isCathode: true },
      { pin: 10, sym: "H", role: "Heater", isHeater: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "7586", nameWestern: "7586 (Medium-Mu Nuvistor Triode)", commonName: "7586",
    type: "Triode — medium-mu nuvistor", category: "small_signal", origin: "Western", socket: "Nuvistor", pinCount: 12,
    vh: 6.3, ih: 0.14, heaterWarning: "Heater pins 10 & 12: 6.3V @ 0.14A.",
    vaMax: 110, paMax: 1, ikMax: 20, vg2Max: 0,
    koren: { Triode: { mu: 31.94, kg: 200.4, kp: 322.3, kvb: 852.9, x: 1.23 } },
    pinout: [
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G", role: "Grid", isGrid: true },
      { pin: 8, sym: "K", role: "Cathode", isCathode: true },
      { pin: 10, sym: "H", role: "Heater", isHeater: true },
      { pin: 12, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "4П1Л", nameWestern: "4P1L (Directly Heated Pentode)", commonName: "4P1L",
    type: "Directly Heated Pentode — output and transmitting", category: "power", origin: "Soviet", socket: "Lock-in 8-pin (loktal)", pinCount: 8,
    vh: 4.2, ih: 0.315, heaterWarning: "DHT: filament 4.2V @ 0.315A across pins 1 & 7, or 2.1V @ 0.63A from the mid-point (pin 8) to pins 1 + 7.",
    isDHT: true,
    vaMax: 250, paMax: 7.5, ikMax: 50, vg2Max: 250,
    koren: {
      Pentode: { vk: 35.15, ks: 1.214, mu: 10.05, kg: 1055, kp: 87.33, lam: 1851, x: 1.37, kg2: 4528 },
      Ultralinear: { vk: 35.15, ks: 1.214, mu: 10.05, kg: 1055, kp: 87.33, lam: 1851, x: 1.37, kg2: 4528 },
      Triode: { mu: 9.685, kg: 1164, kp: 103.1, kvb: 24.9, x: 1.46 }
    },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 4, sym: "G3", role: "Suppressor grid" },
      { pin: 5, sym: "S", role: "Internal shield", isShield: true },
      { pin: 6, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "F-", role: "Filament", isHeater: true, isCathode: true },
      { pin: 8, sym: "FC", role: "Filament mid-point", isHeater: true, isCathode: true }
    ]
  },
  // ---------------- rectifiers added 3.274.0 (makers' datasheets) ----------------
  {
    nameGost: "GZ37", nameWestern: "GZ37 (Full-Wave Rectifier)", commonName: "GZ37",
    type: "Full-Wave Indirectly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 2.8, heaterWarning: "Heater 5.0V @ 2.8A on pins 2 & 8; pin 8 is also the cathode (B+ OUT), as on the GZ34. At most 4 µF straight after it.",
    vaMax: 560, paMax: 0, ikMax: 350, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 6, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 8, sym: "K_H", role: "Heater / cathode, B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "5R4GY", nameWestern: "5R4GY (High-Voltage Full-Wave Rectifier)", commonName: "5R4GY",
    type: "Full-Wave Directly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 2.0, heaterWarning: "Directly heated: 5.0V @ 2.0A. B+ appears on filament pins 2 & 8. Up to 2800 V peak inverse.",
    vaMax: 1400, paMax: 0, ikMax: 250, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "F+", role: "Filament / B+ OUT", isHeater: true, isCathode: true },
      { pin: 4, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 8, sym: "F-", role: "Filament / B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "5V4G", nameWestern: "5V4G / GZ32 (Full-Wave Rectifier)", commonName: "5V4G",
    type: "Full-Wave Indirectly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 2.0, heaterWarning: "Heater 5.0V @ 2.0A on pins 2 & 8; pin 8 is also the cathode (B+ OUT). Pin 1: no connection.",
    vaMax: 500, paMax: 0, ikMax: 175, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 8, sym: "K_H", role: "Heater / cathode, B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "EZ80", nameWestern: "EZ80 / 6V4 (Full-Wave Rectifier)", commonName: "EZ80",
    type: "Full-Wave Indirectly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 6.3, ih: 0.6, heaterWarning: "Heater pins 4 & 5: 6.3V @ 0.6A. The cathode (pin 3) carries B+. Pins 2, 6, 8, 9 are internal connections.",
    vaMax: 350, paMax: 0, ikMax: 90, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 3, sym: "K", role: "Cathode / B+ OUT", isCathode: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A2", role: "Anode 2", isPlate: true }
    ]
  },
  {
    nameGost: "6AX4GT", nameWestern: "6AX4-GT (Half-Wave Damper Diode)", commonName: "6AX4GT",
    type: "Half-Wave Indirectly Heated Rectifier (TV damper)", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.2, heaterWarning: "Heater pins 7 & 8: 6.3V @ 1.2A. One anode (pin 5), cathode pin 3 (B+ OUT). Pins 1 and 2: do not use. Heater-cathode insulation up to 300 V (heater positive).",
    vaMax: 1100, paMax: 0, ikMax: 137, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 3, sym: "K", role: "Cathode / B+ OUT", isCathode: true },
      { pin: 5, sym: "A", role: "Plate", isPlate: true },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "H", role: "Heater", isHeater: true }
    ]
  },
  {
    nameGost: "6Д22С", nameWestern: "6D22S (Half-Wave Damper Diode)", commonName: "6D22S",
    type: "Half-Wave Indirectly Heated Rectifier (TV damper)", category: "rectifier", origin: "Soviet", socket: "Magnoval B9D + cathode top cap", pinCount: 9,
    vh: 6.3, ih: 1.9, heaterWarning: "Heater pins 4 & 5: 6.3V @ 1.9A. The anode is pins 1, 3, 6, 8; the CATHODE (B+ OUT) is the top cap. Slow warm-up, about 30 s.",
    vaMax: 2000, paMax: 0, ikMax: 300, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "A", role: "Anode", isPlate: true },
      { pin: 3, sym: "A", role: "Anode", isPlate: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 6, sym: "A", role: "Anode", isPlate: true },
      { pin: 8, sym: "A", role: "Anode", isPlate: true },
      { pin: "cap", sym: "K", role: "Cathode / B+ OUT (top cap)", isCathode: true }
    ]
  },
  // ---------------- 3.335.0: second components list (maker datasheets, frank.pocnet.net scans) ----------------
  {
    nameGost: "26", nameWestern: "26 (Directly Heated Triode)", commonName: "26",
    type: "Directly Heated Triode", category: "small_signal", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 1.5, ih: 1.05, heaterWarning: "DHT: filament 1.5V @ 1.05A (AC or DC). Hum-balance pot with AC filament.",
    isDHT: true,
    vaMax: 180, paMax: 0, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 8.388, kg: 4037, kp: 112.8, kvb: 385.1, x: 1.3 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "71A", nameWestern: "71A (Directly Heated Power Triode)", commonName: "71A",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 5.0, ih: 0.25, heaterWarning: "DHT: filament 5.0V @ 0.25A. Hum-balance pot with AC filament.",
    isDHT: true,
    vaMax: 180, paMax: 0, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 3.18, kg: 17240, kp: 18.88, kvb: 110.7, x: 1.79 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "6A3", nameWestern: "6A3 (Directly Heated Power Triode, 2A3 with a 6.3 V filament)", commonName: "6A3",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 6.3, ih: 1.0, heaterWarning: "DHT: filament 6.3V @ 1.0A. Hum-balance pot with AC filament.",
    isDHT: true,
    vaMax: 325, paMax: 0, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 4.181, kg: 1237, kp: 63.83, kvb: 182.8, x: 1.34 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "6B4G", nameWestern: "6B4G (Directly Heated Power Triode, octal 6A3)", commonName: "6B4G",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.0, heaterWarning: "DHT: filament 6.3V @ 1.0A on pins 2 & 7. Hum-balance pot with AC filament.",
    isDHT: true,
    vaMax: 325, paMax: 0, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 4.181, kg: 1237, kp: 63.83, kvb: 182.8, x: 1.34 } },
    pinout: [
      { pin: 1, sym: "NC", role: "Shell" },
      { pin: 2, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true },
      { pin: 5, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 7, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "PX25", nameWestern: "PX25 (Osram Directly Heated Power Triode)", commonName: "PX25",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "British B4 4-pin", pinCount: 4,
    vh: 4, ih: 2, heaterWarning: "DHT: filament 4.0V @ 2.0A. British 4-pin base (anode pin 1, grid pin 2, filament pins 3 & 4).",
    isDHT: true,
    vaMax: 400, paMax: 25, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 8.801, kg: 4130, kp: 172.8, kvb: 181.5, x: 1.8 } },
    pinout: [
      { pin: 1, sym: "A", role: "Plate", isPlate: true },
      { pin: 2, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 3, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "101D", nameWestern: "101D (Western Electric Directly Heated Triode)", commonName: "101D",
    type: "Directly Heated Triode", category: "small_signal", origin: "Western", socket: "Western Electric 4-pin bayonet", pinCount: 4,
    vh: 4.5, ih: 1.0, heaterWarning: "DHT: filament run at 1.0A DC (about 4.5V). Western Electric 4-pin bayonet base: no board socket here.",
    isDHT: true,
    vaMax: 190, paMax: 0, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 6.251, kg: 5373, kp: 63.08, kvb: 558.6, x: 1.36 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "A", role: "Plate", isPlate: true },
      { pin: 3, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "F-", role: "Filament", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "AD1", nameWestern: "AD1 (Philips Directly Heated Power Triode)", commonName: "AD1",
    type: "Directly Heated Power Triode", category: "power", origin: "Western", socket: "Philips P (8 side contacts)", pinCount: 8,
    vh: 4, ih: 0.95, heaterWarning: "DHT: filament 4.0V @ 0.95A on contacts 2 & 3. Side-contact P base: no board socket here.",
    isDHT: true,
    vaMax: 250, paMax: 15, ikMax: 90, vg2Max: 0,
    koren: { Triode: { mu: 4.308, kg: 1324, kp: 56.06, kvb: 190.5, x: 1.42 } },
    pinout: [
      { pin: 2, sym: "F+", role: "Filament", isHeater: true, isCathode: true },
      { pin: 3, sym: "F-", role: "Filament", isHeater: true, isCathode: true },
      { pin: 6, sym: "G", role: "Control Grid", isGrid: true },
      { pin: 8, sym: "A", role: "Plate", isPlate: true }
    ]
  },
  {
    nameGost: "KT90", nameWestern: "KT90 (Ei beam power tetrode)", commonName: "KT90",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.6, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.6A.",
    vaMax: 750, paMax: 50, ikMax: 230, vg2Max: 650,
    koren: {
      Pentode: { vk: 35.7, ks: 1.061, mu: 8.04, kg: 1262, kp: 44.44, lam: 1583, x: 1.54, kg2: 8824 },
      Ultralinear: { vk: 35.7, ks: 1.061, mu: 8.04, kg: 1262, kp: 44.44, lam: 1583, x: 1.54, kg2: 8824 },
      Triode: { mu: 7.461, kg: 1992, kp: 49.62, kvb: 191.9, x: 1.7 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true },
      { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true },
      { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "EL156", nameWestern: "EL156 (Telefunken output pentode)", commonName: "EL156",
    type: "Power Output Pentode", category: "power", origin: "Western", socket: "Telefunken Stahl 10", pinCount: 10,
    vh: 6.3, ih: 1.9, heaterWarning: "Heater pins 2 & 3: 6.3V @ 1.9A. Stahl 10 base: no board socket here.",
    vaMax: 800, paMax: 50, ikMax: 180, vg2Max: 450,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 11.81, kg: 975.6, kp: 93.4, lam: 1547, x: 1.44, kg2: 2369 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 11.81, kg: 975.6, kp: 93.4, lam: 1547, x: 1.44, kg2: 2369 },
      Triode: { mu: 11.07, kg: 1265, kp: 124.1, kvb: 61.84, x: 1.6 }
    },
    pinout: [
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "A", role: "Plate", isPlate: true },
      { pin: 6, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 8, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 9, sym: "K", role: "Cathode & suppressor", isCathode: true }
    ]
  },
  {
    nameGost: "5687", nameWestern: "5687 (Tung-Sol medium-mu twin triode)", commonName: "5687",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.45, heaterWarning: "Dual Heater: Pins 4-5 = 12.6V @ 0.45A. Pin 8 = Center Tap (4+5 to 6.3V, pin 8 to 0V for 6.3V @ 0.9A). Not the 12AU7 pinout.",
    vaMax: 300, paMax: 4.2, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 18.08, kg: 462.4, kp: 135, kvb: 376.2, x: 1.4 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "CT", role: "Heater Center Tap", isHeater: true },
      { pin: 9, sym: "A1", role: "Plate 1", isPlate: true }
    ]
  },
  {
    nameGost: "12BZ7", nameWestern: "12BZ7 (Sylvania high-mu twin triode)", commonName: "12BZ7",
    type: "Dual High-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.3, heaterWarning: "Dual Heater: Pins 4-5 = 12.6V @ 0.3A. Pin 9 = Center Tap (4+5 to 6.3V, pin 9 to 0V for 6.3V @ 0.6A). The 12AX7 pinout.",
    hasPin9CenterTap: true,
    vaMax: 300, paMax: 1.5, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 98.7, kg: 521.7, kp: 517.4, kvb: 388, x: 1.12 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "E182CC / 7119", nameWestern: "E182CC / 7119 (Philips special-quality high-gm twin triode)", commonName: "E182CC",
    type: "Dual High-Gm Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.32, heaterWarning: "Dual Heater: Pins 4-5 = 12.6V @ 0.32A. Pin 8 = Center Tap (4+5 to 6.3V, pin 8 to 0V for 6.3V @ 0.64A).",
    vaMax: 300, paMax: 4.5, ikMax: 0, vg2Max: 0,
    koren: { Triode: { mu: 23.82, kg: 238.1, kp: 199.1, kvb: 316.4, x: 1.3 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "CT", role: "Heater Center Tap", isHeater: true },
      { pin: 9, sym: "A1", role: "Plate 1", isPlate: true }
    ]
  },
  {
    nameGost: "5Z3", nameWestern: "5Z3 (Full-Wave Rectifier, the 4-pin 5U4G)", commonName: "5Z3",
    type: "Full-Wave Directly Heated Rectifier", category: "rectifier", origin: "Western", socket: "UX4 4-pin", pinCount: 4,
    vh: 5.0, ih: 3.0, heaterWarning: "Directly heated: 5.0V @ 3.0A. B+ appears on filament pins 1 & 4.",
    vaMax: 500, paMax: 0, ikMax: 250, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 80, kp: 30, kvb: 8, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "F+", role: "Filament / B+ OUT", isHeater: true, isCathode: true },
      { pin: 2, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 3, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 4, sym: "F-", role: "Filament / B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "5Z4", nameWestern: "5Z4 (Full-Wave Indirectly Heated Rectifier, metal)", commonName: "5Z4",
    type: "Full-Wave Indirectly Heated Rectifier", category: "rectifier", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 5.0, ih: 2.0, heaterWarning: "Heater 5.0V @ 2.0A on pins 2 & 8; pin 8 is also the cathode (B+ OUT). Pin 1: the metal shell.",
    vaMax: 400, paMax: 0, ikMax: 125, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "NC", role: "Shell" },
      { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 8, sym: "K_H", role: "Heater / cathode, B+ OUT", isHeater: true, isCathode: true }
    ]
  },
  {
    nameGost: "6Д14П", nameWestern: "6D14P (damper diode, cathode on the top cap)", commonName: "6D14P",
    type: "Half-Wave Indirectly Heated Rectifier (TV damper)", category: "rectifier", origin: "Soviet", socket: "Noval B9A + cathode top cap", pinCount: 9,
    vh: 6.3, ih: 1.125, heaterWarning: "Heater pins 4 & 5: 6.3V @ 1.125A. The cathode (B+ OUT) is the top cap; anode on pins 2, 7, 9. Heater to cathode: 750 V with the heater negative.",
    vaMax: 750, paMax: 0, ikMax: 150, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 2, sym: "A", role: "Anode", isPlate: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "H", role: "Heater", isHeater: true },
      { pin: 7, sym: "A", role: "Anode", isPlate: true },
      { pin: 9, sym: "A", role: "Anode", isPlate: true },
      { pin: "cap", sym: "K", role: "Cathode (top cap), B+ OUT", isCathode: true }
    ]
  },
  // ---- 3.342.0: valves from Andrey's table ----------------------------------
  {
    nameGost: "KT100", nameWestern: "KT100 (Shuguang beam tetrode, KT88 / 6550 class)", commonName: "KT100",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.6, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.6A. A KT88 / 6550 drop-in with more anode dissipation.",
    vaMax: 800, paMax: 45, ikMax: 230, vg2Max: 600,
    koren: {
      Pentode: { vk: 34.89, ks: 0.7458, mu: 8.024, kg: 780.2, kp: 67.6, lam: 1851, x: 1.36, kg2: 4000 },
      Ultralinear: { vk: 34.89, ks: 0.7458, mu: 8.024, kg: 780.2, kp: 67.6, lam: 1851, x: 1.36, kg2: 4000 },
      Triode: { mu: 7.71, kg: 900.5, kp: 80.05, kvb: 0.00001537, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "No Connection" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "KT170", nameWestern: "KT170 (Tung-Sol beam tetrode)", commonName: "KT170",
    type: "Beam Power Tetrode", category: "power", origin: "Western", socket: "Octal K8A", pinCount: 8,
    vh: 6.3, ih: 1.9, heaterWarning: "Octal pins 2 & 7: 6.3V @ 1.75–2.0A. Bulb 68 mm across, 150 mm tall: check the spacing and the heater winding (2 A a tube).",
    vaMax: 850, paMax: 85, ikMax: 300, vg2Max: 650,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 7.216, kg: 817.2, kp: 47.88, lam: 1851, x: 1.41, kg2: 3051 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 7.216, kg: 817.2, kp: 47.88, lam: 1851, x: 1.41, kg2: 3051 },
      Triode: { mu: 6.782, kg: 1107, kp: 57.27, kvb: 0.0000794, x: 1.54 }
    },
    pinout: [
      { pin: 1, sym: "NC", role: "Outer metal screen" }, { pin: 2, sym: "H", role: "Heater", isHeater: true },
      { pin: 3, sym: "A", role: "Plate", isPlate: true }, { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "G1", role: "Control Grid", isGrid: true }, { pin: 6, sym: "NC", role: "No Connection" },
      { pin: 7, sym: "H", role: "Heater", isHeater: true }, { pin: 8, sym: "K", role: "Cathode & beam plates", isCathode: true }
    ]
  },
  {
    nameGost: "ECC99", nameWestern: "ECC99 (JJ high-current twin triode)", commonName: "ECC99",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.4, heaterWarning: "Dual Heater: Pins 4-5 = 12.6V @ 0.4A. Pin 9 = Center Tap (4+5 to 6.3V, pin 9 to 0V for 6.3V @ 0.8A). The 12AU7 pinout, not the 5687's.",
    hasPin9CenterTap: true,
    vaMax: 400, paMax: 5, ikMax: 60, vg2Max: 0,
    koren: { Triode: { mu: 23.19, kg: 419.9, kp: 173.5, kvb: 272.1, x: 1.43 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "A1", role: "Plate 1", isPlate: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 9, sym: "CT", role: "Heater Center Tap", isHeater: true }
    ]
  },
  {
    nameGost: "7044", nameWestern: "7044 (Tung-Sol computer twin triode)", commonName: "7044",
    type: "Dual Medium-Mu Triode", category: "small_signal", origin: "Western", socket: "Noval B9A", pinCount: 9,
    vh: 12.6, ih: 0.45, heaterWarning: "Dual Heater: Pins 4-5 = 12.6V @ 0.45A. Pin 8 = Center Tap (4+5 to 6.3V, pin 8 to 0V for 6.3V @ 0.9A). The 5687 (9H) pinout: NOT the 12AU7's or the ECC99's.",
    vaMax: 300, paMax: 4.5, ikMax: 50, vg2Max: 0,
    koren: { Triode: { mu: 20.9, kg: 266, kp: 94.22, kvb: 362, x: 1.15 } },
    pinout: [
      { pin: 1, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 2, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 3, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 4, sym: "H1", role: "Heater 1", isHeater: true },
      { pin: 5, sym: "H2", role: "Heater 2", isHeater: true },
      { pin: 6, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 7, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 8, sym: "CT", role: "Heater Center Tap", isHeater: true },
      { pin: 9, sym: "A1", role: "Plate 1", isPlate: true }
    ]
  },
  {
    nameGost: "ГУ-81М", nameWestern: "GU-81M (transmitting pentode, thoriated filament)", commonName: "GU-81M",
    type: "Directly Heated Transmitting Pentode", category: "power", origin: "Soviet", socket: "Special 6-pin + anode and g3 top caps", pinCount: 6,
    vh: 12.6, ih: 10.5, heaterWarning: "Filament pins 1 & 2: 12.6V @ 10.5A (two 6.3 V halves, centre tap pin 5). Anode on the top cap up to 3000 V; g3 on the other cap and pin 6. Radiation cooled, 120 mm bulb.",
    vaMax: 3000, paMax: 450, ikMax: 600, vg2Max: 600,
    koren: {
      Pentode: { vk: 35.7, ks: 1.133, mu: 3.239, kg: 3200, kp: 249.7, lam: 5013, x: 1.39, kg2: 10690 },
      Ultralinear: { vk: 35.7, ks: 1.133, mu: 3.239, kg: 3200, kp: 249.7, lam: 5013, x: 1.39, kg2: 10690 },
      Triode: { mu: 3.195, kg: 3526, kp: 140100000000, kvb: 0.000009705, x: 1.45 }
    },
    pinout: [
      { pin: 1, sym: "F", role: "Filament", isHeater: true, isCathode: true },
      { pin: 2, sym: "F", role: "Filament", isHeater: true, isCathode: true },
      { pin: 3, sym: "G1", role: "Control Grid", isGrid: true },
      { pin: 4, sym: "G2", role: "Screen Grid", isScreen: true },
      { pin: 5, sym: "FC", role: "Filament centre tap", isHeater: true, isCathode: true },
      { pin: 6, sym: "G3", role: "Suppressor grid (also its top cap)" },
      { pin: "cap", sym: "A", role: "Anode (top cap, up to 3000V)", isPlate: true }
    ]
  },
  {
    nameGost: "6Х2П / 6AL5", nameWestern: "6AL5 / EAA91 / 6X2P (twin signal diode)", commonName: "6AL5",
    type: "Twin Diode, separate cathodes (detector)", category: "rectifier", origin: "Western", socket: "Miniature B7G", pinCount: 7,
    vh: 6.3, ih: 0.3, heaterWarning: "Heater pins 3 & 4: 6.3V @ 0.3A. Two separate diodes: VL1.1 is pins 7 (anode) and 1 (cathode), VL1.2 pins 2 and 5. Pin 6: the shield between them.",
    vaMax: 330, paMax: 0, ikMax: 9, vg2Max: 0,
    koren: { Triode: { mu: 1.0, kg: 100, kp: 40, kvb: 10, x: 1.5 } },
    pinout: [
      { pin: 1, sym: "K1", role: "Cathode 1", isCathode: true },
      { pin: 2, sym: "A2", role: "Plate 2", isPlate: true },
      { pin: 3, sym: "H", role: "Heater", isHeater: true },
      { pin: 4, sym: "H", role: "Heater", isHeater: true },
      { pin: 5, sym: "K2", role: "Cathode 2", isCathode: true },
      { pin: 6, sym: "S", role: "Internal shield" },
      { pin: 7, sym: "A1", role: "Plate 1", isPlate: true }
    ]
  },
  // ---- 3.345.0: Korg Nutube, from Korg's own sheet ------------------------------------------------
  {
    nameGost: "Nutube 6P1", nameWestern: "Nutube 6P1 (Korg / Noritake VFD twin triode)", commonName: "Nutube 6P1",
    type: "Twin Triode (VFD structure, filament cathode)", category: "small_signal", origin: "Western", socket: "Nutube in-line 17 (2.0 mm, soldered)", pinCount: 17,
    vh: 0.7, ih: 0.034, heaterWarning: "FILAMENT 0.7 V DC (0.6–0.8 V), 17 mA per filament, both in parallel: pin 9 (F2, the middle) against pins 1–2 and 16–17 (F1, F3), which are the two triodes' cathodes. Anode 5–80 V, grid up to +5 V: it runs with the grid POSITIVE (about +2.5 V). Soldered in, lying flat; keep it off a stiff mount (it is microphonic).",
    vaMax: 80, paMax: 0.0017, ikMax: 0.2, vg2Max: 0,
    koren: { Triode: { vg0: -2, mu: 9.85, kg: 95530, kp: 18600, kvb: 4.024, x: 1.801, kgg: 33600 } },
    pinout: [
      { pin: 1, sym: "K1", role: "Filament F1 (left), triode 1's cathode", isHeater: true, isCathode: true },
      { pin: 2, sym: "K1", role: "Filament F1 (left), triode 1's cathode", isHeater: true, isCathode: true },
      { pin: 4, sym: "G1", role: "Grid 1", isGrid: true },
      { pin: 7, sym: "A1", role: "Anode 1", isPlate: true },
      { pin: 8, sym: "S", role: "GND (internal shield)", isShield: true },
      { pin: 9, sym: "H", role: "Filament F2 (middle)", isHeater: true },
      { pin: 10, sym: "A2", role: "Anode 2", isPlate: true },
      { pin: 14, sym: "G2", role: "Grid 2", isGrid: true },
      { pin: 16, sym: "K2", role: "Filament F3 (right), triode 2's cathode", isHeater: true, isCathode: true },
      { pin: 17, sym: "K2", role: "Filament F3 (right), triode 2's cathode", isHeater: true, isCathode: true }
    ]
  }
];

/* Ratings beyond Va, Pa and Ik, for the CAD's checks: t.limits = { vg2, pg2 (W), vhk (V, heater
   positive or either way), vhkNeg (V, heater negative to the cathode, as on a rectifier or a
   cathode follower's raised cathode), rg and rgFixed (Ω, the largest grid circuit resistance
   with cathode and with fixed bias), piv (V, a rectifier's peak inverse voltage) }. Soviet tubes
   take them from their handbook entry (Katsnelson & Larionov), the others from the datasheets
   below. A rating that is not known is left out and not checked. */
var TUBE_RATINGS = {
  "12AX7": { vhk: 180, source: "RCA 12AX7A" },
  "12AU7": { vhk: 200, rg: 1e6, source: "RCA 12AU7A; Philips ECC82 (Rg)" },
  "12AT7": { vhk: 90, rg: 1e6, source: "RCA 12AT7; Philips ECC81 (Rg)" },
  "12AY7": { vhk: 90, source: "RCA 12AY7" },
  "6SN7GT": { vhk: 200, rg: 1e6, source: "RCA 6SN7GTB" },
  "6SL7GT": { vhk: 90, source: "RCA 6SL7GT" },
  "6P14P-EV": { vg2: 300, pg2: 2.2, vhk: 100, rg: 1e6, source: "as 6П14П (Katsnelson & Larionov p. 299)" },
  "EL84": { pg2: 2, vhk: 100, rg: 1e6, rgFixed: 0.3e6, source: "Philips EL84" },
  "EL34": { pg2: 8, vhk: 100, rg: 0.7e6, rgFixed: 0.5e6, source: "Philips EL34" },
  "6V6GT": { pg2: 2.2, vhk: 200, rg: 0.5e6, rgFixed: 0.1e6, source: "RCA 6V6GTA" },
  "6L6GC": { pg2: 5, vhk: 200, rg: 0.5e6, rgFixed: 0.1e6, source: "RCA 6L6GC" },
  "2A3": { rg: 0.5e6, rgFixed: 0.05e6, source: "RCA 2A3" },
  "300B": { rg: 0.25e6, rgFixed: 0.05e6, source: "Western Electric 300B" },
  "GZ34": { piv: 1500, source: "Mullard GZ34" },
  "5U4G": { piv: 1550, source: "RCA 5U4GB" },
  "6AS7G": { vhk: 300, source: "RCA 6AS7G" },
  "KT66": { pg2: 3.5, vhk: 150, source: "GEC / JJ KT66 (Vg2 400 V for audio, Tube Amp Doctor)" },
  "5Y3GT": { piv: 1400, source: "RCA 5Y3GT" },
  "EZ81": { vhk: 500, source: "Mullard / JJ EZ81" },
  "6X4": { piv: 1250, vhk: 450, source: "RCA 6X4" },
  "KT120": { pg2: 8, vhk: 200, rg: 0.24e6, rgFixed: 0.051e6, source: "Tung-Sol KT120" },
  "KT150": { pg2: 9, vhk: 300, rg: 0.24e6, rgFixed: 0.051e6, source: "Tung-Sol KT150" },
  "KT77": { pg2: 6, vhk: 150, rg: 0.5e6, rgFixed: 0.25e6, source: "GEC KT77 (1963), design maximum" },
  "EL86": { pg2: 1.75, vhk: 200, rg: 1e6, source: "Philips EL86 (1969)" },
  "6HJ5": { pg2: 6, vhk: 200, rg: 1e6, source: "RCA 6HJ5 (1964); Va max is the plate supply rating" },
  "6KD6": { pg2: 5, vhk: 200, rg: 2.2e6, source: "RCA 6KD6 (1969); Va max is the plate supply rating" },
  "6LF6": { pg2: 5, vhk: 200, rg: 2.2e6, source: "Sylvania Technical Manual p. 322 (6LF6); Va max is the plate supply rating, Ik max the peak cathode current; Pg2, Vhk and Rg not given there: the 6KD6's" },
  "7591": { pg2: 3.3, vhk: 200, rg: 1e6, rgFixed: 0.3e6, source: "Tung-Sol 7591 (1961)" },
  "7868": { pg2: 3.3, vhk: 200, rg: 1e6, rgFixed: 0.3e6, source: "RCA 7868 (1961)" },
  "6973": { pg2: 2, vhk: 200, rg: 1e6, rgFixed: 0.5e6, source: "RCA 6973 (1960)" },
  "ECL86-T": { vhk: 100, rg: 1e6, source: "Philips ECL86 (1970)" },
  "ECL86-P": { pg2: 1.8, vhk: 100, rg: 0.5e6, source: "Philips ECL86 (1970)" },
  "12DW7-H": { vhk: 200, rg: 1e6, rgFixed: 0.25e6, source: "Sylvania 12DW7 (1961)" },
  "12DW7-L": { vhk: 200, rg: 1e6, rgFixed: 0.25e6, source: "Sylvania 12DW7 (1961)" },
  "5751": { vhk: 100, source: "RCA 5751 (1953)" },
  "12AV7": { vhk: 90, source: "GE 12AV7 (1960)" },
  "6922": { vhk: 120, vhkNeg: 60, rg: 1e6, source: "RCA 6922 (1962)" },
  "6SJ7": { pg2: 0.7, vhk: 90, rg: 1e6, source: "RCA 6SJ7 (1948)" },
  "EF184": { pg2: 0.9, vhk: 150, rg: 1e6, source: "Philips EF184 (1970)" },
  "6AU6": { pg2: 0.65, vhk: 180, source: "Mazda 6AU6 / EF94 (1968)" },
  "45": { rg: 1e6, source: "RCA 45" },
  "801A": { rg: 0.5e6, rgFixed: 0.1e6, source: "RCA 801-A (1940)" },
  "813": { pg2: 22, rgFixed: 0.03e6, source: "RCA 813 (1955), class AB1, CCS" },
  "GU-29": { pg2: 3.5, vhk: 100, source: "ГУ-29 sheet; RCA 829B (per half: the sheets rate the pair at 40 W anode, 7 W screen)" },
  "6CW4": { vhk: 100, rg: 2.2e6, rgFixed: 0.5e6, source: "RCA 6CW4 (1963)" },
  "7586": { vhk: 100, rg: 1e6, rgFixed: 0.5e6, source: "RCA 7586 (1960)" },
  "4P1L": { pg2: 1.5, rg: 0.5e6, source: "4П1Л reference data (tec.org.ru)" },
  "GZ37": { piv: 1600, source: "Chelmer GZ37" },
  "5R4GY": { piv: 2800, source: "RCA 5R4-GY (1948)" },
  "5V4G": { piv: 1400, source: "RCA 5V4-G (1941)" },
  "EZ80": { vhk: 500, source: "Philips EZ80 (1969)" },
  "6AX4GT": { piv: 4400, vhk: 300, vhkNeg: 4400, source: "RCA 6AX4-GT (1961), damper ratings" },
  "6D22S": { piv: 6000, vhk: 200, vhkNeg: 600, source: "Svetlana 6D22S (1997)" },
  "26": { rg: 1e6, source: "RCA 26 (typical grid resistor)" },
  "71A": { rg: 0.5e6, source: "RCA 71-A" },
  "6A3": { rg: 0.5e6, rgFixed: 10e3, source: "RCA 6A3" },
  "6B4G": { rg: 0.5e6, rgFixed: 10e3, source: "RCA 6B4-G" },
  "AD1": { rg: 0.7e6, rgFixed: 0.3e6, source: "Philips AD1" },
  "KT90": { vg2: 650, pg2: 8, vhk: 300, source: "Ei KT90" },
  "EL156": { vg2: 450, pg2: 8, rg: 0.1e6, source: "Telefunken EL156" },
  "5687": { vhk: 90, rg: 1e6, source: "Tung-Sol 5687" },
  "12BZ7": { vhk: 180, source: "Sylvania 12BZ7" },
  "E182CC": { rg: 0.47e6, rgFixed: 0.1e6, source: "Philips E182CC / 7044" },
  "5Z3": { piv: 1400, source: "RCA 5Z3" },
  "5Z4": { piv: 1100, source: "RCA 5Z4" },
  "6D14P": { piv: 5600, vhk: 100, vhkNeg: 750, source: "6Д14П reference data (pulse inverse voltage)" },
  "KT100": { vg2: 600, pg2: 8, source: "Shuguang KT100 (Andrey's table; screen dissipation as the KT88)" },
  "KT170": { vg2: 650, pg2: 11, vhk: 300, rg: 0.51e6, source: "Tung-Sol KT170" },
  "ECC99": { vhk: 200, source: "JJ ECC99" },
  "7044": { vhk: 100, vhkNeg: 200, rg: 0.47e6, rgFixed: 0.1e6, source: "Tung-Sol 7044 (1961)" },
  "GU-81M": { vg2: 600, pg2: 120, source: "GU-81 (Polish handbook sheet): Ug2 600 V, Pg2 120 W" },
  "6AL5": { piv: 330, vhk: 330, vhkNeg: 330, source: "RCA 6AL5 (1954)" }
};
TUBE_DATABASE.forEach(t => {
  const L = (t.book && t.book.limits) || {}, own = TUBE_RATINGS[t.commonName] || {}, out = {};
  if (t.vg2Max > 0) out.vg2 = t.vg2Max;
  if (L.pg2) out.pg2 = L.pg2;
  if (L.vkh) out.vhk = L.vkh;
  if (L.vkh_neg) out.vhkNeg = L.vkh_neg;
  if (L.rg) out.rg = L.rg * 1e6;
  if (L.rg_fixed) out.rgFixed = L.rg_fixed * 1e6;
  if (L.v_inverse) out.piv = L.v_inverse;
  ["vg2", "pg2", "vhk", "vhkNeg", "rg", "rgFixed", "piv"].forEach(k => { if (own[k]) out[k] = own[k]; });
  out.source = own.source || (t.book ? `${t.book.source} p. ${t.book.page}` : "");
  t.limits = out;
  // a triode-pentode's sections share one heater and cathode-heater insulation
  const twin = /-P$/.test(t.commonName) && TUBE_DATABASE.find(u => u.commonName === t.commonName.replace(/-P$/, "-T"));
  if (!out.vhk && twin && twin.book && twin.book.limits.vkh) out.vhk = twin.book.limits.vkh;
  t.directlyHeated = /(^|[^n])directly heated/i.test(t.type) || /^(5Ts3S|5U4G|GM-70|845)$/.test(t.commonName);
  // slow-start cathodes, built to warm after the amplifier's tubes (the GZ34 / 5AR4's soft start;
  // TV damper diodes such as the 6Д22С, should one be added): the power-on run's longest warm-up
  t.slowWarm = /^(GZ34|6D22S|6D14P)$/.test(t.commonName);
});

/* Interelectrode capacitances (pF) from the datasheets, for the simulation: triodes { cgk, cga, cak },
   pentodes { cin (control grid to all but the anode), cga, cout (anode to all but the control
   grid) }. A Soviet tube without its own entry takes its Western analog's, else typical values for
   its kind (marked estimated). A pentode connected as a triode: its control grid's capacitance to
   the screen (most of cin) goes to the anode with it, about a third (estimated). */
var TUBE_CAPS = {
  "12AX7": { cgk: 1.6, cga: 1.7, cak: 0.46, source: "RCA 12AX7A" },
  "12AU7": { cgk: 1.6, cga: 1.5, cak: 0.5, source: "RCA 12AU7A" },
  "12AT7": { cgk: 2.2, cga: 1.5, cak: 0.5, source: "RCA 12AT7" },
  "12AY7": { cgk: 1.3, cga: 1.3, cak: 0.6, source: "RCA 12AY7" },
  "6SN7GT": { cgk: 3.0, cga: 4.0, cak: 1.2, source: "RCA 6SN7GTB" },
  "6SL7GT": { cgk: 3.0, cga: 2.8, cak: 3.8, source: "RCA 6SL7GT" },
  "ECC88": { cgk: 3.3, cga: 1.4, cak: 1.8, source: "Philips ECC88" },
  "300B": { cgk: 9, cga: 15, cak: 4.3, source: "Western Electric 300B" },
  "2A3": { cgk: 7.5, cga: 16.5, cak: 5.5, source: "RCA 2A3" },
  "EL84": { cin: 10.8, cga: 0.5, cout: 6.5, source: "Philips EL84" },
  "EL34": { cin: 15.2, cga: 1.1, cout: 8.4, source: "Philips EL34" },
  "KT88": { cin: 16, cga: 1.2, cout: 12, source: "GEC KT88" },
  "6V6GT": { cin: 9, cga: 0.7, cout: 7.5, source: "RCA 6V6GT" },
  "6L6GC": { cin: 10, cga: 0.6, cout: 6.5, source: "RCA 6L6GC" },
  "EF86": { cin: 3.8, cga: 0.05, cout: 5.3, source: "Philips EF86" },
  "KT120": { cin: 29, cga: 1.8, cout: 10, source: "Tung-Sol KT120" },
  "KT150": { cin: 20.5, cga: 1.75, cout: 10, source: "Tung-Sol KT150" },
  "KT77": { cin: 16.5, cga: 1.0, cout: 9.0, source: "GEC KT77" },
  "EL86": { cin: 13, cga: 0.6, cout: 6.8, source: "Philips EL86" },
  "6KD6": { cin: 40, cga: 0.8, cout: 16, source: "RCA 6KD6" },
  "6LF6": { cin: 37, cga: 3.0, cout: 18.5, source: "Sylvania Technical Manual p. 322 (6LF6)" },
  "7591": { cin: 10, cga: 0.25, cout: 5, source: "Tung-Sol 7591" },
  "7868": { cin: 11, cga: 0.15, cout: 4.4, source: "RCA 7868" },
  "6973": { cin: 9, cga: 0.4, cout: 6, source: "RCA 6973" },
  "ECL86-T": { cgk: 2.3, cga: 1.4, cak: 2.5, source: "Philips ECL86" },
  "12DW7-H": { cgk: 1.6, cga: 1.7, cak: 0.44, source: "Sylvania 12DW7" },
  "12DW7-L": { cgk: 1.8, cga: 1.5, cak: 0.4, source: "Sylvania 12DW7" },
  "12AV7": { cgk: 3.1, cga: 1.9, cak: 0.5, source: "GE 12AV7" },
  "6922": { cgk: 3.1, cga: 1.4, cak: 1.75, source: "RCA 6922" },
  "6SJ7": { cin: 6, cga: 0.005, cout: 7, source: "RCA 6SJ7" },
  "EF184": { cin: 10, cga: 0.0055, cout: 3, source: "Philips EF184" },
  "6AU6": { cin: 5.5, cga: 0.0035, cout: 5.0, source: "Mazda 6AU6" },
  "45": { cgk: 4, cga: 7, cak: 3, source: "RCA 45" },
  "801A": { cgk: 4.5, cga: 6.0, cak: 1.5, source: "RCA 801-A" },
  "10Y": { cgk: 4, cga: 7, cak: 3, source: "10Y sheet" },
  "811A": { cgk: 5.9, cga: 5.6, cak: 0.7, source: "RCA 811-A" },
  "813": { cin: 16.3, cga: 0.25, cout: 14, source: "RCA 813" },
  "GU-29": { cin: 14.5, cga: 0.12, cout: 7.0, source: "RCA 829B (ГУ-29 sheet: 13–17, 0.1, 5–9 pF)" },
  "6CW4": { cgk: 4.3, cga: 0.92, cak: 1.8, source: "RCA 6CW4" },
  "7586": { cgk: 4.2, cga: 2.2, cak: 1.4, source: "RCA 7586" },
  "4P1L": { cin: 8.5, cga: 0.1, cout: 9.3, source: "4П1Л reference data (middle of 7.5–9.5 and 7.8–10.8 pF)" },
  "26": { cgk: 2.8, cga: 8.1, cak: 2.5, source: "RCA 26 (grid-filament, grid-plate, plate-filament)" },
  "71A": { cgk: 3.2, cga: 7.5, cak: 2.9, source: "RCA 71-A" },
  "6A3": { cgk: 7.0, cga: 16, cak: 5.0, source: "RCA 6A3" },
  "6B4G": { cgk: 7.0, cga: 16, cak: 5.0, source: "RCA 6B4-G" },
  "PX25": { cgk: 11.4, cga: 14.8, cak: 8.3, source: "Osram PX25" },
  "101D": { cgk: 4.4, cga: 6.4, cak: 2.9, source: "Western Electric 101D" },
  "AD1": { cgk: 8, cga: 23, cak: 5, source: "Philips AD1 (Cag < 23 pF; Cgk, Cak typical, estimated)" },
  "KT90": { cin: 10, cga: 1.8, cout: 29, source: "Ei KT90" },
  "EL156": { cin: 19, cga: 0.5, cout: 7.5, source: "Telefunken EL156" },
  "5687": { cgk: 4.0, cga: 4.0, cak: 0.6, source: "Tung-Sol 5687" },
  "12BZ7": { cgk: 6.5, cga: 2.5, cak: 0.7, source: "Sylvania 12BZ7" },
  "E182CC": { cgk: 6.0, cga: 4.0, cak: 1.1, source: "Philips E182CC" },
  "KT100": { cin: 16, cga: 1.2, cout: 12, source: "Andrey's table (Shuguang KT100)" },
  "KT170": { cin: 22, cga: 1.5, cout: 17, source: "Andrey's table (Tung-Sol KT170)" },
  "ECC99": { cgk: 5.8, cga: 5.1, cak: 0.91, source: "JJ ECC99" },
  "7044": { cgk: 4.8, cga: 6.0, cak: 0.65, source: "Tung-Sol 7044" },
  "GU-81M": { cin: 28.5, cga: 0.1, cout: 23.5, source: "GU-81 (Polish handbook sheet)" }
};
// the same tube under another name
var TUBE_CAPS_LIKE = { "6N8S": "6SN7GT", "6N9S": "6SL7GT", "6S4S": "2A3", "6P3S-E": "6L6GC", "6P6S": "6V6GT", "6P14P": "EL84", "6P14P-EV": "EL84", "6P27S": "EL34", "6CG7": "6SN7GT", "6AQ5A": "6V6GT", "KT66": "6L6GC" };
TUBE_DATABASE.forEach(t => {
  // a rectifier: each anode's capacitance to its cathode (rectifier datasheets seldom give it; a few
  // pF, as a power triode's Cak). It also gives the transformer's leakage inductance somewhere to
  // go when an anode stops conducting, as on the real tube, instead of a jump of the winding's voltage
  if (t.category === "rectifier") { t.caps = { source: "typical for the kind (estimated)", estimated: true, rectifier: { cak: 5e-12 } }; return; }
  if (!t.koren) return;
  const analogs = [TUBE_CAPS_LIKE[t.commonName]].concat((t.book && t.book.analogs) || []);
  let own = TUBE_CAPS[t.commonName], from = "";
  if (!own) { const a = analogs.find(n => n && TUBE_CAPS[n]); if (a) { own = TUBE_CAPS[a]; from = a; } }
  const pent = !!t.koren.Pentode, power = t.category === "power";
  const typical = pent ? (power ? { cin: 12, cga: 0.8, cout: 7 } : { cin: 6, cga: 0.03, cout: 3 }) : (power ? { cgk: 8, cga: 15, cak: 5 } : { cgk: 2, cga: 1.6, cak: 0.6 });
  const c = own && (pent ? own.cin : own.cgk) ? own : typical, pF = 1e-12;
  const caps = { source: c === typical ? "typical for the kind (estimated)" : from ? `as ${from} (${c.source})` : c.source, estimated: c === typical };
  if (pent) {
    caps.pentode = { cin: c.cin * pF, cga: c.cga * pF, cout: c.cout * pF };
    caps.triode = { cgk: c.cin * 2 / 3 * pF, cga: (c.cga + c.cin / 3) * pF, cak: c.cout * pF, estimated: true };
  } else caps.triode = { cgk: c.cgk * pF, cga: c.cga * pF, cak: c.cak * pF };
  t.caps = caps;
});

/* Envelopes for the 3D board view: the bulb's largest diameter d and its seated height h (from the
   base's seat to the top of the glass, top cap not counted), mm, from each datasheet's outline.
   A tube without an entry takes its analog's, else the usual size for its socket (board-3d.js). */
var TUBE_BULBS = {
  "EL84": { d: 22.2, h: 71.4, source: "Mazda EL84" },
  "6P1P": { d: 22.5, h: 65.5, source: "6П1П handbook sheet" },
  "EL34": { d: 32, h: 98, source: "Svetlana EL34" },
  "6L6GC": { d: 39.7, h: 93.7, source: "Mazda 6L6GC" },
  "KT88": { d: 52.4, h: 106.4, source: "RCA 6550" },
  "6V6GT": { d: 30.2, h: 69.8, source: "Mazda 6V6GT" },
  "6AS7G": { d: 52.4, h: 120.7, source: "RCA 6AS7-G" },
  "GZ34": { d: 33.3, h: 72, source: "Philips GZ34" },
  "300B": { d: 61.9, h: 134.9, source: "Western Electric 300B" },
  "6S4S": { d: 52, h: 124, source: "6С4С handbook sheet (140 mm overall)" },
  "6P45S": { d: 45.6, h: 96.6, source: "Svetlana EL509" },
  "6P42S": { d: 46, h: 125, source: "6П42С handbook outline (Ø46, 125 mm max less the cap)" },
  "6P44S": { d: 30.2, h: 87.5, source: "6П44С handbook outline (Ø30.2, 96 mm max with the cap, 8.5 mm pins)" },
  "GU-29": { d: 61, h: 95, source: "ГУ-29 sheet (110 mm overall less the 15 mm pins)" },
  "813": { d: 65.1, h: 168.3, source: "RCA 813 (2-9/16 in, seated 6-5/8 in)" },
  "4P1L": { d: 32, h: 75, source: "4П1Л reference data" },
  "6D22S": { d: 28.5, h: 76, source: "Svetlana 6D22S" },
  "KT170": { d: 68, h: 150, source: "Tung-Sol KT170 outline" },
  "GU-81M": { d: 120, h: 260, source: "GU-81 outline (Ø120, 260 mm max overall)" }
};
var TUBE_BULBS_LIKE = { "6P14P": "EL84", "6P14P-EV": "EL84", "6P27S": "EL34", "6P6S": "6V6GT", "6N13S": "6AS7G", "2A3": "6S4S", "KT100": "KT88" };
TUBE_DATABASE.forEach(t => { const b = TUBE_BULBS[t.commonName] || TUBE_BULBS[TUBE_BULBS_LIKE[t.commonName]]; if (b) t.bulb = b; });

/* Tube sockets sold by GoodComponent (GD-Parts / EIZZ / CMC, www.goodcomponent.com), for the
   valves above: the board footprint and 3D model of the ones that solder into a board, and the
   part number on the BOM's socket line for all of them. Sizes in mm, read off each product's own
   dimension drawing (src "drawing") and its listed specs; scanned 2026-11-03.
     id: the maker's item number (gold: the same socket with gold-plated contacts, its own number)
     p: the shop's product number (its page: TUBE_SOCKET_URL)    base: the valve base it takes
     mount: "pcb" (solders into the board) | "chassis" (top of the chassis, wired) |
            "bottom" (under the chassis plate, wired) | "panel" (on a panel, wired)
     mat, col: body material and colour ("white" ceramic/PTFE, "black", "brown", "tan" plastic)
     cut: the chassis cut-out Ø, screw: mounting screws' centre distance (where the shop gives them)
   A board socket also has
     tail: Ø of the circle its solder tails come down on (bent out past the contacts on most
           noval sockets; straight under the contacts on others), tw: a flat tail's width,
           pins: round pins' Ø by pin number ("1,4": 3.2 …)
     body: its parts as [Ø, z from, z to] above the board; flange: { l: length, d: round part Ø,
           z, t: thickness, hole: screw hole Ø, c: compass angle of the screws' axis from the
           base's key or gap (seen from above, key down; 0: the screws on the key's axis) };
           shield: [Ø, z from, z to] (an aluminium can); ears: [[compass angle, radius, hole Ø]]
           (locating lugs in unplated holes)
   Soviet sockets (shop: "tec", tec.org.ru's catalogue): name is the designation (ПЛК9-2П), id the
   same in Latin letters for footprint names, url the shop's page; their sizes from the shop's
   drawings.
   Left out altogether (Andrey: no drawing, not used): the board sockets with no drawing of where
   their tails come down, at the shop or elsewhere (Parts Connexion, the maker Dongxin's pages,
   tec.org.ru): GZC7-Y-B, GZC8-Y-4, GZC9-F-Y-55, GZC9-Y-3 (its drawing gives no tail circle),
   ПЛ9-4К, ПЛ7-4К. Chassis sockets are wired, so they are listed without one. */
/* exported TUBE_SOCKETS, TUBE_SOCKET_URL, tubeSocketBase, tubeSocketName */
var TUBE_SOCKETS = [
  // ---- noval B9A, solder into the board ----
  { id: "GZS9-F", p: 1181, base: "B9A", mount: "pcb", mat: "plastic", col: "tan", cut: 19.5, screw: 28, src: "drawing",
    tail: 20, tw: 1.6, body: [[18.3, 0, 2], [19.5, 2.8, 8.5]], flange: { l: 34.8, d: 23.2, z: 2, t: 0.8, hole: 3.5, c: 18 } },
  { id: "GZS9-F-D", p: 1523, base: "B9A", mount: "pcb", mat: "plastic", col: "brown", cut: 18, screw: 28, src: "drawing",
    tail: 20, tw: 1.6, body: [[20, 0, 2]], flange: { l: 35, d: 26.6, z: 2, t: 0.8, hole: 3.3, c: 36 }, shield: [24, 2.8, 19] },
  { id: "PCP9-Y-1", p: 1183, base: "B9A", mount: "pcb", mat: "bakelite", col: "black", cut: 19, screw: 27.5, src: "drawing",
    tail: 19, tw: 1.2, body: [[19, 0, 9]], flange: { l: 34.5, d: 27.5, z: 0, t: 0.8, hole: 2.4, c: 162 }, shield: [24, 0.8, 21] },
  { id: "PCP9-Y", p: 454, base: "B9A", mount: "pcb", mat: "bakelite", col: "black", cut: 19, src: "drawing",
    tail: 20, tw: 1.2, body: [[19, 0, 5.2], [23, 5.2, 7], [19, 7, 9]] },
  { id: "GZS9-B-1", p: 1340, base: "B9A", mount: "pcb", mat: "plastic", col: "brown", cut: 23, src: "drawing",
    tail: 20, tw: 1.6, body: [[18.5, 0, 7.5], [23, 7.5, 8.5]] },
  { id: "GZS9-Y", gold: "GZS9-Y-G", p: 1713, base: "B9A", mount: "pcb", mat: "plastic", col: "white", cut: 18, src: "drawing",
    tail: 18, tw: 1.2, body: [[18, 0, 10.3]] },
  { id: "GZS9PC9C", p: 1909, base: "B9A", mount: "pcb", mat: "plastic", col: "brown", src: "drawing",
    tail: 17.5, tw: 1.2, body: [[27, 0, 5], [18, 5, 8.5]], ears: [[180, 16, 2.6], [54, 16, 2.6], [306, 16, 2.6]] },
  { id: "GZC9-A", p: 423, base: "B9A", mount: "pcb", mat: "ceramic", col: "white", cut: 17.8, src: "drawing",
    tail: 18, tw: 1.2, body: [[18, 2, 11]] },
  { id: "GZC9-B", p: 425, base: "B9A", mount: "pcb", mat: "ceramic", col: "white", src: "drawing",
    tail: 20, tw: 1.2, body: [[18, 0, 4], [22.2, 4, 6.6], [18, 6.6, 10]] },
  { id: "GZC9-Y", gold: "GZC9-Y-G", p: 446, base: "B9A", mount: "pcb", mat: "ceramic", col: "white", cut: 25.5, src: "drawing",
    tail: 21.5, tw: 1.6, body: [[22, 0, 9], [25, 9, 11]] },
  { id: "GZC9-Y-1", gold: "GZC9-Y-1-G", p: 448, base: "B9A", mount: "pcb", mat: "ceramic", col: "white", cut: 25.5, src: "drawing",
    tail: 21.5, tw: 1.6, body: [[25, 0, 8], [21.5, 8, 11]] },
  { id: "GZC9-Y-4", gold: "GZC9-Y-4-G", p: 451, base: "B9A", mount: "pcb", mat: "ceramic", col: "white", cut: 21, src: "drawing",
    tail: 20.5, tw: 1.7, body: [[21, 0, 8], [24.5, 8, 10.5]] },
  // ---- miniature B7G (the drawing from Parts Connexion's sheet for it, SOCKET-59028/59029) ----
  { id: "GZC7-Y", gold: "GZC7-Y-G", p: 353, base: "B7G", mount: "pcb", mat: "ceramic", col: "white", cut: 19, src: "drawing",
    tail: 9.5, tw: 1.7, body: [[15.9, 0, 9.8], [18.6, 5.8, 8.3]] },
  // ---- magnoval B9D ----
  { id: "GZC9-Y-2", gold: "GZC9-Y-2-G", p: 1176, base: "B9D", mount: "pcb", mat: "ceramic", col: "white", cut: 26, src: "drawing",
    tail: 26, tw: 1.6, body: [[26, 0, 9.5], [30, 9.5, 11.5]] },
  // ---- octal K8A ----
  { id: "GZC8-Y", gold: "GZC8-Y-G", p: 1170, base: "OCTAL", mount: "pcb", mat: "ceramic", col: "white", cut: 26.5, src: "drawing",
    tail: 26, tw: 2, body: [[26.5, 0, 6.5], [30, 6.5, 14]] },
  { id: "GZC8-Y-2", gold: "GZC8-Y-2-G", p: 384, base: "OCTAL", mount: "pcb", mat: "ceramic", col: "white", cut: 26.5, src: "drawing",
    tail: 26.5, tw: 2, body: [[26.5, 0, 10], [30, 10, 14.5]] },
  { id: "GZC8-Y-5", gold: "GZC8-Y-5-G", p: 1732, base: "OCTAL", mount: "pcb", mat: "ceramic", col: "white", cut: 26, screw: 38.5, src: "drawing",
    tail: 17.5, tw: 1.4, body: [[26, 0, 8], [29.5, 8.8, 14]], flange: { l: 47, d: 29.5, z: 8, t: 0.8, hole: 2.8, c: 0 } },
  { id: "GZC8-Y-7", gold: "GZC8-Y-7-G", p: 1731, base: "OCTAL", mount: "pcb", mat: "ceramic", col: "white", cut: 26, screw: 38.7, src: "drawing",
    tail: 17.5, tw: 1.4, body: [[24.5, 0, 8], [26, 8.8, 14]], flange: { l: 47, d: 29.5, z: 8, t: 0.8, hole: 3.2, c: 0 } },
  { id: "GZS8-F", p: 405, base: "OCTAL", mount: "pcb", mat: "plastic", col: "tan", cut: 30, screw: 38, src: "drawing",
    tail: 17.5, tw: 1.4, body: [[27, 0, 10.5], [30, 11.3, 14.5]], flange: { l: 50, d: 34, z: 10.5, t: 0.8, hole: 3.2, c: 0 } },
  { id: "GZS8-F-1", gold: "GZS8-F-1-G", p: 406, base: "OCTAL", mount: "pcb", mat: "plastic", col: "tan", cut: 30, screw: 38, src: "drawing",
    tail: 17.5, tw: 1.4, body: [[27, 0, 10.5], [30, 11.3, 14.5]], flange: { l: 50, d: 34, z: 10.5, t: 0.8, hole: 3.2, c: 0 } },
  // ---- UX4 (2A3, 300B): machined round pins straight down ----
  { id: "GZC4-T-G", p: 322, base: "UX4", mount: "pcb", mat: "ceramic", col: "white", cut: 26.5, screw: 35, src: "drawing",
    tail: 16.25, pins: { "1": 3.2, "4": 3.2, "2": 2.5, "3": 2.5 }, body: [[26.5, 0, 13], [30, 13, 17]], flange: { l: 42, d: 30, z: 13, t: 1.5, hole: 3.5, c: 90 } },
  // ---- on the chassis or a panel, wired to the board (BOM only) ----
  { id: "GZS9-F2-D", p: 1341, base: "B9A", mount: "chassis", mat: "plastic", screw: 28, cut: 20 },
  { id: "GZC9-F-A", p: 1173, base: "B9A", mount: "chassis", mat: "ceramic", screw: 28, cut: 21.5 },
  { id: "PCP9-F", gold: "PCP9-F-G", p: 1182, base: "B9A", mount: "chassis", mat: "bakelite", screw: 28 },
  { id: "GZC9-C", p: 427, base: "B9A", mount: "chassis", mat: "ceramic", screw: 28, cut: 18 },
  { id: "GZC9-C-1", gold: "GZC9-C-1-G", p: 429, base: "B9A", mount: "bottom", mat: "ceramic", screw: 28, cut: 18 },
  { id: "GZC9-D", gold: "GZC9-D-G", p: 431, base: "B9A", mount: "bottom", mat: "ceramic", screw: 29, cut: 19 },
  { id: "GZC9-F", p: 436, base: "B9A", mount: "chassis", mat: "ceramic", screw: 29, cut: 21.5 },
  { id: "GZC9-F-6", p: 438, base: "B9A", mount: "chassis", mat: "ceramic", screw: 29, cut: 21.5 },
  { id: "GZC9-T-G", p: 435, base: "B9A", mount: "chassis", mat: "ceramic", screw: 29, cut: 21 },
  { id: "GZC9-T1-G", p: 434, base: "B9A", mount: "chassis", mat: "ceramic", screw: 29, cut: 21 },
  { id: "GZC9-T2-G", p: 1729, base: "B9A", mount: "chassis", mat: "ceramic", screw: 29, cut: 21 },
  { id: "GZC9-T3-G", p: 1728, base: "B9A", mount: "chassis", mat: "ceramic", screw: 29, cut: 21 },
  { id: "GZC9-D1-G", p: 433, base: "B9A", mount: "chassis", mat: "PTFE", screw: 29, cut: 21 },
  { id: "CMCB-9", p: 418, base: "B9A", mount: "chassis", mat: "bakelite", screw: 29, cut: 21 },
  { id: "CMCT-9", p: 419, base: "B9A", mount: "chassis", mat: "PTFE", screw: 29, cut: 21 },
  { id: "EZ-1309A", p: 1864, base: "B9A", mount: "chassis", mat: "bakelite", screw: 29, cut: 21 },
  { id: "EZ-1309B", p: 2008, base: "B9A", mount: "chassis", mat: "bakelite", screw: 29, cut: 21 },
  { id: "EZ-9B", p: 1805, base: "B9A", mount: "chassis", mat: "PI", screw: 30, cut: 21 },
  { id: "GZC7-F", gold: "GZC7-F-G", p: 350, base: "B7G", mount: "chassis", mat: "ceramic", screw: 22.5, cut: 16 },
  { id: "GZC7-D1-G", p: 373, base: "B7G", mount: "chassis", mat: "PTFE", screw: 30, cut: 21 },
  { id: "GZC9-2", p: 420, base: "B9D", mount: "chassis", mat: "ceramic", screw: 35, cut: 26 },
  { id: "GZC9-2-F", gold: "GZC9-2-F-G", p: 421, base: "B9D", mount: "bottom", mat: "ceramic", screw: 39, cut: 26 },
  { id: "GZC8-T1-G", p: 377, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 35, cut: 27, note: "straight pins, also on a board; no drawing" },
  { id: "GZC8-T2-G", p: 2003, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 35, cut: 27, note: "straight pins, also on a board; no drawing" },
  { id: "GZC8-T3-G", p: 1559, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 35, cut: 27 },
  { id: "GZC8-T-G", p: 376, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 35, cut: 27 },
  { id: "GZC8-D1-G", p: 374, base: "OCTAL", mount: "chassis", mat: "PTFE", screw: 35, cut: 27 },
  { id: "GZC8-1", gold: "GZC8-1-G", p: 378, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 35, cut: 26.5 },
  { id: "GZC8-1-A", gold: "GZC8-1-A-G", p: 380, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 38.5, cut: 25 },
  { id: "GZC8-1-B", gold: "GZC8-1-B-G", p: 382, base: "OCTAL", mount: "bottom", mat: "ceramic", screw: 38.5, cut: 26.5 },
  { id: "GZC8-Y-1", gold: "GZC8-Y-1-G", p: 386, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 35, cut: 26.5 },
  { id: "GZC8-Y-3", gold: "GZC8-Y-3-G", p: 388, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 38.7, cut: 26 },
  { id: "GZC8-Y-6", gold: "GZC8-Y-6-G", p: 1730, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 38.5, cut: 26 },
  { id: "8MPC1", gold: "8MPC1-G", p: 1869, base: "OCTAL", mount: "chassis", mat: "ceramic", screw: 39, cut: 36 },
  { id: "GZC8-NS", gold: "GZC8-NS-G", p: 396, base: "OCTAL", mount: "panel", mat: "ceramic", screw: 45 },
  { id: "GZS8-A", p: 401, base: "OCTAL", mount: "chassis", mat: "bakelite", screw: 33.3, cut: 25 },
  { id: "GZS8-B", p: 403, base: "OCTAL", mount: "chassis", mat: "bakelite", screw: 38, cut: 26.5 },
  { id: "GZS8-B-1", gold: "GZS8-B1-G", p: 1773, base: "OCTAL", mount: "bottom", mat: "bakelite", screw: 38, cut: 26.5 },
  { id: "GZS8-F-2", gold: "GZS8-F-2-G", p: 407, base: "OCTAL", mount: "chassis", mat: "plastic", screw: 38, cut: 30 },
  { id: "S8WPF", gold: "S8WPF-G", p: 408, base: "OCTAL", mount: "chassis", mat: "bakelite", screw: 39.5, cut: 29 },
  { id: "S8WPI", p: 409, base: "OCTAL", mount: "chassis", mat: "bakelite", cut: 29 },
  { id: "CMCB-8", p: 412, base: "OCTAL", mount: "chassis", mat: "bakelite", screw: 35, cut: 27 },
  { id: "CMCT-8", p: 413, base: "OCTAL", mount: "chassis", mat: "PTFE", screw: 35, cut: 27 },
  { id: "EZ-1308A", p: 1865, base: "OCTAL", mount: "chassis", mat: "bakelite", screw: 35, cut: 27 },
  { id: "EZ-1308B", p: 2007, base: "OCTAL", mount: "chassis", mat: "bakelite", screw: 35, cut: 27 },
  { id: "EZ-8B", p: 1807, base: "OCTAL", mount: "bottom", mat: "PI", screw: 36, cut: 27 },
  { id: "GZC4-1", gold: "GZC4-1-G", p: 314, base: "UX4", mount: "panel", mat: "ceramic", screw: 45 },
  { id: "GZC4-2", p: 315, base: "UX4", mount: "chassis", mat: "ceramic", screw: 39.5, cut: 30.5 },
  { id: "GZC4-2-1", p: 321, base: "UX4", mount: "bottom", mat: "ceramic", screw: 39.5, cut: 30.5 },
  { id: "GZC4-T1-G", p: 323, base: "UX4", mount: "chassis", mat: "ceramic", screw: 35, cut: 27 },
  { id: "GZC4-T2-G", p: 1558, base: "UX4", mount: "chassis", mat: "ceramic", screw: 35, cut: 27 },
  { id: "GZC4-D-G", p: 324, base: "UX4", mount: "chassis", mat: "PTFE", screw: 35, cut: 27 },
  { id: "GZC4-D1-G", p: 372, base: "UX4", mount: "chassis", mat: "PTFE", screw: 35, cut: 27 },
  { id: "GZS4-2", p: 328, base: "UX4", mount: "chassis", mat: "bakelite", cut: 29 },
  { id: "GZS4-F", p: 329, base: "UX4", mount: "chassis", mat: "bakelite", screw: 38, cut: 29 },
  { id: "CMCB-4", p: 414, base: "UX4", mount: "chassis", mat: "bakelite", screw: 35, cut: 27 },
  { id: "CMCT-4", p: 415, base: "UX4", mount: "chassis", mat: "PTFE", screw: 35, cut: 27 },
  { id: "300B-DG", p: 1884, base: "UX4", mount: "chassis", mat: "PTFE", note: "Ø65, screws 52 mm apart (diagonal)" },
  { id: "GZC6-1", gold: "GZC6-1-G", p: 343, base: "UX6", mount: "panel", mat: "ceramic", screw: 44.5 },
  { id: "GZC6-2", gold: "GZC6-2-G", p: 345, base: "UX6", mount: "chassis", mat: "ceramic", screw: 39, cut: 31 },
  { id: "GZC6-2-1", p: 1774, base: "UX6", mount: "bottom", mat: "ceramic", screw: 39, cut: 31 },
  { id: "GZC4-3B", p: 319, base: "JUMBO", mount: "chassis", mat: "ceramic" },
  { id: "GZC4-D2-G", p: 326, base: "JUMBO", mount: "chassis", mat: "ceramic", note: "screws on a 49 × 49 square" },
  { id: "EZ-845-D", p: 1768, base: "JUMBO", mount: "chassis", mat: "PTFE", note: "screws on a 49 × 49 square" },
  { id: "FU50R", gold: "FU50R-G", p: 391, base: "GU50", mount: "chassis", mat: "ceramic" },
  { id: "GZC7-C", p: 348, base: "B7A", mount: "chassis", mat: "ceramic" },
  { id: "GZC7-4", p: 358, base: "GM70", mount: "panel", mat: "ceramic" },
  // ---- Soviet sockets (ПЛК, ПЛ, ПП; and the Chinese ones made to them), as sold by tec.org.ru;
  //      name: the designation, id: the same in Latin letters (footprint names stay ASCII) ----
  // on the board, from the shop's drawings
  { id: "PLK9-2P", name: "ПЛК9-2П", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_2p/190-1-0-2778", base: "B9A", mount: "pcb", mat: "ceramic", col: "white", src: "drawing",
    tail: 20, tw: 1.2, body: [[18, 0, 10], [22.2, 2.9, 7.1]] },
  { id: "PLK7-1P", name: "ПЛК7-1П", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk7_1p/190-1-0-3362", base: "B7G", mount: "pcb", mat: "ceramic", col: "white", src: "drawing",
    tail: 9.5, tw: 1.7, body: [[16, 0, 10.2], [19, 6.5, 9]] },
  { id: "PLK8-PO", name: "ПЛК8-ПО", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk8_po/190-1-0-3189", base: "OCTAL", mount: "pcb", mat: "ceramic", col: "white", src: "drawing",
    tail: 17.5, tw: 2, body: [[26.5, 0, 14.5], [30, 4.7, 10.6]] },
  // on the chassis, wired
  { id: "PLK9-F", name: "ПЛК9-Ф", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_f/190-1-0-2220", base: "B9A", mount: "chassis", mat: "ceramic", screw: 28, cut: 22 },
  { id: "PLK9-D40", name: "ПЛК9-Д40", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_d40/190-1-0-2869", base: "B9A", mount: "chassis", mat: "ceramic", note: "with a 40 mm valve clamp" },
  { id: "PLK9-D55", name: "ПЛК9-Д55", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_d55/190-1-0-1378", base: "B9A", mount: "chassis", mat: "ceramic", note: "with a 55 mm valve clamp" },
  { id: "PLK9-D60", name: "ПЛК9-Д60", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_d60/190-1-0-1762", base: "B9A", mount: "chassis", mat: "ceramic", note: "with a 60 mm valve clamp" },
  { id: "PLK9-E46", name: "ПЛК9-Э46", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_eh46/190-1-0-1519", base: "B9A", mount: "chassis", mat: "ceramic", note: "with a 46 mm shield" },
  { id: "PLK9-E75", name: "ПЛК9-Э75", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk9_eh75/190-1-0-2759", base: "B9A", mount: "chassis", mat: "ceramic", note: "with a 75 mm shield" },
  { id: "PL9-3PE-55", name: "ПЛ9-3ПЭ-55", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/pl9_3peh_55/190-1-0-4718", base: "B9A", mount: "chassis", mat: "plastic", note: "with a 55 mm shield" },
  { id: "PLK7-F", name: "ПЛК7-Ф", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk7_f/190-1-0-4087", base: "B7G", mount: "chassis", mat: "ceramic" },
  { id: "PLK7-D55", name: "ПЛК7-Д55", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk7_d55/190-1-0-3590", base: "B7G", mount: "chassis", mat: "ceramic", note: "with a 55 mm valve clamp" },
  { id: "PLK7-E46", name: "ПЛК7-Э46", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk7_eh46/190-1-0-1774", base: "B7G", mount: "chassis", mat: "ceramic", screw: 22.5, note: "with a 46 mm shield" },
  { id: "PLK7-E55", name: "ПЛК7-Э55", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk7_eh55/190-1-0-1775", base: "B7G", mount: "chassis", mat: "ceramic", screw: 22.5, note: "with a 55 mm shield" },
  { id: "PLK7-E60", name: "ПЛК7-Э60", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk7_eh60/190-1-0-4144", base: "B7G", mount: "chassis", mat: "ceramic", screw: 22.5, note: "with a 60 mm shield" },
  { id: "PL7-2KE-46", name: "ПЛ7-2КЭ-46", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/pl7_2keh_46/190-1-0-3763", base: "B7G", mount: "chassis", mat: "ceramic", screw: 22.2, note: "with a 46 mm shield" },
  { id: "PL7-2KE-55", name: "ПЛ7-2КЭ-55", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/pl7_2keh_55/190-1-0-3762", base: "B7G", mount: "chassis", mat: "ceramic", screw: 22.2, note: "with a 55 mm shield" },
  { id: "PL7-1K", name: "ПЛ7-1К", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/pl7_1k/190-1-0-1806", base: "B7G", mount: "chassis", mat: "ceramic" },
  { id: "PP-7", name: "ПП-7", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/pp_7/190-1-0-2120", base: "B7G", mount: "chassis", mat: "ceramic", screw: 23, cut: 16 },
  { id: "PL8-1P", name: "ПЛ8-1П", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/radiolampy_oktalnye/pl8_1p/246-1-0-1481", base: "OCTAL", mount: "chassis", mat: "bakelite" },
  { id: "PL8-3P", name: "ПЛ8-3П", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/radiolampy_oktalnye/pl8_3p/246-1-0-4836", base: "OCTAL", mount: "chassis", mat: "bakelite", cut: 27.5 },
  { id: "PL8-1K", name: "ПЛ8-1К", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/radiolampy_oktalnye/pl8_1k_panel_lampovaja/246-1-0-3116", base: "OCTAL", mount: "chassis", mat: "ceramic" },
  { id: "PLK8-2V", name: "ПЛК8-2в", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/radiolampy_oktalnye/plk8_2p/246-1-0-1400", base: "OCTAL", mount: "chassis", mat: "ceramic" },
  { id: "PL24SH-2K", name: "ПЛ24Ш-2К", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/pl24sh_2k_magnoval/190-1-0-1756", base: "B9D", mount: "chassis", mat: "ceramic" },
  { id: "PLKM-2", name: "ПЛКМ-2", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plkm_2/190-1-0-3390", base: "B9D", mount: "chassis", mat: "ceramic", screw: 35, cut: 26 },
  { id: "PLKM-4-1", name: "ПЛКМ-4/1", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plkm_4_1/190-1-0-4204", base: "B9D", mount: "chassis", mat: "ceramic" },
  { id: "PLK-300B", name: "ПЛК-300B", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk_300b/190-1-0-2024", base: "UX4", mount: "chassis", mat: "ceramic", screw: 45 },
  { id: "PLK-GU50", name: "ПЛК-ГУ50", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk_gu50/190-1-0-3383", base: "GU50", mount: "chassis", mat: "ceramic", cut: 33 },
  { id: "PLK-6S33S", name: "ПЛК-6С33С-Gold", shop: "tec", url: "https://tec.org.ru/board/ehlekrovakuumnye_pribory/lamppovye_paneli/plk_6s33s_gold_china/190-1-0-3389", base: "B7A", mount: "chassis", mat: "ceramic", cut: 26, note: "screws 68 mm apart across the diagonal" }
];
/* A socket's page: GoodComponent's by its product number, or the address it carries */
var TUBE_SOCKET_URL = s => s.url || `https://www.goodcomponent.com/products/vacuum-tube-soket/socket/${s.p}.html`;
/* How a socket is named on the BOM and in titles: GoodComponent's item number, or a Soviet
   designation with its Latin spelling (for the PDFs' fonts) and where to buy it */
var tubeSocketName = s => s.name ? `${s.name} (${s.id}, tec.org.ru)` : `GoodComponent ${s.id}${s.gold ? ` (gold pins: ${s.gold})` : ""}`;
/* The base a valve fits, as TUBE_SOCKETS names it (null: wire leads, nuvistors, the other glass bases) */
function tubeSocketBase(t) {
  const s = (t && t.socket) || "";
  if (/Magnoval|B9D/i.test(s)) return "B9D";
  if (/Noval|B9A/i.test(s)) return "B9A";
  if (/B7G|^Miniature/i.test(s)) return "B7G";
  if (/Octal|K8A/i.test(s)) return "OCTAL";
  if (/UX4/i.test(s)) return "UX4";
  if (/Jumbo/i.test(s)) return "JUMBO";
  if (/GU-50/i.test(s)) return "GU50";
  if (/GM-70/i.test(s)) return "GM70";
  if (t && t.commonName === "6S33S-V") return "B7A";
  return null;
}
