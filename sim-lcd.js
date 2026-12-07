/* =============================================================================
   LCD — character and graphic display modules (part `lcd`): what each module is, the controller
   chip on it read from its pins, and the picture it shows.

   A display in the netlist is { kind: "DISP", id, model, opt, nodes: [gnd, vdd, pin…], keys: [pin…] }.
   The logic simulator (sim-digital.js) reads its pins' voltages at every accepted time (and, while
   a sketch runs for the operating point, at every pin the sketch changes) and hands their levels to
   the module here, which decodes them as its controller does:
     HD44780   a character LCD's own bus: RS, RW, E, DB0–DB7 (8 bit, or 4 bit on DB4–DB7), latched
               on E falling; the instructions and their execution times (a write while busy is lost)
     PCF8574   the I²C backpack of a character LCD: each byte written sets P0–P7 (RS, RW, E, backlight,
               DB4–DB7), so the HD44780 behind it sees its bus change
     ST7920    128×64 graphic LCD, parallel (PSB high) or serial (PSB low: CS, SID, SCLK), text and
               graphic RAM
     KS0108    128×64 graphic LCD, two controllers of 64×64 chosen by CS1 and CS2
     PCD8544   84×48 graphic LCD (Nokia 5110), SPI: SCE, D/C, SDIN, SCLK, RES
     SSD1306   128×64 and 128×32 OLED, I²C; SH1106 the 132-column RAM of the 1.3" OLED
     MAX7219   LED matrix and 8-digit 7-segment modules: 16-bit words on DIN at CLK rising, taken at CS
               (LOAD) rising, chained chips on the 4-in-1 matrix; MAX7221 the same registers
     HT16K33   Adafruit's I²C LED backpacks (8×8 matrix, 4 digits with a colon) at 0x70–0x77
     WS2812B   addressable RGB LEDs (sticks, rings, a matrix, a strip): 24 bits a pixel (G, R, B, MSB first) as
               high pulses of 0.22–0.38 µs (0) or 0.58–1 µs (1) on DIN, latched after 280 µs low
     TM1637    4-digit LED modules on two wires: CLK, DIO (an I²C-like start/stop, LSB first, no address),
               the chip acknowledging each byte by pulling DIO low
   I²C slaves acknowledge by pulling SDA low (pulls: the analogue side stamps it), so a sketch that
   checks the ACK finds the display, and one with the wrong address does not.
   The picture (snap) is the module's dots: character cells of 5×8 or a bitmap, packed 8 to a
   byte, with the backlight and the contrast the analogue side gives; draw() paints it.

   Fonts: the HD44780 ROM code A00 (as rasterized from Hitachi's data sheet by wokwi-elements,
   MIT licence, © 2020 Uri Shaked) and Adafruit GFX's classic 5×7 font (BSD licence, © 2012
   Adafruit Industries), used by the sketch libraries and the ST7920's text mode.
   ============================================================================= */
(function (root) {
  "use strict";
  const b64 = s => { const t = (typeof atob === "function" ? atob : x => root.Buffer.from(x, "base64").toString("binary"))(s), a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a; };
  // HD44780 ROM A00: 256 characters × 8 rows, bit 0 the leftmost dot
  const FONT_A00 = b64("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAQEBAAABAAKCgoAAAAAAAoKHwofCgoABB4FDhQPBAADEwgEAhkYAAYJBQIVCRYABgQCAAAAAAAIBAICAgQIAAIECAgIBAIAAAQVDhUEAAAABAQfBAQAAAAAAAAGBAIAAAAAHwAAAAAAAAAAAAYGAAAQCAQCAQAADhEZFRMRDgAEBgQEBAQOAA4REAgEAh8AHwgECBARDgAIDAoJHwgIAB8BDxAQEQ4ADAIBDxERDgAfERAIBAQEAA4REQ4REQ4ADhERHhAIBgAABgYABgYAAAAGBgAGBAIACAQCAQIECAAAAB8AHwAAAAIECBAIBAIADhEQCAQABAAOERAWFRUOAA4REREfEREADxERDxERDwAOEQEBAREOAAcJERERCQcAHwEBDwEBHwAfAQEPAQEBAA4RAR0RER4AERERHxEREQAOBAQEBAQOABwICAgICQYAEQkFAwUJEQABAQEBAQEfABEbFRUREREAERETFRkREQAOEREREREOAA8REQ8BAQEADhERERUJFgAPEREPBQkRAB4BAQ4QEA8AHwQEBAQEBAAREREREREOABERERERCgQAERERFRUVCgAREQoEChERABEREQoEBAQAHxAIBAIBHwAHAQEBAQEHABEKHwQfBAQADggICAgIDgAEChEAAAAAAAAAAAAAAB8AAgQIAAAAAAAAAA4QHhEeAAEBDRMREQ8AAAAOAQERDgAQEBYZEREeAAAADhEfAQ4ADBICBwICAgAAHhERHhAOAAEBDRMREREABAAGBAQEDgAIAAwICAkGAAEBCQUDBQkABgQEBAQEDgAAAAsVFRERAAAADRMREREAAAAOERERDgAAAA8RDwEBAAAAFhkeEBAAAAANEwEBAQAAAA4BDhAPAAICBwICEgwAAAAREREZFgAAABEREQoEAAAAERUVFQoAAAARCgQKEQAAABERHhAOAAAAHwgEAh8ACAQEAgQECAAEBAQEBAQEAAIEBAgEBAIAAAQIHwgEAAAABAIfAgQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHBQcAHAQEBAAAAAAAAAAEBAQHAAAAAAABAgQAAAAABgYAAAAAHxAfEAgEAAAAHxAMBAIAAAAIBAYFBAAAAAQfERAMAAAAHwQEBB8AAAAIHwwKCQAAAAIfEgoCAAAAAA4ICB8AAAAPCA8IDwAAAAAVFRAMAAAAAB8AAAAAHxAUDAQEAgAQCAQGBQQEAAQfEREQCAQAAB8EBAQEHwAIHwgMCgkIAAIfEhISEgkABB8EHwQEBAAAHhIREAgGAAIeCQgICAQAAB8QEBAQHwAKHwoKCAQCAAADEBMQCAcAAB8QCAQKEQACHxIKAgIcAAARERIQCAYAAB4SFRgIBgAIBwQfBAQCAAAVFRUQCAQADgAfBAQEAgACAgIGCgICAAQEHwQEAgEAAA4AAAAAHwAAHxAKBAoBAAQfCAQOFQQACAgICAgEAgAABAgRERERAAEBHwEBAR4AAB8QEBAIBgAAAgUIEBAAAAQfBAQVFQQAAB8QEAoECAAADgAOAA4QAAAEAgERHxAAABAQCgQKAQAAHwIfAgIcAAICHxIKAgIAAA4ICAgIHwAAHxAfEBAfAA4AHxAQCAQACQkJCQgEAgAABAUFFRUNAAABAREJBQMAAB8RERERHwAAHxEREAgEAAADABAQCAcABAkCAAAAAAAHBQcAAAAAAAAAEhUJCRYACgAOEB4RHgAAAA4RDxEPAQAADgEGEQ4AAAAREREZFwEAAB4FCREOAAAADBIREQ8BAAAeERERHhAAABwEBAUCAAAICwgAAAAACAAMCAgICAgABQIFAAAAAAAEDgUVDgQAAgIHAgcCHgAOAA0TERERAAoADhEREQ4AAAANExERDwEAABYZEREeEAAOER8REQ4AAAAAGhULAAAAAA4REQobAAoAERERERkWHwECBAIBHwAAAB8KCgoZAB8AEQoEChEAAAARERERHhAAEA8EHwQEAAAAHwIeEhEAAAAfFR8REQAABAAfAAQAAAAAAAAAAAAAHx8fHx8fHx8=");
  // Adafruit GFX classic font: 256 characters × 5 columns, bit 0 the top dot
  const FONT_GFX = b64("AAAAAAA+W09bPj5rT2s+HD58PhwYPH48GBxXfVccHF5/XhwAGDwYAP/nw+f/ABgkGAD/59vn/zBIOgYOJil5KSZAfwUFB0B/BSU/WjznPFp/PhwcCAgcHD5/FCJ/IhRfXwBfXwYJfwF/AGaJlWpgYGBgYJSi/6KUCAR+BAgQIH4gEAgIKhwICBwqCAgeEBAQEAweDB4MMDg+ODAGDj4OBgAAAAAAAABfAAAABwAHABR/FH8UJCp/KhIjEwhkYjZJViBQAAgHAwAAHCJBAABBIhwAKhx/HCoICD4ICACAcDAACAgICAgAAGBgACAQCAQCPlFJRT4AQn9AAHJJSUlGIUFJTTMYFBJ/ECdFRUU5PEpJSTFBIREJBzZJSUk2RklJKR4AABQAAABANAAAAAgUIkEUFBQUFABBIhQIAgFZCQY+QV1ZTnwSERJ8f0lJSTY+QUFBIn9BQUE+f0lJSUF/CQkJAT5BQVFzfwgICH8AQX9BACBAQT8BfwgUIkF/QEBAQH8CHAJ/fwQIEH8+QUFBPn8JCQkGPkFRIV5/CRkpRiZJSUkyAwF/AQM/QEBAPx8gQCAfP0A4QD9jFAgUYwMEeAQDYVlJTUMAf0FBQQIECBAgAEFBQX8EAgECBEBAQEBAAAMHCAAgVFR4QH8oREQ4OERERCg4REQofzhUVFQYAAh+CQIYpKSceH8IBAR4AER9QAAgQEA9AH8QKEQAAEF/QAB8BHgEeHwIBAR4OERERDj8GCQkGBgkJBj8fAgEBAhIVFRUJAQEP0QkPEBAIHwcIEAgHDxAMEA8RCgQKERMkJCQfERkVExEAAg2QQAAAHcAAABBNggAAgECBAI8JiMmPB6hoWESOkBAIHo4VFRVWSFVVXlBIlRUeEIhVVR4QCBUVXlADB5SchI5VVVVWTlUVFRZOVVUVFgAAEV8QQACRX1CAAFFfEB9EhESffAoJSjwfFRVRQAgVFR8VHwKCX9JMklJSTI6REREOjJKSEgwOkFBIXo6QkAgeACdoKB9PUJCQj09QEBAPTwk/yQkSH5JQ2YrL/wvK/8JKfYgwIh+CQMgVFR5QQAARH1BMEhISjI4QEAiegB6CgpyfQ0ZMX0mKSkvKCYpKSkmMEhNQCA4CAgICAgICAg4LxDIrLovECg0+gAAewAACBQqFCIiFCoUCFUAVQBVqlWqVar/Vf9V/wAAAP8AEBAQ/wAUFBT/ABAQ/wD/EBDwEPAUFBT8ABQU9wD/AAD/AP8UFPQE/BQUFxAfEBAfEB8UFBQfABAQEPAAAAAAHxAQEBAfEBAQEPAQAAAA/xAQEBAQEBAQEP8QAAAA/xQAAP8A/wAAHxAXAAD8BPQUFBcQFxQU9AT0AAD/APcUFBQUFBQU9wD3FBQUFxQQEB8QHxQUFPQUEBDwEPAAAB8QHwAAAB8UAAAA/BQAAPAQ8BAQ/xD/FBQU/xQQEBAfAAAAAPAQ///////w8PDw8P///wAAAAAA//8PDw8PDzhERDhE/EpKSjR+AgIGBgJ+An4CY1VJQWM4REQ8BEB+IB4gBgJ+AgKZpeelmRwqSSocTHIBckwwSk1NMDBIeEgwvGJaRj0+SUlJAH4BAQF+KioqKipERF9EREBRSkRAQERKUUAAAP8BA+CA/wAACAhrawg2EjYkNgYPCQ8GAAAYGAAAABAQADBA/wEBAB8BAR4AGR0XEgA8PDw8AAAAAAA=");

  // ---------------------------------------------------------------------------
  // The modules. Electrical figures: HD44780U (Hitachi ADE-207-272): VIH 2.2 V, VIL 0.6 V at 4.5–5.5 V
  // (0.7 VCC and 0.55 V below), pull-up MOS on RS, R/W, DB0–DB7 125 µA typical at 5 V, ICC 0.35 mA,
  // 37 µs an instruction, 1.52 ms clear and home. Module (TC1602E, TC2004A): 4.5–5.5 V, 1.5 mA, VDD−V0
  // 4.7 V for best contrast (4.5–4.9 V), yellow-green backlight 4.2 V 100 mA (180 mA the 20×4), the
  // blue module's white backlight about 18 mA from 5 V through its own resistor. PCF8574 (TI SCPS068):
  // address 0100 A2 A1 A0 (PCF8574A 0111 …), outputs that sink hard and source 100 µA.
  // ST7920 (Sitronix V4.0): 2.7–5.5 V, 0.45 mA, 72 µs an instruction, 1.6 ms clear, VIH 0.7 VDD.
  // KS0108B and the GDM12864H / JHD12864E modules: 4.75–5.25 V, 2.5 mA, VDD−V0 9.5 V from the
  // module's own −10 V (VEE), E latching on its falling edge. PCD8544 (Philips): 2.7–3.3 V (7 V the
  // absolute maximum), 240 µA, VLCD = 3.06 V + 0.06 V × Vop, SCLK up to 4 MHz, RES needed after power-up.
  // SSD1306 (Solomon, UG-2864HSWEG01): 0x3C, charge pump off until 8D 14, 17.3 mA at half the dots lit
  // and 23.1 mA at all of them; SH1106 (Sino Wealth V2.2): 132 × 64 RAM, its DC-DC on from reset.
  // ---------------------------------------------------------------------------
  const PAR = ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A", "K"];
  const PIN_NAMES = {
    VSS: "VSS: ground", VDD: "VDD: +5 V supply", V0: "V0: contrast (VDD − V0 drives the liquid crystal)", RS: "RS: 0 instruction, 1 data", RW: "R/W: 0 write, 1 read (tie to ground to only write)",
    E: "E: enable, the bus is latched as E falls", A: "A: backlight LED anode (LED+)", K: "K: backlight LED cathode (LED−)",
    GND: "GND: ground", VCC: "VCC: supply", SDA: "SDA: I²C data", SCL: "SCL: I²C clock", PSB: "PSB: 1 parallel bus, 0 serial (CS on RS, SID on R/W, SCLK on E)",
    NC: "not connected", RST: "RST: low resets the controller", VOUT: "VOUT: the voltage doubler's output, for a contrast pot to V0", BLA: "BLA: backlight anode", BLK: "BLK: backlight cathode",
    DI: "D/I: 0 instruction, 1 data", CS1: "CS1: selects the left half (columns 0–63)", CS2: "CS2: selects the right half (columns 64–127)", VEE: "VEE: about −10 V out, for the contrast pot to V0",
    CE: "CE (SCE): chip enable, low while a byte is sent", DC: "D/C: 0 command, 1 data", DIN: "DIN: SPI data in (MOSI)", CLK: "CLK: SPI clock (SCK), up to 4 MHz", BL: "BL: backlight, high lights it",
    CS: "CS (LOAD): the last 16 bits clocked in are taken as it rises"
  };
  // the pins' names on the modules where they differ from the graphic LCDs'
  const PIN_NAMES_OF = { max7219: { DIN: "DIN: serial data in, read as CLK rises (MSB first)", CLK: "CLK: serial clock, up to 10 MHz", VCC: "VCC: +5 V supply", GND: "GND: ground" },
    ht16k33: { VCC: "+ (VCC): +5 V supply", GND: "− (GND): ground", SDA: "D (SDA): I²C data", SCL: "C (SCL): I²C clock" },
    ws2812: { DIN: "DIN: data in, 800 kHz pulses (a short high 0, a long high 1)", VCC: "VCC: 3.3–5.3 V supply (5 V)", GND: "GND: ground" },
    tm1637: { CLK: "CLK: clock, DIO read as it rises (LSB first)", DIO: "DIO: data, open drain; the TM1637 pulls it low to acknowledge each byte", VCC: "VCC: 3.3–5 V supply", GND: "GND: ground" } };
  for (let i = 0; i < 8; i++) PIN_NAMES["D" + i] = `DB${i}: data bit ${i}`;
  const ch = (cols, rows, o) => Object.assign({ kind: "char", ctl: "hd44780", cols, rows, vmin: 4.5, vmax: 5.5, vabs: 7, idd: 1.5e-3, vlcd: [3.3, 4.5, 4.9, 5.4], blYg: 0.1 }, o);
  const ws = (n, shape, o) => Object.assign({ kind: "rgb", ctl: "ws2812", n, shape, w: n, h: 1, pins: ["VCC", "GND", "DIN"], vmin: 3.3, vmax: 5.3, vabs: 5.5, iq: 1e-6, ich: 0.016, holes: null,
    vthOf: vdd => [0.7, 0.55 * vdd], t1: 0.48e-6, tres: 280e-6 }, o);
  const MODELS = {
    "1601": ch(16, 1, { title: "16×1", split: 8, use: "one line of 16, wired as two halves of 8 (addresses 00–07 and 40–47)", pcb: [80, 36], holes: [75, 31], pin1: [8, 2.5], va: [64.5, 13.8] }),
    "0802": ch(8, 2, { title: "8×2", use: "two lines of 8", pcb: [58, 32], holes: [52, 27], pin1: [7.4, 2.5], va: [38, 16] }),
    "1602": ch(16, 2, { title: "16×2", use: "two lines of 16, the common one", pcb: [80, 36], holes: [75, 31], pin1: [8, 2.5], va: [64.5, 16] }),
    "2002": ch(20, 2, { title: "20×2", use: "two lines of 20", pcb: [116, 37], holes: [111, 32], pin1: [10, 2.5], va: [83, 18.6], blYg: 0.14 }),
    "2402": ch(24, 2, { title: "24×2", use: "two lines of 24", pcb: [118, 36], holes: [113, 31], pin1: [10, 2.5], va: [93.5, 15.8], blYg: 0.14 }),
    "4002": ch(40, 2, { title: "40×2", use: "two lines of 40 (one controller, all 80 characters)", pcb: [182, 33.5], holes: [177, 28.5], pin1: [8, 2.5], va: [154.4, 15.8], blYg: 0.2 }),
    "2004": ch(20, 4, { title: "20×4", use: "four lines of 20 (lines 3 and 4 continue lines 1 and 2 in memory)", pcb: [98, 60], holes: [93, 55], pin1: [10.1, 2.5], va: [76, 25.2], blYg: 0.18 }),
    ST7920: { kind: "gfx", ctl: "st7920", title: "128×64 ST7920", use: "graphic LCD with a text mode, parallel or 3-wire serial", w: 128, h: 64, pins: ["VSS", "VDD", "V0", "RS", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "PSB", "NC", "RST", "VOUT", "BLA", "BLK"],
      vmin: 2.7, vmax: 5.5, vabs: 7, idd: 2e-3, vlcd: [3, 4, 5.6, 6.6], v0Own: 4.6, bl: { vf: 3.2, r: 60 }, pcb: [93, 70], holes: [88, 65], pin1: [10, 2.5], va: [72, 40], vih: 0.7, vil: 0.3 },
    KS0108: { kind: "gfx", ctl: "ks0108", title: "128×64 KS0108 (JHD12864E pinout)", use: "graphic LCD, two 64×64 halves; CS1 and CS2 select on high", w: 128, h: 64, csHigh: true,
      pins: ["VSS", "VDD", "V0", "DI", "RW", "E", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "CS1", "CS2", "RST", "VEE", "A", "K"],
      vmin: 4.75, vmax: 5.25, vabs: 7, idd: 2.5e-3, vlcd: [7.5, 9, 10.3, 11.5], vee: -10, bl: { vf: 4.2, r: 0, i: 0.16 }, pcb: [93, 70], holes: [88, 65], pin1: [10, 2.5], va: [72, 40], vih: 0.7, vil: 0.3 },
    GDM12864H: { kind: "gfx", ctl: "ks0108", title: "128×64 KS0108 (GDM12864H pinout)", use: "graphic LCD, two 64×64 halves; CS1 and CS2 select on low (SparkFun's)", w: 128, h: 64, csHigh: false,
      pins: ["VDD", "VSS", "V0", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "CS2", "CS1", "RST", "RW", "DI", "E", "VEE", "A", "K"],
      vmin: 4.75, vmax: 5.25, vabs: 7, idd: 2.5e-3, vlcd: [7.5, 9, 10.3, 11.5], vee: -10, bl: { vf: 4.2, r: 0, i: 0.16 }, pcb: [93, 70], holes: [88, 65], pin1: [10, 2.5], va: [72, 40], vih: 0.7, vil: 0.3 },
    PCD8544: { kind: "gfx", ctl: "pcd8544", title: "84×48 Nokia 5110 (PCD8544)", use: "graphic LCD, SPI, 3.3 V", w: 84, h: 48, pins: ["RST", "CE", "DC", "DIN", "CLK", "VCC", "BL", "GND"],
      vmin: 2.7, vmax: 3.3, vabs: 7, idd: 0.24e-3, vlcd: [4.8, 5.8, 7.6, 8.6], bl: { vf: 2.9, r: 40 }, pcb: [43.6, 43.1], holes: [38.6, 38.1], pin1: [12.9, 2.4], va: [36, 26], vih: 0.7, vil: 0.3, maxClk: 4e6 },
    "SSD1306-64": { kind: "gfx", ctl: "ssd1306", oled: true, title: "0.96\" OLED 128×64 (SSD1306)", use: "OLED, I²C", w: 128, h: 64, pins: ["GND", "VCC", "SCL", "SDA"], addr: 0x3c, comPins: 0x12,
      vmin: 3, vmax: 5.5, vabs: 6, idd: 0.18e-3, pcb: [27.3, 27.8], holes: [23.3, 23.8], pin1: [9.84, 1.5], va: [21.7, 10.9], vih: 0.8, vil: 0.2, logic: 3.3 },
    "SSD1306-32": { kind: "gfx", ctl: "ssd1306", oled: true, title: "0.91\" OLED 128×32 (SSD1306)", use: "OLED, I²C", w: 128, h: 32, pins: ["GND", "VCC", "SCL", "SDA"], addr: 0x3c, comPins: 0x02,
      vmin: 3, vmax: 5.5, vabs: 6, idd: 0.18e-3, pcb: [38, 12], holes: null, pin1: [1.6, 2.2], va: [22.4, 5.6], vih: 0.8, vil: 0.2, logic: 3.3, pinsLeft: true },
    SH1106: { kind: "gfx", ctl: "sh1106", oled: true, title: "1.3\" OLED 128×64 (SH1106)", use: "OLED, I²C, 132-column memory", w: 128, h: 64, pins: ["GND", "VCC", "SCL", "SDA"], addr: 0x3c, comPins: 0x12,
      vmin: 3, vmax: 5.5, vabs: 6, idd: 0.18e-3, pcb: [35.4, 33.5], holes: [30.4, 28.5], pin1: [13.9, 1.5], va: [29.4, 14.7], vih: 0.8, vil: 0.2, logic: 3.3 },
    // LED display modules: the driver chip scans the LEDs; what they show is the chip's registers.
    // MAX7219 (Maxim 19-4452 rev 4): 4.0–5.5 V (6 V absolute), VIH 3.5 V, VIL 0.8 V at any supply, 150 µA shut down,
    // 8 mA with the LEDs off, the segment current 40 mA at RSET 9.53 kΩ (the modules' 10 kΩ: about 38 mA) in each
    // digit for (2·intensity + 1)/32 of its 1/N share of the scan. The modules: DIN, CS (LOAD), CLK in, DOUT out.
    "MAX7219-8x8": { kind: "led", ctl: "max7219", chips: 1, short: "LED 8×8 (MAX7219)",  title: "8×8 LED matrix module (MAX7219)", use: "red 8×8 dots (1088AS), serial DIN, CS, CLK", w: 8, h: 8, scr: [64, 64],
      pins: ["VCC", "GND", "DIN", "CS", "CLK"], vmin: 4, vmax: 5.5, vabs: 6, idd: 8e-3, ishut: 150e-6, iseg: 0.038, vthAbs: [0.8, 3.5], pcb: [32, 50], holes: null, pin1: [10.92, 47.5], va: [32, 32], maxClk: 10e6 },
    "MAX7219-32x8": { kind: "led", ctl: "max7219", chips: 4, short: "LED 32×8 (MAX7219 ×4)",  title: "32×8 LED matrix, 4 in 1 (MAX7219 ×4, FC-16)", use: "four 8×8 matrices on four chained MAX7219s, serial DIN, CS, CLK", w: 32, h: 8, scr: [192, 48],
      pins: ["VCC", "GND", "DIN", "CS", "CLK"], vmin: 4, vmax: 5.5, vabs: 6, idd: 8e-3, ishut: 150e-6, iseg: 0.038, vthAbs: [0.8, 3.5], pcb: [128, 32], holes: null, pin1: [126.6, 10.92], pinsLeft: true, va: [128, 32], maxClk: 10e6 },
    "MAX7219-7SEG8": { kind: "led", ctl: "max7219", chips: 1, digits: 8, short: "LED 8 digits (MAX7219)",  title: "8-digit 7-segment LED module (MAX7219)", use: "two red 4-digit 0.36\" displays, serial DIN, CS, CLK", w: 8, h: 1, scr: [176, 40],
      pins: ["VCC", "GND", "DIN", "CS", "CLK"], vmin: 4, vmax: 5.5, vabs: 6, idd: 8e-3, ishut: 150e-6, iseg: 0.038, vthAbs: [0.8, 3.5], pcb: [82, 15], holes: null, pin1: [1.6, 2.42], pinsLeft: true, va: [61, 14], maxClk: 10e6 },
    // HT16K33 (Holtek V1.10): 4.5–5.5 V (6.5 V absolute), I²C at 0x70–0x77 (A0–A2), VIH 0.7 VDD, VIL 0.3 VDD, 1 µA in standby
    // (the oscillator off after power-up), 1 mA running; a row sources about 25 mA (VDD − 2 V) for (dim + 1)/16 of
    // its COM's 1/9 of a 9.5 ms frame. Adafruit's backpacks: + (VCC), − (GND), D (SDA), C (SCL), 10 kΩ pull-ups.
    "HT16K33-8x8": { kind: "led", ctl: "ht16k33", short: "LED 8×8 (HT16K33)",  title: "8×8 LED matrix backpack (HT16K33)", use: "1.2\" red 8×8 dots on an I²C backpack (Adafruit's)", w: 8, h: 8, scr: [64, 64], addr: 0x70,
      pins: ["VCC", "GND", "SDA", "SCL"], vmin: 4.5, vmax: 5.5, vabs: 6.5, idd: 1e-3, ishut: 1e-6, irow: 0.025, pcb: [32, 40.8], holes: null, pin1: [12.19, 38.9], va: [31, 31], vih: 0.7, vil: 0.3 },
    "HT16K33-7SEG4": { kind: "led", ctl: "ht16k33", digits: 4, colon: true, short: "LED 4 digits (HT16K33)",  title: "4-digit 7-segment LED backpack (HT16K33)", use: "0.56\" red digits with a colon on an I²C backpack (Adafruit's)", w: 4, h: 1, scr: [120, 44], addr: 0x70,
      pins: ["VCC", "GND", "SDA", "SCL"], vmin: 4.5, vmax: 5.5, vabs: 6.5, idd: 1e-3, ishut: 1e-6, irow: 0.025, pcb: [50, 26.7], holes: null, pin1: [21.19, 24.8], va: [50, 19], vih: 0.7, vil: 0.3 },
    // TM1637 (Titan Micro V2.1): VDD 5 V typ (−0.5…7 V absolute; the modules are sold for 3.3–5 V), VIH 0.7 VDD,
    // VIL 0.3 VDD, clock up to 500 kHz (400 ns pulses), up to 5 mA with the display off; a GRID sources 20–40 mA
    // (25 mA typ at VDD − 2 V) shared by its digit's lit segments, for 1/16…14/16 of its slot of a 6-grid scan.
    // The modules (RobotDyn's and the like): CLK, DIO, VCC, GND, 10 kΩ pull-ups on CLK and DIO
    "TM1637-4": { kind: "led", ctl: "tm1637", digits: 4, colon: true, nodp: true, short: "LED 4 digits (TM1637)", title: "4-digit 7-segment LED module (TM1637)", use: "0.36\" red digits with a colon on two wires, CLK and DIO", w: 4, h: 1, scr: [120, 44],
      pins: ["CLK", "DIO", "VCC", "GND"], vmin: 3.3, vmax: 5.5, vabs: 7, idd: 5e-3, igrid: 0.025, pcb: [42, 24], holes: [38, 20], pin1: [2.2, 8.19], pinsLeft: true, va: [30, 14], vih: 0.7, vil: 0.3, maxClk: 500e3 },
    "TM1637-4DP": { kind: "led", ctl: "tm1637", digits: 4, short: "LED 4 digits, points (TM1637)", title: "4-digit 7-segment LED module with decimal points (TM1637)", use: "0.36\" red digits with a point each on two wires, CLK and DIO", w: 4, h: 1, scr: [120, 44],
      pins: ["CLK", "DIO", "VCC", "GND"], vmin: 3.3, vmax: 5.5, vabs: 7, idd: 5e-3, igrid: 0.025, pcb: [42, 24], holes: [38, 20], pin1: [2.2, 8.19], pinsLeft: true, va: [30, 14], vih: 0.7, vil: 0.3, maxClk: 500e3 },
    // WS2812B (Worldsemi V7): VDD 3.3–5.3 V, VIH 0.55 VDD, VIL 0.7 V, 1 µA quiescent with the LEDs off, 16 mA a colour
    // at full PWM; T0H 0.22–0.38 µs, T1H 0.58–1 µs, a reset (latch) of more than 280 µs low. Each pixel keeps the first
    // 24 bits (G7…G0, R7…R0, B7…B0) and passes the rest on, so pixel 0 is the one next to DIN
    "WS2812B-1": ws(1, "row", { title: "WS2812B single pixel (breakout)", short: "RGB LED ×1 (WS2812B)", use: "one addressable RGB LED on a small board", scr: [16, 16], pcb: [12, 12], pin1: [3.46, 10.5], va: [5, 5] }),
    "WS2812B-8": ws(8, "row", { title: "WS2812B stick of 8", short: "RGB LEDs ×8, stick (WS2812B)", use: "8 addressable RGB LEDs in a row (NeoPixel Stick)", scr: [96, 14], pcb: [51.1, 10.2], pin1: [2.3, 2.5], pinsLeft: true, va: [48, 6] }),
    "WS2812B-R12": ws(12, "ring", { title: "WS2812B ring of 12", short: "RGB LEDs ×12, ring (WS2812B)", use: "12 addressable RGB LEDs on a 37 mm ring", scr: [56, 56], pcb: [37, 37], pin1: [14.96, 33.5], va: [34, 34] }),
    "WS2812B-R16": ws(16, "ring", { title: "WS2812B ring of 16", short: "RGB LEDs ×16, ring (WS2812B)", use: "16 addressable RGB LEDs on a 44.5 mm ring", scr: [64, 64], pcb: [44.5, 44.5], pin1: [18.71, 41], va: [41, 41] }),
    "WS2812B-R24": ws(24, "ring", { title: "WS2812B ring of 24", short: "RGB LEDs ×24, ring (WS2812B)", use: "24 addressable RGB LEDs on a 66 mm ring", scr: [80, 80], pcb: [66, 66], pin1: [29.46, 62.5], va: [62, 62] }),
    "WS2812B-8x8": ws(64, "grid", { cols: 8, title: "WS2812B matrix 8×8", short: "RGB LEDs 8×8 (WS2812B)", use: "64 addressable RGB LEDs, rows left to right from the top (CJMCU-64)", scr: [80, 80], pcb: [65, 65], pin1: [29.96, 62.5], va: [64, 64] }),
    "WS2812B-30": ws(30, "row", { title: "WS2812B strip of 30 (0.5 m, 60/m)", short: "RGB LED strip ×30 (WS2812B)", use: "30 addressable RGB LEDs on half a metre of 60/m strip", scr: [240, 10], pcb: [500, 10], pin1: [2.5, 2.46], pinsLeft: true, va: [496, 6] })
  };
  const ORDER = ["1601", "0802", "1602", "2002", "2402", "4002", "2004", "ST7920", "KS0108", "GDM12864H", "PCD8544", "SSD1306-64", "SSD1306-32", "SH1106", "MAX7219-8x8", "MAX7219-32x8", "MAX7219-7SEG8", "HT16K33-8x8", "HT16K33-7SEG4", "TM1637-4", "TM1637-4DP", "WS2812B-1", "WS2812B-8", "WS2812B-R12", "WS2812B-R16", "WS2812B-R24", "WS2812B-8x8", "WS2812B-30"];
  Object.keys(MODELS).forEach(k => { const m = MODELS[k]; m.id = k; if (m.kind === "char") { m.w = m.cols * 6 - 1; m.h = m.rows * 9 - 1; } });
  // a character module's pins: the 16-pin header, or the backpack's four
  const pinsOf = (m, opt) => (m.kind === "char" ? (opt && opt.iface === "i2c" ? ["GND", "VCC", "SDA", "SCL"] : PAR) : m.pins);
  // the glass: lit (bg), unlit (dark), and the dots (on)
  const BACKLIGHTS = {
    blue: { name: "blue, white letters (white LED)", bg: "#1d4fd6", dark: "#10204a", on: "#eaf2ff" },
    yg: { name: "yellow-green", bg: "#a9d21a", dark: "#7f8a55", on: "#1c2a05" },
    none: { name: "none (reflective grey)", bg: "#b9bfae", dark: "#b9bfae", on: "#1a1d14" },
    pcd: { name: "white LEDs behind grey glass", bg: "#d4e2dc", dark: "#9ba59e", on: "#142019" }
  };
  // the HT16K33 backpacks' address: 0x70 and A0–A2 bridged
  const HT_ADDR = a => { const v = parseInt(a, 16); return v >= 0x70 && v <= 0x77 ? v : 0x70; };
  const I2C_ADDR = a => (a === "3f" ? 0x3f : a === "20" ? 0x20 : a === "38" ? 0x38 : 0x27);

  // ---------------------------------------------------------------------------
  // HD44780: the character controller
  // ---------------------------------------------------------------------------
  function hd44780(m) {
    const s = { m, ddram: new Uint8Array(128), cgram: new Uint8Array(64), lost: 0, writes: 0 };
    s.reset = () => {
      // the internal reset at power-up: clear, 8 bit, one line, display off, increment
      s.ddram.fill(0x20); s.ac = 0; s.cg = false; s.id = 1; s.S = 0; s.D = 0; s.C = 0; s.B = 0; s.DL = 1; s.N = 0; s.F = 0; s.shift = 0; s.busy = 0; s.nib = null; s.inited = false; s.dirty = true;
    };
    s.reset();
    const two = () => s.N === 1;
    const step = d => {
      if (s.cg) { s.ac = (s.ac + d) & 63; return; }
      let a = s.ac + d;
      if (two()) { if (a === 0x28) a = 0x40; else if (a === 0x68) a = 0x00; else if (a === 0x3f) a = 0x27; else if (a === -1) a = 0x67; }
      else a = (a + 80) % 80;
      s.ac = a & 0x7f;
    };
    const shiftBy = d => { const n = two() ? 40 : 80; s.shift = (s.shift + d + n) % n; };
    function exec(rs, b, t) {
      if (t < s.busy) { s.lost++; return; }
      let dt = 37e-6;
      s.writes++; s.dirty = true;
      if (rs) {
        if (s.cg) s.cgram[s.ac & 63] = b & 0x1f; else s.ddram[s.ac & 0x7f] = b;
        step(s.id ? 1 : -1);
        if (s.S && !s.cg) shiftBy(s.id ? 1 : -1);
        dt += 4e-6;
      } else if (b & 0x80) { s.ac = b & 0x7f; s.cg = false; }
      else if (b & 0x40) { s.ac = b & 0x3f; s.cg = true; }
      else if (b & 0x20) { s.DL = (b >> 4) & 1; s.N = (b >> 3) & 1; s.F = (b >> 2) & 1; s.nib = null; s.inited = true; }
      else if (b & 0x10) { const right = (b >> 2) & 1; if (b & 0x08) shiftBy(right ? -1 : 1); else step(right ? 1 : -1); }
      else if (b & 0x08) { s.D = (b >> 2) & 1; s.C = (b >> 1) & 1; s.B = b & 1; }
      else if (b & 0x04) { s.id = (b >> 1) & 1; s.S = b & 1; }
      else if (b & 0x02) { s.ac = 0; s.cg = false; s.shift = 0; dt = 1.52e-3; }
      else if (b & 0x01) { s.ddram.fill(0x20); s.ac = 0; s.cg = false; s.shift = 0; s.id = 1; dt = 1.52e-3; }
      s.busy = t + dt;
    }
    // what it puts on DB7–DB0 while it is read (R/W and E high): the busy flag and the address counter, or the
    // character at the address. In 4-bit mode the high half first, then the low half
    s.readByte = (rs, t) => (rs ? (s.cg ? s.cgram[s.ac & 63] : s.ddram[s.ac & 0x7f]) : (t < s.busy ? 0x80 : 0) | (s.ac & 0x7f));
    s.rdLow = false;
    s.readOut = (rs, t) => { const b = s.readByte(rs, t); return s.DL ? b : s.rdLow ? (b << 4) & 0xf0 : b & 0xf0; };
    // one bus transfer (E fell): RS, R/W, DB7–DB0 as a byte
    s.bus = (rs, rw, d, t) => {
      if (rw) {
        // a read ends: a character read moves the address on (after its second half in 4-bit mode)
        s.reads = (s.reads || 0) + 1;
        const whole = s.DL || s.rdLow; s.rdLow = s.DL ? false : !s.rdLow;
        if (whole && rs) step(s.id ? 1 : -1);
        return;
      }
      s.rdLow = false;
      if (s.DL) { exec(rs, d, t); return; }
      if (s.nib === null) { s.nib = d >> 4; s.nibRs = rs; return; }
      const b = (s.nib << 4) | (d >> 4); s.nib = null; exec(rs, b, t);
    };
    // the visible cells: each line's addresses
    s.cellAddr = (r, c) => {
      const m = s.m;
      if (m.split) { if (!two()) return c < 8 ? (c + s.shift) % 80 : -1; return (c < 8 ? 0 : 0x40) + ((c % 8) + s.shift) % 40; }
      if (!two()) return r === 0 ? (c + s.shift) % 80 : -1;
      const base = [0x00, 0x40, m.cols, 0x40 + m.cols][r];
      return base + ((c + s.shift) % 40);
    };
    // the dots: cells × 40 bits (5 × 8), the cursor, the "blocks" of a module still in one-line mode
    s.picture = () => {
      const m = s.m, n = m.cols * m.rows, px = new Uint8Array(Math.ceil(n * 40 / 8));
      let cursor = -1;
      const want2 = m.rows >= 2 || m.split;
      // (only before the sketch's function set: a sketch that asks for one line on purpose gets one line of text)
      const blocks = !two() && want2 && !s.inited;
      for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) {
        const k = r * m.cols + c, a = s.cellAddr(r, c);
        if (a < 0) continue;
        if (!s.cg && a === s.ac) cursor = k;
        if (!s.D) continue;
        const code = s.ddram[a];
        for (let y = 0; y < 8; y++) {
          // CGRAM rows have the leftmost dot in bit 4 (as createChar() writes them); the ROM table in bit 0
          const cg = code < 16, row = cg ? s.cgram[(code & 7) * 8 + y] : FONT_A00[code * 8 + y];
          for (let x = 0; x < 5; x++) if (row & (cg ? 0x10 >> x : 1 << x)) { const bit = k * 40 + y * 5 + x; px[bit >> 3] |= 1 << (bit & 7); }
        }
      }
      return { px, cursor: s.D && (s.C || s.B) ? { cell: cursor, under: !!s.C, blink: !!s.B } : null, blocks: blocks ? 0 : -1, on: !!s.D };
    };
    return s;
  }

  // ---------------------------------------------------------------------------
  // ST7920: text RAM (4 lines of 16 half-width characters on the 128×64 module) and graphic RAM
  // ---------------------------------------------------------------------------
  function st7920() {
    const s = { ddram: new Uint8Array(64), gdram: new Uint16Array(64 * 16), lost: 0, writes: 0 };
    s.reset = () => { s.ddram.fill(0x20); s.gdram.fill(0); s.ac = 0; s.hb = 0; s.RE = 0; s.G = 0; s.D = 0; s.C = 0; s.B = 0; s.DL = 1; s.gy = 0; s.gx = 0; s.gstep = 0; s.gw = -1; s.busy = 0; s.nib = null; s.dirty = true; s.cgMode = false; };
    s.reset();
    // (serial: a byte takes 24 clocks to arrive, and the controller keeps up with a stream at the full clock
    // rate, as U8g2 sends it at 1 MHz: only a clear, 1.6 ms, still has to be waited for)
    function exec(rs, b, t, serial) {
      if (t < s.busy) { s.lost++; return; }
      let dt = serial ? 0 : 72e-6;
      s.writes++; s.dirty = true;
      if (rs) {
        if (s.RE && s.gstep === 2) {
          // graphic RAM: a 16-bit word, its high byte first, then the next word to the right
          if (s.gw < 0) s.gw = b; else { s.gdram[(s.gy & 63) * 16 + (s.gx & 15)] = (s.gw << 8) | b; s.gw = -1; s.gx = (s.gx + 1) & 15; }
        } else if (!s.cgMode) { s.ddram[(s.ac * 2 + s.hb) & 63] = b; s.hb ^= 1; if (!s.hb) s.ac = (s.ac + 1) & 31; }
      } else if (!s.RE) {
        if (b & 0x80) { s.ac = b & 0x1f; s.hb = 0; s.cgMode = false; }
        else if (b & 0x40) { s.cgMode = true; }
        else if (b & 0x20) { s.DL = (b >> 4) & 1; s.RE = (b >> 2) & 1; s.nib = null; }
        else if (b & 0x10) { /* cursor or display shift */ }
        else if (b & 0x08) { s.D = (b >> 2) & 1; s.C = (b >> 1) & 1; s.B = b & 1; }
        else if (b & 0x04) { /* entry mode */ }
        else if (b & 0x02) { s.ac = 0; s.hb = 0; }
        else if (b & 0x01) { s.ddram.fill(0x20); s.ac = 0; s.hb = 0; dt = 1.6e-3; }
      } else {
        if (b & 0x80) {
          // the graphic address: the vertical one, then the horizontal one
          if (s.gstep !== 1) { s.gy = b & 0x3f; s.gstep = 1; } else { s.gx = b & 0x0f; s.gstep = 2; s.gw = -1; }
          s.busy = t + dt; return;
        }
        if (b & 0x20) { s.DL = (b >> 4) & 1; s.RE = (b >> 2) & 1; s.G = (b >> 1) & 1; s.nib = null; }
      }
      if (!(s.RE && b & 0x80 && !rs)) { if (!rs) s.gstep = 0; }
      s.busy = t + dt;
    }
    s.bus = (rs, rw, d, t) => {
      if (rw) return;
      if (s.DL) { exec(rs, d, t); return; }
      if (s.nib === null) { s.nib = d >> 4; return; }
      const b = (s.nib << 4) | (d >> 4); s.nib = null; exec(rs, b, t);
    };
    s.byte = (rs, b, t) => exec(rs, b, t, true);
    s.readOut = (rs, t) => (rs ? 0x20 : (t < s.busy ? 0x80 : 0) | (s.ac & 0x7f));
    const LINE = [0, 32, 16, 48];   // byte offsets of the lines (0x80, 0x90, 0x88, 0x98)
    s.pixel = (x, y) => {
      if (!s.D) return 0;
      let v = 0;
      // text: 8 × 16 cells, the GFX font standing in for the chip's own half-width ROM
      const code = s.ddram[LINE[y >> 4] + (x >> 3)], gx = (x & 7) - 1, gy = (y & 15) - 4;
      if (code >= 0x20 && code < 0x80 && gx >= 0 && gx < 5 && gy >= 0 && gy < 8 && (FONT_GFX[code * 5 + gx] >> gy) & 1) v = 1;
      if (s.G) { const w = y < 32 ? s.gdram[y * 16 + (x >> 4)] : s.gdram[(y - 32) * 16 + 8 + (x >> 4)]; v ^= (w >> (15 - (x & 15))) & 1; }
      return v;
    };
    return s;
  }

  // ---------------------------------------------------------------------------
  // KS0108: one 64×64 half
  // ---------------------------------------------------------------------------
  function ks0108() {
    const s = { ram: new Uint8Array(512), lost: 0, writes: 0 };
    s.reset = () => { s.on = 0; s.y = 0; s.page = 0; s.start = 0; s.dirty = true; };
    s.reset(); s.ram.fill(0);
    s.bus = (di, rw, b) => {
      if (rw) return;
      s.writes++; s.dirty = true;
      if (di) { s.ram[s.page * 64 + s.y] = b; s.y = (s.y + 1) & 63; return; }
      if ((b & 0xfe) === 0x3e) s.on = b & 1;
      else if ((b & 0xc0) === 0x40) s.y = b & 63;
      else if ((b & 0xf8) === 0xb8) s.page = b & 7;
      else if ((b & 0xc0) === 0xc0) s.start = b & 63;
    };
    s.pixel = (x, y) => { if (!s.on) return 0; const r = (y + s.start) & 63; return (s.ram[(r >> 3) * 64 + x] >> (r & 7)) & 1; };
    return s;
  }

  // ---------------------------------------------------------------------------
  // PCD8544: 84 × 6 banks of 8 rows
  // ---------------------------------------------------------------------------
  function pcd8544() {
    const s = { ram: new Uint8Array(504), lost: 0, writes: 0, everReset: false };
    s.reset = () => { s.PD = 1; s.V = 0; s.H = 0; s.DE = 0; s.x = 0; s.y = 0; s.vop = 0; s.bias = 0; s.tc = 0; s.dirty = true; };
    s.reset();
    s.byte = (dc, b) => {
      s.writes++; s.dirty = true;
      if (dc) {
        s.ram[s.y * 84 + s.x] = b;
        if (!s.V) { if (++s.x > 83) { s.x = 0; if (++s.y > 5) s.y = 0; } }
        else if (++s.y > 5) { s.y = 0; if (++s.x > 83) s.x = 0; }
        return;
      }
      if ((b & 0xf8) === 0x20) { s.PD = (b >> 2) & 1; s.V = (b >> 1) & 1; s.H = b & 1; return; }
      if (!s.H) {
        if ((b & 0xfa) === 0x08) s.DE = ((b >> 2) & 1) * 2 + (b & 1);
        else if ((b & 0xf8) === 0x40) s.y = Math.min(5, b & 7);
        else if (b & 0x80) s.x = Math.min(83, b & 0x7f);
      } else {
        if (b & 0x80) s.vop = b & 0x7f;
        else if ((b & 0xf8) === 0x10) s.bias = b & 7;
        else if ((b & 0xfc) === 0x04) s.tc = b & 3;
      }
    };
    // DE: 0 blank, 1 all dots on, 2 normal, 3 inverse
    s.pixel = (x, y) => { if (s.PD) return 0; if (s.DE === 0) return 0; if (s.DE === 1) return 1; const v = (s.ram[(y >> 3) * 84 + x] >> (y & 7)) & 1; return s.DE === 3 ? 1 - v : v; };
    s.vlcd = () => (s.PD || !s.vop ? 0 : 3.06 + 0.06 * s.vop);
    return s;
  }

  // ---------------------------------------------------------------------------
  // SSD1306 and SH1106: the OLED controllers (commands with their argument bytes)
  // ---------------------------------------------------------------------------
  const SSD_ARGS = { 0x81: 1, 0x20: 1, 0x21: 2, 0x22: 2, 0xa8: 1, 0xd3: 1, 0xda: 1, 0xd5: 1, 0xd9: 1, 0xdb: 1, 0x8d: 1, 0x26: 6, 0x27: 6, 0x29: 5, 0x2a: 5, 0xa3: 2 };
  const SH_ARGS = { 0x81: 1, 0xa8: 1, 0xd3: 1, 0xda: 1, 0xd5: 1, 0xd9: 1, 0xdb: 1, 0xad: 1 };
  function oled(m) {
    const sh = m.ctl === "sh1106", cols = sh ? 132 : 128;
    const s = { ram: new Uint8Array(cols * 8), lost: 0, writes: 0, sh };
    s.reset = () => {
      s.on = 0; s.contrast = sh ? 0x80 : 0x7f; s.entire = 0; s.inv = 0; s.mode = 2; s.c0 = 0; s.c1 = 127; s.p0 = 0; s.p1 = 7; s.col = 0; s.page = 0;
      s.start = 0; s.remap = 0; s.mux = 63; s.comRev = 0; s.offset = 0; s.comPins = 0x12; s.pump = sh ? 1 : 0; s.scroll = 0; s.cmd = null; s.args = []; s.dirty = true;
    };
    s.reset();
    function command(c, a) {
      if (sh) {
        if (c <= 0x0f) s.col = (s.col & 0xf0) | c;
        else if (c <= 0x1f) s.col = (s.col & 0x0f) | ((c & 0x0f) << 4);
        else if (c >= 0x40 && c <= 0x7f) s.start = c & 63;
        else if (c === 0x81) s.contrast = a[0];
        else if (c === 0xa0 || c === 0xa1) s.remap = c & 1;
        else if (c === 0xa4 || c === 0xa5) s.entire = c & 1;
        else if (c === 0xa6 || c === 0xa7) s.inv = c & 1;
        else if (c === 0xa8) s.mux = a[0] & 63;
        else if (c === 0xad) s.pump = a[0] & 1;
        else if (c === 0xae || c === 0xaf) s.on = c & 1;
        else if (c >= 0xb0 && c <= 0xb7) s.page = c & 7;
        else if (c === 0xc0 || c === 0xc8) s.comRev = c === 0xc8 ? 1 : 0;
        else if (c === 0xd3) s.offset = a[0] & 63;
        else if (c === 0xda) s.comPins = a[0];
        return;
      }
      if (c <= 0x0f) s.col = (s.col & 0xf0) | c;
      else if (c <= 0x1f) s.col = (s.col & 0x0f) | ((c & 0x07) << 4);
      else if (c === 0x20) s.mode = a[0] & 3;
      else if (c === 0x21) { s.c0 = a[0] & 127; s.c1 = a[1] & 127; s.col = s.c0; }
      else if (c === 0x22) { s.p0 = a[0] & 7; s.p1 = a[1] & 7; s.page = s.p0; }
      else if (c === 0x2e) s.scroll = 0;
      else if (c === 0x2f) s.scroll = 1;
      else if (c >= 0x40 && c <= 0x7f) s.start = c & 63;
      else if (c === 0x81) s.contrast = a[0];
      else if (c === 0x8d) s.pump = (a[0] >> 2) & 1;
      else if (c === 0xa0 || c === 0xa1) s.remap = c & 1;
      else if (c === 0xa4 || c === 0xa5) s.entire = c & 1;
      else if (c === 0xa6 || c === 0xa7) s.inv = c & 1;
      else if (c === 0xa8) s.mux = a[0] & 63;
      else if (c === 0xae || c === 0xaf) s.on = c & 1;
      else if (c >= 0xb0 && c <= 0xb7) s.page = c & 7;
      else if (c === 0xc0 || c === 0xc8) s.comRev = c === 0xc8 ? 1 : 0;
      else if (c === 0xd3) s.offset = a[0] & 63;
      else if (c === 0xda) s.comPins = a[0];
    }
    s.cmdByte = b => {
      s.writes++; s.dirty = true;
      if (s.cmd !== null) { s.args.push(b); if (s.args.length >= (sh ? SH_ARGS : SSD_ARGS)[s.cmd]) { command(s.cmd, s.args); s.cmd = null; s.args = []; } return; }
      if ((sh ? SH_ARGS : SSD_ARGS)[b]) { s.cmd = b; s.args = []; return; }
      command(b, []);
    };
    s.dataByte = b => {
      s.writes++; s.dirty = true;
      s.ram[s.page * cols + (s.col % cols)] = b;
      if (sh || s.mode === 2) { if (s.col < cols - 1) s.col++; else if (!sh) s.col = s.c0; return; }
      if (s.mode === 0) { if (++s.col > s.c1) { s.col = s.c0; if (++s.page > s.p1) s.page = s.p0; } return; }
      if (++s.page > s.p1) { s.page = s.p0; if (++s.col > s.c1) s.col = s.c0; }
    };
    // the panel's row y shows which RAM row: the module is wired for the usual set-up (A1, C8 and
    // its own COM pins), so other settings flip, shift or interleave the picture as on the real one
    s.pixel = (x, y) => {
      if (!s.on || !s.pump) return 0;
      if (s.entire) return 1;
      const H = m.h, N = s.mux + 1;
      // the COM line the panel's row y is wired to (for C8 and the module's own COM pins)
      let p = H - 1 - y;
      if (H === 64 && s.comPins !== 0x12) p = p < 32 ? p * 2 : (p - 32) * 2 + 1;
      if (H === 32 && s.comPins === 0x12) p = p * 2;
      const row = s.comRev ? N - 1 - p : p;
      if (row < 0 || row >= N) return 0;
      const r = (row + s.start + s.offset) & 63;
      const c = sh ? (s.remap ? x + 2 : 129 - x) : s.remap ? x : 127 - x;
      const v = (s.ram[(r >> 3) * cols + c] >> (r & 7)) & 1;
      return s.inv ? 1 - v : v;
    };
    return s;
  }

  // ---------------------------------------------------------------------------
  // LED drivers. Segments are kept as a = bit 0 … g = bit 6, dp = bit 7 (the HT16K33 backpack's own order).
  // ---------------------------------------------------------------------------
  // the MAX7219's no-decode byte (DP A B C D E F G from bit 7 down) in that order
  const segOf72 = b => ((b >> 6) & 1) | (((b >> 5) & 1) << 1) | (((b >> 4) & 1) << 2) | (((b >> 3) & 1) << 3) | (((b >> 2) & 1) << 4) | (((b >> 1) & 1) << 5) | ((b & 1) << 6) | (b & 0x80);
  // its code B font (0–9, −, E, H, L, P, blank) as no-decode bytes
  const CODE_B = [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x01, 0x4f, 0x37, 0x0e, 0x67, 0x00];
  // MAX7219 chips in a chain: each one's 16-bit shift register passes its top bit to the next; LOAD (CS) rising makes
  // each take its word: D11–D8 the register (0 no-op, 1–8 digits, 9 decode, A intensity, B scan limit, C shutdown,
  // F display test), D7–D0 the data. Power-up: shut down, no decode, intensity 1/32, one digit scanned, test off
  function max7219(m) {
    const n = m.chips || 1;
    const s = { n, words: new Uint16Array(n), regs: [], writes: 0, bits: 0, odd: 0 };
    s.reset = () => {
      s.regs = []; for (let k = 0; k < n; k++) s.regs.push({ dig: new Uint8Array(8), decode: 0, intensity: 0, limit: 0, on: 0, test: 0 });
      s.words.fill(0); s.bits = 0; s.dirty = true;
    };
    s.reset();
    // a bit on CLK rising, into chip 0 (the one next to DIN)
    s.clock = bit => { for (let k = n - 1; k >= 0; k--) s.words[k] = ((s.words[k] << 1) | (k ? (s.words[k - 1] >> 15) & 1 : bit)) & 0xffff; s.bits++; };
    s.load = () => {
      if (s.bits % 16) s.odd++;
      s.bits = 0;
      for (let k = 0; k < n; k++) {
        const w = s.words[k], a = (w >> 8) & 15, d = w & 255, r = s.regs[k];
        if (a === 0) continue;
        s.writes++; s.dirty = true;
        if (a <= 8) r.dig[a - 1] = d;
        else if (a === 9) r.decode = d;
        else if (a === 10) r.intensity = d & 15;
        else if (a === 11) r.limit = d & 7;
        else if (a === 12) r.on = d & 1;
        else if (a === 15) r.test = d & 1;
      }
    };
    // what digit j of chip k shows (its segment byte, no-decode order), 0 when not scanned or shut down
    s.digit = (k, j) => {
      const r = s.regs[k];
      if (r.test) return 0xff;
      if (!r.on || j > r.limit) return 0;
      const d = r.dig[j];
      return (r.decode >> j) & 1 ? CODE_B[d & 15] | (d & 0x80) : d;
    };
    s.duty = k => (s.regs[k].test ? 31 : 2 * s.regs[k].intensity + 1) / 32;
    // the matrices: chip 0 at the right end, its digit y the row y, bit 7 − x the column x
    s.pixel = (x, y) => { const k = n - 1 - (x >> 3); return (s.digit(k, y) >> (7 - (x & 7))) & 1; };
    // the LEDs' share of the supply: each lit segment takes the segment current for the duty, in 1/N of the scan
    s.ledCurrent = () => {
      let i = 0;
      for (let k = 0; k < n; k++) {
        const r = s.regs[k], N = r.test ? 8 : r.limit + 1;
        let lit = 0; for (let j = 0; j < 8; j++) { let b = s.digit(k, j); while (b) { lit += b & 1; b >>= 1; } }
        i += lit * m.iseg * s.duty(k) / N;
      }
      return i;
    };
    return s;
  }
  // HT16K33: an I²C command byte, then (for a RAM address 0x00–0x0F) data into its 16 bytes of display RAM, the
  // address counting up and wrapping. 0x2X system setup (bit 0 the oscillator), 0x8X display setup (bit 0 on, bits
  // 2–1 blink 2, 1, 0.5 Hz), 0xEX dimming (n + 1)/16. In standby (the oscillator off) it takes only the system setup
  function ht16k33(m) {
    const s = { ram: new Uint8Array(16), writes: 0, lost: 0 };
    s.reset = () => { s.osc = 0; s.on = 0; s.blink = 0; s.dim = 15; s.ptr = null; s.first = true; s.dirty = true; };
    s.reset();
    s.stop = () => { s.first = true; s.ptr = null; };
    s.byte = b => {
      if (!s.first) { if (s.ptr === null) return; if (!s.osc) { s.lost++; return; } s.ram[s.ptr] = b; s.ptr = (s.ptr + 1) & 15; s.writes++; s.dirty = true; return; }
      s.first = false;
      const c = b & 0xf0;
      if (c === 0x20) { s.osc = b & 1; s.dirty = true; return; }
      if (!s.osc) { s.lost++; return; }
      s.writes++; s.dirty = true;
      if (c === 0x00) s.ptr = b & 15;
      else if (c === 0x80) { s.on = b & 1; s.blink = [0, 2, 1, 0.5][(b >> 1) & 3]; }
      else if (c === 0xe0) s.dim = b & 15;
    };
    s.word = i => s.ram[2 * i] | (s.ram[2 * i + 1] << 8);
    s.lit = () => s.osc && s.on;
    // Adafruit's 8×8 backpack: row y on COM y, the column x on ROW (x + 7) mod 8
    s.pixel = (x, y) => (s.lit() ? (s.ram[2 * y] >> ((x + 7) & 7)) & 1 : 0);
    // its 4-digit backpack: the digits on COM 0, 1, 3, 4, the colon COM 2's ROW 1
    s.digit = j => (s.lit() ? s.ram[2 * [0, 1, 3, 4][j]] : 0);
    s.colon = () => (s.lit() ? (s.ram[4] >> 1) & 1 : 0);
    s.ledCurrent = () => {
      if (!s.lit()) return 0;
      let lit = 0; for (let i = 0; i < 8; i++) { let b = s.word(i); while (b) { lit += b & 1; b >>= 1; } }
      return lit * m.irow * (s.dim + 1) / 16 / 9 * (s.blink ? 0.5 : 1);
    };
    return s;
  }

  // TM1637: after a start, the first byte a command: 0x40 data (bit 1 read keys, bit 2 fixed address), 0xC0 | n the
  // display address (0–5; data after a higher one is ignored), then data bytes into the 6 display registers (the
  // address counting up unless fixed); 0x80 display control (bit 3 on, bits 2–0 the pulse width). Power-up: the
  // display off, address 0. The modules: the digits on grids 1–4, the colon on the second digit's point (bit 7)
  const TM_PW = [1, 2, 4, 10, 11, 12, 13, 14];
  function tm1637(m) {
    const s = { ram: new Uint8Array(6), writes: 0, odd: 0, keys: 0 };
    s.reset = () => { s.on = 0; s.pw = 0; s.ptr = 0; s.fixed = 0; s.read = 0; s.first = true; s.dirty = true; };
    s.reset();
    s.start = () => { s.first = true; };
    s.byte = b => {
      if (s.first) {
        s.first = false;
        const c = b & 0xc0;
        if (c === 0x40) { s.fixed = (b >> 2) & 1; s.read = (b >> 1) & 1; if (s.read) s.keys++; }
        else if (c === 0xc0) s.ptr = b & 0x0f;
        else if (c === 0x80) { s.on = (b >> 3) & 1; s.pw = b & 7; s.writes++; s.dirty = true; }
        return;
      }
      if (s.read) return;
      if (s.ptr < 6) { s.ram[s.ptr] = b; s.writes++; s.dirty = true; }
      if (!s.fixed) s.ptr++;
    };
    s.duty = () => TM_PW[s.pw] / 16;
    s.digit = j => (s.on ? s.ram[j] : 0);
    s.ledCurrent = () => {
      if (!s.on) return 0;
      let i = 0; for (let j = 0; j < m.digits; j++) if (s.ram[j]) i += m.igrid;
      return i * s.duty() / 6;
    };
    return s;
  }

  // WS2812B pixels in a chain: the bits of a frame into a shift buffer (pixel k the bits 24k…24k + 23), the colours
  // taken by each pixel that got all its 24 bits when DIN has stayed low for the reset time
  function ws2812(m) {
    const n = m.n, s = { rgb: new Uint8Array(3 * n), buf: new Uint8Array(3 * n), bits: 0, frames: 0, short: 0, extra: 0, most: 0, partial: 0, lowAt: 0, hiAt: -1, noLatch: false };
    s.reset = () => { s.rgb.fill(0); s.buf.fill(0); s.bits = 0; s.hiAt = -1; s.lowAt = 0; s.dirty = true; };
    s.pending = () => s.bits > 0;
    s.latch = () => {
      const full = Math.min(n, Math.floor(s.bits / 24));
      if (s.bits % 24 && s.bits < 24 * n) s.partial++;
      for (let k = 0; k < full; k++) { s.rgb[3 * k] = s.buf[3 * k + 1]; s.rgb[3 * k + 1] = s.buf[3 * k]; s.rgb[3 * k + 2] = s.buf[3 * k + 2]; }
      s.most = Math.max(s.most, Math.ceil(s.bits / 24)); if (s.bits > 24 * n) s.extra++;
      s.bits = 0; s.buf.fill(0); s.frames++; s.dirty = true;
    };
    s.idle = t => { if (s.bits && t - s.lowAt >= m.tres) s.latch(); };
    s.rise = t => { s.idle(t); s.hiAt = t; };
    s.fall = t => {
      if (s.hiAt < 0) return;
      const w = t - s.hiAt; s.hiAt = -1; s.lowAt = t;
      if (w > 0.38e-6 && w < 0.58e-6) s.short++;
      const b = w > m.t1 ? 1 : 0;
      if (s.bits < 24 * n && b) s.buf[s.bits >> 3] |= 0x80 >> (s.bits & 7);
      s.bits++;
    };
    // each colour 16 mA at full PWM
    s.ledCurrent = () => { let a = 0; for (let i = 0; i < 3 * n; i++) a += s.rgb[i]; return a / 255 * m.ich; };
    return s;
  }

  // ---------------------------------------------------------------------------
  // The bus decoders: pin levels in, bytes out
  // ---------------------------------------------------------------------------
  // I²C slave: START, STOP, eight bits on SCL rising, the ACK pulled low from the 8th SCL fall to the 9th
  // (onRead, when the device can be read: the byte it sends, bit by bit, while the master ACKs)
  function i2cSlave(addr, onByte, onRead) {
    const q = { sda: 1, scl: 1, on: false, n: 0, sh: 0, first: true, sel: false, ack: false, ackBit: false, addr, nacks: 0, seen: new Set(), tx: null, low: false };
    q.reset = () => { q.on = false; q.ack = false; q.ackBit = false; q.n = 0; q.sel = false; q.tx = null; q.low = false; };
    q.sample = (scl, sda, t) => {
      if (scl === undefined || sda === undefined) { q.scl = scl; q.sda = sda; return; }
      if (scl && q.scl && sda !== q.sda && !q.low) {
        if (!sda) { q.on = true; q.n = 0; q.sh = 0; q.first = true; q.sel = false; q.ack = false; q.ackBit = false; }
        else { q.on = false; q.ack = false; q.ackBit = false; if (q.sel) onByte(null, t, "stop"); q.sel = false; }
        q.tx = null;
      } else if (q.on && q.tx) {
        // sending: a bit on each fall of the clock, then the line let go for the master's ACK
        const x = q.tx;
        if (scl && !q.scl) { if (x.i < 0) x.more = !sda; }
        else if (!scl && q.scl) {
          if (x.i > 0) { x.i--; q.low = !((x.b >> x.i) & 1); }
          else if (x.i === 0) { x.i = -1; q.low = false; }
          else if (x.more) { x.b = onRead(t) & 255; x.i = 7; q.low = !(x.b & 128); }
          else q.tx = null;
        }
      } else if (q.on && scl && !q.scl) {
        if (q.n < 8) { q.sh = (q.sh << 1) | (sda ? 1 : 0); q.n++; }
      } else if (q.on && !scl && q.scl) {
        if (q.ackBit) { q.ack = false; q.ackBit = false; q.n = 0; q.sh = 0; if (q.rd && onRead) { q.rd = false; q.tx = { b: onRead(t) & 255, i: 7, more: false }; q.low = !(q.tx.b & 128); } }
        else if (q.n === 8) {
          const b = q.sh & 255;
          if (q.first) { q.first = false; const a = b >> 1; q.seen.add(a); q.sel = a === q.addr && !(b & 1); q.rd = !!(b & 1) && a === q.addr; if (q.sel || q.rd) q.ack = true; else q.nacks++; }
          else if (q.sel) { q.ack = true; onByte(b, t, "data"); }
          q.ackBit = true;
        }
      }
      q.scl = scl; q.sda = sda;
    };
    return q;
  }

  // ---------------------------------------------------------------------------
  // A display module: its controller(s), the front end of its pins, its picture
  // ---------------------------------------------------------------------------
  // the level an unwired pin reads (the module's own pull-ups: PSB and RST high, R/W low on the board)
  const DEF = { PSB: 1, RST: 1, RW: 0 };
  // a backlight LED's share of its full brightness, from the voltage across it (the same diode and
  // series resistor as the netlist has: lcdBacklight)
  // raw: the LED's current in amps instead of its brightness 0…1
  function backlight(spec, v, raw) {
    if (!spec || !(v > 0)) return 0;
    const nvt = (spec.vf > 3.5 ? 4 : 2) * 0.025852, inom = spec.i, r = spec.r || 0.5;
    let i = Math.max(1e-9, (v - spec.vf) / Math.max(r, 1) > 0 ? (v - spec.vf) / Math.max(r, 1) : 1e-6);
    for (let k = 0; k < 40; k++) { const vd = spec.vf + nvt * Math.log(i / inom), f = vd + i * r - v, df = nvt / i + r; const ni = i - f / df; i = ni > 0 ? ni : i / 10; if (Math.abs(f) < 1e-6) break; }
    return raw ? i : Math.max(0, Math.min(1, i / inom));
  }
  // the backlight of a model with its options: { vf, r, i }
  function blSpec(m, opt) {
    if (m.oled) return null;
    if (m.kind === "char") { const b = opt && opt.backlight; if (b === "none") return null; return b === "yg" ? { vf: 4.2, r: 0, i: m.blYg } : { vf: 3.2, r: 100, i: 0.018 }; }
    return m.bl ? { vf: m.bl.vf, r: m.bl.r, i: m.bl.i || (5 - m.bl.vf) / m.bl.r } : null;
  }
  function make(e) {
    const m = MODELS[e.model] || MODELS["1602"], opt = e.opt || {}, keys = e.keys || [];
    const d = { id: e.id, e, m, opt, keys, pulls: new Set(), lastPulls: "", warnings: [], frames: [], power: false, prev: {}, kick: false, gSupply: 0, blOn: 1, lastT: -1, fast: 0 };
    const i2c = m.kind === "char" ? opt.iface === "i2c" : m.ctl === "ssd1306" || m.ctl === "sh1106" || m.ctl === "ht16k33";
    let hd = null, st = null, ks = null, pc = null, ol = null, mx = null, ht = null, tm = null, pix = null, bus = null, port = 0xff;
    const warn = w => { if (!d.warnings.includes(w)) d.warnings.push(w); };
    function build() {
      if (m.kind === "char") hd = hd44780(m);
      else if (m.ctl === "st7920") st = st7920();
      else if (m.ctl === "ks0108") ks = [ks0108(), ks0108()];
      else if (m.ctl === "pcd8544") pc = pcd8544();
      else if (m.ctl === "max7219") mx = max7219(m);
      else if (m.ctl === "ht16k33") ht = ht16k33(m);
      else if (m.ctl === "tm1637") tm = tm1637(m);
      else if (m.ctl === "ws2812") pix = ws2812(m);
      else ol = oled(m);
      if (i2c) {
        const a = m.kind === "char" ? I2C_ADDR(opt.addr) : ht ? HT_ADDR(opt.addr) : (opt.addr === "3d" ? 0x3d : m.addr);
        bus = i2cSlave(a, (b, t, what) => {
          if (ht) { if (what !== "data") ht.stop(); else ht.byte(b); return; }
          if (what !== "data") { if (ol) ol.ctl = null; return; }
          if (hd) {
            // the PCF8574's port: P0 RS, P1 R/W, P2 E, P3 backlight, P4–P7 DB4–DB7 (DB0–DB3 left open: the pull-ups read 1)
            const was = port; port = b;
            d.blOn = (b >> 3) & 1;
            if ((was & 4) && !(b & 4)) hd.bus(was & 1, (was >> 1) & 1, (was & 0xf0) | 0x0f, t);
            return;
          }
          // the OLED's control byte (Co, D/C#), then its commands or data
          if (ol.ctl === null || ol.ctl === undefined) { ol.ctl = b; ol.co = (b >> 7) & 1; return; }
          if ((ol.ctl >> 6) & 1) ol.dataByte(b); else ol.cmdByte(b);
          if (ol.co) ol.ctl = null;
          // a read of the PCF8574 gives its pins: a 0 written drives low; a 1 lets the pin go, and it reads high but
          // for P3, held low by the base of the backlight's transistor, and for the data pins while the LCD drives
          // them (R/W and E high: the busy flag and address, or the character, taken here as 0 and a space)
        }, hd ? () => { const lcd = (port & 6) === 6 ? ((port & 1) ? 0x20 : 0x00) : 0xf0; return port & (0x07 | lcd); } : null);
      }
    }
    build();
    d.reset = () => {
      if (hd) hd.reset(); if (st) st.reset(); if (ks) ks.forEach(k => k.reset()); if (pc) pc.reset(); if (ol) { ol.reset(); ol.ram.fill(0); ol.ctl = null; }
      if (mx) mx.reset(); if (ht) { ht.reset(); ht.ram.fill(0); } if (tm) { tm.reset(); tm.ram.fill(0); } if (pix) pix.reset();
      d.tw = { on: false, n: 0, sh: 0, ack: false };
      if (bus) bus.reset(); port = 0xff; d.blOn = 1; d.prev = {}; d.pulls.clear(); d.spi = { n: 0, sh: 0 }; d.ser = { n: 0, sh: 0, rs: 0, hi: -1 };
      if (pc) pc.everReset = false;
      d.lastClk = undefined;
      d.dirtyAt = 0;
    };
    d.reset();
    const vth = vdd => {
      if (m.kind === "char" && !i2c) return vdd >= 4.5 ? [0.6, 2.2] : [0.55, 0.7 * vdd];
      if (m.vthAbs) return m.vthAbs;
      if (m.vthOf) return m.vthOf(vdd);
      const lv = m.logic && vdd > m.logic ? m.logic : vdd;
      return [(m.vil || 0.3) * lv, (m.vih || 0.7) * lv];
    };
    d.thresholds = vth;
    // a parallel controller being read (R/W and E high) drives its data pins: a 0 pulls the pin to ground, a 1 to
    // the supply (d.drives). byte < 0: not read, the pins let go. until: when what it shows changes by time alone
    // (the busy flag ending), so that the circuit is solved again then (d.wake)
    d.drives = new Set(); d.wakeAt = Infinity;
    function drive(byte, mask, until) {
      let sig = "";
      if (byte >= 0) for (let k = 0; k < 8; k++) if ((mask >> k) & 1 && keys.includes("D" + k)) sig += ((byte >> k) & 1 ? "+" : "-") + k;
      d.wakeAt = byte >= 0 && byte & 0x80 ? until : Infinity;
      if (sig === d.lastPulls) return;
      d.lastPulls = sig; d.pulls.clear(); d.drives.clear();
      for (let i = 0; i < sig.length; i += 2) (sig[i] === "+" ? d.drives : d.pulls).add("D" + sig[i + 1]);
      d.kick = true;
    }
    d.wake = () => d.wakeAt;
    // the pins' levels (1, 0, or undefined when not wired / between the thresholds: the last level kept)
    d.sample = (lv, t, vdd) => {
      const on = vdd >= m.vmin * 0.8;
      d.vddNow = vdd;
      if (on !== d.power) { d.power = on; d.reset(); d.dirty = true; if (!on) return; }
      if (!on) return;
      if (vdd > m.vabs) warn(`its supply is ${vdd.toFixed(1)} V, over the ${m.vabs} V absolute maximum`);
      else if (vdd > m.vmax + 0.1) warn(`its supply is ${vdd.toFixed(1)} V, above its ${m.vmin}–${m.vmax} V rating`);
      const P = d.prev, g = k => (lv[k] !== undefined ? lv[k] : P[k] !== undefined ? P[k] : DEF[k]);
      const fall = k => P[k] === 1 && g(k) === 0, rise = k => P[k] === 0 && g(k) === 1;
      if (bus) {
        bus.sample(g("SCL"), g("SDA"), t);
        const pull = bus.ack || bus.low ? "SDA" : "";
        if (pull !== d.lastPulls) { d.lastPulls = pull; d.pulls.clear(); if (pull) d.pulls.add(pull); d.kick = true; }
      } else if (hd) {
        if (fall("E")) hd.bus(g("RS") ? 1 : 0, g("RW") ? 1 : 0, byteOf(g), t);
        drive(g("RW") === 1 && g("E") === 1 ? hd.readOut(g("RS") ? 1 : 0, t) : -1, hd.DL ? 0xff : 0xf0, t < hd.busy ? hd.busy : Infinity);
      } else if (st) {
        drive(g("PSB") !== 0 && g("RST") !== 0 && g("RW") === 1 && g("E") === 1 ? st.readOut(g("RS") ? 1 : 0, t) : -1, st.DL ? 0xff : 0xf0, t < st.busy ? st.busy : Infinity);
        if (g("RST") === 0) st.reset();
        else if (g("PSB") === 0) {
          // serial: CS (on RS) high, SID (on R/W) read on SCLK (on E) rising
          const S = d.ser;
          if (!g("RS")) { S.n = 0; S.sh = 0; }
          else if (rise("E")) {
            S.sh = ((S.sh << 1) | (g("RW") ? 1 : 0)) & 255; S.n++;
            if (S.n === 8) {
              S.n = 0;
              if ((S.sh & 0xf8) === 0xf8) { S.rs = (S.sh >> 1) & 1; S.rw = (S.sh >> 2) & 1; S.hi = -1; S.sync = true; }
              else if (S.sync) { if (S.hi < 0) S.hi = S.sh >> 4; else { if (!S.rw) st.byte(S.rs, (S.hi << 4) | (S.sh >> 4), t); S.hi = -1; } }
            }
          }
        } else if (fall("E")) st.bus(g("RS") ? 1 : 0, g("RW") ? 1 : 0, byteOf(g), t);
      } else if (ks) {
        if (g("RST") === 0) ks.forEach(k => k.reset());
        else if (fall("E")) {
          const sel = k => (m.csHigh ? g(k) === 1 : g(k) === 0), b = byteOf(g), di = g("DI") ? 1 : 0, rw = g("RW") ? 1 : 0;
          if (sel("CS1")) ks[0].bus(di, rw, b);
          if (sel("CS2")) ks[1].bus(di, rw, b);
        }
      } else if (mx) {
        // DIN is read as CLK rises whatever CS is (the MAX7219's; the MAX7221 needs CS low), CS rising loads
        if (rise("CLK")) {
          mx.clock(g("DIN") ? 1 : 0);
          if (d.lastClk !== undefined && t - d.lastClk < 1 / m.maxClk) warn(`its serial clock runs faster than its ${m.maxClk / 1e6} MHz maximum`);
          d.lastClk = t;
        }
        if (rise("CS")) mx.load();
      } else if (pix) {
        // DIN: each high pulse a bit by its width, a long low the latch
        const v = g("DIN"); pix.tNow = t;
        if (rise("DIN")) pix.rise(t);
        else if (fall("DIN")) pix.fall(t);
        else if (v === 0) pix.idle(t);
        d.wakeAt = pix.pending() ? pix.lowAt + m.tres : Infinity;
      } else if (tm) {
        // start: DIO falls with CLK high; stop: DIO rises with CLK high; a bit as CLK rises (LSB first); after the
        // 8th bit's falling clock the chip pulls DIO low (its ACK) until the 9th clock falls
        // (the clock rises once more before a stop: one bit there is not a byte cut short)
        const S = d.tw, c = g("CLK"), io = g("DIO");
        if (c === 1 && P.CLK === 1 && P.DIO !== undefined && io !== P.DIO && !S.ack) {
          if (io === 0) { S.on = true; S.n = 0; S.sh = 0; tm.start(); }
          else { if (S.on && S.n > 1) tm.odd++; S.on = false; }
        } else if (S.on && rise("CLK")) {
          if (!S.ack && S.n < 8) { S.sh |= (io ? 1 : 0) << S.n; S.n++; }
          if (d.lastClk !== undefined && t - d.lastClk < 1 / m.maxClk) warn(`its clock runs faster than its ${m.maxClk / 1e3} kHz maximum`);
          d.lastClk = t;
        } else if (S.on && fall("CLK")) {
          if (S.ack) S.ack = false;
          else if (S.n === 8) { tm.byte(S.sh); S.n = 0; S.sh = 0; S.ack = true; }
        }
        const pull = S.ack ? "DIO" : "";
        if (pull !== d.lastPulls) { d.lastPulls = pull; d.pulls.clear(); if (pull) d.pulls.add(pull); d.kick = true; }
      } else if (pc) {
        if (g("RST") === 0) { pc.reset(); pc.everReset = true; d.spi = { n: 0, sh: 0 }; }
        else if (g("CE") === 1) d.spi = { n: 0, sh: 0 };
        else if (g("CE") === 0 && rise("CLK")) {
          const S = d.spi; S.sh = ((S.sh << 1) | (g("DIN") ? 1 : 0)) & 255;
          if (++S.n === 8) { S.n = 0; if (pc.everReset) pc.byte(g("DC") ? 1 : 0, S.sh); else d.noReset = true; }
          if (d.lastClk !== undefined && t - d.lastClk < 0.5 / m.maxClk) warn(`its SPI clock runs faster than its ${m.maxClk / 1e6} MHz maximum`);
          d.lastClk = t;
        }
      }
      keys.forEach(k => { if (lv[k] !== undefined) P[k] = lv[k]; });
    };
    const byteOf = g => { let b = 0; for (let i = 0; i < 8; i++) { const v = g("D" + i); if (v === 1 || (v === undefined && m.kind === "char")) b |= 1 << i; } return b; };
    d.dirtyNow = () => (hd && hd.dirty) || (st && st.dirty) || (ks && (ks[0].dirty || ks[1].dirty)) || (pc && pc.dirty) || (ol && ol.dirty) || (mx && mx.dirty) || (ht && ht.dirty) || (tm && tm.dirty) || (pix && pix.dirty);
    const clean = () => { [hd, st, pc, ol, mx, ht, tm, pix].forEach(x => { if (x) x.dirty = false; }); if (ks) ks.forEach(x => { x.dirty = false; }); };
    // the controller's dots now (analogue extras: backlight, contrast, filled in by the caller)
    d.picture = () => {
      const out = { model: m.id, w: m.w, h: m.h, power: d.power };
      if (m.kind === "char") {
        Object.assign(out, { cols: m.cols, rows: m.rows }, d.power ? hd.picture() : { px: new Uint8Array(Math.ceil(m.cols * m.rows * 5)), cursor: null, blocks: -1, on: false });
        out.blOn = i2c ? d.blOn : 1;
        return out;
      }
      if (m.kind === "rgb") { out.rgb = d.power ? pix.rgb.slice() : new Uint8Array(3 * m.n); return out; }
      if (m.kind === "led") {
        // an LED module: the dots (a matrix) or each digit's segments (a = bit 0 … g, dp = bit 7), left to right
        const L = mx || ht || tm;
        if (m.digits) {
          out.segs = new Uint8Array(m.digits);
          if (d.power) for (let i = 0; i < m.digits; i++) out.segs[i] = mx ? segOf72(mx.digit(0, m.digits - 1 - i)) : tm ? tm.digit(i) : ht.digit(i);
          if (m.colon) out.colon = d.power && ht ? ht.colon() : d.power && tm ? (out.segs[1] >> 7) & 1 : 0;
          // the TM1637 colon module wires no points: bit 7 of the second digit is the colon
          if (tm && m.nodp) for (let i = 0; i < m.digits; i++) out.segs[i] &= 0x7f;
        } else {
          out.px = new Uint8Array(Math.ceil(m.w * m.h / 8));
          if (d.power) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (L.pixel(x, y)) { const k = y * m.w + x; out.px[k >> 3] |= 1 << (k & 7); }
        }
        // how bright a lit LED looks (its duty), and the whole display's blinking
        out.bright = !d.power ? 0 : tm ? tm.duty() : mx ? (mx.regs.some(r => r.test) ? 31 / 32 : (2 * mx.regs[0].intensity + 1) / 32) : (ht.dim + 1) / 16;
        if (mx && mx.n > 1) out.duty = mx.regs.map((r, k) => mx.duty(k)).reverse();
        out.blink = ht && d.power ? ht.blink : 0;
        return out;
      }
      const px = new Uint8Array(Math.ceil(m.w * m.h / 8));
      if (d.power) {
        const get = st ? st.pixel : ks ? (x, y) => ks[x >> 6].pixel(x & 63, y) : pc ? pc.pixel : ol.pixel;
        for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (get(x, y)) { const k = y * m.w + x; px[k >> 3] |= 1 << (k & 7); }
      }
      out.px = px;
      if (pc) out.vlcd = d.power ? pc.vlcd() : 0;
      if (ol) { out.bright = ol.on && ol.pump ? 0.35 + 0.65 * ol.contrast / 255 : 0; out.lit = 0; for (let i = 0; i < px.length; i++) { let v = px[i]; while (v) { out.lit += v & 1; v >>= 1; } } }
      return out;
    };
    // what the analogue side adds to the picture: the backlight and the liquid crystal's voltage.
    // V(key): a pin's voltage over the module's ground (undefined: not wired), V("_vdd") its supply
    d.extras = V => {
      const vdd = V("_vdd") || 0, out = {}, sp = blSpec(m, opt), led = (a, k) => { const va = V(a), vk = k === "_gnd" ? 0 : V(k); if (va === undefined || vk === undefined) return 0;
        const i = backlight(sp, va - vk, true);
        if (sp && i > 1.5 * sp.i) warn(`its backlight LED takes ${Math.round(i * 1000)} mA, over its ${Math.round(sp.i * 1000)} mA: give it a series resistor of about ${Math.max(1, Math.round((5 - sp.vf - sp.i * (sp.r || 0)) / sp.i * 10) / 10)} Ω from 5 V`);
        return backlight(sp, va - vk); };
      if (m.kind === "char") {
        if (i2c) { out.vlcd = 4.7 * vdd / 5; out.bl = sp && d.blOn ? Math.min(1, Math.max(0, (vdd - sp.vf) / (5 - sp.vf))) : 0; }
        else { const v0 = V("V0"); out.vlcd = v0 === undefined ? 0 : vdd - v0; out.bl = led("A", "K"); }
      } else if (m.ctl === "st7920") { const v0 = V("V0"); out.vlcd = v0 === undefined ? m.v0Own * Math.min(1, vdd / 5) : v0; out.bl = led("BLA", "BLK"); }
      else if (m.ctl === "ks0108") { const v0 = V("V0"); out.vlcd = v0 === undefined ? 0 : vdd - v0; out.bl = led("A", "K"); }
      else if (m.ctl === "pcd8544") out.bl = led("BL", "_gnd");
      return out;
    };
    // the supply current: the controller (and an OLED's panel by its lit dots)
    d.current = () => {
      if (!d.power) return 0;
      if (mx) return (mx.regs.every(r => !r.on && !r.test) ? m.ishut : m.idd) + mx.ledCurrent();
      if (ht) return (ht.osc ? m.idd : m.ishut) + ht.ledCurrent();
      if (tm) return m.idd + tm.ledCurrent();
      if (pix) return m.n * m.iq + pix.ledCurrent();
      if (ol) {
        if (!ol.on || !ol.pump) return m.idd;
        // the lit share, counted again only after the controller was written to
        if (d.litAt !== ol.writes) { d.litAt = ol.writes; d.lit = d.picture().lit; }
        const f = d.lit / (m.w * m.h), area = m.w * m.h / 8192;
        return m.idd + area * (11.5e-3 + 11.6e-3 * f);
      }
      // an I²C backpack lights the backlight from VCC through its own transistor (P3)
      if (m.kind === "char" && i2c && d.blOn) { const sp = blSpec(m, opt), vdd = d.vddNow || 5; if (sp) return m.idd + (sp.r ? Math.max(0, (vdd - sp.vf) / sp.r) : sp.i * Math.max(0, Math.min(1.2, (vdd - sp.vf) / (5 - sp.vf)))); }
      return m.idd;
    };
    // a frame for the record when the picture changed (at most one each 5 ms, 400 at most kept)
    d.note = (t, extra) => {
      if (!d.dirtyNow() && d.frames.length && d.frames[d.frames.length - 1].power === d.power) return;
      const last = d.frames[d.frames.length - 1];
      if (last && t - last.t < 5e-3) { d.pend = true; return; }
      clean(); d.pend = false;
      const p = Object.assign(d.picture(), extra ? extra() : {}, { t });
      d.frames.push(p);
      if (d.frames.length > 400) d.frames = d.frames.filter((f, i) => i % 2 === 0 || i === d.frames.length - 1);
    };
    // answered: the addresses other modules on the circuit answer at (their traffic is not a wrong address)
    d.report = (extra, answered) => {
      if (pix && pix.pending()) { if ((pix.tNow || 0) - pix.lowAt >= m.tres) pix.latch(); else pix.noLatch = true; }
      const fin = Object.assign(d.picture(), extra ? extra() : {});
      if (hd && hd.lost) d.warnings.push(`${hd.lost} write${hd.lost > 1 ? "s" : ""} came while the controller was still busy and ${hd.lost > 1 ? "were" : "was"} lost (wait 37 µs after each, 1.52 ms after clear and home)`);
      if (st && st.lost) d.warnings.push(`${st.lost} write${st.lost > 1 ? "s" : ""} came while the ST7920 was still busy (72 µs each, 1.6 ms after clear) and ${st.lost > 1 ? "were" : "was"} lost`);
      if (pc && d.noReset) d.warnings.push("bytes came before RES was ever pulsed low: the PCD8544 needs a reset after power-up, and ignores them");
      if (bus && bus.nacks && !(hd ? hd.writes : ht ? ht.writes : ol.writes)) {
        const seen = [...bus.seen].filter(a => a !== bus.addr && !(answered && answered.has(a))).map(a => "0x" + a.toString(16).toUpperCase());
        if (seen.length) d.warnings.push(`the sketch talks to ${seen.join(", ")}, but this module answers at 0x${bus.addr.toString(16).toUpperCase()}`);
      }
      if (mx && mx.writes && mx.regs.every(r => !r.on && !r.test)) d.warnings.push(`${mx.n > 1 ? "its MAX7219s are" : "the MAX7219 is"} still shut down, as after power-up: write 1 to register 0x0C (LedControl: lc.shutdown(0, false))`);
      if (mx && mx.regs.some((r, k) => r.on && r.limit < 7 && [...r.dig].some((v, j) => j > r.limit && v))) d.warnings.push("its scan limit (register 0x0B) leaves out digits that hold data: they stay dark (power-up scans digit 0 only; LedControl sets 7)");
      if (mx && mx.odd) d.warnings.push(`CS rose ${mx.odd} time${mx.odd > 1 ? "s" : ""} after a count of clocks that is not a multiple of 16: each chip took a word out of step`);
      if (ht && ht.lost) d.warnings.push(`${ht.lost} byte${ht.lost > 1 ? "s" : ""} came while the HT16K33 was in standby (its oscillator off, as after power-up) and ${ht.lost > 1 ? "were" : "was"} ignored: send 0x21 first (begin() does)`);
      if (pix && pix.short) d.warnings.push(`${pix.short} high pulse${pix.short > 1 ? "s" : ""} on DIN between 0.38 and 0.58 µs: neither a 0 (0.22–0.38 µs) nor a 1 (0.58–1 µs), read as ${pix.short > 1 ? "whatever they are nearer" : "the nearer one"}`);
      if (pix && pix.extra) d.warnings.push(`the sketch sends ${pix.most} pixels, but this ${m.title} has ${m.n}: the rest go out of DOUT to nothing`);
      if (pix && pix.partial) d.warnings.push("a frame ended in the middle of a pixel's 24 bits: that pixel kept its old colour");
      if (pix && pix.noLatch) d.warnings.push("the run ended before DIN had been low for 280 µs after the last frame: the pixels never took it");
      if (tm && tm.writes && !tm.on) d.warnings.push("its display is off: send 0x88–0x8F (display control, on, with the brightness; TM1637Display: setBrightness(7, true) before the next write)");
      if (tm && tm.odd) d.warnings.push(`a stop came ${tm.odd} time${tm.odd > 1 ? "s" : ""} in the middle of a byte: that byte was lost`);
      if (tm && tm.keys) d.warnings.push("the sketch reads the TM1637's keys (command 0x42): no keys are wired on this module, so it reads 0xFF");
      if (ht && ht.writes && ht.osc && !ht.on) d.warnings.push("its display is off: send 0x81 to turn it on (blinkRate(0) or setDisplayState(true))");
      if (ol && ol.writes && !ol.pump) d.warnings.push(m.ctl === "sh1106" ? "its DC-DC converter is off (AD 8A): the panel stays dark" : "its charge pump is off (send 8D 14, or begin(SSD1306_SWITCHCAPVCC)): the panel stays dark");
      return { final: fin, frames: d.frames, warnings: d.warnings, writes: hd ? hd.writes : st ? st.writes : ks ? ks[0].writes + ks[1].writes : pc ? pc.writes : mx ? mx.writes : ht ? ht.writes : tm ? tm.writes : pix ? pix.frames : ol.writes };
    };
    d.i2cAddr = () => (bus ? bus.addr : null);
    return d;
  }

  // ---------------------------------------------------------------------------
  // Drawing a picture into a rectangle (the schematic symbol): the glass, the dots, the backlight
  // ---------------------------------------------------------------------------
  const smooth = (v, a, b) => { const u = Math.max(0, Math.min(1, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  // how dark a lit dot and an unlit dot look at the liquid crystal's voltage (an LCD), 0…1
  function contrast(m, vlcd) {
    const [a, b, c, dd] = m.vlcd || [3.3, 4.5, 4.9, 5.4];
    return { on: smooth(vlcd, a, b), off: smooth(vlcd, c, dd) };
  }
  function draw(ctx, snap, x0, y0, W, H, o) {
    o = o || {};
    const m = MODELS[snap && snap.model] || MODELS[o.model] || MODELS["1602"];
    const time = o.time || 0;
    const blk = BACKLIGHTS[o.backlight] || BACKLIGHTS.blue;
    if (m.kind === "led") { drawLed(ctx, m, snap, x0, y0, W, H, time); return; }
    if (m.kind === "rgb") { drawRgb(ctx, m, snap, x0, y0, W, H); return; }
    if (m.oled) {
      ctx.fillStyle = "#05070a"; ctx.fillRect(x0, y0, W, H);
      if (!snap || !snap.power) return;
      const sx = W / m.w, sy = H / m.h, br = snap.bright || 0;
      if (br <= 0) return;
      ctx.fillStyle = m.ctl === "sh1106" ? `rgba(225,240,255,${br})` : `rgba(120,215,255,${br})`;
      paintBits(ctx, snap.px, m.w, m.h, x0, y0, sx, sy);
      return;
    }
    // an LCD: the backlight (or the grey glass), the dots as dark (or, on a blue one, bright) squares
    const bl = snap ? Math.max(0, Math.min(1, snap.bl === undefined ? 1 : snap.bl)) : 0;
    const lit = o.backlight === "none" ? 0 : bl;
    const base = mix(blk.dark, blk.bg, lit);
    ctx.fillStyle = base; ctx.fillRect(x0, y0, W, H);
    if (!snap || !snap.power) return;
    const con = contrast(m, snap.vlcd || 0);
    const dot = o.backlight === "blue" ? mix(base, blk.on, (0.35 + 0.65 * lit) * con.on) : mix(base, blk.on, con.on);
    const ghost = mix(base, o.backlight === "blue" ? blk.on : blk.on, con.off * 0.8);
    if (m.kind === "char") {
      const pw = W / (m.cols * 6 - 1 + 2), ph = H / (m.rows * 9 - 1 + 2);
      const cell = (k, r, c, fill) => {
        const cx = x0 + pw * (1 + c * 6), cy = y0 + ph * (1 + r * 9);
        for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) {
          const bit = k * 40 + y * 5 + x, on = fill === 1 || (fill !== 0 && (snap.px[bit >> 3] >> (bit & 7)) & 1);
          ctx.fillStyle = on ? dot : ghost; ctx.fillRect(cx + x * pw, cy + y * ph, pw * 0.86, ph * 0.86);
        }
      };
      // the dots of each cell; con.off shows the unlit ones (too much contrast), a module left in one-line
      // mode shows its first line as blocks; the cursor underlines, the blink fills the cell every 0.4 s
      for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) {
        const k = r * m.cols + c;
        const blockLine = snap.blocks === 0 && (m.split ? true : r === 0);
        if (blockLine) { ctx.fillStyle = mix(base, blk.on, smooth(snap.vlcd || 0, 3.4, 4.6)); for (let y = 0; y < 8; y++) for (let x = 0; x < 5; x++) ctx.fillRect(x0 + pw * (1 + c * 6 + x), y0 + ph * (1 + r * 9 + y), pw * 0.86, ph * 0.86); continue; }
        const cur = snap.cursor && snap.cursor.cell === k;
        cell(k, r, c, cur && snap.cursor.blink && Math.floor(time / 0.4096) % 2 === 0 ? 1 : -1);
        if (cur && snap.cursor.under) { ctx.fillStyle = dot; ctx.fillRect(x0 + pw * (1 + c * 6), y0 + ph * (1 + r * 9 + 7), pw * 4.86, ph * 0.86); }
      }
      return;
    }
    const sx = W / m.w, sy = H / m.h;
    if (con.off > 0.02) { ctx.fillStyle = ghost; ctx.fillRect(x0, y0, W, H); }
    ctx.fillStyle = dot;
    paintBits(ctx, snap.px, m.w, m.h, x0, y0, sx, sy);
  }
  // an LED module: black face, the LEDs dark red when off and lit by their duty; a matrix as round dots, digits as
  // slanted segments with their decimal points (and the backpack's colon)
  const LED_OFF = "#2b0d0b";
  const ledOn = f => mix("#5a120c", "#ff3b24", 0.25 + 0.75 * Math.max(0, Math.min(1, f)));
  function drawLed(ctx, m, snap, x0, y0, W, H, time) {
    ctx.fillStyle = "#0c0c0d"; ctx.fillRect(x0, y0, W, H);
    const live = snap && snap.power && !(snap.blink && Math.floor(time * snap.blink * 2) % 2 === 1);
    const bright = snap ? snap.bright || 0 : 0;
    if (!m.digits) {
      const sx = W / m.w, sy = H / m.h, r = Math.min(sx, sy) * 0.36;
      for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
        const k = y * m.w + x, on = live && snap.px && (snap.px[k >> 3] >> (k & 7)) & 1;
        ctx.fillStyle = on ? ledOn(snap.duty ? snap.duty[x >> 3] : bright) : LED_OFF;
        ctx.beginPath(); ctx.arc(x0 + (x + 0.5) * sx, y0 + (y + 0.5) * sy, r, 0, 2 * Math.PI); ctx.fill();
      }
      return;
    }
    // the digits: each in a cell of width cw, the segments a 7-segment's, slanted 8 %
    const n = m.digits, gap = m.colon ? 0.6 : 0, cw = W / (n + gap), ht = H * 0.8, wd = Math.min(cw * 0.62, ht * 0.55), th = Math.max(1, wd * 0.16), on = ledOn(bright);
    const ty = y0 + (H - ht) / 2, sl = 0.08;
    const seg = (x, y, w, h) => { ctx.beginPath(); ctx.moveTo(x + sl * (ht - (y - ty)), y); ctx.lineTo(x + w + sl * (ht - (y - ty)), y); ctx.lineTo(x + w + sl * (ht - (y + h - ty)), y + h); ctx.lineTo(x + sl * (ht - (y + h - ty)), y + h); ctx.closePath(); ctx.fill(); };
    for (let i = 0; i < n; i++) {
      const cx = x0 + (i + (m.colon && i >= n / 2 ? gap : 0)) * cw + (cw - wd) / 2, b = live && snap.segs ? snap.segs[i] : 0, hh = (ht - 3 * th) / 2;
      const S = [[cx + th * 0.6, ty, wd - th * 1.2, th], [cx + wd - th, ty + th * 0.6, th, hh + th * 0.4], [cx + wd - th, ty + th * 1.5 + hh, th, hh + th * 0.4],
        [cx + th * 0.6, ty + ht - th, wd - th * 1.2, th], [cx, ty + th * 1.5 + hh, th, hh + th * 0.4], [cx, ty + th * 0.6, th, hh + th * 0.4], [cx + th * 0.6, ty + th + hh, wd - th * 1.2, th]];
      S.forEach((q, j) => { ctx.fillStyle = (b >> j) & 1 ? on : LED_OFF; seg(q[0], q[1], q[2], q[3]); });
      if (m.nodp) continue;
      ctx.fillStyle = (b >> 7) & 1 ? on : LED_OFF; ctx.beginPath(); ctx.arc(cx + wd + th * 0.9, ty + ht - th / 2, th * 0.6, 0, 2 * Math.PI); ctx.fill();
    }
    if (m.colon) {
      const cx = x0 + (n / 2 + gap / 2) * cw + sl * ht / 2;
      ctx.fillStyle = live && snap.colon ? on : LED_OFF;
      [0.32, 0.68].forEach(f => { ctx.beginPath(); ctx.arc(cx, ty + ht * f, th * 0.6, 0, 2 * Math.PI); ctx.fill(); });
    }
  }
  // RGB pixels: each a 5050 package (white, its die dark when off) lit by its colour, brightened as the eye sees PWM
  function drawRgb(ctx, m, snap, x0, y0, W, H) {
    ctx.fillStyle = "#101012"; ctx.fillRect(x0, y0, W, H);
    const n = m.n, live = snap && snap.power && snap.rgb, pos = [];
    let sz;
    if (m.shape === "ring") { const r = Math.min(W, H) / 2, cx = x0 + W / 2, cy = y0 + H / 2; sz = Math.min(2 * Math.PI * r * 0.72 / n * 0.8, r * 0.36); for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + 2 * Math.PI * k / n; pos.push([cx + (r - sz * 0.75) * Math.cos(a), cy + (r - sz * 0.75) * Math.sin(a)]); } }
    else if (m.shape === "grid") { const c = m.cols, rr = Math.ceil(n / c), sx = W / c, sy = H / rr; sz = Math.min(sx, sy) * 0.72; for (let k = 0; k < n; k++) pos.push([x0 + (k % c + 0.5) * sx, y0 + (Math.floor(k / c) + 0.5) * sy]); }
    else { const sx = W / n; sz = Math.min(sx * 0.72, H * 0.8); for (let k = 0; k < n; k++) pos.push([x0 + (k + 0.5) * sx, y0 + H / 2]); }
    const lum = v => Math.round(255 * Math.pow(v / 255, 0.45));
    pos.forEach(([x, y], k) => {
      ctx.fillStyle = "#e6e6e0"; ctx.fillRect(x - sz / 2, y - sz / 2, sz, sz);
      const r = live ? snap.rgb[3 * k] : 0, g = live ? snap.rgb[3 * k + 1] : 0, b = live ? snap.rgb[3 * k + 2] : 0;
      ctx.fillStyle = r || g || b ? `rgb(${lum(r)},${lum(g)},${lum(b)})` : "#3a3a3a";
      ctx.beginPath(); ctx.arc(x, y, sz * 0.36, 0, 2 * Math.PI); ctx.fill();
    });
  }
  function paintBits(ctx, px, w, h, x0, y0, sx, sy) {
    for (let y = 0; y < h; y++) {
      let run = -1;
      for (let x = 0; x <= w; x++) {
        const k = y * w + x, on = x < w && (px[k >> 3] >> (k & 7)) & 1;
        if (on && run < 0) run = x;
        if (!on && run >= 0) { ctx.fillRect(x0 + run * sx, y0 + y * sy, (x - run) * sx, sy * 0.92); run = -1; }
      }
    }
  }
  function mix(a, b, f) {
    const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)], A = p(a), B = p(b);
    f = Math.max(0, Math.min(1, f));
    return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * f).toString(16).padStart(2, "0")).join("");
  }
  // the frame shown at time t of a run (the last one at or before it)
  function frameAt(rep, t) {
    if (!rep || !rep.frames || !rep.frames.length) return rep ? rep.final : null;
    let lo = 0, hi = rep.frames.length - 1;
    if (t < rep.frames[0].t) return rep.frames[0];
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (rep.frames[mid].t <= t) lo = mid; else hi = mid - 1; }
    return rep.frames[lo];
  }

  root.TubeLcd = { MODELS, ORDER, blSpec, backlight, BACKLIGHTS, PIN_NAMES, PIN_NAMES_OF, pinName: (m, id) => (PIN_NAMES_OF[m.ctl] && PIN_NAMES_OF[m.ctl][id]) || PIN_NAMES[id] || id, CODE_B, segOf72, max7219, ht16k33, tm1637, ws2812, HT_ADDR, FONT_A00, FONT_GFX, pinsOf, I2C_ADDR, make, draw, contrast, frameAt, hd44780, st7920, ks0108, pcd8544, oled, i2cSlave };
})(typeof window !== "undefined" ? window : globalThis);
