// Microcontroller boards: what the sketch interpreter (mcu-sketch.js), the simulation and the drawing need to know
// about each board. One table, so that a new board is one entry here plus its footprint.
// Pin keys are the names printed on the board ("D13", "A0", "IO25"): the part's pins, the sketch's pin numbers and the
// simulation's pin models all meet on them.
(function (root) {
  "use strict";

  const COMMON = {
    HIGH: 1, LOW: 0, INPUT: 0, OUTPUT: 1, INPUT_PULLUP: 2, INPUT_PULLDOWN: 3,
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
  const ESP_FLASH = [6, 7, 8, 9, 10, 11];   // wired to the module's flash chip
  function espPins() {
    const pins = [];
    [0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39].forEach(n => {
      const inOnly = n >= 34;
      pins.push({ key: `IO${n}`, n, adc: ESP_ADC[n], label: n === 1 ? "TX" : n === 3 ? "RX" : n === 36 ? "VP" : n === 39 ? "VN" : `IO${n}`, out: !inOnly, pull: !inOnly, strap: [0, 2, 5, 12, 15].includes(n), note: ESP_NOTE[n] || "" });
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

  function make(def) {
    const byN = new Map(), byKey = new Map(), byAdc = new Map();
    def.pins.forEach(p => { byN.set(p.n, p); byKey.set(p.key, p); if (p.adc !== undefined) byAdc.set(p.adc, p); });
    const avr = def.arch === "avr";
    return Object.assign(def, {
      pin: key => byKey.get(key) || null,
      // the sketch's pin number -> key; on an AVR analogRead(0) means A0
      pinOf(n) { const p = byN.get(n); return p && !p.analogOnly ? p.key : null; },
      adcPin(n) { let p = byN.get(n); if (avr && n >= 0 && n < 14 && byAdc.has(n)) p = byAdc.get(n); return p && p.adc !== undefined ? p.key : null; },
      // why a pin number has no pin, for the message
      why(n) {
        if (def.flash && def.flash.includes(n)) return `GPIO ${n} is wired to the module's flash memory: it cannot be used`;
        const p = byN.get(n);
        if (p && p.analogOnly) return `${p.key} is an analogue input only: analogRead() works, the digital functions do not`;
        return null;
      },
      pinName: key => (byKey.get(key) || { label: key }).label.replace(/^~/, ""),
      canOutput: key => !!(byKey.get(key) || {}).out,
      canPull(key, mode) { if (mode !== 2 && mode !== 3) return true; const p = byKey.get(key) || {}; return !!p.pull && (mode === 2 || def.elec.rpd > 0); }
    });
  }

  const UNO = make({
    id: "uno", name: "Arduino UNO R3", short: "UNO R3", chip: "ATmega328P", arch: "avr", int: 16, dbl: 32,
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_AVR_UNO: 1, ARDUINO_ARCH_AVR: 1 },
    consts: avrConsts(6), ...AVR_CHIP, cost: AVR_COST, adcBits: 10, pwm: AVR_PWM, pwmFreq: 490, dac: [], pins: avrPins(6), elec: AVR_ELEC, led: "D13",
    // the board's own supply: USB behind a 500 mA polyfuse, VIN through the 5 V regulator (NCP1117, about 1.1 V dropout)
    // and the reverse diode of the barrel jack is not on VIN; 3.3 V from the LP2985 (150 mA)
    power: { usb: 5, usbR: 0.5, usbMax: 0.5, vinMin: 7, vinMax: 12, vinAbs: 20, reg5: { v: 5, drop: 1.1, max: 0.8 }, reg33: { v: 3.3, drop: 0.3, max: 0.15 }, pins: ["VIN", "5V", "3V3", "GND", "RESET", "IOREF", "AREF"] },
    mpn: "A000066", maker: "Arduino", desc: "Arduino UNO R3 board (ATmega328P, 5 V, 16 MHz)"
  });
  const NANO = make({
    id: "nano", name: "Arduino Nano", short: "Nano", chip: "ATmega328P", arch: "avr", int: 16, dbl: 32,
    defines: { ARDUINO: 10819, __AVR__: 1, __AVR_ATmega328P__: 1, ARDUINO_AVR_NANO: 1, ARDUINO_ARCH_AVR: 1 },
    consts: avrConsts(8), ...AVR_CHIP, cost: AVR_COST, adcBits: 10, pwm: AVR_PWM, pwmFreq: 490, dac: [], pins: avrPins(8), elec: AVR_ELEC, led: "D13",
    // USB through a Schottky diode, VIN through the 5 V regulator; 3.3 V from the USB chip (about 50 mA)
    power: { usb: 4.7, usbR: 0.5, usbMax: 0.5, vinMin: 7, vinMax: 12, vinAbs: 20, reg5: { v: 5, drop: 1.1, max: 0.8 }, reg33: { v: 3.3, drop: 0.3, max: 0.05 }, pins: ["VIN", "5V", "3V3", "GND", "RESET", "AREF"] },
    mpn: "A000005", maker: "Arduino", desc: "Arduino Nano board (ATmega328P, 5 V, 16 MHz)"
  });
  const ESP32 = make({
    id: "esp32", name: "ESP32-DevKitC", short: "ESP32", chip: "ESP32-WROOM-32E", arch: "esp32", int: 32, dbl: 64,
    defines: { ARDUINO: 10819, ESP32: 1, ARDUINO_ARCH_ESP32: 1, ESP_ARDUINO_VERSION_MAJOR: 3, CONFIG_IDF_TARGET_ESP32: 1, IRAM_ATTR: "", ARDUINO_ISR_ATTR: "", DRAM_ATTR: "", RTC_DATA_ATTR: "" },
    // every pin can interrupt; 0 unused, then RISING 1, FALLING 2, CHANGE 3, ONLOW 4, ONHIGH 5
    consts: espConsts(), irq: "any", irqModes: [null, IRQ.RISING, IRQ.FALLING, IRQ.CHANGE, IRQ.LOW, IRQ.HIGH], eeprom: 4096, cost: ESP_COST, adcBits: 12, pwm: {}, pwmFreq: 1000, dac: ["IO25", "IO26"], pins: espPins(), elec: ESP_ELEC, led: null, flash: ESP_FLASH,
    // USB through a Schottky diode to the 5V pin, 3.3 V from the AMS1117 (about 1.1 V dropout, 800 mA)
    power: { usb: 4.7, usbR: 0.5, usbMax: 0.5, vinMin: 4.5, vinMax: 5.5, vinAbs: 12, reg33: { v: 3.3, drop: 1.1, max: 0.8 }, pins: ["5V", "3V3", "GND", "EN"] },
    mpn: "ESP32-DevKitC-32E", maker: "Espressif", desc: "ESP32-DevKitC V4 board (ESP32-WROOM-32E, 3.3 V, Wi-Fi + Bluetooth)"
  });

  const LIST = [UNO, NANO, ESP32];
  const MAP = new Map(LIST.map(b => [b.id, b]));
  root.McuBoards = { IRQ, list: LIST, get: id => MAP.get(id) || UNO };
})(typeof window !== "undefined" ? window : globalThis);
