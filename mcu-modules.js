// The ready-made modules of the Code tab's Module… window (cad-modules.js): the little boards hobby shops sell
// (a relay board, a joystick, an LCD keypad shield…), each drawn by hand from the app's own parts, with the pins
// it offers a microcontroller board. No DOM here.
//
// A module: { id, name, group, about, use, ports, parts, gnd, wires, shield? }
//   ports: [{ name, net?, role, at: [x, y, rot], pin?, note }]   a sheet connector; name is what the module's
//     own header calls it, net the name its wire to the board gets (a supply takes the board pin's name)
//     role: "out" (the board drives it), "in" (the board reads it), "pwm", "analog", "irq" (an input best on an
//           interrupt pin), "5v" (wants 5 V), "vcc" (the board's own logic supply)
//     pin:  a shield's fixed place on an UNO's headers
//   parts: [ref, type, params, { pin: net }, x, y, rot]    (the net on each pin: what tests check the drawing against)
//   gnd:   [[x, y]] ground symbols; wires: polylines [x1, y1, x2, y2, …]
(function (root) {
  "use strict";
  const R = (ref, r, a, b, x, y, rot) => [ref, "resistor", { r }, { 1: a, 2: b }, x, y, rot || 0];
  const LED = (ref, color, a, k, x, y, rot) => [ref, "led", { color }, { A: a, K: k }, x, y, rot || 0];

  const MODULES = [
    {
      id: "relay1", name: "Relay module, 1 channel (5 V, optocoupler, active LOW)", group: "Switching",
      about: "The blue relay board with an optocoupler: IN pulled LOW lights the optocoupler through the green LED, its transistor turns the driver on and the relay pulls in. HIGH, or a pin left as an input, lets it go.",
      use: "digitalWrite(RELAY, LOW) switches it on. Write HIGH before pinMode(RELAY, OUTPUT), or the relay clicks at reset.",
      ports: [{ name: "VCC", role: "5v", at: [40, 60, 2], note: "5 V for the coil (about 70 mA)" }, { name: "IN", net: "RELAY", role: "out", at: [40, 320, 2], note: "LOW = on" }],
      parts: [
        R("R1", 1000, "VCC", "OA", 130, 250), ["U1", "optocoupler", { model: "PC817C" }, { A: "OA", K: "OK", C: "VCC", E: "DRV" }, 220, 260, 0], LED("HL1", "green", "OK", "IN", 130, 320, 2),
        R("R2", 1000, "DRV", "B", 310, 270), R("R3", 10000, "B", "GND", 350, 320, 1), ["VT1", "npn", { model: "2N2222A" }, { B: "B", C: "COIL", E: "GND" }, 400, 270, 0],
        R("R4", 1000, "VCC", "LA", 410, 120, 1), LED("HL2", "red", "LA", "COIL", 410, 190, 1),
        ["VD1", "diode", { model: "1N4007" }, { A: "COIL", K: "VCC" }, 490, 140, 3],
        ["K1", "relay", { model: "G5LE-1", v: "5" }, { A1: "VCC", A2: "COIL", 11: "COM", 12: "NC", 14: "NO" }, 580, 190, 0],
        ["XT1", "terminal", { ways: 3 }, { 1: "NC", 2: "NO", 3: "COM" }, 640, 60, 3]
      ],
      gnd: [[350, 350], [410, 350]],
      wires: [
        [40, 60, 560, 60], [100, 250, 100, 60], [160, 250, 190, 250], [250, 250, 250, 60],
        [190, 270, 190, 320, 150, 320], [110, 320, 40, 320],
        [250, 270, 280, 270], [340, 270, 370, 270], [350, 270, 350, 290], [410, 300, 410, 350],
        [410, 90, 410, 60], [410, 150, 410, 170], [410, 210, 410, 240], [410, 220, 560, 220],
        [490, 120, 490, 60], [490, 160, 490, 220], [560, 160, 560, 60],
        [590, 160, 590, 110, 640, 110, 640, 90], [610, 160, 610, 130, 660, 130, 660, 90], [600, 220, 600, 250, 720, 250, 720, 110, 680, 110, 680, 90]
      ]
    },
    {
      id: "mosfet", name: "MOSFET switch module (IRF520 type, N-channel, low side)", group: "Switching",
      about: "A power MOSFET that switches the load's ground: the load's supply goes to terminal XT1 (1 plus, 2 minus), the load to XT2 (1 minus, 2 plus). An LED shows the signal. The board has no flyback diode: add one across a motor or a relay coil.",
      use: "analogWrite(LOAD_PWM, 0…255) dims a lamp or sets a fan's speed. This MOSFET wants 10 V on its gate to open fully: from a 5 V pin it carries about an ampere, from 3.3 V almost nothing.",
      ports: [{ name: "SIG", net: "LOAD_PWM", role: "pwm", at: [40, 200, 2], note: "HIGH = on" }],
      parts: [
        R("R1", 100, "SIG", "G", 150, 200), R("R2", 10000, "G", "GND", 200, 250, 1), R("R3", 1000, "SIG", "LA", 90, 250, 1), LED("HL1", "red", "LA", "GND", 90, 310, 1),
        ["VT1", "nmos", { model: "IRF510" }, { G: "G", D: "DRAIN", S: "GND" }, 260, 190, 0],
        ["XT1", "terminal", { ways: 2 }, { 1: "VIN", 2: "GND" }, 430, 60, 3], ["XT2", "terminal", { ways: 2 }, { 1: "DRAIN", 2: "VIN" }, 330, 60, 3]
      ],
      gnd: [[200, 280], [90, 330], [270, 280], [450, 130]],
      wires: [
        [40, 200, 120, 200], [90, 200, 90, 220], [90, 280, 90, 290], [180, 200, 230, 200], [200, 200, 200, 220], [270, 220, 270, 280],
        [330, 90, 330, 130, 270, 130, 270, 160], [350, 90, 350, 110, 430, 110, 430, 90], [450, 90, 450, 130]
      ]
    },
    {
      id: "button", name: "Push button module (10 kΩ pull-up)", group: "Controls",
      about: "A push button to ground with its own pull-up: OUT is HIGH at rest and LOW while the button is held.",
      use: "pinMode(BUTTON, INPUT); pressed is digitalRead(BUTTON) == LOW.",
      ports: [{ name: "VCC", role: "vcc", at: [40, 60, 2] }, { name: "OUT", net: "BUTTON", role: "in", at: [40, 140, 2], note: "LOW = pressed" }],
      parts: [R("R1", 10000, "VCC", "OUT", 160, 100, 1), ["SB1", "spst", { kind: "no" }, { 1: "OUT", 2: "GND" }, 160, 180, 1]],
      gnd: [[160, 210]],
      wires: [[40, 60, 160, 60, 160, 70], [160, 130, 160, 150], [40, 140, 160, 140]]
    },
    {
      id: "traffic", name: "Traffic light module (red, yellow, green LEDs)", group: "Indicators",
      about: "Three LEDs, each with its 220 Ω resistor, cathodes to ground.",
      use: "digitalWrite(RED, HIGH) lights one; about 13 mA each from a 5 V pin.",
      ports: [{ name: "R", net: "RED", role: "out", at: [40, 60, 2] }, { name: "Y", net: "YELLOW", role: "out", at: [40, 120, 2] }, { name: "G", net: "GREEN", role: "out", at: [40, 180, 2] }],
      parts: [R("R1", 220, "R", "RA", 130, 60), LED("HL1", "red", "RA", "GND", 220, 60), R("R2", 220, "Y", "YA", 130, 120), LED("HL2", "yellow", "YA", "GND", 220, 120), R("R3", 220, "G", "GA", 130, 180), LED("HL3", "green", "GA", "GND", 220, 180)],
      gnd: [[280, 220]],
      wires: [[40, 60, 100, 60], [160, 60, 200, 60], [40, 120, 100, 120], [160, 120, 200, 120], [40, 180, 100, 180], [160, 180, 200, 180], [240, 60, 280, 60, 280, 220], [240, 120, 280, 120], [240, 180, 280, 180]]
    },
    {
      id: "joystick", name: "Joystick module (two 10 kΩ pots and a push button)", group: "Controls",
      about: "A thumb stick: each axis is a pot between VCC and ground, its wiper at half the supply at rest. Pressing the stick closes SW to ground; the module has no pull-up for it.",
      use: "analogRead(JOY_X) is about half of full scale at rest. pinMode(JOY_SW, INPUT_PULLUP); pressed is LOW.",
      ports: [{ name: "VCC", role: "vcc", at: [40, 60, 2] }, { name: "VRX", net: "JOY_X", role: "analog", at: [40, 130, 2] }, { name: "VRY", net: "JOY_Y", role: "analog", at: [40, 260, 2] }, { name: "SW", net: "JOY_SW", role: "in", at: [40, 320, 2], note: "LOW = pressed, needs INPUT_PULLUP" }],
      parts: [
        ["RP1", "pot", { r: 10000, pos: 0.5, taper: "lin" }, { 1: "GND", 2: "VCC", W: "VRX" }, 160, 130, 3], ["RP2", "pot", { r: 10000, pos: 0.5, taper: "lin" }, { 1: "GND", 2: "VCC", W: "VRY" }, 300, 130, 3],
        ["SB1", "spst", { kind: "no" }, { 1: "SW", 2: "GND" }, 160, 320, 0]
      ],
      gnd: [[160, 200], [300, 200], [230, 340]],
      wires: [[40, 60, 300, 60, 300, 100], [160, 100, 160, 60], [160, 160, 160, 200], [300, 160, 300, 200], [140, 130, 40, 130], [280, 130, 250, 130, 250, 260, 40, 260], [40, 320, 130, 320], [190, 320, 230, 320, 230, 340]]
    },
    {
      id: "encoder", name: "Rotary encoder module (KY-040 type, 10 kΩ pull-ups)", group: "Controls",
      about: "A detented encoder with a push switch. CLK and DT have 10 kΩ pull-ups on the module; SW has none.",
      use: "Read ENC_DT at each falling edge of ENC_CLK: its level gives the direction. pinMode(ENC_SW, INPUT_PULLUP).",
      ports: [{ name: "SW", net: "ENC_SW", role: "in", at: [40, 60, 2], note: "LOW = pressed, needs INPUT_PULLUP" }, { name: "CLK", net: "ENC_CLK", role: "irq", at: [40, 100, 2] }, { name: "VCC", role: "vcc", at: [40, 180, 2] }, { name: "DT", net: "ENC_DT", role: "in", at: [40, 260, 2] }],
      parts: [
        ["S1", "encoder", {}, { A: "CLK", B: "DT", C: "GND", S1: "SW", S2: "GND" }, 260, 160, 0],
        R("R1", 10000, "CLK", "VCC", 120, 140, 1), R("R2", 10000, "VCC", "DT", 120, 220, 1)
      ],
      gnd: [[200, 160], [320, 220]],
      wires: [[230, 140, 230, 100, 40, 100], [230, 180, 230, 260, 40, 260], [230, 160, 200, 160], [120, 110, 120, 100], [120, 170, 120, 190], [40, 180, 120, 180], [120, 250, 120, 260],
        [290, 180, 320, 180, 320, 220], [290, 140, 320, 140, 320, 60, 40, 60]]
    },
    {
      id: "vsense", name: "Voltage sensor module (0 to 25 V, divider by 5)", group: "Sensors",
      about: "A divider of 30 kΩ and 7.5 kΩ: a fifth of the voltage on the screw terminal reaches S, so 25 V reads as 5 V. Its ground is the board's ground.",
      use: "volts = analogRead(VSENSE) * 5.0 / 1023 * 5 on a 5 V board. Not for mains, and no more than 25 V (16.5 V on a 3.3 V board).",
      ports: [{ name: "S", net: "VSENSE", role: "analog", at: [40, 180, 2] }],
      parts: [["XT1", "terminal", { ways: 2 }, { 1: "VIN", 2: "GND" }, 120, 60, 3], R("R1", 30000, "VIN", "S", 120, 140, 1), R("R2", 7500, "S", "GND", 120, 220, 1)],
      gnd: [[120, 250], [190, 150]],
      wires: [[120, 90, 120, 110], [120, 170, 120, 190], [40, 180, 120, 180], [140, 90, 140, 110, 190, 110, 190, 150]]
    },
    {
      id: "ntc", name: "Thermistor module (NTC 10 kΩ with a 10 kΩ resistor)", group: "Sensors",
      about: "A 10 kΩ NTC to ground under a 10 kΩ resistor to VCC: S is half the supply at 25 °C and falls as it warms.",
      use: "Read NTC with analogRead() and work the temperature out with the B equation (the Thermistor example does).",
      ports: [{ name: "VCC", role: "vcc", at: [40, 60, 2] }, { name: "S", net: "NTC", role: "analog", at: [40, 140, 2] }],
      parts: [R("R1", 10000, "VCC", "S", 160, 100, 1), ["RT1", "thermistor", { model: "10k B3950", temp: 25 }, { 1: "S", 2: "GND" }, 160, 180, 1]],
      gnd: [[160, 210]],
      wires: [[40, 60, 160, 60, 160, 70], [160, 130, 160, 150], [40, 140, 160, 140]]
    },
    {
      id: "buzzer", name: "Active buzzer module (PNP driver, active LOW)", group: "Indicators",
      about: "A buzzer with its own oscillator (it sounds from 2 to 5 V), switched by a PNP transistor: I/O pulled LOW sounds it. A 10 kΩ resistor keeps it silent while the pin is still an input.",
      use: "digitalWrite(BUZZER, LOW) sounds it, HIGH is silence. Write HIGH before pinMode(BUZZER, OUTPUT).",
      ports: [{ name: "VCC", role: "vcc", at: [40, 60, 2] }, { name: "IO", net: "BUZZER", role: "out", at: [40, 160, 2], note: "LOW = sound" }],
      parts: [R("R1", 1000, "IO", "B", 110, 160), R("R2", 10000, "VCC", "IO", 70, 110, 1), ["VT1", "pnp", { model: "2N3906", flip: "yes" }, { B: "B", E: "VCC", C: "BZ" }, 200, 160, 2], ["BZ1", "buzzer", { kind: "active3" }, { "+": "BZ", "-": "GND" }, 210, 230, 1]],
      gnd: [[210, 250]],
      wires: [[40, 60, 210, 60, 210, 130], [40, 160, 80, 160], [140, 160, 170, 160], [210, 190, 210, 210], [70, 80, 70, 60], [70, 140, 70, 160]]
    },
    {
      id: "lcdkeypad", name: "LCD keypad shield (16×2 display, five buttons on A0)", group: "Shields", shield: true,
      about: "The shield that plugs on an UNO: a 16×2 display in 4-bit mode on D8, D9 and D4 to D7, its contrast trimmer, and five buttons on one analogue pin through a resistor ladder (SB1 RIGHT, SB2 UP, SB3 DOWN, SB4 LEFT, SB5 SELECT).",
      use: "LiquidCrystal lcd(LCD_RS, LCD_E, LCD_D4, LCD_D5, LCD_D6, LCD_D7), which is lcd(8, 9, 4, 5, 6, 7); analogRead(KEYS) is near 0, 145, 330, 505 and 740 for RIGHT, UP, DOWN, LEFT and SELECT, and 1023 with none pressed.",
      ports: [{ name: "5V", role: "5v", at: [100, 190, 2] }, { name: "5V", role: "5v", at: [520, 170, 0] }, { name: "A0", net: "KEYS", role: "analog", pin: "A0", at: [80, 430, 2] },
        { name: "D7", net: "LCD_D7", role: "out", pin: "D7", at: [520, 200, 0] }, { name: "D6", net: "LCD_D6", role: "out", pin: "D6", at: [520, 230, 0] }, { name: "D5", net: "LCD_D5", role: "out", pin: "D5", at: [520, 260, 0] }, { name: "D4", net: "LCD_D4", role: "out", pin: "D4", at: [520, 290, 0] },
        { name: "D9", net: "LCD_E", role: "out", pin: "D9", at: [520, 320, 0], note: "the display’s E" }, { name: "D8", net: "LCD_RS", role: "out", pin: "D8", at: [520, 350, 0], note: "the display’s RS" }],
      parts: [
        ["HG1", "lcd", { model: "1602", iface: "par" }, { VSS: "GND", VDD: "5V", V0: "V0", RS: "D8", RW: "GND", E: "D9", D0: null, D1: null, D2: null, D3: null, D4: "D4", D5: "D5", D6: "D6", D7: "D7", A: "BL", K: "GND" }, 300, 100, 0],
        ["RP1", "pot", { r: 10000, pos: 0.94, taper: "lin" }, { 1: "5V", 2: "GND", W: "V0" }, 190, 250, 0], R("R1", 100, "BL", "5V", 470, 170),
        R("R2", 2000, "5V", "A0", 130, 390, 1), R("R3", 330, "A0", "N1", 240, 430), R("R4", 620, "N1", "N2", 340, 430), R("R5", 1000, "N2", "N3", 440, 430), R("R6", 3300, "N3", "N4", 540, 430),
        ["SB1", "spst", { kind: "no" }, { 1: "A0", 2: "GND" }, 190, 480, 1], ["SB2", "spst", { kind: "no" }, { 1: "N1", 2: "GND" }, 290, 480, 1], ["SB3", "spst", { kind: "no" }, { 1: "N2", 2: "GND" }, 390, 480, 1],
        ["SB4", "spst", { kind: "no" }, { 1: "N3", 2: "GND" }, 490, 480, 1], ["SB5", "spst", { kind: "no" }, { 1: "N4", 2: "GND" }, 590, 480, 1]
      ],
      gnd: [[200, 170], [600, 160], [250, 260], [590, 520]],
      wires: [
        [230, 150, 230, 160, 200, 160, 200, 170], [270, 150, 270, 160, 230, 160], [240, 150, 240, 190, 100, 190], [250, 150, 250, 210, 190, 210, 190, 230], [160, 250, 160, 190], [220, 250, 250, 250, 250, 260],
        [380, 150, 380, 160, 600, 160], [370, 150, 370, 170, 440, 170], [500, 170, 520, 170],
        [360, 150, 360, 200, 520, 200], [350, 150, 350, 230, 520, 230], [340, 150, 340, 260, 520, 260], [330, 150, 330, 290, 520, 290], [280, 150, 280, 320, 520, 320], [260, 150, 260, 350, 520, 350],
        [130, 360, 130, 190], [130, 420, 130, 430], [80, 430, 210, 430], [190, 430, 190, 450], [270, 430, 310, 430], [290, 430, 290, 450], [370, 430, 410, 430], [390, 430, 390, 450], [470, 430, 510, 430], [490, 430, 490, 450], [570, 430, 590, 430, 590, 450],
        [190, 510, 190, 520, 590, 520], [290, 510, 290, 520], [390, 510, 390, 520], [490, 510, 490, 520], [590, 510, 590, 520]
      ]
    }
  ];

  const GROUPS = ["Switching", "Controls", "Indicators", "Sensors", "Shields"];
  const JOB = { out: "out", in: "in", pwm: "pwm", analog: "ain", irq: "irq" };
  const SHIELD_BOARDS = ["uno", "unor4", "leonardo", "mega"];
  const get = id => MODULES.find(m => m.id === id) || null;
  const isSupply = p => p.role === "5v" || p.role === "vcc";

  // the polylines as single segments, cut wherever another wire ends or a pin stands on them (so each end is a
  // joint the app sees), with the joints of three ends or more for a preview's dots
  function segments(m, pinsAt) {
    let segs = [];
    m.wires.forEach(w => { for (let i = 0; i + 3 < w.length; i += 2) if (w[i] !== w[i + 2] || w[i + 1] !== w[i + 3]) segs.push({ x1: w[i], y1: w[i + 1], x2: w[i + 2], y2: w[i + 3] }); });
    const pts = [];
    segs.forEach(s => pts.push([s.x1, s.y1], [s.x2, s.y2]));
    (pinsAt || []).forEach(p => pts.push(p));
    m.ports.forEach(p => pts.push([p.at[0], p.at[1]]));
    (m.gnd || []).forEach(g => pts.push(g));
    const inside = (s, x, y) => (s.x1 === s.x2 ? x === s.x1 && y > Math.min(s.y1, s.y2) && y < Math.max(s.y1, s.y2) : s.y1 === s.y2 ? y === s.y1 && x > Math.min(s.x1, s.x2) && x < Math.max(s.x1, s.x2) : false);
    let cut = true;
    while (cut) {
      cut = false;
      const next = [];
      segs.forEach(s => {
        const p = !cut && pts.find(q => inside(s, q[0], q[1]));
        if (p) { cut = true; next.push({ x1: s.x1, y1: s.y1, x2: p[0], y2: p[1] }, { x1: p[0], y1: p[1], x2: s.x2, y2: s.y2 }); } else next.push(s);
      });
      segs = next;
    }
    const ends = new Map();
    segs.forEach(s => [[s.x1, s.y1], [s.x2, s.y2]].forEach(([x, y]) => ends.set(x + "," + y, (ends.get(x + "," + y) || 0) + 1)));
    const dots = [...ends].filter(([, n]) => n >= 3).map(([k]) => k.split(",").map(Number));
    return { segs, dots };
  }
  // the module as a block (cad-blocks.js): members p0… are its ports in order, c… its parts, g… its grounds.
  // pinsOf(type, params, x, y, rot) → [[x, y]] gives the parts' pins, where the wires are cut
  function def(m, pinsOf) {
    const comps = [], at = [];
    m.ports.forEach((p, i) => comps.push({ m: "p" + i, type: "offsheet", x: p.at[0], y: p.at[1], rot: p.at[2] || 0, label: "", params: { name: p.name } }));
    m.parts.forEach(([ref, type, params, , x, y, rot], i) => { comps.push({ m: "c" + i, type, x, y, rot: rot || 0, label: ref, params: JSON.parse(JSON.stringify(params || {})) }); if (pinsOf) pinsOf(type, params, x, y, rot || 0).forEach(q => at.push(q)); });
    (m.gnd || []).forEach(([x, y], i) => comps.push({ m: "g" + i, type: "ground", x, y, rot: 0, label: "", params: {} }));
    const { segs, dots } = segments(m, at);
    return { id: "module-" + m.id, name: m.name.replace(/\s*\(.*$/, ""), module: m.id, comps, wires: segs, dots, next: 1 };
  }

  // does the module go with this board at all: { ok, why }
  function fits(m, B) {
    if (m.shield && !SHIELD_BOARDS.includes(B.id)) return { ok: false, why: `A shield plugs on an UNO's headers: ${B.name} has other ones. It fits the UNO R3, UNO R4, Leonardo and Mega.` };
    return { ok: true, why: "" };
  }
  // the board pin a supply port goes to: { pin, note } (pin "" = this board has none)
  function supplyPin(port, B) {
    const W = B.power, v = B.elec.vcc;
    if (port.role === "vcc") return { pin: W.vcc, note: `the board's ${v} V` };
    if (W.rails.includes("5V")) return { pin: "5V", note: "" };
    if (v === 5) return { pin: W.vcc, note: "" };
    if (W.rails.includes("VBUS")) return { pin: "VBUS", note: "the 5 V of USB" };
    if (W.rails.includes("VIN") && W.usbTo === "VIN") return { pin: "VIN", note: "the 5 V of USB" };
    return { pin: "", note: "this board has no 5 V pin: feed it from a 5 V supply" };
  }
  // The pins a module takes on a board. P is the pin planner's plan (mcu-pins.js), choice an optional
  // Map(port index → pin key, "" = leave it unwired). Each row: { port, i, kind: "supply"|"fixed"|"pick", pin,
  // options: [{ key, name, why, ok, used }], taken (a fixed pin that is in use: what by), note }
  function plan(m, B, P, choice) {
    const Pins = root.McuPins, row = new Map(P.rows.map(r => [r.key, r])), took = new Set(), rows = [];
    m.ports.forEach((port, i) => {
      if (isSupply(port)) { const s = supplyPin(port, B); rows.push({ port, i, kind: "supply", pin: s.pin, note: s.note, options: [] }); return; }
      if (port.pin) {
        const r = row.get(port.pin), busy = r && !r.free;
        rows.push({ port, i, kind: "fixed", pin: port.pin, options: [], note: "", taken: busy ? (r.wired ? (r.parts.length ? r.parts.join(", ") : `net ${r.net}`) : "the sketch") : "" });
        took.add(port.pin); return;
      }
      rows.push({ port, i, kind: "pick", pin: "", options: [], note: "" });
    });
    rows.filter(r => r.kind === "pick").forEach(r => {
      const list = Pins.find(P, JOB[r.port.role] || "out");
      r.options = list.map(o => ({ key: o.key, name: o.name, why: o.why, ok: o.ok }));
      const want = choice && choice.has(r.i) ? choice.get(r.i) : null;
      if (want !== null) { r.pin = want; if (want) took.add(want); return; }
      const best = list.find(o => o.ok && !took.has(o.key)) || list.find(o => !took.has(o.key));
      r.pin = best ? best.key : ""; if (best) took.add(best.key);
    });
    return rows;
  }
  // what stops a set of rows from being placed: [{ i, msg }]
  function problems(rows) {
    const out = [], seen = new Map();
    rows.forEach(r => {
      if (r.kind === "fixed" && r.taken) out.push({ i: r.i, msg: `${r.pin} is already in use (${r.taken}): free it first, the shield sits on it` });
      if (r.kind !== "pick" || !r.pin) return;
      if (seen.has(r.pin)) out.push({ i: r.i, msg: `${r.port.name} and ${seen.get(r.pin)} cannot share ${r.pin}: pick another pin for one of them` }); else seen.set(r.pin, r.port.name);
    });
    return out;
  }

  root.McuModules = { MODULES, GROUPS, JOB, get, def, segments, fits, supplyPin, plan, problems, isSupply };
})(typeof window !== "undefined" ? window : globalThis);
