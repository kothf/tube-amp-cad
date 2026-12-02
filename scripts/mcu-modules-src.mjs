/**
 * The ready-made modules of the Code tab's Module… window, drawn by hand: the parts of each module as hobby
 * shops sell it, where each stands, its wires, and the pins it offers a board.
 * scripts/build-mcu-modules.mjs checks every drawing against its netlist and writes mcu-modules.js.
 *
 * A module: { id, name, group, about, use, ports, parts, gnd, wires }
 *   ports: [{ name, role, at: [x, y, rot], pin?, note }]   a sheet connector of that name
 *     role: "out" (the board drives it), "in" (the board reads it), "pwm", "analog", "sda", "scl", "5v", "3v3", "vin"
 *     pin:  a shield's fixed place on an UNO's headers
 *   parts: [ref, type, params, { pin: net }, x, y, rot]    (the net on each pin: what the drawing is checked against)
 *   gnd:   [[x, y]] ground symbols; wires: polylines [x1, y1, x2, y2, …]
 */
const R = (ref, r, a, b, x, y, rot) => [ref, "resistor", { r }, { 1: a, 2: b }, x, y, rot || 0];
const LED = (ref, color, a, k, x, y, rot) => [ref, "led", { color }, { A: a, K: k }, x, y, rot || 0];

export const MODULES = [
  {
    id: "relay1", name: "Relay module, 1 channel (5 V, optocoupler, active LOW)", group: "Switching",
    about: "The blue relay board with an optocoupler: IN pulled LOW lights the optocoupler through the green LED, its transistor turns the driver on and the relay pulls in. HIGH, or a pin left as an input, lets it go.",
    use: "digitalWrite(RELAY, LOW) switches it on. Write HIGH before pinMode(RELAY, OUTPUT), or the relay clicks at reset.",
    ports: [{ name: "VCC", role: "5v", at: [40, 60, 2], note: "5 V for the coil (about 70 mA)" }, { name: "IN", role: "out", at: [40, 320, 2], note: "LOW = on" }],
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
    about: "A power MOSFET that switches the load's ground: the load goes between V+ and V−, its supply to VIN and GND. An LED shows the signal. The board has no flyback diode: add one across a motor or a relay coil.",
    use: "analogWrite(PWM_PIN, 0…255) dims a lamp or sets a fan's speed. This MOSFET wants 10 V on its gate to open fully: from a 5 V pin it carries about an ampere, from 3.3 V almost nothing.",
    ports: [{ name: "SIG", role: "pwm", at: [40, 200, 2], note: "HIGH = on" }],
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
    ports: [{ name: "VCC", role: "5v", at: [40, 60, 2] }, { name: "OUT", role: "in", at: [40, 140, 2], note: "LOW = pressed" }],
    parts: [R("R1", 10000, "VCC", "OUT", 160, 100, 1), ["SB1", "spst", { kind: "no" }, { 1: "OUT", 2: "GND" }, 160, 180, 1]],
    gnd: [[160, 210]],
    wires: [[40, 60, 160, 60, 160, 70], [160, 130, 160, 150], [40, 140, 160, 140]]
  },
  {
    id: "traffic", name: "Traffic light module (red, yellow, green LEDs)", group: "Indicators",
    about: "Three LEDs, each with its 220 Ω resistor, cathodes to ground.",
    use: "digitalWrite(RED, HIGH) lights one; about 13 mA each from a 5 V pin.",
    ports: [{ name: "R", role: "out", at: [40, 60, 2] }, { name: "Y", role: "out", at: [40, 120, 2] }, { name: "G", role: "out", at: [40, 180, 2] }],
    parts: [R("R1", 220, "R", "RA", 130, 60), LED("HL1", "red", "RA", "GND", 220, 60), R("R2", 220, "Y", "YA", 130, 120), LED("HL2", "yellow", "YA", "GND", 220, 120), R("R3", 220, "G", "GA", 130, 180), LED("HL3", "green", "GA", "GND", 220, 180)],
    gnd: [[280, 220]],
    wires: [[40, 60, 100, 60], [160, 60, 200, 60], [40, 120, 100, 120], [160, 120, 200, 120], [40, 180, 100, 180], [160, 180, 200, 180], [240, 60, 280, 60, 280, 220], [240, 120, 280, 120], [240, 180, 280, 180]]
  },
  {
    id: "joystick", name: "Joystick module (two 10 kΩ pots and a push button)", group: "Controls",
    about: "A thumb stick: each axis is a pot between VCC and ground, its wiper at half the supply at rest. Pressing the stick closes SW to ground; the module has no pull-up for it.",
    use: "analogRead(VRX) is about 512 at rest. pinMode(SW, INPUT_PULLUP); pressed is LOW.",
    ports: [{ name: "VCC", role: "5v", at: [40, 60, 2] }, { name: "VRX", role: "analog", at: [40, 130, 2] }, { name: "VRY", role: "analog", at: [40, 260, 2] }, { name: "SW", role: "in", at: [40, 320, 2], note: "LOW = pressed, needs INPUT_PULLUP" }],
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
    use: "Read DT at each falling edge of CLK: its level gives the direction. pinMode(SW, INPUT_PULLUP).",
    ports: [{ name: "SW", role: "in", at: [40, 60, 2], note: "LOW = pressed, needs INPUT_PULLUP" }, { name: "CLK", role: "in", at: [40, 100, 2], note: "an interrupt pin is best" }, { name: "VCC", role: "5v", at: [40, 180, 2] }, { name: "DT", role: "in", at: [40, 260, 2] }],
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
    use: "volts = analogRead(S) * 5.0 / 1023 * 5. Not for mains, and no more than 25 V (16.5 V on a 3.3 V board).",
    ports: [{ name: "S", role: "analog", at: [40, 180, 2] }],
    parts: [["XT1", "terminal", { ways: 2 }, { 1: "VIN", 2: "GND" }, 120, 60, 3], R("R1", 30000, "VIN", "S", 120, 140, 1), R("R2", 7500, "S", "GND", 120, 220, 1)],
    gnd: [[120, 250], [190, 150]],
    wires: [[120, 90, 120, 110], [120, 170, 120, 190], [40, 180, 120, 180], [140, 90, 140, 110, 190, 110, 190, 150]]
  },
  {
    id: "ntc", name: "Thermistor module (NTC 10 kΩ with a 10 kΩ resistor)", group: "Sensors",
    about: "A 10 kΩ NTC to ground under a 10 kΩ resistor to VCC: S is half the supply at 25 °C and falls as it warms.",
    use: "Read S with analogRead() and work the temperature out with the B equation (the Thermistor example does).",
    ports: [{ name: "VCC", role: "5v", at: [40, 60, 2] }, { name: "S", role: "analog", at: [40, 140, 2] }],
    parts: [R("R1", 10000, "VCC", "S", 160, 100, 1), ["RT1", "thermistor", { model: "10k B3950", temp: 25 }, { 1: "S", 2: "GND" }, 160, 180, 1]],
    gnd: [[160, 210]],
    wires: [[40, 60, 160, 60, 160, 70], [160, 130, 160, 150], [40, 140, 160, 140]]
  },
  {
    id: "buzzer", name: "Active buzzer module (PNP driver, active LOW)", group: "Indicators",
    about: "A 5 V buzzer with its own oscillator, switched by a PNP transistor: I/O pulled LOW sounds it.",
    use: "digitalWrite(BUZZER, LOW) sounds it, HIGH is silence. Write HIGH before pinMode(BUZZER, OUTPUT).",
    ports: [{ name: "VCC", role: "5v", at: [40, 60, 2] }, { name: "IO", role: "out", at: [40, 160, 2], note: "LOW = sound" }],
    parts: [R("R1", 1000, "IO", "B", 110, 160), ["VT1", "pnp", { model: "2N3906", flip: "yes" }, { B: "B", E: "VCC", C: "BZ" }, 200, 160, 2], ["BZ1", "buzzer", { kind: "active5" }, { "+": "BZ", "-": "GND" }, 210, 230, 1]],
    gnd: [[210, 250]],
    wires: [[40, 60, 210, 60, 210, 130], [40, 160, 80, 160], [140, 160, 170, 160], [210, 190, 210, 210]]
  },
  {
    id: "lcdkeypad", name: "LCD keypad shield (16×2 display, five buttons on A0)", group: "Shields", shield: true,
    about: "The shield that plugs on an UNO: a 16×2 display in 4-bit mode on D8, D9 and D4 to D7, its contrast trimmer, and five buttons on one analogue pin through a resistor ladder (SB1 RIGHT, SB2 UP, SB3 DOWN, SB4 LEFT, SB5 SELECT).",
    use: "LiquidCrystal lcd(8, 9, 4, 5, 6, 7); analogRead(A0) is near 0, 100, 255, 410 and 640 for RIGHT, UP, DOWN, LEFT and SELECT, and 1023 with none pressed.",
    ports: [{ name: "5V", role: "5v", at: [100, 190, 2] }, { name: "5V", role: "5v", at: [520, 170, 0] }, { name: "A0", role: "analog", pin: "A0", at: [80, 370, 2] },
      { name: "D7", role: "out", pin: "D7", at: [520, 200, 0] }, { name: "D6", role: "out", pin: "D6", at: [520, 220, 0] }, { name: "D5", role: "out", pin: "D5", at: [520, 240, 0] }, { name: "D4", role: "out", pin: "D4", at: [520, 260, 0] },
      { name: "D9", role: "out", pin: "D9", at: [520, 280, 0], note: "E" }, { name: "D8", role: "out", pin: "D8", at: [520, 300, 0], note: "RS" }],
    parts: [
      ["HG1", "lcd", { model: "1602", iface: "par" }, { VSS: "GND", VDD: "5V", V0: "V0", RS: "D8", RW: "GND", E: "D9", D0: null, D1: null, D2: null, D3: null, D4: "D4", D5: "D5", D6: "D6", D7: "D7", A: "BL", K: "GND" }, 300, 100, 0],
      ["RP1", "pot", { r: 10000, pos: 0.5, taper: "lin" }, { 1: "5V", 2: "GND", W: "V0" }, 190, 250, 0], R("R1", 100, "BL", "5V", 470, 170),
      R("R2", 2000, "5V", "A0", 130, 330, 1), R("R3", 330, "A0", "N1", 240, 370), R("R4", 620, "N1", "N2", 340, 370), R("R5", 1000, "N2", "N3", 440, 370), R("R6", 3300, "N3", "N4", 540, 370),
      ["SB1", "spst", { kind: "no" }, { 1: "A0", 2: "GND" }, 190, 420, 1], ["SB2", "spst", { kind: "no" }, { 1: "N1", 2: "GND" }, 290, 420, 1], ["SB3", "spst", { kind: "no" }, { 1: "N2", 2: "GND" }, 390, 420, 1],
      ["SB4", "spst", { kind: "no" }, { 1: "N3", 2: "GND" }, 490, 420, 1], ["SB5", "spst", { kind: "no" }, { 1: "N4", 2: "GND" }, 590, 420, 1]
    ],
    gnd: [[200, 170], [600, 160], [250, 260], [590, 460]],
    wires: [
      [230, 150, 230, 160, 200, 160, 200, 170], [270, 150, 270, 160, 230, 160], [240, 150, 240, 190, 100, 190], [250, 150, 250, 210, 190, 210, 190, 230], [160, 250, 160, 190], [220, 250, 250, 250, 250, 260],
      [380, 150, 380, 160, 600, 160], [370, 150, 370, 170, 440, 170], [500, 170, 520, 170],
      [360, 150, 360, 200, 520, 200], [350, 150, 350, 220, 520, 220], [340, 150, 340, 240, 520, 240], [330, 150, 330, 260, 520, 260], [280, 150, 280, 280, 520, 280], [260, 150, 260, 300, 520, 300],
      [130, 300, 130, 190], [130, 360, 130, 370], [80, 370, 210, 370], [190, 370, 190, 390], [270, 370, 310, 370], [290, 370, 290, 390], [370, 370, 410, 370], [390, 370, 390, 390], [470, 370, 510, 370], [490, 370, 490, 390], [570, 370, 590, 370, 590, 390],
      [190, 450, 190, 460, 590, 460], [290, 450, 290, 460], [390, 450, 390, 460], [490, 450, 490, 460], [590, 450, 590, 460]
    ]
  }
];
