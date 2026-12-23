/* Bill of materials. BomLib.build() groups the circuit's parts into BOM lines
   (same kind, value, rating and part number on one line; sections of a dual
   tube or a ganged switch, V1.1 / V1.2, count as one part), and the writers
   turn a BOM into TXT, CSV, XLSX (a minimal Office Open XML workbook in a
   stored zip) or PDF (through PdfExport). No dependencies besides CadLib and
   PdfExport, which the CAD page loads first. */
(function (root) {
  "use strict";
  const SHOPS = ["dk", "mouser", "lcsc"];   // the shops a line can be bought from: DigiKey, Mouser, LCSC
  const COLUMNS = [
    { key: "item", title: "Item" }, { key: "qty", title: "Qty" }, { key: "refs", title: "Designators" },
    { key: "desc", title: "Description" }, { key: "value", title: "Value" }, { key: "rating", title: "Rating / data" },
    { key: "sim", title: "Sim. max" }, { key: "partno", title: "Part number" }, { key: "dk", title: "DigiKey #" }, { key: "mouser", title: "Mouser #" }, { key: "lcsc", title: "LCSC #" }, { key: "pkg", title: "Package" },
    { key: "price", title: "Unit price" }, { key: "total", title: "Line total" }
  ];
  // parts without a designator (frame, note, ground, sheet connector) never appear;
  // sources and instruments only when asked for
  const BENCH = new Set(["vdc", "isrc", "vcvs", "vccs", "siggen", "rfport", "spblock", "pickup", "phono", "mains", "scope", "biasprobe", "loadbox", "variac"]);

  // A capacitor's voltage rating for the bill (when the part has none set): the first of its makers' standard ratings at or
  // above the simulated peak voltage across it plus a 25 % margin (the part runs at 80 % or less
  // of its rating). Electrolytics stop at 550 V; above that the line asks for a series string of
  // 450 V parts (each with its balancing resistor). Film and ceramic parts go up to 3 kV.
  const CAP_V = {
    electrolytic: [6.3, 10, 16, 25, 35, 50, 63, 100, 160, 200, 250, 350, 400, 450, 500, 550],
    capacitor: [50, 63, 100, 160, 200, 250, 400, 630, 1000, 1250, 1600, 2000, 3000]
  };
  const CAP_MARGIN = 1.25;
  function capRating(type, vpk) {
    const list = CAP_V[type];
    if (!list || !(vpk >= 0)) return "";
    const need = vpk * CAP_MARGIN, v = list.find(x => x >= need - 1e-9);
    if (v !== undefined) return v + " V";
    const top = type === "electrolytic" ? 450 : list[list.length - 1];
    return Math.ceil(need / top) + " × " + top + " V in series";
  }

  // what a part is on the bill: [description, value, rating]
  function describe(c, n) {
    const L = root.CadLib, f = L.fmtEng, p = c.params;
    switch (c.type) {
      case "resistor": { const b = L.RES_BODIES && L.RES_BODIES[p.body]; return [b ? (b.kind === "cement" ? `Resistor, cement (${b.maker} ${p.body})` : `Resistor, aluminium housed, chassis mount (${b.maker} ${p.body})`) : "Resistor", f(p.r, "Ω"), +p.w ? p.w + " W" : ""]; }
      case "pot": return p.body === "3296W" ? ["Trimmer, multi-turn, Bourns 3296W", f(p.r, "Ω"), "0.5 W, 25 turns"] : ["Potentiometer, " + (p.taper === "log" ? "audio (log)" : "linear"), f(p.r, "Ω"), ""];
      case "attn": return ["Stepped attenuator, 24-step ladder (one channel)", f(+p.r, "Ω"), "log, 0.1 % resistors"];
      case "capacitor": { const m = L.FILMCAPS && L.FILMCAPS[p.model]; return [m ? { x2: "Capacitor, class X2 (mains)", y2: "Capacitor, class Y2 (mains to earth)", oil: "Capacitor, paper in oil" }[m.kind] : "Capacitor", f(p.c, "F"), [+p.v ? p.v + " V" : "", +p.vac ? p.vac + " V AC" : ""].filter(Boolean).join(", ")]; }
      case "electrolytic": return ["Capacitor, electrolytic", f(p.c, "F"), (+p.v ? p.v + " V" : "") + (+p.irip > 0 ? `${+p.v ? ", " : ""}${f(+p.irip, "A")} ripple` : "")];
      case "capcan": { const m = L.CANCAPS[p.model]; return ["Capacitor, electrolytic, multi-section can", m ? m.cs.map(x => Math.round(x * 1e6)).join(" + ") + " µF" : "", m ? `${m.v} V, common minus` : ""]; }
      case "inductor": { const m = L.CHOKE_TX && L.CHOKE_TX[p.model]; return ["Choke", m ? `${m.name}, ${f(p.l, "H")}` : f(p.l, "H"), "DCR " + f(p.dcr, "Ω") + (+p.imax > 0 ? ", " + f(+p.imax, "A") + " DC" : "")]; }
      case "switch": return ["Changeover switch" + (n > 1 ? ", " + n + " poles" : ""), "", ""];
      case "spst": if (p.kind === "standby") return ["Standby switch, toggle, on–off" + (n > 1 ? ", " + n + " poles" : ""), "", "rated for the B+ (DC) it breaks"];
        return [p.kind === "toggle" ? "Toggle switch, on–off" + (n > 1 ? ", " + n + " poles" : "") : `Push button, normally ${p.kind === "nc" ? "closed" : "open"}`, "", p.kind === "toggle" ? "" : "6 × 6 mm tactile"];
      case "footsw": return ["Footswitch, 3PDT, latching", "", "solder lugs, 12 mm bushing"];
      case "mainssw": return p.kind === "toggle" ? ["Mains switch, toggle, DPST", "", "6 A 250 V AC"] : ["Mains switch, rocker, DPST, lit", `neon ${p.mains === "120" ? "120" : "230"} V`, "10 A 250 V AC"];
      case "reverb": { const m = L.reverbModel(p); return ["Reverb tank (spring)", m.code, `${L.REVERB.types[m.t].name}, in ${f(m.zi, "Ω")}, out ${f(m.zo, "Ω")}, decay ${(L.REVERB.decay[p.decay] || "").replace(/ \(.*/, "")}`]; }
      case "loadbox": return [p.kind === "resistive" ? "Dummy load (bench)" : "Reactive load box (bench)", `${p.z} Ω`, `${p.pw} W${p.att !== "off" ? `, speaker out ${p.att} dB` : ""}`];
      case "variac": return ["Variac (bench)", `${p.mains} V`, `${p.a} A`];
      case "biasprobe": return ["Bias probe, 1 Ω (bench)", p.base === "b9a" ? "noval" : "octal", ""];
      case "delayrelay": { const m = L.DELAY_RELAYS[p.model] || {}; return ["Delay relay, thermal (octal socket)", `Amperite ${p.model}`, m.vh ? `${m.vh} V heater, ${m.t} s, normally open, ${m.contacts}` : ""]; }
      case "rotary": return ["Rotary switch", `${n} pole${n > 1 ? "s" : ""}, ${p.ways} ways`, ""];
      case "relay": { const m = L.RELAYS[p.model] || {}; return ["Relay, " + (m.poles > 1 ? "DPDT" : "SPDT"), `${m.maker || "Omron"} ${m.order ? m.order(p.v) : `${p.model} DC${p.v}`}`, m.use || ""]; }   // Omron's ordering code: model, then the coil as DC12
      case "vactrol": { const m = L.VACTROLS[p.model] || {}; return [m.fet ? "Optocoupler, LED and photo-FET" : "Optocoupler, LED and photoresistor (vactrol)", p.model, m.r10 ? `${f(m.r10, "Ω")} at 10 mA, ${f(m.rdark, "Ω")} dark` : ""]; }
      case "pickup": return ["Guitar pickup (source)", f(p.l, "H") + " " + f(p.r, "Ω"), ""];
      case "phono": return ["Phono cartridge (source)", f(p.mv, "V"), ""];
      case "speaker": {
        const q = p.model === "ts" && (L.SPEAKER_PRESETS || []).find(k => ["r", "re", "le", "fs", "qms", "qes"].every(x => Math.abs(k[x] - p[x]) <= 1e-9 * Math.max(1, Math.abs(k[x])))), hp = q && q.id.startsWith("hp"), named = q && /^(Jensen|Celestion)/.test(q.name);
        return [hp ? "Headphones (load)" : named ? `Loudspeaker, ${q.name.replace(/,.*/, "")}` : "Loudspeaker", f(p.r, "Ω"), hp ? q.name.replace(/^Headphones, /, "") : named ? (q.name.match(/\((.*)\)/) || ["", ""])[1] : ""];
      }
      case "opt_se": { const m = L.optModel && L.optModel({ type: "opt_se", params: p }); return ["Output transformer, single-ended", (m ? m.name + " " : "") + f(p.zp, "") + ":" + f(p.zs, "Ω"), m ? `${m.w} W, ${m.ma} mA DC` : "Lp " + f(p.lp, "H") + ", DCR " + f(p.dcrp, "Ω")]; }
      case "opt_cat": { const m = L.OUTPUT_TX[p.model] || {}; return ["Output transformer, single-ended", m.name || p.model, m.w + " W, " + m.ma + " mA DC"]; }
      case "opt_pp": { const m = L.optModel && L.optModel({ type: "opt_pp", params: p }); return ["Output transformer, push-pull", (m ? m.name + " " : "") + f(p.zaa, "") + ":" + f(p.zs, "Ω"), m ? `${m.w} W, UL tap ${p.tap} %` : "UL tap " + p.tap + " %, Lp " + f(p.lp, "H")]; }
      case "ptx": return ["Power transformer", p.vrms + "-0-" + p.vrms + " V", p.freq + " Hz"];
      case "sovtx": { const m = L.sovTx(p.model); return ["Mains transformer", m.name, `${m.va} W, 220 V primary: ${m.windings.map(w => `${w.pins.join("-")} ${w.v.join("/")} V ${w.i} A`).join(", ")}`]; }
      case "htx": { const h = L.heaterTx(p.model, p.tap, p.wiring); return ["Heater transformer", "Hammond " + h.id, `${h.vs} V${h.ct ? " CT" : ""} ${h.ia} A, ${h.dual ? "117/234" : h.vp} V primary`]; }
      case "ptx_cat": { const m = L.POWER_TX[p.model] || {}; return ["Power transformer", m.name || p.model, m.rated + "; heaters " + m.heaters]; }
      case "tube": { const t = L.tubeByName(p.tube); return ["Vacuum tube" + (t && t.type ? ", " + t.type.toLowerCase() : ""), p.tube, t && t.socket ? t.socket : ""]; }
      case "diode": { const d = L && L.DIODES && L.DIODES[p.model]; return ["Diode", p.model, d ? `${d.v} V ${d.i} A ${d.pkg}` : ""]; }
      case "bridge": { const b = L && L.BRIDGES && L.BRIDGES[p.model]; return ["Bridge rectifier", p.model, b ? `${b.v} V ${b.i} A ${b.pkg}` : ""]; }
      case "fuse": return p.speed === "TF" ? ["Thermal fuse (thermal cutoff)", `${p.tc || 130} °C`, `${f(+p.a, "A")}, 250 V AC`]
        : [`Fuse, ${p.speed === "F" ? "fast-acting" : "time-lag"}, ${{ "6.3x32": "6.3 × 32 mm", TR5: "TR5" }[p.size] || "5 × 20 mm"}${p.holder === "panel" && p.size !== "TR5" ? ", with a panel fuse holder" : ""}`, `${p.speed}${f(+p.a, "A")}`, "250 V"];
      case "ntc": { const m = L.NTCS[p.model] || {}; return ["Inrush current limiter (NTC)", p.model, m.r25 ? `${m.r25} Ω cold, ${m.imax} A max` : ""]; }
      case "mov": { const m = L.MOVS[p.model] || {}; return ["Varistor (MOV)", p.model, m.vrms ? `${m.vrms} V AC, ${m.v1ma} V at 1 mA` : ""]; }
      case "cmchoke": { const m = L.CMCHOKES[p.model] || {}; return ["Common-mode choke, Schaffner", p.model, m.l ? `2 × ${f(m.l, "H")}, ${m.a} A, 300 V AC` : ""]; }
      case "jack": { const j = L.JACKS[p.kind] || {}; return j.at ? [j.use.replace(/ \(.*\)$/, ""), j.mpn || "", j.rating || ""] : ["Jack socket", j.use || "", ""]; }
      case "iec": return ["IEC mains inlet, C14", "", "250 V 10 A"];
      case "terminal": return ["Terminal block", `${p.ways} ways`, `${p.pitch} mm pitch`];
      case "header": return ["Pin header, 2.54 mm", `1 × ${p.ways}`, ""];
      case "faston": return ["Quick-connect tab, board mount", `${p.size} mm`, ""];
      case "molex": { const m = L.MOLEX[p.family] || L.MOLEX.kk254, n = L.molexPins(p), ra = L.molexRA ? L.molexRA(p) : p.mount === "ra"; return [`Connector header, Molex ${m.name} ${m.series(ra)}, ${ra ? "right-angle" : "vertical"}`, `${m.rows === 2 ? `2 × ${n / 2}` : `1 × ${n}`}, ${m.pitch} mm`, `${L.molexAmps ? L.molexAmps(m, n) : m.a} A, ${m.volts} V`]; }
      case "xt": { const m = L.XTS[p.model] || {}; return [`Power connector, Amass ${m.s || "XT"} ${m.g === "F" ? "female" : "male"}${m.spark ? ", anti-spark" : ""}, ${{ pw: "right-angle PCB", pb: "vertical PCB", v: "solder cups", cable: "cable" }[m.mount] || ""}`, p.model, m.a ? `${m.a} A, ${m.v} V DC` : ""]; }
      case "zener": { const z = L.ZENERS[p.model] || {}; return z.tvs ? ["TVS diode, unidirectional", p.model, `${z.vwm} V stand-off, ${z.ppk} W peak`] : ["Zener diode", p.model, z.bv + " V, " + z.p + " W"]; }
      case "crd": { const m = L.CRDS && L.CRDS[p.model] || {}; return ["Current-regulator diode", p.model, m.i ? `${f(m.i, "A")}, ${m.pov} V, ${m.pkg}` : ""]; }
      case "ota": return ["Operational transconductance amplifier", p.model, "DIP-16, dual"];
      case "diffrx": return ["Balanced line receiver", p.model, "DIP-8, THAT Corp."];
      case "micpre": { const m = L.MIC_PRE[p.model] || {}; return ["Microphone preamplifier", p.model, m.pkg ? `${m.pkg}, ${m.maker}` : ""]; }
      case "balout": return ["Balanced line driver", p.model, "DIP-8, THAT Corp."];
      case "vca": return ["Voltage-controlled amplifier", p.model, "SIP-8, THAT Corp."];
      case "bargraph": return ["LED bar-graph driver", p.model, "DIP-18"];
      case "chargepump": { const m = L.CHARGE_PUMPS[p.model] || {}; return ["Charge-pump voltage inverter", p.model, `DIP-8, ${m.use || ""}; two ${m.cap ? Math.round(m.cap * 1e6) + " µF" : ""} electrolytics`]; }
      case "ccsic": return ["Current source IC", p.model, "TO-92, set by a resistor (67.7 mV / R)"];
      case "optocoupler": { const m = L.OPTOS && L.OPTOS[p.model] || {}; return ["Optocoupler, phototransistor", p.model, m.ctr ? `CTR ${Math.round(m.ctr[0] * 100)}–${Math.round(m.ctr[1] * 100)} %, DIP-4` : ""]; }
      case "led": { const l = L.LEDS[p.color] || {}; return ["LED, " + p.color, "", l.vf + " V at 10 mA, " + l.i * 1000 + " mA max"]; }
      case "npn": case "pnp": { const m = L.BJTS[p.model]; return ["Transistor, " + c.type.toUpperCase(), p.model, m ? L.semiRating(m) : ""]; }
      case "nmos": case "pmos": { const m = L.MOSFETS[p.model], dep = m && (c.type === "nmos" ? m.vto < 0 : m.vto > 0); return ["MOSFET, " + (c.type === "nmos" ? "N" : "P") + "-channel" + (dep ? ", depletion" : ""), p.model, m ? L.semiRating(m) : ""]; }
      case "njf": case "pjf": { const m = L.JFETS[p.model]; return ["JFET, " + (c.type === "njf" ? "N" : "P") + "-channel", p.model, m ? `${m.v} V, ${m.p} W, ${m.pkg}` : ""]; }
      case "reg": { const m = L.REGS[p.model]; return ["Voltage regulator" + (m ? (m.adj ? ", adjustable" : ", fixed") + (m.pol < 0 ? ", negative" : "") : ""), p.model, m ? `${m.use}, ${m.pkg}` : ""]; }
      case "mcu": { const b = root.McuBoards ? root.McuBoards.get(p.board) : null; if (b && b.bare) return ["Microcontroller", b.mpn, `${b.chip}, DIP-${b.tiny ? 8 : 28}, ${b.bare.xtal ? `${b.bare.xtal / 1e6} MHz crystal` : `${b.fcpu / 1e6} MHz internal clock`}; a socket is usual`]; return ["Microcontroller board", b ? b.name : p.board, b ? `${b.chip}, ${b.elec.vcc} V pins; on header sockets, 2.54 mm` : ""]; }
      case "lcd": { const T = root.TubeLcd, m = T && T.MODELS[p.model || "1602"]; if (!m) return ["Display module", p.model, ""]; const i2c = m.kind === "char" && p.iface === "i2c";
        if (m.kind === "rgb") return ["Addressable RGB LEDs, WS2812B", m.title, `${m.n} pixel${m.n > 1 ? "s" : ""}, ${m.pcb[0]} × ${m.pcb[1]} mm, ${m.vmin}–${m.vmax} V`];
        if (m.kind === "led") return [m.ctl === "max7219" ? `LED display module, MAX7219${m.chips > 1 ? ` ×${m.chips}` : ""}` : m.ctl === "tm1637" ? "LED display module, TM1637 (CLK, DIO)" : "LED display backpack, HT16K33 (I²C)", m.title, `${m.pcb[0]} × ${m.pcb[1]} mm, ${m.vmin}–${m.vmax} V${m.ctl === "ht16k33" ? `, address 0x${T.HT_ADDR(p.addr).toString(16).toUpperCase()}` : ""}`];
        return [m.kind === "char" ? `Character LCD module, HD44780${i2c ? ", on a PCF8574 I²C backpack" : ""}` : m.oled ? "OLED display module" : "Graphic LCD module", m.title, `${m.kind === "char" ? (T.BACKLIGHTS[p.backlight || "blue"] || {}).name + " backlight, " : ""}${m.pcb[0]} × ${m.pcb[1]} mm, ${m.vmin}–${m.vmax} V${i2c ? `, address 0x${T.I2C_ADDR(p.addr).toString(16).toUpperCase()}` : ""}`]; }
      case "tl431": { const m = L.SHUNTS[p.model]; return ["Shunt voltage reference", p.model, m ? (m.fixed ? `${m.fixed} V fixed, ${m.pkg}` : `${m.vref} V ref., ${m.v} V, ${m.pkg}`) : ""]; }
      case "vdc": return ["DC supply (bench)", f(p.v, "V"), ""];
      case "siggen": return ["Signal generator (bench)", "", ""];
      case "rfport": return ["RF port (generator or analyser, bench)", "", ""];
      case "spblock": return ["S-parameter block (Touchstone model)", p.file || "", ""];
      case "isrc": return ["Current source (ideal)", f(p.i, "A"), ""];
      case "bldcdrv": { const m = (L.BLDC_DRIVERS || {})[p.model] || (L.BLDC_DRIVERS || {}).DRV10983 || {}; return ["BLDC motor driver IC", p.model || "DRV10983", `${m.smd || ""}, ${m.use || ""} (${m.maker || ""})`]; }
      case "gdrv": { const m = (L.GATE_DRIVERS || {})[p.model] || (L.GATE_DRIVERS || {}).UCC27524 || {}; return ["Gate driver IC", p.model || "UCC27524", `${[m.pkg, m.smd].filter(Boolean).join(" or ")}, ${m.use || ""} (${m.maker || ""})`]; }
      case "scr": case "triac": case "diac": { const m = (L.THYRISTORS || {})[p.model] || {}; return [{ scr: "Thyristor (SCR)", triac: "Triac", diac: "DIAC (trigger diode)" }[c.type], p.model, `${m.use || ""} (${m.maker || ""})`]; }
      case "optotriac": { const m = (L.OPTOTRIACS || {})[p.model] || {}; return ["Optotriac (triac driver)", p.model, `${m.use || ""}, DIP-6 (onsemi)`]; }
      case "pptc": { const m = (L.PPTCS || {})[p.model] || {}; return ["Resettable fuse (PPTC)", `Bourns ${p.model}`, `hold ${m.ih} A, trip ${m.it} A, ${m.vmax} V`]; }
      case "gdt": { const m = (L.GDTS || {})[p.model] || {}; return ["Gas discharge tube", `Bourns ${p.model}LF`, `${m.vs} V sparkover`]; }
      case "esd": { const m = (L.ESDS || {})[p.model] || {}; return ["ESD protection", p.model, `${m.use || ""}, ${m.pkg || ""} (${m.maker || ""})`]; }
      case "ssr": { const m = (L.SSRS || {})[p.model] || {}; return ["Solid-state relay", p.model, `${m.use || ""} (${m.maker || ""})`]; }
      case "daudio": { const m = (L.DAUDIO || {})[p.model] || {}; return [m.kind === "dac" ? "Audio DAC IC" : m.kind === "adc" ? "Audio ADC IC" : m.kind === "dsp" ? "Audio DSP IC" : m.kind === "usb" ? "USB audio DAC IC" : m.kind === "orx" ? "Optical receiver module" : m.kind === "otx" ? "Optical transmitter module" : "S/PDIF receiver IC", p.model || "PCM5102A", `${m.smd || m.pkg || ""}, ${m.use || ""} (${m.maker || ""})`]; }
      case "buckic": { const m = (L.BUCK_ICS || {})[p.model] || {}; return ["Switching regulator IC", p.model || "LM2596-ADJ", `${m.smd || ""}${m.pkg ? " or " + m.pkg : ""}, ${m.use || ""} (${m.maker || ""})`]; }
      case "protic": { const m = (L.PROT_ICS || {})[p.model] || {}; return [m.kind === "spk" ? "Speaker protector IC" : "eFuse IC", p.model || "TPS259531", `${m.smd || m.pkg || ""}, ${m.use || ""} (${m.maker || ""})`]; }
      case "darl": { const m = (L.DARLINGTONS || {})[p.model] || (L.DARLINGTONS || {}).ULN2003A || {}; return ["Darlington driver array", p.model || "ULN2003A", `${m.pkg || ""}${m.smd ? ` or ${m.smd}` : ""}, ${m.use || ""} (${m.maker || ""})`]; }
      case "mdrv": { const m = (L.MOTOR_DRIVERS || {})[p.model] || (L.MOTOR_DRIVERS || {}).DRV8833 || {}; return ["Motor driver IC", p.model || "DRV8833", `${m.smd || m.pkg || ""}, ${m.use || ""} (${m.maker || ""})`]; }
      case "classd": { const m = (L.CLASSD_AMPS || {})[p.model] || {}; return ["Class-D amplifier IC", p.model || "TPA3116D2", m.pkg ? `${m.pkg}, ${m.use}` : ""]; }
      case "chipamp": { const m = L.CHIPAMPS[p.model] || {}; return ["Power amplifier IC", p.model, m.pkg ? `${m.pkg}, ${m.pout}${m.pkg === "DIP-8" ? "" : ", on a heatsink"}` : ""]; }
      case "neon": { const m = L.NEONS[p.model] || {}; return ["Neon indicator lamp", p.model, m.vs ? `strikes at ${m.vs} V, ${f(m.i, "A")}; series resistor ${f(m.rser, "Ω")} on 230 V` : ""]; }
      case "eye": { const m = L.EYES[p.model] || {}; return ["Tuning indicator tube (magic eye)", p.model, m.vt ? `target ${m.vt} V ${f(m.it, "A")}, ${m.base === "OCTAL" ? "octal" : m.base === "B9A" ? "noval" : "6-pin"} socket, 6.3 V ${m.ih || 0.3} A heater` : ""]; }
      case "hgrect": { const m = L.HGRECTS[p.model] || {}; return ["Mercury-vapour rectifier tube", p.model, m.vf ? `${m.full ? "full-wave" : "half-wave"}, ${f(m.idc, "A")}, ${m.piv} V PIV, UX4 socket${m.cap ? " + top cap" : ""}, ${m.vf} V ${m.ihf} A filament` : ""]; }
      // (a pilot lamp is ordered by its trade number, #47; a mains bulb by its wattage)
      case "encoder": return ["Rotary encoder with push switch", "EC11", `${p.detents || 20} detents a turn, vertical`];
      case "thermistor": { const m = L.ntcSensor(p.model); return ["NTC thermistor", `${f(m.r25, "Ω")} B${m.b}`, "temperature sensor"]; }
      case "chip": { const m = L.busChip({ params: p }); return ["Integrated circuit", (p.model || "DS18B20") + (p.model === "MCP4131" ? "-" + (p.r || "103") : ""), `${m.name.replace(/^\S+ /, "")}, ${m.pkg}`]; }
      case "acs712": { const m = L.acsModel({ params: p }); return ["Current sensor module", `ACS712-${p.model || "05B"}`, `Hall effect, ±${m.range} A, ${m.sens * 1000} mV/A, 5 V`]; }
      case "linact": { const m = L.linactModel({ params: p }); return ["Linear actuator", p.model || "LA-12V-50", m.use]; }
      case "pump": { const m = L.pumpModel({ params: p }); return ["DC pump", p.model || "PUMP-5V", m.use]; }
      case "dcmotor": { const m = L.dcMotor({ params: p }); return ["DC motor", p.model || "TT-6V", m.use]; }
      case "acmotor": { const m = L.acMotor({ params: p }); return ["AC motor", p.model || "A2123-HBT", m.use]; }
      case "solenoid": { const m = L.solenoidModel({ params: p }); return ["Solenoid", p.model || "JF-0530B-12V", m.use]; }
      case "bldc": { const m = L.bldcModel({ params: p }); return ["Brushless motor", p.model || "42BLF01", m.use]; }
      case "optenc": { const m = L.optEnc({ params: p }); return ["Optical encoder", `${p.model || "E6B2-CWZ6C"} ${p.ppr || 600}P/R`, m.use]; }
      case "encmotor": { const m = L.encMotor({ params: p }); return ["Gear motor with encoder", p.model || "JGA25-12V-ENC", m.use]; }
      case "fan": { const m = L.fanModel({ params: p }); return ["Fan", p.model || "NF-A4x10-FLX", m.use]; }
      case "l298n": return ["Motor driver module", "L298N", "dual H-bridge, 5–35 V, 2 A a bridge, with a 5 V regulator"];
      case "motorpot": return ["Motorised potentiometer", `${f(+p.r || 100e3, "Ω")} ${p.taper === "lin" ? "B (linear)" : "A (audio)"}`, `${+p.gangs === 1 ? "one track" : "stereo"}, 4.5 V motor with clutch (Alps RK168 or the like)`];
      case "stepper": { const m = L.stepperModel({ params: p }); return ["Stepper motor", p.model || "28BYJ-48", m.use]; }
      case "uln2003": return ["Stepper driver board", "ULN2003", "4 Darlington switches, 5–12 V, with the 28BYJ-48's socket"];
      case "stepdrv": { const m = L.stepdrvModel({ params: p }); return ["Stepper driver module", m.name, `STEP/DIR, ${m.vm[0]}–${m.vm[1]} V, to 1/${m.micro} step, limit set to ${f(Math.max(0.02, +p.ilim || 1), "A")}`]; }
      case "sonar": { const m = (L.SONARS || {})[p.model] || {}; return ["Ultrasonic distance module", p.model || "HC-SR04", `${m.vmin}–${m.vmax} V, ${m.min}–${m.max} cm, leads VCC · TRIG · ECHO · GND`]; }
      case "irdist": { const m = (L.IRDISTS || {})[p.model] || {}; return ["IR distance sensor (Sharp)", p.model || "GP2Y0A21YK0F", `${m.use || ""}, 5 V, analog out, JST PH lead VO · GND · VCC`]; }
      case "linesens": { const m = (L.LINESENS || {})[p.model] || {}; return [p.model && /^QTR/.test(p.model) ? "Line sensor array (Pololu)" : "Reflective sensor module", p.model || "TCRT5000", `${m.use || ""}, leads ${(m.pins || []).join(" · ")}`]; }
      case "loadcell": { const m = (L.LOADCELLS || {})[p.model] || {}; return ["Load cell", p.model || "BAR-5", `${m.use || ""}, wires red E+ · black E− · white A− · green A+`]; }
      case "fsr": return ["Force-sensing resistor", `Interlink ${p.model || "FSR 402"}`, ((L.FSRS || {})[p.model] || {}).use || ""];
      case "hall": { const m = (L.HALLS || {})[p.model] || {}; return ["Hall-effect sensor", p.model || "A3144", `${m.use || ""}, TO-92`]; }
      case "reed": { const m = (L.REEDS || {})[p.model] || {}; return [m.name || "Reed switch", "reed switch", m.use || ""]; }
      case "endstop": { const m = (L.ENDSTOPS || {})[p.model] || {}; return ["End stop", p.model === "KW12" || !p.model ? "KW12-3 microswitch" : p.model === "OPT" ? "optical end stop board (TCST2103)" : "mechanical end stop board", m.use || ""]; }
      case "touch": return ["Touch sensor module", "TTP223", "capacitive touch pad, 2.0 to 5.5 V"];
      case "charger": { const m = L.chargerModel({ params: p }); return [m.kind === "mcp" ? "Li-ion charger IC" : m.kind === "ip" ? "Power bank module" : "Li-ion charger module", p.model === "TP4056-bare" ? "TP4056" : p.model || "TP4056", m.use]; }
      case "micmod": { const m = L.micModel({ params: p }); return ["Microphone module", p.model || "MAX9814", m.use]; }
      case "ampmod": { const m = L.ampModel({ params: p }); return ["Audio amplifier module", p.model || "PAM8403", m.use]; }
      case "esc": { const m = L.escModel({ params: p }); return ["Brushless ESC", p.model || "ESC-30A", `${m.use}, for ${p.motor || "A2212-1000KV"}`]; }
      case "bms": { const m = L.bmsModel({ params: p }); return ["Battery protection board", p.model || "1S-3A", m.use]; }
      case "dcdc": { const m = L.dcdcModel({ params: p }); return ["DC-DC converter module", p.model || "LM2596", m.kind === "iso" ? m.use : `${m.use}, set to ${+L.dcdcVout({ params: p }).toFixed(2)} V`]; }
      case "acdc": { const m = L.acdcModel({ params: p }); return ["AC-DC power module", p.model || "HLK-PM01", m.use]; }
      case "envmod": { const m = (L.ENVMODS || {})[p.model] || {}; return [m.kind === "gas" ? "Gas sensor module" : m.kind === "rain" ? "Rain sensor module" : "Soil moisture sensor", p.model || "MQ-2", `${m.use || ""}`]; }
      case "presence": { const m = (L.PRESENCE || {})[p.model] || {}; return ["Motion sensor module", p.model || "HC-SR501", `${m.use || ""}`]; }
      case "irrecv": return ["Infrared receiver", p.model || "VS1838B", "38 kHz, 2.5–5.5 V, leads OUT · GND · VS"];
      case "servo": { const m = L.servoModel(p.model); return ["Servo", p.model || "SG90", `${m.vmin}–${m.vmax} V, ${m.use}`]; }
      case "rfind": { const x = L.rfIndOf(c), k = p.kind || "chip"; if (k === "toroid") return ["RF coil on a toroid", `${p.core}, ${+p.turns} turns`, `Amidon ${p.core} core (${L.RF_CORES[p.core] ? L.RF_CORES[p.core].od + " mm" : ""}), enamelled wire; ${f(x.l, "H")}`]; if (k === "air") return ["Air-core coil", `${+p.turns} turns Ø${+p.dia} mm × ${+p.len} mm`, `wound from enamelled or silvered wire; ${f(x.l, "H")}`]; return ["RF inductor", L.RF_CHOKES[p.model] ? L.RF_CHOKES[p.model].name : f(x.l, "H"), `Q ${+x.q} at ${f(x.fq, "Hz")}${x.srf ? ", self-resonant at " + f(x.srf, "Hz") : ""}`]; }
      case "rfxfmr": { const m = L.RF_XFMRS[p.model] || L.RF_XFMRS["T1-1"]; return ["RF transformer", p.model || "T1-1", m.name]; }
      case "cerfilter": { const m = L.CERFILS[p.model] || L.CERFILS["10M7-280"]; return ["Ceramic filter", m.name.replace(/^.*\((.*?) class\).*$/, "$1"), `${m.name}, ${m.pkg}`]; }
      case "sa612": { const m = (L.RF_MIXERS || {})[p.model] || {}; return ["Mixer and oscillator IC", p.model || "SA612A", `${m.pkg || "SO-8"}, NXP`]; }
      case "dbmixer": return ["Diode-ring mixer", p.model || "ADE-1", "CD636, Mini-Circuits"];
      case "mmic": { const m = (L.MMICS || {})[p.model] || {}; return ["MMIC amplifier", (p.model || "ERA-3") + "+", `${m.pkg === "MICRO-X" ? "Micro-X" : m.pkg || "Micro-X"}, Mini-Circuits`]; }
      case "logdet": return ["Log detector", p.model === "AD8307" || !p.model ? "AD8307ARZ" : p.model, "SO-8, Analog Devices"];
      case "ta7642": return ["AM radio IC", "TA7642", "TO-92, Toshiba (and its copies: UTC7642, MK484)"];
      case "dgmos": { const m = L.DGMOS[p.model] || L.DGMOS.BF998; return ["Dual-gate MOSFET", p.model || "BF998", m.pkg === "X4" ? "four leads" : m.pkg]; }
      case "rfconn": { const m = L.RF_CONNS[p.type] || L.RF_CONNS["sma-edge"]; return ["RF connector", m.name, ""]; }
      case "antenna": { const k = L.ANTENNAS[p.kind] ? p.kind : "matched", m = k === "tuned" && L.ANT_MODELS[p.model]; return m ? ["Chip antenna", p.model, m.name.replace(/^.*? · /, "")] : [`Antenna: ${L.ANTENNAS[k].short.toLowerCase()}`, k === "whip" ? `${+p.len} m` : k === "loop" || k === "rod" ? f(p.l, "H") : f(p.r, "Ω"), k === "matched" ? "" : k === "whip" ? `Ø${+p.dia} mm` : k === "loop" ? `${+p.turns} turns, Ø${+p.dloop} cm` : k === "rod" ? `${+p.turns} turns on a rod ${+p.drod} × ${+p.lrod} mm` : f(p.f0, "Hz")]; }
      case "trimcap": { const m = L.TRIMCAPS[p.range] || L.TRIMCAPS["5-30"]; return ["Trimmer capacitor", m.name, "set to tune, with a plastic trimming tool"]; }
      case "coax": { const m = L.COAX[p.type] || L.COAX["RG-58"]; return ["Coax cable", p.type === "ideal" ? `${f(+p.z0 || 50, "Ω")} coax` : p.type, `${+p.len} m; ${m.name}`]; }
      case "crystal": { const m = L.CRYSTALS[p.f] || L.CRYSTALS["16M"]; return ["Quartz crystal", m.name, `${m.pkg}, load capacitors ${m.cl}`]; }
      case "buzzer": { const m = L.buzzerModel(p.kind); return [m.active ? "Buzzer, active" : m.c ? "Piezo element" : "Buzzer, passive (magnetic)", m.pn, m.active ? `${m.v} V, ${f(m.i, "A")}, ${f(m.f, "Hz")}` : m.c ? `${f(m.c, "F")}` : `${m.r} Ω, ${f(m.f0, "Hz")}`]; }
      case "lamp": { const m = L.LAMPS[p.model] || {}; return ["Incandescent lamp", /^\d+$/.test(p.model) ? "#" + p.model : p.model, m.use ? `${m.v} V ${f(m.i, "A")}, ${m.base}` : ""]; }
      case "battery": { const m = L.BATTERIES[p.model] || {}; return ["Battery", p.model, m.use ? `${m.use}, ${m.mah} mAh` : ""]; }
      case "meter": { const m = L.meterModel(p); return [p.kind === "vu" ? "VU meter" : "Panel meter, moving coil", p.kind === "vu" ? `0 VU = ${p.ref === "0" ? "0" : "+4"} dBu` : f(m.fs, p.kind === "v" ? "V" : "A") + " FS", p.kind === "vu" ? "with 3.6 kΩ build-out" : `${f(m.r, "Ω")}`]; }
      case "vfd": { const m = L.VFDS[p.model] || {}; return ["Vacuum fluorescent display", p.model, m.vf ? `${m.vf} V ${f(m.if, "A")} filament, ${m.va} V anodes and grids` : ""]; }
      case "nixie": { const m = L.NIXIES[p.model] || {}; return ["Nixie tube", p.model, m.i ? `${f(m.i, "A")} a digit, 200 V supply or more` : ""]; }
      case "gasreg": { const m = L.GASREGS[p.model] || {}; return ["Gas voltage regulator tube", p.model, `${m.vm} V, ${m.imin * 1000}–${m.imax * 1000} mA, ${m.socket === "OCTAL" ? "octal" : "B7G"} socket`]; }
      case "itx": return [`Transformer, ${+p.idc > 0 ? "interstage (gapped)" : "signal"}`, "1:" + p.ratio + (p.ct === "yes" ? " CT" : ""), "Lp " + f(p.lp, "H") + ", DCR " + f(p.dcrp, "Ω") + " / " + f(p.dcrs, "Ω") + (+p.idc > 0 ? ", " + f(p.idc, "A") + " DC" : "")];
      case "vcvs": return ["Voltage-controlled voltage source (ideal)", "×" + p.gain, ""];
      case "vccs": return ["Voltage-controlled current source (ideal)", f(p.gm, "S"), ""];
      case "mains": return ["AC mains", p.vrms + " V " + p.freq + " Hz", ""];
      case "scope": return ["Oscilloscope (bench)", "", ""];
      default: { const d = L.LIB[c.type]; return [d ? d.name : c.type, d && d.value ? d.value(c) : "", ""]; }
    }
  }

  // natural order of designators: R2 before R10, V1.2 after V1.1
  const refParts = r => { const m = /^([A-Za-z]*)(\d*)(.*)$/.exec(r || ""); return [m[1], m[2] ? +m[2] : Infinity, m[3]]; };
  function refCmp(a, b) {
    const [pa, na, ra] = refParts(a), [pb, nb, rb] = refParts(b);
    return pa < pb ? -1 : pa > pb ? 1 : na - nb || (ra < rb ? -1 : ra > rb ? 1 : 0);
  }
  // R1, R2, R3, R5 -> "R1-R3, R5" (ASCII hyphen: it prints in every format)
  function compressRefs(refs) {
    const out = [];
    for (let i = 0; i < refs.length;) {
      const [p, n, rest] = refParts(refs[i]);
      let j = i;
      while (j + 1 < refs.length && !rest && isFinite(n)) {
        const [p2, n2, r2] = refParts(refs[j + 1]);
        if (p2 !== p || r2 || n2 !== n + (j + 1 - i)) break;
        j++;
      }
      out.push(j - i >= 2 ? refs[i] + "-" + refs[j] : refs.slice(i, j + 1).join(", "));
      i = j + 1;
    }
    return out.join(", ");
  }

  // The SMD package of a board footprint (board-core.js names them; the CAD page does not load
  // it, so the names are read here), "" for a through-hole one
  function smdPackage(fp) {
    const n = String(fp || ""); let m;
    if ((m = /^(?:CHIP|LED)-(\d{4})$/.exec(n))) return m[1];
    if ((m = /^CP-SMD-D([\d.]+)$/.exec(n))) return "Ø" + m[1] + " mm";
    if ((m = /^(SOT-23|SOT-89|SOT-223|DPAK|D2PAK)-[A-Z]{3}$/.exec(n))) return m[1] === "D2PAK" ? "D²PAK" : m[1];
    if (/^SOIC-\d+W?$/.test(n) || /^(SOD-123|SOD-323|SMA|SMB|SMC)$/.test(n)) return n;
    if (n === "MINIMELF") return "MiniMELF";
    if (n === "TRIM-TC33") return "TC33";
    return "";
  }

  const MOUNT = { pcb: "PCB mount", chassis: "chassis mount", bottom: "under-chassis mount", panel: "panel mount" };
  // the socket a valve takes (tube-db.js TUBE_SOCKETS): picked in its Socket field (when it fits
  // the valve's base), else the real socket its board footprint names ("SOCKET-B9A.GZC9-Y")
  function socketOf(members, bp) {
    const t = root.CadLib.tubeByName(members[0].params.tube), base = root.tubeSocketBase ? root.tubeSocketBase(t) : null;
    const id = members.map(m => m.params.sock).find(Boolean);
    if (id && (root.TUBE_SOCKETS || []).some(s => s.id === id && s.base === base)) return id;
    const m = bp && /^SOCKET-[A-Z0-9]+(?:-CAP)?\.([A-Z0-9-]+)$/.exec(bp.fp || "");
    return m ? m[1] : null;
  }

  /** Group parts into BOM lines.
      opts.bench: include sources and instruments; opts.sockets: add a socket line per tube base;
      opts.boards: how many boards the prices are for; opts.currency: the user's own prices' currency;
      opts.board: the circuit's board document: a part with an SMD footprint there says so (and its
      package) in its description, so SMD and through-hole parts of one value get lines of their own;
      opts.stress(c) -> { v, text, warn, note } | null: the simulated worst case of one part. */
  function build(comps, opts) {
    opts = opts || {};
    // physical parts: sections sharing the name before the dot are one part
    const phys = new Map();
    comps.forEach(c => {
      const def = root.CadLib.LIB[c.type];
      if (!def || def.noLabel || (!opts.bench && BENCH.has(c.type))) return;
      const l = String(c.label || "").trim(), i = l.lastIndexOf(".");
      const base = i > 0 ? l.slice(0, i) : l, k = base ? c.type + "|" + base : c.id;
      if (!phys.has(k)) phys.set(k, { ref: base || "?", members: [] });
      phys.get(k).members.push(c);
    });
    const lines = new Map();
    const add = (key, ref, members, desc, value, rating, partno, lcsc, own, shops) => {
      if (!lines.has(key)) lines.set(key, Object.assign({ refs: [], comps: [], desc, value, rating, partno, lcsc: lcsc || "", own: own || 0 }, shops || {}));
      const L = lines.get(key);
      L.refs.push(ref); L.comps.push(...members);
    };
    const sockets = new Map();
    phys.forEach(({ ref, members }) => {
      const c = members[0];
      let [desc, value, rating] = describe(c, members.length);
      const bp = opts.board && opts.board.parts && opts.board.parts[members.map(m => m.id).sort().join("+")], pkg = bp ? smdPackage(bp.fp) : "";
      if (pkg) desc += ", SMD " + pkg;
      // a capacitor's rating comes from the simulation: parts of one value that see different
      // voltages get lines of their own
      if (opts.stress && CAP_V[c.type] && !+c.params.v) {
        const st = members.map(opts.stress).filter(Boolean);
        if (st.length) rating = capRating(c.type, Math.max(...st.map(x => x.v)));
      }
      // the part's own maker's number (an XT connector's order code) unless one is typed in
      const def = root.CadLib.LIB[c.type], ownNo = def && def.partNo, partno = String(c.params.partno || (ownNo ? ownNo(c) : "")).trim();
      // JLCPCB's own stock number (C25804): the board maker's assembly matches the part exactly by it
      const lcsc = String(c.params.lcsc || "").trim().toUpperCase(), own = +c.params.price > 0 ? +c.params.price : 0;
      // the shops' own numbers: DigiKey's (typed, else from Look up) and Mouser's, with what each said
      const dkpn = String(c.params.dkpn || "").trim(), mouser = String(c.params.mouser || "").trim();
      // the shop the line is bought from, when picked (dk, mouser, lcsc); else the first that has a price
      const shop = SHOPS.includes(c.params.shop) ? c.params.shop : "";
      const key = [c.type, desc, value, rating, partno, lcsc, own, dkpn, mouser, shop].join("\u0001");
      add(key, ref, members, desc, value, rating, partno, lcsc, own, { dkpn, mouser, shop, mo: mouser && c.params.mouserRec && c.params.mouserRec.no === mouser ? c.params.mouserRec : null, lc: lcsc && c.params.lcscRec && c.params.lcscRec.no === lcsc ? c.params.lcscRec : null });
      // what the part number says the part is (mpn.js): its package and size, and where it disagrees with the schematic
      const L = lines.get(key);
      // what Find part numbers searches by (bom-find.js): the kind, its fields and the board's footprint
      if (!L.type) Object.assign(L, { type: c.type, params: c.params, fp: bp ? bp.fp || "" : "", smd: pkg });
      if (partno && !L.mpn && root.PartNo) L.mpn = root.PartNo.resolve(c.params.partno ? c.params : { ...c.params, partno }, c.type);
      // a valve's hardware (its Tube shield, Retainer and Top cap fields): a line each, after the parts
      if (c.type === "tube" && root.CadLib.tubeHardware) {
        const t = root.CadLib.tubeByName(c.params.tube), hw = root.CadLib.tubeHardware(t), pick = k => (members.find(m => m.params[k]) || { params: {} }).params[k] || "";
        const hwl = [];
        if (hw.shield && pick("shield") === "yes") hwl.push([`Tube shield, ${hw.base === "B9A" ? "9-pin" : "7-pin"}, spring-loaded`, hw.shield, "needs a skirted socket"]);
        if (hw.retainer && pick("retainer")) hwl.push([pick("retainer") === "clamp" ? "Tube clamp ring" : "Tube retainer, spring", hw.base === "OCTAL" ? "octal" : hw.base === "B9A" ? "noval" : hw.base, `for ${t.commonName}`]);
        if (hw.cap && pick("capc") !== "no") hwl.push(["Top-cap connector, insulated", hw.cap, `for ${t.commonName}`]);
        hwl.forEach(([d, v, r]) => {
          const k = "hw\u0001" + d + "\u0001" + v + "\u0001" + r;
          if (!lines.has(k)) lines.set(k, { refs: [], comps: [], desc: d, value: v, rating: r, partno: "", socket: true });
          lines.get(k).refs.push(ref);
        });
      }
      if (opts.sockets && c.type === "tube" && rating && !/wire leads/i.test(rating)) {
        const id = socketOf(members, bp), k = rating + "\u0001" + (id || "");
        if (!sockets.has(k)) sockets.set(k, { rating, id, refs: [] });
        sockets.get(k).refs.push(ref);
      }
    });
    sockets.forEach(({ rating, id, refs }, k) => {
      const s = id && (root.TUBE_SOCKETS || []).find(x => x.id === id);
      lines.set("socket\u0001" + k, { refs, comps: [], desc: "Tube socket" + (s ? `, ${s.mat}, ${MOUNT[s.mount]}` : ""), value: rating,
        rating: (s ? `${root.tubeSocketName(s)}; ` : "") + "for " + compressRefs(refs.slice().sort(refCmp)), partno: s ? s.name || s.id : "", socket: true, sock: s || null });
    });
    const boards = Math.max(1, Math.round(+opts.boards || 1)), cur = opts.currency || "USD";
    const rows = [...lines.values()].map(L => {
      L.refs.sort(refCmp);
      // the worst case of the line; a warning on any of its parts shows
      const st = opts.stress ? L.comps.map(opts.stress).filter(Boolean) : [];
      const top = st.reduce((a, b) => (!a || b.v > a.v ? b : a), null), bad = st.find(x => x.warn);
      const pn = L.mpn, pkg = pn && pn.known ? root.PartNo.describe(pn) + (pn.warn.length ? " (" + pn.warn.join("; ") + ")" : "") : "";
      // its price: the user's own unit price, else the price of the shop the line is bought from, at
      // the quantity bought for all the boards. One shop per line: a picked shop with no price leaves
      // the line unpriced (no other shop's price stands in). Not picked: the first shop with a price
      // (DigiKey, Mouser, LCSC); no price anywhere: no shop (every order file takes it)
      const need = L.refs.length * boards, dkp = pn && pn.price, mo = L.mo, lc = L.lc;
      const shopAt = (r, src, c) => { const buy = Math.max(need, +r.min || 0); return { unit: +r.unit, buy, cost: +r.unit * buy, src, cur: c }; };
      const dkAt = dkp ? priceAt(dkp, need) : null;
      const offer = { dk: dkAt ? Object.assign(dkAt, { src: "DigiKey", cur: dkp.cur }) : null, mouser: mo && +mo.unit > 0 ? shopAt(mo, "Mouser", mo.cur || "USD") : null, lcsc: lc && +lc.unit > 0 ? shopAt(lc, "LCSC", "USD") : null };
      const shop = L.socket ? "" : L.shop || SHOPS.find(k => offer[k]) || "";
      const at = L.own ? { unit: L.own, buy: need, cost: L.own * need, src: "own" } : shop ? offer[shop] : null;
      const pc = L.own ? cur : at ? at.cur : cur;
      // the load against the part's rating, for the BOM's bar (1 = at its rating); a capacitor's against the line's voltage rating
      const vr = /^capacitor|^electrolytic/.test(L.type || "") ? parseFloat(L.rating) : 0;
      const load = st.reduce((m, x) => Math.max(m, x.load > 0 && isFinite(x.load) ? x.load : vr > 0 && x.v >= 0 ? x.v / vr : 0), 0) || null;
      return { qty: L.refs.length, need, buy: at ? at.buy : need, unitPrice: at ? at.unit : null, lineCost: at ? at.cost : null, cur: pc, priceSrc: at ? at.src : "", own: L.own,
        shop, shopPicked: !!L.shop, offer,
        dk: L.dkpn || (dkp ? dkp.dk || "" : ""), dkOwn: !!L.dkpn, mouser: L.mouser || "", mo: L.mo || null, lc: L.lc || null, price: at ? money(at.unit, pc, true) : "", total: at ? money(at.cost, pc) : "", maker: (pn && pn.maker) || "", mpnDesc: (pn && pn.desc) || "",
        refs: L.socket ? "" : compressRefs(L.refs), refList: L.refs, desc: L.desc, value: L.value, rating: L.rating, partno: L.partno, lcsc: L.lcsc || "", pkg, mpn: pn || null,
        sim: top ? top.text + (bad ? " (" + (bad.note || "over rating") + ")" : "") : "", warn: !!bad, ids: L.comps.map(c => c.id), socket: !!L.socket,
        url: L.sock && root.TUBE_SOCKET_URL ? root.TUBE_SOCKET_URL(L.sock) : "",
        type: L.type || "", params: L.params || {}, fp: L.fp || "", smd: L.smd || "", pw: L.type === "resistor" && top ? top.v : 0, load, status: (pn && pn.status) || "", stock: dkp && dkp.stock !== undefined ? dkp.stock : null };
    });
    // by designator, sockets after the parts
    rows.sort((a, b) => (a.socket - b.socket) || refCmp(a.refList[0], b.refList[0]) || (a.value < b.value ? -1 : 1));
    rows.forEach((r, i) => { r.item = i + 1; });
    return rows;
  }

  // ---------------------------------------------------------------------------
  // Prices. price = { cur, breaks: [[qty, unit price]…], moq } (DigiKey's, mpn-online.js)
  // ---------------------------------------------------------------------------
  const SYM = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", CNY: "¥" };
  /** v in currency cur: "$0.105" (a unit price keeps small amounts' digits), "€12.40" */
  function money(v, cur, unit) {
    if (!(v >= 0)) return "";
    const d = !unit || v >= 1 ? 2 : v >= 0.1 ? 3 : 4, n = v.toFixed(d), s = SYM[cur];
    return s ? s + n : n + " " + (cur || "");
  }
  /** What n parts cost: at least the least amount sold (the first break, or the minimum order),
      at the unit price of the largest break not above the amount bought. */
  function priceAt(price, n) {
    const br = (price && price.breaks) || [];
    if (!br.length) return null;
    const buy = Math.max(Math.ceil(n) || 0, +price.moq || 0, br[0][0]);
    let unit = br[0][1];
    br.forEach(([q, u]) => { if (q <= buy) unit = u; });
    return { unit, buy, cost: unit * buy };
  }
  /** The bill's total, per currency, and how many lines have no price. "$12.40 + €3.10" */
  function totals(rows) {
    const by = {}; let unpriced = 0;
    rows.forEach(r => { if (r.lineCost === null || r.lineCost === undefined) { if (!r.socket || r.partno) unpriced++; } else by[r.cur] = (by[r.cur] || 0) + r.lineCost; });
    const text = Object.entries(by).map(([c, v]) => money(v, c)).join(" + ");
    return { by, unpriced, priced: rows.length - unpriced, text };
  }
  /** What the lines bought from each shop cost: { dk: { lines, by: {USD: 12.4}, unpriced, text }, mouser, lcsc }.
      A line counts for its own shop only (the picked one, else the first with a price). */
  function shopTotals(rows) {
    const out = {};
    SHOPS.forEach(k => { const rs = rows.filter(r => r.shop === k), t = totals(rs); out[k] = { lines: rs.length, by: t.by, unpriced: t.unpriced, text: t.text }; });
    return out;
  }
  /** Which shop to buy each line from. lines: [{ key, keep (a shop picked by hand, kept), offers: { dk|mouser|lcsc:
      { cost, cur } } }] (offers only from shops that have enough in stock). ship: { dk: { cost, free, min } … }: a shop's
      shipping (none from an order of free up) and its minimum order (a smaller order is paid up to it).
      mode: "cheapest" (each line from the shop that sells it cheapest), "fewest" (the set of shops with the
      lowest bill, shipping and minimum orders counted), or a shop's key (that shop only).
      Prices in another currency than most lines' are not compared: those offers are left out, and counted in skipped.
      { pick: {key: shop}, shops: { k: { lines, parts, ship, total } }, total, cur, covered, missing: [keys], skipped } */
  function planShops(lines, ship, mode) {
    ship = ship || {};
    const curs = {};
    lines.forEach(L => Object.values(L.offers || {}).forEach(o => { if (o) curs[o.cur] = (curs[o.cur] || 0) + 1; }));
    const cur = Object.keys(curs).sort((a, b) => curs[b] - curs[a])[0] || "USD";
    let skipped = 0;
    const offer = (L, k) => { const o = L.offers && L.offers[k]; return o && o.cost >= 0 && o.cur === cur ? o : null; };
    lines.forEach(L => SHOPS.forEach(k => { const o = L.offers && L.offers[k]; if (o && o.cur !== cur) skipped++; }));
    const cost = set => {
      const pick = {}, sub = {}, n = {}, missing = [];
      lines.forEach(L => {
        let best = null;
        if (L.keep && offer(L, L.keep)) best = L.keep;
        else if (!L.keep) set.forEach(k => { const o = offer(L, k); if (o && (!best || o.cost < offer(L, best).cost - 1e-12)) best = k; });
        if (!best) { missing.push(L.key); return; }
        pick[L.key] = best; sub[best] = (sub[best] || 0) + offer(L, best).cost; n[best] = (n[best] || 0) + 1;
      });
      const shops = {};
      let total = 0;
      Object.keys(sub).forEach(k => {
        const s = ship[k] || {}, parts = Math.max(sub[k], +s.min || 0), sh = +s.free > 0 && sub[k] >= +s.free ? 0 : +s.cost || 0;
        shops[k] = { lines: n[k], parts, ship: sh, total: parts + sh, topUp: parts - sub[k] };
        total += parts + sh;
      });
      return { pick, shops, total, cur, covered: lines.length - missing.length, missing, skipped };
    };
    if (SHOPS.includes(mode)) return cost([mode]);
    if (mode === "cheapest") return cost(SHOPS);
    // fewest: every set of shops; the most lines bought, then the lowest bill, then fewer shops
    let best = null;
    for (let m = 1; m < 1 << SHOPS.length; m++) {
      const set = SHOPS.filter((k, i) => m & (1 << i)), c = cost(set), ns = Object.keys(c.shops).length;
      if (!best || c.covered > best.covered || (c.covered === best.covered && (c.total < best.total - 1e-9 || (Math.abs(c.total - best.total) <= 1e-9 && ns < Object.keys(best.shops).length)))) best = c;
    }
    return best;
  }
  const totalLine = bom => {
    const t = totals(bom.rows), n = Math.max(1, +bom.boards || 1);
    if (!t.text) return "";
    return `Total ${t.text} for ${n} board${n === 1 ? "" : "s"}` + (t.unpriced ? ` (${t.unpriced} line${t.unpriced === 1 ? "" : "s"} without a price)` : "");
  };

  // Order files: the lines to buy for all the boards, in the columns DigiKey's BOM Manager (or its
  // cart's Upload) and LCSC's BOM Tool read (both match the column names on upload). A line needs
  // something the shop can find: its own number (DigiKey's, Mouser's, LCSC's C number), else the
  // maker's part number; each file carries only that shop's own number. The rest are named in left.
  const norm = s => String(s || "").toUpperCase().replace(/[\s\-./_,()]+/g, "");
  // a cell starting like a formula (a part number typed "=…" or "@…") is text to a spreadsheet, not something to run
  const plainCell = s => (/^[=@\t\r]/.test(s) ? "'" + s : s);
  const csvq = s => { s = plainCell(String(s === undefined || s === null ? "" : s)); return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function toOrderCsv(bom, shop) {
    const lines = [], left = [], other = [], me = shop === "lcsc" ? "lcsc" : shop === "mouser" ? "mouser" : "dk";
    bom.rows.forEach(r => {
      const refs = r.refs || compressRefs(r.refList || []), desc = r.mpnDesc || [r.desc, r.value].filter(Boolean).join(" ");
      // a line bought from another shop goes in that shop's file (lines with no shop go in every file)
      if (r.shop && r.shop !== me) { other.push(refs || r.desc); return; }
      const own = shop === "lcsc" ? r.lcsc : shop === "mouser" ? r.mouser : r.dk;
      const ok = own || (r.partno && !r.socket);
      if (!ok) { left.push(refs || r.desc); return; }
      const qty = shop === "dk" || shop === "digikey" || !shop ? r.buy : shop === "mouser" && r.mo ? Math.max(r.need, +r.mo.min || 0) : r.need;
      // each file names the part its own shop number stands for: a shop's number can be another maker's part
      // of the same value (JLCPCB or Mouser did not have the line's part), and then the line's Part number
      // and maker would contradict it
      const plain = [r.desc, r.value].filter(Boolean).join(" ");
      // DigiKey keeps a Customer Reference of up to 48 characters on the order
      if (shop === "lcsc") {
        const other = r.lc && r.lc.mpn && norm(r.lc.mpn) !== norm(r.partno);
        lines.push(other ? [qty, r.lcsc, r.lc.mpn, "", refs, plain, ""] : [qty, r.lcsc, r.lcsc && !r.partno ? "" : r.partno, r.maker, refs, desc, r.pkg ? r.pkg.split(",")[0] : ""]);
      } else if (shop === "mouser") {
        const other = r.mo && r.mo.mpn && norm(r.mo.mpn) !== norm(r.partno);
        lines.push([r.mouser, other ? r.mo.mpn : r.partno, other ? r.mo.maker || "" : r.maker || (r.mo && r.mo.maker) || "", qty, refs.length > 48 ? refs.slice(0, 47) + "…" : refs, other ? r.mo.desc || plain : desc]);
      }
      else lines.push([qty, r.dk, r.partno, r.maker, refs.length > 48 ? refs.slice(0, 47) + "…" : refs, desc]);
    });
    const head = shop === "lcsc" ? ["Quantity", "LCSC Part Number", "Manufacture Part Number", "Manufacturer", "Designator", "Description", "Package"]
      : shop === "mouser" ? ["Mouser Part Number", "Manufacturer Part Number", "Manufacturer", "Quantity", "Customer Part Number", "Description"]
      : ["Quantity", "Digi-Key Part Number", "Manufacturer Part Number", "Manufacturer", "Customer Reference", "Description"];
    return { csv: [head, ...lines].map(l => l.map(csvq).join(",")).join("\r\n") + "\r\n", lines: lines.length, left, other };
  }

  // ---------------------------------------------------------------------------
  // Writers. bom = { rows, title, docno, rev, date }
  // ---------------------------------------------------------------------------
  const cell = (r, k) => String(r[k] === undefined || r[k] === null ? "" : r[k]);
  const header = bom => [bom.title || "Untitled circuit", [bom.docno, bom.rev ? "rev. " + bom.rev : "", bom.date].filter(Boolean).join(" · ")].filter(Boolean);
  const totalParts = rows => rows.reduce((s, r) => s + r.qty, 0);

  function toTxt(bom) {
    const rows = bom.rows, w = COLUMNS.map(c => Math.max(c.title.length, ...rows.map(r => [...cell(r, c.key)].length)));
    const pad = (s, n, right) => { const k = n - [...s].length; return right ? " ".repeat(k) + s : s + " ".repeat(k); };
    const line = vals => vals.map((v, i) => pad(v, w[i], i < 2)).join("  ").replace(/\s+$/, "");
    const out = ["BILL OF MATERIALS", ...header(bom), ""];
    out.push(line(COLUMNS.map(c => c.title)), w.map(n => "-".repeat(n)).join("  "));
    rows.forEach(r => out.push(line(COLUMNS.map(c => cell(r, c.key)))));
    out.push("", `${rows.length} lines, ${totalParts(rows)} parts`);
    if (totalLine(bom)) out.push(totalLine(bom));
    return out.join("\r\n") + "\r\n";
  }

  function toCsv(bom) {
    const q = v => q0(plainCell(v));
    const q0 = s => (/[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
    const out = [COLUMNS.map(c => q(c.title)).join(",")];
    bom.rows.forEach(r => out.push(COLUMNS.map(c => q(cell(r, c.key))).join(",")));
    if (totalLine(bom)) out.push(COLUMNS.map(c => (c.key === "desc" ? q(totalLine(bom)) : c.key === "total" ? q(totals(bom.rows).text) : "")).join(","));
    return "﻿" + out.join("\r\n") + "\r\n";     // the BOM mark makes Excel read UTF-8 (Ω, µ)
  }

  // --- XLSX: stored (uncompressed) zip of the minimal SpreadsheetML parts ---
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function zip(files, when) {
    const enc = new TextEncoder(), d = when || new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const parts = [], central = [];
    let off = 0;
    files.forEach(([name, text]) => {
      const nb = enc.encode(name), data = typeof text === "string" ? enc.encode(text) : text, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, nb.length, 2], [28, 0, 2]]
        .forEach(([o, v, n]) => (n === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true)));
      const cd = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, nb.length, 2],
        [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]].forEach(([o, v, n]) => (n === 4 ? cd.setUint32(o, v, true) : cd.setUint16(o, v, true)));
      parts.push(new Uint8Array(h.buffer), nb, data); central.push(new Uint8Array(cd.buffer), nb);
      off += 30 + nb.length + data.length;
    });
    const cdSize = central.reduce((s, a) => s + a.length, 0), end = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, files.length, 2], [10, files.length, 2], [12, cdSize, 4], [16, off, 4], [20, 0, 2]]
      .forEach(([o, v, n]) => (n === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true)));
    const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
    let p = 0; all.forEach(a => { out.set(a, p); p += a.length; });
    return out;
  }
  const xml = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")   // eslint-disable-line no-control-regex -- characters XML 1.0 forbids;
  const colName = i => String.fromCharCode(65 + i);
  function toXlsx(bom) {
    const head = header(bom), first = head.length + 2;          // header lines, a blank row, then the table
    const rowsXml = [];
    const strCell = (ref, v, s) => `<c r="${ref}" t="inlineStr"${s ? ` s="${s}"` : ""}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    rowsXml.push(`<row r="1">${strCell("A1", "Bill of materials", 2)}</row>`);
    head.forEach((h, i) => rowsXml.push(`<row r="${i + 2}">${strCell("A" + (i + 2), h, i ? 0 : 1)}</row>`));
    rowsXml.push(`<row r="${first}">${COLUMNS.map((c, i) => strCell(colName(i) + first, c.title, 3)).join("")}</row>`);
    bom.rows.forEach((r, k) => {
      const n = first + 1 + k;
      rowsXml.push(`<row r="${n}">` + COLUMNS.map((c, i) => {
        const ref = colName(i) + n, v = r[c.key];
        return typeof v === "number" ? `<c r="${ref}" s="4"><v>${v}</v></c>` : strCell(ref, cell(r, c.key), c.key === "sim" && r.warn ? 5 : 4);
      }).join("") + `</row>`);
    });
    const tl = totalLine(bom);
    if (tl) rowsXml.push(`<row r="${first + bom.rows.length + 2}">${strCell("A" + (first + bom.rows.length + 2), tl, 1)}</row>`);
    const last = first + bom.rows.length, widths = [6, 6, 22, 34, 18, 30, 16, 22, 12, 34, 11, 11];
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${first}" topLeftCell="A${first + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>
<sheetData>${rowsXml.join("")}</sheetData>
${bom.rows.length ? `<autoFilter ref="A${first}:${colName(COLUMNS.length - 1)}${last}"/>` : ""}
<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" paperSize="9"/>
</worksheet>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><sz val="11"/><color rgb="FFC00000"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF999999"/></left><right style="thin"><color rgb="FF999999"/></right><top style="thin"><color rgb="FF999999"/></top><bottom style="thin"><color rgb="FF999999"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
    const X = "http://schemas.openxmlformats.org";
    return zip([
      ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="${X}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`],
      ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${X}/package/2006/relationships"><Relationship Id="rId1" Type="${X}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${X}/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`],
      ["docProps/core.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="${X}/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml("Bill of materials · " + (bom.title || "circuit"))}</dc:title><dc:creator>Tube Amp CAD</dc:creator></cp:coreProperties>`],
      ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="${X}/spreadsheetml/2006/main" xmlns:r="${X}/officeDocument/2006/relationships"><sheets><sheet name="BOM" sheetId="1" r:id="rId1"/></sheets>${bom.rows.length ? `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">BOM!$A$${first}:$${colName(COLUMNS.length - 1)}$${last}</definedName></definedNames>` : ""}</workbook>`],
      ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="${X}/package/2006/relationships"><Relationship Id="rId1" Type="${X}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${X}/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", styles],
      ["xl/worksheets/sheet1.xml", sheet]
    ]);
  }

  // --- PDF: A4 landscape table in Courier, wrapped cells, header repeated per page ---
  function toPdf(bom) {
    const L = pdfPages(bom);
    return root.PdfExport.buildPdf(L.pages, L.draw, L.meta);
  }
  // the BOM's PDF pages, to print on their own (toPdf) or as part of another document (the build
  // report): { pages: [{ widthPt, heightPt, k, ox, oy }], draw(pc, i), meta }
  function pdfPages(bom) {
    const W = 842, H = 595, M = 36, FS = 7.5, ADV = 0.6 * FS, LH = FS * 1.35;
    const chars = [3, 4, 14, 24, 11, 22, 12, 15, 8, 18, 7, 8], GAP = 2;          // column widths in characters
    const xs = []; chars.reduce((x, n, i) => { xs[i] = x; return x + (n + GAP) * ADV; }, M);
    const wrap = (s, n) => {
      const out = []; let cur = "";
      String(s).split(/(?<=[\s,;/])/).forEach(word => {
        while ([...word].length > n) { if (cur) { out.push(cur.trimEnd()); cur = ""; } out.push([...word].slice(0, n).join("")); word = [...word].slice(n).join(""); }
        if ([...(cur + word).trimEnd()].length > n) { out.push(cur.trimEnd()); cur = word.trimStart(); } else cur += word;
      });
      if (cur.trim() || !out.length) out.push(cur.trimEnd());
      return out;
    };
    const laid = bom.rows.map(r => { const cells = COLUMNS.map((c, i) => wrap(cell(r, c.key), chars[i])); return { r, cells, h: Math.max(...cells.map(c => c.length)) * LH + 3 }; });
    const top0 = M + 52, top = M + 18, bottom = H - M - 14;
    const pages = [[]];
    let y = top0 + LH + 4;
    laid.forEach(L => { if (y + L.h > bottom && pages[pages.length - 1].length) { pages.push([]); y = top + LH + 4; } pages[pages.length - 1].push(L); y += L.h; });
    const head = header(bom), INK = "#e6edf3";            // light colours print black (see PdfExport.ink)
    return { pages: pages.map(() => ({ widthPt: W, heightPt: H, k: 1, ox: 0, oy: 0 })), meta: { title: "Bill of materials" + (bom.title ? " - " + bom.title : "") }, draw: (pc, pi) => {
      pc.fillStyle = INK; pc.strokeStyle = INK; pc.textBaseline = "alphabetic";
      let y = top;
      if (pi === 0) {
        pc.font = "bold 14px monospace"; pc.fillText("BILL OF MATERIALS", M, M + 10);
        pc.font = "9px monospace"; head.forEach((h, i) => pc.fillText(h, M, M + 26 + i * 11));
        y = top0;
      }
      pc.font = `bold ${FS}px monospace`;
      COLUMNS.forEach((c, i) => pc.fillText(c.title, xs[i], y + FS));
      pc.lineWidth = 0.8; pc.beginPath(); pc.moveTo(M, y + LH + 1); pc.lineTo(W - M, y + LH + 1); pc.stroke();
      y += LH + 4;
      pc.font = `${FS}px monospace`; pc.lineWidth = 0.3;
      pages[pi].forEach(L => {
        L.cells.forEach((lines, i) => lines.forEach((t, k) => pc.fillText(t, xs[i], y + FS + k * LH)));
        y += L.h;
        pc.beginPath(); pc.moveTo(M, y - 1.5); pc.lineTo(W - M, y - 1.5); pc.stroke();
      });
      pc.font = `${FS}px monospace`;
      if (pi === pages.length - 1) pc.fillText(`${bom.rows.length} lines, ${totalParts(bom.rows)} parts` + (totalLine(bom) ? " · " + totalLine(bom) : ""), M, Math.min(y + LH + 2, H - M - 2));
      pc.textAlign = "right"; pc.fillText(`Tube Amp CAD · page ${pi + 1} of ${pages.length}`, W - M, H - M + 6); pc.textAlign = "left";
    } };
  }

  root.BomLib = { smdPackage, SHOPS, COLUMNS, build, money, priceAt, totals, shopTotals, planShops, toOrderCsv, describe, capRating, compressRefs, refCmp, toTxt, toCsv, toXlsx, toPdf, pdfPages, zip, crc32 };
})(typeof window !== "undefined" ? window : globalThis);
