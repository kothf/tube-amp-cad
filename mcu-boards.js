// Microcontroller boards: what the sketch interpreter (mcu-sketch.js), the simulation and the drawing need to know
// about each board. One table, so that a new board is one entry here plus its footprint.
// Pin keys are the names printed on the board ("D13", "A0", "IO25"): the part's pins, the sketch's pin numbers and the
// simulation's pin models all meet on them.
(function (root) {
  "use strict";

  const COMMON = {
    HIGH: 1, LOW: 0, SERIAL_8N1: 6, SERIAL_8E1: 38, SERIAL_8O1: 54, SERIAL_8N2: 14, SERIAL_7E1: 36, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 3,
    PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, DEG_TO_RAD: Math.PI / 180, RAD_TO_DEG: 180 / Math.PI, EULER: Math.E,
    DEC: 10, HEX: 16, OCT: 8, BIN: 2, LSBFIRST: 0, MSBFIRST: 1, CHANGE: 1, FALLING: 2, RISING: 3
  };
  // interrupt modes as the sketch interpreter knows them (each board's own numbers map onto these)
  const IRQ = { LOW: 0, CHANGE: 1, FALLING: 2, RISING: 3, HIGH: 4 };

  // ---- ATmega328P boards (UNO R3, Nano) ----
  // Timing of the Arduino core at 16 MHz, in seconds: a plain statement is a few instructions, digitalWrite about 4 us,
  // analogRead one conversion of 13 ADC clocks at 125 kHz plus its call.
  const AVR_COST = { stmt: 0.4e-6, call: 1e-6, loop: 0.6e-6, pinMode: 4e-6, digitalWrite: 4e-6, digitalRead: 3.6e-6, analogRead: 112e-6, analogWrite: 6e-6, serChar: 10e-6 };
  // analogWrite: timer 0 (pins 5, 6) runs fast PWM at 16 MHz/64/256, timers 1 and 2 phase-correct at 16 MHz/64/510
  const AVR_PWM = { D3: { f: 16e6 / 64 / 510 }, D5: { f: 16e6 / 64 / 256, fast: true }, D6: { f: 16e6 / 64 / 256, fast: true }, D9: { f: 16e6 / 64 / 510 }, D10: { f: 16e6 / 64 / 510 }, D11: { f: 16e6 / 64 / 510 } };
  // typical figures of the ATmega328P data sheet at 5 V: output about 25 ohm, pull-up 20 to 50 k, input thresholds
  // 0.3 and 0.6 of the supply, 40 mA absolute per pin, 200 mA for the chip
  const AVR_ELEC = { vcc: 5, rout: 25, rpu: 35e3, rpd: 0, vil: 0.3, vih: 0.6, cin: 8e-12, leak: 100e6, pinMax: 0.04, pinRated: 0.02, total: 0.2, vmax: 0.5, idle: 0.045, edge: 20e-9 };

  function avrPins(analog) {
    const pins = [];
    for (let i = 0; i <= 13; i++) pins.push({ key: `D${i}`, n: i, label: i === 0 ? "D0/RX" : i === 1 ? "D1/TX" : AVR_PWM[`D${i}`] ? `~D${i}` : `D${i}`, out: true, pull: true, note: i === 0 ? "Serial receive (USB)" : i === 1 ? "Serial transmit (USB)" : i === 13 ? "On-board LED L" : i === 2 || i === 3 ? "Interrupt pin" : "" });
    for (let i = 0; i < analog; i++) {
      const only = i >= 6;     // A6, A7 of the Nano go to the ADC alone
      pins.push({ key: `A${i}`, n: 14 + i, adc: i, label: `A${i}`, out: !only, pull: !only, analogOnly: only, note: i === 4 ? "Also SDA (I2C)" : i === 5 ? "Also SCL (I2C)" : only ? "Analogue input only" : "" });
    }
    return pins;
  }
  // the ATmega328P's ports, timer outputs and the bit names of the registers the simulation runs
  const AVR_PORTS = { B: ["D8", "D9", "D10", "D11", "D12", "D13", null, null], C: ["A0", "A1", "A2", "A3", "A4", "A5", null, null], D: ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"] };
  const AVR_OC = { "0A": "D6", "0B": "D5", "1A": "D9", "1B": "D10", "2A": "D11", "2B": "D3" };
  const AVR_BITS = (() => {
    const b = { NOT_AN_INTERRUPT: -1, ICNC1: 7, ICES1: 6, WGM13: 4, WGM12: 3, WGM02: 3, WGM22: 3, ICIE1: 5, ICF1: 5,
      ISC11: 3, ISC10: 2, ISC01: 1, ISC00: 0, INT1: 1, INT0: 0, INTF1: 1, INTF0: 0, PCIE2: 2, PCIE1: 1, PCIE0: 0, PCIF2: 2, PCIF1: 1, PCIF0: 0, PSRSYNC: 0, PSRASY: 1, TSM: 7 };
    for (let n = 0; n < 3; n++) {
      Object.assign(b, { [`COM${n}A1`]: 7, [`COM${n}A0`]: 6, [`COM${n}B1`]: 5, [`COM${n}B0`]: 4, [`WGM${n}1`]: 1, [`WGM${n}0`]: 0, [`CS${n}2`]: 2, [`CS${n}1`]: 1, [`CS${n}0`]: 0,
        [`OCIE${n}B`]: 2, [`OCIE${n}A`]: 1, [`TOIE${n}`]: 0, [`OCF${n}B`]: 2, [`OCF${n}A`]: 1, [`TOV${n}`]: 0, [`FOC${n}A`]: 7, [`FOC${n}B`]: 6 });
    }
    for (let i = 0; i < 8; i++) {
      ["B", "C", "D"].forEach((p, k) => { b[`P${p}${i}`] = i; b[`PORT${p}${i}`] = i; b[`DD${p}${i}`] = i; b[`PIN${p}${i}`] = i; b[`PCINT${k * 8 + i}`] = i; });
    }
    return b;
  })();
  function avrConsts(analog) {
    const k = Object.assign({}, COMMON, AVR_BITS, { LED_BUILTIN: 13, DEFAULT: 1, INTERNAL: 3, EXTERNAL: 0, SS: 10, MOSI: 11, MISO: 12, SCK: 13, SDA: 18, SCL: 19, F_CPU: 16000000 });
    for (let i = 0; i < analog; i++) k[`A${i}`] = 14 + i;
    return k;
  }
  // what the ATmega328P boards share beyond their pins: two interrupt pins, 1 kB of EEPROM, the registers
  const AVR_CHIP = { irq: ["D2", "D3"], irqModes: [IRQ.LOW, IRQ.CHANGE, IRQ.FALLING, IRQ.RISING], ports: AVR_PORTS, oc: AVR_OC, eeprom: 1024, fcpu: 16e6 };

  // ---- ESP32-DevKitC (ESP32-WROOM-32E) ----
  // 240 MHz: plain statements take tens of nanoseconds, analogRead about 40 us in the Arduino core
  const ESP_COST = { stmt: 0.05e-6, call: 0.1e-6, loop: 1e-6, pinMode: 2e-6, digitalWrite: 0.15e-6, digitalRead: 0.15e-6, analogRead: 40e-6, analogWrite: 5e-6, serChar: 1e-6 };
  // ESP32 data sheet: 3.3 V pins, about 30 ohm at the default drive, pull-up and pull-down 45 k, thresholds 0.25 and 0.75
  // of the supply, 40 mA per pin (20 mA recommended), 3.6 V the most a pin stands
  const ESP_ELEC = { vcc: 3.3, rout: 30, rpu: 45e3, rpd: 45e3, vil: 0.25, vih: 0.75, cin: 5e-12, leak: 100e6, pinMax: 0.04, pinRated: 0.02, total: 0.5, vmax: 0.3, idle: 0.05, edge: 5e-9, dacR: 1000 };
  // ADC1 = GPIO 32..39, ADC2 = 0, 2, 4, 12..15, 25..27 (ADC2 is not free while Wi-Fi runs)
  const ESP_ADC = { 36: 0, 39: 3, 32: 4, 33: 5, 34: 6, 35: 7, 4: 10, 0: 11, 2: 12, 15: 13, 13: 14, 12: 15, 14: 16, 27: 17, 25: 18, 26: 19 };
  const ESP_NOTE = {
    0: "Strapping pin: low at reset starts the bootloader", 2: "On-board LED on many boards; strapping pin", 5: "Strapping pin", 12: "Strapping pin: high at reset sets the flash to 1.8 V (the board does not start)", 15: "Strapping pin",
    1: "Serial transmit (USB)", 3: "Serial receive (USB)", 25: "DAC 1", 26: "DAC 2", 34: "Input only, no pull resistors", 35: "Input only, no pull resistors", 36: "Input only, no pull resistors (VP)", 39: "Input only, no pull resistors (VN)",
    21: "SDA (I2C)", 22: "SCL (I2C)"
  };
  // What a strapping pin has to be while the chip leaves reset, or the sketch never starts (the chips' data
  // sheets, "Strapping pins"): need 1 high / 0 low; pull: the chip's own resistor at reset ("up", "down");
  // fail: what the chip does instead. Checked against the circuit when a board starts (sim-digital.js).
  const BOOT_LOADER = "the chip waits in its bootloader for an upload", BOOT_FLASH = "the chip sets its flash supply to 1.8 V and cannot read its program";
  const ESP_BOOT = { 0: { need: 1, pull: "up", fail: BOOT_LOADER }, 12: { need: 0, pull: "down", fail: BOOT_FLASH } };
  const S3_BOOT = { 0: { need: 1, pull: "up", fail: BOOT_LOADER }, 45: { need: 0, pull: "down", fail: BOOT_FLASH } };
  const C3_BOOT = { 9: { need: 1, pull: "up", fail: BOOT_LOADER }, 2: { need: 1, fail: "the chip does not start its program" } };
  const E82_BOOT = { D3: { need: 1, fail: BOOT_LOADER }, D4: { need: 1, fail: "the chip does not start its program" }, D8: { need: 0, fail: "the chip tries to start from an SD card" } };
  const ESP_FLASH = [6, 7, 8, 9, 10, 11];   // wired to the module's flash chip
  function espPins() {
    const pins = [];
    [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].forEach(n => {
      const inOnly = n >= 34;
      pins.push({ key: `IO${n}`, n, adc: ESP_ADC[n], label: n === 1 ? "TX" : n === 3 ? "RX" : n === 36 ? "VP" : n === 39 ? "VN" : `IO${n}`, out: !inOnly, pull: !inOnly, strap: [0, 2, 5, 12, 15].includes(n), boot: ESP_BOOT[n], note: ESP_NOTE[n] || "" });
    });
    return pins;
  }
  function espConsts() {
    const k = Object.assign({}, COMMON, {
      LED_BUILTIN: 2, SS: 5, MOSI: 23, MISO: 19, SCK: 18, SDA: 21, SCL: 22, RX: 3, TX: 1, VP: 36, VN: 39, DAC1: 25, DAC2: 26,
      ADC_0db: 0, ADC_2_5db: 1, ADC_6db: 2, ADC_11db: 3, ADC_12db: 3, ADC_ATTEN_DB_0: 0, ADC_ATTEN_DB_2_5: 1, ADC_ATTEN_DB_6: 2, ADC_ATTEN_DB_11: 3, ADC_ATTEN_DB_12: 3,
      F_CPU: 240000000, DEFAULT: 1, RISING: 1, FALLING: 2, CHANGE: 3, ONLOW: 4, ONHIGH: 5, portMUX_INITIALIZER_UNLOCKED: 0
    });
    Object.keys(ESP_ADC).forEach(n => { k[`A${ESP_ADC[n]}`] = +n; });
    return k;
  }

  // ---- the other AVR boards ----
  // the 8 MHz, 3.3 V Pro Mini: every instruction takes twice as long, the timers run at half the frequency
  const scale = (o, k) => Object.fromEntries(Object.entries(o).map(([q, v]) => [q, v * k]));
  const AVR_COST8 = Object.assign(scale(AVR_COST, 2), { analogRead: 112e-6 * 2 });
  const AVR_PWM8 = Object.fromEntries(Object.entries(AVR_PWM).map(([k, w]) => [k, Object.assign({}, w, { f: w.f / 2 })]));
  // ATmega328P at 3.3 V: weaker outputs (about 0.5 V lost at 10 mA), about 4 mA for the chip at 8 MHz
  const AVR_ELEC33 = Object.assign({}, AVR_ELEC, { vcc: 3.3, rout: 50, pinRated: 0.01, idle: 0.006 });
  // the analogue reference by analogReference()'s number: the supply, the AREF pin or an internal voltage
  const AVR_ADC = { native: 10, refs: { 0: "aref", 1: "vcc", 3: 1.1 }, ref: 1 };
  const PM = (f, fast) => (fast ? { f: f / 64 / 256, fast: true } : { f: f / 64 / 510 });

  // Arduino Mega 2560: D0 to D53, A0 to A15 (54 to 69). Timer 0 (fast PWM) has pins 4 and 13, the others phase-correct
  function megaPins() {
    const pins = [], NOTE = { 0: "Serial receive (USB)", 1: "Serial transmit (USB)", 13: "On-board LED L", 2: "Interrupt pin", 3: "Interrupt pin", 14: "Serial3 transmit", 15: "Serial3 receive", 16: "Serial2 transmit", 17: "Serial2 receive",
      18: "Serial1 transmit; interrupt pin", 19: "Serial1 receive; interrupt pin", 20: "SDA (I2C); interrupt pin", 21: "SCL (I2C); interrupt pin", 50: "MISO (SPI)", 51: "MOSI (SPI)", 52: "SCK (SPI)", 53: "SS (SPI)" };
    for (let i = 0; i <= 53; i++) pins.push({ key: `D${i}`, n: i, label: i === 0 ? "D0/RX" : i === 1 ? "D1/TX" : (i >= 2 && i <= 13) || (i >= 44 && i <= 46) ? `~D${i}` : `D${i}`, out: true, pull: true, note: NOTE[i] || "" });
    for (let i = 0; i < 16; i++) pins.push({ key: `A${i}`, n: 54 + i, adc: i, label: `A${i}`, out: true, pull: true, note: "" });
    return pins;
  }
  const MEGA_PWM = (() => { const w = {}; for (let i = 2; i <= 13; i++) w[`D${i}`] = PM(16e6, i === 4 || i === 13); [44, 45, 46].forEach(i => { w[`D${i}`] = PM(16e6); }); return w; })();
  function megaConsts() {
    const k = Object.assign({}, COMMON, { NOT_AN_INTERRUPT: -1, LED_BUILTIN: 13, DEFAULT: 1, INTERNAL1V1: 2, INTERNAL2V56: 3, EXTERNAL: 0, SS: 53, MOSI: 51, MISO: 50, SCK: 52, SDA: 20, SCL: 21, F_CPU: 16000000 });
    for (let i = 0; i < 16; i++) k[`A${i}`] = 54 + i;
    return k;
  }
  // ATmega32U4 boards (Leonardo, Micro): D0 to D13, A0 to A5 (18 to 23); A6 to A11 are pins 4, 6, 8, 9, 10 and 12
  const U4_ADC = { D4: 6, D6: 7, D8: 8, D9: 9, D10: 10, D12: 11 };
  const U4_PWM = { D3: PM(16e6, true), D5: PM(16e6), D6: PM(16e6), D9: PM(16e6), D10: PM(16e6), D11: PM(16e6, true), D13: PM(16e6) };
  function u4Pins(spi) {
    const pins = [], NOTE = { 0: "Serial1 receive; interrupt pin", 1: "Serial1 transmit; interrupt pin", 2: "SDA (I2C); interrupt pin", 3: "SCL (I2C); interrupt pin", 7: "Interrupt pin", 13: "On-board LED L" };
    for (let i = 0; i <= 13; i++) { const key = `D${i}`; pins.push({ key, n: i, adc: U4_ADC[key], label: i === 0 ? "D0/RX" : i === 1 ? "D1/TX" : U4_PWM[key] ? `~D${i}` : key, out: true, pull: true, note: [NOTE[i], U4_ADC[key] !== undefined ? `also analogue input A${U4_ADC[key]}` : ""].filter(Boolean).join("; ") }); }
    for (let i = 0; i < 6; i++) pins.push({ key: `A${i}`, n: 18 + i, adc: i, label: `A${i}`, out: true, pull: true, note: "" });
    if (spi) [["MISO", 14], ["SCK", 15], ["MOSI", 16], ["SS", 17]].forEach(([key, n]) => pins.push({ key, n, label: key, out: true, pull: true, note: key === "SS" ? "SPI select; the RX LED" : `${key} (SPI)` }));
    return pins;
  }
  function u4Consts() {
    const k = Object.assign({}, COMMON, { NOT_AN_INTERRUPT: -1, LED_BUILTIN: 13, LED_BUILTIN_RX: 17, LED_BUILTIN_TX: 30, DEFAULT: 1, INTERNAL: 3, EXTERNAL: 0, SS: 17, MOSI: 16, MISO: 14, SCK: 15, SDA: 2, SCL: 3, F_CPU: 16000000 });
    for (let i = 0; i < 12; i++) k[`A${i}`] = 18 + i;
    return k;
  }
  const U4_ALIAS = { 24: "D4", 25: "D6", 26: "D8", 27: "D9", 28: "D10", 29: "D12" };
  // board typicals: the 5 V regulator of the UNO family (NCP1117, about 1.1 V dropout), the 3.3 V of the Leonardo and Micro 50 mA
  const UNO_POWER = (usb, max33) => ({ usb, usbTo: "5V", usbR: 0.5, usbMax: 0.5, vcc: "5V", rails: ["VIN", "5V", "3V3"], leak: ["5V"], vin: { pin: "VIN", min: 7, max: 12, abs: 20 },
    regs: [{ id: "reg5", in: "VIN", out: "5V", v: 5, drop: 1.1, max: 0.8, ext: true }, { id: "reg33", in: "5V", out: "3V3", v: 3.3, drop: 0.3, max: max33, iq: 1e-4 }] });

  // ---- Arduino UNO R4 Minima (Renesas RA4M1, 5 V, 48 MHz) ----
  // The core of ArduinoCore-API: the interrupt modes LOW 0, HIGH 1, CHANGE 2, FALLING 3, RISING 4
  const API_CONSTS = { CHANGE: 2, FALLING: 3, RISING: 4, NOT_AN_INTERRUPT: -1 };
  const API_IRQ = [IRQ.LOW, IRQ.HIGH, IRQ.CHANGE, IRQ.FALLING, IRQ.RISING];
  const R4_COST = { stmt: 0.1e-6, call: 0.3e-6, loop: 1e-6, pinMode: 3e-6, digitalWrite: 1e-6, digitalRead: 1e-6, analogRead: 25e-6, analogWrite: 6e-6, serChar: 1e-6 };
  // the board's data sheet: 8 mA a pin; the RA4M1's: pull-up 20 k typical, thresholds 0.2 and 0.8 of the supply, 60 mA for all outputs
  const R4_ELEC = { vcc: 5, rout: 60, rpu: 20e3, rpd: 0, vil: 0.2, vih: 0.8, cin: 8e-12, leak: 100e6, pinMax: 0.008, pinRated: 0.008, total: 0.06, vmax: 0.3, idle: 0.034, edge: 5e-9, dacR: 100 };   // the DAC's output taken as 100 ohm: it wants a load of 30 kohm or more
  const R4_PWM = { D3: 1, D5: 1, D6: 1, D9: 1, D10: 1, D11: 1 };
  function r4Pins() {
    const pins = [], NOTE = { 0: "Serial1 receive", 1: "Serial1 transmit", 2: "Interrupt pin", 3: "Interrupt pin", 13: "On-board LED L" };
    for (let i = 0; i <= 13; i++) pins.push({ key: `D${i}`, n: i, label: i === 0 ? "D0/RX" : i === 1 ? "D1/TX" : R4_PWM[`D${i}`] ? `~D${i}` : `D${i}`, out: true, pull: true, note: NOTE[i] || "" });
    for (let i = 0; i < 6; i++) pins.push({ key: `A${i}`, n: 14 + i, adc: i, label: `A${i}`, out: true, pull: true, note: i === 0 ? "Also the DAC: analogWrite(DAC, value), for loads of 30 kohm and more" : i === 4 ? "Also SDA (I2C)" : i === 5 ? "Also SCL (I2C)" : "" });
    return pins;
  }
  function r4Consts() {
    const k = Object.assign({}, COMMON, API_CONSTS, { LED_BUILTIN: 13, DAC: 14, AR_DEFAULT: 0, AR_INTERNAL: 1, AR_EXTERNAL: 2, SS: 10, MOSI: 11, MISO: 12, SCK: 13, SDA: 18, SCL: 19, F_CPU: 48000000 });
    for (let i = 0; i < 6; i++) k[`A${i}`] = 14 + i;
    for (let i = 0; i <= 15; i++) k[`D${i}`] = i;
    return k;
  }

  // ---- ESP32-S3-DevKitC-1 and ESP32-C3-DevKitM-1 ----
  // Zero and full scale of analogRead() by attenuation (0, 2.5, 6, 11 dB), from Espressif's ADC documents
  const ESP_ATT = [[0.075, 1.07], [0.08, 1.4], [0.1, 1.95], [0.13, 3.15]];
  const S3_ATT = [[0, 0.95], [0, 1.25], [0, 1.75], [0, 3.1]], C3_ATT = [[0, 0.75], [0, 1.05], [0, 1.3], [0, 2.5]];
  const ESP_IRQ = [null, IRQ.RISING, IRQ.FALLING, IRQ.CHANGE, IRQ.LOW, IRQ.HIGH];
  const ESP_K = { ADC_0db: 0, ADC_2_5db: 1, ADC_6db: 2, ADC_11db: 3, ADC_12db: 3, ADC_ATTEN_DB_0: 0, ADC_ATTEN_DB_2_5: 1, ADC_ATTEN_DB_6: 2, ADC_ATTEN_DB_11: 3, ADC_ATTEN_DB_12: 3,
    DEFAULT: 1, RISING: 1, FALLING: 2, CHANGE: 3, ONLOW: 4, ONHIGH: 5, portMUX_INITIALIZER_UNLOCKED: 0 };
  const ESP_DEFS = { ARDUINO: 10819, ESP32: 1, ARDUINO_ARCH_ESP32: 1, ESP_ARDUINO_VERSION_MAJOR: 3, IRAM_ATTR: "", ARDUINO_ISR_ATTR: "", DRAM_ATTR: "", RTC_DATA_ATTR: "__rtc_data", RTC_NOINIT_ATTR: "__rtc_data", esp_sleep_wakeup_cause_t: "int", esp_sleep_source_t: "int", esp_reset_reason_t: "int", gpio_num_t: "int", esp_err_t: "int" };
  // the board's RGB LED: LED_BUILTIN is a number past the GPIOs (the core then drives the LED's data line); here a lamp of its own
  const rgbPin = n => ({ key: "RGB", n, label: "RGB", out: true, pull: false, onboard: true, note: "The board's RGB LED" });
  function s3Pins() {
    const pins = [], NOTE = { 0: "Strapping pin: low at reset starts the bootloader (the BOOT button)", 3: "Strapping pin", 45: "Strapping pin", 46: "Strapping pin", 19: "USB D-", 20: "USB D+", 43: "Serial transmit (USB bridge)", 44: "Serial receive (USB bridge)",
      8: "SDA (I2C)", 9: "SCL (I2C)", 35: "Taken by the memory on modules with octal flash or PSRAM", 36: "Taken by the memory on modules with octal flash or PSRAM", 37: "Taken by the memory on modules with octal flash or PSRAM", 38: "RGB LED's data on board version 1.1", 48: "RGB LED's data on board version 1.0" };
    for (let n = 0; n <= 48; n++) {
      if (n > 21 && n < 35) continue;
      pins.push({ key: `IO${n}`, n, adc: n >= 1 && n <= 20 ? n - 1 : undefined, label: n === 43 ? "TX" : n === 44 ? "RX" : `IO${n}`, out: true, pull: true, strap: [0, 3, 45, 46].includes(n), boot: S3_BOOT[n], note: NOTE[n] || "" });
    }
    pins.push(rgbPin(49 + 48));
    return pins;
  }
  function s3Consts() {
    const k = Object.assign({}, COMMON, ESP_K, { LED_BUILTIN: 97, RGB_BUILTIN: 97, BUILTIN_LED: 97, RGB_BRIGHTNESS: 64, SS: 10, MOSI: 11, MISO: 13, SCK: 12, SDA: 8, SCL: 9, RX: 44, TX: 43, F_CPU: 240000000 });
    for (let i = 0; i < 20; i++) k[`A${i}`] = i + 1;
    return k;
  }
  function c3Pins() {
    const pins = [], NOTE = { 2: "Strapping pin", 8: "Strapping pin; the RGB LED's data; SDA (I2C)", 9: "Strapping pin: low at reset starts the bootloader (the BOOT button); SCL (I2C)", 18: "USB D-", 19: "USB D+", 20: "Serial receive (USB bridge)", 21: "Serial transmit (USB bridge)", 5: "ADC2: its readings are not reliable" };
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 18, 19, 20, 21].forEach(n => pins.push({ key: `IO${n}`, n, adc: n <= 5 ? n : undefined, label: n === 21 ? "TX" : n === 20 ? "RX" : `IO${n}`, out: true, pull: true, strap: [2, 8, 9].includes(n), boot: C3_BOOT[n], note: NOTE[n] || "" }));
    pins.push(rgbPin(22 + 8));
    return pins;
  }
  function c3Consts() {
    const k = Object.assign({}, COMMON, ESP_K, { LED_BUILTIN: 30, RGB_BUILTIN: 30, BUILTIN_LED: 30, RGB_BRIGHTNESS: 64, SS: 7, MOSI: 6, MISO: 5, SCK: 4, SDA: 8, SCL: 9, RX: 20, TX: 21, F_CPU: 160000000 });
    for (let i = 0; i <= 5; i++) k[`A${i}`] = i;
    return k;
  }
  // a development board of Espressif: USB through a Schottky diode to the 5V pin, 3.3 V from a low-drop regulator
  const ESP_POWER = drop => ({ usb: 4.7, usbTo: "5V", usbR: 0.5, usbMax: 0.5, vcc: "3V3", rails: ["5V", "3V3"], leak: ["5V"], regs: [{ id: "reg33", in: "5V", out: "3V3", v: 3.3, drop, max: 0.8 }] });

  // ---- Seeed Studio XIAO boards: 21 × 17.8 mm, seven pins down each side, D0–D10 printed on the board
  // (the cores' variants/XIAO_ESP32C3 and seeed_xiao_rp2040 pins_arduino.h); no reset pin on the headers (a button)
  const XIAO_C3_IO = [2, 3, 4, 5, 6, 7, 21, 20, 8, 9, 10];
  function xiaoC3Pins() {
    const NOTE = { 0: "Strapping pin; analogue input A0", 1: "Analogue input A1", 2: "Analogue input A2", 3: "ADC2: its readings are not reliable", 4: "SDA (I2C)", 5: "SCL (I2C)", 6: "Serial transmit (Serial1 here; Serial is the USB port)", 7: "Serial receive; SS (SPI)", 8: "SCK (SPI); strapping pin", 9: "MISO (SPI); strapping pin: low at reset starts the bootloader (the BOOT button)", 10: "MOSI (SPI)" };
    return XIAO_C3_IO.map((n, d) => ({ key: `D${d}`, n, adc: n <= 5 ? n : undefined, label: d === 6 ? "D6/TX" : d === 7 ? "D7/RX" : `D${d}`, out: true, pull: true, strap: [2, 8, 9].includes(n), boot: C3_BOOT[n], note: NOTE[d] }));
  }
  function xiaoC3Consts() {
    const k = Object.assign({}, COMMON, ESP_K, { SS: 20, MOSI: 10, MISO: 9, SCK: 8, SDA: 6, SCL: 7, RX: 20, TX: 21, A0: 2, A1: 3, A2: 4, F_CPU: 160000000 });
    XIAO_C3_IO.forEach((n, d) => { k[`D${d}`] = n; });
    return k;
  }
  const XIAO_RP_IO = [26, 27, 28, 29, 6, 7, 0, 1, 2, 4, 3];
  function xiaoRpPins() {
    const NOTE = { 0: "Analogue input A0", 1: "Analogue input A1", 2: "Analogue input A2", 3: "Analogue input A3", 4: "SDA (I2C)", 5: "SCL (I2C)", 6: "Serial1 transmit", 7: "Serial1 receive", 8: "SCK (SPI)", 9: "MISO (SPI)", 10: "MOSI (SPI)" };
    const pins = XIAO_RP_IO.map((n, d) => ({ key: `D${d}`, n, adc: n >= 26 ? n - 26 : undefined, label: d === 6 ? "D6/TX" : d === 7 ? "D7/RX" : `D${d}`, out: true, pull: true, note: NOTE[d] }));
    [["LED_R", 17, "red"], ["LED_G", 16, "green"], ["LED_B", 25, "blue"]].forEach(([key, n, c]) => pins.push({ key, n, label: key, out: true, pull: true, onboard: true, note: `The board's ${c} LED (lit by LOW)` }));
    return pins;
  }
  function xiaoRpConsts() {
    const k = Object.assign({}, COMMON, API_CONSTS, { LED_BUILTIN: 17, PIN_LED: 17, LED_RED: 17, LED_GREEN: 16, LED_BLUE: 25, PIN_LED_R: 17, PIN_LED_G: 16, PIN_LED_B: 25, A0: 26, A1: 27, A2: 28, A3: 29, SS: 31, MOSI: 3, MISO: 4, SCK: 2, SDA: 6, SCL: 7, F_CPU: 133000000 });
    XIAO_RP_IO.forEach((n, d) => { k[`D${d}`] = n; });
    return k;
  }
  // ---- Raspberry Pi Pico (RP2040, 3.3 V), with the Arduino core of Earle Philhower ----
  const PICO_COST = { stmt: 0.06e-6, call: 0.2e-6, loop: 1e-6, pinMode: 2e-6, digitalWrite: 0.4e-6, digitalRead: 0.4e-6, analogRead: 10e-6, analogWrite: 5e-6, serChar: 1e-6 };
  // RP2040 data sheet: 12 mA the strongest drive of a pin, 50 mA for all pins together, pulls 50 to 80 k,
  // thresholds 0.8 and 2.0 V at 3.3 V
  const PICO_ELEC = { vcc: 3.3, rout: 40, rpu: 60e3, rpd: 60e3, vil: 0.24, vih: 0.61, cin: 5e-12, leak: 100e6, pinMax: 0.012, pinRated: 0.012, total: 0.05, vmax: 0.3, idle: 0.025, edge: 3e-9 };
  function picoPins() {
    const pins = [], NOTE = { 0: "Serial1 transmit", 1: "Serial1 receive", 4: "SDA (I2C)", 5: "SCL (I2C)", 16: "MISO (SPI)", 17: "SS (SPI)", 18: "SCK (SPI)", 19: "MOSI (SPI)" };
    for (let n = 0; n <= 28; n++) {
      if (n === 23 || n === 24) continue;     // the regulator's mode and the USB supply's sense, inside the board
      pins.push({ key: `GP${n}`, n, adc: n >= 26 ? n - 26 : undefined, label: `GP${n}`, out: true, pull: true, onboard: n === 25, note: n === 25 ? "On-board LED" : NOTE[n] || (n >= 26 ? `Analogue input A${n - 26}` : "") });
    }
    return pins;
  }
  function picoConsts() {
    return Object.assign({}, COMMON, API_CONSTS, { LED_BUILTIN: 25, PIN_LED: 25, A0: 26, A1: 27, A2: 28, SS: 17, MOSI: 19, MISO: 16, SCK: 18, SDA: 4, SCL: 5, F_CPU: 133000000 });
  }

  // ---- ESP8266 boards (NodeMCU, D1 mini): the pins by the names printed on the board, D0 to D8 ----
  const E82_COST = { stmt: 0.1e-6, call: 0.25e-6, loop: 2e-6, pinMode: 2e-6, digitalWrite: 0.6e-6, digitalRead: 0.6e-6, analogRead: 100e-6, analogWrite: 5e-6, serChar: 2e-6 };
  // ESP8266EX data sheet: 12 mA a pin, thresholds 0.25 and 0.75 of the supply, 3.6 V the most a pin stands; pull-ups 30 to 100 k
  const E82_ELEC = { vcc: 3.3, rout: 35, rpu: 50e3, rpd: 0, rpd1: 50e3, vil: 0.25, vih: 0.75, cin: 5e-12, leak: 100e6, pinMax: 0.012, pinRated: 0.012, total: null, vmax: 0.3, idle: 0.08, edge: 5e-9 };
  const E82_GPIO = { D0: 16, D1: 5, D2: 4, D3: 0, D4: 2, D5: 14, D6: 12, D7: 13, D8: 15, RX: 3, TX: 1 };
  function e82Pins(rp) {
    const k = rp / 1000, NOTE = { D0: "No interrupt, no pull-up; wakes the chip from deep sleep (wired to RST)", D1: "SCL (I2C)", D2: "SDA (I2C)", D3: `Low at reset starts the bootloader (the FLASH button); ${k} k pull-up on the board`,
      D4: `On-board LED, lit when LOW; has to be high at reset; ${k} k pull-up on the board`, D5: "SCK (SPI)", D6: "MISO (SPI)", D7: "MOSI (SPI)", D8: `SS (SPI); has to be low at reset; ${k} k pull-down on the board`, RX: "Serial receive (USB)", TX: "Serial transmit (USB)" };
    const pins = Object.keys(E82_GPIO).map(key => ({ key, n: E82_GPIO[key], label: key, out: true, pull: key !== "D0", pd: key === "D0", strap: ["D3", "D4", "D8"].includes(key), boot: E82_BOOT[key], note: NOTE[key] }));
    pins.push({ key: "A0", n: 17, adc: 0, label: "A0", out: false, pull: false, analogOnly: true, note: "Analogue input only: 0 to 3.2 V through the board's divider (320 k to ground)" });
    return pins;
  }
  function e82Consts() {
    const k = Object.assign({}, COMMON, E82_GPIO, { LED_BUILTIN: 2, BUILTIN_LED: 2, A0: 17, SS: 15, MOSI: 13, MISO: 12, SCK: 14, SDA: 4, SCL: 5, D9: 3, D10: 1, RISING: 1, FALLING: 2, CHANGE: 3, ONLOW: 4, ONHIGH: 5, INPUT_PULLDOWN_16: 4, OUTPUT_OPEN_DRAIN: 3, F_CPU: 80000000 });
    delete k.INPUT_PULLDOWN;
    return k;
  }
  const e82 = (rp, vinPin) => ({
    chip: "ESP8266 (ESP-12)", arch: "esp8266", int: 32, dbl: 64, group: "Espressif",
    defines: { ARDUINO: 10819, ESP8266: 1, ARDUINO_ARCH_ESP8266: 1, ICACHE_RAM_ATTR: "", IRAM_ATTR: "", ICACHE_FLASH_ATTR: "" },
    consts: e82Consts(), irq: "any", irqPins: ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "D8", "RX", "TX"], irqModes: ESP_IRQ, irqNames: "RISING, FALLING, CHANGE, ONLOW or ONHIGH", eeprom: 4096, eeBegin: true,
    cost: E82_COST, adcBits: 10, adc: { native: 10, refs: { 0: 3.2 }, ref: 0 }, pwm: {}, pwmFreq: 1000, aw: { range: 255, res: [4, 16], freq: [100, 40000], rangeLim: [15, 65535] }, dac: [], pins: e82Pins(rp), elec: E82_ELEC, led: "D4", ledLow: true, lamp: "D4", flash: [6, 7, 8, 9, 10, 11],
    // the board's own parts on the pins: the start-up resistors and the divider of A0 (220 k + 100 k)
    ext: [{ id: "pu3", a: "D3", b: "VCC", r: rp }, { id: "pu4", a: "D4", b: "VCC", r: rp }, { id: "pd8", a: "D8", b: "GND", r: rp }, { id: "ra0", a: "A0", b: "GND", r: 320e3 }],
    // USB through a Schottky diode to the VIN (5V) pin, 3.3 V from a regulator
    power: { usb: 4.7, usbTo: vinPin, usbR: 0.5, usbMax: 0.5, vcc: "3V3", rails: [vinPin, "3V3"], leak: [vinPin], regs: [{ id: "reg33", in: vinPin, out: "3V3", v: 3.3, drop: vinPin === "5V" ? 0.25 : 1.1, max: vinPin === "5V" ? 0.5 : 0.8, ...(vinPin === "5V" ? { iq: 5e-5 } : {}) }] }
  });

  function make(def) {
    const byN = new Map(), byKey = new Map(), byAdc = new Map();
    def.pins.forEach(p => { byN.set(p.n, p); byKey.set(p.key, p); if (p.adc !== undefined) byAdc.set(p.adc, p); });
    Object.keys(def.alias || {}).forEach(n => byN.set(+n, byKey.get(def.alias[n])));
    const avr = def.arch === "avr";
    def.adc = def.adc || (avr ? AVR_ADC : null);
    if (def.lamp === undefined) def.lamp = def.led;
    return Object.assign(def, {
      pin: key => byKey.get(key) || null,
      // the sketch's pin number -> key; on an AVR analogRead(0) means A0
      pinOf(n) { const p = byN.get(n); return p && !p.analogOnly ? p.key : null; },
      adcPin(n) { let p = byN.get(n); if (avr && n >= 0 && n < (def.adcLow || 14) && byAdc.has(n)) p = byAdc.get(n); return p && p.adc !== undefined ? p.key : null; },
      // why a pin number has no pin, for the message
      why(n) {
        if (def.flash && def.flash.includes(n)) return `GPIO ${n} is wired to the module's flash memory: it cannot be used`;
        const p = byN.get(n);
        if (p && p.analogOnly) return `${p.key} is an analogue input only: analogRead() works, the digital functions do not`;
        // the Leonardo's SPI pins are on its 6-pin ICSP header only
        if (def.id === "leonardo" && n >= 14 && n <= 17) return `pin ${n} (${["MISO", "SCK", "MOSI", "SS"][n - 14]}) is only on the Leonardo's ICSP header, which the board here does not have: for SPI take a Micro (the same chip, with these pins), an UNO or a Nano`;
        return null;
      },
      pinName: key => (byKey.get(key) || { label: key }).label.replace(/^~/, ""),
      canOutput: key => !!(byKey.get(key) || {}).out,
      canPull(key, mode) { if (mode !== 2 && mode !== 3) return true; const p = byKey.get(key) || {}; return mode === 2 ? !!p.pull : p.pd !== undefined ? !!p.pd : !!p.pull && def.elec.rpd > 0; }
    });
  }

  const A328 = { chip: "ATmega328P", arch: "avr", int: 16, dbl: 32, group: "Arduino", cost: AVR_COST, adcBits: 10, pwm: AVR_PWM, pwmFreq: 490, dac: [], elec: AVR_ELEC, led: "D13", usTick: 4e-6, irqNames: "RISING, FALLING, CHANGE or LOW", ...AVR_CHIP };
  const UNO = make({
    id: "uno", name: "Arduino UNO R3", short: "UNO R3", ...A328,
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_AVR_UNO: 1, ARDUINO_ARCH_AVR: 1 },
    consts: avrConsts(6), pins: avrPins(6),
    // the board's own supply: USB behind a 500 mA polyfuse, VIN through the 5 V regulator (NCP1117, about 1.1 V dropout)
    // and the reverse diode of the barrel jack is not on VIN; 3.3 V from the LP2985 (150 mA)
    power: UNO_POWER(5, 0.15),
    mpn: "A000066", maker: "Arduino", desc: "Arduino UNO R3 board (ATmega328P, 5 V, 16 MHz)"
  });
  const NANO = make({
    id: "nano", name: "Arduino Nano", short: "Nano", ...A328,
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_AVR_NANO: 1, ARDUINO_ARCH_AVR: 1 },
    consts: avrConsts(8), pins: avrPins(8), elec: Object.assign({}, AVR_ELEC, { idle: 0.022 }),
    // USB through a Schottky diode, VIN through the 5 V regulator; 3.3 V from the USB chip (about 50 mA)
    power: UNO_POWER(4.7, 0.05),
    mpn: "A000005", maker: "Arduino", desc: "Arduino Nano board (ATmega328P, 5 V, 16 MHz)"
  });
  // Arduino Pro Mini (SparkFun's design): no USB, a small regulator (MIC5205, 150 mA) from RAW to VCC
  const proMini = v33 => make({
    id: v33 ? "promini3" : "promini5", name: `Arduino Pro Mini ${v33 ? "3.3 V, 8 MHz" : "5 V, 16 MHz"}`, short: v33 ? "Pro Mini 3V3" : "Pro Mini 5V", ...A328,
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_AVR_PRO: 1, ARDUINO_ARCH_AVR: 1, F_CPU: v33 ? 8000000 : 16000000 },
    consts: Object.assign(avrConsts(8), { F_CPU: v33 ? 8000000 : 16000000 }), pins: avrPins(8),
    ...(v33 ? { cost: AVR_COST8, pwm: AVR_PWM8, pwmFreq: 245, elec: AVR_ELEC33, usTick: 8e-6, fcpu: 8e6 } : { elec: Object.assign({}, AVR_ELEC, { idle: 0.016 }) }),
    power: { usb: null, vcc: "VCC", rails: ["RAW", "VCC"], leak: [], vin: { pin: "RAW", min: v33 ? 3.5 : 5.5, max: 12, abs: 16 }, regs: [{ id: "reg5", in: "RAW", out: "VCC", v: v33 ? 3.3 : 5, drop: 0.35, max: 0.15, ext: true, iq: 1e-4 }] },
    mpn: v33 ? "DEV-11114" : "DEV-11113", maker: "SparkFun", desc: `Arduino Pro Mini board (ATmega328P, ${v33 ? "3.3 V, 8 MHz" : "5 V, 16 MHz"})`
  });
  // ---- The bare chips: an ATmega328P or an ATtiny85 in its DIP case, with nothing around it ----
  // No regulator, no USB, no LED: the circuit feeds VCC. The pins keep the numbers of the usual cores (MiniCore
  // and the UNO's for the ATmega328P, ATTinyCore for the ATtiny85). pinNo: each pin's number on the DIP case.
  // bare.vmin: the least supply the chip is rated for at this clock; elec.brown: where it stops (no brown-out
  // detector set). bare.xtal: the crystal's frequency, where the clock is a crystal on XTAL1 and XTAL2.
  const bareElec = (base, more) => Object.assign({}, base, more);
  const BARE_POWER = avcc => ({ usb: null, vcc: "VCC", rails: avcc ? ["VCC", "AVCC"] : ["VCC"], aux: avcc ? ["AVCC"] : [], leak: [], regs: [] });
  const M328_NO = { RESET: 1, D0: 2, D1: 3, D2: 4, D3: 5, D4: 6, VCC: 7, GND: "8, 22", XTAL1: 9, XTAL2: 10, D5: 11, D6: 12, D7: 13, D8: 14, D9: 15, D10: 16, D11: 17, D12: 18, D13: 19, AVCC: 20, AREF: 21, A0: 23, A1: 24, A2: 25, A3: 26, A4: 27, A5: 28 };
  const M328_PORT = (() => { const o = {}; Object.keys(AVR_PORTS).forEach(q => AVR_PORTS[q].forEach((k, i) => { if (k) o[k] = `P${q}${i}`; })); return o; })();
  // the pins of the bare ATmega328P: the UNO's numbers, no LED on 13, each with its port name
  function m328Pins() {
    return avrPins(6).map(p => Object.assign({}, p, { note: p.key === "D13" ? "" : p.note.replace(" (USB)", "") }));
  }
  const atmega = (id, f, v, xtal) => make({
    id, name: `ATmega328P (${f / 1e6} MHz ${xtal ? "crystal" : "internal"}, ${v} V)`, short: "ATmega328P", ...A328, group: "Bare chips", bare: { vmin: f > 8e6 ? 3.8 : f > 4e6 ? 2.4 : 1.8, vmax: 5.5, xtal: xtal ? f : 0, rst: 45e3, core: "MiniCore" }, pinNo: M328_NO, portOf: M328_PORT,
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_ARCH_AVR: 1, F_CPU: f },
    consts: Object.assign(avrConsts(6), { F_CPU: f }), pins: m328Pins(), led: null, lamp: null,
    // the chip alone: about 9 mA at 16 MHz and 5 V, 3.5 mA at 8 MHz and 3.3 V
    ...(f === 16e6 ? { elec: bareElec(AVR_ELEC, { idle: 0.0093, brown: 2.7 }) } : { cost: AVR_COST8, pwm: AVR_PWM8, pwmFreq: 245, elec: bareElec(AVR_ELEC33, { vcc: v, idle: 0.0035, brown: 1.8 }), usTick: 8e-6, fcpu: 8e6 }),
    power: BARE_POWER(true),
    mpn: "ATMEGA328P-PU", maker: "Microchip", desc: `ATmega328P microcontroller, DIP-28 (${f / 1e6} MHz ${xtal ? "crystal" : "internal clock"})`
  });
  // ATtiny85 (ATTinyCore's numbers: pin n is PBn). Timer 0 counts the time and makes the PWM of PB0 and PB1,
  // timer 1 the PWM of PB4; both near 490 Hz at 8 MHz and at 1 MHz (the core takes a smaller prescaler there).
  // Serial is the core's software port: TX on PB0, RX on PB1.
  const T85_NO = { RESET: 1, D3: 2, D4: 3, GND: 4, D0: 5, D1: 6, D2: 7, VCC: 8 };
  const T85_BITS = (() => {
    const b = { NOT_AN_INTERRUPT: -1, INT0: 6, PCIE: 5, INTF0: 6, PCIF: 5, ISC01: 1, ISC00: 0, SE: 5, SM1: 4, SM0: 3,
      COM0A1: 7, COM0A0: 6, COM0B1: 5, COM0B0: 4, WGM01: 1, WGM00: 0, WGM02: 3, CS02: 2, CS01: 1, CS00: 0, FOC0A: 7, FOC0B: 6,
      OCIE1A: 6, OCIE1B: 5, OCIE0A: 4, OCIE0B: 3, TOIE1: 2, TOIE0: 1, OCF1A: 6, OCF1B: 5, OCF0A: 4, OCF0B: 3, TOV1: 2, TOV0: 1,
      CTC1: 7, PWM1A: 6, COM1A1: 5, COM1A0: 4, CS13: 3, CS12: 2, CS11: 1, CS10: 0, TSM: 7, PWM1B: 6, COM1B1: 5, COM1B0: 4, FOC1B: 3, FOC1A: 2, PSR1: 1, PSR0: 0 };
    for (let i = 0; i < 6; i++) { b[`PB${i}`] = i; b[`PORTB${i}`] = i; b[`DDB${i}`] = i; b[`PINB${i}`] = i; b[`PCINT${i}`] = i; }
    return b;
  })();
  const T85_PINS = [
    { key: "D0", n: 0, label: "~PB0", out: true, pull: true, note: "Pin 0: PWM, MOSI of the programmer, SDA (I2C), Serial TX" },
    { key: "D1", n: 1, label: "~PB1", out: true, pull: true, note: "Pin 1: PWM, MISO of the programmer, Serial RX" },
    { key: "D2", n: 2, adc: 1, label: "PB2", out: true, pull: true, note: "Pin 2: analogue input A1, the interrupt pin INT0, SCK, SCL (I2C)" },
    { key: "D3", n: 3, adc: 3, label: "PB3", out: true, pull: true, note: "Pin 3: analogue input A3" },
    { key: "D4", n: 4, adc: 2, label: "~PB4", out: true, pull: true, note: "Pin 4: PWM, analogue input A2" }];
  const attiny = (id, f, v) => make({
    id, name: `ATtiny85 (${f / 1e6} MHz internal, ${v} V)`, short: "ATtiny85", chip: "ATtiny85", arch: "avr", int: 16, dbl: 32, group: "Bare chips", tiny: true, pinNo: T85_NO,
    bare: { vmin: 2.7, vmax: 5.5, xtal: 0, rst: 45e3, core: "ATTinyCore" },
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATtiny85__: 1, ARDUINO_ARCH_AVR: 1, F_CPU: f },
    consts: Object.assign({}, COMMON, T85_BITS, { LED_BUILTIN: 1, DEFAULT: 0, EXTERNAL: 1, INTERNAL: 2, INTERNAL1V1: 2, INTERNAL2V56: 6, SS: 3, MOSI: 1, MISO: 0, SCK: 2, SDA: 0, SCL: 2, A1: 0x81, A2: 0x82, A3: 0x83, F_CPU: f }),
    alias: { 0x81: "D2", 0x82: "D4", 0x83: "D3" }, adcLow: 4, adc: { native: 10, refs: { 0: "vcc", 2: 1.1, 6: 2.56 }, ref: 0 },
    pins: T85_PINS, irq: ["D2"], irqModes: AVR_CHIP.irqModes, irqNames: A328.irqNames, ports: { B: ["D0", "D1", "D2", "D3", "D4", null, null, null] }, oc: { "0A": "D0", "0B": "D1", "1B": "D4" },
    eeprom: 512, fcpu: f, usTick: (f > 4e6 ? 64 : 8) / f,
    cost: f === 8e6 ? AVR_COST8 : Object.assign(scale(AVR_COST, 16), { analogRead: 208e-6 }),
    adcBits: 10, pwm: { D0: { f: f / (f > 4e6 ? 64 : 8) / 256, fast: true }, D1: { f: f / (f > 4e6 ? 64 : 8) / 256, fast: true }, D4: { f: f / (f > 4e6 ? 64 : 8) / 256, fast: true } }, pwmFreq: 490, dac: [],
    // the chip alone: about 5 mA at 8 MHz and 5 V, 0.45 mA at 1 MHz and 3 V
    elec: bareElec(v > 4 ? AVR_ELEC : AVR_ELEC33, { vcc: v, idle: f === 8e6 ? 0.005 : 0.00045, total: 0.2, brown: 1.8 }), led: null, lamp: null, uart0: ["D1", "D0"], softSerial: true,
    power: BARE_POWER(false),
    mpn: "ATTINY85-20PU", maker: "Microchip", desc: `ATtiny85 microcontroller, DIP-8 (${f / 1e6} MHz internal clock)`
  });
  const MEGA = make({
    id: "mega", name: "Arduino Mega 2560", short: "Mega 2560", chip: "ATmega2560", arch: "avr", int: 16, dbl: 32, group: "Arduino",
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega2560__: 1, ARDUINO_AVR_MEGA2560: 1, ARDUINO_ARCH_AVR: 1 },
    consts: megaConsts(), irq: ["D2", "D3", "D21", "D20", "D19", "D18"], irqModes: AVR_CHIP.irqModes, irqNames: A328.irqNames, eeprom: 4096, fcpu: 16e6, usTick: 4e-6,
    cost: AVR_COST, adcBits: 10, adc: { native: 10, refs: { 0: "aref", 1: "vcc", 2: 1.1, 3: 2.56 }, ref: 1 }, adcLow: 54, pwm: MEGA_PWM, pwmFreq: 490, dac: [], pins: megaPins(), elec: Object.assign({}, AVR_ELEC, { idle: 0.07 }), led: "D13",
    power: UNO_POWER(5, 0.05),
    mpn: "A000067", maker: "Arduino", desc: "Arduino Mega 2560 Rev3 board (ATmega2560, 5 V, 16 MHz)"
  });
  const u4 = (id, name, short, mpn, spi) => make({
    id, name, short, chip: "ATmega32U4", arch: "avr", int: 16, dbl: 32, group: "Arduino",
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega32U4__: 1, [id === "micro" ? "ARDUINO_AVR_MICRO" : "ARDUINO_AVR_LEONARDO"]: 1, ARDUINO_ARCH_AVR: 1 },
    consts: u4Consts(), alias: U4_ALIAS, irq: ["D3", "D2", "D0", "D1", "D7"], irqModes: AVR_CHIP.irqModes, irqNames: A328.irqNames, eeprom: 1024, fcpu: 16e6, usTick: 4e-6,
    cost: AVR_COST, adcBits: 10, adc: { native: 10, refs: { 0: "aref", 1: "vcc", 3: 2.56 }, ref: 1 }, adcLow: 12, pwm: U4_PWM, pwmFreq: 490, dac: [], pins: u4Pins(spi), elec: AVR_ELEC, led: "D13",
    power: UNO_POWER(5, 0.05),
    mpn, maker: "Arduino", desc: `${name} board (ATmega32U4, 5 V, 16 MHz, its own USB)`
  });
  const R4 = make({
    id: "unor4", name: "Arduino UNO R4 Minima", short: "UNO R4", chip: "RA4M1", arch: "renesas", int: 32, dbl: 64, group: "Arduino",
    defines: { ARDUINO: 10819, ARDUINO_ARCH_RENESAS: 1, ARDUINO_ARCH_RENESAS_UNO: 1, ARDUINO_UNOR4_MINIMA: 1, ARDUINO_MINIMA: 1 },
    consts: r4Consts(), irq: "any", irqPins: ["D2", "D3"], irqModes: API_IRQ, irqNames: "RISING, FALLING, CHANGE or LOW", eeprom: 8192,
    cost: R4_COST, adcBits: 10, adc: { native: 14, refs: { 0: "vcc", 1: 1.5, 2: "aref" }, ref: 0, res: [10, 14] }, pwm: {}, pwmFreq: 490, aw: { range: 255, res: [1, 12], pins: Object.keys(R4_PWM) }, dac: ["A0"], dacBy: "analogWrite", pins: r4Pins(), elec: R4_ELEC, led: "D13",
    // USB through a Schottky diode, VIN (6 to 24 V) through a buck converter (taken here as a regulator that needs 1 V more
    // than it gives); 3.3 V from the chip's own small regulator
    power: { usb: 4.7, usbTo: "5V", usbR: 0.5, usbMax: 0.5, vcc: "5V", rails: ["VIN", "5V", "3V3"], leak: ["5V"], vin: { pin: "VIN", min: 6, max: 24, abs: 24 },
      regs: [{ id: "reg5", in: "VIN", out: "5V", v: 5, drop: 1, max: 1.2, ext: true }, { id: "reg33", in: "5V", out: "3V3", v: 3.3, drop: 0.3, max: 0.05, small: true }] },
    mpn: "ABX00080", maker: "Arduino", desc: "Arduino UNO R4 Minima board (Renesas RA4M1, 5 V, 48 MHz)"
  });
  const ESP_BASE = { arch: "esp32", int: 32, dbl: 64, group: "Espressif", irq: "any", irqModes: ESP_IRQ, irqNames: "RISING, FALLING, CHANGE, ONLOW or ONHIGH", eeprom: 4096, eeBegin: true, cost: ESP_COST, adcBits: 12, pwm: {}, pwmFreq: 1000, elec: ESP_ELEC, led: null, servoLib: "ESP32Servo.h" };
  const ESP32 = make({
    id: "esp32", name: "ESP32-DevKitC", short: "ESP32", chip: "ESP32-WROOM-32E", ...ESP_BASE,
    defines: { ...ESP_DEFS, CONFIG_IDF_TARGET_ESP32: 1 },
    // every pin can interrupt; 0 unused, then RISING 1, FALLING 2, CHANGE 3, ONLOW 4, ONHIGH 5
    consts: espConsts(), adc: { att: ESP_ATT }, dac: ["IO25", "IO26"], pins: espPins(), lamp: "IO2", flash: ESP_FLASH,
    // USB through a Schottky diode to the 5V pin, 3.3 V from the AMS1117 (about 1.1 V dropout, 800 mA)
    power: ESP_POWER(1.1),
    mpn: "ESP32-DevKitC-32E", maker: "Espressif", desc: "ESP32-DevKitC V4 board (ESP32-WROOM-32E, 3.3 V, Wi-Fi + Bluetooth)"
  });
  // the module alone, for a board of your own: no USB, no regulator, 3.3 V on its 3V3 pads (0.5 A at the radio's peaks)
  const WROOM = make({
    id: "wroom32e", name: "ESP32-WROOM-32E module", short: "WROOM-32E", chip: "ESP32-WROOM-32E", ...ESP_BASE,
    defines: { ...ESP_DEFS, CONFIG_IDF_TARGET_ESP32: 1 },
    consts: espConsts(), adc: { att: ESP_ATT }, dac: ["IO25", "IO26"], pins: espPins(), flash: ESP_FLASH, module: true,
    power: { usb: null, vcc: "3V3", rails: ["3V3"], leak: [], regs: [] },
    mpn: "ESP32-WROOM-32E-N4", maker: "Espressif", desc: "ESP32-WROOM-32E module (3.3 V, Wi-Fi + Bluetooth, 4 MB flash), surface mount"
  });
  const S3 = make({
    id: "esp32s3", name: "ESP32-S3-DevKitC-1", short: "ESP32-S3", chip: "ESP32-S3-WROOM-1", ...ESP_BASE,
    defines: { ...ESP_DEFS, CONFIG_IDF_TARGET_ESP32S3: 1 },
    consts: s3Consts(), adc: { att: S3_ATT }, dac: [], pins: s3Pins(), led: "RGB", flash: [26, 27, 28, 29, 30, 31, 32],
    power: ESP_POWER(0.5),
    mpn: "ESP32-S3-DevKitC-1-N8R2", maker: "Espressif", desc: "ESP32-S3-DevKitC-1 board (ESP32-S3-WROOM-1, 3.3 V, Wi-Fi + Bluetooth LE, USB)"
  });
  const C3 = make({
    id: "esp32c3", name: "ESP32-C3-DevKitM-1", short: "ESP32-C3", chip: "ESP32-C3-MINI-1", ...ESP_BASE,
    defines: { ...ESP_DEFS, CONFIG_IDF_TARGET_ESP32C3: 1 },
    consts: c3Consts(), cost: scale(ESP_COST, 1.5), adc: { att: C3_ATT }, dac: [], pins: c3Pins(), led: "RGB", flash: [11, 12, 13, 14, 15, 16, 17],
    power: ESP_POWER(0.5),
    mpn: "ESP32-C3-DevKitM-1", maker: "Espressif", desc: "ESP32-C3-DevKitM-1 board (ESP32-C3-MINI-1, 3.3 V, Wi-Fi + Bluetooth LE, RISC-V)"
  });
  const PICO = make({
    id: "pico", name: "Raspberry Pi Pico", short: "Pico", chip: "RP2040", arch: "rp2040", int: 32, dbl: 64, group: "Raspberry Pi",
    defines: { ARDUINO: 10819, ARDUINO_ARCH_RP2040: 1, ARDUINO_RASPBERRY_PI_PICO: 1, PICO_RP2040: 1 },
    consts: picoConsts(), irq: "any", irqModes: API_IRQ, irqNames: "RISING, FALLING, CHANGE, LOW or HIGH", eeprom: 4096, eeBegin: true,
    cost: PICO_COST, adcBits: 10, adc: { native: 12, refs: { 0: "vcc" }, ref: 0, res: [1, 16] }, pwm: {}, pwmFreq: 1000, aw: { range: 255, res: [2, 16], freq: [100, 1e6], rangeLim: [16, 65535] }, dac: [], pins: picoPins(), elec: PICO_ELEC, led: "GP25",
    // USB on VBUS, through a Schottky diode to VSYS, from there the 3.3 V buck-boost converter (RT6150), taken here as a
    // low-drop regulator: the real one also works from 1.8 V up
    power: { usb: 5, usbTo: "VBUS", usbR: 0.5, usbMax: 0.5, vcc: "3V3", rails: ["VBUS", "VSYS", "3V3"], leak: ["VBUS", "VSYS"], link: { id: "dsys", from: "VBUS", to: "VSYS" }, vin: { pin: "VSYS", min: 1.8, max: 5.5, abs: 5.5 },
      regs: [{ id: "reg33", in: "VSYS", out: "3V3", v: 3.3, drop: 0.1, max: 0.3 }] },
    mpn: "SC0915", maker: "Raspberry Pi", desc: "Raspberry Pi Pico board (RP2040, 3.3 V, dual Cortex-M0+)"
  });
  const XIAO_POWER = { usb: 4.7, usbTo: "5V", usbR: 0.5, usbMax: 0.5, vcc: "3V3", rails: ["5V", "3V3"], leak: ["5V"], regs: [{ id: "reg33", in: "5V", out: "3V3", v: 3.3, drop: 0.25, max: 0.5 }] };
  const XIAOC3 = make({
    id: "xiaoc3", name: "Seeed XIAO ESP32-C3", short: "XIAO C3", chip: "ESP32-C3", ...ESP_BASE,
    defines: { ...ESP_DEFS, CONFIG_IDF_TARGET_ESP32C3: 1, ARDUINO_XIAO_ESP32C3: 1 },
    consts: xiaoC3Consts(), cost: scale(ESP_COST, 1.5), adc: { att: C3_ATT }, dac: [], pins: xiaoC3Pins(), flash: [11, 12, 13, 14, 15, 16, 17],
    power: XIAO_POWER,
    mpn: "113991054", maker: "Seeed Studio", desc: "Seeed Studio XIAO ESP32-C3 board (3.3 V, Wi-Fi + Bluetooth LE, RISC-V, 21 × 17.8 mm)"
  });
  const XIAORP = make({
    id: "xiaorp2040", name: "Seeed XIAO RP2040", short: "XIAO RP2040", chip: "RP2040", arch: "rp2040", int: 32, dbl: 64, group: "Raspberry Pi",
    defines: { ARDUINO: 10819, ARDUINO_ARCH_RP2040: 1, ARDUINO_SEEED_XIAO_RP2040: 1 },
    consts: xiaoRpConsts(), irq: "any", irqModes: API_IRQ, irqNames: "RISING, FALLING, CHANGE, LOW or HIGH", eeprom: 4096, eeBegin: true,
    cost: PICO_COST, adcBits: 10, adc: { native: 12, refs: { 0: "vcc" }, ref: 0, res: [1, 16] }, pwm: {}, pwmFreq: 1000, aw: { range: 255, res: [2, 16], freq: [100, 1e6], rangeLim: [16, 65535] }, dac: [], pins: xiaoRpPins(), elec: PICO_ELEC, led: "LED_R", ledLow: true,
    power: XIAO_POWER,
    mpn: "102010428", maker: "Seeed Studio", desc: "Seeed Studio XIAO RP2040 board (RP2040, 3.3 V, dual Cortex-M0+, 21 × 17.8 mm)"
  });
  const NODEMCU = make({ id: "nodemcu", name: "NodeMCU (ESP8266)", short: "NodeMCU", ...e82(12e3, "VIN"), mpn: "NodeMCU V2 (ESP-12E)", maker: "Ai-Thinker / Amica", desc: "NodeMCU V2 board (ESP8266 ESP-12E, 3.3 V, Wi-Fi)" });
  const D1MINI = make({ id: "d1mini", name: "Wemos D1 mini (ESP8266)", short: "D1 mini", ...e82(10e3, "5V"), mpn: "D1 mini V4", maker: "Wemos (Lolin)", desc: "Wemos D1 mini board (ESP8266, 3.3 V, Wi-Fi)" });

  // The drawing of each board: the reset pin's name, the pins down the left and the right side (null: a gap)
  const io = (pre, list) => list.map(n => (n === null ? null : pre + n)), seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const unoSym = (analog, extra) => ({ rst: "RESET", aref: true, left: io("A", seq(0, analog - 1)), right: io("D", seq(0, 13)).concat(extra || []) });
  const ESP_SYM = { rst: "EN", left: io("IO", [36, 39, 34, 35, 32, 33, 25, 26, 27, 14, 12, 13]), right: io("IO", [23, 22, 1, 3, 21, 19, 18, 5, 17, 16, 4, 0, 2, 15]) };
  const E82_SYM = { rst: "RST", left: ["A0"], right: io("D", seq(0, 8)).concat(["RX", "TX"]) };
  const SYM = {
    uno: unoSym(6), nano: unoSym(8), leonardo: unoSym(6), micro: unoSym(6, ["MISO", "SCK", "MOSI", "SS"]), unor4: unoSym(6),
    promini5: Object.assign(unoSym(8), { aref: false }), promini3: Object.assign(unoSym(8), { aref: false }),
    mega: { rst: "RESET", aref: true, left: io("A", seq(0, 15)).concat([null], io("D", seq(38, 53))), right: io("D", seq(0, 37)) },
    esp32: ESP_SYM, wroom32e: ESP_SYM,
    esp32s3: { rst: "RST", left: io("IO", [4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14]), right: io("IO", [43, 44, 1, 2, 42, 41, 40, 39, 38, 37, 36, 35, 0, 45, 48, 47, 21, 20, 19]) },
    esp32c3: { rst: "RST", left: io("IO", [2, 3, 0, 1, 10]), right: io("IO", [21, 20, 9, 8, 7, 6, 5, 4, 18, 19]) },
    pico: { rst: "RUN", left: io("GP", [26, 27, 28, null, 16, 17, 18, 19, 20, 21, 22]), right: io("GP", seq(0, 15)) },
    xiaoc3: { rst: null, left: io("D", seq(0, 6)), right: io("D", [10, 9, 8, 7]) }, xiaorp2040: { rst: null, left: io("D", seq(0, 6)), right: io("D", [10, 9, 8, 7]) },
    nodemcu: E82_SYM, d1mini: E82_SYM,
    atmega328p: Object.assign(unoSym(6), { more: ["XTAL1", "XTAL2"] }), atmega328p8: unoSym(6),
    attiny85: { rst: "RESET", gap: true, left: [], right: io("D", seq(0, 4)) }, attiny85_1: { rst: "RESET", gap: true, left: [], right: io("D", seq(0, 4)) }
  };
  const LIST = [UNO, NANO, MEGA, u4("leonardo", "Arduino Leonardo", "Leonardo", "A000057", false), u4("micro", "Arduino Micro", "Micro", "A000053", true), proMini(false), proMini(true), R4,
    ESP32, S3, C3, WROOM, XIAOC3, NODEMCU, D1MINI, PICO, XIAORP,
    atmega("atmega328p", 16e6, 5, true), atmega("atmega328p8", 8e6, 3.3, false), attiny("attiny85", 8e6, 5), attiny("attiny85_1", 1e6, 3)];
  LIST.forEach(b => { b.sym = SYM[b.id]; });
  // The hardware serial ports: [RX pin, TX pin] of Serial (0, absent where Serial is the USB port itself), Serial1…
  // null: the port is there but has no pin until begin(baud, config, rx, tx) names one (the ESP32 family)
  const USB_SERIAL = new Set(["leonardo", "micro", "unor4", "pico", "xiaorp2040", "xiaoc3"]);
  const UARTS = { mega: { 1: ["D19", "D18"], 2: ["D17", "D16"], 3: ["D15", "D14"] }, leonardo: { 1: ["D0", "D1"] }, micro: { 1: ["D0", "D1"] }, unor4: { 1: ["D0", "D1"] },
    pico: { 1: ["GP1", "GP0"], 2: ["GP9", "GP8"] }, esp32: { 1: [null, null], 2: ["IO16", "IO17"] }, wroom32e: { 1: [null, null], 2: ["IO16", "IO17"] }, esp32s3: { 1: [null, null], 2: [null, null] }, esp32c3: { 1: [null, null] }, xiaoc3: { 1: [null, null] }, xiaorp2040: { 1: ["D7", "D6"] },
    nodemcu: { 1: [null, "D4"] }, d1mini: { 1: [null, "D4"] } };
  LIST.forEach(b => {
    const u = {}, lab = k => b.pins.find(p => new RegExp(`(^|/)${k}$`).test(p.label));
    if (b.uart0) u[0] = b.uart0;
    else if (!USB_SERIAL.has(b.id) && lab("TX")) u[0] = [lab("RX") ? lab("RX").key : null, lab("TX").key];
    Object.keys(UARTS[b.id] || {}).forEach(n => { u[n] = UARTS[b.id][n].map(k => (k && b.pin(k) ? k : null)); });
    b.uarts = u; b.usbSerial = USB_SERIAL.has(b.id); b.remapUart = b.arch === "esp32";
  });
  // What shares what, for the pin planner (mcu-pins.js). timers: which hardware timer makes analogWrite()'s PWM on
  // each pin, and which one the Servo library, tone() and IRremote's receiver take for themselves (the cores' and
  // the libraries' own choices); a pin's PWM stops while its timer is taken. adc2: the analogue inputs of the
  // second converter, which the radio uses while Wi-Fi runs.
  const T328 = { pins: { D5: 0, D6: 0, D9: 1, D10: 1, D3: 2, D11: 2 }, servo: 1, tone: 2, ir: 2, clock: 0 };
  const T85 = { pins: { D0: 0, D1: 0, D4: 1 }, servo: 1, tone: 1, clock: 0 };
  const TIMERS = { uno: T328, nano: T328, promini5: T328, promini3: T328, atmega328p: T328, atmega328p8: T328, attiny85: T85, attiny85_1: T85,
    mega: { pins: { D4: 0, D13: 0, D11: 1, D12: 1, D9: 2, D10: 2, D2: 3, D3: 3, D5: 3, D6: 4, D7: 4, D8: 4, D44: 5, D45: 5, D46: 5 }, servo: 5, tone: 2, ir: 2, clock: 0 },
    leonardo: { pins: { D3: 0, D11: 0, D9: 1, D10: 1, D5: 3, D6: 4, D13: 4 }, servo: 1, tone: 3, clock: 0 } };
  TIMERS.micro = TIMERS.leonardo;
  const ADC2 = { esp32: p => p.adc >= 10, wroom32e: p => p.adc >= 10, esp32s3: p => p.adc >= 10, esp32c3: p => p.adc === 5, xiaoc3: p => p.adc === 5 };
  LIST.forEach(b => { b.timers = TIMERS[b.id] || null; b.adc2 = ADC2[b.id] ? b.pins.filter(p => p.adc !== undefined && ADC2[b.id](p)).map(p => p.key) : []; });
  // Sleep (typical figures, at the board's own voltage). run: the chip awake; idle, adc, standby, save, down: the
  // chip in each of the AVR's sleep modes with the watchdog, the brown-out detector and the converter off; wdt,
  // bod, adcOn: what each of the three adds while the chip sleeps; light, deep: the ESP chips' two sleeps.
  // rest: what the board's other parts take whatever the chip does (regulator, USB chip, power lamp).
  // (a board's USB chip and lamp, and its regulator where the supply does not pass through it in the model: Uno
  // 34 mA, Nano 6 mA, Pro Mini 3.2 and 0.9 mA, as people measure them; the regulators in the supply's way take
  // their own current in the circuit: 5 mA an AMS1117, 0.1 mA a MIC5205, 50 µA the D1 mini's ME6211)
  // The chip figures are the datasheets' typical ones (ATmega328P tables 29-x and Nick Gammon's measurements for
  // the converter and the detector, ATtiny85 21-x, ATmega2560 and 32U4 the same pages, Espressif's datasheets'
  // "RTC timer + RTC memory" and light-sleep rows); the boards' rest is the board's current less the chip's.
  const M328_5 = { run: 0.0093, idle: 0.0026, adc: 0.001, standby: 0.0008, save: 1.5e-6, down: 0.15e-6, wdt: 6e-6, bod: 20e-6, adcOn: 0.31e-3 };
  const M328_3 = { run: 0.0035, idle: 0.0007, adc: 0.0004, standby: 0.0002, save: 0.9e-6, down: 0.1e-6, wdt: 4.2e-6, bod: 17e-6, adcOn: 0.11e-3 };
  const T85_5 = { run: 0.005, idle: 0.0012, adc: 0.0006, standby: 0.0012, save: 0.15e-6, down: 0.15e-6, wdt: 6e-6, bod: 20e-6, adcOn: 0.25e-3 };
  const T85_3 = { run: 0.00045, idle: 0.0001, adc: 0.00008, standby: 0.0001, save: 0.1e-6, down: 0.1e-6, wdt: 4e-6, bod: 17e-6, adcOn: 0.12e-3 };
  const M2560 = { run: 0.02, idle: 0.006, adc: 0.002, standby: 0.0012, save: 2e-6, down: 0.2e-6, wdt: 6e-6, bod: 20e-6, adcOn: 0.31e-3 };
  const M32U4 = { run: 0.027, idle: 0.006, adc: 0.002, standby: 0.001, save: 5e-6, down: 5e-6, wdt: 6e-6, bod: 20e-6, adcOn: 0.31e-3 };
  const LOW = { uno: [M328_5, 0.034], nano: [M328_5, 0.006], promini5: [M328_5, 0.0032], promini3: [M328_3, 0.0009], atmega328p: [M328_5, 0], atmega328p8: [M328_3, 0], attiny85: [T85_5, 0], attiny85_1: [T85_3, 0],
    mega: [M2560, 0.026], leonardo: [M32U4, 0.012], micro: [M32U4, 0.012],
    esp32: [{ light: 0.8e-3, deep: 10e-6, radio: 0.05 }, 0.005], wroom32e: [{ light: 0.8e-3, deep: 10e-6, radio: 0.05 }, 0], esp32s3: [{ light: 0.24e-3, deep: 8e-6, radio: 0.045 }, 0.005], esp32c3: [{ light: 0.13e-3, deep: 5e-6, radio: 0.055 }, 0.003], xiaoc3: [{ light: 0.13e-3, deep: 5e-6, radio: 0.055 }, 0.00004],
    nodemcu: [{ deep: 20e-6 }, 0.004], d1mini: [{ deep: 20e-6 }, 0.0002] };
  // radio: what the chip takes more with its WiFi on and listening (the ESP32's about 100 mA in all; the ESP8266's
  // figure has its radio in it, which is on from the start there). The bursts of sending (to 240 mA) are not drawn
  // run: the chip awake is the board's current less the rest
  // the names the sleep headers bring (avr/sleep.h, avr/wdt.h, LowPower.h, esp_sleep.h); a board's own names stay
  const AVR_SLEEP = { SLEEP_MODE_IDLE: 0, SLEEP_MODE_ADC: 2, SLEEP_MODE_PWR_DOWN: 4, SLEEP_MODE_PWR_SAVE: 6, SLEEP_MODE_STANDBY: 12, SLEEP_MODE_EXT_STANDBY: 14,
    WDTO_15MS: 0, WDTO_30MS: 1, WDTO_60MS: 2, WDTO_120MS: 3, WDTO_250MS: 4, WDTO_500MS: 5, WDTO_1S: 6, WDTO_2S: 7, WDTO_4S: 8, WDTO_8S: 9,
    SLEEP_15MS: 0, SLEEP_30MS: 1, SLEEP_60MS: 2, SLEEP_120MS: 3, SLEEP_250MS: 4, SLEEP_500MS: 5, SLEEP_1S: 6, SLEEP_2S: 7, SLEEP_4S: 8, SLEEP_8S: 9, SLEEP_FOREVER: 10,
    ADC_OFF: 0, ADC_ON: 1, BOD_OFF: 0, BOD_ON: 1, TIMER0_OFF: 0, TIMER0_ON: 1, TIMER1_OFF: 0, TIMER1_ON: 1, TIMER2_OFF: 0, TIMER2_ON: 1, TIMER3_OFF: 0, TIMER3_ON: 1, TIMER4_OFF: 0, TIMER4_ON: 1, TIMER5_OFF: 0, TIMER5_ON: 1,
    SPI_OFF: 0, SPI_ON: 1, USART0_OFF: 0, USART0_ON: 1, USART1_OFF: 0, USART1_ON: 1, USART2_OFF: 0, USART2_ON: 1, USART3_OFF: 0, USART3_ON: 1, TWI_OFF: 0, TWI_ON: 1, USB_OFF: 0, USB_ON: 1,
    SE: 0, SM0: 1, SM1: 2, SM2: 3, BODS: 6, BODSE: 5, WDIF: 7, WDIE: 6, WDP3: 5, WDCE: 4, WDE: 3, WDP2: 2, WDP1: 1, WDP0: 0, WDRF: 3, BORF: 2, EXTRF: 1, PORF: 0,
    ADEN: 7, ADSC: 6, ADATE: 5, ADIF: 4, ADIE: 3, ADPS2: 2, ADPS1: 1, ADPS0: 0, PRTWI: 7, PRTIM2: 6, PRTIM0: 5, PRTIM1: 3, PRSPI: 2, PRUSART0: 1, PRADC: 0 };
  const T85_SLEEP = Object.assign({}, AVR_SLEEP, { SLEEP_MODE_ADC: 8, SLEEP_MODE_PWR_DOWN: 16, BODS: 7, BODSE: 2, PRTIM1: 3, PRTIM0: 2, PRUSI: 1 });
  ["SLEEP_MODE_PWR_SAVE", "SLEEP_MODE_STANDBY", "SLEEP_MODE_EXT_STANDBY", "SM2", "PRTWI", "PRTIM2", "PRSPI", "PRUSART0"].forEach(k => delete T85_SLEEP[k]);
  const ESP_SLEEP = { ESP_SLEEP_WAKEUP_UNDEFINED: 0, ESP_SLEEP_WAKEUP_ALL: 1, ESP_SLEEP_WAKEUP_EXT0: 2, ESP_SLEEP_WAKEUP_EXT1: 3, ESP_SLEEP_WAKEUP_TIMER: 4, ESP_SLEEP_WAKEUP_TOUCHPAD: 5, ESP_SLEEP_WAKEUP_ULP: 6, ESP_SLEEP_WAKEUP_GPIO: 7, ESP_SLEEP_WAKEUP_UART: 8,
    ESP_EXT1_WAKEUP_ALL_LOW: 0, ESP_EXT1_WAKEUP_ANY_HIGH: 1, ESP_EXT1_WAKEUP_ANY_LOW: 0, GPIO_INTR_LOW_LEVEL: 4, GPIO_INTR_HIGH_LEVEL: 5, ESP_OK: 0,
    ESP_RST_UNKNOWN: 0, ESP_RST_POWERON: 1, ESP_RST_EXT: 2, ESP_RST_SW: 3, ESP_RST_PANIC: 4, ESP_RST_DEEPSLEEP: 8, ESP_RST_BROWNOUT: 9 };
  for (let i = 0; i < 49; i++) ESP_SLEEP[`GPIO_NUM_${i}`] = i;
  LIST.forEach(b => {
    const add = b.arch === "avr" ? (b.tiny ? T85_SLEEP : AVR_SLEEP) : b.arch === "esp32" ? ESP_SLEEP : null;
    if (add) Object.keys(add).forEach(k => { if (b.consts[k] === undefined) b.consts[k] = add[k]; });
  });
  LIST.forEach(b => { const l = LOW[b.id]; b.low = l ? Object.assign({}, l[0], { rest: l[1], run: b.elec.idle - l[1] }) : null; });
  const MAP = new Map(LIST.map(b => [b.id, b]));
  // The boards and chips KiCad's own libraries have (KiCad 7): its symbol, its footprint, the app's footprint of the
  // same part (board-core.js), and pad: KiCad's pad number for the app's where the two count differently (the Nano's
  // and the D1 mini's right rows run upwards in KiCad; turning the number twice gives it back). The UNO and the
  // Leonardo keep the app's footprint: KiCad's Module:Arduino_UNO_R3 is drawn for a board turned face down onto its
  // carrier (the mirror image of a shield's, which is what the app draws), so only its pad numbers are the same.
  // pad1: where KiCad's footprint has its pad 1 (its origin, when not given)
  const KICAD = {
    uno: { sym: "MCU_Module:Arduino_UNO_R3", own: "ARDUINO-UNO", mirrored: "Module:Arduino_UNO_R3" },
    leonardo: { sym: "MCU_Module:Arduino_Leonardo", own: "ARDUINO-LEONARDO", mirrored: "Module:Arduino_UNO_R3" },
    nano: { sym: "MCU_Module:Arduino_Nano_v3.x", fp: "Module:Arduino_Nano", own: "ARDUINO-NANO", pad: n => (n > 15 ? 46 - n : n) },
    d1mini: { sym: "MCU_Module:WeMos_D1_mini", fp: "Module:WEMOS_D1_mini_light", own: "WEMOS-D1-MINI", pad: n => (n > 8 ? 25 - n : n) },
    wroom32e: { sym: "RF_Module:ESP32-WROOM-32E", fp: "RF_Module:ESP32-WROOM-32D", own: "ESP32-WROOM-32E", pad1: [-8.75, -8.25] },
    atmega328p: { sym: "MCU_Microchip_ATmega:ATmega328P-P", fp: "Package_DIP:DIP-28_W7.62mm", own: "ATMEGA328P-DIP28" },
    atmega328p8: { sym: "MCU_Microchip_ATmega:ATmega328P-P", fp: "Package_DIP:DIP-28_W7.62mm", own: "ATMEGA328P-DIP28" },
    attiny85: { sym: "MCU_Microchip_ATtiny:ATtiny85-20P", fp: "Package_DIP:DIP-8_W7.62mm", own: "ATTINY85-DIP8" },
    attiny85_1: { sym: "MCU_Microchip_ATtiny:ATtiny85-20P", fp: "Package_DIP:DIP-8_W7.62mm", own: "ATTINY85-DIP8" }
  };
  // ---- SPICE export ----
  // ngspice cannot run a sketch, so a board goes out as what its pins did: each wired pin as its two
  // conductances over time, to the chip's supply and to its ground, the simulator's own stamp (sim-digital.js).
  //   e: the board's MCU element; o: { id, nn(node) → its name, drive: { key: [[t, gh, gl, gh after the edge, gl]…] } from
  //   the last transient (or none), pins: the operating point's [{ key, g: [gh, gl], pwm }] (or none), tStop }
  // Each pin is a level behind a resistance: the level a PWL source (0 to 1), the resistance to the supply for that share
  // and to ground for the rest, a number when it never changes, a PWL conductance when the pin changes its mode;
  // a pull resistor alone is a resistor. Returns { lines, how, pins, maxStep }
  function spice(e, o) {
    const B = MAP.get(e.board) || UNO, el = B.elec, id = o.id, G = o.nn(e.nodes[0]), V = o.nn(e.nodes[1]), lines = [], told = [];
    const num = v => String(+(+v).toPrecision(6)), tm = t => String(+(+t).toPrecision(12));
    const from = o.drive ? "tran" : o.pins ? "op" : "none";
    // a PWL source's text from [t, v] points, wrapped. The points are kept an edge time apart or more (a change of
    // mode, at once in the simulator, takes an edge time here): ngspice drops a corner that comes sooner than
    // 5e-5 of its largest step after another, and with it the corners that follow, so the run's largest step is
    // held to maxStep below
    const pwl = pts => {
      const out = []; let last = -1;
      pts.forEach(([t, v]) => { if (out.length && t < last + el.edge * (1 - 1e-6)) t = last + el.edge; if (out.length && out[out.length - 1][1] === v && out.length > 1 && out[out.length - 2][1] === v) out[out.length - 1][0] = t; else out.push([t, v]); last = t; });
      if (out.length === 1) return "DC " + num(out[0][1]);
      const rows = []; for (let k = 0; k < out.length; k += 8) rows.push(out.slice(k, k + 8).map(q => tm(q[0]) + " " + num(q[1])).join(" "));
      return "PWL(" + rows.join("\n+ ") + ")";
    };
    // one number of the record over time: from each entry's value at its time to its value after the edge
    const track = (d, a, b) => {
      const te = el.edge, ts = te, pts = [];
      const at = (q, t) => { const u = (t - q[0]) / te; return u >= 1 ? q[b] : u <= 0 ? q[a] : q[a] + (q[b] - q[a]) * u; };
      d.forEach((q, k) => {
        let t = q[0];
        if (!k) pts.push([0, q[a]]);
        else { const pv = at(d[k - 1], t); pts.push([t, pv]); if (pv !== q[a]) { t += ts; pts.push([t, q[a]]); } }
        const end = t + te, nx = k + 1 < d.length ? d[k + 1][0] : Infinity;
        if (q[b] !== q[a] && end <= nx) pts.push([end, q[b]]);
      });
      return pts;
    };
    // The output stage at the level V(nm_s), 0 to 1: its conductance g (a number, or a PWL source's voltage) to the
    // supply for that share and to ground for the rest, so the pin's current comes out of the board's supply
    // as it does on the board (the simulator's own stamp)
    const drive = (nm, N, g) => [`B${nm}_h ${V} ${N} I=V(${nm}_s)*${g}*V(${V},${N})`, `B${nm}_l ${N} ${G} I=(1-V(${nm}_s))*${g}*V(${N},${G})`];
    (e.keys || []).forEach((key, k) => {
      if (e.wired && !e.wired[k]) return;
      const N = o.nn(e.nodes[4 + k]), nm = `${id}_${String(key).replace(/[^A-Za-z0-9_]/g, "_")}`, name = B.pinName ? B.pinName(key) : key;
      lines.push(`R${nm}_lk ${N} ${G} ${num(el.leak)}`);
      let d = o.drive && o.drive[key];
      if (!d && o.pins) {
        // no transient: the pin as the sketch leaves it after setup(), a PWM pin as its square wave
        const p = o.pins.find(q => q.key === key), q = B.pins.find(x => x.key === key), boot = q && q.boot && q.boot.pull;
        const g = p && p.g ? p.g : boot === "up" ? [1 / el.rpu, 0] : boot ? [0, 1 / (el.rpd || el.rpu)] : [0, 0];
        if (p && p.pwm && g[0] + g[1] > 0) {
          const per = 1 / p.pwm.f, r = 1 / (g[0] + g[1]);
          lines.push(`V${nm}_s ${nm}_s 0 PULSE(0 1 0 ${num(el.edge)} ${num(el.edge)} ${num(Math.max(p.pwm.duty * per - el.edge, el.edge))} ${num(per)})`, ...drive(nm, N, num(1 / r)));
          told.push(`${name} PWM ${num(p.pwm.f)} Hz at ${num(p.pwm.duty * 100)} %`);
          return;
        }
        d = [[0, g[0], g[1], g[0], g[1]]];
      }
      if (!d || !d.length) return;
      // the two conductances as a source behind a resistance: the level a share of the supply (kept while the pin
      // is an input), the conductance their sum; [t, share, conductance at t, share, conductance after the edge]
      let sh = 0;
      const th = d.map(q => { const a = q[1] + q[2], b = q[3] + q[4], sa = a > 0 ? q[1] / a : b > 0 ? q[3] / b : sh, sb = b > 0 ? q[3] / b : sa; sh = sb; return [q[0], sa, a, sb, b]; });
      const g0 = th[0][2], s0 = th[0][1], flatG = th.every(q => Math.abs(q[2] - g0) <= g0 * 1e-9 && Math.abs(q[4] - g0) <= g0 * 1e-9), flatS = th.every(q => q[1] === s0 && q[3] === s0);
      const n = th.length - 1, changes = k => `${k} change${k === 1 ? "" : "s"}`;
      if (flatG && g0 === 0) { told.push(`${name} input`); return; }
      if (flatG && flatS && (s0 === 1 || s0 === 0) && g0 < 1 / 2000) {
        // a pull resistor, the whole time
        lines.push(s0 ? `R${nm}_pu ${V} ${N} ${num(1 / g0)}` : `R${nm}_pd ${N} ${G} ${num(1 / g0)}`);
        told.push(`${name} input with its pull-${s0 ? "up" : "down"}`);
        return;
      }
      lines.push(`V${nm}_s ${nm}_s 0 ${pwl(track(th, 1, 3))}`);
      if (flatG) {
        // an output all the way: its level behind its output resistance
        lines.push(...drive(nm, N, num(g0)));
        told.push(`${name} output${flatS ? (s0 === 1 ? " high" : s0 === 0 ? " low" : ` at ${num(s0 * 100)} %`) : `, ${changes(n)}`}`);
        return;
      }
      // a pin that is an input at times and an output at others: the resistance behind the level changes too
      lines.push(`V${nm}_g ${nm}_g 0 ${pwl(track(th, 2, 4))}`, ...drive(nm, N, `V(${nm}_g)`));
      // (the usual one: an input while the board starts, an output from the sketch's first pinMode on)
      const k1 = th.findIndex(q => q[4] > 0), r1 = k1 > 0 ? th[k1][4] : 0;
      const late = k1 > 0 && r1 > 1 / 2000 && th.every((q, k) => (k < k1 ? q[4] === 0 : Math.abs(q[4] - r1) < r1 * 1e-9));
      const weak = th.every(q => q[2] < 1 / 2000 && q[4] < 1 / 2000);
      if (weak) { told.push(`${name} input, its pull resistor ${n === 1 ? `on from ${tm(+th[1][0].toPrecision(4))} s` : `switched ${n} times`}`); return; }
      told.push(late ? `${name} output from ${tm(+th[k1][0].toPrecision(4))} s (an input before), ${n > k1 ? changes(n - k1) : th[k1][3] === 1 ? "high" : th[k1][3] === 0 ? "low" : `at ${num(th[k1][3] * 100)} %`}` : `${name} input and output in turn, ${changes(n)}`);
    });
    const full = o.full ? Object.keys(o.full) : [];
    const head = [`* ${id}: a microcontroller board (${B.name}). SPICE cannot run its sketch, so each pin is written as what it did`
      + (from === "tran" ? ` in the last transient run (${tm(o.tStop)} s): an output as a PWL source (its level, 0 to 1) behind its output resistance, which goes to the supply at 1 and to ground at 0, so the load's current is drawn from the board's supply; an input as its load. Where a pin is each in turn (an input while the board starts, an open-drain line), its conductance is a PWL source too, in siemens. Run this netlist over the same time; after it the pins hold their last state`
        : from === "op" ? " after setup() (no transient run to take it from): an output at its level behind its output resistance, a PWM pin as its square wave, an input as its load. For what loop() does, run Analyze > Transient first and export again"
          : ": nothing yet (no simulation to take it from), so its pins are inputs, as in reset. Simulate, or run Analyze > Transient, and export again")];
    for (let k = 0; k < told.length; k += 6) head.push(`*   ${told.slice(k, k + 6).join("; ")}`);
    if (full.length) head.push(`*   the record of ${full.map(key => (B.pinName ? B.pinName(key) : key)).join(", ")} filled up at ${tm(Math.min(...full.map(key => o.full[key])))} s: from then on ${full.length > 1 ? "they stay" : "it stays"} as ${full.length > 1 ? "they were" : "it was"}`);
    return { lines: head.concat(lines), how: from, pins: told.length, maxStep: 0.5 * el.edge / 5e-5 };
  }
  root.McuBoards = { IRQ, list: LIST, get: id => MAP.get(id) || UNO, KICAD, spice };
})(typeof window !== "undefined" ? window : globalThis);
